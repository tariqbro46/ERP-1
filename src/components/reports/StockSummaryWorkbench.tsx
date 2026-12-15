import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  Mail,
  MapPin,
  Package,
  Printer,
  RotateCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useSettings } from '../../contexts/SettingsContext';
import { cn, formatNumber, formatQuantity } from '../../lib/utils';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { containVoucherTab } from '../voucher/types';
import { StockSummaryUiConfig } from './StockSummaryConfigModal';

interface StockSummaryWorkbenchProps {
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  search: string;
  onSearchChange: (val: string) => void;
  selectedGodown: string;
  onGodownChange: (val: string) => void;
  selectedCategory: string;
  activeCategoryName?: string;
  onClearCategory: () => void;
  selectedGroup?: string;
  activeGroupName?: string;
  onClearGroup?: () => void;
  godowns: any[];
  showLowStockOnly: boolean;
  onToggleLowStockOnly: () => void;
  loading: boolean;
  recalculating: boolean;
  filteredGroups: string[];
  groupedItems: Record<string, any[]>;
  expandedGroups: Set<string>;
  onToggleGroup: (group: string) => void;
  onExpandAllGroups: () => void;
  onCollapseAllGroups: () => void;
  finalFilteredItems: any[];
  grandOpening: number;
  grandInward: number;
  grandOutward: number;
  grandClosing: number;
  grandAggregateUnit: string;
  totalStockValue: number;
  getItemUnit: (item: any) => string;
  aggregateUnitForItems: (list: any[]) => string;
  uiConfig: StockSummaryUiConfig;
  isModalOpen: boolean;
  onToggleStripeView: () => void;
  onOpenConfig: () => void;
  onNewItem: () => void;
  onRecalculate: () => void;
  onRefresh: () => void;
  onFullPageView: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
  onNavigateItem: (itemId: string) => void;
}

type FlatStockRow =
  | { kind: 'group'; id: string; groupName: string }
  | { kind: 'item'; id: string; item: any; groupName: string };

