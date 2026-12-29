import React from 'react';
import { Loader2 } from 'lucide-react';
import { useSettings, SkeletonPageModuleId } from '../contexts/SettingsContext';
import { useTheme } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useUXFeature } from '../contexts/UXMatrixContext';
import { SkeletonReveal } from './ui/uxMotion';
import { cn } from '../lib/utils';

export type SkeletonLayoutType = 'automatic' | 'table' | 'cards' | 'profile' | 'form' | 'workbench';

interface SkeletonLoaderProps {
  type?: SkeletonLayoutType;
  rows?: number;
  className?: string;
  isFullPage?: boolean;
  pageKey?: SkeletonPageModuleId | string;
}

const DETERMINISTIC_BAR_HEIGHTS = [38, 62, 48, 76, 54, 84, 66, 90, 58, 72, 80, 68];

export function resolveSkeletonPageKey(routeInput?: string): SkeletonPageModuleId {
  const raw = (
    routeInput ||
    (typeof window !== 'undefined'
      ? `${window.location.pathname || ''} ${window.location.hash || ''}`
      : '')
  )
    .toLowerCase()
    .trim();

  if (raw.includes('ai-insights') || raw.includes('ai_insights')) {
    return 'ai-insights';
  }
  if (
    raw.includes('business-intelligence') ||
    raw.includes('statistics') ||
    raw.includes('financial-insights')
  ) {
    return 'analytics';
  }
  if (raw.includes('crm') || raw.includes('leads')) {
    return 'crm';
  }
  if (
    raw.includes('supply-chain') ||
    raw.includes('supply') ||
    raw.includes('purchase-management')
  ) {
    return 'supply';
  }
  if (raw.includes('tax-management') || raw.includes('/tax') || raw === 'tax' || raw.includes('vat')) {
    return 'tax';
  }
  if (raw.includes('data-center') || raw.includes('datacenter') || raw.includes('backup')) {
    return 'datacenter';
  }
  if (raw.includes('notes')) {
    return 'notes';
  }
  if (raw === 'search' || raw.includes('/search')) {
    return 'search';
  }
  if (raw.includes('profile')) {
    return 'profile';
  }
  if (
    raw.includes('release-notes') ||
    raw.includes('whats-new') ||
    raw.includes('changelog') ||
    raw.includes('help') ||
    raw.includes('/docs') ||
    raw.includes('/guide') ||
    raw.includes('instructions') ||
    raw.includes('/faq')
  ) {
    return 'help';
  }
  if (raw.includes('production') || raw.includes('manufacturing') || raw.includes('machine') || raw.includes('order')) {
    return 'production';
  }
  if (
    raw.includes('payroll') ||
    raw.includes('employee') ||
    raw.includes('attendance') ||
    raw.includes('pay-slip') ||
    raw.includes('pay-sheet')
  ) {
    return 'payroll';
  }
  if (raw.includes('daybook') || raw.includes('-register') || raw.includes('group-voucher')) {
    return 'daybook';
  }
  if (raw.includes('voucher')) {
    return 'vouchers';
  }
  if (
    raw.includes('inventory') ||
    raw.includes('stock-') ||
    raw.includes('stock_') ||
    raw.includes('location') ||
    raw.includes('godown') ||
    raw.includes('ageing') ||
    raw.includes('items') ||
    raw.includes('unit')
  ) {
    return 'inventory';
  }
  if (
    raw.includes('balance-sheet') ||
    raw.includes('profit-loss') ||
    raw.includes('/reports/pl') ||
    raw.includes('trial-balance') ||
    raw.includes('ratio') ||
    raw.includes('cash-flow') ||
    raw.includes('funds-flow') ||
    raw.includes('group-summary') ||
    raw.includes('negative-reports') ||
    raw.includes('/reports') ||
    raw === 'reports'
  ) {
    return 'reports';
  }
  if (
    raw.includes('ledger') ||
    raw.includes('due-payment') ||
    raw.includes('cash-bank') ||
    raw.includes('audit-trail') ||
    raw.includes('statement') ||
    raw.includes('accounts')
  ) {
    return 'ledgers';
  }
  if (
    raw.includes('settings') ||
    raw.includes('alter') ||
    raw.includes('companies') ||
    raw.includes('users') ||
    raw.includes('subscription') ||
    raw.includes('notification')
  ) {
    return 'settings';
  }
  if (raw === '' || raw === '/' || raw === '#/' || raw.includes('dashboard')) {
    return 'dashboard';
  }
  return 'reports';
}

