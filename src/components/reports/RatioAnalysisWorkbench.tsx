import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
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
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

interface RatioAnalysisWorkbenchProps {
  asOnDate: string;
  onAsOnDateChange: (val: string) => void;
  loading: boolean;
  groups: any[];
  ratios: any[];
  showExplanation: boolean;
  onToggleExplanation: () => void;
  viewVertical: boolean;
  onToggleVertical: () => void;
  enableStripeView: boolean;
  onToggleStripeView: () => void;
  isModalOpen: boolean;
  onRefresh: () => void;
  onFullPageView: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const RatioAnalysisWorkbench: React.FC<RatioAnalysisWorkbenchProps> = ({
  asOnDate,
  onAsOnDateChange,
  loading,
  groups,
  ratios,
  showExplanation,
  onToggleExplanation,
  viewVertical,
  onToggleVertical,
  enableStripeView,
  onToggleStripeView,
  isModalOpen,
  onRefresh,
  onFullPageView,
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

  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<'all' | 'groups' | 'ratios'>('all');
  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [selectedFlatIdx, setSelectedFlatIdx] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const filteredGroups = useMemo(() => {
    if (sectionFilter === 'ratios') return [];
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g: any) =>
        (g.name || '').toLowerCase().includes(q) ||
        (g.formula || '').toLowerCase().includes(q)
    );
  }, [groups, query, sectionFilter]);

  const filteredRatios = useMemo(() => {
    if (sectionFilter === 'groups') return [];
    const q = query.trim().toLowerCase();
    if (!q) return ratios;
    return ratios.filter(
      (r: any) =>
        (r.name || '').toLowerCase().includes(q) ||
        (r.formula || '').toLowerCase().includes(q)
    );
  }, [ratios, query, sectionFilter]);

