import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Layers, Loader2, Trash2 } from 'lucide-react';
import { erpService, deduplicateByName } from '../../services/erpService';
import { useLanguage } from '../../contexts/LanguageContext';
import { useNotification } from '../../contexts/NotificationContext';
import { EnterpriseModal } from '../ui/EnterpriseModal';
import { isVisibleFocusableElement } from '../voucher/types';

export type InlineMasterCategory =
  | 'groups'
  | 'voucher_types'
  | 'payroll_voucher_types'
  | 'stock_groups'
  | 'stock_categories'
  | 'units'
  | 'employee_categories'
  | 'employee_groups'
  | 'attendance_types'
  | 'pay_heads';

export const INLINE_EDITABLE_MASTER_CATEGORIES: ReadonlyArray<string> = [
  'groups',
  'voucher_types',
  'payroll_voucher_types',
  'stock_groups',
  'stock_categories',
  'units',
  'employee_categories',
  'employee_groups',
  'attendance_types',
  'pay_heads',
];

export const isInlineMasterCategory = (id?: string | null): id is InlineMasterCategory =>
  Boolean(id && INLINE_EDITABLE_MASTER_CATEGORIES.includes(id));

export async function deleteInlineMasterItem(
  category: InlineMasterCategory,
  id: string,
  companyId: string
) {
  switch (category) {
    case 'groups':
      return erpService.deleteLedgerGroup(id, companyId);
    case 'voucher_types':
    case 'payroll_voucher_types':
      return erpService.deleteVoucherType(id, companyId);
    case 'stock_groups':
      return erpService.deleteStockGroup(id, companyId);
    case 'stock_categories':
      return erpService.deleteStockCategory(id, companyId);
    case 'employee_categories':
      return erpService.deleteEmployeeCategory(id, companyId);
    case 'employee_groups':
      return erpService.deleteEmployeeGroup(id, companyId);
    case 'attendance_types':
      return erpService.deleteAttendanceType(id, companyId);
    case 'pay_heads':
      return erpService.deletePayHead(id, companyId);
    case 'units':
      return erpService.deleteUnit(id, companyId);
  }
}

const ACCOUNTING_BASE_VOUCHER_TYPES = [
  'Sales',
  'Purchase',
  'Payment',
  'Receipt',
  'Contra',
  'Journal',
  'Debit Note',
  'Credit Note',
  'Stock Transfer',
  'Physical Stock',
  'Stock Journal',
  'Delivery Note',
  'Receipt Note',
  'Material In',
  'Material Out',
];

const PAYROLL_BASE_VOUCHER_TYPES = ['Payroll', 'Attendance'];

const ATTENDANCE_TYPE_OPTIONS = [
  'Attendance/Leave with Pay',
  'Leave without Pay',
  'Production',
  'User Defined Calendar Type',
];

const ATTENDANCE_PERIOD_OPTIONS = ['Days', 'Hours', 'Units'];

interface MasterInlineFormModalProps {
  isOpen: boolean;
  category: InlineMasterCategory | null;
  categoryLabel: string;
  companyId?: string;
  editingItem: any | null;
  existingItems?: any[];
  onClose: () => void;
  onSaved?: (savedItem: any, isNew: boolean) => void;
  onDeleted?: (deletedId: string) => void;
}

