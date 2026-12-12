import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  FileSpreadsheet,
  Filter,
  Mail,
  Printer,
  RotateCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatCurrency } from '../../lib/utils';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

export interface CashBankSideTotals {
  openingDr: number;
  openingCr: number;
  debit: number;
  credit: number;
  closingDr: number;
  closingCr: number;
}

interface CashBankBooksWorkbenchProps {
  loading: boolean;
  dateRange: { from: string; to: string };
  onDateRangeChange: (next: { from: string; to: string }) => void;
  searchTerm: string;
  onSearchTermChange: (val: string) => void;
  allGroupNames: string[];
  selectedGroupFilter: string;
  onSelectedGroupFilterChange: (val: string) => void;
  groupedData: Record<string, { items: any[] } & CashBankSideTotals>;
  filteredGroups: string[];
  expandedGroups: Set<string>;
  onToggleGroup: (group: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  grandTotals: CashBankSideTotals;
  stripeView: boolean;
  onToggleStripeView: () => void;
  onRefresh: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
  onOpenLedger: (ledgerId: string) => void;
}

type CbNavRow =
  | { kind: 'group'; key: string; group: string }
  | { kind: 'ledger'; key: string; ledgerId: string };

export const CashBankBooksWorkbench: React.FC<CashBankBooksWorkbenchProps> = ({
  loading,
  dateRange,
  onDateRangeChange,
  searchTerm,
  onSearchTermChange,
  allGroupNames,
  selectedGroupFilter,
  onSelectedGroupFilterChange,
  groupedData,
  filteredGroups,
  expandedGroups,
  onToggleGroup,
  onExpandAll,
  onCollapseAll,
  grandTotals,
  stripeView,
  onToggleStripeView,
  onRefresh,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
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

  const navRows = useMemo<CbNavRow[]>(() => {
    const out: CbNavRow[] = [];
    filteredGroups.forEach((group) => {
      out.push({ kind: 'group', key: `g:${group}`, group });
      if (expandedGroups.has(group)) {
        (groupedData[group]?.items || []).forEach((s: any) => {
          out.push({ kind: 'ledger', key: `l:${group}:${s.id}`, ledgerId: s.id });
        });
      }
    });
    return out;
  }, [filteredGroups, expandedGroups, groupedData]);

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && navRows.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [hasNavigated, navRows.length]
  );

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [searchTerm, selectedGroupFilter, dateRange.from, dateRange.to]);

  useEffect(() => {
    if (!hasNavigated) return;
    const item = navRows[selectedIndex];
    if (item) {
      rowRefs.current[item.key]?.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex, hasNavigated, navRows]);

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
        if (searchTerm) {
          e.preventDefault();
          onSearchTermChange('');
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

      if (navRows.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < navRows.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : navRows.length - 1));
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
        const item = navRows[selectedIndex];
        if (!item) return;
        e.preventDefault();
        if (item.kind === 'group') {
          onToggleGroup(item.group);
        } else {
          onOpenLedger(item.ledgerId);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasNavigated, navRows, onOpenLedger, onSearchTermChange, onToggleGroup, openMenu, searchTerm, selectedIndex]);

  const renderLedgerBalance = (val: number) => {
    const abs = Math.abs(val);
    if (abs < 0.005) {
      return <span className="text-muted-foreground font-normal">{formatCurrency(0)}</span>;
    }
    const isDr = val > 0;
    return (
      <span
        className={cn(
          isDr ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
        )}
      >
        {formatCurrency(abs)} {isDr ? 'Dr' : 'Cr'}
      </span>
    );
  };

  const renderSideTotals = (dr: number, cr: number) => {
    const hasDr = dr >= 0.005;
    const hasCr = cr >= 0.005;
    if (!hasDr && !hasCr) {
      return <span className="text-muted-foreground font-normal">{formatCurrency(0)}</span>;
    }
    return (
      <div className="flex flex-col items-end justify-center gap-0.5">
        {hasDr && (
          <span className="text-emerald-600 dark:text-emerald-400">
            {formatCurrency(dr)} Dr
          </span>
        )}
        {hasCr && (
          <span className="text-rose-600 dark:text-rose-400">
            {formatCurrency(cr)} Cr
          </span>
        )}
      </div>
    );
  };

  let stripeIdx = 0;

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col h-full flex-1 min-h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Sticky Workbench Toolbar */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Date Range + Search + Group Filter */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="w-[126px] shrink-0">
              <DateInput
                value={dateRange.from}
                onChange={(val) => onDateRangeChange({ ...dateRange, from: val })}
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
                value={dateRange.to}
                onChange={(val) => onDateRangeChange({ ...dateRange, to: val })}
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
                placeholder={t('cbWb.searchPlaceholder')}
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