  const totalNavCount = filteredGroups.length + filteredRatios.length;

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [isModalOpen]
  );

  useEffect(() => {
    setSelectedFlatIdx(0);
    setHasNavigated(false);
  }, [query, sectionFilter, asOnDate]);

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

      if (totalNavCount === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedFlatIdx((prev) => (prev + 1 < totalNavCount ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedFlatIdx((prev) => (prev > 0 ? prev - 1 : totalNavCount - 1));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasNavigated, isModalOpen, openMenu, query, totalNavCount]);

  const renderGroupsTable = () => (
    <div className="flex flex-col min-h-[360px]">
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-separate border-spacing-0">
          <thead className="sticky top-0 z-10">
            <tr className="bg-muted/95 backdrop-blur-sm">
              <th className="px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border align-middle">
                {t('repWb.principalGroups')}
              </th>
              <th className="px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-40">
                {t('common.amount')} / {t('common.value')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50 text-xs">
            {filteredGroups.length === 0 ? (
              <tr>
                <td
                  colSpan={2}
                  className="px-4 py-10 text-center text-xs text-muted-foreground align-middle"
                >
                  {t('repWb.noMatchingRatios')}
                </td>
              </tr>
            ) : (
              filteredGroups.map((group: any, idx: number) => {
                const isSelected = hasNavigated && selectedFlatIdx === idx;
                return (
                  <tr
                    key={group.name}
                    ref={(el) => {
                      rowRefs.current[idx] = el;
                    }}
                    onMouseEnter={() => setSelectedFlatIdx(idx)}
                    className={cn(
                      'transition-colors',
                      isSelected
                        ? 'bg-primary/10 hover:bg-primary/15'
                        : enableStripeView && idx % 2 !== 0
                        ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                        : 'hover:bg-muted/40'
                    )}
                  >
                    <td className="px-4 py-2.5 align-middle">
                      <div className="flex flex-col min-w-0">
                        <span className="font-semibold text-foreground leading-snug">
                          {group.name}
                        </span>
                        {showExplanation && group.formula && (
                          <span className="text-[11px] italic text-muted-foreground leading-tight mt-0.5">
                            {group.formula}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap align-middle">
                      {group.value === null || group.value === undefined ? (
                        <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          N/A{group.note ? ` · ${group.note}` : ''}
                        </span>
                      ) : (
                        <>
                          <span className="font-bold text-foreground">
                            {group.isRatio
                              ? Number(group.value).toFixed(2)
                              : formatNumber(Math.abs(group.value))}
                          </span>
                          {!group.isRatio && (
                            <span
                              className={cn(
                                'ml-1.5 text-[11px] font-semibold',
                                group.value >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              )}
                            >
                              {group.value >= 0 ? 'Dr' : 'Cr'}
                            </span>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderRatiosTable = () => (
    <div className="flex flex-col min-h-[360px]">
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-separate border-spacing-0">
          <thead className="sticky top-0 z-10">
            <tr className="bg-muted/95 backdrop-blur-sm">
              <th className="px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border align-middle">
                {t('repWb.principalRatios')}
              </th>
              <th className="px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-36">
                {t('common.value')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50 text-xs">
            {filteredRatios.length === 0 ? (
              <tr>
                <td
                  colSpan={2}
                  className="px-4 py-10 text-center text-xs text-muted-foreground align-middle"
                >
                  {t('repWb.noMatchingRatios')}
                </td>
              </tr>
            ) : (
              filteredRatios.map((ratio: any, idx: number) => {
                const flatIndex = filteredGroups.length + idx;
                const isSelected = hasNavigated && selectedFlatIdx === flatIndex;
                return (
                  <tr
                    key={ratio.name}
                    ref={(el) => {
                      rowRefs.current[flatIndex] = el;
                    }}
                    onMouseEnter={() => setSelectedFlatIdx(flatIndex)}
                    className={cn(
                      'transition-colors',
                      isSelected
                        ? 'bg-primary/10 hover:bg-primary/15'
                        : enableStripeView && idx % 2 !== 0
                        ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                        : 'hover:bg-muted/40'
                    )}
                  >
                    <td className="px-4 py-2.5 align-middle">
                      <div className="flex flex-col min-w-0">
                        <span className="font-semibold text-foreground leading-snug">
                          {ratio.name}
                        </span>
                        {showExplanation && ratio.formula && (
                          <span className="text-[11px] italic text-muted-foreground leading-tight mt-0.5">
                            {ratio.formula}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-foreground tabular-nums whitespace-nowrap align-middle">
                      {ratio.value === null || ratio.value === undefined ? (
                        <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          N/A{ratio.note ? ` · ${ratio.note}` : ''}
                        </span>
                      ) : ratio.type === 'ratio'
                        ? `${Number(ratio.value).toFixed(2)} : 1`
                        : ratio.type === 'percent'
                        ? `${Number(ratio.value).toFixed(2)} %`
                        : `${Number(ratio.value).toFixed(2)} ${t('repWb.daysUnit')}`}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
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
      {/* Permanent Single-Line Sticky Workbench Header */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* As-On Date + Search + Section Filter */}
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
                onKeyDown={(e) => handleToolbarEnter(e)}
                placeholder={t('repWb.searchRatios')}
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

            <div className="relative w-36 xl:w-40 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value as 'all' | 'groups' | 'ratios')}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('repWb.allSections')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="all">{t('repWb.allSections')}</option>
                <option value="groups">{t('repWb.principalGroups')}</option>
                <option value="ratios">{t('repWb.principalRatios')}</option>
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
                        enableStripeView
                          ? 'px-1.5 py-0.5 rounded font-bold bg-highlight text-highlight-foreground'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {enableStripeView ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleExplanation}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('repWb.showExplanation')}</span>
                    <span
                      className={cn(
                        'text-[10px] tracking-wide',
                        showExplanation
                          ? 'px-1.5 py-0.5 rounded font-bold bg-highlight text-highlight-foreground'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {showExplanation ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleVertical}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('repWb.verticalView')}</span>
                    <span
                      className={cn(
                        'text-[10px] tracking-wide',
                        viewVertical
                          ? 'px-1.5 py-0.5 rounded font-bold bg-highlight text-highlight-foreground'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {viewVertical ? t('wb.on') : t('wb.off')}
                    </span>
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
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Content Section */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-4 lg:p-5 scroll-smooth">
        <div id="ratio-analysis-report" className="min-h-full flex flex-col">
          {loading ? (
            <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
              <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
            </div>
          ) : (
            <div className="flex-1 border border-border bg-card shadow-xs rounded-xl overflow-hidden flex flex-col">
              {viewVertical || sectionFilter !== 'all' ? (
                <div className="flex flex-col divide-y divide-border">
                  {sectionFilter !== 'ratios' && renderGroupsTable()}
                  {sectionFilter !== 'groups' && renderRatiosTable()}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 lg:divide-x divide-border flex-1">
                  {renderGroupsTable()}
                  {renderRatiosTable()}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
