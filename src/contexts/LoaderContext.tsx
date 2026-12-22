import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useSettings } from './SettingsContext';
import { Loader2, RefreshCw, Cpu, CircleDot } from 'lucide-react';
import { cn } from '../lib/utils';

export type LoaderIconStyle = 'spinner' | 'dots' | 'circle-bar' | 'quantum';
export type LoaderBlurStyle = 'sm' | 'md' | 'lg' | 'none';
export type LoaderThemeStyle = 'dark' | 'light' | 'glass';

export interface WithLoaderOptions {
  /** Optional delay after completion before dismissing loader (defaults to 0ms — no artificial wait). */
  minDoneDelayMs?: number;
  /** Optional max duration override in ms (still bounded by safety ceiling). */
  durationMs?: number;
}

interface LoaderContextType {
  isLoading: boolean;
  currentPhrase: string;
  startLoader: (actionLabel?: string, duration?: number) => void;
  stopLoader: () => void;
  withLoader: <T>(
    promise: Promise<T> | (() => Promise<T>),
    actionLabel?: string,
    options?: WithLoaderOptions
  ) => Promise<T>;
}

const DEFAULT_SAFETY_TIMEOUT_MS = 15000;
const MIN_DURATION_MS = 250;
const MAX_DURATION_MS = 60000;
const DEFAULT_PREVIEW_DURATION_MS = 3500;
const MAX_DONE_DELAY_MS = 2000;

const DEFAULT_PHRASES = [
  'Connecting to server...',
  'Requesting data...',
  'Waiting for response...',
  'Almost done...',
  'Here we go!'
];

export const LOADER_BLUR_CLASSES: Record<LoaderBlurStyle, string> = {
  none: '',
  sm: 'backdrop-blur-sm',
  md: 'backdrop-blur-md',
  lg: 'backdrop-blur-lg'
};

export const LOADER_OVERLAY_CLASSES: Record<LoaderThemeStyle, string> = {
  light: 'bg-[color-mix(in_srgb,var(--card)_52%,rgba(248,250,252,0.55))]',
  dark: 'bg-[color-mix(in_srgb,var(--secondary)_34%,rgba(2,6,23,0.62))]',
  glass: 'bg-[color-mix(in_srgb,var(--card)_32%,transparent)]'
};

export const LOADER_PANEL_CLASSES: Record<LoaderThemeStyle, string> = {
  light:
    'bg-[#f8fafc]/95 border-slate-200/90 text-slate-900 shadow-xl ring-1 ring-[color-mix(in_srgb,var(--primary)_16%,transparent)]',
  dark:
    'bg-[#0b1220]/95 border-slate-700/80 text-slate-100 shadow-2xl ring-1 ring-[color-mix(in_srgb,var(--primary)_26%,transparent)]',
  glass:
    'bg-[color-mix(in_srgb,var(--card)_88%,transparent)] backdrop-blur-md border-[var(--border)] text-[var(--foreground)] shadow-lg ring-1 ring-[color-mix(in_srgb,var(--primary)_16%,transparent)]'
};

export const LOADER_SUBLABEL_CLASSES: Record<LoaderThemeStyle, string> = {
  light: 'text-slate-500',
  dark: 'text-slate-400',
  glass: 'text-[color-mix(in_srgb,var(--foreground)_62%,transparent)]'
};

export const LOADER_TEXT_CLASSES: Record<LoaderThemeStyle, string> = {
  light: 'text-slate-900',
  dark: 'text-slate-100',
  glass: 'text-[var(--foreground)]'
};

