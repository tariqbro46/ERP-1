import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  Download,
  Edit2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  Loader2,
  Mail,
  Package,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useSettings } from '../../contexts/SettingsContext';
import { cn, formatNumber, formatQuantity } from '../../lib/utils';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

interface ItemWorkbenchProps {
  items: any[];
  filteredItems: any[];
  categories: string[];
  loading: boolean;
  recalculating: boolean;
  search: string;
  onSearchChange: (val: string) => void;
  categoryFilter: string;
  onCategoryFilterChange: (val: string) => void;
  lowStockOnly: boolean;
  onToggleLowStockOnly: (next: boolean) => void;
  lowStockCount: number;
  isItemLowStock: (item: any) => boolean;
  viewMode: 'master' | 'pricelist';
  onViewModeChange: (mode: 'master' | 'pricelist') => void;
  onRecalculateAll: () => void;
  onCreateItem: () => void;
  onEditItem: (id: string) => void;
  onExportExcel: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onEmailReport: () => void;
}

export const ItemWorkbench: React.FC<ItemWorkbenchProps> = ({
  filteredItems,
  categories,
  loading,
  recalculating,
  search,
  onSearchChange,
  categoryFilter,
  onCategoryFilterChange,
  lowStockOnly,
  onToggleLowStockOnly,
  lowStockCount,
  isItemLowStock,
  viewMode,
  onViewModeChange,
  onRecalculateAll,
  onCreateItem,
  onEditItem,
  onExportExcel,
  onPrint,
  onDownloadPDF,
  onEmailReport,
}) => {
  const { t } = useLanguage();
  const { baseCurrencySymbol } = useSettings();
  const curr = baseCurrencySymbol || '৳';
  const getOptionalPrice = (raw: any): number | null => {
    if (raw === undefined || raw === null || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  };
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
      return localStorage.getItem('wb_stripe_items') === 'true';
    } catch {
      return false;
    }
  });
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [revealAllStock, setRevealAllStock] = useState(false);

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

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_items', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const isStockRevealed = (id: string) => revealAllStock || revealedIds.has(id);

  const toggleItemStock = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (revealAllStock) {
      // Switching from revealAll: keep all others revealed except toggled one
      const next = new Set(filteredItems.map((it) => it.id));
      next.delete(id);
      setRevealAllStock(false);
      setRevealedIds(next);
      return;
    }
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleRevealAll = () => {
    if (revealAllStock) {
      setRevealAllStock(false);
      setRevealedIds(new Set());
    } else {
      setRevealAllStock(true);
    }
    setOpenMenu(null);
  };

  // Keep selectedIndex bounded
  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [search, categoryFilter, lowStockOnly, viewMode]);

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

  // Close dropdown on outside click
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

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[role="dialog"], [data-enterprise-modal="true"], [data-segmented-date="true"]')
      ) {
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
        if (search) {
          e.preventDefault();
          onSearchChange('');
          setSelectedIndex(0);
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
        const selected = filteredItems[selectedIndex];
        if (selected) {
          e.preventDefault();
          onEditItem(selected.id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openMenu, filteredItems, hasNavigated, onEditItem, onSearchChange, search, selectedIndex]);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col h-full bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Sticky Workbench Header */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Search & Filters */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[140px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={search || ''}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  setHasNavigated(false);
                  onSearchChange(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('item.searchPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {search ? (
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

            <div className="relative w-32 xl:w-36 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={categoryFilter}
                onChange={(e) => onCategoryFilterChange(e.target.value)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
                aria-label={t('item.category')}
              >
                {categories.map((cat) => (
                  <option key={String(cat)} value={String(cat)}>
                    {cat === 'All' ? t('wb.allCategories') : String(cat)}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => onToggleLowStockOnly(!lowStockOnly)}
              className={cn(
                'h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap transition-colors',
                lowStockOnly
                  ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                  : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted/60'
              )}
              title={t('wb.filterLowStock')}
            >
              <AlertTriangle
                className={cn('w-3.5 h-3.5', lowStockOnly ? 'text-white' : 'text-rose-500')}
              />
              <span className="hidden xl:inline">
                {lowStockOnly ? t('item.lowStockFilter') : t('stock.lowStock')}
              </span>
              {lowStockCount > 0 && (
                <span
                  className={cn(
                    'px-1.5 py-0.2 rounded text-[10px] font-bold tabular-nums',
                    lowStockOnly
                      ? 'bg-white text-rose-600'
                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  )}
                >
                  {lowStockCount}
                </span>
              )}
            </button>
          </div>

          {/* Grouped Controls: Export, Configure, Actions, Primary CTA */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            {/* Export Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                disabled={filteredItems.length === 0}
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

            {/* Configure Dropdown */}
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
                <div className="absolute right-0 mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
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
                          ? 'px-1.5 py-0.5 rounded font-bold bg-emerald-600 text-white'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {stripeView ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>

                  <div className="my-1 border-t border-border/70" />

                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {t('wb.viewMode')}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onViewModeChange('master');
                      setOpenMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('item.masterView')}</span>
                    {viewMode === 'master' && <Check className="w-3.5 h-3.5 text-primary" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onViewModeChange('pricelist');
                      setOpenMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('item.priceList')}</span>
                    {viewMode === 'pricelist' && <Check className="w-3.5 h-3.5 text-primary" />}
                  </button>
                </div>
              )}
            </div>

            {/* Actions Dropdown */}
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
                    onClick={handleToggleRevealAll}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    {revealAllStock ? (
                      <EyeOff className="w-3.5 h-3.5 text-muted-foreground" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 text-primary" />
                    )}
                    <span>{revealAllStock ? t('wb.hideAllStock') : t('wb.showAllStock')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRecalculateAll();
                    }}
                    disabled={recalculating}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    {recalculating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                    ) : (
                      <Activity className="w-3.5 h-3.5 text-muted-foreground" />
                    )}
                    <span>{t('item.recalculateStats')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Primary Create New Item */}
            <button
              type="button"
              onClick={onCreateItem}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('item.createNewItem')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Data Container (Header stays fixed above) */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-4 lg:p-5">
        {lowStockOnly && (
          <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
              <span>{t('wb.lowStockBanner').replace('{count}', String(filteredItems.length))}</span>
            </div>
            <button
              type="button"
              onClick={() => onToggleLowStockOnly(false)}
              className="flex items-center gap-1 text-[11px] font-semibold bg-rose-500/20 hover:bg-rose-500/30 text-rose-800 dark:text-rose-200 px-2.5 py-1 rounded-md transition-colors cursor-pointer shrink-0"
            >
              <span>{t('item.showAllItems')}</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
          {loading ? (
            <SkeletonLoader type="table" pageKey="inventory" isFullPage={false} />
          ) : filteredItems.length === 0 ? (
            <div className="text-center py-16 px-4">
              <Package className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-xs font-medium text-muted-foreground">{t('item.noItemsFound')}</p>
            </div>
          ) : (
            <>
              {/* Mobile Compact Cards */}
              <div className="block md:hidden divide-y divide-border/60">
                {filteredItems.map((item, idx) => {
                  const isLow = isItemLowStock(item);
                  const revealed = isStockRevealed(item.id);
                  const isSelected = hasNavigated && selectedIndex === idx;
                  const unitName = item.units?.name || '';

                  return (
                    <div
                      key={item.id}
                      ref={(el) => {
                        mobileRowRefs.current[idx] = el;
                      }}
                      onClick={() => {
                        setSelectedIndex(idx);
                        onEditItem(item.id);
                      }}
                      className={cn(
                        'p-3.5 space-y-2.5 transition-colors cursor-pointer',
                        isSelected
                          ? 'bg-primary/10'
                          : stripeView && idx % 2 !== 0
                          ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                          : 'hover:bg-muted/40'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-foreground truncate">
                            {item.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-muted-foreground">
                            <span>{item.category}</span>
                            {item.part_no && <span>· {item.part_no}</span>}
                            {unitName && <span className="uppercase">· {unitName}</span>}
                          </div>
                        </div>
                        <Edit2 className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-1">
                        {viewMode === 'master' ? (
                          <div className="text-[11px] text-muted-foreground tabular-nums">
                            {t('item.avgCost')}: {curr} {formatNumber(item.avg_cost)}
                          </div>
                        ) : (
                          <div className="text-[11px] text-muted-foreground tabular-nums">
                            {t('item.standardPrice')}: {curr} {formatNumber(item.standard_price)}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={(e) => toggleItemStock(item.id, e)}
                          className={cn(
                            'px-2 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors tabular-nums',
                            revealed
                              ? isLow
                                ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
                                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                              : 'bg-muted/60 border-border text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {revealed ? (
                            <>
                              <span>
                                {formatQuantity(item.current_stock || 0, unitName)} {unitName}
                              </span>
                              {isLow && (
                                <span className="text-[9px] font-bold uppercase text-rose-600 dark:text-rose-400">
                                  ({t('wb.lowBadge')})
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              <Eye className="w-3 h-3" />
                              <span>{t('wb.showStock')}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop High-Density Enterprise Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-separate border-spacing-0 min-w-[880px]">
                  <thead className="sticky top-0 z-20">
                    <tr className="bg-muted/90 backdrop-blur-sm">
                      <th className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-center border-b border-border align-middle w-12">
                        #
                      </th>
                      <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle">
                        {t('item.name')}
                      </th>
                      <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle w-36">
                        {t('item.category')}
                      </th>
                      {viewMode === 'master' ? (
                        <>
                          <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle w-28">
                            {t('item.partNo')}
                          </th>
                          <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-center border-b border-border align-middle w-20">
                            {t('item.unit')}
                          </th>
                          <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-28">
                            {t('item.openingQty')}
                          </th>
                          <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-36">
                            {t('item.currentStock')}
                          </th>
                          <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-28">
                            {t('item.avgCost')}
                          </th>
                        </>
                      ) : (
                        <>
                          <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-32">
                            {t('item.standardPrice')}
                          </th>
                          <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-32">
                            {t('item.wholesalePrice')}
                          </th>
                          <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-32">
                            {t('item.retailPrice')}
                          </th>
                          <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-36">
                            {t('item.currentStock')}
                          </th>
                        </>
                      )}
                      <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-20">
                        {t('common.actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 text-xs">
                    {filteredItems.map((item, idx) => {
                      const isLow = isItemLowStock(item);
                      const revealed = isStockRevealed(item.id);
                      const isSelected = hasNavigated && selectedIndex === idx;
                      const unitName = item.units?.name || '';

                      return (
                        <tr
                          key={item.id}
                          ref={(el) => {
                            desktopRowRefs.current[idx] = el;
                          }}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={() => {
                            setSelectedIndex(idx);
                            onEditItem(item.id);
                          }}
                          className={cn(
                            'group transition-colors cursor-pointer',
                            isSelected
                              ? 'bg-primary/10 hover:bg-primary/15'
                              : stripeView && idx % 2 !== 0
                              ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                              : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-3 py-2 text-center text-[11px] text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>

                          <td className="px-3.5 py-2 align-middle">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="min-w-0">
                                <div className="font-semibold text-foreground truncate">
                                  {item.name}
                                </div>
                                {item.barcode && (
                                  <div className="text-[10px] text-muted-foreground font-mono tabular-nums truncate">
                                    SKU: {item.barcode}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="px-3.5 py-2 align-middle">
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-muted border border-border/80 text-muted-foreground inline-block truncate max-w-[130px]">
                              {item.category}
                            </span>
                          </td>

                          {viewMode === 'master' ? (
                            <>
                              <td className="px-3.5 py-2 text-muted-foreground font-mono tabular-nums align-middle">
                                {item.part_no || '—'}
                              </td>
                              <td className="px-3.5 py-2 text-center text-muted-foreground uppercase align-middle">
                                {unitName || '—'}
                              </td>
                              <td className="px-3.5 py-2 text-right text-muted-foreground tabular-nums align-middle">
                                {formatQuantity(item.opening_qty || 0, unitName)}
                              </td>
                              <td className="px-3.5 py-2 text-right align-middle">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {revealed ? (
                                    <button
                                      type="button"
                                      onClick={(e) => toggleItemStock(item.id, e)}
                                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md hover:bg-muted transition-colors cursor-pointer"
                                      title={t('wb.hideStock')}
                                    >
                                      {isLow && (
                                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                                          {t('wb.lowBadge')}
                                        </span>
                                      )}
                                      <span
                                        className={cn(
                                          'font-bold tabular-nums',
                                          Number(item.current_stock || 0) > 0
                                            ? isLow
                                              ? 'text-amber-600 dark:text-amber-400'
                                              : 'text-emerald-600 dark:text-emerald-400'
                                            : 'text-rose-600 dark:text-rose-400'
                                        )}
                                      >
                                        {formatQuantity(item.current_stock || 0, unitName)}
                                      </span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => toggleItemStock(item.id, e)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-muted/40 hover:bg-muted text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                      title={t('wb.showStock')}
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>{t('wb.showStock')}</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="px-3.5 py-2 text-right text-muted-foreground tabular-nums align-middle">
                                {curr} {formatNumber(item.avg_cost)}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="px-3.5 py-2 text-right font-medium text-foreground tabular-nums align-middle">
                                {curr} {formatNumber(item.standard_price)}
                              </td>
                              <td className="px-3.5 py-2 text-right text-blue-600 dark:text-blue-400 tabular-nums align-middle">
                                {getOptionalPrice(item.wholesale_price ?? item.wholesalePrice) !== null
                                  ? `${curr} ${formatNumber(getOptionalPrice(item.wholesale_price ?? item.wholesalePrice))}`
                                  : '—'}
                              </td>
                              <td className="px-3.5 py-2 text-right text-emerald-600 dark:text-emerald-400 tabular-nums align-middle">
                                {getOptionalPrice(item.retail_price ?? item.retailPrice) !== null
                                  ? `${curr} ${formatNumber(getOptionalPrice(item.retail_price ?? item.retailPrice))}`
                                  : '—'}
                              </td>
                              <td className="px-3.5 py-2 text-right align-middle">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {revealed ? (
                                    <button
                                      type="button"
                                      onClick={(e) => toggleItemStock(item.id, e)}
                                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md hover:bg-muted transition-colors cursor-pointer"
                                      title={t('wb.hideStock')}
                                    >
                                      {isLow && (
                                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                                          {t('wb.lowBadge')}
                                        </span>
                                      )}
                                      <span
                                        className={cn(
                                          'font-bold tabular-nums',
                                          Number(item.current_stock || 0) > 0
                                            ? isLow
                                              ? 'text-amber-600 dark:text-amber-400'
                                              : 'text-emerald-600 dark:text-emerald-400'
                                            : 'text-rose-600 dark:text-rose-400'
                                        )}
                                      >
                                        {formatQuantity(item.current_stock || 0, unitName)} {unitName}
                                      </span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => toggleItemStock(item.id, e)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-muted/40 hover:bg-muted text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                      title={t('wb.showStock')}
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>{t('wb.showStock')}</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                            </>
                          )}

                          <td className="px-3.5 py-2 text-right align-middle">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditItem(item.id);
                              }}
                              className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors cursor-pointer inline-flex items-center justify-center"
                              title={t('item.edit')}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
