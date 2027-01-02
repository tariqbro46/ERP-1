/**
 * TallyFlow ERP — Unified L1/L2 Cache Service
 *
 * - L1: Bounded in-memory LRU cache (zero serialization cost, instant reads)
 * - In-flight Promise deduplication: collapses concurrent identical requests into 1 call
 * - L2: IndexedDB persistence with automatic non-blocking fallback to memory/localStorage
 *       when IndexedDB is unavailable, blocked, or corrupted.
 * - Versioned keys (`v1.9.9.58`), strict TTL validation, and size/eviction guards.
 */

export const CACHE_SCHEMA_VERSION = 'v1.9.9.58';
const IDB_DB_NAME = 'tallyflow_erp_cache_v1';
const IDB_DB_VERSION = 1;
const IDB_STORE_NAME = 'cache_entries';

const DEFAULT_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_MEMORY_ENTRIES = 250;
const MAX_IDB_ENTRIES = 300;
const MAX_IDB_ENTRY_BYTES = 2 * 1024 * 1024; // 2 MB per entry
const MAX_LS_FALLBACK_BYTES = 256 * 1024; // 256 KB per entry on localStorage fallback
const LS_FALLBACK_PREFIX = `tf_c2_${CACHE_SCHEMA_VERSION}_`;
const IDB_OPEN_TIMEOUT_MS = 1500;

export interface CacheEnvelope<T = any> {
  key: string;
  version: string;
  timestamp: number;
  ttlMs: number;
  sizeBytes: number;
  lastAccessed: number;
  data: T;
}

export interface CacheSetOptions {
  ttlMs?: number;
  persist?: boolean;
  allowLocalStorageFallback?: boolean;
}

export interface CacheGetOptions {
  ttlMs?: number;
  allowStale?: boolean;
  checkL2?: boolean;
  /** When false, read bypasses telemetry counters (useful for internal fallbacks, writes, or isolated docs hydration). */
  trackTelemetry?: boolean;
}

export interface CacheClearOptions {
  /** Raw key prefixes to preserve during clear(). Defaults to ['docs_screenshots_']. */
  preservePrefixes?: string[];
}

export interface CacheFetchOptions extends CacheSetOptions {
  forceRefresh?: boolean;
  fallbackOnError?: boolean;
}

export interface CacheTelemetrySnapshot {
  l1Hits: number;
  l2Hits: number;
  misses: number;
  deduped: number;
  evictions: number;
  staleFallbacks: number;
  legacyHits: number;
  hitRatePct: number;
  memoryEntries: number;
}

const DEFAULT_PRESERVE_PREFIXES = ['docs_screenshots_'];

const memoryCache = new Map<string, CacheEnvelope<any>>();
const inFlightRequests = new Map<string, Promise<any>>();

const telemetry = {
  l1Hits: 0,
  l2Hits: 0,
  misses: 0,
  deduped: 0,
  evictions: 0,
  staleFallbacks: 0,
  legacyHits: 0,
};

export function getCacheTelemetry(): CacheTelemetrySnapshot {
  const totalHits = telemetry.l1Hits + telemetry.l2Hits;
  const totalLookups = totalHits + telemetry.misses;
  const hitRatePct = totalLookups > 0 ? Math.round((totalHits / totalLookups) * 1000) / 10 : 0;
  return {
    l1Hits: telemetry.l1Hits,
    l2Hits: telemetry.l2Hits,
    misses: telemetry.misses,
    deduped: telemetry.deduped,
    evictions: telemetry.evictions,
    staleFallbacks: telemetry.staleFallbacks,
    legacyHits: telemetry.legacyHits,
    hitRatePct,
    memoryEntries: memoryCache.size,
  };
}

export function resetCacheTelemetry(): void {
  telemetry.l1Hits = 0;
  telemetry.l2Hits = 0;
  telemetry.misses = 0;
  telemetry.deduped = 0;
  telemetry.evictions = 0;
  telemetry.staleFallbacks = 0;
  telemetry.legacyHits = 0;
}

