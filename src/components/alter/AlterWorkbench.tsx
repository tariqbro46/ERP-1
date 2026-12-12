import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  Edit2,
  FileSpreadsheet,
  Filter,
  Mail,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { cn, formatNumber } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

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
  onDeleteItem?: (item: any) => void;
  onCreateNew: () => void;
  onRefresh: () => void;
  onExportExcel: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onEmailReport: () => void;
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
  onDeleteItem,
  onCreateNew,
  onRefresh,
  onExportExcel,
  onPrint,
  onDownloadPDF,
  onEmailReport,
  isEditModalOpen,
  enableUserSortViewPref,
  sortBy,
  onSortChange,
  getCategoryGroup,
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
      return localStorage.getItem('wb_stripe_alter') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_alter', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const activeListLength = selectedCategory ? filteredItems.length : filteredCategories.length;
  const exportDisabled = selectedCategory
    ? loading || filteredItems.length === 0
    : filteredCategories.length === 0;

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isEditModalOpen ||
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
    [activeListLength, hasNavigated, isEditModalOpen]
  );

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
        isEditModalOpen ||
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
        } else if (hasNavigated || document.activeElement === searchInputRef.current) {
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
    hasNavigated,
    isEditModalOpen,
    onItemClick,
    onSearchChange,
    onSelectCategory,
    openMenu,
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
    <div
      ref={workbenchRef}
      onKeyDown={(e) => {
        if (!isEditModalOpen) {
          containVoucherTab(e, workbenchRef.current);
        }
      }}
      className="h-[calc(100dvh-3.5rem)] bg-background text-foreground flex flex-col overflow-hidden"
    >
      {/* Permanent Single-Line Fixed Workbench Header */}
      <div
        ref={toolbarRef}
        className="shrink-0 z-30 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Clean Category Title when drilled down */}
          {selectedCategory && (
            <div className="flex items-center gap-2 min-w-0 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onSelectCategory(null);
                  onSearchChange('');
                }}
                title={t('wb.backToCategories')}
                className="w-8 h-8 rounded-lg border border-border bg-background hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h1 className="text-sm font-bold text-foreground tracking-tight whitespace-nowrap truncate max-w-[200px] xl:max-w-[260px]">
                {t(selectedCategory.labelKey)}
              </h1>
            </div>
          )}

          {/* Search & Filter */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[140px]">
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
                placeholder={
                  selectedCategory
                    ? t('alterWb.searchRecords', { category: t(selectedCategory.labelKey) })
                    : t('alterWb.searchCategories')
                }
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

            {!selectedCategory && (
              <div className="relative w-36 xl:w-40 shrink-0">
                <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={activeTab}
                  onChange={(e) =>
                    onTabChange(e.target.value as 'all' | 'accounting' | 'inventory' | 'payroll')
                  }
                  onKeyDown={(e) => handleToolbarEnter(e)}
                  className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
                  aria-label={t('alterWb.col.group')}
                >
                  <option value="all">{t('alterWb.tab.all')}</option>
                  <option value="accounting">{t('alterWb.tab.accounting')}</option>
                  <option value="inventory">{t('alterWb.tab.inventory')}</option>
                  <option value="payroll">{t('alterWb.tab.payroll')}</option>
                </select>
              </div>
            )}
          </div>

          {/* Grouped Controls: Export, Configure, Actions (+ Create when category selected) */}
          <div
            className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0"
            ref={menuContainerRef}
          >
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
                <div className="absolute right-0 mt-1.5 w-52 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  {selectedCategory ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onRefresh();
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-muted-foreground" />
                        <span>{t('wb.refresh')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onSelectCategory(null);
                          onSearchChange('');
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 text-muted-foreground" />
                        <span>{t('wb.backToCategories')}</span>
                      </button>
                    </>
                  ) : (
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
                  )}
                </div>
              )}
            </div>

            {selectedCategory && (
              <button
                type="button"
                onClick={onCreateNew}
                className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('common.create')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-hidden p-4 lg:p-5 flex flex-col">
        {!selectedCategory ? (
          filteredCategories.length > 0 ? (
            <>
              {/* Desktop High-Density Categories Table */}
              <div className="hidden md:flex flex-col flex-1 min-h-0 bg-card border border-border rounded-xl overflow-hidden shadow-xs">
                <div className="flex-1 min-h-0 overflow-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-muted/95 backdrop-blur-xs border-b border-border sticky top-0 z-10">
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
                        const isSelected = hasNavigated && selectedIndex === idx;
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
                              isSelected
                                ? 'bg-primary/10 hover:bg-primary/15'
                                : stripeView && idx % 2 !== 0
                                ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                                : 'hover:bg-muted/40'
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
              <div className="md:hidden flex-1 min-h-0 overflow-auto bg-card border border-border rounded-xl divide-y divide-border">
                {filteredCategories.map((cat, idx) => {
                  const group = getCategoryGroup(cat.id);
                  const isSelected = hasNavigated && selectedIndex === idx;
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
                        isSelected
                          ? 'bg-primary/10'
                          : stripeView && idx % 2 !== 0
                          ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                          : 'hover:bg-muted/40'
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
            <div className="hidden md:flex flex-col flex-1 min-h-0 bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="flex-1 min-h-0 overflow-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-muted/95 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-12 align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[260px] align-middle">
                        {t('alterWb.col.recordName')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[220px] align-middle">
                        {t('alterWb.col.details')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-32 align-middle">
                        {t('alterWb.col.action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredItems.map((item, idx) => {
                      const isSelected = hasNavigated && selectedIndex === idx;
                      const metaParts: string[] = [];
                      if (item.alias) metaParts.push(`${t('alterWb.aliasLabel')}: ${item.alias}`);
                      if (selectedCategory.id === 'credit_limit') {
                        metaParts.push(
                          `${t('alterWb.limitLabel')}: ৳ ${formatNumber(Number(item.credit_limit || 0))}`
                        );
                      }
                      if (item.nature) metaParts.push(String(item.nature));
                      if (item.parent_name) metaParts.push(String(item.parent_name));
                      if (item.base_type) metaParts.push(String(item.base_type));
                      if (item.prefix) metaParts.push(`${t('alterWb.prefixLabel')}: ${item.prefix}`);
                      if (item.parent_group) metaParts.push(String(item.parent_group));
                      if (item.parent_category) metaParts.push(String(item.parent_category));
                      if (item.category_name) metaParts.push(String(item.category_name));
                      if (item.attendance_type) metaParts.push(String(item.attendance_type));
                      if (item.period_type) metaParts.push(String(item.period_type));
                      if (item.calculationType) metaParts.push(`${item.type || 'Earning'} · ${item.calculationType}`);
                      if (item.formal_name) metaParts.push(String(item.formal_name));
                      if (
                        selectedCategory.id === 'units' &&
                        item.decimal_places !== undefined &&
                        item.decimal_places !== null
                      ) {
                        metaParts.push(`${t('alterWb.decimalsShort')}: ${item.decimal_places}`);
                      }
                      if (item.description) metaParts.push(String(item.description));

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
                            <span className="text-xs sm:text-sm font-semibold text-foreground">
                              {item.name || item.label || item.id}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-xs text-muted-foreground tabular-nums align-middle">
                            <span className="line-clamp-1">
                              {metaParts.length > 0 ? metaParts.join(' · ') : '—'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right align-middle whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedIndex(idx);
                                  onItemClick(item);
                                }}
                                title={t('alterWb.action.edit')}
                                aria-label={`${t('alterWb.action.edit')} ${item.name || item.label || item.id}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>{t('alterWb.action.edit')}</span>
                              </button>
                              {onDeleteItem && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteItem(item);
                                  }}
                                  title={t('common.delete')}
                                  aria-label={`${t('common.delete')} ${item.name || item.label || item.id}`}
                                  className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Compact Records List */}
            <div className="md:hidden flex-1 min-h-0 overflow-auto bg-card border border-border rounded-xl divide-y divide-border">
              {filteredItems.map((item, idx) => {
                const isSelected = hasNavigated && selectedIndex === idx;
                const metaParts: string[] = [];
                if (item.alias) metaParts.push(`${t('alterWb.aliasLabel')}: ${item.alias}`);
                if (selectedCategory.id === 'credit_limit') {
                  metaParts.push(
                    `${t('alterWb.limitLabel')}: ৳ ${formatNumber(Number(item.credit_limit || 0))}`
                  );
                }
                if (item.nature) metaParts.push(String(item.nature));
                if (item.parent_name) metaParts.push(String(item.parent_name));
                if (item.base_type) metaParts.push(String(item.base_type));
                if (item.prefix) metaParts.push(`${t('alterWb.prefixLabel')}: ${item.prefix}`);
                if (item.parent_group) metaParts.push(String(item.parent_group));
                if (item.parent_category) metaParts.push(String(item.parent_category));
                if (item.category_name) metaParts.push(String(item.category_name));
                if (item.attendance_type) metaParts.push(String(item.attendance_type));
                if (item.period_type) metaParts.push(String(item.period_type));
                if (item.calculationType) metaParts.push(`${item.type || 'Earning'} · ${item.calculationType}`);
                if (item.formal_name) metaParts.push(String(item.formal_name));
                if (
                  selectedCategory.id === 'units' &&
                  item.decimal_places !== undefined &&
                  item.decimal_places !== null
                ) {
                  metaParts.push(`${t('alterWb.decimalsShort')}: ${item.decimal_places}`);
                }
                if (item.description) metaParts.push(String(item.description));

                return (
                  <div
                    key={item.id}
                    className={cn(
                      'w-full flex items-center justify-between gap-2 px-3.5 py-3 transition-colors',
                      isSelected
                        ? 'bg-primary/10'
                        : stripeView && idx % 2 !== 0
                        ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                        : 'hover:bg-muted/40'
                    )}
                  >
                    <button
                      ref={(el) => {
                        mobileRowRefs.current[idx] = el;
                      }}
                      type="button"
                      onClick={() => {
                        setSelectedIndex(idx);
                        onItemClick(item);
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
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
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {onDeleteItem && (
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item)}
                          title={t('common.delete')}
                          aria-label={`${t('common.delete')} ${item.name || item.label || item.id}`}
                          className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    </div>
                  </div>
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
