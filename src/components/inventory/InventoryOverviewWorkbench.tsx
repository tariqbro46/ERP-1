import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Filter,
  Layers,
  Mail,
  Package,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  TrendingUp,
  X,
  XCircle,
} from 'lucide-react';
import { cn, formatCurrency, formatQuantity } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

export type InventoryStatusFilter = 'all' | 'lowStock' | 'outOfStock';
export type InventorySortOrder = 'default' | 'az' | 'stock_asc' | 'value_desc';

interface InventoryOverviewWorkbenchProps {
  items: any[];
  filteredItems: any[];
  lowStockItems: any[];
  outOfStockItems: any[];
  categories: string[];
  totalStockValue: number;
  loading: boolean;
  searchTerm: string;
  onSearchChange: (q: string) => void;
  statusFilter: InventoryStatusFilter;
  onStatusFilterChange: (f: InventoryStatusFilter) => void;
  categoryFilter: string;
  onCategoryFilterChange: (cat: string) => void;
  sortOrder: InventorySortOrder;
  onSortOrderChange: (s: InventorySortOrder) => void;
  onAddItem: () => void;
  onEditItem: (item: any) => void;
  onOrderItem: (item: any) => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onPrintReorderList: () => void;
  onDownloadPDF: () => void;
  onExportExcel: () => void;
  onEmailReport: () => void;
}

const getItemThreshold = (item: any): number => {
  return Number(item.low_stock_threshold ?? item.reorder_level ?? 0);
};

const isItemLowStock = (item: any): boolean => {
  const threshold = getItemThreshold(item);
  const stock = Number(item.current_stock || 0);
  return threshold > 0 ? stock <= threshold : stock <= 0;
};

