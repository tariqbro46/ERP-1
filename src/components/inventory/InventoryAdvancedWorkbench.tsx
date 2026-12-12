import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Download,
  Edit2,
  FileSpreadsheet,
  Hash,
  History,
  Layers,
  Mail,
  Package,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber, formatQuantity } from '../../lib/utils';
import { Batch, Item, SerialNumber } from '../../types';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { containVoucherTab } from '../voucher/types';
import { InventoryAdvancedUiConfig } from './InventoryAdvancedConfigModal';

export type InventoryAdvancedTab = 'batches' | 'expiry' | 'godowns' | 'serials' | 'history';
export type ExpiryHealthFilter = 'All' | 'Expired' | 'ExpiringSoon' | 'Healthy' | 'NoExpiry';

export interface GodownSummaryRow {
  id: string;
  name: string;
  location: string;
  itemsCount: number;
  totalQty: number;
  totalValue: number;
  raw: any;
}

export interface MovementLedgerRow {
  id: string;
  date: string;
  voucherNo: string;
  vType: string;
  itemId: string;
  itemName: string;
  unitName: string;
  godownName: string;
  batchNo: string;
  movementType: 'Inward' | 'Outward';
  qty: number;
  rate: number;
  amount: number;
}

const TOOLBAR_FOCUS_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

const SERIAL_STATUSES: SerialNumber['status'][] = [
  'Available',
  'Sold',
  'Damaged',
  'Returned',
];

