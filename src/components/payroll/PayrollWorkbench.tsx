import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Calculator,
  Calendar,
  CalendarCheck,
  Check,
  ChevronDown,
  Coins,
  CreditCard,
  Download,
  FileSpreadsheet,
  Filter,
  Gift,
  HandCoins,
  Layers,
  Mail,
  MessageSquare,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatCurrency } from '../../lib/utils';
import { SkeletonLoader } from '../SkeletonLoader';
import { PayrollUiConfig } from './PayrollConfigModal';

export type PayrollWorkbenchTab =
  | 'analytics'
  | 'processing'
  | 'attendance'
  | 'structures'
  | 'components'
  | 'groups'
  | 'advances'
  | 'bonus'
  | 'service';

interface PayrollWorkbenchProps {
  activeTab: PayrollWorkbenchTab;
  onTabChange: (tab: PayrollWorkbenchTab) => void;
  loading: boolean;
  cleaningDuplicates: boolean;
  baseCurrencySymbol: string;
  selectedMonth: string;
  onSelectedMonthChange: (val: string) => void;
  analyticsMonthsCount: number;
  onAnalyticsMonthsCountChange: (val: number) => void;
  selectedGroupFilter: string;
  onGroupFilterChange: (val: string) => void;
  searchEmployeeQuery: string;
  onSearchEmployeeChange: (val: string) => void;
  statusFilter: 'all' | 'Pending' | 'Paid';
  onStatusFilterChange: (val: 'all' | 'Pending' | 'Paid') => void;
  derivedEmployeeGroups: any[];
  employees: any[];
  employeeGroups: any[];
  filteredSheets: any[];
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  isVoucherPosted: boolean;
  totalMonthDays: number;
  uiConfig: PayrollUiConfig;
  onOpenConfig: () => void;
  onRefresh: () => void;
  onProcessMonthlySalary: () => void;
  onCleanDuplicates: () => void;
  onPostJournalVoucher: () => void;
  onOpenDisbursementModal: () => void;
  onAutoFillAttendance: (days: number) => void;
  onSaveAttendanceMatrix: () => void;
  onOpenNewComponent: () => void;
  onOpenNewGroup: () => void;
  onOpenNewAdvance: () => void;
  onOpenNewLoan: () => void;
  onOpenUserGuide: () => void;
  onViewPayslip: (sheet: any, emp: any) => void;
  onRequestDeleteSalaryRow: (sheet: any) => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onShareWhatsapp: () => void;
  onEmailReport: () => void;
  renderTabContent: () => React.ReactNode;
}

