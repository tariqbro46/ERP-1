import { db, auth } from '../firebase';
import { ensureDate, formatToYMD, parseEntryDate, getMovementType, compareLedgerVouchers, getVoucherTypeSortPriority, compareInventorySequence, calculateBstQuotaSlot } from '../lib/utils';
import { errorService } from './errorService';
import { LATEST_VERSION } from '../data/releaseNotes';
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
  } catch (e) {}
  return "";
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
         lower.includes('/quota_reset_requests');
}

async function getDoc(docRef: any) {
  const path = getPathFromRef(docRef);
  if (!isFounderBypass() && localStorage.getItem('company_quota_exceeded') === 'true' && !isExemptFromQuotaBlock(path)) {
    try {
      return await getDocFromCache(docRef);
    } catch (cacheErr) {
      console.warn("[QUOTA] Cache read failed in over-quota mode:", cacheErr);
      return {
        exists: () => false,
        data: () => undefined,
        id: docRef.id,
        ref: docRef
      } as any;
    }
  }

  // If client is currently offline, read directly from cache
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    try {
      return await getDocFromCache(docRef);
    } catch (cacheErr) {
      return {
        exists: () => false,
        data: () => undefined,
        id: docRef.id,
        ref: docRef
      } as any;
    }
  }

  try {
    return await firestoreGetDoc(docRef);
  } catch (err: any) {
    // Graceful fallback to persistent cache on network disconnection/offline
    try {
      return await getDocFromCache(docRef);
    } catch (cacheErr) {
      return {
        exists: () => false,
        data: () => undefined,
        id: docRef.id,
        ref: docRef
      } as any;
    }
  }
}

async function getDocs(queryRef: any) {
  const path = getPathFromRef(queryRef);
  if (!isFounderBypass() && localStorage.getItem('company_quota_exceeded') === 'true' && !isExemptFromQuotaBlock(path)) {
    try {
      return await getDocsFromCache(queryRef);
    } catch (cacheErr) {
      console.warn("[QUOTA] Cache query failed in over-quota mode:", cacheErr);
      return {
        docs: [],
        empty: true,
        size: 0,
        forEach: (callback: any) => {}
      } as any;
    }
  }

  // If client is currently offline, read directly from cache
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    try {
      return await getDocsFromCache(queryRef);
    } catch (cacheErr) {
      return {
        docs: [],
        empty: true,
        size: 0,
        forEach: (callback: any) => {}
      } as any;
    }
  }

  try {
    return await firestoreGetDocs(queryRef);
  } catch (err: any) {
    // Graceful fallback to persistent cache on network disconnection/offline
    try {
      return await getDocsFromCache(queryRef);
    } catch (cacheErr) {
      return {
        docs: [],
        empty: true,
        size: 0,
        forEach: (callback: any) => {}
      } as any;
    }
  }
}

async function getCountFromServer(queryRef: any) {
  const path = getPathFromRef(queryRef);
  if (!isFounderBypass() && localStorage.getItem('company_quota_exceeded') === 'true' && !isExemptFromQuotaBlock(path)) {
    triggerQuotaEvent(path);
    console.log("[QUOTA] getCountFromServer bypass when over-quota:", path);
    return {
      data: () => ({ count: 0 })
    } as any;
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
  } catch (err) {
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
      if (profile?.email?.toLowerCase() === 'sapientman46@gmail.com' || profile?.role === 'Founder' || profile?.isSuperAdmin) {
        return true;
      }
    }
  } catch (e) {}
  return false;
}

async function addDoc(colRef: any, data: any) {
  const path = getPathFromRef(colRef);
  if (!isFounderBypass() && localStorage.getItem('company_quota_exceeded') === 'true' && !isExemptFromQuotaBlock(path)) {
    triggerQuotaEvent(path);
    const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
    (error as any).code = 'permission-denied';
    throw error;
  }
  return await firestoreAddDoc(colRef, data);
}

async function updateDoc(docRef: any, data: any) {
  const path = getPathFromRef(docRef);
  if (!isFounderBypass() && localStorage.getItem('company_quota_exceeded') === 'true' && !isExemptFromQuotaBlock(path)) {
    triggerQuotaEvent(path);
    const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
    (error as any).code = 'permission-denied';
    throw error;
  }
  return await firestoreUpdateDoc(docRef, data);
}

async function deleteDoc(docRef: any) {
  const path = getPathFromRef(docRef);
  if (!isFounderBypass() && localStorage.getItem('company_quota_exceeded') === 'true' && !isExemptFromQuotaBlock(path)) {
    triggerQuotaEvent(path);
    const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
    (error as any).code = 'permission-denied';
    throw error;
  }
  return await firestoreDeleteDoc(docRef);
}

async function setDoc(docRef: any, data: any, options?: any) {
  const path = getPathFromRef(docRef);
  if (!isFounderBypass() && localStorage.getItem('company_quota_exceeded') === 'true' && !isExemptFromQuotaBlock(path)) {
    triggerQuotaEvent(path);
    const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
    (error as any).code = 'permission-denied';
    throw error;
  }
  return await firestoreSetDoc(docRef, data, options);
}

async function runTransaction<T>(dbRef: any, updateFunction: (transaction: any) => Promise<T>): Promise<T> {
  if (!isFounderBypass() && localStorage.getItem('company_quota_exceeded') === 'true') {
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
            (error as any).code = 'permission-denied';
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
            (error as any).code = 'permission-denied';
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
            (error as any).code = 'permission-denied';
            throw error;
          }
          transaction.delete(docRef);
          return wrappedTransaction;
        }
      };
      return await updateFunction(wrappedTransaction);
    });
  }
  return await firestoreRunTransaction(dbRef, updateFunction);
}

