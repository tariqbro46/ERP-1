import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CreditCard,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Palette,
  Receipt,
  RefreshCw,
  Settings,
  Shield,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { erpService } from '../services/erpService';
import { soundService } from '../services/soundService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { AppNotification, LimitUpgradeHistoryEntry, LimitUpgradeRequest, SubscriptionPlan } from '../types';
import { cn } from '../lib/utils';
import { AuditTrailDetailView } from './AuditTrailDetailView';
import { FounderAppBrandingView } from './founder/FounderAppBrandingView';
import { FounderBillingView } from './founder/FounderBillingView';
import { FounderHeroAndCmsView } from './founder/FounderHeroAndCmsView';
import { FounderObservabilityView } from './founder/FounderObservabilityView';
import { FounderSystemSettingsView } from './founder/FounderSystemSettingsView';
import { FounderTenantsView } from './founder/FounderTenantsView';
import { FounderUsersView } from './founder/FounderUsersView';
import { FounderUXMatrixView } from './founder/FounderUXMatrixView';
import { FounderVoucherSettingsView } from './founder/FounderVoucherSettingsView';
import {
  CompanyStats,
  FounderContentSubTab,
  FounderMainView,
  FounderObservabilitySubTab,
  FounderSystemSubTab,
  QuotaModalData,
} from './founder/types';

function parseCategoryParam(param?: string): FounderMainView {
  switch ((param || '').toLowerCase()) {
    case 'identity':
    case 'appbranding':
    case 'app-branding':
    case 'branding':
      return 'identity';
    case 'plans':
    case 'billing':
    case 'pricing':
      return 'plans';
    case 'content':
    case 'herocms':
    case 'hero-cms':
    case 'cms':
      return 'content';
    case 'users':
      return 'users';
    case 'system':
      return 'system';
    case 'voucher':
    case 'vouchers':
    case 'voucher-settings':
      return 'voucher';
    case 'observability':
    case 'telemetry':
    case 'logs':
      return 'observability';
    case 'uxmatrix':
    case 'ux-matrix':
    case 'motion':
      return 'uxMatrix';
    case 'overview':
    case 'tenants':
    default:
      return 'overview';
  }
}

function parseContentSection(section?: string): FounderContentSubTab {
  switch ((section || '').toLowerCase()) {
    case 'hero':
      return 'hero';
    case 'notifications':
      return 'notifications';
    case 'inquiries':
      return 'inquiries';
    case 'pages':
    case 'sitecontent':
    default:
      return 'siteContent';
  }
}

function contentSectionSlug(tab: FounderContentSubTab): string {
  return tab === 'siteContent' ? 'pages' : tab;
}

function parseSystemSection(section?: string): FounderSystemSubTab {
  switch ((section || '').toLowerCase()) {
    case 'menu':
      return 'menu';
    case 'features':
      return 'features';
    case 'global':
    default:
      return 'global';
  }
}

function parseObservabilitySection(section?: string): FounderObservabilitySubTab {
  switch ((section || '').toLowerCase()) {
    case 'telemetry':
      return 'telemetry';
    case 'errors':
    case 'errorlogs':
      return 'errorLogs';
    case 'activity':
    default:
      return 'activity';
  }
}

function observabilitySectionSlug(tab: FounderObservabilitySubTab): string {
  return tab === 'errorLogs' ? 'errors' : tab;
}

