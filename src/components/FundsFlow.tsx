import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Printer,
  Download,
  FileSpreadsheet,
  Mail,
  PlusCircle,
  MinusCircle,
  Wallet,
  RotateCw,
} from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { formatCurrency, formatNumber, cn, parseEntryDate } from '../lib/utils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { buildReportPrintHtml, executePrint, type ReportPrintRow } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import {
  formatStatementDate,
  resolveReportCurrency,
  sanitizeFileSegment,
} from '../utils/reports/financialStatementReports';
import { DateInput } from './DateInput';
import { FundsFlowWorkbench } from './reports/FundsFlowWorkbench';

export function FundsFlow() {
  const { user, company } = useAuth();
  const settings = useSettings();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_funds_flow') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = useCallback(() => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_funds_flow', String(next));
      } catch {}
      return next;
    });
  }, []);

  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState({
    from: new Date(new Date().getFullYear(), 0, 1).toLocaleDateString('en-CA'),
    to: new Date().toLocaleDateString('en-CA'),
  });

  const [sources, setSources] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [workingCapitalChange, setWorkingCapitalChange] = useState(0);

  const effectiveFrom = dateRange.from <= dateRange.to ? dateRange.from : dateRange.to;
  const effectiveTo = dateRange.from <= dateRange.to ? dateRange.to : dateRange.from;

  const tRef = useRef(t);
  tRef.current = t;
  const reqIdRef = useRef(0);
  const lastCompanyIdRef = useRef<string | undefined>(undefined);

  const fetchFundsFlow = useCallback(async (forceRefresh = false) => {
    const companyId = user?.companyId;
    if (!companyId) return;
    const reqId = ++reqIdRef.current;
    const allowNetwork = erpService.canQueryNetwork();
    const effectiveForce = forceRefresh && allowNetwork;
    setLoading(true);
    try {
      const [ledgers, vEntries] = allowNetwork
        ? await Promise.all([
            erpService.getLedgers(companyId, effectiveForce),
            erpService.getVoucherEntriesByDate(companyId, effectiveTo, effectiveForce),
          ])
        : [
            erpService.getCachedCollectionSnapshot('ledgers', companyId) || [],
            erpService.getCachedCollectionSnapshot('voucher_entries', companyId) || [],
          ];

      if (reqId !== reqIdRef.current) return;

      const fromDate = parseEntryDate(effectiveFrom, null);
      const toDate = parseEntryDate(effectiveTo, null);
      toDate.setHours(23, 59, 59, 999);

      const ledgerMap = new Map<string, any>();
      ledgers.forEach((l) => ledgerMap.set(l.id, l));

      const periodEntries = (vEntries || []).filter((entry: any) => {
        const entryDate = parseEntryDate(entry.v_date || entry.date, entry.createdAt);
        return entryDate >= fromDate && entryDate <= toDate;
      });

      const sourceItems: any[] = [];
      const applicationItems: any[] = [];

      const isNonCurrentCapitalOrAssetLedger = (l: any): boolean => {
        const nat = String(l.nature || l.ledger_groups?.nature || '').trim();
        const gName = String(l.group_name || l.ledger_groups?.name || '').toLowerCase().trim();
        if (!gName || nat === 'Expense' || nat === 'Income' || gName.includes('expense') || gName.includes('income')) {
          return false;
        }
        if ((nat === 'Asset' || !nat) && (gName.includes('fixed asset') || gName.includes('investment'))) {
          return true;
        }
        if (
          (nat === 'Liability' || !nat) &&
          !gName.includes('loans & advances') &&
          (
            gName.includes('capital account') ||
            gName.includes('capital') ||
            gName.includes('reserve') ||
            gName.includes('loans (liability)') ||
            gName.includes('secured loan') ||
            gName.includes('unsecured loan')
          )
        ) {
          return true;
        }
        return false;
      };
      const nonCurrentIds = new Set(ledgers.filter(isNonCurrentCapitalOrAssetLedger).map((l) => l.id));

      let income = 0;
      let expense = 0;

      periodEntries.forEach((entry: any) => {
        const ledger = ledgerMap.get(entry.ledger_id);
        if (!ledger) return;
        const debit = Number(entry.debit) || 0;
        const credit = Number(entry.credit) || 0;

        if (nonCurrentIds.has(entry.ledger_id)) {
          const amount = credit - debit;
          if (amount > 0) {
            sourceItems.push({ name: ledger.name, amount });
          } else if (amount < 0) {
            applicationItems.push({ name: ledger.name, amount: Math.abs(amount) });
          }
        }

        const ledgerNature = String(ledger.nature || ledger.ledger_groups?.nature || '').trim();
        if (ledgerNature === 'Income') {
          income += credit - debit;
        } else if (ledgerNature === 'Expense') {
          expense += debit - credit;
        }
      });

      const fundsFromOps = income - expense;
      if (fundsFromOps > 0) {
        sourceItems.push({ name: tRef.current('ffWb.fundsFromOps'), amount: fundsFromOps });
      } else if (fundsFromOps < 0) {
        applicationItems.push({ name: tRef.current('ffWb.lossFromOps'), amount: Math.abs(fundsFromOps) });
      }

      const groupItems = (items: any[]) => {
        const grouped: Record<string, number> = {};
        items.forEach((item) => {
          grouped[item.name] = (grouped[item.name] || 0) + item.amount;
        });
        return Object.entries(grouped)
          .filter(([, amount]) => Math.abs(amount) >= 0.005)
          .map(([name, amount]) => ({ name, amount }));
      };

      const finalSources = groupItems(sourceItems);
      const finalApps = groupItems(applicationItems);

      if (reqId !== reqIdRef.current) return;
      setSources(finalSources);
      setApplications(finalApps);

      const totalSrc = finalSources.reduce((sum, i) => sum + i.amount, 0);
      const totalApp = finalApps.reduce((sum, i) => sum + i.amount, 0);
      setWorkingCapitalChange(totalSrc - totalApp);
    } catch (err) {
      if (reqId === reqIdRef.current) {
        console.error('Error fetching funds flow:', err);
      }
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [user?.companyId, effectiveFrom, effectiveTo]);

  useEffect(() => {
    const companyId = user?.companyId;
    if (lastCompanyIdRef.current !== undefined && lastCompanyIdRef.current !== companyId) {
      setSources([]);
      setApplications([]);
      setWorkingCapitalChange(0);
    }
    lastCompanyIdRef.current = companyId;
    fetchFundsFlow();
  }, [fetchFundsFlow, user?.companyId]);

  const totalSources = sources.reduce((sum, item) => sum + item.amount, 0);
  const totalApplications = applications.reduce((sum, item) => sum + item.amount, 0);
  const reportCurrency = resolveReportCurrency(settings, company);
  const periodSubtitle = `${formatStatementDate(effectiveFrom, settings.dateFormat)} ${t('common.to')} ${formatStatementDate(effectiveTo, settings.dateFormat)}`;

  const buildFundsFlowHtml = () => {
    const wcLabel =
      workingCapitalChange >= 0
        ? `${t('ffWb.increaseOf')} ${formatCurrency(Math.abs(workingCapitalChange), reportCurrency)}`
        : `${t('ffWb.decreaseOf')} ${formatCurrency(Math.abs(workingCapitalChange), reportCurrency)}`;

    const sourceRows: ReportPrintRow[] = sources.map((item) => ({
      cells: [item.name, formatCurrency(item.amount, reportCurrency)],
      tone: 'positive',
    }));
    if (sources.length > 0) {
      sourceRows.push({
        cells: [t('ffWb.totalSources'), formatCurrency(totalSources, reportCurrency)],
        isTotal: true,
        tone: 'positive',
      });
    }

    const applicationRows: ReportPrintRow[] = applications.map((item) => ({
      cells: [item.name, formatCurrency(item.amount, reportCurrency)],
      tone: 'negative',
    }));
    if (applications.length > 0) {
      applicationRows.push({
        cells: [t('ffWb.totalApplications'), formatCurrency(totalApplications, reportCurrency)],
        isTotal: true,
        tone: 'negative',
      });
    }

    return buildReportPrintHtml({
      title: t('ffWb.title'),
      subtitle: periodSubtitle,
      settings,
      company,
      orientation: 'portrait',
      summaryCards: [
        { label: t('ffWb.totalSources'), value: formatCurrency(totalSources, reportCurrency) },
        { label: t('ffWb.totalApplications'), value: formatCurrency(totalApplications, reportCurrency) },
        { label: t('ffWb.netWorkingCapital'), value: wcLabel },
      ],
      sections: [
        {
          heading: t('ffWb.sourcesTitle'),
          columns: [
            { label: t('ffWb.particulars'), width: '72%' },
            { label: `${t('ffWb.amount')} (${reportCurrency})`, align: 'right', width: '28%' },
          ],
          rows: sourceRows,
          emptyMessage: t('ffWb.noSources'),
        },
        {
          heading: t('ffWb.applicationsTitle'),
          columns: [
            { label: t('ffWb.particulars'), width: '72%' },
            { label: `${t('ffWb.amount')} (${reportCurrency})`, align: 'right', width: '28%' },
          ],
          rows: applicationRows,
          emptyMessage: t('ffWb.noApplications'),
        },
      ],
      note: t('ffWb.wcDescription'),
    });
  };

  const handlePrint = () => {
    executePrint(buildFundsFlowHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('ffWb.title'),
      subtitle: periodSubtitle,
      fileName: `Funds_Flow_${sanitizeFileSegment(effectiveFrom)}_to_${sanitizeFileSegment(effectiveTo)}`,
      htmlContent: buildFundsFlowHtml(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    const rows: Record<string, any>[] = [
      ...sources.map((item) => ({
        category: t('ffWb.sourcesTitle'),
        particulars: item.name,
        amount: Number(item.amount.toFixed(2)),
      })),
      {
        category: t('ffWb.sourcesTitle'),
        particulars: t('ffWb.totalSources'),
        amount: Number(totalSources.toFixed(2)),
      },
      ...applications.map((item) => ({
        category: t('ffWb.applicationsTitle'),
        particulars: item.name,
        amount: Number(item.amount.toFixed(2)),
      })),
      {
        category: t('ffWb.applicationsTitle'),
        particulars: t('ffWb.totalApplications'),
        amount: Number(totalApplications.toFixed(2)),
      },
    ];

    exportStructuredExcel({
      fileName: `Funds_Flow_${effectiveFrom}_to_${effectiveTo}`,
      sheetName: t('ffWb.title'),
      title: t('ffWb.title'),
      subtitle: periodSubtitle,
      headers: [t('ffWb.category'), t('ffWb.particulars'), t('ffWb.amount')],
      rows,
      footerRow: {
        category: t('ffWb.netWorkingCapital'),
        particulars:
          workingCapitalChange >= 0 ? t('ffWb.netIncreaseWc') : t('ffWb.netDecreaseWc'),
        amount: Number(workingCapitalChange.toFixed(2)),
      },
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: t('ffWb.title'),
      subtitle: periodSubtitle,
      settings,
      company,
      summaryLines: [
        `${t('ffWb.totalSources')}: ${formatNumber(totalSources)}`,
        `${t('ffWb.totalApplications')}: ${formatNumber(totalApplications)}`,
        `${t('ffWb.netWorkingCapital')}: ${
          workingCapitalChange >= 0 ? t('ffWb.increaseOf') : t('ffWb.decreaseOf')
        } ${formatNumber(Math.abs(workingCapitalChange))}`,
      ],
    });
  };

  if (isWorkbenchMode) {
    return (
      <FundsFlowWorkbench
        loading={loading}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        sources={sources}
        applications={applications}
        totalSources={totalSources}
        totalApplications={totalApplications}
        workingCapitalChange={workingCapitalChange}
        stripeView={stripeView}
        onToggleStripeView={toggleStripeView}
        onRefresh={() => fetchFundsFlow(true)}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
      />
    );
  }

  if (loading) {
    return <SkeletonLoader type="table" pageKey="reports" />;
  }

  return (
    <div className="h-full flex flex-col bg-background transition-colors overflow-hidden">
      <div className="flex-none bg-card/90 backdrop-blur-sm border-b border-border shadow-xs px-4 lg:px-6 py-4 z-30">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <button
              onClick={() => navigate(-1)}
              className="p-2 bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors"
              title={t('common.back')}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-foreground tracking-tight">{t('ffWb.title')}</h1>
              <p className="text-xs text-muted-foreground mt-0.5">{t('ffWb.subtitle')}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-36">
              <DateInput
                label={t('common.from')}
                value={dateRange.from}
                onChange={(val) => setDateRange((prev) => ({ ...prev, from: val }))}
                compact
              />
            </div>
            <div className="w-36">
              <DateInput
                label={t('common.to')}
                value={dateRange.to}
                onChange={(val) => setDateRange((prev) => ({ ...prev, to: val }))}
                compact
              />
            </div>
            <button
              onClick={() => fetchFundsFlow(true)}
              className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors"
              title={t('wb.refresh')}
            >
              <RotateCw className="w-4 h-4 text-muted-foreground" />
            </button>
            <button
              onClick={handleDownloadExcel}
              className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg hover:bg-emerald-600 hover:text-white transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Excel
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors"
            >
              <Printer className="w-4 h-4 text-muted-foreground" />
              {t('common.print')}
            </button>
            <button
              onClick={handleDownloadPDF}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-primary-foreground bg-primary rounded-lg hover:bg-primary/90 transition-colors shadow-xs"
            >
              <Download className="w-4 h-4" />
              {t('common.downloadPdf')}
            </button>
            <button
              onClick={handleEmailReport}
              className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors"
            >
              <Mail className="w-4 h-4 text-muted-foreground" />
              Email
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 lg:p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Sources of Funds */}
          <div className="bg-card rounded-xl border border-border overflow-hidden shadow-[var(--shadow-surface)]">
            <div className="px-6 py-3.5 border-b border-border bg-blue-500/10 flex items-center gap-2 sticky top-0 z-10 backdrop-blur-sm">
              <PlusCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="font-bold text-blue-700 dark:text-blue-300 uppercase tracking-wider text-xs">
                {t('ffWb.sourcesTitle')}
              </h3>
            </div>
            <div className="divide-y divide-border/60">
              {sources.length > 0 ? (
                sources.map((item, idx) => (
                  <div
                    key={idx}
                    className="px-6 py-3.5 flex justify-between items-center hover:bg-muted/40 transition-colors"
                  >
                    <span className="text-foreground/85 text-sm">{item.name}</span>
                    <span className="font-semibold text-foreground text-sm tabular-nums">
                      {formatCurrency(item.amount)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="px-6 py-8 text-center text-muted-foreground text-sm">
                  {t('ffWb.noSources')}
                </div>
              )}
              <div className="px-6 py-3.5 bg-blue-500/10 flex justify-between items-center font-bold text-blue-700 dark:text-blue-300 uppercase tracking-wider text-xs sticky bottom-0 border-t border-blue-500/20">
                <span>{t('ffWb.totalSources')}</span>
                <span className="text-sm tabular-nums">{formatCurrency(totalSources)}</span>
              </div>
            </div>
          </div>

          {/* Applications of Funds */}
          <div className="bg-card rounded-xl border border-border overflow-hidden shadow-[var(--shadow-surface)]">
            <div className="px-6 py-3.5 border-b border-border bg-rose-500/10 flex items-center gap-2 sticky top-0 z-10 backdrop-blur-sm">
              <MinusCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <h3 className="font-bold text-rose-700 dark:text-rose-300 uppercase tracking-wider text-xs">
                {t('ffWb.applicationsTitle')}
              </h3>
            </div>
            <div className="divide-y divide-border/60">
              {applications.length > 0 ? (
                applications.map((item, idx) => (
                  <div
                    key={idx}
                    className="px-6 py-3.5 flex justify-between items-center hover:bg-muted/40 transition-colors"
                  >
                    <span className="text-foreground/85 text-sm">{item.name}</span>
                    <span className="font-semibold text-foreground text-sm tabular-nums">
                      {formatCurrency(item.amount)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="px-6 py-8 text-center text-muted-foreground text-sm">
                  {t('ffWb.noApplications')}
                </div>
              )}
              <div className="px-6 py-3.5 bg-rose-500/10 flex justify-between items-center font-bold text-rose-700 dark:text-rose-300 uppercase tracking-wider text-xs sticky bottom-0 border-t border-rose-500/20">
                <span>{t('ffWb.totalApplications')}</span>
                <span className="text-sm tabular-nums">{formatCurrency(totalApplications)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 bg-card p-6 rounded-xl border border-border shadow-[var(--shadow-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className={cn(
                'p-3.5 rounded-xl',
                workingCapitalChange >= 0
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
              )}
            >
              <Wallet className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {t('ffWb.netWorkingCapital')}
              </h4>
              <p
                className={cn(
                  'text-2xl font-bold tabular-nums tracking-tight mt-0.5',
                  workingCapitalChange >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                )}
              >
                {workingCapitalChange >= 0 ? t('ffWb.increaseOf') : t('ffWb.decreaseOf')}{' '}
                {formatCurrency(Math.abs(workingCapitalChange))}
              </p>
            </div>
          </div>
          <div className="text-xs text-muted-foreground max-w-xs sm:text-right leading-relaxed">
            {t('ffWb.wcDescription')}
          </div>
        </div>
      </div>
    </div>
  );
}
