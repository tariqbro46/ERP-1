import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Edit2,
  FileSpreadsheet,
  Mail,
  Percent,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber } from '../../lib/utils';
import { TaxRate } from '../../types';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { containVoucherTab } from '../voucher/types';
import { TaxManagementUiConfig } from './TaxManagementConfigModal';

const TOOLBAR_FOCUS_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface PeriodTaxSummary {
  salesBaseAmount: number;
  salesTaxAmount: number;
  purchaseBaseAmount: number;
  purchaseTaxAmount: number;
  netPayable: number;
  dutiesLedgerBalance: number;
  salesVoucherCount: number;
  purchaseVoucherCount: number;
  rateMatches: Record<string, { lineCount: number; taxAmount: number }>;
}

interface TaxManagementWorkbenchProps {
  taxRates: TaxRate[];
  filteredTaxRates: TaxRate[];
  loading: boolean;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  typeFilter: 'All' | 'VAT' | 'GST' | 'Service Tax' | 'Sales Tax';
  onTypeFilterChange: (val: 'All' | 'VAT' | 'GST' | 'Service Tax' | 'Sales Tax') => void;
  statusFilter: 'All' | 'Active' | 'Inactive';
  onStatusFilterChange: (val: 'All' | 'Active' | 'Inactive') => void;
  periodSummary: PeriodTaxSummary;
  uiConfig: TaxManagementUiConfig;
  isModalOpen: boolean;
  togglingId: string | null;
  onOpenConfig: () => void;
  onAddTaxRate: () => void;
  onEditTaxRate: (tax: TaxRate) => void;
  onToggleActive: (tax: TaxRate) => void;
  onDeleteTaxRate: (tax: TaxRate) => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const TaxManagementWorkbench: React.FC<TaxManagementWorkbenchProps> = ({
  taxRates,
  filteredTaxRates,
  loading,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  searchTerm,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
  statusFilter,
  onStatusFilterChange,
  periodSummary,
  uiConfig,
  isModalOpen,
  togglingId,
  onOpenConfig,
  onAddTaxRate,
  onEditTaxRate,
  onToggleActive,
  onDeleteTaxRate,
  onRefresh,
  onResetFilters,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onEmailReport,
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
  }, [filteredTaxRates.length, loading, uiConfig]);

