import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Save,
  ArrowLeft,
  Loader2,
  Trash2,
  AlertTriangle,
  RotateCcw,
  Building2,
  MapPin,
  Phone,
  Landmark,
  Wallet,
  Plus,
} from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { erpService, deduplicateByName } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { cn } from '../lib/utils';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSubscription } from '../hooks/useSubscription';
import { useCacheSync } from '../hooks/useCacheSync';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { SearchableSelect } from './SearchableSelect';
import { isVisibleFocusableElement } from './voucher/types';

type LedgerSectionFilter = 'all' | 'general' | 'mailing' | 'mills' | 'contact' | 'banking';

const getEmptyLedgerForm = () => ({
  name: '',
  alias: '',
  group_id: '',
  group_name: '',
  parent_group_id: '',
  opening_balance: 0,
  opening_balance_type: 'Dr',
  mailing_name: '',
  address: '',
  division: '',
  country: 'Bangladesh',
  postal_code: '',
  primary_mobile: '',
  email: '',
  website: '',
  mill_warehouses: [] as Array<{ id: string; name: string; location: string; phone: string }>,
  provide_contact_details: false,
  contact_name: '',
  contact_phone: '',
  contact_email: '',
  provide_bank_details: false,
  bank_transaction_type: 'Cheque',
  bank_account_no: '',
  bank_code: '',
  bank_name: '',
  is_bill_wise: false,
  is_cost_center: false,
  is_interest: false,
  vat_no: '',
  credit_limit: 0,
});

