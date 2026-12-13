import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth, Profile, UserRole } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Users, Shield, ShieldCheck, ShieldAlert, Loader2, Search, UserPlus, Trash2, Key } from 'lucide-react';
import { cn, formatNumber } from '../lib/utils';
import { erpService } from '../services/erpService';
import { useSubscription } from '../hooks/useSubscription';
import { APP_FEATURES } from '../constants/features';
import { useNotification } from '../contexts/NotificationContext';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { SkeletonLoader } from './SkeletonLoader';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { UsersWorkbench } from './users/UsersWorkbench';
import {
  DEFAULT_USERS_UI_CONFIG,
  UsersConfigModal,
  UsersUiConfig,
} from './users/UsersConfigModal';

const isFounderAccount = (p: Partial<Profile>) =>
  p.role === 'Founder' || p.email?.toLowerCase().trim() === 'sapientman46@gmail.com';

export const UserManagement: React.FC = () => {
  const { isAdmin, isSuperAdmin, user, company, rolePermissions } = useAuth();
  const settings = useSettings();
  const { uiStyle, usersPageUiStyle, appFeatures, baseCurrencySymbol } = settings;
  const { t } = useLanguage();
  const { checkLimit, isFeatureEnabled, isUnlimitedLimit } = useSubscription();
  const { showNotification } = useNotification();

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'users' | 'permissions'>('users');
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  // Confirmation modal targets
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);
  const deleteConfirmBtnRef = useRef<HTMLButtonElement>(null);
  const resetConfirmBtnRef = useRef<HTMLButtonElement>(null);

  // Workbench Config
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const configStorageKey = `users_workbench_cfg_${user?.uid || 'anon'}`;
  const [uiConfig, setUiConfig] = useState<UsersUiConfig>(() => {
    try {
      const raw = localStorage.getItem(configStorageKey);
      return raw ? { ...DEFAULT_USERS_UI_CONFIG, ...JSON.parse(raw) } : DEFAULT_USERS_UI_CONFIG;
    } catch {
      return DEFAULT_USERS_UI_CONFIG;
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(configStorageKey);
      setUiConfig(raw ? { ...DEFAULT_USERS_UI_CONFIG, ...JSON.parse(raw) } : DEFAULT_USERS_UI_CONFIG);
    } catch {
      setUiConfig(DEFAULT_USERS_UI_CONFIG);
    }
  }, [configStorageKey]);

  const handleSaveConfig = (next: UsersUiConfig) => {
    setUiConfig(next);
    try {
      localStorage.setItem(configStorageKey, JSON.stringify(next));
    } catch {}
  };

  const featureCategories = useMemo(
    () => (appFeatures && appFeatures.length > 0 ? appFeatures : APP_FEATURES),
    [appFeatures]
  );

  const isFeatureSubscribed = useCallback(
    (feature: { id: string; subscriptionFeatureId?: string }) => {
      if (!feature.subscriptionFeatureId) return true;
      return isFeatureEnabled(feature.id) || isFeatureEnabled(feature.subscriptionFeatureId);
    },
    [isFeatureEnabled]
  );

  // Permissions State
  const [localRolePermissions, setLocalRolePermissions] = useState<Record<string, string[]>>({});
  const [savingPermissions, setSavingPermissions] = useState(false);

  useEffect(() => {
    if (rolePermissions) {
      setLocalRolePermissions(rolePermissions);
    } else {
      setLocalRolePermissions({
        Staff: ['acc_reports_view', 'inv_reports_view'],
        'Marketing Manager': ['acc_reports_view', 'inv_reports_view', 'inv_reports_stock', 'acc_reports_sales'],
        Manager: ['acc_masters_create', 'acc_vouchers_create', 'acc_reports_view', 'acc_reports_financial', 'inv_masters_create', 'inv_vouchers_create', 'inv_reports_view'],
        Admin: featureCategories.flatMap((cat) => cat.features.map((f) => f.id)),
      });
    }
  }, [rolePermissions, featureCategories]);

  // Add User Form
  const [newUser, setNewUser] = useState({
    email: '',
    password: '',
    displayName: '',
    role: 'Staff' as UserRole,
    target_amount: 0,
    quotaLimit: 10000,
  });
  const [addLoading, setAddLoading] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const fetchProfiles = useCallback(
    async (forceRefresh = false) => {
      if (!user?.companyId) return;
      setLoading(true);
      try {
        const data = await erpService.getCompanyUsers(user.companyId, forceRefresh);
        const safeProfiles = (data || []).filter((p) => !isFounderAccount(p));
        setProfiles(safeProfiles as Profile[]);
      } catch (err) {
        console.error('Error fetching profiles:', err);
      } finally {
        setLoading(false);
      }
    },
    [user?.companyId]
  );

  useEffect(() => {
    if (user?.companyId) {
      fetchProfiles(false);
    }
  }, [user?.companyId, fetchProfiles]);

  const updateRole = async (uid: string, newRole: UserRole) => {
    if (uid === user?.uid) {
      showNotification(t('usersWb.selfRoleWarning'), 'warning');
      return;
    }

    if (!checkLimit('rolePermissions')) {
      return;
    }

    setUpdatingId(uid);
    try {
      await erpService.updateUserRole(uid, newRole, user?.companyId);
      setProfiles((prev) => prev.map((p) => (p.uid === uid ? { ...p, role: newRole } : p)));
      showNotification(t('usersWb.roleUpdated', { role: newRole }), 'success');
    } catch (err) {
      console.error('Error updating role:', err);
      showNotification(t('usersWb.roleUpdateFailed'), 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleTargetUpdate = async (
    uid: string,
    val: number,
    prevVal: number,
    revertInput: () => void
  ) => {
    try {
      await erpService.updateTargetAmount(uid, val, user?.companyId);
      setProfiles((prev) => prev.map((p) => (p.uid === uid ? { ...p, target_amount: val } : p)));
      showNotification(t('usersWb.targetUpdated'), 'success');
    } catch (err) {
      console.error('Error updating target:', err);
      setProfiles((prev) => prev.map((p) => (p.uid === uid ? { ...p, target_amount: prevVal } : p)));
      revertInput();
      showNotification(t('usersWb.targetUpdateFailed'), 'error');
    }
  };

  const handleQuotaUpdate = async (
    uid: string,
    val: number,
    prevVal: number,
    revertInput: () => void
  ) => {
    try {
      await erpService.updateUserQuotaLimit(uid, val, user?.companyId);
      setProfiles((prev) => prev.map((p) => (p.uid === uid ? { ...p, quotaLimit: val } : p)));
      showNotification(t('usersWb.quotaUpdated'), 'success');
    } catch (err) {
      console.error('Error updating quota limit:', err);
      setProfiles((prev) => prev.map((p) => (p.uid === uid ? { ...p, quotaLimit: prevVal } : p)));
      revertInput();
      showNotification(t('usersWb.quotaUpdateFailed'), 'error');
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    if (!user?.companyId) return;

    if (newUser.password.length < 6) {
      setAddError(t('usersWb.passwordMinLength'));
      return;
    }

    setAddLoading(true);
    try {
      if (!isUnlimitedLimit('users')) {
        const count = await erpService.getCollectionCount('users', user.companyId);
        if (!checkLimit('users', count)) {
          setAddLoading(false);
          return;
        }
      }

      const res = await erpService.adminAddUser({
        ...newUser,
        companyId: user.companyId,
      });
      setShowAddModal(false);
      setNewUser({ email: '', password: '', displayName: '', role: 'Staff', target_amount: 0, quotaLimit: 10000 });
      if (res?.user && !isFounderAccount(res.user)) {
        setProfiles((prev) => [...prev, res.user as Profile]);
      } else {
        await fetchProfiles(true);
      }
      showNotification(t('usersWb.userAdded'), 'success');
    } catch (err: any) {
      setAddError(err.message || 'Failed to add user');
    } finally {
      setAddLoading(false);
    }
  };

  const requestDeleteUser = (profile: Profile) => {
    if (profile.uid === user?.uid) {
      showNotification(t('usersWb.selfDeleteWarning'), 'warning');
      return;
    }
    setDeleteTarget(profile);
  };

  const executeDeleteUser = useCallback(async () => {
    if (!deleteTarget || deletingUser) return;
    const uid = deleteTarget.uid;
    setDeletingUser(true);
    setUpdatingId(uid);
    try {
      await erpService.adminDeleteUser(uid, user?.companyId);
      setProfiles((prev) => prev.filter((p) => p.uid !== uid));
      showNotification(t('usersWb.userDeleted'), 'success');
      setDeleteTarget(null);
    } catch (err: any) {
      console.error('Detailed delete error:', err);
      try {
        const errInfo = JSON.parse(err.message);
        showNotification(`${errInfo.error || 'Permission Denied'}`, 'error');
      } catch {
        showNotification(`${err.message || 'Unknown error'}`, 'error');
      }
    } finally {
      setUpdatingId(null);
      setDeletingUser(false);
    }
  }, [deleteTarget, deletingUser, showNotification, t, user?.companyId]);

  const requestResetPassword = (profile: Profile) => {
    if (!profile.email) {
      showNotification(t('usersWb.missingEmail'), 'warning');
      return;
    }
    setResetTarget(profile);
  };

  const executeResetPassword = useCallback(async () => {
    if (!resetTarget || !resetTarget.email || resettingId) return;
    const { uid, email } = resetTarget;
    setResettingId(uid);
    try {
      await erpService.adminResetPassword(uid, email);
      showNotification(t('usersWb.resetSent', { email }), 'success');
      setResetTarget(null);
    } catch (err: any) {
      console.error('Password reset error:', err);
      showNotification(`${err.message || 'Failed to send reset email'}`, 'error');
    } finally {
      setResettingId(null);
    }
  }, [resetTarget, resettingId, showNotification, t]);

  useEffect(() => {
    if (!deleteTarget) return;
    const raf = requestAnimationFrame(() => {
      deleteConfirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !deletingUser) {
        e.preventDefault();
        executeDeleteUser();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [deleteTarget, deletingUser, executeDeleteUser]);

  useEffect(() => {
    if (!resetTarget) return;
    const raf = requestAnimationFrame(() => {
      resetConfirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !resettingId) {
        e.preventDefault();
        executeResetPassword();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [resetTarget, resettingId, executeResetPassword]);

  const handleSavePermissions = async () => {
    if (!user?.companyId) return;

    if (!checkLimit('rolePermissions')) {
      return;
    }

    setSavingPermissions(true);
    try {
      await erpService.updateRolePermissions(user.companyId, localRolePermissions);
      showNotification(t('usersWb.permissionsSaved'), 'success');
    } catch (err) {
      console.error('Error saving permissions:', err);
      showNotification(t('usersWb.permissionsFailed'), 'error');
    } finally {
      setSavingPermissions(false);
    }
  };

  const togglePermission = (role: string, featureId: string) => {
    setLocalRolePermissions((prev) => {
      const current = prev[role] || [];
      if (current.includes(featureId)) {
        return { ...prev, [role]: current.filter((id) => id !== featureId) };
      } else {
        return { ...prev, [role]: [...current, featureId] };
      }
    });
  };

  const filteredProfiles = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return profiles.filter((p) => {
      if (isFounderAccount(p)) return false;
      const matchesSearch =
        !q ||
        p.displayName?.toLowerCase().includes(q) ||
        p.email?.toLowerCase().includes(q) ||
        p.role?.toLowerCase().includes(q);
      const matchesRole = roleFilter === 'All' || p.role === roleFilter;
      return matchesSearch && matchesRole;
    });
  }, [profiles, searchTerm, roleFilter]);

  const currency = baseCurrencySymbol || '৳';

  // Exports
  const exportSubtitle = [
    roleFilter === 'All' ? t('usersWb.roleFilterAll') : `${t('usersWb.colRole')}: ${roleFilter}`,
    `${t('usersWb.totalUsers')}: ${filteredProfiles.length}`,
  ].join(' | ');

  const buildUsersPrintHtml = () =>
    buildReportPrintHtml({
      title: t('usersWb.exportTitle'),
      subtitle: exportSubtitle,
      settings,
      company,
      summaryCards: [
        { label: t('usersWb.totalUsers'), value: String(filteredProfiles.length) },
        {
          label: t('usersWb.totalSalesTarget'),
          value: `${currency} ${formatNumber(
            filteredProfiles.reduce((s, p) => s + (Number(p.target_amount) || 0), 0)
          )}`,
        },
        {
          label: t('usersWb.unlimitedQuotaUsers'),
          value: String(filteredProfiles.filter((p) => Number(p.quotaLimit) === -1).length),
        },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '6%' },
            { label: t('usersWb.colUser'), align: 'left', width: '32%' },
            { label: t('usersWb.colRole'), align: 'center', width: '16%' },
            { label: t('usersWb.colSalesTarget'), align: 'right', width: '16%' },
            { label: t('usersWb.colDailyQuota'), align: 'center', width: '15%' },
            { label: t('usersWb.colQuotaUsed'), align: 'right', width: '15%' },
          ],
          rows: filteredProfiles.map((p, idx) => ({
            cells: [
              String(idx + 1),
              `${p.displayName || t('usersWb.noName')} (${p.email || '—'})`,
              p.role || 'Staff',
              `${currency} ${formatNumber(Number(p.target_amount) || 0)}`,
              Number(p.quotaLimit) === -1
                ? t('usersWb.unlimitedBadge')
                : `${Number(p.quotaLimit ?? 10000).toLocaleString()} ${t('usersWb.opsUnit')}`,
              `${Number((p as any).quotaUsed || 0).toLocaleString()} ${t('usersWb.opsUnit')}`,
            ],
          })),
        },
      ],
    });

  const handlePrint = () => executePrint(buildUsersPrintHtml());

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('usersWb.exportTitle'),
      subtitle: exportSubtitle,
      fileName: 'Users_Access_Directory',
      htmlContent: buildUsersPrintHtml(),
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    const colUser = t('usersWb.fullName');
    const colEmail = t('usersWb.emailAddress');
    const colRole = t('usersWb.colRole');
    const colTarget = t('usersWb.colSalesTarget');
    const colQuota = t('usersWb.colDailyQuota');
    const colUsed = t('usersWb.colQuotaUsed');
    const headers = ['#', colUser, colEmail, colRole, colTarget, colQuota, colUsed];
    const rows = filteredProfiles.map((p, idx) => ({
      '#': idx + 1,
      [colUser]: p.displayName || t('usersWb.noName'),
      [colEmail]: p.email || '—',
      [colRole]: p.role || 'Staff',
      [colTarget]: Number(p.target_amount) || 0,
      [colQuota]: Number(p.quotaLimit) === -1 ? t('usersWb.unlimitedBadge') : Number(p.quotaLimit ?? 10000),
      [colUsed]: Number((p as any).quotaUsed) || 0,
    }));
    exportStructuredExcel({
      fileName: 'Users_Access_Directory',
      sheetName: 'Users',
      title: t('usersWb.exportTitle'),
      subtitle: exportSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const totalTarget = filteredProfiles.reduce((s, p) => s + (Number(p.target_amount) || 0), 0);
    shareReportViaEmail({
      title: t('usersWb.exportTitle'),
      subtitle: exportSubtitle,
      settings,
      company,
      summaryLines: [
        `${t('usersWb.totalUsers')}: ${filteredProfiles.length}`,
        `${t('usersWb.totalSalesTarget')}: ${currency} ${formatNumber(totalTarget)}`,
      ],
    });
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setRoleFilter('All');
  };

  if (!isAdmin) {
    return (
      <div className="p-10 text-foreground font-mono">
        <h2 className="text-xl mb-4">{t('usersWb.accessDeniedTitle')}</h2>
        <p className="text-gray-500">{t('usersWb.accessDeniedDesc')}</p>
      </div>
    );
  }

  return (
    <>
      {usersPageUiStyle === 'workbench' ? (
        <UsersWorkbench
          profiles={profiles}
          filteredProfiles={filteredProfiles}
          currentUserId={user?.uid}
          isSuperAdmin={isSuperAdmin}
          loading={loading}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          roleFilter={roleFilter}
          onRoleFilterChange={setRoleFilter}
          updatingId={updatingId}
          resettingId={resettingId}
          savingPermissions={savingPermissions}
          localRolePermissions={localRolePermissions}
          featureCategories={featureCategories}
          isFeatureEnabled={(fid) => {
            const catFeat = featureCategories.flatMap((c) => c.features).find((f) => f.id === fid);
            return catFeat ? isFeatureSubscribed(catFeat) : isFeatureEnabled(fid);
          }}
          baseCurrencySymbol={currency}
          uiConfig={uiConfig}
          isModalOpen={showAddModal || configModalOpen || Boolean(deleteTarget) || Boolean(resetTarget)}
          onOpenConfig={() => setConfigModalOpen(true)}
          onOpenAddModal={() => setShowAddModal(true)}
          onRefresh={() => fetchProfiles(true)}
          onResetFilters={handleResetFilters}
          onRoleChange={updateRole}
          onTargetUpdate={handleTargetUpdate}
          onQuotaUpdate={handleQuotaUpdate}
          onRequestResetPassword={requestResetPassword}
          onRequestDeleteUser={requestDeleteUser}
          onTogglePermission={togglePermission}
          onSavePermissions={handleSavePermissions}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleDownloadExcel}
          onEmailReport={handleEmailReport}
        />
      ) : (
        <div className={cn('flex flex-col min-h-full transition-colors', uiStyle === 'UI/UX 2' && 'bg-slate-50')}>
          <div className="sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-border shadow-sm px-4 lg:px-8 py-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center justify-between w-full lg:w-auto gap-4">
                <h1
                  className={cn(
                    'text-xl lg:text-2xl font-bold tracking-tight flex items-center gap-3',
                    uiStyle === 'UI/UX 2' ? 'text-blue-600' : 'text-foreground'
                  )}
                >
                  <Users className={cn('w-6 h-6', uiStyle === 'UI/UX 2' ? 'text-blue-600' : 'text-amber-500')} />
                  {t('nav.userManagement')}
                </h1>

                <div className="flex bg-foreground/5 p-1 rounded-lg">
                  <button
                    onClick={() => setActiveTab('users')}
                    className={cn(
                      'px-3 py-1 lg:px-4 lg:py-1.5 text-[9px] lg:text-[10px] uppercase tracking-widest font-bold rounded-md transition-all',
                      activeTab === 'users' ? 'bg-background text-foreground shadow-sm' : 'text-gray-500 hover:text-foreground'
                    )}
                  >
                    {t('usersWb.tabUsers')}
                  </button>
                  <button
                    onClick={() => setActiveTab('permissions')}
                    className={cn(
                      'px-3 py-1 lg:px-4 lg:py-1.5 text-[9px] lg:text-[10px] uppercase tracking-widest font-bold rounded-md transition-all',
                      activeTab === 'permissions' ? 'bg-background text-foreground shadow-sm' : 'text-gray-500 hover:text-foreground'
                    )}
                  >
                    {t('usersWb.tabPermissions')}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-4 w-full lg:w-auto">
                <div
                  className={cn(
                    'relative w-full lg:w-64',
                    uiStyle === 'UI/UX 2' ? 'bg-white shadow-sm border-blue-100' : ''
                  )}
                >
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                  <input
                    type="text"
                    placeholder={t('usersWb.searchPlaceholder')}
                    value={searchTerm || ''}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className={cn(
                      'w-full bg-card border border-border rounded-lg py-2 pl-10 pr-4 text-foreground text-xs focus:outline-none transition-colors',
                      uiStyle === 'UI/UX 2' ? 'focus:border-blue-600' : 'focus:border-foreground/20'
                    )}
                  />
                </div>
                <button
                  onClick={() => setShowAddModal(true)}
                  className={cn(
                    'flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all shadow-md whitespace-nowrap',
                    uiStyle === 'UI/UX 2'
                      ? 'bg-blue-600 text-white hover:bg-blue-700'
                      : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                  )}
                >
                  <UserPlus className="w-4 h-4" />
                  <span className="hidden sm:inline">{t('usersWb.addNewUser')}</span>
                  <span className="sm:hidden">{t('usersWb.addNewUser')}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 p-4 lg:p-8">
            <div
              className={cn(
                'bg-card border border-border rounded-xl overflow-hidden shadow-sm',
                uiStyle === 'UI/UX 2' && 'border-blue-100 shadow-md'
              )}
            >
              {activeTab === 'users' ? (
                <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-240px)] sm:max-h-[calc(100vh-280px)] lg:max-h-[calc(100vh-220px)] no-scrollbar relative">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr
                        className={cn(
                          'border-b border-border sticky top-0 z-20',
                          uiStyle === 'UI/UX 2' ? 'bg-blue-600 text-white' : 'bg-card shadow-sm'
                        )}
                      >
                        <th
                          className={cn(
                            'px-6 py-4 text-[10px] uppercase tracking-widest font-mono',
                            uiStyle === 'UI/UX 2' ? 'text-white' : 'text-gray-500'
                          )}
                          style={{ verticalAlign: 'middle' }}
                        >
                          {t('usersWb.colUser')}
                        </th>
                        <th
                          className={cn(
                            'px-6 py-4 text-[10px] uppercase tracking-widest font-mono',
                            uiStyle === 'UI/UX 2' ? 'text-white' : 'text-gray-500'
                          )}
                          style={{ verticalAlign: 'middle' }}
                        >
                          {t('usersWb.colRole')}
                        </th>
                        <th
                          className={cn(
                            'px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-right',
                            uiStyle === 'UI/UX 2' ? 'text-white' : 'text-gray-500'
                          )}
                          style={{ verticalAlign: 'middle' }}
                        >
                          {t('usersWb.colSalesTarget')}
                        </th>
                        <th
                          className={cn(
                            'px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-center',
                            uiStyle === 'UI/UX 2' ? 'text-white' : 'text-gray-500'
                          )}
                          style={{ verticalAlign: 'middle' }}
                        >
                          {t('usersWb.colDailyQuota')}
                        </th>
                        <th
                          className={cn(
                            'px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-right',
                            uiStyle === 'UI/UX 2' ? 'text-white' : 'text-gray-500'
                          )}
                          style={{ verticalAlign: 'middle' }}
                        >
                          {t('usersWb.colActions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {loading ? (
                        <tr>
                          <td colSpan={5} className="p-4" style={{ verticalAlign: 'middle' }}>
                            <SkeletonLoader type="table" pageKey="users" isFullPage={false} rows={4} />
                          </td>
                        </tr>
                      ) : filteredProfiles.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-6 py-12 text-center text-gray-500 text-xs font-mono" style={{ verticalAlign: 'middle' }}>
                            {t('usersWb.noUsers')}
                          </td>
                        </tr>
                      ) : (
                        filteredProfiles.map((profile) => {
                          const targetVal = Number(profile.target_amount) || 0;
                          const quotaLimitVal = profile.quotaLimit !== undefined ? profile.quotaLimit : 10000;
                          return (
                            <tr key={profile.uid} className="hover:bg-foreground/[0.02] transition-colors group">
                              <td className="px-6 py-4" style={{ verticalAlign: 'middle' }}>
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-lg bg-background border border-border flex items-center justify-center text-foreground font-bold text-xs">
                                    {profile.displayName?.[0]?.toUpperCase() || profile.email?.[0]?.toUpperCase()}
                                  </div>
                                  <div>
                                    <p className="text-sm text-foreground font-medium">{profile.displayName || t('usersWb.noName')}</p>
                                    <p className="text-[10px] text-gray-500 font-mono">{profile.email}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-6 py-4" style={{ verticalAlign: 'middle' }}>
                                <div
                                  className={cn(
                                    'inline-flex items-center gap-1.5 px-2 py-1 rounded text-[9px] uppercase font-bold tracking-wider',
                                    profile.role === 'Admin'
                                      ? 'bg-amber-500/10 text-amber-500'
                                      : profile.role === 'Manager'
                                        ? 'bg-emerald-500/10 text-emerald-500'
                                        : profile.role === 'Marketing Manager'
                                          ? 'bg-indigo-500/10 text-indigo-500'
                                          : 'bg-gray-500/10 text-gray-500'
                                  )}
                                >
                                  {profile.role === 'Admin' ? (
                                    <ShieldAlert className="w-3 h-3" />
                                  ) : profile.role === 'Manager' ? (
                                    <ShieldCheck className="w-3 h-3" />
                                  ) : (
                                    <Shield className="w-3 h-3" />
                                  )}
                                  {profile.role}
                                </div>
                              </td>
                              <td className="px-6 py-4 text-right" style={{ verticalAlign: 'middle' }}>
                                <input
                                  key={`classic_target_${profile.uid}_${targetVal}`}
                                  type="number"
                                  defaultValue={targetVal}
                                  onFocus={(e) => e.target.value === '0' && e.target.select()}
                                  onBlur={(e) => {
                                    const val = Number(e.target.value);
                                    if (!Number.isFinite(val)) {
                                      e.target.value = String(targetVal);
                                      return;
                                    }
                                    if (val !== targetVal) {
                                      const el = e.target;
                                      handleTargetUpdate(profile.uid, val, targetVal, () => {
                                        el.value = String(targetVal);
                                      });
                                    }
                                  }}
                                  className="w-24 bg-background border border-border rounded px-2 py-1 text-xs text-foreground focus:outline-none focus:border-indigo-500 text-right"
                                />
                              </td>
                              <td className="px-6 py-4 text-center" style={{ verticalAlign: 'middle' }}>
                                <div className="inline-flex items-center gap-1.5 justify-center">
                                  <input
                                    key={`classic_quota_${profile.uid}_${quotaLimitVal}`}
                                    type="number"
                                    defaultValue={quotaLimitVal}
                                    placeholder="10000"
                                    title="Daily Ops Quota Limit (-1 for Unlimited)"
                                    onFocus={(e) => e.target.select()}
                                    onBlur={(e) => {
                                      const val = Number(e.target.value);
                                      if (!Number.isFinite(val)) {
                                        e.target.value = String(quotaLimitVal);
                                        return;
                                      }
                                      if (val !== quotaLimitVal) {
                                        const el = e.target;
                                        handleQuotaUpdate(profile.uid, val, quotaLimitVal, () => {
                                          el.value = String(quotaLimitVal);
                                        });
                                      }
                                    }}
                                    className={cn(
                                      'w-24 bg-background border border-border rounded px-2 py-1 text-xs text-foreground focus:outline-none focus:border-indigo-500 text-center font-mono',
                                      profile.quotaLimit === -1 && 'text-emerald-500 font-bold border-emerald-500/30'
                                    )}
                                  />
                                  {profile.quotaLimit === -1 ? (
                                    <span className="text-[10px] text-emerald-500 font-bold">∞</span>
                                  ) : (
                                    <span className="text-[10px] text-muted-foreground font-mono">{t('usersWb.opsUnit')}</span>
                                  )}
                                </div>
                              </td>
                              <td className="px-6 py-4 text-right" style={{ verticalAlign: 'middle' }}>
                                <div className="flex items-center justify-end gap-3">
                                  {updatingId === profile.uid ? (
                                    <Loader2 className="w-4 h-4 text-gray-500 animate-spin" />
                                  ) : (
                                    <>
                                      <select
                                        value={profile.role}
                                        onChange={(e) => updateRole(profile.uid, e.target.value as UserRole)}
                                        disabled={profile.uid === user?.uid}
                                        className="bg-background border border-border rounded px-2 py-1 text-[10px] text-foreground/60 focus:outline-none focus:border-foreground/20 disabled:opacity-50"
                                      >
                                        <option value="Staff">Staff</option>
                                        <option value="Manager">Manager</option>
                                        <option value="Admin">Admin</option>
                                        <option value="Marketing Manager">Marketing Manager</option>
                                        {isSuperAdmin && <option value="Founder">Founder</option>}
                                      </select>

                                      <button
                                        onClick={() => requestResetPassword(profile)}
                                        disabled={resettingId === profile.uid}
                                        title={t('usersWb.sendResetEmail')}
                                        className="p-1.5 text-gray-400 hover:text-indigo-500 transition-colors disabled:opacity-30"
                                      >
                                        {resettingId === profile.uid ? (
                                          <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : (
                                          <Key className="w-4 h-4" />
                                        )}
                                      </button>

                                      <button
                                        onClick={() => requestDeleteUser(profile)}
                                        disabled={profile.uid === user?.uid}
                                        title={t('usersWb.deleteUser')}
                                        className="p-1.5 text-gray-400 hover:text-red-500 transition-colors disabled:opacity-30"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="flex flex-col h-full bg-card">
                  <div className="p-6 border-b border-border bg-foreground/5 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-foreground">{t('usersWb.rolePermissionsTitle')}</h3>
                      <p className="text-[10px] text-gray-500 uppercase tracking-widest mt-1">
                        {t('usersWb.rolePermissionsDesc')}
                      </p>
                    </div>
                    <button
                      onClick={handleSavePermissions}
                      disabled={savingPermissions}
                      className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-bold uppercase tracking-widest shadow-lg shadow-indigo-600/20 disabled:opacity-50 flex items-center transition-all"
                    >
                      {savingPermissions ? <Loader2 className="w-3 h-3 animate-spin mr-2" /> : t('usersWb.savePermissions')}
                    </button>
                  </div>

                  <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-270px)] sm:max-h-[calc(100vh-310px)] lg:max-h-[calc(100vh-250px)] relative">
                    <div className="min-w-[800px]">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-card border-b border-border sticky top-0 z-20 shadow-sm">
                            <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-gray-500 w-1/4" style={{ verticalAlign: 'middle' }}>
                              {t('usersWb.colFeature')}
                            </th>
                            {['Staff', 'Manager', 'Admin', 'Marketing Manager'].map((role) => (
                              <th key={role} className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-gray-500 text-center" style={{ verticalAlign: 'middle' }}>
                                {role}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {featureCategories.map((category) => (
                            <React.Fragment key={category.id}>
                              <tr className="bg-background">
                                <td colSpan={5} className="px-6 py-3" style={{ verticalAlign: 'middle' }}>
                                  <h4 className="text-[9px] font-bold uppercase tracking-[0.2em] text-indigo-500">{category.label}</h4>
                                </td>
                              </tr>
                              {category.features.map((feature) => {
                                const isSubscribed = isFeatureSubscribed(feature);
                                return (
                                  <tr
                                    key={feature.id}
                                    className={cn(
                                      'hover:bg-foreground/[0.01] transition-colors',
                                      !isSubscribed && 'opacity-40 grayscale-[0.5]'
                                    )}
                                  >
                                    <td className="px-6 py-4" style={{ verticalAlign: 'middle' }}>
                                      <div className="space-y-1">
                                        <p className="text-[11px] font-bold text-foreground">{feature.label}</p>
                                        {feature.description && (
                                          <p className="text-[9px] text-gray-500 leading-none">{feature.description}</p>
                                        )}
                                        {!isSubscribed && (
                                          <span className="inline-block text-[8px] font-bold text-amber-600 uppercase tracking-tighter bg-amber-500/10 px-1 rounded mt-1">
                                            {t('usersWb.requiresUpgrade')}
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    {['Staff', 'Manager', 'Admin', 'Marketing Manager'].map((role) => (
                                      <td key={role} className="px-6 py-4 text-center" style={{ verticalAlign: 'middle' }}>
                                        <input
                                          type="checkbox"
                                          checked={localRolePermissions[role]?.includes(feature.id) || role === 'Admin'}
                                          onChange={() => isSubscribed && togglePermission(role, feature.id)}
                                          disabled={!isSubscribed || role === 'Admin'}
                                          className="w-4 h-4 rounded border-border text-indigo-600 focus:ring-indigo-500 disabled:opacity-30 cursor-pointer"
                                        />
                                      </td>
                                    ))}
                                  </tr>
                                );
                              })}
                            </React.Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-8 bg-amber-500/5 border border-amber-500/10 rounded-lg p-4">
              <div className="flex gap-3">
                <ShieldAlert className="w-5 h-5 text-amber-500 flex-shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-amber-500 uppercase tracking-widest mb-1">
                    {t('usersWb.securityNoteTitle')}
                  </h4>
                  <p className="text-[11px] text-amber-500/70 leading-relaxed">
                    {t('usersWb.securityNoteDesc')}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add User Modal */}
      <EnterpriseModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title={t('usersWb.addModalTitle')}
        subtitle={t('usersWb.addModalSubtitle')}
        icon={<UserPlus className="w-5 h-5" />}
        size="lg"
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="px-4 py-2 border border-border rounded-lg text-xs font-semibold text-foreground hover:bg-muted transition-colors whitespace-nowrap"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="add-user-enterprise-form"
              disabled={addLoading}
              className="px-5 py-2 bg-primary hover:opacity-90 text-primary-foreground rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60"
            >
              {addLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : t('usersWb.createUserBtn')}
            </button>
          </div>
        }
      >
        <form id="add-user-enterprise-form" onSubmit={handleAddUser} className="space-y-5">
          {addError && (
            <div className="p-3.5 bg-red-500/10 border border-red-500/20 rounded-xl text-red-500 text-xs font-medium flex items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{addError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5">
                {t('usersWb.fullName')}
              </label>
              <input
                type="text"
                required
                value={newUser.displayName}
                onChange={(e) => setNewUser({ ...newUser, displayName: e.target.value })}
                className="w-full bg-background border border-border rounded-lg px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary"
                placeholder="John Doe"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5">
                {t('usersWb.emailAddress')}
              </label>
              <input
                type="email"
                required
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                className="w-full bg-background border border-border rounded-lg px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary"
                placeholder="john@example.com"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5">
                {t('usersWb.password')}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className={cn(
                  'w-full bg-background border border-border rounded-lg px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary',
                  newUser.password.length > 0 && newUser.password.length < 6 && 'border-red-500/50 focus:border-red-500'
                )}
                placeholder="••••••••"
              />
              {newUser.password.length > 0 && newUser.password.length < 6 && (
                <p className="text-[11px] text-red-500 mt-1">{t('usersWb.passwordMinLength')}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5">
                {t('usersWb.initialRole')}
              </label>
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                className="w-full bg-background border border-border rounded-lg px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary"
              >
                <option value="Staff">{t('usersWb.roleStaff')}</option>
                <option value="Manager">{t('usersWb.roleManager')}</option>
                <option value="Admin">{t('usersWb.roleAdmin')}</option>
                <option value="Marketing Manager">{t('usersWb.roleMarketingManager')}</option>
                {isSuperAdmin && <option value="Founder">{t('usersWb.roleFounder')}</option>}
              </select>
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5">
                {t('usersWb.monthlyTarget')}
              </label>
              <input
                type="number"
                value={newUser.target_amount}
                onFocus={(e) => e.target.value === '0' && e.target.select()}
                onChange={(e) => setNewUser({ ...newUser, target_amount: Number(e.target.value) })}
                className="w-full bg-background border border-border rounded-lg px-3.5 py-2.5 text-sm text-foreground tabular-nums focus:outline-none focus:border-primary"
                placeholder="0"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                  {t('usersWb.dailyQuotaLabel')}
                </label>
                <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
                  {newUser.quotaLimit === -1
                    ? t('usersWb.unlimitedBadge')
                    : `${newUser.quotaLimit.toLocaleString()} ${t('usersWb.opsUnit')}`}
                </span>
              </div>
              <input
                type="number"
                value={newUser.quotaLimit}
                onChange={(e) => setNewUser({ ...newUser, quotaLimit: Number(e.target.value) })}
                className="w-full bg-background border border-border rounded-lg px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary font-mono tabular-nums"
                placeholder="10000 (-1)"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-muted/40 border border-border space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t('usersWb.quickQuotaPresets')}
              </span>
              <span className="text-[11px] text-muted-foreground">{t('usersWb.unlimitedHint')}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { label: '5k Ops', val: 5000 },
                { label: '10k Ops', val: 10000 },
                { label: '25k Ops', val: 25000 },
                { label: '50k Ops', val: 50000 },
                { label: t('usersWb.unlimitedBadge'), val: -1 },
              ].map((item) => (
                <button
                  key={item.val}
                  type="button"
                  onClick={() => setNewUser({ ...newUser, quotaLimit: item.val })}
                  className={cn(
                    'px-3 py-1.5 text-xs rounded-lg border transition-colors text-center font-mono tabular-nums whitespace-nowrap',
                    newUser.quotaLimit === item.val
                      ? 'bg-primary text-primary-foreground border-primary font-semibold'
                      : 'bg-background border-border text-foreground hover:bg-muted'
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </form>
      </EnterpriseModal>

      {/* Delete User Confirmation Modal */}
      <EnterpriseModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deletingUser && setDeleteTarget(null)}
        title={t('usersWb.confirmDeleteTitle')}
        subtitle={deleteTarget?.email || ''}
        icon={<Trash2 className="w-5 h-5 text-rose-500" />}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              disabled={deletingUser}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={deleteConfirmBtnRef}
              type="button"
              onClick={executeDeleteUser}
              disabled={deletingUser}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white hover:bg-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {deletingUser && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('usersWb.confirmDeleteBtn')}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-xs sm:text-sm text-foreground leading-relaxed">
            {t('usersWb.confirmDeleteDesc', {
              name: deleteTarget?.displayName || t('usersWb.noName'),
              email: deleteTarget?.email || '',
            })}
          </p>
          <p className="text-[11px] text-muted-foreground">{t('usersWb.enterEscHint')}</p>
        </div>
      </EnterpriseModal>

      {/* Reset Password Confirmation Modal */}
      <EnterpriseModal
        isOpen={Boolean(resetTarget)}
        onClose={() => !resettingId && setResetTarget(null)}
        title={t('usersWb.confirmResetTitle')}
        subtitle={resetTarget?.displayName || ''}
        icon={<Key className="w-5 h-5 text-primary" />}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              disabled={Boolean(resettingId)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={resetConfirmBtnRef}
              type="button"
              onClick={executeResetPassword}
              disabled={Boolean(resettingId)}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {Boolean(resettingId) && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('usersWb.confirmResetBtn')}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-xs sm:text-sm text-foreground leading-relaxed">
            {t('usersWb.confirmResetDesc', { email: resetTarget?.email || '' })}
          </p>
          <p className="text-[11px] text-muted-foreground">{t('usersWb.enterEscHint')}</p>
        </div>
      </EnterpriseModal>

      <UsersConfigModal
        isOpen={configModalOpen}
        onClose={() => setConfigModalOpen(false)}
        config={uiConfig}
        onSave={handleSaveConfig}
      />
    </>
  );
};