const TOOLBAR_FOCUS_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const StockSummaryWorkbench: React.FC<StockSummaryWorkbenchProps> = ({
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  search,
  onSearchChange,
  selectedGodown,
  onGodownChange,
  selectedCategory,
  activeCategoryName,
  onClearCategory,
  selectedGroup,
  activeGroupName,
  onClearGroup,
  godowns,
  showLowStockOnly,
  onToggleLowStockOnly: _onToggleLowStockOnly,
  loading,
  recalculating,
  filteredGroups,
  groupedItems,
  expandedGroups,
  onToggleGroup,
  onExpandAllGroups,
  onCollapseAllGroups,
  finalFilteredItems,
  grandOpening,
  grandInward,
  grandOutward,
  grandClosing,
  grandAggregateUnit,
  totalStockValue,
  getItemUnit,
  aggregateUnitForItems,
  uiConfig,
  isModalOpen,
  onToggleStripeView: _onToggleStripeView,
  onOpenConfig,
  onNewItem,
  onRecalculate,
  onRefresh,
  onFullPageView,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onEmailReport,
  onNavigateItem,
}) => {
  const { t } = useLanguage();
  const { baseCurrencySymbol } = useSettings();
  const currencySymbol = baseCurrencySymbol || '৳';
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const footerScrollRef = useRef<HTMLDivElement>(null);

  const [openMenu, setOpenMenu] = useState<'export' | 'actions' | null>(null);
  const [selectedFlatIdx, setSelectedFlatIdx] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [scrollbarGutter, setScrollbarGutter] = useState(0);

  const visibleData = useMemo(() => {
    const groupsOut: string[] = [];
    const byGroup: Record<string, any[]> = {};
    const visibleItems: any[] = [];

    filteredGroups.forEach((gName) => {
      const rawItems = groupedItems[gName] || [];
      const items = uiConfig.hideZeroStock
        ? rawItems.filter(
            (i) =>
              Number(i.displayStock || 0) !== 0 ||
              Number(i.opening || 0) !== 0 ||
              Number(i.inward || 0) !== 0 ||
              Number(i.outward || 0) !== 0
          )
        : rawItems;

      if (items.length === 0) return;
      groupsOut.push(gName);
      byGroup[gName] = items;
      visibleItems.push(...items);
    });

    const flatRows: FlatStockRow[] = [];
    groupsOut.forEach((gName) => {
      flatRows.push({ kind: 'group', id: `G:${gName}`, groupName: gName });
      const isExpanded = expandedGroups.has(gName) || search.trim().length > 0;
      if (isExpanded) {
        (byGroup[gName] || []).forEach((item, itemIdx) => {
          flatRows.push({ kind: 'item', id: `I:${gName}__${item.id || itemIdx}`, item, groupName: gName });
        });
      }
    });

    return { groupsOut, byGroup, visibleItems, flatRows };
  }, [filteredGroups, groupedItems, expandedGroups, search, uiConfig.hideZeroStock]);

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
  }, [visibleData.flatRows.length, loading, uiConfig]);

  const effectiveTotals = useMemo(() => {
    if (!uiConfig.hideZeroStock) {
      return {
        opening: grandOpening,
        inward: grandInward,
        outward: grandOutward,
        closing: grandClosing,
        unit: grandAggregateUnit,
        value: totalStockValue,
        count: finalFilteredItems.length,
      };
    }
    const list = visibleData.visibleItems;
    return {
      opening: list.reduce((s, i) => s + (i.opening || 0), 0),
      inward: list.reduce((s, i) => s + (i.inward || 0), 0),
      outward: list.reduce((s, i) => s + (i.outward || 0), 0),
      closing: list.reduce((s, i) => s + (i.displayStock || 0), 0),
      unit: aggregateUnitForItems(list),
      value: list.reduce(
        (s, i) => s + (i.displayStock || 0) * (i.avg_cost || i.opening_rate || 0),
        0
      ),
      count: list.length,
    };
  }, [
    uiConfig.hideZeroStock,
    visibleData.visibleItems,
    grandOpening,
    grandInward,
    grandOutward,
    grandClosing,
    grandAggregateUnit,
    totalStockValue,
    finalFilteredItems.length,
    aggregateUnitForItems,
  ]);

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
    if (nextEl instanceof HTMLInputElement && nextEl.type === 'text') {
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
      if (allowRowOpenWhenNavigated && hasNavigated && visibleData.flatRows.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(e.currentTarget as HTMLElement);
    },
    [advanceToolbarFocus, hasNavigated, isModalOpen, visibleData.flatRows.length]
  );

  useEffect(() => {
    setSelectedFlatIdx(0);
    setHasNavigated(false);
  }, [search, selectedGodown, selectedCategory, selectedGroup, showLowStockOnly, startDate, endDate]);

  useEffect(() => {
    if (!hasNavigated) return;
    rowRefs.current[selectedFlatIdx]?.scrollIntoView({ block: 'nearest' });
  }, [selectedFlatIdx, hasNavigated]);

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
        if (search) {
          e.preventDefault();
          onSearchChange('');
          setSelectedFlatIdx(0);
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

      if (!selectedGodown) return;
      const rows = visibleData.flatRows;
      if (rows.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedFlatIdx((prev) => (prev + 1 < rows.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedFlatIdx((prev) => (prev > 0 ? prev - 1 : rows.length - 1));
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
        const selected = rows[selectedFlatIdx];
        if (!selected) return;
        e.preventDefault();
        if (selected.kind === 'group') {
          onToggleGroup(selected.groupName);
        } else {
          onNavigateItem(selected.item.id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    hasNavigated,
    isModalOpen,
    onNavigateItem,
    onOpenConfig,
    onSearchChange,
    onToggleGroup,
    openMenu,
    search,
    selectedFlatIdx,
    selectedGodown,
    visibleData.flatRows,
  ]);

  const highlightText = (text: string, query: string) => {
    if (!query) return text;
    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escapedQuery})`, 'gi'));
    return (
      <>
        {parts.map((part, i) =>
          part.toLowerCase() === query.toLowerCase() ? (
            <mark
              key={i}
              className="bg-amber-200 text-amber-900 border-b border-amber-500 rounded-sm px-0.5"
            >
              {part}
            </mark>
          ) : (
            part
          )
        )}
      </>
    );
  };

  const colCount = 2 + (uiConfig.showMovements ? 3 : 0) + (uiConfig.showValuation ? 2 : 0);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col flex-1 min-h-0 h-full bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Fixed Workbench Header */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          {/* Date Range + Search + Godown/Category Filters */}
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
                placeholder={t('repWb.searchStockSummary')}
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

            <div className="relative w-40 xl:w-44 shrink-0">
              <MapPin
                className={cn(
                  'w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors',
                  selectedGodown ? 'text-muted-foreground' : 'text-primary'
                )}
              />
              <select
                value={selectedGodown}
                onChange={(e) => onGodownChange(e.target.value)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('stockSum.selectGodown')}
                className={cn(
                  'w-full h-8 rounded-lg pl-8 pr-7 text-xs text-foreground outline-none appearance-none cursor-pointer truncate transition-all',
                  selectedGodown
                    ? 'bg-background border border-border focus:border-primary'
                    : 'ring-2 ring-primary/50 border border-primary bg-primary/5 font-semibold'
                )}
              >
                <option value="">{t('stockSum.selectGodown')}</option>
                <option value="ALL">{t('stock.allGodowns')}</option>
                {godowns.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                className={cn(
                  'w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none',
                  selectedGodown ? 'text-muted-foreground' : 'text-primary'
                )}
              />
            </div>

            {selectedCategory && (
              <div className="h-8 flex items-center gap-1.5 bg-primary/10 border border-primary/25 text-primary px-2.5 rounded-lg text-[11px] font-semibold shrink-0 max-w-[140px]">
                <span className="truncate">{activeCategoryName || selectedCategory}</span>
                <button
                  type="button"
                  onClick={onClearCategory}
                  className="hover:text-foreground cursor-pointer shrink-0"
                  title={t('wb.clearFilter')}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {selectedGroup && (
              <div className="h-8 flex items-center gap-1.5 bg-primary/10 border border-primary/25 text-primary px-2.5 rounded-lg text-[11px] font-semibold shrink-0 max-w-[140px]">
                <span className="truncate">{activeGroupName || selectedGroup}</span>
                {onClearGroup && (
                  <button
                    type="button"
                    onClick={onClearGroup}
                    className="hover:text-foreground cursor-pointer shrink-0"
                    title={t('wb.clearFilter')}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Grouped Controls: Export, Direct Configure, Clean Actions, Exposed New Item */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            {/* Export Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                disabled={loading || !selectedGodown}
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

            {/* Direct Configure Button (Opens StockSummaryConfigModal directly) */}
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

            {/* Clean Actions Dropdown (No leading 3-dot icon) */}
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
                      onRecalculate();
                    }}
                    disabled={recalculating || loading}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    {recalculating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                    ) : (
                      <Activity className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    )}
                    <span>{t('common.recalculate')}</span>
                  </button>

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
                      onFullPageView();
                    }}
                    disabled={loading || !selectedGodown}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.fullPageView')}</span>
                  </button>

                  <div className="my-1 border-t border-border/70" />

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onExpandAllGroups();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <ChevronsUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.expandAll')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onCollapseAllGroups();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <ChevronsDownUp className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.collapseAll')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Separate Visible New Item Primary CTA */}
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onNewItem();
              }}
              disabled={loading}
              title={t('stock.quickCreateItem')}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 shadow-xs disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <Package className="w-3.5 h-3.5" />
              <span>{t('item.new')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bounded Table Area — Only Data Rows Scroll Between Sealed Header & Sealed Grand Total */}
      <div
        id="stock-summary-report"
        className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col overflow-hidden"
      >
        {loading ? (
          <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
            <SkeletonLoader type="table" pageKey="inventory" isFullPage={false} />
          </div>
        ) : !selectedGodown ? (
          <div className="flex-1 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col items-center justify-center p-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/25 flex items-center justify-center text-primary mb-3">
              <MapPin className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-foreground">{t('stockSum.pleaseSelectGodown')}</p>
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
              <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[680px]">
                <colgroup>
                  <col />
                  {uiConfig.showMovements && (
                    <>
                      <col className="w-24" />
                      <col className="w-24" />
                      <col className="w-24" />
                    </>
                  )}
                  <col className="w-28" />
                  {uiConfig.showValuation && (
                    <>
                      <col className="w-28" />
                      <col className="w-32" />
                    </>
                  )}
                </colgroup>
                <thead className="sticky top-0 z-20">
                  <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5 bg-muted border-b border-border align-middle">
                      {t('common.particulars')}
                    </th>
                    {uiConfig.showMovements && (
                      <>
                        <th className="px-4 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('repWb.opening')}
                        </th>
                        <th className="px-4 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('repWb.inward')}
                        </th>
                        <th className="px-4 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('repWb.outward')}
                        </th>
                      </>
                    )}
                    <th className="px-4 py-2.5 text-right bg-muted border-b border-l border-border text-foreground align-middle">
                      {t('common.quantity')}
                    </th>
                    {uiConfig.showValuation && (
                      <>
                        <th className="px-4 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('repWb.rateAvg')}
                        </th>
                        <th className="px-4 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('common.value')} ({currencySymbol})
                        </th>
                      </>
                    )}
                  </tr>
                </thead>

                <tbody className="divide-y divide-border/50 text-xs bg-card">
                  {visibleData.flatRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={colCount}
                        className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                      >
                        {t('repWb.noMatchingStock')}
                      </td>
                    </tr>
                  ) : (
                    visibleData.flatRows.map((row, idx) => {
                      const isSelected = hasNavigated && selectedFlatIdx === idx;
                      const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;

                      if (row.kind === 'group') {
                        const groupItems = visibleData.byGroup[row.groupName] || [];
                        const gOpening = groupItems.reduce((s, i) => s + (i.opening || 0), 0);
                        const gInward = groupItems.reduce((s, i) => s + (i.inward || 0), 0);
                        const gOutward = groupItems.reduce((s, i) => s + (i.outward || 0), 0);
                        const gQty = groupItems.reduce((s, i) => s + (i.displayStock || 0), 0);
                        const gVal = groupItems.reduce(
                          (s, i) => s + (i.displayStock || 0) * (i.avg_cost || i.opening_rate || 0),
                          0
                        );
                        const gUnit = aggregateUnitForItems(groupItems);
                        const isExpanded =
                          expandedGroups.has(row.groupName) || search.trim().length > 0;

                        return (
                          <tr
                            key={row.id}
                            ref={(el) => {
                              rowRefs.current[idx] = el;
                            }}
                            onMouseEnter={() => setSelectedFlatIdx(idx)}
                            onClick={() => onToggleGroup(row.groupName)}
                            className={cn(
                              'transition-colors cursor-pointer',
                              isSelected
                                ? 'bg-primary/10 hover:bg-primary/15'
                                : isStripedOdd
                                ? 'bg-foreground/[0.06] dark:bg-foreground/[0.08] hover:bg-foreground/[0.11]'
                                : 'bg-muted/25 hover:bg-muted/50'
                            )}
                          >
                            <td className="px-4 py-2.5 align-middle">
                              <div className="flex items-center gap-2">
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                )}
                                <span className="font-bold uppercase tracking-tight text-foreground">
                                  {highlightText(row.groupName, search)}
                                </span>
                              </div>
                            </td>
                            {uiConfig.showMovements && (
                              <>
                                <td className="px-4 py-2.5 text-right font-bold tabular-nums border-l border-border/30 align-middle">
                                  {formatQuantity(gOpening, gUnit || undefined)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-bold tabular-nums border-l border-border/30 align-middle">
                                  {formatQuantity(gInward, gUnit || undefined)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-bold tabular-nums border-l border-border/30 align-middle">
                                  {formatQuantity(gOutward, gUnit || undefined)}
                                </td>
                              </>
                            )}
                            <td className="px-4 py-2.5 text-right font-bold text-foreground tabular-nums border-l border-border/30 align-middle">
                              {formatQuantity(gQty, gUnit || undefined)}
                            </td>
                            {uiConfig.showValuation && (
                              <>
                                <td className="px-4 py-2.5 text-right text-muted-foreground border-l border-border/30 align-middle">
                                  —
                                </td>
                                <td className="px-4 py-2.5 text-right font-bold text-foreground tabular-nums border-l border-border/30 align-middle">
                                  {formatNumber(gVal)}
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      }

                      const item = row.item;
                      const itemUnit = getItemUnit(item);
                      const rate = Number(item.avg_cost || item.opening_rate || 0);
                      const val = Number(item.displayStock || 0) * rate;

                      return (
                        <tr
                          key={row.id}
                          ref={(el) => {
                            rowRefs.current[idx] = el;
                          }}
                          onMouseEnter={() => setSelectedFlatIdx(idx)}
                          onClick={() => onNavigateItem(item.id)}
                          className={cn(
                            'transition-colors cursor-pointer',
                            isSelected
                              ? 'bg-primary/10 hover:bg-primary/15'
                              : item.isLowStock
                              ? 'bg-rose-500/5 hover:bg-rose-500/10'
                              : isStripedOdd
                              ? 'bg-foreground/[0.06] dark:bg-foreground/[0.08] hover:bg-foreground/[0.11]'
                              : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="pl-10 pr-4 py-2 align-middle">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-border shrink-0" />
                              <span className="text-foreground/90 truncate">
                                {highlightText(item.name, search)}
                              </span>
                              {item.isLowStock && (
                                <span className="px-1.5 py-0.5 bg-rose-500 text-white text-[9px] font-bold uppercase rounded flex items-center gap-1 shrink-0">
                                  <AlertTriangle className="w-2.5 h-2.5" /> {t('wb.lowBadge')}
                                </span>
                              )}
                            </div>
                          </td>
                          {uiConfig.showMovements && (
                            <>
                              <td className="px-4 py-2 text-right text-muted-foreground tabular-nums border-l border-border/20 align-middle">
                                {formatQuantity(item.opening, itemUnit)}
                              </td>
                              <td className="px-4 py-2 text-right text-muted-foreground tabular-nums border-l border-border/20 align-middle">
                                {formatQuantity(item.inward, itemUnit)}
                              </td>
                              <td className="px-4 py-2 text-right text-muted-foreground tabular-nums border-l border-border/20 align-middle">
                                {formatQuantity(item.outward, itemUnit)}
                              </td>
                            </>
                          )}
                          <td className="px-4 py-2 text-right font-semibold text-foreground tabular-nums border-l border-border/20 align-middle">
                            {formatQuantity(item.displayStock, itemUnit)}
                          </td>
                          {uiConfig.showValuation && (
                            <>
                              <td className="px-4 py-2 text-right text-foreground/80 tabular-nums border-l border-border/20 align-middle">
                                {formatNumber(rate)}
                              </td>
                              <td className="px-4 py-2 text-right text-foreground font-medium tabular-nums border-l border-border/20 align-middle">
                                {formatNumber(val)}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pinned Bottom Grand Total Row */}
            <div
              ref={footerScrollRef}
              style={scrollbarGutter ? { paddingRight: scrollbarGutter } : undefined}
              className="flex-none overflow-hidden border-t-2 border-border bg-muted shadow-[0_-2px_6px_rgba(0,0,0,0.06)]"
            >
              <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[680px] text-xs">
                <colgroup>
                  <col />
                  {uiConfig.showMovements && (
                    <>
                      <col className="w-24" />
                      <col className="w-24" />
                      <col className="w-24" />
                    </>
                  )}
                  <col className="w-28" />
                  {uiConfig.showValuation && (
                    <>
                      <col className="w-28" />
                      <col className="w-32" />
                    </>
                  )}
                </colgroup>
                <tbody>
                  <tr className="font-bold text-foreground">
                    <td className="px-4 py-2.5 uppercase text-[11px] tracking-wider align-middle">
                      {t('common.grandTotal')}
                    </td>
                    {uiConfig.showMovements && (
                      <>
                        <td className="px-4 py-2.5 text-right tabular-nums border-l border-border align-middle">
                          {formatQuantity(effectiveTotals.opening, effectiveTotals.unit || undefined)}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums border-l border-border align-middle">
                          {formatQuantity(effectiveTotals.inward, effectiveTotals.unit || undefined)}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums border-l border-border align-middle">
                          {formatQuantity(effectiveTotals.outward, effectiveTotals.unit || undefined)}
                        </td>
                      </>
                    )}
                    <td className="px-4 py-2.5 text-right tabular-nums border-l border-border text-primary align-middle">
                      {formatQuantity(effectiveTotals.closing, effectiveTotals.unit || undefined)}
                    </td>
                    {uiConfig.showValuation && (
                      <>
                        <td className="px-4 py-2.5 text-right text-muted-foreground border-l border-border align-middle">
                          —
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums border-l border-border align-middle">
                          {currencySymbol} {formatNumber(effectiveTotals.value)}
                        </td>
                      </>
                    )}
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
