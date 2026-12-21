import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BookOpen,
  Boxes,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  FileSpreadsheet,
  Landmark,
  Maximize2,
  Package,
  PieChart as PieChartIcon,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn, formatNumber, formatQuantity } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import type { DetailedLedgerReportItem } from '../BusinessIntelligence';

export type BiActiveTab = 'accounting' | 'inventory' | 'banking';
export type BiStockSortOption = 'valuation' | 'quantity';
export type BiChartRangeOption = '12 MONTHS' | 'JAN-JUN' | 'JUL-DEC';
export type BiGraphModalType =
  | 'sales_purchase'
  | 'profit_trend'
  | 'cash_flow_volume'
  | 'cost_centres'
  | 'stock_movement'
  | 'stock_groups'
  | 'stock_categories'
  | 'liquidity_composition'
  | 'cash_flow_dynamics'
  | null;

interface BusinessIntelligenceWorkbenchProps {
  activeTab: BiActiveTab;
  onTabChange: (tab: BiActiveTab) => void;
  periodStart: string;
  periodEnd: string;
  onPeriodStartChange: (val: string) => void;
  onPeriodEndChange: (val: string) => void;
  currencySymbol: string;
  loading: boolean;
  theme: string;
  accountingAnalytics: {
    salesTotal: number;
    purchaseTotal: number;
    directExpense: number;
    directIncome: number;
    indirectExpense: number;
    indirectIncome: number;
    openingStock: number;
    closingStock: number;
    grossProfit: number;
    netProfit: number;
    totalAssets: number;
    totalLiabilities: number;
    currentAssets: number;
    currentLiabilities: number;
    netWorth: number;
    currentRatio: number | null;
    quickRatio: number | null;
    grossProfitMargin: number | null;
    netProfitMargin: number | null;
    workingCapital: number;
    allDebtors: DetailedLedgerReportItem[];
    allCreditors: DetailedLedgerReportItem[];
    topDebtors: DetailedLedgerReportItem[];
    topCreditors: DetailedLedgerReportItem[];
    allCostCentres: { name: string; amount: number }[];
    topCostCentres: { name: string; amount: number }[];
    monthlyTrends: any[];
  };
  inventoryAnalytics: {
    totalStockValue: number;
    totalStockQty: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalItemsCount: number;
    avgItemValue: number;
    openingStockValuation: number;
    closingStockValuation: number;
    allStockGroups: { name: string; value: number; count: number; qty: number }[];
    topStockGroups: { name: string; value: number; count: number; qty: number }[];
    allStockCategories: { name: string; value: number; count: number; qty: number }[];
    sortedStockItems: { id: string; name: string; stock: number; value: number; unit: string; rate: number }[];
    stockMonthlyTrends: any[];
  };
  bankingAnalytics: {
    totalCash: number;
    totalBank: number;
    totalLiquidity: number;
    cashAccounts: { name: string; balance: number }[];
    bankAccounts: { name: string; balance: number }[];
    allLiquidAccounts: { name: string; type: string; balance: number }[];
    liquidityBreakdown: { name: string; value: number; color: string }[];
    flowData: { name: string; amount: number; color: string }[];
    recentActivities: any[];
  };
  salesTrendRange: BiChartRangeOption;
  onSalesTrendRangeChange: (r: BiChartRangeOption) => void;
  profitTrendRange: BiChartRangeOption;
  onProfitTrendRangeChange: (r: BiChartRangeOption) => void;
  volumeTrendRange: BiChartRangeOption;
  onVolumeTrendRangeChange: (r: BiChartRangeOption) => void;
  stockTrendRange: BiChartRangeOption;
  onStockTrendRangeChange: (r: BiChartRangeOption) => void;
  stockSortBy: BiStockSortOption;
  onStockSortByChange: (s: BiStockSortOption) => void;
  isVerifying: boolean;
  verificationStats: {
    verifiedAt: Date | null;
    adjustedCount: number;
    checkedCount: number;
  };
  onRunTargetedVerification: () => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onOpenLedgerModal: (type: 'debtors' | 'creditors') => void;
  onOpenGraphModal: (modal: BiGraphModalType, defaultRange?: BiChartRangeOption) => void;
  onExportActiveTabExcel: () => void;
  onNavigate: (path: string) => void;
  isModalOpen: boolean;
  categoryColors: string[];
}

