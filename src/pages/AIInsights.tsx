import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Brain,
  KeyRound,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { cn, formatNumber } from '../lib/utils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { AIByokConfig, Item, Ledger, Voucher } from '../types';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { AIInsightsByokModal } from '../components/ai/AIInsightsByokModal';
import {
  AIInsightsConfigModal,
  AIInsightsUiConfig,
  DEFAULT_AI_INSIGHTS_CONFIG,
} from '../components/ai/AIInsightsConfigModal';
import {
  AIAuditCategory,
  AIConversationEntry,
  AIInsightsWorkbench,
  ComputedAuditSignal,
  ComputedErpHealthSummary,
} from '../components/ai/AIInsightsWorkbench';

const buildDateWindow = (endDateStr: string, days: number): string[] => {
  const base = endDateStr ? new Date(`${endDateStr}T00:00:00`) : new Date();
  const validBase = Number.isNaN(base.getTime()) ? new Date() : base;
  const result: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(validBase);
    d.setDate(validBase.getDate() - i);
    result.push(d.toISOString().split('T')[0]);
  }
  return result;
};

const getLedgerGroupText = (ledger: Ledger): string =>
  String(
    (ledger as any).group_name || (ledger as any).parent || (ledger as any).group || ''
  ).toLowerCase();

const isExpenseLedger = (ledger: Ledger): boolean => {
  const g = getLedgerGroupText(ledger);
  return ledger.nature === 'Expense' || g.includes('expense');
};

const resolveLowStockThreshold = (raw: unknown): number => {
  if (raw === undefined || raw === null || raw === '') return 5;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 5;
};

