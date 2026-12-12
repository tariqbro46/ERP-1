import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Database,
  DollarSign,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Hash,
  Info,
  Loader2,
  Mail,
  Package,
  Pencil,
  Printer,
  Receipt,
  RotateCcw,
  RotateCw,
  Search as SearchIcon,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
  Clock,
} from 'lucide-react';
import { cn, formatNumber, formatQuantity } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

export interface SearchMatchBadge {
  label: string;
  text: string;
  category: string;
}

export interface SearchResultItem {
  id: string;
  title: string;
  subtitle: string;
  type: 'voucher' | 'ledger' | 'item' | 'employee';
  category: string;
  metadata: any;
  matchedFields?: string[];
  matchBadges?: SearchMatchBadge[];
}

export const MATCH_CRITERIA_OPTIONS = [
  { id: 'all', labelKey: 'search.match.all', label: 'All Matches', desc: 'All matching records', icon: Sparkles },
  { id: 'amount', labelKey: 'search.match.amount', label: 'Amount', desc: 'Financial values & totals', icon: DollarSign },
  { id: 'serial_no', labelKey: 'search.match.serial_no', label: 'Serial No', desc: 'Voucher serial numbers', icon: Hash },
  { id: 'voucher_no', labelKey: 'search.match.voucher_no', label: 'Voucher / Ref No', desc: 'Invoice, ref & voucher numbers', icon: Receipt },
  { id: 'party', labelKey: 'search.match.party', label: 'Party / Ledger', desc: 'Account & party names', icon: Users },
  { id: 'narration', labelKey: 'search.match.narration', label: 'Narration / Details', desc: 'Remarks & particulars', icon: FileText },
  { id: 'item', labelKey: 'search.match.item', label: 'Stock Item', desc: 'Product names, codes & inventory', icon: Package },
  { id: 'other', labelKey: 'search.match.other', label: 'Date & Other', desc: 'Dates, instruments & banking', icon: Clock },
] as const;

export const highlightMatch = (text: string, query: string): React.ReactNode => {
  if (!text || !query || query.trim().length === 0) return text;
  const q = query.trim().toLowerCase();
  const lower = text.toLowerCase();
  const idx = lower.indexOf(q);
  if (idx === -1) return text;

  const before = text.substring(0, idx);
  const match = text.substring(idx, idx + q.length);
  const after = text.substring(idx + q.length);

  return (
    <>
      {before}
      <mark className="bg-amber-300/60 dark:bg-amber-500/30 text-foreground font-semibold px-0.5 rounded-xs">
        {match}
      </mark>
      {highlightMatch(after, query)}
    </>
  );
};

export const getMatchBadgeThemeStyle = (category: string) => {
  switch (category) {
    case 'amount':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25 hover:bg-emerald-500/15';
    case 'serial_no':
      return 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25 hover:bg-indigo-500/15';
    case 'voucher_no':
      return 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25 hover:bg-blue-500/15';
    case 'party':
      return 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/25 hover:bg-purple-500/15';
    case 'narration':
      return 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25 hover:bg-amber-500/15';
    case 'item':
      return 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/25 hover:bg-cyan-500/15';
    default:
      return 'bg-muted text-muted-foreground border-border hover:bg-muted/80';
  }
};

const getEntityBadgeStyle = (type: SearchResultItem['type']) => {
  switch (type) {
    case 'voucher':
      return {
        pill: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        icon: Receipt,
      };
    case 'ledger':
      return {
        pill: 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/30',
        icon: Hash,
      };
    case 'item':
      return {
        pill: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30',
        icon: Package,
      };
    case 'employee':
      return {
        pill: 'bg-purple-500/12 text-purple-700 dark:text-purple-300 border-purple-500/30',
        icon: Users,
      };
  }
};

interface SearchWorkbenchProps {
  inputValue: string;
  setInputValue: (val: string) => void;
  lastSearchedQuery: string;
  results: SearchResultItem[];
  filteredResults: SearchResultItem[];
  loading: boolean;
  activeTab: 'all' | 'voucher' | 'ledger' | 'item' | 'employee';
  selectedMatchFilter: string;
  matchCounts: Record<string, number>;
  onTabSelect: (tab: 'all' | 'voucher' | 'ledger' | 'item' | 'employee') => void;
  onMatchFilterSelect: (filterId: string) => void;
  onResetFilters: () => void;
  onExecuteSearch: (term: string) => void;
  onClear: () => void;
  onSelectResult: (result: SearchResultItem) => void;
  onEditVoucher: (voucherId: string) => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onExportExcel: () => void;
  onEmailReport: () => void;
}

