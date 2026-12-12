import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  Cpu,
  Download,
  Edit2,
  FileSpreadsheet,
  LayoutGrid,
  List,
  Mail,
  MapPin,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn } from '../../lib/utils';
import { MachineStatus, PrintType, PrintingMachine } from '../../types';
import { SkeletonLoader } from '../SkeletonLoader';
import { containVoucherTab } from '../voucher/types';
import { ProductionMachinesUiConfig } from './ProductionMachinesConfigModal';

const TOOLBAR_FOCUS_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ProductionMachinesWorkbenchProps {
  machines: PrintingMachine[];
  filteredMachines: PrintingMachine[];
  loading: boolean;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  statusFilter: MachineStatus | 'All';
  onStatusFilterChange: (val: MachineStatus | 'All') => void;
  typeFilter: PrintType | 'Both' | 'All';
  onTypeFilterChange: (val: PrintType | 'Both' | 'All') => void;
  viewMode: 'table' | 'cards';
  onViewModeChange: (mode: 'table' | 'cards') => void;
  uiConfig: ProductionMachinesUiConfig;
  isModalOpen: boolean;
  onOpenConfig: () => void;
  onAddMachine: () => void;
  onEditMachine: (machine: PrintingMachine) => void;
  onDeleteMachine: (id: string) => void;
  onEmployeeClick: (employeeId: string) => void;
  onRefresh: () => void;
  onResetFilters: () => void;
  onPrint: () => void;
  onDownloadPDF: () => void;
  onDownloadExcel: () => void;
  onEmailReport: () => void;
}

