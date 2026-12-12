import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ArrowRight, CornerDownLeft } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { cn } from '../lib/utils';
import { EnterpriseModal } from './ui/EnterpriseModal';

interface GoToMenuItem {
  titleKey: string;
  categoryKey: string;
  keywords: string;
  path: string;
}

const MENU_ITEMS: GoToMenuItem[] = [
  { titleKey: 'gotoSearch.item.dashboard', categoryKey: 'gotoSearch.cat.general', keywords: 'dashboard home overview', path: '/dashboard' },
  { titleKey: 'gotoSearch.item.voucherEntry', categoryKey: 'gotoSearch.cat.vouchers', keywords: 'voucher entry receipt payment sales purchase', path: '/vouchers/new' },
  { titleKey: 'gotoSearch.item.daybook', categoryKey: 'gotoSearch.cat.display', keywords: 'daybook daily transactions', path: '/reports/daybook' },
  { titleKey: 'gotoSearch.item.balanceSheet', categoryKey: 'gotoSearch.cat.finalAccounts', keywords: 'balance sheet financial position', path: '/reports/balance-sheet' },
  { titleKey: 'gotoSearch.item.profitLoss', categoryKey: 'gotoSearch.cat.finalAccounts', keywords: 'profit and loss pl income statement', path: '/reports/pl' },
  { titleKey: 'gotoSearch.item.trialBalance', categoryKey: 'gotoSearch.cat.display', keywords: 'trial balance summary', path: '/reports/trial-balance' },
  { titleKey: 'gotoSearch.item.stockSummary', categoryKey: 'gotoSearch.cat.inventory', keywords: 'stock summary closing balance', path: '/reports/stock' },
  { titleKey: 'gotoSearch.item.stockItemReport', categoryKey: 'gotoSearch.cat.inventory', keywords: 'stock item vouchers report', path: '/reports/stock-item' },
  { titleKey: 'gotoSearch.item.locationStock', categoryKey: 'gotoSearch.cat.inventory', keywords: 'location godown warehouse stock', path: '/reports/location' },
  { titleKey: 'gotoSearch.item.ledgerStatement', categoryKey: 'gotoSearch.cat.accountBooks', keywords: 'ledger statement account', path: '/reports/ledger' },
  { titleKey: 'gotoSearch.item.cashBankBooks', categoryKey: 'gotoSearch.cat.accountBooks', keywords: 'cash bank books balance', path: '/reports/cash-bank' },
  { titleKey: 'gotoSearch.item.groupSummary', categoryKey: 'gotoSearch.cat.accountBooks', keywords: 'group summary accounts', path: '/reports/group-summary' },
  { titleKey: 'gotoSearch.item.groupVouchers', categoryKey: 'gotoSearch.cat.accountBooks', keywords: 'group vouchers', path: '/reports/group-voucher' },
  { titleKey: 'gotoSearch.item.salesRegister', categoryKey: 'gotoSearch.cat.registers', keywords: 'sales register', path: '/reports/sales-register' },
  { titleKey: 'gotoSearch.item.purchaseRegister', categoryKey: 'gotoSearch.cat.registers', keywords: 'purchase register', path: '/reports/purchase-register' },
  { titleKey: 'gotoSearch.item.paymentRegister', categoryKey: 'gotoSearch.cat.registers', keywords: 'payment register', path: '/reports/payment-register' },
  { titleKey: 'gotoSearch.item.receiptRegister', categoryKey: 'gotoSearch.cat.registers', keywords: 'receipt register', path: '/reports/receipt-register' },
  { titleKey: 'gotoSearch.item.contraRegister', categoryKey: 'gotoSearch.cat.registers', keywords: 'contra register', path: '/reports/contra-register' },
  { titleKey: 'gotoSearch.item.journalRegister', categoryKey: 'gotoSearch.cat.registers', keywords: 'journal register', path: '/reports/journal-register' },
  { titleKey: 'gotoSearch.item.stockTransferRegister', categoryKey: 'gotoSearch.cat.inventory', keywords: 'stock transfer register godown', path: '/reports/stock-transfer-register' },
  { titleKey: 'gotoSearch.item.physicalStockRegister', categoryKey: 'gotoSearch.cat.inventory', keywords: 'physical stock register', path: '/reports/physical-stock-register' },
  { titleKey: 'gotoSearch.item.ageingAnalysis', categoryKey: 'gotoSearch.cat.inventory', keywords: 'ageing analysis inventory', path: '/reports/ageing-analysis' },
  { titleKey: 'gotoSearch.item.movementAnalysis', categoryKey: 'gotoSearch.cat.inventory', keywords: 'movement analysis inward outward', path: '/reports/movement' },
  { titleKey: 'gotoSearch.item.stockQuery', categoryKey: 'gotoSearch.cat.inventory', keywords: 'stock query item lookup', path: '/reports/stock-query' },
  { titleKey: 'gotoSearch.item.cashFlow', categoryKey: 'gotoSearch.cat.cashFunds', keywords: 'cash flow', path: '/reports/cash-flow' },
  { titleKey: 'gotoSearch.item.fundsFlow', categoryKey: 'gotoSearch.cat.cashFunds', keywords: 'funds flow', path: '/reports/funds-flow' },
  { titleKey: 'gotoSearch.item.ratioAnalysis', categoryKey: 'gotoSearch.cat.analysis', keywords: 'ratio analysis', path: '/reports/ratios' },
  { titleKey: 'gotoSearch.item.statistics', categoryKey: 'gotoSearch.cat.analysis', keywords: 'statistics counts', path: '/reports/statistics' },
  { titleKey: 'gotoSearch.item.negativeLedgers', categoryKey: 'gotoSearch.cat.exception', keywords: 'negative ledgers exception', path: '/reports/negative-ledger' },
  { titleKey: 'gotoSearch.item.negativeStock', categoryKey: 'gotoSearch.cat.exception', keywords: 'negative stock exception', path: '/reports/negative-stock' },
  { titleKey: 'gotoSearch.item.duePayments', categoryKey: 'gotoSearch.cat.alerts', keywords: 'due payments overdue', path: '/reports/due-payments' },
  { titleKey: 'gotoSearch.item.chartOfAccounts', categoryKey: 'gotoSearch.cat.masters', keywords: 'chart of accounts ledgers', path: '/accounts' },
  { titleKey: 'gotoSearch.item.stockItems', categoryKey: 'gotoSearch.cat.masters', keywords: 'stock items master', path: '/inventory' },
  { titleKey: 'gotoSearch.item.godowns', categoryKey: 'gotoSearch.cat.masters', keywords: 'godowns locations master', path: '/inventory/godowns' },
  { titleKey: 'gotoSearch.item.units', categoryKey: 'gotoSearch.cat.masters', keywords: 'units measure master', path: '/inventory/units' },
  { titleKey: 'gotoSearch.item.employees', categoryKey: 'gotoSearch.cat.payroll', keywords: 'employees staff master', path: '/employees' },
  { titleKey: 'gotoSearch.item.payroll', categoryKey: 'gotoSearch.cat.payroll', keywords: 'payroll salary', path: '/payroll' },
  { titleKey: 'gotoSearch.item.settings', categoryKey: 'gotoSearch.cat.system', keywords: 'settings configuration', path: '/settings' },
];

