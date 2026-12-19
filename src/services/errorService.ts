import { db, auth } from '../firebase';
import { 
  collection, 
  addDoc, 
  query, 
  orderBy, 
  limit, 
  getDocs,
  onSnapshot,
  serverTimestamp,
  doc,
  updateDoc,
  deleteDoc
} from 'firebase/firestore';
import { ErrorLog } from '../types';
import { ensureDate } from '../lib/utils';

const QUOTA_COOLDOWN_MS = 5 * 60 * 1000;

class ErrorService {
  private collectionName = 'error_logs';

  private isQuotaError(err: any): boolean {
    const code = String(err?.code || '').toLowerCase();
    const msg = String(err?.message || err || '').toLowerCase();
    return (
      code.includes('resource-exhausted') ||
      code.includes('resource_exhausted') ||
      msg.includes('quota exceeded') ||
      msg.includes('resource-exhausted') ||
      msg.includes('resource_exhausted') ||
      msg.includes('database quota exceeded')
    );
  }

  private triggerQuotaCooldown(reason: string) {
    try {
      const until = Date.now() + QUOTA_COOLDOWN_MS;
      localStorage.setItem('erp_quota_cooldown_until', String(until));
      localStorage.setItem('erp_quota_cooldown_started_at', String(Date.now()));
      localStorage.setItem('erp_quota_cooldown_reason', reason);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('erp_quota_cooldown_started', { detail: { reason, until } }));
      }
    } catch {
      // Ignore storage errors
    }
  }

  async logError(params: {
    message: string;
    stack?: string;
    componentName?: string;
    severity?: ErrorLog['severity'];
    metadata?: Record<string, any>;
    companyId?: string;
  }) {
    try {
      const msgLower = (params.message || '').toLowerCase();
      const isQuotaMessage =
        msgLower.includes('quota exceeded') ||
        msgLower.includes('resource-exhausted') ||
        msgLower.includes('resource_exhausted') ||
        msgLower.includes('database quota exceeded');

      let inCooldown = false;
      try {
        const cooldownUntil = Number(localStorage.getItem('erp_quota_cooldown_until') || '0');
        if (cooldownUntil > Date.now() || localStorage.getItem('company_quota_exceeded') === 'true') {
          inCooldown = true;
        }
      } catch {
        // Ignore storage errors
      }

      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isQuotaMessage || inCooldown || isOffline) {
        return null;
      }

      const user = auth.currentUser;
      const errorLog: any = {
        userId: user?.uid || null,
        userEmail: user?.email || null,
        companyId: params.companyId || null,
        message: params.message || 'No message provided',
        stack: params.stack || null,
        componentName: params.componentName || 'Global',
        path: window.location.pathname + window.location.search,
        browserInfo: navigator.userAgent,
        severity: params.severity || 'error',
        status: 'new',
        timestamp: serverTimestamp(),
        metadata: params.metadata || null
      };

      // Remove any keys that are truly undefined just in case, though || null handles most
      Object.keys(errorLog).forEach(key => {
        if (errorLog[key] === undefined) {
          errorLog[key] = null;
        }
      });

      const docRef = await addDoc(collection(db, this.collectionName), errorLog);
      return docRef.id;
    } catch (err: any) {
      if (this.isQuotaError(err)) {
        this.triggerQuotaCooldown('error_logs');
        return null;
      }
      if (!this.isQuotaOrPermissionError(err)) {
        console.warn('Failed to log error to Firestore:', err);
      }
      return null;
    }
  }

  private isQuotaOrPermissionError(err: any): boolean {
    const code = String(err?.code || '').toLowerCase();
    const msg = String(err?.message || err || '').toLowerCase();
    return (
      code.includes('resource-exhausted') ||
      code.includes('resource_exhausted') ||
      code.includes('permission-denied') ||
      code.includes('permission_denied') ||
      msg.includes('quota exceeded') ||
      msg.includes('resource-exhausted') ||
      msg.includes('resource_exhausted') ||
      msg.includes('missing or insufficient permissions')
    );
  }

  private isOfflineOrQuotaCooldown(): boolean {
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
      const cooldownUntil = Number(localStorage.getItem('erp_quota_cooldown_until') || '0');
      if (Number.isFinite(cooldownUntil) && cooldownUntil > Date.now()) return true;
      return localStorage.getItem('company_quota_exceeded') === 'true';
    } catch {
      return false;
    }
  }

  async getRecentLogs(limitCount = 50): Promise<ErrorLog[]> {
    if (this.isOfflineOrQuotaCooldown()) {
      return [];
    }
    try {
      const q = query(
        collection(db, this.collectionName),
        orderBy('timestamp', 'desc'),
        limit(limitCount)
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(d => ({
        ...d.data(),
        id: d.id,
        timestamp: ensureDate(d.data().timestamp)
      })) as ErrorLog[];
    } catch (err) {
      if (this.isQuotaError(err)) {
        this.triggerQuotaCooldown('error_logs');
      } else if (!this.isQuotaOrPermissionError(err)) {
        console.warn('Failed to fetch recent error logs:', err);
      }
      return [];
    }
  }

  subscribeToLogs(callback: (logs: ErrorLog[]) => void) {
    if (this.isOfflineOrQuotaCooldown()) {
      return () => {};
    }
    const q = query(
      collection(db, this.collectionName),
      orderBy('timestamp', 'desc'),
      limit(50)
    );

    let detached = false;
    let unsub: (() => void) | null = null;
    unsub = onSnapshot(
      q,
      (snapshot) => {
        const logs = snapshot.docs.map(doc => ({
          ...doc.data(),
          id: doc.id,
          timestamp: ensureDate(doc.data().timestamp)
        })) as ErrorLog[];
        callback(logs);
      },
      (error) => {
        if (this.isQuotaOrPermissionError(error)) {
          if (this.isQuotaError(error)) {
            this.triggerQuotaCooldown('error_logs');
          }
          if (!detached) {
            detached = true;
            if (unsub) {
              try { unsub(); } catch {}
              unsub = null;
            }
          }
          console.warn('Error logs listener paused due to quota/permission limits.');
        } else {
          console.warn('Error logs listener notice:', error);
        }
      }
    );
    return () => {
      if (detached) return;
      detached = true;
      if (unsub) {
        try { unsub(); } catch {}
        unsub = null;
      }
    };
  }

  async updateLogStatus(logId: string, status: ErrorLog['status']) {
    if (this.isOfflineOrQuotaCooldown()) return;
    try {
      const docRef = doc(db, this.collectionName, logId);
      await updateDoc(docRef, { status });
    } catch (err) {
      if (this.isQuotaError(err)) {
        this.triggerQuotaCooldown(`error_logs/${logId}`);
        return;
      }
      throw err;
    }
  }

  async updateLogAiStatus(logId: string, aiStatus: ErrorLog['aiStatus'], status?: ErrorLog['status']) {
    if (this.isOfflineOrQuotaCooldown()) return;
    try {
      const docRef = doc(db, this.collectionName, logId);
      const updates: any = { aiStatus };
      if (status) {
        updates.status = status;
      }
      await updateDoc(docRef, updates);
    } catch (err) {
      if (this.isQuotaError(err)) {
        this.triggerQuotaCooldown(`error_logs/${logId}`);
        return;
      }
      throw err;
    }
  }

  async deleteLog(logId: string) {
    if (this.isOfflineOrQuotaCooldown()) return;
    try {
      const docRef = doc(db, this.collectionName, logId);
      await deleteDoc(docRef);
    } catch (err) {
      if (this.isQuotaError(err)) {
        this.triggerQuotaCooldown(`error_logs/${logId}`);
        return;
      }
      throw err;
    }
  }

  async clearAllLogs() {
    // Note: In production, you'd want to use a batch or cloud function
    // For now, we just suggest the founder to clean up resolved ones
  }
}

export const errorService = new ErrorService();
