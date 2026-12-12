import { useEffect, useRef } from 'react';

/**
 * Subscribes a component to in-browser `erp_cache_updated` events emitted by `erpService`
 * whenever local/in-memory caches are mutated (including demo mode).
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

  const collectionsKey = collections.join(',');

  useEffect(() => {
    if (!companyId || typeof window === 'undefined' || collections.length === 0) return;

    const colSet = new Set(collections);
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ colName?: string; companyId?: string }>).detail;
      if (!detail?.colName) return;
      if (detail.companyId && detail.companyId !== companyId) return;
      if (colSet.has(detail.colName)) {
        onSyncRef.current(detail.colName);
      }
    };

    window.addEventListener('erp_cache_updated', handler);
    return () => window.removeEventListener('erp_cache_updated', handler);
  }, [companyId, collectionsKey]);
}
