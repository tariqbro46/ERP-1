import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  History,
  Mail,
  MapPin,
  Package,
  Printer,
  RotateCw,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatCurrency, formatQuantity, getMovementType } from '../../lib/utils';
import { formatDate as formatReportDate } from '../../utils/dateUtils';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

export interface StockQueryDetails {
  calculatedStock: number;
  lastPurchase: any | null;
  lastSales: any | null;
  stockByGodown: Array<{ id: string; name: string; qty: number }>;
  recentHistory: any[];
}

interface StockQueryWorkbenchProps {
  loading: boolean;
  filteredItems: any[];
  selectedItem: any;
  onSelectItem: (item: any) => void;
  details: StockQueryDetails | null;
  searchTerm: string;
  onSearchTermChange: (val: string) => void;
  dateFormat: string;
  stripeView: boolean;
  onToggleStripeView: () => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
  onOpenLedger: (ledgerId?: string, voucherId?: string) => void;
  onOpenVoucher: (voucherId?: string) => void;
}

export const StockQueryWorkbench: React.FC<StockQueryWorkbenchProps> = ({
  loading,
  filteredItems,
  selectedItem,
  onSelectItem,
  details,
  searchTerm,
  onSearchTermChange,
  dateFormat,
  stripeView,
  onToggleStripeView,
  onRefresh,
  onResetFilters,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onEmailReport,
  onOpenLedger,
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
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"]')) return;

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

  const unitLabel = selectedItem?.unitName || 'Pcs';
  const stockQty = details ? details.calculatedStock : Number(selectedItem?.current_stock || 0);
  const avgCost = Number(selectedItem?.avg_cost || selectedItem?.opening_rate || 0);
  const stockVal = stockQty * avgCost;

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
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 flex-1 min-w-0">

            <div className="relative flex-1 min-w-[180px] max-w-md">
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
                    className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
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
                  <button type="button" onClick={onToggleStripeView} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer">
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
                  <button type="button" onClick={() => { setOpenMenu(null); onRefresh(); }} disabled={loading} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer disabled:opacity-50">
                    <RotateCw className={cn('w-3.5 h-3.5 text-muted-foreground', loading && 'animate-spin text-primary')} />
                    <span>{t('wb.refresh')}</span>
                  </button>
                  <button type="button" onClick={() => { setOpenMenu(null); onResetFilters(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <X className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 grid grid-cols-1 lg:grid-cols-4 gap-4 overflow-hidden">
        {/* Item Sidebar */}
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
                  <span className="text-[11px] font-mono tabular-nums text-muted-foreground shrink-0">
                    {formatQuantity(Number(item.current_stock || 0), item.unitName)}
                  </span>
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

        {/* Right Query Detail Container */}
        <div id="stock-query-report" className="lg:col-span-3 flex flex-col flex-1 min-h-0 overflow-y-auto gap-3.5 pr-0.5">
          {!selectedItem ? (
            <div className="flex-1 bg-card border border-border rounded-xl flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
              <Package className="w-10 h-10 mb-3 opacity-40" />
              <p className="text-sm font-medium">{t('invWb.selectQueryPrompt')}</p>
            </div>
          ) : loading && !details ? (
            <div className="flex-1 bg-card border border-border rounded-xl p-4 shadow-xs">
              <SkeletonLoader type="table" pageKey="inventory" isFullPage={false} />
            </div>
          ) : (
            <>
              {/* Concise Item & Valuation Strip */}
              <div className="flex-none bg-card border border-border rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Package className="w-4 h-4 text-primary shrink-0" />
                    <h2 className="text-sm font-bold text-foreground truncate">{selectedItem.name}</h2>
                  </div>
                  {selectedItem.part_no && (
                    <p className="text-[11px] font-mono text-muted-foreground mt-0.5">SKU: {selectedItem.part_no}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-6 text-xs">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground">{t('invWb.inHand')}</div>
                    <div className={cn('text-base font-bold font-mono tabular-nums', stockQty < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground')}>
                      {formatQuantity(stockQty, unitLabel)} <span className="text-[11px] font-normal text-muted-foreground">{unitLabel}</span>
                    </div>
                  </div>
                  <div className="border-l border-border pl-5">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground">{t('invWb.avgCost')}</div>
                    <div className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(avgCost)}
                    </div>
                  </div>
                  <div className="border-l border-border pl-5">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground">{t('invWb.stockValue')}</div>
                    <div className="text-base font-bold font-mono tabular-nums text-primary">
                      {formatCurrency(stockVal)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Last Purchase & Last Sales */}
              <div className="flex-none grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Last Purchase */}
                <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
                  <div className="px-4 py-2.5 border-b border-border bg-muted/60 flex items-center gap-2">
                    <ShoppingCart className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-foreground">{t('invWb.lastPurchase')}</span>
                  </div>
                  <div className="p-4 text-xs">
                    {details?.lastPurchase ? (
                      <div className="space-y-2.5">
                        <div className="flex justify-between items-center">
                          <span className="text-muted-foreground">{t('common.date')}</span>
                          <span className="font-mono font-medium text-foreground">
                            {formatReportDate(details.lastPurchase.date || details.lastPurchase.created_at?.toDate?.() || '', dateFormat)}
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-muted-foreground">{t('stockItem.qty')}</span>
                          <span className="font-mono font-semibold text-foreground">
                            {formatQuantity((Number(details.lastPurchase.qty) || 0) + (Number(details.lastPurchase.free_qty) || 0), unitLabel)} {unitLabel}
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-muted-foreground">{t('invWb.rate')}</span>
                          <span className="font-mono font-medium text-foreground">{formatCurrency(Number(details.lastPurchase.rate) || 0)}</span>
                        </div>
                        <div className="pt-2.5 border-t border-border/60 flex justify-between items-center gap-2">
                          <span className="text-muted-foreground truncate">
                            {details.lastPurchase.party_name || t('invWb.partyLedger')}
                          </span>
                          {(details.lastPurchase.party_ledger_id || details.lastPurchase.voucher_id) && (
                            <button
                              type="button"
                              onClick={() => onOpenLedger(details.lastPurchase.party_ledger_id, details.lastPurchase.voucher_id)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer shrink-0"
                            >
                              <span>{details.lastPurchase.party_ledger_id ? t('invWb.viewLedger') : t('invWb.viewVoucher')}</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="py-4 text-center text-muted-foreground">{t('invWb.noPurchaseHistory')}</div>
                    )}
                  </div>
                </div>

                {/* Last Sales */}
                <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
                  <div className="px-4 py-2.5 border-b border-border bg-muted/60 flex items-center gap-2">
                    <ShoppingCart className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-foreground">{t('invWb.lastSales')}</span>
                  </div>
                  <div className="p-4 text-xs">
                    {details?.lastSales ? (
                      <div className="space-y-2.5">
                        <div className="flex justify-between items-center">
                          <span className="text-muted-foreground">{t('common.date')}</span>
                          <span className="font-mono font-medium text-foreground">
                            {formatReportDate(details.lastSales.date || details.lastSales.created_at?.toDate?.() || '', dateFormat)}
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-muted-foreground">{t('stockItem.qty')}</span>
                          <span className="font-mono font-semibold text-foreground">
                            {formatQuantity((Number(details.lastSales.qty) || 0) + (Number(details.lastSales.free_qty) || 0), unitLabel)} {unitLabel}
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-muted-foreground">{t('invWb.rate')}</span>
                          <span className="font-mono font-medium text-foreground">{formatCurrency(Number(details.lastSales.rate) || 0)}</span>
                        </div>
                        <div className="pt-2.5 border-t border-border/60 flex justify-between items-center gap-2">
                          <span className="text-muted-foreground truncate">
                            {details.lastSales.party_name || t('invWb.partyLedger')}
                          </span>
                          {(details.lastSales.party_ledger_id || details.lastSales.voucher_id) && (
                            <button
                              type="button"
                              onClick={() => onOpenLedger(details.lastSales.party_ledger_id, details.lastSales.voucher_id)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer shrink-0"
                            >
                              <span>{details.lastSales.party_ledger_id ? t('invWb.viewLedger') : t('invWb.viewVoucher')}</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="py-4 text-center text-muted-foreground">{t('invWb.noSalesHistory')}</div>
                    )}
                  </div>
                </div>
              </div>

              {/* Godown Allocation Table */}
              <div className="flex-none bg-card border border-border rounded-xl overflow-hidden shadow-xs">
                <div className="px-4 py-2.5 border-b border-border bg-muted/60 flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-primary" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-foreground">{t('invWb.stockByGodown')}</span>
                </div>
                <table className="w-full text-left border-separate border-spacing-0">
                  <tbody className="divide-y divide-border/50 text-xs">
                    {details && details.stockByGodown.length > 0 ? (
                      details.stockByGodown.map((g) => (
                        <tr key={g.id || g.name} className="hover:bg-muted/40 transition-colors">
                          <td className="px-4 py-2.5 font-medium text-foreground align-middle">{g.name}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-foreground align-middle">
                            {formatQuantity(g.qty, unitLabel)} {unitLabel}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={2} className="px-4 py-6 text-center text-xs text-muted-foreground align-middle">
                          {t('invWb.noGodownStock')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Recent Movements Table (Most Recent First) */}
              <div className="flex-1 min-h-[220px] bg-card border border-border rounded-xl overflow-hidden shadow-xs flex flex-col">
                <div className="flex-none px-4 py-2.5 border-b border-border bg-muted/60 flex items-center gap-2">
                  <History className="w-3.5 h-3.5 text-primary" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-foreground">{t('invWb.recentMovements')}</span>
                </div>
                <div className="flex-1 min-h-0 overflow-auto">
                  <table className="w-full text-left border-separate border-spacing-0 min-w-[580px]">
                    <thead className="sticky top-0 z-10 bg-muted">
                      <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('common.date')}</th>
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('common.type')}</th>
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('common.particulars')}</th>
                        <th className="px-4 py-2.5 text-right border-b border-border align-middle">{t('repWb.inward')}</th>
                        <th className="px-4 py-2.5 text-right border-b border-border align-middle">{t('repWb.outward')}</th>
                        <th className="px-4 py-2.5 text-right border-b border-border align-middle">{t('invWb.rate')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 text-xs">
                      {details && details.recentHistory.length > 0 ? (
                        details.recentHistory.map((h: any, idx: number) => {
                          const mType = getMovementType(h);
                          const qty = (Number(h.qty) || 0) + (Number(h.free_qty) || 0);
                          const isStripe = stripeView && idx % 2 !== 0;
                          const isPhysical = h.is_physical_snapshot === true || String(h.v_type || '').toLowerCase() === 'physical stock';
                          return (
                            <tr
                              key={h.id || idx}
                              onClick={() => h.voucher_id && onOpenVoucher(h.voucher_id)}
                              className={cn(
                                'transition-colors',
                                h.voucher_id && 'cursor-pointer',
                                isStripe ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]' : 'hover:bg-muted/40'
                              )}
                            >
                              <td className="px-4 py-2.5 font-mono text-foreground whitespace-nowrap align-middle">
                                {formatReportDate(h.date || h.created_at?.toDate?.() || '', dateFormat)}
                              </td>
                              <td className="px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider align-middle">
                                <span className={cn(
                                  isPhysical
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : mType === 'inward'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                )}>
                                  {h.v_type || (mType === 'inward' ? t('repWb.inward') : t('repWb.outward'))}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-foreground truncate max-w-[200px] align-middle">
                                {h.party_name || '-'}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 align-middle">
                                {mType === 'inward' ? `${formatQuantity(qty, unitLabel)} ${unitLabel}` : '-'}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 align-middle">
                                {mType === 'outward' ? `${formatQuantity(qty, unitLabel)} ${unitLabel}` : '-'}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-foreground align-middle">
                                {formatCurrency(Number(h.rate) || 0)}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-xs text-muted-foreground align-middle">
                            {t('invWb.noMovementsRecorded')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
