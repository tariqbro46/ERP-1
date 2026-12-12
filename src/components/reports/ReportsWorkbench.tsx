import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  DollarSign,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Mail,
  Package,
  Printer,
  RotateCcw,
  Scale,
  Search,
  Shield,
  SlidersHorizontal,
  TrendingUp,
  User,
  Users,
  X,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

const ReportIcons: Record<string, any> = {
  BookOpen,
  ClipboardList,
  Scale,
  TrendingUp,
  Package,
  Activity,
  DollarSign,
  AlertCircle,
  BarChart3,
  FileText,
  Users,
  User,
  Shield,
};

export type ReportCategoryId = 'accounting' | 'inventory' | 'payroll' | 'exception';

export interface ReportsWorkbenchCategory {
  id: ReportCategoryId;
  titleKey: string;
}

export interface ReportsWorkbenchItem {
  id: string;
  label: string;
  labelKey?: string;
  to: string;
  icon: string;
  hidden?: boolean;
}

export interface ReportsWorkbenchExportEntry {
  title: string;
  categoryTitle: string;
  code: string;
  summary: string;
}

interface ReportsWorkbenchProps {
  categories: ReportsWorkbenchCategory[];
  groupedReports: Record<string, ReportsWorkbenchItem[]>;
  activeCategoryTab: 'all' | ReportCategoryId;
  onTabChange: (tab: 'all' | ReportCategoryId) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenReport: (to: string) => void;
  onExportExcel: (entries: ReportsWorkbenchExportEntry[]) => void;
  onPrint: (entries: ReportsWorkbenchExportEntry[]) => void;
  onDownloadPDF: (entries: ReportsWorkbenchExportEntry[]) => void;
  onEmailReport: (entries: ReportsWorkbenchExportEntry[]) => void;
  onOpenLayoutStatus?: () => void;
  isSuperAdmin: boolean;
  enableUserSortViewPref: boolean;
  sortBy: string;
  onSortChange: (val: string) => void;
}