export function GoToSearch() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const navigate = useNavigate();
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const localizedItems = useMemo(
    () =>
      MENU_ITEMS.map((item) => ({
        ...item,
        title: t(item.titleKey),
        category: t(item.categoryKey),
      })),
    [t]
  );

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return localizedItems;
    return localizedItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [localizedItems, query]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    const handleOpenCustom = () => setIsOpen(true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('open_goto_search', handleOpenCustom);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('open_goto_search', handleOpenCustom);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  useEffect(() => {
    itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      if (filteredItems.length === 0) return;
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % filteredItems.length);
    } else if (e.key === 'ArrowUp') {
      if (filteredItems.length === 0) return;
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % filteredItems.length);
    } else if (e.key === 'Enter' && filteredItems[selectedIndex]) {
      e.preventDefault();
      navigate(filteredItems[selectedIndex].path);
      setIsOpen(false);
    }
  };

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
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
              <kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-foreground font-bold">ALT+G</kbd>
              {t('gotoSearch.altGToOpen')}
            </span>
          </div>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-foreground font-bold">ESC</kbd>
            {t('globalSearch.toClose')}
          </span>
        </div>
      }
    >
      {/* Sticky Search Header */}
      <div className="sticky top-0 z-10 flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-border bg-card shrink-0">
        <Search className="w-4 h-4 text-primary shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder={t('gotoSearch.placeholder')}
          className="flex-1 bg-transparent text-xs sm:text-sm text-foreground font-mono outline-none placeholder:text-muted-foreground"
        />
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label={t('common.close')}
          className="px-2 py-1 text-[10px] font-mono font-bold text-muted-foreground bg-muted/60 hover:bg-muted border border-border rounded cursor-pointer transition-colors"
        >
          ESC
        </button>
      </div>

      {/* Results */}
      <div className="flex-1 max-h-[60vh] overflow-y-auto p-2 sm:p-3 no-scrollbar">
        {filteredItems.length === 0 ? (
          <div className="py-12 text-center text-xs font-mono text-muted-foreground uppercase tracking-widest">
            {t('gotoSearch.noResults')}
          </div>
        ) : (
          <div className="space-y-1">
            {filteredItems.map((item, idx) => (
              <button
                key={item.path}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => {
                  navigate(item.path);
                  setIsOpen(false);
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={cn(
                  'w-full flex items-center justify-between px-3.5 py-2.5 text-left transition-colors rounded-xl border border-transparent cursor-pointer',
                  selectedIndex === idx
                    ? 'bg-primary text-primary-foreground border-primary/40 shadow-xs'
                    : 'text-foreground hover:bg-muted/60'
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ArrowRight
                    className={cn(
                      'w-3.5 h-3.5 shrink-0',
                      selectedIndex === idx ? 'text-primary-foreground' : 'text-muted-foreground'
                    )}
                  />
                  <span className="font-mono text-xs font-semibold truncate">{item.title}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-2">
                  <span
                    className={cn(
                      'text-[9px] font-mono uppercase tracking-widest px-1.5 py-0.5 rounded',
                      selectedIndex === idx
                        ? 'bg-background/20 text-primary-foreground'
                        : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {item.category}
                  </span>
                  {selectedIndex === idx && <CornerDownLeft className="w-3 h-3 text-primary-foreground/80" />}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </EnterpriseModal>
  );
}
