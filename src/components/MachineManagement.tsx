import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { 
  Cpu, 
  Plus, 
  Trash2, 
  Edit2, 
  Activity,
  MapPin,
  User,
  Users,
  Wrench,
  X,
  AlertTriangle,
  Loader2
} from 'lucide-react';
import { PrintingMachine, Employee, MachineStatus, PrintType } from '../types';
import { cn, formatNumber } from '../lib/utils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { SearchableSelect } from './SearchableSelect';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { SkeletonLoader } from './SkeletonLoader';
import { DateInput } from './DateInput';
import { isVisibleFocusableElement } from './voucher/types';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { ProductionMachinesWorkbench } from './production/ProductionMachinesWorkbench';
import {
  DEFAULT_PRODUCTION_MACHINES_CONFIG,
  ProductionMachinesConfigModal,
  ProductionMachinesUiConfig,
} from './production/ProductionMachinesConfigModal';

const getInitialMachineFormData = (): Partial<PrintingMachine> => ({
  name: '',
  type: 'Both',
  status: 'Idle',
  location: '',
  capacityPerHour: undefined,
  capacityUnit: 'Pcs/Hr',
  shift: 'Day',
  inChargeId: '',
  inChargeName: '',
  operatorId: '',
  operatorName: '',
  assistantOperatorId: '',
  assistantOperatorName: '',
  laborerIds: [],
  laborerNames: [],
  lastMaintenance: new Date().toISOString().split('T')[0],
});

