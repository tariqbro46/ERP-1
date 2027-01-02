import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Shield,
  Check,
  AlertCircle,
  Calendar,
  CreditCard,
  ArrowUpCircle,
  History,
  Info,
  CheckCircle2,
  XCircle,
  Trash2,
  Zap,
  Star,
  Crown,
  Gem,
  Copy,
  Mail,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useNotification } from '../contexts/NotificationContext';
import { erpService } from '../services/erpService';
import { SubscriptionPlan, SubscriptionOrder, SubscriptionHistoryEntry, LimitDimensionKey, LimitUpgradeRequest, LimitUpgradeHistoryEntry } from '../types';
import { cn, ensureDate, formatNumber, formatOptionalDate, formatOptionalDateRange } from '../lib/utils';
import { format } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { useLanguage } from '../contexts/LanguageContext';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { APP_FEATURES } from '../constants/features';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { SubscriptionWorkbench, UsageRowMetric } from './subscription/SubscriptionWorkbench';
import { LimitUpgradeRequestModal } from './subscription/LimitUpgradeRequestModal';
import { LimitUpgradeHistorySection } from './subscription/LimitUpgradeHistorySection';
import {
  DEFAULT_SUBSCRIPTION_UI_CONFIG,
  SubscriptionConfigModal,
  SubscriptionUiConfig,
} from './subscription/SubscriptionConfigModal';

