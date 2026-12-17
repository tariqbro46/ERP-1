import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  Eye,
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
import { cn, formatNumber } from '../../lib/utils';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { FinancialReportUiConfig } from './FinancialReportConfigModal';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

interface BalanceSheetWorkbenchProps {
  asOnDate: string;
  onAsOnDateChange: (val: string) => void;
  loading: boolean;
  liabilityGroups: any[];
  assetGroups: any[];
  openingBalanceDiff: number;
  finalBalanceValue: number;
  totalLiabilities?: number;
  totalAssets?: number;
  balanceMismatch?: number;
  uiConfig: FinancialReportUiConfig;
  isModalOpen: boolean;
  onToggleStripeView: () => void;
  onOpenConfig: () => void;
  onRefresh: () => void;
  onFullPageView: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
  onNavigate: (to: string) => void;
}

type BsFlatRow = {
  id: string;
  side: 'liability' | 'asset';
  name: string;
  amount: number;
  isPrimary: boolean;
  isSub: boolean;
  isAdjustment?: boolean;
  isNegative?: boolean;
  groupName?: string;
  subCount?: number;
  route?: string;
};

export const BalanceSheetWorkbench: React.FC<BalanceSheetWorkbenchProps> = ({
  asOnDate,
  onAsOnDateChange,
  loading,
  liabilityGroups,
  assetGroups,
  openingBalanceDiff,
  finalBalanceValue,
  totalLiabilities,
  totalAssets,
  balanceMismatch = 0,
  uiConfig,
  isModalOpen,
  onToggleStripeView,
  onOpenConfig,
  onRefresh,
  onFullPageView,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onEmailReport,
  onNavigate,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);

  const [query, setQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<'all' | 'liability' | 'asset'>('all');
  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [selectedFlatIdx, setSelectedFlatIdx] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const toggleGroupCollapse = (key: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const expandAllGroups = () => setCollapsedGroups(new Set());

  const collapseAllGroups = () => {
    const keys = new Set<string>();
    liabilityGroups.forEach((g) => keys.add(`L:${g.name}`));
    assetGroups.forEach((g) => keys.add(`A:${g.name}`));
    setCollapsedGroups(keys);
  };

  const buildRows = (
    groups: any[],
    side: 'liability' | 'asset'
  ): BsFlatRow[] => {
    const q = query.trim().toLowerCase();
    const out: BsFlatRow[] = [];
    const prefix = side === 'liability' ? 'L' : 'A';

    groups.forEach((group) => {
      const rawGroupTotal = Number(group.total || 0);
      const groupAmt = Math.abs(rawGroupTotal);
      const allSubs: any[] = Array.isArray(group.subItems) ? group.subItems : [];
      const visibleSubs = allSubs.filter((sub) => {
        if (uiConfig.hideZeroRows && Math.abs(Number(sub.balance || 0)) === 0) {
          return false;
        }
        if (!q) return true;
        return (
          (sub.name || '').toLowerCase().includes(q) ||
          (group.name || '').toLowerCase().includes(q)
        );
      });

      const groupMatches = !q || (group.name || '').toLowerCase().includes(q) || visibleSubs.length > 0;
      if (!groupMatches) return;
      if (uiConfig.hideZeroRows && groupAmt === 0 && visibleSubs.length === 0) return;

      const groupKey = `${prefix}:${group.name}`;
      const primaryRoute =
        side === 'liability' && group.isPLContainer
          ? `/reports/pl?to=${asOnDate}`
          : `/reports/group-summary?groupId=${group.groupId || ''}&groupName=${encodeURIComponent(group.name)}&to=${asOnDate}`;

      out.push({
        id: groupKey,
        side,
        name: group.name,
        amount: groupAmt,
        isNegative: rawGroupTotal < 0,
        isPrimary: true,
        isSub: false,
        groupName: groupKey,
        subCount: visibleSubs.length,
        route: primaryRoute,
      });

      const isExpanded = uiConfig.showSubGroups && (q.length > 0 || !collapsedGroups.has(groupKey));
      if (isExpanded) {
        visibleSubs.forEach((sub: any) => {
          const rawBal = Number(sub.balance || 0);
          let subRoute = `/reports/ledger?ledgerId=${sub.id}`;
          if (side === 'liability' && sub.isPLSub) {
            subRoute = `/reports/pl?to=${asOnDate}`;
          } else if (side === 'asset' && sub.type === 'Stock') {
            subRoute = `/reports/stock?to=${asOnDate}`;
          } else if (sub.groupId) {
            subRoute = `/reports/group-summary?groupId=${sub.groupId}&groupName=${encodeURIComponent(sub.name)}&to=${asOnDate}`;
          }

          out.push({
            id: `${groupKey}:sub:${sub.name}`,
            side,
            name: sub.name,
            amount: Math.abs(rawBal),
            isPrimary: false,
            isSub: true,
            isNegative: rawBal < 0,
            route: subRoute,
          });
        });
      }
    });

    const diffLabel = t('reports.differenceInOpening');
    if (side === 'liability' && openingBalanceDiff > 0) {
      if (!q || diffLabel.toLowerCase().includes(q) || 'difference in opening balances'.includes(q)) {
        out.push({
          id: 'L:opening_diff',
          side: 'liability',
          name: diffLabel,
          amount: Math.abs(openingBalanceDiff),
          isPrimary: true,
          isSub: false,
          isAdjustment: true,
        });
      }
    }

    if (side === 'asset' && openingBalanceDiff < 0) {
      if (!q || diffLabel.toLowerCase().includes(q) || 'difference in opening balances'.includes(q)) {
        out.push({
          id: 'A:opening_diff',
          side: 'asset',
          name: diffLabel,
          amount: Math.abs(openingBalanceDiff),
          isPrimary: true,
          isSub: false,
          isAdjustment: true,
        });
      }
    }

    return out;
  };

  const liabilityRows = useMemo(
    () => (sideFilter === 'asset' ? [] : buildRows(liabilityGroups, 'liability')),
    [liabilityGroups, openingBalanceDiff, query, sideFilter, uiConfig, collapsedGroups, asOnDate, t]
  );

  const assetRows = useMemo(
    () => (sideFilter === 'liability' ? [] : buildRows(assetGroups, 'asset')),
    [assetGroups, openingBalanceDiff, query, sideFilter, uiConfig, collapsedGroups, asOnDate, t]
  );

  const combinedNavRows = useMemo(
    () => [...liabilityRows, ...assetRows],
    [liabilityRows, assetRows]
  );

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && combinedNavRows.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [combinedNavRows.length, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedFlatIdx(0);
    setHasNavigated(false);
  }, [query, sideFilter, asOnDate, liabilityGroups, assetGroups]);

  useEffect(() => {
    if (!hasNavigated) return;
    rowRefs.current[selectedFlatIdx]?.scrollIntoView({ block: 'nearest' });
  }, [selectedFlatIdx, hasNavigated]);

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
      if (
        target?.closest('[role="dialog"], [data-enterprise-modal="true"], [data-segmented-date="true"]')
      ) {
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
        if (query) {
          e.preventDefault();
          setQuery('');
          setSelectedFlatIdx(0);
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

      if (combinedNavRows.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedFlatIdx((prev) => (prev + 1 < combinedNavRows.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedFlatIdx((prev) => (prev > 0 ? prev - 1 : combinedNavRows.length - 1));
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
        const selected = combinedNavRows[selectedFlatIdx];
        if (selected?.route) {
          e.preventDefault();
          onNavigate(selected.route);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    combinedNavRows,
    hasNavigated,
    isModalOpen,
    onNavigate,
    onOpenConfig,
    openMenu,
    query,
    selectedFlatIdx,
  ]);

  const renderPercent = (amt: number) => {
    if (!uiConfig.showPercentages || finalBalanceValue <= 0) return null;
    const pct = (amt / finalBalanceValue) * 100;
    return (
      <span className="text-[10px] font-mono text-muted-foreground ml-1.5 tabular-nums">
        ({pct.toFixed(1)}%)
      </span>
    );
  };

  const renderSideTable = (
    rows: BsFlatRow[],
    sideTitle: string,
    totalLabel: string,
    navOffset: number,
    sideTotalOverride?: number
  ) => (
    <div className="flex flex-col min-h-[320px] lg:min-h-0 lg:h-full overflow-hidden">
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full text-left border-separate border-spacing-0">
          <thead className="sticky top-0 z-10">
            <tr className="bg-muted/90 backdrop-blur-sm">
              <th className="px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border align-middle">
                {sideTitle}
              </th>
              <th className="px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-40">
                {t('common.amount')} (৳)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50 text-xs">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={2}
                  className="px-4 py-10 text-center text-xs text-muted-foreground align-middle"
                >
                  {t('finWb.noMatchingEntries')}
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const flatIndex = navOffset + idx;
                const isSelected = hasNavigated && selectedFlatIdx === flatIndex;
                const isCollapsed = row.groupName ? collapsedGroups.has(row.groupName) : false;

                return (
                  <tr
                    key={row.id}
                    ref={(el) => {
                      rowRefs.current[flatIndex] = el;
                    }}
                    onMouseEnter={() => setSelectedFlatIdx(flatIndex)}
                    onClick={() => row.route && onNavigate(row.route)}
                    className={cn(
                      'transition-colors',
                      row.route ? 'cursor-pointer' : 'cursor-default',
                      isSelected
                        ? 'bg-primary/10 hover:bg-primary/15'
                        : row.isAdjustment
                        ? 'bg-rose-500/5 hover:bg-rose-500/10'
                        : uiConfig.enableStripeView && idx % 2 !== 0
                        ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                        : 'hover:bg-muted/40'
                    )}
                  >
                    <td
                      className={cn(
                        'px-4 py-2 align-middle',
                        row.isSub && 'pl-9'
                      )}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {row.isPrimary && uiConfig.showSubGroups && (row.subCount || 0) > 0 && row.groupName ? (
                          <button
                            type="button"
                            onClick={(e) => toggleGroupCollapse(row.groupName!, e)}
                            className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
                            aria-label={isCollapsed ? t('repWb.expand') : t('repWb.collapse')}
                          >
                            {isCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        ) : row.isPrimary ? (
                          <span className="w-4 shrink-0" />
                        ) : null}
                        <span
                          className={cn(
                            'truncate',
                            row.isAdjustment
                              ? 'text-xs font-semibold italic text-rose-600 dark:text-rose-400'
                              : row.isPrimary
                              ? 'text-xs font-bold uppercase tracking-tight text-foreground'
                              : 'text-xs italic text-muted-foreground'
                          )}
                        >
                          {row.name}
                        </span>
                      </div>
                    </td>
                    <td
                      className={cn(
                        'px-4 py-2 text-right tabular-nums whitespace-nowrap align-middle',
                        row.isAdjustment
                          ? 'font-bold text-rose-600 dark:text-rose-400'
                          : row.isPrimary
                          ? 'font-bold text-foreground'
                          : 'italic text-muted-foreground'
                      )}
                    >
                      {row.isNegative ? `(-)${formatNumber(row.amount)}` : formatNumber(row.amount)}
                      {renderPercent(row.amount)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Total Row (Pinned) */}
      <div className="flex-none mt-auto px-4 py-3 border-t border-border bg-muted/40 flex items-center justify-between">
        <span className="text-xs font-black uppercase tracking-tight text-foreground">
          {totalLabel}
        </span>
        {(() => {
          const sideTotal = sideTotalOverride ?? finalBalanceValue;
          return (
            <span className="text-sm font-black text-foreground tabular-nums border-b-2 border-double border-foreground py-0.5">
              ৳ {sideTotal < 0 ? `(-)${formatNumber(Math.abs(sideTotal))}` : formatNumber(sideTotal)}
            </span>
          );
        })()}
      </div>
    </div>
  );

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col h-full flex-1 min-h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Sticky Workbench Header */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* As-On Date + Search + Side Filter */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="w-[126px] shrink-0">
              <DateInput
                value={asOnDate}
                onChange={onAsOnDateChange}
                fieldSize="semi-compact"
                ariaLabel={t('reports.asOnDate')}
                onKeyDown={(e) => handleToolbarEnter(e)}
              />
            </div>

            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  setHasNavigated(false);
                  setQuery(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('finWb.searchBalanceSheet')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {query ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      setQuery('');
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

            <div className="relative w-32 xl:w-36 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={sideFilter}
                onChange={(e) => setSideFilter(e.target.value as 'all' | 'liability' | 'asset')}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('finWb.allSides')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="all">{t('finWb.allSides')}</option>
                <option value="liability">{t('finWb.liabilities')}</option>
                <option value="asset">{t('finWb.assets')}</option>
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
                        uiConfig.enableStripeView
                          ? 'px-1.5 py-0.5 rounded font-bold bg-emerald-600 text-white'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {uiConfig.enableStripeView ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>

                  <div className="my-1 border-t border-border/70" />

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenConfig();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('wb.f12Settings')}</span>
                    <kbd className="text-[10px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border">
                      F12
                    </kbd>
                  </button>
                </div>
              )}
            </div>

            {/* Actions Dropdown (No leading 3-dot icon) */}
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

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onFullPageView();
                    }}
                    disabled={loading}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.fullPageView')}</span>
                  </button>

                  {uiConfig.showSubGroups && (
                    <>
                      <div className="my-1 border-t border-border/70" />
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          expandAllGroups();
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <ChevronsUpDown className="w-3.5 h-3.5 text-muted-foreground" />
                        <span>{t('finWb.expandAllGroups')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          collapseAllGroups();
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <ChevronsDownUp className="w-3.5 h-3.5 text-muted-foreground" />
                        <span>{t('finWb.collapseAllGroups')}</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Data Container */}
      <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden no-scrollbar p-3 sm:p-4 lg:p-5 flex flex-col">
        <div id="balance-sheet-report" className="flex-1 min-h-0 flex flex-col">
          {loading ? (
            <div className="flex-1 min-h-0 bg-card border border-border rounded-xl p-4 shadow-xs overflow-auto">
              <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
            </div>
          ) : (
            <div className="flex-1 min-h-0 border border-border bg-card shadow-xs rounded-xl overflow-hidden flex flex-col">
              <div
                className={cn(
                  'grid grid-cols-1 flex-1 min-h-0',
                  sideFilter === 'all' && 'lg:grid-cols-2 lg:divide-x divide-border'
                )}
              >
                {sideFilter !== 'asset' &&
                  renderSideTable(liabilityRows, t('finWb.liabilities'), t('common.total'), 0, totalLiabilities)}
                {sideFilter !== 'liability' &&
                  renderSideTable(assetRows, t('finWb.assets'), t('common.total'), liabilityRows.length, totalAssets)}
              </div>
              {Math.abs(balanceMismatch) > 0.01 && (
                <div className="px-4 py-2 bg-rose-500/10 border-t border-rose-500/30 flex items-center justify-between text-xs font-semibold text-rose-600 dark:text-rose-400">
                  <span>Balance Sheet Discrepancy (Assets − Liabilities)</span>
                  <span className="tabular-nums font-bold">
                    ৳ {balanceMismatch < 0 ? `(-)${formatNumber(Math.abs(balanceMismatch))}` : formatNumber(balanceMismatch)}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
