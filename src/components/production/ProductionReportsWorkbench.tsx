import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  Layers,
  Mail,
  Package,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber } from '../../lib/utils';
import { OrderStatus } from '../../types';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { containVoucherTab } from '../voucher/types';
import { ProductionReportsUiConfig } from './ProductionReportsConfigModal';

const TOOLBAR_FOCUS_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface ProductionReportRow {
  key: string;
  clientName: string;
  itemName: string;
  printDesign: string;
  machines: string[];
  orderTypes: string[];
  statuses: string[];
  totalQuantity: number;
  totalValue: number;
  orderCount: number;
  orderIds: string[];
  lastOrderDate: string;
}

interface ProductionReportsWorkbenchProps {
  rows: ProductionReportRow[];
  loading: boolean;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  typeFilter: 'All' | 'Production' | 'Sales';
  onTypeFilterChange: (val: 'All' | 'Production' | 'Sales') => void;
  statusFilter: OrderStatus | 'All';
  onStatusFilterChange: (val: OrderStatus | 'All') => void;
  uiConfig: ProductionReportsUiConfig;
  isModalOpen: boolean;
  onOpenConfig: () => void;
  onToggleGrouping: () => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
  formatReportDate: (rawDate: string | undefined) => string;
}

export const ProductionReportsWorkbench: React.FC<ProductionReportsWorkbenchProps> = ({
  rows,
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
  uiConfig,
  isModalOpen,
  onOpenConfig,
  onToggleGrouping,
  onRefresh,
  onResetFilters,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onEmailReport,
  formatReportDate,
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
  }, [rows.length, loading, uiConfig]);

  const totals = useMemo(() => {
    const distinctOrders = new Set<string>();
    let totalQty = 0;
    let totalValue = 0;

    rows.forEach((row) => {
      totalQty += row.totalQuantity;
      totalValue += row.totalValue;
      row.orderIds.forEach((oid) => distinctOrders.add(oid));
    });

    return {
      rowCount: rows.length,
      distinctOrdersCount: distinctOrders.size,
      totalQty,
      totalValue,
    };
  }, [rows]);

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
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(e.currentTarget as HTMLElement);
    },
    [advanceToolbarFocus, isModalOpen]
  );

  useEffect(() => {
    setSelectedIdx(0);
    setHasNavigated(false);
  }, [startDate, endDate, searchTerm, typeFilter, statusFilter, uiConfig.groupByClientOnly]);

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

      if (rows.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev + 1 < rows.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev > 0 ? prev - 1 : rows.length - 1));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasNavigated, isModalOpen, onOpenConfig, onSearchChange, openMenu, rows.length, searchTerm]);

  const colCount =
    5 +
    (uiConfig.showDesignColumn ? 1 : 0) +
    (uiConfig.showMachineColumn ? 1 : 0) +
    (uiConfig.showFinancialValue ? 1 : 0);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col flex-1 min-h-0 h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Fixed Toolbar */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          {/* Date Range + Search + Type & Status Filters */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="w-[126px] shrink-0">
              <DateInput
                value={startDate}
                onChange={onStartDateChange}
                fieldSize="semi-compact"
                ariaLabel={t('common.from')}
                onKeyDown={(e) => handleToolbarEnter(e)}
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] font-semibold text-muted-foreground whitespace-nowrap">
                {t('common.to')}
              </span>
              <div className="w-[126px] shrink-0">
                <DateInput
                  value={endDate}
                  onChange={onEndDateChange}
                  fieldSize="semi-compact"
                  ariaLabel={t('common.to')}
                  onKeyDown={(e) => handleToolbarEnter(e)}
                />
              </div>
            </div>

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
                onKeyDown={(e) => handleToolbarEnter(e)}
                placeholder={t('prodRepWb.searchPlaceholder')}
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
              onChange={(e) => onTypeFilterChange(e.target.value as 'All' | 'Production' | 'Sales')}
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('prodWb.allTypes')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="All">{t('prodWb.allTypes')}</option>
              <option value="Production">Production</option>
              <option value="Sales">Sales</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value as OrderStatus | 'All')}
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('prodWb.allStatuses')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="All">{t('prodWb.allStatuses')}</option>
              <option value="Pending">{t('production.status.Pending')}</option>
              <option value="Printing">{t('production.status.Printing')}</option>
              <option value="Completed">{t('production.status.Completed')}</option>
              <option value="Delivered">{t('production.status.Delivered')}</option>
              <option value="Cancelled">{t('production.status.Cancelled')}</option>
            </select>
          </div>

          {/* Grouped Controls: Export, Direct Configure, Clean Actions (No 3-dot icon) */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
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
                <div className="absolute right-0 mt-1.5 w-60 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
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

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onToggleGrouping();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Layers className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>
                      {uiConfig.groupByClientOnly
                        ? t('prodRepWb.groupDetailed')
                        : t('prodRepWb.groupClientSummary')}
                    </span>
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
          </div>
        </div>
      </div>

      {/* Bounded Table Container: Sealed Header & Sealed Footer */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col overflow-hidden">
        {loading ? (
          <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
            <SkeletonLoader type="table" pageKey="payroll" isFullPage={false} />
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
              <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[860px]">
                <colgroup>
                  <col className="w-10" />
                  <col />
                  <col />
                  {uiConfig.showDesignColumn && <col className="w-44" />}
                  {uiConfig.showMachineColumn && <col className="w-36" />}
                  <col className="w-24" />
                  <col className="w-32" />
                  {uiConfig.showFinancialValue && <col className="w-32" />}
                  <col className="w-36" />
                </colgroup>
                <thead className="sticky top-0 z-20">
                  <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-3 py-2.5 text-center bg-muted border-b border-border align-middle">
                      #
                    </th>
                    <th className="px-4 py-2.5 bg-muted border-b border-l border-border align-middle">
                      {t('prodRepWb.clientName')}
                    </th>
                    <th className="px-4 py-2.5 bg-muted border-b border-l border-border align-middle">
                      {t('prodRepWb.itemBag')}
                    </th>
                    {uiConfig.showDesignColumn && (
                      <th className="px-4 py-2.5 bg-muted border-b border-l border-border align-middle">
                        {t('prodRepWb.printDesign')}
                      </th>
                    )}
                    {uiConfig.showMachineColumn && (
                      <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                        {t('prodWb.machine')}
                      </th>
                    )}
                    <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                      {t('prodRepWb.orders')}
                    </th>
                    <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border text-foreground align-middle">
                      {t('prodWb.totalQty')}
                    </th>
                    {uiConfig.showFinancialValue && (
                      <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                        {t('prodWb.value')} (৳)
                      </th>
                    )}
                    <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                      {t('prodRepWb.lastOrder')}
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-border/50 text-xs bg-card">
                  {rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={colCount}
                        className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                      >
                        {t('prodRepWb.noDataMatch')}
                      </td>
                    </tr>
                  ) : (
                    rows.map((row, idx) => {
                      const isSelected = hasNavigated && selectedIdx === idx;
                      const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;

                      return (
                        <tr
                          key={row.key}
                          ref={(el) => {
                            rowRefs.current[idx] = el;
                          }}
                          onMouseEnter={() => setSelectedIdx(idx)}
                          onClick={() => {
                            setHasNavigated(true);
                            setSelectedIdx(idx);
                          }}
                          className={cn(
                            'transition-colors cursor-pointer',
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
                            <span className="font-semibold text-foreground uppercase tracking-tight">
                              {row.clientName || 'N/A'}
                            </span>
                            {uiConfig.showOrderTypeAndStatus && row.orderTypes.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-0.5">
                                {row.orderTypes.map((ot) => (
                                  <span
                                    key={ot}
                                    className={cn(
                                      'text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border',
                                      ot === 'Sales'
                                        ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/25 bg-emerald-500/10'
                                        : 'text-blue-600 dark:text-blue-400 border-blue-500/25 bg-blue-500/10'
                                    )}
                                  >
                                    {ot}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-2 border-l border-border/20 align-middle">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Package className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                              <span className="text-foreground/90 truncate">{row.itemName}</span>
                            </div>
                          </td>

                          {uiConfig.showDesignColumn && (
                            <td className="px-4 py-2 border-l border-border/20 align-middle">
                              <span className="text-primary font-medium italic truncate block max-w-[180px]">
                                {row.printDesign}
                              </span>
                            </td>
                          )}

                          {uiConfig.showMachineColumn && (
                            <td className="px-3 py-2 border-l border-border/20 align-middle text-[11px] text-muted-foreground">
                              {row.machines.length > 0 ? row.machines.join(', ') : '—'}
                            </td>
                          )}

                          <td className="px-3 py-2 text-center font-semibold tabular-nums border-l border-border/20 align-middle">
                            {row.orderCount}
                          </td>

                          <td className="px-3 py-2 text-right font-semibold text-foreground tabular-nums border-l border-border/20 align-middle whitespace-nowrap">
                            {Math.round(row.totalQuantity).toLocaleString()} Pcs
                          </td>

                          {uiConfig.showFinancialValue && (
                            <td className="px-3 py-2 text-right font-semibold tabular-nums border-l border-border/20 align-middle whitespace-nowrap">
                              {formatNumber(row.totalValue)}
                            </td>
                          )}

                          <td className="px-3 py-2 text-center border-l border-border/20 align-middle">
                            <div className="space-y-0.5">
                              <p className="text-[11px] font-medium text-foreground tabular-nums">
                                {formatReportDate(row.lastOrderDate)}
                              </p>
                              {uiConfig.showOrderTypeAndStatus && row.statuses.length > 0 && (
                                <p className="text-[10px] text-muted-foreground truncate max-w-[130px] mx-auto">
                                  {row.statuses.join(' · ')}
                                </p>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pinned Bottom Summary Row */}
            <div
              ref={footerScrollRef}
              style={scrollbarGutter ? { paddingRight: scrollbarGutter } : undefined}
              className="flex-none overflow-hidden border-t-2 border-border bg-muted shadow-[0_-2px_6px_rgba(0,0,0,0.06)]"
            >
              <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[860px] text-xs">
                <colgroup>
                  <col className="w-10" />
                  <col />
                  <col />
                  {uiConfig.showDesignColumn && <col className="w-44" />}
                  {uiConfig.showMachineColumn && <col className="w-36" />}
                  <col className="w-24" />
                  <col className="w-32" />
                  {uiConfig.showFinancialValue && <col className="w-32" />}
                  <col className="w-36" />
                </colgroup>
                <tbody>
                  <tr className="font-bold text-foreground">
                    <td
                      colSpan={
                        3 +
                        (uiConfig.showDesignColumn ? 1 : 0) +
                        (uiConfig.showMachineColumn ? 1 : 0)
                      }
                      className="px-4 py-2.5 uppercase text-[11px] tracking-wider align-middle"
                    >
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <span>{t('common.grandTotal')}</span>
                        <span className="text-[10px] font-semibold text-muted-foreground normal-case">
                          {t('prodRepWb.rowsCount', { count: totals.rowCount })}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-center tabular-nums border-l border-border align-middle">
                      <span className="block text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
                        {t('prodRepWb.orders')}
                      </span>
                      <span>{totals.distinctOrdersCount}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums border-l border-border align-middle whitespace-nowrap">
                      <span className="block text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
                        {t('prodWb.totalQty')}
                      </span>
                      <span className="text-primary">
                        {Math.round(totals.totalQty).toLocaleString()} Pcs
                      </span>
                    </td>
                    {uiConfig.showFinancialValue && (
                      <td className="px-3 py-2 text-right tabular-nums border-l border-border align-middle whitespace-nowrap">
                        <span className="block text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
                          {t('prodWb.totalValue')}
                        </span>
                        <span>৳ {formatNumber(totals.totalValue)}</span>
                      </td>
                    )}
                    <td className="px-3 py-2 text-center border-l border-border align-middle text-[10px] text-muted-foreground">
                      {formatReportDate(startDate)} — {formatReportDate(endDate)}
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
