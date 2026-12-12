import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Filter,
  FolderOpen,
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

interface GroupSummaryWorkbenchProps {
  loading: boolean;
  groups: any[];
  selectedGroup: string;
  onSelectGroup: (id: string) => void;
  selectedGroupObj: any;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  searchTerm: string;
  onSearchTermChange: (val: string) => void;
  showZeroBalance: boolean;
  onShowZeroBalanceChange: (val: boolean) => void;
  showNegativeOnly: boolean;
  onShowNegativeOnlyChange: (val: boolean) => void;
  filteredLedgers: any[];
  metrics: {
    totalCount: number;
    zeroCount: number;
    activeCount: number;
    negativeCount: number;
  };
  checkIsNegative: (ledger: any) => boolean;
  isLiabilityOrIncomeGroup: boolean;
  totalOpening: number;
  totalDebit: number;
  totalCredit: number;
  totalClosing: number;
  stripeView: boolean;
  onToggleStripeView: () => void;
  onRefresh: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
  onOpenLedger: (ledgerId: string) => void;
}

export const GroupSummaryWorkbench: React.FC<GroupSummaryWorkbenchProps> = ({
  loading,
  groups,
  selectedGroup,
  onSelectGroup,
  selectedGroupObj,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  searchTerm,
  onSearchTermChange,
  showZeroBalance,
  onShowZeroBalanceChange,
  showNegativeOnly,
  onShowNegativeOnlyChange,
  filteredLedgers,
  metrics,
  checkIsNegative,
  isLiabilityOrIncomeGroup,
  totalOpening,
  totalDebit,
  totalCredit,
  totalClosing,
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
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);

  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const filterMode = showNegativeOnly ? 'negative' : showZeroBalance ? 'all' : 'active';

  const handleFilterModeChange = (mode: 'active' | 'all' | 'negative') => {
    if (mode === 'active') {
      onShowNegativeOnlyChange(false);
      onShowZeroBalanceChange(false);
    } else if (mode === 'all') {
      onShowNegativeOnlyChange(false);
      onShowZeroBalanceChange(true);
    } else {
      onShowNegativeOnlyChange(true);
    }
  };

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && filteredLedgers.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [filteredLedgers.length, hasNavigated]
  );

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [selectedGroup, searchTerm, showZeroBalance, showNegativeOnly, startDate, endDate]);

  useEffect(() => {
    if (!hasNavigated) return;
    rowRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' });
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

      if (filteredLedgers.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < filteredLedgers.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredLedgers.length - 1));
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
        const selected = filteredLedgers[selectedIndex];
        if (selected?.id) {
          e.preventDefault();
          onOpenLedger(selected.id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredLedgers, hasNavigated, onOpenLedger, onSearchTermChange, openMenu, searchTerm, selectedIndex]);

  const sortedGroups = [...groups].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const groupNameLower = (selectedGroupObj?.name || '').toLowerCase().trim();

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
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          {/* Group Selector + Dates + Search + Balance Mode */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative w-44 sm:w-52 shrink-0">
              <FolderOpen
                className={cn(
                  'w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none',
                  !selectedGroup ? 'text-primary' : 'text-muted-foreground'
                )}
              />
              <select
                value={selectedGroup}
                onChange={(e) => onSelectGroup(e.target.value)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('grpSum.selectGroup')}
                className={cn(
                  'w-full h-8 bg-background border rounded-lg pl-8 pr-6 text-xs font-semibold text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate transition-all',
                  !selectedGroup
                    ? 'ring-2 ring-primary/50 border-primary bg-primary/5'
                    : 'border-border'
                )}
              >
                <option value="">{t('grpSum.selectGroup')}</option>
                {sortedGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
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

            <div className="relative flex-1 min-w-[150px]">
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
                placeholder={t('grpSum.searchPlaceholder')}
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
                value={filterMode}
                onChange={(e) => handleFilterModeChange(e.target.value as 'active' | 'all' | 'negative')}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('grpSum.activeLedgers')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="active">
                  {t('grpSum.activeLedgers')} ({metrics.activeCount})
                </option>
                <option value="all">
                  {t('grpSum.allLedgers')} ({metrics.totalCount})
                </option>
                <option value="negative">
                  {t('grpSum.negativeLedgers')} ({metrics.negativeCount})
                </option>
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
                <div className="absolute right-0 mt-1.5 w-64 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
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
                      const next = !showZeroBalance;
                      onShowZeroBalanceChange(next);
                      if (next && showNegativeOnly) onShowNegativeOnlyChange(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span className="truncate">{t('grpSum.zeroFilterToggle')}</span>
                    <span
                      className={cn(
                        'text-[10px] shrink-0',
                        showZeroBalance
                          ? 'px-1.5 py-0.5 rounded font-bold bg-emerald-600 text-white'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {showZeroBalance ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onShowNegativeOnlyChange(!showNegativeOnly)}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span className="truncate">{t('grpSum.negativeFilterToggle')}</span>
                    <span
                      className={cn(
                        'text-[10px] shrink-0',
                        showNegativeOnly
                          ? 'px-1.5 py-0.5 rounded font-bold bg-amber-600 text-white'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {showNegativeOnly ? t('wb.on') : t('wb.off')}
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
                <div className="absolute right-0 mt-1.5 w-48 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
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
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onShowZeroBalanceChange(false);
                      onShowNegativeOnlyChange(false);
                      onSearchTermChange('');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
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

      {/* Full-Height Data Container */}
      <div className="flex-1 min-h-0 p-4 lg:p-5 flex flex-col gap-3 overflow-hidden">
        {showNegativeOnly && (
          <div className="flex-none px-4 py-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-center justify-between text-xs text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {t('grpSum.negativeBanner', { group: selectedGroupObj?.name || '' })}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onShowNegativeOnlyChange(false)}
              className="underline text-[11px] font-bold ml-2 cursor-pointer"
            >
              {t('grpSum.viewAll')}
            </button>
          </div>
        )}

        <div id="group-summary-report" className="flex-1 min-h-0 flex flex-col">
          {loading ? (
            <div className="flex-1 min-h-0 bg-card border border-border rounded-xl p-4 shadow-xs overflow-auto">
              <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
            </div>
          ) : !selectedGroup ? (
            <div className="bg-card border border-border rounded-xl shadow-xs flex-1 min-h-0 flex flex-col items-center justify-center p-8 text-center">
              <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center mb-3">
                <FolderOpen className="w-6 h-6 text-primary" />
              </div>
              <p className="text-sm font-bold text-foreground mb-1">{t('grpSum.selectGroup')}</p>
              <p className="text-xs text-muted-foreground max-w-sm">
                {t('grpSum.pleaseSelectGroup')}
              </p>
            </div>
          ) : (
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-x-auto flex flex-col">
                <div className="flex-1 min-h-0 flex flex-col min-w-[760px]">
                  <div className="flex-1 min-h-0 overflow-y-auto">
                    <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                      <colgroup>
                        <col />
                        <col className="w-[155px]" />
                        <col className="w-[140px]" />
                        <col className="w-[140px]" />
                        <col className="w-[165px]" />
                      </colgroup>
                      <thead className="sticky top-0 z-10 bg-muted/90 dark:bg-card/95 backdrop-blur-md shadow-xs">
                        <tr className="border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                          <th className="px-4 py-2.5 font-bold text-foreground border-b border-border align-middle">
                            {t('ledger.ledgerName')}
                          </th>
                          <th className="px-4 py-2.5 font-bold text-foreground text-right border-b border-border align-middle">
                            {t('grpSum.opening')}
                          </th>
                          <th className="px-4 py-2.5 font-bold text-emerald-700 dark:text-emerald-400 text-right border-b border-border align-middle">
                            {t('reports.debit')}
                          </th>
                          <th className="px-4 py-2.5 font-bold text-rose-700 dark:text-rose-400 text-right border-b border-border align-middle">
                            {t('reports.credit')}
                          </th>
                          <th className="px-4 py-2.5 font-bold text-foreground text-right border-b border-border align-middle">
                            {t('grpSum.closing')}
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-border/50 text-xs text-foreground">
                    {filteredLedgers.length > 0 ? (
                      filteredLedgers.map((l, idx) => {
                        const op = Number(l.openingBalance || 0);
                        const opAbs = Math.abs(op);
                        const opIsZero = opAbs < 0.005;
                        const opIsDr = op > 0;

                        const cl = Number(l.closingBalance ?? l.current_balance ?? 0);
                        const clAbs = Math.abs(cl);
                        const clIsZero = clAbs < 0.005;
                        const clIsDr = cl > 0;
                        const isNeg = checkIsNegative(l);
                        const isSelected = hasNavigated && selectedIndex === idx;
                        const isStripe = stripeView && idx % 2 !== 0;

                        return (
                          <tr
                            key={l.id}
                            ref={(el) => {
                              rowRefs.current[idx] = el;
                            }}
                            onMouseEnter={() => setSelectedIndex(idx)}
                            onClick={() => onOpenLedger(l.id)}
                            className={cn(
                              'transition-colors cursor-pointer group',
                              isSelected
                                ? 'bg-primary/10 hover:bg-primary/15'
                                : isNeg
                                ? 'bg-amber-500/5 hover:bg-amber-500/10'
                                : isStripe
                                ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                : 'hover:bg-muted/40',
                              clIsZero && 'opacity-80'
                            )}
                          >
                            <td className="px-4 py-2.5 align-middle">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="truncate font-medium group-hover:text-primary transition-colors">
                                    {l.name}
                                  </span>
                                  {isNeg && (
                                    <span
                                      className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400 shrink-0"
                                      title={
                                        isLiabilityOrIncomeGroup
                                          ? t('grpSum.negativeCreditorTip')
                                          : t('grpSum.negativeDebtorTip')
                                      }
                                    >
                                      <AlertTriangle className="w-3 h-3" />
                                      <span>{t('grpSum.negativeBadge')}</span>
                                    </span>
                                  )}
                                </div>
                                {l.group_name &&
                                  l.group_name.toLowerCase().trim() !== groupNameLower && (
                                    <span className="text-[10px] font-mono text-muted-foreground hidden sm:inline-block shrink-0">
                                      {l.group_name}
                                    </span>
                                  )}
                              </div>
                            </td>

                            <td className="px-4 py-2.5 font-mono text-right tabular-nums align-middle">
                              {!opIsZero ? (
                                <span
                                  className={cn(
                                    'font-semibold',
                                    opIsDr
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  )}
                                >
                                  {formatCurrency(opAbs)} {opIsDr ? 'Dr' : 'Cr'}
                                </span>
                              ) : (
                                <span className="text-muted-foreground/60">-</span>
                              )}
                            </td>

                            <td className="px-4 py-2.5 text-emerald-600 dark:text-emerald-400 font-mono text-right font-semibold tabular-nums align-middle">
                              {l.debit !== 0 ? (
                                formatCurrency(l.debit)
                              ) : (
                                <span className="text-muted-foreground/60">-</span>
                              )}
                            </td>

                            <td className="px-4 py-2.5 text-rose-600 dark:text-rose-400 font-mono text-right font-semibold tabular-nums align-middle">
                              {l.credit !== 0 ? (
                                formatCurrency(l.credit)
                              ) : (
                                <span className="text-muted-foreground/60">-</span>
                              )}
                            </td>

                            <td className="px-4 py-2.5 font-bold font-mono text-right tabular-nums align-middle">
                              {!clIsZero ? (
                                <span
                                  className={cn(
                                    clIsDr
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  )}
                                >
                                  {formatCurrency(clAbs)} {clIsDr ? 'Dr' : 'Cr'}
                                </span>
                              ) : (
                                <span className="text-muted-foreground font-normal">
                                  {formatCurrency(0)}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-6 py-14 text-center text-muted-foreground text-xs align-middle"
                        >
                          <div className="max-w-md mx-auto space-y-2">
                            <p className="font-semibold text-foreground">
                              {showNegativeOnly
                                ? t('grpSum.noNegativeLedgers')
                                : t('grpSum.noLedgersFound')}
                            </p>
                            {!showZeroBalance && metrics.zeroCount > 0 && !showNegativeOnly && (
                              <p className="text-[11px] text-muted-foreground">
                                {t('grpSum.zeroBalanceHint', { count: metrics.zeroCount })}
                              </p>
                            )}
                            {(!showZeroBalance || showNegativeOnly) && (
                              <button
                                type="button"
                                onClick={() => {
                                  onShowZeroBalanceChange(true);
                                  onShowNegativeOnlyChange(false);
                                }}
                                className="mt-2 px-3 py-1.5 bg-primary text-primary-foreground text-xs font-bold rounded-lg cursor-pointer"
                              >
                                {t('grpSum.showAllLedgers')}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                      </tbody>
                    </table>
                  </div>

                  {filteredLedgers.length > 0 && (
                    <div className="flex-none mt-auto bg-muted/85 dark:bg-card/95 backdrop-blur-md border-t-2 border-border">
                      <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                        <colgroup>
                          <col />
                          <col className="w-[155px]" />
                          <col className="w-[140px]" />
                          <col className="w-[140px]" />
                          <col className="w-[165px]" />
                        </colgroup>
                        <tfoot className="font-bold">
                          <tr>
                            <td className="px-4 py-3 text-[11px] uppercase tracking-wider text-foreground align-middle">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] text-muted-foreground font-mono font-normal">
                                  {t('grpSum.recordsCount', { count: filteredLedgers.length })}
                                </span>
                                <span>{t('grpSum.grandTotal')}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums align-middle">
                              <span
                                className={cn(
                                  totalOpening >= 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                )}
                              >
                                {formatCurrency(Math.abs(totalOpening))}{' '}
                                {totalOpening >= 0 ? 'Dr' : 'Cr'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right text-emerald-600 dark:text-emerald-400 font-mono text-xs tabular-nums align-middle">
                              {formatCurrency(totalDebit)}
                            </td>
                            <td className="px-4 py-3 text-right text-rose-600 dark:text-rose-400 font-mono text-xs tabular-nums align-middle">
                              {formatCurrency(totalCredit)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums align-middle">
                              <span
                                className={cn(
                                  totalClosing >= 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                )}
                              >
                                {formatCurrency(Math.abs(totalClosing))}{' '}
                                {totalClosing >= 0 ? 'Dr' : 'Cr'}
                              </span>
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