export function recordLegacyCacheHit(): void {
  telemetry.legacyHits += 1;
}

let idbPromise: Promise<IDBDatabase | null> | null = null;
let idbRetryAfterTs = 0;
let idbConsecutiveFailures = 0;
const IDB_RETRY_BACKOFF_MS = [5000, 15000, 30000];
let idbWriteCount = 0;

// Monotonic epoch counters prevent stale async idbSet() writes from resurrecting removed/cleared keys
let globalClearEpoch = 0;
const keyEpochs = new Map<string, number>();
const pendingIdbWrites = new Map<string, number>();
const MAX_KEY_EPOCHS = 500;

function pruneKeyEpochs(): void {
  if (keyEpochs.size <= MAX_KEY_EPOCHS) return;
  for (const key of Array.from(keyEpochs.keys())) {
    if (keyEpochs.size <= MAX_KEY_EPOCHS) break;
    if (!pendingIdbWrites.has(key) && !memoryCache.has(key)) {
      keyEpochs.delete(key);
    }
  }
}

function bumpKeyEpoch(vKey: string): number {
  const next = (keyEpochs.get(vKey) || 0) + 1;
  keyEpochs.delete(vKey);
  keyEpochs.set(vKey, next);
  pruneKeyEpochs();
  return next;
}

function isProtectedRawOrVersionedKey(key: string): boolean {
  const versionedPreserve = DEFAULT_PRESERVE_PREFIXES.map((p) => buildVersionedKey(p));
  return versionedPreserve.some((vp) => vp && key.startsWith(vp));
}

function estimateSizeBytes(value: any): number {
  try {
    const serialized = JSON.stringify(value);
    if (!serialized) return 0;
    return serialized.length * 2; // Rough UTF-16 byte estimate
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export function buildVersionedKey(rawKey: string): string {
  const cleaned = String(rawKey || '').trim();
  const prefix = `${CACHE_SCHEMA_VERSION}:`;
  return cleaned.startsWith(prefix) ? cleaned : `${prefix}${cleaned}`;
}

function isExpired(entry: CacheEnvelope<any> | null | undefined, overrideTtlMs?: number): boolean {
  if (!entry || typeof entry !== 'object') return true;
  if (entry.version !== CACHE_SCHEMA_VERSION) return true;
  const ts = Number(entry.timestamp || 0);
  if (!ts || Number.isNaN(ts)) return true;
  const effectiveTtl = typeof overrideTtlMs === 'number' ? overrideTtlMs : Number(entry.ttlMs || DEFAULT_TTL_MS);
  if (effectiveTtl <= 0) return true;
  return Date.now() - ts >= effectiveTtl;
}

function touchMemoryEntry<T>(key: string, entry: CacheEnvelope<T>): void {
  entry.lastAccessed = Date.now();
  memoryCache.delete(key);
  memoryCache.set(key, entry);
  while (memoryCache.size > MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    memoryCache.delete(oldestKey);
    telemetry.evictions += 1;
  }
}

function isQuotaError(err: any): boolean {
  return Boolean(
    err?.name === 'QuotaExceededError' ||
      err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err?.code === 22 ||
      err?.code === 1014 ||
      String(err || '').toLowerCase().includes('quota')
  );
}

function canUseIndexedDB(): boolean {
  return Date.now() >= idbRetryAfterTs && typeof window !== 'undefined' && typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function markIdbTemporarilyUnavailable(): void {
  const backoffIdx = Math.min(idbConsecutiveFailures, IDB_RETRY_BACKOFF_MS.length - 1);
  idbConsecutiveFailures += 1;
  idbRetryAfterTs = Date.now() + IDB_RETRY_BACKOFF_MS[backoffIdx];
  idbPromise = null;
}

function openIdb(): Promise<IDBDatabase | null> {
  if (!canUseIndexedDB()) return Promise.resolve(null);
  if (idbPromise) return idbPromise;

  idbPromise = new Promise<IDBDatabase | null>((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      if (!db) {
        markIdbTemporarilyUnavailable();
      } else {
        idbConsecutiveFailures = 0;
      }
      resolve(db);
    };

    const timer = setTimeout(() => {
      finish(null);
    }, IDB_OPEN_TIMEOUT_MS);

    try {
      const request = indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);

      request.onupgradeneeded = () => {
        try {
          const db = request.result;
          if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
            const store = db.createObjectStore(IDB_STORE_NAME, { keyPath: 'key' });
            store.createIndex('lastAccessed', 'lastAccessed', { unique: false });
          }
        } catch {
          // If schema upgrade fails, let onerror/timeout trigger fallback
        }
      };

      request.onsuccess = () => {
        clearTimeout(timer);
        const db = request.result;
        if (settled) {
          // Timed out earlier; close late handle so we never leak an open connection
          try {
            db.close();
          } catch {}
          return;
        }
        db.onversionchange = () => {
          try {
            db.close();
          } catch {}
          idbPromise = null;
        };
        finish(db);
      };

      request.onerror = () => {
        clearTimeout(timer);
        finish(null);
      };

      request.onblocked = () => {
        clearTimeout(timer);
        finish(null);
      };
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });

  return idbPromise;
}

function readLocalStorageFallback<T>(vKey: string): CacheEnvelope<T> | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${LS_FALLBACK_PREFIX}${vKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== CACHE_SCHEMA_VERSION) {
      window.localStorage.removeItem(`${LS_FALLBACK_PREFIX}${vKey}`);
      return null;
    }
    return parsed;
  } catch {
    try {
      window.localStorage.removeItem(`${LS_FALLBACK_PREFIX}${vKey}`);
    } catch {}
    return null;
  }
}

