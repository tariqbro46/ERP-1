import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EnterpriseModal } from '../ui/EnterpriseModal';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  Mail,
  Package,
  Pencil,
  Printer,
  RotateCw,
  Search,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatCurrency, formatQuantity } from '../../lib/utils';
import { formatDate as formatReportDate } from '../../utils/dateUtils';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';
import {
  MovementConfigModal,
  MovementReportConfig,
} from './MovementConfigModal';

export interface MovementMatrixRow {
  id: string;
  name: string;
  subLabel?: string;
  unitName?: string;
  altUnitName?: string;
  altConversion?: number;
  primaryQty: number;
  primaryRate: number;
  primaryValue: number;
  secondaryQty: number;
  secondaryRate: number;
  secondaryValue: number;
  isGroupRow?: boolean;
  children?: MovementMatrixRow[];
}

export interface PartyTransactionRow {
  id: string;
  voucherId: string;
  voucherNo: string;
  vType: string;
  date: string;
  particulars: string;
  qty: number;
  unitName?: string;
  altUnitName?: string;
  altConversion?: number;
  totalValue: number;
  effectiveRate: number;
}

export type StockItemBucket =
  | 'suppliers'
  | 'transfers_in'
  | 'jobwork_in'
  | 'buyers'
  | 'transfers_out'
  | 'jobwork_out';

export interface StockItemPartyRow {
  id: string;
  name: string;
  bucket?: StockItemBucket;
  subLabel?: string;
  unitName?: string;
  altUnitName?: string;
  altConversion?: number;
  qty: number;
  basicRate: number;
  effectiveRate: number;
  value: number;
  transactions: PartyTransactionRow[];
}

export interface SelectorOption {
  id: string;
  name: string;
  subLabel?: string;
}

export type MovementWorkbenchFamily =
  | 'ledger'
  | 'group'
  | 'stock_item'
  | 'stock_group'
  | 'stock_category';

interface MovementAnalysisWorkbenchProps {
  family: MovementWorkbenchFamily;
  reportTitle: string;
  loading: boolean;
  dateFormat?: string;

  // Entity selection (highlighted & unselected by default for ledger, group, stock_item, stock_group)
  selectorOptions: SelectorOption[];
  selectedIds: string[];
  multiSelect?: boolean;
  onChangeSelectedIds: (next: string[]) => void;

  // Period & search
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  searchTerm: string;
  onSearchTermChange: (val: string) => void;

  // Matrix rows (for ledger, group, stock_group, stock_category)
  matrixRows: MovementMatrixRow[];
  expandedIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onOpenMatrixRow: (row: MovementMatrixRow) => void;

  // Stock item movement rows + drill-down
  inwardParties: StockItemPartyRow[];
  outwardParties: StockItemPartyRow[];
  selectedItemDrill?: { id: string; name: string } | null;
  onSelectItemDrill?: (next: { id: string; name: string } | null) => void;
  selectedPartyDrill: { side: 'inward' | 'outward'; party: StockItemPartyRow } | null;
  onSelectPartyDrill: (
    next: { side: 'inward' | 'outward'; party: StockItemPartyRow } | null
  ) => void;
  onConfirmOpenVoucher: (voucherId: string, mode: 'view' | 'edit') => void;

  // Configuration
  config: MovementReportConfig;
  onSaveConfig: (next: MovementReportConfig) => void;