function resolveShimmerAccent(waveColor: string): string {
  switch (waveColor) {
    case 'highlight':
    case 'emerald':
      return 'var(--highlight)';
    case 'slate':
    case 'secondary':
      return 'color-mix(in srgb, var(--foreground) 26%, var(--secondary))';
    case 'cyan':
      return 'color-mix(in srgb, var(--primary) 55%, var(--highlight))';
    case 'rose':
      return '#f43f5e';
    case 'amber':
      return '#f59e0b';
    case 'indigo':
    case 'primary':
    default:
      return 'var(--primary)';
  }
}

export const SkeletonLoader: React.FC<SkeletonLoaderProps> = ({
  type,
  rows,
  className,
  isFullPage = true,
  pageKey,
}) => {
  const settings = useSettings();
  const { theme } = useTheme();
  const { t } = useLanguage();

  const resolvedPageKey = resolveSkeletonPageKey(pageKey);
  const globalEnabled = settings.skeletonEnabled ?? true;
  const pageOverride = settings.skeletonPageOverrides?.[resolvedPageKey];

  let isEnabled = false;
  if (!globalEnabled) {
    isEnabled = false;
  } else if (typeof pageOverride === 'boolean') {
    isEnabled = pageOverride;
  } else if (settings.skeletonDashboardOnly ?? true) {
    isEnabled = resolvedPageKey === 'dashboard' || type === 'cards' || type === 'workbench';
  } else {
    isEnabled = true;
  }

  // Precedence: explicit global skeletonType (non-'automatic') overrides component default `type`;
  // when global skeletonType is 'automatic', use the component's `type` prop or auto-route by pageKey.
  const configuredType = settings.skeletonType;
  const activeType: SkeletonLayoutType = (
    configuredType && configuredType !== 'automatic'
      ? configuredType
      : type || 'automatic'
  ) as SkeletonLayoutType;
  const activeTheme = settings.skeletonTheme || 'modern';
  const activeSpeed = settings.skeletonSpeed || 'normal';
  const activeWaveColor = settings.skeletonWaveColor || 'indigo';
  const activeRows = Math.max(1, Math.min(20, rows || settings.skeletonRows || 5));

  if (!isEnabled) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          'flex items-center justify-center w-full',
          isFullPage ? 'min-h-[200px] py-12' : 'min-h-[84px] py-5',
          className
        )}
      >
        <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full border border-[var(--border)] bg-[var(--card)] text-[color-mix(in_srgb,var(--foreground)_70%,transparent)] text-xs font-medium shadow-[var(--shadow-surface)]">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)] shrink-0" />
          <span>{t('common.loading')}</span>
        </div>
      </div>
    );
  }

  // Only 'dark' and forced-dark UI/UX 4 are dark; pastel themes (emerald, amber, rose, slate, classic, light) are light surfaces.
  const isDarkMode = theme === 'dark' || settings.uiStyle === 'UI/UX 4';
  const duration =
    activeSpeed === 'fast' ? '1.1s' : activeSpeed === 'slow' ? '2.4s' : '1.65s';

  const waveAccent = resolveShimmerAccent(activeWaveColor);
  const peakPct = isDarkMode ? '22%' : '16%';
  const shimmerGradient = `linear-gradient(100deg, transparent 0%, color-mix(in srgb, ${waveAccent} ${peakPct}, transparent) 48%, color-mix(in srgb, var(--foreground) ${isDarkMode ? '8%' : '5%'}, transparent) 52%, transparent 100%)`;

  let baseBgClass = '';
  let itemBgClass = '';

  if (activeTheme === 'glass') {
    baseBgClass =
      'bg-[color-mix(in_srgb,var(--card)_76%,transparent)] border border-[color-mix(in_srgb,var(--border)_85%,transparent)] backdrop-blur-md rounded-xl';
    itemBgClass =
      'bg-[color-mix(in_srgb,var(--foreground)_9%,var(--muted))] border border-[color-mix(in_srgb,var(--border)_45%,transparent)]';
  } else if (activeTheme === 'neon') {
    baseBgClass =
      'bg-[var(--card)] border border-[color-mix(in_srgb,var(--primary)_40%,var(--border))] rounded-xl ring-1 ring-[color-mix(in_srgb,var(--highlight)_16%,transparent)]';
    itemBgClass =
      'bg-[color-mix(in_srgb,var(--primary)_11%,var(--muted))] border border-[color-mix(in_srgb,var(--primary)_18%,transparent)]';
  } else if (activeTheme === 'classic') {
    baseBgClass = 'bg-[var(--card)] border border-[var(--border)] rounded-lg';
    itemBgClass = isDarkMode
      ? 'bg-[color-mix(in_srgb,var(--muted)_92%,var(--foreground)_6%)]'
      : 'bg-[color-mix(in_srgb,var(--muted)_85%,var(--border))]';
  } else {
    baseBgClass =
      'bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-[var(--shadow-surface)]';
    itemBgClass = isDarkMode
      ? 'bg-[color-mix(in_srgb,var(--muted)_88%,var(--foreground)_7%)]'
      : 'bg-[color-mix(in_srgb,var(--muted)_78%,var(--foreground)_7%)]';
  }

  const effectiveDashboardDesign = settings.globalDashboardDesign || settings.dashboardDesign;
  let resolvedType: Exclude<SkeletonLayoutType, 'automatic'> =
    activeType === 'automatic' ? 'table' : activeType;

  if (activeType === 'automatic') {
    if (resolvedPageKey === 'vouchers') {
      resolvedType = 'form';
    } else if (resolvedPageKey === 'dashboard') {
      resolvedType = effectiveDashboardDesign === 'workbench' ? 'workbench' : 'cards';
    } else if (resolvedPageKey === 'settings' || resolvedPageKey === 'profile') {
      resolvedType = 'profile';
    } else if (resolvedPageKey === 'notes' || resolvedPageKey === 'help') {
      resolvedType = 'cards';
    } else {
      resolvedType = 'table';
    }
  } else if (resolvedType === 'cards' && resolvedPageKey === 'dashboard' && effectiveDashboardDesign === 'workbench') {
    resolvedType = 'workbench';
  }

  const skeletonStyle = {
    '--skeleton-duration': duration,
    '--skeleton-shimmer': shimmerGradient,
  } as React.CSSProperties;

  const organicShimmerEnabled = useUXFeature('organicShimmer');

  const boneClass = (extra?: string) =>
    cn(
      'erp-skeleton-item rounded',
      organicShimmerEnabled && 'ux-organic-shimmer',
      itemBgClass,
      extra
    );

  return (
    <SkeletonReveal className="w-full">
      <div
        style={skeletonStyle}
        data-skeleton="true"
        aria-busy="true"
        aria-label={t('common.loading')}
      className={cn(
        'w-full overflow-hidden transition-opacity duration-200',
        isFullPage && 'p-4 lg:p-6 min-h-[380px] flex flex-col gap-4',
        className
      )}
    >
      {isFullPage && (
        <div className="flex flex-col gap-2">
          <div className="flex justify-between items-center flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div data-skeleton="true" className={boneClass('h-7 w-44 rounded-lg')} />
              <div data-skeleton="true" className={boneClass('h-5 w-20 rounded-md hidden sm:block')} />
            </div>
            <div className="flex items-center gap-2">
              <div data-skeleton="true" className={boneClass('h-8 w-24 rounded-lg')} />
              <div data-skeleton="true" className={boneClass('h-8 w-28 rounded-lg')} />
            </div>
          </div>
          <div data-skeleton="true" className={boneClass('h-3.5 w-56 max-w-full rounded-md')} />
        </div>
      )}

      <div className={cn('flex-1', activeTheme !== 'classic' && 'space-y-4')}>
        {resolvedType === 'table' && (
          <div data-skeleton="true" className={cn('w-full overflow-hidden', baseBgClass)}>
            {isFullPage && (
              <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap gap-3 justify-between items-center">
                <div className="flex gap-2">
                  <div data-skeleton="true" className={boneClass('h-8 w-28 rounded-lg')} />
                  <div data-skeleton="true" className={boneClass('h-8 w-20 rounded-lg')} />
                </div>
                <div data-skeleton="true" className={boneClass('h-8 w-44 rounded-lg')} />
              </div>
            )}

            <div className="grid grid-cols-12 px-4 py-3 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--muted)_42%,transparent)] gap-2">
              <div data-skeleton="true" className={boneClass('col-span-1 h-3 w-5')} />
              <div data-skeleton="true" className={boneClass('col-span-4 h-3 w-28')} />
              <div data-skeleton="true" className={boneClass('col-span-2 h-3 w-14')} />
              <div data-skeleton="true" className={boneClass('col-span-2 h-3 w-16')} />
              <div className="col-span-3 flex justify-end">
                <div data-skeleton="true" className={boneClass('h-3 w-20')} />
              </div>
            </div>

            <div className="divide-y divide-[var(--border)]">
              {Array.from({ length: activeRows }).map((_, idx) => (
                <div key={idx} className="grid grid-cols-12 px-4 py-3 items-center gap-2">
                  <div className="col-span-1">
                    <div data-skeleton="true" className={boneClass('h-3 w-4')} />
                  </div>
                  <div className="col-span-4">
                    <div
                      data-skeleton="true"
                      className={boneClass('h-3.5')}
                      style={{ width: `${58 + (idx % 4) * 10}%` }}
                    />
                  </div>
                  <div className="col-span-2">
                    <div data-skeleton="true" className={boneClass('h-3 w-16')} />
                  </div>
                  <div className="col-span-2">
                    <div data-skeleton="true" className={boneClass('h-4 w-14 rounded-md')} />
                  </div>
                  <div className="col-span-3 flex justify-end">
                    <div data-skeleton="true" className={boneClass('h-3.5 w-20')} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {resolvedType === 'workbench' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} data-skeleton="true" className={cn('p-4 flex flex-col gap-2.5', baseBgClass)}>
                  <div className="flex justify-between items-center gap-2">
                    <div data-skeleton="true" className={boneClass('h-3 w-20')} />
                    <div data-skeleton="true" className={boneClass('h-6 w-6 rounded-md')} />
                  </div>
                  <div data-skeleton="true" className={boneClass('h-6 w-24')} />
                  <div data-skeleton="true" className={boneClass('h-2.5 w-16')} />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div data-skeleton="true" className={cn('lg:col-span-7 overflow-hidden', baseBgClass)}>
                <div className="px-4 py-3 border-b border-[var(--border)] flex justify-between items-center">
                  <div data-skeleton="true" className={boneClass('h-4 w-32')} />
                  <div data-skeleton="true" className={boneClass('h-7 w-28 rounded-lg')} />
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {Array.from({ length: Math.min(activeRows, 5) }).map((_, idx) => (
                    <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div data-skeleton="true" className={boneClass('h-7 w-7 rounded-md shrink-0')} />
                        <div className="space-y-1.5 flex-1">
                          <div data-skeleton="true" className={boneClass('h-3.5 w-36 max-w-full')} />
                          <div data-skeleton="true" className={boneClass('h-2.5 w-48 max-w-full')} />
                        </div>
                      </div>
                      <div data-skeleton="true" className={boneClass('h-4 w-12 rounded-md shrink-0')} />
                    </div>
                  ))}
                </div>
              </div>

              <div data-skeleton="true" className={cn('lg:col-span-5 overflow-hidden', baseBgClass)}>
                <div className="px-4 py-3 border-b border-[var(--border)] flex justify-between items-center">
                  <div data-skeleton="true" className={boneClass('h-4 w-28')} />
                  <div data-skeleton="true" className={boneClass('h-4 w-14')} />
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {Array.from({ length: Math.min(activeRows, 5) }).map((_, idx) => (
                    <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <div data-skeleton="true" className={boneClass('h-3.5 w-3/4')} />
                        <div data-skeleton="true" className={boneClass('h-2.5 w-1/2')} />
                      </div>
                      <div data-skeleton="true" className={boneClass('h-3.5 w-16 shrink-0')} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {resolvedType === 'cards' &&
          (effectiveDashboardDesign === 'Design 6' ? (
            <div className="space-y-6 py-2">
              <div className="flex flex-col items-center gap-2.5">
                <div data-skeleton="true" className={boneClass('h-5 w-36 rounded-md')} />
                <div data-skeleton="true" className={boneClass('h-8 w-72 max-w-full rounded-lg')} />
                <div data-skeleton="true" className={boneClass('h-3.5 w-52 max-w-full')} />
              </div>
              <div className="h-px bg-[var(--border)] w-full" />
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, scIdx) => (
                  <div key={scIdx} data-skeleton="true" className={cn('p-5 flex flex-col justify-between h-40', baseBgClass)}>
                    <div className="space-y-2.5">
                      <div className="flex justify-between items-center">
                        <div data-skeleton="true" className={boneClass('h-9 w-9 rounded-lg')} />
                        <div data-skeleton="true" className={boneClass('h-4 w-14 rounded-md')} />
                      </div>
                      <div data-skeleton="true" className={boneClass('h-4 w-32')} />
                      <div data-skeleton="true" className={boneClass('h-3 w-44 max-w-full')} />
                    </div>
                    <div data-skeleton="true" className={boneClass('h-3 w-20')} />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} data-skeleton="true" className={cn('p-4 flex flex-col gap-3', baseBgClass)}>
                    <div className="flex justify-between items-center">
                      <div data-skeleton="true" className={boneClass('h-3 w-20')} />
                      <div data-skeleton="true" className={boneClass('h-7 w-7 rounded-lg')} />
                    </div>
                    <div data-skeleton="true" className={boneClass('h-7 w-28')} />
                    <div className="flex justify-between items-center">
                      <div data-skeleton="true" className={boneClass('h-2.5 w-16')} />
                      <div data-skeleton="true" className={boneClass('h-3.5 w-12 rounded-md')} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div data-skeleton="true" className={cn('lg:col-span-2 p-5 h-68 flex flex-col gap-4 justify-between', baseBgClass)}>
                  <div className="flex justify-between items-center">
                    <div className="space-y-1.5">
                      <div data-skeleton="true" className={boneClass('h-4 w-36')} />
                      <div data-skeleton="true" className={boneClass('h-3 w-44')} />
                    </div>
                    <div className="flex gap-1.5">
                      <div data-skeleton="true" className={boneClass('h-7 w-12 rounded-md')} />
                      <div data-skeleton="true" className={boneClass('h-7 w-12 rounded-md')} />
                    </div>
                  </div>
                  <div className="flex-1 flex items-end gap-2 px-1 pt-2">
                    {DETERMINISTIC_BAR_HEIGHTS.map((heightPct, k) => (
                      <div
                        key={k}
                        data-skeleton="true"
                        className={boneClass('flex-1 rounded-t')}
                        style={{ height: `${heightPct}%` }}
                      />
                    ))}
                  </div>
                </div>

                <div data-skeleton="true" className={cn('p-5 flex flex-col gap-3', baseBgClass)}>
                  <div className="flex justify-between items-center border-b border-[var(--border)] pb-3">
                    <div data-skeleton="true" className={boneClass('h-4 w-28')} />
                    <div data-skeleton="true" className={boneClass('h-3.5 w-12')} />
                  </div>
                  <div className="space-y-3 flex-1">
                    {Array.from({ length: Math.min(activeRows, 4) }).map((_, rIdx) => (
                      <div key={rIdx} className="flex items-center gap-3">
                        <div data-skeleton="true" className={boneClass('h-8 w-8 rounded-lg shrink-0')} />
                        <div className="flex-1 space-y-1.5 min-w-0">
                          <div data-skeleton="true" className={boneClass('h-3 w-full')} />
                          <div data-skeleton="true" className={boneClass('h-2.5 w-2/3')} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ))}

        {resolvedType === 'profile' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div data-skeleton="true" className={cn('p-5 flex flex-col items-center text-center gap-4', baseBgClass)}>
              <div data-skeleton="true" className={boneClass('w-20 h-20 rounded-full')} />
              <div className="space-y-2 w-full flex flex-col items-center">
                <div data-skeleton="true" className={boneClass('h-4 w-32')} />
                <div data-skeleton="true" className={boneClass('h-3 w-20')} />
              </div>
              <div className="w-full border-t border-[var(--border)] pt-3 space-y-2.5">
                <div className="flex justify-between">
                  <div data-skeleton="true" className={boneClass('h-3 w-16')} />
                  <div data-skeleton="true" className={boneClass('h-3 w-20')} />
                </div>
                <div className="flex justify-between">
                  <div data-skeleton="true" className={boneClass('h-3 w-16')} />
                  <div data-skeleton="true" className={boneClass('h-3 w-24')} />
                </div>
              </div>
            </div>

            <div data-skeleton="true" className={cn('md:col-span-2 p-5 space-y-4', baseBgClass)}>
              <div className="border-b border-[var(--border)] pb-3">
                <div data-skeleton="true" className={boneClass('h-4 w-44')} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {Array.from({ length: 6 }).map((_, fIdx) => (
                  <div key={fIdx} className="space-y-1.5">
                    <div data-skeleton="true" className={boneClass('h-3 w-24')} />
                    <div data-skeleton="true" className={boneClass('h-9 w-full rounded-lg')} />
                  </div>
                ))}
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <div data-skeleton="true" className={boneClass('h-9 w-24 rounded-lg')} />
                <div data-skeleton="true" className={boneClass('h-9 w-28 rounded-lg')} />
              </div>
            </div>
          </div>
        )}

        {resolvedType === 'form' && (
          <div data-skeleton="true" className={cn('p-5 space-y-5', baseBgClass)}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pb-4 border-b border-[var(--border)]">
              {Array.from({ length: 4 }).map((_, hIdx) => (
                <div key={hIdx} className="space-y-1.5">
                  <div data-skeleton="true" className={boneClass('h-3 w-20')} />
                  <div data-skeleton="true" className={boneClass('h-9 w-full rounded-lg')} />
                </div>
              ))}
            </div>

            <div className="border border-[var(--border)] rounded-xl overflow-hidden divide-y divide-[var(--border)]">
              <div className="grid grid-cols-12 gap-2 bg-[color-mix(in_srgb,var(--muted)_42%,transparent)] px-4 py-2.5">
                <div data-skeleton="true" className={boneClass('col-span-1 h-3 w-4')} />
                <div data-skeleton="true" className={boneClass('col-span-5 h-3 w-28')} />
                <div data-skeleton="true" className={boneClass('col-span-2 h-3 w-12')} />
                <div data-skeleton="true" className={boneClass('col-span-2 h-3 w-12')} />
                <div className="col-span-2 flex justify-end">
                  <div data-skeleton="true" className={boneClass('h-3 w-14')} />
                </div>
              </div>
              {Array.from({ length: Math.min(activeRows, 4) }).map((_, fRow) => (
                <div key={fRow} className="grid grid-cols-12 gap-2 items-center px-4 py-2.5">
                  <div className="col-span-1">
                    <div data-skeleton="true" className={boneClass('h-4 w-4')} />
                  </div>
                  <div className="col-span-5">
                    <div data-skeleton="true" className={boneClass('h-7 w-4/5 rounded-md')} />
                  </div>
                  <div className="col-span-2">
                    <div data-skeleton="true" className={boneClass('h-7 w-14 rounded-md')} />
                  </div>
                  <div className="col-span-2">
                    <div data-skeleton="true" className={boneClass('h-7 w-14 rounded-md')} />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <div data-skeleton="true" className={boneClass('h-7 w-18 rounded-md')} />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col md:flex-row justify-between gap-4 items-end">
              <div className="space-y-1.5 w-full md:w-1/2">
                <div data-skeleton="true" className={boneClass('h-3 w-16')} />
                <div data-skeleton="true" className={boneClass('h-12 w-full rounded-lg')} />
              </div>
              <div className="space-y-2.5 w-full md:w-1/3 flex flex-col items-end">
                <div className="flex justify-between w-full border-b border-[var(--border)] pb-2">
                  <div data-skeleton="true" className={boneClass('h-3.5 w-20')} />
                  <div data-skeleton="true" className={boneClass('h-3.5 w-24')} />
                </div>
                <div className="flex gap-2.5">
                  <div data-skeleton="true" className={boneClass('h-9 w-24 rounded-lg')} />
                  <div data-skeleton="true" className={boneClass('h-9 w-28 rounded-lg')} />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
      </div>
    </SkeletonReveal>
  );
};
