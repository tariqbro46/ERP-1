import React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  BookOpen, 
  ClipboardList, 
  Scale, 
  TrendingUp, 
  Package, 
  Activity, 
  DollarSign, 
  AlertCircle,
  ChevronRight,
  BarChart3,
  FileText,
  Users,
  User,
  ArrowLeft,
  Sparkles,
  Search,
  LayoutGrid,
  TrendingDown,
  Percent,
  Calculator,
  X,
  SlidersHorizontal,
  CheckCircle,
  Printer,
  Shield
} from 'lucide-react';
import { EditableHeader } from './EditableHeader';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { motion, AnimatePresence } from 'framer-motion';
import { erpService } from '../services/erpService';
import { MenuConfig } from '../types';
import { ReportsWorkbench, ReportsWorkbenchExportEntry } from './reports/ReportsWorkbench';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { EnterpriseModal } from './ui/EnterpriseModal';

const LucideIcons: any = { BookOpen, ClipboardList, Scale, TrendingUp, Package, Activity, DollarSign, AlertCircle, BarChart3, FileText, Users, User, Shield };

const getReportDescription = (id: string, label: string): string => {
  const descMap: Record<string, string> = {
    'rep-trial-balance': 'Consolidated balances checklist of all active billing accounts.',
    'rep-daybook': 'Chronological timeline ledger of standard voucher transactions and bills.',
    'rep-cash-flow': 'Projections of dynamic liquid cash movements across operating heads.',
    'rep-funds-flow': 'Examines net working capital allocation cycles between fiscal quarters.',
    'rep-group-summary': 'Consolidated accounting status grouped under primary classification heads.',
    'rep-group-voucher': 'Voucher transactions index belonging to specific ledger categories.',
    'rep-ledger-statement': 'Detailed historical ledger statements of selected active accounts.',
    'rep-sales-register': 'Chronological records of commercial trade and customer billing invoices.',
    'rep-purchase-register': 'Procurement logs compiling vendor credit bills and supply receipts.',
    'rep-cash-bank': 'Sub-ledger listing everyday receipts and liquid asset banking payments.',
    'rep-pay-slip': 'Configured salary and allowance allocation sheets for active employees.',
    'rep-pay-sheet': 'Comprehensive payroll ledger summarizing corporate employee salaries.',
    'rep-attendance-sheet': 'Consolidated report tracking employee working days, leaves, and overtimes.',
    'rep-payment-advice': 'Official bank transfer instructions for payroll settlement operations.',
    'rep-payroll-statement': 'Complete accounting statement logs tracking payroll expenses.',
    'rep-payroll-register': 'Chronological register compiles internal employee salary vouchers.',
    'rep-attendance-register': 'Comprehensive logs tracking daily clock-in records and audit metrics.',
    'rep-employee-profile': 'Detailed masters profiling active personnel, contracts, and grades.',
    'rep-headcount': 'Corporate organizational statistics tracking personnel allocations.',
    'rep-inventory-books': 'Inventory audit books detailing items, godowns, and registers.',
    'rep-stock-query': 'Deep analytical view of pricing, batches, and location balances for a stock item.',
    'rep-movement': 'In-depth movement patterns analyzing stock item sales and purchases.',
    'rep-ageing-analysis': 'Aged inventory balance analysis tracking holding periods and speed.',
    'rep-negative-stock': 'Risk alert registry tracking items with negative balance audit warnings.',
    'rep-negative-ledger': 'Overdraft analysis highlighting credit ledgers with negative cash balances.',
    'rep-due-payments': 'Track overdue receivables and dispatch customer payment reminders via WhatsApp, SMS, and Email.',
    'rep-audit-trail': 'Immutable chronological activity tracking, voucher alterations, deletion records, and compliance oversight.',
    'rep-statement-of-account': 'Ledger account statements index and sub-group statement reports.',
    'rep-stock-summary': 'Corporate physical stock summary detailing quantities, rates, and values.',
    'rep-account-books': 'Statements of account, ledger books, and registers list index.'
  };

  if (descMap[id]) return descMap[id];
  
  const labelClean = label.toLowerCase();
  if (labelClean.includes('trial')) return 'Consolidated trial balance ledger tracking credits and debits.';
  if (labelClean.includes('daybook')) return 'Daily transaction logs compiled from active accounting journals.';
  if (labelClean.includes('cash flow')) return 'Flow statement charting liquid fund changes across operational periods.';
  if (labelClean.includes('funds flow')) return 'Compares resources inflows and outflows across working capital lines.';
  if (labelClean.includes('group summary')) return 'Child ledger balances summary categorized under major parent groups.';
  if (labelClean.includes('ledger')) return 'Browse and extract transaction lists for any selected active ledger.';
  if (labelClean.includes('sales')) return 'Chronological overview of corporate sales vouchers and bills.';
  if (labelClean.includes('purchase')) return 'Procurement database tracking supply bills and trade vouchers.';
  if (labelClean.includes('payroll') || labelClean.includes('pay-')) return 'Corporate payroll statements and employee compensation registers.';
  if (labelClean.includes('stock')) return 'Inventory tracking statement detailing physical quantities and values.';
  if (labelClean.includes('statistics')) return 'Exposes core transaction statistics, ledger indices, and activity counts.';

  return `Analytical interactive statements profiling ${label.toLowerCase()} entries.`;
};

