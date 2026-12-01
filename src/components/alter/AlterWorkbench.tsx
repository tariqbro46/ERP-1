import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Database,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { cn, formatNumber } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';

export interface AlterWorkbenchCategory {
  id: string;
  label: string;
  labelKey: string;
  icon: any;
  collection: string;
  route?: string;
}

interface AlterWorkbenchProps {
  categories: AlterWorkbenchCategory[];
  filteredCategories: AlterWorkbenchCategory[];
  selectedCategory: AlterWorkbenchCategory | null;
  onSelectCategory: (cat: AlterWorkbenchCategory | null) => void;
  activeTab: 'all' | 'accounting' | 'inventory' | 'payroll';
  onTabChange: (tab: 'all' | 'accounting' | 'inventory' | 'payroll') => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filteredItems: any[];
  loading: boolean;
  onItemClick: (item: any) => void;
  onCreateNew: () => void;
  isEditModalOpen: boolean;
  enableUserSortViewPref: boolean;
  sortBy: string;
  onSortChange: (val: string) => void;
  getCategoryGroup: (id: string) => 'accounting' | 'inventory' | 'payroll';
}

export const AlterWorkbench: React.FC<AlterWorkbenchProps> = ({
  filteredCategories,
  selectedCategory,
  onSelectCategory,
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  filteredItems,
  loading,
  onItemClick,
  onCreateNew,
  isEditModalOpen,
  enableUserSortViewPref,
  sortBy,
  onSortChange,
  getCategoryGroup,
}) => {
  const { t } = useLanguage();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const desktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileRowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const activeListLength = selectedCategory ? filteredItems.length : filteredCategories.length;

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [selectedCategory?.id, activeTab, searchQuery, sortBy]);

  useEffect(() => {
    if (selectedIndex >= activeListLength && activeListLength > 0) {
      setSelectedIndex(0);
    }
  }, [activeListLength, selectedIndex]);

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
      if (
        isEditModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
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
        } else if (selectedCategory) {
          e.preventDefault();
          onSelectCategory(null);
          setSelectedIndex(0);
          setHasNavigated(false);
        } else if (document.activeElement === searchInputRef.current) {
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
        tag !== 'BUTTON' &&
        tag !== 'A' &&
        tag !== 'SELECT' &&
        tag !== 'TEXTAREA'
      ) {
        e.preventDefault();
        if (!selectedCategory) {
          const cat = filteredCategories[selectedIndex];
          if (cat) {
            onSelectCategory(cat);
            onSearchChange('');
          }
        } else {
          const item = filteredItems[selectedIndex];
          if (item) {
            onItemClick(item);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeListLength,
    filteredCategories,
    filteredItems,
    isEditModalOpen,
    onItemClick,
    onSearchChange,
    onSelectCategory,
    searchQuery,
    selectedCategory,
    selectedIndex,
  ]);

  const getGroupLabel = (group: 'accounting' | 'inventory' | 'payroll') => {
    if (group === 'accounting') return t('alterWb.tab.accounting');
    if (group === 'inventory') return t('alterWb.tab.inventory');
    return t('alterWb.tab.payroll');
  };

  const getGroupAccent = (group: 'accounting' | 'inventory' | 'payroll') => {
    if (group === 'accounting') return 'text-blue-600 dark:text-blue-400';
    if (group === 'inventory') return 'text-emerald-600 dark:text-emerald-400';
    return 'text-violet-600 dark:text-violet-400';
  };

  return (
    <div className="min-h-full bg-background text-foreground flex flex-col">
      {/* Compact Sticky Header */}
      <div className="sticky top-0 z-20 bg-card/95 backdrop-blur-md border-b border-border px-3 py-2.5 sm:px-5 sm:py-3 shrink-0">
        {selectedCategory ? (
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
            <div className="min-w-0 shrink-0">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <button
                  type="button"
                  onClick={() => {
                    onSelectCategory(null);
                    onSearchChange('');
                  }}
                  className="hover:text-foreground hover:underline transition-colors cursor-pointer"
                >
                  {t('common.alteration')}
                </button>
                <span aria-hidden="true">/</span>
                <span>{getGroupLabel(getCategoryGroup(selectedCategory.id))}</span>
              </div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold text-foreground truncate">
                  {t(selectedCategory.labelKey)}
                </h1>
                <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                  · {t('alterWb.recordsCount', { count: filteredItems.length })}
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
                  placeholder={t('alterWb.searchRecords', { category: t(selectedCategory.labelKey) })}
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
                      title={t('alterWb.clearSearch')}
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
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={onCreateNew}
                className="h-9 px-3.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('common.create')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-bold text-foreground truncate">
                    {t('common.alteration')}
                  </h1>
                  <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                    · {t('alterWb.modulesCount', { count: filteredCategories.length })}
                  </span>
                </div>
                <p className="hidden sm:block text-xs text-muted-foreground truncate mt-0.5">
                  {t('alterWb.subtitle')}
                </p>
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

            {/* Filter Tabs + Search + Optional Sort Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center gap-2">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
                {(['all', 'accounting', 'inventory', 'payroll'] as const).map((tab) => {
                  const isActive = activeTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => onTabChange(tab)}
                      className={cn(
                        'h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                        isActive
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-muted-foreground hover:text-foreground hover:bg-muted border-border'
                      )}
                    >
                      {t(`alterWb.tab.${tab}`)}
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 min-w-0 flex items-center gap-2">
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
                    placeholder={t('alterWb.searchCategories')}
                    className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-12 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {searchQuery ? (
                      <button
                        type="button"
                        onClick={() => {
                          onSearchChange('');
                          searchInputRef.current?.focus();
                        }}
                        title={t('alterWb.clearSearch')}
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
                      className="h-8 bg-background border border-border rounded-lg px-2 text-xs font-medium text-foreground outline-none focus:border-primary cursor-pointer"
                      aria-label={t('alterWb.sortBy')}
                    >
                      <option value="default">{t('alterWb.sort.default')}</option>
                      <option value="az">{t('alterWb.sort.az')}</option>
                      <option value="za">{t('alterWb.sort.za')}</option>
                    </select>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 p-3 sm:p-5">
        {!selectedCategory ? (
          filteredCategories.length > 0 ? (
            <>
              {/* Desktop High-Density Categories Table */}
              <div className="hidden md:block bg-card border border-border rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-muted/50 border-b border-border sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-12 align-middle">
                          #
                        </th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[220px] align-middle">
                          {t('alterWb.col.category')}
                        </th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-36 align-middle">
                          {t('alterWb.col.group')}
                        </th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[280px] align-middle">
                          {t('alterWb.col.summary')}
                        </th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-28 align-middle">
                          {t('alterWb.col.action')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {filteredCategories.map((cat, idx) => {
                        const group = getCategoryGroup(cat.id);
                        const isSelected = selectedIndex === idx;
                        const Icon = cat.icon;
                        return (
                          <tr
                            key={cat.id}
                            ref={(el) => {
                              desktopRowRefs.current[idx] = el;
                            }}
                            onClick={() => {
                              setSelectedIndex(idx);
                              onSelectCategory(cat);
                              onSearchChange('');
                            }}
                            onMouseEnter={() => setSelectedIndex(idx)}
                            className={cn(
                              'cursor-pointer transition-colors',
                              isSelected ? 'bg-primary/10 hover:bg-primary/15' : 'hover:bg-muted/40'
                            )}
                          >
                            <td className="px-3 py-2.5 text-center text-xs font-medium text-muted-foreground tabular-nums align-middle">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2.5 align-middle">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-7 h-7 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0">
                                  <Icon className={cn('w-3.5 h-3.5', getGroupAccent(group))} />
                                </div>
                                <span className="text-xs sm:text-sm font-semibold text-foreground truncate">
                                  {t(cat.labelKey)}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 align-middle">
                              <span className={cn('text-xs font-semibold', getGroupAccent(group))}>
                                {getGroupLabel(group)}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-xs text-muted-foreground align-middle">
                              <span className="line-clamp-1">{t(`alterWb.catDesc.${cat.id}`)}</span>
                            </td>
                            <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                                {t('alterWb.action.open')}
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
                {filteredCategories.map((cat, idx) => {
                  const group = getCategoryGroup(cat.id);
                  const isSelected = selectedIndex === idx;
                  const Icon = cat.icon;
                  return (
                    <button
                      key={cat.id}
                      ref={(el) => {
                        mobileRowRefs.current[idx] = el;
                      }}
                      type="button"
                      onClick={() => {
                        setSelectedIndex(idx);
                        onSelectCategory(cat);
                        onSearchChange('');
                      }}
                      className={cn(
                        'w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors cursor-pointer',
                        isSelected ? 'bg-primary/10' : 'hover:bg-muted/40'
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0">
                          <Icon className={cn('w-4 h-4', getGroupAccent(group))} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-foreground truncate">
                            {t(cat.labelKey)}
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            <span className={cn('font-medium', getGroupAccent(group))}>
                              {getGroupLabel(group)}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>{t(`alterWb.catDesc.${cat.id}`)}</span>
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
            <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-2.5">
              <Database className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
              <p className="text-sm font-semibold text-foreground">
                {t('alterWb.emptyCategories', { query: searchQuery })}
              </p>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/15 transition-colors cursor-pointer"
                >
                  {t('alterWb.clearSearch')}
                </button>
              )}
            </div>
          )
        ) : loading ? (
          <div className="bg-card border border-border rounded-xl divide-y divide-border/70 overflow-hidden">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="px-4 py-3 flex items-center justify-between gap-4 animate-pulse">
                <div className="flex items-center gap-3 flex-1">
                  <div className="w-6 h-4 bg-muted rounded" />
                  <div className="h-4 bg-muted rounded w-48" />
                </div>
                <div className="h-4 bg-muted rounded w-20" />
              </div>
            ))}
          </div>
        ) : filteredItems.length > 0 ? (
          <>
            {/* Desktop High-Density Records Table */}
            <div className="hidden md:block bg-card border border-border rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-muted/50 border-b border-border sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-12 align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[260px] align-middle">
                        {t('alterWb.col.recordName')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[200px] align-middle">
                        {t('alterWb.col.details')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-28 align-middle">
                        {t('alterWb.col.action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredItems.map((item, idx) => {
                      const isSelected = selectedIndex === idx;
                      const metaParts: string[] = [];
                      if (item.alias) metaParts.push(`${t('alterWb.aliasLabel')}: ${item.alias}`);
                      if (selectedCategory.id === 'credit_limit') {
                        metaParts.push(
                          `${t('alterWb.limitLabel')}: ৳ ${formatNumber(Number(item.credit_limit || 0))}`
                        );
                      }
                      if (item.nature) metaParts.push(String(item.nature));
                      if (item.formal_name) metaParts.push(String(item.formal_name));

                      return (
                        <tr
                          key={item.id}
                          ref={(el) => {
                            desktopRowRefs.current[idx] = el;
                          }}
                          onClick={() => {
                            setSelectedIndex(idx);
                            onItemClick(item);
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
                            <span className="text-xs sm:text-sm font-semibold text-foreground">
                              {item.name || item.label || item.id}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-xs text-muted-foreground tabular-nums align-middle">
                            {metaParts.length > 0 ? metaParts.join(' · ') : '—'}
                          </td>
                          <td className="px-3 py-2 text-right align-middle whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                              {t('alterWb.action.edit')}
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

            {/* Mobile Compact Records List */}
            <div className="md:hidden bg-card border border-border rounded-xl divide-y divide-border overflow-hidden">
              {filteredItems.map((item, idx) => {
                const isSelected = selectedIndex === idx;
                const metaParts: string[] = [];
                if (item.alias) metaParts.push(`${t('alterWb.aliasLabel')}: ${item.alias}`);
                if (selectedCategory.id === 'credit_limit') {
                  metaParts.push(
                    `${t('alterWb.limitLabel')}: ৳ ${formatNumber(Number(item.credit_limit || 0))}`
                  );
                }
                if (item.nature) metaParts.push(String(item.nature));
                if (item.formal_name) metaParts.push(String(item.formal_name));

                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      mobileRowRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => {
                      setSelectedIndex(idx);
                      onItemClick(item);
                    }}
                    className={cn(
                      'w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors cursor-pointer',
                      isSelected ? 'bg-primary/10' : 'hover:bg-muted/40'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-foreground truncate">
                        <span className="text-xs font-mono text-muted-foreground tabular-nums mr-2">
                          {idx + 1}.
                        </span>
                        {item.name || item.label || item.id}
                      </div>
                      {metaParts.length > 0 && (
                        <div className="text-[11px] text-muted-foreground truncate mt-0.5 tabular-nums">
                          {metaParts.join(' · ')}
                        </div>
                      )}
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-3">
            <Database className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                {t('alterWb.emptyRecords', { category: t(selectedCategory.labelKey) })}
              </p>
              <p className="text-xs text-muted-foreground">{t('alterWb.emptyRecordsHint')}</p>
            </div>
            <div className="flex items-center justify-center gap-2">
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
                >
                  {t('alterWb.clearSearch')}
                </button>
              )}
              <button
                type="button"
                onClick={onCreateNew}
                className="px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('alterWb.createFirst')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