  // Toolbar actions
  onBackToHub: () => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const MovementAnalysisWorkbench: React.FC<MovementAnalysisWorkbenchProps> = ({
  family,
  reportTitle,
  loading,
  dateFormat = 'dd-MM-yyyy',
  selectorOptions,
  selectedIds,
  multiSelect = false,
  onChangeSelectedIds,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  searchTerm,
  onSearchTermChange,
  matrixRows,
  expandedIds,
  onToggleExpand,
  onOpenMatrixRow,
  inwardParties,
  outwardParties,
  selectedItemDrill = null,
  onSelectItemDrill,
  selectedPartyDrill,
  onSelectPartyDrill,
  onConfirmOpenVoucher,
  config,
  onSaveConfig,
  onBackToHub,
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
  const selectorContainerRef = useRef<HTMLDivElement>(null);
  const selectorSearchRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);

  const [openMenu, setOpenMenu] = useState<'export' | 'actions' | null>(null);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [selectorSearch, setSelectorSearch] = useState('');
  const [configOpen, setConfigOpen] = useState(false);
  const [pendingConfirmTx, setPendingConfirmTx] = useState<PartyTransactionRow | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const needsSelection = true;
  const hasSelection = selectedIds.length > 0;

  const isLedgerOrGroup = family === 'ledger' || family === 'group';
  const isStockGroup = family === 'stock_group';
  const isStockCategory = family === 'stock_category';
  const isStockItem = family === 'stock_item';
  const isStockItemView = isStockItem || Boolean(selectedItemDrill);

  const configVariant: 'ledger_group' | 'stock_group' | 'stock_category' | 'stock_item' =
    isStockItemView
      ? 'stock_item'
      : isStockGroup
      ? 'stock_group'
      : isStockCategory
      ? 'stock_category'
      : 'ledger_group';

  const showInwardBlock =
    config.showSuppliers || config.showTransfersInwardProduction || config.showJobWorkTransferInward;
  const showOutwardBlock =
    config.showBuyers || config.showTransfersOutwardConsumption || config.showJobWorkTransferOutward;

  const inwardBuckets = useMemo(() => {
    const suppliers = config.showSuppliers
      ? inwardParties.filter((p) => !p.bucket || p.bucket === 'suppliers')
      : [];
    const transfersIn = config.showTransfersInwardProduction
      ? inwardParties.filter((p) => p.bucket === 'transfers_in')
      : [];
    const jobWorkIn = config.showJobWorkTransferInward
      ? inwardParties.filter((p) => p.bucket === 'jobwork_in')
      : [];
    return { suppliers, transfersIn, jobWorkIn };
  }, [
    inwardParties,
    config.showSuppliers,
    config.showTransfersInwardProduction,
    config.showJobWorkTransferInward,
  ]);

  const outwardBuckets = useMemo(() => {
    const buyers = config.showBuyers
      ? outwardParties.filter((p) => !p.bucket || p.bucket === 'buyers')
      : [];
    const transfersOut = config.showTransfersOutwardConsumption
      ? outwardParties.filter((p) => p.bucket === 'transfers_out')
      : [];
    const jobWorkOut = config.showJobWorkTransferOutward
      ? outwardParties.filter((p) => p.bucket === 'jobwork_out')
      : [];
    return { buyers, transfersOut, jobWorkOut };
  }, [
    outwardParties,
    config.showBuyers,
    config.showTransfersOutwardConsumption,
    config.showJobWorkTransferOutward,
  ]);

  const visibleInwardParties = useMemo(
    () => [...inwardBuckets.suppliers, ...inwardBuckets.transfersIn, ...inwardBuckets.jobWorkIn],
    [inwardBuckets]
  );
  const visibleOutwardParties = useMemo(
    () => [...outwardBuckets.buyers, ...outwardBuckets.transfersOut, ...outwardBuckets.jobWorkOut],
    [outwardBuckets]
  );

  const orderedStockItemNavRows = useMemo(
    () => [
      ...visibleInwardParties.map((party) => ({ side: 'inward' as const, party })),
      ...visibleOutwardParties.map((party) => ({ side: 'outward' as const, party })),
    ],
    [visibleInwardParties, visibleOutwardParties]
  );

  const stockItemValueColSpan =
    (config.showQuantity ? 1 : 0) + (config.showRates ? 2 : 0) + (config.showValue ? 1 : 0);
  const stockItemTotalCols = 1 + stockItemValueColSpan;

  // Filtered selector options
  const filteredSelectorOptions = useMemo(() => {
    const q = selectorSearch.trim().toLowerCase();
    if (!q) return selectorOptions;
    return selectorOptions.filter(
      (opt) =>
        opt.name.toLowerCase().includes(q) ||
        (opt.subLabel || '').toLowerCase().includes(q)
    );
  }, [selectorOptions, selectorSearch]);

  useEffect(() => {
    if (selectorOpen) {
      setTimeout(() => selectorSearchRef.current?.focus(), 20);
    } else {
      setSelectorSearch('');
    }
  }, [selectorOpen]);

  // Outside click handlers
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
    if (!selectorOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (selectorContainerRef.current && !selectorContainerRef.current.contains(e.target as Node)) {
        setSelectorOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [selectorOpen]);

  // Flatten matrix rows when expanded for rendering & keyboard nav
  const flatMatrixRows = useMemo(() => {
    const out: Array<{ row: MovementMatrixRow; depth: number }> = [];
    matrixRows.forEach((row) => {
      out.push({ row, depth: 0 });
      const isExpanded =
        (isStockGroup && config.reportFormat === 'detailed' && config.expandAllLevels) ||
        expandedIds.has(row.id);
      if (isExpanded && Array.isArray(row.children) && row.children.length > 0) {
        row.children.forEach((child) => {
          out.push({ row: child, depth: 1 });
        });
      }
    });
    return out;
  }, [config.expandAllLevels, config.reportFormat, expandedIds, isStockGroup, matrixRows]);

  // Stock Item drill-down transactions filtered by searchTerm
  const filteredPartyTransactions = useMemo(() => {
    if (!selectedPartyDrill) return [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return selectedPartyDrill.party.transactions;
    return selectedPartyDrill.party.transactions.filter(
      (tx) =>
        tx.particulars.toLowerCase().includes(q) ||
        tx.voucherNo.toLowerCase().includes(q) ||
        tx.date.toLowerCase().includes(q)
    );
  }, [searchTerm, selectedPartyDrill]);

  // Keyboard navigation
  const activeRowCount = selectedPartyDrill
    ? filteredPartyTransactions.length
    : isStockItemView
    ? orderedStockItemNavRows.length
    : flatMatrixRows.length;

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [
    family,
    selectedIds.join(','),
    startDate,
    endDate,
    searchTerm,
    selectedItemDrill?.id,
    selectedPartyDrill?.party.id,
  ]);

  useEffect(() => {
    if (!hasNavigated) return;
    rowRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, hasNavigated]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        configOpen ||
        pendingConfirmTx ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"], [data-segmented-date="true"]')) {
        return;
      }

      if (e.key === 'F12') {
        e.preventDefault();
        setOpenMenu(null);
        setSelectorOpen(false);
        setConfigOpen(true);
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
        if (selectorOpen) {
          e.preventDefault();
          setSelectorOpen(false);
          return;
        }
        if (searchTerm) {
          e.preventDefault();
          onSearchTermChange('');
          setSelectedIndex(0);
          setHasNavigated(false);
          searchInputRef.current?.focus();
          return;
        }
        if (selectedPartyDrill) {
          e.preventDefault();
          onSelectPartyDrill(null);
          return;
        }
        if (selectedItemDrill && onSelectItemDrill) {
          e.preventDefault();
          onSelectItemDrill(null);
          return;
        }
        if (hasNavigated || document.activeElement === searchInputRef.current) {
          setHasNavigated(false);
          searchInputRef.current?.blur();
        }
        return;
      }

      if (selectorOpen || activeRowCount === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < activeRowCount ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : activeRowCount - 1));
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
        if (selectedPartyDrill) {
          const tx = filteredPartyTransactions[selectedIndex];
          if (tx) setPendingConfirmTx(tx);
        } else if (isStockItemView) {
          const itemNav = orderedStockItemNavRows[selectedIndex];
          if (itemNav) onSelectPartyDrill(itemNav);
        } else {
          const entry = flatMatrixRows[selectedIndex];
          if (entry) onOpenMatrixRow(entry.row);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeRowCount,
    configOpen,
    filteredPartyTransactions,
    flatMatrixRows,
    hasNavigated,
    isStockItemView,
    onOpenMatrixRow,
    onSearchTermChange,
    onSelectItemDrill,
    onSelectPartyDrill,
    openMenu,
    orderedStockItemNavRows,
    pendingConfirmTx,
    searchTerm,
    selectedIndex,
    selectedItemDrill,
    selectedPartyDrill,
    selectorOpen,
  ]);

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowOpen = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) return;
      if (allowOpen && hasNavigated && activeRowCount > 0) return;
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [activeRowCount, hasNavigated]
  );

  // Selector display text & icons
  const selectorPlaceholder =
    family === 'ledger'
      ? t('movementRep.selectLedgerPlaceholder')
      : family === 'group'
      ? t('movementRep.selectGroupPlaceholder')
      : family === 'stock_group'
      ? t('movementRep.selectStockGroupPlaceholder')
      : family === 'stock_category'
      ? t('movementRep.selectStockCategoryPlaceholder')
      : t('movementRep.selectItemPlaceholder');

  const selectorButtonLabel = useMemo(() => {
    if (selectedIds.length === 0) return selectorPlaceholder;
    if (selectedIds.length === 1) {
      return selectorOptions.find((o) => o.id === selectedIds[0])?.name || selectorPlaceholder;
    }
    return family === 'stock_category'
      ? t('movementRep.categoriesSelectedCount', { count: selectedIds.length })
      : t('movementRep.groupsSelectedCount', { count: selectedIds.length });
  }, [family, selectedIds, selectorOptions, selectorPlaceholder, t]);

  const SelectorIcon =
    family === 'ledger'
      ? BookOpen
      : family === 'group'
      ? FolderOpen
      : family === 'stock_group'
      ? Layers
      : family === 'stock_category'
      ? Tag
      : Package;

  // Sub-column visibility for Matrix tables (ledger, group, stock_group, stock_category)
  const subColCountPerSide =
    (config.showQuantity ? 1 : 0) +
    (config.showEffectiveRate ? 1 : 0) +
    (config.showValue ? 1 : 0);
  const showPrimarySection = config.showPrimarySide && subColCountPerSide > 0;
  const showSecondarySection = config.showSecondarySide && subColCountPerSide > 0;

  const primarySectionTitle = isLedgerOrGroup ? t('movementRep.purchases') : t('movementRep.inward');
  const secondarySectionTitle = isLedgerOrGroup ? t('movementRep.sales') : t('movementRep.outward');

  // Grand Totals for Matrix table (top-level rows only so children are not double-counted!)
  const matrixTotals = useMemo(
    () =>
      matrixRows.reduce(
        (acc, r) => ({
          primaryQty: acc.primaryQty + (Number(r.primaryQty) || 0),
          primaryValue: acc.primaryValue + (Number(r.primaryValue) || 0),
          secondaryQty: acc.secondaryQty + (Number(r.secondaryQty) || 0),
          secondaryValue: acc.secondaryValue + (Number(r.secondaryValue) || 0),
        }),
        { primaryQty: 0, primaryValue: 0, secondaryQty: 0, secondaryValue: 0 }
      ),
    [matrixRows]
  );

  // Section Totals for Stock Item Movement
  const inwardTotals = useMemo(() => {
    const qty = visibleInwardParties.reduce((s, p) => s + p.qty, 0);
    const val = visibleInwardParties.reduce((s, p) => s + p.value, 0);
    return { qty, val, effRate: qty > 0 ? val / qty : 0 };
  }, [visibleInwardParties]);

  const outwardTotals = useMemo(() => {
    const qty = visibleOutwardParties.reduce((s, p) => s + p.qty, 0);
    const val = visibleOutwardParties.reduce((s, p) => s + p.value, 0);
    return { qty, val, effRate: qty > 0 ? val / qty : 0 };
  }, [visibleOutwardParties]);

  // Helper for rendering quantity + optional alternate unit
  const renderQtyCell = (qty: number, unitName?: string, altUnitName?: string, altConversion?: number) => {
    const primary = `${formatQuantity(qty, unitName)}${unitName ? ` ${unitName}` : ''}`;
    const showAlt = config.showAlternateUnits && altUnitName && altConversion && altConversion > 0;
    return (
      <div className="flex flex-col items-end leading-tight">
        <span>{primary}</span>
        {showAlt && (
          <span className="text-[10px] text-muted-foreground font-normal">
            {formatQuantity(qty * altConversion, altUnitName)} {altUnitName}
          </span>
        )}
      </div>
    );
  };

  // Empty selection prompt helper
  const renderSelectionPrompt = () => {
    const title =
      family === 'ledger'
        ? t('movementRep.selectLedgerPromptTitle')
        : family === 'group'
        ? t('movementRep.selectGroupPromptTitle')
        : family === 'stock_group'
        ? t('movementRep.selectStockGroupPromptTitle')
        : family === 'stock_category'
        ? t('movementRep.selectStockCategoryPromptTitle')
        : t('movementRep.selectItemPromptTitle');
    const desc =
      family === 'ledger'
        ? t('movementRep.selectLedgerPromptDesc')
        : family === 'group'
        ? t('movementRep.selectGroupPromptDesc')
        : family === 'stock_group'
        ? t('movementRep.selectStockGroupPromptDesc')
        : family === 'stock_category'
        ? t('movementRep.selectStockCategoryPromptDesc')
        : t('movementRep.selectItemPromptDesc');

    return (
      <div className="bg-card border border-border rounded-xl shadow-xs flex-1 min-h-0 flex flex-col items-center justify-center p-8 text-center">
        <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center mb-3">
          <SelectorIcon className="w-6 h-6 text-primary" />
        </div>
        <p className="text-sm font-bold text-foreground mb-1">{title}</p>
        <p className="text-xs text-muted-foreground max-w-md mb-4">{desc}</p>
        <button
          type="button"
          onClick={() => setSelectorOpen(true)}
          className="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold flex items-center gap-2 shadow-xs cursor-pointer transition-colors"
        >
          <SelectorIcon className="w-3.5 h-3.5" />
          <span>{selectorPlaceholder}</span>
        </button>
      </div>
    );
  };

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
            <button
              type="button"
              onClick={() => {
                if (selectedPartyDrill) onSelectPartyDrill(null);
                else if (selectedItemDrill && onSelectItemDrill) onSelectItemDrill(null);
                else onBackToHub();
              }}
              className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              title={
                selectedPartyDrill
                  ? t('movementRep.backToItemMovement')
                  : selectedItemDrill
                  ? t('movementRep.backToCategoryMovement')
                  : t('movementHub.backToHub')
              }
            >
              <ArrowLeft className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="hidden sm:inline">
                {selectedPartyDrill
                  ? t('movementRep.backToItemMovement')
                  : selectedItemDrill
                  ? t('movementRep.backToCategoryMovement')
                  : t('movementHub.backToHub')}
              </span>
            </button>

            <span className="text-xs font-bold text-foreground truncate max-w-[190px] hidden 2xl:inline shrink-0 px-1">
              {selectedItemDrill ? selectedItemDrill.name : reportTitle}
            </span>

            {/* Highlighted Entity Selector (Ledger / Group(s) / Stock Item / Stock Group / Stock Category) */}
            {needsSelection && !selectedPartyDrill && !selectedItemDrill && (
              <div className="relative w-52 sm:w-60 shrink-0" ref={selectorContainerRef}>
                <button
                  type="button"
                  onClick={() => setSelectorOpen((p) => !p)}
                  className={cn(
                    'w-full h-8 bg-background border rounded-lg pl-8 pr-7 text-xs font-semibold text-left outline-none flex items-center justify-between cursor-pointer truncate transition-all',
                    selectedIds.length === 0
                      ? 'ring-2 ring-primary/50 border-primary bg-primary/5 text-primary'
                      : 'border-border text-foreground hover:border-primary/60'
                  )}
                  aria-expanded={selectorOpen}
                >
                  <SelectorIcon
                    className={cn(
                      'w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none',
                      selectedIds.length === 0 ? 'text-primary' : 'text-muted-foreground'
                    )}
                  />
                  <span className="truncate">{selectorButtonLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                </button>

                {selectorOpen && (
                  <div className="absolute left-0 mt-1.5 w-72 sm:w-80 bg-card border border-border rounded-xl shadow-xl z-50 overflow-hidden flex flex-col max-h-80">
                    <div className="p-2 border-b border-border bg-muted/30 flex items-center gap-1.5">
                      <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0 ml-1" />
                      <input
                        ref={selectorSearchRef}
                        type="text"
                        value={selectorSearch}
                        onChange={(e) => setSelectorSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setSelectorOpen(false);
                          } else if (e.key === 'Enter' && filteredSelectorOptions.length > 0 && !multiSelect) {
                            e.preventDefault();
                            onChangeSelectedIds([filteredSelectorOptions[0].id]);
                            setSelectorOpen(false);
                          }
                        }}
                        placeholder={
                          family === 'ledger'
                            ? t('movementRep.searchLedgerPlaceholder')
                            : family === 'group'
                            ? t('movementRep.searchGroupPlaceholder')
                            : family === 'stock_category'
                            ? t('movementRep.searchCategoryPlaceholder')
                            : t('movementRep.searchItemsPlaceholder')
                        }
                        className="flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground outline-none py-1"
                      />
                      {selectedIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onChangeSelectedIds([])}
                          className="text-[10px] font-semibold text-rose-600 hover:underline px-1.5 cursor-pointer shrink-0"
                        >
                          {t('movementRep.clearSelection')}
                        </button>
                      )}
                    </div>

                    {multiSelect && (
                      <div className="px-3 py-1.5 bg-muted/20 border-b border-border/60 text-[10px] text-muted-foreground">
                        {t('movementRep.multiSelectTip')}
                      </div>
                    )}

                    <div className="overflow-y-auto flex-1 divide-y divide-border/50">
                      {filteredSelectorOptions.length > 0 ? (
                        filteredSelectorOptions.map((opt) => {
                          const isChecked = selectedIds.includes(opt.id);
                          return (
                            <div
                              key={opt.id}
                              onClick={() => {
                                onChangeSelectedIds([opt.id]);
                                setSelectorOpen(false);
                              }}
                              className={cn(
                                'px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors',
                                isChecked
                                  ? 'bg-primary/10 text-primary font-semibold'
                                  : 'hover:bg-muted/60 text-foreground'
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {multiSelect && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isChecked) {
                                        onChangeSelectedIds(selectedIds.filter((id) => id !== opt.id));
                                      } else {
                                        onChangeSelectedIds([...selectedIds, opt.id]);
                                      }
                                    }}
                                    className={cn(
                                      'w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer',
                                      isChecked
                                        ? 'bg-primary border-primary text-primary-foreground'
                                        : 'border-border bg-background hover:border-primary'
                                    )}
                                  >
                                    {isChecked && <Check className="w-3 h-3" />}
                                  </button>
                                )}
                                <div className="min-w-0">
                                  <div className="truncate">{opt.name}</div>
                                  {opt.subLabel && (
                                    <div className="text-[10px] text-muted-foreground font-normal truncate">
                                      {opt.subLabel}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {!multiSelect && isChecked && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                            </div>
                          );
                        })
                      ) : (
                        <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                          {t('wb.noMatchingAccounts')}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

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

            <div className="relative flex-1 min-w-[140px]">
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
                placeholder={
                  selectedPartyDrill
                    ? t('movementRep.searchPartyPlaceholder')
                    : isStockItemView
                    ? t('movementRep.searchLedgerPlaceholder')
                    : t('movementRep.searchItemsPlaceholder')
                }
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
                disabled={loading || !hasSelection}
                className="h-8 px-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-colors text-[11px] font-semibold flex items-center gap-1 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'export'}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{t('wb.exportMenu')}</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {openMenu === 'export' && (
                <div className="absolute right-0 mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onPrint();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer"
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
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer"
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
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer"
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
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t('wb.exportExcel')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Configure (Opens full MovementConfigModal, F12 shortcut) */}
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                setConfigOpen(true);
              }}
              className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              title="F12"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
              <span>{t('wb.configureMenu')}</span>
            </button>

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
                    onClick={() => {
                      setOpenMenu(null);
                      onRefresh();
                    }}
                    disabled={loading}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCw className={cn('w-3.5 h-3.5 text-muted-foreground', loading && 'animate-spin text-primary')} />
                    <span>{t('wb.refresh')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onResetFilters();
                    }}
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

      {/* Main Content Viewport */}
      <div id="movement-analysis-report" className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col overflow-hidden">
        {loading ? (
          <div className="flex-1 min-h-0 bg-card border border-border rounded-xl p-4 shadow-xs overflow-auto">
            <SkeletonLoader type="table" pageKey="inventory" isFullPage={false} />
          </div>
        ) : !hasSelection ? (
          renderSelectionPrompt()
        ) : isStockItemView && selectedPartyDrill ? (
          /* STOCK ITEM DRILL-DOWN 1: Party Period Transactions */
          <div className="flex-1 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden">
            <div className="flex-none px-4 py-2.5 bg-muted/40 border-b border-border flex items-center justify-between gap-3">
              <div className="text-xs font-semibold text-foreground truncate">
                {selectedPartyDrill.party.name}{' '}
                <span className="text-muted-foreground font-normal">
                  · {selectedPartyDrill.side === 'inward' ? t('movementRep.inward') : t('movementRep.outward')} ·{' '}
                  {t('movementRep.partyTransactionsTitle')}
                </span>
              </div>
              <div className="text-[11px] font-mono text-muted-foreground shrink-0">
                {t('movementHub.subTxnsCount', { count: filteredPartyTransactions.length })}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-x-auto flex flex-col">
              <div className="flex-1 min-h-0 flex flex-col min-w-[700px]">
                <div className="flex-1 min-h-0 overflow-y-auto">
                  <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                    <colgroup>
                      <col className="w-[130px]" />
                      <col />
                      <col className="w-[140px]" />
                      <col className="w-[150px]" />
                      <col className="w-[140px]" />
                    </colgroup>
                    <thead className="sticky top-0 z-20 bg-muted">
                      <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-2.5 bg-muted border-b border-r border-border align-middle">
                          {t('movementRep.date')}
                        </th>
                        <th className="px-4 py-2.5 bg-muted border-b border-r border-border align-middle">
                          {t('movementRep.particulars')}
                        </th>
                        <th className="px-4 py-2.5 text-right bg-muted border-b border-r border-border align-middle">
                          {t('movementRep.quantity')}
                        </th>
                        <th className="px-4 py-2.5 text-right bg-muted border-b border-r border-border align-middle">
                          {t('movementRep.totalValue')}
                        </th>
                        <th className="px-4 py-2.5 text-right bg-muted border-b border-border align-middle">
                          {t('movementRep.effectiveRate')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 text-xs">
                      {filteredPartyTransactions.length > 0 ? (
                        filteredPartyTransactions.map((tx, idx) => {
                          const isSelected = hasNavigated && selectedIndex === idx;
                          const isStripe = config.enableStripeView && idx % 2 !== 0;
                          return (
                            <tr
                              key={tx.id}
                              ref={(el) => {
                                rowRefs.current[idx] = el;
                              }}
                              onMouseEnter={() => setSelectedIndex(idx)}
                              onClick={() => setPendingConfirmTx(tx)}
                              className={cn(
                                'transition-colors cursor-pointer group',
                                isSelected
                                  ? 'bg-primary/10 hover:bg-primary/15'
                                  : isStripe
                                  ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                  : 'hover:bg-muted/40'
                              )}
                            >
                              <td className="px-4 py-2.5 font-mono text-muted-foreground border-r border-border/30 align-middle whitespace-nowrap">
                                {formatReportDate(tx.date, dateFormat)}
                              </td>
                              <td className="px-4 py-2.5 font-medium text-foreground group-hover:text-primary border-r border-border/30 align-middle">
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <span className="truncate">{tx.particulars}</span>
                                  {tx.voucherNo && (
                                    <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                                      #{tx.voucherNo}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-foreground border-r border-border/30 align-middle">
                                {renderQtyCell(tx.qty, tx.unitName, tx.altUnitName, tx.altConversion)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-foreground border-r border-border/30 align-middle">
                                {formatCurrency(tx.totalValue)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-muted-foreground align-middle">
                                {formatCurrency(tx.effectiveRate)}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={5} className="px-6 py-12 text-center text-xs text-muted-foreground align-middle">
                            {t('invWb.noMovementPeriod')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pinned Total Row */}
                {(() => {
                  const totQty = filteredPartyTransactions.reduce((s, r) => s + r.qty, 0);
                  const totVal = filteredPartyTransactions.reduce((s, r) => s + r.totalValue, 0);
                  const effRate = totQty > 0 ? totVal / totQty : 0;
                  const unitName = selectedPartyDrill.party.unitName;
                  return (
                    <div className="flex-none mt-auto bg-muted border-t-2 border-border shadow-[0_-2px_6px_rgba(0,0,0,0.06)]">
                      <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                        <colgroup>
                          <col className="w-[130px]" />
                          <col />
                          <col className="w-[140px]" />
                          <col className="w-[150px]" />
                          <col className="w-[140px]" />
                        </colgroup>
                        <tfoot className="font-bold text-xs">
                          <tr>
                            <td colSpan={2} className="px-4 py-2.5 uppercase text-[11px] tracking-wider border-r border-border align-middle">
                              {t('movementRep.total')}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums border-r border-border align-middle">
                              {formatQuantity(totQty, unitName)}
                              {unitName ? ` ${unitName}` : ''}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-primary border-r border-border align-middle">
                              {formatCurrency(totVal)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-muted-foreground align-middle">
                              {formatCurrency(effRate)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        ) : isStockItemView ? (
          /* STOCK ITEM MOVEMENT REPORT: Movement Inward (Suppliers) + Movement Outward (Buyers) */
          <div className="flex-1 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden">
            {selectedItemDrill && (
              <div className="flex-none px-4 py-2 bg-muted/40 border-b border-border flex items-center justify-between gap-3">
                <div className="text-xs font-semibold text-foreground truncate">
                  {selectedItemDrill.name}{' '}
                  <span className="text-muted-foreground font-normal">
                    · {t('movementHub.rep.stockItemMovement')}
                  </span>
                </div>
              </div>
            )}
            <div className="flex-1 min-h-0 overflow-x-auto flex flex-col">
              <div className="flex-1 min-h-0 flex flex-col min-w-[640px]">
                <div className="flex-1 min-h-0 overflow-y-auto">
                  <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                    <colgroup>
                      <col />
                      {config.showQuantity && <col className="w-[130px]" />}
                      {config.showRates && <col className="w-[130px]" />}
                      {config.showRates && <col className="w-[130px]" />}
                      {config.showValue && <col className="w-[150px]" />}
                    </colgroup>
                    <thead className="sticky top-0 z-20 bg-muted">
                      <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <th
                          rowSpan={stockItemValueColSpan > 0 ? 2 : 1}
                          className="px-4 py-2 bg-muted border-b border-r border-border align-middle"
                        >
                          {t('movementRep.particulars')}
                        </th>
                        {stockItemValueColSpan > 0 && (
                          <th
                            colSpan={stockItemValueColSpan}
                            className="px-4 py-1.5 text-center bg-primary/10 text-primary border-b border-border align-middle"
                          >
                            {t('movementRep.movementValues')}
                          </th>
                        )}
                      </tr>
                      {stockItemValueColSpan > 0 && (
                        <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          {config.showQuantity && (
                            <th className="px-3 py-1.5 text-right bg-muted border-b border-r border-border align-middle">
                              {t('movementRep.quantity')}
                            </th>
                          )}
                          {config.showRates && (
                            <th className="px-3 py-1.5 text-right bg-muted border-b border-r border-border align-middle">
                              {t('movementRep.basicRate')}
                            </th>
                          )}
                          {config.showRates && (
                            <th className="px-3 py-1.5 text-right bg-muted border-b border-r border-border align-middle">
                              {t('movementRep.effectiveRate')}
                            </th>
                          )}
                          {config.showValue && (
                            <th className="px-4 py-1.5 text-right bg-muted border-b border-border align-middle">
                              {t('movementRep.value')}
                            </th>
                          )}
                        </tr>
                      )}
                    </thead>

                    <tbody className="divide-y divide-border/50 text-xs">
                      {!showInwardBlock && !showOutwardBlock ? (
                        <tr>
                          <td colSpan={stockItemTotalCols} className="px-6 py-12 text-center text-xs text-muted-foreground align-middle">
                            {t('invWb.noMovementPeriod')}
                          </td>
                        </tr>
                      ) : (
                        (() => {
                          let navCursor = 0;
                          const renderPartyBucket = (
                            side: 'inward' | 'outward',
                            heading: string,
                            emptyMsg: string,
                            parties: StockItemPartyRow[]
                          ) => {
                            const isIn = side === 'inward';
                            const headerBg = isIn
                              ? 'bg-emerald-500/10 border-y border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/10 border-y border-rose-500/20 text-rose-700 dark:text-rose-300';
                            const valColor = isIn
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400';

                            return (
                              <>
                                <tr className={headerBg}>
                                  <td
                                    colSpan={stockItemTotalCols}
                                    className="px-4 py-2 font-bold uppercase text-[11px] tracking-wider align-middle"
                                  >
                                    {heading}
                                  </td>
                                </tr>
                                {parties.length > 0 ? (
                                  parties.map((party, idx) => {
                                    const flatIdx = navCursor++;
                                    const isSelected = hasNavigated && selectedIndex === flatIdx;
                                    const isStripe = config.enableStripeView && idx % 2 !== 0;
                                    return (
                                      <tr
                                        key={`${side}:${party.bucket || 'default'}:${party.id}`}
                                        ref={(el) => {
                                          rowRefs.current[flatIdx] = el;
                                        }}
                                        onMouseEnter={() => setSelectedIndex(flatIdx)}
                                        onClick={() => onSelectPartyDrill({ side, party })}
                                        className={cn(
                                          'transition-colors cursor-pointer group',
                                          isSelected
                                            ? 'bg-primary/10 hover:bg-primary/15'
                                            : isStripe
                                            ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                            : 'hover:bg-muted/40'
                                        )}
                                      >
                                        <td className="px-4 py-2.5 pl-6 font-medium text-foreground group-hover:text-primary border-r border-border/30 align-middle">
                                          <div className="flex items-center justify-between gap-2 min-w-0">
                                            <span className="truncate">{party.name}</span>
                                            {party.subLabel && (
                                              <span className="text-[10px] text-muted-foreground shrink-0 font-normal">
                                                {party.subLabel}
                                              </span>
                                            )}
                                          </div>
                                        </td>
                                        {config.showQuantity && (
                                          <td className={cn('px-3 py-2.5 text-right font-mono tabular-nums border-r border-border/30 align-middle', valColor)}>
                                            {renderQtyCell(party.qty, party.unitName, party.altUnitName, party.altConversion)}
                                          </td>
                                        )}
                                        {config.showRates && (
                                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground border-r border-border/30 align-middle">
                                            {formatCurrency(party.basicRate)}
                                          </td>
                                        )}
                                        {config.showRates && (
                                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground border-r border-border/30 align-middle">
                                            {formatCurrency(party.effectiveRate)}
                                          </td>
                                        )}
                                        {config.showValue && (
                                          <td className={cn('px-4 py-2.5 text-right font-mono tabular-nums font-bold align-middle', valColor)}>
                                            {formatCurrency(party.value)}
                                          </td>
                                        )}
                                      </tr>
                                    );
                                  })
                                ) : (
                                  <tr>
                                    <td colSpan={stockItemTotalCols} className="px-6 py-3 text-center text-xs text-muted-foreground align-middle">
                                      {emptyMsg}
                                    </td>
                                  </tr>
                                )}
                              </>
                            );
                          };

                          return (
                            <>
                              {config.showSuppliers &&
                                renderPartyBucket(
                                  'inward',
                                  t('movementRep.movementInwardSuppliers'),
                                  t('movementRep.noInwardSuppliers'),
                                  inwardBuckets.suppliers
                                )}
                              {config.showTransfersInwardProduction &&
                                renderPartyBucket(
                                  'inward',
                                  t('movementRep.transfersInwardProduction'),
                                  t('movementRep.noTransfersInward'),
                                  inwardBuckets.transfersIn
                                )}
                              {config.showJobWorkTransferInward &&
                                renderPartyBucket(
                                  'inward',
                                  t('movementRep.jobWorkTransferInward'),
                                  t('movementRep.noJobWorkInward'),
                                  inwardBuckets.jobWorkIn
                                )}
                              {config.showBuyers &&
                                renderPartyBucket(
                                  'outward',
                                  t('movementRep.movementOutwardBuyers'),
                                  t('movementRep.noOutwardBuyers'),
                                  outwardBuckets.buyers
                                )}
                              {config.showTransfersOutwardConsumption &&
                                renderPartyBucket(
                                  'outward',
                                  t('movementRep.transfersOutwardConsumption'),
                                  t('movementRep.noTransfersOutward'),
                                  outwardBuckets.transfersOut
                                )}
                              {config.showJobWorkTransferOutward &&
                                renderPartyBucket(
                                  'outward',
                                  t('movementRep.jobWorkTransferOutward'),
                                  t('movementRep.noJobWorkOutward'),
                                  outwardBuckets.jobWorkOut
                                )}
                            </>
                          );
                        })()
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pinned Bottom Totals Bar for Stock Item Movement */}
                {(showInwardBlock || showOutwardBlock) && (
                  <div className="flex-none mt-auto bg-muted border-t-2 border-border shadow-[0_-2px_6px_rgba(0,0,0,0.06)]">
                    <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                      <colgroup>
                        <col />
                        {config.showQuantity && <col className="w-[130px]" />}
                        {config.showRates && <col className="w-[130px]" />}
                        {config.showRates && <col className="w-[130px]" />}
                        {config.showValue && <col className="w-[150px]" />}
                      </colgroup>
                      <tfoot className="font-bold text-xs divide-y divide-border/70">
                        {showInwardBlock && (
                          <tr className="bg-emerald-500/8">
                            <td className="px-4 py-2 uppercase text-[11px] tracking-wider text-emerald-700 dark:text-emerald-300 border-r border-border align-middle">
                              {t('movementRep.total')} ({t('movementRep.inward')})
                            </td>
                            {config.showQuantity && (
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-300 border-r border-border align-middle">
                                {formatQuantity(inwardTotals.qty, visibleInwardParties[0]?.unitName)}
                                {visibleInwardParties[0]?.unitName ? ` ${visibleInwardParties[0]?.unitName}` : ''}
                              </td>
                            )}
                            {config.showRates && (
                              <td className="px-3 py-2 text-right text-muted-foreground border-r border-border align-middle">
                                —
                              </td>
                            )}
                            {config.showRates && (
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-300 border-r border-border align-middle">
                                {formatCurrency(inwardTotals.effRate)}
                              </td>
                            )}
                            {config.showValue && (
                              <td className="px-4 py-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-300 align-middle">
                                {formatCurrency(inwardTotals.val)}
                              </td>
                            )}
                          </tr>
                        )}
                        {showOutwardBlock && (
                          <tr className="bg-rose-500/8">
                            <td className="px-4 py-2 uppercase text-[11px] tracking-wider text-rose-700 dark:text-rose-300 border-r border-border align-middle">
                              {t('movementRep.total')} ({t('movementRep.outward')})
                            </td>
                            {config.showQuantity && (
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700 dark:text-rose-300 border-r border-border align-middle">
                                {formatQuantity(outwardTotals.qty, visibleOutwardParties[0]?.unitName)}
                                {visibleOutwardParties[0]?.unitName ? ` ${visibleOutwardParties[0]?.unitName}` : ''}
                              </td>
                            )}
                            {config.showRates && (
                              <td className="px-3 py-2 text-right text-muted-foreground border-r border-border align-middle">
                                —
                              </td>
                            )}
                            {config.showRates && (
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700 dark:text-rose-300 border-r border-border align-middle">
                                {formatCurrency(outwardTotals.effRate)}
                              </td>
                            )}
                            {config.showValue && (
                              <td className="px-4 py-2 text-right font-mono tabular-nums text-rose-700 dark:text-rose-300 align-middle">
                                {formatCurrency(outwardTotals.val)}
                              </td>
                            )}
                          </tr>
                        )}
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* MATRIX REPORT: Ledger, Group, Stock Group, or Stock Category Movement Analysis */
          <div className="flex-1 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-x-auto flex flex-col">
              <div
                className={cn(
                  'flex-1 min-h-0 flex flex-col',
                  showPrimarySection && showSecondarySection ? 'min-w-[820px]' : 'min-w-[560px]'
                )}
              >
                <div className="flex-1 min-h-0 overflow-y-auto">
                  <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                    <colgroup>
                      <col />
                      {showPrimarySection && config.showQuantity && <col className="w-[115px]" />}
                      {showPrimarySection && config.showEffectiveRate && <col className="w-[110px]" />}
                      {showPrimarySection && config.showValue && <col className="w-[130px]" />}
                      {showSecondarySection && config.showQuantity && <col className="w-[115px]" />}
                      {showSecondarySection && config.showEffectiveRate && <col className="w-[110px]" />}
                      {showSecondarySection && config.showValue && <col className="w-[130px]" />}
                    </colgroup>
                    <thead className="sticky top-0 z-20 bg-muted">
                      <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <th
                          rowSpan={showPrimarySection || showSecondarySection ? 2 : 1}
                          className="px-4 py-2 bg-muted border-b border-r border-border align-middle"
                        >
                          {t('movementRep.particulars')}
                        </th>
                        {showPrimarySection && (
                          <th
                            colSpan={subColCountPerSide}
                            className="px-4 py-1.5 text-center bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-b border-r border-border align-middle"
                          >
                            {primarySectionTitle}
                          </th>
                        )}
                        {showSecondarySection && (
                          <th
                            colSpan={subColCountPerSide}
                            className="px-4 py-1.5 text-center bg-rose-500/10 text-rose-700 dark:text-rose-300 border-b border-border align-middle"
                          >
                            {secondarySectionTitle}
                          </th>
                        )}
                      </tr>
                      {(showPrimarySection || showSecondarySection) && (
                        <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          {showPrimarySection && config.showQuantity && (
                            <th className="px-3 py-1.5 text-right bg-emerald-500/5 border-b border-border align-middle">
                              {t('movementRep.quantity')}
                            </th>
                          )}
                          {showPrimarySection && config.showEffectiveRate && (
                            <th className="px-3 py-1.5 text-right bg-emerald-500/5 border-b border-border align-middle">
                              {t('movementRep.effRate')}
                            </th>
                          )}
                          {showPrimarySection && config.showValue && (
                            <th className="px-3 py-1.5 text-right bg-emerald-500/5 border-b border-r border-border align-middle">
                              {t('movementRep.value')}
                            </th>
                          )}
                          {showSecondarySection && config.showQuantity && (
                            <th className="px-3 py-1.5 text-right bg-rose-500/5 border-b border-border align-middle">
                              {t('movementRep.quantity')}
                            </th>
                          )}
                          {showSecondarySection && config.showEffectiveRate && (
                            <th className="px-3 py-1.5 text-right bg-rose-500/5 border-b border-border align-middle">
                              {t('movementRep.effRate')}
                            </th>
                          )}
                          {showSecondarySection && config.showValue && (
                            <th className="px-3 py-1.5 text-right bg-rose-500/5 border-b border-border align-middle">
                              {t('movementRep.value')}
                            </th>
                          )}
                        </tr>
                      )}
                    </thead>

                    <tbody className="divide-y divide-border/50 text-xs">
                      {flatMatrixRows.length > 0 ? (
                        flatMatrixRows.map(({ row, depth }, idx) => {
                          const isSelected = hasNavigated && selectedIndex === idx;
                          const isStripe = config.enableStripeView && idx % 2 !== 0;
                          const hasChildren = Array.isArray(row.children) && row.children.length > 0;
                          const isExpanded =
                            (isStockGroup && config.reportFormat === 'detailed' && config.expandAllLevels) ||
                            expandedIds.has(row.id);

                          return (
                            <tr
                              key={`${depth}:${row.id}:${idx}`}
                              ref={(el) => {
                                rowRefs.current[idx] = el;
                              }}
                              onMouseEnter={() => setSelectedIndex(idx)}
                              onClick={() => {
                                if (hasChildren && !(isStockGroup && config.reportFormat === 'detailed' && config.expandAllLevels)) {
                                  onToggleExpand(row.id);
                                } else {
                                  onOpenMatrixRow(row);
                                }
                              }}
                              className={cn(
                                'transition-colors cursor-pointer group',
                                depth > 0 && 'bg-muted/20',
                                isSelected
                                  ? 'bg-primary/10 hover:bg-primary/15'
                                  : isStripe
                                  ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                  : 'hover:bg-muted/40'
                              )}
                            >
                              <td
                                className={cn(
                                  'px-4 py-2.5 border-r border-border/30 align-middle',
                                  depth > 0 ? 'pl-9 font-normal text-muted-foreground' : 'font-medium text-foreground group-hover:text-primary'
                                )}
                              >
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    {hasChildren && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onToggleExpand(row.id);
                                        }}
                                        className="p-0.5 rounded hover:bg-muted text-muted-foreground shrink-0 cursor-pointer"
                                      >
                                        {isExpanded ? (
                                          <ChevronDown className="w-3.5 h-3.5" />
                                        ) : (
                                          <ChevronRight className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    )}
                                    <span className="truncate">{row.name}</span>
                                  </div>
                                  {row.subLabel && (
                                    <span className="text-[10px] text-muted-foreground shrink-0 font-normal">
                                      {row.subLabel}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {showPrimarySection && config.showQuantity && (
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 align-middle">
                                  {renderQtyCell(row.primaryQty, row.unitName, row.altUnitName, row.altConversion)}
                                </td>
                              )}
                              {showPrimarySection && config.showEffectiveRate && (
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground align-middle">
                                  {formatCurrency(row.primaryRate)}
                                </td>
                              )}
                              {showPrimarySection && config.showValue && (
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 border-r border-border/30 align-middle">
                                  {formatCurrency(row.primaryValue)}
                                </td>
                              )}

                              {showSecondarySection && config.showQuantity && (
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 align-middle">
                                  {renderQtyCell(row.secondaryQty, row.unitName, row.altUnitName, row.altConversion)}
                                </td>
                              )}
                              {showSecondarySection && config.showEffectiveRate && (
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground align-middle">
                                  {formatCurrency(row.secondaryRate)}
                                </td>
                              )}
                              {showSecondarySection && config.showValue && (
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400 align-middle">
                                  {formatCurrency(row.secondaryValue)}
                                </td>
                              )}
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td
                            colSpan={1 + (showPrimarySection ? subColCountPerSide : 0) + (showSecondarySection ? subColCountPerSide : 0)}
                            className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                          >
                            {t('invWb.noMovementPeriod')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pinned Grand Total */}
                <div className="flex-none mt-auto bg-muted border-t-2 border-border shadow-[0_-2px_6px_rgba(0,0,0,0.06)]">
                  <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                    <colgroup>
                      <col />
                      {showPrimarySection && config.showQuantity && <col className="w-[115px]" />}
                      {showPrimarySection && config.showEffectiveRate && <col className="w-[110px]" />}
                      {showPrimarySection && config.showValue && <col className="w-[130px]" />}
                      {showSecondarySection && config.showQuantity && <col className="w-[115px]" />}
                      {showSecondarySection && config.showEffectiveRate && <col className="w-[110px]" />}
                      {showSecondarySection && config.showValue && <col className="w-[130px]" />}
                    </colgroup>
                    <tfoot className="font-bold text-xs">
                      <tr>
                        <td className="px-4 py-2.5 uppercase text-[11px] tracking-wider border-r border-border align-middle">
                          {t('movementRep.grandTotal')}
                        </td>
                        {showPrimarySection && config.showQuantity && (
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 align-middle">
                            {formatQuantity(matrixTotals.primaryQty)}
                          </td>
                        )}
                        {showPrimarySection && config.showEffectiveRate && (
                          <td className="px-3 py-2.5 text-right text-muted-foreground align-middle">—</td>
                        )}
                        {showPrimarySection && config.showValue && (
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 border-r border-border align-middle">
                            {formatCurrency(matrixTotals.primaryValue)}
                          </td>
                        )}
                        {showSecondarySection && config.showQuantity && (
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 align-middle">
                            {formatQuantity(matrixTotals.secondaryQty)}
                          </td>
                        )}
                        {showSecondarySection && config.showEffectiveRate && (
                          <td className="px-3 py-2.5 text-right text-muted-foreground align-middle">—</td>
                        )}
                        {showSecondarySection && config.showValue && (
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 align-middle">
                            {formatCurrency(matrixTotals.secondaryValue)}
                          </td>
                        )}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Configuration Modal (F12 / Configure button) */}
      <MovementConfigModal
        isOpen={configOpen}
        variant={configVariant}
        config={config}
        onClose={() => setConfigOpen(false)}
        onSave={onSaveConfig}
      />

      {/* Drill-Down 2: Voucher Confirmation Popup */}
      <EnterpriseModal
        isOpen={Boolean(pendingConfirmTx)}
        onClose={() => setPendingConfirmTx(null)}
        size="md"
        className="max-w-md"
        title={t('movementRep.confirmVoucherTitle')}
        subtitle={t('movementRep.confirmVoucherDesc')}
        icon={<ExternalLink className="w-4 h-4 text-primary" />}
        footer={
          pendingConfirmTx ? (
            <div className="flex items-center justify-end gap-2 w-full">
              <button
                type="button"
                onClick={() => setPendingConfirmTx(null)}
                className="px-3.5 py-2 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const vid = pendingConfirmTx.voucherId;
                  setPendingConfirmTx(null);
                  onConfirmOpenVoucher(vid, 'edit');
                }}
                className="px-3.5 py-2 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground flex items-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
                <span>{t('movementRep.editVoucherBtn')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const vid = pendingConfirmTx.voucherId;
                  setPendingConfirmTx(null);
                  onConfirmOpenVoucher(vid, 'view');
                }}
                className="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t('movementRep.viewVoucherBtn')}</span>
              </button>
            </div>
          ) : undefined
        }
      >
        {pendingConfirmTx && (
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2.5 bg-muted/40 border border-border rounded-xl p-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                  {t('movementRep.date')}
                </span>
                <span className="font-mono font-semibold text-foreground">
                  {formatReportDate(pendingConfirmTx.date, dateFormat)}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                  {t('movementRep.voucherNoLabel')}
                </span>
                <span className="font-mono font-semibold text-foreground">
                  {pendingConfirmTx.voucherNo || '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                  {t('movementRep.voucherTypeLabel')}
                </span>
                <span className="font-semibold text-foreground">
                  {pendingConfirmTx.particulars}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                  {t('movementRep.totalValue')}
                </span>
                <span className="font-mono font-bold text-primary">
                  {formatCurrency(pendingConfirmTx.totalValue)}
                </span>
              </div>
            </div>
          </div>
        )}
      </EnterpriseModal>
    </div>
  );
};
