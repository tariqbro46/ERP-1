import React, { useState, useEffect, useMemo } from 'react';
import {
  Database,
  Clock,
  Eye,
  Edit2,
  Trash2,
  ShieldCheck,
  X,
  CheckCircle2,
  RotateCcw,
  Loader2,
  Sliders,
  Users,
  Layers,
  Activity,
  Search,
  Save,
  HardDrive,
  Info,
  Check,
  RefreshCw,
  Lock,
  ShieldAlert,
  AlertTriangle,
  Send,
} from 'lucide-react';
import { cn, getFirestoreDailyResetWindow } from '../lib/utils';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { erpService } from '../services/erpService';
import { QuotaResetRequestModal } from './QuotaResetRequestModal';
import { FirebaseUsageChart } from './FirebaseUsageChart';
import { UserProfile } from '../types';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { DEFAULT_APP_BRANDING } from '../constants/appIdentity';
import { EnterpriseModal } from './ui/EnterpriseModal';

interface QuotaDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  company: any;
}

type TabType = 'overview' | 'modules' | 'users' | 'operations';

export default function QuotaDashboardModal({
  isOpen,
  onClose,
  company,
}: QuotaDashboardModalProps) {
  const { isFounder, isSuperAdmin, isAdmin, user } = useAuth();
  const { t, language } = useLanguage();
  const { showNotification } = useNotification();
  const { appIdentity } = useSettings();
  const appDisplayName = appIdentity?.appName || DEFAULT_APP_BRANDING.appName;
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [countdown, setCountdown] = useState({ hours: 0, minutes: 0, seconds: 0 });
  const [showRequestModal, setShowRequestModal] = useState(false);

  const [showTimelineGraph, setShowTimelineGraph] = useState<boolean>(() => {
    try {
      return localStorage.getItem('erp_founder_show_timeline_graph') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleTimelineGraph = (val: boolean) => {
    setShowTimelineGraph(val);
    try {
      localStorage.setItem('erp_founder_show_timeline_graph', String(val));
    } catch {
      // ignore storage errors
    }
  };

  const [selectedLimit, setSelectedLimit] = useState<number | string>(
    company?.quotaLimit !== undefined ? company.quotaLimit : 10000
  );
  const [isSavingLimit, setIsSavingLimit] = useState(false);
  const [limitSaveSuccess, setLimitSaveSuccess] = useState(false);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingUserLimit, setEditingUserLimit] = useState<number | string>(10000);
  const [savingUserLimitId, setSavingUserLimitId] = useState<string | null>(null);
  const [userSaveSuccessId, setUserSaveSuccessId] = useState<string | null>(null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [isCooldownOrCached, setIsCooldownOrCached] = useState<boolean>(() =>
    erpService.isQuotaCooldownActive() || erpService.isQuotaExceeded(company?.id)
  );

  const resetWindow = useMemo(() => getFirestoreDailyResetWindow(new Date(nowMs)), [nowMs, isOpen]);
  const bstResetLabel = language === 'bn' ? resetWindow.bstTimeLabelBn : resetWindow.bstTimeLabelEn;

  useEffect(() => {
    if (isOpen) {
      setSelectedLimit(company?.quotaLimit !== undefined ? company.quotaLimit : 10000);
      setNowMs(Date.now());
      setIsOffline(typeof navigator !== 'undefined' ? !navigator.onLine : false);
      setIsCooldownOrCached(
        erpService.isQuotaCooldownActive() || erpService.isQuotaExceeded(company?.id)
      );
    }
  }, [isOpen, company?.quotaLimit, company?.id]);

  useEffect(() => {
    const syncStatus = () => {
      setIsOffline(typeof navigator !== 'undefined' ? !navigator.onLine : false);
      setIsCooldownOrCached(
        erpService.isQuotaCooldownActive() || erpService.isQuotaExceeded(company?.id)
      );
    };
    window.addEventListener('online', syncStatus);
    window.addEventListener('offline', syncStatus);
    window.addEventListener('erp_quota_cooldown_started', syncStatus);
    window.addEventListener('erp_quota_cooldown_cleared', syncStatus);
    window.addEventListener('company_quota_reset_success', syncStatus);
    return () => {
      window.removeEventListener('online', syncStatus);
      window.removeEventListener('offline', syncStatus);
      window.removeEventListener('erp_quota_cooldown_started', syncStatus);
      window.removeEventListener('erp_quota_cooldown_cleared', syncStatus);
      window.removeEventListener('company_quota_reset_success', syncStatus);
    };
  }, [company?.id]);

  useEffect(() => {
    if (!isOpen) return;

    const updateCountdown = () => {
      const now = new Date();
      setNowMs(now.getTime());
      const nextReset = getFirestoreDailyResetWindow(now).nextReset.getTime();
      const msLeft = nextReset - now.getTime();

      if (msLeft <= 0) {
        setCountdown({ hours: 24, minutes: 0, seconds: 0 });
      } else {
        const hours = Math.floor(msLeft / (1000 * 60 * 60));
        const minutes = Math.floor((msLeft % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((msLeft % (1000 * 60)) / 1000);
        setCountdown({ hours, minutes, seconds });
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [isOpen]);

  const loadUsers = async (forceRefresh = false) => {
    if (!company?.id) return;
    setLoadingUsers(true);
    try {
      const fetched = await erpService.getCompanyUsers(company.id, forceRefresh);
      setUsers(fetched || []);
    } catch (err) {
      console.error('Failed to load company users for quota modal:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  // Hydrate cached users with zero Firestore reads on modal open; fetch only when Team Usage tab is opened
  useEffect(() => {
    if (!isOpen || !company?.id) return;
    const cachedUsers = erpService.getCachedUsersSnapshot(company.id);
    if (cachedUsers && cachedUsers.length > 0) {
      setUsers(cachedUsers);
    }
    if (activeTab === 'users') {
      loadUsers(false);
    }
  }, [isOpen, company?.id, activeTab]);

  const isFounderAccount = (u: any) => {
    const email = (u?.email || '').toLowerCase().trim();
    const role = (u?.role || '').toLowerCase().trim();
    return u?.isFounder || role === 'founder' || email === 'sapientman46@gmail.com';
  };

  const visibleUsers = useMemo(() => {
    return isFounder ? users : users.filter((u) => !isFounderAccount(u));
  }, [users, isFounder]);

  const filteredUsers = useMemo(() => {
    if (!userSearch.trim()) return visibleUsers;
    const term = userSearch.toLowerCase();
    return visibleUsers.filter(
      (u) =>
        (u.displayName || '').toLowerCase().includes(term) ||
        ((u as any).name || '').toLowerCase().includes(term) ||
        (u.email || '').toLowerCase().includes(term) ||
        (u.role || '').toLowerCase().includes(term)
    );
  }, [visibleUsers, userSearch]);

  const teamStats = useMemo(() => {
    let totalTeamOps = 0;
    let topUser: { name: string; ops: number; role?: string } | null = null;
    visibleUsers.forEach((u) => {
      const ops = u.quotaUsed || 0;
      totalTeamOps += ops;
      if (!topUser || ops > topUser.ops) {
        topUser = {
          name: u.displayName || (u as any).name || u.email?.split('@')[0] || t('quotaDash.defaultUser'),
          ops,
          role: u.role || t('quotaDash.defaultRole'),
        };
      }
    });
    return { totalTeamOps, topUser };
  }, [visibleUsers, t]);

  const filteredTeamOps = useMemo(() => {
    return filteredUsers.reduce((acc, u) => acc + (u.quotaUsed || 0), 0);
  }, [filteredUsers]);

  const rawQuotaLimit = company?.quotaLimit !== undefined ? Number(company.quotaLimit) : 10000;
  const isUnlimited = rawQuotaLimit === -1;
  const quotaLimit = isUnlimited ? -1 : Math.max(0, Number.isFinite(rawQuotaLimit) ? rawQuotaLimit : 10000);
  const rawQuotaUsed = Math.max(0, Number(company?.quotaUsed) || 0);
  const quotaUsed = isUnlimited
    ? rawQuotaUsed
    : quotaLimit > 0
      ? Math.min(quotaLimit, rawQuotaUsed)
      : rawQuotaUsed;
  const qWrites = company?.quotaWrites || 0;
  const qDeletes = company?.quotaDeletes || 0;
  const qReads = Math.max(
    company?.quotaReads || 0,
    rawQuotaUsed > (company?.quotaReads || 0) + qWrites + qDeletes
      ? rawQuotaUsed - (qWrites + qDeletes)
      : company?.quotaReads || 0
  );

  const pctUsed = isUnlimited
    ? 0
    : quotaLimit <= 0
      ? quotaUsed > 0
        ? 100
        : 0
      : Math.min(100, Math.max(0, Math.round((quotaUsed / quotaLimit) * 100)));
  const remainingOps = isUnlimited
    ? t('quotaDash.unlimited')
    : Math.max(0, quotaLimit - quotaUsed).toLocaleString();

  const totalOps = qReads + qWrites + qDeletes;
  const rPct = totalOps === 0 ? 0 : Math.round((qReads / totalOps) * 100);
  const wPct = totalOps === 0 ? 0 : Math.round((qWrites / totalOps) * 100);
  const dPct = totalOps === 0 ? 0 : Math.max(0, 100 - rPct - wPct);

  const cachedCounts = useMemo(() => {
    const readArray = (key: string): any[] => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
        if (parsed && Array.isArray(parsed.data)) return parsed.data;
        return [];
      } catch {
        return [];
      }
    };
    const readCount = (key: string) => readArray(key).length;

    const countCachedVouchers = (companyId?: string) => {
      if (!companyId) return 0;
      const seenIds = new Set<string>();
      let unkeyedCount = 0;

      const addEntries = (arr: any[]) => {
        arr.forEach((entry) => {
          const id = entry?.id ? String(entry.id) : '';
          if (id) {
            seenIds.add(id);
          } else if (entry && typeof entry === 'object') {
            unkeyedCount += 1;
          }
        });
      };

      addEntries(readArray(`col_cache_vouchers_${companyId}`));
      addEntries(readArray(`swr_dashboard_recent_vouchers_${companyId}`));

      try {
        const rangePrefix = `vouchers_range_${companyId}_`;
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(rangePrefix)) {
            addEntries(readArray(k));
          }
        }
      } catch {}

      const arrayCount = seenIds.size + unkeyedCount;
      if (arrayCount > 0) return arrayCount;

      try {
        const countRaw = localStorage.getItem(`cache_count_vouchers_${companyId}`);
        if (countRaw) {
          const parsedCount = JSON.parse(countRaw);
          if (parsedCount && typeof parsedCount.count === 'number' && parsedCount.count > 0) {
            return parsedCount.count;
          }
        }
      } catch {}

      return 0;
    };

    const vouchers = countCachedVouchers(company?.id);
    const ledgers = company?.id ? readCount(`col_cache_ledgers_${company.id}`) : 0;
    const items = company?.id ? readCount(`col_cache_items_${company.id}`) : 0;
    return { vouchers, ledgers, items, total: vouchers + ledgers + items };
  }, [company?.id, isOpen]);

  const cacheHitRate = useMemo(() => {
    const estimatedSaved = cachedCounts.total * 3;
    const totalRequests = totalOps + estimatedSaved;
    if (totalRequests === 0) return 0;
    return Math.min(99, Math.round((estimatedSaved / totalRequests) * 100));
  }, [totalOps, cachedCounts]);

  const handleSaveCompanyLimit = async () => {
    if (!company?.id) return;
    setIsSavingLimit(true);
    setLimitSaveSuccess(false);
    try {
      const num = Number(selectedLimit);
      await erpService.updateCompanyQuotaLimit(company.id, num);
      setLimitSaveSuccess(true);
      showNotification(t('quotaDash.companyLimitUpdated'), 'success');
      setTimeout(() => setLimitSaveSuccess(false), 2500);
    } catch {
      showNotification(t('quotaDash.companyLimitFailed'), 'error');
    } finally {
      setIsSavingLimit(false);
    }
  };

  const handleSaveUserLimit = async (userId: string) => {
    setSavingUserLimitId(userId);
    setUserSaveSuccessId(null);
    try {
      const num = Number(editingUserLimit);
      await erpService.updateUserQuotaLimit(userId, num, company?.id);
      setUserSaveSuccessId(userId);
      setUsers((prev) => prev.map((u) => (u.uid === userId ? { ...u, quotaLimit: num } : u)));
      setEditingUserId(null);
      showNotification(t('quotaDash.userLimitUpdated'), 'success');
      setTimeout(() => setUserSaveSuccessId(null), 2500);
    } catch {
      showNotification(t('quotaDash.userLimitFailed'), 'error');
    } finally {
      setSavingUserLimitId(null);
    }
  };

  const [isConfirmResetModalOpen, setIsConfirmResetModalOpen] = useState(false);
  const [isSubmittingReset, setIsSubmittingReset] = useState(false);
  const [resetFeedbackMsg, setResetFeedbackMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleOpenResetDialog = () => {
    if (!isFounder) {
      setShowRequestModal(true);
      return;
    }
    setResetFeedbackMsg(null);
    setIsConfirmResetModalOpen(true);
  };

  const handleExecuteResetAction = async () => {
    if (!company?.id) return;
    if (!isFounder) {
      setIsConfirmResetModalOpen(false);
      setShowRequestModal(true);
      return;
    }

    setIsSubmittingReset(true);
    setResetFeedbackMsg(null);

    try {
      await erpService.resetQuotaNow(company.id);
      setUsers((prev) => prev.map((u) => ({ ...u, quotaUsed: 0 })));
      setResetFeedbackMsg({
        type: 'success',
        text: t('quotaDash.resetSuccessMsg'),
      });
      setTimeout(() => {
        setIsConfirmResetModalOpen(false);
        onClose();
      }, 800);
    } catch (err) {
      console.error('Error executing quota reset action:', err);
      setResetFeedbackMsg({
        type: 'error',
        text: t('quotaDash.resetErrorMsg'),
      });
    } finally {
      setIsSubmittingReset(false);
    }
  };

  const canManageTeam = Boolean(isFounder || isSuperAdmin || isAdmin);
  const statusBadgeText = isOffline
    ? t('quotaDash.offlineBadge')
    : isCooldownOrCached
      ? t('quotaDash.cachedBadge')
      : t('quotaDash.liveBadge');
  const statusBadgeClass = isOffline
    ? 'text-slate-600 dark:text-slate-300 bg-slate-500/10 border-slate-500/20'
    : isCooldownOrCached
      ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
      : 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20';

  return (
    <>
      <EnterpriseModal
        id="quota-dashboard-overlay"
        isOpen={isOpen}
        onClose={onClose}
        size="2xl"
        className="max-w-5xl"
        title={
          <span className="flex items-center gap-2">
            <span>{t('quotaDash.title')}</span>
            <span className={cn('text-[10px] border px-2 py-0.5 rounded font-mono font-semibold', statusBadgeClass)}>
              {statusBadgeText}
            </span>
          </span>
        }
        subtitle={`${company?.name || t('quotaDash.defaultWorkspace')} · ${t('quotaDash.resetTimeLabel', { time: bstResetLabel })}`}
        icon={<Database className="w-4 h-4 text-primary" />}
        bodyClassName="p-0 flex flex-col min-h-0 overflow-hidden"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span>{t('quotaDash.zeroScanProtection')}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-muted hover:bg-muted/80 text-foreground text-xs font-bold rounded-lg border border-border transition-colors cursor-pointer"
            >
              {t('common.close')}
            </button>
          </div>
        }
      >
        {/* Sticky Tab Navigation */}
        <div className="sticky top-0 z-10 flex items-center gap-1 px-5 sm:px-6 pt-3 border-b border-border bg-muted/30 shrink-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-all cursor-pointer whitespace-nowrap',
              activeTab === 'overview'
                ? 'bg-card text-primary border-t-2 border-primary shadow-xs'
                : 'text-muted-foreground hover:text-foreground hover:bg-card/50'
            )}
          >
            <Activity className="w-4 h-4" />
            <span>{t('quotaDash.tabOverview')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('modules')}
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-all cursor-pointer whitespace-nowrap',
              activeTab === 'modules'
                ? 'bg-card text-primary border-t-2 border-primary shadow-xs'
                : 'text-muted-foreground hover:text-foreground hover:bg-card/50'
            )}
          >
            <Layers className="w-4 h-4" />
            <span>{t('quotaDash.tabModules')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-all cursor-pointer whitespace-nowrap',
              activeTab === 'users'
                ? 'bg-card text-primary border-t-2 border-primary shadow-xs'
                : 'text-muted-foreground hover:text-foreground hover:bg-card/50'
            )}
          >
            <Users className="w-4 h-4" />
            <span>{t('quotaDash.tabUsers')}</span>
            {visibleUsers.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 bg-muted text-foreground rounded font-mono font-medium">
                {visibleUsers.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('operations')}
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-all cursor-pointer whitespace-nowrap',
              activeTab === 'operations'
                ? 'bg-card text-primary border-t-2 border-primary shadow-xs'
                : 'text-muted-foreground hover:text-foreground hover:bg-card/50'
            )}
          >
            <Sliders className="w-4 h-4" />
            <span>{t('quotaDash.tabOperations')}</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 sm:p-6 space-y-6 overflow-y-auto flex-1 no-scrollbar bg-background/50">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="bg-muted/40 border border-border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-lg shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-foreground">
                      {t('quotaDash.autoResetTitle')}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t('quotaDash.autoResetDesc', { time: bstResetLabel })}
                    </p>
                  </div>
                </div>

                <div className="flex items-center sm:text-right gap-2 sm:gap-1.5 sm:flex-col shrink-0">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                    {t('quotaDash.nextResetIn')}
                  </span>
                  <span className="text-base font-mono font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-md border border-amber-500/20">
                    {String(countdown.hours).padStart(2, '0')}:
                    {String(countdown.minutes).padStart(2, '0')}:
                    {String(countdown.seconds).padStart(2, '0')}
                  </span>
                </div>
              </div>

              <div className="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        {t('quotaDash.currentDayTotal')}
                      </span>
                      {isUnlimited ? (
                        <span className="text-[10px] font-bold text-primary bg-primary/10 px-2.5 py-0.5 rounded border border-primary/20">
                          {t('quotaDash.unlimitedActive')}
                        </span>
                      ) : (
                        <span
                          className={cn(
                            'text-[10px] font-bold px-2 py-0.5 rounded border font-mono',
                            pctUsed >= 90
                              ? 'text-rose-500 bg-rose-500/10 border-rose-500/20'
                              : pctUsed >= 75
                                ? 'text-amber-500 bg-amber-500/10 border-amber-500/20'
                                : 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20'
                          )}
                        >
                          {t('quotaDash.pctExhausted', { pct: String(pctUsed) })}
                        </span>
                      )}
                    </div>
                    <div className="text-3xl font-bold font-mono text-foreground mt-1">
                      {quotaUsed.toLocaleString()}{' '}
                      <span className="text-sm font-normal text-muted-foreground font-sans">
                        / {isUnlimited ? `∞ ${t('quotaDash.unlimited')}` : `${quotaLimit.toLocaleString()} ${t('quotaDash.opsUnit')}`}
                      </span>
                    </div>
                  </div>

                  <div className="text-left sm:text-right text-xs font-mono text-muted-foreground bg-muted/50 p-2.5 rounded-lg border border-border">
                    <div>
                      {t('quotaDash.remainingQuota')}{' '}
                      <span className="font-bold text-foreground">
                        {remainingOps} {isUnlimited ? '' : t('quotaDash.opsUnit')}
                      </span>
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">
                      {t('quotaDash.realtimeMeter')}
                    </div>
                  </div>
                </div>

                <div className="w-full bg-muted border border-border h-3.5 rounded-full overflow-hidden p-0.5 relative">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-700',
                      isUnlimited
                        ? 'bg-gradient-to-r from-indigo-500 via-primary to-teal-400'
                        : pctUsed >= 90
                          ? 'bg-gradient-to-r from-orange-500 to-rose-600'
                          : pctUsed >= 75
                            ? 'bg-gradient-to-r from-yellow-500 to-orange-500'
                            : 'bg-gradient-to-r from-emerald-500 to-teal-500'
                    )}
                    style={{ width: isUnlimited ? '100%' : `${pctUsed}%` }}
                  />
                </div>
              </div>

              {isFounder && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-card border border-border rounded-xl shadow-xs">
                  <div className="flex items-center gap-2.5">
                    <Activity className="w-4 h-4 text-primary shrink-0" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-foreground">
                          {t('quotaDash.timelineGraphTitle')}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-primary/10 text-primary border border-primary/20">
                          {t('quotaDash.founderFeature')}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {t('quotaDash.timelineGraphDesc')}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleTimelineGraph(!showTimelineGraph)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 border transition-all cursor-pointer shadow-xs self-start sm:self-auto shrink-0',
                      showTimelineGraph
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-muted hover:bg-muted/80 text-foreground border-border'
                    )}
                  >
                    <span
                      className={cn(
                        'w-2 h-2 rounded-full',
                        showTimelineGraph ? 'bg-white' : 'bg-slate-400'
                      )}
                    />
                    <span>
                      {showTimelineGraph ? t('quotaDash.timelineOn') : t('quotaDash.timelineOff')}
                    </span>
                  </button>
                </div>
              )}

              {showTimelineGraph && (
                <FirebaseUsageChart
                  reads={qReads}
                  writes={qWrites}
                  deletes={qDeletes}
                  quotaLimit={quotaLimit}
                  isFounder={isFounder}
                  quotaHourly={company?.quotaHourly}
                />
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-card border border-border p-4 rounded-xl shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-lg text-blue-500">
                      <Eye className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-mono font-bold text-blue-500 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                      {rPct}%
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-foreground">{t('quotaDash.docReads')}</p>
                    <p className="text-[11px] text-muted-foreground">{t('quotaDash.docReadsDesc')}</p>
                  </div>
                  <div className="pt-2 border-t border-border flex items-baseline justify-between">
                    <span className="text-lg font-bold font-mono text-foreground">
                      {qReads.toLocaleString()}
                    </span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {t('quotaDash.readsLower')}
                    </span>
                  </div>
                </div>

                <div className="bg-card border border-border p-4 rounded-xl shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-500">
                      <Edit2 className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-mono font-bold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                      {wPct}%
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-foreground">{t('quotaDash.docWrites')}</p>
                    <p className="text-[11px] text-muted-foreground">{t('quotaDash.docWritesDesc')}</p>
                  </div>
                  <div className="pt-2 border-t border-border flex items-baseline justify-between">
                    <span className="text-lg font-bold font-mono text-foreground">
                      {qWrites.toLocaleString()}
                    </span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {t('quotaDash.writesLower')}
                    </span>
                  </div>
                </div>

                <div className="bg-card border border-border p-4 rounded-xl shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="p-2.5 bg-rose-500/10 border border-rose-500/20 rounded-lg text-rose-500">
                      <Trash2 className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-mono font-bold text-rose-500 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
                      {dPct}%
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-foreground">{t('quotaDash.docDeletes')}</p>
                    <p className="text-[11px] text-muted-foreground">{t('quotaDash.docDeletesDesc')}</p>
                  </div>
                  <div className="pt-2 border-t border-border flex items-baseline justify-between">
                    <span className="text-lg font-bold font-mono text-foreground">
                      {qDeletes.toLocaleString()}
                    </span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {t('quotaDash.deletesLower')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-card border border-border p-4 rounded-xl shadow-xs space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                  <span>{t('quotaDash.opsDistribution')}</span>
                  <span className="text-[11px] font-mono text-muted-foreground">
                    {t('quotaDash.totalLabel', { count: totalOps.toLocaleString() })}
                  </span>
                </div>

                <div className="w-full bg-muted h-3 rounded-full overflow-hidden flex">
                  <div
                    className="h-full bg-blue-500 transition-all duration-500"
                    style={{ width: `${rPct}%` }}
                    title={`${t('quotaDash.reads')}: ${rPct}%`}
                  />
                  <div
                    className="h-full bg-emerald-500 transition-all duration-500"
                    style={{ width: `${wPct}%` }}
                    title={`${t('quotaDash.writes')}: ${wPct}%`}
                  />
                  <div
                    className="h-full bg-rose-500 transition-all duration-500"
                    style={{ width: `${dPct}%` }}
                    title={`${t('quotaDash.deletes')}: ${dPct}%`}
                  />
                </div>

                <div className="flex items-center justify-between pt-1 text-xs font-mono text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                    <span>
                      {t('quotaDash.reads')}: {rPct}%
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    <span>
                      {t('quotaDash.writes')}: {wPct}%
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                    <span>
                      {t('quotaDash.deletes')}: {dPct}%
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-card border border-primary/20 rounded-xl p-5 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-primary" />
                    <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                      {t('quotaDash.swrCacheTitle')}
                    </h3>
                  </div>
                  <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded border border-emerald-500/20">
                    {t('quotaDash.cacheHitRatio', { rate: String(cacheHitRate) })}
                  </span>
                </div>

                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t('quotaDash.swrCacheDesc', { appName: appDisplayName })}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-border">
                  <div className="p-3 bg-muted/40 rounded-lg border border-border">
                    <span className="text-[10px] text-muted-foreground font-semibold uppercase block">
                      {t('quotaDash.cachedVouchers')}
                    </span>
                    <span className="text-sm font-mono font-bold text-foreground">
                      {cachedCounts.vouchers}
                    </span>
                  </div>
                  <div className="p-3 bg-muted/40 rounded-lg border border-border">
                    <span className="text-[10px] text-muted-foreground font-semibold uppercase block">
                      {t('quotaDash.cachedLedgers')}
                    </span>
                    <span className="text-sm font-mono font-bold text-foreground">
                      {cachedCounts.ledgers}
                    </span>
                  </div>
                  <div className="p-3 bg-muted/40 rounded-lg border border-border">
                    <span className="text-[10px] text-muted-foreground font-semibold uppercase block">
                      {t('quotaDash.cachedItems')}
                    </span>
                    <span className="text-sm font-mono font-bold text-foreground">
                      {cachedCounts.items}
                    </span>
                  </div>
                  <div className="p-3 bg-muted/40 rounded-lg border border-border">
                    <span className="text-[10px] text-muted-foreground font-semibold uppercase block">
                      {t('quotaDash.preventedReads')}
                    </span>
                    <span className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      ~{(cachedCounts.total * 3).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'modules' && (() => {
            const weights = [
              cachedCounts.vouchers || 0,
              cachedCounts.items || 0,
              cachedCounts.ledgers || 0,
              visibleUsers.length || 0,
            ];
            const weightSum = weights.reduce((acc, val) => acc + val, 0);
            let pcts = [0, 0, 0, 0];
            if (totalOps > 0 && weightSum > 0) {
              pcts = weights.map((w) => Math.round((w / weightSum) * 100));
              const diff = 100 - pcts.reduce((a, b) => a + b, 0);
              if (diff !== 0) {
                const maxIdx = weights.indexOf(Math.max(...weights));
                pcts[maxIdx] = Math.max(0, pcts[maxIdx] + diff);
              }
            }
            const [voucherPct, stockPct, ledgerPct, systemPct] = pcts;

            return (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-foreground tracking-tight">
                      {t('quotaDash.moduleDistTitle')}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {t('quotaDash.moduleDistSubtitle')}
                    </p>
                  </div>
                  <span className="text-xs font-mono font-bold text-primary bg-primary/10 px-2.5 py-1 rounded border border-primary/20">
                    {t('quotaDash.totalOpsBadge', { count: totalOps.toLocaleString() })}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-card border border-border p-5 rounded-xl shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-primary" />
                        {t('quotaDash.modVouchers')}
                      </span>
                      <span className="text-xs font-mono font-bold text-primary">
                        {t('quotaDash.pctTraffic', { pct: String(voucherPct) })}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{t('quotaDash.modVouchersDesc')}</p>
                    <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                      <div className="bg-primary h-full rounded-full" style={{ width: `${voucherPct}%` }} />
                    </div>
                    <div className="flex justify-between items-center text-xs font-mono text-muted-foreground pt-1">
                      <span>
                        {t('quotaDash.inMemoryVouchers', { count: String(cachedCounts.vouchers) })}
                      </span>
                      <span>{t('quotaDash.writeFreqHigh')}</span>
                    </div>
                  </div>

                  <div className="bg-card border border-border p-5 rounded-xl shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                        {t('quotaDash.modStock')}
                      </span>
                      <span className="text-xs font-mono font-bold text-emerald-500">
                        {t('quotaDash.pctTraffic', { pct: String(stockPct) })}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{t('quotaDash.modStockDesc')}</p>
                    <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                      <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${stockPct}%` }} />
                    </div>
                    <div className="flex justify-between items-center text-xs font-mono text-muted-foreground pt-1">
                      <span>{t('quotaDash.masterItems', { count: String(cachedCounts.items) })}</span>
                      <span>{t('quotaDash.workloadMedium')}</span>
                    </div>
                  </div>

                  <div className="bg-card border border-border p-5 rounded-xl shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                        {t('quotaDash.modLedgers')}
                      </span>
                      <span className="text-xs font-mono font-bold text-amber-500">
                        {t('quotaDash.pctTraffic', { pct: String(ledgerPct) })}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{t('quotaDash.modLedgersDesc')}</p>
                    <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                      <div className="bg-amber-500 h-full rounded-full" style={{ width: `${ledgerPct}%` }} />
                    </div>
                    <div className="flex justify-between items-center text-xs font-mono text-muted-foreground pt-1">
                      <span>
                        {t('quotaDash.accountHeads', { count: String(cachedCounts.ledgers) })}
                      </span>
                      <span>{t('quotaDash.strategyPreAgg')}</span>
                    </div>
                  </div>

                  <div className="bg-card border border-border p-5 rounded-xl shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                        {t('quotaDash.modSystem')}
                      </span>
                      <span className="text-xs font-mono font-bold text-purple-500">
                        {t('quotaDash.pctTraffic', { pct: String(systemPct) })}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{t('quotaDash.modSystemDesc')}</p>
                    <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                      <div className="bg-purple-500 h-full rounded-full" style={{ width: `${systemPct}%` }} />
                    </div>
                    <div className="flex justify-between items-center text-xs font-mono text-muted-foreground pt-1">
                      <span>{t('quotaDash.companyUsersCount', { count: String(visibleUsers.length) })}</span>
                      <span>{t('quotaDash.zeroScanActive')}</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-muted/40 border border-border rounded-xl text-xs text-muted-foreground flex items-start gap-3">
                  <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-foreground">{t('quotaDash.zeroScanRuleTitle')}</span>{' '}
                    {t('quotaDash.zeroScanRuleDesc')}
                  </div>
                </div>
              </div>
            );
          })()}

          {activeTab === 'users' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground tracking-tight">
                    {t('quotaDash.teamTitle')}
                  </h3>
                  <p className="text-xs text-muted-foreground">{t('quotaDash.teamSubtitle')}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadUsers(true)}
                    disabled={loadingUsers}
                    className="p-1.5 px-2.5 bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg border border-border text-xs flex items-center gap-1 cursor-pointer transition-colors"
                    title={t('quotaDash.refreshTitle')}
                  >
                    <RefreshCw
                      className={cn('w-3.5 h-3.5', loadingUsers && 'animate-spin text-primary')}
                    />
                    <span className="text-[11px] font-semibold">{t('common.refresh')}</span>
                  </button>
                  <div className="relative">
                    <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder={t('quotaDash.searchUsersPlaceholder')}
                      className="bg-background border border-border rounded-lg pl-9 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary w-full sm:w-60 font-sans"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 bg-card border border-border rounded-xl shadow-xs">
                  <div className="flex items-center justify-between text-muted-foreground text-xs mb-1">
                    <span className="font-semibold">{t('quotaDash.totalTeamMembers')}</span>
                    <Users className="w-4 h-4 text-primary" />
                  </div>
                  <div className="text-lg font-bold text-foreground font-mono">
                    {visibleUsers.length}{' '}
                    <span className="text-xs text-muted-foreground font-sans font-normal">
                      {t('quotaDash.activeStaff')}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    {t('quotaDash.assignedCompany')}
                  </div>
                </div>

                <div className="p-3.5 bg-card border border-border rounded-xl shadow-xs">
                  <div className="flex items-center justify-between text-muted-foreground text-xs mb-1">
                    <span className="font-semibold">{t('quotaDash.teamTotalUsage')}</span>
                    <Activity className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                    {teamStats.totalTeamOps.toLocaleString()}{' '}
                    <span className="text-xs text-muted-foreground font-sans font-normal">
                      {t('quotaDash.opsUnit')}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    {t('quotaDash.combinedToday')}
                  </div>
                </div>

                <div className="p-3.5 bg-card border border-border rounded-xl shadow-xs">
                  <div className="flex items-center justify-between text-muted-foreground text-xs mb-1">
                    <span className="font-semibold">{t('quotaDash.topContributor')}</span>
                    <HardDrive className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-sm font-bold text-foreground truncate">
                    {teamStats.topUser && teamStats.topUser.ops > 0
                      ? teamStats.topUser.name
                      : t('quotaDash.noOpsRecorded')}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                    {teamStats.topUser && teamStats.topUser.ops > 0
                      ? t('quotaDash.opsConsumed', { count: teamStats.topUser.ops.toLocaleString() })
                      : t('quotaDash.allMembersZero')}
                  </div>
                </div>
              </div>

              {loadingUsers ? (
                <div className="py-12 flex flex-col items-center justify-center text-muted-foreground gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-primary" />
                  <span className="text-xs font-mono">{t('quotaDash.loadingUsers')}</span>
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground border border-dashed border-border rounded-xl">
                  <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-xs">{t('quotaDash.noUsersFound')}</p>
                </div>
              ) : (
                <div className="border border-border rounded-xl overflow-hidden bg-card shadow-xs">
                  <div className="max-h-72 overflow-y-auto no-scrollbar">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-muted/95 backdrop-blur-xs border-b border-border z-10 text-[10px] uppercase font-mono text-muted-foreground">
                        <tr>
                          <th className="py-3 px-4 text-center w-12 align-middle">#</th>
                          <th className="py-3 px-4 min-w-[170px] align-middle">
                            {t('quotaDash.colMember')}
                          </th>
                          <th className="py-3 px-4 min-w-[200px] align-middle">
                            {t('quotaDash.colUsage')}
                          </th>
                          <th className="py-3 px-4 text-right min-w-[120px] align-middle">
                            {t('quotaDash.colDailyLimit')}
                          </th>
                          <th className="py-3 px-4 text-center min-w-[90px] align-middle">
                            {t('quotaDash.colStatus')}
                          </th>
                          {canManageTeam && (
                            <th className="py-3 px-4 text-right min-w-[110px] align-middle">
                              {t('quotaDash.colAction')}
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border font-mono">
                        {filteredUsers.map((u, idx) => {
                          const rawULimit = u.quotaLimit !== undefined ? Number(u.quotaLimit) : 10000;
                          const isUserUnlimited = rawULimit === -1;
                          const uLimit = isUserUnlimited
                            ? -1
                            : Math.max(0, Number.isFinite(rawULimit) ? rawULimit : 10000);
                          const uUsed = u.quotaUsed || 0;
                          const uPct = isUserUnlimited
                            ? 0
                            : uLimit <= 0
                              ? uUsed > 0
                                ? 100
                                : 0
                              : Math.min(100, Math.max(0, Math.round((uUsed / uLimit) * 100)));
                          const isEditing = editingUserId === u.uid;
                          const isSavingThis = savingUserLimitId === u.uid;
                          const isSuccessThis = userSaveSuccessId === u.uid;

                          return (
                            <tr key={u.uid} className="hover:bg-muted/40 transition-colors">
                              <td className="py-2.5 px-4 text-center text-muted-foreground font-sans align-middle">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-4 align-middle">
                                <div className="flex flex-col justify-center">
                                  <span className="font-semibold text-foreground font-sans">
                                    {u.displayName || (u as any).name || t('quotaDash.defaultUser')}
                                  </span>
                                  <span className="text-[10px] text-muted-foreground">
                                    {u.email} · {u.role || t('quotaDash.defaultRole')}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 px-4 align-middle">
                                <div className="flex flex-col justify-center">
                                  <div className="flex items-center justify-between text-xs mb-1">
                                    <span className="font-bold text-foreground text-sm font-mono">
                                      {uUsed.toLocaleString()}{' '}
                                      <span className="text-[10px] text-muted-foreground font-sans font-normal">
                                        {t('quotaDash.opsUnit')}
                                      </span>
                                    </span>
                                    <span className="text-[10px] font-mono text-muted-foreground font-semibold">
                                      {isUserUnlimited ? t('quotaDash.unlimited') : `${uPct}%`}
                                    </span>
                                  </div>
                                  <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                                    <div
                                      style={{
                                        width: `${
                                          isUserUnlimited
                                            ? Math.min(100, Math.max(6, (uUsed / 10000) * 100))
                                            : uPct
                                        }%`,
                                      }}
                                      className={cn(
                                        'h-full rounded-full transition-all duration-300',
                                        uPct >= 90
                                          ? 'bg-rose-500'
                                          : uPct >= 75
                                            ? 'bg-amber-500'
                                            : 'bg-emerald-500'
                                      )}
                                    />
                                  </div>
                                  <span className="text-[10px] text-muted-foreground mt-0.5 block font-sans">
                                    {isUserUnlimited
                                      ? t('quotaDash.unlimitedCeiling')
                                      : t('quotaDash.usedOfLimit', {
                                          used: uUsed.toLocaleString(),
                                          limit: uLimit.toLocaleString(),
                                        })}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 px-4 text-right align-middle">
                                {isEditing ? (
                                  <div className="flex items-center justify-end gap-1">
                                    <input
                                      type="number"
                                      value={editingUserLimit}
                                      onChange={(e) =>
                                        setEditingUserLimit(
                                          e.target.value === '' ? '' : Number(e.target.value)
                                        )
                                      }
                                      placeholder="-1"
                                      className="w-24 bg-background border border-primary rounded px-2 py-1 text-xs text-foreground font-mono text-right focus:outline-none shadow-xs"
                                      autoFocus
                                    />
                                  </div>
                                ) : (
                                  <span
                                    className={cn(
                                      'font-semibold',
                                      isUserUnlimited ? 'text-primary' : 'text-foreground'
                                    )}
                                  >
                                    {isUserUnlimited
                                      ? `∞ ${t('quotaDash.unlimited')}`
                                      : `${uLimit.toLocaleString()} ${t('quotaDash.opsUnit')}`}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-center align-middle">
                                {isUserUnlimited ? (
                                  <span className="text-[10px] px-2 py-0.5 rounded font-sans font-bold bg-primary/10 text-primary border border-primary/20">
                                    {t('quotaDash.unlimited')}
                                  </span>
                                ) : (
                                  <span
                                    className={cn(
                                      'text-[10px] px-2 py-0.5 rounded font-sans font-medium',
                                      uPct >= 90
                                        ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                                        : uPct >= 75
                                          ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                                          : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                    )}
                                  >
                                    {t('quotaDash.pctUsedBadge', { pct: String(uPct) })}
                                  </span>
                                )}
                              </td>
                              {canManageTeam && (
                                <td className="py-2.5 px-4 text-right font-sans align-middle">
                                  {isEditing ? (
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isSavingThis || editingUserLimit === ''}
                                        onClick={() => handleSaveUserLimit(u.uid)}
                                        className="p-1 px-2.5 bg-primary hover:opacity-90 text-primary-foreground rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 shadow-xs"
                                        title={t('common.save')}
                                      >
                                        {isSavingThis ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Save className="w-3 h-3" />
                                        )}
                                        <span>{t('common.save')}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingUserId(null)}
                                        className="p-1 px-2 bg-muted hover:bg-muted/80 text-muted-foreground rounded text-[10px] cursor-pointer"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-end gap-1">
                                      {isSuccessThis && (
                                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5 mr-1 font-medium">
                                          <Check className="w-3 h-3" /> {t('quotaDash.saved')}
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingUserId(u.uid);
                                          setEditingUserLimit(
                                            u.quotaLimit !== undefined ? u.quotaLimit : 10000
                                          );
                                        }}
                                        className="p-1 px-2.5 text-primary hover:bg-primary/10 rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer border border-primary/20 transition-colors"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                        <span>{t('quotaDash.editLimit')}</span>
                                      </button>
                                    </div>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="sticky bottom-0 z-10 bg-muted/95 backdrop-blur-xs border-t border-border font-mono text-xs">
                        <tr>
                          <td className="py-2.5 px-4 text-center font-bold text-muted-foreground align-middle">
                            Σ
                          </td>
                          <td className="py-2.5 px-4 font-sans font-bold text-foreground align-middle">
                            {t('quotaDash.teamSummaryTotal', { count: String(filteredUsers.length) })}
                          </td>
                          <td className="py-2.5 px-4 font-bold text-emerald-600 dark:text-emerald-400 align-middle">
                            {filteredTeamOps.toLocaleString()} {t('quotaDash.opsUnit')}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-foreground align-middle">
                            {isUnlimited
                              ? `∞ ${t('quotaDash.unlimited')}`
                              : `${quotaLimit.toLocaleString()} ${t('quotaDash.opsUnit')}`}
                          </td>
                          <td className="py-2.5 px-4 text-center font-bold text-muted-foreground align-middle">
                            {isUnlimited ? '∞' : `${pctUsed}%`}
                          </td>
                          {canManageTeam && <td className="py-2.5 px-4 align-middle" />}
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'operations' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground tracking-tight flex items-center gap-2 flex-wrap">
                    <span>{t('quotaDash.tabOperations')}</span>
                    {isFounder ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        {t('quotaDash.founderAuthorized')}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-muted text-muted-foreground border border-border flex items-center gap-1">
                        <Lock className="w-3 h-3 text-amber-500" />
                        {t('quotaDash.restrictedControl')}
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t('quotaDash.operationsSubtitle')}
                  </p>
                </div>
              </div>

              <div className="space-y-5">
                <div className="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-primary" />
                      {t('quotaDash.configureCeiling')}
                    </span>
                    <div className="flex items-center gap-2">
                      {!isFounder && (
                        <span className="text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 flex items-center gap-1">
                          <Lock className="w-2.5 h-2.5" /> {t('quotaDash.founderOnlySetting')}
                        </span>
                      )}
                      <span className="text-xs font-mono font-bold text-primary bg-primary/10 px-2.5 py-0.5 rounded border border-primary/20">
                        {t('quotaDash.currentCeiling', {
                          val: isUnlimited
                            ? `∞ ${t('quotaDash.unlimited')}`
                            : `${quotaLimit.toLocaleString()} ${t('quotaDash.opsUnit')}`,
                        })}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider block">
                        {t('quotaDash.quickPresets')}
                      </span>
                      {!isFounder && (
                        <span className="text-[10px] text-muted-foreground italic">
                          {t('quotaDash.readOnlyNonFounder')}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {[5000, 10000, 20000, 25000, 50000, -1].map((val) => (
                        <button
                          key={val}
                          type="button"
                          disabled={!isFounder}
                          onClick={() => isFounder && setSelectedLimit(val)}
                          title={!isFounder ? t('quotaDash.founderModifyTooltip') : undefined}
                          className={cn(
                            'px-3 py-2 rounded-lg text-xs font-mono font-semibold border transition-all text-center',
                            isFounder ? 'cursor-pointer' : 'cursor-not-allowed opacity-60',
                            Number(selectedLimit) === val
                              ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                              : 'bg-muted/40 text-foreground border-border hover:border-foreground/30 hover:bg-muted'
                          )}
                        >
                          {val === -1 ? `∞ ${t('quotaDash.unlimited')}` : `${val / 1000}k ${t('quotaDash.opsUnit')}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider block mb-1.5">
                      {t('quotaDash.customLimitLabel')}
                    </span>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="number"
                        disabled={!isFounder}
                        readOnly={!isFounder}
                        value={selectedLimit}
                        onChange={(e) =>
                          isFounder &&
                          setSelectedLimit(e.target.value === '' ? '' : Number(e.target.value))
                        }
                        placeholder="20000 / -1"
                        className={cn(
                          'flex-1 border rounded-lg px-3 py-2 text-xs font-mono shadow-xs focus:outline-none',
                          isFounder
                            ? 'bg-background border-border text-foreground focus:border-primary'
                            : 'bg-muted/60 border-border text-muted-foreground cursor-not-allowed'
                        )}
                      />
                      {isFounder ? (
                        <button
                          type="button"
                          disabled={isSavingLimit || selectedLimit === ''}
                          onClick={handleSaveCompanyLimit}
                          className="px-5 py-2 bg-primary hover:opacity-90 disabled:opacity-50 text-primary-foreground text-xs font-bold rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
                        >
                          {isSavingLimit ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : limitSaveSuccess ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )}
                          <span>
                            {limitSaveSuccess ? t('quotaDash.savedSuccess') : t('quotaDash.saveLimit')}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="px-5 py-2 bg-muted text-muted-foreground border border-border text-xs font-bold rounded-lg flex items-center justify-center gap-2 cursor-not-allowed opacity-75 shadow-xs"
                        >
                          <Lock className="w-3.5 h-3.5 text-amber-500" />
                          <span>{t('quotaDash.lockedFounderOnly')}</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-2">
                      {isFounder ? t('quotaDash.founderSaveHint') : t('quotaDash.nonFounderLimitHint')}
                    </p>
                  </div>
                </div>

                <div className="bg-card border border-border rounded-xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {isFounder ? (
                        <RotateCcw className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-amber-500" />
                      )}
                      <span className="text-xs font-bold text-foreground">
                        {isFounder ? t('quotaDash.instantResetTitle') : t('quotaDash.requestResetTitle')}
                      </span>
                      {isFounder ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                          {t('quotaDash.directFounderAccess')}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                          {t('quotaDash.requiresFounderApproval')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {isFounder ? t('quotaDash.instantResetDesc') : t('quotaDash.requestResetDesc')}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenResetDialog}
                    className={cn(
                      'px-4 py-2 text-xs font-bold rounded-lg flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0 shadow-xs',
                      isFounder
                        ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                        : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                    )}
                  >
                    {isFounder ? <RotateCcw className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                    <span>
                      {isFounder ? t('quotaDash.resetToZeroBtn') : t('quotaDash.requestResetBtn')}
                    </span>
                  </button>
                </div>

                {isFounder && (
                  <div className="bg-card border border-border rounded-xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <Activity className="w-4 h-4 text-primary" />
                        <span className="text-xs font-bold text-foreground">
                          {t('quotaDash.timelineDisplayTitle')}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary/10 text-primary border border-primary/20">
                          {t('quotaDash.founderFeature')}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {t('quotaDash.timelineDisplayDesc')}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleTimelineGraph(!showTimelineGraph)}
                      className={cn(
                        'px-4 py-2 text-xs font-bold rounded-lg flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0 shadow-xs',
                        showTimelineGraph
                          ? 'bg-primary text-primary-foreground border border-primary'
                          : 'bg-muted hover:bg-muted/80 text-foreground border border-border'
                      )}
                    >
                      <span
                        className={cn(
                          'w-2 h-2 rounded-full',
                          showTimelineGraph ? 'bg-white' : 'bg-slate-400'
                        )}
                      />
                      <span>
                        {showTimelineGraph ? t('quotaDash.graphActive') : t('quotaDash.graphInactive')}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </EnterpriseModal>

      {/* Stacked Confirmation Modal for Quota Reset */}
      <EnterpriseModal
        isOpen={isConfirmResetModalOpen}
        onClose={() => !isSubmittingReset && setIsConfirmResetModalOpen(false)}
        size="md"
        className="max-w-xl"
        closeOnBackdropClick={!isSubmittingReset}
        closeOnEsc={!isSubmittingReset}
        hideCloseButton={isSubmittingReset}
        title={isFounder ? t('quotaDash.confirmInstantTitle') : t('quotaDash.confirmRequestTitle')}
        subtitle={
          isFounder ? t('quotaDash.confirmInstantSubtitle') : t('quotaDash.confirmRequestSubtitle')
        }
        icon={
          isFounder ? (
            <RotateCcw className="w-4 h-4 text-emerald-500" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          )
        }
        footer={
          <div className="w-full flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={isSubmittingReset}
              onClick={() => setIsConfirmResetModalOpen(false)}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-muted hover:bg-muted/80 text-foreground border border-border transition-colors cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={isSubmittingReset}
              onClick={handleExecuteResetAction}
              className={cn(
                'px-5 py-2 rounded-lg text-xs font-bold text-white flex items-center gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-60',
                isFounder ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'
              )}
            >
              {isSubmittingReset ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t('quotaDash.processing')}</span>
                </>
              ) : isFounder ? (
                <>
                  <RotateCcw className="w-4 h-4" />
                  <span>{t('quotaDash.confirmResetYes')}</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>{t('quotaDash.confirmSubmitRequest')}</span>
                </>
              )}
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div
            className={cn(
              'p-4 rounded-xl border leading-relaxed',
              isFounder
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-950 dark:text-emerald-100'
                : 'bg-muted/50 border-border text-foreground'
            )}
          >
            <p>{isFounder ? t('quotaDash.directResetNotice') : t('quotaDash.approvalPolicyNotice')}</p>
          </div>

          <div className="bg-muted/40 rounded-xl p-3.5 border border-border space-y-2">
            <div className="flex justify-between items-center text-xs">
              <span className="text-muted-foreground font-medium">{t('quotaDash.companyNameLabel')}</span>
              <span className="font-semibold text-foreground">
                {company?.name || t('quotaDash.defaultWorkspace')}
              </span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-muted-foreground font-medium">{t('quotaDash.currentUsageLabel')}</span>
              <span className="font-mono font-bold text-foreground">
                {quotaUsed.toLocaleString()} / {isUnlimited ? '∞' : quotaLimit.toLocaleString()}{' '}
                {t('quotaDash.opsUnit')} ({pctUsed}%)
              </span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-muted-foreground font-medium">{t('quotaDash.requestedByLabel')}</span>
              <span className="font-semibold text-foreground">
                {user?.displayName || user?.email || t('quotaDash.authorizedMember')}
              </span>
            </div>
            <div className="flex justify-between items-center text-xs pt-1 border-t border-border/60">
              <span className="text-muted-foreground font-medium">{t('quotaDash.actionLabel')}</span>
              <span className="font-semibold text-primary">{t('quotaDash.actionResetDesc')}</span>
            </div>
          </div>

          {resetFeedbackMsg && (
            <div
              className={cn(
                'p-3 rounded-lg text-xs font-medium flex items-center gap-2',
                resetFeedbackMsg.type === 'success'
                  ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                  : 'bg-rose-500/10 text-rose-600 border border-rose-500/20'
              )}
            >
              {resetFeedbackMsg.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{resetFeedbackMsg.text}</span>
            </div>
          )}
        </div>
      </EnterpriseModal>

      <QuotaResetRequestModal
        isOpen={showRequestModal}
        onClose={() => setShowRequestModal(false)}
        companyName={company?.name || t('quotaDash.defaultWorkspace')}
      />
    </>
  );
}
