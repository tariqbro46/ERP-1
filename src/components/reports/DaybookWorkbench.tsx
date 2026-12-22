import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  Mail,
  MessageCircle,
  MoreVertical,
  Printer,
  RotateCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatNumber, formatQuantity, formatVoucherNo } from '../../lib/utils';
import { ReportConfig } from '../../types';
import { formatDate as formatReportDate } from '../../utils/dateUtils';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

interface DaybookWorkbenchProps {
  vouchers: any[];
  items: any[];
  godowns: any[];
  users: any[];
  config: ReportConfig;
  loading: boolean;
  startDate: string;
  endDate: string;
  highlightDates: boolean;
  dateFormat: string;
  pageSize: number;
  isModalOrMenuOpen: boolean;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  onPageSizeChange: (size: number) => void;
  onRefresh: () => void;
  onOpenConfig: () => void;
  onToggleStripeView: (next: boolean) => void;
  onFullPageView: () => void;
  onPrint: () => void;
  onDownloadExcel: () => void;
  onDownloadPDF: () => void;
  onEmailReport: () => void;
  onShareWhatsApp: (v: any) => void;
  onShareEmail: (v: any) => void;
  onOpenVoucher: (voucherId: string) => void;
  onOpenContextMenu: (payload: {
    position: { x: number; y: number };
    voucher: any;
    particulars: string;
    amount: number;
    date: string;
  }) => void;
  getLedgerName: (v: any) => string;
}

