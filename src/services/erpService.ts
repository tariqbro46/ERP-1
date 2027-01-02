import { db, auth } from '../firebase';
import { ensureDate, parseOptionalDate, calculateRemainingDays, formatToYMD, parseEntryDate, getMovementType, compareLedgerVouchers, getVoucherTypeSortPriority, compareInventorySequence, calculateBstQuotaSlot, getFirestoreDailyResetWindow } from '../lib/utils';
import { errorService } from './errorService';
import { cacheService } from './cacheService';
import { LATEST_VERSION } from '../data/releaseNotes';
import {
  NOTIFICATIONS_CACHE_TTL_MS,
  emitNotificationsChanged,
  filterVisibleNotifications,
} from '../utils/notificationUtils';
import { 
  collection, 
  addDoc as firestoreAddDoc, 
  getDocs as firestoreGetDocs, 
  getDoc as firestoreGetDoc, 
  getDocFromCache,
  getDocsFromCache,
  doc, 
  query, 
  where, 
  updateDoc as firestoreUpdateDoc, 
  deleteDoc as firestoreDeleteDoc, 
  orderBy, 
  limit, 
  startAfter,
  setDoc as firestoreSetDoc,
  serverTimestamp,
  increment,
  writeBatch as firestoreWriteBatch,
  runTransaction as firestoreRunTransaction,
  Timestamp,
  onSnapshot,
  arrayUnion,
  arrayRemove,
  DocumentReference,
  DocumentSnapshot,
  getCountFromServer as firestoreGetCountFromServer,
  documentId
} from 'firebase/firestore';

// Custom wrappers to enforce cache-only reads and prevent any database traffic when over quota
function getPathFromRef(ref: any): string {
  if (!ref) return "";
  if (typeof ref.path === 'string') return ref.path;
  if (ref._query && ref._query.path) {
    if (typeof ref._query.path.toString === 'function') {
      return ref._query.path.toString();
    }
  }
  try {
    const str = JSON.stringify(ref);
    if (str) {
      if (str.includes('"companies"') || str.includes('/companies')) return "companies";
      if (str.includes('"system"') || str.includes('/system')) return "system";
      if (str.includes('"users"') || str.includes('/users')) return "users";
      if (str.includes('"notifications"') || str.includes('/notifications')) return "notifications";
    }
  } catch (e) {
    console.debug('[erpService:getPathFromRef] serialize skipped:', e);
  }
  return "";
}

const QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
let _memQuotaCooldownUntil = 0;
let _lastCacheFallbackAt = 0;
let _lastCacheFallbackEventAt = 0;
let _lastCacheFallbackReason = '';

export function isQuotaErrorLike(err: any): boolean {
  if (!err) return false;
  const msg = String(err?.message || err || '').toLowerCase();
  const code = String(err?.code || '').toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    code.includes('resource_exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('resource-exhausted') ||
    msg.includes('quota metric') ||
    msg.includes('database quota exceeded')
  );
}

function getResourceExhaustedCooldownUntil(): number {
  let until = _memQuotaCooldownUntil;
  try {
    if (typeof localStorage !== 'undefined') {
      const storedUntil = Number(localStorage.getItem('erp_quota_cooldown_until') || '0');
      const startedAt = Number(localStorage.getItem('erp_quota_cooldown_started_at') || '0');
      const mostRecentResetMs = getFirestoreDailyResetWindow(new Date()).mostRecentReset.getTime();
      if (storedUntil > 0 && startedAt > 0 && mostRecentResetMs > startedAt) {
        // Daily reset window has crossed since cooldown started — clear stale cooldown
        localStorage.removeItem('erp_quota_cooldown_until');
        localStorage.removeItem('erp_quota_cooldown_started_at');
        if (localStorage.getItem('erp_quota_cooldown_reason') === 'resource-exhausted') {
          localStorage.removeItem('company_quota_exceeded');
        }
        localStorage.removeItem('erp_quota_cooldown_reason');
        _memQuotaCooldownUntil = 0;
        return 0;
      }
      if (storedUntil > until) until = storedUntil;
    }
  } catch (err) {
    console.debug('[erpService:quotaCooldown] storage read failed:', err);
  }
  return until;
}

export function isResourceExhaustedCooldownActive(): boolean {
  const until = getResourceExhaustedCooldownUntil();
  if (until > Date.now()) {
    return true;
  }
  if (until > 0) {
    // Bounded cooldown expired cleanly — allow normal retries again
    _memQuotaCooldownUntil = 0;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('erp_quota_cooldown_until');
        localStorage.removeItem('erp_quota_cooldown_started_at');
        if (localStorage.getItem('erp_quota_cooldown_reason') === 'resource-exhausted') {
          localStorage.removeItem('company_quota_exceeded');
        }
        localStorage.removeItem('erp_quota_cooldown_reason');
      }
    } catch (err) {
      console.debug('[erpService:quotaCooldown] expired cleanup failed:', err);
    }
  }
  return false;
}

export function activateResourceExhaustedCooldown(path: string, durationMs: number = QUOTA_COOLDOWN_MS) {
  const now = Date.now();
  const until = now + durationMs;
  _memQuotaCooldownUntil = Math.max(_memQuotaCooldownUntil, until);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('erp_quota_cooldown_until', String(_memQuotaCooldownUntil));
      if (!localStorage.getItem('erp_quota_cooldown_started_at')) {
        localStorage.setItem('erp_quota_cooldown_started_at', String(now));
      }
      localStorage.setItem('erp_quota_cooldown_reason', 'resource-exhausted');
    }
  } catch (err) {
    console.debug('[erpService:quotaCooldown] storage write failed:', err);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('erp_quota_cooldown_started', {
      detail: { path, cooldownUntil: _memQuotaCooldownUntil }
    }));
  }
  triggerQuotaEvent(path);
}

function clearResourceExhaustedCooldown() {
  _memQuotaCooldownUntil = 0;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('erp_quota_cooldown_until');
      localStorage.removeItem('erp_quota_cooldown_started_at');
      localStorage.removeItem('erp_quota_cooldown_reason');
      localStorage.removeItem('company_quota_exceeded');
    }
  } catch (err) {
    console.debug('[erpService:quotaCooldown] storage clear failed:', err);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('erp_quota_cooldown_cleared'));
  }
}

function markCacheFallbackUsed(reason: string) {
  const now = Date.now();
  _lastCacheFallbackAt = now;
  _lastCacheFallbackReason = reason;
  if (typeof window !== 'undefined' && now - _lastCacheFallbackEventAt > 4000) {
    _lastCacheFallbackEventAt = now;
    window.dispatchEvent(new CustomEvent('erp_cache_fallback_used', { detail: { reason, timestamp: now } }));
  }
}

let _lastQuotaEventTime = 0;
function triggerQuotaEvent(path: string) {
  const now = Date.now();
  if (now - _lastQuotaEventTime < 30000) return;
  _lastQuotaEventTime = now;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('erp_quota_exceeded_attempt', { detail: { path } }));
  }
}

function isExemptFromQuotaBlock(path: string): boolean {
  if (!path) return false;
  const lower = path.toLowerCase();
  return lower.startsWith('companies') || 
         lower.includes('/companies') ||
         lower.startsWith('system') || 
         lower.includes('/system') ||
         lower.startsWith('counters') ||
         lower.includes('/counters') ||
         lower.startsWith('error_logs') ||
         lower.includes('/error_logs') ||
         lower.startsWith('users') || 
         lower.includes('/users') ||
         lower.startsWith('global') ||
         lower.includes('/global') ||
         lower.startsWith('site_content') ||
         lower.includes('/site_content') ||
         lower.startsWith('subscription_plans') ||
         lower.includes('/subscription_plans') ||
         lower.startsWith('notifications') ||
         lower.includes('/notifications') ||
         lower.startsWith('quota_reset_requests') ||
         lower.includes('/quota_reset_requests') ||
         lower.startsWith('limit_upgrade_requests') ||
         lower.includes('/limit_upgrade_requests') ||
         lower.startsWith('limit_upgrade_history') ||
         lower.includes('/limit_upgrade_history');
}

function shouldUseCacheOnlyRead(path: string): boolean {
  if (isResourceExhaustedCooldownActive()) return true;
  if (!isFounderBypass() && typeof localStorage !== 'undefined' && localStorage.getItem('company_quota_exceeded') === 'true' && !isExemptFromQuotaBlock(path)) {
    return true;
  }
  return false;
}

async function getDoc(docRef: any) {
  const path = getPathFromRef(docRef);
  if (shouldUseCacheOnlyRead(path)) {
    markCacheFallbackUsed(path || 'doc');
    try {
      return await getDocFromCache(docRef);
    } catch (cacheErr) {
      console.warn("[QUOTA] Cache read failed in over-quota/cooldown mode:", cacheErr);
      return {
        exists: () => false,
        data: () => undefined,
        id: docRef.id,
        ref: docRef,
        fromCache: true
      } as any;
    }
  }

  // If client is currently offline, read directly from cache
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    markCacheFallbackUsed(path || 'offline_doc');
    try {
      return await getDocFromCache(docRef);
    } catch (cacheErr) {
      return {
        exists: () => false,
        data: () => undefined,
        id: docRef.id,
        ref: docRef,
        fromCache: true
      } as any;
    }
  }

  try {
    return await firestoreGetDoc(docRef);
  } catch (err: any) {
    if (isQuotaErrorLike(err)) {
      activateResourceExhaustedCooldown(path || 'doc');
    }
    markCacheFallbackUsed(path || 'doc_fallback');
    // Graceful fallback to persistent cache on network disconnection/offline/quota
    try {
      return await getDocFromCache(docRef);
    } catch (cacheErr) {
      return {
        exists: () => false,
        data: () => undefined,
        id: docRef.id,
        ref: docRef,
        fromCache: true,
        queryError: err
      } as any;
    }
  }
}

async function getDocs(queryRef: any) {
  const path = getPathFromRef(queryRef);
  if (shouldUseCacheOnlyRead(path)) {
    markCacheFallbackUsed(path || 'query');
    try {
      return await getDocsFromCache(queryRef);
    } catch (cacheErr) {
      console.warn("[QUOTA] Cache query failed in over-quota/cooldown mode:", cacheErr);
      return {
        docs: [],
        empty: true,
        size: 0,
        fromCache: true,
        queryError: cacheErr,
        forEach: (callback: any) => {}
      } as any;
    }
  }

  // If client is currently offline, read directly from cache
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    markCacheFallbackUsed(path || 'offline_query');
    try {
      return await getDocsFromCache(queryRef);
    } catch (cacheErr) {
      return {
        docs: [],
        empty: true,
        size: 0,
        fromCache: true,
        queryError: cacheErr,
        forEach: (callback: any) => {}
      } as any;
    }
  }

  try {
    return await firestoreGetDocs(queryRef);
  } catch (err: any) {
    if (isQuotaErrorLike(err)) {
      activateResourceExhaustedCooldown(path || 'query');
    }
    markCacheFallbackUsed(path || 'query_fallback');
    // Graceful fallback to persistent cache on network disconnection/offline/quota
    try {
      return await getDocsFromCache(queryRef);
    } catch (cacheErr) {
      return {
        docs: [],
        empty: true,
        size: 0,
        fromCache: true,
        queryError: err,
        forEach: (callback: any) => {}
      } as any;
    }
  }
}

async function getDocsWithStatus(queryRef: any): Promise<{ snap: any; queryError: any; fromCache?: boolean }> {
  const path = getPathFromRef(queryRef);
  if (shouldUseCacheOnlyRead(path)) {
    markCacheFallbackUsed(path || 'query');
    try {
      const cached = await getDocsFromCache(queryRef);
      if (cached && !cached.empty) {
        return { snap: cached, queryError: null, fromCache: true };
      }
      return {
        snap: cached || ({ docs: [], empty: true, size: 0, forEach: () => {} } as any),
        queryError: new Error('Database quota cooldown active'),
        fromCache: true
      };
    } catch (cacheErr) {
      console.warn("[QUOTA] Cache query failed in over-quota/cooldown mode:", cacheErr);
      return {
        snap: {
          docs: [],
          empty: true,
          size: 0,
          forEach: () => {}
        } as any,
        queryError: cacheErr,
        fromCache: true
      };
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    markCacheFallbackUsed(path || 'offline_query');
    try {
      const cached = await getDocsFromCache(queryRef);
      if (cached && !cached.empty) {
        return { snap: cached, queryError: null, fromCache: true };
      }
      return {
        snap: cached || ({ docs: [], empty: true, size: 0, forEach: () => {} } as any),
        queryError: new Error('Offline mode active'),
        fromCache: true
      };
    } catch (cacheErr) {
      return {
        snap: {
          docs: [],
          empty: true,
          size: 0,
          forEach: () => {}
        } as any,
        queryError: cacheErr,
        fromCache: true
      };
    }
  }

  try {
    return { snap: await firestoreGetDocs(queryRef), queryError: null, fromCache: false };
  } catch (err: any) {
    if (isQuotaErrorLike(err)) {
      activateResourceExhaustedCooldown(path || 'query');
    }
    markCacheFallbackUsed(path || 'query_error');
    console.warn(`[FIRESTORE] Query failed for ${path || 'unknown'}:`, err?.code || err?.message || err);
    const errCode = String(err?.code || '').toLowerCase();
    if (errCode !== 'permission-denied' && errCode !== 'failed-precondition') {
      try {
        const cached = await getDocsFromCache(queryRef);
        if (cached && !cached.empty) {
          return { snap: cached, queryError: null, fromCache: true };
        }
      } catch {}
    }
    return {
      snap: {
        docs: [],
        empty: true,
        size: 0,
        forEach: () => {}
      } as any,
      queryError: err,
      fromCache: true
    };
  }
}

async function getCountFromServer(queryRef: any) {
  const path = getPathFromRef(queryRef);
  if (shouldUseCacheOnlyRead(path)) {
    markCacheFallbackUsed(path || 'count');
    console.log("[QUOTA] getCountFromServer bypass when over-quota/cooldown:", path);
    try {
      const snap = await getDocsFromCache(queryRef);
      return {
        data: () => ({ count: snap.size || 0 })
      } as any;
    } catch {
      return {
        data: () => ({ count: 0 })
      } as any;
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    try {
      const snap = await getDocsFromCache(queryRef);
      return {
        data: () => ({ count: snap.size || 0 })
      } as any;
    } catch (e) {
      return {
        data: () => ({ count: 0 })
      } as any;
    }
  }

  try {
    return await firestoreGetCountFromServer(queryRef);
  } catch (err: any) {
    if (isQuotaErrorLike(err)) {
      activateResourceExhaustedCooldown(path || 'count');
    }
    try {
      const snap = await getDocsFromCache(queryRef);
      return {
        data: () => ({ count: snap.size || 0 })
      } as any;
    } catch (e) {
      return {
        data: () => ({ count: 0 })
      } as any;
    }
  }
}

function isFounderBypass(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const cachedProfile = localStorage.getItem('cached_auth_profile');
    if (cachedProfile) {
      const profile = JSON.parse(cachedProfile);
      // ONLY the system founder or super admin is exempt from company quota blocks
      // Company Admins, Managers, and Staff MUST be subject to quota restrictions
      if (
        (profile?.email?.toLowerCase() === 'sapientman46@gmail.com' && profile?.emailVerified === true) ||
        String(profile?.role || '').trim().toLowerCase() === 'founder' ||
        profile?.isSuperAdmin
      ) {
        return true;
      }
    }
  } catch (e) {}
  return false;
}

async function addDoc(colRef: any, data: any) {
  const path = getPathFromRef(colRef);
  if (!isFounderBypass() && (localStorage.getItem('company_quota_exceeded') === 'true' || isResourceExhaustedCooldownActive()) && !isExemptFromQuotaBlock(path)) {
    triggerQuotaEvent(path);
    const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
    (error as any).code = 'resource-exhausted';
    throw error;
  }
  try {
    return await firestoreAddDoc(colRef, data);
  } catch (err: any) {
    if (isQuotaErrorLike(err)) activateResourceExhaustedCooldown(path);
    throw err;
  }
}

async function updateDoc(docRef: any, data: any) {
  const path = getPathFromRef(docRef);
  if (!isFounderBypass() && (localStorage.getItem('company_quota_exceeded') === 'true' || isResourceExhaustedCooldownActive()) && !isExemptFromQuotaBlock(path)) {
    triggerQuotaEvent(path);
    const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
    (error as any).code = 'resource-exhausted';
    throw error;
  }
  try {
    return await firestoreUpdateDoc(docRef, data);
  } catch (err: any) {
    if (isQuotaErrorLike(err)) activateResourceExhaustedCooldown(path);
    throw err;
  }
}

async function deleteDoc(docRef: any) {
  const path = getPathFromRef(docRef);
  if (!isFounderBypass() && (localStorage.getItem('company_quota_exceeded') === 'true' || isResourceExhaustedCooldownActive()) && !isExemptFromQuotaBlock(path)) {
    triggerQuotaEvent(path);
    const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
    (error as any).code = 'resource-exhausted';
    throw error;
  }
  try {
    return await firestoreDeleteDoc(docRef);
  } catch (err: any) {
    if (isQuotaErrorLike(err)) activateResourceExhaustedCooldown(path);
    throw err;
  }
}

async function setDoc(docRef: any, data: any, options?: any) {
  const path = getPathFromRef(docRef);
  if (!isFounderBypass() && (localStorage.getItem('company_quota_exceeded') === 'true' || isResourceExhaustedCooldownActive()) && !isExemptFromQuotaBlock(path)) {
    triggerQuotaEvent(path);
    const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
    (error as any).code = 'resource-exhausted';
    throw error;
  }
  try {
    return await firestoreSetDoc(docRef, data, options);
  } catch (err: any) {
    if (isQuotaErrorLike(err)) activateResourceExhaustedCooldown(path);
    throw err;
  }
}

async function runTransaction<T>(dbRef: any, updateFunction: (transaction: any) => Promise<T>): Promise<T> {
  if (!isFounderBypass() && (localStorage.getItem('company_quota_exceeded') === 'true' || isResourceExhaustedCooldownActive())) {
    return await firestoreRunTransaction(dbRef, async (transaction) => {
      const wrappedTransaction = {
        get: async (docRef: any) => {
          return await transaction.get(docRef);
        },
        set: (docRef: any, data: any, options?: any) => {
          const path = getPathFromRef(docRef);
          if (!isExemptFromQuotaBlock(path)) {
            triggerQuotaEvent(path);
            const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
            (error as any).code = 'resource-exhausted';
            throw error;
          }
          transaction.set(docRef, data, options);
          return wrappedTransaction;
        },
        update: (docRef: any, data: any) => {
          const path = getPathFromRef(docRef);
          if (!isExemptFromQuotaBlock(path)) {
            triggerQuotaEvent(path);
            const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
            (error as any).code = 'resource-exhausted';
            throw error;
          }
          transaction.update(docRef, data);
          return wrappedTransaction;
        },
        delete: (docRef: any) => {
          const path = getPathFromRef(docRef);
          if (!isExemptFromQuotaBlock(path)) {
            triggerQuotaEvent(path);
            const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
            (error as any).code = 'resource-exhausted';
            throw error;
          }
          transaction.delete(docRef);
          return wrappedTransaction;
        }
      };
      return await updateFunction(wrappedTransaction);
    });
  }
  try {
    return await firestoreRunTransaction(dbRef, updateFunction);
  } catch (err: any) {
    if (isQuotaErrorLike(err)) {
      activateResourceExhaustedCooldown('transaction');
    }
    throw err;
  }
}

function writeBatch(dbRef: any) {
  const batch = firestoreWriteBatch(dbRef);
  if (!isFounderBypass() && (localStorage.getItem('company_quota_exceeded') === 'true' || isResourceExhaustedCooldownActive())) {
    return {
      set: (docRef: any, data: any, options?: any) => {
        const path = getPathFromRef(docRef);
        if (!isExemptFromQuotaBlock(path)) {
          triggerQuotaEvent(path);
          const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
          (error as any).code = 'resource-exhausted';
          throw error;
        }
        batch.set(docRef, data, options);
      },
      update: (docRef: any, data: any) => {
        const path = getPathFromRef(docRef);
        if (!isExemptFromQuotaBlock(path)) {
          triggerQuotaEvent(path);
          const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
          (error as any).code = 'resource-exhausted';
          throw error;
        }
        batch.update(docRef, data);
      },
      delete: (docRef: any) => {
        const path = getPathFromRef(docRef);
        if (!isExemptFromQuotaBlock(path)) {
          triggerQuotaEvent(path);
          const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
          (error as any).code = 'resource-exhausted';
          throw error;
        }
        batch.delete(docRef);
      },
      commit: async () => {
        try {
          return await batch.commit();
        } catch (err: any) {
          if (isQuotaErrorLike(err)) {
            activateResourceExhaustedCooldown('batch');
          }
          throw err;
        }
      }
    } as any;
  }
  const origCommit = batch.commit.bind(batch);
  batch.commit = async () => {
    try {
      return await origCommit();
    } catch (err: any) {
      if (isQuotaErrorLike(err)) {
        activateResourceExhaustedCooldown('batch');
      }
      throw err;
    }
  };
  return batch;
}
import { initializeApp } from 'firebase/app';
import { 
  Feature,
  FeatureCategory
} from '../constants/features';
import { 
  Company, 
  Ledger, 
  Voucher, 
  Item, 
  Employee, 
  SalarySheet, 
  Advance, 
  Loan, 
  AppNotification,
  PrintingOrder,
  PrintingMachine,
  UserProfile,
  SubscriptionPlan,
  MenuConfig,
  MenuGroupConfig,
  MenuItemConfig,
  TaxRate,
  Lead,
  Interaction,
  PurchaseOrder,
  Batch,
  SerialNumber,
  AIByokConfig,
  AIByokTestResult
} from '../types';
import { GoogleGenAI } from "@google/genai";
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import { getAuth, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize a secondary auth instance for admin tasks (adding users)
// This avoids signing out the current admin user
const secondaryApp = initializeApp(firebaseConfig, 'Secondary');
const secondaryAuth = getAuth(secondaryApp);

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const isQuota = isQuotaErrorLike(error);
  if (isQuota) {
    activateResourceExhaustedCooldown(path || 'unknown');
  }

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  
  // Suppress error_logs Firestore writes when quota is exhausted or cooldown is active
  const inQuotaState =
    isQuota ||
    isResourceExhaustedCooldownActive() ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('company_quota_exceeded') === 'true');

  if (!inQuotaState) {
    try {
      errorService.logError({
        message: `Firestore Error: ${errInfo.error}`,
        metadata: {
          operationType,
          path,
          auth: errInfo.authInfo,
          stack: error instanceof Error ? error.stack : undefined
        },
        severity: 'error',
        companyId: localStorage.getItem('last_company_id') || undefined,
        componentName: 'erpService'
      });
    } catch (logErr) {
      if (!isQuotaErrorLike(logErr)) {
        console.warn('Failed to log error to Firestore:', logErr);
      }
    }
  }

  if (inQuotaState) {
    const now = Date.now();
    if (now - _lastCacheFallbackEventAt > 4000) {
      _lastCacheFallbackEventAt = now;
      console.warn('Firestore quota/cooldown active:', operationType, path);
    }
  } else {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

function cleanData(data: any): any {
  if (data === undefined) return null;
  if (data === null) return null;
  if (Array.isArray(data)) return data.map(cleanData);
  if (typeof data === 'object' && !(data instanceof Date) && !(data instanceof Timestamp)) {
    const cleaned: any = {};
    for (const key in data) {
      const value = cleanData(data[key]);
      if (value !== null) {
        cleaned[key] = value;
      }
    }
    return cleaned;
  }
  return data;
}

export function deduplicateMenuConfig(config: MenuConfig | null): MenuConfig | null {
  if (!config || !Array.isArray(config.groups)) return config;

  const mergedGroupsMap = new Map<string, MenuGroupConfig>();

  config.groups.forEach((group) => {
    if (!group || !group.group) return;
    
    // Normalize group name as key for merging (e.g., masters)
    const normalizedGroupName = group.group.trim().toLowerCase();

    // Deduplicate items inside this group:
    const seenPathsAndIds = new Set<string>();
    const uniqueItems: MenuItemConfig[] = [];
    
    if (Array.isArray(group.items)) {
      group.items.forEach((item) => {
        if (!item) return;
        const key = ((item.id || '').trim().toLowerCase() + '||' + (item.to || '').trim().toLowerCase());
        const toUrl = (item.to || '').trim().toLowerCase();
        
        if (key && !seenPathsAndIds.has(key) && !seenPathsAndIds.has(toUrl)) {
          seenPathsAndIds.add(key);
          seenPathsAndIds.add(toUrl);
          uniqueItems.push(item);
        }
      });
    }

    const existingGroup = mergedGroupsMap.get(normalizedGroupName);
    if (existingGroup) {
      // Merge items from group into existingGroup
      uniqueItems.forEach((item) => {
        const key = ((item.id || '').trim().toLowerCase() + '||' + (item.to || '').trim().toLowerCase());
        const toUrl = (item.to || '').trim().toLowerCase();
        
        const existingItemKeys = new Set(
          existingGroup.items.map(i => (i.id || '').trim().toLowerCase() + '||' + (i.to || '').trim().toLowerCase())
        );
        const existingItemPaths = new Set(
          existingGroup.items.map(i => (i.to || '').trim().toLowerCase())
        );

        if (!existingItemKeys.has(key) && !existingItemPaths.has(toUrl)) {
          existingGroup.items.push(item);
        }
      });
    } else {
      mergedGroupsMap.set(normalizedGroupName, {
        ...group,
        items: uniqueItems
      });
    }
  });

  return {
    ...config,
    groups: Array.from(mergedGroupsMap.values()),
    updatedAt: config.updatedAt ? (typeof config.updatedAt.toDate === 'function' ? config.updatedAt.toDate() : config.updatedAt) : new Date()
  };
}

export function deduplicateByName<T extends { id?: string; name?: string }>(items: T[], keyField: keyof T = 'name' as keyof T): T[] {
  if (!Array.isArray(items)) return [];
  const map = new Map<string, T>();
  for (const item of items) {
    if (!item) continue;
    const val = String((item as any)[keyField] || (item as any).name || (item as any).id || '').trim().toLowerCase();
    if (!val) continue;
    if (!map.has(val)) {
      map.set(val, item);
    }
  }
  return Array.from(map.values());
}

export const erpService: any = {
  // Demo Mode Client-side Database Helpers
  isDemoMode() {
    return localStorage.getItem('erp_is_demo_mode') === 'true';
  },

  _isDemo(companyId?: string) {
    return companyId === 'demo' || companyId === 'demo_company' || this.isDemoMode();
  },

  _getDemoData(colName: string): any[] {
    const dbStr = localStorage.getItem('erp_demo_db');
    let dataObj: any = {};
    if (dbStr) {
      try {
        dataObj = JSON.parse(dbStr);
      } catch (e) {
        dataObj = {};
      }
    }
    return dataObj[colName] || [];
  },

  _saveDemoData(colName: string, data: any[]) {
    const dbStr = localStorage.getItem('erp_demo_db');
    let dataObj: any = {};
    if (dbStr) {
      try {
        dataObj = JSON.parse(dbStr);
      } catch (e) {}
    }
    dataObj[colName] = data;
    try {
      const serialized = JSON.stringify(dataObj);
      if (serialized.length > 2_000_000) {
        console.warn(`[DemoDB] Payload nearing localStorage limit (${Math.round(serialized.length / 1024)} KB).`);
      }
      localStorage.setItem('erp_demo_db', serialized);
      localStorage.setItem('erp_demo_db_initialized', 'true');
    } catch (err) {
      console.warn('[DemoDB] Failed to persist demo database (storage full or unavailable):', err);
      markCacheFallbackUsed('demo_db');
    }
  },

  _demoCreate(colName: string, docData: any) {
    const list = this._getDemoData(colName);
    const companyId = docData?.companyId || localStorage.getItem('erp_demo_company_id') || 'demo_company_id';
    const newDoc = {
      ...docData,
      companyId,
      id: 'demo_' + colName + '_' + Date.now() + Math.random().toString(36).substring(2, 7),
      createdAt: new Date().toISOString()
    };
    list.push(newDoc);
    this._saveDemoData(colName, list);
    this._emitCacheUpdated(colName, companyId);
    return newDoc;
  },

  _demoUpdate(colName: string, id: string, docData: any) {
    const list = this._getDemoData(colName);
    const index = list.findIndex((x: any) => x.id === id);
    if (index !== -1) {
      list[index] = {
        ...list[index],
        ...docData,
        id
      };
      this._saveDemoData(colName, list);
      const companyId = list[index]?.companyId || docData?.companyId || localStorage.getItem('erp_demo_company_id') || 'demo_company_id';
      this._emitCacheUpdated(colName, companyId);
    }
    return list[index];
  },

  _demoDelete(colName: string, id: string) {
    const list = this._getDemoData(colName);
    const target = list.find((x: any) => x.id === id);
    const filtered = list.filter((x: any) => x.id !== id);
    this._saveDemoData(colName, filtered);
    const companyId = target?.companyId || localStorage.getItem('erp_demo_company_id') || 'demo_company_id';
    this._emitCacheUpdated(colName, companyId);
  },

  initDemoDbIfNeeded() {
    if (!localStorage.getItem('erp_demo_db_initialized') || !localStorage.getItem('erp_demo_db')) {
      const demoDb: any = {
        ledger_groups: [
          { id: 'g_bank', name: 'Bank Accounts', nature: 'Asset' },
          { id: 'g_cash', name: 'Cash-in-Hand', nature: 'Asset' },
          { id: 'g_assets', name: 'Current Assets', nature: 'Asset' },
          { id: 'g_liabilities', name: 'Current Liabilities', nature: 'Liability' },
          { id: 'g_direct_exp', name: 'Direct Expenses', nature: 'Expense' },
          { id: 'g_direct_inc', name: 'Direct Incomes', nature: 'Income' },
          { id: 'g_fixed_assets', name: 'Fixed Assets', nature: 'Asset' },
          { id: 'g_indirect_exp', name: 'Indirect Expenses', nature: 'Expense' },
          { id: 'g_indirect_inc', name: 'Indirect Incomes', nature: 'Income' },
          { id: 'g_purchase', name: 'Purchase Accounts', nature: 'Expense' },
          { id: 'g_sales', name: 'Sales Accounts', nature: 'Income' },
          { id: 'g_creditors', name: 'Sundry Creditors', nature: 'Liability' },
          { id: 'g_debtors', name: 'Sundry Debtors', nature: 'Asset' },
          { id: 'g_capital', name: 'Capital Account', nature: 'Liability' }
        ],
        voucher_types: [
          { id: 'vt_sales', name: 'Sales', base_type: 'Sales' },
          { id: 'vt_purchase', name: 'Purchase', base_type: 'Purchase' },
          { id: 'vt_payment', name: 'Payment', base_type: 'Payment' },
          { id: 'vt_receipt', name: 'Receipt', base_type: 'Receipt' },
          { id: 'vt_contra', name: 'Contra', base_type: 'Contra' },
          { id: 'vt_journal', name: 'Journal', base_type: 'Journal' },
          { id: 'vt_credit_note', name: 'Credit Note', base_type: 'Credit Note' },
          { id: 'vt_debit_note', name: 'Debit Note', base_type: 'Debit Note' }
        ],
        units: [
          { id: 'u_pcs', name: 'Pcs', formal_name: 'Pieces' },
          { id: 'u_kg', name: 'Kg', formal_name: 'Kilograms' }
        ],
        godowns: [
          { id: 'godown_main', name: 'Main Warehouse', companyId: 'demo_company_id' },
          { id: 'godown_retail', name: 'Retail Store', companyId: 'demo_company_id' }
        ],
        ledgers: [
          { id: 'l_cash', name: 'Cash', parent_group_id: 'g_cash', opening_balance: 150000, current_balance: 150000, companyId: 'demo_company_id' },
          { id: 'l_bank', name: 'Prime Bank A/C', parent_group_id: 'g_bank', opening_balance: 500000, current_balance: 500000, companyId: 'demo_company_id' },
          { id: 'l_sales', name: 'Sales Ledger', parent_group_id: 'g_sales', opening_balance: 0, current_balance: 0, companyId: 'demo_company_id' },
          { id: 'l_purchase', name: 'Purchase Ledger', parent_group_id: 'g_purchase', opening_balance: 0, current_balance: 0, companyId: 'demo_company_id' },
          { id: 'l_rent', name: 'Office Rent', parent_group_id: 'g_indirect_exp', opening_balance: 0, current_balance: 0, companyId: 'demo_company_id' },
          { id: 'l_salaries', name: 'Employee Salaries', parent_group_id: 'g_indirect_exp', opening_balance: 0, current_balance: 0, companyId: 'demo_company_id' },
          { id: 'l_customer_a', name: 'Acme Corporates', parent_group_id: 'g_debtors', opening_balance: 50000, current_balance: 50000, companyId: 'demo_company_id' },
          { id: 'l_vendor_a', name: 'Apex Distributing', parent_group_id: 'g_creditors', opening_balance: -30000, current_balance: -30000, companyId: 'demo_company_id' }
        ],
        items: [
          { id: 'item_laptop', name: 'Core i7 Laptop', unit_id: 'u_pcs', current_stock: 25, rate: 45000, companyId: 'demo_company_id' },
          { id: 'item_monitor', name: '24" LED Monitor', unit_id: 'u_pcs', current_stock: 50, rate: 12000, companyId: 'demo_company_id' },
          { id: 'item_keyboard', name: 'Mechanical Keyboard', unit_id: 'u_pcs', current_stock: 120, rate: 25000, companyId: 'demo_company_id' }
        ],
        vouchers: [],
        voucher_entries: [],
        inventory_entries: [],
        tax_rates: [
          { id: 't_vat_15', name: 'VAT 15%', rate: 15, companyId: 'demo_company_id' }
        ]
      };
      try {
        localStorage.setItem('erp_demo_db', JSON.stringify(demoDb));
        localStorage.setItem('erp_demo_db_initialized', 'true');
      } catch (err) {
        console.warn('[DemoDB] Failed to initialize demo database (storage full or unavailable):', err);
        markCacheFallbackUsed('demo_db');
      }
    }
  },

  // Caching mechanism for voucher serials and common collections to significantly reduce reads
  _serialsCache: {} as Record<string, { data: Record<string, number>, timestamp: number }>,
  _serialsCounterCache: {} as Record<string, { lastSerial: number, timestamp: number }>,
  _collectionCountCache: {} as Record<string, { count: number, timestamp: number }>,
  _ordersCache: {} as Record<string, { data: any[], timestamp: number }>,
  _machinesCache: {} as Record<string, { data: any[], timestamp: number }>,
  _ledgersCache: {} as Record<string, { data: Ledger[], timestamp: number }>,
  _itemsCache: {} as Record<string, { data: Item[], timestamp: number }>,
  _godownsCache: {} as Record<string, { data: any[], timestamp: number }>,
  _employeesCache: {} as Record<string, { data: any[], timestamp: number }>,
  _unitsCache: {} as Record<string, { data: any[], timestamp: number }>,
  _dashboardStatsCache: {} as Record<string, { data: any, timestamp: number }>,
  _collectionTTL: 7200000, // 2 hours for collections (aggressive caching with instant save-time local patching)
  _SERIALS_CACHE_TTL: 1800000, // 30 minutes for serials cache
  _ledgerGroupsCache: {} as Record<string, { data: any[], timestamp: number }>,
  _voucherTypesCache: {} as Record<string, { data: any[], timestamp: number }>,
  _stockGroupsCache: {} as Record<string, { data: any[], timestamp: number }>,
  _stockCategoriesCache: {} as Record<string, { data: any[], timestamp: number }>,
  _employeeGroupsCache: {} as Record<string, { data: any[], timestamp: number }>,
  _employeeCategoriesCache: {} as Record<string, { data: any[], timestamp: number }>,
  _attendanceTypesCache: {} as Record<string, { data: any[], timestamp: number }>,
  _usersCache: {} as Record<string, { data: any[], timestamp: number }>,
  _activityLogsCache: {} as Record<string, { data: any[], timestamp: number }>,

  _singleLedgerCache: {} as Record<string, { data: Ledger, timestamp: number }>,
  _singleItemCache: {} as Record<string, { data: Item, timestamp: number }>,

  _genericCollectionsCache: {} as Record<string, { data: any[], timestamp: number }>,
  _vouchersByDateRangeCache: {} as Record<string, { data: any[], timestamp: number }>,
  _vouchersByTypeCache: {} as Record<string, { data: any[], timestamp: number }>,
  _vouchersByGroupCache: {} as Record<string, { data: any[], timestamp: number }>,
  _ledgerBalanceCache: {} as Record<string, { data: number, timestamp: number }>,
  _voucherDetailCache: {} as Record<string, { data: any, timestamp: number }>,
  _voucherHeaderCache: {} as Record<string, { data: any, timestamp: number }>,
  _voucherWithEntriesCache: {} as Record<string, { data: any[], timestamp: number }>,
  _ledgerMovementBeforeDateCache: {} as Record<string, { data: number, timestamp: number }>,
  _itemStatsCache: {} as Record<string, { data: any, timestamp: number }>,
  _itemInventoryEntriesCache: {} as Record<string, { data: any[], timestamp: number }>,
  _preloadedCompanies: {} as Record<string, number>,
  _userCompaniesCache: {} as Record<string, { data: any[], timestamp: number }>,
  _cashBankSummaryCache: {} as Record<string, { data: any[], timestamp: number }>,
  _allUsersCache: null as { data: any[], timestamp: number } | null,
  _subscriptionOrdersCache: {} as Record<string, { data: any[], timestamp: number }>,
  _subscriptionHistoryCache: {} as Record<string, { data: any[], timestamp: number }>,

  _hasFullVoucherArrays(v: any): boolean {
    if (!v || !Array.isArray(v.entries) || !Array.isArray(v.inventory)) return false;
    if (v._entriesLoadFailed || v._inventoryLoadFailed || v._missingInventory) return false;
    const vTypeLower = String(v.v_type || v.type || '').trim().toLowerCase();
    const isItemBearingType = [
      'sales', 'purchase', 'delivery note', 'receipt note',
      'rejection out', 'rejection in', 'sales return', 'purchase return',
      'physical stock', 'material in', 'material out', 'stock journal'
    ].includes(vTypeLower);
    const hasItemNamesHint = Boolean(String(v.item_names || '').trim());
    const totalAmt = Number(v.total_amount || 0);
    if (
      v.inventory.length === 0 &&
      (hasItemNamesHint || (isItemBearingType && vTypeLower !== 'physical stock' && totalAmt > 0))
    ) {
      return false;
    }
    if (
      v.entries.length === 0 &&
      totalAmt > 0 &&
      vTypeLower !== 'physical stock' &&
      vTypeLower !== 'stock journal'
    ) {
      return false;
    }
    return true;
  },

  invalidateVoucherDetailCache(id: string) {
    if (!id) return;
    delete this._voucherDetailCache[id];
    delete this._voucherHeaderCache[id];
    try {
      localStorage.removeItem(`voucher_detail_${id}`);
    } catch {}
  },

  _extractVoucherArrays(v: any): { entries: any[]; inventory: any[] } {
    const entries = Array.isArray(v?.entries)
      ? v.entries
      : Array.isArray(v?.voucher_entries)
        ? v.voucher_entries
        : [];
    const inventory = Array.isArray(v?.inventory)
      ? v.inventory
      : Array.isArray(v?.inventory_entries)
        ? v.inventory_entries
        : Array.isArray(v?.items)
          ? v.items
          : [];
    return { entries, inventory };
  },

  _cacheSyncChannel: null as BroadcastChannel | null,
  _cacheSyncUnloadBound: false,
  _cacheSyncSeq: 0,

  _emitCacheUpdated(colName: string, companyId?: string) {
    if (typeof window === 'undefined' || !colName) return;
    this._cacheSyncSeq += 1;
    const payload = { colName, companyId: companyId || '', ts: Date.now(), seq: this._cacheSyncSeq };
    try {
      window.dispatchEvent(new CustomEvent('erp_cache_updated', { detail: payload }));
    } catch {}
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        if (!this._cacheSyncChannel) {
          this._cacheSyncChannel = new BroadcastChannel('tallyflow_cache_sync_v1');
        }
        if (!this._cacheSyncUnloadBound) {
          this._cacheSyncUnloadBound = true;
          const cleanupChannel = () => {
            try {
              this._cacheSyncChannel?.close();
            } catch {}
            this._cacheSyncChannel = null;
          };
          window.addEventListener('pagehide', cleanupChannel);
          window.addEventListener('beforeunload', cleanupChannel);
        }
        this._cacheSyncChannel.postMessage(payload);
      } else if (window.localStorage) {
        window.localStorage.setItem('tf_cache_sync_ping', JSON.stringify(payload));
      }
    } catch {}
  },

  _getInMemoryCollectionCache(colName: string, companyId: string): { data: any[], timestamp: number } | undefined {
    const cacheKey = `${colName}_${companyId}`;
    if (colName === 'ledgers') return this._ledgersCache[companyId] || this._genericCollectionsCache[cacheKey];
    if (colName === 'items') return this._itemsCache[companyId];
    if (colName === 'godowns') return this._godownsCache[companyId];
    if (colName === 'employees') return this._employeesCache[companyId];
    if (colName === 'units') return this._unitsCache[companyId];
    if (colName === 'ledger_groups') return this._ledgerGroupsCache[companyId];
    if (colName === 'voucher_types') return this._voucherTypesCache[companyId];
    else if (colName === 'stock_groups') return this._stockGroupsCache[companyId];
    else if (colName === 'stock_categories') return this._stockCategoriesCache[companyId];
    else if (colName === 'employee_groups') return this._employeeGroupsCache[companyId];
    else if (colName === 'employee_categories') return this._employeeCategoriesCache[companyId];
    else if (colName === 'attendance_types') return this._attendanceTypesCache[companyId];
    return this._genericCollectionsCache[cacheKey];
  },

  _setInMemoryCollectionCache(colName: string, companyId: string, entry: { data: any[], timestamp: number }) {
    const cacheKey = `${colName}_${companyId}`;
    if (colName === 'ledgers') {
      this._ledgersCache[companyId] = entry;
      this._genericCollectionsCache[cacheKey] = entry;
    } else if (colName === 'items') this._itemsCache[companyId] = entry;
    else if (colName === 'godowns') this._godownsCache[companyId] = entry;
    else if (colName === 'employees') this._employeesCache[companyId] = entry;
    else if (colName === 'units') this._unitsCache[companyId] = entry;
    else if (colName === 'ledger_groups') this._ledgerGroupsCache[companyId] = entry;
    else if (colName === 'voucher_types') this._voucherTypesCache[companyId] = entry;
    else if (colName === 'stock_groups') this._stockGroupsCache[companyId] = entry;
    else if (colName === 'stock_categories') this._stockCategoriesCache[companyId] = entry;
    else if (colName === 'employee_groups') this._employeeGroupsCache[companyId] = entry;
    else if (colName === 'employee_categories') this._employeeCategoriesCache[companyId] = entry;
    else if (colName === 'attendance_types') this._attendanceTypesCache[companyId] = entry;
    else this._genericCollectionsCache[cacheKey] = entry;
  },

  _clearInMemoryCollectionCache(colName: string, companyId: string) {
    const cacheKey = `${colName}_${companyId}`;
    if (colName === 'ledgers') {
      this._ledgersCache[companyId] = { data: [], timestamp: 0 };
      delete this._genericCollectionsCache[cacheKey];
    } else if (colName === 'items') this._itemsCache[companyId] = { data: [], timestamp: 0 };
    else if (colName === 'godowns') this._godownsCache[companyId] = { data: [], timestamp: 0 };
    else if (colName === 'employees') this._employeesCache[companyId] = { data: [], timestamp: 0 };
    else if (colName === 'units') this._unitsCache[companyId] = { data: [], timestamp: 0 };
    else if (colName === 'ledger_groups') this._ledgerGroupsCache[companyId] = { data: [], timestamp: 0 };
    else if (colName === 'voucher_types') this._voucherTypesCache[companyId] = { data: [], timestamp: 0 };
    else if (colName === 'stock_groups') this._stockGroupsCache[companyId] = { data: [], timestamp: 0 };
    else if (colName === 'stock_categories') this._stockCategoriesCache[companyId] = { data: [], timestamp: 0 };
    else if (colName === 'employee_groups') this._employeeGroupsCache[companyId] = { data: [], timestamp: 0 };
    else if (colName === 'employee_categories') this._employeeCategoriesCache[companyId] = { data: [], timestamp: 0 };
    else if (colName === 'attendance_types') this._attendanceTypesCache[companyId] = { data: [], timestamp: 0 };
    else delete this._genericCollectionsCache[cacheKey];
  },

  _adjustCollectionCountCache(colName: string, companyId: string, delta: number) {
    if (!companyId || !colName || delta === 0) return;
    const countKey = `${colName}_${companyId}`;
    if (this._collectionCountCache[countKey]) {
      this._collectionCountCache[countKey] = {
        count: Math.max(0, (this._collectionCountCache[countKey].count || 0) + delta),
        timestamp: Date.now()
      };
    }
    try {
      const rawCount = localStorage.getItem(`cache_count_${countKey}`);
      if (rawCount) {
        const parsed = JSON.parse(rawCount);
        if (parsed && typeof parsed.count === 'number') {
          localStorage.setItem(
            `cache_count_${countKey}`,
            JSON.stringify({ ...parsed, count: Math.max(0, parsed.count + delta), timestamp: Date.now() })
          );
        }
      }
    } catch {}
  },

  _updateCachedCollection(colName: string, companyId: string, item: any, op: 'add' | 'update' | 'delete') {
    if (!companyId) return;
    try {
      const cacheKey = `${colName}_${companyId}`;
      let baseData: any[] | null = null;
      try {
        const cachedStr = localStorage.getItem(`col_cache_${cacheKey}`);
        if (cachedStr) {
          const parsed = JSON.parse(cachedStr);
          if (parsed && Array.isArray(parsed.data)) {
            baseData = parsed.data;
          }
        }
      } catch {}

      if (baseData === null) {
        const memCache = this._getInMemoryCollectionCache(colName, companyId);
        if (memCache && (memCache.timestamp || 0) > 0 && Array.isArray(memCache.data)) {
          baseData = memCache.data;
        }
      }

      // If neither localStorage nor in-memory cache has a populated base list,
      // invalidate instead of overwriting the entire collection with [item] or [].
      if (baseData === null) {
        this._clearInMemoryCollectionCache(colName, companyId);
        try {
          localStorage.removeItem(`col_cache_${cacheKey}`);
        } catch {}
        this._emitCacheUpdated(colName, companyId);
        return;
      }

      let data = [...baseData];
      if (op === 'add') {
        const targetId = item.id || ('id_' + Date.now() + Math.random().toString(36).substring(2, 7));
        item.id = targetId;
        const existsIndex = data.findIndex(existing => existing.id && existing.id === targetId);
        if (existsIndex === -1) {
          data.push(item);
        } else {
          data[existsIndex] = { ...data[existsIndex], ...item };
        }
      } else if (op === 'update') {
        data = data.map(existing => (existing.id && existing.id === item.id) ? { ...existing, ...item } : existing);
      } else if (op === 'delete') {
        data = data.filter(existing => existing.id !== item.id);
      }

      if (['ledger_groups', 'voucher_types', 'stock_groups', 'stock_categories', 'employee_groups', 'employee_categories', 'attendance_types', 'pay_heads', 'units', 'godowns'].includes(colName)) {
        data = deduplicateByName(data);
      }

      const timestamp = Date.now();
      const entry = { data, timestamp };
      try {
        localStorage.setItem(`col_cache_${cacheKey}`, JSON.stringify(entry));
      } catch {}

      this._setInMemoryCollectionCache(colName, companyId, entry);
      this._emitCacheUpdated(colName, companyId);
    } catch (e) {
      console.warn('Error updating cached collection:', e);
    }
  },

  _replaceCachedSubCollection(colName: string, companyId: string, voucherId: string, newEntries: any[]) {
    if (!companyId) return;
    try {
      const cacheKey = `${colName}_${companyId}`;
      let baseData: any[] | null = null;
      try {
        const cachedStr = localStorage.getItem(`col_cache_${cacheKey}`);
        if (cachedStr) {
          const parsed = JSON.parse(cachedStr);
          if (parsed && Array.isArray(parsed.data)) {
            baseData = parsed.data;
          }
        }
      } catch {}

      if (baseData === null) {
        const memCache = this._genericCollectionsCache[cacheKey];
        if (memCache && (memCache.timestamp || 0) > 0 && Array.isArray(memCache.data)) {
          baseData = memCache.data;
        }
      }

      if (baseData === null) {
        delete this._genericCollectionsCache[cacheKey];
        try {
          localStorage.removeItem(`col_cache_${cacheKey}`);
        } catch {}
        this._emitCacheUpdated(colName, companyId);
        return;
      }

      let data = baseData.filter((item: any) => item.voucher_id !== voucherId);
      const cleanNewEntries = (newEntries || []).map((e: any, idx: number) => ({
        ...e,
        voucher_id: e.voucher_id || voucherId,
        id: e.id || (`${voucherId}_${idx}`)
      }));
      data.push(...cleanNewEntries);
      
      const timestamp = Date.now();
      try {
        localStorage.setItem(`col_cache_${cacheKey}`, JSON.stringify({ data, timestamp }));
      } catch {}
      this._genericCollectionsCache[cacheKey] = { data, timestamp };
      this._emitCacheUpdated(colName, companyId);
    } catch (e) {
      console.warn('Error replacing cached subcollection:', e);
    }
  },

  _removeCachedSubCollection(colName: string, companyId: string, voucherId: string) {
    this._replaceCachedSubCollection(colName, companyId, voucherId, []);
  },

  invalidateLedgersCache(companyId: string) {
    if (!companyId) return;
    this._ledgersCache[companyId] = { data: [], timestamp: 0 };
    delete this._genericCollectionsCache[`ledgers_${companyId}`];
    this._singleLedgerCache = {};
    try {
      localStorage.removeItem(`col_cache_ledgers_${companyId}`);
    } catch (e) {}
    this._emitCacheUpdated('ledgers', companyId);
  },

  invalidateItemsCache(companyId: string) {
    if (!companyId) return;
    this._itemsCache[companyId] = { data: [], timestamp: 0 };
    this._singleItemCache = {};
    try {
      localStorage.removeItem(`col_cache_items_${companyId}`);
    } catch (e) {}
    this._emitCacheUpdated('items', companyId);
  },

  invalidateAllCaches(companyId: string) {
    if (!companyId) return;
    this._itemStatsCache = {};
    this._serialsCache[companyId] = { data: {}, timestamp: 0 };
    this._ledgersCache[companyId] = { data: [], timestamp: 0 };
    this._itemsCache[companyId] = { data: [], timestamp: 0 };
    this._ledgerGroupsCache[companyId] = { data: [], timestamp: 0 };
    this._voucherTypesCache[companyId] = { data: [], timestamp: 0 };
    this._stockGroupsCache[companyId] = { data: [], timestamp: 0 };
    this._stockCategoriesCache[companyId] = { data: [], timestamp: 0 };
    this._employeeGroupsCache[companyId] = { data: [], timestamp: 0 };
    this._employeeCategoriesCache[companyId] = { data: [], timestamp: 0 };
    this._attendanceTypesCache[companyId] = { data: [], timestamp: 0 };
    this._godownsCache[companyId] = { data: [], timestamp: 0 };
    this._employeesCache[companyId] = { data: [], timestamp: 0 };
    this._unitsCache[companyId] = { data: [], timestamp: 0 };
    this._usersCache[companyId] = { data: [], timestamp: 0 };
    delete this._ordersCache[companyId];
    delete this._machinesCache[companyId];
    this._dashboardStatsCache = {};
    this._recentVouchersCache = {};
    this._ledgerBalanceCache = {};
    this._voucherDetailCache = {};
    this._voucherHeaderCache = {};
    this._singleLedgerCache = {};
    this._singleItemCache = {};
    this._voucherWithEntriesCache = {};
    this._ledgerMovementBeforeDateCache = {};
    this._itemInventoryEntriesCache = {};
    if (this._searchVouchersCache.companyId === companyId) {
      this._searchVouchersCache = { companyId: '', data: [], timestamp: 0 };
    }
    this._clearSearchMissQueriesForCompany(companyId);
    this._vouchersByDateRangeCache = {};
    this._vouchersByTypeCache = {};
    this._vouchersByGroupCache = {};
    this._voucherEntriesByDateCache = {};
    this._voucherEntriesByDateRangeCache = {};
    this._inventoryEntriesByDateCache = {};

    const suffix = `_${companyId}`;
    Object.keys(this._genericCollectionsCache).forEach(key => {
      if (key.endsWith(suffix)) {
        delete this._genericCollectionsCache[key];
      }
    });

    Object.keys(this._collectionCountCache).forEach(key => {
      if (key.endsWith(suffix)) {
        delete this._collectionCountCache[key];
      }
    });

    Object.keys(this._swrCache).forEach(key => {
      if (key.endsWith(suffix)) {
        delete this._swrCache[key];
        try {
          localStorage.removeItem(`swr_${key}`);
        } catch (e) {}
      }
    });

    // Clear all collection, count, and query localStorage caches for this company
    const collectionsToClear = [
      'ledgers', 'items', 'godowns', 'employees', 'units',
      'ledger_groups', 'voucher_types', 'stock_groups',
      'stock_categories', 'employee_groups', 'employee_categories', 'attendance_types',
      'salary_sheets', 'pay_heads', 'salary_structures',
      'attendance', 'advances', 'loans', 'tax_rates',
      'leads', 'interactions', 'purchase_orders',
      'godown_stock', 'batches', 'serial_numbers',
      'vouchers', 'voucher_entries', 'inventory_entries'
    ];
    collectionsToClear.forEach(col => {
      try {
        localStorage.removeItem(`col_cache_${col}_${companyId}`);
        localStorage.removeItem(`cache_count_${col}_${companyId}`);
      } catch (e) {}
    });

    try {
      const prefixes = [
        `cache_count_`,
        `vouchers_range_${companyId}_`,
        `vouchers_type_${companyId}_`,
        `vouchers_group_${companyId}_`,
        `entries_range_${companyId}_`,
        `entries_by_date_${companyId}_`,
        `inv_entries_range_${companyId}_`,
        `group_summary_${companyId}_`,
        `voucher_detail_${companyId}_`,
        `item_inv_entries_${companyId}_`,
        `cache_orders_${companyId}`,
        `cache_machines_${companyId}`
      ];
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k.startsWith('cache_count_') && k.endsWith(suffix)) {
          localStorage.removeItem(k);
        } else if (prefixes.some(p => p !== 'cache_count_' && k.startsWith(p))) {
          localStorage.removeItem(k);
        }
      }
    } catch (e) {}
  },

  _parseLedgerRangeKey(key: string, companyId: string): { ledgerId: string; startDate: string; endDate: string } | null {
    const prefix = `${companyId}_`;
    if (!key.startsWith(prefix)) return null;
    const rest = key.slice(prefix.length);
    const m = rest.match(/^(.+)_(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/);
    if (!m) return null;
    return { ledgerId: m[1], startDate: m[2], endDate: m[3] };
  },

  _parseLedgerDateKey(key: string, companyId: string): { ledgerId: string; date: string } | null {
    const prefix = `${companyId}_`;
    if (!key.startsWith(prefix)) return null;
    const rest = key.slice(prefix.length);
    const m = rest.match(/^(.+)_(\d{4}-\d{2}-\d{2})$/);
    if (!m) return null;
    return { ledgerId: m[1], date: m[2] };
  },

  invalidateReportCaches(companyId: string) {
    if (!companyId) return;
    const prefix = `${companyId}_`;
    const suffix = `_${companyId}`;

    const clearMapByCompanyPrefix = (map: Record<string, any> | undefined) => {
      if (!map) return;
      Object.keys(map).forEach((k) => {
        if (k === companyId || k.startsWith(prefix) || k.endsWith(suffix)) {
          delete map[k];
        }
      });
    };

    clearMapByCompanyPrefix(this._dashboardStatsCache);
    clearMapByCompanyPrefix(this._recentVouchersCache);
    clearMapByCompanyPrefix(this._groupSummaryCache);
    clearMapByCompanyPrefix(this._cashBankSummaryCache);
    clearMapByCompanyPrefix(this._ledgerBalanceCache);
    clearMapByCompanyPrefix(this._vouchersByDateRangeCache);
    clearMapByCompanyPrefix(this._vouchersByTypeCache);
    clearMapByCompanyPrefix(this._vouchersByGroupCache);
    clearMapByCompanyPrefix(this._voucherEntriesByDateCache);
    clearMapByCompanyPrefix(this._voucherEntriesByDateRangeCache);
    clearMapByCompanyPrefix(this._inventoryEntriesByDateCache);

    cacheService.invalidateByPrefix(`dashboard_stats:${companyId}_`);
    cacheService.invalidateByPrefix(`recent_vouchers:${companyId}_`);

    const swrPrefixes = [
      'balancesheet_',
      'profitloss_',
      'dashboard_stats',
      'dashboard_recent_vouchers',
    ];
    Object.keys(this._swrCache).forEach((k) => {
      if (k.endsWith(suffix) && swrPrefixes.some((p) => k.startsWith(p))) {
        delete this._swrCache[k];
        try {
          localStorage.removeItem(`swr_${k}`);
        } catch {}
      }
    });

    const lsQueryPrefixes = [
      `vouchers_range_${companyId}_`,
      `vouchers_type_${companyId}_`,
      `vouchers_group_${companyId}_`,
      `entries_range_${companyId}_`,
      `entries_by_date_${companyId}_`,
      `inv_entries_range_${companyId}_`,
      `group_summary_${companyId}_`,
    ];
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (lsQueryPrefixes.some((p) => k.startsWith(p))) {
          localStorage.removeItem(k);
        } else if (k.startsWith('swr_') && k.endsWith(suffix)) {
          const inner = k.slice(4);
          if (swrPrefixes.some((p) => inner.startsWith(p))) {
            localStorage.removeItem(k);
          }
        }
      }
    } catch {}

    this._emitCacheUpdated('dashboard_stats', companyId);
    this._emitCacheUpdated('recent_vouchers', companyId);
  },

  requestCurrentReportRefresh(companyId?: string) {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('erp_report_refresh_requested', {
      detail: { companyId: companyId || '', mode: 'current', timestamp: Date.now() }
    }));
  },

  resyncCompanyData(companyId: string): { synced: boolean; reason?: string } {
    if (!companyId) return { synced: false, reason: 'missing_company' };
    if (isResourceExhaustedCooldownActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      markCacheFallbackUsed('resync_blocked_cooldown_or_offline');
      return { synced: false, reason: 'cooldown_or_offline' };
    }
    this.invalidateReportCaches(companyId);
    delete this._recentVouchersCache[companyId];
    Object.keys(this._recentVouchersCache || {}).forEach((k) => {
      if (k.startsWith(`${companyId}_`)) delete this._recentVouchersCache[k];
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('erp_report_refresh_requested', {
        detail: { companyId, mode: 'resync', timestamp: Date.now() }
      }));
    }
    return { synced: true };
  },

  localUiReset(): void {
    // 0 Firestore reads — clears only transient report/SWR view caches, preserving cooldown, auth, and pinned/master defaults
    this._swrCache = {};
    this._recentVouchersCache = {};
    this._searchVouchersCache = { companyId: '', data: [], timestamp: 0 };
    const preserveSwrPrefixes = ['swr_system_', 'swr_settings_', 'swr_usersettings_', 'swr_subscription_'];
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k.startsWith('swr_') && !preserveSwrPrefixes.some((p) => k.startsWith(p))) {
          localStorage.removeItem(k);
        }
      }
    } catch {}
  },

  _patchCachesOnCreate(companyId: string, voucher: any, entries: any[], inventoryEntries: any[]) {
    if (!companyId || !voucher) return;
    const safeEntries = Array.isArray(entries) ? entries : [];
    const safeInventory = Array.isArray(inventoryEntries) ? inventoryEntries : [];

    // 1. Update in-memory & localstorage ledgers cache
    let ledgersCache = this._ledgersCache[companyId];
    if (!ledgersCache || !Array.isArray(ledgersCache.data) || ledgersCache.data.length === 0) {
      try {
        const raw = localStorage.getItem(`col_cache_ledgers_${companyId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.data)) ledgersCache = parsed;
        }
      } catch {}
    }
    if (ledgersCache && Array.isArray(ledgersCache.data) && ledgersCache.data.length > 0) {
      ledgersCache.data = ledgersCache.data.map((l: any) => {
        const matchingEntries = safeEntries.filter((e: any) => e && e.ledger_id === l.id);
        if (matchingEntries.length > 0) {
          const balanceChange = matchingEntries.reduce(
            (sum: number, e: any) => sum + ((Number(e.debit) || 0) - (Number(e.credit) || 0)),
            0
          );
          return { ...l, current_balance: (Number(l.current_balance) || 0) + balanceChange };
        }
        return l;
      });
      this._ledgersCache[companyId] = ledgersCache;
      this._genericCollectionsCache[`ledgers_${companyId}`] = ledgersCache;
      try {
        localStorage.setItem(`col_cache_ledgers_${companyId}`, JSON.stringify(ledgersCache));
      } catch (e) {}
      this._emitCacheUpdated('ledgers', companyId);
    }

    // 2. Update in-memory & localstorage items cache
    let itemsCache = this._itemsCache[companyId];
    if (!itemsCache || !Array.isArray(itemsCache.data) || itemsCache.data.length === 0) {
      try {
        const raw = localStorage.getItem(`col_cache_items_${companyId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.data)) itemsCache = parsed;
        }
      } catch {}
    }
    if (itemsCache && Array.isArray(itemsCache.data) && itemsCache.data.length > 0) {
      itemsCache.data = itemsCache.data.map((item: any) => {
        const matchingInv = safeInventory.filter((i: any) => i && i.item_id === item.id);
        if (matchingInv.length > 0) {
          const vTypeLower = (voucher.v_type || '').toLowerCase();
          let runningStock = Number(item.current_stock) || 0;
          for (const invEntry of matchingInv) {
            if (vTypeLower === 'physical stock') {
              if (invEntry.godown_id) {
                runningStock += Number(invEntry.adjustment_qty) || 0;
              } else {
                runningStock = Number(invEntry.qty) || 0;
              }
            } else {
              const isOutward = getMovementType({ ...invEntry, v_type: invEntry.v_type || voucher.v_type }) === 'outward';
              const totalEntryQty = (Number(invEntry.qty) || 0) + (Number(invEntry.free_qty) || 0);
              runningStock += isOutward ? -totalEntryQty : totalEntryQty;
            }
          }
          return { ...item, current_stock: runningStock };
        }
        return item;
      });
      this._itemsCache[companyId] = itemsCache;
      try {
        localStorage.setItem(`col_cache_items_${companyId}`, JSON.stringify(itemsCache));
      } catch (e) {}
      this._emitCacheUpdated('items', companyId);
    }

    // 3. Add/Update in voucherDetailCache & voucherHeaderCache
    const now = Date.now();
    const fullDetail = {
      ...voucher,
      entries: safeEntries,
      inventory: safeInventory
    };
    if (voucher.id) {
      this._voucherDetailCache[voucher.id] = { data: fullDetail, timestamp: now };
      this._voucherHeaderCache[voucher.id] = { data: voucher, timestamp: now };
      try {
        localStorage.setItem(`voucher_detail_${companyId}_${voucher.id}`, JSON.stringify({ data: fullDetail, timestamp: now }));
        localStorage.removeItem(`voucher_detail_${voucher.id}`);
      } catch (e) {}
    }

    // 4. Insert into appropriate positions of the voucherWithEntriesCache lists
    for (const key of Object.keys(this._voucherWithEntriesCache)) {
      const parsedKey = this._parseLedgerRangeKey(key, companyId);
      if (parsedKey) {
        const { ledgerId, startDate, endDate } = parsedKey;
        const hasLedger = safeEntries.some((e: any) => e && e.ledger_id === ledgerId);
        const inRange = voucher.v_date >= startDate && voucher.v_date <= endDate;

        if (hasLedger && inRange) {
            const cached = this._voucherWithEntriesCache[key];
            if (cached && Array.isArray(cached.data)) {
              const fullVoucher = {
                ...voucher,
                voucher_entries: safeEntries,
                inventory: safeInventory
              };
              const filtered = cached.data.filter((v: any) => v.id !== voucher.id);
              filtered.push(fullVoucher);
              
              filtered.sort((a: any, b: any) => {
                const dateComp = (a.v_date || '').localeCompare(b.v_date || '');
                if (dateComp !== 0) return dateComp;
                
                const vTypeComp = (a.v_type || '').localeCompare(b.v_type || '');
                if (vTypeComp !== 0) return vTypeComp;

                const numA = parseInt(a.v_no?.replace(/\D/g, '') || '0') || 0;
                const numB = parseInt(b.v_no?.replace(/\D/g, '') || '0') || 0;
                if (numA !== numB && numA !== 0 && numB !== 0) return numA - numB;

                const vNoComp = (a.v_no || '').localeCompare(b.v_no || '', undefined, { numeric: true });
                if (vNoComp !== 0) return vNoComp;

                const serialA = a.serial_no || a.auto_serial_no || 0;
                const serialB = b.serial_no || b.auto_serial_no || 0;
                return serialA - serialB;
              });

            cached.data = filtered;
          }
        }
      }
    }

    // 5. Adjust ledgerMovementBeforeDateCache
    for (const key of Object.keys(this._ledgerMovementBeforeDateCache)) {
      const parsedKey = this._parseLedgerDateKey(key, companyId);
      if (parsedKey) {
        const { ledgerId, date } = parsedKey;
        if (voucher.v_date < date) {
          const matchingEntries = safeEntries.filter((e: any) => e && e.ledger_id === ledgerId);
          if (matchingEntries.length > 0) {
            const prevMovement = this._ledgerMovementBeforeDateCache[key].data || 0;
            const movementChange = matchingEntries.reduce(
              (sum: number, e: any) => sum + ((Number(e.debit) || 0) - (Number(e.credit) || 0)),
              0
            );
            this._ledgerMovementBeforeDateCache[key].data = prevMovement + movementChange;
          }
        }
      }
    }

    // 6. Update search and recent vouchers cached arrays
    if (this._searchVouchersCache.companyId === companyId && Array.isArray(this._searchVouchersCache.data)) {
      const idx = this._searchVouchersCache.data.findIndex((v: any) => v.id === voucher.id);
      if (idx === -1) {
        this._searchVouchersCache.data.unshift(voucher);
      } else {
        this._searchVouchersCache.data[idx] = voucher;
      }
      this._searchVouchersCache.timestamp = Date.now();
    }
    this._clearSearchMissQueriesForCompany(companyId);
    for (const key of Object.keys(this._recentVouchersCache)) {
      if (key.startsWith(companyId)) {
        const cached = this._recentVouchersCache[key];
        if (cached && Array.isArray(cached.data)) {
          const idx = cached.data.findIndex((v: any) => v.id === voucher.id);
          if (idx === -1) {
            cached.data.unshift(voucher);
          } else {
            cached.data[idx] = voucher;
          }
        }
      }
    }

    // 7. Inject into generic collection caches to keep general reports (like Daybook, Summary, Register, StockItemReport) fully up-to-date instantly!
    this._updateCachedCollection('vouchers', companyId, voucher, 'add');
    safeEntries.forEach((e: any) => this._updateCachedCollection('voucher_entries', companyId, e, 'add'));
    safeInventory.forEach((i: any) => this._updateCachedCollection('inventory_entries', companyId, i, 'add'));

    // 8. Delete cache entries for item stats & inventory entries so they dynamically recalculate accurate stats
    safeInventory.forEach((i: any) => {
      if (i?.item_id) {
        delete this._itemStatsCache[`${companyId}_${i.item_id}`];
        delete this._itemInventoryEntriesCache[`${companyId}_${i.item_id}`];
        try {
          localStorage.removeItem(`item_inv_entries_${companyId}_${i.item_id}`);
        } catch (e) {}
      }
    });

    // 9. Invalidate derived reports, period/range queries, and dashboard aggregates
    this.invalidateReportCaches(companyId);
  },

  _patchCachesOnUpdate(companyId: string, id: string, oldVoucher: any, newVoucher: any, newEntries: any[], newInventory: any[]) {
    if (!companyId) return;
    const { entries: safeOldEntries, inventory: safeOldInventory } = this._extractVoucherArrays(oldVoucher);
    const safeNewEntries = Array.isArray(newEntries) ? newEntries : [];
    const safeNewInventory = Array.isArray(newInventory) ? newInventory : [];

    // 1. Update in-memory & localstorage ledgers cache
    let ledgersCache = this._ledgersCache[companyId];
    if (!ledgersCache || !Array.isArray(ledgersCache.data) || ledgersCache.data.length === 0) {
      try {
        const raw = localStorage.getItem(`col_cache_ledgers_${companyId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.data)) ledgersCache = parsed;
        }
      } catch {}
    }
    if (ledgersCache && Array.isArray(ledgersCache.data) && ledgersCache.data.length > 0) {
      ledgersCache.data = ledgersCache.data.map((l: any) => {
        const oldMatching = safeOldEntries.filter((e: any) => e && e.ledger_id === l.id);
        const newMatching = safeNewEntries.filter((e: any) => e && e.ledger_id === l.id);

        let balanceChange = 0;
        oldMatching.forEach((oldEntry: any) => {
          balanceChange += (Number(oldEntry.credit) || 0) - (Number(oldEntry.debit) || 0);
        });
        newMatching.forEach((newEntry: any) => {
          balanceChange += (Number(newEntry.debit) || 0) - (Number(newEntry.credit) || 0);
        });

        if (balanceChange !== 0) {
          return { ...l, current_balance: (Number(l.current_balance) || 0) + balanceChange };
        }
        return l;
      });
      this._ledgersCache[companyId] = ledgersCache;
      this._genericCollectionsCache[`ledgers_${companyId}`] = ledgersCache;
      try {
        localStorage.setItem(`col_cache_ledgers_${companyId}`, JSON.stringify(ledgersCache));
      } catch (e) {}
      this._emitCacheUpdated('ledgers', companyId);
    }

    // 2. Update in-memory & localstorage items cache
    let itemsCache = this._itemsCache[companyId];
    if (!itemsCache || !Array.isArray(itemsCache.data) || itemsCache.data.length === 0) {
      try {
        const raw = localStorage.getItem(`col_cache_items_${companyId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.data)) itemsCache = parsed;
        }
      } catch {}
    }
    if (itemsCache && Array.isArray(itemsCache.data) && itemsCache.data.length > 0) {
      itemsCache.data = itemsCache.data.map((item: any) => {
        const oldMatching = safeOldInventory.filter((i: any) => i && i.item_id === item.id);
        const newMatching = safeNewInventory.filter((i: any) => i && i.item_id === item.id);
        if (oldMatching.length === 0 && newMatching.length === 0) return item;

        let runningStock = Number(item.current_stock) || 0;
        const oldTypeLower = (oldVoucher?.v_type || '').toLowerCase();
        for (const oldInvEntry of oldMatching) {
          if (oldTypeLower === 'physical stock') {
            runningStock -= Number(oldInvEntry.adjustment_qty) || 0;
          } else {
            const isOutward = getMovementType({ ...oldInvEntry, v_type: oldInvEntry.v_type || oldVoucher?.v_type }) === 'outward';
            const totalQty = (Number(oldInvEntry.qty) || 0) + (Number(oldInvEntry.free_qty) || 0);
            runningStock += isOutward ? totalQty : -totalQty;
          }
        }

        const newTypeLower = (newVoucher?.v_type || '').toLowerCase();
        for (const newInvEntry of newMatching) {
          if (newTypeLower === 'physical stock') {
            if (newInvEntry.godown_id) {
              runningStock += Number(newInvEntry.adjustment_qty) || 0;
            } else {
              runningStock = Number(newInvEntry.qty) || 0;
            }
          } else {
            const isOutward = getMovementType({ ...newInvEntry, v_type: newInvEntry.v_type || newVoucher?.v_type }) === 'outward';
            const totalQty = (Number(newInvEntry.qty) || 0) + (Number(newInvEntry.free_qty) || 0);
            runningStock += isOutward ? -totalQty : totalQty;
          }
        }

        return { ...item, current_stock: runningStock };
      });
      this._itemsCache[companyId] = itemsCache;
      try {
        localStorage.setItem(`col_cache_items_${companyId}`, JSON.stringify(itemsCache));
      } catch (e) {}
      this._emitCacheUpdated('items', companyId);
    }

    // 3. Update in voucherDetailCache & voucherHeaderCache
    const now = Date.now();
    const updatedDetail = {
      ...newVoucher,
      id,
      entries: safeNewEntries,
      inventory: safeNewInventory
    };
    this._voucherDetailCache[id] = {
      data: updatedDetail,
      timestamp: now
    };
    this._voucherHeaderCache[id] = {
      data: { ...newVoucher, id },
      timestamp: now
    };
    try {
      localStorage.setItem(`voucher_detail_${companyId}_${id}`, JSON.stringify({ data: updatedDetail, timestamp: now }));
      localStorage.removeItem(`voucher_detail_${id}`);
    } catch (e) {}

    // 4. Update in voucherWithEntriesCache
    for (const key of Object.keys(this._voucherWithEntriesCache)) {
      const parsedKey = this._parseLedgerRangeKey(key, companyId);
      if (parsedKey) {
        const { ledgerId, startDate, endDate } = parsedKey;
        const hasLedger = safeNewEntries.some((e: any) => e && e.ledger_id === ledgerId);
        const inRange = newVoucher.v_date >= startDate && newVoucher.v_date <= endDate;

        const cached = this._voucherWithEntriesCache[key];
        if (cached && Array.isArray(cached.data)) {
            let filtered = cached.data.filter((v: any) => v.id !== id);

            if (hasLedger && inRange) {
              const fullVoucher = {
                ...newVoucher,
                voucher_entries: safeNewEntries,
                inventory: safeNewInventory
              };
              filtered.push(fullVoucher);
              
              filtered.sort((a: any, b: any) => {
                const dateComp = (a.v_date || '').localeCompare(b.v_date || '');
                if (dateComp !== 0) return dateComp;
                
                const vTypeComp = (a.v_type || '').localeCompare(b.v_type || '');
                if (vTypeComp !== 0) return vTypeComp;

                const numA = parseInt(a.v_no?.replace(/\D/g, '') || '0') || 0;
                const numB = parseInt(b.v_no?.replace(/\D/g, '') || '0') || 0;
                if (numA !== numB && numA !== 0 && numB !== 0) return numA - numB;

                const vNoComp = (a.v_no || '').localeCompare(b.v_no || '', undefined, { numeric: true });
                if (vNoComp !== 0) return vNoComp;

                const serialA = a.serial_no || a.auto_serial_no || 0;
                const serialB = b.serial_no || b.auto_serial_no || 0;
                return serialA - serialB;
              });
            }

            cached.data = filtered;
        }
      }
    }

    // 5. Adjust ledgerMovementBeforeDateCache
    for (const key of Object.keys(this._ledgerMovementBeforeDateCache)) {
      const parsedKey = this._parseLedgerDateKey(key, companyId);
      if (parsedKey) {
        const { ledgerId, date } = parsedKey;

        let adjustment = 0;
        if ((oldVoucher?.v_date || '') < date) {
          safeOldEntries
            .filter((e: any) => e && e.ledger_id === ledgerId)
            .forEach((oldEntry: any) => {
              adjustment -= (Number(oldEntry.debit) || 0) - (Number(oldEntry.credit) || 0);
            });
        }
        if ((newVoucher?.v_date || '') < date) {
          safeNewEntries
            .filter((e: any) => e && e.ledger_id === ledgerId)
            .forEach((newEntry: any) => {
              adjustment += (Number(newEntry.debit) || 0) - (Number(newEntry.credit) || 0);
            });
        }

        if (adjustment !== 0) {
          this._ledgerMovementBeforeDateCache[key].data = (this._ledgerMovementBeforeDateCache[key].data || 0) + adjustment;
        }
      }
    }

    // 6. Update search and recent vouchers cached arrays
    if (this._searchVouchersCache.companyId === companyId && Array.isArray(this._searchVouchersCache.data)) {
      this._searchVouchersCache.data = this._searchVouchersCache.data.map((v: any) => v.id === id ? newVoucher : v);
      this._searchVouchersCache.timestamp = Date.now();
    }
    this._clearSearchMissQueriesForCompany(companyId);
    for (const key of Object.keys(this._recentVouchersCache)) {
      if (key.startsWith(companyId)) {
        const cached = this._recentVouchersCache[key];
        if (cached && Array.isArray(cached.data)) {
          cached.data = cached.data.map((v: any) => v.id === id ? { ...v, ...newVoucher } : v);
        }
      }
    }

    // 7. Inject / Update generic Collection Caches
    this._updateCachedCollection('vouchers', companyId, newVoucher, 'update');
    this._replaceCachedSubCollection('voucher_entries', companyId, id, safeNewEntries);
    this._replaceCachedSubCollection('inventory_entries', companyId, id, safeNewInventory);

    // 8. Delete cache entries for item stats & inventory entries so they dynamically recalculate
    const oldItemIds = safeOldInventory.map((i: any) => i?.item_id).filter(Boolean);
    const newItemIds = safeNewInventory.map((i: any) => i?.item_id).filter(Boolean);
    const allItemIds = Array.from(new Set([...oldItemIds, ...newItemIds]));
    allItemIds.forEach(itemId => {
      delete this._itemStatsCache[`${companyId}_${itemId}`];
      delete this._itemInventoryEntriesCache[`${companyId}_${itemId}`];
      try {
        localStorage.removeItem(`item_inv_entries_${companyId}_${itemId}`);
      } catch (e) {}
    });

    // 9. Invalidate derived reports, period/range queries, and dashboard aggregates
    this.invalidateReportCaches(companyId);
  },

  _patchCachesOnDelete(companyId: string, id: string, voucher: any) {
    if (!companyId) return;
    const { entries: safeEntries, inventory: safeInventory } = this._extractVoucherArrays(voucher);

    // Remove from ledgers cache
    let ledgersCache = this._ledgersCache[companyId];
    if (!ledgersCache || !Array.isArray(ledgersCache.data) || ledgersCache.data.length === 0) {
      try {
        const raw = localStorage.getItem(`col_cache_ledgers_${companyId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.data)) ledgersCache = parsed;
        }
      } catch {}
    }
    if (ledgersCache && Array.isArray(ledgersCache.data) && ledgersCache.data.length > 0) {
      ledgersCache.data = ledgersCache.data.map((l: any) => {
        const matchingEntries = safeEntries.filter((e: any) => e && e.ledger_id === l.id);
        if (matchingEntries.length > 0) {
          const balanceChange = matchingEntries.reduce(
            (sum: number, entry: any) => sum + ((Number(entry.credit) || 0) - (Number(entry.debit) || 0)),
            0
          );
          return { ...l, current_balance: (Number(l.current_balance) || 0) + balanceChange };
        }
        return l;
      });
      this._ledgersCache[companyId] = ledgersCache;
      this._genericCollectionsCache[`ledgers_${companyId}`] = ledgersCache;
      try {
        localStorage.setItem(`col_cache_ledgers_${companyId}`, JSON.stringify(ledgersCache));
      } catch (e) {}
      this._emitCacheUpdated('ledgers', companyId);
    }

    // Remove from items cache
    let itemsCache = this._itemsCache[companyId];
    if (!itemsCache || !Array.isArray(itemsCache.data) || itemsCache.data.length === 0) {
      try {
        const raw = localStorage.getItem(`col_cache_items_${companyId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.data)) itemsCache = parsed;
        }
      } catch {}
    }
    if (itemsCache && Array.isArray(itemsCache.data) && itemsCache.data.length > 0) {
      itemsCache.data = itemsCache.data.map((item: any) => {
        const matchingInv = safeInventory.filter((i: any) => i && i.item_id === item.id);
        if (matchingInv.length > 0) {
          const stockChange = matchingInv.reduce((sum: number, invEntry: any) => {
            if ((voucher?.v_type || '').toLowerCase() === 'physical stock') {
              return sum - (Number(invEntry.adjustment_qty) || 0);
            }
            const isInward = getMovementType({ ...invEntry, v_type: invEntry.v_type || voucher?.v_type }) === 'inward';
            const totalQty = (Number(invEntry.qty) || 0) + (Number(invEntry.free_qty) || 0);
            return sum + (isInward ? -totalQty : totalQty);
          }, 0);
          return { ...item, current_stock: (Number(item.current_stock) || 0) + stockChange };
        }
        return item;
      });
      this._itemsCache[companyId] = itemsCache;
      try {
        localStorage.setItem(`col_cache_items_${companyId}`, JSON.stringify(itemsCache));
      } catch (e) {}
      this._emitCacheUpdated('items', companyId);
    }

    delete this._voucherDetailCache[id];
    delete this._voucherHeaderCache[id];
    try {
      localStorage.removeItem(`voucher_detail_${companyId}_${id}`);
      localStorage.removeItem(`voucher_detail_${id}`);
    } catch (e) {}

    for (const key of Object.keys(this._voucherWithEntriesCache)) {
      if (key.startsWith(`${companyId}_`)) {
        const cached = this._voucherWithEntriesCache[key];
        if (cached && Array.isArray(cached.data)) {
          cached.data = cached.data.filter((v: any) => v.id !== id);
        }
      }
    }

    for (const key of Object.keys(this._ledgerMovementBeforeDateCache)) {
      const parsedKey = this._parseLedgerDateKey(key, companyId);
      if (parsedKey) {
        const { ledgerId, date } = parsedKey;
        if ((voucher?.v_date || '') < date) {
          const matchingEntries = safeEntries.filter((e: any) => e && e.ledger_id === ledgerId);
          if (matchingEntries.length > 0) {
            const prevMovement = this._ledgerMovementBeforeDateCache[key].data || 0;
            const movementChange = matchingEntries.reduce(
              (sum: number, entry: any) => sum + ((Number(entry.debit) || 0) - (Number(entry.credit) || 0)),
              0
            );
            this._ledgerMovementBeforeDateCache[key].data = prevMovement - movementChange;
          }
        }
      }
    }

    if (this._searchVouchersCache.companyId === companyId && Array.isArray(this._searchVouchersCache.data)) {
      this._searchVouchersCache.data = this._searchVouchersCache.data.filter((v: any) => v.id !== id);
      this._searchVouchersCache.timestamp = Date.now();
    }
    this._clearSearchMissQueriesForCompany(companyId);
    for (const key of Object.keys(this._recentVouchersCache)) {
      if (key === companyId || key.startsWith(`${companyId}_`)) {
        const cached = this._recentVouchersCache[key];
        if (cached && Array.isArray(cached.data)) {
          cached.data = cached.data.filter((v: any) => v.id !== id);
        }
      }
    }

    // 7. Remove from generic Collection Caches
    this._updateCachedCollection('vouchers', companyId, { id }, 'delete');
    this._replaceCachedSubCollection('voucher_entries', companyId, id, []);
    this._replaceCachedSubCollection('inventory_entries', companyId, id, []);

    // 8. Delete cache entries for item stats & inventory entries so they dynamically recalculate
    const itemIds = safeInventory.map((i: any) => i?.item_id).filter(Boolean);
    itemIds.forEach((itemId: string) => {
      delete this._itemStatsCache[`${companyId}_${itemId}`];
      delete this._itemInventoryEntriesCache[`${companyId}_${itemId}`];
      try {
        localStorage.removeItem(`item_inv_entries_${companyId}_${itemId}`);
      } catch (e) {}
    });

    // 9. Invalidate derived reports, period/range queries, and dashboard aggregates
    this.invalidateReportCaches(companyId);
  },

  _pendingRequests: {} as Record<string, Promise<any>>,

  // Browser Client/Session Cache for zero-flash transitions (SWR style with schemaVersion + TTL)
  _swrCache: {} as Record<string, any>,
  _SWR_SCHEMA_VERSION: 'v1',
  _SWR_DEFAULT_TTL_MS: 1800000, // 30 minutes

  getCachedData: function(key: string, companyId: string, ttlMs?: number): any {
    if (!companyId) return null;
    const cacheKey = `${key}_${companyId}`;
    const effectiveTtl = ttlMs ?? this._SWR_DEFAULT_TTL_MS;
    const now = Date.now();

    const unwrap = (raw: any): any => {
      if (!raw || typeof raw !== 'object' || !raw._swrEnvelope) return undefined;
      if (raw.schemaVersion !== this._SWR_SCHEMA_VERSION) return undefined;
      if (!raw.timestamp || (now - Number(raw.timestamp)) >= effectiveTtl) return undefined;
      return raw.data;
    };

    if (this._swrCache[cacheKey]) {
      const memVal = unwrap(this._swrCache[cacheKey]);
      if (memVal !== undefined) return memVal;
      delete this._swrCache[cacheKey];
    }
    try {
      const persisted = localStorage.getItem(`swr_${cacheKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        const lsVal = unwrap(parsed);
        if (lsVal !== undefined) {
          this._swrCache[cacheKey] = parsed;
          return lsVal;
        }
        localStorage.removeItem(`swr_${cacheKey}`);
      }
    } catch (e) {}
    return null;
  },

  setCachedData: function(key: string, companyId: string, data: any) {
    if (!companyId) return;
    const cacheKey = `${key}_${companyId}`;
    const envelope = {
      _swrEnvelope: true,
      schemaVersion: this._SWR_SCHEMA_VERSION,
      timestamp: Date.now(),
      data,
    };
    this._swrCache[cacheKey] = envelope;
    try {
      localStorage.setItem(`swr_${cacheKey}`, JSON.stringify(envelope));
    } catch (e) {}
  },

  hasCache: function(key: string, companyId: string, ttlMs?: number): boolean {
    return this.getCachedData(key, companyId, ttlMs) !== null;
  },

  getCollection: async function<T = any>(colName: string, companyId: string, limitCount: number = 5000, forceRefresh = false): Promise<T[]> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      if (typeof (this as any).initDemoDbIfNeeded === 'function') {
        (this as any).initDemoDbIfNeeded();
      }
      return (this as any)._getDemoData(colName);
    }
    if (!companyId) return [];
    const cacheKey = `${colName}_${companyId}`;

    // Check if there's a pending request for this exact collection (unless forcing)
    if (!forceRefresh && (this as any)._pendingRequests[cacheKey]) {
      return (this as any)._pendingRequests[cacheKey];
    }

    const now = Date.now();
    const collectionTTL = (this as any)._collectionTTL || 7200000;
    const emptyTTL = 300000; // 5 minutes for empty collections so newly added docs appear promptly

    let cache: any = (this as any)._getInMemoryCollectionCache(colName, companyId);
    const staleMemData: any[] | null = (cache && Array.isArray(cache.data)) ? cache.data : null;

    if (!forceRefresh && cache && (cache.timestamp || 0) > 0 && Array.isArray(cache.data)) {
      const ttl = cache.data.length === 0 ? emptyTTL : collectionTTL;
      if (now - cache.timestamp < ttl) {
        return cache.data;
      }
    }

    // Try hydrating from localStorage if memory cache is stale/empty
    let staleLsData: any[] | null = null;
    try {
      const item = localStorage.getItem(`col_cache_${cacheKey}`);
      if (item) {
        const parsed = JSON.parse(item);
        if (parsed && Array.isArray(parsed.data)) {
          const wasTruncatedBug = ['vouchers', 'voucher_entries', 'inventory_entries'].includes(colName) && parsed.data.length === 300;
          const hasCorruptedEntries = colName === 'inventory_entries' && parsed.data.some((d: any) => !d.voucher_id || !d.date);
          if (!wasTruncatedBug && !hasCorruptedEntries) {
            staleLsData = parsed.data;
            const parsedTs = Number(parsed.timestamp || 0);
            const ttl = parsed.data.length === 0 ? emptyTTL : collectionTTL;
            if (!forceRefresh && parsedTs > 0 && (now - parsedTs < ttl)) {
              (this as any)._setInMemoryCollectionCache(colName, companyId, { data: parsed.data, timestamp: parsedTs });
              return parsed.data;
            }
          }
        }
      }
    } catch (err) {
      console.warn('Error reviving collection cache:', err);
    }

    const staleFallback = staleMemData || staleLsData;
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if ((shouldUseCacheOnlyRead(colName) || isOffline) && staleFallback) {
      markCacheFallbackUsed(colName);
      return staleFallback;
    }

    const fetchPromise = (async () => {
      try {
        const effectiveLimit = Math.min(Math.max(1, limitCount || 5000), 10000);
        const q = query(
          collection(db, colName),
          where('companyId', '==', companyId),
          limit(effectiveLimit)
        );
        const res = await getDocsWithStatus(q);

        if (res.queryError) {
          if (staleFallback) {
            markCacheFallbackUsed(colName);
            return staleFallback;
          }
          return [];
        }

        const snapshot = res.snap;
        const data = snapshot.docs.map((doc: any) => ({ ...(doc.data() as any), id: doc.id } as unknown as T));

        if (res.fromCache) {
          markCacheFallbackUsed(colName);
          if (data.length === 0 && staleFallback) {
            return staleFallback;
          }
          if (data.length === 0) {
            return [];
          }
          // Hydrate memory briefly (1 min) without poisoning persistent localStorage with partial/offline cache
          const shortTs = now - collectionTTL + 60000;
          (this as any)._setInMemoryCollectionCache(colName, companyId, { data: data as any, timestamp: shortTs });
          return data;
        }

        // Track real-time reads only when served from network
        this.trackQuota(companyId, snapshot.size || 1, 0);

        const entry = { data: data as any, timestamp: now };
        (this as any)._setInMemoryCollectionCache(colName, companyId, entry);

        // Cache persistent copy in localStorage for zero-fetch reloads
        try {
          localStorage.setItem(`col_cache_${cacheKey}`, JSON.stringify(entry));
        } catch (e) {}

        return data;
      } finally {
        delete (this as any)._pendingRequests[cacheKey];
      }
    })();

    (this as any)._pendingRequests[cacheKey] = fetchPromise;
    return fetchPromise;
  },

  async preloadCompanyData(companyId: string) {
    if (!companyId || localStorage.getItem('erp_is_demo_mode') === 'true') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (isResourceExhaustedCooldownActive() || this.isQuotaExceeded(companyId)) return;

    const now = Date.now();
    if (!this._preloadedCompanies) this._preloadedCompanies = {};
    if (this._preloadedCompanies[companyId] && (now - this._preloadedCompanies[companyId] < 600000)) {
      return;
    }
    const pendingKey = `preload_${companyId}`;
    if (this._pendingRequests[pendingKey]) {
      return this._pendingRequests[pendingKey];
    }

    this._preloadedCompanies[companyId] = now;
    const preloadPromise = (async () => {
      try {
        // Keep bootstrap preload lean: only essential core masters; defer godowns/stock_groups/stock_categories/employees to on-demand loads
        const collections = [
          'ledgers',
          'items',
          'ledger_groups',
          'voucher_types',
          'units'
        ];
        await Promise.allSettled(collections.map(col => this.getCollection(col, companyId)));
      } catch (e) {
        console.warn("Background preload error:", e);
      } finally {
        delete this._pendingRequests[pendingKey];
      }
    })();

    this._pendingRequests[pendingKey] = preloadPromise;
    return preloadPromise;
  },

  async deleteDocCustom(colName: string, id: string) {
    await deleteDoc(doc(db, colName, id));
  },

  async logActivity(
    companyId: string, 
    userId: string, 
    action: string, 
    details: string, 
    entity_type?: string, 
    entity_id?: string,
    metadata?: Record<string, any>
  ) {
    try {
      const nowIso = new Date().toISOString();
      const logEntry = {
        companyId: companyId || 'default_company',
        userId: userId || 'system',
        action: action || 'Activity',
        details: details || '',
        entity_type: entity_type || 'system',
        entity_id: entity_id || '',
        ...(metadata || {}),
        createdAt: serverTimestamp(),
        timestamp: nowIso
      };

      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        const demoLogs = this._getDemoData('activity_log');
        demoLogs.unshift({
          ...logEntry,
          id: 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
          createdAt: nowIso
        });
        if (demoLogs.length > 200) demoLogs.length = 200;
        this._saveDemoData('activity_log', demoLogs);
        return;
      }

      const ref = await addDoc(collection(db, 'activity_log'), logEntry);
      
      const cId = companyId || 'default_company';
      if (this._activityLogsCache[cId]) {
        this._activityLogsCache[cId].data.unshift({
          ...logEntry,
          id: ref.id,
          createdAt: nowIso
        });
        if (this._activityLogsCache[cId].data.length > 100) {
          this._activityLogsCache[cId].data.length = 100;
        }
      }

      this.trackQuota(companyId, 0, 1, 0);
    } catch (err) {
      console.warn('Error logging activity:', err);
    }
  },

  async updateAutoSerialNo(companyId: string, vType: string, newSerial: number) {
    try {
      const typeKey = vType.trim().toLowerCase().replace(/\s+/g, '_');
      const counterRef = doc(db, 'counters', `${companyId}_voucher_${typeKey}`);
      await setDoc(counterRef, {
        lastSerial: Math.max(0, newSerial - 1),
        vType: vType,
        companyId: companyId,
        updatedAt: serverTimestamp()
      }, { merge: true });
      return newSerial;
    } catch (error) {
      console.error('Error updating auto serial:', error);
      throw error;
    }
  },

  async getNextAutoSerialNo(companyId: string, vType: string, isDeepScan = false, forceResync = false): Promise<number> {
    try {
      if (!companyId || !vType) return 1;
      
      const normalizedRequested = vType.trim();
      const lowerRequested = normalizedRequested.toLowerCase();
      const typeKey = lowerRequested.replace(/\s+/g, '_');
      const counterKey = `${companyId}_${typeKey}`;
      const now = Date.now();

      // Check in-memory & localStorage counter cache first (Zero server reads on routine entry)
      if (!forceResync) {
        if (this._serialsCounterCache[counterKey] && (now - this._serialsCounterCache[counterKey].timestamp < this._SERIALS_CACHE_TTL)) {
          return this._serialsCounterCache[counterKey].lastSerial + 1;
        }
        try {
          const stored = localStorage.getItem(`counter_${counterKey}`);
          if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && typeof parsed.lastSerial === 'number' && (now - (parsed.timestamp || 0) < this._SERIALS_CACHE_TTL)) {
              this._serialsCounterCache[counterKey] = { lastSerial: parsed.lastSerial, timestamp: parsed.timestamp };
              return parsed.lastSerial + 1;
            }
          }
        } catch (e) {}
      }

      const counterRef = doc(db, 'counters', `${companyId}_voucher_${typeKey}`);
      
      const counterSnap = await getDoc(counterRef);
      let lastSerial = (counterSnap.exists() ? counterSnap.data().lastSerial : 0) || 0;

      // Only perform a targeted scan if explicitly forced by user (forceResync) OR counter does not exist and lastSerial === 0
      if (forceResync || (!counterSnap.exists() && lastSerial === 0)) {
        let foundMax = 0;

        try {
          // Low-limit targeted query to prevent quota exhaustion
          const qTargeted = query(
            collection(db, 'vouchers'),
            where('companyId', '==', companyId),
            where('v_type', '==', normalizedRequested),
            limit(50)
          );
          
          const snap = await getDocs(qTargeted);
          
          if (!snap.empty) {
            snap.docs.forEach(d => {
              const data = d.data();
              const sField = Number(data.serial_no || data.auto_serial_no) || 0;
              if (sField > 0 && sField < 1000000 && sField > foundMax) {
                foundMax = sField;
              }
            });
          }
        } catch (err) {
          console.warn('getNextAutoSerialNo targeted scan failed:', err);
        }

        // Update the counter document with the determined serial
        if (foundMax > 0 && (foundMax > lastSerial || forceResync)) {
          lastSerial = foundMax;
          try {
            await setDoc(counterRef, {
              lastSerial: foundMax,
              vType: normalizedRequested,
              companyId: companyId,
              updatedAt: serverTimestamp()
            }, { merge: true });
          } catch (error) {
            handleFirestoreError(error, OperationType.WRITE, `counters/${companyId}_voucher_${typeKey}`);
          }
        } else if (!counterSnap.exists()) {
          try {
            await setDoc(counterRef, {
              lastSerial: foundMax,
              vType: normalizedRequested,
              companyId: companyId,
              updatedAt: serverTimestamp()
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.WRITE, `counters/${companyId}_voucher_${typeKey}`);
          }
        }
      }

      // Update in-memory & localStorage counter cache
      this._serialsCounterCache[counterKey] = { lastSerial, timestamp: now };
      try {
        localStorage.setItem(`counter_${counterKey}`, JSON.stringify({ lastSerial, timestamp: now }));
      } catch (e) {}

      return lastSerial + 1;
    } catch (error: any) {
      if (error.message && error.message.startsWith('{')) throw error;
      console.error('Error in getNextAutoSerialNo:', error);
      return 1;
    }
  },

  async getVoucherSerials(companyId: string): Promise<Record<string, number>> {
    const now = Date.now();
    const cached = this._serialsCache[companyId];
    if (cached && (now - cached.timestamp < this._SERIALS_CACHE_TTL)) {
      return cached.data;
    }

    // Try localStorage cache
    try {
      const stored = localStorage.getItem(`serials_cache_${companyId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.data && (now - (parsed.timestamp || 0) < this._SERIALS_CACHE_TTL)) {
          this._serialsCache[companyId] = { data: parsed.data, timestamp: parsed.timestamp };
          return parsed.data;
        }
      }
    } catch (e) {}

    // Every voucher document already has serial_no or auto_serial_no persisted directly on it.
    // We avoid scanning 2,000 vouchers from the server to save quota.
    return this._serialsCache[companyId]?.data || {};
  },

  async migrateVoucherSerials(companyId: string) {
    try {
      const q = query(collection(db, 'vouchers'), where('companyId', '==', companyId));
      const snap = await getDocs(q);
      const batch = writeBatch(db);
      let count = 0;

      for (const d of snap.docs) {
        const data = d.data();
        const vNo = (data.v_no || '').toString();
        
        let refNo = vNo;
        let serial = data.serial_no || data.auto_serial_no || 0;

        // If it looks like "REF / S#SER", split it
        if (vNo.includes(' / S#')) {
          const parts = vNo.split(' / S#');
          refNo = parts[0];
          if (serial === 0) {
            serial = parseInt(parts[1]) || 0;
          }
        } else if (vNo.includes('S#')) {
          const sMatch = vNo.match(/S#(\d+)/);
          if (sMatch) {
            serial = parseInt(sMatch[1]);
            refNo = vNo.replace(/S#\d+/, '').replace(/\s*\/\s*$/, '').trim();
          }
        }

        if (refNo !== data.reference_no || serial !== (data.serial_no || data.auto_serial_no) || refNo !== data.v_no) {
          batch.update(d.ref, {
            reference_no: refNo,
            serial_no: serial,
            v_no: refNo // Transition v_no to be strictly reference_no
          });
          count++;
        }
      }

      if (count > 0) {
        await batch.commit();
        this.invalidateReportCaches(companyId);
        this._emitCacheUpdated('vouchers', companyId);
      }
      return count;
    } catch (err) {
      console.error('Migration error:', err);
      throw err;
    }
  },
  async createVoucher(companyId: string, userId: string, voucher: any, entries: any[], inventoryEntries?: any[]) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoVouchers = this._getDemoData('vouchers');
      const demoEntries = this._getDemoData('voucher_entries');
      const demoInventory = this._getDemoData('inventory_entries');
      const demoLedgers = this._getDemoData('ledgers');
      const demoItems = this._getDemoData('items');

      const vType = (voucher.v_type || '').toString().trim();
      
      // Calculate next serial
      const typeVouchers = demoVouchers.filter((v: any) => (v.v_type || '').toLowerCase() === vType.toLowerCase());
      const nextSerial = typeVouchers.length + 1;
      const vId = 'demo_v_' + Date.now() + Math.random().toString(36).substring(2, 7);

      const vData = {
        ...voucher,
        id: vId,
        companyId,
        serial_no: nextSerial,
        v_no: voucher.v_no || '',
        reference_no: voucher.v_no || '',
        v_date: voucher.v_date || new Date().toISOString().split('T')[0],
        createdBy: userId,
        createdAt: new Date().toISOString()
      };
      demoVouchers.push(vData);

      // Save accounting entries
      for (const entry of entries) {
        const eId = 'demo_e_' + Date.now() + Math.random().toString(36).substring(2, 7);
        demoEntries.push({
          ...entry,
          id: eId,
          voucher_id: vId,
          companyId,
          date: vData.v_date,
          created_at: new Date().toISOString()
        });

        // Update Ledger Balance
        if (entry.ledger_id) {
          const ledgerIndex = demoLedgers.findIndex((l: any) => l.id === entry.ledger_id);
          if (ledgerIndex !== -1) {
            const balanceChange = (Number(entry.debit) || 0) - (Number(entry.credit) || 0);
            demoLedgers[ledgerIndex] = {
              ...demoLedgers[ledgerIndex],
              current_balance: (Number(demoLedgers[ledgerIndex].current_balance) || 0) + balanceChange
            };
          }
        }
      }

      // Save inventory entries
      if (inventoryEntries && inventoryEntries.length > 0) {
        const rawDemoGodownStock = this._getDemoData('godown_stock');
        const demoGodownStock = Array.isArray(rawDemoGodownStock) ? rawDemoGodownStock : [];
        let demoGodownTouched = false;
        const vTypeLower = vType.toLowerCase();
        const isPhysicalStock = vTypeLower === 'physical stock';

        for (const inv of inventoryEntries) {
          const invId = 'demo_inv_' + Date.now() + Math.random().toString(36).substring(2, 7);
          const itemIndex = inv.item_id ? demoItems.findIndex((i: any) => i.id === inv.item_id) : -1;

          if (isPhysicalStock && inv.item_id) {
            const targetQty = Number(inv.qty) || 0;
            const currentGlobal = itemIndex !== -1 ? (Number(demoItems[itemIndex].current_stock) || 0) : 0;
            let currentGodown = Number(inv.previous_godown_stock ?? inv.current_godown_stock ?? 0) || 0;
            let gsIdx = -1;
            if (inv.godown_id) {
              const gsId = `${inv.godown_id}_${inv.item_id}`;
              gsIdx = demoGodownStock.findIndex((g: any) => g.id === gsId || (g.godown_id === inv.godown_id && g.item_id === inv.item_id));
              if (gsIdx !== -1) {
                currentGodown = Number(demoGodownStock[gsIdx].current_stock) || 0;
              }
            }
            const baseStock = inv.godown_id ? currentGodown : currentGlobal;
            const adjustment = inv.adjustment_qty !== undefined && inv.adjustment_qty !== null
              ? Number(inv.adjustment_qty) || 0
              : targetQty - baseStock;
            const dir = adjustment >= 0 ? 'Inward' : 'Outward';

            demoInventory.push({
              ...inv,
              id: invId,
              voucher_id: vId,
              v_type: vType,
              companyId,
              date: vData.v_date,
              created_at: new Date().toISOString(),
              qty: targetQty,
              adjustment_qty: adjustment,
              movement_type: dir,
              m_type: dir,
              entry_type: dir,
              is_physical_snapshot: true
            });

            if (itemIndex !== -1) {
              demoItems[itemIndex] = {
                ...demoItems[itemIndex],
                current_stock: inv.godown_id ? (currentGlobal + adjustment) : targetQty
              };
            }
            if (inv.godown_id) {
              const gsId = `${inv.godown_id}_${inv.item_id}`;
              const nextGsStock = currentGodown + adjustment;
              if (gsIdx !== -1) {
                demoGodownStock[gsIdx] = { ...demoGodownStock[gsIdx], current_stock: nextGsStock };
              } else {
                demoGodownStock.push({ id: gsId, godown_id: inv.godown_id, item_id: inv.item_id, companyId, current_stock: nextGsStock });
              }
              demoGodownTouched = true;
            }
          } else {
            const isOutward = !isPhysicalStock && (
              ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower) ||
              ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((inv.entry_type || '').toLowerCase()) ||
              ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((inv.m_type || '').toLowerCase()) ||
              ['outward', 'out'].includes((inv.type || '').toLowerCase())
            );
            const totalEntryQty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
            const qtyChange = isOutward ? -totalEntryQty : totalEntryQty;
            const dir = isOutward ? 'Outward' : 'Inward';

            demoInventory.push({
              ...inv,
              id: invId,
              voucher_id: vId,
              v_type: vType,
              companyId,
              date: vData.v_date,
              created_at: new Date().toISOString(),
              movement_type: dir,
              m_type: dir,
              entry_type: inv.entry_type || dir
            });

            if (itemIndex !== -1) {
              demoItems[itemIndex] = {
                ...demoItems[itemIndex],
                current_stock: (Number(demoItems[itemIndex].current_stock) || 0) + qtyChange
              };
            }
            if (inv.godown_id && inv.item_id) {
              const gsId = `${inv.godown_id}_${inv.item_id}`;
              const gsIdx = demoGodownStock.findIndex((g: any) => g.id === gsId || (g.godown_id === inv.godown_id && g.item_id === inv.item_id));
              if (gsIdx !== -1) {
                demoGodownStock[gsIdx] = { ...demoGodownStock[gsIdx], current_stock: (Number(demoGodownStock[gsIdx].current_stock) || 0) + qtyChange };
              } else {
                demoGodownStock.push({ id: gsId, godown_id: inv.godown_id, item_id: inv.item_id, companyId, current_stock: qtyChange });
              }
              demoGodownTouched = true;
            }
          }
        }
        if (demoGodownTouched) {
          this._saveDemoData('godown_stock', demoGodownStock);
        }
      }

      this._saveDemoData('vouchers', demoVouchers);
      this._saveDemoData('voucher_entries', demoEntries);
      this._saveDemoData('inventory_entries', demoInventory);
      this._saveDemoData('ledgers', demoLedgers);
      this._saveDemoData('items', demoItems);

      this.logActivity(
        companyId,
        userId,
        'Voucher Created',
        `Created ${vData.v_type || 'Voucher'} #${vData.v_no || vData.serial_no || vId} (Amount: ${vData.total_amount || 0})`,
        'voucher',
        vId,
        {
          v_type: vData.v_type,
          voucher_no: vData.v_no || vData.serial_no,
          amount: vData.total_amount,
          party_name: vData.party_name || ''
        }
      ).catch(console.warn);

      return { id: vId, ...vData };
    }

    // Track Firestore operations used
    this.trackQuota(companyId, 5, 5);

    if (this.isQuotaExceeded(companyId)) {
      triggerQuotaEvent('vouchers');
      throw new Error(`Database quota exceeded. Write operations are disabled until your quota resets.`);
    }

    try {
      const vType = (voucher.v_type || '').toString().trim();
      const typeKey = vType.toLowerCase().replace(/\s+/g, '_');
      const counterRef = doc(db, 'counters', `${companyId}_voucher_${typeKey}`);

      const executeOfflineBatch = async () => {
        if (this.isQuotaExceeded(companyId)) {
          triggerQuotaEvent('vouchers');
          throw new Error(`Database quota exceeded. Write operations are disabled until your quota resets.`);
        }

        const counterSnap = await getDoc(counterRef);
        let nextSerial = 1;
        if (counterSnap && counterSnap.exists()) {
          nextSerial = (counterSnap.data().lastSerial || 0) + 1;
        }

        const vRef = doc(collection(db, 'vouchers'));
        const reference_no = voucher.v_no || '';
        const vDateYMD = formatToYMD(voucher.v_date);

        const vData = cleanData({
          ...voucher,
          id: vRef.id,
          companyId,
          reference_no: reference_no,
          serial_no: nextSerial,
          v_no: reference_no,
          v_date: vDateYMD,
          createdBy: userId,
          createdAt: serverTimestamp()
        });

        const batch = writeBatch(db);
        batch.set(vRef, vData);

        const safeEntriesList = Array.isArray(entries) ? entries : [];
        const offlineLedgerDeltas: Record<string, number> = {};
        for (const entry of safeEntriesList) {
          const eRef = doc(collection(db, 'voucher_entries'));
          batch.set(eRef, cleanData({
            ...entry,
            voucher_id: vRef.id,
            companyId,
            date: vDateYMD,
            created_at: serverTimestamp()
          }));

          if (entry?.ledger_id) {
            const balanceChange = (Number(entry.debit) || 0) - (Number(entry.credit) || 0);
            offlineLedgerDeltas[entry.ledger_id] = (offlineLedgerDeltas[entry.ledger_id] || 0) + balanceChange;
          }
        }
        Object.entries(offlineLedgerDeltas).forEach(([lId, delta]) => {
          if (delta !== 0) {
            batch.update(doc(db, 'ledgers', lId), { current_balance: increment(delta) });
          }
        });

        const offlineComputedInventory: any[] = [];
        if (inventoryEntries && inventoryEntries.length > 0) {
          let cachedItemsList: any[] | null = this._itemsCache[companyId]?.data || null;
          if (!cachedItemsList) {
            try {
              const rawItems = localStorage.getItem(`col_cache_items_${companyId}`);
              if (rawItems) {
                const parsed = JSON.parse(rawItems);
                if (Array.isArray(parsed?.data)) cachedItemsList = parsed.data;
              }
            } catch {}
          }

          const runningGlobalStock: Record<string, number> = {};
          const runningGodownStock: Record<string, number> = {};
          const itemAbsTarget: Record<string, number> = {};
          const itemDeltaAccum: Record<string, number> = {};
          const godownAbsTarget: Record<string, { godown_id: string; item_id: string; value: number }> = {};
          const godownDeltaAccum: Record<string, { godown_id: string; item_id: string; delta: number }> = {};

          const vTypeLower = vType.toLowerCase();
          const isPhysicalStock = vTypeLower === 'physical stock';

          for (const inv of inventoryEntries) {
            const invRef = doc(collection(db, 'inventory_entries'));
            const isOutward = !isPhysicalStock && (
              ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower) ||
              ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((inv.entry_type || '').toLowerCase()) ||
              ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((inv.m_type || '').toLowerCase()) ||
              ['outward', 'out'].includes((inv.type || '').toLowerCase())
            );

            const totalEntryQty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
            let qtyChange = isOutward ? -totalEntryQty : totalEntryQty;
            let finalInvData: any = {
              ...inv,
              voucher_id: vRef.id,
              v_type: vType,
              companyId,
              date: vDateYMD,
              created_at: serverTimestamp(),
              movement_type: isOutward ? 'Outward' : 'Inward',
              m_type: isOutward ? 'Outward' : 'Inward',
              entry_type: inv.entry_type || (isOutward ? 'Outward' : 'Inward')
            };

            if (isPhysicalStock && inv.item_id) {
              if (runningGlobalStock[inv.item_id] === undefined) {
                const cachedItem = this._singleItemCache[inv.item_id]?.data ||
                  (Array.isArray(cachedItemsList) ? cachedItemsList.find((it: any) => it.id === inv.item_id) : undefined);
                runningGlobalStock[inv.item_id] = Number(cachedItem?.current_stock) || 0;
              }
              const gsKey = inv.godown_id ? `${inv.godown_id}_${inv.item_id}` : '';
              if (inv.godown_id && runningGodownStock[gsKey] === undefined) {
                runningGodownStock[gsKey] = Number(inv.previous_godown_stock ?? inv.current_godown_stock ?? 0) || 0;
              }

              const baseStock = inv.godown_id ? runningGodownStock[gsKey] : runningGlobalStock[inv.item_id];
              const targetQty = Number(inv.qty) || 0;
              const adjustment = inv.adjustment_qty !== undefined && inv.adjustment_qty !== null
                ? Number(inv.adjustment_qty) || 0
                : targetQty - baseStock;
              qtyChange = adjustment;
              const dir = adjustment >= 0 ? 'Inward' : 'Outward';

              finalInvData = {
                ...finalInvData,
                qty: targetQty,
                adjustment_qty: adjustment,
                movement_type: dir,
                m_type: dir,
                entry_type: dir,
                is_physical_snapshot: true
              };

              if (inv.godown_id) {
                const nextGs = baseStock + adjustment;
                runningGodownStock[gsKey] = nextGs;
                runningGlobalStock[inv.item_id] += adjustment;
                godownAbsTarget[gsKey] = { godown_id: inv.godown_id, item_id: inv.item_id, value: nextGs };
                delete godownDeltaAccum[gsKey];
                if (itemAbsTarget[inv.item_id] !== undefined) {
                  itemAbsTarget[inv.item_id] += adjustment;
                } else {
                  itemDeltaAccum[inv.item_id] = (itemDeltaAccum[inv.item_id] || 0) + adjustment;
                }
              } else {
                const nextGlobal = baseStock + adjustment;
                runningGlobalStock[inv.item_id] = nextGlobal;
                itemAbsTarget[inv.item_id] = nextGlobal;
                delete itemDeltaAccum[inv.item_id];
              }
            } else if (inv.item_id) {
              if (itemAbsTarget[inv.item_id] !== undefined) {
                itemAbsTarget[inv.item_id] += qtyChange;
              } else {
                itemDeltaAccum[inv.item_id] = (itemDeltaAccum[inv.item_id] || 0) + qtyChange;
              }
              if (runningGlobalStock[inv.item_id] !== undefined) {
                runningGlobalStock[inv.item_id] += qtyChange;
              }
              if (inv.godown_id) {
                const gsKey = `${inv.godown_id}_${inv.item_id}`;
                if (godownAbsTarget[gsKey] !== undefined) {
                  godownAbsTarget[gsKey].value += qtyChange;
                } else {
                  if (!godownDeltaAccum[gsKey]) {
                    godownDeltaAccum[gsKey] = { godown_id: inv.godown_id, item_id: inv.item_id, delta: 0 };
                  }
                  godownDeltaAccum[gsKey].delta += qtyChange;
                }
                if (runningGodownStock[gsKey] !== undefined) {
                  runningGodownStock[gsKey] += qtyChange;
                }
              }
            }

            batch.set(invRef, cleanData(finalInvData));
            offlineComputedInventory.push({ ...finalInvData, id: invRef.id, created_at: new Date() });
          }

          const allAffectedItemIds = Array.from(new Set([...Object.keys(itemAbsTarget), ...Object.keys(itemDeltaAccum)]));
          allAffectedItemIds.forEach(itemId => {
            const iRef = doc(db, 'items', itemId);
            if (itemAbsTarget[itemId] !== undefined) {
              batch.update(iRef, { current_stock: itemAbsTarget[itemId] });
            } else if ((itemDeltaAccum[itemId] || 0) !== 0) {
              batch.update(iRef, { current_stock: increment(itemDeltaAccum[itemId]) });
            }
          });

          Object.entries(godownAbsTarget).forEach(([gsKey, info]) => {
            batch.set(doc(db, 'godown_stock', gsKey), {
              godown_id: info.godown_id,
              item_id: info.item_id,
              companyId,
              current_stock: info.value,
              updatedAt: serverTimestamp()
            }, { merge: true });
          });
          Object.entries(godownDeltaAccum).forEach(([gsKey, info]) => {
            if (info.delta !== 0) {
              batch.set(doc(db, 'godown_stock', gsKey), {
                godown_id: info.godown_id,
                item_id: info.item_id,
                companyId,
                current_stock: increment(info.delta),
                updatedAt: serverTimestamp()
              }, { merge: true });
            }
          });
        }

        batch.set(counterRef, {
          lastSerial: nextSerial,
          vType,
          companyId,
          updatedAt: serverTimestamp()
        }, { merge: true });

        await batch.commit();
        const safeInvList = Array.isArray(inventoryEntries) ? inventoryEntries : [];
        return {
          success: true,
          id: vRef.id,
          serial_no: nextSerial,
          v_date: vDateYMD,
          inventoryEntries: offlineComputedInventory,
          itemIds: Array.from(new Set(safeInvList.map(i => i?.item_id).filter(Boolean)))
        };
      };

      let res: any = null;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        res = await executeOfflineBatch();
      } else {
        try {
          res = await runTransaction(db, async (transaction) => {
            // Log transaction start attempt
            console.log(`Starting transaction for ${vType} in company ${companyId}`);
            
            // 1. All mandatory reads first
            const reads: Promise<DocumentSnapshot>[] = [transaction.get(counterRef)];
            
            // Track references needed for Physical Stock reads
            const itemRefsMap: Record<string, DocumentReference> = {};
            const godownStockRefsMap: Record<string, DocumentReference> = {};

            if (vType.toLowerCase() === 'physical stock' && Array.isArray(inventoryEntries) && inventoryEntries.length > 0) {
              for (const inv of inventoryEntries) {
                if (inv?.item_id) {
                  if (!itemRefsMap[inv.item_id]) {
                    const iRef = doc(db, 'items', inv.item_id);
                    itemRefsMap[inv.item_id] = iRef;
                    reads.push(transaction.get(iRef));
                  }
                  if (inv.godown_id) {
                    const gsKey = `${inv.godown_id}_${inv.item_id}`;
                    if (!godownStockRefsMap[gsKey]) {
                      const gsRef = doc(db, 'godown_stock', gsKey);
                      godownStockRefsMap[gsKey] = gsRef;
                      reads.push(transaction.get(gsRef));
                    }
                  }
                }
              }
            }

            const allSnaps = await Promise.all(reads);
            const counterSnap = allSnaps[0];
            
            // Cache item and godown snapshots by path
            const snapsCache: Record<string, DocumentSnapshot> = {};
            allSnaps.slice(1).forEach(snap => {
              snapsCache[snap.ref.path] = snap;
            });

            let nextSerial = 1;
            if (counterSnap && counterSnap.exists()) {
              nextSerial = (counterSnap.data().lastSerial || 0) + 1;
            }

            // 2. Start writes after all reads are done
            const vRef = doc(collection(db, 'vouchers'));
            const reference_no = voucher.v_no || ''; 
            
            const vData = cleanData({
              ...voucher,
              id: vRef.id,
              companyId,
              reference_no: reference_no,
              serial_no: nextSerial,
              v_no: reference_no, 
              v_date: formatToYMD(voucher.v_date), // Ensure YYYY-MM-DD
              createdBy: userId,
              createdAt: serverTimestamp()
            });
            transaction.set(vRef, vData);

            // 3. Create Accounting Entries (coalesced per ledger)
            const vDateYMD = formatToYMD(voucher.v_date);
            const safeEntriesList = Array.isArray(entries) ? entries : [];
            const safeInvList = Array.isArray(inventoryEntries) ? inventoryEntries : [];
            const txLedgerDeltas: Record<string, number> = {};
            for (const entry of safeEntriesList) {
              const eRef = doc(collection(db, 'voucher_entries'));
              transaction.set(eRef, cleanData({
                ...entry,
                voucher_id: vRef.id,
                companyId,
                date: vDateYMD,
                created_at: serverTimestamp()
              }));

              if (entry?.ledger_id) {
                const balanceChange = (Number(entry.debit) || 0) - (Number(entry.credit) || 0);
                txLedgerDeltas[entry.ledger_id] = (txLedgerDeltas[entry.ledger_id] || 0) + balanceChange;
              }
            }
            Object.entries(txLedgerDeltas).forEach(([lId, delta]) => {
              if (delta !== 0) {
                transaction.update(doc(db, 'ledgers', lId), { current_balance: increment(delta) });
              }
            });

            // 4. Create Inventory Entries (running stock tracking + coalesced stock updates)
            const txComputedInventory: any[] = [];
            if (safeInvList.length > 0) {
              const runningGlobalStock: Record<string, number> = {};
              const runningGodownStock: Record<string, number> = {};
              const itemAbsTarget: Record<string, number> = {};
              const itemDeltaAccum: Record<string, number> = {};
              const godownAbsTarget: Record<string, { godown_id: string; item_id: string; value: number }> = {};
              const godownDeltaAccum: Record<string, { godown_id: string; item_id: string; delta: number }> = {};

              const vTypeLower = vType.toLowerCase();
              const isPhysicalStock = vTypeLower === 'physical stock';

              for (const inv of safeInvList) {
                const invRef = doc(collection(db, 'inventory_entries'));
                const isOutward = !isPhysicalStock && (
                  ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower) ||
                  ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((inv.entry_type || '').toLowerCase()) ||
                  ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((inv.m_type || '').toLowerCase()) ||
                  ['outward', 'out'].includes((inv.type || '').toLowerCase())
                );
                
                const totalEntryQty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
                let qtyChange = isOutward ? -totalEntryQty : totalEntryQty;
                let finalInvData: any = {
                  ...inv,
                  voucher_id: vRef.id,
                  v_type: vType,
                  companyId,
                  date: vDateYMD,
                  created_at: serverTimestamp(),
                  movement_type: isOutward ? 'Outward' : 'Inward',
                  m_type: isOutward ? 'Outward' : 'Inward',
                  entry_type: inv.entry_type || (isOutward ? 'Outward' : 'Inward')
                };

                if (isPhysicalStock && inv.item_id) {
                  if (runningGlobalStock[inv.item_id] === undefined) {
                    const iRef = itemRefsMap[inv.item_id];
                    const itemSnap = iRef ? snapsCache[iRef.path] : null;
                    runningGlobalStock[inv.item_id] = (itemSnap && itemSnap.exists() ? Number(itemSnap.data().current_stock) : 0) || 0;
                  }

                  const gsKey = inv.godown_id ? `${inv.godown_id}_${inv.item_id}` : '';
                  if (inv.godown_id && runningGodownStock[gsKey] === undefined) {
                    const gsRef = godownStockRefsMap[gsKey];
                    const gsSnap = gsRef ? snapsCache[gsRef.path] : null;
                    runningGodownStock[gsKey] = (gsSnap && gsSnap.exists() ? Number(gsSnap.data().current_stock) : 0) || 0;
                  }

                  const baseStock = inv.godown_id ? runningGodownStock[gsKey] : runningGlobalStock[inv.item_id];
                  const targetQty = Number(inv.qty) || 0;
                  const adjustment = targetQty - baseStock;
                  qtyChange = adjustment;
                  const dir = adjustment >= 0 ? 'Inward' : 'Outward';

                  finalInvData = {
                    ...finalInvData,
                    qty: targetQty,
                    adjustment_qty: adjustment,
                    movement_type: dir,
                    m_type: dir,
                    entry_type: dir,
                    is_physical_snapshot: true
                  };

                  if (inv.godown_id) {
                    runningGodownStock[gsKey] = targetQty;
                    runningGlobalStock[inv.item_id] += adjustment;
                    godownAbsTarget[gsKey] = { godown_id: inv.godown_id, item_id: inv.item_id, value: targetQty };
                    delete godownDeltaAccum[gsKey];
                    if (itemAbsTarget[inv.item_id] !== undefined) {
                      itemAbsTarget[inv.item_id] += adjustment;
                    } else {
                      itemDeltaAccum[inv.item_id] = (itemDeltaAccum[inv.item_id] || 0) + adjustment;
                    }
                  } else {
                    runningGlobalStock[inv.item_id] = targetQty;
                    itemAbsTarget[inv.item_id] = targetQty;
                    delete itemDeltaAccum[inv.item_id];
                  }
                } else if (inv.item_id) {
                  if (itemAbsTarget[inv.item_id] !== undefined) {
                    itemAbsTarget[inv.item_id] += qtyChange;
                  } else {
                    itemDeltaAccum[inv.item_id] = (itemDeltaAccum[inv.item_id] || 0) + qtyChange;
                  }
                  if (runningGlobalStock[inv.item_id] !== undefined) {
                    runningGlobalStock[inv.item_id] += qtyChange;
                  }
                  if (inv.godown_id) {
                    const gsKey = `${inv.godown_id}_${inv.item_id}`;
                    if (godownAbsTarget[gsKey] !== undefined) {
                      godownAbsTarget[gsKey].value += qtyChange;
                    } else {
                      if (!godownDeltaAccum[gsKey]) {
                        godownDeltaAccum[gsKey] = { godown_id: inv.godown_id, item_id: inv.item_id, delta: 0 };
                      }
                      godownDeltaAccum[gsKey].delta += qtyChange;
                    }
                    if (runningGodownStock[gsKey] !== undefined) {
                      runningGodownStock[gsKey] += qtyChange;
                    }
                  }
                }

                transaction.set(invRef, cleanData(finalInvData));
                txComputedInventory.push({ ...finalInvData, id: invRef.id, created_at: new Date() });
              }

              const allAffectedItemIds = Array.from(new Set([...Object.keys(itemAbsTarget), ...Object.keys(itemDeltaAccum)]));
              allAffectedItemIds.forEach(itemId => {
                const iRef = doc(db, 'items', itemId);
                if (itemAbsTarget[itemId] !== undefined) {
                  transaction.update(iRef, { current_stock: itemAbsTarget[itemId] });
                } else if ((itemDeltaAccum[itemId] || 0) !== 0) {
                  transaction.update(iRef, { current_stock: increment(itemDeltaAccum[itemId]) });
                }
              });

              Object.entries(godownAbsTarget).forEach(([gsKey, info]) => {
                transaction.set(doc(db, 'godown_stock', gsKey), {
                  godown_id: info.godown_id,
                  item_id: info.item_id,
                  companyId,
                  current_stock: info.value,
                  updatedAt: serverTimestamp()
                }, { merge: true });
              });
              Object.entries(godownDeltaAccum).forEach(([gsKey, info]) => {
                if (info.delta !== 0) {
                  transaction.set(doc(db, 'godown_stock', gsKey), {
                    godown_id: info.godown_id,
                    item_id: info.item_id,
                    companyId,
                    current_stock: increment(info.delta),
                    updatedAt: serverTimestamp()
                  }, { merge: true });
                }
              });
            }

            // 5. Commit counter increment
            await transaction.set(counterRef, {
              lastSerial: nextSerial,
              vType,
              companyId,
              updatedAt: serverTimestamp()
            }, { merge: true });

            return {
              success: true,
              id: vRef.id,
              serial_no: nextSerial,
              v_date: vDateYMD,
              inventoryEntries: txComputedInventory,
              itemIds: Array.from(new Set(safeInvList.map(i => i?.item_id).filter(Boolean)))
            };
          });
        } catch (txErr: any) {
          console.warn("Transaction failed or offline:", txErr?.message || txErr);
          if (this.isQuotaError(txErr) || this.isQuotaExceeded(companyId) || localStorage.getItem('company_quota_exceeded') === 'true') {
            triggerQuotaEvent('vouchers');
            throw new Error(`Database quota exceeded. Write operations are disabled until your quota resets.`);
          }
          res = await executeOfflineBatch();
        }
      }

      if (!res || !res.success) {
        throw new Error('Voucher creation failed: Unable to commit changes.');
      }

      let createdVoucherResult: any = null;
      if (res && res.success) {
        // Construct full voucher
        const createdVoucher = {
          ...voucher,
          id: res.id,
          serial_no: res.serial_no,
          v_date: res.v_date,
          reference_no: voucher.v_no || '',
          v_no: voucher.v_no || '',
          companyId
        };
        createdVoucherResult = { ...createdVoucher, success: true };
        const safeEntriesList = Array.isArray(entries) ? entries : [];
        const safeInvList = Array.isArray(inventoryEntries) ? inventoryEntries : [];
        const mappedEntries = safeEntriesList.map((e, idx) => ({ ...e, id: e.id || ('entry_' + res.id + '_' + idx), voucher_id: res.id, date: res.v_date, companyId }));
        const vTypeLower = (voucher.v_type || '').toLowerCase();
        const isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'debit note'].includes(vTypeLower);
        const mappedInventory = Array.isArray(res.inventoryEntries) && res.inventoryEntries.length > 0
          ? res.inventoryEntries
          : safeInvList.map((i, idx) => {
              const entryOutward = isOutward ||
                (i.entry_type || '').toLowerCase() === 'consumption' ||
                (i.movement_type || '').toLowerCase() === 'outward' ||
                (i.m_type || '').toLowerCase() === 'outward';
              const dir = entryOutward ? 'Outward' : 'Inward';
              return {
                ...i,
                id: i.id || ('inv_' + res.id + '_' + idx),
                voucher_id: res.id,
                companyId,
                v_type: voucher.v_type,
                date: res.v_date,
                created_at: new Date(),
                movement_type: dir,
                m_type: dir,
                entry_type: i.entry_type || dir
              };
            });
        
        this._patchCachesOnCreate(companyId, createdVoucher, mappedEntries, mappedInventory);

        // Update local serials counter cache and collection count immediately
        const typeKey = (voucher.v_type || '').toString().trim().toLowerCase().replace(/\s+/g, '_');
        const counterKey = `${companyId}_${typeKey}`;
        this._serialsCounterCache[counterKey] = { lastSerial: res.serial_no, timestamp: Date.now() };
        try {
          localStorage.setItem(`counter_${counterKey}`, JSON.stringify({ lastSerial: res.serial_no, timestamp: Date.now() }));
        } catch (e) {}

        this._adjustCollectionCountCache('vouchers', companyId, 1);

        this.logActivity(
          companyId,
          userId,
          'Voucher Created',
          `Created ${createdVoucher.v_type || 'Voucher'} #${createdVoucher.reference_no || createdVoucher.serial_no || res.id} (Amount: ${createdVoucher.total_amount || 0})`,
          'voucher',
          res.id,
          {
            v_type: createdVoucher.v_type,
            voucher_no: createdVoucher.reference_no || createdVoucher.serial_no,
            amount: createdVoucher.total_amount,
            party_name: createdVoucher.party_name || ''
          }
        ).catch(console.warn);
      }
      return createdVoucherResult || { id: res.id, serial_no: res.serial_no, v_date: res.v_date, companyId, success: true };
    } catch (err: any) {
      // If it's already a JSON error, just throw it
      if (err.message && err.message.startsWith('{')) {
        throw err;
      }
      handleFirestoreError(err, OperationType.WRITE, 'vouchers_transaction');
    }
  },

  async updateUserSettings(uid: string, settings: any) {
    if (!uid || !settings || typeof settings !== 'object') return;
    const userRef = doc(db, 'users', uid);
    const patch: Record<string, any> = {
      'settings.updatedAt': new Date().toISOString(),
    };
    Object.keys(settings).forEach((k) => {
      if (settings[k] !== undefined) {
        patch[`settings.${k}`] = settings[k];
      }
    });
    await updateDoc(userRef, patch);
    this._emitCacheUpdated('user_settings');
  },

  async getVouchersByType(companyId: string, type: string, from: string, to: string, forceRefresh = false) {
    const cacheKey = `${companyId}_${type}_${from}_${to}`;
    const now = Date.now();
    const TYPE_CACHE_TTL = 1800000; // 30 minutes
    if (!forceRefresh && this._vouchersByTypeCache[cacheKey] && (now - this._vouchersByTypeCache[cacheKey].timestamp < TYPE_CACHE_TTL)) {
      return this._vouchersByTypeCache[cacheKey].data;
    }
    if (!forceRefresh) {
      try {
        const persisted = localStorage.getItem(`vouchers_type_${cacheKey}`);
        if (persisted) {
          const parsed = JSON.parse(persisted);
          if (parsed && Array.isArray(parsed.data) && (now - (parsed.timestamp || 0) < TYPE_CACHE_TTL)) {
            this._vouchersByTypeCache[cacheKey] = parsed;
            return parsed.data;
          }
        }
      } catch (e) {}
    }
    try {
      let vouchers: any[] = [];
      let allEntries: any[] = [];
      let hasSubqueryError = false;

      try {
        // Targeted query by company and date range to dramatically reduce read quota
        const vRes = await getDocsWithStatus(query(
          collection(db, 'vouchers'),
          where('companyId', '==', companyId),
          where('v_date', '>=', from),
          where('v_date', '<=', to)
        ));
        if (vRes.queryError) hasSubqueryError = true;
        const vSnap = vRes.snap;

        if (!vRes.queryError && !vRes.fromCache) {
          this.trackQuota(companyId, vSnap.size || 1, 0);
        }
        vouchers = vSnap.docs
          .map((d: any) => ({ ...(d.data() as any), id: d.id }))
          .filter((v: any) => !type || (v.v_type || '').toLowerCase() === type.toLowerCase());

        if (vouchers.length > 0 && !isResourceExhaustedCooldownActive()) {
          const voucherIds = vouchers.map(v => v.id);
          for (let i = 0; i < voucherIds.length; i += 30) {
            const chunk = voucherIds.slice(i, i + 30);
            const eRes = await getDocsWithStatus(query(
              collection(db, 'voucher_entries'),
              where('companyId', '==', companyId),
              where('voucher_id', 'in', chunk)
            ));
            if (eRes.queryError) hasSubqueryError = true;
            const eSnap = eRes.snap;
            if (!eRes.queryError && !eRes.fromCache) {
              this.trackQuota(companyId, eSnap.size || 1, 0);
            }
            allEntries.push(...eSnap.docs.map((d: any) => ({ ...d.data(), id: d.id })));
          }
        }
      } catch (targetedErr) {
        hasSubqueryError = true;
        console.warn('Targeted query for vouchers by type failed, using cached fallback:', targetedErr);
        if (!isQuotaErrorLike(targetedErr) && !isResourceExhaustedCooldownActive()) {
          try {
            const fallbackSnap = await getDocs(query(
              collection(db, 'vouchers'),
              where('companyId', '==', companyId),
              limit(100)
            ));
            vouchers = fallbackSnap.docs
              .map(d => ({ ...(d.data() as any), id: d.id }))
              .filter(v => v.v_date >= from && v.v_date <= to && (!type || (v.v_type || '').toLowerCase() === type.toLowerCase()));
          } catch {
            vouchers = [];
          }
        }
      }

      const getStaleVouchersType = () => {
        if (this._vouchersByTypeCache[cacheKey]?.data) {
          return this._vouchersByTypeCache[cacheKey].data;
        }
        try {
          const stale = localStorage.getItem(`vouchers_type_${cacheKey}`);
          if (stale) {
            const parsed = JSON.parse(stale);
            if (parsed && Array.isArray(parsed.data)) {
              return parsed.data;
            }
          }
        } catch {}
        return null;
      };

      const staleTypeFallback = (hasSubqueryError || isResourceExhaustedCooldownActive()) ? getStaleVouchersType() : null;
      const staleByIdMap = new Map<string, any>(
        Array.isArray(staleTypeFallback) ? staleTypeFallback.map((sv: any) => [sv.id, sv]) : []
      );
      const cachedCollectionEntries = (hasSubqueryError || isResourceExhaustedCooldownActive())
        ? this.getCachedCollectionSnapshot('voucher_entries', companyId)
        : null;

      const result = vouchers.map((v: any) => {
        let matchedEntries = allEntries.filter((e: any) => e.voucher_id === v.id);
        let recoveredFromCache = false;
        if (matchedEntries.length === 0 && (hasSubqueryError || isResourceExhaustedCooldownActive())) {
          const embedded = this._extractVoucherArrays(v).entries;
          if (embedded.length > 0) {
            matchedEntries = embedded;
          } else if (this._voucherDetailCache[v.id]?.data?.entries?.length > 0) {
            matchedEntries = this._voucherDetailCache[v.id].data.entries;
            recoveredFromCache = true;
          } else if (Array.isArray(cachedCollectionEntries)) {
            const fromCol = cachedCollectionEntries.filter((e: any) => e.voucher_id === v.id);
            if (fromCol.length > 0) {
              matchedEntries = fromCol;
              recoveredFromCache = true;
            }
          }
          if (matchedEntries.length === 0 && staleByIdMap.get(v.id)?.entries?.length > 0) {
            matchedEntries = staleByIdMap.get(v.id).entries;
            recoveredFromCache = true;
          }
        }
        return {
          ...v,
          serial_no: v.serial_no || v.auto_serial_no || 0,
          entries: matchedEntries,
          ...(hasSubqueryError && matchedEntries.length === 0 && !recoveredFromCache
            ? { _entriesLoadFailed: true, _partialData: true }
            : {})
        };
      }).sort((a: any, b: any) => {
        const dateComp = (a.v_date || '').localeCompare(b.v_date || '');
        if (dateComp !== 0) return dateComp;
        
        const numA = parseInt(a.v_no?.replace(/\D/g, '') || '0') || 0;
        const numB = parseInt(b.v_no?.replace(/\D/g, '') || '0') || 0;
        if (numA !== numB && numA !== 0 && numB !== 0) return numA - numB;

        const vNoComp = (a.v_no || '').localeCompare(b.v_no || '');
        if (vNoComp !== 0) return vNoComp;

        const serialA = a.serial_no || a.auto_serial_no || 0;
        const serialB = b.serial_no || b.auto_serial_no || 0;
        if (serialA !== serialB) return serialA - serialB;

        const timeA = a.createdAt?.seconds || 0;
        const timeB = b.createdAt?.seconds || 0;
        if (timeA !== timeB) return timeA - timeB;

        return a.id.localeCompare(b.id);
      });

      if (hasSubqueryError && staleTypeFallback && (result.length === 0 || result.some((r: any) => r._entriesLoadFailed))) {
        markCacheFallbackUsed('vouchers_type');
        return staleTypeFallback;
      }

      if (!hasSubqueryError && !isResourceExhaustedCooldownActive()) {
        this._vouchersByTypeCache[cacheKey] = { data: result, timestamp: now };
        try {
          localStorage.setItem(`vouchers_type_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
        } catch (e) {}
      }
      return result;
    } catch (error) {
      console.error('Error in getVouchersByType:', error);
      if (this._vouchersByTypeCache[cacheKey]?.data) {
        markCacheFallbackUsed('vouchers_type');
        return this._vouchersByTypeCache[cacheKey].data;
      }
      try {
        const stale = localStorage.getItem(`vouchers_type_${cacheKey}`);
        if (stale) {
          const parsed = JSON.parse(stale);
          if (parsed && Array.isArray(parsed.data)) {
            markCacheFallbackUsed('vouchers_type');
            return parsed.data;
          }
        }
      } catch {}
      return [];
    }
  },


  async getVouchersByGroup(companyId: string, groupId: string, from: string, to: string, forceRefresh = false) {
    const cacheKey = `${companyId}_${groupId}_${from}_${to}`;
    const now = Date.now();
    const GROUP_CACHE_TTL = 1800000; // 30 minutes
    const GROUP_SCHEMA_VERSION = 'v1';

    if (!forceRefresh && this._vouchersByGroupCache[cacheKey]) {
      const mem = this._vouchersByGroupCache[cacheKey];
      if (mem && (now - (mem.timestamp || 0) < GROUP_CACHE_TTL) && (mem as any).schemaVersion === GROUP_SCHEMA_VERSION) {
        return mem.data;
      }
    }
    if (!forceRefresh) {
      try {
        const persisted = localStorage.getItem(`vouchers_group_${cacheKey}`);
        if (persisted) {
          const parsed = JSON.parse(persisted);
          if (parsed && Array.isArray(parsed.data) && parsed.schemaVersion === GROUP_SCHEMA_VERSION && (now - (parsed.timestamp || 0) < GROUP_CACHE_TTL)) {
            this._vouchersByGroupCache[cacheKey] = parsed;
            return parsed.data;
          }
        }
      } catch (e) {}
    }
    try {
      const [allGroups, ledgers] = await Promise.all([
        this.getCollection('ledger_groups', companyId, 5000, forceRefresh),
        this.getCollection('ledgers', companyId, 5000, forceRefresh)
      ]);
      
      const getChildGroupIds = (parentId: string): string[] => {
        let ids = [parentId];
        const children = allGroups.filter((g: any) => g.parent_id === parentId);
        children.forEach((child: any) => {
          ids = [...ids, ...getChildGroupIds(child.id)];
        });
        return ids;
      };

      const groupIds = getChildGroupIds(groupId);
      const groupLedgerIds = ledgers.filter((l: any) => groupIds.includes(l.group_id)).map((l: any) => l.id);
      
      if (groupLedgerIds.length === 0) return [];

      let vouchers: any[] = [];
      let allEntries: any[] = [];
      let hasSubqueryError = false;

      try {
        // Targeted query on vouchers by date range first
        const vRes = await getDocsWithStatus(query(
          collection(db, 'vouchers'),
          where('companyId', '==', companyId),
          where('v_date', '>=', from),
          where('v_date', '<=', to)
        ));
        if (vRes.queryError) hasSubqueryError = true;
        const vSnap = vRes.snap;
        if (!vRes.queryError && !vRes.fromCache) {
          this.trackQuota(companyId, vSnap.size || 1, 0);
        }
        vouchers = vSnap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id }));

        if (vouchers.length > 0 && !isResourceExhaustedCooldownActive()) {
          const voucherIds = vouchers.map(v => v.id);
          for (let i = 0; i < voucherIds.length; i += 30) {
            const chunk = voucherIds.slice(i, i + 30);
            const eRes = await getDocsWithStatus(query(
              collection(db, 'voucher_entries'),
              where('companyId', '==', companyId),
              where('voucher_id', 'in', chunk)
            ));
            if (eRes.queryError) hasSubqueryError = true;
            const eSnap = eRes.snap;
            if (!eRes.queryError && !eRes.fromCache) {
              this.trackQuota(companyId, eSnap.size || 1, 0);
            }
            allEntries.push(...eSnap.docs.map((d: any) => ({ ...d.data(), id: d.id })));
          }
        }
      } catch (targetedErr) {
        hasSubqueryError = true;
        console.warn('Targeted query for group vouchers failed, using cached fallback:', targetedErr);
        if (!isQuotaErrorLike(targetedErr) && !isResourceExhaustedCooldownActive()) {
          try {
            const fallbackSnap = await getDocs(query(
              collection(db, 'vouchers'),
              where('companyId', '==', companyId),
              limit(100)
            ));
            vouchers = fallbackSnap.docs
              .map(d => ({ ...(d.data() as any), id: d.id }))
              .filter(v => v.v_date >= from && v.v_date <= to);
          } catch {
            vouchers = [];
          }
        }
      }

      const cachedGroupEntries = (hasSubqueryError || isResourceExhaustedCooldownActive())
        ? this.getCachedCollectionSnapshot('voucher_entries', companyId)
        : null;

      const result = vouchers.map((v: any) => {
        let voucherEntries = allEntries.filter((e: any) => e.voucher_id === v.id);
        if (voucherEntries.length === 0 && (hasSubqueryError || isResourceExhaustedCooldownActive())) {
          const embedded = this._extractVoucherArrays(v).entries;
          if (embedded.length > 0) {
            voucherEntries = embedded;
          } else if (this._voucherDetailCache[v.id]?.data?.entries?.length > 0) {
            voucherEntries = this._voucherDetailCache[v.id].data.entries;
          } else if (Array.isArray(cachedGroupEntries)) {
            voucherEntries = cachedGroupEntries.filter((e: any) => e.voucher_id === v.id);
          }
        }
        const hasMatchingLedger = voucherEntries.some((e: any) => groupLedgerIds.includes(e.ledger_id));
        if (!hasMatchingLedger) return null;

        return {
          ...v,
          serial_no: v.serial_no || v.auto_serial_no || 0,
          entries: voucherEntries
        };
      }).filter(Boolean).sort((a: any, b: any) => {
        const dateComp = (a.v_date || '').localeCompare(b.v_date || '');
        if (dateComp !== 0) return dateComp;
        
        const numA = parseInt(a.v_no?.replace(/\D/g, '') || '0') || 0;
        const numB = parseInt(b.v_no?.replace(/\D/g, '') || '0') || 0;
        if (numA !== numB && numA !== 0 && numB !== 0) return numA - numB;

        const vNoComp = (a.v_no || '').localeCompare(b.v_no || '');
        if (vNoComp !== 0) return vNoComp;

        const serialA = a.serial_no || a.auto_serial_no || 0;
        const serialB = b.serial_no || b.auto_serial_no || 0;
        if (serialA !== serialB) return serialA - serialB;

        const timeA = a.createdAt?.seconds || 0;
        const timeB = b.createdAt?.seconds || 0;
        if (timeA !== timeB) return timeA - timeB;

        return a.id.localeCompare(b.id);
      });

      if (hasSubqueryError && this._vouchersByGroupCache[cacheKey]?.data) {
        markCacheFallbackUsed('vouchers_group');
        return this._vouchersByGroupCache[cacheKey].data;
      }

      if (!hasSubqueryError && !isResourceExhaustedCooldownActive()) {
        const entry = { data: result, timestamp: now, schemaVersion: GROUP_SCHEMA_VERSION };
        this._vouchersByGroupCache[cacheKey] = entry as any;
        try {
          localStorage.setItem(`vouchers_group_${cacheKey}`, JSON.stringify(entry));
        } catch (e) {}
      }
      return result;
    } catch (error) {
      console.error('Error in getVouchersByGroup:', error);
      if (this._vouchersByGroupCache[cacheKey]?.data) {
        markCacheFallbackUsed('vouchers_group');
        return this._vouchersByGroupCache[cacheKey].data;
      }
      return [];
    }
  },

  async getCashBankSummary(companyId: string, from: string, to: string) {
    if (!companyId) return [];
    const cacheKey = `${companyId}_${from}_${to}`;
    const now = Date.now();
    const CASH_BANK_TTL = 1800000; // 30 minutes

    if ((this as any)._cashBankSummaryCache && (this as any)._cashBankSummaryCache[cacheKey] && (now - (this as any)._cashBankSummaryCache[cacheKey].timestamp < CASH_BANK_TTL)) {
      return (this as any)._cashBankSummaryCache[cacheKey].data;
    }
    try {
      const persisted = localStorage.getItem(`cash_bank_summary_${cacheKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && Array.isArray(parsed.data) && (now - (parsed.timestamp || 0) < CASH_BANK_TTL)) {
          if (!(this as any)._cashBankSummaryCache) (this as any)._cashBankSummaryCache = {};
          (this as any)._cashBankSummaryCache[cacheKey] = parsed;
          return parsed.data;
        }
      }
    } catch {}

    const getStaleCashBank = (): any[] | null => {
      if ((this as any)._cashBankSummaryCache?.[cacheKey]?.data) {
        return (this as any)._cashBankSummaryCache[cacheKey].data;
      }
      try {
        const persisted = localStorage.getItem(`cash_bank_summary_${cacheKey}`);
        if (persisted) {
          const parsed = JSON.parse(persisted);
          if (parsed && Array.isArray(parsed.data)) return parsed.data;
        }
      } catch {}
      return null;
    };

    try {
      const ledgers = await this.getLedgers(companyId);
      const cashBankLedgers = ledgers.filter(l => {
        const groupName = String((l as any).ledger_groups?.name || (l as any).group_name || '').toLowerCase();
        const lName = String(l.name || '').toLowerCase();
        const gId = String((l as any).group_id || (l as any).parent_group_id || '').toLowerCase();

        if (gId === 'g_bank' || gId === 'g_cash') return true;
        if (groupName.includes('cash') || groupName.includes('bank')) return true;
        if (Boolean((l as any).bank_account_no && String((l as any).bank_account_no).trim()) ||
            Boolean((l as any).bank_name && String((l as any).bank_name).trim())) return true;

        const isExcluded = groupName.includes('debtor') || groupName.includes('creditor') || groupName.includes('expense') || groupName.includes('income');
        if (!isExcluded && (lName.includes('cash') || lName.includes('bank') || lName.startsWith('ibbl') || lName.includes('islami bank') || lName.includes('city bank'))) {
          return true;
        }
        return false;
      });

      if (cashBankLedgers.length === 0) return [];

      const ledgerIds = cashBankLedgers.map(l => l.id);
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      let allEntries: any[] = [];
      let hasQueryError = false;
      let anyFromCache = false;

      if (isResourceExhaustedCooldownActive() || isOffline) {
        const stale = getStaleCashBank();
        if (stale) {
          markCacheFallbackUsed('cash_bank_summary');
          return stale;
        }
        const cachedEntries = this.getCachedCollectionSnapshot('voucher_entries', companyId);
        if (Array.isArray(cachedEntries)) {
          const idSet = new Set(ledgerIds);
          allEntries = cachedEntries.filter((e: any) => idSet.has(e.ledger_id));
          anyFromCache = true;
        } else {
          hasQueryError = true;
        }
      } else {
        for (let i = 0; i < ledgerIds.length; i += 30) {
          const chunk = ledgerIds.slice(i, i + 30);
          const eRes = await getDocsWithStatus(query(
            collection(db, 'voucher_entries'),
            where('companyId', '==', companyId),
            where('ledger_id', 'in', chunk),
            limit(2000)
          ));
          if (eRes.queryError) {
            hasQueryError = true;
            break;
          }
          if (eRes.fromCache) {
            anyFromCache = true;
          } else {
            this.trackQuota(companyId, eRes.snap.size || 1, 0);
          }
          allEntries.push(...eRes.snap.docs.map((d: any) => d.data() as any));
        }

        if (hasQueryError) {
          const stale = getStaleCashBank();
          if (stale) {
            markCacheFallbackUsed('cash_bank_summary');
            return stale;
          }
          const cachedEntries = this.getCachedCollectionSnapshot('voucher_entries', companyId);
          if (Array.isArray(cachedEntries)) {
            const idSet = new Set(ledgerIds);
            allEntries = cachedEntries.filter((e: any) => idSet.has(e.ledger_id));
          }
        }
      }

      const entriesInRange = allEntries.filter((e: any) => {
        const d = e.date || e.v_date;
        return d >= from && d <= to;
      });
      const entriesBeforeRange = allEntries.filter((e: any) => {
        const d = e.date || e.v_date;
        return d && d < from;
      });

      const result = cashBankLedgers.map(l => {
        const ledgerOpEntries = entriesBeforeRange.filter((e: any) => e.ledger_id === l.id);
        const ledgerEntries = entriesInRange.filter((e: any) => e.ledger_id === l.id);

        const openingFromEntries = ledgerOpEntries.reduce((sum: number, e: any) => sum + (Number(e.debit || 0) - Number(e.credit || 0)), 0);
        const openingBalance = (Number(l.opening_balance) || 0) + openingFromEntries;

        const debit = ledgerEntries.reduce((sum: number, e: any) => sum + (Number(e.debit || 0)), 0);
        const credit = ledgerEntries.reduce((sum: number, e: any) => sum + (Number(e.credit || 0)), 0);
        const closingBalance = hasQueryError && ledgerEntries.length === 0
          ? (l.current_balance !== undefined ? Number(l.current_balance) : openingBalance)
          : (openingBalance + debit - credit);

        return {
          id: l.id,
          name: l.name,
          openingBalance,
          debit,
          credit,
          closingBalance
        };
      });

      if (!hasQueryError && !anyFromCache && !isResourceExhaustedCooldownActive()) {
        if (!(this as any)._cashBankSummaryCache) (this as any)._cashBankSummaryCache = {};
        (this as any)._cashBankSummaryCache[cacheKey] = { data: result, timestamp: now };
        try {
          localStorage.setItem(`cash_bank_summary_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
        } catch {}
      }
      return result;
    } catch (error) {
      const stale = getStaleCashBank();
      if (stale) {
        markCacheFallbackUsed('cash_bank_summary');
        return stale;
      }
      console.warn('Error in getCashBankSummary:', error);
      return [];
    }
  },

  async getLedgerBalancesByGroup(companyId: string, groupId: string) {
    try {
      const ledgers = await this.getCollection('ledgers', companyId);
      return ledgers.filter(l => l.group_id === groupId);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'ledgers');
      return [];
    }
  },

  _groupSummaryCache: {} as Record<string, { data: any[]; timestamp: number }>,

  async getGroupSummary(companyId: string, groupId: string, from: string, to: string) {
    if (!companyId) return [];
    const cacheKey = `${companyId}_${groupId}_${from}_${to}`;
    const now = Date.now();
    const TTL = 1800000; // 30 minutes
    if (this._groupSummaryCache && this._groupSummaryCache[cacheKey] && (now - this._groupSummaryCache[cacheKey].timestamp < TTL)) {
      return this._groupSummaryCache[cacheKey].data;
    }

    try {
      const persisted = localStorage.getItem(`group_summary_${cacheKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && Array.isArray(parsed.data) && (now - (parsed.timestamp || 0) < TTL)) {
          if (!this._groupSummaryCache) this._groupSummaryCache = {};
          this._groupSummaryCache[cacheKey] = parsed;
          return parsed.data;
        }
      }
    } catch (e) {}

    const getStaleGroupSummary = (): any[] | null => {
      if (this._groupSummaryCache?.[cacheKey]?.data) {
        return this._groupSummaryCache[cacheKey].data;
      }
      try {
        const persisted = localStorage.getItem(`group_summary_${cacheKey}`);
        if (persisted) {
          const parsed = JSON.parse(persisted);
          if (parsed && Array.isArray(parsed.data)) return parsed.data;
        }
      } catch {}
      return null;
    };

    try {
      const allGroups = await this.getLedgerGroups(companyId);
      const selectedGroup = allGroups.find(g => g.id === groupId || (g.name && g.name.toLowerCase().trim() === groupId.toLowerCase().trim()));
      const selectedName = selectedGroup?.name?.toLowerCase().trim() || groupId.toLowerCase().trim();

      const matchingGroupIds = new Set<string>();
      const matchingGroupNames = new Set<string>();

      if (groupId) matchingGroupIds.add(groupId);
      if (selectedGroup?.id) matchingGroupIds.add(selectedGroup.id);
      if (selectedName) matchingGroupNames.add(selectedName);

      allGroups.forEach(g => {
        if (g.name && g.name.toLowerCase().trim() === selectedName) {
          matchingGroupIds.add(g.id);
          matchingGroupNames.add(g.name.toLowerCase().trim());
        }
      });

      const isCreditorQuery = selectedName.includes('creditor') || groupId === 'g_creditors' || selectedGroup?.id === 'g_creditors';
      const isDebtorQuery = selectedName.includes('debtor') || groupId === 'g_debtors' || selectedGroup?.id === 'g_debtors';

      if (isCreditorQuery) {
        matchingGroupIds.add('g_creditors');
        matchingGroupNames.add('sundry creditors');
        matchingGroupNames.add('sundry creditor');
        matchingGroupNames.add('creditors');
        matchingGroupNames.add('creditor');
        matchingGroupNames.add('suppliers');
        matchingGroupNames.add('vendors');
        matchingGroupNames.add('সরবরাহকারী');
        matchingGroupNames.add('পাওনাদার');
        allGroups.forEach(g => {
          const gn = (g.name || '').toLowerCase().trim();
          if (gn.includes('creditor') || gn.includes('supplier') || gn.includes('vendor') || gn.includes('পাওনাদার') || gn.includes('সরবরাহকারী')) {
            matchingGroupIds.add(g.id);
            matchingGroupNames.add(gn);
          }
        });
      }

      if (isDebtorQuery) {
        matchingGroupIds.add('g_debtors');
        matchingGroupNames.add('sundry debtors');
        matchingGroupNames.add('sundry debtor');
        matchingGroupNames.add('debtors');
        matchingGroupNames.add('debtor');
        matchingGroupNames.add('customers');
        matchingGroupNames.add('দেনাদার');
        allGroups.forEach(g => {
          const gn = (g.name || '').toLowerCase().trim();
          if (gn.includes('debtor') || gn.includes('customer') || gn.includes('client') || gn.includes('দেনাদার')) {
            matchingGroupIds.add(g.id);
            matchingGroupNames.add(gn);
          }
        });
      }

      let addedMore = true;
      while (addedMore) {
        addedMore = false;
        allGroups.forEach(g => {
          if (!matchingGroupIds.has(g.id)) {
            const pid = g.parent_id || g.parent_group_id || (g as any).parentId;
            const pname = (g.parent_name || (g as any).parent || '').toLowerCase().trim();
            if ((pid && matchingGroupIds.has(pid)) || (pname && matchingGroupNames.has(pname))) {
              matchingGroupIds.add(g.id);
              if (g.name) matchingGroupNames.add(g.name.toLowerCase().trim());
              addedMore = true;
            }
          }
        });
      }

      const allLedgers = await this.getLedgers(companyId);
      const groupLedgers = allLedgers.filter(l => {
        const lGId = l.group_id || (l as any).parent_group_id || (l as any).groupId;
        if (lGId && matchingGroupIds.has(lGId)) return true;

        const lGName = (l.group_name || l.ledger_groups?.name || '').toLowerCase().trim();
        if (lGName && matchingGroupNames.has(lGName)) return true;

        if (isCreditorQuery) {
          if (lGId === 'g_creditors') return true;
          if (lGName.includes('creditor') || lGName.includes('supplier') || lGName.includes('vendor') || lGName.includes('পাওনাদার') || lGName.includes('সরবরাহকারী')) return true;
          if ((l as any).party_type === 'supplier' || (l as any).is_supplier) return true;
        }

        if (isDebtorQuery) {
          if (lGId === 'g_debtors') return true;
          if (lGName.includes('debtor') || lGName.includes('customer') || lGName.includes('দেনাদার')) return true;
          if ((l as any).party_type === 'customer' || (l as any).is_customer) return true;
        }

        return false;
      });

      if (groupLedgers.length === 0) return [];

      const ledgerIds = groupLedgers.map(l => l.id);
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      let entries: any[] = [];
      let queryFailed = false;
      let anyFromCache = false;

      if (isResourceExhaustedCooldownActive() || isOffline) {
        const stale = getStaleGroupSummary();
        if (stale) {
          markCacheFallbackUsed('group_summary');
          return stale;
        }
        const cachedEntries = this.getCachedCollectionSnapshot('voucher_entries', companyId);
        if (cachedEntries) {
          const ledgerIdSet = new Set(ledgerIds);
          entries = cachedEntries.filter((e: any) => {
            if (!ledgerIdSet.has(e.ledger_id)) return false;
            const d = e.date || e.v_date;
            return !d || d <= to;
          });
          anyFromCache = true;
        } else {
          queryFailed = true;
        }
      } else {
        try {
          for (let i = 0; i < ledgerIds.length; i += 30) {
            const chunk = ledgerIds.slice(i, i + 30);
            const q = query(
              collection(db, 'voucher_entries'),
              where('companyId', '==', companyId),
              where('ledger_id', 'in', chunk),
              where('date', '<=', to),
              limit(2000)
            );
            const res = await getDocsWithStatus(q);
            if (res.queryError) {
              throw res.queryError;
            }
            if (res.fromCache) {
              anyFromCache = true;
            } else {
              this.trackQuota(companyId, res.snap.size || 1, 0);
            }
            entries.push(...res.snap.docs.map((d: any) => d.data()));
          }
        } catch (entryErr) {
          console.warn('Could not query voucher_entries for group summary, checking local snapshot:', entryErr);
          const stale = getStaleGroupSummary();
          if (stale) {
            markCacheFallbackUsed('group_summary');
            return stale;
          }
          const cachedEntries = this.getCachedCollectionSnapshot('voucher_entries', companyId);
          if (cachedEntries) {
            const ledgerIdSet = new Set(ledgerIds);
            entries = cachedEntries.filter((e: any) => {
              if (!ledgerIdSet.has(e.ledger_id)) return false;
              const d = e.date || e.v_date;
              return !d || d <= to;
            });
            anyFromCache = true;
          } else {
            queryFailed = true;
          }
        }
      }

      const result = groupLedgers.map(l => {
        const ledgerEntries = entries.filter(e => e.ledger_id === l.id);
        const openingEntries = ledgerEntries.filter(e => (e.date || e.v_date) < from);
        const periodEntries = ledgerEntries.filter(e => {
          const d = e.date || e.v_date;
          return d >= from && d <= to;
        });

        const baseOpening = Number(l.opening_balance || 0);
        let openingBalance = baseOpening;
        let debit = 0;
        let credit = 0;
        let closingBalance = baseOpening;

        if (queryFailed) {
          closingBalance = l.current_balance !== undefined ? Number(l.current_balance) : baseOpening;
        } else if (ledgerEntries.length > 0) {
          openingBalance = baseOpening +
            openingEntries.reduce((sum, e) => sum + (Number(e.debit || 0) - Number(e.credit || 0)), 0);

          debit = periodEntries.reduce((sum, e) => sum + Number(e.debit || 0), 0);
          credit = periodEntries.reduce((sum, e) => sum + Number(e.credit || 0), 0);

          closingBalance = openingBalance + debit - credit;
        }

        return {
          ...l,
          openingBalance,
          debit,
          credit,
          closingBalance,
          current_balance: closingBalance
        };
      });

      if (!queryFailed && !anyFromCache && !isResourceExhaustedCooldownActive()) {
        if (!this._groupSummaryCache) this._groupSummaryCache = {};
        this._groupSummaryCache[cacheKey] = { data: result, timestamp: now };
        try {
          localStorage.setItem(`group_summary_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
        } catch (e) {}
      }

      return result;
    } catch (error) {
      const stale = getStaleGroupSummary();
      if (stale) {
        markCacheFallbackUsed('group_summary');
        return stale;
      }
      console.warn('Error in getGroupSummary:', error);
      return [];
    }
  },

  /**
   * Targeted Ledger Data Verification & Re-sync:
   * Re-calculates ledger balances directly from source voucher entries for the specified ledger IDs.
   * Compares calculated net balance with current_balance.
   * If any variance exists, atomically synchronizes the ledger in Firestore and local caches.
   * Highly quota-efficient: only reads entries for the requested target ledger IDs (~200-500 reads max).
   */
  async verifyTargetedLedgerBalances(companyId: string, ledgerIds: string[]): Promise<Record<string, { calculated: number; previous: number; adjusted: boolean }>> {
    if (!companyId || !ledgerIds || ledgerIds.length === 0) return {};
    
    // In demo mode
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoLedgers = this._getDemoData('ledgers');
      const demoEntries = this._getDemoData('voucher_entries');
      const result: Record<string, { calculated: number; previous: number; adjusted: boolean }> = {};
      
      ledgerIds.forEach(id => {
        const lIndex = demoLedgers.findIndex((l: any) => l.id === id);
        if (lIndex !== -1) {
          const l = demoLedgers[lIndex];
          const lEntries = demoEntries.filter((e: any) => e.ledger_id === id);
          const debits = lEntries.reduce((sum: number, e: any) => sum + (Number(e.debit) || 0), 0);
          const credits = lEntries.reduce((sum: number, e: any) => sum + (Number(e.credit) || 0), 0);
          const calc = (Number(l.opening_balance) || 0) + debits - credits;
          const prev = Number(l.current_balance !== undefined ? l.current_balance : l.opening_balance || 0);
          const adjusted = Math.abs(calc - prev) > 0.001;
          if (adjusted) {
            demoLedgers[lIndex].current_balance = calc;
          }
          result[id] = { calculated: calc, previous: prev, adjusted };
        }
      });
      if (Object.values(result).some(r => r.adjusted)) {
        this._saveDemoData('ledgers', demoLedgers);
      }
      return result;
    }

    try {
      const allLedgers = await this.getLedgers(companyId);
      const targetLedgers = allLedgers.filter(l => ledgerIds.includes(l.id));
      if (targetLedgers.length === 0) return {};

      const uniqueIds = Array.from(new Set(ledgerIds));
      const sourceEntries: any[] = [];

      // Query in chunks of 30 using Firestore 'in' operator to avoid query limits
      for (let i = 0; i < uniqueIds.length; i += 30) {
        const chunk = uniqueIds.slice(i, i + 30);
        const q = query(
          collection(db, 'voucher_entries'),
          where('companyId', '==', companyId),
          where('ledger_id', 'in', chunk)
        );
        const snap = await getDocs(q);
        this.trackQuota(companyId, snap.size || 1, 0);
        sourceEntries.push(...snap.docs.map(d => ({ ...d.data(), id: d.id })));
      }

      const results: Record<string, { calculated: number; previous: number; adjusted: boolean }> = {};
      const updatesToCommit: { ref: any; id: string; newBalance: number }[] = [];

      for (const l of targetLedgers) {
        const lEntries = sourceEntries.filter(e => e.ledger_id === l.id);
        const debits = lEntries.reduce((sum, e) => sum + (Number(e.debit) || 0), 0);
        const credits = lEntries.reduce((sum, e) => sum + (Number(e.credit) || 0), 0);
        const calculated = (Number(l.opening_balance) || 0) + debits - credits;
        const prev = Number(l.current_balance !== undefined ? l.current_balance : l.opening_balance || 0);
        const adjusted = Math.abs(calculated - prev) > 0.001;

        results[l.id] = { calculated, previous: prev, adjusted };

        if (adjusted) {
          const lRef = doc(db, 'ledgers', l.id);
          updatesToCommit.push({ ref: lRef, id: l.id, newBalance: calculated });
          l.current_balance = calculated;
        }
      }

      // If any discrepancy was found, batch update in Firestore
      if (updatesToCommit.length > 0) {
        const batch = firestoreWriteBatch(db);
        updatesToCommit.forEach(u => {
          batch.update(u.ref, { current_balance: u.newBalance });
        });
        await batch.commit();
        this.trackQuota(companyId, 0, updatesToCommit.length);

        // Update in-memory & localStorage ledgers cache
        if (this._ledgersCache[companyId]?.data) {
          const lMap = new Map(updatesToCommit.map(u => [u.id, u.newBalance]));
          this._ledgersCache[companyId].data = this._ledgersCache[companyId].data.map(l => {
            if (lMap.has(l.id)) {
              return { ...l, current_balance: lMap.get(l.id)! };
            }
            return l;
          });
          try {
            localStorage.setItem(`col_cache_ledgers_${companyId}`, JSON.stringify(this._ledgersCache[companyId]));
          } catch (e) {}
        }
      }

      return results;
    } catch (error) {
      console.error('Targeted ledger verification error:', error);
      return {};
    }
  },

  async getCashBankVouchers(companyId: string, from: string, to: string) {
    try {
      const ledgers = await this.getCollection('ledgers', companyId);
      const cashBankLedgerIds = ledgers.filter((l: any) => 
        l.group_name?.includes('Cash') || 
        l.group_name?.includes('Bank') ||
        l.nature === 'Asset' && (l.name.toLowerCase().includes('cash') || l.name.toLowerCase().includes('bank'))
      ).map(l => l.id);

      if (cashBankLedgerIds.length === 0) return [];

      const q = query(
        collection(db, 'voucher_entries'),
        where('companyId', '==', companyId),
        where('ledger_id', 'in', cashBankLedgerIds.slice(0, 10)),
        where('date', '>=', from),
        where('date', '<=', to)
      );
      const snap = await getDocs(q);
      const entries = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      
      const voucherIds = Array.from(new Set(entries.map((e: any) => e.voucher_id)));
      if (voucherIds.length === 0) return [];

      const vSnaps = await Promise.all(voucherIds.map((id: any) => getDoc(doc(db, 'vouchers', id as string))));
      return vSnaps.filter(s => s.exists()).map(s => ({ ...s.data(), id: s.id }));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'voucher_entries');
      return [];
    }
  },
   async getVoucherById(id: string, options?: { bypassCache?: boolean }): Promise<any> {
     const now = Date.now();
     const bypassCache = Boolean(options?.bypassCache);
     if (!bypassCache) {
       const cachedMem = this._voucherDetailCache[id];
       if (cachedMem) {
         if ((now - cachedMem.timestamp < 3600000) && this._hasFullVoucherArrays(cachedMem.data)) {
           const enriched = this.enrichVoucherDetailFromCache(cachedMem.data);
           this._voucherDetailCache[id] = { data: enriched, timestamp: cachedMem.timestamp };
           return enriched;
         } else {
           delete this._voucherDetailCache[id];
         }
       }
     } else {
       this.invalidateVoucherDetailCache(id);
     }

     // 1. Support Demo Mode vouchers
     if (localStorage.getItem('erp_is_demo_mode') === 'true') {
       const demoVouchers = Array.isArray(this._getDemoData('vouchers')) ? this._getDemoData('vouchers') : [];
       const voucher = demoVouchers.find((v: any) => v.id === id);
       if (voucher) {
         const rawEntries = this._getDemoData('voucher_entries');
         const rawInventory = this._getDemoData('inventory_entries');
         const demoEntries = (Array.isArray(rawEntries) ? rawEntries : []).filter((e: any) => e.voucher_id === id);
         const demoInventory = (Array.isArray(rawInventory) ? rawInventory : []).filter((i: any) => i.voucher_id === id);
         const demoLedgers = Array.isArray(this._getDemoData('ledgers')) ? this._getDemoData('ledgers') : [];
         const demoItems = Array.isArray(this._getDemoData('items')) ? this._getDemoData('items') : [];
         const demoGodowns = Array.isArray(this._getDemoData('godowns')) ? this._getDemoData('godowns') : [];

         const entries = demoEntries.map((d: any) => {
           const ledger = demoLedgers.find((l: any) => l.id === d.ledger_id);
           return {
             ...d,
             ledger_name: ledger?.name || d.ledger_name || 'Unknown Ledger'
           };
         }).sort((a: any, b: any) => (a.entry_index || 0) - (b.entry_index || 0));

         const inventory = demoInventory.map((d: any, idx: number) => {
           const resolved = this.resolveInventoryRowWithCache(d, { ...voucher, id }, demoItems, idx, demoInventory.length, voucher.companyId);
           const item = resolved.matchedItem;
           const rawGodownObj = typeof d.godown === 'object' ? d.godown : (typeof d.location === 'object' ? d.location : null);
           const rawGodownId = String(
             d.godown_id ?? d.godownId ?? d.location_id ?? d.locationId ?? rawGodownObj?.id ??
             (typeof d.godown === 'string' ? d.godown : '') ??
             (typeof d.location === 'string' ? d.location : '') ?? ''
           ).trim();
           const rawGodownName = String(
             d.godown_name ?? d.godownName ?? d.location_name ?? d.locationName ?? rawGodownObj?.name ??
             (typeof d.godown === 'string' ? d.godown : '') ??
             (typeof d.location === 'string' ? d.location : '') ?? ''
           ).trim();
           const godown =
             (rawGodownId ? demoGodowns.find((g: any) => String(g.id || '').trim() === rawGodownId) : undefined) ||
             (rawGodownId ? demoGodowns.find((g: any) => String(g.name || '').trim().toLowerCase() === rawGodownId.toLowerCase()) : undefined) ||
             (rawGodownName ? demoGodowns.find((g: any) => String(g.name || '').trim().toLowerCase() === rawGodownName.toLowerCase()) : undefined);
           const resolvedUnit = d.unit_name || d.unit || d.per || d.uom || item?.unit_name || 'pcs';
           return {
             ...d,
             item_id: resolved.resolvedItemId || '',
             godown_id: godown?.id || rawGodownId || '',
             item_name: resolved.resolvedItemName || 'Unknown Item',
             godown_name: godown?.name || rawGodownName || '',
             unit_name: resolvedUnit,
             unit: resolvedUnit,
             disc_percent: Number(d.disc_percent ?? d.discount_percent ?? d.discPercent ?? d.discountPercent ?? 0),
             amount: Number(d.amount ?? d.total ?? d.total_amount ?? d.line_total ?? 0)
           };
         });

         const result = {
           ...voucher,
           entries,
           inventory,
           id,
           serial_no: voucher.serial_no || voucher.auto_serial_no || 0
         };
         if (this._hasFullVoucherArrays(result)) {
           this._voucherDetailCache[id] = { data: result, timestamp: now };
         }
         return result;
       }
     }

     // 2. Check localStorage voucher detail cache (ONLY trust if full detail arrays exist)
     if (!bypassCache) {
       try {
         const stored = localStorage.getItem(`voucher_detail_${id}`);
         if (stored) {
           const parsed = JSON.parse(stored);
           if (parsed && parsed.data && (now - (parsed.timestamp || 0) < 3600000) && this._hasFullVoucherArrays(parsed.data)) {
             const enriched = this.enrichVoucherDetailFromCache(parsed.data);
             this._voucherDetailCache[id] = { data: enriched, timestamp: parsed.timestamp || now };
             return enriched;
           } else {
             localStorage.removeItem(`voucher_detail_${id}`);
           }
         }
       } catch (e) {}
     }

      try {
       const vSnap = await getDoc(doc(db, 'vouchers', id));
       if (!vSnap.exists()) {
         if ((vSnap as any).queryError && isQuotaErrorLike((vSnap as any).queryError)) {
           activateResourceExhaustedCooldown(`vouchers/${id}`);
         }
         // Check stale detail cache first when offline or in quota cooldown
         if (this._voucherDetailCache[id]?.data && this._hasFullVoucherArrays(this._voucherDetailCache[id].data)) {
           markCacheFallbackUsed(`vouchers/${id}`);
           return this.enrichVoucherDetailFromCache(this._voucherDetailCache[id].data);
         }
         try {
           const stored = localStorage.getItem(`voucher_detail_${id}`);
           if (stored) {
             const parsed = JSON.parse(stored);
             if (parsed && parsed.data && this._hasFullVoucherArrays(parsed.data)) {
               markCacheFallbackUsed(`vouchers/${id}`);
               return this.enrichVoucherDetailFromCache(parsed.data);
             }
           }
         } catch {}
         // Check in-memory cached collections
         const allCached = Object.values(this._vouchersByTypeCache)
           .flatMap((c: any) => Array.isArray(c?.data) ? c.data : [])
           .concat(Object.values(this._vouchersByDateRangeCache).flatMap((c: any) => Array.isArray(c?.data) ? c.data : []))
           .concat(Object.values(this._vouchersByGroupCache).flatMap((c: any) => Array.isArray(c?.data) ? c.data : []))
           .concat(Object.values(this._recentVouchersCache).flatMap((c: any) => Array.isArray(c?.data) ? c.data : []))
           .concat(this._voucherHeaderCache[id]?.data ? [this._voucherHeaderCache[id].data] : []);
         const found = allCached.find((v: any) => v && v.id === id);
         if (found) {
           markCacheFallbackUsed(`vouchers/${id}`);
           const extracted = this._extractVoucherArrays(found);
           const companyId = found.companyId;
           let entries = extracted.entries;
           let inventory = extracted.inventory;
           if (entries.length === 0 && companyId) {
             const cachedEntries = this.getCachedCollectionSnapshot('voucher_entries', companyId);
             if (Array.isArray(cachedEntries)) {
               entries = cachedEntries.filter((e: any) => e.voucher_id === id);
             }
           }
           if (inventory.length === 0 && companyId) {
             const cachedInv = this.getCachedCollectionSnapshot('inventory_entries', companyId);
             if (Array.isArray(cachedInv)) {
               inventory = cachedInv.filter((i: any) => i.voucher_id === id);
             }
           }
           const normalized = this.enrichVoucherDetailFromCache({
             ...found,
             id: found.id || id,
             entries,
             inventory,
             serial_no: found.serial_no || found.auto_serial_no || 0
           });
           if (this._hasFullVoucherArrays(normalized)) {
             this._voucherDetailCache[id] = { data: normalized, timestamp: now };
           }
           return normalized;
         }
         return null;
       }
       const voucher: any = vSnap.data() || {};
       const companyId = voucher.companyId || '';

       // Company-scoped queries pass Firestore canReadCompanyDoc() security rules and capture real query errors
       let eDocs: any[] = [];
       let iDocs: any[] = [];
       let entriesQueryFailed = false;
       let inventoryQueryFailed = false;
       let entriesQueryError: any = null;
       let inventoryQueryError: any = null;

       const eQuery = companyId
         ? query(collection(db, 'voucher_entries'), where('companyId', '==', companyId), where('voucher_id', '==', id))
         : query(collection(db, 'voucher_entries'), where('voucher_id', '==', id));
       const iQuery = companyId
         ? query(collection(db, 'inventory_entries'), where('companyId', '==', companyId), where('voucher_id', '==', id))
         : query(collection(db, 'inventory_entries'), where('voucher_id', '==', id));

       const [eRes, iRes] = await Promise.all([
         getDocsWithStatus(eQuery),
         getDocsWithStatus(iQuery)
       ]);

       if (eRes.queryError) {
         entriesQueryFailed = true;
         entriesQueryError = eRes.queryError;
         if (isQuotaErrorLike(eRes.queryError)) {
           activateResourceExhaustedCooldown('voucher_entries');
         }
         console.error('voucher_entries targeted query failed:', eRes.queryError);
         if (!isQuotaErrorLike(eRes.queryError) && !isResourceExhaustedCooldownActive()) {
           try {
             errorService.logError({
               message: `voucher_entries query failed for voucher ${id}: ${eRes.queryError?.message || String(eRes.queryError)}`,
               componentName: 'erpService.getVoucherById',
               severity: 'error',
               companyId: companyId || undefined,
               metadata: { voucherId: id, code: eRes.queryError?.code }
             });
           } catch {}
         }
       } else {
         this.trackQuota(companyId, eRes.snap.size || 1, 0);
         eDocs = eRes.snap.docs.map((d: any) => ({ ...d.data(), id: d.id }));
       }

       if (iRes.queryError) {
         inventoryQueryFailed = true;
         inventoryQueryError = iRes.queryError;
         if (isQuotaErrorLike(iRes.queryError)) {
           activateResourceExhaustedCooldown('inventory_entries');
         }
         console.error('inventory_entries targeted query failed:', iRes.queryError);
         if (!isQuotaErrorLike(iRes.queryError) && !isResourceExhaustedCooldownActive()) {
           try {
             errorService.logError({
               message: `inventory_entries query failed for voucher ${id}: ${iRes.queryError?.message || String(iRes.queryError)}`,
               componentName: 'erpService.getVoucherById',
               severity: 'error',
               companyId: companyId || undefined,
               metadata: { voucherId: id, code: iRes.queryError?.code }
             });
           } catch {}
         }
       } else {
         this.trackQuota(companyId, iRes.snap.size || 1, 0);
         iDocs = iRes.snap.docs.map((d: any) => ({ ...d.data(), id: d.id }));
       }

       // Zero-read recovery from embedded arrays or cached snapshots when sub-queries returned empty
       if (eDocs.length === 0) {
         const embedded = this._extractVoucherArrays(voucher).entries;
         if (embedded.length > 0) {
           eDocs = embedded;
         } else if (companyId) {
           const cachedEntries = this.getCachedCollectionSnapshot('voucher_entries', companyId);
           if (Array.isArray(cachedEntries)) {
             eDocs = cachedEntries.filter((e: any) => e.voucher_id === id);
           }
           if (eDocs.length === 0) {
             const cachedVouchers = this.getCachedVouchersMatchingId(companyId, id);
             for (const cv of cachedVouchers) {
               const ext = this._extractVoucherArrays(cv);
               if (ext.entries.length > 0) {
                 eDocs = ext.entries;
                 break;
               }
             }
           }
         }
       }
       if (iDocs.length === 0) {
         const embedded = this._extractVoucherArrays(voucher).inventory;
         if (embedded.length > 0) {
           iDocs = embedded;
         } else if (companyId) {
           const cachedInv = this.getCachedCollectionSnapshot('inventory_entries', companyId);
           if (Array.isArray(cachedInv)) {
             iDocs = cachedInv.filter((i: any) => i.voucher_id === id);
           }
           if (iDocs.length === 0) {
             const cachedVouchers = this.getCachedVouchersMatchingId(companyId, id);
             for (const cv of cachedVouchers) {
               const ext = this._extractVoucherArrays(cv);
               if (ext.inventory.length > 0) {
                 iDocs = ext.inventory;
                 break;
               }
             }
           }
         }
       }

       const [ledgers, items, godowns] = companyId
         ? await Promise.all([
             this.getLedgers(companyId),
             this.getItems(companyId),
             this.getGodowns(companyId)
           ])
         : [[], [], []];

       const safeLedgers = Array.isArray(ledgers) ? ledgers : [];
       const safeItems = Array.isArray(items) ? items : [];
       const safeGodowns = Array.isArray(godowns) ? godowns : [];

       const entries = (Array.isArray(eDocs) ? eDocs : []).map(data => {
         const ledger = safeLedgers.find(l => l.id === data.ledger_id);
         return { 
           ...data,
           id: data.id, 
           ledger_name: ledger?.name || data.ledger_name || 'Unknown Ledger' 
         };
       }).sort((a: any, b: any) => (a.entry_index || 0) - (b.entry_index || 0));

       const safeIDocs = Array.isArray(iDocs) ? iDocs : [];
       const voucherWithId = { ...voucher, id: vSnap.id, companyId };
       const inventory = safeIDocs.map((data, idx) => {
         const resolved = this.resolveInventoryRowWithCache(data, voucherWithId, safeItems, idx, safeIDocs.length, companyId);
         const item = resolved.matchedItem;
         const rawGodownObj = typeof data.godown === 'object' ? data.godown : (typeof data.location === 'object' ? data.location : null);
         const rawGodownId = String(
           data.godown_id ?? data.godownId ?? data.location_id ?? data.locationId ?? rawGodownObj?.id ??
           (typeof data.godown === 'string' ? data.godown : '') ??
           (typeof data.location === 'string' ? data.location : '') ?? ''
         ).trim();
         const rawGodownName = String(
           data.godown_name ?? data.godownName ?? data.location_name ?? data.locationName ?? rawGodownObj?.name ??
           (typeof data.godown === 'string' ? data.godown : '') ??
           (typeof data.location === 'string' ? data.location : '') ?? ''
         ).trim();
         const godown =
           (rawGodownId ? safeGodowns.find(g => String(g.id || '').trim() === rawGodownId) : undefined) ||
           (rawGodownId ? safeGodowns.find(g => String(g.name || '').trim().toLowerCase() === rawGodownId.toLowerCase()) : undefined) ||
           (rawGodownName ? safeGodowns.find(g => String(g.name || '').trim().toLowerCase() === rawGodownName.toLowerCase()) : undefined);
         const resolvedUnit = data.unit_name || data.unit || data.per || data.uom || item?.unit_name || 'pcs';
         return { 
           ...data,
           id: data.id, 
           item_id: resolved.resolvedItemId || '',
           godown_id: godown?.id || rawGodownId || '',
           item_name: resolved.resolvedItemName || 'Unknown Item',
           godown_name: godown?.name || rawGodownName || '',
           unit_name: resolvedUnit,
           unit: resolvedUnit,
           disc_percent: Number(data.disc_percent ?? data.discount_percent ?? data.discPercent ?? data.discountPercent ?? 0),
           amount: Number(data.amount ?? data.total ?? data.total_amount ?? data.line_total ?? 0)
         };
       });

       const vTypeLower = String(voucher.v_type || voucher.type || '').trim().toLowerCase();
       const isItemBearingType = [
         'sales', 'purchase', 'delivery note', 'receipt note',
         'rejection out', 'rejection in', 'sales return', 'purchase return',
         'physical stock', 'material in', 'material out', 'stock journal'
       ].includes(vTypeLower);
       const hasItemNamesHint = Boolean(String(voucher.item_names || '').trim());
       const totalAmt = Number(voucher.total_amount || 0);
       const entriesLoadFailed = Boolean(entriesQueryFailed && entries.length === 0);
       const inventoryLoadFailed = Boolean(inventoryQueryFailed && inventory.length === 0);
       const missingInventory = Boolean(
         inventory.length === 0 &&
         (inventoryLoadFailed || hasItemNamesHint || (isItemBearingType && vTypeLower !== 'physical stock' && totalAmt > 0))
       );

       const result: any = { 
         ...voucher, 
         entries, 
         inventory, 
         id: vSnap.id, 
         serial_no: voucher.serial_no || voucher.auto_serial_no || 0,
         ...(entriesLoadFailed ? { _entriesLoadFailed: true } : {}),
         ...(inventoryLoadFailed ? { _inventoryLoadFailed: true } : {}),
         ...(missingInventory ? { _missingInventory: true } : {}),
         ...((entriesQueryError || inventoryQueryError) ? {
           _loadErrorMessage: String(inventoryQueryError?.message || entriesQueryError?.message || '')
         } : {})
       };

       const canCacheCompleteDetail = !entriesQueryFailed && !inventoryQueryFailed && this._hasFullVoucherArrays(result);
       this._voucherHeaderCache[id] = { data: { ...voucher, id: vSnap.id }, timestamp: now };
       if (canCacheCompleteDetail) {
         this._voucherDetailCache[id] = { data: result, timestamp: now };
         try {
           localStorage.setItem(`voucher_detail_${id}`, JSON.stringify({ data: result, timestamp: now }));
         } catch (e) {}
       } else if (!entriesQueryFailed && !inventoryQueryFailed) {
         delete this._voucherDetailCache[id];
         try {
           localStorage.removeItem(`voucher_detail_${id}`);
         } catch (e) {}
       }
       return result;
     } catch (error) {
       if (isQuotaErrorLike(error)) {
         activateResourceExhaustedCooldown(`vouchers/${id}`);
       }
       if (this._voucherDetailCache[id]?.data && this._hasFullVoucherArrays(this._voucherDetailCache[id].data)) {
         markCacheFallbackUsed(`vouchers/${id}`);
         return this.enrichVoucherDetailFromCache(this._voucherDetailCache[id].data);
       }
       try {
         const stored = localStorage.getItem(`voucher_detail_${id}`);
         if (stored) {
           const parsed = JSON.parse(stored);
           if (parsed && parsed.data && this._hasFullVoucherArrays(parsed.data)) {
             markCacheFallbackUsed(`vouchers/${id}`);
             return this.enrichVoucherDetailFromCache(parsed.data);
           }
         }
       } catch (e) {}
       handleFirestoreError(error, OperationType.GET, `vouchers/${id}`);
       throw error;
     }
   },

  async deleteVoucher(id: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoVouchers = Array.isArray(this._getDemoData('vouchers')) ? this._getDemoData('vouchers') : [];
      const demoEntries = Array.isArray(this._getDemoData('voucher_entries')) ? this._getDemoData('voucher_entries') : [];
      const demoInventory = Array.isArray(this._getDemoData('inventory_entries')) ? this._getDemoData('inventory_entries') : [];
      const demoLedgers = Array.isArray(this._getDemoData('ledgers')) ? this._getDemoData('ledgers') : [];
      const demoItems = Array.isArray(this._getDemoData('items')) ? this._getDemoData('items') : [];

      const vIndex = demoVouchers.findIndex((v: any) => v.id === id);
      if (vIndex === -1) return;

      const voucher = demoVouchers[vIndex];
      const matchingEntries = demoEntries.filter((e: any) => e.voucher_id === id);
      const matchingInventory = demoInventory.filter((i: any) => i.voucher_id === id);

      // Reverse ledger balances
      for (const entry of matchingEntries) {
        if (entry?.ledger_id) {
          const lIndex = demoLedgers.findIndex((l: any) => l.id === entry.ledger_id);
          if (lIndex !== -1) {
            const balanceChange = (Number(entry.debit) || 0) - (Number(entry.credit) || 0);
            demoLedgers[lIndex] = {
              ...demoLedgers[lIndex],
              current_balance: (Number(demoLedgers[lIndex].current_balance) || 0) - balanceChange
            };
          }
        }
      }

      // Reverse inventory items (including demo godown_stock)
      const rawDemoGodownStock = this._getDemoData('godown_stock');
      const demoGodownStock = Array.isArray(rawDemoGodownStock) ? rawDemoGodownStock : [];
      let demoGodownTouched = false;

      for (const inv of matchingInventory) {
        if (inv?.item_id) {
          const iIndex = demoItems.findIndex((i: any) => i.id === inv.item_id);
          let delta = 0;
          if ((voucher.v_type || '').toLowerCase() === 'physical stock') {
            delta = -(Number(inv.adjustment_qty) || 0);
          } else {
            const isOutward = getMovementType({ ...inv, v_type: inv.v_type || voucher.v_type }) === 'outward';
            const totalQty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
            const qtyChange = isOutward ? -totalQty : totalQty;
            delta = -qtyChange;
          }

          if (iIndex !== -1 && delta !== 0) {
            demoItems[iIndex] = {
              ...demoItems[iIndex],
              current_stock: (Number(demoItems[iIndex].current_stock) || 0) + delta
            };
          }
          if (inv.godown_id && delta !== 0) {
            const gsId = `${inv.godown_id}_${inv.item_id}`;
            const gsIdx = demoGodownStock.findIndex((g: any) => g.id === gsId || (g.godown_id === inv.godown_id && g.item_id === inv.item_id));
            if (gsIdx !== -1) {
              demoGodownStock[gsIdx] = {
                ...demoGodownStock[gsIdx],
                current_stock: (Number(demoGodownStock[gsIdx].current_stock) || 0) + delta
              };
              demoGodownTouched = true;
            }
          }
        }
      }
      if (demoGodownTouched) {
        this._saveDemoData('godown_stock', demoGodownStock);
      }

      // Remove from arrays
      const filteredVouchers = demoVouchers.filter((v: any) => v.id !== id);
      const filteredEntries = demoEntries.filter((e: any) => e.voucher_id !== id);
      const filteredInventory = demoInventory.filter((i: any) => i.voucher_id !== id);

      this._saveDemoData('vouchers', filteredVouchers);
      this._saveDemoData('voucher_entries', filteredEntries);
      this._saveDemoData('inventory_entries', filteredInventory);
      this._saveDemoData('ledgers', demoLedgers);
      this._saveDemoData('items', demoItems);

      delete this._voucherDetailCache[id];
      delete this._voucherHeaderCache[id];
      try {
        localStorage.removeItem(`voucher_detail_${id}`);
      } catch (e) {}

      this.logActivity(
        voucher.companyId || 'demo_company_id',
        voucher.createdBy || 'demo_user',
        'Voucher Deleted',
        `Deleted ${voucher.v_type || 'Voucher'} #${voucher.v_no || voucher.serial_no || id}`,
        'voucher',
        id,
        {
          v_type: voucher.v_type,
          voucher_no: voucher.v_no || voucher.serial_no,
          amount: voucher.total_amount
        }
      ).catch(console.warn);

      return;
    }

    const voucher = await this.getVoucherById(id);
    if (!voucher) throw new Error('Voucher not found');
    const companyId = voucher.companyId;

    if (this.isQuotaExceeded(companyId)) {
      triggerQuotaEvent('vouchers');
      throw new Error(`Database quota exceeded. Write operations are disabled until your quota resets.`);
    }

    const batch = writeBatch(db);

    // Fetch sub-collection docs first so we both delete them AND have a fallback if cached voucher lacked arrays
    const eQuery = companyId
      ? query(collection(db, 'voucher_entries'), where('voucher_id', '==', id), where('companyId', '==', companyId))
      : query(collection(db, 'voucher_entries'), where('voucher_id', '==', id));
    const iQuery = companyId
      ? query(collection(db, 'inventory_entries'), where('voucher_id', '==', id), where('companyId', '==', companyId))
      : query(collection(db, 'inventory_entries'), where('voucher_id', '==', id));

    const [eSnap, iSnap] = await Promise.all([getDocs(eQuery), getDocs(iQuery)]);

    const extracted = this._extractVoucherArrays(voucher);
    const safeEntries = extracted.entries.length > 0
      ? extracted.entries
      : eSnap.docs.map(d => ({ ...(d.data() as any), id: d.id }));
    const safeInventory = extracted.inventory.length > 0
      ? extracted.inventory
      : iSnap.docs.map(d => ({ ...(d.data() as any), id: d.id }));

    const safeVoucher = {
      ...voucher,
      entries: safeEntries,
      inventory: safeInventory
    };

    // Check existence of ledgers and items
    const ledgerIds = Array.from(new Set(safeEntries.map((e: any) => e?.ledger_id).filter(Boolean)));
    const itemIds = Array.from(new Set(safeInventory.map((i: any) => i?.item_id).filter(Boolean)));
    
    const [ledgerSnaps, itemSnaps] = await Promise.all([
      Promise.all(ledgerIds.map(lId => getDoc(doc(db, 'ledgers', lId as string)))),
      Promise.all(itemIds.map(iId => getDoc(doc(db, 'items', iId as string))))
    ]);
    
    const existingLedgers = new Set(ledgerSnaps.filter(s => s && s.exists()).map(s => s.id));
    const existingItems = new Set(itemSnaps.filter(s => s && s.exists()).map(s => s.id));

    // Reverse Ledger Balances (coalesced per ledger)
    const delLedgerDeltas: Record<string, number> = {};
    for (const entry of safeEntries) {
      if (entry?.ledger_id && existingLedgers.has(entry.ledger_id)) {
        const balanceChange = (Number(entry.credit) || 0) - (Number(entry.debit) || 0);
        delLedgerDeltas[entry.ledger_id] = (delLedgerDeltas[entry.ledger_id] || 0) + balanceChange;
      }
    }
    Object.entries(delLedgerDeltas).forEach(([lId, delta]) => {
      if (delta !== 0) {
        batch.update(doc(db, 'ledgers', lId), { current_balance: increment(delta) });
      }
    });

    // Reverse Inventory Stats (coalesced per item and per godown)
    const delItemDeltas: Record<string, number> = {};
    const delGodownDeltas: Record<string, number> = {};
    for (const i of safeInventory) {
      if (i?.item_id && existingItems.has(i.item_id)) {
        let stockChange = 0;
        if ((safeVoucher.v_type || '').toLowerCase() === 'physical stock') {
          stockChange = -(Number(i.adjustment_qty) || 0);
        } else {
          const totalQty = (Number(i.qty) || 0) + (Number(i.free_qty) || 0);
          const isInward = getMovementType({ ...i, v_type: i.v_type || safeVoucher.v_type }) === 'inward';
          stockChange = isInward ? -totalQty : totalQty;
        }
        if (stockChange !== 0) {
          delItemDeltas[i.item_id] = (delItemDeltas[i.item_id] || 0) + stockChange;
          if (i.godown_id) {
            const gsKey = `${i.godown_id}_${i.item_id}`;
            delGodownDeltas[gsKey] = (delGodownDeltas[gsKey] || 0) + stockChange;
          }
        }
      }
    }
    Object.entries(delItemDeltas).forEach(([itemId, delta]) => {
      if (delta !== 0) {
        batch.update(doc(db, 'items', itemId), { current_stock: increment(delta) });
      }
    });
    Object.entries(delGodownDeltas).forEach(([gsKey, delta]) => {
      if (delta !== 0) {
        batch.set(doc(db, 'godown_stock', gsKey), { current_stock: increment(delta), updatedAt: serverTimestamp() }, { merge: true });
      }
    });

    // Delete Entries
    eSnap.docs.forEach(d => batch.delete(d.ref));
    iSnap.docs.forEach(d => batch.delete(d.ref));

    // Delete Voucher
    batch.delete(doc(db, 'vouchers', id));

    await batch.commit();
    this._patchCachesOnDelete(companyId, id, safeVoucher);
    this.trackQuota(companyId, 0, 0, 1 + eSnap.size + iSnap.size);

    this._adjustCollectionCountCache('vouchers', companyId, -1);

    this.logActivity(
      companyId,
      safeVoucher?.userId || safeVoucher?.createdBy || '',
      'Voucher Deleted',
      `Deleted ${safeVoucher?.v_type || 'Voucher'} #${safeVoucher?.v_no || safeVoucher?.voucher_no || safeVoucher?.serial_no || id}`,
      'voucher',
      id,
      {
        v_type: safeVoucher?.v_type,
        voucher_no: safeVoucher?.v_no || safeVoucher?.voucher_no || safeVoucher?.serial_no || id,
        amount: safeVoucher?.total_amount
      }
    ).catch(console.warn);
  },

  async updateVoucher(id: string, voucher: any, entries: any[], inventoryEntries?: any[]) {
    const safeNewEntries = Array.isArray(entries) ? entries : [];
    const safeNewInventory = Array.isArray(inventoryEntries) ? inventoryEntries : [];
    const {
      __guardMissingInventoryWipe,
      _entriesLoadFailed: _ignoredEFail,
      _inventoryLoadFailed: _ignoredIFail,
      _missingInventory: _ignoredMissInv,
      _loadErrorMessage: _ignoredErrMsg,
      ...cleanVoucherPayload
    } = (voucher || {});

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const companyId = cleanVoucherPayload?.companyId || 'demo_company_id';
      const userId = 'demo_user_uid';
      const rawDemoVouchers = this._getDemoData('vouchers');
      const demoVouchersBefore = Array.isArray(rawDemoVouchers) ? rawDemoVouchers : [];
      const oldDemoVoucher = demoVouchersBefore.find((v: any) => v.id === id);
      const oldDemoAmount = Number(oldDemoVoucher?.total_amount ?? 0);
      const rawDemoInvBefore = this._getDemoData('inventory_entries');
      const hasPreexistingDemoInv = Array.isArray(rawDemoInvBefore) && rawDemoInvBefore.some((i: any) => i?.voucher_id === id);
      if (__guardMissingInventoryWipe && hasPreexistingDemoInv && safeNewInventory.length === 0) {
        throw new Error('INVENTORY_OVERWRITE_BLOCKED: Existing inventory items could not be loaded. Please reload items before saving.');
      }

      await this.deleteVoucher(id);
      
      const demoVouchers = Array.isArray(this._getDemoData('vouchers')) ? this._getDemoData('vouchers') : [];
      const demoEntries = Array.isArray(this._getDemoData('voucher_entries')) ? this._getDemoData('voucher_entries') : [];
      const demoInventory = Array.isArray(this._getDemoData('inventory_entries')) ? this._getDemoData('inventory_entries') : [];
      const demoLedgers = Array.isArray(this._getDemoData('ledgers')) ? this._getDemoData('ledgers') : [];
      const demoItems = Array.isArray(this._getDemoData('items')) ? this._getDemoData('items') : [];

      const vType = (cleanVoucherPayload?.v_type || oldDemoVoucher?.v_type || '').toString().trim();
      const typeVouchers = demoVouchers.filter((v: any) => (v.v_type || '').toLowerCase() === vType.toLowerCase());
      const nextSerial = oldDemoVoucher?.serial_no || (typeVouchers.length + 1);

      const vData = {
        ...cleanVoucherPayload,
        id: id,
        companyId,
        serial_no: nextSerial,
        v_no: cleanVoucherPayload?.v_no || '',
        reference_no: cleanVoucherPayload?.v_no || '',
        v_date: cleanVoucherPayload?.v_date || new Date().toISOString().split('T')[0],
        createdBy: oldDemoVoucher?.createdBy || userId,
        createdAt: oldDemoVoucher?.createdAt || new Date().toISOString()
      };
      demoVouchers.push(vData);

      // Save entries
      for (const entry of safeNewEntries) {
        const eId = 'demo_e_' + Date.now() + Math.random().toString(36).substring(2, 7);
        demoEntries.push({
          ...entry,
          id: eId,
          voucher_id: id,
          companyId,
          date: vData.v_date,
          created_at: new Date().toISOString()
        });

        if (entry?.ledger_id) {
          const lIndex = demoLedgers.findIndex((l: any) => l.id === entry.ledger_id);
          if (lIndex !== -1) {
            const balanceChange = (Number(entry.debit) || 0) - (Number(entry.credit) || 0);
            demoLedgers[lIndex] = {
              ...demoLedgers[lIndex],
              current_balance: (Number(demoLedgers[lIndex].current_balance) || 0) + balanceChange
            };
          }
        }
      }

      // Save inventory
      if (safeNewInventory.length > 0) {
        const rawDemoGodownStock = this._getDemoData('godown_stock');
        const demoGodownStock = Array.isArray(rawDemoGodownStock) ? rawDemoGodownStock : [];
        let demoGodownTouched = false;
        const vTypeLower = vType.toLowerCase();
        const isPhysicalStock = vTypeLower === 'physical stock';

        for (const inv of safeNewInventory) {
          const invId = 'demo_inv_' + Date.now() + Math.random().toString(36).substring(2, 7);
          const itemIndex = inv?.item_id ? demoItems.findIndex((i: any) => i.id === inv.item_id) : -1;

          if (isPhysicalStock && inv?.item_id) {
            const targetQty = Number(inv.qty) || 0;
            const currentGlobal = itemIndex !== -1 ? (Number(demoItems[itemIndex].current_stock) || 0) : 0;
            let currentGodown = Number(inv.previous_godown_stock ?? inv.current_godown_stock ?? 0) || 0;
            let gsIdx = -1;
            if (inv.godown_id) {
              const gsId = `${inv.godown_id}_${inv.item_id}`;
              gsIdx = demoGodownStock.findIndex((g: any) => g.id === gsId || (g.godown_id === inv.godown_id && g.item_id === inv.item_id));
              if (gsIdx !== -1) {
                currentGodown = Number(demoGodownStock[gsIdx].current_stock) || 0;
              }
            }
            const baseStock = inv.godown_id ? currentGodown : currentGlobal;
            const adjustment = targetQty - baseStock;
            const dir = adjustment >= 0 ? 'Inward' : 'Outward';

            demoInventory.push({
              ...inv,
              id: invId,
              voucher_id: id,
              v_type: vType,
              companyId,
              date: vData.v_date,
              created_at: new Date().toISOString(),
              qty: targetQty,
              adjustment_qty: adjustment,
              movement_type: dir,
              m_type: dir,
              entry_type: dir,
              is_physical_snapshot: true
            });

            if (itemIndex !== -1) {
              demoItems[itemIndex] = {
                ...demoItems[itemIndex],
                current_stock: inv.godown_id ? (currentGlobal + adjustment) : targetQty
              };
            }
            if (inv.godown_id) {
              const gsId = `${inv.godown_id}_${inv.item_id}`;
              if (gsIdx !== -1) {
                demoGodownStock[gsIdx] = { ...demoGodownStock[gsIdx], current_stock: targetQty };
              } else {
                demoGodownStock.push({ id: gsId, godown_id: inv.godown_id, item_id: inv.item_id, companyId, current_stock: targetQty });
              }
              demoGodownTouched = true;
            }
          } else {
            const isOutward = !isPhysicalStock && getMovementType({ ...inv, v_type: inv.v_type || vType }) === 'outward';
            const totalEntryQty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
            const qtyChange = isOutward ? -totalEntryQty : totalEntryQty;
            const dir = isOutward ? 'Outward' : 'Inward';

            demoInventory.push({
              ...inv,
              id: invId,
              voucher_id: id,
              v_type: vType,
              companyId,
              date: vData.v_date,
              created_at: new Date().toISOString(),
              movement_type: dir,
              m_type: dir,
              entry_type: inv.entry_type || dir
            });

            if (itemIndex !== -1) {
              demoItems[itemIndex] = {
                ...demoItems[itemIndex],
                current_stock: (Number(demoItems[itemIndex].current_stock) || 0) + qtyChange
              };
            }
            if (inv?.godown_id && inv?.item_id) {
              const gsId = `${inv.godown_id}_${inv.item_id}`;
              const gsIdx = demoGodownStock.findIndex((g: any) => g.id === gsId || (g.godown_id === inv.godown_id && g.item_id === inv.item_id));
              if (gsIdx !== -1) {
                demoGodownStock[gsIdx] = { ...demoGodownStock[gsIdx], current_stock: (Number(demoGodownStock[gsIdx].current_stock) || 0) + qtyChange };
              } else {
                demoGodownStock.push({ id: gsId, godown_id: inv.godown_id, item_id: inv.item_id, companyId, current_stock: qtyChange });
              }
              demoGodownTouched = true;
            }
          }
        }
        if (demoGodownTouched) {
          this._saveDemoData('godown_stock', demoGodownStock);
        }
      }

      this._saveDemoData('vouchers', demoVouchers);
      this._saveDemoData('voucher_entries', demoEntries);
      this._saveDemoData('inventory_entries', demoInventory);
      this._saveDemoData('ledgers', demoLedgers);
      this._saveDemoData('items', demoItems);

      const newDemoAmount = Number(vData.total_amount || 0);
      const diffDemoAmount = newDemoAmount - oldDemoAmount;

      this.logActivity(
        companyId,
        userId,
        'Voucher Updated',
        `Modified ${vData.v_type || 'Voucher'} #${vData.v_no || vData.serial_no || id} (Before: ${oldDemoAmount}, After: ${newDemoAmount})`,
        'voucher',
        id,
        {
          v_type: vData.v_type,
          voucher_no: vData.v_no || vData.serial_no,
          amount: newDemoAmount,
          before_amount: oldDemoAmount,
          after_amount: newDemoAmount,
          old_amount: oldDemoAmount,
          new_amount: newDemoAmount,
          difference_amount: diffDemoAmount,
          party_name: vData.party_name || '',
          old_party_name: oldDemoVoucher?.party_name || '',
          new_party_name: vData.party_name || oldDemoVoucher?.party_name || '',
          old_date: oldDemoVoucher?.v_date || '',
          new_date: vData.v_date || oldDemoVoucher?.v_date || '',
          old_v_type: oldDemoVoucher?.v_type || vData.v_type,
          new_v_type: vData.v_type,
          old_narration: oldDemoVoucher?.narration || '',
          new_narration: vData.narration || '',
          old_voucher_no: oldDemoVoucher?.v_no || oldDemoVoucher?.serial_no || id,
          new_voucher_no: vData.v_no || vData.serial_no || id
        }
      ).catch(console.warn);

      return { id, ...vData };
    }

    try {
      const oldVoucher = await this.getVoucherById(id, { bypassCache: true });
      if (!oldVoucher) throw new Error('Voucher not found');

      const vType = (cleanVoucherPayload?.v_type || oldVoucher?.v_type || '').toString().trim();
      const companyId = oldVoucher.companyId || cleanVoucherPayload?.companyId;

      if (this.isQuotaExceeded(companyId)) {
        triggerQuotaEvent('vouchers');
        throw new Error(`Database quota exceeded. Write operations are disabled until your quota resets.`);
      }

      const oldExtracted = this._extractVoucherArrays(oldVoucher);
      const safeOldVoucher = {
        ...oldVoucher,
        entries: oldExtracted.entries,
        inventory: oldExtracted.inventory
      };

      const updatedVoucher = {
        ...safeOldVoucher,
        ...cleanVoucherPayload,
        v_date: formatToYMD(cleanVoucherPayload?.v_date || safeOldVoucher.v_date),
        id,
        companyId
      };
      // Track Firestore operations used
      this.trackQuota(companyId, 5, 5);

      // Fetch subcollection entries OUTSIDE runTransaction so no non-transactional getDocs runs inside transaction
      const eQueryOld = companyId
        ? query(collection(db, 'voucher_entries'), where('voucher_id', '==', id), where('companyId', '==', companyId))
        : query(collection(db, 'voucher_entries'), where('voucher_id', '==', id));
      const iQueryOld = companyId
        ? query(collection(db, 'inventory_entries'), where('voucher_id', '==', id), where('companyId', '==', companyId))
        : query(collection(db, 'inventory_entries'), where('voucher_id', '==', id));

      const [eResOld, iResOld] = await Promise.all([getDocsWithStatus(eQueryOld), getDocsWithStatus(iQueryOld)]);
      if (eResOld.queryError || iResOld.queryError) {
        throw new Error('Failed to load existing voucher entries before update; update aborted to protect existing records.');
      }
      const eSnapOld = eResOld.snap;
      const iSnapOld = iResOld.snap;

      if (__guardMissingInventoryWipe && iSnapOld.docs.length > 0 && safeNewInventory.length === 0) {
        throw new Error('INVENTORY_OVERWRITE_BLOCKED: Existing inventory items exist on this voucher but were not loaded. Reload items before updating.');
      }

      const oldEntries = safeOldVoucher.entries.length > 0
        ? safeOldVoucher.entries
        : eSnapOld.docs.map((d: any) => ({ ...(d.data() as any), id: d.id }));
      const oldInventory = safeOldVoucher.inventory.length > 0
        ? safeOldVoucher.inventory
        : iSnapOld.docs.map((d: any) => ({ ...(d.data() as any), id: d.id }));

      safeOldVoucher.entries = oldEntries;
      safeOldVoucher.inventory = oldInventory;

      const res = await runTransaction(db, async (transaction) => {
        // 1. Collect all unique document IDs and perform ALL transaction.get reads first
        const oldLedgerIds = oldEntries.map((e: any) => e?.ledger_id).filter(Boolean);
        const newLedgerIds = safeNewEntries.map((e: any) => e?.ledger_id).filter(Boolean);
        const ledgerIds = Array.from(new Set([...oldLedgerIds, ...newLedgerIds]));

        const oldItemIds = oldInventory.map((i: any) => i?.item_id).filter(Boolean);
        const newItemIds = safeNewInventory.map((i: any) => i?.item_id).filter(Boolean);
        const itemIds = Array.from(new Set([...oldItemIds, ...newItemIds]));

        const vRef = doc(db, 'vouchers', id);
        const reads: Promise<DocumentSnapshot>[] = [transaction.get(vRef)];
        ledgerIds.forEach(lId => reads.push(transaction.get(doc(db, 'ledgers', lId as string))));
        itemIds.forEach(iId => reads.push(transaction.get(doc(db, 'items', iId as string))));

        const godownStockRefsMap: Record<string, { ref: DocumentReference; godown_id: string; item_id: string }> = {};
        [...oldInventory, ...safeNewInventory].forEach((i: any) => {
          if (i?.item_id && i?.godown_id) {
            const key = `${i.godown_id}_${i.item_id}`;
            if (!godownStockRefsMap[key]) {
              const ref = doc(db, 'godown_stock', key);
              godownStockRefsMap[key] = { ref, godown_id: i.godown_id, item_id: i.item_id };
              reads.push(transaction.get(ref));
            }
          }
        });

        const allSnaps = await Promise.all(reads);
        const vSnapTx = allSnaps[0];
        if (!vSnapTx || !vSnapTx.exists()) {
          throw new Error('Voucher not found');
        }
        const snapsCache: Record<string, DocumentSnapshot> = {};
        allSnaps.slice(1).forEach(s => { if (s?.ref?.path) snapsCache[s.ref.path] = s; });

        // 2. Simulate reversals & new applications in memory before issuing coalesced writes
        const ledgerDeltas: Record<string, number> = {};
        for (const entry of oldEntries) {
          if (entry?.ledger_id) {
            const lRef = doc(db, 'ledgers', entry.ledger_id);
            if (snapsCache[lRef.path]?.exists()) {
              const balanceChange = (Number(entry.credit) || 0) - (Number(entry.debit) || 0);
              ledgerDeltas[entry.ledger_id] = (ledgerDeltas[entry.ledger_id] || 0) + balanceChange;
            }
          }
        }
        for (const entry of safeNewEntries) {
          if (entry?.ledger_id) {
            const lRef = doc(db, 'ledgers', entry.ledger_id);
            if (snapsCache[lRef.path]?.exists()) {
              const balanceChange = (Number(entry.debit) || 0) - (Number(entry.credit) || 0);
              ledgerDeltas[entry.ledger_id] = (ledgerDeltas[entry.ledger_id] || 0) + balanceChange;
            }
          }
        }

        const initialItemStock: Record<string, number> = {};
        const simulatedItemStock: Record<string, number> = {};
        const itemRequiresAbsoluteSet: Record<string, boolean> = {};
        itemIds.forEach((itemId: any) => {
          const iRef = doc(db, 'items', itemId);
          const snap = snapsCache[iRef.path];
          const base = snap && snap.exists() ? (Number(snap.data().current_stock) || 0) : 0;
          initialItemStock[itemId] = base;
          simulatedItemStock[itemId] = base;
        });

        const initialGodownStock: Record<string, number> = {};
        const simulatedGodownStock: Record<string, number> = {};
        const godownRequiresAbsoluteSet: Record<string, boolean> = {};
        Object.entries(godownStockRefsMap).forEach(([gsKey, info]) => {
          const snap = snapsCache[info.ref.path];
          const base = snap && snap.exists() ? (Number(snap.data().current_stock) || 0) : 0;
          initialGodownStock[gsKey] = base;
          simulatedGodownStock[gsKey] = base;
        });

        // Reverse old inventory movements (both non-godown and godown Physical Stock)
        const oldTypeLower = (safeOldVoucher.v_type || '').toLowerCase();
        for (const i of oldInventory) {
          if (i?.item_id) {
            const iRef = doc(db, 'items', i.item_id);
            if (snapsCache[iRef.path]?.exists()) {
              let reverseDelta = 0;
              if (oldTypeLower === 'physical stock') {
                reverseDelta = -(Number(i.adjustment_qty) || 0);
              } else {
                const totalQty = (Number(i.qty) || 0) + (Number(i.free_qty) || 0);
                const isInward = getMovementType({ ...i, v_type: i.v_type || safeOldVoucher.v_type }) === 'inward';
                reverseDelta = isInward ? -totalQty : totalQty;
              }
              simulatedItemStock[i.item_id] = (simulatedItemStock[i.item_id] || 0) + reverseDelta;
              if (i.godown_id) {
                const gsKey = `${i.godown_id}_${i.item_id}`;
                simulatedGodownStock[gsKey] = (simulatedGodownStock[gsKey] || 0) + reverseDelta;
              }
            }
          }
        }

        // Delete Old Sub-collection Entries
        eSnapOld.docs.forEach((d: any) => transaction.delete(d.ref));
        iSnapOld.docs.forEach((d: any) => transaction.delete(d.ref));

        // Update Voucher Header
        const reference_no = cleanVoucherPayload?.v_no || '';
        const vDateYMD = formatToYMD(cleanVoucherPayload?.v_date || safeOldVoucher.v_date);
        transaction.update(vRef, cleanData({
          ...cleanVoucherPayload,
          reference_no: reference_no,
          v_no: reference_no,
          v_date: vDateYMD,
          updated_at: serverTimestamp()
        }));

        // Write New Accounting Entries & coalesced Ledger Balance Updates
        for (const entry of safeNewEntries) {
          const eRef = doc(collection(db, 'voucher_entries'));
          transaction.set(eRef, cleanData({
            ...entry,
            voucher_id: id,
            companyId,
            date: vDateYMD,
            created_at: serverTimestamp()
          }));
        }
        Object.entries(ledgerDeltas).forEach(([lId, delta]) => {
          if (delta !== 0) {
            transaction.update(doc(db, 'ledgers', lId), { current_balance: increment(delta) });
          }
        });

        // Apply New Inventory Entries sequentially against post-reversal simulated stock
        const mappedNewInventory: any[] = [];
        const vTypeLower = vType.toLowerCase();
        const isPhysicalStock = vTypeLower === 'physical stock';

        if (safeNewInventory.length > 0) {
          for (const i of safeNewInventory) {
            const invRef = doc(collection(db, 'inventory_entries'));
            const isOutward = !isPhysicalStock && (
              ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower) ||
              ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((i.movement_type || '').toLowerCase()) ||
              ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((i.m_type || '').toLowerCase()) ||
              ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((i.entry_type || '').toLowerCase())
            );

            let movementType = isOutward ? 'Outward' : 'Inward';
            let entryType = i.entry_type || movementType;
            let adjustment_qty = 0;
            const totalEntryQty = (Number(i.qty) || 0) + (Number(i.free_qty) || 0);
            let qtyChange = isOutward ? -totalEntryQty : totalEntryQty;

            if (isPhysicalStock && i.item_id) {
              const itemRef = doc(db, 'items', i.item_id);
              const itemExists = snapsCache[itemRef.path]?.exists();
              const gsKey = i.godown_id ? `${i.godown_id}_${i.item_id}` : '';
              const baseStock = i.godown_id
                ? (simulatedGodownStock[gsKey] || 0)
                : (simulatedItemStock[i.item_id] || 0);

              const targetQty = Number(i.qty) || 0;
              adjustment_qty = targetQty - baseStock;
              movementType = adjustment_qty >= 0 ? 'Inward' : 'Outward';
              entryType = movementType;
              qtyChange = adjustment_qty;

              if (itemExists) {
                simulatedItemStock[i.item_id] = (simulatedItemStock[i.item_id] || 0) + adjustment_qty;
                if (i.godown_id) {
                  simulatedGodownStock[gsKey] = targetQty;
                  godownRequiresAbsoluteSet[gsKey] = true;
                } else {
                  itemRequiresAbsoluteSet[i.item_id] = true;
                }
              }
            } else if (i.item_id) {
              const itemRef = doc(db, 'items', i.item_id);
              if (snapsCache[itemRef.path]?.exists()) {
                simulatedItemStock[i.item_id] = (simulatedItemStock[i.item_id] || 0) + qtyChange;
                if (i.godown_id) {
                  const gsKey = `${i.godown_id}_${i.item_id}`;
                  simulatedGodownStock[gsKey] = (simulatedGodownStock[gsKey] || 0) + qtyChange;
                }
              }
            }

            const finalInvDoc: any = {
              ...i,
              voucher_id: id,
              v_type: vType,
              companyId,
              date: vDateYMD,
              movement_type: movementType,
              m_type: movementType,
              entry_type: entryType,
              adjustment_qty: isPhysicalStock ? adjustment_qty : i.adjustment_qty,
              is_physical_snapshot: isPhysicalStock,
              created_at: serverTimestamp()
            };
            transaction.set(invRef, cleanData(finalInvDoc));
            mappedNewInventory.push({ ...finalInvDoc, id: invRef.id, created_at: new Date() });
          }
        }

        // Issue coalesced writes for items & godowns (so reversal + new physical snapshot never clash)
        itemIds.forEach((itemId: any) => {
          const itemRef = doc(db, 'items', itemId);
          if (!snapsCache[itemRef.path]?.exists()) return;
          if (itemRequiresAbsoluteSet[itemId]) {
            transaction.update(itemRef, { current_stock: simulatedItemStock[itemId] });
          } else {
            const netDelta = (simulatedItemStock[itemId] || 0) - (initialItemStock[itemId] || 0);
            if (netDelta !== 0) {
              transaction.update(itemRef, { current_stock: increment(netDelta) });
            }
          }
        });

        Object.entries(godownStockRefsMap).forEach(([gsKey, info]) => {
          if (godownRequiresAbsoluteSet[gsKey]) {
            transaction.set(info.ref, {
              godown_id: info.godown_id,
              item_id: info.item_id,
              companyId,
              current_stock: simulatedGodownStock[gsKey],
              updatedAt: serverTimestamp()
            }, { merge: true });
          } else {
            const netDelta = (simulatedGodownStock[gsKey] || 0) - (initialGodownStock[gsKey] || 0);
            if (netDelta !== 0) {
              transaction.set(info.ref, {
                godown_id: info.godown_id,
                item_id: info.item_id,
                companyId,
                current_stock: increment(netDelta),
                updatedAt: serverTimestamp()
              }, { merge: true });
            }
          }
        });

        return { success: true, itemIds, mappedNewInventory };
      });

      if (res && res.success) {
        const mappedNewInventory = Array.isArray(res.mappedNewInventory) ? res.mappedNewInventory : [];
        this._patchCachesOnUpdate(companyId, id, safeOldVoucher, updatedVoucher, safeNewEntries, mappedNewInventory);
      }

      const vNo = voucher?.reference_no || voucher?.v_no || voucher?.serial_no || id;
      const oldAmount = Number(safeOldVoucher?.total_amount ?? 0);
      const newAmount = Number(voucher?.total_amount ?? updatedVoucher.total_amount ?? 0);
      const diffAmount = newAmount - oldAmount;

      this.logActivity(
        companyId,
        voucher?.userId || safeOldVoucher?.userId || '',
        'Voucher Updated',
        `Modified ${vType || 'Voucher'} #${vNo} (Before: ${oldAmount}, After: ${newAmount})`,
        'voucher',
        id,
        {
          v_type: vType,
          voucher_no: vNo,
          amount: newAmount,
          before_amount: oldAmount,
          after_amount: newAmount,
          old_amount: oldAmount,
          new_amount: newAmount,
          difference_amount: diffAmount,
          party_name: voucher?.party_name || safeOldVoucher?.party_name || '',
          old_party_name: safeOldVoucher?.party_name || '',
          new_party_name: voucher?.party_name || safeOldVoucher?.party_name || '',
          old_date: safeOldVoucher?.v_date || '',
          new_date: voucher?.v_date || safeOldVoucher?.v_date || '',
          old_v_type: safeOldVoucher?.v_type || vType,
          new_v_type: vType,
          old_narration: safeOldVoucher?.narration || '',
          new_narration: voucher?.narration || '',
          old_voucher_no: safeOldVoucher?.reference_no || safeOldVoucher?.v_no || safeOldVoucher?.serial_no || vNo,
          new_voucher_no: vNo
        }
      ).catch(console.warn);
      return true;
    } catch (err: any) {
      if (err.message && err.message.startsWith('{')) throw err;
      handleFirestoreError(err, OperationType.WRITE, 'vouchers_update_transaction');
    }
  },

  // Ledgers
  async getLedgers(companyId: string, forceRefresh = false): Promise<Ledger[]> {
    const now = Date.now();
    if (!forceRefresh) {
      if (this._ledgersCache[companyId] && (now - this._ledgersCache[companyId].timestamp < this._collectionTTL)) {
        const cached = this._ledgersCache[companyId].data;
        if (Array.isArray(cached) && cached.length > 0) {
          const hasEnrichedGroup = cached.every((l: any) => l.ledger_groups !== undefined);
          if (hasEnrichedGroup) {
            return cached;
          }
        }
      }
      try {
        const local = localStorage.getItem(`col_cache_ledgers_${companyId}`);
        if (local) {
          const parsed = JSON.parse(local);
          if (parsed && Array.isArray(parsed.data) && parsed.data.length > 0 && (now - (parsed.timestamp || 0) < this._collectionTTL)) {
            const hasEnrichedGroup = parsed.data.every((l: any) => l.ledger_groups !== undefined);
            if (hasEnrichedGroup) {
              this._ledgersCache[companyId] = { data: parsed.data, timestamp: parsed.timestamp || now };
              return parsed.data;
            }
          }
        }
      } catch (e) {}
    }

    try {
      console.log('erpService.getLedgers called for companyId:', companyId);
      const [ledgers, groups] = await Promise.all([
        this.getCollection('ledgers', companyId, 5000, forceRefresh),
        this.getLedgerGroups(companyId)
      ]);
      
      const result = ledgers.map(l => {
        const targetGroupId = l.group_id || l.parent_group_id || (l as any).groupId || '';
        const lGroupName = String(l.group_name || '').trim();
        const lowerGName = lGroupName.toLowerCase();
        const lName = String(l.name || '').toLowerCase();

        const group = groups.find(g => 
          (targetGroupId && g.id === targetGroupId) || 
          (g.name && lGroupName && g.name.toLowerCase().trim() === lowerGName) ||
          (targetGroupId === 'g_debtors' && (g.id === 'g_debtors' || g.name.toLowerCase().includes('debtor'))) ||
          (targetGroupId === 'g_creditors' && (g.id === 'g_creditors' || g.name.toLowerCase().includes('creditor'))) ||
          (targetGroupId === 'g_cash' && (g.id === 'g_cash' || g.name.toLowerCase().includes('cash'))) ||
          (targetGroupId === 'g_bank' && (g.id === 'g_bank' || g.name.toLowerCase().includes('bank'))) ||
          (lowerGName.includes('bank') && g.name.toLowerCase().includes('bank')) ||
          (lowerGName.includes('cash') && g.name.toLowerCase().includes('cash'))
        );

        const resolvedGroupName = group?.name || (
          targetGroupId === 'g_debtors' || lowerGName.includes('debtor') ? 'Sundry Debtors' :
          targetGroupId === 'g_creditors' || lowerGName.includes('creditor') ? 'Sundry Creditors' :
          targetGroupId === 'g_cash' || lowerGName.includes('cash') ? 'Cash-in-Hand' :
          targetGroupId === 'g_bank' || lowerGName.includes('bank') || Boolean(l.bank_account_no) || Boolean(l.bank_name) ? 'Bank Accounts' :
          targetGroupId === 'g_sales' || lowerGName.includes('sales') ? 'Sales Accounts' :
          targetGroupId === 'g_purchase' || lowerGName.includes('purchase') ? 'Purchase Accounts' :
          targetGroupId === 'g_indirect_exp' ? 'Indirect Expenses' :
          targetGroupId === 'g_direct_exp' ? 'Direct Expenses' :
          targetGroupId === 'g_capital' ? 'Capital Account' :
          (lGroupName && lGroupName !== 'General Accounts' ? lGroupName : (
            lName.includes('bank') || lName.startsWith('ibbl') ? 'Bank Accounts' :
            lName.includes('cash') ? 'Cash-in-Hand' : 'General Accounts'
          ))
        );

        const resolvedNature = group?.nature || (
          ['Sundry Debtors', 'Bank Accounts', 'Cash-in-Hand', 'Current Assets', 'Fixed Assets'].includes(resolvedGroupName) ? 'Asset' :
          ['Sundry Creditors', 'Current Liabilities', 'Capital Account'].includes(resolvedGroupName) ? 'Liability' :
          ['Direct Expenses', 'Indirect Expenses', 'Purchase Accounts'].includes(resolvedGroupName) ? 'Expense' :
          ['Direct Incomes', 'Indirect Incomes', 'Sales Accounts'].includes(resolvedGroupName) ? 'Income' : 'Asset'
        );

        return {
          ...l,
          group_id: l.group_id || targetGroupId || group?.id || '',
          ledger_groups: group || { id: targetGroupId || group?.id || 'g_general', name: resolvedGroupName, nature: resolvedNature },
          group_name: resolvedGroupName
        };
      });

      this._ledgersCache[companyId] = { data: result, timestamp: now };
      try {
        localStorage.setItem(`col_cache_ledgers_${companyId}`, JSON.stringify({ data: result, timestamp: now }));
      } catch (e) {}
      return result;
    } catch (error) {
      console.error('Error in getLedgers:', error);
      return [];
    }
  },

  async getLedgerById(id: string, forceFresh = false): Promise<Ledger | null> {
    const now = Date.now();
    if (!forceFresh && this._singleLedgerCache[id] && (now - this._singleLedgerCache[id].timestamp < 300000)) { // 5-minute single ledger cache TTL
      return this._singleLedgerCache[id].data;
    }
    if (!forceFresh) {
      // Check in-memory ledgers cache first (0 reads!)
      for (const compId of Object.keys(this._ledgersCache)) {
        const match = this._ledgersCache[compId]?.data?.find((l: any) => l.id === id);
        if (match) {
          this._singleLedgerCache[id] = { data: match, timestamp: now };
          return match;
        }
      }
    }
    try {
      const snap = await getDoc(doc(db, 'ledgers', id));
      if (!snap.exists()) return null;
      const data = { ...(snap.data() as any), id: snap.id } as Ledger;
      this._singleLedgerCache[id] = { data, timestamp: now };
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `ledgers/${id}`);
      return null;
    }
  },

  async checkLedgerTransactions(id: string, companyId: string) {
    try {
      const q = query(
        collection(db, 'voucher_entries'), 
        where('ledger_id', '==', id), 
        where('companyId', '==', companyId),
        limit(1)
      );
      const snap = await getDocs(q);
      return !snap.empty;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'voucher_entries');
      return false;
    }
  },

  async getLedgerGroups(companyId: string): Promise<any[]> {
    const now = Date.now();
    if (this._ledgerGroupsCache[companyId] && (now - this._ledgerGroupsCache[companyId].timestamp < this._collectionTTL)) {
      return this._ledgerGroupsCache[companyId].data;
    }
    try {
      const groups = await this.getCollection('ledger_groups', companyId);
      if (groups.length === 0) {
        const seeded = await this.seedDefaultGroups(companyId);
        const uniqueSeeded = deduplicateByName(seeded);
        this._ledgerGroupsCache[companyId] = { data: uniqueSeeded, timestamp: now };
        return uniqueSeeded;
      }
      const uniqueGroups = deduplicateByName(groups);
      this._ledgerGroupsCache[companyId] = { data: uniqueGroups, timestamp: now };
      return uniqueGroups;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'ledger_groups');
      return [];
    }
  },

  async getVoucherTypes(companyId: string): Promise<any[]> {
    const now = Date.now();
    if (this._voucherTypesCache[companyId] && (now - this._voucherTypesCache[companyId].timestamp < this._collectionTTL)) {
      return this._voucherTypesCache[companyId].data;
    }
    try {
      const types = await this.getCollection('voucher_types', companyId);
      if (types.length === 0) {
        const seeded = await this.seedDefaultVoucherTypes(companyId);
        const uniqueSeeded = deduplicateByName(seeded);
        this._voucherTypesCache[companyId] = { data: uniqueSeeded, timestamp: now };
        return uniqueSeeded;
      }
      const uniqueTypes = deduplicateByName(types);
      this._voucherTypesCache[companyId] = { data: uniqueTypes, timestamp: now };
      return uniqueTypes;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'voucher_types');
      return [];
    }
  },

  async seedDefaultVoucherTypes(companyId: string) {
    if (!companyId) return [];
    const defaults = [
      { name: 'Sales', base_type: 'Sales' },
      { name: 'Purchase', base_type: 'Purchase' },
      { name: 'Payment', base_type: 'Payment' },
      { name: 'Receipt', base_type: 'Receipt' },
      { name: 'Contra', base_type: 'Contra' },
      { name: 'Journal', base_type: 'Journal' },
      { name: 'Credit Note', base_type: 'Credit Note' },
      { name: 'Debit Note', base_type: 'Debit Note' }
    ];
    const cachedSnap = this.getCachedCollectionSnapshot('voucher_types', companyId);
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline || isResourceExhaustedCooldownActive()) {
      return cachedSnap ? deduplicateByName(cachedSnap) : [];
    }
    try {
      const existingRes = await getDocsWithStatus(query(
        collection(db, 'voucher_types'),
        where('companyId', '==', companyId),
        limit(100)
      ));
      if (existingRes.queryError) {
        return cachedSnap ? deduplicateByName(cachedSnap) : [];
      }
      const existingDocs = existingRes.snap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id }));
      if (!existingRes.fromCache) {
        this.trackQuota(companyId, existingRes.snap.size || 1, 0);
      }
      if (existingRes.fromCache && existingDocs.length === 0) {
        return cachedSnap ? deduplicateByName(cachedSnap) : [];
      }

      const existingNames = new Set(existingDocs.map((d: any) => (d.name || '').trim().toLowerCase()));
      const batch = writeBatch(db);
      const results: any[] = [];
      for (const v of defaults) {
        if (existingNames.has(v.name.trim().toLowerCase())) {
          continue;
        }
        const ref = doc(collection(db, 'voucher_types'));
        const data = cleanData({ ...v, id: ref.id, companyId });
        batch.set(ref, data);
        results.push(data);
      }
      if (results.length > 0) {
        await batch.commit();
        this.trackQuota(companyId, 0, results.length);
      }
      const combined = deduplicateByName([...existingDocs, ...results]);
      const ts = Date.now();
      this._voucherTypesCache[companyId] = { data: combined, timestamp: ts };
      try {
        localStorage.setItem(`col_cache_voucher_types_${companyId}`, JSON.stringify({ data: combined, timestamp: ts }));
      } catch {}
      this._emitCacheUpdated('voucher_types', companyId);
      return combined;
    } catch (e) {
      console.warn('Error in seedDefaultVoucherTypes:', e);
      return cachedSnap ? deduplicateByName(cachedSnap) : [];
    }
  },

  async getStockGroups(companyId: string): Promise<any[]> {
    const now = Date.now();
    if (this._stockGroupsCache[companyId] && (now - this._stockGroupsCache[companyId].timestamp < this._collectionTTL)) {
      return this._stockGroupsCache[companyId].data;
    }
    const result = await this.getCollection('stock_groups', companyId);
    const unique = deduplicateByName(result);
    this._stockGroupsCache[companyId] = { data: unique, timestamp: now };
    return unique;
  },

  async getStockCategories(companyId: string): Promise<any[]> {
    const now = Date.now();
    if (this._stockCategoriesCache[companyId] && (now - this._stockCategoriesCache[companyId].timestamp < this._collectionTTL)) {
      return this._stockCategoriesCache[companyId].data;
    }
    const result = await this.getCollection('stock_categories', companyId);
    const unique = deduplicateByName(result);
    this._stockCategoriesCache[companyId] = { data: unique, timestamp: now };
    return unique;
  },

  async getEmployeeGroups(companyId: string, forceRefresh = false): Promise<any[]> {
    const now = Date.now();
    if (!forceRefresh && this._employeeGroupsCache[companyId] && (now - this._employeeGroupsCache[companyId].timestamp < this._collectionTTL)) {
      return this._employeeGroupsCache[companyId].data;
    }
    const result = await this.getCollection('employee_groups', companyId, 5000, forceRefresh);
    const unique = deduplicateByName(result);
    this._employeeGroupsCache[companyId] = { data: unique, timestamp: now };
    return unique;
  },

  async getEmployeeCategories(companyId: string, forceRefresh = false): Promise<any[]> {
    const now = Date.now();
    if (!forceRefresh && this._employeeCategoriesCache[companyId] && (now - this._employeeCategoriesCache[companyId].timestamp < this._collectionTTL)) {
      return this._employeeCategoriesCache[companyId].data;
    }
    const result = await this.getCollection('employee_categories', companyId, 5000, forceRefresh);
    const unique = deduplicateByName(result);
    this._employeeCategoriesCache[companyId] = { data: unique, timestamp: now };
    return unique;
  },

  async getAttendanceTypes(companyId: string, forceRefresh = false): Promise<any[]> {
    const now = Date.now();
    if (!forceRefresh && this._attendanceTypesCache[companyId] && (now - this._attendanceTypesCache[companyId].timestamp < this._collectionTTL)) {
      return this._attendanceTypesCache[companyId].data;
    }
    const result = await this.getCollection('attendance_types', companyId, 5000, forceRefresh);
    const unique = deduplicateByName(result);
    this._attendanceTypesCache[companyId] = { data: unique, timestamp: now };
    return unique;
  },

  async updateLedgerGroup(id: string, group: any, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoUpdate('ledger_groups', id, group);
      }
      const ref = doc(db, 'ledger_groups', id);
      let resolvedCompanyId = companyId || group?.companyId;
      let existingGroup: any = null;

      if (resolvedCompanyId) {
        const memGroups = this._ledgerGroupsCache[resolvedCompanyId]?.data;
        if (Array.isArray(memGroups)) {
          existingGroup = memGroups.find((g: any) => g.id === id) || null;
        }
        if (!existingGroup) {
          try {
            const rawGroups = localStorage.getItem(`col_cache_ledger_groups_${resolvedCompanyId}`);
            if (rawGroups) {
              const parsedGroups = JSON.parse(rawGroups);
              if (parsedGroups && Array.isArray(parsedGroups.data)) {
                existingGroup = parsedGroups.data.find((g: any) => g.id === id) || null;
              }
            }
          } catch {}
        }
      }

      if (!resolvedCompanyId || (!existingGroup && (!group?.name || !group?.nature))) {
        const snap = await getDoc(ref);
        existingGroup = snap.exists() ? snap.data() : existingGroup || {};
        resolvedCompanyId = existingGroup.companyId || resolvedCompanyId;
      } else if (!existingGroup) {
        existingGroup = {};
      }

      const cleanedGroup = cleanData(group);
      await updateDoc(ref, cleanedGroup);
      if (resolvedCompanyId) {
        this._updateCachedCollection('ledger_groups', resolvedCompanyId, { id, ...cleanedGroup }, 'update');
        // Propagate group name/nature updates to cached ledgers at zero Firestore reads
        const nextGroupName = cleanedGroup.name || existingGroup.name;
        const nextNature = cleanedGroup.nature || existingGroup.nature;
        if (nextGroupName || nextNature) {
          let ledgersBase: any[] | null = this._ledgersCache[resolvedCompanyId]?.data?.length ? this._ledgersCache[resolvedCompanyId].data : null;
          if (!ledgersBase) {
            try {
              const raw = localStorage.getItem(`col_cache_ledgers_${resolvedCompanyId}`);
              if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && Array.isArray(parsed.data)) ledgersBase = parsed.data;
              }
            } catch {}
          }
          if (ledgersBase) {
            let changed = false;
            const updatedLedgers = ledgersBase.map((l: any) => {
              if (l.group_id === id || l.ledger_groups?.id === id) {
                changed = true;
                const patched = {
                  ...l,
                  group_name: nextGroupName || l.group_name,
                  ledger_groups: {
                    ...(l.ledger_groups || { id }),
                    id,
                    name: nextGroupName || l.ledger_groups?.name || l.group_name,
                    nature: nextNature || l.ledger_groups?.nature || 'Asset'
                  }
                };
                if (this._singleLedgerCache[l.id]) {
                  this._singleLedgerCache[l.id] = { data: patched, timestamp: Date.now() };
                }
                return patched;
              }
              return l;
            });
            if (changed) {
              const ts = Date.now();
              const entry = { data: updatedLedgers, timestamp: ts };
              this._ledgersCache[resolvedCompanyId] = entry;
              this._genericCollectionsCache[`ledgers_${resolvedCompanyId}`] = entry;
              try {
                localStorage.setItem(`col_cache_ledgers_${resolvedCompanyId}`, JSON.stringify(entry));
              } catch {}
              this._emitCacheUpdated('ledgers', resolvedCompanyId);
            }
          }
        }
      }
      return { id, ...cleanedGroup };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `ledger_groups/${id}`);
    }
  },

  async updateVoucherType(id: string, type: any, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoUpdate('voucher_types', id, type);
      }
      const ref = doc(db, 'voucher_types', id);
      let resolvedCompanyId = companyId || type?.companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      const cleaned = cleanData(type);
      await updateDoc(ref, cleaned);
      if (resolvedCompanyId) {
        this._updateCachedCollection('voucher_types', resolvedCompanyId, { id, ...cleaned }, 'update');
      }
      return { id, ...cleaned };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `voucher_types/${id}`);
    }
  },

  async deleteVoucherType(id: string, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoDelete('voucher_types', id);
      }
      const ref = doc(db, 'voucher_types', id);
      let resolvedCompanyId = companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      await deleteDoc(ref);
      if (resolvedCompanyId) {
        this._updateCachedCollection('voucher_types', resolvedCompanyId, { id }, 'delete');
        this._adjustCollectionCountCache('voucher_types', resolvedCompanyId, -1);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `voucher_types/${id}`);
    }
  },

  async deleteLedgerGroup(id: string, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoDelete('ledger_groups', id);
      }
      const ref = doc(db, 'ledger_groups', id);
      let resolvedCompanyId = companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      await deleteDoc(ref);
      if (resolvedCompanyId) {
        this._updateCachedCollection('ledger_groups', resolvedCompanyId, { id }, 'delete');
        this._adjustCollectionCountCache('ledger_groups', resolvedCompanyId, -1);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `ledger_groups/${id}`);
    }
  },

  async updateStockCategory(id: string, category: any, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoUpdate('stock_categories', id, category);
      }
      const ref = doc(db, 'stock_categories', id);
      let resolvedCompanyId = companyId || category?.companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      const cleaned = cleanData(category);
      await updateDoc(ref, cleaned);
      if (resolvedCompanyId) {
        this._updateCachedCollection('stock_categories', resolvedCompanyId, { id, ...cleaned }, 'update');
      }
      return { id, ...cleaned };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stock_categories/${id}`);
    }
  },

  async deleteStockCategory(id: string, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoDelete('stock_categories', id);
      }
      const ref = doc(db, 'stock_categories', id);
      let resolvedCompanyId = companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      await deleteDoc(ref);
      if (resolvedCompanyId) {
        this._updateCachedCollection('stock_categories', resolvedCompanyId, { id }, 'delete');
        this._adjustCollectionCountCache('stock_categories', resolvedCompanyId, -1);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `stock_categories/${id}`);
    }
  },

  async updateEmployeeGroup(id: string, group: any, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoUpdate('employee_groups', id, group);
      }
      const ref = doc(db, 'employee_groups', id);
      let resolvedCompanyId = companyId || group?.companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      const cleaned = cleanData(group);
      await updateDoc(ref, cleaned);
      if (resolvedCompanyId) {
        this._updateCachedCollection('employee_groups', resolvedCompanyId, { id, ...cleaned }, 'update');
      }
      return { id, ...cleaned };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `employee_groups/${id}`);
    }
  },

  async deleteEmployeeGroup(id: string, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoDelete('employee_groups', id);
      }
      const ref = doc(db, 'employee_groups', id);
      let resolvedCompanyId = companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      await deleteDoc(ref);
      if (resolvedCompanyId) {
        this._updateCachedCollection('employee_groups', resolvedCompanyId, { id }, 'delete');
        this._adjustCollectionCountCache('employee_groups', resolvedCompanyId, -1);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `employee_groups/${id}`);
    }
  },

  async updateUnit(id: string, unit: any, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoUpdate('units', id, unit);
      }
      const ref = doc(db, 'units', id);
      let resolvedCompanyId = companyId || unit?.companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      const cleaned = cleanData(unit);
      await updateDoc(ref, cleaned);
      if (resolvedCompanyId) {
        this._updateCachedCollection('units', resolvedCompanyId, { id, ...cleaned }, 'update');
      }
      return { id, ...cleaned };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `units/${id}`);
    }
  },

  async deleteUnit(id: string, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoDelete('units', id);
      }
      const ref = doc(db, 'units', id);
      let resolvedCompanyId = companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      await deleteDoc(ref);
      if (resolvedCompanyId) {
        this._updateCachedCollection('units', resolvedCompanyId, { id }, 'delete');
        this._adjustCollectionCountCache('units', resolvedCompanyId, -1);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `units/${id}`);
    }
  },

  async checkDuplicate(colName: string, companyId: string, field: string, value: string) {
    if (!value || !companyId) return false;
    try {
      const valLower = value.toString().trim().toLowerCase();
      // 1. Check in local collection cache first
      let cachedList: any[] | null = null;
      if (colName === 'ledgers' && this._ledgersCache[companyId]) cachedList = this._ledgersCache[companyId].data;
      else if (colName === 'items' && this._itemsCache[companyId]) cachedList = this._itemsCache[companyId].data;
      else if (colName === 'godowns' && this._godownsCache[companyId]) cachedList = this._godownsCache[companyId].data;
      else if (colName === 'units' && this._unitsCache[companyId]) cachedList = this._unitsCache[companyId].data;
      else if (colName === 'ledger_groups' && this._ledgerGroupsCache[companyId]) cachedList = this._ledgerGroupsCache[companyId].data;
      else if (colName === 'voucher_types' && this._voucherTypesCache[companyId]) cachedList = this._voucherTypesCache[companyId].data;
      else if (colName === 'stock_groups' && this._stockGroupsCache[companyId]) cachedList = this._stockGroupsCache[companyId].data;
      else if (colName === 'stock_categories' && this._stockCategoriesCache[companyId]) cachedList = this._stockCategoriesCache[companyId].data;
      else if (colName === 'employee_groups' && this._employeeGroupsCache[companyId]) cachedList = this._employeeGroupsCache[companyId].data;
      else if (colName === 'employee_categories' && this._employeeCategoriesCache[companyId]) cachedList = this._employeeCategoriesCache[companyId].data;
      else if (colName === 'attendance_types' && this._attendanceTypesCache[companyId]) cachedList = this._attendanceTypesCache[companyId].data;
      else if (colName === 'pay_heads' && this._genericCollectionsCache[`pay_heads_${companyId}`]) cachedList = this._genericCollectionsCache[`pay_heads_${companyId}`].data;
      else if (colName === 'employees' && this._employeesCache[companyId]) cachedList = this._employeesCache[companyId].data;

      if (!cachedList) {
        try {
          const str = localStorage.getItem(`col_cache_${colName}_${companyId}`);
          if (str) {
            const parsed = JSON.parse(str);
            if (parsed && Array.isArray(parsed.data)) {
              cachedList = parsed.data;
            }
          }
        } catch (e) {}
      }

      if (cachedList && Array.isArray(cachedList) && cachedList.length > 0) {
        return cachedList.some(item => (item[field] || '').toString().trim().toLowerCase() === valLower);
      }

      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        const demoList = this._getDemoData(colName).filter((item: any) => !item.companyId || item.companyId === companyId);
        return demoList.some((item: any) => (item[field] || '').toString().trim().toLowerCase() === valLower);
      }

      if (!this.canQueryNetwork() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        return false;
      }

      const q = query(
        collection(db, colName),
        where('companyId', '==', companyId),
        limit(500)
      );
      const snap = await getDocs(q);
      this.trackQuota(companyId, Math.max(1, snap.size), 0, 0);
      return snap.docs.some(d => (d.data()?.[field] || '').toString().trim().toLowerCase() === valLower);
    } catch (error) {
      console.error(`Error checking duplicate in ${colName}:`, error);
      return false;
    }
  },

  async findAndCleanExactDuplicateMasters(
    companyId: string,
    colName: string,
    options?: { dryRun?: boolean }
  ): Promise<{
    scanned: number;
    duplicateGroups: number;
    removed: number;
    skippedInUse: number;
    dryRun: boolean;
    details: Array<{ normalizedName: string; keptId: string; duplicateIds: string[]; removedIds: string[]; skippedIds: string[] }>;
  }> {
    const dryRun = options?.dryRun ?? true;
    const empty = { scanned: 0, duplicateGroups: 0, removed: 0, skippedInUse: 0, dryRun, details: [] as Array<{ normalizedName: string; keptId: string; duplicateIds: string[]; removedIds: string[]; skippedIds: string[] }> };
    const allowed = new Set([
      'units',
      'godowns',
      'stock_groups',
      'stock_categories',
      'employee_groups',
      'employee_categories',
      'ledger_groups',
      'voucher_types',
      'attendance_types',
      'pay_heads',
    ]);
    if (!companyId || !allowed.has(colName)) return empty;
    const isDemo = localStorage.getItem('erp_is_demo_mode') === 'true';
    if (!isDemo && (!this.canQueryNetwork() || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
      return empty;
    }

    try {
      let records: any[] = [];
      if (isDemo) {
        records = this._getDemoData(colName).filter((r: any) => !r.companyId || r.companyId === companyId);
      } else {
        const snap = await getDocs(query(collection(db, colName), where('companyId', '==', companyId), limit(500)));
        this.trackQuota(companyId, Math.max(1, snap.size), 0, 0);
        records = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }

      const groups = new Map<string, any[]>();
      for (const rec of records) {
        const norm = String(rec?.name || '').trim().toLowerCase();
        if (!norm || !rec?.id) continue;
        const arr = groups.get(norm) || [];
        arr.push(rec);
        groups.set(norm, arr);
      }

      const dupEntries = Array.from(groups.entries()).filter(([, list]) => list.length > 1);
      if (dupEntries.length === 0) {
        return { ...empty, scanned: records.length };
      }

      // Collect referenced IDs for safety before any deletion
      const usedIds = new Set<string>();
      const collectUsedIds = (rows: any[], fields: string[]) => {
        for (const r of rows) {
          for (const f of fields) {
            const v = r?.[f];
            if (typeof v === 'string' && v.trim()) usedIds.add(v.trim());
          }
          if (Array.isArray(r?.opening_godowns)) {
            r.opening_godowns.forEach((og: any) => {
              const gid =
                typeof og === 'string'
                  ? og.trim()
                  : typeof og?.godown_id === 'string'
                    ? og.godown_id.trim()
                    : '';
              if (gid) usedIds.add(gid);
            });
          } else if (r?.opening_godowns && typeof r.opening_godowns === 'object') {
            Object.keys(r.opening_godowns).forEach((k) => k && usedIds.add(k));
          }
        }
      };

      let refCheckOk = true;
      try {
        if (colName === 'units' || colName === 'stock_groups' || colName === 'stock_categories' || colName === 'godowns') {
          const itemsList = await this.getItems(companyId);
          if (!Array.isArray(itemsList)) refCheckOk = false;
          else if (colName === 'units') collectUsedIds(itemsList, ['unit_id', 'alt_unit_id', 'alternate_unit_id']);
          else if (colName === 'stock_groups') collectUsedIds(itemsList, ['stock_group_id', 'group_id']);
          else if (colName === 'stock_categories') collectUsedIds(itemsList, ['category_id', 'stock_category_id']);
          else if (colName === 'godowns') collectUsedIds(itemsList, ['godown_id', 'default_godown_id']);
        } else if (colName === 'ledger_groups') {
          const ledgersList = await this.getLedgers(companyId);
          if (!Array.isArray(ledgersList)) refCheckOk = false;
          else collectUsedIds(ledgersList, ['group_id']);
        } else {
          // Reference checks are not yet implemented for employee_groups, employee_categories,
          // voucher_types, attendance_types, and pay_heads — block deletion for safety.
          refCheckOk = false;
        }
      } catch {
        refCheckOk = false;
      }

      const scoreRecord = (r: any) =>
        Object.values(r || {}).filter((v) => v !== null && v !== undefined && String(v).trim() !== '').length;

      const details: Array<{ normalizedName: string; keptId: string; duplicateIds: string[]; removedIds: string[]; skippedIds: string[] }> = [];
      let removed = 0;
      let skippedInUse = 0;
      const deletedSet = new Set<string>();

      for (const [norm, list] of dupEntries) {
        const sorted = [...list].sort((a, b) => {
          const aUsed = usedIds.has(a.id) ? 1 : 0;
          const bUsed = usedIds.has(b.id) ? 1 : 0;
          if (aUsed !== bUsed) return bUsed - aUsed;
          const aTime = String(a.created_at || a.createdAt || '');
          const bTime = String(b.created_at || b.createdAt || '');
          if (aTime && bTime && aTime !== bTime) return aTime.localeCompare(bTime);
          const scoreDiff = scoreRecord(b) - scoreRecord(a);
          if (scoreDiff !== 0) return scoreDiff;
          return String(a.id).localeCompare(String(b.id));
        });

        const canonical = sorted[0];
        const extras = sorted.slice(1);
        const removedIds: string[] = [];
        const skippedIds: string[] = [];

        for (const dup of extras) {
          const dupNorm = String(dup?.name || '').trim().toLowerCase();
          if (dupNorm !== norm || dup.id === canonical.id || !refCheckOk || usedIds.has(dup.id)) {
            skippedIds.push(dup.id);
            skippedInUse += 1;
            continue;
          }
          if (!dryRun) {
            if (isDemo) {
              this._demoDelete(colName, dup.id);
            } else {
              await deleteDoc(doc(db, colName, dup.id));
              this.trackQuota(companyId, 0, 0, 1);
            }
            deletedSet.add(dup.id);
          }
          removedIds.push(dup.id);
          removed += 1;
        }

        details.push({
          normalizedName: norm,
          keptId: canonical.id,
          duplicateIds: extras.map((e) => e.id),
          removedIds,
          skippedIds,
        });
      }

      if (!dryRun && deletedSet.size > 0) {
        deletedSet.forEach((deletedId) => {
          this._updateCachedCollection(colName, companyId, { id: deletedId }, 'delete');
        });
        this._adjustCollectionCountCache(colName, companyId, -deletedSet.size);
      }

      return {
        scanned: records.length,
        duplicateGroups: dupEntries.length,
        removed,
        skippedInUse,
        dryRun,
        details,
      };
    } catch (error) {
      console.error(`Error cleaning duplicate masters in ${colName}:`, error);
      return empty;
    }
  },

  async createLedgerGroup(companyId: string, group: any) {
    try {
      const isDuplicate = await this.checkDuplicate('ledger_groups', companyId, 'name', group.name);
      if (isDuplicate) throw new Error(`Ledger Group "${group.name}" already exists.`);
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoCreate('ledger_groups', { ...group, companyId });
      }

      const ref = doc(collection(db, 'ledger_groups'));
      const data = cleanData({ ...group, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('ledger_groups', companyId, data, 'add');
      this._adjustCollectionCountCache('ledger_groups', companyId, 1);
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'ledger_groups');
    }
  },

  async createVoucherType(companyId: string, type: any) {
    try {
      const isDuplicate = await this.checkDuplicate('voucher_types', companyId, 'name', type.name);
      if (isDuplicate) throw new Error(`Voucher Type "${type.name}" already exists.`);
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoCreate('voucher_types', { ...type, companyId });
      }

      const ref = doc(collection(db, 'voucher_types'));
      const data = cleanData({ ...type, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('voucher_types', companyId, data, 'add');
      this._adjustCollectionCountCache('voucher_types', companyId, 1);
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'voucher_types');
    }
  },

  async createStockGroup(companyId: string, group: any) {
    try {
      const isDuplicate = await this.checkDuplicate('stock_groups', companyId, 'name', group.name);
      if (isDuplicate) throw new Error(`Stock Group "${group.name}" already exists.`);
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoCreate('stock_groups', { ...group, companyId });
      }

      const ref = doc(collection(db, 'stock_groups'));
      const data = cleanData({ ...group, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('stock_groups', companyId, data, 'add');
      this._adjustCollectionCountCache('stock_groups', companyId, 1);
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'stock_groups');
    }
  },

  async updateStockGroup(id: string, group: any, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoUpdate('stock_groups', id, group);
      }
      const ref = doc(db, 'stock_groups', id);
      let resolvedCompanyId = companyId || group?.companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      const cleaned = cleanData(group);
      await updateDoc(ref, cleaned);
      if (resolvedCompanyId) {
        this._updateCachedCollection('stock_groups', resolvedCompanyId, { id, ...cleaned }, 'update');
      }
      return { id, ...cleaned };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stock_groups/${id}`);
    }
  },

  async deleteStockGroup(id: string, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoDelete('stock_groups', id);
      }
      const ref = doc(db, 'stock_groups', id);
      let resolvedCompanyId = companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      await deleteDoc(ref);
      if (resolvedCompanyId) {
        this._updateCachedCollection('stock_groups', resolvedCompanyId, { id }, 'delete');
        this._adjustCollectionCountCache('stock_groups', resolvedCompanyId, -1);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `stock_groups/${id}`);
    }
  },

  async createStockCategory(companyId: string, category: any) {
    try {
      const isDuplicate = await this.checkDuplicate('stock_categories', companyId, 'name', category.name);
      if (isDuplicate) throw new Error(`Stock Category "${category.name}" already exists.`);
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoCreate('stock_categories', { ...category, companyId });
      }

      const ref = doc(collection(db, 'stock_categories'));
      const data = cleanData({ ...category, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('stock_categories', companyId, data, 'add');
      this._adjustCollectionCountCache('stock_categories', companyId, 1);
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'stock_categories');
    }
  },

  async createEmployeeGroup(companyId: string, group: any) {
    try {
      const isDuplicate = await this.checkDuplicate('employee_groups', companyId, 'name', group.name);
      if (isDuplicate) throw new Error(`Employee Group "${group.name}" already exists.`);
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoCreate('employee_groups', { ...group, companyId });
      }

      const ref = doc(collection(db, 'employee_groups'));
      const data = cleanData({ ...group, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('employee_groups', companyId, data, 'add');
      this._adjustCollectionCountCache('employee_groups', companyId, 1);
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'employee_groups');
    }
  },

  async createEmployeeCategory(companyId: string, category: any) {
    try {
      const isDuplicate = await this.checkDuplicate('employee_categories', companyId, 'name', category.name);
      if (isDuplicate) throw new Error(`Employee Category "${category.name}" already exists.`);
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoCreate('employee_categories', { ...category, companyId });
      }

      const ref = doc(collection(db, 'employee_categories'));
      const data = cleanData({ ...category, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('employee_categories', companyId, data, 'add');
      this._adjustCollectionCountCache('employee_categories', companyId, 1);
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'employee_categories');
    }
  },

  async updateEmployeeCategory(id: string, category: any, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoUpdate('employee_categories', id, category);
      }
      const ref = doc(db, 'employee_categories', id);
      let resolvedCompanyId = companyId || category?.companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      const cleaned = cleanData(category);
      await updateDoc(ref, cleaned);
      if (resolvedCompanyId) {
        this._updateCachedCollection('employee_categories', resolvedCompanyId, { id, ...cleaned }, 'update');
      }
      return { id, ...cleaned };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `employee_categories/${id}`);
    }
  },

  async deleteEmployeeCategory(id: string, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoDelete('employee_categories', id);
      }
      const ref = doc(db, 'employee_categories', id);
      let resolvedCompanyId = companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      await deleteDoc(ref);
      if (resolvedCompanyId) {
        this._updateCachedCollection('employee_categories', resolvedCompanyId, { id }, 'delete');
        this._adjustCollectionCountCache('employee_categories', resolvedCompanyId, -1);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `employee_categories/${id}`);
    }
  },

  async createAttendanceType(companyId: string, attType: any) {
    try {
      const isDuplicate = await this.checkDuplicate('attendance_types', companyId, 'name', attType.name);
      if (isDuplicate) throw new Error(`Attendance Type "${attType.name}" already exists.`);
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoCreate('attendance_types', { ...attType, companyId });
      }

      const ref = doc(collection(db, 'attendance_types'));
      const data = cleanData({ ...attType, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('attendance_types', companyId, data, 'add');
      this._adjustCollectionCountCache('attendance_types', companyId, 1);
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'attendance_types');
    }
  },

  async updateAttendanceType(id: string, attType: any, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoUpdate('attendance_types', id, attType);
      }
      const ref = doc(db, 'attendance_types', id);
      let resolvedCompanyId = companyId || attType?.companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      const cleaned = cleanData(attType);
      await updateDoc(ref, cleaned);
      if (resolvedCompanyId) {
        this._updateCachedCollection('attendance_types', resolvedCompanyId, { id, ...cleaned }, 'update');
      }
      return { id, ...cleaned };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `attendance_types/${id}`);
    }
  },

  async deleteAttendanceType(id: string, companyId?: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoDelete('attendance_types', id);
      }
      const ref = doc(db, 'attendance_types', id);
      let resolvedCompanyId = companyId;
      if (!resolvedCompanyId) {
        const snap = await getDoc(ref);
        resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
      }
      await deleteDoc(ref);
      if (resolvedCompanyId) {
        this._updateCachedCollection('attendance_types', resolvedCompanyId, { id }, 'delete');
        this._adjustCollectionCountCache('attendance_types', resolvedCompanyId, -1);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `attendance_types/${id}`);
    }
  },

  async createUnit(companyId: string, unit: any) {
    try {
      const trimmedName = String(unit?.name || '').trim();
      if (!trimmedName) throw new Error('Unit name is required.');
      const normalizedUnit = { ...unit, name: trimmedName };
      const isDuplicate = await this.checkDuplicate('units', companyId, 'name', trimmedName);
      if (isDuplicate) throw new Error(`Unit "${trimmedName}" already exists.`);
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return this._demoCreate('units', { ...normalizedUnit, companyId });
      }

      const ref = doc(collection(db, 'units'));
      const data = cleanData({ ...normalizedUnit, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('units', companyId, data, 'add');
      this._adjustCollectionCountCache('units', companyId, 1);
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'units');
    }
  },

  async seedDefaultGroups(companyId: string) {
    if (!companyId) return [];
    const defaultGroups = [
      { name: 'Bank Accounts', nature: 'Asset' },
      { name: 'Cash-in-Hand', nature: 'Asset' },
      { name: 'Current Assets', nature: 'Asset' },
      { name: 'Current Liabilities', nature: 'Liability' },
      { name: 'Direct Expenses', nature: 'Expense' },
      { name: 'Direct Incomes', nature: 'Income' },
      { name: 'Fixed Assets', nature: 'Asset' },
      { name: 'Indirect Expenses', nature: 'Expense' },
      { name: 'Indirect Incomes', nature: 'Income' },
      { name: 'Purchase Accounts', nature: 'Expense' },
      { name: 'Sales Accounts', nature: 'Income' },
      { name: 'Sundry Creditors', nature: 'Liability' },
      { name: 'Sundry Debtors', nature: 'Asset' },
      { name: 'Capital Account', nature: 'Liability' }
    ];
    const cachedSnap = this.getCachedCollectionSnapshot('ledger_groups', companyId);
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline || isResourceExhaustedCooldownActive()) {
      return cachedSnap ? deduplicateByName(cachedSnap) : [];
    }

    try {
      const existingRes = await getDocsWithStatus(query(
        collection(db, 'ledger_groups'),
        where('companyId', '==', companyId),
        limit(100)
      ));
      if (existingRes.queryError) {
        return cachedSnap ? deduplicateByName(cachedSnap) : [];
      }
      const existingDocs = existingRes.snap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id }));
      if (!existingRes.fromCache) {
        this.trackQuota(companyId, existingRes.snap.size || 1, 0);
      }
      if (existingRes.fromCache && existingDocs.length === 0) {
        return cachedSnap ? deduplicateByName(cachedSnap) : [];
      }
      const existingNames = new Set(existingDocs.map((d: any) => (d.name || '').trim().toLowerCase()));

      const batch = writeBatch(db);
      const results: any[] = [];
      for (const g of defaultGroups) {
        if (existingNames.has(g.name.trim().toLowerCase())) {
          continue;
        }
        const ref = doc(collection(db, 'ledger_groups'));
        const data = cleanData({ ...g, id: ref.id, companyId });
        batch.set(ref, data);
        results.push(data);
      }
      if (results.length > 0) {
        await batch.commit();
        this.trackQuota(companyId, 0, results.length);
      }
      const combined = deduplicateByName([...existingDocs, ...results]);
      const ts = Date.now();
      this._ledgerGroupsCache[companyId] = { data: combined, timestamp: ts };
      try {
        localStorage.setItem(`col_cache_ledger_groups_${companyId}`, JSON.stringify({ data: combined, timestamp: ts }));
      } catch {}
      this._emitCacheUpdated('ledger_groups', companyId);
      return combined;
    } catch (e) {
      console.warn('Error in seedDefaultGroups:', e);
      return cachedSnap ? deduplicateByName(cachedSnap) : [];
    }
  },

  async createLedger(companyId: string, ledger: any) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const ledgers = this._getDemoData('ledgers');
      const isDuplicate = ledgers.some((l: any) => l.name.toLowerCase() === ledger.name.toLowerCase() && l.companyId === companyId);
      if (isDuplicate) throw new Error(`Ledger "${ledger.name}" already exists.`);

      const groupName = ledger.group_name || 'General Accounts';
      const newLedger = {
        ...ledger,
        id: 'demo_ledger_' + Date.now() + Math.random().toString(36).substring(2, 7),
        companyId,
        group_name: groupName,
        ledger_groups: ledger.ledger_groups || {
          id: ledger.group_id || ledger.parent_group_id || 'g_general',
          name: groupName,
          nature: ledger.nature || 'Asset'
        },
        opening_balance: Number(ledger.opening_balance) || 0,
        current_balance: Number(ledger.opening_balance) || 0,
        createdAt: new Date().toISOString()
      };
      ledgers.push(newLedger);
      this._saveDemoData('ledgers', ledgers);
      this._emitCacheUpdated('ledgers', companyId);
      return newLedger;
    }
    if (this.isQuotaExceeded(companyId)) {
      triggerQuotaEvent('ledgers');
      throw new Error(`Database quota exceeded. Write operations are disabled until your quota resets or is increased by Founder.`);
    }
    try {
      const isDuplicate = await this.checkDuplicate('ledgers', companyId, 'name', ledger.name);
      if (isDuplicate) throw new Error(`Ledger "${ledger.name}" already exists.`);

      const ref = doc(collection(db, 'ledgers'));
      const groupName = ledger.group_name || 'General Accounts';
      const data = cleanData({
        ...ledger,
        id: ref.id,
        companyId,
        current_balance: ledger.opening_balance || 0
      });
      await setDoc(ref, data);

      const enrichedData = {
        ...data,
        group_name: groupName,
        ledger_groups: ledger.ledger_groups || {
          id: ledger.group_id || ledger.parent_group_id || 'g_general',
          name: groupName,
          nature: ledger.nature || 'Asset'
        }
      };
      this._singleLedgerCache[enrichedData.id] = { data: enrichedData, timestamp: Date.now() };
      this._updateCachedCollection('ledgers', companyId, enrichedData, 'add');
      this._adjustCollectionCountCache('ledgers', companyId, 1);
      return enrichedData;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'ledgers');
    }
  },

  async updateLedger(id: string, ledger: any) {
    const { current_balance_delta, ...ledgerPayload } = ledger || {};
    const hasDelta = typeof current_balance_delta === 'number' && Number.isFinite(current_balance_delta);

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const ledgers = this._getDemoData('ledgers');
      const index = ledgers.findIndex((l: any) => l.id === id);
      if (index !== -1) {
        const old = ledgers[index];
        const baseCurrent = Number(old.current_balance !== undefined ? old.current_balance : old.opening_balance) || 0;
        ledgers[index] = {
          ...old,
          ...ledgerPayload,
          id,
          opening_balance: ledgerPayload.opening_balance !== undefined ? Number(ledgerPayload.opening_balance) : old.opening_balance,
          current_balance: hasDelta
            ? baseCurrent + Number(current_balance_delta)
            : (ledgerPayload.current_balance !== undefined ? Number(ledgerPayload.current_balance) : old.current_balance)
        };
        this._saveDemoData('ledgers', ledgers);
        this._emitCacheUpdated('ledgers', old.companyId || ledgerPayload.companyId || 'demo_company_id');
      }
      return { id, ...ledgerPayload };
    }
    try {
      const ref = doc(db, 'ledgers', id);
      const snap = await getDoc(ref);
      let companyId = ledgerPayload?.companyId || '';
      let existingData: any = {};
      if (snap.exists()) {
        existingData = snap.data();
        companyId = existingData.companyId || companyId;
      }
      const cleaned = cleanData(ledgerPayload);
      const writePayload: any = { ...cleaned };
      if (hasDelta) {
        delete writePayload.current_balance;
        if (current_balance_delta !== 0) {
          writePayload.current_balance = increment(current_balance_delta);
        }
      }
      if (Object.keys(writePayload).length > 0) {
        await updateDoc(ref, writePayload);
      }

      const baseCurrent = Number(
        existingData.current_balance !== undefined ? existingData.current_balance : existingData.opening_balance
      ) || 0;
      const computedCurrentBalance = hasDelta
        ? baseCurrent + Number(current_balance_delta)
        : (cleaned.current_balance !== undefined ? Number(cleaned.current_balance) : existingData.current_balance);

      const groupName = cleaned.group_name || existingData.group_name || 'General Accounts';
      const mergedLedger = { 
        ...existingData, 
        ...cleaned,
        ...(computedCurrentBalance !== undefined ? { current_balance: computedCurrentBalance } : {}),
        id,
        group_name: groupName,
        ledger_groups: cleaned.ledger_groups || existingData.ledger_groups || {
          id: cleaned.group_id || existingData.group_id || 'g_general',
          name: groupName,
          nature: cleaned.nature || existingData.nature || 'Asset'
        }
      };

      // Invalidate and refresh single ledger cache + ledger balance cache immediately
      this._singleLedgerCache[id] = { data: mergedLedger, timestamp: Date.now() };
      if (companyId) {
        delete this._ledgerBalanceCache[`${companyId}_${id}`];
        delete this._ledgerBalanceCache[id];
        this._updateCachedCollection('ledgers', companyId, mergedLedger, 'update');
      }
      return mergedLedger;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `ledgers/${id}`);
    }
  },

  async deleteLedger(id: string, companyId: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const hasTransactions = await this.checkLedgerTransactions(id, companyId);
      if (hasTransactions) {
        throw new Error('Cannot delete ledger with transactions. Please delete all vouchers associated with this ledger first.');
      }
      const ledgers = this._getDemoData('ledgers');
      const filtered = ledgers.filter((l: any) => l.id !== id);
      this._saveDemoData('ledgers', filtered);
      this._emitCacheUpdated('ledgers', companyId);
      return;
    }
    const hasTransactions = await this.checkLedgerTransactions(id, companyId);
    if (hasTransactions) {
      throw new Error('Cannot delete ledger with transactions. Please delete all vouchers associated with this ledger first.');
    }
    await deleteDoc(doc(db, 'ledgers', id));
    delete this._singleLedgerCache[id];
    delete this._ledgerBalanceCache[`${companyId}_${id}`];
    delete this._ledgerBalanceCache[id];
    this._updateCachedCollection('ledgers', companyId, { id }, 'delete');
    this._adjustCollectionCountCache('ledgers', companyId, -1);
    this.trackQuota(companyId, 0, 0, 1);
  },

  // Items
  async getItemById(id: string): Promise<Item | null> {
    if (!id) return null;
    const ITEM_TTL = 300000; // 5 minutes
    const now = Date.now();
    if (this._singleItemCache[id] && (now - this._singleItemCache[id].timestamp < ITEM_TTL)) {
      return this._singleItemCache[id].data;
    }
    // Check in-memory items cache first (0 reads, matching getLedgerById)
    for (const compId of Object.keys(this._itemsCache || {})) {
      const match = this._itemsCache[compId]?.data?.find((item: any) => item.id === id);
      if (match) {
        this._singleItemCache[id] = { data: match, timestamp: now };
        cacheService.set(`item:${id}`, match, { ttlMs: ITEM_TTL });
        return match;
      }
    }
    const cacheKey = `item:${id}`;
    const l2Cached = await cacheService.get<Item>(cacheKey, { ttlMs: ITEM_TTL });
    if (l2Cached) {
      this._singleItemCache[id] = { data: l2Cached, timestamp: now };
      return l2Cached;
    }
    return cacheService.dedupeInFlight(cacheKey, async () => {
      try {
        const snap = await getDoc(doc(db, 'items', id));
        if (!snap.exists()) return null;
        const data = { ...(snap.data() as any), id: snap.id } as Item;
        this._singleItemCache[id] = { data, timestamp: Date.now() };
        cacheService.set(cacheKey, data, { ttlMs: ITEM_TTL });
        return data;
      } catch (error) {
        const stale = await cacheService.get<Item>(cacheKey, { ttlMs: ITEM_TTL, allowStale: true, trackTelemetry: false });
        if (stale) return stale;
        handleFirestoreError(error, OperationType.GET, `items/${id}`);
        return null;
      }
    });
  },

  async checkItemTransactions(id: string, companyId: string) {
    const q = query(
      collection(db, 'inventory_entries'), 
      where('item_id', '==', id), 
      where('companyId', '==', companyId),
      limit(1)
    );
    const snap = await getDocs(q);
    return !snap.empty;
  },

  async getUnits(companyId: string) {
    const now = Date.now();
    if (this._unitsCache[companyId] && (now - this._unitsCache[companyId].timestamp < this._collectionTTL)) {
      const uniqueCached = deduplicateByName(this._unitsCache[companyId].data);
      if (uniqueCached.length !== this._unitsCache[companyId].data.length) {
        this._unitsCache[companyId] = { data: uniqueCached, timestamp: this._unitsCache[companyId].timestamp };
      }
      return uniqueCached;
    }

    const units = await this.getCollection('units', companyId);
    if (units.length === 0) {
      const seeded = await this.seedDefaultUnits(companyId);
      const uniqueSeeded = deduplicateByName(seeded);
      this._unitsCache[companyId] = { data: uniqueSeeded, timestamp: now };
      return uniqueSeeded;
    }
    const uniqueUnits = deduplicateByName(units);
    this._unitsCache[companyId] = { data: uniqueUnits, timestamp: now };
    return uniqueUnits;
  },

  async seedDefaultUnits(companyId: string) {
    if (!companyId) return [];
    const defaults = [
      { name: 'Pcs', formal_name: 'Pieces' },
      { name: 'Kg', formal_name: 'Kilograms' },
      { name: 'Ltr', formal_name: 'Liters' },
      { name: 'Box', formal_name: 'Boxes' },
      { name: 'Nos', formal_name: 'Numbers' }
    ];
    const cachedSnap = this.getCachedCollectionSnapshot('units', companyId);
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline || isResourceExhaustedCooldownActive()) {
      return cachedSnap ? deduplicateByName(cachedSnap) : [];
    }
    try {
      const existingRes = await getDocsWithStatus(query(
        collection(db, 'units'),
        where('companyId', '==', companyId),
        limit(100)
      ));
      if (existingRes.queryError) {
        return cachedSnap ? deduplicateByName(cachedSnap) : [];
      }
      const existingDocs = existingRes.snap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id }));
      if (!existingRes.fromCache) {
        this.trackQuota(companyId, existingRes.snap.size || 1, 0);
      }
      if (existingRes.fromCache && existingDocs.length === 0) {
        return cachedSnap ? deduplicateByName(cachedSnap) : [];
      }
      const existingNames = new Set(existingDocs.map((d: any) => (d.name || '').trim().toLowerCase()));

      const batch = writeBatch(db);
      const results: any[] = [];
      for (const u of defaults) {
        if (existingNames.has(u.name.trim().toLowerCase())) {
          continue;
        }
        const ref = doc(collection(db, 'units'));
        const data = cleanData({ ...u, id: ref.id, companyId });
        batch.set(ref, data);
        results.push(data);
      }
      if (results.length > 0) {
        await batch.commit();
        this.trackQuota(companyId, 0, results.length);
      }
      const combined = deduplicateByName([...existingDocs, ...results]);
      const ts = Date.now();
      this._unitsCache[companyId] = { data: combined, timestamp: ts };
      try {
        localStorage.setItem(`col_cache_units_${companyId}`, JSON.stringify({ data: combined, timestamp: ts }));
      } catch {}
      this._emitCacheUpdated('units', companyId);
      return combined;
    } catch (e) {
      console.warn('Error in seedDefaultUnits:', e);
      return cachedSnap ? deduplicateByName(cachedSnap) : [];
    }
  },

  async getItems(companyId: string, forceRefresh = false): Promise<Item[]> {
    return this.getCollection('items', companyId, 5000, forceRefresh);
  },

  async createItem(companyId: string, item: any) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const items = this._getDemoData('items');
      const isDuplicate = items.some((i: any) => i.name.toLowerCase() === item.name.toLowerCase() && i.companyId === companyId);
      if (isDuplicate) throw new Error(`Stock Item "${item.name}" already exists.`);

      const newItem = {
        ...item,
        id: 'demo_item_' + Date.now() + Math.random().toString(36).substring(2, 7),
        companyId,
        opening_qty: Number(item.opening_qty) || 0,
        opening_rate: Number(item.opening_rate) || 0,
        current_stock: Number(item.opening_qty) || 0,
        avg_cost: Number(item.opening_rate) || 0,
        rate: Number(item.rate) || 0,
        createdAt: new Date().toISOString()
      };
      items.push(newItem);
      this._saveDemoData('items', items);
      this._emitCacheUpdated('items', companyId);
      return newItem;
    }
    if (this.isQuotaExceeded(companyId)) {
      triggerQuotaEvent('items');
      throw new Error(`Database quota exceeded. Write operations are disabled until your quota resets or is increased by Founder.`);
    }
    const isDuplicate = await this.checkDuplicate('items', companyId, 'name', item.name);
    if (isDuplicate) throw new Error(`Stock Item "${item.name}" already exists.`);

    const ref = doc(collection(db, 'items'));
    const data = cleanData({
      ...item,
      id: ref.id,
      companyId,
      opening_qty: Number(item.opening_qty) || 0,
      opening_rate: Number(item.opening_rate) || 0,
      current_stock: Number(item.opening_qty) || 0,
      avg_cost: Number(item.opening_rate) || 0
    });
    await setDoc(ref, data);
    this._singleItemCache[data.id] = { data: data as Item, timestamp: Date.now() };
    cacheService.set(`item:${data.id}`, data as Item, { ttlMs: 300000 });
    cacheService.invalidateByPrefix(`item_barcode:${companyId}:`);
    this._updateCachedCollection('items', companyId, data, 'add');
    this._adjustCollectionCountCache('items', companyId, 1);
    return data;
  },

  async updateItem(id: string, item: any) {
    const { opening_qty_delta, godown_opening_deltas, ...itemPayload } = item || {};
    const hasQtyDelta = typeof opening_qty_delta === 'number' && Number.isFinite(opening_qty_delta);
    const validGodownDeltas: Array<{ godown_id: string; delta: number }> = Array.isArray(godown_opening_deltas)
      ? godown_opening_deltas.filter((gd: any) => gd?.godown_id && Number(gd.delta) !== 0 && Number.isFinite(Number(gd.delta)))
      : [];

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const items = this._getDemoData('items');
      const index = items.findIndex((i: any) => i.id === id);
      if (index !== -1) {
        const old = items[index];
        const baseStock = Number(old.current_stock !== undefined ? old.current_stock : old.opening_qty) || 0;
        const nextStock = hasQtyDelta
          ? baseStock + Number(opening_qty_delta)
          : (itemPayload.current_stock !== undefined ? Number(itemPayload.current_stock) : old.current_stock);
        items[index] = {
          ...old,
          ...itemPayload,
          id,
          opening_qty: itemPayload.opening_qty !== undefined ? Number(itemPayload.opening_qty) : old.opening_qty,
          opening_rate: itemPayload.opening_rate !== undefined ? Number(itemPayload.opening_rate) : old.opening_rate,
          current_stock: nextStock
        };
        this._saveDemoData('items', items);
        this._singleItemCache[id] = { data: items[index], timestamp: Date.now() };
        const resolvedCid = old.companyId || itemPayload.companyId || 'demo_company_id';
        if (validGodownDeltas.length > 0) {
          const gsList = this._getDemoData('godown_stock');
          validGodownDeltas.forEach(gd => {
            const gsKey = `${gd.godown_id}_${id}`;
            const gsIdx = gsList.findIndex((g: any) => g.id === gsKey || (g.godown_id === gd.godown_id && g.item_id === id));
            if (gsIdx !== -1) {
              gsList[gsIdx] = {
                ...gsList[gsIdx],
                current_stock: (Number(gsList[gsIdx].current_stock) || 0) + Number(gd.delta),
                updatedAt: new Date().toISOString()
              };
            } else {
              gsList.push({
                id: gsKey,
                godown_id: gd.godown_id,
                item_id: id,
                companyId: resolvedCid,
                current_stock: Number(gd.delta),
                updatedAt: new Date().toISOString()
              });
            }
          });
          this._saveDemoData('godown_stock', gsList);
          this._emitCacheUpdated('godown_stock', resolvedCid);
        }
        this._emitCacheUpdated('items', resolvedCid);
      }
      return;
    }

    const itemRef = doc(db, 'items', id);
    const oldSnap = await getDoc(itemRef);
    if (!oldSnap.exists()) {
      const fallbackUpdates: any = { ...itemPayload };
      if (hasQtyDelta) {
        delete fallbackUpdates.current_stock;
        if (opening_qty_delta !== 0) {
          fallbackUpdates.current_stock = increment(opening_qty_delta);
        }
      }
      await updateDoc(itemRef, cleanData(fallbackUpdates));
      delete this._singleItemCache[id];
      return;
    }

    const oldData = oldSnap.data();
    const companyId = oldData.companyId || itemPayload.companyId || '';
    const updates: any = cleanData({ ...itemPayload });

    if (updates.opening_qty !== undefined) updates.opening_qty = Number(updates.opening_qty) || 0;
    if (updates.opening_rate !== undefined) updates.opening_rate = Number(updates.opening_rate) || 0;
    if (hasQtyDelta) {
      delete updates.current_stock;
    }

    const writePayload: any = {
      ...updates,
      updated_at: serverTimestamp(),
      ...(companyId ? { companyId } : {})
    };
    if (hasQtyDelta && opening_qty_delta !== 0) {
      writePayload.current_stock = increment(opening_qty_delta);
    }

    if (validGodownDeltas.length > 0 && companyId) {
      const batch = writeBatch(db);
      batch.update(itemRef, writePayload);
      validGodownDeltas.forEach(gd => {
        const gsKey = `${gd.godown_id}_${id}`;
        batch.set(doc(db, 'godown_stock', gsKey), {
          godown_id: gd.godown_id,
          item_id: id,
          companyId,
          current_stock: increment(Number(gd.delta)),
          updatedAt: serverTimestamp()
        }, { merge: true });
      });
      await batch.commit();
      this.trackQuota(companyId, 0, 1 + validGodownDeltas.length);
    } else {
      await updateDoc(itemRef, writePayload);
    }

    const baseCurrentStock = Number(oldData.current_stock !== undefined ? oldData.current_stock : oldData.opening_qty) || 0;
    const nextCurrentStock = hasQtyDelta
      ? baseCurrentStock + Number(opening_qty_delta)
      : (updates.current_stock !== undefined ? Number(updates.current_stock) : oldData.current_stock);

    const mergedItem = {
      ...oldData,
      ...updates,
      ...(nextCurrentStock !== undefined ? { current_stock: nextCurrentStock } : {}),
      id,
      companyId
    } as Item;
    this._singleItemCache[id] = { data: mergedItem, timestamp: Date.now() };
    cacheService.set(`item:${id}`, mergedItem, { ttlMs: 300000 });
    if (companyId) {
      cacheService.invalidateByPrefix(`item_barcode:${companyId}:`);
      delete this._itemStatsCache[`${companyId}_${id}`];
      this._updateCachedCollection('items', companyId, {
        id,
        ...updates,
        ...(nextCurrentStock !== undefined ? { current_stock: nextCurrentStock } : {})
      }, 'update');

      if (validGodownDeltas.length > 0) {
        const existingGsCache = this.getCachedCollectionSnapshot('godown_stock', companyId);
        if (Array.isArray(existingGsCache)) {
          validGodownDeltas.forEach(gd => {
            const gsKey = `${gd.godown_id}_${id}`;
            const existingGs = existingGsCache.find((g: any) => g.id === gsKey || (g.godown_id === gd.godown_id && g.item_id === id));
            const nextGsStock = (Number(existingGs?.current_stock) || 0) + Number(gd.delta);
            this._updateCachedCollection('godown_stock', companyId, {
              id: existingGs?.id || gsKey,
              godown_id: gd.godown_id,
              item_id: id,
              companyId,
              current_stock: nextGsStock
            }, existingGs ? 'update' : 'add');
          });
        }
      }
    }
  },

  async deleteItem(id: string, companyId: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const hasTransactions = await this.checkItemTransactions(id, companyId);
      if (hasTransactions) {
        throw new Error('Cannot delete item with transactions. Please delete all vouchers associated with this item first.');
      }
      const items = this._getDemoData('items');
      const filtered = items.filter((i: any) => i.id !== id);
      this._saveDemoData('items', filtered);
      delete this._singleItemCache[id];
      this._emitCacheUpdated('items', companyId);
      return;
    }
    const hasTransactions = await this.checkItemTransactions(id, companyId);
    if (hasTransactions) {
      throw new Error('Cannot delete item with transactions. Please delete all vouchers associated with this item first.');
    }
    await deleteDoc(doc(db, 'items', id));
    delete this._singleItemCache[id];
    cacheService.remove(`item:${id}`);
    cacheService.invalidateByPrefix(`item_barcode:${companyId}:`);
    delete this._itemStatsCache[`${companyId}_${id}`];
    this._updateCachedCollection('items', companyId, { id }, 'delete');
    this._adjustCollectionCountCache('items', companyId, -1);
    this.trackQuota(companyId, 0, 0, 1);
  },

  // Godowns
  async getGodowns(companyId: string, forceRefresh = false): Promise<any[]> {
    const now = Date.now();
    if (!forceRefresh && this._godownsCache[companyId] && (now - this._godownsCache[companyId].timestamp < this._collectionTTL)) {
      return this._godownsCache[companyId].data;
    }
    const result = await this.getCollection('godowns', companyId, 5000, forceRefresh);
    const unique = deduplicateByName(result);
    this._godownsCache[companyId] = { data: unique, timestamp: now };
    return unique;
  },

  async createGodown(companyId: string, godown: any) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const godowns = this._getDemoData('godowns');
      const isDuplicate = godowns.some((g: any) => g.name.toLowerCase() === godown.name.toLowerCase() && g.companyId === companyId);
      if (isDuplicate) throw new Error(`Godown "${godown.name}" already exists.`);
      return this._demoCreate('godowns', { ...godown, companyId });
    }
    const isDuplicate = await this.checkDuplicate('godowns', companyId, 'name', godown.name);
    if (isDuplicate) throw new Error(`Godown "${godown.name}" already exists.`);

    const ref = doc(collection(db, 'godowns'));
    const data = cleanData({ ...godown, id: ref.id, companyId });
    await setDoc(ref, data);

    this._updateCachedCollection('godowns', companyId, data, 'add');
    this._adjustCollectionCountCache('godowns', companyId, 1);
    return data;
  },

  async updateGodown(id: string, godown: any, companyId?: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._demoUpdate('godowns', id, godown);
    }
    const ref = doc(db, 'godowns', id);
    let resolvedCompanyId = companyId || godown?.companyId;
    if (!resolvedCompanyId) {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        resolvedCompanyId = snap.data().companyId;
      }
    }
    const cleaned = cleanData(godown);
    await updateDoc(ref, cleaned);

    if (resolvedCompanyId) {
      this._updateCachedCollection('godowns', resolvedCompanyId, { id, ...cleaned }, 'update');
    }
  },

  async deleteGodown(id: string, companyId?: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._demoDelete('godowns', id);
    }
    const ref = doc(db, 'godowns', id);
    let resolvedCompanyId = companyId;
    if (!resolvedCompanyId) {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        resolvedCompanyId = snap.data().companyId;
      }
    }
    await deleteDoc(ref);

    if (resolvedCompanyId) {
      this._updateCachedCollection('godowns', resolvedCompanyId, { id }, 'delete');
      this._adjustCollectionCountCache('godowns', resolvedCompanyId, -1);
    }
  },

  // Employees
  async getEmployees(companyId: string, forceRefresh = false): Promise<any[]> {
    const now = Date.now();
    if (!forceRefresh && this._employeesCache[companyId] && (now - this._employeesCache[companyId].timestamp < this._collectionTTL)) {
      return this._employeesCache[companyId].data;
    }
    const result = await this.getCollection('employees', companyId, 5000, forceRefresh);
    this._employeesCache[companyId] = { data: result, timestamp: now };
    return result;
  },

  async createEmployee(companyId: string, employee: any) {
    const isDuplicate = await this.checkDuplicate('employees', companyId, 'name', employee.name);
    if (isDuplicate) throw new Error(`Employee "${employee.name}" already exists.`);

    const ref = doc(collection(db, 'employees'));
    const data = cleanData({ ...employee, id: ref.id, companyId, createdAt: serverTimestamp() });
    await setDoc(ref, data);
    this._updateCachedCollection('employees', companyId, { ...data, createdAt: new Date().toISOString() }, 'add');
    this._adjustCollectionCountCache('employees', companyId, 1);
    return data;
  },

  async updateEmployee(id: string, employee: any, companyId?: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._demoUpdate('employees', id, employee);
    }
    const ref = doc(db, 'employees', id);
    let resolvedCompanyId = companyId || employee?.companyId;
    if (!resolvedCompanyId) {
      const snap = await getDoc(ref);
      resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
    }
    const cleaned = cleanData(employee);
    await updateDoc(ref, { ...cleaned, updatedAt: serverTimestamp() });
    if (resolvedCompanyId) {
      this._updateCachedCollection('employees', resolvedCompanyId, { id, ...cleaned, updatedAt: new Date().toISOString() }, 'update');
    }
  },

  async addEmployeeSalaryIncrement(companyId: string, employeeId: string, increment: any) {
    const ref = doc(db, 'employees', employeeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Employee not found');
    const empData = snap.data();
    const existingIncrements = Array.isArray(empData.salaryIncrements) ? empData.salaryIncrements : [];
    const newIncrement = {
      ...increment,
      id: increment.id || `inc_${Date.now()}`,
      createdAt: new Date().toISOString()
    };
    const updatedIncrements = [newIncrement, ...existingIncrements];
    
    // Update basicSalary and salary on employee document
    const updatedFields: any = {
      salaryIncrements: updatedIncrements,
      basicSalary: Number(increment.newSalary) || empData.basicSalary,
      salary: Number(increment.newSalary) || empData.salary,
      updatedAt: serverTimestamp()
    };

    await updateDoc(ref, updatedFields);
    if (companyId) {
      this._updateCachedCollection(
        'employees',
        companyId,
        { id: employeeId, ...empData, ...updatedFields, updatedAt: new Date().toISOString() },
        'update'
      );
    }
    return newIncrement;
  },

  async updateEmployeeServiceStatus(companyId: string, employeeId: string, payload: { status?: string; joining_date?: string; resignation_date?: string }) {
    const ref = doc(db, 'employees', employeeId);
    const cleaned = cleanData(payload);
    await updateDoc(ref, { ...cleaned, updatedAt: serverTimestamp() });
    if (companyId) {
      this._updateCachedCollection('employees', companyId, { id: employeeId, ...cleaned, updatedAt: new Date().toISOString() }, 'update');
    }
  },

  async cleanDuplicateSalarySheets(companyId: string, month: string) {
    const sheets = await this.getSalarySheets(companyId, true);
    const lockedRank = (s: any) => (s.paymentStatus === 'Paid' ? 2 : 0) + (s.journalVoucherId ? 1 : 0);
    const monthSheets = sheets
      .filter((s: any) => s.month === month)
      .sort((a: any, b: any) => lockedRank(b) - lockedRank(a));
    const seenEmp = new Map<string, any>();
    const duplicatesToDelete: string[] = [];

    for (const sheet of monthSheets) {
      const key = `${sheet.employeeId}_${sheet.type || 'Salary'}`;
      if (seenEmp.has(key)) {
        if (sheet.paymentStatus !== 'Paid' && !sheet.journalVoucherId) {
          duplicatesToDelete.push(sheet.id);
        }
      } else {
        seenEmp.set(key, sheet);
      }
    }

    for (const sheetId of duplicatesToDelete) {
      await this.deleteSalarySheet(sheetId, companyId);
    }

    return {
      deletedCount: duplicatesToDelete.length,
      remainingCount: seenEmp.size
    };
  },

  async deleteEmployee(id: string, companyId?: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._demoDelete('employees', id);
    }
    const ref = doc(db, 'employees', id);
    let resolvedCompanyId = companyId;
    if (!resolvedCompanyId) {
      const snap = await getDoc(ref);
      resolvedCompanyId = snap.exists() ? snap.data().companyId : '';
    }
    await deleteDoc(ref);
    if (resolvedCompanyId) {
      this._updateCachedCollection('employees', resolvedCompanyId, { id }, 'delete');
      this._adjustCollectionCountCache('employees', resolvedCompanyId, -1);
    }
  },

  // Salary Sheets
  async getSalarySheets(companyId: string, forceRefresh = false) {
    return this.getCollection('salary_sheets', companyId, 5000, forceRefresh);
  },

  async createSalarySheet(companyId: string, data: any) {
    const ref = doc(collection(db, 'salary_sheets'));
    const docData = cleanData({ ...data, id: ref.id, companyId, createdAt: serverTimestamp() });
    await setDoc(ref, docData);
    this._updateCachedCollection('salary_sheets', companyId, docData, 'add');
    return docData;
  },

  async updateSalarySheet(id: string, data: any, companyId?: string) {
    const cleaned = cleanData(data);
    await updateDoc(doc(db, 'salary_sheets', id), { ...cleaned, updatedAt: serverTimestamp() });
    const cId = companyId || data.companyId;
    if (cId) {
      this._updateCachedCollection('salary_sheets', cId, { id, ...cleaned }, 'update');
    }
  },

  async deleteSalarySheet(id: string, companyId?: string) {
    let existingSheet: any = companyId
      ? (this.getCachedCollectionSnapshot('salary_sheets', companyId) || []).find((s: any) => s.id === id)
      : undefined;
    if (!existingSheet) {
      const snap = await getDoc(doc(db, 'salary_sheets', id));
      existingSheet = snap.exists() ? snap.data() : null;
    }
    if (existingSheet && (existingSheet.paymentStatus === 'Paid' || existingSheet.journalVoucherId)) {
      throw new Error('Cannot delete a salary sheet that is already Paid or posted to a Journal Voucher.');
    }
    await deleteDoc(doc(db, 'salary_sheets', id));
    if (companyId) {
      this._updateCachedCollection('salary_sheets', companyId, { id }, 'delete');
    }
  },

  // Pay Heads
  async getPayHeads(companyId: string, forceRefresh = false) {
    return this.getCollection('pay_heads', companyId, 5000, forceRefresh);
  },

  async createPayHead(companyId: string, data: any) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._demoCreate('pay_heads', { ...data, companyId });
    }
    const ref = doc(collection(db, 'pay_heads'));
    const docData = cleanData({ ...data, id: ref.id, companyId, createdAt: serverTimestamp() });
    await setDoc(ref, docData);
    this._updateCachedCollection('pay_heads', companyId, docData, 'add');
    this._adjustCollectionCountCache('pay_heads', companyId, 1);
    return docData;
  },

  async updatePayHead(id: string, data: any, companyId?: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._demoUpdate('pay_heads', id, data);
    }
    const cleaned = cleanData(data);
    await updateDoc(doc(db, 'pay_heads', id), { ...cleaned, updatedAt: serverTimestamp() });
    const cId = companyId || data.companyId;
    if (cId) {
      this._updateCachedCollection('pay_heads', cId, { id, ...cleaned }, 'update');
    }
    return { id, ...cleaned };
  },

  async deletePayHead(id: string, companyId?: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._demoDelete('pay_heads', id);
    }
    await deleteDoc(doc(db, 'pay_heads', id));
    if (companyId) {
      this._updateCachedCollection('pay_heads', companyId, { id }, 'delete');
      this._adjustCollectionCountCache('pay_heads', companyId, -1);
    }
  },

  // Salary Structures
  async getSalaryStructures(companyId: string, employeeId?: string, forceRefresh = false) {
    if (employeeId) {
      const q = query(
        collection(db, 'salary_structures'),
        where('companyId', '==', companyId),
        where('employeeId', '==', employeeId)
      );
      const snap = await getDocs(q);
      return snap.docs.map(d => ({ ...(d.data() as any), id: d.id }));
    }
    return this.getCollection('salary_structures', companyId, 5000, forceRefresh);
  },

  async createSalaryStructure(companyId: string, data: any) {
    const ref = doc(collection(db, 'salary_structures'));
    const docData = cleanData({ ...data, id: ref.id, companyId, createdAt: serverTimestamp() });
    await setDoc(ref, docData);
    this._updateCachedCollection('salary_structures', companyId, docData, 'add');
    return docData;
  },

  async updateSalaryStructure(id: string, data: any, companyId?: string) {
    const cleaned = cleanData(data);
    await updateDoc(doc(db, 'salary_structures', id), { ...cleaned, updatedAt: serverTimestamp() });
    const cId = companyId || data.companyId;
    if (cId) {
      this._updateCachedCollection('salary_structures', cId, { id, ...cleaned }, 'update');
    }
  },

  async deleteSalaryStructure(id: string, companyId?: string) {
    await deleteDoc(doc(db, 'salary_structures', id));
    if (companyId) {
      this._updateCachedCollection('salary_structures', companyId, { id }, 'delete');
    }
  },

  async replaceSalaryStructures(companyId: string, oldIds: string[], newPayloads: any[]) {
    if (!companyId) throw new Error('Company ID is required');
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const existing = this._getDemoData('salary_structures');
      const removeSet = new Set(oldIds);
      const created = newPayloads.map((p, idx) => ({
        ...p,
        id: 'demo_ss_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).substring(2, 6),
        companyId,
        createdAt: new Date().toISOString()
      }));
      const next = existing.filter((s: any) => !removeSet.has(s.id)).concat(created);
      this._saveDemoData('salary_structures', next);
      this._emitCacheUpdated('salary_structures', companyId);
      return created;
    }

    if (this.isQuotaExceeded(companyId)) {
      triggerQuotaEvent('salary_structures');
      throw new Error('Database quota exceeded. Write operations are disabled until your quota resets.');
    }

    const createdDocs: any[] = [];
    const ops: Array<{ type: 'set'; ref: DocumentReference; data: any; cacheData: any } | { type: 'delete'; ref: DocumentReference; id: string }> = [];

    for (const payload of newPayloads) {
      const ref = doc(collection(db, 'salary_structures'));
      const docData = cleanData({ ...payload, id: ref.id, companyId, createdAt: serverTimestamp() });
      const cacheData = cleanData({ ...payload, id: ref.id, companyId, createdAt: new Date().toISOString() });
      ops.push({ type: 'set', ref, data: docData, cacheData });
      createdDocs.push(cacheData);
    }

    for (const oldId of oldIds) {
      if (oldId) {
        ops.push({ type: 'delete', ref: doc(db, 'salary_structures', oldId), id: oldId });
      }
    }

    if (ops.length === 0) return [];

    // Execute new writes + old deletes in atomic chunks (all together when <= 440 ops)
    const CHUNK_SIZE = 440;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      for (const op of chunk) {
        if (op.type === 'set') {
          batch.set(op.ref, op.data);
        } else {
          batch.delete(op.ref);
        }
      }
      await batch.commit();
    }

    this.trackQuota(companyId, 0, createdDocs.length, oldIds.length);
    for (const oldId of oldIds) {
      this._updateCachedCollection('salary_structures', companyId, { id: oldId }, 'delete');
    }
    for (const docItem of createdDocs) {
      this._updateCachedCollection('salary_structures', companyId, docItem, 'add');
    }
    return createdDocs;
  },

  // Attendance
  async getAttendance(companyId: string, startDate?: string, endDate?: string, forceRefresh = false) {
    if (startDate && endDate) {
      const q = query(
        collection(db, 'attendance'), 
        where('companyId', '==', companyId),
        where('date', '>=', startDate), 
        where('date', '<=', endDate)
      );
      const snap = await getDocs(q);
      return snap.docs.map(d => ({ ...(d.data() as any), id: d.id }));
    }
    return this.getCollection('attendance', companyId, 5000, forceRefresh);
  },

  async createAttendance(companyId: string, data: any) {
    const ref = doc(collection(db, 'attendance'));
    const docData = cleanData({ ...data, id: ref.id, companyId, createdAt: serverTimestamp() });
    await setDoc(ref, docData);
    this._updateCachedCollection('attendance', companyId, docData, 'add');
    return docData;
  },

  async bulkCreateAttendance(companyId: string, records: any[], staleDocIdsToDelete: string[] = []) {
    const ops: Array<{ type: 'set'; ref: DocumentReference; data: any } | { type: 'delete'; ref: DocumentReference }> = [];
    const writtenIds = new Set<string>();
    const cacheAdds: any[] = [];
    const cacheDeletes: string[] = [];

    records.forEach((r) => {
      const monthKey = String(r.month || (r.date ? String(r.date).slice(0, 7) : 'unknown')).replace(/[^a-zA-Z0-9_-]/g, '');
      const empKey = String(r.employeeId || 'emp').replace(/[^a-zA-Z0-9_-]/g, '');
      const detId = `att_${companyId}_${monthKey}_${empKey}`;
      writtenIds.add(detId);
      const ref = doc(db, 'attendance', detId);
      const docData = cleanData({ ...r, id: detId, companyId, updatedAt: serverTimestamp() });
      ops.push({ type: 'set', ref, data: docData });
      cacheAdds.push({ ...r, id: detId, companyId, updatedAt: new Date().toISOString() });
    });

    staleDocIdsToDelete.forEach((staleId) => {
      if (staleId && !writtenIds.has(staleId)) {
        ops.push({ type: 'delete', ref: doc(db, 'attendance', staleId) });
        cacheDeletes.push(staleId);
      }
    });

    const CHUNK_SIZE = 440;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      chunk.forEach((op) => {
        if (op.type === 'set') {
          batch.set(op.ref, op.data, { merge: true });
        } else {
          batch.delete(op.ref);
        }
      });
      await batch.commit();
    }

    cacheAdds.forEach(item => this._updateCachedCollection('attendance', companyId, item, 'add'));
    cacheDeletes.forEach(staleId => this._updateCachedCollection('attendance', companyId, { id: staleId }, 'delete'));
  },

  async updateAttendance(id: string, data: any, companyId?: string) {
    const cleaned = cleanData(data);
    await updateDoc(doc(db, 'attendance', id), { ...cleaned, updatedAt: serverTimestamp() });
    const cId = companyId || data.companyId;
    if (cId) {
      this._updateCachedCollection('attendance', cId, { id, ...cleaned }, 'update');
    }
  },

  async deleteAttendance(id: string, companyId?: string) {
    await deleteDoc(doc(db, 'attendance', id));
    if (companyId) {
      this._updateCachedCollection('attendance', companyId, { id }, 'delete');
    }
  },

  // Advances
  async getAdvances(companyId: string, forceRefresh = false) {
    return this.getCollection('advances', companyId, 5000, forceRefresh);
  },

  async createAdvance(companyId: string, data: any) {
    const ref = doc(collection(db, 'advances'));
    const docData = cleanData({ ...data, id: ref.id, companyId, createdAt: serverTimestamp() });
    await setDoc(ref, docData);
    this._updateCachedCollection('advances', companyId, docData, 'add');
    return docData;
  },

  async updateAdvance(id: string, data: any, companyId?: string) {
    const cleaned = cleanData(data);
    await updateDoc(doc(db, 'advances', id), { ...cleaned, updatedAt: serverTimestamp() });
    const cId = companyId || data.companyId;
    if (cId) {
      this._updateCachedCollection('advances', cId, { id, ...cleaned }, 'update');
    }
  },

  async deleteAdvance(id: string, companyId?: string) {
    await deleteDoc(doc(db, 'advances', id));
    if (companyId) {
      this._updateCachedCollection('advances', companyId, { id }, 'delete');
    }
  },

  // Loans
  async getLoans(companyId: string, forceRefresh = false) {
    return this.getCollection('loans', companyId, 5000, forceRefresh);
  },

  async createLoan(companyId: string, data: any) {
    const ref = doc(collection(db, 'loans'));
    const docData = cleanData({ ...data, id: ref.id, companyId, createdAt: serverTimestamp() });
    await setDoc(ref, docData);
    this._updateCachedCollection('loans', companyId, docData, 'add');
    return docData;
  },

  async updateLoan(id: string, data: any, companyId?: string) {
    const cleaned = cleanData(data);
    await updateDoc(doc(db, 'loans', id), { ...cleaned, updatedAt: serverTimestamp() });
    const cId = companyId || data.companyId;
    if (cId) {
      this._updateCachedCollection('loans', cId, { id, ...cleaned }, 'update');
    }
  },

  async deleteLoan(id: string, companyId?: string) {
    await deleteDoc(doc(db, 'loans', id));
    if (companyId) {
      this._updateCachedCollection('loans', companyId, { id }, 'delete');
    }
  },

  invalidatePayrollCache(companyId: string) {
    if (!companyId) return;
    const collections = ['salary_sheets', 'pay_heads', 'salary_structures', 'attendance', 'advances', 'loans', 'employee_groups', 'employee_categories', 'attendance_types', 'employees'];
    this._employeesCache[companyId] = { data: [], timestamp: 0 };
    this._employeeGroupsCache[companyId] = { data: [], timestamp: 0 };
    this._employeeCategoriesCache[companyId] = { data: [], timestamp: 0 };
    this._attendanceTypesCache[companyId] = { data: [], timestamp: 0 };
    collections.forEach(col => {
      delete this._genericCollectionsCache[`${col}_${companyId}`];
      try {
        localStorage.removeItem(`col_cache_${col}_${companyId}`);
      } catch (e) {}
      this._emitCacheUpdated(col, companyId);
    });
  },

  async getOrCreatePayrollLedgers(companyId: string) {
    const ledgers = await this.getLedgers(companyId);
    
    // 1. Salary Expense Ledger (Indirect Expenses)
    let salaryExpense = ledgers.find((l: any) => 
      l.nature === 'Expense' && (
        l.name.toLowerCase().includes('salary') || 
        l.name.toLowerCase().includes('salaries') || 
        l.name.toLowerCase().includes('wage')
      )
    );
    if (!salaryExpense) {
      salaryExpense = await this.createLedger(companyId, {
        name: 'Salaries & Wages',
        group_name: 'Indirect Expenses',
        nature: 'Expense',
        opening_balance: 0,
        current_balance: 0
      });
    }

    // 2. Salary Payable Ledger (Current Liabilities)
    let salaryPayable = ledgers.find((l: any) => 
      l.nature === 'Liability' && (
        l.name.toLowerCase().includes('salary payable') || 
        l.name.toLowerCase().includes('salaries payable') ||
        l.name.toLowerCase().includes('wages payable')
      )
    );
    if (!salaryPayable) {
      salaryPayable = await this.createLedger(companyId, {
        name: 'Salary Payable',
        group_name: 'Current Liabilities',
        nature: 'Liability',
        opening_balance: 0,
        current_balance: 0
      });
    }

    // 3. Advance Salary Ledger (Current Assets)
    let advanceAsset = ledgers.find((l: any) => 
      l.nature === 'Asset' && (
        l.name.toLowerCase().includes('advance salary') || 
        l.name.toLowerCase().includes('staff advance') ||
        l.name.toLowerCase().includes('employee advance')
      )
    );
    if (!advanceAsset) {
      advanceAsset = await this.createLedger(companyId, {
        name: 'Employee Advances',
        group_name: 'Current Assets',
        nature: 'Asset',
        opening_balance: 0,
        current_balance: 0
      });
    }

    // 4. Employee Loan Recovery Ledger (Current Assets)
    let employeeLoan = ledgers.find((l: any) =>
      l.nature === 'Asset' && (
        l.name.toLowerCase().includes('employee loan') ||
        l.name.toLowerCase().includes('staff loan') ||
        l.name.toLowerCase().includes('loan receivable')
      )
    );
    if (!employeeLoan) {
      employeeLoan = await this.createLedger(companyId, {
        name: 'Employee Loans',
        group_name: 'Current Assets',
        nature: 'Asset',
        opening_balance: 0,
        current_balance: 0
      });
    }

    // 5. Statutory & Payroll Deductions Payable Ledger (Current Liabilities)
    let statutoryDeductions = ledgers.find((l: any) =>
      l.nature === 'Liability' && (
        l.name.toLowerCase().includes('payroll deduction') ||
        l.name.toLowerCase().includes('statutory') ||
        l.name.toLowerCase().includes('tds') ||
        l.name.toLowerCase().includes('pf payable') ||
        l.name.toLowerCase().includes('provident fund')
      )
    );
    if (!statutoryDeductions) {
      statutoryDeductions = await this.createLedger(companyId, {
        name: 'Payroll Deductions Payable',
        group_name: 'Current Liabilities',
        nature: 'Liability',
        opening_balance: 0,
        current_balance: 0
      });
    }

    return {
      salaryExpenseLedger: salaryExpense,
      salaryPayableLedger: salaryPayable,
      advanceAssetLedger: advanceAsset,
      employeeLoanLedger: employeeLoan,
      statutoryDeductionsLedger: statutoryDeductions
    };
  },

  async postPayrollJournalVoucher(companyId: string, runData: {
    month: string;
    date?: string;
    totalGross: number;
    totalNet: number;
    totalAdvanceDeduction: number;
    totalLoanDeduction: number;
    totalOtherDeductions: number;
    employeeCount: number;
    sheetIds?: string[];
  }, userId = '') {
    const {
      salaryExpenseLedger,
      salaryPayableLedger,
      advanceAssetLedger,
      employeeLoanLedger,
      statutoryDeductionsLedger
    } = await this.getOrCreatePayrollLedgers(companyId);

    const [ymYear, ymMonth] = String(runData.month || '').split('-').map(Number);
    const defaultMonthEnd =
      ymYear > 0 && ymMonth >= 1 && ymMonth <= 12
        ? `${ymYear}-${String(ymMonth).padStart(2, '0')}-${String(new Date(ymYear, ymMonth, 0).getDate()).padStart(2, '0')}`
        : `${runData.month}-28`;
    const vDate = runData.date || defaultMonthEnd;
    const narration = `Monthly compensation processing for ${runData.month} (${runData.employeeCount} employees)`;

    const grossAmt = Number((Number(runData.totalGross) || 0).toFixed(2));
    const netCredit = Number((Math.max(0, Math.min(grossAmt, Number(runData.totalNet) || 0))).toFixed(2));
    const remAfterNet = Number((Math.max(0, grossAmt - netCredit)).toFixed(2));
    const advCredit = Number((Math.max(0, Math.min(Number(runData.totalAdvanceDeduction) || 0, remAfterNet))).toFixed(2));
    const remAfterAdv = Number((Math.max(0, remAfterNet - advCredit)).toFixed(2));
    const loanCredit = Number((Math.max(0, Math.min(Number(runData.totalLoanDeduction) || 0, remAfterAdv))).toFixed(2));
    const statutoryCredit = Number((Math.max(0, grossAmt - netCredit - advCredit - loanCredit)).toFixed(2));

    const entries: any[] = [
      {
        ledger_id: salaryExpenseLedger.id,
        ledger_name: salaryExpenseLedger.name,
        debit: grossAmt,
        credit: 0,
        narration: `Gross compensation for ${runData.month}`,
        companyId,
        date: vDate
      }
    ];

    if (netCredit > 0 || (advCredit === 0 && loanCredit === 0 && statutoryCredit === 0)) {
      entries.push({
        ledger_id: salaryPayableLedger.id,
        ledger_name: salaryPayableLedger.name,
        debit: 0,
        credit: netCredit,
        narration: `Net salary payable for ${runData.month}`,
        companyId,
        date: vDate
      });
    }

    if (advCredit > 0) {
      entries.push({
        ledger_id: advanceAssetLedger.id,
        ledger_name: advanceAssetLedger.name,
        debit: 0,
        credit: advCredit,
        narration: `Advance recovery for ${runData.month}`,
        companyId,
        date: vDate
      });
    }

    if (loanCredit > 0) {
      entries.push({
        ledger_id: employeeLoanLedger.id,
        ledger_name: employeeLoanLedger.name,
        debit: 0,
        credit: loanCredit,
        narration: `Employee loan recovery for ${runData.month}`,
        companyId,
        date: vDate
      });
    }

    if (statutoryCredit > 0) {
      entries.push({
        ledger_id: statutoryDeductionsLedger.id,
        ledger_name: statutoryDeductionsLedger.name,
        debit: 0,
        credit: statutoryCredit,
        narration: `Statutory & payroll deductions for ${runData.month}`,
        companyId,
        date: vDate
      });
    }

    const voucherData = {
      v_type: 'Journal',
      v_date: vDate,
      narration,
      total_amount: grossAmt,
      companyId
    };

    const actorUid = userId || auth.currentUser?.uid || '';
    const result = await this.createVoucher(companyId, actorUid, voucherData, entries);

    if (runData.sheetIds && runData.sheetIds.length > 0 && result?.id) {
      const vNo = (result as any).v_no || result.serial_no || '';
      const CHUNK_SIZE = 440;
      for (let i = 0; i < runData.sheetIds.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const chunk = runData.sheetIds.slice(i, i + CHUNK_SIZE);
        for (const sId of chunk) {
          batch.update(doc(db, 'salary_sheets', sId), {
            journalVoucherId: result.id,
            journalVoucherNo: vNo,
            updatedAt: serverTimestamp()
          });
          this._updateCachedCollection('salary_sheets', companyId, {
            id: sId,
            journalVoucherId: result.id,
            journalVoucherNo: vNo
          }, 'update');
        }
        await batch.commit();
      }
    }

    return result;
  },

  async disbursePayrollPayment(companyId: string, paymentData: {
    month: string;
    paymentDate: string;
    bankOrCashLedgerId: string;
    bankOrCashLedgerName: string;
    totalAmount: number;
    sheetIds?: string[];
    advanceIds?: string[];
    loanDeductions?: Array<{ loanId: string; deductionAmount: number; currentRemaining: number }>;
  }, userId = '') {
    const { salaryPayableLedger } = await this.getOrCreatePayrollLedgers(companyId);
    const narration = `Salary disbursement for ${paymentData.month} via ${paymentData.bankOrCashLedgerName}`;
    const totalAmt = Number((Number(paymentData.totalAmount) || 0).toFixed(2));

    const entries = [
      {
        ledger_id: salaryPayableLedger.id,
        ledger_name: salaryPayableLedger.name,
        debit: totalAmt,
        credit: 0,
        narration: `Salary paid for ${paymentData.month}`,
        companyId,
        date: paymentData.paymentDate
      },
      {
        ledger_id: paymentData.bankOrCashLedgerId,
        ledger_name: paymentData.bankOrCashLedgerName,
        debit: 0,
        credit: totalAmt,
        narration: `Paid from ${paymentData.bankOrCashLedgerName}`,
        companyId,
        date: paymentData.paymentDate
      }
    ];

    const voucherData = {
      v_type: 'Payment',
      v_date: paymentData.paymentDate,
      narration,
      total_amount: totalAmt,
      companyId
    };

    const actorUid = userId || auth.currentUser?.uid || '';
    const result = await this.createVoucher(companyId, actorUid, voucherData, entries);

    const updateOps: Array<{ ref: DocumentReference; data: any }> = [];

    if (paymentData.sheetIds && paymentData.sheetIds.length > 0) {
      for (const sId of paymentData.sheetIds) {
        updateOps.push({
          ref: doc(db, 'salary_sheets', sId),
          data: {
            paymentStatus: 'Paid',
            paymentDate: paymentData.paymentDate,
            voucherId: result?.id || '',
            paymentMethod: paymentData.bankOrCashLedgerName,
            updatedAt: serverTimestamp()
          }
        });
        this._updateCachedCollection('salary_sheets', companyId, {
          id: sId,
          paymentStatus: 'Paid',
          paymentDate: paymentData.paymentDate,
          voucherId: result?.id || '',
          paymentMethod: paymentData.bankOrCashLedgerName
        }, 'update');
      }
    }

    if (paymentData.advanceIds && paymentData.advanceIds.length > 0) {
      for (const advId of paymentData.advanceIds) {
        updateOps.push({
          ref: doc(db, 'advances', advId),
          data: {
            status: 'Settled',
            settledMonth: paymentData.month,
            settledDate: paymentData.paymentDate,
            voucherId: result?.id || '',
            updatedAt: serverTimestamp()
          }
        });
        this._updateCachedCollection('advances', companyId, {
          id: advId,
          status: 'Settled',
          settledMonth: paymentData.month,
          settledDate: paymentData.paymentDate,
          voucherId: result?.id || ''
        }, 'update');
      }
    }

    if (paymentData.loanDeductions && paymentData.loanDeductions.length > 0) {
      for (const ld of paymentData.loanDeductions) {
        const nextRem = Math.max(0, Number((ld.currentRemaining - ld.deductionAmount).toFixed(2)));
        const settled = nextRem <= 0.01;
        const finalRem = settled ? 0 : nextRem;
        const nextStatus = settled ? 'Settled' : 'Active';
        updateOps.push({
          ref: doc(db, 'loans', ld.loanId),
          data: {
            remainingBalance: finalRem,
            status: nextStatus,
            lastPaymentDate: paymentData.paymentDate,
            updatedAt: serverTimestamp()
          }
        });
        this._updateCachedCollection('loans', companyId, {
          id: ld.loanId,
          remainingBalance: finalRem,
          status: nextStatus,
          lastPaymentDate: paymentData.paymentDate
        }, 'update');
      }
    }

    const CHUNK_SIZE = 440;
    for (let i = 0; i < updateOps.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = updateOps.slice(i, i + CHUNK_SIZE);
      chunk.forEach(op => batch.update(op.ref, op.data));
      await batch.commit();
    }

    return result;
  },

  async getItemStats(itemId: string, companyId: string) {
    const cacheKey = `${companyId}_${itemId}`;
    const now = Date.now();
    if (this._itemStatsCache[cacheKey] && (now - this._itemStatsCache[cacheKey].timestamp < 3600000)) {
      return this._itemStatsCache[cacheKey].data;
    }
    try {
      // 1. Fast path: check in-memory items cache (Zero network reads!)
      let item = this._itemsCache[companyId]?.data?.find((i: any) => i.id === itemId);
      if (!item) {
        try {
          const stored = localStorage.getItem(`col_cache_items_${companyId}`);
          if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && Array.isArray(parsed.data)) {
              item = parsed.data.find((i: any) => i.id === itemId);
            }
          }
        } catch (e) {}
      }

      if (!item) {
        item = await this.getItemById(itemId);
      }
      if (!item) return null;

      // In ERP, item document already maintains current_stock and rate
      const currentStock = Number(item.current_stock !== undefined ? item.current_stock : (item.opening_qty || 0));
      const lastRate = Number(item.rate || item.purchase_price || item.opening_rate || 0);

      const result = {
        currentStock,
        totalInward: 0,
        totalOutward: 0,
        lastRate
      };
      this._itemStatsCache[cacheKey] = { data: result, timestamp: now };
      return result;
    } catch (error) {
      console.error('Error fetching item stats:', error);
      return null;
    }
  },

  // Queue for recalculation to prevent rapid redundant reads
    _recalcQueue: new Set<string>(),
    _isProcessingQueue: false,

    async recalculateItemStats(itemId: string, companyId?: string, itemData?: any) {
      if (!itemId) return;
      
      // Add to queue and wait for processing or process immediately if not too frequent
      const queueKey = `${itemId}:${companyId}`;
      this._recalcQueue.add(queueKey);
      
      if (this._isProcessingQueue) return;
      
      this._isProcessingQueue = true;
      // Small delay to coalesce multiple updates (e.g. from a voucher with many items)
      await new Promise(resolve => setTimeout(resolve, 500));
      
      try {
        const itemsToProcess = Array.from(this._recalcQueue) as string[];
        this._recalcQueue.clear();
        
        for (const key of itemsToProcess) {
          const [id, cId] = key.split(':');
          await this._executeRecalculateItemStats(id, cId, key === queueKey ? itemData : undefined);
        }
      } finally {
        this._isProcessingQueue = false;
      }
    },

    async _executeRecalculateItemStats(itemId: string, companyId?: string, itemData?: any) {
      try {
        const itemRef = doc(db, 'items', itemId);
        let effectiveItemData = itemData;
  
        if (!effectiveItemData) {
          const itemSnap = await getDoc(itemRef);
          if (!itemSnap.exists()) return;
          effectiveItemData = itemSnap.data();
        }

        const effectiveCompanyId = companyId || effectiveItemData.companyId;
        if (!effectiveCompanyId) return;

        // Retrieve all inventory entries using authoritative helper with fresh data
        const rawEntries = await this.getItemInventoryEntries(effectiveCompanyId, itemId, true);
        const uniqueVoucherIds = Array.from(new Set((rawEntries || []).map((e: any) => e.voucher_id).filter(Boolean)));
        const voucherMap = await this.getVouchersByIds(effectiveCompanyId, uniqueVoucherIds);

        const entries = (rawEntries || [])
          .map((e: any) => {
            const v = voucherMap[e.voucher_id] || {};
            const vType = (e.v_type || v.v_type || '').toString();
            const movementData = {
              ...e,
              v_type: vType,
              m_type: e.m_type || e.movement_type || e.entry_type || v.m_type || v.movement_type || ''
            };
            return {
              ...e,
              v_type: vType,
              date: e.date || v.v_date || '',
              m_type: getMovementType(movementData)
            };
          })
          .sort((a: any, b: any) => compareInventorySequence(a, b));
        
        let stock = Number(effectiveItemData.opening_qty) || 0;
        let runningAvg = Number(effectiveItemData.opening_rate) || 0;
        let runningValue = stock > 0 ? stock * runningAvg : 0;
        let lastPositiveAvg = runningAvg;

        // Track godown balances during recalculation if we want perfectly accurate global physical stock handling
        const godownBalances: Record<string, number> = {};
        (effectiveItemData.opening_godowns || []).forEach((ag: any) => {
          if (ag.godown_id) godownBalances[ag.godown_id] = Number(ag.qty) || 0;
        });

        for (const e of entries) {
          const vType = e.v_type;
          const mType = getMovementType(e);
          const qty = Number(e.qty) || 0;
          const freeQty = Number(e.free_qty) || 0;
          const rate = Number(e.rate) || 0;
          const totalEntryQty = qty + freeQty;
          const godownId = e.godown_id;

          if (vType?.toLowerCase() === 'physical stock' || e.is_physical_snapshot) {
            let adjustment = 0;
            if (!godownId) {
              adjustment = qty - stock;
              stock = qty;
            } else {
              const oldGodownStock = godownBalances[godownId] || 0;
              adjustment = qty - oldGodownStock;
              stock += adjustment;
              godownBalances[godownId] = qty;
            }

            if (stock <= 0) {
              runningValue = 0;
            } else if (adjustment > 0) {
              const unitCost = rate > 0 ? rate : (runningAvg > 0 ? runningAvg : lastPositiveAvg);
              runningValue = Math.max(0, runningValue) + adjustment * unitCost;
              runningAvg = runningValue / stock;
              if (runningAvg > 0) lastPositiveAvg = runningAvg;
            } else {
              runningValue = stock * runningAvg;
            }
          } else if (mType === 'inward') {
            const prevStock = stock;
            const inQty = totalEntryQty;
            const lineCost = qty * rate;
            stock += inQty;
            if (godownId) godownBalances[godownId] = (godownBalances[godownId] || 0) + inQty;

            if (stock > 0) {
              const unitInCost = inQty > 0 ? lineCost / inQty : rate;
              runningValue = prevStock >= 0 ? runningValue + lineCost : stock * unitInCost;
              runningAvg = runningValue / stock;
              if (runningAvg > 0) lastPositiveAvg = runningAvg;
            } else {
              runningValue = 0;
            }
          } else {
            stock -= totalEntryQty;
            if (godownId) godownBalances[godownId] = (godownBalances[godownId] || 0) - totalEntryQty;

            if (stock <= 0) {
              runningValue = 0;
            } else {
              runningValue = Math.max(0, runningValue - totalEntryQty * runningAvg);
              runningAvg = runningValue / stock;
            }
          }
        }
        
        const avgCost = Number(((stock > 0 && runningValue > 0) ? (runningValue / stock) : lastPositiveAvg).toFixed(4));

        await updateDoc(itemRef, { 
          current_stock: stock,
          avg_cost: avgCost,
          companyId: effectiveCompanyId
        });

        // Immediately update in-memory and localStorage cache
        this._updateCachedCollection('items', effectiveCompanyId, { id: itemId, current_stock: stock, avg_cost: avgCost }, 'update');
      } catch (error) {
        console.error('Error recalculating item stats:', error);
      }
    },

  _voucherEntriesByDateCache: {} as Record<string, { data: any[]; timestamp: number }>,
  _voucherEntriesByDateRangeCache: {} as Record<string, { data: any[]; timestamp: number }>,
  _inventoryEntriesByDateCache: {} as Record<string, { data: any[]; timestamp: number }>,

  async getVoucherEntriesByDate(companyId: string, asOnDate: string, forceRefresh = false): Promise<any[]> {
    if (!companyId || !asOnDate) return [];
    const targetDate = parseEntryDate(asOnDate, null);
    const targetYMD = formatToYMD(asOnDate) || asOnDate;

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoVouchers = this._getDemoData('vouchers').filter((v: any) => !v.companyId || v.companyId === companyId);
      const demoEntries = this._getDemoData('voucher_entries').filter((e: any) => !e.companyId || e.companyId === companyId);
      const vMap: Record<string, any> = {};
      const validIds = new Set<string>();
      demoVouchers.forEach((v: any) => {
        vMap[v.id] = v;
        if (parseEntryDate(v.v_date, v.createdAt) <= targetDate) validIds.add(v.id);
      });
      return demoEntries
        .filter((e: any) => validIds.has(e.voucher_id))
        .map((e: any) => ({ ...e, v_date: vMap[e.voucher_id]?.v_date }));
    }

    const cacheKey = `${companyId}_${targetYMD}`;
    const now = Date.now();
    const TTL = 1800000; // 30 minutes
    if (!forceRefresh && this._voucherEntriesByDateCache?.[cacheKey] && (now - this._voucherEntriesByDateCache[cacheKey].timestamp < TTL)) {
      return this._voucherEntriesByDateCache[cacheKey].data;
    }

    let staleData: any[] | null = this._voucherEntriesByDateCache?.[cacheKey]?.data || null;
    try {
      const persisted = localStorage.getItem(`entries_by_date_${cacheKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && Array.isArray(parsed.data)) {
          if (!staleData) staleData = parsed.data;
          if (!forceRefresh && (now - (parsed.timestamp || 0) < TTL)) {
            if (!this._voucherEntriesByDateCache) this._voucherEntriesByDateCache = {};
            this._voucherEntriesByDateCache[cacheKey] = parsed;
            return parsed.data;
          }
        }
      }
    } catch {}

    const deriveFromCachedCollections = () => {
      const cachedV = this.getCachedCollectionSnapshot('vouchers', companyId);
      const cachedE = this.getCachedCollectionSnapshot('voucher_entries', companyId);
      if (!cachedV || !cachedE) return null;
      const vMap: Record<string, any> = {};
      const validIds = new Set<string>();
      cachedV.forEach((v: any) => {
        vMap[v.id] = v;
        if (parseEntryDate(v.v_date, v.createdAt) <= targetDate) validIds.add(v.id);
      });
      return cachedE
        .filter((e: any) => validIds.has(e.voucher_id))
        .map((e: any) => ({ ...e, v_date: vMap[e.voucher_id]?.v_date }));
    };

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline || isResourceExhaustedCooldownActive()) {
      if (staleData) {
        markCacheFallbackUsed('entries_by_date');
        return staleData;
      }
      const derived = deriveFromCachedCollections();
      if (derived) {
        markCacheFallbackUsed('entries_by_date');
        return derived;
      }
      return [];
    }

    try {
      let vouchers: any[] = [];
      let allEntries: any[] = [];
      let hasQueryError = false;
      let anyFromCache = false;

      let usedFallbackLimit = false;
      let vRes = await getDocsWithStatus(query(
        collection(db, 'vouchers'),
        where('companyId', '==', companyId),
        where('v_date', '<=', targetYMD),
        limit(1500)
      ));

      if (vRes.queryError && !isResourceExhaustedCooldownActive()) {
        usedFallbackLimit = true;
        vRes = await getDocsWithStatus(query(
          collection(db, 'vouchers'),
          where('companyId', '==', companyId),
          limit(500)
        ));
      }

      const vLimit = usedFallbackLimit ? 500 : 1500;
      let isTruncated = false;

      if (vRes.queryError) {
        hasQueryError = true;
      } else {
        if (vRes.fromCache) anyFromCache = true;
        else this.trackQuota(companyId, vRes.snap.size || 1, 0);
        isTruncated = vRes.snap.size >= vLimit;
        if (isTruncated) {
          console.warn(`[erpService] getVoucherEntriesByDate hit limit(${vLimit}) for ${companyId}; results may be truncated.`);
        }
        vouchers = vRes.snap.docs
          .map((d: any) => ({ ...(d.data() as any), id: d.id }))
          .filter((v: any) => parseEntryDate(v.v_date, v.createdAt) <= targetDate);
      }

      if (!hasQueryError && vouchers.length > 0 && !isResourceExhaustedCooldownActive()) {
        const voucherIds = vouchers.map((v: any) => v.id);
        for (let i = 0; i < voucherIds.length; i += 30) {
          const chunk = voucherIds.slice(i, i + 30);
          const eRes = await getDocsWithStatus(query(
            collection(db, 'voucher_entries'),
            where('companyId', '==', companyId),
            where('voucher_id', 'in', chunk)
          ));
          if (eRes.queryError) {
            hasQueryError = true;
            break;
          }
          if (eRes.fromCache) anyFromCache = true;
          else this.trackQuota(companyId, eRes.snap.size || 1, 0);
          allEntries.push(...eRes.snap.docs.map((d: any) => ({ ...d.data(), id: d.id })));
        }
      }

      if (hasQueryError) {
        if (staleData) {
          markCacheFallbackUsed('entries_by_date');
          return staleData;
        }
        const derived = deriveFromCachedCollections();
        if (derived) {
          markCacheFallbackUsed('entries_by_date');
          return derived;
        }
        return [];
      }

      const voucherMap: Record<string, any> = {};
      vouchers.forEach((v: any) => {
        voucherMap[v.id] = v;
      });

      const result = allEntries.map((e: any) => ({
        ...e,
        v_date: voucherMap[e.voucher_id]?.v_date
      }));
      if (isTruncated) {
        Object.defineProperty(result, 'isTruncated', { value: true, enumerable: false, configurable: true });
      }

      if (!anyFromCache && !isTruncated && !isResourceExhaustedCooldownActive()) {
        if (!this._voucherEntriesByDateCache) this._voucherEntriesByDateCache = {};
        this._voucherEntriesByDateCache[cacheKey] = { data: result, timestamp: now };
        try {
          localStorage.setItem(`entries_by_date_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
        } catch {}
      }

      return result;
    } catch (error) {
      if (staleData) {
        markCacheFallbackUsed('entries_by_date');
        return staleData;
      }
      const derived = deriveFromCachedCollections();
      if (derived) {
        markCacheFallbackUsed('entries_by_date');
        return derived;
      }
      console.error('Error in getVoucherEntriesByDate:', error);
      return [];
    }
  },

  async getVoucherEntriesByDateRange(companyId: string, startDate: string, endDate: string, forceRefresh = false) {
    if (!companyId || !startDate || !endDate) return [];
    const fromYMD = formatToYMD(startDate) || startDate;
    const toYMD = formatToYMD(endDate) || endDate;

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoVouchers = this._getDemoData('vouchers').filter((v: any) => !v.companyId || v.companyId === companyId);
      const demoEntries = this._getDemoData('voucher_entries').filter((e: any) => !e.companyId || e.companyId === companyId);
      const vMap: Record<string, any> = {};
      const validIds = new Set<string>();
      demoVouchers.forEach((v: any) => {
        vMap[v.id] = v;
        if (v.v_date >= fromYMD && v.v_date <= toYMD) validIds.add(v.id);
      });
      return demoEntries
        .filter((e: any) => validIds.has(e.voucher_id))
        .map((e: any) => ({ ...e, v_date: vMap[e.voucher_id]?.v_date }));
    }

    const cacheKey = `${companyId}_${fromYMD}_${toYMD}`;
    const now = Date.now();
    const TTL = 1800000; // 30 minutes
    if (!forceRefresh && this._voucherEntriesByDateRangeCache?.[cacheKey] && (now - this._voucherEntriesByDateRangeCache[cacheKey].timestamp < TTL)) {
      return this._voucherEntriesByDateRangeCache[cacheKey].data;
    }

    let staleData: any[] | null = this._voucherEntriesByDateRangeCache?.[cacheKey]?.data || null;
    try {
      const persisted = localStorage.getItem(`entries_range_${cacheKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && Array.isArray(parsed.data)) {
          if (!staleData) staleData = parsed.data;
          if (!forceRefresh && (now - (parsed.timestamp || 0) < TTL)) {
            if (!this._voucherEntriesByDateRangeCache) this._voucherEntriesByDateRangeCache = {};
            this._voucherEntriesByDateRangeCache[cacheKey] = parsed;
            return parsed.data;
          }
        }
      }
    } catch {}

    const deriveFromCachedCollections = () => {
      const cachedV = this.getCachedCollectionSnapshot('vouchers', companyId);
      const cachedE = this.getCachedCollectionSnapshot('voucher_entries', companyId);
      if (!cachedV || !cachedE) return null;
      const vMap: Record<string, any> = {};
      const validIds = new Set<string>();
      cachedV.forEach((v: any) => {
        vMap[v.id] = v;
        if (v.v_date >= fromYMD && v.v_date <= toYMD) validIds.add(v.id);
      });
      return cachedE
        .filter((e: any) => validIds.has(e.voucher_id))
        .map((e: any) => ({ ...e, v_date: vMap[e.voucher_id]?.v_date }));
    };

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline || isResourceExhaustedCooldownActive()) {
      if (staleData) {
        markCacheFallbackUsed('entries_range');
        return staleData;
      }
      const derived = deriveFromCachedCollections();
      if (derived) {
        markCacheFallbackUsed('entries_range');
        return derived;
      }
      return [];
    }

    try {
      let vouchers: any[] = [];
      let allEntries: any[] = [];
      let hasQueryError = false;
      let anyFromCache = false;

      let usedFallbackLimit = false;
      let vRes = await getDocsWithStatus(query(
        collection(db, 'vouchers'),
        where('companyId', '==', companyId),
        where('v_date', '>=', fromYMD),
        where('v_date', '<=', toYMD),
        limit(1500)
      ));

      if (vRes.queryError && !isResourceExhaustedCooldownActive()) {
        usedFallbackLimit = true;
        vRes = await getDocsWithStatus(query(
          collection(db, 'vouchers'),
          where('companyId', '==', companyId),
          limit(500)
        ));
      }

      const vLimit = usedFallbackLimit ? 500 : 1500;
      let isTruncated = false;

      if (vRes.queryError) {
        hasQueryError = true;
      } else {
        if (vRes.fromCache) anyFromCache = true;
        else this.trackQuota(companyId, vRes.snap.size || 1, 0);
        isTruncated = vRes.snap.size >= vLimit;
        if (isTruncated) {
          console.warn(`[erpService] getVoucherEntriesByDateRange hit limit(${vLimit}) for ${companyId}; results may be truncated.`);
        }
        vouchers = vRes.snap.docs
          .map((d: any) => ({ ...(d.data() as any), id: d.id }))
          .filter((v: any) => v.v_date >= fromYMD && v.v_date <= toYMD);
      }

      if (!hasQueryError && vouchers.length > 0 && !isResourceExhaustedCooldownActive()) {
        const voucherIds = vouchers.map((v: any) => v.id);
        for (let i = 0; i < voucherIds.length; i += 30) {
          const chunk = voucherIds.slice(i, i + 30);
          const eRes = await getDocsWithStatus(query(
            collection(db, 'voucher_entries'),
            where('companyId', '==', companyId),
            where('voucher_id', 'in', chunk)
          ));
          if (eRes.queryError) {
            hasQueryError = true;
            break;
          }
          if (eRes.fromCache) anyFromCache = true;
          else this.trackQuota(companyId, eRes.snap.size || 1, 0);
          allEntries.push(...eRes.snap.docs.map((d: any) => ({ ...d.data(), id: d.id })));
        }
      }

      if (hasQueryError) {
        if (staleData) {
          markCacheFallbackUsed('entries_range');
          return staleData;
        }
        const derived = deriveFromCachedCollections();
        if (derived) {
          markCacheFallbackUsed('entries_range');
          return derived;
        }
        return [];
      }

      const voucherMap: Record<string, any> = {};
      vouchers.forEach((v: any) => {
        voucherMap[v.id] = v;
      });

      const result = allEntries.map((e: any) => ({
        ...e,
        v_date: voucherMap[e.voucher_id]?.v_date
      }));
      if (isTruncated) {
        Object.defineProperty(result, 'isTruncated', { value: true, enumerable: false, configurable: true });
      }

      if (!anyFromCache && !isTruncated && !isResourceExhaustedCooldownActive()) {
        if (!this._voucherEntriesByDateRangeCache) this._voucherEntriesByDateRangeCache = {};
        this._voucherEntriesByDateRangeCache[cacheKey] = { data: result, timestamp: now };
        try {
          localStorage.setItem(`entries_range_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
        } catch {}
      }

      return result;
    } catch (error) {
      if (staleData) {
        markCacheFallbackUsed('entries_range');
        return staleData;
      }
      const derived = deriveFromCachedCollections();
      if (derived) {
        markCacheFallbackUsed('entries_range');
        return derived;
      }
      console.error('Error in getVoucherEntriesByDateRange:', error);
      return [];
    }
  },

  async getInventoryEntriesGrouped(companyId: string): Promise<any[]> {
    try {
      return await this.getCollection('inventory_entries', companyId);
    } catch (error) {
      console.error('Error in getInventoryEntriesGrouped:', error);
      return [];
    }
  },

  async getInventoryEntriesByDate(companyId: string, startDate: string, endDate: string, forceRefresh = false): Promise<any[]> {
    if (!companyId || !startDate || !endDate) return [];
    const fromYMD = formatToYMD(startDate) || startDate;
    const toYMD = formatToYMD(endDate) || endDate;

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._getDemoData('inventory_entries').filter((e: any) => {
        if (e.companyId && e.companyId !== companyId) return false;
        const d = e.date || '';
        return d >= fromYMD && d <= toYMD;
      });
    }

    const cacheKey = `${companyId}_${fromYMD}_${toYMD}`;
    const now = Date.now();
    const TTL = 1800000; // 30 minutes
    if (!forceRefresh && this._inventoryEntriesByDateCache?.[cacheKey] && (now - this._inventoryEntriesByDateCache[cacheKey].timestamp < TTL)) {
      return this._inventoryEntriesByDateCache[cacheKey].data;
    }

    let staleData: any[] | null = this._inventoryEntriesByDateCache?.[cacheKey]?.data || null;
    try {
      const persisted = localStorage.getItem(`inv_entries_range_${cacheKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && Array.isArray(parsed.data)) {
          if (!staleData) staleData = parsed.data;
          if (!forceRefresh && (now - (parsed.timestamp || 0) < TTL)) {
            if (!this._inventoryEntriesByDateCache) this._inventoryEntriesByDateCache = {};
            this._inventoryEntriesByDateCache[cacheKey] = parsed;
            return parsed.data;
          }
        }
      }
    } catch {}

    const deriveFromCachedInv = () => {
      const cachedInv = this.getCachedCollectionSnapshot('inventory_entries', companyId);
      if (!cachedInv) return null;
      return cachedInv.filter((e: any) => {
        const d = e.date || '';
        return d >= fromYMD && d <= toYMD;
      });
    };

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline || isResourceExhaustedCooldownActive()) {
      if (staleData) {
        markCacheFallbackUsed('inv_entries_range');
        return staleData;
      }
      const derived = deriveFromCachedInv();
      if (derived) {
        markCacheFallbackUsed('inv_entries_range');
        return derived;
      }
      return [];
    }

    try {
      let usedFallbackLimit = false;
      let res = await getDocsWithStatus(query(
        collection(db, 'inventory_entries'),
        where('companyId', '==', companyId),
        where('date', '>=', fromYMD),
        where('date', '<=', toYMD),
        limit(1500)
      ));

      if (res.queryError && !isResourceExhaustedCooldownActive()) {
        usedFallbackLimit = true;
        res = await getDocsWithStatus(query(
          collection(db, 'inventory_entries'),
          where('companyId', '==', companyId),
          limit(500)
        ));
      }

      if (res.queryError) {
        if (staleData) {
          markCacheFallbackUsed('inv_entries_range');
          return staleData;
        }
        const derived = deriveFromCachedInv();
        if (derived) {
          markCacheFallbackUsed('inv_entries_range');
          return derived;
        }
        return [];
      }

      const invLimit = usedFallbackLimit ? 500 : 1500;
      const isTruncated = res.snap.size >= invLimit;
      if (isTruncated) {
        console.warn(`[erpService] getInventoryEntriesByDate hit limit(${invLimit}) for ${companyId}; results may be truncated.`);
      }

      if (!res.fromCache) {
        this.trackQuota(companyId, res.snap.size || 1, 0);
      }

      const result = res.snap.docs
        .map((d: any) => ({ ...(d.data() as any), id: d.id }))
        .filter((e: any) => {
          const d = e.date || '';
          return d >= fromYMD && d <= toYMD;
        });
      if (isTruncated) {
        Object.defineProperty(result, 'isTruncated', { value: true, enumerable: false, configurable: true });
      }

      if (res.fromCache && result.length === 0) {
        if (staleData) return staleData;
        const derived = deriveFromCachedInv();
        if (derived) return derived;
      }

      if (!res.fromCache && !isTruncated && !isResourceExhaustedCooldownActive()) {
        if (!this._inventoryEntriesByDateCache) this._inventoryEntriesByDateCache = {};
        this._inventoryEntriesByDateCache[cacheKey] = { data: result, timestamp: now };
        try {
          localStorage.setItem(`inv_entries_range_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
        } catch {}
      }

      return result;
    } catch (error) {
      if (staleData) {
        markCacheFallbackUsed('inv_entries_range');
        return staleData;
      }
      const derived = deriveFromCachedInv();
      if (derived) {
        markCacheFallbackUsed('inv_entries_range');
        return derived;
      }
      console.error('Error in getInventoryEntriesByDate:', error);
      return [];
    }
  },

  async getItemInventoryEntries(companyId: string, itemId: string, forceRefresh = false): Promise<any[]> {
    if (!companyId || !itemId) return [];
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoInv = this._getDemoData('inventory_entries');
      return demoInv.filter((e: any) => String(e.item_id) === String(itemId));
    }

    const cacheKey = `${companyId}_${itemId}`;
    const now = Date.now();
    const CACHE_TTL = 900000; // 15 minutes

    // 1. Check in-memory item entries cache
    if (!forceRefresh && this._itemInventoryEntriesCache[cacheKey] && (now - this._itemInventoryEntriesCache[cacheKey].timestamp < CACHE_TTL)) {
      return this._itemInventoryEntriesCache[cacheKey].data;
    }

    // 2. Check localStorage item entries cache
    let staleItemCache: any[] | null = this._itemInventoryEntriesCache[cacheKey]?.data || null;
    try {
      const stored = localStorage.getItem(`item_inv_entries_${cacheKey}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && Array.isArray(parsed.data)) {
          if (!staleItemCache) staleItemCache = parsed.data;
          if (!forceRefresh && (now - (parsed.timestamp || 0) < CACHE_TTL)) {
            this._itemInventoryEntriesCache[cacheKey] = parsed;
            return parsed.data;
          }
        }
      }
    } catch (e) {}

    // 3. Check generic collection cache if already in memory
    const colCacheKey = `inventory_entries_${companyId}`;
    if (!forceRefresh && this._genericCollectionsCache[colCacheKey]?.data) {
      const allCached = this._genericCollectionsCache[colCacheKey].data;
      if (Array.isArray(allCached) && allCached.length > 0) {
        const matched = allCached.filter((e: any) => String(e.item_id) === String(itemId));
        if (matched.length > 0) {
          this._itemInventoryEntriesCache[cacheKey] = { data: matched, timestamp: now };
          return matched;
        }
      }
    }

    const getFallbackItemEntries = (): any[] => {
      if (staleItemCache) return staleItemCache;
      const colSnap = this.getCachedCollectionSnapshot('inventory_entries', companyId);
      if (Array.isArray(colSnap)) {
        return colSnap.filter((e: any) => String(e.item_id) === String(itemId));
      }
      return [];
    };

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isResourceExhaustedCooldownActive() || isOffline) {
      const fallback = getFallbackItemEntries();
      if (fallback.length > 0 || staleItemCache) {
        markCacheFallbackUsed('inventory_entries');
      }
      return fallback;
    }

    try {
      const q = query(
        collection(db, 'inventory_entries'),
        where('companyId', '==', companyId),
        where('item_id', '==', itemId),
        limit(2000)
      );
      const res = await getDocsWithStatus(q);
      if (res.queryError) {
        markCacheFallbackUsed('inventory_entries');
        return getFallbackItemEntries();
      }
      let anyFromCache = Boolean(res.fromCache);
      let entries = res.snap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id }));
      if (!res.fromCache) {
        this.trackQuota(companyId, res.snap.size || 1, 0);
      }

      // Fallback check if item_id was stored as number
      if (entries.length === 0 && !isNaN(Number(itemId)) && !isResourceExhaustedCooldownActive()) {
        const qNum = query(
          collection(db, 'inventory_entries'),
          where('companyId', '==', companyId),
          where('item_id', '==', Number(itemId)),
          limit(2000)
        );
        const resNum = await getDocsWithStatus(qNum);
        if (!resNum.queryError) {
          if (resNum.fromCache) anyFromCache = true;
          if (!resNum.snap.empty) {
            entries = resNum.snap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id }));
            if (!resNum.fromCache) {
              this.trackQuota(companyId, resNum.snap.size || 1, 0);
            }
          }
        }
      }

      if (anyFromCache && entries.length === 0) {
        return getFallbackItemEntries();
      }

      if (!anyFromCache) {
        this._itemInventoryEntriesCache[cacheKey] = { data: entries, timestamp: now };
        try {
          localStorage.setItem(`item_inv_entries_${cacheKey}`, JSON.stringify({ data: entries, timestamp: now }));
        } catch (e) {}
      }

      return entries;
    } catch (err) {
      console.error('Error in getItemInventoryEntries:', err);
      return getFallbackItemEntries();
    }
  },

  async getVouchersByIds(companyId: string, voucherIds: string[]): Promise<Record<string, any>> {
    const results: Record<string, any> = {};
    if (!companyId || !voucherIds || voucherIds.length === 0) return results;

    const uniqueIds = Array.from(new Set(voucherIds.filter(Boolean)));
    if (uniqueIds.length === 0) return results;

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoVouchers = this._getDemoData('vouchers');
      uniqueIds.forEach(id => {
        const v = demoVouchers.find((item: any) => item.id === id);
        if (v) results[id] = v;
      });
      return results;
    }

    const missingIds: string[] = [];
    const now = Date.now();

    // 1. Check memory caches first (0 reads)
    uniqueIds.forEach(id => {
      if (
        this._voucherDetailCache[id] &&
        (now - this._voucherDetailCache[id].timestamp < 3600000) &&
        this._hasFullVoucherArrays(this._voucherDetailCache[id].data)
      ) {
        results[id] = this._voucherDetailCache[id].data;
      } else if (this._voucherHeaderCache[id] && (now - this._voucherHeaderCache[id].timestamp < 3600000)) {
        results[id] = this._voucherHeaderCache[id].data;
      } else {
        missingIds.push(id);
      }
    });

    // 2. Check localStorage voucher detail caches (do NOT populate _voucherDetailCache unless full details exist)
    if (missingIds.length > 0) {
      for (let i = missingIds.length - 1; i >= 0; i--) {
        const id = missingIds[i];
        try {
          const stored = localStorage.getItem(`voucher_detail_${id}`);
          if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && parsed.data && (now - (parsed.timestamp || 0) < 3600000)) {
              results[id] = parsed.data;
              if (this._hasFullVoucherArrays(parsed.data)) {
                this._voucherDetailCache[id] = parsed;
              } else {
                this._voucherHeaderCache[id] = parsed;
              }
              missingIds.splice(i, 1);
            }
          }
        } catch (e) {}
      }
    }

    // 3. Also check col_cache_vouchers if populated (store in _voucherHeaderCache, NEVER poison _voucherDetailCache)
    if (missingIds.length > 0) {
      try {
        const storedCol = localStorage.getItem(`col_cache_vouchers_${companyId}`);
        if (storedCol) {
          const parsedCol = JSON.parse(storedCol);
          if (parsedCol && Array.isArray(parsedCol.data)) {
            for (let i = missingIds.length - 1; i >= 0; i--) {
              const id = missingIds[i];
              const found = parsedCol.data.find((v: any) => v.id === id);
              if (found) {
                results[id] = found;
                if (this._hasFullVoucherArrays(found)) {
                  this._voucherDetailCache[id] = { data: found, timestamp: now };
                } else {
                  this._voucherHeaderCache[id] = { data: found, timestamp: now };
                }
                missingIds.splice(i, 1);
              }
            }
          }
        }
      } catch (e) {}
    }

    if (missingIds.length === 0) return results;

    // 4. Fetch missing vouchers from Firestore in chunks of 30 (store ONLY in _voucherHeaderCache so _voucherDetailCache is never poisoned)
    for (let i = 0; i < missingIds.length; i += 30) {
      const chunk = missingIds.slice(i, i + 30);
      try {
        const docSnaps = await Promise.all(chunk.map(id => getDoc(doc(db, 'vouchers', id))));
        const validSnaps = docSnaps.filter(s => s && s.exists());
        this.trackQuota(companyId, validSnaps.length || 1, 0);
        validSnaps.forEach(s => {
          const data = { ...(s.data() as any), id: s.id };
          results[s.id] = data;
          if (this._hasFullVoucherArrays(data)) {
            this._voucherDetailCache[s.id] = { data, timestamp: now };
          } else {
            this._voucherHeaderCache[s.id] = { data, timestamp: now };
          }
        });
      } catch (chunkErr) {
        console.warn('Vouchers chunk fetch failed:', chunkErr);
      }
    }

    return results;
  },

  async getLedgerMovementBeforeDate(companyId: string, ledgerId: string, date: string): Promise<number> {
    if (!companyId || !ledgerId || !date) return 0;
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoEntries = this._getDemoData('voucher_entries');
      return (Array.isArray(demoEntries) ? demoEntries : []).reduce((sum: number, e: any) => {
        if (String(e.ledger_id) === String(ledgerId) && e.date && e.date < date) {
          return sum + ((Number(e.debit) || 0) - (Number(e.credit) || 0));
        }
        return sum;
      }, 0);
    }

    const cacheKey = `${companyId}_${ledgerId}_${date}`;
    const now = Date.now();
    const TTL = 1800000; // 30 minutes

    if (this._ledgerMovementBeforeDateCache[cacheKey] && (now - this._ledgerMovementBeforeDateCache[cacheKey].timestamp < TTL)) {
      return this._ledgerMovementBeforeDateCache[cacheKey].data;
    }
    try {
      const stored = localStorage.getItem(`ledger_mov_before_${cacheKey}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed.data === 'number' && (now - (parsed.timestamp || 0) < TTL)) {
          this._ledgerMovementBeforeDateCache[cacheKey] = parsed;
          return parsed.data;
        }
      }
    } catch {}

    const getStaleMovement = (): number | null => {
      if (this._ledgerMovementBeforeDateCache[cacheKey] && typeof this._ledgerMovementBeforeDateCache[cacheKey].data === 'number') {
        return this._ledgerMovementBeforeDateCache[cacheKey].data;
      }
      try {
        const stored = localStorage.getItem(`ledger_mov_before_${cacheKey}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed.data === 'number') return parsed.data;
        }
      } catch {}
      const cachedEntries = this.getCachedCollectionSnapshot('voucher_entries', companyId);
      if (Array.isArray(cachedEntries)) {
        return cachedEntries.reduce((sum: number, e: any) => {
          const d = e.date || e.v_date;
          if (String(e.ledger_id) === String(ledgerId) && d && d < date) {
            return sum + ((Number(e.debit) || 0) - (Number(e.credit) || 0));
          }
          return sum;
        }, 0);
      }
      return null;
    };

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isResourceExhaustedCooldownActive() || isOffline) {
      const stale = getStaleMovement();
      if (stale !== null) {
        markCacheFallbackUsed('ledger_movement');
        return stale;
      }
      return 0;
    }

    try {
      const q = query(
        collection(db, 'voucher_entries'),
        where('companyId', '==', companyId),
        where('ledger_id', '==', ledgerId),
        limit(2000)
      );
      const res = await getDocsWithStatus(q);
      if (res.queryError) {
        const stale = getStaleMovement();
        if (stale !== null) {
          markCacheFallbackUsed('ledger_movement');
          return stale;
        }
        return 0;
      }

      if (!res.fromCache) {
        this.trackQuota(companyId, res.snap.size || 1, 0);
      }

      let movement = 0;
      res.snap.docs.forEach((d: any) => {
        const data = d.data();
        const entryDate = data.date || data.v_date;
        if (entryDate && entryDate < date) {
          movement += (Number(data.debit) || 0) - (Number(data.credit) || 0);
        }
      });

      if (!res.fromCache) {
        this._ledgerMovementBeforeDateCache[cacheKey] = { data: movement, timestamp: now };
        try {
          localStorage.setItem(`ledger_mov_before_${cacheKey}`, JSON.stringify({ data: movement, timestamp: now }));
        } catch {}
      }
      return movement;
    } catch (error) {
      console.error('Error calculating movement before date:', error);
      const stale = getStaleMovement();
      return stale !== null ? stale : 0;
    }
  },

  async getVoucherWithEntries(companyId: string, ledgerId: string, startDate: string, endDate: string): Promise<any[]> {
    if (!companyId || !ledgerId) return [];
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoVouchers = this._getDemoData('vouchers') || [];
      const demoEntries = this._getDemoData('voucher_entries') || [];
      const demoInv = this._getDemoData('inventory_entries') || [];
      const matchingVIds = new Set(
        demoEntries
          .filter((e: any) => String(e.ledger_id) === String(ledgerId) && (!e.date || (e.date >= startDate && e.date <= endDate)))
          .map((e: any) => e.voucher_id)
      );
      return demoVouchers
        .filter((v: any) => matchingVIds.has(v.id))
        .map((v: any) => ({
          ...v,
          voucher_entries: demoEntries.filter((e: any) => e.voucher_id === v.id),
          inventory: demoInv.filter((i: any) => i.voucher_id === v.id),
          serial_no: v.serial_no || v.auto_serial_no || 0
        }))
        .sort(compareLedgerVouchers);
    }

    const cacheKey = `${companyId}_${ledgerId}_${startDate}_${endDate}`;
    const now = Date.now();
    const TTL = 1800000; // 30 minutes

    if (this._voucherWithEntriesCache[cacheKey] && (now - this._voucherWithEntriesCache[cacheKey].timestamp < TTL)) {
      return this._voucherWithEntriesCache[cacheKey].data;
    }
    try {
      const stored = localStorage.getItem(`voucher_with_entries_${cacheKey}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && Array.isArray(parsed.data) && (now - (parsed.timestamp || 0) < TTL)) {
          this._voucherWithEntriesCache[cacheKey] = parsed;
          return parsed.data;
        }
      }
    } catch {}

    const getStaleVoucherWithEntries = (): any[] | null => {
      if (this._voucherWithEntriesCache[cacheKey]?.data) {
        return this._voucherWithEntriesCache[cacheKey].data;
      }
      try {
        const stored = localStorage.getItem(`voucher_with_entries_${cacheKey}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && Array.isArray(parsed.data)) return parsed.data;
        }
      } catch {}
      const cachedRange = this.getCachedVouchersByDateRange(companyId, startDate, endDate);
      if (Array.isArray(cachedRange) && cachedRange.length > 0) {
        const matched = cachedRange.filter((v: any) => {
          const entries = this._extractVoucherArrays(v).entries;
          return entries.some((e: any) => String(e.ledger_id) === String(ledgerId));
        });
        if (matched.length > 0) {
          return matched.map((v: any) => ({
            ...v,
            voucher_entries: v.voucher_entries || v.entries || [],
            inventory: v.inventory || []
          }));
        }
      }
      return null;
    };

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isResourceExhaustedCooldownActive() || isOffline) {
      const stale = getStaleVoucherWithEntries();
      if (stale) {
        markCacheFallbackUsed('voucher_with_entries');
        return stale;
      }
      return [];
    }

    try {
      // 1. Query ONLY the voucher entries for this specific ledger with safe limit
      const entriesRes = await getDocsWithStatus(query(
        collection(db, 'voucher_entries'),
        where('companyId', '==', companyId),
        where('ledger_id', '==', ledgerId),
        limit(1000)
      ));

      if (entriesRes.queryError) {
        const stale = getStaleVoucherWithEntries();
        if (stale) {
          markCacheFallbackUsed('voucher_with_entries');
          return stale;
        }
        return [];
      }

      let anyFromCache = Boolean(entriesRes.fromCache);
      let totalNetworkReads = !entriesRes.fromCache ? (entriesRes.snap.size || 1) : 0;

      const matchingEntries = entriesRes.snap.docs
        .map((d: any) => ({ ...(d.data() as any), id: d.id }))
        .filter((e: any) => {
          const d = e.date || e.v_date;
          if (!d) return true;
          return d >= startDate && d <= endDate;
        });

      if (matchingEntries.length === 0) {
        if (anyFromCache) {
          const stale = getStaleVoucherWithEntries();
          if (stale) {
            markCacheFallbackUsed('voucher_with_entries');
            return stale;
          }
          return [];
        }
        if (totalNetworkReads > 0) {
          this.trackQuota(companyId, totalNetworkReads, 0);
        }
        this._voucherWithEntriesCache[cacheKey] = { data: [], timestamp: now };
        try {
          localStorage.setItem(`voucher_with_entries_${cacheKey}`, JSON.stringify({ data: [], timestamp: now }));
        } catch {}
        return [];
      }

      const targetVoucherIds = Array.from(new Set(matchingEntries.map((e: any) => e.voucher_id).filter(Boolean)));
      if (targetVoucherIds.length === 0) {
        if (totalNetworkReads > 0) {
          this.trackQuota(companyId, totalNetworkReads, 0);
        }
        return [];
      }

      // 2. Fetch only the matching vouchers and their sibling entries in small chunks (up to 30)
      const vouchers: any[] = [];
      const allSiblingEntries: any[] = [];
      const allInvEntries: any[] = [];
      let hasSubqueryError = false;

      for (let i = 0; i < targetVoucherIds.length; i += 30) {
        const chunk = targetVoucherIds.slice(i, i + 30);
        const [vRes, sRes, iRes] = await Promise.all([
          getDocsWithStatus(query(collection(db, 'vouchers'), where('companyId', '==', companyId), where(documentId(), 'in', chunk), limit(30))),
          getDocsWithStatus(query(collection(db, 'voucher_entries'), where('companyId', '==', companyId), where('voucher_id', 'in', chunk), limit(1000))),
          getDocsWithStatus(query(collection(db, 'inventory_entries'), where('companyId', '==', companyId), where('voucher_id', 'in', chunk), limit(1000)))
        ]);
        if (vRes.queryError || sRes.queryError || iRes.queryError) {
          hasSubqueryError = true;
        }
        if (vRes.fromCache || sRes.fromCache || iRes.fromCache) {
          anyFromCache = true;
        }
        if (!vRes.queryError && !vRes.fromCache) totalNetworkReads += vRes.snap.size || 0;
        if (!sRes.queryError && !sRes.fromCache) totalNetworkReads += sRes.snap.size || 0;
        if (!iRes.queryError && !iRes.fromCache) totalNetworkReads += iRes.snap.size || 0;

        vouchers.push(...vRes.snap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id })));
        allSiblingEntries.push(...sRes.snap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id })));
        allInvEntries.push(...iRes.snap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id })));
      }

      if (totalNetworkReads > 0) {
        this.trackQuota(companyId, totalNetworkReads, 0);
      }

      const result = vouchers.map((v: any) => ({
        ...v,
        voucher_entries: allSiblingEntries.filter((e: any) => e.voucher_id === v.id),
        inventory: allInvEntries.filter((i: any) => i.voucher_id === v.id),
        serial_no: v.serial_no || v.auto_serial_no || 0
      })).sort(compareLedgerVouchers);

      if (hasSubqueryError) {
        const stale = getStaleVoucherWithEntries();
        if (stale) {
          markCacheFallbackUsed('voucher_with_entries');
          return stale;
        }
        return result;
      }

      if (!anyFromCache) {
        this._voucherWithEntriesCache[cacheKey] = { data: result, timestamp: now };
        try {
          localStorage.setItem(`voucher_with_entries_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
        } catch {}
      }
      return result;
    } catch (err) {
      console.error('Error in getVoucherWithEntries:', err);
      const stale = getStaleVoucherWithEntries();
      if (stale) {
        markCacheFallbackUsed('voucher_with_entries');
        return stale;
      }
      return [];
    }
  },

  // Dashboard Stats
  async getDashboardStats(companyId: string, fromDate?: string, toDate?: string, forceRefresh = false) {
    const cacheKey = `${companyId}_${fromDate}_${toDate}`;
    const now = Date.now();
    
    // Increased cache TTL for dashboard stats to 30 minutes to save reads
    const DASHBOARD_TTL = 1800000; 
    
    if (!forceRefresh && this._dashboardStatsCache[cacheKey] && (now - this._dashboardStatsCache[cacheKey].timestamp < DASHBOARD_TTL)) {
      return this._dashboardStatsCache[cacheKey].data;
    }

    try {
      const persisted = localStorage.getItem(`dashboard_stats_${cacheKey}`);
      if (!forceRefresh && persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && (now - (parsed.timestamp || 0) < DASHBOARD_TTL)) {
          this._dashboardStatsCache[cacheKey] = parsed;
          return parsed.data;
        }
      }
    } catch (e) {}

    if (!forceRefresh) {
      const l2 = await cacheService.get<any>(`dashboard_stats:${cacheKey}`, { ttlMs: DASHBOARD_TTL });
      if (l2) {
        this._dashboardStatsCache[cacheKey] = { data: l2, timestamp: now };
        return l2;
      }
    }

    return cacheService.dedupeInFlight(`dashboard_stats:${cacheKey}`, async () => {
    try {
      let q;
      // Optimization: For free quota saving, we limit the documents fetched severely
      // Large companies should move to a summarized document
      if (fromDate && toDate) {
        q = query(
          collection(db, 'vouchers'), 
          where('companyId', '==', companyId),
          where('v_date', '>=', fromDate),
          where('v_date', '<=', toDate),
          limit(300) // Lowered cap to save reads on broad ranges
        );
      } else {
        q = query(
          collection(db, 'vouchers'), 
          where('companyId', '==', companyId),
          orderBy('v_date', 'desc'),
          limit(200) // Lowered limit for dashboard
        );
      }

      // We use getDocsWithStatus instead of onSnapshot for dashboard to save persistent read cost and protect cache
      const [vRes, items, ledgers] = await Promise.all([
        getDocsWithStatus(q),
        this.getItems(companyId, forceRefresh),
        this.getLedgers(companyId, forceRefresh)
      ]);

      if (vRes.queryError) {
        if (this._dashboardStatsCache[cacheKey]?.data) {
          markCacheFallbackUsed('dashboard_stats');
          return { ...this._dashboardStatsCache[cacheKey].data, _isCachedFallback: true };
        }
        try {
          const stale = localStorage.getItem(`dashboard_stats_${cacheKey}`);
          if (stale) {
            const parsed = JSON.parse(stale);
            if (parsed?.data) {
              markCacheFallbackUsed('dashboard_stats');
              return { ...parsed.data, _isCachedFallback: true };
            }
          }
        } catch {}
        const swrStats = this.getCachedData('dashboard_stats', companyId);
        if (swrStats) {
          markCacheFallbackUsed('dashboard_stats');
          return { ...swrStats, _isCachedFallback: true };
        }
        return { revenue: 0, profit: 0, sales: 0, purchase: 0, payment: 0, receipt: 0, activeLedgers: ledgers.length || 0, stockValue: 0, chartData: [], _isErrorFallback: true };
      }

      const vouchersSnap = vRes.snap;
      if (!vRes.fromCache) {
        this.trackQuota(companyId, vouchersSnap.size || 1, 0);
      }

      const vDocs = vouchersSnap.docs.map((d: any) => d.data());
      
      const stats = {
        sales: vDocs.filter((v: any) => v.v_type === 'Sales').reduce((sum: number, v: any) => sum + (v.total_amount || 0), 0),
        purchase: vDocs.filter((v: any) => v.v_type === 'Purchase').reduce((sum: number, v: any) => sum + (v.total_amount || 0), 0),
        payment: vDocs.filter((v: any) => v.v_type === 'Payment').reduce((sum: number, v: any) => sum + (v.total_amount || 0), 0),
        receipt: vDocs.filter((v: any) => v.v_type === 'Receipt').reduce((sum: number, v: any) => sum + (v.total_amount || 0), 0),
        stockValue: items.reduce((sum: number, i: any) => sum + ((Number(i.current_stock) || 0) * (Number(i.avg_cost || i.purchase_price) || 0)), 0),
        revenue: 0, 
        profit: 0,
        activeLedgers: ledgers.length,
        chartData: [] as any[]
      };

      stats.revenue = Number(stats.sales) || 0;
      stats.profit = (Number(stats.sales) || 0) - (Number(stats.purchase) || 0);

      // Generate dynamic months based on range or default to 12 months
      let chartData: any[] = [];
      if (fromDate && toDate) {
        const start = new Date(fromDate);
        const end = new Date(toDate);
        const curr = new Date(start.getFullYear(), start.getMonth(), 1);
        
        while (curr <= end) {
          chartData.push({
            name: curr.toLocaleString('default', { month: 'short' }),
            month: curr.getMonth(),
            year: curr.getFullYear(),
            value: 0,
            expense: 0,
            profit: 0
          });
          curr.setMonth(curr.getMonth() + 1);
        }
      } else {
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        chartData = months.map((m, i) => ({ name: m, month: i, year: new Date().getFullYear(), value: 0, expense: 0, profit: 0 }));
      }
      
      vDocs.forEach((v: any) => {
        const dateString = v.v_date;
        const date = new Date(dateString);
        if (!isNaN(date.getTime())) {
          const month = date.getMonth();
          const year = date.getFullYear();
          
          const monthData = chartData.find(d => d.month === month && d.year === year);
          if (monthData) {
            if (v.v_type === 'Sales') monthData.value += (Number(v.total_amount) || 0);
            if (v.v_type === 'Purchase') monthData.expense += (Number(v.total_amount) || 0);
            monthData.profit = (Number(monthData.value) || 0) - (Number(monthData.expense) || 0);
          }
        }
      });

      stats.chartData = chartData;

      // Save to cache
      this._dashboardStatsCache[cacheKey] = {
        data: stats,
        timestamp: now
      };
      cacheService.set(`dashboard_stats:${cacheKey}`, stats, { ttlMs: DASHBOARD_TTL });
      try {
        localStorage.setItem(`dashboard_stats_${cacheKey}`, JSON.stringify({ data: stats, timestamp: now }));
      } catch (e) {}

      return stats;
    } catch (err) {
      console.error('Error getting dashboard stats:', err);
      if (this._dashboardStatsCache[cacheKey]?.data) {
        markCacheFallbackUsed('dashboard_stats');
        return { ...this._dashboardStatsCache[cacheKey].data, _isCachedFallback: true };
      }
      try {
        const stale = localStorage.getItem(`dashboard_stats_${cacheKey}`);
        if (stale) {
          const parsed = JSON.parse(stale);
          if (parsed?.data) {
            markCacheFallbackUsed('dashboard_stats');
            return { ...parsed.data, _isCachedFallback: true };
          }
        }
      } catch {}
      const swrStats = this.getCachedData('dashboard_stats', companyId);
      if (swrStats) {
        markCacheFallbackUsed('dashboard_stats');
        return { ...swrStats, _isCachedFallback: true };
      }
      return { revenue: 0, profit: 0, sales: 0, purchase: 0, payment: 0, receipt: 0, activeLedgers: 0, stockValue: 0, chartData: [], _isErrorFallback: true };
    }
    });
  },

  _recentVouchersCache: {} as Record<string, { data: any[], timestamp: number }>,

  async getRecentVouchers(companyId: string, limitCount = 5): Promise<any[]> {
    const cacheKey = `${companyId}_${limitCount}`;
    const RECENT_VOUCHERS_TTL = 600000; // 10 minutes TTL
    const now = Date.now();
    
    if (this._recentVouchersCache[cacheKey] && (now - this._recentVouchersCache[cacheKey].timestamp < RECENT_VOUCHERS_TTL)) {
      return this._recentVouchersCache[cacheKey].data;
    }

    const l2Cached = await cacheService.get<any[]>(`recent_vouchers:${cacheKey}`, { ttlMs: RECENT_VOUCHERS_TTL });
    if (Array.isArray(l2Cached)) {
      this._recentVouchersCache[cacheKey] = { data: l2Cached, timestamp: now };
      return l2Cached;
    }

    const getStaleRecentVouchers = () => {
      if (this._recentVouchersCache[cacheKey]?.data) return this._recentVouchersCache[cacheKey].data;
      const syncStale = cacheService.getSync<any[]>(`recent_vouchers:${cacheKey}`, { allowStale: true, trackTelemetry: false });
      if (Array.isArray(syncStale) && syncStale.length > 0) return syncStale;
      const swr = this.getCachedData('dashboard_recent_vouchers', companyId);
      if (Array.isArray(swr) && swr.length > 0) return swr;
      const cachedVouchers = this.getCachedCollectionSnapshot('vouchers', companyId);
      if (Array.isArray(cachedVouchers) && cachedVouchers.length > 0) {
        return [...cachedVouchers]
          .sort((a: any, b: any) => String(b.v_date || '').localeCompare(String(a.v_date || '')))
          .slice(0, limitCount);
      }
      return null;
    };

    return cacheService.dedupeInFlight(`recent_vouchers:${cacheKey}`, async () => {
      try {
        const q = query(
          collection(db, 'vouchers'), 
          where('companyId', '==', companyId),
          orderBy('v_date', 'desc'),
          limit(limitCount)
        );
        const vRes = await getDocsWithStatus(q);
        if (vRes.queryError) {
          const stale = getStaleRecentVouchers();
          if (stale) {
            markCacheFallbackUsed('recent_vouchers');
            return stale;
          }
          return [];
        }

        const snapshot = vRes.snap;
        if (!vRes.fromCache) {
          this.trackQuota(companyId, snapshot.size || 1, 0);
        }
        const vouchers = snapshot.docs.map((doc: any) => ({ ...(doc.data() as any), id: doc.id }));
        
        if (vouchers.length === 0) return [];

        const vIds = vouchers.map(v => v.id);
        const allInv: any[] = [];
        let hasInvQueryError = false;
        
        // Only fetch inventory for these specific vouchers (company-scoped for Firestore rules)
        if (!isResourceExhaustedCooldownActive()) {
          for (let i = 0; i < vIds.length; i += 30) {
            const chunk = vIds.slice(i, i + 30);
            const invRes = await getDocsWithStatus(query(
              collection(db, 'inventory_entries'),
              where('companyId', '==', companyId),
              where('voucher_id', 'in', chunk)
            ));
            if (invRes.queryError) {
              hasInvQueryError = true;
              console.error('getRecentVouchers inventory_entries query failed:', invRes.queryError);
            } else {
              if (!invRes.fromCache) this.trackQuota(companyId, invRes.snap.size || 1, 0);
              allInv.push(...invRes.snap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id })));
            }
          }
        }

        const staleRecent = (hasInvQueryError || isResourceExhaustedCooldownActive()) ? getStaleRecentVouchers() : null;
        const staleInvMap = new Map<string, any[]>(
          Array.isArray(staleRecent) ? staleRecent.map((sv: any) => [sv.id, Array.isArray(sv.inventory) ? sv.inventory : []]) : []
        );
        const cachedCollectionInv = (hasInvQueryError || isResourceExhaustedCooldownActive())
          ? this.getCachedCollectionSnapshot('inventory_entries', companyId)
          : null;

        const result = vouchers.map(v => {
          let voucherInv = allInv.filter((i: any) => i.voucher_id === v.id);
          if (voucherInv.length === 0 && (hasInvQueryError || isResourceExhaustedCooldownActive())) {
            const embedded = this._extractVoucherArrays(v).inventory;
            if (embedded.length > 0) {
              voucherInv = embedded;
            } else if (this._voucherDetailCache[v.id]?.data?.inventory?.length > 0) {
              voucherInv = this._voucherDetailCache[v.id].data.inventory;
            } else if (Array.isArray(cachedCollectionInv)) {
              voucherInv = cachedCollectionInv.filter((i: any) => i.voucher_id === v.id);
            } else if ((staleInvMap.get(v.id)?.length || 0) > 0) {
              voucherInv = staleInvMap.get(v.id)!;
            }
          }
          return {
            ...v,
            inventory: voucherInv,
            item_names: (v as any).item_names || voucherInv.map((i: any) => i.item_name).filter(Boolean).join(', '),
            ...(hasInvQueryError && voucherInv.length === 0 ? { _inventoryLoadFailed: true } : {})
          };
        });

        if (!hasInvQueryError && !isResourceExhaustedCooldownActive()) {
          this._recentVouchersCache[cacheKey] = { data: result, timestamp: now };
          cacheService.set(`recent_vouchers:${cacheKey}`, result, { ttlMs: RECENT_VOUCHERS_TTL });
        }
        return result;
      } catch (error) {
        if (isQuotaErrorLike(error)) {
          activateResourceExhaustedCooldown('recent_vouchers');
        }
        const stale = getStaleRecentVouchers();
        if (stale) {
          markCacheFallbackUsed('recent_vouchers');
          return stale;
        }
        console.warn('Error in getRecentVouchers, returning empty list gracefully:', error);
        return [];
      }
    });
  },

  async getVouchersByDateRange(companyId: string, startDate: string, endDate: string, forceRefresh = false): Promise<any[]> {
    const cacheKey = `${companyId}_${startDate}_${endDate}`;
    const now = Date.now();
    const VOUCHER_RANGE_TTL = 1800000; // 30 minutes
    if (!forceRefresh && this._vouchersByDateRangeCache[cacheKey] && (now - this._vouchersByDateRangeCache[cacheKey].timestamp < VOUCHER_RANGE_TTL)) {
      return this._vouchersByDateRangeCache[cacheKey].data;
    }
    if (!forceRefresh) {
      try {
        const persisted = localStorage.getItem(`vouchers_range_${cacheKey}`);
        if (persisted) {
          const parsed = JSON.parse(persisted);
          if (parsed && Array.isArray(parsed.data) && (now - (parsed.timestamp || 0) < VOUCHER_RANGE_TTL)) {
            this._vouchersByDateRangeCache[cacheKey] = parsed;
            return parsed.data;
          }
        }
      } catch (e) {}
    }

    const getStaleVouchersRange = (): any[] | null => {
      if (this._vouchersByDateRangeCache[cacheKey]?.data) {
        return this._vouchersByDateRangeCache[cacheKey].data;
      }
      try {
        const persisted = localStorage.getItem(`vouchers_range_${cacheKey}`);
        if (persisted) {
          const parsed = JSON.parse(persisted);
          if (parsed && Array.isArray(parsed.data)) {
            return parsed.data;
          }
        }
      } catch {}
      const cachedCollection = this.getCachedCollectionSnapshot('vouchers', companyId);
      if (Array.isArray(cachedCollection) && cachedCollection.length > 0) {
        return cachedCollection.filter((v: any) => (!startDate || v.v_date >= startDate) && (!endDate || v.v_date <= endDate));
      }
      const swrRecent = this.getCachedData('dashboard_recent_vouchers', companyId);
      if (Array.isArray(swrRecent) && swrRecent.length > 0) {
        return swrRecent.filter((v: any) => (!startDate || v.v_date >= startDate) && (!endDate || v.v_date <= endDate));
      }
      return null;
    };

    try {
      let vouchers: any[] = [];
      let allEntries: any[] = [];
      let allInventory: any[] = [];
      let hasSubqueryError = false;

      try {
        // Targeted query by company and date range to dramatically cut down document reads
        const vRes = await getDocsWithStatus(query(
          collection(db, 'vouchers'),
          where('companyId', '==', companyId),
          where('v_date', '>=', startDate),
          where('v_date', '<=', endDate)
        ));
        if (vRes.queryError) hasSubqueryError = true;
        const vSnap = vRes.snap;

        if (!vRes.queryError && !vRes.fromCache) {
          this.trackQuota(companyId, vSnap.size || 1, 0);
        }
        vouchers = vSnap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id }));

        if (vouchers.length > 0 && !isResourceExhaustedCooldownActive()) {
          const voucherIds = vouchers.map(v => v.id);
          for (let i = 0; i < voucherIds.length; i += 30) {
            const chunk = voucherIds.slice(i, i + 30);
            const [eRes, iRes] = await Promise.all([
              getDocsWithStatus(query(
                collection(db, 'voucher_entries'),
                where('companyId', '==', companyId),
                where('voucher_id', 'in', chunk)
              )),
              getDocsWithStatus(query(
                collection(db, 'inventory_entries'),
                where('companyId', '==', companyId),
                where('voucher_id', 'in', chunk)
              ))
            ]);
            if (eRes.queryError || iRes.queryError) {
              hasSubqueryError = true;
              console.error('getVouchersByDateRange sub-query failed:', eRes.queryError || iRes.queryError);
            }
            const eSnap = eRes.snap;
            const iSnap = iRes.snap;
            if (!eRes.queryError && !eRes.fromCache) this.trackQuota(companyId, eSnap.size || 1, 0);
            if (!iRes.queryError && !iRes.fromCache) this.trackQuota(companyId, iSnap.size || 1, 0);
            allEntries.push(...eSnap.docs.map((d: any) => ({ ...d.data(), id: d.id })));
            allInventory.push(...iSnap.docs.map((d: any) => ({ ...d.data(), id: d.id })));
          }
        }
      } catch (targetedErr) {
        hasSubqueryError = true;
        console.warn('Targeted query for vouchers by date range failed, using cached fallback:', targetedErr);
        if (!isQuotaErrorLike(targetedErr) && !isResourceExhaustedCooldownActive()) {
          try {
            const fallbackSnap = await getDocs(query(
              collection(db, 'vouchers'),
              where('companyId', '==', companyId),
              limit(150)
            ));
            vouchers = fallbackSnap.docs
              .map(d => ({ ...(d.data() as any), id: d.id }))
              .filter(v => v.v_date >= startDate && v.v_date <= endDate);
          } catch {
            vouchers = [];
          }
        }
      }

      const staleRangeFallback = (hasSubqueryError || isResourceExhaustedCooldownActive()) ? getStaleVouchersRange() : null;
      const staleRangeMap = new Map<string, any>(
        Array.isArray(staleRangeFallback) ? staleRangeFallback.map((sv: any) => [sv.id, sv]) : []
      );
      const cachedRangeEntries = (hasSubqueryError || isResourceExhaustedCooldownActive())
        ? this.getCachedCollectionSnapshot('voucher_entries', companyId)
        : null;
      const cachedRangeInventory = (hasSubqueryError || isResourceExhaustedCooldownActive())
        ? this.getCachedCollectionSnapshot('inventory_entries', companyId)
        : null;

      const result = vouchers.map((v: any) => {
        let matchedEntries = allEntries.filter((e: any) => e.voucher_id === v.id);
        let matchedInventory = allInventory.filter((i: any) => i.voucher_id === v.id);
        let recoveredEntries = false;
        let recoveredInventory = false;

        if (matchedEntries.length === 0 && (hasSubqueryError || isResourceExhaustedCooldownActive())) {
          const embedded = this._extractVoucherArrays(v).entries;
          if (embedded.length > 0) {
            matchedEntries = embedded;
          } else if (this._voucherDetailCache[v.id]?.data?.entries?.length > 0) {
            matchedEntries = this._voucherDetailCache[v.id].data.entries;
            recoveredEntries = true;
          } else if (Array.isArray(cachedRangeEntries)) {
            const fromCol = cachedRangeEntries.filter((e: any) => e.voucher_id === v.id);
            if (fromCol.length > 0) {
              matchedEntries = fromCol;
              recoveredEntries = true;
            }
          }
          if (matchedEntries.length === 0 && staleRangeMap.get(v.id)?.entries?.length > 0) {
            matchedEntries = staleRangeMap.get(v.id).entries;
            recoveredEntries = true;
          }
        }

        if (matchedInventory.length === 0 && (hasSubqueryError || isResourceExhaustedCooldownActive())) {
          const embeddedInv = this._extractVoucherArrays(v).inventory;
          if (embeddedInv.length > 0) {
            matchedInventory = embeddedInv;
          } else if (this._voucherDetailCache[v.id]?.data?.inventory?.length > 0) {
            matchedInventory = this._voucherDetailCache[v.id].data.inventory;
            recoveredInventory = true;
          } else if (Array.isArray(cachedRangeInventory)) {
            const fromColInv = cachedRangeInventory.filter((i: any) => i.voucher_id === v.id);
            if (fromColInv.length > 0) {
              matchedInventory = fromColInv;
              recoveredInventory = true;
            }
          }
          if (matchedInventory.length === 0 && staleRangeMap.get(v.id)?.inventory?.length > 0) {
            matchedInventory = staleRangeMap.get(v.id).inventory;
            recoveredInventory = true;
          }
        }

        return {
          ...v,
          serial_no: v.serial_no || v.auto_serial_no || 0,
          entries: matchedEntries,
          inventory: matchedInventory,
          ...(hasSubqueryError && ((matchedEntries.length === 0 && !recoveredEntries) || (matchedInventory.length === 0 && !recoveredInventory))
            ? { _partialData: true }
            : {})
        };
      }).sort(compareLedgerVouchers);

      if (hasSubqueryError && staleRangeFallback && (result.length === 0 || result.some((r: any) => r._partialData))) {
        markCacheFallbackUsed('vouchers_range');
        return staleRangeFallback;
      }

      if (!hasSubqueryError && !isResourceExhaustedCooldownActive()) {
        this._vouchersByDateRangeCache[cacheKey] = { data: result, timestamp: now };
        try {
          localStorage.setItem(`vouchers_range_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
        } catch (e) {}
      }
      return result;
    } catch (error) {
      console.error('Error in getVouchersByDateRange:', error);
      const stale = getStaleVouchersRange();
      if (stale) {
        markCacheFallbackUsed('vouchers_range');
        return stale;
      }
      return [];
    }
  },

  async getVouchersDetailedByDateRange(companyId: string, startDate: string, endDate: string, forceRefresh = false): Promise<any[]> {
    try {
      const vouchers = await this.getVouchersByDateRange(companyId, startDate, endDate, forceRefresh);
      return vouchers; // getVouchersByDateRange already fetches entries and inventory now
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'vouchers');
      return [];
    }
  },

  async getUsers(companyId: string, forceRefresh = false): Promise<any[]> {
    return this.getUsersByCompany(companyId, forceRefresh);
  },

  async getAllUsers(forceRefresh = false): Promise<any[]> {
    const now = Date.now();
    const ALL_USERS_TTL = 300000; // 5 minutes
    if (!forceRefresh && this._allUsersCache && (now - this._allUsersCache.timestamp < ALL_USERS_TTL)) {
      return this._allUsersCache.data;
    }
    if (!forceRefresh) {
      const l2 = await cacheService.get<any[]>('all_users', { ttlMs: ALL_USERS_TTL });
      if (Array.isArray(l2)) {
        this._allUsersCache = { data: l2, timestamp: now };
        return l2;
      }
      try {
        const stored = localStorage.getItem('cache_all_users');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && Array.isArray(parsed.data) && (now - (parsed.timestamp || 0) < ALL_USERS_TTL)) {
            this._allUsersCache = parsed;
            cacheService.recordLegacyCacheHit();
            cacheService.set('all_users', parsed.data, { ttlMs: ALL_USERS_TTL });
            return parsed.data;
          }
        }
      } catch {}
    }

    const getStaleAllUsers = (): any[] | null => {
      if (this._allUsersCache?.data) return this._allUsersCache.data;
      const syncStale = cacheService.getSync<any[]>('all_users', { allowStale: true, trackTelemetry: false });
      if (Array.isArray(syncStale)) return syncStale;
      try {
        const stored = localStorage.getItem('cache_all_users');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && Array.isArray(parsed.data)) return parsed.data;
        }
      } catch {}
      return null;
    };

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isResourceExhaustedCooldownActive() || isOffline) {
      const stale = getStaleAllUsers();
      if (stale) {
        markCacheFallbackUsed('users');
        return stale;
      }
      return [];
    }

    return cacheService.dedupeInFlight('all_users', async () => {
      try {
        const res = await getDocsWithStatus(query(collection(db, 'users'), limit(500)));
        if (res.queryError) {
          const stale = getStaleAllUsers();
          if (stale) {
            markCacheFallbackUsed('users');
            return stale;
          }
          return [];
        }
        const users = res.snap.docs.map((docSnap: any) => {
          const data = docSnap.data() as any;
          let role = data.role || 'Admin';
          if (String(role).trim().toLowerCase() === 'founder' && data.email?.toLowerCase() !== 'sapientman46@gmail.com') {
            role = 'Admin';
          }
          return { uid: docSnap.id, ...data, role };
        });
        if (!res.fromCache) {
          const ts = Date.now();
          this._allUsersCache = { data: users, timestamp: ts };
          cacheService.set('all_users', users, { ttlMs: ALL_USERS_TTL });
          try {
            localStorage.setItem('cache_all_users', JSON.stringify({ data: users, timestamp: ts }));
          } catch {}
        }
        return users;
      } catch (error) {
        const stale = getStaleAllUsers();
        if (stale) {
          markCacheFallbackUsed('users');
          return stale;
        }
        console.warn('Error in getAllUsers:', error);
        return [];
      }
    });
  },

  async getAllCompanies(forceRefresh = false): Promise<any[]> {
    const ALL_COMPANIES_TTL = 300000; // 5 minutes
    const cacheKey = 'all_companies';
    const now = Date.now();
    if (!forceRefresh && this._allCompaniesCache && (now - this._allCompaniesCache.timestamp < ALL_COMPANIES_TTL)) {
      return this._allCompaniesCache.data;
    }
    if (!forceRefresh) {
      const l2 = await cacheService.get<any[]>(cacheKey, { ttlMs: ALL_COMPANIES_TTL });
      if (Array.isArray(l2)) {
        this._allCompaniesCache = { data: l2, timestamp: now };
        return l2;
      }
    }
    return cacheService.dedupeInFlight(cacheKey, async () => {
      try {
        const snapshot = await getDocs(query(collection(db, 'companies'), limit(200)));
        const companies = snapshot.docs.map(doc => ({ ...(doc.data() as any), id: doc.id }));
        this._allCompaniesCache = { data: companies, timestamp: Date.now() };
        cacheService.set(cacheKey, companies, { ttlMs: ALL_COMPANIES_TTL });
        return companies;
      } catch (error) {
        const stale = this._allCompaniesCache?.data || await cacheService.get<any[]>(cacheKey, { ttlMs: ALL_COMPANIES_TTL, allowStale: true, trackTelemetry: false });
        if (Array.isArray(stale)) {
          markCacheFallbackUsed('companies');
          return stale;
        }
        handleFirestoreError(error, OperationType.LIST, 'companies');
        return [];
      }
    });
  },

  async getActivityLogs(companyId?: string, limitCount = 50, forceRefresh = false): Promise<any[]> {
    const cId = companyId || '__global__';
    const now = Date.now();
    if (!forceRefresh && this._activityLogsCache[cId] && (now - this._activityLogsCache[cId].timestamp < 300000)) {
      return this._activityLogsCache[cId].data;
    }

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoLogs = this._getDemoData('activity_log');
      const filtered = companyId ? demoLogs.filter((l: any) => l.companyId === companyId) : demoLogs;
      return filtered.slice(0, limitCount);
    }

    try {
      let q;
      if (companyId) {
        try {
          q = query(collection(db, 'activity_log'), where('companyId', '==', companyId), orderBy('createdAt', 'desc'), limit(limitCount));
          const snapshot = await getDocs(q);
          this.trackQuota(companyId, snapshot.size, 0, 0);
          const logs = snapshot.docs.map(d => {
            const data = d.data() as any;
            return {
              ...data,
              id: d.id,
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : (data.createdAt || data.timestamp || new Date().toISOString())
            };
          });
          this._activityLogsCache[cId] = { data: logs, timestamp: now };
          return logs;
        } catch (indexErr) {
          console.warn("Falling back to unindexed query for activity_log:", indexErr);
          q = query(collection(db, 'activity_log'), where('companyId', '==', companyId), limit(limitCount));
          const snapshot = await getDocs(q);
          this.trackQuota(companyId, snapshot.size, 0, 0);
          const logs = snapshot.docs.map(d => {
            const data = d.data() as any;
            return {
              ...data,
              id: d.id,
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : (data.createdAt || data.timestamp || new Date().toISOString())
            };
          }).sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          this._activityLogsCache[cId] = { data: logs, timestamp: now };
          return logs;
        }
      } else {
        q = query(collection(db, 'activity_log'), orderBy('createdAt', 'desc'), limit(limitCount));
        const snapshot = await getDocs(q);
        const logs = snapshot.docs.map(d => {
          const data = d.data() as any;
          return {
            ...data,
            id: d.id,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : (data.createdAt || data.timestamp || new Date().toISOString())
          };
        });
        this._activityLogsCache[cId] = { data: logs, timestamp: now };
        return logs;
      }
    } catch (error) {
      console.warn("Error fetching activity logs:", error);
      return [];
    }
  },

  async getItemByBarcode(companyId: string, barcode: string): Promise<any | null> {
    const cleanBarcode = String(barcode || '').trim();
    if (!companyId || !cleanBarcode) return null;

    // Fast in-memory check against loaded company items (0 reads)
    const memItems = this._itemsCache?.[companyId]?.data;
    if (Array.isArray(memItems)) {
      const match = memItems.find((i: any) => String(i.barcode || '').trim() === cleanBarcode);
      if (match) return match;
    }

    const BARCODE_TTL = 300000; // 5 minutes
    const cacheKey = `item_barcode:${companyId}:${cleanBarcode}`;
    const cached = await cacheService.get<any>(cacheKey, { ttlMs: BARCODE_TTL });
    if (cached) return cached;

    return cacheService.dedupeInFlight(cacheKey, async () => {
      const q = query(
        collection(db, 'items'), 
        where('companyId', '==', companyId),
        where('barcode', '==', cleanBarcode),
        limit(1)
      );
      const snapshot = await getDocs(q);
      if (snapshot.empty) return null;
      const item = { ...snapshot.docs[0].data(), id: snapshot.docs[0].id };
      cacheService.set(cacheKey, item, { ttlMs: BARCODE_TTL });
      return item;
    });
  },

  _patchUserCache(uid: string, patch: Record<string, any> | null, companyId?: string) {
    try {
      const targetCids = companyId ? [companyId] : Object.keys(this._usersCache || {});
      targetCids.forEach((cid) => {
        const entry = this._usersCache?.[cid];
        if (!entry || !Array.isArray(entry.data)) return;
        if (patch === null) {
          const prevLen = entry.data.length;
          entry.data = entry.data.filter((u: any) => u.uid !== uid && u.id !== uid);
          if (entry.data.length < prevLen) {
            const countKey = `users_${cid}`;
            if (this._collectionCountCache[countKey]) {
              this._collectionCountCache[countKey].count = Math.max(0, this._collectionCountCache[countKey].count - 1);
            }
            try {
              const rawCount = localStorage.getItem(`cache_count_${countKey}`);
              if (rawCount) {
                const parsed = JSON.parse(rawCount);
                if (typeof parsed?.count === 'number') {
                  localStorage.setItem(`cache_count_${countKey}`, JSON.stringify({ ...parsed, count: Math.max(0, parsed.count - 1) }));
                }
              }
            } catch {}
          }
        } else {
          entry.data = entry.data.map((u: any) => (u.uid === uid || u.id === uid ? { ...u, ...patch } : u));
        }
        try {
          localStorage.setItem(`col_cache_users_${cid}`, JSON.stringify({ data: entry.data, timestamp: entry.timestamp || Date.now() }));
        } catch {}
      });
      if (this._allUsersCache && Array.isArray(this._allUsersCache.data)) {
        if (patch === null) {
          this._allUsersCache.data = this._allUsersCache.data.filter((u: any) => u.uid !== uid && u.id !== uid);
        } else {
          this._allUsersCache.data = this._allUsersCache.data.map((u: any) => (u.uid === uid || u.id === uid ? { ...u, ...patch } : u));
        }
        try {
          localStorage.setItem('cache_all_users', JSON.stringify(this._allUsersCache));
        } catch {}
        cacheService.set('all_users', this._allUsersCache.data, { ttlMs: 300000 });
      } else {
        cacheService.remove('all_users');
        try { localStorage.removeItem('cache_all_users'); } catch {}
      }
    } catch {}
  },

  async updateUserRole(uid: string, role: string, companyId?: string): Promise<void> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const users = this._getDemoData('users');
      const idx = users.findIndex((u: any) => u.uid === uid || u.id === uid);
      if (idx !== -1) {
        users[idx] = { ...users[idx], role };
        this._saveDemoData('users', users);
      }
      this._patchUserCache(uid, { role }, companyId);
      return;
    }
    const userRef = doc(db, 'users', uid);
    await updateDoc(userRef, { role });
    this._patchUserCache(uid, { role }, companyId);
  },

  async findVerifiedUserByEmail(
    email: string,
    emailVerified: boolean
  ): Promise<{ companyId: string; safeRole: string } | null> {
    const cleanEmail = (email || '').trim().toLowerCase();
    // Never inherit company/role from an unverified email lookup
    if (!cleanEmail || !emailVerified) return null;
    try {
      const q = query(collection(db, 'users'), where('email', '==', cleanEmail), limit(1));
      const snap = await getDocs(q);
      if (snap.empty) return null;
      const oldData = snap.docs[0].data() || {};
      const cid = String(oldData.companyId || oldData.company_id || '').trim();
      if (!cid) return null;
      this.trackQuota(cid, Math.max(1, snap.size), 0, 0);
      // Harden role inheritance: never blindly inherit Founder/Admin from email match
      const isVerifiedFounder = cleanEmail === 'sapientman46@gmail.com' && emailVerified;
      const rawRole = String(oldData.role || '').trim();
      const allowedInheritedRoles = new Set(['Manager', 'Marketing Manager', 'Marketing', 'Staff', 'Viewer']);
      const safeRole = isVerifiedFounder
        ? 'Founder'
        : allowedInheritedRoles.has(rawRole)
          ? rawRole
          : 'Staff';
      return { companyId: cid, safeRole };
    } catch (error) {
      console.warn('Verified email lookup skipped:', error);
      return null;
    }
  },

  async provisionAuthWorkspace(params: {
    uid: string;
    email: string;
    emailVerified: boolean;
    displayName: string;
    companyName: string;
    slogan?: string;
    address?: string;
    phone?: string;
    contactEmail?: string;
    website?: string;
    financialYearStart?: string;
    currencySymbol?: string;
    timezone?: string;
    printHeader?: string;
    printFooter?: string;
    existingCompanyId?: string;
    inheritedRole?: string;
  }): Promise<{ companyId: string; isNewCompany: boolean }> {
    const cleanEmail = (params.email || '').trim().toLowerCase();
    const isVerifiedFounder = cleanEmail === 'sapientman46@gmail.com' && params.emailVerified;
    const userRef = doc(db, 'users', params.uid);

    if (params.existingCompanyId) {
      const safeJoinedRole = isVerifiedFounder
        ? 'Founder'
        : params.inheritedRole && ['Manager', 'Marketing Manager', 'Marketing', 'Staff', 'Viewer'].includes(params.inheritedRole)
          ? params.inheritedRole
          : 'Staff';
      await setDoc(userRef, cleanData({
        uid: params.uid,
        email: cleanEmail,
        displayName: params.displayName || cleanEmail.split('@')[0],
        companyId: params.existingCompanyId,
        role: safeJoinedRole,
        status: 'active',
        quotaUsed: 0,
        createdAt: serverTimestamp(),
      }));
      this.trackQuota(params.existingCompanyId, 0, 1, 0);
      return { companyId: params.existingCompanyId, isNewCompany: false };
    }

    const companyRef = doc(collection(db, 'companies'));
    const trialExpiry = new Date();
    trialExpiry.setDate(trialExpiry.getDate() + 14);
    const compName = params.companyName || 'My Enterprise';

    await setDoc(companyRef, cleanData({
      id: companyRef.id,
      name: compName,
      slogan: params.slogan || 'Enterprise ERP Solution',
      address: params.address,
      phone: params.phone,
      email: params.contactEmail || cleanEmail,
      website: params.website,
      ownerId: params.uid,
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      subscriptionStatus: 'trial',
      planType: 'free',
      expiryDate: trialExpiry.toISOString(),
      isAccessEnabled: true,
    }));

    await setDoc(userRef, cleanData({
      uid: params.uid,
      email: cleanEmail,
      displayName: params.displayName || cleanEmail.split('@')[0],
      companyId: companyRef.id,
      role: isVerifiedFounder ? 'Founder' : 'Admin',
      status: 'active',
      quotaUsed: 0,
      createdAt: serverTimestamp(),
    }));

    await setDoc(doc(db, 'settings', companyRef.id), cleanData({
      companyId: companyRef.id,
      companyName: compName,
      slogan: params.slogan || 'Enterprise ERP Solution',
      companyAddress: params.address,
      financialYearStart: params.financialYearStart || '2024-04-01',
      baseCurrencySymbol: params.currencySymbol || '৳',
      timezone: params.timezone || 'Asia/Dhaka',
      printHeader: params.printHeader || compName,
      printPhone: params.phone,
      printEmail: params.contactEmail || cleanEmail,
      printWebsite: params.website,
      printFooter: params.printFooter,
      showPrintHeader: true,
      showPrintPhone: Boolean(params.phone),
      showPrintEmail: Boolean(params.contactEmail || cleanEmail),
      showPrintWebsite: Boolean(params.website),
      showPrintFooter: Boolean(params.printFooter),
      updatedAt: serverTimestamp(),
    }));

    this.trackQuota(companyRef.id, 0, 3, 0);
    return { companyId: companyRef.id, isNewCompany: true };
  },

  async updateCompanyAdminFields(companyId: string, updates: Record<string, any>): Promise<void> {
    if (!companyId) return;
    await updateDoc(doc(db, 'companies', companyId), updates);
    this.trackQuota(companyId, 0, 1, 0);
    cacheService.remove(`company:${companyId}`);
    cacheService.remove('all_companies');
    this._allCompaniesCache = null;
    this._emitCacheUpdated('companies', companyId);
  },

  async updateUserStatus(uid: string, status: 'active' | 'disabled'): Promise<void> {
    if (!uid) return;
    await updateDoc(doc(db, 'users', uid), { status });
    this._patchUserCache(uid, { status });
  },

  async getInquiries(limitCount: number = 50): Promise<any[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limitCount || 50)));
    const INQUIRIES_TTL = 300000; // 5 minutes
    const cacheKey = `inquiries:${safeLimit}`;
    const cached = await cacheService.get<any[]>(cacheKey, { ttlMs: INQUIRIES_TTL });
    if (Array.isArray(cached)) return cached;

    return cacheService.dedupeInFlight(cacheKey, async () => {
      const q = query(collection(db, 'inquiries'), orderBy('createdAt', 'desc'), limit(safeLimit));
      const snap = await firestoreGetDocs(q);
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
      cacheService.set(cacheKey, list, { ttlMs: INQUIRIES_TTL });
      return list;
    });
  },

  async createInquiry(payload: {
    name: string;
    email?: string;
    subject?: string;
    message: string;
  }): Promise<string> {
    const ref = await addDoc(collection(db, 'inquiries'), {
      ...payload,
      createdAt: serverTimestamp(),
    });
    cacheService.invalidateByPrefix('inquiries:');
    this._emitCacheUpdated('inquiries');
    return ref.id;
  },

  async deleteInquiry(inquiryId: string): Promise<void> {
    if (!inquiryId) return;
    await deleteDoc(doc(db, 'inquiries', inquiryId));
    cacheService.invalidateByPrefix('inquiries:');
    this._emitCacheUpdated('inquiries');
  },

  async resetCompanyUsersQuotaBatch(
    companyId: string,
    batchChunkSize: number = 450
  ): Promise<{ updatedCount: number; skipped?: boolean; reason?: string }> {
    if (!companyId) return { updatedCount: 0, skipped: true, reason: 'invalid_company' };
    if (this.isQuotaCooldownActive()) {
      return { updatedCount: 0, skipped: true, reason: 'cooldown' };
    }
    const safeChunkSize = Math.max(1, Math.min(450, Math.floor(batchChunkSize || 450)));
    let totalUpdated = 0;
    let totalReads = 0;
    let lastDoc: DocumentSnapshot | null = null;

    while (true) {
      const constraints: any[] = [
        where('companyId', '==', companyId),
        orderBy(documentId()),
        limit(safeChunkSize),
      ];
      if (lastDoc) {
        constraints.push(startAfter(lastDoc));
      }
      const snap = await firestoreGetDocs(query(collection(db, 'users'), ...constraints));
      if (snap.empty) break;

      totalReads += snap.docs.length;
      const batch = firestoreWriteBatch(db);
      snap.docs.forEach((uDoc) => {
        batch.update(uDoc.ref, { quotaUsed: 0 });
      });
      await batch.commit();
      totalUpdated += snap.docs.length;

      lastDoc = snap.docs[snap.docs.length - 1];
      if (snap.docs.length < safeChunkSize) break;
    }

    if (totalReads > 0 || totalUpdated > 0) {
      this.trackQuota(companyId, totalReads, totalUpdated, 0);
    }
    if (this._usersCache && this._usersCache[companyId]?.data) {
      this._usersCache[companyId].data.forEach((u: any) => {
        u.quotaUsed = 0;
      });
      try {
        localStorage.setItem(`col_cache_users_${companyId}`, JSON.stringify({
          data: this._usersCache[companyId].data,
          timestamp: this._usersCache[companyId].timestamp || Date.now(),
        }));
      } catch {}
    }
    this._allUsersCache = null;
    cacheService.remove('all_users');
    try { localStorage.removeItem('cache_all_users'); } catch {}
    this._emitCacheUpdated('users', companyId);
    return { updatedCount: totalUpdated };
  },

  async adminAddUser(data: { email: string; password: string; displayName: string; role: string; companyId: string; target_amount?: number; quotaLimit?: number }) {
    if (!data.password || data.password.length < 6) {
      throw new Error('Password must be at least 6 characters long');
    }
    try {
      // Create user in Firebase Auth using the secondary instance
      const userCredential = await createUserWithEmailAndPassword(secondaryAuth, data.email, data.password);
      const uid = userCredential.user.uid;

      // Create the user profile in Firestore
      await setDoc(doc(db, 'users', uid), cleanData({
        uid,
        email: data.email,
        displayName: data.displayName,
        role: data.role,
        companyId: data.companyId,
        target_amount: data.target_amount || 0,
        quotaLimit: data.quotaLimit !== undefined ? Number(data.quotaLimit) : 10000,
        quotaUsed: 0,
        createdAt: serverTimestamp(),
      }));

      // Sign out from the secondary instance immediately
      await signOut(secondaryAuth);

      const createdUser = {
        uid,
        id: uid,
        email: data.email,
        displayName: data.displayName,
        role: data.role,
        companyId: data.companyId,
        target_amount: data.target_amount || 0,
        quotaLimit: data.quotaLimit !== undefined ? Number(data.quotaLimit) : 10000,
        quotaUsed: 0,
        createdAt: new Date().toISOString(),
      };
      if (this._usersCache[data.companyId] && Array.isArray(this._usersCache[data.companyId].data)) {
        const exists = this._usersCache[data.companyId].data.some((u: any) => u.uid === uid || u.id === uid);
        if (!exists) {
          this._usersCache[data.companyId].data = [...this._usersCache[data.companyId].data, createdUser];
          this._usersCache[data.companyId].timestamp = Date.now();
          try {
            localStorage.setItem(`col_cache_users_${data.companyId}`, JSON.stringify(this._usersCache[data.companyId]));
          } catch {}
        }
      }
      if (this._allUsersCache && Array.isArray(this._allUsersCache.data)) {
        const exists = this._allUsersCache.data.some((u: any) => u.uid === uid || u.id === uid);
        if (!exists) {
          this._allUsersCache.data = [...this._allUsersCache.data, createdUser];
          this._allUsersCache.timestamp = Date.now();
          try {
            localStorage.setItem('cache_all_users', JSON.stringify(this._allUsersCache));
          } catch {}
          cacheService.set('all_users', this._allUsersCache.data, { ttlMs: 300000 });
        }
      } else {
        cacheService.remove('all_users');
        try { localStorage.removeItem('cache_all_users'); } catch {}
      }
      const countKey = `users_${data.companyId}`;
      if (this._collectionCountCache[countKey]) {
        this._collectionCountCache[countKey].count += 1;
      }
      try {
        const rawCount = localStorage.getItem(`cache_count_${countKey}`);
        if (rawCount) {
          const parsed = JSON.parse(rawCount);
          if (typeof parsed?.count === 'number') {
            localStorage.setItem(`cache_count_${countKey}`, JSON.stringify({ ...parsed, count: parsed.count + 1 }));
          }
        }
      } catch {}
      cacheService.remove(`collection_count:${countKey}`);
      this._emitCacheUpdated('users', data.companyId);

      return { uid, user: createdUser };
    } catch (error: any) {
      // Log the full error for debugging
      console.error('Error in adminAddUser:', error);

      // Map Firebase Auth errors to user-friendly messages
      if (error.code === 'auth/email-already-in-use' || 
          error.message?.includes('auth/email-already-in-use') ||
          error.code === 'auth/account-exists-with-different-credential') {
        throw new Error('This email address is already in use by another account.');
      }

      if (error.code === 'auth/invalid-email' || error.message?.includes('auth/invalid-email')) {
        throw new Error('Please enter a valid email address.');
      }

      if (error.code === 'auth/weak-password' || error.message?.includes('auth/weak-password')) {
        throw new Error('The password is too weak. Please use at least 6 characters.');
      }

      // Handle Firestore permission errors
      if (error.code === 'permission-denied' || 
          error.message?.toLowerCase().includes('permission') || 
          error.message?.includes('insufficient permissions')) {
        handleFirestoreError(error, OperationType.WRITE, 'users');
      }

      // Generic fallback
      throw new Error(error.message || 'Failed to add user');
    }
  },

  async adminDeleteUser(uid: string, companyId?: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const users = this._getDemoData('users').filter((u: any) => u.uid !== uid && u.id !== uid);
      this._saveDemoData('users', users);
      this._patchUserCache(uid, null, companyId);
      return { success: true };
    }
    try {
      // We can't delete the Auth account from client-side without admin SDK
      // but we can remove their profile so they can't access the app data
      await deleteDoc(doc(db, 'users', uid));
      this._patchUserCache(uid, null, companyId);
      return { success: true };
    } catch (error: any) {
      console.error('Error in adminDeleteUser:', error);
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
    }
  },

  async adminResetPassword(uid: string, email: string) {
    try {
      // Instead of setting password directly (which requires Admin SDK),
      // we send a password reset email which is the standard secure way.
      await sendPasswordResetEmail(auth, email);
      return { success: true };
    } catch (error: any) {
      console.error('Error in adminResetPassword:', error);
      throw new Error(error.message || 'Failed to send reset email');
    }
  },

  async getNextVoucherNumber(companyId: string, type: string, format?: string): Promise<string> {
    let lastNo = '';
    
    // Check cached vouchers first to avoid Firestore reads
    for (const key of Object.keys(this._recentVouchersCache)) {
      if (key.startsWith(companyId)) {
        const cached = this._recentVouchersCache[key]?.data || [];
        const match = cached.find((v: any) => (v.v_type || '').toLowerCase() === type.toLowerCase());
        if (match && (match.v_no || match.reference_no)) {
          lastNo = match.v_no || match.reference_no;
          break;
        }
      }
    }

    if (!lastNo) {
      try {
        const q = query(
          collection(db, 'vouchers'),
          where('companyId', '==', companyId),
          where('v_type', '==', type),
          limit(1)
        );
        const snapshot = await getDocs(q);
        if (!snapshot.empty) {
          lastNo = snapshot.docs[0].data().v_no || snapshot.docs[0].data().reference_no || '';
        }
      } catch (err) {
        console.warn('getNextVoucherNumber simple query fallback:', err);
      }
    }
    
    const year = new Date().getFullYear();
    const prefix = type.substring(0, 3).toUpperCase();
    const defaultFormat = '{PREFIX}/{YEAR}/{NO}';
    const activeFormat = format || defaultFormat;

    if (!lastNo) {
      return activeFormat
        .replace('{PREFIX}', prefix)
        .replace('{YEAR}', String(year))
        .replace('{NO}', '001');
    }

    // Try to extract the number part.
    const match = lastNo.match(/(\d+)(?!.*\d)/);
    const lastNum = match ? parseInt(match[0]) : 0;
    const nextNum = String(lastNum + 1).padStart(3, '0');

    return activeFormat
      .replace('{PREFIX}', prefix)
      .replace('{YEAR}', String(year))
      .replace('{NO}', nextNum);
  },

  async getLedgerBalance(ledgerId: string, companyId: string): Promise<number> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const ledgers = this._getDemoData('ledgers');
      const ledger = ledgers.find((l: any) => l.id === ledgerId);
      return ledger ? (Number(ledger.current_balance) !== undefined ? Number(ledger.current_balance) : Number(ledger.opening_balance) || 0) : 0;
    }
    const cacheKey = `${companyId}_${ledgerId}`;
    const now = Date.now();
    if (this._ledgerBalanceCache[cacheKey] && (now - this._ledgerBalanceCache[cacheKey].timestamp < this._collectionTTL)) {
      return this._ledgerBalanceCache[cacheKey].data;
    }
    try {
      let ledger: any = null;
      if (companyId && this._ledgersCache[companyId]?.data?.length > 0) {
        ledger = this._ledgersCache[companyId].data.find((l: any) => l.id === ledgerId);
      }

      // Check localStorage ledgers cache if memory cache was cold
      if (!ledger && companyId) {
        try {
          const stored = localStorage.getItem(`col_cache_ledgers_${companyId}`);
          if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && Array.isArray(parsed.data)) {
              ledger = parsed.data.find((l: any) => l.id === ledgerId);
            }
          }
        } catch (e) {}
      }

      if (ledger) {
        const bal = ledger.current_balance !== undefined ? ledger.current_balance : (ledger.opening_balance || 0);
        this._ledgerBalanceCache[cacheKey] = { data: bal, timestamp: now };
        return bal;
      }

      // Fetch the single ledger document instead of querying voucher_entries
      const lSnap = await getDoc(doc(db, 'ledgers', ledgerId));
      this.trackQuota(companyId, 1, 0);

      if (lSnap.exists()) {
        const lData = lSnap.data();
        const bal = lData.current_balance !== undefined ? lData.current_balance : (lData.opening_balance || 0);
        this._ledgerBalanceCache[cacheKey] = { data: bal, timestamp: now };
        return bal;
      }

      return 0;
    } catch (err) {
      console.error('Error getting ledger balance:', err);
      return 0;
    }
  },

  clearCompanyCaches(companyId: string) {
    if (!companyId) return;
    const mapCaches = [
      '_ledgersCache', '_itemsCache', '_godownsCache', '_employeesCache', '_unitsCache',
      '_ledgerGroupsCache', '_voucherTypesCache', '_stockGroupsCache', '_stockCategoriesCache',
      '_employeeGroupsCache', '_employeeCategoriesCache', '_attendanceTypesCache',
      '_activityLogsCache', '_ordersCache', '_machinesCache'
    ];
    for (const cacheProp of mapCaches) {
      if ((this as any)[cacheProp]) {
        delete (this as any)[cacheProp][companyId];
      }
    }
    const prefixCaches = [
      '_genericCollectionsCache', '_swrCache', '_recentVouchersCache', '_serialsCounterCache',
      '_collectionCountCache', '_itemStatsCache', '_itemInventoryEntriesCache', '_notesCache',
      '_cashBankSummaryCache', '_groupSummaryCache', '_subscriptionOrdersCache', '_subscriptionHistoryCache'
    ];
    delete this._preloadedCompanies[companyId];
    for (const cacheProp of prefixCaches) {
      const store = (this as any)[cacheProp];
      if (store && typeof store === 'object') {
        for (const k of Object.keys(store)) {
          if (k === companyId || k.startsWith(`${companyId}_`) || k.endsWith(`_${companyId}`) || k.includes(`_${companyId}_`)) {
            delete store[k];
          }
        }
      }
    }
    cacheService.remove(`company:${companyId}`);
    cacheService.remove(`settings:${companyId}`);
    cacheService.remove(`role_permissions:${companyId}`);
    cacheService.remove(`company_subscription:${companyId}`);
    cacheService.remove(`limit_upgrade_requests:${companyId}`);
    cacheService.remove(`limit_upgrade_requests:all`);
    cacheService.remove(`limit_upgrade_history:${companyId}`);
    cacheService.remove(`limit_upgrade_history:all`);
    cacheService.invalidateByPrefix(`dashboard_stats:${companyId}_`);
    cacheService.invalidateByPrefix(`recent_vouchers:${companyId}_`);
    cacheService.invalidateByPrefix(`item_barcode:${companyId}:`);
    const countedCollections = [
      'ledgers', 'items', 'godowns', 'employees', 'units', 'ledger_groups', 'voucher_types',
      'stock_groups', 'stock_categories', 'vouchers', 'users', 'orders', 'machines', 'activity_log', 'notes'
    ];
    countedCollections.forEach((col) => cacheService.remove(`collection_count:${col}_${companyId}`));
    try {
      const companyCachePrefixes = [
        'col_cache_',
        'swr_settings_',
        'cache_orders_',
        'cache_machines_',
        'cache_sub_orders_',
        'cache_sub_history_',
        'cache_limit_reqs_',
        'cache_limit_hist_',
        'erp_notes_cache_',
        'vouchers_range_',
        'vouchers_by_type_',
        'vouchers_by_group_',
        'entries_by_date_',
        'entries_range_',
        'inv_entries_range_',
        'item_inv_entries_',
        'item_stats_',
        'dashboard_stats_',
        'recent_vouchers_',
        'cash_bank_summary_',
        'group_summary_',
        'col_count_',
        'serials_counter_',
        'serials_cache_',
        'tf_c2_',
        'unsaved_quota_',
      ];
      const preservedPrefixes = [
        'tallyflow_pinned_defaults_',
        'swr_settings_local_',
        'tallyflow_backup_history_',
        'wb_',
      ];
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (preservedPrefixes.some((p) => key.startsWith(p))) continue;
        const matchesCompany =
          key.endsWith(`_${companyId}`) ||
          key.includes(`_${companyId}_`) ||
          key.includes(`:${companyId}_`) ||
          key.includes(`:${companyId}:`);
        if (matchesCompany && companyCachePrefixes.some((p) => key.startsWith(p))) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => {
        try { localStorage.removeItem(k); } catch {}
      });
    } catch {}
    this._emitCacheUpdated('companies', companyId);
  },

  // Company Management
  async createCompany(userId: string, companyData: any) {
    try {
      const trialExpiry = new Date();
      trialExpiry.setDate(trialExpiry.getDate() + 14);
      const safeInput = { ...(companyData || {}) };
      delete safeInput.quotaLimit;
      delete safeInput.customLimits;
      delete safeInput.id;

      const nowIso = new Date().toISOString();

      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        const newDemoCompany = {
          ...safeInput,
          id: `demo_company_${Date.now()}`,
          createdBy: userId,
          ownerId: userId,
          createdAt: nowIso,
          companyCreatedAt: nowIso,
          subscriptionStartDate: nowIso,
          isAccessEnabled: true,
          subscriptionStatus: 'trial',
          planType: 'free',
          planId: 'free',
          expiryDate: trialExpiry.toISOString(),
        };
        const list = this._getDemoData('companies');
        list.push(newDemoCompany);
        this._saveDemoData('companies', list);
        this._allCompaniesCache = null;
        cacheService.remove('all_companies');
        this._emitCacheUpdated('companies', newDemoCompany.id);
        return newDemoCompany;
      }

      const ref = doc(collection(db, 'companies'));
      const data = cleanData({
        ...safeInput,
        id: ref.id,
        createdBy: userId,
        ownerId: userId,
        createdAt: serverTimestamp(),
        companyCreatedAt: nowIso,
        subscriptionStartDate: nowIso,
        isAccessEnabled: true,
        subscriptionStatus: 'trial',
        planType: 'free',
        planId: 'free',
        expiryDate: trialExpiry.toISOString(),
      });
      await setDoc(ref, data);

      // Initialize default settings doc for the new company so rules & UI settings resolve cleanly
      await setDoc(doc(db, 'settings', ref.id), cleanData({
        companyId: ref.id,
        companyName: safeInput.name || '',
        companyAddress: safeInput.address || '',
        printHeader: safeInput.name || '',
        printPhone: safeInput.phone || '',
        printEmail: safeInput.email || '',
        baseCurrencySymbol: '৳',
        financialYearStart: '2024-04-01',
        createdAt: serverTimestamp(),
      }), { merge: true });

      // Update user's current companyId
      const userRef = doc(db, 'users', userId);
      await updateDoc(userRef, { companyId: ref.id });

      // Seed default groups for the new company
      await this.seedDefaultGroups(ref.id);
      this._allCompaniesCache = null;
      cacheService.remove('all_companies');
      cacheService.remove(`company:${ref.id}`);
      this._emitCacheUpdated('companies', ref.id);

      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'companies');
    }
  },

  async getCompany(companyId: string): Promise<any | null> {
    if (!companyId) return null;

    if (localStorage.getItem('erp_is_demo_mode') === 'true' || companyId === 'demo_company_id') {
      const cached = localStorage.getItem('cached_auth_company');
      if (cached) {
        try { return JSON.parse(cached); } catch { /* ignore */ }
      }
      return {
        id: companyId,
        name: 'Demo Enterprise Ltd.',
        base_currency: 'BDT',
        subscriptionStatus: 'active'
      };
    }

    const COMPANY_TTL = 600000; // 10 minutes
    const cacheKey = `company:${companyId}`;
    const cachedCompany = await cacheService.get<any>(cacheKey, { ttlMs: COMPANY_TTL });
    if (cachedCompany) {
      return cachedCompany;
    }

    return cacheService.dedupeInFlight(cacheKey, async () => {
      try {
        const companyDoc = await getDoc(doc(db, 'companies', companyId));
        if (companyDoc.exists()) {
          const data = { ...(companyDoc.data() as any), id: companyDoc.id };
          cacheService.set(cacheKey, data, { ttlMs: COMPANY_TTL });
          try {
            const rawAuthComp = localStorage.getItem('cached_auth_company');
            if (rawAuthComp) {
              const parsedAuthComp = JSON.parse(rawAuthComp);
              if (!parsedAuthComp?.id || parsedAuthComp.id === companyId) {
                localStorage.setItem('cached_auth_company', JSON.stringify(data));
              }
            }
          } catch { /* ignore */ }
          return data;
        }
        const cached = localStorage.getItem('cached_auth_company');
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (parsed && (parsed.id === companyId || !parsed.id)) return parsed;
          } catch { /* ignore */ }
        }
        return null;
      } catch (error) {
        console.warn(`[getCompany] Failed to fetch company ${companyId}:`, error);
        const stale = await cacheService.get<any>(cacheKey, { ttlMs: COMPANY_TTL, allowStale: true, trackTelemetry: false });
        if (stale) return stale;
        const cached = localStorage.getItem('cached_auth_company');
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (parsed && (parsed.id === companyId || !parsed.id)) return parsed;
          } catch { /* ignore */ }
        }
        return null;
      }
    });
  },

  async updateCompany(companyId: string, data: any) {
    try {
      if (companyId === 'placeholder') return { ...data, id: companyId };
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        this._demoUpdate('companies', companyId, data);
        cacheService.remove(`company:${companyId}`);
        cacheService.remove('all_companies');
        this._allCompaniesCache = null;
        this._emitCacheUpdated('companies', companyId);
        return { ...data, id: companyId };
      }
      
      const ref = doc(db, 'companies', companyId);
      await setDoc(ref, cleanData({
        ...data,
        updatedAt: serverTimestamp()
      }), { merge: true });
      cacheService.remove(`company:${companyId}`);
      cacheService.remove('all_companies');
      this._allCompaniesCache = null;
      this._emitCacheUpdated('companies', companyId);
      return { ...data, id: companyId };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `companies/${companyId}`);
    }
  },

  async deleteCompany(companyId: string, options?: { isFounder?: boolean; actorUid?: string }) {
    try {
      if (!companyId) return { success: false };

      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        this._demoDelete('companies', companyId);
        this.clearCompanyCaches(companyId);
        this._allCompaniesCache = null;
        cacheService.remove('all_companies');
        this._emitCacheUpdated('companies', companyId);
        return { success: true, archived: !options?.isFounder };
      }

      // Firestore rules only allow Founders to hard-delete /companies/{companyId} & activity_log.
      // Non-founder company owners/admins perform a rule-compliant soft archive + local cache cleanup.
      if (!options?.isFounder) {
        await updateDoc(doc(db, 'companies', companyId), {
          isArchived: true,
          archivedAt: new Date().toISOString(),
          archivedBy: options?.actorUid || auth.currentUser?.uid || '',
          updatedAt: serverTimestamp(),
        });
        this.clearCompanyCaches(companyId);
        this._allCompaniesCache = null;
        cacheService.remove('all_companies');
        this._emitCacheUpdated('companies', companyId);
        return { success: true, archived: true };
      }

      const refsToDelete: DocumentReference[] = [];
      const collections = [
        'vouchers', 'voucher_entries', 'inventory_entries',
        'ledgers', 'ledger_groups', 'items', 'godowns', 'godown_stock',
        'units', 'stock_groups', 'stock_categories', 'voucher_types',
        'employees', 'employee_groups', 'pay_heads', 'salary_structures',
        'salary_sheets', 'attendance', 'advances', 'loans',
        'orders', 'machines', 'tax_rates', 'leads', 'interactions',
        'purchase_orders', 'batches', 'serial_numbers', 'counters',
        'notes', 'activity_log', 'users'
      ];

      for (const colName of collections) {
        const q = query(collection(db, colName), where('companyId', '==', companyId));
        const snap = await getDocs(q);
        snap.docs.forEach((d) => {
          // Special protection for Founder: do not delete their user profile
          if (colName === 'users' && String(d.data()?.email || '').toLowerCase() === 'sapientman46@gmail.com') {
            return;
          }
          refsToDelete.push(d.ref);
        });
      }

      // Clean up settings/{companyId} and any settings/{companyId}/* subdocs if present
      refsToDelete.push(doc(db, 'settings', companyId));
      refsToDelete.push(doc(db, 'companies', companyId));

      const CHUNK_SIZE = 440;
      for (let i = 0; i < refsToDelete.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const chunk = refsToDelete.slice(i, i + CHUNK_SIZE);
        chunk.forEach((ref) => batch.delete(ref));
        await batch.commit();
      }

      this.clearCompanyCaches(companyId);
      this._allCompaniesCache = null;
      cacheService.remove('all_companies');
      this._emitCacheUpdated('companies', companyId);
      return { success: true, archived: false };
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `companies/${companyId}`);
    }
  },

  async deleteUserAccount(userId: string) {
    try {
      const refsToDelete: DocumentReference[] = [];

      // 1. Find all companies created by this user
      const companiesQuery = query(collection(db, 'companies'), where('createdBy', '==', userId));
      const companiesSnap = await getDocs(companiesQuery);

      // 2. Collect all company data document refs
      for (const companyDoc of companiesSnap.docs) {
        const companyId = companyDoc.id;
        const collections = [
          'vouchers', 'voucher_entries', 'inventory_entries',
          'ledgers', 'ledger_groups', 'items', 'godowns',
          'units', 'notes', 'activity_log', 'settings', 'users'
        ];

        for (const colName of collections) {
          const q = query(collection(db, colName), where('companyId', '==', companyId));
          const snap = await getDocs(q);
          snap.docs.forEach((d) => {
            if (colName === 'users' && String(d.data()?.email || '').trim().toLowerCase() === 'sapientman46@gmail.com') {
              return;
            }
            refsToDelete.push(d.ref);
          });
        }
        refsToDelete.push(doc(db, 'settings', companyId));
        refsToDelete.push(companyDoc.ref);
      }

      // 3. Delete the user profile itself
      refsToDelete.push(doc(db, 'users', userId));

      const CHUNK_SIZE = 440;
      for (let i = 0; i < refsToDelete.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const chunk = refsToDelete.slice(i, i + CHUNK_SIZE);
        chunk.forEach((ref) => batch.delete(ref));
        await batch.commit();
      }

      // 4. Delete Auth account (if possible)
      if (auth.currentUser && auth.currentUser.uid === userId) {
        try {
          await auth.currentUser.delete();
        } catch (authError: any) {
          if (authError.code === 'auth/requires-recent-login') {
            throw new Error('This operation is sensitive and requires recent authentication. Please log out and log back in, then try again.');
          }
          throw authError;
        }
      }

      this._patchUserCache(userId, null);
      this._allUsersCache = null;
      cacheService.remove('all_users');
      try { localStorage.removeItem('cache_all_users'); } catch {}
      this._allCompaniesCache = null;
      cacheService.remove('all_companies');
      this._emitCacheUpdated('users');
      this._emitCacheUpdated('companies');
      return { success: true };
    } catch (error: any) {
      if (error?.code === 'permission-denied' || String(error?.message || '').toLowerCase().includes('permission')) {
        throw new Error('Permission denied while deleting account or company documents. Only authorized roles can delete company records.');
      }
      handleFirestoreError(error, OperationType.DELETE, `users/${userId}`);
    }
  },

  async getUserCompanies(userId: string, includeArchived: boolean = false, forceRefresh: boolean = false) {
    const filterArchived = (list: any[]) => includeArchived ? list : list.filter((c: any) => !c?.isArchived);
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        const demoCompanies = this._getDemoData('companies');
        const list = demoCompanies.length > 0
          ? demoCompanies
          : [{ id: 'demo_company_id', name: 'Demo Enterprise Ltd.', address: 'Dhaka, Bangladesh', subscriptionStatus: 'active', planType: 'free' }];
        return filterArchived(list);
      }
      if (!userId) return [];

      const now = Date.now();
      const TTL = 600000; // 10 minutes
      if (!forceRefresh && this._userCompaniesCache[userId] && (now - this._userCompaniesCache[userId].timestamp < TTL)) {
        return filterArchived(this._userCompaniesCache[userId].data);
      }

      let staleCompanies: any[] | null = this._userCompaniesCache[userId]?.data || null;
      try {
        const stored = localStorage.getItem(`cache_user_companies_${userId}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && Array.isArray(parsed.data)) {
            if (!staleCompanies) staleCompanies = parsed.data;
            if (!forceRefresh && (now - (parsed.timestamp || 0) < TTL)) {
              this._userCompaniesCache[userId] = parsed;
              return filterArchived(parsed.data);
            }
          }
        }
      } catch {}

      const getAuthFallback = (): any[] => {
        if (staleCompanies) return staleCompanies;
        try {
          const cachedComp = localStorage.getItem('cached_auth_company');
          if (cachedComp) {
            const parsed = JSON.parse(cachedComp);
            if (parsed && parsed.id) return [parsed];
          }
        } catch {}
        return [];
      };

      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isResourceExhaustedCooldownActive() || isOffline) {
        const fallback = getAuthFallback();
        if (fallback.length > 0) markCacheFallbackUsed('companies');
        return filterArchived(fallback);
      }

      const pendingKey = `user_companies_${userId}`;
      if (!forceRefresh && this._pendingRequests[pendingKey]) {
        const shared = await this._pendingRequests[pendingKey];
        return filterArchived(shared);
      }

      const fetchPromise = (async () => {
        try {
          const qOwner = query(collection(db, 'companies'), where('ownerId', '==', userId), limit(100));
          const qCreator = query(collection(db, 'companies'), where('createdBy', '==', userId), limit(100));
          const [resOwner, resCreator] = await Promise.all([
            getDocsWithStatus(qOwner),
            getDocsWithStatus(qCreator)
          ]);

          if (resOwner.queryError && resCreator.queryError) {
            const fallback = getAuthFallback();
            if (fallback.length > 0) markCacheFallbackUsed('companies');
            return fallback;
          }

          const companiesMap = new Map();
          if (!resOwner.queryError && resOwner.snap) {
            resOwner.snap.docs.forEach((doc: any) => {
              companiesMap.set(doc.id, { ...(doc.data() as any), id: doc.id });
            });
          }
          if (!resCreator.queryError && resCreator.snap) {
            resCreator.snap.docs.forEach((doc: any) => {
              if (!companiesMap.has(doc.id)) {
                companiesMap.set(doc.id, { ...(doc.data() as any), id: doc.id });
              }
            });
          }

          const result = Array.from(companiesMap.values());
          const hasPartialError = Boolean(resOwner.queryError || resCreator.queryError);
          const anyFromCache = Boolean(resOwner.fromCache || resCreator.fromCache);

          if (!hasPartialError && !anyFromCache) {
            this._userCompaniesCache[userId] = { data: result, timestamp: now };
            try {
              localStorage.setItem(`cache_user_companies_${userId}`, JSON.stringify({ data: result, timestamp: now }));
            } catch {}
          } else if (result.length === 0 && staleCompanies && staleCompanies.length > 0) {
            markCacheFallbackUsed('companies');
            return staleCompanies;
          }

          return result;
        } finally {
          delete this._pendingRequests[pendingKey];
        }
      })();

      this._pendingRequests[pendingKey] = fetchPromise;
      const result = await fetchPromise;
      return filterArchived(result);
    } catch (error) {
      const stale = this._userCompaniesCache[userId]?.data;
      if (stale) {
        markCacheFallbackUsed('companies');
        return filterArchived(stale);
      }
      console.warn('Error in getUserCompanies:', error);
      return [];
    }
  },

  async switchCompany(userId: string, companyId: string) {
    try {
      if (localStorage.getItem('erp_is_demo_mode') === 'true') {
        return;
      }
      const userRef = doc(db, 'users', userId);
      await updateDoc(userRef, { companyId });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
    }
  },

  // Company + User Scoped Notes & Memos (Zero-listener cached Firestore persistence)
  _notesCache: {} as Record<string, { data: any[]; timestamp: number }>,

  async getUserNotes(companyId: string, userId: string, forceRefresh: boolean = false) {
    if (!companyId || !userId) return [];
    const scopeKey = `${companyId}_${userId}`;
    const storageKey = `erp_notes_cache_${scopeKey}`;
    const now = Date.now();
    const TTL = 30 * 60 * 1000;

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      try {
        const raw = localStorage.getItem(`erp_demo_notes_${scopeKey}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
      return [];
    }

    if (!forceRefresh) {
      const mem = this._notesCache[scopeKey];
      if (mem && Array.isArray(mem.data) && now - mem.timestamp < TTL) {
        return mem.data;
      }
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.data) && now - (parsed.timestamp || 0) < TTL) {
            this._notesCache[scopeKey] = { data: parsed.data, timestamp: parsed.timestamp || now };
            return parsed.data;
          }
        }
      } catch {}
    }

    try {
      const q = query(
        collection(db, 'notes'),
        where('scopeKey', '==', scopeKey),
        limit(200)
      );
      const snap = await getDocs(q);
      this.trackQuota(companyId, snap.size || 1, 0);
      const notes = snap.docs
        .map((d) => ({ ...(d.data() as any), id: d.id }))
        .sort((a: any, b: any) => {
          if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
          return String(b.updatedAtIso || b.updatedAt || '').localeCompare(String(a.updatedAtIso || a.updatedAt || ''));
        });

      this._notesCache[scopeKey] = { data: notes, timestamp: now };
      try {
        localStorage.setItem(storageKey, JSON.stringify({ data: notes, timestamp: now }));
      } catch {}
      return notes;
    } catch (error) {
      console.warn('[getUserNotes] Falling back to scoped local cache:', error);
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.data)) return parsed.data;
        }
      } catch {}
      return [];
    }
  },

  async saveUserNote(companyId: string, userId: string, note: any) {
    if (!companyId || !userId || !note?.id) return note;
    const scopeKey = `${companyId}_${userId}`;
    const storageKey = `erp_notes_cache_${scopeKey}`;
    const nowIso = new Date().toISOString();
    const payload = {
      id: String(note.id),
      companyId,
      userId,
      ownerId: userId,
      scopeKey,
      title: String(note.title || ''),
      content: String(note.content || ''),
      category: String(note.category || 'General'),
      pinned: Boolean(note.pinned),
      date: String(note.date || nowIso.slice(0, 10)),
      updatedAtIso: nowIso,
      createdAtIso: String(note.createdAtIso || nowIso),
    };

    const patchNoteCache = (savedDoc: any) => {
      const prev = this._notesCache[scopeKey]?.data || (() => {
        try {
          const raw = localStorage.getItem(storageKey);
          const parsed = raw ? JSON.parse(raw) : null;
          return Array.isArray(parsed?.data) ? parsed.data : [];
        } catch {
          return [];
        }
      })();
      const idx = prev.findIndex((n: any) => n.id === savedDoc.id);
      const nextList = idx >= 0
        ? prev.map((n: any, i: number) => (i === idx ? { ...n, ...savedDoc } : n))
        : [savedDoc, ...prev];
      const sorted = nextList.sort((a: any, b: any) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
        return String(b.updatedAtIso || '').localeCompare(String(a.updatedAtIso || ''));
      });
      const ts = Date.now();
      this._notesCache[scopeKey] = { data: sorted, timestamp: ts };
      try {
        localStorage.setItem(storageKey, JSON.stringify({ data: sorted, timestamp: ts }));
      } catch {}
    };

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      try {
        const raw = localStorage.getItem(`erp_demo_notes_${scopeKey}`);
        const prev = raw ? JSON.parse(raw) : [];
        const arr = Array.isArray(prev) ? prev : [];
        const idx = arr.findIndex((n: any) => n.id === payload.id);
        const next = idx >= 0 ? arr.map((n: any, i: number) => (i === idx ? payload : n)) : [payload, ...arr];
        localStorage.setItem(`erp_demo_notes_${scopeKey}`, JSON.stringify(next));
      } catch {}
      patchNoteCache(payload);
      return payload;
    }

    patchNoteCache(payload);
    try {
      await setDoc(doc(db, 'notes', payload.id), cleanData({
        ...payload,
        updatedAt: serverTimestamp(),
      }), { merge: true });
      this.trackQuota(companyId, 0, 1);
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `notes/${payload.id}`);
    }
  },

  async deleteUserNote(companyId: string, userId: string, noteId: string) {
    if (!companyId || !userId || !noteId) return;
    const scopeKey = `${companyId}_${userId}`;
    const storageKey = `erp_notes_cache_${scopeKey}`;

    const removeFromNoteCache = () => {
      const prev = this._notesCache[scopeKey]?.data || (() => {
        try {
          const raw = localStorage.getItem(storageKey);
          const parsed = raw ? JSON.parse(raw) : null;
          return Array.isArray(parsed?.data) ? parsed.data : [];
        } catch {
          return [];
        }
      })();
      const next = prev.filter((n: any) => n.id !== noteId);
      const ts = Date.now();
      this._notesCache[scopeKey] = { data: next, timestamp: ts };
      try {
        localStorage.setItem(storageKey, JSON.stringify({ data: next, timestamp: ts }));
      } catch {}
    };

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      try {
        const raw = localStorage.getItem(`erp_demo_notes_${scopeKey}`);
        const prev = raw ? JSON.parse(raw) : [];
        const next = (Array.isArray(prev) ? prev : []).filter((n: any) => n.id !== noteId);
        localStorage.setItem(`erp_demo_notes_${scopeKey}`, JSON.stringify(next));
      } catch {}
      removeFromNoteCache();
      return;
    }

    removeFromNoteCache();
    try {
      await deleteDoc(doc(db, 'notes', noteId));
      this.trackQuota(companyId, 0, 0, 1);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `notes/${noteId}`);
    }
  },

  // Settings
  async getSettings(companyId: string) {
    if (!companyId) return null;
    const SETTINGS_TTL = 1800000; // 30 minutes
    const cacheKey = `settings:${companyId}`;
    const cached = await cacheService.get<any>(cacheKey, { ttlMs: SETTINGS_TTL });
    if (cached) {
      return cached;
    }

    let staleLsSettings: any = null;
    try {
      const persisted = localStorage.getItem(`swr_settings_${companyId}`);
      const persistedTs = Number(localStorage.getItem(`swr_settings_ts_${companyId}`) || '0');
      if (persisted) {
        const parsed = JSON.parse(persisted);
        staleLsSettings = parsed;
        if (persistedTs > 0 && (Date.now() - persistedTs < SETTINGS_TTL)) {
          cacheService.set(cacheKey, parsed, { ttlMs: SETTINGS_TTL });
          return parsed;
        }
      }
    } catch (e) {}

    return cacheService.dedupeInFlight(cacheKey, async () => {
      try {
        const ref = doc(db, 'settings', companyId);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data();
          cacheService.set(cacheKey, data, { ttlMs: SETTINGS_TTL });
          try {
            localStorage.setItem(`swr_settings_${companyId}`, JSON.stringify(data));
            localStorage.setItem(`swr_settings_ts_${companyId}`, String(Date.now()));
          } catch (e) {}
          return data;
        }
        return staleLsSettings;
      } catch (error) {
        if (staleLsSettings) {
          markCacheFallbackUsed('settings');
          return staleLsSettings;
        }
        handleFirestoreError(error, OperationType.GET, `settings/${companyId}`);
        return null;
      }
    });
  },

  async updateSettings(companyId: string, settings: any) {
    try {
      const ref = doc(db, 'settings', companyId);
      const settingsToSave = { ...settings };
      delete settingsToSave.appVersion; // App version is a system config, not company config
      await setDoc(ref, cleanData({ ...settingsToSave, companyId }), { merge: true });

      // Update/refresh cached settings immediately so reads never stay stale
      try {
        const raw = localStorage.getItem(`swr_settings_${companyId}`);
        const prev = raw ? JSON.parse(raw) : {};
        const merged = { ...(prev && typeof prev === 'object' ? prev : {}), ...settingsToSave, companyId };
        localStorage.setItem(`swr_settings_${companyId}`, JSON.stringify(merged));
        localStorage.setItem(`swr_settings_ts_${companyId}`, String(Date.now()));
        cacheService.set(`settings:${companyId}`, merged, { ttlMs: 1800000 });
        this._emitCacheUpdated('settings', companyId);
      } catch {
        cacheService.remove(`settings:${companyId}`);
        try {
          localStorage.removeItem(`swr_settings_${companyId}`);
          localStorage.removeItem(`swr_settings_ts_${companyId}`);
        } catch {}
      }

      // If companyName, companyAddress, phone, email, or website is updated, also update the main company document
      if (settings.companyName || settings.companyAddress || settings.printPhone || settings.printEmail || settings.printWebsite) {
        if (companyId !== 'placeholder') {
          const companyRef = doc(db, 'companies', companyId);
          const companyUpdates: any = {
            updatedAt: serverTimestamp()
          };
          if (settings.companyName) companyUpdates.name = settings.companyName;
          if (settings.companyAddress) companyUpdates.address = settings.companyAddress;
          if (settings.printPhone) companyUpdates.phone = settings.printPhone;
          if (settings.printEmail) companyUpdates.email = settings.printEmail;
          if (settings.printWebsite) companyUpdates.website = settings.printWebsite;
          
          // Use setDoc with merge: true to avoid "No document to update" error if company doc is missing
          await setDoc(companyRef, cleanData(companyUpdates), { merge: true });
          cacheService.remove(`company:${companyId}`);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `settings/${companyId}`);
    }
  },

  async getRolePermissions(companyId: string): Promise<Record<string, string[]> | null> {
    if (!companyId) return null;
    const ROLE_PERMS_TTL = 900000; // 15 minutes
    const cacheKey = `role_permissions:${companyId}`;
    const cached = await cacheService.get<Record<string, string[]>>(cacheKey, { ttlMs: ROLE_PERMS_TTL });
    if (cached) {
      return cached;
    }

    return cacheService.dedupeInFlight(cacheKey, async () => {
      try {
        const ref = doc(db, 'settings', companyId, 'config', 'role_permissions');
        const snap = await getDoc(ref);
        if (!snap.exists()) return null;
        const data = snap.data() as Record<string, string[]>;
        cacheService.set(cacheKey, data, { ttlMs: ROLE_PERMS_TTL });
        return data;
      } catch (error) {
        if (isQuotaErrorLike(error)) {
          activateResourceExhaustedCooldown(`settings/${companyId}/config/role_permissions`);
          console.warn('Role permissions read paused due to quota:', companyId);
        } else {
          console.warn('Error fetching role permissions:', error);
        }
        return await cacheService.get<Record<string, string[]>>(cacheKey, { ttlMs: ROLE_PERMS_TTL, allowStale: true, trackTelemetry: false });
      }
    });
  },

  async updateRolePermissions(companyId: string, permissions: Record<string, string[]>) {
    try {
      if (!companyId) return;
      const ref = doc(db, 'settings', companyId, 'config', 'role_permissions');
      await setDoc(ref, cleanData({ ...permissions, updatedAt: serverTimestamp() }));
      cacheService.set(`role_permissions:${companyId}`, permissions, { ttlMs: 900000 });
      this._emitCacheUpdated('role_permissions', companyId);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `settings/${companyId}/config/role_permissions`);
    }
  },

  // System Configuration
  async getSystemConfig() {
    const SYSTEM_CONFIG_TTL = 900000; // 15 minutes
    const cacheKey = 'system:config';
    const cached = await cacheService.get<any>(cacheKey, { ttlMs: SYSTEM_CONFIG_TTL });
    if (cached) {
      return cached;
    }

    const defaults = {
      statusOnlineText: 'Status: Online',
      statusOfflineText: 'Status: Offline',
      statusErrorText: 'Database Error',
      appVersion: LATEST_VERSION || 'v1.8.5'
    };

    return cacheService.dedupeInFlight(cacheKey, async () => {
      try {
        const snap = await getDoc(doc(db, 'system', 'config'));
        if (snap.exists()) {
          const data = snap.data();
          cacheService.set(cacheKey, data, { ttlMs: SYSTEM_CONFIG_TTL });
          return data;
        }
        return defaults;
      } catch (error) {
        if (isQuotaErrorLike(error)) {
          activateResourceExhaustedCooldown('system/config');
          console.warn('System config read paused due to quota; using defaults/cache.');
        } else {
          console.warn('Error getting system config:', error);
        }
        const stale = await cacheService.get<any>(cacheKey, { ttlMs: SYSTEM_CONFIG_TTL, allowStale: true, trackTelemetry: false });
        return stale || defaults;
      }
    });
  },

  async updateSystemConfig(config: any) {
    try {
      await setDoc(doc(db, 'system', 'config'), cleanData(config), { merge: true });
      const prev = cacheService.getSync<any>('system:config', { allowStale: true, trackTelemetry: false });
      cacheService.set('system:config', { ...(prev && typeof prev === 'object' ? prev : {}), ...config }, { ttlMs: 900000 });
      this._emitCacheUpdated('system_config');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'system/config');
    }
  },

  async getCompanyUsers(companyId: string, forceRefresh = false): Promise<UserProfile[]> {
    return (await this.getUsersByCompany(companyId, forceRefresh)) as UserProfile[];
  },

  async updateTargetAmount(uid: string, target_amount: number, companyId?: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const users = this._getDemoData('users');
      const idx = users.findIndex((u: any) => u.uid === uid || u.id === uid);
      if (idx !== -1) {
        users[idx] = { ...users[idx], target_amount };
        this._saveDemoData('users', users);
      }
      this._patchUserCache(uid, { target_amount }, companyId);
      return;
    }
    try {
      const userRef = doc(db, 'users', uid);
      await updateDoc(userRef, { target_amount });
      this._patchUserCache(uid, { target_amount }, companyId);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  },

  _notificationsCache: {} as Record<string, { data: AppNotification[]; timestamp: number }>,

  _clearNotificationsCache() {
    this._notificationsCache = {};
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('cache_notifications_')) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {}
  },

  _patchNotificationsReadState(id: string, userId: string, isRead: boolean) {
    const applyPatch = (list: AppNotification[]): AppNotification[] =>
      list.map((n) => {
        if (n.id !== id) return n;
        const current = Array.isArray(n.readBy) ? n.readBy : [];
        const nextReadBy = isRead
          ? Array.from(new Set([...current, userId]))
          : current.filter((uid) => uid !== userId);
        return { ...n, readBy: nextReadBy };
      });

    if (this._notificationsCache) {
      Object.keys(this._notificationsCache).forEach((key) => {
        const entry = this._notificationsCache[key];
        if (entry && Array.isArray(entry.data)) {
          entry.data = applyPatch(entry.data);
        }
      });
    }

    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith('cache_notifications_')) continue;
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.data)) {
          localStorage.setItem(
            k,
            JSON.stringify({
              ...parsed,
              data: applyPatch(parsed.data),
            })
          );
        }
      }
    } catch {}
  },

  getCachedNotificationsSnapshot(
    userId: string,
    companyId: string,
    isSuperAdmin: boolean
  ): { data: AppNotification[] | null; timestamp: number; isStale: boolean } {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demo = filterVisibleNotifications(this._getDemoData('notifications') || [], isSuperAdmin);
      return { data: demo, timestamp: Date.now(), isStale: false };
    }
    const normalizedCompanyId = companyId || '';
    const cacheKey = `${userId}_${normalizedCompanyId}_${isSuperAdmin}`;
    const now = Date.now();

    const mem = this._notificationsCache?.[cacheKey];
    if (mem && Array.isArray(mem.data)) {
      return {
        data: filterVisibleNotifications(mem.data, isSuperAdmin),
        timestamp: mem.timestamp || 0,
        isStale: now - (mem.timestamp || 0) >= NOTIFICATIONS_CACHE_TTL_MS,
      };
    }

    try {
      const stored = localStorage.getItem(`cache_notifications_${cacheKey}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && Array.isArray(parsed.data)) {
          const revived = parsed.data.map((n: any) => ({
            ...n,
            createdAt: ensureDate(n.createdAt),
            scheduledAt: n.scheduledAt ? ensureDate(n.scheduledAt) : undefined,
            sentAt: n.sentAt ? ensureDate(n.sentAt) : undefined,
          })) as AppNotification[];
          const filtered = filterVisibleNotifications(revived, isSuperAdmin);
          const ts = parsed.timestamp || 0;
          if (!this._notificationsCache) this._notificationsCache = {};
          this._notificationsCache[cacheKey] = { data: filtered, timestamp: ts };
          return {
            data: filtered,
            timestamp: ts,
            isStale: now - ts >= NOTIFICATIONS_CACHE_TTL_MS,
          };
        }
      }
    } catch {}

    return { data: null, timestamp: 0, isStale: true };
  },

  // Notifications
  async getNotifications(userId: string, companyId: string, isSuperAdmin: boolean, forceRefresh = false): Promise<AppNotification[]> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return filterVisibleNotifications(this._getDemoData('notifications') || [], isSuperAdmin);
    }
    const normalizedCompanyId = companyId || '';
    const cacheKey = `${userId}_${normalizedCompanyId}_${isSuperAdmin}`;
    const now = Date.now();
    const TTL = NOTIFICATIONS_CACHE_TTL_MS;

    if (!forceRefresh && this._notificationsCache && this._notificationsCache[cacheKey] && (now - this._notificationsCache[cacheKey].timestamp < TTL)) {
      return filterVisibleNotifications(this._notificationsCache[cacheKey].data, isSuperAdmin);
    }

    let staleList: AppNotification[] | null = this._notificationsCache?.[cacheKey]?.data
      ? filterVisibleNotifications(this._notificationsCache[cacheKey].data, isSuperAdmin)
      : null;
    try {
      const stored = localStorage.getItem(`cache_notifications_${cacheKey}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && Array.isArray(parsed.data)) {
          const revived = filterVisibleNotifications(
            parsed.data.map((n: any) => ({
              ...n,
              createdAt: ensureDate(n.createdAt),
              scheduledAt: n.scheduledAt ? ensureDate(n.scheduledAt) : undefined,
              sentAt: n.sentAt ? ensureDate(n.sentAt) : undefined
            })) as AppNotification[],
            isSuperAdmin
          );
          if (!staleList) staleList = revived;
          if (!forceRefresh && (now - (parsed.timestamp || 0) < TTL)) {
            if (!this._notificationsCache) this._notificationsCache = {};
            this._notificationsCache[cacheKey] = { data: revived, timestamp: parsed.timestamp || now };
            return revived;
          }
        }
      }
    } catch {}

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isResourceExhaustedCooldownActive() || isOffline) {
      if (staleList) {
        markCacheFallbackUsed('notifications');
        return staleList;
      }
      return [];
    }

    const pendingKey = `notifications_${cacheKey}`;
    if (!forceRefresh && this._pendingRequests[pendingKey]) {
      return this._pendingRequests[pendingKey];
    }

    const fetchPromise = (async () => {
      try {
        let allNotifications: AppNotification[] = [];
        let hasError = false;
        let anyFromCache = false;

        if (isSuperAdmin) {
          const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(50));
          const res = await getDocsWithStatus(q);
          if (res.queryError) hasError = true;
          if (res.fromCache) anyFromCache = true;
          if (!res.queryError && !res.fromCache && companyId) {
            this.trackQuota(companyId, res.snap.size || 1, 0);
          }
          allNotifications = res.snap.docs.map((doc: any) => {
            const data = doc.data();
            return {
              ...data,
              id: doc.id,
              createdAt: ensureDate(data.createdAt),
              scheduledAt: data.scheduledAt ? ensureDate(data.scheduledAt) : undefined,
              sentAt: data.sentAt ? ensureDate(data.sentAt) : undefined
            } as AppNotification;
          });
        } else {
          // Enforce status == 'sent' on all non-founder queries so draft docs never trigger rules permission-denied
          const qAll = query(collection(db, 'notifications'), where('targetType', '==', 'all'), where('status', '==', 'sent'), limit(20));
          const qCompany = companyId
            ? query(collection(db, 'notifications'), where('targetType', '==', 'company'), where('targetId', '==', companyId), where('status', '==', 'sent'), limit(20))
            : null;
          const qUser = userId
            ? query(collection(db, 'notifications'), where('targetType', '==', 'user'), where('targetId', '==', userId), where('status', '==', 'sent'), limit(20))
            : null;

          const [resAll, resCompany, resUser] = await Promise.all([
            getDocsWithStatus(qAll),
            qCompany ? getDocsWithStatus(qCompany) : Promise.resolve({ snap: { docs: [], size: 0 }, queryError: null, fromCache: false }),
            qUser ? getDocsWithStatus(qUser) : Promise.resolve({ snap: { docs: [], size: 0 }, queryError: null, fromCache: false })
          ]);

          if (resAll.queryError && resCompany.queryError && resUser.queryError) {
            hasError = true;
          }
          if (resAll.fromCache || resCompany.fromCache || resUser.fromCache) {
            anyFromCache = true;
          }

          const networkReads =
            (!resAll.queryError && !resAll.fromCache ? (resAll.snap.size || 0) : 0) +
            (!resCompany.queryError && !resCompany.fromCache ? (resCompany.snap.size || 0) : 0) +
            (!resUser.queryError && !resUser.fromCache ? (resUser.snap.size || 0) : 0);
          if (networkReads > 0 && companyId) {
            this.trackQuota(companyId, networkReads, 0);
          }

          const uniqueDocs = new Map();
          [
            ...(resAll.queryError ? [] : resAll.snap.docs),
            ...(resCompany.queryError ? [] : resCompany.snap.docs),
            ...(resUser.queryError ? [] : resUser.snap.docs)
          ].forEach((doc: any) => {
            uniqueDocs.set(doc.id, doc);
          });

          allNotifications = Array.from(uniqueDocs.values()).map((doc: any) => {
            const data = doc.data();
            return {
              ...data,
              id: doc.id,
              createdAt: ensureDate(data.createdAt),
              scheduledAt: data.scheduledAt ? ensureDate(data.scheduledAt) : undefined,
              sentAt: data.sentAt ? ensureDate(data.sentAt) : undefined
            } as AppNotification;
          }).sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
        }

        if (hasError) {
          if (staleList) {
            markCacheFallbackUsed('notifications');
            return staleList;
          }
          return [];
        }

        const finalResult = filterVisibleNotifications(allNotifications, isSuperAdmin);

        if (!anyFromCache) {
          if (!this._notificationsCache) this._notificationsCache = {};
          this._notificationsCache[cacheKey] = { data: finalResult, timestamp: now };
          try {
            localStorage.setItem(`cache_notifications_${cacheKey}`, JSON.stringify({ data: finalResult, timestamp: now }));
          } catch {}
        } else if (finalResult.length === 0 && staleList) {
          return staleList;
        }
        return finalResult;
      } catch (error) {
        console.error('Error fetching notifications:', error);
        if (staleList) {
          markCacheFallbackUsed('notifications');
          return staleList;
        }
        return [];
      } finally {
        delete this._pendingRequests[pendingKey];
      }
    })();

    this._pendingRequests[pendingKey] = fetchPromise;
    return fetchPromise;
  },

  subscribeToNotifications(userId: string, companyId: string, isSuperAdmin: boolean, callback: (notifications: AppNotification[]) => void) {
    const cacheKey = `${userId}_${companyId}_${isSuperAdmin}`;
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      callback(this._getDemoData('notifications') || []);
      return () => {};
    }
    if (isResourceExhaustedCooldownActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      const cached = this._notificationsCache?.[cacheKey]?.data;
      if (cached) {
        callback(cached);
      } else {
        this.getNotifications(userId, companyId, isSuperAdmin, false).then(callback).catch(() => callback([]));
      }
      return () => {};
    }

    if (isSuperAdmin) {
      const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(50));
      let detached = false;
      let unsub: (() => void) | null = null;
      unsub = onSnapshot(q, (snapshot) => {
        const notifications = snapshot.docs.map(doc => {
          const data = doc.data();
          return {
            ...data,
            id: doc.id,
            createdAt: ensureDate(data.createdAt),
            scheduledAt: data.scheduledAt ? ensureDate(data.scheduledAt) : undefined,
            sentAt: data.sentAt ? ensureDate(data.sentAt) : undefined
          } as AppNotification;
        });
        if (!snapshot.metadata?.fromCache) {
          if (!this._notificationsCache) this._notificationsCache = {};
          this._notificationsCache[cacheKey] = { data: notifications, timestamp: Date.now() };
          try {
            localStorage.setItem(`cache_notifications_${cacheKey}`, JSON.stringify({ data: notifications, timestamp: Date.now() }));
          } catch {}
        }
        callback(notifications);
      }, (error: any) => {
        const errCode = String(error?.code || '').toLowerCase();
        if (isQuotaErrorLike(error)) {
          activateResourceExhaustedCooldown('notifications');
        }
        if (isQuotaErrorLike(error) || errCode === 'permission-denied') {
          if (!detached) {
            detached = true;
            if (unsub) { try { unsub(); } catch {} unsub = null; }
          }
        }
        console.warn('Error in superadmin notifications listener:', error);
      });
      return () => {
        if (detached) return;
        detached = true;
        if (unsub) { try { unsub(); } catch {} unsub = null; }
      };
    } else {
      // Note: Adding orderBy('createdAt', 'desc') here requires a composite Firestore index:
      // Collection: notifications | Fields: targetType (ASC), status (ASC), createdAt (DESC)
      const qAll = query(
        collection(db, 'notifications'),
        where('targetType', '==', 'all'),
        where('status', '==', 'sent'),
        limit(30)
      );
      let isFirstFire = true;
      let lastRefreshTs = 0;
      let refreshInFlight = false;
      let detached = false;
      let unsub: (() => void) | null = null;
      const MIN_REFRESH_INTERVAL_MS = 15000;
      unsub = onSnapshot(qAll, async () => {
        const now = Date.now();
        const shouldRefresh =
          !isFirstFire &&
          !isResourceExhaustedCooldownActive() &&
          !refreshInFlight &&
          now - lastRefreshTs >= MIN_REFRESH_INTERVAL_MS;
        isFirstFire = false;
        if (shouldRefresh) {
          lastRefreshTs = now;
          refreshInFlight = true;
          try {
            const data = await this.getNotifications(userId, companyId, false, true);
            if (!detached) callback(data);
          } catch (err) {
            console.warn('Failed to refresh notifications from listener:', err);
          } finally {
            refreshInFlight = false;
          }
        } else if (!refreshInFlight) {
          try {
            const data = await this.getNotifications(userId, companyId, false, false);
            if (!detached) callback(data);
          } catch (err) {
            console.warn('Failed to load cached notifications from listener:', err);
          }
        }
      }, (error: any) => {
        const errCode = String(error?.code || '').toLowerCase();
        if (isQuotaErrorLike(error)) {
          activateResourceExhaustedCooldown('notifications');
        }
        if (isQuotaErrorLike(error) || errCode === 'permission-denied') {
          if (!detached) {
            detached = true;
            if (unsub) { try { unsub(); } catch {} unsub = null; }
          }
        }
        console.warn('Error in notifications listener:', error);
      });
      return () => {
        if (detached) return;
        detached = true;
        if (unsub) { try { unsub(); } catch {} unsub = null; }
      };
    }
  },

  async createNotification(notification: Partial<AppNotification>) {
    try {
      const ref = doc(collection(db, 'notifications'));
      const data = cleanData({
        ...notification,
        id: ref.id,
        createdAt: serverTimestamp(),
        status: notification.status || 'draft'
      });
      await setDoc(ref, data);
      this._clearNotificationsCache();
      emitNotificationsChanged();
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'notifications');
    }
  },

  async updateNotification(id: string, updates: Partial<AppNotification>) {
    try {
      await updateDoc(doc(db, 'notifications', id), updates);
      this._clearNotificationsCache();
      emitNotificationsChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
    }
  },

  async deleteNotification(id: string) {
    try {
      await deleteDoc(doc(db, 'notifications', id));
      this._clearNotificationsCache();
      emitNotificationsChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `notifications/${id}`);
    }
  },

  async markNotificationAsRead(id: string, userId: string) {
    try {
      await updateDoc(doc(db, 'notifications', id), {
        readBy: arrayUnion(userId)
      });
      this._patchNotificationsReadState(id, userId, true);
      emitNotificationsChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
    }
  },

  async markNotificationAsUnread(id: string, userId: string) {
    try {
      await updateDoc(doc(db, 'notifications', id), {
        readBy: arrayRemove(userId)
      });
      this._patchNotificationsReadState(id, userId, false);
      emitNotificationsChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
    }
  },

  _patchOrdersCache(companyId: string | undefined, item: any, op: 'add' | 'update' | 'delete') {
    const patchForCompany = (compId: string) => {
      if (!compId) return;
      const now = Date.now();
      let list: any[] | null = this._ordersCache[compId]?.data ? [...this._ordersCache[compId].data] : null;
      if (!list) {
        try {
          const persisted = localStorage.getItem(`cache_orders_${compId}`);
          if (persisted) {
            const parsed = JSON.parse(persisted);
            if (parsed && Array.isArray(parsed.data)) list = [...parsed.data];
          }
        } catch (e) {}
      }
      if (!list) {
        if (op === 'add' && item?.id) {
          list = [item];
        } else {
          return;
        }
      } else if (op === 'add') {
        const existsIdx = list.findIndex(o => o.id === item.id);
        if (existsIdx === -1) list = [item, ...list];
        else list[existsIdx] = { ...list[existsIdx], ...item };
      } else if (op === 'update') {
        let matched = false;
        list = list.map(o => {
          if (o.id === item.id) {
            matched = true;
            return { ...o, ...item };
          }
          return o;
        });
        if (!matched) return;
      } else if (op === 'delete') {
        const beforeLen = list.length;
        list = list.filter(o => o.id !== item.id);
        if (list.length === beforeLen) return;
      }
      this._ordersCache[compId] = { data: list, timestamp: now };
      try {
        localStorage.setItem(`cache_orders_${compId}`, JSON.stringify({ data: list, timestamp: now }));
      } catch (e) {}
      this._emitCacheUpdated('orders', compId);
    };

    if (companyId) {
      patchForCompany(companyId);
      return;
    }
    const knownCompanyIds = new Set<string>(Object.keys(this._ordersCache));
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('cache_orders_')) {
          knownCompanyIds.add(k.slice('cache_orders_'.length));
        }
      }
    } catch (e) {}
    knownCompanyIds.forEach(patchForCompany);
  },

  invalidateOrdersCache(companyId: string) {
    if (!companyId) return;
    delete this._ordersCache[companyId];
    try {
      localStorage.removeItem(`cache_orders_${companyId}`);
    } catch (e) {}
  },

  _patchMachinesCache(companyId: string | undefined, item: any, op: 'add' | 'update' | 'delete') {
    const patchForCompany = (compId: string) => {
      if (!compId) return;
      const now = Date.now();
      let list: any[] | null = this._machinesCache[compId]?.data ? [...this._machinesCache[compId].data] : null;
      if (!list) {
        try {
          const persisted = localStorage.getItem(`cache_machines_${compId}`);
          if (persisted) {
            const parsed = JSON.parse(persisted);
            if (parsed && Array.isArray(parsed.data)) list = [...parsed.data];
          }
        } catch (e) {}
      }
      if (!list) {
        if (op === 'add' && item?.id) {
          list = [item];
        } else {
          return;
        }
      } else if (op === 'add') {
        const existsIdx = list.findIndex(m => m.id === item.id);
        if (existsIdx === -1) list = [...list, item];
        else list[existsIdx] = { ...list[existsIdx], ...item };
      } else if (op === 'update') {
        let matched = false;
        list = list.map(m => {
          if (m.id === item.id) {
            matched = true;
            return { ...m, ...item };
          }
          return m;
        });
        if (!matched) return;
      } else if (op === 'delete') {
        const beforeLen = list.length;
        list = list.filter(m => m.id !== item.id);
        if (list.length === beforeLen) return;
      }
      this._machinesCache[compId] = { data: list, timestamp: now };
      try {
        localStorage.setItem(`cache_machines_${compId}`, JSON.stringify({ data: list, timestamp: now }));
      } catch (e) {}
      this._emitCacheUpdated('machines', compId);
    };

    if (companyId) {
      patchForCompany(companyId);
      return;
    }
    const knownCompanyIds = new Set<string>(Object.keys(this._machinesCache));
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('cache_machines_')) {
          knownCompanyIds.add(k.slice('cache_machines_'.length));
        }
      }
    } catch (e) {}
    knownCompanyIds.forEach(patchForCompany);
  },

  invalidateMachinesCache(companyId: string) {
    if (!companyId) return;
    delete this._machinesCache[companyId];
    try {
      localStorage.removeItem(`cache_machines_${companyId}`);
    } catch (e) {}
  },

  // Order Management
  async getOrders(companyId: string, forceRefresh = false): Promise<PrintingOrder[]> {
    if (!companyId) return [];
    const now = Date.now();
    if (!forceRefresh && this._ordersCache[companyId] && (now - this._ordersCache[companyId].timestamp < 600000)) {
      return this._ordersCache[companyId].data;
    }
    try {
      const persisted = localStorage.getItem(`cache_orders_${companyId}`);
      if (!forceRefresh && persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && Array.isArray(parsed.data) && (now - (parsed.timestamp || 0) < 600000)) {
          this._ordersCache[companyId] = parsed;
          return parsed.data;
        }
      }
    } catch (e) {}

    try {
      const q = query(collection(db, 'orders'), where('companyId', '==', companyId), limit(50));
      const snapshot = await getDocs(q);
      const orders = snapshot.docs.map(doc => {
        const data = doc.data();
        // Migration logic: if items is missing, create it from legacy fields
        if (!data.items && data.itemName) {
          data.items = [{
            itemId: data.itemId || '',
            itemName: data.itemName,
            quantity: data.quantity || 0,
            price: data.price || 0,
            printDesign: data.printDesign,
            printType: data.printType,
            isDoubleSided: data.isDoubleSided,
            machineId: data.machineId,
            machineName: data.machineName,
            finishedItemId: data.finishedItemId,
            finishedItemName: data.finishedItemName
          }];
        }
        return { ...(data as any), id: doc.id } as unknown as PrintingOrder;
      });

      this._ordersCache[companyId] = { data: orders, timestamp: now };
      try {
        localStorage.setItem(`cache_orders_${companyId}`, JSON.stringify({ data: orders, timestamp: now }));
      } catch (e) {}

      return orders;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'orders');
      return [];
    }
  },

  async createOrder(order: Partial<PrintingOrder>) {
    try {
      const ref = doc(collection(db, 'orders'));
      const data = cleanData({
        ...order,
        id: ref.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        status: order.status || 'Pending',
        isConvertedToFinishGoods: false,
        isConvertedToSalesVoucher: false
      });
      await setDoc(ref, data);
      if (order.companyId) {
        const nowIso = new Date().toISOString();
        this._patchOrdersCache(order.companyId, {
          ...data,
          id: ref.id,
          createdAt: nowIso,
          updatedAt: nowIso
        }, 'add');
        this._emitCacheUpdated('orders', order.companyId);
      }
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'orders');
    }
  },

  async convertToFinishGoods(companyId: string, orderId: string) {
    try {
      if (this.isQuotaExceeded(companyId)) {
        triggerQuotaEvent('orders');
        throw new Error(`Database quota exceeded. Write operations are disabled until your quota resets.`);
      }

      const orderRef = doc(db, 'orders', orderId);
      const sjCounterRef = doc(db, 'counters', `${companyId}_voucher_stock_journal`);

      // Preload existing items by name once from cache/master so transaction reads stay bounded
      const masterItems = await this.getItems(companyId);
      const itemsById = new Map<string, any>();
      const itemsByName = new Map<string, any>();
      (masterItems || []).forEach((it: any) => {
        if (it?.id) itemsById.set(it.id, it);
        const key = String(it?.name || '').trim().toLowerCase();
        if (key && !itemsByName.has(key)) itemsByName.set(key, it);
      });

      const txResult = await runTransaction(db, async (transaction) => {
        const orderSnap = await transaction.get(orderRef);
        if (!orderSnap.exists()) throw new Error('Order not found');
        const order = orderSnap.data() as PrintingOrder;
        if (order.isConvertedToFinishGoods) {
          return { alreadyConverted: true as const };
        }

        const hasItemsArray = Array.isArray(order.items) && order.items.length > 0;
        const items = hasItemsArray
          ? order.items.map(it => ({ ...it }))
          : [{
              itemId: order.itemId!,
              itemName: order.itemName!,
              quantity: order.quantity!,
              price: order.price || 0,
              printDesign: order.printDesign
            }];

        // Collect all existing item & godown refs to read atomically before any writes
        const readRefsMap = new Map<string, DocumentReference>();
        readRefsMap.set(sjCounterRef.path, sjCounterRef);
        const defaultGodownId = String((order as any).godownId || (order as any).godown_id || '').trim();

        for (const item of items) {
          const itemGodownId = String((item as any).godownId || (item as any).godown_id || defaultGodownId).trim();
          if (item.itemId) {
            const rawRef = doc(db, 'items', item.itemId);
            readRefsMap.set(rawRef.path, rawRef);
            if (itemGodownId) {
              const gsRef = doc(db, 'godown_stock', `${itemGodownId}_${item.itemId}`);
              readRefsMap.set(gsRef.path, gsRef);
            }
          }
          const finishGoodName = item.printDesign
            ? `${item.itemName} - ${item.printDesign}`
            : item.itemName;
          const finishGoodKey = String(finishGoodName || '').trim().toLowerCase();
          const existingMaster = itemsByName.get(finishGoodKey);
          if (existingMaster?.id) {
            const fgRef = doc(db, 'items', existingMaster.id);
            readRefsMap.set(fgRef.path, fgRef);
            if (itemGodownId) {
              const fgGsRef = doc(db, 'godown_stock', `${itemGodownId}_${existingMaster.id}`);
              readRefsMap.set(fgGsRef.path, fgGsRef);
            }
          }
        }

        const readEntries = Array.from(readRefsMap.entries());
        const readSnaps = await Promise.all(readEntries.map(([, ref]) => transaction.get(ref)));
        const snapsCache: Record<string, DocumentSnapshot> = {};
        readEntries.forEach(([path], i) => {
          snapsCache[path] = readSnaps[i];
        });

        const sjCounterSnap = snapsCache[sjCounterRef.path];
        const nextSerial = sjCounterSnap && sjCounterSnap.exists()
          ? (Number(sjCounterSnap.data()?.lastSerial || 0) + 1)
          : 1;
        const conversionDate = formatToYMD(new Date().toISOString().split('T')[0]);
        const sjRef = doc(collection(db, 'vouchers'));
        const sjNo = `SJ-${nextSerial}`;

        const createdFinishGoods = new Map<string, { ref: DocumentReference; payload: any; qty: number; totalCost: number }>();
        const stockDeltaById = new Map<string, { baseStock: number; delta: number }>();
        const avgCostById = new Map<string, number>();
        const runningFgState = new Map<string, { qty: number; cost: number }>();
        const godownDeltaMap = new Map<string, { godownId: string; itemId: string; delta: number }>();
        const invDocs: Array<{ ref: DocumentReference; payload: any; cachePayload: any }> = [];
        const itemCacheOps: Array<{ op: 'add' | 'update'; payload: any }> = [];
        let topLevelFinishedItemId: string | undefined;
        let topLevelFinishedItemName: string | undefined;
        let totalJournalAmount = 0;

        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx];
          if (!item.itemId) continue;

          const qtyVal = Number(item.quantity) || 0;
          const itemGodownId = String((item as any).godownId || (item as any).godown_id || defaultGodownId).trim();
          const rawRef = doc(db, 'items', item.itemId);
          const rawSnap = snapsCache[rawRef.path];
          const rawMaster = rawSnap && rawSnap.exists() ? { ...rawSnap.data(), id: rawSnap.id } : itemsById.get(item.itemId);

          const rawUnitCost = Number(
            (item as any).rawCost ?? (item as any).cost ?? rawMaster?.avg_cost ?? rawMaster?.opening_rate ?? rawMaster?.purchase_price ?? 0
          ) || 0;
          const extraProdCost = Number((item as any).printingCost ?? (item as any).productionCost ?? 0) || 0;
          const producedUnitCost = rawUnitCost + extraProdCost;
          const lineRawCost = qtyVal * rawUnitCost;
          const lineProdCost = qtyVal * producedUnitCost;
          totalJournalAmount += lineProdCost;

          // Raw item consumption delta
          const rawEntry = stockDeltaById.get(item.itemId) || {
            baseStock: Number(rawMaster?.current_stock) || 0,
            delta: 0
          };
          rawEntry.delta -= qtyVal;
          stockDeltaById.set(item.itemId, rawEntry);

          if (itemGodownId) {
            const rawGsKey = `${itemGodownId}_${item.itemId}`;
            const cur = godownDeltaMap.get(rawGsKey) || { godownId: itemGodownId, itemId: item.itemId, delta: 0 };
            cur.delta -= qtyVal;
            godownDeltaMap.set(rawGsKey, cur);
          }

          // Record Consumption inventory entry for Stock Journal
          const outInvRef = doc(collection(db, 'inventory_entries'));
          const outInvBase: any = {
            voucher_id: sjRef.id,
            companyId,
            v_type: 'Stock Journal',
            date: conversionDate,
            item_id: item.itemId,
            item_name: rawMaster?.name || item.itemName || '',
            unit_name: rawMaster?.unit_name || 'Pcs',
            godown_id: itemGodownId || '',
            qty: qtyVal,
            rate: rawUnitCost,
            amount: lineRawCost,
            movement_type: 'Outward',
            m_type: 'Outward',
            entry_type: 'Consumption'
          };
          invDocs.push({
            ref: outInvRef,
            payload: { ...outInvBase, created_at: serverTimestamp() },
            cachePayload: { ...outInvBase, id: outInvRef.id, created_at: new Date() }
          });

          // Resolve or create Finish Good master
          const finishGoodName = item.printDesign
            ? `${item.itemName} - ${item.printDesign}`
            : item.itemName;
          const finishGoodKey = String(finishGoodName || '').trim().toLowerCase();
          const existingMaster = itemsByName.get(finishGoodKey);
          const pendingCreated = createdFinishGoods.get(finishGoodKey);

          let finishGoodId = '';
          if (existingMaster) {
            finishGoodId = existingMaster.id;
            const fgRef = doc(db, 'items', finishGoodId);
            const fgSnap = snapsCache[fgRef.path];
            const liveFg = fgSnap && fgSnap.exists() ? { ...fgSnap.data(), id: fgSnap.id } : existingMaster;

            const fgEntry = stockDeltaById.get(finishGoodId) || {
              baseStock: Number(liveFg.current_stock) || 0,
              delta: 0
            };
            fgEntry.delta += qtyVal;
            stockDeltaById.set(finishGoodId, fgEntry);

            const curState = runningFgState.get(finishGoodId) || {
              qty: Math.max(0, Number(liveFg.current_stock) || 0),
              cost: Number(liveFg.avg_cost) || 0
            };
            const combinedQty = curState.qty + qtyVal;
            const nextAvgCost = combinedQty > 0 && producedUnitCost > 0
              ? ((curState.qty * curState.cost) + lineProdCost) / combinedQty
              : curState.cost;
            runningFgState.set(finishGoodId, { qty: combinedQty, cost: nextAvgCost });
            if (nextAvgCost !== curState.cost || (producedUnitCost > 0 && curState.cost === 0)) {
              avgCostById.set(finishGoodId, Number(nextAvgCost.toFixed(4)));
            }
          } else if (pendingCreated) {
            finishGoodId = pendingCreated.ref.id;
            pendingCreated.qty += qtyVal;
            pendingCreated.totalCost += lineProdCost;
            pendingCreated.payload.current_stock = pendingCreated.qty;
            pendingCreated.payload.avg_cost = pendingCreated.qty > 0
              ? Number((pendingCreated.totalCost / pendingCreated.qty).toFixed(4))
              : 0;
          } else {
            const newRef = doc(collection(db, 'items'));
            finishGoodId = newRef.id;
            const newFinishGood = cleanData({
              id: newRef.id,
              companyId,
              name: finishGoodName,
              unit_name: rawMaster?.unit_name || 'Pcs',
              unit_id: rawMaster?.unit_id || '',
              current_stock: qtyVal,
              avg_cost: Number(producedUnitCost.toFixed(4)),
              category: 'Finish Goods',
              createdAt: serverTimestamp()
            });
            createdFinishGoods.set(finishGoodKey, {
              ref: newRef,
              payload: newFinishGood,
              qty: qtyVal,
              totalCost: lineProdCost
            });
          }

          if (itemGodownId && finishGoodId) {
            const fgGsKey = `${itemGodownId}_${finishGoodId}`;
            const cur = godownDeltaMap.get(fgGsKey) || { godownId: itemGodownId, itemId: finishGoodId, delta: 0 };
            cur.delta += qtyVal;
            godownDeltaMap.set(fgGsKey, cur);
          }

          // Record Production inventory entry for Stock Journal
          const inInvRef = doc(collection(db, 'inventory_entries'));
          const inInvBase: any = {
            voucher_id: sjRef.id,
            companyId,
            v_type: 'Stock Journal',
            date: conversionDate,
            item_id: finishGoodId,
            item_name: finishGoodName || '',
            unit_name: rawMaster?.unit_name || 'Pcs',
            godown_id: itemGodownId || '',
            qty: qtyVal,
            rate: producedUnitCost,
            amount: lineProdCost,
            movement_type: 'Inward',
            m_type: 'Inward',
            entry_type: 'Production'
          };
          invDocs.push({
            ref: inInvRef,
            payload: { ...inInvBase, created_at: serverTimestamp() },
            cachePayload: { ...inInvBase, id: inInvRef.id, created_at: new Date() }
          });

          items[idx] = {
            ...item,
            finishedItemId: finishGoodId,
            finishedItemName: finishGoodName
          };
          if (idx === 0) {
            topLevelFinishedItemId = finishGoodId;
            topLevelFinishedItemName = finishGoodName;
          }
        }

        // Write Stock Journal voucher
        const orderRefNo = order.orderNumber || (order as { orderNo?: string }).orderNo || orderId;
        const sjVoucherBase: any = {
          id: sjRef.id,
          companyId,
          v_type: 'Stock Journal',
          v_date: conversionDate,
          v_no: sjNo,
          reference_no: sjNo,
          serial_no: nextSerial,
          total_amount: Number(totalJournalAmount.toFixed(2)),
          party_name: order.clientName || '',
          source_order_id: orderId,
          order_no: orderRefNo,
          narration: `Production conversion for Order #${orderRefNo}`,
          createdBy: auth.currentUser?.uid || ''
        };
        transaction.set(sjRef, cleanData({ ...sjVoucherBase, createdAt: serverTimestamp() }));

        // Write Stock Journal inventory entries
        invDocs.forEach(docOp => {
          transaction.set(docOp.ref, cleanData(docOp.payload));
        });

        // Write coalesced existing item updates
        const allItemIdsToUpdate = Array.from(new Set([...stockDeltaById.keys(), ...avgCostById.keys()]));
        allItemIdsToUpdate.forEach(itemId => {
          const ref = doc(db, 'items', itemId);
          const snap = snapsCache[ref.path];
          if (!snap || !snap.exists()) return;
          const deltaInfo = stockDeltaById.get(itemId);
          const nextAvg = avgCostById.get(itemId);
          const updateData: Record<string, any> = {};
          const cacheUpdate: Record<string, any> = { id: itemId };
          if (deltaInfo && deltaInfo.delta !== 0) {
            updateData.current_stock = increment(deltaInfo.delta);
            cacheUpdate.current_stock = deltaInfo.baseStock + deltaInfo.delta;
          }
          if (nextAvg !== undefined) {
            updateData.avg_cost = nextAvg;
            cacheUpdate.avg_cost = nextAvg;
          }
          if (Object.keys(updateData).length > 0) {
            updateData.updatedAt = serverTimestamp();
            transaction.update(ref, updateData);
            itemCacheOps.push({ op: 'update', payload: cacheUpdate });
          }
        });

        // Write newly created Finish Goods items
        const nowIso = new Date().toISOString();
        createdFinishGoods.forEach(({ ref, payload }) => {
          transaction.set(ref, payload);
          itemCacheOps.push({ op: 'add', payload: { ...payload, createdAt: nowIso } });
        });

        // Write coalesced godown_stock updates
        godownDeltaMap.forEach(({ godownId, itemId, delta }, gsKey) => {
          if (delta !== 0) {
            transaction.set(doc(db, 'godown_stock', gsKey), {
              godown_id: godownId,
              item_id: itemId,
              companyId,
              current_stock: increment(delta),
              updatedAt: serverTimestamp()
            }, { merge: true });
          }
        });

        // Update Order & Stock Journal serial counter atomically
        const orderUpdatePayload: Record<string, any> = {
          isConvertedToFinishGoods: true,
          stockJournalVoucherId: sjRef.id,
          updatedAt: serverTimestamp()
        };
        if (hasItemsArray) {
          orderUpdatePayload.items = items;
        } else if (topLevelFinishedItemId) {
          orderUpdatePayload.finishedItemId = topLevelFinishedItemId;
          orderUpdatePayload.finishedItemName = topLevelFinishedItemName;
        }
        transaction.update(orderRef, orderUpdatePayload);

        transaction.set(sjCounterRef, {
          lastSerial: nextSerial,
          vType: 'Stock Journal',
          companyId,
          updatedAt: serverTimestamp()
        }, { merge: true });

        return {
          alreadyConverted: false as const,
          sjVoucher: { ...sjVoucherBase, createdAt: nowIso },
          mappedInventory: invDocs.map(d => d.cachePayload),
          nextSerial,
          itemCacheOps,
          orderUpdatePayload,
          nowIso,
          writeCount: 3 + invDocs.length + allItemIdsToUpdate.length + createdFinishGoods.size + godownDeltaMap.size
        };
      });

      if (!txResult || txResult.alreadyConverted) return;

      this.trackQuota(companyId, 2, txResult.writeCount);

      txResult.itemCacheOps.forEach(({ op, payload }) => {
        this._updateCachedCollection('items', companyId, payload, op);
      });
      this._patchCachesOnCreate(companyId, txResult.sjVoucher, [], txResult.mappedInventory);
      const sjCounterKey = `${companyId}_stock_journal`;
      this._serialsCounterCache[sjCounterKey] = { lastSerial: txResult.nextSerial, timestamp: Date.now() };
      try {
        localStorage.setItem(`counter_${sjCounterKey}`, JSON.stringify({ lastSerial: txResult.nextSerial, timestamp: Date.now() }));
      } catch {}
      this._adjustCollectionCountCache('vouchers', companyId, 1);

      this._patchOrdersCache(companyId, {
        id: orderId,
        ...txResult.orderUpdatePayload,
        updatedAt: txResult.nowIso
      }, 'update');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `orders/${orderId}/conversion`);
    }
  },

  async updateOrder(id: string, updates: Partial<PrintingOrder>, companyId?: string) {
    try {
      const cleanedUpdates = cleanData({
        ...updates,
        updatedAt: serverTimestamp()
      });
      await updateDoc(doc(db, 'orders', id), cleanedUpdates);
      const { updatedAt: _ts, ...plainUpdates } = updates;
      this._patchOrdersCache(companyId || updates.companyId, {
        id,
        ...plainUpdates,
        updatedAt: new Date().toISOString()
      }, 'update');
      this._emitCacheUpdated('orders', companyId || updates.companyId);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${id}`);
    }
  },

  async assignMachineAndUpdateOrderBatch(
    companyId: string,
    orderId: string,
    orderUpdates: Partial<PrintingOrder>,
    machineUpdates: Array<{ machineId: string; updates: Partial<PrintingMachine> }> = []
  ) {
    if (!companyId || !orderId) return;
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      this._demoUpdate('orders', orderId, { ...orderUpdates, updatedAt: new Date().toISOString() });
      const { updatedAt: _ts, ...plainOrderUpdates } = orderUpdates;
      this._patchOrdersCache(companyId, { id: orderId, ...plainOrderUpdates, updatedAt: new Date().toISOString() }, 'update');
      machineUpdates.forEach(({ machineId, updates }) => {
        if (!machineId) return;
        this._demoUpdate('machines', machineId, updates);
        this._patchMachinesCache(companyId, { id: machineId, ...updates }, 'update');
      });
      this._emitCacheUpdated('orders', companyId);
      if (machineUpdates.length > 0) this._emitCacheUpdated('machines', companyId);
      return;
    }

    try {
      const batch = writeBatch(db);
      batch.update(
        doc(db, 'orders', orderId),
        cleanData({ ...orderUpdates, updatedAt: serverTimestamp() })
      );
      const dedupedMachines = new Map<string, Partial<PrintingMachine>>();
      machineUpdates.forEach(({ machineId, updates }) => {
        if (machineId) {
          dedupedMachines.set(machineId, updates);
        }
      });
      dedupedMachines.forEach((updates, machineId) => {
        batch.update(doc(db, 'machines', machineId), cleanData(updates));
      });
      await batch.commit();
      this.trackQuota(companyId, 0, 1 + dedupedMachines.size);

      const { updatedAt: _ts, ...plainOrderUpdates } = orderUpdates;
      this._patchOrdersCache(companyId, {
        id: orderId,
        ...plainOrderUpdates,
        updatedAt: new Date().toISOString()
      }, 'update');
      dedupedMachines.forEach((updates, machineId) => {
        this._patchMachinesCache(companyId, { id: machineId, ...updates }, 'update');
      });
      this._emitCacheUpdated('orders', companyId);
      if (dedupedMachines.size > 0) this._emitCacheUpdated('machines', companyId);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  },

  async deleteOrder(id: string, companyId?: string) {
    try {
      await deleteDoc(doc(db, 'orders', id));
      this._patchOrdersCache(companyId, { id }, 'delete');
      this._emitCacheUpdated('orders', companyId);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `orders/${id}`);
    }
  },

  // Machine Management
  async getMachines(companyId: string, forceRefresh = false): Promise<PrintingMachine[]> {
    if (!companyId) return [];
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._getDemoData('machines') || [];
    }
    const now = Date.now();
    const TTL = 600000; // 10 minutes
    if (!forceRefresh && this._machinesCache[companyId] && (now - this._machinesCache[companyId].timestamp < TTL)) {
      return this._machinesCache[companyId].data;
    }

    let staleMachines: PrintingMachine[] | null = this._machinesCache[companyId]?.data || null;
    try {
      const persisted = localStorage.getItem(`cache_machines_${companyId}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && Array.isArray(parsed.data)) {
          if (!staleMachines) staleMachines = parsed.data;
          if (!forceRefresh && (now - (parsed.timestamp || 0) < TTL)) {
            this._machinesCache[companyId] = parsed;
            return parsed.data;
          }
        }
      }
    } catch (e) {}

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isResourceExhaustedCooldownActive() || isOffline) {
      if (staleMachines) {
        markCacheFallbackUsed('machines');
        return staleMachines;
      }
      return [];
    }

    try {
      const q = query(collection(db, 'machines'), where('companyId', '==', companyId), limit(500));
      const res = await getDocsWithStatus(q);
      if (res.queryError) {
        if (staleMachines) {
          markCacheFallbackUsed('machines');
          return staleMachines;
        }
        return [];
      }
      const machines = res.snap.docs.map((doc: any) => ({ ...(doc.data() as any), id: doc.id } as unknown as PrintingMachine));
      if (res.fromCache && machines.length === 0 && staleMachines) {
        markCacheFallbackUsed('machines');
        return staleMachines;
      }
      if (!res.fromCache) {
        this.trackQuota(companyId, res.snap.size || 1, 0);
        this._machinesCache[companyId] = { data: machines, timestamp: now };
        try {
          localStorage.setItem(`cache_machines_${companyId}`, JSON.stringify({ data: machines, timestamp: now }));
        } catch (e) {}
      }
      return machines;
    } catch (error) {
      if (staleMachines) {
        markCacheFallbackUsed('machines');
        return staleMachines;
      }
      console.warn('Error in getMachines:', error);
      return [];
    }
  },

  async getUniquePrintDesigns(companyId: string): Promise<string[]> {
    try {
      const orders = await this.getOrders(companyId);
      const designs = new Set<string>();
      orders.forEach(order => {
        if (order.printDesign) designs.add(order.printDesign);
        (order.items || []).forEach(item => {
          if (item.printDesign) designs.add(item.printDesign);
        });
      });
      return Array.from(designs).sort();
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'orders');
      return [];
    }
  },

  async getClientOrderHistory(companyId: string, clientId: string): Promise<PrintingOrder[]> {
    try {
      const q = query(
        collection(db, 'orders'), 
        where('companyId', '==', companyId),
        where('clientId', '==', clientId),
        limit(50)
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ ...(doc.data() as any), id: doc.id } as unknown as PrintingOrder));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'orders');
      return [];
    }
  },

  async createMachine(machine: Partial<PrintingMachine>) {
    try {
      const ref = doc(collection(db, 'machines'));
      const data = cleanData({
        ...machine,
        id: ref.id,
        createdAt: serverTimestamp(),
        status: machine.status || 'Idle'
      });
      await setDoc(ref, data);
      if (machine.companyId) {
        this._patchMachinesCache(machine.companyId, {
          ...data,
          id: ref.id,
          createdAt: new Date().toISOString()
        }, 'add');
        this._emitCacheUpdated('machines', machine.companyId);
      }
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'machines');
    }
  },

  async updateMachine(id: string, updates: Partial<PrintingMachine>, companyId?: string) {
    try {
      const cleanedUpdates = cleanData(updates);
      await updateDoc(doc(db, 'machines', id), cleanedUpdates);
      this._patchMachinesCache(companyId || updates.companyId, {
        id,
        ...updates
      }, 'update');
      this._emitCacheUpdated('machines', companyId || updates.companyId);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `machines/${id}`);
    }
  },

  async deleteMachine(id: string, companyId?: string) {
    try {
      await deleteDoc(doc(db, 'machines', id));
      this._patchMachinesCache(companyId, { id }, 'delete');
      this._emitCacheUpdated('machines', companyId);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `machines/${id}`);
    }
  },

  async updateUserPermissions(userId: string, permissions: string[], companyId?: string) {
    try {
      await updateDoc(doc(db, 'users', userId), { permissions });
      this._patchUserCache(userId, { permissions }, companyId);
      if (companyId) {
        cacheService.remove(`role_permissions:${companyId}`);
      } else {
        cacheService.invalidateByPrefix('role_permissions:');
      }
      this._emitCacheUpdated('users', companyId);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
    }
  },

  getCachedUsersSnapshot(companyId: string): any[] | null {
    if (!companyId) return null;
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoUsers = this._getDemoData('users').filter((u: any) => !u.companyId || u.companyId === companyId);
      return demoUsers.map((u: any) => ({ ...u, uid: u.uid || u.id, id: u.id || u.uid }));
    }
    if (this._usersCache[companyId]?.data && Array.isArray(this._usersCache[companyId].data)) {
      return this._usersCache[companyId].data;
    }
    try {
      const raw = localStorage.getItem(`col_cache_users_${companyId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.data)) {
          this._usersCache[companyId] = { data: parsed.data, timestamp: parsed.timestamp || Date.now() };
          return parsed.data;
        }
      }
    } catch {}
    return null;
  },

  async getUsersByCompany(companyId: string, forceRefresh = false): Promise<any[]> {
    if (!companyId) return [];
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoUsers = this._getDemoData('users').filter((u: any) => !u.companyId || u.companyId === companyId);
      return demoUsers.map((u: any) => ({ ...u, uid: u.uid || u.id, id: u.id || u.uid }));
    }
    const now = Date.now();
    const USERS_TTL = 300000; // 5 minutes cache TTL; bypass if forceRefresh is true
    if (!forceRefresh && this._usersCache[companyId] && (now - this._usersCache[companyId].timestamp < USERS_TTL)) {
      return this._usersCache[companyId].data;
    }

    if (!forceRefresh) {
      try {
        const raw = localStorage.getItem(`col_cache_users_${companyId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.data) && (now - (parsed.timestamp || 0) < USERS_TTL)) {
            this._usersCache[companyId] = { data: parsed.data, timestamp: parsed.timestamp || now };
            return parsed.data;
          }
        }
      } catch {}
    }

    const pendingKey = `users_${companyId}`;
    if (!forceRefresh && (this as any)._pendingRequests[pendingKey]) {
      return (this as any)._pendingRequests[pendingKey];
    }

    const fetchPromise = (async () => {
      try {
        const q = query(collection(db, 'users'), where('companyId', '==', companyId), limit(500));
        const res = await getDocsWithStatus(q);

        if (res.queryError) {
          const fallback = this.getCachedUsersSnapshot(companyId);
          if (fallback) {
            markCacheFallbackUsed('users');
            return fallback;
          }
          return [];
        }

        const snapshot = res.snap;
        if (!res.fromCache) {
          this.trackQuota(companyId, Math.max(1, snapshot.size), 0);
        }

        // Deduplicate by email in case of multiple auth documents (e.g., admin pre-creation vs Google sign-in)
        const usersMap = new Map<string, any>();
        snapshot.docs.forEach((docSnap: any) => {
          const uData = docSnap.data() as any;
          let role = uData.role || 'Admin';
          if (String(role).trim().toLowerCase() === 'founder' && uData.email?.toLowerCase() !== 'sapientman46@gmail.com') {
            role = 'Admin';
          }
          const emailKey = (uData.email || '').toLowerCase().trim();
          const userObj = { uid: docSnap.id, id: docSnap.id, ...uData, role };

          if (!emailKey) {
            usersMap.set(docSnap.id, userObj);
          } else {
            if (!usersMap.has(emailKey)) {
              usersMap.set(emailKey, userObj);
            } else {
              const existing = usersMap.get(emailKey);
              usersMap.set(emailKey, {
                ...existing,
                ...userObj,
                // Merge quotaUsed so no ops are lost across duplicate records
                quotaUsed: Math.max(existing.quotaUsed || 0, userObj.quotaUsed || 0),
                displayName: existing.displayName || userObj.displayName,
                role: existing.role || userObj.role,
                quotaLimit: existing.quotaLimit !== undefined ? existing.quotaLimit : userObj.quotaLimit
              });
            }
          }
        });

        const data = Array.from(usersMap.values());
        this._usersCache[companyId] = { data, timestamp: now };
        try {
          localStorage.setItem(`col_cache_users_${companyId}`, JSON.stringify({ data, timestamp: now }));
        } catch {}
        return data;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'users');
        return this.getCachedUsersSnapshot(companyId) || [];
      } finally {
        delete (this as any)._pendingRequests[pendingKey];
      }
    })();

    (this as any)._pendingRequests[pendingKey] = fetchPromise;
    return fetchPromise;
  },

  async getSiteContent(pageId: string, forceRefresh = false): Promise<any> {
    const now = Date.now();
    const TTL = 300000; // 5 minutes cache
    if (!forceRefresh && this._siteContentCache && this._siteContentCache[pageId] && (now - this._siteContentCache[pageId].timestamp < TTL)) {
      return this._siteContentCache[pageId].data;
    }
    try {
      const snap = await getDoc(doc(db, 'site_content', pageId));
      const content = snap.exists() ? snap.data().content : null;
      if (!this._siteContentCache) this._siteContentCache = {};
      this._siteContentCache[pageId] = { data: content, timestamp: now };
      return content;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `site_content/${pageId}`);
      return null;
    }
  },

  async updateSiteContent(pageId: string, content: any) {
    try {
      await setDoc(doc(db, 'site_content', pageId), {
        pageId,
        content,
        updatedAt: serverTimestamp()
      }, { merge: true });
      if (!this._siteContentCache) this._siteContentCache = {};
      this._siteContentCache[pageId] = { data: content, timestamp: Date.now() };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `site_content/${pageId}`);
    }
  },

  async getSubscriptionPlans(forceRefresh = false): Promise<SubscriptionPlan[]> {
    const now = Date.now();
    if (!forceRefresh && this._subscriptionPlansCache && (now - this._subscriptionPlansCache.timestamp < 300000)) {
      return this._subscriptionPlansCache.data;
    }
    try {
      const q = query(collection(db, 'subscription_plans'), orderBy('createdAt', 'desc'));
      const snapshot = await getDocs(q);
      const plans = snapshot.docs.map(doc => ({ ...(doc.data() as any), id: doc.id } as SubscriptionPlan));
      this._subscriptionPlansCache = { data: plans, timestamp: now };
      return plans;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'subscription_plans');
      return [];
    }
  },

  // Menu Configuration
  _menuConfigCache: null as MenuConfig | null,
  _menuConfigTimestamp: 0,
  _readPinnedMenuConfig(): { config: MenuConfig | null; timestamp: number } {
    if (this._menuConfigCache && Array.isArray(this._menuConfigCache.groups)) {
      return { config: this._menuConfigCache, timestamp: this._menuConfigTimestamp || 0 };
    }
    const parseValidMenu = (raw: any): MenuConfig | null => {
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.groups)) return null;
      return deduplicateMenuConfig(raw as MenuConfig);
    };
    try {
      const persisted = localStorage.getItem('swr_system_menu');
      const persistedTs = Number(localStorage.getItem('swr_system_menu_ts') || '0');
      if (persisted) {
        const parsed = parseValidMenu(JSON.parse(persisted));
        if (parsed && parsed.groups.length > 0) {
          this._menuConfigCache = parsed;
          this._menuConfigTimestamp = persistedTs || 0;
          return { config: parsed, timestamp: persistedTs || 0 };
        }
      }
    } catch (e) {}

    // Fallback precedence: tallyflow_pinned_defaults_system -> tallyflow_founder_master_defaults_v1
    const fallbackKeys = ['tallyflow_pinned_defaults_system', 'tallyflow_founder_master_defaults_v1'];
    for (const key of fallbackKeys) {
      try {
        const rawAnchor = localStorage.getItem(key);
        if (!rawAnchor) continue;
        const parsedAnchor = JSON.parse(rawAnchor);
        const menuCandidate = parseValidMenu(parsedAnchor?.menuConfig);
        if (menuCandidate && menuCandidate.groups.length > 0) {
          const ts = Number(parsedAnchor?.menuConfigUpdatedAt || 0);
          this._menuConfigCache = menuCandidate;
          this._menuConfigTimestamp = ts;
          try {
            localStorage.setItem('swr_system_menu', JSON.stringify(menuCandidate));
            if (ts > 0) localStorage.setItem('swr_system_menu_ts', String(ts));
          } catch {}
          return { config: menuCandidate, timestamp: ts };
        }
      } catch (e) {}
    }

    return { config: this._menuConfigCache, timestamp: this._menuConfigTimestamp || 0 };
  },
  _persistPinnedMenuConfig(cleaned: MenuConfig, ts = Date.now(), writeAnchors = true, onlyMissingAnchors = false): void {
    this._menuConfigCache = cleaned;
    this._menuConfigTimestamp = ts;
    try {
      localStorage.setItem('swr_system_menu', JSON.stringify(cleaned));
      localStorage.setItem('swr_system_menu_ts', String(ts));
    } catch (e) {}
    if (writeAnchors) {
      const anchorKeys = ['tallyflow_pinned_defaults_system', 'tallyflow_founder_master_defaults_v1'];
      for (const key of anchorKeys) {
        try {
          const raw = localStorage.getItem(key);
          const prev = raw ? JSON.parse(raw) : {};
          const safePrev = prev && typeof prev === 'object' ? prev : {};
          if (onlyMissingAnchors && safePrev.menuConfig && Array.isArray(safePrev.menuConfig.groups) && safePrev.menuConfig.groups.length > 0) {
            continue;
          }
          localStorage.setItem(key, JSON.stringify({
            ...safePrev,
            menuConfig: cleaned,
            menuConfigUpdatedAt: ts,
          }));
        } catch (e) {}
      }
    }
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('erp_menu_config_updated', { detail: cleaned }));
      } catch (e) {}
    }
  },
  getCachedMenuConfig(): MenuConfig | null {
    return this._readPinnedMenuConfig().config;
  },
  async getMenuConfig(forceRefresh = false): Promise<MenuConfig | null> {
    const MENU_TTL = 1800000; // 30 minutes
    const now = Date.now();
    const { config: cachedMenu, timestamp: cachedTs } = this._readPinnedMenuConfig();

    if (!forceRefresh && cachedMenu && cachedTs > 0 && (now - cachedTs < MENU_TTL)) {
      return cachedMenu;
    }

    if (shouldUseCacheOnlyRead('system/menu') || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      if (cachedMenu) {
        markCacheFallbackUsed('system/menu');
      }
      return cachedMenu;
    }

    return cacheService.dedupeInFlight('system:menu', async () => {
      try {
        const menuDoc = await getDoc(doc(db, 'system', 'menu'));
        if (menuDoc.exists()) {
          const data = menuDoc.data() as MenuConfig;
          const cleaned = deduplicateMenuConfig(data);
          // Never let an empty remote snapshot wipe an existing pinned/master sidebar menu
          if (!cleaned || !Array.isArray(cleaned.groups) || cleaned.groups.length === 0) {
            return cachedMenu || null;
          }
          // Only backfill anchors if empty (preserve user/founder pinned customization on quota recovery)
          this._persistPinnedMenuConfig(cleaned, now, true, !forceRefresh);
          cacheService.set('system:menu', cleaned, { ttlMs: MENU_TTL });
          return cleaned;
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, 'system/menu');
      }
      return cachedMenu || this._menuConfigCache;
    });
  },

  async updateMenuConfig(config: MenuConfig): Promise<void> {
    const cleaned = deduplicateMenuConfig(config);
    const now = Date.now();
    // Always persist locally into SWR cache + scoped system pinned + non-expiring Founder master anchor first
    this._persistPinnedMenuConfig(cleaned, now, true, false);
    cacheService.set('system:menu', cleaned, { ttlMs: 1800000 });
    this._emitCacheUpdated('system_menu');

    if (shouldUseCacheOnlyRead('system/menu') || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      markCacheFallbackUsed('system/menu');
      return;
    }

    try {
      const cleanedConfig = cleanData(cleaned);
      await setDoc(doc(db, 'system', 'menu'), {
        ...cleanedConfig,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'system/menu');
    }
  },

  subscribeToMenuConfig(callback: (config: MenuConfig | null) => void) {
    const MENU_TTL = 1800000; // 30 minutes
    const now = Date.now();
    // 1. Immediately invoke with memory, swr_system_menu, pinned system, or founder master anchor
    const { config: cache, timestamp: cacheTs } = this._readPinnedMenuConfig();

    if (cache) {
      callback(cache);
    }

    // 2. Listen for in-app menu updates (zero extra Firestore reads/listeners)
    const onMenuUpdated = (e: Event) => {
      const detail = (e as CustomEvent<MenuConfig>).detail;
      if (detail && Array.isArray(detail.groups)) {
        callback(detail);
      } else {
        const latest = this._readPinnedMenuConfig().config;
        if (latest) callback(latest);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('erp_menu_config_updated', onMenuUpdated);
    }

    // 3. Only fetch from Firestore if cache is missing or expired and not in quota cooldown/offline
    const cacheFresh = Boolean(cache && cacheTs > 0 && (now - cacheTs < MENU_TTL));
    if (!cacheFresh && !shouldUseCacheOnlyRead('system/menu') && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      this.getMenuConfig(false).then((fresh) => {
        if (fresh) {
          callback(fresh);
        }
      });
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('erp_menu_config_updated', onMenuUpdated);
      }
    };
  },

  async createSubscriptionPlan(plan: Omit<SubscriptionPlan, 'id'>) {
    try {
      const ref = doc(collection(db, 'subscription_plans'));
      const data = {
        ...plan,
        id: ref.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      await setDoc(ref, data);
      this._subscriptionPlansCache = null;
      this._emitCacheUpdated('subscription_plans');
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'subscription_plans');
    }
  },

  async updateSubscriptionPlan(id: string, updates: Partial<SubscriptionPlan>) {
    try {
      await updateDoc(doc(db, 'subscription_plans', id), {
        ...updates,
        updatedAt: serverTimestamp()
      });
      this._subscriptionPlansCache = null;
      this._emitCacheUpdated('subscription_plans');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `subscription_plans/${id}`);
    }
  },

  async deleteSubscriptionPlan(id: string) {
    try {
      await deleteDoc(doc(db, 'subscription_plans', id));
      this._subscriptionPlansCache = null;
      this._emitCacheUpdated('subscription_plans');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `subscription_plans/${id}`);
    }
  },

  async getCompanySubscription(companyId: string): Promise<SubscriptionPlan | null> {
    if (!companyId) return null;
    const SUB_TTL = 900000; // 15 minutes
    const cacheKey = `company_subscription:${companyId}`;
    const cached = await cacheService.get<SubscriptionPlan>(cacheKey, { ttlMs: SUB_TTL });
    if (cached) {
      return cached;
    }

    return cacheService.dedupeInFlight(cacheKey, async () => {
      try {
        const companyDoc = await getDoc(doc(db, 'companies', companyId));
        if (!companyDoc.exists()) return null;
        const planId = companyDoc.data().subscriptionPlanId;
        if (!planId) return null;
        const planDoc = await getDoc(doc(db, 'subscription_plans', planId));
        if (!planDoc.exists()) return null;
        const plan = { ...(planDoc.data() as any), id: planDoc.id } as SubscriptionPlan;
        cacheService.set(cacheKey, plan, { ttlMs: SUB_TTL });
        return plan;
      } catch (error) {
        console.error('Error fetching company subscription:', error);
        return await cacheService.get<SubscriptionPlan>(cacheKey, { ttlMs: SUB_TTL, allowStale: true, trackTelemetry: false });
      }
    });
  },

  async getCollectionCount(colName: string, companyId: string): Promise<number> {
    if (!companyId) return 0;

    // Fast cache-hit bypass: check if we have the collection cached in-memory
    let cachedLength: number | null = null;
    if (colName === 'ledgers' && this._ledgersCache[companyId]) cachedLength = this._ledgersCache[companyId].data.length;
    else if (colName === 'items' && this._itemsCache[companyId]) cachedLength = this._itemsCache[companyId].data.length;
    else if (colName === 'godowns' && this._godownsCache[companyId]) cachedLength = this._godownsCache[companyId].data.length;
    else if (colName === 'employees' && this._employeesCache[companyId]) cachedLength = this._employeesCache[companyId].data.length;
    else if (colName === 'units' && this._unitsCache[companyId]) cachedLength = this._unitsCache[companyId].data.length;
    else if (colName === 'ledger_groups' && this._ledgerGroupsCache[companyId]) cachedLength = this._ledgerGroupsCache[companyId].data.length;
    else if (colName === 'voucher_types' && this._voucherTypesCache[companyId]) cachedLength = this._voucherTypesCache[companyId].data.length;
    else if (colName === 'stock_groups' && this._stockGroupsCache[companyId]) cachedLength = this._stockGroupsCache[companyId].data.length;
    else if (colName === 'stock_categories' && this._stockCategoriesCache[companyId]) cachedLength = this._stockCategoriesCache[companyId].data.length;
    
    if (cachedLength !== null) {
      return cachedLength;
    }

    const countKey = `${colName}_${companyId}`;
    const now = Date.now();
    const COUNT_TTL = 1800000; // 30 minutes cache TTL

    if (this._collectionCountCache[countKey] && (now - this._collectionCountCache[countKey].timestamp < COUNT_TTL)) {
      return this._collectionCountCache[countKey].count;
    }

    try {
      const persisted = localStorage.getItem(`cache_count_${countKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && typeof parsed.count === 'number' && (now - (parsed.timestamp || 0) < COUNT_TTL)) {
          this._collectionCountCache[countKey] = parsed;
          cacheService.recordLegacyCacheHit();
          return parsed.count;
        }
      }
    } catch (e) {}

    const l2Count = await cacheService.get<number>(`collection_count:${countKey}`, { ttlMs: COUNT_TTL });
    if (typeof l2Count === 'number') {
      this._collectionCountCache[countKey] = { count: l2Count, timestamp: now };
      return l2Count;
    }

    return cacheService.dedupeInFlight(`collection_count:${countKey}`, async () => {
      try {
        const q = query(collection(db, colName), where('companyId', '==', companyId));
        const snapshot = await getCountFromServer(q);
        const count = snapshot.data().count;

        const ts = Date.now();
        this._collectionCountCache[countKey] = { count, timestamp: ts };
        cacheService.set(`collection_count:${countKey}`, count, { ttlMs: COUNT_TTL });
        try {
          localStorage.setItem(`cache_count_${countKey}`, JSON.stringify({ count, timestamp: ts }));
        } catch (e) {}

        return count;
      } catch (error) {
        console.warn(`Error getting server count for ${colName}:`, error);
        // Fallback: If quota has been exceeded or database is offline, catch silently and return 0
        return 0;
      }
    });
  },

  async updateCompanySubscription(companyId: string, updates: any) {
    try {
      await updateDoc(doc(db, 'companies', companyId), {
        ...updates,
        updatedAt: serverTimestamp()
      });
      if (this._subscriptionHistoryCache) {
        delete this._subscriptionHistoryCache[companyId];
      }
      cacheService.remove(`company_subscription:${companyId}`);
      cacheService.remove(`company:${companyId}`);
      cacheService.remove('all_companies');
      this._allCompaniesCache = null;
      this._emitCacheUpdated('companies', companyId);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `companies/${companyId}`);
    }
  },

  // Subscription Orders
  async createSubscriptionOrder(order: any) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const existing = this._getDemoData('subscription_orders');
      const created = {
        ...order,
        id: `demo_sub_${Date.now()}`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      this._saveDemoData('subscription_orders', [created, ...existing]);
      this._subscriptionOrdersCache = {};
      this._subscriptionHistoryCache = {};
      this._emitCacheUpdated('subscription_orders', order?.companyId);
      return created;
    }
    try {
      const ref = doc(collection(db, 'subscription_orders'));
      const data = {
        ...order,
        id: ref.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      await setDoc(ref, data);
      this._subscriptionOrdersCache = {};
      this._subscriptionHistoryCache = {};
      try {
        if (order?.companyId) {
          localStorage.removeItem(`cache_sub_orders_${order.companyId}`);
        }
      } catch {}
      this._emitCacheUpdated('subscription_orders', order?.companyId);
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'subscription_orders');
    }
  },

  async getSubscriptionOrders(companyId?: string, forceRefresh = false): Promise<any[]> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoOrders = this._getDemoData('subscription_orders');
      const filtered = companyId ? demoOrders.filter((o: any) => o.companyId === companyId) : demoOrders;
      return filtered.sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    }
    const cacheKey = companyId || '__all__';
    const storageKey = `cache_sub_orders_${cacheKey}`;
    const now = Date.now();
    const TTL = 300000; // 5 minutes
    if (!forceRefresh && this._subscriptionOrdersCache && this._subscriptionOrdersCache[cacheKey] && (now - this._subscriptionOrdersCache[cacheKey].timestamp < TTL)) {
      return this._subscriptionOrdersCache[cacheKey].data;
    }

    let staleOrders: any[] | null = this._subscriptionOrdersCache?.[cacheKey]?.data || null;
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && Array.isArray(parsed.data)) {
          if (!staleOrders) staleOrders = parsed.data;
          if (!forceRefresh && (now - (parsed.timestamp || 0) < TTL)) {
            if (!this._subscriptionOrdersCache) this._subscriptionOrdersCache = {};
            this._subscriptionOrdersCache[cacheKey] = parsed;
            return parsed.data;
          }
        }
      }
    } catch {}

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isResourceExhaustedCooldownActive() || isOffline) {
      if (staleOrders) {
        markCacheFallbackUsed('subscription_orders');
        return staleOrders;
      }
      return [];
    }

    const toMillis = (val: any) => {
      if (!val) return 0;
      if (typeof val?.toMillis === 'function') return val.toMillis();
      const parsed = parseOptionalDate(val);
      return parsed ? parsed.getTime() : 0;
    };
    try {
      let orders: any[] = [];
      if (companyId) {
        try {
          const q = query(collection(db, 'subscription_orders'), where('companyId', '==', companyId), orderBy('createdAt', 'desc'), limit(50));
          const snapshot = await getDocs(q);
          orders = snapshot.docs.map(d => ({ ...(d.data() as any), id: d.id }));
        } catch (indexErr) {
          console.warn('Falling back to unindexed subscription_orders query:', indexErr);
          const fallbackQ = query(collection(db, 'subscription_orders'), where('companyId', '==', companyId), limit(50));
          const snapshot = await getDocs(fallbackQ);
          orders = snapshot.docs
            .map(d => ({ ...(d.data() as any), id: d.id }))
            .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        }
      } else {
        const q = query(collection(db, 'subscription_orders'), orderBy('createdAt', 'desc'), limit(100));
        const snapshot = await getDocs(q);
        orders = snapshot.docs.map(d => ({ ...(d.data() as any), id: d.id }));
      }
      if (!this._subscriptionOrdersCache) this._subscriptionOrdersCache = {};
      this._subscriptionOrdersCache[cacheKey] = { data: orders, timestamp: now };
      try {
        localStorage.setItem(storageKey, JSON.stringify({ data: orders, timestamp: now }));
      } catch {}
      return orders;
    } catch (error) {
      if (staleOrders) {
        markCacheFallbackUsed('subscription_orders');
        return staleOrders;
      }
      handleFirestoreError(error, OperationType.LIST, 'subscription_orders');
      return [];
    }
  },

  async updateSubscriptionOrder(id: string, updates: any) {
    try {
      await updateDoc(doc(db, 'subscription_orders', id), {
        ...updates,
        updatedAt: serverTimestamp()
      });
      this._subscriptionOrdersCache = {};
      this._subscriptionHistoryCache = {};
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.startsWith('cache_sub_orders_')) {
            localStorage.removeItem(k);
          }
        }
      } catch {}
      this._emitCacheUpdated('subscription_orders');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `subscription_orders/${id}`);
    }
  },

  async deleteSubscriptionOrder(id: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const remaining = this._getDemoData('subscription_orders').filter((o: any) => o.id !== id);
      this._saveDemoData('subscription_orders', remaining);
      this._subscriptionOrdersCache = {};
      this._subscriptionHistoryCache = {};
      this._emitCacheUpdated('subscription_orders');
      return;
    }
    try {
      await deleteDoc(doc(db, 'subscription_orders', id));
      this._subscriptionOrdersCache = {};
      this._subscriptionHistoryCache = {};
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.startsWith('cache_sub_orders_')) {
            localStorage.removeItem(k);
          }
        }
      } catch {}
      this._emitCacheUpdated('subscription_orders');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `subscription_orders/${id}`);
    }
  },

  // ===============================================================
  // Limit Upgrade Requests, Founder Negotiation & Immutable History
  // ===============================================================
  invalidateLimitUpgradeCaches(companyId?: string, includeCompany = false) {
    if (companyId) {
      cacheService.remove(`limit_upgrade_requests:${companyId}`);
      cacheService.remove(`limit_upgrade_history:${companyId}`);
      try {
        localStorage.removeItem(`cache_limit_reqs_${companyId}`);
        localStorage.removeItem(`cache_limit_hist_${companyId}`);
        localStorage.removeItem(`cache_sub_orders_${companyId}`);
      } catch {}
    }
    cacheService.remove('limit_upgrade_requests:all');
    cacheService.remove('limit_upgrade_history:all');
    try {
      localStorage.removeItem('cache_limit_reqs_all');
      localStorage.removeItem('cache_limit_hist_all');
    } catch {}
    if (includeCompany && companyId) {
      cacheService.remove(`company:${companyId}`);
      cacheService.remove(`company_subscription:${companyId}`);
      cacheService.remove('all_companies');
      this._allCompaniesCache = null;
      if (this._subscriptionHistoryCache) {
        delete this._subscriptionHistoryCache[companyId];
      }
      this._emitCacheUpdated('companies', companyId);
    }
    this._emitCacheUpdated('limit_upgrade_requests', companyId);
    this._emitCacheUpdated('limit_upgrade_history', companyId);
  },

  async getLimitUpgradeRequests(companyId?: string, forceRefresh = false): Promise<any[]> {
    const scopeKey = companyId || 'all';
    const isDemo = typeof localStorage !== 'undefined' && localStorage.getItem('erp_is_demo_mode') === 'true';
    const normalizeStatus = (val: any) => String(val || '').trim().toLowerCase();
    const sortLimitRequests = (rows: any[]) =>
      [...rows].sort((a: any, b: any) => {
        const aPending = normalizeStatus(a?.status) === 'pending' ? 0 : 1;
        const bPending = normalizeStatus(b?.status) === 'pending' ? 0 : 1;
        if (aPending !== bPending) return aPending - bPending;
        const ta = ensureDate(a?.updatedAt || a?.createdAt)?.getTime?.() || 0;
        const tb = ensureDate(b?.updatedAt || b?.createdAt)?.getTime?.() || 0;
        return tb - ta;
      });
    const mergeById = (lists: any[][]) => {
      const map = new Map<string, any>();
      lists.flat().forEach((row) => {
        if (row?.id && !map.has(row.id)) {
          map.set(row.id, { ...row, status: normalizeStatus(row.status) || row.status });
        }
      });
      return sortLimitRequests(Array.from(map.values()));
    };

    if (isDemo) {
      const demo = this._getDemoData('limit_upgrade_requests');
      const filtered = companyId ? demo.filter((r: any) => r.companyId === companyId) : demo;
      return sortLimitRequests(filtered);
    }

    const cacheKey = `limit_upgrade_requests:${scopeKey}`;
    return cacheService.getOrFetch(
      cacheKey,
      async () => {
        try {
          if (companyId) {
            try {
              const q = query(
                collection(db, 'limit_upgrade_requests'),
                where('companyId', '==', companyId),
                orderBy('createdAt', 'desc'),
                limit(50)
              );
              const res = await getDocsWithStatus(q);
              if (res.queryError) throw res.queryError;
              return mergeById([(res.snap?.docs || []).map((d: any) => ({ ...d.data(), id: d.id }))]);
            } catch (idxErr: any) {
              const code = String(idxErr?.code || '');
              const msg = String(idxErr?.message || '');
              if (code === 'permission-denied' || /Missing or insufficient permissions/i.test(msg)) {
                throw idxErr;
              }
              console.warn('Falling back to unindexed limit_upgrade_requests query:', idxErr);
              const fallbackQ = query(
                collection(db, 'limit_upgrade_requests'),
                where('companyId', '==', companyId),
                limit(50)
              );
              const res = await getDocsWithStatus(fallbackQ);
              if (res.queryError) throw res.queryError;
              return mergeById([(res.snap?.docs || []).map((d: any) => ({ ...d.data(), id: d.id }))]);
            }
          }
          const pendingQ = query(
            collection(db, 'limit_upgrade_requests'),
            where('status', '==', 'pending'),
            limit(50)
          );
          try {
            const q = query(collection(db, 'limit_upgrade_requests'), orderBy('createdAt', 'desc'), limit(100));
            const [recentRes, pendingRes] = await Promise.all([
              getDocsWithStatus(q),
              getDocsWithStatus(pendingQ),
            ]);
            if (recentRes.queryError) throw recentRes.queryError;
            const pendingDocs = pendingRes.queryError
              ? []
              : (pendingRes.snap?.docs || []).map((d: any) => ({ ...d.data(), id: d.id }));
            const recentDocs = (recentRes.snap?.docs || []).map((d: any) => ({ ...d.data(), id: d.id }));
            return mergeById([pendingDocs, recentDocs]);
          } catch (idxErr: any) {
            const code = String(idxErr?.code || '');
            const msg = String(idxErr?.message || '');
            if (code === 'permission-denied' || /Missing or insufficient permissions/i.test(msg)) {
              throw idxErr;
            }
            const fallbackQ = query(collection(db, 'limit_upgrade_requests'), limit(100));
            const [fallbackRes, pendingRes] = await Promise.all([
              getDocsWithStatus(fallbackQ),
              getDocsWithStatus(pendingQ),
            ]);
            if (fallbackRes.queryError) throw fallbackRes.queryError;
            const pendingDocs = pendingRes.queryError
              ? []
              : (pendingRes.snap?.docs || []).map((d: any) => ({ ...d.data(), id: d.id }));
            const fallbackDocs = (fallbackRes.snap?.docs || []).map((d: any) => ({ ...d.data(), id: d.id }));
            return mergeById([pendingDocs, fallbackDocs]);
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, 'limit_upgrade_requests');
          return [];
        }
      },
      { ttlMs: 15 * 1000, forceRefresh, persist: true }
    );
  },

  async getLimitUpgradeHistory(companyId?: string, forceRefresh = false): Promise<any[]> {
    const scopeKey = companyId || 'all';
    const isDemo = typeof localStorage !== 'undefined' && localStorage.getItem('erp_is_demo_mode') === 'true';
    if (isDemo) {
      const demo = this._getDemoData('limit_upgrade_history');
      const filtered = companyId ? demo.filter((h: any) => h.companyId === companyId) : demo;
      return filtered.sort((a: any, b: any) => {
        const ta = ensureDate(a.createdAt)?.getTime?.() || 0;
        const tb = ensureDate(b.createdAt)?.getTime?.() || 0;
        return tb - ta;
      });
    }

    const cacheKey = `limit_upgrade_history:${scopeKey}`;
    return cacheService.getOrFetch(
      cacheKey,
      async () => {
        try {
          if (companyId) {
            try {
              const q = query(
                collection(db, 'limit_upgrade_history'),
                where('companyId', '==', companyId),
                orderBy('createdAt', 'desc'),
                limit(100)
              );
              const res = await getDocsWithStatus(q);
              if (res.queryError) throw res.queryError;
              return (res.snap?.docs || []).map((d: any) => ({ ...d.data(), id: d.id }));
            } catch (idxErr: any) {
              const code = String(idxErr?.code || '');
              const msg = String(idxErr?.message || '');
              if (code === 'permission-denied' || /Missing or insufficient permissions/i.test(msg)) {
                throw idxErr;
              }
              console.warn('Falling back to unindexed limit_upgrade_history query:', idxErr);
              const fallbackQ = query(
                collection(db, 'limit_upgrade_history'),
                where('companyId', '==', companyId),
                limit(100)
              );
              const res = await getDocsWithStatus(fallbackQ);
              if (res.queryError) throw res.queryError;
              return (res.snap?.docs || [])
                .map((d: any) => ({ ...d.data(), id: d.id }))
                .sort((a: any, b: any) => (ensureDate(b.createdAt)?.getTime?.() || 0) - (ensureDate(a.createdAt)?.getTime?.() || 0));
            }
          }
          try {
            const q = query(collection(db, 'limit_upgrade_history'), orderBy('createdAt', 'desc'), limit(100));
            const res = await getDocsWithStatus(q);
            if (res.queryError) throw res.queryError;
            return (res.snap?.docs || []).map((d: any) => ({ ...d.data(), id: d.id }));
          } catch (idxErr: any) {
            const code = String(idxErr?.code || '');
            const msg = String(idxErr?.message || '');
            if (code === 'permission-denied' || /Missing or insufficient permissions/i.test(msg)) {
              throw idxErr;
            }
            const fallbackQ = query(collection(db, 'limit_upgrade_history'), limit(100));
            const res = await getDocsWithStatus(fallbackQ);
            if (res.queryError) throw res.queryError;
            return (res.snap?.docs || [])
              .map((d: any) => ({ ...d.data(), id: d.id }))
              .sort((a: any, b: any) => (ensureDate(b.createdAt)?.getTime?.() || 0) - (ensureDate(a.createdAt)?.getTime?.() || 0));
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, 'limit_upgrade_history');
          return [];
        }
      },
      { ttlMs: 15 * 1000, forceRefresh, persist: true }
    );
  },

  async createLimitUpgradeRequest(payload: {
    companyId: string;
    companyName: string;
    requestedBy: string;
    requestedByName?: string;
    requestedByEmail?: string;
    reason?: string;
    items: Array<{
      key: string;
      currentLimit: number;
      currentUsage?: number;
      requestedLimit: number;
    }>;
    invitedRequestId?: string;
  }) {
    if (!payload.companyId) throw new Error('Missing companyId');
    if (!Array.isArray(payload.items) || payload.items.length === 0 || payload.items.length > 8) {
      throw new Error('Select between 1 and 8 limit dimensions.');
    }

    const sanitizedItems = payload.items.map((item) => {
      const reqNum = Number(item.requestedLimit);
      if (!Number.isInteger(reqNum) || (reqNum !== -1 && (reqNum < 0 || reqNum > 100_000_000))) {
        throw new Error(`Invalid requested limit for ${item.key}. Use an integer >= 0 or -1 for Unlimited.`);
      }
      return {
        key: item.key,
        currentLimit: Number(item.currentLimit ?? -1),
        ...(item.currentUsage !== undefined ? { currentUsage: Number(item.currentUsage) } : {}),
        requestedLimit: reqNum,
      };
    });

    const isDemo = typeof localStorage !== 'undefined' && localStorage.getItem('erp_is_demo_mode') === 'true';
    if (isDemo) {
      const existing = this._getDemoData('limit_upgrade_requests');
      const activePending = existing.find(
        (r: any) => r.companyId === payload.companyId && r.status === 'pending'
      );
      if (activePending) {
        throw new Error('A pending limit upgrade request already exists for this company. Cancel it first to submit a new one.');
      }
      const nowIso = new Date().toISOString();
      if (payload.invitedRequestId) {
        const updated = existing.map((r: any) =>
          r.id === payload.invitedRequestId && r.status === 'invited'
            ? {
                ...r,
                status: 'pending',
                requestedBy: payload.requestedBy,
                requestedByName: payload.requestedByName || 'Demo Admin',
                requestedByEmail: payload.requestedByEmail || '',
                reason: (payload.reason || '').trim(),
                items: sanitizedItems,
                updatedAt: nowIso,
              }
            : r
        );
        this._saveDemoData('limit_upgrade_requests', updated);
        this.invalidateLimitUpgradeCaches(payload.companyId);
        return updated.find((r: any) => r.id === payload.invitedRequestId);
      }
      const created = {
        id: `demo_lur_${Date.now()}`,
        companyId: payload.companyId,
        companyName: payload.companyName,
        source: 'user_request',
        status: 'pending',
        requestedBy: payload.requestedBy,
        requestedByName: payload.requestedByName || 'Demo Admin',
        requestedByEmail: payload.requestedByEmail || '',
        reason: (payload.reason || '').trim(),
        items: sanitizedItems,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this._saveDemoData('limit_upgrade_requests', [created, ...existing]);
      this.invalidateLimitUpgradeCaches(payload.companyId);
      return created;
    }

    try {
      // Concurrency/spam guard: strictly max 1 active pending request per company
      const pendingRes = await getDocsWithStatus(
        query(
          collection(db, 'limit_upgrade_requests'),
          where('companyId', '==', payload.companyId),
          where('status', '==', 'pending'),
          limit(1)
        )
      );
      if (pendingRes.queryError) throw pendingRes.queryError;
      if (pendingRes.snap && !pendingRes.snap.empty) {
        throw new Error('A pending limit upgrade request already exists for this company. Cancel it first to submit a new one.');
      }

      if (payload.invitedRequestId) {
        const reqRef = doc(db, 'limit_upgrade_requests', payload.invitedRequestId);
        await updateDoc(reqRef, cleanData({
          status: 'pending',
          requestedBy: payload.requestedBy,
          requestedByName: payload.requestedByName || 'Company Admin',
          requestedByEmail: payload.requestedByEmail || '',
          reason: (payload.reason || '').trim().slice(0, 1500),
          items: sanitizedItems,
          updatedAt: serverTimestamp(),
        }));
        this.invalidateLimitUpgradeCaches(payload.companyId);
        return { id: payload.invitedRequestId, status: 'pending', items: sanitizedItems };
      }

      const ref = doc(collection(db, 'limit_upgrade_requests'));
      const data = cleanData({
        id: ref.id,
        companyId: payload.companyId,
        companyName: payload.companyName,
        source: 'user_request',
        status: 'pending',
        requestedBy: payload.requestedBy,
        requestedByName: payload.requestedByName || 'Company Admin',
        requestedByEmail: payload.requestedByEmail || '',
        reason: (payload.reason || '').trim().slice(0, 1500),
        items: sanitizedItems,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(ref, data);
      this.invalidateLimitUpgradeCaches(payload.companyId);
      return data;
    } catch (error) {
      if (error instanceof Error && /pending limit upgrade request/i.test(error.message)) {
        throw error;
      }
      handleFirestoreError(error, OperationType.WRITE, 'limit_upgrade_requests');
      throw error;
    }
  },

  async cancelLimitUpgradeRequest(requestId: string, companyId: string, cancelledBy: string): Promise<void> {
    const isDemo = typeof localStorage !== 'undefined' && localStorage.getItem('erp_is_demo_mode') === 'true';
    if (isDemo) {
      const nowIso = new Date().toISOString();
      const updated = this._getDemoData('limit_upgrade_requests').map((r: any) =>
        r.id === requestId && r.status === 'pending'
          ? { ...r, status: 'cancelled', cancelledBy, cancelledAt: nowIso, updatedAt: nowIso }
          : r
      );
      this._saveDemoData('limit_upgrade_requests', updated);
      this.invalidateLimitUpgradeCaches(companyId);
      return;
    }
    try {
      await updateDoc(doc(db, 'limit_upgrade_requests', requestId), {
        status: 'cancelled',
        cancelledBy,
        cancelledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      this.invalidateLimitUpgradeCaches(companyId);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `limit_upgrade_requests/${requestId}`);
      throw error;
    }
  },

  async enableCompanyLimitRequestForm(payload: {
    companyId: string;
    companyName?: string;
    message?: string;
    suggestedDimensions?: string[];
    expiresInDays?: number;
  }) {
    const isDemo = typeof localStorage !== 'undefined' && localStorage.getItem('erp_is_demo_mode') === 'true';
    if (isDemo) {
      const existing = this._getDemoData('limit_upgrade_requests');
      const dup = existing.find(
        (r: any) => r.companyId === payload.companyId && (r.status === 'pending' || r.status === 'invited')
      );
      if (dup) {
        throw new Error(`Company already has an active '${dup.status}' limit request.`);
      }
      const nowIso = new Date().toISOString();
      const dims = payload.suggestedDimensions?.length ? payload.suggestedDimensions : ['ledgers'];
      const invited = {
        id: `demo_lur_inv_${Date.now()}`,
        companyId: payload.companyId,
        companyName: payload.companyName || payload.companyId,
        source: 'founder_invited',
        status: 'invited',
        requestedBy: 'demo_founder',
        requestedByName: 'Founder Invitation',
        invitedMessage: payload.message || 'Please submit your required limits.',
        items: dims.map((key) => ({ key, currentLimit: -1, requestedLimit: -1 })),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this._saveDemoData('limit_upgrade_requests', [invited, ...existing]);
      const hist = this._getDemoData('limit_upgrade_history');
      this._saveDemoData('limit_upgrade_history', [
        {
          id: `demo_luh_${Date.now()}`,
          companyId: payload.companyId,
          companyName: invited.companyName,
          requestId: invited.id,
          action: 'invited',
          changes: [],
          reviewerUid: 'demo_founder',
          decisionNote: invited.invitedMessage,
          createdAt: nowIso,
        },
        ...hist,
      ]);
      this.invalidateLimitUpgradeCaches(payload.companyId, true);
      return { requestId: invited.id, companyId: payload.companyId };
    }

    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Authentication required. Please sign in as Founder.');

    const response = await fetch('/api/founder/limit-requests/invite', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error || `Failed to enable limit request form (HTTP ${response.status}).`);
    }

    this.invalidateLimitUpgradeCaches(payload.companyId, true);
    this._clearNotificationsCache();
    emitNotificationsChanged();
    return data;
  },

  async reviewLimitUpgradeRequest(payload: {
    requestId: string;
    companyId: string;
    decision: 'approve' | 'reject';
    decisionNote?: string;
    overrides?: Record<string, number>;
  }) {
    const isDemo = typeof localStorage !== 'undefined' && localStorage.getItem('erp_is_demo_mode') === 'true';
    if (isDemo) {
      const reqs = this._getDemoData('limit_upgrade_requests');
      const target = reqs.find((r: any) => r.id === payload.requestId);
      if (!target) throw new Error('Request not found');
      if (target.status !== 'pending') {
        throw new Error(`Request is already '${target.status}' and cannot be decided again.`);
      }
      const nowIso = new Date().toISOString();
      const changes = (target.items || []).map((it: any) => {
        const requestedValue = Number(it.requestedLimit);
        const oldValue = Number(it.currentLimit ?? -1);
        const newValue =
          payload.decision === 'reject'
            ? oldValue
            : payload.overrides && Object.prototype.hasOwnProperty.call(payload.overrides, it.key)
              ? Number(payload.overrides[it.key])
              : requestedValue;
        return { key: it.key, oldValue, requestedValue, newValue };
      });
      const hasOverride =
        payload.decision === 'approve' && changes.some((c: any) => c.newValue !== c.requestedValue);
      const nextStatus =
        payload.decision === 'reject' ? 'rejected' : hasOverride ? 'partially_approved' : 'approved';

      const updatedReqs = reqs.map((r: any) =>
        r.id === payload.requestId
          ? {
              ...r,
              status: nextStatus,
              founderNote: payload.decisionNote || '',
              reviewedBy: 'demo_founder',
              reviewedAt: nowIso,
              updatedAt: nowIso,
              items: (r.items || []).map((it: any) => {
                const c = changes.find((ch: any) => ch.key === it.key);
                return payload.decision === 'approve' && c ? { ...it, approvedLimit: c.newValue } : it;
              }),
            }
          : r
      );
      this._saveDemoData('limit_upgrade_requests', updatedReqs);

      if (payload.decision === 'approve') {
        const companies = this._getDemoData('companies');
        const updatedCompanies = companies.map((comp: any) => {
          if (comp.id !== payload.companyId) return comp;
          const nextCustom = { ...(comp.customLimits || {}) };
          let nextQuota = comp.quotaLimit;
          changes.forEach((c: any) => {
            if (c.key === 'quotaLimit') nextQuota = c.newValue;
            else nextCustom[c.key] = c.newValue;
          });
          return { ...comp, customLimits: nextCustom, quotaLimit: nextQuota };
        });
        this._saveDemoData('companies', updatedCompanies);
      }

      const histId = `demo_luh_${Date.now()}`;
      const hist = this._getDemoData('limit_upgrade_history');
      this._saveDemoData('limit_upgrade_history', [
        {
          id: histId,
          companyId: payload.companyId,
          companyName: target.companyName,
          requestId: payload.requestId,
          action: nextStatus,
          changes,
          reviewerUid: 'demo_founder',
          decisionNote: payload.decisionNote || '',
          createdAt: nowIso,
        },
        ...hist,
      ]);
      this.invalidateLimitUpgradeCaches(payload.companyId, true);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('erp:limit-decision', {
            detail: {
              companyId: payload.companyId,
              decision: {
                decisionId: histId,
                requestId: payload.requestId,
                status: nextStatus,
                title:
                  nextStatus === 'rejected'
                    ? 'Limit Upgrade Request Rejected'
                    : nextStatus === 'partially_approved'
                      ? 'Limits Updated (Negotiated)'
                      : 'Limit Upgrade Approved',
                message:
                  nextStatus === 'rejected'
                    ? `Your limit upgrade request for ${target.companyName} was rejected.`
                    : `${target.companyName} limits updated.`,
                decisionNote: payload.decisionNote || '',
                changes,
                decidedAt: nowIso,
              },
            },
          })
        );
      }
      return { status: nextStatus, changes };
    }

    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Authentication required. Please sign in as Founder.');

    const response = await fetch(`/api/founder/limit-requests/${encodeURIComponent(payload.requestId)}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        decision: payload.decision,
        decisionNote: payload.decisionNote || '',
        overrides: payload.overrides || {},
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error || `Failed to decide limit request (HTTP ${response.status}).`);
    }

    this.invalidateLimitUpgradeCaches(payload.companyId, true);
    this._clearNotificationsCache();
    emitNotificationsChanged();
    return data;
  },

  resolveUserAccountDates(userDoc: any, authUser?: any) {
    const accountCreatedDate =
      parseOptionalDate(userDoc?.accountCreatedAt) ||
      parseOptionalDate(userDoc?.createdAt) ||
      parseOptionalDate(userDoc?.created_at) ||
      parseOptionalDate(authUser?.metadata?.creationTime);

    const lastLoginDate =
      parseOptionalDate(userDoc?.lastLoginAt) ||
      parseOptionalDate(userDoc?.lastActiveAt) ||
      parseOptionalDate(authUser?.metadata?.lastSignInTime);

    const emailVerified =
      typeof userDoc?.emailVerified === 'boolean'
        ? userDoc.emailVerified
        : typeof authUser?.emailVerified === 'boolean'
          ? authUser.emailVerified
          : undefined;

    return {
      accountCreatedAt: accountCreatedDate ? accountCreatedDate.toISOString() : null,
      lastLoginAt: lastLoginDate ? lastLoginDate.toISOString() : null,
      emailVerified,
      status: userDoc?.status || 'active',
    };
  },

  resolveCompanyPeriodInfo(companyDoc: any, orders?: any[]) {
    const companyCreatedDate =
      parseOptionalDate(companyDoc?.companyCreatedAt) ||
      parseOptionalDate(companyDoc?.createdAt) ||
      parseOptionalDate(companyDoc?.created_at);

    let subStartDate =
      parseOptionalDate(companyDoc?.subscriptionStartDate) ||
      parseOptionalDate(companyDoc?.startDate) ||
      parseOptionalDate(companyDoc?.periodStart) ||
      parseOptionalDate(companyDoc?.periodFrom) ||
      parseOptionalDate(companyDoc?.activatedAt);

    if (!subStartDate) {
      const validStatuses = new Set(['approved', 'active']);
      const validActions = new Set(['purchased', 'renewed', 'upgraded', 'active']);
      const candidates: any[] = [];
      if (Array.isArray(orders)) candidates.push(...orders);
      if (Array.isArray(companyDoc?.subscriptionHistory)) {
        candidates.push(...companyDoc.subscriptionHistory);
      }

      let latestTs = -1;
      let latestStart: Date | null = null;
      for (const item of candidates) {
        if (!item) continue;
        const status = String(item.status || item.paymentStatus || '').toLowerCase();
        const action = String(item.actionType || '').toLowerCase();
        if (!validStatuses.has(status) && !validActions.has(action)) continue;

        const candidateStart =
          parseOptionalDate(item.periodFrom) ||
          parseOptionalDate(item.periodStart) ||
          parseOptionalDate(item.startDate) ||
          parseOptionalDate(item.activatedAt) ||
          parseOptionalDate(item.eventDate) ||
          parseOptionalDate(item.approvedAt) ||
          parseOptionalDate(item.createdAt);
        if (!candidateStart) continue;

        const sortDate =
          parseOptionalDate(item.approvedAt) ||
          parseOptionalDate(item.periodFrom) ||
          parseOptionalDate(item.periodStart) ||
          parseOptionalDate(item.startDate) ||
          parseOptionalDate(item.activatedAt) ||
          parseOptionalDate(item.eventDate) ||
          parseOptionalDate(item.updatedAt) ||
          parseOptionalDate(item.createdAt) ||
          candidateStart;
        const ts = sortDate.getTime();
        if (ts >= latestTs) {
          latestTs = ts;
          latestStart = candidateStart;
        }
      }
      if (latestStart) {
        subStartDate = latestStart;
      }
    }

    if (!subStartDate && companyDoc?.subscriptionStatus === 'trial') {
      subStartDate = companyCreatedDate;
    }

    const subEndDate =
      parseOptionalDate(companyDoc?.subscriptionEndDate) ||
      parseOptionalDate(companyDoc?.endDate) ||
      parseOptionalDate(companyDoc?.expiryDate) ||
      parseOptionalDate(companyDoc?.periodEnd) ||
      parseOptionalDate(companyDoc?.periodTo);

    const daysRemaining = calculateRemainingDays(subEndDate);

    return {
      companyCreatedAt: companyCreatedDate ? companyCreatedDate.toISOString() : null,
      subscriptionStartDate: subStartDate ? subStartDate.toISOString() : null,
      subscriptionEndDate: subEndDate ? subEndDate.toISOString() : null,
      daysRemaining,
    };
  },

  buildSubscriptionHistoryFromRecords(orders: any[], companyDoc?: any, activePlanName?: string): any[] {
    const toIso = (val: any): string | null => {
      const parsed = parseOptionalDate(val);
      return parsed ? parsed.toISOString() : null;
    };

    const sortedAsc = [...(Array.isArray(orders) ? orders : [])].sort((a, b) => {
      const da = parseOptionalDate(a?.createdAt)?.getTime() || 0;
      const dbTime = parseOptionalDate(b?.createdAt)?.getTime() || 0;
      return da - dbTime;
    });

    const entries: any[] = [];
    let prevApprovedPlanId: string | null = null;
    let approvedCount = 0;

    for (const order of sortedAsc) {
      if (!order) continue;
      const eventDate = toIso(order.approvedAt || order.activatedAt || order.updatedAt || order.createdAt);
      const startDate =
        toIso(order.periodFrom || order.periodStart || order.startDate || order.activatedAt) ||
        (order.status === 'approved' ? eventDate : null);
      let endDate = toIso(order.periodTo || order.periodEnd || order.endDate);
      if (!endDate && order.status === 'approved' && startDate) {
        const base = parseOptionalDate(startDate);
        if (base) {
          const calc = new Date(base.getTime());
          calc.setDate(calc.getDate() + (order.planType === 'yearly' ? 365 : 30));
          endDate = calc.toISOString();
        }
      }

      let actionType: string = order.status || 'pending';
      if (order.status === 'approved') {
        approvedCount += 1;
        if (approvedCount === 1) {
          actionType = 'purchased';
        } else if (prevApprovedPlanId && order.planId && prevApprovedPlanId !== order.planId) {
          actionType = 'upgraded';
        } else {
          actionType = 'renewed';
        }
        if (order.planId) prevApprovedPlanId = order.planId;
      }

      entries.push({
        id: String(order.id || `ord_${entries.length}`),
        eventDate,
        actionType,
        planName: order.planName || order.planId || '—',
        planType: order.planType || 'monthly',
        periodFrom: startDate,
        periodTo: endDate,
        amountPaid: order.amount !== undefined && order.amount !== null ? Number(order.amount) : null,
        currency: order.currency || undefined,
        paymentStatus: order.status || 'pending',
        invoiceOrRefNo: order.invoiceOrRefNo || (order.id ? `#${String(order.id).slice(-6).toUpperCase()}` : '—'),
        notes: order.founderNotes || order.notes || undefined,
        source: 'order',
      });
    }

    // Include any embedded history array stored directly on company doc (without duplicates)
    if (Array.isArray(companyDoc?.subscriptionHistory)) {
      const seenIds = new Set(entries.map((e) => e.id));
      companyDoc.subscriptionHistory.forEach((raw: any, index: number) => {
        const entryId = String(raw?.id || `embedded_${index}`);
        if (seenIds.has(entryId)) return;
        seenIds.add(entryId);
        entries.push({
          id: entryId,
          eventDate: toIso(raw?.eventDate || raw?.createdAt),
          actionType: raw?.actionType || raw?.status || 'active',
          planName: raw?.planName || activePlanName || '—',
          planType: raw?.planType || companyDoc?.planType || 'monthly',
          periodFrom: toIso(raw?.periodFrom || raw?.periodStart || raw?.startDate || raw?.activatedAt),
          periodTo: toIso(raw?.periodTo || raw?.periodEnd || raw?.endDate),
          amountPaid: raw?.amountPaid !== undefined ? Number(raw.amountPaid) : null,
          currency: raw?.currency || undefined,
          paymentStatus: raw?.paymentStatus || raw?.status || 'active',
          invoiceOrRefNo: raw?.invoiceOrRefNo || '—',
          notes: raw?.notes || undefined,
          source: 'company_record',
        });
      });
    }

    // If no approved orders exist yet, represent the actual initial company plan/trial record ONLY if real dates exist
    const hasApprovedOrder = entries.some((e) => e.paymentStatus === 'approved');
    if (!hasApprovedOrder && companyDoc) {
      const periodInfo = this.resolveCompanyPeriodInfo(companyDoc);
      if (periodInfo.companyCreatedAt || periodInfo.subscriptionStartDate || periodInfo.subscriptionEndDate) {
        const isTrial = companyDoc.subscriptionStatus === 'trial';
        entries.push({
          id: `company_initial_${companyDoc.id || 'current'}`,
          eventDate: periodInfo.subscriptionStartDate || periodInfo.companyCreatedAt,
          actionType: isTrial ? 'trial' : (companyDoc.subscriptionStatus === 'active' ? 'active' : 'trial'),
          planName: activePlanName || (companyDoc.planId ? String(companyDoc.planId) : (isTrial ? 'Free Trial' : 'Free Plan')),
          planType: companyDoc.planType || 'free',
          periodFrom: periodInfo.subscriptionStartDate || periodInfo.companyCreatedAt,
          periodTo: periodInfo.subscriptionEndDate,
          amountPaid: companyDoc.planType === 'free' || isTrial ? 0 : null,
          paymentStatus: companyDoc.subscriptionStatus || 'trial',
          invoiceOrRefNo: '—',
          notes: undefined,
          source: 'company_record',
        });
      }
    }

    return entries.sort((a, b) => {
      const ta = parseOptionalDate(a.eventDate)?.getTime() || 0;
      const tb = parseOptionalDate(b.eventDate)?.getTime() || 0;
      return tb - ta;
    });
  },

  async getSubscriptionHistory(
    companyId: string,
    forceRefresh = false,
    companyContext?: any,
    activePlanName?: string
  ): Promise<any[]> {
    if (!companyId) return [];
    const now = Date.now();
    const TTL = 300000; // 5 minutes
    if (
      !forceRefresh &&
      !companyContext &&
      this._subscriptionHistoryCache &&
      this._subscriptionHistoryCache[companyId] &&
      now - this._subscriptionHistoryCache[companyId].timestamp < TTL
    ) {
      return this._subscriptionHistoryCache[companyId].data;
    }

    // Build history strictly from allowed subscription_orders + already-loaded companyContext (zero extra reads or forbidden rules paths)
    const orders = await this.getSubscriptionOrders(companyId, forceRefresh);
    let resolvedCompany = companyContext;
    if (!resolvedCompany) {
      try {
        const raw = localStorage.getItem('cached_auth_company');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.id === companyId) resolvedCompany = parsed;
        }
      } catch {}
    }

    const history = this.buildSubscriptionHistoryFromRecords(orders, resolvedCompany, activePlanName);
    if (!this._subscriptionHistoryCache) this._subscriptionHistoryCache = {};
    this._subscriptionHistoryCache[companyId] = { data: history, timestamp: now };
    return history;
  },
  // Cache for search results to save quota
  _searchVouchersCache: { companyId: '', data: [] as any[], timestamp: 0 },
  _searchMissQueriesCache: new Map<string, number>(),
  _clearSearchMissQueriesForCompany(companyId: string) {
    if (!companyId || !this._searchMissQueriesCache) return;
    const prefix = `${companyId}::`;
    for (const key of Array.from((this._searchMissQueriesCache as Map<string, number>).keys())) {
      if (key.startsWith(prefix)) {
        this._searchMissQueriesCache.delete(key);
      }
    }
  },

  async searchCompanyData(companyId: string, searchTerm: string) {
    if (!searchTerm || !searchTerm.trim() || !companyId) return [];
    const trimmedSearch = searchTerm.trim();
    const lowerSearch = trimmedSearch.toLowerCase();
    const normalizedQuery = lowerSearch.replace(/[:#\-_,./]/g, ' ').replace(/\s+/g, ' ').trim();
    const queryTokens = normalizedQuery.split(' ').filter(t => t.length > 0);
    
    // Helper to detect specific match reasons for vouchers
    const detectVoucherMatches = (v: any, term: string) => {
      const lower = term.toLowerCase().trim();
      const matchedFields = new Set<string>();
      const matchBadges: { label: string; text: string; category: string }[] = [];

      const sNum = v.serial_no !== undefined && v.serial_no !== null && v.serial_no !== '' 
        ? String(v.serial_no).trim() 
        : (v.auto_serial_no !== undefined && v.auto_serial_no !== null ? String(v.auto_serial_no).trim() : '');

      // 1. Serial No match
      if (sNum) {
        const sLower = sNum.toLowerCase();
        const isExact = sLower === lower;
        const isContained = sLower.includes(lower);
        const isKeywordSerial = lower.includes('serial') || lower.includes('sl') || lower.includes('সিরিয়াল');
        if (isExact || isContained || (isKeywordSerial && lower.includes(sLower))) {
          matchedFields.add('serial_no');
          matchBadges.push({ label: 'Serial No', text: `#${sNum}`, category: 'serial_no' });
        }
      }

      // 2. Voucher / Ref / Memo / Chalan / Bill No match
      const vNoFields = [
        { key: 'v_no', label: 'Voucher No', val: v.v_no },
        { key: 'reference_no', label: 'Ref No', val: v.reference_no },
        { key: 'memo_no', label: 'Memo No', val: v.memo_no || v.memoNo },
        { key: 'invoice_no', label: 'Invoice No', val: v.invoice_no || v.invoiceNo },
        { key: 'chalan_no', label: 'Chalan No', val: v.chalan_no || v.chalanNo },
        { key: 'bill_no', label: 'Bill No', val: v.bill_no || v.billNo }
      ];
      for (const f of vNoFields) {
        if (f.val && String(f.val).toLowerCase().includes(lower)) {
          matchedFields.add('voucher_no');
          matchBadges.push({ label: f.label, text: String(f.val), category: 'voucher_no' });
          break;
        }
      }

      // 3. Amount match (total_amount, grand_total, tax_amount, discount_amount, entry amounts, inventory rates)
      const amounts = [
        { label: 'Amount', val: v.total_amount },
        { label: 'Grand Total', val: v.grand_total },
        { label: 'Tax', val: v.tax_amount },
        { label: 'Discount', val: v.discount_amount }
      ];
      const cleanLower = lower.replace(/,/g, '');
      let amountMatched = false;
      for (const a of amounts) {
        if (a.val !== undefined && a.val !== null && a.val !== '') {
          const aStr = String(a.val);
          const cleanA = aStr.replace(/,/g, '');
          if (aStr.includes(lower) || (cleanLower.length > 0 && cleanA.includes(cleanLower))) {
            matchedFields.add('amount');
            matchBadges.push({ label: a.label, text: `৳${a.val}`, category: 'amount' });
            amountMatched = true;
            break;
          }
        }
      }
      if (Array.isArray(v.entries)) {
        for (const e of v.entries) {
          const eAmt = e.amount !== undefined ? e.amount : (e.debit !== undefined ? e.debit : e.credit);
          if (eAmt !== undefined && eAmt !== null && eAmt !== '') {
            const eStr = String(eAmt);
            const cleanE = eStr.replace(/,/g, '');
            if (eStr.includes(lower) || (cleanLower.length > 0 && cleanE.includes(cleanLower))) {
              matchedFields.add('amount');
              const entryLedger = e.ledger_name ? ` (${e.ledger_name})` : '';
              matchBadges.push({ label: 'Entry Amount', text: `৳${eAmt}${entryLedger}`, category: 'amount' });
              amountMatched = true;
              break;
            }
          }
        }
      }
      const invList = v.inventory_entries || v.inventory;
      if (Array.isArray(invList)) {
        for (const i of invList) {
          const iAmt = i.amount !== undefined ? i.amount : i.rate;
          if (iAmt !== undefined && iAmt !== null && iAmt !== '') {
            const iStr = String(iAmt);
            const cleanI = iStr.replace(/,/g, '');
            if (iStr.includes(lower) || (cleanLower.length > 0 && cleanI.includes(cleanLower))) {
              matchedFields.add('amount');
              const iName = i.item_name ? ` (${i.item_name})` : '';
              matchBadges.push({ label: 'Item Rate/Amt', text: `৳${iAmt}${iName}`, category: 'amount' });
              amountMatched = true;
              break;
            }
          }
        }
      }

      // 4. Party / Ledger Name match
      const partyStr = String(v.party_name || v.party_ledger_name || v.ledger_name || '').toLowerCase();
      let partyMatched = false;
      if (partyStr && partyStr.includes(lower)) {
        matchedFields.add('party');
        matchBadges.push({ label: 'Party', text: v.party_name || v.party_ledger_name || v.ledger_name, category: 'party' });
        partyMatched = true;
      }
      if (!partyMatched && Array.isArray(v.entries)) {
        for (const e of v.entries) {
          if (e.ledger_name && String(e.ledger_name).toLowerCase().includes(lower)) {
            matchedFields.add('party');
            matchBadges.push({ label: 'Ledger', text: e.ledger_name, category: 'party' });
            partyMatched = true;
            break;
          }
        }
      }

      // 5. Narration & Particulars match
      const narr = String(v.narration || v.notes || v.remarks || '');
      const parts = String(v.particulars || '');
      if (narr && narr.toLowerCase().includes(lower)) {
        matchedFields.add('narration');
        const idx = narr.toLowerCase().indexOf(lower);
        const start = Math.max(0, idx - 15);
        const end = Math.min(narr.length, idx + lower.length + 25);
        const snippet = (start > 0 ? '...' : '') + narr.substring(start, end).trim() + (end < narr.length ? '...' : '');
        matchBadges.push({ label: 'Narration', text: snippet || narr, category: 'narration' });
      } else if (parts && parts.toLowerCase().includes(lower) && !partyMatched) {
        matchedFields.add('narration');
        matchBadges.push({ label: 'Particulars', text: v.particulars, category: 'narration' });
      }
      if (!matchedFields.has('narration') && Array.isArray(v.entries)) {
        for (const e of v.entries) {
          const eNarr = String(e.narration || e.description || e.remarks || '');
          if (eNarr && eNarr.toLowerCase().includes(lower)) {
            matchedFields.add('narration');
            matchBadges.push({ label: 'Line Narration', text: eNarr, category: 'narration' });
            break;
          }
        }
      }

      // 6. Stock Item match
      const itemNames = String(v.item_names || '');
      if (itemNames && itemNames.toLowerCase().includes(lower)) {
        matchedFields.add('item');
        matchBadges.push({ label: 'Item', text: itemNames, category: 'item' });
      } else if (Array.isArray(invList)) {
        for (const i of invList) {
          if (i && (String(i.item_name || '').toLowerCase().includes(lower) || String(i.item_id || '').toLowerCase().includes(lower) || String(i.part_no || '').toLowerCase().includes(lower))) {
            matchedFields.add('item');
            matchBadges.push({ label: 'Stock Item', text: i.item_name || i.item_id, category: 'item' });
            break;
          }
        }
      }

      // 7. Date match
      const dStr = String(v.v_date || v.date || '').toLowerCase();
      if (dStr && dStr.includes(lower)) {
        matchedFields.add('other');
        matchBadges.push({ label: 'Date', text: v.v_date || v.date, category: 'other' });
      }

      // 8. Bank details match
      if (v.bank_details) {
        const bName = String(v.bank_details.bank_name || '');
        const instNo = String(v.bank_details.instrument_no || '');
        if (bName.toLowerCase().includes(lower) || instNo.toLowerCase().includes(lower)) {
          matchedFields.add('other');
          matchBadges.push({ label: 'Bank/Chq', text: `${bName} ${instNo}`.trim(), category: 'other' });
        }
      }

      if (matchedFields.size === 0) {
        matchedFields.add('other');
        matchBadges.push({ label: 'Content', text: term, category: 'other' });
      }

      return {
        matchedFields: Array.from(matchedFields),
        matchBadges
      };
    };

    // Helper for Ledger match detection
    const detectLedgerMatches = (l: any, term: string) => {
      const lower = term.toLowerCase().trim();
      const matchedFields = new Set<string>();
      const matchBadges: { label: string; text: string; category: string }[] = [];
      if (String(l.name || '').toLowerCase().includes(lower)) {
        matchedFields.add('party');
        matchBadges.push({ label: 'Ledger Name', text: l.name, category: 'party' });
      }
      if (String(l.alias || '').toLowerCase().includes(lower)) {
        matchedFields.add('party');
        matchBadges.push({ label: 'Alias', text: l.alias, category: 'party' });
      }
      if (String((l as any).ledger_groups?.name || l.group_name || '').toLowerCase().includes(lower)) {
        matchedFields.add('other');
        matchBadges.push({ label: 'Group', text: (l as any).ledger_groups?.name || l.group_name, category: 'other' });
      }
      if (String(l.phone || (l as any).mobile || '').includes(lower)) {
        matchedFields.add('other');
        matchBadges.push({ label: 'Phone', text: l.phone || (l as any).mobile, category: 'other' });
      }
      if (String(l.address || '').toLowerCase().includes(lower)) {
        matchedFields.add('other');
        matchBadges.push({ label: 'Address', text: l.address, category: 'other' });
      }
      if (matchedFields.size === 0) {
        matchedFields.add('party');
        matchBadges.push({ label: 'Ledger', text: l.name, category: 'party' });
      }
      return { matchedFields: Array.from(matchedFields), matchBadges };
    };

    // Helper for Item match detection
    const detectItemMatches = (i: any, term: string) => {
      const lower = term.toLowerCase().trim();
      const matchedFields = new Set<string>();
      const matchBadges: { label: string; text: string; category: string }[] = [];
      if (String(i.name || '').toLowerCase().includes(lower)) {
        matchedFields.add('item');
        matchBadges.push({ label: 'Item Name', text: i.name, category: 'item' });
      }
      if (String(i.part_no || '').toLowerCase().includes(lower)) {
        matchedFields.add('item');
        matchBadges.push({ label: 'Part No', text: i.part_no, category: 'item' });
      }
      if (String(i.barcode || '').toLowerCase().includes(lower)) {
        matchedFields.add('item');
        matchBadges.push({ label: 'Barcode', text: i.barcode, category: 'item' });
      }
      if (String(i.current_stock ?? '').includes(lower)) {
        matchedFields.add('amount');
        matchBadges.push({ label: 'Stock Qty', text: `${i.current_stock} ${i.unit || ''}`, category: 'amount' });
      }
      if (String(i.purchase_price ?? '').includes(lower) || String(i.sales_price ?? '').includes(lower) || String(i.rate ?? '').includes(lower)) {
        matchedFields.add('amount');
        matchBadges.push({ label: 'Price', text: `৳${i.sales_price || i.rate || i.purchase_price}`, category: 'amount' });
      }
      if (matchedFields.size === 0) {
        matchedFields.add('item');
        matchBadges.push({ label: 'Item', text: i.name, category: 'item' });
      }
      return { matchedFields: Array.from(matchedFields), matchBadges };
    };

    // Helper for Employee match detection
    const detectEmployeeMatches = (e: any, term: string) => {
      const lower = term.toLowerCase().trim();
      const matchedFields = new Set<string>();
      const matchBadges: { label: string; text: string; category: string }[] = [];
      if (String(e.name || '').toLowerCase().includes(lower)) {
        matchedFields.add('party');
        matchBadges.push({ label: 'Employee', text: e.name, category: 'party' });
      }
      if (String(e.employee_id || e.id || '').toLowerCase().includes(lower)) {
        matchedFields.add('party');
        matchBadges.push({ label: 'Staff ID', text: e.employee_id || e.id, category: 'party' });
      }
      if (String(e.mobile || '').includes(lower)) {
        matchedFields.add('other');
        matchBadges.push({ label: 'Phone', text: e.mobile, category: 'other' });
      }
      if (matchedFields.size === 0) {
        matchedFields.add('party');
        matchBadges.push({ label: 'Staff', text: e.name, category: 'party' });
      }
      return { matchedFields: Array.from(matchedFields), matchBadges };
    };

    // 1. Search Ledgers
    const ledgerResults = await (async () => {
      try {
        const ledgers = await this.getLedgers(companyId);
        return ledgers
          .filter(l => {
            const name = String(l.name || '').toLowerCase();
            const alias = String(l.alias || '').toLowerCase();
            const group = String((l as any).ledger_groups?.name || l.group_name || '').toLowerCase();
            const phone = String(l.phone || (l as any).mobile || '').toLowerCase();
            const email = String(l.email || '').toLowerCase();
            const address = String(l.address || '').toLowerCase();
            const combined = `${name} ${alias} ${group} ${phone} ${email} ${address}`;
            if (combined.includes(lowerSearch)) return true;
            if (queryTokens.length > 1 && queryTokens.every(tok => combined.includes(tok))) return true;
            return false;
          })
          .map(l => {
            const matchInfo = detectLedgerMatches(l, trimmedSearch);
            return {
              id: l.id,
              title: l.name,
              subtitle: `Ledger • ${(l as any).ledger_groups?.name || l.group_name || 'Group'}`,
              type: 'ledger' as const,
              category: 'Masters',
              metadata: l,
              matchedFields: matchInfo.matchedFields,
              matchBadges: matchInfo.matchBadges
            };
          });
      } catch (e) {
        console.error('Search Ledgers error:', e);
        return [];
      }
    })();

    // 2. Search Items
    const itemResults = await (async () => {
      try {
        const items = await this.getItems(companyId);
        return items
          .filter(i => {
            const name = String(i.name || '').toLowerCase();
            const partNo = String(i.part_no || '').toLowerCase();
            const barcode = String(i.barcode || '').toLowerCase();
            const desc = String(i.description || '').toLowerCase();
            const category = String(i.category || '').toLowerCase();
            const unit = String(i.unit || '').toLowerCase();
            const combined = `${name} ${partNo} ${barcode} ${desc} ${category} ${unit}`;
            if (combined.includes(lowerSearch)) return true;
            if (queryTokens.length > 1 && queryTokens.every(tok => combined.includes(tok))) return true;
            return false;
          })
          .map(i => {
            const matchInfo = detectItemMatches(i, trimmedSearch);
            return {
              id: i.id,
              title: i.name,
              subtitle: `Stock Item • ${i.part_no || 'No Part No'} • Stock: ${i.current_stock ?? 0} ${i.unit || ''}`,
              type: 'item' as const,
              category: 'Masters',
              metadata: i,
              matchedFields: matchInfo.matchedFields,
              matchBadges: matchInfo.matchBadges
            };
          });
      } catch (e) {
        console.error('Search Items error:', e);
        return [];
      }
    })();

    // 3. Search Employees
    const employeeResults = await (async () => {
      try {
        const employees = await this.getEmployees(companyId);
        return employees
          .filter(e => {
            const name = String(e.name || '').toLowerCase();
            const empId = String(e.employee_id || e.id || '').toLowerCase();
            const mobile = String(e.mobile || '').toLowerCase();
            const desig = String(e.designation || '').toLowerCase();
            const dept = String(e.department || '').toLowerCase();
            const combined = `${name} ${empId} ${mobile} ${desig} ${dept}`;
            if (combined.includes(lowerSearch)) return true;
            if (queryTokens.length > 1 && queryTokens.every(tok => combined.includes(tok))) return true;
            return false;
          })
          .map(e => {
            const matchInfo = detectEmployeeMatches(e, trimmedSearch);
            return {
              id: e.id,
              title: e.name,
              subtitle: `Employee • ${e.employee_id || 'No ID'} • ${e.designation || 'Staff'}`,
              type: 'employee' as const,
              category: 'Masters',
              metadata: e,
              matchedFields: matchInfo.matchedFields,
              matchBadges: matchInfo.matchBadges
            };
          });
      } catch (e) {
        console.error('Search Employees error:', e);
        return [];
      }
    })();

    // 4. Search Vouchers (Comprehensive match across ANY content, with caching)
    const voucherResults = await (async () => {
      try {
        const now = Date.now();
        const SEARCH_CACHE_TTL = 30 * 60 * 1000;
        const voucherMap = new Map<string, any>();

        const hasFreshMemVoucherSearch =
          this._searchVouchersCache.companyId === companyId &&
          (this._searchVouchersCache.timestamp || 0) > 0 &&
          (now - this._searchVouchersCache.timestamp < SEARCH_CACHE_TTL);

        // 1. Gather all in-memory cached vouchers
        if (this._searchVouchersCache.companyId === companyId && 
            Array.isArray(this._searchVouchersCache.data)) {
          this._searchVouchersCache.data.forEach((v: any) => v && v.id && voucherMap.set(v.id, v));
        }

        // 2. Gather from recent vouchers cache
        for (const key of Object.keys(this._recentVouchersCache)) {
          if (key.startsWith(companyId)) {
            const cachedArr = this._recentVouchersCache[key]?.data;
            if (Array.isArray(cachedArr)) {
              cachedArr.forEach((v: any) => v && v.id && voucherMap.set(v.id, v));
            }
          }
        }

        // 3. Gather from localStorage
        let hasFreshStoredVoucherSearch = false;
        try {
          const persisted = localStorage.getItem(`cache_search_vouchers_${companyId}`);
          if (persisted) {
            const parsed = JSON.parse(persisted);
            if (parsed && Array.isArray(parsed.data)) {
              parsed.data.forEach((v: any) => v && v.id && voucherMap.set(v.id, v));
              if ((parsed.timestamp || 0) > 0 && (now - parsed.timestamp < SEARCH_CACHE_TTL)) {
                hasFreshStoredVoucherSearch = true;
              }
            }
          }
        } catch (e) {}

        try {
          const colStored = localStorage.getItem(`col_cache_vouchers_${companyId}`);
          if (colStored) {
            const parsedCol = JSON.parse(colStored);
            if (parsedCol && Array.isArray(parsedCol.data)) {
              parsedCol.data.forEach((v: any) => v && v.id && voucherMap.set(v.id, v));
            }
          }
        } catch (e) {}

        // Demo data support
        const isDemoModeActive = (typeof this._isDemo === 'function' && this._isDemo(companyId)) || (typeof this.isDemoMode === 'function' && this.isDemoMode()) || companyId === 'demo';
        if (isDemoModeActive && typeof this._getDemoData === 'function') {
          const demoV = this._getDemoData('vouchers');
          if (Array.isArray(demoV)) {
            demoV.forEach((v: any) => v && v.id && voucherMap.set(v.id, v));
          }
        }

        // 4. If voucherMap is empty and search cache isn't already warm (even with 0 vouchers), fetch initial 100 recent vouchers from Firestore
        let fetchedAllWithinCap = false;
        if (voucherMap.size === 0 && !hasFreshMemVoucherSearch && !hasFreshStoredVoucherSearch && !isDemoModeActive) {
          try {
            let vSnap;
            try {
              vSnap = await getDocs(query(
                collection(db, 'vouchers'),
                where('companyId', '==', companyId),
                orderBy('v_date', 'desc'),
                limit(100)
              ));
            } catch (orderErr) {
              vSnap = await getDocs(query(
                collection(db, 'vouchers'),
                where('companyId', '==', companyId),
                limit(100)
              ));
            }
            this.trackQuota(companyId, vSnap.size || 1, 0);
            if (vSnap.size < 100) {
              fetchedAllWithinCap = true;
            }
            vSnap.docs.forEach(doc => {
              voucherMap.set(doc.id, { ...doc.data(), id: doc.id });
            });
          } catch (idxError) {
            console.warn('Search vouchers query failed:', idxError);
          }
        }

        let vouchersList = Array.from(voucherMap.values());

        // Helper to check if a voucher matches the search keyword against ANY content
        const matchesVoucher = (v: any): boolean => {
          if (!v) return false;
          const sNum = v.serial_no !== undefined && v.serial_no !== null && v.serial_no !== '' 
            ? String(v.serial_no).trim() 
            : (v.auto_serial_no !== undefined && v.auto_serial_no !== null ? String(v.auto_serial_no).trim() : '');

          const parts: string[] = [
            String(v.id || ''),
            String(v.v_type || ''),
            String(v.v_no || ''),
            String(v.reference_no || ''),
            String(v.ref_no || ''),
            String(v.memo_no || v.memoNo || ''),
            String(v.invoice_no || v.invoiceNo || ''),
            String(v.chalan_no || v.chalanNo || ''),
            String(v.bill_no || v.billNo || ''),
            String(v.narration || ''),
            String(v.particulars || ''),
            String(v.party_name || ''),
            String(v.party_ledger_name || ''),
            String(v.ledger_name || ''),
            String(v.party_address || ''),
            String(v.item_names || ''),
            String(v.total_amount !== undefined ? v.total_amount : ''),
            String(v.grand_total !== undefined ? v.grand_total : ''),
            String(v.tax_amount !== undefined ? v.tax_amount : ''),
            String(v.discount_amount !== undefined ? v.discount_amount : ''),
            String(v.v_date || v.date || ''),
            String(v.createdBy || ''),
            String(v.salesperson_id || '')
          ];

          // Serial number labels and variations (e.g. "Serial no 1", "SL 1", "Serial 1", "Serial no", "sl no")
          if (sNum) {
            parts.push(
              sNum,
              `serial ${sNum}`,
              `serial no ${sNum}`,
              `serial no. ${sNum}`,
              `serial no: ${sNum}`,
              `serial: ${sNum}`,
              `serial #${sNum}`,
              `sl ${sNum}`,
              `sl no ${sNum}`,
              `sl no. ${sNum}`,
              `sl: ${sNum}`,
              `sl #${sNum}`,
              `s/n ${sNum}`,
              `sn ${sNum}`,
              `no ${sNum}`,
              `#${sNum}`,
              `serial`,
              `serial no`,
              `serial no.`,
              `serial number`,
              `sl no`,
              `সিরিয়াল ${sNum}`,
              `সিরিয়াল নং ${sNum}`,
              `সিরিয়াল`,
              `${v.v_type} ${sNum}`,
              `${v.v_type}-${sNum}`,
              `${v.v_type} #${sNum}`,
              `${v.v_type} serial ${sNum}`,
              `${v.v_type} serial no ${sNum}`
            );
          }

          if (v.v_no) {
            parts.push(
              `voucher ${v.v_no}`,
              `voucher no ${v.v_no}`,
              `vno ${v.v_no}`,
              `ref ${v.v_no}`
            );
          }

          if (v.bank_details) {
            parts.push(
              String(v.bank_details.bank_name || ''),
              String(v.bank_details.instrument_no || ''),
              String(v.bank_details.transaction_type || '')
            );
          }

          if (Array.isArray(v.entries)) {
            for (const e of v.entries) {
              if (e) {
                parts.push(
                  String(e.ledger_name || ''),
                  String(e.particulars || ''),
                  String(e.amount || ''),
                  String(e.debit || ''),
                  String(e.credit || '')
                );
              }
            }
          }

          const invList = v.inventory_entries || v.inventory;
          if (Array.isArray(invList)) {
            for (const i of invList) {
              if (i) {
                parts.push(
                  String(i.item_name || ''),
                  String(i.item_id || ''),
                  String(i.unit || ''),
                  String(i.batch_no || ''),
                  String(i.godown_name || ''),
                  String(i.qty || ''),
                  String(i.rate || ''),
                  String(i.amount || '')
                );
              }
            }
          }

          const combinedText = parts.join(' ').toLowerCase();

          // 1. Exact or substring match in combined content
          if (combinedText.includes(lowerSearch)) return true;

          // 2. Normalized punctuation match (e.g., "Serial no: 1" -> "serial no 1")
          const normalizedTarget = combinedText.replace(/[:#\-_,./]/g, ' ').replace(/\s+/g, ' ');
          if (normalizedTarget.includes(normalizedQuery)) return true;

          // 3. All tokens in the user query must match somewhere in the voucher content
          if (queryTokens.length > 1 && queryTokens.every(tok => combinedText.includes(tok) || normalizedTarget.includes(tok))) {
            return true;
          }

          return false;
        };

        let matchedVouchers = vouchersList.filter(matchesVoucher);

        // 5. Targeted Fallback Query for Serial Number or Voucher Number:
        // If no match was found in cache and query looks like a serial number or voucher number,
        // perform a single targeted indexed Firestore query (1-5 docs max), respecting negative miss cache
        const missCacheKey = `${companyId}::${lowerSearch}`;
        const cachedMissTs = this._searchMissQueriesCache.get(missCacheKey) || 0;
        const isMissCached = cachedMissTs > 0 && (now - cachedMissTs < SEARCH_CACHE_TTL);

        if (matchedVouchers.length === 0 && !isDemoModeActive && !fetchedAllWithinCap && !isMissCached) {
          const numMatch = lowerSearch.match(/\d+/);
          const targetNum = numMatch ? parseInt(numMatch[0], 10) : null;
          const extraDocs: any[] = [];

          if (targetNum !== null && !isNaN(targetNum)) {
            try {
              const snap = await getDocs(query(
                collection(db, 'vouchers'),
                where('companyId', '==', companyId),
                where('serial_no', '==', targetNum),
                limit(5)
              ));
              this.trackQuota(companyId, snap.size || 1, 0);
              extraDocs.push(...snap.docs.map(d => ({ ...d.data(), id: d.id })));
            } catch (e) {}
          }

          // Also check by v_no or reference_no directly if applicable
          if (trimmedSearch.length >= 2 && extraDocs.length === 0) {
            try {
              const snap = await getDocs(query(
                collection(db, 'vouchers'),
                where('companyId', '==', companyId),
                where('v_no', '==', trimmedSearch),
                limit(5)
              ));
              this.trackQuota(companyId, snap.size || 1, 0);
              extraDocs.push(...snap.docs.map(d => ({ ...d.data(), id: d.id })));
            } catch (e) {}
          }

          if (extraDocs.length > 0) {
            extraDocs.forEach(d => {
              voucherMap.set(d.id, d);
            });
            vouchersList = Array.from(voucherMap.values());
            matchedVouchers = extraDocs.filter(matchesVoucher);
          } else {
            if (this._searchMissQueriesCache.size >= 200) {
              const oldestKey = this._searchMissQueriesCache.keys().next().value;
              if (oldestKey) this._searchMissQueriesCache.delete(oldestKey);
            }
            this._searchMissQueriesCache.set(missCacheKey, now);
          }
        }

        // Keep search cache updated
        this._searchVouchersCache = {
          companyId,
          data: vouchersList,
          timestamp: now
        };
        try {
          localStorage.setItem(`cache_search_vouchers_${companyId}`, JSON.stringify({ data: vouchersList.slice(0, 100), timestamp: now }));
        } catch (e) {}

        return matchedVouchers.map(v => {
          const sNum = v.serial_no !== undefined && v.serial_no !== null && v.serial_no !== '' 
            ? String(v.serial_no) 
            : (v.auto_serial_no ? String(v.auto_serial_no) : '');
          const displayNo = v.v_no || v.reference_no || v.memo_no || v.memoNo || (sNum ? `SN-${sNum}` : v.id);
          const party = v.party_name || v.party_ledger_name || v.particulars || 'No Party';
          const serialLabel = sNum ? `Serial #${sNum}` : '';
          const matchInfo = detectVoucherMatches(v, trimmedSearch);

          return {
            id: v.id,
            title: `${v.v_type || 'Voucher'} • ${serialLabel ? serialLabel + ' • ' : ''}${displayNo}`,
            subtitle: `${v.v_date || 'N/A'} • Party: ${party} • Amount: ৳${v.total_amount ?? 0}${v.narration ? ` • ${String(v.narration).substring(0, 50)}` : ''}`,
            type: 'voucher' as const,
            category: 'Transactions',
            metadata: v,
            matchedFields: matchInfo.matchedFields,
            matchBadges: matchInfo.matchBadges
          };
        });
      } catch (e) {
        console.error('Search Vouchers error:', e);
        return [];
      }
    })();

    return [...ledgerResults, ...itemResults, ...employeeResults, ...voucherResults];
  },

  async updateFeaturesConfig(categories: FeatureCategory[]): Promise<void> {
    try {
      const cleanedData = cleanData({ categories });
      await setDoc(doc(db, 'system', 'features'), {
        ...cleanedData,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'system/features');
    }
  },

  // --- TAX & VAT ---
  getTaxRates: async function(companyId: string, forceRefresh = false): Promise<TaxRate[]> {
    return this.getCollection('tax_rates', companyId, 5000, forceRefresh);
  },

  createTaxRate: async function(data: Partial<TaxRate>): Promise<string> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('tax_rates');
      const newItem: TaxRate = {
        id: 'demo_tax_' + Date.now() + Math.random().toString(36).substring(2, 6),
        companyId: data.companyId || '',
        name: data.name || '',
        rate: Number(data.rate) || 0,
        type: data.type || 'VAT',
        description: data.description || '',
        isActive: data.isActive ?? true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      list.push(newItem);
      this._saveDemoData('tax_rates', list);
      return newItem.id;
    }
    try {
      const payload = cleanData({
        ...data,
        rate: Number(data.rate) || 0,
        isActive: data.isActive ?? true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      const docRef = await addDoc(collection(db, 'tax_rates'), payload);
      if (data.companyId) {
        this.trackQuota(data.companyId, 0, 1);
        this._updateCachedCollection('tax_rates', data.companyId, {
          ...cleanData(data),
          id: docRef.id,
          rate: Number(data.rate) || 0,
          isActive: data.isActive ?? true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }, 'add');
      }
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'tax_rates');
      return '';
    }
  },

  updateTaxRate: async function(id: string, data: Partial<TaxRate>, companyId?: string): Promise<void> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('tax_rates');
      const updated = list.map((item: any) =>
        item.id === id ? { ...item, ...data, id, updatedAt: new Date().toISOString() } : item
      );
      this._saveDemoData('tax_rates', updated);
      return;
    }
    try {
      await updateDoc(doc(db, 'tax_rates', id), cleanData({
        ...data,
        updatedAt: serverTimestamp()
      }));
      const resolvedCompanyId = companyId || data.companyId;
      if (resolvedCompanyId) {
        this.trackQuota(resolvedCompanyId, 0, 1);
        this._updateCachedCollection('tax_rates', resolvedCompanyId, {
          id,
          ...cleanData(data),
          updatedAt: new Date().toISOString(),
        }, 'update');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tax_rates/${id}`);
    }
  },

  deleteTaxRate: async function(id: string, companyId?: string): Promise<void> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('tax_rates').filter((item: any) => item.id !== id);
      this._saveDemoData('tax_rates', list);
      return;
    }
    try {
      await deleteDoc(doc(db, 'tax_rates', id));
      if (companyId) {
        this.trackQuota(companyId, 0, 1);
        this._updateCachedCollection('tax_rates', companyId, { id }, 'delete');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `tax_rates/${id}`);
    }
  },

  // --- CRM ---
  getLeads: async function(companyId: string, forceRefresh = false): Promise<Lead[]> {
    return this.getCollection('leads', companyId, 5000, forceRefresh);
  },

  createLead: async function(data: Partial<Lead>): Promise<string> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('leads');
      const nowIso = new Date().toISOString();
      const newLead: any = {
        ...data,
        id: 'demo_lead_' + Date.now() + Math.random().toString(36).substring(2, 6),
        status: data.status || 'New',
        estimatedValue: Number(data.estimatedValue) || 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      list.push(newLead);
      this._saveDemoData('leads', list);
      return newLead.id;
    }
    try {
      const docRef = await addDoc(collection(db, 'leads'), cleanData({
        ...data,
        estimatedValue: Number(data.estimatedValue) || 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }));
      if (data.companyId) {
        this.trackQuota(data.companyId, 0, 1);
        const nowIso = new Date().toISOString();
        this._updateCachedCollection('leads', data.companyId, {
          ...cleanData(data),
          id: docRef.id,
          estimatedValue: Number(data.estimatedValue) || 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        }, 'add');
      }
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'leads');
      return '';
    }
  },

  getInteractions: async function(companyId: string, forceRefresh = false): Promise<Interaction[]> {
    return this.getCollection('interactions', companyId, 5000, forceRefresh);
  },

  addInteraction: async function(data: Partial<Interaction>): Promise<string> {
    const nowIso = new Date().toISOString();
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const interactions = this._getDemoData('interactions');
      const newItem: any = {
        ...data,
        id: 'demo_int_' + Date.now() + Math.random().toString(36).substring(2, 6),
        date: data.date || nowIso,
        createdAt: nowIso,
      };
      interactions.push(newItem);
      this._saveDemoData('interactions', interactions);
      if (data.leadId) {
        const leads = this._getDemoData('leads').map((l: any) =>
          l.id === data.leadId ? { ...l, lastContactDate: nowIso, updatedAt: nowIso } : l
        );
        this._saveDemoData('leads', leads);
      }
      return newItem.id;
    }
    try {
      const docRef = await addDoc(collection(db, 'interactions'), cleanData({
        ...data,
        date: data.date || nowIso,
        createdAt: serverTimestamp()
      }));
      if (data.companyId) {
        this.trackQuota(data.companyId, 0, 1);
        this._updateCachedCollection('interactions', data.companyId, {
          ...cleanData(data),
          id: docRef.id,
          date: data.date || nowIso,
          createdAt: nowIso,
        }, 'add');
      }
      // Update lead last contact
      if (data.leadId) {
        await updateDoc(doc(db, 'leads', data.leadId), {
          lastContactDate: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        if (data.companyId) {
          this.trackQuota(data.companyId, 0, 1);
          this._updateCachedCollection('leads', data.companyId, {
            id: data.leadId,
            lastContactDate: nowIso,
            updatedAt: nowIso,
          }, 'update');
        }
      }
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'interactions');
      return '';
    }
  },

  deleteInteraction: async function(id: string, companyId?: string): Promise<void> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('interactions').filter((item: any) => item.id !== id);
      this._saveDemoData('interactions', list);
      return;
    }
    try {
      await deleteDoc(doc(db, 'interactions', id));
      if (companyId) {
        this.trackQuota(companyId, 0, 1);
        this._updateCachedCollection('interactions', companyId, { id }, 'delete');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `interactions/${id}`);
    }
  },

  // --- SUPPLY CHAIN ---
  getPurchaseOrders: async function(companyId: string, forceRefresh = false): Promise<PurchaseOrder[]> {
    return this.getCollection('purchase_orders', companyId, 5000, forceRefresh);
  },

  createPurchaseOrder: async function(data: Partial<PurchaseOrder>): Promise<string> {
    const nowIso = new Date().toISOString();
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('purchase_orders');
      const newPo: any = {
        ...data,
        id: 'demo_po_' + Date.now() + Math.random().toString(36).substring(2, 6),
        totalAmount: Number(data.totalAmount) || 0,
        status: data.status || 'Pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      list.push(newPo);
      this._saveDemoData('purchase_orders', list);
      return newPo.id;
    }
    try {
      const payload = cleanData({
        ...data,
        totalAmount: Number(data.totalAmount) || 0,
        status: data.status || 'Pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      const docRef = await addDoc(collection(db, 'purchase_orders'), payload);
      if (data.companyId) {
        this.trackQuota(data.companyId, 0, 1);
        this._updateCachedCollection('purchase_orders', data.companyId, {
          ...cleanData(data),
          id: docRef.id,
          totalAmount: Number(data.totalAmount) || 0,
          status: data.status || 'Pending',
          createdAt: nowIso,
          updatedAt: nowIso,
        }, 'add');
      }
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'purchase_orders');
      return '';
    }
  },

  updatePurchaseOrder: async function(id: string, data: Partial<PurchaseOrder>, companyId?: string): Promise<void> {
    const nowIso = new Date().toISOString();
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('purchase_orders').map((po: any) =>
        po.id === id ? { ...po, ...data, id, updatedAt: nowIso } : po
      );
      this._saveDemoData('purchase_orders', list);
      return;
    }
    try {
      await updateDoc(doc(db, 'purchase_orders', id), cleanData({
        ...data,
        updatedAt: serverTimestamp()
      }));
      const resolvedCompanyId = companyId || data.companyId;
      if (resolvedCompanyId) {
        this.trackQuota(resolvedCompanyId, 0, 1);
        this._updateCachedCollection('purchase_orders', resolvedCompanyId, {
          id,
          ...cleanData(data),
          updatedAt: nowIso,
        }, 'update');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `purchase_orders/${id}`);
    }
  },

  deletePurchaseOrder: async function(id: string, companyId?: string): Promise<void> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('purchase_orders').filter((po: any) => po.id !== id);
      this._saveDemoData('purchase_orders', list);
      return;
    }
    try {
      await deleteDoc(doc(db, 'purchase_orders', id));
      if (companyId) {
        this.trackQuota(companyId, 0, 1);
        this._updateCachedCollection('purchase_orders', companyId, { id }, 'delete');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `purchase_orders/${id}`);
    }
  },

  updateLead: async function(id: string, data: Partial<Lead>, companyId?: string): Promise<void> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const leads = this._getDemoData('leads').map((l: any) =>
        l.id === id ? { ...l, ...data, id, updatedAt: new Date().toISOString() } : l
      );
      this._saveDemoData('leads', leads);
      return;
    }
    try {
      await updateDoc(doc(db, 'leads', id), cleanData({
        ...data,
        updatedAt: serverTimestamp()
      }));
      const resolvedCompanyId = companyId || data.companyId;
      if (resolvedCompanyId) {
        this.trackQuota(resolvedCompanyId, 0, 1);
        this._updateCachedCollection('leads', resolvedCompanyId, {
          id,
          ...cleanData(data),
          updatedAt: new Date().toISOString(),
        }, 'update');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `leads/${id}`);
    }
  },

  deleteLead: async function(id: string, companyId?: string): Promise<void> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const leads = this._getDemoData('leads').filter((l: any) => l.id !== id);
      this._saveDemoData('leads', leads);
      return;
    }
    try {
      await deleteDoc(doc(db, 'leads', id));
      if (companyId) {
        this.trackQuota(companyId, 0, 1);
        this._updateCachedCollection('leads', companyId, { id }, 'delete');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `leads/${id}`);
    }
  },

  // --- INVENTORY ---
  getGodownStock: async function(companyId: string, forceRefresh = false): Promise<any[]> {
    return this.getCollection('godown_stock', companyId, 5000, forceRefresh);
  },

  getAllBatches: async function(companyId: string, forceRefresh = false): Promise<Batch[]> {
    return this.getCollection('batches', companyId, 5000, forceRefresh);
  },

  createBatch: async function(data: Partial<Batch>): Promise<string> {
    const nowIso = new Date().toISOString();
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('batches');
      const newBatch: any = {
        ...data,
        id: 'demo_batch_' + Date.now() + Math.random().toString(36).substring(2, 6),
        current_qty: Number(data.current_qty) || 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      list.push(newBatch);
      this._saveDemoData('batches', list);
      return newBatch.id;
    }
    try {
      const payload = cleanData({
        ...data,
        current_qty: Number(data.current_qty) || 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      const docRef = await addDoc(collection(db, 'batches'), payload);
      if (data.companyId) {
        this.trackQuota(data.companyId, 0, 1);
        this._updateCachedCollection('batches', data.companyId, {
          ...cleanData(data),
          id: docRef.id,
          current_qty: Number(data.current_qty) || 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        }, 'add');
      }
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'batches');
      return '';
    }
  },

  updateBatch: async function(id: string, data: Partial<Batch>, companyId?: string): Promise<void> {
    const nowIso = new Date().toISOString();
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('batches').map((b: any) =>
        b.id === id ? { ...b, ...data, id, updatedAt: nowIso } : b
      );
      this._saveDemoData('batches', list);
      return;
    }
    try {
      await updateDoc(doc(db, 'batches', id), cleanData({
        ...data,
        updatedAt: serverTimestamp()
      }));
      const resolvedCompanyId = companyId || data.companyId;
      if (resolvedCompanyId) {
        this.trackQuota(resolvedCompanyId, 0, 1);
        this._updateCachedCollection('batches', resolvedCompanyId, {
          id,
          ...cleanData(data),
          updatedAt: nowIso,
        }, 'update');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `batches/${id}`);
    }
  },

  deleteBatch: async function(id: string, companyId?: string): Promise<void> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('batches').filter((b: any) => b.id !== id);
      this._saveDemoData('batches', list);
      return;
    }
    try {
      await deleteDoc(doc(db, 'batches', id));
      if (companyId) {
        this.trackQuota(companyId, 0, 1);
        this._updateCachedCollection('batches', companyId, { id }, 'delete');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `batches/${id}`);
    }
  },

  getAllSerialNumbers: async function(companyId: string, forceRefresh = false): Promise<SerialNumber[]> {
    return this.getCollection('serial_numbers', companyId, 5000, forceRefresh);
  },

  createSerialNumber: async function(data: Partial<SerialNumber>): Promise<string> {
    const nowIso = new Date().toISOString();
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('serial_numbers');
      const newSerial: any = {
        ...data,
        id: 'demo_serial_' + Date.now() + Math.random().toString(36).substring(2, 6),
        status: data.status || 'Available',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      list.push(newSerial);
      this._saveDemoData('serial_numbers', list);
      return newSerial.id;
    }
    try {
      const payload = cleanData({
        ...data,
        status: data.status || 'Available',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      const docRef = await addDoc(collection(db, 'serial_numbers'), payload);
      if (data.companyId) {
        this.trackQuota(data.companyId, 0, 1);
        this._updateCachedCollection('serial_numbers', data.companyId, {
          ...cleanData(data),
          id: docRef.id,
          status: data.status || 'Available',
          createdAt: nowIso,
          updatedAt: nowIso,
        }, 'add');
      }
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'serial_numbers');
      return '';
    }
  },

  updateSerialNumber: async function(id: string, data: Partial<SerialNumber>, companyId?: string): Promise<void> {
    const nowIso = new Date().toISOString();
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('serial_numbers').map((s: any) =>
        s.id === id ? { ...s, ...data, id, updatedAt: nowIso } : s
      );
      this._saveDemoData('serial_numbers', list);
      return;
    }
    try {
      await updateDoc(doc(db, 'serial_numbers', id), cleanData({
        ...data,
        updatedAt: serverTimestamp()
      }));
      const resolvedCompanyId = companyId || data.companyId;
      if (resolvedCompanyId) {
        this.trackQuota(resolvedCompanyId, 0, 1);
        this._updateCachedCollection('serial_numbers', resolvedCompanyId, {
          id,
          ...cleanData(data),
          updatedAt: nowIso,
        }, 'update');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `serial_numbers/${id}`);
    }
  },

  deleteSerialNumber: async function(id: string, companyId?: string): Promise<void> {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const list = this._getDemoData('serial_numbers').filter((s: any) => s.id !== id);
      this._saveDemoData('serial_numbers', list);
      return;
    }
    try {
      await deleteDoc(doc(db, 'serial_numbers', id));
      if (companyId) {
        this.trackQuota(companyId, 0, 1);
        this._updateCachedCollection('serial_numbers', companyId, { id }, 'delete');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `serial_numbers/${id}`);
    }
  },

  getBatches: async function(itemId: string, companyId: string): Promise<Batch[]> {
    const all = await this.getAllBatches(companyId);
    return all.filter((b) => String(b.item_id) === String(itemId));
  },

  getSerialNumbers: async function(itemId: string, companyId: string): Promise<SerialNumber[]> {
    const all = await this.getAllSerialNumbers(companyId);
    return all.filter((s) => String(s.item_id) === String(itemId) && s.status === 'Available');
  },

  // --- ZERO-READ CACHE HELPERS ---
  getCachedCollectionSnapshot: function(colName: string, companyId: string): any[] | null {
    if (!companyId) return null;
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._getDemoData(colName);
    }
    const now = Date.now();
    const collectionTTL = (this as any)._collectionTTL || 7200000;
    const emptyTTL = 300000;
    const allowStale =
      shouldUseCacheOnlyRead(colName) ||
      (typeof navigator !== 'undefined' && navigator.onLine === false);
    const isFresh = (data: any[], ts: number, ttlOverride?: number) => {
      if (allowStale) return true;
      if (!ts || ts <= 0) return false;
      const effectiveTtl = ttlOverride ?? (data.length === 0 ? emptyTTL : collectionTTL);
      return (now - ts) < effectiveTtl;
    };

    try {
      if (colName === 'orders') {
        const memOrders = this._ordersCache[companyId];
        if (memOrders && Array.isArray(memOrders.data) && isFresh(memOrders.data, Number(memOrders.timestamp || 0), 600000)) {
          return memOrders.data;
        }
        const rawOrders = localStorage.getItem(`cache_orders_${companyId}`);
        if (rawOrders) {
          const parsed = JSON.parse(rawOrders);
          if (parsed && Array.isArray(parsed.data) && isFresh(parsed.data, Number(parsed.timestamp || 0), 600000)) {
            this._ordersCache[companyId] = parsed;
            return parsed.data;
          }
        }
        return null;
      } else if (colName === 'machines') {
        const memMachines = this._machinesCache[companyId];
        if (memMachines && Array.isArray(memMachines.data) && isFresh(memMachines.data, Number(memMachines.timestamp || 0), 600000)) {
          return memMachines.data;
        }
        const rawMachines = localStorage.getItem(`cache_machines_${companyId}`);
        if (rawMachines) {
          const parsed = JSON.parse(rawMachines);
          if (parsed && Array.isArray(parsed.data) && isFresh(parsed.data, Number(parsed.timestamp || 0), 600000)) {
            this._machinesCache[companyId] = parsed;
            return parsed.data;
          }
        }
        return null;
      }

      const cache = (this as any)._getInMemoryCollectionCache(colName, companyId);
      if (cache && Array.isArray(cache.data) && isFresh(cache.data, Number(cache.timestamp || 0))) {
        return cache.data;
      }

      const raw = localStorage.getItem(`col_cache_${colName}_${companyId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.data) && isFresh(parsed.data, Number(parsed.timestamp || 0))) {
          (this as any)._setInMemoryCollectionCache(colName, companyId, {
            data: parsed.data,
            timestamp: Number(parsed.timestamp || 0),
          });
          return parsed.data;
        }
      }
    } catch {}
    return null;
  },

  getCachedVouchersByDateRange: function(companyId: string, startDate: string, endDate: string): any[] | null {
    if (!companyId) return null;
    const cacheKey = `${companyId}_${startDate}_${endDate}`;
    const mem = this._vouchersByDateRangeCache[cacheKey];
    if (mem && Array.isArray(mem.data)) {
      return mem.data;
    }
    try {
      const persisted = localStorage.getItem(`vouchers_range_${cacheKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && Array.isArray(parsed.data)) {
          return parsed.data;
        }
      }
      // Fall back to filtering any broader already-cached range or voucher array in localStorage without Firestore reads
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(`vouchers_range_${companyId}_`)) {
          const raw = localStorage.getItem(k);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.data) && parsed.data.length > 0) {
            const parts = k.replace(`vouchers_range_${companyId}_`, '').split('_');
            if (parts.length === 2) {
              const [cStart, cEnd] = parts;
              if (cStart <= startDate && cEnd >= endDate) {
                return parsed.data.filter((v: any) => {
                  const d = String(v.v_date || v.date || '');
                  return d >= startDate && d <= endDate;
                });
              }
            }
          }
        }
      }
    } catch {}
    return null;
  },

  getCachedItemsSnapshot: function(companyId?: string): any[] {
    if (typeof window === 'undefined') return [];
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demo = this._getDemoData('items');
      return Array.isArray(demo) ? demo : [];
    }
    const collected: any[] = [];
    const seenIds = new Set<string>();
    const addItem = (it: any) => {
      if (!it || typeof it !== 'object') return;
      if (companyId && it.companyId && String(it.companyId) !== String(companyId)) return;
      const id = String(it.id || '').trim();
      if (id) {
        if (seenIds.has(id)) return;
        seenIds.add(id);
      }
      collected.push(it);
    };

    if (companyId) {
      const direct = this.getCachedCollectionSnapshot('items', companyId);
      if (Array.isArray(direct)) direct.forEach(addItem);
    } else {
      Object.values(this._itemsCache || {}).forEach((entry: any) => {
        if (Array.isArray(entry?.data)) entry.data.forEach(addItem);
      });
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('col_cache_items_')) {
            const raw = localStorage.getItem(k);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed?.data)) parsed.data.forEach(addItem);
          }
        }
      } catch {}
    }

    Object.values(this._singleItemCache || {}).forEach((entry: any) => {
      if (entry?.data) addItem(entry.data);
    });

    return collected;
  },

  getCachedInventoryEntriesForVoucher: function(companyId: string | undefined, voucherId: string): any[] {
    const vid = String(voucherId || '').trim();
    if (!vid) return [];
    if (typeof window !== 'undefined' && localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoInv = this._getDemoData('inventory_entries');
      return Array.isArray(demoInv) ? demoInv.filter((e: any) => String(e?.voucher_id || '').trim() === vid) : [];
    }

    const matches: any[] = [];
    const seen = new Set<string>();
    const pushEntry = (e: any) => {
      if (!e || typeof e !== 'object') return;
      if (String(e.voucher_id || '').trim() !== vid) return;
      if (companyId && e.companyId && String(e.companyId) !== String(companyId)) return;
      const key = String(e.id || `${e.voucher_id}_${e.item_id || ''}_${e.godown_id || ''}_${e.qty ?? ''}_${e.rate ?? ''}_${e.amount ?? ''}`);
      if (seen.has(key)) return;
      seen.add(key);
      matches.push(e);
    };

    if (companyId) {
      const snap = this.getCachedCollectionSnapshot('inventory_entries', companyId);
      if (Array.isArray(snap)) snap.forEach(pushEntry);
    } else {
      Object.entries(this._genericCollectionsCache || {}).forEach(([k, v]: [string, any]) => {
        if (k.startsWith('inventory_entries_') && Array.isArray(v?.data)) {
          v.data.forEach(pushEntry);
        }
      });
    }

    Object.entries(this._itemInventoryEntriesCache || {}).forEach(([k, v]: [string, any]) => {
      if (companyId && !k.startsWith(`${companyId}_`)) return;
      if (Array.isArray(v?.data)) v.data.forEach(pushEntry);
    });

    try {
      const prefix = companyId ? `item_inv_entries_${companyId}_` : 'item_inv_entries_';
      const colPrefix = companyId ? `col_cache_inventory_entries_${companyId}` : 'col_cache_inventory_entries_';
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k.startsWith(prefix) || k.startsWith(colPrefix)) {
          const raw = localStorage.getItem(k);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed?.data)) parsed.data.forEach(pushEntry);
        }
      }
    } catch {}

    return matches;
  },

  getCachedVouchersMatchingId: function(companyId: string | undefined, voucherId: string): any[] {
    const vid = String(voucherId || '').trim();
    if (!vid) return [];
    const results: any[] = [];
    const addIfMatch = (v: any) => {
      if (!v || typeof v !== 'object') return;
      if (String(v.id || '').trim() !== vid) return;
      if (companyId && v.companyId && String(v.companyId) !== String(companyId)) return;
      results.push(v);
    };

    if (this._voucherHeaderCache?.[vid]?.data) addIfMatch(this._voucherHeaderCache[vid].data);
    if (this._voucherDetailCache?.[vid]?.data) addIfMatch(this._voucherDetailCache[vid].data);

    const cacheGroups = [
      this._vouchersByTypeCache,
      this._vouchersByDateRangeCache,
      this._vouchersByGroupCache,
      this._recentVouchersCache
    ];
    cacheGroups.forEach((group) => {
      Object.values(group || {}).forEach((entry: any) => {
        if (Array.isArray(entry?.data)) entry.data.forEach(addIfMatch);
      });
    });

    if (Array.isArray(this._searchVouchersCache?.data)) {
      this._searchVouchersCache.data.forEach(addIfMatch);
    }

    if (companyId) {
      const colSnap = this.getCachedCollectionSnapshot('vouchers', companyId);
      if (Array.isArray(colSnap)) colSnap.forEach(addIfMatch);
    }

    try {
      const rangePrefix = companyId ? `vouchers_range_${companyId}_` : 'vouchers_range_';
      const searchPrefix = companyId ? `cache_search_vouchers_${companyId}` : 'cache_search_vouchers_';
      const colPrefix = companyId ? `col_cache_vouchers_${companyId}` : 'col_cache_vouchers_';
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k.startsWith(rangePrefix) || k.startsWith(searchPrefix) || k.startsWith(colPrefix)) {
          const raw = localStorage.getItem(k);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed?.data)) parsed.data.forEach(addIfMatch);
        }
      }
    } catch {}

    return results;
  },

  matchMasterItem: function(raw: any, itemsList: any[], extraCandidateNames: string[] = []): any | null {
    const safeItems = Array.isArray(itemsList) ? itemsList : [];
    if (safeItems.length === 0) return null;

    const candidateIds = [
      raw?.item_id,
      raw?.itemId,
      raw?.product_id,
      raw?.productId,
      raw?.stock_item_id,
      raw?.stockItemId,
      raw?.item?.id
    ]
      .map((v) => String(v ?? '').trim())
      .filter(Boolean);

    const candidateCodes = [
      raw?.sku,
      raw?.part_no,
      raw?.partNo,
      raw?.code,
      raw?.item_code,
      raw?.itemCode,
      raw?.barcode,
      raw?.item?.sku,
      raw?.item?.part_no,
      raw?.item?.code,
      raw?.item?.barcode
    ]
      .map((v) => String(v ?? '').trim().toLowerCase())
      .filter(Boolean);

    const candidateNames = [
      raw?.item_name,
      raw?.itemName,
      raw?.product_name,
      raw?.productName,
      raw?.particulars,
      raw?.title,
      raw?.label,
      raw?.name,
      raw?.itemTitle,
      raw?.item_title,
      raw?.description,
      raw?.item?.name,
      raw?.item?.title,
      ...(Array.isArray(extraCandidateNames) ? extraCandidateNames : [])
    ]
      .map((v) => String(v ?? '').trim())
      .filter((name) => name && name.toLowerCase() !== 'unknown item');

    // 1. Exact ID match (trimmed / case-insensitive fallback)
    for (const cid of candidateIds) {
      const exact = safeItems.find((it) => String(it?.id ?? '').trim() === cid);
      if (exact) return exact;
      const lowerCid = cid.toLowerCase();
      const ciMatch = safeItems.find((it) => String(it?.id ?? '').trim().toLowerCase() === lowerCid);
      if (ciMatch) return ciMatch;
    }

    // 2. SKU / Part No / Code / Barcode match (from either candidateCodes or candidateIds)
    const allCodes = Array.from(new Set([...candidateCodes, ...candidateIds.map((c) => c.toLowerCase())]));
    for (const code of allCodes) {
      const codeMatch = safeItems.find((it) => {
        const masterCodes = [it?.sku, it?.part_no, it?.partNo, it?.code, it?.item_code, it?.itemCode, it?.barcode]
          .map((v) => String(v ?? '').trim().toLowerCase())
          .filter(Boolean);
        return masterCodes.includes(code);
      });
      if (codeMatch) return codeMatch;
    }

    // 3. Name / Alias match (case-insensitive trimmed)
    for (const cname of candidateNames) {
      const lowerName = cname.toLowerCase();
      const nameMatch = safeItems.find((it) => {
        const rawAliases = Array.isArray(it?.aliases)
          ? it.aliases
          : (typeof it?.aliases === 'string' ? it.aliases.split(',') : []);
        const masterNames = [it?.name, it?.item_name, it?.title, it?.alias, ...rawAliases]
          .map((v) => String(v ?? '').trim().toLowerCase())
          .filter(Boolean);
        return masterNames.includes(lowerName);
      });
      if (nameMatch) return nameMatch;
    }

    return null;
  },

  resolveInventoryRowWithCache: function(
    row: any,
    voucherObj: any,
    extraItems: any[] = [],
    rowIdx = 0,
    totalRows = 1,
    explicitCompanyId?: string
  ): {
    matchedItem: any | null;
    resolvedItemId: string;
    resolvedItemName: string;
    hasRowData: boolean;
  } {
    const companyId = explicitCompanyId || voucherObj?.companyId || row?.companyId || undefined;
    const cachedItems = this.getCachedItemsSnapshot(companyId);
    const itemsMap = new Map<string, any>();
    [...(Array.isArray(extraItems) ? extraItems : []), ...cachedItems].forEach((it) => {
      if (it && typeof it === 'object') {
        const key = String(it.id || '').trim();
        if (key && !itemsMap.has(key)) itemsMap.set(key, it);
      }
    });
    const combinedItems = Array.from(itemsMap.values());

    const extractVoucherLevelNames = (vObj: any, tRows: number, idx: number): string[] => {
      if (!vObj || typeof vObj !== 'object') return [];
      const names: string[] = [];
      const rawItemNames = typeof vObj.item_names === 'string' ? vObj.item_names.trim() : '';
      if (rawItemNames) {
        if (tRows <= 1) {
          names.push(rawItemNames);
        } else {
          const parts = rawItemNames.split(',').map((s: string) => s.trim()).filter(Boolean);
          if (parts.length === tRows && parts[idx]) {
            names.push(parts[idx]);
          }
        }
      }
      [vObj.item_name, vObj.itemName, vObj.product_name, vObj.productName, vObj.title, vObj.label].forEach((cand) => {
        const s = String(cand ?? '').trim();
        if (s && s.toLowerCase() !== 'unknown item') names.push(s);
      });
      // Only use voucher-level particulars if it actually resolves to a master item (never confuse party name)
      const vPart = String(vObj.particulars ?? '').trim();
      if (vPart && combinedItems.some((it) => String(it?.name || it?.alias || '').trim().toLowerCase() === vPart.toLowerCase())) {
        names.push(vPart);
      }
      return names;
    };

    const extraNames = extractVoucherLevelNames(voucherObj, totalRows, rowIdx);
    let matchedItem = this.matchMasterItem(row, combinedItems, extraNames);

    // Consult zero-read cached inventory_entries & cached vouchers if not yet matched or name is missing
    let matchedCachedRow: any = null;
    const voucherId = String(voucherObj?.id || row?.voucher_id || '').trim();
    const rowNameRaw = String(
      row?.item_name || row?.itemName || row?.product_name || row?.productName || row?.particulars || row?.title || row?.label || row?.name || ''
    ).trim();
    const needsCacheRecovery = !matchedItem || !rowNameRaw || rowNameRaw.toLowerCase() === 'unknown item';

    if (needsCacheRecovery && voucherId) {
      const cachedInvEntries = this.getCachedInventoryEntriesForVoucher(companyId, voucherId);
      const cachedVouchers = this.getCachedVouchersMatchingId(companyId, voucherId);
      const candidatePool: any[] = [...cachedInvEntries];
      cachedVouchers.forEach((cv) => {
        const extracted = this._extractVoucherArrays(cv);
        if (Array.isArray(extracted.inventory)) {
          extracted.inventory.forEach((ci: any, cIdx: number) => {
            candidatePool.push({ ...ci, __voucherRowIdx: cIdx, __voucherRowCount: extracted.inventory.length, __parentVoucher: cv });
          });
        }
        extractVoucherLevelNames(cv, totalRows, rowIdx).forEach((vn) => {
          if (!extraNames.includes(vn)) extraNames.push(vn);
        });
      });

      const rowId = String(row?.id || '').trim();
      const rowItemId = String(row?.item_id || row?.itemId || row?.product_id || row?.productId || '').trim();
      const rowGodownId = String(row?.godown_id || row?.godownId || '').trim();
      const rowQty = Number(row?.physical_qty !== undefined ? row.physical_qty : (row?.qty ?? row?.quantity ?? 0));
      const rowRate = Number(row?.rate ?? row?.price ?? row?.unit_price ?? 0);
      const rowAmount = Number(row?.amount ?? 0);

      matchedCachedRow =
        (rowId ? candidatePool.find((c) => String(c?.id || '').trim() === rowId) : null) ||
        (rowItemId ? candidatePool.find((c) => String(c?.item_id || c?.itemId || c?.product_id || c?.productId || '').trim() === rowItemId) : null) ||
        candidatePool.find((c) => {
          const cGodownId = String(c?.godown_id || c?.godownId || '').trim();
          const cQty = Number(c?.physical_qty !== undefined ? c.physical_qty : (c?.qty ?? c?.quantity ?? 0));
          const cRate = Number(c?.rate ?? c?.price ?? c?.unit_price ?? 0);
          const cAmt = Number(c?.amount ?? 0);
          const godownOk = !rowGodownId || !cGodownId || rowGodownId === cGodownId;
          const qtyOk = rowQty > 0 && Math.abs(cQty - rowQty) < 0.01;
          const rateOk = rowRate <= 0 || cRate <= 0 || Math.abs(cRate - rowRate) < 0.01;
          const amtOk = rowAmount <= 0 || cAmt <= 0 || Math.abs(cAmt - rowAmount) < 0.05;
          return godownOk && qtyOk && rateOk && amtOk;
        }) ||
        candidatePool.find((c) => c.__voucherRowCount === totalRows && c.__voucherRowIdx === rowIdx) ||
        (totalRows <= 1 && candidatePool.length === 1 ? candidatePool[0] : null);

      if (matchedCachedRow) {
        const merged = {
          ...matchedCachedRow,
          ...row,
          item_id: row?.item_id || matchedCachedRow.item_id || matchedCachedRow.itemId || matchedCachedRow.product_id || matchedCachedRow.productId,
          item_name: (rowNameRaw && rowNameRaw.toLowerCase() !== 'unknown item')
            ? rowNameRaw
            : (matchedCachedRow.item_name || matchedCachedRow.itemName || matchedCachedRow.product_name || matchedCachedRow.productName || matchedCachedRow.particulars || matchedCachedRow.title || matchedCachedRow.label || matchedCachedRow.name || ''),
          sku: row?.sku || matchedCachedRow.sku || matchedCachedRow.part_no || matchedCachedRow.code,
        };
        if (!matchedItem) {
          matchedItem = this.matchMasterItem(merged, combinedItems, extraNames);
        }
      } else if (!matchedItem && extraNames.length > 0) {
        matchedItem = this.matchMasterItem(row, combinedItems, extraNames);
      }
    }

    const fallbackId = String(
      row?.item_id ||
      row?.itemId ||
      row?.product_id ||
      row?.productId ||
      row?.stock_item_id ||
      row?.stockItemId ||
      row?.item?.id ||
      matchedCachedRow?.item_id ||
      matchedCachedRow?.itemId ||
      matchedCachedRow?.product_id ||
      matchedCachedRow?.productId ||
      ''
    ).trim();

    const candidateNames = [
      row?.item_name,
      row?.itemName,
      row?.product_name,
      row?.productName,
      row?.particulars,
      row?.title,
      row?.label,
      row?.name,
      row?.itemTitle,
      row?.item_title,
      row?.description,
      row?.item?.name,
      row?.item?.title,
      matchedCachedRow?.item_name,
      matchedCachedRow?.itemName,
      matchedCachedRow?.product_name,
      matchedCachedRow?.productName,
      matchedCachedRow?.particulars,
      matchedCachedRow?.title,
      matchedCachedRow?.label,
      matchedCachedRow?.name,
      ...extraNames
    ]
      .map((v) => String(v ?? '').trim())
      .filter((name) => name && name.toLowerCase() !== 'unknown item');

    const hasRowData = Boolean(
      fallbackId ||
      candidateNames.length > 0 ||
      row?.godown_id ||
      row?.godownId ||
      row?.godown_name ||
      Number(row?.physical_qty !== undefined ? row.physical_qty : (row?.qty ?? row?.quantity ?? 0)) > 0 ||
      Number(row?.rate ?? row?.price ?? row?.unit_price ?? 0) > 0 ||
      Number(row?.amount ?? 0) > 0 ||
      rowNameRaw.toLowerCase() === 'unknown item'
    );

    return {
      matchedItem: matchedItem || null,
      resolvedItemId: String(matchedItem?.id || fallbackId || '').trim(),
      resolvedItemName: String(matchedItem?.name || candidateNames[0] || '').trim(),
      hasRowData,
    };
  },

  enrichVoucherDetailFromCache: function(voucherData: any, extraItems: any[] = []): any {
    if (!voucherData || typeof voucherData !== 'object') return voucherData;
    const rawInventory = Array.isArray(voucherData.inventory)
      ? voucherData.inventory
      : Array.isArray(voucherData.inventory_entries)
        ? voucherData.inventory_entries
        : Array.isArray(voucherData.items)
          ? voucherData.items
          : null;
    if (!rawInventory || rawInventory.length === 0) return voucherData;

    const companyId = voucherData.companyId;
    const cachedGodowns = companyId ? (this.getCachedCollectionSnapshot('godowns', companyId) || []) : [];

    let changed = false;
    const nextInventory = rawInventory.map((row: any, idx: number) => {
      if (!row || typeof row !== 'object') return row;
      const resolved = this.resolveInventoryRowWithCache(row, voucherData, extraItems, idx, rawInventory.length, companyId);
      const rawGodownObj = typeof row.godown === 'object' ? row.godown : (typeof row.location === 'object' ? row.location : null);
      const rawGodownId = String(
        row.godown_id ?? row.godownId ?? row.location_id ?? row.locationId ?? rawGodownObj?.id ??
        (typeof row.godown === 'string' ? row.godown : '') ??
        (typeof row.location === 'string' ? row.location : '') ?? ''
      ).trim();
      const rawGodownName = String(
        row.godown_name ?? row.godownName ?? row.location_name ?? row.locationName ?? rawGodownObj?.name ??
        (typeof row.godown === 'string' ? row.godown : '') ??
        (typeof row.location === 'string' ? row.location : '') ?? ''
      ).trim();
      const godown =
        (rawGodownId ? cachedGodowns.find((g: any) => String(g?.id || '').trim() === rawGodownId) : undefined) ||
        (rawGodownId ? cachedGodowns.find((g: any) => String(g?.name || '').trim().toLowerCase() === rawGodownId.toLowerCase()) : undefined) ||
        (rawGodownName ? cachedGodowns.find((g: any) => String(g?.name || '').trim().toLowerCase() === rawGodownName.toLowerCase()) : undefined);

      const nextItemId = resolved.resolvedItemId || String(row.item_id || '').trim();
      const nextItemName = resolved.resolvedItemName || (String(row.item_name || '').trim().toLowerCase() !== 'unknown item' ? String(row.item_name || '').trim() : '') || 'Unknown Item';
      const nextGodownId = godown?.id || rawGodownId || '';
      const nextGodownName = godown?.name || rawGodownName || '';
      const nextUnit = row.unit_name || row.unit || row.per || row.uom || resolved.matchedItem?.unit_name || 'pcs';

      if (
        nextItemId !== (row.item_id || '') ||
        nextItemName !== (row.item_name || '') ||
        (nextGodownId && nextGodownId !== (row.godown_id || '')) ||
        (nextGodownName && nextGodownName !== (row.godown_name || ''))
      ) {
        changed = true;
        return {
          ...row,
          item_id: nextItemId,
          item_name: nextItemName,
          godown_id: nextGodownId || row.godown_id || '',
          godown_name: nextGodownName || row.godown_name || '',
          unit_name: nextUnit,
          unit: nextUnit,
        };
      }
      return row;
    });

    return changed ? { ...voucherData, inventory: nextInventory } : voucherData;
  },

  // --- AI INSIGHTS (USER BYOK) ---
  _validateOpenAiBaseUrl: function(rawUrl?: string): string {
    const candidate = (rawUrl || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      throw new Error('Invalid API Base URL.');
    }
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
      throw new Error('API Base URL must use HTTPS (or http://localhost for local runtimes).');
    }
    if (candidate.endsWith('/chat/completions')) {
      return candidate;
    }
    return `${candidate}/chat/completions`;
  },

  testAIByokConnection: async function(byok: AIByokConfig): Promise<AIByokTestResult> {
    const apiKey = String(byok?.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('BYOK_MISSING_KEY');
    }
    const provider = byok.provider || 'gemini';
    const model = String(byok.model || (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini')).trim();
    const started = performance.now();

    if (provider === 'openai_compatible') {
      const endpoint = this._validateOpenAiBaseUrl(byok.baseUrl);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'Reply with OK' }],
          max_tokens: 16,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = json?.error?.message || json?.message || `HTTP ${res.status}`;
        throw new Error(errMsg);
      }
      const reply = json?.choices?.[0]?.message?.content || 'OK';
      return {
        ok: true,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        model,
        message: String(reply).trim(),
      };
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: 'Reply with OK',
    });
    return {
      ok: true,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      model,
      message: (response.text || 'OK').trim(),
    };
  },

  getAIInsights: async function(prompt: string, dataContext: any, byok?: AIByokConfig): Promise<string> {
    const apiKey = String(byok?.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('BYOK_MISSING_KEY');
    }
    const provider = byok?.provider || 'gemini';
    const model = String(byok?.model || (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini')).trim();
    const systemPrompt =
      'You are an AI ERP & Chartered Financial Auditor inside an accounting platform. Analyze the supplied real period ERP JSON metrics strictly based on provided figures without inventing numbers. Present clear, concise actionable findings in structured Markdown.';
    const userMessage = `ERP Summary Context (JSON):\n${JSON.stringify(dataContext)}\n\nQuestion:\n${prompt}`;

    if (provider === 'openai_compatible') {
      const endpoint = this._validateOpenAiBaseUrl(byok?.baseUrl);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage },
          ],
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = json?.error?.message || json?.message || `API Error (${res.status})`;
        throw new Error(errMsg);
      }
      const text = json?.choices?.[0]?.message?.content;
      if (!text) {
        throw new Error('Empty response received from model endpoint.');
      }
      return String(text);
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: userMessage,
      config: {
        systemInstruction: systemPrompt,
      },
    });
    const text = response.text;
    if (!text) {
      throw new Error('Empty response received from Gemini model.');
    }
    return text;
  },

  // --- QUOTA TRACKING ---
  isQuotaError(err: any): boolean {
    return isQuotaErrorLike(err);
  },

  isQuotaCooldownActive(): boolean {
    return isResourceExhaustedCooldownActive();
  },

  getQuotaCooldownUntil(): number {
    return getResourceExhaustedCooldownUntil();
  },

  clearQuotaCooldown(): void {
    clearResourceExhaustedCooldown();
  },

  isCacheFallbackActive(): boolean {
    return isResourceExhaustedCooldownActive() || (Date.now() - _lastCacheFallbackAt < 30000);
  },

  getQuotaResetWindow(now: Date = new Date()) {
    return getFirestoreDailyResetWindow(now);
  },

  isQuotaExceeded(companyId?: string): boolean {
    if (typeof localStorage === 'undefined') return false;
    if (localStorage.getItem('erp_is_demo_mode') === 'true') return false;
    if (isFounderBypass()) return false;

    // Active bounded resource-exhausted cooldown puts client in read-only cache mode
    if (isResourceExhaustedCooldownActive()) {
      return true;
    }

    try {
      const companyCached = localStorage.getItem('cached_auth_company');
      if (companyCached) {
        const comp = JSON.parse(companyCached);
        if (!companyId || comp.id === companyId) {
          const limitVal = comp.quotaLimit !== undefined ? Number(comp.quotaLimit) : 10000;
          if (limitVal === -1) {
            localStorage.removeItem('company_quota_exceeded');
            return false;
          }
          if (comp && comp.quotaUsed !== undefined) {
            if (comp.quotaUsed < limitVal) {
              localStorage.removeItem('company_quota_exceeded');
              return false;
            }
            if (comp.quotaUsed >= limitVal) {
              localStorage.setItem('company_quota_exceeded', 'true');
              return true;
            }
          }
        }
      }
    } catch (e) {}

    return localStorage.getItem('company_quota_exceeded') === 'true';
  },

  async resetUserQuota(userId: string, companyId?: string): Promise<void> {
    if (!userId) return;
    if (!isResourceExhaustedCooldownActive()) {
      try {
        await updateDoc(doc(db, 'users', userId), { quotaUsed: 0 });
      } catch (err) {
        if (isQuotaErrorLike(err)) {
          activateResourceExhaustedCooldown(`users/${userId}`);
        } else {
          console.warn('[QUOTA] Could not reset user quota in Firestore:', err);
        }
      }
    }
    try {
      const cachedProf = localStorage.getItem('cached_auth_profile');
      if (cachedProf) {
        const p = JSON.parse(cachedProf);
        if (!p.uid || p.uid === userId || p.id === userId) {
          p.quotaUsed = 0;
          localStorage.setItem('cached_auth_profile', JSON.stringify(p));
        }
      }
    } catch {}
    if (companyId && this._usersCache[companyId]?.data) {
      this._usersCache[companyId].data.forEach((u: any) => {
        if (u.uid === userId || u.id === userId) {
          u.quotaUsed = 0;
        }
      });
    }
  },

  async resetQuotaNow(companyId: string): Promise<void> {
    if (!companyId) return;
    try {
      const now = Date.now();
      clearResourceExhaustedCooldown();

      const ok = await this.executeSafeQuotaReset(
        companyId,
        now,
        {
          quotaResetRequested: false,
          quotaResetRequestedAt: null,
        },
        {
          isAutoReset: false,
          syncUsersFirestore: true,
        }
      );

      if (!ok) {
        throw new Error('Failed to reset company quota.');
      }

      // Mark any pending reset requests for this company as completed (skip when in cooldown)
      if (!isResourceExhaustedCooldownActive()) {
        try {
          const reqQuery = query(collection(db, 'quota_reset_requests'), where('companyId', '==', companyId), where('status', '==', 'pending'));
          const reqSnap = await getDocsWithStatus(reqQuery);
          if (!reqSnap.queryError && reqSnap.snap && !reqSnap.snap.empty) {
            const updatePromises = reqSnap.snap.docs.map((d: any) => updateDoc(d.ref, {
              status: 'completed',
              completedAt: now
            }));
            await Promise.all(updatePromises);
          }
        } catch (err) {
          console.warn('Could not mark quota_reset_requests as completed:', err);
        }
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('company_quota_reset_success', {
          detail: { companyId, resetTimestamp: now }
        }));
      }
    } catch (err) {
      console.error('Failed to reset quota now:', err);
      throw err;
    }
  },

  async approveQuotaIncrease(
    requestId: string,
    companyId: string,
    newQuotaLimit: number,
    resetUsage: boolean = true,
    founderEmail: string = 'sapientman46@gmail.com'
  ): Promise<void> {
    if (!companyId) return;
    try {
      const now = Date.now();
      const numLimit = Number(newQuotaLimit);
      clearResourceExhaustedCooldown();

      if (resetUsage) {
        const extraFields: any = {
          quotaLimit: numLimit,
          quotaResetRequested: false,
          quotaResetRequestedAt: null,
          quotaApprovedAt: now,
          quotaApprovedBy: founderEmail,
        };
        const resetSuccess = await this.executeSafeQuotaReset(
          companyId,
          now,
          extraFields,
          { isAutoReset: false, syncUsersFirestore: true }
        );
        if (!resetSuccess) {
          console.warn(`[QUOTA] executeSafeQuotaReset returned false during approveQuotaIncrease for ${companyId}`);
        }
      } else {
        const companyRef = doc(db, 'companies', companyId);
        await updateDoc(companyRef, {
          quotaLimit: numLimit,
          quotaResetRequested: false,
          quotaResetRequestedAt: null,
          quotaApprovedAt: now,
          quotaApprovedBy: founderEmail,
        });
        localStorage.removeItem('company_quota_exceeded');
        try {
          const cached = localStorage.getItem('cached_auth_company');
          if (cached) {
            const comp = JSON.parse(cached);
            if (comp.id === companyId) {
              comp.quotaLimit = numLimit;
              comp.quotaResetRequested = false;
              localStorage.setItem('cached_auth_company', JSON.stringify(comp));
            }
          }
        } catch (e) {}
      }

      // Mark the quota reset request as approved
      if (requestId) {
        try {
          const reqRef = doc(db, 'quota_reset_requests', requestId);
          await updateDoc(reqRef, {
            status: 'approved',
            approvedAt: now,
            approvedBy: founderEmail,
            newLimit: numLimit,
            usageReset: resetUsage
          });
        } catch (e) {
          console.warn('Could not update specific request doc:', e);
        }
      }

      // Also mark all other pending requests for this company as approved
      await this._approvePendingResetRequests(companyId, now, numLimit, resetUsage, founderEmail);

      // Add positive notification for company
      try {
        await this._addNotification({
          title: `Daily Quota Limit Updated / দৈনিক কোটা বৃদ্ধি (${numLimit === -1 ? 'Unlimited' : numLimit.toLocaleString() + ' Ops'})`,
          message: `Founder has increased your company's daily database quota to ${numLimit === -1 ? 'Unlimited' : numLimit.toLocaleString() + ' Ops'}. Data operations are now fully resumed.`,
          type: 'success',
          companyId,
          targetType: 'company',
          createdAt: new Date(),
          isRead: false
        });
      } catch (e) {}

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('company_quota_reset_success', {
          detail: { companyId, resetTimestamp: now }
        }));
      }
    } catch (err) {
      console.error('Failed to approve quota increase:', err);
      throw err;
    }
  },

  async updateCompanyQuotaAndReset(
    companyId: string,
    newQuotaLimit: number,
    requestId?: string,
    resetUsage: boolean = true,
    founderEmail: string = 'sapientman46@gmail.com'
  ): Promise<void> {
    return this.approveQuotaIncrease(requestId || '', companyId, newQuotaLimit, resetUsage, founderEmail);
  },

  async requestQuotaReset(
    companyId: string,
    companyName: string,
    requestedBy: { name?: string; email?: string; userId?: string; quotaUsed?: number; quotaLimit?: number; reason?: string; requestedAmount?: number }
  ): Promise<string> {
    if (!companyId) return '';
    try {
      const now = Date.now();
      // 1. Add record to quota_reset_requests
      const reqRef = await addDoc(collection(db, 'quota_reset_requests'), {
        companyId,
        companyName: companyName || 'Company',
        requestedByName: requestedBy.name || 'User',
        requestedByEmail: requestedBy.email || '',
        requestedByUserId: requestedBy.userId || '',
        quotaUsed: requestedBy.quotaUsed || 0,
        quotaLimit: requestedBy.quotaLimit || 10000,
        ...(requestedBy.reason ? { reason: requestedBy.reason } : {}),
        ...(requestedBy.requestedAmount !== undefined ? { requestedAmount: Number(requestedBy.requestedAmount) } : {}),
        status: 'pending',
        createdAt: now,
        createdAtStr: new Date(now).toISOString()
      });

      // 2. Mark company document
      try {
        const compRef = doc(db, 'companies', companyId);
        await updateDoc(compRef, {
          quotaResetRequested: true,
          quotaResetRequestedAt: now,
          quotaResetRequestedBy: requestedBy.email || requestedBy.name || 'User'
        });
      } catch (e) {}

      // 3. Create system notification for founder
      try {
        await addDoc(collection(db, 'notifications'), {
          title: `Quota Reset Request: ${companyName}`,
          message: `${requestedBy.email || requestedBy.name || 'A user'} from "${companyName}" has requested a quota reset${requestedBy.requestedAmount ? ` (+${Number(requestedBy.requestedAmount).toLocaleString()} ops)` : ''}.`,
          type: 'warning',
          targetType: 'all',
          createdAt: new Date(),
          isRead: false
        });
      } catch (e) {}

      return reqRef.id;
    } catch (err) {
      console.error('Failed to submit quota reset request:', err);
      throw err;
    }
  },

  async submitQuotaResetRequest(payload: {
    userId?: string;
    userName?: string;
    userEmail?: string;
    companyId: string;
    companyName: string;
    reason?: string;
    requestedAmount?: number;
  }): Promise<string> {
    return this.requestQuotaReset(payload.companyId, payload.companyName, {
      userId: payload.userId,
      name: payload.userName,
      email: payload.userEmail,
      reason: payload.reason,
      requestedAmount: payload.requestedAmount,
    });
  },

  async getQuotaResetRequests(forceRefresh = false): Promise<any[]> {
    const now = Date.now();
    if (!forceRefresh && this._quotaResetRequestsCache && (now - this._quotaResetRequestsCache.timestamp < 300000)) {
      return this._quotaResetRequestsCache.data;
    }
    try {
      const q = query(collection(db, 'quota_reset_requests'), orderBy('createdAt', 'desc'), limit(100));
      const res = await getDocsWithStatus(q);
      if (res.queryError) throw res.queryError;
      const list = res.snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
      this._quotaResetRequestsCache = { data: list, timestamp: now };
      return list;
    } catch (err) {
      if (this._quotaResetRequestsCache?.data) {
        return this._quotaResetRequestsCache.data;
      }
      // Fallback without ordering in case index is pending
      try {
        const res = await getDocsWithStatus(query(collection(db, 'quota_reset_requests'), limit(100)));
        if (res.queryError) throw res.queryError;
        const list = res.snap.docs.map((d: any) => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0));
        this._quotaResetRequestsCache = { data: list, timestamp: now };
        return list;
      } catch (e) {
        console.error('Error fetching quota reset requests:', e);
        return this._quotaResetRequestsCache?.data || [];
      }
    }
  },

  async approveQuotaResetRequest(requestId: string, companyId: string): Promise<void> {
    await this.resetQuotaNow(companyId);
    this._quotaResetRequestsCache = null;
    this._allCompaniesCache = null;
    if (requestId) {
      try {
        const reqRef = doc(db, 'quota_reset_requests', requestId);
        await updateDoc(reqRef, {
          status: 'completed',
          completedAt: Date.now()
        });
      } catch (e) {}
    }
  },

  getMostRecent130PM(now: Date): Date {
    return getFirestoreDailyResetWindow(now).mostRecentReset;
  },

  getMostRecent100PM(now: Date): Date {
    return getFirestoreDailyResetWindow(now).mostRecentReset;
  },

  async _approvePendingResetRequests(
    companyId: string,
    now: number,
    numLimit: number,
    resetUsage: boolean,
    founderEmail: string
  ) {
    if (isResourceExhaustedCooldownActive()) return;
    try {
      const reqQuery = query(
        collection(db, 'quota_reset_requests'),
        where('companyId', '==', companyId),
        where('status', '==', 'pending')
      );
      const reqRes = await getDocsWithStatus(reqQuery);
      if (reqRes.queryError || !reqRes.snap) return;
      const updatePromises = reqRes.snap.docs.map((d: any) => updateDoc(d.ref, {
        status: 'approved',
        approvedAt: now,
        approvedBy: founderEmail,
        newLimit: numLimit,
        usageReset: resetUsage
      }));
      await Promise.all(updatePromises);
    } catch (err) {
      console.warn('Could not batch complete requests:', err);
    }
  },

  async _addNotification(data: any) {
    return addDoc(collection(db, 'notifications'), data);
  },

  async _performDocUpdate(docRef: any, data: any) {
    return updateDoc(docRef, data);
  },

  async _performUsersReset(companyId: string, syncFirestore: boolean = false) {
    try {
      const cachedProf = localStorage.getItem('cached_auth_profile');
      if (cachedProf) {
        const p = JSON.parse(cachedProf);
        p.quotaUsed = 0;
        localStorage.setItem('cached_auth_profile', JSON.stringify(p));
      }
    } catch {}

    if (this._usersCache && this._usersCache[companyId]?.data) {
      this._usersCache[companyId].data.forEach((u: any) => {
        u.quotaUsed = 0;
      });
      try {
        localStorage.setItem(`col_cache_users_${companyId}`, JSON.stringify(this._usersCache[companyId]));
      } catch {}
    }

    if (!syncFirestore || isResourceExhaustedCooldownActive()) {
      return;
    }

    try {
      const usersQuery = query(collection(db, 'users'), where('companyId', '==', companyId), limit(500));
      const usersRes = await getDocsWithStatus(usersQuery);
      if (!usersRes.queryError && usersRes.snap && !usersRes.snap.empty) {
        const nonZeroDocs = usersRes.snap.docs.filter((uDoc: any) => (Number(uDoc.data()?.quotaUsed) || 0) > 0);
        const CHUNK_SIZE = 440;
        for (let i = 0; i < nonZeroDocs.length; i += CHUNK_SIZE) {
          const b = firestoreWriteBatch(db);
          const chunk = nonZeroDocs.slice(i, i + CHUNK_SIZE);
          chunk.forEach((uDoc: any) => {
            b.update(uDoc.ref, { quotaUsed: 0 });
          });
          await b.commit();
        }
      }
    } catch (uErr) {
      if (isQuotaErrorLike(uErr)) {
        activateResourceExhaustedCooldown('users_reset');
      } else {
        console.warn("[QUOTA] Error resetting users in executeSafeQuotaReset:", uErr);
      }
    }
  },

  _autoResetDoneCycle: {} as Record<string, number>,

  async executeSafeQuotaReset(
    companyId: string,
    resetTimestamp: number = Date.now(),
    extraCompanyFields?: Record<string, any>,
    options?: { isAutoReset?: boolean; syncUsersFirestore?: boolean }
  ): Promise<boolean> {
    if (!companyId || companyId === "placeholder" || companyId === "test") return false;
    const safeResetTs = Number.isFinite(Number(resetTimestamp)) && Number(resetTimestamp) > 0
      ? Number(resetTimestamp)
      : Date.now();
    const isAutoReset = Boolean(options?.isAutoReset);

    // Stampede guard for automatic daily resets across tabs/clients/snapshots
    if (isAutoReset) {
      if (this._autoResetDoneCycle[companyId] === safeResetTs) {
        return true;
      }
      try {
        const doneCycle = Number(localStorage.getItem(`quota_reset_cycle_${companyId}`) || '0');
        if (doneCycle === safeResetTs) {
          this._autoResetDoneCycle[companyId] = safeResetTs;
          return true;
        }
        const lockTs = Number(localStorage.getItem(`quota_reset_lock_${companyId}`) || '0');
        if (lockTs > 0 && Date.now() - lockTs < 60000) {
          return true;
        }
        localStorage.setItem(`quota_reset_lock_${companyId}`, String(Date.now()));
      } catch {}
    }

    if (this._resettingCompanies && this._resettingCompanies[companyId]) {
      return true;
    }

    const syncLocalResetState = (fields?: Record<string, any>) => {
      try {
        localStorage.removeItem('company_quota_exceeded');
        if (localStorage.getItem('erp_quota_cooldown_reason') === 'resource-exhausted') {
          clearResourceExhaustedCooldown();
        }
        localStorage.removeItem(`unsaved_quota_${companyId}`);
        localStorage.setItem(`quota_reset_cycle_${companyId}`, String(safeResetTs));
      } catch {}
      this._autoResetDoneCycle[companyId] = safeResetTs;

      try {
        const cached = localStorage.getItem('cached_auth_company');
        if (cached) {
          const comp = JSON.parse(cached);
          if (comp.id === companyId || comp.companyId === companyId) {
            const newBuf = this._quotaBuffer[companyId];
            comp.quotaUsed = newBuf ? (newBuf.reads + newBuf.writes + newBuf.deletes) : 0;
            comp.quotaReads = newBuf ? newBuf.reads : 0;
            comp.quotaWrites = newBuf ? newBuf.writes : 0;
            comp.quotaDeletes = newBuf ? newBuf.deletes : 0;
            comp.quotaHourly = newBuf?.hourly ? JSON.parse(JSON.stringify(newBuf.hourly)) : {};
            comp.quotaLastReset = safeResetTs;
            comp.quotaLastResetDateStr = new Date(safeResetTs).toISOString();
            if (fields && fields.quotaLimit !== undefined) {
              comp.quotaLimit = fields.quotaLimit;
            }
            if (fields && fields.quotaResetRequested !== undefined) {
              comp.quotaResetRequested = fields.quotaResetRequested;
            }
            localStorage.setItem('cached_auth_company', JSON.stringify(comp));
          }
        }
      } catch {}
    };

    // If cooldown is active during an automatic reset, reset local state cleanly with zero Firestore calls
    if (isAutoReset && isResourceExhaustedCooldownActive()) {
      delete this._quotaBuffer[companyId];
      syncLocalResetState(extraCompanyFields);
      await this._performUsersReset(companyId, false);
      return true;
    }

    // 1. Wait for in-flight flush for this company to complete
    if (this._flushingCompanies && this._flushingCompanies[companyId]) {
      try {
        await this._flushingCompanies[companyId];
      } catch (e) {
        console.warn(`[QUOTA] In-flight flush await warning before reset on ${companyId}:`, e);
      }
    }

    // 2. Single-attempt pre-reset flush drain; never abort a valid reset if flush fails under quota pressure
    if (this._hasPendingQuotaBuffer(companyId) && !isResourceExhaustedCooldownActive()) {
      try {
        const drained = await this._executeCompanyFlush(companyId);
        if (!drained) {
          console.warn(`[QUOTA] Pre-reset flush failed for company ${companyId}; proceeding with reset to avoid stuck quota.`);
          delete this._quotaBuffer[companyId];
          try { localStorage.removeItem(`unsaved_quota_${companyId}`); } catch {}
        }
      } catch (flushErr) {
        console.warn(`[QUOTA] Pre-reset flush error for ${companyId}; proceeding with reset:`, flushErr);
        delete this._quotaBuffer[companyId];
        try { localStorage.removeItem(`unsaved_quota_${companyId}`); } catch {}
      }
    } else if (this._hasPendingQuotaBuffer(companyId)) {
      delete this._quotaBuffer[companyId];
      try { localStorage.removeItem(`unsaved_quota_${companyId}`); } catch {}
    }

    // 3. Lock company during reset write
    this._resettingCompanies[companyId] = true;

    try {
      const companyRef = doc(db, "companies", companyId);
      const resetPayload: Record<string, any> = {
        quotaUsed: 0,
        quotaReads: 0,
        quotaWrites: 0,
        quotaDeletes: 0,
        quotaHourly: {},
        quotaLastReset: safeResetTs,
        quotaLastResetDateStr: new Date(safeResetTs).toISOString(),
        ...(extraCompanyFields || {})
      };

      await this._performDocUpdate(companyRef, resetPayload);
      syncLocalResetState(extraCompanyFields);

      // Zero local profile/cache always; only sync Firestore `users` docs when explicitly requested
      await this._performUsersReset(companyId, Boolean(options?.syncUsersFirestore));

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('company_quota_reset_success', {
          detail: { companyId, resetTimestamp: safeResetTs }
        }));
      }
      console.log(`[QUOTA] Successfully executed safe quota reset in Firestore for company ${companyId}.`);
      return true;
    } catch (err) {
      if (isQuotaErrorLike(err)) {
        activateResourceExhaustedCooldown(`companies/${companyId}`);
        // Still clear local cycle lock on daily boundary so UI stays usable in cached mode
        if (isAutoReset) {
          syncLocalResetState(extraCompanyFields);
          await this._performUsersReset(companyId, false);
        }
      }
      console.warn(`[QUOTA] Error in executeSafeQuotaReset for company ${companyId}:`, err);
      return false;
    } finally {
      this._resettingCompanies[companyId] = false;
      if (this._hasPendingQuotaBuffer(companyId) && !isResourceExhaustedCooldownActive()) {
        setTimeout(() => {
          this.flushCompanyQuota(companyId).catch(e => console.warn('[QUOTA] Chained post-reset flush error:', e));
        }, 500);
      }
    }
  },

  async resetCompanyQuota(
    companyId: string,
    resetTimestamp: number = Date.now(),
    options?: { isAutoReset?: boolean; syncUsersFirestore?: boolean }
  ) {
    if (!companyId || companyId === "placeholder" || companyId === "test") return;
    try {
      const safeResetTs = Number.isFinite(Number(resetTimestamp)) && Number(resetTimestamp) > 0
        ? Number(resetTimestamp)
        : Date.now();
      const ok = await this.executeSafeQuotaReset(companyId, safeResetTs, undefined, options);
      if (!ok) {
        console.warn(`[QUOTA] executeSafeQuotaReset returned false in resetCompanyQuota for ${companyId}`);
      }
    } catch (err) {
      console.warn("[QUOTA] Error in resetCompanyQuota:", err);
    }
  },

  async updateCompanyQuotaLimit(companyId: string, quotaLimit: number) {
    if (!companyId || companyId === "placeholder" || companyId === "test") return;
    try {
      const companyRef = doc(db, "companies", companyId);
      await updateDoc(companyRef, {
        quotaLimit: Number(quotaLimit)
      });
      try {
        const cached = localStorage.getItem('cached_auth_company');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed.id === companyId || parsed.companyId === companyId) {
            parsed.quotaLimit = Number(quotaLimit);
            localStorage.setItem('cached_auth_company', JSON.stringify(parsed));
            if (quotaLimit === -1 || (parsed.quotaUsed || 0) < quotaLimit) {
              localStorage.removeItem('company_quota_exceeded');
            }
          }
        }
      } catch (e) {}
      cacheService.remove(`company:${companyId}`);
      cacheService.remove('all_companies');
      this._allCompaniesCache = null;
      this._emitCacheUpdated('companies', companyId);
      console.log(`[QUOTA] Successfully updated quota limit for company ${companyId} to ${quotaLimit}`);
    } catch (err) {
      console.error("[QUOTA] Error updating company quota limit:", err);
      throw err;
    }
  },

  async updateUserQuotaLimit(userId: string, quotaLimit: number, companyId?: string) {
    if (!userId) return;
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const users = this._getDemoData('users');
      const idx = users.findIndex((u: any) => u.uid === userId || u.id === userId);
      if (idx !== -1) {
        users[idx] = { ...users[idx], quotaLimit: Number(quotaLimit) };
        this._saveDemoData('users', users);
      }
      this._patchUserCache(userId, { quotaLimit: Number(quotaLimit) }, companyId);
      return;
    }
    try {
      const userRef = doc(db, "users", userId);
      await updateDoc(userRef, {
        quotaLimit: Number(quotaLimit)
      });
      this._patchUserCache(userId, { quotaLimit: Number(quotaLimit) }, companyId);
      console.log(`[QUOTA] Successfully updated user ${userId} quota limit to ${quotaLimit}`);
    } catch (err) {
      console.error("[QUOTA] Error updating user quota limit:", err);
      throw err;
    }
  },

  getBstQuotaSlot(dateInput?: Date | number | string): { slotKey: string; slotIdx: number; label: string; bstHour: number } {
    return calculateBstQuotaSlot(dateInput);
  },

  _quotaBuffer: {} as Record<string, { 
    reads: number; 
    writes: number; 
    deletes: number;
    hourly?: Record<string, { reads: number; writes: number; deletes: number }>;
  }>,
  _quotaTimer: null as any,
  _flushingCompanies: {} as Record<string, Promise<boolean> | null>,
  _pendingFlushCompanies: {} as Record<string, boolean>,
  _resettingCompanies: {} as Record<string, boolean>,
  _quotaPermissionDeniedUntil: {} as Record<string, number>,

  _isQuotaPermissionError(err: any): boolean {
    if (!err) return false;
    const code = String(err?.code || '').toLowerCase();
    const msg = String(err?.message || err || '').toLowerCase();
    return (
      code.includes('permission-denied') ||
      code.includes('permission_denied') ||
      msg.includes('permission-denied') ||
      msg.includes('missing or insufficient permissions')
    );
  },

  _isValidQuotaSlotKey(slotKey: string): boolean {
    return /^slot_(?:[0-9]|1[01])$/.test(slotKey);
  },

  _hasPendingQuotaBuffer(companyId: string): boolean {
    const buf = this._quotaBuffer && this._quotaBuffer[companyId];
    return !!(buf && (buf.reads > 0 || buf.writes > 0 || buf.deletes > 0));
  },

  trackQuota: function(
    companyId: string | undefined,
    reads: number,
    writes: number,
    deletes: number = 0
  ) {
    const cleanCompanyId = typeof companyId === "string" ? companyId.trim() : "";
    if (
      !cleanCompanyId ||
      cleanCompanyId === "placeholder" ||
      cleanCompanyId === "test" ||
      cleanCompanyId === "reads" ||
      cleanCompanyId === "writes" ||
      cleanCompanyId === "deletes"
    ) return;

    const safeReads = Number.isFinite(reads) && reads > 0 ? Math.floor(reads) : 0;
    const safeWrites = Number.isFinite(writes) && writes > 0 ? Math.floor(writes) : 0;
    const safeDeletes = Number.isFinite(deletes) && deletes > 0 ? Math.floor(deletes) : 0;
    if (safeReads === 0 && safeWrites === 0 && safeDeletes === 0) return;

    companyId = cleanCompanyId;
    reads = safeReads;
    writes = safeWrites;
    deletes = safeDeletes;
    
    const { slotKey } = this.getBstQuotaSlot();

    // Initialize buffer if not exists
    if (!this._quotaBuffer[companyId]) {
      this._quotaBuffer[companyId] = { reads: 0, writes: 0, deletes: 0, hourly: {} };
    }
    if (!this._quotaBuffer[companyId].hourly) {
      this._quotaBuffer[companyId].hourly = {};
    }
    
    // Accumulate in memory
    this._quotaBuffer[companyId].reads += reads;
    this._quotaBuffer[companyId].writes += writes;
    this._quotaBuffer[companyId].deletes += deletes;

    if (!this._quotaBuffer[companyId].hourly![slotKey]) {
      this._quotaBuffer[companyId].hourly![slotKey] = { reads: 0, writes: 0, deletes: 0 };
    }
    this._quotaBuffer[companyId].hourly![slotKey].reads += reads;
    this._quotaBuffer[companyId].hourly![slotKey].writes += writes;
    this._quotaBuffer[companyId].hourly![slotKey].deletes += deletes;

    // Save backup to localStorage to prevent data loss on tab close/reload
    try {
      const storedKey = `unsaved_quota_${companyId}`;
      const existing = localStorage.getItem(storedKey);
      let localData: any = { reads: 0, writes: 0, deletes: 0, hourly: {} };
      if (existing) {
        try {
          const parsedExisting = JSON.parse(existing);
          if (parsedExisting && typeof parsedExisting === 'object') {
            localData = {
              reads: Number.isFinite(parsedExisting.reads) && parsedExisting.reads > 0 ? parsedExisting.reads : 0,
              writes: Number.isFinite(parsedExisting.writes) && parsedExisting.writes > 0 ? parsedExisting.writes : 0,
              deletes: Number.isFinite(parsedExisting.deletes) && parsedExisting.deletes > 0 ? parsedExisting.deletes : 0,
              hourly: parsedExisting.hourly && typeof parsedExisting.hourly === 'object' ? parsedExisting.hourly : {},
            };
          }
        } catch (e) {}
      }
      localData.reads += reads;
      localData.writes += writes;
      localData.deletes += deletes;
      if (!localData.hourly[slotKey]) localData.hourly[slotKey] = { reads: 0, writes: 0, deletes: 0 };
      localData.hourly[slotKey].reads = (Number.isFinite(localData.hourly[slotKey].reads) ? localData.hourly[slotKey].reads : 0) + reads;
      localData.hourly[slotKey].writes = (Number.isFinite(localData.hourly[slotKey].writes) ? localData.hourly[slotKey].writes : 0) + writes;
      localData.hourly[slotKey].deletes = (Number.isFinite(localData.hourly[slotKey].deletes) ? localData.hourly[slotKey].deletes : 0) + deletes;
      localStorage.setItem(storedKey, JSON.stringify(localData));
    } catch (e) {
      console.warn('Error saving unsaved quota backup:', e);
    }

    // Keep client-side cache in sync in real time (zero Firestore network operations!)
    try {
      const cached = localStorage.getItem('cached_auth_company');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed.id === companyId || parsed.companyId === companyId) {
          parsed.quotaUsed = (parsed.quotaUsed || 0) + reads + writes + deletes;
          parsed.quotaReads = (parsed.quotaReads || 0) + reads;
          parsed.quotaWrites = (parsed.quotaWrites || 0) + writes;
          parsed.quotaDeletes = (parsed.quotaDeletes || 0) + deletes;
          if (!parsed.quotaHourly) parsed.quotaHourly = {};
          if (!parsed.quotaHourly[slotKey]) parsed.quotaHourly[slotKey] = { reads: 0, writes: 0, deletes: 0 };
          parsed.quotaHourly[slotKey].reads = (parsed.quotaHourly[slotKey].reads || 0) + reads;
          parsed.quotaHourly[slotKey].writes = (parsed.quotaHourly[slotKey].writes || 0) + writes;
          parsed.quotaHourly[slotKey].deletes = (parsed.quotaHourly[slotKey].deletes || 0) + deletes;
          localStorage.setItem('cached_auth_company', JSON.stringify(parsed));
        }
      }
      const cachedProfile = localStorage.getItem('cached_auth_profile');
      let currentUid = auth.currentUser?.uid || '';
      let currentEmail = auth.currentUser?.email?.toLowerCase().trim() || '';

      if (cachedProfile) {
        try {
          const parsedProf = JSON.parse(cachedProfile);
          parsedProf.quotaUsed = (parsedProf.quotaUsed || 0) + reads + writes + deletes;
          if (!currentUid) currentUid = parsedProf.uid || parsedProf.id || '';
          if (!currentEmail && parsedProf.email) currentEmail = parsedProf.email.toLowerCase().trim();
          localStorage.setItem('cached_auth_profile', JSON.stringify(parsedProf));
        } catch (e) {}
      }

      // Immediately patch in-memory _usersCache on this client so Team Quota tab reflects live ops without delay
      if (this._usersCache && this._usersCache[companyId]?.data) {
        const ops = reads + writes + deletes;
        this._usersCache[companyId].data.forEach(u => {
          const uEmail = (u.email || '').toLowerCase().trim();
          if ((currentUid && u.uid === currentUid) || (currentEmail && uEmail === currentEmail)) {
            u.quotaUsed = (u.quotaUsed || 0) + ops;
          }
        });
      }
    } catch (e) {}

    // Flush schedule:
    // Flush within 10s if writes/deletes occurred or totalOps >= 10; otherwise 25s max to keep team quota accurate
    const buf = this._quotaBuffer[companyId];
    const hasWrites = buf.writes > 0 || buf.deletes > 0;
    const totalOps = buf.reads + buf.writes + buf.deletes;
    const delay = hasWrites || totalOps >= 10 ? 10000 : 25000;

    if (this._quotaTimer) {
      if (hasWrites) {
        clearTimeout(this._quotaTimer);
        this._quotaTimer = setTimeout(() => this.flushQuotaBuffer(), 10000);
      }
    } else {
      this._quotaTimer = setTimeout(() => {
        this.flushQuotaBuffer();
      }, delay);
    }
  },

  async _executeCompanyFlush(companyId: string): Promise<boolean> {
    if (!companyId || companyId === 'placeholder' || companyId === 'test') return false;
    if (this._resettingCompanies && this._resettingCompanies[companyId]) return false;
    if (isResourceExhaustedCooldownActive()) return false;
    const deniedUntil = this._quotaPermissionDeniedUntil?.[companyId] || 0;
    if (deniedUntil > Date.now()) return false;

    const buffer = this._quotaBuffer[companyId];
    if (!buffer || (buffer.reads === 0 && buffer.writes === 0 && buffer.deletes === 0)) return true;

    // Keep aligned with firestore.rules (isValidQuotaIncrement & isValidUserSelfUpdate require non-negative ints)
    const MAX_FLUSH_READS = 1000;
    const MAX_FLUSH_WRITES = 500;
    const MAX_FLUSH_DELETES = 500;
    const MAX_FLUSH_USED = 2000;

    // 1. Calculate integer-clamped chunk for this flush
    let readsToSave = Math.min(Math.max(0, Math.floor(buffer.reads || 0)), MAX_FLUSH_READS);
    let writesToSave = Math.min(Math.max(0, Math.floor(buffer.writes || 0)), MAX_FLUSH_WRITES);
    let deletesToSave = Math.min(Math.max(0, Math.floor(buffer.deletes || 0)), MAX_FLUSH_DELETES);

    let addedOps = readsToSave + writesToSave + deletesToSave;
    if (addedOps > MAX_FLUSH_USED) {
      const excess = addedOps - MAX_FLUSH_USED;
      if (readsToSave >= excess) {
        readsToSave -= excess;
      } else {
        const rem = excess - readsToSave;
        readsToSave = 0;
        if (writesToSave >= rem) {
          writesToSave -= rem;
        } else {
          deletesToSave = Math.max(0, deletesToSave - (rem - writesToSave));
          writesToSave = 0;
        }
      }
      addedOps = readsToSave + writesToSave + deletesToSave;
    }

    if (addedOps === 0) return true;

    // 2. Extract matching hourly allocation for this chunk
    const hourlyToSave: Record<string, { reads: number; writes: number; deletes: number }> = {};
    let remainingHourlyReads = readsToSave;
    let remainingHourlyWrites = writesToSave;
    let remainingHourlyDeletes = deletesToSave;

    if (buffer.hourly) {
      for (const slotK of Object.keys(buffer.hourly)) {
        if (!this._isValidQuotaSlotKey(slotK)) {
          delete buffer.hourly[slotK];
          continue;
        }
        const s = buffer.hourly[slotK];
        if (!s) continue;
        const rChunk = Math.min(Math.max(0, Math.floor(s.reads || 0)), remainingHourlyReads);
        const wChunk = Math.min(Math.max(0, Math.floor(s.writes || 0)), remainingHourlyWrites);
        const dChunk = Math.min(Math.max(0, Math.floor(s.deletes || 0)), remainingHourlyDeletes);

        if (rChunk > 0 || wChunk > 0 || dChunk > 0) {
          hourlyToSave[slotK] = { reads: rChunk, writes: wChunk, deletes: dChunk };
          remainingHourlyReads -= rChunk;
          remainingHourlyWrites -= wChunk;
          remainingHourlyDeletes -= dChunk;

          // Deduct allocated chunk from buffer.hourly
          s.reads = Math.max(0, Math.floor(s.reads || 0) - rChunk);
          s.writes = Math.max(0, Math.floor(s.writes || 0) - wChunk);
          s.deletes = Math.max(0, Math.floor(s.deletes || 0) - dChunk);
        }
      }
    }

    // Deduct this chunk from in-memory buffer
    buffer.reads = Math.max(0, buffer.reads - readsToSave);
    buffer.writes = Math.max(0, buffer.writes - writesToSave);
    buffer.deletes = Math.max(0, buffer.deletes - deletesToSave);

    const hasRemainingOversized = (buffer.reads > 0 || buffer.writes > 0 || buffer.deletes > 0);

    try {
      if (this._resettingCompanies && this._resettingCompanies[companyId]) {
        throw new Error(`[QUOTA] Company ${companyId} started reset; postponing flush chunk.`);
      }

      const companyRef = doc(db, "companies", companyId);

      const updatePayload: Record<string, any> = {
        quotaUsed: increment(addedOps),
      };
      if (readsToSave > 0) updatePayload.quotaReads = increment(readsToSave);
      if (writesToSave > 0) updatePayload.quotaWrites = increment(writesToSave);
      if (deletesToSave > 0) updatePayload.quotaDeletes = increment(deletesToSave);

      Object.keys(hourlyToSave).forEach(slotK => {
        if (!this._isValidQuotaSlotKey(slotK)) return;
        const s = hourlyToSave[slotK];
        if (s.reads > 0) updatePayload[`quotaHourly.${slotK}.reads`] = increment(s.reads);
        if (s.writes > 0) updatePayload[`quotaHourly.${slotK}.writes`] = increment(s.writes);
        if (s.deletes > 0) updatePayload[`quotaHourly.${slotK}.deletes`] = increment(s.deletes);
      });

      await this._performDocUpdate(companyRef, updatePayload);
      if (this._quotaPermissionDeniedUntil?.[companyId]) {
        delete this._quotaPermissionDeniedUntil[companyId];
      }

      // Keep active user's Firestore usage in sync without extra collection queries
      try {
        let targetUid = '';
        let targetEmail = '';

        if (auth.currentUser) {
          targetUid = auth.currentUser.uid;
          targetEmail = auth.currentUser.email?.toLowerCase().trim() || '';
        }

        const cachedProf = localStorage.getItem('cached_auth_profile');
        if (cachedProf) {
          try {
            const p = JSON.parse(cachedProf);
            if (!targetUid) targetUid = p.uid || p.id;
            if (!targetEmail && p.email) targetEmail = p.email.toLowerCase().trim();
          } catch (e) {}
        }

        if (addedOps > 0) {
          if (targetUid && (addedOps >= 5 || writesToSave > 0 || deletesToSave > 0)) {
            await updateDoc(doc(db, 'users', targetUid), {
              quotaUsed: increment(addedOps)
            });
          }

          if (this._usersCache && this._usersCache[companyId]?.data) {
            this._usersCache[companyId].data.forEach(u => {
              const uEmail = (u.email || '').toLowerCase().trim();
              if ((targetUid && u.uid === targetUid) || (targetEmail && uEmail === targetEmail)) {
                u.quotaUsed = (u.quotaUsed || 0) + addedOps;
              }
            });
            try {
              localStorage.setItem(`col_cache_users_${companyId}`, JSON.stringify(this._usersCache[companyId]));
            } catch {}
          }
        }
      } catch (uErr) {
        if (!this._isQuotaPermissionError(uErr)) {
          console.warn('[QUOTA] Failed to update user quotaUsed:', uErr);
        }
      }

      // Success! Clean up successfully persisted chunk from localStorage backup
      const storedKey = `unsaved_quota_${companyId}`;
      const existing = localStorage.getItem(storedKey);
      if (existing) {
        try {
          const localData = JSON.parse(existing);
          localData.reads = Math.max(0, (localData.reads || 0) - readsToSave);
          localData.writes = Math.max(0, (localData.writes || 0) - writesToSave);
          localData.deletes = Math.max(0, (localData.deletes || 0) - deletesToSave);
          if (localData.hourly) {
            Object.keys(hourlyToSave).forEach(slotK => {
              if (localData.hourly[slotK]) {
                localData.hourly[slotK].reads = Math.max(0, (localData.hourly[slotK].reads || 0) - hourlyToSave[slotK].reads);
                localData.hourly[slotK].writes = Math.max(0, (localData.hourly[slotK].writes || 0) - hourlyToSave[slotK].writes);
                localData.hourly[slotK].deletes = Math.max(0, (localData.hourly[slotK].deletes || 0) - hourlyToSave[slotK].deletes);
              }
            });
          }
          if (localData.reads === 0 && localData.writes === 0 && localData.deletes === 0) {
            localStorage.removeItem(storedKey);
          } else {
            localStorage.setItem(storedKey, JSON.stringify(localData));
          }
        } catch (e) {
          localStorage.removeItem(storedKey);
        }
      }

      // If oversized buffer has remaining ops and not resetting, schedule next chunk
      if (hasRemainingOversized && !this._resettingCompanies[companyId]) {
        setTimeout(() => this.flushCompanyQuota(companyId), 500);
      }

      return true;
    } catch (e) {
      if (isQuotaErrorLike(e)) {
        activateResourceExhaustedCooldown('quota_flush');
      }
      if (this._isQuotaPermissionError(e)) {
        // Pause remote quota flush for this company for 5 minutes to prevent infinite permission-denied retry spam
        this._quotaPermissionDeniedUntil[companyId] = Date.now() + 5 * 60 * 1000;
        console.warn(`[QUOTA] Quota flush paused for ${companyId} (5m backoff due to missing permissions):`, e);
        return false;
      }
      console.warn(`[QUOTA] Failed to flush quota buffer for ${companyId}:`, e);
      // Put back in buffer on transient failure to retry next time
      if (!this._quotaBuffer[companyId]) {
        this._quotaBuffer[companyId] = { reads: 0, writes: 0, deletes: 0, hourly: {} };
      }
      this._quotaBuffer[companyId].reads += readsToSave;
      this._quotaBuffer[companyId].writes += writesToSave;
      this._quotaBuffer[companyId].deletes += deletesToSave;
      if (!this._quotaBuffer[companyId].hourly) this._quotaBuffer[companyId].hourly = {};
      Object.keys(hourlyToSave).forEach(slotK => {
        if (!this._quotaBuffer[companyId].hourly![slotK]) {
          this._quotaBuffer[companyId].hourly![slotK] = { reads: 0, writes: 0, deletes: 0 };
        }
        this._quotaBuffer[companyId].hourly![slotK].reads += hourlyToSave[slotK].reads;
        this._quotaBuffer[companyId].hourly![slotK].writes += hourlyToSave[slotK].writes;
        this._quotaBuffer[companyId].hourly![slotK].deletes += hourlyToSave[slotK].deletes;
      });
      return false;
    }
  },

  async flushCompanyQuota(companyId: string): Promise<boolean> {
    if (!companyId || companyId === 'placeholder' || companyId === 'test') return false;

    // Yield to ongoing reset so reset has complete exclusivity
    if (this._resettingCompanies && this._resettingCompanies[companyId]) {
      return false;
    }

    // If another flush is already in flight for this company, wait for it and then run pending if needed
    if (this._flushingCompanies && this._flushingCompanies[companyId]) {
      this._pendingFlushCompanies[companyId] = true;
      await this._flushingCompanies[companyId];
      if (this._pendingFlushCompanies[companyId] && !this._resettingCompanies[companyId]) {
        this._pendingFlushCompanies[companyId] = false;
        return await this.flushCompanyQuota(companyId);
      }
      return true;
    }

    const flushPromise = (async () => {
      try {
        return await this._executeCompanyFlush(companyId);
      } finally {
        this._flushingCompanies[companyId] = null;
      }
    })();

    this._flushingCompanies[companyId] = flushPromise;
    return await flushPromise;
  },

  async flushQuotaBuffer(targetCompanyId?: string): Promise<void> {
    if (this._quotaTimer) {
      clearTimeout(this._quotaTimer);
      this._quotaTimer = null;
    }

    if (targetCompanyId) {
      await this.flushCompanyQuota(targetCompanyId);
      return;
    }

    const companies = Object.keys(this._quotaBuffer);
    if (companies.length === 0) return;

    await Promise.all(companies.map(cid => this.flushCompanyQuota(cid)));
  },

  initQuotaTracking() {
    if (typeof window === 'undefined') return;
    
    // Flush on page unload or visibility hide
    const handleFlush = () => {
      this.flushQuotaBuffer();
    };
    window.addEventListener('beforeunload', handleFlush);
    window.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        handleFlush();
      }
    });

    // Recover unsaved quota from localStorage on startup
    setTimeout(async () => {
      try {
        // Remove any previously polluted synthetic keys from the old trackQuota('reads', 1) bug
        try {
          localStorage.removeItem('unsaved_quota_reads');
          localStorage.removeItem('unsaved_quota_writes');
          localStorage.removeItem('unsaved_quota_deletes');
        } catch {}

        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('unsaved_quota_')) {
            const companyId = key.replace('unsaved_quota_', '').trim();
            if (!companyId || companyId === 'placeholder' || companyId === 'test' || companyId === 'reads' || companyId === 'writes' || companyId === 'deletes') {
              continue;
            }
            const raw = localStorage.getItem(key);
            if (raw) {
              try {
                const data = JSON.parse(raw);
                const r = Number.isFinite(data?.reads) && data.reads > 0 ? Math.floor(data.reads) : 0;
                const w = Number.isFinite(data?.writes) && data.writes > 0 ? Math.floor(data.writes) : 0;
                const d = Number.isFinite(data?.deletes) && data.deletes > 0 ? Math.floor(data.deletes) : 0;
                if (r > 0 || w > 0 || d > 0) {
                  if (!this._quotaBuffer[companyId]) {
                    this._quotaBuffer[companyId] = { reads: 0, writes: 0, deletes: 0, hourly: {} };
                  }
                  this._quotaBuffer[companyId].reads += r;
                  this._quotaBuffer[companyId].writes += w;
                  this._quotaBuffer[companyId].deletes += d;
                  if (data.hourly && typeof data.hourly === 'object') {
                    if (!this._quotaBuffer[companyId].hourly) this._quotaBuffer[companyId].hourly = {};
                    Object.keys(data.hourly).forEach(sK => {
                      if (!this._isValidQuotaSlotKey(sK)) return;
                      const slot = data.hourly[sK];
                      const sr = Number.isFinite(slot?.reads) && slot.reads > 0 ? Math.floor(slot.reads) : 0;
                      const sw = Number.isFinite(slot?.writes) && slot.writes > 0 ? Math.floor(slot.writes) : 0;
                      const sd = Number.isFinite(slot?.deletes) && slot.deletes > 0 ? Math.floor(slot.deletes) : 0;
                      if (sr === 0 && sw === 0 && sd === 0) return;
                      if (!this._quotaBuffer[companyId].hourly![sK]) {
                        this._quotaBuffer[companyId].hourly![sK] = { reads: 0, writes: 0, deletes: 0 };
                      }
                      this._quotaBuffer[companyId].hourly![sK].reads += sr;
                      this._quotaBuffer[companyId].hourly![sK].writes += sw;
                      this._quotaBuffer[companyId].hourly![sK].deletes += sd;
                    });
                  }
                }
              } catch (e) {}
            }
          }
        }
        this.flushQuotaBuffer();
      } catch (err) {
        console.warn('Error in initQuotaTracking recovery:', err);
      }
    }, 1000);
  },

  canQueryNetwork: function(): boolean {
    if (isResourceExhaustedCooldownActive()) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (
      !isFounderBypass() &&
      typeof localStorage !== 'undefined' &&
      localStorage.getItem('company_quota_exceeded') === 'true'
    ) {
      return false;
    }
    return true;
  },

  updateUserProfileFields: async function(
    uid: string,
    patch: Record<string, any>
  ): Promise<{ updated: boolean; reason?: 'invalid' | 'cooldown' | 'offline' | 'quota' }> {
    if (!uid || !patch || typeof patch !== 'object') {
      return { updated: false, reason: 'invalid' };
    }
    if (isResourceExhaustedCooldownActive()) {
      triggerQuotaEvent(`users/${uid}`);
      return { updated: false, reason: 'cooldown' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { updated: false, reason: 'offline' };
    }
    if (
      !isFounderBypass() &&
      typeof localStorage !== 'undefined' &&
      localStorage.getItem('company_quota_exceeded') === 'true'
    ) {
      triggerQuotaEvent(`users/${uid}`);
      return { updated: false, reason: 'quota' };
    }
    try {
      await firestoreUpdateDoc(doc(db, 'users', uid), patch);
      if (this._usersCache && typeof this._usersCache === 'object') {
        Object.keys(this._usersCache).forEach((k) => {
          const entry = this._usersCache[k];
          if (Array.isArray(entry?.data)) {
            entry.data = entry.data.map((u: any) =>
              u?.uid === uid || u?.id === uid ? { ...u, ...patch } : u
            );
          }
        });
      }
      try {
        const raw = localStorage.getItem('cached_auth_profile');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.uid === uid) {
            localStorage.setItem('cached_auth_profile', JSON.stringify({ ...parsed, ...patch }));
          }
        }
      } catch {}
      return { updated: true };
    } catch (err: any) {
      if (isQuotaErrorLike(err)) {
        activateResourceExhaustedCooldown(`users/${uid}`);
        return { updated: false, reason: 'quota' };
      }
      throw err;
    }
  },

  getUserProfileDoc: async function(
    uid: string
  ): Promise<{ exists: boolean; data: Record<string, any> | null; blocked?: boolean; reason?: 'invalid' | 'cooldown' | 'offline' | 'quota' }> {
    if (!uid) return { exists: false, data: null, blocked: true, reason: 'invalid' };
    if (isResourceExhaustedCooldownActive()) {
      return { exists: false, data: null, blocked: true, reason: 'cooldown' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { exists: false, data: null, blocked: true, reason: 'offline' };
    }
    if (
      !isFounderBypass() &&
      typeof localStorage !== 'undefined' &&
      localStorage.getItem('company_quota_exceeded') === 'true'
    ) {
      return { exists: false, data: null, blocked: true, reason: 'quota' };
    }
    try {
      const snap = await firestoreGetDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        const data = snap.data() as Record<string, any>;
        const resolvedCompanyId =
          typeof data?.companyId === 'string' && data.companyId.trim()
            ? data.companyId.trim()
            : typeof data?.company_id === 'string' && data.company_id.trim()
              ? data.company_id.trim()
              : '';
        if (resolvedCompanyId) {
          this.trackQuota(resolvedCompanyId, 1, 0, 0);
        }
        return { exists: true, data };
      }
      return { exists: false, data: null };
    } catch (err: any) {
      if (isQuotaErrorLike(err)) {
        activateResourceExhaustedCooldown(`users/${uid}`);
        return { exists: false, data: null, blocked: true, reason: 'quota' };
      }
      throw err;
    }
  },

  clearAllCaches: function(options?: { includeSessionAndSystem?: boolean }) {
    const includeSessionAndSystem = Boolean(options?.includeSessionAndSystem);
    // 1. Reset all in-memory caches (never reset _memQuotaCooldownUntil)
    this._serialsCache = {};
    this._serialsCounterCache = {};
    this._collectionCountCache = {};
    this._ordersCache = {};
    this._machinesCache = {};
    this._ledgersCache = {};
    this._itemsCache = {};
    this._godownsCache = {};
    this._employeesCache = {};
    this._unitsCache = {};
    this._dashboardStatsCache = {};
    this._recentVouchersCache = {};
    this._ledgerGroupsCache = {};
    this._voucherTypesCache = {};
    this._stockGroupsCache = {};
    this._stockCategoriesCache = {};
    this._employeeGroupsCache = {};
    this._employeeCategoriesCache = {};
    this._attendanceTypesCache = {};
    this._usersCache = {};
    this._activityLogsCache = {};
    this._singleLedgerCache = {};
    this._singleItemCache = {};
    this._genericCollectionsCache = {};
    this._vouchersByDateRangeCache = {};
    this._vouchersByTypeCache = {};
    this._vouchersByGroupCache = {};
    this._ledgerBalanceCache = {};
    this._voucherDetailCache = {};
    this._voucherHeaderCache = {};
    this._voucherWithEntriesCache = {};
    this._ledgerMovementBeforeDateCache = {};
    this._itemStatsCache = {};
    this._itemInventoryEntriesCache = {};
    this._cashBankSummaryCache = {};
    this._voucherEntriesByDateCache = {};
    this._voucherEntriesByDateRangeCache = {};
    this._inventoryEntriesByDateCache = {};
    this._groupSummaryCache = {};
    this._notificationsCache = {};
    this._preloadedCompanies = {};
    this._userCompaniesCache = {};
    this._allUsersCache = null;
    this._subscriptionOrdersCache = {};
    this._subscriptionHistoryCache = {};
    this._searchVouchersCache = { companyId: '', data: [], timestamp: 0 };
    this._swrCache = {};
    this._menuConfigCache = null;
    this._menuConfigTimestamp = 0;
    this._subscriptionPlansCache = null;
    this._flushingCompanies = {};
    this._pendingFlushCompanies = {};
    this._resettingCompanies = {};
    this._quotaBuffer = {};
    if (this._quotaTimer) {
      clearTimeout(this._quotaTimer);
      this._quotaTimer = null;
    }

    // 1b. Clear unified L1/L2 cacheService store
    try {
      cacheService.clear();
    } catch {}

    // 2. Clear relevant localStorage caches without logging out or wiping cooldown/unsaved quota/pinned/master defaults/protected UI keys
    const basePreserveKeys = [
      'theme',
      'app_language',
      'erp_is_demo_mode',
      'erp_demo_visitor',
      'erp_demo_db',
      'erp_demo_db_initialized',
      'erp_remembered_email',
      'erp_quota_cooldown_until',
      'erp_quota_cooldown_started_at',
      'erp_quota_cooldown_reason',
      'company_quota_exceeded',
      'tallyflow_founder_master_defaults_v1',
      'tallyflow_ux_matrix_v1',
      'founder_dismissed_release_drafts_v1',
    ];
    const sessionAndSystemKeys = [
      'cached_auth_profile',
      'cached_auth_company',
      'cached_role_permissions',
      'cached_role_permissions_company_id',
      'swr_system_menu',
      'swr_system_menu_ts',
      'swr_system_config',
    ];
    const preserveKeys = includeSessionAndSystem
      ? basePreserveKeys
      : [...basePreserveKeys, ...sessionAndSystemKeys];
    const keysToRemove: string[] = [];
    
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      
      // Preserve auth, theme, language, demo, quota cooldown, unsaved quota buffer, pinned/master defaults, and protected UI preferences
      if (
        key.startsWith('firebase:') || 
        key.startsWith('firebaseui::') ||
        key.startsWith('__firebase_auth') ||
        key.startsWith('unsaved_quota_') ||
        key.startsWith('tallyflow_pinned_defaults_') ||
        key.startsWith('swr_settings_local_') ||
        key.startsWith('tallyflow_backup_history_') ||
        key.startsWith('wb_') ||
        key.startsWith('erp_demo_notes_') ||
        preserveKeys.includes(key)
      ) {
        continue;
      }
      keysToRemove.push(key);
    }
    
    keysToRemove.forEach(key => localStorage.removeItem(key));
    console.log('App caches cleared safely (cooldown, pinned defaults, and protected UI keys preserved).');
  },

  // --- DATA EXPORT ---
  exportToExcel: function(data: any[], fileName: string) {
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    XLSX.writeFile(wb, `${fileName}.xlsx`);
  }
};

// Initialize quota tracking automatically on service load
try {
  erpService.initQuotaTracking();
} catch (e) {
  console.warn('Failed to auto-initialize erpService quota tracking:', e);
}