export const ReportsMenu: React.FC = () => {
  const { t } = useLanguage();
  const { isSuperAdmin, company } = useAuth();
  const settings = useSettings();
  const { 
    reportsPageUiStyle, 
    reportsColumnsPerRow = 4, 
    enableUserSortViewPref = false, 
    userSettings = {}, 
    updateUserSettings 
  } = settings;
  const navigate = useNavigate();
  const [menuConfig, setMenuConfig] = React.useState<MenuConfig | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [showStatusModal, setShowStatusModal] = React.useState(false);
  const [activeCategoryTab, setActiveCategoryTab] = React.useState<'all' | 'accounting' | 'inventory' | 'payroll' | 'exception'>('all');
  const [selectedCategory, setSelectedCategory] = React.useState<any | null>(null);

  const customizedReportIds = React.useMemo(
    () =>
      new Set([
        'rep-balance-sheet',
        'rep-pl',
        'rep-trial-balance',
        'rep-ratios',
        'rep-financial-insights',
        'rep-statistics',
        'rep-daybook',
        'rep-cash-flow',
        'rep-funds-flow',
        'rep-due-payments',
        'rep-group-summary',
        'rep-group-voucher',
        'rep-ledger-statement',
        'rep-sales-register',
        'rep-purchase-register',
        'rep-cash-bank',
        'rep-inventory-books',
        'rep-stock-summary',
        'rep-stock-query',
        'rep-movement',
        'rep-ageing-analysis',
        'rep-negative-stock',
        'rep-negative-ledger',
        'rep-audit-trail',
        'rep-account-books',
        'rep-statement-of-account',
      ]),
    []
  );

  const defaultItems = React.useMemo(() => [
    { id: 'rep-balance-sheet', label: 'Balance Sheet', labelKey: 'nav.balanceSheet', to: '/reports/balance-sheet', icon: 'Scale' },
    { id: 'rep-pl', label: 'Profit & Loss', labelKey: 'nav.profitAndLoss', to: '/reports/pl', icon: 'TrendingUp' },
    { id: 'rep-trial-balance', label: 'Trial Balance', labelKey: 'nav.trialBalance', to: '/reports/trial-balance', icon: 'Scale' },
    { id: 'rep-ratios', label: 'Ratio Analysis', labelKey: 'nav.ratioAnalysis', to: '/reports/ratios', icon: 'Activity' },
    { id: 'rep-financial-insights', label: 'Financial Insights', labelKey: 'nav.financialInsights', to: '/reports/financial-insights', icon: 'TrendingUp' },
    { id: 'rep-statistics', label: 'Statistics', labelKey: 'nav.statistics', to: '/reports/statistics', icon: 'BarChart3' },
    { id: 'rep-daybook', label: 'Daybook', labelKey: 'nav.daybook', to: '/reports/daybook', icon: 'ClipboardList' },
    { id: 'rep-cash-flow', label: 'Cash Flow', labelKey: 'nav.cashFlow', to: '/reports/cash-flow', icon: 'DollarSign' },
    { id: 'rep-funds-flow', label: 'Funds Flow', labelKey: 'nav.fundsFlow', to: '/reports/funds-flow', icon: 'Activity' },
    { id: 'rep-due-payments', label: 'Due Payment Alerts', labelKey: 'nav.duePaymentAlerts', to: '/reports/due-payments', icon: 'AlertCircle' },
    { id: 'rep-group-summary', label: 'Group Summary', labelKey: 'nav.groupSummary', to: '/reports/group-summary', icon: 'ClipboardList' },
    { id: 'rep-group-voucher', label: 'Group Vouchers', labelKey: 'nav.groupVoucher', to: '/reports/group-voucher', icon: 'BookOpen' },
    { id: 'rep-ledger-statement', label: 'Ledger Statement', labelKey: 'nav.ledgerStatement', to: '/reports/ledger', icon: 'FileText' },
    { id: 'rep-sales-register', label: 'Sales Register', labelKey: 'nav.salesRegister', to: '/reports/sales-register', icon: 'FileText' },
    { id: 'rep-purchase-register', label: 'Purchase Register', labelKey: 'nav.purchaseRegister', to: '/reports/purchase-register', icon: 'FileText' },
    { id: 'rep-cash-bank', label: 'Cash/Bank Books', labelKey: 'nav.cashBankBooks', to: '/reports/cash-bank', icon: 'BookOpen', hidden: false },
    { id: 'rep-pay-slip', label: 'Pay Slip', labelKey: 'nav.paySlip', to: '/reports/pay-slip', icon: 'FileText' },
    { id: 'rep-pay-sheet', label: 'Pay Sheet', labelKey: 'nav.paySheet', to: '/reports/pay-sheet', icon: 'FileText' },
    { id: 'rep-attendance-sheet', label: 'Attendance Sheet', labelKey: 'nav.attendanceSheet', to: '/reports/attendance-sheet', icon: 'FileText' },
    { id: 'rep-payment-advice', label: 'Payment Advice', labelKey: 'nav.paymentAdvice', to: '/reports/payment-advice', icon: 'FileText' },
    { id: 'rep-payroll-statement', label: 'Payroll Statement', labelKey: 'nav.payrollStatement', to: '/reports/payroll-statement', icon: 'FileText' },
    { id: 'rep-payroll-register', label: 'Payroll Register', labelKey: 'nav.payrollRegister', to: '/reports/payroll-register', icon: 'FileText' },
    { id: 'rep-attendance-register', label: 'Attendance Register', labelKey: 'nav.attendanceRegister', to: '/reports/attendance-register', icon: 'FileText' },
    { id: 'rep-employee-profile', label: 'Employee Profile', labelKey: 'nav.employeeProfile', to: '/reports/employee-profile', icon: 'User' },
    { id: 'rep-headcount', label: 'Employee Head Count', labelKey: 'nav.employeeHeadCount', to: '/reports/employee-head-count', icon: 'Users' },
    { id: 'rep-sales-performance', label: 'Sales Performance', labelKey: 'nav.salesPerformance', to: '/reports/sales-performance', icon: 'User' },
    { id: 'rep-inventory-books', label: 'Inventory Books', labelKey: 'nav.inventoryBooks', to: '/reports/inventory-books', icon: 'BookOpen' },
    { id: 'rep-stock-query', label: 'Stock Query', labelKey: 'nav.stockQuery', to: '/reports/stock-query', icon: 'Package' },
    { id: 'rep-movement', label: 'Movement Analysis', labelKey: 'nav.movementAnalysis', to: '/reports/movement', icon: 'Activity' },
    { id: 'rep-ageing-analysis', label: 'Ageing Analysis', labelKey: 'nav.ageingAnalysis', to: '/reports/ageing-analysis', icon: 'Activity' },
    { id: 'rep-negative-stock', label: 'Negative Stock', labelKey: 'nav.negativeStock', to: '/reports/negative-stock', icon: 'AlertCircle' },
    { id: 'rep-negative-ledger', label: 'Negative Ledger', labelKey: 'nav.negativeLedger', to: '/reports/negative-ledger', icon: 'AlertCircle' },
    { id: 'rep-audit-trail', label: 'Audit Trail & Activity Logs', labelKey: 'nav.auditTrail', to: '/reports/audit-trail', icon: 'Shield' },
    { id: 'rep-statement-of-account', label: 'Statement of Account', labelKey: 'nav.statementOfAccount', to: '/reports/account-books', icon: 'BookOpen' },
    { id: 'rep-stock-summary', label: 'Stock Summary', labelKey: 'nav.stockSummary', to: '/reports/stock', icon: 'Package' },
    { id: 'rep-account-books', label: 'Account Books', labelKey: 'nav.accountBooks', to: '/reports/account-books', icon: 'BookOpen' }
  ], []);

  const reportsGroup = menuConfig?.groups.find(g => g.id === 'group-reports' || g.group.toLowerCase() === 'reports');

  // Merge default items with potentially missing remote items and normalize translation keys
  const itemsToUse = React.useMemo(() => {
    const defaultById = new Map(defaultItems.map(i => [i.id, i]));
    if (!reportsGroup?.items) return defaultItems;
    const normalizedRemote = reportsGroup.items.map(item => {
      const def = defaultById.get(item.id);
      if (!def) return item;
      return {
        ...def,
        ...item,
        labelKey: def.labelKey || item.labelKey,
        icon: item.icon || def.icon,
      };
    });
    const remoteIds = new Set(normalizedRemote.map(i => i.id));
    const missingDefaults = defaultItems.filter(i => !remoteIds.has(i.id));
    return [...normalizedRemote, ...missingDefaults];
  }, [reportsGroup, defaultItems]);

  React.useEffect(() => {
    let active = true;
    let cached: MenuConfig | null = erpService._menuConfigCache || null;
    if (!cached) {
      try {
        const persisted = localStorage.getItem('swr_system_menu');
        if (persisted) {
          cached = JSON.parse(persisted) as MenuConfig;
        }
      } catch (e) {}
    }

    if (cached) {
      setMenuConfig(cached);
      setLoading(false);
      return () => {
        active = false;
      };
    }

    erpService.getMenuConfig(false).then((config) => {
      if (active) {
        setMenuConfig(config);
        setLoading(false);
      }
    }).catch(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  // Categorize items definitions
  const categories = React.useMemo(() => [
    {
      id: 'accounting',
      titleKey: 'nav.accounting',
      descKey: 'reportsWb.catDesc.accounting',
      icon: Scale,
      color: 'blue',
      gradient: 'from-blue-500 to-indigo-500',
      itemIds: [
        'rep-balance-sheet',
        'rep-pl',
        'rep-trial-balance',
        'rep-ratios',
        'rep-financial-insights',
        'rep-statistics',
        'rep-daybook',
        'rep-cash-flow',
        'rep-funds-flow',
        'rep-group-summary',
        'rep-group-voucher',
        'rep-due-payments',
        'rep-ledger-statement',
        'rep-cash-bank',
        'rep-sales-register',
        'rep-purchase-register',
        'rep-account-books',
        'rep-statement-of-account'
      ]
    },
    {
      id: 'inventory',
      titleKey: 'nav.inventory',
      descKey: 'reportsWb.catDesc.inventory',
      icon: Package,
      color: 'emerald',
      gradient: 'from-emerald-500 to-teal-500',
      itemIds: [
        'rep-inventory-books',
        'rep-stock-summary',
        'rep-stock-query',
        'rep-movement',
        'rep-ageing-analysis'
      ]
    },
    {
      id: 'payroll',
      titleKey: 'nav.payroll',
      descKey: 'reportsWb.catDesc.payroll',
      icon: Users,
      color: 'violet',
      gradient: 'from-violet-500 to-fuchsia-500',
      itemIds: [
        'rep-pay-slip',
        'rep-pay-sheet',
        'rep-attendance-sheet',
        'rep-payment-advice',
        'rep-payroll-statement',
        'rep-payroll-register',
        'rep-attendance-register',
        'rep-employee-profile',
        'rep-headcount',
        'rep-sales-performance'
      ]
    },
    {
      id: 'exception',
      titleKey: 'nav.exceptionReports',
      descKey: 'reportsWb.catDesc.exception',
      icon: AlertCircle,
      color: 'amber',
      gradient: 'from-amber-500 to-orange-500',
      itemIds: [
        'rep-negative-stock',
        'rep-negative-ledger',
        'rep-audit-trail'
      ]
    }
  ], []);

  const groupedReports = React.useMemo(() => {
    const rawGrouped = categories.reduce((acc, cat) => {
      acc[cat.id] = cat.itemIds
        .map(id => itemsToUse.find(item => item.id === id))
        .filter((item): item is typeof itemsToUse[number] => !!item);
      return acc;
    }, {} as Record<string, typeof itemsToUse>);

    if (!enableUserSortViewPref) return rawGrouped;

    const reportsSortBy = userSettings.reportsSortBy || 'default';
    if (reportsSortBy === 'default') return rawGrouped;

    const sorted = { ...rawGrouped };
    Object.keys(sorted).forEach((catId) => {
      sorted[catId] = [...sorted[catId]].sort((a, b) => {
        if (reportsSortBy === 'az') {
          const la = (a.labelKey && t(a.labelKey) !== a.labelKey ? t(a.labelKey) : a.label || '').toLowerCase();
          const lb = (b.labelKey && t(b.labelKey) !== b.labelKey ? t(b.labelKey) : b.label || '').toLowerCase();
          return la.localeCompare(lb);
        }
        if (reportsSortBy === 'za') {
          const la = (a.labelKey && t(a.labelKey) !== a.labelKey ? t(a.labelKey) : a.label || '').toLowerCase();
          const lb = (b.labelKey && t(b.labelKey) !== b.labelKey ? t(b.labelKey) : b.label || '').toLowerCase();
          return lb.localeCompare(la);
        }
        if (reportsSortBy === 'code_az') {
          const codeA = a.id.replace('rep-', '').toLowerCase();
          const codeB = b.id.replace('rep-', '').toLowerCase();
          return codeA.localeCompare(codeB);
        }
        return 0;
      });
    });

    return sorted;
  }, [categories, itemsToUse, enableUserSortViewPref, userSettings.reportsSortBy, t]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  // Render original classic configuration
  const renderClassic = () => (
    <div className="flex flex-col min-h-full bg-background transition-colors">
      <div className="sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-border shadow-sm px-4 lg:px-6 py-4">
        <div className="flex items-center justify-between">
          <EditableHeader 
            pageId="reports_menu"
            defaultTitle={t('nav.reports')}
            defaultSubtitle={t('reportsWb.classicSubtitle')}
          />
        </div>
      </div>

      <div className="flex-1 p-4 lg:p-6 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {categories.map((cat, idx) => {
            const items = groupedReports[cat.id] || [];
            if (items.length === 0) return null;

            return (
              <motion.div
                key={cat.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.1 }}
                className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden flex flex-col self-start"
              >
                <div className="p-4 bg-foreground/5 border-b border-border flex items-center gap-3">
                  <div className="p-2 bg-background rounded-lg shadow-sm">
                    <cat.icon className="w-5 h-5 text-foreground/70" />
                  </div>
                  <h2 className="font-bold text-foreground uppercase tracking-wider text-sm">
                    {t(cat.titleKey)}
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 divide-x divide-y divide-border/30">
                  {items.map((item) => {
                    const Icon = (LucideIcons as any)[item.icon] || FileText;
                    return (
                      <button
                        key={item.id}
                        onClick={() => navigate(item.to)}
                        className="flex items-center gap-4 p-5 hover:bg-foreground/5 transition-all text-left group min-h-[72px]"
                      >
                        <div className="flex-shrink-0 w-12 h-12 p-3 rounded-xl bg-background border border-border/50 shadow-sm group-hover:scale-110 group-hover:border-primary/30 transition-all text-primary flex items-center justify-center">
                          <Icon className="w-6 h-6" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-foreground group-hover:text-primary transition-colors text-sm sm:text-base line-clamp-2">
                            {item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label}
                          </h3>
                          {item.hidden && isSuperAdmin && (
                            <span className="text-[8px] uppercase font-bold text-muted-foreground tracking-widest block mt-1">{t('reportsWb.hiddenFromSidebar')}</span>
                          )}
                        </div>
                        <ChevronRight className="flex-shrink-0 w-5 h-5 text-muted-foreground/60 group-hover:text-primary transition-all group-hover:translate-x-1" />
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );

  // Render upgraded premium modern layout with category drill-down
  const renderModern = () => {
    // Determine the list of filtered report items inside the selected category (drill-down mode)
    const activeCategoryItems = selectedCategory ? (groupedReports[selectedCategory.id] || []) : [];
    
    // Filter report items if we are in drill-down mode
    const filteredReports = activeCategoryItems.filter(item => {
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      const label = item.label.toLowerCase();
      const localizedLabel = item.labelKey ? t(item.labelKey).toLowerCase() : '';
      const idStr = item.id.replace('rep-', '').toLowerCase();
      return label.includes(q) || localizedLabel.includes(q) || idStr.includes(q);
    });

    // Check if any report matches worldwide search if we search from categories view
    const filteredCategories = categories.filter(cat => {
      const matchesTab = activeCategoryTab === 'all' || activeCategoryTab === cat.id;
      if (!matchesTab) return false;

      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      const titleLower = t(cat.titleKey).toLowerCase();
      const descLower = t(cat.descKey).toLowerCase();
      
      if (titleLower.includes(q) || descLower.includes(q)) return true;

      const items = groupedReports[cat.id] || [];
      return items.some(item => {
        const label = item.label.toLowerCase();
        const localizedLabel = item.labelKey ? t(item.labelKey).toLowerCase() : '';
        return label.includes(q) || localizedLabel.includes(q);
      });
    });

    return (
      <div className="flex flex-col min-h-full bg-background text-foreground transition-colors">
        {/* Dynamic Sticky Header & Filter Area */}
        <div className="sticky top-0 z-30 bg-card/95 backdrop-blur-md border-b border-border shadow-sm px-5 lg:px-6 py-4.5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {selectedCategory && (
                <motion.button 
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    setSelectedCategory(null);
                    setSearchQuery('');
                  }}
                  id="modern-back-btn"
                  className="p-2.5 bg-muted/50 border border-border hover:bg-muted rounded-xl transition-colors text-foreground shadow-sm cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </motion.button>
              )}
              
              <div>
                {selectedCategory ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-[10px] font-bold text-primary uppercase tracking-widest">
                      <span>{t('nav.reports')}</span>
                      <span>/</span>
                      <span className="text-muted-foreground capitalize">{t(selectedCategory.titleKey)}</span>
                    </div>
                    <h1 className="text-xl font-bold text-foreground">
                      {t(selectedCategory.titleKey)}
                    </h1>
                  </div>
                ) : (
                  <EditableHeader 
                    pageId="reports_menu_modern"
                    defaultTitle={t('nav.reports')}
                    defaultSubtitle={t('reportsWb.modernSubtitle')}
                  />
                )}
              </div>
            </div>

            {/* Metrics Quick Indicator */}
            <div className="flex items-center gap-3 self-start sm:self-auto">
              <div className="bg-muted/50 rounded-xl px-4 py-2 border border-border hidden md:flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                <span className="text-[10px] font-bold text-muted-foreground tracking-wide uppercase">{t('reportsWb.allEnginesActive')}</span>
              </div>
              
              <div className="bg-primary/10 text-primary rounded-xl px-4 py-2 border border-primary/20 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide">
                <Calculator className="w-3.5 h-3.5" />
                <span>
                  {t('reportsWb.count', { count: selectedCategory ? filteredReports.length : itemsToUse.length })}
                </span>
              </div>
            </div>
          </div>

          {/* Filters/Tabs and Global/Local Reports Search */}
          <div className="flex flex-col xl:flex-row gap-3.5 items-stretch xl:items-center pt-1 animate-in fade-in duration-200">
            {!selectedCategory ? (
              <div className="flex items-center bg-muted/60 border border-border/60 p-1 rounded-xl overflow-x-auto self-start xl:self-auto max-w-full">
                {(['all', 'accounting', 'inventory', 'payroll', 'exception'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveCategoryTab(tab)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
                      activeCategoryTab === tab
                        ? 'bg-card text-primary shadow-sm font-extrabold border border-border/60'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tab === 'all' ? t('reportsWb.allAreas') : tab === 'exception' ? t('nav.exceptionReports') : t(`nav.${tab}`)}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder={
                  selectedCategory 
                    ? t('reportsWb.searchCategoryPlaceholder', { category: t(selectedCategory.titleKey) })
                    : t('reportsWb.searchModernPlaceholder')
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-11 pr-5 py-2.5 bg-muted/40 hover:bg-muted/60 focus:bg-background border border-border focus:border-primary rounded-xl outline-none focus:ring-4 focus:ring-primary/10 transition-all text-xs text-foreground placeholder:text-muted-foreground font-medium"
              />
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              onClick={() => setShowStatusModal(true)}
              className="flex items-center gap-2 px-3.5 py-2.5 bg-foreground hover:bg-foreground/90 text-background rounded-xl text-xs font-bold shadow-sm hover:shadow transition-all whitespace-nowrap cursor-pointer"
              title={t('reportsWb.layoutModalSubtitle')}
            >
              <Printer className="w-3.5 h-3.5 text-emerald-500" />
              <span>{t('reportsWb.layoutStatusBtn')}</span>
              <span className="bg-emerald-500/20 text-emerald-500 border border-emerald-500/30 px-2 py-0.5 rounded-full text-[10px] font-mono">{t('reportsWb.layoutReadyCount', { count: 2 })}</span>
            </button>
          </div>

          {enableUserSortViewPref && (
            <div className="flex flex-wrap items-center gap-4 bg-muted/40 border border-border p-2 px-3 rounded-xl shadow-xs" id="reports-user-preferences-modern">
              <div className="flex items-center gap-1.5 text-muted-foreground font-sans">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="text-[10px] uppercase font-extrabold tracking-wider text-muted-foreground">{t('reportsWb.preferences')}</span>
              </div>
              
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-muted-foreground">{t('reportsWb.sortBy')}</span>
                <select
                  value={userSettings.reportsSortBy || 'default'}
                  onChange={(e) => updateUserSettings({ reportsSortBy: e.target.value })}
                  className="bg-card border border-border hover:border-foreground/30 text-foreground text-[11px] font-bold rounded-lg px-2.5 py-1 outline-none cursor-pointer focus:ring-2 focus:ring-primary/15 transition-all"
                >
                  <option value="default">{t('reportsWb.sortDefault')}</option>
                  <option value="az">{t('reportsWb.sortAZ')}</option>
                  <option value="za">{t('reportsWb.sortZA')}</option>
                  <option value="code_az">{t('reportsWb.sortCodeAZ')}</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-muted-foreground">{t('reportsWb.viewGridColumns')}</span>
                <select
                  value={userSettings.reportsColumns || 4}
                  onChange={(e) => updateUserSettings({ reportsColumns: Number(e.target.value) })}
                  className="bg-card border border-border hover:border-foreground/30 text-foreground text-[11px] font-bold rounded-lg px-2.5 py-1 outline-none cursor-pointer focus:ring-2 focus:ring-primary/15 transition-all"
                >
                  <option value={1}>{t('reportsWb.colOption1')}</option>
                  <option value={2}>{t('reportsWb.colOption2')}</option>
                  <option value={3}>{t('reportsWb.colOption3')}</option>
                  <option value={4}>{t('reportsWb.colOption4')}</option>
                  <option value={5}>{t('reportsWb.colOption5')}</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Main Section */}
        <div className="flex-1 p-5 lg:p-6 pb-28">
          <AnimatePresence mode="wait">
            {!selectedCategory ? (
              /* Drill-down Home: Category Cards Grid */
              <motion.div
                key="modern-categories"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-2 gap-7"
              >
                {filteredCategories.map((cat, idx) => {
                  const groupConfig = {
                    accounting: { bg: 'bg-blue-500/10', text: 'text-blue-600 dark:text-blue-400', border: 'hover:border-blue-500/50', iconBg: 'bg-gradient-to-tr from-blue-500 to-indigo-500' },
                    inventory: { bg: 'bg-emerald-500/10', text: 'text-emerald-600 dark:text-emerald-400', border: 'hover:border-emerald-500/50', iconBg: 'bg-gradient-to-tr from-emerald-500 to-teal-500' },
                    payroll: { bg: 'bg-violet-500/10', text: 'text-violet-600 dark:text-violet-400', border: 'hover:border-violet-500/50', iconBg: 'bg-gradient-to-tr from-violet-500 to-fuchsia-500' },
                    exception: { bg: 'bg-amber-500/10', text: 'text-amber-600 dark:text-amber-400', border: 'hover:border-amber-500/50', iconBg: 'bg-gradient-to-tr from-amber-500 to-orange-500' }
                  }[cat.id] || { bg: 'bg-muted', text: 'text-muted-foreground', border: 'hover:border-foreground/30', iconBg: 'bg-gradient-to-tr from-slate-500 to-slate-600' };

                  return (
                    <motion.button
                      key={cat.id}
                      id={`modern-cat-${cat.id}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.05 }}
                      onClick={() => {
                        setSelectedCategory(cat);
                        setSearchQuery('');
                      }}
                      className={`flex flex-col p-5 bg-card rounded-2xl border border-border hover:shadow-xl hover:shadow-black/5 transition-all text-left group relative overflow-hidden cursor-pointer ${groupConfig.border}`}
                    >
                      {/* Glowing highlight in background */}
                      <div className="absolute -right-8 -top-8 w-24 h-24 bg-muted rounded-full group-hover:scale-150 transition-all duration-500 -z-0 opacity-20" />

                      {/* Top Row: Icon and Title on its right side */}
                      <div className="flex items-center gap-3 w-full mb-3 z-10">
                        {/* Icon Container */}
                        <div className={`p-3 rounded-xl text-white ${groupConfig.iconBg} shadow-sm group-hover:scale-110 transition-transform flex-shrink-0`}>
                          <cat.icon className="w-5 h-5 paint-icon" />
                        </div>
                        
                        {/* Title & Badge */}
                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-foreground text-sm sm:text-base md:text-lg group-hover:text-primary transition-colors tracking-tight leading-snug">
                            {t(cat.titleKey)}
                          </h3>
                        </div>
                      </div>

                      {/* Bottom container: Paragraph starts directly underneath the icon container, left-aligned */}
                      <div className="w-full z-10">
                        <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                          {t(cat.descKey)}
                        </p>
                      </div>

                      {/* Dynamic corner pointer arrow */}
                      <div className="absolute right-4 bottom-4 text-primary opacity-0 group-hover:opacity-100 transition-all transform translate-x-2 group-hover:translate-x-0 z-10">
                        <ChevronRight className="w-4 h-4" />
                      </div>
                    </motion.button>
                  );
                })}
              </motion.div>
            ) : (
              /* Category Explorer: Sub-report Items List (Identical to Alter list style) */
              <motion.div
                key="modern-reports-list"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden"
              >
                <div className="px-5.5 py-4.5 bg-muted/40 border-b border-border flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-muted-foreground tracking-wider">
                    {t('reportsWb.listIndex')}
                  </span>
                  <span className="text-[10px] font-black bg-primary/10 text-primary border border-primary/20 px-3 py-1 rounded-full uppercase tracking-wider">
                    {t('reportsWb.count', { count: filteredReports.length })}
                  </span>
                </div>
                
                {filteredReports.length > 0 ? (
                  <div className="divide-y divide-border/60">
                    {filteredReports.map((item, idx) => {
                      return (
                        <motion.button
                          key={item.id}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: Math.min(idx * 0.025, 0.45) }}
                          onClick={() => navigate(item.to)}
                          className="w-full flex items-center justify-between p-5 hover:bg-muted/50 transition-all text-left group cursor-pointer"
                        >
                          <div className="flex items-center gap-4.5">
                            <div className="w-9 h-9 rounded-xl bg-muted/60 border border-border group-hover:bg-primary group-hover:border-primary group-hover:text-primary-foreground transition-all text-muted-foreground flex items-center justify-center font-mono text-[11px] font-bold shadow-sm">
                              {idx + 1}
                            </div>
                            <div>
                              <div className="font-bold text-foreground group-hover:text-primary transition-colors text-xs sm:text-sm">
                                {item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label}
                              </div>
                              <div className="text-[10px] text-muted-foreground font-mono tracking-wider mt-0.5 uppercase flex items-center gap-1">
                                <span>{t('reportsWb.reportCode')}</span>
                                <span className="font-bold text-foreground/80 bg-muted py-0.5 px-1.5 rounded text-[9px]">{item.id.replace('rep-', '')}</span>
                              </div>
                            </div>
                          </div>
                          
                          <div className="flex items-center gap-2">
                            {customizedReportIds.has(item.id) && (
                              <span className="text-[9px] font-extrabold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                                <CheckCircle className="w-3 h-3 text-emerald-500" /> {t('reportsWb.printPdfReady')}
                              </span>
                            )}
                            {item.hidden && isSuperAdmin && (
                              <span className="text-[8px] uppercase font-bold text-muted-foreground tracking-widest bg-muted py-0.5 px-2 rounded">{t('reportsWb.hidden')}</span>
                            )}
                            <ChevronRight className="w-5 h-5 text-muted-foreground/60 group-hover:text-primary transition-all group-hover:translate-x-1" />
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-20 p-6 text-center text-muted-foreground flex flex-col items-center justify-center">
                    <FileText className="w-12 h-12 text-muted-foreground/40 mb-4" />
                    <p className="font-bold text-foreground">{t('reportsWb.noMatchTitle')}</p>
                    <p className="text-xs text-muted-foreground max-w-sm mt-1.5">{t('reportsWb.noMatchCatHint', { query: searchQuery, category: t(selectedCategory.titleKey) })}</p>
                    <button 
                      onClick={() => setSearchQuery('')}
                      className="mt-5 px-4.5 py-2 bg-muted hover:bg-muted/80 text-foreground text-[10px] font-bold uppercase tracking-wider rounded-xl transition-all border border-border cursor-pointer"
                    >
                      {t('reportsWb.clearSearch')}
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    );
  };

  // Render upgraded premium modern layout with dynamic grid column configuration
  const renderGrid = () => {
    // Sequence order: Accounting, Exception, Inventory, Payroll
    const orderedCategoryIds: ('accounting' | 'exception' | 'inventory' | 'payroll')[] = [
      'accounting',
      'exception',
      'inventory',
      'payroll'
    ];

    // Filter items based on searchQuery
    const filterItem = (item: any) => {
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      const label = item.label.toLowerCase();
      const localizedLabel = item.labelKey ? t(item.labelKey).toLowerCase() : '';
      const idStr = item.id.replace('rep-', '').toLowerCase();
      return label.includes(q) || localizedLabel.includes(q) || idStr.includes(q);
    };

    // Columns CSS class generator (1 to 5)
    const getGridColsClass = (cols: number) => {
      switch (cols) {
        case 1: return 'grid-cols-1';
        case 2: return 'grid-cols-1 md:grid-cols-2';
        case 3: return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
        case 4: return 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4';
        case 5: return 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';
        default:
          return 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4';
      }
    };

    const activeReportsColumns = enableUserSortViewPref && userSettings.reportsColumns 
      ? Number(userSettings.reportsColumns) 
      : Number(reportsColumnsPerRow);

    const gridColsClass = getGridColsClass(activeReportsColumns);

    // Filtered categories and their items
    const categoryFilterList = activeCategoryTab === 'all' 
      ? orderedCategoryIds 
      : orderedCategoryIds.filter(id => id === activeCategoryTab);

    const renderedSections = categoryFilterList.map((catId) => {
      const cat = categories.find(c => c.id === catId);
      if (!cat) return null;

      const rawItems = groupedReports[catId] || [];
      const matchedItems = rawItems.filter(filterItem);
      
      if (matchedItems.length === 0) return null;

      return (
        <div key={catId} className="space-y-4">
          {/* Section Header */}
          <div className="flex items-center justify-between border-b border-border pb-2.5">
            <div className="flex items-center gap-2.5">
              <div className={`p-2 rounded-lg text-white bg-gradient-to-br ${cat.gradient} shadow-sm`}>
                <cat.icon className="w-4.5 h-4.5 paint-icon" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-foreground tracking-wide uppercase">
                  {t(cat.titleKey)}
                </h3>
                <p className="text-[10px] text-muted-foreground font-medium hidden sm:block">{t(cat.descKey)}</p>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-muted border border-border text-muted-foreground font-mono">
              {t('reportsWb.count', { count: matchedItems.length })}
            </span>
          </div>

          {/* Dynamic Grid list */}
          <div className={`grid gap-5 ${gridColsClass}`}>
            {matchedItems.map((item) => {
              const Icon = (LucideIcons as any)[item.icon] || FileText;
              
              const groupConfig = {
                accounting: { bg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20', text: 'text-blue-600 dark:text-blue-400', border: 'hover:border-blue-500/50', iconBg: 'bg-gradient-to-tr from-blue-500 to-indigo-500' },
                inventory: { bg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20', text: 'text-emerald-600 dark:text-emerald-400', border: 'hover:border-emerald-500/50', iconBg: 'bg-gradient-to-tr from-emerald-500 to-teal-500' },
                payroll: { bg: 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20', text: 'text-violet-600 dark:text-violet-400', border: 'hover:border-violet-500/50', iconBg: 'bg-gradient-to-tr from-violet-500 to-fuchsia-500' },
                exception: { bg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20', text: 'text-amber-600 dark:text-amber-400', border: 'hover:border-amber-500/50', iconBg: 'bg-gradient-to-tr from-amber-500 to-orange-500' }
              }[catId] || { bg: 'bg-muted text-muted-foreground border border-border', text: 'text-muted-foreground', border: 'hover:border-foreground/30', iconBg: 'bg-gradient-to-tr from-slate-500 to-slate-600' };

              const descKey = `reportsWb.desc.${item.id}`;
              const translatedDesc = t(descKey);
              const reportDesc = translatedDesc && translatedDesc !== descKey
                ? translatedDesc
                : getReportDescription(item.id, item.label);

              return (
                <motion.button
                  key={item.id}
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => navigate(item.to)}
                  className={`flex flex-col p-5 bg-card rounded-2xl border border-border hover:shadow-xl hover:shadow-black/5 transition-all text-left relative overflow-hidden group/btn cursor-pointer ${groupConfig.border}`}
                >
                  {/* Glowing highlight in background */}
                  <div className="absolute -right-8 -top-8 w-24 h-24 bg-muted rounded-full group-hover/btn:scale-150 transition-all duration-500 -z-0 opacity-20" />

                  {/* Top Row: Icon and Title on its right side */}
                  <div className="flex items-center gap-3 w-full mb-3 z-10">
                    {/* Icon Container */}
                    <div className={`p-3 rounded-xl text-white ${groupConfig.iconBg} shadow-sm group-hover/btn:scale-110 transition-transform flex-shrink-0`}>
                      <Icon className="w-5 h-5 paint-icon" />
                    </div>
                    
                    {/* Title & Badge */}
                    <div className="flex-1 min-w-0">
                      <h4 className="font-semibold text-foreground group-hover/btn:text-primary transition-colors text-sm sm:text-base md:text-lg font-sans tracking-tight leading-snug">
                        {item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label}
                      </h4>
                    </div>
                  </div>

                  {/* Bottom container: Paragraph starts directly underneath the icon container, left-aligned */}
                  <div className="w-full z-10">
                    <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                      {reportDesc}
                    </p>
                    
                    {customizedReportIds.has(item.id) && (
                      <div className="mt-2 flex items-center gap-1 text-[9px] font-extrabold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md w-fit">
                        <CheckCircle className="w-3 h-3 text-emerald-500" />
                        <span>{t('reportsWb.printPdfReady')}</span>
                      </div>
                    )}
                    
                    {/* Footnote details (e.g., ID code or hidden state) */}
                    {item.hidden && isSuperAdmin && (
                      <div className="flex items-center gap-1.5 mt-2">
                        <span className="text-[8px] uppercase font-extrabold text-muted-foreground tracking-wider bg-muted py-0.5 px-1.5 rounded">{t('reportsWb.hidden')}</span>
                      </div>
                    )}
                  </div>

                  {/* Micro right arrow on hover on top right */}
                  <div className="absolute right-4 bottom-4 text-primary opacity-0 group-hover/btn:opacity-100 transition-all transform translate-x-2 group-hover/btn:translate-x-0 z-10">
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
      );
    });

    return (
      <div className="flex flex-col min-h-full bg-background text-foreground transition-colors">
        {/* Sticky Header Row */}
        <div className="sticky top-0 z-30 bg-card/95 backdrop-blur-md border-b border-border shadow-sm px-5 lg:px-6 py-4 space-y-4">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 w-full">
            {/* Group Menu */}
            <div className="flex items-center bg-muted/60 border border-border/60 p-1 rounded-xl overflow-x-auto self-start md:self-auto max-w-full shrink-0">
              {(['all', 'accounting', 'inventory', 'payroll', 'exception'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => {
                    setActiveCategoryTab(tab);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
                    activeCategoryTab === tab
                      ? 'bg-card text-primary shadow-sm font-extrabold border border-border/60'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab === 'all' ? t('reportsWb.allAreas') : tab === 'exception' ? t('nav.exceptionReports') : t(`nav.${tab}`)}
                </button>
              ))}
            </div>

            {/* Search box */}
            <div className="relative flex-1 w-full md:w-auto">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder={t('reportsWb.searchGridPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-11 pr-5 py-2.5 bg-muted/40 hover:bg-muted/60 focus:bg-background border border-border focus:border-primary rounded-xl outline-none focus:ring-4 focus:ring-primary/10 transition-all text-xs text-foreground placeholder:text-muted-foreground font-medium"
              />
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Metrics Quick Indicator */}
            <div className="bg-primary/10 text-primary rounded-xl px-4 py-2 border border-primary/20 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide shrink-0">
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{t('reportsWb.totalModules', { count: categories.length })}</span>
            </div>
          </div>

          {enableUserSortViewPref && (
            <div className="flex flex-wrap items-center gap-4 bg-muted/40 border border-border p-2 px-3 rounded-xl shadow-xs" id="reports-user-preferences-grid">
              <div className="flex items-center gap-1.5 text-muted-foreground font-sans">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="text-[10px] uppercase font-extrabold tracking-wider text-muted-foreground">{t('reportsWb.preferences')}</span>
              </div>
              
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-muted-foreground">{t('reportsWb.sortBy')}</span>
                <select
                  value={userSettings.reportsSortBy || 'default'}
                  onChange={(e) => updateUserSettings({ reportsSortBy: e.target.value })}
                  className="bg-card border border-border hover:border-foreground/30 text-foreground text-[11px] font-bold rounded-lg px-2.5 py-1 outline-none cursor-pointer focus:ring-2 focus:ring-primary/15 transition-all"
                >
                  <option value="default">{t('reportsWb.sortDefault')}</option>
                  <option value="az">{t('reportsWb.sortAZ')}</option>
                  <option value="za">{t('reportsWb.sortZA')}</option>
                  <option value="code_az">{t('reportsWb.sortCodeAZ')}</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-muted-foreground">{t('reportsWb.viewLabel')}</span>
                <select
                  value={userSettings.reportsColumns || 4}
                  onChange={(e) => updateUserSettings({ reportsColumns: Number(e.target.value) })}
                  className="bg-card border border-border hover:border-foreground/30 text-foreground text-[11px] font-bold rounded-lg px-2.5 py-1 outline-none cursor-pointer focus:ring-2 focus:ring-primary/15 transition-all"
                >
                  <option value={1}>{t('reportsWb.colOption1')}</option>
                  <option value={2}>{t('reportsWb.colOption2')}</option>
                  <option value={3}>{t('reportsWb.colOption3')}</option>
                  <option value={4}>{t('reportsWb.colOption4')}</option>
                  <option value={5}>{t('reportsWb.colOption5')}</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Main Grid Content Area */}
        <div className="flex-1 p-5 lg:p-6 pb-28 space-y-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeCategoryTab}-${searchQuery}`}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="space-y-10"
            >
              {renderedSections.some(sec => sec !== null) ? (
                renderedSections
              ) : (
                <div className="py-20 p-6 text-center text-muted-foreground flex flex-col items-center justify-center bg-card rounded-2xl border border-border shadow-sm">
                  <FileText className="w-12 h-12 text-muted-foreground/40 mb-4 animate-bounce" />
                  <p className="font-bold text-foreground">{t('reportsWb.noMatchTitle')}</p>
                  <p className="text-xs text-muted-foreground max-w-sm mt-1.5">{t('reportsWb.emptyHint')}</p>
                  <button 
                    onClick={() => setSearchQuery('')}
                    className="mt-5 px-4.5 py-2 bg-muted hover:bg-muted/80 text-foreground text-[10px] font-bold uppercase tracking-wider rounded-xl transition-all border border-border cursor-pointer"
                  >
                    {t('reportsWb.clearSearch')}
                  </button>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    );
  };

  const getCategorySubtitle = () => {
    if (activeCategoryTab === 'all') return t('reportsWb.tab.all');
    if (activeCategoryTab === 'exception') return t('nav.exceptionReports');
    return t(`nav.${activeCategoryTab}`);
  };

  const buildReportsPrintHtml = (entries: ReportsWorkbenchExportEntry[]) => {
    const subtitle = getCategorySubtitle();
    return buildReportPrintHtml({
      title: t('nav.reports'),
      subtitle,
      settings,
      company,
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '7%' },
            { label: t('reportsWb.col.name'), align: 'left', width: '27%' },
            { label: t('reportsWb.col.category'), align: 'left', width: '18%' },
            { label: t('reportsWb.col.code'), align: 'left', width: '16%' },
            { label: t('reportsWb.col.summary'), align: 'left', width: '32%' },
          ],
          rows: entries.map((entry, idx) => ({
            cells: [
              String(idx + 1),
              entry.title,
              entry.categoryTitle,
              entry.code,
              entry.summary,
            ],
          })),
        },
      ],
    });
  };

  const handleExportReportsExcel = (entries: ReportsWorkbenchExportEntry[]) => {
    const subtitle = getCategorySubtitle();
    exportStructuredExcel({
      fileName: 'Reports_Directory',
      sheetName: 'Reports',
      title: t('nav.reports'),
      subtitle,
      headers: ['#', t('reportsWb.col.name'), t('reportsWb.col.category'), t('reportsWb.col.code'), t('reportsWb.col.summary')],
      rows: entries.map((entry, idx) => ({
        '#': idx + 1,
        [t('reportsWb.col.name')]: entry.title,
        [t('reportsWb.col.category')]: entry.categoryTitle,
        [t('reportsWb.col.code')]: entry.code,
        [t('reportsWb.col.summary')]: entry.summary,
      })),
      settings,
      company,
    });
  };

  const handlePrintReports = (entries: ReportsWorkbenchExportEntry[]) => {
    executePrint(buildReportsPrintHtml(entries));
  };

  const handleDownloadReportsPDF = (entries: ReportsWorkbenchExportEntry[]) => {
    const subtitle = getCategorySubtitle();
    printToPDF({
      title: t('nav.reports'),
      subtitle,
      fileName: 'Reports_Directory',
      htmlContent: buildReportsPrintHtml(entries),
      settings,
      company,
    });
  };

  const handleEmailReports = (entries: ReportsWorkbenchExportEntry[]) => {
    const subtitle = getCategorySubtitle();
    shareReportViaEmail({
      title: t('nav.reports'),
      subtitle,
      settings,
      company,
      summaryLines: [
        `${t('reportsWb.count', { count: entries.length })}`,
        '',
        ...entries.slice(0, 15).map((e) => `- ${e.title} (${e.categoryTitle}) [${e.code}]`),
        ...(entries.length > 15 ? [`... +${entries.length - 15}`] : []),
      ],
    });
  };

  return (
    <div className="min-h-full relative">
      {reportsPageUiStyle === 'grid' ? (
        renderGrid()
      ) : reportsPageUiStyle === 'modern' ? (
        renderModern()
      ) : reportsPageUiStyle === 'classic' ? (
        renderClassic()
      ) : (
        <ReportsWorkbench
          categories={categories.map((c) => ({ id: c.id as any, titleKey: c.titleKey }))}
          groupedReports={groupedReports}
          activeCategoryTab={activeCategoryTab}
          onTabChange={setActiveCategoryTab}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenReport={(to) => navigate(to)}
          onExportExcel={handleExportReportsExcel}
          onPrint={handlePrintReports}
          onDownloadPDF={handleDownloadReportsPDF}
          onEmailReport={handleEmailReports}
          onOpenLayoutStatus={() => setShowStatusModal(true)}
          isSuperAdmin={isSuperAdmin}
          enableUserSortViewPref={enableUserSortViewPref}
          sortBy={userSettings.reportsSortBy || 'default'}
          onSortChange={(val) => updateUserSettings({ reportsSortBy: val })}
        />
      )}

      {/* Print/PDF Layout Customization Status Modal */}
      {(() => {
        const enhancedItems = itemsToUse.filter((item) => customizedReportIds.has(item.id));
        const standardItems = itemsToUse.filter((item) => !customizedReportIds.has(item.id));

        return (
          <EnterpriseModal
            isOpen={showStatusModal}
            onClose={() => setShowStatusModal(false)}
            size="xl"
            title={t('reportsWb.layoutModalTitle')}
            subtitle={t('reportsWb.layoutModalSubtitle')}
            icon={<Printer className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
            bodyClassName="p-5 space-y-6"
            footer={
              <div className="flex justify-between items-center gap-3 w-full">
                <span className="text-xs text-muted-foreground">{t('reportsWb.layoutFooterNote')}</span>
                <button
                  type="button"
                  onClick={() => setShowStatusModal(false)}
                  className="px-4 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-xl hover:bg-primary/90 transition-colors cursor-pointer"
                >
                  {t('common.close')}
                </button>
              </div>
            }
          >
            {/* Completed / Ready Section (Workbench Table) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 shrink-0" />
                  {t('reportsWb.layoutEnhancedSection', { count: enhancedItems.length })}
                </span>
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-md whitespace-nowrap">
                  {t('reportsWb.vectorSupported')}
                </span>
              </div>

              <div className="border border-border rounded-xl overflow-hidden bg-card">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-muted/70 border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="py-2 px-3 w-10 text-center">#</th>
                      <th className="py-2 px-3">{t('reportsWb.col.name')}</th>
                      <th className="py-2 px-3">{t('reportsWb.col.summary')}</th>
                      <th className="py-2 px-3 w-28 text-right">{t('reportsWb.col.action')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {enhancedItems.map((item, idx) => {
                      const titleText =
                        item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label;
                      const detailText =
                        item.id === 'rep-ledger-statement'
                          ? t('reportsWb.ledgerFormatSummary')
                          : item.id === 'rep-daybook'
                          ? t('reportsWb.daybookFormatSummary')
                          : getReportDescription(item.id, item.label);
                      return (
                        <tr
                          key={item.id}
                          onClick={() => {
                            setShowStatusModal(false);
                            navigate(item.to);
                          }}
                          className="hover:bg-emerald-500/5 transition-colors cursor-pointer group"
                        >
                          <td className="py-2 px-3 text-center font-mono font-bold text-emerald-700 dark:text-emerald-300">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-bold text-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                              {titleText}
                            </div>
                            <div className="text-[10px] font-mono text-muted-foreground">{item.to}</div>
                          </td>
                          <td className="py-2 px-3 text-[11px] text-muted-foreground">{detailText}</td>
                          <td className="py-2 px-3 text-right">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 whitespace-nowrap">
                              {t('reportsWb.customizedBadge')}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Standard Reports Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase text-muted-foreground tracking-wider">
                  {t('reportsWb.standardLayoutsSection', { count: standardItems.length })}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {t('reportsWb.standardLayoutHint')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {standardItems.map((item, idx) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => {
                      setShowStatusModal(false);
                      navigate(item.to);
                    }}
                    className="p-2.5 bg-muted/40 border border-border rounded-lg hover:bg-muted transition-colors cursor-pointer flex items-center justify-between gap-2 text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] font-bold text-muted-foreground shrink-0">
                        {enhancedItems.length + idx + 1}
                      </span>
                      <span className="text-xs font-medium text-foreground truncate">
                        {item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label}
                      </span>
                    </div>
                    <span className="text-[9px] font-bold text-muted-foreground bg-background border border-border px-1.5 py-0.5 rounded uppercase whitespace-nowrap shrink-0">
                      {t('reportsWb.standardBadge')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </EnterpriseModal>
        );
      })()}
    </div>
  );
};
