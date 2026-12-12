import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Edit2,
  FileSpreadsheet,
  Mail,
  Package,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Trash2,
  Truck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber, formatQuantity } from '../../lib/utils';
import { Item, Ledger, PurchaseOrder } from '../../types';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { containVoucherTab } from '../voucher/types';
import { SupplyChainUiConfig } from './SupplyChainConfigModal';

const TOOLBAR_FOCUS_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

const PO_STATUSES: PurchaseOrder['status'][] = [
  'Pending',
  'Ordered',
  'Partial',
  'Received',
  'Cancelled',
];

interface SupplyChainWorkbenchProps {
  orders: PurchaseOrder[];
  filteredOrders: PurchaseOrder[];
  lowStockItems: Item[];
  suppliers: Ledger[];
  distinctSupplierNames: string[];
  loading: boolean;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  statusFilter: PurchaseOrder['status'] | 'All';
  onStatusFilterChange: (val: PurchaseOrder['status'] | 'All') => void;
  supplierFilter: string;
  onSupplierFilterChange: (val: string) => void;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  uiConfig: SupplyChainUiConfig;
  isModalOpen: boolean;
  updatingStatusId: string | null;
  onOpenConfig: () => void;
  onToggleIntelligencePanel: () => void;
  onOpenSuppliersModal: () => void;
  onRaisePo: (prefillItem?: Item) => void;
  onEditPo: (po: PurchaseOrder) => void;
  onDeletePo: (po: PurchaseOrder) => void;
  onStatusChange: (po: PurchaseOrder, nextStatus: PurchaseOrder['status']) => void;
  onConvertToVoucher: (po: PurchaseOrder) => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const SupplyChainWorkbench: React.FC<SupplyChainWorkbenchProps> = ({
  orders,
  filteredOrders,
  lowStockItems,
  suppliers,
  distinctSupplierNames,
  loading,
  searchTerm,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  supplierFilter,
  onSupplierFilterChange,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  uiConfig,
  isModalOpen,
  updatingStatusId,
  onOpenConfig,
  onToggleIntelligencePanel,
  onOpenSuppliersModal,
  onRaisePo,
  onEditPo,
  onDeletePo,
  onStatusChange,
  onConvertToVoucher,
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
  }, [filteredOrders.length, loading, uiConfig]);