export const ProductionMachinesWorkbench: React.FC<ProductionMachinesWorkbenchProps> = ({
  machines,
  filteredMachines,
  loading,
  searchTerm,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  typeFilter,
  onTypeFilterChange,
  viewMode,
  onViewModeChange,
  uiConfig,
  isModalOpen,
  onOpenConfig,
  onAddMachine,
  onEditMachine,
  onDeleteMachine,
  onEmployeeClick,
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
  const rowRefs = useRef<(HTMLElement | null)[]>([]);

  const [openMenu, setOpenMenu] = useState<'export' | 'actions' | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const summary = useMemo(() => {
    let idle = 0;
    let busy = 0;
    let maintenance = 0;
    filteredMachines.forEach((m) => {
      if (m.status === 'Idle') idle += 1;
      else if (m.status === 'Busy') busy += 1;
      else if (m.status === 'Maintenance') maintenance += 1;
    });
    return {
      total: filteredMachines.length,
      idle,
      busy,
      maintenance,
    };
  }, [filteredMachines]);

  const advanceToolbarFocus = useCallback((currentEl: HTMLElement | null) => {
    const scope = toolbarRef.current || workbenchRef.current;
    if (!scope || !currentEl) return;

    const focusables = Array.from(scope.querySelectorAll<HTMLElement>(TOOLBAR_FOCUS_SELECTOR)).filter(
      (el) => {
        if (el.tabIndex < 0 || el.getAttribute('tabindex') === '-1') return false;
        if ((el as HTMLButtonElement).disabled) return false;
        if (el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
        if (el.getClientRects().length === 0) return false;
        return typeof window === 'undefined' || window.getComputedStyle(el).visibility !== 'hidden';
      }
    );

    const idx = focusables.indexOf(currentEl);
    if (idx === -1 || focusables.length === 0) return;
    const nextEl = focusables[(idx + 1) % focusables.length];
    nextEl?.focus();
    if (nextEl instanceof HTMLInputElement && nextEl.type === 'text') {
      nextEl.select();
    }
  }, []);

  const handleToolbarEnter = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, allowRowOpenWhenNavigated = false) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        isModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (allowRowOpenWhenNavigated && hasNavigated && filteredMachines.length > 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      advanceToolbarFocus(e.currentTarget as HTMLElement);
    },
    [advanceToolbarFocus, filteredMachines.length, hasNavigated, isModalOpen]
  );

  useEffect(() => {
    setSelectedIdx(0);
    setHasNavigated(false);
  }, [searchTerm, statusFilter, typeFilter, viewMode]);

  useEffect(() => {
    if (!hasNavigated) return;
    rowRefs.current[selectedIdx]?.scrollIntoView({ block: 'nearest' });
  }, [selectedIdx, hasNavigated]);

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
        if (searchTerm) {
          e.preventDefault();
          onSearchChange('');
          setSelectedIdx(0);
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

      if (filteredMachines.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev + 1 < filteredMachines.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIdx((prev) => (prev > 0 ? prev - 1 : filteredMachines.length - 1));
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
        const selected = filteredMachines[selectedIdx];
        if (!selected) return;
        e.preventDefault();
        onEditMachine(selected);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    filteredMachines,
    hasNavigated,
    isModalOpen,
    onEditMachine,
    onOpenConfig,
    onSearchChange,
    openMenu,
    searchTerm,
    selectedIdx,
  ]);

  const getStatusBadgeClass = (status: MachineStatus) => {
    switch (status) {
      case 'Idle':
        return 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25';
      case 'Busy':
        return 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/25';
      case 'Maintenance':
        return 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/25';
      default:
        return 'text-muted-foreground bg-muted border-border';
    }
  };

  const colCount =
    5 +
    (uiConfig.showCapacityAndShift ? 1 : 0) +
    (uiConfig.showPersonnel ? 1 : 0) +
    (uiConfig.showCurrentJob ? 1 : 0) +
    (uiConfig.showMaintenance ? 1 : 0);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className="flex flex-col flex-1 min-h-0 h-0 bg-background text-foreground overflow-hidden"
    >
      {/* Permanent Single-Line Fixed Toolbar */}
      <div
        ref={toolbarRef}
        className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:flex-nowrap justify-between gap-2.5">
          {/* Search + Status + Type Filters */}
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
                  onSearchChange(e.target.value);
                }}
                onKeyDown={(e) => handleToolbarEnter(e, true)}
                placeholder={t('prodWb.searchMachines')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                {searchTerm ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      onSearchChange('');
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

            <select
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value as MachineStatus | 'All')}
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('prodWb.allStatuses')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="All">{t('prodWb.allStatuses')}</option>
              <option value="Idle">{t('prodWb.status.Idle')}</option>
              <option value="Busy">{t('prodWb.status.Busy')}</option>
              <option value="Maintenance">{t('prodWb.status.Maintenance')}</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => onTypeFilterChange(e.target.value as PrintType | 'Both' | 'All')}
              onKeyDown={(e) => handleToolbarEnter(e)}
              aria-label={t('prodWb.allTypes')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer shrink-0"
            >
              <option value="All">{t('prodWb.allTypes')}</option>
              <option value="Analog">{t('prodWb.type.Analog')}</option>
              <option value="Digital">{t('prodWb.type.Digital')}</option>
              <option value="Both">{t('prodWb.type.Both')}</option>
            </select>
          </div>

          {/* Grouped Controls: Export, Direct Configure, Clean Actions, Exposed Add Machine */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0" ref={menuContainerRef}>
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

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onOpenConfig();
              }}
              title={`${t('wb.configureMenu')} (F12)`}
              className={cn(
                'h-8 px-2.5 rounded-lg border transition-colors text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                uiConfig.enableStripeView
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-border bg-card text-foreground hover:bg-muted'
              )}
            >
              <SlidersHorizontal
                className={cn(
                  'w-3.5 h-3.5',
                  uiConfig.enableStripeView
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-muted-foreground'
                )}
              />
              <span>{t('wb.configureMenu')}</span>
            </button>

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
                    disabled={loading}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <RotateCw
                      className={cn(
                        'w-3.5 h-3.5 text-muted-foreground shrink-0',
                        loading && 'animate-spin text-primary'
                      )}
                    />
                    <span>{t('wb.refresh')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onViewModeChange(viewMode === 'table' ? 'cards' : 'table');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    {viewMode === 'table' ? (
                      <LayoutGrid className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <List className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    )}
                    <span>
                      {viewMode === 'table' ? t('prodWb.cardView') : t('prodWb.tableView')}
                    </span>
                  </button>

                  <div className="my-1 border-t border-border/70" />

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onResetFilters();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>{t('wb.resetFilters')}</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onAddMachine();
              }}
              className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('prodWb.addMachine')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bounded Scroll Area */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col overflow-hidden">
        {loading ? (
          <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
            <SkeletonLoader type="table" pageKey="payroll" isFullPage={false} />
          </div>
        ) : viewMode === 'table' ? (
          <div className="flex-1 min-h-0 bg-card border border-border rounded-xl shadow-xs flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-auto scroll-smooth">
              <table className="w-full text-left border-separate border-spacing-0 min-w-[900px]">
                <thead className="sticky top-0 z-20">
                  <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-3 py-2.5 text-center w-10 bg-muted border-b border-border align-middle">
                      #
                    </th>
                    <th className="px-4 py-2.5 bg-muted border-b border-l border-border align-middle">
                      {t('prodWb.machineName')}
                    </th>
                    <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle w-28">
                      {t('prodWb.machineType')}
                    </th>
                    {uiConfig.showCapacityAndShift && (
                      <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle w-36">
                        {t('prodWb.capacitySpeed')} / {t('prodWb.shift')}
                      </th>
                    )}
                    {uiConfig.showPersonnel && (
                      <th className="px-4 py-2.5 bg-muted border-b border-l border-border align-middle">
                        {t('prodWb.personnel')}
                      </th>
                    )}
                    {uiConfig.showCurrentJob && (
                      <th className="px-3 py-2.5 bg-muted border-b border-l border-border align-middle w-44">
                        {t('prodWb.currentJob')}
                      </th>
                    )}
                    {uiConfig.showMaintenance && (
                      <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle w-32">
                        {t('prodWb.lastMaintenance')}
                      </th>
                    )}
                    <th className="px-3 py-2.5 text-center bg-muted border-b border-l border-border align-middle w-28">
                      {t('common.status')}
                    </th>
                    <th className="px-3 py-2.5 text-right bg-muted border-b border-l border-border align-middle w-24">
                      {t('common.actions')}
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-border/50 text-xs bg-card">
                  {filteredMachines.length === 0 ? (
                    <tr>
                      <td
                        colSpan={colCount}
                        className="px-6 py-12 text-center text-xs text-muted-foreground align-middle"
                      >
                        {t('prodWb.noMachinesMatch')}
                      </td>
                    </tr>
                  ) : (
                    filteredMachines.map((machine, idx) => {
                      const isSelected = hasNavigated && selectedIdx === idx;
                      const isStripedOdd = uiConfig.enableStripeView && idx % 2 !== 0;

                      return (
                        <tr
                          key={machine.id}
                          ref={(el) => {
                            rowRefs.current[idx] = el;
                          }}
                          onMouseEnter={() => setSelectedIdx(idx)}
                          onClick={() => onEditMachine(machine)}
                          className={cn(
                            'transition-colors cursor-pointer group',
                            isSelected
                              ? 'bg-primary/10 hover:bg-primary/15'
                              : isStripedOdd
                              ? 'bg-foreground/[0.06] dark:bg-foreground/[0.08] hover:bg-foreground/[0.11]'
                              : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-3 py-2 text-center text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>

                          <td className="px-4 py-2 border-l border-border/20 align-middle">
                            <div className="flex items-center gap-2">
                              <span
                                className={cn(
                                  'w-2 h-2 rounded-full shrink-0',
                                  machine.status === 'Idle'
                                    ? 'bg-emerald-500'
                                    : machine.status === 'Busy'
                                    ? 'bg-blue-500'
                                    : 'bg-rose-500'
                                )}
                              />
                              <div className="min-w-0">
                                <p className="font-bold text-foreground uppercase truncate">
                                  {machine.name}
                                </p>
                                <p className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  <span>{machine.location || 'N/A'}</span>
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="px-3 py-2 text-center border-l border-border/20 align-middle whitespace-nowrap">
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded border border-border bg-muted/60 text-foreground">
                              {machine.type}
                            </span>
                          </td>

                          {uiConfig.showCapacityAndShift && (
                            <td className="px-3 py-2 border-l border-border/20 align-middle">
                              <div className="space-y-0.5 text-[11px]">
                                <p className="font-semibold text-foreground tabular-nums">
                                  {machine.capacityPerHour
                                    ? `${machine.capacityPerHour} ${machine.capacityUnit || 'Pcs/Hr'}`
                                    : '—'}
                                </p>
                                {machine.shift && (
                                  <p className="text-[10px] text-muted-foreground">
                                    {machine.shift}
                                  </p>
                                )}
                              </div>
                            </td>
                          )}

                          {uiConfig.showPersonnel && (
                            <td
                              className="px-4 py-2 border-l border-border/20 align-middle"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="space-y-1 text-[11px]">
                                <div className="flex items-center gap-2 flex-wrap">
                                  {machine.inChargeName && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        machine.inChargeId && onEmployeeClick(machine.inChargeId)
                                      }
                                      className="hover:text-primary font-medium cursor-pointer"
                                    >
                                      <span className="text-muted-foreground text-[10px]">IC:</span>{' '}
                                      {machine.inChargeName}
                                    </button>
                                  )}
                                  {machine.operatorName && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        machine.operatorId && onEmployeeClick(machine.operatorId)
                                      }
                                      className="hover:text-primary font-medium cursor-pointer"
                                    >
                                      <span className="text-muted-foreground text-[10px]">OP:</span>{' '}
                                      {machine.operatorName}
                                    </button>
                                  )}
                                  {machine.assistantOperatorName && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        machine.assistantOperatorId &&
                                        onEmployeeClick(machine.assistantOperatorId)
                                      }
                                      className="hover:text-primary font-medium cursor-pointer"
                                    >
                                      <span className="text-muted-foreground text-[10px]">AST:</span>{' '}
                                      {machine.assistantOperatorName}
                                    </button>
                                  )}
                                  {!machine.inChargeName &&
                                    !machine.operatorName &&
                                    !machine.assistantOperatorName &&
                                    (!machine.laborerNames || machine.laborerNames.length === 0) && (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                </div>
                                {machine.laborerNames && machine.laborerNames.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {machine.laborerNames.map((lname, lIdx) => {
                                      const lid = machine.laborerIds?.[lIdx];
                                      return (
                                        <button
                                          key={`${lid || lname}-${lIdx}`}
                                          type="button"
                                          onClick={() => lid && onEmployeeClick(lid)}
                                          className="text-[10px] px-1.5 py-0.5 rounded bg-muted hover:bg-primary/10 hover:text-primary text-muted-foreground transition-colors cursor-pointer"
                                        >
                                          {lname}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </td>
                          )}

                          {uiConfig.showCurrentJob && (
                            <td className="px-3 py-2 border-l border-border/20 align-middle">
                              {machine.status === 'Busy' ? (
                                <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 truncate block max-w-[170px]">
                                  {machine.currentOrderName || t('production.processingJob')}
                                </span>
                              ) : (
                                <span className="text-[11px] text-muted-foreground">—</span>
                              )}
                            </td>
                          )}

                          {uiConfig.showMaintenance && (
                            <td className="px-3 py-2 text-center border-l border-border/20 align-middle tabular-nums whitespace-nowrap text-[11px] text-muted-foreground">
                              {machine.lastMaintenance || 'N/A'}
                            </td>
                          )}

                          <td className="px-3 py-2 text-center border-l border-border/20 align-middle whitespace-nowrap">
                            <span
                              className={cn(
                                'inline-flex items-center text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border',
                                getStatusBadgeClass(machine.status)
                              )}
                            >
                              {machine.status}
                            </span>
                          </td>

                          <td
                            className="px-3 py-2 text-right border-l border-border/20 align-middle whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onEditMachine(machine)}
                                title={t('common.edit')}
                                className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                              >
                                <Edit2 className="w-3 h-3 shrink-0" />
                                <span>{t('common.edit')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteMachine(machine.id)}
                                title={t('common.delete')}
                                className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                              >
                                <Trash2 className="w-3 h-3 shrink-0" />
                                <span>{t('common.delete')}</span>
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

            {/* Pinned Bottom Summary Footer */}
            <div className="flex-none border-t-2 border-border bg-muted px-4 py-2.5 text-xs font-bold text-foreground shadow-[0_-2px_6px_rgba(0,0,0,0.06)]">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <span className="uppercase text-[11px] tracking-wider">
                  {t('prodWb.totalMachines')}: {summary.total}
                </span>
                <div className="flex items-center gap-4 text-[11px]">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {t('prodWb.idleCount')}: {summary.idle}
                  </span>
                  <span className="text-blue-600 dark:text-blue-400">
                    {t('prodWb.busyCount')}: {summary.busy}
                  </span>
                  <span className="text-rose-600 dark:text-rose-400">
                    {t('prodWb.maintCount')}: {summary.maintenance}
                  </span>
                  <span className="text-muted-foreground font-semibold">
                    ({t('prodWb.machinesCount', { count: machines.length })})
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-card border border-border rounded-xl shadow-xs">
            <div className="flex-1 min-h-0 overflow-auto p-4">
              {filteredMachines.length === 0 ? (
                <div className="py-16 text-center text-xs text-muted-foreground">
                  <Cpu className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-30" />
                  <p>{t('prodWb.noMachinesMatch')}</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredMachines.map((machine, idx) => {
                    const isSelected = hasNavigated && selectedIdx === idx;
                    return (
                      <div
                        key={machine.id}
                        ref={(el) => {
                          rowRefs.current[idx] = el;
                        }}
                        onClick={() => onEditMachine(machine)}
                        className={cn(
                          'bg-background border rounded-xl p-4 space-y-3.5 relative overflow-hidden group cursor-pointer transition-colors',
                          isSelected
                            ? 'border-primary ring-2 ring-primary/20'
                            : 'border-border hover:border-primary/40'
                        )}
                      >
                        <div
                          className={cn(
                            'absolute top-0 left-0 w-full h-1',
                            machine.status === 'Idle'
                              ? 'bg-emerald-500'
                              : machine.status === 'Busy'
                              ? 'bg-blue-500'
                              : 'bg-rose-500'
                          )}
                        />

                        <div className="flex justify-between items-start gap-2 pt-1">
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-foreground uppercase truncate">
                              {machine.name}
                            </h3>
                            <p className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span>{machine.location || 'N/A'}</span>
                            </p>
                          </div>
                          <div
                            className="flex items-center gap-1.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => onEditMachine(machine)}
                              title={t('common.edit')}
                              className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                            >
                              <Edit2 className="w-3 h-3 shrink-0" />
                              <span>{t('common.edit')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteMachine(machine.id)}
                              title={t('common.delete')}
                              className="h-7 px-2.5 text-[11px] font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
                            >
                              <Trash2 className="w-3 h-3 shrink-0" />
                              <span>{t('common.delete')}</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between p-2.5 rounded-lg bg-muted/40 border border-border/70">
                          <div className="flex items-center gap-1.5">
                            <Activity
                              className={cn(
                                'w-3.5 h-3.5',
                                machine.status === 'Busy' ? 'text-blue-500' : 'text-muted-foreground'
                              )}
                            />
                            <span className="text-[11px] font-semibold uppercase">
                              {machine.type}
                            </span>
                          </div>
                          <span
                            className={cn(
                              'text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border',
                              getStatusBadgeClass(machine.status)
                            )}
                          >
                            {machine.status}
                          </span>
                        </div>

                        {uiConfig.showCapacityAndShift &&
                          (machine.capacityPerHour || machine.shift) && (
                            <div className="grid grid-cols-2 gap-2 text-[11px] p-2.5 rounded-lg border border-border/60 bg-muted/15">
                              <div>
                                <p className="text-[9px] text-muted-foreground uppercase">
                                  {t('prodWb.capacitySpeed')}
                                </p>
                                <p className="font-semibold tabular-nums">
                                  {machine.capacityPerHour
                                    ? `${machine.capacityPerHour} ${machine.capacityUnit || 'Pcs/Hr'}`
                                    : '—'}
                                </p>
                              </div>
                              <div>
                                <p className="text-[9px] text-muted-foreground uppercase">
                                  {t('prodWb.shift')}
                                </p>
                                <p className="font-semibold">{machine.shift || '—'}</p>
                              </div>
                            </div>
                          )}

                        {uiConfig.showPersonnel && (
                          <div
                            className="space-y-2 p-2.5 rounded-lg border border-border/60 bg-muted/15"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-between text-[10px] uppercase font-bold text-muted-foreground border-b border-border/60 pb-1">
                              <span>{t('prodWb.personnel')}</span>
                              <Users className="w-3 h-3" />
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-[11px]">
                              <div>
                                <p className="text-[9px] text-muted-foreground uppercase">
                                  {t('prodWb.inCharge')}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    machine.inChargeId && onEmployeeClick(machine.inChargeId)
                                  }
                                  className="font-semibold hover:text-primary text-left truncate w-full cursor-pointer"
                                >
                                  {machine.inChargeName || 'N/A'}
                                </button>
                              </div>
                              <div>
                                <p className="text-[9px] text-muted-foreground uppercase">
                                  {t('prodWb.operator')}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    machine.operatorId && onEmployeeClick(machine.operatorId)
                                  }
                                  className="font-semibold hover:text-primary text-left truncate w-full cursor-pointer"
                                >
                                  {machine.operatorName || 'N/A'}
                                </button>
                              </div>
                            </div>
                            {machine.laborerNames && machine.laborerNames.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-1 border-t border-border/40">
                                {machine.laborerNames.map((lname, lIdx) => {
                                  const lid = machine.laborerIds?.[lIdx];
                                  return (
                                    <button
                                      key={`${lid || lname}-${lIdx}`}
                                      type="button"
                                      onClick={() => lid && onEmployeeClick(lid)}
                                      className="text-[10px] px-1.5 py-0.5 rounded bg-muted hover:bg-primary/10 hover:text-primary text-muted-foreground cursor-pointer"
                                    >
                                      {lname}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {uiConfig.showCurrentJob && machine.status === 'Busy' && (
                          <div className="p-2.5 rounded-lg border border-blue-500/20 bg-blue-500/5">
                            <p className="text-[9px] text-blue-600 dark:text-blue-400 uppercase font-bold">
                              {t('prodWb.currentJob')}
                            </p>
                            <p className="text-[11px] font-bold text-foreground uppercase truncate">
                              {machine.currentOrderName || t('production.processingJob')}
                            </p>
                          </div>
                        )}

                        {uiConfig.showMaintenance && (
                          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground tabular-nums">
                            <Wrench className="w-3 h-3 shrink-0" />
                            <span>
                              {t('prodWb.lastMaintenance')}: {machine.lastMaintenance || 'N/A'}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex-none border-t border-border bg-muted px-4 py-2.5 flex items-center justify-between text-xs font-bold">
              <span>
                {t('prodWb.totalMachines')}: {summary.total}
              </span>
              <div className="flex items-center gap-4 text-[11px]">
                <span className="text-emerald-600 dark:text-emerald-400">
                  {t('prodWb.idleCount')}: {summary.idle}
                </span>
                <span className="text-blue-600 dark:text-blue-400">
                  {t('prodWb.busyCount')}: {summary.busy}
                </span>
                <span className="text-rose-600 dark:text-rose-400">
                  {t('prodWb.maintCount')}: {summary.maintenance}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
