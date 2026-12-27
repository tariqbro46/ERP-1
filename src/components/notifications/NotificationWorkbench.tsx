import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Bell,
  Check,
  CheckCircle,
  ChevronDown,
  Clock,
  Filter,
  Info,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import { cn, ensureDate } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { AppNotification } from '../../types';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';
import { getUnreadNotifications } from '../../utils/notificationUtils';

export type NotificationReadFilter = 'all' | 'unread' | 'read';
export type NotificationTypeFilter = 'all' | 'info' | 'success' | 'warning' | 'error' | 'system_update' | 'announcement';

interface NotificationWorkbenchProps {
  notifications: AppNotification[];
  filteredNotifications: AppNotification[];
  currentUserId: string;
  isSuperAdmin: boolean;
  loading: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  readFilter: NotificationReadFilter;
  onReadFilterChange: (f: NotificationReadFilter) => void;
  typeFilter: NotificationTypeFilter;
  onTypeFilterChange: (f: NotificationTypeFilter) => void;
  onSelectNotification: (n: AppNotification) => void;
  onToggleRead: (n: AppNotification) => void;
  onRequestDelete: (n: AppNotification) => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  isModalOpen: boolean;
}

export const NotificationWorkbench: React.FC<NotificationWorkbenchProps> = ({
  notifications,
  filteredNotifications,
  currentUserId,
  isSuperAdmin,
  loading,
  searchQuery,
  onSearchChange,
  readFilter,
  onReadFilterChange,
  typeFilter,
  onTypeFilterChange,
  onSelectNotification,
  onToggleRead,
  onRequestDelete,
  onRefresh,
  onResetFilters,
  isModalOpen,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const desktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileRowRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [openMenu, setOpenMenu] = useState<'configure' | 'actions' | null>(null);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_notifications') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_notifications', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const unreadFilteredCount = getUnreadNotifications(
    filteredNotifications,
    currentUserId
  ).length;
  const readFilteredCount = filteredNotifications.length - unreadFilteredCount;

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'success':
        return <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />;
      case 'warning':
        return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />;
      case 'error':
        return <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />;
      case 'system_update':
        return <Activity className="w-4 h-4 text-secondary shrink-0" />;
      case 'announcement':
        return <Megaphone className="w-4 h-4 text-indigo-500 shrink-0" />;
      default:
        return <Info className="w-4 h-4 text-primary shrink-0" />;
    }
  };

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'success':
        return t('notifWb.typeSuccess');
      case 'warning':
        return t('notifWb.typeWarning');
      case 'error':
        return t('notifWb.typeError');
      case 'system_update':
        return t('notifWb.typeSystemUpdate');
      case 'announcement':
        return t('notifWb.typeAnnouncement');
      default:
        return t('notifWb.typeInfo');
    }
  };

  const getTypeBadgeClass = (type: string) => {
    switch (type) {
      case 'success':
        return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20';
      case 'warning':
        return 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20';
      case 'error':
        return 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20';
      case 'system_update':
        return 'bg-secondary/10 text-secondary border-secondary/20';
      case 'announcement':
        return 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20';
      default:
        return 'bg-primary/10 text-primary border-primary/20';
    }
  };

  const formatNotifDate = (raw: any) => {
    if (!raw) return '—';
    try {
      const d = ensureDate(raw);
      return isNaN(d.getTime()) ? '—' : format(d, 'dd MMM yyyy, p');
    } catch {
      return '—';
    }
  };

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && filteredNotifications.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [filteredNotifications.length, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [searchQuery, readFilter, typeFilter]);

  useEffect(() => {
    if (selectedIndex >= filteredNotifications.length && filteredNotifications.length > 0) {
      setSelectedIndex(0);
    }
  }, [filteredNotifications.length, selectedIndex]);

  useEffect(() => {
    if (!hasNavigated) return;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const el = isMobile
      ? mobileRowRefs.current[selectedIndex]
      : desktopRowRefs.current[selectedIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, hasNavigated]);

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
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"]')) {
        return;
      }

      const tag = target?.tagName?.toUpperCase() || '';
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
        if (openMenu) {
          e.preventDefault();
          setOpenMenu(null);
          return;
        }
        if (searchQuery) {
          e.preventDefault();
          onSearchChange('');
          setSelectedIndex(0);
          setHasNavigated(false);
          searchInputRef.current?.focus();
        } else if (hasNavigated || document.activeElement === searchInputRef.current) {
          setHasNavigated(false);
          searchInputRef.current?.blur();
        }
        return;
      }

      if (filteredNotifications.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < filteredNotifications.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredNotifications.length - 1));
        return;
      }

      if (
        e.key === 'Enter' &&
        !openMenu &&
        tag !== 'BUTTON' &&
        tag !== 'A' &&
        tag !== 'SELECT' &&
        tag !== 'TEXTAREA'
      ) {
        if (tag === 'INPUT' && !hasNavigated) return;
        e.preventDefault();
        const item = filteredNotifications[selectedIndex];
        if (item) {
          onSelectNotification(item);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    filteredNotifications,
    hasNavigated,
    isModalOpen,
    onSearchChange,
    onSelectNotification,
    openMenu,
    searchQuery,
    selectedIndex,
  ]);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => {
        if (!isModalOpen) {
          containVoucherTab(e, workbenchRef.current);
        }
      }}
      className="h-[calc(100dvh-3.5rem)] bg-background text-foreground flex flex-col overflow-hidden"
    >
      {/* Fixed Single-Line Workbench Header */}
      <div
        ref={toolbarRef}
        className="shrink-0 z-30 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Search & Filters */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setHasNavigated(false);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('notifWb.searchPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-8 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {searchQuery ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      onSearchChange('');
                      searchInputRef.current?.focus();
                    }}
                    title={t('common.clear')}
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

            <div className="relative w-36 xl:w-40 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={readFilter}
                onChange={(e) => onReadFilterChange(e.target.value as NotificationReadFilter)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('notifWb.colStatus')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="all">{t('notifWb.filterAllStatus')}</option>
                <option value="unread">{t('notifWb.filterUnreadOnly')}</option>
                <option value="read">{t('notifWb.filterReadOnly')}</option>
              </select>
            </div>

            <div className="relative w-36 xl:w-44 shrink-0">
              <Bell className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={typeFilter}
                onChange={(e) => onTypeFilterChange(e.target.value as NotificationTypeFilter)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('notifWb.colType')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="all">{t('notifWb.filterAllTypes')}</option>
                <option value="info">{t('notifWb.typeInfo')}</option>
                <option value="success">{t('notifWb.typeSuccess')}</option>
                <option value="warning">{t('notifWb.typeWarning')}</option>
                <option value="error">{t('notifWb.typeError')}</option>
                <option value="system_update">{t('notifWb.typeSystemUpdate')}</option>
              </select>
            </div>
          </div>

          {/* Right Toolbar Controls */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            {unreadFilteredCount > 0 && (
              <span className="h-8 px-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap">
                <Bell className="w-3.5 h-3.5" />
                {t('notifWb.unreadBadge', { count: unreadFilteredCount })}
              </span>
            )}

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

            <button
              type="button"
              onClick={onRefresh}
              className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title={t('wb.refresh')}
            >
              <RefreshCw className={cn('w-3.5 h-3.5 text-primary', loading && 'animate-spin')} />
              <span className="hidden sm:inline">{t('wb.refresh')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Data Area */}
      <div className="flex-1 min-h-0 overflow-hidden p-4 lg:p-5 flex flex-col">
        {loading && notifications.length === 0 ? (
          <div className="bg-card border border-border rounded-xl p-4">
            <SkeletonLoader type="table" pageKey="notifications" isFullPage={false} />
          </div>
        ) : filteredNotifications.length > 0 ? (
          <>
            {/* Desktop High-Density Table */}
            <div className="hidden md:flex flex-col flex-1 min-h-0 bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="flex-1 min-h-0 flex flex-col overflow-x-auto overflow-y-hidden">
                <div className="flex-1 min-h-0 flex flex-col min-w-[760px]">
                  <div className="flex-1 min-h-0 overflow-y-auto">
                    <table className="w-full text-left border-collapse table-fixed">
                  <thead className="bg-muted/95 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-12 align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-36 align-middle">
                        {t('notifWb.colType')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground align-middle">
                        {t('notifWb.colAnnouncement')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-48 align-middle">
                        {t('notifWb.colDate')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-28 align-middle">
                        {t('notifWb.colStatus')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-28 align-middle">
                        {t('alterWb.col.action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredNotifications.map((n, idx) => {
                      const isRead = Boolean(n.readBy?.includes(currentUserId));
                      const isSelected = hasNavigated && selectedIndex === idx;
                      const displayDate = n.sentAt || n.createdAt;
                      return (
                        <tr
                          key={n.id}
                          ref={(el) => {
                            desktopRowRefs.current[idx] = el;
                          }}
                          onClick={() => {
                            setSelectedIndex(idx);
                            onSelectNotification(n);
                          }}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={cn(
                            'cursor-pointer transition-colors',
                            isSelected
                              ? 'bg-primary/10 hover:bg-primary/15'
                              : !isRead
                              ? 'bg-primary/[0.04] hover:bg-primary/[0.08]'
                              : stripeView && idx % 2 !== 0
                              ? 'bg-foreground/[0.05] hover:bg-foreground/[0.09]'
                              : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-3 py-2.5 text-center text-xs font-medium text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <span
                              className={cn(
                                'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider border whitespace-nowrap',
                                getTypeBadgeClass(n.type)
                              )}
                            >
                              {getTypeIcon(n.type)}
                              <span>{getTypeLabel(n.type)}</span>
                            </span>
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <div className="min-w-0 max-w-xl">
                              <div className="flex items-center gap-2 min-w-0">
                                {!isRead && <span className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                                <span
                                  className={cn(
                                    'text-xs sm:text-sm truncate',
                                    !isRead ? 'font-bold text-primary' : 'font-semibold text-foreground'
                                  )}
                                >
                                  {n.title}
                                </span>
                              </div>
                              <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                                {n.message}
                              </p>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-muted-foreground tabular-nums align-middle whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="w-3 h-3 shrink-0" />
                              {formatNotifDate(displayDate)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center align-middle">
                            <span
                              className={cn(
                                'inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border',
                                isRead
                                  ? 'bg-muted/60 text-muted-foreground border-border'
                                  : 'bg-primary/10 text-primary border-primary/25'
                              )}
                            >
                              {isRead ? t('notifWb.statusRead') : t('notifWb.statusUnread')}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleRead(n);
                                }}
                                title={isRead ? t('notifWb.markUnread') : t('notifWb.markRead')}
                                aria-label={isRead ? t('notifWb.markUnread') : t('notifWb.markRead')}
                                className={cn(
                                  'p-1.5 rounded-md transition-colors cursor-pointer',
                                  isRead
                                    ? 'text-muted-foreground hover:text-foreground hover:bg-muted'
                                    : 'text-primary bg-primary/10 hover:bg-primary/20'
                                )}
                              >
                                {isRead ? <X className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                              </button>
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRequestDelete(n);
                                  }}
                                  title={t('notifWb.deleteBtn')}
                                  aria-label={`${t('notifWb.deleteBtn')} ${n.title}`}
                                  className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    </tbody>
                    </table>
                  </div>
                  <div className="mt-auto shrink-0 bg-muted/95 backdrop-blur-xs border-t border-border z-10">
                    <table className="w-full text-left border-collapse table-fixed">
                      <tbody>
                        <tr>
                          <td className="px-3 py-2.5 text-center text-[11px] font-bold text-muted-foreground w-12 align-middle">
                            Σ
                          </td>
                          <td className="px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-foreground w-36 align-middle whitespace-nowrap">
                            {t('notifWb.summaryLabel')}
                          </td>
                          <td className="px-3 py-2.5 text-xs font-medium text-muted-foreground align-middle truncate">
                            {t('notifWb.summaryShowing', {
                              shown: filteredNotifications.length,
                              total: notifications.length,
                            })}
                          </td>
                          <td className="px-3 py-2.5 text-xs font-semibold text-primary tabular-nums w-48 align-middle whitespace-nowrap">
                            {t('notifWb.unreadBadge', { count: unreadFilteredCount })}
                          </td>
                          <td className="px-3 py-2.5 text-center text-xs font-semibold text-muted-foreground tabular-nums w-28 align-middle whitespace-nowrap">
                            {t('notifWb.readBadge', { count: readFilteredCount })}
                          </td>
                          <td className="px-3 py-2.5 w-28 align-middle" />
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile Compact List + Pinned Bottom Summary */}
            <div className="md:hidden flex-1 min-h-0 flex flex-col bg-card border border-border rounded-xl overflow-hidden">
              <div className="flex-1 min-h-0 overflow-auto divide-y divide-border">
                {filteredNotifications.map((n, idx) => {
                  const isRead = Boolean(n.readBy?.includes(currentUserId));
                  const isSelected = hasNavigated && selectedIndex === idx;
                  const displayDate = n.sentAt || n.createdAt;
                  return (
                    <div
                      key={n.id}
                      ref={(el) => {
                        mobileRowRefs.current[idx] = el;
                      }}
                      className={cn(
                        'flex items-start justify-between gap-2.5 px-3.5 py-3 transition-colors',
                        isSelected
                          ? 'bg-primary/10'
                          : !isRead
                          ? 'bg-primary/[0.04]'
                          : stripeView && idx % 2 !== 0
                          ? 'bg-foreground/[0.05]'
                          : 'hover:bg-muted/40'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectNotification(n)}
                        className="flex-1 min-w-0 text-left cursor-pointer space-y-1"
                      >
                        <div className="flex items-center gap-2">
                          {getTypeIcon(n.type)}
                          <span
                            className={cn(
                              'text-sm truncate',
                              !isRead ? 'font-bold text-primary' : 'font-semibold text-foreground'
                            )}
                          >
                            {n.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground line-clamp-1">{n.message}</p>
                        <p className="text-[10px] text-muted-foreground font-mono">
                          {formatNotifDate(displayDate)}
                        </p>
                      </button>
                      <div className="flex items-center gap-1 shrink-0 pt-0.5">
                        <button
                          type="button"
                          onClick={() => onToggleRead(n)}
                          title={isRead ? t('notifWb.markUnread') : t('notifWb.markRead')}
                          aria-label={isRead ? t('notifWb.markUnread') : t('notifWb.markRead')}
                          className={cn(
                            'p-1.5 rounded-md transition-colors cursor-pointer',
                            isRead
                              ? 'text-muted-foreground hover:bg-muted'
                              : 'text-primary bg-primary/10'
                          )}
                        >
                          {isRead ? <X className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                        </button>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => onRequestDelete(n)}
                            title={t('notifWb.deleteBtn')}
                            aria-label={`${t('notifWb.deleteBtn')} ${n.title}`}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="shrink-0 bg-muted/95 border-t border-border px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-foreground">
                <span>
                  {t('notifWb.summaryShowing', {
                    shown: filteredNotifications.length,
                    total: notifications.length,
                  })}
                </span>
                <span className="text-primary tabular-nums">
                  {t('notifWb.unreadBadge', { count: unreadFilteredCount })}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-3">
            <Bell className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
            <p className="text-sm font-semibold text-foreground">
              {notifications.length === 0 ? t('notifWb.emptyState') : t('notifWb.emptyFiltered')}
            </p>
            {(searchQuery || readFilter !== 'all' || typeFilter !== 'all') && (
              <button
                type="button"
                onClick={onResetFilters}
                className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
              >
                {t('wb.resetFilters')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
