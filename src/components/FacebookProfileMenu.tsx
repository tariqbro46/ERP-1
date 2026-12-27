import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Settings,
  HelpCircle,
  LogOut,
  ChevronRight,
  Bell,
  User,
  Shield,
  BookOpen,
  Link2,
  Moon,
  ArrowLeft,
  Trash2,
  Clock,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { erpService } from '../services/erpService';
import { AppNotification } from '../types';
import { format } from 'date-fns';
import { cn, ensureDate } from '../lib/utils';
import { ResilientImage } from './ImageNotFoundFrame';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { resolveUserAvatar } from '../utils/avatarPresets';
import {
  NOTIFICATIONS_CHANGED_EVENT,
  filterVisibleNotifications,
  getUnreadNotifications,
} from '../utils/notificationUtils';

interface FacebookProfileMenuProps {
  isOpen: boolean;
  onClose: () => void;
  uiStyle?: string;
  onNotificationsUpdated?: () => void;
  unreadNotificationCount?: number;
  draftNotificationCount?: number;
}

type MenuSection = 'main' | 'help' | 'notifications' | 'theme' | 'cache';

export default function FacebookProfileMenu({
  isOpen,
  onClose,
  onNotificationsUpdated,
  unreadNotificationCount,
  draftNotificationCount = 0,
}: FacebookProfileMenuProps) {
  const { user, logout, isAdmin, isSuperAdmin, isFounder } = useAuth();
  const { theme, setTheme } = useTheme();
  const { t, language } = useLanguage();
  const { showTopbarNotifications } = useSettings();
  const { showNotification } = useNotification();
  const navigate = useNavigate();

  const [activeMenu, setActiveMenu] = useState<MenuSection>('main');
  const [profilePic, setProfilePic] = useState<string>('');
  const [isUploading, setIsUploading] = useState(false);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [pendingDeleteNotif, setPendingDeleteNotif] = useState<AppNotification | null>(null);
  const [isDeletingNotif, setIsDeletingNotif] = useState(false);
  const [isClearingCache, setIsClearingCache] = useState(false);

  const handleRefreshCurrentReport = () => {
    erpService.requestCurrentReportRefresh(user?.companyId);
    showNotification(
      language === 'bn' ? 'বর্তমান রিপোর্ট রিফ্রেশ হচ্ছে' : 'Refreshing current report',
      'success'
    );
    onClose();
  };

  const handleResyncData = () => {
    if (!user?.companyId) return;
    setIsClearingCache(true);
    try {
      const res = erpService.resyncCompanyData(user.companyId);
      if (res.synced) {
        showNotification(
          language === 'bn'
            ? 'ডেটা রি-সিঙ্ক শুরু হয়েছে (প্রিলোড ছাড়াই)'
            : 'Targeted data re-sync started',
          'success'
        );
      } else {
        showNotification(
          language === 'bn'
            ? 'কোটা কুলডাউন বা অফলাইনের কারণে লোকাল ক্যাশ রাখা হয়েছে'
            : 'Kept local cache (quota cooldown or offline)',
          'warning'
        );
      }
    } catch {
      showNotification(t('profileMenu.cacheClearFailed'), 'error');
    } finally {
      setIsClearingCache(false);
      onClose();
    }
  };

  const handleLocalUiReset = () => {
    try {
      setIsClearingCache(true);
      erpService.localUiReset();
      showNotification(
        language === 'bn'
          ? 'লোকাল UI ক্যাশ রিসেট সম্পন্ন (০ রিড, ডিফল্ট সংরক্ষিত)'
          : 'Local UI cache reset complete (0 reads, defaults preserved)',
        'success'
      );
      onClose();
    } catch (err) {
      console.error('Failed resetting local UI cache:', err);
      showNotification(t('profileMenu.cacheClearFailed'), 'error');
    } finally {
      setIsClearingCache(false);
    }
  };

  useEffect(() => {
    setProfilePic(resolveUserAvatar(user?.photoURL, user?.avatarPresetId));
  }, [user?.photoURL, user?.avatarPresetId, user?.email]);

  useEffect(() => {
    if (!isOpen) {
      setActiveMenu('main');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || pendingDeleteNotif) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('[data-enterprise-modal="true"]')) return;
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, pendingDeleteNotif, onClose]);

  const syncMenuNotifications = React.useCallback(
    async (allowWhenTopbarOff = false) => {
      if (!user) {
        setNotifications([]);
        setLoadingNotifications(false);
        return;
      }
      if (!allowWhenTopbarOff && showTopbarNotifications === false) {
        setNotifications([]);
        setLoadingNotifications(false);
        return;
      }
      const companyId = user.companyId || '';
      const snap = erpService.getCachedNotificationsSnapshot(user.uid, companyId, isSuperAdmin);
      if (snap.data !== null) {
        setNotifications(snap.data);
        setLoadingNotifications(false);
      }
      if (snap.data !== null && !snap.isStale) {
        return;
      }
      setLoadingNotifications(snap.data === null);
      try {
        const list = await erpService.getNotifications(user.uid, companyId, isSuperAdmin, false);
        setNotifications(filterVisibleNotifications(list, isSuperAdmin));
      } catch (err) {
        console.error('Error loading menu notifications:', err);
      } finally {
        setLoadingNotifications(false);
      }
    },
    [user?.uid, user?.companyId, isSuperAdmin, showTopbarNotifications]
  );

  // Immediately hydrate from shared cache on open and when opening Recent Notifications submenu
  useEffect(() => {
    if (!isOpen || !user) return;
    syncMenuNotifications(activeMenu === 'notifications');
  }, [isOpen, activeMenu, user?.uid, syncMenuNotifications]);

  // Keep menu notifications and unread badge in sync whenever notifications change anywhere
  useEffect(() => {
    if (!user) return;
    const handleChanged = () => {
      if (isOpen || showTopbarNotifications !== false) {
        syncMenuNotifications(activeMenu === 'notifications');
      }
    };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, handleChanged);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, handleChanged);
  }, [isOpen, activeMenu, user?.uid, showTopbarNotifications, syncMenuNotifications]);

  const unreadCount = getUnreadNotifications(notifications, user?.uid).length;
  const effectiveUnreadCount =
    typeof unreadNotificationCount === 'number' ? unreadNotificationCount : unreadCount;
  const hasUnreadNotifications = effectiveUnreadCount > 0;
  const hasPrivilegedItems = isSuperAdmin || isFounder || isAdmin;

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = async () => {
        const maxBytes = 100 * 1024;
        let max_size = 180;
        let quality = 0.85;
        let compressedBase64 = '';

        for (let attempt = 0; attempt < 6; attempt++) {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          if (width > height) {
            if (width > max_size) {
              height *= max_size / width;
              width = max_size;
            }
          } else if (height > max_size) {
            width *= max_size / height;
            height = max_size;
          }
          canvas.width = Math.max(1, Math.round(width));
          canvas.height = Math.max(1, Math.round(height));

          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          compressedBase64 = canvas.toDataURL('image/jpeg', quality);
          if (compressedBase64.length < maxBytes) break;
          quality = Math.max(0.3, quality - 0.15);
          max_size = Math.max(96, Math.round(max_size * 0.8));
        }

        if (compressedBase64.length >= maxBytes) {
          showNotification(t('profileMenu.avatarUploadFailed'), 'error');
          return;
        }

        try {
          setIsUploading(true);
          const result = await erpService.updateUserProfileFields(user.uid, {
            photoURL: compressedBase64,
          });
          if (result.updated) {
            setProfilePic(compressedBase64);
            try {
              const extKey = `user_profile_ext_${user.uid}`;
              const rawExt = localStorage.getItem(extKey);
              const parsedExt = rawExt ? JSON.parse(rawExt) : null;
              const existingExtData =
                parsedExt && typeof parsedExt.data === 'object' && parsedExt.data
                  ? parsedExt.data
                  : {};
              localStorage.setItem(
                extKey,
                JSON.stringify({
                  data: { ...existingExtData, photoURL: compressedBase64 },
                  timestamp: Date.now(),
                })
              );
            } catch {
              // Ignore storage errors
            }
            try {
              const rawAuth = localStorage.getItem('cached_auth_profile');
              if (rawAuth) {
                const parsedAuth = JSON.parse(rawAuth);
                if (parsedAuth && parsedAuth.uid === user.uid) {
                  localStorage.setItem(
                    'cached_auth_profile',
                    JSON.stringify({ ...parsedAuth, photoURL: compressedBase64 })
                  );
                }
              }
            } catch {
              // Ignore storage errors
            }
            erpService._patchUserCache(user.uid, { photoURL: compressedBase64 }, user.companyId);
          } else {
            showNotification(
              language === 'bn'
                ? 'কোটা কুলডাউন বা অফলাইনের কারণে প্রোফাইল ছবি আপডেট বন্ধ আছে'
                : 'Avatar update paused (quota cooldown or offline)',
              'warning'
            );
          }
        } catch (err) {
          console.error('Failed uploading profile picture:', err);
          showNotification(t('profileMenu.avatarUploadFailed'), 'error');
        } finally {
          setIsUploading(false);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleMarkAsRead = async (id: string) => {
    if (!user) return;
    try {
      await erpService.markNotificationAsRead(id, user.uid);
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, readBy: Array.from(new Set([...(n.readBy || []), user.uid])) } : n
        )
      );
      onNotificationsUpdated?.();
    } catch (err) {
      console.error(err);
    }
  };

  const confirmDeleteNotification = async () => {
    if (!pendingDeleteNotif) return;
    const targetId = pendingDeleteNotif.id;
    setIsDeletingNotif(true);
    try {
      await erpService.deleteNotification(targetId);
      setNotifications((prev) => prev.filter((n) => n.id !== targetId));
      onNotificationsUpdated?.();
      setPendingDeleteNotif(null);
    } catch (err) {
      console.error(err);
      showNotification(t('notifWb.deleteError'), 'error');
    } finally {
      setIsDeletingNotif(false);
    }
  };

  if (!isOpen && !pendingDeleteNotif) return null;

  return (
    <>
      {isOpen && (
        <div
          role="menu"
          className="absolute top-[calc(100%+8px)] right-0 w-[360px] max-w-[calc(100vw-24px)] bg-card border border-border shadow-[var(--shadow-modal)] rounded-xl z-[9000] overflow-hidden leading-normal text-foreground ring-1 ring-black/5 dark:ring-white/5"
        >
          <input
            type="file"
            id="fb-profile-photo-upload"
            accept="image/*"
            onChange={handleImageChange}
            className="hidden"
          />

          <AnimatePresence mode="wait">
            {activeMenu === 'main' && (
              <motion.div
                key="main"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.14 }}
                className="p-3.5 flex flex-col max-h-[85vh]"
              >
                {/* Workbench Profile Summary Card */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    navigate('/profile');
                    onClose();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      navigate('/profile');
                      onClose();
                    }
                  }}
                  className="group/card bg-muted/35 border border-border hover:bg-muted/60 rounded-lg p-3 transition-colors cursor-pointer shrink-0"
                  title={t('profileMenu.openProfileTitle')}
                >
                  <div className="flex items-center gap-3">
                    <div className="relative shrink-0 select-none">
                      <div className="w-12 h-12 rounded-lg border border-border overflow-hidden bg-muted flex items-center justify-center">
                        {isUploading ? (
                          <Loader2 className="w-5 h-5 text-primary animate-spin" />
                        ) : (
                          <ResilientImage
                            src={profilePic || resolveUserAvatar(user?.photoURL, user?.avatarPresetId)}
                            alt={t('profileMenu.avatarAlt')}
                            className="w-full h-full object-cover"
                            fallbackClassName="w-full h-full border-0 rounded-none"
                            compact
                          />
                        )}
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-bold text-foreground truncate flex items-center gap-1.5 leading-tight">
                        <span className="truncate">{user?.displayName || t('profileMenu.defaultUser')}</span>
                        {isSuperAdmin && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-primary/10 text-primary border border-primary/20 shrink-0">
                            {t('profileMenu.founderTag')}
                          </span>
                        )}
                      </h4>
                      <p className="text-[11px] text-muted-foreground font-medium truncate mt-0.5">
                        {user?.email}
                      </p>
                      <p className="text-[10px] font-semibold text-primary mt-1 font-mono uppercase tracking-wider truncate">
                        {user?.role || t('profileMenu.defaultRole')}
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-border mt-2.5 pt-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-primary group-hover/card:underline">
                      {t('profileMenu.viewProfile')}
                    </span>
                    <span className="text-[9px] font-bold uppercase bg-highlight/10 text-highlight border border-highlight/20 rounded px-2 py-0.5 font-mono">
                      {t('profileMenu.activeSession')}
                    </span>
                  </div>
                </div>

                <div className="h-px bg-border my-2.5 shrink-0" />

                <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setActiveMenu('notifications')}
                      className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted/70 transition-colors text-left group cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/15 flex items-center justify-center shrink-0">
                          <Bell className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold text-xs block text-foreground truncate">
                            {t('profileMenu.notifications')}
                          </span>
                          <span className="text-[10px] text-muted-foreground block truncate">
                            {t('profileMenu.notificationsDesc')}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 pl-2">
                        {hasUnreadNotifications && (
                          <span
                            className="w-2 h-2 rounded-full bg-rose-500 ring-2 ring-card shrink-0"
                            title={
                              language === 'bn'
                                ? `${effectiveUnreadCount}টি অপঠিত নোটিফিকেশন`
                                : `${effectiveUnreadCount} unread notifications`
                            }
                            aria-label={
                              language === 'bn'
                                ? `${effectiveUnreadCount}টি অপঠিত নোটিফিকেশন`
                                : `${effectiveUnreadCount} unread notifications`
                            }
                          />
                        )}
                        <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveMenu('help')}
                      className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted/70 transition-colors text-left group cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/15 flex items-center justify-center shrink-0">
                          <HelpCircle className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold text-xs block text-foreground truncate">
                            {t('profileMenu.helpSupport')}
                          </span>
                          <span className="text-[10px] text-muted-foreground block truncate">
                            {t('profileMenu.helpSupportDesc')}
                          </span>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveMenu('theme')}
                      className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted/70 transition-colors text-left group cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/15 flex items-center justify-center shrink-0">
                          <Moon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold text-xs block text-foreground truncate">
                            {t('profileMenu.displayOptions')}
                          </span>
                          <span className="text-[10px] text-muted-foreground block truncate">
                            {t('profileMenu.displayOptionsDesc')}
                          </span>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveMenu('cache')}
                      className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted/70 transition-colors text-left group cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/15 flex items-center justify-center shrink-0">
                          <RefreshCw className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold text-xs block text-foreground truncate">
                            {language === 'bn' ? 'ডেটা ও ক্যাশ' : 'Data & Cache'}
                          </span>
                          <span className="text-[10px] text-muted-foreground block truncate">
                            {language === 'bn'
                              ? 'রিফ্রেশ, সিঙ্ক ও UI রিসেট'
                              : 'Refresh, sync & reset UI'}
                          </span>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </button>
                  </div>

                  {hasPrivilegedItems && (
                    <div className="mt-2.5 pt-2.5 border-t border-border/70 space-y-1">
                      <p className="px-2 pb-0.5 text-[9px] font-mono font-semibold uppercase tracking-wider text-muted-foreground truncate">
                        {isSuperAdmin || isFounder
                          ? language === 'bn'
                            ? 'ফাউন্ডার ও অ্যাডমিন'
                            : 'Founder & Admin'
                          : language === 'bn'
                          ? 'অ্যাডমিন'
                          : 'Admin'}
                      </p>

                      {isSuperAdmin && (
                        <>
                          <Link
                            to="/founder"
                            onClick={onClose}
                            className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted/70 transition-colors text-left group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/15 flex items-center justify-center shrink-0">
                                <Shield className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <span className="font-semibold text-xs block text-foreground truncate">
                                  {t('profileMenu.founderControl')}
                                </span>
                                <span className="text-[10px] text-muted-foreground block truncate">
                                  {t('profileMenu.founderControlDesc')}
                                </span>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform shrink-0" />
                          </Link>

                          <Link
                            to="/founder/content/notifications"
                            onClick={onClose}
                            className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted/70 transition-colors text-left group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/15 flex items-center justify-center shrink-0">
                                <Bell className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <span className="font-semibold text-xs block text-foreground truncate">
                                  {language === 'bn'
                                    ? 'রিলিজ ও সিস্টেম নোটিফিকেশন'
                                    : 'Release & System Alerts'}
                                </span>
                                <span className="text-[10px] text-muted-foreground block truncate">
                                  {language === 'bn'
                                    ? 'ড্রাফট রিভিউ, এডিট ও সেন্ড করুন'
                                    : 'Review, edit & publish release drafts'}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 pl-2">
                              {draftNotificationCount > 0 && (
                                <span className="bg-amber-500 text-white rounded text-[10px] font-bold font-mono tabular-nums px-1.5 py-0.5">
                                  {draftNotificationCount}
                                </span>
                              )}
                              <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                            </div>
                          </Link>
                        </>
                      )}

                      {isFounder && (
                        <Link
                          to="/founder-desk"
                          onClick={onClose}
                          className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted/70 transition-colors text-left group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/15 flex items-center justify-center shrink-0">
                              <Link2 className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <span className="font-semibold text-xs block text-foreground truncate">
                                {t('profileMenu.founderDocsDesk')}
                              </span>
                              <span className="text-[10px] text-muted-foreground block truncate">
                                {t('profileMenu.founderDocsDeskDesc')}
                              </span>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform shrink-0" />
                        </Link>
                      )}

                      {isAdmin && (
                        <Link
                          to="/users"
                          onClick={onClose}
                          className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted/70 transition-colors text-left group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/15 flex items-center justify-center shrink-0">
                              <User className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <span className="font-semibold text-xs block text-foreground truncate">
                                {t('profileMenu.userManagement')}
                              </span>
                              <span className="text-[10px] text-muted-foreground block truncate">
                                {t('profileMenu.userManagementDesc')}
                              </span>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform shrink-0" />
                        </Link>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-2.5 mt-2.5 border-t border-border shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      onClose();
                      await logout();
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors text-left font-bold text-xs uppercase tracking-wider cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-rose-500/10 border border-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                      <LogOut className="w-4 h-4" />
                    </div>
                    <span className="truncate">{t('profileMenu.signOut')}</span>
                  </button>
                </div>
              </motion.div>
            )}

            {activeMenu === 'help' && (
              <motion.div
                key="help"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.14 }}
                className="p-3.5 space-y-3"
              >
                <div className="flex items-center gap-2 pb-2 border-b border-border">
                  <button
                    type="button"
                    onClick={() => setActiveMenu('main')}
                    className="p-1.5 hover:bg-muted rounded-lg transition-colors cursor-pointer"
                    title={t('profileMenu.backToMenu')}
                  >
                    <ArrowLeft className="w-4 h-4 text-muted-foreground" />
                  </button>
                  <h3 className="font-bold text-sm text-foreground">{t('profileMenu.helpSupport')}</h3>
                </div>

                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate('/instructions');
                    }}
                    className="w-full flex items-center gap-3 p-2.5 rounded-lg hover:bg-muted/70 text-left transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/15 flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-xs text-foreground">{t('profileMenu.systemGuide')}</h4>
                      <p className="text-[10px] text-muted-foreground">{t('profileMenu.systemGuideDesc')}</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate('/settings');
                    }}
                    className="w-full flex items-center gap-3 p-2.5 rounded-lg hover:bg-muted/70 text-left transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-muted text-foreground border border-border flex items-center justify-center shrink-0">
                      <Settings className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-xs text-foreground">{t('profileMenu.branchSettings')}</h4>
                      <p className="text-[10px] text-muted-foreground">{t('profileMenu.branchSettingsDesc')}</p>
                    </div>
                  </button>

                  <div className="border-t border-border/60 my-2 pt-2" />
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-muted/30 border border-border">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/15 flex items-center justify-center shrink-0">
                        <BookOpen className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-semibold text-xs text-foreground leading-tight">
                          {t('profileMenu.systemGuideBtn')}
                        </h4>
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          {t('profileMenu.showOnDashboard')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      id="system-guide-toggle-btn"
                      onClick={async () => {
                        if (!user) return;
                        try {
                          const currentVal = user.showSystemGuide ?? true;
                          const result = await erpService.updateUserProfileFields(user.uid, {
                            showSystemGuide: !currentVal,
                          });
                          if (!result.updated) {
                            showNotification(
                              language === 'bn'
                                ? 'কোটা কুলডাউন বা অফলাইনের কারণে আপডেট সংরক্ষণ করা যায়নি'
                                : 'Setting update paused (quota cooldown or offline)',
                              'warning'
                            );
                          }
                        } catch (e) {
                          console.error('Failed to update system guide visibility:', e);
                        }
                      }}
                      className={cn(
                        'relative inline-flex h-5.5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out',
                        (user?.showSystemGuide ?? true)
                          ? 'bg-highlight'
                          : 'bg-muted-foreground/30'
                      )}
                      title={t('profileMenu.toggleGuideTooltip')}
                    >
                      <span
                        className={cn(
                          'pointer-events-none inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition duration-200 ease-in-out',
                          (user?.showSystemGuide ?? true) ? 'translate-x-4.5' : 'translate-x-0'
                        )}
                      />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {activeMenu === 'theme' && (
              <motion.div
                key="theme"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.14 }}
                className="p-3.5 space-y-3"
              >
                <div className="flex items-center gap-2 pb-2 border-b border-border">
                  <button
                    type="button"
                    onClick={() => setActiveMenu('main')}
                    className="p-1.5 hover:bg-muted rounded-lg transition-colors cursor-pointer"
                    title={t('profileMenu.backToMenu')}
                  >
                    <ArrowLeft className="w-4 h-4 text-muted-foreground" />
                  </button>
                  <h3 className="font-bold text-sm text-foreground">{t('profileMenu.displayThemeTitle')}</h3>
                </div>

                <div className="space-y-2.5">
                  <p className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                    {t('profileMenu.chooseTheme')}
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {(['light', 'dark', 'emerald', 'amber', 'rose', 'slate', 'classic'] as const).map((tKey) => {
                      const isCur = theme === tKey;
                      return (
                        <button
                          key={tKey}
                          type="button"
                          onClick={() => setTheme(tKey)}
                          className={cn(
                            'p-2 rounded-lg border transition-all flex flex-col items-center gap-1.5 cursor-pointer',
                            isCur
                              ? 'border-primary bg-primary/10 text-primary font-bold'
                              : 'border-border hover:border-muted-foreground bg-transparent'
                          )}
                        >
                          <div
                            className={cn(
                              'w-4 h-4 rounded-full shadow-sm shrink-0',
                              tKey === 'light'
                                ? 'bg-white border border-slate-200'
                                : tKey === 'dark'
                                ? 'bg-zinc-900 border border-zinc-800'
                                : tKey === 'emerald'
                                ? 'bg-emerald-500'
                                : tKey === 'amber'
                                ? 'bg-amber-500'
                                : tKey === 'rose'
                                ? 'bg-rose-500'
                                : tKey === 'slate'
                                ? 'bg-slate-500'
                                : 'bg-teal-600'
                            )}
                          />
                          <span className="text-[9px] font-bold uppercase truncate max-w-full tracking-wider">
                            {tKey}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {activeMenu === 'cache' && (
              <motion.div
                key="cache"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.14 }}
                className="p-3.5 space-y-3"
              >
                <div className="flex items-center gap-2 pb-2 border-b border-border">
                  <button
                    type="button"
                    onClick={() => setActiveMenu('main')}
                    className="p-1.5 hover:bg-muted rounded-lg transition-colors cursor-pointer"
                    title={t('profileMenu.backToMenu')}
                  >
                    <ArrowLeft className="w-4 h-4 text-muted-foreground" />
                  </button>
                  <h3 className="font-bold text-sm text-foreground">
                    {language === 'bn' ? 'ডেটা ও ক্যাশ' : 'Data & Cache'}
                  </h3>
                </div>

                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={handleRefreshCurrentReport}
                    className="w-full flex items-center justify-between gap-2 p-2.5 rounded-lg hover:bg-muted/70 transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/15 flex items-center justify-center shrink-0">
                        <RefreshCw className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="font-semibold text-xs block text-foreground">
                          {language === 'bn'
                            ? 'বর্তমান রিপোর্ট রিফ্রেশ'
                            : 'Refresh Current Report'}
                        </span>
                        <span className="text-[10px] text-muted-foreground block truncate">
                          {language === 'bn'
                            ? 'শুধু খোলা পেজটি আপডেট করুন'
                            : 'Reload active report view only'}
                        </span>
                      </div>
                    </div>
                    <span className="min-w-[52px] text-center text-[10px] font-mono font-bold uppercase bg-muted px-2 py-0.5 rounded text-sky-700 dark:text-sky-300 border border-border shrink-0">
                      {language === 'bn' ? 'রিফ্রেশ' : 'RUN'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResyncData}
                    disabled={isClearingCache}
                    className="w-full flex items-center justify-between gap-2 p-2.5 rounded-lg hover:bg-muted/70 disabled:opacity-60 transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/15 flex items-center justify-center shrink-0">
                        {isClearingCache ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <RefreshCw className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <span className="font-semibold text-xs block text-foreground">
                          {language === 'bn' ? 'ডেটা রি-সিঙ্ক' : 'Re-sync Data'}
                        </span>
                        <span className="text-[10px] text-muted-foreground block truncate">
                          {language === 'bn'
                            ? 'ফুল প্রিলোড ছাড়াই রিপোর্ট ক্যাশ রিফ্রেশ'
                            : 'Clear report caches without preload storm'}
                        </span>
                      </div>
                    </div>
                    <span className="min-w-[52px] text-center text-[10px] font-mono font-bold uppercase bg-muted px-2 py-0.5 rounded text-amber-700 dark:text-amber-300 border border-border shrink-0">
                      {language === 'bn' ? 'সিঙ্ক' : 'SYS'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLocalUiReset}
                    disabled={isClearingCache}
                    title={t('profileMenu.clearCacheTooltip')}
                    className="w-full flex items-center justify-between gap-2 p-2.5 rounded-lg hover:bg-muted/70 disabled:opacity-60 transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/15 flex items-center justify-center shrink-0">
                        <Trash2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="font-semibold text-xs block text-foreground">
                          {language === 'bn'
                            ? 'লোকাল UI রিসেট (০ রিড)'
                            : 'Local UI Reset (0 reads)'}
                        </span>
                        <span className="text-[10px] text-muted-foreground block truncate">
                          {language === 'bn'
                            ? 'ডিফল্ট ও কুলডাউন রেখে অস্থায়ী ক্যাশ মুছুন'
                            : 'Clear transient cache; keeps defaults & cooldown'}
                        </span>
                      </div>
                    </div>
                    <span className="min-w-[52px] text-center text-[10px] font-mono font-bold uppercase bg-muted px-2 py-0.5 rounded text-rose-700 dark:text-rose-300 border border-border shrink-0">
                      {t('profileMenu.clearBtn')}
                    </span>
                  </button>
                </div>
              </motion.div>
            )}

            {activeMenu === 'notifications' && (
              <motion.div
                key="notifications"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.14 }}
                className="p-3.5 space-y-3 flex flex-col h-[460px] max-h-[85vh]"
              >
                <div className="flex items-center justify-between pb-2 border-b border-border shrink-0">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveMenu('main')}
                      className="p-1.5 hover:bg-muted rounded-lg transition-colors cursor-pointer"
                      title={t('profileMenu.backToMenu')}
                    >
                      <ArrowLeft className="w-4 h-4 text-muted-foreground" />
                    </button>
                    <h3 className="font-bold text-sm text-foreground">{t('profileMenu.recentNotifications')}</h3>
                  </div>

                  <Link
                    to="/notifications"
                    onClick={onClose}
                    className="text-[11px] font-bold text-primary hover:underline"
                  >
                    {t('profileMenu.seeAll')}
                  </Link>
                </div>

                <div className="flex-1 overflow-y-auto space-y-2 no-scrollbar pr-0.5">
                  {loadingNotifications ? (
                    <div className="py-20 text-center space-y-3">
                      <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto" />
                      <p className="text-[11px] font-medium text-muted-foreground">
                        {t('notifWb.loading')}
                      </p>
                    </div>
                  ) : notifications.length > 0 ? (
                    notifications.slice(0, 10).map((n) => {
                      const isRead = n.readBy?.includes(user?.uid || '');
                      return (
                        <div
                          key={n.id}
                          onClick={() => handleMarkAsRead(n.id)}
                          className={cn(
                            'p-3 rounded-lg border text-left transition-colors relative group cursor-pointer',
                            isRead
                              ? 'bg-card hover:bg-muted/50 border-border opacity-85'
                              : 'bg-rose-500/5 hover:bg-rose-500/10 border-rose-500/20'
                          )}
                        >
                          {!isRead && <span className="absolute top-3 right-3 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-card" />}

                          <div className="space-y-1 pr-4">
                            <h4
                              className={cn(
                                'text-xs font-bold truncate leading-tight',
                                isRead ? 'text-foreground/90' : 'text-foreground'
                              )}
                            >
                              {n.title}
                            </h4>
                            <p className="text-[11px] text-muted-foreground leading-normal line-clamp-2">
                              {n.message}
                            </p>
                            <p className="text-[10px] font-mono text-muted-foreground flex items-center gap-1 pt-1 tabular-nums">
                              <Clock className="w-3 h-3" />
                              <span>
                                {(() => {
                                  const raw = n.sentAt || n.createdAt;
                                  if (!raw) return '—';
                                  try {
                                    const d = ensureDate(raw);
                                    return isNaN(d.getTime()) ? '—' : format(d, 'dd MMM, HH:mm');
                                  } catch {
                                    return '—';
                                  }
                                })()}
                              </span>
                            </p>
                          </div>

                          {isSuperAdmin && (
                            <div className="absolute right-2 bottom-2 opacity-0 group-hover:opacity-100 flex items-center gap-1.5 transition-opacity">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPendingDeleteNotif(n);
                                }}
                                className="p-1 hover:bg-rose-500/10 rounded text-rose-500 cursor-pointer"
                                title={t('notifWb.deleteBtn')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-20 text-center space-y-3 bg-muted/25 rounded-xl border border-dashed border-border">
                      <div className="w-10 h-10 rounded-lg bg-muted text-muted-foreground mx-auto flex items-center justify-center">
                        <Bell className="w-5 h-5" />
                      </div>
                      <div>
                        <h5 className="text-xs font-bold text-foreground">{t('notifCenter.emptyTitle')}</h5>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {t('notifCenter.emptySubtitle')}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-border shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate('/notifications');
                    }}
                    className="w-full h-9 flex items-center justify-center bg-primary hover:opacity-90 text-primary-foreground font-semibold text-xs rounded-lg transition-opacity cursor-pointer"
                  >
                    {t('profileMenu.goToNotificationCenter')}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <EnterpriseModal
        isOpen={Boolean(pendingDeleteNotif)}
        onClose={() => {
          if (!isDeletingNotif) setPendingDeleteNotif(null);
        }}
        title={t('notifWb.deleteConfirmTitle')}
        subtitle={pendingDeleteNotif?.title}
        icon={<Trash2 className="w-5 h-5 text-rose-500" />}
        size="md"
        className="max-w-md"
        closeOnEsc={!isDeletingNotif}
        closeOnBackdropClick={!isDeletingNotif}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              disabled={isDeletingNotif}
              onClick={() => setPendingDeleteNotif(null)}
              className="px-4 py-2 text-xs font-semibold border border-border rounded-lg text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={isDeletingNotif}
              onClick={confirmDeleteNotification}
              className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              {isDeletingNotif && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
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
    </>
  );
}

