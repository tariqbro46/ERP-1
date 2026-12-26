import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Bell, X, Info, AlertTriangle, CheckCircle, AlertCircle, Clock, Trash2, RefreshCw, Loader2, Activity } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotification } from '../contexts/NotificationContext';
import { AppNotification } from '../types';
import { format } from 'date-fns';
import { cn } from '../lib/utils';
import { EnterpriseModal } from './ui/EnterpriseModal';
import {
  NOTIFICATIONS_CHANGED_EVENT,
  filterVisibleNotifications,
  getUnreadNotifications,
} from '../utils/notificationUtils';

const toSafeDate = (val: any): Date | null => {
  if (!val) return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }
  if (typeof val?.toDate === 'function') {
    try {
      const d = val.toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
    } catch {
      return null;
    }
  }
  if (typeof val === 'object' && typeof val.seconds === 'number') {
    const d = new Date(val.seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
};

const safeFormatNotificationDate = (primary: any, fallback: any, pattern: string): string => {
  const d = toSafeDate(primary) || toSafeDate(fallback);
  if (!d) return '';
  try {
    return format(d, pattern);
  } catch {
    return '';
  }
};

export default function NotificationCenter({
  position = 'top',
  triggerClassName,
}: {
  position?: 'top' | 'bottom';
  triggerClassName?: string;
}) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasNew, setHasNew] = useState(false);
  const [selectedNotification, setSelectedNotification] = useState<AppNotification | null>(null);
  const [pendingDeleteNotif, setPendingDeleteNotif] = useState<AppNotification | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const triggerBtnRef = useRef<HTMLButtonElement>(null);
  const isSuperAdmin =
    user?.role === 'Founder' || user?.email?.toLowerCase() === 'sapientman46@gmail.com';

  const syncFromCacheAndMaybeRefresh = React.useCallback(
    async (forceRefresh = false) => {
      if (!user) return;
      const companyId = user.companyId || '';
      const snap = erpService.getCachedNotificationsSnapshot(user.uid, companyId, isSuperAdmin);
      if (snap.data !== null) {
        setNotifications(snap.data);
      }
      if (!forceRefresh && snap.data !== null && !snap.isStale) {
        return;
      }
      setLoading(snap.data === null || forceRefresh);
      try {
        const data = await erpService.getNotifications(
          user.uid,
          companyId,
          isSuperAdmin,
          forceRefresh
        );
        setNotifications(filterVisibleNotifications(data, isSuperAdmin));
      } catch (error) {
        console.error('Error loading notifications:', error);
      } finally {
        setLoading(false);
      }
    },
    [user?.uid, user?.companyId, isSuperAdmin]
  );

  useEffect(() => {
    if (!user) return;
    syncFromCacheAndMaybeRefresh(false);

    const handleChanged = () => {
      syncFromCacheAndMaybeRefresh(false);
    };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, handleChanged);

    // Auto-refresh every 10 minutes instead of real-time listener to save quota
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (erpService.isQuotaCooldownActive()) return;
      syncFromCacheAndMaybeRefresh(false);
    }, 600000);
    return () => {
      clearInterval(interval);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, handleChanged);
    };
  }, [user?.uid, user?.companyId, isSuperAdmin, syncFromCacheAndMaybeRefresh]);

  useEffect(() => {
    if (isOpen && user) {
      syncFromCacheAndMaybeRefresh(false);
    }
  }, [isOpen, user?.uid, syncFromCacheAndMaybeRefresh]);

  useEffect(() => {
    if (!isOpen || selectedNotification || pendingDeleteNotif) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('[data-enterprise-modal="true"]')) return;
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        requestAnimationFrame(() => {
          triggerBtnRef.current?.focus({ preventScroll: true });
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedNotification, pendingDeleteNotif]);

  const requestDelete = (e: React.MouseEvent, notification: AppNotification) => {
    e.stopPropagation();
    setPendingDeleteNotif(notification);
  };

  const confirmDelete = async () => {
    if (!pendingDeleteNotif) return;
    const targetId = pendingDeleteNotif.id;
    setIsDeleting(true);
    try {
      await erpService.deleteNotification(targetId);
      setNotifications((prev) => prev.filter((n) => n.id !== targetId));
      if (selectedNotification?.id === targetId) setSelectedNotification(null);
      setPendingDeleteNotif(null);
    } catch (error) {
      console.error('Error deleting notification:', error);
      showNotification(t('notifWb.deleteError'), 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleMarkAsRead = async (e: React.MouseEvent | null, id: string) => {
    if (e) e.stopPropagation();
    if (!user) return;
    try {
      await erpService.markNotificationAsRead(id, user.uid);
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, readBy: Array.from(new Set([...(n.readBy || []), user.uid])) } : n
        )
      );
    } catch (error) {
      console.error('Error marking as read:', error);
    }
  };

  const handleMarkAsUnread = async (e: React.MouseEvent | null, id: string) => {
    if (e) e.stopPropagation();
    if (!user) return;
    try {
      await erpService.markNotificationAsUnread(id, user.uid);
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, readBy: (n.readBy || []).filter((uid) => uid !== user.uid) } : n
        )
      );
    } catch (error) {
      console.error('Error marking as unread:', error);
    }
  };

  const fetchNotifications = async (forceRefresh = true) => {
    if (!user) return;
    setLoading(true);
    try {
      const data = await erpService.getNotifications(
        user.uid,
        user.companyId || '',
        isSuperAdmin,
        forceRefresh
      );
      setNotifications(filterVisibleNotifications(data, isSuperAdmin));
    } catch (error) {
      console.error('Error fetching notifications:', error);
      showNotification(t('notifWb.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'success':
        return <CheckCircle className="w-4 h-4 text-emerald-500" />;
      case 'warning':
        return <AlertTriangle className="w-4 h-4 text-amber-500" />;
      case 'error':
        return <AlertCircle className="w-4 h-4 text-rose-500" />;
      case 'system_update':
        return <Activity className="w-4 h-4 text-indigo-500" />;
      default:
        return <Info className="w-4 h-4 text-blue-500" />;
    }
  };

  const unreadCount = getUnreadNotifications(notifications, user?.uid).length;

  return (
    <div className="relative">
      <button
        ref={triggerBtnRef}
        type="button"
        onClick={() => {
          setIsOpen(!isOpen);
          setHasNew(false);
        }}
        aria-expanded={isOpen}
        aria-label={t('notifCenter.title')}
        className={cn(
          'relative p-2 text-muted-foreground hover:text-foreground hover:bg-foreground/5 rounded-lg transition-colors cursor-pointer',
          triggerClassName
        )}
      >
        <Bell className={cn('w-5 h-5', hasNew && 'text-primary')} />
        {unreadCount > 0 && (
          <span
            className={cn(
              'absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full border-2 border-background shadow-sm',
              hasNew ? 'bg-primary' : 'bg-rose-500'
            )}
            title={`${unreadCount} unread notifications`}
            aria-label={`${unreadCount} unread notifications`}
          />
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <div
              data-modal-ignore="true"
              className="fixed inset-0 z-[505]"
              onClick={() => setIsOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: position === 'top' ? 8 : -8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: position === 'top' ? 8 : -8, scale: 0.97 }}
              className={cn(
                'absolute right-0 w-[calc(100vw-32px)] sm:w-[440px] z-[520]',
                position === 'top' ? 'top-[calc(100%+8px)] origin-top-right' : 'bottom-[calc(100%+8px)] origin-bottom-right'
              )}
            >
              <div className="relative z-[110] flex flex-col bg-card border border-border rounded-xl overflow-hidden shadow-[var(--shadow-modal)] ring-1 ring-black/5 dark:ring-white/5">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between bg-muted/40">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/15 flex items-center justify-center shrink-0">
                      <Bell className="w-4 h-4 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold text-foreground uppercase tracking-wider truncate">
                        {t('notifCenter.title')}
                      </h3>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {t('notifCenter.subtitle')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {unreadCount > 0 && (
                      <span className="px-2 py-0.5 text-[10px] bg-primary/10 text-primary border border-primary/20 rounded font-bold font-mono tabular-nums">
                        {t('notifCenter.newBadge').replace('{count}', String(unreadCount))}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      aria-label={t('common.close')}
                      className="p-1.5 hover:bg-muted rounded-lg transition-colors text-muted-foreground hover:text-foreground border border-transparent hover:border-border cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="max-h-[460px] overflow-y-auto divide-y divide-border/50 no-scrollbar">
                  {loading ? (
                    <div className="p-16 text-center">
                      <Loader2 className="w-6 h-6 animate-spin text-primary/50 mx-auto mb-3" />
                      <p className="text-[11px] text-muted-foreground font-mono">
                        {t('notifWb.loading')}
                      </p>
                    </div>
                  ) : notifications.length > 0 ? (
                    notifications.map((n) => {
                      const isRead = n.readBy?.includes(user?.uid || '');
                      return (
                        <div
                          key={n.id}
                          onClick={() => setSelectedNotification(n)}
                          className={cn(
                            'group px-4 py-3 hover:bg-muted/40 transition-colors cursor-pointer relative',
                            !isRead ? 'bg-primary/[0.03]' : 'opacity-85'
                          )}
                        >
                          {!isRead && (
                            <div className="absolute left-0 top-2 bottom-2 w-1 bg-primary rounded-r" />
                          )}
                          <div className="flex gap-3">
                            <div
                              className={cn(
                                'w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border',
                                !isRead
                                  ? 'bg-primary/10 text-primary border-primary/20'
                                  : 'bg-muted/60 text-muted-foreground border-border'
                              )}
                            >
                              {getIcon(n.type)}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2 mb-1">
                                <h4
                                  className={cn(
                                    'text-xs font-bold tracking-tight line-clamp-1',
                                    !isRead ? 'text-foreground' : 'text-muted-foreground'
                                  )}
                                >
                                  {n.title}
                                </h4>
                                {isSuperAdmin && (
                                  <button
                                    type="button"
                                    onClick={(e) => requestDelete(e, n)}
                                    title={t('notifWb.deleteBtn')}
                                    className="opacity-0 group-hover:opacity-100 p-1 text-rose-500/60 hover:text-rose-500 hover:bg-rose-500/10 rounded transition-all cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                              <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-2 mb-2.5">
                                {n.message}
                              </p>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground tabular-nums">
                                  <Clock className="w-3 h-3" />
                                  {safeFormatNotificationDate(n.sentAt, n.createdAt, 'dd MMM, HH:mm') || '—'}
                                </div>
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isRead) {
                                        handleMarkAsUnread(e, n.id);
                                      } else {
                                        handleMarkAsRead(e, n.id);
                                      }
                                    }}
                                    className="text-[10px] font-bold text-primary hover:underline cursor-pointer"
                                  >
                                    {isRead ? t('notifWb.markUnread') : t('notifWb.markRead')}
                                  </button>
                                  <Link
                                    to="/notifications"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setIsOpen(false);
                                    }}
                                    className="text-[10px] font-bold text-muted-foreground hover:text-foreground"
                                  >
                                    {t('notifCenter.details')}
                                  </Link>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-16 text-center">
                      <div className="w-12 h-12 rounded-xl bg-muted/40 flex items-center justify-center mx-auto mb-4 border border-border">
                        <Bell className="w-6 h-6 text-muted-foreground/40" />
                      </div>
                      <p className="text-xs text-foreground font-semibold">
                        {t('notifCenter.emptyTitle')}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        {t('notifCenter.emptySubtitle')}
                      </p>
                    </div>
                  )}
                </div>

                <div className="px-4 py-3 border-t border-border bg-muted/40 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => fetchNotifications(true)}
                    className="flex-1 h-9 flex items-center justify-center gap-2 text-xs font-semibold text-foreground bg-card hover:bg-muted rounded-lg border border-border transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
                    <span>{t('notifCenter.refresh')}</span>
                  </button>
                  <Link
                    to="/notifications"
                    onClick={() => setIsOpen(false)}
                    className="px-4 h-9 flex items-center justify-center gap-2 text-xs font-semibold text-primary-foreground bg-primary hover:opacity-90 rounded-lg transition-opacity"
                  >
                    {t('notifCenter.viewAll')}
                  </Link>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Full Notification Modal */}
      <EnterpriseModal
        isOpen={!!selectedNotification}
        onClose={() => setSelectedNotification(null)}
        title={selectedNotification?.title || t('notifWb.detailTitle')}
        subtitle={
          selectedNotification
            ? safeFormatNotificationDate(selectedNotification.sentAt, selectedNotification.createdAt, 'PPPP p') || undefined
            : undefined
        }
        icon={selectedNotification ? getIcon(selectedNotification.type) : <Bell className="w-5 h-5" />}
        size="lg"
        footer={
          selectedNotification ? (
            <div className="flex items-center justify-between w-full gap-3">
              <div className="flex gap-2">
                {selectedNotification.readBy?.includes(user?.uid || '') ? (
                  <button
                    type="button"
                    onClick={() => {
                      handleMarkAsUnread(null, selectedNotification.id);
                      setSelectedNotification({
                        ...selectedNotification,
                        readBy: selectedNotification.readBy?.filter((id) => id !== user?.uid),
                      });
                    }}
                    className="px-4 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground border border-border rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {t('notifWb.markUnread')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      handleMarkAsRead(null, selectedNotification.id);
                      setSelectedNotification({
                        ...selectedNotification,
                        readBy: [...(selectedNotification.readBy || []), user?.uid || ''],
                      });
                    }}
                    className="px-4 py-2 text-xs font-semibold bg-primary text-primary-foreground rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
                  >
                    {t('notifWb.markRead')}
                  </button>
                )}
              </div>

              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={(e) => requestDelete(e, selectedNotification)}
                  className="px-4 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {t('notifWb.deleteBtn')}
                </button>
              )}
            </div>
          ) : null
        }
      >
        {selectedNotification && (
          <div className="p-5 bg-muted/35 rounded-xl border border-border">
            <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">
              {selectedNotification.message}
            </p>
          </div>
        )}
      </EnterpriseModal>

      {/* Delete Confirmation Modal */}
      <EnterpriseModal
        isOpen={Boolean(pendingDeleteNotif)}
        onClose={() => {
          if (!isDeleting) setPendingDeleteNotif(null);
        }}
        title={t('notifWb.deleteConfirmTitle')}
        subtitle={pendingDeleteNotif?.title}
        icon={<Trash2 className="w-5 h-5 text-rose-500" />}
        size="md"
        className="max-w-md"
        closeOnEsc={!isDeleting}
        closeOnBackdropClick={!isDeleting}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setPendingDeleteNotif(null)}
              className="px-4 py-2 text-xs font-semibold border border-border rounded-lg text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={confirmDelete}
              className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('notifWb.deleteBtn')}</span>
            </button>
          </div>
        }
      >
        {pendingDeleteNotif && (
          <p className="text-sm text-foreground leading-relaxed">
            {t('notifWb.deleteConfirmBody').replace('{title}', pendingDeleteNotif.title)}
          </p>
        )}
      </EnterpriseModal>
    </div>
  );
}