export const PayrollWorkbench: React.FC<PayrollWorkbenchProps> = ({
  activeTab,
  onTabChange,
  loading,
  cleaningDuplicates,
  baseCurrencySymbol,
  selectedMonth,
  onSelectedMonthChange,
  analyticsMonthsCount,
  onAnalyticsMonthsCountChange,
  selectedGroupFilter,
  onGroupFilterChange,
  searchEmployeeQuery,
  onSearchEmployeeChange,
  statusFilter,
  onStatusFilterChange,
  derivedEmployeeGroups,
  employees,
  employeeGroups,
  filteredSheets,
  totalGross,
  totalDeductions,
  totalNet,
  isVoucherPosted,
  totalMonthDays,
  uiConfig,
  onOpenConfig,
  onRefresh,
  onProcessMonthlySalary,
  onCleanDuplicates,
  onPostJournalVoucher,
  onOpenDisbursementModal,
  onAutoFillAttendance,
  onSaveAttendanceMatrix,
  onOpenNewComponent,
  onOpenNewGroup,
  onOpenNewAdvance,
  onOpenNewLoan,
  onOpenUserGuide,
  onViewPayslip,
  onRequestDeleteSalaryRow,
  onPrint,
  onDownloadPDF,
  onDownloadExcel,
  onShareWhatsapp,
  onEmailReport,
  renderTabContent,
}) => {
  const { t } = useLanguage();
  const [openMenu, setOpenMenu] = useState<'export' | 'actions' | null>(null);
  const [scrollbarGutter, setScrollbarGutter] = useState(0);

  const menuContainerRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const footerScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncGutter = () => {
      const el = tableScrollRef.current;
      if (!el) return;
      setScrollbarGutter(Math.max(0, el.offsetWidth - el.clientWidth));
    };
    syncGutter();
    window.addEventListener('resize', syncGutter);
    return () => window.removeEventListener('resize', syncGutter);
  }, [filteredSheets.length, activeTab, loading, uiConfig]);

  useEffect(() => {
    if (!openMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [openMenu]);

  const tabItems: Array<{ id: PayrollWorkbenchTab; label: string; icon: React.ComponentType<{ className?: string }> }> = useMemo(
    () => [
      { id: 'analytics', label: t('payWb.tab.analytics'), icon: BarChart3 },
      { id: 'processing', label: t('payWb.tab.processing'), icon: Calculator },
      { id: 'attendance', label: t('payWb.tab.attendance'), icon: CalendarCheck },
      { id: 'structures', label: t('payWb.tab.structures'), icon: Layers },
      { id: 'components', label: t('payWb.tab.components'), icon: Coins },
      { id: 'groups', label: t('payWb.tab.groups'), icon: Users },
      { id: 'advances', label: t('payWb.tab.advances'), icon: HandCoins },
      { id: 'bonus', label: t('payWb.tab.bonus'), icon: Gift },
      { id: 'service', label: t('payWb.tab.service'), icon: UserCheck },
    ],
    [t]
  );

  const basicTotal = useMemo(
    () => filteredSheets.reduce((sum, s) => sum + (Number(s.basicSalary) || 0), 0),
    [filteredSheets]
  );
  const allowancesTotal = useMemo(
    () => filteredSheets.reduce((sum, s) => sum + (Number(s.allowances) || 0), 0),
    [filteredSheets]
  );
  const statutoryDeductionsTotal = useMemo(
    () => filteredSheets.reduce((sum, s) => sum + (Number(s.deductions) || 0), 0),
    [filteredSheets]
  );
  const advLoanTotal = useMemo(
    () =>
      filteredSheets.reduce(
        (sum, s) => sum + (Number(s.advanceDeduction) || 0) + (Number(s.loanDeduction) || 0),
        0
      ),
    [filteredSheets]
  );

  const colCount =
    8 +
    (uiConfig.showDepartmentCol ? 1 : 0) +
    (uiConfig.showDeductionsCol ? 2 : 0) +
    (uiConfig.showJournalCol ? 1 : 0);

  return (
    <div className="h-[calc(100dvh-3.5rem)] flex flex-col bg-background overflow-hidden">
      {/* Fixed Header & Control Toolbar */}
      <div className="flex-none bg-card/95 backdrop-blur-sm border-b border-border px-3 sm:px-5 py-2.5 shadow-2xs z-30">
        {/* Top Tab Navigation Bar + Primary Controls */}
        <div ref={menuContainerRef} className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-muted/70 rounded-xl border border-border/80 overflow-x-auto no-scrollbar max-w-full flex-1">
            {tabItems.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={cn(
                    'h-7 px-2.5 text-[11px] font-semibold rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0',
                    isActive
                      ? 'bg-primary text-primary-foreground font-bold shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
                  )}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Primary Tab Action */}
            {activeTab === 'processing' && (
              <button
                type="button"
                onClick={onProcessMonthlySalary}
                disabled={loading}
                className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>{t('payWb.autoCalculate')}</span>
              </button>
            )}

            {activeTab === 'attendance' && (
              <button
                type="button"
                onClick={onSaveAttendanceMatrix}
                disabled={loading}
                className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{t('payWb.saveAttendance')}</span>
              </button>
            )}

            {activeTab === 'components' && (
              <button
                type="button"
                onClick={onOpenNewComponent}
                className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('payWb.newComponent')}</span>
              </button>
            )}

            {activeTab === 'groups' && (
              <button
                type="button"
                onClick={onOpenNewGroup}
                className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('payWb.newGroup')}</span>
              </button>
            )}

            {activeTab === 'advances' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenNewAdvance}
                  className="h-8 px-2.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('payWb.newAdvance')}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenNewLoan}
                  className="h-8 px-2.5 rounded-lg bg-secondary hover:bg-secondary/90 text-secondary-foreground text-xs font-semibold inline-flex items-center gap-1 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('payWb.newLoan')}</span>
                </button>
              </div>
            )}

            {/* Configure Button */}
            <button
              type="button"
              onClick={onOpenConfig}
              title={t('payWb.configTitle')}
              className={cn(
                'h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                uiConfig.enableStripeView
                  ? 'bg-highlight hover:bg-highlight/90 text-highlight-foreground border-highlight shadow-xs'
                  : 'border-border bg-background hover:bg-muted text-foreground'
              )}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{t('payWb.configure')}</span>
            </button>

            {/* Export Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'export' ? null : 'export'))}
                className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="hidden sm:inline">{t('payWb.export')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>
              {openMenu === 'export' && (
                <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-border bg-card shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onPrint();
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('payWb.print')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onDownloadPDF();
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-rose-500" />
                    <span>{t('payWb.savePdf')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onDownloadExcel();
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{t('payWb.exportExcel')}</span>
                  </button>
                  <div className="my-1 border-t border-border/60" />
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onShareWhatsapp();
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{t('payWb.shareWhatsapp')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onEmailReport();
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5 text-primary" />
                    <span>{t('payWb.shareEmail')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Secondary Actions Dropdown (Non-3-dot chevron trigger) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'actions' ? null : 'actions'))}
                className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{t('payWb.actions')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>
              {openMenu === 'actions' && (
                <div className="absolute right-0 mt-1.5 w-56 rounded-xl border border-border bg-card shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setOpenMenu(null);
                      onRefresh();
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCw className={cn('w-3.5 h-3.5 text-muted-foreground', loading && 'animate-spin')} />
                    <span>{t('payWb.refreshData')}</span>
                  </button>

                  {activeTab === 'processing' && (
                    <>
                      <button
                        type="button"
                        disabled={loading || cleaningDuplicates}
                        onClick={() => {
                          setOpenMenu(null);
                          onCleanDuplicates();
                        }}
                        className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <Filter className="w-3.5 h-3.5 text-amber-500" />
                        <span>{cleaningDuplicates ? t('payWb.cleaning') : t('payWb.cleanDuplicates')}</span>
                      </button>

                      <button
                        type="button"
                        disabled={loading || filteredSheets.length === 0 || isVoucherPosted}
                        onClick={() => {
                          setOpenMenu(null);
                          onPostJournalVoucher();
                        }}
                        className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-secondary" />
                        <span>{isVoucherPosted ? t('payWb.journalPosted') : t('payWb.postJournal')}</span>
                      </button>

                      <button
                        type="button"
                        disabled={loading || filteredSheets.length === 0}
                        onClick={() => {
                          setOpenMenu(null);
                          onOpenDisbursementModal();
                        }}
                        className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{t('payWb.disbursePayment')}</span>
                      </button>
                    </>
                  )}

                  {activeTab === 'attendance' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onAutoFillAttendance(Math.min(26, totalMonthDays));
                        }}
                        className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
                        <span>{t('payWb.autoFillPrefix')} {Math.min(26, totalMonthDays)} {t('payWb.daysSuffix')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onAutoFillAttendance(totalMonthDays);
                        }}
                        className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
                        <span>{t('payWb.autoFillPrefix')} {totalMonthDays} {t('payWb.daysSuffix')}</span>
                      </button>
                    </>
                  )}

                  <div className="my-1 border-t border-border/60" />
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenUserGuide();
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs hover:bg-muted flex items-center gap-2 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-primary" />
                    <span>{t('payWb.userGuide')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Single-Row Compact Filter Bar */}
        <div className="mt-2 pt-2 border-t border-border/60 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            {activeTab === 'analytics' ? (
              <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-lg border border-border">
                <button
                  type="button"
                  onClick={() => onAnalyticsMonthsCountChange(6)}
                  className={cn(
                    'h-7 px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer',
                    analyticsMonthsCount === 6
                      ? 'bg-card text-foreground shadow-2xs font-bold'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {t('payWb.last6Months')}
                </button>
                <button
                  type="button"
                  onClick={() => onAnalyticsMonthsCountChange(12)}
                  className={cn(
                    'h-7 px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer',
                    analyticsMonthsCount === 12
                      ? 'bg-card text-foreground shadow-2xs font-bold'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {t('payWb.last12Months')}
                </button>
              </div>
            ) : (
              <div className="h-8 flex items-center gap-1.5 bg-background px-2.5 rounded-lg border border-border">
                <Calendar className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="text-[11px] font-medium text-muted-foreground">{t('payWb.month')}:</span>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => onSelectedMonthChange(e.target.value)}
                  className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer tabular-nums"
                />
              </div>
            )}

            {(activeTab === 'processing' || activeTab === 'attendance' || activeTab === 'service') && (
              <select
                value={selectedGroupFilter}
                onChange={(e) => onGroupFilterChange(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs font-medium focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="all">{t('payWb.allGroups')}</option>
                {derivedEmployeeGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            )}

            {activeTab === 'processing' && (
              <select
                value={statusFilter}
                onChange={(e) => onStatusFilterChange(e.target.value as 'all' | 'Pending' | 'Paid')}
                className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs font-medium focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="all">{t('payWb.statusAll')}</option>
                <option value="Pending">{t('payWb.statusPending')}</option>
                <option value="Paid">{t('payWb.statusPaid')}</option>
              </select>
            )}

            {(activeTab === 'processing' || activeTab === 'service') && (
              <div className="relative min-w-[200px] sm:min-w-[240px]">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchEmployeeQuery}
                  onChange={(e) => onSearchEmployeeChange(e.target.value)}
                  placeholder={t('payWb.searchPlaceholder')}
                  className="w-full h-8 pl-8 pr-7 rounded-lg border border-border bg-background text-xs focus:outline-none focus:border-primary"
                />
                {searchEmployeeQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchEmployeeChange('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          {activeTab === 'processing' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onPostJournalVoucher}
                disabled={loading || filteredSheets.length === 0 || isVoucherPosted}
                className={cn(
                  'h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap',
                  isVoucherPosted
                    ? 'bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                    : 'bg-secondary hover:bg-secondary/90 text-secondary-foreground shadow-xs'
                )}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isVoucherPosted ? t('payWb.journalPosted') : t('payWb.postJournal')}</span>
              </button>

              <button
                type="button"
                onClick={onOpenDisbursementModal}
                disabled={loading || filteredSheets.length === 0}
                className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{t('payWb.disbursePayment')}</span>
              </button>
            </div>
          )}
        </div>

        {/* Toggleable Live Summary Strip */}
        {uiConfig.showSummaryStrip && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-2.5 pt-2.5 border-t border-border/60">
            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('payWb.kpi.employeesProcessed')}
                </p>
                <p className="text-xs font-bold text-foreground tabular-nums">
                  {filteredSheets.length} / {employees.length}
                </p>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-muted text-muted-foreground tabular-nums shrink-0">
                {selectedMonth}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('payWb.kpi.grossComp')}
                </p>
                <p className="text-xs font-bold text-primary tabular-nums">
                  {formatCurrency(totalGross, baseCurrencySymbol)}
                </p>
              </div>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('payWb.kpi.totalDeductions')}
                </p>
                <p className="text-xs font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  {formatCurrency(totalDeductions, baseCurrencySymbol)}
                </p>
              </div>
            </div>

            <div className="px-3 py-1.5 rounded-lg bg-background/80 border border-border/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {t('payWb.kpi.netPayable')}
                </p>
                <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatCurrency(totalNet, baseCurrencySymbol)}
                </p>
              </div>
              <span
                className={cn(
                  'text-[10px] font-bold px-2 py-0.5 rounded border shrink-0',
                  isVoucherPosted
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                )}
              >
                {isVoucherPosted ? t('payWb.journalPosted') : t('payWb.unposted')}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      {activeTab === 'processing' ? (
        <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col overflow-hidden">
          {loading ? (
            <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
              <SkeletonLoader type="table" pageKey="payroll" isFullPage={false} />
            </div>
          ) : (
            <div className="flex-1 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden">
              <div
                ref={tableScrollRef}
                onScroll={(e) => {
                  if (footerScrollRef.current) {
                    footerScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
                  }
                }}
                className="flex-1 min-h-0 overflow-auto scroll-smooth"
              >
                <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[960px]">
                  <colgroup>
                    <col className="w-11" />
                    <col className="w-48" />
                    {uiConfig.showDepartmentCol && <col className="w-40" />}
                    <col className="w-28" />
                    <col className="w-28" />
                    <col className="w-28" />
                    {uiConfig.showDeductionsCol && <col className="w-28" />}
                    {uiConfig.showDeductionsCol && <col className="w-28" />}
                    <col className="w-32" />
                    <col className="w-24" />
                    {uiConfig.showJournalCol && <col className="w-28" />}
                    <col className="w-28" />
                  </colgroup>
                  <thead className="sticky top-0 z-20">
                    <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-2.5 text-center bg-muted border-b border-border align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                        {t('payWb.col.staff')}
                      </th>
                      {uiConfig.showDepartmentCol && (
                        <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle">
                          {t('payWb.col.groupRole')}
                        </th>
                      )}
                      <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                        {t('payWb.col.daysWorked')}
                      </th>
                      <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                        {t('payWb.col.basicPay')}
                      </th>
                      <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                        {t('payWb.col.allowancesOt')}
                      </th>
                      {uiConfig.showDeductionsCol && (
                        <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('payWb.col.deductions')}
                        </th>
                      )}
                      {uiConfig.showDeductionsCol && (
                        <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                          {t('payWb.col.advLoan')}
                        </th>
                      )}
                      <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle">
                        {t('payWb.col.netPayable')}
                      </th>
                      <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                        {t('payWb.col.status')}
                      </th>
                      {uiConfig.showJournalCol && (
                        <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                          {t('payWb.col.journalLink')}
                        </th>
                      )}
                      <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle">
                        {t('payWb.col.actions')}
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-border/50 text-xs bg-card">
                    {filteredSheets.length === 0 ? (
                      <tr>
                        <td
                          colSpan={colCount}
                          className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                        >
                          <div className="flex flex-col items-center justify-center gap-1">
                            <span className="font-semibold text-foreground">{t('payWb.noRecords')}</span>
                            <span className="text-[11px] text-muted-foreground">{t('payWb.noSalaryDesc')}</span>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredSheets.map((sheet, idx) => {
                        const emp = employees.find((e) => e.id === sheet.employeeId);
                        const group =
                          employeeGroups.find((g) => g.id === emp?.groupId) ||
                          derivedEmployeeGroups.find(
                            (g) => emp?.department && g.name?.toLowerCase() === emp.department.toLowerCase()
                          );
                        const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;
                        const isBonus = sheet.type === 'Bonus';
                        const advLoanAmt = (Number(sheet.advanceDeduction) || 0) + (Number(sheet.loanDeduction) || 0);

                        return (
                          <tr
                            key={sheet.id || idx}
                            className={cn(
                              'transition-colors group',
                              isStripedOdd
                                ? 'bg-foreground/[0.06] dark:bg-foreground/[0.08] hover:bg-foreground/[0.11]'
                                : 'hover:bg-muted/40'
                            )}
                          >
                            <td className="px-3 py-2 text-center text-muted-foreground tabular-nums align-middle">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2 border-l border-border/20 align-middle">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-semibold text-foreground truncate">{sheet.employeeName}</span>
                                {isBonus && (
                                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                                    {sheet.bonusType || t('payWb.bonusTag')}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-muted-foreground truncate">
                                {emp?.employee_id || emp?.id?.substring(0, 8) || '—'}
                              </div>
                            </td>
                            {uiConfig.showDepartmentCol && (
                              <td className="px-3 py-2 border-l border-border/20 align-middle">
                                <div className="text-foreground truncate">{group?.name || emp?.department || '—'}</div>
                                <div className="text-[10px] text-muted-foreground truncate">
                                  {emp?.designation || '—'}
                                </div>
                              </td>
                            )}
                            <td className="px-3 py-2 text-center border-l border-border/20 align-middle tabular-nums">
                              {isBonus ? (
                                <span className="text-muted-foreground">—</span>
                              ) : (
                                <>
                                  <span className="font-semibold text-foreground">
                                    {sheet.presentDays ?? 0}
                                  </span>
                                  <span className="text-muted-foreground"> / {sheet.totalDays ?? totalMonthDays}</span>
                                  {sheet.overtimeHours > 0 && (
                                    <div className="text-[10px] text-secondary font-medium">
                                      +{sheet.overtimeHours}h OT
                                    </div>
                                  )}
                                </>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums border-l border-border/20 align-middle">
                              {isBonus ? '—' : formatCurrency(sheet.basicSalary, baseCurrencySymbol)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums border-l border-border/20 align-middle">
                              {formatCurrency(sheet.allowances, baseCurrencySymbol)}
                            </td>
                            {uiConfig.showDeductionsCol && (
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-500 border-l border-border/20 align-middle">
                                {sheet.deductions > 0
                                  ? `-${formatCurrency(sheet.deductions, baseCurrencySymbol)}`
                                  : '—'}
                              </td>
                            )}
                            {uiConfig.showDeductionsCol && (
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-500 border-l border-border/20 align-middle">
                                {advLoanAmt > 0 ? `-${formatCurrency(advLoanAmt, baseCurrencySymbol)}` : '—'}
                              </td>
                            )}
                            <td className="px-3 py-2 text-right font-mono font-bold text-foreground tabular-nums border-l border-border/20 align-middle">
                              {formatCurrency(sheet.netSalary, baseCurrencySymbol)}
                            </td>
                            <td className="px-3 py-2 text-center border-l border-border/20 align-middle">
                              <span
                                className={cn(
                                  'inline-flex items-center text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border',
                                  sheet.paymentStatus === 'Paid'
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                )}
                              >
                                {sheet.paymentStatus === 'Paid' ? t('payWb.statusPaid') : t('payWb.statusPending')}
                              </span>
                            </td>
                            {uiConfig.showJournalCol && (
                              <td className="px-3 py-2 text-center border-l border-border/20 align-middle tabular-nums">
                                {sheet.journalVoucherId ? (
                                  <span className="text-[11px] font-mono font-semibold text-primary">
                                    #{sheet.journalVoucherNo || sheet.journalVoucherId.substring(0, 6)}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-muted-foreground">{t('payWb.unposted')}</span>
                                )}
                              </td>
                            )}
                            <td className="px-3 py-2 text-center border-l border-border/20 align-middle">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onViewPayslip(sheet, emp)}
                                  title={t('payWb.viewPayslip')}
                                  className="h-7 px-2 text-[11px] font-semibold rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                                >
                                  <Printer className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRequestDeleteSalaryRow(sheet)}
                                  title={t('payWb.deleteRow')}
                                  className={cn(
                                    'h-7 px-2 text-[11px] font-semibold rounded-md text-white transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs',
                                    sheet.paymentStatus === 'Paid' || sheet.journalVoucherId
                                      ? 'bg-rose-600/45 hover:bg-rose-600/60'
                                      : 'bg-rose-600 hover:bg-rose-700'
                                  )}
                                >
                                  <Trash2 className="w-3 h-3" />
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

              {/* Pinned Bottom Summary Footer synced with table horizontal scroll */}
              <div
                ref={footerScrollRef}
                style={scrollbarGutter ? { paddingRight: scrollbarGutter } : undefined}
                className="flex-none overflow-hidden border-t-2 border-border bg-muted shadow-[0_-2px_6px_rgba(0,0,0,0.06)]"
              >
                <table className="w-full table-fixed text-left border-separate border-spacing-0 min-w-[960px] text-xs">
                  <colgroup>
                    <col className="w-11" />
                    <col className="w-48" />
                    {uiConfig.showDepartmentCol && <col className="w-40" />}
                    <col className="w-28" />
                    <col className="w-28" />
                    <col className="w-28" />
                    {uiConfig.showDeductionsCol && <col className="w-28" />}
                    {uiConfig.showDeductionsCol && <col className="w-28" />}
                    <col className="w-32" />
                    <col className="w-24" />
                    {uiConfig.showJournalCol && <col className="w-28" />}
                    <col className="w-28" />
                  </colgroup>
                  <tbody>
                    <tr className="font-bold text-foreground">
                      <td
                        colSpan={uiConfig.showDepartmentCol ? 4 : 3}
                        className="px-4 py-2.5 uppercase text-[11px] tracking-wider align-middle"
                      >
                        {t('payWb.summaryTotal')}: {filteredSheets.length} {t('payWb.staffSuffix')}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums border-l border-border align-middle whitespace-nowrap">
                        {formatCurrency(basicTotal, baseCurrencySymbol)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums border-l border-border align-middle whitespace-nowrap">
                        {formatCurrency(allowancesTotal, baseCurrencySymbol)}
                      </td>
                      {uiConfig.showDeductionsCol && (
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-500 border-l border-border align-middle whitespace-nowrap">
                          {formatCurrency(statutoryDeductionsTotal, baseCurrencySymbol)}
                        </td>
                      )}
                      {uiConfig.showDeductionsCol && (
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-500 border-l border-border align-middle whitespace-nowrap">
                          {formatCurrency(advLoanTotal, baseCurrencySymbol)}
                        </td>
                      )}
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 border-l border-border align-middle whitespace-nowrap">
                        {formatCurrency(totalNet, baseCurrencySymbol)}
                      </td>
                      <td
                        colSpan={2 + (uiConfig.showJournalCol ? 1 : 0)}
                        className="px-3 py-2.5 text-right border-l border-border align-middle text-[10px] text-muted-foreground tabular-nums"
                      >
                        {t('payWb.kpi.grossComp')}: {formatCurrency(totalGross, baseCurrencySymbol)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 lg:p-5 space-y-5">
          {renderTabContent()}
        </div>
      )}
    </div>
  );
};
