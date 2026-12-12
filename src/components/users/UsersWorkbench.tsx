import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  FileSpreadsheet,
  Key,
  Loader2,
  Mail,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Profile, UserRole } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { FeatureCategory } from '../../constants/features';
import { cn, formatNumber } from '../../lib/utils';
import { SkeletonLoader } from '../SkeletonLoader';
import { UsersUiConfig } from './UsersConfigModal';

interface UsersWorkbenchProps {
  profiles: Profile[];
  filteredProfiles: Profile[];
  currentUserId?: string;
  isSuperAdmin: boolean;
  loading: boolean;
  activeTab: 'users' | 'permissions';
  onTabChange: (tab: 'users' | 'permissions') => void;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  roleFilter: string;
  onRoleFilterChange: (val: string) => void;
  updatingId: string | null;
  resettingId: string | null;
  savingPermissions: boolean;
  localRolePermissions: Record<string, string[]>;
  featureCategories: FeatureCategory[];
  isFeatureEnabled: (featureId: string) => boolean;
  baseCurrencySymbol: string;
  uiConfig: UsersUiConfig;
  isModalOpen: boolean;
  onOpenConfig: () => void;
  onOpenAddModal: () => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onRoleChange: (uid: string, role: UserRole) => void;
  onTargetUpdate: (uid: string, val: number, prevVal: number, revertInput: () => void) => void;
  onQuotaUpdate: (uid: string, val: number, prevVal: number, revertInput: () => void) => void;
  onRequestResetPassword: (profile: Profile) => void;
  onRequestDeleteUser: (profile: Profile) => void;
  onTogglePermission: (role: string, featureId: string) => void;
  onSavePermissions: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

const ROLE_OPTIONS: UserRole[] = ['Staff', 'Manager', 'Admin', 'Marketing Manager'];

export const UsersWorkbench: React.FC<UsersWorkbenchProps> = ({
  profiles,
  filteredProfiles,
  currentUserId,
  isSuperAdmin,
  loading,
  activeTab,
  onTabChange,
  searchTerm,
  onSearchChange,
  roleFilter,
  onRoleFilterChange,
  updatingId,
  resettingId,
  savingPermissions,
  localRolePermissions,
  featureCategories,
  isFeatureEnabled,
  baseCurrencySymbol,
  uiConfig,
  isModalOpen,
  onOpenConfig,
  onOpenAddModal,
  onRefresh,
  onResetFilters,
  onRoleChange,
  onTargetUpdate,
  onQuotaUpdate,
  onRequestResetPassword,
  onRequestDeleteUser,
  onTogglePermission,
  onSavePermissions,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onEmailReport,
}) => {
  const { t } = useLanguage();
  const [openMenu, setOpenMenu] = useState<'export' | 'actions' | null>(null);
  const [scrollbarGutter, setScrollbarGutter] = useState(0);

  const menuContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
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
  }, [filteredProfiles.length, loading, activeTab, uiConfig]);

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

  const stats = useMemo(() => {
    const adminOrMgr = profiles.filter((p) =>
      ['Admin', 'Manager', 'Marketing Manager'].includes(String(p.role || ''))
    ).length;
    const totalTarget = profiles.reduce((sum, p) => sum + (Number(p.target_amount) || 0), 0);
    const unlimitedCount = profiles.filter((p) => Number(p.quotaLimit) === -1).length;
    const filteredTarget = filteredProfiles.reduce(
      (sum, p) => sum + (Number(p.target_amount) || 0),
      0
    );
    const filteredQuotaUsed = filteredProfiles.reduce(
      (sum, p) => sum + (Number((p as any).quotaUsed) || 0),
      0
    );
    return {
      totalCount: profiles.length,
      adminOrMgr,
      totalTarget,
      unlimitedCount,
      filteredTarget,
      filteredQuotaUsed,
    };
  }, [profiles, filteredProfiles]);

  const roleLabel = (role?: string) => {
    switch (role) {
      case 'Admin':
        return t('usersWb.roleAdmin');
      case 'Manager':
        return t('usersWb.roleManager');
      case 'Marketing Manager':
        return t('usersWb.roleMarketingManager');
      case 'Founder':
        return t('usersWb.roleFounder');
      default:
        return t('usersWb.roleStaff');
    }
  };

  const rowPad = uiConfig.compactRows ? 'py-2' : 'py-3';

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] bg-background text-foreground overflow-hidden">
      {/* Fixed Workbench Toolbar */}
      <div className="shrink-0 bg-card border-b border-border px-4 sm:px-6 py-3 z-20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-foreground truncate">
                {t('usersWb.title')}
              </h1>
              <p className="text-[11px] text-muted-foreground truncate hidden sm:block">
                {t('usersWb.subtitle')}
              </p>
            </div>

            <div className="flex items-center bg-muted/60 p-0.5 rounded-lg border border-border/70 ml-1">
              <button
                type="button"
                onClick={() => onTabChange('users')}
                className={cn(
                  'px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer',
                  activeTab === 'users'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('usersWb.tabUsers')}
              </button>
              <button
                type="button"
                onClick={() => onTabChange('permissions')}
                className={cn(
                  'px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer',
                  activeTab === 'permissions'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('usersWb.tabPermissions')}
              </button>
            </div>
          </div>

          <div ref={menuContainerRef} className="flex flex-wrap items-center gap-2">
            {activeTab === 'users' && (
              <>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchTerm}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={t('usersWb.searchPlaceholder')}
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
                  value={roleFilter}
                  onChange={(e) => onRoleFilterChange(e.target.value)}
                  aria-label={t('usersWb.colRole')}
                  className="px-2.5 py-1.5 bg-background border border-border rounded-lg text-xs font-medium text-foreground focus:outline-none focus:border-primary"
                >
                  <option value="All">{t('usersWb.roleFilterAll')}</option>
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {roleLabel(r)}
                    </option>
                  ))}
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

            {/* Actions Dropdown (ChevronDown, never 3-dot) */}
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
                <div className="absolute right-0 mt-1.5 w-44 bg-popover border border-border rounded-xl shadow-xl py-1.5 z-50">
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
                </div>
              )}
            </div>

            {activeTab === 'users' ? (
              <button
                type="button"
                onClick={onOpenAddModal}
                className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{t('usersWb.addNewUser')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSavePermissions}
                disabled={savingPermissions}
                className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
              >
                {savingPermissions && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{t('usersWb.savePermissions')}</span>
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
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">{t('usersWb.totalUsers')}</span>
              <span className="text-sm font-bold tabular-nums text-foreground">{stats.totalCount}</span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">{t('usersWb.adminUsers')}</span>
              <span className="text-sm font-bold tabular-nums text-primary">{stats.adminOrMgr}</span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">{t('usersWb.totalSalesTarget')}</span>
              <span className="text-sm font-bold tabular-nums text-foreground">
                {baseCurrencySymbol} {formatNumber(stats.totalTarget)}
              </span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">{t('usersWb.unlimitedQuotaUsers')}</span>
              <span className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {stats.unlimitedCount}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Scrollable Area */}
      {activeTab === 'users' ? (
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
                    {t('usersWb.colIndex')}
                  </th>
                  <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>
                    {t('usersWb.colUser')}
                  </th>
                  <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>
                    {t('usersWb.colRole')}
                  </th>
                  {uiConfig.showTargetCol && (
                    <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>
                      {t('usersWb.colSalesTarget')}
                    </th>
                  )}
                  {uiConfig.showQuotaCol && (
                    <th className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                      {t('usersWb.colDailyQuota')}
                    </th>
                  )}
                  {uiConfig.showQuotaUsedCol && (
                    <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>
                      {t('usersWb.colQuotaUsed')}
                    </th>
                  )}
                  <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>
                    {t('usersWb.colActions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="p-4" style={{ verticalAlign: 'middle' }}>
                      <SkeletonLoader type="table" pageKey="users" isFullPage={false} rows={5} />
                    </td>
                  </tr>
                ) : filteredProfiles.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-14 text-center text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                      {t('usersWb.noUsers')}
                    </td>
                  </tr>
                ) : (
                  filteredProfiles.map((profile, idx) => {
                    const isSelf = profile.uid === currentUserId;
                    const quotaLimitVal = profile.quotaLimit !== undefined ? profile.quotaLimit : 10000;
                    const quotaUsedVal = Number((profile as any).quotaUsed) || 0;
                    const targetVal = Number(profile.target_amount) || 0;

                    return (
                      <tr
                        key={profile.uid}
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
                        <td className={cn(rowPad, 'px-4')} style={{ verticalAlign: 'middle' }}>
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-muted/60 border border-border flex items-center justify-center text-foreground font-bold text-xs shrink-0">
                              {profile.displayName?.[0]?.toUpperCase() || profile.email?.[0]?.toUpperCase() || 'U'}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-foreground truncate">
                                  {profile.displayName || t('usersWb.noName')}
                                </span>
                                {isSelf && (
                                  <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[9px] font-bold uppercase">
                                    {t('usersWb.youBadge')}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-muted-foreground font-mono truncate">
                                {profile.email}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className={cn(rowPad, 'px-4')} style={{ verticalAlign: 'middle' }}>
                          <div
                            className={cn(
                              'inline-flex items-center gap-1.5 px-2 py-1 rounded text-[10px] uppercase font-bold tracking-wider',
                              profile.role === 'Admin'
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                : profile.role === 'Manager'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : profile.role === 'Marketing Manager'
                                    ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                                    : 'bg-muted text-muted-foreground'
                            )}
                          >
                            {profile.role === 'Admin' ? (
                              <ShieldAlert className="w-3 h-3" />
                            ) : profile.role === 'Manager' ? (
                              <ShieldCheck className="w-3 h-3" />
                            ) : (
                              <Shield className="w-3 h-3" />
                            )}
                            <span>{roleLabel(profile.role)}</span>
                          </div>
                        </td>

                        {uiConfig.showTargetCol && (
                          <td className={cn(rowPad, 'px-4 text-right')} style={{ verticalAlign: 'middle' }}>
                            <input
                              key={`wb_target_${profile.uid}_${targetVal}`}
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
                                  onTargetUpdate(profile.uid, val, targetVal, () => {
                                    el.value = String(targetVal);
                                  });
                                }
                              }}
                              className="w-28 bg-background border border-border rounded-md px-2.5 py-1 text-xs text-foreground text-right tabular-nums focus:outline-none focus:border-primary"
                            />
                          </td>
                        )}

                        {uiConfig.showQuotaCol && (
                          <td className={cn(rowPad, 'px-4 text-center')} style={{ verticalAlign: 'middle' }}>
                            <div className="inline-flex items-center gap-1.5 justify-center">
                              <input
                                key={`wb_quota_${profile.uid}_${quotaLimitVal}`}
                                type="number"
                                defaultValue={quotaLimitVal}
                                onFocus={(e) => e.target.select()}
                                onBlur={(e) => {
                                  const val = Number(e.target.value);
                                  if (!Number.isFinite(val)) {
                                    e.target.value = String(quotaLimitVal);
                                    return;
                                  }
                                  if (val !== quotaLimitVal) {
                                    const el = e.target;
                                    onQuotaUpdate(profile.uid, val, quotaLimitVal, () => {
                                      el.value = String(quotaLimitVal);
                                    });
                                  }
                                }}
                                className={cn(
                                  'w-24 bg-background border border-border rounded-md px-2 py-1 text-xs text-center font-mono tabular-nums focus:outline-none focus:border-primary',
                                  quotaLimitVal === -1 && 'text-emerald-600 dark:text-emerald-400 font-bold border-emerald-500/30'
                                )}
                              />
                              <span className="text-[10px] font-mono text-muted-foreground min-w-[24px] text-left">
                                {quotaLimitVal === -1 ? '∞' : t('usersWb.opsUnit')}
                              </span>
                            </div>
                          </td>
                        )}

                        {uiConfig.showQuotaUsedCol && (
                          <td className={cn(rowPad, 'px-4 text-right font-mono tabular-nums text-muted-foreground')} style={{ verticalAlign: 'middle' }}>
                            {quotaUsedVal.toLocaleString()} {t('usersWb.opsUnit')}
                          </td>
                        )}

                        <td className={cn(rowPad, 'px-4 text-right')} style={{ verticalAlign: 'middle' }}>
                          <div className="inline-flex items-center justify-end gap-2">
                            {updatingId === profile.uid ? (
                              <Loader2 className="w-4 h-4 text-muted-foreground animate-spin" />
                            ) : (
                              <>
                                <select
                                  value={profile.role}
                                  onChange={(e) => onRoleChange(profile.uid, e.target.value as UserRole)}
                                  disabled={isSelf}
                                  aria-label={t('usersWb.colRole')}
                                  className="bg-background border border-border rounded-md px-2 py-1 text-[11px] text-foreground focus:outline-none focus:border-primary disabled:opacity-50"
                                >
                                  {ROLE_OPTIONS.map((r) => (
                                    <option key={r} value={r}>
                                      {roleLabel(r)}
                                    </option>
                                  ))}
                                  {isSuperAdmin && (
                                    <option value="Founder">{t('usersWb.roleFounder')}</option>
                                  )}
                                </select>

                                <button
                                  type="button"
                                  onClick={() => onRequestResetPassword(profile)}
                                  disabled={resettingId === profile.uid}
                                  title={t('usersWb.sendResetEmail')}
                                  className="p-1.5 rounded-md border border-border bg-background hover:bg-muted text-muted-foreground hover:text-primary transition-colors cursor-pointer disabled:opacity-40"
                                >
                                  {resettingId === profile.uid ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Key className="w-3.5 h-3.5" />
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onRequestDeleteUser(profile)}
                                  disabled={isSelf}
                                  title={t('usersWb.deleteUser')}
                                  className="p-1.5 rounded-md border border-border bg-background hover:bg-rose-500/10 hover:border-rose-500/30 text-muted-foreground hover:text-rose-500 transition-colors cursor-pointer disabled:opacity-30"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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
                  <td className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>
                    {t('usersWb.footerSummary', { count: filteredProfiles.length })}
                  </td>
                  <td className="py-2.5 px-4 text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                    {stats.adminOrMgr} {t('usersWb.adminUsers')}
                  </td>
                  {uiConfig.showTargetCol && (
                    <td className="py-2.5 px-4 text-right tabular-nums" style={{ verticalAlign: 'middle' }}>
                      {baseCurrencySymbol} {formatNumber(stats.filteredTarget)}
                    </td>
                  )}
                  {uiConfig.showQuotaCol && (
                    <td className="py-2.5 px-4 text-center text-emerald-600 dark:text-emerald-400" style={{ verticalAlign: 'middle' }}>
                      {stats.unlimitedCount} {t('usersWb.unlimitedBadge')}
                    </td>
                  )}
                  {uiConfig.showQuotaUsedCol && (
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums" style={{ verticalAlign: 'middle' }}>
                      {stats.filteredQuotaUsed.toLocaleString()} {t('usersWb.opsUnit')}
                    </td>
                  )}
                  <td className="py-2.5 px-4 text-right text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                    —
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-6 space-y-4">
          <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-border bg-muted/30 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-foreground">{t('usersWb.rolePermissionsTitle')}</h2>
                <p className="text-xs text-muted-foreground">{t('usersWb.rolePermissionsDesc')}</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-muted/95 text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                  <tr>
                    <th className="py-3 px-5 w-1/3" style={{ verticalAlign: 'middle' }}>
                      {t('usersWb.colFeature')}
                    </th>
                    {ROLE_OPTIONS.map((role) => (
                      <th key={role} className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                        {roleLabel(role)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {featureCategories.map((category) => (
                    <React.Fragment key={category.id}>
                      <tr className="bg-muted/40">
                        <td colSpan={5} className="py-2.5 px-5" style={{ verticalAlign: 'middle' }}>
                          <span className="text-[10px] font-bold uppercase tracking-widest text-primary">
                            {category.label}
                          </span>
                        </td>
                      </tr>
                      {category.features.map((feature, fIdx) => {
                        const isSubscribed = !feature.subscriptionFeatureId || isFeatureEnabled(feature.id);
                        return (
                          <tr
                            key={feature.id}
                            className={cn(
                              'transition-colors',
                              uiConfig.enableStripeView && fIdx % 2 === 1 ? 'bg-muted/25' : '',
                              !isSubscribed && 'opacity-45'
                            )}
                          >
                            <td className={cn(rowPad, 'px-5')} style={{ verticalAlign: 'middle' }}>
                              <div className="font-semibold text-foreground">{feature.label}</div>
                              {feature.description && (
                                <div className="text-[11px] text-muted-foreground">{feature.description}</div>
                              )}
                              {!isSubscribed && (
                                <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-bold">
                                  {t('usersWb.requiresUpgrade')}
                                </span>
                              )}
                            </td>
                            {ROLE_OPTIONS.map((role) => (
                              <td key={role} className={cn(rowPad, 'px-4 text-center')} style={{ verticalAlign: 'middle' }}>
                                <input
                                  type="checkbox"
                                  checked={localRolePermissions[role]?.includes(feature.id) || role === 'Admin'}
                                  onChange={() => isSubscribed && onTogglePermission(role, feature.id)}
                                  disabled={!isSubscribed || role === 'Admin'}
                                  className="w-4 h-4 rounded border-border text-primary focus:ring-primary disabled:opacity-30 cursor-pointer"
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

          <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/20 flex items-start gap-3">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold text-amber-600 dark:text-amber-400">
                {t('usersWb.securityNoteTitle')}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {t('usersWb.securityNoteDesc')}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