  const rateStats = useMemo(() => {
    const activeCount = taxRates.filter((r) => r.isActive).length;
    const inactiveCount = taxRates.length - activeCount;
    const avgRate =
      taxRates.length > 0
        ? taxRates.reduce((sum, r) => sum + (Number(r.rate) || 0), 0) / taxRates.length
        : 0;
    const filteredAvgRate =
      filteredTaxRates.length > 0
        ? filteredTaxRates.reduce((sum, r) => sum + (Number(r.rate) || 0), 0) / filteredTaxRates.length
        : 0;
    return {
      totalCount: taxRates.length,
      activeCount,
      inactiveCount,
      avgRate,
      filteredAvgRate,
    };
  }, [taxRates, filteredTaxRates]);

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
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && filteredTaxRates.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(e.currentTarget as HTMLElement);
    },
    [advanceToolbarFocus, filteredTaxRates.length, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedIdx(0);
    setHasNavigated(false);
  }, [searchTerm, typeFilter, statusFilter, startDate, endDate]);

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

      if (filteredTaxRates.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev + 1 < filteredTaxRates.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev > 0 ? prev - 1 : filteredTaxRates.length - 1));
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
        const selected = filteredTaxRates[selectedIdx];
        if (!selected) return;
        e.preventDefault();
        onEditTaxRate(selected);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    filteredTaxRates,
    hasNavigated,
    isModalOpen,
    onEditTaxRate,
    onOpenConfig,
    onSearchChange,
    openMenu,
    searchTerm,
    selectedIdx,
  ]);

  const colCount =
    6 + (uiConfig.showDescriptionCol ? 1 : 0) + (uiConfig.showVoucherUsageCol ? 1 : 0);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col flex-1 min-h-0 h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Fixed Single-Line Workbench Header */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          {/* Search + Type/Status/Date Period */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[160px]">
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
                placeholder={t('taxWb.searchPlaceholder')}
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
              value={typeFilter}
              onChange={(e) =>
                onTypeFilterChange(e.target.value as 'All' | 'VAT' | 'GST' | 'Service Tax' | 'Sales Tax')
              }
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('taxWb.allTypes')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="All">{t('taxWb.allTypes')}</option>
              <option value="VAT">VAT</option>
              <option value="GST">GST</option>
              <option value="Service Tax">Service Tax</option>
              <option value="Sales Tax">Sales Tax</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) =>
                onStatusFilterChange(e.target.value as 'All' | 'Active' | 'Inactive')
              }
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('taxWb.allStatuses')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="All">{t('taxWb.allStatuses')}</option>
              <option value="Active">{t('taxWb.active')}</option>
              <option value="Inactive">{t('taxWb.inactive')}</option>
            </select>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="w-[126px]">
                <DateInput
                  value={startDate}
                  onChange={onStartDateChange}
                  fieldSize="semi-compact"
                  ariaLabel={t('taxWb.periodFrom')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleToolbarEnter(e);
                  }}
                />
              </div>
              <span className="text-[10px] font-bold text-muted-foreground">→</span>
              <div className="w-[126px]">
                <DateInput
                  value={endDate}
                  onChange={onEndDateChange}
                  fieldSize="semi-compact"
                  ariaLabel={t('taxWb.periodTo')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleToolbarEnter(e);
                  }}
                />
              </div>
            </div>
          </div>

          {/* Grouped Actions: Export, Configure, Actions, Primary Add */}
          <div
            className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0"
            ref={menuContainerRef}
          >
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                disabled={loading}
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
                      onPrint();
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
                      onEmailReport();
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
                      onDownloadPDF();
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
                      onDownloadExcel();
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
                <div className="absolute right-0 mt-1.5 w-48 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRefresh();
                    }}
                    disabled={loading}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <RotateCw
                      className={cn(
                        'w-3.5 h-3.5 text-muted-foreground shrink-0',
                        loading && 'animate-spin text-primary'
                      )}
                    />
                    <span>{t('wb.refresh')}</span>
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
                onAddTaxRate();
              }}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('taxWb.addTaxRate')}</span>
            </button>
          </div>
        </div>

        {/* Real Period Tax & Compliance Summary Strip */}
        {uiConfig.showSummaryStrip && (
          <div className="mt-2 pt-2 border-t border-border/60 grid grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('taxWb.activeDefinitions')}
                </p>
                <p className="text-xs font-bold text-foreground tabular-nums">
                  {rateStats.activeCount} / {rateStats.totalCount}
                </p>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-muted text-muted-foreground tabular-nums shrink-0">
                {t('taxWb.avgRate')}: {formatNumber(rateStats.avgRate)}%
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('taxWb.salesOutputTax')} ({periodSummary.salesVoucherCount})
                </p>
                <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  ৳ {formatNumber(periodSummary.salesTaxAmount)}
                </p>
              </div>
              <span className="text-[10px] text-muted-foreground tabular-nums truncate">
                {t('taxWb.taxableBase')}: ৳ {formatNumber(periodSummary.salesBaseAmount)}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('taxWb.purchaseInputTax')} ({periodSummary.purchaseVoucherCount})
                </p>
                <p className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  ৳ {formatNumber(periodSummary.purchaseTaxAmount)}
                </p>
              </div>
              <span className="text-[10px] text-muted-foreground tabular-nums truncate">
                {t('taxWb.taxableBase')}: ৳ {formatNumber(periodSummary.purchaseBaseAmount)}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('taxWb.netTaxPayable')}
                </p>
                <p
                  className={cn(
                    'text-xs font-bold tabular-nums',
                    periodSummary.netPayable > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : periodSummary.netPayable < 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-foreground'
                  )}
                >
                  ৳ {formatNumber(Math.abs(periodSummary.netPayable))}
                  {periodSummary.netPayable > 0
                    ? ' Cr'
                    : periodSummary.netPayable < 0
                    ? ' Dr'
                    : ''}
                </p>
              </div>
              <div className="text-right min-w-0">
                <span
                  className={cn(
                    'block text-[9px] font-bold uppercase tracking-wider truncate',
                    periodSummary.netPayable > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : periodSummary.netPayable < 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-muted-foreground'
                  )}
                >
                  {periodSummary.netPayable > 0
                    ? t('taxWb.taxPayableCr')
                    : periodSummary.netPayable < 0
                    ? t('taxWb.inputCreditDr')
                    : t('taxWb.settledZero')}
                </span>
                <span className="block text-[10px] text-muted-foreground tabular-nums truncate">
                  {t('taxWb.dutiesLedgerBal')}: ৳ {formatNumber(Math.abs(periodSummary.dutiesLedgerBalance))}
                  {periodSummary.dutiesLedgerBalance > 0
                    ? ' Dr'
                    : periodSummary.dutiesLedgerBalance < 0
                    ? ' Cr'
                    : ''}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bounded Scroll Table Container */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col overflow-hidden">
        {loading ? (
          <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
            <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
          </div>
        ) : (
          <div className="flex-1 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden">
            <div
              ref={tableScrollRef}
              onScroll={(e) => {
                if (footerScrollRef.current) {
                  footerScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
                }
              }}
              className="flex-1 min-h-0 overflow-auto scroll-smooth"
            >
              <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[820px]">
                <colgroup>
                  <col className="w-12" />
                  <col />
                  <col className="w-32" />
                  <col className="w-28" />
                  {uiConfig.showDescriptionCol && <col className="w-60" />}
                  {uiConfig.showVoucherUsageCol && <col className="w-44" />}
                  <col className="w-32" />
                  <col className="w-40" />
                </colgroup>
                <thead className="sticky top-0 z-20">
                  <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-3 py-2.5 text-center bg-muted border-b border-border align-middle">
                      #
                    </th>
                    <th className="px-4 py-2.5 bg-muted border-b border-l border-border align-middle">
                      {t('taxWb.taxName')}
                    </th>
                    <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                      {t('taxWb.taxType')}
                    </th>
                    <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                      {t('taxWb.ratePercent')}
                    </th>
                    {uiConfig.showDescriptionCol && (
                      <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                        {t('taxWb.description')}
                      </th>
                    )}
                    {uiConfig.showVoucherUsageCol && (
                      <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                        {t('taxWb.voucherMatches')}
                      </th>
                    )}
                    <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                      {t('taxWb.status')}
                    </th>
                    <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                      {t('common.actions')}
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-border/50 text-xs bg-card">
                  {filteredTaxRates.length === 0 ? (
                    <tr>
                      <td
                        colSpan={colCount}
                        className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                      >
                        {t('taxWb.noRatesFound')}
                      </td>
                    </tr>
                  ) : (
                    filteredTaxRates.map((tax, idx) => {
                      const isSelected = hasNavigated && selectedIdx === idx;
                      const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;
                      const rateKey = Number(tax.rate || 0).toFixed(2);
                      const usage = periodSummary.rateMatches[rateKey] || {
                        lineCount: 0,
                        taxAmount: 0,
                      };

                      return (
                        <tr
                          key={tax.id}
                          ref={(el) => {
                            rowRefs.current[idx] = el;
                          }}
                          onMouseEnter={() => setSelectedIdx(idx)}
                          onClick={() => onEditTaxRate(tax)}
                          className={cn(
                            'transition-colors cursor-pointer group',
                            isSelected
                              ? 'bg-primary/10 hover:bg-primary/15'
                              : isStripedOdd
                              ? 'bg-foreground/[0.06] dark:bg-foreground/[0.08] hover:bg-foreground/[0.11]'
                              : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-3 py-2 text-center text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>

                          <td className="px-4 py-2 border-l border-border/20 align-middle">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-7 h-7 rounded-md bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                                <Percent className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              </div>
                              <span className="font-semibold text-foreground uppercase tracking-tight truncate">
                                {tax.name}
                              </span>
                            </div>
                          </td>

                          <td className="px-3 py-2 text-center border-l border-border/20 align-middle">
                            <span className="inline-flex items-center text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-muted text-foreground border border-border/70">
                              {tax.type}
                            </span>
                          </td>

                          <td className="px-3 py-2 text-right font-mono font-bold text-foreground tabular-nums border-l border-border/20 align-middle">
                            {formatNumber(tax.rate)}%
                          </td>

                          {uiConfig.showDescriptionCol && (
                            <td className="px-3 py-2 border-l border-border/20 align-middle text-[11px] text-muted-foreground truncate">
                              {tax.description || '—'}
                            </td>
                          )}

                          {uiConfig.showVoucherUsageCol && (
                            <td className="px-3 py-2 text-right border-l border-border/20 align-middle tabular-nums">
                              {usage.lineCount > 0 ? (
                                <div className="flex flex-col items-end">
                                  <span className="font-semibold text-foreground">
                                    ৳ {formatNumber(usage.taxAmount)}
                                  </span>
                                  <span className="text-[10px] text-muted-foreground">
                                    {t('taxWb.matchedVouchersCount', { count: usage.lineCount })}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                          )}

                          <td
                            className="px-3 py-2 text-center border-l border-border/20 align-middle"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={togglingId === tax.id}
                              onClick={() => onToggleActive(tax)}
                              title={t('taxWb.toggleStatusHint')}
                              className={cn(
                                'inline-flex items-center justify-center text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border transition-colors cursor-pointer disabled:opacity-50',
                                tax.isActive
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 hover:bg-rose-500/20'
                              )}
                            >
                              {tax.isActive ? t('taxWb.active') : t('taxWb.inactive')}
                            </button>
                          </td>

                          <td
                            className="px-3 py-2 text-right border-l border-border/20 align-middle"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onEditTaxRate(tax)}
                                title={t('common.edit')}
                                className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                              >
                                <Edit2 className="w-3 h-3 shrink-0" />
                                <span>{t('common.edit')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteTaxRate(tax)}
                                title={t('common.delete')}
                                className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                              >
                                <Trash2 className="w-3 h-3 shrink-0" />
                                <span>{t('common.delete')}</span>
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
              <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[820px] text-xs">
                <colgroup>
                  <col className="w-12" />
                  <col />
                  <col className="w-32" />
                  <col className="w-28" />
                  {uiConfig.showDescriptionCol && <col className="w-60" />}
                  {uiConfig.showVoucherUsageCol && <col className="w-44" />}
                  <col className="w-32" />
                  <col className="w-40" />
                </colgroup>
                <tbody>
                  <tr className="font-bold text-foreground">
                    <td
                      colSpan={2}
                      className="px-4 py-2.5 uppercase text-[11px] tracking-wider align-middle"
                    >
                      <div className="flex items-center gap-3 flex-wrap">
                        <span>
                          {t('taxWb.totalRates')}: {filteredTaxRates.length}
                        </span>
                        <span className="text-[10px] font-semibold text-muted-foreground">
                          ({t('taxWb.active')}: {rateStats.activeCount} · {t('taxWb.inactive')}:{' '}
                          {rateStats.inactiveCount})
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center border-l border-border align-middle text-[10px] text-muted-foreground uppercase">
                      {typeFilter}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums border-l border-border align-middle whitespace-nowrap">
                      <span className="block text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
                        {t('taxWb.avgRate')}
                      </span>
                      <span className="text-primary">{formatNumber(rateStats.filteredAvgRate)}%</span>
                    </td>
                    {uiConfig.showDescriptionCol && (
                      <td className="px-3 py-2.5 border-l border-border align-middle text-[10px] text-muted-foreground truncate">
                        {startDate} → {endDate}
                      </td>
                    )}
                    {uiConfig.showVoucherUsageCol && (
                      <td className="px-3 py-2.5 text-right tabular-nums border-l border-border align-middle whitespace-nowrap">
                        <span className="block text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
                          {periodSummary.netPayable > 0
                            ? t('taxWb.taxPayableCr')
                            : periodSummary.netPayable < 0
                            ? t('taxWb.inputCreditDr')
                            : t('taxWb.netTaxPayable')}
                        </span>
                        <span>
                          ৳ {formatNumber(Math.abs(periodSummary.netPayable))}
                          {periodSummary.netPayable > 0
                            ? ' Cr'
                            : periodSummary.netPayable < 0
                            ? ' Dr'
                            : ''}
                        </span>
                      </td>
                    )}
                    <td
                      colSpan={2}
                      className="px-3 py-2.5 text-right border-l border-border align-middle text-[10px] text-muted-foreground"
                    >
                      {t('taxWb.salesOutputTax')}: ৳ {formatNumber(periodSummary.salesTaxAmount)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