            <div className="relative w-36 xl:w-44 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={selectedGroupFilter}
                onChange={(e) => onSelectedGroupFilterChange(e.target.value)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('cbWb.allGroups')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="ALL">{t('cbWb.allGroups')}</option>
                {allGroupNames.map((gName) => (
                  <option key={gName} value={gName}>
                    {gName}
                  </option>
                ))}
              </select>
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
                    disabled={loading}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <RotateCw className={cn('w-3.5 h-3.5 text-muted-foreground', loading && 'animate-spin text-primary')} />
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
                    <span>{t('cbWb.expandAll')}</span>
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
                    <span>{t('cbWb.collapseAll')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Height Data Container */}
      <div className="flex-1 min-h-0 p-4 lg:p-5 flex flex-col overflow-hidden">
        <div id="cash-bank-report" className="flex-1 min-h-0 flex flex-col">
          {loading ? (
            <div className="flex-1 min-h-0 bg-card border border-border rounded-xl p-4 shadow-xs overflow-auto">
              <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
            </div>
          ) : (
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-x-auto flex flex-col">
                <div className="flex-1 min-h-0 flex flex-col min-w-[780px]">
                  <div className="flex-1 min-h-0 overflow-y-auto">
                    <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                      <colgroup>
                        <col />
                        <col className="w-[155px]" />
                        <col className="w-[135px]" />
                        <col className="w-[135px]" />
                        <col className="w-[155px]" />
                      </colgroup>
                      <thead className="sticky top-0 z-10 bg-muted/90 dark:bg-card/95 backdrop-blur-md shadow-xs">
                        <tr className="border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          <th className="px-4 py-2.5 text-foreground border-b border-border align-middle">
                        {t('cbWb.particulars')}
                      </th>
                      <th className="px-4 py-2.5 text-right text-foreground border-b border-border align-middle">
                        {t('cbWb.openingBalance')}
                      </th>
                      <th className="px-4 py-2.5 text-right text-emerald-700 dark:text-emerald-400 border-b border-border align-middle">
                        {t('cbWb.debit')}
                      </th>
                      <th className="px-4 py-2.5 text-right text-rose-700 dark:text-rose-400 border-b border-border align-middle">
                        {t('cbWb.credit')}
                      </th>
                      <th className="px-4 py-2.5 text-right text-foreground border-b border-border align-middle">
                        {t('cbWb.closingBalance')}
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-border/50 text-xs text-foreground">
                    {filteredGroups.length > 0 ? (
                      filteredGroups.map((group) => {
                        const gData = groupedData[group];
                        const isExpanded = expandedGroups.has(group);
                        const gKey = `g:${group}`;
                        const gSelected = hasNavigated && navRows[selectedIndex]?.key === gKey;

                        return (
                          <React.Fragment key={group}>
                            <tr
                              ref={(el) => {
                                rowRefs.current[gKey] = el;
                              }}
                              onClick={() => onToggleGroup(group)}
                              className={cn(
                                'cursor-pointer transition-colors font-bold',
                                gSelected
                                  ? 'bg-primary/10 hover:bg-primary/15'
                                  : 'bg-muted/35 hover:bg-muted/60'
                              )}
                            >
                              <td className="px-4 py-2.5 text-foreground align-middle">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={cn(
                                      'w-4 h-4 flex items-center justify-center transition-transform text-muted-foreground shrink-0',
                                      isExpanded && 'rotate-90'
                                    )}
                                  >
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </span>
                                  <span>{group}</span>
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums align-middle">
                                {renderSideTotals(gData.openingDr, gData.openingCr)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 align-middle">
                                {formatCurrency(gData.debit)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400 align-middle">
                                {formatCurrency(gData.credit)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums align-middle">
                                {renderSideTotals(gData.closingDr, gData.closingCr)}
                              </td>
                            </tr>

                            {isExpanded &&
                              gData.items.map((s: any) => {
                                const lKey = `l:${group}:${s.id}`;
                                const lSelected =
                                  hasNavigated && navRows[selectedIndex]?.key === lKey;
                                const isStripe = stripeView && stripeIdx++ % 2 !== 0;

                                return (
                                  <tr
                                    key={s.id}
                                    ref={(el) => {
                                      rowRefs.current[lKey] = el;
                                    }}
                                    onClick={() => onOpenLedger(s.id)}
                                    className={cn(
                                      'cursor-pointer transition-colors',
                                      lSelected
                                        ? 'bg-primary/10 hover:bg-primary/15'
                                        : isStripe
                                        ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                        : 'hover:bg-muted/40'
                                    )}
                                  >
                                    <td className="pl-10 pr-4 py-2 text-muted-foreground hover:text-primary italic align-middle">
                                      {s.name}
                                    </td>
                                    <td className="px-4 py-2 text-right font-mono tabular-nums align-middle">
                                      {renderLedgerBalance(s.openingBalance)}
                                    </td>
                                    <td className="px-4 py-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 align-middle">
                                      {formatCurrency(s.debit)}
                                    </td>
                                    <td className="px-4 py-2 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400 align-middle">
                                      {formatCurrency(s.credit)}
                                    </td>
                                    <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums align-middle">
                                      {renderLedgerBalance(s.closingBalance)}
                                    </td>
                                  </tr>
                                );
                              })}
                          </React.Fragment>
                        );
                      })
                    ) : (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-6 py-14 text-center text-muted-foreground text-xs align-middle"
                        >
                          {t('cbWb.noLedgers')}
                        </td>
                      </tr>
                    )}
                    </tbody>
                    </table>
                  </div>

                  {filteredGroups.length > 0 && (
                    <div className="flex-none mt-auto bg-muted/85 dark:bg-card/95 backdrop-blur-md border-t-2 border-border">
                      <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                        <colgroup>
                          <col />
                          <col className="w-[155px]" />
                          <col className="w-[135px]" />
                          <col className="w-[135px]" />
                          <col className="w-[155px]" />
                        </colgroup>
                        <tfoot className="font-bold">
                          <tr>
                            <td className="px-4 py-3 text-[11px] uppercase tracking-wider text-foreground align-middle">
                              {t('cbWb.grandTotal')}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums align-middle">
                              {renderSideTotals(grandTotals.openingDr, grandTotals.openingCr)}
                            </td>
                            <td className="px-4 py-3 text-right text-emerald-600 dark:text-emerald-400 font-mono text-xs tabular-nums align-middle">
                              {formatCurrency(grandTotals.debit)}
                            </td>
                            <td className="px-4 py-3 text-right text-rose-600 dark:text-rose-400 font-mono text-xs tabular-nums align-middle">
                              {formatCurrency(grandTotals.credit)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums align-middle">
                              {renderSideTotals(grandTotals.closingDr, grandTotals.closingCr)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
