import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Brain,
  ChevronDown,
  Download,
  FileSpreadsheet,
  KeyRound,
  Mail,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Printer,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Table as TableIcon,
  Trash2,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber } from '../../lib/utils';
import { AIByokConfig } from '../../types';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { containVoucherTab } from '../voucher/types';
import { AIInsightsUiConfig } from './AIInsightsConfigModal';

const TOOLBAR_FOCUS_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export type AIAuditCategory = 'liquidity' | 'sales' | 'receivables' | 'inventory';

export interface ComputedAuditSignal {
  id: string;
  label: string;
  category: AIAuditCategory;
  displayValue: string;
  benchmark: string;
  status: 'healthy' | 'attention' | 'critical' | 'neutral';
  aiPrompt: string;
}

export interface ComputedErpHealthSummary {
  vouchersCount: number;
  salesTotal: number;
  purchaseTotal: number;
  receiptTotal: number;
  paymentTotal: number;
  netFlow: number;
  cashBankBalance: number;
  debtorsTotal: number;
  creditorsTotal: number;
  stockValuation: number;
  lowStockCount: number;
  liquidityRatio: number | null;
  marginPercent: number;
  dailyRunRate: number;
  sevenDaySeries: Array<{ date: string; label: string; sales: number; purchase: number }>;
  auditorNote: string;
}

export interface AIConversationEntry {
  id: string;
  role: 'user' | 'ai';
  content: string;
  timestamp: string;
}

