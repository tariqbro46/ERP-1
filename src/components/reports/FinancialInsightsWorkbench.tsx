import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileSpreadsheet,
  Mail,
  Printer,
  RotateCw,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber } from '../../lib/utils';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

export interface FinancialInsightsWorkbenchProps {
  loading: boolean;
  activeTab: string;
  onActiveTabChange: (tab: string) => void;
  cashFlowData: any[];
  comparisonData: any[];
  netProfitChange: number;
  bankAccounts: string[];
  selectedBank: string;
  onSelectedBankChange: (bank: string) => void;
  reconSearchTerm: string;
  onReconSearchTermChange: (val: string) => void;
  visibleReconRows: any[];
  reconSummary: {
    booksBalance: number;
    unreconciledAmount: number;
    bankBalance: number;
  };
  importNotice: string;
  onTriggerFileImport: () => void;
  onToggleMatch: (id: string, currentState: boolean) => void;
  stripeView: boolean;
  onToggleStripeView: () => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const FinancialInsightsWorkbench: React.FC<FinancialInsightsWorkbenchProps> = ({
  loading,
  activeTab,
  onActiveTabChange,
  cashFlowData,
  comparisonData,
  netProfitChange,
  bankAccounts,
  selectedBank,
  onSelectedBankChange,
  reconSearchTerm,
  onReconSearchTermChange,
  visibleReconRows,
  reconSummary,
  importNotice,
  onTriggerFileImport,
  onToggleMatch,
  stripeView,
  onToggleStripeView,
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

  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);

  const handleToolbarEnter = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) return;
    e.preventDefault();
    e.stopPropagation();
    advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
  }, []);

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
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"]')) return;

      const tag = target?.tagName?.toUpperCase() || '';
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable);

      if (e.key === '/' && !isEditable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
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
        if (reconSearchTerm) {
          e.preventDefault();
          onReconSearchTermChange('');
          searchInputRef.current?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onReconSearchTermChange, openMenu, reconSearchTerm]);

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
            <div className="inline-flex bg-muted p-0.5 rounded-lg border border-border shrink-0">
              <button
                type="button"
                onClick={() => onActiveTabChange('forecast')}
                className={cn(
                  'h-7 px-3 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  activeTab === 'forecast' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('insights.forecastComparison')}
              </button>
              <button
                type="button"
                onClick={() => onActiveTabChange('reconciliation')}
                className={cn(
                  'h-7 px-3 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  activeTab === 'reconciliation' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('insights.bankReconciliation')}
              </button>
            </div>

            {activeTab === 'reconciliation' && (
              <>
                <div className="relative w-36 sm:w-44 shrink-0">
                  <select
                    value={selectedBank}
                    onChange={(e) => onSelectedBankChange(e.target.value)}
                    onKeyDown={handleToolbarEnter}
                    className="w-full h-8 bg-background border border-border rounded-lg pl-3 pr-6 text-xs font-semibold text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
                  >
                    <option value="ALL">{t('common.all')}</option>
                    {bankAccounts.map((bank) => (
                      <option key={bank} value={bank}>
                        {bank}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                <div className="relative flex-1 min-w-[160px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={reconSearchTerm}
                    onChange={(e) => onReconSearchTermChange(e.target.value)}
                    onKeyDown={handleToolbarEnter}
                    placeholder={t('insWb.searchPlaceholder')}
                    className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
                  />
                  {reconSearchTerm && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => onReconSearchTermChange('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            {activeTab === 'reconciliation' && (
              <button
                type="button"
                onClick={onTriggerFileImport}
                className="h-8 px-2.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('insights.importStatement')}</span>
              </button>
            )}

            {/* Export */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((p) => (p === 'export' ? null : 'export'))}
                disabled={loading}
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
                    <span>{t('wb.print')}</span>
                  </button>
                  <button type="button" onClick={() => { setOpenMenu(null); onEmailReport(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.emailReport')}</span>
                  </button>
                  <button type="button" onClick={() => { setOpenMenu(null); onDownloadPDF(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.printPdf')}</span>
                  </button>
                  <button type="button" onClick={() => { setOpenMenu(null); onDownloadExcel(); }} className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t('wb.exportExcel')}</span>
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
                    disabled={loading}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCw className={cn('w-3.5 h-3.5 text-muted-foreground', loading && 'animate-spin text-primary')} />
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
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 overflow-auto">
        {loading ? (
          <div className="bg-card border border-border rounded-xl p-4">
            <SkeletonLoader type="cards" pageKey="reports" isFullPage={false} />
          </div>
        ) : activeTab === 'forecast' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Cash Flow Forecast Chart */}
            <div className="bg-card border border-border rounded-xl p-5 space-y-5 shadow-xs">
              <div className="flex justify-between items-center">
                <h2 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2 text-foreground">
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                  {t('insights.cashFlowForecast')}
                </h2>
                <span className="text-[10px] text-muted-foreground uppercase font-semibold">
                  {t('insights.next3Months')}
                </span>
              </div>

              <div className="h-[300px] w-full select-none">
                {cashFlowData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={cashFlowData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                      <XAxis dataKey="month" fontSize={10} tick={{ fill: 'currentColor' }} axisLine={false} tickLine={false} />
                      <YAxis fontSize={10} tick={{ fill: 'currentColor' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--card)',
                          borderColor: 'var(--border)',
                          color: 'var(--foreground)',
                          borderRadius: '8px',
                          fontSize: '11px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '16px' }} />
                      <Bar dataKey="inflow" name={t('insWb.inflowCol')} fill="#10b981" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="outflow" name={t('insWb.outflowCol')} fill="#f43f5e" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center border border-dashed border-border rounded-xl text-xs uppercase tracking-widest text-muted-foreground">
                    {t('common.noData')}
                  </div>
                )}
              </div>

              <p className="text-[10px] text-muted-foreground italic leading-relaxed">
                {t('insWb.forecastNote')}
              </p>
            </div>

            {/* Period Comparison Card */}
            <div className="bg-card border border-border rounded-xl p-5 space-y-5 shadow-xs">
              <div className="flex justify-between items-center">
                <h2 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2 text-foreground">
                  <BarChart3 className="w-4 h-4 text-amber-500" />
                  {t('insights.periodComparison')}
                </h2>
                <span className="text-[10px] text-muted-foreground uppercase font-semibold">
                  {t('insights.currentVsPrevious')}
                </span>
              </div>

              <div className="space-y-4">
                {comparisonData.map((item, idx) => {
                  const diff = item.current - item.previous;
                  const percent =
                    item.previous === 0 ? (item.current === 0 ? 0 : 100) : (diff / item.previous) * 100;
                  const isPositive = diff >= 0;
                  const total = item.current + item.previous;
                  const barWidth = total > 0 ? Math.min(100, (item.current / total) * 100) : 0;

                  return (
                    <div key={idx} className="p-4 border border-border rounded-xl bg-muted/20 space-y-3">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold uppercase tracking-tight">
                          {item.key === 'revenue' ? t('insWb.revenue') : t('insWb.expenses')}
                        </span>
                        <div className={cn('flex items-center gap-1 text-[11px] font-bold', isPositive ? 'text-emerald-500' : 'text-rose-500')}>
                          {isPositive ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                          {Math.abs(percent).toFixed(1)}%
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase">{t('insights.currentMonth')}</p>
                          <p className="text-lg font-bold font-mono">৳ {formatNumber(item.current)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase">{t('insights.previousMonth')}</p>
                          <p className="text-lg font-bold font-mono text-muted-foreground">৳ {formatNumber(item.previous)}</p>
                        </div>
                      </div>
                      <div className="w-full bg-border h-1.5 rounded-full overflow-hidden">
                        <div
                          className={cn('h-full', item.key === 'revenue' ? 'bg-emerald-500' : 'bg-rose-500')}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-border flex justify-between items-center">
                <span className="text-[10px] text-muted-foreground uppercase font-bold">
                  {t('insights.netProfitChange')}
                </span>
                <span className={cn('text-sm font-bold font-mono', netProfitChange >= 0 ? 'text-emerald-500' : 'text-rose-500')}>
                  {netProfitChange > 0 ? '+' : netProfitChange < 0 ? '-' : ''}৳ {formatNumber(Math.abs(netProfitChange))}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col h-full gap-3">
            {/* Summary Cards */}
            <div className="flex-none grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="bg-card border border-border rounded-xl p-4 flex items-center justify-between shadow-2xs">
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase font-bold">{t('insights.booksBalance')}</p>
                  <p className="text-lg font-bold font-mono mt-0.5">
                    {reconSummary.booksBalance < 0 ? '-' : ''}৳ {formatNumber(Math.abs(reconSummary.booksBalance))}
                  </p>
                </div>
                <Calendar className="w-5 h-5 text-primary" />
              </div>
              <div className="bg-card border border-border rounded-xl p-4 flex items-center justify-between shadow-2xs">
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase font-bold">{t('insights.unreconciledAmount')}</p>
                  <p className="text-lg font-bold font-mono text-rose-500 mt-0.5">
                    ৳ {formatNumber(reconSummary.unreconciledAmount)}
                  </p>
                </div>
              </div>
              <div className="bg-card border border-border rounded-xl p-4 flex items-center justify-between shadow-2xs">
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase font-bold">{t('insights.bankBalance')}</p>
                  <p className="text-lg font-bold font-mono text-emerald-500 mt-0.5">
                    {reconSummary.bankBalance < 0 ? '-' : ''}৳ {formatNumber(Math.abs(reconSummary.bankBalance))}
                  </p>
                </div>
              </div>
            </div>

            {importNotice && (
              <div className="flex-none text-xs font-semibold text-emerald-600 dark:text-emerald-400 px-1">
                {importNotice}
              </div>
            )}

            {/* Bank Recon Table */}
            <div className="flex-1 min-h-0 bg-card border border-border rounded-xl shadow-xs overflow-auto">
              <table className="w-full text-left border-separate border-spacing-0 min-w-[720px]">
                <thead className="sticky top-0 z-20 bg-muted">
                  <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5 border-b border-border align-middle">{t('common.date')}</th>
                    <th className="px-4 py-2.5 border-b border-border align-middle">{t('common.particulars')}</th>
                    <th className="px-4 py-2.5 text-right border-b border-border align-middle">{t('common.amount')}</th>
                    <th className="px-4 py-2.5 text-center border-b border-border align-middle">{t('common.status')}</th>
                    <th className="px-4 py-2.5 text-right border-b border-border align-middle">{t('insights.action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 text-xs">
                  {visibleReconRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground align-middle">
                        {t('common.noData')}
                      </td>
                    </tr>
                  ) : (
                    visibleReconRows.map((row, idx) => {
                      const isStripe = stripeView && idx % 2 !== 0;
                      return (
                        <tr
                          key={row.id}
                          className={cn(
                            'transition-colors',
                            isStripe ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]' : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap align-middle">{row.date}</td>
                          <td className="px-4 py-2.5 font-semibold align-middle">
                            <div className="flex items-center gap-2">
                              <span>{row.particulars}</span>
                              {row.bankName && (
                                <span className="text-[10px] text-muted-foreground font-normal">({row.bankName})</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono align-middle">
                            {row.signedAmount < 0 ? '-' : ''}৳ {formatNumber(row.amount)}
                          </td>
                          <td className="px-4 py-2.5 text-center align-middle">
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase',
                                row.isReconciled
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              )}
                            >
                              {row.isReconciled ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                              <span>{row.isReconciled ? t('insWb.reconciled') : t('insWb.pending')}</span>
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right align-middle">
                            <button
                              type="button"
                              onClick={() => onToggleMatch(row.id, row.isReconciled)}
                              className="text-primary hover:underline font-bold uppercase text-xs cursor-pointer"
                            >
                              {t('insights.match')}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