export const getBatchExpiryDays = (expiryDate?: string): number | null => {
  if (!expiryDate) return null;
  const parsed = new Date(`${expiryDate}T00:00:00`);
  if (isNaN(parsed.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((parsed.getTime() - today.getTime()) / 86400000);
};

interface InventoryAdvancedWorkbenchProps {
  activeTab: InventoryAdvancedTab;
  onTabChange: (tab: InventoryAdvancedTab) => void;
  loading: boolean;
  items: Item[];
  batches: Batch[];
  serials: SerialNumber[];
  godowns: any[];
  godownSummaries: GodownSummaryRow[];
  movementRows: MovementLedgerRow[];
  lowStockItems: Item[];
  expiringBatches: Batch[];
  searchTerm: string;
  onSearchChange: (val: string) => void;
  godownFilter: string;
  onGodownFilterChange: (val: string) => void;
  healthFilter: ExpiryHealthFilter;
  onHealthFilterChange: (val: ExpiryHealthFilter) => void;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  uiConfig: InventoryAdvancedUiConfig;
  isModalOpen: boolean;
  updatingSerialId: string | null;
  onOpenConfig: () => void;
  onToggleAuditPanel: () => void;
  onInitializeStock: (defaultType?: 'batch' | 'serial' | 'godown') => void;
  onEditBatch: (batch: Batch) => void;
  onDeleteBatch: (batch: Batch) => void;
  onEditSerial: (serial: SerialNumber) => void;
  onDeleteSerial: (serial: SerialNumber) => void;
  onSerialStatusChange: (serial: SerialNumber, nextStatus: SerialNumber['status']) => void;
  onEditGodown: (godown: any) => void;
  onDeleteGodown: (godown: any) => void;
  onShowCodeModal: (title: string, code: string, subtitle?: string) => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const InventoryAdvancedWorkbench: React.FC<InventoryAdvancedWorkbenchProps> = ({
  activeTab,
  onTabChange,
  loading,
  items,
  batches,
  serials,
  godowns,
  godownSummaries,
  movementRows,
  lowStockItems,
  expiringBatches,
  searchTerm,
  onSearchChange,
  godownFilter,
  onGodownFilterChange,
  healthFilter,
  onHealthFilterChange,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  uiConfig,
  isModalOpen,
  updatingSerialId,
  onOpenConfig,
  onToggleAuditPanel,
  onInitializeStock,
  onEditBatch,
  onDeleteBatch,
  onEditSerial,
  onDeleteSerial,
  onSerialStatusChange,
  onEditGodown,
  onDeleteGodown,
  onShowCodeModal,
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

  const itemMap = useMemo(() => {
    const map: Record<string, Item> = {};
    items.forEach((it) => {
      map[it.id] = it;
    });
    return map;
  }, [items]);

  const godownMap = useMemo(() => {
    const map: Record<string, any> = {};
    godowns.forEach((g) => {
      map[g.id] = g;
    });
    return map;
  }, [godowns]);

  // Filtered tab records
  const filteredBatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return batches
      .filter((b) => {
        const item = itemMap[b.item_id];
        const iName = b.item_name || item?.name || '';
        const gName =
          b.godown_name || (b.godown_id ? godownMap[b.godown_id]?.name : '') || '';
        const matchesSearch =
          !q ||
          (b.batch_no || '').toLowerCase().includes(q) ||
          iName.toLowerCase().includes(q) ||
          gName.toLowerCase().includes(q) ||
          (b.notes || '').toLowerCase().includes(q);
        const matchesGodown =
          godownFilter === 'All' ||
          b.godown_id === godownFilter ||
          gName === godownFilter;

        const days = getBatchExpiryDays(b.expiry_date);
        const matchesHealth =
          healthFilter === 'All' ||
          (healthFilter === 'Expired' && days !== null && days < 0) ||
          (healthFilter === 'ExpiringSoon' && days !== null && days >= 0 && days <= 30) ||
          (healthFilter === 'Healthy' && days !== null && days > 30) ||
          (healthFilter === 'NoExpiry' && days === null);

        return matchesSearch && matchesGodown && matchesHealth;
      })
      .sort((a, b) => {
        if (activeTab === 'expiry') {
          const da = a.expiry_date || '9999-12-31';
          const db = b.expiry_date || '9999-12-31';
          return da.localeCompare(db);
        }
        return (a.batch_no || '').localeCompare(b.batch_no || '');
      });
  }, [activeTab, batches, godownFilter, godownMap, healthFilter, itemMap, searchTerm]);

  const filteredSerials = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return serials.filter((s) => {
      const item = itemMap[s.item_id];
      const iName = s.item_name || item?.name || '';
      const gName =
        s.godown_name || (s.godown_id ? godownMap[s.godown_id]?.name : '') || '';
      const serialCode = s.serial_no || s.id;
      const matchesSearch =
        !q ||
        serialCode.toLowerCase().includes(q) ||
        iName.toLowerCase().includes(q) ||
        gName.toLowerCase().includes(q) ||
        (s.status || '').toLowerCase().includes(q);
      const matchesGodown =
        godownFilter === 'All' ||
        s.godown_id === godownFilter ||
        gName === godownFilter;
      return matchesSearch && matchesGodown;
    });
  }, [godownFilter, godownMap, itemMap, searchTerm, serials]);

  const filteredGodowns = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return godownSummaries.filter((g) => {
      const matchesGodown = godownFilter === 'All' || g.id === godownFilter;
      const matchesSearch =
        !q ||
        g.name.toLowerCase().includes(q) ||
        g.location.toLowerCase().includes(q);
      return matchesGodown && matchesSearch;
    });
  }, [godownFilter, godownSummaries, searchTerm]);

  const filteredMovements = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return movementRows.filter((m) => {
      const matchesGodown =
        godownFilter === 'All' ||
        m.godownName === (godownMap[godownFilter]?.name || godownFilter);
      const matchesSearch =
        !q ||
        m.itemName.toLowerCase().includes(q) ||
        m.voucherNo.toLowerCase().includes(q) ||
        m.vType.toLowerCase().includes(q) ||
        m.godownName.toLowerCase().includes(q) ||
        m.batchNo.toLowerCase().includes(q);
      return matchesGodown && matchesSearch;
    });
  }, [godownFilter, godownMap, movementRows, searchTerm]);

  const activeRowsCount =
    activeTab === 'batches' || activeTab === 'expiry'
      ? filteredBatches.length
      : activeTab === 'godowns'
      ? filteredGodowns.length
      : activeTab === 'serials'
      ? filteredSerials.length
      : filteredMovements.length;

  const kpiStats = useMemo(() => {
    const totalValuation = items.reduce(
      (sum, it) =>
        sum +
        (Number(it.current_stock) || 0) * (Number(it.avg_cost) || Number(it.opening_rate) || 0),
      0
    );
    const availableSerials = serials.filter((s) => s.status === 'Available').length;
    const totalInwardQty = movementRows
      .filter((m) => m.movementType === 'Inward')
      .reduce((sum, m) => sum + m.qty, 0);
    const totalOutwardQty = movementRows
      .filter((m) => m.movementType === 'Outward')
      .reduce((sum, m) => sum + m.qty, 0);

    return {
      totalValuation,
      itemsCount: items.length,
      lowStockCount: lowStockItems.length,
      batchesCount: batches.length,
      expiringCount: expiringBatches.length,
      availableSerials,
      totalSerials: serials.length,
      totalMovements: movementRows.length,
      totalInwardQty,
      totalOutwardQty,
    };
  }, [batches.length, expiringBatches.length, items, lowStockItems.length, movementRows, serials]);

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
  }, [activeTab, activeRowsCount, loading, uiConfig]);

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
      if (allowRowOpenWhenNavigated && hasNavigated && activeRowsCount > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(e.currentTarget as HTMLElement);
    },
    [activeRowsCount, advanceToolbarFocus, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedIdx(0);
    setHasNavigated(false);
  }, [activeTab, searchTerm, godownFilter, healthFilter, startDate, endDate]);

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

      if (activeRowsCount === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev + 1 < activeRowsCount ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev > 0 ? prev - 1 : activeRowsCount - 1));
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
        if (activeTab === 'batches' || activeTab === 'expiry') {
          const row = filteredBatches[selectedIdx];
          if (row) {
            e.preventDefault();
            onEditBatch(row);
          }
        } else if (activeTab === 'serials') {
          const row = filteredSerials[selectedIdx];
          if (row) {
            e.preventDefault();
            onEditSerial(row);
          }
        } else if (activeTab === 'godowns') {
          const row = filteredGodowns[selectedIdx];
          if (row) {
            e.preventDefault();
            onEditGodown(row.raw);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeRowsCount,
    activeTab,
    filteredBatches,
    filteredGodowns,
    filteredSerials,
    hasNavigated,
    isModalOpen,
    onEditBatch,
    onEditGodown,
    onEditSerial,
    onOpenConfig,
    onSearchChange,
    openMenu,
    searchTerm,
    selectedIdx,
  ]);

  const tabDefinitions: {
    id: InventoryAdvancedTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count: number;
  }[] = [
    { id: 'batches', label: t('invAdvWb.tab.batches'), icon: Layers, count: batches.length },
    { id: 'expiry', label: t('invAdvWb.tab.expiry'), icon: Calendar, count: expiringBatches.length },
    { id: 'godowns', label: t('invAdvWb.tab.godowns'), icon: Warehouse, count: godowns.length },
    { id: 'serials', label: t('invAdvWb.tab.serials'), icon: Hash, count: serials.length },
    { id: 'history', label: t('invAdvWb.tab.history'), icon: History, count: movementRows.length },
  ];

  const footerSummaryText = useMemo(() => {
    if (activeTab === 'batches' || activeTab === 'expiry') {
      const totalQty = filteredBatches.reduce((sum, b) => sum + (Number(b.current_qty) || 0), 0);
      return {
        label: `${t('invAdvWb.totalRecords')}: ${filteredBatches.length}`,
        metricLabel: t('invAdvWb.quantity'),
        metricValue: formatNumber(totalQty),
      };
    }
    if (activeTab === 'godowns') {
      const totalQty = filteredGodowns.reduce((sum, g) => sum + g.totalQty, 0);
      const totalVal = filteredGodowns.reduce((sum, g) => sum + g.totalValue, 0);
      return {
        label: `${t('invAdvWb.totalRecords')}: ${filteredGodowns.length}`,
        metricLabel: t('invAdvWb.godownValue'),
        metricValue: `৳ ${formatNumber(totalVal)} (${formatNumber(totalQty)})`,
      };
    }
    if (activeTab === 'serials') {
      const avail = filteredSerials.filter((s) => s.status === 'Available').length;
      return {
        label: `${t('invAdvWb.totalRecords')}: ${filteredSerials.length}`,
        metricLabel: t('invAdvWb.verifiedSerials'),
        metricValue: `${avail} / ${filteredSerials.length}`,
      };
    }
    const totalAmt = filteredMovements.reduce((sum, m) => sum + m.amount, 0);
    return {
      label: `${t('invAdvWb.totalRecords')}: ${filteredMovements.length}`,
      metricLabel: `${t('invAdvWb.inward')}: ${formatNumber(kpiStats.totalInwardQty)} · ${t('invAdvWb.outward')}: ${formatNumber(kpiStats.totalOutwardQty)}`,
      metricValue: `৳ ${formatNumber(totalAmt)}`,
    };
  }, [
    activeTab,
    filteredBatches,
    filteredGodowns,
    filteredMovements,
    filteredSerials,
    kpiStats.totalInwardQty,
    kpiStats.totalOutwardQty,
    t,
  ]);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col flex-1 min-h-0 h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Fixed Toolbar & Tabs Strip */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs space-y-2"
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
                placeholder={t('invAdvWb.searchPlaceholder')}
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
              value={godownFilter}
              onChange={(e) => onGodownFilterChange(e.target.value)}
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('invAdvWb.allGodowns')}
              className="h-8 max-w-[150px] bg-background border border-border rounded-lg px-2 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="All">{t('invAdvWb.allGodowns')}</option>
              {godowns.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            {(activeTab === 'batches' || activeTab === 'expiry') && (
              <select
                value={healthFilter}
                onChange={(e) => onHealthFilterChange(e.target.value as ExpiryHealthFilter)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('invAdvWb.allHealth')}
                className="h-8 bg-background border border-border rounded-lg px-2 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
              >
                <option value="All">{t('invAdvWb.allHealth')}</option>
                <option value="Expired">{t('invAdvWb.expired')}</option>
                <option value="ExpiringSoon">{t('invAdvWb.expiringSoon')}</option>
                <option value="Healthy">{t('invAdvWb.healthy')}</option>
                <option value="NoExpiry">{t('invAdvWb.noExpiry')}</option>
              </select>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="w-[118px]">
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
              <div className="w-[118px]">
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
                      onInitializeStock('batch');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Layers className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('invAdvWb.addBatch')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onInitializeStock('serial');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Hash className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('invAdvWb.addSerial')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onInitializeStock('godown');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Warehouse className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('invAdvWb.addGodown')}</span>
                  </button>

                  <div className="my-1 border-t border-border/70" />

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onToggleAuditPanel();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    {uiConfig.showAuditPanel ? (
                      <PanelRightClose className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <PanelRightOpen className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    )}
                    <span>{t('invAdvWb.toggleAuditPanel')}</span>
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
                onInitializeStock(
                  activeTab === 'serials'
                    ? 'serial'
                    : activeTab === 'godowns'
                    ? 'godown'
                    : 'batch'
                );
              }}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('invAdvWb.initializeStock')}</span>
            </button>
          </div>
        </div>

        {/* Interactive 5-Tab Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
          {tabDefinitions.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={cn(
                  'h-7 px-3 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0',
                  active
                    ? 'bg-primary text-primary-foreground border-primary shadow-2xs'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground hover:bg-muted/60'
                )}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                <span
                  className={cn(
                    'text-[10px] px-1.5 py-0.2 rounded tabular-nums font-mono',
                    active ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground'
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Real Inventory KPI Strip */}
        {uiConfig.showSummaryStrip && (
          <div className="pt-1.5 border-t border-border/60 grid grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('invAdvWb.totalValuation')}
                </p>
                <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  ৳ {formatNumber(kpiStats.totalValuation)}
                </p>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded bg-muted text-muted-foreground tabular-nums shrink-0">
                {kpiStats.itemsCount} {t('invAdvWb.trackedItems')}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('invAdvWb.activeBatches')}
                </p>
                <p className="text-xs font-bold text-foreground tabular-nums">
                  {kpiStats.batchesCount}
                </p>
              </div>
              <span
                className={cn(
                  'text-[10px] px-2 py-0.5 rounded tabular-nums shrink-0 font-semibold',
                  kpiStats.expiringCount > 0
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                )}
              >
                {t('invAdvWb.expiryAlerts')}: {kpiStats.expiringCount}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('invAdvWb.verifiedSerials')}
                </p>
                <p className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  {kpiStats.availableSerials} / {kpiStats.totalSerials}
                </p>
              </div>
              <Hash className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('invAdvWb.periodMovements')}
                </p>
                <p className="text-xs font-bold text-foreground tabular-nums">
                  {kpiStats.totalMovements}
                </p>
              </div>
              <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                +{formatNumber(kpiStats.totalInwardQty)} / -{formatNumber(kpiStats.totalOutwardQty)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Split Content */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col lg:flex-row gap-3 overflow-hidden">
        {/* Scrollable Table Pane */}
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
                {/* Batches & Expiry Table */}
                {(activeTab === 'batches' || activeTab === 'expiry') && (
                  <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[820px]">
                    <colgroup>
                      <col className="w-11" />
                      <col />
                      <col className="w-36" />
                      {uiConfig.showLocationCol && <col className="w-36" />}
                      <col className="w-32" />
                      <col className="w-28" />
                      {uiConfig.showValuationCol && <col className="w-28" />}
                      <col className="w-40" />
                    </colgroup>
                    <thead className="sticky top-0 z-20">
                      <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <th className="px-2.5 py-2.5 text-center bg-muted border-b border-border align-middle">
                          #
                        </th>
                        <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.item')}
                        </th>
                        <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.batchNo')}
                        </th>
                        {uiConfig.showLocationCol && (
                          <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                            {t('invAdvWb.godown')}
                          </th>
                        )}
                        <th className="px-2.5 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.expiryDate')}
                        </th>
                        <th className="px-2.5 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.daysLeft')}
                        </th>
                        {uiConfig.showValuationCol && (
                          <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                            {t('invAdvWb.quantity')}
                          </th>
                        )}
                        <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('common.actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 text-xs bg-card">
                      {filteredBatches.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6 + (uiConfig.showLocationCol ? 1 : 0) + (uiConfig.showValuationCol ? 1 : 0)}
                            className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                          >
                            {t('invAdvWb.noRecords')}
                          </td>
                        </tr>
                      ) : (
                        filteredBatches.map((batch, idx) => {
                          const item = itemMap[batch.item_id];
                          const iName = batch.item_name || item?.name || batch.item_id || '—';
                          const gName =
                            batch.godown_name ||
                            (batch.godown_id ? godownMap[batch.godown_id]?.name : '') ||
                            t('invAdvWb.mainGodown');
                          const days = getBatchExpiryDays(batch.expiry_date);
                          const isSelected = hasNavigated && selectedIdx === idx;
                          const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;

                          return (
                            <tr
                              key={batch.id}
                              ref={(el) => {
                                rowRefs.current[idx] = el;
                              }}
                              onMouseEnter={() => setSelectedIdx(idx)}
                              onClick={() => onEditBatch(batch)}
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
                                <div className="flex items-center gap-2 min-w-0">
                                  <Package className="w-4 h-4 text-muted-foreground shrink-0" />
                                  <div className="min-w-0">
                                    <p className="font-semibold text-foreground truncate">{iName}</p>
                                    {batch.mfg_date && (
                                      <p className="text-[10px] text-muted-foreground">
                                        {t('invAdvWb.mfgDate')}: {batch.mfg_date}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-2 border-l border-border/20 align-middle">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onShowCodeModal(iName, batch.batch_no, gName);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-mono text-[11px] font-bold hover:bg-blue-500/20 cursor-pointer"
                                >
                                  <QrCode className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{batch.batch_no}</span>
                                </button>
                              </td>
                              {uiConfig.showLocationCol && (
                                <td className="px-3 py-2 border-l border-border/20 align-middle text-xs text-muted-foreground truncate">
                                  {gName}
                                </td>
                              )}
                              <td className="px-2.5 py-2 text-center border-l border-border/20 align-middle font-mono text-[11px] text-muted-foreground">
                                {batch.expiry_date || '—'}
                              </td>
                              <td className="px-2.5 py-2 text-center border-l border-border/20 align-middle">
                                {days === null ? (
                                  <span className="text-[10px] text-muted-foreground">
                                    {t('invAdvWb.noExpiry')}
                                  </span>
                                ) : days < 0 ? (
                                  <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                                    {t('invAdvWb.daysExpired', { days: Math.abs(days) })}
                                  </span>
                                ) : days <= 30 ? (
                                  <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                                    {t('invAdvWb.daysRemainingCount', { days })}
                                  </span>
                                ) : (
                                  <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                                    {t('invAdvWb.daysRemainingCount', { days })}
                                  </span>
                                )}
                              </td>
                              {uiConfig.showValuationCol && (
                                <td className="px-3 py-2 text-right font-mono font-bold text-foreground border-l border-border/20 align-middle tabular-nums">
                                  {formatQuantity(batch.current_qty || 0, item?.unit_name)}
                                </td>
                              )}
                              <td
                                className="px-2.5 py-2 text-right border-l border-border/20 align-middle"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onEditBatch(batch)}
                                    className="h-7 px-2 text-[10px] font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                    <span>{t('common.edit')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteBatch(batch)}
                                    className="h-7 px-2 text-[10px] font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <Trash2 className="w-3 h-3" />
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
                )}

                {/* Godowns Table */}
                {activeTab === 'godowns' && (
                  <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[760px]">
                    <colgroup>
                      <col className="w-11" />
                      <col />
                      {uiConfig.showLocationCol && <col className="w-48" />}
                      <col className="w-32" />
                      <col className="w-36" />
                      {uiConfig.showValuationCol && <col className="w-36" />}
                      <col className="w-40" />
                    </colgroup>
                    <thead className="sticky top-0 z-20">
                      <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <th className="px-2.5 py-2.5 text-center bg-muted border-b border-border align-middle">
                          #
                        </th>
                        <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.godownName')}
                        </th>
                        {uiConfig.showLocationCol && (
                          <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                            {t('invAdvWb.godownLocation')}
                          </th>
                        )}
                        <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.godownItemsCount')}
                        </th>
                        <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.godownTotalQty')}
                        </th>
                        {uiConfig.showValuationCol && (
                          <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                            {t('invAdvWb.godownValue')}
                          </th>
                        )}
                        <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('common.actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 text-xs bg-card">
                      {filteredGodowns.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5 + (uiConfig.showLocationCol ? 1 : 0) + (uiConfig.showValuationCol ? 1 : 0)}
                            className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                          >
                            {t('invAdvWb.noRecords')}
                          </td>
                        </tr>
                      ) : (
                        filteredGodowns.map((g, idx) => {
                          const isSelected = hasNavigated && selectedIdx === idx;
                          const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;

                          return (
                            <tr
                              key={g.id}
                              ref={(el) => {
                                rowRefs.current[idx] = el;
                              }}
                              onMouseEnter={() => setSelectedIdx(idx)}
                              onClick={() => onEditGodown(g.raw)}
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
                                <div className="flex items-center gap-2 min-w-0">
                                  <Warehouse className="w-4 h-4 text-primary shrink-0" />
                                  <span className="font-semibold text-foreground truncate">
                                    {g.name}
                                  </span>
                                </div>
                              </td>
                              {uiConfig.showLocationCol && (
                                <td className="px-3 py-2 border-l border-border/20 align-middle text-muted-foreground truncate">
                                  {g.location || '—'}
                                </td>
                              )}
                              <td className="px-3 py-2 text-center border-l border-border/20 align-middle tabular-nums">
                                <span className="px-2 py-0.5 rounded bg-muted text-foreground font-semibold text-[11px]">
                                  {g.itemsCount}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-bold text-foreground border-l border-border/20 align-middle tabular-nums">
                                {formatNumber(g.totalQty)}
                              </td>
                              {uiConfig.showValuationCol && (
                                <td className="px-3 py-2 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 border-l border-border/20 align-middle tabular-nums">
                                  ৳ {formatNumber(g.totalValue)}
                                </td>
                              )}
                              <td
                                className="px-2.5 py-2 text-right border-l border-border/20 align-middle"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onEditGodown(g.raw)}
                                    className="h-7 px-2 text-[10px] font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                    <span>{t('common.edit')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteGodown(g.raw)}
                                    className="h-7 px-2 text-[10px] font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <Trash2 className="w-3 h-3" />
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
                )}

                {/* Serials Table */}
                {activeTab === 'serials' && (
                  <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[780px]">
                    <colgroup>
                      <col className="w-11" />
                      <col />
                      <col className="w-40" />
                      {uiConfig.showLocationCol && <col className="w-40" />}
                      <col className="w-32" />
                      <col className="w-32" />
                      <col className="w-40" />
                    </colgroup>
                    <thead className="sticky top-0 z-20">
                      <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <th className="px-2.5 py-2.5 text-center bg-muted border-b border-border align-middle">
                          #
                        </th>
                        <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.item')}
                        </th>
                        <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.serialNo')}
                        </th>
                        {uiConfig.showLocationCol && (
                          <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                            {t('invAdvWb.godown')}
                          </th>
                        )}
                        <th className="px-2.5 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.status')}
                        </th>
                        <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.notes')}
                        </th>
                        <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('common.actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 text-xs bg-card">
                      {filteredSerials.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6 + (uiConfig.showLocationCol ? 1 : 0)}
                            className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                          >
                            {t('invAdvWb.noRecords')}
                          </td>
                        </tr>
                      ) : (
                        filteredSerials.map((serial, idx) => {
                          const item = itemMap[serial.item_id];
                          const iName = serial.item_name || item?.name || serial.item_id || '—';
                          const gName =
                            serial.godown_name ||
                            (serial.godown_id ? godownMap[serial.godown_id]?.name : '') ||
                            t('invAdvWb.mainGodown');
                          const code = serial.serial_no || serial.id;
                          const isSelected = hasNavigated && selectedIdx === idx;
                          const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;

                          return (
                            <tr
                              key={serial.id}
                              ref={(el) => {
                                rowRefs.current[idx] = el;
                              }}
                              onMouseEnter={() => setSelectedIdx(idx)}
                              onClick={() => onEditSerial(serial)}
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
                              <td className="px-3 py-2 border-l border-border/20 align-middle font-semibold text-foreground truncate">
                                {iName}
                              </td>
                              <td className="px-3 py-2 border-l border-border/20 align-middle">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onShowCodeModal(iName, code, gName);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-indigo-500/25 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono text-[11px] font-bold hover:bg-indigo-500/20 cursor-pointer"
                                >
                                  <QrCode className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{code}</span>
                                </button>
                              </td>
                              {uiConfig.showLocationCol && (
                                <td className="px-3 py-2 border-l border-border/20 align-middle text-muted-foreground truncate">
                                  {gName}
                                </td>
                              )}
                              <td
                                className="px-2 py-2 text-center border-l border-border/20 align-middle"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <select
                                  value={serial.status}
                                  disabled={updatingSerialId === serial.id}
                                  onChange={(e) =>
                                    onSerialStatusChange(
                                      serial,
                                      e.target.value as SerialNumber['status']
                                    )
                                  }
                                  className={cn(
                                    'h-7 w-full rounded-md border px-1.5 text-[10px] font-bold uppercase outline-none cursor-pointer disabled:opacity-50',
                                    serial.status === 'Available'
                                      ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                                      : serial.status === 'Damaged'
                                      ? 'bg-rose-500/10 text-rose-600 border-rose-500/30'
                                      : 'bg-amber-500/10 text-amber-600 border-amber-500/30'
                                  )}
                                >
                                  {SERIAL_STATUSES.map((st) => (
                                    <option key={st} value={st}>
                                      {t(`invAdvWb.serialStatus.${st}`)}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-3 py-2 border-l border-border/20 align-middle text-[11px] text-muted-foreground truncate">
                                {serial.notes || '—'}
                              </td>
                              <td
                                className="px-2.5 py-2 text-right border-l border-border/20 align-middle"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onEditSerial(serial)}
                                    className="h-7 px-2 text-[10px] font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                    <span>{t('common.edit')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteSerial(serial)}
                                    className="h-7 px-2 text-[10px] font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <Trash2 className="w-3 h-3" />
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
                )}

                {/* Movement Ledger Table */}
                {activeTab === 'history' && (
                  <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[820px]">
                    <colgroup>
                      <col className="w-11" />
                      <col className="w-28" />
                      <col className="w-32" />
                      <col />
                      {uiConfig.showLocationCol && <col className="w-36" />}
                      <col className="w-28" />
                      <col className="w-28" />
                      {uiConfig.showValuationCol && <col className="w-32" />}
                    </colgroup>
                    <thead className="sticky top-0 z-20">
                      <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <th className="px-2.5 py-2.5 text-center bg-muted border-b border-border align-middle">
                          #
                        </th>
                        <th className="px-2.5 py-2.5 bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.date')}
                        </th>
                        <th className="px-2.5 py-2.5 bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.voucherNo')}
                        </th>
                        <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.item')}
                        </th>
                        {uiConfig.showLocationCol && (
                          <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                            {t('invAdvWb.godown')}
                          </th>
                        )}
                        <th className="px-2.5 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.inward')}
                        </th>
                        <th className="px-2.5 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('invAdvWb.outward')}
                        </th>
                        {uiConfig.showValuationCol && (
                          <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                            {t('invAdvWb.amount')}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 text-xs bg-card">
                      {filteredMovements.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6 + (uiConfig.showLocationCol ? 1 : 0) + (uiConfig.showValuationCol ? 1 : 0)}
                            className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                          >
                            {t('invAdvWb.noRecords')}
                          </td>
                        </tr>
                      ) : (
                        filteredMovements.map((m, idx) => {
                          const isSelected = hasNavigated && selectedIdx === idx;
                          const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;

                          return (
                            <tr
                              key={m.id}
                              ref={(el) => {
                                rowRefs.current[idx] = el;
                              }}
                              onMouseEnter={() => setSelectedIdx(idx)}
                              className={cn(
                                'transition-colors group',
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
                              <td className="px-2.5 py-2 border-l border-border/20 align-middle font-mono text-[11px] text-muted-foreground tabular-nums">
                                {m.date}
                              </td>
                              <td className="px-2.5 py-2 border-l border-border/20 align-middle">
                                <p className="font-mono font-bold text-foreground truncate">
                                  {m.voucherNo}
                                </p>
                                <p className="text-[10px] text-muted-foreground truncate">
                                  {m.vType}
                                </p>
                              </td>
                              <td className="px-3 py-2 border-l border-border/20 align-middle">
                                <p className="font-semibold text-foreground truncate">{m.itemName}</p>
                                {m.batchNo && (
                                  <p className="text-[10px] text-muted-foreground font-mono">
                                    {t('invAdvWb.batchNo')}: {m.batchNo}
                                  </p>
                                )}
                              </td>
                              {uiConfig.showLocationCol && (
                                <td className="px-3 py-2 border-l border-border/20 align-middle text-muted-foreground truncate">
                                  {m.godownName}
                                </td>
                              )}
                              <td className="px-2.5 py-2 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 border-l border-border/20 align-middle tabular-nums">
                                {m.movementType === 'Inward'
                                  ? formatQuantity(m.qty, m.unitName)
                                  : '—'}
                              </td>
                              <td className="px-2.5 py-2 text-right font-mono font-bold text-rose-600 dark:text-rose-400 border-l border-border/20 align-middle tabular-nums">
                                {m.movementType === 'Outward'
                                  ? formatQuantity(m.qty, m.unitName)
                                  : '—'}
                              </td>
                              {uiConfig.showValuationCol && (
                                <td className="px-3 py-2 text-right font-mono font-bold text-foreground border-l border-border/20 align-middle tabular-nums">
                                  ৳ {formatNumber(m.amount)}
                                </td>
                              )}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Pinned Bottom Summary Footer */}
              <div
                ref={footerScrollRef}
                style={scrollbarGutter ? { paddingRight: scrollbarGutter } : undefined}
                className="flex-none overflow-hidden border-t-2 border-border bg-muted shadow-[0_-2px_6px_rgba(0,0,0,0.06)] px-4 py-2.5 flex items-center justify-between gap-4 text-xs font-bold text-foreground"
              >
                <span className="uppercase text-[11px] tracking-wider">
                  {footerSummaryText.label}
                </span>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="text-[11px] text-muted-foreground font-semibold">
                    {footerSummaryText.metricLabel}
                  </span>
                  <span className="font-mono text-primary">{footerSummaryText.metricValue}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Compliance & Alerts Drawer */}
        {uiConfig.showAuditPanel && (
          <div className="w-full lg:w-[320px] xl:w-[340px] shrink-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden min-h-0">
            <div className="px-4 py-3 border-b border-border bg-muted/40 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground truncate">
                  {t('invAdvWb.auditTitle')}
                </h3>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
              {/* Expiring / Expired Batches */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t('invAdvWb.expiryList')}
                  </h4>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    {expiringBatches.length}
                  </span>
                </div>

                {expiringBatches.length === 0 ? (
                  <div className="p-2.5 rounded-lg border border-border/70 bg-muted/20 text-[11px] text-muted-foreground flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>{t('invAdvWb.noAlerts')}</span>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {expiringBatches.slice(0, 6).map((b) => {
                      const days = getBatchExpiryDays(b.expiry_date) ?? 0;
                      const iName = b.item_name || itemMap[b.item_id]?.name || b.item_id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => onEditBatch(b)}
                          className="w-full text-left px-2.5 py-2 rounded-lg border border-border/70 bg-background/80 hover:bg-muted/40 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground truncate">{iName}</p>
                            <p className="text-[10px] text-muted-foreground font-mono truncate">
                              {b.batch_no} · {b.expiry_date}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0',
                              days < 0
                                ? 'bg-rose-500/10 text-rose-600'
                                : 'bg-amber-500/10 text-amber-600'
                            )}
                          >
                            {days < 0
                              ? t('invAdvWb.daysExpired', { days: Math.abs(days) })
                              : t('invAdvWb.daysRemainingCount', { days })}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Low Stock Items Alert */}
              <div className="space-y-2 pt-2 border-t border-border/60">
                <div className="flex items-center justify-between">
                  <h4 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t('invAdvWb.lowStockList')}
                  </h4>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400">
                    {lowStockItems.length}
                  </span>
                </div>

                {lowStockItems.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground italic">{t('invAdvWb.noAlerts')}</p>
                ) : (
                  <div className="space-y-1.5">
                    {lowStockItems.slice(0, 6).map((item) => (
                      <div
                        key={item.id}
                        className="px-2.5 py-2 rounded-lg border border-border/70 bg-background/70 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">
                            {item.name}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {item.category || 'General'}
                          </p>
                        </div>
                        <span className="text-xs font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                          {formatQuantity(item.current_stock || 0, item.unit_name)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