export function MachineManagement() {
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const { showNotification } = useNotification();
  const isWorkbenchMode = settings.productionMachinesPageUiStyle === 'workbench';

  const [machines, setMachines] = useState<PrintingMachine[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMachine, setEditingMachine] = useState<PrintingMachine | null>(null);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<MachineStatus | 'All'>('All');
  const [typeFilter, setTypeFilter] = useState<PrintType | 'Both' | 'All'>('All');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [helperPickerVal, setHelperPickerVal] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PrintingMachine | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const confirmDeleteBtnRef = useRef<HTMLButtonElement>(null);

  const configStorageKey = `prod_machines_wb_cfg_${user?.companyId || 'default'}`;
  const [uiConfig, setUiConfig] = useState<ProductionMachinesUiConfig>(() => {
    try {
      const saved = localStorage.getItem(`prod_machines_wb_cfg_${user?.companyId || 'default'}`);
      return saved ? { ...DEFAULT_PRODUCTION_MACHINES_CONFIG, ...JSON.parse(saved) } : DEFAULT_PRODUCTION_MACHINES_CONFIG;
    } catch {
      return DEFAULT_PRODUCTION_MACHINES_CONFIG;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(configStorageKey);
      if (saved) {
        setUiConfig({ ...DEFAULT_PRODUCTION_MACHINES_CONFIG, ...JSON.parse(saved) });
      }
    } catch {}
  }, [configStorageKey]);

  const handleSaveConfig = (nextConfig: ProductionMachinesUiConfig) => {
    setUiConfig(nextConfig);
    try {
      localStorage.setItem(configStorageKey, JSON.stringify(nextConfig));
    } catch {}
  };

  const [formData, setFormData] = useState<Partial<PrintingMachine>>(getInitialMachineFormData);

  const handleModalFieldEnter = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = (e.currentTarget as HTMLElement) || (e.target as HTMLElement | null);
    if (!target) return;
    const modalScope = target.closest('[data-enterprise-modal="true"]') as HTMLElement | null;
    if (!modalScope) return;
    e.preventDefault();
    e.stopPropagation();

    const focusables = Array.from(
      modalScope.querySelectorAll<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button[type="submit"]:not([disabled])'
      )
    ).filter(
      (el) =>
        isVisibleFocusableElement(el) &&
        el.getAttribute('aria-label') !== 'Close modal' &&
        el.dataset.modalCancel !== 'true'
    );

    const idx = focusables.indexOf(target);
    if (idx === -1 || focusables.length === 0) return;

    const nextEl = focusables[(idx + 1) % focusables.length];
    nextEl?.focus();
    if (
      nextEl instanceof HTMLInputElement &&
      nextEl.type === 'text' &&
      nextEl.dataset.segmentedDate !== 'true'
    ) {
      nextEl.select();
    }
  }, []);

  useEffect(() => {
    if (user?.companyId) {
      fetchData(false);
    }
  }, [user?.companyId]);

  async function fetchData(forceRefresh = false) {
    setLoading(true);
    try {
      const [machinesData, employeesData] = await Promise.all([
        erpService.getMachines(user!.companyId, forceRefresh),
        erpService.getEmployees(user!.companyId)
      ]);
      setMachines(machinesData);
      setEmployees(employeesData);
    } catch (err) {
      console.error('Error fetching data:', err);
    } finally {
      setLoading(false);
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || saving) return;

    setSaving(true);
    try {
      const payload: Partial<PrintingMachine> = {
        ...formData,
        capacityPerHour: formData.capacityPerHour ? Number(formData.capacityPerHour) : undefined,
        capacityUnit: formData.capacityUnit || 'Pcs/Hr',
        shift: formData.shift || 'Day',
      };
      if (editingMachine) {
        await erpService.updateMachine(editingMachine.id, payload, user.companyId);
        showNotification('Machine updated successfully');
      } else {
        await erpService.createMachine({
          ...payload,
          companyId: user.companyId
        });
        showNotification('Machine added successfully');
      }
      setIsModalOpen(false);
      setEditingMachine(null);
      setFormData(getInitialMachineFormData());
      setHelperPickerVal('');
      fetchData(false);
    } catch (err) {
      showNotification('Failed to save machine', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id: string) => {
    const target = machines.find((m) => m.id === id) || null;
    if (target) {
      setDeleteTarget(target);
    }
  };

  useEffect(() => {
    if (!deleteTarget) return;
    const rafId = requestAnimationFrame(() => {
      confirmDeleteBtnRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(rafId);
  }, [deleteTarget]);

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const targetId = deleteTarget.id;
      await erpService.deleteMachine(targetId, user?.companyId);
      setMachines((prev) => prev.filter((m) => m.id !== targetId));
      setDeleteTarget(null);
      showNotification(t('prodWb.machineDeleted'));
      fetchData(false);
    } catch (err) {
      console.error('Error deleting machine:', err);
      showNotification(t('prodWb.machineDeleteFailed'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleEmployeeClick = (employeeId: string) => {
    const emp = employees.find(e => e.id === employeeId);
    if (emp) {
      setSelectedEmployee(emp);
    }
  };

  const openAddModal = () => {
    setEditingMachine(null);
    setFormData(getInitialMachineFormData());
    setHelperPickerVal('');
    setIsModalOpen(true);
  };

  const openEditModal = (machine: PrintingMachine) => {
    setEditingMachine(machine);
    setFormData({
      ...getInitialMachineFormData(),
      ...machine,
      laborerIds: machine.laborerIds || [],
      laborerNames: machine.laborerNames || [],
    });
    setHelperPickerVal('');
    setIsModalOpen(true);
  };

  const handleAddHelper = (empId: string) => {
    if (!empId) return;
    const emp = employees.find(e => e.id === empId);
    if (!emp) return;
    const currentIds = formData.laborerIds || [];
    const currentNames = formData.laborerNames || [];
    if (currentIds.includes(emp.id)) {
      setHelperPickerVal('');
      return;
    }
    setFormData({
      ...formData,
      laborerIds: [...currentIds, emp.id],
      laborerNames: [...currentNames, emp.name],
    });
    setHelperPickerVal('');
  };

  const handleRemoveHelper = (idx: number) => {
    const nextIds = (formData.laborerIds || []).filter((_, i) => i !== idx);
    const nextNames = (formData.laborerNames || []).filter((_, i) => i !== idx);
    setFormData({ ...formData, laborerIds: nextIds, laborerNames: nextNames });
  };

  const filteredMachines = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return machines.filter((m) => {
      const matchesSearch =
        !q ||
        (m.name || '').toLowerCase().includes(q) ||
        (m.location || '').toLowerCase().includes(q) ||
        (m.type || '').toLowerCase().includes(q) ||
        (m.inChargeName || '').toLowerCase().includes(q) ||
        (m.operatorName || '').toLowerCase().includes(q) ||
        (m.assistantOperatorName || '').toLowerCase().includes(q) ||
        (m.laborerNames || []).some((n) => n.toLowerCase().includes(q));
      const matchesStatus = statusFilter === 'All' || m.status === statusFilter;
      const matchesType = typeFilter === 'All' || m.type === typeFilter;
      return matchesSearch && matchesStatus && matchesType;
    });
  }, [machines, searchTerm, statusFilter, typeFilter]);

  const reportSubtitle = [
    statusFilter !== 'All' ? `Status: ${statusFilter}` : 'All Statuses',
    typeFilter !== 'All' ? `Type: ${typeFilter}` : 'All Types',
  ].join(' | ');

  const formatCap = (c: any) => {
    const n = Number(c);
    return Number.isFinite(n) ? (Number.isInteger(n) ? n.toLocaleString() : formatNumber(n)) : String(c ?? '');
  };

  const buildMachinesPrintHtml = () => {
    const idleCount = filteredMachines.filter((m) => m.status === 'Idle').length;
    const busyCount = filteredMachines.filter((m) => m.status === 'Busy').length;
    return buildReportPrintHtml({
      title: 'Production Machines Registry',
      subtitle: reportSubtitle,
      settings,
      company,
      orientation: 'landscape',
      summaryCards: [
        { label: 'Total Machines', value: String(filteredMachines.length) },
        { label: 'Idle', value: String(idleCount) },
        { label: 'Busy', value: String(busyCount) },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '5%' },
            { label: 'Machine & Location', align: 'left', width: '24%' },
            { label: 'Type', align: 'center', width: '10%' },
            { label: 'Capacity / Shift', align: 'left', width: '16%' },
            { label: 'Crew & Laborers', align: 'left', width: '25%' },
            { label: 'Last Maint.', align: 'center', width: '10%' },
            { label: 'Status', align: 'center', width: '10%' },
          ],
          rows: filteredMachines.map((m, idx) => {
            const crewParts = [
              m.inChargeName ? `IC: ${m.inChargeName}` : '',
              m.operatorName ? `OP: ${m.operatorName}` : '',
              m.assistantOperatorName ? `AST: ${m.assistantOperatorName}` : '',
              m.laborerNames && m.laborerNames.length > 0 ? `Helpers: ${m.laborerNames.join(', ')}` : '',
            ].filter(Boolean);
            return {
              cells: [
                String(idx + 1),
                `${m.name}${m.location ? ` (${m.location})` : ''}`,
                m.type,
                `${m.capacityPerHour ? `${formatCap(m.capacityPerHour)}${m.capacityUnit ? ` ${m.capacityUnit}` : ''}` : '—'}${m.shift ? ` · ${m.shift}` : ''}`,
                crewParts.join(' | ') || '—',
                m.lastMaintenance ? formatReportDate(m.lastMaintenance, settings.dateFormat) : 'N/A',
                m.status,
              ],
            };
          }),
        },
      ],
    });
  };

  const handlePrint = () => executePrint(buildMachinesPrintHtml());

  const handleDownloadPDF = () => {
    printToPDF({
      title: 'Production Machines Registry',
      subtitle: reportSubtitle,
      fileName: 'Production_Machines_Registry',
      htmlContent: buildMachinesPrintHtml(),
      settings,
      company,
      orientation: 'landscape',
    });
  };

  const handleDownloadExcel = () => {
    const headers = ['#', 'Machine Name', 'Location', 'Type', 'Capacity', 'Unit', 'Shift', 'In-Charge', 'Operator', 'Assistant', 'Helpers / Laborers', 'Current Job', 'Last Maintenance', 'Status'];
    const rows = filteredMachines.map((m, idx) => ({
      '#': idx + 1,
      'Machine Name': m.name,
      'Location': m.location || '—',
      'Type': m.type,
      'Capacity': m.capacityPerHour || '',
      'Unit': m.capacityUnit || '',
      'Shift': m.shift || '',
      'In-Charge': m.inChargeName || '—',
      'Operator': m.operatorName || '—',
      'Assistant': m.assistantOperatorName || '—',
      'Helpers / Laborers': (m.laborerNames || []).join(', ') || '—',
      'Current Job': m.status === 'Busy' ? (m.currentOrderName || 'Processing') : '—',
      'Last Maintenance': m.lastMaintenance ? formatReportDate(m.lastMaintenance, settings.dateFormat) : 'N/A',
      'Status': m.status,
    }));

    exportStructuredExcel({
      fileName: 'Production_Machines_Registry',
      sheetName: 'Machines',
      title: 'Production Machines Registry',
      subtitle: reportSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: 'Production Machines Registry',
      subtitle: reportSubtitle,
      settings,
      company,
      summaryLines: [
        `Total Machines: ${filteredMachines.length}`,
        '',
        ...filteredMachines.slice(0, 15).map((m) =>
          `- ${m.name} (${m.type}) · ${m.status}${m.capacityPerHour ? ` · ${formatCap(m.capacityPerHour)}${m.capacityUnit ? ` ${m.capacityUnit}` : ''}` : ''}`
        ),
        ...(filteredMachines.length > 15 ? [`... and ${filteredMachines.length - 15} more machines`] : []),
      ],
    });
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('All');
    setTypeFilter('All');
  };

  return (
    <>
      {isWorkbenchMode ? (
        <>
          <ProductionMachinesWorkbench
            machines={machines}
            filteredMachines={filteredMachines}
            loading={loading}
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            typeFilter={typeFilter}
            onTypeFilterChange={setTypeFilter}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            uiConfig={uiConfig}
            isModalOpen={isModalOpen || Boolean(selectedEmployee) || isConfigOpen || Boolean(deleteTarget)}
            onOpenConfig={() => setIsConfigOpen(true)}
            onAddMachine={openAddModal}
            onEditMachine={openEditModal}
            onDeleteMachine={handleDelete}
            onEmployeeClick={handleEmployeeClick}
            onRefresh={() => fetchData(true)}
            onResetFilters={handleResetFilters}
            onPrint={handlePrint}
            onDownloadPDF={handleDownloadPDF}
            onDownloadExcel={handleDownloadExcel}
            onEmailReport={handleEmailReport}
          />
          <ProductionMachinesConfigModal
            isOpen={isConfigOpen}
            onClose={() => setIsConfigOpen(false)}
            config={uiConfig}
            onSave={handleSaveConfig}
          />
        </>
      ) : (
        <div className="flex flex-col h-full overflow-hidden bg-background transition-colors">
          <div className="flex-none bg-background p-4 lg:p-8 border-b border-border shadow-sm z-20">
            <div className="flex items-center justify-between gap-6">
              <div className="space-y-1">
                <div className="flex items-center gap-3 text-primary mb-1">
                  <Cpu className="w-5 h-5" />
                  <span className="text-[10px] uppercase tracking-[0.3em] font-bold">Hardware Assets</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-bold tracking-tighter text-foreground uppercase">Machine Management</h1>
              </div>
              
              <button 
                onClick={openAddModal}
                className="px-4 md:px-5 py-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Plus className="w-4 h-4" />
                Add Machine
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-8">
            {loading ? (
            <SkeletonLoader type="cards" pageKey="payroll" isFullPage={false} />
          ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
          {machines.map(machine => (
            <div key={machine.id} className="bg-card border border-border rounded-xl p-4 md:p-6 space-y-4 md:space-y-5 relative overflow-hidden group shadow-[var(--shadow-surface)]">
              <div className={cn(
                "absolute top-0 left-0 w-full h-1",
                machine.status === 'Idle' ? "bg-emerald-500" : machine.status === 'Busy' ? "bg-blue-500" : "bg-rose-500"
              )} />
              
              <div className="flex justify-between items-start">
                <div className="space-y-0.5 md:space-y-1">
                  <h3 className="text-sm md:text-lg font-bold text-foreground uppercase tracking-tight truncate max-w-[160px] md:max-w-none">{machine.name}</h3>
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground uppercase tracking-wider truncate">
                    <MapPin className="w-3 h-3" />
                    {machine.location || 'N/A'}
                  </div>
                </div>
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => openEditModal(machine)} className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"><Edit2 className="w-3.5 h-3.5" /></button>
                  <button onClick={() => handleDelete(machine.id)} className="p-1.5 rounded hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>

              <div className="space-y-2 md:space-y-4">
                <div className="flex items-center justify-between p-2 md:p-3 rounded-lg bg-muted/30 border border-border">
                  <div className="flex items-center gap-1.5 md:gap-2">
                    <Activity className={cn("w-3 h-3", machine.status === 'Busy' ? "text-blue-500" : "text-muted-foreground")} />
                    <span className="text-[10px] font-bold uppercase tracking-wider">Status</span>
                  </div>
                  <span className={cn(
                    "text-[8px] md:text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full",
                    machine.status === 'Idle' ? "text-emerald-500 bg-emerald-500/10" : 
                    machine.status === 'Busy' ? "text-blue-500 bg-blue-500/10" : 
                    "text-rose-500 bg-rose-500/10"
                  )}>
                    {machine.status}
                  </span>
                </div>

                {/* Personnel Info */}
                <div className="space-y-2 p-3 border border-border bg-muted/10">
                  <div className="flex items-center justify-between text-[9px] uppercase font-bold tracking-widest text-muted-foreground border-b border-border pb-1 mb-2">
                    <span>Personnel</span>
                    <Users className="w-3 h-3" />
                  </div>
                  
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <p className="text-[8px] text-muted-foreground uppercase">In-Charge</p>
                      <button 
                        onClick={() => machine.inChargeId && handleEmployeeClick(machine.inChargeId)}
                        className="text-[10px] font-bold text-foreground hover:text-primary transition-colors text-left truncate w-full"
                      >
                        {machine.inChargeName || 'N/A'}
                      </button>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[8px] text-muted-foreground uppercase">Operator</p>
                      <button 
                        onClick={() => machine.operatorId && handleEmployeeClick(machine.operatorId)}
                        className="text-[10px] font-bold text-foreground hover:text-primary transition-colors text-left truncate w-full"
                      >
                        {machine.operatorName || 'N/A'}
                      </button>
                    </div>
                  </div>
                </div>

                {machine.status === 'Busy' && (
                  <div className="p-3 border border-blue-500/20 bg-blue-500/5 space-y-1">
                    <p className="text-[8px] text-blue-500 uppercase font-bold tracking-widest">Current Job</p>
                    <p className="text-[10px] font-bold text-foreground uppercase truncate">{machine.currentOrderName || 'Processing...'}</p>
                  </div>
                )}

                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  <Wrench className="w-3 h-3" />
                  <span>LAST MAINTENANCE: {machine.lastMaintenance || 'N/A'}</span>
                </div>
              </div>
            </div>
          ))}
          {machines.length === 0 && (
            <div className="col-span-full py-20 text-center border border-dashed border-border bg-muted/10">
              <Cpu className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-20" />
              <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">No machines registered in the system.</p>
            </div>
          )}
        </div>
      )}
          </div>
        </div>
      )}

      {/* Machine Modal (Shared across Classic & Workbench modes) */}
      <EnterpriseModal
        isOpen={isModalOpen}
        onClose={() => {
          if (!saving) setIsModalOpen(false);
        }}
        title={editingMachine ? t('prodWb.editMachine') : t('prodWb.addMachine')}
        subtitle={t('prodWb.enterToNextHint')}
        icon={<Cpu className="w-4 h-4" />}
        size="xl"
        closeOnBackdropClick={!saving}
        closeOnEsc={!saving}
        footer={
          <div className="flex justify-end gap-3 w-full">
            <button 
              type="button"
              data-modal-cancel="true"
              disabled={saving}
              onClick={() => {
                if (!saving) setIsModalOpen(false);
              }}
              className="px-5 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-all disabled:opacity-50 cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button 
              type="submit"
              form="machine-form"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{editingMachine ? t('prodWb.updateMachine') : t('prodWb.registerMachine')}</span>
            </button>
          </div>
        }
      >
        <form id="machine-form" onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('prodWb.machineName')} *</label>
              <input 
                type="text"
                required
                value={formData.name || ''}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                onKeyDown={handleModalFieldEnter}
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs uppercase tracking-wider outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                placeholder="E.G. MACHINE-01"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('prodWb.location')}</label>
              <input 
                type="text"
                value={formData.location || ''}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                onKeyDown={handleModalFieldEnter}
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs uppercase tracking-wider outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                placeholder="E.G. ROOM 01, FACTORY A"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('prodWb.machineType')}</label>
              <select 
                value={formData.type || 'Both'}
                onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                onKeyDown={handleModalFieldEnter}
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs uppercase tracking-wider outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
              >
                <option value="Analog">{t('prodWb.type.Analog')}</option>
                <option value="Digital">{t('prodWb.type.Digital')}</option>
                <option value="Both">{t('prodWb.type.Both')}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('common.status')}</label>
              <select 
                value={formData.status || 'Idle'}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                onKeyDown={handleModalFieldEnter}
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs uppercase tracking-wider outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
              >
                <option value="Idle">{t('prodWb.status.Idle')}</option>
                {editingMachine && <option value="Busy">{t('prodWb.status.Busy')}</option>}
                <option value="Maintenance">{t('prodWb.status.Maintenance')}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('prodWb.capacitySpeed')}</label>
              <div className="grid grid-cols-5 gap-2">
                <input
                  type="number"
                  min={0}
                  value={formData.capacityPerHour ?? ''}
                  onChange={(e) => setFormData({ ...formData, capacityPerHour: e.target.value ? Number(e.target.value) : undefined })}
                  onKeyDown={handleModalFieldEnter}
                  placeholder="1200"
                  className="col-span-3 bg-background border border-border rounded-lg px-3 py-2 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 tabular-nums"
                />
                <select
                  value={formData.capacityUnit || 'Pcs/Hr'}
                  onChange={(e) => setFormData({ ...formData, capacityUnit: e.target.value })}
                  onKeyDown={handleModalFieldEnter}
                  aria-label={t('prodWb.capacityUnit')}
                  className="col-span-2 bg-background border border-border rounded-lg px-2 py-2 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                >
                  <option value="Pcs/Hr">Pcs/Hr</option>
                  <option value="Sheets/Hr">Sheets/Hr</option>
                  <option value="Kg/Hr">Kg/Hr</option>
                  <option value="Meters/Hr">Meters/Hr</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('prodWb.shift')}</label>
              <select
                value={formData.shift || 'Day'}
                onChange={(e) => setFormData({ ...formData, shift: e.target.value })}
                onKeyDown={handleModalFieldEnter}
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
              >
                <option value="Day">{t('prodWb.shift.Day')}</option>
                <option value="Night">{t('prodWb.shift.Night')}</option>
                <option value="General">{t('prodWb.shift.General')}</option>
                <option value="24x7">{t('prodWb.shift.24x7')}</option>
              </select>
            </div>

            {/* Personnel Selection */}
            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('prodWb.inCharge')}</label>
              <SearchableSelect
                options={employees.map(e => ({ id: e.id, name: e.name }))}
                value={formData.inChargeId || ''}
                onChange={(val) => {
                  const emp = employees.find(e => e.id === val);
                  setFormData({ ...formData, inChargeId: val, inChargeName: emp?.name || '' });
                }}
                onKeyDown={handleModalFieldEnter}
                placeholder="SELECT IN-CHARGE..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('prodWb.operator')}</label>
              <SearchableSelect
                options={employees.map(e => ({ id: e.id, name: e.name }))}
                value={formData.operatorId || ''}
                onChange={(val) => {
                  const emp = employees.find(e => e.id === val);
                  setFormData({ ...formData, operatorId: val, operatorName: emp?.name || '' });
                }}
                onKeyDown={handleModalFieldEnter}
                placeholder="SELECT OPERATOR..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('prodWb.assistantOperator')}</label>
              <SearchableSelect
                options={employees.map(e => ({ id: e.id, name: e.name }))}
                value={formData.assistantOperatorId || ''}
                onChange={(val) => {
                  const emp = employees.find(e => e.id === val);
                  setFormData({ ...formData, assistantOperatorId: val, assistantOperatorName: emp?.name || '' });
                }}
                onKeyDown={handleModalFieldEnter}
                placeholder="SELECT ASSISTANT..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('prodWb.lastMaintenance')}</label>
              <DateInput
                value={formData.lastMaintenance || ''}
                onChange={(val) => setFormData({ ...formData, lastMaintenance: val })}
                onKeyDown={handleModalFieldEnter}
                ariaLabel={t('prodWb.lastMaintenance')}
                fieldSize="semi-compact"
                inputClassName="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 tabular-nums h-9"
              />
            </div>

            <div className="md:col-span-2 space-y-2">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('prodWb.helpersLaborers')}</label>
              <SearchableSelect
                options={employees
                  .filter(e => !(formData.laborerIds || []).includes(e.id))
                  .map(e => ({ id: e.id, name: e.name }))}
                value={helperPickerVal}
                onChange={handleAddHelper}
                onKeyDown={handleModalFieldEnter}
                placeholder={t('prodWb.addHelper')}
              />
              {formData.laborerNames && formData.laborerNames.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {formData.laborerNames.map((name, idx) => (
                    <span
                      key={`${formData.laborerIds?.[idx] || name}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted border border-border text-[11px] font-medium text-foreground"
                    >
                      <span>{name}</span>
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => handleRemoveHelper(idx)}
                        className="text-muted-foreground hover:text-rose-500 cursor-pointer"
                        aria-label={`Remove ${name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </form>
      </EnterpriseModal>

      {/* Employee Profile Modal */}
      <EnterpriseModal
        isOpen={Boolean(selectedEmployee)}
        onClose={() => setSelectedEmployee(null)}
        title={selectedEmployee?.name || 'Employee Profile'}
        subtitle={selectedEmployee?.designation}
        icon={<User className="w-4 h-4" />}
        size="md"
        footer={
          <div className="flex justify-end w-full">
            <button 
              type="button"
              onClick={() => setSelectedEmployee(null)}
              className="px-6 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all cursor-pointer"
            >
              Close Profile
            </button>
          </div>
        }
      >
        {selectedEmployee && (
          <div className="space-y-6">
            <div className="flex flex-col items-center text-center space-y-3">
              <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center border-2 border-primary/20">
                <User className="w-10 h-10 text-primary" />
              </div>
              <div>
                <h2 className="text-xl font-bold uppercase tracking-tight">{selectedEmployee.name}</h2>
                <p className="text-xs text-primary font-bold uppercase tracking-wider">{selectedEmployee.designation}</p>
              </div>
            </div>

            <div className="space-y-4 border-t border-border pt-5">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <p className="text-[10px] text-muted-foreground uppercase font-semibold">Employee ID</p>
                  <p className="text-xs font-bold uppercase tabular-nums">{selectedEmployee.employeeId || 'N/A'}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] text-muted-foreground uppercase font-semibold">Department</p>
                  <p className="text-xs font-bold uppercase">{selectedEmployee.department || 'PRODUCTION'}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] text-muted-foreground uppercase font-semibold">Contact</p>
                  <p className="text-xs font-bold tabular-nums">{selectedEmployee.phone || 'N/A'}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] text-muted-foreground uppercase font-semibold">Email</p>
                  <p className="text-xs font-bold truncate">{selectedEmployee.email || 'N/A'}</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </EnterpriseModal>

      {/* Delete Machine Confirmation Modal */}
      <EnterpriseModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title={t('prodWb.deleteMachineTitle')}
        subtitle={t('common.cannotUndone')}
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        size="md"
        closeOnBackdropClick={!deleting}
        closeOnEsc={!deleting}
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={confirmDeleteBtnRef}
              type="button"
              autoFocus
              disabled={deleting}
              onClick={confirmDelete}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-rose-700 transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
            >
              {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              <span>{deleting ? t('prodWb.deleting') : t('common.confirmDelete')}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-foreground leading-relaxed">
            {t('prodWb.deleteMachineConfirm', {
              name: deleteTarget?.name || '—',
            })}
          </p>
          {deleteTarget?.location && (
            <div className="px-3 py-2 rounded-lg bg-muted/60 border border-border text-xs text-muted-foreground">
              {t('prodWb.location')}: <span className="font-semibold text-foreground">{deleteTarget.location}</span>
            </div>
          )}
        </div>
      </EnterpriseModal>
    </>
  );
}