export default function AIInsights() {
  const { user, company } = useAuth();
  const { showNotification } = useNotification();
  const { t } = useLanguage();
  const settings = useSettings();
  const curr = settings.baseCurrencySymbol || '৳';
  const isWorkbenchMode = settings.aiInsightsPageUiStyle === 'workbench';

  const todayStr = new Date().toISOString().split('T')[0];
  const firstDayOfMonthStr = `${todayStr.slice(0, 7)}-01`;

  const [startDate, setStartDate] = useState(firstDayOfMonthStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [activeTab, setActiveTab] = useState<'auditor' | 'signals'>('auditor');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<AIAuditCategory | 'All'>('All');

  const [prompt, setPrompt] = useState('');
  const [generatingAi, setGeneratingAi] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [responses, setResponses] = useState<AIConversationEntry[]>([]);

  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [items, setItems] = useState<Item[]>([]);

  const [byokModalOpen, setByokModalOpen] = useState(false);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const classicScrollRef = useRef<HTMLDivElement>(null);

  const byokStorageKey = `ai_byok_config_${user?.uid || 'anon'}_${user?.companyId || 'default'}`;
  const uiConfigStorageKey = `ai_wb_cfg_${user?.companyId || 'default'}`;

  const [byokConfig, setByokConfig] = useState<AIByokConfig | null>(() => {
    try {
      const raw = localStorage.getItem(
        `ai_byok_config_${user?.uid || 'anon'}_${user?.companyId || 'default'}`
      );
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.apiKey) {
          return parsed as AIByokConfig;
        }
      }
    } catch {}
    return null;
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(byokStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        setByokConfig(parsed && parsed.apiKey ? (parsed as AIByokConfig) : null);
      } else {
        setByokConfig(null);
      }
    } catch {
      setByokConfig(null);
    }
  }, [byokStorageKey]);

  const [uiConfig, setUiConfig] = useState<AIInsightsUiConfig>(() => {
    try {
      const raw = localStorage.getItem(`ai_wb_cfg_${user?.companyId || 'default'}`);
      return raw
        ? { ...DEFAULT_AI_INSIGHTS_CONFIG, ...JSON.parse(raw) }
        : DEFAULT_AI_INSIGHTS_CONFIG;
    } catch {
      return DEFAULT_AI_INSIGHTS_CONFIG;
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(uiConfigStorageKey);
      if (raw) {
        setUiConfig({ ...DEFAULT_AI_INSIGHTS_CONFIG, ...JSON.parse(raw) });
      }
    } catch {}
  }, [uiConfigStorageKey]);

  const handleSaveUiConfig = (next: AIInsightsUiConfig) => {
    setUiConfig(next);
    try {
      localStorage.setItem(uiConfigStorageKey, JSON.stringify(next));
    } catch {}
  };

  const handleSaveByok = (next: AIByokConfig) => {
    setByokConfig(next);
    try {
      localStorage.setItem(byokStorageKey, JSON.stringify(next));
    } catch {}
    showNotification(t('aiWb.byokSavedSuccess'), 'success');
  };

  const handleClearByok = () => {
    setByokConfig(null);
    try {
      localStorage.removeItem(byokStorageKey);
    } catch {}
    showNotification(t('aiWb.byokClearedSuccess'), 'info');
  };

  const loadErpData = useCallback(
    async (forceRefresh = false) => {
      const companyId = user?.companyId || '';
      if (!companyId) return;

      const cachedVouchers = !forceRefresh
        ? erpService.getCachedVouchersByDateRange(companyId, startDate, endDate)
        : null;
      const cachedLedgers = !forceRefresh
        ? erpService.getCachedCollectionSnapshot('ledgers', companyId)
        : null;
      const cachedItems = !forceRefresh
        ? erpService.getCachedCollectionSnapshot('items', companyId)
        : null;

      if (cachedVouchers && cachedLedgers && cachedItems && !forceRefresh) {
        setVouchers(cachedVouchers as Voucher[]);
        setLedgers(cachedLedgers as Ledger[]);
        setItems(cachedItems as Item[]);
        return;
      }

      setLoadingData(true);
      try {
        const [vList, lList, iList] = await Promise.all([
          cachedVouchers
            ? Promise.resolve(cachedVouchers)
            : erpService.getVouchersByDateRange(companyId, startDate, endDate),
          cachedLedgers
            ? Promise.resolve(cachedLedgers)
            : erpService.getLedgers(companyId, forceRefresh),
          cachedItems
            ? Promise.resolve(cachedItems)
            : erpService.getItems(companyId, forceRefresh),
        ]);

        setVouchers(Array.isArray(vList) ? (vList as Voucher[]) : []);
        setLedgers(Array.isArray(lList) ? (lList as Ledger[]) : []);
        setItems(Array.isArray(iList) ? (iList as Item[]) : []);
      } catch (err) {
        console.error('Failed to load AI Insights ERP data:', err);
        showNotification(t('common.error'), 'error');
      } finally {
        setLoadingData(false);
      }
    },
    [endDate, showNotification, startDate, t, user?.companyId]
  );

  useEffect(() => {
    loadErpData(false);
  }, [loadErpData]);

  useEffect(() => {
    if (classicScrollRef.current && !isWorkbenchMode) {
      classicScrollRef.current.scrollTop = classicScrollRef.current.scrollHeight;
    }
  }, [responses.length, generatingAi, isWorkbenchMode]);

  const { summary, signals } = useMemo<{
    summary: ComputedErpHealthSummary;
    signals: ComputedAuditSignal[];
  }>(() => {
    let salesTotal = 0;
    let purchaseTotal = 0;
    let receiptTotal = 0;
    let paymentTotal = 0;

    const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : NaN;
    const endMs = endDate ? new Date(`${endDate}T00:00:00`).getTime() : NaN;
    const periodDays =
      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
        ? Math.max(1, Math.round((endMs - startMs) / 86400000) + 1)
        : 7;
    const windowDays = Math.min(7, periodDays);
    const sevenDates = buildDateWindow(endDate, windowDays);
    const dayMap = new Map<string, { sales: number; purchase: number }>();
    sevenDates.forEach((d) => dayMap.set(d, { sales: 0, purchase: 0 }));

    for (const v of vouchers) {
      const amt = Number((v as any).total_amount ?? (v as any).grand_total ?? 0) || 0;
      const vTypeLower = String(v.v_type || '').toLowerCase().trim();
      const vDate = String((v as any).v_date || (v as any).date || '').slice(0, 10);
      if (vTypeLower === 'sales') {
        salesTotal += amt;
        const bucket = dayMap.get(vDate);
        if (bucket) bucket.sales += amt;
      } else if (vTypeLower === 'credit note' || vTypeLower === 'sales return') {
        salesTotal -= amt;
        const bucket = dayMap.get(vDate);
        if (bucket) bucket.sales -= amt;
      } else if (vTypeLower === 'purchase') {
        purchaseTotal += amt;
        const bucket = dayMap.get(vDate);
        if (bucket) bucket.purchase += amt;
      } else if (vTypeLower === 'debit note' || vTypeLower === 'purchase return') {
        purchaseTotal -= amt;
        const bucket = dayMap.get(vDate);
        if (bucket) bucket.purchase -= amt;
      } else if (vTypeLower === 'receipt') {
        receiptTotal += amt;
      } else if (vTypeLower === 'payment') {
        paymentTotal += amt;
      }
    }

    let cashBankBalance = 0;
    let debtorsTotal = 0;
    let creditorsTotal = 0;

    for (const l of ledgers) {
      const grp = getLedgerGroupText(l);
      const net = Number(l.current_balance ?? l.opening_balance ?? 0);

      if ((grp.includes('cash') || grp.includes('bank')) && !isExpenseLedger(l)) {
        cashBankBalance += net;
      } else if (!isExpenseLedger(l) && grp.includes('sundry debtor')) {
        if (net > 0) debtorsTotal += net;
      } else if (!isExpenseLedger(l) && grp.includes('sundry creditor')) {
        if (net < 0) creditorsTotal += Math.abs(net);
      }
    }

    let stockValuation = 0;
    let lowStockCount = 0;
    for (const it of items) {
      const qty = Number(it.current_stock ?? it.opening_qty ?? 0);
      const cost = Number(it.avg_cost) || Number(it.opening_rate) || 0;
      stockValuation += Math.max(0, qty) * Math.max(0, cost);
      const threshold = resolveLowStockThreshold(it.low_stock_threshold);
      if (qty <= threshold) {
        lowStockCount++;
      }
    }

    const netFlow = receiptTotal - paymentTotal;
    const liquidityRatio: number | null =
      creditorsTotal > 0
        ? (Math.max(0, cashBankBalance) + debtorsTotal) / creditorsTotal
        : null;
    const marginPercent =
      salesTotal > 0 ? ((salesTotal - purchaseTotal) / salesTotal) * 100 : 0;

    const sevenDaySeries = sevenDates.map((d) => {
      const b = dayMap.get(d) || { sales: 0, purchase: 0 };
      return {
        date: d,
        label: d.slice(5),
        sales: b.sales,
        purchase: b.purchase,
      };
    });
    const sevenDaySalesTotal = sevenDaySeries.reduce((s, d) => s + d.sales, 0);
    const dailyRunRate =
      sevenDaySeries.length > 0 ? sevenDaySalesTotal / sevenDaySeries.length : 0;

    const auditorNote = `${t('aiWb.vouchersAnalyzed')}: ${vouchers.length} · ${t('aiWb.metric.periodSales')}: ${curr} ${formatNumber(salesTotal)} · ${t('aiWb.metric.netFlow')}: ${netFlow < 0 ? '-' : ''}${curr} ${formatNumber(Math.abs(netFlow))} · ${t('aiWb.metric.lowStockCount')}: ${lowStockCount}`;

    const computedSummary: ComputedErpHealthSummary = {
      vouchersCount: vouchers.length,
      salesTotal,
      purchaseTotal,
      receiptTotal,
      paymentTotal,
      netFlow,
      cashBankBalance,
      debtorsTotal,
      creditorsTotal,
      stockValuation,
      lowStockCount,
      liquidityRatio,
      marginPercent,
      dailyRunRate,
      sevenDaySeries,
      auditorNote,
    };

    const liquidityDisplay =
      liquidityRatio !== null ? `${liquidityRatio.toFixed(2)}x` : '—';

    const computedSignals: ComputedAuditSignal[] = [
      {
        id: 'sig_cash_bank',
        label: t('aiWb.metric.cashBank'),
        category: 'liquidity',
        displayValue: `${cashBankBalance < 0 ? '-' : ''}${curr} ${formatNumber(Math.abs(cashBankBalance))}`,
        benchmark: `${t('aiWb.metric.liquidityRatio')}: ${liquidityDisplay}`,
        status: cashBankBalance > 0 ? 'healthy' : cashBankBalance === 0 ? 'neutral' : 'critical',
        aiPrompt: `${t('aiWb.metric.cashBank')}: ${curr} ${formatNumber(cashBankBalance)}. ${t('aiWb.suggestion.1')}`,
      },
      {
        id: 'sig_period_sales',
        label: t('aiWb.metric.periodSales'),
        category: 'sales',
        displayValue: `${curr} ${formatNumber(salesTotal)}`,
        benchmark: `${t('aiWb.projectedRunRate')}: ${curr} ${formatNumber(dailyRunRate)}`,
        status: salesTotal > 0 ? 'healthy' : 'neutral',
        aiPrompt: `${t('aiWb.metric.periodSales')}: ${curr} ${formatNumber(salesTotal)}. ${t('aiWb.suggestion.1')}`,
      },
      {
        id: 'sig_period_purchase',
        label: t('aiWb.metric.periodPurchase'),
        category: 'sales',
        displayValue: `${curr} ${formatNumber(purchaseTotal)}`,
        benchmark: `${t('aiWb.metric.grossMargin')}: ${marginPercent.toFixed(1)}%`,
        status:
          salesTotal > 0 && marginPercent < 0
            ? 'critical'
            : marginPercent < 10 && salesTotal > 0
            ? 'attention'
            : 'neutral',
        aiPrompt: `${t('aiWb.metric.periodPurchase')}: ${curr} ${formatNumber(purchaseTotal)}, ${t('aiWb.metric.grossMargin')}: ${marginPercent.toFixed(1)}%. ${t('aiWb.suggestion.4')}`,
      },
      {
        id: 'sig_net_flow',
        label: t('aiWb.metric.netFlow'),
        category: 'liquidity',
        displayValue: `${netFlow < 0 ? '-' : ''}${curr} ${formatNumber(Math.abs(netFlow))}`,
        benchmark: `${t('aiWb.vouchersAnalyzed')}: ${vouchers.length}`,
        status: netFlow > 0 ? 'healthy' : netFlow === 0 ? 'neutral' : 'attention',
        aiPrompt: `${t('aiWb.metric.netFlow')}: ${curr} ${formatNumber(netFlow)}. ${t('aiWb.suggestion.4')}`,
      },
      {
        id: 'sig_debtors',
        label: t('aiWb.metric.debtors'),
        category: 'receivables',
        displayValue: `${curr} ${formatNumber(debtorsTotal)}`,
        benchmark: `${t('aiWb.metric.creditors')}: ${curr} ${formatNumber(creditorsTotal)}`,
        status:
          debtorsTotal > creditorsTotal * 1.5 && debtorsTotal > 0
            ? 'attention'
            : debtorsTotal > 0
            ? 'healthy'
            : 'neutral',
        aiPrompt: `${t('aiWb.metric.debtors')}: ${curr} ${formatNumber(debtorsTotal)}. ${t('aiWb.suggestion.3')}`,
      },
      {
        id: 'sig_creditors',
        label: t('aiWb.metric.creditors'),
        category: 'receivables',
        displayValue: `${curr} ${formatNumber(creditorsTotal)}`,
        benchmark: `${t('aiWb.metric.debtors')}: ${curr} ${formatNumber(debtorsTotal)}`,
        status:
          creditorsTotal > cashBankBalance + debtorsTotal && creditorsTotal > 0
            ? 'critical'
            : creditorsTotal > 0
            ? 'attention'
            : 'neutral',
        aiPrompt: `${t('aiWb.metric.creditors')}: ${curr} ${formatNumber(creditorsTotal)}. ${t('aiWb.suggestion.3')}`,
      },
      {
        id: 'sig_stock_value',
        label: t('aiWb.metric.stockValue'),
        category: 'inventory',
        displayValue: `${curr} ${formatNumber(stockValuation)}`,
        benchmark: `${items.length} ${t('aiWb.col.signal')}`,
        status: stockValuation > 0 ? 'healthy' : 'neutral',
        aiPrompt: `${t('aiWb.metric.stockValue')}: ${curr} ${formatNumber(stockValuation)}. ${t('aiWb.suggestion.2')}`,
      },
      {
        id: 'sig_low_stock',
        label: t('aiWb.metric.lowStockCount'),
        category: 'inventory',
        displayValue: String(lowStockCount),
        benchmark: `${t('aiWb.metric.stockValue')}: ${curr} ${formatNumber(stockValuation)}`,
        status: lowStockCount >= 5 ? 'critical' : lowStockCount > 0 ? 'attention' : 'healthy',
        aiPrompt: `${t('aiWb.metric.lowStockCount')}: ${lowStockCount}. ${t('aiWb.suggestion.2')}`,
      },
    ];

    return { summary: computedSummary, signals: computedSignals };
  }, [curr, endDate, items, ledgers, startDate, t, vouchers]);

  const filteredSignals = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return signals.filter((sig) => {
      const matchCat = categoryFilter === 'All' || sig.category === categoryFilter;
      if (!matchCat) return false;
      if (!q) return true;
      return (
        sig.label.toLowerCase().includes(q) ||
        sig.displayValue.toLowerCase().includes(q) ||
        sig.benchmark.toLowerCase().includes(q) ||
        sig.category.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, searchTerm, signals]);

  const buildCompactErpContext = useCallback(() => {
    const lowStockSample = items
      .filter((it) => {
        const qty = Number(it.current_stock ?? it.opening_qty ?? 0);
        const threshold = resolveLowStockThreshold(it.low_stock_threshold);
        return qty <= threshold;
      })
      .slice(0, 10)
      .map((it) => ({
        name: it.name,
        stock: Number(it.current_stock ?? it.opening_qty ?? 0),
        unit: it.unit_name,
        avgCost: Number(it.avg_cost) || Number(it.opening_rate) || 0,
      }));

    const topDebtors = ledgers
      .filter(
        (l) =>
          !isExpenseLedger(l) &&
          getLedgerGroupText(l).includes('sundry debtor') &&
          Number(l.current_balance ?? l.opening_balance ?? 0) > 0
      )
      .sort(
        (a, b) =>
          Number(b.current_balance ?? b.opening_balance ?? 0) -
          Number(a.current_balance ?? a.opening_balance ?? 0)
      )
      .slice(0, 5)
      .map((l) => ({
        name: l.name,
        balanceDr: Number(l.current_balance ?? l.opening_balance ?? 0),
      }));

    const topCreditors = ledgers
      .filter(
        (l) =>
          !isExpenseLedger(l) &&
          getLedgerGroupText(l).includes('sundry creditor') &&
          Number(l.current_balance ?? l.opening_balance ?? 0) < 0
      )
      .sort(
        (a, b) =>
          Math.abs(Number(b.current_balance ?? b.opening_balance ?? 0)) -
          Math.abs(Number(a.current_balance ?? a.opening_balance ?? 0))
      )
      .slice(0, 5)
      .map((l) => ({
        name: l.name,
        balanceCr: Math.abs(Number(l.current_balance ?? l.opening_balance ?? 0)),
      }));

    return {
      period: { startDate, endDate },
      vouchersCount: summary.vouchersCount,
      salesTotal: Number(summary.salesTotal.toFixed(2)),
      purchaseTotal: Number(summary.purchaseTotal.toFixed(2)),
      receiptTotal: Number(summary.receiptTotal.toFixed(2)),
      paymentTotal: Number(summary.paymentTotal.toFixed(2)),
      netFlow: Number(summary.netFlow.toFixed(2)),
      marginPercent: Number(summary.marginPercent.toFixed(2)),
      cashBankBalance: Number(summary.cashBankBalance.toFixed(2)),
      debtorsTotal: Number(summary.debtorsTotal.toFixed(2)),
      creditorsTotal: Number(summary.creditorsTotal.toFixed(2)),
      liquidityRatio:
        summary.liquidityRatio !== null
          ? Number(summary.liquidityRatio.toFixed(2))
          : null,
      stockValuation: Number(summary.stockValuation.toFixed(2)),
      totalItems: items.length,
      lowStockCount: summary.lowStockCount,
      lowStockSample,
      topDebtors,
      topCreditors,
      sevenDaySalesSeries: summary.sevenDaySeries,
    };
  }, [endDate, items, ledgers, startDate, summary]);

  const handleSendPrompt = useCallback(
    async (overridePrompt?: string) => {
      const text = (overridePrompt ?? prompt).trim();
      if (!text || generatingAi) return;

      if (!byokConfig?.apiKey?.trim()) {
        showNotification(t('aiWb.byokMissingPromptTitle'), 'warning');
        setByokModalOpen(true);
        return;
      }

      if (!overridePrompt) setPrompt('');

      const timeStr = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      const userEntry: AIConversationEntry = {
        id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        content: text,
        timestamp: timeStr,
      };
      setResponses((prev) => [...prev, userEntry]);
      setGeneratingAi(true);

      try {
        const reply = await erpService.getAIInsights(
          text,
          buildCompactErpContext(),
          byokConfig
        );
        const aiEntry: AIConversationEntry = {
          id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role: 'ai',
          content: reply,
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };
        setResponses((prev) => [...prev, aiEntry]);
      } catch (err: any) {
        if (err?.message === 'BYOK_MISSING_KEY') {
          showNotification(t('aiWb.byokMissingPromptTitle'), 'warning');
          setByokModalOpen(true);
        } else {
          showNotification(err?.message || t('aiWb.byokTestFailed'), 'error');
        }
      } finally {
        setGeneratingAi(false);
      }
    },
    [buildCompactErpContext, byokConfig, generatingAi, prompt, showNotification, t]
  );

  const handleRunPeriodAudit = useCallback(() => {
    setActiveTab('auditor');
    handleSendPrompt(
      `${t('aiWb.runPeriodAudit')} (${startDate} → ${endDate}): ${t('aiWb.suggestion.1')}; ${t('aiWb.suggestion.2')}; ${t('aiWb.suggestion.3')}`
    );
  }, [endDate, handleSendPrompt, startDate, t]);

  const handleResetFilters = () => {
    setSearchTerm('');
    setCategoryFilter('All');
    setStartDate(firstDayOfMonthStr);
    setEndDate(todayStr);
  };

  // --- Print / PDF / Excel / E-mail Reports ---
  const formattedPeriod = `${formatReportDate(startDate, settings.dateFormat)} → ${formatReportDate(endDate, settings.dateFormat)}`;

  const buildAuditPrintHtml = () =>
    buildReportPrintHtml({
      title: t('aiWb.reportTitle'),
      subtitle: `${formattedPeriod} · ${t('aiWb.vouchersAnalyzed')}: ${summary.vouchersCount}`,
      settings,
      company,
      orientation: 'landscape',
      summaryCards: [
        { label: t('aiWb.metric.periodSales'), value: `${curr} ${formatNumber(summary.salesTotal)}` },
        { label: t('aiWb.metric.periodPurchase'), value: `${curr} ${formatNumber(summary.purchaseTotal)}` },
        { label: t('aiWb.metric.cashBank'), value: `${curr} ${formatNumber(summary.cashBankBalance)}` },
        { label: t('aiWb.metric.lowStockCount'), value: String(summary.lowStockCount) },
      ],
      sections: [
        {
          heading: t('aiWb.tab.signals'),
          columns: [
            { label: '#', align: 'center', width: '40px' },
            { label: t('aiWb.col.signal'), align: 'left' },
            { label: t('aiWb.col.category'), align: 'center', width: '110px' },
            { label: t('aiWb.col.value'), align: 'right', width: '130px' },
            { label: t('aiWb.col.benchmark'), align: 'left' },
            { label: t('aiWb.col.status'), align: 'center', width: '90px' },
          ],
          rows: filteredSignals.map((sig, idx) => ({
            cells: [
              String(idx + 1),
              sig.label,
              t(`aiWb.cat.${sig.category}`),
              sig.displayValue,
              sig.benchmark,
              t(`aiWb.status.${sig.status}`),
            ],
            tone:
              sig.status === 'healthy'
                ? 'positive'
                : sig.status === 'critical'
                ? 'negative'
                : 'neutral',
          })),
          emptyMessage: t('aiWb.noSignalsFound'),
        },
        ...(responses.length > 0
          ? [
              {
                heading: t('aiWb.tab.auditor'),
                columns: [
                  { label: '#', align: 'center' as const, width: '40px' },
                  { label: t('aiWb.col.category'), align: 'left' as const, width: '120px' },
                  { label: t('aiWb.systemInsight'), align: 'left' as const },
                ],
                rows: responses.map((r, idx) => ({
                  cells: [
                    String(idx + 1),
                    r.role === 'user' ? t('aiWb.directQuery') : t('aiWb.systemInsight'),
                    r.content,
                  ],
                })),
              },
            ]
          : []),
      ],
      note: t('aiWb.verifyDisclaimer'),
    });

  const handlePrint = () => executePrint(buildAuditPrintHtml());

  const handleDownloadPDF = () =>
    printToPDF({
      title: t('aiWb.reportTitle'),
      subtitle: formattedPeriod,
      fileName: `AI_Business_Audit_${startDate}_to_${endDate}`,
      htmlContent: buildAuditPrintHtml(),
      settings,
      company,
      orientation: 'landscape',
    });

  const handleDownloadExcel = () => {
    exportStructuredExcel({
      fileName: `AI_Business_Audit_${startDate}_to_${endDate}.xlsx`,
      sheetName: 'AI Audit Signals',
      title: t('aiWb.reportTitle'),
      subtitle: formattedPeriod,
      settings,
      company,
      headers: [
        '#',
        t('aiWb.col.signal'),
        t('aiWb.col.category'),
        t('aiWb.col.value'),
        t('aiWb.col.benchmark'),
        t('aiWb.col.status'),
      ],
      rows: filteredSignals.map((sig, idx) => [
        idx + 1,
        sig.label,
        t(`aiWb.cat.${sig.category}`),
        sig.displayValue,
        sig.benchmark,
        t(`aiWb.status.${sig.status}`),
      ]),
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: t('aiWb.reportTitle'),
      subtitle: formattedPeriod,
      summaryLines: [
        `${t('aiWb.metric.periodSales')}: ${curr} ${formatNumber(summary.salesTotal)}`,
        `${t('aiWb.metric.periodPurchase')}: ${curr} ${formatNumber(summary.purchaseTotal)}`,
        `${t('aiWb.metric.cashBank')}: ${curr} ${formatNumber(summary.cashBankBalance)}`,
        `${t('aiWb.metric.lowStockCount')}: ${summary.lowStockCount}`,
      ],
      settings,
      company,
    });
  };

  const hasKey = Boolean(byokConfig?.apiKey?.trim());
  const maxClassicDailySales = Math.max(
    1,
    ...summary.sevenDaySeries.map((d) => d.sales)
  );
  const classicSuggestions = [
    t('aiWb.suggestion.1'),
    t('aiWb.suggestion.2'),
    t('aiWb.suggestion.3'),
    t('aiWb.suggestion.4'),
  ];

  return (
    <>
      {isWorkbenchMode ? (
        <AIInsightsWorkbench
          activeTab={activeTab}
          onTabChange={setActiveTab}
          byokConfig={byokConfig}
          onOpenByokModal={() => setByokModalOpen(true)}
          summary={summary}
          signals={signals}
          filteredSignals={filteredSignals}
          responses={responses}
          prompt={prompt}
          onPromptChange={setPrompt}
          onSendPrompt={handleSendPrompt}
          onClearChat={() => setResponses([])}
          onRunPeriodAudit={handleRunPeriodAudit}
          loadingData={loadingData}
          generatingAi={generatingAi}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          categoryFilter={categoryFilter}
          onCategoryFilterChange={setCategoryFilter}
          startDate={startDate}
          endDate={endDate}
          onStartDateChange={setStartDate}
          onEndDateChange={setEndDate}
          uiConfig={uiConfig}
          isModalOpen={isConfigOpen || byokModalOpen}
          onOpenConfig={() => setIsConfigOpen(true)}
          onToggleHealthPanel={() =>
            handleSaveUiConfig({
              ...uiConfig,
              showHealthPanel: !uiConfig.showHealthPanel,
            })
          }
          onRefreshData={() => loadErpData(true)}
          onResetFilters={handleResetFilters}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleDownloadExcel}
          onEmailReport={handleEmailReport}
        />
      ) : (
        <div className="flex flex-col h-[calc(100vh-64px)] bg-background font-mono">
          {/* Sticky Classic Header */}
          <div className="sticky top-0 bg-background border-b border-border shadow-sm px-4 lg:px-6 py-4 z-30 shrink-0">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <div className="flex items-baseline gap-4">
                <h1 className="text-xl lg:text-2xl font-mono text-foreground uppercase tracking-tighter flex items-center gap-2">
                  <Brain className="w-5 h-5 lg:w-6 lg:h-6 text-emerald-500 fill-emerald-500/10" />{' '}
                  {t('aiWb.title')}
                </h1>
                <p className="text-[10px] uppercase tracking-widest hidden sm:block px-2 py-0.5 bg-emerald-500/10 text-emerald-600 rounded">
                  {hasKey
                    ? `${byokConfig?.provider === 'gemini' ? 'Gemini' : 'OpenAI'} · ${byokConfig?.model}`
                    : t('aiWb.byokTriggerAdd')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setByokModalOpen(true)}
                  className={cn(
                    'px-3 py-2 text-[10px] font-bold uppercase tracking-widest rounded border flex items-center gap-1.5 cursor-pointer transition-colors',
                    hasKey
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20'
                      : 'border-amber-500 bg-amber-600 text-white hover:bg-amber-700'
                  )}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>
                    {hasKey ? t('aiWb.byokTriggerActive') : t('aiWb.byokTriggerAdd')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => loadErpData(true)}
                  disabled={loadingData}
                  title={t('wb.refresh')}
                  className="p-2 border border-border hover:bg-muted text-gray-500 rounded cursor-pointer"
                >
                  <RefreshCw className={cn('w-4 h-4', loadingData && 'animate-spin')} />
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  title={t('wb.print')}
                  className="p-2 border border-border hover:bg-muted text-gray-500 rounded cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
            {/* Chat Area */}
            <div className="flex-1 flex flex-col min-h-0 border-r border-border bg-card/30">
              <div
                ref={classicScrollRef}
                className="flex-1 overflow-y-auto p-4 lg:p-8 space-y-6 custom-scrollbar"
              >
                {!hasKey && (
                  <div className="max-w-2xl mx-auto p-4 bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-2">
                        <KeyRound className="w-4 h-4" />
                        <span>{t('aiWb.byokMissingPromptTitle')}</span>
                      </p>
                      <p className="text-[10px] text-amber-800/80 dark:text-amber-200/80 leading-relaxed">
                        {t('aiWb.byokMissingPromptDesc')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setByokModalOpen(true)}
                      className="px-4 py-2 bg-amber-600 text-white text-[10px] font-bold uppercase tracking-widest hover:bg-amber-700 shrink-0 cursor-pointer"
                    >
                      {t('aiWb.byokConfigureBtn')}
                    </button>
                  </div>
                )}

                {responses.length === 0 && (
                  <div className="max-w-2xl mx-auto space-y-8 py-6">
                    <div className="text-center space-y-4">
                      <div className="w-16 h-16 bg-foreground text-background flex items-center justify-center rounded-none mx-auto shadow-xl rotate-3">
                        <Zap className="w-8 h-8" />
                      </div>
                      <h2 className="text-lg font-bold uppercase tracking-widest mt-6">
                        {t('aiWb.emptyConsoleTitle')}
                      </h2>
                      <p className="text-[11px] text-gray-500 uppercase tracking-widest leading-relaxed">
                        {t('aiWb.emptyConsoleDesc')}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {classicSuggestions.map((s, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setPrompt(s)}
                          className="p-4 bg-muted border border-border text-left hover:border-foreground transition-all group cursor-pointer"
                        >
                          <p className="text-[10px] text-gray-400 group-hover:text-foreground transition-colors uppercase tracking-widest mb-1 italic">
                            #{i + 1}
                          </p>
                          <p className="text-xs font-bold text-foreground uppercase tracking-tight">
                            {s}
                          </p>
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-3 p-4 bg-amber-500/5 border border-amber-500/10 rounded">
                      <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                      <p className="text-[9px] text-amber-700 uppercase leading-relaxed font-bold">
                        {t('aiWb.verifyDisclaimer')}
                      </p>
                    </div>
                  </div>
                )}

                {responses.map((res) => (
                  <div
                    key={res.id}
                    className={cn(
                      'flex gap-4 p-6 rounded-none border',
                      res.role === 'user'
                        ? 'bg-muted border-border ml-12'
                        : 'bg-card border-border mr-12 shadow-sm'
                    )}
                  >
                    <div
                      className={cn(
                        'w-8 h-8 rounded shrink-0 flex items-center justify-center font-bold text-xs',
                        res.role === 'user'
                          ? 'bg-foreground text-background'
                          : 'bg-emerald-500 text-white'
                      )}
                    >
                      {res.role === 'user' ? 'U' : <Sparkles className="w-4 h-4" />}
                    </div>
                    <div className="flex-1 space-y-1 overflow-hidden">
                      <p className="text-[9px] font-bold uppercase tracking-widest mb-2 opacity-50 text-foreground">
                        {res.role === 'user'
                          ? t('aiWb.directQuery')
                          : t('aiWb.systemInsight')}
                      </p>
                      <div className="markdown-body text-sm font-mono leading-relaxed tracking-tight text-foreground/90">
                        <ReactMarkdown>{res.content}</ReactMarkdown>
                      </div>
                    </div>
                  </div>
                ))}

                {generatingAi && (
                  <div className="flex items-center gap-3 p-6 text-gray-500">
                    <div className="w-8 h-8 rounded bg-emerald-500/10 flex items-center justify-center animate-spin">
                      <RefreshCw className="w-4 h-4 text-emerald-500" />
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-widest animate-pulse">
                      {t('aiWb.analyzing')}
                    </span>
                  </div>
                )}
              </div>

              {/* Input Area */}
              <div className="p-4 lg:p-6 bg-background border-t border-border shrink-0">
                <div className="max-w-4xl mx-auto flex gap-3">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSendPrompt()}
                      placeholder={t('aiWb.promptPlaceholder')}
                      className="w-full bg-muted border border-border pl-4 pr-4 py-4 text-sm focus:ring-1 focus:ring-foreground outline-none placeholder:text-gray-400 font-bold"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSendPrompt()}
                    disabled={!prompt.trim() || generatingAi}
                    className="px-6 py-4 bg-foreground text-background uppercase font-bold text-xs tracking-widest hover:bg-foreground/90 transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {generatingAi ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    {t('aiWb.analyzeBtn')}
                  </button>
                </div>
              </div>
            </div>

            {/* Classic Action Sidebar (Real ERP Metrics) */}
            <div className="hidden lg:flex w-80 flex-col overflow-y-auto no-scrollbar p-6 space-y-8 bg-background border-l border-border uppercase">
              <div className="space-y-4">
                <h3 className="text-[10px] font-bold tracking-widest border-b border-border pb-2 flex items-center gap-2">
                  <TrendingUp className="w-3 h-3 text-emerald-500" />{' '}
                  {t('aiWb.healthDrawerTitle')}
                </h3>
                <div className="space-y-4">
                  {[
                    {
                      label: t('aiWb.metric.liquidityRatio'),
                      value:
                        summary.liquidityRatio !== null
                          ? `${summary.liquidityRatio.toFixed(2)}x`
                          : '—',
                      color: 'text-emerald-500',
                      trend: `৳ ${formatNumber(summary.cashBankBalance)}`,
                    },
                    {
                      label: t('aiWb.metric.periodSales'),
                      value: `৳ ${formatNumber(summary.salesTotal)}`,
                      color: 'text-blue-500',
                      trend: `${summary.marginPercent.toFixed(1)}%`,
                    },
                    {
                      label: t('aiWb.metric.lowStockCount'),
                      value: String(summary.lowStockCount),
                      color:
                        summary.lowStockCount > 0 ? 'text-rose-500' : 'text-purple-500',
                      trend: `৳ ${formatNumber(summary.stockValuation)}`,
                    },
                  ].map((stat, i) => (
                    <div key={i} className="p-4 bg-muted/30 border border-border space-y-1">
                      <p className="text-[9px] text-gray-500 font-bold">{stat.label}</p>
                      <div className="flex items-baseline justify-between">
                        <p
                          className={cn(
                            'text-lg font-bold font-mono tracking-tighter',
                            stat.color
                          )}
                        >
                          {stat.value}
                        </p>
                        <span className="text-[8px] opacity-70 italic font-mono">
                          {stat.trend}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4 bg-muted p-6 border border-border">
                <h4 className="text-[10px] font-bold tracking-widest flex items-center gap-2">
                  <ShieldCheck className="w-3 h-3 text-emerald-500" />{' '}
                  {t('aiWb.systemInsight')}
                </h4>
                <p className="text-[9px] text-gray-500 leading-relaxed font-mono normal-case">
                  {summary.auditorNote}
                </p>
                <button
                  type="button"
                  onClick={handleRunPeriodAudit}
                  disabled={generatingAi}
                  className="w-full py-2 bg-foreground text-background text-[9px] font-bold tracking-widest hover:bg-foreground/90 transition-all cursor-pointer disabled:opacity-50"
                >
                  {t('aiWb.runPeriodAudit')}
                </button>
              </div>

              <div className="space-y-4">
                <h3 className="text-[10px] font-bold tracking-widest border-b border-border pb-2 flex items-center gap-2">
                  <BarChart3 className="w-3 h-3" /> {t('aiWb.forecastTitle')}
                </h3>
                <div className="h-40 flex items-end justify-between gap-1 px-2 border-b border-l border-border pb-2">
                  {summary.sevenDaySeries.map((day) => {
                    const h =
                      day.sales > 0
                        ? Math.max(12, Math.round((day.sales / maxClassicDailySales) * 100))
                        : 4;
                    return (
                      <div
                        key={day.date}
                        className="flex-1 bg-emerald-500/20 border-t border-emerald-500/40 relative group cursor-help"
                        style={{ height: `${h}%` }}
                        title={`${day.date}: ৳ ${formatNumber(day.sales)}`}
                      >
                        <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-foreground text-background px-1 text-[8px] opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                          ৳{formatNumber(day.sales)}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[8px] text-center text-gray-400 italic font-mono">
                  {t('aiWb.projectedRunRate')}: ৳ {formatNumber(summary.dailyRunRate)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      <AIInsightsByokModal
        isOpen={byokModalOpen}
        onClose={() => setByokModalOpen(false)}
        currentConfig={byokConfig}
        onSaveConfig={handleSaveByok}
        onClearConfig={handleClearByok}
      />

      <AIInsightsConfigModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        config={uiConfig}
        onSave={handleSaveUiConfig}
      />
    </>
  );
}
