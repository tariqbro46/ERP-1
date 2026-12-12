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

class ErrorService {
  private collectionName = 'error_logs';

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

      if (isQuotaMessage || inCooldown) {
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
    } catch (err) {
      console.error('Failed to log error to Firestore:', err);
      return null;
    }
  }

  async getRecentLogs(limitCount = 50): Promise<ErrorLog[]> {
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
  }

  subscribeToLogs(callback: (logs: ErrorLog[]) => void) {
    const q = query(
      collection(db, this.collectionName),
      orderBy('timestamp', 'desc'),
      limit(50)
    );

    return onSnapshot(q, (snapshot) => {
      const logs = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id,
        timestamp: ensureDate(doc.data().timestamp)
      })) as ErrorLog[];
      callback(logs);
    });
  }

  async updateLogStatus(logId: string, status: ErrorLog['status']) {
    const docRef = doc(db, this.collectionName, logId);
    await updateDoc(docRef, { status });
  }

  async updateLogAiStatus(logId: string, aiStatus: ErrorLog['aiStatus'], status?: ErrorLog['status']) {
    const docRef = doc(db, this.collectionName, logId);
    const updates: any = { aiStatus };
    if (status) {
      updates.status = status;
    }
    await updateDoc(docRef, updates);
  }

  async deleteLog(logId: string) {
    const docRef = doc(db, this.collectionName, logId);
    await deleteDoc(docRef);
  }

  async clearAllLogs() {
    // Note: In production, you'd want to use a batch or cloud function
    // For now, we just suggest the founder to clean up resolved ones
  }
}

export const errorService = new ErrorService();
