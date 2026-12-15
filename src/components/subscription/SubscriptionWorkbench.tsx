import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  FileSpreadsheet,
  HelpCircle,
  History,
  Lock,
  Mail,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { SubscriptionOrder, SubscriptionPlan, SubscriptionHistoryEntry } from '../../types';
import { FeatureCategory } from '../../constants/features';
import { cn, formatNumber, formatOptionalDate } from '../../lib/utils';
import { SubscriptionUiConfig } from './SubscriptionConfigModal';

export interface UsageRowMetric {
  key: string;
  label: string;
  currentVal: number;
  limitVal: number;
  percentage: number;
  isNearLimit: boolean;
  isOverLimit: boolean;
}

interface SubscriptionWorkbenchProps {
  company: any;
  activePlan?: SubscriptionPlan;
  appFeatures: FeatureCategory[];
  orders: SubscriptionOrder[];
  filteredOrders: SubscriptionOrder[];
  historyEntries: SubscriptionHistoryEntry[];
  filteredHistoryEntries: SubscriptionHistoryEntry[];
  canViewBillingHistory: boolean;
  companyCreatedText: string;
  accountCreatedText: string;
  subscriptionPeriodText: string;
  remainingDaysText: string;
  daysRemaining: number | null;
  usageMetrics: UsageRowMetric[];
  loading: boolean;
  isAdmin: boolean;
  canCancelOrder: (order: SubscriptionOrder) => boolean;
  activeTab: 'overview' | 'orders';
  onTabChange: (tab: 'overview' | 'orders') => void;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  baseCurrencySymbol: string;
  formatSafeDate: (date: any) => string;
  uiConfig: SubscriptionUiConfig;
  isModalOpen: boolean;
  onOpenConfig: () => void;
  onOpenUpgrade: () => void;
  onOpenSupport: () => void;
  onOpenDocs: () => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onRequestCancelOrder: (order: SubscriptionOrder) => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const SubscriptionWorkbench: React.FC<SubscriptionWorkbenchProps> = ({
  company,
  activePlan,
  appFeatures,
  orders,
  filteredOrders,
  historyEntries,
  filteredHistoryEntries,
  canViewBillingHistory,
  companyCreatedText,
  accountCreatedText,
  subscriptionPeriodText,
  remainingDaysText,
  daysRemaining,
  usageMetrics,
  loading,
  isAdmin,
  canCancelOrder,
  activeTab,
  onTabChange,
  searchTerm,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  baseCurrencySymbol,
  formatSafeDate,
  uiConfig,
  isModalOpen,
  onOpenConfig,
  onOpenUpgrade,
  onOpenSupport,
  onOpenDocs,
  onRefresh,
  onResetFilters,
  onRequestCancelOrder,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onEmailReport,
}) => {
  const { t } = useLanguage();
  const [openMenu, setOpenMenu] = useState<'export' | 'actions' | null>(null);
  const [scrollbarGutter, setScrollbarGutter] = useState(0);

  const menuContainerRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const footerScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncGutter = () => {
      const el = tableScrollRef.current;
      if (!el) return;
      setScrollbarGutter(Math.max(0, el.offsetWidth - el.clientWidth));
    };
    syncGutter();
    window.addEventListener('resize', syncGutter);
    return () => window.removeEventListener('resize', syncGutter);
  }, [filteredOrders.length, loading, activeTab, uiConfig]);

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
      if (e.key === 'F12') {
        e.preventDefault();
        setOpenMenu(null);
        onOpenConfig();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, onOpenConfig]);

  const orderStats = useMemo(() => {
    const pendingCount = canViewBillingHistory ? orders.filter((o) => o.status === 'pending').length : 0;
    const approvedSpend = canViewBillingHistory
      ? orders.filter((o) => o.status === 'approved').reduce((sum, o) => sum + (Number(o.amount) || 0), 0)
      : 0;
    const filteredTotalAmount = canViewBillingHistory
      ? filteredHistoryEntries.reduce((sum, h) => sum + (Number(h.amountPaid) || 0), 0)
      : 0;
    return { pendingCount, approvedSpend, filteredTotalAmount };
  }, [orders, filteredHistoryEntries, canViewBillingHistory]);

  const currency = baseCurrencySymbol || '৳';
  const rowPad = uiConfig.compactRows ? 'py-2' : 'py-3';

  const statusBadgeText = (status?: string) => {
    if (status === 'approved') return t('subWb.statusApproved');
    if (status === 'pending') return t('subWb.statusPending');
    if (status === 'trial') return t('subscription.trial');
    if (status === 'active') return t('subscription.active');
    return t('subWb.statusRejected');
  };

  const actionLabel = (actionType: string) => {
    switch (actionType) {
      case 'purchased':
        return t('subscription.actionPurchased');
      case 'renewed':
        return t('subscription.actionRenewed');
      case 'upgraded':
        return t('subscription.actionUpgraded');
      case 'trial':
        return t('subscription.actionTrial');
      case 'active':
        return t('subscription.actionActive');
      case 'pending':
        return t('subscription.actionPending');
      case 'rejected':
        return t('subscription.actionRejected');
      case 'cancelled':
        return t('subscription.actionCancelled');
      default:
        return actionType;
    }
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] bg-background text-foreground overflow-hidden">
      {/* Fixed Workbench Toolbar */}
      <div className="shrink-0 bg-card border-b border-border px-4 sm:px-6 py-3 z-20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-foreground truncate">
                {t('subWb.title')}
              </h1>
              <p className="text-[11px] text-muted-foreground truncate hidden sm:block">
                {t('subWb.subtitle')}
              </p>
            </div>

            <div className="flex items-center bg-muted/60 p-0.5 rounded-lg border border-border/70 ml-1">
              <button
                type="button"
                onClick={() => onTabChange('overview')}
                className={cn(
                  'px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer',
                  activeTab === 'overview'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('subWb.tabOverview')}
              </button>
              <button
                type="button"
                onClick={() => onTabChange('orders')}
                className={cn(
                  'px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer',
                  activeTab === 'orders'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('subscription.historyTitle')}
              </button>
            </div>
          </div>

          <div ref={menuContainerRef} className="flex flex-wrap items-center gap-2">
            {activeTab === 'orders' && (
              <>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={t('subWb.searchOrders')}
                    className="pl-8 pr-7 py-1.5 bg-background border border-border rounded-lg text-xs text-foreground placeholder:text-muted-foreground w-44 sm:w-56 focus:outline-none focus:border-primary"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => onSearchChange('')}
                      aria-label={t('common.clear')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => onStatusFilterChange(e.target.value)}
                  aria-label={t('subscription.status')}
                  className="px-2.5 py-1.5 bg-background border border-border rounded-lg text-xs font-medium text-foreground focus:outline-none focus:border-primary"
                >
                  <option value="all">{t('subWb.statusFilterAll')}</option>
                  <option value="pending">{t('subWb.statusPending')}</option>
                  <option value="approved">{t('subWb.statusApproved')}</option>
                  <option value="rejected">{t('subWb.statusRejected')}</option>
                </select>
              </>
            )}

            {/* Export Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'export' ? null : 'export'))}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-muted-foreground" />
                <span>{t('usersWb.export')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>
              {openMenu === 'export' && (
                <div className="absolute right-0 mt-1.5 w-48 bg-popover border border-border rounded-xl shadow-xl py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onPrint();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('usersWb.printLedger')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onDownloadPDF();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-rose-500" />
                    <span>{t('usersWb.printPdf')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onDownloadExcel();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{t('usersWb.exportExcel')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onEmailReport();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5 text-primary" />
                    <span>{t('usersWb.emailReport')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Actions Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'actions' ? null : 'actions'))}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{t('usersWb.actionsBtn')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>
              {openMenu === 'actions' && (
                <div className="absolute right-0 mt-1.5 w-48 bg-popover border border-border rounded-xl shadow-xl py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRefresh();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('common.refresh')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onResetFilters();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('usersWb.resetFilters')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenSupport();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-primary" />
                    <span>{t('subscription.contactSupport')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenDocs();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('subscription.viewDocumentation')}</span>
                  </button>
                </div>
              )}
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                <span>{t('subscription.upgradePlan')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenConfig}
              className={cn(
                'px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                uiConfig.enableStripeView
                  ? 'border-emerald-600/40 bg-emerald-600/10 text-emerald-600 dark:text-emerald-400'
                  : 'border-border bg-background hover:bg-muted text-foreground'
              )}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('settingsWb.configure')}</span>
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        {uiConfig.showSummaryStrip && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-3 pt-3 border-t border-border/70">
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted-foreground shrink-0">
                {t('subscription.currentPlan')}
              </span>
              <span className="text-xs font-bold text-primary truncate">
                {activePlan?.name || t('subscription.freePlan')}
              </span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted-foreground shrink-0">
                {t('subscription.subscriptionPeriod')}
              </span>
              <span className="text-xs font-bold text-foreground truncate tabular-nums">
                {subscriptionPeriodText}
              </span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted-foreground shrink-0">
                {t('subscription.remainingDays')}
              </span>
              <span
                className={cn(
                  'text-xs font-bold tabular-nums truncate',
                  daysRemaining !== null && daysRemaining < 0
                    ? 'text-rose-500'
                    : daysRemaining !== null && daysRemaining <= 7
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                )}
              >
                {remainingDaysText}
              </span>
            </div>
            {canViewBillingHistory ? (
              <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-muted-foreground shrink-0">
                  {t('subWb.approvedSpend')}
                </span>
                <span className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {currency} {formatNumber(orderStats.approvedSpend)}
                </span>
              </div>
            ) : (
              <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-muted-foreground shrink-0">
                  {t('subscription.companyCreated')}
                </span>
                <span className="text-xs font-bold tabular-nums text-foreground truncate">
                  {companyCreatedText}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Content */}
      {activeTab === 'overview' ? (
        <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-6 space-y-5">
          {/* Entitlement Header Card */}
          <div className="bg-card border border-border rounded-xl p-5 grid grid-cols-1 lg:grid-cols-3 gap-5 shadow-xs">
            <div className="lg:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-lg font-bold text-foreground flex items-center gap-2">
                    <span>{activePlan?.name || t('subscription.freePlan')}</span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider',
                        company?.subscriptionStatus === 'active'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : company?.subscriptionStatus === 'trial'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {company?.subscriptionStatus === 'active'
                        ? t('subscription.active')
                        : company?.subscriptionStatus === 'trial'
                          ? t('subscription.trial')
                          : t('subscription.inactive')}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {activePlan?.description || t('subscription.freePlanDesc')}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xl font-bold tabular-nums text-foreground">
                    {currency}{' '}
                    {formatNumber(
                      company?.planType === 'yearly'
                        ? activePlan?.priceYearly || 0
                        : activePlan?.priceMonthly || 0
                    )}
                    <span className="text-xs text-muted-foreground font-normal ml-1">
                      /{company?.planType === 'yearly' ? t('subscription.perYearShort') : t('subscription.perMonthShort')}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground flex items-center justify-end gap-1 mt-0.5 tabular-nums">
                    <Calendar className="w-3 h-3 text-primary" />
                    <span>{subscriptionPeriodText}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-border/70">
                <div className="p-2.5 rounded-lg bg-muted/35 border border-border/60">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t('subscription.subscriptionPeriod')}
                  </div>
                  <div className="text-xs font-semibold text-foreground mt-0.5 tabular-nums">
                    {subscriptionPeriodText}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-muted/35 border border-border/60">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t('subscription.remainingDays')}
                  </div>
                  <div
                    className={cn(
                      'text-xs font-bold mt-0.5 tabular-nums',
                      daysRemaining !== null && daysRemaining < 0
                        ? 'text-rose-500'
                        : daysRemaining !== null && daysRemaining <= 7
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    )}
                  >
                    {remainingDaysText}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-muted/35 border border-border/60">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t('subscription.companyCreated')}
                  </div>
                  <div className="text-xs font-semibold text-foreground mt-0.5 tabular-nums">
                    {companyCreatedText}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-muted/35 border border-border/60">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t('subscription.accountCreated')}
                  </div>
                  <div className="text-xs font-semibold text-foreground mt-0.5 tabular-nums">
                    {accountCreatedText}
                  </div>
                </div>
              </div>

              <div className="border-t border-border/70 pt-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  {t('subscription.featuresIncluded')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {appFeatures.flatMap((cat) =>
                    cat.features
                      .filter((f) => activePlan?.features?.includes(f.id))
                      .map((f) => (
                        <span
                          key={f.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-muted/60 border border-border/60 text-[11px] font-medium text-foreground"
                        >
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          <span>{f.label}</span>
                        </span>
                      ))
                  )}
                </div>
              </div>
            </div>

            {/* Support & Payment Quick Card */}
            <div className="bg-muted/30 border border-border/70 rounded-xl p-4 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-primary" />
                  <span>{t('subscription.paymentMethods')}</span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {t('subscription.paymentMethodsDesc')}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {['bKash', 'Nagad', 'Bank Transfer'].map((m) => (
                    <span
                      key={m}
                      className="px-2 py-0.5 rounded bg-background border border-border text-[10px] font-bold text-foreground"
                    >
                      {m}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-2 border-t border-border/60">
                <button
                  type="button"
                  onClick={onOpenSupport}
                  className="w-full py-2 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 cursor-pointer transition-colors"
                >
                  {t('subscription.contactSupport')}
                </button>
                <button
                  type="button"
                  onClick={onOpenDocs}
                  className="w-full py-2 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground cursor-pointer transition-colors"
                >
                  {t('subscription.viewDocumentation')}
                </button>
              </div>
            </div>
          </div>

          {/* Usage Quotas Matrix */}
          {uiConfig.showUsageMatrix && (
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('subscription.usageLimits')}
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-muted/95 text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                    <tr>
                      <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>
                        {t('subWb.colQuotaMetric')}
                      </th>
                      <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>
                        {t('subWb.colQuotaUsed')}
                      </th>
                      <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>
                        {t('subWb.colQuotaLimit')}
                      </th>
                      <th className="py-3 px-4 w-56" style={{ verticalAlign: 'middle' }}>
                        {t('subWb.colQuotaUtil')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {usageMetrics.map((m, idx) => (
                      <tr
                        key={m.key}
                        className={cn(
                          uiConfig.enableStripeView && idx % 2 === 1 ? 'bg-muted/30' : 'hover:bg-muted/30'
                        )}
                      >
                        <td className={cn(rowPad, 'px-4 font-semibold text-foreground')} style={{ verticalAlign: 'middle' }}>
                          {m.label}
                        </td>
                        <td className={cn(rowPad, 'px-4 text-right font-mono tabular-nums')} style={{ verticalAlign: 'middle' }}>
                          {m.currentVal.toLocaleString()}
                        </td>
                        <td className={cn(rowPad, 'px-4 text-right font-mono tabular-nums text-muted-foreground')} style={{ verticalAlign: 'middle' }}>
                          {m.limitVal === -1 ? t('subscription.unlimited') : m.limitVal.toLocaleString()}
                        </td>
                        <td className={cn(rowPad, 'px-4')} style={{ verticalAlign: 'middle' }}>
                          <div className="flex items-center gap-2.5">
                            <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                              <div
                                className={cn(
                                  'h-full rounded-full transition-all',
                                  m.limitVal === -1
                                    ? 'bg-primary'
                                    : m.isOverLimit
                                      ? 'bg-rose-500'
                                      : m.isNearLimit
                                        ? 'bg-amber-500'
                                        : 'bg-emerald-500'
                                )}
                                style={{ width: `${m.limitVal === -1 ? 100 : m.percentage}%` }}
                              />
                            </div>
                            <span
                              className={cn(
                                'text-[11px] font-bold tabular-nums w-14 text-right',
                                m.isOverLimit
                                  ? 'text-rose-500'
                                  : m.isNearLimit
                                    ? 'text-amber-500'
                                    : 'text-emerald-600 dark:text-emerald-400'
                              )}
                            >
                              {m.limitVal === -1 ? '∞' : `${Math.round(m.percentage)}%`}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Recent Subscription History Preview */}
          <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-primary" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('subscription.historyTitle')}
                </h2>
              </div>
              {canViewBillingHistory && (
                <button
                  type="button"
                  onClick={() => onTabChange('orders')}
                  className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                >
                  {t('subscription.viewFullHistory')}
                </button>
              )}
            </div>
            {!canViewBillingHistory ? (
              <div className="p-5 flex items-center gap-3 text-xs text-muted-foreground">
                <Lock className="w-4 h-4 text-muted-foreground shrink-0" />
                <div>
                  <div className="font-semibold text-foreground">{t('subscription.historyRestrictedTitle')}</div>
                  <div className="mt-0.5">{t('subscription.historyRestrictedDesc')}</div>
                </div>
              </div>
            ) : historyEntries.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground italic">
                {t('subscription.noHistory')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-muted/60 text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                    <tr>
                      <th className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>{t('subscription.colAction')}</th>
                      <th className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>{t('subscription.plan')}</th>
                      <th className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>{t('subscription.colPeriod')}</th>
                      <th className="py-2.5 px-4 text-right" style={{ verticalAlign: 'middle' }}>{t('subscription.amount')}</th>
                      <th className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>{t('subscription.status')}</th>
                      <th className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>{t('subscription.date')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {historyEntries.slice(0, 5).map((entry) => (
                      <tr key={entry.id} className="hover:bg-muted/25">
                        <td className="py-2.5 px-4 font-semibold text-foreground" style={{ verticalAlign: 'middle' }}>
                          {actionLabel(entry.actionType)}
                        </td>
                        <td className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>
                          <span className="font-semibold text-foreground">{entry.planName}</span>
                          <span className="text-[10px] text-muted-foreground ml-1 uppercase">({entry.planType})</span>
                        </td>
                        <td className="py-2.5 px-4 text-muted-foreground tabular-nums" style={{ verticalAlign: 'middle' }}>
                          {entry.periodFrom || entry.periodTo
                            ? `${formatOptionalDate(entry.periodFrom)} – ${formatOptionalDate(entry.periodTo)}`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold tabular-nums text-foreground" style={{ verticalAlign: 'middle' }}>
                          {entry.amountPaid !== null ? `${currency} ${formatNumber(entry.amountPaid)}` : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded text-[10px] font-bold uppercase',
                              entry.paymentStatus === 'approved' || entry.paymentStatus === 'active'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : entry.paymentStatus === 'pending' || entry.paymentStatus === 'trial'
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            )}
                          >
                            {statusBadgeText(entry.paymentStatus)}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-muted-foreground tabular-nums" style={{ verticalAlign: 'middle' }}>
                          {formatSafeDate(entry.eventDate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : !canViewBillingHistory ? (
        <div className="flex-1 min-h-0 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-card border border-border rounded-xl p-6 text-center space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center mx-auto text-muted-foreground">
              <Lock className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-foreground">{t('subscription.historyRestrictedTitle')}</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t('subscription.historyRestrictedDesc')}
            </p>
          </div>
        </div>
      ) : (
        <>
          <div
            ref={tableScrollRef}
            onScroll={(e) => {
              if (footerScrollRef.current) {
                footerScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
              }
            }}
            className="flex-1 min-h-0 overflow-auto bg-background"
          >
            <table className="w-full min-w-[920px] text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-3 px-3 text-center w-12" style={{ verticalAlign: 'middle' }}>
                    {t('subWb.colIndex')}
                  </th>
                  <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>
                    {t('subscription.colRef')}
                  </th>
                  <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>
                    {t('subscription.colAction')}
                  </th>
                  <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>
                    {t('subscription.plan')}
                  </th>
                  <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>
                    {t('subWb.colCycle')}
                  </th>
                  <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>
                    {t('subscription.colPeriod')}
                  </th>
                  <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>
                    {t('subscription.amount')}
                  </th>
                  <th className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                    {t('subscription.status')}
                  </th>
                  <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>
                    {t('subscription.date')}
                  </th>
                  <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>
                    {t('subscription.actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                      {t('subscription.loadingOrders')}
                    </td>
                  </tr>
                ) : filteredHistoryEntries.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                      {t('subscription.noHistory')}
                    </td>
                  </tr>
                ) : (
                  filteredHistoryEntries.map((entry, idx) => {
                    const matchingOrder = entry.source === 'order' ? orders.find((o) => o.id === entry.id) : undefined;
                    const periodStr =
                      entry.periodFrom || entry.periodTo
                        ? `${formatOptionalDate(entry.periodFrom)} – ${formatOptionalDate(entry.periodTo)}`
                        : '—';
                    return (
                      <tr
                        key={entry.id}
                        className={cn(
                          'transition-colors',
                          uiConfig.enableStripeView && idx % 2 === 1
                            ? 'bg-muted/35 hover:bg-muted/55'
                            : 'hover:bg-muted/35'
                        )}
                      >
                        <td className={cn(rowPad, 'px-3 text-center text-muted-foreground tabular-nums')} style={{ verticalAlign: 'middle' }}>
                          {idx + 1}
                        </td>
                        <td className={cn(rowPad, 'px-4 font-mono text-muted-foreground')} style={{ verticalAlign: 'middle' }}>
                          {entry.invoiceOrRefNo}
                        </td>
                        <td className={cn(rowPad, 'px-4')} style={{ verticalAlign: 'middle' }}>
                          <span className="px-2 py-0.5 rounded bg-muted text-[10px] font-bold uppercase tracking-wider text-foreground">
                            {actionLabel(entry.actionType)}
                          </span>
                        </td>
                        <td className={cn(rowPad, 'px-4 font-bold text-foreground')} style={{ verticalAlign: 'middle' }}>
                          {entry.planName}
                        </td>
                        <td className={cn(rowPad, 'px-4 uppercase text-muted-foreground')} style={{ verticalAlign: 'middle' }}>
                          {entry.planType === 'yearly'
                            ? t('subscription.yearly')
                            : entry.planType === 'free'
                              ? t('subscription.freePlan')
                              : t('subscription.monthly')}
                        </td>
                        <td className={cn(rowPad, 'px-4 text-muted-foreground tabular-nums')} style={{ verticalAlign: 'middle' }}>
                          {periodStr}
                        </td>
                        <td className={cn(rowPad, 'px-4 text-right font-bold tabular-nums text-foreground')} style={{ verticalAlign: 'middle' }}>
                          {entry.amountPaid !== null ? `${currency} ${formatNumber(entry.amountPaid)}` : '—'}
                        </td>
                        <td className={cn(rowPad, 'px-4 text-center')} style={{ verticalAlign: 'middle' }}>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider',
                              entry.paymentStatus === 'approved' || entry.paymentStatus === 'active'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : entry.paymentStatus === 'pending' || entry.paymentStatus === 'trial'
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            )}
                          >
                            {statusBadgeText(entry.paymentStatus)}
                          </span>
                        </td>
                        <td className={cn(rowPad, 'px-4 text-muted-foreground tabular-nums')} style={{ verticalAlign: 'middle' }}>
                          {formatSafeDate(entry.eventDate)}
                        </td>
                        <td className={cn(rowPad, 'px-4 text-right')} style={{ verticalAlign: 'middle' }}>
                          {matchingOrder && canCancelOrder(matchingOrder) ? (
                            <button
                              type="button"
                              onClick={() => onRequestCancelOrder(matchingOrder)}
                              title={t('subscription.cancelRequest')}
                              className="p-1.5 rounded-md border border-border bg-background hover:bg-rose-500/10 hover:border-rose-500/30 text-muted-foreground hover:text-rose-500 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Bottom-Pinned Summary Footer */}
          <div
            ref={footerScrollRef}
            onScroll={(e) => {
              if (tableScrollRef.current) {
                tableScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
              }
            }}
            style={{ paddingRight: scrollbarGutter }}
            className="shrink-0 border-t border-border bg-card overflow-x-auto no-scrollbar"
          >
            <table className="w-full min-w-[920px] text-left border-collapse text-xs font-semibold">
              <tbody>
                <tr className="bg-muted/40 text-foreground">
                  <td className="py-2.5 px-3 text-center w-12" style={{ verticalAlign: 'middle' }}>
                    —
                  </td>
                  <td className="py-2.5 px-4" colSpan={5} style={{ verticalAlign: 'middle' }}>
                    {t('subWb.footerTotalOrders', { count: filteredHistoryEntries.length })}
                  </td>
                  <td className="py-2.5 px-4 text-right tabular-nums" style={{ verticalAlign: 'middle' }}>
                    {currency} {formatNumber(orderStats.filteredTotalAmount)}
                  </td>
                  <td className="py-2.5 px-4 text-center text-amber-600 dark:text-amber-400" style={{ verticalAlign: 'middle' }}>
                    {orderStats.pendingCount} {t('subWb.statusPending')}
                  </td>
                  <td className="py-2.5 px-4 text-muted-foreground" colSpan={2} style={{ verticalAlign: 'middle' }}>
                    —
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
