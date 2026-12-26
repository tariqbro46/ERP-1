import { AppNotification } from '../types';
import { ensureDate } from '../lib/utils';

export const NOTIFICATIONS_CHANGED_EVENT = 'erp_notifications_changed';
export const NOTIFICATIONS_CACHE_TTL_MS = 300000; // 5 minutes

export function normalizeNotificationStatus(n?: Partial<AppNotification> | null): string {
  return String(n?.status || '').trim().toLowerCase();
}

export function isNotificationVisibleForUser(
  n: AppNotification | null | undefined,
  isSuperAdmin: boolean
): boolean {
  if (!n) return false;
  if (isSuperAdmin) return true;
  const status = normalizeNotificationStatus(n);
  // Keep sent notifications and legacy records without an explicit status
  if (!status || status === 'sent') return true;
  // Exclude draft and scheduled notifications for regular users
  if (status === 'draft' || status === 'scheduled') return false;
  return true;
}

export function filterVisibleNotifications(
  list: AppNotification[] | null | undefined,
  isSuperAdmin: boolean
): AppNotification[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((n) => isNotificationVisibleForUser(n, isSuperAdmin))
    .sort((a, b) => {
      const aDate = ensureDate(a.sentAt || a.createdAt);
      const bDate = ensureDate(b.sentAt || b.createdAt);
      const aTime = aDate && !Number.isNaN(aDate.getTime()) ? aDate.getTime() : 0;
      const bTime = bDate && !Number.isNaN(bDate.getTime()) ? bDate.getTime() : 0;
      return bTime - aTime;
    });
}

export function getUnreadNotifications(
  list: AppNotification[] | null | undefined,
  userId?: string | null
): AppNotification[] {
  if (!Array.isArray(list)) return [];
  const uid = userId || '';
  return list.filter((n) => {
    const status = normalizeNotificationStatus(n);
    if (status === 'draft' || status === 'scheduled') return false;
    return !n.readBy?.includes(uid);
  });
}

export function emitNotificationsChanged(): void {
  try {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_CHANGED_EVENT));
  } catch {
    // Ignore environments without window
  }
}
