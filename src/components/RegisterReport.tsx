import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Printer, Download, ArrowLeft, Loader2, MoreVertical, FileSpreadsheet, Mail, RotateCw } from 'lucide-react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { formatCurrency, formatNumber, formatVoucherNo, cn } from '../lib/utils';
import { DateInput } from './DateInput';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { EditableHeader } from './EditableHeader';
import { useSettings } from '../contexts/SettingsContext';
import { ReportPrintHeader, ReportPrintFooter } from './ReportPrintHeader';
import { buildReportPrintHtml, executePrint, type ReportPrintRow } from '../utils/printUtils';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { printToPDF } from '../utils/pdfExportService';
import {
  formatStatementDate,
  formatVoucherRefDisplay,
  normalizeStatementDatePair,
  resolveReportCurrency,
  sanitizeFileSegment,
} from '../utils/reports/financialStatementReports';
import { VoucherContextMenu } from './TableContextMenu';
import { RegisterReportWorkbench } from './reports/RegisterReportWorkbench';

interface RegisterReportProps {
  type: 'Contra' | 'Payment' | 'Receipt' | 'Sales' | 'Purchase' | 'Journal' | 'Stock Transfer' | 'Physical Stock';
  title: string;
}

export function RegisterReport({ type, title }: RegisterReportProps) {
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const navigate = useNavigate();
  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const defaultFromDate = useMemo(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1).toLocaleDateString('en-CA'),
    []
  );
  const defaultToDate = useMemo(() => new Date().toLocaleDateString('en-CA'), []);

  const [loading, setLoading] = useState(true);
  const [vouchers, setVouchers] = useState<any[]>([]);
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [stripeView, setStripeView] = useState(false);
  const [dateRange, setDateRange] = useState({
    from: defaultFromDate,
    to: defaultToDate,
  });
  const [contextMenu, setContextMenu] = useState<{
    isOpen: boolean;
    position: { x: number; y: number } | null;
    voucher: any;
    particulars?: string;
    amount?: number;
    date?: string;
  }>({
    isOpen: false,
    position: null,
    voucher: null,
  });

  const fetchData = async (forceRefresh = false) => {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const [vData, lData] = await Promise.all([
        erpService.getVouchersByType(user.companyId, type, dateRange.from, dateRange.to, forceRefresh),
        erpService.getLedgers(user.companyId),
      ]);
      setVouchers(vData || []);
      setLedgers(lData || []);
    } catch (err) {
      console.error(`Error fetching ${type} register:`, err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(false);
  }, [user?.companyId, type, dateRange.from, dateRange.to]);

  const handleFromDateChange = (val: string) => {
    setDateRange((prev) => ({
      from: val,
      to: prev.to && val > prev.to ? val : prev.to,
    }));
  };

  const handleToDateChange = (val: string) => {
    setDateRange((prev) => ({
      from: prev.from && val < prev.from ? val : prev.from,
      to: val,
    }));
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setDateRange({ from: defaultFromDate, to: defaultToDate });
  };

  const getCounterpartyName = (v: any) => {
    const entries =
      Array.isArray(v?.entries) && v.entries.length > 0
        ? v.entries
        : Array.isArray(v?.voucher_entries)
          ? v.voucher_entries
          : [];
    if (entries.length === 0) return v.party_ledger_name || v.particulars || t('regWb.multipleLedgers');

    const findLedger = (id: any) => ledgers.find((l) => String(l.id) === String(id));

    const isBankCash = (l: any) => {
      const name = String(l.name || '').toLowerCase();
      const group = String(l.ledger_groups?.name || l.group_name || '').toLowerCase();
      return (
        name.includes('cash') ||
        name.includes('bank') ||
        group.includes('cash') ||
        group.includes('bank')
      );
    };

    if (['Receipt', 'Payment', 'Contra'].includes(v.v_type)) {
      const otherEntries = entries.filter((e: any) => {
        const ledger = findLedger(e.ledger_id);
        return ledger ? !isBankCash(ledger) : true;
      });

      if (otherEntries.length === 1) {
        return (
          findLedger(otherEntries[0].ledger_id)?.name ||
          otherEntries[0].ledger_name ||
          v.party_ledger_name ||
          v.particulars ||
          t('regWb.generalLedger')
        );
      } else if (otherEntries.length > 1) {
        const names = otherEntries
          .map((e: any) => findLedger(e.ledger_id)?.name || e.ledger_name)
          .filter(Boolean);
        return names.length > 0 ? names.join(', ') : t('regWb.multipleLedgers');
      }
    }

    if (['Sales', 'Purchase'].includes(v.v_type)) {
      const isSalesPurchaseAccount = (l: any) => {
        const name = String(l.name || '').toLowerCase();
        const group = String(l.ledger_groups?.name || l.group_name || '').toLowerCase();
        return (
          group.includes('sales') ||
          group.includes('purchase') ||
          name.includes('sales account') ||
          name.includes('purchase account')
        );
      };

      const otherEntries = entries.filter((e: any) => {
        const ledger = findLedger(e.ledger_id);
        return ledger ? !isSalesPurchaseAccount(ledger) : true;
      });
      if (otherEntries.length > 0) {
        const foundName =
          findLedger(otherEntries[0].ledger_id)?.name || otherEntries[0].ledger_name;
        if (foundName) return foundName;
      }
    }

    if (v.v_type === 'Journal') {
      const drEntries = entries.filter((e: any) => e.type === 'Dr' || Number(e.debit || 0) > 0);
      if (drEntries.length > 0) {
        return (
          findLedger(drEntries[0].ledger_id)?.name ||
          drEntries[0].ledger_name ||
          t('regWb.journalEntry')
        );
      }
    }

    return (
      v.party_ledger_name ||
      v.particulars ||
      entries[0]?.ledger_name ||
      t('regWb.generalAccount')
    );
  };

  const filteredVouchers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return vouchers;
    return vouchers.filter((v) => {
      const vNo = String(v.v_no || v.reference_no || '').toLowerCase();
      const sNo = String(v.serial_no || v.auto_serial_no || '').toLowerCase();
      const party = String(v.party_ledger_name || '').toLowerCase();
      const counterparty = getCounterpartyName(v).toLowerCase();
      const narration = String(v.narration || '').toLowerCase();
      return (
        vNo.includes(q) ||
        sNo.includes(q) ||
        party.includes(q) ||
        counterparty.includes(q) ||
        narration.includes(q)
      );
    });
  }, [vouchers, searchTerm, ledgers]);

  const totalAmount = useMemo(
    () => filteredVouchers.reduce((sum, v) => sum + (Number(v.total_amount) || 0), 0),
    [filteredVouchers]
  );

  const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(dateRange.from, dateRange.to);
  const reportCurrency = resolveReportCurrency(settings, company);
  const reportSubtitle = [
    `${t('common.from')} ${formatStatementDate(effectiveStart, settings.dateFormat)} ${t('common.to')} ${formatStatementDate(effectiveEnd, settings.dateFormat)}`,
    searchTerm.trim() ? `Search: ${searchTerm.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const buildRegisterPrintHtml = () => {
    const rows: ReportPrintRow[] = filteredVouchers.map((v, idx) => ({
      cells: [
        String(idx + 1),
        formatStatementDate(v.v_date || v.date, settings.dateFormat),
        formatVoucherRefDisplay(v),
        String(v.serial_no || v.auto_serial_no || '—'),
        getCounterpartyName(v),
        formatCurrency(Number(v.total_amount) || 0, reportCurrency),
      ],
    }));

    if (filteredVouchers.length > 0) {
      rows.push({
        cells: [
          '',
          '',
          '',
          '',
          t('regWb.totalValue'),
          formatCurrency(totalAmount, reportCurrency),
        ],
        isTotal: true,
      });
    }

    return buildReportPrintHtml({
      title,
      subtitle: reportSubtitle,
      settings,
      company,
      orientation: 'portrait',
      summaryCards: [
        { label: t('regWb.colVoucherType'), value: type },
        { label: t('regWb.totalVouchers'), value: String(filteredVouchers.length) },
        { label: t('regWb.totalValue'), value: formatCurrency(totalAmount, reportCurrency) },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '6%' },
            { label: t('regWb.colDate'), width: '13%' },
            { label: t('regWb.colRefNo'), width: '14%' },
            { label: t('regWb.colSerialNo'), align: 'center', width: '10%' },
            { label: t('regWb.colParticulars'), width: '38%' },
            { label: `${t('regWb.colAmount')} (${reportCurrency})`, align: 'right', width: '19%' },
          ],
          rows,
          emptyMessage: t('regWb.empty'),
        },
      ],
    });
  };

  const handlePrint = () => {
    executePrint(buildRegisterPrintHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title,
      subtitle: reportSubtitle,
      fileName: `${sanitizeFileSegment(type, 'Register')}_Register_${sanitizeFileSegment(effectiveStart)}_to_${sanitizeFileSegment(effectiveEnd)}`,
      htmlContent: buildRegisterPrintHtml(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    exportStructuredExcel({
      fileName: `${type}_Register_${dateRange.from}_to_${dateRange.to}`,
      sheetName: `${type} Register`.slice(0, 31),
      title,
      subtitle: reportSubtitle,
      headers: [
        t('regWb.colDate'),
        t('regWb.colRefNo'),
        t('regWb.colSerialNo'),
        t('regWb.colParticulars'),
        t('regWb.colVoucherType'),
        t('regWb.colAmount'),
      ],
      rows: filteredVouchers.map((v) => ({
        date: formatReportDate(v.v_date, settings.dateFormat),
        ref_no: formatVoucherNo(v.v_no || v.reference_no || '-'),
        serial_no: v.serial_no || v.auto_serial_no || '-',
        particulars: getCounterpartyName(v),
        voucher_type: v.v_type || type,
        amount: Number(v.total_amount) || 0,
      })),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title,
      subtitle: reportSubtitle,
      settings,
      company,
      summaryLines: [
        `${t('regWb.totalVouchers')}: ${formatNumber(filteredVouchers.length)}`,
        `${t('regWb.totalValue')}: ${formatCurrency(totalAmount)}`,
        ...filteredVouchers
          .slice(0, 10)
          .map(
            (v) =>
              `${formatReportDate(v.v_date, settings.dateFormat)} | ${formatVoucherNo(v.v_no || v.reference_no || '-')} | ${getCounterpartyName(v)} | ${formatCurrency(Number(v.total_amount) || 0)}`
          ),
      ],
    });
  };

  return (
    <>
      {isWorkbenchMode ? (
        <RegisterReportWorkbench
          type={type}
          loading={loading}
          vouchers={filteredVouchers}
          searchTerm={searchTerm}
          onSearchTermChange={setSearchTerm}
          fromDate={dateRange.from}
          toDate={dateRange.to}
          onFromDateChange={handleFromDateChange}
          onToDateChange={handleToDateChange}
          totalAmount={totalAmount}
          dateFormat={settings.dateFormat}
          stripeView={stripeView}
          onToggleStripeView={() => setStripeView((p) => !p)}
          getCounterpartyName={getCounterpartyName}
          onOpenVoucher={(voucherId) => navigate(`/vouchers/view/${voucherId}`)}
          onContextMenu={(e, v) => {
            e.preventDefault();
            setContextMenu({
              isOpen: true,
              position: { x: e.clientX, y: e.clientY },
              voucher: v,
              particulars: getCounterpartyName(v),
              amount: v.total_amount,
              date: v.v_date,
            });
          }}
          onActionButtonClick={(ev, v) => {
            ev.stopPropagation();
            const rect = ev.currentTarget.getBoundingClientRect();
            setContextMenu({
              isOpen: true,
              position: { x: rect.left - 180, y: rect.bottom + 4 },
              voucher: v,
              particulars: getCounterpartyName(v),
              amount: v.total_amount,
              date: v.v_date,
            });
          }}
          onRefresh={() => fetchData(true)}
          onResetFilters={handleResetFilters}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleDownloadExcel}
          onEmailReport={handleEmailReport}
        />
      ) : (
        <div className="h-full flex flex-col overflow-hidden bg-background text-foreground">
          <div className="p-6 pb-4 shrink-0">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-4">
                <button
                  onClick={() => navigate(-1)}
                  className="p-2 hover:bg-muted rounded-full transition-colors text-foreground cursor-pointer"
                  title={t('common.back')}
                >
                  <ArrowLeft className="w-6 h-6" />
                </button>
                <EditableHeader
                  pageId={`register_${type.toLowerCase()}`}
                  defaultTitle={title}
                  defaultSubtitle={`${t('regWb.subtitlePrefix')} ${type}`}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => fetchData(true)}
                  disabled={loading}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors cursor-pointer"
                >
                  <RotateCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
                  {t('wb.refresh')}
                </button>
                <button
                  onClick={handleDownloadExcel}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  {t('negWb.excel')}
                </button>
                <button
                  onClick={handlePrint}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t('common.print')}
                </button>
                <button
                  onClick={handleDownloadPDF}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-primary-foreground bg-primary rounded-lg hover:bg-primary/90 transition-colors shadow-sm cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('vdWb.printToPdf')}
                </button>
                <button
                  onClick={handleEmailReport}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {t('negWb.email')}
                </button>
              </div>
            </div>

            <div className="bg-card p-4 rounded-xl border border-border shadow-sm">
              <div className="flex flex-col md:flex-row gap-4">
                <div className="flex-1 relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder={t('regWb.searchPlaceholder')}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 bg-background border border-border text-foreground rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-sm"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <DateInput
                    value={dateRange.from}
                    onChange={handleFromDateChange}
                    className="w-32"
                  />
                  <span className="text-muted-foreground font-bold uppercase text-[9px] px-1 italic">
                    {t('common.to')}
                  </span>
                  <DateInput
                    value={dateRange.to}
                    onChange={handleToDateChange}
                    className="w-32"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-hidden p-6 pt-0">
            <div
              id="register-report"
              className="h-full bg-card rounded-xl border border-border shadow-sm flex flex-col min-h-0 print:p-8 print:border-none print:shadow-none"
            >
              <div className="shrink-0">
                <ReportPrintHeader title={title} subtitle={reportSubtitle} />
              </div>

              <div className="flex-1 overflow-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-20 bg-muted shadow-sm">
                    <tr className="border-b border-border">
                      <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-muted-foreground align-middle">
                        {t('regWb.colDate')}
                      </th>
                      <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-muted-foreground align-middle">
                        {t('regWb.colRefNo')}
                      </th>
                      <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-muted-foreground align-middle">
                        {t('regWb.colSerialNo')}
                      </th>
                      <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-muted-foreground align-middle">
                        {t('regWb.colParticulars')}
                      </th>
                      <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-muted-foreground align-middle">
                        {t('regWb.colVoucherType')}
                      </th>
                      <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-muted-foreground text-right align-middle">
                        {t('regWb.colAmount')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {loading ? (
                      <tr>
                        <td colSpan={6} className="px-6 py-12 text-center align-middle">
                          <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" />
                        </td>
                      </tr>
                    ) : filteredVouchers.length > 0 ? (
                      filteredVouchers.map((v) => (
                        <tr
                          key={v.id}
                          className="hover:bg-muted/40 transition-colors cursor-pointer group"
                          onClick={() => navigate(`/vouchers/view/${v.id}`)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setContextMenu({
                              isOpen: true,
                              position: { x: e.clientX, y: e.clientY },
                              voucher: v,
                              particulars: getCounterpartyName(v),
                              amount: v.total_amount,
                              date: v.v_date,
                            });
                          }}
                        >
                          <td className="px-6 py-4 text-sm text-muted-foreground align-middle">
                            {formatReportDate(v.v_date, settings.dateFormat)}
                          </td>
                          <td className="px-6 py-4 text-sm font-medium text-foreground align-middle">
                            {formatVoucherNo(v.v_no || v.reference_no || '-')}
                          </td>
                          <td className="px-6 py-4 text-sm font-mono text-emerald-600 dark:text-emerald-400 align-middle">
                            {v.serial_no || v.auto_serial_no || '-'}
                          </td>
                          <td className="px-6 py-4 text-sm text-muted-foreground align-middle">
                            <div className="font-medium text-foreground group-hover:text-primary transition-colors">
                              {getCounterpartyName(v)}
                            </div>
                            {v.narration && (
                              <div className="text-xs text-muted-foreground mt-1 italic line-clamp-1">
                                {v.narration}
                              </div>
                            )}
                          </td>
                          <td className="px-6 py-4 text-sm text-muted-foreground align-middle">
                            {v.v_type}
                          </td>
                          <td className="px-6 py-4 text-sm font-bold text-foreground text-right align-middle">
                            <div className="flex items-center justify-end gap-2">
                              <span>{formatCurrency(Number(v.total_amount) || 0)}</span>
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  const rect = ev.currentTarget.getBoundingClientRect();
                                  setContextMenu({
                                    isOpen: true,
                                    position: { x: rect.left - 180, y: rect.bottom + 4 },
                                    voucher: v,
                                    particulars: getCounterpartyName(v),
                                    amount: v.total_amount,
                                    date: v.v_date,
                                  });
                                }}
                                className="opacity-0 group-hover:opacity-100 p-1 hover:bg-muted rounded text-muted-foreground hover:text-foreground transition-opacity cursor-pointer"
                                title={t('regWb.actionsTip')}
                              >
                                <MoreVertical className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground align-middle">
                          {t('regWb.empty')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {filteredVouchers.length > 0 && (
                <div className="shrink-0 bg-muted/50 p-6 flex justify-between items-center font-bold border-t border-border">
                  <span className="text-foreground uppercase tracking-widest text-[10px] font-mono">
                    {t('common.total')}
                  </span>
                  <span className="text-primary text-lg">{formatCurrency(totalAmount)}</span>
                </div>
              )}

              <div className="print:block hidden">
                <ReportPrintFooter />
              </div>
            </div>
          </div>
        </div>
      )}

      <VoucherContextMenu
        isOpen={contextMenu.isOpen}
        position={contextMenu.position}
        onClose={() => setContextMenu((prev) => ({ ...prev, isOpen: false, position: null }))}
        voucher={contextMenu.voucher}
        particulars={contextMenu.particulars}
        amount={contextMenu.amount}
        date={contextMenu.date}
        onRefresh={() => fetchData(true)}
        onDeleted={() => fetchData(false)}
      />
    </>
  );
}
