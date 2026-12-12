import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightCircle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Edit2,
  FileSpreadsheet,
  Mail,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber } from '../../lib/utils';
import { Interaction, Lead } from '../../types';
import { SkeletonLoader } from '../SkeletonLoader';
import { containVoucherTab } from '../voucher/types';
import { CRMUiConfig } from './CRMConfigModal';

const TOOLBAR_FOCUS_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

const STAGE_PROBABILITY: Record<Lead['status'], number> = {
  New: 15,
  Qualified: 35,
  Proposal: 60,
  Negotiation: 80,
  Won: 100,
  Lost: 0,
};

const formatTimestamp = (raw: any): string => {
  if (!raw) return '';
  try {
    const d =
      typeof raw?.toDate === 'function'
        ? raw.toDate()
        : raw instanceof Date
        ? raw
        : new Date(raw);
    if (isNaN(d.getTime())) return '';
    return format(d, 'dd MMM yy, HH:mm');
  } catch {
    return '';
  }
};

interface CRMWorkbenchProps {
  leads: Lead[];
  filteredLeads: Lead[];
  interactions: Interaction[];
  distinctSources: string[];
  loading: boolean;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  statusFilter: Lead['status'] | 'All';
  onStatusFilterChange: (val: Lead['status'] | 'All') => void;
  sourceFilter: string;
  onSourceFilterChange: (val: string) => void;
  selectedLead: Lead | null;
  onSelectLead: (lead: Lead | null) => void;
  uiConfig: CRMUiConfig;
  isModalOpen: boolean;
  convertingLeadId: string | null;
  onOpenConfig: () => void;
  onToggleDetailPanel: () => void;
  onAddLead: () => void;
  onEditLead: (lead: Lead) => void;
  onDeleteLead: (lead: Lead) => void;
  onStatusChange: (lead: Lead, status: Lead['status']) => void;
  onAddInteraction: (leadId: string, type: Interaction['type'], details: string) => Promise<void>;
  onDeleteInteraction: (interactionId: string) => Promise<void>;
  onConvertToLedger: (lead: Lead) => Promise<void>;
  onCreateOrderFromLead: (lead: Lead) => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const CRMWorkbench: React.FC<CRMWorkbenchProps> = ({
  leads,
  filteredLeads,
  interactions,
  distinctSources,
  loading,
  searchTerm,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  sourceFilter,
  onSourceFilterChange,
  selectedLead,
  onSelectLead,
  uiConfig,
  isModalOpen,
  convertingLeadId,
  onOpenConfig,
  onToggleDetailPanel,
  onAddLead,
  onEditLead,
  onDeleteLead,
  onStatusChange,
  onAddInteraction,
  onDeleteInteraction,
  onConvertToLedger,
  onCreateOrderFromLead,
  onRefresh,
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
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const footerScrollRef = useRef<HTMLDivElement>(null);

  const [openMenu, setOpenMenu] = useState<'export' | 'actions' | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [scrollbarGutter, setScrollbarGutter] = useState(0);

  const [interactionType, setInteractionType] = useState<Interaction['type']>('Call');
  const [interactionDetails, setInteractionDetails] = useState('');
  const [savingInteraction, setSavingInteraction] = useState(false);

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
  }, [filteredLeads.length, loading, uiConfig]);

  const pipelineStats = useMemo(() => {
    let totalPipelineValue = 0;
    let wonValue = 0;
    let wonCount = 0;
    let activeCount = 0;

    leads.forEach((lead) => {
      const val = Number(lead.estimatedValue) || 0;
      totalPipelineValue += val;
      if (lead.status === 'Won') {
        wonCount += 1;
        wonValue += val;
      } else if (lead.status !== 'Lost') {
        activeCount += 1;
      }
    });

    const closedCount = wonCount + leads.filter((l) => l.status === 'Lost').length;
    const winRate = closedCount > 0 ? Math.round((wonCount / closedCount) * 100) : 0;

    const filteredValue = filteredLeads.reduce(
      (sum, l) => sum + (Number(l.estimatedValue) || 0),
      0
    );

    return {
      totalCount: leads.length,
      activeCount,
      wonCount,
      winRate,
      totalPipelineValue,
      wonValue,
      filteredValue,
    };
  }, [leads, filteredLeads]);

