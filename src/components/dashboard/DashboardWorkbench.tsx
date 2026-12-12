import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BarChart3,
  BellRing,
  ChevronRight,
  Clock,
  CreditCard,
  FileText,
  Landmark,
  Package,
  PieChart as PieChartIcon,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn, ensureDate, formatNumber } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme } from '../../contexts/ThemeContext';
import { differenceInDays } from 'date-fns';
import { DateInput } from '../DateInput';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

export interface DashboardWorkbenchCardItem {
  key: string;
  title: string;
  icon: any;
  color?: string;
}

interface DashboardWorkbenchProps {
  companyName: string;
  company: any;
  isAdmin: boolean;
  loading: boolean;
  stats: Record<string, any>;
  selectedCards: DashboardWorkbenchCardItem[];
  recentVouchers: any[];
  periodStart: string;
  periodEnd: string;
  onPeriodStartChange: (val: string) => void;
  onPeriodEndChange: (val: string) => void;
  onRefresh: () => void;
  lastUpdated: number;
  isStale: boolean;
  formatFY: (start: string, end: string) => string;
  formatDate: (dateStr: string) => string;
  formatTimestamp: (ts: number) => string;
  safeFormat: (date: any, formatStr: string) => string;
  showQuickActions: boolean;
  dashboardQuickActions: string[];
  showDashboardLowStockAlert: boolean;
  showDashboardDueAlert: boolean;
  showDashboardCashBank: boolean;
  showDashboardTopExpenses: boolean;
  lowStockCount: number;
  dueSummary: { totalDue: number; customerCount: number };
  cashBankData: { name: string; value: number; color: string }[];
  topExpensesData: { name: string; amount: number }[];
  onNavigate: (path: string) => void;
  onShowNotification: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

interface LaunchpadModule {
  id: string;
  title: string;
  desc: string;
  badge: string;
  url: string;
  icon: any;
  accentClass: string;
}

export const DashboardWorkbench: React.FC<DashboardWorkbenchProps> = ({
  companyName,
  company,
  isAdmin,
  loading,
  stats,
  selectedCards,
  recentVouchers,
  periodStart,
  periodEnd,
  onPeriodStartChange,
  onPeriodEndChange,
  onRefresh,
  lastUpdated,
  isStale,
  formatFY,
  formatDate,
  formatTimestamp,
  safeFormat,
  showQuickActions,
  dashboardQuickActions,
  showDashboardLowStockAlert,
  showDashboardDueAlert,
  showDashboardCashBank,
  showDashboardTopExpenses,
  lowStockCount,
  dueSummary,
  cashBankData,
  topExpensesData,
  onNavigate,
  onShowNotification,
}) => {
  const { t } = useLanguage();
  const { theme } = useTheme();
  const isDarkTheme = theme === 'dark';

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const desktopModuleRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileModuleRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const desktopVoucherRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileVoucherRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const isDemoMode =
    typeof window !== 'undefined' && localStorage.getItem('erp_is_demo_mode') === 'true';

  const modules: LaunchpadModule[] = useMemo(
    () => [
      {
        id: 'vouchers',
        title: t('dashWb.mod.vouchers.title'),
        desc: t('dashWb.mod.vouchers.desc'),
        badge: t('dashWb.mod.vouchers.badge'),
        url: '/vouchers/new',
        icon: FileText,
        accentClass: 'text-blue-600 dark:text-blue-400 bg-blue-500/10',
      },
      {
        id: 'ledgers',
        title: t('dashWb.mod.ledgers.title'),
        desc: t('dashWb.mod.ledgers.desc'),
        badge: t('dashWb.mod.ledgers.badge'),
        url: '/accounts',
        icon: Users,
        accentClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
      },
      {
        id: 'inventory',
        title: t('dashWb.mod.inventory.title'),
        desc: t('dashWb.mod.inventory.desc'),
        badge: t('dashWb.mod.inventory.badge'),
        url: '/inventory/items',
        icon: Package,
        accentClass: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
      },
      {
        id: 'bi',
        title: t('dashWb.mod.bi.title'),
        desc: t('dashWb.mod.bi.desc'),
        badge: t('dashWb.mod.bi.badge'),
        url: '/business-intelligence',
        icon: TrendingUp,
        accentClass: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10',
      },
      {
        id: 'reports',
        title: t('dashWb.mod.reports.title'),
        desc: t('dashWb.mod.reports.desc'),
        badge: t('dashWb.mod.reports.badge'),
        url: '/reports',
        icon: BarChart3,
        accentClass: 'text-rose-600 dark:text-rose-400 bg-rose-500/10',
      },
      {
        id: 'daybook',
        title: t('dashWb.mod.daybook.title'),
        desc: t('dashWb.mod.daybook.desc'),
        badge: t('dashWb.mod.daybook.badge'),
        url: '/reports/daybook',
        icon: Clock,
        accentClass: 'text-violet-600 dark:text-violet-400 bg-violet-500/10',
      },
      {
        id: 'due',
        title: t('dashWb.mod.due.title'),
        desc: t('dashWb.mod.due.desc'),
        badge: t('dashWb.mod.due.badge'),
        url: '/reports/due-payments',
        icon: BellRing,
        accentClass: 'text-orange-600 dark:text-orange-400 bg-orange-500/10',
      },
      {
        id: 'audit',
        title: t('dashWb.mod.audit.title'),
        desc: t('dashWb.mod.audit.desc'),
        badge: t('dashWb.mod.audit.badge'),
        url: '/reports/audit-trail',
        icon: ShieldCheck,
        accentClass: 'text-teal-600 dark:text-teal-400 bg-teal-500/10',
      },
    ],
    [t]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredModules = useMemo(() => {
    if (!normalizedQuery) return modules;
    return modules.filter(
      (m) =>
        m.title.toLowerCase().includes(normalizedQuery) ||
        m.desc.toLowerCase().includes(normalizedQuery) ||
        m.badge.toLowerCase().includes(normalizedQuery) ||
        m.url.toLowerCase().includes(normalizedQuery)
    );
  }, [modules, normalizedQuery]);

  const filteredVouchers = useMemo(() => {
    if (!normalizedQuery) return recentVouchers;
    return recentVouchers.filter((v) => {
      const hay = [
        v.v_no,
        v.v_type,
        v.v_date,
        v.particulars,
        v.party_ledger_name,
        v.ledger_name,
        v.ledgers,
        v.item_names,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [recentVouchers, normalizedQuery]);

  const totalNavigable = filteredModules.length + filteredVouchers.length;

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [normalizedQuery]);

  useEffect(() => {
    if (selectedIndex >= totalNavigable && totalNavigable > 0) {
      setSelectedIndex(0);
    }
  }, [totalNavigable, selectedIndex]);

  useEffect(() => {
    if (!hasNavigated) return;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (selectedIndex < filteredModules.length) {
      const el = isMobile
        ? mobileModuleRefs.current[selectedIndex]
        : desktopModuleRefs.current[selectedIndex];
      el?.scrollIntoView({ block: 'nearest' });
    } else {
      const vIdx = selectedIndex - filteredModules.length;
      const el = isMobile
        ? mobileVoucherRefs.current[vIdx]
        : desktopVoucherRefs.current[vIdx];
      el?.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex, hasNavigated, filteredModules.length]);

  const openVoucher = (v: any) => {
    onNavigate(v?.id ? `/vouchers/edit/${v.id}` : '/reports/daybook');
  };

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && totalNavigable > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [hasNavigated, totalNavigable]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[role="dialog"], [data-enterprise-modal="true"], [data-segmented-date="true"]')
      ) {
        return;
      }

      const tag = target?.tagName?.toUpperCase() || '';
      const inputType = (target as HTMLInputElement | null)?.type?.toLowerCase() || '';
      const isDateInput =
        tag === 'INPUT' &&
        (inputType === 'date' || target?.getAttribute('data-segmented-date') === 'true');
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (e.key === '/' && !isEditable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setHasNavigated(false);
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === 'Escape') {
        if (searchQuery) {
          e.preventDefault();
          setSearchQuery('');
          setSelectedIndex(0);
          setHasNavigated(false);
          searchInputRef.current?.focus();
        } else if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.blur();
          setHasNavigated(false);
          setSelectedIndex(0);
        } else if (hasNavigated) {
          setHasNavigated(false);
          setSelectedIndex(0);
        }
        return;
      }

      if (totalNavigable === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA' && !isDateInput) {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < totalNavigable ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA' && !isDateInput) {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : totalNavigable - 1));
        return;
      }

      if (
        e.key === 'Enter' &&
        tag !== 'BUTTON' &&
        tag !== 'A' &&
        tag !== 'SELECT' &&
        tag !== 'TEXTAREA' &&
        !isDateInput
      ) {
        if (tag === 'INPUT' && !hasNavigated) return;
        if (selectedIndex < filteredModules.length) {
          const mod = filteredModules[selectedIndex];
          if (mod) {
            e.preventDefault();
            onNavigate(mod.url);
          }
        } else {
          const vIdx = selectedIndex - filteredModules.length;
          const voucher = filteredVouchers[vIdx];
          if (voucher) {
            e.preventDefault();
            openVoucher(voucher);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    filteredModules,
    filteredVouchers,
    hasNavigated,
    searchQuery,
    selectedIndex,
    totalNavigable,
    onNavigate,
  ]);

  const visibleQuickActions = useMemo(() => {
    const items: { id: string; label: string; path: string; icon: any }[] = [];
    if (dashboardQuickActions.includes('voucher')) {
      items.push({ id: 'voucher', label: t('dash.voucher'), path: '/vouchers/new', icon: Plus });
    }
    if (dashboardQuickActions.includes('item')) {
      items.push({ id: 'item', label: t('dash.item'), path: '/inventory/items/new', icon: Plus });
    }
    if (dashboardQuickActions.includes('ledger')) {
      items.push({ id: 'ledger', label: t('dash.ledger'), path: '/accounts/ledgers/new', icon: Plus });
    }
    if (dashboardQuickActions.includes('godown')) {
      items.push({ id: 'godown', label: t('dash.godown'), path: '/inventory/godowns', icon: Plus });
    }
    if (isAdmin && dashboardQuickActions.includes('users')) {
      items.push({ id: 'users', label: t('dash.users'), path: '/users', icon: Users });
    }
    return items;
  }, [dashboardQuickActions, isAdmin, t]);

  const cashVal = cashBankData.find((d) => d.name === 'Cash in Hand')?.value || 0;
  const bankVal = cashBankData.find((d) => d.name === 'Bank Accounts')?.value || 0;
  const localizedCashBankData = useMemo(
    () => [
      { name: t('dashWb.cashInHand'), value: cashVal, color: '#10b981' },
      { name: t('dashWb.bankAccounts'), value: bankVal, color: '#3b82f6' },
    ],
    [bankVal, cashVal, t]
  );

  const tooltipContentStyle = {
    backgroundColor: isDarkTheme ? 'hsl(var(--card))' : 'var(--card, #ffffff)',
    border: '1px solid hsl(var(--border))',
    borderRadius: '8px',
    fontSize: '11px',
    fontFamily: 'monospace',
    color: 'hsl(var(--foreground))',
  };

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="h-full bg-background text-foreground flex flex-col overflow-hidden"
    >
      {/* Compact Sticky/Fixed Header */}
      <div
        ref={toolbarRef}
        className="shrink-0 z-20 bg-card/95 backdrop-blur-md border-b border-border px-3 py-2.5 sm:px-5 sm:py-3"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
          <div className="min-w-0 shrink-0">
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground flex-wrap">
              <span>{t('dashWb.breadcrumb')}</span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-foreground/80 truncate max-w-[200px]">
                {companyName || t('dashWb.title')}
              </span>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded border border-border bg-muted/60 text-[10px] font-mono font-semibold text-foreground tabular-nums">
                {t('dashWb.fy')} {formatFY(periodStart, periodEnd)}
              </span>
              <span
                className={cn(
                  'inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono',
                  isStale
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                )}
                title={lastUpdated ? formatTimestamp(lastUpdated) : undefined}
              >
                <Activity className="w-2.5 h-2.5" />
                <span>{isStale ? t('dashWb.stale') : t('dashWb.cached')}</span>
                {lastUpdated > 0 && (
                  <span className="hidden sm:inline tabular-nums">
                    · {formatTimestamp(lastUpdated)}
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <h1 className="text-sm sm:text-base font-bold text-foreground truncate">
                {t('dashWb.title')}
              </h1>
              <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                · {t('dashWb.modulesCount', { count: filteredModules.length })}
              </span>
            </div>
          </div>

          {/* Inline Period + Search + Refresh Controls */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 xl:max-w-3xl xl:justify-end min-w-0">
            <div className="flex items-center gap-1.5 bg-background border border-border rounded-lg px-2 h-9 shrink-0">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hidden sm:inline">
                {t('dash.period')}:
              </span>
              <DateInput
                value={periodStart || ''}
                onChange={onPeriodStartChange}
                ariaLabel={t('dash.from')}
                compact
                onKeyDown={(e) => handleToolbarEnter(e)}
                className="w-[112px] shrink-0"
                inputClassName="bg-transparent border-0 px-1 py-0.5 text-[11px] font-mono text-foreground h-6 rounded focus:ring-0"
              />
              <span className="text-muted-foreground text-xs">–</span>
              <DateInput
                value={periodEnd || ''}
                onChange={onPeriodEndChange}
                ariaLabel={t('dash.to')}
                compact
                onKeyDown={(e) => handleToolbarEnter(e)}
                className="w-[112px] shrink-0"
                inputClassName="bg-transparent border-0 px-1 py-0.5 text-[11px] font-mono text-foreground h-6 rounded focus:ring-0"
              />
            </div>

            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setHasNavigated(false);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('dashWb.searchPlaceholder')}
                className="w-full h-9 bg-background border border-border rounded-lg pl-8 pr-10 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {searchQuery ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    title={t('dashWb.clearSearch')}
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

            <button
              type="button"
              onClick={onRefresh}
              className="h-9 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
              <span className="hidden sm:inline">{t('common.refresh')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Data Area */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-4">
        {/* Experience Hub Demo Notice */}
        {isDemoMode && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium">
              <Activity className="w-4 h-4 shrink-0" />
              <span>{t('dashWb.demoActive')}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem('erp_is_demo_mode');
                localStorage.removeItem('erp_demo_visitor');
                localStorage.removeItem('erp_demo_db');
                localStorage.removeItem('erp_demo_db_initialized');
                window.location.href = '/';
              }}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-[10px] font-semibold uppercase tracking-wider shrink-0 cursor-pointer"
            >
              {t('dashWb.exitHub')}
            </button>
          </div>
        )}

        {/* Subscription Status Notice (only when access disabled) */}
        {company && company.isAccessEnabled === false && (
          <div
            className={cn(
              'rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3',
              company.subscriptionStatus === 'trial'
                ? 'border-amber-500/30 bg-amber-500/10'
                : company.subscriptionStatus === 'active'
                  ? 'border-emerald-500/30 bg-emerald-500/10'
                  : 'border-rose-500/30 bg-rose-500/10'
            )}
          >
            <div className="flex items-center gap-3">
              <div
                className={cn(
                  'p-2 rounded-lg shrink-0',
                  company.subscriptionStatus === 'trial'
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    : company.subscriptionStatus === 'active'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                )}
              >
                {company.subscriptionStatus === 'trial' ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : company.subscriptionStatus === 'active' ? (
                  <ShieldCheck className="w-4 h-4" />
                ) : (
                  <Activity className="w-4 h-4" />
                )}
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-tight text-foreground">
                  {company.subscriptionStatus === 'trial'
                    ? t('dash.trialPeriod')
                    : company.subscriptionStatus === 'active'
                      ? t('dash.subscriptionActive')
                      : t('dash.subscriptionInactive')}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {t('dash.plan')}: {company.planType} •{' '}
                  {company.expiryDate
                    ? differenceInDays(ensureDate(company.expiryDate), new Date())
                    : 'N/A'}{' '}
                  {t('dash.daysRemaining')}
                  {company.expiryDate ? ` (${safeFormat(company.expiryDate, 'dd MMM yyyy')})` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (company.subscriptionStatus === 'inactive') {
                  onShowNotification(
                    'Your subscription has expired. Please contact support at sapientman46@gmail.com to renew your plan.',
                    'error'
                  );
                } else {
                  window.location.href =
                    'mailto:sapientman46@gmail.com?subject=Subscription Renewal Request for ' +
                    company.name;
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-foreground text-background text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>{t('dash.renewPlan')}</span>
            </button>
          </div>
        )}

        {/* Dynamic System Guide Assistant Alerts */}
        {((showDashboardLowStockAlert !== false && lowStockCount > 0) ||
          (showDashboardDueAlert !== false && dueSummary.customerCount > 0)) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {showDashboardLowStockAlert !== false && lowStockCount > 0 && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-1.5 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 truncate">
                      {t('dashWb.lowStockTitle')}
                    </p>
                    <p className="text-[11px] text-rose-700/80 dark:text-rose-300/80 truncate tabular-nums">
                      {t('dashWb.lowStockDesc', { count: lowStockCount })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/inventory?filter=lowStock')}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <span>{t('dashWb.reviewStock')}</span>
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            )}

            {showDashboardDueAlert !== false && dueSummary.customerCount > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-1.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
                    <AlertCircle className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 truncate">
                      {t('dashWb.dueTitle')}
                    </p>
                    <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80 truncate tabular-nums">
                      {t('dashWb.dueDesc', {
                        count: dueSummary.customerCount,
                        amount: formatNumber(dueSummary.totalDue),
                      })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/reports/due-payments')}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <span>{t('dashWb.sendReminders')}</span>
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Compact KPI Strip */}
        <div
          className={cn(
            'grid gap-2.5',
            selectedCards.length === 5
              ? 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-5'
              : 'grid-cols-2 lg:grid-cols-4'
          )}
        >
          {selectedCards.map((card) => {
            const Icon = card.icon;
            const rawVal = stats[card.key] ?? 0;
            const formatted =
              card.key === 'activeLedgers' ? String(rawVal) : `৳ ${formatNumber(Number(rawVal))}`;
            return (
              <div
                key={card.key}
                className="bg-card border border-border rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground truncate">
                    {card.title}
                  </p>
                  <p className="text-base sm:text-lg font-mono font-semibold tabular-nums text-foreground mt-0.5 truncate">
                    {formatted}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-muted/70 text-muted-foreground shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
              </div>
            );
          })}
        </div>

        {/* Quick Actions Toolbar */}
        {showQuickActions && visibleQuickActions.length > 0 && (
          <div className="bg-card border border-border rounded-xl px-3.5 py-2 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
              {t('dash.quickActions')}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleQuickActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => onNavigate(act.path)}
                    className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium text-foreground inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Icon className="w-3.5 h-3.5 text-primary" />
                    <span>{act.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Dynamic Analytics Panels (ONLY mounted when toggled ON in System Guide Assistant) */}
        {(showDashboardCashBank || showDashboardTopExpenses) && (
          <div
            className={cn(
              'grid gap-4',
              showDashboardCashBank && showDashboardTopExpenses
                ? 'grid-cols-1 lg:grid-cols-2'
                : 'grid-cols-1'
            )}
          >
            {showDashboardCashBank && (
              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between border-b border-border/70 pb-2.5 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                      <Landmark className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground truncate">
                        {t('dashWb.cashVsBank')}
                      </h3>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {t('dashWb.liquiditySub')}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-border bg-muted/60 text-muted-foreground shrink-0">
                    {t('dashWb.liquidityBadge')}
                  </span>
                </div>

                <div className="h-[190px] w-full flex items-center justify-center select-none">
                  {cashBankData.length > 0 && cashBankData.some((d) => d.value > 0) ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={localizedCashBankData}
                          cx="50%"
                          cy="50%"
                          innerRadius={50}
                          outerRadius={76}
                          paddingAngle={4}
                          dataKey="value"
                        >
                          {localizedCashBankData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={tooltipContentStyle}
                          formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Balance']}
                        />
                        <Legend
                          verticalAlign="bottom"
                          iconType="circle"
                          formatter={(val: string) => (
                            <span className="text-[11px] font-mono text-muted-foreground">
                              {val}
                            </span>
                          )}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="text-center text-muted-foreground p-4">
                      <Wallet className="w-7 h-7 mx-auto mb-1 opacity-40" />
                      <p className="text-xs">{t('dashWb.noCashBank')}</p>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-border/70 mt-2">
                  <div className="p-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5">
                    <span className="text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                      {t('dashWb.cashInHand')}
                    </span>
                    <span className="text-sm font-mono font-bold tabular-nums text-foreground mt-0.5 block">
                      ৳ {formatNumber(cashVal)}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg border border-blue-500/20 bg-blue-500/5">
                    <span className="text-[10px] font-semibold uppercase text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />
                      {t('dashWb.bankAccounts')}
                    </span>
                    <span className="text-sm font-mono font-bold tabular-nums text-foreground mt-0.5 block">
                      ৳ {formatNumber(bankVal)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {showDashboardTopExpenses && (
              <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between border-b border-border/70 pb-2.5 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 shrink-0">
                      <PieChartIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground truncate">
                        {t('dashWb.topExpenses')}
                      </h3>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {t('dashWb.topExpensesSub')}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 font-semibold shrink-0">
                    {t('dashWb.topExpensesBadge')}
                  </span>
                </div>

                <div className="h-[190px] w-full flex items-center justify-center select-none">
                  {topExpensesData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={topExpensesData}
                        layout="vertical"
                        margin={{ top: 5, right: 24, left: 6, bottom: 5 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          horizontal={false}
                          stroke="hsl(var(--border))"
                          opacity={0.5}
                        />
                        <XAxis
                          type="number"
                          tickFormatter={(val) => `৳${formatNumber(val)}`}
                          fontSize={9}
                          stroke="hsl(var(--muted-foreground))"
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          dataKey="name"
                          type="category"
                          width={110}
                          fontSize={10}
                          stroke="hsl(var(--muted-foreground))"
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(val: string) =>
                            val.length > 14 ? `${val.slice(0, 14)}...` : val
                          }
                        />
                        <Tooltip
                          contentStyle={tooltipContentStyle}
                          formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Expense']}
                        />
                        <Bar dataKey="amount" fill="#f43f5e" radius={[0, 4, 4, 0]} barSize={15}>
                          {topExpensesData.map((_, index) => {
                            const colors = ['#e11d48', '#f43f5e', '#fb7185', '#fda4af', '#fecdd3'];
                            return <Cell key={`bar-${index}`} fill={colors[index % colors.length]} />;
                          })}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="text-center text-muted-foreground p-4">
                      <CreditCard className="w-7 h-7 mx-auto mb-1 opacity-40" />
                      <p className="text-xs">{t('dashWb.noExpenses')}</p>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs font-mono pt-3 border-t border-border/70 mt-2 text-muted-foreground">
                  <span>{t('dashWb.topExpensesTotal')}</span>
                  <span className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                    ৳ {formatNumber(topExpensesData.reduce((acc, curr) => acc + curr.amount, 0))}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Two-Column Workbench Body: Launchpad Modules + Recent Vouchers */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left: Launchpad Modules Table / Cards */}
          <div className="xl:col-span-7 bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-2 bg-muted/30">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('dashWb.modulesTitle')}
                </h2>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  ({filteredModules.length})
                </span>
              </div>
            </div>

            {filteredModules.length > 0 ? (
              <>
                {/* Desktop Compact Table */}
                <div className="hidden md:block overflow-x-auto max-h-[440px]">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-muted/60 border-b border-border sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-10 align-middle">
                          #
                        </th>
                        <th className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground align-middle">
                          {t('dashWb.col.module')}
                        </th>
                        <th className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-28 align-middle">
                          {t('dashWb.col.category')}
                        </th>
                        <th className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground align-middle">
                          {t('dashWb.col.description')}
                        </th>
                        <th className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-24 align-middle">
                          {t('dashWb.col.action')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {filteredModules.map((mod, idx) => {
                        const Icon = mod.icon;
                        const isSelected = selectedIndex === idx;
                        return (
                          <tr
                            key={mod.id}
                            ref={(el) => {
                              desktopModuleRefs.current[idx] = el;
                            }}
                            onClick={() => {
                              setSelectedIndex(idx);
                              onNavigate(mod.url);
                            }}
                            className={cn(
                              'cursor-pointer transition-colors group',
                              isSelected ? 'bg-primary/10' : 'hover:bg-muted/50'
                            )}
                          >
                            <td className="px-3 py-2 text-xs font-mono text-muted-foreground text-center tabular-nums align-middle">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2 align-middle">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className={cn('p-1.5 rounded-md shrink-0', mod.accentClass)}>
                                  <Icon className="w-3.5 h-3.5" />
                                </div>
                                <span className="text-xs font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                                  {mod.title}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2 align-middle">
                              <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap">
                                {mod.badge}
                              </span>
                            </td>
                            <td className="px-3 py-2 align-middle">
                              <span className="text-xs text-muted-foreground line-clamp-1">
                                {mod.desc}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right align-middle">
                              <span className="inline-flex items-center justify-end gap-1 text-xs font-semibold text-primary whitespace-nowrap">
                                {t('dashWb.open')}
                                <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-border/70">
                  {filteredModules.map((mod, idx) => {
                    const Icon = mod.icon;
                    const isSelected = selectedIndex === idx;
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        ref={(el) => {
                          mobileModuleRefs.current[idx] = el;
                        }}
                        onClick={() => {
                          setSelectedIndex(idx);
                          onNavigate(mod.url);
                        }}
                        className={cn(
                          'w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer',
                          isSelected ? 'bg-primary/10' : 'hover:bg-muted/40'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className={cn('p-2 rounded-lg shrink-0', mod.accentClass)}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-foreground truncate">
                                {mod.title}
                              </span>
                              <span className="text-[10px] text-muted-foreground shrink-0">
                                {mod.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                              {mod.desc}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="px-4 py-8 text-center">
                <p className="text-xs text-muted-foreground">
                  {t('dashWb.noModulesMatch', { query: searchQuery })}
                </p>
              </div>
            )}
          </div>

          {/* Right: Recent Vouchers Table / Cards */}
          <div className="xl:col-span-5 bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-2 bg-muted/30">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('dashWb.recentTitle')}
                </h2>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  ({filteredVouchers.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/reports/daybook')}
                className="text-[11px] font-semibold text-primary hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <span>{t('dashWb.fullDaybook')}</span>
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>

            {filteredVouchers.length > 0 ? (
              <>
                {/* Desktop Compact Table */}
                <div className="hidden md:block overflow-x-auto max-h-[440px]">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-muted/60 border-b border-border sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground align-middle">
                          {t('common.date')}
                        </th>
                        <th className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground align-middle">
                          {t('common.particulars')}
                        </th>
                        <th className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground align-middle">
                          {t('common.type')}
                        </th>
                        <th className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right align-middle">
                          {t('common.amount')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {filteredVouchers.map((v, idx) => {
                        const globalIdx = filteredModules.length + idx;
                        const isSelected = selectedIndex === globalIdx;
                        const label =
                          v.party_ledger_name ||
                          v.ledger_name ||
                          v.ledgers ||
                          (['Sales', 'Purchase'].includes(v.particulars) ? '' : v.particulars) ||
                          v.v_type;
                        return (
                          <tr
                            key={v.id || idx}
                            ref={(el) => {
                              desktopVoucherRefs.current[idx] = el;
                            }}
                            onClick={() => {
                              setSelectedIndex(globalIdx);
                              openVoucher(v);
                            }}
                            className={cn(
                              'cursor-pointer transition-colors',
                              isSelected ? 'bg-primary/10' : 'hover:bg-muted/50'
                            )}
                          >
                            <td className="px-3 py-2 text-[11px] font-mono text-muted-foreground whitespace-nowrap tabular-nums align-middle">
                              {formatDate(v.v_date)}
                            </td>
                            <td className="px-3 py-2 align-middle max-w-[170px]">
                              <div className="flex flex-col justify-center min-w-0">
                                <span className="text-xs font-semibold text-foreground truncate">
                                  {label}
                                </span>
                                <span className="text-[10px] font-mono text-muted-foreground truncate">
                                  {v.v_no || '—'}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2 align-middle">
                              <span
                                className={cn(
                                  'text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap',
                                  v.v_type === 'Sales'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : v.v_type === 'Payment'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-blue-600 dark:text-blue-400'
                                )}
                              >
                                {v.v_type}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-xs font-semibold text-foreground whitespace-nowrap tabular-nums align-middle">
                              ৳ {formatNumber(v.total_amount)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-border/70">
                  {filteredVouchers.map((v, idx) => {
                    const globalIdx = filteredModules.length + idx;
                    const isSelected = selectedIndex === globalIdx;
                    const label =
                      v.party_ledger_name ||
                      v.ledger_name ||
                      v.ledgers ||
                      (['Sales', 'Purchase'].includes(v.particulars) ? '' : v.particulars) ||
                      v.v_type;
                    return (
                      <button
                        key={v.id || idx}
                        type="button"
                        ref={(el) => {
                          mobileVoucherRefs.current[idx] = el;
                        }}
                        onClick={() => {
                          setSelectedIndex(globalIdx);
                          openVoucher(v);
                        }}
                        className={cn(
                          'w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer',
                          isSelected ? 'bg-primary/10' : 'hover:bg-muted/40'
                        )}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">{label}</p>
                          <p className="text-[10px] font-mono text-muted-foreground truncate mt-0.5">
                            {v.v_no || '—'} · {formatDate(v.v_date)} · {v.v_type}
                          </p>
                        </div>
                        <span className="text-xs font-mono font-semibold text-foreground tabular-nums shrink-0">
                          ৳ {formatNumber(v.total_amount)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="px-4 py-8 text-center">
                <p className="text-xs text-muted-foreground">
                  {searchQuery
                    ? t('dashWb.noRecentMatch', { query: searchQuery })
                    : t('dashWb.emptyVouchers')}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Keyboard Footer Hints */}
      <div className="shrink-0 border-t border-border bg-card/90 px-3 sm:px-5 py-1.5 hidden sm:flex items-center justify-between text-[11px] text-muted-foreground">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] text-foreground">
              /
            </kbd>
            {t('dashWb.hint.search')}
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] text-foreground">
              ↑↓
            </kbd>
            {t('dashWb.hint.navigate')}
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] text-foreground">
              Enter
            </kbd>
            {t('dashWb.hint.open')}
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] text-foreground">
              Esc
            </kbd>
            {t('dashWb.hint.clear')}
          </span>
        </div>
        <span className="font-mono text-[10px] tabular-nums">
          {t('dashWb.fy')} {formatFY(periodStart, periodEnd)}
        </span>
      </div>
    </div>
  );
};