function writeBatch(dbRef: any) {
  const batch = firestoreWriteBatch(dbRef);
  if (!isFounderBypass() && localStorage.getItem('company_quota_exceeded') === 'true') {
    return {
      set: (docRef: any, data: any, options?: any) => {
        const path = getPathFromRef(docRef);
        if (!isExemptFromQuotaBlock(path)) {
          triggerQuotaEvent(path);
          const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
          (error as any).code = 'permission-denied';
          throw error;
        }
        batch.set(docRef, data, options);
      },
      update: (docRef: any, data: any) => {
        const path = getPathFromRef(docRef);
        if (!isExemptFromQuotaBlock(path)) {
          triggerQuotaEvent(path);
          const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
          (error as any).code = 'permission-denied';
          throw error;
        }
        batch.update(docRef, data);
      },
      delete: (docRef: any) => {
        const path = getPathFromRef(docRef);
        if (!isExemptFromQuotaBlock(path)) {
          triggerQuotaEvent(path);
          const error = new Error(`Database quota exceeded. Write operations are disabled until your quota resets. (Path: ${path})`);
          (error as any).code = 'permission-denied';
          throw error;
        }
        batch.delete(docRef);
      },
      commit: async () => {
        return await batch.commit();
      }
    } as any;
  }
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
  SerialNumber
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
  const errMsg = error instanceof Error ? error.message : String(error);
  if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('resource_exhausted') || errMsg.toLowerCase().includes('resource-exhausted')) {
    triggerQuotaEvent(path || 'unknown');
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
  
  // Persist error to Firestore for founder visibility - wrap in try-catch to avoid blocking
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
    console.error('Failed to log error to Firestore:', logErr);
  }

  console.error('Firestore Error: ', JSON.stringify(errInfo));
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
    localStorage.setItem('erp_demo_db', JSON.stringify(dataObj));
  },

  _demoCreate(colName: string, docData: any) {
    const list = this._getDemoData(colName);
    const newDoc = {
      ...docData,
      id: 'demo_' + colName + '_' + Date.now() + Math.random().toString(36).substring(2, 7),
      createdAt: new Date().toISOString()
    };
    list.push(newDoc);
    this._saveDemoData(colName, list);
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
    }
    return list[index];
  },

  _demoDelete(colName: string, id: string) {
    const list = this._getDemoData(colName);
    const filtered = list.filter((x: any) => x.id !== id);
    this._saveDemoData(colName, filtered);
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
      localStorage.setItem('erp_demo_db', JSON.stringify(demoDb));
      localStorage.setItem('erp_demo_db_initialized', 'true');
    }
  },

  // Caching mechanism for voucher serials and common collections to significantly reduce reads
  _serialsCache: {} as Record<string, { data: Record<string, number>, timestamp: number }>,
  _serialsCounterCache: {} as Record<string, { lastSerial: number, timestamp: number }>,
  _collectionCountCache: {} as Record<string, { count: number, timestamp: number }>,
  _ordersCache: {} as Record<string, { data: any[], timestamp: number }>,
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
  _voucherWithEntriesCache: {} as Record<string, { data: any[], timestamp: number }>,
  _ledgerMovementBeforeDateCache: {} as Record<string, { data: number, timestamp: number }>,
  _itemStatsCache: {} as Record<string, { data: any, timestamp: number }>,
  _itemInventoryEntriesCache: {} as Record<string, { data: any[], timestamp: number }>,

  _updateCachedCollection(colName: string, companyId: string, item: any, op: 'add' | 'update' | 'delete') {
    if (!companyId) return;
    try {
      const cacheKey = `${colName}_${companyId}`;
      let data: any[] = [];
      const cachedStr = localStorage.getItem(`col_cache_${cacheKey}`);
      if (cachedStr) {
        const parsed = JSON.parse(cachedStr);
        if (parsed && Array.isArray(parsed.data)) {
          data = parsed.data;
        }
      }
      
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

      const timestamp = Date.now();
      localStorage.setItem(`col_cache_${cacheKey}`, JSON.stringify({ data, timestamp }));

      // Update in-memory caches as well
      if (colName === 'ledgers') this._ledgersCache[companyId] = { data, timestamp };
      else if (colName === 'items') this._itemsCache[companyId] = { data, timestamp };
      else if (colName === 'godowns') this._godownsCache[companyId] = { data, timestamp };
      else if (colName === 'employees') this._employeesCache[companyId] = { data, timestamp };
      else if (colName === 'units') this._unitsCache[companyId] = { data, timestamp };
      else if (colName === 'ledger_groups') this._ledgerGroupsCache[companyId] = { data, timestamp };
      else if (colName === 'voucher_types') this._voucherTypesCache[companyId] = { data, timestamp };
      else if (colName === 'stock_groups') this._stockGroupsCache[companyId] = { data, timestamp };
      else if (colName === 'stock_categories') this._stockCategoriesCache[companyId] = { data, timestamp };
      else if (colName === 'employee_groups') this._employeeGroupsCache[companyId] = { data, timestamp };
      else {
        this._genericCollectionsCache[cacheKey] = { data, timestamp };
      }
    } catch (e) {
      console.warn('Error updating cached collection:', e);
    }
  },

  _replaceCachedSubCollection(colName: string, companyId: string, voucherId: string, newEntries: any[]) {
    if (!companyId) return;
    try {
      const cacheKey = `${colName}_${companyId}`;
      let data: any[] = [];
      const cachedStr = localStorage.getItem(`col_cache_${cacheKey}`);
      if (cachedStr) {
        const parsed = JSON.parse(cachedStr);
        if (parsed && Array.isArray(parsed.data)) {
          data = parsed.data;
        }
      }
      
      data = data.filter((item: any) => item.voucher_id !== voucherId);
      const cleanNewEntries = (newEntries || []).map((e: any, idx: number) => ({
        ...e,
        voucher_id: e.voucher_id || voucherId,
        id: e.id || (`${voucherId}_${idx}`)
      }));
      data.push(...cleanNewEntries);
      
      const timestamp = Date.now();
      localStorage.setItem(`col_cache_${cacheKey}`, JSON.stringify({ data, timestamp }));
      this._genericCollectionsCache[cacheKey] = { data, timestamp };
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
    this._singleLedgerCache = {};
    try {
      localStorage.removeItem(`col_cache_ledgers_${companyId}`);
    } catch (e) {}
  },

  invalidateItemsCache(companyId: string) {
    if (!companyId) return;
    this._itemsCache[companyId] = { data: [], timestamp: 0 };
    this._singleItemCache = {};
    try {
      localStorage.removeItem(`col_cache_items_${companyId}`);
    } catch (e) {}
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
    this._godownsCache[companyId] = { data: [], timestamp: 0 };
    this._employeesCache[companyId] = { data: [], timestamp: 0 };
    this._unitsCache[companyId] = { data: [], timestamp: 0 };
    this._usersCache[companyId] = { data: [], timestamp: 0 };
    this._dashboardStatsCache = {};
    this._recentVouchersCache = {};
    this._ledgerBalanceCache = {};
    this._voucherDetailCache = {};
    this._singleLedgerCache = {};
    this._singleItemCache = {};
    this._voucherWithEntriesCache = {};
    this._ledgerMovementBeforeDateCache = {};
    if (this._searchVouchersCache.companyId === companyId) {
      this._searchVouchersCache = { companyId: '', data: [], timestamp: 0 };
    }
    this._vouchersByDateRangeCache = {};
    this._vouchersByTypeCache = {};
    this._vouchersByGroupCache = {};

    const suffix = `_${companyId}`;
    Object.keys(this._genericCollectionsCache).forEach(key => {
      if (key.endsWith(suffix)) {
        delete this._genericCollectionsCache[key];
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

    // Clear collection localstorage caches
    const collectionsToClear = [
      'ledgers', 'items', 'godowns', 'employees', 'units', 
      'ledger_groups', 'voucher_types', 'stock_groups', 
      'stock_categories', 'employee_groups'
    ];
    collectionsToClear.forEach(col => {
      try {
        localStorage.removeItem(`col_cache_${col}_${companyId}`);
      } catch (e) {}
    });
  },

  _patchCachesOnCreate(companyId: string, voucher: any, entries: any[], inventoryEntries: any[]) {
    if (!companyId) return;

    // 1. Update in-memory & localstorage ledgers cache
    const ledgersCache = this._ledgersCache[companyId];
    if (ledgersCache && Array.isArray(ledgersCache.data)) {
      ledgersCache.data = ledgersCache.data.map((l: any) => {
        const entry = entries?.find((e: any) => e.ledger_id === l.id);
        if (entry) {
          const balanceChange = (entry.debit || 0) - (entry.credit || 0);
          return { ...l, current_balance: (l.current_balance || 0) + balanceChange };
        }
        return l;
      });
      try {
        localStorage.setItem(`col_cache_ledgers_${companyId}`, JSON.stringify(ledgersCache));
      } catch (e) {}
    }

    // 2. Update in-memory & localstorage items cache
    const itemsCache = this._itemsCache[companyId];
    if (itemsCache && Array.isArray(itemsCache.data)) {
      itemsCache.data = itemsCache.data.map((item: any) => {
        const invEntry = inventoryEntries?.find((i: any) => i.item_id === item.id);
        if (invEntry) {
          const vTypeLower = (voucher.v_type || '').toLowerCase();
          let isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower) || 
                         ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((invEntry.entry_type || '').toLowerCase()) ||
                         ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((invEntry.m_type || '').toLowerCase());

          const totalEntryQty = (Number(invEntry.qty) || 0) + (Number(invEntry.free_qty) || 0);
          const stockChange = isOutward ? -totalEntryQty : totalEntryQty;
          return { ...item, current_stock: (item.current_stock || 0) + stockChange };
        }
        return item;
      });
      try {
        localStorage.setItem(`col_cache_items_${companyId}`, JSON.stringify(itemsCache));
      } catch (e) {}
    }

    // 3. Add/Update in voucherDetailCache
    this._voucherDetailCache[voucher.id] = {
      data: {
        ...voucher,
        entries,
        inventory: inventoryEntries
      },
      timestamp: Date.now()
    };

    // 4. Insert into appropriate positions of the voucherWithEntriesCache lists
    for (const key of Object.keys(this._voucherWithEntriesCache)) {
      if (key.startsWith(companyId)) {
        const parts = key.split('_');
        if (parts.length >= 4) {
          const ledgerId = parts[1];
          const startDate = parts[2];
          const endDate = parts[3];

          const hasLedger = entries.some(e => e.ledger_id === ledgerId);
          const inRange = voucher.v_date >= startDate && voucher.v_date <= endDate;

          if (hasLedger && inRange) {
            const cached = this._voucherWithEntriesCache[key];
            if (cached && Array.isArray(cached.data)) {
              const fullVoucher = {
                ...voucher,
                voucher_entries: entries,
                inventory: inventoryEntries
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
    }

    // 5. Adjust ledgerMovementBeforeDateCache
    for (const key of Object.keys(this._ledgerMovementBeforeDateCache)) {
      if (key.startsWith(companyId)) {
        const parts = key.split('_');
        if (parts.length >= 3) {
          const ledgerId = parts[1];
          const date = parts[2];
          if (voucher.v_date < date) {
            const entry = entries?.find((e: any) => e.ledger_id === ledgerId);
            if (entry) {
              const prevMovement = this._ledgerMovementBeforeDateCache[key].data;
              const movementChange = (entry.debit || 0) - (entry.credit || 0);
              this._ledgerMovementBeforeDateCache[key].data = prevMovement + movementChange;
            }
          }
        }
      }
    }

    // 6. Update search and recent vouchers cached arrays
    if (this._searchVouchersCache.companyId === companyId) {
      const idx = this._searchVouchersCache.data.findIndex((v: any) => v.id === voucher.id);
      if (idx === -1) {
        this._searchVouchersCache.data.unshift(voucher);
      } else {
        this._searchVouchersCache.data[idx] = voucher;
      }
    }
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
    entries.forEach(e => this._updateCachedCollection('voucher_entries', companyId, e, 'add'));
    inventoryEntries.forEach(i => this._updateCachedCollection('inventory_entries', companyId, i, 'add'));

    // 8. Delete cache entries for item stats & inventory entries so they dynamically recalculate accurate stats
    if (inventoryEntries && inventoryEntries.length > 0) {
      inventoryEntries.forEach(i => {
        if (i.item_id) {
          delete this._itemStatsCache[`${companyId}_${i.item_id}`];
          delete this._itemInventoryEntriesCache[`${companyId}_${i.item_id}`];
          try {
            localStorage.removeItem(`item_inv_entries_${companyId}_${i.item_id}`);
          } catch (e) {}
        }
      });
    }
  },

  _patchCachesOnUpdate(companyId: string, id: string, oldVoucher: any, newVoucher: any, newEntries: any[], newInventory: any[]) {
    if (!companyId) return;

    // 1. Update in-memory & localstorage ledgers cache
    const ledgersCache = this._ledgersCache[companyId];
    if (ledgersCache && Array.isArray(ledgersCache.data)) {
      ledgersCache.data = ledgersCache.data.map((l: any) => {
        const oldEntry = oldVoucher.entries?.find((e: any) => e.ledger_id === l.id);
        const newEntry = newEntries?.find((e: any) => e.ledger_id === l.id);
        
        let balanceChange = 0;
        if (oldEntry) {
          balanceChange += (oldEntry.credit || 0) - (oldEntry.debit || 0);
        }
        if (newEntry) {
          balanceChange += (newEntry.debit || 0) - (newEntry.credit || 0);
        }

        if (balanceChange !== 0) {
          return { ...l, current_balance: (l.current_balance || 0) + balanceChange };
        }
        return l;
      });
      try {
        localStorage.setItem(`col_cache_ledgers_${companyId}`, JSON.stringify(ledgersCache));
      } catch (e) {}
    }

    // 2. Update in-memory & localstorage items cache
    const itemsCache = this._itemsCache[companyId];
    if (itemsCache && Array.isArray(itemsCache.data)) {
      itemsCache.data = itemsCache.data.map((item: any) => {
        const oldInvEntry = oldVoucher.inventory?.find((i: any) => i.item_id === item.id);
        const newInvEntry = newInventory?.find((i: any) => i.item_id === item.id);
        
        let stockChange = 0;
        if (oldInvEntry) {
          const vTypeLower = (oldVoucher.v_type || '').toLowerCase();
          let isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower) || 
                         ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((oldInvEntry.entry_type || '').toLowerCase()) ||
                         ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((oldInvEntry.m_type || '').toLowerCase());
          const totalQty = (oldInvEntry.qty || 0) + (oldInvEntry.free_qty || 0);
          stockChange += isOutward ? totalQty : -totalQty;
        }

        if (newInvEntry) {
          const vTypeLower = (newVoucher.v_type || '').toLowerCase();
          let isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower) || 
                         ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((newInvEntry.entry_type || '').toLowerCase()) ||
                         ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((newInvEntry.m_type || '').toLowerCase());
          const totalQty = (newInvEntry.qty || 0) + (newInvEntry.free_qty || 0);
          stockChange += isOutward ? -totalQty : totalQty;
        }

        if (stockChange !== 0) {
          return { ...item, current_stock: (item.current_stock || 0) + stockChange };
        }
        return item;
      });
      try {
        localStorage.setItem(`col_cache_items_${companyId}`, JSON.stringify(itemsCache));
      } catch (e) {}
    }

    // 3. Update in voucherDetailCache
    this._voucherDetailCache[id] = {
      data: {
        ...newVoucher,
        entries: newEntries,
        inventory: newInventory
      },
      timestamp: Date.now()
    };

    // 4. Update in voucherWithEntriesCache
    for (const key of Object.keys(this._voucherWithEntriesCache)) {
      if (key.startsWith(companyId)) {
        const parts = key.split('_');
        if (parts.length >= 4) {
          const ledgerId = parts[1];
          const startDate = parts[2];
          const endDate = parts[3];

          const hasLedger = newEntries.some(e => e.ledger_id === ledgerId);
          const inRange = newVoucher.v_date >= startDate && newVoucher.v_date <= endDate;

          const cached = this._voucherWithEntriesCache[key];
          if (cached && Array.isArray(cached.data)) {
            let filtered = cached.data.filter((v: any) => v.id !== id);

            if (hasLedger && inRange) {
              const fullVoucher = {
                ...newVoucher,
                voucher_entries: newEntries,
                inventory: newInventory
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
    }

    // 5. Adjust ledgerMovementBeforeDateCache
    for (const key of Object.keys(this._ledgerMovementBeforeDateCache)) {
      if (key.startsWith(companyId)) {
        const parts = key.split('_');
        if (parts.length >= 3) {
          const ledgerId = parts[1];
          const date = parts[2];

          let adjustment = 0;
          if (oldVoucher.v_date < date) {
            const oldEntry = oldVoucher.entries?.find((e: any) => e.ledger_id === ledgerId);
            if (oldEntry) {
              adjustment -= (oldEntry.debit || 0) - (oldEntry.credit || 0);
            }
          }
          if (newVoucher.v_date < date) {
            const newEntry = newEntries?.find((e: any) => e.ledger_id === ledgerId);
            if (newEntry) {
              adjustment += (newEntry.debit || 0) - (newEntry.credit || 0);
            }
          }

          if (adjustment !== 0) {
            this._ledgerMovementBeforeDateCache[key].data += adjustment;
          }
        }
      }
    }

    // 6. Update search and recent vouchers cached arrays
    if (this._searchVouchersCache.companyId === companyId) {
      this._searchVouchersCache.data = this._searchVouchersCache.data.map((v: any) => v.id === id ? newVoucher : v);
    }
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
    this._replaceCachedSubCollection('voucher_entries', companyId, id, newEntries);
    this._replaceCachedSubCollection('inventory_entries', companyId, id, newInventory || []);

    // 8. Delete cache entries for item stats & inventory entries so they dynamically recalculate
    const oldItemIds = oldVoucher.inventory?.map((i: any) => i.item_id).filter(Boolean) || [];
    const newItemIds = newInventory?.map(i => i.item_id).filter(Boolean) || [];
    const allItemIds = Array.from(new Set([...oldItemIds, ...newItemIds]));
    allItemIds.forEach(itemId => {
      delete this._itemStatsCache[`${companyId}_${itemId}`];
      delete this._itemInventoryEntriesCache[`${companyId}_${itemId}`];
      try {
        localStorage.removeItem(`item_inv_entries_${companyId}_${itemId}`);
      } catch (e) {}
    });
  },

  _patchCachesOnDelete(companyId: string, id: string, voucher: any) {
    if (!companyId) return;

    // Remove from ledgers cache
    const ledgersCache = this._ledgersCache[companyId];
    if (ledgersCache && Array.isArray(ledgersCache.data)) {
      ledgersCache.data = ledgersCache.data.map((l: any) => {
        const entry = voucher.entries?.find((e: any) => e.ledger_id === l.id);
        if (entry) {
          const balanceChange = (entry.credit || 0) - (entry.debit || 0);
          return { ...l, current_balance: (l.current_balance || 0) + balanceChange };
        }
        return l;
      });
      try {
        localStorage.setItem(`col_cache_ledgers_${companyId}`, JSON.stringify(ledgersCache));
      } catch (e) {}
    }

    // Remove from items cache
    const itemsCache = this._itemsCache[companyId];
    if (itemsCache && Array.isArray(itemsCache.data)) {
      itemsCache.data = itemsCache.data.map((item: any) => {
        const invEntry = voucher.inventory?.find((i: any) => i.item_id === item.id);
        if (invEntry) {
          const totalQty = (invEntry.qty || 0) + (invEntry.free_qty || 0);
          const stockChange = invEntry.movement_type === 'Inward' ? -totalQty : totalQty;
          return { ...item, current_stock: (item.current_stock || 0) + stockChange };
        }
        return item;
      });
      try {
        localStorage.setItem(`col_cache_items_${companyId}`, JSON.stringify(itemsCache));
      } catch (e) {}
    }

    delete this._voucherDetailCache[id];

    for (const key of Object.keys(this._voucherWithEntriesCache)) {
      if (key.startsWith(companyId)) {
        const cached = this._voucherWithEntriesCache[key];
        if (cached && Array.isArray(cached.data)) {
          cached.data = cached.data.filter((v: any) => v.id !== id);
        }
      }
    }

    for (const key of Object.keys(this._ledgerMovementBeforeDateCache)) {
      if (key.startsWith(companyId)) {
        const parts = key.split('_');
        if (parts.length >= 3) {
          const ledgerId = parts[1];
          const date = parts[2];
          if (voucher.v_date < date) {
            const entry = voucher.entries?.find((e: any) => e.ledger_id === ledgerId);
            if (entry) {
              const prevMovement = this._ledgerMovementBeforeDateCache[key].data;
              const movementChange = (entry.debit || 0) - (entry.credit || 0);
              this._ledgerMovementBeforeDateCache[key].data = prevMovement - movementChange;
            }
          }
        }
      }
    }

    if (this._searchVouchersCache.companyId === companyId) {
      this._searchVouchersCache.data = this._searchVouchersCache.data.filter((v: any) => v.id !== id);
    }
    for (const key of Object.keys(this._recentVouchersCache)) {
      if (key.startsWith(companyId)) {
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
    const itemIds = voucher.inventory?.map((i: any) => i.item_id).filter(Boolean) || [];
    itemIds.forEach((itemId: string) => {
      delete this._itemStatsCache[`${companyId}_${itemId}`];
      delete this._itemInventoryEntriesCache[`${companyId}_${itemId}`];
      try {
        localStorage.removeItem(`item_inv_entries_${companyId}_${itemId}`);
      } catch (e) {}
    });
  },

  _pendingRequests: {} as Record<string, Promise<any>>,

  // Browser Client/Session Cache for zero-flash transitions (SWR style)
  _swrCache: {} as Record<string, any>,

  getCachedData: function(key: string, companyId: string): any {
    if (!companyId) return null;
    const cacheKey = `${key}_${companyId}`;
    if (this._swrCache[cacheKey]) {
      return this._swrCache[cacheKey];
    }
    try {
      const persisted = localStorage.getItem(`swr_${cacheKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        this._swrCache[cacheKey] = parsed;
        return parsed;
      }
    } catch (e) {}
    return null;
  },

  setCachedData: function(key: string, companyId: string, data: any) {
    if (!companyId) return;
    const cacheKey = `${key}_${companyId}`;
    this._swrCache[cacheKey] = data;
    try {
      localStorage.setItem(`swr_${cacheKey}`, JSON.stringify(data));
    } catch (e) {}
  },

  hasCache: function(key: string, companyId: string): boolean {
    if (!companyId) return false;
    const cacheKey = `${key}_${companyId}`;
    if (this._swrCache[cacheKey]) return true;
    try {
      const persisted = localStorage.getItem(`swr_${cacheKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        this._swrCache[cacheKey] = parsed;
        return true;
      }
    } catch (e) {}
    return false;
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
    // Use the appropriate cache based on collection name
    let cache: any = null;
    if (colName === 'ledgers') cache = (this as any)._ledgersCache[companyId];
    else if (colName === 'items') cache = (this as any)._itemsCache[companyId];
    else if (colName === 'godowns') cache = (this as any)._godownsCache[companyId];
    else if (colName === 'employees') cache = (this as any)._employeesCache[companyId];
    else if (colName === 'units') cache = (this as any)._unitsCache[companyId];
    else if (colName === 'ledger_groups') cache = (this as any)._ledgerGroupsCache[companyId];
    else if (colName === 'voucher_types') cache = (this as any)._voucherTypesCache[companyId];
    else if (colName === 'stock_groups') cache = (this as any)._stockGroupsCache[companyId];
    else if (colName === 'stock_categories') cache = (this as any)._stockCategoriesCache[companyId];
    else if (colName === 'employee_groups') cache = (this as any)._employeeGroupsCache[companyId];
    else {
      cache = (this as any)._genericCollectionsCache[cacheKey];
    }

    if (!forceRefresh && cache && Array.isArray(cache.data)) {
      return cache.data;
    }

    // Try hydrating from localStorage if memory cache is stale/empty to avoid fetching from server
    if (!forceRefresh) {
      try {
        const item = localStorage.getItem(`col_cache_${cacheKey}`);
        if (item) {
          const parsed = JSON.parse(item);
          if (parsed && Array.isArray(parsed.data)) {
            // Self-healing: if cached collection was truncated by the 300 bug, or contains corrupted inventory entries without voucher_id or date, bypass it and fetch complete data
            const wasTruncatedBug = ['vouchers', 'voucher_entries', 'inventory_entries'].includes(colName) && parsed.data.length === 300;
            const hasCorruptedEntries = colName === 'inventory_entries' && parsed.data.some((d: any) => !d.voucher_id || !d.date);
            if (!wasTruncatedBug && !hasCorruptedEntries) {
              const data = parsed.data;
              if (colName === 'ledgers') (this as any)._ledgersCache[companyId] = { data, timestamp: parsed.timestamp || now };
              else if (colName === 'items') (this as any)._itemsCache[companyId] = { data, timestamp: parsed.timestamp || now };
              else if (colName === 'godowns') (this as any)._godownsCache[companyId] = { data, timestamp: parsed.timestamp || now };
              else if (colName === 'employees') (this as any)._employeesCache[companyId] = { data, timestamp: parsed.timestamp || now };
              else if (colName === 'units') (this as any)._unitsCache[companyId] = { data, timestamp: parsed.timestamp || now };
              else if (colName === 'ledger_groups') (this as any)._ledgerGroupsCache[companyId] = { data, timestamp: parsed.timestamp || now };
              else if (colName === 'voucher_types') (this as any)._voucherTypesCache[companyId] = { data, timestamp: parsed.timestamp || now };
              else if (colName === 'stock_groups') (this as any)._stockGroupsCache[companyId] = { data, timestamp: parsed.timestamp || now };
              else if (colName === 'stock_categories') (this as any)._stockCategoriesCache[companyId] = { data, timestamp: parsed.timestamp || now };
              else if (colName === 'employee_groups') (this as any)._employeeGroupsCache[companyId] = { data, timestamp: parsed.timestamp || now };
              else {
                (this as any)._genericCollectionsCache[cacheKey] = { data, timestamp: parsed.timestamp || now };
              }
              return data;
            }
          }
        }
      } catch (err) {
        console.warn('Error reviving collection cache:', err);
      }
    }

    const fetchPromise = (async () => {
      try {
        const effectiveLimit = limitCount || 10000;
        const q = query(
          collection(db, colName), 
          where('companyId', '==', companyId),
          limit(effectiveLimit)
        );
        const snapshot = await getDocs(q);
        
        // Track real-time reads in database quota
        this.trackQuota(companyId, snapshot.size || 1, 0);

        const data = snapshot.docs.map(doc => ({ ...(doc.data() as any), id: doc.id } as unknown as T));
        
        // Update specific cache if applicable
        if (colName === 'ledgers') {
          (this as any)._ledgersCache[companyId] = { data: data as any, timestamp: now };
          (this as any)._genericCollectionsCache[cacheKey] = { data: data as any, timestamp: now };
        }
        else if (colName === 'items') (this as any)._itemsCache[companyId] = { data: data as any, timestamp: now };
        else if (colName === 'godowns') (this as any)._godownsCache[companyId] = { data: data as any, timestamp: now };
        else if (colName === 'employees') (this as any)._employeesCache[companyId] = { data: data as any, timestamp: now };
        else if (colName === 'units') (this as any)._unitsCache[companyId] = { data: data as any, timestamp: now };
        else if (colName === 'ledger_groups') (this as any)._ledgerGroupsCache[companyId] = { data: data as any, timestamp: now };
        else if (colName === 'voucher_types') (this as any)._voucherTypesCache[companyId] = { data: data as any, timestamp: now };
        else if (colName === 'stock_groups') (this as any)._stockGroupsCache[companyId] = { data: data as any, timestamp: now };
        else if (colName === 'stock_categories') (this as any)._stockCategoriesCache[companyId] = { data: data as any, timestamp: now };
        else if (colName === 'employee_groups') (this as any)._employeeGroupsCache[companyId] = { data: data as any, timestamp: now };
        else {
          (this as any)._genericCollectionsCache[cacheKey] = { data: data as any, timestamp: now };
        }

        // Cache persistent copy in localStorage for high-performance zero-fetch reloads
        try {
          localStorage.setItem(`col_cache_${cacheKey}`, JSON.stringify({ data, timestamp: now }));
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
    try {
      const collections = [
        'ledgers',
        'items',
        'godowns',
        'units',
        'ledger_groups',
        'voucher_types',
        'stock_groups',
        'stock_categories',
        'employees',
        'employee_groups'
      ];
      // Fetch in parallel to warm up in-memory & localStorage caches for offline usage
      await Promise.allSettled(collections.map(col => this.getCollection(col, companyId)));
    } catch (e) {
      console.warn("Background preload error:", e);
    }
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
        for (const inv of inventoryEntries) {
          const invId = 'demo_inv_' + Date.now() + Math.random().toString(36).substring(2, 7);
          const vTypeLower = vType.toLowerCase();
          const isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower);
          const totalEntryQty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
          const qtyChange = isOutward ? -totalEntryQty : totalEntryQty;

          demoInventory.push({
            ...inv,
            id: invId,
            voucher_id: vId,
            v_type: vType,
            companyId,
            date: vData.v_date,
            created_at: new Date().toISOString(),
            movement_type: isOutward ? 'Outward' : 'Inward',
            m_type: isOutward ? 'Outward' : 'Inward',
            entry_type: inv.entry_type || (isOutward ? 'Outward' : 'Inward')
          });

          if (inv.item_id) {
            const itemIndex = demoItems.findIndex((i: any) => i.id === inv.item_id);
            if (itemIndex !== -1) {
              demoItems[itemIndex] = {
                ...demoItems[itemIndex],
                current_stock: (Number(demoItems[itemIndex].current_stock) || 0) + qtyChange
              };
            }
          }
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

        for (const entry of entries) {
          const eRef = doc(collection(db, 'voucher_entries'));
          batch.set(eRef, cleanData({
            ...entry,
            voucher_id: vRef.id,
            companyId,
            date: vDateYMD,
            created_at: serverTimestamp()
          }));

          if (entry.ledger_id) {
            const lRef = doc(db, 'ledgers', entry.ledger_id);
            const balanceChange = (entry.debit || 0) - (entry.credit || 0);
            batch.update(lRef, { current_balance: increment(balanceChange) });
          }
        }

        if (inventoryEntries && inventoryEntries.length > 0) {
          for (const inv of inventoryEntries) {
            const invRef = doc(collection(db, 'inventory_entries'));
            const vTypeLower = vType.toLowerCase();
            let isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower) || 
                           ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((inv.entry_type || '').toLowerCase()) ||
                           ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((inv.m_type || '').toLowerCase()) ||
                           ['outward', 'out'].includes((inv.type || '').toLowerCase());

            const totalEntryQty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
            let qtyChange = isOutward ? -totalEntryQty : totalEntryQty;
            let finalInvData = {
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

            batch.set(invRef, cleanData(finalInvData));

            if (inv.item_id) {
              const iRef = doc(db, 'items', inv.item_id);
              if (vType.toLowerCase() === 'physical stock' && !inv.godown_id) {
                batch.update(iRef, { current_stock: Number(inv.qty) || 0 });
              } else {
                batch.update(iRef, { current_stock: increment(qtyChange) });
              }

              if (inv.godown_id) {
                const gsRef = doc(db, 'godown_stock', `${inv.godown_id}_${inv.item_id}`);
                if (vType.toLowerCase() === 'physical stock') {
                  batch.set(gsRef, {
                    godown_id: inv.godown_id,
                    item_id: inv.item_id,
                    companyId,
                    current_stock: Number(inv.qty) || 0,
                    updatedAt: serverTimestamp()
                  }, { merge: true });
                } else {
                  batch.set(gsRef, {
                    godown_id: inv.godown_id,
                    item_id: inv.item_id,
                    companyId,
                    current_stock: increment(qtyChange),
                    updatedAt: serverTimestamp()
                  }, { merge: true });
                }
              }
            }
          }
        }

        batch.set(counterRef, {
          lastSerial: nextSerial,
          vType,
          companyId,
          updatedAt: serverTimestamp()
        }, { merge: true });

        await batch.commit();
        return { success: true, id: vRef.id, serial_no: nextSerial, v_date: vDateYMD, itemIds: Array.from(new Set(inventoryEntries?.map(i => i.item_id).filter(Boolean) || [])) };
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

            if (vType.toLowerCase() === 'physical stock' && inventoryEntries && inventoryEntries.length > 0) {
              for (const inv of inventoryEntries) {
                if (inv.item_id) {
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

            // 3. Create Accounting Entries
            const vDateYMD = formatToYMD(voucher.v_date);
            for (const entry of entries) {
              const eRef = doc(collection(db, 'voucher_entries'));
              transaction.set(eRef, cleanData({
                ...entry,
                voucher_id: vRef.id,
                companyId,
                date: vDateYMD,
                created_at: serverTimestamp()
              }));

              // Update Ledger Balance
              if (entry.ledger_id) {
                const lRef = doc(db, 'ledgers', entry.ledger_id);
                const balanceChange = (entry.debit || 0) - (entry.credit || 0);
                transaction.update(lRef, { current_balance: increment(balanceChange) });
              }
            }

            // 4. Create Inventory Entries
            if (inventoryEntries && inventoryEntries.length > 0) {
              for (const inv of inventoryEntries) {
                const invRef = doc(collection(db, 'inventory_entries'));
                
                // Special handling for movement type
                const vTypeLower = vType.toLowerCase();
                let isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower) || 
                               ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((inv.entry_type || '').toLowerCase()) ||
                               ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((inv.m_type || '').toLowerCase()) ||
                               ['outward', 'out'].includes((inv.type || '').toLowerCase());
                
                const totalEntryQty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
                let qtyChange = isOutward ? -totalEntryQty : totalEntryQty;
                let finalInvData = {
                  ...inv,
                  voucher_id: vRef.id,
                  v_type: vType,
                  companyId,
                  date: vDateYMD,
                  created_at: serverTimestamp(),
                  // Ensure consistent movement fields for reporting
                  movement_type: isOutward ? 'Outward' : 'Inward',
                  m_type: isOutward ? 'Outward' : 'Inward',
                  entry_type: inv.entry_type || (isOutward ? 'Outward' : 'Inward')
                };

                if (vTypeLower === 'physical stock' && inv.item_id) {
                  const iRef = itemRefsMap[inv.item_id];
                  const itemSnap = snapsCache[iRef.path];
                  const globalStock = (itemSnap && itemSnap.exists() ? itemSnap.data().current_stock : 0) || 0;

                  let currentGodownStock = 0;
                  if (inv.godown_id) {
                    const gsKey = `${inv.godown_id}_${inv.item_id}`;
                    const gsRef = godownStockRefsMap[gsKey];
                    const gsSnap = snapsCache[gsRef.path];
                    currentGodownStock = (gsSnap && gsSnap.exists() ? gsSnap.data().current_stock : 0) || 0;
                  }

                  const targetQty = Number(inv.qty) || 0;
                  const adjustment = targetQty - (inv.godown_id ? currentGodownStock : globalStock);
                  
                  qtyChange = adjustment;
                  
                  finalInvData = {
                    ...finalInvData,
                    qty: targetQty,
                    adjustment_qty: adjustment,
                    movement_type: adjustment >= 0 ? 'Inward' : 'Outward',
                    is_physical_snapshot: true
                  };
                }

                transaction.set(invRef, cleanData(finalInvData));

                if (inv.item_id) {
                  const iRef = doc(db, 'items', inv.item_id);
                  if (vType.toLowerCase() === 'physical stock' && !inv.godown_id) {
                     // If no godown specified, physical stock sets the global absolute
                     transaction.update(iRef, { current_stock: Number(inv.qty) || 0 });
                  } else {
                     transaction.update(iRef, { current_stock: increment(qtyChange) });
                  }

                  if (inv.godown_id) {
                    const gsRef = doc(db, 'godown_stock', `${inv.godown_id}_${inv.item_id}`);
                    if (vType.toLowerCase() === 'physical stock') {
                      transaction.set(gsRef, {
                        godown_id: inv.godown_id,
                        item_id: inv.item_id,
                        companyId,
                        current_stock: Number(inv.qty) || 0,
                        updatedAt: serverTimestamp()
                      }, { merge: true });
                    } else {
                      transaction.set(gsRef, {
                        godown_id: inv.godown_id,
                        item_id: inv.item_id,
                        companyId,
                        current_stock: increment(qtyChange),
                        updatedAt: serverTimestamp()
                      }, { merge: true });
                    }
                  }
                }
              }
            }

            // 5. Commit counter increment
            await transaction.set(counterRef, {
              lastSerial: nextSerial,
              vType,
              companyId,
              updatedAt: serverTimestamp()
            }, { merge: true });

            return { success: true, id: vRef.id, serial_no: nextSerial, v_date: vDateYMD, itemIds: Array.from(new Set(inventoryEntries?.map(i => i.item_id).filter(Boolean) || [])) };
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
        const mappedEntries = entries.map((e, idx) => ({ ...e, id: e.id || ('entry_' + res.id + '_' + idx), voucher_id: res.id, date: res.v_date, companyId }));
        const vTypeLower = (voucher.v_type || '').toLowerCase();
        const isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'debit note'].includes(vTypeLower);
        const mappedInventory = (inventoryEntries || []).map((i, idx) => {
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

        const countKey = `vouchers_${companyId}`;
        if (this._collectionCountCache[countKey]) {
          this._collectionCountCache[countKey].count += 1;
        }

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
      return true;
    } catch (err: any) {
      // If it's already a JSON error, just throw it
      if (err.message && err.message.startsWith('{')) {
        throw err;
      }
      handleFirestoreError(err, OperationType.WRITE, 'vouchers_transaction');
    }
  },

  async updateUserSettings(uid: string, settings: any) {
    const userRef = doc(db, 'users', uid);
    await updateDoc(userRef, {
      settings: {
        ...(await getDoc(userRef)).data()?.settings || {},
        ...settings,
        updatedAt: new Date().toISOString()
      }
    });
  },

  async getVouchersByType(companyId: string, type: string, from: string, to: string) {
    const cacheKey = `${companyId}_${type}_${from}_${to}`;
    const now = Date.now();
    const TYPE_CACHE_TTL = 1800000; // 30 minutes
    if (this._vouchersByTypeCache[cacheKey] && (now - this._vouchersByTypeCache[cacheKey].timestamp < TYPE_CACHE_TTL)) {
      return this._vouchersByTypeCache[cacheKey].data;
    }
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
    try {
      let vouchers: any[] = [];
      let allEntries: any[] = [];
      let serialMap: Record<string, number> = {};

      try {
        // Targeted query by company and date range to dramatically reduce read quota
        const vSnap = await getDocs(query(
          collection(db, 'vouchers'),
          where('companyId', '==', companyId),
          where('v_date', '>=', from),
          where('v_date', '<=', to)
        ));

        this.trackQuota(companyId, vSnap.size || 1, 0);
        vouchers = vSnap.docs
          .map(d => ({ ...(d.data() as any), id: d.id }))
          .filter(v => !type || (v.v_type || '').toLowerCase() === type.toLowerCase());

        if (vouchers.length > 0) {
          const voucherIds = vouchers.map(v => v.id);
          for (let i = 0; i < voucherIds.length; i += 30) {
            const chunk = voucherIds.slice(i, i + 30);
            const eSnap = await getDocs(query(
              collection(db, 'voucher_entries'),
              where('voucher_id', 'in', chunk)
            ));
            this.trackQuota(companyId, eSnap.size || 1, 0);
            allEntries.push(...eSnap.docs.map(d => ({ ...d.data(), id: d.id })));
          }
        }
      } catch (targetedErr) {
        console.warn('Targeted query for vouchers by type failed, using cached fallback:', targetedErr);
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

      const result = vouchers.map((v: any) => {
        return {
          ...v,
          serial_no: v.serial_no || v.auto_serial_no || 0,
          entries: allEntries.filter((e: any) => e.voucher_id === v.id)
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

      this._vouchersByTypeCache[cacheKey] = { data: result, timestamp: now };
      try {
        localStorage.setItem(`vouchers_type_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
      } catch (e) {}
      return result;
    } catch (error) {
      console.error('Error in getVouchersByType:', error);
      return [];
    }
  },


  async getVouchersByGroup(companyId: string, groupId: string, from: string, to: string) {
    const cacheKey = `${companyId}_${groupId}_${from}_${to}`;
    const now = Date.now();
    if (this._vouchersByGroupCache[cacheKey]) {
      return this._vouchersByGroupCache[cacheKey].data;
    }
    try {
      const [allGroups, ledgers] = await Promise.all([
        this.getCollection('ledger_groups', companyId),
        this.getCollection('ledgers', companyId)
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
      let serialMap: Record<string, number> = {};

      try {
        // Targeted query on vouchers by date range first
        const vSnap = await getDocs(query(
          collection(db, 'vouchers'),
          where('companyId', '==', companyId),
          where('v_date', '>=', from),
          where('v_date', '<=', to)
        ));
        this.trackQuota(companyId, vSnap.size || 1, 0);
        vouchers = vSnap.docs.map(d => ({ ...(d.data() as any), id: d.id }));

        if (vouchers.length > 0) {
          const voucherIds = vouchers.map(v => v.id);
          for (let i = 0; i < voucherIds.length; i += 30) {
            const chunk = voucherIds.slice(i, i + 30);
            const eSnap = await getDocs(query(
              collection(db, 'voucher_entries'),
              where('voucher_id', 'in', chunk)
            ));
            this.trackQuota(companyId, eSnap.size || 1, 0);
            allEntries.push(...eSnap.docs.map(d => ({ ...d.data(), id: d.id })));
          }
        }
      } catch (targetedErr) {
        console.warn('Targeted query for group vouchers failed, using cached fallback:', targetedErr);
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

      const result = vouchers.map((v: any) => {
        const voucherEntries = allEntries.filter((e: any) => e.voucher_id === v.id);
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

      this._vouchersByGroupCache[cacheKey] = { data: result, timestamp: now };
      return result;
    } catch (error) {
      console.error('Error in getVouchersByGroup:', error);
      return [];
    }
  },

  async getCashBankSummary(companyId: string, from: string, to: string) {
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
      
      const cacheKey = `${companyId}_${from}_${to}`;
      const now = Date.now();
      const CASH_BANK_TTL = 1800000; // 30 minutes
      if ((this as any)._cashBankSummaryCache && (this as any)._cashBankSummaryCache[cacheKey] && (now - (this as any)._cashBankSummaryCache[cacheKey].timestamp < CASH_BANK_TTL)) {
        return (this as any)._cashBankSummaryCache[cacheKey].data;
      }

      // Targeted: Query only entries for these specific cash/bank ledgers! (Zero vouchers scan)
      const allEntries: any[] = [];
      for (let i = 0; i < ledgerIds.length; i += 30) {
        const chunk = ledgerIds.slice(i, i + 30);
        const eSnap = await getDocs(query(
          collection(db, 'voucher_entries'),
          where('companyId', '==', companyId),
          where('ledger_id', 'in', chunk)
        ));
        this.trackQuota(companyId, eSnap.size || 1, 0);
        allEntries.push(...eSnap.docs.map(d => d.data() as any));
      }

      const entriesInRange = allEntries.filter((e: any) => e.date >= from && e.date <= to);
      const entriesBeforeRange = allEntries.filter((e: any) => e.date < from);

      const result = cashBankLedgers.map(l => {
        const ledgerOpEntries = entriesBeforeRange.filter((e: any) => e.ledger_id === l.id);
        const ledgerEntries = entriesInRange.filter((e: any) => e.ledger_id === l.id);
        
        const openingFromEntries = ledgerOpEntries.reduce((sum: number, e: any) => sum + (e.debit || 0) - (e.credit || 0), 0);
        const openingBalance = (l.opening_balance || 0) + openingFromEntries;
        
        const debit = ledgerEntries.reduce((sum: number, e: any) => sum + (e.debit || 0), 0);
        const credit = ledgerEntries.reduce((sum: number, e: any) => sum + (e.credit || 0), 0);
        const closingBalance = openingBalance + debit - credit;

        return {
          id: l.id,
          name: l.name,
          openingBalance,
          debit,
          credit,
          closingBalance
        };
      });

      if (!(this as any)._cashBankSummaryCache) (this as any)._cashBankSummaryCache = {};
      (this as any)._cashBankSummaryCache[cacheKey] = { data: result, timestamp: now };
      return result;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'cashBankSummary');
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

    try {
      const allGroups = await this.getLedgerGroups(companyId);
      const selectedGroup = allGroups.find(g => g.id === groupId || (g.name && g.name.toLowerCase().trim() === groupId.toLowerCase().trim()));
      const selectedName = selectedGroup?.name?.toLowerCase().trim() || groupId.toLowerCase().trim();

      // Collect all matching group IDs and group names (including aliases & child groups)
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

      // Recursively include all child/sub-groups whose parent matches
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
      
      // Fetch all entries for these ledgers up to 'to' date
      const entries: any[] = [];
      try {
        // Process in chunks of 30 because of Firestore 'in' query limit
        for (let i = 0; i < ledgerIds.length; i += 30) {
          const chunk = ledgerIds.slice(i, i + 30);
          const q = query(
            collection(db, 'voucher_entries'),
            where('companyId', '==', companyId),
            where('ledger_id', 'in', chunk),
            where('date', '<=', to)
          );
          const snap = await getDocs(q);
          this.trackQuota(companyId, snap.size || 1, 0);
          entries.push(...snap.docs.map(d => d.data()));
        }
      } catch (entryErr) {
        console.warn('Could not query voucher_entries for group summary, will use ledger balance:', entryErr);
      }
      
      const result = groupLedgers.map(l => {
        const ledgerEntries = entries.filter(e => e.ledger_id === l.id);
        const openingEntries = ledgerEntries.filter(e => e.date < from);
        const periodEntries = ledgerEntries.filter(e => e.date >= from && e.date <= to);
        
        let openingBalance = l.opening_balance || 0;
        let debit = 0;
        let credit = 0;
        let closingBalance = l.current_balance ?? l.opening_balance ?? 0;

        if (ledgerEntries.length > 0) {
          openingBalance = (l.opening_balance || 0) + 
            openingEntries.reduce((sum, e) => sum + (e.debit || 0) - (e.credit || 0), 0);
          
          debit = periodEntries.reduce((sum, e) => sum + (e.debit || 0), 0);
          credit = periodEntries.reduce((sum, e) => sum + (e.credit || 0), 0);
          
          closingBalance = openingBalance + debit - credit;
        } else if (entries.length === 0 && l.current_balance !== undefined) {
          closingBalance = l.current_balance;
        }
        
        return {
          ...l,
          openingBalance,
          debit,
          credit,
          closingBalance,
          current_balance: closingBalance // For compatibility with existing UI
        };
      });

      if (!this._groupSummaryCache) this._groupSummaryCache = {};
      this._groupSummaryCache[cacheKey] = { data: result, timestamp: now };
      try {
        localStorage.setItem(`group_summary_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
      } catch (e) {}

      return result;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'groupSummary');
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
   async getVoucherById(id: string): Promise<any> {
     const now = Date.now();
     if (this._voucherDetailCache[id] && (now - this._voucherDetailCache[id].timestamp < 3600000)) {
       return this._voucherDetailCache[id].data;
     }

     // 1. Support Demo Mode vouchers
     if (localStorage.getItem('erp_is_demo_mode') === 'true') {
       const demoVouchers = this._getDemoData('vouchers');
       const voucher = demoVouchers.find((v: any) => v.id === id);
       if (voucher) {
         const demoEntries = this._getDemoData('voucher_entries').filter((e: any) => e.voucher_id === id);
         const demoInventory = this._getDemoData('inventory_entries').filter((i: any) => i.voucher_id === id);
         const demoLedgers = this._getDemoData('ledgers');
         const demoItems = this._getDemoData('items');
         const demoGodowns = this._getDemoData('godowns');

         const entries = demoEntries.map((d: any) => {
           const ledger = demoLedgers.find((l: any) => l.id === d.ledger_id);
           return {
             ...d,
             ledger_name: ledger?.name || d.ledger_name || 'Unknown Ledger'
           };
         }).sort((a: any, b: any) => (a.entry_index || 0) - (b.entry_index || 0));

         const inventory = demoInventory.map((d: any) => {
           const item = demoItems.find((i: any) => i.id === d.item_id);
           const godown = demoGodowns.find((g: any) => g.id === d.godown_id);
           return {
             ...d,
             item_name: item?.name || d.item_name || 'Unknown Item',
             godown_name: godown?.name || 'Main Location'
           };
         });

         const result = {
           ...voucher,
           entries,
           inventory,
           id,
           serial_no: voucher.serial_no || voucher.auto_serial_no || 0
         };
         this._voucherDetailCache[id] = { data: result, timestamp: now };
         return result;
       }
     }

     // 2. Check localStorage voucher detail cache
     try {
       const stored = localStorage.getItem(`voucher_detail_${id}`);
       if (stored) {
         const parsed = JSON.parse(stored);
         if (parsed && parsed.data && (now - (parsed.timestamp || 0) < 3600000)) {
           this._voucherDetailCache[id] = parsed;
           return parsed.data;
         }
       }
     } catch (e) {}

     try {
       const vSnap = await getDoc(doc(db, 'vouchers', id));
       if (!vSnap.exists()) {
         // Check in-memory cached collections
         const allCached = Object.values(this._vouchersByTypeCache)
           .flatMap((c: any) => c.data || [])
           .concat(Object.values(this._recentVouchersCache).flatMap((c: any) => c.data || []));
         const found = allCached.find((v: any) => v.id === id);
         if (found) {
           this._voucherDetailCache[id] = { data: found, timestamp: now };
           return found;
         }
         return null;
       }
       const voucher = vSnap.data();
       const companyId = voucher.companyId;

       // Fetch entries using single-field queries (voucher_id is globally unique and automatically indexed)
       // This eliminates any composite index errors or query crashes
       let eDocs: any[] = [];
       let iDocs: any[] = [];
       try {
         const eSnap = await getDocs(query(collection(db, 'voucher_entries'), where('voucher_id', '==', id)));
         this.trackQuota(companyId, eSnap.size || 1, 0);
         eDocs = eSnap.docs.map(d => ({ ...d.data(), id: d.id }));
       } catch (eErr) {
         console.warn('voucher_entries targeted query failed:', eErr);
       }

       try {
         const iSnap = await getDocs(query(collection(db, 'inventory_entries'), where('voucher_id', '==', id)));
         this.trackQuota(companyId, iSnap.size || 1, 0);
         iDocs = iSnap.docs.map(d => ({ ...d.data(), id: d.id }));
       } catch (iErr) {
         console.warn('inventory_entries targeted query failed:', iErr);
       }

       const [ledgers, items, godowns] = await Promise.all([
         this.getLedgers(companyId),
         this.getItems(companyId),
         this.getGodowns(companyId)
       ]);

       const entries = eDocs.map(data => {
         const ledger = ledgers.find(l => l.id === data.ledger_id);
         return { 
           ...data,
           id: data.id, 
           ledger_name: ledger?.name || data.ledger_name || 'Unknown Ledger' 
         };
       }).sort((a: any, b: any) => (a.entry_index || 0) - (b.entry_index || 0));

       const inventory = iDocs.map(data => {
         const item = items.find(i => i.id === data.item_id);
         const godown = godowns.find(g => g.id === data.godown_id);
         return { 
           ...data,
           id: data.id, 
           item_name: item?.name || data.item_name || 'Unknown Item',
           godown_name: godown?.name || data.godown_name || 'Main Godown'
         };
       });

       const result = { 
         ...voucher, 
         entries, 
         inventory, 
         id: vSnap.id, 
         serial_no: voucher.serial_no || voucher.auto_serial_no || 0 
       };
       this._voucherDetailCache[id] = { data: result, timestamp: now };
       try {
         localStorage.setItem(`voucher_detail_${id}`, JSON.stringify({ data: result, timestamp: now }));
       } catch (e) {}
       return result;
     } catch (error) {
       try {
         const stored = localStorage.getItem(`voucher_detail_${id}`);
         if (stored) {
           const parsed = JSON.parse(stored);
           if (parsed && parsed.data) return parsed.data;
         }
       } catch (e) {}
       handleFirestoreError(error, OperationType.GET, `vouchers/${id}`);
       throw error;
     }
   },

  async deleteVoucher(id: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const demoVouchers = this._getDemoData('vouchers');
      const demoEntries = this._getDemoData('voucher_entries');
      const demoInventory = this._getDemoData('inventory_entries');
      const demoLedgers = this._getDemoData('ledgers');
      const demoItems = this._getDemoData('items');

      const vIndex = demoVouchers.findIndex((v: any) => v.id === id);
      if (vIndex === -1) return;

      const voucher = demoVouchers[vIndex];
      const matchingEntries = demoEntries.filter((e: any) => e.voucher_id === id);
      const matchingInventory = demoInventory.filter((i: any) => i.voucher_id === id);

      // Reverse ledger balances
      for (const entry of matchingEntries) {
        if (entry.ledger_id) {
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

      // Reverse inventory items
      for (const inv of matchingInventory) {
        if (inv.item_id) {
          const iIndex = demoItems.findIndex((i: any) => i.id === inv.item_id);
          if (iIndex !== -1) {
            const isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((voucher.v_type || '').toLowerCase());
            const totalQty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
            const qtyChange = isOutward ? -totalQty : totalQty;

            demoItems[iIndex] = {
              ...demoItems[iIndex],
              current_stock: (Number(demoItems[iIndex].current_stock) || 0) - qtyChange
            };
          }
        }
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

    // Check existence of ledgers and items
    const ledgerIds = Array.from(new Set(voucher.entries.map((e: any) => e.ledger_id).filter(Boolean)));
    const itemIds = Array.from(new Set(voucher.inventory.map((i: any) => i.item_id).filter(Boolean)));
    
    const [ledgerSnaps, itemSnaps] = await Promise.all([
      Promise.all(ledgerIds.map(id => getDoc(doc(db, 'ledgers', id as string)))),
      Promise.all(itemIds.map(id => getDoc(doc(db, 'items', id as string))))
    ]);
    
    const existingLedgers = new Set(ledgerSnaps.filter(s => s.exists()).map(s => s.id));
    const existingItems = new Set(itemSnaps.filter(s => s.exists()).map(s => s.id));

    // Reverse Ledger Balances
    for (const entry of voucher.entries) {
      if (entry.ledger_id && existingLedgers.has(entry.ledger_id)) {
        const lRef = doc(db, 'ledgers', entry.ledger_id);
        const balanceChange = (entry.credit || 0) - (entry.debit || 0);
        batch.update(lRef, { current_balance: increment(balanceChange) });
      }
    }

    // Reverse Inventory Stats
    const itemIdsToRecalc = new Set<string>();
    for (const i of voucher.inventory) {
      if (i.item_id && existingItems.has(i.item_id)) {
        itemIdsToRecalc.add(i.item_id as string);
        const itemRef = doc(db, 'items', i.item_id);
        if (voucher.v_type === 'Physical Stock') {
           // No direct update needed, recalculation will fix it
        } else {
          const totalQty = (i.qty || 0) + (i.free_qty || 0);
          const stockChange = i.movement_type === 'Inward' ? -totalQty : totalQty;
          batch.update(itemRef, { current_stock: increment(stockChange) });

          if (i.godown_id) {
            const gsRef = doc(db, 'godown_stock', `${i.godown_id}_${i.item_id}`);
            batch.set(gsRef, { current_stock: increment(stockChange) }, { merge: true });
          }
        }
      }
    }

    // Delete Entries
    const eSnap = await getDocs(query(collection(db, 'voucher_entries'), where('voucher_id', '==', id), where('companyId', '==', companyId)));
    eSnap.docs.forEach(d => batch.delete(d.ref));

    const iSnap = await getDocs(query(collection(db, 'inventory_entries'), where('voucher_id', '==', id), where('companyId', '==', companyId)));
    iSnap.docs.forEach(d => batch.delete(d.ref));

    // Delete Voucher
    batch.delete(doc(db, 'vouchers', id));

    await batch.commit();
    this._patchCachesOnDelete(companyId, id, voucher);
    this.trackQuota(companyId, 0, 0, 1 + eSnap.size + iSnap.size);

    const countKey = `vouchers_${companyId}`;
    if (this._collectionCountCache[countKey]) {
      this._collectionCountCache[countKey].count = Math.max(0, this._collectionCountCache[countKey].count - 1);
    }

    this.logActivity(
      companyId,
      voucher?.userId || voucher?.createdBy || '',
      'Voucher Deleted',
      `Deleted ${voucher?.v_type || 'Voucher'} #${voucher?.v_no || voucher?.voucher_no || voucher?.serial_no || id}`,
      'voucher',
      id,
      {
        v_type: voucher?.v_type,
        voucher_no: voucher?.v_no || voucher?.voucher_no || voucher?.serial_no || id,
        amount: voucher?.total_amount
      }
    ).catch(console.warn);
  },

  async updateVoucher(id: string, voucher: any, entries: any[], inventoryEntries?: any[]) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const companyId = voucher.companyId || 'demo_company_id';
      const userId = 'demo_user_uid';
      const demoVouchersBefore = this._getDemoData('vouchers');
      const oldDemoVoucher = demoVouchersBefore.find((v: any) => v.id === id);
      const oldDemoAmount = Number(oldDemoVoucher?.total_amount ?? 0);

      await this.deleteVoucher(id);
      
      const demoVouchers = this._getDemoData('vouchers');
      const demoEntries = this._getDemoData('voucher_entries');
      const demoInventory = this._getDemoData('inventory_entries');
      const demoLedgers = this._getDemoData('ledgers');
      const demoItems = this._getDemoData('items');

      const vType = (voucher.v_type || '').toString().trim();
      const typeVouchers = demoVouchers.filter((v: any) => (v.v_type || '').toLowerCase() === vType.toLowerCase());
      const nextSerial = typeVouchers.length + 1;

      const vData = {
        ...voucher,
        id: id,
        companyId,
        serial_no: nextSerial,
        v_no: voucher.v_no || '',
        reference_no: voucher.v_no || '',
        v_date: voucher.v_date || new Date().toISOString().split('T')[0],
        createdBy: userId,
        createdAt: new Date().toISOString()
      };
      demoVouchers.push(vData);

      // Save entries
      for (const entry of entries) {
        const eId = 'demo_e_' + Date.now() + Math.random().toString(36).substring(2, 7);
        demoEntries.push({
          ...entry,
          id: eId,
          voucher_id: id,
          companyId,
          date: vData.v_date,
          created_at: new Date().toISOString()
        });

        if (entry.ledger_id) {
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
      if (inventoryEntries && inventoryEntries.length > 0) {
        for (const inv of inventoryEntries) {
          const invId = 'demo_inv_' + Date.now() + Math.random().toString(36).substring(2, 7);
          const vTypeLower = vType.toLowerCase();
          const isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower);
          const totalEntryQty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
          const qtyChange = isOutward ? -totalEntryQty : totalEntryQty;

          demoInventory.push({
            ...inv,
            id: invId,
            voucher_id: id,
            v_type: vType,
            companyId,
            date: vData.v_date,
            created_at: new Date().toISOString(),
            movement_type: isOutward ? 'Outward' : 'Inward',
            m_type: isOutward ? 'Outward' : 'Inward',
            entry_type: inv.entry_type || (isOutward ? 'Outward' : 'Inward')
          });

          if (inv.item_id) {
            const itemIndex = demoItems.findIndex((i: any) => i.id === inv.item_id);
            if (itemIndex !== -1) {
              demoItems[itemIndex] = {
                ...demoItems[itemIndex],
                current_stock: (Number(demoItems[itemIndex].current_stock) || 0) + qtyChange
              };
            }
          }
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
      const oldVoucher = await this.getVoucherById(id);
      if (!oldVoucher) throw new Error('Voucher not found');
      
      const vType = (voucher.v_type || '').toString().trim();
      const companyId = oldVoucher.companyId;

      if (this.isQuotaExceeded(companyId)) {
        triggerQuotaEvent('vouchers');
        throw new Error(`Database quota exceeded. Write operations are disabled until your quota resets.`);
      }

      const updatedVoucher = {
        ...oldVoucher,
        ...voucher,
        v_date: formatToYMD(voucher.v_date || oldVoucher.v_date),
        id,
        companyId
      };
      // Track Firestore operations used
      this.trackQuota(companyId, 5, 5);

      const res = await runTransaction(db, async (transaction) => {
        // Collect all IDs
        const oldLedgerIds = oldVoucher.entries.map((e: any) => e.ledger_id).filter(Boolean);
        const newLedgerIds = entries.map(e => e.ledger_id).filter(Boolean);
        const ledgerIds = Array.from(new Set([...oldLedgerIds, ...newLedgerIds]));

        const oldItemIds = oldVoucher.inventory.map((i: any) => i.item_id).filter(Boolean);
        const newItemIds = (inventoryEntries || []).map(i => i.item_id).filter(Boolean);
        const itemIds = Array.from(new Set([...oldItemIds, ...newItemIds]));

        // Setup reads
        const reads: Promise<DocumentSnapshot>[] = [];
        ledgerIds.forEach(lId => reads.push(transaction.get(doc(db, 'ledgers', lId as string))));
        itemIds.forEach(iId => reads.push(transaction.get(doc(db, 'items', iId as string))));
        
        // Add godown stock reads if Physical Stock
        const godownStockRefsMap: Record<string, DocumentReference> = {};
        if (vType.toLowerCase() === 'physical stock' && inventoryEntries) {
          inventoryEntries.filter(i => i.item_id && i.godown_id).forEach(i => {
            const key = `${i.godown_id}_${i.item_id}`;
            const ref = doc(db, 'godown_stock', key);
            godownStockRefsMap[key] = ref;
            reads.push(transaction.get(ref));
          });
        }

        const allSnaps = await Promise.all(reads);
        const snapsCache: Record<string, DocumentSnapshot> = {};
        allSnaps.forEach(s => { snapsCache[s.ref.path] = s; });

        // 1. Reverse Old
        for (const entry of oldVoucher.entries) {
          if (entry.ledger_id) {
            const lRef = doc(db, 'ledgers', entry.ledger_id);
            if (snapsCache[lRef.path]?.exists()) {
              const balanceChange = (entry.credit || 0) - (entry.debit || 0);
              transaction.update(lRef, { current_balance: increment(balanceChange) });
            }
          }
        }

        for (const i of oldVoucher.inventory) {
          if (i.item_id) {
            const iRef = doc(db, 'items', i.item_id);
            if (snapsCache[iRef.path]?.exists()) {
              if (oldVoucher.v_type?.toLowerCase() === 'physical stock') {
                // For Physical Stock, reversing depends on whether it was godown-specific or global
                if (i.godown_id) {
                   // Reverse the adjustment
                   const adj = Number(i.adjustment_qty) || 0;
                   transaction.update(iRef, { current_stock: increment(-adj) });
                   
                   const gsRef = doc(db, 'godown_stock', `${i.godown_id}_${i.item_id}`);
                   // For godown stock, we don't 'reverse' easily because it's absolute. 
                   // We trust the new voucher will set it.
                } else {
                   // Global absolute reset reversal is difficult without a full history re-run.
                   // Recalculation at end will fix it.
                }
              } else {
                const totalQty = (i.qty || 0) + (i.free_qty || 0);
                const stockChange = i.movement_type === 'Inward' ? -totalQty : totalQty;
                transaction.update(iRef, { current_stock: increment(stockChange) });

                if (i.godown_id) {
                  const gsRef = doc(db, 'godown_stock', `${i.godown_id}_${i.item_id}`);
                  transaction.set(gsRef, { current_stock: increment(stockChange) }, { merge: true });
                }
              }
            }
          }
        }

        // Delete Old Entries
        const eSnapOld = await getDocs(query(collection(db, 'voucher_entries'), where('voucher_id', '==', id), where('companyId', '==', companyId)));
        eSnapOld.docs.forEach(d => transaction.delete(d.ref));
        const iSnapOld = await getDocs(query(collection(db, 'inventory_entries'), where('voucher_id', '==', id), where('companyId', '==', companyId)));
        iSnapOld.docs.forEach(d => transaction.delete(d.ref));

        // 2. Apply New
        const vRef = doc(db, 'vouchers', id);
        const reference_no = voucher.v_no || '';
        const vDateYMD = formatToYMD(voucher.v_date || oldVoucher.v_date);
        
        transaction.update(vRef, cleanData({
          ...voucher,
          reference_no: reference_no,
          v_no: reference_no,
          v_date: vDateYMD,
          updated_at: serverTimestamp()
        }));

        for (const entry of entries) {
          const eRef = doc(collection(db, 'voucher_entries'));
          transaction.set(eRef, cleanData({
            ...entry,
            voucher_id: id,
            companyId,
            date: vDateYMD,
            created_at: serverTimestamp()
          }));

          if (entry.ledger_id) {
            const lRef = doc(db, 'ledgers', entry.ledger_id);
            if (snapsCache[lRef.path]?.exists()) {
              const balanceChange = (entry.debit || 0) - (entry.credit || 0);
              transaction.update(lRef, { current_balance: increment(balanceChange) });
            }
          }
        }

        if (inventoryEntries && inventoryEntries.length > 0) {
          for (const i of inventoryEntries) {
            const invRef = doc(collection(db, 'inventory_entries'));
            
            // Re-use logic for movement detection
            const vTypeLower = vType.toLowerCase();
            let isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes(vTypeLower) || 
                           ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((i.movement_type || '').toLowerCase()) ||
                           ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((i.m_type || '').toLowerCase()) ||
                           ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out', 'outward', 'out', 'consumption', 'debit note'].includes((i.entry_type || '').toLowerCase());

            let movementType = isOutward ? 'Outward' : 'Inward';
            let adjustment_qty = 0;
            const totalEntryQty = (Number(i.qty) || 0) + (Number(i.free_qty) || 0);
            let qtyChange = isOutward ? -totalEntryQty : totalEntryQty;

            if (vTypeLower === 'physical stock' && i.item_id) {
              const itemRef = doc(db, 'items', i.item_id);
              const itemSnap = snapsCache[itemRef.path];
              const globalStock = (itemSnap && itemSnap.exists() ? itemSnap.data().current_stock : 0) || 0;
              
              let currentGodownStock = 0;
              if (i.godown_id) {
                const gsRef = godownStockRefsMap[`${i.godown_id}_${i.item_id}`];
                const gsSnap = gsRef ? snapsCache[gsRef.path] : null;
                currentGodownStock = (gsSnap && gsSnap.exists() ? gsSnap.data().current_stock : 0) || 0;
              }
              
              const targetQty = Number(i.qty) || 0;
              adjustment_qty = targetQty - (i.godown_id ? currentGodownStock : globalStock);
              movementType = adjustment_qty >= 0 ? 'Inward' : 'Outward';
              qtyChange = adjustment_qty;
            }

            transaction.set(invRef, cleanData({
              ...i,
              voucher_id: id,
              v_type: vType,
              companyId,
              date: vDateYMD,
              movement_type: movementType,
              m_type: movementType,
              adjustment_qty,
              is_physical_snapshot: vTypeLower === 'physical stock',
              created_at: serverTimestamp()
            }));

            if (i.item_id) {
              const itemRef = doc(db, 'items', i.item_id);
              if (vType.toLowerCase() === 'physical stock' && !i.godown_id) {
                transaction.update(itemRef, { current_stock: Number(i.qty) || 0 });
              } else {
                transaction.update(itemRef, { current_stock: increment(qtyChange) });
              }
              
              if (i.godown_id) {
                const gsRef = doc(db, 'godown_stock', `${i.godown_id}_${i.item_id}`);
                if (vType.toLowerCase() === 'physical stock') {
                  transaction.set(gsRef, {
                    godown_id: i.godown_id,
                    item_id: i.item_id,
                    companyId,
                    current_stock: Number(i.qty) || 0,
                    updatedAt: serverTimestamp()
                  }, { merge: true });
                } else {
                  transaction.set(gsRef, { current_stock: increment(qtyChange) }, { merge: true });
                }
              }
            }
          }
        }

        return { success: true, itemIds };
      });

      if (res && res.success) {
        const vDateYMD = formatToYMD(voucher.v_date || updatedVoucher.v_date || oldVoucher?.v_date);
        const vTypeLower = (vType || oldVoucher?.v_type || '').toLowerCase();
        const isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'debit note'].includes(vTypeLower);
        const mappedNewInventory = (inventoryEntries || []).map((i: any, idx: number) => {
          const entryOutward = isOutward ||
            (i.entry_type || '').toLowerCase() === 'consumption' ||
            (i.movement_type || '').toLowerCase() === 'outward' ||
            (i.m_type || '').toLowerCase() === 'outward';
          const dir = entryOutward ? 'Outward' : 'Inward';
          return {
            ...i,
            id: i.id || ('inv_' + id + '_' + idx),
            voucher_id: id,
            companyId,
            v_type: vType || oldVoucher?.v_type,
            date: vDateYMD,
            created_at: new Date(),
            movement_type: dir,
            m_type: dir,
            entry_type: i.entry_type || dir
          };
        });
        this._patchCachesOnUpdate(companyId, id, oldVoucher, updatedVoucher, entries, mappedNewInventory);
      }

      const vNo = voucher.reference_no || voucher.v_no || voucher.serial_no || id;
      const oldAmount = Number(oldVoucher?.total_amount ?? 0);
      const newAmount = Number(voucher.total_amount ?? updatedVoucher.total_amount ?? 0);
      const diffAmount = newAmount - oldAmount;

      this.logActivity(
        companyId,
        voucher.userId || oldVoucher?.userId || '',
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
          party_name: voucher.party_name || oldVoucher?.party_name || '',
          old_party_name: oldVoucher?.party_name || '',
          new_party_name: voucher.party_name || oldVoucher?.party_name || '',
          old_date: oldVoucher?.v_date || '',
          new_date: voucher.v_date || oldVoucher?.v_date || '',
          old_v_type: oldVoucher?.v_type || vType,
          new_v_type: vType,
          old_narration: oldVoucher?.narration || '',
          new_narration: voucher.narration || '',
          old_voucher_no: oldVoucher?.reference_no || oldVoucher?.v_no || oldVoucher?.serial_no || vNo,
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
    try {
      const existingSnap = await getDocs(query(
        collection(db, 'voucher_types'),
        where('companyId', '==', companyId)
      ));
      const existingNames = new Set(existingSnap.docs.map(d => (d.data().name || '').trim().toLowerCase()));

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
      }
      return results;
    } catch (e) {
      console.warn('Error in seedDefaultVoucherTypes:', e);
      return [];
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

  async getEmployeeGroups(companyId: string): Promise<any[]> {
    const now = Date.now();
    if (this._employeeGroupsCache[companyId] && (now - this._employeeGroupsCache[companyId].timestamp < this._collectionTTL)) {
      return this._employeeGroupsCache[companyId].data;
    }
    const result = await this.getCollection('employee_groups', companyId);
    const unique = deduplicateByName(result);
    this._employeeGroupsCache[companyId] = { data: unique, timestamp: now };
    return unique;
  },

  async updateLedgerGroup(id: string, group: any) {
    try {
      const ref = doc(db, 'ledger_groups', id);
      const snap = await getDoc(ref);
      const companyId = snap.exists() ? snap.data().companyId : group.companyId;
      await updateDoc(ref, group);
      if (companyId) {
        this._updateCachedCollection('ledger_groups', companyId, { id, ...group }, 'update');
      }
      return { id, ...group };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `ledger_groups/${id}`);
    }
  },

  async updateVoucherType(id: string, type: any) {
    try {
      const ref = doc(db, 'voucher_types', id);
      const snap = await getDoc(ref);
      const companyId = snap.exists() ? snap.data().companyId : type.companyId;
      await updateDoc(ref, type);
      if (companyId) {
        this._updateCachedCollection('voucher_types', companyId, { id, ...type }, 'update');
      }
      return { id, ...type };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `voucher_types/${id}`);
    }
  },

  async updateStockCategory(id: string, category: any) {
    try {
      const ref = doc(db, 'stock_categories', id);
      const snap = await getDoc(ref);
      const companyId = snap.exists() ? snap.data().companyId : category.companyId;
      await updateDoc(ref, category);
      if (companyId) {
        this._updateCachedCollection('stock_categories', companyId, { id, ...category }, 'update');
      }
      return { id, ...category };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stock_categories/${id}`);
    }
  },

  async updateEmployeeGroup(id: string, group: any) {
    try {
      const ref = doc(db, 'employee_groups', id);
      const snap = await getDoc(ref);
      const companyId = snap.exists() ? snap.data().companyId : group.companyId;
      await updateDoc(ref, group);
      if (companyId) {
        this._updateCachedCollection('employee_groups', companyId, { id, ...group }, 'update');
      }
      return { id, ...group };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `employee_groups/${id}`);
    }
  },

  async updateUnit(id: string, unit: any) {
    try {
      const ref = doc(db, 'units', id);
      const snap = await getDoc(ref);
      const companyId = snap.exists() ? snap.data().companyId : unit.companyId;
      await updateDoc(ref, unit);
      if (companyId) {
        this._updateCachedCollection('units', companyId, { id, ...unit }, 'update');
      }
      return { id, ...unit };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `units/${id}`);
    }
  },

  async deleteUnit(id: string) {
    try {
      const ref = doc(db, 'units', id);
      const snap = await getDoc(ref);
      const companyId = snap.exists() ? snap.data().companyId : '';
      await deleteDoc(ref);
      if (companyId) {
        this._updateCachedCollection('units', companyId, { id }, 'delete');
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

      const q = query(
        collection(db, colName),
        where('companyId', '==', companyId),
        where(field, '==', value)
      );
      const snap = await getDocs(q);
      return !snap.empty;
    } catch (error) {
      console.error(`Error checking duplicate in ${colName}:`, error);
      return false;
    }
  },

  async createLedgerGroup(companyId: string, group: any) {
    try {
      const isDuplicate = await this.checkDuplicate('ledger_groups', companyId, 'name', group.name);
      if (isDuplicate) throw new Error(`Ledger Group "${group.name}" already exists.`);

      const ref = doc(collection(db, 'ledger_groups'));
      const data = cleanData({ ...group, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('ledger_groups', companyId, data, 'add');
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'ledger_groups');
    }
  },

  async createVoucherType(companyId: string, type: any) {
    try {
      const isDuplicate = await this.checkDuplicate('voucher_types', companyId, 'name', type.name);
      if (isDuplicate) throw new Error(`Voucher Type "${type.name}" already exists.`);

      const ref = doc(collection(db, 'voucher_types'));
      const data = cleanData({ ...type, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('voucher_types', companyId, data, 'add');
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'voucher_types');
    }
  },

  async createStockCategory(companyId: string, category: any) {
    try {
      const isDuplicate = await this.checkDuplicate('stock_categories', companyId, 'name', category.name);
      if (isDuplicate) throw new Error(`Stock Category "${category.name}" already exists.`);

      const ref = doc(collection(db, 'stock_categories'));
      const data = cleanData({ ...category, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('stock_categories', companyId, data, 'add');
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'stock_categories');
    }
  },

  async createEmployeeGroup(companyId: string, group: any) {
    try {
      const isDuplicate = await this.checkDuplicate('employee_groups', companyId, 'name', group.name);
      if (isDuplicate) throw new Error(`Employee Group/Designation "${group.name}" already exists.`);

      const ref = doc(collection(db, 'employee_groups'));
      const data = cleanData({ ...group, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('employee_groups', companyId, data, 'add');
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'employee_groups');
    }
  },

  async createUnit(companyId: string, unit: any) {
    try {
      const isDuplicate = await this.checkDuplicate('units', companyId, 'name', unit.name);
      if (isDuplicate) throw new Error(`Unit "${unit.name}" already exists.`);

      const ref = doc(collection(db, 'units'));
      const data = cleanData({ ...unit, id: ref.id, companyId });
      await setDoc(ref, data);
      this._updateCachedCollection('units', companyId, data, 'add');
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'units');
    }
  },

  async seedDefaultGroups(companyId: string) {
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

    try {
      const existingSnap = await getDocs(query(
        collection(db, 'ledger_groups'),
        where('companyId', '==', companyId)
      ));
      const existingNames = new Set(existingSnap.docs.map(d => (d.data().name || '').trim().toLowerCase()));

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
      }
      return results;
    } catch (e) {
      console.warn('Error in seedDefaultGroups:', e);
      return [];
    }
  },

  async createLedger(companyId: string, ledger: any) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const ledgers = this._getDemoData('ledgers');
      const isDuplicate = ledgers.some((l: any) => l.name.toLowerCase() === ledger.name.toLowerCase() && l.companyId === companyId);
      if (isDuplicate) throw new Error(`Ledger "${ledger.name}" already exists.`);

      const newLedger = {
        ...ledger,
        id: 'demo_ledger_' + Date.now() + Math.random().toString(36).substring(2, 7),
        companyId,
        opening_balance: Number(ledger.opening_balance) || 0,
        current_balance: Number(ledger.opening_balance) || 0,
        createdAt: new Date().toISOString()
      };
      ledgers.push(newLedger);
      this._saveDemoData('ledgers', ledgers);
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
      this._updateCachedCollection('ledgers', companyId, enrichedData, 'add');
      return enrichedData;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'ledgers');
    }
  },

  async updateLedger(id: string, ledger: any) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const ledgers = this._getDemoData('ledgers');
      const index = ledgers.findIndex((l: any) => l.id === id);
      if (index !== -1) {
        const old = ledgers[index];
        ledgers[index] = {
          ...old,
          ...ledger,
          id,
          opening_balance: ledger.opening_balance !== undefined ? Number(ledger.opening_balance) : old.opening_balance,
          current_balance: ledger.current_balance !== undefined ? Number(ledger.current_balance) : old.current_balance
        };
        this._saveDemoData('ledgers', ledgers);
      }
      return { id, ...ledger };
    }
    try {
      const ref = doc(db, 'ledgers', id);
      const snap = await getDoc(ref);
      let companyId = '';
      let existingData: any = {};
      if (snap.exists()) {
        existingData = snap.data();
        companyId = existingData.companyId;
      }
      const cleaned = cleanData(ledger);
      await updateDoc(ref, cleaned);

      const groupName = cleaned.group_name || existingData.group_name || 'General Accounts';
      const mergedLedger = { 
        ...existingData, 
        ...cleaned, 
        id,
        group_name: groupName,
        ledger_groups: cleaned.ledger_groups || existingData.ledger_groups || {
          id: cleaned.group_id || existingData.group_id || 'g_general',
          name: groupName,
          nature: cleaned.nature || existingData.nature || 'Asset'
        }
      };

      // Invalidate and refresh single ledger cache immediately!
      this._singleLedgerCache[id] = { data: mergedLedger, timestamp: Date.now() };

      // Update in-memory ledgers collection cache
      if (companyId) {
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
      return;
    }
    const hasTransactions = await this.checkLedgerTransactions(id, companyId);
    if (hasTransactions) {
      throw new Error('Cannot delete ledger with transactions. Please delete all vouchers associated with this ledger first.');
    }
    await deleteDoc(doc(db, 'ledgers', id));
    this._updateCachedCollection('ledgers', companyId, { id }, 'delete');
    this.trackQuota(companyId, 0, 0, 1);
  },

  // Items
  async getItemById(id: string): Promise<Item | null> {
    const now = Date.now();
    if (this._singleItemCache[id] && (now - this._singleItemCache[id].timestamp < 300000)) { // 5-minute single item cache TTL
      return this._singleItemCache[id].data;
    }
    try {
      const snap = await getDoc(doc(db, 'items', id));
      if (!snap.exists()) return null;
      const data = { ...(snap.data() as any), id: snap.id } as Item;
      this._singleItemCache[id] = { data, timestamp: now };
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `items/${id}`);
      return null;
    }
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
      return this._unitsCache[companyId].data;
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
    const defaults = [
      { name: 'Pcs', formal_name: 'Pieces' },
      { name: 'Kg', formal_name: 'Kilograms' },
      { name: 'Ltr', formal_name: 'Liters' },
      { name: 'Box', formal_name: 'Boxes' },
      { name: 'Nos', formal_name: 'Numbers' }
    ];
    try {
      const existingSnap = await getDocs(query(
        collection(db, 'units'),
        where('companyId', '==', companyId)
      ));
      const existingNames = new Set(existingSnap.docs.map(d => (d.data().name || '').trim().toLowerCase()));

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
      }
      return results;
    } catch (e) {
      console.warn('Error in seedDefaultUnits:', e);
      return [];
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
    this._updateCachedCollection('items', companyId, data, 'add');
    return data;
  },

  async updateItem(id: string, item: any) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const items = this._getDemoData('items');
      const index = items.findIndex((i: any) => i.id === id);
      if (index !== -1) {
        items[index] = {
          ...items[index],
          ...item,
          id,
          opening_qty: item.opening_qty !== undefined ? Number(item.opening_qty) : items[index].opening_qty,
          opening_rate: item.opening_rate !== undefined ? Number(item.opening_rate) : items[index].opening_rate,
          current_stock: item.current_stock !== undefined ? Number(item.current_stock) : items[index].current_stock
        };
        this._saveDemoData('items', items);
      }
      return;
    }
    const itemRef = doc(db, 'items', id);
    const oldSnap = await getDoc(itemRef);
    if (!oldSnap.exists()) {
      await updateDoc(itemRef, item);
      return;
    }
    
    const oldData = oldSnap.data();
    const companyId = oldData.companyId;
    const updates: any = { ...item };
    
    // Ensure numeric values
    if (updates.opening_qty !== undefined) updates.opening_qty = Number(updates.opening_qty) || 0;
    if (updates.opening_rate !== undefined) updates.opening_rate = Number(updates.opening_rate) || 0;

    await updateDoc(itemRef, {
      ...updates,
      updated_at: serverTimestamp(),
      companyId: companyId // Ensure it stays
    });
    if (companyId) {
      this._updateCachedCollection('items', companyId, { id, ...updates }, 'update');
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
      return;
    }
    const hasTransactions = await this.checkItemTransactions(id, companyId);
    if (hasTransactions) {
      throw new Error('Cannot delete item with transactions. Please delete all vouchers associated with this item first.');
    }
    await deleteDoc(doc(db, 'items', id));
    this._updateCachedCollection('items', companyId, { id }, 'delete');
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
      return this._demoCreate('godowns', godown);
    }
    this._godownsCache[companyId] = { data: [], timestamp: 0 }; // Invalidate cache
    const isDuplicate = await this.checkDuplicate('godowns', companyId, 'name', godown.name);
    if (isDuplicate) throw new Error(`Godown "${godown.name}" already exists.`);

    const ref = doc(collection(db, 'godowns'));
    const data = cleanData({ ...godown, id: ref.id, companyId });
    await setDoc(ref, data);
    return data;
  },

  async updateGodown(id: string, godown: any) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._demoUpdate('godowns', id, godown);
    }
    const ref = doc(db, 'godowns', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const companyId = snap.data().companyId;
      if (companyId) this._godownsCache[companyId] = { data: [], timestamp: 0 };
    }
    await updateDoc(ref, godown);
  },

  async deleteGodown(id: string) {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return this._demoDelete('godowns', id);
    }
    const ref = doc(db, 'godowns', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const companyId = snap.data().companyId;
      if (companyId) this._godownsCache[companyId] = { data: [], timestamp: 0 };
    }
    await deleteDoc(ref);
  },

  // Employees
  async getEmployees(companyId: string): Promise<any[]> {
    const now = Date.now();
    if (this._employeesCache[companyId] && (now - this._employeesCache[companyId].timestamp < this._collectionTTL)) {
      return this._employeesCache[companyId].data;
    }
    const result = await this.getCollection('employees', companyId);
    this._employeesCache[companyId] = { data: result, timestamp: now };
    return result;
  },

  async createEmployee(companyId: string, employee: any) {
    this._employeesCache[companyId] = { data: [], timestamp: 0 }; // Invalidate cache
    const isDuplicate = await this.checkDuplicate('employees', companyId, 'name', employee.name);
    if (isDuplicate) throw new Error(`Employee "${employee.name}" already exists.`);

    const ref = doc(collection(db, 'employees'));
    const data = cleanData({ ...employee, id: ref.id, companyId, createdAt: serverTimestamp() });
    await setDoc(ref, data);
    return data;
  },

  async updateEmployee(id: string, employee: any) {
    const ref = doc(db, 'employees', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const companyId = snap.data().companyId;
      if (companyId) {
        this._employeesCache[companyId] = { data: [], timestamp: 0 };
        this._updateCachedCollection('employees', companyId, { id, ...employee }, 'update');
      }
    }
    await updateDoc(ref, { ...cleanData(employee), updatedAt: serverTimestamp() });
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
      this._employeesCache[companyId] = { data: [], timestamp: 0 };
      this._updateCachedCollection('employees', companyId, { id: employeeId, ...empData, ...updatedFields }, 'update');
    }
    return newIncrement;
  },

  async updateEmployeeServiceStatus(companyId: string, employeeId: string, payload: { status?: string; joining_date?: string; resignation_date?: string }) {
    const ref = doc(db, 'employees', employeeId);
    const cleaned = cleanData(payload);
    await updateDoc(ref, { ...cleaned, updatedAt: serverTimestamp() });
    if (companyId) {
      this._employeesCache[companyId] = { data: [], timestamp: 0 };
      this._updateCachedCollection('employees', companyId, { id: employeeId, ...cleaned }, 'update');
    }
  },

  async cleanDuplicateSalarySheets(companyId: string, month: string) {
    const sheets = await this.getSalarySheets(companyId, true);
    const monthSheets = sheets.filter((s: any) => s.month === month);
    const seenEmp = new Map<string, any>();
    const duplicatesToDelete: string[] = [];

    for (const sheet of monthSheets) {
      if (seenEmp.has(sheet.employeeId)) {
        duplicatesToDelete.push(sheet.id);
      } else {
        seenEmp.set(sheet.employeeId, sheet);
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

  async deleteEmployee(id: string) {
    const ref = doc(db, 'employees', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const companyId = snap.data().companyId;
      if (companyId) {
        this._employeesCache[companyId] = { data: [], timestamp: 0 };
        this._updateCachedCollection('employees', companyId, { id }, 'delete');
      }
    }
    await deleteDoc(ref);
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
    const ref = doc(collection(db, 'pay_heads'));
    const docData = cleanData({ ...data, id: ref.id, companyId, createdAt: serverTimestamp() });
    await setDoc(ref, docData);
    this._updateCachedCollection('pay_heads', companyId, docData, 'add');
    return docData;
  },

  async updatePayHead(id: string, data: any, companyId?: string) {
    const cleaned = cleanData(data);
    await updateDoc(doc(db, 'pay_heads', id), { ...cleaned, updatedAt: serverTimestamp() });
    const cId = companyId || data.companyId;
    if (cId) {
      this._updateCachedCollection('pay_heads', cId, { id, ...cleaned }, 'update');
    }
  },

  async deletePayHead(id: string, companyId?: string) {
    await deleteDoc(doc(db, 'pay_heads', id));
    if (companyId) {
      this._updateCachedCollection('pay_heads', companyId, { id }, 'delete');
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

  async bulkCreateAttendance(companyId: string, records: any[]) {
    const batch = writeBatch(db);
    records.forEach(r => {
      const ref = doc(collection(db, 'attendance'));
      const docData = cleanData({ ...r, id: ref.id, companyId, createdAt: serverTimestamp() });
      batch.set(ref, docData);
      this._updateCachedCollection('attendance', companyId, docData, 'add');
    });
    await batch.commit();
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
    const collections = ['salary_sheets', 'pay_heads', 'salary_structures', 'attendance', 'advances', 'loans', 'employee_groups', 'employees'];
    collections.forEach(col => {
      delete this._genericCollectionsCache[`${col}_${companyId}`];
      try {
        localStorage.removeItem(`col_cache_${col}_${companyId}`);
      } catch (e) {}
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

    return {
      salaryExpenseLedger: salaryExpense,
      salaryPayableLedger: salaryPayable,
      advanceAssetLedger: advanceAsset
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
  }) {
    const { salaryExpenseLedger, salaryPayableLedger, advanceAssetLedger } = await this.getOrCreatePayrollLedgers(companyId);
    
    const vDate = runData.date || `${runData.month}-28`;
    const narration = `Monthly compensation processing for ${runData.month} (${runData.employeeCount} employees)`;
    
    const entries: any[] = [
      // Debit Salary Expense for Gross
      {
        ledger_id: salaryExpenseLedger.id,
        ledger_name: salaryExpenseLedger.name,
        debit: Number(runData.totalGross) || 0,
        credit: 0,
        narration: `Gross compensation for ${runData.month}`,
        companyId,
        date: vDate
      },
      // Credit Salary Payable for Net Salary
      {
        ledger_id: salaryPayableLedger.id,
        ledger_name: salaryPayableLedger.name,
        debit: 0,
        credit: Number(runData.totalNet) || 0,
        narration: `Net salary payable for ${runData.month}`,
        companyId,
        date: vDate
      }
    ];

    // Credit Advance Asset for advance deduction if any
    if (Number(runData.totalAdvanceDeduction) > 0) {
      entries.push({
        ledger_id: advanceAssetLedger.id,
        ledger_name: advanceAssetLedger.name,
        debit: 0,
        credit: Number(runData.totalAdvanceDeduction) || 0,
        narration: `Advance recovery for ${runData.month}`,
        companyId,
        date: vDate
      });
    }

    // If loan deductions or other deductions exist, balance to Salary Payable or separate deduction
    const remainderCredit = Number(runData.totalGross) - (Number(runData.totalNet) + Number(runData.totalAdvanceDeduction || 0));
    if (remainderCredit > 0) {
      entries.push({
        ledger_id: salaryPayableLedger.id,
        ledger_name: salaryPayableLedger.name,
        debit: 0,
        credit: remainderCredit,
        narration: `Statutory, loan and other deductions for ${runData.month}`,
        companyId,
        date: vDate
      });
    }

    const voucherData = {
      v_type: 'Journal',
      v_date: vDate,
      narration,
      total_amount: Number(runData.totalGross) || 0,
      companyId
    };

    const result = await this.createVoucher(voucherData, entries);
    
    // Update salary_sheets records with journal voucher link
    if (runData.sheetIds && runData.sheetIds.length > 0 && result?.id) {
      const batch = writeBatch(db);
      for (const sId of runData.sheetIds) {
        batch.update(doc(db, 'salary_sheets', sId), {
          journalVoucherId: result.id,
          journalVoucherNo: result.v_no || result.serial_no || '',
          updatedAt: serverTimestamp()
        });
      }
      await batch.commit();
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
  }) {
    const { salaryPayableLedger } = await this.getOrCreatePayrollLedgers(companyId);
    const narration = `Salary disbursement for ${paymentData.month} via ${paymentData.bankOrCashLedgerName}`;
    
    const entries = [
      {
        ledger_id: salaryPayableLedger.id,
        ledger_name: salaryPayableLedger.name,
        debit: Number(paymentData.totalAmount) || 0,
        credit: 0,
        narration: `Salary paid for ${paymentData.month}`,
        companyId,
        date: paymentData.paymentDate
      },
      {
        ledger_id: paymentData.bankOrCashLedgerId,
        ledger_name: paymentData.bankOrCashLedgerName,
        debit: 0,
        credit: Number(paymentData.totalAmount) || 0,
        narration: `Paid from ${paymentData.bankOrCashLedgerName}`,
        companyId,
        date: paymentData.paymentDate
      }
    ];

    const voucherData = {
      v_type: 'Payment',
      v_date: paymentData.paymentDate,
      narration,
      total_amount: Number(paymentData.totalAmount) || 0,
      companyId
    };

    const result = await this.createVoucher(voucherData, entries);

    if (paymentData.sheetIds && paymentData.sheetIds.length > 0) {
      const batch = writeBatch(db);
      for (const sId of paymentData.sheetIds) {
        batch.update(doc(db, 'salary_sheets', sId), {
          paymentStatus: 'Paid',
          paymentDate: paymentData.paymentDate,
          voucherId: result.id,
          paymentMethod: paymentData.bankOrCashLedgerName,
          updatedAt: serverTimestamp()
        });
      }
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
        let totalValue = stock * (Number(effectiveItemData.opening_rate) || 0);
        let totalQty = stock;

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
            if (!godownId) {
              stock = qty;
              totalQty = stock;
            } else {
              const oldGodownStock = godownBalances[godownId] || 0;
              const adjustment = qty - oldGodownStock;
              stock += adjustment;
              godownBalances[godownId] = qty;
              totalQty += adjustment;
            }
          } else if (mType === 'inward') {
            stock += totalEntryQty;
            totalValue += (qty * rate);
            totalQty += totalEntryQty;
            if (godownId) godownBalances[godownId] = (godownBalances[godownId] || 0) + totalEntryQty;
          } else {
            stock -= totalEntryQty;
            if (godownId) godownBalances[godownId] = (godownBalances[godownId] || 0) - totalEntryQty;
          }
        }
        
        const avgCost = totalQty > 0 ? totalValue / totalQty : (Number(effectiveItemData.opening_rate) || 0);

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

  async getVoucherEntriesByDate(companyId: string, asOnDate: string): Promise<any[]> {
    const cacheKey = `${companyId}_${asOnDate}`;
    const now = Date.now();
    const TTL = 1800000; // 30 minutes
    if (this._voucherEntriesByDateCache && this._voucherEntriesByDateCache[cacheKey] && (now - this._voucherEntriesByDateCache[cacheKey].timestamp < TTL)) {
      return this._voucherEntriesByDateCache[cacheKey].data;
    }
    try {
      const persisted = localStorage.getItem(`entries_by_date_${cacheKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && Array.isArray(parsed.data) && (now - (parsed.timestamp || 0) < TTL)) {
          if (!this._voucherEntriesByDateCache) this._voucherEntriesByDateCache = {};
          this._voucherEntriesByDateCache[cacheKey] = parsed;
          return parsed.data;
        }
      }
    } catch (e) {}

    try {
      const [allEntries, allVouchers] = await Promise.all([
        this.getCollection('voucher_entries', companyId),
        this.getCollection('vouchers', companyId)
      ]);
      const targetDate = parseEntryDate(asOnDate, null);

      const filteredVouchers = allVouchers.filter((v: any) => {
        const vDate = parseEntryDate(v.v_date, v.createdAt);
        return vDate <= targetDate;
      });

      const voucherIds = filteredVouchers.map((v: any) => v.id);
      
      const voucherMap = allVouchers.reduce((acc: any, v: any) => {
        acc[v.id] = v;
        return acc;
      }, {});

      const result = allEntries
        .filter((e: any) => voucherIds.includes(e.voucher_id))
        .map((e: any) => ({
          ...e,
          v_date: voucherMap[e.voucher_id]?.v_date
        }));

      if (!this._voucherEntriesByDateCache) this._voucherEntriesByDateCache = {};
      this._voucherEntriesByDateCache[cacheKey] = { data: result, timestamp: now };
      try {
        localStorage.setItem(`entries_by_date_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
      } catch (e) {}

      return result;
    } catch (error) {
      console.error('Error in getVoucherEntriesByDate:', error);
      return [];
    }
  },

  async getVoucherEntriesByDateRange(companyId: string, startDate: string, endDate: string) {
    const cacheKey = `${companyId}_${startDate}_${endDate}`;
    const now = Date.now();
    const TTL = 1800000; // 30 minutes
    if (this._voucherEntriesByDateRangeCache && this._voucherEntriesByDateRangeCache[cacheKey] && (now - this._voucherEntriesByDateRangeCache[cacheKey].timestamp < TTL)) {
      return this._voucherEntriesByDateRangeCache[cacheKey].data;
    }
    try {
      const persisted = localStorage.getItem(`entries_range_${cacheKey}`);
      if (persisted) {
        const parsed = JSON.parse(persisted);
        if (parsed && Array.isArray(parsed.data) && (now - (parsed.timestamp || 0) < TTL)) {
          if (!this._voucherEntriesByDateRangeCache) this._voucherEntriesByDateRangeCache = {};
          this._voucherEntriesByDateRangeCache[cacheKey] = parsed;
          return parsed.data;
        }
      }
    } catch (e) {}

    try {
      const [allEntries, allVouchers] = await Promise.all([
        this.getCollection('voucher_entries', companyId),
        this.getCollection('vouchers', companyId)
      ]);
      
      const filteredVouchers = allVouchers.filter((v: any) => v.v_date >= startDate && v.v_date <= endDate);
      const voucherIds = filteredVouchers.map((v: any) => v.id);
      
      const voucherMap = allVouchers.reduce((acc: any, v: any) => {
        acc[v.id] = v;
        return acc;
      }, {});
      
      const result = allEntries
        .filter((e: any) => voucherIds.includes(e.voucher_id))
        .map((e: any) => ({
          ...e,
          v_date: voucherMap[e.voucher_id]?.v_date
        }));

      if (!this._voucherEntriesByDateRangeCache) this._voucherEntriesByDateRangeCache = {};
      this._voucherEntriesByDateRangeCache[cacheKey] = { data: result, timestamp: now };
      try {
        localStorage.setItem(`entries_range_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
      } catch (e) {}

      return result;
    } catch (error) {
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

  async getInventoryEntriesByDate(companyId: string, startDate: string, endDate: string): Promise<any[]> {
    try {
      const allEntries = await this.getCollection('inventory_entries', companyId);
      return allEntries.filter((e: any) => {
        const date = e.date || '';
        return date >= startDate && date <= endDate;
      });
    } catch (error) {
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
    if (!forceRefresh) {
      try {
        const stored = localStorage.getItem(`item_inv_entries_${cacheKey}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && Array.isArray(parsed.data) && (now - (parsed.timestamp || 0) < CACHE_TTL)) {
            this._itemInventoryEntriesCache[cacheKey] = parsed;
            return parsed.data;
          }
        }
      } catch (e) {}
    }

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

    try {
      const q = query(
        collection(db, 'inventory_entries'),
        where('companyId', '==', companyId),
        where('item_id', '==', itemId)
      );
      const snap = await getDocs(q);
      let entries = snap.docs.map(d => ({ ...(d.data() as any), id: d.id }));
      this.trackQuota(companyId, snap.size || 1, 0);

      // Fallback check if item_id was stored as number
      if (entries.length === 0 && !isNaN(Number(itemId))) {
        const qNum = query(
          collection(db, 'inventory_entries'),
          where('companyId', '==', companyId),
          where('item_id', '==', Number(itemId))
        );
        const snapNum = await getDocs(qNum);
        if (!snapNum.empty) {
          entries = snapNum.docs.map(d => ({ ...(d.data() as any), id: d.id }));
          this.trackQuota(companyId, snapNum.size || 1, 0);
        }
      }

      this._itemInventoryEntriesCache[cacheKey] = { data: entries, timestamp: now };
      try {
        localStorage.setItem(`item_inv_entries_${cacheKey}`, JSON.stringify({ data: entries, timestamp: now }));
      } catch (e) {}

      return entries;
    } catch (err) {
      console.error('Error in getItemInventoryEntries:', err);
      // Fallback to local storage collection cache if Firestore fails
      try {
        const colStored = localStorage.getItem(`col_cache_${colCacheKey}`);
        if (colStored) {
          const parsed = JSON.parse(colStored);
          if (parsed && Array.isArray(parsed.data)) {
            return parsed.data.filter((e: any) => String(e.item_id) === String(itemId));
          }
        }
      } catch (e) {}
      return [];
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
      if (this._voucherDetailCache[id] && (now - this._voucherDetailCache[id].timestamp < 3600000)) {
        results[id] = this._voucherDetailCache[id].data;
      } else {
        missingIds.push(id);
      }
    });

    // 2. Check localStorage voucher detail caches
    if (missingIds.length > 0) {
      for (let i = missingIds.length - 1; i >= 0; i--) {
        const id = missingIds[i];
        try {
          const stored = localStorage.getItem(`voucher_detail_${id}`);
          if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && parsed.data && (now - (parsed.timestamp || 0) < 3600000)) {
              results[id] = parsed.data;
              this._voucherDetailCache[id] = parsed;
              missingIds.splice(i, 1);
            }
          }
        } catch (e) {}
      }
    }

    // 3. Also check col_cache_vouchers if populated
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
                this._voucherDetailCache[id] = { data: found, timestamp: now };
                missingIds.splice(i, 1);
              }
            }
          }
        }
      } catch (e) {}
    }

    if (missingIds.length === 0) return results;

    // 4. Fetch missing vouchers from Firestore in chunks of 30
    for (let i = 0; i < missingIds.length; i += 30) {
      const chunk = missingIds.slice(i, i + 30);
      try {
        const docSnaps = await Promise.all(chunk.map(id => getDoc(doc(db, 'vouchers', id))));
        const validSnaps = docSnaps.filter(s => s && s.exists());
        this.trackQuota(companyId, validSnaps.length || 1, 0);
        validSnaps.forEach(s => {
          const data = { ...(s.data() as any), id: s.id };
          results[s.id] = data;
          this._voucherDetailCache[s.id] = { data, timestamp: now };
          try {
            localStorage.setItem(`voucher_detail_${s.id}`, JSON.stringify({ data, timestamp: now }));
          } catch (e) {}
        });
      } catch (chunkErr) {
        console.warn('Vouchers chunk fetch failed:', chunkErr);
      }
    }

    return results;
  },

  async getLedgerMovementBeforeDate(companyId: string, ledgerId: string, date: string): Promise<number> {
    const cacheKey = `${companyId}_${ledgerId}_${date}`;
    const now = Date.now();
    if (this._ledgerMovementBeforeDateCache[cacheKey] && (now - this._ledgerMovementBeforeDateCache[cacheKey].timestamp < 3600000)) {
      return this._ledgerMovementBeforeDateCache[cacheKey].data;
    }
    try {
      // Use only equality filters that are more likely to have indexes
      const q = query(
        collection(db, 'voucher_entries'),
        where('companyId', '==', companyId),
        where('ledger_id', '==', ledgerId)
      );
      const snap = await getDocs(q);
      let movement = 0;
      snap.docs.forEach(d => {
        const data = d.data();
        // Filter by date in memory to avoid needing a complex composite index (companyId, ledger_id, date)
        if (data.date && data.date < date) {
          movement += (data.debit || 0) - (data.credit || 0);
        }
      });
      const result = movement;
      this._ledgerMovementBeforeDateCache[cacheKey] = { data: result, timestamp: now };
      return result;
    } catch (error) {
      console.error('Error calculating movement before date:', error);
      return 0;
    }
  },

  async getVoucherWithEntries(companyId: string, ledgerId: string, startDate: string, endDate: string): Promise<any[]> {
    const cacheKey = `${companyId}_${ledgerId}_${startDate}_${endDate}`;
    const now = Date.now();
    if (this._voucherWithEntriesCache[cacheKey] && (now - this._voucherWithEntriesCache[cacheKey].timestamp < 3600000)) {
      return this._voucherWithEntriesCache[cacheKey].data;
    }

    try {
      // 1. Query ONLY the voucher entries for this specific ledger
      const entriesSnap = await getDocs(query(
        collection(db, 'voucher_entries'),
        where('companyId', '==', companyId),
        where('ledger_id', '==', ledgerId)
      ));

      // Filter by date range in memory
      const matchingEntries = entriesSnap.docs
        .map(d => ({ ...(d.data() as any), id: d.id }))
        .filter((e: any) => {
          if (!e.date) return true;
          return e.date >= startDate && e.date <= endDate;
        });

      if (matchingEntries.length === 0) {
        this._voucherWithEntriesCache[cacheKey] = { data: [], timestamp: now };
        return [];
      }

      const targetVoucherIds = Array.from(new Set(matchingEntries.map((e: any) => e.voucher_id).filter(Boolean)));
      if (targetVoucherIds.length === 0) {
        this._voucherWithEntriesCache[cacheKey] = { data: [], timestamp: now };
        return [];
      }

      // 2. Fetch only the matching vouchers and their sibling entries in small chunks (up to 30)
      const vouchers: any[] = [];
      const allSiblingEntries: any[] = [];
      const allInvEntries: any[] = [];

      for (let i = 0; i < targetVoucherIds.length; i += 30) {
        const chunk = targetVoucherIds.slice(i, i + 30);
        const [vSnap, sSnap, iSnap] = await Promise.all([
          getDocs(query(collection(db, 'vouchers'), where('companyId', '==', companyId), where(documentId(), 'in', chunk))),
          getDocs(query(collection(db, 'voucher_entries'), where('companyId', '==', companyId), where('voucher_id', 'in', chunk))),
          getDocs(query(collection(db, 'inventory_entries'), where('companyId', '==', companyId), where('voucher_id', 'in', chunk)))
        ]);
        vouchers.push(...vSnap.docs.map(d => ({ ...(d.data() as any), id: d.id })));
        allSiblingEntries.push(...sSnap.docs.map(d => ({ ...(d.data() as any), id: d.id })));
        allInvEntries.push(...iSnap.docs.map(d => ({ ...(d.data() as any), id: d.id })));
      }

      this.trackQuota(companyId, entriesSnap.size + vouchers.length + allSiblingEntries.length + allInvEntries.length, 0);

      const result = vouchers.map((v: any) => ({
        ...v,
        voucher_entries: allSiblingEntries.filter((e: any) => e.voucher_id === v.id),
        inventory: allInvEntries.filter((i: any) => i.voucher_id === v.id),
        serial_no: v.serial_no || v.auto_serial_no || 0
      })).sort(compareLedgerVouchers);

      this._voucherWithEntriesCache[cacheKey] = { data: result, timestamp: now };
      return result;
    } catch (err) {
      console.error('Error in getVoucherWithEntries:', err);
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

      // We use getDocs instead of onSnapshot for dashboard to save persistent read cost
      const [vouchersSnap, items, ledgers] = await Promise.all([
        getDocs(q),
        this.getItems(companyId, forceRefresh),
        this.getLedgers(companyId, forceRefresh)
      ]);

      const vDocs = vouchersSnap.docs.map(d => d.data());
      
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
      try {
        localStorage.setItem(`dashboard_stats_${cacheKey}`, JSON.stringify({ data: stats, timestamp: now }));
      } catch (e) {}

      return stats;
    } catch (err) {
      console.error('Error getting dashboard stats:', err);
      return { revenue: 0, profit: 0, sales: 0, purchase: 0, payment: 0, receipt: 0, activeLedgers: 0, stockValue: 0, chartData: [] };
    }
  },

  _recentVouchersCache: {} as Record<string, { data: any[], timestamp: number }>,

  async getRecentVouchers(companyId: string, limitCount = 5): Promise<any[]> {
    const cacheKey = `${companyId}_${limitCount}`;
    const now = Date.now();
    
    if (this._recentVouchersCache[cacheKey] && (now - this._recentVouchersCache[cacheKey].timestamp < 600000)) { // 10 minutes TTL (increased from 30s)
      return this._recentVouchersCache[cacheKey].data;
    }

    try {
      const q = query(
        collection(db, 'vouchers'), 
        where('companyId', '==', companyId),
        orderBy('v_date', 'desc'),
        limit(limitCount)
      );
      const snapshot = await getDocs(q);
      const vouchers = snapshot.docs.map(doc => ({ ...(doc.data() as any), id: doc.id }));
      
      if (vouchers.length === 0) return [];

      const vIds = vouchers.map(v => v.id);
      const allInv: any[] = [];
      
      // Only fetch inventory for these specific vouchers
      for (let i = 0; i < vIds.length; i += 30) {
        const chunk = vIds.slice(i, i + 30);
        const invSnap = await getDocs(query(
          collection(db, 'inventory_entries'), 
          where('voucher_id', 'in', chunk)
        ));
        allInv.push(...invSnap.docs.map(d => ({ ...(d.data() as any), id: d.id })));
      }

      const result = vouchers.map(v => {
        const voucherInv = allInv.filter((i: any) => i.voucher_id === v.id);
        return {
          ...v,
          inventory: voucherInv,
          item_names: (v as any).item_names || voucherInv.map((i: any) => i.item_name).filter(Boolean).join(', ')
        };
      });

      this._recentVouchersCache[cacheKey] = { data: result, timestamp: now };
      return result;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'recent_vouchers');
      return [];
    }
  },

  async getVouchersByDateRange(companyId: string, startDate: string, endDate: string): Promise<any[]> {
    const cacheKey = `${companyId}_${startDate}_${endDate}`;
    const now = Date.now();
    const VOUCHER_RANGE_TTL = 1800000; // 30 minutes
    if (this._vouchersByDateRangeCache[cacheKey] && (now - this._vouchersByDateRangeCache[cacheKey].timestamp < VOUCHER_RANGE_TTL)) {
      return this._vouchersByDateRangeCache[cacheKey].data;
    }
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
    try {
      let vouchers: any[] = [];
      let allEntries: any[] = [];
      let allInventory: any[] = [];
      let serialMap: Record<string, number> = {};

      try {
        // Targeted query by company and date range to dramatically cut down document reads
        const vSnap = await getDocs(query(
          collection(db, 'vouchers'),
          where('companyId', '==', companyId),
          where('v_date', '>=', startDate),
          where('v_date', '<=', endDate)
        ));

        this.trackQuota(companyId, vSnap.size || 1, 0);
        vouchers = vSnap.docs.map(d => ({ ...(d.data() as any), id: d.id }));

        if (vouchers.length > 0) {
          const voucherIds = vouchers.map(v => v.id);
          for (let i = 0; i < voucherIds.length; i += 30) {
            const chunk = voucherIds.slice(i, i + 30);
            const [eSnap, iSnap] = await Promise.all([
              getDocs(query(
                collection(db, 'voucher_entries'),
                where('voucher_id', 'in', chunk)
              )),
              getDocs(query(
                collection(db, 'inventory_entries'),
                where('voucher_id', 'in', chunk)
              ))
            ]);
            this.trackQuota(companyId, (eSnap.size + iSnap.size) || 1, 0);
            allEntries.push(...eSnap.docs.map(d => ({ ...d.data(), id: d.id })));
            allInventory.push(...iSnap.docs.map(d => ({ ...d.data(), id: d.id })));
          }
        }
      } catch (targetedErr) {
        console.warn('Targeted query for vouchers by date range failed, using cached fallback:', targetedErr);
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

      const result = vouchers.map((v: any) => {
        return {
          ...v,
          serial_no: v.serial_no || v.auto_serial_no || 0,
          entries: allEntries.filter((e: any) => e.voucher_id === v.id),
          inventory: allInventory.filter((i: any) => i.voucher_id === v.id)
        };
      }).sort(compareLedgerVouchers);

      this._vouchersByDateRangeCache[cacheKey] = { data: result, timestamp: now };
      try {
        localStorage.setItem(`vouchers_range_${cacheKey}`, JSON.stringify({ data: result, timestamp: now }));
      } catch (e) {}
      return result;
    } catch (error) {
      console.error('Error in getVouchersByDateRange:', error);
      return [];
    }
  },

  async getVouchersDetailedByDateRange(companyId: string, startDate: string, endDate: string): Promise<any[]> {
    try {
      const vouchers = await this.getVouchersByDateRange(companyId, startDate, endDate);
      return vouchers; // getVouchersByDateRange already fetches entries and inventory now
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'vouchers');
      return [];
    }
  },

  async getUsers(companyId: string): Promise<any[]> {
    const q = query(collection(db, 'users'), where('companyId', '==', companyId), limit(100));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(docSnap => {
      const data = docSnap.data() as any;
      let role = data.role || 'Admin';
      if (role === 'Founder' && data.email?.toLowerCase() !== 'sapientman46@gmail.com') {
        role = 'Admin';
        updateDoc(doc(db, 'users', docSnap.id), { role: 'Admin' }).catch(err => console.error("Error updating non-founder role:", err));
      }
      return { uid: docSnap.id, ...data, role };
    });
  },

  async getAllUsers(forceRefresh = false): Promise<any[]> {
    const now = Date.now();
    if (!forceRefresh && this._allUsersCache && (now - this._allUsersCache.timestamp < 300000)) {
      return this._allUsersCache.data;
    }
    try {
      const snapshot = await getDocs(query(collection(db, 'users'), limit(500)));
      const users = snapshot.docs.map(docSnap => {
        const data = docSnap.data() as any;
        let role = data.role || 'Admin';
        if (role === 'Founder' && data.email?.toLowerCase() !== 'sapientman46@gmail.com') {
          role = 'Admin';
          updateDoc(doc(db, 'users', docSnap.id), { role: 'Admin' }).catch(err => console.error("Error updating non-founder role:", err));
        }
        return { uid: docSnap.id, ...data, role };
      });
      this._allUsersCache = { data: users, timestamp: now };
      return users;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
      return [];
    }
  },

  async getAllCompanies(forceRefresh = false): Promise<any[]> {
    const now = Date.now();
    if (!forceRefresh && this._allCompaniesCache && (now - this._allCompaniesCache.timestamp < 300000)) {
      return this._allCompaniesCache.data;
    }
    try {
      const snapshot = await getDocs(query(collection(db, 'companies'), limit(200)));
      const companies = snapshot.docs.map(doc => ({ ...(doc.data() as any), id: doc.id }));
      this._allCompaniesCache = { data: companies, timestamp: now };
      return companies;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'companies');
      return [];
    }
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
    const q = query(
      collection(db, 'items'), 
      where('companyId', '==', companyId),
      where('barcode', '==', barcode),
      limit(1)
    );
    const snapshot = await getDocs(q);
    if (snapshot.empty) return null;
    return { ...snapshot.docs[0].data(), id: snapshot.docs[0].id };
  },

  async updateUserRole(uid: string, role: string): Promise<void> {
    const userRef = doc(db, 'users', uid);
    await updateDoc(userRef, { role });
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

      return { uid };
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

  async adminDeleteUser(uid: string) {
    try {
      // We can't delete the Auth account from client-side without admin SDK
      // but we can remove their profile so they can't access the app data
      await deleteDoc(doc(db, 'users', uid));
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

  // Company Management
  async createCompany(userId: string, companyData: any) {
    try {
      const ref = doc(collection(db, 'companies'));
      const data = cleanData({
        ...companyData,
        id: ref.id,
        createdBy: userId,
        ownerId: userId,
        createdAt: serverTimestamp(),
        isAccessEnabled: true,
        subscriptionStatus: 'Trial',
        plan: 'Standard',
        expiryDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] // 15 days trial
      });
      await setDoc(ref, data);
      
      // Update user's current companyId
      const userRef = doc(db, 'users', userId);
      await updateDoc(userRef, { companyId: ref.id });
      
      // Seed default groups for the new company
      await this.seedDefaultGroups(ref.id);
      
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

    try {
      const companyDoc = await getDoc(doc(db, 'companies', companyId));
      if (companyDoc.exists()) {
        return { ...(companyDoc.data() as any), id: companyDoc.id };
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
      const cached = localStorage.getItem('cached_auth_company');
      if (cached) {
        try { return JSON.parse(cached); } catch { /* ignore */ }
      }
      return null;
    }
  },

  async updateCompany(companyId: string, data: any) {
    try {
      if (companyId === 'placeholder') return { ...data, id: companyId };
      
      const ref = doc(db, 'companies', companyId);
      await setDoc(ref, cleanData({
        ...data,
        updatedAt: serverTimestamp()
      }), { merge: true });
      return { ...data, id: companyId };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `companies/${companyId}`);
    }
  },

  async deleteCompany(companyId: string) {
    try {
      const batch = writeBatch(db);
      
      // List of collections to clean up
      const collections = [
        'vouchers', 'voucher_entries', 'inventory_entries', 
        'ledgers', 'ledger_groups', 'items', 'godowns', 
        'units', 'activity_log', 'settings', 'users'
      ];

      for (const colName of collections) {
        let q = query(collection(db, colName), where('companyId', '==', companyId));
        const snap = await getDocs(q);
        snap.docs.forEach(d => {
          // Special protection for Founder: do not delete their user profile
          if (colName === 'users' && d.data().email === 'sapientman46@gmail.com') {
            return;
          }
          batch.delete(d.ref);
        });
      }

      // Delete the company document itself
      batch.delete(doc(db, 'companies', companyId));

      await batch.commit();
      return { success: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `companies/${companyId}`);
    }
  },

  async deleteUserAccount(userId: string) {
    try {
      const batch = writeBatch(db);
      
      // 1. Find all companies created by this user
      const companiesQuery = query(collection(db, 'companies'), where('createdBy', '==', userId));
      const companiesSnap = await getDocs(companiesQuery);
      
      // 2. For each company, delete all its data
      for (const companyDoc of companiesSnap.docs) {
        const companyId = companyDoc.id;
        const collections = [
          'vouchers', 'voucher_entries', 'inventory_entries', 
          'ledgers', 'ledger_groups', 'items', 'godowns', 
          'units', 'activity_log', 'settings', 'users'
        ];

        for (const colName of collections) {
          const q = query(collection(db, colName), where('companyId', '==', companyId));
          const snap = await getDocs(q);
          snap.docs.forEach(d => batch.delete(d.ref));
        }
        batch.delete(companyDoc.ref);
      }

      // 3. Delete the user profile
      batch.delete(doc(db, 'users', userId));

      await batch.commit();
      
      // 4. Delete Auth account (if possible)
      // Note: Client-side auth deletion requires recent login.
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

      return { success: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${userId}`);
    }
  },

  async getUserCompanies(userId: string) {
    try {
      // Fetch companies where user is owner
      const qOwner = query(collection(db, 'companies'), where('ownerId', '==', userId));
      const snapOwner = await getDocs(qOwner);
      
      // Fetch companies where user is creator
      const qCreator = query(collection(db, 'companies'), where('createdBy', '==', userId));
      const snapCreator = await getDocs(qCreator);
      
      const companiesMap = new Map();
      
      snapOwner.docs.forEach(doc => {
        companiesMap.set(doc.id, { ...(doc.data() as any), id: doc.id });
      });
      
      snapCreator.docs.forEach(doc => {
        if (!companiesMap.has(doc.id)) {
          companiesMap.set(doc.id, { ...(doc.data() as any), id: doc.id });
        }
      });
      
      return Array.from(companiesMap.values());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'companies');
      return [];
    }
  },

  async switchCompany(userId: string, companyId: string) {
    try {
      const userRef = doc(db, 'users', userId);
      await updateDoc(userRef, { companyId });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
    }
  },

  // Settings
  async getSettings(companyId: string) {
    if (!companyId) return null;
    try {
      const persisted = localStorage.getItem(`swr_settings_${companyId}`);
      if (persisted) {
        return JSON.parse(persisted);
      }
    } catch (e) {}

    try {
      const ref = doc(db, 'settings', companyId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data();
        try {
          localStorage.setItem(`swr_settings_${companyId}`, JSON.stringify(data));
        } catch (e) {}
        return data;
      }
      return null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `settings/${companyId}`);
    }
  },

  async updateSettings(companyId: string, settings: any) {
    try {
      const ref = doc(db, 'settings', companyId);
      const settingsToSave = { ...settings };
      delete settingsToSave.appVersion; // App version is a system config, not company config
      await setDoc(ref, cleanData({ ...settingsToSave, companyId }), { merge: true });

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
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `settings/${companyId}`);
    }
  },

  async getRolePermissions(companyId: string): Promise<Record<string, string[]> | null> {
    try {
      if (!companyId) return null;
      const ref = doc(db, 'settings', companyId, 'config', 'role_permissions');
      const snap = await getDoc(ref);
      return snap.exists() ? snap.data() as Record<string, string[]> : null;
    } catch (error) {
      console.error('Error fetching role permissions:', error);
      return null;
    }
  },

  async updateRolePermissions(companyId: string, permissions: Record<string, string[]>) {
    try {
      if (!companyId) return;
      const ref = doc(db, 'settings', companyId, 'config', 'role_permissions');
      await setDoc(ref, cleanData({ ...permissions, updatedAt: serverTimestamp() }));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `settings/${companyId}/config/role_permissions`);
    }
  },

  // System Configuration
  async getSystemConfig() {
    try {
      const snap = await getDoc(doc(db, 'system', 'config'));
      if (snap.exists()) return snap.data();
      return {
        statusOnlineText: 'Status: Online',
        statusOfflineText: 'Status: Offline',
        statusErrorText: 'Database Error',
        appVersion: LATEST_VERSION || 'v1.8.5'
      };
    } catch (error) {
      console.error('Error getting system config:', error);
      return {
        statusOnlineText: 'Status: Online',
        statusOfflineText: 'Status: Offline',
        statusErrorText: 'Database Error',
        appVersion: LATEST_VERSION || 'v1.8.5'
      };
    }
  },

  async updateSystemConfig(config: any) {
    try {
      await setDoc(doc(db, 'system', 'config'), cleanData(config), { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'system/config');
    }
  },

  async getCompanyUsers(companyId: string, forceRefresh = false): Promise<UserProfile[]> {
    return (await this.getUsersByCompany(companyId, forceRefresh)) as UserProfile[];
  },

  async updateTargetAmount(uid: string, target_amount: number) {
    try {
      const userRef = doc(db, 'users', uid);
      await updateDoc(userRef, { target_amount });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  },

  _notificationsCache: {} as Record<string, { data: AppNotification[]; timestamp: number }>,

  // Notifications
  async getNotifications(userId: string, companyId: string, isSuperAdmin: boolean, forceRefresh = false): Promise<AppNotification[]> {
    const cacheKey = `${userId}_${companyId}_${isSuperAdmin}`;
    const now = Date.now();
    const TTL = 300000; // 5 minutes cache
    if (!forceRefresh && this._notificationsCache && this._notificationsCache[cacheKey] && (now - this._notificationsCache[cacheKey].timestamp < TTL)) {
      return this._notificationsCache[cacheKey].data;
    }

    try {
      let allNotifications: AppNotification[] = [];

      if (isSuperAdmin) {
        const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(50));
        const snapshot = await getDocs(q);
        allNotifications = snapshot.docs.map(doc => {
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
        // For non-admins, fetch targeted notifications with strict caps
        const qAll = query(collection(db, 'notifications'), where('targetType', '==', 'all'), limit(20));
        const qCompany = query(collection(db, 'notifications'), where('targetType', '==', 'company'), where('targetId', '==', companyId), limit(20));
        const qUser = query(collection(db, 'notifications'), where('targetType', '==', 'user'), where('targetId', '==', userId), limit(20));
        
        const [snapAll, snapCompany, snapUser] = await Promise.all([
          getDocs(qAll),
          getDocs(qCompany),
          getDocs(qUser)
        ]);
        
        const uniqueDocs = new Map();
        [...snapAll.docs, ...snapCompany.docs, ...snapUser.docs].forEach(doc => {
          uniqueDocs.set(doc.id, doc);
        });

        allNotifications = Array.from(uniqueDocs.values()).map(doc => {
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
      
      let finalResult = allNotifications;
      if (!isSuperAdmin) {
        const nowDate = new Date();
        finalResult = allNotifications.filter(n => {
          if (n.status === 'draft') return false;
          if (n.status === 'scheduled' && n.scheduledAt && n.scheduledAt > nowDate) return false;
          return true;
        });
      }

      if (!this._notificationsCache) this._notificationsCache = {};
      this._notificationsCache[cacheKey] = { data: finalResult, timestamp: now };
      return finalResult;
    } catch (error) {
      console.error('Error fetching notifications:', error);
      return [];
    }
  },

  subscribeToNotifications(userId: string, companyId: string, isSuperAdmin: boolean, callback: (notifications: AppNotification[]) => void) {
    if (isSuperAdmin) {
      const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'));
      return onSnapshot(q, (snapshot) => {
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
        callback(notifications);
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, 'notifications');
      });
    } else {
      // For non-admins, we'll use a simpler approach for real-time
      // Since we can't easily combine multiple onSnapshot queries into one sorted list with Firestore's client SDK
      // we'll just listen to the 'all' notifications for real-time updates and refresh the others
      const qAll = query(collection(db, 'notifications'), where('targetType', '==', 'all'));
      return onSnapshot(qAll, async () => {
        const data = await this.getNotifications(userId, companyId, false);
        callback(data);
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, 'notifications');
      });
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
      this._notificationsCache = {};
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'notifications');
    }
  },

  async updateNotification(id: string, updates: Partial<AppNotification>) {
    try {
      await updateDoc(doc(db, 'notifications', id), updates);
      this._notificationsCache = {};
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
    }
  },

  async deleteNotification(id: string) {
    try {
      await deleteDoc(doc(db, 'notifications', id));
      this._notificationsCache = {};
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `notifications/${id}`);
    }
  },

  async markNotificationAsRead(id: string, userId: string) {
    try {
      await updateDoc(doc(db, 'notifications', id), {
        readBy: arrayUnion(userId)
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
    }
  },

  async markNotificationAsUnread(id: string, userId: string) {
    try {
      await updateDoc(doc(db, 'notifications', id), {
        readBy: arrayRemove(userId)
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
    }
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
            machineName: data.machineName
          }];
        }
        return { ...(doc.data() as any), id: doc.id } as unknown as PrintingOrder;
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
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'orders');
    }
  },

  async convertToFinishGoods(companyId: string, orderId: string) {
    try {
      const orderRef = doc(db, 'orders', orderId);
      const orderSnap = await getDoc(orderRef);
      if (!orderSnap.exists()) throw new Error('Order not found');
      const order = orderSnap.data() as PrintingOrder;
      if (order.isConvertedToFinishGoods) return;

      const items = order.items || [{
        itemId: order.itemId!,
        itemName: order.itemName!,
        quantity: order.quantity!,
        printDesign: order.printDesign
      }];

      const batch = writeBatch(db);

      for (const item of items) {
        if (!item.itemId) continue;

        // Reduce raw stock
        batch.update(doc(db, 'items', item.itemId), { current_stock: increment(-item.quantity) });

        const finishGoodName = item.printDesign 
          ? `${item.itemName} - ${item.printDesign}`
          : item.itemName;

        // Check if exists
        const q = query(collection(db, 'items'), where('companyId', '==', companyId), where('name', '==', finishGoodName));
        const qSnap = await getDocs(q);

        if (!qSnap.empty) {
          batch.update(qSnap.docs[0].ref, { current_stock: increment(item.quantity) });
        } else {
          // Create new
          const newRef = doc(collection(db, 'items'));
          const rawItemSnap = await getDoc(doc(db, 'items', item.itemId));
          const rawItemData = rawItemSnap.data() as Item;
          
          batch.set(newRef, cleanData({
            id: newRef.id,
            companyId,
            name: finishGoodName,
            unit_name: rawItemData?.unit_name || 'Pcs',
            unit_id: rawItemData?.unit_id || '',
            current_stock: item.quantity,
            avg_cost: rawItemData?.avg_cost || 0,
            category: 'Finish Goods',
            createdAt: serverTimestamp()
          }));
        }
      }

      batch.update(orderRef, { isConvertedToFinishGoods: true, updatedAt: serverTimestamp() });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `orders/${orderId}/conversion`);
    }
  },

  async updateOrder(id: string, updates: Partial<PrintingOrder>) {
    try {
      await updateDoc(doc(db, 'orders', id), {
        ...updates,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${id}`);
    }
  },

  async deleteOrder(id: string) {
    try {
      await deleteDoc(doc(db, 'orders', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `orders/${id}`);
    }
  },

  // Machine Management
  async getMachines(companyId: string): Promise<PrintingMachine[]> {
    try {
      const q = query(collection(db, 'machines'), where('companyId', '==', companyId));
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ ...(doc.data() as any), id: doc.id } as unknown as PrintingMachine));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'machines');
      return [];
    }
  },

  async getUniquePrintDesigns(companyId: string): Promise<string[]> {
    try {
      const q = query(collection(db, 'orders'), where('companyId', '==', companyId));
      const snapshot = await getDocs(q);
      const designs = new Set<string>();
      snapshot.docs.forEach(doc => {
        const design = doc.data().printDesign;
        if (design) designs.add(design);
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
        where('clientId', '==', clientId)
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
      const data = {
        ...machine,
        id: ref.id,
        createdAt: serverTimestamp(),
        status: machine.status || 'Idle'
      };
      await setDoc(ref, data);
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'machines');
    }
  },

  async updateMachine(id: string, updates: Partial<PrintingMachine>) {
    try {
      await updateDoc(doc(db, 'machines', id), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `machines/${id}`);
    }
  },

  async deleteMachine(id: string) {
    try {
      await deleteDoc(doc(db, 'machines', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `machines/${id}`);
    }
  },

  async updateUserPermissions(userId: string, permissions: string[]) {
    try {
      await updateDoc(doc(db, 'users', userId), { permissions });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
    }
  },

  async getUsersByCompany(companyId: string, forceRefresh = false): Promise<any[]> {
    if (!companyId) return [];
    const now = Date.now();
    // Cache for 30s instead of 30m so user usage and quota metrics reflect promptly; bypass if forceRefresh is true
    if (!forceRefresh && this._usersCache[companyId] && (now - this._usersCache[companyId].timestamp < 30000)) {
      return this._usersCache[companyId].data;
    }

    try {
      const q = query(collection(db, 'users'), where('companyId', '==', companyId), limit(500));
      const snapshot = await getDocs(q);

      // Deduplicate by email in case of multiple auth documents (e.g., admin pre-creation vs Google sign-in)
      const usersMap = new Map<string, any>();
      snapshot.docs.forEach(docSnap => {
        const uData = docSnap.data() as any;
        const emailKey = (uData.email || '').toLowerCase().trim();
        const userObj = { uid: docSnap.id, id: docSnap.id, ...uData };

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
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
      return [];
    }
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
  async getMenuConfig(forceRefresh = false): Promise<MenuConfig | null> {
    if (this._menuConfigCache && !forceRefresh) return this._menuConfigCache;
    
    // Check localStorage first
    try {
      const persisted = localStorage.getItem('swr_system_menu');
      if (persisted && !this._menuConfigCache) {
        this._menuConfigCache = deduplicateMenuConfig(JSON.parse(persisted));
      }
    } catch (e) {}

    try {
      const menuDoc = await getDoc(doc(db, 'system', 'menu'));
      if (menuDoc.exists()) {
        const data = menuDoc.data() as MenuConfig;
        const cleaned = deduplicateMenuConfig(data);
        this._menuConfigCache = cleaned;
        try {
          localStorage.setItem('swr_system_menu', JSON.stringify(cleaned));
        } catch (e) {}
        return cleaned;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'system/menu');
    }
    return this._menuConfigCache;
  },

  async updateMenuConfig(config: MenuConfig): Promise<void> {
    try {
      const cleaned = deduplicateMenuConfig(config);
      this._menuConfigCache = cleaned;
      try {
        localStorage.setItem('swr_system_menu', JSON.stringify(cleaned));
      } catch (e) {}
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
    // 1. Immediately invoke with the memory or localStorage cache to prevent visual flashing
    let cache: MenuConfig | null = this._menuConfigCache;
    if (!cache) {
      try {
        const persisted = localStorage.getItem('swr_system_menu');
        if (persisted) {
          cache = deduplicateMenuConfig(JSON.parse(persisted));
          this._menuConfigCache = cache;
        }
      } catch (e) {}
    }

    if (cache) {
      callback(cache);
    }

    // 2. Fetch fresh config in the background and trigger callback if changed/loaded
    this.getMenuConfig(true).then((fresh) => {
      if (fresh) {
        callback(fresh);
      }
    });

    return () => {};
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
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `subscription_plans/${id}`);
    }
  },

  async deleteSubscriptionPlan(id: string) {
    try {
      await deleteDoc(doc(db, 'subscription_plans', id));
      this._subscriptionPlansCache = null;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `subscription_plans/${id}`);
    }
  },

  async getCompanySubscription(companyId: string): Promise<SubscriptionPlan | null> {
    try {
      const companyDoc = await getDoc(doc(db, 'companies', companyId));
      if (!companyDoc.exists()) return null;
      const planId = companyDoc.data().subscriptionPlanId;
      if (!planId) return null;
      const planDoc = await getDoc(doc(db, 'subscription_plans', planId));
      if (!planDoc.exists()) return null;
      return { ...(planDoc.data() as any), id: planDoc.id } as SubscriptionPlan;
    } catch (error) {
      console.error('Error fetching company subscription:', error);
      return null;
    }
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
          return parsed.count;
        }
      }
    } catch (e) {}

    try {
      const q = query(collection(db, colName), where('companyId', '==', companyId));
      const snapshot = await getCountFromServer(q);
      const count = snapshot.data().count;

      this._collectionCountCache[countKey] = { count, timestamp: now };
      try {
        localStorage.setItem(`cache_count_${countKey}`, JSON.stringify({ count, timestamp: now }));
      } catch (e) {}

      return count;
    } catch (error) {
      console.warn(`Error getting server count for ${colName}:`, error);
      // Fallback: If quota has been exceeded or database is offline, catch silently and return 0
      return 0;
    }
  },

  async updateCompanySubscription(companyId: string, updates: any) {
    try {
      await updateDoc(doc(db, 'companies', companyId), {
        ...updates,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `companies/${companyId}`);
    }
  },

  // Subscription Orders
  async createSubscriptionOrder(order: any) {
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
      return data;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'subscription_orders');
    }
  },

  async getSubscriptionOrders(companyId?: string, forceRefresh = false): Promise<any[]> {
    const cacheKey = companyId || '__all__';
    const now = Date.now();
    if (!forceRefresh && this._subscriptionOrdersCache && this._subscriptionOrdersCache[cacheKey] && (now - this._subscriptionOrdersCache[cacheKey].timestamp < 300000)) {
      return this._subscriptionOrdersCache[cacheKey].data;
    }
    try {
      let q;
      if (companyId) {
        q = query(collection(db, 'subscription_orders'), where('companyId', '==', companyId), orderBy('createdAt', 'desc'), limit(50));
      } else {
        q = query(collection(db, 'subscription_orders'), orderBy('createdAt', 'desc'), limit(100));
      }
      const snapshot = await getDocs(q);
      const orders = snapshot.docs.map(doc => ({ ...(doc.data() as any), id: doc.id }));
      if (!this._subscriptionOrdersCache) this._subscriptionOrdersCache = {};
      this._subscriptionOrdersCache[cacheKey] = { data: orders, timestamp: now };
      return orders;
    } catch (error) {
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
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `subscription_orders/${id}`);
    }
  },

  async deleteSubscriptionOrder(id: string) {
    try {
      await deleteDoc(doc(db, 'subscription_orders', id));
      this._subscriptionOrdersCache = {};
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `subscription_orders/${id}`);
    }
  },
  // Cache for search results to save quota
  _searchVouchersCache: { companyId: '', data: [] as any[], timestamp: 0 },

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
        const voucherMap = new Map<string, any>();
        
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
        try {
          const persisted = localStorage.getItem(`cache_search_vouchers_${companyId}`);
          if (persisted) {
            const parsed = JSON.parse(persisted);
            if (parsed && Array.isArray(parsed.data)) {
              parsed.data.forEach((v: any) => v && v.id && voucherMap.set(v.id, v));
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

        // 4. If voucherMap is empty, fetch initial 100 recent vouchers from Firestore
        if (voucherMap.size === 0) {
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
        // perform a single targeted indexed Firestore query (1-5 docs max)
        if (matchedVouchers.length === 0 && !isDemoModeActive) {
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
              extraDocs.push(...snap.docs.map(d => ({ ...d.data(), id: d.id })));
            } catch (e) {}
          }

          if (extraDocs.length > 0) {
            extraDocs.forEach(d => {
              voucherMap.set(d.id, d);
            });
            vouchersList = Array.from(voucherMap.values());
            matchedVouchers = extraDocs.filter(matchesVoucher);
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
  getTaxRates: async function(companyId: string): Promise<TaxRate[]> {
    return this.getCollection('tax_rates', companyId);
  },

  createTaxRate: async function(data: Partial<TaxRate>): Promise<string> {
    try {
      const docRef = await addDoc(collection(db, 'tax_rates'), {
        ...data,
        createdAt: serverTimestamp()
      });
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'tax_rates');
      return '';
    }
  },

  // --- CRM ---
  getLeads: async function(companyId: string): Promise<Lead[]> {
    return this.getCollection('leads', companyId);
  },

  createLead: async function(data: Partial<Lead>): Promise<string> {
    try {
      const docRef = await addDoc(collection(db, 'leads'), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'leads');
      return '';
    }
  },

  addInteraction: async function(data: Partial<Interaction>): Promise<string> {
    try {
      const docRef = await addDoc(collection(db, 'interactions'), {
        ...data,
        createdAt: serverTimestamp()
      });
      // Update lead last contact
      if (data.leadId) {
        await updateDoc(doc(db, 'leads', data.leadId), {
          lastContactDate: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'interactions');
      return '';
    }
  },

  // --- SUPPLY CHAIN ---
  getPurchaseOrders: async function(companyId: string): Promise<PurchaseOrder[]> {
    return this.getCollection('purchase_orders', companyId);
  },

  createPurchaseOrder: async function(data: Partial<PurchaseOrder>): Promise<string> {
    try {
      const docRef = await addDoc(collection(db, 'purchase_orders'), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'purchase_orders');
      return '';
    }
  },

  deletePurchaseOrder: async function(id: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'purchase_orders', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `purchase_orders/${id}`);
    }
  },

  updateLead: async function(id: string, data: Partial<Lead>): Promise<void> {
    try {
      await updateDoc(doc(db, 'leads', id), {
        ...data,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `leads/${id}`);
    }
  },

  deleteLead: async function(id: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'leads', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `leads/${id}`);
    }
  },

  // --- INVENTORY ---
  getAllBatches: async function(companyId: string): Promise<Batch[]> {
    try {
      const q = query(collection(db, 'batches'), where('companyId', '==', companyId));
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as Batch));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'batches');
      return [];
    }
  },

  getAllSerialNumbers: async function(companyId: string): Promise<SerialNumber[]> {
    try {
      const q = query(collection(db, 'serial_numbers'), where('companyId', '==', companyId));
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as SerialNumber));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'serial_numbers');
      return [];
    }
  },

  getBatches: async function(itemId: string, companyId: string): Promise<Batch[]> {
    try {
      const q = query(
        collection(db, 'batches'),
        where('item_id', '==', itemId),
        where('companyId', '==', companyId)
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as Batch));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'batches');
      return [];
    }
  },

  getSerialNumbers: async function(itemId: string, companyId: string): Promise<SerialNumber[]> {
    try {
      const q = query(
        collection(db, 'serial_numbers'),
        where('item_id', '==', itemId),
        where('companyId', '==', companyId),
        where('status', '==', 'Available')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as SerialNumber));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'serial_numbers');
      return [];
    }
  },

  // --- AI INSIGHTS ---
  getAIInsights: async function(prompt: string, dataContext: any): Promise<string> {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const model = 'gemini-3.1-flash-lite';
      const fullPrompt = `
        You are an AI ERP Expert. Analyze the following business data and provide insights.
        Context: ${JSON.stringify(dataContext)}
        User Question: ${prompt}
        
        Provide a concise, professional analysis in Markdown format.
      `;
      
      const response = await ai.models.generateContent({
        model,
        contents: [fullPrompt]
      });
      
      return response.text || 'Unable to generate insights at this time.';
    } catch (error) {
      console.error('AI Insights Error:', error);
      return 'AI Insights service is temporarily unavailable.';
    }
  },

  // --- QUOTA TRACKING ---
  isQuotaError(err: any): boolean {
    if (!err) return false;
    const msg = (err.message || String(err)).toLowerCase();
    const code = (err.code || '').toLowerCase();
    return msg.includes('quota exceeded') ||
           msg.includes('resource_exhausted') ||
           msg.includes('resource-exhausted') ||
           msg.includes('quota metric') ||
           msg.includes('database quota exceeded') ||
           code.includes('resource-exhausted');
  },

  isQuotaExceeded(companyId?: string): boolean {
    if (typeof localStorage === 'undefined') return false;
    if (localStorage.getItem('erp_is_demo_mode') === 'true') return false;
    try {
      const cachedProfile = localStorage.getItem('cached_auth_profile');
      if (cachedProfile) {
        const profile = JSON.parse(cachedProfile);
        // ONLY the system founder / super admin is exempt from company quota lock
        // Company Admins, Managers, and Staff MUST be constrained by their company's quota!
        if (profile?.email?.toLowerCase() === 'sapientman46@gmail.com' || profile?.role === 'Founder' || profile?.isSuperAdmin) {
          return false;
        }
      }
    } catch (e) {}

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

  async resetQuotaNow(companyId: string): Promise<void> {
    if (!companyId) return;
    try {
      const companyRef = doc(db, 'companies', companyId);
      const now = Date.now();
      await updateDoc(companyRef, {
        quotaUsed: 0,
        quotaReads: 0,
        quotaWrites: 0,
        quotaDeletes: 0,
        quotaLastReset: now,
        quotaLastResetDateStr: new Date(now).toISOString(),
        quotaResetRequested: false,
        quotaResetRequestedAt: null
      });
      localStorage.removeItem('company_quota_exceeded');
      localStorage.removeItem(`unsaved_quota_${companyId}`);
      try {
        const cached = localStorage.getItem('cached_auth_company');
        if (cached) {
          const comp = JSON.parse(cached);
          comp.quotaUsed = 0;
          comp.quotaReads = 0;
          comp.quotaWrites = 0;
          comp.quotaDeletes = 0;
          comp.quotaResetRequested = false;
          localStorage.setItem('cached_auth_company', JSON.stringify(comp));
        }
      } catch (e) {}

      // Mark any pending reset requests for this company as completed
      try {
        const reqQuery = query(collection(db, 'quota_reset_requests'), where('companyId', '==', companyId), where('status', '==', 'pending'));
        const reqSnap = await getDocs(reqQuery);
        const updatePromises = reqSnap.docs.map(d => updateDoc(d.ref, {
          status: 'completed',
          completedAt: now
        }));
        await Promise.all(updatePromises);
      } catch (err) {
        console.warn('Could not mark quota_reset_requests as completed:', err);
      }

      // Reset individual users' quotaUsed for this company
      try {
        const usersQuery = query(collection(db, 'users'), where('companyId', '==', companyId));
        const usersSnap = await getDocs(usersQuery);
        if (!usersSnap.empty) {
          const b = firestoreWriteBatch(db);
          usersSnap.docs.forEach(uDoc => {
            b.update(uDoc.ref, { quotaUsed: 0 });
          });
          await b.commit();
        }
        // Also reset local profile quota
        const cachedProf = localStorage.getItem('cached_auth_profile');
        if (cachedProf) {
          const p = JSON.parse(cachedProf);
          p.quotaUsed = 0;
          localStorage.setItem('cached_auth_profile', JSON.stringify(p));
        }
      } catch (uErr) {
        console.warn('Could not reset users quotaUsed:', uErr);
      }

      window.dispatchEvent(new CustomEvent('company_quota_reset_success'));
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

      if (resetUsage) {
        const extraFields: any = {
          quotaLimit: numLimit,
          quotaResetRequested: false,
          quotaResetRequestedAt: null,
          quotaApprovedAt: now,
          quotaApprovedBy: founderEmail,
        };
        const resetSuccess = await this.executeSafeQuotaReset(companyId, now, extraFields);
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
        window.dispatchEvent(new CustomEvent('company_quota_reset_success'));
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

  async requestQuotaReset(companyId: string, companyName: string, requestedBy: { name?: string; email?: string; userId?: string; quotaUsed?: number; quotaLimit?: number }): Promise<string> {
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
          message: `${requestedBy.email || 'A user'} from "${companyName}" has requested a quota reset.`,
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

  async getQuotaResetRequests(forceRefresh = false): Promise<any[]> {
    const now = Date.now();
    if (!forceRefresh && this._quotaResetRequestsCache && (now - this._quotaResetRequestsCache.timestamp < 300000)) {
      return this._quotaResetRequestsCache.data;
    }
    try {
      const q = query(collection(db, 'quota_reset_requests'), orderBy('createdAt', 'desc'), limit(100));
      const snap = await getDocs(q);
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      this._quotaResetRequestsCache = { data: list, timestamp: now };
      return list;
    } catch (err) {
      // Fallback without ordering in case index is pending
      try {
        const snap = await getDocs(query(collection(db, 'quota_reset_requests'), limit(100)));
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0));
        this._quotaResetRequestsCache = { data: list, timestamp: now };
        return list;
      } catch (e) {
        console.error('Error fetching quota reset requests:', e);
        return [];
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
    return this.getMostRecent100PM(now);
  },

  getMostRecent100PM(now: Date): Date {
    // 01:00 PM BST (Asia/Dhaka) is exactly 07:00 AM UTC (synchronized with Firestore midnight PDT quota reset)
    const tz = "Asia/Dhaka";
    try {
      const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        year: "numeric",
        month: "numeric",
        day: "numeric",
      });
      const parts = formatter.formatToParts(now);
      const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));

      const today100PM = new Date(
        Date.UTC(
          parseInt(map.year),
          parseInt(map.month) - 1,
          parseInt(map.day),
          7,
          0,
          0,
          0
        )
      );

      if (now.getTime() >= today100PM.getTime()) {
        return today100PM;
      } else {
        const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const yParts = formatter.formatToParts(yesterday);
        const yMap = Object.fromEntries(yParts.map((p) => [p.type, p.value]));
        return new Date(
          Date.UTC(
            parseInt(yMap.year),
            parseInt(yMap.month) - 1,
            parseInt(yMap.day),
            7,
            0,
            0,
            0
          )
        );
      }
    } catch (e) {
      const fallback = new Date(now);
      fallback.setUTCHours(7, 0, 0, 0);
      if (now.getTime() >= fallback.getTime()) {
        return fallback;
      } else {
        return new Date(fallback.getTime() - 24 * 60 * 60 * 1000);
      }
    }
  },

  async _approvePendingResetRequests(
    companyId: string,
    now: number,
    numLimit: number,
    resetUsage: boolean,
    founderEmail: string
  ) {
    try {
      const reqQuery = query(
        collection(db, 'quota_reset_requests'),
        where('companyId', '==', companyId),
        where('status', '==', 'pending')
      );
      const reqSnap = await getDocs(reqQuery);
      const updatePromises = reqSnap.docs.map(d => updateDoc(d.ref, {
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

  async _performUsersReset(companyId: string) {
    try {
      const usersQuery = query(collection(db, 'users'), where('companyId', '==', companyId));
      const usersSnap = await getDocs(usersQuery);
      if (!usersSnap.empty) {
        const b = firestoreWriteBatch(db);
        usersSnap.docs.forEach(uDoc => {
          b.update(uDoc.ref, { quotaUsed: 0 });
        });
        await b.commit();
      }
      const cachedProf = localStorage.getItem('cached_auth_profile');
      if (cachedProf) {
        const p = JSON.parse(cachedProf);
        p.quotaUsed = 0;
        localStorage.setItem('cached_auth_profile', JSON.stringify(p));
      }
    } catch (uErr) {
      console.warn("[QUOTA] Error resetting users in executeSafeQuotaReset:", uErr);
    }
  },

  async executeSafeQuotaReset(
    companyId: string,
    resetTimestamp: number,
    extraCompanyFields?: Record<string, any>
  ): Promise<boolean> {
    if (!companyId || companyId === "placeholder" || companyId === "test") return false;

    // 1. Wait for in-flight flush for this company to complete
    if (this._flushingCompanies && this._flushingCompanies[companyId]) {
      try {
        await this._flushingCompanies[companyId];
      } catch (e) {
        console.warn(`[QUOTA] In-flight flush await warning before reset on ${companyId}:`, e);
      }
    }

    // 2. Pre-reset flush drain: ensure any pending unpersisted buffer is committed before reset
    let drainAttempts = 0;
    while (this._hasPendingQuotaBuffer(companyId) && drainAttempts < 10) {
      drainAttempts++;
      const drained = await this._executeCompanyFlush(companyId);
      if (!drained) {
        console.warn(`[QUOTA] Pre-reset flush failed for company ${companyId}. Aborting reset to prevent data loss.`);
        return false;
      }
    }

    if (this._hasPendingQuotaBuffer(companyId)) {
      console.warn(`[QUOTA] Buffer could not be completely drained for company ${companyId}. Aborting reset.`);
      return false;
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
        quotaLastReset: resetTimestamp,
        quotaLastResetDateStr: new Date(resetTimestamp).toISOString(),
        ...(extraCompanyFields || {})
      };

      await this._performDocUpdate(companyRef, resetPayload);

      // Clean up localStorage flags without wiping telemetry tracked during updateDoc
      try {
        localStorage.removeItem('company_quota_exceeded');
        const storedKey = `unsaved_quota_${companyId}`;
        const existing = localStorage.getItem(storedKey);
        if (existing) {
          try {
            const parsed = JSON.parse(existing);
            if (!parsed.reads && !parsed.writes && !parsed.deletes) {
              localStorage.removeItem(storedKey);
            }
          } catch (e) {
            localStorage.removeItem(storedKey);
          }
        }
      } catch (e) {}

      // Keep cached_auth_company in sync with new cycle (retaining any ops arrived during reset write)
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
            comp.quotaLastReset = resetTimestamp;
            comp.quotaLastResetDateStr = new Date(resetTimestamp).toISOString();
            if (extraCompanyFields && extraCompanyFields.quotaLimit !== undefined) {
              comp.quotaLimit = extraCompanyFields.quotaLimit;
            }
            if (extraCompanyFields && extraCompanyFields.quotaResetRequested !== undefined) {
              comp.quotaResetRequested = extraCompanyFields.quotaResetRequested;
            }
            localStorage.setItem('cached_auth_company', JSON.stringify(comp));
          }
        }
      } catch (e) {}

      // Also reset team members' quotaUsed for this company
      await this._performUsersReset(companyId);

      console.log(`[QUOTA] Successfully executed safe quota reset in Firestore for company ${companyId}.`);
      return true;
    } catch (err) {
      console.warn(`[QUOTA] Error in executeSafeQuotaReset for company ${companyId}:`, err);
      return false;
    } finally {
      this._resettingCompanies[companyId] = false;
      // If new telemetry arrived in buffer during reset write, schedule flush for new cycle
      if (this._hasPendingQuotaBuffer(companyId)) {
        setTimeout(() => {
          this.flushCompanyQuota(companyId).catch(e => console.warn('[QUOTA] Chained post-reset flush error:', e));
        }, 500);
      }
    }
  },

  async resetCompanyQuota(companyId: string, resetTimestamp: number) {
    if (!companyId || companyId === "placeholder" || companyId === "test") return;
    try {
      const ok = await this.executeSafeQuotaReset(companyId, resetTimestamp);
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
      console.log(`[QUOTA] Successfully updated quota limit for company ${companyId} to ${quotaLimit}`);
    } catch (err) {
      console.error("[QUOTA] Error updating company quota limit:", err);
      throw err;
    }
  },

  async updateUserQuotaLimit(userId: string, quotaLimit: number) {
    if (!userId) return;
    try {
      const userRef = doc(db, "users", userId);
      await updateDoc(userRef, {
        quotaLimit: Number(quotaLimit)
      });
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
    if (!companyId || companyId === "placeholder" || companyId === "test") return;
    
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
          localData = JSON.parse(existing);
          if (!localData.hourly) localData.hourly = {};
        } catch (e) {}
      }
      localData.reads += reads;
      localData.writes += writes;
      localData.deletes += deletes;
      if (!localData.hourly[slotKey]) localData.hourly[slotKey] = { reads: 0, writes: 0, deletes: 0 };
      localData.hourly[slotKey].reads += reads;
      localData.hourly[slotKey].writes += writes;
      localData.hourly[slotKey].deletes += deletes;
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

    const buffer = this._quotaBuffer[companyId];
    if (!buffer || (buffer.reads === 0 && buffer.writes === 0 && buffer.deletes === 0)) return true;

    const MAX_FLUSH_READS = 1000;
    const MAX_FLUSH_WRITES = 500;
    const MAX_FLUSH_DELETES = 500;
    const MAX_FLUSH_USED = 2000;

    // 1. Calculate clamped chunk for this flush
    let readsToSave = Math.min(Math.max(0, buffer.reads), MAX_FLUSH_READS);
    let writesToSave = Math.min(Math.max(0, buffer.writes), MAX_FLUSH_WRITES);
    let deletesToSave = Math.min(Math.max(0, buffer.deletes), MAX_FLUSH_DELETES);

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
        const s = buffer.hourly[slotK];
        if (!s) continue;
        const rChunk = Math.min(Math.max(0, s.reads || 0), remainingHourlyReads);
        const wChunk = Math.min(Math.max(0, s.writes || 0), remainingHourlyWrites);
        const dChunk = Math.min(Math.max(0, s.deletes || 0), remainingHourlyDeletes);

        if (rChunk > 0 || wChunk > 0 || dChunk > 0) {
          hourlyToSave[slotK] = { reads: rChunk, writes: wChunk, deletes: dChunk };
          remainingHourlyReads -= rChunk;
          remainingHourlyWrites -= wChunk;
          remainingHourlyDeletes -= dChunk;

          // Deduct allocated chunk from buffer.hourly
          s.reads = Math.max(0, (s.reads || 0) - rChunk);
          s.writes = Math.max(0, (s.writes || 0) - wChunk);
          s.deletes = Math.max(0, (s.deletes || 0) - dChunk);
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

      let limitVal = 10000;
      let isUnlimited = false;
      let currentUsed = 0;
      try {
        const cachedComp = localStorage.getItem('cached_auth_company');
        if (cachedComp) {
          const parsed = JSON.parse(cachedComp);
          if (parsed.id === companyId || parsed.companyId === companyId) {
            limitVal = parsed.quotaLimit !== undefined ? Number(parsed.quotaLimit) : 10000;
            isUnlimited = limitVal === -1;
            currentUsed = parsed.quotaUsed || 0;
          }
        }
      } catch (e) {}

      if (!isUnlimited && currentUsed >= limitVal) {
        const storedKey = `unsaved_quota_${companyId}`;
        localStorage.removeItem(storedKey);
        return true;
      }

      const updatePayload: Record<string, any> = {
        quotaReads: increment(readsToSave),
        quotaWrites: increment(writesToSave),
        quotaDeletes: increment(deletesToSave),
        quotaUsed: increment(addedOps),
      };

      Object.keys(hourlyToSave).forEach(slotK => {
        const s = hourlyToSave[slotK];
        if (s.reads > 0) updatePayload[`quotaHourly.${slotK}.reads`] = increment(s.reads);
        if (s.writes > 0) updatePayload[`quotaHourly.${slotK}.writes`] = increment(s.writes);
        if (s.deletes > 0) updatePayload[`quotaHourly.${slotK}.deletes`] = increment(s.deletes);
      });

      await this._performDocUpdate(companyRef, updatePayload);

      // Keep local cache in sync with updated quota metrics
      try {
        const cachedComp = localStorage.getItem('cached_auth_company');
        if (cachedComp) {
          const parsed = JSON.parse(cachedComp);
          if (parsed.id === companyId || parsed.companyId === companyId) {
            parsed.quotaUsed = (parsed.quotaUsed || 0) + addedOps;
            parsed.quotaReads = (parsed.quotaReads || 0) + readsToSave;
            parsed.quotaWrites = (parsed.quotaWrites || 0) + writesToSave;
            parsed.quotaDeletes = (parsed.quotaDeletes || 0) + deletesToSave;
            localStorage.setItem('cached_auth_company', JSON.stringify(parsed));
          }
        }
      } catch (e) {}

      // Keep active user's Firestore usage in sync reliably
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
          if (targetUid) {
            await setDoc(doc(db, 'users', targetUid), {
              quotaUsed: increment(addedOps)
            }, { merge: true });
          }

          if (targetEmail) {
            try {
              const emailQuery = query(collection(db, 'users'), where('email', '==', targetEmail), limit(5));
              const emailSnap = await getDocs(emailQuery);
              for (const uDoc of emailSnap.docs) {
                if (uDoc.id !== targetUid) {
                  await setDoc(uDoc.ref, {
                    quotaUsed: increment(addedOps)
                  }, { merge: true });
                }
              }
            } catch (emErr) {
              console.warn('[QUOTA] Email sync fallback note:', emErr);
            }
          }

          if (this._usersCache && this._usersCache[companyId]?.data) {
            this._usersCache[companyId].data.forEach(u => {
              const uEmail = (u.email || '').toLowerCase().trim();
              if ((targetUid && u.uid === targetUid) || (targetEmail && uEmail === targetEmail)) {
                u.quotaUsed = (u.quotaUsed || 0) + addedOps;
              }
            });
          }
        }
      } catch (uErr) {
        console.warn('[QUOTA] Failed to update user quotaUsed:', uErr);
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
      console.warn(`[QUOTA] Failed to flush quota buffer for ${companyId}:`, e);
      // Put back in buffer on failure to retry next time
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
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('unsaved_quota_')) {
            const companyId = key.replace('unsaved_quota_', '');
            const raw = localStorage.getItem(key);
            if (raw) {
              try {
                const data = JSON.parse(raw);
                if (data && (data.reads > 0 || data.writes > 0 || data.deletes > 0)) {
                  if (!this._quotaBuffer[companyId]) {
                    this._quotaBuffer[companyId] = { reads: 0, writes: 0, deletes: 0, hourly: {} };
                  }
                  this._quotaBuffer[companyId].reads += data.reads || 0;
                  this._quotaBuffer[companyId].writes += data.writes || 0;
                  this._quotaBuffer[companyId].deletes += data.deletes || 0;
                  if (data.hourly) {
                    if (!this._quotaBuffer[companyId].hourly) this._quotaBuffer[companyId].hourly = {};
                    Object.keys(data.hourly).forEach(sK => {
                      if (!this._quotaBuffer[companyId].hourly![sK]) {
                        this._quotaBuffer[companyId].hourly![sK] = { reads: 0, writes: 0, deletes: 0 };
                      }
                      this._quotaBuffer[companyId].hourly![sK].reads += data.hourly[sK].reads || 0;
                      this._quotaBuffer[companyId].hourly![sK].writes += data.hourly[sK].writes || 0;
                      this._quotaBuffer[companyId].hourly![sK].deletes += data.hourly[sK].deletes || 0;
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

  clearAllCaches: function() {
    // 1. Reset all in-memory caches to empty objects
    this._serialsCache = {};
    this._ledgersCache = {};
    this._itemsCache = {};
    this._godownsCache = {};
    this._employeesCache = {};
    this._unitsCache = {};
    this._dashboardStatsCache = {};
    this._ledgerGroupsCache = {};
    this._voucherTypesCache = {};
    this._stockGroupsCache = {};
    this._stockCategoriesCache = {};
    this._employeeGroupsCache = {};
    this._usersCache = {};
    this._singleLedgerCache = {};
    this._singleItemCache = {};
    this._genericCollectionsCache = {};
    this._vouchersByDateRangeCache = {};
    this._vouchersByTypeCache = {};
    this._vouchersByGroupCache = {};
    this._ledgerBalanceCache = {};
    this._voucherDetailCache = {};
    this._voucherWithEntriesCache = {};
    this._ledgerMovementBeforeDateCache = {};
    this._itemStatsCache = {};
    this._cashBankSummaryCache = {};
    this._voucherEntriesByDateCache = {};
    this._voucherEntriesByDateRangeCache = {};
    this._groupSummaryCache = {};
    this._notificationsCache = {};
    this._flushingCompanies = {};
    this._pendingFlushCompanies = {};
    this._resettingCompanies = {};
    this._quotaBuffer = {};
    if (this._quotaTimer) {
      clearTimeout(this._quotaTimer);
      this._quotaTimer = null;
    }

    // 2. Clear relevant localStorage caches without logging out
    const preserveKeys = ['theme', 'app_language', 'erp_is_demo_mode', 'erp_demo_visitor', 'erp_demo_db', 'erp_demo_db_initialized'];
    const keysToRemove: string[] = [];
    
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      
      // Preserve Firebase auth/login, theme, app language, and demo mode keys
      if (
        key.startsWith('firebase:') || 
        key.includes('auth') || 
        preserveKeys.includes(key)
      ) {
        continue;
      }
      keysToRemove.push(key);
    }
    
    keysToRemove.forEach(key => localStorage.removeItem(key));
    console.log('App caches cleared successfully.');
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
