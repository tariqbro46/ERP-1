import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  X,
  FileText,
  BookOpen,
  Package,
  Users,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { cn } from '../lib/utils';
import { EnterpriseModal } from './ui/EnterpriseModal';

interface GlobalSearchProps {
  isOpen: boolean;
  onClose: () => void;
}

export const GlobalSearch: React.FC<GlobalSearchProps> = ({ isOpen, onClose }) => {
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQuery('');
      setResults([]);
      setSelectedIndex(0);
    }
  }, [isOpen]);

  useEffect(() => {
    itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!isOpen || !trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await erpService.searchCompanyData(company?.id || user?.companyId || '', trimmed);
        if (cancelled) return;
        setResults(res);
        setSelectedIndex(0);
      } catch (err) {
        if (!cancelled) {
          console.error('Search error:', err);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, query, company?.id, user?.companyId]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      if (results.length === 0) return;
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      if (results.length === 0) return;
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      handleSelect(results[selectedIndex]);
    }
  };

  const handleSelect = (result: any) => {
    onClose();
    if (result.type === 'voucher') {
      navigate(`/vouchers/view/${result.id}`);
    } else if (result.type === 'ledger') {
      navigate(`/reports/ledger?ledgerId=${result.id}`);
    } else if (result.type === 'item') {
      navigate(`/reports/stock-item?itemId=${result.id}`);
    } else if (result.type === 'employee') {
      navigate(`/employees`);
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'voucher':
        return <FileText className="w-4 h-4 text-sky-500" />;
      case 'ledger':
        return <BookOpen className="w-4 h-4 text-emerald-500" />;
      case 'item':
        return <Package className="w-4 h-4 text-amber-500" />;
      case 'employee':
        return <Users className="w-4 h-4 text-violet-500" />;
      default:
        return <Search className="w-4 h-4 text-muted-foreground" />;
    }
  };

  const getCategoryLabel = (category: string, type?: string) => {
    const typeMap: Record<string, string> = {
      voucher: t('globalSearch.category.Voucher'),
      ledger: t('globalSearch.category.Ledger'),
      item: t('globalSearch.category.Item'),
      employee: t('globalSearch.category.Employee'),
    };
    const categoryMap: Record<string, string> = {
      Voucher: t('globalSearch.category.Voucher'),
      Ledger: t('globalSearch.category.Ledger'),
      Item: t('globalSearch.category.Item'),
      Employee: t('globalSearch.category.Employee'),
      Masters: t('globalSearch.category.Masters'),
      Transactions: t('globalSearch.category.Transactions'),
    };
    return (type && typeMap[type]) || categoryMap[category] || category;
  };

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      hideCloseButton
      className="max-w-2xl"
      bodyClassName="p-0 flex flex-col min-h-0 overflow-hidden"
      footerClassName="px-4 py-2.5 bg-muted/40 border-t border-border"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-muted-foreground uppercase tracking-wider">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-foreground font-bold">↑↓</kbd>
              {t('globalSearch.navigate')}
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-foreground font-bold">↵</kbd>
              {t('globalSearch.select')}
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-foreground font-bold">ESC</kbd>
              {t('globalSearch.toClose')}
            </span>
          </div>
          <span className="font-semibold text-foreground/70">{t('globalSearch.recentRecords')}</span>
        </div>
      }
    >
      {/* Sticky Search Header */}
      <div className="sticky top-0 z-10 flex items-center px-4 sm:px-5 py-3.5 border-b border-border bg-card shrink-0">
        <Search className="w-4 h-4 text-primary mr-3 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={t('globalSearch.placeholder')}
          className="flex-1 bg-transparent border-none outline-none text-foreground font-mono text-xs sm:text-sm placeholder:text-muted-foreground"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={t('common.clear')}
            className="p-1 hover:bg-muted text-muted-foreground hover:text-foreground rounded transition-colors cursor-pointer mr-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="px-2 py-1 text-[10px] font-mono font-bold text-muted-foreground bg-muted/60 hover:bg-muted border border-border rounded cursor-pointer transition-colors"
        >
          ESC
        </button>
      </div>

      {/* Results List */}
      <div className="flex-1 max-h-[60vh] overflow-y-auto p-2 sm:p-3 no-scrollbar">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground font-mono text-xs gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span>{t('globalSearch.searching')}</span>
          </div>
        ) : query.trim() && results.length === 0 ? (
          <div className="py-12 text-center font-mono text-xs text-muted-foreground uppercase tracking-widest">
            {t('globalSearch.noResults', { query })}
          </div>
        ) : !query.trim() ? (
          <div className="py-10 text-center space-y-3">
            <p className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest">
              {t('globalSearch.enterQuery')}
            </p>
            <div className="flex flex-wrap justify-center gap-2 px-4">
              {[
                { key: 'Voucher', label: t('globalSearch.category.Voucher') },
                { key: 'Ledger', label: t('globalSearch.category.Ledger') },
                { key: 'Item', label: t('globalSearch.category.Item') },
                { key: 'Employee', label: t('globalSearch.category.Employee') },
              ].map((cat) => (
                <span
                  key={cat.key}
                  className="text-[10px] font-mono px-2.5 py-1 bg-muted/40 border border-border rounded text-muted-foreground uppercase tracking-wider"
                >
                  {cat.label}
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            {results.map((result, index) => (
              <button
                key={`${result.type}-${result.id}`}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                type="button"
                onClick={() => handleSelect(result)}
                onMouseEnter={() => setSelectedIndex(index)}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors rounded-xl border border-transparent cursor-pointer',
                  selectedIndex === index
                    ? 'bg-primary text-primary-foreground border-primary/40 shadow-xs'
                    : 'hover:bg-muted/60 text-foreground'
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      'p-2 rounded-lg shrink-0',
                      selectedIndex === index ? 'bg-background/15' : 'bg-muted/60 border border-border/60'
                    )}
                  >
                    {getIcon(result.type)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold truncate">{result.title}</span>
                      <span
                        className={cn(
                          'text-[9px] font-mono uppercase px-1.5 py-0.5 rounded shrink-0',
                          selectedIndex === index
                            ? 'bg-background/20 text-primary-foreground'
                            : 'bg-muted text-muted-foreground'
                        )}
                      >
                        {getCategoryLabel(result.category, result.type)}
                      </span>
                    </div>
                    <p
                      className={cn(
                        'text-[10px] font-mono truncate mt-0.5',
                        selectedIndex === index ? 'text-primary-foreground/80' : 'text-muted-foreground'
                      )}
                    >
                      {(() => {
                        const m = result.metadata;
                        if (!m) return result.subtitle;
                        if (result.type === 'ledger') {
                          return `${t('globalSearch.category.Ledger')} • ${m.ledger_groups?.name || m.group_name || t('common.group')}`;
                        }
                        if (result.type === 'item') {
                          return `${t('globalSearch.category.Item')} • ${m.part_no || t('globalSearch.noPartNo')} • ${t('invWb.stockLabel')} ${m.current_stock ?? 0} ${m.unit || ''}`.trim();
                        }
                        if (result.type === 'employee') {
                          return `${t('globalSearch.category.Employee')} • ${m.employee_id || t('globalSearch.noId')} • ${m.designation || t('common.staff')}`;
                        }
                        if (result.type === 'voucher') {
                          const party = m.party_name || m.party_ledger_name || m.particulars || t('globalSearch.noParty');
                          return `${m.v_date || m.date || '—'} • ${t('common.partyName')}: ${party} • ${t('common.amount')}: ৳${m.total_amount ?? 0}${m.narration ? ` • ${String(m.narration).substring(0, 50)}` : ''}`;
                        }
                        return result.subtitle;
                      })()}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className={cn(
                    'w-3.5 h-3.5 shrink-0 transition-transform',
                    selectedIndex === index
                      ? 'translate-x-0.5 text-primary-foreground'
                      : 'text-muted-foreground/50'
                  )}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </EnterpriseModal>
  );
};