function writeLocalStorageFallback<T>(vKey: string, envelope: CacheEnvelope<T>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (envelope.sizeBytes > MAX_LS_FALLBACK_BYTES) return;
  const storageKey = `${LS_FALLBACK_PREFIX}${vKey}`;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(envelope));
  } catch (err) {
    if (!isQuotaError(err)) return;
    // Evict expired tf_c2_ fallback entries first, then retry once
    try {
      const expiredKeys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (!k || !k.startsWith('tf_c2_')) continue;
        const innerKey = k.startsWith(LS_FALLBACK_PREFIX) ? k.slice(LS_FALLBACK_PREFIX.length) : '';
        if (innerKey && isProtectedRawOrVersionedKey(innerKey)) continue;
        const raw = window.localStorage.getItem(k);
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw) as CacheEnvelope<any>;
          if (isExpired(parsed)) expiredKeys.push(k);
        } catch {
          expiredKeys.push(k);
        }
      }
      expiredKeys.forEach((k) => {
        try { window.localStorage.removeItem(k); } catch {}
      });
      window.localStorage.setItem(storageKey, JSON.stringify(envelope));
    } catch {
      // Non-blocking fallback failure
    }
  }
}

function removeLocalStorageFallback(vKey: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(`${LS_FALLBACK_PREFIX}${vKey}`);
  } catch {}
}

async function idbGet<T>(vKey: string): Promise<CacheEnvelope<T> | null> {
  const db = await openIdb();
  if (!db) return null;

  return new Promise<CacheEnvelope<T> | null>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(vKey);

      req.onsuccess = () => {
        const result = req.result as CacheEnvelope<T> | undefined;
        if (!result || typeof result !== 'object' || result.version !== CACHE_SCHEMA_VERSION) {
          if (result !== undefined) {
            void idbDelete(vKey);
          }
          resolve(null);
          return;
        }
        resolve(result);
      };

      req.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      markIdbTemporarilyUnavailable();
      resolve(null);
    }
  });
}

