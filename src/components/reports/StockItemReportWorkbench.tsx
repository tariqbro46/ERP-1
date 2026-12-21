import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  Filter,
  Mail,
  Package,
  Printer,
  RotateCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatCurrency, formatQuantity, getMovementType } from '../../lib/utils';
import { formatDate as formatReportDate } from '../../utils/dateUtils';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

export interface StockItemSummaryRow {
  label: string;
  isOpening?: boolean;
  inwardQty: number;
  inwardValue: number;
  outwardQty: number;
  outwardValue: number;
  closingQty: number;
  closingValue: number;
}

interface StockItemReportWorkbenchProps {
  loading: boolean;
  items: any[];
  filteredItems: any[];
  selectedItem: any;
  onSelectItem: (item: any) => void;
  godowns: any[];
  selectedGodown: string;
  onSelectGodown: (id: string) => void;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  searchTerm: string;
  onSearchTermChange: (val: string) => void;
  viewMode: 'summary' | 'transactions';
  onViewModeChange: (mode: 'summary' | 'transactions') => void;
  viewType: 'monthly' | 'daily';
  summaryData: StockItemSummaryRow[];
  transactions: any[];
  openingBalance: number;
  openingValue: number;
  calculatedCurrentStock: number | null;
  closingValue: number;
  dateFormat: string;
  stripeView: boolean;
  onToggleStripeView: () => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
  onSummaryRowDrillDown: (row: StockItemSummaryRow) => void;
  onOpenVoucher: (voucherId: string) => void;
}

