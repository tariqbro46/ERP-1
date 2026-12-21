import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Filter,
  Mail,
  Plus,
  PlusCircle,
  Printer,
  RotateCw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatCurrency, formatNumber } from '../../lib/utils';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

export interface AuditTrailStats {
  total: number;
  created: number;
  updated: number;
  deleted: number;
  notes: number;
  uniqueUsers: number;
}

interface AuditTrailWorkbenchProps {
  loading: boolean;
  refreshing: boolean;
  logs: any[];
  allLogs: any[];
  stats: AuditTrailStats;
  searchTerm: string;
  onSearchTermChange: (val: string) => void;
  actionFilter: string;
  onActionFilterChange: (val: string) => void;
  entityFilter: string;
  onEntityFilterChange: (val: string) => void;
  datePreset: 'ALL' | 'TODAY' | 'YESTERDAY' | 'WEEK' | 'MONTH';
  onDatePresetChange: (val: 'ALL' | 'TODAY' | 'YESTERDAY' | 'WEEK' | 'MONTH') => void;
  isFounder: boolean;
  stripeView: boolean;
  onToggleStripeView: () => void;
  getActionBadge: (action: string) => React.ReactNode;
  getRowHistorySummary: (log: any) => {
    hasHistory: boolean;
    beforeAmount?: number;
    afterAmount?: number;
    difference?: number;
  };
  onInspectLog: (log: any) => void;
  onOpenRemarkModal: () => void;
  onOpenSystemAuditModal: () => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onExportCSV: () => void;
  onExportExcel: () => void;
  onEmailReport: () => void;
}

