import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  DEFAULT_UX_MATRIX,
  UX_MATRIX_EVENT_NAME,
  UX_MATRIX_STORAGE_KEY,
  UXFeatureKey,
  UXMatrixConfig,
  UXOverrideValue,
  UXPageKey,
  createUXPresetConfig,
  exportUXMatrixSnippet,
  loadUXMatrix,
  resolveUXFeature,
  resolveUXPageFromPath,
  sanitizeUXMatrix,
  saveUXMatrix,
} from '../config/uxMatrixConfig';

interface UXMatrixContextValue {
  config: UXMatrixConfig;
  currentPage: UXPageKey;
  isFeatureEnabled: (key: UXFeatureKey, page?: UXPageKey) => boolean;
  updateGlobal: (key: UXFeatureKey, enabled: boolean) => void;
  updatePageOverride: (
    page: UXPageKey,
    key: UXFeatureKey,
    value: UXOverrideValue
  ) => void;
  applyPreset: (preset: 'minimal' | 'balanced' | 'showcase') => void;
  resetToDefault: () => void;
  exportJson: () => string;
  exportSnippet: () => string;
}

const defaultContextValue: UXMatrixContextValue = {
  config: DEFAULT_UX_MATRIX,
  currentPage: 'default',
  isFeatureEnabled: (key, page) =>
    resolveUXFeature(DEFAULT_UX_MATRIX, key, page ?? resolveUXPageFromPath()),
  updateGlobal: () => {},
  updatePageOverride: () => {},
  applyPreset: () => {},
  resetToDefault: () => {},
  exportJson: () => JSON.stringify(DEFAULT_UX_MATRIX, null, 2),
  exportSnippet: () => exportUXMatrixSnippet(DEFAULT_UX_MATRIX),
};

const UXMatrixContext = createContext<UXMatrixContextValue>(defaultContextValue);

export function UXMatrixProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<UXMatrixConfig>(() => loadUXMatrix());
  const [currentPage, setCurrentPage] = useState<UXPageKey>(() =>
    resolveUXPageFromPath()
  );

  // Stay synchronized with SPA route transitions even outside <BrowserRouter>
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncPage = () => {
      const nextPage = resolveUXPageFromPath(window.location.pathname);
      setCurrentPage((prev) => (prev === nextPage ? prev : nextPage));
    };

    const origPushState = window.history.pushState;
    const origReplaceState = window.history.replaceState;

    const patchedPushState: History['pushState'] = function (...args) {
      const result = origPushState.apply(this, args);
      syncPage();
      return result;
    };
    const patchedReplaceState: History['replaceState'] = function (...args) {
      const result = origReplaceState.apply(this, args);
      syncPage();
      return result;
    };

    window.history.pushState = patchedPushState;
    window.history.replaceState = patchedReplaceState;
    window.addEventListener('popstate', syncPage);
    window.addEventListener('hashchange', syncPage);
    syncPage();

    return () => {
      if (window.history.pushState === patchedPushState) {
        window.history.pushState = origPushState;
      }
      if (window.history.replaceState === patchedReplaceState) {
        window.history.replaceState = origReplaceState;
      }
      window.removeEventListener('popstate', syncPage);
      window.removeEventListener('hashchange', syncPage);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleLocalUpdate = (event: Event) => {
      const customEvent = event as CustomEvent<UXMatrixConfig>;
      if (customEvent.detail) {
        setConfig(sanitizeUXMatrix(customEvent.detail));
      } else {
        setConfig(loadUXMatrix());
      }
    };

    const handleStorageSync = (event: StorageEvent) => {
      if (event.key === UX_MATRIX_STORAGE_KEY) {
        setConfig(loadUXMatrix());
      }
    };

    window.addEventListener(UX_MATRIX_EVENT_NAME, handleLocalUpdate);
    window.addEventListener('storage', handleStorageSync);
    return () => {
      window.removeEventListener(UX_MATRIX_EVENT_NAME, handleLocalUpdate);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, []);

  // Expose light CSS data-attributes for CSS-driven enhancements (zero re-render overhead)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.uxPage = currentPage;
    root.dataset.uxOrganicShimmer = String(resolveUXFeature(config, 'organicShimmer', currentPage));
    root.dataset.uxFittsLaw = String(resolveUXFeature(config, 'fittsLaw', currentPage));
    root.dataset.uxHicksLaw = String(resolveUXFeature(config, 'hicksLaw', currentPage));
  }, [config, currentPage]);

  const updateGlobal = useCallback((key: UXFeatureKey, enabled: boolean) => {
    setConfig((prev) =>
      saveUXMatrix({
        ...prev,
        preset: 'custom',
        global: {
          ...prev.global,
          [key]: enabled,
        },
      })
    );
  }, []);

  const updatePageOverride = useCallback(
    (page: UXPageKey, key: UXFeatureKey, value: UXOverrideValue) => {
      setConfig((prev) => {
        const nextPageOverrides = { ...(prev.pages[page] || {}) };
        if (value === null) {
          delete nextPageOverrides[key];
        } else {
          nextPageOverrides[key] = value;
        }
        return saveUXMatrix({
          ...prev,
          preset: 'custom',
          pages: {
            ...prev.pages,
            [page]: nextPageOverrides,
          },
        });
      });
    },
    []
  );

  const applyPreset = useCallback(
    (preset: 'minimal' | 'balanced' | 'showcase') => {
      setConfig(saveUXMatrix(createUXPresetConfig(preset)));
    },
    []
  );

  const resetToDefault = useCallback(() => {
    setConfig(saveUXMatrix(createUXPresetConfig('balanced')));
  }, []);

  const isFeatureEnabled = useCallback(
    (key: UXFeatureKey, page?: UXPageKey) =>
      resolveUXFeature(config, key, page ?? currentPage),
    [config, currentPage]
  );

  const exportJson = useCallback(
    () =>
      JSON.stringify(
        {
          version: 1,
          updatedAt: config.updatedAt,
          preset: config.preset,
          global: config.global,
          pages: config.pages,
        },
        null,
        2
      ),
    [config]
  );

  const exportSnippet = useCallback(
    () => exportUXMatrixSnippet(config),
    [config]
  );

  const value = useMemo<UXMatrixContextValue>(
    () => ({
      config,
      currentPage,
      isFeatureEnabled,
      updateGlobal,
      updatePageOverride,
      applyPreset,
      resetToDefault,
      exportJson,
      exportSnippet,
    }),
    [
      config,
      currentPage,
      isFeatureEnabled,
      updateGlobal,
      updatePageOverride,
      applyPreset,
      resetToDefault,
      exportJson,
      exportSnippet,
    ]
  );

  return (
    <UXMatrixContext.Provider value={value}>
      {children}
    </UXMatrixContext.Provider>
  );
}

export function useUXMatrix(): UXMatrixContextValue {
  return useContext(UXMatrixContext);
}

export function useUXFeature(key: UXFeatureKey, page?: UXPageKey): boolean {
  const { isFeatureEnabled } = useUXMatrix();
  return isFeatureEnabled(key, page);
}