export const StockItemReportWorkbench: React.FC<StockItemReportWorkbenchProps> = ({
  loading,
  filteredItems,
  selectedItem,
  onSelectItem,
  godowns,
  selectedGodown,
  onSelectGodown,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  searchTerm,
  onSearchTermChange,
  viewMode,
  onViewModeChange,
  viewType,
  summaryData,
  transactions,
  openingBalance,
  openingValue,
  calculatedCurrentStock,
  closingValue,
  dateFormat,
  stripeView,
  onToggleStripeView,
  onRefresh,
  onResetFilters,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onEmailReport,
  onSummaryRowDrillDown,
  onOpenVoucher,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const unitLabel = selectedItem?.unitName || 'Pcs';
  const formatQty = (qty: number) => {
    if (Math.abs(qty) < 0.0001) return '-';
    return formatQuantity(qty, unitLabel);
  };

  const handleToolbarEnter = useCallback((e: React.KeyboardEvent<HTMLElement>, allowSelect = false) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) return;
    if (allowSelect && hasNavigated && filteredItems.length > 0) return;
    e.preventDefault();
    e.stopPropagation();
    advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
  }, [filteredItems.length, hasNavigated]);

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
    if (!hasNavigated) return;
    itemRefs.current[activeIdx]?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, hasNavigated]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"], [data-segmented-date="true"]')) return;

      const tag = target?.tagName?.toUpperCase() || '';
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable);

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
          onSearchTermChange('');
          setActiveIdx(0);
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
        setActiveIdx((prev) => (prev + 1 < filteredItems.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setActiveIdx((prev) => (prev > 0 ? prev - 1 : filteredItems.length - 1));
        return;
      }

      if (e.key === 'Enter' && !openMenu && tag !== 'BUTTON' && tag !== 'A' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        if (tag === 'INPUT' && !hasNavigated) return;
        const item = filteredItems[activeIdx];
        if (item) {
          e.preventDefault();
          onSelectItem(item);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIdx, filteredItems, hasNavigated, onSearchTermChange, onSelectItem, openMenu, searchTerm]);

  const effectiveStock = calculatedCurrentStock !== null ? calculatedCurrentStock : Number(selectedItem?.current_stock || 0);
  const nonOpeningSummary = summaryData.filter((r) => !r.isOpening);
  const totalInQty = nonOpeningSummary.reduce((s, r) => s + r.inwardQty, 0);
  const totalInVal = nonOpeningSummary.reduce((s, r) => s + r.inwardValue, 0);
  const totalOutQty = nonOpeningSummary.reduce((s, r) => s + r.outwardQty, 0);
  const totalOutVal = nonOpeningSummary.reduce((s, r) => s + r.outwardValue, 0);
  const lastSummaryRow = summaryData.length > 0 ? summaryData[summaryData.length - 1] : null;

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col h-full flex-1 min-h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Workbench Toolbar */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="inline-flex bg-muted p-0.5 rounded-lg border border-border shrink-0">
              <button
                type="button"
                onClick={() => onViewModeChange('summary')}
                className={cn(
                  'h-7 px-3 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  viewMode === 'summary' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('invWb.summaryTab')}
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('transactions')}
                className={cn(
                  'h-7 px-3 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  viewMode === 'transactions' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('invWb.transactionsTab')}
              </button>
            </div>

            <div className="relative w-40 sm:w-44 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={selectedGodown}
                onChange={(e) => onSelectGodown(e.target.value)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('invWb.allGodowns')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-6 text-xs font-semibold text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="">{t('invWb.allGodowns')}</option>
                {godowns.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="w-[126px] shrink-0">
              <DateInput
                value={startDate}
                onChange={onStartDateChange}
                fieldSize="semi-compact"
                ariaLabel={t('common.from')}
                onKeyDown={(e) => handleToolbarEnter(e)}
              />
            </div>

            <span className="text-[10px] font-bold uppercase text-muted-foreground shrink-0">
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

            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  setHasNavigated(false);
                  onSearchTermChange(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('stockItem.filterPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {searchTerm ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      onSearchTermChange('');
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
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            {/* Export */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((p) => (p === 'export' ? null : 'export'))}
                disabled={loading || !selectedItem}
                className="h-8 px-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-colors text-[11px] font-semibold flex items-center gap-1 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'export'}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{t('wb.exportMenu')}</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {openMenu === 'export' && (
                <div className="absolute right-0 mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button type="button" onClick={() => { setOpenMenu(null); onPrint(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <Printer className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.print')}</span>
                  </button>
                  <button type="button" onClick={() => { setOpenMenu(null); onEmailReport(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.emailReport')}</span>
                  </button>
                  <button type="button" onClick={() => { setOpenMenu(null); onDownloadPDF(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.printPdf')}</span>
                  </button>
                  <button type="button" onClick={() => { setOpenMenu(null); onDownloadExcel(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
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
                onClick={() => setOpenMenu((p) => (p === 'configure' ? null : 'configure'))}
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
                    onClick={onToggleStripeView}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>{t('wb.stripeView')}</span>
                    <span className={cn('text-[10px] tracking-wide', stripeView ? 'px-1.5 py-0.5 rounded font-bold bg-highlight text-highlight-foreground' : 'text-muted-foreground')}>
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
                onClick={() => setOpenMenu((p) => (p === 'actions' ? null : 'actions'))}
                className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'actions'}
              >
                <span>{t('wb.actionsMenu')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>

              {openMenu === 'actions' && (
                <div className="absolute right-0 mt-1.5 w-48 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => { setOpenMenu(null); onRefresh(); }}
                    disabled={loading}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCw className={cn('w-3.5 h-3.5 text-muted-foreground', loading && 'animate-spin text-primary')} />
                    <span>{t('wb.refresh')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setOpenMenu(null); onResetFilters(); }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Split Workspace: Only Sidebar & Report Data Table Scroll */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 grid grid-cols-1 lg:grid-cols-4 gap-4 overflow-hidden">
        {/* Left Item Directory Rail */}
        <div className="lg:col-span-1 flex flex-col min-h-0 bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          <div className="flex-none px-4 py-2.5 border-b border-border bg-muted/60 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('invWb.itemHeader')}
            </span>
            <span className="text-[11px] font-mono font-semibold text-foreground">
              {t('invWb.itemsCount', { count: filteredItems.length })}
            </span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-border/50">
            {filteredItems.map((item, idx) => {
              const isCurrent = selectedItem?.id === item.id;
              const isHighlighted = hasNavigated && activeIdx === idx;
              return (
                <button
                  key={item.id}
                  ref={(el) => { itemRefs.current[idx] = el; }}
                  type="button"
                  onClick={() => onSelectItem(item)}
                  onMouseEnter={() => setActiveIdx(idx)}
                  className={cn(
                    'w-full px-4 py-2.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-2 text-xs',
                    isCurrent
                      ? 'bg-primary/10 text-primary font-bold border-l-3 border-primary'
                      : isHighlighted
                      ? 'bg-muted/80 text-foreground'
                      : 'text-foreground hover:bg-muted/40'
                  )}
                >
                  <span className="truncate">{item.name}</span>
                  {item.part_no && (
                    <span className="text-[10px] font-mono text-muted-foreground shrink-0">{item.part_no}</span>
                  )}
                </button>
              );
            })}
            {filteredItems.length === 0 && (
              <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                {t('repWb.noMatchingStock')}
              </div>
            )}
          </div>
        </div>

        {/* Right Detail Panel */}
        <div className="lg:col-span-3 flex flex-col min-h-0 overflow-hidden">
          {!selectedItem ? (
            <div className="flex-1 bg-card border border-border rounded-xl flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
              <Package className="w-10 h-10 mb-3 opacity-40" />
              <p className="text-sm font-medium">{t('invWb.selectItemSidebar')}</p>
            </div>
          ) : (
            <div id="stock-item-report-table" className="flex-1 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden">
              {/* Fixed Item Info Strip */}
              <div className="flex-none px-4 py-3 border-b border-border bg-muted/40 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Package className="w-4 h-4 text-primary shrink-0" />
                  <h2 className="text-sm font-bold text-foreground truncate">{selectedItem.name}</h2>
                  {selectedGodown && (
                    <span className="text-[11px] font-medium text-muted-foreground">
                      · {godowns.find((g) => g.id === selectedGodown)?.name}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <div>
                    <span className="text-muted-foreground mr-1.5">{t('stockItem.currentStock')}</span>
                    <span className={cn('font-bold font-mono tabular-nums', effectiveStock < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-primary')}>
                      {formatQuantity(effectiveStock, unitLabel)} {unitLabel}
                    </span>
                  </div>
                  <div className="hidden sm:block border-l border-border pl-4">
                    <span className="text-muted-foreground mr-1.5">{t('invWb.stockValue')}:</span>
                    <span className="font-bold font-mono tabular-nums text-foreground">
                      {formatCurrency(closingValue)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Scrollable Table Body */}
              {loading ? (
                <div className="p-4 flex-1">
                  <SkeletonLoader type="table" pageKey="inventory" isFullPage={false} />
                </div>
              ) : viewMode === 'summary' ? (
                <div className="flex-1 min-h-0 overflow-x-auto flex flex-col">
                  <div className="flex-1 min-h-0 flex flex-col min-w-[700px]">
                    <div className="flex-1 min-h-0 overflow-y-auto">
                      <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                        <colgroup>
                          <col />
                          <col className="w-[100px]" />
                          <col className="w-[125px]" />
                          <col className="w-[100px]" />
                          <col className="w-[125px]" />
                          <col className="w-[120px]" />
                        </colgroup>
                        <thead className="sticky top-0 z-20">
                          <tr className="bg-muted text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            <th rowSpan={2} className="px-4 py-2 bg-muted border-b border-r border-border align-middle">
                              {viewType === 'daily' ? t('common.date') : t('stockItem.month')}
                            </th>
                            <th colSpan={2} className="px-4 py-1.5 text-center bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-b border-r border-border align-middle">
                              {t('stockItem.inward')} ({unitLabel})
                            </th>
                            <th colSpan={2} className="px-4 py-1.5 text-center bg-rose-500/10 text-rose-700 dark:text-rose-300 border-b border-r border-border align-middle">
                              {t('stockItem.outward')} ({unitLabel})
                            </th>
                            <th rowSpan={2} className="px-4 py-2 text-right bg-muted border-b border-border text-foreground align-middle">
                              {t('invWb.closing')} ({unitLabel})
                            </th>
                          </tr>
                          <tr className="bg-muted text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            <th className="px-4 py-1.5 text-right bg-emerald-500/5 border-b border-border align-middle">{t('stockItem.qty')}</th>
                            <th className="px-4 py-1.5 text-right bg-emerald-500/5 border-b border-r border-border align-middle">{t('stockItem.val')}</th>
                            <th className="px-4 py-1.5 text-right bg-rose-500/5 border-b border-border align-middle">{t('stockItem.qty')}</th>
                            <th className="px-4 py-1.5 text-right bg-rose-500/5 border-b border-r border-border align-middle">{t('stockItem.val')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50 text-xs">
                          {summaryData.map((row, idx) => {
                            const isStripe = stripeView && idx % 2 !== 0;
                            if (row.isOpening) {
                              return (
                                <tr key={`op-${idx}`} className="bg-muted/35 italic">
                                  <td className="px-4 py-2.5 font-medium text-muted-foreground border-r border-border/40 align-middle">
                                    {t('invWb.openingBalance')}
                                  </td>
                                  <td className="px-4 py-2.5 text-right text-muted-foreground align-middle">-</td>
                                  <td className="px-4 py-2.5 text-right text-muted-foreground border-r border-border/40 align-middle">-</td>
                                  <td className="px-4 py-2.5 text-right text-muted-foreground align-middle">-</td>
                                  <td className="px-4 py-2.5 text-right text-muted-foreground border-r border-border/40 align-middle">-</td>
                                  <td className="px-4 py-2.5 text-right font-bold tabular-nums text-foreground align-middle">
                                    {formatQty(openingBalance)}
                                  </td>
                                </tr>
                              );
                            }
                            return (
                              <tr
                                key={row.label}
                                onClick={() => onSummaryRowDrillDown(row)}
                                className={cn(
                                  'transition-colors cursor-pointer group',
                                  isStripe ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]' : 'hover:bg-primary/5'
                                )}
                              >
                                <td className="px-4 py-2.5 font-medium text-foreground border-r border-border/40 group-hover:text-primary align-middle truncate">
                                  {viewType === 'daily' ? formatReportDate(row.label, dateFormat) : row.label}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400 align-middle">
                                  {formatQty(row.inwardQty)}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400 border-r border-border/40 align-middle">
                                  {row.inwardValue > 0 ? formatCurrency(row.inwardValue) : '-'}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular-nums text-rose-700 dark:text-rose-400 align-middle">
                                  {formatQty(row.outwardQty)}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular-nums text-rose-700 dark:text-rose-400 border-r border-border/40 align-middle">
                                  {row.outwardValue > 0 ? formatCurrency(row.outwardValue) : '-'}
                                </td>
                                <td className="px-4 py-2.5 text-right font-bold tabular-nums text-primary align-middle">
                                  {formatQty(row.closingQty)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex-none mt-auto bg-muted border-t-2 border-border shadow-[0_-2px_6px_rgba(0,0,0,0.06)]">
                      <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                        <colgroup>
                          <col />
                          <col className="w-[100px]" />
                          <col className="w-[125px]" />
                          <col className="w-[100px]" />
                          <col className="w-[125px]" />
                          <col className="w-[120px]" />
                        </colgroup>
                        <tfoot className="font-bold text-xs">
                          <tr>
                            <td className="px-4 py-2.5 border-r border-border uppercase text-[11px] tracking-wider align-middle">
                              {t('common.total')}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums align-middle">{formatQty(totalInQty)}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums border-r border-border align-middle">
                              {formatCurrency(totalInVal)}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums align-middle">{formatQty(totalOutQty)}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums border-r border-border align-middle">
                              {formatCurrency(totalOutVal)}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-primary align-middle">
                              {formatQty(lastSummaryRow ? lastSummaryRow.closingQty : openingBalance)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-auto">
                  <table className="w-full text-left border-separate border-spacing-0 min-w-[760px]">
                    <thead className="sticky top-0 z-20 bg-muted">
                      <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('common.date')}</th>
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('common.type')}</th>
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('invWb.vchNo')}</th>
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('common.particulars')}</th>
                        <th className="px-4 py-2.5 text-right border-b border-border align-middle">{t('stockItem.qty')} ({unitLabel})</th>
                        <th className="px-4 py-2.5 text-right border-b border-border align-middle">{t('invWb.rate')}</th>
                        <th className="px-4 py-2.5 text-right border-b border-border align-middle">{t('common.amount')}</th>
                        <th className="px-4 py-2.5 text-right border-b border-l border-border align-middle">{t('invWb.closing')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 text-xs">
                      <tr className="bg-muted/35 italic">
                        <td className="px-4 py-2.5 font-medium text-muted-foreground align-middle">{t('invWb.openingBalance')}</td>
                        <td colSpan={3} className="align-middle" />
                        <td className="px-4 py-2.5 text-right font-bold tabular-nums text-foreground align-middle">
                          {formatQty(openingBalance)}
                        </td>
                        <td className="align-middle" />
                        <td className="px-4 py-2.5 text-right font-bold tabular-nums text-muted-foreground align-middle">
                          {formatCurrency(openingValue)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold tabular-nums text-foreground border-l border-border/40 align-middle">
                          {formatQty(openingBalance)}
                        </td>
                      </tr>
                      {transactions.length > 0 ? (
                        transactions.map((tx, idx) => {
                          const isStripe = stripeView && idx % 2 !== 0;
                          const isPhysical = tx.v_type?.toLowerCase() === 'physical stock' || tx.is_physical_snapshot;
                          const mType = getMovementType(tx);
                          const txQty = (Number(tx.qty) || 0) + (Number(tx.free_qty) || 0);
                          const adjQty = Number(tx.adjustment_qty || 0);
                          const isPos = isPhysical ? adjQty >= 0 : mType === 'inward';
                          return (
                            <tr
                              key={tx.id || idx}
                              onClick={() => {
                                const targetId = tx.v_id || tx.voucher_id;
                                if (targetId) onOpenVoucher(targetId);
                              }}
                              className={cn(
                                'transition-colors cursor-pointer group',
                                isStripe ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]' : 'hover:bg-primary/5'
                              )}
                            >
                              <td className="px-4 py-2.5 text-foreground group-hover:text-primary whitespace-nowrap align-middle">
                                {formatReportDate(tx.date || tx.created_at?.toDate?.() || '', dateFormat)}
                              </td>
                              <td className="px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground align-middle">
                                {tx.v_type}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-muted-foreground align-middle">
                                {tx.v_no && tx.v_no !== '-'
                                  ? `${tx.v_no}${tx.serial_no || tx.auto_serial_no ? ` / SN:${tx.serial_no || tx.auto_serial_no}` : ''}`
                                  : '-'}
                              </td>
                              <td className="px-4 py-2.5 font-medium text-foreground align-middle">
                                {tx.party_name}
                              </td>
                              <td className={cn('px-4 py-2.5 text-right font-bold tabular-nums align-middle', isPos ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
                                {isPhysical ? (
                                  <div className="flex flex-col items-end justify-center">
                                    <span>{formatQty(tx.qty)}</span>
                                    <span className="text-[10px] opacity-75 font-medium">
                                      ({adjQty >= 0 ? '+' : ''}{formatQty(adjQty)})
                                    </span>
                                  </div>
                                ) : (
                                  formatQty(txQty)
                                )}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground align-middle">
                                {formatCurrency(Number(tx.rate) || 0)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums font-bold text-foreground align-middle">
                                {formatCurrency((Number(tx.qty) || 0) * (Number(tx.rate) || 0))}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums font-bold text-primary border-l border-border/40 align-middle">
                                {formatQty(tx.closing_balance)}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={8} className="px-6 py-12 text-center text-xs text-muted-foreground align-middle">
                            {t('invWb.noTransactions')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
