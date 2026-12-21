import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  Download,
  Edit2,
  FileSpreadsheet,
  Filter,
  Hash,
  Mail,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Ruler,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

export type UnitDecimalFilter = 'all' | 'integer' | 'decimal';
export type UnitSortOrder = 'default' | 'az' | 'za' | 'decimals_desc';

interface UnitWorkbenchProps {
  units: any[];
  filteredUnits: any[];
  loading: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  decimalFilter: UnitDecimalFilter;
  onDecimalFilterChange: (f: UnitDecimalFilter) => void;
  sortOrder: UnitSortOrder;
  onSortOrderChange: (s: UnitSortOrder) => void;
  onCreateNew: () => void;
  onEditUnit: (unit: any) => void;
  onDeleteUnit: (unit: any) => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onExportExcel: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onEmailReport: () => void;
  isModalOpen: boolean;
}

function formatPrecisionPreview(decimalsRaw: any): string {
  const decimals = Math.max(0, Math.min(6, Number(decimalsRaw) || 0));
  if (decimals === 0) return '100';
  return `100.${'0'.repeat(decimals)}`;
}

export const UnitWorkbench: React.FC<UnitWorkbenchProps> = ({
  units,
  filteredUnits,
  loading,
  searchQuery,
  onSearchChange,
  decimalFilter,
  onDecimalFilterChange,
  sortOrder,
  onSortOrderChange,
  onCreateNew,
  onEditUnit,
  onDeleteUnit,
  onRefresh,
  onResetFilters,
  onExportExcel,
  onPrint,
  onDownloadPDF,
  onEmailReport,
  isModalOpen,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const desktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileRowRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_units') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_units', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const exportDisabled = loading || filteredUnits.length === 0;
  const decimalUnitsCount = filteredUnits.filter((u) => (Number(u.decimal_places) || 0) > 0).length;
  const maxDecimalPlaces = filteredUnits.reduce(
    (max, u) => Math.max(max, Number(u.decimal_places) || 0),
    0
  );

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && filteredUnits.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [filteredUnits.length, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [searchQuery, decimalFilter, sortOrder]);

  useEffect(() => {
    if (selectedIndex >= filteredUnits.length && filteredUnits.length > 0) {
      setSelectedIndex(0);
    }
  }, [filteredUnits.length, selectedIndex]);

  useEffect(() => {
    if (!hasNavigated) return;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const el = isMobile
      ? mobileRowRefs.current[selectedIndex]
      : desktopRowRefs.current[selectedIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, hasNavigated]);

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
        if (searchQuery) {
          e.preventDefault();
          onSearchChange('');
          setSelectedIndex(0);
          setHasNavigated(false);
          searchInputRef.current?.focus();
        } else if (hasNavigated || document.activeElement === searchInputRef.current) {
          setHasNavigated(false);
          searchInputRef.current?.blur();
        }
        return;
      }

      if (filteredUnits.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < filteredUnits.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredUnits.length - 1));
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
        e.preventDefault();
        const item = filteredUnits[selectedIndex];
        if (item) {
          onEditUnit(item);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    filteredUnits,
    hasNavigated,
    isModalOpen,
    onEditUnit,
    onSearchChange,
    openMenu,
    searchQuery,
    selectedIndex,
  ]);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => {
        if (!isModalOpen) {
          containVoucherTab(e, workbenchRef.current);
        }
      }}
      className="h-[calc(100dvh-3.5rem)] bg-background text-foreground flex flex-col overflow-hidden"
    >
      {/* Fixed Single-Line Workbench Header */}
      <div
        ref={toolbarRef}
        className="shrink-0 z-30 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Search, Precision Filter & Sort */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[170px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setHasNavigated(false);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('unitsWb.searchPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-8 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {searchQuery ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      onSearchChange('');
                      searchInputRef.current?.focus();
                    }}
                    title={t('common.clear')}
                    aria-label={t('common.clear')}
                    className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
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

            <div className="relative w-40 xl:w-44 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={decimalFilter}
                onChange={(e) => onDecimalFilterChange(e.target.value as UnitDecimalFilter)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('unitsWb.colDecimalPlaces')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="all">{t('unitsWb.filterAllDecimals')}</option>
                <option value="integer">{t('unitsWb.filterIntegerOnly')}</option>
                <option value="decimal">{t('unitsWb.filterWithDecimals')}</option>
              </select>
            </div>

            <div className="relative w-36 xl:w-40 shrink-0">
              <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={sortOrder}
                onChange={(e) => onSortOrderChange(e.target.value as UnitSortOrder)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('wb.sortOrder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="default">{t('unitsWb.sortDefault')}</option>
                <option value="az">{t('unitsWb.sortNameAz')}</option>
                <option value="za">{t('unitsWb.sortNameZa')}</option>
                <option value="decimals_desc">{t('unitsWb.sortDecimalsDesc')}</option>
              </select>
            </div>
          </div>

          {/* Action Menus & Primary CTA */}
          <div
            className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0"
            ref={menuContainerRef}
          >
            {/* Export */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                disabled={exportDisabled}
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
                      onExportExcel();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t('wb.exportExcel')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Configure */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'configure' ? null : 'configure'))}
                className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'configure'}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
                <span>{t('wb.configureMenu')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>

              {openMenu === 'configure' && (
                <div className="absolute right-0 mt-1.5 w-52 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={toggleStripeView}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('wb.stripeView')}</span>
                    <span
                      className={cn(
                        'text-[10px] tracking-wide',
                        stripeView
                          ? 'px-1.5 py-0.5 rounded font-bold bg-highlight text-highlight-foreground'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {stripeView ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Actions */}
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
                <div className="absolute right-0 mt-1.5 w-52 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRefresh();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.refresh')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onResetFilters();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Add Unit */}
            <button
              type="button"
              onClick={onCreateNew}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('unitsWb.addUnit')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Data Area */}
      <div className="flex-1 min-h-0 overflow-hidden p-4 lg:p-5 flex flex-col">
        {loading && units.length === 0 ? (
          <div className="bg-card border border-border rounded-xl p-4">
            <SkeletonLoader type="table" pageKey="inventory" isFullPage={false} />
          </div>
        ) : filteredUnits.length > 0 ? (
          <>
            {/* Desktop High-Density Table */}
            <div className="hidden md:flex flex-col flex-1 min-h-0 bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="flex-1 min-h-0 overflow-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-muted/95 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-14 align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[160px] align-middle">
                        {t('unitsWb.colSymbol')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[220px] align-middle">
                        {t('unitsWb.colFormalName')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-36 align-middle">
                        {t('unitsWb.colDecimalPlaces')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-40 align-middle">
                        {t('unitsWb.colPrecisionExample')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-28 align-middle">
                        {t('alterWb.col.action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredUnits.map((u, idx) => {
                      const isSelected = hasNavigated && selectedIndex === idx;
                      const decPlaces = Math.max(0, Number(u.decimal_places) || 0);
                      return (
                        <tr
                          key={u.id}
                          ref={(el) => {
                            desktopRowRefs.current[idx] = el;
                          }}
                          onClick={() => {
                            setSelectedIndex(idx);
                            onEditUnit(u);
                          }}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={cn(
                            'cursor-pointer transition-colors',
                            isSelected
                              ? 'bg-primary/10 hover:bg-primary/15'
                              : stripeView && idx % 2 !== 0
                              ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                              : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-3 py-2.5 text-center text-xs font-medium text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <div className="flex items-center gap-2 min-w-0">
                              <Ruler className="w-3.5 h-3.5 text-primary shrink-0" />
                              <span className="text-xs sm:text-sm font-semibold text-foreground uppercase truncate">
                                {u.name}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-foreground align-middle">
                            <span className="line-clamp-1">
                              {u.formal_name || t('unitsWb.noFormalName')}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center text-xs font-semibold text-foreground tabular-nums align-middle">
                            <span className="inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded bg-muted/70 border border-border/70">
                              <Hash className="w-3 h-3 text-muted-foreground" />
                              {decPlaces}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right text-xs font-mono text-muted-foreground tabular-nums align-middle">
                            {formatPrecisionPreview(decPlaces)} {u.name}
                          </td>
                          <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEditUnit(u);
                                }}
                                title={t('common.edit')}
                                aria-label={`${t('common.edit')} ${u.name}`}
                                className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteUnit(u);
                                }}
                                title={t('common.delete')}
                                aria-label={`${t('common.delete')} ${u.name}`}
                                className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-muted/95 backdrop-blur-xs border-t border-border sticky bottom-0 z-10">
                    <tr>
                      <td className="px-3 py-2.5 text-center text-[11px] font-bold text-muted-foreground tabular-nums align-middle">
                        Σ
                      </td>
                      <td className="px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-foreground align-middle">
                        {t('unitsWb.summaryTotalLabel')}
                      </td>
                      <td className="px-3 py-2.5 text-xs font-medium text-muted-foreground align-middle">
                        {t('unitsWb.recordsCount', { count: filteredUnits.length })}
                      </td>
                      <td className="px-3 py-2.5 text-center text-xs font-semibold text-foreground tabular-nums align-middle">
                        {t('unitsWb.summaryDecimalUnits', { count: decimalUnitsCount })}
                      </td>
                      <td className="px-3 py-2.5 text-right text-xs font-mono font-semibold text-foreground tabular-nums align-middle">
                        Max {maxDecimalPlaces}
                      </td>
                      <td className="px-3 py-2.5 align-middle" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Mobile Compact List + Pinned Bottom Summary */}
            <div className="md:hidden flex-1 min-h-0 flex flex-col bg-card border border-border rounded-xl overflow-hidden">
              <div className="flex-1 min-h-0 overflow-auto divide-y divide-border">
                {filteredUnits.map((u, idx) => {
                  const isSelected = hasNavigated && selectedIndex === idx;
                  const decPlaces = Math.max(0, Number(u.decimal_places) || 0);
                  return (
                    <div
                      key={u.id}
                      ref={(el) => {
                        mobileRowRefs.current[idx] = el;
                      }}
                      className={cn(
                        'flex items-center justify-between gap-2 px-3.5 py-3 transition-colors',
                        isSelected
                          ? 'bg-primary/10'
                          : stripeView && idx % 2 !== 0
                          ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                          : 'hover:bg-muted/40'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => onEditUnit(u)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <Ruler className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="text-sm font-semibold text-foreground uppercase truncate">
                            {u.name}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate mt-0.5 tabular-nums">
                          {(u.formal_name || t('unitsWb.noFormalName'))} · {t('unitsWb.decimalsPrefix')} {decPlaces}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEditUnit(u)}
                          title={t('common.edit')}
                          aria-label={`${t('common.edit')} ${u.name}`}
                          className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteUnit(u)}
                          title={t('common.delete')}
                          aria-label={`${t('common.delete')} ${u.name}`}
                          className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="shrink-0 bg-muted/95 border-t border-border px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-foreground">
                <span>{t('unitsWb.recordsCount', { count: filteredUnits.length })}</span>
                <span className="text-muted-foreground tabular-nums">
                  {t('unitsWb.summaryDecimalUnits', { count: decimalUnitsCount })}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-3">
            <Ruler className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
            <p className="text-sm font-semibold text-foreground">
              {units.length === 0 ? t('unitsWb.emptyState') : t('unitsWb.emptyFiltered')}
            </p>
            <div className="flex items-center justify-center gap-2">
              {(searchQuery || decimalFilter !== 'all' || sortOrder !== 'default') && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
                >
                  {t('wb.resetFilters')}
                </button>
              )}
              <button
                type="button"
                onClick={onCreateNew}
                className="px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('unitsWb.addUnit')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
