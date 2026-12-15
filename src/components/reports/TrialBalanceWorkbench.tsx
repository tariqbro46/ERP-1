import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Folder,
  Mail,
  Printer,
  RotateCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber } from '../../lib/utils';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

export interface TbLedgerItem {
  id: string;
  name: string;
  alias?: string;
  group_id?: string;
  group_name?: string;
  openingBalance: number;
  periodDebit: number;
  periodCredit: number;
  closingBalance: number;
  debit: number;
  credit: number;
}

export interface TbSubgroupItem {
  id: string;
  name: string;
  parentGroupName: string;
  ledgers: TbLedgerItem[];
  debit: number;
  credit: number;
}

export interface TbPrimaryGroupItem {
  id: string;
  name: string;
  nature: string;
  subgroups: TbSubgroupItem[];
  directLedgers: TbLedgerItem[];
  debit: number;
  credit: number;
}

interface TrialBalanceWorkbenchProps {
  loading: boolean;
  refreshing: boolean;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  search: string;
  onSearchChange: (val: string) => void;
  viewFormat: 'condensed' | 'detailed';
  onViewFormatChange: (fmt: 'condensed' | 'detailed') => void;
  collapsedGroups: Record<string, boolean>;
  expandedSubgroups: Record<string, boolean>;
  onToggleGroupCollapse: (groupName: string) => void;
  onToggleSubgroupExpand: (subgroupId: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  trialBalanceTree: TbPrimaryGroupItem[];
  profitAndLossRow: { name: string; debit: number; credit: number; isExplicitLedger?: boolean } | null;
  totalsAndDiff: {
    diffDebit: number;
    diffCredit: number;
    hasDiff: boolean;
    grandTotalDebit: number;
    grandTotalCredit: number;
  };
  stripeView: boolean;
  onToggleStripeView: () => void;
  onRefresh: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onDownloadCSV: () => void;
  onEmailReport: () => void;
  onOpenLedger: (ledgerId: string) => void;
}

type TbNavRow =
  | { kind: 'group'; key: string; groupName: string }
  | { kind: 'subgroup'; key: string; subgroupId: string }
  | { kind: 'ledger'; key: string; ledgerId: string };

export const TrialBalanceWorkbench: React.FC<TrialBalanceWorkbenchProps> = ({
  loading,
  refreshing,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  search,
  onSearchChange,
  viewFormat,
  onViewFormatChange,
  collapsedGroups,
  expandedSubgroups,
  onToggleGroupCollapse,
  onToggleSubgroupExpand,
  onExpandAll,
  onCollapseAll,
  trialBalanceTree,
  profitAndLossRow,
  totalsAndDiff,
  stripeView,
  onToggleStripeView,
  onRefresh,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onDownloadCSV,
  onEmailReport,
  onOpenLedger,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const visibleNavRows = useMemo<TbNavRow[]>(() => {
    const out: TbNavRow[] = [];
    trialBalanceTree.forEach((group) => {
      out.push({ kind: 'group', key: `g:${group.id}`, groupName: group.name });
      const isGroupCollapsed =
        viewFormat === 'condensed'
          ? !collapsedGroups[group.name]
          : collapsedGroups[group.name] === true;
      if (!isGroupCollapsed) {
        group.subgroups.forEach((sub) => {
          out.push({ kind: 'subgroup', key: `s:${sub.id}`, subgroupId: sub.id });
          if (expandedSubgroups[sub.id]) {
            sub.ledgers.forEach((l) => {
              out.push({ kind: 'ledger', key: `sl:${sub.id}:${l.id}`, ledgerId: l.id });
            });
          }
        });
        group.directLedgers.forEach((l) => {
          out.push({ kind: 'ledger', key: `dl:${group.id}:${l.id}`, ledgerId: l.id });
        });
      }
    });
    return out;
  }, [trialBalanceTree, viewFormat, collapsedGroups, expandedSubgroups]);

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && visibleNavRows.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [hasNavigated, visibleNavRows.length]
  );

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [search, startDate, endDate, viewFormat]);

