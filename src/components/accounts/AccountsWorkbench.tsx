import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Filter,
  Folder,
  FolderOpen,
  Layers,
  Mail,
  Plus,
  Printer,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber } from '../../lib/utils';
import { soundService } from '../../services/soundService';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';
import {
  COA_MASTER_TYPES,
  COA_SECTIONS,
  CoaMasterId,
  CoaMasterTypeDef,
  CoaSectionId,
  getCoaMasterDef,
} from './coaMasters';

interface AccountsWorkbenchProps {
  selectedMaster: CoaMasterId | null;
  onSelectMaster: (masterId: CoaMasterId | null) => void;
  sectionFilter: 'all' | CoaSectionId;
  onSectionFilterChange: (val: 'all' | CoaSectionId) => void;
  masterItems: any[];
  getMasterItemMeta: (
    masterId: CoaMasterId,
    item: any
  ) => { parentOrType: string; details: string };
  ledgers: any[];
  filteredLedgers: any[];
  displayGroups: any[];
  collapsedGroups: Record<string, boolean>;
  loading: boolean;
  refreshing: boolean;
  search: string;
  onSearchChange: (val: string) => void;
  natureFilter: string;
  onNatureFilterChange: (val: string) => void;
  onToggleGroupCollapse: (groupName: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onRefresh: () => void;
  onCreateLedger: (groupId?: string) => void;
  onViewStatement: (ledgerId: string) => void;
  onEditLedger: (ledgerId: string) => void;
  onEditGroup: (group: any) => void;
  onCreateMasterItem: () => void;
  onEditMasterItem: (item: any) => void;
  onExportExcel: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onEmailReport: () => void;
  isInlineModalOpen?: boolean;
}

type NavRow =
  | { type: 'group'; key: string; group: any }
  | { type: 'ledger'; key: string; ledger: any; groupName: string; stripeOdd: boolean };

export const AccountsWorkbench: React.FC<AccountsWorkbenchProps> = ({
  selectedMaster,
  onSelectMaster,
  sectionFilter,
  onSectionFilterChange,
  masterItems,
  getMasterItemMeta,
  ledgers,
  filteredLedgers,
  displayGroups,
  collapsedGroups,
  loading,
  refreshing,
  search,
  onSearchChange,
  natureFilter,
  onNatureFilterChange,
  onToggleGroupCollapse,
  onExpandAll,
  onCollapseAll,
  onRefresh,
  onCreateLedger,
  onViewStatement,
  onEditLedger,
  onEditGroup,
  onCreateMasterItem,
  onEditMasterItem,
  onExportExcel,
  onPrint,
  onDownloadPDF,
  onEmailReport,
  isInlineModalOpen = false,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const desktopRowRefs = useRef<(HTMLElement | null)[]>([]);
  const mobileRowRefs = useRef<(HTMLElement | null)[]>([]);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_accounts') === 'true';
    } catch {
      return false;
    }
  });
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [revealedGroups, setRevealedGroups] = useState<Set<string>>(new Set());
  const [revealAllBalances, setRevealAllBalances] = useState(false);

  const selectedMasterDef = useMemo(() => getCoaMasterDef(selectedMaster), [selectedMaster]);

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_accounts', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const isSearchActive = search.trim().length > 0;
  const isHierarchyMode = selectedMaster === 'ledgers' || selectedMaster === 'groups';

  // Filtered List of Masters when selectedMaster === null
  const visibleMasterDefs = useMemo<CoaMasterTypeDef[]>(() => {
    const q = search.trim().toLowerCase();
    return COA_MASTER_TYPES.filter((m) => {
      if (sectionFilter !== 'all' && m.section !== sectionFilter) return false;
      if (!q) return true;
      return (
        t(m.labelKey).toLowerCase().includes(q) ||
        t(m.listTitleKey).toLowerCase().includes(q) ||
        t(m.descKey).toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q)
      );
    });
  }, [sectionFilter, search, t]);

  const masterDefIndexMap = useMemo(() => {
    const map = new Map<CoaMasterId, number>();
    visibleMasterDefs.forEach((m, idx) => map.set(m.id, idx));
    return map;
  }, [visibleMasterDefs]);

  const isLedgerRevealed = (id: string) => revealAllBalances || revealedIds.has(id);
  const isGroupRevealed = (groupName: string) =>
    revealAllBalances || revealedGroups.has(groupName);

  const toggleLedgerBalance = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (revealAllBalances) {
      const next = new Set(ledgers.map((l) => l.id));
      next.delete(id);
      setRevealAllBalances(false);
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

  const toggleGroupBalance = (groupName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (revealAllBalances) {
      const next = new Set(displayGroups.map((g) => g.name));
      next.delete(groupName);
      setRevealAllBalances(false);
      setRevealedGroups(next);
      return;
    }
    setRevealedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupName)) next.delete(groupName);
      else next.add(groupName);
      return next;
    });
  };

  const handleToggleRevealAll = () => {
    if (revealAllBalances) {
      setRevealAllBalances(false);
      setRevealedIds(new Set());
      setRevealedGroups(new Set());
    } else {
      setRevealAllBalances(true);
    }
    setOpenMenu(null);
  };

  // Build flat list of navigable visible rows for groups/ledgers hierarchy
  const visibleRows = useMemo<NavRow[]>(() => {
    if (!isHierarchyMode) return [];
    if (selectedMaster === 'ledgers' && isSearchActive) {
      return filteredLedgers.map((ledger, idx) => ({
        type: 'ledger' as const,
        key: `search_${ledger.id}`,
        ledger,
        groupName: ledger.group_name || ledger.ledger_groups?.name || t('wb.generalAccounts'),
        stripeOdd: idx % 2 !== 0,
      }));
    }
    const rows: NavRow[] = [];
    let ledgerOrder = 0;
    displayGroups.forEach((group) => {
      rows.push({
        type: 'group',
        key: `grp_${group.id || group.name}`,
        group,
      });
      if (!collapsedGroups[group.name]) {
        (group.ledgers || []).forEach((ledger: any) => {
          rows.push({
            type: 'ledger',
            key: `ldg_${group.name}_${ledger.id}`,
            ledger,
            groupName: group.name,
            stripeOdd: ledgerOrder % 2 !== 0,
          });
          ledgerOrder += 1;
        });
      }
    });
    return rows;
  }, [
    collapsedGroups,
    displayGroups,
    filteredLedgers,
    isHierarchyMode,
    isSearchActive,
    selectedMaster,
    t,
  ]);

  const activeListLength = useMemo(() => {
    if (!selectedMaster) return visibleMasterDefs.length;
    if (isHierarchyMode) return visibleRows.length;
    return masterItems.length;
  }, [selectedMaster, visibleMasterDefs.length, isHierarchyMode, visibleRows.length, masterItems.length]);

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isInlineModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && activeListLength > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [hasNavigated, activeListLength, isInlineModalOpen]
  );

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [selectedMaster, sectionFilter, search, natureFilter]);

  useEffect(() => {
    if (selectedIndex >= activeListLength && activeListLength > 0) {
      setSelectedIndex(0);
    }
  }, [selectedIndex, activeListLength]);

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
      if (
        isInlineModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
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
        if (selectedMaster) {
          e.preventDefault();
          onSelectMaster(null);
          setSelectedIndex(0);
          setHasNavigated(false);
          return;
        }
        if (hasNavigated || document.activeElement === searchInputRef.current) {
          setHasNavigated(false);
          searchInputRef.current?.blur();
        }
        return;
      }

      if (activeListLength === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < activeListLength ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : activeListLength - 1));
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

        if (!selectedMaster) {
          const masterDef = visibleMasterDefs[selectedIndex];
          if (masterDef) {
            onSelectMaster(masterDef.id);
          }
          return;
        }

        if (isHierarchyMode) {
          const selected = visibleRows[selectedIndex];
          if (selected) {
            if (selected.type === 'group') {
              if (selectedMaster === 'groups') {
                onEditGroup(selected.group);
              } else {
                onToggleGroupCollapse(selected.group.name);
              }
            } else {
              onEditLedger(selected.ledger.id);
            }
          }
          return;
        }

        const flatItem = masterItems[selectedIndex];
        if (flatItem) {
          onEditMasterItem(flatItem);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeListLength,
    hasNavigated,
    isHierarchyMode,
    isInlineModalOpen,
    masterItems,
    onEditGroup,
    onEditLedger,
    onEditMasterItem,
    onSearchChange,
    onSelectMaster,
    onToggleGroupCollapse,
    openMenu,
    search,
    selectedIndex,
    selectedMaster,
    visibleMasterDefs,
    visibleRows,
  ]);

  const formatBalanceMeta = (rawBalance: number, groupName: string) => {
    const balance = Number(rawBalance || 0);
    const gLower = (groupName || '').toLowerCase();
    const isDebtor = gLower.includes('debtor');
    const isCreditor = gLower.includes('creditor');

    if (balance === 0) {
      return {
        text: '0.00',
        suffix: '',
        colorClass: 'text-muted-foreground',
        badgeClass: '',
      };
    }

    let isDr = balance > 0;
    let colorClass = isDr
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-rose-600 dark:text-rose-400';

    if (isDebtor) {
      isDr = balance >= 0;
      colorClass = isDr
        ? 'text-emerald-600 dark:text-emerald-400 font-bold'
        : 'text-rose-600 dark:text-rose-400 font-bold';
    } else if (isCreditor) {
      isDr = balance > 0;
      colorClass =
        balance <= 0
          ? 'text-rose-600 dark:text-rose-400 font-bold'
          : 'text-emerald-600 dark:text-emerald-400 font-bold';
    }

    return {
      text: formatNumber(Math.abs(balance)),
      suffix: isDr ? 'Dr' : 'Cr',
      colorClass,
      badgeClass: isDr
        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    };
  };

  const renderRevealBalanceCell = (ledger: any, groupName: string) => {
    const revealed = isLedgerRevealed(ledger.id);
    if (!revealed) {
      return (
        <button
          type="button"
          onClick={(e) => toggleLedgerBalance(ledger.id, e)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-muted/40 hover:bg-muted text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          title={t('wb.showBalance')}
        >
          <Eye className="w-3 h-3" />
          <span>{t('wb.showBalance')}</span>
        </button>
      );
    }

    const bal = formatBalanceMeta(
      Number(ledger.current_balance ?? ledger.opening_balance ?? 0),
      groupName
    );
    return (
      <button
        type="button"
        onClick={(e) => toggleLedgerBalance(ledger.id, e)}
        className="inline-flex items-center justify-end gap-1.5 px-2 py-0.5 rounded-md hover:bg-muted transition-colors cursor-pointer font-mono text-xs tabular-nums"
        title={t('wb.hideBalance')}
      >
        <span className={bal.colorClass}>{bal.text}</span>
        {bal.suffix && (
          <span className={cn('text-[9px] px-1 py-0.2 rounded font-bold uppercase', bal.badgeClass)}>
            {bal.suffix}
          </span>
        )}
      </button>
    );
  };

  const natureTabs = [
    { id: 'all', label: t('wb.tab.all') },
    { id: 'debtors', label: t('wb.tab.debtors'), highlight: true },
    { id: 'creditors', label: t('wb.tab.creditors') },
    { id: 'Asset', label: t('wb.tab.assets') },
    { id: 'Liability', label: t('wb.tab.liabilities') },
    { id: 'Income', label: t('wb.tab.income') },
    { id: 'Expense', label: t('wb.tab.expense') },
  ];

  const getSectionAccent = (section: CoaSectionId) => {
    if (section === 'accounting') return 'text-blue-600 dark:text-blue-400';
    if (section === 'inventory') return 'text-emerald-600 dark:text-emerald-400';
    return 'text-violet-600 dark:text-violet-400';
  };

  const getSectionBadgeBg = (section: CoaSectionId) => {
    if (section === 'accounting') return 'bg-blue-500/10 border-blue-500/20 text-blue-600 dark:text-blue-400';
    if (section === 'inventory') return 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400';
    return 'bg-violet-500/10 border-violet-500/20 text-violet-600 dark:text-violet-400';
  };

  const exportDisabled = selectedMaster
    ? loading || (isHierarchyMode ? displayGroups.length === 0 && filteredLedgers.length === 0 : masterItems.length === 0)
    : visibleMasterDefs.length === 0;

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => {
        if (!isInlineModalOpen) {
          containVoucherTab(e, workbenchRef.current);
        }
      }}
      className="flex flex-col h-full bg-background text-foreground overflow-hidden select-none"
    >
      {/* Permanent Single-Line Sticky Workbench Header */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Search & Section/Nature Filter */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[150px]">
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
                placeholder={
                  !selectedMasterDef
                    ? t('coa.searchMasters')
                    : isHierarchyMode
                    ? t('wb.searchAccountsPlaceholder')
                    : t('coa.searchListPlaceholder', { name: t(selectedMasterDef.labelKey) })
                }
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

            {!selectedMaster ? (
              <div className="relative w-40 xl:w-44 shrink-0">
                <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={sectionFilter}
                  onChange={(e) =>
                    onSectionFilterChange(e.target.value as 'all' | CoaSectionId)
                  }
                  onKeyDown={(e) => handleToolbarEnter(e)}
                  className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
                  aria-label={t('alterWb.col.group')}
                >
                  <option value="all">{t('alterWb.tab.all')}</option>
                  <option value="accounting">{t('coa.sec.accounting')}</option>
                  <option value="inventory">{t('coa.sec.inventory')}</option>
                  <option value="payroll">{t('coa.sec.payroll')}</option>
                </select>
              </div>
            ) : isHierarchyMode ? (
              <div className="relative w-36 xl:w-44 shrink-0">
                <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={natureFilter}
                  onChange={(e) => {
                    onNatureFilterChange(e.target.value);
                    soundService.play('click');
                  }}
                  onKeyDown={(e) => handleToolbarEnter(e)}
                  className={cn(
                    'w-full h-8 bg-background border rounded-lg pl-8 pr-5 text-xs outline-none focus:border-primary appearance-none cursor-pointer truncate',
                    natureFilter === 'debtors'
                      ? 'border-emerald-500/50 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : 'border-border text-foreground'
                  )}
                  aria-label={t('wb.col.nature')}
                >
                  {natureTabs.map((tab) => (
                    <option key={tab.id} value={tab.id}>
                      {tab.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          {/* Grouped Controls: Export, Configure, Actions, Primary CTA */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            {/* Export Dropdown */}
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
                          ? 'px-1.5 py-0.5 rounded font-bold bg-emerald-600 text-white'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {stripeView ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Actions Dropdown */}
            {selectedMaster && (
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
                    {isHierarchyMode && (
                      <>
                        <button
                          type="button"
                          onClick={handleToggleRevealAll}
                          className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                        >
                          {revealAllBalances ? (
                            <EyeOff className="w-3.5 h-3.5 text-muted-foreground" />
                          ) : (
                            <Eye className="w-3.5 h-3.5 text-primary" />
                          )}
                          <span>
                            {revealAllBalances ? t('wb.hideAllBalances') : t('wb.showAllBalances')}
                          </span>
                        </button>

                        {!(selectedMaster === 'ledgers' && isSearchActive) && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                onExpandAll();
                              }}
                              className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                            >
                              <ChevronsUpDown className="w-3.5 h-3.5 text-muted-foreground" />
                              <span>{t('wb.expandAll')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                onCollapseAll();
                              }}
                              className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                            >
                              <ChevronsDownUp className="w-3.5 h-3.5 text-muted-foreground" />
                              <span>{t('wb.collapseAll')}</span>
                            </button>
                          </>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onRefresh();
                      }}
                      disabled={refreshing}
                      className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-50 cursor-pointer transition-colors"
                    >
                      <RefreshCw
                        className={cn(
                          'w-3.5 h-3.5 text-muted-foreground',
                          refreshing && 'animate-spin text-primary'
                        )}
                      />
                      <span>{t('wb.refresh')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onSelectMaster(null);
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{t('coa.backToMasters')}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Primary CTA */}
            {selectedMaster === 'ledgers' ? (
              <button
                type="button"
                onClick={() => onCreateLedger()}
                className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('wb.newLedger')}</span>
              </button>
            ) : selectedMaster ? (
              <button
                type="button"
                onClick={onCreateMasterItem}
                className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('common.create')}</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Scrollable Data Section */}
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar p-4 lg:p-5">
        {!selectedMaster ? (
          /* Initial TallyPrime List of Masters View */
          visibleMasterDefs.length === 0 ? (
            <div className="bg-card border border-border rounded-xl py-16 px-4 text-center space-y-2">
              <Layers className="w-10 h-10 text-muted-foreground/40 mx-auto" />
              <p className="text-xs font-medium text-muted-foreground">
                {t('coa.emptyList')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {COA_SECTIONS.map((sec) => {
                const secItems = visibleMasterDefs.filter((m) => m.section === sec.id);
                if (secItems.length === 0) return null;
                return (
                  <div
                    key={sec.id}
                    className="bg-card border border-border rounded-xl overflow-hidden shadow-xs flex flex-col"
                  >
                    <div className="px-4 py-2.5 bg-muted/60 border-b border-border flex items-center justify-between gap-2">
                      <span className={cn('text-xs font-bold uppercase tracking-wider', getSectionAccent(sec.id))}>
                        {t(sec.labelKey)}
                      </span>
                      <span
                        className={cn(
                          'text-[10px] font-bold px-2 py-0.5 rounded-full border tabular-nums',
                          getSectionBadgeBg(sec.id)
                        )}
                      >
                        {secItems.length}
                      </span>
                    </div>

                    <div className="divide-y divide-border/60">
                      {secItems.map((master) => {
                        const flatIdx = masterDefIndexMap.get(master.id) ?? -1;
                        const isSelected = hasNavigated && selectedIndex === flatIdx;
                        const Icon = master.icon;
                        return (
                          <button
                            key={master.id}
                            type="button"
                            ref={(el) => {
                              if (flatIdx >= 0) {
                                desktopRowRefs.current[flatIdx] = el;
                                mobileRowRefs.current[flatIdx] = el;
                              }
                            }}
                            onMouseEnter={() => {
                              if (flatIdx >= 0) setSelectedIndex(flatIdx);
                            }}
                            onClick={() => onSelectMaster(master.id)}
                            className={cn(
                              'w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer group',
                              isSelected
                                ? 'bg-primary/10'
                                : stripeView && flatIdx % 2 !== 0
                                ? 'bg-foreground/[0.04] hover:bg-muted/50'
                                : 'hover:bg-muted/40'
                            )}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0">
                                <Icon className={cn('w-4 h-4', getSectionAccent(sec.id))} />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs sm:text-sm font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                                  {t(master.labelKey)}
                                </div>
                                <div className="text-[11px] text-muted-foreground truncate">
                                  {t(master.descKey)}
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary shrink-0 transition-transform group-hover:translate-x-0.5" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : isHierarchyMode ? (
          /* List of Groups / List of Ledgers Hierarchy View */
          <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
            {loading ? (
              <SkeletonLoader type="table" pageKey="ledgers" isFullPage={false} />
            ) : visibleRows.length === 0 ? (
              <div className="text-center py-16 px-4">
                <Layers className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
                <p className="text-xs font-medium text-muted-foreground">
                  {isSearchActive ? t('wb.noMatchingAccounts') : t('wb.noGroupsCategory')}
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Compact View */}
                <div className="block md:hidden divide-y divide-border/60">
                  {visibleRows.map((row, idx) => {
                    const isSelected = hasNavigated && selectedIndex === idx;
                    if (row.type === 'group') {
                      const group = row.group;
                      const isCollapsed = !!collapsedGroups[group.name];
                      const isDebtorGroup = group.name.toLowerCase().includes('debtor');
                      const isCreditorGroup = group.name.toLowerCase().includes('creditor');
                      const grpRevealed = isGroupRevealed(group.name);
                      const grpBal = formatBalanceMeta(group.totalBalance, group.name);

                      return (
                        <div
                          key={row.key}
                          ref={(el) => {
                            mobileRowRefs.current[idx] = el;
                          }}
                          onClick={() => {
                            setSelectedIndex(idx);
                            if (selectedMaster === 'groups') {
                              onEditGroup(group);
                            } else {
                              onToggleGroupCollapse(group.name);
                            }
                          }}
                          className={cn(
                            'px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors',
                            isSelected
                              ? 'bg-primary/10'
                              : isDebtorGroup
                              ? 'bg-emerald-500/5'
                              : isCreditorGroup
                              ? 'bg-rose-500/5'
                              : 'bg-muted/40'
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleGroupCollapse(group.name);
                              }}
                              className="p-0.5 rounded hover:bg-muted text-muted-foreground shrink-0 cursor-pointer"
                              aria-label={group.name}
                            >
                              {isCollapsed ? (
                                <ChevronRight className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                            <span className="text-xs font-bold text-foreground truncate">
                              {group.name}
                            </span>
                            <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                              ({group.count})
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {group.count > 0 && (
                              <button
                                type="button"
                                onClick={(e) => toggleGroupBalance(group.name, e)}
                                className="px-2 py-0.5 rounded border border-border bg-card text-[10px] font-mono font-semibold cursor-pointer"
                              >
                                {grpRevealed ? (
                                  <span className={grpBal.colorClass}>
                                    {grpBal.text} {grpBal.suffix}
                                  </span>
                                ) : (
                                  t('wb.showBalance')
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditGroup(group);
                              }}
                              className="p-1 rounded border border-border bg-card text-muted-foreground hover:text-foreground cursor-pointer"
                              title={t('coa.editGroup')}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onCreateLedger(group.id);
                              }}
                              className="p-1 rounded border border-border bg-card text-muted-foreground hover:text-foreground cursor-pointer"
                              title={t('wb.addLedgerToGroup')}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    }

                    const { ledger, groupName, stripeOdd } = row;
                    return (
                      <div
                        key={row.key}
                        ref={(el) => {
                          mobileRowRefs.current[idx] = el;
                        }}
                        onClick={() => {
                          setSelectedIndex(idx);
                          onEditLedger(ledger.id);
                        }}
                        className={cn(
                          'px-3.5 py-2.5 space-y-2 transition-colors cursor-pointer',
                          !(selectedMaster === 'ledgers' && isSearchActive) && 'pl-7',
                          isSelected
                            ? 'bg-primary/10'
                            : stripeView && stripeOdd
                            ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                            : 'hover:bg-muted/30'
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-foreground truncate">
                              {ledger.name}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground mt-0.5">
                              {selectedMaster === 'ledgers' && isSearchActive && (
                                <span>{groupName}</span>
                              )}
                              {(ledger.contact_phone || ledger.primary_mobile) && (
                                <span className="font-mono">
                                  {ledger.contact_phone || ledger.primary_mobile}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onViewStatement(ledger.id);
                              }}
                              className="p-1 rounded border border-border text-muted-foreground hover:text-primary cursor-pointer"
                              title={t('wb.viewStatement')}
                            >
                              <ExternalLink className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditLedger(ledger.id);
                              }}
                              className="p-1 rounded border border-border text-muted-foreground hover:text-foreground cursor-pointer"
                              title={t('ledger.edit')}
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] text-muted-foreground">
                            {ledger.credit_limit > 0
                              ? `${t('wb.creditLimit')}: ৳ ${formatNumber(ledger.credit_limit)}`
                              : ''}
                          </span>
                          {renderRevealBalanceCell(ledger, groupName)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Enterprise Tree-Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-separate border-spacing-0 min-w-[840px]">
                    <thead className="sticky top-0 z-20">
                      <tr className="bg-muted/90 backdrop-blur-sm">
                        <th className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-center border-b border-border align-middle w-12">
                          #
                        </th>
                        <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle">
                          {t('common.particulars')}
                        </th>
                        <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle w-44">
                          {selectedMaster === 'ledgers' && isSearchActive
                            ? t('wb.col.group')
                            : t('wb.col.nature')}
                        </th>
                        <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle w-36">
                          {t('wb.col.phone')}
                        </th>
                        <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-40">
                          {t('wb.col.balance')}
                        </th>
                        <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-28">
                          {t('common.actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 text-xs">
                      {visibleRows.map((row, idx) => {
                        const isSelected = hasNavigated && selectedIndex === idx;

                        if (row.type === 'group') {
                          const group = row.group;
                          const isCollapsed = !!collapsedGroups[group.name];
                          const isDebtorGroup = group.name.toLowerCase().includes('debtor');
                          const isCreditorGroup = group.name.toLowerCase().includes('creditor');
                          const grpRevealed = isGroupRevealed(group.name);
                          const grpBal = formatBalanceMeta(group.totalBalance, group.name);

                          return (
                            <tr
                              key={row.key}
                              ref={(el) => {
                                desktopRowRefs.current[idx] = el;
                              }}
                              onMouseEnter={() => setSelectedIndex(idx)}
                              onClick={() => {
                                setSelectedIndex(idx);
                                if (selectedMaster === 'groups') {
                                  onEditGroup(group);
                                } else {
                                  onToggleGroupCollapse(group.name);
                                }
                              }}
                              className={cn(
                                'cursor-pointer transition-colors',
                                isSelected
                                  ? 'bg-primary/15 hover:bg-primary/20'
                                  : isDebtorGroup
                                  ? 'bg-emerald-500/5 hover:bg-emerald-500/10'
                                  : isCreditorGroup
                                  ? 'bg-rose-500/5 hover:bg-rose-500/10'
                                  : 'bg-muted/40 hover:bg-muted/65'
                              )}
                            >
                              <td className="px-3 py-2 text-center align-middle">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleGroupCollapse(group.name);
                                  }}
                                  className="inline-flex items-center justify-center p-1 rounded hover:bg-background/80 text-muted-foreground cursor-pointer"
                                  title={group.name}
                                >
                                  {isCollapsed ? (
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </td>

                              <td className="px-3.5 py-2 align-middle">
                                <div className="flex items-center gap-2 min-w-0">
                                  {isCollapsed ? (
                                    <Folder
                                      className={cn(
                                        'w-4 h-4 shrink-0',
                                        isDebtorGroup
                                          ? 'text-emerald-500'
                                          : isCreditorGroup
                                          ? 'text-rose-500'
                                          : 'text-amber-500'
                                      )}
                                    />
                                  ) : (
                                    <FolderOpen
                                      className={cn(
                                        'w-4 h-4 shrink-0',
                                        isDebtorGroup
                                          ? 'text-emerald-500'
                                          : isCreditorGroup
                                          ? 'text-rose-500'
                                          : 'text-amber-500'
                                      )}
                                    />
                                  )}
                                  <span
                                    className={cn(
                                      'font-bold uppercase tracking-wide truncate',
                                      isDebtorGroup
                                        ? 'text-emerald-700 dark:text-emerald-300'
                                        : isCreditorGroup
                                        ? 'text-rose-700 dark:text-rose-300'
                                        : 'text-foreground'
                                    )}
                                  >
                                    {group.name}
                                  </span>
                                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-background/80 border border-border text-muted-foreground tabular-nums shrink-0">
                                    {group.count}
                                  </span>
                                </div>
                              </td>

                              <td className="px-3.5 py-2 text-[11px] text-muted-foreground align-middle">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="truncate">{group.nature}</span>
                                  {group.parent_name && (
                                    <span className="text-[10px] text-muted-foreground/75 truncate">
                                      · {group.parent_name}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="px-3.5 py-2 text-muted-foreground align-middle">—</td>

                              <td className="px-3.5 py-2 text-right align-middle">
                                {group.count > 0 ? (
                                  grpRevealed ? (
                                    <button
                                      type="button"
                                      onClick={(e) => toggleGroupBalance(group.name, e)}
                                      className="inline-flex items-center justify-end gap-1.5 px-2 py-0.5 rounded-md hover:bg-background/80 transition-colors cursor-pointer font-mono text-xs tabular-nums"
                                      title={t('wb.hideBalance')}
                                    >
                                      <span className={grpBal.colorClass}>{grpBal.text}</span>
                                      {grpBal.suffix && (
                                        <span
                                          className={cn(
                                            'text-[9px] px-1 py-0.2 rounded font-bold uppercase',
                                            grpBal.badgeClass
                                          )}
                                        >
                                          {grpBal.suffix}
                                        </span>
                                      )}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => toggleGroupBalance(group.name, e)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-background/70 hover:bg-background text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                      title={t('wb.showBalance')}
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>{t('wb.groupTotal')}</span>
                                    </button>
                                  )
                                ) : (
                                  <span className="text-muted-foreground text-[11px]">—</span>
                                )}
                              </td>

                              <td className="px-3.5 py-2 text-right align-middle">
                                <div className="inline-flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onEditGroup(group);
                                    }}
                                    className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors cursor-pointer inline-flex items-center justify-center"
                                    title={t('coa.editGroup')}
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onCreateLedger(group.id);
                                    }}
                                    className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors cursor-pointer inline-flex items-center justify-center"
                                    title={t('wb.addLedgerToGroup')}
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        const { ledger, groupName, stripeOdd } = row;
                        return (
                          <tr
                            key={row.key}
                            ref={(el) => {
                              desktopRowRefs.current[idx] = el;
                            }}
                            onMouseEnter={() => setSelectedIndex(idx)}
                            onClick={() => {
                              setSelectedIndex(idx);
                              onEditLedger(ledger.id);
                            }}
                            className={cn(
                              'group transition-colors cursor-pointer',
                              isSelected
                                ? 'bg-primary/10 hover:bg-primary/15'
                                : stripeView && stripeOdd
                                ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                                : 'hover:bg-muted/35'
                            )}
                          >
                            <td className="px-3 py-2 text-center text-[11px] text-muted-foreground tabular-nums align-middle">
                              {selectedMaster === 'ledgers' && isSearchActive ? idx + 1 : '·'}
                            </td>

                            <td
                              className={cn(
                                'px-3.5 py-2 align-middle',
                                !(selectedMaster === 'ledgers' && isSearchActive) && 'pl-8'
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText className="w-3.5 h-3.5 text-muted-foreground/70 shrink-0" />
                                <span className="font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                                  {ledger.name}
                                </span>
                                {ledger.alias && (
                                  <span className="text-[10px] text-muted-foreground italic truncate">
                                    ({ledger.alias})
                                  </span>
                                )}
                                {ledger.credit_limit > 0 && (
                                  <span className="text-[10px] px-1.5 py-0.2 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded font-mono tabular-nums shrink-0">
                                    {t('wb.creditLimit')}: {formatNumber(ledger.credit_limit)}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="px-3.5 py-2 align-middle">
                              {selectedMaster === 'ledgers' && isSearchActive ? (
                                <span className="text-[10px] px-2 py-0.5 rounded bg-muted border border-border text-muted-foreground inline-block truncate max-w-[160px]">
                                  {groupName}
                                </span>
                              ) : (
                                <span className="text-[11px] text-muted-foreground">
                                  {ledger.nature || '—'}
                                </span>
                              )}
                            </td>

                            <td className="px-3.5 py-2 font-mono text-[11px] text-muted-foreground tabular-nums align-middle">
                              {ledger.contact_phone || ledger.primary_mobile || '—'}
                            </td>

                            <td className="px-3.5 py-2 text-right align-middle">
                              {renderRevealBalanceCell(ledger, groupName)}
                            </td>

                            <td className="px-3.5 py-2 text-right align-middle">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onViewStatement(ledger.id);
                                  }}
                                  className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors cursor-pointer inline-flex items-center justify-center"
                                  title={t('wb.viewStatement')}
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditLedger(ledger.id);
                                  }}
                                  className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors cursor-pointer inline-flex items-center justify-center"
                                  title={t('ledger.edit')}
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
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
        ) : (
          /* List of Other 11 Master Types (Inventory, Voucher Types, Payroll) */
          <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
            {loading ? (
              <SkeletonLoader type="table" pageKey="ledgers" isFullPage={false} />
            ) : masterItems.length === 0 ? (
              <div className="text-center py-16 px-4 space-y-3">
                <Layers className="w-10 h-10 text-muted-foreground/40 mx-auto" />
                <p className="text-xs font-medium text-muted-foreground">
                  {t('coa.emptyList')}
                </p>
                <button
                  type="button"
                  onClick={onCreateMasterItem}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('common.create')}</span>
                </button>
              </div>
            ) : (
              <>
                {/* Mobile List */}
                <div className="block md:hidden divide-y divide-border/60">
                  {masterItems.map((item, idx) => {
                    const isSelected = hasNavigated && selectedIndex === idx;
                    const meta = getMasterItemMeta(selectedMaster, item);
                    return (
                      <button
                        key={item.id || idx}
                        type="button"
                        ref={(el) => {
                          mobileRowRefs.current[idx] = el;
                        }}
                        onClick={() => {
                          setSelectedIndex(idx);
                          onEditMasterItem(item);
                        }}
                        className={cn(
                          'w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer',
                          isSelected
                            ? 'bg-primary/10'
                            : stripeView && idx % 2 !== 0
                            ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                            : 'hover:bg-muted/35'
                        )}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-foreground truncate">
                            <span className="text-[11px] font-mono text-muted-foreground tabular-nums mr-1.5">
                              {idx + 1}.
                            </span>
                            {item.name || item.label || item.id}
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate mt-0.5 tabular-nums">
                            {meta.parentOrType}
                            {meta.details && meta.details !== '—' ? ` · ${meta.details}` : ''}
                          </div>
                        </div>
                        <Edit2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      </button>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-separate border-spacing-0 min-w-[780px]">
                    <thead className="sticky top-0 z-20">
                      <tr className="bg-muted/90 backdrop-blur-sm">
                        <th className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-center border-b border-border align-middle w-12">
                          #
                        </th>
                        <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle min-w-[240px]">
                          {t('common.particulars')}
                        </th>
                        <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle w-52">
                          {t('coa.col.parentOrCategory')}
                        </th>
                        <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle">
                          {t('coa.col.details')}
                        </th>
                        <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-28">
                          {t('common.actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 text-xs">
                      {masterItems.map((item, idx) => {
                        const isSelected = hasNavigated && selectedIndex === idx;
                        const meta = getMasterItemMeta(selectedMaster, item);
                        return (
                          <tr
                            key={item.id || idx}
                            ref={(el) => {
                              desktopRowRefs.current[idx] = el;
                            }}
                            onMouseEnter={() => setSelectedIndex(idx)}
                            onClick={() => {
                              setSelectedIndex(idx);
                              onEditMasterItem(item);
                            }}
                            className={cn(
                              'group transition-colors cursor-pointer',
                              isSelected
                                ? 'bg-primary/10 hover:bg-primary/15'
                                : stripeView && idx % 2 !== 0
                                ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                                : 'hover:bg-muted/35'
                            )}
                          >
                            <td className="px-3 py-2.5 text-center text-[11px] text-muted-foreground tabular-nums align-middle">
                              {idx + 1}
                            </td>
                            <td className="px-3.5 py-2.5 align-middle">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                                  {item.name || item.label || item.id}
                                </span>
                                {item.alias && (
                                  <span className="text-[10px] text-muted-foreground italic truncate">
                                    ({item.alias})
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 text-xs text-muted-foreground align-middle">
                              <span className="truncate block">{meta.parentOrType}</span>
                            </td>
                            <td className="px-3.5 py-2.5 text-xs text-muted-foreground tabular-nums align-middle">
                              <span className="line-clamp-1">{meta.details}</span>
                            </td>
                            <td className="px-3.5 py-2.5 text-right align-middle">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedIndex(idx);
                                  onEditMasterItem(item);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border bg-card text-xs font-semibold text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                                title={t('common.edit')}
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>{t('common.edit')}</span>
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
        )}
      </div>
    </div>
  );
};
