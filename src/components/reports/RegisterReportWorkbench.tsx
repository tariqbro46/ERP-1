import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  Mail,
  MoreVertical,
  Printer,
  RotateCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatCurrency, formatNumber, formatVoucherNo } from '../../lib/utils';
import { formatDate as formatReportDate } from '../../utils/dateUtils';
import { DateInput } from '../DateInput';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

interface RegisterReportWorkbenchProps {
  type: string;
  loading: boolean;
  vouchers: any[];
  searchTerm: string;
  onSearchTermChange: (val: string) => void;
  fromDate: string;
  toDate: string;
  onFromDateChange: (val: string) => void;
  onToDateChange: (val: string) => void;
  totalAmount: number;
  dateFormat: string;
  stripeView: boolean;
  onToggleStripeView: () => void;
  getCounterpartyName: (v: any) => string;
  onOpenVoucher: (voucherId: string) => void;
  onContextMenu: (e: React.MouseEvent, v: any) => void;
  onActionButtonClick: (e: React.MouseEvent<HTMLButtonElement>, v: any) => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const RegisterReportWorkbench: React.FC<RegisterReportWorkbenchProps> = ({
  type,
  loading,
  vouchers,
  searchTerm,
  onSearchTermChange,
  fromDate,
  toDate,
  onFromDateChange,
  onToDateChange,
  totalAmount,
  dateFormat,
  stripeView,
  onToggleStripeView,
  getCounterpartyName,
  onOpenVoucher,
  onContextMenu,
  onActionButtonClick,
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

  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const handleToolbarEnter = useCallback((e: React.KeyboardEvent<HTMLElement>, allowSelect = false) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) return;
    if (allowSelect && hasNavigated && vouchers.length > 0) return;
    e.preventDefault();
    e.stopPropagation();
    advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
  }, [hasNavigated, vouchers.length]);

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
    if (activeIdx >= vouchers.length) {
      setActiveIdx(0);
    }
  }, [activeIdx, vouchers.length]);

  useEffect(() => {
    if (!hasNavigated) return;
    rowRefs.current[activeIdx]?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, hasNavigated]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"], [data-segmented-date="true"]')) return;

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

      if (vouchers.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setActiveIdx((prev) => (prev + 1 < vouchers.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setActiveIdx((prev) => (prev > 0 ? prev - 1 : vouchers.length - 1));
        return;
      }

      if (e.key === 'Enter' && !openMenu && tag !== 'BUTTON' && tag !== 'A' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        if (tag === 'INPUT' && !hasNavigated) return;
        const v = vouchers[activeIdx];
        if (v?.id) {
          e.preventDefault();
          onOpenVoucher(v.id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIdx, hasNavigated, onOpenVoucher, onSearchTermChange, openMenu, searchTerm, vouchers]);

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

            <div className="w-[126px] shrink-0">
              <DateInput
                value={fromDate}
                onChange={onFromDateChange}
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
                value={toDate}
                onChange={onToDateChange}
                fieldSize="semi-compact"
                ariaLabel={t('common.to')}
                onKeyDown={(e) => handleToolbarEnter(e)}
              />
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
                placeholder={t('regWb.searchPlaceholder')}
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
                    <span className={cn('text-[10px] tracking-wide', stripeView ? 'px-1.5 py-0.5 rounded font-bold bg-emerald-600 text-white' : 'text-muted-foreground')}>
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

      {/* Main Content: Sticky Summary Strip + Scrollable Table */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col gap-3 overflow-hidden">
        <div className="flex-none grid grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="bg-card border border-border rounded-xl px-4 py-2.5 flex items-center justify-between shadow-2xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('regWb.colVoucherType')}
            </span>
            <span className="text-xs font-bold text-foreground">{type}</span>
          </div>
          <div className="bg-card border border-border rounded-xl px-4 py-2.5 flex items-center justify-between shadow-2xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('regWb.totalVouchers')}
            </span>
            <span className="text-sm font-black font-mono tabular-nums text-foreground">
              {formatNumber(vouchers.length)}
            </span>
          </div>
          <div className="col-span-2 lg:col-span-1 bg-card border border-border rounded-xl px-4 py-2.5 flex items-center justify-between shadow-2xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('regWb.totalValue')}
            </span>
            <span className="text-sm font-black font-mono tabular-nums text-primary">
              {formatCurrency(totalAmount)}
            </span>
          </div>
        </div>

        <div id="register-report" className="flex-1 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden">
          {loading ? (
            <div className="p-4 flex-1 min-h-0 overflow-auto">
              <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-x-auto flex flex-col">
              <div className="flex-1 min-h-0 flex flex-col min-w-[760px]">
                <div className="flex-1 min-h-0 overflow-y-auto">
                  <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                    <colgroup>
                      <col className="w-[115px]" />
                      <col className="w-[130px]" />
                      <col className="w-[120px]" />
                      <col />
                      <col className="w-[135px]" />
                      <col className="w-[165px]" />
                    </colgroup>
                    <thead className="sticky top-0 z-20 bg-muted">
                      <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('regWb.colDate')}</th>
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('regWb.colRefNo')}</th>
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('regWb.colSerialNo')}</th>
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('regWb.colParticulars')}</th>
                        <th className="px-4 py-2.5 border-b border-border align-middle">{t('regWb.colVoucherType')}</th>
                        <th className="px-4 py-2.5 text-right border-b border-border align-middle">{t('regWb.colAmount')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 text-xs">
                      {vouchers.length > 0 ? (
                        vouchers.map((v, idx) => {
                          const isHighlighted = hasNavigated && activeIdx === idx;
                          const isStripe = stripeView && idx % 2 !== 0;
                          const counterparty = getCounterpartyName(v);
                          return (
                            <tr
                              key={v.id || idx}
                              ref={(el) => { rowRefs.current[idx] = el; }}
                              onClick={() => v.id && onOpenVoucher(v.id)}
                              onMouseEnter={() => setActiveIdx(idx)}
                              onContextMenu={(e) => onContextMenu(e, v)}
                              className={cn(
                                'transition-colors cursor-pointer group',
                                isHighlighted
                                  ? 'bg-primary/10'
                                  : isStripe
                                  ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                  : 'hover:bg-primary/5'
                              )}
                            >
                              <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap align-middle">
                                {formatReportDate(v.v_date, dateFormat)}
                              </td>
                              <td className="px-4 py-2.5 font-mono font-semibold text-foreground whitespace-nowrap truncate align-middle">
                                {formatVoucherNo(v.v_no || v.reference_no || '-')}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap truncate align-middle">
                                {v.serial_no || v.auto_serial_no || '-'}
                              </td>
                              <td className="px-4 py-2.5 align-middle">
                                <div className="font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                                  {counterparty}
                                </div>
                                {v.narration && (
                                  <div className="text-[11px] text-muted-foreground italic line-clamp-1 mt-0.5">
                                    {v.narration}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap truncate align-middle">
                                {v.v_type}
                              </td>
                              <td className="px-4 py-2.5 text-right font-bold tabular-nums text-foreground whitespace-nowrap align-middle">
                                <div className="flex items-center justify-end gap-2">
                                  <span>{formatCurrency(Number(v.total_amount) || 0)}</span>
                                  <button
                                    type="button"
                                    onClick={(ev) => onActionButtonClick(ev, v)}
                                    className="opacity-0 group-hover:opacity-100 p-1 hover:bg-muted rounded text-muted-foreground hover:text-foreground transition-opacity cursor-pointer"
                                    title={t('regWb.actionsTip')}
                                  >
                                    <MoreVertical className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={6} className="px-6 py-12 text-center text-xs text-muted-foreground align-middle">
                            {t('regWb.empty')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex-none mt-auto bg-muted border-t-2 border-border shadow-[0_-2px_6px_rgba(0,0,0,0.06)]">
                  <table className="w-full text-left border-separate border-spacing-0 table-fixed">
                    <colgroup>
                      <col className="w-[115px]" />
                      <col className="w-[130px]" />
                      <col className="w-[120px]" />
                      <col />
                      <col className="w-[135px]" />
                      <col className="w-[165px]" />
                    </colgroup>
                    <tfoot className="font-bold text-xs">
                      <tr>
                        <td colSpan={5} className="px-4 py-2.5 uppercase text-[11px] tracking-wider align-middle">
                          {t('common.total')} ({formatNumber(vouchers.length)} {t('regWb.vouchersCount')})
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-primary align-middle">
                          {formatCurrency(totalAmount)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