async function idbSet<T>(envelope: CacheEnvelope<T>, writeKeyEpoch: number, writeClearEpoch: number): Promise<boolean> {
  if (envelope.sizeBytes > MAX_IDB_ENTRY_BYTES) return false;
  const isProtected = isProtectedRawOrVersionedKey(envelope.key);
  const db = await openIdb();
  if (!db) return false;
  if ((!isProtected && writeClearEpoch !== globalClearEpoch) || (keyEpochs.get(envelope.key) || 0) !== writeKeyEpoch) {
    return true; // Superseded by a newer set/remove/clear; skip writing without triggering LS fallback
  }

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.put(envelope);

      req.onsuccess = () => {
        if ((!isProtected && writeClearEpoch !== globalClearEpoch) || (keyEpochs.get(envelope.key) || 0) !== writeKeyEpoch) {
          void idbDelete(envelope.key);
          resolve(true);
          return;
        }
        idbWriteCount += 1;
        if (idbWriteCount % 25 === 0) {
          void pruneIdbIfNeeded();
        }
        resolve(true);
      };

      req.onerror = (event) => {
        if (isQuotaError(req.error || (event as any)?.target?.error)) {
          void pruneIdbIfNeeded(true);
        }
        resolve(false);
      };

      tx.onabort = () => resolve(false);
    } catch (err) {
      if (isQuotaError(err)) {
        void pruneIdbIfNeeded(true);
      } else {
        markIdbTemporarilyUnavailable();
      }
      resolve(false);
    }
  });
}

