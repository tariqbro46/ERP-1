import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Printer,
  Download,
  ArrowLeft,
  Loader2,
  ChevronRight,
  FileSpreadsheet,
  Mail,
  RotateCw,
} from 'lucide-react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { formatCurrency, formatNumber, cn } from '../lib/utils';
import { EditableHeader } from './EditableHeader';
import { buildReportPrintHtml, executePrint, type ReportPrintRow } from '../utils/printUtils';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { printToPDF } from '../utils/pdfExportService';
import {
  formatBdAmount,
  formatDrCrAmount,
  formatStatementDate,
  resolveReportCurrency,
  sanitizeFileSegment,
} from '../utils/reports/financialStatementReports';
import { DateInput } from './DateInput';
import { CashBankBooksWorkbench, CashBankSideTotals } from './reports/CashBankBooksWorkbench';

export function CashBankBooks() {
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const navigate = useNavigate();

  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_cash_bank') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = useCallback(() => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_cash_bank', String(next));
      } catch {}
      return next;
    });
  }, []);

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState('ALL');
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    new Set(['Cash-in-Hand', 'Bank Accounts'])
  );
  const [dateRange, setDateRange] = useState({
    from: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toLocaleDateString('en-CA'),
    to: new Date().toLocaleDateString('en-CA'),
  });

  const effectiveFrom = dateRange.from <= dateRange.to ? dateRange.from : dateRange.to;
  const effectiveTo = dateRange.from <= dateRange.to ? dateRange.to : dateRange.from;

  const fetchSummary = useCallback(async () => {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const [data, ledgers] = await Promise.all([
        erpService.getCashBankSummary(user.companyId, effectiveFrom, effectiveTo),
        erpService.getLedgers(user.companyId),
      ]);

      const ledgerById = new Map<string, any>();
      (ledgers || []).forEach((l: any) => ledgerById.set(l.id, l));

      const enrichedSummary = (data || []).map((s: any) => {
        const ledger = ledgerById.get(s.id);
        return {
          ...s,
          groupName:
            ledger?.ledger_groups?.name ||
            ledger?.group_name ||
            'Other',
        };
      });

      setSummary(enrichedSummary);

      const groupSet = new Set<string>(
        enrichedSummary.map((item: any) => String(item.groupName || 'Other'))
      );
      setExpandedGroups((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set(prev);
        groupSet.forEach((g) => next.add(g));
        return next;
      });
    } catch (err) {
      console.error('Error fetching cash/bank summary:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.companyId, effectiveFrom, effectiveTo]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const toggleGroup = useCallback((group: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }, []);

  const { allGroupNames, groupedData, filteredGroups, grandTotals } = useMemo(() => {
    const rawGroups: Record<string, any[]> = {};
    summary.forEach((item) => {
      const group = item.groupName || 'Other';
      if (!rawGroups[group]) rawGroups[group] = [];
      rawGroups[group].push(item);
    });

    const names = Object.keys(rawGroups).sort((a, b) => a.localeCompare(b));
    const q = searchTerm.trim().toLowerCase();

    const grouped: Record<string, { items: any[] } & CashBankSideTotals> = {};

    names.forEach((group) => {
      if (selectedGroupFilter !== 'ALL' && group !== selectedGroupFilter) {
        return;
      }

      const groupMatches = q ? group.toLowerCase().includes(q) : true;
      const items = (rawGroups[group] || [])
        .filter((s) => !q || groupMatches || (s.name || '').toLowerCase().includes(q))
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

      if (items.length === 0) return;

      const totals: CashBankSideTotals = {
        openingDr: 0,
        openingCr: 0,
        debit: 0,
        credit: 0,
        closingDr: 0,
        closingCr: 0,
      };

      items.forEach((s) => {
        const op = Number(s.openingBalance || 0);
        const cl = Number(s.closingBalance || 0);
        if (op >= 0) totals.openingDr += op;
        else totals.openingCr += Math.abs(op);

        totals.debit += Number(s.debit || 0);
        totals.credit += Number(s.credit || 0);

        if (cl >= 0) totals.closingDr += cl;
        else totals.closingCr += Math.abs(cl);
      });

      grouped[group] = {
        items,
        ...totals,
      };
    });

    const visibleGroups = Object.keys(grouped).sort((a, b) => a.localeCompare(b));

    const grand = visibleGroups.reduce<CashBankSideTotals>(
      (acc, g) => ({
        openingDr: acc.openingDr + grouped[g].openingDr,
        openingCr: acc.openingCr + grouped[g].openingCr,
        debit: acc.debit + grouped[g].debit,
        credit: acc.credit + grouped[g].credit,
        closingDr: acc.closingDr + grouped[g].closingDr,
        closingCr: acc.closingCr + grouped[g].closingCr,
      }),
      { openingDr: 0, openingCr: 0, debit: 0, credit: 0, closingDr: 0, closingCr: 0 }
    );

    return {
      allGroupNames: names,
      groupedData: grouped,
      filteredGroups: visibleGroups,
      grandTotals: grand,
    };
  }, [summary, searchTerm, selectedGroupFilter]);

  const handleExpandAll = useCallback(() => {
    setExpandedGroups(new Set(allGroupNames));
  }, [allGroupNames]);

  const handleCollapseAll = useCallback(() => {
    setExpandedGroups(new Set());
  }, []);

  const handleOpenLedger = useCallback(
    (ledgerId: string) => {
      navigate(`/reports/ledger?ledgerId=${ledgerId}&from=${effectiveFrom}&to=${effectiveTo}`);
    },
    [navigate, effectiveFrom, effectiveTo]
  );

  const formatBalanceText = (val: number) => {
    const abs = Math.abs(val);
    if (abs < 0.005) return formatNumber(0);
    return `${formatNumber(abs)} ${val >= 0 ? 'Dr' : 'Cr'}`;
  };

  const formatSideTotalsText = (dr: number, cr: number) => {
    const parts: string[] = [];
    if (dr >= 0.005) parts.push(`${formatNumber(dr)} Dr`);
    if (cr >= 0.005) parts.push(`${formatNumber(cr)} Cr`);
    return parts.length > 0 ? parts.join(' / ') : formatNumber(0);
  };

  const reportCurrency = resolveReportCurrency(settings, company);
  const printSubtitle = [
    `${formatStatementDate(effectiveFrom, settings.dateFormat)} ${t('common.to')} ${formatStatementDate(effectiveTo, settings.dateFormat)}`,
    selectedGroupFilter !== 'ALL' ? `Group: ${selectedGroupFilter}` : '',
    searchTerm.trim() ? `Search: ${searchTerm.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const buildCashBankBooksHtml = () => {
    const fmtOrDash = (val: number) => (val > 0.004 ? formatBdAmount(val) : '—');
    const rows: ReportPrintRow[] = [];
    let totalLedgers = 0;

    filteredGroups.forEach((group) => {
      const grp = groupedData[group];
      totalLedgers += grp.items.length;
      rows.push({
        isGroupHeader: true,
        cells: [
          group,
          fmtOrDash(grp.openingDr),
          fmtOrDash(grp.openingCr),
          fmtOrDash(grp.debit),
          fmtOrDash(grp.credit),
          fmtOrDash(grp.closingDr),
          fmtOrDash(grp.closingCr),
        ],
      });

      grp.items.forEach((s: any) => {
        const op = Number(s.openingBalance || 0);
        const cl = Number(s.closingBalance || 0);
        const dr = Number(s.debit || 0);
        const cr = Number(s.credit || 0);
        rows.push({
          cells: [
            `  ${s.name || '—'}`,
            op > 0.004 ? formatBdAmount(op) : '—',
            op < -0.004 ? formatBdAmount(Math.abs(op)) : '—',
            fmtOrDash(dr),
            fmtOrDash(cr),
            cl > 0.004 ? formatBdAmount(cl) : '—',
            cl < -0.004 ? formatBdAmount(Math.abs(cl)) : '—',
          ],
        });
      });
    });

    if (filteredGroups.length > 0) {
      rows.push({
        isTotal: true,
        cells: [
          t('cbWb.grandTotal'),
          fmtOrDash(grandTotals.openingDr),
          fmtOrDash(grandTotals.openingCr),
          fmtOrDash(grandTotals.debit),
          fmtOrDash(grandTotals.credit),
          fmtOrDash(grandTotals.closingDr),
          fmtOrDash(grandTotals.closingCr),
        ],
      });
    }

    const closingNet = grandTotals.closingDr - grandTotals.closingCr;
    const closingSub =
      grandTotals.closingDr > 0.004 && grandTotals.closingCr > 0.004
        ? `Dr ${formatBdAmount(grandTotals.closingDr)} / Cr ${formatBdAmount(grandTotals.closingCr)}`
        : undefined;

    return buildReportPrintHtml({
      title: t('cbWb.title'),
      subtitle: printSubtitle,
      settings,
      company,
      orientation: 'landscape',
      summaryCards: [
        { label: 'Groups / Ledgers', value: `${filteredGroups.length} / ${totalLedgers}` },
        { label: `Total Debit (${reportCurrency})`, value: `${reportCurrency} ${formatBdAmount(grandTotals.debit)}` },
        { label: `Total Credit (${reportCurrency})`, value: `${reportCurrency} ${formatBdAmount(grandTotals.credit)}` },
        {
          label: `Closing Net (${reportCurrency})`,
          value: `${reportCurrency} ${formatDrCrAmount(closingNet)}`,
          subValue: closingSub,
        },
      ],
      sections: [
        {
          columns: [
            { label: t('cbWb.particulars'), align: 'left', width: '28%' },
            { label: `Opening Dr (${reportCurrency})`, align: 'right', width: '12%' },
            { label: `Opening Cr (${reportCurrency})`, align: 'right', width: '12%' },
            { label: `Receipts / Dr (${reportCurrency})`, align: 'right', width: '12%' },
            { label: `Payments / Cr (${reportCurrency})`, align: 'right', width: '12%' },
            { label: `Closing Dr (${reportCurrency})`, align: 'right', width: '12%' },
            { label: `Closing Cr (${reportCurrency})`, align: 'right', width: '12%' },
          ],
          rows,
          emptyMessage: 'No cash or bank accounts match the selected filters',
        },
      ],
    });
  };

  const handlePrint = () => {
    executePrint(buildCashBankBooksHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('cbWb.title'),
      subtitle: printSubtitle,
      fileName: `Cash_Bank_Summary_${sanitizeFileSegment(effectiveFrom)}_${sanitizeFileSegment(effectiveTo)}`,
      htmlContent: buildCashBankBooksHtml(),
      orientation: 'landscape',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    const rows: Record<string, any>[] = [];
    filteredGroups.forEach((group) => {
      groupedData[group].items.forEach((s: any) => {
        rows.push({
          group,
          particulars: s.name,
          opening: formatBalanceText(Number(s.openingBalance || 0)),
          debit: Number(Number(s.debit || 0).toFixed(2)),
          credit: Number(Number(s.credit || 0).toFixed(2)),
          closing: formatBalanceText(Number(s.closingBalance || 0)),
        });
      });
    });

    exportStructuredExcel({
      fileName: `Cash_Bank_Summary_${effectiveFrom}_to_${effectiveTo}`,
      sheetName: t('cbWb.title'),
      title: t('cbWb.title'),
      subtitle: `${effectiveFrom} ${t('common.to')} ${effectiveTo}`,
      headers: [
        t('cbWb.groupCol'),
        t('cbWb.particulars'),
        t('cbWb.openingBalance'),
        t('cbWb.debit'),
        t('cbWb.credit'),
        t('cbWb.closingBalance'),
      ],
      rows,
      footerRow: {
        group: '',
        particulars: t('cbWb.grandTotal'),
        opening: formatSideTotalsText(grandTotals.openingDr, grandTotals.openingCr),
        debit: Number(grandTotals.debit.toFixed(2)),
        credit: Number(grandTotals.credit.toFixed(2)),
        closing: formatSideTotalsText(grandTotals.closingDr, grandTotals.closingCr),
      },
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: t('cbWb.title'),
      subtitle: printSubtitle,
      settings,
      company,
      summaryLines: [
        `${t('cbWb.openingBalance')}: ${reportCurrency} ${formatSideTotalsText(grandTotals.openingDr, grandTotals.openingCr)}`,
        `${t('cbWb.debit')}: ${reportCurrency} ${formatBdAmount(grandTotals.debit)}`,
        `${t('cbWb.credit')}: ${reportCurrency} ${formatBdAmount(grandTotals.credit)}`,
        `${t('cbWb.closingBalance')}: ${reportCurrency} ${formatSideTotalsText(grandTotals.closingDr, grandTotals.closingCr)}`,
      ],
    });
  };

  const renderLedgerBalance = (val: number) => {
    const abs = Math.abs(val);
    if (abs < 0.005) {
      return <span className="text-muted-foreground font-normal">{formatCurrency(0)}</span>;
    }
    const isDr = val > 0;
    return (
      <span
        className={cn(
          isDr ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
        )}
      >
        {formatCurrency(abs)} {isDr ? 'Dr' : 'Cr'}
      </span>
    );
  };

  const renderSideTotals = (dr: number, cr: number) => {
    const hasDr = dr >= 0.005;
    const hasCr = cr >= 0.005;
    if (!hasDr && !hasCr) {
      return <span className="text-muted-foreground font-normal">{formatCurrency(0)}</span>;
    }
    return (
      <div className="flex flex-col items-end justify-center gap-0.5">
        {hasDr && (
          <span className="text-emerald-600 dark:text-emerald-400">
            {formatCurrency(dr)} Dr
          </span>
        )}
        {hasCr && (
          <span className="text-rose-600 dark:text-rose-400">
            {formatCurrency(cr)} Cr
          </span>
        )}
      </div>
    );
  };

  if (isWorkbenchMode) {
    return (
      <CashBankBooksWorkbench
        loading={loading}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        allGroupNames={allGroupNames}
        selectedGroupFilter={selectedGroupFilter}
        onSelectedGroupFilterChange={setSelectedGroupFilter}
        groupedData={groupedData}
        filteredGroups={filteredGroups}
        expandedGroups={expandedGroups}
        onToggleGroup={toggleGroup}
        onExpandAll={handleExpandAll}
        onCollapseAll={handleCollapseAll}
        grandTotals={grandTotals}
        stripeView={stripeView}
        onToggleStripeView={toggleStripeView}
        onRefresh={fetchSummary}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
        onOpenLedger={handleOpenLedger}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-background font-mono transition-colors overflow-hidden">
      {/* Fixed Header Section */}
      <div className="flex-none sticky top-0 bg-background border-b border-border shadow-sm px-4 lg:px-6 py-4 space-y-6 z-30">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate(-1)}
              className="p-2 hover:bg-foreground/5 rounded-full transition-colors"
              title={t('common.back')}
            >
              <ArrowLeft className="w-6 h-6 text-foreground" />
            </button>
            <EditableHeader
              pageId="cash_bank_books"
              defaultTitle={t('cbWb.title')}
              defaultSubtitle={t('cbWb.subtitle')}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={fetchSummary}
              disabled={loading}
              className="flex items-center gap-2 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground bg-card border border-border hover:text-foreground hover:border-foreground transition-all disabled:opacity-50"
              title={t('wb.refresh')}
            >
              <RotateCw className={cn('w-4 h-4', loading && 'animate-spin')} />
            </button>
            <button
              onClick={handleDownloadExcel}
              className="flex items-center gap-2 px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 hover:bg-emerald-600 hover:text-white transition-all"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Excel
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-2 px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground bg-card border border-border hover:text-foreground hover:border-foreground transition-all"
            >
              <Printer className="w-4 h-4" />
              {t('common.print')}
            </button>
            <button
              onClick={handleDownloadPDF}
              className="flex items-center gap-2 px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-background bg-foreground hover:opacity-90 transition-all shadow-sm"
            >
              <Download className="w-4 h-4" />
              {t('common.downloadPdf')}
            </button>
            <button
              onClick={handleEmailReport}
              className="flex items-center gap-2 px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground bg-card border border-border hover:text-foreground hover:border-foreground transition-all"
            >
              <Mail className="w-4 h-4" />
              Email
            </button>
          </div>
        </div>

        <div className="bg-card p-4 rounded-xl border border-border shadow-sm transition-colors">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder={t('cbWb.searchPlaceholder')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-background border border-border rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none text-sm text-foreground"
              />
            </div>
            <div className="flex items-center gap-2">
              <DateInput
                value={dateRange.from}
                onChange={(val) => setDateRange({ ...dateRange, from: val })}
                fieldSize="semi-compact"
                className="w-[140px] shrink-0"
                inputClassName="px-3 py-2 bg-background border border-border rounded-lg focus:ring-2 focus:ring-primary text-sm text-foreground h-9"
              />
              <span className="text-muted-foreground text-xs uppercase font-bold tracking-widest">
                {t('common.to')}
              </span>
              <DateInput
                value={dateRange.to}
                onChange={(val) => setDateRange({ ...dateRange, to: val })}
                fieldSize="semi-compact"
                className="w-[140px] shrink-0"
                inputClassName="px-3 py-2 bg-background border border-border rounded-lg focus:ring-2 focus:ring-primary text-sm text-foreground h-9"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Content Section */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-0">
        <div className="p-4 lg:p-6">
          <div id="cash-bank-report" className="bg-card rounded-xl border border-border shadow-sm transition-colors overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse font-mono border-separate border-spacing-0">
                <thead className="sticky top-0 z-10 bg-background shadow-sm">
                  <tr className="bg-foreground/5 border-b border-border">
                    <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground border-b border-border align-middle">
                      {t('cbWb.particulars')}
                    </th>
                    <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-right border-b border-border align-middle">
                      {t('cbWb.openingBalance')}
                    </th>
                    <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-right border-b border-border align-middle">
                      {t('cbWb.debit')}
                    </th>
                    <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-right border-b border-border align-middle">
                      {t('cbWb.credit')}
                    </th>
                    <th className="px-6 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-right border-b border-border align-middle">
                      {t('cbWb.closingBalance')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center align-middle">
                        <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" />
                      </td>
                    </tr>
                  ) : filteredGroups.length > 0 ? (
                    filteredGroups.map((group) => (
                      <React.Fragment key={group}>
                        {/* Group Row */}
                        <tr
                          className="bg-foreground/[0.02] hover:bg-foreground/[0.04] transition-colors cursor-pointer group"
                          onClick={() => toggleGroup(group)}
                        >
                          <td className="px-6 py-4 text-sm font-bold text-foreground align-middle">
                            <div className="flex items-center gap-2">
                              <div
                                className={cn(
                                  'w-4 h-4 flex items-center justify-center transition-transform shrink-0',
                                  expandedGroups.has(group) ? 'rotate-90' : ''
                                )}
                              >
                                <ChevronRight className="w-3 h-3" />
                              </div>
                              <span>{group}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-sm font-bold text-right border-x border-transparent align-middle tabular-nums">
                            {renderSideTotals(groupedData[group].openingDr, groupedData[group].openingCr)}
                          </td>
                          <td className="px-6 py-4 text-sm font-bold text-emerald-600 dark:text-emerald-400 text-right border-x border-transparent align-middle tabular-nums">
                            {formatCurrency(groupedData[group].debit)}
                          </td>
                          <td className="px-6 py-4 text-sm font-bold text-rose-600 dark:text-rose-400 text-right border-x border-transparent align-middle tabular-nums">
                            {formatCurrency(groupedData[group].credit)}
                          </td>
                          <td className="px-6 py-4 text-sm font-bold text-right border-x border-transparent align-middle tabular-nums">
                            {renderSideTotals(groupedData[group].closingDr, groupedData[group].closingCr)}
                          </td>
                        </tr>
                        {/* Ledger Rows */}
                        {expandedGroups.has(group) &&
                          groupedData[group].items.map((s: any) => (
                            <tr
                              key={s.id}
                              className="hover:bg-foreground/5 transition-colors cursor-pointer"
                              onClick={() => handleOpenLedger(s.id)}
                            >
                              <td className="px-12 py-3 text-sm text-muted-foreground italic align-middle">
                                {s.name}
                              </td>
                              <td className="px-6 py-3 text-xs text-right align-middle tabular-nums">
                                {renderLedgerBalance(Number(s.openingBalance || 0))}
                              </td>
                              <td className="px-6 py-3 text-xs text-emerald-600 dark:text-emerald-400 text-right align-middle tabular-nums">
                                {formatCurrency(s.debit)}
                              </td>
                              <td className="px-6 py-3 text-xs text-rose-600 dark:text-rose-400 text-right align-middle tabular-nums">
                                {formatCurrency(s.credit)}
                              </td>
                              <td className="px-6 py-3 text-xs font-semibold text-right align-middle tabular-nums">
                                {renderLedgerBalance(Number(s.closingBalance || 0))}
                              </td>
                            </tr>
                          ))}
                      </React.Fragment>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-6 py-12 text-center text-muted-foreground tracking-widest text-[10px] align-middle"
                      >
                        {t('cbWb.noLedgers')}
                      </td>
                    </tr>
                  )}
                </tbody>
                {!loading && filteredGroups.length > 0 && (
                  <tfoot className="sticky bottom-0 bg-background border-t-2 border-border shadow-[0_-2px_4px_rgba(0,0,0,0.05)] z-20">
                    <tr className="bg-background font-bold">
                      <td className="px-6 py-4 text-[10px] uppercase tracking-widest text-muted-foreground align-middle">
                        {t('cbWb.grandTotal')}
                      </td>
                      <td className="px-6 py-4 text-right text-sm align-middle tabular-nums">
                        {renderSideTotals(grandTotals.openingDr, grandTotals.openingCr)}
                      </td>
                      <td className="px-6 py-4 text-right text-emerald-600 dark:text-emerald-400 text-sm align-middle tabular-nums">
                        {formatCurrency(grandTotals.debit)}
                      </td>
                      <td className="px-6 py-4 text-right text-rose-600 dark:text-rose-400 text-sm align-middle tabular-nums">
                        {formatCurrency(grandTotals.credit)}
                      </td>
                      <td className="px-6 py-4 text-right text-sm align-middle tabular-nums">
                        {renderSideTotals(grandTotals.closingDr, grandTotals.closingCr)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
