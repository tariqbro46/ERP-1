import { collection, query, orderBy, limit as firestoreLimit, getDocs, addDoc, serverTimestamp, where, Timestamp } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { SystemAuditLog, AuditEventType, AuditSeverity, AuditStatus } from '../types';

// In-memory cache for IP address to avoid continuous network requests
let cachedIpAddress: string | null = null;
let ipFetchPromise: Promise<string> | null = null;

/**
 * Fast client network & browser fingerprinting
 */
export async function getClientIpAddress(): Promise<string> {
  if (cachedIpAddress) return cachedIpAddress;
  if (ipFetchPromise) return ipFetchPromise;

  ipFetchPromise = (async () => {
    try {
      if (
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('erp_is_demo_mode') === 'true')
      ) {
        cachedIpAddress = 'unavailable';
        return cachedIpAddress;
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1800);
      const res = await fetch('https://api.ipify.org?format=json', { signal: controller.signal });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (data?.ip) {
          cachedIpAddress = data.ip;
          return data.ip;
        }
      }
    } catch {
      // Graceful fallback when offline or timeout
    }
    cachedIpAddress = 'unavailable';
    return cachedIpAddress;
  })();

  return ipFetchPromise;
}

/**
 * Parses user agent string to extract device, OS, and browser details
 */
export function parseUserAgent(uaString: string = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  let browser = 'Unknown Browser';
  let os = 'Unknown OS';
  let device = 'Desktop';

  if (!uaString) {
    return { browser, os, device, raw: uaString };
  }

  // OS Detection
  if (uaString.includes('Win')) os = 'Windows 11 / 10';
  else if (uaString.includes('Macintosh') || uaString.includes('Mac OS')) os = 'macOS';
  else if (uaString.includes('Android')) { os = 'Android'; device = 'Mobile'; }
  else if (uaString.includes('iPhone')) { os = 'iOS'; device = 'Mobile'; }
  else if (uaString.includes('iPad')) { os = 'iPadOS'; device = 'Tablet'; }
  else if (uaString.includes('Linux')) os = 'Linux (X11)';

  // Browser Detection
  if (uaString.includes('Edg/')) {
    const match = uaString.match(/Edg\/([\d.]+)/);
    browser = `Microsoft Edge ${match ? match[1].split('.')[0] : ''}`;
  } else if (uaString.includes('Chrome/')) {
    const match = uaString.match(/Chrome\/([\d.]+)/);
    browser = `Google Chrome ${match ? match[1].split('.')[0] : ''}`;
  } else if (uaString.includes('Firefox/')) {
    const match = uaString.match(/Firefox\/([\d.]+)/);
    browser = `Mozilla Firefox ${match ? match[1].split('.')[0] : ''}`;
  } else if (uaString.includes('Safari/') && !uaString.includes('Chrome')) {
    browser = 'Apple Safari';
  }

  return { browser, os, device, raw: uaString };
}

/**
 * Calculates granular diffs between old database state and new database state
 */
export function calculateObjectDiff(
  oldObj: Record<string, any> | null | undefined, 
  newObj: Record<string, any> | null | undefined
): Array<{ field: string; oldValue: any; newValue: any }> {
  const diffs: Array<{ field: string; oldValue: any; newValue: any }> = [];
  if (!oldObj && !newObj) return diffs;

  const allKeys = Array.from(new Set([
    ...Object.keys(oldObj || {}),
    ...Object.keys(newObj || {})
  ]));

  for (const key of allKeys) {
    if (['updatedAt', 'forceRefreshAt'].includes(key)) continue;
    const oldVal = oldObj ? oldObj[key] : undefined;
    const newVal = newObj ? newObj[key] : undefined;

    const oldStr = JSON.stringify(oldVal);
    const newStr = JSON.stringify(newVal);

    if (oldStr !== newStr) {
      diffs.push({
        field: key,
        oldValue: oldVal === undefined ? '—' : oldVal,
        newValue: newVal === undefined ? '— (DELETED)' : newVal
      });
    }
  }

  return diffs;
}

class SecurityAuditService {
  private _cachedLogs: SystemAuditLog[] | null = null;
  private _cacheTimestamp: number = 0;
  private readonly CACHE_TTL = 60000; // 60 seconds
  private _recentEventTimestamps: Map<string, number> = new Map();

