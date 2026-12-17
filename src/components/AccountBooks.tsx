import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  FileText,
  BookOpen,
  ClipboardCheck,
  ChevronRight,
  SlidersHorizontal,
  DollarSign,
  Activity,
  AlertCircle,
  ShieldCheck,
  Search,
  Filter,
  Download,
  Printer,
  Mail,
  FileSpreadsheet,
  ChevronDown,
  RotateCcw,
  Check,
  X,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { cn } from '../lib/utils';
import { advanceToolbarFocus, containVoucherTab } from './voucher/types';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';

type AccountBookGroupId = 'ledger' | 'cash-bank' | 'group' | 'registers' | 'flow';

export function AccountBooks() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { company } = useAuth();
  const settings = useSettings();
  const {
    reportsPageUiStyle = 'modern',
    enableUserSortViewPref = false,
    reportsColumnsPerRow = 3,
    userSettings = {},
    updateUserSettings,
  } = settings;

  const isWorkbenchMode =
    reportsPageUiStyle !== 'classic' &&
    reportsPageUiStyle !== 'modern' &&
    reportsPageUiStyle !== 'grid';

  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const desktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileRowRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'all' | AccountBookGroupId>('all');
  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_account_books') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_account_books', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const groupLabelKeyMap: Record<AccountBookGroupId, string> = {
    ledger: 'accBooks.grpLedger',
    'cash-bank': 'accBooks.grpCashBank',
    group: 'accBooks.grpGroup',
    registers: 'accBooks.grpRegisters',
    flow: 'accBooks.grpFlow',
  };

  const menuItems = useMemo(
    () => [
      {
        id: 'ledger',
        title: t('nav.ledgerStatement'),
        description: t('accBooks.desc.ledger'),
        icon: FileText,
        path: '/reports/ledger',
        group: 'ledger' as AccountBookGroupId,
        color: 'blue',
      },
      {
        id: 'cash-bank',
        title: t('nav.cashBankBooks'),
        description: t('accBooks.desc.cashBank'),
        icon: BookOpen,
        path: '/reports/cash-bank',
        group: 'cash-bank' as AccountBookGroupId,
        color: 'indigo',
      },
      {
        id: 'group-summary',
        title: t('nav.groupSummary'),
        description: t('accBooks.desc.groupSummary'),
        icon: ClipboardCheck,
        path: '/reports/group-summary',
        group: 'group' as AccountBookGroupId,
        color: 'violet',
      },
      {
        id: 'group-voucher',
        title: t('nav.groupVoucher'),
        description: t('accBooks.desc.groupVoucher'),
        icon: BookOpen,
        path: '/reports/group-voucher',
        group: 'group' as AccountBookGroupId,
        color: 'fuchsia',
      },
      {
        id: 'sales-register',
        title: t('nav.salesRegister'),
        description: t('accBooks.desc.salesRegister'),
        icon: FileText,
        path: '/reports/sales-register',
        group: 'registers' as AccountBookGroupId,
        color: 'emerald',
      },
      {
        id: 'purchase-register',
        title: t('nav.purchaseRegister'),
        description: t('accBooks.desc.purchaseRegister'),
        icon: FileText,
        path: '/reports/purchase-register',
        group: 'registers' as AccountBookGroupId,
        color: 'teal',
      },
      {
        id: 'contra-register',
        title: t('nav.contraRegister'),
        description: t('accBooks.desc.contraRegister'),
        icon: BookOpen,
        path: '/reports/contra-register',
        group: 'registers' as AccountBookGroupId,
        color: 'blue',
      },
      {
        id: 'payment-register',
        title: t('nav.paymentRegister'),
        description: t('accBooks.desc.paymentRegister'),
        icon: BookOpen,
        path: '/reports/payment-register',
        group: 'registers' as AccountBookGroupId,
        color: 'indigo',
      },
      {
        id: 'receipt-register',
        title: t('nav.receiptRegister'),
        description: t('accBooks.desc.receiptRegister'),
        icon: BookOpen,
        path: '/reports/receipt-register',
        group: 'registers' as AccountBookGroupId,
        color: 'emerald',
      },
      {
        id: 'journal-register',
        title: t('nav.journalRegister'),
        description: t('accBooks.desc.journalRegister'),
        icon: BookOpen,
        path: '/reports/journal-register',
        group: 'registers' as AccountBookGroupId,
        color: 'violet',
      },
      {
        id: 'cash-flow',
        title: t('nav.cashFlow'),
        description: t('accBooks.desc.cashFlow'),
        icon: DollarSign,
        path: '/reports/cash-flow',
        group: 'flow' as AccountBookGroupId,
        color: 'amber',
      },
      {
        id: 'funds-flow',
        title: t('nav.fundsFlow'),
        description: t('accBooks.desc.fundsFlow'),
        icon: Activity,
        path: '/reports/funds-flow',
        group: 'flow' as AccountBookGroupId,
        color: 'rose',
      },
      {
        id: 'due-payments',
        title: t('nav.duePaymentAlerts'),
        description: t('accBooks.desc.duePayments'),
        icon: AlertCircle,
        path: '/reports/due-payments',
        group: 'registers' as AccountBookGroupId,
        color: 'rose',
      },
      {
        id: 'audit-trail',
        title: t('nav.auditTrail'),
        description: t('accBooks.desc.auditTrail'),
        icon: ShieldCheck,
        path: '/reports/audit-trail',
        group: 'registers' as AccountBookGroupId,
        color: 'indigo',
      },
    ],
    [t]
  );

  const sortBy = userSettings.reportsSortBy || 'default';

  const filteredWorkbenchItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = menuItems.filter((item) => {
      if (groupFilter !== 'all' && item.group !== groupFilter) return false;
      if (!q) return true;
      const gLabel = t(groupLabelKeyMap[item.group]).toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        gLabel.includes(q)
      );
    });

    if (sortBy === 'az') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortBy === 'za') {
      return [...list].sort((a, b) => b.title.localeCompare(a.title));
    }
    if (sortBy === 'code_az') {
      return [...list].sort((a, b) => a.id.localeCompare(b.id));
    }
    return list;
  }, [menuItems, searchQuery, groupFilter, sortBy, t]);

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [searchQuery, groupFilter, sortBy]);

  useEffect(() => {
    if (selectedIndex >= filteredWorkbenchItems.length && filteredWorkbenchItems.length > 0) {
      setSelectedIndex(0);
    }
  }, [filteredWorkbenchItems.length, selectedIndex]);

  useEffect(() => {
    if (!hasNavigated) return;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const el = isMobile
      ? mobileRowRefs.current[selectedIndex]
      : desktopRowRefs.current[selectedIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, hasNavigated]);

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
    if (!isWorkbenchMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"]')) {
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
        if (searchQuery) {
          e.preventDefault();
          setSearchQuery('');
          setSelectedIndex(0);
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

      if (filteredWorkbenchItems.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < filteredWorkbenchItems.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredWorkbenchItems.length - 1));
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
        const selected = filteredWorkbenchItems[selectedIndex];
        if (selected) {
          e.preventDefault();
          navigate(selected.path);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isWorkbenchMode,
    openMenu,
    searchQuery,
    hasNavigated,
    filteredWorkbenchItems,
    selectedIndex,
    navigate,
  ]);

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && filteredWorkbenchItems.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [filteredWorkbenchItems.length, hasNavigated]
  );

  const buildBooksPrintHtml = () => {
    const subtitle =
      groupFilter === 'all'
        ? t('accBooks.grpAll')
        : t(groupLabelKeyMap[groupFilter]);
    return buildReportPrintHtml({
      title: t('accBooks.title'),
      subtitle,
      settings,
      company,
      orientation: 'portrait',
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '7%' },
            { label: t('accBooks.colName'), align: 'left', width: '27%' },
            { label: t('accBooks.colGroup'), align: 'left', width: '18%' },
            { label: t('accBooks.colCode'), align: 'left', width: '16%' },
            { label: t('accBooks.colSummary'), align: 'left', width: '32%' },
          ],
          rows: filteredWorkbenchItems.map((item, idx) => ({
            cells: [
              String(idx + 1),
              item.title,
              t(groupLabelKeyMap[item.group]),
              item.id,
              item.description,
            ],
          })),
          emptyMessage: 'No account books match the selected filter',
        },
      ],
    });
  };

  const handleExportExcel = () => {
    const subtitle =
      groupFilter === 'all'
        ? t('accBooks.grpAll')
        : t(groupLabelKeyMap[groupFilter]);
    exportStructuredExcel({
      fileName: 'Account_Books_Directory',
      sheetName: 'AccountBooks',
      title: t('accBooks.title'),
      subtitle,
      headers: [
        '#',
        t('accBooks.colName'),
        t('accBooks.colGroup'),
        t('accBooks.colCode'),
        t('accBooks.colSummary'),
      ],
      rows: filteredWorkbenchItems.map((item, idx) => ({
        '#': idx + 1,
        [t('accBooks.colName')]: item.title,
        [t('accBooks.colGroup')]: t(groupLabelKeyMap[item.group]),
        [t('accBooks.colCode')]: item.id,
        [t('accBooks.colSummary')]: item.description,
      })),
      settings,
      company,
    });
  };

  const handleDownloadPDF = () => {
    const subtitle =
      groupFilter === 'all'
        ? t('accBooks.grpAll')
        : t(groupLabelKeyMap[groupFilter]);
    printToPDF({
      title: t('accBooks.title'),
      subtitle,
      fileName: 'Account_Books_Directory',
      htmlContent: buildBooksPrintHtml(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const subtitle =
      groupFilter === 'all'
        ? t('accBooks.grpAll')
        : t(groupLabelKeyMap[groupFilter]);
    shareReportViaEmail({
      title: t('accBooks.title'),
      subtitle,
      settings,
      company,
      summaryLines: [
        t('accBooks.count', { count: filteredWorkbenchItems.length }),
        '',
        ...filteredWorkbenchItems.map(
          (item) => `- ${item.title} (${t(groupLabelKeyMap[item.group])}) [${item.id}]`
        ),
      ],
    });
  };

  const getGridColsClass = (cols: number) => {
    switch (cols) {
      case 1:
        return 'grid-cols-1';
      case 2:
        return 'grid-cols-1 md:grid-cols-2';
      case 3:
        return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
      case 4:
        return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';
      case 5:
        return 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';
      default:
        return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';
    }
  };

  const activeColumns =
    enableUserSortViewPref && userSettings.reportsColumns
      ? Number(userSettings.reportsColumns)
      : Number(reportsColumnsPerRow);

  const getGroupAccent = (grp: AccountBookGroupId) => {
    switch (grp) {
      case 'ledger':
        return 'text-blue-600 dark:text-blue-400';
      case 'cash-bank':
        return 'text-indigo-600 dark:text-indigo-400';
      case 'group':
        return 'text-violet-600 dark:text-violet-400';
      case 'registers':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'flow':
        return 'text-amber-600 dark:text-amber-400';
    }
  };

  const renderWorkbench = () => (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col h-full flex-1 min-h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Single-Line Sticky Header & Command Toolbar */}
      <div
        ref={toolbarRef}
        className="flex-none z-30 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Search + Group Filter */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  setHasNavigated(false);
                  setSearchQuery(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('accBooks.searchPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-8 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {searchQuery ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      setSearchQuery('');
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

            <div className="relative shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value as 'all' | AccountBookGroupId)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('accBooks.colGroup')}
                className="h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs font-medium text-foreground outline-none focus:border-primary appearance-none cursor-pointer"
              >
                <option value="all">{t('accBooks.grpAll')}</option>
                <option value="ledger">{t('accBooks.grpLedger')}</option>
                <option value="cash-bank">{t('accBooks.grpCashBank')}</option>
                <option value="group">{t('accBooks.grpGroup')}</option>
                <option value="registers">{t('accBooks.grpRegisters')}</option>
                <option value="flow">{t('accBooks.grpFlow')}</option>
              </select>
              <ChevronDown className="w-3 h-3 text-muted-foreground absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Command Menus */}
          <div
            className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0"
            ref={menuContainerRef}
          >
            {/* Export */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                className="h-8 px-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'export'}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{t('wb.exportMenu')}</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {openMenu === 'export' && (
                <div className="absolute right-0 mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      executePrint(buildBooksPrintHtml());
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
                      handleEmailReport();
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
                      handleDownloadPDF();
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
                      handleExportExcel();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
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
                onClick={() => setOpenMenu((prev) => (prev === 'configure' ? null : 'configure'))}
                className={cn(
                  'h-8 px-2.5 rounded-lg border transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap',
                  stripeView
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                    : 'border-border bg-card text-foreground hover:bg-muted'
                )}
                aria-expanded={openMenu === 'configure'}
              >
                <SlidersHorizontal
                  className={cn(
                    'w-3.5 h-3.5',
                    stripeView ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
                  )}
                />
                <span>{t('wb.configureMenu')}</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {openMenu === 'configure' && (
                <div className="absolute right-0 mt-1.5 w-60 bg-card border border-border rounded-xl shadow-lg p-3 z-50 space-y-3">
                  <button
                    type="button"
                    onClick={toggleStripeView}
                    className="w-full flex items-center justify-between gap-2 text-xs text-foreground hover:bg-muted px-2 py-1.5 rounded-lg cursor-pointer transition-colors"
                  >
                    <span className="font-medium">{t('wb.stripeView')}</span>
                    <span
                      className={cn(
                        'w-4 h-4 rounded border flex items-center justify-center transition-colors',
                        stripeView
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-border bg-background'
                      )}
                    >
                      {stripeView && <Check className="w-3 h-3" />}
                    </span>
                  </button>

                  {enableUserSortViewPref && (
                    <div className="space-y-1 border-t border-border/70 pt-2.5">
                      <span className="text-[11px] font-medium text-muted-foreground block">
                        {t('wb.sortOrder')}
                      </span>
                      <select
                        value={sortBy}
                        onChange={(e) => updateUserSettings({ reportsSortBy: e.target.value })}
                        className="w-full h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none cursor-pointer"
                      >
                        <option value="default">{t('reportsWb.sortDefault')}</option>
                        <option value="az">{t('reportsWb.sortAZ')}</option>
                        <option value="za">{t('reportsWb.sortZA')}</option>
                        <option value="code_az">{t('reportsWb.sortCodeAZ')}</option>
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Actions */}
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
                <div className="absolute right-0 mt-1.5 w-48 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setSearchQuery('');
                      setGroupFilter('all');
                      searchInputRef.current?.focus();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col overflow-hidden">
        {filteredWorkbenchItems.length > 0 ? (
          <>
            {/* Desktop High-Density Table */}
            <div className="hidden md:flex flex-1 min-h-0 flex-col bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="flex-1 min-h-0 overflow-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-muted border-b border-border sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-12 align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[230px] align-middle">
                        {t('accBooks.colName')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-40 align-middle">
                        {t('accBooks.colGroup')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-40 align-middle">
                        {t('accBooks.colCode')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[260px] align-middle">
                        {t('accBooks.colSummary')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-24 align-middle">
                        {t('reportsWb.col.action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredWorkbenchItems.map((item, idx) => {
                      const Icon = item.icon;
                      const isSelected = hasNavigated && selectedIndex === idx;
                      return (
                        <tr
                          key={item.id}
                          ref={(el) => {
                            desktopRowRefs.current[idx] = el;
                          }}
                          onClick={() => {
                            setSelectedIndex(idx);
                            navigate(item.path);
                          }}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={cn(
                            'cursor-pointer transition-colors',
                            isSelected
                              ? 'bg-primary/10 hover:bg-primary/15'
                              : stripeView && idx % 2 !== 0
                              ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                              : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-3 py-2 text-center text-xs font-medium text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 align-middle">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-7 h-7 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0">
                                <Icon className={cn('w-3.5 h-3.5', getGroupAccent(item.group))} />
                              </div>
                              <span className="text-xs sm:text-sm font-semibold text-foreground truncate">
                                {item.title}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2 align-middle whitespace-nowrap">
                            <span className={cn('text-xs font-semibold', getGroupAccent(item.group))}>
                              {t(groupLabelKeyMap[item.group])}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono text-xs text-muted-foreground align-middle whitespace-nowrap">
                            {item.id}
                          </td>
                          <td
                            className="px-3 py-2 text-xs text-muted-foreground align-middle"
                            title={item.description}
                          >
                            <span className="line-clamp-1">{item.description}</span>
                          </td>
                          <td className="px-3 py-2 text-right align-middle whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                              {t('reportsWb.open')}
                              <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Compact List */}
            <div className="md:hidden flex-1 min-h-0 overflow-auto bg-card border border-border rounded-xl divide-y divide-border">
              {filteredWorkbenchItems.map((item, idx) => {
                const Icon = item.icon;
                const isSelected = hasNavigated && selectedIndex === idx;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      mobileRowRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => {
                      setSelectedIndex(idx);
                      navigate(item.path);
                    }}
                    className={cn(
                      'w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-primary/10'
                        : stripeView && idx % 2 !== 0
                        ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                        : 'hover:bg-muted/40'
                    )}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className={cn('w-4 h-4', getGroupAccent(item.group))} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-foreground truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          <span className={cn('font-medium', getGroupAccent(item.group))}>
                            {t(groupLabelKeyMap[item.group])}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono">{item.id}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                          {item.description}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-3">
            <BookOpen className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                {t('accBooks.emptyTitle', { query: searchQuery })}
              </p>
              <p className="text-xs text-muted-foreground">{t('accBooks.emptyHint')}</p>
            </div>
            {(searchQuery || groupFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setGroupFilter('all');
                }}
                className="px-3.5 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/15 transition-colors cursor-pointer"
              >
                {t('reportsWb.clearSearch')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  const renderModern = () => (
    <div className="flex flex-col min-h-full bg-slate-50/50 transition-colors">
      {/* Sticky Header Box */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/60 shadow-sm px-5 lg:px-6 py-4.5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => navigate('/reports')}
              className="p-2.5 bg-slate-50 border border-slate-200/60 hover:bg-slate-100 rounded-xl transition-colors text-slate-600 shadow-sm"
              id="account-books-back"
            >
              <ArrowLeft className="w-5 h-5" />
            </motion.button>
            <div>
              <div className="flex items-center gap-2 text-[10px] font-bold text-blue-600 uppercase tracking-widest">
                <span>{t('nav.reports')}</span>
                <span>/</span>
                <span className="text-slate-400">{t('accBooks.title')}</span>
              </div>
              <h1 className="text-xl font-bold text-slate-800">{t('accBooks.fullTitle')}</h1>
              <p className="text-xs text-slate-400 mt-0.5">{t('accBooks.subtitle')}</p>
            </div>
          </div>

          <div className="bg-blue-50 text-blue-600 rounded-xl px-4 py-2 border border-blue-100/50 flex flex-shrink-0 items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide self-start sm:self-auto">
            <BookOpen className="w-3.5 h-3.5" />
            <span>{t('accBooks.bookletsCount', { count: menuItems.length })}</span>
          </div>
        </div>

        {enableUserSortViewPref && (
          <div
            className="flex flex-wrap items-center gap-4 bg-slate-50 border border-slate-200/60 p-2.5 px-3 rounded-xl shadow-xs"
            id="account-books-preferences-modern"
          >
            <div className="flex items-center gap-1.5 text-slate-500 font-sans">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="text-[10px] uppercase font-extrabold tracking-wider text-slate-500">
                {t('reportsWb.preferences')}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-slate-400">
                {t('reportsWb.viewGridColumns')}
              </span>
              <select
                value={userSettings.reportsColumns || activeColumns}
                onChange={(e) => updateUserSettings({ reportsColumns: Number(e.target.value) })}
                className="bg-white border border-slate-200/85 hover:border-slate-300 text-slate-700 text-[11px] font-bold rounded-lg px-2.5 py-1 outline-none cursor-pointer focus:ring-2 focus:ring-blue-500/10 transition-all font-sans"
              >
                <option value={1}>{t('reportsWb.colOption1')}</option>
                <option value={2}>{t('reportsWb.colOption2')}</option>
                <option value={3}>{t('reportsWb.colOption3')}</option>
                <option value={4}>{t('reportsWb.colOption4')}</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Main Grid Content */}
      <div className="flex-1 p-5 lg:p-6 pb-24">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className={`grid ${getGridColsClass(activeColumns)} gap-5`}
        >
          {menuItems.map((item, idx) => {
            const colorConfig =
              {
                blue: {
                  bg: 'bg-blue-50',
                  text: 'text-blue-600',
                  border: 'hover:border-blue-500/50',
                  iconBg: 'bg-gradient-to-tr from-blue-500 to-indigo-500',
                },
                indigo: {
                  bg: 'bg-indigo-50',
                  text: 'text-indigo-600',
                  border: 'hover:border-indigo-500/50',
                  iconBg: 'bg-gradient-to-tr from-indigo-500 to-purple-500',
                },
                violet: {
                  bg: 'bg-violet-50',
                  text: 'text-violet-600',
                  border: 'hover:border-violet-500/50',
                  iconBg: 'bg-gradient-to-tr from-violet-500 to-fuchsia-500',
                },
                fuchsia: {
                  bg: 'bg-fuchsia-50',
                  text: 'text-fuchsia-600',
                  border: 'hover:border-fuchsia-500/50',
                  iconBg: 'bg-gradient-to-tr from-fuchsia-500 to-pink-500',
                },
                emerald: {
                  bg: 'bg-emerald-50',
                  text: 'text-emerald-600',
                  border: 'hover:border-emerald-500/50',
                  iconBg: 'bg-gradient-to-tr from-emerald-500 to-teal-500',
                },
                teal: {
                  bg: 'bg-teal-50',
                  text: 'text-teal-600',
                  border: 'hover:border-teal-500/50',
                  iconBg: 'bg-gradient-to-tr from-teal-500 to-cyan-500',
                },
                amber: {
                  bg: 'bg-amber-50',
                  text: 'text-amber-600',
                  border: 'hover:border-amber-500/50',
                  iconBg: 'bg-gradient-to-tr from-amber-500 to-orange-500',
                },
                rose: {
                  bg: 'bg-rose-50',
                  text: 'text-rose-600',
                  border: 'hover:border-rose-500/50',
                  iconBg: 'bg-gradient-to-tr from-rose-500 to-red-500',
                },
              }[item.color as any] || {
                bg: 'bg-slate-50',
                text: 'text-slate-600',
                border: 'hover:border-slate-500/50',
                iconBg: 'bg-gradient-to-tr from-slate-500 to-slate-600',
              };

            return (
              <motion.button
                key={item.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04 }}
                onClick={() => navigate(item.path)}
                className={`flex flex-col p-5 bg-white rounded-2xl border border-slate-200/75 hover:shadow-xl hover:shadow-slate-200/50 transition-all text-left group relative overflow-hidden ${colorConfig.border}`}
                id={`account-btn-${item.id}`}
              >
                <div className="absolute -right-8 -top-8 w-24 h-24 bg-slate-50 rounded-full group-hover:scale-150 transition-all duration-500 -z-0 opacity-20" />

                <div className="flex items-center justify-between w-full mb-4 z-10">
                  <div
                    className={`p-3 rounded-xl text-white ${colorConfig.iconBg} shadow-sm group-hover:scale-110 transition-transform`}
                  >
                    <item.icon className="w-5 h-5 paint-icon" />
                  </div>
                  <span
                    className={`text-[9px] uppercase font-bold px-2.5 py-1 rounded-full ${colorConfig.bg} ${colorConfig.text} tracking-widest`}
                  >
                    {t(groupLabelKeyMap[item.group])}
                  </span>
                </div>

                <div className="flex-1 z-10">
                  <h3 className="font-bold text-slate-800 text-sm sm:text-base group-hover:text-blue-600 transition-colors mb-1">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-400 font-sans leading-relaxed">
                    {item.description}
                  </p>
                </div>

                <div className="flex items-center gap-1 text-[11px] font-bold text-blue-600 uppercase mt-4 opacity-0 group-hover:opacity-100 transition-all">
                  <span>{t('accBooks.openBook')}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </div>
              </motion.button>
            );
          })}
        </motion.div>
      </div>
    </div>
  );

  const renderClassic = () => (
    <div className="flex flex-col min-h-full bg-background transition-colors">
      <div className="sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-border shadow-sm px-4 lg:px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/reports')}
              className="p-1 px-2.5 rounded-lg border border-border hover:bg-muted text-foreground/80 transition-colors text-xs font-bold uppercase tracking-wider"
              id="account-books-classic-back"
            >
              {t('common.back')}
            </button>
            <div>
              <h1 className="text-lg font-bold text-foreground">{t('accBooks.title')}</h1>
              <p className="text-xs text-muted-foreground">{t('accBooks.classicSubtitle')}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 p-6">
        <div className={`grid ${getGridColsClass(activeColumns)} gap-4`}>
          {menuItems.map((item) => (
            <button
              key={item.id}
              onClick={() => navigate(item.path)}
              className="flex items-center gap-4 p-6 bg-white rounded-xl border border-gray-200 hover:border-blue-500 hover:shadow-md transition-all text-left group"
              id={`classic-account-${item.id}`}
            >
              <div className="p-3 bg-blue-50 rounded-lg group-hover:bg-blue-100 transition-colors text-blue-600">
                <item.icon className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-gray-900">{item.title}</h3>
                <p className="text-sm text-gray-500">{item.description}</p>
              </div>
              <ChevronRight className="w-5 h-5 text-gray-400 group-hover:text-blue-500 transition-colors" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className={isWorkbenchMode ? 'flex-1 min-h-0 h-full flex flex-col overflow-hidden' : 'min-h-full'}>
      {reportsPageUiStyle === 'classic'
        ? renderClassic()
        : reportsPageUiStyle === 'modern' || reportsPageUiStyle === 'grid'
        ? renderModern()
        : renderWorkbench()}
    </div>
  );
}
