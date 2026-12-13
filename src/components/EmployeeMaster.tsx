import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Plus, Trash2, Edit2, Loader2, User, Phone, Mail, Briefcase, Calendar, AlertTriangle } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { useSubscription } from '../hooks/useSubscription';
import { useCacheSync } from '../hooks/useCacheSync';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { SkeletonLoader } from './SkeletonLoader';
import { DateInput } from './DateInput';
import { EmployeeWorkbench } from './payroll/EmployeeWorkbench';
import { isVisibleFocusableElement } from './voucher/types';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { formatNumber } from '../lib/utils';

const getInitialFormData = () => ({
  name: '',
  designation: '',
  department: '',
  phone: '',
  email: '',
  bloodGroup: '',
  presentAddress: '',
  permanentAddress: '',
  nidNumber: '',
  drivingLicense: '',
  passportNo: '',
  bankName: '',
  bankBranch: '',
  bankAccountNumber: '',
  bankRoutingNumber: '',
  fatherName: '',
  motherName: '',
  emergencyContactName: '',
  emergencyContactRelation: '',
  emergencyContactPhone: '',
  emergencyContact2Name: '',
  emergencyContact2Relation: '',
  emergencyContact2Phone: '',
  emergencyContact3Name: '',
  emergencyContact3Relation: '',
  emergencyContact3Phone: '',
  joining_date: new Date().toISOString().split('T')[0],
  salary: '' as string | number,
  status: 'Active',
});

