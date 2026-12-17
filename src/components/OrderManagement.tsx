import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { 
  Plus, 
  Search, 
  Clock, 
  Truck, 
  Printer, 
  Edit2,
  Trash2,
  Cpu,
  LayoutGrid,
  List,
  AlertTriangle,
  Loader2
} from 'lucide-react';
import { PrintingOrder, PrintingMachine, OrderStatus } from '../types';
import { format } from 'date-fns';
import { cn, formatNumber } from '../lib/utils';
import { SkeletonLoader } from './SkeletonLoader';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { buildReportPrintHtml, executePrint, type ReportPrintRow } from '../utils/printUtils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { ProductionOrdersWorkbench } from './production/ProductionOrdersWorkbench';
import {
  DEFAULT_PRODUCTION_ORDERS_CONFIG,
  ProductionOrdersConfigModal,
  ProductionOrdersUiConfig,
} from './production/ProductionOrdersConfigModal';

export function OrderManagement() {
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const navigate = useNavigate();
  const { showNotification } = useNotification();
  const isWorkbenchMode = settings.productionOrdersPageUiStyle === 'workbench';

  const [orders, setOrders] = useState<PrintingOrder[]>([]);
  const [machines, setMachines] = useState<PrintingMachine[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Production' | 'Sales'>('All');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'All'>('All');
  const [machineFilter, setMachineFilter] = useState<string>('All');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [converting, setConverting] = useState<string | null>(null);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PrintingOrder | null>(null);
  const [deleting, setDeleting] = useState(false);
  const confirmDeleteBtnRef = useRef<HTMLButtonElement>(null);

  const configStorageKey = `prod_orders_wb_cfg_${user?.companyId || 'default'}`;
  const [uiConfig, setUiConfig] = useState<ProductionOrdersUiConfig>(() => {
    try {
      const saved = localStorage.getItem(`prod_orders_wb_cfg_${user?.companyId || 'default'}`);
      return saved ? { ...DEFAULT_PRODUCTION_ORDERS_CONFIG, ...JSON.parse(saved) } : DEFAULT_PRODUCTION_ORDERS_CONFIG;
    } catch {
      return DEFAULT_PRODUCTION_ORDERS_CONFIG;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(configStorageKey);
      if (saved) {
        setUiConfig({ ...DEFAULT_PRODUCTION_ORDERS_CONFIG, ...JSON.parse(saved) });
      }
    } catch {}
  }, [configStorageKey]);

  const handleSaveConfig = (nextConfig: ProductionOrdersUiConfig) => {
    setUiConfig(nextConfig);
    try {
      localStorage.setItem(configStorageKey, JSON.stringify(nextConfig));
    } catch {}
  };
  
  useEffect(() => {
    if (user?.companyId) {
      fetchData(false);
    }
  }, [user?.companyId]);

  async function fetchData(forceRefresh = false) {
    setLoading(true);
    try {
      const [ordersData, machinesData] = await Promise.all([
        erpService.getOrders(user!.companyId, forceRefresh),
        erpService.getMachines(user!.companyId, forceRefresh)
      ]);
      setOrders(ordersData);
      setMachines(machinesData);
    } catch (err) {
      console.error('Error fetching data:', err);
    } finally {
      setLoading(false);
    }
  }

  const handleNewOrder = () => {
    navigate('/production/orders/new');
  };

  const handleEditOrder = (order: PrintingOrder) => {
    navigate(`/production/orders/edit/${order.id}`);
  };

  const handleConvertToFinishGoods = async (orderId: string) => {
    if (!user?.companyId) return;
    setConverting(orderId);
    try {
      await erpService.convertToFinishGoods(user.companyId, orderId);
      showNotification('Converted to Finish Goods successfully');
      fetchData();
    } catch (err) {
      console.error('Error converting to finish goods:', err);
      showNotification('Failed to convert to finish goods', 'error');
    } finally {
      setConverting(null);
    }
  };

  const handleConvertToSalesVoucher = (order: PrintingOrder) => {
    // Navigate to sales voucher entry with order data in state
    navigate('/vouchers/new', { 
      state: { 
        orderData: order,
        voucherType: 'Sales'
      } 
    });
  };

  const handleDelete = (id: string) => {
    const target = orders.find((o) => o.id === id) || null;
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
      await erpService.deleteOrder(targetId, user?.companyId);
      setOrders((prev) => prev.filter((o) => o.id !== targetId));
      setDeleteTarget(null);
      showNotification(t('prodWb.orderDeleted'));
      fetchData(false);
    } catch (err) {
      console.error('Error deleting order:', err);
      showNotification(t('prodWb.orderDeleteFailed'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleAssignMachine = async (order: PrintingOrder, nextMachineId: string) => {
    if (!user?.companyId) return;
    try {
      const prevMachineId = order.items?.find((i) => i.machineId)?.machineId || order.machineId || '';
      if (prevMachineId === nextMachineId) return;

      const selectedMachine = machines.find((m) => m.id === nextMachineId);
      const nextMachineName = selectedMachine?.name || '';
      const updates: Partial<PrintingOrder> = {};
      const machineUpdates: Array<{ machineId: string; updates: Partial<PrintingMachine> }> = [];

      if (order.items && order.items.length > 0) {
        updates.items = order.items.map((it, idx) =>
          idx === 0 || (prevMachineId && it.machineId === prevMachineId)
            ? { ...it, machineId: nextMachineId, machineName: nextMachineName }
            : it
        );
      } else {
        updates.machineId = nextMachineId;
        updates.machineName = nextMachineName;
      }

      if (order.status === 'Printing') {
        if (prevMachineId) {
          machineUpdates.push({
            machineId: prevMachineId,
            updates: { status: 'Idle', currentOrderId: '', currentOrderName: '' },
          });
        }
        if (nextMachineId) {
          const firstItem = order.items?.[0];
          machineUpdates.push({
            machineId: nextMachineId,
            updates: {
              status: 'Busy',
              currentOrderId: order.id,
              currentOrderName: `${order.clientName} - ${firstItem?.itemName || order.itemName || ''}`,
            },
          });
        }
      }

      await erpService.assignMachineAndUpdateOrderBatch(
        user.companyId,
        order.id,
        updates,
        machineUpdates
      );
      showNotification(t('prodWb.machineAssignedSuccess'));
      fetchData();
    } catch (err) {
      console.error('Error assigning machine:', err);
      showNotification(t('prodWb.machineAssignedError'), 'error');
    }
  };

  const handleStatusChange = async (order: PrintingOrder, newStatus: OrderStatus) => {
    if (!user?.companyId) return;
    try {
      const updates: Partial<PrintingOrder> = { status: newStatus };
      const machineUpdates: Array<{ machineId: string; updates: Partial<PrintingMachine> }> = [];
      const firstItem = order.items?.[0];
      const existingMachineId = order.items?.find(i => i.machineId)?.machineId || order.machineId || '';

      if (newStatus === 'Printing') {
        if (existingMachineId) {
          machineUpdates.push({
            machineId: existingMachineId,
            updates: {
              status: 'Busy',
              currentOrderId: order.id,
              currentOrderName: `${order.clientName} - ${firstItem?.itemName || order.itemName || ''}`
            }
          });
        } else if (machines.length > 0) {
          const idleMachine = machines.find(m => m.status === 'Idle');
          if (idleMachine) {
            if (order.items && order.items.length > 0) {
              const newItems = [...order.items];
              newItems[0] = { ...newItems[0], machineId: idleMachine.id, machineName: idleMachine.name };
              updates.items = newItems;
            } else {
              updates.machineId = idleMachine.id;
              updates.machineName = idleMachine.name;
            }

            machineUpdates.push({
              machineId: idleMachine.id,
              updates: {
                status: 'Busy',
                currentOrderId: order.id,
                currentOrderName: `${order.clientName} - ${firstItem?.itemName || order.itemName || ''}`
              }
            });
          }
        }
      }

      if (order.status === 'Printing' && newStatus !== 'Printing') {
        const machineId = order.items?.find(i => i.machineId)?.machineId || order.machineId;
        if (machineId) {
          machineUpdates.push({
            machineId,
            updates: {
              status: 'Idle',
              currentOrderId: '',
              currentOrderName: ''
            }
          });
          if (order.items && order.items.length > 0) {
            updates.items = order.items.map(it =>
              it.machineId === machineId ? { ...it, machineId: '', machineName: '' } : it
            );
          } else {
            updates.machineId = '';
            updates.machineName = '';
          }
        }
      }

      await erpService.assignMachineAndUpdateOrderBatch(
        user.companyId,
        order.id,
        updates,
        machineUpdates
      );
      showNotification(t('production.statusUpdateSuccess', { status: newStatus }));
      fetchData();
    } catch (err) {
      showNotification(t('production.statusUpdateError'), 'error');
    }
  };

  const filteredOrders = useMemo(() => {
    const searchStr = searchTerm.toLowerCase();
    return orders.filter(order => {
      const assignedMachineId = order.items?.find(i => i.machineId)?.machineId || order.machineId || '';
      const matchesSearch =
        !searchStr ||
        (order.clientName || '').toLowerCase().includes(searchStr) ||
        (order.orderNumber || '').toLowerCase().includes(searchStr) ||
        (order.items || []).some(item =>
          (item.itemName || '').toLowerCase().includes(searchStr) ||
          (item.printDesign || '').toLowerCase().includes(searchStr)
        ) ||
        (order.itemName || '').toLowerCase().includes(searchStr) ||
        (order.printDesign || '').toLowerCase().includes(searchStr);
      const matchesType = typeFilter === 'All' || (order.orderType || 'Production') === typeFilter;
      const matchesStatus = statusFilter === 'All' || order.status === statusFilter;
      const matchesMachine =
        machineFilter === 'All'
          ? true
          : machineFilter === 'unassigned'
          ? !assignedMachineId
          : assignedMachineId === machineFilter;
      return matchesSearch && matchesType && matchesStatus && matchesMachine;
    });
  }, [orders, searchTerm, typeFilter, statusFilter, machineFilter]);

  const reportSubtitle = [
    typeFilter !== 'All' ? `Type: ${typeFilter}` : 'All Types',
    statusFilter !== 'All' ? `Status: ${statusFilter}` : 'All Statuses',
    machineFilter !== 'All'
      ? `Machine: ${machineFilter === 'unassigned' ? 'Unassigned' : machines.find(m => m.id === machineFilter)?.name || machineFilter}`
      : null,
  ].filter(Boolean).join(' | ');

  const curr = settings.baseCurrencySymbol || '৳';
  const formatQty = (q: any) => {
    const n = Number(q) || 0;
    return Number.isInteger(n) ? n.toLocaleString() : formatNumber(n);
  };

  const buildOrdersPrintHtml = () => {
    const totalQty = filteredOrders.reduce((sum, o) => {
      const items = o.items || [];
      return sum + (items.length > 0 ? items.reduce((s, it) => s + (Number(it.quantity) || 0), 0) : Number(o.quantity || 0));
    }, 0);
    const totalVal = filteredOrders.reduce((sum, o) => {
      const items = o.items || [];
      const val = Number(o.totalAmount) || (items.length > 0 ? items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.price) || 0), 0) : (Number(o.quantity) || 0) * (Number(o.price) || 0));
      return sum + val;
    }, 0);

    const rows: ReportPrintRow[] = filteredOrders.map((order, idx) => {
      const items = order.items || [];
      const qty = items.length > 0 ? items.reduce((s, it) => s + (Number(it.quantity) || 0), 0) : Number(order.quantity || 0);
      const val = Number(order.totalAmount) || (items.length > 0 ? items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.price) || 0), 0) : (Number(order.quantity) || 0) * (Number(order.price) || 0));
      const machineName = items.find(i => i.machineName)?.machineName || order.machineName || 'Unassigned';
      const itemSummary = items.length > 0
        ? items.map(i => i.printDesign ? `${i.itemName} (${i.printDesign})` : i.itemName).join(', ')
        : `${order.itemName || ''}${order.printDesign ? ` (${order.printDesign})` : ''}`;

      return {
        cells: [
          String(idx + 1),
          `${order.orderNumber ? `${order.orderNumber} - ` : ''}${order.clientName}`,
          itemSummary || '—',
          machineName,
          formatQty(qty),
          formatNumber(val),
          order.status,
        ],
      };
    });

    if (rows.length > 0) {
      rows.push({
        isTotal: true,
        cells: [
          '',
          'GRAND TOTAL',
          `${filteredOrders.length} Orders`,
          '',
          formatQty(totalQty),
          `${curr} ${formatNumber(totalVal)}`,
          '',
        ],
      });
    }

    return buildReportPrintHtml({
      title: 'Production Orders Register',
      subtitle: reportSubtitle,
      settings,
      company,
      orientation: 'landscape',
      summaryCards: [
        { label: 'Total Orders', value: String(filteredOrders.length) },
        { label: 'Total Qty', value: formatQty(totalQty) },
        { label: 'Total Value', value: `${curr} ${formatNumber(totalVal)}` },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '5%' },
            { label: 'Ref / Client', align: 'left', width: '24%' },
            { label: 'Items / Design', align: 'left', width: '25%' },
            { label: 'Machine', align: 'left', width: '14%' },
            { label: 'Qty', align: 'right', width: '9%' },
            { label: `Value (${curr})`, align: 'right', width: '11%' },
            { label: 'Status', align: 'center', width: '12%' },
          ],
          rows,
        },
      ],
    });
  };

  const handlePrint = () => executePrint(buildOrdersPrintHtml());

  const handleDownloadPDF = () => {
    printToPDF({
      title: 'Production Orders Register',
      subtitle: reportSubtitle,
      fileName: 'Production_Orders_Register',
      htmlContent: buildOrdersPrintHtml(),
      settings,
      company,
      orientation: 'landscape',
    });
  };

  const handleDownloadExcel = () => {
    const headers = ['#', 'Order Ref', 'Type', 'Client Name', 'Items / Design', 'Machine', 'Shift', 'Quantity', 'Total Amount', 'Delivery Date', 'Status'];
    const rows = filteredOrders.map((order, idx) => {
      const items = order.items || [];
      const qty = items.length > 0 ? items.reduce((s, it) => s + (Number(it.quantity) || 0), 0) : Number(order.quantity || 0);
      const val = Number(order.totalAmount) || (items.length > 0 ? items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.price) || 0), 0) : (Number(order.quantity) || 0) * (Number(order.price) || 0));
      const machineName = items.find(i => i.machineName)?.machineName || order.machineName || 'Unassigned';
      const itemSummary = items.length > 0
        ? items.map(i => i.printDesign ? `${i.itemName} (${i.printDesign})` : i.itemName).join(', ')
        : `${order.itemName || ''}${order.printDesign ? ` (${order.printDesign})` : ''}`;

      return {
        '#': idx + 1,
        'Order Ref': order.orderNumber || '—',
        'Type': order.orderType || 'Production',
        'Client Name': order.clientName,
        'Items / Design': itemSummary || '—',
        'Machine': machineName,
        'Shift': order.shift || '—',
        'Quantity': Number.isInteger(qty) ? qty : Number(qty.toFixed(2)),
        'Total Amount': Number(val.toFixed(2)),
        'Delivery Date': order.deliveryDate ? formatReportDate(order.deliveryDate, settings.dateFormat) : 'N/A',
        'Status': order.status,
      };
    });

    exportStructuredExcel({
      fileName: 'Production_Orders_Register',
      sheetName: 'Production Orders',
      title: 'Production Orders Register',
      subtitle: reportSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: 'Production Orders Register',
      subtitle: reportSubtitle,
      settings,
      company,
      summaryLines: [
        `Total Orders: ${filteredOrders.length}`,
        '',
        ...filteredOrders.slice(0, 15).map((order) => {
          const items = order.items || [];
          const qty = items.length > 0 ? items.reduce((s, it) => s + (Number(it.quantity) || 0), 0) : Number(order.quantity || 0);
          return `- ${order.orderNumber ? `[${order.orderNumber}] ` : ''}${order.clientName}: ${formatQty(qty)} (${order.status})`;
        }),
        ...(filteredOrders.length > 15 ? [`... and ${filteredOrders.length - 15} more orders`] : []),
      ],
    });
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setTypeFilter('All');
    setStatusFilter('All');
    setMachineFilter('All');
  };

  const getStatusColor = (status: OrderStatus) => {
    switch (status) {
      case 'Pending': return 'text-amber-500 bg-amber-500/10 border-amber-500/20';
      case 'Printing': return 'text-blue-500 bg-blue-500/10 border-blue-500/20';
      case 'Completed': return 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20';
      case 'Delivered': return 'text-purple-500 bg-purple-500/10 border-purple-500/20';
      case 'Cancelled': return 'text-rose-500 bg-rose-500/10 border-rose-500/20';
      default: return 'text-gray-500 bg-gray-500/10 border-gray-500/20';
    }
  };

  const deleteConfirmModal = (
    <EnterpriseModal
      isOpen={Boolean(deleteTarget)}
      onClose={() => {
        if (!deleting) setDeleteTarget(null);
      }}
      title={t('prodWb.deleteOrderTitle')}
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
          {t('prodWb.deleteOrderConfirm', {
            name: deleteTarget?.clientName || deleteTarget?.orderNumber || '—',
          })}
        </p>
        {deleteTarget?.orderNumber && (
          <div className="px-3 py-2 rounded-lg bg-muted/60 border border-border text-xs font-mono text-muted-foreground">
            {t('prodWb.orderRef')}: <span className="font-bold text-foreground">{deleteTarget.orderNumber}</span>
          </div>
        )}
      </div>
    </EnterpriseModal>
  );

  if (isWorkbenchMode) {
    return (
      <>
        <ProductionOrdersWorkbench
          orders={orders}
          filteredOrders={filteredOrders}
          machines={machines}
          loading={loading}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          typeFilter={typeFilter}
          onTypeFilterChange={setTypeFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          machineFilter={machineFilter}
          onMachineFilterChange={setMachineFilter}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          converting={converting}
          uiConfig={uiConfig}
          isModalOpen={isConfigOpen || Boolean(deleteTarget)}
          onOpenConfig={() => setIsConfigOpen(true)}
          onNewOrder={handleNewOrder}
          onEditOrder={handleEditOrder}
          onDeleteOrder={handleDelete}
          onStatusChange={handleStatusChange}
          onAssignMachine={handleAssignMachine}
          onConvertToFinishGoods={handleConvertToFinishGoods}
          onConvertToSalesVoucher={handleConvertToSalesVoucher}
          onRefresh={() => fetchData(true)}
          onResetFilters={handleResetFilters}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleDownloadExcel}
          onEmailReport={handleEmailReport}
        />
        <ProductionOrdersConfigModal
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
          config={uiConfig}
          onSave={handleSaveConfig}
        />
        {deleteConfirmModal}
      </>
    );
  }

  return (
    <div className="flex flex-col min-h-full bg-background transition-colors">
      <div className="sticky top-0 z-[40] bg-background border-b border-border shadow-sm p-4 lg:p-8">
        <div className="flex items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-3 text-primary mb-1">
              <Printer className="w-5 h-5" />
              <span className="text-[10px] uppercase tracking-[0.3em] font-bold">{t('production.productionControl')}</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tighter text-foreground uppercase">{t('nav.orderManagement')}</h1>
          </div>
          
          <button 
            onClick={handleNewOrder}
            className="px-4 md:px-5 py-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all flex items-center gap-2 whitespace-nowrap shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t('production.newOrder')}
          </button>
        </div>
      </div>

      <div className="flex-1 p-4 lg:p-6">
        {/* Machine Status Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 mb-6">
        {machines.map(machine => (
          <div key={machine.id} className="bg-card border border-border rounded-xl p-4 relative overflow-hidden group shadow-[var(--shadow-surface)]">
            <div className={cn(
              "absolute top-0 left-0 w-1 h-full",
              machine.status === 'Idle' ? "bg-emerald-500" : machine.status === 'Busy' ? "bg-blue-500" : "bg-rose-500"
            )} />
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{machine.name}</span>
              <Cpu className={cn("w-4 h-4", machine.status === 'Busy' ? "text-blue-500" : "text-muted-foreground")} />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold text-foreground uppercase">
                {machine.status === 'Busy' ? machine.currentOrderName : t('production.idle')}
              </p>
              <p className="text-[10px] text-muted-foreground uppercase tracking-tight">
                {machine.status === 'Busy' ? t('production.processingJob') : t('production.readyForAssignment')}
              </p>
            </div>
          </div>
        ))}
        {machines.length === 0 && (
          <div className="col-span-full py-4 text-center rounded-xl border border-dashed border-border text-[10px] uppercase tracking-wider text-muted-foreground">
            {t('production.noMachinesConfigured')}
          </div>
        )}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-row gap-2 mb-6 items-center justify-between bg-muted/30 p-2 rounded-xl border border-border overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 min-w-max">
          <div className="relative w-44 md:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <input 
              type="text"
              placeholder={t('production.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-background border border-border rounded-lg py-1.5 pl-8 pr-2.5 text-xs outline-none focus:border-primary"
            />
          </div>
          <select 
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="bg-background border border-border rounded-lg py-1.5 px-2.5 text-xs uppercase outline-none focus:border-primary cursor-pointer"
          >
            <option value="All">{t('common.all')}</option>
            <option value="Pending">{t('production.status.Pending')}</option>
            <option value="Printing">{t('production.status.Printing')}</option>
            <option value="Completed">{t('production.status.Completed')}</option>
            <option value="Delivered">{t('production.status.Delivered')}</option>
            <option value="Cancelled">{t('production.status.Cancelled')}</option>
          </select>
        </div>
        
        <div className="flex items-center border border-border rounded-lg overflow-hidden bg-background min-w-max">
          <button 
            onClick={() => setViewMode('list')}
            className={cn("p-1.5 transition-colors cursor-pointer", viewMode === 'list' ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            <List className="w-3.5 h-3.5 md:w-4 md:h-4" />
          </button>
          <button 
            onClick={() => setViewMode('grid')}
            className={cn("p-1.5 transition-colors cursor-pointer", viewMode === 'grid' ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            <LayoutGrid className="w-3.5 h-3.5 md:w-4 md:h-4" />
          </button>
        </div>
      </div>

      {/* Orders View */}
      {loading ? (
        <SkeletonLoader type="table" pageKey="payroll" isFullPage={false} />
      ) : viewMode === 'list' ? (
        <div className="border border-border rounded-xl bg-card overflow-x-auto no-scrollbar shadow-[var(--shadow-surface)]">
          <table className="w-full min-w-[820px] text-left border-collapse">
            <thead className="bg-muted/95 backdrop-blur-sm border-b border-border text-[9px] font-bold uppercase tracking-widest text-muted-foreground sticky top-0 z-20">
              <tr>
                <th className="p-3 align-middle w-[34%]">{t('production.clientItemDesign')}</th>
                <th className="p-3 text-center align-middle w-[10%]">{t('production.qty')}</th>
                <th className="p-3 text-center align-middle w-[14%]">{t('production.printType')}</th>
                <th className="p-3 text-center align-middle w-[14%]">{t('production.delivery')}</th>
                <th className="p-3 text-center align-middle w-[12%]">{t('common.status')}</th>
                <th className="p-3 text-right align-middle w-[16%]">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredOrders.map(order => {
                const orderItems = order.items || [];
                const totalQty = orderItems.reduce((sum, item) => sum + item.quantity, 0) || order.quantity || 0;
                const parsedDelivery = order.deliveryDate ? new Date(order.deliveryDate) : null;
                const formattedDelivery = parsedDelivery && !isNaN(parsedDelivery.getTime()) ? format(parsedDelivery, 'dd MMM yy') : 'N/A';

                return (
                  <tr
                    key={order.id}
                    onClick={() => handleEditOrder(order)}
                    className="hover:bg-muted/20 transition-colors group cursor-pointer"
                  >
                    <td className="p-3 align-middle">
                      <div className="flex items-center gap-2 mb-1">
                        <span className={cn(
                          "text-[8px] font-bold uppercase px-1.5 py-0.5 border rounded shrink-0",
                          order.orderType === 'Sales' ? "text-emerald-500 border-emerald-500/20 bg-emerald-500/5" : "text-blue-500 border-blue-500/20 bg-blue-500/5"
                        )}>
                          {order.orderType || 'Production'}
                        </span>
                        <p className="text-sm font-bold text-foreground uppercase tracking-tight truncate">{order.clientName}</p>
                      </div>

                      {orderItems.length > 0 ? (
                        <div className="space-y-1">
                          {orderItems.slice(0, 2).map((item, i) => (
                            <div key={i} className="flex flex-col">
                              <p className="text-[11px] text-muted-foreground uppercase tracking-tighter font-medium truncate">
                                {item.itemName}
                              </p>
                              {item.printDesign && (
                                <p className="text-[9px] text-primary uppercase font-bold italic truncate">
                                  Design: {item.printDesign}
                                </p>
                              )}
                            </div>
                          ))}
                          {orderItems.length > 2 && (
                            <p className="text-[9px] text-muted-foreground italic">+{orderItems.length - 2} more items</p>
                          )}
                        </div>
                      ) : (
                        <>
                          <p className="text-[11px] text-muted-foreground uppercase tracking-tighter font-medium truncate">{order.itemName}</p>
                          {order.printDesign && (
                            <p className="text-[10px] text-primary uppercase font-bold mt-0.5 italic truncate">
                              Design: {order.printDesign}
                            </p>
                          )}
                        </>
                      )}
                    </td>
                    <td className="p-3 text-center text-xs font-bold text-foreground align-middle whitespace-nowrap tabular-nums">
                      {Math.round(totalQty).toLocaleString()}
                    </td>
                    <td className="p-3 text-center align-middle whitespace-nowrap">
                      {order.orderType === 'Sales' ? (
                        <span className="inline-flex items-center text-[8px] font-bold uppercase px-1.5 py-0.5 border text-muted-foreground border-border bg-muted">
                          N/A
                        </span>
                      ) : (
                        <span className={cn(
                          "inline-flex items-center text-[8px] font-bold uppercase px-1.5 py-0.5 border",
                          (orderItems[0]?.printType || order.printType) === 'Digital' ? "text-purple-500 border-purple-500/20 bg-purple-500/5" : "text-gray-500 border-border bg-muted"
                        )}>
                          {orderItems[0]?.printType || order.printType} {(orderItems[0]?.isDoubleSided || order.isDoubleSided) ? '2S' : '1S'}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-center align-middle whitespace-nowrap tabular-nums">
                      <p className="text-[10px] font-bold">{formattedDelivery}</p>
                      <p className="text-[9px] text-muted-foreground uppercase">{order.deliveryTime || '12:00'}</p>
                    </td>
                    <td className="p-3 text-center align-middle" onClick={(e) => e.stopPropagation()}>
                      <select
                        value={order.status}
                        onChange={(e) => handleStatusChange(order, e.target.value as OrderStatus)}
                        className={cn(
                          "text-[8px] font-bold uppercase px-2 py-1 rounded-full border outline-none cursor-pointer w-full min-w-[90px]",
                          getStatusColor(order.status)
                        )}
                      >
                        <option value="Pending">{t('production.status.Pending')}</option>
                        <option value="Printing">{t('production.status.Printing')}</option>
                        <option value="Completed">{t('production.status.Completed')}</option>
                        <option value="Delivered">{t('production.status.Delivered')}</option>
                        <option value="Cancelled">{t('production.status.Cancelled')}</option>
                      </select>
                    </td>
                    <td className="p-3 text-right align-middle" onClick={(e) => e.stopPropagation()}>
                      <div className="flex flex-col items-end justify-center gap-1.5">
                        <div className="flex items-center gap-1.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => handleEditOrder(order)}
                            className="px-3 py-1.5 text-[10px] font-bold uppercase bg-green-600 text-white hover:bg-green-700 transition-colors rounded shadow-sm"
                          >
                            {t('common.edit')}
                          </button>
                          <button
                            onClick={() => handleDelete(order.id)}
                            className="px-3 py-1.5 text-[10px] font-bold uppercase bg-red-600 text-white hover:bg-red-700 transition-colors rounded shadow-sm"
                          >
                            {t('common.delete')}
                          </button>
                        </div>

                        <div className="flex flex-wrap justify-end gap-1 w-full">
                          {order.orderType === 'Production' && order.status === 'Completed' && !order.isConvertedToFinishGoods && (
                            <button
                              onClick={() => handleConvertToFinishGoods(order.id)}
                              disabled={converting === order.id}
                              className="text-[9px] font-bold uppercase px-2.5 py-1 bg-emerald-500 text-white rounded hover:bg-emerald-600 transition-colors disabled:opacity-50 shadow-sm whitespace-nowrap"
                            >
                              {converting === order.id ? '...' : t('production.finishGoods')}
                            </button>
                          )}

                          {(order.orderType === 'Sales' || (order.orderType === 'Production' && order.status === 'Completed')) && !order.isConvertedToSalesVoucher && (
                            <button
                              onClick={() => handleConvertToSalesVoucher(order)}
                              className="text-[9px] font-bold uppercase px-2.5 py-1 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors shadow-sm whitespace-nowrap"
                            >
                              {t('production.salesVoucher')}
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-[10px] uppercase tracking-widest text-muted-foreground italic align-middle">
                    {t('production.noOrdersFound')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredOrders.map(order => {
            const orderItems = order.items || [];
            const totalQty = orderItems.reduce((sum, item) => sum + (item.quantity || 0), 0) || order.quantity || 0;
            const parsedDelivery = order.deliveryDate ? new Date(order.deliveryDate) : null;
            const formattedDelivery = parsedDelivery && !isNaN(parsedDelivery.getTime()) ? format(parsedDelivery, 'dd MMM') : 'N/A';
            const primaryPrintType = orderItems[0]?.printType || order.printType || 'Analog';
            const primaryDoubleSided = orderItems[0]?.isDoubleSided ?? order.isDoubleSided;
            const activeMachineName = orderItems.find(i => i.machineName)?.machineName || order.machineName;

            return (
              <div
                key={order.id}
                onClick={() => handleEditOrder(order)}
                className="bg-card border border-border rounded-xl p-5 space-y-4 hover:border-primary/40 transition-colors group relative shadow-[var(--shadow-surface)] cursor-pointer"
              >
                <div className="flex justify-between items-start">
                  <div className={cn(
                    "text-[9px] font-bold uppercase px-2 py-0.5 rounded border",
                    getStatusColor(order.status)
                  )}>
                    {order.status}
                  </div>
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => handleEditOrder(order)} className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"><Edit2 className="w-3.5 h-3.5" /></button>
                    <button onClick={() => handleDelete(order.id)} className="p-1.5 rounded hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
                
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-foreground uppercase leading-tight truncate">{order.clientName}</h3>
                  {orderItems.length > 0 ? (
                    <div className="space-y-1">
                      {orderItems.slice(0, 2).map((item, idx) => (
                        <div key={idx} className="space-y-0.5">
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider truncate">{item.itemName}</p>
                          {item.printDesign && (
                            <p className="text-[10px] text-primary uppercase font-bold italic truncate">Design: {item.printDesign}</p>
                          )}
                        </div>
                      ))}
                      {orderItems.length > 2 && (
                        <p className="text-[9px] text-muted-foreground italic">+{orderItems.length - 2} more items</p>
                      )}
                    </div>
                  ) : (
                    <>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider truncate">{order.itemName}</p>
                      {order.printDesign && (
                        <p className="text-[10px] text-primary uppercase font-bold italic truncate">Design: {order.printDesign}</p>
                      )}
                    </>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-border">
                  <div className="space-y-0.5">
                    <p className="text-[9px] text-muted-foreground uppercase font-bold">{t('common.quantity')}</p>
                    <p className="text-xs font-bold tabular-nums">{Math.round(totalQty).toLocaleString()} Pcs</p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-[9px] text-muted-foreground uppercase font-bold">{t('production.printType')}</p>
                    <p className="text-xs font-bold">
                      {order.orderType === 'Sales' ? 'N/A' : `${primaryPrintType} ${primaryDoubleSided ? '2S' : '1S'}`}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    <span>DELIVERY: {formattedDelivery} @ {order.deliveryTime || '12:00'}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                    <Truck className="w-3.5 h-3.5" />
                    <span className="truncate">{order.deliveryLocation || 'N/A'}</span>
                  </div>
                </div>

                {order.status === 'Printing' && activeMachineName && (
                  <div className="mt-4 p-2 rounded-lg bg-blue-500/5 border border-blue-500/20 flex items-center gap-2">
                    <Printer className="w-3.5 h-3.5 text-blue-500" />
                    <span className="text-[10px] font-bold text-blue-500 uppercase truncate">ON {activeMachineName}</span>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 pt-2" onClick={(e) => e.stopPropagation()}>
                  {order.orderType === 'Production' && order.status === 'Completed' && !order.isConvertedToFinishGoods && (
                    <button
                      onClick={() => handleConvertToFinishGoods(order.id)}
                      disabled={converting === order.id}
                      className="text-[9px] font-bold uppercase px-2.5 py-1 bg-emerald-500 text-white rounded hover:bg-emerald-600 transition-colors disabled:opacity-50 shadow-sm whitespace-nowrap cursor-pointer"
                    >
                      {converting === order.id ? '...' : t('production.finishGoods')}
                    </button>
                  )}

                  {(order.orderType === 'Sales' || (order.orderType === 'Production' && order.status === 'Completed')) && !order.isConvertedToSalesVoucher && (
                    <button
                      onClick={() => handleConvertToSalesVoucher(order)}
                      className="text-[9px] font-bold uppercase px-2.5 py-1 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors shadow-sm whitespace-nowrap cursor-pointer"
                    >
                      {t('production.salesVoucher')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Order Modal removed as we use full page entry for multi-item support */}
      </div>
      {deleteConfirmModal}
    </div>
  );
}