export const AuditTrailWorkbench: React.FC<AuditTrailWorkbenchProps> = ({
  loading,
  refreshing,
  logs,
  stats,
  searchTerm,
  onSearchTermChange,
  actionFilter,
  onActionFilterChange,
  entityFilter,
  onEntityFilterChange,
  datePreset,
  onDatePresetChange,
  isFounder,
  stripeView,
  onToggleStripeView,
  getActionBadge,
  getRowHistorySummary,
  onInspectLog,
  onOpenRemarkModal,
  onOpenSystemAuditModal,
  onRefresh,
  onResetFilters,
  onPrint,
  onDownloadPDF,
  onExportCSV,
  onExportExcel,
  onEmailReport,
}) => {
  const { t, language } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);

  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const handleToolbarEnter = useCallback((e: React.KeyboardEvent<HTMLElement>, allowSelect = false) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) return;
    if (allowSelect && hasNavigated && logs.length > 0) return;
    e.preventDefault();
    e.stopPropagation();
    advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
  }, [hasNavigated, logs.length]);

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
    if (activeIdx >= logs.length) setActiveIdx(0);
  }, [activeIdx, logs.length]);

  useEffect(() => {
    if (!hasNavigated) return;
    rowRefs.current[activeIdx]?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, hasNavigated]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"]')) return;

      const tag = target?.tagName?.toUpperCase() || '';
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable);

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
          onSearchTermChange('');
          setActiveIdx(0);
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

      if (logs.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setActiveIdx((prev) => (prev + 1 < logs.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setActiveIdx((prev) => (prev > 0 ? prev - 1 : logs.length - 1));
        return;
      }

      if (e.key === 'Enter' && !openMenu && tag !== 'BUTTON' && tag !== 'A' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        if (tag === 'INPUT' && !hasNavigated) return;
        const item = logs[activeIdx];
        if (item) {
          e.preventDefault();
          onInspectLog(item);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIdx, hasNavigated, logs, onInspectLog, onSearchTermChange, openMenu, searchTerm]);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col h-full flex-1 min-h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Workbench Toolbar */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative w-32 sm:w-36 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={actionFilter}
                onChange={(e) => onActionFilterChange(e.target.value)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('audWb.actionLabel')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-6 text-xs font-semibold text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="ALL">{t('audWb.allActions')}</option>
                <option value="CREATE">{t('audWb.created')}</option>
                <option value="UPDATE">{t('audWb.updated')}</option>
                <option value="DELETE">{t('audWb.deleted')}</option>
                <option value="NOTE">{t('audWb.remarks')}</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="relative w-32 sm:w-36 shrink-0">
              <select
                value={entityFilter}
                onChange={(e) => onEntityFilterChange(e.target.value)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('audWb.moduleLabel')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-3 pr-6 text-xs font-semibold text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="ALL">{t('audWb.allModules')}</option>
                <option value="VOUCHER">{t('audWb.vouchers')}</option>
                <option value="LEDGER">{t('audWb.ledgers')}</option>
                <option value="ITEM">{t('audWb.inventoryItems')}</option>
                <option value="SYSTEM">{t('audWb.systemSettings')}</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="hidden 2xl:inline-flex items-center bg-muted p-0.5 rounded-lg border border-border shrink-0">
              {(['ALL', 'TODAY', 'YESTERDAY', 'WEEK', 'MONTH'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onDatePresetChange(preset)}
                  className={cn(
                    'h-7 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    datePreset === preset ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {preset === 'ALL' && t('audWb.presetAll')}
                  {preset === 'TODAY' && t('audWb.presetToday')}
                  {preset === 'YESTERDAY' && t('audWb.presetYesterday')}
                  {preset === 'WEEK' && t('audWb.presetWeek')}
                  {preset === 'MONTH' && t('audWb.presetMonth')}
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  setHasNavigated(false);
                  onSearchTermChange(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('audWb.searchPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {searchTerm ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      onSearchTermChange('');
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
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            {isFounder && (
              <button
                type="button"
                onClick={onOpenSystemAuditModal}
                className="h-8 px-2.5 bg-secondary hover:bg-secondary/90 text-secondary-foreground rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
                title={t('audWb.systemAuditBtn')}
              >
                <Shield className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">{t('audWb.systemAuditBtn')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenRemarkModal}
              className="h-8 px-2.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('audWb.addRemark')}</span>
            </button>

            {/* Export */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((p) => (p === 'export' ? null : 'export'))}
                disabled={loading || logs.length === 0}
                className="h-8 px-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-colors text-[11px] font-semibold flex items-center gap-1 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'export'}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{t('wb.exportMenu')}</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {openMenu === 'export' && (
                <div className="absolute right-0 mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button type="button" onClick={() => { setOpenMenu(null); onPrint(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <Printer className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('audWb.printCertified')}</span>
                  </button>
                  <button type="button" onClick={() => { setOpenMenu(null); onEmailReport(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.emailReport')}</span>
                  </button>
                  <button type="button" onClick={() => { setOpenMenu(null); onDownloadPDF(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.printPdf')}</span>
                  </button>
                  <button type="button" onClick={() => { setOpenMenu(null); onExportExcel(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t('wb.exportExcel')}</span>
                  </button>
                  <button type="button" onClick={() => { setOpenMenu(null); onExportCSV(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <Download className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>{t('audWb.exportCsv')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Configure */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((p) => (p === 'configure' ? null : 'configure'))}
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
                    onClick={onToggleStripeView}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>{t('wb.stripeView')}</span>
                    <span className={cn('text-[10px] tracking-wide', stripeView ? 'px-1.5 py-0.5 rounded font-bold bg-highlight text-highlight-foreground' : 'text-muted-foreground')}>
                      {stripeView ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((p) => (p === 'actions' ? null : 'actions'))}
                className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'actions'}
              >
                <span>{t('wb.actionsMenu')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>

              {openMenu === 'actions' && (
                <div className="absolute right-0 mt-1.5 w-48 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => { setOpenMenu(null); onRefresh(); }}
                    disabled={refreshing}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCw className={cn('w-3.5 h-3.5 text-muted-foreground', refreshing && 'animate-spin text-primary')} />
                    <span>{t('wb.refresh')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setOpenMenu(null); onResetFilters(); }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col gap-3 overflow-hidden">
        {/* Metric Strip + Compact Preset Filter on smaller screens */}
        <div className="flex-none grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <div className="bg-card border border-border rounded-xl px-3.5 py-2 flex items-center gap-2.5 shadow-2xs">
            <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
              <Clock className="w-3.5 h-3.5" />
            </div>
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground">{t('audWb.totalActivities')}</p>
              <p className="text-sm font-black font-mono tabular-nums">{formatNumber(stats.total)}</p>
            </div>
          </div>
          <div className="bg-card border border-border rounded-xl px-3.5 py-2 flex items-center gap-2.5 shadow-2xs">
            <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <PlusCircle className="w-3.5 h-3.5" />
            </div>
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground">{t('audWb.entriesCreated')}</p>
              <p className="text-sm font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{formatNumber(stats.created)}</p>
            </div>
          </div>
          <div className="bg-card border border-border rounded-xl px-3.5 py-2 flex items-center gap-2.5 shadow-2xs">
            <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Edit3 className="w-3.5 h-3.5" />
            </div>
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground">{t('audWb.modifiedEntries')}</p>
              <p className="text-sm font-black font-mono tabular-nums text-blue-600 dark:text-blue-400">{formatNumber(stats.updated)}</p>
            </div>
          </div>
          <div className="bg-card border border-border rounded-xl px-3.5 py-2 flex items-center gap-2.5 shadow-2xs">
            <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground">{t('audWb.deletedRecords')}</p>
              <p className="text-sm font-black font-mono tabular-nums text-rose-600 dark:text-rose-400">{formatNumber(stats.deleted)}</p>
            </div>
          </div>
          <div className="bg-card border border-border rounded-xl px-3.5 py-2 flex items-center gap-2.5 shadow-2xs col-span-2 sm:col-span-1">
            <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400">
              <ShieldCheck className="w-3.5 h-3.5" />
            </div>
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground">{t('audWb.auditRemarks')}</p>
              <p className="text-sm font-black font-mono tabular-nums text-purple-600 dark:text-purple-400">{formatNumber(stats.notes)}</p>
            </div>
          </div>
        </div>

        {/* Scrollable Audit Table */}
        <div className="flex-1 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden">
          {loading ? (
            <div className="p-4 flex-1">
              <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left border-separate border-spacing-0 min-w-[900px]">
                <thead className="sticky top-0 z-20 bg-muted">
                  <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5 border-b border-border align-middle">{t('audWb.colDateTime')}</th>
                    <th className="px-4 py-2.5 border-b border-border align-middle">{t('audWb.colActionType')}</th>
                    <th className="px-4 py-2.5 border-b border-border align-middle">{t('audWb.colModuleVoucher')}</th>
                    <th className="px-4 py-2.5 border-b border-border align-middle">{t('audWb.colPerformedBy')}</th>
                    <th className="px-4 py-2.5 border-b border-border align-middle">{t('audWb.colAuditDetails')}</th>
                    <th className="px-4 py-2.5 border-b border-border text-right align-middle">{t('audWb.colInspect')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 text-xs">
                  {logs.length > 0 ? (
                    logs.map((log, idx) => {
                      const dateObj = new Date(log.createdAt);
                      const isRecent = Date.now() - dateObj.getTime() < 3600000;
                      const isHighlighted = hasNavigated && activeIdx === idx;
                      const isStripe = stripeView && idx % 2 !== 0;
                      const itemHistory = getRowHistorySummary(log);

                      return (
                        <tr
                          key={log.id || idx}
                          ref={(el) => { rowRefs.current[idx] = el; }}
                          onClick={() => onInspectLog(log)}
                          onMouseEnter={() => setActiveIdx(idx)}
                          className={cn(
                            'transition-colors cursor-pointer group',
                            isHighlighted
                              ? 'bg-primary/10'
                              : isStripe
                              ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                              : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-4 py-2.5 whitespace-nowrap align-middle">
                            <div className="font-bold text-foreground">
                              {dateObj.toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-US', {
                                year: 'numeric',
                                month: 'short',
                                day: '2-digit',
                              })}
                            </div>
                            <div className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                              <span>{dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                              {isRecent && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-highlight/10 text-highlight">
                                  NEW
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-2.5 whitespace-nowrap align-middle">
                            {getActionBadge(log.action)}
                          </td>

                          <td className="px-4 py-2.5 whitespace-nowrap align-middle">
                            <span className="font-mono font-bold text-foreground bg-muted/60 px-2 py-0.5 rounded-md text-[11px] border border-border">
                              {log.voucher_no || log.entity_id || (log.entity_type ? String(log.entity_type).toUpperCase() : 'SYSTEM')}
                            </span>
                            {log.v_type && (
                              <div className="text-[10px] text-muted-foreground mt-0.5 font-medium">
                                {log.v_type}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-2.5 whitespace-nowrap align-middle">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center font-bold text-[10px] shrink-0">
                                {(log.userName || log.userId || 'U')[0].toUpperCase()}
                              </div>
                              <div>
                                <div className="font-bold leading-tight text-foreground">
                                  {log.userName || log.userId || 'System'}
                                </div>
                                <div className="text-[10px] text-muted-foreground">
                                  {log.userRole || 'Operator'}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-2.5 align-middle">
                            <p className="text-foreground leading-relaxed font-medium line-clamp-2 max-w-xl">
                              {log.details}
                            </p>
                            {itemHistory.hasHistory ? (
                              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold border border-rose-500/20">
                                  <span>{t('audWb.beforeLabel')}</span>
                                  <span className="font-mono">{formatCurrency(itemHistory.beforeAmount ?? 0)}</span>
                                </span>
                                <span className="text-muted-foreground text-[10px]">➔</span>
                                <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20">
                                  <span>{t('audWb.afterLabel')}</span>
                                  <span className="font-mono">{formatCurrency(itemHistory.afterAmount ?? 0)}</span>
                                </span>
                              </div>
                            ) : log.amount !== undefined && log.amount > 0 ? (
                              <span className="inline-block mt-1 text-[11px] font-bold text-primary font-mono">
                                {t('audWb.amountLabel')} {formatCurrency(log.amount)}
                              </span>
                            ) : null}
                          </td>

                          <td className="px-4 py-2.5 text-right whitespace-nowrap align-middle">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onInspectLog(log);
                              }}
                              className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-primary hover:bg-muted transition-colors cursor-pointer"
                              title={t('audWb.inspectTitle')}
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground align-middle">
                        <p className="font-semibold text-foreground text-sm">{t('audWb.noRecords')}</p>
                        <p className="text-xs text-muted-foreground mt-1">{t('audWb.noRecordsDesc')}</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