export function SubscriptionPage() {
  const navigate = useNavigate();
  const { company, user, firebaseUser, isAdmin, isSuperAdmin } = useAuth();
  const settings = useSettings();
  const { subscriptionPlans, appFeatures, baseCurrencySymbol, subscriptionPageUiStyle, appIdentity } = settings;
  const { t } = useLanguage();
  const { showNotification } = useNotification();

  const [orders, setOrders] = useState<SubscriptionOrder[]>([]);
  const [usageStats, setUsageStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Limit Upgrade Request & History state (loaded via getDocs + cache_updated sync; 0 new onSnapshot)
  const [limitRequests, setLimitRequests] = useState<LimitUpgradeRequest[]>([]);
  const [limitHistory, setLimitHistory] = useState<LimitUpgradeHistoryEntry[]>([]);
  const [limitLoading, setLimitLoading] = useState(false);
  const [limitModalOpen, setLimitModalOpen] = useState(false);
  const [limitSubmitting, setLimitSubmitting] = useState(false);
  const [cancellingLimitId, setCancellingLimitId] = useState<string | null>(null);

  // Cancel confirmation modal state
  const [cancelTarget, setCancelTarget] = useState<SubscriptionOrder | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const cancelConfirmBtnRef = useRef<HTMLButtonElement>(null);

  // Support modal state
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Workbench states
  const [activeTab, setActiveTab] = useState<'overview' | 'orders'>('overview');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const configStorageKey = `subscription_workbench_cfg_${user?.uid || 'anon'}`;
  const [uiConfig, setUiConfig] = useState<SubscriptionUiConfig>(() => {
    try {
      const raw = localStorage.getItem(configStorageKey);
      return raw ? { ...DEFAULT_SUBSCRIPTION_UI_CONFIG, ...JSON.parse(raw) } : DEFAULT_SUBSCRIPTION_UI_CONFIG;
    } catch {
      return DEFAULT_SUBSCRIPTION_UI_CONFIG;
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(configStorageKey);
      setUiConfig(raw ? { ...DEFAULT_SUBSCRIPTION_UI_CONFIG, ...JSON.parse(raw) } : DEFAULT_SUBSCRIPTION_UI_CONFIG);
    } catch {
      setUiConfig(DEFAULT_SUBSCRIPTION_UI_CONFIG);
    }
  }, [configStorageKey]);

  const handleSaveConfig = (next: SubscriptionUiConfig) => {
    setUiConfig(next);
    try {
      localStorage.setItem(configStorageKey, JSON.stringify(next));
    } catch {}
  };

  const resolvedFeatures = useMemo(
    () => (appFeatures && appFeatures.length > 0 ? appFeatures : APP_FEATURES),
    [appFeatures]
  );

  const currency = baseCurrencySymbol || '৳';

  const fetchUsageStats = useCallback(async () => {
    if (!company?.id) return;
    try {
      const stats = await Promise.all([
        erpService.getCollectionCount('vouchers', company.id),
        erpService.getCollectionCount('items', company.id),
        erpService.getCollectionCount('ledgers', company.id),
        erpService.getCollectionCount('users', company.id),
        erpService.getCollectionCount('godowns', company.id),
        erpService.getCollectionCount('employees', company.id),
      ]);

      setUsageStats({
        vouchers: stats[0],
        items: stats[1],
        ledgers: stats[2],
        users: stats[3],
        godowns: stats[4],
        employees: stats[5],
      });
    } catch (err) {
      console.error('Error fetching usage stats:', err);
    }
  }, [company?.id]);

  const canViewBillingHistory = Boolean(
    isSuperAdmin ||
      isAdmin ||
      (company?.ownerId && user?.uid && company.ownerId === user.uid) ||
      (company?.createdBy && user?.uid && company.createdBy === user.uid)
  );

  const fetchOrders = useCallback(
    async (forceRefresh = false) => {
      if (!company?.id || !canViewBillingHistory) {
        setOrders([]);
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        const data = await erpService.getSubscriptionOrders(company.id, forceRefresh);
        setOrders(data);
      } catch (error) {
        console.error('Error fetching orders:', error);
      } finally {
        setLoading(false);
      }
    },
    [company?.id, canViewBillingHistory]
  );

  const fetchLimitUpgrades = useCallback(
    async (forceRefresh = false) => {
      if (!company?.id) {
        setLimitRequests([]);
        setLimitHistory([]);
        return;
      }
      try {
        setLimitLoading(true);
        const [reqs, hist] = await Promise.all([
          erpService.getLimitUpgradeRequests(company.id, forceRefresh),
          erpService.getLimitUpgradeHistory(company.id, forceRefresh),
        ]);
        setLimitRequests((reqs || []) as LimitUpgradeRequest[]);
        setLimitHistory((hist || []) as LimitUpgradeHistoryEntry[]);
      } catch (err) {
        console.error('Error fetching limit upgrade records:', err);
      } finally {
        setLimitLoading(false);
      }
    },
    [company?.id]
  );

  useEffect(() => {
    if (company?.id) {
      fetchOrders(false);
      fetchUsageStats();
      fetchLimitUpgrades(false);
    }
  }, [company?.id, fetchOrders, fetchUsageStats, fetchLimitUpgrades]);

  useEffect(() => {
    if (!company?.id) return;
    const handleCacheUpdate = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const col = detail?.collection;
      if (col === 'limit_upgrade_requests' || col === 'limit_upgrade_history' || col === 'companies') {
        fetchLimitUpgrades(true);
      }
    };
    window.addEventListener('cache_updated', handleCacheUpdate);
    return () => window.removeEventListener('cache_updated', handleCacheUpdate);
  }, [company?.id, fetchLimitUpgrades]);

  const handleCreateOrder = async () => {
    if (!selectedPlan || !company) return;

    try {
      setIsSubmitting(true);
      const orderData: any = {
        companyId: company.id,
        companyName: company.name,
        planId: selectedPlan.id,
        planName: selectedPlan.name,
        planType: billingCycle,
        amount: billingCycle === 'monthly' ? selectedPlan.priceMonthly : selectedPlan.priceYearly,
        status: 'pending',
        requestedBy: user?.uid || 'unknown',
        requestedByName: user?.displayName || 'Unknown User',
        paymentMethod: 'Manual Transfer',
        notes: `Upgrade request to ${selectedPlan.name} (${billingCycle})`,
      };

      await erpService.createSubscriptionOrder(orderData);
      showNotification(t('subscription.requestSubmitted'), 'success');
      setIsUpgradeModalOpen(false);
      await fetchOrders(true);
    } catch (error) {
      console.error('Error creating order:', error);
      showNotification(t('subscription.requestSubmitFailed'), 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const canCancelOrder = useCallback(
    (order: SubscriptionOrder) => {
      if (order.status !== 'pending') return false;
      return Boolean(
        isSuperAdmin ||
          isAdmin ||
          order.requestedBy === user?.uid ||
          (order as any).userId === user?.uid
      );
    },
    [isSuperAdmin, isAdmin, user?.uid]
  );

  const executeCancelOrder = useCallback(async () => {
    if (!cancelTarget || cancellingOrder) return;
    setCancellingOrder(true);
    try {
      await erpService.deleteSubscriptionOrder(cancelTarget.id);
      setOrders((prev) => prev.filter((o) => o.id !== cancelTarget.id));
      showNotification(t('subscription.requestCancelled'), 'success');
      setCancelTarget(null);
    } catch (error) {
      console.error('Error deleting order:', error);
      showNotification(t('subscription.requestCancelFailed'), 'error');
    } finally {
      setCancellingOrder(false);
    }
  }, [cancelTarget, cancellingOrder, showNotification, t]);

  useEffect(() => {
    if (!cancelTarget) return;
    const raf = requestAnimationFrame(() => {
      cancelConfirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !cancellingOrder) {
        e.preventDefault();
        executeCancelOrder();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [cancelTarget, cancellingOrder, executeCancelOrder]);

  const safeFormat = useCallback((date: any, formatStr = 'dd MMM yyyy') => {
    try {
      if (!date) return 'N/A';
      const d = ensureDate(date);
      if (isNaN(d.getTime())) return 'N/A';
      return format(d, formatStr);
    } catch {
      return 'N/A';
    }
  }, []);

  const activePlan = useMemo(
    () => subscriptionPlans.find((p) => p.id === company?.planId),
    [subscriptionPlans, company?.planId]
  );
  const currentTier = activePlan?.tier || 0;

  const usageMetrics: UsageRowMetric[] = useMemo(() => {
    const defs = [
      { label: t('common.vouchers'), key: 'vouchers' },
      { label: t('common.items'), key: 'items' },
      { label: t('common.ledgers'), key: 'ledgers' },
      { label: t('common.users'), key: 'users' },
      { label: t('common.godowns'), key: 'godowns' },
      { label: t('common.employees'), key: 'employees' },
    ];
    return defs.map((limit) => {
      const customVal = company?.customLimits?.[limit.key];
      const planVal = activePlan?.limits?.[limit.key as keyof typeof activePlan.limits];
      const rawLimit = customVal ?? planVal;
      const limitVal =
        rawLimit === undefined || rawLimit === null || Number.isNaN(Number(rawLimit))
          ? -1
          : Number(rawLimit);
      const currentVal = usageStats[limit.key] || 0;

      const percentage =
        limitVal === -1
          ? 0
          : limitVal <= 0
            ? currentVal > 0
              ? 100
              : 0
            : Math.min(100, (currentVal / limitVal) * 100);
      const isNearLimit = limitVal > 0 && percentage > 80;
      const isOverLimit = limitVal !== -1 && (limitVal <= 0 || currentVal >= limitVal);

      return {
        key: limit.key,
        label: limit.label,
        currentVal,
        limitVal,
        percentage,
        isNearLimit,
        isOverLimit,
      };
    });
  }, [activePlan?.limits, company?.customLimits, t, usageStats]);

  const filteredOrders = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return orders.filter((o) => {
      const matchesStatus = statusFilter === 'all' || o.status === statusFilter;
      const matchesSearch =
        !q ||
        o.id.toLowerCase().includes(q) ||
        (o.planName || '').toLowerCase().includes(q) ||
        (o.status || '').toLowerCase().includes(q) ||
        (o.requestedByName || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [orders, searchTerm, statusFilter]);

  const periodInfo = useMemo(() => erpService.resolveCompanyPeriodInfo(company, orders), [company, orders]);
  const accountDateInfo = useMemo(
    () => erpService.resolveUserAccountDates(user, firebaseUser),
    [user, firebaseUser]
  );

  const companyCreatedText = useMemo(
    () => formatOptionalDate(periodInfo.companyCreatedAt),
    [periodInfo.companyCreatedAt]
  );
  const accountCreatedText = useMemo(
    () => formatOptionalDate(accountDateInfo.accountCreatedAt),
    [accountDateInfo.accountCreatedAt]
  );
  const subscriptionPeriodText = useMemo(
    () =>
      formatOptionalDateRange(
        periodInfo.subscriptionStartDate,
        periodInfo.subscriptionEndDate,
        { openEndLabel: t('subscription.noExpiry') }
      ),
    [periodInfo.subscriptionStartDate, periodInfo.subscriptionEndDate, t]
  );

  const daysRemaining = periodInfo.daysRemaining;
  const remainingDaysText = useMemo(() => {
    if (daysRemaining === null) {
      return periodInfo.subscriptionEndDate ? '—' : t('subscription.noExpiry');
    }
    if (daysRemaining > 0) return t('subscription.daysLeftCount', { count: daysRemaining });
    if (daysRemaining === 0) return t('subscription.expiresToday');
    return t('subscription.expiredAgo', { count: Math.abs(daysRemaining) });
  }, [daysRemaining, periodInfo.subscriptionEndDate, t]);

  const historyEntries = useMemo<SubscriptionHistoryEntry[]>(() => {
    if (!canViewBillingHistory) return [];
    return erpService.buildSubscriptionHistoryFromRecords(orders, company, activePlan?.name);
  }, [canViewBillingHistory, orders, company, activePlan?.name]);

  const filteredHistoryEntries = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return historyEntries.filter((entry) => {
      const matchesStatus = statusFilter === 'all' || entry.paymentStatus === statusFilter;
      const matchesSearch =
        !q ||
        entry.id.toLowerCase().includes(q) ||
        (entry.planName || '').toLowerCase().includes(q) ||
        (entry.actionType || '').toLowerCase().includes(q) ||
        (entry.paymentStatus || '').toLowerCase().includes(q) ||
        (entry.invoiceOrRefNo || '').toLowerCase().includes(q) ||
        (entry.notes || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [historyEntries, searchTerm, statusFilter]);

  const historyActionLabel = useCallback(
    (actionType: string) => {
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
    },
    [t]
  );

  const getTierIcon = (tier: number) => {
    switch (tier) {
      case 1:
        return <Zap className="w-5 h-5 text-slate-400" />;
      case 2:
        return <Star className="w-5 h-5 text-blue-400" />;
      case 3:
        return <Crown className="w-5 h-5 text-amber-400" />;
      case 4:
        return <Gem className="w-5 h-5 text-indigo-400" />;
      default:
        return <Shield className="w-5 h-5 text-gray-400" />;
    }
  };

  // Exports
  const exportSubtitle = canViewBillingHistory
    ? `${t('subscription.currentPlan')}: ${activePlan?.name || t('subscription.freePlan')} | ${t('subscription.subscriptionPeriod')}: ${subscriptionPeriodText} | ${t('subWb.totalOrders')}: ${filteredHistoryEntries.length}`
    : `${t('subscription.currentPlan')}: ${activePlan?.name || t('subscription.freePlan')} | ${t('subscription.subscriptionPeriod')}: ${subscriptionPeriodText}`;

  const buildSubscriptionPrintHtml = () => {
    const visibleHistory = canViewBillingHistory ? filteredHistoryEntries : [];
    return buildReportPrintHtml({
      title: t('subWb.exportTitle'),
      subtitle: exportSubtitle,
      settings,
      company,
      summaryCards: [
        { label: t('subscription.currentPlan'), value: activePlan?.name || t('subscription.freePlan') },
        { label: t('subscription.subscriptionPeriod'), value: subscriptionPeriodText },
        { label: t('subscription.remainingDays'), value: remainingDaysText },
        { label: t('subscription.companyCreated'), value: companyCreatedText },
      ],
      sections: canViewBillingHistory
        ? [
            {
              columns: [
                { label: '#', align: 'center', width: '6%' },
                { label: t('subscription.colRef'), align: 'left', width: '13%' },
                { label: t('subscription.colAction'), align: 'center', width: '12%' },
                { label: t('subscription.plan'), align: 'left', width: '21%' },
                { label: t('subscription.colPeriod'), align: 'left', width: '22%' },
                { label: t('subscription.amount'), align: 'right', width: '13%' },
                { label: t('subscription.status'), align: 'center', width: '13%' },
              ],
              rows: visibleHistory.map((h, idx) => ({
                cells: [
                  String(idx + 1),
                  h.invoiceOrRefNo || '—',
                  historyActionLabel(h.actionType),
                  `${h.planName || '—'} (${h.planType === 'yearly' ? t('subscription.yearly') : h.planType === 'free' ? t('subscription.freePlan') : t('subscription.monthly')})`,
                  formatOptionalDateRange(h.periodFrom, h.periodTo),
                  h.amountPaid !== null ? `${currency} ${formatNumber(h.amountPaid)}` : '—',
                  h.paymentStatus,
                ],
              })),
            },
          ]
        : [],
    });
  };

  const handlePrint = () => executePrint(buildSubscriptionPrintHtml());

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('subWb.exportTitle'),
      subtitle: exportSubtitle,
      fileName: 'Subscription_Billing_Ledger',
      htmlContent: buildSubscriptionPrintHtml(),
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    if (!canViewBillingHistory) {
      showNotification(t('subscription.historyRestrictedDesc'), 'info');
      return;
    }
    const colRef = t('subscription.colRef');
    const colAction = t('subscription.colAction');
    const colPlan = t('subscription.plan');
    const colCycle = t('subWb.colCycle');
    const colPeriod = t('subscription.colPeriod');
    const colAmount = t('subscription.amount');
    const colStatus = t('subscription.status');
    const colDate = t('subscription.date');

    const headers = ['#', colRef, colAction, colPlan, colCycle, colPeriod, colAmount, colStatus, colDate];
    const rows = filteredHistoryEntries.map((h, idx) => ({
      '#': idx + 1,
      [colRef]: h.invoiceOrRefNo || '—',
      [colAction]: historyActionLabel(h.actionType),
      [colPlan]: h.planName || '—',
      [colCycle]: h.planType === 'yearly' ? t('subscription.yearly') : h.planType === 'free' ? t('subscription.freePlan') : t('subscription.monthly'),
      [colPeriod]: formatOptionalDateRange(h.periodFrom, h.periodTo),
      [colAmount]: h.amountPaid !== null ? h.amountPaid : 0,
      [colStatus]: h.paymentStatus,
      [colDate]: formatOptionalDate(h.eventDate),
    }));
    exportStructuredExcel({
      fileName: 'Subscription_Billing_Ledger',
      sheetName: 'Subscription History',
      title: t('subWb.exportTitle'),
      subtitle: exportSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const approvedSpend = canViewBillingHistory
      ? orders.filter((o) => o.status === 'approved').reduce((s, o) => s + (Number(o.amount) || 0), 0)
      : 0;
    shareReportViaEmail({
      title: t('subWb.exportTitle'),
      subtitle: exportSubtitle,
      settings,
      company,
      summaryLines: [
        `${t('subscription.currentPlan')}: ${activePlan?.name || t('subscription.freePlan')}`,
        `${t('subscription.subscriptionPeriod')}: ${subscriptionPeriodText}`,
        `${t('subscription.remainingDays')}: ${remainingDaysText}`,
        `${t('subscription.companyCreated')}: ${companyCreatedText}`,
        ...(canViewBillingHistory
          ? [
              `${t('subWb.totalOrders')}: ${filteredHistoryEntries.length}`,
              `${t('subWb.approvedSpend')}: ${currency} ${formatNumber(approvedSpend)}`,
            ]
          : []),
      ],
    });
  };

  const handleCopySupportEmail = () => {
    const email = appIdentity.supportEmail || 'support@sapienterp.com';
    navigator.clipboard?.writeText(email).then(() => {
      setCopiedEmail(true);
      showNotification(t('subscription.emailCopied'), 'success');
      setTimeout(() => setCopiedEmail(false), 2000);
    });
  };

  const supportEmail = appIdentity.supportEmail || 'support@sapienterp.com';

  return (
    <>
      {subscriptionPageUiStyle === 'workbench' ? (
        <SubscriptionWorkbench
          company={company}
          activePlan={activePlan}
          appFeatures={resolvedFeatures}
          orders={orders}
          filteredOrders={filteredOrders}
          historyEntries={historyEntries}
          filteredHistoryEntries={filteredHistoryEntries}
          canViewBillingHistory={canViewBillingHistory}
          companyCreatedText={companyCreatedText}
          accountCreatedText={accountCreatedText}
          subscriptionPeriodText={subscriptionPeriodText}
          remainingDaysText={remainingDaysText}
          daysRemaining={daysRemaining}
          usageMetrics={usageMetrics}
          loading={loading}
          isAdmin={isAdmin}
          canCancelOrder={canCancelOrder}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          baseCurrencySymbol={currency}
          formatSafeDate={(d) => formatOptionalDate(d)}
          uiConfig={uiConfig}
          isModalOpen={
            isUpgradeModalOpen ||
            configModalOpen ||
            supportModalOpen ||
            limitModalOpen ||
            Boolean(cancelTarget)
          }
          onOpenConfig={() => setConfigModalOpen(true)}
          onOpenUpgrade={() => setIsUpgradeModalOpen(true)}
          onOpenSupport={() => setSupportModalOpen(true)}
          onOpenDocs={() => navigate('/instructions')}
          onRefresh={() => {
            fetchOrders(true);
            fetchUsageStats();
            fetchLimitUpgrades(true);
          }}
          onResetFilters={() => {
            setSearchTerm('');
            setStatusFilter('all');
          }}
          onRequestCancelOrder={(o) => setCancelTarget(o)}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleDownloadExcel}
          onEmailReport={handleEmailReport}
          limitUpgradeSlot={
            <LimitUpgradeHistorySection
              requests={limitRequests}
              history={limitHistory}
              loading={limitLoading}
              canRequest={canViewBillingHistory}
              isBn={t('common.save') === 'সংরক্ষণ করুন'}
              formatDate={(d) => formatOptionalDate(d)}
              onOpenRequestModal={() => setLimitModalOpen(true)}
              onCancelPending={async (reqId) => {
                if (!company?.id || !user?.uid) return;
                setCancellingLimitId(reqId);
                try {
                  await erpService.cancelLimitUpgradeRequest(reqId, company.id, user.uid);
                  showNotification('Limit upgrade request cancelled.', 'success');
                  await fetchLimitUpgrades(true);
                } catch (err: any) {
                  showNotification(err?.message || 'Failed to cancel limit request.', 'error');
                } finally {
                  setCancellingLimitId(null);
                }
              }}
              cancellingId={cancellingLimitId}
            />
          }
        />
      ) : (
        <div className="flex flex-col min-h-full bg-background transition-colors">
          {isAdmin && (
            <div className="sticky top-0 bg-background/80 backdrop-blur-xl border-b border-border px-4 lg:px-6 py-3 z-40">
              <div className="max-w-7xl mx-auto flex items-center justify-end gap-4">
                <button
                  onClick={() => setIsUpgradeModalOpen(true)}
                  className="flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-xl font-bold uppercase tracking-widest text-xs shadow-lg shadow-primary/20 hover:opacity-90 transition-all cursor-pointer whitespace-nowrap"
                >
                  <ArrowUpCircle className="w-4 h-4" />
                  {t('subscription.upgradePlan')}
                </button>
              </div>
            </div>
          )}

          <div className="p-4 lg:p-6 space-y-8 max-w-7xl mx-auto w-full">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Current Plan Card */}
              <div className="lg:col-span-2 space-y-6">
                <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
                  <div className="p-6 border-b border-border bg-muted/30 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg">
                        <Shield className="w-5 h-5 text-primary" />
                      </div>
                      <h2 className="text-lg font-bold uppercase tracking-widest">{t('subscription.currentSubscription')}</h2>
                    </div>
                    <span
                      className={cn(
                        'px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest',
                        company?.subscriptionStatus === 'active'
                          ? 'bg-emerald-500/10 text-emerald-500'
                          : company?.subscriptionStatus === 'trial'
                            ? 'bg-amber-500/10 text-amber-500'
                            : 'bg-rose-500/10 text-rose-500'
                      )}
                    >
                      {company?.subscriptionStatus === 'active'
                        ? t('subscription.active')
                        : company?.subscriptionStatus === 'trial'
                          ? t('subscription.trial')
                          : t('subscription.inactive')}
                    </span>
                  </div>

                  <div className="p-8">
                    <div className="flex flex-col md:flex-row gap-8 items-start">
                      <div className="flex-1 space-y-6">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <h3 className="text-3xl font-black text-foreground uppercase tracking-tighter">
                              {activePlan?.name || t('subscription.freePlan')}
                            </h3>
                            {activePlan && getTierIcon(activePlan.tier)}
                          </div>
                          <p className="text-sm text-muted-foreground">
                            {activePlan?.description || t('subscription.freePlanDesc')}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-5">
                          <div className="space-y-1">
                            <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                              {t('subscription.planType')}
                            </p>
                            <p className="text-sm font-bold text-foreground uppercase">
                              {company?.planType === 'yearly'
                                ? t('subscription.yearly')
                                : company?.planType === 'monthly'
                                  ? t('subscription.monthly')
                                  : t('subscription.freePlan')}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                              {t('subscription.subscriptionPeriod')}
                            </p>
                            <div className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                              <Calendar className="w-4 h-4 text-primary shrink-0" />
                              <span className="tabular-nums">{subscriptionPeriodText}</span>
                            </div>
                          </div>
                          <div className="space-y-1">
                            <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                              {t('subscription.remainingDays')}
                            </p>
                            <p
                              className={cn(
                                'text-sm font-bold tabular-nums',
                                daysRemaining !== null && daysRemaining < 0
                                  ? 'text-rose-500'
                                  : daysRemaining !== null && daysRemaining <= 7
                                    ? 'text-amber-500'
                                    : 'text-emerald-600 dark:text-emerald-400'
                              )}
                            >
                              {remainingDaysText}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                              {t('subscription.price')}
                            </p>
                            <p className="text-sm font-bold text-foreground">
                              {company?.planType === 'yearly'
                                ? activePlan?.priceYearly || 0
                                : activePlan?.priceMonthly || 0}{' '}
                              {currency}
                              <span className="text-[10px] text-muted-foreground font-normal ml-1">
                                /{company?.planType === 'yearly' ? t('subscription.perYearShort') : t('subscription.perMonthShort')}
                              </span>
                            </p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                              {t('subscription.companyCreated')}
                            </p>
                            <p className="text-sm font-bold text-foreground tabular-nums">{companyCreatedText}</p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                              {t('subscription.accountCreated')}
                            </p>
                            <p className="text-sm font-bold text-foreground tabular-nums">{accountCreatedText}</p>
                          </div>
                        </div>

                        <div className="space-y-3">
                          <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                            {t('subscription.featuresIncluded')}
                          </p>
                          <div className="space-y-6">
                            {resolvedFeatures.map((category) => {
                              const filteredFeatures = category.features.filter((f) => activePlan?.features.includes(f.id));
                              if (filteredFeatures.length === 0) return null;

                              return (
                                <div key={category.id} className="space-y-3">
                                  <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest border-b border-border/30 pb-1">
                                    {category.label}
                                  </p>
                                  <div className="flex flex-wrap gap-2">
                                    {filteredFeatures.map((feature) => {
                                      const limitText = activePlan?.featureLimits?.[feature.id];
                                      return (
                                        <div
                                          key={feature.id}
                                          className="group relative px-3 py-1.5 bg-muted rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center gap-2 border border-border/50 hover:border-primary/30 transition-all"
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                                          <span>{feature.label}</span>
                                          {limitText && <span className="text-[9px] opacity-70">({limitText})</span>}

                                          {feature.description && (
                                            <div className="ml-1 opacity-40 hover:opacity-100 transition-opacity">
                                              <Info className="w-3 h-3 cursor-help" />
                                              <div className="absolute bottom-full left-0 mb-2 w-48 p-2 bg-popover text-popover-foreground text-[9px] font-medium leading-relaxed rounded-lg shadow-xl border border-border opacity-0 group-hover:opacity-100 pointer-events-none transition-all z-10">
                                                {feature.description}
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Subscription History */}
                <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
                  <div className="p-6 border-b border-border flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg">
                        <History className="w-5 h-5 text-primary" />
                      </div>
                      <h2 className="text-lg font-bold uppercase tracking-widest">{t('subscription.historyTitle')}</h2>
                    </div>
                  </div>

                  {!canViewBillingHistory ? (
                    <div className="p-8 text-center space-y-2">
                      <p className="text-sm font-bold text-foreground">{t('subscription.historyRestrictedTitle')}</p>
                      <p className="text-xs text-muted-foreground max-w-md mx-auto">
                        {t('subscription.historyRestrictedDesc')}
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-muted/30">
                            <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                              {t('subscription.colRef')}
                            </th>
                            <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                              {t('subscription.colAction')}
                            </th>
                            <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                              {t('subscription.plan')}
                            </th>
                            <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                              {t('subscription.colPeriod')}
                            </th>
                            <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-right" style={{ verticalAlign: 'middle' }}>
                              {t('subscription.amount')}
                            </th>
                            <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-center" style={{ verticalAlign: 'middle' }}>
                              {t('subscription.status')}
                            </th>
                            <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                              {t('subscription.date')}
                            </th>
                            <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-right" style={{ verticalAlign: 'middle' }}>
                              {t('subscription.actions')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {loading ? (
                            <tr>
                              <td colSpan={8} className="px-6 py-12 text-center text-sm text-muted-foreground italic" style={{ verticalAlign: 'middle' }}>
                                {t('subscription.loadingOrders')}
                              </td>
                            </tr>
                          ) : historyEntries.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="px-6 py-12 text-center text-sm text-muted-foreground italic" style={{ verticalAlign: 'middle' }}>
                                {t('subscription.noHistory')}
                              </td>
                            </tr>
                          ) : (
                            historyEntries.map((entry) => {
                              const matchingOrder = entry.source === 'order' ? orders.find((o) => o.id === entry.id) : undefined;
                              const periodText = formatOptionalDateRange(entry.periodFrom, entry.periodTo);
                              return (
                                <tr key={entry.id} className="hover:bg-muted/20 transition-colors">
                                  <td className="px-5 py-4" style={{ verticalAlign: 'middle' }}>
                                    <p className="text-xs font-mono text-muted-foreground">{entry.invoiceOrRefNo}</p>
                                  </td>
                                  <td className="px-5 py-4" style={{ verticalAlign: 'middle' }}>
                                    <span className="px-2 py-0.5 rounded bg-muted text-[9px] font-bold uppercase tracking-wider text-foreground">
                                      {historyActionLabel(entry.actionType)}
                                    </span>
                                  </td>
                                  <td className="px-5 py-4" style={{ verticalAlign: 'middle' }}>
                                    <div className="space-y-0.5">
                                      <p className="text-xs font-bold text-foreground uppercase">{entry.planName}</p>
                                      <p className="text-[9px] text-muted-foreground uppercase">{entry.planType}</p>
                                    </div>
                                  </td>
                                  <td className="px-5 py-4 text-xs text-muted-foreground tabular-nums" style={{ verticalAlign: 'middle' }}>
                                    {periodText}
                                  </td>
                                  <td className="px-5 py-4 text-right" style={{ verticalAlign: 'middle' }}>
                                    <p className="text-xs font-bold text-primary tabular-nums">
                                      {entry.amountPaid !== null ? `${formatNumber(entry.amountPaid)} ${currency}` : '—'}
                                    </p>
                                  </td>
                                  <td className="px-5 py-4 text-center" style={{ verticalAlign: 'middle' }}>
                                    <span
                                      className={cn(
                                        'px-2 py-1 rounded text-[8px] font-bold uppercase tracking-widest',
                                        entry.paymentStatus === 'approved' || entry.paymentStatus === 'active'
                                          ? 'bg-emerald-500/10 text-emerald-500'
                                          : entry.paymentStatus === 'pending' || entry.paymentStatus === 'trial'
                                            ? 'bg-amber-500/10 text-amber-500'
                                            : 'bg-rose-500/10 text-rose-500'
                                      )}
                                    >
                                      {entry.paymentStatus}
                                    </span>
                                  </td>
                                  <td className="px-5 py-4" style={{ verticalAlign: 'middle' }}>
                                    <p className="text-xs text-muted-foreground tabular-nums">{formatOptionalDate(entry.eventDate)}</p>
                                  </td>
                                  <td className="px-5 py-4 text-right" style={{ verticalAlign: 'middle' }}>
                                    {matchingOrder && canCancelOrder(matchingOrder) ? (
                                      <button
                                        onClick={() => setCancelTarget(matchingOrder)}
                                        className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors"
                                        title={t('subscription.cancelRequest')}
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    ) : (
                                      <span className="text-xs text-muted-foreground">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Sidebar Info */}
              <div className="space-y-6">
                <div className="bg-card border border-border rounded-2xl p-6 space-y-6 shadow-sm">
                  <h3 className="text-xs font-bold uppercase tracking-widest text-foreground flex items-center gap-2">
                    <Zap className="w-4 h-4 text-primary" />
                    {t('subscription.usageLimits')}
                  </h3>
                  <div className="space-y-5">
                    {usageMetrics.map((m) => (
                      <div key={m.key} className="space-y-2">
                        <div className="flex justify-between items-end">
                          <div className="space-y-0.5">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{m.label}</p>
                            <p
                              className={cn(
                                'text-xs font-mono font-bold',
                                m.isOverLimit ? 'text-rose-500' : m.isNearLimit ? 'text-amber-500' : 'text-foreground'
                              )}
                            >
                              {m.currentVal.toLocaleString()}
                              <span className="text-[9px] text-muted-foreground font-normal ml-1">
                                / {m.limitVal === -1 ? '∞' : m.limitVal.toLocaleString()}
                              </span>
                            </p>
                          </div>
                          <span
                            className={cn(
                              'text-[9px] font-black tracking-widest',
                              m.isOverLimit ? 'text-rose-500' : m.isNearLimit ? 'text-amber-500' : 'text-emerald-500'
                            )}
                          >
                            {m.limitVal === -1 ? t('subscription.unlimited') : `${Math.round(m.percentage)}%`}
                          </span>
                        </div>
                        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${m.limitVal === -1 ? 100 : m.percentage}%` }}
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
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  {company?.subscriptionStatus === 'trial' && (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <p className="text-[9px] text-amber-600 font-medium leading-tight">{t('subscription.trialAlert')}</p>
                    </div>
                  )}
                </div>

                <div className="bg-primary/5 border border-primary/20 rounded-2xl p-6 space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-widest text-primary flex items-center gap-2">
                    <Info className="w-4 h-4" />
                    {t('subscription.needHelp')}
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{t('subscription.needHelpDesc')}</p>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setSupportModalOpen(true)}
                      className="w-full py-2.5 bg-primary text-primary-foreground rounded-xl text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-2 cursor-pointer hover:opacity-90 transition-opacity"
                    >
                      {t('subscription.contactSupport')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/instructions')}
                      className="w-full py-2.5 border border-primary/20 text-primary rounded-xl text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-primary/5 transition-all cursor-pointer"
                    >
                      {t('subscription.viewDocumentation')}
                    </button>
                  </div>
                </div>

                <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-widest text-foreground flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-primary" />
                    {t('subscription.paymentMethods')}
                  </h3>
                  <p className="text-xs text-muted-foreground">{t('subscription.paymentMethodsDesc')}</p>
                  <div className="flex flex-wrap gap-2">
                    <div className="px-3 py-1.5 bg-muted rounded-lg text-[9px] font-bold uppercase tracking-widest border border-border/50">
                      bKash
                    </div>
                    <div className="px-3 py-1.5 bg-muted rounded-lg text-[9px] font-bold uppercase tracking-widest border border-border/50">
                      Nagad
                    </div>
                    <div className="px-3 py-1.5 bg-muted rounded-lg text-[9px] font-bold uppercase tracking-widest border border-border/50">
                      Bank Transfer
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="pt-6">
              <LimitUpgradeHistorySection
                requests={limitRequests}
                history={limitHistory}
                loading={limitLoading}
                canRequest={canViewBillingHistory}
                isBn={t('common.save') === 'সংরক্ষণ করুন'}
                formatDate={(d) => formatOptionalDate(d)}
                onOpenRequestModal={() => setLimitModalOpen(true)}
                onCancelPending={async (reqId) => {
                  if (!company?.id || !user?.uid) return;
                  setCancellingLimitId(reqId);
                  try {
                    await erpService.cancelLimitUpgradeRequest(reqId, company.id, user.uid);
                    showNotification('Limit upgrade request cancelled.', 'success');
                    await fetchLimitUpgrades(true);
                  } catch (err: any) {
                    showNotification(err?.message || 'Failed to cancel limit request.', 'error');
                  } finally {
                    setCancellingLimitId(null);
                  }
                }}
                cancellingId={cancellingLimitId}
              />
            </div>
          </div>
        </div>
      )}

      {/* Upgrade Modal */}
      <EnterpriseModal
        isOpen={isUpgradeModalOpen}
        onClose={() => !isSubmitting && setIsUpgradeModalOpen(false)}
        title={t('subscription.upgradeExperience')}
        subtitle={t('subscription.choosePerfectPlan')}
        icon={<ArrowUpCircle className="w-5 h-5 text-primary" />}
        size="2xl"
        className="max-w-5xl"
        bodyClassName="p-5 sm:p-8 space-y-8"
        footer={
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 w-full">
            <div className="flex items-center gap-2.5 text-muted-foreground">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <p className="text-[11px] font-medium leading-relaxed max-w-md">{t('subscription.termsNotice')}</p>
            </div>
            <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setIsUpgradeModalOpen(false)}
                className="flex-1 sm:flex-none px-5 py-2.5 border border-border rounded-xl text-xs font-bold uppercase tracking-wider text-foreground hover:bg-card transition-colors disabled:opacity-50 cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={!selectedPlan || isSubmitting}
                onClick={handleCreateOrder}
                className={cn(
                  'flex-1 sm:flex-none px-6 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all inline-flex items-center justify-center gap-2',
                  !selectedPlan || isSubmitting
                    ? 'bg-muted text-muted-foreground cursor-not-allowed'
                    : 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 cursor-pointer'
                )}
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{t('subscription.submitRequest')}</span>
              </button>
            </div>
          </div>
        }
      >
        {/* Billing Toggle */}
        <div className="flex justify-center">
          <div className="bg-muted p-1 rounded-xl flex items-center gap-1 border border-border/60">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={cn(
                'px-5 py-2 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer',
                billingCycle === 'monthly'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t('subscription.monthly')}
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              className={cn(
                'px-5 py-2 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all relative cursor-pointer',
                billingCycle === 'yearly'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t('subscription.yearly')}
              <span className="ml-1.5 inline-flex items-center bg-emerald-500 text-white text-[9px] px-1.5 py-0.5 rounded font-black">
                {t('subscription.savePercentage', { percent: 20 })}
              </span>
            </button>
          </div>
        </div>

        {/* Plans Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[...subscriptionPlans]
            .sort((a, b) => (a.tier || 0) - (b.tier || 0))
            .map((plan) => {
              const isCurrent = plan.id === company?.planId;
              const isSelected = selectedPlan?.id === plan.id;
              const isLowerTier = (plan.tier || 0) < currentTier;
              const isSelectable = !isCurrent && !isLowerTier;

              return (
                <div
                  key={plan.id}
                  role={isSelectable ? 'button' : undefined}
                  tabIndex={isSelectable ? 0 : -1}
                  aria-pressed={isSelected}
                  onClick={() => isSelectable && setSelectedPlan(plan)}
                  onKeyDown={(e) => {
                    if (!isSelectable) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedPlan(plan);
                    }
                  }}
                  className={cn(
                    'relative group border-2 rounded-2xl p-5 transition-all duration-200 flex flex-col outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                    isSelectable ? 'cursor-pointer' : '',
                    isSelected
                      ? 'border-primary bg-primary/5 shadow-lg shadow-primary/10'
                      : 'border-border bg-card hover:border-primary/50',
                    isCurrent && 'opacity-70 cursor-default border-emerald-500/50',
                    isLowerTier && 'opacity-45 cursor-not-allowed'
                  )}
                >
                  {plan.tier === 3 && (
                    <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-amber-500 text-white text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md shadow-xs whitespace-nowrap">
                      {t('subscription.mostPopular')}
                    </div>
                  )}
                  {isCurrent && (
                    <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-emerald-500 text-white text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md shadow-xs whitespace-nowrap">
                      {t('subscription.currentPlan')}
                    </div>
                  )}

                  <div className="mb-4 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-black uppercase tracking-tight text-foreground">
                        {plan.name}
                      </h3>
                      {getTierIcon(plan.tier || 1)}
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-2">
                      {plan.description}
                    </p>
                  </div>

                  <div className="mb-5">
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-black text-foreground font-mono">
                        {billingCycle === 'monthly' ? plan.priceMonthly : plan.priceYearly} {currency}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-bold uppercase">
                        /{billingCycle === 'monthly' ? t('subscription.perMonthShort') : t('subscription.perYearShort')}
                      </span>
                    </div>
                    {billingCycle === 'yearly' && plan.priceMonthly > 0 && (
                      <p className="text-[10px] text-emerald-500 font-bold mt-1">
                        {t('subscription.equivMo', {
                          amount: (plan.priceYearly / 12).toFixed(0),
                          currency,
                        })}
                      </p>
                    )}
                  </div>

                  <div className="flex-1 space-y-3 mb-5">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider border-b border-border pb-1.5">
                      {t('subscription.whatsIncluded')}
                    </p>
                    <div className="space-y-3 max-h-52 overflow-y-auto custom-scrollbar pr-1.5">
                      {resolvedFeatures.map((category) => {
                        const filteredFeatures = category.features.filter((f) => plan.features.includes(f.id));
                        if (filteredFeatures.length === 0) return null;

                        return (
                          <div key={category.id} className="space-y-1.5">
                            <p className="text-[9px] text-muted-foreground uppercase font-black tracking-wider opacity-60">
                              {category.label}
                            </p>
                            <ul className="space-y-1.5">
                              {filteredFeatures.map((feature) => {
                                const limitText = plan.featureLimits?.[feature.id];
                                return (
                                  <li
                                    key={feature.id}
                                    className="flex items-start gap-2 text-[11px] font-medium text-foreground/85 group/feat relative"
                                  >
                                    <Check className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                                    <div className="flex flex-col">
                                      <div className="flex items-center gap-1 leading-tight">
                                        <span>{feature.label}</span>
                                        {feature.description && (
                                          <span title={feature.description} className="opacity-45 hover:opacity-100">
                                            <Info className="w-3 h-3 cursor-help" />
                                          </span>
                                        )}
                                      </div>
                                      {limitText && (
                                        <span className="text-[9px] mt-0.5 text-primary font-bold">({limitText})</span>
                                      )}
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-auto">
                    <div
                      className={cn(
                        'w-full py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider text-center transition-all',
                        isSelected
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : isCurrent
                            ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                            : isLowerTier
                              ? 'bg-muted text-muted-foreground'
                              : 'bg-muted text-foreground group-hover:bg-foreground/5'
                      )}
                    >
                      {isCurrent
                        ? t('subscription.currentPlan')
                        : isLowerTier
                          ? t('subscription.lowerTier')
                          : isSelected
                            ? t('subscription.selected')
                            : t('subscription.selectPlan')}
                    </div>
                  </div>
                </div>
              );
            })}
        </div>

        {/* Selected Plan Summary */}
        {selectedPlan && (
          <div className="bg-muted/30 border border-border rounded-2xl p-5 flex flex-col md:flex-row items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center shrink-0">
                {getTierIcon(selectedPlan.tier || 1)}
              </div>
              <div>
                <h4 className="text-base font-black text-foreground uppercase tracking-tight">
                  {t('subscription.upgradeTo', { plan: selectedPlan.name })}
                </h4>
                <p className="text-xs text-muted-foreground">
                  {t('subscription.upgradeRequestDesc', {
                    plan: selectedPlan.name,
                    cycle: billingCycle === 'monthly' ? t('subscription.monthly') : t('subscription.yearly'),
                  })}
                </p>
              </div>
            </div>
            <div className="text-right space-y-1 shrink-0">
              <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                {t('subscription.totalAmountDue')}
              </p>
              <p className="text-2xl font-black text-primary font-mono">
                {billingCycle === 'monthly' ? selectedPlan.priceMonthly : selectedPlan.priceYearly} {currency}
              </p>
            </div>
          </div>
        )}
      </EnterpriseModal>

      {/* Cancel Request Confirmation Modal */}
      <EnterpriseModal
        isOpen={Boolean(cancelTarget)}
        onClose={() => !cancellingOrder && setCancelTarget(null)}
        title={t('subscription.cancelConfirmTitle')}
        subtitle={cancelTarget ? `#${cancelTarget.id.slice(-6).toUpperCase()}` : ''}
        icon={<Trash2 className="w-5 h-5 text-rose-500" />}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              disabled={cancellingOrder}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={cancelConfirmBtnRef}
              type="button"
              onClick={executeCancelOrder}
              disabled={cancellingOrder}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white hover:bg-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {cancellingOrder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('subscription.cancelConfirmBtn')}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-xs sm:text-sm text-foreground leading-relaxed">
            {t('subscription.cancelConfirmDesc', { plan: cancelTarget?.planName || '' })}
          </p>
          <p className="text-[11px] text-muted-foreground">{t('usersWb.enterEscHint')}</p>
        </div>
      </EnterpriseModal>

      {/* Support Modal */}
      <EnterpriseModal
        isOpen={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
        title={t('subscription.supportModalTitle')}
        subtitle={t('subscription.supportModalSubtitle')}
        icon={<Info className="w-5 h-5 text-primary" />}
        size="md"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setSupportModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
            >
              {t('common.close')}
            </button>
            <button
              type="button"
              onClick={() => {
                setSupportModalOpen(false);
                navigate('/contact');
              }}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{t('subscription.openContactPage')}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('subscription.supportEmailLabel')}
            </div>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <span className="text-sm font-mono font-semibold text-foreground">{supportEmail}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySupportEmail}
                  className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedEmail ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{t('subscription.copyEmail')}</span>
                </button>
                <a
                  href={`mailto:${supportEmail}?subject=${encodeURIComponent(`Subscription Support - ${company?.name || ''}`)}`}
                  className="px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{t('subscription.sendEmailBtn')}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </EnterpriseModal>

      <SubscriptionConfigModal
        isOpen={configModalOpen}
        onClose={() => setConfigModalOpen(false)}
        config={uiConfig}
        onSave={handleSaveConfig}
      />

      <LimitUpgradeRequestModal
        isOpen={limitModalOpen}
        onClose={() => setLimitModalOpen(false)}
        companyId={company?.id || ''}
        companyName={company?.name || ''}
        currentLimits={{
          ledgers: Number(company?.customLimits?.ledgers ?? activePlan?.limits?.ledgers ?? -1),
          vouchers: Number(company?.customLimits?.vouchers ?? activePlan?.limits?.vouchers ?? -1),
          items: Number(company?.customLimits?.items ?? activePlan?.limits?.items ?? -1),
          users: Number(company?.customLimits?.users ?? activePlan?.limits?.users ?? -1),
          godowns: Number(company?.customLimits?.godowns ?? activePlan?.limits?.godowns ?? -1),
          employees: Number((company?.customLimits as any)?.employees ?? -1),
          storageMb: Number((company?.customLimits as any)?.storageMb ?? -1),
          quotaLimit: Number(company?.quotaLimit ?? 10000),
        }}
        usageStats={{
          ledgers: usageStats.ledgers,
          vouchers: usageStats.vouchers,
          items: usageStats.items,
          users: usageStats.users,
          godowns: usageStats.godowns,
          employees: usageStats.employees,
          quotaLimit: company?.quotaUsed,
        }}
        activePendingRequest={limitRequests.find((r) => r.status === 'pending') || null}
        activeInvitedRequest={limitRequests.find((r) => r.status === 'invited') || null}
        isBn={t('common.save') === 'সংরক্ষণ করুন'}
        submitting={limitSubmitting}
        cancellingPending={Boolean(cancellingLimitId)}
        onSubmit={async ({ items, reason, invitedRequestId }) => {
          if (!company?.id || !user?.uid) return;
          setLimitSubmitting(true);
          try {
            await erpService.createLimitUpgradeRequest({
              companyId: company.id,
              companyName: company.name || company.id,
              requestedBy: user.uid,
              requestedByName: user.displayName || user.email || 'Company Admin',
              requestedByEmail: user.email || '',
              reason,
              items: items as Array<{ key: LimitDimensionKey; currentLimit: number; currentUsage?: number; requestedLimit: number }>,
              invitedRequestId,
            });
            showNotification('Limit upgrade request submitted for Founder review.', 'success');
            setLimitModalOpen(false);
            await fetchLimitUpgrades(true);
          } catch (err: any) {
            showNotification(err?.message || 'Failed to submit limit upgrade request.', 'error');
          } finally {
            setLimitSubmitting(false);
          }
        }}
        onCancelPending={async (reqId) => {
          if (!company?.id || !user?.uid) return;
          setCancellingLimitId(reqId);
          try {
            await erpService.cancelLimitUpgradeRequest(reqId, company.id, user.uid);
            showNotification('Previous request cancelled. You can now submit a new request.', 'info');
            await fetchLimitUpgrades(true);
          } catch (err: any) {
            showNotification(err?.message || 'Failed to cancel pending request.', 'error');
          } finally {
            setCancellingLimitId(null);
          }
        }}
      />
    </>
  );
}