  const interactionCountByLead = useMemo(() => {
    const counts: Record<string, number> = {};
    interactions.forEach((item) => {
      if (item.leadId) {
        counts[item.leadId] = (counts[item.leadId] || 0) + 1;
      }
    });
    return counts;
  }, [interactions]);

  const selectedLeadInteractions = useMemo(() => {
    if (!selectedLead) return [];
    return interactions
      .filter((item) => item.leadId === selectedLead.id)
      .sort((a, b) => {
        const da = new Date(
          typeof a.createdAt?.toDate === 'function' ? a.createdAt.toDate() : a.date || a.createdAt || 0
        ).getTime();
        const db = new Date(
          typeof b.createdAt?.toDate === 'function' ? b.createdAt.toDate() : b.date || b.createdAt || 0
        ).getTime();
        return (isNaN(db) ? 0 : db) - (isNaN(da) ? 0 : da);
      });
  }, [interactions, selectedLead]);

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
    if (nextEl instanceof HTMLInputElement && nextEl.type === 'text') {
      nextEl.select();
    }
  }, []);

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && filteredLeads.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(e.currentTarget as HTMLElement);
    },
    [advanceToolbarFocus, filteredLeads.length, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedIdx(0);
    setHasNavigated(false);
  }, [searchTerm, statusFilter, sourceFilter]);

  useEffect(() => {
    if (!hasNavigated) return;
    rowRefs.current[selectedIdx]?.scrollIntoView({ block: 'nearest' });
  }, [selectedIdx, hasNavigated]);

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

      if (filteredLeads.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => {
          const next = prev + 1 < filteredLeads.length ? prev + 1 : 0;
          onSelectLead(filteredLeads[next]);
          return next;
        });
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => {
          const next = prev > 0 ? prev - 1 : filteredLeads.length - 1;
          onSelectLead(filteredLeads[next]);
          return next;
        });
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
        const selected = filteredLeads[selectedIdx];
        if (!selected) return;
        e.preventDefault();
        onSelectLead(selected);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    filteredLeads,
    hasNavigated,
    isModalOpen,
    onOpenConfig,
    onSearchChange,
    onSelectLead,
    openMenu,
    searchTerm,
    selectedIdx,
  ]);

  const getStatusStyle = (status: Lead['status']) => {
    switch (status) {
      case 'New':
        return 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/25';
      case 'Qualified':
        return 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/25';
      case 'Proposal':
        return 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25';
      case 'Negotiation':
        return 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/25';
      case 'Won':
        return 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25';
      case 'Lost':
        return 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/25';
      default:
        return 'text-muted-foreground bg-muted border-border';
    }
  };

  const handleSubmitInteraction = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedLead || !interactionDetails.trim() || savingInteraction) return;
    setSavingInteraction(true);
    try {
      await onAddInteraction(selectedLead.id, interactionType, interactionDetails.trim());
      setInteractionDetails('');
    } finally {
      setSavingInteraction(false);
    }
  };

  const colCount = 7 + (uiConfig.showEstimatedValue ? 1 : 0);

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
            <div className="relative flex-1 min-w-[160px]">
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
                placeholder={t('crmWb.searchPlaceholder')}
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

            <select
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value as Lead['status'] | 'All')}
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('crmWb.allStatuses')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="All">{t('crmWb.allStatuses')}</option>
              <option value="New">{t('crmWb.status.New')}</option>
              <option value="Qualified">{t('crmWb.status.Qualified')}</option>
              <option value="Proposal">{t('crmWb.status.Proposal')}</option>
              <option value="Negotiation">{t('crmWb.status.Negotiation')}</option>
              <option value="Won">{t('crmWb.status.Won')}</option>
              <option value="Lost">{t('crmWb.status.Lost')}</option>
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => onSourceFilterChange(e.target.value)}
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('crmWb.allSources')}
              className="h-8 max-w-[150px] bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0 truncate"
            >
              <option value="All">{t('crmWb.allSources')}</option>
              {distinctSources.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>

          <div
            className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0"
            ref={menuContainerRef}
          >
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                disabled={loading}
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
                <div className="absolute right-0 mt-1.5 w-52 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRefresh();
                    }}
                    disabled={loading}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <RotateCw
                      className={cn(
                        'w-3.5 h-3.5 text-muted-foreground shrink-0',
                        loading && 'animate-spin text-primary'
                      )}
                    />
                    <span>{t('wb.refresh')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onToggleDetailPanel();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    {uiConfig.showDetailPanel ? (
                      <PanelRightClose className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <PanelRightOpen className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    )}
                    <span>{t('crmWb.toggleDrawer')}</span>
                  </button>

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

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onAddLead();
              }}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{t('crmWb.addLead')}</span>
            </button>
          </div>
        </div>

        {/* Real Pipeline KPI Strip */}
        {uiConfig.showPipelineStrip && (
          <div className="mt-2 pt-2 border-t border-border/60 grid grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('crmWb.totalLeads')}
                </p>
                <p className="text-xs font-bold text-foreground tabular-nums">
                  {pipelineStats.totalCount}
                </p>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-muted text-muted-foreground tabular-nums shrink-0">
                {t('crmWb.openPipeline')}: {pipelineStats.activeCount}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('crmWb.wonDeals')}
                </p>
                <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {pipelineStats.wonCount}
                </p>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                {t('crmWb.winRate')}: {pipelineStats.winRate}%
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('crmWb.pipelineValue')}
                </p>
                <p className="text-xs font-bold text-foreground tabular-nums">
                  ৳ {formatNumber(pipelineStats.totalPipelineValue)}
                </p>
              </div>
              <span className="text-[10px] text-muted-foreground tabular-nums truncate">
                {t('crmWb.wonValue')}: ৳ {formatNumber(pipelineStats.wonValue)}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('crmWb.interactions')}
                </p>
                <p className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  {interactions.length}
                </p>
              </div>
              <span className="text-[10px] text-muted-foreground tabular-nums truncate">
                {filteredLeads.length}/{leads.length}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Bounded Workspace: Table + Optional Intelligence Drawer */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col lg:flex-row gap-3.5 overflow-hidden">
        {/* Leads Table */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          {loading ? (
            <div className="p-4">
              <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
            </div>
          ) : (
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
                <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[820px]">
                  <colgroup>
                    <col className="w-10" />
                    <col />
                    <col className="w-44" />
                    <col className="w-28" />
                    {uiConfig.showEstimatedValue && <col className="w-28" />}
                    <col className="w-32" />
                    <col className="w-36" />
                    <col className="w-36" />
                  </colgroup>
                  <thead className="sticky top-0 z-20">
                    <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-2.5 text-center bg-muted border-b border-border align-middle">
                        #
                      </th>
                      <th className="px-4 py-2.5 bg-muted border-b border-l border-border align-middle">
                        {t('crmWb.leadContact')}
                      </th>
                      <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                        {t('crmWb.contactInfo')}
                      </th>
                      <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                        {t('crmWb.source')}
                      </th>
                      {uiConfig.showEstimatedValue && (
                        <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('crmWb.estimatedValue')}
                        </th>
                      )}
                      <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                        {t('common.status')}
                      </th>
                      <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                        {t('crmWb.lastContact')}
                      </th>
                      <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                        {t('common.actions')}
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-border/50 text-xs bg-card">
                    {filteredLeads.length === 0 ? (
                      <tr>
                        <td
                          colSpan={colCount}
                          className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                        >
                          {t('crmWb.noLeadsFound')}
                        </td>
                      </tr>
                    ) : (
                      filteredLeads.map((lead, idx) => {
                        const isActiveSelected = selectedLead?.id === lead.id;
                        const isKeySelected = hasNavigated && selectedIdx === idx;
                        const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;
                        const intCount = interactionCountByLead[lead.id] || 0;
                        const lastContactLabel = formatTimestamp(lead.lastContactDate);

                        return (
                          <tr
                            key={lead.id}
                            ref={(el) => {
                              rowRefs.current[idx] = el;
                            }}
                            onMouseEnter={() => setSelectedIdx(idx)}
                            onClick={() => onSelectLead(lead)}
                            className={cn(
                              'transition-colors cursor-pointer group',
                              isActiveSelected || isKeySelected
                                ? 'bg-primary/10 hover:bg-primary/15'
                                : isStripedOdd
                                ? 'bg-foreground/[0.06] dark:bg-foreground/[0.08] hover:bg-foreground/[0.11]'
                                : 'hover:bg-muted/40'
                            )}
                          >
                            <td className="px-3 py-2 text-center text-muted-foreground tabular-nums align-middle">
                              {idx + 1}
                            </td>

                            <td className="px-4 py-2 border-l border-border/20 align-middle">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-semibold text-foreground uppercase tracking-tight truncate">
                                  {lead.name}
                                </span>
                                {uiConfig.showConversionBadges && lead.convertedLedgerId && (
                                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0">
                                    {t('crmWb.ledgerLinked')}
                                  </span>
                                )}
                              </div>
                              {lead.notes && (
                                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                                  {lead.notes}
                                </p>
                              )}
                            </td>

                            <td className="px-3 py-2 border-l border-border/20 align-middle">
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex items-center gap-1.5 text-[11px] text-foreground truncate">
                                  <Phone className="w-3 h-3 text-muted-foreground shrink-0" />
                                  <span className="truncate">{lead.phone || '—'}</span>
                                </div>
                                {lead.email && (
                                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground truncate">
                                    <Mail className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{lead.email}</span>
                                  </div>
                                )}
                              </div>
                            </td>

                            <td className="px-3 py-2 text-center border-l border-border/20 align-middle">
                              <span className="inline-flex items-center text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border/60 truncate max-w-full">
                                {lead.source || 'Direct'}
                              </span>
                            </td>

                            {uiConfig.showEstimatedValue && (
                              <td className="px-3 py-2 text-right font-semibold tabular-nums border-l border-border/20 align-middle whitespace-nowrap">
                                {formatNumber(Number(lead.estimatedValue) || 0)}
                              </td>
                            )}

                            <td
                              className="px-3 py-2 text-center border-l border-border/20 align-middle"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                value={lead.status}
                                onChange={(e) =>
                                  onStatusChange(lead, e.target.value as Lead['status'])
                                }
                                aria-label={t('common.status')}
                                className={cn(
                                  'text-[10px] font-bold uppercase px-2 py-1 rounded-full border outline-none cursor-pointer w-full min-w-[96px]',
                                  getStatusStyle(lead.status)
                                )}
                              >
                                <option value="New">{t('crmWb.status.New')}</option>
                                <option value="Qualified">{t('crmWb.status.Qualified')}</option>
                                <option value="Proposal">{t('crmWb.status.Proposal')}</option>
                                <option value="Negotiation">{t('crmWb.status.Negotiation')}</option>
                                <option value="Won">{t('crmWb.status.Won')}</option>
                                <option value="Lost">{t('crmWb.status.Lost')}</option>
                              </select>
                            </td>

                            <td className="px-3 py-2 text-center border-l border-border/20 align-middle">
                              <div className="flex flex-col items-center">
                                <span className="text-[11px] font-semibold text-foreground tabular-nums">
                                  {intCount} {t('crmWb.interactions')}
                                </span>
                                <span className="text-[10px] text-muted-foreground tabular-nums truncate max-w-full">
                                  {lastContactLabel || t('crmWb.neverContacted')}
                                </span>
                              </div>
                            </td>

                            <td
                              className="px-3 py-2 text-right border-l border-border/20 align-middle"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onEditLead(lead)}
                                  title={t('common.edit')}
                                  className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                                >
                                  <Edit2 className="w-3 h-3 shrink-0" />
                                  <span>{t('common.edit')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteLead(lead)}
                                  title={t('common.delete')}
                                  className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                                >
                                  <Trash2 className="w-3 h-3 shrink-0" />
                                  <span>{t('common.delete')}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pinned Bottom Summary Bar */}
              <div
                ref={footerScrollRef}
                style={scrollbarGutter ? { paddingRight: scrollbarGutter } : undefined}
                className="flex-none overflow-hidden border-t-2 border-border bg-muted shadow-[0_-2px_6px_rgba(0,0,0,0.06)]"
              >
                <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[820px] text-xs">
                  <colgroup>
                    <col className="w-10" />
                    <col />
                    <col className="w-44" />
                    <col className="w-28" />
                    {uiConfig.showEstimatedValue && <col className="w-28" />}
                    <col className="w-32" />
                    <col className="w-36" />
                    <col className="w-36" />
                  </colgroup>
                  <tbody>
                    <tr className="font-bold text-foreground">
                      <td
                        colSpan={3}
                        className="px-4 py-2.5 uppercase text-[11px] tracking-wider align-middle"
                      >
                        <div className="flex items-center gap-3 flex-wrap">
                          <span>
                            {t('crmWb.totalLeads')}: {filteredLeads.length}
                          </span>
                          <span className="text-[10px] font-semibold text-muted-foreground">
                            ({t('crmWb.wonDeals')}: {pipelineStats.wonCount} · {t('crmWb.winRate')}:{' '}
                            {pipelineStats.winRate}%)
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center border-l border-border align-middle text-[10px] text-muted-foreground uppercase">
                        {statusFilter}
                      </td>
                      {uiConfig.showEstimatedValue && (
                        <td className="px-3 py-2.5 text-right tabular-nums border-l border-border align-middle whitespace-nowrap">
                          <span className="block text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
                            {t('crmWb.pipelineValue')}
                          </span>
                          <span className="text-primary">
                            ৳ {formatNumber(pipelineStats.filteredValue)}
                          </span>
                        </td>
                      )}
                      <td
                        colSpan={3}
                        className="px-3 py-2.5 text-right border-l border-border align-middle text-[10px] text-muted-foreground"
                      >
                        {t('crmWb.interactions')}: {interactions.length}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Right Lead Intelligence & Interactions Timeline Panel */}
        {uiConfig.showDetailPanel && (
          <div className="w-full lg:w-[370px] xl:w-[410px] shrink-0 min-h-0 flex flex-col bg-card border border-border rounded-xl shadow-xs overflow-hidden">
            {!selectedLead ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                  <TrendingUp className="w-7 h-7 text-primary" />
                </div>
                <h2 className="text-xs font-bold uppercase tracking-widest text-foreground">
                  {t('crmWb.selectLeadTitle')}
                </h2>
                <p className="text-[11px] text-muted-foreground max-w-[240px] leading-relaxed">
                  {t('crmWb.selectLeadHint')}
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {/* Profile Summary Header */}
                <div className="flex-none p-4 border-b border-border bg-muted/20 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold shrink-0">
                        {(selectedLead.name || '?')[0].toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-foreground uppercase tracking-tight truncate">
                          {selectedLead.name}
                        </h3>
                        <p className="text-[10px] text-muted-foreground font-mono truncate">
                          {t('crmWb.customerRef')}: LD-{selectedLead.id.slice(-6).toUpperCase()}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditLead(selectedLead)}
                      className="h-7 px-2 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>{t('common.edit')}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/60">
                    <div className="p-2 rounded-lg bg-background border border-border/70">
                      <p className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {t('crmWb.estimatedValue')}
                      </p>
                      <p className="text-xs font-bold text-foreground tabular-nums mt-0.5">
                        ৳ {formatNumber(Number(selectedLead.estimatedValue) || 0)}
                      </p>
                    </div>
                    <div className="p-2 rounded-lg bg-background border border-border/70">
                      <p className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {t('crmWb.stageScore')}
                      </p>
                      <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                        {STAGE_PROBABILITY[selectedLead.status] ?? 0}% ({t(`crmWb.status.${selectedLead.status}`)})
                      </p>
                    </div>
                  </div>

                  {/* Direct Conversion Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {selectedLead.convertedLedgerId ? (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate max-w-[160px]">
                          {selectedLead.convertedLedgerName || t('crmWb.ledgerLinked')}
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={convertingLeadId === selectedLead.id}
                        onClick={() => onConvertToLedger(selectedLead)}
                        className="h-8 px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-600 text-white hover:bg-emerald-700 transition-colors text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <ArrowRightCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('crmWb.convertToLedger')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onCreateOrderFromLead(selectedLead)}
                      className="h-8 px-2.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('crmWb.createOrder')}</span>
                    </button>
                  </div>
                </div>

                {/* Timeline Header */}
                <div className="flex-none px-4 py-2.5 border-b border-border bg-muted/30 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-foreground">
                      {t('crmWb.timelineTitle')}
                    </h4>
                  </div>
                  <span className="text-[10px] font-semibold text-muted-foreground tabular-nums">
                    {selectedLeadInteractions.length}
                  </span>
                </div>

                {/* Scrollable Timeline List */}
                <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 custom-scrollbar">
                  {selectedLeadInteractions.length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <Users className="w-8 h-8 text-muted-foreground/40 mx-auto" />
                      <p className="text-[11px] text-muted-foreground max-w-[240px] mx-auto">
                        {t('crmWb.noInteractionsYet')}
                      </p>
                    </div>
                  ) : (
                    <div className="relative pl-5 space-y-4 border-l border-border ml-1.5">
                      {selectedLeadInteractions.map((item) => (
                        <div key={item.id} className="relative group">
                          <div
                            className={cn(
                              'absolute -left-[25px] top-1 w-2.5 h-2.5 rounded-full ring-4',
                              item.type === 'Call'
                                ? 'bg-blue-500 ring-blue-500/15'
                                : item.type === 'Meeting'
                                ? 'bg-emerald-500 ring-emerald-500/15'
                                : item.type === 'Email'
                                ? 'bg-purple-500 ring-purple-500/15'
                                : 'bg-amber-500 ring-amber-500/15'
                            )}
                          />
                          <div className="p-2.5 rounded-lg bg-background border border-border/70 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                {item.type === 'Call' ? (
                                  <Phone className="w-3 h-3 text-blue-500" />
                                ) : item.type === 'Email' ? (
                                  <Mail className="w-3 h-3 text-purple-500" />
                                ) : (
                                  <MessageSquare className="w-3 h-3 text-emerald-500" />
                                )}
                                <span className="text-[10px] font-bold uppercase tracking-wider text-foreground">
                                  {t(`crmWb.interaction.${item.type}`)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onDeleteInteraction(item.id)}
                                title={t('common.delete')}
                                className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-all cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <p className="text-xs text-foreground leading-relaxed whitespace-pre-wrap break-words">
                              {item.details}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {formatTimestamp(item.date || item.createdAt) || '—'} ·{' '}
                              {item.userName || 'ERP User'}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Add Activity Footer */}
                <form
                  onSubmit={handleSubmitInteraction}
                  className="flex-none p-3 border-t border-border bg-muted/30 space-y-2"
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['Call', 'Meeting', 'Email', 'Note'] as Interaction['type'][]).map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setInteractionType(type)}
                        className={cn(
                          'px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer border',
                          interactionType === type
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background text-muted-foreground border-border hover:text-foreground'
                        )}
                      >
                        {t(`crmWb.interaction.${type}`)}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-end gap-2">
                    <textarea
                      value={interactionDetails}
                      onChange={(e) => setInteractionDetails(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          handleSubmitInteraction();
                        }
                      }}
                      placeholder={t('crmWb.addActivityPlaceholder')}
                      rows={2}
                      className="flex-1 bg-background border border-border rounded-lg px-2.5 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary resize-none"
                    />
                    <button
                      type="submit"
                      disabled={!interactionDetails.trim() || savingInteraction}
                      title={t('crmWb.logActivity')}
                      className="h-9 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-45 transition-colors text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {savingInteraction ? (
                        <Clock className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>{t('crmWb.logActivity')}</span>
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
