import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  Database,
  FileBarChart,
  Filter,
  Hash,
  History,
  Layers,
  Loader2,
  Package,
  Plus,
  QrCode,
  Search,
  Trash2,
  Warehouse,
  Zap,
  Clock,
} from 'lucide-react';
import { format, startOfMonth } from 'date-fns';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { Batch, Item, SerialNumber } from '../types';
import { cn, formatNumber, formatQuantity, getMovementType } from '../lib/utils';
import { EnterpriseModal } from '../components/ui/EnterpriseModal';
import { DateInput } from '../components/DateInput';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import {
  DEFAULT_INVENTORY_ADVANCED_CONFIG,
  InventoryAdvancedConfigModal,
  InventoryAdvancedUiConfig,
} from '../components/inventory/InventoryAdvancedConfigModal';
import {
  ExpiryHealthFilter,
  getBatchExpiryDays,
  GodownSummaryRow,
  InventoryAdvancedTab,
  InventoryAdvancedWorkbench,
  MovementLedgerRow,
} from '../components/inventory/InventoryAdvancedWorkbench';
import { isVisibleFocusableElement } from '../components/voucher/types';

type EntityModalMode =
  | { type: 'batch'; editing: Batch | null }
  | { type: 'serial'; editing: SerialNumber | null }
  | { type: 'godown'; editing: any | null };

