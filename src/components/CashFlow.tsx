import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Printer,
  Download,
  FileSpreadsheet,
  Mail,
  TrendingUp,
  TrendingDown,
  DollarSign,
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
import { CashFlowWorkbench } from './reports/CashFlowWorkbench';

export function CashFlow() {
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
      return localStorage.getItem('wb_stripe_cash_flow') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = useCallback(() => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_cash_flow', String(next));
      } catch {}
      return next;
    });
  }, []);

  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState({
    from: new Date(new Date().getFullYear(), 0, 1).toLocaleDateString('en-CA'),
    to: new Date().toLocaleDateString('en-CA'),
  });

  const [operatingActivities, setOperatingActivities] = useState<any[]>([]);
  const [investingActivities, setInvestingActivities] = useState<any[]>([]);
  const [financingActivities, setFinancingActivities] = useState<any[]>([]);
  const [openingBalance, setOpeningBalance] = useState(0);
  const [closingBalance, setClosingBalance] = useState(0);

  const effectiveFrom = dateRange.from <= dateRange.to ? dateRange.from : dateRange.to;
  const effectiveTo = dateRange.from <= dateRange.to ? dateRange.to : dateRange.from;

  const fetchCashFlow = useCallback(async (forceRefresh = false) => {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const [ledgers, vEntries] = await Promise.all([
        erpService.getLedgers(user.companyId, forceRefresh),
        erpService.getVoucherEntriesByDate(user.companyId, effectiveTo, forceRefresh),
      ]);

      const isCashOrBankLedger = (l: any): boolean => {
        const nat = String(l.nature || l.ledger_groups?.nature || '').trim();
        const gName = String(l.group_name || l.ledger_groups?.name || '').toLowerCase().trim();
        const lName = String(l.name || '').toLowerCase().trim();
        if (nat && nat !== 'Asset') {
          return false;
        }
        if (
          gName.includes('expense') ||
          gName.includes('income') ||
          gName.includes('liability') ||
          gName.includes('bank od') ||
          gName.includes('bank occ') ||
          gName.includes('overdraft') ||
          gName.includes('loan')
        ) {
          return false;
        }
        if (
          lName.includes('charge') ||
          lName.includes('fee') ||
          lName.includes('interest') ||
          lName.includes('commission') ||
          lName.includes('discount')
        ) {
          return false;
        }
        if (
          gName.includes('cash-in-hand') ||
          gName.includes('cash in hand') ||
          gName === 'cash' ||
          gName === 'bank' ||
          gName.includes('bank account')
        ) {
          return true;
        }
        if (gName.includes('cash') || gName.includes('bank')) {
          return nat === 'Asset' || !nat;
        }
        return nat === 'Asset' && (lName.includes('cash') || lName.includes('bank'));
      };

      const classifyActivity = (ledger: any): 'operating' | 'investing' | 'financing' => {
        const nat = String(ledger?.nature || ledger?.ledger_groups?.nature || '').trim();
        const gName = String(ledger?.group_name || ledger?.ledger_groups?.name || '').toLowerCase().trim();
        if (nat === 'Expense' || nat === 'Income' || gName.includes('expense') || gName.includes('income')) {
          return 'operating';
        }
        if ((nat === 'Asset' || !nat) && (gName.includes('fixed asset') || gName.includes('investment'))) {
          return 'investing';
        }
        if (
          (nat === 'Liability' || !nat) &&
          !gName.includes('loans & advances') &&
          (
            gName.includes('capital') ||
            gName.includes('reserve') ||
            gName.includes('loans (liability)') ||
            gName.includes('secured loan') ||
            gName.includes('unsecured loan') ||
            gName.includes('bank od') ||
            gName.includes('bank occ') ||
            gName.includes('overdraft')
          )
        ) {
          return 'financing';
        }
        return 'operating';
      };

      const ledgerMap = new Map<string, any>();
      ledgers.forEach((l) => ledgerMap.set(l.id, l));

      const cashBankLedgers = ledgers.filter(isCashOrBankLedger);
      const cashBankIds = new Set(cashBankLedgers.map((l) => l.id));

      const fromDate = parseEntryDate(effectiveFrom, null);
      const toDate = parseEntryDate(effectiveTo, null);
      toDate.setHours(23, 59, 59, 999);

      let prePeriodCashMovement = 0;
      const periodVouchersMap = new Map<string, any[]>();

      (vEntries || []).forEach((entry: any) => {
        const entryDate = parseEntryDate(entry.v_date || entry.date, entry.createdAt);
        if (entryDate < fromDate) {
          if (cashBankIds.has(entry.ledger_id)) {
            prePeriodCashMovement += (Number(entry.debit) || 0) - (Number(entry.credit) || 0);
          }
        } else if (entryDate <= toDate) {
          const vId = entry.voucher_id || entry.id;
          if (!vId) return;
          const existing = periodVouchersMap.get(vId);
          if (existing) {
            existing.push(entry);
          } else {
            periodVouchersMap.set(vId, [entry]);
          }
        }
      });

      const baseOpening = cashBankLedgers.reduce((sum, l) => sum + (Number(l.opening_balance) || 0), 0);
      const computedOpening = baseOpening + prePeriodCashMovement;
      setOpeningBalance(computedOpening);

      const operating: Array<{ name: string; amount: number }> = [];
      const investing: Array<{ name: string; amount: number }> = [];
      const financing: Array<{ name: string; amount: number }> = [];

      const pushToBucket = (bucket: 'operating' | 'investing' | 'financing', name: string, amount: number) => {
        if (Math.abs(amount) < 0.0001) return;
        if (bucket === 'investing') investing.push({ name, amount });
        else if (bucket === 'financing') financing.push({ name, amount });
        else operating.push({ name, amount });
      };

      const unmappedLabel = t('cfWb.unmappedCash');
      const otherLabel = t('cfWb.otherAccount');

      periodVouchersMap.forEach((voucherLines) => {
        let cashNet = 0;
        const nonCashLines: Array<{ ledger: any; cashEffect: number }> = [];

        voucherLines.forEach((line: any) => {
          const delta = (Number(line.debit) || 0) - (Number(line.credit) || 0);
          if (cashBankIds.has(line.ledger_id)) {
            cashNet += delta;
          } else {
            const cashEffect = -delta;
            if (Math.abs(cashEffect) >= 0.0001) {
              nonCashLines.push({
                ledger: ledgerMap.get(line.ledger_id) || null,
                cashEffect,
              });
            }
          }
        });

        if (Math.abs(cashNet) < 0.001) return;

        if (nonCashLines.length === 0) {
          pushToBucket('operating', unmappedLabel, cashNet);
          return;
        }

        const sameDirectionLines = nonCashLines.filter((item) =>
          cashNet > 0 ? item.cashEffect > 0 : item.cashEffect < 0
        );
        const sameDirectionTotal = sameDirectionLines.reduce((s, item) => s + Math.abs(item.cashEffect), 0);

        if (sameDirectionLines.length > 0 && sameDirectionTotal > 0) {
          sameDirectionLines.forEach((item) => {
            const allocatedAmount = cashNet * (Math.abs(item.cashEffect) / sameDirectionTotal);
            const bucket = item.ledger ? classifyActivity(item.ledger) : 'operating';
            pushToBucket(bucket, item.ledger?.name || otherLabel, allocatedAmount);
          });
        } else {
          nonCashLines.forEach((item) => {
            const bucket = item.ledger ? classifyActivity(item.ledger) : 'operating';
            pushToBucket(bucket, item.ledger?.name || otherLabel, item.cashEffect);
          });
        }
      });

      const groupItems = (items: Array<{ name: string; amount: number }>) => {
        const grouped: Record<string, number> = {};
        items.forEach((item) => {
          grouped[item.name] = (grouped[item.name] || 0) + item.amount;
        });
        return Object.entries(grouped)
          .filter(([, amount]) => Math.abs(amount) >= 0.005)
          .map(([name, amount]) => ({ name, amount }));
      };

      const groupedOp = groupItems(operating);
      const groupedInv = groupItems(investing);
      const groupedFin = groupItems(financing);

      setOperatingActivities(groupedOp);
      setInvestingActivities(groupedInv);
      setFinancingActivities(groupedFin);

      const totalChange = [...groupedOp, ...groupedInv, ...groupedFin].reduce(
        (sum, item) => sum + item.amount,
        0
      );
      setClosingBalance(computedOpening + totalChange);
    } catch (err) {
      console.error('Error fetching cash flow:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.companyId, effectiveFrom, effectiveTo, t]);

  useEffect(() => {
    fetchCashFlow();
  }, [fetchCashFlow]);

  const totalOperating = operatingActivities.reduce((sum, item) => sum + item.amount, 0);
  const totalInvesting = investingActivities.reduce((sum, item) => sum + item.amount, 0);
  const totalFinancing = financingActivities.reduce((sum, item) => sum + item.amount, 0);
  const netCashFlow = totalOperating + totalInvesting + totalFinancing;

  const reportCurrency = resolveReportCurrency(settings, company);
  const periodSubtitle = `${formatStatementDate(effectiveFrom, settings.dateFormat)} ${t('common.to')} ${formatStatementDate(effectiveTo, settings.dateFormat)}`;

  const buildCashFlowPrintHtml = () => {
    const mapSectionRows = (items: any[], totalLabel: string, totalVal: number): ReportPrintRow[] => {
      const rows: ReportPrintRow[] = items.map((item) => ({
        cells: [item.name, formatCurrency(item.amount, reportCurrency)],
        tone: item.amount >= 0 ? 'positive' : 'negative',
      }));
      if (items.length > 0) {
        rows.push({
          cells: [totalLabel, formatCurrency(totalVal, reportCurrency)],
          isTotal: true,
          tone: totalVal >= 0 ? 'positive' : 'negative',
        });
      }
      return rows;
    };

    return buildReportPrintHtml({
      title: t('cfWb.title'),
      subtitle: periodSubtitle,
      settings,
      company,
      orientation: 'portrait',
      summaryCards: [
        { label: t('cfWb.openingBalance'), value: formatCurrency(openingBalance, reportCurrency) },
        { label: t('cfWb.netCashFlow'), value: formatCurrency(netCashFlow, reportCurrency) },
        { label: t('cfWb.closingBalance'), value: formatCurrency(closingBalance, reportCurrency) },
      ],
      sections: [
        {
          heading: t('cfWb.operatingTitle'),
          columns: [
            { label: t('cfWb.particulars'), width: '72%' },
            { label: `${t('cfWb.amount')} (${reportCurrency})`, align: 'right', width: '28%' },
          ],
          rows: mapSectionRows(operatingActivities, t('cfWb.netOperating'), totalOperating),
          emptyMessage: t('cfWb.noOperating'),
        },
        {
          heading: t('cfWb.investingTitle'),
          columns: [
            { label: t('cfWb.particulars'), width: '72%' },
            { label: `${t('cfWb.amount')} (${reportCurrency})`, align: 'right', width: '28%' },
          ],
          rows: mapSectionRows(investingActivities, t('cfWb.netInvesting'), totalInvesting),
          emptyMessage: t('cfWb.noInvesting'),
        },
        {
          heading: t('cfWb.financingTitle'),
          columns: [
            { label: t('cfWb.particulars'), width: '72%' },
            { label: `${t('cfWb.amount')} (${reportCurrency})`, align: 'right', width: '28%' },
          ],
          rows: mapSectionRows(financingActivities, t('cfWb.netFinancing'), totalFinancing),
          emptyMessage: t('cfWb.noFinancing'),
        },
        {
          heading: 'Cash Flow Summary',
          columns: [
            { label: t('cfWb.particulars'), width: '72%' },
            { label: `${t('cfWb.amount')} (${reportCurrency})`, align: 'right', width: '28%' },
          ],
          rows: [
            { cells: [t('cfWb.openingBalance'), formatCurrency(openingBalance, reportCurrency)] },
            {
              cells: [t('cfWb.netCashFlow'), formatCurrency(netCashFlow, reportCurrency)],
              tone: netCashFlow >= 0 ? 'positive' : 'negative',
            },
            {
              cells: [t('cfWb.closingBalance'), formatCurrency(closingBalance, reportCurrency)],
              isTotal: true,
              tone: closingBalance >= 0 ? 'positive' : 'negative',
            },
          ],
        },
      ],
    });
  };

  const handlePrint = () => {
    executePrint(buildCashFlowPrintHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('cfWb.title'),
      subtitle: periodSubtitle,
      fileName: `Cash_Flow_${sanitizeFileSegment(effectiveFrom)}_to_${sanitizeFileSegment(effectiveTo)}`,
      htmlContent: buildCashFlowPrintHtml(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    const rows: Record<string, any>[] = [
      {
        section: t('cfWb.section'),
        particulars: t('cfWb.openingBalance'),
        amount: Number(openingBalance.toFixed(2)),
      },
      ...operatingActivities.map((item) => ({
        section: t('cfWb.operatingShort'),
        particulars: item.name,
        amount: Number(item.amount.toFixed(2)),
      })),
      {
        section: t('cfWb.operatingShort'),
        particulars: t('cfWb.netOperating'),
        amount: Number(totalOperating.toFixed(2)),
      },
      ...investingActivities.map((item) => ({
        section: t('cfWb.investingShort'),
        particulars: item.name,
        amount: Number(item.amount.toFixed(2)),
      })),
      {
        section: t('cfWb.investingShort'),
        particulars: t('cfWb.netInvesting'),
        amount: Number(totalInvesting.toFixed(2)),
      },
      ...financingActivities.map((item) => ({
        section: t('cfWb.financingShort'),
        particulars: item.name,
        amount: Number(item.amount.toFixed(2)),
      })),
      {
        section: t('cfWb.financingShort'),
        particulars: t('cfWb.netFinancing'),
        amount: Number(totalFinancing.toFixed(2)),
      },
      {
        section: t('cfWb.section'),
        particulars: t('cfWb.netCashFlow'),
        amount: Number(netCashFlow.toFixed(2)),
      },
    ];

    exportStructuredExcel({
      fileName: `Cash_Flow_${effectiveFrom}_to_${effectiveTo}`,
      sheetName: t('cfWb.title'),
      title: t('cfWb.title'),
      subtitle: periodSubtitle,
      headers: [t('cfWb.section'), t('cfWb.particulars'), t('cfWb.amount')],
      rows,
      footerRow: {
        section: t('cfWb.section'),
        particulars: t('cfWb.closingBalance'),
        amount: Number(closingBalance.toFixed(2)),
      },
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: t('cfWb.title'),
      subtitle: periodSubtitle,
      settings,
      company,
      summaryLines: [
        `${t('cfWb.openingBalance')}: ${formatNumber(openingBalance)}`,
        `${t('cfWb.netOperating')}: ${formatNumber(totalOperating)}`,
        `${t('cfWb.netInvesting')}: ${formatNumber(totalInvesting)}`,
        `${t('cfWb.netFinancing')}: ${formatNumber(totalFinancing)}`,
        `${t('cfWb.netCashFlow')}: ${formatNumber(netCashFlow)}`,
        `${t('cfWb.closingBalance')}: ${formatNumber(closingBalance)}`,
      ],
    });
  };

  if (isWorkbenchMode) {
    return (
      <CashFlowWorkbench
        loading={loading}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        operatingActivities={operatingActivities}
        investingActivities={investingActivities}
        financingActivities={financingActivities}
        openingBalance={openingBalance}
        closingBalance={closingBalance}
        totalOperating={totalOperating}
        totalInvesting={totalInvesting}
        totalFinancing={totalFinancing}
        netCashFlow={netCashFlow}
        stripeView={stripeView}
        onToggleStripeView={toggleStripeView}
        onRefresh={() => fetchCashFlow(true)}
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
    <div className="h-full flex flex-col overflow-hidden bg-background">
      <div className="p-6 pb-4 shrink-0 border-b border-border bg-card/80 backdrop-blur-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-3.5">
            <button
              onClick={() => navigate(-1)}
              className="p-2 bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors"
              title={t('common.back')}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-foreground tracking-tight">{t('cfWb.title')}</h1>
              <p className="text-xs text-muted-foreground mt-0.5">{t('cfWb.subtitle')}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2.5">
            <div className="w-40">
              <DateInput
                label={t('common.from')}
                value={dateRange.from}
                onChange={(val) => setDateRange((prev) => ({ ...prev, from: val }))}
                compact
              />
            </div>
            <div className="w-40">
              <DateInput
                label={t('common.to')}
                value={dateRange.to}
                onChange={(val) => setDateRange((prev) => ({ ...prev, to: val }))}
                compact
              />
            </div>
            <button
              onClick={() => fetchCashFlow(true)}
              className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors"
              title={t('wb.refresh')}
            >
              <RotateCw className="w-4 h-4 text-muted-foreground" />
            </button>
            <button
              onClick={handleDownloadExcel}
              className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg hover:bg-emerald-600 hover:text-white transition-colors"
              title={t('wb.exportExcel')}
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
              title={t('wb.emailReport')}
            >
              <Mail className="w-4 h-4 text-muted-foreground" />
              Email
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-card p-5 rounded-xl border border-border shadow-[var(--shadow-surface)]">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-muted-foreground">{t('cfWb.openingBalance')}</span>
              <DollarSign className="w-4 h-4 text-muted-foreground" />
            </div>
            <div className="text-2xl font-bold text-foreground tabular-nums">{formatCurrency(openingBalance)}</div>
          </div>
          <div className="bg-card p-5 rounded-xl border border-border shadow-[var(--shadow-surface)]">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-muted-foreground">{t('cfWb.netCashFlow')}</span>
              {netCashFlow >= 0 ? (
                <TrendingUp className="w-4 h-4 text-emerald-500" />
              ) : (
                <TrendingDown className="w-4 h-4 text-rose-500" />
              )}
            </div>
            <div
              className={cn(
                'text-2xl font-bold tabular-nums',
                netCashFlow >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {formatCurrency(netCashFlow)}
            </div>
          </div>
          <div className="bg-card p-5 rounded-xl border border-border shadow-[var(--shadow-surface)]">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-muted-foreground">{t('cfWb.closingBalance')}</span>
              <DollarSign className="w-4 h-4 text-primary" />
            </div>
            <div className="text-2xl font-bold text-foreground tabular-nums">{formatCurrency(closingBalance)}</div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="space-y-5">
          {/* Operating Activities */}
          <div className="bg-card rounded-xl border border-border overflow-hidden shadow-[var(--shadow-surface)]">
            <div className="px-6 py-3.5 border-b border-border bg-muted/40 sticky top-0 z-10">
              <h3 className="font-semibold text-foreground uppercase tracking-wider text-xs">
                {t('cfWb.operatingTitle')}
              </h3>
            </div>
            <div className="divide-y divide-border/60">
              {operatingActivities.length > 0 ? (
                operatingActivities.map((item, idx) => (
                  <div key={idx} className="px-6 py-3 flex justify-between items-center hover:bg-muted/40 transition-colors">
                    <span className="text-sm text-foreground/85">{item.name}</span>
                    <span
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        item.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {formatCurrency(item.amount)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="px-6 py-8 text-center text-sm text-muted-foreground">{t('cfWb.noOperating')}</div>
              )}
              <div className="px-6 py-3.5 bg-muted/30 flex justify-between items-center text-sm font-bold sticky bottom-0 z-10 border-t border-border">
                <span className="text-foreground">{t('cfWb.netOperating')}</span>
                <span
                  className={cn(
                    'tabular-nums',
                    totalOperating >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  )}
                >
                  {formatCurrency(totalOperating)}
                </span>
              </div>
            </div>
          </div>

          {/* Investing Activities */}
          <div className="bg-card rounded-xl border border-border overflow-hidden shadow-[var(--shadow-surface)]">
            <div className="px-6 py-3.5 border-b border-border bg-muted/40 sticky top-0 z-10">
              <h3 className="font-semibold text-foreground uppercase tracking-wider text-xs">
                {t('cfWb.investingTitle')}
              </h3>
            </div>
            <div className="divide-y divide-border/60">
              {investingActivities.length > 0 ? (
                investingActivities.map((item, idx) => (
                  <div key={idx} className="px-6 py-3 flex justify-between items-center hover:bg-muted/40 transition-colors">
                    <span className="text-sm text-foreground/85">{item.name}</span>
                    <span
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        item.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {formatCurrency(item.amount)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="px-6 py-8 text-center text-sm text-muted-foreground">{t('cfWb.noInvesting')}</div>
              )}
              <div className="px-6 py-3.5 bg-muted/30 flex justify-between items-center text-sm font-bold sticky bottom-0 z-10 border-t border-border">
                <span className="text-foreground">{t('cfWb.netInvesting')}</span>
                <span
                  className={cn(
                    'tabular-nums',
                    totalInvesting >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  )}
                >
                  {formatCurrency(totalInvesting)}
                </span>
              </div>
            </div>
          </div>

          {/* Financing Activities */}
          <div className="bg-card rounded-xl border border-border overflow-hidden shadow-[var(--shadow-surface)]">
            <div className="px-6 py-3.5 border-b border-border bg-muted/40 sticky top-0 z-10">
              <h3 className="font-semibold text-foreground uppercase tracking-wider text-xs">
                {t('cfWb.financingTitle')}
              </h3>
            </div>
            <div className="divide-y divide-border/60">
              {financingActivities.length > 0 ? (
                financingActivities.map((item, idx) => (
                  <div key={idx} className="px-6 py-3 flex justify-between items-center hover:bg-muted/40 transition-colors">
                    <span className="text-sm text-foreground/85">{item.name}</span>
                    <span
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        item.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {formatCurrency(item.amount)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="px-6 py-8 text-center text-sm text-muted-foreground">{t('cfWb.noFinancing')}</div>
              )}
              <div className="px-6 py-3.5 bg-muted/30 flex justify-between items-center text-sm font-bold sticky bottom-0 z-10 border-t border-border">
                <span className="text-foreground">{t('cfWb.netFinancing')}</span>
                <span
                  className={cn(
                    'tabular-nums',
                    totalFinancing >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  )}
                >
                  {formatCurrency(totalFinancing)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
