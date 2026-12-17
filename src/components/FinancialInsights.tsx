import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Calendar,
  Download,
  Printer,
  BarChart3,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { formatNumber, ensureDate, formatToYMD } from '../lib/utils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import {
  formatBdAmount,
  formatStatementDate,
  resolveReportCurrency,
} from '../utils/reports/financialStatementReports';
import { resolveCompanyLegalIdentity, sanitizeAssetUrl } from '../constants/appIdentity';
import { ResilientImage } from './ImageNotFoundFrame';
import { FinancialInsightsWorkbench } from './reports/FinancialInsightsWorkbench';

interface BankReconRow {
  id: string;
  date: string;
  particulars: string;
  bankName: string;
  amount: number;
  signedAmount: number;
  isReconciled: boolean;
}

export function FinancialInsights() {
  const { user, company } = useAuth();
  const settings = useSettings();
  const curr = resolveReportCurrency(settings, company);
  const { t } = useLanguage();
  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [loading, setLoading] = useState(true);
  const [vouchersList, setVouchersList] = useState<any[]>([]);
  const [cashFlowData, setCashFlowData] = useState<any[]>([]);
  const [comparisonData, setComparisonData] = useState<any[]>([]);
  const [selectedBank, setSelectedBank] = useState<string>('ALL');
  const [reconSearchTerm, setReconSearchTerm] = useState<string>('');
  const [matchedIds, setMatchedIds] = useState<Record<string, boolean>>({});
  const [importNotice, setImportNotice] = useState<string>('');
  const [activeInsightTab, setActiveInsightTab] = useState('forecast');
  const [stripeView, setStripeView] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const legalIdentity = useMemo(() => resolveCompanyLegalIdentity(settings, company), [settings, company]);
  const safeLogoUrl = useMemo(() => sanitizeAssetUrl(legalIdentity.companyLogo || ''), [legalIdentity.companyLogo]);

  const fetchData = useCallback(async () => {
    if (!user?.companyId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const now = new Date();
      const sixMonthsAgo = formatToYMD(new Date(now.getFullYear(), now.getMonth() - 6, 1));
      const todayStr = formatToYMD(now);

      const vouchers = await erpService.getVouchersByDateRange(user.companyId, sixMonthsAgo, todayStr);
      const filteredVouchers = (vouchers || []).filter((v: any) => {
        const vDate = v.v_date || v.date || '';
        return vDate >= sixMonthsAgo;
      });

      setVouchersList(filteredVouchers);

      const monthlyData: Record<string, { month: string; inflow: number; outflow: number }> = {};

      filteredVouchers.forEach((v: any) => {
        const parsed = ensureDate(v.v_date || v.date);
        const m = parsed.toLocaleString('default', { month: 'short', year: '2-digit' });
        if (!monthlyData[m]) monthlyData[m] = { month: m, inflow: 0, outflow: 0 };

        const amt = Number(v.total_amount) || 0;
        if (v.v_type === 'Receipt' || v.v_type === 'Sales') {
          monthlyData[m].inflow += amt;
        } else if (v.v_type === 'Payment' || v.v_type === 'Purchase') {
          monthlyData[m].outflow += amt;
        }
      });

      const chartData = Object.values(monthlyData);

      if (chartData.length > 0) {
        const avgInflow = chartData.reduce((sum, d) => sum + d.inflow, 0) / chartData.length;
        const avgOutflow = chartData.reduce((sum, d) => sum + d.outflow, 0) / chartData.length;

        const forecast = [];
        for (let i = 1; i <= 3; i++) {
          const nextDate = new Date(now.getFullYear(), now.getMonth() + i, 1);
          forecast.push({
            month: nextDate.toLocaleString('default', { month: 'short', year: '2-digit' }) + ' (F)',
            inflow: Number((avgInflow * (1 + i * 0.05)).toFixed(2)),
            outflow: Number(avgOutflow.toFixed(2)),
            isForecast: true,
          });
        }
        setCashFlowData([...chartData, ...forecast]);
      } else {
        setCashFlowData([]);
      }

      const currentMonth = now.getMonth();
      const currentYear = now.getFullYear();
      const prevMonth = currentMonth === 0 ? 11 : currentMonth - 1;
      const prevYear = currentMonth === 0 ? currentYear - 1 : currentYear;

      const currMonthVouchers = filteredVouchers.filter((v: any) => {
        const d = ensureDate(v.v_date || v.date);
        return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
      });
      const prevMonthVouchers = filteredVouchers.filter((v: any) => {
        const d = ensureDate(v.v_date || v.date);
        return d.getMonth() === prevMonth && d.getFullYear() === prevYear;
      });

      const compare = [
        {
          key: 'revenue',
          current: currMonthVouchers
            .filter((v: any) => v.v_type === 'Sales')
            .reduce((sum: number, v: any) => sum + (Number(v.total_amount) || 0), 0),
          previous: prevMonthVouchers
            .filter((v: any) => v.v_type === 'Sales')
            .reduce((sum: number, v: any) => sum + (Number(v.total_amount) || 0), 0),
        },
        {
          key: 'expenses',
          current: currMonthVouchers
            .filter((v: any) => v.v_type === 'Payment' || v.v_type === 'Purchase')
            .reduce((sum: number, v: any) => sum + (Number(v.total_amount) || 0), 0),
          previous: prevMonthVouchers
            .filter((v: any) => v.v_type === 'Payment' || v.v_type === 'Purchase')
            .reduce((sum: number, v: any) => sum + (Number(v.total_amount) || 0), 0),
        },
      ];
      setComparisonData(compare);
    } catch (err) {
      console.error('Error fetching financial insights:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.companyId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const netProfitChange = useMemo(() => {
    const rev = comparisonData.find((c) => c.key === 'revenue');
    const exp = comparisonData.find((c) => c.key === 'expenses');
    const currNet = (rev?.current || 0) - (exp?.current || 0);
    const prevNet = (rev?.previous || 0) - (exp?.previous || 0);
    return currNet - prevNet;
  }, [comparisonData]);

  const bankTransactions = useMemo<BankReconRow[]>(() => {
    const bankKeywords = /(bank|cheque|chq|transfer|eft|rtgs|npsb|bkash|nagad|rocket)/i;

    return vouchersList
      .filter((v: any) => {
        const vType = (v.v_type || '').toString();
        const hasBankMeta = Boolean(
          v.bank_details?.bank_name ||
            v.bank_details?.inst_no ||
            v.bank_details?.transaction_type
        );
        const textBlob = `${v.party_ledger_name || ''} ${v.particulars || ''} ${v.narration || ''} ${v.payment_mode || ''}`;
        return (
          vType === 'Contra' ||
          hasBankMeta ||
          ((vType === 'Payment' || vType === 'Receipt') && bankKeywords.test(textBlob))
        );
      })
      .map((v: any, idx: number) => {
        const id = String(v.id || `${v.v_date || v.date || 'row'}_${idx}`);
        const amount = Math.abs(Number(v.total_amount) || 0);
        const isOutflow = v.v_type === 'Payment';
        const signedAmount = isOutflow ? -amount : amount;
        const bankName = String(v.bank_details?.bank_name || v.payment_mode || '').trim();
        const particulars = String(
          v.party_ledger_name || v.particulars || v.narration || v.v_type || '-'
        ).trim();
        const defaultReconciled = Boolean(v.is_reconciled || v.reconciled);
        const isReconciled = Object.prototype.hasOwnProperty.call(matchedIds, id)
          ? matchedIds[id]
          : defaultReconciled;

        return {
          id,
          date: String(v.v_date || v.date || '-'),
          particulars,
          bankName,
          amount,
          signedAmount,
          isReconciled,
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [vouchersList, matchedIds]);

  const bankAccounts = useMemo(() => {
    const unique = new Set<string>();
    bankTransactions.forEach((row) => {
      if (row.bankName) unique.add(row.bankName);
    });
    return Array.from(unique);
  }, [bankTransactions]);

  const visibleReconRows = useMemo(() => {
    const q = reconSearchTerm.trim().toLowerCase();
    return bankTransactions.filter((row) => {
      if (selectedBank !== 'ALL' && row.bankName !== selectedBank) return false;
      if (!q) return true;
      return (
        row.particulars.toLowerCase().includes(q) ||
        row.bankName.toLowerCase().includes(q) ||
        row.date.toLowerCase().includes(q) ||
        String(row.amount).includes(q)
      );
    });
  }, [bankTransactions, reconSearchTerm, selectedBank]);

  const reconSummary = useMemo(() => {
    const booksBalance = visibleReconRows.reduce((sum, r) => sum + r.signedAmount, 0);
    const unreconciledNet = visibleReconRows
      .filter((r) => !r.isReconciled)
      .reduce((sum, r) => sum + r.signedAmount, 0);
    const bankBalance = booksBalance - unreconciledNet;
    return {
      booksBalance,
      unreconciledAmount: Math.abs(unreconciledNet),
      bankBalance,
    };
  }, [visibleReconRows]);

  const handleToggleMatch = (id: string, currentState: boolean) => {
    setMatchedIds((prev) => ({
      ...prev,
      [id]: !currentState,
    }));
  };

  const handleStatementImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const lines = content
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0 || visibleReconRows.length === 0) {
        setImportNotice(t('common.noData'));
        return;
      }

      let newlyMatched = 0;
      const nextMatches: Record<string, boolean> = { ...matchedIds };
      visibleReconRows.forEach((row) => {
        if (!row.isReconciled && row.amount > 0) {
          const amountStr = String(row.amount);
          const hasMatch = lines.some(
            (line) => line.includes(amountStr) && (row.date === '-' || line.includes(row.date))
          );
          if (hasMatch) {
            nextMatches[row.id] = true;
            newlyMatched += 1;
          }
        }
      });

      setMatchedIds(nextMatches);
      setImportNotice(`${newlyMatched} ${t('insWb.matchedNotice')}`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleResetFilters = () => {
    setSelectedBank('ALL');
    setReconSearchTerm('');
    setImportNotice('');
  };

  const reconSubtitle = [
    selectedBank === 'ALL' ? t('common.all') : selectedBank,
    reconSearchTerm.trim() ? `Search: ${reconSearchTerm.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const buildInsightsPrintHtml = () => {
    if (activeInsightTab === 'reconciliation') {
      return buildReportPrintHtml({
        title: t('insights.bankReconciliationStmt'),
        subtitle: reconSubtitle,
        settings,
        company,
        orientation: 'portrait',
        summaryCards: [
          {
            label: t('insights.booksBalance'),
            value: `${reconSummary.booksBalance < 0 ? '-' : ''}${curr} ${formatBdAmount(Math.abs(reconSummary.booksBalance))}`,
          },
          {
            label: t('insights.unreconciledAmount'),
            value: `${curr} ${formatBdAmount(reconSummary.unreconciledAmount)}`,
          },
          {
            label: t('insights.bankBalance'),
            value: `${reconSummary.bankBalance < 0 ? '-' : ''}${curr} ${formatBdAmount(Math.abs(reconSummary.bankBalance))}`,
          },
        ],
        sections: [
          {
            columns: [
              { label: t('common.date'), align: 'left', width: '16%' },
              { label: t('common.particulars'), align: 'left', width: '44%' },
              { label: `${t('common.amount')} (${curr})`, align: 'right', width: '24%' },
              { label: t('common.status'), align: 'center', width: '16%' },
            ],
            rows: visibleReconRows.map((row) => ({
              cells: [
                row.date ? formatStatementDate(row.date, settings.dateFormat) : '—',
                row.bankName ? `${row.particulars} (${row.bankName})` : row.particulars,
                `${row.signedAmount < 0 ? '-' : ''}${curr} ${formatBdAmount(row.amount)}`,
                row.isReconciled ? t('insWb.reconciled') : t('insWb.pending'),
              ],
            })),
            emptyMessage: t('common.noData'),
          },
        ],
      });
    }

    return buildReportPrintHtml({
      title: t('insights.title'),
      subtitle: t('insights.cashFlowForecast'),
      settings,
      company,
      orientation: 'portrait',
      summaryCards: [
        {
          label: t('insights.netProfitChange'),
          value: `${netProfitChange > 0 ? '+' : netProfitChange < 0 ? '-' : ''}${curr} ${formatBdAmount(Math.abs(netProfitChange))}`,
        },
      ],
      sections: [
        {
          heading: t('insights.cashFlowForecast'),
          columns: [
            { label: t('insWb.monthCol'), align: 'left', width: '44%' },
            { label: `${t('insWb.inflowCol')} (${curr})`, align: 'right', width: '28%' },
            { label: `${t('insWb.outflowCol')} (${curr})`, align: 'right', width: '28%' },
          ],
          rows: cashFlowData.map((d) => ({
            cells: [
              d.month,
              `${curr} ${formatBdAmount(Number(d.inflow) || 0)}`,
              `${curr} ${formatBdAmount(Number(d.outflow) || 0)}`,
            ],
          })),
          emptyMessage: t('common.noData'),
        },
        {
          heading: t('insights.periodComparison'),
          columns: [
            { label: t('insights.periodComparison'), align: 'left', width: '44%' },
            { label: `${t('insights.currentMonth')} (${curr})`, align: 'right', width: '28%' },
            { label: `${t('insights.previousMonth')} (${curr})`, align: 'right', width: '28%' },
          ],
          rows: comparisonData.map((c) => ({
            cells: [
              c.key === 'revenue' ? t('insWb.revenue') : t('insWb.expenses'),
              `${curr} ${formatBdAmount(c.current)}`,
              `${curr} ${formatBdAmount(c.previous)}`,
            ],
          })),
          emptyMessage: t('common.noData'),
        },
      ],
    });
  };

  const handlePrint = () => {
    executePrint(buildInsightsPrintHtml());
  };

  const handleDownloadPDF = () => {
    const todayStamp = new Date().toISOString().split('T')[0];
    printToPDF({
      title: activeInsightTab === 'reconciliation' ? t('insights.bankReconciliationStmt') : t('insights.title'),
      subtitle: activeInsightTab === 'reconciliation' ? reconSubtitle : t('insights.cashFlowForecast'),
      fileName:
        activeInsightTab === 'reconciliation'
          ? `Bank_Reconciliation_Statement_${todayStamp}`
          : `Financial_Insights_${todayStamp}`,
      htmlContent: buildInsightsPrintHtml(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleExportExcel = () => {
    if (activeInsightTab === 'reconciliation') {
      exportStructuredExcel({
        fileName: 'bank_reconciliation_statement',
        sheetName: 'Reconciliation',
        title: t('insights.bankReconciliationStmt'),
        subtitle: selectedBank === 'ALL' ? t('common.all') : selectedBank,
        headers: [t('common.date'), t('common.particulars'), t('common.amount'), t('common.status')],
        rows: visibleReconRows.map((row) => [
          row.date ? formatReportDate(row.date, settings.dateFormat) : '—',
          row.particulars,
          row.amount,
          row.isReconciled ? t('insWb.reconciled') : t('insWb.pending'),
        ]),
        settings,
        company,
      });
      return;
    }

    exportStructuredExcel({
      fileName: 'financial_insights',
      sheetName: 'CashFlow',
      title: t('insights.title'),
      subtitle: t('insights.cashFlowForecast'),
      headers: [t('insWb.monthCol'), t('insWb.inflowCol'), t('insWb.outflowCol')],
      rows: cashFlowData.map((d) => [d.month, Number(d.inflow) || 0, Number(d.outflow) || 0]),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: activeInsightTab === 'reconciliation' ? t('insights.bankReconciliationStmt') : t('insights.title'),
      subtitle: activeInsightTab === 'reconciliation' ? (selectedBank === 'ALL' ? t('common.all') : selectedBank) : t('insights.cashFlowForecast'),
      settings,
      company,
      summaryLines:
        activeInsightTab === 'reconciliation'
          ? [
              `${t('insights.booksBalance')}: ${reconSummary.booksBalance < 0 ? '-' : ''}${curr} ${formatNumber(Math.abs(reconSummary.booksBalance))}`,
              `${t('insights.unreconciledAmount')}: ${curr} ${formatNumber(reconSummary.unreconciledAmount)}`,
              `${t('insights.bankBalance')}: ${reconSummary.bankBalance < 0 ? '-' : ''}${curr} ${formatNumber(Math.abs(reconSummary.bankBalance))}`,
            ]
          : [
              `${t('insights.netProfitChange')}: ${netProfitChange > 0 ? '+' : netProfitChange < 0 ? '-' : ''}${curr} ${formatNumber(Math.abs(netProfitChange))}`,
              ...comparisonData.map(
                (c) =>
                  `${c.key === 'revenue' ? t('insWb.revenue') : t('insWb.expenses')}: ${curr} ${formatNumber(c.current)} (${t('insights.previousMonth')}: ${curr} ${formatNumber(c.previous)})`
              ),
            ],
    });
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.txt"
        onChange={handleStatementImport}
        className="hidden"
      />
      {isWorkbenchMode ? (
        <FinancialInsightsWorkbench
          loading={loading}
          activeTab={activeInsightTab}
          onActiveTabChange={setActiveInsightTab}
          cashFlowData={cashFlowData}
          comparisonData={comparisonData}
          netProfitChange={netProfitChange}
          bankAccounts={bankAccounts}
          selectedBank={selectedBank}
          onSelectedBankChange={setSelectedBank}
          reconSearchTerm={reconSearchTerm}
          onReconSearchTermChange={setReconSearchTerm}
          visibleReconRows={visibleReconRows}
          reconSummary={reconSummary}
          importNotice={importNotice}
          onTriggerFileImport={() => fileInputRef.current?.click()}
          onToggleMatch={handleToggleMatch}
          stripeView={stripeView}
          onToggleStripeView={() => setStripeView((p) => !p)}
          onRefresh={fetchData}
          onResetFilters={handleResetFilters}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleExportExcel}
          onEmailReport={handleEmailReport}
        />
      ) : (
        <div id="insights-report" className="p-4 lg:p-6 bg-background min-h-screen font-mono transition-colors">
          <div className="space-y-8">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end border-b border-border pb-4 gap-4">
              <div className="flex items-center gap-4">
                {safeLogoUrl && (
                  <div className="w-12 h-12 bg-foreground/5 rounded-lg overflow-hidden flex items-center justify-center border border-border">
                    <ResilientImage
                      src={safeLogoUrl}
                      alt="Logo"
                      className="w-full h-full object-contain"
                      fallbackClassName="w-full h-full border-0 rounded-none"
                      compact
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <h1 className="text-xl lg:text-2xl font-mono text-foreground uppercase tracking-tighter">
                    {t('insights.title')}
                  </h1>
                  <p className="text-[10px] text-muted-foreground uppercase font-bold">
                    {legalIdentity.companyName || settings.companyName}
                  </p>
                  <div className="flex gap-4 mt-2">
                    <button
                      onClick={() => setActiveInsightTab('forecast')}
                      className={`text-[10px] uppercase tracking-widest pb-1 border-b-2 transition-all ${
                        activeInsightTab === 'forecast'
                          ? 'border-foreground text-foreground font-bold'
                          : 'border-transparent text-muted-foreground'
                      }`}
                    >
                      {t('insights.forecastComparison')}
                    </button>
                    <button
                      onClick={() => setActiveInsightTab('reconciliation')}
                      className={`text-[10px] uppercase tracking-widest pb-1 border-b-2 transition-all ${
                        activeInsightTab === 'reconciliation'
                          ? 'border-foreground text-foreground font-bold'
                          : 'border-transparent text-muted-foreground'
                      }`}
                    >
                      {t('insights.bankReconciliation')}
                    </button>
                  </div>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto justify-end items-end">
                <button
                  onClick={handlePrint}
                  className="w-full sm:w-auto px-4 py-2 border border-border text-muted-foreground hover:text-foreground transition-colors flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-widest"
                >
                  <Printer className="w-4 h-4" />
                  {t('common.print')}
                </button>
                <button
                  onClick={handleExportExcel}
                  className="w-full sm:w-auto px-4 py-2 border border-border text-muted-foreground hover:text-foreground transition-colors flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-widest"
                >
                  <Download className="w-4 h-4" />
                  {t('insights.download')} (.xlsx)
                </button>
              </div>
            </div>

            {activeInsightTab === 'forecast' ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Cash Flow Forecast Chart */}
                <div className="bg-card border border-border p-6 space-y-6">
                  <div className="flex justify-between items-center">
                    <h2 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-emerald-500" />
                      {t('insights.cashFlowForecast')}
                    </h2>
                    <span className="text-[10px] text-muted-foreground uppercase">{t('insights.next3Months')}</span>
                  </div>
                  <div className="h-[300px] w-full select-none">
                    {loading ? (
                      <div className="h-full flex items-center justify-center text-[10px] uppercase text-muted-foreground">
                        ...
                      </div>
                    ) : cashFlowData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={cashFlowData}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                          <XAxis
                            dataKey="month"
                            fontSize={10}
                            tick={{ fill: 'currentColor' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis fontSize={10} tick={{ fill: 'currentColor' }} axisLine={false} tickLine={false} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'var(--card)',
                              border: '1px solid var(--border)',
                              color: 'var(--foreground)',
                              fontSize: '10px',
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: '10px', paddingTop: '20px' }} />
                          <Bar dataKey="inflow" name={t('insWb.inflowCol')} fill="#10b981" radius={[2, 2, 0, 0]} />
                          <Bar dataKey="outflow" name={t('insWb.outflowCol')} fill="#f43f5e" radius={[2, 2, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center border border-dashed border-border text-[10px] uppercase tracking-widest text-muted-foreground">
                        {t('common.noData')}
                      </div>
                    )}
                  </div>
                  <p className="text-[9px] text-muted-foreground italic leading-relaxed">{t('insWb.forecastNote')}</p>
                </div>

                {/* Comparison Report */}
                <div className="bg-card border border-border p-6 space-y-6">
                  <div className="flex justify-between items-center">
                    <h2 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-amber-500" />
                      {t('insights.periodComparison')}
                    </h2>
                    <span className="text-[10px] text-muted-foreground uppercase">
                      {t('insights.currentVsPrevious')}
                    </span>
                  </div>
                  <div className="space-y-4">
                    {comparisonData.map((item, idx) => {
                      const diff = item.current - item.previous;
                      const percent =
                        item.previous === 0 ? (item.current === 0 ? 0 : 100) : (diff / item.previous) * 100;
                      const isPositive = diff >= 0;
                      const total = item.current + item.previous;
                      const barWidth = total > 0 ? Math.min(100, (item.current / total) * 100) : 0;

                      return (
                        <div key={idx} className="p-4 border border-border bg-foreground/[0.02] space-y-3">
                          <div className="flex justify-between items-center">
                            <span className="text-xs font-bold uppercase tracking-tighter">
                              {item.key === 'revenue' ? t('insWb.revenue') : t('insWb.expenses')}
                            </span>
                            <div
                              className={`flex items-center gap-1 text-[10px] font-bold ${
                                isPositive ? 'text-emerald-500' : 'text-rose-500'
                              }`}
                            >
                              {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                              {Math.abs(percent).toFixed(1)}%
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <p className="text-[9px] text-muted-foreground uppercase">{t('insights.currentMonth')}</p>
                              <p className="text-lg font-bold font-mono">{curr} {formatNumber(item.current)}</p>
                            </div>
                            <div>
                              <p className="text-[9px] text-muted-foreground uppercase">{t('insights.previousMonth')}</p>
                              <p className="text-lg font-bold font-mono text-muted-foreground">
                                {curr} {formatNumber(item.previous)}
                              </p>
                            </div>
                          </div>
                          <div className="w-full bg-border h-1 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${item.key === 'revenue' ? 'bg-emerald-500' : 'bg-rose-500'}`}
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="pt-4 border-t border-border">
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] text-muted-foreground uppercase font-bold">
                        {t('insights.netProfitChange')}
                      </span>
                      <span
                        className={`text-sm font-bold font-mono ${
                          netProfitChange >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {netProfitChange > 0 ? '+' : netProfitChange < 0 ? '-' : ''} {curr}{' '}
                        {formatNumber(Math.abs(netProfitChange))}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-card border border-border p-6 space-y-6">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-border pb-4 gap-4">
                  <h2 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-500" />
                    {t('insights.bankReconciliationStmt')}
                  </h2>
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      value={selectedBank}
                      onChange={(e) => setSelectedBank(e.target.value)}
                      className="bg-background border border-border text-foreground px-3 py-1 text-[10px] uppercase outline-none focus:border-foreground"
                    >
                      <option value="ALL">{t('common.all')}</option>
                      {bankAccounts.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-1 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest"
                    >
                      {t('insights.importStatement')}
                    </button>
                    {importNotice && (
                      <span className="text-[10px] text-emerald-500 uppercase font-bold">{importNotice}</span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="p-4 border border-border bg-foreground/5 space-y-1">
                    <p className="text-[9px] text-muted-foreground uppercase">{t('insights.booksBalance')}</p>
                    <p className="text-xl font-bold font-mono">
                      {reconSummary.booksBalance < 0 ? '-' : ''}{curr} {formatNumber(Math.abs(reconSummary.booksBalance))}
                    </p>
                  </div>
                  <div className="p-4 border border-border bg-foreground/5 space-y-1">
                    <p className="text-[9px] text-muted-foreground uppercase">{t('insights.unreconciledAmount')}</p>
                    <p className="text-xl font-bold font-mono text-rose-500">
                      {curr} {formatNumber(reconSummary.unreconciledAmount)}
                    </p>
                  </div>
                  <div className="p-4 border border-border bg-foreground/5 space-y-1">
                    <p className="text-[9px] text-muted-foreground uppercase">{t('insights.bankBalance')}</p>
                    <p className="text-xl font-bold font-mono text-emerald-500">
                      {reconSummary.bankBalance < 0 ? '-' : ''}{curr} {formatNumber(Math.abs(reconSummary.bankBalance))}
                    </p>
                  </div>
                </div>

                <div className="border border-border overflow-x-auto">
                  <table className="w-full text-left text-[10px] uppercase tracking-widest">
                    <thead className="bg-foreground/5 border-b border-border">
                      <tr>
                        <th className="px-4 py-3 align-middle">{t('common.date')}</th>
                        <th className="px-4 py-3 align-middle">{t('common.particulars')}</th>
                        <th className="px-4 py-3 text-right align-middle">{t('common.amount')}</th>
                        <th className="px-4 py-3 text-center align-middle">{t('common.status')}</th>
                        <th className="px-4 py-3 text-right align-middle">{t('insights.action')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {visibleReconRows.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground align-middle">
                            {t('common.noData')}
                          </td>
                        </tr>
                      ) : (
                        visibleReconRows.map((row) => (
                          <tr key={row.id} className="hover:bg-foreground/[0.02]">
                            <td className="px-4 py-3 text-muted-foreground align-middle">{row.date ? formatReportDate(row.date, settings.dateFormat) : '—'}</td>
                            <td className="px-4 py-3 font-bold align-middle">
                              <div className="flex items-center gap-2">
                                <span>{row.particulars}</span>
                                {row.bankName && (
                                  <span className="text-[9px] text-muted-foreground font-normal">({row.bankName})</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono align-middle">
                              {row.signedAmount < 0 ? '-' : ''}{curr} {formatNumber(row.amount)}
                            </td>
                            <td className="px-4 py-3 text-center align-middle">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[8px] font-bold ${
                                  row.isReconciled
                                    ? 'bg-emerald-500/20 text-emerald-500'
                                    : 'bg-amber-500/20 text-amber-500'
                                }`}
                              >
                                {row.isReconciled ? (
                                  <CheckCircle2 className="w-2.5 h-2.5" />
                                ) : (
                                  <Clock className="w-2.5 h-2.5" />
                                )}
                                {row.isReconciled ? t('insWb.reconciled') : t('insWb.pending')}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right align-middle">
                              <button
                                type="button"
                                onClick={() => handleToggleMatch(row.id, row.isReconciled)}
                                className="text-blue-500 hover:underline font-bold uppercase"
                              >
                                {t('insights.match')}
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
