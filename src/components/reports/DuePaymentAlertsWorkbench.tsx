import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Mail,
  MessageSquare,
  Phone,
  Printer,
  RotateCw,
  Search,
  Settings2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn, formatCurrency } from '../../lib/utils';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

export interface DueCustomerRow {
  id: string;
  name: string;
  group_name: string;
  phone: string;
  email: string;
  address?: string;
  due_amount: number;
  credit_limit?: number;
  last_invoice_date?: string;
  days_overdue: number;
  urgency: 'low' | 'medium' | 'critical';
  party_type: 'receivable' | 'payable';
  age_basis?: 'due_date' | 'invoice' | 'opening' | 'current';
}

interface DuePaymentAlertsWorkbenchProps {
  loading: boolean;
  searchTerm: string;
  onSearchTermChange: (val: string) => void;
  partyTypeFilter: 'receivable' | 'payable' | 'all';
  onPartyTypeFilterChange: (val: 'receivable' | 'payable' | 'all') => void;
  ageFilter: 'all' | 'critical' | 'medium' | 'low';
  onAgeFilterChange: (val: 'all' | 'critical' | 'medium' | 'low') => void;
  contactFilter: 'all' | 'has_phone' | 'has_email';
  onContactFilterChange: (val: 'all' | 'has_phone' | 'has_email') => void;
  statusFilter: 'all' | 'pending' | 'done';
  onStatusFilterChange: (val: 'all' | 'pending' | 'done') => void;
  filteredCustomers: DueCustomerRow[];
  followedUpIds: Record<string, boolean>;
  stripeView: boolean;
  onToggleStripeView: () => void;
  onToggleFollowUp: (id: string) => void;
  onOpenWhatsApp: (customer: DueCustomerRow) => void;
  onOpenSms: (customer: DueCustomerRow) => void;
  onSendEmail: (customer: DueCustomerRow) => void;
  onOpenNotice: (customer: DueCustomerRow) => void;
  onOpenLedger: (ledgerId: string) => void;
  onOpenTemplates: () => void;
  onPrint: () => void;
  onExportCSV: () => void;
  onRefresh: () => void;
  isModalOpen: boolean;
}