const getDefaultFormData = (catId: InlineMasterCategory | null, item?: any) => {
  if (item) {
    return {
      ...item,
      ...(catId === 'groups'
        ? {
            nature: item.nature || 'Asset',
            parent_id: item.parent_id || item.parent_group_id || '',
            parent_name: item.parent_name || item.parent || '',
            alias: item.alias || '',
            description: item.description || '',
          }
        : {}),
      ...(catId === 'voucher_types'
        ? {
            base_type: item.base_type || 'Sales',
            prefix: item.prefix || '',
            description: item.description || '',
          }
        : {}),
      ...(catId === 'payroll_voucher_types'
        ? {
            base_type: PAYROLL_BASE_VOUCHER_TYPES.includes(item.base_type)
              ? item.base_type
              : 'Payroll',
            prefix: item.prefix || '',
            description: item.description || '',
            module: 'payroll',
          }
        : {}),
      ...(catId === 'stock_groups'
        ? {
            parent_group_id: item.parent_group_id || item.parent_id || '',
            parent_group: item.parent_group || item.parent_name || '',
            should_quantities_be_added: Boolean(item.should_quantities_be_added ?? true),
            description: item.description || '',
          }
        : {}),
      ...(catId === 'stock_categories'
        ? {
            parent_category_id: item.parent_category_id || item.parentId || '',
            parent_category: item.parent_category || '',
            description: item.description || '',
          }
        : {}),
      ...(catId === 'units'
        ? {
            formal_name: item.formal_name || '',
            decimal_places: item.decimal_places ?? 0,
          }
        : {}),
      ...(catId === 'employee_categories'
        ? {
            allocate_revenue: item.allocate_revenue !== false,
            allocate_non_revenue: Boolean(item.allocate_non_revenue),
            description: item.description || '',
          }
        : {}),
      ...(catId === 'employee_groups'
        ? {
            category_id: item.category_id || '',
            category_name: item.category_name || '',
            parent_group_id: item.parent_group_id || item.parent_id || '',
            parent_group: item.parent_group || '',
            description: item.description || '',
          }
        : {}),
      ...(catId === 'attendance_types'
        ? {
            attendance_type: item.attendance_type || 'Attendance/Leave with Pay',
            period_type: item.period_type || 'Days',
            description: item.description || '',
          }
        : {}),
      ...(catId === 'pay_heads'
        ? {
            type: item.type || 'Earning',
            calculationType: item.calculationType || 'Fixed',
            basePayHeadId: item.basePayHeadId || '',
            percentage: item.percentage ?? '',
            ratePerHour: item.ratePerHour ?? '',
            expenseLedgerId: item.expenseLedgerId || '',
            description: item.description || '',
          }
        : {}),
    };
  }

  switch (catId) {
    case 'groups':
      return { name: '', nature: 'Asset', parent_id: '', parent_name: '', alias: '', description: '' };
    case 'voucher_types':
      return { name: '', base_type: 'Sales', prefix: '', description: '' };
    case 'payroll_voucher_types':
      return { name: '', base_type: 'Payroll', prefix: '', description: '', module: 'payroll' };
    case 'stock_groups':
      return {
        name: '',
        parent_group_id: '',
        parent_group: '',
        should_quantities_be_added: true,
        description: '',
      };
    case 'stock_categories':
      return { name: '', parent_category_id: '', parent_category: '', description: '' };
    case 'units':
      return { name: '', formal_name: '', decimal_places: 0 };
    case 'employee_categories':
      return { name: '', allocate_revenue: true, allocate_non_revenue: false, description: '' };
    case 'employee_groups':
      return {
        name: '',
        category_id: '',
        category_name: '',
        parent_group_id: '',
        parent_group: '',
        description: '',
      };
    case 'attendance_types':
      return {
        name: '',
        attendance_type: 'Attendance/Leave with Pay',
        period_type: 'Days',
        description: '',
      };
    case 'pay_heads':
      return {
        name: '',
        type: 'Earning',
        calculationType: 'Fixed',
        basePayHeadId: '',
        percentage: '',
        ratePerHour: '',
        expenseLedgerId: '',
        description: '',
      };
    default:
      return { name: '' };
  }
};

