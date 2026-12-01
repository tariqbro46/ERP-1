import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  BookOpen,
  ChevronRight,
  ClipboardList,
  DollarSign,
  FileText,
  Package,
  Scale,
  Search,
  SlidersHorizontal,
  TrendingUp,
  User,
  Users,
  X,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';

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

interface ReportsWorkbenchProps {
  categories: ReportsWorkbenchCategory[];
  groupedReports: Record<string, ReportsWorkbenchItem[]>;
  activeCategoryTab: 'all' | ReportCategoryId;
  onTabChange: (tab: 'all' | ReportCategoryId) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenReport: (to: string) => void;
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
  isSuperAdmin,
  enableUserSortViewPref,
  sortBy,
  onSortChange,
}) => {
  const { t } = useLanguage();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const desktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileRowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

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

  const categoryCounts = useMemo(() => {
    const counts: Record<'all' | ReportCategoryId, number> = {
      all: allEntries.length,
      accounting: 0,
      inventory: 0,
      payroll: 0,
      exception: 0,
    };
    allEntries.forEach((entry) => {
      counts[entry.catId] += 1;
    });
    return counts;
  }, [allEntries]);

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
    const handleKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"]')) {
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
        } else if (document.activeElement === searchInputRef.current) {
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
        tag !== 'BUTTON' &&
        tag !== 'A' &&
        tag !== 'SELECT' &&
        tag !== 'TEXTAREA'
      ) {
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
    onOpenReport,
    onSearchChange,
    onTabChange,
    searchQuery,
    selectedIndex,
  ]);

  return (
    <div className="min-h-full bg-background text-foreground flex flex-col">
      {/* Compact Sticky Header */}
      <div className="sticky top-0 z-20 bg-card/95 backdrop-blur-md border-b border-border px-3 py-2.5 sm:px-5 sm:py-3 space-y-2.5 shrink-0">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
          <div className="min-w-0 shrink-0">
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              {activeCategoryTab !== 'all' ? (
                <button
                  type="button"
                  onClick={() => onTabChange('all')}
                  className="hover:text-foreground hover:underline transition-colors cursor-pointer"
                >
                  {t('nav.reports')}
                </button>
              ) : (
                <span>{t('nav.reports')}</span>
              )}
              <span aria-hidden="true">/</span>
              <span className="truncate">
                {activeCategoryTab === 'all' ? t('reportsWb.tab.all') : t(`nav.${activeCategoryTab}`)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-foreground truncate">
                {activeCategoryTab === 'all' ? t('nav.reports') : t(`nav.${activeCategoryTab}`)}
              </h1>
              <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                · {t('reportsWb.count', { count: filteredReports.length })}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-1 md:max-w-xl md:justify-end min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setHasNavigated(false);
                }}
                placeholder={t('reportsWb.searchPlaceholder')}
                className="w-full h-9 bg-background border border-border rounded-lg pl-8 pr-10 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {searchQuery ? (
                  <button
                    type="button"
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

            {enableUserSortViewPref && (
              <div className="flex items-center gap-1.5 shrink-0">
                <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground hidden sm:block" />
                <select
                  value={sortBy}
                  onChange={(e) => onSortChange(e.target.value)}
                  className="h-9 bg-background border border-border rounded-lg px-2 text-xs font-medium text-foreground outline-none focus:border-primary cursor-pointer"
                  aria-label={t('alterWb.sortBy')}
                >
                  <option value="default">{t('alterWb.sort.default')}</option>
                  <option value="az">{t('alterWb.sort.az')}</option>
                  <option value="za">{t('alterWb.sort.za')}</option>
                  <option value="code_az">{t('alterWb.sort.codeAz')}</option>
                </select>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-border/60">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0 max-w-full">
            {(['all', 'accounting', 'inventory', 'payroll', 'exception'] as const).map((tab) => {
              const isActive = activeCategoryTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onTabChange(tab)}
                  className={cn(
                    'h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                    isActive
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background text-muted-foreground hover:text-foreground hover:bg-muted border-border'
                  )}
                >
                  <span>{tab === 'all' ? t('reportsWb.tab.all') : t(`nav.${tab}`)}</span>
                  <span
                    className={cn(
                      'text-[10px] font-mono tabular-nums',
                      isActive ? 'text-primary-foreground/85' : 'text-muted-foreground'
                    )}
                  >
                    {categoryCounts[tab]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="hidden lg:flex items-center gap-2 text-[11px] text-muted-foreground shrink-0">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] text-foreground">/</kbd>
              {t('alterWb.hint.focus')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] text-foreground">↑↓</kbd>
              {t('alterWb.hint.navigate')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] text-foreground">Enter</kbd>
              {t('alterWb.hint.open')}
            </span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-3 sm:p-5">
        {filteredReports.length > 0 ? (
          <>
            {/* Desktop High-Density Table */}
            <div className="hidden md:block bg-card border border-border rounded-xl overflow-hidden">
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
                      const isSelected = selectedIndex === idx;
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
                            isSelected ? 'bg-primary/10 hover:bg-primary/15' : 'hover:bg-muted/40'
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
                const isSelected = selectedIndex === idx;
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
                      isSelected ? 'bg-primary/10' : 'hover:bg-muted/40'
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