export const BusinessIntelligenceWorkbench: React.FC<BusinessIntelligenceWorkbenchProps> = ({
  activeTab,
  onTabChange,
  periodStart,
  periodEnd,
  onPeriodStartChange,
  onPeriodEndChange,
  currencySymbol,
  loading,
  theme,
  accountingAnalytics,
  inventoryAnalytics,
  bankingAnalytics,
  salesTrendRange,
  onSalesTrendRangeChange,
  profitTrendRange,
  onProfitTrendRangeChange,
  volumeTrendRange,
  onVolumeTrendRangeChange,
  stockTrendRange,
  onStockTrendRangeChange,
  stockSortBy,
  onStockSortByChange,
  isVerifying,
  verificationStats,
  onRunTargetedVerification,
  onRefresh,
  onResetFilters,
  onOpenLedgerModal,
  onOpenGraphModal,
  onExportActiveTabExcel,
  onNavigate,
  isModalOpen,
  categoryColors,
}) => {
  const { t } = useLanguage();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_bi') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_bi', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openMenu]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() || '';
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (e.key === '/' && !isEditable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'Escape') {
        if (openMenu) {
          setOpenMenu(null);
        } else if (searchQuery) {
          setSearchQuery('');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, openMenu, searchQuery]);

  const getFilteredMonthlyData = (data: any[], range: BiChartRangeOption) => {
    if (range === 'JAN-JUN') return data.slice(0, 6);
    if (range === 'JUL-DEC') return data.slice(6, 12);
    return data;
  };

  const renderRangeDropdown = (value: BiChartRangeOption, onChange: (val: BiChartRangeOption) => void) => (
    <div className="relative inline-flex items-center" onClick={(e) => e.stopPropagation()}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as BiChartRangeOption)}
        aria-label={t('biWb.chartRange')}
        className="bg-muted/70 hover:bg-muted text-foreground border border-border text-[10px] font-bold uppercase rounded-md px-2 py-1 pr-6 cursor-pointer outline-none focus:ring-1 focus:ring-primary appearance-none transition-colors"
      >
        <option value="12 MONTHS">{t('biWb.range12Months')}</option>
        <option value="JAN-JUN">{t('biWb.rangeJanJun')}</option>
        <option value="JUL-DEC">{t('biWb.rangeJulDec')}</option>
      </select>
      <ChevronDown className="w-3 h-3 text-muted-foreground absolute right-1.5 pointer-events-none" />
    </div>
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const displayedDebtors = useMemo(() => {
    if (!normalizedQuery) return accountingAnalytics.topDebtors;
    return accountingAnalytics.allDebtors
      .filter(
        (d) =>
          (d.name || '').toLowerCase().includes(normalizedQuery) ||
          (d.group || '').toLowerCase().includes(normalizedQuery)
      )
      .slice(0, 15);
  }, [accountingAnalytics.allDebtors, accountingAnalytics.topDebtors, normalizedQuery]);

  const displayedCreditors = useMemo(() => {
    if (!normalizedQuery) return accountingAnalytics.topCreditors;
    return accountingAnalytics.allCreditors
      .filter(
        (c) =>
          (c.name || '').toLowerCase().includes(normalizedQuery) ||
          (c.group || '').toLowerCase().includes(normalizedQuery)
      )
      .slice(0, 15);
  }, [accountingAnalytics.allCreditors, accountingAnalytics.topCreditors, normalizedQuery]);

  const displayedStockItems = useMemo(() => {
    if (!normalizedQuery) return inventoryAnalytics.sortedStockItems;
    return inventoryAnalytics.sortedStockItems.filter((item) =>
      (item.name || '').toLowerCase().includes(normalizedQuery)
    );
  }, [inventoryAnalytics.sortedStockItems, normalizedQuery]);

  const displayedCashAccounts = useMemo(() => {
    if (!normalizedQuery) return bankingAnalytics.cashAccounts;
    return bankingAnalytics.cashAccounts.filter((acc) =>
      (acc.name || '').toLowerCase().includes(normalizedQuery)
    );
  }, [bankingAnalytics.cashAccounts, normalizedQuery]);

  const displayedBankAccounts = useMemo(() => {
    if (!normalizedQuery) return bankingAnalytics.bankAccounts;
    return bankingAnalytics.bankAccounts.filter((acc) =>
      (acc.name || '').toLowerCase().includes(normalizedQuery)
    );
  }, [bankingAnalytics.bankAccounts, normalizedQuery]);

  const displayedRecentBanking = useMemo(() => {
    if (!normalizedQuery) return bankingAnalytics.recentActivities;
    return bankingAnalytics.recentActivities.filter(
      (v) =>
        String(v.v_type || '').toLowerCase().includes(normalizedQuery) ||
        String(v.party_ledger_name || v.particulars || '').toLowerCase().includes(normalizedQuery)
    );
  }, [bankingAnalytics.recentActivities, normalizedQuery]);

  const debtorsDrTotal = displayedDebtors.filter((d) => d.rawBalance >= 0).reduce((s, d) => s + d.balance, 0);
  const debtorsCrTotal = displayedDebtors.filter((d) => d.rawBalance < 0).reduce((s, d) => s + d.balance, 0);
  const creditorsDrTotal = displayedCreditors.filter((c) => c.rawBalance >= 0).reduce((s, c) => s + c.balance, 0);
  const creditorsCrTotal = displayedCreditors.filter((c) => c.rawBalance < 0).reduce((s, c) => s + c.balance, 0);
  const topStockQtyTotal = displayedStockItems.reduce((s, it) => s + (Number(it.stock) || 0), 0);
  const topStockValTotal = displayedStockItems.reduce((s, it) => s + (Number(it.value) || 0), 0);
  const recentBankingTotal = displayedRecentBanking.reduce(
    (s, v) => s + (Number(v.total_amount) || 0),
    0
  );

  if (loading && accountingAnalytics.allDebtors.length === 0 && inventoryAnalytics.totalItemsCount === 0) {
    return (
      <div className="h-[calc(100dvh-3.5rem)] bg-background p-4 lg:p-6 overflow-hidden">
        <SkeletonLoader type="cards" pageKey="analytics" />
      </div>
    );
  }

  return (
    <div className="h-[calc(100dvh-3.5rem)] bg-background text-foreground flex flex-col overflow-hidden">
      {/* Fixed Single-Line Workbench Header */}
      <div className="shrink-0 z-30 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 shadow-xs">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          {/* Left: Tabs & Search */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0 flex-1">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-muted/70 border border-border shrink-0">
              <button
                type="button"
                onClick={() => onTabChange('accounting')}
                className={cn(
                  'h-7 px-2.5 rounded-md text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap',
                  activeTab === 'accounting'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>{t('bi.accounting')}</span>
              </button>
              <button
                type="button"
                onClick={() => onTabChange('inventory')}
                className={cn(
                  'h-7 px-2.5 rounded-md text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap',
                  activeTab === 'inventory'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Package className="w-3.5 h-3.5" />
                <span>{t('bi.inventory')}</span>
              </button>
              <button
                type="button"
                onClick={() => onTabChange('banking')}
                className={cn(
                  'h-7 px-2.5 rounded-md text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap',
                  activeTab === 'banking'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Landmark className="w-3.5 h-3.5" />
                <span>{t('bi.bankAndCash')}</span>
              </button>
            </div>

            <div className="relative flex-1 min-w-[160px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('biWb.searchPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('common.clear')}
                    className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted-foreground bg-muted border border-border rounded">
                    /
                  </kbd>
                )}
              </div>
            </div>
          </div>

          {/* Right: Period Selector, Verify, Export, Configure, Actions */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            <div className="flex items-center gap-1.5 bg-background border border-border px-2.5 h-8 rounded-lg">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="text-[10px] font-bold text-muted-foreground uppercase hidden sm:inline">
                {t('bi.period')}
              </span>
              <DateInput
                value={periodStart}
                onChange={onPeriodStartChange}
                ariaLabel={t('bi.period')}
                compact
                hideCalendarIcon
                className="w-[86px] shrink-0"
                inputClassName="bg-transparent text-[11px] border-0 focus:ring-0 p-0 h-5 font-mono text-foreground"
              />
              <span className="text-muted-foreground text-xs font-bold">–</span>
              <DateInput
                value={periodEnd}
                onChange={onPeriodEndChange}
                ariaLabel={t('bi.period')}
                compact
                hideCalendarIcon
                className="w-[86px] shrink-0"
                inputClassName="bg-transparent text-[11px] border-0 focus:ring-0 p-0 h-5 font-mono text-foreground"
              />
            </div>

            <button
              type="button"
              onClick={onRunTargetedVerification}
              disabled={isVerifying || loading}
              className={cn(
                'h-8 px-2.5 rounded-lg border transition-colors cursor-pointer inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap disabled:opacity-50',
                verificationStats.verifiedAt
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                  : 'bg-card text-foreground border-border hover:bg-muted'
              )}
              title={
                verificationStats.verifiedAt
                  ? t('biWb.verifiedTooltip', {
                      time: verificationStats.verifiedAt.toLocaleTimeString(),
                      checked: verificationStats.checkedCount,
                      adjusted: verificationStats.adjustedCount,
                    })
                  : t('biWb.verifyTooltip')
              }
            >
              {isVerifying ? (
                <RotateCw className="w-3.5 h-3.5 animate-spin text-primary" />
              ) : verificationStats.verifiedAt ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-primary" />
              )}
              <span>
                {isVerifying
                  ? t('bi.verifying')
                  : verificationStats.verifiedAt
                  ? t('bi.verified')
                  : t('bi.verifyBalances')}
              </span>
            </button>

            {/* Export Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                className="h-8 px-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'export'}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{t('wb.exportMenu')}</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {openMenu === 'export' && (
                <div className="absolute right-0 mt-1.5 w-60 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onExportActiveTabExcel();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t('wb.exportExcel')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenLedgerModal('debtors');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Users className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>{t('biWb.debtorsPdfReport')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenLedgerModal('creditors');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Truck className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    <span>{t('biWb.creditorsPdfReport')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Configure */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'configure' ? null : 'configure'))}
                className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'configure'}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
                <span>{t('wb.configureMenu')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>

              {openMenu === 'configure' && (
                <div className="absolute right-0 mt-1.5 w-52 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={toggleStripeView}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('wb.stripeView')}</span>
                    <span
                      className={cn(
                        'text-[10px] tracking-wide',
                        stripeView
                          ? 'px-1.5 py-0.5 rounded font-bold bg-highlight text-highlight-foreground'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {stripeView ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'actions' ? null : 'actions'))}
                className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'actions'}
                aria-label={t('wb.actionsMenu')}
              >
                <span>{t('wb.actionsMenu')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>

              {openMenu === 'actions' && (
                <div className="absolute right-0 mt-1.5 w-52 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRefresh();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.refresh')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setSearchQuery('');
                      onResetFilters();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable BI Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-5 space-y-5">
        {activeTab === 'accounting' && (
          <div className="space-y-5">
            {/* Primary KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  {t('bi.grossProfit')}
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                </span>
                <p className="text-xl sm:text-2xl font-bold text-foreground mt-2 tabular-nums">
                  {currencySymbol} {formatNumber(accountingAnalytics.grossProfit)}
                </p>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1 tabular-nums">
                  {accountingAnalytics.grossProfitMargin !== null
                    ? t('biWb.marginLabel', { value: accountingAnalytics.grossProfitMargin.toFixed(1) })
                    : 'N/A'}
                </span>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  {t('bi.netProfit')}
                  <span className="text-sm font-bold text-blue-500">{currencySymbol}</span>
                </span>
                <p className="text-xl sm:text-2xl font-bold text-foreground mt-2 tabular-nums">
                  {currencySymbol} {formatNumber(accountingAnalytics.netProfit)}
                </p>
                <span className="text-[11px] text-blue-600 dark:text-blue-400 font-medium mt-1 tabular-nums">
                  {accountingAnalytics.netProfitMargin !== null
                    ? t('biWb.marginLabel', { value: accountingAnalytics.netProfitMargin.toFixed(1) })
                    : 'N/A'}
                </span>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  {t('bi.assetsVsLiabilities')}
                  <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                </span>
                <p className="text-xl sm:text-2xl font-bold text-foreground mt-2 tabular-nums">
                  {currencySymbol} {formatNumber(accountingAnalytics.totalAssets)}
                </p>
                <span className="text-[11px] text-muted-foreground mt-1 tabular-nums truncate">
                  {t('biWb.liabNetWorth', {
                    liab: `${currencySymbol}${formatNumber(accountingAnalytics.totalLiabilities)}`,
                    worth: `${currencySymbol}${formatNumber(accountingAnalytics.netWorth)}`,
                  })}
                </span>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  {t('bi.currentRatio')}
                  <Activity className="w-3.5 h-3.5 text-amber-500" />
                </span>
                <p className="text-xl sm:text-2xl font-bold text-foreground mt-2 tabular-nums">
                  {accountingAnalytics.currentRatio !== null ? `${accountingAnalytics.currentRatio.toFixed(2)} : 1` : 'N/A'}
                </p>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums truncate">
                  {t('biWb.quickWorkingCap', {
                    quick: accountingAnalytics.quickRatio !== null ? accountingAnalytics.quickRatio.toFixed(2) : 'N/A',
                    wc: `${currencySymbol}${formatNumber(accountingAnalytics.workingCapital)}`,
                  })}
                </span>
              </div>
            </div>

            {/* Trading Breakdown Strip */}
            <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-border pb-2.5 mb-3">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-primary" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t('bi.tradingDetails')}
                  </h3>
                </div>
                <span className="text-[10px] bg-primary/10 text-primary border border-primary/20 px-2 py-0.5 rounded font-bold uppercase">
                  {t('bi.tradingAccount')}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                <div className="p-3 bg-blue-500/5 border border-blue-500/15 rounded-lg">
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 uppercase font-bold block">
                    {t('bi.grossSales')}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-foreground tabular-nums">
                    {currencySymbol} {formatNumber(accountingAnalytics.salesTotal)}
                  </span>
                </div>
                <div className="p-3 bg-amber-500/5 border border-amber-500/15 rounded-lg">
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 uppercase font-bold block">
                    {t('bi.grossPurchases')}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-foreground tabular-nums">
                    {currencySymbol} {formatNumber(accountingAnalytics.purchaseTotal)}
                  </span>
                </div>
                <div className="p-3 bg-rose-500/5 border border-rose-500/15 rounded-lg">
                  <span className="text-[10px] text-rose-600 dark:text-rose-400 uppercase font-bold block">
                    {t('bi.directExpenses')}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-foreground tabular-nums">
                    {currencySymbol} {formatNumber(accountingAnalytics.directExpense)}
                  </span>
                </div>
                <div className="p-3 bg-emerald-500/5 border border-emerald-500/15 rounded-lg">
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 uppercase font-bold block">
                    {t('bi.directIncomes')}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-foreground tabular-nums">
                    {currencySymbol} {formatNumber(accountingAnalytics.directIncome)}
                  </span>
                </div>
                <div className="p-3 bg-indigo-500/5 border border-indigo-500/15 rounded-lg">
                  <span className="text-[10px] text-indigo-600 dark:text-indigo-400 uppercase font-bold block">
                    {t('bi.openingStock')}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-foreground tabular-nums">
                    {currencySymbol} {formatNumber(accountingAnalytics.openingStock)}
                  </span>
                </div>
                <div className="p-3 bg-teal-500/5 border border-teal-500/15 rounded-lg">
                  <span className="text-[10px] text-teal-600 dark:text-teal-400 uppercase font-bold block">
                    {t('bi.closingStock')}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-foreground tabular-nums">
                    {currencySymbol} {formatNumber(accountingAnalytics.closingStock)}
                  </span>
                </div>
              </div>
            </div>

            {/* Charts Row 1 */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div
                onClick={() => onOpenGraphModal('sales_purchase', salesTrendRange)}
                className="bg-card border border-border p-4 rounded-xl flex flex-col justify-between shadow-xs select-none cursor-pointer hover:border-primary/50 transition-all group"
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                      {t('biWb.salesPurchaseChartTitle')}
                      <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary" />
                    </h3>
                    <p className="text-[10px] text-muted-foreground">{t('biWb.salesPurchaseChartSub')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {renderRangeDropdown(salesTrendRange, onSalesTrendRangeChange)}
                    <span className="text-[10px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                      {t('bi.enlarge')} ↗
                    </span>
                  </div>
                </div>
                <div className="h-[225px] w-full relative select-none" style={{ userSelect: 'none' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={getFilteredMonthlyData(accountingAnalytics.monthlyTrends, salesTrendRange)}>
                      <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                      <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={(v) => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px' }}
                        formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                      />
                      <Area type="monotone" dataKey="sales" name={t('biWb.salesTurnover')} stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.15} />
                      <Area type="monotone" dataKey="purchase" name={t('biWb.purchaseVolume')} stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.15} />
                      <Legend verticalAlign="bottom" iconType="circle" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div
                onClick={() => onOpenGraphModal('profit_trend', profitTrendRange)}
                className="bg-card border border-border p-4 rounded-xl flex flex-col justify-between shadow-xs select-none cursor-pointer hover:border-primary/50 transition-all group"
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                      {t('biWb.profitTrendChartTitle')}
                      <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary" />
                    </h3>
                    <p className="text-[10px] text-muted-foreground">{t('biWb.profitTrendChartSub')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {renderRangeDropdown(profitTrendRange, onProfitTrendRangeChange)}
                    <span className="text-[10px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                      {t('bi.enlarge')} ↗
                    </span>
                  </div>
                </div>
                <div className="h-[225px] w-full relative select-none" style={{ userSelect: 'none' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={getFilteredMonthlyData(accountingAnalytics.monthlyTrends, profitTrendRange)}>
                      <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                      <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={(v) => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px' }}
                        formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                      />
                      <Line type="monotone" dataKey="grossProfit" name={t('bi.grossProfit')} stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="netProfit" name={t('bi.netProfit')} stroke="#6366f1" strokeWidth={2.5} dot={{ r: 3 }} />
                      <Legend verticalAlign="bottom" iconType="circle" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Charts Row 2 */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div
                onClick={() => onOpenGraphModal('cash_flow_volume', volumeTrendRange)}
                className="bg-card border border-border p-4 rounded-xl flex flex-col justify-between shadow-xs select-none cursor-pointer hover:border-primary/50 transition-all group"
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                      {t('biWb.volumeFlowChartTitle')}
                      <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary" />
                    </h3>
                    <p className="text-[10px] text-muted-foreground">{t('biWb.volumeFlowChartSub')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {renderRangeDropdown(volumeTrendRange, onVolumeTrendRangeChange)}
                    <span className="text-[10px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                      {t('bi.enlarge')} ↗
                    </span>
                  </div>
                </div>
                <div className="h-[215px] w-full relative select-none" style={{ userSelect: 'none' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={getFilteredMonthlyData(accountingAnalytics.monthlyTrends, volumeTrendRange)}>
                      <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                      <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={(v) => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px' }}
                        formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                      />
                      <Bar dataKey="inflows" name={t('biWb.totalInflows')} fill="#10b981" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="outflows" name={t('biWb.totalOutflows')} fill="#ef4444" radius={[3, 3, 0, 0]} />
                      <Legend verticalAlign="bottom" iconType="circle" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div
                onClick={() => onOpenGraphModal('cost_centres')}
                className="bg-card border border-border p-4 rounded-xl flex flex-col justify-between shadow-xs select-none cursor-pointer hover:border-primary/50 transition-all group"
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                      {t('biWb.costCentreChartTitle')}
                      <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary" />
                    </h3>
                    <p className="text-[10px] text-muted-foreground">{t('biWb.costCentreChartSub')}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                      {t('bi.enlarge')} ↗
                    </span>
                  </div>
                </div>
                <div className="h-[215px] w-full relative select-none" style={{ userSelect: 'none' }}>
                  {accountingAnalytics.topCostCentres.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={accountingAnalytics.topCostCentres} layout="vertical" margin={{ left: 15 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} horizontal={false} />
                        <XAxis type="number" tickFormatter={(v) => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                        <YAxis dataKey="name" type="category" width={115} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px' }}
                          formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('biWb.allocatedExpense')]}
                        />
                        <Bar dataKey="amount" name={t('biWb.allocatedExpense')} fill="#e11d48" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-muted-foreground italic">
                      {t('biWb.noExpensesInPeriod')}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Sundry Debtors & Creditors Tables with Sticky Headers & Pinned Bottom Summary Rows */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Top Debtors */}
              <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs flex flex-col">
                <div className="px-4 py-3 border-b border-border flex justify-between items-center bg-muted/20">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-500" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {t('bi.topDebtors')}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenLedgerModal('debtors')}
                    className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 transition-colors cursor-pointer"
                  >
                    {t('bi.viewMore')} →
                  </button>
                </div>
                <div className="overflow-auto max-h-[300px]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-muted/95 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border z-10">
                      <tr>
                        <th className="px-3 py-2 text-center w-10 align-middle">#</th>
                        <th className="px-3 py-2 align-middle">{t('bi.customerDebtor')}</th>
                        <th className="px-3 py-2 align-middle">{t('common.group')}</th>
                        <th className="px-3 py-2 text-right align-middle">{t('reports.closingBalance')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {displayedDebtors.length > 0 ? (
                        displayedDebtors.map((d, idx) => {
                          const isDr = d.rawBalance !== undefined ? d.rawBalance >= 0 : true;
                          return (
                            <tr
                              key={d.id || d.name}
                              onClick={() => onNavigate(`/reports/ledger?ledgerId=${d.id}`)}
                              className={cn(
                                'cursor-pointer transition-colors group',
                                stripeView && idx % 2 !== 0 ? 'bg-foreground/[0.05] hover:bg-primary/10' : 'hover:bg-primary/10'
                              )}
                            >
                              <td className="px-3 py-2 text-center text-[11px] text-muted-foreground tabular-nums align-middle">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2 font-semibold text-foreground group-hover:text-primary align-middle">
                                {d.name}
                              </td>
                              <td className="px-3 py-2 text-[11px] text-muted-foreground align-middle">
                                {d.group}
                              </td>
                              <td
                                className={cn(
                                  'px-3 py-2 text-right font-bold tabular-nums whitespace-nowrap align-middle',
                                  isDr ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                                )}
                              >
                                {currencySymbol} {formatNumber(d.balance)} {isDr ? 'Dr' : 'Cr'}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={4} className="p-6 text-center text-muted-foreground text-xs align-middle">
                            {t('biWb.noDebtors')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot className="sticky bottom-0 bg-muted/95 backdrop-blur-xs border-t border-border z-10">
                      <tr>
                        <td className="px-3 py-2 text-center text-[11px] font-bold text-muted-foreground align-middle">Σ</td>
                        <td className="px-3 py-2 text-[11px] font-bold uppercase text-foreground align-middle">
                          {t('biWb.summaryShowingCount', { shown: displayedDebtors.length, total: accountingAnalytics.allDebtors.length })}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-rose-600 dark:text-rose-400 font-semibold tabular-nums align-middle">
                          {debtorsCrTotal > 0 ? `Cr ${currencySymbol}${formatNumber(debtorsCrTotal)}` : ''}
                        </td>
                        <td className="px-3 py-2 text-right text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums align-middle">
                          Dr {currencySymbol} {formatNumber(debtorsDrTotal)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Top Creditors */}
              <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs flex flex-col">
                <div className="px-4 py-3 border-b border-border flex justify-between items-center bg-muted/20">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-rose-500" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {t('bi.topCreditors')}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenLedgerModal('creditors')}
                    className="text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-rose-500/10 border border-rose-500/20 transition-colors cursor-pointer"
                  >
                    {t('bi.viewMore')} →
                  </button>
                </div>
                <div className="overflow-auto max-h-[300px]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-muted/95 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border z-10">
                      <tr>
                        <th className="px-3 py-2 text-center w-10 align-middle">#</th>
                        <th className="px-3 py-2 align-middle">{t('bi.supplierCreditor')}</th>
                        <th className="px-3 py-2 align-middle">{t('common.group')}</th>
                        <th className="px-3 py-2 text-right align-middle">{t('reports.closingBalance')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {displayedCreditors.length > 0 ? (
                        displayedCreditors.map((c, idx) => {
                          const isDr = c.rawBalance !== undefined ? c.rawBalance >= 0 : false;
                          return (
                            <tr
                              key={c.id || c.name}
                              onClick={() => onNavigate(`/reports/ledger?ledgerId=${c.id}`)}
                              className={cn(
                                'cursor-pointer transition-colors group',
                                stripeView && idx % 2 !== 0 ? 'bg-foreground/[0.05] hover:bg-primary/10' : 'hover:bg-primary/10'
                              )}
                            >
                              <td className="px-3 py-2 text-center text-[11px] text-muted-foreground tabular-nums align-middle">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2 font-semibold text-foreground group-hover:text-primary align-middle">
                                {c.name}
                              </td>
                              <td className="px-3 py-2 text-[11px] text-muted-foreground align-middle">
                                {c.group}
                              </td>
                              <td
                                className={cn(
                                  'px-3 py-2 text-right font-bold tabular-nums whitespace-nowrap align-middle',
                                  isDr ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                                )}
                              >
                                {currencySymbol} {formatNumber(c.balance)} {isDr ? 'Dr' : 'Cr'}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={4} className="p-6 text-center text-muted-foreground text-xs align-middle">
                            {t('biWb.noCreditors')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot className="sticky bottom-0 bg-muted/95 backdrop-blur-xs border-t border-border z-10">
                      <tr>
                        <td className="px-3 py-2 text-center text-[11px] font-bold text-muted-foreground align-middle">Σ</td>
                        <td className="px-3 py-2 text-[11px] font-bold uppercase text-foreground align-middle">
                          {t('biWb.summaryShowingCount', { shown: displayedCreditors.length, total: accountingAnalytics.allCreditors.length })}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums align-middle">
                          {creditorsDrTotal > 0 ? `Dr ${currencySymbol}${formatNumber(creditorsDrTotal)}` : ''}
                        </td>
                        <td className="px-3 py-2 text-right text-xs font-bold text-rose-600 dark:text-rose-400 tabular-nums align-middle">
                          Cr {currencySymbol} {formatNumber(creditorsCrTotal)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'inventory' && (
          <div className="space-y-5">
            {/* Inventory Summary KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  {t('bi.totalStockValue')}
                  <Package className="w-3.5 h-3.5 text-amber-500" />
                </span>
                <p className="text-xl sm:text-2xl font-bold text-foreground mt-2 tabular-nums">
                  {currencySymbol} {formatNumber(inventoryAnalytics.totalStockValue)}
                </p>
                <span className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                  {formatQuantity(inventoryAnalytics.totalStockQty, 'Pcs')} · {currencySymbol}{formatNumber(inventoryAnalytics.avgItemValue)} avg
                </span>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  {t('bi.totalRegisteredItems')}
                  <Boxes className="w-3.5 h-3.5 text-blue-500" />
                </span>
                <p className="text-xl sm:text-2xl font-bold text-foreground mt-2 tabular-nums">
                  {inventoryAnalytics.totalItemsCount}
                </p>
                <span className="text-[11px] text-blue-600 dark:text-blue-400 mt-1">
                  {t('biWb.activeCatalog')}
                </span>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  {t('bi.lowStockReorder')}
                  <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                </span>
                <p className="text-xl sm:text-2xl font-bold text-amber-600 dark:text-amber-400 mt-2 tabular-nums">
                  {inventoryAnalytics.lowStockCount}
                </p>
                <span className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                  {t('biWb.reorderTriggered')}
                </span>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  {t('bi.outOfStockItems')}
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                </span>
                <p className="text-xl sm:text-2xl font-bold text-rose-600 dark:text-rose-400 mt-2 tabular-nums">
                  {inventoryAnalytics.outOfStockCount}
                </p>
                <span className="text-[11px] text-rose-500 mt-1">
                  {t('biWb.zeroStockItems')}
                </span>
              </div>
            </div>

            {/* Inventory Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div
                onClick={() => onOpenGraphModal('stock_movement', stockTrendRange)}
                className="bg-card border border-border p-4 rounded-xl flex flex-col justify-between shadow-xs select-none cursor-pointer hover:border-primary/50 transition-all group"
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                      {t('biWb.stockMovementChartTitle')}
                      <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary" />
                    </h3>
                    <p className="text-[10px] text-muted-foreground">{t('biWb.stockMovementChartSub')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {renderRangeDropdown(stockTrendRange, onStockTrendRangeChange)}
                    <span className="text-[10px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                      {t('bi.enlarge')} ↗
                    </span>
                  </div>
                </div>
                <div className="h-[225px] w-full relative select-none" style={{ userSelect: 'none' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={getFilteredMonthlyData(inventoryAnalytics.stockMonthlyTrends, stockTrendRange)}>
                      <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                      <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={(v) => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px' }}
                        formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                      />
                      <Area type="monotone" dataKey="valuation" name={t('bi.valuation')} stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.15} />
                      <Legend verticalAlign="bottom" iconType="circle" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div
                onClick={() => onOpenGraphModal('stock_groups')}
                className="bg-card border border-border p-4 rounded-xl flex flex-col justify-between shadow-xs select-none cursor-pointer hover:border-primary/50 transition-all group"
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                      {t('biWb.stockGroupsChartTitle')}
                      <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary" />
                    </h3>
                    <p className="text-[10px] text-muted-foreground">{t('biWb.stockGroupsChartSub')}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                      {t('bi.enlarge')} ↗
                    </span>
                  </div>
                </div>
                <div className="h-[225px] w-full relative select-none" style={{ userSelect: 'none' }}>
                  {inventoryAnalytics.topStockGroups.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={inventoryAnalytics.topStockGroups}>
                        <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                        <XAxis dataKey="name" fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={(v) => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px' }}
                          formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('bi.valuation')]}
                        />
                        <Bar dataKey="value" name={t('bi.valuation')} fill="#3b82f6" radius={[4, 4, 0, 0]} />
                        <Legend verticalAlign="bottom" iconType="circle" />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-muted-foreground italic">
                      {t('biWb.noStockGroups')}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Category Pie & Top Stock Items Table with Sticky Footer */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div
                onClick={() => onOpenGraphModal('stock_categories')}
                className="bg-card border border-border p-4 rounded-xl flex flex-col justify-between shadow-xs select-none cursor-pointer hover:border-primary/50 transition-all group"
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                      <PieChartIcon className="w-3.5 h-3.5 text-emerald-500" />
                      {t('biWb.stockCategoryChartTitle')}
                      <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary" />
                    </h3>
                    <p className="text-[10px] text-muted-foreground">{t('biWb.stockCategoryChartSub')}</p>
                  </div>
                  <span className="text-[10px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                    {t('bi.enlarge')} ↗
                  </span>
                </div>
                <div className="h-[175px] w-full flex items-center justify-center relative select-none my-1" style={{ userSelect: 'none' }}>
                  {inventoryAnalytics.allStockCategories.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={inventoryAnalytics.allStockCategories}
                          cx="50%"
                          cy="50%"
                          innerRadius={45}
                          outerRadius={70}
                          paddingAngle={3}
                          dataKey="value"
                        >
                          {inventoryAnalytics.allStockCategories.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={categoryColors[index % categoryColors.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px' }}
                          formatter={(val: any, name: any) => [`${currencySymbol} ${formatNumber(val)}`, name || t('bi.valuation')]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-muted-foreground italic">
                      {t('biWb.noCategories')}
                    </div>
                  )}
                </div>
                {inventoryAnalytics.allStockCategories.length > 0 && (
                  <div className="mt-1 pt-2 border-t border-border/50 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px]">
                    {inventoryAnalytics.allStockCategories.slice(0, 8).map((cat, index) => (
                      <span key={cat.name} className="inline-flex items-center gap-1 whitespace-nowrap text-muted-foreground">
                        <span
                          className="w-2 h-2 rounded-full inline-block shrink-0"
                          style={{ backgroundColor: categoryColors[index % categoryColors.length] }}
                        />
                        {cat.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs flex flex-col">
                <div className="px-4 py-3 border-b border-border flex justify-between items-center bg-muted/20 flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <Boxes className="w-4 h-4 text-primary" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {t('bi.top5StockItems')}
                    </h4>
                  </div>

                  <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-lg border border-border">
                    <button
                      type="button"
                      onClick={() => onStockSortByChange('quantity')}
                      className={cn(
                        'px-2.5 py-1 text-[10px] font-bold uppercase rounded-md transition-all cursor-pointer',
                        stockSortBy === 'quantity'
                          ? 'bg-primary text-primary-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {t('common.quantity')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onStockSortByChange('valuation')}
                      className={cn(
                        'px-2.5 py-1 text-[10px] font-bold uppercase rounded-md transition-all cursor-pointer',
                        stockSortBy === 'valuation'
                          ? 'bg-primary text-primary-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {t('bi.valuation')}
                    </button>
                  </div>
                </div>

                <div className="overflow-auto max-h-[300px] flex-1">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-muted/95 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border z-10">
                      <tr>
                        <th className="px-3 py-2 text-center w-10 align-middle">#</th>
                        <th className="px-3 py-2 align-middle">{t('common.itemName')}</th>
                        <th className={cn('px-3 py-2 text-right align-middle', stockSortBy === 'quantity' && 'text-primary font-bold')}>
                          {t('bi.inStockQty')}
                        </th>
                        <th className={cn('px-3 py-2 text-right align-middle', stockSortBy === 'valuation' && 'text-amber-500 font-bold')}>
                          {t('bi.valuation')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {displayedStockItems.length > 0 ? (
                        displayedStockItems.map((item, idx) => (
                          <tr
                            key={item.id || item.name}
                            onClick={() => item.id && onNavigate(`/reports/stock-item?itemId=${item.id}`)}
                            className={cn(
                              'cursor-pointer transition-colors group',
                              stripeView && idx % 2 !== 0 ? 'bg-foreground/[0.05] hover:bg-primary/10' : 'hover:bg-primary/10'
                            )}
                          >
                            <td className="px-3 py-2 text-center text-[11px] text-muted-foreground tabular-nums align-middle">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2 font-semibold text-foreground group-hover:text-primary align-middle">
                              {item.name}
                            </td>
                            <td className={cn('px-3 py-2 text-right tabular-nums align-middle', stockSortBy === 'quantity' ? 'font-bold text-foreground' : 'text-muted-foreground')}>
                              {formatQuantity(item.stock, item.unit)}
                            </td>
                            <td className={cn('px-3 py-2 text-right font-bold tabular-nums align-middle', stockSortBy === 'valuation' ? 'text-amber-500' : 'text-foreground')}>
                              {currencySymbol} {formatNumber(item.value)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} className="p-6 text-center text-muted-foreground text-xs align-middle">
                            {t('biWb.noStockItems')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot className="sticky bottom-0 bg-muted/95 backdrop-blur-xs border-t border-border z-10">
                      <tr>
                        <td className="px-3 py-2 text-center text-[11px] font-bold text-muted-foreground align-middle">Σ</td>
                        <td className="px-3 py-2 text-[11px] font-bold uppercase text-foreground align-middle">
                          {t('biWb.summaryItemsCount', { count: displayedStockItems.length })}
                        </td>
                        <td className="px-3 py-2 text-right text-xs font-bold text-foreground tabular-nums align-middle">
                          {formatQuantity(topStockQtyTotal, 'Pcs')}
                        </td>
                        <td className="px-3 py-2 text-right text-xs font-bold text-amber-600 dark:text-amber-400 tabular-nums align-middle">
                          {currencySymbol} {formatNumber(topStockValTotal)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'banking' && (
          <div className="space-y-5">
            {/* Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  {t('bi.totalLiquidFunds')}
                  <Wallet className="w-3.5 h-3.5 text-emerald-500" />
                </span>
                <p className="text-xl sm:text-2xl font-bold text-foreground mt-2 tabular-nums">
                  {currencySymbol} {formatNumber(bankingAnalytics.totalLiquidity)}
                </p>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">
                  {t('biWb.liquidCollective')}
                </span>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  {t('bi.cashInHand')}
                  <span className="text-sm font-bold text-emerald-600">{currencySymbol}</span>
                </span>
                <p className="text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2 tabular-nums">
                  {currencySymbol} {formatNumber(bankingAnalytics.totalCash)}
                </p>
                <span className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                  {t('biWb.cashHeadsActive', { count: bankingAnalytics.cashAccounts.length })}
                </span>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  {t('bi.bankAccounts')}
                  <Landmark className="w-3.5 h-3.5 text-blue-500" />
                </span>
                <p className="text-xl sm:text-2xl font-bold text-blue-600 dark:text-blue-400 mt-2 tabular-nums">
                  {currencySymbol} {formatNumber(bankingAnalytics.totalBank)}
                </p>
                <span className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                  {t('biWb.bankAccountsActive', { count: bankingAnalytics.bankAccounts.length })}
                </span>
              </div>
            </div>

            {/* Banking Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div
                onClick={() => onOpenGraphModal('liquidity_composition')}
                className="bg-card border border-border p-4 rounded-xl flex flex-col justify-between shadow-xs select-none cursor-pointer hover:border-primary/50 transition-all group"
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                      {t('bi.liquidityComposition')}
                      <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary" />
                    </h3>
                    <p className="text-[10px] text-muted-foreground">{t('biWb.liquiditySub')}</p>
                  </div>
                  <span className="text-[10px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                    {t('bi.enlarge')} ↗
                  </span>
                </div>
                <div className="h-[215px] w-full flex items-center justify-center relative select-none" style={{ userSelect: 'none' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={bankingAnalytics.liquidityBreakdown}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={82}
                        paddingAngle={4}
                        dataKey="value"
                      >
                        {bankingAnalytics.liquidityBreakdown.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px' }}
                        formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('common.total')]}
                      />
                      <Legend verticalAlign="bottom" iconType="circle" />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div
                onClick={() => onOpenGraphModal('cash_flow_dynamics')}
                className="bg-card border border-border p-4 rounded-xl flex flex-col justify-between shadow-xs select-none cursor-pointer hover:border-primary/50 transition-all group"
              >
                <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                      {t('bi.cashFlowDynamics')}
                      <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary" />
                    </h3>
                    <p className="text-[10px] text-muted-foreground">{t('biWb.cashFlowSub')}</p>
                  </div>
                  <span className="text-[10px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                    {t('bi.enlarge')} ↗
                  </span>
                </div>
                <div className="h-[215px] w-full relative select-none" style={{ userSelect: 'none' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={bankingAnalytics.flowData}>
                      <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                      <XAxis dataKey="name" fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={(v) => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px' }}
                        formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('common.amount')]}
                      />
                      <Bar dataKey="amount" radius={[4, 4, 0, 0]}>
                        {bankingAnalytics.flowData.map((entry, index) => (
                          <Cell key={`bar-${index}`} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Cash & Bank Account Ledgers with Sticky Headers & Summary Rows */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs flex flex-col">
                <div className="px-4 py-3 border-b border-border flex justify-between items-center bg-muted/20">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t('bi.cashHeadsPettyCash')}
                  </h4>
                  <span className="text-xs font-bold text-emerald-500 tabular-nums">
                    {currencySymbol} {formatNumber(bankingAnalytics.totalCash)}
                  </span>
                </div>
                <div className="overflow-auto max-h-[240px]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-muted/95 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border z-10">
                      <tr>
                        <th className="px-3 py-2 align-middle">{t('biWb.colAccount')}</th>
                        <th className="px-3 py-2 text-right align-middle">{t('common.balance')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {displayedCashAccounts.length > 0 ? (
                        displayedCashAccounts.map((acc, idx) => (
                          <tr
                            key={acc.name}
                            className={cn(stripeView && idx % 2 !== 0 ? 'bg-foreground/[0.05]' : 'hover:bg-muted/30')}
                          >
                            <td className="px-3 py-2 font-semibold text-foreground align-middle">
                              <span className="inline-flex items-center gap-2">
                                <Wallet className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                {acc.name}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-bold text-foreground tabular-nums align-middle">
                              {currencySymbol} {formatNumber(acc.balance)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={2} className="p-5 text-center text-xs text-muted-foreground align-middle">
                            {t('biWb.noCashHeads')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot className="sticky bottom-0 bg-muted/95 backdrop-blur-xs border-t border-border z-10">
                      <tr>
                        <td className="px-3 py-2 text-[11px] font-bold uppercase text-foreground align-middle">
                          {t('common.total')} ({displayedCashAccounts.length})
                        </td>
                        <td className="px-3 py-2 text-right text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums align-middle">
                          {currencySymbol} {formatNumber(displayedCashAccounts.reduce((s, a) => s + a.balance, 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs flex flex-col">
                <div className="px-4 py-3 border-b border-border flex justify-between items-center bg-muted/20">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t('bi.bankAccountsWallets')}
                  </h4>
                  <span className="text-xs font-bold text-blue-500 tabular-nums">
                    {currencySymbol} {formatNumber(bankingAnalytics.totalBank)}
                  </span>
                </div>
                <div className="overflow-auto max-h-[240px]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-muted/95 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border z-10">
                      <tr>
                        <th className="px-3 py-2 align-middle">{t('biWb.colAccount')}</th>
                        <th className="px-3 py-2 text-right align-middle">{t('common.balance')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {displayedBankAccounts.length > 0 ? (
                        displayedBankAccounts.map((acc, idx) => (
                          <tr
                            key={acc.name}
                            className={cn(stripeView && idx % 2 !== 0 ? 'bg-foreground/[0.05]' : 'hover:bg-muted/30')}
                          >
                            <td className="px-3 py-2 font-semibold text-foreground align-middle">
                              <span className="inline-flex items-center gap-2">
                                <Landmark className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                                {acc.name}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-bold text-foreground tabular-nums align-middle">
                              {currencySymbol} {formatNumber(acc.balance)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={2} className="p-5 text-center text-xs text-muted-foreground align-middle">
                            {t('biWb.noBankAccounts')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot className="sticky bottom-0 bg-muted/95 backdrop-blur-xs border-t border-border z-10">
                      <tr>
                        <td className="px-3 py-2 text-[11px] font-bold uppercase text-foreground align-middle">
                          {t('common.total')} ({displayedBankAccounts.length})
                        </td>
                        <td className="px-3 py-2 text-right text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums align-middle">
                          {currencySymbol} {formatNumber(displayedBankAccounts.reduce((s, a) => s + a.balance, 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>

            {/* Recent Banking Activities Table with Sticky Header & Pinned Footer */}
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="px-4 py-3 border-b border-border flex justify-between items-center bg-muted/20">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-primary" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t('biWb.recentBankingActivities')}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/reports/cash-flow')}
                  className="text-[11px] text-primary font-bold uppercase hover:underline cursor-pointer"
                >
                  {t('biWb.viewAllRegisters')} →
                </button>
              </div>
              <div className="overflow-auto max-h-[300px]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-muted/95 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border z-10">
                    <tr>
                      <th className="px-3 py-2 text-center w-10 align-middle">#</th>
                      <th className="px-3 py-2 align-middle">{t('common.date')}</th>
                      <th className="px-3 py-2 align-middle">{t('biWb.colVoucherType')}</th>
                      <th className="px-3 py-2 align-middle">{t('biWb.colParticulars')}</th>
                      <th className="px-3 py-2 text-right align-middle">{t('common.amount')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {displayedRecentBanking.length > 0 ? (
                      displayedRecentBanking.map((v, idx) => (
                        <tr
                          key={v.id || v.v_no || idx}
                          className={cn(stripeView && idx % 2 !== 0 ? 'bg-foreground/[0.05]' : 'hover:bg-muted/30')}
                        >
                          <td className="px-3 py-2 text-center text-[11px] text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground tabular-nums align-middle whitespace-nowrap">
                            {v.v_date || v.date || 'N/A'}
                          </td>
                          <td className="px-3 py-2 align-middle">
                            <span
                              className={cn(
                                'px-2 py-0.5 text-[10px] rounded font-bold uppercase border',
                                v.v_type?.toLowerCase() === 'receipt'
                                  ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                                  : v.v_type?.toLowerCase() === 'payment'
                                  ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                                  : 'bg-blue-500/10 text-blue-500 border-blue-500/20'
                              )}
                            >
                              {v.v_type || t('biWb.voucherFallback')}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-semibold text-foreground align-middle">
                            {v.party_ledger_name || v.particulars || t('biWb.bankingTransfer')}
                          </td>
                          <td className="px-3 py-2 text-right font-bold text-foreground tabular-nums align-middle whitespace-nowrap">
                            {currencySymbol} {formatNumber(v.total_amount || 0)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-muted-foreground text-xs align-middle">
                          {t('biWb.noRecentBanking')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="sticky bottom-0 bg-muted/95 backdrop-blur-xs border-t border-border z-10">
                    <tr>
                      <td className="px-3 py-2 text-center text-[11px] font-bold text-muted-foreground align-middle">Σ</td>
                      <td className="px-3 py-2 text-[11px] font-bold uppercase text-foreground align-middle">
                        {t('common.total')}
                      </td>
                      <td colSpan={2} className="px-3 py-2 text-[11px] text-muted-foreground align-middle">
                        {t('biWb.summaryVouchersCount', { count: displayedRecentBanking.length })}
                      </td>
                      <td className="px-3 py-2 text-right text-xs font-bold text-foreground tabular-nums align-middle">
                        {currencySymbol} {formatNumber(recentBankingTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