export const MasterInlineFormModal: React.FC<MasterInlineFormModalProps> = ({
  isOpen,
  category,
  categoryLabel,
  companyId,
  editingItem,
  existingItems = [],
  onClose,
  onSaved,
  onDeleted,
}) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [formData, setFormData] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);
  const [employeeCategories, setEmployeeCategories] = useState<any[]>([]);
  const [expenseLedgers, setExpenseLedgers] = useState<any[]>([]);
  const deleteConfirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isOpen && category) {
      setFormData(getDefaultFormData(category, editingItem));
      setPendingDelete(null);
    }
  }, [isOpen, category, editingItem]);

  useEffect(() => {
    if (!isOpen || !companyId) return;
    if (category === 'employee_groups') {
      const snap = erpService.getCachedCollectionSnapshot('employee_categories', companyId);
      if (snap) {
        setEmployeeCategories(deduplicateByName(snap));
      } else {
        erpService
          .getEmployeeCategories(companyId)
          .then((list) => setEmployeeCategories(deduplicateByName(list || [])))
          .catch(() => {});
      }
    } else if (category === 'pay_heads') {
      const snap = erpService.getCachedCollectionSnapshot('ledgers', companyId);
      const filterExpense = (list: any[]) =>
        (list || []).filter(
          (l: any) =>
            l.nature === 'Expense' ||
            String(l.group_name || l.ledger_groups?.name || '')
              .toLowerCase()
              .includes('expense')
        );
      if (snap) {
        setExpenseLedgers(filterExpense(snap));
      } else {
        erpService
          .getLedgers(companyId)
          .then((list) => setExpenseLedgers(filterExpense(list || [])))
          .catch(() => {});
      }
    }
  }, [isOpen, category, companyId]);

  const handleFieldEnter = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = (e.currentTarget as HTMLElement) || (e.target as HTMLElement | null);
    if (!target || target.tagName === 'TEXTAREA') return;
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
    if (!category || !companyId || !String(formData.name || '').trim()) return;

    let payload: any = { ...formData, name: String(formData.name || '').trim() };
    if (category === 'units') {
      payload.decimal_places = Math.max(0, Math.min(6, Number(payload.decimal_places ?? 0)));
    } else if (category === 'payroll_voucher_types') {
      payload.module = 'payroll';
      payload.base_type = PAYROLL_BASE_VOUCHER_TYPES.includes(payload.base_type)
        ? payload.base_type
        : 'Payroll';
    } else if (category === 'pay_heads') {
      payload = {
        name: payload.name,
        type: payload.type || 'Earning',
        calculationType: payload.calculationType || 'Fixed',
        basePayHeadId: payload.calculationType === 'Percentage' ? payload.basePayHeadId || null : null,
        percentage: payload.calculationType === 'Percentage' ? Number(payload.percentage) || 0 : 0,
        ratePerHour: payload.calculationType === 'On Overtime' ? Number(payload.ratePerHour) || 0 : 0,
        expenseLedgerId: payload.expenseLedgerId || null,
        description: payload.description || '',
      };
    }

    setSaving(true);
    try {
      let saved: any = null;
      const shouldCreate = !editingItem || Boolean(editingItem?.isSynthetic);

      if (!shouldCreate) {
        switch (category) {
          case 'groups':
            saved = await erpService.updateLedgerGroup(editingItem.id, payload, companyId);
            break;
          case 'voucher_types':
          case 'payroll_voucher_types':
            saved = await erpService.updateVoucherType(editingItem.id, payload, companyId);
            break;
          case 'stock_groups':
            saved = await erpService.updateStockGroup(editingItem.id, payload, companyId);
            break;
          case 'stock_categories':
            saved = await erpService.updateStockCategory(editingItem.id, payload, companyId);
            break;
          case 'employee_categories':
            saved = await erpService.updateEmployeeCategory(editingItem.id, payload, companyId);
            break;
          case 'employee_groups':
            saved = await erpService.updateEmployeeGroup(editingItem.id, payload, companyId);
            break;
          case 'attendance_types':
            saved = await erpService.updateAttendanceType(editingItem.id, payload, companyId);
            break;
          case 'pay_heads':
            saved = await erpService.updatePayHead(editingItem.id, payload, companyId);
            break;
          case 'units':
            saved = await erpService.updateUnit(editingItem.id, payload, companyId);
            break;
        }
        showNotification(t('common.updateSuccess'));
      } else {
        switch (category) {
          case 'groups':
            saved = await erpService.createLedgerGroup(companyId, payload);
            break;
          case 'voucher_types':
          case 'payroll_voucher_types':
            saved = await erpService.createVoucherType(companyId, payload);
            break;
          case 'stock_groups':
            saved = await erpService.createStockGroup(companyId, payload);
            break;
          case 'stock_categories':
            saved = await erpService.createStockCategory(companyId, payload);
            break;
          case 'employee_categories':
            saved = await erpService.createEmployeeCategory(companyId, payload);
            break;
          case 'employee_groups':
            saved = await erpService.createEmployeeGroup(companyId, payload);
            break;
          case 'attendance_types':
            saved = await erpService.createAttendanceType(companyId, payload);
            break;
          case 'pay_heads':
            saved = await erpService.createPayHead(companyId, payload);
            break;
          case 'units':
            saved = await erpService.createUnit(companyId, payload);
            break;
        }
        showNotification(t('common.createSuccess'));
      }

      onClose();
      onSaved?.(saved, shouldCreate);
    } catch (error: any) {
      console.error('Error saving inline master item:', error);
      showNotification(error?.message || t('alterWb.saveError'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDelete || !category || !companyId) return;
    setDeleting(true);
    try {
      switch (category) {
        case 'groups':
          await erpService.deleteLedgerGroup(pendingDelete.id, companyId);
          break;
        case 'voucher_types':
        case 'payroll_voucher_types':
          await erpService.deleteVoucherType(pendingDelete.id, companyId);
          break;
        case 'stock_groups':
          await erpService.deleteStockGroup(pendingDelete.id, companyId);
          break;
        case 'stock_categories':
          await erpService.deleteStockCategory(pendingDelete.id, companyId);
          break;
        case 'employee_categories':
          await erpService.deleteEmployeeCategory(pendingDelete.id, companyId);
          break;
        case 'employee_groups':
          await erpService.deleteEmployeeGroup(pendingDelete.id, companyId);
          break;
        case 'attendance_types':
          await erpService.deleteAttendanceType(pendingDelete.id, companyId);
          break;
        case 'pay_heads':
          await erpService.deletePayHead(pendingDelete.id, companyId);
          break;
        case 'units':
          await erpService.deleteUnit(pendingDelete.id, companyId);
          break;
      }
      const deletedId = pendingDelete.id;
      setPendingDelete(null);
      onClose();
      showNotification(t('common.deleteSuccess'));
      onDeleted?.(deletedId);
    } catch (error: any) {
      console.error('Error deleting inline master record:', error);
      showNotification(error?.message || t('alterWb.deleteError'), 'error');
    } finally {
      setDeleting(false);
    }
  }, [pendingDelete, category, companyId, onClose, showNotification, t, onDeleted]);

  useEffect(() => {
    if (!pendingDelete) return;
    const raf = requestAnimationFrame(() => {
      deleteConfirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !deleting) {
        const activeEl = document.activeElement;
        if (
          activeEl?.tagName === 'BUTTON' &&
          (activeEl.getAttribute('data-confirm-cancel') === 'true' ||
            activeEl.getAttribute('aria-label') === 'Close modal')
        ) {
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
  }, [pendingDelete, deleting, handleConfirmDelete]);

  const otherExistingItems = useMemo(
    () => (existingItems || []).filter((it) => it && it.id !== editingItem?.id && it.name),
    [existingItems, editingItem?.id]
  );

  const canDeleteEditingItem = Boolean(editingItem && !editingItem.isSynthetic);

  return (
    <>
      <EnterpriseModal
        isOpen={isOpen}
        onClose={() => !saving && onClose()}
        title={`${editingItem ? t('common.edit') : t('alterWb.createTitle')} ${categoryLabel}`}
        icon={<Layers className="w-4 h-4" />}
        size="md"
        footer={
          <div className="flex items-center justify-between gap-3 w-full">
            <div>
              {canDeleteEditingItem && (
                <button
                  type="button"
                  data-modal-cancel="true"
                  onClick={() => setPendingDelete(editingItem)}
                  className="px-3.5 py-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-600 hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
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
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                form="shared-master-inline-form"
                disabled={saving || !String(formData.name || '').trim()}
                className="px-6 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t('common.save')}
              </button>
            </div>
          </div>
        }
      >
        <form id="shared-master-inline-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
              {t('common.name')}
            </label>
            <input
              autoFocus
              type="text"
              required
              value={formData.name || ''}
              onKeyDown={handleFieldEnter}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
            />
          </div>

          {category === 'groups' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.natureLabel')}
                  </label>
                  <select
                    value={formData.nature || 'Asset'}
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => setFormData({ ...formData, nature: e.target.value })}
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                  >
                    <option value="Asset">{t('alterWb.nature.Asset')}</option>
                    <option value="Liability">{t('alterWb.nature.Liability')}</option>
                    <option value="Income">{t('alterWb.nature.Income')}</option>
                    <option value="Expense">{t('alterWb.nature.Expense')}</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.parentGroupLabel')}
                  </label>
                  <select
                    value={formData.parent_id || ''}
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => {
                      const chosen = otherExistingItems.find((g) => g.id === e.target.value);
                      setFormData({
                        ...formData,
                        parent_id: chosen?.id || '',
                        parent_name: chosen?.name || '',
                        ...(chosen?.nature ? { nature: chosen.nature } : {}),
                      });
                    }}
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                  >
                    <option value="">{t('alterWb.noParentCategory')}</option>
                    {otherExistingItems.map((grp) => (
                      <option key={grp.id} value={grp.id}>
                        {grp.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.aliasLabel')}
                </label>
                <input
                  type="text"
                  value={formData.alias || ''}
                  onKeyDown={handleFieldEnter}
                  onChange={(e) => setFormData({ ...formData, alias: e.target.value })}
                  placeholder={t('alterWb.aliasPlaceholder')}
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.descriptionLabel')}
                </label>
                <textarea
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder={t('alterWb.descriptionPlaceholder')}
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground h-20 resize-none"
                />
              </div>
            </>
          )}

          {(category === 'voucher_types' || category === 'payroll_voucher_types') && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.baseTypeLabel')}
                  </label>
                  <select
                    value={
                      formData.base_type ||
                      (category === 'payroll_voucher_types' ? 'Payroll' : 'Sales')
                    }
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => setFormData({ ...formData, base_type: e.target.value })}
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                  >
                    {(category === 'payroll_voucher_types'
                      ? PAYROLL_BASE_VOUCHER_TYPES
                      : ACCOUNTING_BASE_VOUCHER_TYPES
                    ).map((bt) => (
                      <option key={bt} value={bt}>
                        {bt}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.prefixLabel')}
                  </label>
                  <input
                    type="text"
                    value={formData.prefix || ''}
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => setFormData({ ...formData, prefix: e.target.value })}
                    placeholder={
                      category === 'payroll_voucher_types'
                        ? t('alterWb.payrollPrefixPlaceholder')
                        : t('alterWb.prefixPlaceholder')
                    }
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.descriptionLabel')}
                </label>
                <textarea
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder={t('alterWb.descriptionPlaceholder')}
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground h-20 resize-none"
                />
              </div>
            </>
          )}

          {category === 'stock_groups' && (
            <>
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.parentGroupLabel')}
                </label>
                <select
                  value={formData.parent_group_id || ''}
                  onKeyDown={handleFieldEnter}
                  onChange={(e) => {
                    const chosen = otherExistingItems.find((g) => g.id === e.target.value);
                    setFormData({
                      ...formData,
                      parent_group_id: chosen?.id || '',
                      parent_group: chosen?.name || '',
                    });
                  }}
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                >
                  <option value="">{t('alterWb.noParentCategory')}</option>
                  {otherExistingItems.map((grp) => (
                    <option key={grp.id} value={grp.id}>
                      {grp.name}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border bg-muted/30 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(formData.should_quantities_be_added)}
                  onChange={(e) =>
                    setFormData({ ...formData, should_quantities_be_added: e.target.checked })
                  }
                  className="w-4 h-4 accent-primary rounded"
                />
                <span className="text-xs font-medium text-foreground">
                  {t('alterWb.shouldQuantitiesAddedLabel')}
                </span>
              </label>
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.descriptionLabel')}
                </label>
                <textarea
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder={t('alterWb.descriptionPlaceholder')}
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground h-20 resize-none"
                />
              </div>
            </>
          )}

          {category === 'stock_categories' && (
            <>
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.parentCategoryLabel')}
                </label>
                {(() => {
                  const selectedParent =
                    otherExistingItems.find((cat) => cat.id === formData.parent_category_id) ||
                    otherExistingItems.find(
                      (cat) => cat.name && cat.name === formData.parent_category
                    );
                  return (
                    <select
                      value={selectedParent?.id || ''}
                      onKeyDown={handleFieldEnter}
                      onChange={(e) => {
                        const chosen = otherExistingItems.find((cat) => cat.id === e.target.value);
                        setFormData({
                          ...formData,
                          parent_category_id: chosen?.id || '',
                          parent_category: chosen?.name || '',
                        });
                      }}
                      className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                    >
                      <option value="">{t('alterWb.noParentCategory')}</option>
                      {otherExistingItems.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  );
                })()}
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.descriptionLabel')}
                </label>
                <textarea
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder={t('alterWb.descriptionPlaceholder')}
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground h-20 resize-none"
                />
              </div>
            </>
          )}

          {category === 'units' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.formalNameLabel')}
                </label>
                <input
                  type="text"
                  value={formData.formal_name || ''}
                  onKeyDown={handleFieldEnter}
                  onChange={(e) => setFormData({ ...formData, formal_name: e.target.value })}
                  placeholder={t('alterWb.formalNamePlaceholder')}
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.decimalPlacesLabel')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={6}
                  value={formData.decimal_places ?? 0}
                  onKeyDown={handleFieldEnter}
                  onChange={(e) =>
                    setFormData({ ...formData, decimal_places: Number(e.target.value) })
                  }
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium tabular-nums"
                />
              </div>
            </div>
          )}

          {category === 'employee_categories' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border bg-muted/30 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.allocate_revenue)}
                    onChange={(e) =>
                      setFormData({ ...formData, allocate_revenue: e.target.checked })
                    }
                    className="w-4 h-4 accent-primary rounded"
                  />
                  <span className="text-xs font-medium text-foreground">
                    {t('alterWb.allocateRevenueLabel')}
                  </span>
                </label>
                <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border bg-muted/30 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.allocate_non_revenue)}
                    onChange={(e) =>
                      setFormData({ ...formData, allocate_non_revenue: e.target.checked })
                    }
                    className="w-4 h-4 accent-primary rounded"
                  />
                  <span className="text-xs font-medium text-foreground">
                    {t('alterWb.allocateNonRevenueLabel')}
                  </span>
                </label>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.descriptionLabel')}
                </label>
                <textarea
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder={t('alterWb.descriptionPlaceholder')}
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground h-20 resize-none"
                />
              </div>
            </>
          )}

          {category === 'employee_groups' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.employeeCategoryLabel')}
                  </label>
                  <select
                    value={formData.category_id || ''}
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => {
                      const chosen = employeeCategories.find((c) => c.id === e.target.value);
                      setFormData({
                        ...formData,
                        category_id: chosen?.id || '',
                        category_name: chosen?.name || '',
                      });
                    }}
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                  >
                    <option value="">{t('alterWb.primaryEmployeeCategory')}</option>
                    {employeeCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.parentGroupLabel')}
                  </label>
                  <select
                    value={formData.parent_group_id || ''}
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => {
                      const chosen = otherExistingItems.find((g) => g.id === e.target.value);
                      setFormData({
                        ...formData,
                        parent_group_id: chosen?.id || '',
                        parent_group: chosen?.name || '',
                      });
                    }}
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                  >
                    <option value="">{t('alterWb.noParentCategory')}</option>
                    {otherExistingItems.map((grp) => (
                      <option key={grp.id} value={grp.id}>
                        {grp.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.descriptionLabel')}
                </label>
                <textarea
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder={t('alterWb.descriptionPlaceholder')}
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground h-20 resize-none"
                />
              </div>
            </>
          )}

          {category === 'attendance_types' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.attendanceNatureLabel')}
                  </label>
                  <select
                    value={formData.attendance_type || 'Attendance/Leave with Pay'}
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => setFormData({ ...formData, attendance_type: e.target.value })}
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                  >
                    {ATTENDANCE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.periodTypeLabel')}
                  </label>
                  <select
                    value={formData.period_type || 'Days'}
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => setFormData({ ...formData, period_type: e.target.value })}
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                  >
                    {ATTENDANCE_PERIOD_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.descriptionLabel')}
                </label>
                <textarea
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder={t('alterWb.descriptionPlaceholder')}
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground h-20 resize-none"
                />
              </div>
            </>
          )}

          {category === 'pay_heads' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.payHeadTypeLabel')}
                  </label>
                  <select
                    value={formData.type || 'Earning'}
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                  >
                    <option value="Earning">{t('payWb.earning')}</option>
                    <option value="Deduction">{t('payWb.deduction')}</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.calculationTypeLabel')}
                  </label>
                  <select
                    value={formData.calculationType || 'Fixed'}
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => setFormData({ ...formData, calculationType: e.target.value })}
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                  >
                    <option value="Fixed">{t('payWb.fixed')}</option>
                    <option value="On Attendance">{t('payWb.onAttendance')}</option>
                    <option value="Percentage">{t('payWb.percentage')}</option>
                    <option value="On Overtime">{t('payWb.onOvertime')}</option>
                  </select>
                </div>
              </div>

              {formData.calculationType === 'Percentage' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                      {t('alterWb.basePayHeadLabel')}
                    </label>
                    <select
                      value={formData.basePayHeadId || ''}
                      onKeyDown={handleFieldEnter}
                      onChange={(e) => setFormData({ ...formData, basePayHeadId: e.target.value })}
                      className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                    >
                      <option value="">{t('alterWb.selectBasePayHead')}</option>
                      {otherExistingItems.map((ph) => (
                        <option key={ph.id} value={ph.id}>
                          {ph.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                      {t('alterWb.percentageLabel')}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.percentage ?? ''}
                      onKeyDown={handleFieldEnter}
                      onChange={(e) => setFormData({ ...formData, percentage: e.target.value })}
                      className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium tabular-nums"
                    />
                  </div>
                </div>
              )}

              {formData.calculationType === 'On Overtime' && (
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.ratePerHourLabel')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.ratePerHour ?? ''}
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => setFormData({ ...formData, ratePerHour: e.target.value })}
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium tabular-nums"
                  />
                </div>
              )}

              {expenseLedgers.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                    {t('alterWb.expenseLedgerLabel')}
                  </label>
                  <select
                    value={formData.expenseLedgerId || ''}
                    onKeyDown={handleFieldEnter}
                    onChange={(e) => setFormData({ ...formData, expenseLedgerId: e.target.value })}
                    className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground font-medium"
                  >
                    <option value="">{t('alterWb.defaultExpenseLedger')}</option>
                    {expenseLedgers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {t('alterWb.descriptionLabel')}
                </label>
                <textarea
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder={t('alterWb.descriptionPlaceholder')}
                  className="w-full bg-background border border-border focus:border-primary rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/15 transition-all text-foreground h-20 resize-none"
                />
              </div>
            </>
          )}
        </form>
      </EnterpriseModal>

      <EnterpriseModal
        isOpen={Boolean(pendingDelete)}
        onClose={() => !deleting && setPendingDelete(null)}
        title={t('alterWb.deleteConfirmTitle')}
        subtitle={t('common.cannotUndone')}
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        size="md"
        footer={
          <div className="flex justify-end gap-3 w-full">
            <button
              type="button"
              data-confirm-cancel="true"
              disabled={deleting}
              onClick={() => setPendingDelete(null)}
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
              {deleting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              {t('common.confirmDelete')}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-foreground leading-relaxed">
            {t('alterWb.deleteConfirmBody', {
              name: pendingDelete?.name || pendingDelete?.label || pendingDelete?.id || '',
            })}
          </p>
          <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl">
            <p className="text-xs text-rose-600 dark:text-rose-400 leading-relaxed">
              <span className="font-bold uppercase">{t('common.warning')}:</span>{' '}
              {t('alterWb.deleteWarningInUse')}
            </p>
          </div>
        </div>
      </EnterpriseModal>
    </>
  );
};
