import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Mail,
  Printer,
  RotateCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn } from '../../lib/utils';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

interface PayrollReportsWorkbenchProps {
  reportType: string;
  loading: boolean;
  selectedMonth: string;
  onSelectedMonthChange: (val: string) => void;
  searchTerm: string;
  onSearchTermChange: (val: string) => void;
  employees: any[];
  selectedEmployeeId: string;
  onSelectedEmployeeIdChange: (val: string) => void;
  stripeView: boolean;
  onToggleStripeView: () => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
  children: React.ReactNode;
}

export const PayrollReportsWorkbench: React.FC<PayrollReportsWorkbenchProps> = ({
  reportType,
  loading,
  selectedMonth,
  onSelectedMonthChange,
  searchTerm,
  onSearchTermChange,
  employees,
  selectedEmployeeId,
  onSelectedEmployeeIdChange,
  stripeView,
  onToggleStripeView,
  onRefresh,
  onResetFilters,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onEmailReport,
  children,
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
        if (searchTerm) {
          e.preventDefault();
          onSearchTermChange('');
          searchInputRef.current?.focus();
          return;
        }
        if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.blur();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onSearchTermChange, openMenu, searchTerm]);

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
            {reportType !== 'employee_profile' && reportType !== 'headcount' && (
              <div className="flex items-center gap-1.5 h-8 px-2.5 bg-background border border-border rounded-lg shrink-0">
                <Calendar className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => onSelectedMonthChange(e.target.value)}
                  onKeyDown={handleToolbarEnter}
                  className="bg-transparent border-none text-xs font-semibold text-foreground outline-none cursor-pointer"
                />
              </div>
            )}

            {reportType === 'employee_profile' && (
              <div className="relative w-48 sm:w-56 shrink-0">
                <select
                  value={selectedEmployeeId}
                  onChange={(e) => onSelectedEmployeeIdChange(e.target.value)}
                  onKeyDown={handleToolbarEnter}
                  className="w-full h-8 bg-background border border-border rounded-lg pl-3 pr-7 text-xs font-semibold text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
                >
                  <option value="">{t('payRepWb.selectEmployee')}</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}

            {reportType !== 'employee_profile' && (
              <div className="relative flex-1 min-w-[160px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchTerm}
                  onChange={(e) => onSearchTermChange(e.target.value)}
                  onKeyDown={handleToolbarEnter}
                  placeholder={t('payRepWb.searchPlaceholder')}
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
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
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

      {/* Main Scrollable Content Area */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 overflow-auto">
        {loading ? (
          <div className="bg-card border border-border rounded-xl p-4">
            <SkeletonLoader type="table" pageKey="payroll" isFullPage={false} />
          </div>
        ) : (
          <div id="payroll-report" className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
            {children}
          </div>
        )}
      </div>
    </div>
  );
};
