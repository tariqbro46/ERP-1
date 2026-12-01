import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  DollarSign,
  Eye,
  FileText,
  Filter,
  Hash,
  Info,
  Loader2,
  Package,
  Pencil,
  Receipt,
  Search as SearchIcon,
  Sparkles,
  Users,
  X,
  Clock,
} from 'lucide-react';
import { cn, formatNumber, formatQuantity } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';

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
  onExecuteSearch: (term: string) => void;
  onClear: () => void;
  onSelectResult: (result: SearchResultItem) => void;
  onEditVoucher: (voucherId: string) => void;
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
  onExecuteSearch,
  onClear,
  onSelectResult,
  onEditVoucher,
}) => {
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const desktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileCardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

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
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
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
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }

      if (e.key === 'Escape') {
        if (inputValue || lastSearchedQuery || results.length > 0 || selectedMatchFilter !== 'all') {
          e.preventDefault();
          onClear();
          setSelectedIndex(0);
          setHasNavigated(false);
          inputRef.current?.focus();
        } else if (document.activeElement === inputRef.current) {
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

      if (e.key === 'Enter' && !isEditable && tag !== 'BUTTON' && tag !== 'A') {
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

  return (
    <div className="min-h-full bg-background text-foreground flex flex-col">
      {/* Compact Sticky Header: Single-Row Search Bar + Entity Tabs + Horizontal Match Chips */}
      <div className="sticky top-0 z-20 bg-card/95 backdrop-blur-md border-b border-border px-3 py-2.5 sm:px-5 sm:py-3 space-y-2 shrink-0">
        <div className="flex flex-col xl:flex-row xl:items-center gap-2.5">
          {/* Compact Search Input Row */}
          <div className="flex-1 min-w-0 flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <SearchIcon className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => {
                  setInputValue(e.target.value);
                  setHasNavigated(false);
                }}
                onKeyDown={handleInputKeyDown}
                placeholder={t('search.placeholder')}
                autoFocus
                className="w-full h-9 bg-background border border-border rounded-lg pl-9 pr-16 text-xs sm:text-sm font-medium text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {inputValue ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClear();
                      setSelectedIndex(0);
                      setHasNavigated(false);
                      inputRef.current?.focus();
                    }}
                    title={t('search.clear')}
                    className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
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
              className="h-9 px-3.5 sm:px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <SearchIcon className="w-3.5 h-3.5" />
              )}
              <span>{t('search.searchAction')}</span>
            </button>
          </div>

          {/* Entity Filter Tabs with Counts */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {(
              [
                { id: 'all', labelKey: 'search.all' },
                { id: 'voucher', labelKey: 'search.vouchers' },
                { id: 'ledger', labelKey: 'search.ledgers' },
                { id: 'item', labelKey: 'search.items' },
                { id: 'employee', labelKey: 'search.employees' },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabSelect(tab.id)}
                  className={cn(
                    'h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                    isActive
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background text-muted-foreground hover:text-foreground hover:bg-muted border-border'
                  )}
                >
                  <span>{t(tab.labelKey)}</span>
                  {results.length > 0 && (
                    <span
                      className={cn(
                        'text-[10px] px-1.5 py-0.2 rounded font-mono font-bold tabular-nums',
                        isActive
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : 'bg-muted text-foreground'
                      )}
                    >
                      {entityCounts[tab.id]}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Horizontal Match Criteria Chips (Desktop & Mobile without extra scrolling) */}
        {results.length > 0 && (
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/60">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 flex-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1 shrink-0 mr-1">
                <Filter className="w-3 h-3 text-primary" />
                {t('search.matchLabel')}:
              </span>
              {MATCH_CRITERIA_OPTIONS.map((opt) => {
                const count = matchCounts[opt.id] || 0;
                if (opt.id !== 'all' && count === 0) return null;
                const isSelected = selectedMatchFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onMatchFilterSelect(opt.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                      isSelected
                        ? 'bg-foreground text-background border-foreground'
                        : 'bg-background text-muted-foreground hover:text-foreground hover:bg-muted border-border'
                    )}
                  >
                    <span>{t(opt.labelKey)}</span>
                    <span
                      className={cn(
                        'text-[10px] px-1 rounded font-mono tabular-nums',
                        isSelected ? 'bg-background/20 text-background' : 'bg-muted text-foreground'
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
              {selectedMatchFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => onMatchFilterSelect('all')}
                  className="px-2 py-1 rounded-md text-[11px] font-semibold text-primary hover:bg-primary/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('search.clearMatchFilter')}
                </button>
              )}
            </div>

            <span className="hidden sm:inline-block text-[11px] font-medium text-muted-foreground tabular-nums shrink-0">
              {t('search.resultsShown').replace('{count}', String(filteredResults.length))}
            </span>
          </div>
        )}
      </div>

      {/* Main Results Area */}
      <div className="flex-1 p-3 sm:p-5">
        {loading ? (
          <div className="bg-card border border-border rounded-xl py-14 flex flex-col items-center justify-center gap-2.5">
            <Loader2 className="w-6 h-6 text-primary animate-spin" />
            <p className="text-xs font-medium text-muted-foreground">{t('search.searching')}</p>
          </div>
        ) : filteredResults.length > 0 ? (
          <>
            {/* Desktop High-Density Workbench Table */}
            <div className="hidden md:block bg-card border border-border rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-muted/50 border-b border-border sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-12">
                        #
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-28">
                        {t('search.col.type')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[220px]">
                        {t('search.col.titleRef')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[260px]">
                        {t('search.col.detailsMatched')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-36">
                        {t('search.col.amountStock')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-36">
                        {t('search.col.actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredResults.map((result, idx) => {
                      const typeMeta = getEntityBadgeStyle(result.type);
                      const TypeIcon = typeMeta.icon;
                      const metric = formatMetric(result);
                      const isSelected = selectedIndex === idx;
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
                              : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-3 py-2 text-center text-xs font-medium text-muted-foreground tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2">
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
                          <td className="px-3 py-2">
                            <div className="flex flex-col min-w-0">
                              <span className="text-xs sm:text-sm font-semibold text-foreground truncate max-w-[300px]">
                                {highlightMatch(result.title, lastSearchedQuery)}
                              </span>
                              {vDate && (
                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                  {vDate}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-col gap-1 min-w-0">
                              <span className="text-xs text-muted-foreground truncate max-w-[420px]">
                                {highlightMatch(result.subtitle, lastSearchedQuery)}
                              </span>
                              {result.matchBadges && result.matchBadges.length > 0 && (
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
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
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
                          <td className="px-3 py-2 text-right whitespace-nowrap">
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
                const isSelected = selectedIndex === idx;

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
                      'bg-card border rounded-xl p-3 space-y-2 transition-colors cursor-pointer',
                      isSelected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary/25'
                        : 'border-border hover:border-primary/40'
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
                      <p className="text-sm font-semibold text-foreground leading-snug">
                        {highlightMatch(result.title, lastSearchedQuery)}
                      </p>
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {highlightMatch(result.subtitle, lastSearchedQuery)}
                      </p>
                    </div>

                    {result.matchBadges && result.matchBadges.length > 0 && (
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
          <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-4">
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
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted border border-border">
                <kbd className="font-mono font-semibold text-foreground">/</kbd> {t('search.hint.focus')}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted border border-border">
                <kbd className="font-mono font-semibold text-foreground">Enter</kbd> {t('search.hint.search')}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted border border-border">
                <kbd className="font-mono font-semibold text-foreground">↑↓</kbd> {t('search.hint.navigate')}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted border border-border">
                <kbd className="font-mono font-semibold text-foreground">Enter</kbd> {t('search.hint.open')}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted border border-border">
                <kbd className="font-mono font-semibold text-foreground">Esc</kbd> {t('search.hint.clear')}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