export function LoaderIcon({
  style = 'spinner',
  size = 'md',
  className
}: {
  style?: LoaderIconStyle | string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const isSmall = size === 'sm';

  switch (style) {
    case 'dots':
      return (
        <div
          className={cn('flex items-center justify-center gap-1.5', isSmall ? 'h-7' : 'h-10', className)}
          aria-hidden="true"
        >
          <span
            className={cn(
              'rounded-full bg-[var(--primary)] animate-bounce [animation-delay:-0.3s]',
              isSmall ? 'w-2 h-2' : 'w-2.5 h-2.5'
            )}
          />
          <span
            className={cn(
              'rounded-full bg-[var(--highlight)] animate-bounce [animation-delay:-0.15s]',
              isSmall ? 'w-2 h-2' : 'w-2.5 h-2.5'
            )}
          />
          <span
            className={cn(
              'rounded-full bg-[var(--primary)] animate-bounce',
              isSmall ? 'w-2 h-2' : 'w-2.5 h-2.5'
            )}
          />
        </div>
      );
    case 'circle-bar':
      return (
        <div
          className={cn(
            'relative flex items-center justify-center',
            isSmall ? 'w-9 h-9' : 'w-12 h-12',
            className
          )}
          aria-hidden="true"
        >
          <RefreshCw
            className={cn(
              'animate-spin text-[var(--primary)] stroke-[2]',
              isSmall ? 'w-6 h-6' : 'w-8 h-8'
            )}
          />
          <CircleDot
            className={cn(
              'absolute text-[var(--highlight)] animate-pulse',
              isSmall ? 'w-3 h-3' : 'w-4 h-4'
            )}
          />
        </div>
      );
    case 'quantum':
      return (
        <div
          className={cn(
            'relative flex items-center justify-center',
            isSmall ? 'w-9 h-9' : 'w-12 h-12',
            className
          )}
          aria-hidden="true"
        >
          <div className="absolute inset-0 border-2 border-[color-mix(in_srgb,var(--primary)_22%,transparent)] rounded-full" />
          <div className="absolute inset-0 border-2 border-t-[var(--primary)] border-r-[var(--highlight)] rounded-full animate-spin" />
          <div className="absolute inset-1.5 border-2 border-dashed border-[color-mix(in_srgb,var(--highlight)_52%,transparent)] rounded-full animate-spin [animation-duration:3s]" />
          <Cpu
            className={cn(
              'text-[var(--primary)] animate-pulse',
              isSmall ? 'w-3 h-3' : 'w-4 h-4'
            )}
          />
        </div>
      );
    case 'spinner':
    default:
      return (
        <Loader2
          className={cn(
            'animate-spin text-[var(--primary)] stroke-[1.75]',
            isSmall ? 'w-7 h-7' : 'w-10 h-10',
            className
          )}
          aria-hidden="true"
        />
      );
  }
}

const LoaderContext = createContext<LoaderContextType>({
  isLoading: false,
  currentPhrase: '',
  startLoader: () => {},
  stopLoader: () => {},
  withLoader: async (promise) => {
    if (typeof promise === 'function') return promise();
    return promise;
  }
});

const clampDuration = (duration: number | undefined, fallback: number): number => {
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) {
    return fallback;
  }
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(duration)));
};

