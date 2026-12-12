import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  Loader2,
  Mail,
  PanelRightClose,
  PanelRightOpen,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Table as TableIcon,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber } from '../../lib/utils';
import { DateInput } from '../DateInput';
import { containVoucherTab } from '../voucher/types';
import { DataCenterUiConfig } from './DataCenterConfigModal';

const TOOLBAR_FOCUS_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export type DataCenterCategory = 'transactions' | 'masters' | 'operations';

export interface DataCenterDatasetItem {
  id: string;
  collection: string;
  title: string;
  description: string;
  category: DataCenterCategory;
  periodSensitive: boolean;
  cachedCount: number | null;
}

export interface DataCenterActivityItem {
  id: string;
  time: string;
  type: string;
  format: 'XLSX' | 'JSON' | 'BUNDLE' | 'PDF';
  details: string;
  success: boolean;
}

interface DataCenterWorkbenchProps {
  datasets: DataCenterDatasetItem[];
  filteredDatasets: DataCenterDatasetItem[];
  recentActivities: DataCenterActivityItem[];
  exportingKey: string | null;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  categoryFilter: DataCenterCategory | 'All';
  onCategoryFilterChange: (val: DataCenterCategory | 'All') => void;
  activePreset: string;
  onApplyPreset: (preset: string) => void;
  fromDate: string;
  toDate: string;
  onFromDateChange: (val: string) => void;
  onToDateChange: (val: string) => void;
  uiConfig: DataCenterUiConfig;
  isModalOpen: boolean;
  onOpenConfig: () => void;
  onToggleActivityDrawer: () => void;
  onRefreshCacheCounts: () => void;
  onClearHistory: () => void;
  onResetFilters: () => void;
  onExportDataset: (format: 'xlsx' | 'json', datasetId: string) => void;
  onFullBackup: () => void;
  onPrintManifest: () => void;
  onDownloadManifestPdf: () => void;
  onDownloadManifestExcel: () => void;
  onEmailManifest: () => void;
}

