import { useEffect, useRef } from 'react';

const CACHE_SYNC_CHANNEL_NAME = 'tallyflow_cache_sync_v1';
const CACHE_SYNC_STORAGE_KEY = 'tf_cache_sync_ping';

interface CacheSyncPayload {
  colName?: string;
  companyId?: string;
  ts?: number;
  seq?: number;
}

/**
 * Subscribes a component to in-browser `erp_cache_updated` events emitted by `erpService`
 * whenever local/in-memory caches are mutated (including demo mode), PLUS cross-tab
 * invalidation via `BroadcastChannel` with a `storage` event fallback and mount-time
 * reconciliation.
 *
 * Callbacks should read strictly from `erpService.getCachedCollectionSnapshot(...)`
 * so zero extra Firestore reads and zero `onSnapshot` listeners are triggered.
 */
export function useCacheSync(
  companyId: string | undefined,
  collections: string[],
  onSync: (colName: string) => void
) {
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  const collectionsKey = Array.from(new Set(collections)).sort().join(',');

  useEffect(() => {
    if (!companyId || typeof window === 'undefined' || !collectionsKey) return;

    const uniqueCollections = collectionsKey.split(',').filter(Boolean);
    const colSet = new Set(uniqueCollections);
    const lastEventByCollection = new Map<string, { ts: number; seq: number }>();

    const handlePayload = (detail: CacheSyncPayload | null | undefined) => {
      if (!detail?.colName) return;
      if (detail.companyId && detail.companyId !== companyId) return;
      if (!colSet.has(detail.colName)) return;
      if (detail.ts && detail.ts > 0) {
        const prev = lastEventByCollection.get(detail.colName);
        const seq = typeof detail.seq === 'number' ? detail.seq : -1;
        if (prev) {
          if (detail.ts < prev.ts) return;
          if (detail.ts === prev.ts) {
            if (seq >= 0 && prev.seq >= 0) {
              if (seq <= prev.seq) return;
            } else {
              return;
            }
          }
        }
        lastEventByCollection.set(detail.colName, { ts: detail.ts, seq });
      }
      onSyncRef.current(detail.colName);
    };

    const handleLocalEvent = (event: Event) => {
      handlePayload((event as CustomEvent<CacheSyncPayload>).detail);
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(CACHE_SYNC_CHANNEL_NAME);
        channel.onmessage = (msg: MessageEvent<CacheSyncPayload>) => {
          handlePayload(msg.data);
        };
      } catch {
        channel = null;
      }
    }

    const handleStorageEvent = (event: StorageEvent) => {
      if (!event.key) return;
      if (event.key === CACHE_SYNC_STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue) as CacheSyncPayload;
          handlePayload(parsed);
        } catch {}
        return;
      }
      if (event.key.startsWith('col_cache_') && event.key.endsWith(`_${companyId}`)) {
        const colName = event.key.slice('col_cache_'.length, -(companyId.length + 1));
        if (colSet.has(colName)) {
          onSyncRef.current(colName);
        }
        return;
      }
      if (event.key === `cache_orders_${companyId}` && colSet.has('orders')) {
        onSyncRef.current('orders');
        return;
      }
      if (event.key === `cache_machines_${companyId}` && colSet.has('machines')) {
        onSyncRef.current('machines');
        return;
      }
      if (event.key === `swr_settings_${companyId}` && colSet.has('settings')) {
        onSyncRef.current('settings');
      }
    };

    // Mount-time reconciliation so mutations emitted while unmounted or before companyId resolved are picked up
    uniqueCollections.forEach((colName) => {
      onSyncRef.current(colName);
    });

    window.addEventListener('erp_cache_updated', handleLocalEvent);
    window.addEventListener('storage', handleStorageEvent);

    return () => {
      window.removeEventListener('erp_cache_updated', handleLocalEvent);
      window.removeEventListener('storage', handleStorageEvent);
      if (channel) {
        try {
          channel.close();
        } catch {}
      }
    };
  }, [companyId, collectionsKey]);
}