export const DuePaymentAlertsWorkbench: React.FC<DuePaymentAlertsWorkbenchProps> = ({
  loading,
  searchTerm,
  onSearchTermChange,
  partyTypeFilter,
  onPartyTypeFilterChange,
  ageFilter,
  onAgeFilterChange,
  contactFilter,
  onContactFilterChange,
  statusFilter,
  onStatusFilterChange,
  filteredCustomers,
  followedUpIds,
  stripeView,
  onToggleStripeView,
  onToggleFollowUp,
  onOpenWhatsApp,
  onOpenSms,
  onSendEmail,
  onOpenNotice,
  onOpenLedger,
  onOpenTemplates,
  onPrint,
  onExportCSV,
  onRefresh,
  isModalOpen,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);

  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const visibleTotals = filteredCustomers.reduce(
    (acc, c) => {
      if (c.party_type === 'payable') acc.payable += c.due_amount;
      else acc.receivable += c.due_amount;
      return acc;
    },
    { receivable: 0, payable: 0 }
  );

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isModalOpen || (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && filteredCustomers.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [filteredCustomers.length, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [searchTerm, partyTypeFilter, ageFilter, contactFilter, statusFilter]);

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
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isModalOpen || (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"], [data-segmented-date="true"]')) {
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
          onSearchTermChange('');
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

      if (filteredCustomers.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < filteredCustomers.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredCustomers.length - 1));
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
        const selected = filteredCustomers[selectedIndex];
        if (selected?.id) {
          e.preventDefault();
          onOpenNotice(selected);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredCustomers, hasNavigated, isModalOpen, onOpenNotice, onSearchTermChange, openMenu, searchTerm, selectedIndex]);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col h-full flex-1 min-h-0 bg-background text-foreground select-none overflow-hidden"
    >
      {/* Permanent Single-Line Sticky Workbench Toolbar */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          {/* Search + Party Type + Age + Contact + Status */}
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
                  onSearchTermChange(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('dueWb.searchPlaceholder')}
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

            <div className="relative w-36 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={partyTypeFilter}
                onChange={(e) =>
                  onPartyTypeFilterChange(e.target.value as 'receivable' | 'payable' | 'all')
                }
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('dueWb.typeAll')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="receivable">{t('dueWb.typeReceivable')}</option>
                <option value="payable">{t('dueWb.typePayable')}</option>
                <option value="all">{t('dueWb.typeAll')}</option>
              </select>
            </div>

            <select
              value={ageFilter}
              onChange={(e) =>
                onAgeFilterChange(e.target.value as 'all' | 'critical' | 'medium' | 'low')
              }
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('dueWb.ageAll')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="all">{t('dueWb.ageAll')}</option>
              <option value="critical">{t('dueWb.ageCritical')}</option>
              <option value="medium">{t('dueWb.ageMedium')}</option>
              <option value="low">{t('dueWb.ageLow')}</option>
            </select>

            <select
              value={contactFilter}
              onChange={(e) =>
                onContactFilterChange(e.target.value as 'all' | 'has_phone' | 'has_email')
              }
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('dueWb.contactAll')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0 hidden md:block"
            >
              <option value="all">{t('dueWb.contactAll')}</option>
              <option value="has_phone">{t('dueWb.contactPhone')}</option>
              <option value="has_email">{t('dueWb.contactEmail')}</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value as 'all' | 'pending' | 'done')}
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('dueWb.statusAll')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="all">{t('dueWb.statusAll')}</option>
              <option value="pending">{t('dueWb.statusPending')}</option>
              <option value="done">{t('dueWb.statusDone')}</option>
            </select>
          </div>

          {/* Grouped Controls: Export, Configure, Actions */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
            {/* Export Dropdown */}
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
                <div className="absolute right-0 mt-1.5 w-52 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onPrint();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('dueWb.printReport')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onExportCSV();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('dueWb.exportCsv')}</span>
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
                        stripeView
                          ? 'px-1.5 py-0.5 rounded font-bold bg-highlight text-highlight-foreground'
                          : 'font-normal text-muted-foreground'
                      )}
                    >
                      {stripeView ? t('wb.on') : t('wb.off')}
                    </span>
                  </button>
                  <div className="my-1 border-t border-border/70" />
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenTemplates();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Settings2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('dueWb.templateConfig')}</span>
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
                      onSearchTermChange('');
                      onAgeFilterChange('all');
                      onContactFilterChange('all');
                      onStatusFilterChange('all');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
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

      {/* Full-Height Data Container */}
      <div className="flex-1 min-h-0 p-4 lg:p-5 flex flex-col overflow-hidden" id="due-payment-statement-table">
        {loading ? (
          <div className="flex-1 min-h-0 bg-card border border-border rounded-xl p-4 shadow-xs overflow-auto">
            <SkeletonLoader rows={8} />
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center py-20 text-center border border-dashed border-border rounded-xl space-y-2.5 bg-card">
            <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500/60 print:hidden" />
            <p className="text-sm font-bold text-foreground">{t('dueWb.emptyTitle')}</p>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {t('dueWb.emptyHint')}
            </p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 border border-border rounded-xl bg-card overflow-hidden shadow-xs flex flex-col">
            <div className="flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left text-xs border-separate border-spacing-0 min-w-[820px]">
                <thead className="sticky top-0 bg-muted/90 dark:bg-card/95 backdrop-blur-md z-10 border-b border-border uppercase font-bold tracking-wider text-[10px] text-muted-foreground shadow-xs">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-12 border-b border-border align-middle">
                      #
                    </th>
                    <th className="px-3 py-2.5 border-b border-border align-middle">
                      {t('dueWb.colParty')}
                    </th>
                    <th className="px-3 py-2.5 border-b border-border align-middle">
                      {t('dueWb.colContact')}
                    </th>
                    <th className="px-3 py-2.5 text-right border-b border-border align-middle">
                      {t('dueWb.colDueAmount')}
                    </th>
                    <th className="px-3 py-2.5 text-center border-b border-border align-middle">
                      {t('dueWb.colOverdueAge')}
                    </th>
                    <th className="px-3 py-2.5 text-center border-b border-border align-middle">
                      {t('dueWb.colStatus')}
                    </th>
                    <th className="px-3 py-2.5 text-center w-44 border-b border-border align-middle print:hidden">
                      {t('dueWb.colDispatch')}
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-border/50 font-medium">
                  {filteredCustomers.map((cust, idx) => {
                    const isFollowedUp = !!followedUpIds[cust.id];
                    const isSelected = hasNavigated && selectedIndex === idx;
                    const isStripe = stripeView && idx % 2 !== 0;

                    return (
                      <tr
                        key={cust.id}
                        ref={(el) => {
                          rowRefs.current[idx] = el;
                        }}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        className={cn(
                          'transition-colors',
                          isSelected
                            ? 'bg-primary/10 hover:bg-primary/15'
                            : isFollowedUp
                            ? 'bg-emerald-500/5 hover:bg-emerald-500/10'
                            : isStripe
                            ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                            : 'hover:bg-muted/40'
                        )}
                      >
                        <td className="px-3 py-2.5 text-center font-mono text-muted-foreground text-[11px] align-middle">
                          {idx + 1}
                        </td>

                        <td
                          className="px-3 py-2.5 align-middle cursor-pointer"
                          onClick={() => onOpenLedger(cust.id)}
                        >
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <span className="hover:text-primary transition-colors">{cust.name}</span>
                            {cust.days_overdue > 30 && (
                              <AlertTriangle className="w-3 h-3 text-rose-600 dark:text-rose-400 shrink-0 print:hidden" />
                            )}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {cust.group_name}
                            {cust.address ? ` • ${cust.address}` : ''}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 align-middle">
                          <div className="space-y-0.5">
                            {cust.phone ? (
                              <div className="flex items-center gap-1 text-[11px] font-mono text-foreground">
                                <Phone className="w-3 h-3 text-emerald-600 shrink-0 print:hidden" />
                                <span>{cust.phone}</span>
                              </div>
                            ) : (
                              <span className="text-[10px] text-muted-foreground italic">
                                {t('dueWb.noPhone')}
                              </span>
                            )}
                            {cust.email && (
                              <div className="flex items-center gap-1 text-[10px] text-muted-foreground truncate max-w-[180px]">
                                <Mail className="w-2.5 h-2.5 shrink-0 print:hidden" />
                                <span>{cust.email}</span>
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 text-right align-middle">
                          <div
                            className={cn(
                              'font-extrabold font-mono text-xs tabular-nums',
                              cust.party_type === 'payable'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                            )}
                          >
                            {formatCurrency(cust.due_amount)}{' '}
                            <span className="text-[10px] font-bold">
                              {cust.party_type === 'payable' ? 'Cr' : 'Dr'}
                            </span>
                          </div>
                          {cust.last_invoice_date && (
                            <div className="text-[10px] text-muted-foreground tabular-nums">
                              {t('dueWb.invPrefix')}: {cust.last_invoice_date}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-2.5 text-center align-middle">
                          <span
                            className={cn(
                              'text-[11px] font-bold tabular-nums',
                              cust.urgency === 'critical'
                                ? 'text-rose-600 dark:text-rose-400'
                                : cust.urgency === 'medium'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-muted-foreground'
                            )}
                          >
                            {cust.days_overdue === 0
                              ? t('dueWb.currentTag')
                              : `${cust.days_overdue} ${t('dueWb.daysUnit')}`}
                            {cust.urgency === 'critical' ? ` (${t('dueWb.urgentTag')})` : ''}
                          </span>
                        </td>

                        <td className="px-3 py-2.5 text-center align-middle">
                          <button
                            type="button"
                            onClick={() => onToggleFollowUp(cust.id)}
                            className={cn(
                              'inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-bold transition-colors cursor-pointer print:hidden',
                              isFollowedUp
                                ? 'bg-emerald-600 text-white'
                                : 'bg-muted text-muted-foreground hover:bg-muted/80'
                            )}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{isFollowedUp ? t('dueWb.sent') : t('dueWb.pending')}</span>
                          </button>
                          <span className="hidden print:inline text-[10px] font-bold">
                            {isFollowedUp ? t('dueWb.sent') : t('dueWb.pending')}
                          </span>
                        </td>

                        <td className="px-3 py-2.5 text-center align-middle print:hidden">
                          <div className="flex items-center justify-center gap-1.5 print:hidden">
                            <button
                              type="button"
                              onClick={() => onOpenWhatsApp(cust)}
                              className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer print:hidden"
                              title={t('dueWb.sendWhatsapp')}
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onOpenSms(cust)}
                              className="p-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer print:hidden"
                              title={t('dueWb.sendSms')}
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onSendEmail(cust)}
                              disabled={!cust.email}
                              className={cn(
                                'p-1.5 rounded-lg transition-colors cursor-pointer print:hidden',
                                cust.email
                                  ? 'bg-secondary text-secondary-foreground hover:bg-secondary/90'
                                  : 'bg-muted text-muted-foreground/40 cursor-not-allowed'
                              )}
                              title={t('dueWb.sendEmail')}
                            >
                              <Mail className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onOpenNotice(cust)}
                              className="p-1.5 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer print:hidden"
                              title={t('dueWb.noticeTitle')}
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>

              </table>
            </div>

            <div className="flex-none mt-auto px-4 py-3 border-t-2 border-border bg-muted/85 dark:bg-card/95 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 font-bold text-xs">
              <span className="text-[11px] uppercase tracking-wider text-foreground">
                {t('dueWb.dueParties')}: {filteredCustomers.length}
              </span>
              <div className="flex flex-wrap items-center justify-end gap-4 font-mono tabular-nums">
                {visibleTotals.receivable > 0 && (
                  <span className="text-rose-600 dark:text-rose-400">
                    {t('dueWb.totalReceivable')}: {formatCurrency(visibleTotals.receivable)}
                  </span>
                )}
                {visibleTotals.payable > 0 && (
                  <span className="text-amber-600 dark:text-amber-400">
                    {t('dueWb.totalPayable')}: {formatCurrency(visibleTotals.payable)}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