  const metrics = useMemo(() => {
    const openList = orders.filter((o) =>
      ['Pending', 'Ordered', 'Partial'].includes(o.status)
    );
    const openValue = openList.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
    const periodSpend = filteredOrders.reduce(
      (sum, o) => sum + (o.status === 'Cancelled' ? 0 : Number(o.totalAmount) || 0),
      0
    );
    const activeSupplierSet = new Set(
      orders.map((o) => (o.supplierName || '').trim()).filter(Boolean)
    );
    const topSuppliersMap: Record<string, { name: string; count: number; total: number }> = {};
    orders.forEach((o) => {
      if (o.status === 'Cancelled') return;
      const key = (o.supplierName || 'Unknown').trim();
      if (!topSuppliersMap[key]) {
        topSuppliersMap[key] = { name: key, count: 0, total: 0 };
      }
      topSuppliersMap[key].count += 1;
      topSuppliersMap[key].total += Number(o.totalAmount) || 0;
    });
    const topSuppliers = Object.values(topSuppliersMap)
      .sort((a, b) => b.total - a.total)
      .slice(0, 4);

    return {
      openCount: openList.length,
      openValue,
      periodSpend,
      activeSuppliersCount: Math.max(activeSupplierSet.size, suppliers.length),
      lowStockCount: lowStockItems.length,
      upcomingDeliveries: openList
        .slice()
        .sort((a, b) =>
          (a.expectedDeliveryDate || a.date || '').localeCompare(
            b.expectedDeliveryDate || b.date || ''
          )
        )
        .slice(0, 5),
      topSuppliers,
    };
  }, [filteredOrders, lowStockItems.length, orders, suppliers.length]);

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
  }, [searchTerm, statusFilter, supplierFilter, startDate, endDate]);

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
        onEditPo(selected);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    filteredOrders,
    hasNavigated,
    isModalOpen,
    onEditPo,
    onOpenConfig,
    onSearchChange,
    openMenu,
    searchTerm,
    selectedIdx,
  ]);

  const colCount =
    6 + (uiConfig.showItemsCountCol ? 1 : 0) + (uiConfig.showExpectedDateCol ? 1 : 0);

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
                placeholder={t('scWb.searchPlaceholder')}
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
              value={statusFilter}
              onChange={(e) =>
                onStatusFilterChange(e.target.value as PurchaseOrder['status'] | 'All')
              }
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('scWb.allStatuses')}
              className="h-8 bg-background border border-border rounded-lg px-2 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="All">{t('scWb.allStatuses')}</option>
              {PO_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {t(`scWb.status.${st}`)}
                </option>
              ))}
            </select>

            <select
              value={supplierFilter}
              onChange={(e) => onSupplierFilterChange(e.target.value)}
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('scWb.allSuppliers')}
              className="h-8 max-w-[160px] bg-background border border-border rounded-lg px-2 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="All">{t('scWb.allSuppliers')}</option>
              {distinctSupplierNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="w-[120px]">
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
              <div className="w-[120px]">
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
                <div className="absolute right-0 mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenSuppliersModal();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Users className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('scWb.manageSuppliers')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onToggleIntelligencePanel();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    {uiConfig.showIntelligencePanel ? (
                      <PanelRightClose className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <PanelRightOpen className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    )}
                    <span>{t('scWb.togglePanel')}</span>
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
                onRaisePo();
              }}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('scWb.raisePo')}</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        {uiConfig.showSummaryStrip && (
          <div className="mt-2 pt-2 border-t border-border/60 grid grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('scWb.openPos')}
                </p>
                <p className="text-xs font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                  {metrics.openCount}
                </p>
              </div>
              <span className="text-[10px] text-muted-foreground tabular-nums truncate">
                ৳ {formatNumber(metrics.openValue)}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('scWb.periodSpend')}
                </p>
                <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  ৳ {formatNumber(metrics.periodSpend)}
                </p>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded bg-muted text-muted-foreground tabular-nums shrink-0">
                {filteredOrders.length} {t('scWb.poCount')}
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenSuppliersModal}
              className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 hover:border-primary/40 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('scWb.activeSuppliers')}
                </p>
                <p className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  {metrics.activeSuppliersCount}
                </p>
              </div>
              <Truck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            </button>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('scWb.lowStockAlerts')}
                </p>
                <p
                  className={cn(
                    'text-xs font-bold tabular-nums',
                    metrics.lowStockCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  )}
                >
                  {metrics.lowStockCount}
                </p>
              </div>
              <AlertTriangle
                className={cn(
                  'w-3.5 h-3.5 shrink-0',
                  metrics.lowStockCount > 0 ? 'text-rose-500' : 'text-emerald-500'
                )}
              />
            </div>
          </div>
        )}
      </div>

      {/* Main Split Body */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col lg:flex-row gap-3 overflow-hidden">
        {/* Table Pane */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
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
                <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[780px]">
                  <colgroup>
                    <col className="w-11" />
                    <col className="w-40" />
                    <col />
                    {uiConfig.showItemsCountCol && <col className="w-24" />}
                    {uiConfig.showExpectedDateCol && <col className="w-32" />}
                    <col className="w-32" />
                    <col className="w-32" />
                    <col className="w-44" />
                  </colgroup>
                  <thead className="sticky top-0 z-20">
                    <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <th className="px-2.5 py-2.5 text-center bg-muted border-b border-border align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                        {t('scWb.poNumber')}
                      </th>
                      <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                        {t('scWb.supplier')}
                      </th>
                      {uiConfig.showItemsCountCol && (
                        <th className="px-2.5 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                          {t('scWb.itemsCount')}
                        </th>
                      )}
                      {uiConfig.showExpectedDateCol && (
                        <th className="px-2.5 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                          {t('scWb.expectedDelivery')}
                        </th>
                      )}
                      <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                        {t('scWb.amount')}
                      </th>
                      <th className="px-2.5 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                        {t('scWb.status')}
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
                          {t('scWb.noOrdersFound')}
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((po, idx) => {
                        const isSelected = hasNavigated && selectedIdx === idx;
                        const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;

                        return (
                          <tr
                            key={po.id}
                            ref={(el) => {
                              rowRefs.current[idx] = el;
                            }}
                            onMouseEnter={() => setSelectedIdx(idx)}
                            onClick={() => onEditPo(po)}
                            className={cn(
                              'transition-colors cursor-pointer group',
                              isSelected
                                ? 'bg-primary/10 hover:bg-primary/15'
                                : isStripedOdd
                                ? 'bg-foreground/[0.06] dark:bg-foreground/[0.08] hover:bg-foreground/[0.11]'
                                : 'hover:bg-muted/40'
                            )}
                          >
                            <td className="px-2.5 py-2 text-center text-muted-foreground tabular-nums align-middle">
                              {idx + 1}
                            </td>

                            <td className="px-3 py-2 border-l border-border/20 align-middle">
                              <div className="min-w-0">
                                <p className="font-mono font-bold text-foreground truncate">
                                  {po.poNumber}
                                </p>
                                <p className="text-[10px] text-muted-foreground tabular-nums">
                                  {po.date}
                                </p>
                              </div>
                            </td>

                            <td className="px-3 py-2 border-l border-border/20 align-middle">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-6 h-6 rounded bg-muted flex items-center justify-center text-[10px] font-bold uppercase text-foreground shrink-0">
                                  {po.supplierName?.[0] || 'S'}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-foreground uppercase tracking-tight truncate">
                                    {po.supplierName}
                                  </p>
                                  {po.notes && (
                                    <p className="text-[10px] text-muted-foreground truncate">
                                      {po.notes}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </td>

                            {uiConfig.showItemsCountCol && (
                              <td className="px-2.5 py-2 text-center border-l border-border/20 align-middle tabular-nums">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-muted text-foreground text-[10px] font-semibold">
                                  <Package className="w-3 h-3 text-muted-foreground" />
                                  {Array.isArray(po.items) ? po.items.length : 0}
                                </span>
                              </td>
                            )}

                            {uiConfig.showExpectedDateCol && (
                              <td className="px-2.5 py-2 text-center border-l border-border/20 align-middle tabular-nums text-[11px] text-muted-foreground">
                                {po.expectedDeliveryDate || '—'}
                              </td>
                            )}

                            <td className="px-3 py-2 text-right font-mono font-bold text-foreground tabular-nums border-l border-border/20 align-middle">
                              ৳ {formatNumber(po.totalAmount || 0)}
                            </td>

                            <td
                              className="px-2 py-2 text-center border-l border-border/20 align-middle"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                value={po.status}
                                disabled={updatingStatusId === po.id}
                                onChange={(e) =>
                                  onStatusChange(po, e.target.value as PurchaseOrder['status'])
                                }
                                aria-label={`${po.poNumber} ${t('scWb.status')}`}
                                className={cn(
                                  'h-7 w-full rounded-md border px-1.5 text-[10px] font-bold uppercase tracking-wider outline-none cursor-pointer disabled:opacity-50',
                                  po.status === 'Received'
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                    : po.status === 'Cancelled'
                                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                                    : po.status === 'Ordered' || po.status === 'Partial'
                                    ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30'
                                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                )}
                              >
                                {PO_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {t(`scWb.status.${st}`)}
                                  </option>
                                ))}
                              </select>
                            </td>

                            <td
                              className="px-2.5 py-2 text-right border-l border-border/20 align-middle"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => onConvertToVoucher(po)}
                                  title={t('scWb.convertVoucher')}
                                  className="h-7 px-2 text-[10px] font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                                >
                                  <ShoppingCart className="w-3 h-3 shrink-0" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onEditPo(po)}
                                  title={t('common.edit')}
                                  className="h-7 px-2 text-[10px] font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                                >
                                  <Edit2 className="w-3 h-3 shrink-0" />
                                  <span>{t('common.edit')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeletePo(po)}
                                  title={t('common.delete')}
                                  className="h-7 px-2 text-[10px] font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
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
                <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[780px] text-xs">
                  <colgroup>
                    <col className="w-11" />
                    <col className="w-40" />
                    <col />
                    {uiConfig.showItemsCountCol && <col className="w-24" />}
                    {uiConfig.showExpectedDateCol && <col className="w-32" />}
                    <col className="w-32" />
                    <col className="w-32" />
                    <col className="w-44" />
                  </colgroup>
                  <tbody>
                    <tr className="font-bold text-foreground">
                      <td
                        colSpan={3}
                        className="px-4 py-2.5 uppercase text-[11px] tracking-wider align-middle"
                      >
                        {t('scWb.totalOrders')}: {filteredOrders.length}
                      </td>
                      {uiConfig.showItemsCountCol && (
                        <td className="px-2.5 py-2.5 text-center border-l border-border align-middle tabular-nums">
                          {filteredOrders.reduce(
                            (sum, po) => sum + (Array.isArray(po.items) ? po.items.length : 0),
                            0
                          )}
                        </td>
                      )}
                      {uiConfig.showExpectedDateCol && (
                        <td className="px-2.5 py-2.5 text-center border-l border-border align-middle text-[10px] text-muted-foreground truncate">
                          {startDate} → {endDate}
                        </td>
                      )}
                      <td className="px-3 py-2.5 text-right tabular-nums border-l border-border align-middle text-primary">
                        ৳ {formatNumber(metrics.periodSpend)}
                      </td>
                      <td
                        colSpan={2}
                        className="px-3 py-2.5 text-right border-l border-border align-middle text-[10px] text-muted-foreground"
                      >
                        {t('scWb.openPos')}: {metrics.openCount} (৳ {formatNumber(metrics.openValue)})
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right Supply Intelligence & Reorder Drawer */}
        {uiConfig.showIntelligencePanel && (
          <div className="w-full lg:w-[330px] xl:w-[350px] shrink-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden min-h-0">
            <div className="px-4 py-3 border-b border-border bg-muted/40 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Zap className="w-4 h-4 text-amber-500 shrink-0" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground truncate">
                  {t('scWb.intelligenceTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={onOpenSuppliersModal}
                className="text-[10px] font-semibold text-primary hover:underline cursor-pointer shrink-0"
              >
                {t('scWb.manageSuppliers')}
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
              {/* Low-Stock Reorder Suggestions */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t('scWb.reorderSuggestions')}
                  </h4>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400">
                    {lowStockItems.length}
                  </span>
                </div>

                {lowStockItems.length === 0 ? (
                  <div className="p-3 rounded-lg border border-border/70 bg-muted/20 text-[11px] text-muted-foreground flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>{t('scWb.noLowStock')}</span>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {lowStockItems.slice(0, 6).map((item) => {
                      const rawThreshold = item.low_stock_threshold;
                      const threshold =
                        rawThreshold !== undefined &&
                        rawThreshold !== null &&
                        String(rawThreshold) !== '' &&
                        Number.isFinite(Number(rawThreshold))
                          ? Number(rawThreshold)
                          : 5;
                      return (
                        <div
                          key={item.id}
                          className="px-2.5 py-2 rounded-lg border border-border/70 bg-background/80 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground truncate">
                              {item.name}
                            </p>
                            <p className="text-[10px] text-rose-600 dark:text-rose-400 tabular-nums">
                              {t('scWb.inStockShort')}:{' '}
                              {formatQuantity(item.current_stock || 0, item.unit_name)} ·{' '}
                              {t('scWb.thresholdShort')}:{' '}
                              {formatQuantity(threshold, item.unit_name)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRaisePo(item)}
                            className="h-7 px-2 rounded-md bg-primary/10 text-primary border border-primary/25 hover:bg-primary hover:text-primary-foreground text-[10px] font-bold uppercase tracking-wider cursor-pointer shrink-0 transition-colors"
                          >
                            {t('scWb.quickPo')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Pending & Expected Deliveries */}
              <div className="space-y-2 pt-2 border-t border-border/60">
                <h4 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('scWb.upcomingDeliveries')}
                </h4>
                {metrics.upcomingDeliveries.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground italic">
                    {t('scWb.noPendingDeliveries')}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {metrics.upcomingDeliveries.map((po) => (
                      <button
                        key={po.id}
                        type="button"
                        onClick={() => onEditPo(po)}
                        className="w-full text-left px-2.5 py-2 rounded-lg border border-border/70 bg-background/70 hover:bg-muted/40 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground truncate">
                            {po.poNumber} · {po.supplierName}
                          </p>
                          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{po.expectedDeliveryDate || po.date}</span>
                          </p>
                        </div>
                        <span className="text-xs font-mono font-bold text-primary shrink-0">
                          ৳ {formatNumber(po.totalAmount || 0)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Top Suppliers by Spend */}
              {metrics.topSuppliers.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-border/60">
                  <h4 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t('scWb.topSuppliers')}
                  </h4>
                  <div className="space-y-1.5">
                    {metrics.topSuppliers.map((sup) => (
                      <div
                        key={sup.name}
                        className="px-2.5 py-1.5 rounded-lg border border-border/60 bg-muted/20 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">{sup.name}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {sup.count} {t('scWb.poCount')}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-foreground shrink-0">
                          ৳ {formatNumber(sup.total)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
