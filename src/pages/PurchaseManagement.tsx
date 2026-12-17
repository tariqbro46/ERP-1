import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  TrendingUp,
  Truck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { format, startOfMonth } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { Item, Ledger, PurchaseOrder } from '../types';
import { cn, formatNumber, formatQuantity } from '../lib/utils';
import { motion } from 'motion/react';
import { EnterpriseModal } from '../components/ui/EnterpriseModal';
import { DateInput } from '../components/DateInput';
import { buildReportPrintHtml, executePrint, type ReportPrintRow } from '../utils/printUtils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import {
  DEFAULT_SUPPLY_CHAIN_CONFIG,
  SupplyChainConfigModal,
  SupplyChainUiConfig,
} from '../components/supply/SupplyChainConfigModal';
import { SupplyChainWorkbench } from '../components/supply/SupplyChainWorkbench';
import { isVisibleFocusableElement } from '../components/voucher/types';

interface POItemRow {
  itemId: string;
  itemName: string;
  qty: number;
  rate: number;
  amount: number;
}

const PO_STATUSES: Array<PurchaseOrder['status']> = [
  'Pending',
  'Ordered',
  'Partial',
  'Received',
  'Cancelled',
];

const generateNextPoNumber = (existing: PurchaseOrder[]): string => {
  const prefix = `PO-${format(new Date(), 'yyyyMM')}-`;
  let maxNum = 0;
  existing.forEach((po) => {
    const match = String(po.poNumber || '').match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
};

export default function PurchaseManagement() {
  const { user, company } = useAuth();
  const { showNotification } = useNotification();
  const { t } = useLanguage();
  const settings = useSettings();
  const navigate = useNavigate();
  const isWorkbenchMode = settings.supplyChainPageUiStyle === 'workbench';

  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'pending' | 'received'>('all');
  const [statusFilter, setStatusFilter] = useState<PurchaseOrder['status'] | 'All'>('All');
  const [supplierFilter, setSupplierFilter] = useState('All');
  const [dateRange, setDateRange] = useState({
    start: format(startOfMonth(new Date()), 'yyyy-MM-dd'),
    end: format(new Date(), 'yyyy-MM-dd'),
  });
  const [showAllDatesClassic, setShowAllDatesClassic] = useState(false);

  // Modals & Workbench Config
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [editingPo, setEditingPo] = useState<PurchaseOrder | null>(null);
  const [suppliersModalOpen, setSuppliersModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PurchaseOrder | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [savingPo, setSavingPo] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  const [poForm, setPoForm] = useState<{
    poNumber: string;
    date: string;
    expectedDeliveryDate: string;
    supplierId: string;
    customSupplierName: string;
    status: PurchaseOrder['status'];
    notes: string;
    items: POItemRow[];
  }>({
    poNumber: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    expectedDeliveryDate: format(new Date(Date.now() + 4 * 86400000), 'yyyy-MM-dd'),
    supplierId: '',
    customSupplierName: '',
    status: 'Pending',
    notes: '',
    items: [{ itemId: '', itemName: '', qty: 1, rate: 0, amount: 0 }],
  });

  const poFormRef = useRef<HTMLFormElement>(null);
  const confirmDeleteBtnRef = useRef<HTMLButtonElement>(null);

  const configStorageKey = `supply_chain_wb_cfg_${user?.companyId || 'default'}`;
  const [uiConfig, setUiConfig] = useState<SupplyChainUiConfig>(() => {
    try {
      const saved = localStorage.getItem(`supply_chain_wb_cfg_${user?.companyId || 'default'}`);
      return saved ? { ...DEFAULT_SUPPLY_CHAIN_CONFIG, ...JSON.parse(saved) } : DEFAULT_SUPPLY_CHAIN_CONFIG;
    } catch {
      return DEFAULT_SUPPLY_CHAIN_CONFIG;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(configStorageKey);
      if (saved) {
        setUiConfig({ ...DEFAULT_SUPPLY_CHAIN_CONFIG, ...JSON.parse(saved) });
      }
    } catch {}
  }, [configStorageKey]);

  const handleSaveConfig = (nextConfig: SupplyChainUiConfig) => {
    setUiConfig(nextConfig);
    try {
      localStorage.setItem(configStorageKey, JSON.stringify(nextConfig));
    } catch {}
  };

  const loadSupplyData = useCallback(
    async (forceRefresh = false) => {
      if (!user?.companyId) return;
      setLoading(true);
      try {
        const [poData, ledgersData, itemsData] = await Promise.all([
          erpService.getPurchaseOrders(user.companyId, forceRefresh),
          erpService.getLedgers(user.companyId, forceRefresh),
          erpService.getItems(user.companyId, forceRefresh),
        ]);
        const sortedPos = [...(poData || [])].sort((a, b) =>
          String(b.date || '').localeCompare(String(a.date || ''))
        );
        setOrders(sortedPos);
        setLedgers(ledgersData || []);
        setItems(itemsData || []);
      } catch (error) {
        console.error('Error loading supply chain data:', error);
        showNotification('Failed to load purchase orders', 'error');
      } finally {
        setLoading(false);
      }
    },
    [showNotification, user?.companyId]
  );

  useEffect(() => {
    loadSupplyData(false);
  }, [loadSupplyData]);

const resolveLowStockThreshold = (val: unknown): number => {
  if (val !== undefined && val !== null && val !== '' && Number.isFinite(Number(val))) {
    return Number(val);
  }
  return 5;
};

  const suppliers = useMemo(() => {
    return ledgers
      .filter((l) => {
        const g = String(l.group_name || (l as any).ledger_groups?.name || '').toLowerCase();
        const nature = String(l.nature || '').toLowerCase();
        if (g.includes('expense') || nature === 'expense') return false;
        return g.includes('creditor') || g.includes('supplier') || g.includes('payable');
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [ledgers]);

  const lowStockItems = useMemo(() => {
    return items
      .filter((item) => {
        const threshold = resolveLowStockThreshold(item.low_stock_threshold);
        return (Number(item.current_stock) || 0) <= threshold;
      })
      .sort((a, b) => (a.current_stock || 0) - (b.current_stock || 0));
  }, [items]);

  const distinctSupplierNames = useMemo(() => {
    const names = new Set<string>();
    suppliers.forEach((s) => s.name && names.add(s.name.trim()));
    orders.forEach((o) => o.supplierName && names.add(o.supplierName.trim()));
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [orders, suppliers]);

  const classicFilteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = orders.filter((po) => {
      const matchesTab =
        activeTab === 'all' ||
        (activeTab === 'pending' && ['Pending', 'Ordered', 'Partial'].includes(po.status)) ||
        (activeTab === 'received' && po.status === 'Received');
      const matchesSearch =
        !q ||
        (po.poNumber || '').toLowerCase().includes(q) ||
        (po.supplierName || '').toLowerCase().includes(q) ||
        (po.notes || '').toLowerCase().includes(q) ||
        (po.items || []).some((it) => (it.itemName || '').toLowerCase().includes(q));
      return matchesTab && matchesSearch;
    });
    return showAllDatesClassic ? list : list.slice(0, 25);
  }, [activeTab, orders, searchTerm, showAllDatesClassic]);

  const workbenchFilteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((po) => {
      const matchesStatus = statusFilter === 'All' || po.status === statusFilter;
      const matchesSupplier =
        supplierFilter === 'All' || (po.supplierName || '').trim() === supplierFilter;
      const d = po.date || '';
      const matchesDate = (!dateRange.start || !d || d >= dateRange.start) &&
        (!dateRange.end || !d || d <= dateRange.end);
      const matchesSearch =
        !q ||
        (po.poNumber || '').toLowerCase().includes(q) ||
        (po.supplierName || '').toLowerCase().includes(q) ||
        (po.notes || '').toLowerCase().includes(q) ||
        (po.status || '').toLowerCase().includes(q) ||
        (po.items || []).some((it) => (it.itemName || '').toLowerCase().includes(q));
      return matchesStatus && matchesSupplier && matchesDate && matchesSearch;
    });
  }, [dateRange.end, dateRange.start, orders, searchTerm, statusFilter, supplierFilter]);

  const openRaisePoModal = (prefillItem?: Item, prefillSupplier?: Ledger) => {
    setEditingPo(null);
    const threshold = prefillItem ? resolveLowStockThreshold(prefillItem.low_stock_threshold) : 5;
    const reorderQty = prefillItem
      ? Math.max(1, threshold - Number(prefillItem.current_stock || 0))
      : 1;
    const unitRate = prefillItem ? Number(prefillItem.avg_cost || prefillItem.opening_rate || 0) : 0;
    const defaultItemRow: POItemRow = prefillItem
      ? {
          itemId: prefillItem.id,
          itemName: prefillItem.name,
          qty: reorderQty,
          rate: unitRate,
          amount: reorderQty * unitRate,
        }
      : { itemId: '', itemName: '', qty: 1, rate: 0, amount: 0 };

    setPoForm({
      poNumber: generateNextPoNumber(orders),
      date: format(new Date(), 'yyyy-MM-dd'),
      expectedDeliveryDate: format(new Date(Date.now() + 4 * 86400000), 'yyyy-MM-dd'),
      supplierId: prefillSupplier?.id || suppliers[0]?.id || '',
      customSupplierName: prefillSupplier ? '' : '',
      status: 'Pending',
      notes: '',
      items: [defaultItemRow],
    });
    setPoModalOpen(true);
  };

  const openEditPoModal = (po: PurchaseOrder) => {
    setEditingPo(po);
    const hasMatchingLedger = suppliers.some((s) => s.id === po.supplierId);
    setPoForm({
      poNumber: po.poNumber || '',
      date: po.date || format(new Date(), 'yyyy-MM-dd'),
      expectedDeliveryDate: po.expectedDeliveryDate || '',
      supplierId: hasMatchingLedger ? po.supplierId : '',
      customSupplierName: hasMatchingLedger ? '' : po.supplierName || '',
      status: po.status || 'Pending',
      notes: po.notes || '',
      items:
        Array.isArray(po.items) && po.items.length > 0
          ? po.items.map((it) => ({
              itemId: it.itemId || '',
              itemName: it.itemName || '',
              qty: Number(it.qty) || 0,
              rate: Number(it.rate) || 0,
              amount: Number(it.amount) || (Number(it.qty) || 0) * (Number(it.rate) || 0),
            }))
          : [{ itemId: '', itemName: '', qty: 1, rate: 0, amount: 0 }],
    });
    setPoModalOpen(true);
  };

  const poFormTotal = useMemo(
    () => poForm.items.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
    [poForm.items]
  );

  const updatePoItemRow = (index: number, patch: Partial<POItemRow>) => {
    setPoForm((prev) => {
      const nextRows = prev.items.map((row, idx) => {
        if (idx !== index) return row;
        const merged = { ...row, ...patch };
        merged.amount = (Number(merged.qty) || 0) * (Number(merged.rate) || 0);
        return merged;
      });
      return { ...prev, items: nextRows };
    });
  };

  const handleSavePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || savingPo) return;
    const selectedLedger = suppliers.find((s) => s.id === poForm.supplierId);
    const supplierName = (selectedLedger?.name || poForm.customSupplierName || '').trim();
    const validItems = poForm.items.filter((it) => it.itemName.trim() && Number(it.qty) > 0);
    if (!supplierName || validItems.length === 0) {
      showNotification(t('scWb.validationRequired'), 'error');
      return;
    }

    setSavingPo(true);
    try {
      const payload: Partial<PurchaseOrder> = {
        companyId: user.companyId,
        poNumber: poForm.poNumber.trim() || generateNextPoNumber(orders),
        date: poForm.date,
        expectedDeliveryDate: poForm.expectedDeliveryDate || '',
        supplierId: selectedLedger?.id || '',
        supplierName,
        status: poForm.status,
        notes: poForm.notes.trim(),
        items: validItems.map((it) => ({
          itemId: it.itemId || '',
          itemName: it.itemName.trim(),
          qty: Number(it.qty) || 0,
          rate: Number(it.rate) || 0,
          amount: Number(it.amount) || 0,
        })),
        totalAmount: validItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0),
      };

      if (editingPo) {
        await erpService.updatePurchaseOrder(editingPo.id, payload, user.companyId);
        showNotification(t('scWb.poUpdated'));
      } else {
        await erpService.createPurchaseOrder(payload);
        showNotification(t('scWb.poCreated'));
      }
      setPoModalOpen(false);
      setEditingPo(null);
      await loadSupplyData(false);
    } catch (err) {
      showNotification(t('scWb.saveFailed'), 'error');
    } finally {
      setSavingPo(false);
    }
  };

  const handleStatusChange = async (po: PurchaseOrder, nextStatus: PurchaseOrder['status']) => {
    if (!user?.companyId || updatingStatusId === po.id) return;
    setUpdatingStatusId(po.id);
    try {
      await erpService.updatePurchaseOrder(po.id, { status: nextStatus }, user.companyId);
      setOrders((prev) =>
        prev.map((item) => (item.id === po.id ? { ...item, status: nextStatus } : item))
      );
      showNotification(t('scWb.poUpdated'));
    } catch (err) {
      showNotification(t('scWb.saveFailed'), 'error');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const executeDeletePo = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await erpService.deletePurchaseOrder(deleteTarget.id, user?.companyId);
      setOrders((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      showNotification(t('scWb.poDeleted'));
      setDeleteTarget(null);
    } catch (err) {
      showNotification(t('scWb.deleteFailed'), 'error');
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

  const handleConvertToVoucher = (po: PurchaseOrder) => {
    const matchedSupplier = suppliers.find(
      (s) =>
        (po.supplierId && po.supplierId !== 'custom' && s.id === po.supplierId) ||
        (po.supplierName &&
          (s.name || '').trim().toLowerCase() === po.supplierName.trim().toLowerCase())
    );
    const enrichedItems = (Array.isArray(po.items) ? po.items : []).map((it) => {
      const matchedItem = items.find(
        (m) =>
          (it.itemId && m.id === it.itemId) ||
          (it.itemName && (m.name || '').trim().toLowerCase() === it.itemName.trim().toLowerCase())
      );
      return {
        ...it,
        itemId: matchedItem?.id || it.itemId || '',
        unit: matchedItem?.unit_name || '',
      };
    });

    navigate('/vouchers/new', {
      state: {
        purchaseOrderData: {
          ...po,
          supplierId: matchedSupplier?.id || '',
          supplierName: matchedSupplier?.name || po.supplierName || '',
          items: enrichedItems,
        },
      },
    });
  };

  const handleModalFormEnter = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.tagName === 'TEXTAREA' || target?.tagName === 'BUTTON') return;
    const formEl = poFormRef.current;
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
      if (nextEl instanceof HTMLInputElement) nextEl.select();
    } else if (nextEl && nextEl.getAttribute('type') === 'submit') {
      e.preventDefault();
      nextEl.click();
    }
  };

  // Exports
  const curr = settings.baseCurrencySymbol || '৳';
  const activeExportOrders = isWorkbenchMode ? workbenchFilteredOrders : classicFilteredOrders;
  const totalExportSpend = activeExportOrders.reduce(
    (sum, po) => sum + (po.status === 'Cancelled' ? 0 : Number(po.totalAmount) || 0),
    0
  );
  const reportSubtitle = [
    `Period: ${formatReportDate(dateRange.start, settings.dateFormat)} to ${formatReportDate(dateRange.end, settings.dateFormat)}`,
    statusFilter !== 'All' ? `Status: ${statusFilter}` : 'All Statuses',
    supplierFilter !== 'All' ? `Supplier: ${supplierFilter}` : 'All Suppliers',
  ].join(' | ');

  const buildPoPrintHtml = () => {
    const totalItemsCount = activeExportOrders.reduce(
      (sum, po) => sum + (Array.isArray(po.items) ? po.items.length : 0),
      0
    );
    const rows: ReportPrintRow[] = activeExportOrders.map((po, idx) => ({
      cells: [
        String(idx + 1),
        po.poNumber || '—',
        po.date ? formatReportDate(po.date, settings.dateFormat) : '—',
        po.supplierName || '—',
        String(Array.isArray(po.items) ? po.items.length : 0),
        t(`scWb.status.${po.status}`),
        `${curr} ${formatNumber(po.totalAmount || 0)}`,
      ],
    }));
    if (rows.length > 0) {
      rows.push({
        isTotal: true,
        cells: [
          '',
          t('common.total'),
          '',
          '',
          String(totalItemsCount),
          '',
          `${curr} ${formatNumber(totalExportSpend)}`,
        ],
      });
    }
    return buildReportPrintHtml({
      title: t('scWb.reportTitle'),
      subtitle: reportSubtitle,
      settings,
      company,
      orientation: 'landscape',
      summaryCards: [
        { label: t('scWb.totalOrders'), value: String(activeExportOrders.length) },
        {
          label: t('scWb.openPos'),
          value: String(
            activeExportOrders.filter((o) =>
              ['Pending', 'Ordered', 'Partial'].includes(o.status)
            ).length
          ),
        },
        { label: t('scWb.periodSpend'), value: `${curr} ${formatNumber(totalExportSpend)}` },
        { label: t('scWb.lowStockAlerts'), value: String(lowStockItems.length) },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '6%' },
            { label: t('scWb.poNumber'), align: 'left', width: '16%' },
            { label: t('scWb.poDate'), align: 'center', width: '12%' },
            { label: t('scWb.supplier'), align: 'left', width: '26%' },
            { label: t('scWb.itemsCount'), align: 'center', width: '10%' },
            { label: t('scWb.status'), align: 'center', width: '14%' },
            { label: t('scWb.amount'), align: 'right', width: '16%' },
          ],
          rows,
        },
      ],
    });
  };

  const handlePrint = () => executePrint(buildPoPrintHtml());

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('scWb.reportTitle'),
      subtitle: reportSubtitle,
      fileName: 'Supply_Chain_Purchase_Orders',
      htmlContent: buildPoPrintHtml(),
      settings,
      company,
      orientation: 'landscape',
    });
  };

  const handleDownloadExcel = () => {
    const headers = ['#', 'PO Number', 'Order Date', 'Expected Delivery', 'Supplier', 'Items', 'Status', 'Total Amount', 'Notes'];
    const rows = activeExportOrders.map((po, idx) => ({
      '#': idx + 1,
      'PO Number': po.poNumber || '',
      'Order Date': po.date ? formatReportDate(po.date, settings.dateFormat) : '',
      'Expected Delivery': po.expectedDeliveryDate ? formatReportDate(po.expectedDeliveryDate, settings.dateFormat) : '—',
      'Supplier': po.supplierName || '',
      'Items': Array.isArray(po.items) ? po.items.length : 0,
      'Status': po.status,
      'Total Amount': Number(po.totalAmount || 0),
      'Notes': po.notes || '',
    }));

    exportStructuredExcel({
      fileName: 'Supply_Chain_Purchase_Orders',
      sheetName: 'Purchase Orders',
      title: t('scWb.reportTitle'),
      subtitle: reportSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: t('scWb.reportTitle'),
      subtitle: reportSubtitle,
      settings,
      company,
      summaryLines: [
        `Total POs: ${activeExportOrders.length}`,
        `Total PO Spend: ${curr} ${formatNumber(totalExportSpend)}`,
        `Open POs: ${orders.filter((o) => ['Pending', 'Ordered', 'Partial'].includes(o.status)).length}`,
        `Low Stock Reorder Alerts: ${lowStockItems.length}`,
      ],
    });
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('All');
    setSupplierFilter('All');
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
      title={t('scWb.deleteTitle')}
      subtitle={deleteTarget?.poNumber}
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
              onClick={executeDeletePo}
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
      <div className="space-y-3 text-sm text-foreground">
        <p className="text-muted-foreground leading-relaxed">{t('scWb.deleteConfirm')}</p>
        {deleteTarget && (
          <div className="px-3 py-2 rounded-lg bg-muted/60 border border-border text-xs font-mono flex items-center justify-between gap-2">
            <span className="font-bold text-foreground uppercase truncate">
              {deleteTarget.poNumber} · {deleteTarget.supplierName}
            </span>
            <span className="shrink-0">৳ {formatNumber(deleteTarget.totalAmount || 0)}</span>
          </div>
        )}
      </div>
    </EnterpriseModal>
  );

  const poFormModal = (
    <EnterpriseModal
      isOpen={poModalOpen}
      onClose={() => {
        if (!savingPo) setPoModalOpen(false);
      }}
      size="lg"
      title={editingPo ? t('scWb.editPo') : t('scWb.raisePo')}
      subtitle={t('scWb.poModalSubtitle')}
      icon={<Truck className="w-4 h-4 text-primary" />}
      footer={
        <div className="flex items-center justify-between gap-2 w-full">
          <div className="text-xs font-bold text-foreground tabular-nums">
            {t('scWb.totalAmount')}:{' '}
            <span className="text-primary font-mono">৳ {formatNumber(poFormTotal)}</span>
          </div>
          <div className="flex items-center gap-2">
            {editingPo && (
              <button
                type="button"
                onClick={() => {
                  setPoModalOpen(false);
                  handleConvertToVoucher(editingPo);
                }}
                className="h-9 px-3 rounded-lg border border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>{t('scWb.convertVoucher')}</span>
              </button>
            )}
            <button
              type="button"
              disabled={savingPo}
              onClick={() => setPoModalOpen(false)}
              className="h-9 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold transition-colors cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={savingPo}
              onClick={() => poFormRef.current?.requestSubmit()}
              className="h-9 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              {savingPo ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>{t('common.save')}</span>
            </button>
          </div>
        </div>
      }
    >
      <form ref={poFormRef} onSubmit={handleSavePo} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('scWb.poNumber')}
            </label>
            <input
              type="text"
              required
              value={poForm.poNumber}
              onChange={(e) => setPoForm((p) => ({ ...p, poNumber: e.target.value }))}
              onKeyDown={handleModalFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-mono text-foreground outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('scWb.poDate')}
            </label>
            <DateInput
              value={poForm.date}
              onChange={(val) => setPoForm((p) => ({ ...p, date: val }))}
              fieldSize="semi-compact"
              onKeyDown={handleModalFormEnter}
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('scWb.expectedDelivery')}
            </label>
            <DateInput
              value={poForm.expectedDeliveryDate}
              onChange={(val) => setPoForm((p) => ({ ...p, expectedDeliveryDate: val }))}
              fieldSize="semi-compact"
              onKeyDown={handleModalFormEnter}
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('scWb.status')}
            </label>
            <select
              value={poForm.status}
              onChange={(e) =>
                setPoForm((p) => ({ ...p, status: e.target.value as PurchaseOrder['status'] }))
              }
              onKeyDown={handleModalFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
            >
              {PO_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {t(`scWb.status.${st}`)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('scWb.supplier')} *
            </label>
            <select
              value={poForm.supplierId}
              onChange={(e) =>
                setPoForm((p) => ({
                  ...p,
                  supplierId: e.target.value,
                  customSupplierName: e.target.value ? '' : p.customSupplierName,
                }))
              }
              onKeyDown={handleModalFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
            >
              <option value="">{t('scWb.selectSupplier')}</option>
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('scWb.customSupplierPlaceholder')}
            </label>
            <input
              type="text"
              disabled={Boolean(poForm.supplierId)}
              value={poForm.customSupplierName}
              onChange={(e) => setPoForm((p) => ({ ...p, customSupplierName: e.target.value }))}
              onKeyDown={handleModalFormEnter}
              placeholder={t('scWb.customSupplierPlaceholder')}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary disabled:opacity-50"
            />
          </div>
        </div>

        {/* Order Line Items */}
        <div className="space-y-2 border border-border rounded-xl p-3 bg-muted/20">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-foreground">
              {t('scWb.orderItems')}
            </span>
            <button
              type="button"
              onClick={() =>
                setPoForm((p) => ({
                  ...p,
                  items: [...p.items, { itemId: '', itemName: '', qty: 1, rate: 0, amount: 0 }],
                }))
              }
              className="h-7 px-2.5 rounded-md border border-primary/30 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>{t('scWb.addLine')}</span>
            </button>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {poForm.items.map((row, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-background p-2 rounded-lg border border-border/70"
              >
                <div className="sm:col-span-5">
                  <select
                    value={row.itemId}
                    onChange={(e) => {
                      const picked = items.find((it) => it.id === e.target.value);
                      updatePoItemRow(idx, {
                        itemId: e.target.value,
                        itemName: picked?.name || '',
                        rate: picked ? Number(picked.avg_cost || picked.opening_rate || 0) : row.rate,
                      });
                    }}
                    className="w-full h-8 bg-card border border-border rounded px-2 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
                  >
                    <option value="">{t('scWb.selectItem')}</option>
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({formatQuantity(it.current_stock || 0, it.unit_name)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={row.qty}
                    onChange={(e) => updatePoItemRow(idx, { qty: parseFloat(e.target.value) || 0 })}
                    onKeyDown={handleModalFormEnter}
                    placeholder={t('scWb.qty')}
                    className="w-full h-8 bg-card border border-border rounded px-2 text-xs font-mono text-right outline-none focus:border-primary"
                  />
                </div>

                <div className="sm:col-span-2">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={row.rate}
                    onChange={(e) => updatePoItemRow(idx, { rate: parseFloat(e.target.value) || 0 })}
                    onKeyDown={handleModalFormEnter}
                    placeholder={t('scWb.rate')}
                    className="w-full h-8 bg-card border border-border rounded px-2 text-xs font-mono text-right outline-none focus:border-primary"
                  />
                </div>

                <div className="sm:col-span-2 text-right font-mono text-xs font-bold text-foreground tabular-nums px-1">
                  ৳ {formatNumber(row.amount || 0)}
                </div>

                <div className="sm:col-span-1 text-right">
                  <button
                    type="button"
                    disabled={poForm.items.length <= 1}
                    onClick={() =>
                      setPoForm((p) => ({
                        ...p,
                        items: p.items.filter((_, rIdx) => rIdx !== idx),
                      }))
                    }
                    className="p-1.5 rounded text-rose-500 hover:bg-rose-500/10 disabled:opacity-30 cursor-pointer"
                    title={t('common.delete')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {t('scWb.notes')}
          </label>
          <textarea
            rows={2}
            value={poForm.notes}
            onChange={(e) => setPoForm((p) => ({ ...p, notes: e.target.value }))}
            placeholder={t('scWb.notesPlaceholder')}
            className="w-full bg-background border border-border rounded-lg p-2.5 text-xs text-foreground outline-none focus:border-primary resize-none"
          />
        </div>
      </form>
    </EnterpriseModal>
  );

  const suppliersModal = (
    <EnterpriseModal
      isOpen={suppliersModalOpen}
      onClose={() => setSuppliersModalOpen(false)}
      size="lg"
      title={t('scWb.manageSuppliers')}
      subtitle={t('scWb.suppliersSubtitle')}
      icon={<Users className="w-4 h-4 text-blue-500" />}
      footer={
        <div className="flex items-center justify-between gap-2 w-full">
          <button
            type="button"
            onClick={() => {
              setSuppliersModalOpen(false);
              navigate('/ledgers/new');
            }}
            className="h-9 px-3.5 rounded-lg border border-primary/30 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('scWb.addSupplierLedger')}</span>
          </button>
          <button
            type="button"
            onClick={() => setSuppliersModalOpen(false)}
            className="h-9 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold cursor-pointer"
          >
            {t('common.close')}
          </button>
        </div>
      }
    >
      {suppliers.length === 0 ? (
        <div className="py-10 text-center text-xs text-muted-foreground">
          {t('scWb.noSuppliersFound')}
        </div>
      ) : (
        <div className="border border-border rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-muted text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border">
              <tr>
                <th className="px-3 py-2.5 align-middle">{t('scWb.supplier')}</th>
                <th className="px-3 py-2.5 text-center align-middle">{t('scWb.poCount')}</th>
                <th className="px-3 py-2.5 text-right align-middle">{t('common.balance')}</th>
                <th className="px-3 py-2.5 text-right align-middle">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {suppliers.map((sup) => {
                const bal = Number(sup.current_balance ?? sup.opening_balance ?? 0);
                const poCount = orders.filter(
                  (o) =>
                    o.supplierId === sup.id ||
                    (o.supplierName || '').toLowerCase() === (sup.name || '').toLowerCase()
                ).length;
                return (
                  <tr key={sup.id} className="hover:bg-muted/30">
                    <td className="px-3 py-2 align-middle">
                      <p className="font-semibold text-foreground">{sup.name}</p>
                      {(sup.primary_mobile || sup.contact_phone || (sup as any).phone || sup.address) && (
                        <p className="text-[10px] text-muted-foreground truncate">
                          {[sup.primary_mobile || sup.contact_phone || (sup as any).phone, sup.address]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-center align-middle tabular-nums">{poCount}</td>
                    <td
                      className={cn(
                        'px-3 py-2 text-right font-mono font-bold tabular-nums align-middle',
                        bal > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : bal < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-muted-foreground'
                      )}
                    >
                      ৳ {formatNumber(Math.abs(bal))}
                      {bal > 0 ? ' Dr' : bal < 0 ? ' Cr' : ''}
                    </td>
                    <td className="px-3 py-2 text-right align-middle">
                      <button
                        type="button"
                        onClick={() => {
                          setSuppliersModalOpen(false);
                          openRaisePoModal(undefined, sup);
                        }}
                        className="h-7 px-2.5 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                      >
                        {t('scWb.raisePo')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </EnterpriseModal>
  );

  // Workbench Mode
  if (isWorkbenchMode) {
    return (
      <>
        <SupplyChainWorkbench
          orders={orders}
          filteredOrders={workbenchFilteredOrders}
          lowStockItems={lowStockItems}
          suppliers={suppliers}
          distinctSupplierNames={distinctSupplierNames}
          loading={loading}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          supplierFilter={supplierFilter}
          onSupplierFilterChange={setSupplierFilter}
          startDate={dateRange.start}
          endDate={dateRange.end}
          onStartDateChange={(val) => setDateRange((p) => ({ ...p, start: val }))}
          onEndDateChange={(val) => setDateRange((p) => ({ ...p, end: val }))}
          uiConfig={uiConfig}
          isModalOpen={isConfigOpen || poModalOpen || suppliersModalOpen || Boolean(deleteTarget)}
          updatingStatusId={updatingStatusId}
          onOpenConfig={() => setIsConfigOpen(true)}
          onToggleIntelligencePanel={() =>
            handleSaveConfig({
              ...uiConfig,
              showIntelligencePanel: !uiConfig.showIntelligencePanel,
            })
          }
          onOpenSuppliersModal={() => setSuppliersModalOpen(true)}
          onRaisePo={(prefill) => openRaisePoModal(prefill)}
          onEditPo={openEditPoModal}
          onDeletePo={(po) => setDeleteTarget(po)}
          onStatusChange={handleStatusChange}
          onConvertToVoucher={handleConvertToVoucher}
          onRefresh={() => loadSupplyData(true)}
          onResetFilters={handleResetFilters}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleDownloadExcel}
          onEmailReport={handleEmailReport}
        />

        <SupplyChainConfigModal
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
          config={uiConfig}
          onSave={handleSaveConfig}
        />

        {poFormModal}
        {suppliersModal}
        {deleteConfirmModal}
      </>
    );
  }

  // Classic Mode (preserving classic aesthetic while fixing filters, modals & real live data)
  const openPosClassic = orders.filter((o) =>
    ['Pending', 'Ordered', 'Partial'].includes(o.status)
  );
  const stats = [
    {
      label: t('scWb.openPos'),
      value: openPosClassic.length.toString(),
      icon: Clock,
      color: 'text-amber-500',
      bg: 'bg-amber-500/10',
    },
    {
      label: t('scWb.periodSpend'),
      value: `৳ ${formatNumber(
        orders.reduce((acc, curr) => acc + (curr.status === 'Cancelled' ? 0 : curr.totalAmount || 0), 0)
      )}`,
      icon: TrendingUp,
      color: 'text-emerald-500',
      bg: 'bg-emerald-500/10',
    },
    {
      label: t('scWb.activeSuppliers'),
      value: Math.max(
        new Set(orders.map((o) => o.supplierName).filter(Boolean)).size,
        suppliers.length
      ).toString(),
      icon: Truck,
      color: 'text-blue-500',
      bg: 'bg-blue-500/10',
    },
  ];

  return (
    <div className="flex flex-col min-h-full bg-background font-mono">
      {/* Sticky Header */}
      <div className="sticky top-0 bg-background border-b border-border shadow-sm px-4 lg:px-6 py-4 z-30">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-baseline gap-4">
            <h1 className="text-xl lg:text-2xl font-mono text-foreground uppercase tracking-tighter">
              {t('nav.supplyChain')}
            </h1>
            <p className="text-[10px] text-gray-500 uppercase tracking-widest hidden lg:block">
              {t('scWb.suppliersSubtitle')}
            </p>
          </div>
          <div className="flex items-center gap-3 w-full sm:w-auto flex-wrap">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t('scWb.searchPlaceholder')}
                className="w-full bg-muted border border-border pl-8 pr-3 py-2 text-[10px] uppercase outline-none focus:border-foreground"
              />
            </div>
            <button
              type="button"
              onClick={() => setSuppliersModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 border border-border text-[10px] font-bold uppercase tracking-widest hover:bg-muted transition-all cursor-pointer"
            >
              <Truck className="w-4 h-4 text-blue-500" /> {t('scWb.manageSuppliers')}
            </button>
            <button
              type="button"
              onClick={() => openRaisePoModal()}
              className="flex items-center gap-2 px-4 py-2 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {t('scWb.raisePo')}
            </button>
          </div>
        </div>
      </div>

      <div className="p-4 lg:p-6 space-y-6">
        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {stats.map((stat, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.1 }}
              className="bg-card border border-border p-6 flex items-center justify-between shadow-sm group hover:border-foreground/20 transition-all"
            >
              <div className="space-y-1">
                <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">
                  {stat.label}
                </p>
                <p className="text-xl font-bold font-mono tracking-tight text-foreground">
                  {stat.value}
                </p>
              </div>
              <div className={cn('p-3 rounded-lg transition-transform group-hover:scale-110', stat.bg)}>
                <stat.icon className={cn('w-5 h-5', stat.color)} />
              </div>
            </motion.div>
          ))}
        </div>

        {/* Content Area */}
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Main PO Table */}
          <div className="flex-1 bg-card border border-border shadow-sm flex flex-col overflow-hidden uppercase">
            <div className="flex items-center gap-1 border-b border-border p-2 bg-muted/30">
              {(['all', 'pending', 'received'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={cn(
                    'px-4 py-1.5 text-[9px] font-bold uppercase tracking-widest transition-all cursor-pointer',
                    activeTab === tab
                      ? 'bg-foreground text-background'
                      : 'text-gray-500 hover:text-foreground'
                  )}
                >
                  {tab === 'all'
                    ? t('scWb.allStatuses')
                    : tab === 'pending'
                    ? t('scWb.status.Pending')
                    : t('scWb.status.Received')}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse border-b border-border">
                <thead className="bg-muted text-[10px] text-gray-500 font-bold uppercase tracking-widest border-b border-border">
                  <tr>
                    <th className="px-6 py-4 align-middle">{t('scWb.poNumber')}</th>
                    <th className="px-6 py-4 align-middle">{t('scWb.supplier')}</th>
                    <th className="px-6 py-4 align-middle">{t('scWb.amount')}</th>
                    <th className="px-6 py-4 align-middle">{t('scWb.status')}</th>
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
                  ) : classicFilteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center align-middle">
                        <Package className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                        <p className="text-[10px] text-gray-500 uppercase tracking-widest">
                          {t('scWb.noOrdersFound')}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    classicFilteredOrders.map((order) => (
                      <tr
                        key={order.id}
                        onClick={() => openEditPoModal(order)}
                        className="hover:bg-foreground/5 cursor-pointer group transition-colors"
                      >
                        <td className="px-6 py-4 align-middle">
                          <div className="flex flex-col">
                            <span className="text-xs font-bold text-foreground mb-0.5">
                              {order.poNumber}
                            </span>
                            <span className="text-[9px] text-gray-400">{order.date}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 align-middle">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded bg-muted flex items-center justify-center text-[10px] font-bold">
                              {order.supplierName?.[0] || 'S'}
                            </div>
                            <span className="text-[10px] font-bold text-foreground">
                              {order.supplierName}
                            </span>
                          </div>
                        </td>
                        <td className="px-6 py-4 font-mono text-xs font-bold align-middle">
                          ৳ {formatNumber(order.totalAmount || 0)}
                        </td>
                        <td className="px-6 py-4 align-middle">
                          <span
                            className={cn(
                              'text-[9px] font-bold px-2 py-0.5 rounded-sm flex items-center gap-1 w-fit',
                              order.status === 'Received'
                                ? 'bg-emerald-500/10 text-emerald-500'
                                : order.status === 'Cancelled'
                                ? 'bg-rose-500/10 text-rose-500'
                                : 'bg-amber-500/10 text-amber-500'
                            )}
                          >
                            {order.status === 'Received' ? (
                              <CheckCircle2 className="w-2.5 h-2.5" />
                            ) : (
                              <Clock className="w-2.5 h-2.5" />
                            )}
                            {t(`scWb.status.${order.status}`)}
                          </span>
                        </td>
                        <td
                          className="px-6 py-4 text-right align-middle"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleConvertToVoucher(order)}
                              className="p-2 hover:bg-blue-500/10 text-blue-500 rounded transition-colors cursor-pointer"
                              title={t('scWb.convertVoucher')}
                            >
                              <ShoppingCart className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(order)}
                              className="p-2 hover:bg-rose-500/10 text-rose-500 rounded transition-colors cursor-pointer"
                              title={t('common.delete')}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-4 bg-muted/20 border-t border-border flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest italic">
                  {t('scWb.totalOrders')}: {classicFilteredOrders.length} / {orders.length}
                </span>
              </div>
              {orders.length > 25 && (
                <button
                  type="button"
                  onClick={() => setShowAllDatesClassic((p) => !p)}
                  className="text-[10px] text-foreground font-bold uppercase tracking-widest hover:underline flex items-center gap-1 cursor-pointer"
                >
                  {t('common.viewAll')} <BarChart3 className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Live Supply Intelligence & Pending Deliveries */}
          <div className="w-full lg:w-[350px] space-y-6">
            <div className="bg-foreground text-background p-6 space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <Zap className="w-5 h-5 text-amber-400 fill-amber-400" />
                <h3 className="text-xs font-bold uppercase tracking-widest">
                  {t('scWb.intelligenceTitle')}
                </h3>
              </div>
              <div className="space-y-3">
                <p className="text-[10px] font-bold uppercase tracking-widest opacity-80">
                  {t('scWb.reorderSuggestions')} ({lowStockItems.length})
                </p>
                {lowStockItems.length === 0 ? (
                  <p className="text-[11px] leading-relaxed uppercase opacity-80">
                    {t('scWb.noLowStock')}
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {lowStockItems.slice(0, 4).map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate">
                          {item.name} ({formatQuantity(item.current_stock || 0, item.unit_name)})
                        </span>
                        <button
                          type="button"
                          onClick={() => openRaisePoModal(item)}
                          className="px-2 py-0.5 bg-background text-foreground text-[9px] font-bold uppercase cursor-pointer shrink-0"
                        >
                          {t('scWb.quickPo')}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="bg-card border border-border p-6 shadow-sm space-y-4">
              <h3 className="text-[10px] font-bold uppercase tracking-widest border-b border-border pb-2">
                {t('scWb.upcomingDeliveries')}
              </h3>
              <div className="space-y-4">
                {openPosClassic.length === 0 ? (
                  <p className="text-[10px] text-gray-500 uppercase">
                    {t('scWb.noPendingDeliveries')}
                  </p>
                ) : (
                  openPosClassic.slice(0, 4).map((po) => (
                    <div
                      key={po.id}
                      onClick={() => openEditPoModal(po)}
                      className="flex gap-3 cursor-pointer hover:opacity-80"
                    >
                      <div className="mt-1 w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-widest truncate">
                          {po.poNumber} · {po.supplierName}
                        </p>
                        <p className="text-[9px] text-gray-500 uppercase">
                          {t('scWb.expectedDelivery')}: {po.expectedDeliveryDate || po.date}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {poFormModal}
      {suppliersModal}
      {deleteConfirmModal}
    </div>
  );
}