export const ReportsWorkbench: React.FC<ReportsWorkbenchProps> = ({
  categories,
  groupedReports,
  activeCategoryTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  onOpenReport,
  onExportExcel,
  onPrint,
  onDownloadPDF,
  onEmailReport,
  onOpenLayoutStatus,
  isSuperAdmin,
  enableUserSortViewPref,
  sortBy,
  onSortChange,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const desktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileRowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_reports') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_reports', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const getLocalizedTitle = (item: ReportsWorkbenchItem) =>
    item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label;

  const getLocalizedDesc = (item: ReportsWorkbenchItem) => {
    const key = `reportsWb.desc.${item.id}`;
    const translated = t(key);
    if (translated && translated !== key) return translated;
    return getLocalizedTitle(item);
  };

  const getCategoryAccent = (catId: ReportCategoryId) => {
    switch (catId) {
      case 'accounting':
        return 'text-blue-600 dark:text-blue-400';
      case 'inventory':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'payroll':
        return 'text-violet-600 dark:text-violet-400';
      case 'exception':
        return 'text-amber-600 dark:text-amber-400';
    }
  };

  const allEntries = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{
      item: ReportsWorkbenchItem;
      catId: ReportCategoryId;
      catTitleKey: string;
    }> = [];
    categories.forEach((cat) => {
      const items = groupedReports[cat.id] || [];
      items.forEach((item) => {
        if (seen.has(item.id)) return;
        seen.add(item.id);
        list.push({ item, catId: cat.id, catTitleKey: cat.titleKey });
      });
    });
    return list;
  }, [categories, groupedReports]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEntries.filter(({ item, catId, catTitleKey }) => {
      if (activeCategoryTab !== 'all' && catId !== activeCategoryTab) return false;
      if (!q) return true;
      const title = getLocalizedTitle(item).toLowerCase();
      const rawLabel = (item.label || '').toLowerCase();
      const code = item.id.replace('rep-', '').toLowerCase();
      const catTitle = t(catTitleKey).toLowerCase();
      const desc = getLocalizedDesc(item).toLowerCase();
      return (
        title.includes(q) ||
        rawLabel.includes(q) ||
        code.includes(q) ||
        catTitle.includes(q) ||
        desc.includes(q)
      );
    });
  }, [allEntries, activeCategoryTab, searchQuery, t]);

  const exportEntries = useMemo<ReportsWorkbenchExportEntry[]>(
    () =>
      filteredReports.map(({ item, catTitleKey }) => ({
        title: getLocalizedTitle(item),
        categoryTitle: t(catTitleKey),
        code: item.id.replace('rep-', ''),
        summary: getLocalizedDesc(item),
      })),
    [filteredReports, t]
  );

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && filteredReports.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [filteredReports.length, hasNavigated]
  );

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [activeCategoryTab, searchQuery, sortBy]);

  useEffect(() => {
    if (selectedIndex >= filteredReports.length && filteredReports.length > 0) {
      setSelectedIndex(0);
    }
  }, [filteredReports.length, selectedIndex]);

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
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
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
        if (searchQuery) {
          e.preventDefault();
          onSearchChange('');
          setSelectedIndex(0);
          setHasNavigated(false);
          searchInputRef.current?.focus();
        } else if (activeCategoryTab !== 'all') {
          e.preventDefault();
          onTabChange('all');
          setSelectedIndex(0);
          setHasNavigated(false);
        } else if (hasNavigated || document.activeElement === searchInputRef.current) {
          setHasNavigated(false);
          searchInputRef.current?.blur();
        }
        return;
      }

      if (filteredReports.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < filteredReports.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredReports.length - 1));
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
        const entry = filteredReports[selectedIndex];
        if (entry) {
          e.preventDefault();
          onOpenReport(entry.item.to);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeCategoryTab,
    filteredReports,
    hasNavigated,
    onOpenReport,
    onSearchChange,
    onTabChange,
    openMenu,
    searchQuery,
    selectedIndex,
  ]);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="min-h-full bg-background text-foreground flex flex-col"
    >
      {/* Permanent Single-Line Sticky Workbench Header */}
      <div
        ref={toolbarRef}
        className="sticky top-0 z-30 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 shrink-0 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Search & Category Select */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[150px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setHasNavigated(false);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('reportsWb.searchPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-8 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {searchQuery ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      onSearchChange('');
                      searchInputRef.current?.focus();
                    }}
                    title={t('reportsWb.clearSearch')}
                    className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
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
                value={activeCategoryTab}
                onChange={(e) => onTabChange(e.target.value as 'all' | ReportCategoryId)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
                aria-label={t('reportsWb.col.category')}
              >
                <option value="all">{t('reportsWb.tab.all')}</option>
                <option value="accounting">{t('nav.accounting')}</option>
                <option value="inventory">{t('nav.inventory')}</option>
                <option value="payroll">{t('nav.payroll')}</option>
                <option value="exception">{t('nav.exceptionReports')}</option>
              </select>
            </div>
          </div>

          {/* Grouped Controls: Export, Configure, Actions */}
          <div
            className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0"
            ref={menuContainerRef}
          >
            {/* Export Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                disabled={exportEntries.length === 0}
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
                      onPrint(exportEntries);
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
                      onEmailReport(exportEntries);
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
                      onDownloadPDF(exportEntries);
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
                      onExportExcel(exportEntries);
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
                <div className="absolute right-0 mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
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

                  {enableUserSortViewPref && (
                    <>
                      <div className="my-1 border-t border-border/70" />
                      <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {t('alterWb.sortBy')}
                      </div>
                      {(
                        [
                          { id: 'default', labelKey: 'alterWb.sort.default' },
                          { id: 'az', labelKey: 'alterWb.sort.az' },
                          { id: 'za', labelKey: 'alterWb.sort.za' },
                          { id: 'code_az', labelKey: 'alterWb.sort.codeAz' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            onSortChange(opt.id);
                            setOpenMenu(null);
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                        >
                          <span>{t(opt.labelKey)}</span>
                          {sortBy === opt.id && <Check className="w-3.5 h-3.5 text-primary" />}
                        </button>
                      ))}
                    </>
                  )}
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
                <div className="absolute right-0 mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onTabChange('all');
                      onSearchChange('');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>
                  {onOpenLayoutStatus && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenLayoutStatus();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{t('wb.layoutStatus')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-4 lg:p-5">
        {filteredReports.length > 0 ? (
          <>
            {/* Desktop High-Density Table */}
            <div className="hidden md:block bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-muted/50 border-b border-border sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-12 align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[230px] align-middle">
                        {t('reportsWb.col.name')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-36 align-middle">
                        {t('reportsWb.col.category')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-40 align-middle">
                        {t('reportsWb.col.code')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[260px] align-middle">
                        {t('reportsWb.col.summary')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-24 align-middle">
                        {t('reportsWb.col.action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredReports.map(({ item, catId, catTitleKey }, idx) => {
                      const Icon = ReportIcons[item.icon] || FileText;
                      const isSelected = hasNavigated && selectedIndex === idx;
                      const code = item.id.replace('rep-', '');
                      const desc = getLocalizedDesc(item);

                      return (
                        <tr
                          key={item.id}
                          ref={(el) => {
                            desktopRowRefs.current[idx] = el;
                          }}
                          onClick={() => {
                            setSelectedIndex(idx);
                            onOpenReport(item.to);
                          }}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={cn(
                            'cursor-pointer transition-colors',
                            isSelected
                              ? 'bg-primary/10 hover:bg-primary/15'
                              : stripeView && idx % 2 !== 0
                              ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                              : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-3 py-2 text-center text-xs font-medium text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 align-middle">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-7 h-7 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0">
                                <Icon className={cn('w-3.5 h-3.5', getCategoryAccent(catId))} />
                              </div>
                              <span className="text-xs sm:text-sm font-semibold text-foreground truncate">
                                {getLocalizedTitle(item)}
                              </span>
                              {item.hidden && isSuperAdmin && (
                                <span className="text-[10px] text-muted-foreground shrink-0">
                                  · {t('reportsWb.hidden')}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 align-middle whitespace-nowrap">
                            <span className={cn('text-xs font-semibold', getCategoryAccent(catId))}>
                              {t(catTitleKey)}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono text-xs text-muted-foreground align-middle whitespace-nowrap">
                            {code}
                          </td>
                          <td className="px-3 py-2 text-xs text-muted-foreground align-middle" title={desc}>
                            <span className="line-clamp-1">{desc}</span>
                          </td>
                          <td className="px-3 py-2 text-right align-middle whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                              {t('reportsWb.open')}
                              <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Compact List */}
            <div className="md:hidden bg-card border border-border rounded-xl divide-y divide-border overflow-hidden">
              {filteredReports.map(({ item, catId, catTitleKey }, idx) => {
                const Icon = ReportIcons[item.icon] || FileText;
                const isSelected = hasNavigated && selectedIndex === idx;
                const code = item.id.replace('rep-', '');

                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      mobileRowRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => {
                      setSelectedIndex(idx);
                      onOpenReport(item.to);
                    }}
                    className={cn(
                      'w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-primary/10'
                        : stripeView && idx % 2 !== 0
                        ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                        : 'hover:bg-muted/40'
                    )}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className={cn('w-4 h-4', getCategoryAccent(catId))} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-foreground truncate">
                          {getLocalizedTitle(item)}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          <span className={cn('font-medium', getCategoryAccent(catId))}>
                            {t(catTitleKey)}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono">{code}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                          {getLocalizedDesc(item)}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-3">
            <FileText className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                {t('reportsWb.emptyTitle', { query: searchQuery })}
              </p>
              <p className="text-xs text-muted-foreground">{t('reportsWb.emptyHint')}</p>
            </div>
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="px-3.5 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/15 transition-colors cursor-pointer"
              >
                {t('reportsWb.clearSearch')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