export const InventoryOverviewWorkbench: React.FC<InventoryOverviewWorkbenchProps> = ({
  items,
  filteredItems,
  lowStockItems,
  outOfStockItems,
  categories,
  totalStockValue,
  loading,
  searchTerm,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  sortOrder,
  onSortOrderChange,
  onAddItem,
  onEditItem,
  onOrderItem,
  onRefresh,
  onResetFilters,
  onPrint,
  onPrintReorderList,
  onDownloadPDF,
  onExportExcel,
  onEmailReport,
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
      return localStorage.getItem('wb_stripe_inventory_overview') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_inventory_overview', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const filteredStockValue = useMemo(
    () =>
      filteredItems.reduce(
        (sum, item) => sum + (Number(item.current_stock) || 0) * (Number(item.avg_cost) || 0),
        0
      ),
    [filteredItems]
  );

  const filteredLowStockCount = useMemo(
    () => filteredItems.filter(isItemLowStock).length,
    [filteredItems]
  );

  const exportDisabled = loading || filteredItems.length === 0;
  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    sortOrder !== 'default';

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && filteredItems.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [filteredItems.length, hasNavigated]
  );

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [searchTerm, statusFilter, categoryFilter, sortOrder]);

  useEffect(() => {
    if (selectedIndex >= filteredItems.length && filteredItems.length > 0) {
      setSelectedIndex(0);
    }
  }, [filteredItems.length, selectedIndex]);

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
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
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
        if (searchTerm) {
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

      if (filteredItems.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < filteredItems.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredItems.length - 1));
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
        const item = filteredItems[selectedIndex];
        if (item) {
          onEditItem(item);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredItems, hasNavigated, onEditItem, onSearchChange, openMenu, searchTerm, selectedIndex]);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="h-[calc(100dvh-3.5rem)] bg-background text-foreground flex flex-col overflow-hidden"
    >
      {/* Fixed Workbench Toolbar */}
      <div
        ref={toolbarRef}
        className="shrink-0 z-30 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          {/* Search, Status Filter, Category & Sort */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setHasNavigated(false);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('invOverviewWb.searchPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-8 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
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

            <div className="relative w-36 xl:w-40 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={statusFilter}
                onChange={(e) => onStatusFilterChange(e.target.value as InventoryStatusFilter)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('invOverviewWb.colStatus')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="all">{t('invOverviewWb.filterAll')}</option>
                <option value="lowStock">{t('invOverviewWb.filterLowStock')}</option>
                <option value="outOfStock">{t('invOverviewWb.filterOutOfStock')}</option>
              </select>
            </div>

            <div className="relative w-36 xl:w-40 shrink-0">
              <Layers className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={categoryFilter}
                onChange={(e) => onCategoryFilterChange(e.target.value)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('invOverviewWb.colCategory')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="all">{t('invOverviewWb.allCategories')}</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative w-36 xl:w-40 shrink-0">
              <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={sortOrder}
                onChange={(e) => onSortOrderChange(e.target.value as InventorySortOrder)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('wb.sortOrder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="default">{t('invOverviewWb.sortDefault')}</option>
                <option value="az">{t('invOverviewWb.sortNameAz')}</option>
                <option value="stock_asc">{t('invOverviewWb.sortStockAsc')}</option>
                <option value="value_desc">{t('invOverviewWb.sortValueDesc')}</option>
              </select>
            </div>
          </div>

          {/* Action Menus & Primary CTA */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            {lowStockItems.length > 0 && (
              <button
                type="button"
                onClick={onPrintReorderList}
                className="h-8 px-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-colors text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('invOverviewWb.printReorderList')}</span>
              </button>
            )}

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

            {/* Add Item */}
            <button
              type="button"
              onClick={onAddItem}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('invOverviewWb.addItem')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Fixed KPI Strip */}
      <div className="shrink-0 px-4 lg:px-5 py-2.5 border-b border-border bg-muted/20 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="bg-card border border-border rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
              {t('invOverviewWb.totalStockValue')}
            </p>
            <p className="text-base sm:text-lg font-bold text-foreground tabular-nums truncate">
              {formatCurrency(totalStockValue)}
            </p>
            <p className="text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-0.5">
              <TrendingUp className="w-3 h-3 shrink-0" />
              <span>{t('invOverviewWb.acrossItems', { count: items.length })}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onStatusFilterChange(statusFilter === 'lowStock' ? 'all' : 'lowStock')}
          className={cn(
            'text-left border rounded-lg px-3.5 py-2.5 transition-all cursor-pointer',
            statusFilter === 'lowStock'
              ? 'bg-rose-500/12 border-rose-500 ring-1 ring-rose-500/30'
              : 'bg-card border-border hover:border-rose-500/50 hover:bg-rose-500/5'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
              {t('invOverviewWb.lowStockAlerts')}
            </p>
            {lowStockItems.length > 0 && (
              <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" />
            )}
          </div>
          <p
            className={cn(
              'text-base sm:text-lg font-bold tabular-nums',
              lowStockItems.length > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'
            )}
          >
            {lowStockItems.length}
          </p>
          <p className="text-[10px] text-rose-600 dark:text-rose-400 flex items-center gap-1 mt-0.5 truncate">
            <AlertTriangle className="w-3 h-3 shrink-0" />
            <span className="truncate">
              {statusFilter === 'lowStock'
                ? t('invOverviewWb.clickToShowAll')
                : t('invOverviewWb.clickToFilterLow')}
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onStatusFilterChange(statusFilter === 'outOfStock' ? 'all' : 'outOfStock')}
          className={cn(
            'text-left border rounded-lg px-3.5 py-2.5 transition-all cursor-pointer',
            statusFilter === 'outOfStock'
              ? 'bg-amber-500/12 border-amber-500 ring-1 ring-amber-500/30'
              : 'bg-card border-border hover:border-amber-500/50'
          )}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
            {t('invOverviewWb.outOfStockCount')}
          </p>
          <p
            className={cn(
              'text-base sm:text-lg font-bold tabular-nums',
              outOfStockItems.length > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'
            )}
          >
            {outOfStockItems.length}
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
            {t('invOverviewWb.zeroOrNegativeHint')}
          </p>
        </button>

        <div className="bg-card border border-border rounded-lg px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
            {t('invOverviewWb.totalCategories')}
          </p>
          <p className="text-base sm:text-lg font-bold text-foreground tabular-nums">
            {categories.length}
          </p>
          <p className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5 truncate">
            <Package className="w-3 h-3 shrink-0" />
            <span>{t('invOverviewWb.organizedGroups')}</span>
          </p>
        </div>
      </div>

      {/* Scrollable Data Section */}
      <div className="flex-1 min-h-0 overflow-hidden p-4 lg:p-5 flex flex-col gap-3" id="inventory-reorder-report">
        {statusFilter === 'lowStock' && (
          <div className="shrink-0 flex items-center justify-between gap-3 px-3.5 py-2 bg-rose-500/10 border border-rose-500/30 rounded-lg text-rose-700 dark:text-rose-300">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span className="text-xs font-semibold truncate">
                {t('invOverviewWb.lowStockBanner', { count: filteredItems.length })}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onStatusFilterChange('all')}
              className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline shrink-0 cursor-pointer"
            >
              {t('invOverviewWb.resetToAll')}
            </button>
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="bg-card border border-border rounded-xl p-4">
            <SkeletonLoader type="table" pageKey="inventory" isFullPage={false} />
          </div>
        ) : filteredItems.length > 0 ? (
          <>
            {/* Desktop High-Density Table */}
            <div className="hidden md:flex flex-col flex-1 min-h-0 bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="flex-1 min-h-0 overflow-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-muted/95 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-12 align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[200px] align-middle">
                        {t('invOverviewWb.colItemName')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[120px] align-middle">
                        {t('invOverviewWb.colCategory')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-36 align-middle">
                        {t('invOverviewWb.colStatus')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-32 align-middle">
                        {t('invOverviewWb.colCurrentStock')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-28 align-middle">
                        {t('invOverviewWb.colMinThreshold')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-28 align-middle">
                        {t('invOverviewWb.colDeficit')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-28 align-middle">
                        {t('invOverviewWb.colAvgCost')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-32 align-middle">
                        {t('invOverviewWb.colTotalValue')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-28 align-middle">
                        {t('alterWb.col.action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredItems.map((item, idx) => {
                      const threshold = getItemThreshold(item);
                      const isLow = isItemLowStock(item);
                      const isOutOfStock = Number(item.current_stock || 0) <= 0;
                      const deficit = Math.max(0, threshold - Number(item.current_stock || 0));
                      const unitLabel = item.unit_name || item.unit || 'Pcs';
                      const rowValue = (Number(item.current_stock) || 0) * (Number(item.avg_cost) || 0);
                      const isSelected = hasNavigated && selectedIndex === idx;

                      return (
                        <tr
                          key={item.id}
                          ref={(el) => {
                            desktopRowRefs.current[idx] = el;
                          }}
                          onClick={() => {
                            setSelectedIndex(idx);
                            onEditItem(item);
                          }}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={cn(
                            'cursor-pointer transition-colors',
                            isSelected
                              ? 'bg-primary/10 hover:bg-primary/15'
                              : isOutOfStock
                                ? 'bg-rose-500/[0.04] hover:bg-rose-500/[0.08]'
                                : isLow
                                  ? 'bg-amber-500/[0.04] hover:bg-amber-500/[0.08]'
                                  : stripeView && idx % 2 !== 0
                                    ? 'bg-foreground/[0.05] hover:bg-foreground/[0.09]'
                                    : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-3 py-2.5 text-center text-xs font-medium text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <div className="flex items-center gap-2 min-w-0">
                              <Package className="w-3.5 h-3.5 text-primary shrink-0" />
                              <div className="min-w-0">
                                <span className="text-xs sm:text-sm font-semibold text-foreground uppercase truncate block">
                                  {item.name}
                                </span>
                                {item.part_no && (
                                  <span className="text-[10px] text-muted-foreground block truncate">
                                    {t('invOverviewWb.partPrefix')}: {item.part_no}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-muted-foreground uppercase align-middle">
                            <span className="line-clamp-1">{item.category || '—'}</span>
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            {isOutOfStock ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-rose-600 text-white">
                                <XCircle className="w-3 h-3 shrink-0" />
                                {t('invOverviewWb.statusOutOfStock')}
                              </span>
                            ) : isLow ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500 text-slate-950">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                {t('invOverviewWb.statusLowStock')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                {t('invOverviewWb.statusInStock')}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right align-middle tabular-nums">
                            <span
                              className={cn(
                                'text-xs font-bold block',
                                isOutOfStock
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : isLow
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-foreground'
                              )}
                            >
                              {formatQuantity(item.current_stock || 0, unitLabel)}
                            </span>
                            <span className="text-[10px] text-muted-foreground uppercase">
                              {unitLabel}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right text-xs font-mono text-muted-foreground tabular-nums align-middle">
                            {threshold > 0 ? formatQuantity(threshold, unitLabel) : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right text-xs font-mono tabular-nums align-middle">
                            {deficit > 0 ? (
                              <span className="font-bold text-rose-600 dark:text-rose-400">
                                +{formatQuantity(deficit, unitLabel)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right text-xs font-mono text-foreground tabular-nums align-middle">
                            {formatCurrency(item.avg_cost || 0)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-xs font-mono font-bold text-foreground tabular-nums align-middle">
                            {formatCurrency(rowValue)}
                          </td>
                          <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              {isLow && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOrderItem(item);
                                  }}
                                  title={t('invOverviewWb.orderItemTooltip')}
                                  className="px-2 py-1 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 text-[10px] font-bold uppercase inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <ShoppingCart className="w-3 h-3" />
                                  <span>{t('invOverviewWb.orderBtn')}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEditItem(item);
                                }}
                                title={t('common.edit')}
                                aria-label={`${t('common.edit')} ${item.name}`}
                                className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                              >
                                <ChevronRight className="w-4 h-4" />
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
                        {t('invOverviewWb.summaryTotal')}
                      </td>
                      <td className="px-3 py-2.5 text-xs font-medium text-muted-foreground align-middle">
                        {t('invOverviewWb.filteredCount', { count: filteredItems.length })}
                      </td>
                      <td className="px-3 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 tabular-nums align-middle">
                        {t('invOverviewWb.lowCountBadge', { count: filteredLowStockCount })}
                      </td>
                      <td className="px-3 py-2.5 align-middle" colSpan={4} />
                      <td className="px-3 py-2.5 text-right text-xs font-mono font-bold text-foreground tabular-nums align-middle">
                        {formatCurrency(filteredStockValue)}
                      </td>
                      <td className="px-3 py-2.5 align-middle" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Mobile List + Pinned Summary */}
            <div className="md:hidden flex-1 min-h-0 flex flex-col bg-card border border-border rounded-xl overflow-hidden">
              <div className="flex-1 min-h-0 overflow-auto divide-y divide-border">
                {filteredItems.map((item, idx) => {
                  const isLow = isItemLowStock(item);
                  const isOutOfStock = Number(item.current_stock || 0) <= 0;
                  const unitLabel = item.unit_name || item.unit || 'Pcs';
                  const isSelected = hasNavigated && selectedIndex === idx;

                  return (
                    <div
                      key={item.id}
                      ref={(el) => {
                        mobileRowRefs.current[idx] = el;
                      }}
                      className={cn(
                        'flex items-center justify-between gap-2 px-3.5 py-3 transition-colors',
                        isSelected
                          ? 'bg-primary/10'
                          : stripeView && idx % 2 !== 0
                            ? 'bg-foreground/[0.05]'
                            : 'hover:bg-muted/40'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => onEditItem(item)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <Package className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="text-sm font-semibold text-foreground uppercase truncate">
                            {item.name}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate mt-0.5 tabular-nums">
                          {item.category || '—'} ·{' '}
                          <span
                            className={cn(
                              'font-semibold',
                              isOutOfStock
                                ? 'text-rose-600 dark:text-rose-400'
                                : isLow
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-foreground'
                            )}
                          >
                            {formatQuantity(item.current_stock || 0, unitLabel)} {unitLabel}
                          </span>
                        </div>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs font-mono font-bold text-foreground tabular-nums">
                          {formatCurrency((Number(item.current_stock) || 0) * (Number(item.avg_cost) || 0))}
                        </span>
                        {isLow && (
                          <button
                            type="button"
                            onClick={() => onOrderItem(item)}
                            title={t('invOverviewWb.orderItemTooltip')}
                            className="p-1.5 rounded-md bg-primary text-primary-foreground cursor-pointer"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="shrink-0 bg-muted/95 border-t border-border px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-foreground">
                <span>{t('invOverviewWb.filteredCount', { count: filteredItems.length })}</span>
                <span className="font-mono font-bold tabular-nums">
                  {formatCurrency(filteredStockValue)}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
            <p className="text-sm font-semibold text-foreground">
              {items.length === 0 ? t('invOverviewWb.emptyState') : t('invOverviewWb.emptyFiltered')}
            </p>
            <div className="flex items-center justify-center gap-2">
              {hasActiveFilters && (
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
                onClick={onAddItem}
                className="px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('invOverviewWb.addItem')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
