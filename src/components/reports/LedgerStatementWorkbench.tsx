import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  Download,
  Eye,
  FileSpreadsheet,
  Layout,
  Mail,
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

interface LedgerStatementWorkbenchProps {
  ledgers: any[];
  selectedLedger: string;
  ledgerSearch: string;
  onLedgerSearchChange: (val: string) => void;
  onSelectLedger: (ledger: any) => void;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  entries: any[];
  items: any[];
  users: any[];
  openingBalance: number;
  config: ReportConfig;
  loading: boolean;
  dateFormat: string;
  isModalOpen: boolean;
  onRefresh: () => void;
  onOpenConfig: () => void;
  onToggleStripeView: () => void;
  onOpenAdjustment: () => void;
  onOpenReportBuilder: () => void;
  onFullPageView: () => void;
  onPrint: () => void;
  onDownloadExcel: () => void;
  onDownloadCSV: () => void;
  onDownloadPDF: () => void;
  onEmailReport: () => void;
  onOpenVoucher: (voucherId: string) => void;
  onOpenContextMenu: (payload: {
    position: { x: number; y: number };
    voucher: any;
    particulars: string;
    amount: number;
    date: string;
  }) => void;
}

export const LedgerStatementWorkbench: React.FC<LedgerStatementWorkbenchProps> = ({
  ledgers,
  selectedLedger,
  ledgerSearch,
  onLedgerSearchChange,
  onSelectLedger,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  entries,
  items,
  users,
  openingBalance,
  config,
  loading,
  dateFormat,
  isModalOpen,
  onRefresh,
  onOpenConfig,
  onToggleStripeView,
  onOpenAdjustment,
  onOpenReportBuilder,
  onFullPageView,
  onPrint,
  onDownloadExcel,
  onDownloadCSV,
  onDownloadPDF,
  onEmailReport,
  onOpenVoucher,
  onOpenContextMenu,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const ledgerInputRef = useRef<HTMLInputElement>(null);
  const filterInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const ledgerDropdownRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);

  const [showLedgerList, setShowLedgerList] = useState(false);
  const [ledgerActiveIdx, setLedgerActiveIdx] = useState(-1);
  const [localFilter, setLocalFilter] = useState('');
  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const filteredLedgers = useMemo(() => {
    const q = (ledgerSearch || '').trim().toLowerCase();
    if (!q) return ledgers.slice(0, 60);
    return ledgers.filter((l) => (l.name || '').toLowerCase().includes(q));
  }, [ledgers, ledgerSearch]);

  // Precompute running balance from full chronological entries before optional local filter
  const entriesWithBalance = useMemo(() => {
    let bal = openingBalance;
    return entries.map((e) => {
      bal += Number(e.debit || 0) - Number(e.credit || 0);
      return {
        ...e,
        runningBalance: bal,
      };
    });
  }, [entries, openingBalance]);

  const visibleEntries = useMemo(() => {
    const q = localFilter.trim().toLowerCase();
    if (!q) return entriesWithBalance;
    return entriesWithBalance.filter((e) => {
      const particulars = (e.particulars || '').toLowerCase();
      const vType = (e.vouchers?.v_type || '').toLowerCase();
      const refNo = formatVoucherNo(
        e.vouchers?.v_no || e.vouchers?.ref_no || e.vouchers?.reference_no || ''
      ).toLowerCase();
      const serial = String(e.vouchers?.serial_no || e.vouchers?.auto_serial_no || '').toLowerCase();
      const narration = (e.vouchers?.narration || '').toLowerCase();
      return (
        particulars.includes(q) ||
        vType.includes(q) ||
        refNo.includes(q) ||
        serial.includes(q) ||
        narration.includes(q)
      );
    });
  }, [entriesWithBalance, localFilter]);

  const totalDebit = useMemo(
    () => entries.reduce((sum, e) => sum + Number(e.debit || 0), 0),
    [entries]
  );
  const totalCredit = useMemo(
    () => entries.reduce((sum, e) => sum + Number(e.credit || 0), 0),
    [entries]
  );
  const displayTotalDebit = totalDebit + (openingBalance > 0 ? openingBalance : 0);
  const displayTotalCredit = totalCredit + (openingBalance < 0 ? Math.abs(openingBalance) : 0);

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isModalOpen || (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && visibleEntries.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [hasNavigated, isModalOpen, visibleEntries.length]
  );

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [selectedLedger, startDate, endDate, localFilter]);

  useEffect(() => {
    if (!hasNavigated) return;
    rowRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' });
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
    if (!showLedgerList) return;
    const handleOutside = (e: MouseEvent) => {
      if (ledgerDropdownRef.current && !ledgerDropdownRef.current.contains(e.target as Node)) {
        setShowLedgerList(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showLedgerList]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isModalOpen || (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"], [data-segmented-date="true"]')) {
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
        filterInputRef.current?.focus();
        filterInputRef.current?.select();
        return;
      }

      if (e.key === 'Escape') {
        if (openMenu) {
          e.preventDefault();
          setOpenMenu(null);
          return;
        }
        if (showLedgerList) {
          e.preventDefault();
          setShowLedgerList(false);
          return;
        }
        if (localFilter) {
          e.preventDefault();
          setLocalFilter('');
          setSelectedIndex(0);
          setHasNavigated(false);
          filterInputRef.current?.focus();
          return;
        }
        if (hasNavigated || document.activeElement === filterInputRef.current) {
          setHasNavigated(false);
          filterInputRef.current?.blur();
        }
        return;
      }

      if (showLedgerList || visibleEntries.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < visibleEntries.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : visibleEntries.length - 1));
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
        const selected = visibleEntries[selectedIndex];
        if (selected?.id) {
          e.preventDefault();
          onOpenVoucher(selected.id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    hasNavigated,
    isModalOpen,
    localFilter,
    onOpenConfig,
    onOpenVoucher,
    openMenu,
    selectedIndex,
    showLedgerList,
    visibleEntries,
  ]);

  const handleLedgerInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showLedgerList) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setShowLedgerList(true);
        return;
      }
      handleToolbarEnter(e);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setLedgerActiveIdx((prev) => (prev + 1 >= filteredLedgers.length ? 0 : prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setLedgerActiveIdx((prev) => (prev - 1 < 0 ? filteredLedgers.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      if (ledgerActiveIdx >= 0 && ledgerActiveIdx < filteredLedgers.length) {
        e.preventDefault();
        onSelectLedger(filteredLedgers[ledgerActiveIdx]);
        setShowLedgerList(false);
        setLedgerActiveIdx(-1);
      } else if (filteredLedgers.length > 0 && !selectedLedger) {
        e.preventDefault();
        onSelectLedger(filteredLedgers[0]);
        setShowLedgerList(false);
        setLedgerActiveIdx(-1);
      } else {
        setShowLedgerList(false);
        handleToolbarEnter(e);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowLedgerList(false);
    }
  };

  let rowCounter = 1;

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col h-full flex-1 min-h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Sticky Workbench Toolbar */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          {/* Ledger Selector + Dates + Entry Quick Filter */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            {/* Searchable Ledger Combobox */}
            <div className="relative min-w-[210px] sm:w-64 shrink-0" ref={ledgerDropdownRef}>
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={ledgerInputRef}
                type="text"
                value={ledgerSearch || ''}
                onFocus={() => setShowLedgerList(true)}
                onChange={(e) => {
                  const val = e.target.value;
                  onLedgerSearchChange(val);
                  setShowLedgerList(true);
                  setLedgerActiveIdx(-1);
                }}
                onKeyDown={handleLedgerInputKeyDown}
                placeholder={t('ledgerWb.searchLedgerPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs font-medium text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              {ledgerSearch && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    onLedgerSearchChange('');
                    setShowLedgerList(true);
                    ledgerInputRef.current?.focus();
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                  title={t('wb.clearFilter')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {showLedgerList && (
                <div className="absolute left-0 right-0 mt-1.5 bg-card border border-border rounded-xl shadow-xl max-h-64 overflow-y-auto z-50">
                  {filteredLedgers.length > 0 ? (
                    filteredLedgers.map((l, idx) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => {
                          onSelectLedger(l);
                          setShowLedgerList(false);
                          setLedgerActiveIdx(-1);
                        }}
                        onMouseEnter={() => setLedgerActiveIdx(idx)}
                        className={cn(
                          'w-full text-left px-3 py-2 text-xs border-b border-border/40 last:border-none transition-colors flex items-center justify-between gap-2 cursor-pointer',
                          ledgerActiveIdx === idx || selectedLedger === l.id
                            ? 'bg-primary/10 text-primary font-semibold'
                            : 'text-foreground hover:bg-muted/60'
                        )}
                      >
                        <span className="truncate">{l.name}</span>
                        {l.group_name && (
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            {l.group_name}
                          </span>
                        )}
                      </button>
                    ))
                  ) : (
                    <div className="px-3 py-2.5 text-xs text-muted-foreground">
                      {t('ledgerWb.noMatchingLedgers')}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="w-[126px] shrink-0">
              <DateInput
                value={startDate}
                onChange={onStartDateChange}
                fieldSize="semi-compact"
                ariaLabel={t('common.from')}
                onKeyDown={(e) => handleToolbarEnter(e)}
              />
            </div>

            <span className="text-[10px] font-bold uppercase text-muted-foreground shrink-0">
              {t('common.to')}
            </span>

            <div className="w-[126px] shrink-0">
              <DateInput
                value={endDate}
                onChange={onEndDateChange}
                fieldSize="semi-compact"
                ariaLabel={t('common.to')}
                onKeyDown={(e) => handleToolbarEnter(e)}
              />
            </div>

            {/* Entry quick filter */}
            <div className="relative flex-1 min-w-[150px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={filterInputRef}
                type="text"
                value={localFilter}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  setHasNavigated(false);
                  setLocalFilter(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('ledgerWb.quickFilterPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {localFilter ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      setLocalFilter('');
                      filterInputRef.current?.focus();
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
                disabled={loading || !selectedLedger}
                className="h-8 px-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-colors text-[11px] font-semibold flex items-center gap-1 disabled:opacity-45 cursor-pointer whitespace-nowrap"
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
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onDownloadCSV();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('ledgerWb.exportCsv')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Configure Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'configure' ? null : 'configure'))}
                className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'configure'}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
                <span>{t('wb.configureMenu')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>

              {openMenu === 'configure' && (
                <div className="absolute right-0 mt-1.5 w-60 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={onToggleStripeView}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('wb.stripeView')}</span>
                    <span
                      className={cn(
                        'text-[10px] tracking-wide',
                        config.enableStripeView
                          ? 'px-1.5 py-0.5 rounded font-bold bg-emerald-600 text-white'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {config.enableStripeView ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>

                  <div className="my-1 border-t border-border/70" />

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenConfig();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span>{t('wb.f12Settings')}</span>
                    <kbd className="text-[10px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border">
                      F12
                    </kbd>
                  </button>
                </div>
              )}
            </div>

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
                <div className="absolute right-0 mt-1.5 w-52 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRefresh();
                    }}
                    disabled={loading || !selectedLedger}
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
                    disabled={loading || !selectedLedger}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.fullPageView')}</span>
                  </button>

                  <div className="my-1 border-t border-border/70" />

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenAdjustment();
                    }}
                    disabled={!selectedLedger}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    <Calculator className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{t('ledgerWb.adjust')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenReportBuilder();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Layout className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{t('ledgerWb.designReport')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Data Container */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-4 lg:p-5 scroll-smooth">
        {selectedLedger && loading ? (
          <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
            <SkeletonLoader type="table" pageKey="ledgers" isFullPage={false} />
          </div>
        ) : (
          <div id="ledger-report" className="bg-card border border-border rounded-xl overflow-hidden shadow-xs flex flex-col min-h-full">
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left text-xs min-w-[740px] border-separate border-spacing-0">
                <thead className="sticky top-0 z-20 bg-muted/90 dark:bg-card/95 backdrop-blur-md shadow-xs">
                  <tr className="border-b border-border text-[10px] text-muted-foreground uppercase tracking-wider">
                    <th className="px-4 py-2.5 font-bold border-b border-border align-middle w-[110px]">
                      {t('common.date')}
                    </th>
                    <th className="px-4 py-2.5 font-bold border-b border-border align-middle">
                      {t('ledger.particulars')}
                    </th>
                    <th className="px-4 py-2.5 font-bold border-b border-border align-middle">
                      {t('ledger.vchType')}
                    </th>
                    <th className="px-4 py-2.5 font-bold border-b border-border align-middle">
                      {t('ledgerWb.refNo')}
                    </th>
                    <th className="px-4 py-2.5 font-bold border-b border-border align-middle">
                      {t('ledgerWb.serialNo')}
                    </th>
                    <th className="px-4 py-2.5 font-bold text-right border-b border-border text-emerald-700 dark:text-emerald-400 align-middle">
                      {t('reports.debit')}
                    </th>
                    <th className="px-4 py-2.5 font-bold text-right border-b border-border text-rose-700 dark:text-rose-400 align-middle">
                      {t('reports.credit')}
                    </th>
                    {config.showRunningBalance && (
                      <th className="px-4 py-2.5 font-bold text-right border-b border-border align-middle">
                        {t('ledger.runningBalance')}
                      </th>
                    )}
                  </tr>
                </thead>

                <tbody className="divide-y divide-border/50 text-foreground">
                  {!selectedLedger ? (
                    <tr>
                      <td
                        colSpan={config.showRunningBalance ? 8 : 7}
                        className="px-6 py-16 text-center text-muted-foreground align-middle"
                      >
                        {t('ledger.selectToView')}
                      </td>
                    </tr>
                  ) : (
                    <>
                      {/* Opening Balance Row */}
                      {(() => {
                        rowCounter++;
                        return (
                          <tr className="bg-muted/25 font-bold italic">
                            <td className="px-4 py-2.5 align-middle whitespace-nowrap tabular-nums">
                              {formatReportDate(startDate, dateFormat)}
                            </td>
                            <td className="px-4 py-2.5 align-middle">{t('ledger.openingBalance')}</td>
                            <td className="px-4 py-2.5 align-middle" />
                            <td className="px-4 py-2.5 align-middle" />
                            <td className="px-4 py-2.5 align-middle" />
                            <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400 align-middle">
                              {openingBalance > 0 ? formatNumber(openingBalance) : ''}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-rose-700 dark:text-rose-400 align-middle">
                              {openingBalance < 0 ? formatNumber(Math.abs(openingBalance)) : ''}
                            </td>
                            {config.showRunningBalance && <td className="px-4 py-2.5 align-middle" />}
                          </tr>
                        );
                      })()}

                      {visibleEntries.length === 0 ? (
                        <tr>
                          <td
                            colSpan={config.showRunningBalance ? 8 : 7}
                            className="px-6 py-12 text-center text-muted-foreground italic align-middle"
                          >
                            {t('ledger.noTransactions')}
                          </td>
                        </tr>
                      ) : (
                        visibleEntries.map((e, idx) => {
                          const isSelected = hasNavigated && selectedIndex === idx;
                          const mainStripe = config.enableStripeView && idx % 2 !== 0;
                          rowCounter++;
                          const currentBalance = e.runningBalance;

                          return (
                            <React.Fragment key={e.id}>
                              <tr
                                ref={(el) => {
                                  rowRefs.current[idx] = el;
                                }}
                                onMouseEnter={() => setSelectedIndex(idx)}
                                onClick={() => onOpenVoucher(e.id)}
                                onContextMenu={(ev) => {
                                  ev.preventDefault();
                                  onOpenContextMenu({
                                    position: { x: ev.clientX, y: ev.clientY },
                                    voucher: e.vouchers || {
                                      id: e.id,
                                      v_type: e.vouchers?.v_type,
                                      total_amount: e.debit || e.credit || 0,
                                    },
                                    particulars: e.particulars,
                                    amount: e.debit || e.credit || 0,
                                    date: e.vouchers?.v_date,
                                  });
                                }}
                                className={cn(
                                  'transition-colors cursor-pointer group border-l-2 border-transparent hover:border-primary',
                                  isSelected
                                    ? 'bg-primary/10 hover:bg-primary/15'
                                    : mainStripe
                                    ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                    : 'hover:bg-muted/50'
                                )}
                              >
                                <td className="px-4 py-2.5 whitespace-nowrap tabular-nums align-middle">
                                  {formatReportDate(e.vouchers?.v_date, dateFormat)}
                                </td>
                                <td className="px-4 py-2.5 align-middle">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-foreground">{e.particulars}</span>
                                    <button
                                      type="button"
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        const rect = ev.currentTarget.getBoundingClientRect();
                                        onOpenContextMenu({
                                          position: { x: rect.left, y: rect.bottom + 4 },
                                          voucher: e.vouchers || {
                                            id: e.id,
                                            v_type: e.vouchers?.v_type,
                                            total_amount: e.debit || e.credit || 0,
                                          },
                                          particulars: e.particulars,
                                          amount: e.debit || e.credit || 0,
                                          date: e.vouchers?.v_date,
                                        });
                                      }}
                                      className="opacity-0 group-hover:opacity-100 p-1 hover:bg-muted rounded transition-all text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
                                      title={t('ledgerWb.actionsTooltip')}
                                    >
                                      <MoreVertical className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 uppercase text-[10px] font-semibold text-muted-foreground align-middle">
                                  {e.vouchers?.v_type}
                                </td>
                                <td className="px-4 py-2.5 text-[11px] tabular-nums align-middle">
                                  {formatVoucherNo(
                                    e.vouchers?.v_no || e.vouchers?.ref_no || e.vouchers?.reference_no
                                  )}
                                </td>
                                <td className="px-4 py-2.5 tabular-nums text-[11px] align-middle">
                                  {e.vouchers?.serial_no || e.vouchers?.auto_serial_no || '-'}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400 align-middle">
                                  {e.debit > 0 ? formatNumber(e.debit) : '-'}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular-nums text-rose-700 dark:text-rose-400 align-middle">
                                  {e.credit > 0 ? formatNumber(e.credit) : '-'}
                                </td>
                                {config.showRunningBalance && (
                                  <td className="px-4 py-2.5 text-right font-bold tabular-nums align-middle">
                                    <span
                                      className={cn(
                                        currentBalance >= 0
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : 'text-rose-700 dark:text-rose-400'
                                      )}
                                    >
                                      {formatNumber(Math.abs(currentBalance))}{' '}
                                      {currentBalance >= 0 ? 'Dr' : 'Cr'}
                                    </span>
                                  </td>
                                )}
                              </tr>

                              {config.format === 'Detailed' &&
                                e.vouchers?.inventory?.map((item: any, iIdx: number) => {
                                  rowCounter++;
                                  const unitLabel = item.unit || 'Pcs';
                                  const itemName =
                                    items.find((i) => i.id === item.item_id)?.name || item.item_name;
                                  return (
                                    <tr key={`inv-${idx}-${iIdx}`} className="bg-muted/15 text-[11px]">
                                      <td className="align-middle" />
                                      <td className="px-4 py-1.5 pl-8 align-middle">
                                        <div className="flex flex-col">
                                          <div className="flex justify-between items-center gap-4">
                                            <span className="font-medium text-foreground/90">
                                              {itemName}
                                            </span>
                                            <span className="text-[10px] text-muted-foreground tabular-nums whitespace-nowrap">
                                              {formatQuantity(item.qty, unitLabel)} {unitLabel}
                                            </span>
                                          </div>
                                          {config.showStockDescriptions && item.description && (
                                            <span className="text-[10px] italic text-muted-foreground">
                                              {item.description}
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                      <td className="align-middle" />
                                      <td className="align-middle" />
                                      <td className="align-middle" />
                                      <td className="px-4 py-1.5 text-right tabular-nums text-muted-foreground italic align-middle">
                                        {formatNumber(item.rate)}
                                      </td>
                                      <td className="px-4 py-1.5 text-right tabular-nums align-middle">
                                        {formatNumber(
                                          item.amount ??
                                            Number(item.qty || 0) * Number(item.rate || 0)
                                        )}
                                      </td>
                                      {config.showRunningBalance && <td className="align-middle" />}
                                    </tr>
                                  );
                                })}

                              {config.showNarration && e.vouchers?.narration && (
                                <tr className="bg-muted/10">
                                  <td className="align-middle" />
                                  <td
                                    colSpan={config.showRunningBalance ? 7 : 6}
                                    className="px-4 py-1.5 pl-8 italic text-[11px] text-muted-foreground align-middle"
                                  >
                                    {e.vouchers.narration}
                                  </td>
                                </tr>
                              )}

                              {config.showEnteredBy && (
                                <tr className="bg-muted/10">
                                  <td className="align-middle" />
                                  <td
                                    colSpan={config.showRunningBalance ? 7 : 6}
                                    className="px-4 py-1 pl-12 uppercase text-[9px] text-muted-foreground align-middle"
                                  >
                                    {t('ledgerWb.byUser')}:{' '}
                                    {users.find((u) => u.uid === e.vouchers?.createdBy)?.displayName ||
                                      t('ledgerWb.systemUser')}
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })
                      )}
                    </>
                  )}
                </tbody>

                {selectedLedger && (
                  <tfoot className="sticky bottom-0 z-20 bg-muted/85 dark:bg-card/95 backdrop-blur-md border-t-2 border-border font-bold">
                    <tr>
                      <td className="px-4 py-3 align-middle" />
                      <td className="px-4 py-3 uppercase tracking-wider text-[11px] align-middle">
                        {t('common.grandTotal')}
                      </td>
                      <td className="px-4 py-3 align-middle" />
                      <td className="px-4 py-3 align-middle" />
                      <td className="px-4 py-3 align-middle" />
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400 align-middle">
                        {displayTotalDebit > 0 ? formatNumber(displayTotalDebit) : ''}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-rose-700 dark:text-rose-400 align-middle">
                        {displayTotalCredit > 0 ? formatNumber(displayTotalCredit) : ''}
                      </td>
                      {config.showRunningBalance && <td className="px-4 py-3 align-middle" />}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