export const SearchWorkbench: React.FC<SearchWorkbenchProps> = ({
  inputValue,
  setInputValue,
  lastSearchedQuery,
  results,
  filteredResults,
  loading,
  activeTab,
  selectedMatchFilter,
  matchCounts,
  onTabSelect,
  onMatchFilterSelect,
  onResetFilters,
  onExecuteSearch,
  onClear,
  onSelectResult,
  onEditVoucher,
  onPrint,
  onDownloadPDF,
  onExportExcel,
  onEmailReport,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const desktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileCardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_search') === 'true';
    } catch {
      return false;
    }
  });
  const [showMatchBadges, setShowMatchBadges] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('wb_search_show_badges');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [showDates, setShowDates] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('wb_search_show_dates');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const handleToolbarEnter = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
  }, []);

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_search', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const toggleShowMatchBadges = () => {
    setShowMatchBadges((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_search_show_badges', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const toggleShowDates = () => {
    setShowDates((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_search_show_dates', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const entityCounts = {
    all: results.length,
    voucher: results.filter((r) => r.type === 'voucher').length,
    ledger: results.filter((r) => r.type === 'ledger').length,
    item: results.filter((r) => r.type === 'item').length,
    employee: results.filter((r) => r.type === 'employee').length,
  };

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [lastSearchedQuery, activeTab, selectedMatchFilter, results]);

  useEffect(() => {
    if (!hasNavigated) return;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const targetEl = isMobile
      ? mobileCardRefs.current[selectedIndex]
      : desktopRowRefs.current[selectedIndex];
    targetEl?.scrollIntoView({ block: 'nearest' });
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
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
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
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }

      if (e.key === 'Escape') {
        if (openMenu) {
          e.preventDefault();
          setOpenMenu(null);
          return;
        }
        if (inputValue || lastSearchedQuery || results.length > 0 || selectedMatchFilter !== 'all') {
          e.preventDefault();
          onClear();
          setSelectedIndex(0);
          setHasNavigated(false);
          inputRef.current?.focus();
        } else if (document.activeElement === inputRef.current) {
          setHasNavigated(false);
          inputRef.current?.blur();
        }
        return;
      }

      if (filteredResults.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < filteredResults.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredResults.length - 1));
        return;
      }

      if (e.key === 'Enter' && !openMenu && !isEditable && tag !== 'BUTTON' && tag !== 'A') {
        const selected = filteredResults[selectedIndex];
        if (selected) {
          e.preventDefault();
          onSelectResult(selected);
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    filteredResults,
    inputValue,
    lastSearchedQuery,
    onClear,
    onSelectResult,
    openMenu,
    results.length,
    selectedIndex,
    selectedMatchFilter,
  ]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (
        hasNavigated &&
        inputValue.trim() === lastSearchedQuery &&
        filteredResults[selectedIndex]
      ) {
        onSelectResult(filteredResults[selectedIndex]);
      } else {
        setHasNavigated(false);
        onExecuteSearch(inputValue);
      }
    }
  };

  const formatMetric = (result: SearchResultItem): { primary: string; badge?: string } => {
    const meta = result.metadata || {};
    if (result.type === 'voucher') {
      const amt = Number(meta.total_amount ?? meta.grand_total ?? 0);
      return { primary: `৳ ${formatNumber(amt)}` };
    }
    if (result.type === 'ledger') {
      const bal = Number(meta.current_balance ?? meta.opening_balance ?? 0);
      const side = bal >= 0 ? 'Dr' : 'Cr';
      return {
        primary: `৳ ${formatNumber(Math.abs(bal))}`,
        badge: side,
      };
    }
    if (result.type === 'item') {
      const qty = Number(meta.current_stock ?? meta.opening_qty ?? 0);
      const unit = String(meta.unit || meta.unit_name || 'pcs');
      return {
        primary: `${formatQuantity(qty, unit)} ${unit}`,
      };
    }
    if (result.type === 'employee') {
      return {
        primary: String(meta.designation || meta.department || '—'),
      };
    }
    return { primary: '—' };
  };

  const renderTypeLabel = (type: SearchResultItem['type']) => t(`search.type.${type}`);

  const hasActiveFilters = activeTab !== 'all' || selectedMatchFilter !== 'all';
  const hasSearchState = Boolean(inputValue || lastSearchedQuery || results.length > 0 || hasActiveFilters);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col h-full bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Sticky Workbench Header */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Search Input + Compact Single-Line Select Filters */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="flex-1 min-w-[180px] flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <SearchIcon className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onFocus={() => setHasNavigated(false)}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    setHasNavigated(false);
                  }}
                  onKeyDown={handleInputKeyDown}
                  placeholder={t('search.placeholder')}
                  autoFocus
                  className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                  {inputValue ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => {
                        onClear();
                        setSelectedIndex(0);
                        setHasNavigated(false);
                        inputRef.current?.focus();
                      }}
                      title={t('search.clear')}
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

              <button
                type="button"
                onClick={() => {
                  setHasNavigated(false);
                  onExecuteSearch(inputValue);
                }}
                disabled={loading}
                className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <SearchIcon className="w-3.5 h-3.5" />
                )}
                <span>{t('search.searchAction')}</span>
              </button>
            </div>

            {/* Entity Filter Select */}
            <div className="relative w-32 xl:w-36 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={activeTab}
                onChange={(e) =>
                  onTabSelect(e.target.value as 'all' | 'voucher' | 'ledger' | 'item' | 'employee')
                }
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('search.col.type')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                {(
                  [
                    { id: 'all', labelKey: 'search.all' },
                    { id: 'voucher', labelKey: 'search.vouchers' },
                    { id: 'ledger', labelKey: 'search.ledgers' },
                    { id: 'item', labelKey: 'search.items' },
                    { id: 'employee', labelKey: 'search.employees' },
                  ] as const
                ).map((tab) => (
                  <option key={tab.id} value={tab.id}>
                    {results.length > 0
                      ? `${t(tab.labelKey)} (${entityCounts[tab.id]})`
                      : t(tab.labelKey)}
                  </option>
                ))}
              </select>
            </div>

            {/* Match Criteria Select */}
            <div className="relative w-36 xl:w-44 shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={selectedMatchFilter}
                onChange={(e) => onMatchFilterSelect(e.target.value)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('search.matchLabel')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                {MATCH_CRITERIA_OPTIONS.map((opt) => {
                  const count = matchCounts[opt.id] || 0;
                  if (results.length > 0 && opt.id !== 'all' && opt.id !== selectedMatchFilter && count === 0) {
                    return null;
                  }
                  return (
                    <option key={opt.id} value={opt.id}>
                      {results.length > 0 ? `${t(opt.labelKey)} (${count})` : t(opt.labelKey)}
                    </option>
                  );
                })}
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
                disabled={filteredResults.length === 0}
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

                  <div className="my-1 border-t border-border/70" />

                  <button
                    type="button"
                    onClick={toggleShowMatchBadges}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('search.showMatchBadges')}</span>
                    <span
                      className={cn(
                        'text-[10px] tracking-wide',
                        showMatchBadges
                          ? 'px-1.5 py-0.5 rounded font-bold bg-emerald-600 text-white'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {showMatchBadges ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleShowDates}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('search.showDates')}</span>
                    <span
                      className={cn(
                        'text-[10px] tracking-wide',
                        showDates
                          ? 'px-1.5 py-0.5 rounded font-bold bg-emerald-600 text-white'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {showDates ? t('wb.on') : t('wb.off')}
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
                      const term = inputValue.trim() || lastSearchedQuery;
                      if (term) {
                        setHasNavigated(false);
                        onExecuteSearch(term);
                      }
                    }}
                    disabled={loading || (!inputValue.trim() && !lastSearchedQuery)}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <RotateCw
                      className={cn(
                        'w-3.5 h-3.5 text-muted-foreground',
                        loading && 'animate-spin text-primary'
                      )}
                    />
                    <span>{t('search.rerunSearch')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onResetFilters();
                    }}
                    disabled={!hasActiveFilters}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onClear();
                      setSelectedIndex(0);
                      setHasNavigated(false);
                      inputRef.current?.focus();
                    }}
                    disabled={!hasSearchState}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <X className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('search.clearSearch')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Results Area */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-4 lg:p-5">
        {loading ? (
          <div className="bg-card border border-border rounded-xl py-14 flex flex-col items-center justify-center gap-2.5 shadow-xs">
            <Loader2 className="w-6 h-6 text-primary animate-spin" />
            <p className="text-xs font-medium text-muted-foreground">{t('search.searching')}</p>
          </div>
        ) : filteredResults.length > 0 ? (
          <>
            {/* Desktop High-Density Workbench Table */}
            <div className="hidden md:block bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-separate border-spacing-0 min-w-[820px]">
                  <thead className="sticky top-0 z-20">
                    <tr className="bg-muted/90 backdrop-blur-sm">
                      <th className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-center border-b border-border align-middle w-12">
                        #
                      </th>
                      <th className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle w-28">
                        {t('search.col.type')}
                      </th>
                      <th className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle min-w-[220px]">
                        {t('search.col.titleRef')}
                      </th>
                      <th className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle min-w-[260px]">
                        {t('search.col.detailsMatched')}
                      </th>
                      <th className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-36">
                        {t('search.col.amountStock')}
                      </th>
                      <th className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-36">
                        {t('search.col.actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 text-xs">
                    {filteredResults.map((result, idx) => {
                      const typeMeta = getEntityBadgeStyle(result.type);
                      const TypeIcon = typeMeta.icon;
                      const metric = formatMetric(result);
                      const isSelected = hasNavigated && selectedIndex === idx;
                      const vDate = result.metadata?.v_date || result.metadata?.date;

                      return (
                        <tr
                          key={`${result.type}-${result.id}`}
                          ref={(el) => {
                            desktopRowRefs.current[idx] = el;
                          }}
                          onClick={() => {
                            setSelectedIndex(idx);
                            onSelectResult(result);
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
                          <td className="px-3 py-2 text-center text-[11px] font-medium text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 align-middle">
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap',
                                typeMeta.pill
                              )}
                            >
                              <TypeIcon className="w-3 h-3 shrink-0" />
                              {renderTypeLabel(result.type)}
                            </span>
                          </td>
                          <td className="px-3 py-2 align-middle">
                            <div className="flex flex-col justify-center min-w-0">
                              <span className="text-xs sm:text-sm font-semibold text-foreground truncate max-w-[300px]">
                                {highlightMatch(result.title, lastSearchedQuery)}
                              </span>
                              {showDates && vDate && (
                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                  {vDate}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 align-middle">
                            <div className="flex flex-col justify-center gap-1 min-w-0">
                              <span className="text-xs text-muted-foreground truncate max-w-[420px]">
                                {highlightMatch(result.subtitle, lastSearchedQuery)}
                              </span>
                              {showMatchBadges && result.matchBadges && result.matchBadges.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1">
                                  {result.matchBadges.slice(0, 4).map((badge, bIdx) => (
                                    <button
                                      key={bIdx}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onMatchFilterSelect(
                                          selectedMatchFilter === badge.category ? 'all' : badge.category
                                        );
                                      }}
                                      className={cn(
                                        'text-[10px] px-1.5 py-0.5 rounded border font-medium inline-flex items-center gap-1 cursor-pointer transition-colors',
                                        getMatchBadgeThemeStyle(badge.category),
                                        selectedMatchFilter === badge.category &&
                                          'ring-1 ring-primary font-bold'
                                      )}
                                    >
                                      <span className="opacity-75">{badge.label}:</span>
                                      <span className="font-mono">
                                        {highlightMatch(badge.text, lastSearchedQuery)}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap align-middle">
                            <div className="inline-flex items-center justify-end gap-1.5 text-xs sm:text-sm font-semibold text-foreground">
                              <span>{metric.primary}</span>
                              {metric.badge && (
                                <span
                                  className={cn(
                                    'text-[10px] font-bold',
                                    metric.badge === 'Dr'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  )}
                                >
                                  {metric.badge}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap align-middle">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectResult(result);
                                }}
                                className="px-2.5 py-1 rounded-md border border-border bg-background hover:bg-muted text-xs font-medium text-foreground inline-flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                {t('search.view')}
                              </button>
                              {result.type === 'voucher' && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditVoucher(result.id);
                                  }}
                                  className="px-2.5 py-1 rounded-md bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  {t('search.edit')}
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

            {/* Mobile Compact Cards */}
            <div className="md:hidden space-y-2.5">
              {filteredResults.map((result, idx) => {
                const typeMeta = getEntityBadgeStyle(result.type);
                const TypeIcon = typeMeta.icon;
                const metric = formatMetric(result);
                const isSelected = hasNavigated && selectedIndex === idx;
                const vDate = result.metadata?.v_date || result.metadata?.date;

                return (
                  <div
                    key={`${result.type}-${result.id}`}
                    ref={(el) => {
                      mobileCardRefs.current[idx] = el;
                    }}
                    onClick={() => {
                      setSelectedIndex(idx);
                      onSelectResult(result);
                    }}
                    className={cn(
                      'border rounded-xl p-3 space-y-2 transition-colors cursor-pointer',
                      isSelected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary/25'
                        : stripeView && idx % 2 !== 0
                        ? 'border-border bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                        : 'border-border bg-card hover:border-primary/40'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                          #{idx + 1}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0',
                            typeMeta.pill
                          )}
                        >
                          <TypeIcon className="w-3 h-3 shrink-0" />
                          {renderTypeLabel(result.type)}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1 text-xs font-bold text-foreground tabular-nums shrink-0">
                        <span>{metric.primary}</span>
                        {metric.badge && (
                          <span
                            className={cn(
                              'text-[10px]',
                              metric.badge === 'Dr'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            )}
                          >
                            {metric.badge}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-foreground leading-snug">
                          {highlightMatch(result.title, lastSearchedQuery)}
                        </p>
                        {showDates && vDate && (
                          <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                            {vDate}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {highlightMatch(result.subtitle, lastSearchedQuery)}
                      </p>
                    </div>

                    {showMatchBadges && result.matchBadges && result.matchBadges.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-1">
                        <span className="text-[10px] font-medium text-muted-foreground inline-flex items-center gap-0.5 mr-0.5">
                          <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                          {t('search.matchedIn')}:
                        </span>
                        {result.matchBadges.slice(0, 4).map((badge, bIdx) => (
                          <button
                            key={bIdx}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMatchFilterSelect(
                                selectedMatchFilter === badge.category ? 'all' : badge.category
                              );
                            }}
                            className={cn(
                              'text-[10px] px-1.5 py-0.5 rounded border font-medium inline-flex items-center gap-1 cursor-pointer',
                              getMatchBadgeThemeStyle(badge.category),
                              selectedMatchFilter === badge.category && 'ring-1 ring-primary font-bold'
                            )}
                          >
                            <span className="opacity-75">{badge.label}:</span>
                            <span className="font-mono">
                              {highlightMatch(badge.text, lastSearchedQuery)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectResult(result);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium text-foreground inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {t('search.view')}
                      </button>
                      {result.type === 'voucher' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditVoucher(result.id);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          {t('search.edit')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : lastSearchedQuery.length >= 1 ? (
          <div className="bg-card border border-border rounded-xl py-14 px-4 text-center space-y-2.5">
            <Info className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
            <p className="text-sm font-semibold text-foreground">
              {t('search.noResults').replace('{query}', lastSearchedQuery)}
            </p>
            {selectedMatchFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onMatchFilterSelect('all')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/15 transition-colors cursor-pointer"
              >
                {t('search.clearMatchFilter')}
              </button>
            )}
          </div>
        ) : (
          <div className="bg-card border border-border rounded-xl py-14 px-4 text-center space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-xl bg-muted border border-border flex items-center justify-center mx-auto text-muted-foreground">
              <Database className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <p className="text-sm font-semibold text-foreground">
                {t('search.emptyTitle')}
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t('search.emptyHint')}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
