import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Keyboard,
  X,
  Search,
  Sparkles,
  FileText,
  Compass,
  Printer,
  Terminal,
  Zap,
  Check,
  Copy,
  Layers,
  AlertCircle,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { cn } from '../lib/utils';
import { DEFAULT_APP_BRANDING } from '../constants/appIdentity';
import { EnterpriseModal } from './ui/EnterpriseModal';

interface KeyboardShortcutsModalProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export interface ShortcutItem {
  id: string;
  category: 'navigation' | 'vouchers' | 'search' | 'reports' | 'system';
  keys: string[];
  actionKey: string;
  scopeKey: string;
  descriptionKey: string;
  featured?: boolean;
}

export const SHORTCUTS_DATA: ShortcutItem[] = [
  {
    id: 'goto',
    category: 'search',
    keys: ['Alt', 'G'],
    actionKey: 'shortcutsModal.item.goto.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.goto.desc',
    featured: true,
  },
  {
    id: 'global-search',
    category: 'search',
    keys: ['Ctrl', 'K'],
    actionKey: 'shortcutsModal.item.globalSearch.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.globalSearch.desc',
    featured: true,
  },
  {
    id: 'cmd-slash',
    category: 'search',
    keys: ['Ctrl', '/'],
    actionKey: 'shortcutsModal.item.shortcutsHelp.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.shortcutsHelp.desc',
  },
  {
    id: 'nav-dashboard',
    category: 'navigation',
    keys: ['Alt', 'D'],
    actionKey: 'shortcutsModal.item.navDashboard.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.navDashboard.desc',
  },
  {
    id: 'nav-alter',
    category: 'navigation',
    keys: ['Alt', 'A'],
    actionKey: 'shortcutsModal.item.navAlter.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.navAlter.desc',
  },
  {
    id: 'nav-reports',
    category: 'navigation',
    keys: ['Alt', 'R'],
    actionKey: 'shortcutsModal.item.navReports.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.navReports.desc',
  },
  {
    id: 'nav-vouchers',
    category: 'navigation',
    keys: ['Alt', 'V'],
    actionKey: 'shortcutsModal.item.navVouchers.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.navVouchers.desc',
    featured: true,
  },
  {
    id: 'nav-items',
    category: 'navigation',
    keys: ['Alt', 'I'],
    actionKey: 'shortcutsModal.item.navItems.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.navItems.desc',
  },
  {
    id: 'nav-ledgers',
    category: 'navigation',
    keys: ['Alt', 'L'],
    actionKey: 'shortcutsModal.item.navLedgers.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.navLedgers.desc',
  },
  {
    id: 'nav-settings',
    category: 'navigation',
    keys: ['Alt', 'S'],
    actionKey: 'shortcutsModal.item.navSettings.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.navSettings.desc',
  },
  {
    id: 'v-contra',
    category: 'vouchers',
    keys: ['F4'],
    actionKey: 'shortcutsModal.item.vContra.action',
    scopeKey: 'shortcutsModal.scope.voucherEntry',
    descriptionKey: 'shortcutsModal.item.vContra.desc',
    featured: true,
  },
  {
    id: 'v-payment',
    category: 'vouchers',
    keys: ['F5'],
    actionKey: 'shortcutsModal.item.vPayment.action',
    scopeKey: 'shortcutsModal.scope.voucherEntry',
    descriptionKey: 'shortcutsModal.item.vPayment.desc',
    featured: true,
  },
  {
    id: 'v-receipt',
    category: 'vouchers',
    keys: ['F6'],
    actionKey: 'shortcutsModal.item.vReceipt.action',
    scopeKey: 'shortcutsModal.scope.voucherEntry',
    descriptionKey: 'shortcutsModal.item.vReceipt.desc',
    featured: true,
  },
  {
    id: 'v-journal',
    category: 'vouchers',
    keys: ['F7'],
    actionKey: 'shortcutsModal.item.vJournal.action',
    scopeKey: 'shortcutsModal.scope.voucherEntry',
    descriptionKey: 'shortcutsModal.item.vJournal.desc',
    featured: true,
  },
  {
    id: 'v-sales',
    category: 'vouchers',
    keys: ['F8'],
    actionKey: 'shortcutsModal.item.vSales.action',
    scopeKey: 'shortcutsModal.scope.voucherEntry',
    descriptionKey: 'shortcutsModal.item.vSales.desc',
    featured: true,
  },
  {
    id: 'v-purchase',
    category: 'vouchers',
    keys: ['F9'],
    actionKey: 'shortcutsModal.item.vPurchase.action',
    scopeKey: 'shortcutsModal.scope.voucherEntry',
    descriptionKey: 'shortcutsModal.item.vPurchase.desc',
    featured: true,
  },
  {
    id: 'v-save',
    category: 'vouchers',
    keys: ['Ctrl', 'Enter'],
    actionKey: 'shortcutsModal.item.vSave.action',
    scopeKey: 'shortcutsModal.scope.voucherForms',
    descriptionKey: 'shortcutsModal.item.vSave.desc',
  },
  {
    id: 'v-save-a',
    category: 'vouchers',
    keys: ['Ctrl', 'A'],
    actionKey: 'shortcutsModal.item.vSaveAlt.action',
    scopeKey: 'shortcutsModal.scope.voucherForms',
    descriptionKey: 'shortcutsModal.item.vSaveAlt.desc',
  },
  {
    id: 'v-date',
    category: 'vouchers',
    keys: ['F2'],
    actionKey: 'shortcutsModal.item.vDate.action',
    scopeKey: 'shortcutsModal.scope.voucherReports',
    descriptionKey: 'shortcutsModal.item.vDate.desc',
  },
  {
    id: 'v-create-ledger',
    category: 'vouchers',
    keys: ['Alt', 'C'],
    actionKey: 'shortcutsModal.item.vCreateLedger.action',
    scopeKey: 'shortcutsModal.scope.voucherEntry',
    descriptionKey: 'shortcutsModal.item.vCreateLedger.desc',
  },
  {
    id: 'rep-print',
    category: 'reports',
    keys: ['Ctrl', 'P'],
    actionKey: 'shortcutsModal.item.repPrint.action',
    scopeKey: 'shortcutsModal.scope.reportsVouchers',
    descriptionKey: 'shortcutsModal.item.repPrint.desc',
  },
  {
    id: 'rep-export',
    category: 'reports',
    keys: ['Alt', 'E'],
    actionKey: 'shortcutsModal.item.repExport.action',
    scopeKey: 'shortcutsModal.scope.reports',
    descriptionKey: 'shortcutsModal.item.repExport.desc',
  },
  {
    id: 'sys-esc',
    category: 'system',
    keys: ['Esc'],
    actionKey: 'shortcutsModal.item.sysEsc.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.sysEsc.desc',
  },
  {
    id: 'sys-arrows',
    category: 'system',
    keys: ['↑', '↓'],
    actionKey: 'shortcutsModal.item.sysArrows.action',
    scopeKey: 'shortcutsModal.scope.listsMenus',
    descriptionKey: 'shortcutsModal.item.sysArrows.desc',
  },
  {
    id: 'sys-enter',
    category: 'system',
    keys: ['Enter'],
    actionKey: 'shortcutsModal.item.sysEnter.action',
    scopeKey: 'shortcutsModal.scope.global',
    descriptionKey: 'shortcutsModal.item.sysEnter.desc',
  },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen: isOpenProp,
  onClose: onCloseProp,
}) => {
  const { t } = useLanguage();
  const { appIdentity } = useSettings();
  const appName = appIdentity?.appName || DEFAULT_APP_BRANDING.appName;
  const [internalOpen, setInternalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const isOpen = isOpenProp !== undefined ? isOpenProp : internalOpen;
  const onClose = () => {
    if (onCloseProp) {
      onCloseProp();
    } else {
      setInternalOpen(false);
    }
  };

  useEffect(() => {
    const handleOpenEvent = () => setInternalOpen(true);
    window.addEventListener('open_keyboard_shortcuts', handleOpenEvent);
    return () => window.removeEventListener('open_keyboard_shortcuts', handleOpenEvent);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 60);
    } else {
      setSearchQuery('');
      setSelectedCategory('all');
    }
  }, [isOpen]);

  const handleCopyShortcut = (id: string, keys: string[]) => {
    navigator.clipboard.writeText(keys.join(' + '));
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const filteredShortcuts = useMemo(() => {
    let list = SHORTCUTS_DATA;
    if (selectedCategory !== 'all') {
      list = list.filter((s) => s.category === selectedCategory);
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          t(s.actionKey).toLowerCase().includes(q) ||
          t(s.descriptionKey).toLowerCase().includes(q) ||
          t(s.scopeKey).toLowerCase().includes(q) ||
          s.keys.join(' ').toLowerCase().includes(q)
      );
    }
    return list;
  }, [selectedCategory, searchQuery, t]);

  const categories = [
    { id: 'all', label: t('shortcutsModal.cat.all'), count: SHORTCUTS_DATA.length },
    {
      id: 'navigation',
      label: t('shortcutsModal.cat.navigation'),
      count: SHORTCUTS_DATA.filter((s) => s.category === 'navigation').length,
    },
    {
      id: 'vouchers',
      label: t('shortcutsModal.cat.vouchers'),
      count: SHORTCUTS_DATA.filter((s) => s.category === 'vouchers').length,
    },
    {
      id: 'search',
      label: t('shortcutsModal.cat.search'),
      count: SHORTCUTS_DATA.filter((s) => s.category === 'search').length,
    },
    {
      id: 'reports',
      label: t('shortcutsModal.cat.reports'),
      count: SHORTCUTS_DATA.filter((s) => s.category === 'reports').length,
    },
    {
      id: 'system',
      label: t('shortcutsModal.cat.system'),
      count: SHORTCUTS_DATA.filter((s) => s.category === 'system').length,
    },
  ];

  const getCategoryIcon = (cat: string) => {
    switch (cat) {
      case 'navigation':
        return <Compass className="w-3.5 h-3.5 text-sky-500" />;
      case 'vouchers':
        return <FileText className="w-3.5 h-3.5 text-emerald-500" />;
      case 'search':
        return <Search className="w-3.5 h-3.5 text-violet-500" />;
      case 'reports':
        return <Printer className="w-3.5 h-3.5 text-amber-500" />;
      case 'system':
        return <Terminal className="w-3.5 h-3.5 text-rose-500" />;
      default:
        return <Layers className="w-3.5 h-3.5 text-primary" />;
    }
  };

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="2xl"
      className="max-w-5xl"
      title={t('shortcutsModal.title')}
      subtitle={t('shortcutsModal.subtitle', { appName })}
      icon={<Keyboard className="w-4 h-4 text-primary" />}
      bodyClassName="p-0 flex flex-col min-h-0 overflow-hidden"
      headerExtra={
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/10 text-primary border border-primary/20 text-[10px] font-mono font-bold uppercase tracking-wider">
          <Zap className="w-3 h-3" />
          <span>{t('shortcutsModal.countBadge', { count: String(SHORTCUTS_DATA.length) })}</span>
        </div>
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-[10px] font-mono text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-foreground font-bold">
                ESC
              </kbd>
              {t('shortcutsModal.footerEsc')}
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-foreground font-bold">
                ENTER
              </kbd>
              {t('shortcutsModal.footerEnter')}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg hover:bg-primary/90 transition-colors cursor-pointer"
          >
            {t('shortcutsModal.gotIt')}
          </button>
        </div>
      }
    >
      {/* Sticky Search & Category Filters */}
      <div className="sticky top-0 z-10 px-5 sm:px-6 py-3.5 bg-muted/30 border-b border-border flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between shrink-0">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('shortcutsModal.searchPlaceholder')}
            className="w-full h-9 pl-9 pr-8 bg-background border border-border rounded-xl text-xs font-medium outline-none focus:border-primary transition-colors text-foreground placeholder:text-muted-foreground"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('common.clear')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 border cursor-pointer',
                selectedCategory === cat.id
                  ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                  : 'bg-card border-border text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <span>{cat.label}</span>
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded text-[9px] font-mono',
                  selectedCategory === cat.id
                    ? 'bg-primary-foreground/20 text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                )}
              >
                {cat.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Shortcuts Grid */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-6 no-scrollbar">
        {filteredShortcuts.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <AlertCircle className="w-8 h-8 text-muted-foreground/40 mx-auto" />
            <p className="text-sm font-semibold text-foreground">
              {t('shortcutsModal.emptyTitle')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('shortcutsModal.emptyHint')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredShortcuts.map((shortcut) => (
              <div
                key={shortcut.id}
                onClick={() => handleCopyShortcut(shortcut.id, shortcut.keys)}
                title={t('shortcutsModal.copyTooltip')}
                className={cn(
                  'p-4 rounded-xl border transition-all cursor-pointer group flex flex-col justify-between gap-3 relative bg-card hover:border-primary/40 hover:shadow-xs',
                  shortcut.featured
                    ? 'border-primary/30 bg-primary/[0.02]'
                    : 'border-border'
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-1.5">
                      {getCategoryIcon(shortcut.category)}
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        {t(shortcut.scopeKey)}
                      </span>
                    </div>
                    {shortcut.featured && (
                      <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 bg-primary/10 text-primary rounded border border-primary/20 shrink-0">
                        {t('shortcutsModal.hotBadge')}
                      </span>
                    )}
                  </div>

                  <h4 className="text-xs sm:text-sm font-bold text-foreground mb-1 group-hover:text-primary transition-colors">
                    {t(shortcut.actionKey)}
                  </h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {t(shortcut.descriptionKey)}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-border/60 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 flex-wrap">
                    {shortcut.keys.map((key, idx) => (
                      <React.Fragment key={idx}>
                        <kbd className="px-2 py-1 text-[11px] font-mono font-bold text-foreground bg-muted border border-border rounded-md shadow-2xs min-w-[26px] text-center">
                          {key}
                        </kbd>
                        {idx < shortcut.keys.length - 1 && (
                          <span className="text-[10px] font-bold text-muted-foreground">+</span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>

                  <div className="opacity-70 group-hover:opacity-100 transition-opacity flex items-center gap-1 text-[10px] font-semibold text-primary">
                    {copiedId === shortcut.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {t('shortcutsModal.copied')}
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>{t('shortcutsModal.copy')}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pro Tip */}
        <div className="mt-5 p-4 rounded-xl bg-primary/5 border border-primary/20 flex items-start gap-3">
          <div className="p-2 rounded-lg bg-primary text-primary-foreground shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="text-xs text-muted-foreground leading-relaxed">
            <strong className="text-foreground block mb-0.5">
              {t('shortcutsModal.proTipTitle')}
            </strong>
            {t('shortcutsModal.proTipDesc')}
          </div>
        </div>
      </div>
    </EnterpriseModal>
  );
};

export default KeyboardShortcutsModal;
