import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Bell,
  Info,
  AlertTriangle,
  CheckCircle,
  AlertCircle,
  Clock,
  Trash2,
  Activity,
  Check,
  Megaphone,
  X,
  Loader2,
} from 'lucide-react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { useNotification } from '../contexts/NotificationContext';
import { AppNotification } from '../types';
import { format } from 'date-fns';
import { cn, ensureDate } from '../lib/utils';
import { EnterpriseModal } from './ui/EnterpriseModal';
import {
  NotificationReadFilter,
  NotificationTypeFilter,
  NotificationWorkbench,
} from './notifications/NotificationWorkbench';
import {
  NOTIFICATIONS_CHANGED_EVENT,
  filterVisibleNotifications,
  getUnreadNotifications,
} from '../utils/notificationUtils';

export default function NotificationPage() {
  const { user, isSuperAdmin } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const { showNotification } = useNotification();
  const isWorkbenchMode = settings.notificationPageUiStyle !== 'classic';

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedNotification, setSelectedNotification] = useState<AppNotification | null>(null);
  const [pendingDeleteNotification, setPendingDeleteNotification] = useState<AppNotification | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [readFilter, setReadFilter] = useState<NotificationReadFilter>('all');
  const [typeFilter, setTypeFilter] = useState<NotificationTypeFilter>('all');
  const deleteConfirmBtnRef = useRef<HTMLButtonElement | null>(null);

  const loadNotifications = useCallback(
    async (forceRefresh = false) => {
      if (!user) return;
      const companyId = user.companyId || '';
      if (!forceRefresh) {
        const snap = erpService.getCachedNotificationsSnapshot(user.uid, companyId, isSuperAdmin);
        if (snap.data !== null) {
          setNotifications(snap.data);
          if (!snap.isStale) {
            setLoading(false);
            return;
          }
        }
      }
      setLoading(true);
      try {
        const data = await erpService.getNotifications(
          user.uid,
          companyId,
          isSuperAdmin,
          forceRefresh
        );
        setNotifications(filterVisibleNotifications(data, isSuperAdmin));
      } catch (err) {
        console.error('Error loading notifications:', err);
        showNotification(t('notifWb.loadError'), 'error');
      } finally {
        setLoading(false);
      }
    },
    [user, isSuperAdmin, showNotification, t]
  );

  useEffect(() => {
    loadNotifications(false);
  }, [loadNotifications]);

  useEffect(() => {
    const handleChanged = () => {
      loadNotifications(false);
    };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, handleChanged);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, handleChanged);
  }, [loadNotifications]);

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDeleteNotification) return;
    const targetId = pendingDeleteNotification.id;
    setDeleting(true);
    try {
      await erpService.deleteNotification(targetId);
      setNotifications((prev) => prev.filter((n) => n.id !== targetId));
      if (selectedNotification?.id === targetId) setSelectedNotification(null);
      setPendingDeleteNotification(null);
      showNotification(t('common.deleteSuccess'));
    } catch (error) {
      console.error('Error deleting notification:', error);
      showNotification(t('notifWb.deleteError'), 'error');
    } finally {
      setDeleting(false);
    }
  }, [pendingDeleteNotification, selectedNotification?.id, showNotification, t]);

  useEffect(() => {
    if (!pendingDeleteNotification) return;
    const raf = requestAnimationFrame(() => {
      deleteConfirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !deleting) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'BUTTON' && document.activeElement?.getAttribute('data-confirm-cancel') === 'true') {
          return;
        }
        e.preventDefault();
        handleConfirmDelete();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingDeleteNotification, deleting, handleConfirmDelete]);

  const handleMarkAsRead = useCallback(
    async (id: string) => {
      if (!user) return;
      try {
        await erpService.markNotificationAsRead(id, user.uid);
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === id
              ? { ...n, readBy: Array.from(new Set([...(n.readBy || []), user.uid])) }
              : n
          )
        );
        setSelectedNotification((prev) =>
          prev && prev.id === id
            ? { ...prev, readBy: Array.from(new Set([...(prev.readBy || []), user.uid])) }
            : prev
        );
      } catch (error) {
        console.error('Error marking as read:', error);
      }
    },
    [user]
  );

  const handleMarkAsUnread = useCallback(
    async (id: string) => {
      if (!user) return;
      try {
        await erpService.markNotificationAsUnread(id, user.uid);
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === id
              ? { ...n, readBy: (n.readBy || []).filter((uid) => uid !== user.uid) }
              : n
          )
        );
        setSelectedNotification((prev) =>
          prev && prev.id === id
            ? { ...prev, readBy: (prev.readBy || []).filter((uid) => uid !== user.uid) }
            : prev
        );
      } catch (error) {
        console.error('Error marking as unread:', error);
      }
    },
    [user]
  );

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notifications.filter((n) => {
      const isRead = Boolean(n.readBy?.includes(user?.uid || ''));
      if (readFilter === 'unread' && isRead) return false;
      if (readFilter === 'read' && !isRead) return false;
      if (typeFilter !== 'all' && n.type !== typeFilter) return false;
      if (!q) return true;
      return (
        String(n.title || '').toLowerCase().includes(q) ||
        String(n.message || '').toLowerCase().includes(q) ||
        String(n.type || '').toLowerCase().includes(q)
      );
    });
  }, [notifications, searchQuery, readFilter, typeFilter, user?.uid]);

  const getIcon = (type: string) => {
    switch (type) {
      case 'success':
        return <CheckCircle className="w-5 h-5 text-emerald-500" />;
      case 'warning':
        return <AlertTriangle className="w-5 h-5 text-amber-500" />;
      case 'error':
        return <AlertCircle className="w-5 h-5 text-rose-500" />;
      case 'system_update':
        return <Activity className="w-5 h-5 text-indigo-500" />;
      case 'announcement':
        return <Megaphone className="w-5 h-5 text-indigo-500" />;
      default:
        return <Info className="w-5 h-5 text-blue-500" />;
    }
  };

  const formatNotifFullDate = (raw: any) => {
    if (!raw) return '—';
    try {
      const d = ensureDate(raw);
      return isNaN(d.getTime()) ? '—' : format(d, 'PPPP p');
    } catch {
      return '—';
    }
  };

  const unreadCount = getUnreadNotifications(notifications, user?.uid).length;
  const selectedIsRead = Boolean(selectedNotification?.readBy?.includes(user?.uid || ''));

  return (
    <>
      {isWorkbenchMode ? (
        <NotificationWorkbench
          notifications={notifications}
          filteredNotifications={filteredNotifications}
          currentUserId={user?.uid || ''}
          isSuperAdmin={isSuperAdmin}
          loading={loading}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          readFilter={readFilter}
          onReadFilterChange={setReadFilter}
          typeFilter={typeFilter}
          onTypeFilterChange={setTypeFilter}
          onSelectNotification={(n) => setSelectedNotification(n)}
          onToggleRead={(n) => {
            const isRead = Boolean(n.readBy?.includes(user?.uid || ''));
            if (isRead) {
              handleMarkAsUnread(n.id);
            } else {
              handleMarkAsRead(n.id);
            }
          }}
          onRequestDelete={(n) => setPendingDeleteNotification(n)}
          onRefresh={() => loadNotifications(true)}
          onResetFilters={() => {
            setSearchQuery('');
            setReadFilter('all');
            setTypeFilter('all');
          }}
          isModalOpen={Boolean(selectedNotification || pendingDeleteNotification)}
        />
      ) : (
        <div className="p-4 sm:p-6 lg:p-8 space-y-8 max-w-4xl mx-auto">
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-2xl font-bold text-foreground flex items-center gap-3">
                <Bell className="w-6 h-6 text-primary" />
                {t('notifWb.title')}
              </h1>
              <p className="text-sm text-muted-foreground">{t('notifWb.subtitle')}</p>
            </div>
            {unreadCount > 0 && (
              <div className="px-4 py-2 bg-rose-500/10 text-rose-500 rounded-lg text-xs font-bold uppercase tracking-widest border border-rose-500/20">
                {t('notifWb.unreadBadge', { count: unreadCount })}
              </div>
            )}
          </header>

          <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
            <div className="divide-y divide-border">
              {loading ? (
                <div className="p-20 text-center">
                  <Clock className="w-8 h-8 animate-spin text-primary mx-auto mb-4" />
                  <p className="text-sm text-muted-foreground uppercase tracking-widest font-bold">
                    {t('notifWb.loading')}
                  </p>
                </div>
              ) : notifications.length > 0 ? (
                notifications.map((n) => {
                  const isRead = n.readBy?.includes(user?.uid || '');
                  return (
                    <div
                      key={n.id}
                      className={cn(
                        'p-6 hover:bg-muted/30 transition-all group relative cursor-pointer',
                        !isRead && 'bg-primary/5'
                      )}
                      onClick={() => setSelectedNotification(n)}
                    >
                      {!isRead && <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary" />}
                      <div className="flex gap-6">
                        <div className="mt-1 p-2 bg-muted rounded-xl">{getIcon(n.type)}</div>
                        <div className="flex-1 space-y-2">
                          <div className="flex items-start justify-between gap-4">
                            <div className="space-y-1">
                              <h3
                                className={cn(
                                  'text-base font-bold text-foreground',
                                  !isRead && 'text-primary'
                                )}
                              >
                                {n.title}
                              </h3>
                              <p className="text-[10px] text-muted-foreground font-mono uppercase tracking-widest">
                                {formatNotifFullDate(n.sentAt || n.createdAt)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  isRead ? handleMarkAsUnread(n.id) : handleMarkAsRead(n.id);
                                }}
                                className={cn(
                                  'p-2 rounded-lg transition-all cursor-pointer',
                                  isRead
                                    ? 'text-muted-foreground hover:bg-foreground/5'
                                    : 'text-primary bg-primary/10 hover:bg-primary/20'
                                )}
                                title={isRead ? t('notifWb.markUnread') : t('notifWb.markRead')}
                              >
                                {isRead ? <X className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                              </button>
                              {isSuperAdmin && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPendingDeleteNotification(n);
                                  }}
                                  className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-lg transition-all opacity-0 group-hover:opacity-100 cursor-pointer"
                                  title={t('notifWb.deleteBtn')}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2 max-w-2xl">
                            {n.message}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="p-24 text-center">
                  <Bell className="w-16 h-16 text-muted-foreground mx-auto mb-6 opacity-10" />
                  <p className="text-sm text-muted-foreground uppercase tracking-widest font-bold">
                    {t('notifWb.emptyState')}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full Notification Detail Modal */}
      <EnterpriseModal
        isOpen={Boolean(selectedNotification)}
        onClose={() => setSelectedNotification(null)}
        title={t('notifWb.detailTitle')}
        icon={selectedNotification ? getIcon(selectedNotification.type) : <Bell className="w-4 h-4" />}
        size="xl"
        footer={
          selectedNotification ? (
            <div className="flex items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-2">
                {selectedIsRead ? (
                  <button
                    type="button"
                    onClick={() => handleMarkAsUnread(selectedNotification.id)}
                    className="px-4 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground border border-border rounded-lg hover:bg-muted transition-colors cursor-pointer"
                  >
                    {t('notifWb.markUnread')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleMarkAsRead(selectedNotification.id)}
                    className="px-4 py-2 text-xs font-bold bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors cursor-pointer"
                  >
                    {t('notifWb.markRead')}
                  </button>
                )}
              </div>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setPendingDeleteNotification(selectedNotification)}
                  className="px-4 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                >
                  {t('notifWb.deleteBtn')}
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {selectedNotification && (
          <div className="space-y-5">
            <div className="space-y-2">
              <h4 className="text-xl font-bold text-foreground leading-tight">
                {selectedNotification.title}
              </h4>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  {formatNotifFullDate(selectedNotification.sentAt || selectedNotification.createdAt)}
                </span>
                <span className="px-2 py-0.5 bg-muted rounded text-[10px] font-bold uppercase tracking-widest border border-border">
                  {selectedNotification.type}
                </span>
              </div>
            </div>

            <div className="p-5 bg-muted/30 rounded-xl border border-border/60">
              <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">
                {selectedNotification.message}
              </p>
            </div>
          </div>
        )}
      </EnterpriseModal>

      {/* Delete Confirmation Modal */}
      <EnterpriseModal
        isOpen={Boolean(pendingDeleteNotification)}
        onClose={() => {
          if (!deleting) setPendingDeleteNotification(null);
        }}
        title={t('notifWb.deleteConfirmTitle')}
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              data-modal-cancel="true"
              data-confirm-cancel="true"
              onClick={() => setPendingDeleteNotification(null)}
              disabled={deleting}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={deleteConfirmBtnRef}
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="px-5 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-rose-700 transition-colors disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {t('common.delete')}
            </button>
          </div>
        }
      >
        <p className="text-sm text-foreground leading-relaxed">
          {t('notifWb.deleteConfirmBody', { title: pendingDeleteNotification?.title || '' })}
        </p>
      </EnterpriseModal>
    </>
  );
}