async function idbDelete(vKey: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const req = tx.objectStore(IDB_STORE_NAME).delete(vKey);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDeleteByPrefix(versionedPrefix: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        const key = String(cursor.key || '');
        if (key.startsWith(versionedPrefix)) {
          try {
            cursor.delete();
          } catch {}
        }
        cursor.continue();
      };
      req.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function pruneIdbIfNeeded(aggressive = false): Promise<void> {
  const db = await openIdb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      const allEntries: Array<{ key: string; lastAccessed: number; expired: boolean }> = [];
      const req = store.openCursor();

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          const remaining: Array<{ key: string; lastAccessed: number }> = [];
          for (const item of allEntries) {
            if (item.expired) {
              try {
                store.delete(item.key);
                telemetry.evictions += 1;
              } catch {}
            } else {
              remaining.push({ key: item.key, lastAccessed: item.lastAccessed });
            }
          }
          const targetCap = aggressive ? Math.floor(MAX_IDB_ENTRIES * 0.6) : MAX_IDB_ENTRIES;
          if (remaining.length > targetCap) {
            remaining.sort((a, b) => a.lastAccessed - b.lastAccessed);
            const removeCount = remaining.length - targetCap;
            for (let i = 0; i < removeCount; i++) {
              try {
                store.delete(remaining[i].key);
                telemetry.evictions += 1;
              } catch {}
            }
          }
          resolve();
          return;
        }
        const val = cursor.value as CacheEnvelope<any>;
        const entryKey = String(cursor.key || '');
        if (!isProtectedRawOrVersionedKey(entryKey)) {
          allEntries.push({
            key: entryKey,
            lastAccessed: Number(val?.lastAccessed || val?.timestamp || 0),
            expired: isExpired(val),
          });
        }
        cursor.continue();
      };

      req.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export const cacheService = {
  version: CACHE_SCHEMA_VERSION,

  getCacheTelemetry,
  resetCacheTelemetry,
  recordLegacyCacheHit,

  /**
   * Collapses concurrent identical async requests into a single in-flight Promise.
   */
  dedupeInFlight<T>(rawKey: string, fetcher: () => Promise<T>): Promise<T> {
    const vKey = buildVersionedKey(rawKey);
    const existing = inFlightRequests.get(vKey);
    if (existing) {
      telemetry.deduped += 1;
      return existing as Promise<T>;
    }
    const promise = Promise.resolve()
      .then(fetcher)
      .finally(() => {
        inFlightRequests.delete(vKey);
      });
    inFlightRequests.set(vKey, promise);
    return promise;
  },

  /**
   * Synchronous L1 (memory) read with optional localStorage fallback check.
   */
  getSync<T = any>(rawKey: string, options: CacheGetOptions = {}): T | null {
    const vKey = buildVersionedKey(rawKey);
    const shouldTrack = options.trackTelemetry !== false;
    const mem = memoryCache.get(vKey);
    if (mem) {
      const expired = isExpired(mem, options.ttlMs);
      if (!expired || options.allowStale) {
        touchMemoryEntry(vKey, mem);
        if (shouldTrack) {
          if (expired) {
            telemetry.staleFallbacks += 1;
          } else {
            telemetry.l1Hits += 1;
          }
        }
        return mem.data as T;
      }
      memoryCache.delete(vKey);
    }

    if (options.checkL2 !== false) {
      const lsEntry = readLocalStorageFallback<T>(vKey);
      if (lsEntry) {
        const expired = isExpired(lsEntry, options.ttlMs);
        if (!expired || options.allowStale) {
          touchMemoryEntry(vKey, lsEntry);
          if (shouldTrack) {
            if (expired) {
              telemetry.staleFallbacks += 1;
            } else {
              telemetry.l2Hits += 1;
            }
          }
          return lsEntry.data;
        }
        removeLocalStorageFallback(vKey);
      }
    }

    if (shouldTrack) {
      telemetry.misses += 1;
    }
    return null;
  },

  /**
   * Asynchronous L1 -> L2 (IndexedDB) -> localStorage fallback read.
   */
  async get<T = any>(rawKey: string, options: CacheGetOptions = {}): Promise<T | null> {
    const vKey = buildVersionedKey(rawKey);
    const shouldTrack = options.trackTelemetry !== false;
    const mem = memoryCache.get(vKey);
    if (mem) {
      if (!isExpired(mem, options.ttlMs)) {
        touchMemoryEntry(vKey, mem);
        if (shouldTrack) telemetry.l1Hits += 1;
        return mem.data as T;
      }
      if (!options.allowStale) {
        memoryCache.delete(vKey);
      }
    }

    if (options.checkL2 !== false) {
      const idbEntry = await idbGet<T>(vKey);
      if (idbEntry) {
        if (!isExpired(idbEntry, options.ttlMs)) {
          touchMemoryEntry(vKey, idbEntry);
          if (shouldTrack) telemetry.l2Hits += 1;
          return idbEntry.data;
        }
        if (options.allowStale) {
          if (shouldTrack) telemetry.staleFallbacks += 1;
          return idbEntry.data;
        }
        void idbDelete(vKey);
      }

      const lsEntry = readLocalStorageFallback<T>(vKey);
      if (lsEntry) {
        if (!isExpired(lsEntry, options.ttlMs)) {
          touchMemoryEntry(vKey, lsEntry);
          if (shouldTrack) telemetry.l2Hits += 1;
          return lsEntry.data;
        }
        if (options.allowStale) {
          if (shouldTrack) telemetry.staleFallbacks += 1;
          return lsEntry.data;
        }
        removeLocalStorageFallback(vKey);
      }
    }

    if (options.allowStale && mem) {
      if (shouldTrack) telemetry.staleFallbacks += 1;
      return mem.data as T;
    }

    if (shouldTrack) telemetry.misses += 1;
    return null;
  },

  /**
   * Write value to L1 memory immediately and persist asynchronously to L2 IndexedDB
   * (with safe fallback to localStorage if IndexedDB is unavailable or fails).
   */
  set<T = any>(rawKey: string, data: T, options: CacheSetOptions = {}): void {
    if (data === undefined) return;
    const vKey = buildVersionedKey(rawKey);
    const now = Date.now();
    const sizeBytes = estimateSizeBytes(data);
    if (!Number.isFinite(sizeBytes)) return;

    const envelope: CacheEnvelope<T> = {
      key: vKey,
      version: CACHE_SCHEMA_VERSION,
      timestamp: now,
      ttlMs: typeof options.ttlMs === 'number' ? options.ttlMs : DEFAULT_TTL_MS,
      sizeBytes,
      lastAccessed: now,
      data,
    };

    touchMemoryEntry(vKey, envelope);

    if (options.persist === false) return;

    const writeKeyEpoch = bumpKeyEpoch(vKey);
    const writeClearEpoch = globalClearEpoch;
    const isProtected = isProtectedRawOrVersionedKey(vKey);
    const allowLsFallback = options.allowLocalStorageFallback !== false;
    pendingIdbWrites.set(vKey, (pendingIdbWrites.get(vKey) || 0) + 1);
    void idbSet(envelope, writeKeyEpoch, writeClearEpoch)
      .then((storedInIdb) => {
        if (
          !storedInIdb &&
          allowLsFallback &&
          (isProtected || writeClearEpoch === globalClearEpoch) &&
          (keyEpochs.get(vKey) || 0) === writeKeyEpoch
        ) {
          writeLocalStorageFallback(vKey, envelope);
        }
      })
      .finally(() => {
        const remaining = (pendingIdbWrites.get(vKey) || 1) - 1;
        if (remaining <= 0) {
          pendingIdbWrites.delete(vKey);
        } else {
          pendingIdbWrites.set(vKey, remaining);
        }
      });
  },

  /**
   * Remove a single versioned cache entry from L1, L2 IndexedDB, and fallback localStorage.
   */
  remove(rawKey: string): void {
    const vKey = buildVersionedKey(rawKey);
    bumpKeyEpoch(vKey);
    memoryCache.delete(vKey);
    inFlightRequests.delete(vKey);
    const forcePrefix = `${vKey}::force_`;
    for (const key of Array.from(inFlightRequests.keys())) {
      if (key.startsWith(forcePrefix)) {
        inFlightRequests.delete(key);
      }
    }
    removeLocalStorageFallback(vKey);
    void idbDelete(vKey);
  },

  /**
   * Invalidate all entries matching a raw key prefix across L1, L2, and fallback storage.
   */
  invalidateByPrefix(rawPrefix: string): void {
    const vPrefix = buildVersionedKey(rawPrefix);
    for (const key of Array.from(memoryCache.keys())) {
      if (key.startsWith(vPrefix)) {
        bumpKeyEpoch(key);
        memoryCache.delete(key);
      }
    }
    for (const key of Array.from(keyEpochs.keys())) {
      if (key.startsWith(vPrefix)) {
        bumpKeyEpoch(key);
      }
    }
    for (const key of Array.from(inFlightRequests.keys())) {
      if (key.startsWith(vPrefix)) {
        inFlightRequests.delete(key);
      }
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      const lsPrefix = `${LS_FALLBACK_PREFIX}${vPrefix}`;
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(lsPrefix)) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => {
        try {
          window.localStorage.removeItem(k);
        } catch {}
      });
    }
    void idbDeleteByPrefix(vPrefix);
  },

  /**
   * Clears versioned L1/L2 cache entries managed by cacheService.
   * Preserves protected namespaces (default: ['docs_screenshots_']) unless explicitly overridden.
   */
  clear(options: CacheClearOptions = {}): void {
    globalClearEpoch += 1;
    const preservePrefixes = Array.isArray(options.preservePrefixes)
      ? options.preservePrefixes
      : DEFAULT_PRESERVE_PREFIXES;
    const versionedPreserve = preservePrefixes.map((p) => buildVersionedKey(p));
    const isProtectedKey = (vKey: string) =>
      versionedPreserve.some((vp) => vp && vKey.startsWith(vp));

    if (versionedPreserve.length === 0) {
      memoryCache.clear();
    } else {
      for (const key of Array.from(memoryCache.keys())) {
        if (!isProtectedKey(key)) {
          memoryCache.delete(key);
        }
      }
    }

    if (versionedPreserve.length === 0) {
      inFlightRequests.clear();
    } else {
      for (const key of Array.from(inFlightRequests.keys())) {
        if (!isProtectedKey(key)) {
          inFlightRequests.delete(key);
        }
      }
    }
    pruneKeyEpochs();

    if (typeof window !== 'undefined' && window.localStorage) {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith('tf_c2_')) {
          const innerKey = k.startsWith(LS_FALLBACK_PREFIX) ? k.slice(LS_FALLBACK_PREFIX.length) : '';
          if (innerKey && isProtectedKey(innerKey)) continue;
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => {
        try {
          window.localStorage.removeItem(k);
        } catch {}
      });
    }

    void (async () => {
      const db = await openIdb();
      if (!db) return;
      try {
        const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
        const store = tx.objectStore(IDB_STORE_NAME);
        if (versionedPreserve.length === 0) {
          store.clear();
          return;
        }
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          const key = String(cursor.key || '');
          if (!isProtectedKey(key)) {
            try {
              cursor.delete();
            } catch {}
          }
          cursor.continue();
        };
      } catch {}
    })();
  },

  /**
   * Combined L1 -> L2 -> In-flight deduplication -> fetcher -> L1/L2 write-through helper.
   */
  async getOrFetch<T = any>(
    rawKey: string,
    fetcher: () => Promise<T>,
    options: CacheFetchOptions = {}
  ): Promise<T> {
    const ttlMs = typeof options.ttlMs === 'number' ? options.ttlMs : DEFAULT_TTL_MS;
    const vKey = buildVersionedKey(rawKey);

    if (!options.forceRefresh) {
      const mem = memoryCache.get(vKey);
      if (mem) {
        if (!isExpired(mem, ttlMs)) {
          touchMemoryEntry(vKey, mem);
          telemetry.l1Hits += 1;
          return mem.data as T;
        }
        memoryCache.delete(vKey);
      }
      const existingInFlight = inFlightRequests.get(vKey);
      if (existingInFlight) {
        telemetry.deduped += 1;
        return existingInFlight as Promise<T>;
      }
      return cacheService.dedupeInFlight(rawKey, async () => {
        if (options.persist !== false) {
          const l2Cached = await cacheService.get<T>(rawKey, {
            ttlMs,
            checkL2: true,
            trackTelemetry: false,
          });
          if (l2Cached !== null) {
            telemetry.l2Hits += 1;
            return l2Cached;
          }
        }
        telemetry.misses += 1;
        try {
          const fresh = await fetcher();
          if (fresh !== undefined && fresh !== null) {
            cacheService.set(rawKey, fresh, {
              ttlMs,
              persist: options.persist,
              allowLocalStorageFallback: options.allowLocalStorageFallback,
            });
          }
          return fresh;
        } catch (err) {
          if (options.fallbackOnError !== false) {
            const stale = await cacheService.get<T>(rawKey, {
              ttlMs,
              allowStale: true,
              checkL2: options.persist !== false,
              trackTelemetry: false,
            });
            if (stale !== null) {
              telemetry.staleFallbacks += 1;
              return stale;
            }
          }
          throw err;
        }
      });
    }

    const inFlightKey = `${rawKey}::force_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return cacheService.dedupeInFlight(inFlightKey, async () => {
      try {
        const fresh = await fetcher();
        if (fresh !== undefined && fresh !== null) {
          cacheService.set(rawKey, fresh, {
            ttlMs,
            persist: options.persist,
            allowLocalStorageFallback: options.allowLocalStorageFallback,
          });
        }
        return fresh;
      } catch (err) {
        if (options.fallbackOnError !== false) {
          const stale = await cacheService.get<T>(rawKey, {
            ttlMs,
            allowStale: true,
            checkL2: options.persist !== false,
            trackTelemetry: false,
          });
          if (stale !== null) {
            telemetry.staleFallbacks += 1;
            return stale;
          }
        }
        throw err;
      }
    });
  },
};