export default function InventoryAdvanced() {
  const { user, company } = useAuth();
  const { showNotification } = useNotification();
  const { t, language } = useLanguage();
  const isBn = language === 'bn';
  const settings = useSettings();
  const curr = settings.baseCurrencySymbol || '৳';
  const isWorkbenchMode = settings.inventoryAdvancedPageUiStyle === 'workbench';

  const [items, setItems] = useState<Item[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [serials, setSerials] = useState<SerialNumber[]>([]);
  const [godowns, setGodowns] = useState<any[]>([]);
  const [godownStockDocs, setGodownStockDocs] = useState<any[]>([]);
  const [periodVouchers, setPeriodVouchers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<InventoryAdvancedTab>('batches');
  const [searchTerm, setSearchTerm] = useState('');
  const [godownFilter, setGodownFilter] = useState('All');
  const [healthFilter, setHealthFilter] = useState<ExpiryHealthFilter>('All');
  const [dateRange, setDateRange] = useState({
    start: format(startOfMonth(new Date()), 'yyyy-MM-dd'),
    end: format(new Date(), 'yyyy-MM-dd'),
  });

  // Modals & config
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [entityModal, setEntityModal] = useState<EntityModalMode | null>(null);
  const [savingEntity, setSavingEntity] = useState(false);
  const [updatingSerialId, setUpdatingSerialId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'batch'; item: Batch }
    | { kind: 'serial'; item: SerialNumber }
    | { kind: 'godown'; item: any }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);
  const [codePreview, setCodePreview] = useState<{
    title: string;
    code: string;
    subtitle?: string;
  } | null>(null);

  const [formState, setFormState] = useState({
    item_id: '',
    batch_no: '',
    serial_no: '',
    godown_id: '',
    mfg_date: '',
    expiry_date: '',
    current_qty: '1',
    status: 'Available' as SerialNumber['status'],
    notes: '',
    godown_name: '',
    godown_location: '',
  });

  const entityFormRef = useRef<HTMLFormElement>(null);
  const confirmDeleteBtnRef = useRef<HTMLButtonElement>(null);

  const configStorageKey = `inv_adv_wb_cfg_${user?.companyId || 'default'}`;
  const [uiConfig, setUiConfig] = useState<InventoryAdvancedUiConfig>(() => {
    try {
      const saved = localStorage.getItem(`inv_adv_wb_cfg_${user?.companyId || 'default'}`);
      return saved
        ? { ...DEFAULT_INVENTORY_ADVANCED_CONFIG, ...JSON.parse(saved) }
        : DEFAULT_INVENTORY_ADVANCED_CONFIG;
    } catch {
      return DEFAULT_INVENTORY_ADVANCED_CONFIG;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(configStorageKey);
      if (saved) {
        setUiConfig({ ...DEFAULT_INVENTORY_ADVANCED_CONFIG, ...JSON.parse(saved) });
      }
    } catch {}
  }, [configStorageKey]);

  const handleSaveConfig = (nextConfig: InventoryAdvancedUiConfig) => {
    setUiConfig(nextConfig);
    try {
      localStorage.setItem(configStorageKey, JSON.stringify(nextConfig));
    } catch {}
  };

  // Load cached/period-bounded data ONCE per company/dateRange (NEVER re-fetches on activeTab change!)
  const loadInventoryData = useCallback(
    async (forceRefresh = false) => {
      if (!user?.companyId) return;
      setLoading(true);
      try {
        const [itemsRes, godownsRes, godownStockRes, batchesRes, serialsRes, vouchersRes] =
          await Promise.all([
            erpService.getItems(user.companyId, forceRefresh),
            erpService.getGodowns(user.companyId, forceRefresh),
            erpService.getGodownStock(user.companyId, forceRefresh),
            erpService.getAllBatches(user.companyId, forceRefresh),
            erpService.getAllSerialNumbers(user.companyId, forceRefresh),
            erpService.getVouchersByDateRange(user.companyId, dateRange.start, dateRange.end),
          ]);
        setItems(itemsRes || []);
        setGodowns(godownsRes || []);
        setGodownStockDocs(godownStockRes || []);
        setBatches(batchesRes || []);
        setSerials(serialsRes || []);
        setPeriodVouchers(vouchersRes || []);
      } catch (error) {
        console.error('Error loading advanced inventory:', error);
        showNotification('Failed to load inventory data', 'error');
      } finally {
        setLoading(false);
      }
    },
    [dateRange.end, dateRange.start, showNotification, user?.companyId]
  );

  useEffect(() => {
    loadInventoryData(false);
  }, [loadInventoryData]);

  const itemMap = useMemo(() => {
    const map: Record<string, Item> = {};
    items.forEach((it) => {
      map[it.id] = it;
    });
    return map;
  }, [items]);

  const godownMap = useMemo(() => {
    const map: Record<string, any> = {};
    godowns.forEach((g) => {
      map[g.id] = g;
    });
    return map;
  }, [godowns]);

  // Real Godown summaries from cached godowns + merged godown_stock + opening_godowns
  const godownSummaries = useMemo<GodownSummaryRow[]>(() => {
    const pairQty: Record<string, Record<string, number>> = {};
    godowns.forEach((g) => {
      pairQty[g.id] = {};
    });

    items.forEach((it) => {
      (it.opening_godowns || []).forEach((og: any) => {
        if (!og.godown_id || !pairQty[og.godown_id]) return;
        const qty = Number(og.qty) || 0;
        if (qty === 0) return;
        const itemId = String(it.id);
        pairQty[og.godown_id][itemId] = (pairQty[og.godown_id][itemId] || 0) + qty;
      });
    });

    godownStockDocs.forEach((gs: any) => {
      if (!gs.godown_id || !pairQty[gs.godown_id] || !gs.item_id) return;
      const qty = Number(gs.current_stock) || 0;
      if (qty === 0) return;
      const itemId = String(gs.item_id);
      pairQty[gs.godown_id][itemId] = (pairQty[gs.godown_id][itemId] || 0) + qty;
    });

    const agg: Record<string, { itemIds: Set<string>; totalQty: number; totalValue: number }> = {};
    godowns.forEach((g) => {
      agg[g.id] = { itemIds: new Set<string>(), totalQty: 0, totalValue: 0 };
      const entries = pairQty[g.id] || {};
      Object.entries(entries).forEach(([itemId, qty]) => {
        if (qty === 0) return;
        const item = itemMap[itemId];
        const unitRate = Number(item?.avg_cost) || Number(item?.opening_rate) || 0;
        agg[g.id].itemIds.add(itemId);
        agg[g.id].totalQty += qty;
        agg[g.id].totalValue += qty * unitRate;
      });
    });

    return godowns.map((g) => ({
      id: g.id,
      name: g.name || 'Unnamed Godown',
      location: g.location || g.address || '',
      itemsCount: agg[g.id]?.itemIds.size || 0,
      totalQty: agg[g.id]?.totalQty || 0,
      totalValue: agg[g.id]?.totalValue || 0,
      raw: g,
    }));
  }, [godownStockDocs, godowns, itemMap, items]);

  // Real Period Movement Ledger from period-bounded vouchers
  const movementRows = useMemo<MovementLedgerRow[]>(() => {
    const rows: MovementLedgerRow[] = [];
    periodVouchers.forEach((v) => {
      const invList = Array.isArray(v.inventory) ? v.inventory : [];
      const vType = String(v.v_type || '');
      const vTypeLower = vType.toLowerCase().trim();
      invList.forEach((inv: any, idx: number) => {
        const item = itemMap[inv.item_id];
        const billedQty = Number(inv.qty) || 0;
        const freeQty = Number(inv.free_qty) || 0;
        const qty = billedQty + freeQty;
        const rate = Number(inv.rate) || Number(item?.avg_cost) || Number(item?.opening_rate) || 0;
        const hasExplicitAmount =
          inv.amount !== undefined && inv.amount !== null && inv.amount !== '';
        const amount = hasExplicitAmount ? Number(inv.amount) || 0 : billedQty * rate;
        const adjQty =
          inv.adjustment_qty !== undefined &&
          inv.adjustment_qty !== null &&
          inv.adjustment_qty !== ''
            ? Number(inv.adjustment_qty)
            : undefined;
        const isOutward =
          vTypeLower === 'physical stock' &&
          typeof adjQty === 'number' &&
          Number.isFinite(adjQty)
            ? adjQty < 0
            : getMovementType({
                ...inv,
                v_type: vType,
                adjustment_qty: adjQty,
              }) === 'outward';
        rows.push({
          id: inv.id || `${v.id}_${idx}`,
          date: v.v_date || '',
          voucherNo: v.v_no || v.reference_no || v.id.slice(0, 8),
          vType,
          itemId: inv.item_id || '',
          itemName: inv.item_name || item?.name || inv.item_id || 'Unknown Item',
          unitName: inv.unit || item?.unit_name || '',
          godownName:
            (inv.godown_id ? godownMap[inv.godown_id]?.name : '') ||
            inv.godown_name ||
            t('invAdvWb.mainGodown'),
          batchNo: inv.batch_no || '',
          movementType: isOutward ? 'Outward' : 'Inward',
          qty,
          rate,
          amount,
        });
      });
    });
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [godownMap, itemMap, periodVouchers, t]);

  const lowStockItems = useMemo(() => {
    return items
      .filter((it) => {
        const rawThr = it.low_stock_threshold as unknown;
        const thr =
          rawThr === undefined || rawThr === null || rawThr === ''
            ? 5
            : Number.isFinite(Number(rawThr))
            ? Number(rawThr)
            : 5;
        return (Number(it.current_stock) || 0) <= thr;
      })
      .sort((a, b) => (a.current_stock || 0) - (b.current_stock || 0));
  }, [items]);

  const expiringBatches = useMemo(() => {
    return batches
      .filter((b) => {
        const d = getBatchExpiryDays(b.expiry_date);
        return d !== null && d <= 30;
      })
      .sort((a, b) => (a.expiry_date || '').localeCompare(b.expiry_date || ''));
  }, [batches]);

  const openEntityModal = (mode: EntityModalMode) => {
    setEntityModal(mode);
    if (mode.type === 'batch') {
      const b = mode.editing;
      setFormState({
        item_id: b?.item_id || items[0]?.id || '',
        batch_no: b?.batch_no || '',
        serial_no: '',
        godown_id: b?.godown_id || godowns[0]?.id || '',
        mfg_date: b?.mfg_date || '',
        expiry_date: b?.expiry_date || '',
        current_qty: String(b?.current_qty ?? 1),
        status: 'Available',
        notes: b?.notes || '',
        godown_name: '',
        godown_location: '',
      });
    } else if (mode.type === 'serial') {
      const s = mode.editing;
      setFormState({
        item_id: s?.item_id || items[0]?.id || '',
        batch_no: '',
        serial_no: s?.serial_no || s?.id || '',
        godown_id: s?.godown_id || godowns[0]?.id || '',
        mfg_date: '',
        expiry_date: '',
        current_qty: '1',
        status: s?.status || 'Available',
        notes: s?.notes || '',
        godown_name: '',
        godown_location: '',
      });
    } else {
      const g = mode.editing;
      setFormState({
        item_id: '',
        batch_no: '',
        serial_no: '',
        godown_id: '',
        mfg_date: '',
        expiry_date: '',
        current_qty: '1',
        status: 'Available',
        notes: '',
        godown_name: g?.name || '',
        godown_location: g?.location || g?.address || '',
      });
    }
  };

  const handleSaveEntity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || !entityModal || savingEntity) return;

    setSavingEntity(true);
    try {
      if (entityModal.type === 'batch') {
        if (!formState.item_id || !formState.batch_no.trim()) {
          showNotification(t('invAdvWb.validationRequired'), 'error');
          setSavingEntity(false);
          return;
        }
        const pickedItem = itemMap[formState.item_id];
        const pickedGodown = godownMap[formState.godown_id];
        const payload: Partial<Batch> = {
          companyId: user.companyId,
          item_id: formState.item_id,
          item_name: pickedItem?.name || '',
          batch_no: formState.batch_no.trim(),
          godown_id: formState.godown_id || '',
          godown_name: pickedGodown?.name || '',
          mfg_date: formState.mfg_date || '',
          expiry_date: formState.expiry_date || '',
          current_qty: parseFloat(formState.current_qty) || 0,
          notes: formState.notes.trim(),
        };
        if (entityModal.editing) {
          await erpService.updateBatch(entityModal.editing.id, payload, user.companyId);
        } else {
          await erpService.createBatch(payload);
        }
      } else if (entityModal.type === 'serial') {
        if (!formState.item_id || !formState.serial_no.trim()) {
          showNotification(t('invAdvWb.validationRequired'), 'error');
          setSavingEntity(false);
          return;
        }
        const pickedItem = itemMap[formState.item_id];
        const pickedGodown = godownMap[formState.godown_id];
        const payload: Partial<SerialNumber> = {
          companyId: user.companyId,
          item_id: formState.item_id,
          item_name: pickedItem?.name || '',
          serial_no: formState.serial_no.trim(),
          godown_id: formState.godown_id || '',
          godown_name: pickedGodown?.name || '',
          status: formState.status,
          notes: formState.notes.trim(),
        };
        if (entityModal.editing) {
          await erpService.updateSerialNumber(entityModal.editing.id, payload, user.companyId);
        } else {
          await erpService.createSerialNumber(payload);
        }
      } else if (entityModal.type === 'godown') {
        if (!formState.godown_name.trim()) {
          showNotification(t('invAdvWb.validationRequired'), 'error');
          setSavingEntity(false);
          return;
        }
        const payload = {
          name: formState.godown_name.trim(),
          location: formState.godown_location.trim(),
        };
        if (entityModal.editing) {
          await erpService.updateGodown(entityModal.editing.id, payload, user.companyId);
        } else {
          await erpService.createGodown(user.companyId, payload);
        }
      }

      showNotification(t('invAdvWb.savedSuccess'));
      setEntityModal(null);
      await loadInventoryData(false);
    } catch (error: any) {
      showNotification(error?.message || t('invAdvWb.saveFailed'), 'error');
    } finally {
      setSavingEntity(false);
    }
  };

  const handleSerialStatusChange = async (
    serial: SerialNumber,
    nextStatus: SerialNumber['status']
  ) => {
    if (!user?.companyId || updatingSerialId === serial.id) return;
    setUpdatingSerialId(serial.id);
    try {
      await erpService.updateSerialNumber(serial.id, { status: nextStatus }, user.companyId);
      setSerials((prev) =>
        prev.map((s) => (s.id === serial.id ? { ...s, status: nextStatus } : s))
      );
      showNotification(t('invAdvWb.savedSuccess'));
    } catch {
      showNotification(t('invAdvWb.saveFailed'), 'error');
    } finally {
      setUpdatingSerialId(null);
    }
  };

  const executeDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'batch') {
        await erpService.deleteBatch(deleteTarget.item.id, user?.companyId);
        setBatches((prev) => prev.filter((b) => b.id !== deleteTarget.item.id));
      } else if (deleteTarget.kind === 'serial') {
        await erpService.deleteSerialNumber(deleteTarget.item.id, user?.companyId);
        setSerials((prev) => prev.filter((s) => s.id !== deleteTarget.item.id));
      } else {
        await erpService.deleteGodown(deleteTarget.item.id, user?.companyId);
        setGodowns((prev) => prev.filter((g) => g.id !== deleteTarget.item.id));
      }
      showNotification(t('invAdvWb.deletedSuccess'));
      setDeleteTarget(null);
    } catch {
      showNotification(t('invAdvWb.deleteFailed'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  useEffect(() => {
    if (!deleteTarget) return;
    const raf = requestAnimationFrame(() => {
      confirmDeleteBtnRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [deleteTarget]);

  const handleModalFormEnter = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.tagName === 'TEXTAREA' || target?.tagName === 'BUTTON') return;
    const formEl = entityFormRef.current;
    if (!formEl) return;
    const focusables = Array.from(
      formEl.querySelectorAll<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button[type="submit"]:not([disabled])'
      )
    ).filter((el) => isVisibleFocusableElement(el));
    const currentIdx = focusables.indexOf(e.currentTarget as HTMLElement);
    if (currentIdx === -1) return;
    const nextEl = focusables[currentIdx + 1];
    if (nextEl && nextEl.getAttribute('type') !== 'submit') {
      e.preventDefault();
      nextEl.focus();
      if (nextEl instanceof HTMLInputElement && nextEl.dataset.segmentedDate !== 'true') {
        nextEl.select();
      }
    } else if (nextEl && nextEl.getAttribute('type') === 'submit') {
      e.preventDefault();
      nextEl.click();
    }
  };

  // Exports (respecting active filters, search, godown, expiry health, and language)
  const formatTotalQty = (q: any) => {
    const num = Number(q) || 0;
    return Number.isInteger(num) ? num.toLocaleString() : formatNumber(num);
  };

  const filteredBatchesForExport = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return batches
      .filter((b) => {
        const item = itemMap[b.item_id];
        const iName = b.item_name || item?.name || '';
        const gName =
          b.godown_name || (b.godown_id ? godownMap[b.godown_id]?.name : '') || '';
        const matchesSearch =
          !q ||
          (b.batch_no || '').toLowerCase().includes(q) ||
          iName.toLowerCase().includes(q) ||
          gName.toLowerCase().includes(q) ||
          (b.notes || '').toLowerCase().includes(q);
        const matchesGodown =
          godownFilter === 'All' ||
          b.godown_id === godownFilter ||
          gName === godownFilter;
        const days = getBatchExpiryDays(b.expiry_date);
        const matchesHealth =
          healthFilter === 'All' ||
          (healthFilter === 'Expired' && days !== null && days < 0) ||
          (healthFilter === 'ExpiringSoon' && days !== null && days >= 0 && days <= 30) ||
          (healthFilter === 'Healthy' && days !== null && days > 30) ||
          (healthFilter === 'NoExpiry' && days === null);
        return matchesSearch && matchesGodown && matchesHealth;
      })
      .sort((a, b) => {
        if (activeTab === 'expiry') {
          return (a.expiry_date || '9999-12-31').localeCompare(b.expiry_date || '9999-12-31');
        }
        return (a.batch_no || '').localeCompare(b.batch_no || '');
      });
  }, [activeTab, batches, godownFilter, godownMap, healthFilter, itemMap, searchTerm]);

  const filteredSerialsForExport = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return serials.filter((s) => {
      const item = itemMap[s.item_id];
      const iName = s.item_name || item?.name || '';
      const gName =
        s.godown_name || (s.godown_id ? godownMap[s.godown_id]?.name : '') || '';
      const serialCode = s.serial_no || s.id;
      const matchesSearch =
        !q ||
        serialCode.toLowerCase().includes(q) ||
        iName.toLowerCase().includes(q) ||
        gName.toLowerCase().includes(q) ||
        (s.status || '').toLowerCase().includes(q);
      const matchesGodown =
        godownFilter === 'All' ||
        s.godown_id === godownFilter ||
        gName === godownFilter;
      return matchesSearch && matchesGodown;
    });
  }, [godownFilter, godownMap, itemMap, searchTerm, serials]);

  const filteredGodownsForExport = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return godownSummaries.filter((g) => {
      const matchesGodown = godownFilter === 'All' || g.id === godownFilter;
      const matchesSearch =
        !q ||
        g.name.toLowerCase().includes(q) ||
        g.location.toLowerCase().includes(q);
      return matchesGodown && matchesSearch;
    });
  }, [godownFilter, godownSummaries, searchTerm]);

  const filteredMovementsForExport = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return movementRows.filter((m) => {
      const matchesGodown =
        godownFilter === 'All' ||
        m.godownName === (godownMap[godownFilter]?.name || godownFilter);
      const matchesSearch =
        !q ||
        m.itemName.toLowerCase().includes(q) ||
        m.voucherNo.toLowerCase().includes(q) ||
        m.vType.toLowerCase().includes(q) ||
        m.godownName.toLowerCase().includes(q) ||
        m.batchNo.toLowerCase().includes(q);
      return matchesGodown && matchesSearch;
    });
  }, [godownFilter, godownMap, movementRows, searchTerm]);

  const totalStockValuation = useMemo(
    () =>
      items.reduce(
        (sum, it) =>
          sum +
          (Number(it.current_stock) || 0) * (Number(it.avg_cost) || Number(it.opening_rate) || 0),
        0
      ),
    [items]
  );

  const filteredValuation =
    activeTab === 'godowns'
      ? filteredGodownsForExport.reduce((sum, g) => sum + (Number(g.totalValue) || 0), 0)
      : totalStockValuation;

  const formattedStartDate = formatReportDate(dateRange.start, settings.dateFormat);
  const formattedEndDate = formatReportDate(dateRange.end, settings.dateFormat);
  const activeGodownLabel =
    godownFilter === 'All' ? '' : godownMap[godownFilter]?.name || godownFilter;
  const healthLabelMap: Record<ExpiryHealthFilter, string> = {
    All: '',
    Expired: isBn ? 'মেয়াদোত্তীর্ণ' : 'Expired',
    ExpiringSoon: isBn ? 'শীঘ্রই মেয়াদোত্তীর্ণ' : 'Expiring Soon',
    Healthy: isBn ? 'ভালো' : 'Healthy',
    NoExpiry: isBn ? 'মেয়াদ নেই' : 'No Expiry',
  };
  const reportSubtitle = [
    t(`invAdvWb.tab.${activeTab}`),
    `${isBn ? 'সময়কাল' : 'Period'}: ${formattedStartDate} ${isBn ? 'থেকে' : 'to'} ${formattedEndDate}`,
    activeGodownLabel ? `${t('invAdvWb.godown')}: ${activeGodownLabel}` : null,
    (activeTab === 'batches' || activeTab === 'expiry') && healthFilter !== 'All'
      ? `${isBn ? 'অবস্থা' : 'Health'}: ${healthLabelMap[healthFilter]}`
      : null,
    searchTerm.trim() ? `${isBn ? 'খোঁজ' : 'Search'}: "${searchTerm.trim()}"` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  const exportOrientation: 'portrait' | 'landscape' =
    activeTab === 'history' ? 'landscape' : 'portrait';

  const buildInventoryPrintHtml = () => {
    const columns =
      activeTab === 'godowns'
        ? [
            { label: '#', align: 'center' as const, width: '7%' },
            { label: t('invAdvWb.godownName'), align: 'left' as const, width: '30%' },
            { label: t('invAdvWb.godownLocation'), align: 'left' as const, width: '25%' },
            { label: t('invAdvWb.godownItemsCount'), align: 'center' as const, width: '12%' },
            { label: t('invAdvWb.godownTotalQty'), align: 'right' as const, width: '13%' },
            { label: t('invAdvWb.godownValue'), align: 'right' as const, width: '13%' },
          ]
        : activeTab === 'serials'
        ? [
            { label: '#', align: 'center' as const, width: '7%' },
            { label: t('invAdvWb.item'), align: 'left' as const, width: '32%' },
            { label: t('invAdvWb.serialNo'), align: 'left' as const, width: '22%' },
            { label: t('invAdvWb.godown'), align: 'left' as const, width: '23%' },
            { label: t('invAdvWb.status'), align: 'center' as const, width: '16%' },
          ]
        : activeTab === 'history'
        ? [
            { label: '#', align: 'center' as const, width: '5%' },
            { label: t('invAdvWb.date'), align: 'center' as const, width: '12%' },
            { label: t('invAdvWb.voucherNo'), align: 'left' as const, width: '17%' },
            { label: t('invAdvWb.item'), align: 'left' as const, width: '26%' },
            { label: t('invAdvWb.godown'), align: 'left' as const, width: '16%' },
            { label: t('invAdvWb.quantity'), align: 'right' as const, width: '11%' },
            { label: t('invAdvWb.amount'), align: 'right' as const, width: '13%' },
          ]
        : [
            { label: '#', align: 'center' as const, width: '7%' },
            { label: t('invAdvWb.item'), align: 'left' as const, width: '29%' },
            { label: t('invAdvWb.batchNo'), align: 'left' as const, width: '18%' },
            { label: t('invAdvWb.godown'), align: 'left' as const, width: '18%' },
            { label: t('invAdvWb.expiryDate'), align: 'center' as const, width: '15%' },
            { label: t('invAdvWb.quantity'), align: 'right' as const, width: '13%' },
          ];

    const rows =
      activeTab === 'godowns'
        ? filteredGodownsForExport.map((g, idx) => ({
            cells: [
              String(idx + 1),
              g.name,
              g.location || '—',
              String(g.itemsCount),
              formatTotalQty(g.totalQty),
              `${curr} ${formatNumber(g.totalValue)}`,
            ],
          }))
        : activeTab === 'serials'
        ? filteredSerialsForExport.map((s, idx) => ({
            cells: [
              String(idx + 1),
              s.item_name || itemMap[s.item_id]?.name || s.item_id,
              s.serial_no || s.id,
              s.godown_name || (s.godown_id ? godownMap[s.godown_id]?.name : '') || t('invAdvWb.mainGodown'),
              t(`invAdvWb.serialStatus.${s.status}`),
            ],
          }))
        : activeTab === 'history'
        ? filteredMovementsForExport.map((m, idx) => ({
            cells: [
              String(idx + 1),
              formatReportDate(m.date, settings.dateFormat),
              `${m.voucherNo} (${m.vType})`,
              m.itemName,
              m.godownName,
              `${m.movementType === 'Outward' ? '-' : '+'}${formatQuantity(m.qty, m.unitName)}`,
              `${curr} ${formatNumber(m.amount)}`,
            ],
          }))
        : filteredBatchesForExport.map((b, idx) => ({
            cells: [
              String(idx + 1),
              b.item_name || itemMap[b.item_id]?.name || b.item_id,
              b.batch_no,
              b.godown_name || (b.godown_id ? godownMap[b.godown_id]?.name : '') || t('invAdvWb.mainGodown'),
              b.expiry_date ? formatReportDate(b.expiry_date, settings.dateFormat) : '—',
              formatQuantity(b.current_qty || 0, itemMap[b.item_id]?.unit_name),
            ],
          }));

    return buildReportPrintHtml({
      title: t('invAdvWb.reportTitle'),
      subtitle: reportSubtitle,
      settings,
      company,
      orientation: exportOrientation,
      summaryCards: [
        { label: t('invAdvWb.totalValuation'), value: `${curr} ${formatNumber(filteredValuation)}` },
        { label: t('invAdvWb.activeBatches'), value: String(filteredBatchesForExport.length) },
        { label: t('invAdvWb.verifiedSerials'), value: String(filteredSerialsForExport.length) },
        { label: t('invAdvWb.periodMovements'), value: String(filteredMovementsForExport.length) },
      ],
      sections: [{ columns, rows }],
    });
  };

  const handlePrint = () => executePrint(buildInventoryPrintHtml());

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('invAdvWb.reportTitle'),
      subtitle: reportSubtitle,
      fileName: `Inventory_Advanced_${activeTab}`,
      htmlContent: buildInventoryPrintHtml(),
      settings,
      company,
      orientation: exportOrientation,
    });
  };

  const handleDownloadExcel = () => {
    let headers: string[] = [];
    let rows: Record<string, any>[] = [];
    if (activeTab === 'godowns') {
      headers = [
        '#',
        t('invAdvWb.godownName'),
        t('invAdvWb.godownLocation'),
        t('invAdvWb.godownItemsCount'),
        t('invAdvWb.godownTotalQty'),
        t('invAdvWb.godownValue'),
      ];
      rows = filteredGodownsForExport.map((g, idx) => ({
        '#': idx + 1,
        [headers[1]]: g.name,
        [headers[2]]: g.location || '—',
        [headers[3]]: g.itemsCount,
        [headers[4]]: g.totalQty,
        [headers[5]]: Number(g.totalValue.toFixed(2)),
      }));
    } else if (activeTab === 'serials') {
      headers = [
        '#',
        t('invAdvWb.item'),
        t('invAdvWb.serialNo'),
        t('invAdvWb.godown'),
        t('invAdvWb.status'),
        isBn ? 'নোট' : 'Notes',
      ];
      rows = filteredSerialsForExport.map((s, idx) => ({
        '#': idx + 1,
        [headers[1]]: s.item_name || itemMap[s.item_id]?.name || s.item_id,
        [headers[2]]: s.serial_no || s.id,
        [headers[3]]: s.godown_name || (s.godown_id ? godownMap[s.godown_id]?.name : '') || t('invAdvWb.mainGodown'),
        [headers[4]]: t(`invAdvWb.serialStatus.${s.status}`),
        [headers[5]]: s.notes || '',
      }));
    } else if (activeTab === 'history') {
      headers = [
        '#',
        t('invAdvWb.date'),
        t('invAdvWb.voucherNo'),
        isBn ? 'ধরন' : 'Type',
        t('invAdvWb.item'),
        t('invAdvWb.godown'),
        isBn ? 'মুভমেন্ট' : 'Movement',
        t('invAdvWb.quantity'),
        t('invAdvWb.amount'),
      ];
      rows = filteredMovementsForExport.map((m, idx) => ({
        '#': idx + 1,
        [headers[1]]: formatReportDate(m.date, settings.dateFormat),
        [headers[2]]: m.voucherNo,
        [headers[3]]: m.vType,
        [headers[4]]: m.itemName,
        [headers[5]]: m.godownName,
        [headers[6]]: m.movementType,
        [headers[7]]: m.qty,
        [headers[8]]: Number(m.amount.toFixed(2)),
      }));
    } else {
      headers = [
        '#',
        t('invAdvWb.item'),
        t('invAdvWb.batchNo'),
        t('invAdvWb.godown'),
        isBn ? 'উৎপাদন তারিখ' : 'Mfg Date',
        t('invAdvWb.expiryDate'),
        t('invAdvWb.quantity'),
      ];
      rows = filteredBatchesForExport.map((b, idx) => ({
        '#': idx + 1,
        [headers[1]]: b.item_name || itemMap[b.item_id]?.name || b.item_id,
        [headers[2]]: b.batch_no,
        [headers[3]]: b.godown_name || (b.godown_id ? godownMap[b.godown_id]?.name : '') || t('invAdvWb.mainGodown'),
        [headers[4]]: b.mfg_date ? formatReportDate(b.mfg_date, settings.dateFormat) : '—',
        [headers[5]]: b.expiry_date ? formatReportDate(b.expiry_date, settings.dateFormat) : '—',
        [headers[6]]: Number(b.current_qty) || 0,
      }));
    }

    exportStructuredExcel({
      fileName: `Inventory_Advanced_${activeTab}`,
      sheetName: activeTab.toUpperCase(),
      title: t('invAdvWb.reportTitle'),
      subtitle: reportSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const filteredExpiring = filteredBatchesForExport.filter((b) => {
      const d = getBatchExpiryDays(b.expiry_date);
      return d !== null && d <= 30;
    }).length;
    shareReportViaEmail({
      title: t('invAdvWb.reportTitle'),
      subtitle: reportSubtitle,
      settings,
      company,
      summaryLines: [
        `${t('invAdvWb.totalValuation')}: ${curr} ${formatNumber(filteredValuation)}`,
        `${t('invAdvWb.activeBatches')}: ${filteredBatchesForExport.length} (${isBn ? 'মেয়াদোত্তীর্ণ/শীঘ্রই' : 'Expiring/Expired'}: ${filteredExpiring})`,
        `${t('invAdvWb.verifiedSerials')}: ${filteredSerialsForExport.length}`,
        `${t('invAdvWb.godown')}: ${filteredGodownsForExport.length}`,
        `${t('invAdvWb.periodMovements')}: ${filteredMovementsForExport.length}`,
      ],
    });
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setGodownFilter('All');
    setHealthFilter('All');
    setDateRange({
      start: format(startOfMonth(new Date()), 'yyyy-MM-dd'),
      end: format(new Date(), 'yyyy-MM-dd'),
    });
  };

  const deleteConfirmModal = (
    <EnterpriseModal
      isOpen={Boolean(deleteTarget)}
      onClose={() => {
        if (!deleting) setDeleteTarget(null);
      }}
      size="md"
      title={
        deleteTarget?.kind === 'batch'
          ? t('invAdvWb.deleteBatchTitle')
          : deleteTarget?.kind === 'serial'
          ? t('invAdvWb.deleteSerialTitle')
          : t('invAdvWb.deleteGodownTitle')
      }
      icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
      footer={
        <>
          <span className="text-[11px] text-muted-foreground">
            {t('prodWb.deleteShortcutHint')}
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="h-9 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={confirmDeleteBtnRef}
              type="button"
              disabled={deleting}
              onClick={executeDelete}
              className="h-9 px-4 rounded-lg bg-rose-600 text-white hover:bg-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              {deleting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>{t('common.delete')}</span>
            </button>
          </div>
        </>
      }
    >
      <p className="text-sm text-muted-foreground leading-relaxed">
        {t('invAdvWb.deleteConfirm')}
      </p>
    </EnterpriseModal>
  );

  const entityFormModal = (
    <EnterpriseModal
      isOpen={Boolean(entityModal)}
      onClose={() => {
        if (!savingEntity) setEntityModal(null);
      }}
      size="md"
      title={
        entityModal?.type === 'batch'
          ? entityModal.editing
            ? t('invAdvWb.editBatch')
            : t('invAdvWb.addBatch')
          : entityModal?.type === 'serial'
          ? entityModal.editing
            ? t('invAdvWb.editSerial')
            : t('invAdvWb.addSerial')
          : entityModal?.editing
          ? t('invAdvWb.editGodown')
          : t('invAdvWb.addGodown')
      }
      icon={
        entityModal?.type === 'serial' ? (
          <Hash className="w-4 h-4 text-primary" />
        ) : entityModal?.type === 'godown' ? (
          <Warehouse className="w-4 h-4 text-primary" />
        ) : (
          <Layers className="w-4 h-4 text-primary" />
        )
      }
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <button
            type="button"
            disabled={savingEntity}
            onClick={() => setEntityModal(null)}
            className="h-9 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={savingEntity}
            onClick={() => entityFormRef.current?.requestSubmit()}
            className="h-9 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
          >
            {savingEntity ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>{t('common.save')}</span>
          </button>
        </div>
      }
    >
      {entityModal && (
        <form ref={entityFormRef} onSubmit={handleSaveEntity} className="space-y-3.5">
          {!entityModal.editing && (
            <div className="flex items-center gap-1.5 bg-muted/50 p-1 rounded-lg border border-border">
              {(['batch', 'serial', 'godown'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => openEntityModal({ type: kind, editing: null })}
                  className={cn(
                    'flex-1 py-1.5 rounded-md text-[11px] font-semibold uppercase tracking-wider cursor-pointer transition-colors',
                    entityModal.type === kind
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {kind === 'batch'
                    ? t('invAdvWb.addBatch')
                    : kind === 'serial'
                    ? t('invAdvWb.addSerial')
                    : t('invAdvWb.addGodown')}
                </button>
              ))}
            </div>
          )}

          {entityModal.type === 'godown' ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('invAdvWb.godownName')} *
                </label>
                <input
                  type="text"
                  required
                  value={formState.godown_name}
                  onChange={(e) => setFormState((p) => ({ ...p, godown_name: e.target.value }))}
                  onKeyDown={handleModalFormEnter}
                  className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('invAdvWb.godownLocation')}
                </label>
                <input
                  type="text"
                  value={formState.godown_location}
                  onChange={(e) => setFormState((p) => ({ ...p, godown_location: e.target.value }))}
                  onKeyDown={handleModalFormEnter}
                  className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('invAdvWb.item')} *
                </label>
                <select
                  required
                  value={formState.item_id}
                  onChange={(e) => setFormState((p) => ({ ...p, item_id: e.target.value }))}
                  onKeyDown={handleModalFormEnter}
                  className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
                >
                  <option value="">{t('invAdvWb.selectItem')}</option>
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({formatQuantity(it.current_stock || 0, it.unit_name)})
                    </option>
                  ))}
                </select>
              </div>

              {entityModal.type === 'batch' ? (
                <>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {t('invAdvWb.batchNo')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.batch_no}
                      onChange={(e) => setFormState((p) => ({ ...p, batch_no: e.target.value }))}
                      onKeyDown={handleModalFormEnter}
                      placeholder={t('invAdvWb.batchNoPlaceholder')}
                      className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-mono text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {t('invAdvWb.quantity')}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={formState.current_qty}
                      onChange={(e) => setFormState((p) => ({ ...p, current_qty: e.target.value }))}
                      onKeyDown={handleModalFormEnter}
                      className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-mono text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {t('invAdvWb.mfgDate')}
                    </label>
                    <DateInput
                      value={formState.mfg_date}
                      onChange={(v) => setFormState((p) => ({ ...p, mfg_date: v }))}
                      onKeyDown={handleModalFormEnter}
                      fieldSize="semi-compact"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {t('invAdvWb.expiryDate')}
                    </label>
                    <DateInput
                      value={formState.expiry_date}
                      onChange={(v) => setFormState((p) => ({ ...p, expiry_date: v }))}
                      onKeyDown={handleModalFormEnter}
                      fieldSize="semi-compact"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {t('invAdvWb.serialNo')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.serial_no}
                      onChange={(e) => setFormState((p) => ({ ...p, serial_no: e.target.value }))}
                      onKeyDown={handleModalFormEnter}
                      placeholder={t('invAdvWb.serialNoPlaceholder')}
                      className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-mono text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {t('invAdvWb.status')}
                    </label>
                    <select
                      value={formState.status}
                      onChange={(e) =>
                        setFormState((p) => ({
                          ...p,
                          status: e.target.value as SerialNumber['status'],
                        }))
                      }
                      onKeyDown={handleModalFormEnter}
                      className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
                    >
                      {(['Available', 'Sold', 'Damaged', 'Returned'] as const).map((st) => (
                        <option key={st} value={st}>
                          {t(`invAdvWb.serialStatus.${st}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              <div className="space-y-1 sm:col-span-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('invAdvWb.godown')}
                </label>
                <select
                  value={formState.godown_id}
                  onChange={(e) => setFormState((p) => ({ ...p, godown_id: e.target.value }))}
                  onKeyDown={handleModalFormEnter}
                  className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
                >
                  <option value="">{t('invAdvWb.mainGodown')}</option>
                  {godowns.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('invAdvWb.notes')}
                </label>
                <input
                  type="text"
                  value={formState.notes}
                  onChange={(e) => setFormState((p) => ({ ...p, notes: e.target.value }))}
                  onKeyDown={handleModalFormEnter}
                  className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary"
                />
              </div>
            </div>
          )}
        </form>
      )}
    </EnterpriseModal>
  );

  const codePreviewModal = (
    <EnterpriseModal
      isOpen={Boolean(codePreview)}
      onClose={() => setCodePreview(null)}
      size="md"
      title={t('invAdvWb.codeModalTitle')}
      subtitle={codePreview?.title}
      icon={<QrCode className="w-4 h-4 text-primary" />}
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <button
            type="button"
            onClick={() => {
              if (codePreview?.code && navigator.clipboard) {
                navigator.clipboard.writeText(codePreview.code);
                showNotification(t('invAdvWb.codeCopied'));
              }
            }}
            className="h-9 px-3.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{t('invAdvWb.copyCode')}</span>
          </button>
          <button
            type="button"
            onClick={() => setCodePreview(null)}
            className="h-9 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold cursor-pointer"
          >
            {t('common.close')}
          </button>
        </div>
      }
    >
      {codePreview && (
        <div className="p-4 rounded-xl border border-border bg-muted/30 text-center space-y-2">
          <p className="text-xs font-semibold text-foreground">{codePreview.title}</p>
          <p className="text-xl font-mono font-bold tracking-widest text-primary py-2 px-3 bg-background border border-border rounded-lg">
            {codePreview.code}
          </p>
          {codePreview.subtitle && (
            <p className="text-[11px] text-muted-foreground">{codePreview.subtitle}</p>
          )}
        </div>
      )}
    </EnterpriseModal>
  );

  // Workbench Mode
  if (isWorkbenchMode) {
    return (
      <>
        <InventoryAdvancedWorkbench
          activeTab={activeTab}
          onTabChange={setActiveTab}
          loading={loading}
          items={items}
          batches={batches}
          serials={serials}
          godowns={godowns}
          godownSummaries={godownSummaries}
          movementRows={movementRows}
          lowStockItems={lowStockItems}
          expiringBatches={expiringBatches}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          godownFilter={godownFilter}
          onGodownFilterChange={setGodownFilter}
          healthFilter={healthFilter}
          onHealthFilterChange={setHealthFilter}
          startDate={dateRange.start}
          endDate={dateRange.end}
          onStartDateChange={(val) => setDateRange((p) => ({ ...p, start: val }))}
          onEndDateChange={(val) => setDateRange((p) => ({ ...p, end: val }))}
          uiConfig={uiConfig}
          isModalOpen={
            isConfigOpen ||
            Boolean(entityModal) ||
            Boolean(deleteTarget) ||
            Boolean(codePreview)
          }
          updatingSerialId={updatingSerialId}
          onOpenConfig={() => setIsConfigOpen(true)}
          onToggleAuditPanel={() =>
            handleSaveConfig({ ...uiConfig, showAuditPanel: !uiConfig.showAuditPanel })
          }
          onInitializeStock={(kind) =>
            openEntityModal({ type: kind || 'batch', editing: null })
          }
          onEditBatch={(b) => openEntityModal({ type: 'batch', editing: b })}
          onDeleteBatch={(b) => setDeleteTarget({ kind: 'batch', item: b })}
          onEditSerial={(s) => openEntityModal({ type: 'serial', editing: s })}
          onDeleteSerial={(s) => setDeleteTarget({ kind: 'serial', item: s })}
          onSerialStatusChange={handleSerialStatusChange}
          onEditGodown={(g) => openEntityModal({ type: 'godown', editing: g })}
          onDeleteGodown={(g) => setDeleteTarget({ kind: 'godown', item: g })}
          onShowCodeModal={(title, code, subtitle) =>
            setCodePreview({ title, code, subtitle })
          }
          onRefresh={() => loadInventoryData(true)}
          onResetFilters={handleResetFilters}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleDownloadExcel}
          onEmailReport={handleEmailReport}
        />

        <InventoryAdvancedConfigModal
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
          config={uiConfig}
          onSave={handleSaveConfig}
        />

        {entityFormModal}
        {deleteConfirmModal}
        {codePreviewModal}
      </>
    );
  }

  // Classic Mode (preserves classic visual design while replacing static dummy metrics & wiring search, tabs, modals)
  const classicSearch = searchTerm.trim().toLowerCase();
  const classicRows =
    activeTab === 'batches' || activeTab === 'expiry'
      ? batches.filter((b) => {
          const iName = b.item_name || itemMap[b.item_id]?.name || '';
          const matchQ =
            !classicSearch ||
            (b.batch_no || '').toLowerCase().includes(classicSearch) ||
            iName.toLowerCase().includes(classicSearch);
          if (activeTab === 'expiry') {
            const d = getBatchExpiryDays(b.expiry_date);
            return matchQ && (healthFilter === 'All' || (d !== null && d <= 30));
          }
          return matchQ;
        })
      : activeTab === 'serials'
      ? serials.filter((s) => {
          const iName = s.item_name || itemMap[s.item_id]?.name || '';
          return (
            !classicSearch ||
            (s.serial_no || s.id).toLowerCase().includes(classicSearch) ||
            iName.toLowerCase().includes(classicSearch)
          );
        })
      : activeTab === 'godowns'
      ? godownSummaries.filter(
          (g) =>
            !classicSearch ||
            g.name.toLowerCase().includes(classicSearch) ||
            g.location.toLowerCase().includes(classicSearch)
        )
      : movementRows.filter(
          (m) =>
            !classicSearch ||
            m.itemName.toLowerCase().includes(classicSearch) ||
            m.voucherNo.toLowerCase().includes(classicSearch)
        );

  const menuActions: { label: string; id: InventoryAdvancedTab; icon: any }[] = [
    { label: t('invAdvWb.tab.batches'), id: 'batches', icon: Layers },
    { label: t('invAdvWb.tab.serials'), id: 'serials', icon: Hash },
    { label: t('invAdvWb.tab.godowns'), id: 'godowns', icon: Warehouse },
    { label: t('invAdvWb.tab.history'), id: 'history', icon: History },
  ];

  const availableSerialsCount = serials.filter((s) => s.status === 'Available').length;

  return (
    <div className="flex flex-col min-h-full bg-background font-mono">
      {/* Sticky Header */}
      <div className="sticky top-0 bg-background border-b border-border shadow-sm px-4 lg:px-6 py-4 z-30">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-baseline gap-4">
            <h1 className="text-xl lg:text-2xl font-mono text-foreground uppercase tracking-tighter">
              {t('nav.inventoryAdvanced')}
            </h1>
            <p className="text-[10px] text-gray-500 uppercase tracking-widest hidden lg:block">
              {t('invAdvWb.auditTitle')}
            </p>
          </div>
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t('invAdvWb.searchPlaceholder')}
                className="bg-muted border border-border pl-10 pr-4 py-2 text-xs focus:ring-1 focus:ring-foreground outline-none uppercase placeholder:text-gray-400 w-full"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                openEntityModal({
                  type: activeTab === 'serials' ? 'serial' : activeTab === 'godowns' ? 'godown' : 'batch',
                  editing: null,
                })
              }
              className="flex items-center gap-2 px-4 py-2 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all shadow-sm cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" /> {t('invAdvWb.initializeStock')}
            </button>
          </div>
        </div>
      </div>

      <div className="p-4 lg:p-6 space-y-6">
        {/* Navigation Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-muted border border-border">
          {menuActions.map((action) => (
            <button
              key={action.id}
              type="button"
              onClick={() => setActiveTab(action.id)}
              className={cn(
                'flex items-center justify-center gap-2 py-4 text-[10px] uppercase font-bold tracking-widest transition-all cursor-pointer',
                activeTab === action.id
                  ? 'bg-foreground text-background shadow-md'
                  : 'text-gray-500 hover:bg-foreground/5'
              )}
            >
              <action.icon className="w-4 h-4" />
              {action.label}
            </button>
          ))}
        </div>

        {/* Content Table Area */}
        <div className="bg-card border border-border shadow-sm overflow-hidden flex flex-col uppercase">
          <div className="p-4 border-b border-border bg-muted/50 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-500" />
              <h3 className="text-xs font-bold uppercase tracking-widest">
                {t(`invAdvWb.tab.${activeTab}`)} ({classicRows.length})
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setActiveTab((prev) => (prev === 'expiry' ? 'batches' : 'expiry'))
                }
                title={t('invAdvWb.tab.expiry')}
                className="p-2 border border-border bg-card rounded hover:bg-muted cursor-pointer"
              >
                <Filter className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeTab === 'batches' && batches[0]) {
                    setCodePreview({
                      title: batches[0].item_name || itemMap[batches[0].item_id]?.name || '',
                      code: batches[0].batch_no,
                    });
                  } else if (activeTab === 'serials' && serials[0]) {
                    setCodePreview({
                      title: serials[0].item_name || itemMap[serials[0].item_id]?.name || '',
                      code: serials[0].serial_no || serials[0].id,
                    });
                  }
                }}
                title={t('invAdvWb.codeModalTitle')}
                className="p-2 border border-border bg-card rounded hover:bg-muted cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handlePrint}
                title={t('wb.print')}
                className="p-2 border border-border bg-card rounded hover:bg-muted cursor-pointer"
              >
                <FileBarChart className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-muted text-[10px] text-gray-500 font-bold uppercase tracking-widest border-b border-border">
                <tr>
                  <th className="px-6 py-4 align-middle">{t('invAdvWb.item')}</th>
                  <th className="px-6 py-4 align-middle">
                    {activeTab === 'godowns'
                      ? t('invAdvWb.godownLocation')
                      : activeTab === 'history'
                      ? t('invAdvWb.voucherNo')
                      : t('invAdvWb.batchNo')}
                  </th>
                  <th className="px-6 py-4 align-middle">{t('invAdvWb.status')}</th>
                  <th className="px-6 py-4 align-middle">{t('invAdvWb.date')}</th>
                  <th className="px-6 py-4 text-right align-middle">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center align-middle">
                      <Clock className="w-6 h-6 animate-spin text-gray-400 mx-auto" />
                    </td>
                  </tr>
                ) : classicRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center align-middle">
                      <Package className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                      <p className="text-[10px] text-gray-500 uppercase tracking-widest">
                        {t('invAdvWb.noRecords')}
                      </p>
                    </td>
                  </tr>
                ) : (
                  classicRows.slice(0, 60).map((record: any, idx: number) => (
                    <tr key={record.id || idx} className="hover:bg-foreground/5 group transition-colors">
                      <td className="px-6 py-4 align-middle">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 border border-border bg-muted flex items-center justify-center shrink-0">
                            <Package className="w-5 h-5 text-gray-400" />
                          </div>
                          <div className="flex flex-col">
                            <span className="text-xs font-bold text-foreground mb-0.5 tracking-tight">
                              {activeTab === 'godowns'
                                ? record.name
                                : activeTab === 'history'
                                ? record.itemName
                                : record.item_name || itemMap[record.item_id]?.name || record.item_id}
                            </span>
                            <span className="text-[10px] text-gray-400 font-mono italic">
                              {t(`invAdvWb.tab.${activeTab}`)}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 align-middle">
                        <div className="p-1 px-2 border border-blue-500/20 bg-blue-500/5 text-blue-600 text-[10px] font-mono font-bold rounded w-fit">
                          {activeTab === 'godowns'
                            ? record.location || '—'
                            : activeTab === 'history'
                            ? record.voucherNo
                            : activeTab === 'serials'
                            ? record.serial_no || record.id
                            : record.batch_no}
                        </div>
                      </td>
                      <td className="px-6 py-4 align-middle">
                        <span className="text-[10px] font-bold text-foreground">
                          {activeTab === 'godowns'
                            ? `${formatNumber(record.totalQty)} (${record.itemsCount} items)`
                            : activeTab === 'history'
                            ? `${record.movementType} · ${formatQuantity(record.qty, record.unitName)}`
                            : activeTab === 'serials'
                            ? t(`invAdvWb.serialStatus.${record.status}`)
                            : `${formatQuantity(record.current_qty || 0, itemMap[record.item_id]?.unit_name)} · ${record.godown_name || (record.godown_id ? godownMap[record.godown_id]?.name : '') || t('invAdvWb.mainGodown')}`}
                        </span>
                      </td>
                      <td className="px-6 py-4 align-middle">
                        <div className="flex items-center gap-2 text-[10px] text-gray-500 font-bold">
                          <Calendar className="w-3 h-3" />{' '}
                          {activeTab === 'history'
                            ? record.date
                            : activeTab === 'godowns'
                            ? `৳ ${formatNumber(record.totalValue)}`
                            : record.expiry_date || '—'}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right align-middle">
                        {activeTab !== 'history' && (
                          <button
                            type="button"
                            onClick={() =>
                              activeTab === 'godowns'
                                ? openEntityModal({ type: 'godown', editing: record.raw })
                                : activeTab === 'serials'
                                ? openEntityModal({ type: 'serial', editing: record })
                                : openEntityModal({ type: 'batch', editing: record })
                            }
                            className="px-4 py-1.5 border border-border text-[9px] font-bold uppercase tracking-widest hover:bg-foreground hover:text-background transition-all cursor-pointer"
                          >
                            {t('common.edit')}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Real Inventory Intelligence Cards (Zero Static Dummy Figures) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-foreground text-background p-8 relative overflow-hidden">
            <div className="relative z-10 space-y-4">
              <div className="flex items-center gap-3 mb-2">
                <Zap className="w-5 h-5 text-amber-400" />
                <h3 className="text-xs font-bold uppercase tracking-widest">
                  {t('invAdvWb.totalValuation')}
                </h3>
              </div>
              <p className="text-xl font-bold font-mono tracking-tighter uppercase leading-none">
                ৳ {formatNumber(totalStockValuation)} ({items.length} {t('invAdvWb.trackedItems')})
              </p>
              <div className="pt-4 flex gap-4 flex-wrap">
                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  className="px-6 py-2 bg-emerald-500 text-white text-[10px] font-bold uppercase tracking-widest hover:bg-emerald-600 transition-all cursor-pointer"
                >
                  {t('wb.exportExcel')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('godowns')}
                  className="px-6 py-2 border border-white/20 text-[10px] font-bold uppercase tracking-widest hover:bg-white/10 transition-all cursor-pointer"
                >
                  {t('invAdvWb.tab.godowns')} ({godowns.length})
                </button>
              </div>
            </div>
          </div>

          <div className="bg-card border border-border p-8 py-10 flex flex-col justify-center space-y-6">
            <h3 className="text-sm font-bold uppercase tracking-widest border-l-4 border-emerald-500 pl-4">
              {t('invAdvWb.auditTitle')}
            </h3>
            <div className="space-y-4">
              <div className="flex items-center gap-4 text-[11px] text-gray-500 uppercase tracking-widest">
                <div className="w-2 h-2 rounded-full bg-emerald-500" />
                {t('invAdvWb.verifiedSerials')}: {availableSerialsCount} / {serials.length}
              </div>
              <div className="flex items-center gap-4 text-[11px] text-gray-500 uppercase tracking-widest">
                <div className="w-2 h-2 rounded-full bg-blue-500" />
                {t('invAdvWb.expiryAlerts')}: {expiringBatches.length} / {batches.length}
              </div>
              <div className="flex items-center gap-4 text-[11px] text-gray-500 uppercase tracking-widest">
                <div className="w-2 h-2 rounded-full bg-amber-500" />
                {t('invAdvWb.lowStockList')}: {lowStockItems.length}
              </div>
            </div>
          </div>
        </div>
      </div>

      {entityFormModal}
      {deleteConfirmModal}
      {codePreviewModal}
    </div>
  );
}
