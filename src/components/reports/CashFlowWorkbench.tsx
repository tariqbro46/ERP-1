import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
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

export interface CashFlowActivityItem {
  name: string;
  amount: number;
}

interface CashFlowWorkbenchProps {
  loading: boolean;
  dateRange: { from: string; to: string };
  onDateRangeChange: (next: { from: string; to: string }) => void;
  operatingActivities: CashFlowActivityItem[];
  investingActivities: CashFlowActivityItem[];
  financingActivities: CashFlowActivityItem[];
  openingBalance: number;
  closingBalance: number;
  totalOperating: number;
  totalInvesting: number;
  totalFinancing: number;
  netCashFlow: number;
  stripeView: boolean;
  onToggleStripeView: () => void;
  onRefresh: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const CashFlowWorkbench: React.FC<CashFlowWorkbenchProps> = ({
  loading,
  dateRange,
  onDateRangeChange,
  operatingActivities,
  investingActivities,
  financingActivities,
  openingBalance,
  closingBalance,
  totalOperating,
  totalInvesting,
  totalFinancing,
  netCashFlow,
  stripeView,
  onToggleStripeView,
  onRefresh,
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

  const [query, setQuery] = useState('');
  const [activityFilter, setActivityFilter] = useState<'all' | 'operating' | 'investing' | 'financing'>('all');
  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);

  const filterList = useCallback(
    (items: CashFlowActivityItem[]) => {
      const q = query.trim().toLowerCase();
      if (!q) return items;
      return items.filter((item) => item.name.toLowerCase().includes(q));
    },
    [query]
  );

  const visibleOperating = useMemo(
    () => (activityFilter === 'all' || activityFilter === 'operating' ? filterList(operatingActivities) : []),
    [activityFilter, filterList, operatingActivities]
  );
  const visibleInvesting = useMemo(
    () => (activityFilter === 'all' || activityFilter === 'investing' ? filterList(investingActivities) : []),
    [activityFilter, filterList, investingActivities]
  );
  const visibleFinancing = useMemo(
    () => (activityFilter === 'all' || activityFilter === 'financing' ? filterList(financingActivities) : []),
    [activityFilter, filterList, financingActivities]
  );

  const handleToolbarEnter = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
  }, []);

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
          searchInputRef.current?.focus();
          return;
        }
        if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.blur();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openMenu, query]);

  const renderSection = (
    title: string,
    items: CashFlowActivityItem[],
    emptyLabel: string,
    netLabel: string,
    netValue: number
  ) => (
    <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-separate border-spacing-0">
          <thead className="sticky top-0 z-10 bg-muted/90 dark:bg-card/95 backdrop-blur-md">
            <tr className="border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-2.5 text-foreground border-b border-border align-middle">
                {title}
              </th>
              <th className="px-4 py-2.5 text-right text-foreground border-b border-border align-middle w-48">
                {t('cfWb.amount')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50 text-xs">
            {items.length > 0 ? (
              items.map((item, idx) => (
                <tr
                  key={`${item.name}-${idx}`}
                  className={cn(
                    'transition-colors',
                    stripeView && idx % 2 !== 0
                      ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                      : 'hover:bg-muted/40'
                  )}
                >
                  <td className="px-4 py-2.5 text-foreground/90 font-medium align-middle">
                    {item.name}
                  </td>
                  <td
                    className={cn(
                      'px-4 py-2.5 text-right font-semibold font-mono tabular-nums align-middle',
                      item.amount >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    )}
                  >
                    {formatCurrency(item.amount)}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={2}
                  className="px-4 py-8 text-center text-xs text-muted-foreground align-middle"
                >
                  {emptyLabel}
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="bg-muted/40 border-t border-border font-bold text-xs">
            <tr>
              <td className="px-4 py-2.5 text-foreground align-middle">{netLabel}</td>
              <td
                className={cn(
                  'px-4 py-2.5 text-right font-mono tabular-nums align-middle',
                  netValue >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                )}
              >
                {formatCurrency(netValue)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );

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
          {/* Date Range + Search + Activity Filter */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="w-[126px] shrink-0">
              <DateInput
                value={dateRange.from}
                onChange={(val) => onDateRangeChange({ ...dateRange, from: val })}
                fieldSize="semi-compact"
                ariaLabel={t('common.from')}
                onKeyDown={handleToolbarEnter}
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
                onKeyDown={handleToolbarEnter}
              />
            </div>

            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleToolbarEnter}
                placeholder={t('cfWb.searchPlaceholder')}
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

            <div className="relative w-36 xl:w-44 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={activityFilter}
                onChange={(e) =>
                  setActivityFilter(e.target.value as 'all' | 'operating' | 'investing' | 'financing')
                }
                onKeyDown={handleToolbarEnter}
                aria-label={t('cfWb.allActivities')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="all">{t('cfWb.allActivities')}</option>
                <option value="operating">{t('cfWb.operatingShort')}</option>
                <option value="investing">{t('cfWb.investingShort')}</option>
                <option value="financing">{t('cfWb.financingShort')}</option>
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
                          ? 'px-1.5 py-0.5 rounded font-bold bg-highlight text-highlight-foreground'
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
                      setActivityFilter('all');
                      setQuery('');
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

      {/* Scrollable Data Container */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-4 lg:p-5 scroll-smooth space-y-4">
        {loading ? (
          <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
            <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
          </div>
        ) : (
          <>
            {(activityFilter === 'all' || activityFilter === 'operating') &&
              renderSection(
                t('cfWb.operatingTitle'),
                visibleOperating,
                t('cfWb.noOperating'),
                t('cfWb.netOperating'),
                totalOperating
              )}

            {(activityFilter === 'all' || activityFilter === 'investing') &&
              renderSection(
                t('cfWb.investingTitle'),
                visibleInvesting,
                t('cfWb.noInvesting'),
                t('cfWb.netInvesting'),
                totalInvesting
              )}

            {(activityFilter === 'all' || activityFilter === 'financing') &&
              renderSection(
                t('cfWb.financingTitle'),
                visibleFinancing,
                t('cfWb.noFinancing'),
                t('cfWb.netFinancing'),
                totalFinancing
              )}

            {/* Cash Position Summary Table Strip */}
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <table className="w-full text-left border-collapse text-xs">
                <tbody>
                  <tr className="border-b border-border/60">
                    <td className="px-4 py-2.5 font-semibold text-muted-foreground uppercase tracking-wider text-[11px] align-middle">
                      {t('cfWb.openingBalance')}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold font-mono tabular-nums text-foreground align-middle w-48">
                      {formatCurrency(openingBalance)}
                    </td>
                  </tr>
                  <tr className="border-b border-border/60">
                    <td className="px-4 py-2.5 font-semibold text-muted-foreground uppercase tracking-wider text-[11px] align-middle">
                      {t('cfWb.netCashFlow')}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-2.5 text-right font-bold font-mono tabular-nums align-middle w-48',
                        netCashFlow >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {formatCurrency(netCashFlow)}
                    </td>
                  </tr>
                  <tr className="bg-muted/35 font-bold">
                    <td className="px-4 py-3 font-extrabold text-foreground uppercase tracking-wider text-[11px] align-middle">
                      {t('cfWb.closingBalance')}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold font-mono text-sm tabular-nums text-primary align-middle w-48">
                      {formatCurrency(closingBalance)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