export function EmployeeMaster() {
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const { checkLimit, isUnlimitedLimit } = useSubscription();
  const isWorkbenchMode =
    settings.payrollPageUiStyle === 'workbench' || settings.alterPageUiStyle === 'workbench';

  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<any>(null);
  const [pendingDeleteEmployee, setPendingDeleteEmployee] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');

  const { showNotification } = useNotification();
  const [searchParams, setSearchParams] = useSearchParams();
  const [formData, setFormData] = useState(getInitialFormData);
  const deleteConfirmBtnRef = useRef<HTMLButtonElement>(null);
  const handledQueryRef = useRef<string | null>(null);

  const resetForm = useCallback(() => {
    setFormData(getInitialFormData());
    setEditingEmployee(null);
  }, []);

  const openCreateModal = useCallback(() => {
    resetForm();
    setIsModalOpen(true);
  }, [resetForm]);

  const openEditModal = useCallback((emp: any) => {
    setEditingEmployee(emp);
    setFormData({
      name: emp.name || '',
      designation: emp.designation || '',
      department: emp.department || '',
      phone: emp.phone || '',
      email: emp.email || '',
      bloodGroup: emp.bloodGroup || '',
      presentAddress: emp.presentAddress || '',
      permanentAddress: emp.permanentAddress || '',
      nidNumber: emp.nidNumber || '',
      drivingLicense: emp.drivingLicense || '',
      passportNo: emp.passportNo || '',
      bankName: emp.bankName || '',
      bankBranch: emp.bankBranch || '',
      bankAccountNumber: emp.bankAccountNumber || '',
      bankRoutingNumber: emp.bankRoutingNumber || '',
      fatherName: emp.fatherName || '',
      motherName: emp.motherName || '',
      emergencyContactName: emp.emergencyContactName || '',
      emergencyContactRelation: emp.emergencyContactRelation || '',
      emergencyContactPhone: emp.emergencyContactPhone || '',
      emergencyContact2Name: emp.emergencyContact2Name || '',
      emergencyContact2Relation: emp.emergencyContact2Relation || '',
      emergencyContact2Phone: emp.emergencyContact2Phone || '',
      emergencyContact3Name: emp.emergencyContact3Name || '',
      emergencyContact3Relation: emp.emergencyContact3Relation || '',
      emergencyContact3Phone: emp.emergencyContact3Phone || '',
      joining_date: emp.joining_date || '',
      salary: emp.salary ?? emp.basicSalary ?? '',
      status: emp.status || 'Active',
    });
    setIsModalOpen(true);
  }, []);

  const closeFormModal = useCallback(() => {
    setIsModalOpen(false);
    resetForm();
    if (searchParams.get('new') || searchParams.get('edit')) {
      setSearchParams({}, { replace: true });
    }
  }, [resetForm, searchParams, setSearchParams]);

  useEffect(() => {
    const isNew = searchParams.get('new') === 'true';
    const editId = searchParams.get('edit');
    const queryKey = isNew ? 'new' : editId ? `edit:${editId}` : null;

    if (!queryKey) {
      handledQueryRef.current = null;
      return;
    }

    if (handledQueryRef.current === queryKey) return;

    if (isNew) {
      handledQueryRef.current = queryKey;
      openCreateModal();
      setSearchParams({}, { replace: true });
      return;
    }

    if (editId && employees.length > 0) {
      const target = employees.find((emp) => emp.id === editId);
      if (target) {
        handledQueryRef.current = queryKey;
        openEditModal(target);
        setSearchParams({}, { replace: true });
      }
    }
  }, [searchParams, employees, openCreateModal, openEditModal, setSearchParams]);

  useEffect(() => {
    fetchEmployees();
  }, [user?.companyId]);

  const syncEmployeesFromCache = useCallback(() => {
    if (!user?.companyId) return;
    const snap = erpService.getCachedCollectionSnapshot('employees', user.companyId);
    if (snap) {
      setEmployees(snap);
    }
  }, [user?.companyId]);

  useCacheSync(user?.companyId, ['employees'], syncEmployeesFromCache);

  async function fetchEmployees() {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const data = await erpService.getEmployees(user.companyId);
      setEmployees(data);
    } catch (err: any) {
      console.error('Error fetching employees:', err);
      showNotification(err.message || t('employee.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  }

  const handleModalFieldEnter = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = (e.currentTarget as HTMLElement) || (e.target as HTMLElement | null);
    if (
      !target ||
      target.tagName === 'TEXTAREA' ||
      target.dataset.segmentedDate === 'true' ||
      target.closest('[data-segmented-date="true"]')
    ) {
      return;
    }
    const modalScope = target.closest('[data-enterprise-modal="true"]') as HTMLElement | null;
    if (!modalScope) return;
    e.preventDefault();
    e.stopPropagation();

    const focusables = Array.from(
      modalScope.querySelectorAll<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button[type="submit"]:not([disabled])'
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !user?.companyId || saving) return;

    const numericSalary =
      formData.salary === '' || formData.salary === null || formData.salary === undefined
        ? 0
        : Number(formData.salary);
    const payload = {
      ...formData,
      name: formData.name.trim(),
      salary: Number.isFinite(numericSalary) ? numericSalary : 0,
      basicSalary: Number.isFinite(numericSalary) ? numericSalary : 0,
    };

    setSaving(true);
    try {
      if (!editingEmployee && !isUnlimitedLimit('employees')) {
        const count = await erpService.getCollectionCount('employees', user.companyId);
        if (!checkLimit('employees', count)) {
          setSaving(false);
          return;
        }
      }

      if (editingEmployee) {
        await erpService.updateEmployee(editingEmployee.id, payload, user.companyId);
      } else {
        await erpService.createEmployee(user.companyId, payload);
      }
      showNotification(editingEmployee ? t('employee.updateSuccess') : t('employee.createSuccess'));
      closeFormModal();
      syncEmployeesFromCache();
    } catch (err: any) {
      console.error('Error saving employee:', err);
      showNotification(err.message || t('employee.saveError'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDeleteEmployee || !user?.companyId) return;
    setDeleting(true);
    try {
      await erpService.deleteEmployee(pendingDeleteEmployee.id, user.companyId);
      if (editingEmployee?.id === pendingDeleteEmployee.id) {
        closeFormModal();
      }
      setPendingDeleteEmployee(null);
      showNotification(t('employee.deleteSuccess'));
      syncEmployeesFromCache();
    } catch (err: any) {
      console.error('Error deleting employee:', err);
      showNotification(err.message || t('employee.deleteError'), 'error');
    } finally {
      setDeleting(false);
    }
  }, [pendingDeleteEmployee, user?.companyId, editingEmployee?.id, closeFormModal, showNotification, t, syncEmployeesFromCache]);

  useEffect(() => {
    if (!pendingDeleteEmployee) return;
    const raf = requestAnimationFrame(() => {
      deleteConfirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !deleting) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'BUTTON' && document.activeElement?.getAttribute('data-confirm-cancel') === 'true') {
          return;
        }
        e.preventDefault();
        handleConfirmDelete();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingDeleteEmployee, deleting, handleConfirmDelete]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((emp) => {
      const dept = String(emp.department || '').trim();
      if (dept) set.add(dept);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      const status = String(emp.status || 'Active');
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      const dept = String(emp.department || '').trim();
      if (departmentFilter !== 'all' && dept !== departmentFilter) return false;
      if (!q) return true;
      return (
        String(emp.name || '').toLowerCase().includes(q) ||
        String(emp.designation || '').toLowerCase().includes(q) ||
        String(emp.department || '').toLowerCase().includes(q) ||
        String(emp.phone || '').toLowerCase().includes(q) ||
        String(emp.email || '').toLowerCase().includes(q)
      );
    });
  }, [employees, searchQuery, statusFilter, departmentFilter]);

  const baseCurrencySymbol = settings.baseCurrencySymbol || '৳';

  const buildEmployeeExportMeta = () => {
    const title = t('employee.title');
    const subtitle = t('employee.recordsCount', { count: filteredEmployees.length });
    return {
      title,
      subtitle,
      fileName: 'Employees_Directory',
      sheetName: 'Employees',
      columns: [
        { label: '#', align: 'center' as const, width: '6%' },
        { label: t('employee.name'), align: 'left' as const, width: '20%' },
        { label: t('employee.designation'), align: 'left' as const, width: '16%' },
        { label: t('employee.department'), align: 'left' as const, width: '14%' },
        { label: t('employee.colContact'), align: 'left' as const, width: '16%' },
        { label: t('employee.joiningDate'), align: 'left' as const, width: '10%' },
        { label: t('employee.salary'), align: 'right' as const, width: '10%' },
        { label: t('employee.status'), align: 'center' as const, width: '8%' },
      ],
      rows: filteredEmployees.map((emp, idx) => {
        const salaryVal = Number(emp.salary ?? emp.basicSalary ?? 0);
        const contact = [emp.phone, emp.email].filter(Boolean).join(' / ') || '—';
        return {
          cells: [
            String(idx + 1),
            String(emp.name || ''),
            String(emp.designation || '—'),
            String(emp.department || '—'),
            contact,
            String(emp.joining_date || '—'),
            salaryVal > 0 ? `${baseCurrencySymbol} ${formatNumber(salaryVal)}` : '—',
            String(emp.status || 'Active'),
          ],
          excelRow: {
            '#': idx + 1,
            [t('employee.name')]: emp.name || '',
            [t('employee.designation')]: emp.designation || '',
            [t('employee.department')]: emp.department || '',
            [t('employee.colContact')]: contact === '—' ? '' : contact,
            [t('employee.joiningDate')]: emp.joining_date || '',
            [t('employee.salary')]: salaryVal,
            [t('employee.status')]: emp.status || 'Active',
          },
        };
      }),
    };
  };

  const buildEmployeePrintHtml = () => {
    const meta = buildEmployeeExportMeta();
    return buildReportPrintHtml({
      title: meta.title,
      subtitle: meta.subtitle,
      settings,
      company,
      sections: [
        {
          columns: meta.columns,
          rows: meta.rows.map((r) => ({ cells: r.cells })),
        },
      ],
    });
  };

  const handleExportExcel = () => {
    const meta = buildEmployeeExportMeta();
    exportStructuredExcel({
      fileName: meta.fileName,
      sheetName: meta.sheetName,
      title: meta.title,
      subtitle: meta.subtitle,
      headers: meta.columns.map((c) => c.label),
      rows: meta.rows.map((r) => r.excelRow),
      settings,
      company,
    });
  };

  const handlePrint = () => {
    executePrint(buildEmployeePrintHtml());
  };

  const handleDownloadPDF = () => {
    const meta = buildEmployeeExportMeta();
    printToPDF({
      title: meta.title,
      subtitle: meta.subtitle,
      fileName: meta.fileName,
      htmlContent: buildEmployeePrintHtml(),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const meta = buildEmployeeExportMeta();
    shareReportViaEmail({
      title: meta.title,
      subtitle: meta.subtitle,
      settings,
      company,
      summaryLines: [
        t('alterWb.emailTotalRows', { count: meta.rows.length }),
        '',
        ...meta.rows.slice(0, 15).map((r) => `- ${r.cells.slice(1).join(' | ')}`),
        ...(meta.rows.length > 15 ? [t('alterWb.emailMoreRows', { count: meta.rows.length - 15 })] : []),
      ],
    });
  };

  return (
    <>
      {isWorkbenchMode ? (
        <EmployeeWorkbench
          employees={employees}
          filteredEmployees={filteredEmployees}
          departments={departments}
          loading={loading}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          departmentFilter={departmentFilter}
          onDepartmentFilterChange={setDepartmentFilter}
          baseCurrencySymbol={baseCurrencySymbol}
          onCreateNew={openCreateModal}
          onEditEmployee={openEditModal}
          onDeleteEmployee={(emp) => setPendingDeleteEmployee(emp)}
          onRefresh={fetchEmployees}
          onResetFilters={() => {
            setSearchQuery('');
            setStatusFilter('all');
            setDepartmentFilter('all');
          }}
          onExportExcel={handleExportExcel}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onEmailReport={handleEmailReport}
          isModalOpen={isModalOpen || Boolean(pendingDeleteEmployee)}
        />
      ) : (
        <div className="h-full flex flex-col overflow-hidden bg-background transition-colors">
          <div className="flex-none px-4 lg:px-6 pt-4 lg:pt-6 pb-4 bg-background border-b border-border flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <h1 className="text-xl lg:text-2xl font-bold text-foreground uppercase tracking-tight">{t('employee.title')}</h1>
            <button
              onClick={openCreateModal}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" /> {t('employee.add')}
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-6">
            {loading && employees.length === 0 ? (
              <SkeletonLoader type="cards" pageKey="payroll" isFullPage={false} />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {employees.map((emp) => (
                  <div key={emp.id} className="bg-card border border-border rounded-xl p-4 space-y-4 hover:border-primary/40 transition-colors group relative overflow-hidden shadow-[var(--shadow-surface)]">
                    <div className={`absolute top-0 right-0 w-1 h-full ${emp.status === 'Active' ? 'bg-emerald-500' : 'bg-muted-foreground/40'}`} />

                    <div className="flex justify-between items-start">
                      <div className="flex items-start gap-3">
                        <div className="p-2 bg-primary/10 text-primary rounded-lg">
                          <User className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-foreground uppercase tracking-tight">{emp.name}</h3>
                          <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider">{emp.designation}</p>
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(emp)}
                          aria-label={`${t('common.edit')} ${emp.name}`}
                          className="p-1.5 text-gray-400 hover:text-foreground transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteEmployee(emp)}
                          aria-label={`${t('common.delete')} ${emp.name}`}
                          className="p-1.5 text-gray-400 hover:text-rose-500 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-border/50">
                      <div className="flex items-center gap-2 text-[10px] text-gray-500">
                        <Briefcase className="w-3 h-3" />
                        <span>{emp.department}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-gray-500">
                        <Phone className="w-3 h-3" />
                        <span>{emp.phone}</span>
                      </div>
                      {emp.email && (
                        <div className="flex items-center gap-2 text-[10px] text-gray-500">
                          <Mail className="w-3 h-3" />
                          <span className="truncate">{emp.email}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-[10px] text-gray-500">
                        <Calendar className="w-3 h-3" />
                        <span>{t('employee.joiningDate')}: {emp.joining_date}</span>
                      </div>
                    </div>
                  </div>
                ))}
                {employees.length === 0 && (
                  <div className="col-span-full py-20 text-center border border-dashed border-border text-gray-500 uppercase text-[10px] tracking-widest">
                    {t('employee.noEmployees')}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Employee Modal */}
      <EnterpriseModal
        isOpen={isModalOpen}
        onClose={() => {
          if (!saving) closeFormModal();
        }}
        title={editingEmployee ? t('employee.edit') : t('employee.add')}
        icon={<User className="w-4 h-4" />}
        size="xl"
        closeOnBackdropClick={!saving}
        closeOnEsc={!saving}
        footer={
          <div className="flex items-center justify-between gap-3 w-full">
            <div>
              {editingEmployee && (
                <button
                  type="button"
                  data-modal-cancel="true"
                  disabled={saving}
                  onClick={() => setPendingDeleteEmployee(editingEmployee)}
                  className="px-3.5 py-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-600 hover:text-white transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('common.delete')}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                data-modal-cancel="true"
                disabled={saving}
                onClick={() => {
                  if (!saving) closeFormModal();
                }}
                className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                form="employee-form"
                disabled={saving || !formData.name.trim()}
                className="px-6 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t('employee.saveData')}
              </button>
            </div>
          </div>
        }
      >
        <form id="employee-form" onSubmit={handleSubmit} className="space-y-8">
          {/* Basic Information */}
          <div className="space-y-4">
            <h4 className="text-[10px] font-bold uppercase tracking-widest text-emerald-500 border-b border-emerald-500/20 pb-1">{t('common.basicInfo')}</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.name')}</label>
                  <input
                    autoFocus
                    type="text"
                    required
                    value={formData.name}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                    placeholder={t('employee.namePlaceholder')}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.designation')}</label>
                  <input
                    type="text"
                    value={formData.designation}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                    placeholder={t('employee.designationPlaceholder')}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.department')}</label>
                  <input
                    type="text"
                    value={formData.department}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                    placeholder={t('employee.departmentPlaceholder')}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.bloodGroup')}</label>
                  <select
                    value={formData.bloodGroup}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, bloodGroup: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                  >
                    <option value="">{t('employee.selectGroup')}</option>
                    {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.phone')}</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors tabular-nums"
                    placeholder={t('employee.phonePlaceholder')}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.email')}</label>
                  <input
                    type="email"
                    value={formData.email}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                    placeholder={t('employee.emailPlaceholder')}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.joiningDate')}</label>
                  <DateInput
                    value={formData.joining_date}
                    onChange={(val) => setFormData({ ...formData, joining_date: val })}
                    ariaLabel={t('employee.joiningDate')}
                    inputClassName="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 h-[42px] text-sm outline-none focus:border-primary transition-colors"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.status')}</label>
                  <select
                    value={formData.status}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                  >
                    <option value="Active">{t('employee.active')}</option>
                    <option value="Inactive">{t('employee.inactive')}</option>
                    <option value="On Leave">{t('employee.onLeave')}</option>
                    <option value="Resigned">{t('employee.resigned')}</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Identification */}
          <div className="space-y-4">
            <h4 className="text-[10px] font-bold uppercase tracking-widest text-emerald-500 border-b border-emerald-500/20 pb-1">{t('employee.identification')}</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-4">
              <div className="space-y-2">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.fatherName')}</label>
                <input
                  type="text"
                  value={formData.fatherName}
                  onKeyDown={handleModalFieldEnter}
                  onChange={(e) => setFormData({ ...formData, fatherName: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.motherName')}</label>
                <input
                  type="text"
                  value={formData.motherName}
                  onKeyDown={handleModalFieldEnter}
                  onChange={(e) => setFormData({ ...formData, motherName: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.nidNumber')}</label>
                <input
                  type="text"
                  value={formData.nidNumber}
                  onKeyDown={handleModalFieldEnter}
                  onChange={(e) => setFormData({ ...formData, nidNumber: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors tabular-nums"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.drivingLicense')}</label>
                <input
                  type="text"
                  value={formData.drivingLicense}
                  onKeyDown={handleModalFieldEnter}
                  onChange={(e) => setFormData({ ...formData, drivingLicense: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.passportNo')}</label>
                <input
                  type="text"
                  value={formData.passportNo}
                  onKeyDown={handleModalFieldEnter}
                  onChange={(e) => setFormData({ ...formData, passportNo: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Address Details */}
          <div className="space-y-4">
            <h4 className="text-[10px] font-bold uppercase tracking-widest text-emerald-500 border-b border-emerald-500/20 pb-1">{t('employee.addressDetails')}</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.presentAddress')}</label>
                <textarea
                  value={formData.presentAddress}
                  onChange={(e) => setFormData({ ...formData, presentAddress: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors h-20 resize-none"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.permanentAddress')}</label>
                <textarea
                  value={formData.permanentAddress}
                  onChange={(e) => setFormData({ ...formData, permanentAddress: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors h-20 resize-none"
                />
              </div>
            </div>
          </div>

          {/* Bank Details */}
          <div className="space-y-4">
            <h4 className="text-[10px] font-bold uppercase tracking-widest text-emerald-500 border-b border-emerald-500/20 pb-1">{t('employee.bankDetails')}</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.bankName')}</label>
                <input
                  type="text"
                  value={formData.bankName}
                  onKeyDown={handleModalFieldEnter}
                  onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.branchName')}</label>
                <input
                  type="text"
                  value={formData.bankBranch}
                  onKeyDown={handleModalFieldEnter}
                  onChange={(e) => setFormData({ ...formData, bankBranch: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.bankAccount')}</label>
                <input
                  type="text"
                  value={formData.bankAccountNumber}
                  onKeyDown={handleModalFieldEnter}
                  onChange={(e) => setFormData({ ...formData, bankAccountNumber: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors tabular-nums"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.bankRouting')}</label>
                <input
                  type="text"
                  value={formData.bankRoutingNumber}
                  onKeyDown={handleModalFieldEnter}
                  onChange={(e) => setFormData({ ...formData, bankRoutingNumber: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Emergency Contacts */}
          <div className="space-y-6">
            <div className="space-y-4">
              <h4 className="text-[10px] font-bold uppercase tracking-widest text-emerald-500 border-b border-emerald-500/20 pb-1">{t('employee.emergencyContact')} 1</h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.contactName')}</label>
                  <input
                    type="text"
                    value={formData.emergencyContactName}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, emergencyContactName: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.emergencyRelation')}</label>
                  <input
                    type="text"
                    value={formData.emergencyContactRelation}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, emergencyContactRelation: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.emergencyPhone')}</label>
                  <input
                    type="text"
                    value={formData.emergencyContactPhone}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, emergencyContactPhone: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="text-[10px] font-bold uppercase tracking-widest text-emerald-500 border-b border-emerald-500/20 pb-1">{t('employee.emergencyContact')} 2</h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.contactName')}</label>
                  <input
                    type="text"
                    value={formData.emergencyContact2Name}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, emergencyContact2Name: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.emergencyRelation')}</label>
                  <input
                    type="text"
                    value={formData.emergencyContact2Relation}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, emergencyContact2Relation: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.emergencyPhone')}</label>
                  <input
                    type="text"
                    value={formData.emergencyContact2Phone}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, emergencyContact2Phone: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="text-[10px] font-bold uppercase tracking-widest text-emerald-500 border-b border-emerald-500/20 pb-1">{t('employee.emergencyContact')} 3</h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.contactName')}</label>
                  <input
                    type="text"
                    value={formData.emergencyContact3Name}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, emergencyContact3Name: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.emergencyRelation')}</label>
                  <input
                    type="text"
                    value={formData.emergencyContact3Relation}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, emergencyContact3Relation: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('employee.emergencyPhone')}</label>
                  <input
                    type="text"
                    value={formData.emergencyContact3Phone}
                    onKeyDown={handleModalFieldEnter}
                    onChange={(e) => setFormData({ ...formData, emergencyContact3Phone: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors tabular-nums"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('employee.salary')}</label>
            <input
              type="number"
              value={formData.salary}
              onFocus={(e) => e.target.value === '0' && e.target.select()}
              onKeyDown={handleModalFieldEnter}
              onChange={(e) => setFormData({ ...formData, salary: e.target.value })}
              className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors tabular-nums"
              placeholder="0.00"
            />
          </div>
        </form>
      </EnterpriseModal>

      {/* Delete Confirmation Modal */}
      <EnterpriseModal
        isOpen={Boolean(pendingDeleteEmployee)}
        onClose={() => !deleting && setPendingDeleteEmployee(null)}
        title={t('common.confirmDeletion')}
        subtitle={t('common.cannotUndone')}
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        size="md"
        footer={
          <div className="flex justify-end gap-3 w-full">
            <button
              type="button"
              data-confirm-cancel="true"
              disabled={deleting}
              onClick={() => setPendingDeleteEmployee(null)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={deleteConfirmBtnRef}
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="flex items-center gap-2 px-5 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-rose-500 transition-all disabled:opacity-50 cursor-pointer"
            >
              {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              {t('common.confirmDelete')}
            </button>
          </div>
        }
      >
        <p className="text-sm text-foreground leading-relaxed">
          {t('employee.deleteConfirmText', { name: pendingDeleteEmployee?.name || '' })}
        </p>
      </EnterpriseModal>
    </>
  );
}