export const DaybookWorkbench: React.FC<DaybookWorkbenchProps> = ({
  vouchers,
  items,
  godowns,
  users,
  config,
  loading,
  startDate,
  endDate,
  highlightDates,
  dateFormat,
  pageSize,
  isModalOrMenuOpen,
  onStartDateChange,
  onEndDateChange,
  onPageSizeChange,
  onRefresh,
  onOpenConfig,
  onToggleStripeView,
  onFullPageView,
  onPrint,
  onDownloadExcel,
  onDownloadPDF,
  onEmailReport,
  onShareWhatsApp,
  onShareEmail,
  onOpenVoucher,
  onOpenContextMenu,
  getLedgerName,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const desktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileRowRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [localQuery, setLocalQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [openMenu, setOpenMenu] = useState<'export' | 'actions' | null>(null);

  const resolveParticulars = useCallback(
    (v: any): string => {
      const norm = (val: any) => String(val ?? '').trim();
      const vTypeLower = norm(v?.v_type).toLowerCase();
      const isPurchase =
        vTypeLower === 'purchase' ||
        vTypeLower === 'purchase voucher' ||
        vTypeLower === 'purchase invoice';
      const isSales =
        vTypeLower === 'sales' ||
        vTypeLower === 'sale' ||
        vTypeLower === 'sales voucher' ||
        vTypeLower === 'sales invoice';

      const isGenericPurchase = (s: string) => {
        const n = norm(s).toLowerCase().replace(/\s+/g, ' ');
        return (
          n === 'purchase' ||
          n === 'purchase a/c' ||
          n === 'purchase ac' ||
          n === 'purchase account' ||
          n === 'purchase ledger'
        );
      };
      const isGenericSales = (s: string) => {
        const n = norm(s).toLowerCase().replace(/\s+/g, ' ');
        return (
          n === 'sales' ||
          n === 'sale' ||
          n === 'sales a/c' ||
          n === 'sales ac' ||
          n === 'sales account' ||
          n === 'sales ledger'
        );
      };

      const isValidParty = (s: string) => {
        const clean = norm(s);
        if (!clean) return false;
        if (isPurchase && isGenericPurchase(clean)) return false;
        if (isSales && isGenericSales(clean)) return false;
        return true;
      };

      const primary = norm(getLedgerName(v));
      if (!isPurchase && !isSales) {
        return primary || norm(v?.v_type) || 'Voucher';
      }
      if (isValidParty(primary)) return primary;

      const directParty = [
        v?.partyName,
        v?.supplierName,
        v?.partyLedgerName,
        v?.party_ledger_name,
        v?.supplier_name,
        v?.customerName,
        v?.customer_name,
        v?.party_name,
      ]
        .map(norm)
        .find(isValidParty);
      if (directParty) return directParty;

      const lines = Array.isArray(v?.entries)
        ? v.entries
        : Array.isArray(v?.voucher_entries)
          ? v.voucher_entries
          : Array.isArray(v?.ledger_entries)
            ? v.ledger_entries
            : [];
      const lineParty = lines
        .map((e: any) =>
          norm(
            e?.party_name ||
              e?.partyName ||
              e?.ledger_name ||
              e?.ledgerName ||
              e?.account_name ||
              e?.accountName ||
              e?.particulars ||
              e?.name
          )
        )
        .find(isValidParty);
      if (lineParty) return lineParty;

      return isPurchase ? 'Purchase A/c' : 'Sales A/c';
    },
    [getLedgerName]
  );

  // Client-side filter over already-loaded vouchers (zero Firestore reads)
  const filteredVouchers = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    if (!q) return vouchers;
    return vouchers.filter((v) => {
      const ledgerName = resolveParticulars(v).toLowerCase();
      const vType = (v.v_type || '').toLowerCase();
      const vNo = formatVoucherNo(v.v_no || v.reference_no || '').toLowerCase();
      const serial = String(v.serial_no || v.auto_serial_no || '').toLowerCase();
      const narration = (v.narration || '').toLowerCase();
      const itemNames = (v.item_names || '').toLowerCase();
      return (
        ledgerName.includes(q) ||
        vType.includes(q) ||
        vNo.includes(q) ||
        serial.includes(q) ||
        narration.includes(q) ||
        itemNames.includes(q)
      );
    });
  }, [vouchers, localQuery, resolveParticulars]);

  const totalPages = Math.max(1, Math.ceil(filteredVouchers.length / pageSize));

  const paginatedVouchers = useMemo(() => {
    const safePage = Math.min(currentPage, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredVouchers.slice(start, start + pageSize);
  }, [filteredVouchers, currentPage, pageSize, totalPages]);

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOrMenuOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && paginatedVouchers.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [hasNavigated, isModalOrMenuOpen, paginatedVouchers.length]
  );

  useEffect(() => {
    setCurrentPage(1);
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [localQuery, vouchers, pageSize]);

  useEffect(() => {
    if (selectedIndex >= paginatedVouchers.length && paginatedVouchers.length > 0) {
      setSelectedIndex(0);
    }
  }, [paginatedVouchers.length, selectedIndex]);

  useEffect(() => {
    if (!hasNavigated) return;
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
    const el = isDesktop
      ? desktopRowRefs.current[selectedIndex]
      : mobileRowRefs.current[selectedIndex];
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
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        isModalOrMenuOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[role="dialog"], [data-enterprise-modal="true"], [data-segmented-date="true"]')
      ) {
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
        if (localQuery) {
          e.preventDefault();
          setLocalQuery('');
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

      if (paginatedVouchers.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < paginatedVouchers.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : paginatedVouchers.length - 1));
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
        const selected = paginatedVouchers[selectedIndex];
        if (selected) {
          e.preventDefault();
          onOpenVoucher(selected.id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    openMenu,
    hasNavigated,
    isModalOrMenuOpen,
    localQuery,
    onOpenConfig,
    onOpenVoucher,
    paginatedVouchers,
    selectedIndex,
  ]);

  const getVoucherTypeBadgeClass = (vType: string) => {
    const typeLower = (vType || '').toLowerCase();
    if (typeLower.includes('sales') || typeLower.includes('receipt')) {
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20';
    }
    if (typeLower.includes('purchase') || typeLower.includes('payment')) {
      return 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20';
    }
    return 'bg-muted text-muted-foreground border-border';
  };

  const showingFrom = filteredVouchers.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const showingTo = Math.min(currentPage * pageSize, filteredVouchers.length);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => {
        if (!isModalOrMenuOpen) {
          containVoucherTab(e, workbenchRef.current);
        }
      }}
      className="flex flex-col h-full flex-1 min-h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Sticky Workbench Header */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Date Range + Search */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="w-[126px] shrink-0">
              <DateInput
                value={startDate}
                onChange={onStartDateChange}
                fieldSize="semi-compact"
                highlighted={highlightDates}
                ariaLabel={t('common.from')}
                onKeyDown={(e) => handleToolbarEnter(e)}
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] font-semibold text-muted-foreground whitespace-nowrap">
                {t('common.to')}
              </span>
              <div className="w-[126px] shrink-0">
                <DateInput
                  value={endDate}
                  onChange={onEndDateChange}
                  fieldSize="semi-compact"
                  highlighted={highlightDates}
                  ariaLabel={t('common.to')}
                  onKeyDown={(e) => handleToolbarEnter(e)}
                />
              </div>
            </div>

            <div className="relative flex-1 min-w-[140px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={localQuery}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  setHasNavigated(false);
                  setLocalQuery(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('wb.searchDaybookPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {localQuery ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      setLocalQuery('');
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

          {/* Grouped Controls: Export, Configure, Actions */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            {/* Export Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                disabled={vouchers.length === 0}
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

            {/* Configure Button (Opens Configuration Modal Directly) */}
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onOpenConfig();
              }}
              className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title={t('wb.f12Settings')}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
              <span>{t('wb.configureMenu')}</span>
            </button>

            {/* Actions Dropdown */}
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
                      onRefresh();
                    }}
                    disabled={loading}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <RotateCw className={cn('w-3.5 h-3.5 text-muted-foreground', loading && 'animate-spin text-primary')} />
                    <span>{t('wb.refresh')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onFullPageView();
                    }}
                    disabled={vouchers.length === 0}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.fullPageView')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Data Section */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto no-scrollbar scroll-smooth p-4 lg:p-5"
      >
        {loading ? (
          <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
            <SkeletonLoader type="table" pageKey="daybook" isFullPage={false} />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Mobile View: Compact Cards */}
            <div className="block lg:hidden divide-y divide-border/50 bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              {paginatedVouchers.length === 0 ? (
                <div className="p-10 text-center text-xs text-muted-foreground">
                  {t('daybook.noTransactionsPeriod')}
                </div>
              ) : (
                paginatedVouchers.map((v, idx) => {
                  const isSelected = hasNavigated && selectedIndex === idx;
                  const ledgerLabel = getLedgerName(v);
                  return (
                    <div
                      key={v.id}
                      ref={(el) => {
                        mobileRowRefs.current[idx] = el;
                      }}
                      onClick={() => {
                        setSelectedIndex(idx);
                        onOpenVoucher(v.id);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onOpenContextMenu({
                          position: { x: e.clientX, y: e.clientY },
                          voucher: v,
                          particulars: ledgerLabel,
                          amount: v.total_amount,
                          date: v.v_date,
                        });
                      }}
                      className={cn(
                        'p-3.5 space-y-2.5 transition-colors cursor-pointer',
                        isSelected
                          ? 'bg-primary/10'
                          : config.enableStripeView && idx % 2 !== 0
                          ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                          : 'hover:bg-muted/50'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {formatReportDate(v.v_date, dateFormat)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              'text-[10px] font-bold uppercase px-2 py-0.5 rounded border',
                              getVoucherTypeBadgeClass(v.v_type)
                            )}
                          >
                            {v.v_type}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              onOpenContextMenu({
                                position: { x: rect.left - 180, y: rect.bottom + 4 },
                                voucher: v,
                                particulars: ledgerLabel,
                                amount: v.total_amount,
                                date: v.v_date,
                              });
                            }}
                            className="p-1 text-muted-foreground hover:text-foreground rounded"
                            title={t('common.actions')}
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-foreground truncate">
                            {ledgerLabel}
                          </div>
                          {config.showInventoryDetails && v.item_names && (
                            <div className="text-[10px] text-muted-foreground truncate mt-0.5">
                              {v.item_names}
                            </div>
                          )}
                          {config.showNarration && v.narration && (
                            <div className="text-[10px] text-muted-foreground italic truncate">
                              ({v.narration})
                            </div>
                          )}
                          <div className="text-[10px] text-muted-foreground font-mono tabular-nums mt-0.5">
                            {formatVoucherNo(v.v_no || v.reference_no)}
                            {(v.serial_no || v.auto_serial_no)
                              ? ` · SN:${v.serial_no || v.auto_serial_no}`
                              : ''}
                          </div>
                        </div>
                        <span className="text-sm font-bold text-foreground tabular-nums shrink-0">
                          ৳ {formatNumber(v.total_amount)}
                        </span>
                      </div>

                      <div className="flex gap-2 pt-1.5 border-t border-border/40">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onShareWhatsApp(v);
                          }}
                          className="flex-1 py-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold rounded-md flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <MessageCircle className="w-3 h-3" /> {t('common.whatsapp')}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onShareEmail(v);
                          }}
                          className="flex-1 py-1 bg-primary/10 text-primary text-[10px] font-semibold rounded-md flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Mail className="w-3 h-3" /> {t('common.email')}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop High-Density Enterprise Table */}
            <div className="hidden lg:block bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-separate border-spacing-0 min-w-[880px]">
                  <thead className="sticky top-0 z-20">
                    <tr className="bg-muted/90 backdrop-blur-sm">
                      <th className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-center border-b border-border align-middle w-12">
                        #
                      </th>
                      <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle w-28">
                        {t('common.date')}
                      </th>
                      <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle">
                        {t('common.particulars')}
                      </th>
                      <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle w-32">
                        {t('common.vchType')}
                      </th>
                      <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle w-28">
                        {t('wb.refNo')}
                      </th>
                      <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border align-middle w-24">
                        {t('wb.serialNo')}
                      </th>
                      <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-36">
                        {t('common.amount')}
                      </th>
                      <th className="px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground text-right border-b border-border align-middle w-28">
                        {t('common.share')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 text-xs">
                    {paginatedVouchers.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="px-6 py-12 text-center text-muted-foreground align-middle"
                        >
                          {t('daybook.noTransactionsPeriod')}
                        </td>
                      </tr>
                    ) : (
                      paginatedVouchers.map((v, idx) => {
                        const rowNumber = (currentPage - 1) * pageSize + idx + 1;
                        const isSelected = hasNavigated && selectedIndex === idx;
                        const ledgerLabel = resolveParticulars(v);

                        return (
                          <React.Fragment key={v.id}>
                            <tr
                              ref={(el) => {
                                desktopRowRefs.current[idx] = el;
                              }}
                              onMouseEnter={() => setSelectedIndex(idx)}
                              onClick={() => {
                                setSelectedIndex(idx);
                                onOpenVoucher(v.id);
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                onOpenContextMenu({
                                  position: { x: e.clientX, y: e.clientY },
                                  voucher: v,
                                  particulars: ledgerLabel,
                                  amount: v.total_amount,
                                  date: v.v_date,
                                });
                              }}
                              className={cn(
                                'group cursor-pointer transition-colors',
                                isSelected
                                  ? 'bg-primary/10 hover:bg-primary/15'
                                  : config.enableStripeView && idx % 2 !== 0
                                  ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                                  : 'hover:bg-muted/45'
                              )}
                            >
                              <td className="px-3 py-2 text-center text-[11px] text-muted-foreground tabular-nums align-middle">
                                {rowNumber}
                              </td>

                              <td className="px-3.5 py-2 whitespace-nowrap text-muted-foreground tabular-nums align-middle">
                                {formatReportDate(v.v_date, dateFormat)}
                              </td>

                              <td className="px-3.5 py-2 align-middle">
                                <div className="flex flex-col justify-center">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-foreground group-hover:text-primary transition-colors">
                                      {ledgerLabel}
                                    </span>
                                    <ArrowRight className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                                  </div>
                                  {config.showInventoryDetails && v.item_names && (
                                    <span className="text-[10px] text-muted-foreground truncate max-w-md">
                                      {v.item_names}
                                    </span>
                                  )}
                                  {config.showNarration && v.narration && (
                                    <span className="text-[10px] text-muted-foreground italic truncate max-w-md">
                                      ({v.narration})
                                    </span>
                                  )}
                                  {config.showEnteredBy && (
                                    <span className="text-[9px] text-muted-foreground">
                                      {t('common.providedBy')}:{' '}
                                      {users.find((u) => u.uid === v.createdBy)?.displayName ||
                                        t('daybook.systemUser')}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="px-3.5 py-2 align-middle">
                                <span
                                  className={cn(
                                    'text-[10px] font-semibold uppercase px-2 py-0.5 rounded border inline-block',
                                    getVoucherTypeBadgeClass(v.v_type)
                                  )}
                                >
                                  {v.v_type}
                                </span>
                              </td>

                              <td className="px-3.5 py-2 font-mono text-[11px] text-muted-foreground tabular-nums align-middle">
                                {formatVoucherNo(v.v_no || v.reference_no)}
                              </td>

                              <td className="px-3.5 py-2 font-mono text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums align-middle">
                                {v.serial_no || v.auto_serial_no || '—'}
                              </td>

                              <td className="px-3.5 py-2 text-right font-bold text-foreground tabular-nums align-middle">
                                ৳ {formatNumber(v.total_amount)}
                              </td>

                              <td className="px-3.5 py-2 text-right align-middle">
                                <div className="inline-flex justify-end items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onShareWhatsApp(v);
                                    }}
                                    className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 rounded transition-colors cursor-pointer"
                                    title={t('wb.whatsappShare')}
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onShareEmail(v);
                                    }}
                                    className="p-1.5 text-primary hover:bg-primary/10 rounded transition-colors cursor-pointer"
                                    title={t('wb.emailShare')}
                                  >
                                    <Mail className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      onOpenContextMenu({
                                        position: { x: rect.left - 180, y: rect.bottom + 4 },
                                        voucher: v,
                                        particulars: ledgerLabel,
                                        amount: v.total_amount,
                                        date: v.v_date,
                                      });
                                    }}
                                    className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors cursor-pointer"
                                    title={t('common.actions')}
                                  >
                                    <MoreVertical className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {config.format === 'Detailed' &&
                              config.showInventoryDetails &&
                              v.inventory &&
                              v.inventory.length > 0 && (
                                <tr className="bg-muted/20">
                                  <td colSpan={8} className="px-10 py-2 align-middle">
                                    <table className="w-full text-[10px] text-muted-foreground">
                                      <thead>
                                        <tr className="border-b border-border/50 uppercase text-[9px]">
                                          <th className="py-1 text-left align-middle">
                                            {t('common.nameOfItem')}
                                          </th>
                                          <th className="py-1 text-left align-middle">
                                            {t('common.godown')}
                                          </th>
                                          <th className="py-1 text-right align-middle">
                                            {t('common.quantity')}
                                          </th>
                                          <th className="py-1 text-right align-middle">
                                            {t('common.free')}
                                          </th>
                                          <th className="py-1 text-right align-middle">
                                            {t('common.rate')}
                                          </th>
                                          <th className="py-1 text-center align-middle">
                                            {t('common.per')}
                                          </th>
                                          <th className="py-1 text-right align-middle">
                                            {t('common.discPercent')}
                                          </th>
                                          <th className="py-1 text-right align-middle">
                                            {t('common.taxPercent')}
                                          </th>
                                          <th className="py-1 text-right align-middle">
                                            {t('common.amount')}
                                          </th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {v.inventory.map((item: any, iIdx: number) => (
                                          <tr
                                            key={iIdx}
                                            className="border-b border-border/20 last:border-0"
                                          >
                                            <td className="py-1 align-middle">
                                              <div className="flex flex-col">
                                                <span className="text-foreground/90">
                                                  {items.find((i) => i.id === item.item_id)?.name ||
                                                    item.item_name ||
                                                    '—'}
                                                </span>
                                                {config.format === 'Detailed' &&
                                                  config.showInventoryDetails &&
                                                  config.showStockDescriptions &&
                                                  item.description && (
                                                    <span className="text-[9px] italic text-muted-foreground">
                                                      {item.description}
                                                    </span>
                                                  )}
                                              </div>
                                            </td>
                                            <td className="py-1 align-middle">
                                              {godowns.find((g) => g.id === item.godown_id)?.name ||
                                                '—'}
                                            </td>
                                            <td className="py-1 text-right tabular-nums align-middle">
                                              {formatQuantity(item.qty, item.unit)}
                                            </td>
                                            <td className="py-1 text-right tabular-nums align-middle">
                                              {formatQuantity(item.free_qty || 0, item.unit)}
                                            </td>
                                            <td className="py-1 text-right tabular-nums align-middle">
                                              {formatNumber(item.rate)}
                                            </td>
                                            <td className="py-1 text-center align-middle">
                                              {item.unit || 'Pcs'}
                                            </td>
                                            <td className="py-1 text-right tabular-nums align-middle">
                                              {item.disc_percent || 0}%
                                            </td>
                                            <td className="py-1 text-right tabular-nums align-middle">
                                              {item.tax_percent || 0}%
                                            </td>
                                            <td className="py-1 text-right font-semibold text-foreground tabular-nums align-middle">
                                              {formatNumber(item.amount)}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </td>
                                </tr>
                              )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pagination Footer */}
            {filteredVouchers.length > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-2.5 bg-card border border-border rounded-xl shadow-xs">
                <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                  <span>
                    {t('wb.showingRows')
                      .replace('{from}', String(showingFrom))
                      .replace('{to}', String(showingTo))
                      .replace('{total}', String(filteredVouchers.length))}
                  </span>
                  <div className="flex items-center gap-1.5 ml-2 border-l border-border pl-3">
                    <span className="text-[11px]">{t('wb.rowsPerPage')}:</span>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        onPageSizeChange(Number(e.target.value));
                        setCurrentPage(1);
                      }}
                      className="px-2 py-0.5 bg-background border border-border rounded-md text-xs tabular-nums text-foreground focus:outline-hidden cursor-pointer"
                    >
                      <option value={30}>30</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentPage((prev) => Math.max(1, prev - 1));
                      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    disabled={currentPage === 1}
                    className="p-1.5 rounded-md border border-border bg-background hover:bg-muted text-foreground disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    title={t('wb.previousPage')}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1)
                      .filter(
                        (p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1
                      )
                      .reduce((acc: (number | string)[], p, idx, arr) => {
                        if (idx > 0 && (p as number) - (arr[idx - 1] as number) > 1) {
                          acc.push('...');
                        }
                        acc.push(p);
                        return acc;
                      }, [])
                      .map((p, pIdx) =>
                        typeof p === 'number' ? (
                          <button
                            key={pIdx}
                            type="button"
                            onClick={() => {
                              setCurrentPage(p);
                              scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className={cn(
                              'w-7 h-7 text-xs font-semibold rounded-md flex items-center justify-center transition-colors cursor-pointer tabular-nums',
                              currentPage === p
                                ? 'bg-primary text-primary-foreground shadow-xs'
                                : 'hover:bg-muted text-muted-foreground hover:text-foreground'
                            )}
                          >
                            {p}
                          </button>
                        ) : (
                          <span key={pIdx} className="px-1 text-xs text-muted-foreground">
                            ...
                          </span>
                        )
                      )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setCurrentPage((prev) => Math.min(totalPages, prev + 1));
                      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    disabled={currentPage === totalPages}
                    className="p-1.5 rounded-md border border-border bg-background hover:bg-muted text-foreground disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    title={t('wb.nextPage')}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
