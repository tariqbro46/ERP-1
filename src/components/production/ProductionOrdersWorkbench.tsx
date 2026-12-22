import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Cpu,
  Download,
  Edit2,
  FileSpreadsheet,
  LayoutGrid,
  List,
  Mail,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber } from '../../lib/utils';
import { OrderStatus, PrintingMachine, PrintingOrder } from '../../types';
import { SkeletonLoader } from '../SkeletonLoader';
import { containVoucherTab } from '../voucher/types';
import { ProductionOrdersUiConfig } from './ProductionOrdersConfigModal';

const TOOLBAR_FOCUS_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ProductionOrdersWorkbenchProps {
  orders: PrintingOrder[];
  filteredOrders: PrintingOrder[];
  machines: PrintingMachine[];
  loading: boolean;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  typeFilter: 'All' | 'Production' | 'Sales';
  onTypeFilterChange: (val: 'All' | 'Production' | 'Sales') => void;
  statusFilter: OrderStatus | 'All';
  onStatusFilterChange: (val: OrderStatus | 'All') => void;
  machineFilter: string;
  onMachineFilterChange: (val: string) => void;
  viewMode: 'list' | 'grid';
  onViewModeChange: (mode: 'list' | 'grid') => void;
  converting: string | null;
  uiConfig: ProductionOrdersUiConfig;
  isModalOpen: boolean;
  onOpenConfig: () => void;
  onNewOrder: () => void;
  onEditOrder: (order: PrintingOrder) => void;
  onDeleteOrder: (id: string) => void;
  onStatusChange: (order: PrintingOrder, status: OrderStatus) => void;
  onAssignMachine: (order: PrintingOrder, machineId: string) => void;
  onConvertToFinishGoods: (orderId: string) => void;
  onConvertToSalesVoucher: (order: PrintingOrder) => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const ProductionOrdersWorkbench: React.FC<ProductionOrdersWorkbenchProps> = ({
  orders,
  filteredOrders,
  machines,
  loading,
  searchTerm,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
  statusFilter,
  onStatusFilterChange,
  machineFilter,
  onMachineFilterChange,
  viewMode,
  onViewModeChange,
  converting,
  uiConfig,
  isModalOpen,
  onOpenConfig,
  onNewOrder,
  onEditOrder,
  onDeleteOrder,
  onStatusChange,
  onAssignMachine,
  onConvertToFinishGoods,
  onConvertToSalesVoucher,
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
  const rowRefs = useRef<(HTMLElement | null)[]>([]);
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
  }, [filteredOrders.length, loading, viewMode, uiConfig]);

  const totals = useMemo(() => {
    let totalQty = 0;
    let totalValue = 0;
    let pendingCount = 0;
    let printingCount = 0;
    let completedCount = 0;

    filteredOrders.forEach((order) => {
      const items = order.items || [];
      const qty = items.length > 0
        ? items.reduce((s, it) => s + (Number(it.quantity) || 0), 0)
        : Number(order.quantity || 0);
      const val =
        Number(order.totalAmount) ||
        (items.length > 0
          ? items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.price) || 0), 0)
          : (Number(order.quantity) || 0) * (Number(order.price) || 0));

      totalQty += qty;
      totalValue += val;
      if (order.status === 'Pending') pendingCount += 1;
      if (order.status === 'Printing') printingCount += 1;
      if (order.status === 'Completed' || order.status === 'Delivered') completedCount += 1;
    });

    return {
      count: filteredOrders.length,
      totalQty,
      totalValue,
      pendingCount,
      printingCount,
      completedCount,
    };
  }, [filteredOrders]);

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
      if (allowRowOpenWhenNavigated && hasNavigated && filteredOrders.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(e.currentTarget as HTMLElement);
    },
    [advanceToolbarFocus, filteredOrders.length, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedIdx(0);
    setHasNavigated(false);
  }, [searchTerm, typeFilter, statusFilter, machineFilter, viewMode]);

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

      if (filteredOrders.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev + 1 < filteredOrders.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev > 0 ? prev - 1 : filteredOrders.length - 1));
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
        const selected = filteredOrders[selectedIdx];
        if (!selected) return;
        e.preventDefault();
        onEditOrder(selected);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    filteredOrders,
    hasNavigated,
    isModalOpen,
    onEditOrder,
    onOpenConfig,
    onSearchChange,
    openMenu,
    searchTerm,
    selectedIdx,
  ]);

  const getStatusColor = (status: OrderStatus) => {
    switch (status) {
      case 'Pending':
        return 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25';
      case 'Printing':
        return 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/25';
      case 'Completed':
        return 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25';
      case 'Delivered':
        return 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/25';
      case 'Cancelled':
        return 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/25';
      default:
        return 'text-muted-foreground bg-muted border-border';
    }
  };

  const getAssignedMachineId = (order: PrintingOrder) =>
    order.items?.find((i) => i.machineId)?.machineId || order.machineId || '';

  const getAssignedMachineName = (order: PrintingOrder) =>
    order.items?.find((i) => i.machineName)?.machineName || order.machineName || '';

  const colCount =
    7 + (uiConfig.showPrintSpecs ? 1 : 0) + (uiConfig.showFinancialTotal ? 1 : 0);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col flex-1 min-h-0 h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Fixed Workbench Header */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          {/* Search + Type/Status/Machine Filters */}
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
                placeholder={t('prodWb.searchOrders')}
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

            <select
              value={machineFilter}
              onChange={(e) => onMachineFilterChange(e.target.value)}
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('prodWb.allMachines')}
              className="h-8 max-w-[150px] bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0 truncate"
            >
              <option value="All">{t('prodWb.allMachines')}</option>
              <option value="unassigned">{t('prodWb.unassignedMachine')}</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          {/* Grouped Controls: Export, Direct Configure, Clean Actions, Exposed New Order */}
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
                  ? 'border-highlight/40 bg-highlight/10 text-highlight hover:bg-highlight/20'
                  : 'border-border bg-card text-foreground hover:bg-muted'
              )}
            >
              <SlidersHorizontal
                className={cn(
                  'w-3.5 h-3.5',
                  uiConfig.enableStripeView
                    ? 'text-highlight'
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
                <div className="absolute right-0 mt-1.5 w-52 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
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
                      onViewModeChange(viewMode === 'list' ? 'grid' : 'list');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    {viewMode === 'list' ? (
                      <LayoutGrid className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <List className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    )}
                    <span>{viewMode === 'list' ? t('prodWb.cardView') : t('prodWb.tableView')}</span>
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
                onNewOrder();
              }}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('production.newOrder')}</span>
            </button>
          </div>
        </div>

        {/* Optional Live Machine Status Strip */}
        {uiConfig.showMachineStrip && (
          <div className="mt-2 pt-2 border-t border-border/60 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {machines.length === 0 ? (
              <span className="text-[10px] text-muted-foreground uppercase tracking-wider">
                {t('production.noMachinesConfigured')}
              </span>
            ) : (
              machines.map((machine) => (
                <button
                  key={machine.id}
                  type="button"
                  onClick={() =>
                    onMachineFilterChange(machineFilter === machine.id ? 'All' : machine.id)
                  }
                  className={cn(
                    'flex items-center gap-2 px-2.5 py-1 rounded-lg border text-left transition-colors shrink-0 cursor-pointer',
                    machineFilter === machine.id
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-background/70 hover:bg-muted/60'
                  )}
                >
                  <span
                    className={cn(
                      'w-2 h-2 rounded-full shrink-0',
                      machine.status === 'Idle'
                        ? 'bg-emerald-500'
                        : machine.status === 'Busy'
                        ? 'bg-blue-500'
                        : 'bg-rose-500'
                    )}
                  />
                  <span className="text-[11px] font-semibold text-foreground whitespace-nowrap">
                    {machine.name}
                  </span>
                  <span className="text-[10px] text-muted-foreground truncate max-w-[140px]">
                    {machine.status === 'Busy'
                      ? machine.currentOrderName || t('production.processingJob')
                      : machine.status === 'Maintenance'
                      ? t('prodWb.status.Maintenance')
                      : t('prodWb.status.Idle')}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Bounded Scroll Area */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col overflow-hidden">
        {loading ? (
          <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
            <SkeletonLoader type="table" pageKey="production" isFullPage={false} />
          </div>
        ) : viewMode === 'list' ? (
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
              <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[1020px]">
                <colgroup>
                  <col className="w-10" />
                  <col />
                  <col className="w-40" />
                  <col className="w-28" />
                  {uiConfig.showPrintSpecs && <col className="w-28" />}
                  {uiConfig.showFinancialTotal && <col className="w-28" />}
                  <col className="w-28" />
                  <col className="w-32" />
                  <col className="w-52" />
                </colgroup>
                <thead className="sticky top-0 z-20">
                  <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-3 py-2.5 text-center bg-muted border-b border-border align-middle">
                      #
                    </th>
                    <th className="px-4 py-2.5 bg-muted border-b border-l border-border align-middle">
                      {t('production.clientItemDesign')}
                    </th>
                    <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                      {t('prodWb.machine')}
                    </th>
                    <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                      {t('production.qty')}
                    </th>
                    {uiConfig.showPrintSpecs && (
                      <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                        {t('production.printType')}
                      </th>
                    )}
                    {uiConfig.showFinancialTotal && (
                      <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                        {t('prodWb.value')} (৳)
                      </th>
                    )}
                    <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                      {t('production.delivery')}
                    </th>
                    <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                      {t('common.status')}
                    </th>
                    <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                      {t('common.actions')}
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-border/50 text-xs bg-card">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={colCount}
                        className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                      >
                        {t('production.noOrdersFound')}
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((order, idx) => {
                      const orderItems = order.items || [];
                      const totalQty =
                        orderItems.length > 0
                          ? orderItems.reduce((s, it) => s + (Number(it.quantity) || 0), 0)
                          : Number(order.quantity || 0);
                      const orderValue =
                        Number(order.totalAmount) ||
                        (orderItems.length > 0
                          ? orderItems.reduce(
                              (s, it) => s + (Number(it.quantity) || 0) * (Number(it.price) || 0),
                              0
                            )
                          : (Number(order.quantity) || 0) * (Number(order.price) || 0));
                      const parsedDelivery = order.deliveryDate ? new Date(order.deliveryDate) : null;
                      const formattedDelivery =
                        parsedDelivery && !isNaN(parsedDelivery.getTime())
                          ? format(parsedDelivery, 'dd MMM yy')
                          : 'N/A';
                      const assignedMachineId = getAssignedMachineId(order);
                      const isSelected = hasNavigated && selectedIdx === idx;
                      const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;

                      return (
                        <tr
                          key={order.id}
                          ref={(el) => {
                            rowRefs.current[idx] = el;
                          }}
                          onMouseEnter={() => setSelectedIdx(idx)}
                          onClick={() => onEditOrder(order)}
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
                            <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                              {uiConfig.showOrderTypeBadge && (
                                <span
                                  className={cn(
                                    'text-[9px] font-bold uppercase px-1.5 py-0.5 border rounded shrink-0',
                                    order.orderType === 'Sales'
                                      ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/25 bg-emerald-500/10'
                                      : 'text-blue-600 dark:text-blue-400 border-blue-500/25 bg-blue-500/10'
                                  )}
                                >
                                  {order.orderType || 'Production'}
                                </span>
                              )}
                              {uiConfig.showOrderTypeBadge && order.orderNumber && (
                                <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/60 shrink-0">
                                  {order.orderNumber}
                                </span>
                              )}
                              {order.shift && (
                                <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-muted/60 text-muted-foreground shrink-0">
                                  {order.shift}
                                </span>
                              )}
                              <span className="font-semibold text-foreground uppercase tracking-tight truncate">
                                {order.clientName}
                              </span>
                            </div>

                            {orderItems.length > 0 ? (
                              <div className="space-y-0.5">
                                {orderItems.slice(0, 2).map((item, i) => (
                                  <div key={i} className="flex items-center gap-2 text-[11px] min-w-0">
                                    <span className="text-muted-foreground truncate">
                                      {item.itemName}
                                    </span>
                                    {item.printDesign && (
                                      <span className="text-[10px] text-primary font-semibold italic truncate shrink-0">
                                        · {item.printDesign}
                                      </span>
                                    )}
                                  </div>
                                ))}
                                {orderItems.length > 2 && (
                                  <p className="text-[10px] text-muted-foreground italic">
                                    +{orderItems.length - 2} more
                                  </p>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 text-[11px]">
                                <span className="text-muted-foreground truncate">
                                  {order.itemName}
                                </span>
                                {order.printDesign && (
                                  <span className="text-[10px] text-primary font-semibold italic truncate">
                                    · {order.printDesign}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td
                            className="px-3 py-2 border-l border-border/20 align-middle"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {order.orderType === 'Sales' ? (
                              <span className="text-[11px] text-muted-foreground">—</span>
                            ) : (
                              <select
                                value={assignedMachineId}
                                onChange={(e) => onAssignMachine(order, e.target.value)}
                                aria-label={t('prodWb.machine')}
                                className="w-full h-7 bg-background border border-border rounded-md px-2 text-[11px] text-foreground outline-none focus:border-primary cursor-pointer truncate"
                              >
                                <option value="">{t('prodWb.unassignedMachine')}</option>
                                {machines.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.name} ({m.status})
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>

                          <td className="px-3 py-2 text-right font-semibold tabular-nums border-l border-border/20 align-middle whitespace-nowrap">
                            {Math.round(totalQty).toLocaleString()}
                          </td>

                          {uiConfig.showPrintSpecs && (
                            <td className="px-3 py-2 text-center border-l border-border/20 align-middle whitespace-nowrap">
                              {order.orderType === 'Sales' ? (
                                <span className="text-[10px] text-muted-foreground">—</span>
                              ) : (
                                <span
                                  className={cn(
                                    'inline-flex items-center text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border',
                                    (orderItems[0]?.printType || order.printType) === 'Digital'
                                      ? 'text-secondary border-secondary/25 bg-secondary/10'
                                      : 'text-muted-foreground border-border bg-muted/60'
                                  )}
                                >
                                  {orderItems[0]?.printType || order.printType}{' '}
                                  {orderItems[0]?.isDoubleSided || order.isDoubleSided ? '2S' : '1S'}
                                </span>
                              )}
                            </td>
                          )}

                          {uiConfig.showFinancialTotal && (
                            <td className="px-3 py-2 text-right font-semibold tabular-nums border-l border-border/20 align-middle whitespace-nowrap">
                              {formatNumber(orderValue)}
                            </td>
                          )}

                          <td className="px-3 py-2 text-center border-l border-border/20 align-middle whitespace-nowrap tabular-nums">
                            <p className="text-[11px] font-semibold text-foreground">
                              {formattedDelivery}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {order.deliveryTime || '12:00'}
                            </p>
                          </td>

                          <td
                            className="px-3 py-2 text-center border-l border-border/20 align-middle"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <select
                              value={order.status}
                              onChange={(e) => onStatusChange(order, e.target.value as OrderStatus)}
                              aria-label={t('common.status')}
                              className={cn(
                                'text-[10px] font-bold uppercase px-2 py-1 rounded-full border outline-none cursor-pointer w-full min-w-[96px]',
                                getStatusColor(order.status)
                              )}
                            >
                              <option value="Pending">{t('production.status.Pending')}</option>
                              <option value="Printing">{t('production.status.Printing')}</option>
                              <option value="Completed">{t('production.status.Completed')}</option>
                              <option value="Delivered">{t('production.status.Delivered')}</option>
                              <option value="Cancelled">{t('production.status.Cancelled')}</option>
                            </select>
                          </td>

                          <td
                            className="px-3 py-2 text-right border-l border-border/20 align-middle"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex flex-col items-end justify-center gap-1.5">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onEditOrder(order)}
                                  title={t('common.edit')}
                                  className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                                >
                                  <Edit2 className="w-3 h-3 shrink-0" />
                                  <span>{t('common.edit')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteOrder(order.id)}
                                  title={t('common.delete')}
                                  className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                                >
                                  <Trash2 className="w-3 h-3 shrink-0" />
                                  <span>{t('common.delete')}</span>
                                </button>
                              </div>

                              {((order.orderType === 'Production' &&
                                order.status === 'Completed' &&
                                !order.isConvertedToFinishGoods) ||
                                ((order.orderType === 'Sales' ||
                                  (order.orderType === 'Production' &&
                                    order.status === 'Completed')) &&
                                  !order.isConvertedToSalesVoucher)) && (
                                <div className="flex flex-wrap justify-end gap-1.5">
                                  {order.orderType === 'Production' &&
                                    order.status === 'Completed' &&
                                    !order.isConvertedToFinishGoods && (
                                      <button
                                        type="button"
                                        onClick={() => onConvertToFinishGoods(order.id)}
                                        disabled={converting === order.id}
                                        className="h-7 px-2.5 text-[11px] font-semibold bg-secondary text-secondary-foreground rounded-md hover:bg-secondary/90 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer inline-flex items-center shadow-2xs"
                                      >
                                        {converting === order.id ? '...' : t('production.finishGoods')}
                                      </button>
                                    )}

                                  {(order.orderType === 'Sales' ||
                                    (order.orderType === 'Production' &&
                                      order.status === 'Completed')) &&
                                    !order.isConvertedToSalesVoucher && (
                                      <button
                                        type="button"
                                        onClick={() => onConvertToSalesVoucher(order)}
                                        className="h-7 px-2.5 text-[11px] font-semibold bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors whitespace-nowrap cursor-pointer inline-flex items-center shadow-2xs"
                                      >
                                        {t('production.salesVoucher')}
                                      </button>
                                    )}
                                </div>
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

            {/* Pinned Bottom Summary Bar */}
            <div
              ref={footerScrollRef}
              style={scrollbarGutter ? { paddingRight: scrollbarGutter } : undefined}
              className="flex-none overflow-hidden border-t-2 border-border bg-muted shadow-[0_-2px_6px_rgba(0,0,0,0.06)]"
            >
              <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[1020px] text-xs">
                <colgroup>
                  <col className="w-10" />
                  <col />
                  <col className="w-40" />
                  <col className="w-28" />
                  {uiConfig.showPrintSpecs && <col className="w-28" />}
                  {uiConfig.showFinancialTotal && <col className="w-28" />}
                  <col className="w-28" />
                  <col className="w-32" />
                  <col className="w-52" />
                </colgroup>
                <tbody>
                  <tr className="font-bold text-foreground">
                    <td
                      colSpan={2}
                      className="px-4 py-2.5 uppercase text-[11px] tracking-wider align-middle"
                    >
                      <div className="flex items-center gap-3 flex-wrap">
                        <span>{t('prodWb.totalOrders')}: {totals.count}</span>
                        <span className="text-[10px] font-semibold text-muted-foreground">
                          ({t('production.status.Pending')}: {totals.pendingCount} ·{' '}
                          {t('production.status.Printing')}: {totals.printingCount} ·{' '}
                          {t('production.status.Completed')}: {totals.completedCount})
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 border-l border-border align-middle text-[10px] text-muted-foreground">
                      {machines.filter((m) => m.status === 'Busy').length}/{machines.length}{' '}
                      {t('prodWb.status.Busy')}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums border-l border-border align-middle whitespace-nowrap">
                      <span className="block text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
                        {t('prodWb.totalQty')}
                      </span>
                      <span className="text-primary">
                        {Math.round(totals.totalQty).toLocaleString()} Pcs
                      </span>
                    </td>
                    {uiConfig.showPrintSpecs && (
                      <td className="px-3 py-2.5 text-center border-l border-border align-middle text-muted-foreground">
                        —
                      </td>
                    )}
                    {uiConfig.showFinancialTotal && (
                      <td className="px-3 py-2.5 text-right tabular-nums border-l border-border align-middle whitespace-nowrap">
                        <span className="block text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
                          {t('prodWb.totalValue')}
                        </span>
                        <span>৳ {formatNumber(totals.totalValue)}</span>
                      </td>
                    )}
                    <td
                      colSpan={3}
                      className="px-3 py-2.5 text-right border-l border-border align-middle text-[10px] text-muted-foreground"
                    >
                      {t('prodWb.ordersCount', { count: orders.length })}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-card border border-border rounded-xl shadow-xs">
            <div className="flex-1 min-h-0 overflow-auto p-4">
              {filteredOrders.length === 0 ? (
                <div className="py-16 text-center text-xs text-muted-foreground">
                  {t('production.noOrdersFound')}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {filteredOrders.map((order, idx) => {
                    const orderItems = order.items || [];
                    const totalQty =
                      orderItems.reduce((sum, item) => sum + (item.quantity || 0), 0) ||
                      order.quantity ||
                      0;
                    const orderValue =
                      Number(order.totalAmount) ||
                      (orderItems.length > 0
                        ? orderItems.reduce(
                            (s, it) => s + (Number(it.quantity) || 0) * (Number(it.price) || 0),
                            0
                          )
                        : (Number(order.quantity) || 0) * (Number(order.price) || 0));
                    const parsedDelivery = order.deliveryDate ? new Date(order.deliveryDate) : null;
                    const formattedDelivery =
                      parsedDelivery && !isNaN(parsedDelivery.getTime())
                        ? format(parsedDelivery, 'dd MMM')
                        : 'N/A';
                    const primaryPrintType = orderItems[0]?.printType || order.printType || 'Analog';
                    const primaryDoubleSided =
                      orderItems[0]?.isDoubleSided ?? order.isDoubleSided;
                    const activeMachineId = getAssignedMachineId(order);
                    const activeMachineName = getAssignedMachineName(order);
                    const isSelected = hasNavigated && selectedIdx === idx;

                    return (
                      <div
                        key={order.id}
                        ref={(el) => {
                          rowRefs.current[idx] = el;
                        }}
                        onClick={() => onEditOrder(order)}
                        className={cn(
                          'bg-background border rounded-xl p-4 space-y-3 transition-colors group relative cursor-pointer',
                          isSelected
                            ? 'border-primary ring-2 ring-primary/20'
                            : 'border-border hover:border-primary/40'
                        )}
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={cn(
                                'text-[10px] font-bold uppercase px-2 py-0.5 rounded border',
                                getStatusColor(order.status)
                              )}
                            >
                              {order.status}
                            </span>
                            {order.orderNumber && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                {order.orderNumber}
                              </span>
                            )}
                          </div>
                          <div
                            className="flex items-center gap-1.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => onEditOrder(order)}
                              title={t('common.edit')}
                              className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                            >
                              <Edit2 className="w-3 h-3 shrink-0" />
                              <span>{t('common.edit')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteOrder(order.id)}
                              title={t('common.delete')}
                              className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                            >
                              <Trash2 className="w-3 h-3 shrink-0" />
                              <span>{t('common.delete')}</span>
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <h3 className="text-sm font-bold text-foreground uppercase leading-tight truncate">
                            {order.clientName}
                          </h3>
                          {orderItems.length > 0 ? (
                            <div className="space-y-0.5">
                              {orderItems.slice(0, 2).map((item, i) => (
                                <div key={i}>
                                  <p className="text-[11px] text-muted-foreground truncate">
                                    {item.itemName}
                                  </p>
                                  {item.printDesign && (
                                    <p className="text-[10px] text-primary font-semibold italic truncate">
                                      Design: {item.printDesign}
                                    </p>
                                  )}
                                </div>
                              ))}
                              {orderItems.length > 2 && (
                                <p className="text-[10px] text-muted-foreground italic">
                                  +{orderItems.length - 2} more
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="text-[11px] text-muted-foreground truncate">
                              {order.itemName}
                            </p>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border text-xs">
                          <div>
                            <p className="text-[10px] text-muted-foreground uppercase">
                              {t('common.quantity')}
                            </p>
                            <p className="font-bold tabular-nums">
                              {Math.round(totalQty).toLocaleString()} Pcs
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-muted-foreground uppercase">
                              {uiConfig.showFinancialTotal
                                ? t('prodWb.value')
                                : t('production.printType')}
                            </p>
                            <p className="font-bold tabular-nums">
                              {uiConfig.showFinancialTotal
                                ? `৳ ${formatNumber(orderValue)}`
                                : order.orderType === 'Sales'
                                ? 'N/A'
                                : `${primaryPrintType} ${primaryDoubleSided ? '2S' : '1S'}`}
                            </p>
                          </div>
                        </div>

                        {order.orderType !== 'Sales' && (
                          <div onClick={(e) => e.stopPropagation()}>
                            <select
                              value={activeMachineId}
                              onChange={(e) => onAssignMachine(order, e.target.value)}
                              className="w-full h-7 bg-card border border-border rounded-md px-2 text-[11px] text-foreground outline-none focus:border-primary cursor-pointer"
                            >
                              <option value="">{t('prodWb.unassignedMachine')}</option>
                              {machines.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} ({m.status})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div className="space-y-1 text-[10px] text-muted-foreground">
                          <div className="flex items-center gap-1.5 tabular-nums">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              {formattedDelivery} @ {order.deliveryTime || '12:00'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Truck className="w-3 h-3 shrink-0" />
                            <span className="truncate">{order.deliveryLocation || 'N/A'}</span>
                          </div>
                          {activeMachineName && order.status === 'Printing' && (
                            <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-semibold">
                              <Cpu className="w-3 h-3 shrink-0" />
                              <span className="truncate">{activeMachineName}</span>
                            </div>
                          )}
                        </div>

                        <div
                          className="flex flex-wrap gap-2 pt-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {order.orderType === 'Production' &&
                            order.status === 'Completed' &&
                            !order.isConvertedToFinishGoods && (
                              <button
                                type="button"
                                onClick={() => onConvertToFinishGoods(order.id)}
                                disabled={converting === order.id}
                                className="h-7 text-[11px] font-semibold px-3 bg-secondary text-secondary-foreground rounded-md hover:bg-secondary/90 transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {converting === order.id ? '...' : t('production.finishGoods')}
                              </button>
                            )}

                          {(order.orderType === 'Sales' ||
                            (order.orderType === 'Production' && order.status === 'Completed')) &&
                            !order.isConvertedToSalesVoucher && (
                              <button
                                type="button"
                                onClick={() => onConvertToSalesVoucher(order)}
                                className="h-7 text-[11px] font-semibold px-3 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors cursor-pointer"
                              >
                                {t('production.salesVoucher')}
                              </button>
                            )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sealed Footer Strip */}
            <div className="flex-none border-t border-border bg-muted px-4 py-2.5 flex items-center justify-between text-xs font-bold">
              <span>
                {t('prodWb.totalOrders')}: {totals.count}
              </span>
              <div className="flex items-center gap-4 tabular-nums">
                <span>
                  {t('prodWb.totalQty')}: {Math.round(totals.totalQty).toLocaleString()} Pcs
                </span>
                {uiConfig.showFinancialTotal && (
                  <span>
                    {t('prodWb.totalValue')}: ৳ {formatNumber(totals.totalValue)}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
