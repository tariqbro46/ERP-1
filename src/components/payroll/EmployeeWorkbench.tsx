import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  ChevronDown,
  Download,
  Edit2,
  FileSpreadsheet,
  Filter,
  Mail,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { cn, formatNumber } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { SkeletonLoader } from '../SkeletonLoader';
import { advanceToolbarFocus, containVoucherTab } from '../voucher/types';

interface EmployeeWorkbenchProps {
  employees: any[];
  filteredEmployees: any[];
  departments: string[];
  loading: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: string;
  onStatusFilterChange: (status: string) => void;
  departmentFilter: string;
  onDepartmentFilterChange: (dept: string) => void;
  baseCurrencySymbol: string;
  onCreateNew: () => void;
  onEditEmployee: (emp: any) => void;
  onDeleteEmployee: (emp: any) => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onExportExcel: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onEmailReport: () => void;
  isModalOpen: boolean;
}

export const EmployeeWorkbench: React.FC<EmployeeWorkbenchProps> = ({
  employees,
  filteredEmployees,
  departments,
  loading,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  departmentFilter,
  onDepartmentFilterChange,
  baseCurrencySymbol,
  onCreateNew,
  onEditEmployee,
  onDeleteEmployee,
  onRefresh,
  onResetFilters,
  onExportExcel,
  onPrint,
  onDownloadPDF,
  onEmailReport,
  isModalOpen,
}) => {
  const { t } = useLanguage();
  const workbenchRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const desktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileRowRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [openMenu, setOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_employees') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_employees', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const exportDisabled = loading || filteredEmployees.length === 0;

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && filteredEmployees.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(toolbarRef.current || workbenchRef.current, e.currentTarget as HTMLElement);
    },
    [filteredEmployees.length, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [searchQuery, statusFilter, departmentFilter]);

  useEffect(() => {
    if (selectedIndex >= filteredEmployees.length && filteredEmployees.length > 0) {
      setSelectedIndex(0);
    }
  }, [filteredEmployees.length, selectedIndex]);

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
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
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
          onSearchChange('');
          setSelectedIndex(0);
          setHasNavigated(false);
          searchInputRef.current?.focus();
        } else if (hasNavigated || document.activeElement === searchInputRef.current) {
          setHasNavigated(false);
          searchInputRef.current?.blur();
        }
        return;
      }

      if (filteredEmployees.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < filteredEmployees.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredEmployees.length - 1));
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
        e.preventDefault();
        const emp = filteredEmployees[selectedIndex];
        if (emp) {
          onEditEmployee(emp);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    filteredEmployees,
    hasNavigated,
    isModalOpen,
    onEditEmployee,
    onSearchChange,
    openMenu,
    searchQuery,
    selectedIndex,
  ]);

  const getStatusLabel = (status: string) => {
    if (status === 'Inactive') return t('employee.inactive');
    if (status === 'On Leave') return t('employee.onLeave');
    if (status === 'Resigned') return t('employee.resigned');
    return t('employee.active');
  };

  const getStatusClass = (status: string) => {
    if (status === 'Active') return 'text-emerald-600 dark:text-emerald-400';
    if (status === 'On Leave') return 'text-amber-600 dark:text-amber-400';
    if (status === 'Resigned') return 'text-rose-600 dark:text-rose-400';
    return 'text-muted-foreground';
  };

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => {
        if (!isModalOpen) {
          containVoucherTab(e, workbenchRef.current);
        }
      }}
      className="h-[calc(100dvh-3.5rem)] bg-background text-foreground flex flex-col overflow-hidden"
    >
      {/* Fixed Single-Line Workbench Header */}
      <div
        ref={toolbarRef}
        className="shrink-0 z-30 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          {/* Search & Filters */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setHasNavigated(false)}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setHasNavigated(false);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('employee.searchPlaceholder')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-8 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {searchQuery ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      onSearchChange('');
                      searchInputRef.current?.focus();
                    }}
                    title={t('common.clear')}
                    aria-label={t('common.clear')}
                    className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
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

            <div className="relative w-36 xl:w-40 shrink-0">
              <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={statusFilter}
                onChange={(e) => onStatusFilterChange(e.target.value)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('employee.status')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="all">{t('employee.allStatuses')}</option>
                <option value="Active">{t('employee.active')}</option>
                <option value="Inactive">{t('employee.inactive')}</option>
                <option value="On Leave">{t('employee.onLeave')}</option>
                <option value="Resigned">{t('employee.resigned')}</option>
              </select>
            </div>

            <div className="relative w-36 xl:w-44 shrink-0">
              <Briefcase className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={departmentFilter}
                onChange={(e) => onDepartmentFilterChange(e.target.value)}
                onKeyDown={(e) => handleToolbarEnter(e)}
                aria-label={t('employee.department')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-5 text-xs text-foreground outline-none focus:border-primary appearance-none cursor-pointer truncate"
              >
                <option value="all">{t('employee.allDepartments')}</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Action Menus & Primary CTA */}
          <div
            className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0"
            ref={menuContainerRef}
          >
            {/* Export */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                disabled={exportDisabled}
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
                      onExportExcel();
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
                className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                aria-expanded={openMenu === 'configure'}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
                <span>{t('wb.configureMenu')}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </button>

              {openMenu === 'configure' && (
                <div className="absolute right-0 mt-1.5 w-52 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={toggleStripeView}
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
                <div className="absolute right-0 mt-1.5 w-52 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onRefresh();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.refresh')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onResetFilters();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Add Employee */}
            <button
              type="button"
              onClick={onCreateNew}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('employee.add')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Data Area */}
      <div className="flex-1 min-h-0 overflow-hidden p-4 lg:p-5 flex flex-col">
        {loading && employees.length === 0 ? (
          <div className="bg-card border border-border rounded-xl p-4">
            <SkeletonLoader type="table" pageKey="payroll" isFullPage={false} />
          </div>
        ) : filteredEmployees.length > 0 ? (
          <>
            {/* Desktop High-Density Table */}
            <div className="hidden md:flex flex-col flex-1 min-h-0 bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="flex-1 min-h-0 overflow-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-muted/95 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-12 align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[180px] align-middle">
                        {t('employee.name')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[140px] align-middle">
                        {t('employee.designation')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[130px] align-middle">
                        {t('employee.department')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[160px] align-middle">
                        {t('employee.colContact')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-28 align-middle">
                        {t('employee.joiningDate')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-32 align-middle">
                        {t('employee.salary')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-24 align-middle">
                        {t('employee.status')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-24 align-middle">
                        {t('alterWb.col.action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredEmployees.map((emp, idx) => {
                      const isSelected = hasNavigated && selectedIndex === idx;
                      const salaryValue = Number(emp.salary ?? emp.basicSalary ?? 0);
                      const status = String(emp.status || 'Active');

                      return (
                        <tr
                          key={emp.id}
                          ref={(el) => {
                            desktopRowRefs.current[idx] = el;
                          }}
                          onClick={() => {
                            setSelectedIndex(idx);
                            onEditEmployee(emp);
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
                          <td className="px-3 py-2.5 text-center text-xs font-medium text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <div className="flex items-center gap-2 min-w-0">
                              <User className="w-3.5 h-3.5 text-primary shrink-0" />
                              <span className="text-xs sm:text-sm font-semibold text-foreground truncate">
                                {emp.name}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-foreground align-middle">
                            <span className="line-clamp-1">{emp.designation || '—'}</span>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-muted-foreground align-middle">
                            <span className="line-clamp-1">{emp.department || '—'}</span>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-foreground align-middle">
                            {emp.phone || emp.email ? (
                              <div className="flex flex-col justify-center">
                                {emp.phone && (
                                  <span className="tabular-nums truncate">{emp.phone}</span>
                                )}
                                {emp.email && (
                                  <span className="text-[11px] text-muted-foreground truncate">
                                    {emp.email}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-xs text-muted-foreground tabular-nums align-middle whitespace-nowrap">
                            {emp.joining_date || '—'}
                          </td>
                          <td className="px-3 py-2.5 text-xs font-semibold text-foreground text-right tabular-nums align-middle whitespace-nowrap">
                            {salaryValue > 0 ? `${baseCurrencySymbol} ${formatNumber(salaryValue)}` : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-center align-middle whitespace-nowrap">
                            <span className={cn('text-xs font-semibold', getStatusClass(status))}>
                              {getStatusLabel(status)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEditEmployee(emp);
                                }}
                                title={t('common.edit')}
                                aria-label={`${t('common.edit')} ${emp.name}`}
                                className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteEmployee(emp);
                                }}
                                title={t('common.delete')}
                                aria-label={`${t('common.delete')} ${emp.name}`}
                                className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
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
              {filteredEmployees.map((emp, idx) => {
                const isSelected = hasNavigated && selectedIndex === idx;
                const salaryValue = Number(emp.salary ?? emp.basicSalary ?? 0);
                const status = String(emp.status || 'Active');

                return (
                  <div
                    key={emp.id}
                    ref={(el) => {
                      mobileRowRefs.current[idx] = el;
                    }}
                    className={cn(
                      'flex items-center justify-between gap-2 px-3.5 py-3 transition-colors',
                      isSelected
                        ? 'bg-primary/10'
                        : stripeView && idx % 2 !== 0
                        ? 'bg-foreground/[0.06] hover:bg-foreground/[0.10]'
                        : 'hover:bg-muted/40'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onEditEmployee(emp)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground truncate">
                          {emp.name}
                        </span>
                        <span className={cn('text-[11px] font-semibold shrink-0', getStatusClass(status))}>
                          {getStatusLabel(status)}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate mt-0.5 tabular-nums">
                        {[
                          emp.designation,
                          emp.department,
                          emp.phone,
                          salaryValue > 0 ? `${baseCurrencySymbol} ${formatNumber(salaryValue)}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditEmployee(emp)}
                        title={t('common.edit')}
                        aria-label={`${t('common.edit')} ${emp.name}`}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEmployee(emp)}
                        title={t('common.delete')}
                        aria-label={`${t('common.delete')} ${emp.name}`}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-3">
            <User className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
            <p className="text-sm font-semibold text-foreground">
              {employees.length === 0 ? t('employee.noEmployees') : t('employee.emptyFiltered')}
            </p>
            <div className="flex items-center justify-center gap-2">
              {(searchQuery || statusFilter !== 'all' || departmentFilter !== 'all') && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
                >
                  {t('wb.resetFilters')}
                </button>
              )}
              <button
                type="button"
                onClick={onCreateNew}
                className="px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('employee.add')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