  useEffect(() => {
    if (!hasNavigated) return;
    const item = visibleNavRows[selectedIndex];
    if (item) {
      rowRefs.current[item.key]?.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex, hasNavigated, visibleNavRows]);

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
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"], [data-segmented-date="true"]')) {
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

      if (visibleNavRows.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < visibleNavRows.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : visibleNavRows.length - 1));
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
        const item = visibleNavRows[selectedIndex];
        if (!item) return;
        e.preventDefault();
        if (item.kind === 'group') {
          onToggleGroupCollapse(item.groupName);
        } else if (item.kind === 'subgroup') {
          onToggleSubgroupExpand(item.subgroupId);
        } else {
          onOpenLedger(item.ledgerId);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    hasNavigated,
    onOpenLedger,
    onSearchChange,
    onToggleGroupCollapse,
    onToggleSubgroupExpand,
    openMenu,
    search,
    selectedIndex,
    visibleNavRows,
  ]);

  let flatRowCounter = 0;

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col h-full flex-1 min-h-0 bg-background text-foreground overflow-hidden select-none"
    >
      {/* Permanent Single-Line Sticky Workbench Toolbar */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Date Range + Search + View Format */}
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
                value={search}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  setHasNavigated(false);
                  onSearchChange(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('tbWb.searchPlaceholder')}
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

            <div className="inline-flex items-center p-0.5 bg-muted/60 border border-border rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => onViewFormatChange('condensed')}
                className={cn(
                  'h-7 px-2.5 text-[11px] font-bold rounded-md transition-all cursor-pointer',
                  viewFormat === 'condensed'
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('tbWb.condensedShort')}
              </button>
              <button
                type="button"
                onClick={() => onViewFormatChange('detailed')}
                className={cn(
                  'h-7 px-2.5 text-[11px] font-bold rounded-md transition-all cursor-pointer',
                  viewFormat === 'detailed'
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('tbWb.detailedShort')}
              </button>
            </div>
          </div>

          {/* Grouped Controls: Export, Configure, Actions */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            {/* Export Dropdown */}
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
                <div className="absolute right-0 mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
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
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onDownloadCSV();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('ledgerWb.exportCsv')}</span>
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
                <div className="absolute right-0 mt-1.5 w-60 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={onToggleStripeView}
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
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onViewFormatChange(viewFormat === 'condensed' ? 'detailed' : 'condensed');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('tbWb.viewFormat')}</span>
                    <span className="text-[10px] font-bold text-primary">
                      {viewFormat === 'condensed' ? t('tbWb.condensedShort') : t('tbWb.detailedShort')}
                    </span>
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
                    onClick={() => {
                      setOpenMenu(null);
                      onRefresh();
                    }}
                    disabled={refreshing || loading}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <RotateCw className={cn('w-3.5 h-3.5 text-muted-foreground', refreshing && 'animate-spin text-primary')} />
                    <span>{t('wb.refresh')}</span>
                  </button>
                  <div className="my-1 border-t border-border/70" />
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onExpandAll();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <ChevronsUpDown className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('tbWb.expandAll')}</span>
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
                    <span>{t('tbWb.collapseAll')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Data Container */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-4 lg:p-5 scroll-smooth">
        <div id="trial-balance-report" className="min-h-full flex flex-col">
          {loading ? (
            <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
              <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
            </div>
          ) : (
            <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden flex-1 flex flex-col">
              <div className="overflow-x-auto flex-1">
                <table className="w-full text-left text-xs border-separate border-spacing-0">
                  <thead className="sticky top-0 z-20 bg-muted/90 dark:bg-card/95 backdrop-blur-md shadow-xs">
                    <tr className="border-b border-border text-[10px] uppercase tracking-widest text-muted-foreground">
                      <th
                        rowSpan={2}
                        className="px-4 py-2.5 font-bold border-b border-r border-border text-foreground align-middle"
                      >
                        {t('tbWb.particulars')}
                      </th>
                      <th
                        colSpan={2}
                        className="px-4 py-1.5 font-bold text-center border-b border-border text-foreground align-middle"
                      >
                        {t('tbWb.closingBalance')}
                      </th>
                    </tr>
                    <tr className="border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-2 font-bold text-right w-40 md:w-52 border-b border-r border-border text-emerald-700 dark:text-emerald-400 align-middle">
                        {t('tbWb.debit')}
                      </th>
                      <th className="px-4 py-2 font-bold text-right w-40 md:w-52 border-b border-border text-rose-700 dark:text-rose-400 align-middle">
                        {t('tbWb.credit')}
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-border/40">
                    {trialBalanceTree.length === 0 ? (
                      <tr>
                        <td
                          colSpan={3}
                          className="px-6 py-16 text-center text-muted-foreground uppercase tracking-widest text-[11px] align-middle"
                        >
                          {t('tbWb.noRecords')}
                        </td>
                      </tr>
                    ) : (
                      trialBalanceTree.map((group) => {
                        const isGroupCollapsed =
                          viewFormat === 'condensed'
                            ? !collapsedGroups[group.name]
                            : collapsedGroups[group.name] === true;
                        const gKey = `g:${group.id}`;
                        const gSelected =
                          hasNavigated && visibleNavRows[selectedIndex]?.key === gKey;

                        return (
                          <React.Fragment key={group.id}>
                            <tr
                              ref={(el) => {
                                rowRefs.current[gKey] = el;
                              }}
                              onClick={() => onToggleGroupCollapse(group.name)}
                              className={cn(
                                'cursor-pointer transition-colors group border-t border-b border-border/80 font-bold',
                                gSelected
                                  ? 'bg-primary/10 hover:bg-primary/15'
                                  : 'bg-muted/40 dark:bg-card hover:bg-muted/70 dark:hover:bg-muted/30'
                              )}
                            >
                              <td className="px-4 py-2.5 text-foreground border-r border-border align-middle">
                                <div className="flex items-center gap-2">
                                  <span className="text-muted-foreground group-hover:text-foreground transition-transform">
                                    {isGroupCollapsed ? (
                                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                    ) : (
                                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                  </span>
                                  <span className="font-bold text-foreground text-xs uppercase tracking-wide">
                                    {group.name}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-right font-bold text-emerald-700 dark:text-emerald-400 tabular-nums border-r border-border align-middle">
                                {group.debit > 0 ? formatNumber(group.debit) : ''}
                              </td>
                              <td className="px-4 py-2.5 text-right font-bold text-rose-700 dark:text-rose-400 tabular-nums align-middle">
                                {group.credit > 0 ? formatNumber(group.credit) : ''}
                              </td>
                            </tr>

                            {!isGroupCollapsed && (
                              <>
                                {group.subgroups.map((sub) => {
                                  const isSubExpanded = !!expandedSubgroups[sub.id];
                                  const sKey = `s:${sub.id}`;
                                  const sSelected =
                                    hasNavigated && visibleNavRows[selectedIndex]?.key === sKey;
                                  const subStripe = stripeView && flatRowCounter++ % 2 !== 0;

                                  return (
                                    <React.Fragment key={sub.id}>
                                      <tr
                                        ref={(el) => {
                                          rowRefs.current[sKey] = el;
                                        }}
                                        onClick={() => onToggleSubgroupExpand(sub.id)}
                                        className={cn(
                                          'transition-colors group cursor-pointer',
                                          sSelected
                                            ? 'bg-primary/10 hover:bg-primary/15'
                                            : subStripe
                                            ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                            : 'hover:bg-muted/30 dark:hover:bg-muted/20'
                                        )}
                                      >
                                        <td className="py-2 pr-4 pl-8 text-foreground border-r border-border align-middle">
                                          <div className="flex items-center gap-2">
                                            <span className="text-muted-foreground/70 group-hover:text-foreground">
                                              {isSubExpanded ? (
                                                <ChevronDown className="w-3 h-3 shrink-0" />
                                              ) : (
                                                <ChevronRight className="w-3 h-3 shrink-0" />
                                              )}
                                            </span>
                                            <Folder className="w-3 h-3 text-muted-foreground shrink-0" />
                                            <span className="font-semibold text-foreground text-[11px]">
                                              {sub.name}
                                            </span>
                                            <span className="text-[10px] text-muted-foreground font-normal tabular-nums">
                                              ({sub.ledgers.length})
                                            </span>
                                          </div>
                                        </td>
                                        <td className="px-4 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums border-r border-border align-middle">
                                          {sub.debit > 0 ? formatNumber(sub.debit) : ''}
                                        </td>
                                        <td className="px-4 py-2 text-right font-semibold text-rose-700 dark:text-rose-400 tabular-nums align-middle">
                                          {sub.credit > 0 ? formatNumber(sub.credit) : ''}
                                        </td>
                                      </tr>

                                      {isSubExpanded &&
                                        sub.ledgers.map((ledger) => {
                                          const slKey = `sl:${sub.id}:${ledger.id}`;
                                          const slSelected =
                                            hasNavigated && visibleNavRows[selectedIndex]?.key === slKey;
                                          const lStripe = stripeView && flatRowCounter++ % 2 !== 0;

                                          return (
                                            <tr
                                              key={ledger.id}
                                              ref={(el) => {
                                                rowRefs.current[slKey] = el;
                                              }}
                                              onClick={() => onOpenLedger(ledger.id)}
                                              className={cn(
                                                'transition-colors group cursor-pointer text-[11px]',
                                                slSelected
                                                  ? 'bg-primary/10 hover:bg-primary/15'
                                                  : lStripe
                                                  ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                                  : 'hover:bg-foreground/5'
                                              )}
                                            >
                                              <td className="py-1.5 pr-4 pl-14 text-muted-foreground group-hover:text-primary border-r border-border italic align-middle">
                                                <div className="flex items-center justify-between gap-2">
                                                  <div className="flex items-center gap-2 min-w-0">
                                                    <FileText className="w-3 h-3 text-muted-foreground/60 shrink-0" />
                                                    <span className="truncate">{ledger.name}</span>
                                                    {ledger.alias && (
                                                      <span className="text-[10px] opacity-75 font-normal">
                                                        ({ledger.alias})
                                                      </span>
                                                    )}
                                                  </div>
                                                  <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 text-primary shrink-0 transition-opacity" />
                                                </div>
                                              </td>
                                              <td className="px-4 py-1.5 text-right font-normal text-emerald-700/90 dark:text-emerald-400/90 group-hover:text-foreground tabular-nums border-r border-border align-middle">
                                                {ledger.debit > 0 ? formatNumber(ledger.debit) : ''}
                                              </td>
                                              <td className="px-4 py-1.5 text-right font-normal text-rose-700/90 dark:text-rose-400/90 group-hover:text-foreground tabular-nums align-middle">
                                                {ledger.credit > 0 ? formatNumber(ledger.credit) : ''}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                    </React.Fragment>
                                  );
                                })}

                                {group.directLedgers.map((ledger) => {
                                  const dlKey = `dl:${group.id}:${ledger.id}`;
                                  const dlSelected =
                                    hasNavigated && visibleNavRows[selectedIndex]?.key === dlKey;
                                  const dStripe = stripeView && flatRowCounter++ % 2 !== 0;

                                  return (
                                    <tr
                                      key={ledger.id}
                                      ref={(el) => {
                                        rowRefs.current[dlKey] = el;
                                      }}
                                      onClick={() => onOpenLedger(ledger.id)}
                                      className={cn(
                                        'transition-colors group cursor-pointer text-[11px]',
                                        dlSelected
                                          ? 'bg-primary/10 hover:bg-primary/15'
                                          : dStripe
                                          ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                          : 'hover:bg-foreground/5'
                                      )}
                                    >
                                      <td className="py-2 pr-4 pl-8 text-foreground group-hover:text-primary border-r border-border italic font-normal align-middle">
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <FileText className="w-3 h-3 text-muted-foreground/60 shrink-0" />
                                            <span className="truncate">{ledger.name}</span>
                                            {ledger.alias && (
                                              <span className="text-[10px] text-muted-foreground font-normal">
                                                ({ledger.alias})
                                              </span>
                                            )}
                                          </div>
                                          <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 text-primary shrink-0 transition-opacity" />
                                        </div>
                                      </td>
                                      <td className="px-4 py-2 text-right font-normal text-emerald-700 dark:text-emerald-400 tabular-nums border-r border-border align-middle">
                                        {ledger.debit > 0 ? formatNumber(ledger.debit) : ''}
                                      </td>
                                      <td className="px-4 py-2 text-right font-normal text-rose-700 dark:text-rose-400 tabular-nums align-middle">
                                        {ledger.credit > 0 ? formatNumber(ledger.credit) : ''}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}

                    {profitAndLossRow && profitAndLossRow.isExplicitLedger && (
                      <tr className="border-t border-border font-normal italic text-foreground hover:bg-muted/20">
                        <td className="px-4 py-2.5 border-r border-border align-middle">
                          <div className="flex items-center gap-2">
                            <span className="w-3.5 h-3.5 shrink-0" />
                            <span>{profitAndLossRow.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums border-r border-border text-emerald-700 dark:text-emerald-400 align-middle">
                          {profitAndLossRow.debit > 0 ? formatNumber(profitAndLossRow.debit) : ''}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-rose-700 dark:text-rose-400 align-middle">
                          {profitAndLossRow.credit > 0 ? formatNumber(profitAndLossRow.credit) : ''}
                        </td>
                      </tr>
                    )}
                    {profitAndLossRow && !profitAndLossRow.isExplicitLedger && (
                      <tr className="border-t border-border bg-muted/15 text-muted-foreground italic">
                        <td colSpan={3} className="px-4 py-2 text-[11px] align-middle">
                          <div className="flex items-center justify-between gap-2">
                            <span>{profitAndLossRow.name}</span>
                            <span className="font-semibold tabular-nums text-foreground">
                              {profitAndLossRow.credit > 0
                                ? `Net Profit: ৳ ${formatNumber(profitAndLossRow.credit)}`
                                : `Net Loss: ৳ ${formatNumber(profitAndLossRow.debit)}`}
                            </span>
                          </div>
                        </td>
                      </tr>
                    )}

                    {totalsAndDiff.hasDiff && (
                      <tr className="border-t border-border font-normal italic text-foreground hover:bg-rose-500/5">
                        <td className="px-4 py-2.5 border-r border-border text-muted-foreground align-middle">
                          <div className="flex items-center gap-2">
                            <span className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('tbWb.openingDiff')}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right text-foreground font-semibold tabular-nums border-r border-border align-middle">
                          {totalsAndDiff.diffDebit > 0 ? formatNumber(totalsAndDiff.diffDebit) : ''}
                        </td>
                        <td className="px-4 py-2.5 text-right text-foreground font-semibold tabular-nums align-middle">
                          {totalsAndDiff.diffCredit > 0 ? formatNumber(totalsAndDiff.diffCredit) : ''}
                        </td>
                      </tr>
                    )}
                  </tbody>

                  <tfoot className="sticky bottom-0 z-20 bg-muted/85 dark:bg-card/95 backdrop-blur-md border-t-2 border-b-4 border-double border-foreground/80 font-bold text-foreground">
                    <tr>
                      <td className="px-4 py-3 border-r border-border uppercase tracking-widest text-xs align-middle">
                        <span className="font-extrabold">{t('tbWb.grandTotal')}</span>
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-700 dark:text-emerald-400 font-extrabold text-xs tabular-nums border-r border-border align-middle">
                        {formatNumber(totalsAndDiff.grandTotalDebit)}
                      </td>
                      <td className="px-4 py-3 text-right text-rose-700 dark:text-rose-400 font-extrabold text-xs tabular-nums align-middle">
                        {formatNumber(totalsAndDiff.grandTotalCredit)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