  private isQuotaError(err: any): boolean {
    const code = String(err?.code || '').toLowerCase();
    const msg = String(err?.message || err || '').toLowerCase();
    return (
      code.includes('resource-exhausted') ||
      code.includes('resource_exhausted') ||
      msg.includes('quota exceeded') ||
      msg.includes('resource-exhausted') ||
      msg.includes('resource_exhausted')
    );
  }

  private triggerQuotaCooldown(reason: string): void {
    try {
      const until = Date.now() + 5 * 60 * 1000;
      localStorage.setItem('erp_quota_cooldown_until', String(until));
      localStorage.setItem('erp_quota_cooldown_started_at', String(Date.now()));
      localStorage.setItem('erp_quota_cooldown_reason', reason);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('erp_quota_cooldown_started', { detail: { reason, until } }));
      }
    } catch {}
  }

  private isQuotaBlockedOrOffline(): boolean {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    if (typeof localStorage !== 'undefined') {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') return true;
      if (localStorage.getItem('company_quota_exceeded') === 'true') return true;
      const cooldownUntil = Number(localStorage.getItem('erp_quota_cooldown_until') || '0');
      if (Number.isFinite(cooldownUntil) && cooldownUntil > Date.now()) return true;
    }
    return false;
  }

  /**
   * Log an audit event with IP, User-Agent, and DB change diff
   */
  async logEvent(params: {
    eventType: AuditEventType;
    action: string;
    severity?: AuditSeverity;
    status?: AuditStatus;
    collectionName: string;
    documentId: string;
    operation: 'CREATE' | 'READ' | 'UPDATE' | 'DELETE' | 'EXECUTE';
    previousState?: Record<string, any> | null;
    newState?: Record<string, any> | null;
    reason?: string;
    attackVector?: string;
    mitigationTaken?: string;
    customActor?: Partial<SystemAuditLog['actor']>;
  }): Promise<void> {
    try {
      if (!auth.currentUser || this.isQuotaBlockedOrOffline()) {
        return;
      }

      // Deduplicate identical burst audit writes within a 10-second window
      const dedupeKey = `${params.eventType}::${params.collectionName}::${params.documentId}::${params.operation}::${params.action}`;
      const now = Date.now();
      const lastLoggedAt = this._recentEventTimestamps.get(dedupeKey) || 0;
      if (now - lastLoggedAt < 10000) {
        return;
      }
      if (this._recentEventTimestamps.size >= 200) {
        const oldestKey = this._recentEventTimestamps.keys().next().value;
        if (oldestKey) this._recentEventTimestamps.delete(oldestKey);
      }
      this._recentEventTimestamps.set(dedupeKey, now);

      const ip = await getClientIpAddress();
      const uaInfo = parseUserAgent();

      // Determine current user
      let actorEmail = 'system@tallyflow.internal';
      let actorUid = 'system';
      let actorName = 'System Kernel';
      let actorRole = 'Staff';
      let actorCompanyId = '';
      let actorCompanyName = '';

      if (params.customActor) {
        actorEmail = params.customActor.email || actorEmail;
        actorUid = params.customActor.uid || actorUid;
        actorName = params.customActor.displayName || actorName;
        actorRole = params.customActor.role || actorRole;
        actorCompanyId = params.customActor.companyId || actorCompanyId;
        actorCompanyName = params.customActor.companyName || actorCompanyName;
      } else {
        actorUid = auth.currentUser?.uid || actorUid;
        actorEmail = auth.currentUser?.email || actorEmail;
        if (typeof localStorage !== 'undefined') {
          try {
            const profileStr = localStorage.getItem('cached_auth_profile');
            if (profileStr) {
              const profile = JSON.parse(profileStr);
              if (profile && profile.uid && profile.uid === auth.currentUser?.uid) {
                actorEmail = profile.email || actorEmail;
                actorUid = profile.uid || actorUid;
                actorName = profile.displayName || profile.name || actorName;
                actorRole = profile.role || actorRole;
                actorCompanyId = profile.companyId || actorCompanyId;
                actorCompanyName = profile.companyName || actorCompanyName;
              }
            }
          } catch {}
        }
      }

      // Calculate change diff if applicable
      const changedFields = calculateObjectDiff(params.previousState, params.newState);
      const hasDiff = changedFields.length > 0;

      const logEntry: Omit<SystemAuditLog, 'id'> = {
        timestamp: new Date().toISOString(),
        eventType: params.eventType,
        severity: params.severity || (params.status === 'blocked' ? 'high' : 'low'),
        status: params.status || 'allowed',
        action: params.action,
        actor: {
          uid: actorUid,
          email: actorEmail,
          displayName: actorName,
          role: actorRole,
          companyId: actorCompanyId,
          companyName: actorCompanyName
        },
        network: {
          ipAddress: ip,
          userAgent: uaInfo.raw,
          browser: uaInfo.browser,
          os: uaInfo.os,
          device: uaInfo.device,
          location: 'Dhaka, Bangladesh'
        },
        databaseTarget: {
          collectionName: params.collectionName,
          documentId: params.documentId,
          operation: params.operation
        },
        changeHistory: {
          hasDiff,
          previousState: params.previousState || null,
          newState: params.newState || null,
          changedFields
        },
        ...(params.reason ? {
          threatDetails: {
            reason: params.reason,
            attackVector: params.attackVector || 'Client Request Validation',
            mitigationTaken: params.mitigationTaken || 'Monitored & Logged'
          }
        } : {})
      };

      // Invalidate memory cache so next read gets newest event
      this._cachedLogs = null;

      await addDoc(collection(db, 'system_audit_logs'), {
        ...logEntry,
        createdAt: serverTimestamp()
      });
    } catch (e) {
      if (this.isQuotaError(e)) {
        this.triggerQuotaCooldown('system_audit_logs');
        return;
      }
      console.warn('[SECURITY AUDIT] Failed to save system audit log:', e);
    }
  }

  /**
   * Fetch system audit logs (Restricted strictly to Founder)
   */
  async getAuditLogs(options?: {
    limitCount?: number;
    forceRefresh?: boolean;
  }): Promise<SystemAuditLog[]> {
    const limitNum = Math.min(options?.limitCount || 100, 200);
    const now = Date.now();

    if (!options?.forceRefresh && this._cachedLogs && (now - this._cacheTimestamp < this.CACHE_TTL)) {
      return this._cachedLogs;
    }

    if (this.isQuotaBlockedOrOffline()) {
      return this._cachedLogs || [];
    }

    try {
      const q = query(
        collection(db, 'system_audit_logs'),
        orderBy('createdAt', 'desc'),
        firestoreLimit(limitNum)
      );

      const snap = await getDocs(q);
      if (!snap.empty) {
        const logs: SystemAuditLog[] = snap.docs.map(doc => {
          const data = doc.data() as any;
          return {
            id: doc.id,
            timestamp: data.timestamp || (data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString()),
            eventType: data.eventType || 'SECURITY_ALERT',
            severity: data.severity || 'medium',
            status: data.status || 'allowed',
            action: data.action || 'Database Operation',
            actor: data.actor || {
              uid: 'unknown',
              email: 'unknown',
              displayName: 'Unknown',
              role: 'Staff'
            },
            network: data.network || {
              ipAddress: '127.0.0.1',
              userAgent: 'Unknown'
            },
            databaseTarget: data.databaseTarget || {
              collectionName: 'unknown',
              documentId: 'unknown',
              operation: 'READ'
            },
            changeHistory: data.changeHistory,
            threatDetails: data.threatDetails,
            metadata: data.metadata
          };
        });

        this._cachedLogs = logs;
        this._cacheTimestamp = now;
        return logs;
      }
    } catch (err) {
      if (this.isQuotaError(err)) {
        this.triggerQuotaCooldown('system_audit_logs');
      } else {
        console.warn('[SECURITY AUDIT] Firestore query fallback:', err);
      }
      return this._cachedLogs || [];
    }

    // Never fabricate fake security audit entries when collection is empty
    this._cachedLogs = [];
    this._cacheTimestamp = now;
    return [];
  }
}

export const securityAuditService = new SecurityAuditService();