export default function FounderPanel() {
  const { uiStyle, appIdentity } = useSettings();
  const { user: currentUser, isSuperAdmin } = useAuth();
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const navigate = useNavigate();
  const { category, section } = useParams<{ category?: string; section?: string }>();

  const activeView = useMemo(() => parseCategoryParam(category), [category]);
  const contentSubTab = useMemo(() => parseContentSection(section), [section]);
  const systemSubTab = useMemo(() => parseSystemSection(section), [section]);
  const observabilitySubTab = useMemo(() => parseObservabilitySection(section), [section]);

  const [initialOverviewLoading, setInitialOverviewLoading] = useState(true);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Category-scoped state (loaded ONLY when its category sub-page is visited)
  const [companies, setCompanies] = useState<CompanyStats[]>([]);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [globalActivity, setGlobalActivity] = useState<any[]>([]);
  const [subscriptionPlans, setSubscriptionPlans] = useState<SubscriptionPlan[]>([]);
  const [subscriptionOrders, setSubscriptionOrders] = useState<any[]>([]);
  const [quotaRequests, setQuotaRequests] = useState<any[]>([]);
  const [limitUpgradeRequests, setLimitUpgradeRequests] = useState<LimitUpgradeRequest[]>([]);
  const [limitUpgradeHistory, setLimitUpgradeHistory] = useState<LimitUpgradeHistoryEntry[]>([]);

  const [usersLoaded, setUsersLoaded] = useState(false);
  const [notificationsLoaded, setNotificationsLoaded] = useState(false);
  const [activityLoaded, setActivityLoaded] = useState(false);
  const [telemetryLoaded, setTelemetryLoaded] = useState(false);
  const [loadingStatsCompanyIds, setLoadingStatsCompanyIds] = useState<Record<string, boolean>>({});

  const loadedRef = useRef({
    companies: false,
    quotaRequests: false,
    users: false,
    plans: false,
    orders: false,
    notifications: false,
    activity: false,
  });
  const limitReqSeqRef = useRef(0);

  // Cross-view interaction state
  const [selectedCompany, setSelectedCompany] = useState<CompanyStats | null>(null);
  const [quotaModalData, setQuotaModalData] = useState<QuotaModalData | null>(null);
  const [isAuditTrailOpen, setIsAuditTrailOpen] = useState(false);

  // Unsaved draft protection across stateful settings views
  const [dirtyViews, setDirtyViews] = useState<Partial<Record<FounderMainView, boolean>>>({});
  const [pendingNavTarget, setPendingNavTarget] = useState<string | null>(null);

  const setViewDirty = useCallback((view: FounderMainView, dirty: boolean) => {
    setDirtyViews((prev) => {
      if (Boolean(prev[view]) === dirty) return prev;
      return { ...prev, [view]: dirty };
    });
  }, []);

  const handleContentDirty = useCallback(
    (dirty: boolean) => setViewDirty('content', dirty),
    [setViewDirty]
  );
  const handleSystemDirty = useCallback(
    (dirty: boolean) => setViewDirty('system', dirty),
    [setViewDirty]
  );
  const handleIdentityDirty = useCallback(
    (dirty: boolean) => setViewDirty('identity', dirty),
    [setViewDirty]
  );
  const handleVoucherDirty = useCallback(
    (dirty: boolean) => setViewDirty('voucher', dirty),
    [setViewDirty]
  );

  // Scoped loaders — each reads ONLY its own collection(s) and honors 5-min service TTL cache
  const ensureCompanies = useCallback(async (force = false) => {
    if (!force && loadedRef.current.companies) return;
    const companiesSnap = await erpService.getAllCompanies(force);
    setCompanies((prev) => {
      const prevById = new Map<string, CompanyStats>(prev.map((c) => [c.id, c]));
      return (companiesSnap || []).map((data: any) => {
        const existing = prevById.get(data.id);
        return {
          ...data,
          userCount: existing?.userCount,
          voucherCount: existing?.voucherCount,
          ledgerCount: existing?.ledgerCount,
          itemCount: existing?.itemCount,
          lastActivity: existing?.lastActivity,
          statsLoaded: existing?.statsLoaded,
          creatorEmail: existing?.creatorEmail,
        } as CompanyStats;
      });
    });
    loadedRef.current.companies = true;
  }, []);

  const ensureQuotaRequests = useCallback(async (force = false) => {
    if (!force && loadedRef.current.quotaRequests) return;
    const quotaData = await erpService.getQuotaResetRequests(force);
    setQuotaRequests(quotaData || []);
    loadedRef.current.quotaRequests = true;
  }, []);

  const ensureUsers = useCallback(async (force = false) => {
    if (!force && loadedRef.current.users) return;
    const usersSnap = await erpService.getAllUsers(force);
    setAllUsers(usersSnap || []);
    loadedRef.current.users = true;
    setUsersLoaded(true);
  }, []);

  const ensureLimitRequests = useCallback(async (force = false) => {
    const seq = ++limitReqSeqRef.current;
    const [limitReqsData, limitHistData] = await Promise.all([
      erpService.getLimitUpgradeRequests(undefined, force),
      erpService.getLimitUpgradeHistory(undefined, force),
    ]);
    if (seq !== limitReqSeqRef.current) return;
    setLimitUpgradeRequests((limitReqsData || []) as LimitUpgradeRequest[]);
    setLimitUpgradeHistory((limitHistData || []) as LimitUpgradeHistoryEntry[]);
  }, []);

  const ensurePlansAndOrders = useCallback(async (force = false) => {
    const [plansData, ordersData] = await Promise.all([
      force || !loadedRef.current.plans ? erpService.getSubscriptionPlans(force) : Promise.resolve(null),
      force || !loadedRef.current.orders ? erpService.getSubscriptionOrders(undefined, force) : Promise.resolve(null),
      ensureCompanies(force),
    ]);
    if (plansData !== null) {
      setSubscriptionPlans(plansData || []);
      loadedRef.current.plans = true;
    }
    if (ordersData !== null) {
      setSubscriptionOrders(ordersData || []);
      loadedRef.current.orders = true;
    }
  }, [ensureCompanies]);

  const ensureNotifications = useCallback(
    async (force = false) => {
      if (!force && loadedRef.current.notifications) return;
      const notificationsData = await erpService.getNotifications(
        currentUser?.uid || '',
        currentUser?.companyId || '',
        true,
        force
      );
      setNotifications(notificationsData || []);
      loadedRef.current.notifications = true;
      setNotificationsLoaded(true);
    },
    [currentUser?.uid, currentUser?.companyId]
  );

  const ensureActivity = useCallback(async (force = false) => {
    if (!force && loadedRef.current.activity) return;
    const activityData = await erpService.getActivityLogs(undefined, 50, force);
    setGlobalActivity(activityData || []);
    loadedRef.current.activity = true;
    setActivityLoaded(true);
  }, []);

  const ensureTelemetry = useCallback(
    async (force = false) => {
      await Promise.all([ensureCompanies(force), ensureQuotaRequests(force)]);
      setTelemetryLoaded(true);
    },
    [ensureCompanies, ensureQuotaRequests]
  );

  const ensureTargetingLists = useCallback(
    async (targetType: 'company' | 'user') => {
      try {
        if (targetType === 'company') {
          await ensureCompanies(false);
        } else {
          await ensureUsers(false);
        }
      } catch (err) {
        console.error('Error loading targeting list:', err);
      }
    },
    [ensureCompanies, ensureUsers]
  );

  // Lazy per-company stats loader (replaces the N+1 sweep of all companies on mount)
  const handleLoadCompanyStats = useCallback(
    async (companyId: string) => {
      setLoadingStatsCompanyIds((prev) => ({ ...prev, [companyId]: true }));
      try {
        const [vCount, lCount, iCount, lastActData] = await Promise.all([
          erpService.getCollectionCount('vouchers', companyId),
          erpService.getCollectionCount('ledgers', companyId),
          erpService.getCollectionCount('items', companyId),
          erpService.getActivityLogs(companyId, 1),
        ]);

        const computedUserCount = usersLoaded
          ? allUsers.filter((u: any) => u.companyId === companyId).length
          : undefined;

        setCompanies((prev) =>
          prev.map((c) => {
            if (c.id !== companyId) return c;
            const creatorId = c.createdBy || c.ownerId;
            const creatorUser =
              usersLoaded && creatorId ? allUsers.find((u: any) => u.uid === creatorId) : null;
            return {
              ...c,
              userCount: computedUserCount ?? c.userCount,
              voucherCount: vCount,
              ledgerCount: lCount,
              itemCount: iCount,
              lastActivity: lastActData?.[0] ?? null,
              statsLoaded: true,
              creatorEmail: creatorUser?.email || c.creatorEmail,
            };
          })
        );

        setSelectedCompany((prev) => {
          if (!prev || prev.id !== companyId) return prev;
          return {
            ...prev,
            userCount: computedUserCount ?? prev.userCount,
            voucherCount: vCount,
            ledgerCount: lCount,
            itemCount: iCount,
            lastActivity: lastActData?.[0] ?? null,
            statsLoaded: true,
          };
        });
      } catch (err) {
        console.error('Error loading company stats:', err);
        showNotification('Failed to load company usage counts', 'error');
      } finally {
        setLoadingStatsCompanyIds((prev) => ({ ...prev, [companyId]: false }));
      }
    },
    [allUsers, showNotification, usersLoaded]
  );

  const handleInspectCompany = useCallback(
    (company: CompanyStats) => {
      setSelectedCompany(company);
      if (!company.statsLoaded) {
        handleLoadCompanyStats(company.id).catch(() => {});
      }
      if (!loadedRef.current.plans) {
        erpService
          .getSubscriptionPlans(false)
          .then((plansData) => {
            setSubscriptionPlans(plansData || []);
            loadedRef.current.plans = true;
          })
          .catch(() => {});
      }
    },
    [handleLoadCompanyStats]
  );

  // Load ONLY the collections required by the active category sub-page
  useEffect(() => {
    if (!isSuperAdmin) {
      setInitialOverviewLoading(false);
      return;
    }

    let cancelled = false;
    const loadActiveCategory = async () => {
      const needsFetch =
        (activeView === 'overview' && (!loadedRef.current.companies || !loadedRef.current.quotaRequests)) ||
        (activeView === 'users' && (!loadedRef.current.users || !loadedRef.current.companies)) ||
        (activeView === 'plans' && (!loadedRef.current.plans || !loadedRef.current.orders));

      if (needsFetch && !loadedRef.current.companies && activeView === 'overview') {
        setInitialOverviewLoading(true);
      } else if (needsFetch) {
        setCategoryLoading(true);
      }

      try {
        if (activeView === 'overview') {
          await Promise.all([ensureCompanies(false), ensureQuotaRequests(false)]);
          if (!cancelled) setTelemetryLoaded(true);
        } else if (activeView === 'users') {
          await Promise.all([ensureUsers(false), ensureCompanies(false)]);
        } else if (activeView === 'plans') {
          await Promise.all([ensurePlansAndOrders(false), ensureLimitRequests(true)]);
        }
        // 'identity', 'content', 'system', 'observability' trigger 0 eager collection reads on switch;
        // their specific sub-tabs (menu, notifications, inquiries, activity, telemetry, errorLogs) load on demand.
      } catch (err) {
        console.error('Error loading Founder category:', activeView, err);
        if (!cancelled) showNotification('Failed to load category data', 'error');
      } finally {
        if (!cancelled) {
          setInitialOverviewLoading(false);
          setCategoryLoading(false);
        }
      }
    };

    loadActiveCategory();
    return () => {
      cancelled = true;
    };
  }, [
    isSuperAdmin,
    activeView,
    ensureCompanies,
    ensureQuotaRequests,
    ensureUsers,
    ensurePlansAndOrders,
    ensureLimitRequests,
    showNotification,
  ]);

  // Keep limit upgrade requests fresh while Founder is on the Billing/Plans view (0 extra onSnapshot listeners)
  useEffect(() => {
    if (!isSuperAdmin || activeView !== 'plans') return;

    const handleCacheUpdate = (evt: Event) => {
      const col = (evt as CustomEvent)?.detail?.collection;
      if (col === 'limit_upgrade_requests' || col === 'limit_upgrade_history') {
        ensureLimitRequests(true).catch(() => {});
      }
    };

    const triggerFreshLimitFetch = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (erpService.isQuotaCooldownActive()) return;
      ensureLimitRequests(true).catch(() => {});
    };

    window.addEventListener('erp:cache-updated', handleCacheUpdate);
    window.addEventListener('focus', triggerFreshLimitFetch);
    document.addEventListener('visibilitychange', triggerFreshLimitFetch);
    const interval = window.setInterval(triggerFreshLimitFetch, 15000);

    return () => {
      window.removeEventListener('erp:cache-updated', handleCacheUpdate);
      window.removeEventListener('focus', triggerFreshLimitFetch);
      document.removeEventListener('visibilitychange', triggerFreshLimitFetch);
      window.clearInterval(interval);
    };
  }, [isSuperAdmin, activeView, ensureLimitRequests]);

  const handleRefreshSection = useCallback(async () => {
    soundService.play('click');
    setRefreshing(true);
    try {
      if (activeView === 'overview') {
        await Promise.all([ensureCompanies(true), ensureQuotaRequests(true)]);
        setTelemetryLoaded(true);
      } else if (activeView === 'users') {
        await Promise.all([ensureUsers(true), ensureCompanies(true)]);
      } else if (activeView === 'plans') {
        await Promise.all([ensurePlansAndOrders(true), ensureLimitRequests(true)]);
      } else if (activeView === 'content') {
        if (contentSubTab === 'notifications') {
          await ensureNotifications(true);
        }
      } else if (activeView === 'observability') {
        if (observabilitySubTab === 'activity') {
          await ensureActivity(true);
        } else if (observabilitySubTab === 'telemetry') {
          await ensureTelemetry(true);
        }
      }
      showNotification('Section data refreshed.', 'info');
    } catch (error) {
      console.error('Error refreshing Founder section:', error);
      showNotification('Failed to refresh section data', 'error');
    } finally {
      setRefreshing(false);
    }
  }, [
    activeView,
    contentSubTab,
    observabilitySubTab,
    ensureCompanies,
    ensureQuotaRequests,
    ensureUsers,
    ensurePlansAndOrders,
    ensureLimitRequests,
    ensureNotifications,
    ensureActivity,
    ensureTelemetry,
    showNotification,
  ]);

  const handleSwitchCompany = useCallback(
    async (companyId: string) => {
      if (!currentUser?.uid) return;
      try {
        setRefreshing(true);
        await erpService.switchCompany(currentUser.uid, companyId);
        soundService.play('success');
        showNotification('Active workspace switched successfully', 'success');
      } catch (error) {
        console.error('Error switching company:', error);
        showNotification('Failed to switch company', 'error');
      } finally {
        setRefreshing(false);
      }
    },
    [currentUser?.uid, showNotification]
  );

  const handleDeleteCompany = useCallback(
    async (companyId: string) => {
      try {
        setRefreshing(true);
        await erpService.deleteCompany(companyId);

        const remainingCompanies = companies.filter((c) => c.id !== companyId);
        setCompanies(remainingCompanies);
        setSelectedCompany((prev) => (prev?.id === companyId ? null : prev));

        if (currentUser?.companyId === companyId && currentUser?.uid) {
          if (remainingCompanies.length > 0) {
            await erpService.switchCompany(currentUser.uid, remainingCompanies[0].id);
          } else {
            await erpService.switchCompany(currentUser.uid, 'placeholder');
          }
        }
        soundService.play('delete');
        showNotification('Company and associated records deleted', 'success');
      } catch (error) {
        console.error('Error deleting company:', error);
        showNotification('Failed to delete company', 'error');
      } finally {
        setRefreshing(false);
      }
    },
    [companies, currentUser?.companyId, currentUser?.uid, showNotification]
  );

  const navigateToPath = useCallback(
    (path: string, targetView?: FounderMainView) => {
      if (targetView && targetView === activeView && !path.includes(targetView)) return;
      soundService.play('click');
      if (targetView && targetView !== activeView && dirtyViews[activeView]) {
        setPendingNavTarget(path);
        return;
      }
      navigate(path);
    },
    [activeView, dirtyViews, navigate]
  );

  const requestCategorySwitch = useCallback(
    (target: FounderMainView) => {
      if (target === activeView) return;
      navigateToPath(`/founder/${target}`, target);
    },
    [activeView, navigateToPath]
  );

  const handleOpenQuotaModalFromTelemetry = useCallback(
    (company: CompanyStats) => {
      const pendingReq = quotaRequests.find(
        (r) => r.companyId === company.id && r.status === 'pending'
      );
      const currentLimit = company.quotaLimit ?? 40000;
      const currentUsed = company.quotaUsed ?? 0;
      const newLimit = currentLimit === -1 ? -1 : currentLimit + 10000;

      setQuotaModalData({
        isOpen: true,
        requestId: pendingReq?.id,
        companyId: company.id,
        companyName: company.name,
        requestedBy: pendingReq?.requestedBy,
        requestedByEmail: pendingReq?.requestedByEmail,
        currentLimit,
        currentUsed,
        newLimit,
        resetUsage: false,
      });

      requestCategorySwitch('overview');
    },
    [quotaRequests, requestCategorySwitch]
  );

  const handleSelectCompanyFromUsers = useCallback(
    (company: CompanyStats) => {
      handleInspectCompany(company);
      requestCategorySwitch('overview');
    },
    [handleInspectCompany, requestCategorySwitch]
  );

  const pendingQuotaCount = useMemo(
    () => quotaRequests.filter((r) => r.status === 'pending').length,
    [quotaRequests]
  );

  const pendingOrderCount = useMemo(
    () => subscriptionOrders.filter((o) => o.status === 'pending').length,
    [subscriptionOrders]
  );

  const [notifSyncTick, setNotifSyncTick] = useState(0);
  useEffect(() => {
    const handleNotifChanged = () => setNotifSyncTick((v) => v + 1);
    window.addEventListener('erp_notifications_changed', handleNotifChanged);
    return () => window.removeEventListener('erp_notifications_changed', handleNotifChanged);
  }, []);

  const draftNotificationCount = useMemo(() => {
    if (notificationsLoaded) {
      return notifications.filter((n) => n.status === 'draft').length;
    }
    if (!currentUser?.uid) return 0;
    try {
      const cacheKey = `cache_notifications_${currentUser.uid}_${currentUser.companyId || ''}_true`;
      const raw = localStorage.getItem(cacheKey);
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed) ? parsed : [];
      return list.filter((n: any) => n?.status === 'draft').length;
    } catch {
      return 0;
    }
  }, [notifications, notificationsLoaded, currentUser?.uid, currentUser?.companyId, notifSyncTick]);

  const navTabs: Array<{
    id: FounderMainView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    badgeTone?: 'amber' | 'rose';
    accent?: boolean;
  }> = [
    {
      id: 'overview',
      label: t('founderPanel.tab.overview'),
      icon: Building2,
      badge: pendingQuotaCount > 0 ? pendingQuotaCount : undefined,
      badgeTone: 'rose',
    },
    {
      id: 'identity',
      label: t('founderPanel.tab.identity'),
      icon: Palette,
      accent: true,
    },
    {
      id: 'plans',
      label: t('founderPanel.tab.plans'),
      icon: CreditCard,
      badge: pendingOrderCount > 0 ? pendingOrderCount : undefined,
      badgeTone: 'amber',
    },
    {
      id: 'content',
      label: t('founderPanel.tab.content'),
      icon: Globe,
      badge: draftNotificationCount > 0 ? draftNotificationCount : undefined,
      badgeTone: 'amber',
    },
    { id: 'users', label: t('founderPanel.tab.users'), icon: Users },
    { id: 'system', label: t('founderPanel.tab.system'), icon: Settings },
    { id: 'voucher', label: t('founderPanel.tab.voucher'), icon: Receipt },
    { id: 'observability', label: t('founderPanel.tab.observability'), icon: Activity },
    { id: 'uxMatrix', label: 'UX Matrix', icon: SlidersHorizontal, accent: true },
  ];

  if (initialOverviewLoading && !loadedRef.current.companies) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background/50 backdrop-blur-sm z-[100]">
        <Activity className="w-12 h-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background p-4">
        <div className="max-w-md w-full text-center space-y-4">
          <div className="w-16 h-16 bg-rose-500/10 rounded-full flex items-center justify-center mx-auto">
            <Shield className="w-8 h-8 text-rose-500" />
          </div>
          <h2 className="text-xl font-bold text-foreground uppercase tracking-widest">
            Access Denied
          </h2>
          <p className="text-xs text-gray-500 uppercase tracking-widest leading-relaxed">
            The Founder Panel is restricted to system administrators only.
          </p>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-2 bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest hover:opacity-90 transition-all shadow-sm rounded-lg"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col min-h-full transition-colors',
        uiStyle === 'UI/UX 2' && 'bg-slate-50'
      )}
    >
      {/* Fixed / Sticky Header Bar */}
      <div
        className={cn(
          'sticky top-0 bg-background/95 backdrop-blur-xl border-b border-border shadow-sm px-4 lg:px-6 py-2 z-40',
          uiStyle === 'UI/UX 2' && 'bg-white/95 border-blue-100 shadow-blue-500/5'
        )}
      >
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={cn(
                  'w-7 h-7 rounded-lg flex items-center justify-center border shrink-0',
                  uiStyle === 'UI/UX 2'
                    ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                    : 'bg-primary/10 text-primary border-primary/20'
                )}
              >
                <Shield className="w-3.5 h-3.5" />
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xs font-black uppercase tracking-widest text-foreground">
                  {t('founderPanel.title')}
                </h1>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 text-[9px] font-bold uppercase tracking-widest">
                  {appIdentity.appName}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {dirtyViews[activeView] && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-600 border border-amber-500/20 text-[10px] font-bold uppercase tracking-widest">
                  <AlertTriangle className="w-3 h-3" />
                  {t('founderPanel.unsavedDraft')}
                </span>
              )}
              <Link
                to="/founder-desk"
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-bold uppercase tracking-widest transition-all',
                  uiStyle === 'UI/UX 2'
                    ? 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                    : 'bg-card border-border text-foreground hover:bg-muted'
                )}
              >
                <FileText className="w-3.5 h-3.5 text-primary" />
                <span>{t('founderPanel.openDocsDesk')}</span>
                <ExternalLink className="w-3 h-3 opacity-60" />
              </Link>
              <button
                onClick={handleRefreshSection}
                disabled={refreshing}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-bold uppercase tracking-widest transition-all',
                  uiStyle === 'UI/UX 2'
                    ? 'bg-white border-blue-200 text-blue-700 hover:bg-blue-50'
                    : 'bg-card border-border text-foreground hover:bg-muted',
                  refreshing && 'opacity-60 cursor-wait'
                )}
              >
                <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin')} />
                {refreshing ? t('founderPanel.refreshingSection') : t('founderPanel.refreshSection')}
              </button>
            </div>
          </div>

          {/* 7 Category Sub-Page Navigation Bar */}
          <nav
            aria-label="Founder Panel Categories"
            className={cn(
              'flex flex-wrap items-center gap-1 p-0.5 rounded-lg border',
              uiStyle === 'UI/UX 2' ? 'bg-blue-50/80 border-blue-100' : 'bg-muted/60 border-border'
            )}
          >
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeView === tab.id;
              const isDirtyTab = Boolean(dirtyViews[tab.id]);

              return (
                <button
                  key={tab.id}
                  onClick={() => requestCategorySwitch(tab.id)}
                  className={cn(
                    'relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-widest transition-all whitespace-nowrap',
                    isActive
                      ? uiStyle === 'UI/UX 2'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : tab.accent
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'bg-background text-foreground shadow-sm border border-border/60'
                      : uiStyle === 'UI/UX 2'
                        ? 'text-blue-600/80 hover:text-blue-700 hover:bg-white/70'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background/50'
                  )}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {isDirtyTab && (
                    <span
                      title={t('founderPanel.unsavedDraft')}
                      className="w-2 h-2 rounded-full bg-amber-400 ring-2 ring-amber-400/30"
                    />
                  )}
                  {tab.badge !== undefined && (
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[9px] font-black leading-none',
                        tab.badgeTone === 'rose'
                          ? 'bg-rose-500 text-white'
                          : 'bg-amber-500 text-white'
                      )}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Scrollable Active Category Content */}
      <div className="flex-1 p-3 lg:p-4">
        {categoryLoading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-xs font-bold uppercase tracking-widest">
              {t('founderPanel.loadingCategory')}
            </p>
          </div>
        ) : (
          <>
            {activeView === 'overview' && (
              <FounderTenantsView
                companies={companies}
                setCompanies={setCompanies}
                allUsers={allUsers}
                usersLoaded={usersLoaded}
                loadingStatsCompanyIds={loadingStatsCompanyIds}
                quotaRequests={quotaRequests}
                subscriptionPlans={subscriptionPlans}
                currentUser={currentUser}
                selectedCompany={selectedCompany}
                setSelectedCompany={setSelectedCompany}
                quotaModalData={quotaModalData}
                setQuotaModalData={setQuotaModalData}
                onLoadCompanyStats={handleLoadCompanyStats}
                onInspectCompany={handleInspectCompany}
                onSwitchCompany={handleSwitchCompany}
                onDeleteCompany={handleDeleteCompany}
                onRefresh={handleRefreshSection}
                showNotification={showNotification}
                draftNotificationCount={draftNotificationCount}
                onOpenNotifications={() => navigate('/founder/content/notifications')}
              />
            )}

            {activeView === 'identity' && (
              <FounderAppBrandingView
                onDirtyChange={handleIdentityDirty}
                showNotification={showNotification}
              />
            )}

            {activeView === 'plans' && (
              <FounderBillingView
                subscriptionPlans={subscriptionPlans}
                subscriptionOrders={subscriptionOrders}
                companies={companies}
                limitUpgradeRequests={limitUpgradeRequests}
                limitUpgradeHistory={limitUpgradeHistory}
                currentUser={currentUser}
                onRefresh={handleRefreshSection}
                onRefreshLimitRequests={ensureLimitRequests}
                showNotification={showNotification}
              />
            )}

            {activeView === 'content' && (
              <FounderHeroAndCmsView
                notifications={notifications}
                notificationsLoaded={notificationsLoaded}
                onEnsureNotifications={ensureNotifications}
                companies={companies}
                allUsers={allUsers}
                onEnsureTargetingLists={ensureTargetingLists}
                currentUser={currentUser}
                activeSubTab={contentSubTab}
                onSubTabChange={(nextTab) =>
                  navigate(`/founder/content/${contentSectionSlug(nextTab)}`)
                }
                onRefresh={handleRefreshSection}
                onDirtyChange={handleContentDirty}
                showNotification={showNotification}
              />
            )}

            {activeView === 'users' && (
              <FounderUsersView
                allUsers={allUsers}
                setAllUsers={setAllUsers}
                companies={companies}
                currentUser={currentUser}
                onSwitchCompany={handleSwitchCompany}
                onSelectCompany={handleSelectCompanyFromUsers}
                onDeleteCompany={handleDeleteCompany}
                onRefresh={handleRefreshSection}
                showNotification={showNotification}
              />
            )}

            {activeView === 'system' && (
              <FounderSystemSettingsView
                currentUser={currentUser}
                activeSubTab={systemSubTab}
                onSubTabChange={(nextTab) => navigate(`/founder/system/${nextTab}`)}
                onDirtyChange={handleSystemDirty}
                onNavigateAppBranding={() => requestCategorySwitch('identity')}
                onNavigateVoucherSettings={() => requestCategorySwitch('voucher')}
                showNotification={showNotification}
              />
            )}

            {activeView === 'voucher' && (
              <FounderVoucherSettingsView
                onDirtyChange={handleVoucherDirty}
                showNotification={showNotification}
              />
            )}

            {activeView === 'observability' && (
              <FounderObservabilityView
                globalActivity={globalActivity}
                companies={companies}
                allUsers={allUsers}
                quotaRequests={quotaRequests}
                activeSubTab={observabilitySubTab}
                onSubTabChange={(nextTab) =>
                  navigate(`/founder/observability/${observabilitySectionSlug(nextTab)}`)
                }
                activityLoaded={activityLoaded}
                telemetryLoaded={telemetryLoaded}
                onEnsureActivity={ensureActivity}
                onEnsureTelemetry={ensureTelemetry}
                onOpenAuditTrail={() => setIsAuditTrailOpen(true)}
                onOpenQuotaModal={handleOpenQuotaModalFromTelemetry}
                showNotification={showNotification}
              />
            )}

            {activeView === 'uxMatrix' && (
              <FounderUXMatrixView showNotification={showNotification} />
            )}
          </>
        )}
      </div>

      {/* Audit Trail Modal */}
      <AuditTrailDetailView
        isOpen={isAuditTrailOpen}
        onClose={() => setIsAuditTrailOpen(false)}
      />

      {/* Unsaved Draft Protection Modal */}
      <AnimatePresence>
        {pendingNavTarget && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-card border border-border rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4"
            >
              <div className="flex items-center gap-3 text-amber-500">
                <AlertTriangle className="w-6 h-6 shrink-0" />
                <h3 className="text-base font-black uppercase tracking-wider text-foreground">
                  Unsaved Draft Changes
                </h3>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                You have unsaved edits in the current section. If you switch views now, your unsaved changes will be discarded.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setPendingNavTarget(null)}
                  className="px-4 py-2 rounded-lg border border-border text-[10px] font-bold uppercase tracking-widest text-foreground hover:bg-muted transition-colors"
                >
                  Stay &amp; Keep Editing
                </button>
                <button
                  onClick={() => {
                    const target = pendingNavTarget;
                    setViewDirty(activeView, false);
                    setPendingNavTarget(null);
                    navigate(target);
                  }}
                  className="px-4 py-2 rounded-lg bg-amber-500 text-white text-[10px] font-bold uppercase tracking-widest hover:bg-amber-600 transition-colors shadow-sm"
                >
                  Discard &amp; Switch View
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