interface AIInsightsWorkbenchProps {
  activeTab: 'auditor' | 'signals';
  onTabChange: (tab: 'auditor' | 'signals') => void;
  byokConfig: AIByokConfig | null;
  onOpenByokModal: () => void;
  summary: ComputedErpHealthSummary;
  signals: ComputedAuditSignal[];
  filteredSignals: ComputedAuditSignal[];
  responses: AIConversationEntry[];
  prompt: string;
  onPromptChange: (val: string) => void;
  onSendPrompt: (overridePrompt?: string) => void;
  onClearChat: () => void;
  onRunPeriodAudit: () => void;
  loadingData: boolean;
  generatingAi: boolean;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  categoryFilter: AIAuditCategory | 'All';
  onCategoryFilterChange: (val: AIAuditCategory | 'All') => void;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  uiConfig: AIInsightsUiConfig;
  isModalOpen: boolean;
  onOpenConfig: () => void;
  onToggleHealthPanel: () => void;
  onRefreshData: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const AIInsightsWorkbench: React.FC<AIInsightsWorkbenchProps> = ({
  activeTab,
  onTabChange,
  byokConfig,
  onOpenByokModal,
  summary,
  signals,
  filteredSignals,
  responses,
  prompt,
  onPromptChange,
  onSendPrompt,
  onClearChat,
  onRunPeriodAudit,
  loadingData,
  generatingAi,
  searchTerm,
  onSearchChange,
  categoryFilter,
  onCategoryFilterChange,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  uiConfig,
  isModalOpen,
  onOpenConfig,
  onToggleHealthPanel,
  onRefreshData,
  onResetFilters,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onEmailReport,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const footerScrollRef = useRef<HTMLDivElement>(null);

  const [openMenu, setOpenMenu] = useState<'export' | 'actions' | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [scrollbarGutter, setScrollbarGutter] = useState(0);

  const hasKey = Boolean(byokConfig?.apiKey?.trim());

  useEffect(() => {
    if (chatScrollRef.current && activeTab === 'auditor') {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [responses.length, generatingAi, activeTab]);

  useEffect(() => {
    const syncGutter = () => {
      const el = tableScrollRef.current;
      if (!el) return;
      const gutter = Math.max(0, el.offsetWidth - el.clientWidth);
      setScrollbarGutter(gutter);
    };
    syncGutter();
    window.addEventListener('resize', syncGutter);
    return () => window.removeEventListener('resize', syncGutter);
  }, [activeTab, filteredSignals.length, loadingData, uiConfig]);

  const advanceToolbarFocus = useCallback((currentEl: HTMLElement | null) => {
    const scope = toolbarRef.current || workbenchRef.current;
    if (!scope || !currentEl) return;

    const focusables = Array.from(scope.querySelectorAll<HTMLElement>(TOOLBAR_FOCUS_SELECTOR)).filter(
      (el) => {
        if (el.tabIndex < 0 || el.getAttribute('tabindex') === '-1') return false;
        if ((el as HTMLButtonElement).disabled) return false;
        if (el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
        if (el.getClientRects().length === 0) return false;
        return typeof window === 'undefined' || window.getComputedStyle(el).visibility !== 'hidden';
      }
    );

    const idx = focusables.indexOf(currentEl);
    if (idx === -1 || focusables.length === 0) return;
    const nextEl = focusables[(idx + 1) % focusables.length];
    nextEl?.focus();
    if (
      nextEl instanceof HTMLInputElement &&
      nextEl.type === 'text' &&
      nextEl.dataset.segmentedDate !== 'true'
    ) {
      nextEl.select();
    }
  }, []);

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowAskWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (
        allowRowAskWhenNavigated &&
        activeTab === 'signals' &&
        hasNavigated &&
        filteredSignals.length > 0
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(e.currentTarget as HTMLElement);
    },
    [activeTab, advanceToolbarFocus, filteredSignals.length, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedIdx(0);
    setHasNavigated(false);
  }, [searchTerm, categoryFilter, activeTab]);

  useEffect(() => {
    if (!hasNavigated || activeTab !== 'signals') return;
    rowRefs.current[selectedIdx]?.scrollIntoView({ block: 'nearest' });
  }, [selectedIdx, hasNavigated, activeTab]);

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
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"]')) {
        return;
      }

      if (e.key === 'F12') {
        e.preventDefault();
        setOpenMenu(null);
        onOpenConfig();
        return;
      }

      if (target?.closest('[data-segmented-date="true"]')) {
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
        if (searchTerm) {
          e.preventDefault();
          onSearchChange('');
          setSelectedIdx(0);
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

      if (activeTab !== 'signals' || filteredSignals.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev + 1 < filteredSignals.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev > 0 ? prev - 1 : filteredSignals.length - 1));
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
        const selected = filteredSignals[selectedIdx];
        if (!selected) return;
        e.preventDefault();
        onTabChange('auditor');
        onSendPrompt(selected.aiPrompt);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeTab,
    filteredSignals,
    hasNavigated,
    isModalOpen,
    onOpenConfig,
    onSearchChange,
    onSendPrompt,
    onTabChange,
    openMenu,
    searchTerm,
    selectedIdx,
  ]);

  const maxDailySales = Math.max(
    1,
    ...summary.sevenDaySeries.map((d) => d.sales)
  );

  const signalColCount =
    4 + (uiConfig.showBenchmarkCol ? 1 : 0) + (uiConfig.showStatusCol ? 1 : 0);

  const suggestions = [
    t('aiWb.suggestion.1'),
    t('aiWb.suggestion.2'),
    t('aiWb.suggestion.3'),
    t('aiWb.suggestion.4'),
  ];

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col flex-1 min-h-0 h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Fixed Single-Line Toolbar */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            {/* Mode Switcher */}
            <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-lg border border-border shrink-0">
              <button
                type="button"
                onClick={() => onTabChange('auditor')}
                className={cn(
                  'h-7 px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                  activeTab === 'auditor'
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{t('aiWb.tab.auditor')}</span>
              </button>
              <button
                type="button"
                onClick={() => onTabChange('signals')}
                className={cn(
                  'h-7 px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                  activeTab === 'signals'
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>{t('aiWb.tab.signals')}</span>
              </button>
            </div>

            <div className="relative flex-1 min-w-[140px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  setHasNavigated(false);
                  onSearchChange(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('aiWb.searchPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {searchTerm ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      onSearchChange('');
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

            {activeTab === 'signals' && (
              <select
                value={categoryFilter}
                onChange={(e) =>
                  onCategoryFilterChange(e.target.value as AIAuditCategory | 'All')
                }
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('aiWb.allCategories')}
                className="h-8 bg-background border border-border rounded-lg px-2 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
              >
                <option value="All">{t('aiWb.allCategories')}</option>
                <option value="liquidity">{t('aiWb.cat.liquidity')}</option>
                <option value="sales">{t('aiWb.cat.sales')}</option>
                <option value="receivables">{t('aiWb.cat.receivables')}</option>
                <option value="inventory">{t('aiWb.cat.inventory')}</option>
              </select>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="w-[120px]">
                <DateInput
                  value={startDate}
                  onChange={onStartDateChange}
                  fieldSize="semi-compact"
                  ariaLabel={t('taxWb.periodFrom')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleToolbarEnter(e);
                  }}
                />
              </div>
              <span className="text-[10px] font-bold text-muted-foreground">→</span>
              <div className="w-[120px]">
                <DateInput
                  value={endDate}
                  onChange={onEndDateChange}
                  fieldSize="semi-compact"
                  ariaLabel={t('taxWb.periodTo')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleToolbarEnter(e);
                  }}
                />
              </div>
            </div>
          </div>

          <div
            className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0"
            ref={menuContainerRef}
          >
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                disabled={loadingData}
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

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onOpenConfig();
              }}
              title={`${t('wb.configureMenu')} (F12)`}
              className={cn(
                'h-8 px-2.5 rounded-lg border transition-colors text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                uiConfig.enableStripeView
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-border bg-card text-foreground hover:bg-muted'
              )}
            >
              <SlidersHorizontal
                className={cn(
                  'w-3.5 h-3.5',
                  uiConfig.enableStripeView
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-muted-foreground'
                )}
              />
              <span>{t('wb.configureMenu')}</span>
            </button>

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
                <div className="absolute right-0 mt-1.5 w-60 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRunPeriodAudit();
                    }}
                    disabled={generatingAi}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>{t('aiWb.runPeriodAudit')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onToggleHealthPanel();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    {uiConfig.showHealthPanel ? (
                      <PanelRightClose className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <PanelRightOpen className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    )}
                    <span>{t('aiWb.toggleHealthPanel')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRefreshData();
                    }}
                    disabled={loadingData}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <RotateCw
                      className={cn(
                        'w-3.5 h-3.5 text-muted-foreground shrink-0',
                        loadingData && 'animate-spin text-primary'
                      )}
                    />
                    <span>{t('wb.refresh')}</span>
                  </button>

                  {responses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onClearChat();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('aiWb.clearChat')}</span>
                    </button>
                  )}

                  <div className="my-1 border-t border-border/70" />

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onResetFilters();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* BYOK Key Trigger */}
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onOpenByokModal();
              }}
              className={cn(
                'h-8 px-3 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap transition-colors',
                hasKey
                  ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  : 'bg-amber-600 text-white hover:bg-amber-700'
              )}
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>
                {hasKey
                  ? `${t('aiWb.byokTriggerActive')} · ${byokConfig?.model || ''}`
                  : t('aiWb.byokTriggerAdd')}
              </span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        {uiConfig.showSummaryStrip && (
          <div className="mt-2 pt-2 border-t border-border/60 grid grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('aiWb.metric.periodSales')}
                </p>
                <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  ৳ {formatNumber(summary.salesTotal)}
                </p>
              </div>
              <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                {summary.marginPercent.toFixed(1)}%
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('aiWb.metric.netFlow')}
                </p>
                <p
                  className={cn(
                    'text-xs font-bold tabular-nums',
                    summary.netFlow >= 0
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-rose-600 dark:text-rose-400'
                  )}
                >
                  {summary.netFlow < 0 ? '-' : ''}৳ {formatNumber(Math.abs(summary.netFlow))}
                </p>
              </div>
              <TrendingUp className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('aiWb.metric.cashBank')}
                </p>
                <p className="text-xs font-bold text-foreground tabular-nums">
                  ৳ {formatNumber(summary.cashBankBalance)}
                </p>
              </div>
              <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                {summary.liquidityRatio !== null ? `${summary.liquidityRatio.toFixed(2)}x` : '—'}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('aiWb.metric.lowStockCount')}
                </p>
                <p
                  className={cn(
                    'text-xs font-bold tabular-nums',
                    summary.lowStockCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  )}
                >
                  {summary.lowStockCount}
                </p>
              </div>
              <AlertTriangle
                className={cn(
                  'w-3.5 h-3.5 shrink-0',
                  summary.lowStockCount > 0 ? 'text-rose-500' : 'text-emerald-500'
                )}
              />
            </div>
          </div>
        )}
      </div>

      {/* Main Split Body */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col lg:flex-row gap-3 overflow-hidden">
        {/* Left Main Content Card */}
        <div className="flex-1 min-w-0 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden">
          {loadingData ? (
            <div className="p-4 flex-1">
              <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
            </div>
          ) : activeTab === 'signals' ? (
            <>
              <div
                ref={tableScrollRef}
                onScroll={(e) => {
                  if (footerScrollRef.current) {
                    footerScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
                  }
                }}
                className="flex-1 min-h-0 overflow-auto scroll-smooth"
              >
                <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[760px]">
                  <colgroup>
                    <col className="w-11" />
                    <col />
                    <col className="w-36" />
                    <col className="w-36" />
                    {uiConfig.showBenchmarkCol && <col className="w-56" />}
                    {uiConfig.showStatusCol && <col className="w-28" />}
                    <col className="w-28" />
                  </colgroup>
                  <thead className="sticky top-0 z-20">
                    <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <th className="px-2.5 py-2.5 text-center bg-muted border-b border-border align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                        {t('aiWb.col.signal')}
                      </th>
                      <th className="px-2.5 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                        {t('aiWb.col.category')}
                      </th>
                      <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                        {t('aiWb.col.value')}
                      </th>
                      {uiConfig.showBenchmarkCol && (
                        <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                          {t('aiWb.col.benchmark')}
                        </th>
                      )}
                      {uiConfig.showStatusCol && (
                        <th className="px-2.5 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                          {t('aiWb.col.status')}
                        </th>
                      )}
                      <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                        {t('common.actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 text-xs bg-card">
                    {filteredSignals.length === 0 ? (
                      <tr>
                        <td
                          colSpan={signalColCount + 1}
                          className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                        >
                          {t('aiWb.noSignalsFound')}
                        </td>
                      </tr>
                    ) : (
                      filteredSignals.map((sig, idx) => {
                        const isSelected = hasNavigated && selectedIdx === idx;
                        const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;

                        return (
                          <tr
                            key={sig.id}
                            ref={(el) => {
                              rowRefs.current[idx] = el;
                            }}
                            onMouseEnter={() => setSelectedIdx(idx)}
                            onClick={() => {
                              onTabChange('auditor');
                              onSendPrompt(sig.aiPrompt);
                            }}
                            className={cn(
                              'transition-colors cursor-pointer group',
                              isSelected
                                ? 'bg-primary/10 hover:bg-primary/15'
                                : isStripedOdd
                                ? 'bg-foreground/[0.06] dark:bg-foreground/[0.08] hover:bg-foreground/[0.11]'
                                : 'hover:bg-muted/40'
                            )}
                          >
                            <td className="px-2.5 py-2.5 text-center text-muted-foreground tabular-nums align-middle">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2.5 border-l border-border/20 align-middle font-semibold text-foreground">
                              {sig.label}
                            </td>
                            <td className="px-2.5 py-2.5 text-center border-l border-border/20 align-middle">
                              <span className="inline-block px-2 py-0.5 rounded bg-muted text-foreground text-[10px] font-semibold">
                                {t(`aiWb.cat.${sig.category}`)}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums border-l border-border/20 align-middle text-foreground">
                              {sig.displayValue}
                            </td>
                            {uiConfig.showBenchmarkCol && (
                              <td className="px-3 py-2.5 text-muted-foreground border-l border-border/20 align-middle truncate">
                                {sig.benchmark}
                              </td>
                            )}
                            {uiConfig.showStatusCol && (
                              <td className="px-2.5 py-2.5 text-center border-l border-border/20 align-middle">
                                <span
                                  className={cn(
                                    'inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider',
                                    sig.status === 'healthy'
                                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                      : sig.status === 'critical'
                                      ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                      : sig.status === 'attention'
                                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                      : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                                  )}
                                >
                                  {t(`aiWb.status.${sig.status}`)}
                                </span>
                              </td>
                            )}
                            <td
                              className="px-2.5 py-2.5 text-right border-l border-border/20 align-middle"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onTabChange('auditor');
                                  onSendPrompt(sig.aiPrompt);
                                }}
                                className="h-7 px-2.5 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-2xs"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>{t('aiWb.askAi')}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pinned Bottom Summary Footer (Table View) */}
              <div
                ref={footerScrollRef}
                style={scrollbarGutter ? { paddingRight: scrollbarGutter } : undefined}
                className="flex-none overflow-hidden border-t-2 border-border bg-muted shadow-[0_-2px_6px_rgba(0,0,0,0.06)]"
              >
                <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[760px] text-xs">
                  <colgroup>
                    <col className="w-11" />
                    <col />
                    <col className="w-36" />
                    <col className="w-36" />
                    {uiConfig.showBenchmarkCol && <col className="w-56" />}
                    {uiConfig.showStatusCol && <col className="w-28" />}
                    <col className="w-28" />
                  </colgroup>
                  <tbody>
                    <tr className="font-bold text-foreground">
                      <td
                        colSpan={2}
                        className="px-4 py-2.5 uppercase text-[11px] tracking-wider align-middle"
                      >
                        {t('aiWb.totalSignals')}: {filteredSignals.length} / {signals.length}
                      </td>
                      <td className="px-2.5 py-2.5 text-center border-l border-border align-middle text-[10px] text-muted-foreground">
                        {t('aiWb.vouchersAnalyzed')}: {summary.vouchersCount}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums border-l border-border align-middle text-primary">
                        {summary.netFlow < 0 ? '-' : ''}৳ {formatNumber(Math.abs(summary.netFlow))}
                      </td>
                      {uiConfig.showBenchmarkCol && (
                        <td className="px-3 py-2.5 border-l border-border align-middle text-[10px] text-muted-foreground truncate">
                          {startDate} → {endDate}
                        </td>
                      )}
                      <td
                        colSpan={uiConfig.showStatusCol ? 2 : 1}
                        className="px-3 py-2.5 text-right border-l border-border align-middle text-[10px] text-muted-foreground truncate"
                      >
                        {hasKey
                          ? `${byokConfig?.provider === 'gemini' ? 'Gemini' : 'OpenAI'} · ${byokConfig?.model}`
                          : t('aiWb.byokTriggerAdd')}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              {/* AI Auditor Chat Console */}
              <div ref={chatScrollRef} className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-6 space-y-4">
                {!hasKey && (
                  <div className="p-4 rounded-xl border border-amber-500/35 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <KeyRound className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <h3 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                          {t('aiWb.byokMissingPromptTitle')}
                        </h3>
                        <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90 leading-relaxed">
                          {t('aiWb.byokMissingPromptDesc')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenByokModal}
                      className="h-8 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{t('aiWb.byokConfigureBtn')}</span>
                    </button>
                  </div>
                )}

                {responses.length === 0 ? (
                  <div className="max-w-2xl mx-auto py-6 space-y-6">
                    <div className="text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mx-auto">
                        <Brain className="w-6 h-6" />
                      </div>
                      <h2 className="text-base font-bold text-foreground">
                        {t('aiWb.emptyConsoleTitle')}
                      </h2>
                      <p className="text-xs text-muted-foreground leading-relaxed max-w-lg mx-auto">
                        {t('aiWb.emptyConsoleDesc')}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {suggestions.map((s, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => onSendPrompt(s)}
                          className="p-3.5 rounded-xl border border-border bg-background/80 hover:border-primary/50 hover:bg-muted/40 text-left transition-all cursor-pointer group"
                        >
                          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-primary mb-1">
                            <Zap className="w-3 h-3" />
                            <span>#{i + 1}</span>
                          </div>
                          <p className="text-xs font-medium text-foreground leading-snug">{s}</p>
                        </button>
                      ))}
                    </div>

                    <div className="flex items-start gap-2.5 p-3 rounded-xl border border-border/70 bg-muted/30">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {t('aiWb.verifyDisclaimer')}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {responses
                      .filter(
                        (r) =>
                          !searchTerm.trim() ||
                          r.content.toLowerCase().includes(searchTerm.trim().toLowerCase())
                      )
                      .map((res, idx) => (
                        <div
                          key={res.id}
                          className={cn(
                            'flex gap-3 p-4 rounded-xl border transition-colors',
                            res.role === 'user'
                              ? 'bg-muted/50 border-border ml-4 sm:ml-10'
                              : uiConfig.enableStripeView && idx % 2 !== 0
                              ? 'bg-foreground/[0.04] border-border mr-4 sm:mr-10'
                              : 'bg-background border-border mr-4 sm:mr-10 shadow-2xs'
                          )}
                        >
                          <div
                            className={cn(
                              'w-7 h-7 rounded-lg shrink-0 flex items-center justify-center font-bold text-xs',
                              res.role === 'user'
                                ? 'bg-foreground text-background'
                                : 'bg-emerald-600 text-white'
                            )}
                          >
                            {res.role === 'user' ? 'U' : <Sparkles className="w-3.5 h-3.5" />}
                          </div>
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">
                              <span>
                                {res.role === 'user'
                                  ? t('aiWb.directQuery')
                                  : t('aiWb.systemInsight')}
                              </span>
                              <span className="font-mono">{res.timestamp}</span>
                            </div>
                            <div className="prose prose-sm dark:prose-invert max-w-none text-xs leading-relaxed text-foreground">
                              <ReactMarkdown>{res.content}</ReactMarkdown>
                            </div>
                          </div>
                        </div>
                      ))}

                    {generatingAi && (
                      <div className="flex items-center gap-3 p-4 rounded-xl border border-border bg-muted/30">
                        <RefreshCw className="w-4 h-4 text-emerald-500 animate-spin" />
                        <span className="text-xs font-medium text-muted-foreground">
                          {t('aiWb.analyzing')}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Prompt Input */}
              <div className="flex-none p-3 bg-muted/20 border-t border-border">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={prompt}
                    onChange={(e) => onPromptChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        onSendPrompt();
                      }
                    }}
                    placeholder={t('aiWb.promptPlaceholder')}
                    className="flex-1 h-9 bg-background border border-border rounded-lg px-3.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                  <button
                    type="button"
                    onClick={() => onSendPrompt()}
                    disabled={!prompt.trim() || generatingAi}
                    className="h-9 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-xs shrink-0"
                  >
                    {generatingAi ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>{t('aiWb.analyzeBtn')}</span>
                  </button>
                </div>
              </div>

              {/* Pinned Bottom Summary Footer (Auditor View) */}
              <div className="flex-none border-t-2 border-border bg-muted px-4 py-2 flex items-center justify-between gap-4 text-[11px] font-semibold text-foreground">
                <div className="flex items-center gap-4 min-w-0">
                  <span className="uppercase tracking-wider truncate">
                    {t('aiWb.vouchersAnalyzed')}: {summary.vouchersCount}
                  </span>
                  <span className="text-muted-foreground hidden sm:inline">
                    {startDate} → {endDate}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono">
                  <span className="text-primary">
                    {t('aiWb.metric.netFlow')}: {summary.netFlow < 0 ? '-' : ''}৳{' '}
                    {formatNumber(Math.abs(summary.netFlow))}
                  </span>
                  <span className="text-[10px] text-muted-foreground hidden md:inline">
                    {hasKey
                      ? `${byokConfig?.provider === 'gemini' ? 'Gemini' : 'OpenAI'} · ${byokConfig?.model}`
                      : t('aiWb.byokTriggerAdd')}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Business Health & 7-Day Activity Panel */}
        {uiConfig.showHealthPanel && (
          <div className="w-full lg:w-[320px] xl:w-[340px] shrink-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden min-h-0">
            <div className="px-4 py-3 border-b border-border bg-muted/40 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <TrendingUp className="w-4 h-4 text-emerald-500 shrink-0" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground truncate">
                  {t('aiWb.healthDrawerTitle')}
                </h3>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
              {/* Computed Health Stats */}
              <div className="space-y-2">
                <div className="p-2.5 rounded-lg border border-border/70 bg-background/80 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    {t('aiWb.metric.liquidityRatio')}
                  </span>
                  <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {summary.liquidityRatio !== null ? `${summary.liquidityRatio.toFixed(2)}x` : '—'}
                  </span>
                </div>

                <div className="p-2.5 rounded-lg border border-border/70 bg-background/80 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    {t('aiWb.metric.debtors')}
                  </span>
                  <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">
                    ৳ {formatNumber(summary.debtorsTotal)}
                  </span>
                </div>

                <div className="p-2.5 rounded-lg border border-border/70 bg-background/80 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    {t('aiWb.metric.creditors')}
                  </span>
                  <span className="text-xs font-mono font-bold text-rose-600 dark:text-rose-400">
                    ৳ {formatNumber(summary.creditorsTotal)}
                  </span>
                </div>

                <div className="p-2.5 rounded-lg border border-border/70 bg-background/80 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    {t('aiWb.metric.stockValue')}
                  </span>
                  <span className="text-xs font-mono font-bold text-foreground">
                    ৳ {formatNumber(summary.stockValuation)}
                  </span>
                </div>
              </div>

              {/* Computed Auditor Note + Action */}
              <div className="p-3 rounded-xl border border-border bg-muted/30 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-foreground">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{t('aiWb.systemInsight')}</span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {summary.auditorNote}
                </p>
                <button
                  type="button"
                  onClick={onRunPeriodAudit}
                  disabled={generatingAi}
                  className="w-full h-8 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('aiWb.runPeriodAudit')}</span>
                </button>
              </div>

              {/* Real 7-Day Sales Activity Series */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>{t('aiWb.forecastTitle')}</span>
                  </h4>
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                    ৳ {formatNumber(summary.dailyRunRate)}/d
                  </span>
                </div>

                <div className="h-32 flex items-end justify-between gap-1.5 px-2 pt-4 pb-1.5 border border-border/70 rounded-xl bg-background/70">
                  {summary.sevenDaySeries.map((day) => {
                    const heightPct =
                      day.sales > 0 ? Math.max(12, Math.round((day.sales / maxDailySales) * 100)) : 4;
                    return (
                      <div
                        key={day.date}
                        className="flex-1 h-full flex flex-col justify-end items-center gap-1 group"
                        title={`${day.date}: ৳ ${formatNumber(day.sales)}`}
                      >
                        <div
                          className={cn(
                            'w-full rounded-t transition-all',
                            day.sales > 0
                              ? 'bg-emerald-500/75 group-hover:bg-emerald-500'
                              : 'bg-muted'
                          )}
                          style={{ height: `${heightPct}%` }}
                        />
                        <span className="text-[9px] font-mono text-muted-foreground">
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[10px] text-center text-muted-foreground">
                  {t('aiWb.projectedRunRate')}: ৳ {formatNumber(summary.dailyRunRate)}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