export function LedgerCreation() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { showNotification } = useNotification();
  const { checkLimit, isUnlimitedLimit } = useSubscription();
  const {
    notifications,
    companyName,
    features = [],
    baseCurrencySymbol,
    accountsPageUiStyle,
    alterPageUiStyle,
  } = useSettings();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const initialGroupIdParam = searchParams.get('group_id') || '';

  const isWorkbenchMode =
    accountsPageUiStyle === 'workbench' || alterPageUiStyle === 'workbench';

  const isBillWiseEnabled = features.find((f) => f.id === 'bill')?.enabled ?? true;
  const isCostCenterEnabled = features.find((f) => f.id === 'cost')?.enabled ?? false;
  const isInterestEnabled = features.find((f) => f.id === 'int')?.enabled ?? true;
  const isEdit = !!id;

  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [fetching, setFetching] = useState(isEdit);
  const [groups, setGroups] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [hasTransactions, setHasTransactions] = useState(false);
  const [originalLedger, setOriginalLedger] = useState<any>(null);
  const [activeSection, setActiveSection] = useState<LedgerSectionFilter>('all');
  const [formData, setFormData] = useState<any>(getEmptyLedgerForm);

  const formRef = useRef<HTMLFormElement>(null);
  const deleteConfirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    async function init() {
      if (!user?.companyId) return;
      setError(null);
      try {
        const gData = await erpService.getLedgerGroups(user.companyId);
        const uniqueGroups = Array.from(
          new Map<string, any>(gData.map((g: any) => [g.name.trim().toLowerCase(), g])).values()
        );
        setGroups(uniqueGroups);

        if (isEdit) {
          const [lData, hasTx] = await Promise.all([
            erpService.getLedgerById(id!, true),
            erpService.checkLedgerTransactions(id!, user.companyId),
          ]);

          if (!lData) {
            setError(t('ledgerForm.notFound'));
            setFetching(false);
            return;
          }

          setOriginalLedger(lData);
          setHasTransactions(hasTx);

          let matchedGroupId = lData.group_id || '';
          if (!uniqueGroups.some((g) => g.id === matchedGroupId)) {
            const byName = uniqueGroups.find(
              (g) =>
                (lData.group_name &&
                  g.name.toLowerCase().trim() === lData.group_name.toLowerCase().trim()) ||
                (lData.ledger_groups?.name &&
                  g.name.toLowerCase().trim() === lData.ledger_groups.name.toLowerCase().trim())
            );
            if (byName) matchedGroupId = byName.id;
          }
          const currentGroup = uniqueGroups.find((g) => g.id === matchedGroupId);

          const ob = lData.opening_balance || 0;
          setFormData({
            ...getEmptyLedgerForm(),
            ...lData,
            name: lData.name || '',
            alias: lData.alias || '',
            group_id: matchedGroupId,
            group_name: currentGroup?.name || lData.group_name || '',
            parent_group_id:
              currentGroup?.parent_id || currentGroup?.parent_group_id || matchedGroupId,
            mailing_name: lData.mailing_name || '',
            address: lData.address || '',
            division: lData.division || '',
            country: lData.country || 'Bangladesh',
            postal_code: lData.postal_code || '',
            primary_mobile: lData.primary_mobile || '',
            email: lData.email || '',
            website: lData.website || '',
            contact_name: lData.contact_name || '',
            contact_phone: lData.contact_phone || '',
            contact_email: lData.contact_email || '',
            bank_account_no: lData.bank_account_no || '',
            bank_code: lData.bank_code || '',
            bank_name: lData.bank_name || '',
            vat_no: lData.vat_no || '',
            credit_limit: lData.credit_limit || 0,
            mill_warehouses: Array.isArray(lData.mill_warehouses)
              ? lData.mill_warehouses.map((mw: any, idx: number) => ({
                  id: String(mw?.id || `mw_${Date.now()}_${idx}`),
                  name: String(mw?.name || ''),
                  location: String(mw?.location || ''),
                  phone: String(mw?.phone || ''),
                }))
              : [],
            opening_balance: Math.abs(ob),
            opening_balance_type: ob >= 0 ? 'Dr' : 'Cr',
            provide_contact_details: !!(
              lData.contact_name ||
              lData.contact_phone ||
              lData.contact_email
            ),
            provide_bank_details: !!(lData.bank_account_no || lData.bank_name),
          });
        } else if (uniqueGroups.length > 0) {
          const standardAliasMap: Record<string, string> = {
            g_debtors: 'Sundry Debtors',
            g_creditors: 'Sundry Creditors',
            g_cash: 'Cash-in-Hand',
            g_bank: 'Bank Accounts',
            g_sales: 'Sales Accounts',
            g_purchase: 'Purchase Accounts',
            g_direct_exp: 'Direct Expenses',
            g_indirect_exp: 'Indirect Expenses',
            g_direct_inc: 'Direct Incomes',
            g_indirect_inc: 'Indirect Incomes',
            g_current_assets: 'Current Assets',
            g_assets: 'Current Assets',
            g_current_liabilities: 'Current Liabilities',
            g_liabilities: 'Current Liabilities',
            g_fixed_assets: 'Fixed Assets',
            g_capital: 'Capital Account',
          };
          const targetAliasName = standardAliasMap[initialGroupIdParam]?.toLowerCase() || '';
          const requestedGroup = initialGroupIdParam
            ? uniqueGroups.find((g) => g.id === initialGroupIdParam) ||
              uniqueGroups.find(
                (g) =>
                  (g.name || '').toLowerCase() === initialGroupIdParam.toLowerCase() ||
                  (targetAliasName && (g.name || '').toLowerCase() === targetAliasName)
              )
            : null;
          const sundryDebtors = uniqueGroups.find((g) => g.name === 'Sundry Debtors');
          const defaultGrp = requestedGroup || sundryDebtors || uniqueGroups[0];
          const gNameLower = String(defaultGrp.name || '').toLowerCase();
          const defaultBalanceType = gNameLower.includes('creditor')
            ? 'Cr'
            : gNameLower.includes('debtor')
              ? 'Dr'
              : 'Dr';
          setFormData((prev: any) => ({
            ...prev,
            group_id: defaultGrp.id,
            group_name: defaultGrp.name,
            parent_group_id: defaultGrp.parent_id || defaultGrp.parent_group_id || defaultGrp.id,
            opening_balance_type: defaultBalanceType,
          }));
        }
      } catch (err: any) {
        console.error('Error initializing ledger form:', err);
        setError(err.message || t('ledgerForm.initError'));
      } finally {
        setFetching(false);
      }
    }
    init();
  }, [id, isEdit, user?.companyId, initialGroupIdParam]);

  const syncGroupsFromCache = useCallback(() => {
    if (!user?.companyId) return;
    const snap = erpService.getCachedCollectionSnapshot('ledger_groups', user.companyId);
    if (snap) {
      setGroups(deduplicateByName(snap));
    }
  }, [user?.companyId]);

  useCacheSync(user?.companyId, ['ledger_groups'], syncGroupsFromCache);

  useEffect(() => {
    if (!formData.group_id || groups.length === 0 || isEdit) return;

    const selectedGroup = groups.find((g) => g.id === formData.group_id);
    if (selectedGroup) {
      const gName = selectedGroup.name.toLowerCase();
      if (gName.includes('debtor')) {
        setFormData((prev: any) => ({ ...prev, opening_balance_type: 'Dr' }));
      } else if (gName.includes('creditor')) {
        setFormData((prev: any) => ({ ...prev, opening_balance_type: 'Cr' }));
      }
    }
  }, [formData.group_id, groups, isEdit]);

  const handleGroupChange = useCallback(
    (groupId: string) => {
      const selectedGroup = groups.find((g) => g.id === groupId);
      const groupName = selectedGroup?.name || '';
      const lowerName = groupName.toLowerCase();

      let newBalanceType = formData.opening_balance_type;
      if (lowerName.includes('debtor')) {
        newBalanceType = 'Dr';
      } else if (lowerName.includes('creditor')) {
        newBalanceType = 'Cr';
      }

      setFormData((prev: any) => ({
        ...prev,
        group_id: groupId,
        group_name: groupName,
        parent_group_id: selectedGroup?.parent_id || selectedGroup?.parent_group_id || groupId,
        opening_balance_type: newBalanceType,
      }));
    },
    [formData.opening_balance_type, groups]
  );

  const handleResetFields = useCallback(() => {
    const empty = getEmptyLedgerForm();
    const keepGroup = groups.find((g) => g.id === formData.group_id) || groups[0];
    setFormData({
      ...empty,
      group_id: keepGroup?.id || '',
      group_name: keepGroup?.name || '',
      parent_group_id: keepGroup?.parent_id || keepGroup?.parent_group_id || keepGroup?.id || '',
    });
  }, [formData.group_id, groups]);

  const addMillWarehouse = useCallback(() => {
    setFormData((prev: any) => ({
      ...prev,
      mill_warehouses: [
        ...(Array.isArray(prev.mill_warehouses) ? prev.mill_warehouses : []),
        {
          id: `mw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: '',
          location: '',
          phone: '',
        },
      ],
    }));
  }, []);

  const updateMillWarehouse = useCallback(
    (idx: number, field: 'name' | 'location' | 'phone', value: string) => {
      setFormData((prev: any) => {
        const list = Array.isArray(prev.mill_warehouses) ? [...prev.mill_warehouses] : [];
        if (!list[idx]) return prev;
        list[idx] = { ...list[idx], [field]: value };
        return { ...prev, mill_warehouses: list };
      });
    },
    []
  );

  const removeMillWarehouse = useCallback((idx: number) => {
    setFormData((prev: any) => ({
      ...prev,
      mill_warehouses: (Array.isArray(prev.mill_warehouses) ? prev.mill_warehouses : []).filter(
        (_: any, i: number) => i !== idx
      ),
    }));
  }, []);

  const advanceFocusFromElement = useCallback((el: HTMLElement) => {
    const formScope = formRef.current;
    if (!formScope) return;
    const focusables = Array.from(
      formScope.querySelectorAll<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button[type="submit"]:not([disabled])'
      )
    ).filter(
      (item) =>
        isVisibleFocusableElement(item) &&
        item.dataset.modalCancel !== 'true'
    );
    const idx = focusables.indexOf(el);
    if (idx === -1 || focusables.length === 0) return;
    const nextEl = focusables[(idx + 1) % focusables.length];
    nextEl?.focus();
    if (nextEl instanceof HTMLInputElement && nextEl.type === 'text') {
      nextEl.select();
    }
  }, []);

  const handleFormKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLFormElement>) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-searchable-select-wrap="true"]')) return;
      const tag = target.tagName.toUpperCase();
      if (tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'A') return;
      e.preventDefault();
      advanceFocusFromElement(target);
    },
    [advanceFocusFromElement]
  );

  const handleSearchableGroupEnter = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      advanceFocusFromElement(e.currentTarget);
    },
    [advanceFocusFromElement]
  );

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (
        showDeleteConfirm ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!loading && formRef.current) {
          formRef.current.requestSubmit();
        }
        return;
      }
      if (e.key === 'Escape') {
        if (target?.closest('[data-searchable-select-open="true"]')) {
          return;
        }
        e.preventDefault();
        navigate(-1);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [loading, navigate, showDeleteConfirm]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = String(formData.name || '').trim();
    if (!trimmedName || !formData.group_id || !user?.companyId) return;

    setLoading(true);
    try {
      const existingLedgers = await erpService.getLedgers(user.companyId);
      const normalizedName = trimmedName.toLowerCase();
      const duplicateLedger = (existingLedgers || []).find(
        (l: any) => l.id !== id && String(l.name || '').trim().toLowerCase() === normalizedName
      );
      if (duplicateLedger) {
        showNotification(t('ledgerForm.duplicateNameError', { name: trimmedName }), 'error');
        setLoading(false);
        return;
      }

      if (!isEdit && !isUnlimitedLimit('ledgers')) {
        const count = await erpService.getCollectionCount('ledgers', user.companyId);
        if (!checkLimit('ledgers', count)) {
          setLoading(false);
          return;
        }
      }

      const selectedGroup = groups.find((g) => g.id === formData.group_id);
      const groupName = selectedGroup?.name || formData.group_name || '';

      const {
        ledger_groups,
        id: _id,
        created_at: _ca,
        provide_contact_details,
        provide_bank_details,
        opening_balance,
        opening_balance_type,
        current_balance: _cb,
        ...cleanFormData
      } = formData as any;

      const finalOpeningBalance =
        opening_balance_type === 'Dr' ? Math.abs(opening_balance) : -Math.abs(opening_balance);

      const cleanedMillWarehouses = (Array.isArray(formData.mill_warehouses) ? formData.mill_warehouses : [])
        .map((mw: any, idx: number) => ({
          id: String(mw?.id || `mw_${Date.now()}_${idx}`),
          name: String(mw?.name || '').trim(),
          location: String(mw?.location || '').trim(),
          phone: String(mw?.phone || '').trim(),
        }))
        .filter((mw: any) => mw.name || mw.location || mw.phone);

      const payload = {
        ...cleanFormData,
        name: trimmedName,
        group_id: formData.group_id,
        group_name: groupName,
        parent_group_id:
          selectedGroup?.parent_id || selectedGroup?.parent_group_id || formData.group_id,
        opening_balance: finalOpeningBalance,
        mill_warehouses: cleanedMillWarehouses,
      };

      if (isEdit) {
        const oldOpeningBalance = Number(originalLedger?.opening_balance) || 0;
        const balanceDiff = finalOpeningBalance - oldOpeningBalance;

        await erpService.updateLedger(id!, {
          ...payload,
          current_balance_delta: balanceDiff,
        });
        showNotification(t('ledgerForm.updateSuccess'));
        navigate(-1);
      } else {
        await erpService.createLedger(user.companyId, {
          ...payload,
          current_balance: finalOpeningBalance,
        });
        showNotification(notifications.ledgerCreated || t('common.createSuccess'));
        handleResetFields();
      }
    } catch (err: any) {
      console.error('Error saving ledger:', err);
      if (erpService.isQuotaError(err) || erpService.isQuotaExceeded(user?.companyId)) {
        window.dispatchEvent(
          new CustomEvent('erp_quota_exceeded_attempt', { detail: { path: 'ledgers', error: err } })
        );
      }
      showNotification(err.message || t('ledgerForm.saveError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = useCallback(async () => {
    if (!id || !user?.companyId) return;
    setDeleting(true);
    try {
      await erpService.deleteLedger(id, user.companyId);
      showNotification(t('ledgerForm.deleteSuccess'), 'success');
      navigate('/accounts');
    } catch (err) {
      console.error('Error deleting ledger:', err);
      showNotification(t('ledgerForm.deleteError'), 'error');
    } finally {
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  }, [id, user?.companyId, navigate, showNotification, t]);

  useEffect(() => {
    if (!showDeleteConfirm) return;
    const raf = requestAnimationFrame(() => {
      deleteConfirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !deleting) {
        const activeTag = document.activeElement?.tagName;
        if (
          activeTag === 'BUTTON' &&
          document.activeElement?.getAttribute('data-confirm-cancel') === 'true'
        ) {
          return;
        }
        e.preventDefault();
        handleDelete();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showDeleteConfirm, deleting, handleDelete]);

  if (fetching) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <Loader2 className="w-8 h-8 text-foreground animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background p-6">
        <div className="max-w-md w-full bg-card border border-border rounded-xl p-8 text-center space-y-6">
          <div className="flex justify-center">
            <div className="p-4 bg-rose-500/10 rounded-full">
              <AlertTriangle className="w-12 h-12 text-rose-500" />
            </div>
          </div>
          <h2 className="text-lg font-bold uppercase tracking-widest text-foreground">
            {t('ledgerForm.initErrorTitle')}
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {error.includes('authInfo') ? t('ledgerForm.permissionDenied') : error}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full py-3 rounded-lg bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all cursor-pointer"
          >
            {t('ledgerForm.retry')}
          </button>
        </div>
      </div>
    );
  }

  const deleteModal = (
    <EnterpriseModal
      isOpen={showDeleteConfirm}
      onClose={() => !deleting && setShowDeleteConfirm(false)}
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
            onClick={() => setShowDeleteConfirm(false)}
            className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
          >
            {t('common.cancel')}
          </button>
          <button
            ref={deleteConfirmBtnRef}
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="flex items-center gap-2 px-6 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-rose-500 transition-all disabled:opacity-50 cursor-pointer"
          >
            {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            {t('common.confirmDelete')}
          </button>
        </div>
      }
    >
      {hasTransactions ? (
        <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl space-y-2">
          <p className="text-xs text-rose-500 leading-relaxed">
            <span className="font-bold uppercase">{t('common.warning')}:</span> {t('ledger.deleteWarning')}
          </p>
          <p className="text-xs text-rose-500 uppercase tracking-wider font-bold">
            {t('ledger.recommendKeep')}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground leading-relaxed">
          {t('ledger.deleteConfirmText', { name: formData.name })}
        </p>
      )}
    </EnterpriseModal>
  );

  if (!isWorkbenchMode) {
    return (
      <div className="p-4 lg:p-6 bg-background min-h-screen font-mono transition-colors">
        <div className="bg-card border border-border overflow-hidden">
          {/* Header */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center px-4 lg:px-6 py-4 border-b border-border bg-foreground/5 gap-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="p-1 hover:bg-foreground/10 rounded transition-colors text-gray-500 hover:text-foreground"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 className="text-sm font-bold text-foreground uppercase tracking-widest">
                {t('ledger.title')} {isEdit ? t('common.alteration') : t('common.creation')}
              </h1>
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-4 w-full sm:w-auto">
              {isEdit && (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="flex items-center gap-2 px-4 py-1.5 bg-rose-500/10 border border-rose-500/20 text-rose-500 text-[10px] font-bold uppercase tracking-widest hover:bg-rose-500 hover:text-white transition-all"
                >
                  <Trash2 className="w-3 h-3" />
                  {t('common.delete')}
                </button>
              )}
              <div className="text-[10px] text-gray-500 uppercase tracking-widest hidden sm:block">
                {t('ledgerForm.companyLabel')}: {companyName}
              </div>
            </div>
          </div>

          <form ref={formRef} onSubmit={handleSubmit} onKeyDown={handleFormKeyDown} className="p-4 lg:p-8 space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
              {/* Left Column: Primary Details */}
              <div className="space-y-6">
                <div className="space-y-4">
                  <h3 className="text-[11px] text-foreground font-bold uppercase tracking-[0.2em] border-b border-border pb-2">{t('ledger.generalDetails')}</h3>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.name')}</label>
                      <input
                        autoFocus
                        type="text"
                        required
                        value={formData.name || ''}
                        onChange={(e) => {
                          const newName = e.target.value;
                          setFormData((prev: any) => ({
                            ...prev,
                            name: newName,
                            mailing_name:
                              prev.mailing_name === prev.name || !prev.mailing_name
                                ? newName
                                : prev.mailing_name,
                          }));
                        }}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                        placeholder={t('ledger.namePlaceholder')}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.alias')}</label>
                      <input
                        type="text"
                        value={formData.alias || ''}
                        onChange={(e) => setFormData({ ...formData, alias: e.target.value })}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.under')}</label>
                      <select
                        required
                        value={formData.group_id}
                        onChange={(e) => handleGroupChange(e.target.value)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                      >
                        {groups.map((group) => (
                          <option key={group.id} value={group.id}>
                            {group.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {isBillWiseEnabled && (
                      <div className="flex items-center gap-3 pt-2">
                        <input
                          type="checkbox"
                          id="is_bill_wise"
                          checked={formData.is_bill_wise}
                          onChange={(e) => setFormData({ ...formData, is_bill_wise: e.target.checked })}
                          className="w-4 h-4 accent-foreground bg-background border-border"
                        />
                        <label htmlFor="is_bill_wise" className="text-[10px] text-gray-400 uppercase tracking-widest cursor-pointer">
                          {t('ledger.billByBill')}
                        </label>
                      </div>
                    )}
                    {isCostCenterEnabled && (
                      <div className="flex items-center gap-3 pt-2">
                        <input
                          type="checkbox"
                          id="is_cost_center"
                          checked={formData.is_cost_center || false}
                          onChange={(e) => setFormData({ ...formData, is_cost_center: e.target.checked })}
                          className="w-4 h-4 accent-foreground bg-background border-border"
                        />
                        <label htmlFor="is_cost_center" className="text-[10px] text-gray-400 uppercase tracking-widest cursor-pointer">
                          {t('ledger.costCenters')}
                        </label>
                      </div>
                    )}
                    {isInterestEnabled && (
                      <div className="flex items-center gap-3 pt-2">
                        <input
                          type="checkbox"
                          id="is_interest"
                          checked={formData.is_interest || false}
                          onChange={(e) => setFormData({ ...formData, is_interest: e.target.checked })}
                          className="w-4 h-4 accent-foreground bg-background border-border"
                        />
                        <label htmlFor="is_interest" className="text-[10px] text-gray-400 uppercase tracking-widest cursor-pointer">
                          {t('ledger.interestCalculation')}
                        </label>
                      </div>
                    )}
                    <div className="space-y-2 pt-4 border-t border-border/50">
                      <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.creditLimit')} ({baseCurrencySymbol})</label>
                      <input
                        type="number"
                        value={formData.credit_limit ?? ''}
                        onFocus={(e) => e.target.value === '0' && e.target.select()}
                        onChange={(e) => setFormData({ ...formData, credit_limit: Number(e.target.value) })}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors font-bold"
                        placeholder="0.00"
                      />
                    </div>
                  </div>
                </div>

                {/* Contact Details Section */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <h3 className="text-[11px] text-foreground font-bold uppercase tracking-[0.2em]">{t('ledger.contactDetails')}</h3>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="provide_contact_details"
                        checked={formData.provide_contact_details}
                        onChange={(e) => setFormData({ ...formData, provide_contact_details: e.target.checked })}
                        className="w-3 h-3 accent-foreground bg-background border-border"
                      />
                      <label htmlFor="provide_contact_details" className="text-[9px] text-gray-500 uppercase cursor-pointer">{t('ledger.provideContactDetails')}</label>
                    </div>
                  </div>
                  {formData.provide_contact_details && (
                    <div className="space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                      <div className="space-y-2">
                        <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.contactPerson')}</label>
                        <input
                          type="text"
                          value={formData.contact_name || ''}
                          onChange={(e) => setFormData({ ...formData, contact_name: e.target.value })}
                          className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.phone')}</label>
                          <input
                            type="text"
                            value={formData.contact_phone || ''}
                            onChange={(e) => setFormData({ ...formData, contact_phone: e.target.value })}
                            className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.email')}</label>
                          <input
                            type="email"
                            value={formData.contact_email || ''}
                            onChange={(e) => setFormData({ ...formData, contact_email: e.target.value })}
                            className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Mailing & Banking Details */}
              <div className="space-y-6">
                <div className="space-y-4">
                  <h3 className="text-[11px] text-foreground font-bold uppercase tracking-[0.2em] border-b border-border pb-2">{t('ledger.mailingDetails')}</h3>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.name')}</label>
                      <input
                        type="text"
                        value={formData.mailing_name || ''}
                        onChange={(e) => setFormData({ ...formData, mailing_name: e.target.value })}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.address')}</label>
                      <textarea
                        value={formData.address || ''}
                        onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors h-20 resize-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.division')}</label>
                        <input
                          type="text"
                          value={formData.division || ''}
                          onChange={(e) => setFormData({ ...formData, division: e.target.value })}
                          className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.country')}</label>
                        <input
                          type="text"
                          value={formData.country || ''}
                          onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                          className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.postalCode')}</label>
                        <input
                          type="text"
                          value={formData.postal_code || ''}
                          onChange={(e) => setFormData({ ...formData, postal_code: e.target.value })}
                          className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.mobile')}</label>
                        <input
                          type="text"
                          value={formData.primary_mobile || ''}
                          onChange={(e) => setFormData({ ...formData, primary_mobile: e.target.value })}
                          className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.email')}</label>
                        <input
                          type="email"
                          value={formData.email || ''}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.website')}</label>
                        <input
                          type="text"
                          value={formData.website || ''}
                          onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                          className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Banking Details Section */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <h3 className="text-[11px] text-foreground font-bold uppercase tracking-[0.2em]">{t('ledger.bankingDetails')}</h3>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="provide_bank_details"
                        checked={formData.provide_bank_details}
                        onChange={(e) => setFormData({ ...formData, provide_bank_details: e.target.checked })}
                        className="w-3 h-3 accent-foreground bg-background border-border"
                      />
                      <label htmlFor="provide_bank_details" className="text-[9px] text-gray-500 uppercase cursor-pointer">{t('ledger.provideBankDetails')}</label>
                    </div>
                  </div>
                  {formData.provide_bank_details && (
                    <div className="space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                      <div className="space-y-2">
                        <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.transactionType')}</label>
                        <select
                          value={formData.bank_transaction_type}
                          onChange={(e) => setFormData({ ...formData, bank_transaction_type: e.target.value })}
                          className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                        >
                          <option value="Cheque">{t('ledger.cheque')}</option>
                          <option value="e-Fund Transfer">{t('ledger.eFundTransfer')}</option>
                          <option value="Other">{t('ledger.other')}</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.accountNo')}</label>
                          <input
                            type="text"
                            value={formData.bank_account_no || ''}
                            onChange={(e) => setFormData({ ...formData, bank_account_no: e.target.value })}
                            className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.bankCode')}</label>
                          <input
                            type="text"
                            value={formData.bank_code || ''}
                            onChange={(e) => setFormData({ ...formData, bank_code: e.target.value })}
                            className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] text-gray-500 uppercase tracking-widest block">{t('ledger.bankName')}</label>
                        <input
                          type="text"
                          value={formData.bank_name || ''}
                          onChange={(e) => setFormData({ ...formData, bank_name: e.target.value })}
                          className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Mill / Warehouse Locations Section */}
            <div className="pt-6 border-t border-border space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[11px] text-foreground font-bold uppercase tracking-[0.2em]">
                  {language === 'bn' ? 'মিল / ওয়্যারহাউস ঠিকানা' : 'Mill / Warehouse Locations'}
                </h3>
                <button
                  type="button"
                  onClick={addMillWarehouse}
                  className="px-3 py-1.5 border border-border bg-foreground/5 hover:bg-foreground/10 text-[10px] font-bold uppercase tracking-wider text-foreground inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  {language === 'bn' ? 'যোগ করুন' : 'Add Mill / Warehouse'}
                </button>
              </div>
              {Array.isArray(formData.mill_warehouses) && formData.mill_warehouses.length > 0 ? (
                <div className="space-y-3">
                  {formData.mill_warehouses.map((mw: any, idx: number) => (
                    <div key={mw.id || idx} className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3 border border-border bg-foreground/[0.02]">
                      <div className="md:col-span-4 space-y-1">
                        <label className="text-[9px] text-gray-500 uppercase tracking-widest block">
                          {language === 'bn' ? 'মিল / ওয়্যারহাউসের নাম' : 'Mill / Warehouse Name'}
                        </label>
                        <input
                          type="text"
                          value={mw.name || ''}
                          onChange={(e) => updateMillWarehouse(idx, 'name', e.target.value)}
                          placeholder={language === 'bn' ? 'যেমন: Main Factory / Mill 1' : 'e.g. Main Factory / Mill 1'}
                          className="w-full bg-background border border-border text-foreground p-2.5 text-sm outline-none focus:border-foreground"
                        />
                      </div>
                      <div className="md:col-span-4 space-y-1">
                        <label className="text-[9px] text-gray-500 uppercase tracking-widest block">
                          {language === 'bn' ? 'লোকেশন / ঠিকানা' : 'Location'}
                        </label>
                        <input
                          type="text"
                          value={mw.location || ''}
                          onChange={(e) => updateMillWarehouse(idx, 'location', e.target.value)}
                          placeholder={language === 'bn' ? 'যেমন: Gazipur Industrial Area' : 'e.g. Gazipur Industrial Area'}
                          className="w-full bg-background border border-border text-foreground p-2.5 text-sm outline-none focus:border-foreground"
                        />
                      </div>
                      <div className="md:col-span-3 space-y-1">
                        <label className="text-[9px] text-gray-500 uppercase tracking-widest block">
                          {language === 'bn' ? 'ফোন (ব্যক্তির নামসহ)' : 'Phone (Contact Name)'}
                        </label>
                        <input
                          type="text"
                          value={mw.phone || ''}
                          onChange={(e) => updateMillWarehouse(idx, 'phone', e.target.value)}
                          placeholder="017xxxxxxxx (Name)"
                          className="w-full bg-background border border-border text-foreground p-2.5 text-sm outline-none focus:border-foreground"
                        />
                      </div>
                      <div className="md:col-span-1 flex items-end justify-end">
                        <button
                          type="button"
                          onClick={() => removeMillWarehouse(idx)}
                          aria-label="Remove Mill / Warehouse"
                          className="p-2.5 text-rose-500 hover:bg-rose-500/10 border border-border cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {language === 'bn'
                    ? 'কোনো মিল / ওয়্যারহাউস যোগ করা হয়নি। ভাউচার এন্ট্রিতে Ship to / Delivery to অটো-ফিল করতে এখানে যোগ করুন।'
                    : 'No Mill / Warehouse entries added yet. Add entries here to auto-fill Ship to / Delivery to in Voucher Entry.'}
                </p>
              )}
            </div>

            {/* Opening Balance Section */}
            <div className="pt-8 border-t border-border flex flex-col items-end">
              <div className="w-full md:w-1/2 space-y-2">
                <label className="text-[10px] text-gray-500 uppercase tracking-widest block text-right">{t('ledger.openingBalance')} ({baseCurrencySymbol})</label>
                <div className="flex gap-2">
                  <select
                    value={formData.opening_balance_type}
                    onChange={(e) => setFormData({ ...formData, opening_balance_type: e.target.value })}
                    className="bg-background border border-border text-foreground p-4 text-lg font-bold outline-none focus:border-foreground transition-colors w-24"
                  >
                    <option value="Dr">{t('ledgerForm.drLabel')}</option>
                    <option value="Cr">{t('ledgerForm.crLabel')}</option>
                  </select>
                  <input
                    type="number"
                    value={formData.opening_balance ?? ''}
                    onFocus={(e) => e.target.value === '0' && e.target.select()}
                    onChange={(e) => setFormData({ ...formData, opening_balance: Number(e.target.value) })}
                    className="flex-1 bg-background border border-border text-foreground p-4 text-lg font-bold outline-none focus:border-foreground transition-colors text-right"
                  />
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex flex-col sm:flex-row justify-end gap-3 sm:gap-4 pt-6 border-t border-border">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="px-6 py-2 text-[10px] text-gray-500 hover:text-foreground uppercase tracking-widest transition-colors order-2 sm:order-1"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex items-center justify-center gap-2 px-12 py-3 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(0,0,0,0.1)] order-1 sm:order-2"
              >
                {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                {isEdit ? t('common.update') : t('common.create')}
              </button>
            </div>
          </form>
        </div>

        {deleteModal}

        {/* Keyboard Shortcuts Help */}
        <div className="mt-6 hidden sm:flex gap-6 text-[9px] text-gray-600 uppercase font-mono">
          <div className="flex items-center gap-2">
            <kbd className="px-1.5 py-0.5 bg-card border border-border rounded">Enter</kbd>
            <span>{t('ledgerForm.shortcutNext')}</span>
          </div>
          <div className="flex items-center gap-2">
            <kbd className="px-1.5 py-0.5 bg-card border border-border rounded">Ctrl + S</kbd>
            <span>{t('ledgerForm.shortcutSave')}</span>
          </div>
          <div className="flex items-center gap-2">
            <kbd className="px-1.5 py-0.5 bg-card border border-border rounded">Esc</kbd>
            <span>{t('ledgerForm.shortcutCancel')}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[calc(100dvh-3.5rem)] bg-background text-foreground flex flex-col overflow-hidden">
      {/* Fixed Single-Line Workbench Header */}
      <div className="shrink-0 z-30 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate(-1)}
              title={t('common.back')}
              aria-label={t('common.back')}
              className="w-8 h-8 rounded-lg border border-border bg-background hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-foreground tracking-tight truncate">
                {t('ledger.title')} · {isEdit ? t('common.alteration') : t('common.creation')}
              </h1>
              {companyName && (
                <p className="text-[11px] text-muted-foreground truncate hidden sm:block">
                  {companyName}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0">
            <select
              value={activeSection}
              onChange={(e) => setActiveSection(e.target.value as LedgerSectionFilter)}
              aria-label={t('ledgerForm.sectionAll')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
            >
              <option value="all">{t('ledgerForm.sectionAll')}</option>
              <option value="general">{t('ledgerForm.sectionGeneral')}</option>
              <option value="mailing">{t('ledgerForm.sectionMailing')}</option>
              <option value="mills">{language === 'bn' ? 'মিল / ওয়্যারহাউস' : 'Mill / Warehouse'}</option>
              <option value="contact">{t('ledgerForm.sectionContact')}</option>
              <option value="banking">{t('ledgerForm.sectionBanking')}</option>
            </select>

            {!isEdit && (
              <button
                type="button"
                onClick={handleResetFields}
                className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="hidden sm:inline">{t('ledgerForm.resetForm')}</span>
              </button>
            )}

            {isEdit && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="h-8 px-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white transition-colors text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('common.delete')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate(-1)}
              className="h-8 px-3 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted transition-colors text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              {t('common.cancel')}
            </button>

            <button
              type="submit"
              form="ledger-workbench-form"
              disabled={loading || !String(formData.name || '').trim() || !formData.group_id}
              className="h-8 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{isEdit ? t('common.update') : t('common.save')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Structured Workbench Form */}
      <div className="flex-1 min-h-0 overflow-auto p-4 lg:p-6">
        <form
          id="ledger-workbench-form"
          ref={formRef}
          onSubmit={handleSubmit}
          onKeyDown={handleFormKeyDown}
          className="max-w-6xl mx-auto space-y-4"
        >
          {(activeSection === 'all' || activeSection === 'general') && (
            <div className="bg-card border border-border rounded-xl p-4 lg:p-5 space-y-4 shadow-xs">
              <div className="flex items-center gap-2 border-b border-border pb-2.5">
                <Wallet className="w-4 h-4 text-primary" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('ledger.generalDetails')}
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.name')}
                  </label>
                  <input
                    autoFocus
                    type="text"
                    required
                    value={formData.name || ''}
                    onChange={(e) => {
                      const newName = e.target.value;
                      setFormData((prev: any) => ({
                        ...prev,
                        name: newName,
                        mailing_name:
                          prev.mailing_name === prev.name || !prev.mailing_name
                            ? newName
                            : prev.mailing_name,
                      }));
                    }}
                    placeholder={t('ledger.namePlaceholder')}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.alias')}
                  </label>
                  <input
                    type="text"
                    value={formData.alias || ''}
                    onChange={(e) => setFormData({ ...formData, alias: e.target.value })}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
                  />
                </div>

                <div className="space-y-1.5" data-searchable-select-wrap="true">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.under')}
                  </label>
                  <SearchableSelect
                    options={groups}
                    value={formData.group_id}
                    onChange={handleGroupChange}
                    onKeyDown={handleSearchableGroupEnter}
                    placeholder={t('ledgerForm.searchGroupPlaceholder')}
                    fieldSize="semi-compact"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.openingBalance')} ({baseCurrencySymbol})
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={formData.opening_balance_type}
                      onChange={(e) =>
                        setFormData({ ...formData, opening_balance_type: e.target.value })
                      }
                      className="w-20 h-9 bg-background border border-border rounded-lg px-2 text-xs font-bold text-foreground outline-none focus:border-primary"
                    >
                      <option value="Dr">{t('ledgerForm.drLabel')}</option>
                      <option value="Cr">{t('ledgerForm.crLabel')}</option>
                    </select>
                    <input
                      type="number"
                      value={formData.opening_balance ?? ''}
                      onFocus={(e) => e.target.value === '0' && e.target.select()}
                      onChange={(e) =>
                        setFormData({ ...formData, opening_balance: Number(e.target.value) })
                      }
                      className="flex-1 h-9 bg-background border border-border rounded-lg px-3 text-sm font-semibold text-foreground text-right tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.creditLimit')} ({baseCurrencySymbol})
                  </label>
                  <input
                    type="number"
                    value={formData.credit_limit ?? ''}
                    onFocus={(e) => e.target.value === '0' && e.target.select()}
                    onChange={(e) =>
                      setFormData({ ...formData, credit_limit: Number(e.target.value) })
                    }
                    placeholder="0.00"
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm font-semibold text-foreground text-right tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>
              </div>

              {(isBillWiseEnabled || isCostCenterEnabled || isInterestEnabled) && (
                <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-border/70">
                  {isBillWiseEnabled && (
                    <label htmlFor="wb_is_bill_wise" className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        id="wb_is_bill_wise"
                        checked={formData.is_bill_wise}
                        onChange={(e) =>
                          setFormData({ ...formData, is_bill_wise: e.target.checked })
                        }
                        className="w-4 h-4 accent-primary rounded border-border"
                      />
                      <span>{t('ledger.billByBill')}</span>
                    </label>
                  )}
                  {isCostCenterEnabled && (
                    <label htmlFor="wb_is_cost_center" className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        id="wb_is_cost_center"
                        checked={formData.is_cost_center || false}
                        onChange={(e) =>
                          setFormData({ ...formData, is_cost_center: e.target.checked })
                        }
                        className="w-4 h-4 accent-primary rounded border-border"
                      />
                      <span>{t('ledger.costCenters')}</span>
                    </label>
                  )}
                  {isInterestEnabled && (
                    <label htmlFor="wb_is_interest" className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        id="wb_is_interest"
                        checked={formData.is_interest || false}
                        onChange={(e) =>
                          setFormData({ ...formData, is_interest: e.target.checked })
                        }
                        className="w-4 h-4 accent-primary rounded border-border"
                      />
                      <span>{t('ledger.interestCalculation')}</span>
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {(activeSection === 'all' || activeSection === 'mailing') && (
            <div className="bg-card border border-border rounded-xl p-4 lg:p-5 space-y-4 shadow-xs">
              <div className="flex items-center gap-2 border-b border-border pb-2.5">
                <MapPin className="w-4 h-4 text-primary" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('ledger.mailingDetails')}
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.name')}
                  </label>
                  <input
                    type="text"
                    value={formData.mailing_name || ''}
                    onChange={(e) => setFormData({ ...formData, mailing_name: e.target.value })}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.division')}
                  </label>
                  <input
                    type="text"
                    value={formData.division || ''}
                    onChange={(e) => setFormData({ ...formData, division: e.target.value })}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.country')}
                  </label>
                  <input
                    type="text"
                    value={formData.country || ''}
                    onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.postalCode')}
                  </label>
                  <input
                    type="text"
                    value={formData.postal_code || ''}
                    onChange={(e) => setFormData({ ...formData, postal_code: e.target.value })}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.mobile')}
                  </label>
                  <input
                    type="text"
                    value={formData.primary_mobile || ''}
                    onChange={(e) => setFormData({ ...formData, primary_mobile: e.target.value })}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.email')}
                  </label>
                  <input
                    type="email"
                    value={formData.email || ''}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>
                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.address')}
                  </label>
                  <textarea
                    value={formData.address || ''}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 h-20 resize-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('ledger.website')}
                  </label>
                  <input
                    type="text"
                    value={formData.website || ''}
                    onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>
              </div>
            </div>
          )}

          {(activeSection === 'all' || activeSection === 'mills') && (
            <div className="bg-card border border-border rounded-xl p-4 lg:p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-primary" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {language === 'bn' ? 'মিল / ওয়্যারহাউস লোকেশন' : 'Mill / Warehouse Locations'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={addMillWarehouse}
                  className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-primary" />
                  <span>{language === 'bn' ? 'নতুন যোগ করুন' : 'Add Mill / Warehouse'}</span>
                </button>
              </div>

              {Array.isArray(formData.mill_warehouses) && formData.mill_warehouses.length > 0 ? (
                <div className="space-y-3">
                  {formData.mill_warehouses.map((mw: any, idx: number) => (
                    <div
                      key={mw.id || idx}
                      className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3 rounded-lg border border-border bg-background/50"
                    >
                      <div className="md:col-span-4 space-y-1.5">
                        <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                          {language === 'bn' ? 'মিল / ওয়্যারহাউসের নাম' : 'Mill / Warehouse Name'}
                        </label>
                        <input
                          type="text"
                          value={mw.name || ''}
                          onChange={(e) => updateMillWarehouse(idx, 'name', e.target.value)}
                          placeholder={language === 'bn' ? 'যেমন: Main Factory / Mill 1' : 'e.g. Main Factory / Mill 1'}
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                      </div>
                      <div className="md:col-span-4 space-y-1.5">
                        <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                          {language === 'bn' ? 'লোকেশন' : 'Location'}
                        </label>
                        <input
                          type="text"
                          value={mw.location || ''}
                          onChange={(e) => updateMillWarehouse(idx, 'location', e.target.value)}
                          placeholder={language === 'bn' ? 'যেমন: Gazipur Industrial Area' : 'e.g. Gazipur Industrial Area'}
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                      </div>
                      <div className="md:col-span-3 space-y-1.5">
                        <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                          {language === 'bn' ? 'ফোন নম্বর (নামসহ)' : 'Phone (Contact Name)'}
                        </label>
                        <input
                          type="text"
                          value={mw.phone || ''}
                          onChange={(e) => updateMillWarehouse(idx, 'phone', e.target.value)}
                          placeholder="017xxxxxxxx (Name)"
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                      </div>
                      <div className="md:col-span-1 flex items-end justify-end">
                        <button
                          type="button"
                          onClick={() => removeMillWarehouse(idx)}
                          aria-label="Remove Mill / Warehouse"
                          className="h-9 w-9 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {language === 'bn'
                    ? 'কোনো মিল / ওয়্যারহাউস যোগ করা হয়নি। ভাউচার এন্ট্রিতে Ship to / Delivery to অটো-ফিল করতে এখানে যুক্ত করুন।'
                    : 'No Mill / Warehouse entries added yet. Add entries here to auto-fill Ship to / Delivery to in Voucher Entry.'}
                </p>
              )}
            </div>
          )}

          {(activeSection === 'all' || activeSection === 'contact' || activeSection === 'banking') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {(activeSection === 'all' || activeSection === 'contact') && (
                <div className="bg-card border border-border rounded-xl p-4 lg:p-5 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between border-b border-border pb-2.5">
                    <div className="flex items-center gap-2">
                      <Phone className="w-4 h-4 text-primary" />
                      <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                        {t('ledger.contactDetails')}
                      </h2>
                    </div>
                    <label htmlFor="wb_provide_contact" className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        id="wb_provide_contact"
                        checked={formData.provide_contact_details}
                        onChange={(e) =>
                          setFormData({ ...formData, provide_contact_details: e.target.checked })
                        }
                        className="w-3.5 h-3.5 accent-primary rounded border-border"
                      />
                      <span>{t('ledger.provideContactDetails')}</span>
                    </label>
                  </div>

                  {(formData.provide_contact_details || activeSection === 'contact') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5 sm:col-span-2">
                        <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                          {t('ledger.contactPerson')}
                        </label>
                        <input
                          type="text"
                          value={formData.contact_name || ''}
                          onChange={(e) =>
                            setFormData({ ...formData, contact_name: e.target.value })
                          }
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                          {t('ledger.phone')}
                        </label>
                        <input
                          type="text"
                          value={formData.contact_phone || ''}
                          onChange={(e) =>
                            setFormData({ ...formData, contact_phone: e.target.value })
                          }
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                          {t('ledger.email')}
                        </label>
                        <input
                          type="email"
                          value={formData.contact_email || ''}
                          onChange={(e) =>
                            setFormData({ ...formData, contact_email: e.target.value })
                          }
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(activeSection === 'all' || activeSection === 'banking') && (
                <div className="bg-card border border-border rounded-xl p-4 lg:p-5 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between border-b border-border pb-2.5">
                    <div className="flex items-center gap-2">
                      <Landmark className="w-4 h-4 text-primary" />
                      <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                        {t('ledger.bankingDetails')}
                      </h2>
                    </div>
                    <label htmlFor="wb_provide_bank" className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        id="wb_provide_bank"
                        checked={formData.provide_bank_details}
                        onChange={(e) =>
                          setFormData({ ...formData, provide_bank_details: e.target.checked })
                        }
                        className="w-3.5 h-3.5 accent-primary rounded border-border"
                      />
                      <span>{t('ledger.provideBankDetails')}</span>
                    </label>
                  </div>

                  {(formData.provide_bank_details || activeSection === 'banking') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                          {t('ledger.transactionType')}
                        </label>
                        <select
                          value={formData.bank_transaction_type}
                          onChange={(e) =>
                            setFormData({ ...formData, bank_transaction_type: e.target.value })
                          }
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary"
                        >
                          <option value="Cheque">{t('ledger.cheque')}</option>
                          <option value="e-Fund Transfer">{t('ledger.eFundTransfer')}</option>
                          <option value="Other">{t('ledger.other')}</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                          {t('ledger.bankName')}
                        </label>
                        <input
                          type="text"
                          value={formData.bank_name || ''}
                          onChange={(e) => setFormData({ ...formData, bank_name: e.target.value })}
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                          {t('ledger.accountNo')}
                        </label>
                        <input
                          type="text"
                          value={formData.bank_account_no || ''}
                          onChange={(e) =>
                            setFormData({ ...formData, bank_account_no: e.target.value })
                          }
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                          {t('ledger.bankCode')}
                        </label>
                        <input
                          type="text"
                          value={formData.bank_code || ''}
                          onChange={(e) => setFormData({ ...formData, bank_code: e.target.value })}
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Fixed Keyboard Shortcut Footer Strip */}
      <div className="shrink-0 border-t border-border bg-card/85 px-4 lg:px-5 py-2 hidden sm:flex items-center justify-between text-[11px] text-muted-foreground">
        <div className="flex items-center gap-5">
          <span className="inline-flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 bg-background border border-border rounded font-mono text-[10px] font-semibold">Enter</kbd>
            <span>{t('ledgerForm.shortcutNext')}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 bg-background border border-border rounded font-mono text-[10px] font-semibold">Ctrl + S</kbd>
            <span>{t('ledgerForm.shortcutSave')}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 bg-background border border-border rounded font-mono text-[10px] font-semibold">Esc</kbd>
            <span>{t('ledgerForm.shortcutCancel')}</span>
          </span>
        </div>
        {companyName && (
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Building2 className="w-3.5 h-3.5" />
            <span>{companyName}</span>
          </div>
        )}
      </div>

      {deleteModal}
    </div>
  );
}
