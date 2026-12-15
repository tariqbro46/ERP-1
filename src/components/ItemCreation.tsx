import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Save,
  ArrowLeft,
  Loader2,
  Package,
  Trash2,
  AlertTriangle,
  MapPin,
  RotateCcw,
  Layers,
  Tag,
  Building2,
} from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { erpService, deduplicateByName } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSubscription } from '../hooks/useSubscription';
import { useCacheSync } from '../hooks/useCacheSync';
import { cn } from '../lib/utils';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { SearchableSelect } from './SearchableSelect';
import { isVisibleFocusableElement } from './voucher/types';

type ItemSectionFilter = 'all' | 'general' | 'stock' | 'pricing';

const getEmptyItemForm = () => ({
  name: '',
  stock_group_id: '',
  group_id: '',
  group_name: '',
  group: '',
  category: 'General Items',
  category_id: '',
  part_no: '',
  description: '',
  unit_id: '',
  opening_qty: 0,
  opening_rate: 0,
  opening_godowns: [] as Array<{ godown_id: string; qty: number }>,
  has_batches: false,
  has_expiry: false,
  barcode: '',
  low_stock_threshold: 0,
  tax_percent: 0,
  scheme_qty: 0,
  scheme_free_qty: 0,
});

export function ItemCreation() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const { checkLimit, isUnlimitedLimit } = useSubscription();
  const {
    notifications,
    features = [],
    baseCurrencySymbol,
    companyName,
    itemPageUiStyle,
    alterPageUiStyle,
  } = useSettings();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const initialStockGroupId = searchParams.get('stock_group_id') || searchParams.get('group_id') || '';

  const isWorkbenchMode =
    itemPageUiStyle === 'workbench' || alterPageUiStyle === 'workbench';

  const isCategoryEnabled = features.find((f) => f.id === 'cat')?.enabled ?? true;
  const isBatchEnabled = features.find((f) => f.id === 'batch')?.enabled ?? true;
  const isExpiryEnabled = features.find((f) => f.id === 'expiry')?.enabled ?? true;
  const isEdit = !!id;

  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [fetching, setFetching] = useState(isEdit);
  const [error, setError] = useState<string | null>(null);
  const [units, setUnits] = useState<any[]>([]);
  const [stockGroups, setStockGroups] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [godowns, setGodowns] = useState<any[]>([]);
  const [showGodownAlloc, setShowGodownAlloc] = useState(false);
  const [showNewStockGroupInput, setShowNewStockGroupInput] = useState(false);
  const [newStockGroup, setNewStockGroup] = useState('');
  const [creatingStockGroup, setCreatingStockGroup] = useState(false);
  const [showNewCategoryInput, setShowNewCategoryInput] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [hasTransactions, setHasTransactions] = useState(false);
  const [activeSection, setActiveSection] = useState<ItemSectionFilter>('all');
  const [formData, setFormData] = useState<any>(getEmptyItemForm);

  const formRef = useRef<HTMLFormElement>(null);
  const deleteConfirmBtnRef = useRef<HTMLButtonElement>(null);
  const initialOpeningQtyRef = useRef<number>(0);
  const initialCurrentStockRef = useRef<number>(0);
  const initialOpeningGodownsRef = useRef<Record<string, number>>({});

  useEffect(() => {
    async function init() {
      if (!user?.companyId) return;
      setError(null);
      try {
        const [uData, sgData, catsData, gData] = await Promise.all([
          erpService.getUnits(user.companyId),
          erpService.getStockGroups(user.companyId),
          erpService.getStockCategories(user.companyId),
          erpService.getGodowns(user.companyId),
        ]);

        const uniqueUnits: any[] = [];
        const names = new Set<string>();
        if (uData) {
          for (const u of uData) {
            const key = String(u.name || '').toLowerCase();
            if (key && !names.has(key)) {
              names.add(key);
              uniqueUnits.push(u);
            }
          }
        }
        setUnits(uniqueUnits);
        setStockGroups(deduplicateByName(sgData || []));
        setCategories(catsData || []);
        setGodowns(gData || []);

        if (isEdit) {
          const [iData, hasTx] = await Promise.all([
            erpService.getItemById(id!),
            erpService.checkItemTransactions(id!, user.companyId),
          ]);

          if (!iData) {
            setError(t('itemForm.notFound'));
            setFetching(false);
            return;
          }

          const sgList = deduplicateByName(sgData || []);
          const rawGroupId = iData.stock_group_id || iData.group_id || '';
          const rawGroupName = iData.group_name || iData.group || '';
          const matchedGroup =
            sgList.find((g: any) => rawGroupId && g.id === rawGroupId) ||
            sgList.find(
              (g: any) =>
                rawGroupName &&
                String(g.name || '').trim().toLowerCase() ===
                  String(rawGroupName).trim().toLowerCase()
            );

          const catsList = catsData || [];
          const matchedCat =
            catsList.find((c: any) => iData.category_id && c.id === iData.category_id) ||
            catsList.find(
              (c: any) =>
                iData.category &&
                String(c.name || '').trim().toLowerCase() ===
                  String(iData.category || '').trim().toLowerCase()
            );

          let matchedUnitId = iData.unit_id || '';
          if (!uniqueUnits.some((u) => u.id === matchedUnitId) && iData.unit_name) {
            const byUnitName = uniqueUnits.find(
              (u) =>
                String(u.name || '').trim().toLowerCase() ===
                String(iData.unit_name || '').trim().toLowerCase()
            );
            if (byUnitName) matchedUnitId = byUnitName.id;
          }

          initialOpeningQtyRef.current = Number(iData.opening_qty) || 0;
          initialCurrentStockRef.current =
            iData.current_stock !== undefined && iData.current_stock !== null
              ? Number(iData.current_stock)
              : Number(iData.opening_qty) || 0;
          const godownOpeningMap: Record<string, number> = {};
          (Array.isArray(iData.opening_godowns) ? iData.opening_godowns : []).forEach((og: any) => {
            if (og?.godown_id) {
              godownOpeningMap[og.godown_id] =
                (godownOpeningMap[og.godown_id] || 0) + (Number(og.qty) || 0);
            }
          });
          initialOpeningGodownsRef.current = godownOpeningMap;
          setHasTransactions(hasTx);
          setFormData({
            ...getEmptyItemForm(),
            ...iData,
            name: iData.name || '',
            stock_group_id: matchedGroup?.id || rawGroupId || '',
            group_id: matchedGroup?.id || rawGroupId || '',
            group_name: matchedGroup?.name || rawGroupName || '',
            group: matchedGroup?.name || rawGroupName || '',
            category: matchedCat?.name || iData.category || 'General Items',
            category_id: matchedCat?.id || iData.category_id || '',
            part_no: iData.part_no || '',
            description: iData.description || '',
            unit_id: matchedUnitId,
            barcode: iData.barcode || '',
            opening_qty: iData.opening_qty || 0,
            opening_rate: iData.opening_rate || 0,
            opening_godowns: iData.opening_godowns || [],
            low_stock_threshold: iData.low_stock_threshold ?? iData.reorder_level ?? 0,
            tax_percent: iData.tax_percent || 0,
            scheme_qty: iData.scheme_qty || 0,
            scheme_free_qty: iData.scheme_free_qty || 0,
          });
        } else {
          const sgList = deduplicateByName(sgData || []);
          const preGroup = initialStockGroupId
            ? sgList.find((g: any) => g.id === initialStockGroupId)
            : null;
          const pcsUnit = uniqueUnits.find((u) => u.name.toLowerCase() === 'pcs');
          setFormData((prev: any) => ({
            ...prev,
            unit_id: pcsUnit?.id || uniqueUnits[0]?.id || '',
            ...(preGroup
              ? {
                  stock_group_id: preGroup.id,
                  group_id: preGroup.id,
                  group_name: preGroup.name,
                  group: preGroup.name,
                }
              : {}),
          }));
        }
      } catch (err: any) {
        console.error('Error initializing item form:', err);
        setError(err?.message || t('ledgerForm.initError'));
      } finally {
        setFetching(false);
      }
    }
    init();
  }, [id, isEdit, user?.companyId, initialStockGroupId]);

  const syncMasterRefsFromCache = useCallback(
    (colName: string) => {
      if (!user?.companyId) return;
      const snap = erpService.getCachedCollectionSnapshot(colName, user.companyId);
      if (!snap) return;
      if (colName === 'units') {
        setUnits(deduplicateByName(snap));
      } else if (colName === 'stock_groups') {
        setStockGroups(deduplicateByName(snap));
      } else if (colName === 'stock_categories') {
        setCategories(deduplicateByName(snap));
      } else if (colName === 'godowns') {
        setGodowns(deduplicateByName(snap));
      }
    },
    [user?.companyId]
  );

  useCacheSync(
    user?.companyId,
    ['units', 'stock_groups', 'stock_categories', 'godowns'],
    syncMasterRefsFromCache
  );

  const handleResetFields = useCallback(() => {
    const empty = getEmptyItemForm();
    const keepUnit = units.find((u) => u.id === formData.unit_id) || units[0];
    setFormData({
      ...empty,
      stock_group_id: formData.stock_group_id || '',
      group_id: formData.group_id || '',
      group_name: formData.group_name || '',
      group: formData.group || '',
      category: formData.category || 'General Items',
      category_id: formData.category_id || '',
      unit_id: keepUnit?.id || '',
    });
  }, [
    formData.category,
    formData.category_id,
    formData.group,
    formData.group_id,
    formData.group_name,
    formData.stock_group_id,
    formData.unit_id,
    units,
  ]);

  const handleCreateInlineStockGroup = useCallback(async () => {
    const trimmed = newStockGroup.trim();
    if (!trimmed || !user?.companyId || creatingStockGroup) return;
    try {
      setCreatingStockGroup(true);
      const created = await erpService.createStockGroup(user.companyId, { name: trimmed });
      if (created) {
        setStockGroups((prev) => deduplicateByName([...prev, created]));
        setFormData((prev: any) => ({
          ...prev,
          stock_group_id: created.id,
          group_id: created.id,
          group_name: created.name,
          group: created.name,
        }));
        showNotification(t('itemForm.stockGroupCreated'));
      }
      setNewStockGroup('');
      setShowNewStockGroupInput(false);
    } catch (err: any) {
      showNotification(err?.message || t('itemForm.stockGroupCreateError'), 'error');
    } finally {
      setCreatingStockGroup(false);
    }
  }, [newStockGroup, user?.companyId, creatingStockGroup, showNotification, t]);

  const handleCreateInlineCategory = useCallback(async () => {
    const trimmed = newCategory.trim();
    if (!trimmed || !user?.companyId || creatingCategory) return;
    try {
      setCreatingCategory(true);
      const created = await erpService.createStockCategory(user.companyId, { name: trimmed });
      if (created) {
        setCategories((prev) => deduplicateByName([...prev, created]));
        setFormData((prev: any) => ({
          ...prev,
          category: created.name,
          category_id: created.id,
        }));
        showNotification(t('itemForm.categoryCreated'));
      }
      setNewCategory('');
      setShowNewCategoryInput(false);
    } catch (err: any) {
      showNotification(err?.message || t('itemForm.categoryCreateError'), 'error');
    } finally {
      setCreatingCategory(false);
    }
  }, [newCategory, user?.companyId, creatingCategory, showNotification, t]);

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
        item.dataset.modalCancel !== 'true' &&
        item.dataset.inlineCategoryInput !== 'true' &&
        item.dataset.inlineStockgroupInput !== 'true'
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
      if (
        target.dataset.inlineCategoryInput === 'true' ||
        target.dataset.inlineStockgroupInput === 'true' ||
        target.closest('[data-searchable-select-wrap="true"]')
      ) {
        return;
      }
      const tag = target.tagName.toUpperCase();
      if (tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'A') return;
      e.preventDefault();
      advanceFocusFromElement(target);
    },
    [advanceFocusFromElement]
  );

  const handleSearchableUnitEnter = useCallback(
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
        showGodownAlloc ||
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
        if (showNewStockGroupInput) {
          e.preventDefault();
          setShowNewStockGroupInput(false);
          setNewStockGroup('');
          return;
        }
        if (showNewCategoryInput) {
          e.preventDefault();
          setShowNewCategoryInput(false);
          setNewCategory('');
          return;
        }
        e.preventDefault();
        navigate(-1);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [loading, navigate, showDeleteConfirm, showGodownAlloc, showNewCategoryInput, showNewStockGroupInput]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = String(formData.name || '').trim();
    if (!trimmedName || !formData.unit_id || !user?.companyId) return;

    setLoading(true);
    try {
      const existingItems = await erpService.getItems(user.companyId);
      const normalizedName = trimmedName.toLowerCase();
      const duplicateByName = (existingItems || []).find(
        (i: any) => i.id !== id && String(i.name || '').trim().toLowerCase() === normalizedName
      );
      if (duplicateByName) {
        showNotification(t('itemForm.duplicateNameError', { name: trimmedName }), 'error');
        setLoading(false);
        return;
      }

      const trimmedBarcode = String(formData.barcode || '').trim();
      if (trimmedBarcode) {
        const normalizedBarcode = trimmedBarcode.toLowerCase();
        const duplicateByBarcode = (existingItems || []).find(
          (i: any) =>
            i.id !== id && String(i.barcode || '').trim().toLowerCase() === normalizedBarcode
        );
        if (duplicateByBarcode) {
          showNotification(t('itemForm.duplicateBarcodeError', { barcode: trimmedBarcode }), 'error');
          setLoading(false);
          return;
        }
      }

      if (!isEdit && !isUnlimitedLimit('items')) {
        const count = await erpService.getCollectionCount('items', user.companyId);
        if (!checkLimit('items', count)) {
          setLoading(false);
          return;
        }
      }

      const {
        units: _u,
        id: _id,
        created_at: _ca,
        current_stock: _cs,
        avg_cost: _ac,
        ...cleanData
      } = formData as any;

      cleanData.name = trimmedName;
      cleanData.barcode = trimmedBarcode;
      cleanData.low_stock_threshold = Number(
        formData.low_stock_threshold ?? formData.reorder_level ?? 0
      );
      cleanData.reorder_level = Number(
        formData.low_stock_threshold ?? formData.reorder_level ?? 0
      );

      const selectedUnit = units.find((u) => u.id === formData.unit_id);
      if (selectedUnit) {
        cleanData.unit_name = selectedUnit.name;
      }

      const selectedStockGroup = stockGroups.find(
        (g) => g.id === (formData.stock_group_id || formData.group_id)
      );
      if (selectedStockGroup) {
        cleanData.stock_group_id = selectedStockGroup.id;
        cleanData.group_id = selectedStockGroup.id;
        cleanData.group_name = selectedStockGroup.name;
        cleanData.group = selectedStockGroup.name;
      } else {
        cleanData.stock_group_id = '';
        cleanData.group_id = '';
        cleanData.group_name = '';
        cleanData.group = '';
      }

      if (isEdit) {
        const newOpeningQty = Number(cleanData.opening_qty) || 0;
        const openingDelta = newOpeningQty - initialOpeningQtyRef.current;

        const nextGodownMap: Record<string, number> = {};
        (Array.isArray(cleanData.opening_godowns) ? cleanData.opening_godowns : []).forEach(
          (og: any) => {
            if (og?.godown_id) {
              nextGodownMap[og.godown_id] =
                (nextGodownMap[og.godown_id] || 0) + (Number(og.qty) || 0);
            }
          }
        );
        const allGodownIds = new Set([
          ...Object.keys(initialOpeningGodownsRef.current),
          ...Object.keys(nextGodownMap),
        ]);
        const godownOpeningDeltas: Array<{ godown_id: string; delta: number }> = [];
        allGodownIds.forEach((gid) => {
          const delta = (nextGodownMap[gid] || 0) - (initialOpeningGodownsRef.current[gid] || 0);
          if (delta !== 0) {
            godownOpeningDeltas.push({ godown_id: gid, delta });
          }
        });

        await erpService.updateItem(id!, {
          ...cleanData,
          opening_qty_delta: openingDelta,
          godown_opening_deltas: godownOpeningDeltas,
        });
        initialOpeningQtyRef.current = newOpeningQty;
        initialOpeningGodownsRef.current = nextGodownMap;
        showNotification(notifications.itemCreated.replace('added', 'updated'));
        navigate(-1);
      } else {
        await erpService.createItem(user.companyId, cleanData);
        showNotification(notifications.itemCreated || t('common.createSuccess'));
        handleResetFields();
      }
    } catch (err: any) {
      console.error('Error saving item:', err);
      if (erpService.isQuotaError(err) || erpService.isQuotaExceeded(user?.companyId)) {
        window.dispatchEvent(
          new CustomEvent('erp_quota_exceeded_attempt', { detail: { path: 'items', error: err } })
        );
      }
      showNotification(err.message || t('itemForm.saveError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = useCallback(async () => {
    if (!id || !user?.companyId) return;
    setDeleting(true);
    try {
      await erpService.deleteItem(id, user.companyId);
      showNotification(t('itemForm.deleteSuccess'), 'success');
      navigate('/inventory/items');
    } catch (err) {
      console.error('Error deleting item:', err);
      showNotification(t('itemForm.deleteError'), 'error');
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
          <p className="text-sm text-muted-foreground leading-relaxed">{error}</p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="flex-1 py-2.5 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              {t('common.back')}
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex-1 py-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
            >
              {t('ledgerForm.retry')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const allocatedTotal = (formData.opening_godowns || []).reduce(
    (sum: number, g: any) => sum + (Number(g.qty) || 0),
    0
  );
  const allocationMatched = allocatedTotal === Number(formData.opening_qty || 0);

  const sharedModals = (
    <>
      {/* Godown Allocation Modal */}
      <EnterpriseModal
        isOpen={showGodownAlloc}
        onClose={() => setShowGodownAlloc(false)}
        title={t('itemForm.godownAllocTitle')}
        subtitle={t('itemForm.totalOpeningQty', { qty: formData.opening_qty || 0 })}
        icon={<MapPin className="w-4 h-4" />}
        size="lg"
        footer={
          <div className="flex justify-end w-full">
            <button
              type="button"
              onClick={() => setShowGodownAlloc(false)}
              className="px-6 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all cursor-pointer"
            >
              {t('itemForm.confirmAllocation')}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-12 gap-4 text-[10px] font-bold uppercase tracking-wider text-muted-foreground pb-2 border-b border-border">
            <div className="col-span-7">{t('itemForm.colGodown')}</div>
            <div className="col-span-4 text-right">{t('itemForm.colQuantity')}</div>
            <div className="col-span-1"></div>
          </div>

          {(formData.opening_godowns || []).map((alloc: any, idx: number) => (
            <div key={idx} className="grid grid-cols-12 gap-4 items-center">
              <div className="col-span-7">
                <select
                  value={alloc.godown_id}
                  onChange={(e) => {
                    const newAlloc = [...(formData.opening_godowns || [])];
                    newAlloc[idx] = { ...newAlloc[idx], godown_id: e.target.value };
                    setFormData({ ...formData, opening_godowns: newAlloc });
                  }}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2 text-sm outline-none focus:border-primary transition-colors"
                >
                  <option value="">{t('itemForm.selectGodown')}</option>
                  {godowns.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-4">
                <input
                  type="number"
                  value={alloc.qty}
                  onChange={(e) => {
                    const newAlloc = [...(formData.opening_godowns || [])];
                    newAlloc[idx] = { ...newAlloc[idx], qty: Number(e.target.value) };
                    setFormData({ ...formData, opening_godowns: newAlloc });
                  }}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2 text-sm outline-none focus:border-primary transition-colors text-right tabular-nums"
                />
              </div>
              <div className="col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const newAlloc = (formData.opening_godowns || []).filter(
                      (_: any, i: number) => i !== idx
                    );
                    setFormData({ ...formData, opening_godowns: newAlloc });
                  }}
                  aria-label={t('common.delete')}
                  className="text-rose-500 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={() => {
              setFormData({
                ...formData,
                opening_godowns: [...(formData.opening_godowns || []), { godown_id: '', qty: 0 }],
              });
            }}
            className="w-full py-2.5 rounded-lg border border-dashed border-border text-xs text-muted-foreground uppercase tracking-wider hover:border-primary/40 hover:text-foreground transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" /> {t('itemForm.addGodownRow')}
          </button>

          {/* Summary */}
          <div className="mt-6 pt-4 border-t border-border space-y-2 tabular-nums">
            <div className="flex justify-between text-xs uppercase tracking-wider text-muted-foreground">
              <span>{t('itemForm.allocatedQty')}:</span>
              <span
                className={cn(
                  'font-bold',
                  allocationMatched ? 'text-emerald-500' : 'text-rose-500'
                )}
              >
                {allocatedTotal}
              </span>
            </div>
            <div className="flex justify-between text-xs uppercase tracking-wider text-muted-foreground">
              <span>{t('itemForm.balanceToAllocate')}:</span>
              <span className="font-semibold text-foreground">
                {Number(formData.opening_qty || 0) - allocatedTotal}
              </span>
            </div>
          </div>
        </div>
      </EnterpriseModal>

      {/* Delete Confirmation Modal */}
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
        {hasTransactions ? (
          <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl space-y-2">
            <p className="text-xs text-rose-500 leading-relaxed">
              <span className="font-bold uppercase">{t('common.warning')}:</span>{' '}
              {t('item.deleteWarning')}
            </p>
            <p className="text-xs text-rose-500 uppercase tracking-wider font-bold">
              {t('item.recommendKeep')}
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground leading-relaxed">
            {t('item.deleteConfirmText', { name: formData.name })}
          </p>
        )}
      </EnterpriseModal>
    </>
  );

  const renderStockGroupField = (isCompactWb: boolean) => (
    <div className={isCompactWb ? 'space-y-1.5' : 'space-y-2'}>
      <label
        className={
          isCompactWb
            ? 'text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block'
            : 'text-[10px] text-gray-500 uppercase tracking-widest block'
        }
      >
        {t('item.stockGroup')}
      </label>
      {showNewStockGroupInput ? (
        <div className="flex gap-2">
          <input
            type="text"
            autoFocus
            data-inline-stockgroup-input="true"
            value={newStockGroup || ''}
            onChange={(e) => setNewStockGroup(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                handleCreateInlineStockGroup();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setShowNewStockGroupInput(false);
                setNewStockGroup('');
              }
            }}
            className={
              isCompactWb
                ? 'w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15'
                : 'w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors'
            }
            placeholder={t('item.newStockGroupPlaceholder')}
          />
          <button
            type="button"
            onClick={handleCreateInlineStockGroup}
            disabled={creatingStockGroup}
            className={
              isCompactWb
                ? 'px-3.5 h-9 rounded-lg bg-primary text-primary-foreground text-xs font-semibold flex items-center justify-center min-w-[64px] cursor-pointer disabled:opacity-50'
                : 'px-4 bg-foreground text-background text-[10px] font-bold uppercase flex items-center justify-center min-w-[60px]'
            }
          >
            {creatingStockGroup ? <Loader2 className="w-3 h-3 animate-spin" /> : t('common.add')}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowNewStockGroupInput(false);
              setNewStockGroup('');
            }}
            className={
              isCompactWb
                ? 'px-3 h-9 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer'
                : 'px-4 border border-border text-[10px] text-gray-500 uppercase'
            }
          >
            {t('common.cancel')}
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <select
            value={formData.stock_group_id || formData.group_id || ''}
            onChange={(e) => {
              if (e.target.value === 'ADD_NEW') {
                setShowNewStockGroupInput(true);
              } else {
                const sg = stockGroups.find((g) => g.id === e.target.value);
                if (sg) {
                  setFormData({
                    ...formData,
                    stock_group_id: sg.id,
                    group_id: sg.id,
                    group_name: sg.name,
                    group: sg.name,
                  });
                } else {
                  setFormData({
                    ...formData,
                    stock_group_id: '',
                    group_id: '',
                    group_name: '',
                    group: '',
                  });
                }
              }
            }}
            className={
              isCompactWb
                ? 'flex-1 h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary'
                : 'flex-1 bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors'
            }
          >
            <option value="">{t('item.primaryGroup')}</option>
            {stockGroups.map((sg) => (
              <option key={sg.id} value={sg.id}>
                {sg.name}
              </option>
            ))}
            <option value="ADD_NEW" className="font-bold text-emerald-500">
              + {t('item.addNewStockGroup')}
            </option>
          </select>
        </div>
      )}
    </div>
  );

  const renderCategoryField = (isCompactWb: boolean) => {
    if (!isCategoryEnabled) return null;
    return (
      <div className={isCompactWb ? 'space-y-1.5' : 'space-y-2'}>
        <label
          className={
            isCompactWb
              ? 'text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block'
              : 'text-[10px] text-gray-500 uppercase tracking-widest block'
          }
        >
          {t('item.category')}
        </label>
        {showNewCategoryInput ? (
          <div className="flex gap-2">
            <input
              type="text"
              autoFocus
              data-inline-category-input="true"
              value={newCategory || ''}
              onChange={(e) => setNewCategory(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleCreateInlineCategory();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowNewCategoryInput(false);
                  setNewCategory('');
                }
              }}
              className={
                isCompactWb
                  ? 'w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15'
                  : 'w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors'
              }
              placeholder={t('item.newCategoryPlaceholder')}
            />
            <button
              type="button"
              onClick={handleCreateInlineCategory}
              disabled={creatingCategory}
              className={
                isCompactWb
                  ? 'px-3.5 h-9 rounded-lg bg-primary text-primary-foreground text-xs font-semibold flex items-center justify-center min-w-[64px] cursor-pointer disabled:opacity-50'
                  : 'px-4 bg-foreground text-background text-[10px] font-bold uppercase flex items-center justify-center min-w-[60px]'
              }
            >
              {creatingCategory ? <Loader2 className="w-3 h-3 animate-spin" /> : t('common.add')}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNewCategoryInput(false);
                setNewCategory('');
              }}
              className={
                isCompactWb
                  ? 'px-3 h-9 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer'
                  : 'px-4 border border-border text-[10px] text-gray-500 uppercase'
              }
            >
              {t('common.cancel')}
            </button>
          </div>
        ) : (
          <div className="flex gap-2">
            <select
              value={formData.category_id || formData.category}
              onChange={(e) => {
                if (e.target.value === 'ADD_NEW') {
                  setShowNewCategoryInput(true);
                } else {
                  const cat = categories.find(
                    (c) => c.id === e.target.value || c.name === e.target.value
                  );
                  if (cat) {
                    setFormData({ ...formData, category: cat.name, category_id: cat.id });
                  } else {
                    setFormData({ ...formData, category: e.target.value, category_id: '' });
                  }
                }
              }}
              className={
                isCompactWb
                  ? 'flex-1 h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary'
                  : 'flex-1 bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors'
              }
            >
              <option value="General Items">{t('item.generalItems')}</option>
              {categories
                .filter((c) => c.name !== 'General Items')
                .map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              <option value="ADD_NEW" className="font-bold text-emerald-500">
                + {t('item.addNewCategory')}
              </option>
            </select>
          </div>
        )}
      </div>
    );
  };

  if (!isWorkbenchMode) {
    return (
      <div className="p-4 lg:p-6 bg-background min-h-screen font-mono transition-colors">
        <div className="bg-card border border-border overflow-hidden">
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
                {t('item.title')} {isEdit ? t('common.alteration') : t('common.creation')}
              </h1>
            </div>
            {isEdit && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="flex items-center gap-2 px-4 py-1.5 bg-rose-500/10 border border-rose-500/20 text-rose-500 text-[10px] font-bold uppercase tracking-widest hover:bg-rose-500 hover:text-white transition-all w-full sm:w-auto justify-center"
              >
                <Trash2 className="w-3 h-3" />
                {t('common.delete')}
              </button>
            )}
          </div>

          <form
            ref={formRef}
            onSubmit={handleSubmit}
            onKeyDown={handleFormKeyDown}
            className="p-4 lg:p-8 grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8"
          >
            <div className="space-y-6">
              <div className="space-y-2">
                <label className="text-[10px] text-gray-500 uppercase tracking-widest block">
                  {t('item.name')}
                </label>
                <input
                  autoFocus
                  type="text"
                  required
                  value={formData.name || ''}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                  placeholder={t('item.namePlaceholder')}
                />
              </div>

              {renderStockGroupField(false)}
              {renderCategoryField(false)}

              <div className="space-y-2">
                <label className="text-[10px] text-gray-500 uppercase tracking-widest block">
                  {t('item.partNo')}
                </label>
                <input
                  type="text"
                  value={formData.part_no || ''}
                  onChange={(e) => setFormData({ ...formData, part_no: e.target.value })}
                  className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                  placeholder={t('item.partNoPlaceholder')}
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] text-gray-500 uppercase tracking-widest block">
                  {t('item.unit')}
                </label>
                <select
                  required
                  value={formData.unit_id}
                  onChange={(e) => setFormData({ ...formData, unit_id: e.target.value })}
                  className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                >
                  {units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-[10px] text-gray-500 uppercase tracking-widest block">
                    {t('item.openingQty')}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={formData.opening_qty ?? ''}
                      onFocus={(e) => e.target.value === '0' && e.target.select()}
                      onChange={(e) => {
                        const qty = Number(e.target.value);
                        setFormData((prev: any) => ({
                          ...prev,
                          opening_qty: qty,
                          opening_godowns: qty === 0 ? [] : prev.opening_godowns,
                        }));
                      }}
                      className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors text-right"
                    />
                    {formData.opening_qty > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowGodownAlloc(true)}
                        className={cn(
                          'px-3 text-[10px] border rounded-lg font-bold uppercase tracking-wider transition-all cursor-pointer',
                          allocationMatched
                            ? 'border-emerald-500 text-emerald-500 bg-emerald-500/10'
                            : 'border-rose-500 text-rose-500 bg-rose-500/10'
                        )}
                        title={t('item.allocateGodown')}
                      >
                        <MapPin className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] text-gray-500 uppercase tracking-widest block">
                    {t('item.openingRate')} ({baseCurrencySymbol})
                  </label>
                  <input
                    type="number"
                    value={formData.opening_rate ?? ''}
                    onFocus={(e) => e.target.value === '0' && e.target.select()}
                    onChange={(e) =>
                      setFormData({ ...formData, opening_rate: Number(e.target.value) })
                    }
                    className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors text-right"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <div className="space-y-2">
                <label className="text-[10px] text-gray-500 uppercase tracking-widest block">
                  {t('item.description')}
                </label>
                <textarea
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors h-24 resize-none"
                  placeholder={t('item.descriptionPlaceholder')}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-[10px] text-gray-500 uppercase tracking-widest block">
                    {t('item.lowStockThreshold')}
                  </label>
                  <input
                    type="number"
                    value={formData.low_stock_threshold ?? ''}
                    onFocus={(e) => e.target.value === '0' && e.target.select()}
                    onChange={(e) =>
                      setFormData({ ...formData, low_stock_threshold: Number(e.target.value) })
                    }
                    className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors text-right"
                    placeholder="0"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] text-gray-500 uppercase tracking-widest block">
                    {t('item.taxPercent')}
                  </label>
                  <input
                    type="number"
                    value={formData.tax_percent ?? ''}
                    onFocus={(e) => e.target.value === '0' && e.target.select()}
                    onChange={(e) =>
                      setFormData({ ...formData, tax_percent: Number(e.target.value) })
                    }
                    className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors text-right"
                    placeholder="0"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-[10px] text-gray-500 uppercase tracking-widest block">
                    {t('item.schemeQty')}
                  </label>
                  <input
                    type="number"
                    value={formData.scheme_qty ?? ''}
                    onFocus={(e) => e.target.value === '0' && e.target.select()}
                    onChange={(e) =>
                      setFormData({ ...formData, scheme_qty: Number(e.target.value) })
                    }
                    className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors text-right"
                    placeholder="0"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] text-gray-500 uppercase tracking-widest block">
                    {t('item.schemeFreeQty')}
                  </label>
                  <input
                    type="number"
                    value={formData.scheme_free_qty ?? ''}
                    onFocus={(e) => e.target.value === '0' && e.target.select()}
                    onChange={(e) =>
                      setFormData({ ...formData, scheme_free_qty: Number(e.target.value) })
                    }
                    className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors text-right"
                    placeholder="0"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] text-gray-500 uppercase tracking-widest block">
                  {t('item.barcode')}
                </label>
                <input
                  type="text"
                  value={formData.barcode || ''}
                  onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                  className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground transition-colors"
                  placeholder={t('item.barcodePlaceholder')}
                />
              </div>

              {(isBatchEnabled || isExpiryEnabled) && (
                <div className="space-y-4 pt-4">
                  {isBatchEnabled && (
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        id="has_batches"
                        checked={formData.has_batches}
                        onChange={(e) =>
                          setFormData({ ...formData, has_batches: e.target.checked })
                        }
                        className="w-4 h-4 accent-foreground bg-background border-border"
                      />
                      <label
                        htmlFor="has_batches"
                        className="text-[10px] text-gray-400 uppercase tracking-widest cursor-pointer"
                      >
                        {t('item.hasBatches')}
                      </label>
                    </div>
                  )}
                  {isExpiryEnabled && (
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        id="has_expiry"
                        checked={formData.has_expiry}
                        onChange={(e) =>
                          setFormData({ ...formData, has_expiry: e.target.checked })
                        }
                        className="w-4 h-4 accent-foreground bg-background border-border"
                      />
                      <label
                        htmlFor="has_expiry"
                        className="text-[10px] text-gray-400 uppercase tracking-widest cursor-pointer"
                      >
                        {t('item.hasExpiry')}
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="md:col-span-2 flex flex-col sm:flex-row justify-end gap-3 sm:gap-4 pt-6 border-t border-border">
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
                className="flex items-center justify-center gap-2 px-12 py-3 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all disabled:opacity-50 order-1 sm:order-2"
              >
                {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                {isEdit ? t('common.update') : t('common.create')}
              </button>
            </div>
          </form>
        </div>

        {sharedModals}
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
                {t('item.title')} · {isEdit ? t('common.alteration') : t('common.creation')}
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
              onChange={(e) => setActiveSection(e.target.value as ItemSectionFilter)}
              aria-label={t('itemForm.sectionAll')}
              className="h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
            >
              <option value="all">{t('itemForm.sectionAll')}</option>
              <option value="general">{t('itemForm.sectionGeneral')}</option>
              <option value="stock">{t('itemForm.sectionStock')}</option>
              <option value="pricing">{t('itemForm.sectionPricing')}</option>
            </select>

            {!isEdit && (
              <button
                type="button"
                onClick={handleResetFields}
                className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="hidden sm:inline">{t('itemForm.resetForm')}</span>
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
              form="item-workbench-form"
              disabled={loading || !String(formData.name || '').trim() || !formData.unit_id}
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
          id="item-workbench-form"
          ref={formRef}
          onSubmit={handleSubmit}
          onKeyDown={handleFormKeyDown}
          className="max-w-6xl mx-auto space-y-4"
        >
          {(activeSection === 'all' || activeSection === 'general') && (
            <div className="bg-card border border-border rounded-xl p-4 lg:p-5 space-y-4 shadow-xs">
              <div className="flex items-center gap-2 border-b border-border pb-2.5">
                <Package className="w-4 h-4 text-primary" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('itemForm.sectionGeneral')}
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('item.name')}
                  </label>
                  <input
                    autoFocus
                    type="text"
                    required
                    value={formData.name || ''}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder={t('item.namePlaceholder')}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>

                {renderStockGroupField(true)}
                {renderCategoryField(true)}

                <div className="space-y-1.5" data-searchable-select-wrap="true">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('item.unit')}
                  </label>
                  <SearchableSelect
                    options={units}
                    value={formData.unit_id}
                    onChange={(unitId) => setFormData({ ...formData, unit_id: unitId })}
                    onKeyDown={handleSearchableUnitEnter}
                    placeholder={t('itemForm.searchUnitPlaceholder')}
                    fieldSize="semi-compact"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('item.partNo')}
                  </label>
                  <input
                    type="text"
                    value={formData.part_no || ''}
                    onChange={(e) => setFormData({ ...formData, part_no: e.target.value })}
                    placeholder={t('item.partNoPlaceholder')}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('item.barcode')}
                  </label>
                  <input
                    type="text"
                    value={formData.barcode || ''}
                    onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                    placeholder={t('item.barcodePlaceholder')}
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-2 lg:col-span-3">
                  <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                    {t('item.description')}
                  </label>
                  <textarea
                    value={formData.description || ''}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder={t('item.descriptionPlaceholder')}
                    className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 h-20 resize-none"
                  />
                </div>
              </div>
            </div>
          )}

          {(activeSection === 'all' || activeSection === 'stock' || activeSection === 'pricing') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {(activeSection === 'all' || activeSection === 'stock') && (
                <div className="bg-card border border-border rounded-xl p-4 lg:p-5 space-y-4 shadow-xs">
                  <div className="flex items-center gap-2 border-b border-border pb-2.5">
                    <Layers className="w-4 h-4 text-primary" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {t('itemForm.sectionStock')}
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                        {t('item.openingQty')}
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          value={formData.opening_qty ?? ''}
                          onFocus={(e) => e.target.value === '0' && e.target.select()}
                          onChange={(e) => {
                            const qty = Number(e.target.value);
                            setFormData((prev: any) => ({
                              ...prev,
                              opening_qty: qty,
                              opening_godowns: qty === 0 ? [] : prev.opening_godowns,
                            }));
                          }}
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm font-semibold text-foreground text-right tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                        {formData.opening_qty > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowGodownAlloc(true)}
                            title={t('item.allocateGodown')}
                            aria-label={t('item.allocateGodown')}
                            className={cn(
                              'h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer',
                              allocationMatched
                                ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                                : 'border-rose-500/40 text-rose-600 dark:text-rose-400 bg-rose-500/10'
                            )}
                          >
                            <MapPin className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                        {t('item.openingRate')} ({baseCurrencySymbol})
                      </label>
                      <input
                        type="number"
                        value={formData.opening_rate ?? ''}
                        onFocus={(e) => e.target.value === '0' && e.target.select()}
                        onChange={(e) =>
                          setFormData({ ...formData, opening_rate: Number(e.target.value) })
                        }
                        className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm font-semibold text-foreground text-right tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                      />
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                        {t('item.lowStockThreshold')}
                      </label>
                      <input
                        type="number"
                        value={formData.low_stock_threshold ?? ''}
                        onFocus={(e) => e.target.value === '0' && e.target.select()}
                        onChange={(e) =>
                          setFormData({ ...formData, low_stock_threshold: Number(e.target.value) })
                        }
                        placeholder="0"
                        className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground text-right tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                      />
                    </div>
                  </div>
                </div>
              )}

              {(activeSection === 'all' || activeSection === 'pricing') && (
                <div className="bg-card border border-border rounded-xl p-4 lg:p-5 space-y-4 shadow-xs">
                  <div className="flex items-center gap-2 border-b border-border pb-2.5">
                    <Tag className="w-4 h-4 text-primary" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {t('itemForm.sectionPricing')}
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                        {t('item.taxPercent')}
                      </label>
                      <input
                        type="number"
                        value={formData.tax_percent ?? ''}
                        onFocus={(e) => e.target.value === '0' && e.target.select()}
                        onChange={(e) =>
                          setFormData({ ...formData, tax_percent: Number(e.target.value) })
                        }
                        placeholder="0"
                        className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground text-right tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                        {t('item.schemeQty')}
                      </label>
                      <input
                        type="number"
                        value={formData.scheme_qty ?? ''}
                        onFocus={(e) => e.target.value === '0' && e.target.select()}
                        onChange={(e) =>
                          setFormData({ ...formData, scheme_qty: Number(e.target.value) })
                        }
                        placeholder="0"
                        className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground text-right tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider block">
                        {t('item.schemeFreeQty')}
                      </label>
                      <input
                        type="number"
                        value={formData.scheme_free_qty ?? ''}
                        onFocus={(e) => e.target.value === '0' && e.target.select()}
                        onChange={(e) =>
                          setFormData({ ...formData, scheme_free_qty: Number(e.target.value) })
                        }
                        placeholder="0"
                        className="w-full h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground text-right tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                      />
                    </div>
                  </div>

                  {(isBatchEnabled || isExpiryEnabled) && (
                    <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-border/70">
                      {isBatchEnabled && (
                        <label
                          htmlFor="wb_has_batches"
                          className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            id="wb_has_batches"
                            checked={formData.has_batches}
                            onChange={(e) =>
                              setFormData({ ...formData, has_batches: e.target.checked })
                            }
                            className="w-4 h-4 accent-primary rounded border-border"
                          />
                          <span>{t('item.hasBatches')}</span>
                        </label>
                      )}
                      {isExpiryEnabled && (
                        <label
                          htmlFor="wb_has_expiry"
                          className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            id="wb_has_expiry"
                            checked={formData.has_expiry}
                            onChange={(e) =>
                              setFormData({ ...formData, has_expiry: e.target.checked })
                            }
                            className="w-4 h-4 accent-primary rounded border-border"
                          />
                          <span>{t('item.hasExpiry')}</span>
                        </label>
                      )}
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
            <span>{t('itemForm.shortcutSave')}</span>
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

      {sharedModals}
    </div>
  );
}