export const DataCenterWorkbench: React.FC<DataCenterWorkbenchProps> = ({
  datasets,
  filteredDatasets,
  recentActivities,
  exportingKey,
  searchTerm,
  onSearchChange,
  categoryFilter,
  onCategoryFilterChange,
  activePreset,
  onApplyPreset,
  fromDate,
  toDate,
  onFromDateChange,
  onToDateChange,
  uiConfig,
  isModalOpen,
  onOpenConfig,
  onToggleActivityDrawer,
  onRefreshCacheCounts,
  onClearHistory,
  onResetFilters,
  onExportDataset,
  onFullBackup,
  onPrintManifest,
  onDownloadManifestPdf,
  onDownloadManifestExcel,
  onEmailManifest,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const footerScrollRef = useRef<HTMLDivElement>(null);

  const [openMenu, setOpenMenu] = useState<'export' | 'actions' | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [scrollbarGutter, setScrollbarGutter] = useState(0);

  useEffect(() => {
    const syncGutter = () => {
      const el = tableScrollRef.current;
      if (!el) return;
      const gutter = Math.max(0, el.offsetWidth - el.clientWidth);
      setScrollbarGutter(gutter);
    };
    syncGutter();
    window.addEventListener('resize', syncGutter);
    return () => window.removeEventListener('resize', syncGutter);
  }, [filteredDatasets.length, uiConfig]);

  const metrics = useMemo(() => {
    const vouchersDs = datasets.find((d) => d.id === 'vouchers');
    const cachedReadyCount = datasets.filter((d) => d.cachedCount !== null).length;
    const totalIndexedRecords = datasets.reduce((sum, d) => sum + (d.cachedCount ?? 0), 0);
    return {
      periodVouchersCount: vouchersDs?.cachedCount ?? 0,
      cachedReadyCount,
      totalDatasets: datasets.length,
      totalIndexedRecords,
      exportsLogged: recentActivities.length,
    };
  }, [datasets, recentActivities.length]);

  const advanceToolbarFocus = useCallback((currentEl: HTMLElement | null) => {
    const scope = toolbarRef.current || workbenchRef.current;
    if (!scope || !currentEl) return;

    const focusables = Array.from(scope.querySelectorAll<HTMLElement>(TOOLBAR_FOCUS_SELECTOR)).filter(
      (el) => {
        if (el.tabIndex < 0 || el.getAttribute('tabindex') === '-1') return false;
        if ((el as HTMLButtonElement).disabled) return false;
        if (el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
        if (el.getClientRects().length === 0) return false;
        return typeof window === 'undefined' || window.getComputedStyle(el).visibility !== 'hidden';
      }
    );

    const idx = focusables.indexOf(currentEl);
    if (idx === -1 || focusables.length === 0) return;
    const nextEl = focusables[(idx + 1) % focusables.length];
    nextEl?.focus();
    if (
      nextEl instanceof HTMLInputElement &&
      nextEl.type === 'text' &&
      nextEl.dataset.segmentedDate !== 'true'
    ) {
      nextEl.select();
    }
  }, []);

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowActionWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (allowRowActionWhenNavigated && hasNavigated && filteredDatasets.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(e.currentTarget as HTMLElement);
    },
    [advanceToolbarFocus, filteredDatasets.length, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedIdx(0);
    setHasNavigated(false);
  }, [searchTerm, categoryFilter]);

  useEffect(() => {
    if (!hasNavigated) return;
    rowRefs.current[selectedIdx]?.scrollIntoView({ block: 'nearest' });
  }, [selectedIdx, hasNavigated]);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openMenu]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"]')) {
        return;
      }

      if (e.key === 'F12') {
        e.preventDefault();
        setOpenMenu(null);
        onOpenConfig();
        return;
      }

      if (target?.closest('[data-segmented-date="true"]')) {
        return;
      }

      const tag = target?.tagName?.toUpperCase() || '';
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (e.key === '/' && !isEditable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setHasNavigated(false);
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === 'Escape') {
        if (openMenu) {
          e.preventDefault();
          setOpenMenu(null);
          return;
        }
        if (searchTerm) {
          e.preventDefault();
          onSearchChange('');
          setSelectedIdx(0);
          setHasNavigated(false);
          searchInputRef.current?.focus();
          return;
        }
        if (hasNavigated || document.activeElement === searchInputRef.current) {
          setHasNavigated(false);
          searchInputRef.current?.blur();
        }
        return;
      }

      if (filteredDatasets.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev + 1 < filteredDatasets.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev > 0 ? prev - 1 : filteredDatasets.length - 1));
        return;
      }

      if (
        e.key === 'Enter' &&
        !openMenu &&
        tag !== 'BUTTON' &&
        tag !== 'A' &&
        tag !== 'SELECT' &&
        tag !== 'TEXTAREA'
      ) {
        if (tag === 'INPUT' && !hasNavigated) return;
        const selected = filteredDatasets[selectedIdx];
        if (!selected) return;
        e.preventDefault();
        onExportDataset('xlsx', selected.id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    filteredDatasets,
    hasNavigated,
    isModalOpen,
    onExportDataset,
    onOpenConfig,
    onSearchChange,
    openMenu,
    searchTerm,
    selectedIdx,
  ]);

  const colCount =
    4 + (uiConfig.showCategoryCol ? 1 : 0) + (uiConfig.showCacheStatusCol ? 1 : 0);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col flex-1 min-h-0 h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Fixed Single-Line Toolbar */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[150px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  setHasNavigated(false);
                  onSearchChange(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('dcWb.searchPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {searchTerm ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      onSearchChange('');
                      searchInputRef.current?.focus();
                    }}
                    className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                    title={t('wb.clearFilter')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted-foreground bg-muted border border-border rounded">
                    /
                  </kbd>
                )}
              </div>
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => onCategoryFilterChange(e.target.value as DataCenterCategory | 'All')}
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('dcWb.allCategories')}
              className="h-8 bg-background border border-border rounded-lg px-2 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="All">{t('dcWb.allCategories')}</option>
              <option value="transactions">{t('dcWb.category.transactions')}</option>
              <option value="masters">{t('dcWb.category.masters')}</option>
              <option value="operations">{t('dcWb.category.operations')}</option>
            </select>

            <div className="hidden 2xl:flex items-center gap-0.5 bg-muted/60 p-0.5 rounded-lg border border-border shrink-0">
              {[
                { id: 'this_month', label: t('dcWb.preset.this_month') },
                { id: 'last_30_days', label: t('dcWb.preset.last_30_days') },
                { id: 'fy_current', label: t('dcWb.preset.fy_current') },
                { id: 'all', label: t('dcWb.preset.all') },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onApplyPreset(p.id)}
                  onKeyDown={(e) => handleToolbarEnter(e)}
                  className={cn(
                    'px-2 py-1 rounded text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    activePreset === p.id
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="w-[120px]">
                <DateInput
                  value={fromDate}
                  onChange={onFromDateChange}
                  fieldSize="semi-compact"
                  ariaLabel={t('taxWb.periodFrom')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleToolbarEnter(e);
                  }}
                />
              </div>
              <span className="text-[10px] font-bold text-muted-foreground">→</span>
              <div className="w-[120px]">
                <DateInput
                  value={toDate}
                  onChange={onToDateChange}
                  fieldSize="semi-compact"
                  ariaLabel={t('taxWb.periodTo')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleToolbarEnter(e);
                  }}
                />
              </div>
            </div>
          </div>

          <div
            className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0"
            ref={menuContainerRef}
          >
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                disabled={Boolean(exportingKey)}
                className="h-8 px-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-colors text-[11px] font-semibold flex items-center gap-1 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'export'}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{t('wb.exportMenu')}</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {openMenu === 'export' && (
                <div className="absolute right-0 mt-1.5 w-60 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onPrintManifest();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.print')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onEmailManifest();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.emailReport')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onDownloadManifestPdf();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.printPdf')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onDownloadManifestExcel();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t('wb.exportExcel')}</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onOpenConfig();
              }}
              title={`${t('wb.configureMenu')} (F12)`}
              className={cn(
                'h-8 px-2.5 rounded-lg border transition-colors text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                uiConfig.enableStripeView
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-border bg-card text-foreground hover:bg-muted'
              )}
            >
              <SlidersHorizontal
                className={cn(
                  'w-3.5 h-3.5',
                  uiConfig.enableStripeView
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-muted-foreground'
                )}
              />
              <span>{t('wb.configureMenu')}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'actions' ? null : 'actions'))}
                className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'actions'}
                aria-label={t('wb.actionsMenu')}
              >
                <span>{t('wb.actionsMenu')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>

              {openMenu === 'actions' && (
                <div className="absolute right-0 mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onToggleActivityDrawer();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    {uiConfig.showActivityDrawer ? (
                      <PanelRightClose className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <PanelRightOpen className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    )}
                    <span>{t('dcWb.toggleActivityDrawer')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRefreshCacheCounts();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('dcWb.refreshCache')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onClearHistory();
                    }}
                    disabled={recentActivities.length === 0}
                    className="w-full px-3 py-2 text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-muted flex items-center gap-2.5 disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('dcWb.clearHistory')}</span>
                  </button>

                  <div className="my-1 border-t border-border/70" />

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onResetFilters();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onFullBackup();
              }}
              disabled={Boolean(exportingKey)}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {exportingKey === 'full-backup' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{t('dcWb.fullBackup')}</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        {uiConfig.showSummaryStrip && (
          <div className="mt-2 pt-2 border-t border-border/60 grid grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('dcWb.periodVouchers')}
                </p>
                <p className="text-xs font-bold text-primary tabular-nums">
                  {metrics.periodVouchersCount.toLocaleString()}
                </p>
              </div>
              <span className="text-[10px] text-muted-foreground tabular-nums truncate">
                {fromDate} → {toDate}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('dcWb.cachedDatasets')}
                </p>
                <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {metrics.cachedReadyCount} / {metrics.totalDatasets}
                </p>
              </div>
              <Database className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('dcWb.totalCachedRecords')}
                </p>
                <p className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  {metrics.totalIndexedRecords.toLocaleString()}
                </p>
              </div>
              <TableIcon className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('dcWb.exportsLogged')}
                </p>
                <p className="text-xs font-bold text-foreground tabular-nums">
                  {metrics.exportsLogged}
                </p>
              </div>
              <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            </div>
          </div>
        )}
      </div>

      {/* Split Main Body */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col lg:flex-row gap-3 overflow-hidden">
        {/* Dataset Export Table */}
        <div className="flex-1 min-w-0 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden">
          <div
            ref={tableScrollRef}
            onScroll={(e) => {
              if (footerScrollRef.current) {
                footerScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
              }
            }}
            className="flex-1 min-h-0 overflow-auto scroll-smooth"
          >
            <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[740px]">
              <colgroup>
                <col className="w-11" />
                <col />
                {uiConfig.showCategoryCol && <col className="w-36" />}
                {uiConfig.showCacheStatusCol && <col className="w-40" />}
                <col className="w-28" />
                <col className="w-48" />
              </colgroup>
              <thead className="sticky top-0 z-20">
                <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  <th className="px-2.5 py-2.5 text-center bg-muted border-b border-border align-middle">
                    #
                  </th>
                  <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                    {t('dcWb.datasetCol')}
                  </th>
                  {uiConfig.showCategoryCol && (
                    <th className="px-2.5 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                      {t('dcWb.categoryCol')}
                    </th>
                  )}
                  {uiConfig.showCacheStatusCol && (
                    <th className="px-2.5 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                      {t('dcWb.scopeStatusCol')}
                    </th>
                  )}
                  <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                    {t('dcWb.recordsCol')}
                  </th>
                  <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                    {t('common.actions')}
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-border/50 text-xs bg-card">
                {filteredDatasets.length === 0 ? (
                  <tr>
                    <td
                      colSpan={colCount}
                      className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                    >
                      {t('dcWb.noDatasetsFound')}
                    </td>
                  </tr>
                ) : (
                  filteredDatasets.map((ds, idx) => {
                    const isSelected = hasNavigated && selectedIdx === idx;
                    const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;
                    const isBusyXlsx = exportingKey === `${ds.id}-xlsx`;
                    const isBusyJson = exportingKey === `${ds.id}-json`;

                    return (
                      <tr
                        key={ds.id}
                        ref={(el) => {
                          rowRefs.current[idx] = el;
                        }}
                        onMouseEnter={() => setSelectedIdx(idx)}
                        className={cn(
                          'transition-colors group',
                          isSelected
                            ? 'bg-primary/10 hover:bg-primary/15'
                            : isStripedOdd
                            ? 'bg-foreground/[0.06] dark:bg-foreground/[0.08] hover:bg-foreground/[0.11]'
                            : 'hover:bg-muted/40'
                        )}
                      >
                        <td className="px-2.5 py-2.5 text-center text-muted-foreground tabular-nums align-middle">
                          {idx + 1}
                        </td>

                        <td className="px-3 py-2.5 border-l border-border/20 align-middle">
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground truncate">{ds.title}</p>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {ds.description}
                            </p>
                          </div>
                        </td>

                        {uiConfig.showCategoryCol && (
                          <td className="px-2.5 py-2.5 text-center border-l border-border/20 align-middle">
                            <span
                              className={cn(
                                'inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider',
                                ds.category === 'transactions'
                                  ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                                  : ds.category === 'masters'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-purple-500/10 text-purple-600 dark:text-purple-400'
                              )}
                            >
                              {t(`dcWb.category.${ds.category}`)}
                            </span>
                          </td>
                        )}

                        {uiConfig.showCacheStatusCol && (
                          <td className="px-2.5 py-2.5 text-center border-l border-border/20 align-middle">
                            <span
                              className={cn(
                                'inline-block px-2 py-0.5 rounded text-[10px] font-semibold',
                                ds.periodSensitive
                                  ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                                  : ds.cachedCount !== null
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-muted text-muted-foreground'
                              )}
                            >
                              {ds.periodSensitive
                                ? t('dcWb.scope.dateBounded')
                                : ds.cachedCount !== null
                                ? t('dcWb.scope.cachedReady')
                                : t('dcWb.scope.cachedEmpty')}
                            </span>
                          </td>
                        )}

                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums border-l border-border/20 align-middle">
                          {ds.cachedCount !== null ? ds.cachedCount.toLocaleString() : '—'}
                        </td>

                        <td className="px-2.5 py-2.5 text-right border-l border-border/20 align-middle">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onExportDataset('xlsx', ds.id)}
                              disabled={Boolean(exportingKey)}
                              className="h-7 px-2.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-700 transition-colors text-[10px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer whitespace-nowrap shadow-2xs"
                            >
                              {isBusyXlsx ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <TableIcon className="w-3 h-3" />
                              )}
                              <span>{t('dcWb.exportXlsx')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onExportDataset('json', ds.id)}
                              disabled={Boolean(exportingKey)}
                              className="h-7 px-2.5 rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors text-[10px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer whitespace-nowrap shadow-2xs"
                            >
                              {isBusyJson ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <FileJson className="w-3 h-3" />
                              )}
                              <span>{t('dcWb.exportJson')}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pinned Bottom Summary Footer */}
          <div
            ref={footerScrollRef}
            style={scrollbarGutter ? { paddingRight: scrollbarGutter } : undefined}
            className="flex-none overflow-hidden border-t-2 border-border bg-muted shadow-[0_-2px_6px_rgba(0,0,0,0.06)]"
          >
            <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[740px] text-xs">
              <colgroup>
                <col className="w-11" />
                <col />
                {uiConfig.showCategoryCol && <col className="w-36" />}
                {uiConfig.showCacheStatusCol && <col className="w-40" />}
                <col className="w-28" />
                <col className="w-48" />
              </colgroup>
              <tbody>
                <tr className="font-bold text-foreground">
                  <td
                    colSpan={2}
                    className="px-4 py-2.5 uppercase text-[11px] tracking-wider align-middle"
                  >
                    {t('dcWb.totalDatasets')}: {filteredDatasets.length}
                  </td>
                  {uiConfig.showCategoryCol && (
                    <td className="px-2.5 py-2.5 text-center border-l border-border align-middle text-[10px] text-muted-foreground">
                      {categoryFilter === 'All'
                        ? t('dcWb.allCategories')
                        : t(`dcWb.category.${categoryFilter}`)}
                    </td>
                  )}
                  {uiConfig.showCacheStatusCol && (
                    <td className="px-2.5 py-2.5 text-center border-l border-border align-middle text-[10px] text-muted-foreground">
                      {fromDate} → {toDate}
                    </td>
                  )}
                  <td className="px-3 py-2.5 text-right tabular-nums border-l border-border align-middle text-primary">
                    {filteredDatasets
                      .reduce((sum, d) => sum + (d.cachedCount ?? 0), 0)
                      .toLocaleString()}
                  </td>
                  <td className="px-3 py-2.5 text-right border-l border-border align-middle text-[10px] text-muted-foreground">
                    {t('dcWb.exportsLogged')}: {recentActivities.length}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Export Activity Log Drawer */}
        {uiConfig.showActivityDrawer && (
          <div className="w-full lg:w-[320px] xl:w-[340px] shrink-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden min-h-0">
            <div className="px-4 py-3 border-b border-border bg-muted/40 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Clock className="w-4 h-4 text-primary shrink-0" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground truncate">
                  {t('dcWb.activityDrawerTitle')}
                </h3>
              </div>
              {recentActivities.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer shrink-0"
                >
                  {t('dcWb.clearHistory')}
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5">
              {recentActivities.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-border bg-muted/20 text-center space-y-2">
                  <Database className="w-6 h-6 text-muted-foreground mx-auto opacity-60" />
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {t('dcWb.noActivityYet')}
                  </p>
                </div>
              ) : (
                recentActivities.map((act) => (
                  <div
                    key={act.id}
                    className="p-3 rounded-xl border border-border/70 bg-background/80 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          'text-[9px] font-bold uppercase px-1.5 py-0.5 rounded',
                          act.format === 'XLSX'
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : act.format === 'BUNDLE'
                            ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400'
                            : act.format === 'PDF'
                            ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                            : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                        )}
                      >
                        {act.format}
                      </span>
                      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-mono">
                        <span>{act.time}</span>
                        <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                      </div>
                    </div>
                    <p className="text-xs font-semibold text-foreground">{act.type}</p>
                    <p className="text-[10px] text-muted-foreground leading-relaxed">
                      {act.details}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