export function LoaderProvider({ children }: { children: React.ReactNode }) {
  const [isLoading, setIsLoading] = useState(false);
  const [currentPhrase, setCurrentPhrase] = useState('');
  const {
    loaderBlurStyle = 'md',
    loaderIconStyle = 'spinner',
    loaderPhrases,
    loaderTheme = 'glass',
    adaptiveLoaderEnabled = true
  } = useSettings();

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const safetyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doneDelayTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doneDelayResolveRef = useRef<(() => void) | null>(null);
  const previewIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phraseIndexRef = useRef(0);
  const isMountedRef = useRef(true);

  const [previewConfigs, setPreviewConfigs] = useState<{
    blur?: LoaderBlurStyle;
    icon?: LoaderIconStyle;
    phrases?: string;
    theme?: LoaderThemeStyle;
    adaptiveEnabled?: boolean;
  } | null>(null);

  const clearDoneDelay = useCallback(() => {
    if (doneDelayTimeoutRef.current !== null) {
      clearTimeout(doneDelayTimeoutRef.current);
      doneDelayTimeoutRef.current = null;
    }
    if (doneDelayResolveRef.current) {
      const resolve = doneDelayResolveRef.current;
      doneDelayResolveRef.current = null;
      resolve();
    }
  }, []);

  const clearMainTimers = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (safetyTimeoutRef.current !== null) {
      clearTimeout(safetyTimeoutRef.current);
      safetyTimeoutRef.current = null;
    }
    clearDoneDelay();
  }, [clearDoneDelay]);

  const clearPreviewTimers = useCallback(() => {
    if (previewIntervalRef.current !== null) {
      clearInterval(previewIntervalRef.current);
      previewIntervalRef.current = null;
    }
    if (previewTimeoutRef.current !== null) {
      clearTimeout(previewTimeoutRef.current);
      previewTimeoutRef.current = null;
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    clearMainTimers();
    clearPreviewTimers();
  }, [clearMainTimers, clearPreviewTimers]);

  const getPhrases = useCallback(
    (customLabel?: string): string[] => {
      if (customLabel) {
        return [
          `Connecting for ${customLabel}...`,
          `Requesting server to ${customLabel.toLowerCase()}...`,
          'Waiting for response...',
          'Almost done...',
          'Done!'
        ];
      }

      if (loaderPhrases) {
        const parsed = loaderPhrases
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        if (parsed.length > 0) return parsed;
      }

      return DEFAULT_PHRASES;
    },
    [loaderPhrases]
  );

  const stopLoader = useCallback(() => {
    clearAllTimers();
    if (!isMountedRef.current) return;
    setIsLoading(false);
    setCurrentPhrase('');
    setPreviewConfigs(null);
  }, [clearAllTimers]);

  const startLoader = useCallback(
    (actionLabel?: string, duration?: number) => {
      clearAllTimers();
      setPreviewConfigs(null);

      const phrases = getPhrases(actionLabel);
      phraseIndexRef.current = 0;
      setCurrentPhrase(phrases[0] || 'Processing...');
      setIsLoading(true);

      timerRef.current = setInterval(() => {
        if (!isMountedRef.current) return;
        phraseIndexRef.current += 1;
        if (phraseIndexRef.current < phrases.length) {
          setCurrentPhrase(phrases[phraseIndexRef.current]);
        } else {
          setCurrentPhrase(phrases[phrases.length - 1]);
        }
      }, 1000);

      // Always arm a safety timeout (or honor caller-supplied duration) so overlay can never hang permanently.
      const effectiveTimeoutMs = clampDuration(duration, DEFAULT_SAFETY_TIMEOUT_MS);
      safetyTimeoutRef.current = setTimeout(() => {
        stopLoader();
      }, effectiveTimeoutMs);
    },
    [clearAllTimers, getPhrases, stopLoader]
  );

  const withLoader = useCallback(
    async <T,>(
      promise: Promise<T> | (() => Promise<T>),
      actionLabel?: string,
      options?: WithLoaderOptions
    ): Promise<T> => {
      startLoader(actionLabel, options?.durationMs);
      try {
        const result = await (typeof promise === 'function' ? promise() : promise);
        const doneDelayMs =
          typeof options?.minDoneDelayMs === 'number' && Number.isFinite(options.minDoneDelayMs)
            ? Math.min(MAX_DONE_DELAY_MS, Math.max(0, Math.round(options.minDoneDelayMs)))
            : 0;

        if (doneDelayMs > 0 && isMountedRef.current) {
          const phrases = getPhrases(actionLabel);
          setCurrentPhrase(phrases[phrases.length - 1]);
          await new Promise<void>((resolve) => {
            doneDelayResolveRef.current = resolve;
            doneDelayTimeoutRef.current = setTimeout(() => {
              doneDelayTimeoutRef.current = null;
              doneDelayResolveRef.current = null;
              resolve();
            }, doneDelayMs);
          });
        }
        return result;
      } finally {
        stopLoader();
      }
    },
    [startLoader, getPhrases, stopLoader]
  );

  useEffect(() => {
    isMountedRef.current = true;

    const handleMockLoader = (e: Event) => {
      clearAllTimers();

      const customEvent = e as CustomEvent;
      const detail = customEvent.detail || {};

      setPreviewConfigs({
        blur: detail.blur,
        icon: detail.icon,
        phrases: detail.phrases,
        theme: detail.theme,
        adaptiveEnabled:
          typeof detail.adaptiveEnabled === 'boolean' ? detail.adaptiveEnabled : undefined
      });

      const phrasesStr = typeof detail.phrases === 'string' ? detail.phrases : '';
      const parsedPhrases = phrasesStr
        .split(',')
        .map((p: string) => p.trim())
        .filter(Boolean);
      const activePhrases = parsedPhrases.length > 0 ? parsedPhrases : DEFAULT_PHRASES;

      setIsLoading(true);
      setCurrentPhrase(activePhrases[0]);

      let index = 0;
      previewIntervalRef.current = setInterval(() => {
        if (!isMountedRef.current) return;
        index += 1;
        if (index < activePhrases.length) {
          setCurrentPhrase(activePhrases[index]);
        } else {
          setCurrentPhrase(activePhrases[activePhrases.length - 1]);
        }
      }, 700);

      const previewDurationMs = Math.min(
        15000,
        clampDuration(detail.duration, DEFAULT_PREVIEW_DURATION_MS)
      );
      previewTimeoutRef.current = setTimeout(() => {
        stopLoader();
      }, previewDurationMs);
    };

    window.addEventListener('trigger-mock-loader', handleMockLoader as EventListener);
    return () => {
      isMountedRef.current = false;
      window.removeEventListener('trigger-mock-loader', handleMockLoader as EventListener);
      clearAllTimers();
    };
  }, [clearAllTimers, stopLoader]);

  const activeBlur: LoaderBlurStyle =
    (previewConfigs?.blur || loaderBlurStyle || 'md') as LoaderBlurStyle;
  const activeIcon: LoaderIconStyle =
    (previewConfigs?.icon || loaderIconStyle || 'spinner') as LoaderIconStyle;
  const activeTheme: LoaderThemeStyle =
    (previewConfigs?.theme || loaderTheme || 'glass') as LoaderThemeStyle;
  const showAdaptiveStatus = previewConfigs?.adaptiveEnabled ?? adaptiveLoaderEnabled;

  return (
    <LoaderContext.Provider value={{ isLoading, currentPhrase, startLoader, stopLoader, withLoader }}>
      {children}

      {isLoading && (
        <div
          id="global-loading-screen"
          role="status"
          aria-live="polite"
          className={cn(
            'fixed inset-0 z-[10000] flex items-center justify-center transition-all duration-300',
            LOADER_BLUR_CLASSES[activeBlur] ?? LOADER_BLUR_CLASSES.md,
            LOADER_OVERLAY_CLASSES[activeTheme] ?? LOADER_OVERLAY_CLASSES.glass
          )}
        >
          <div className="flex flex-col items-center gap-3">
            <LoaderIcon style={activeIcon} size="md" />
          </div>

          {showAdaptiveStatus && (
            <div
              className={cn(
                'absolute bottom-6 right-6 flex items-center gap-3 px-4 py-3 rounded-xl border border-l-2 border-l-[var(--primary)] font-mono text-[11px] uppercase tracking-widest transition-all duration-300 animate-in fade-in slide-in-from-bottom-2',
                LOADER_PANEL_CLASSES[activeTheme] ?? LOADER_PANEL_CLASSES.glass
              )}
            >
              <div className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--highlight)] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--primary)]" />
              </div>

              <div className="flex flex-col gap-0.5">
                <span
                  className={cn(
                    'text-[9px] font-black tracking-tighter',
                    LOADER_SUBLABEL_CLASSES[activeTheme] ?? LOADER_SUBLABEL_CLASSES.glass
                  )}
                >
                  PROGRESS STATUS
                </span>
                <span
                  className={cn(
                    'font-bold',
                    LOADER_TEXT_CLASSES[activeTheme] ?? LOADER_TEXT_CLASSES.glass
                  )}
                >
                  {currentPhrase}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </LoaderContext.Provider>
  );
}

export const useLoader = () => useContext(LoaderContext);
