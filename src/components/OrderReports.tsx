import React, { useState, useEffect, useMemo } from 'react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { 
  BarChart3, 
  Search, 
  Download,
  Calendar,
  User,
  Package,
  Printer,
} from 'lucide-react';
import { OrderStatus, PrintingOrder } from '../types';
import { format } from 'date-fns';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatNumber } from '../lib/utils';
import { EmptyState } from './EmptyState';
import { ResilientImage } from './ImageNotFoundFrame';
import { DateInput } from './DateInput';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import {
  DEFAULT_PRODUCTION_REPORTS_CONFIG,
  ProductionReportsConfigModal,
  ProductionReportsUiConfig,
} from './production/ProductionReportsConfigModal';
import {
  ProductionReportRow,
  ProductionReportsWorkbench,
} from './production/ProductionReportsWorkbench';

const parseLocalDateBounds = (iso: string, endOfDay = false): Date | null => {
  if (!iso) return null;
  const parts = iso.split('-').map(Number);
  if (parts.length === 3 && !parts.some(isNaN)) {
    return endOfDay
      ? new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999)
      : new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
  }
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  if (endOfDay) d.setHours(23, 59, 59, 999);
  else d.setHours(0, 0, 0, 0);
  return d;
};

export default function OrderReports() {
  const { user, company } = useAuth();
  const settings = useSettings();
  const isWorkbenchMode = settings.productionReportsPageUiStyle === 'workbench';

  const [orders, setOrders] = useState<PrintingOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Production' | 'Sales'>('All');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'All'>('All');
  const [isConfigOpen, setIsConfigOpen] = useState(false);

  const [dateRange, setDateRange] = useState({
    start: format(new Date(new Date().setDate(new Date().getDate() - 30)), 'yyyy-MM-dd'),
    end: format(new Date(), 'yyyy-MM-dd')
  });

  const configStorageKey = `prod_reports_wb_cfg_${user?.companyId || 'default'}`;
  const [uiConfig, setUiConfig] = useState<ProductionReportsUiConfig>(() => {
    try {
      const saved = localStorage.getItem(`prod_reports_wb_cfg_${user?.companyId || 'default'}`);
      return saved ? { ...DEFAULT_PRODUCTION_REPORTS_CONFIG, ...JSON.parse(saved) } : DEFAULT_PRODUCTION_REPORTS_CONFIG;
    } catch {
      return DEFAULT_PRODUCTION_REPORTS_CONFIG;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(configStorageKey);
      if (saved) {
        setUiConfig({ ...DEFAULT_PRODUCTION_REPORTS_CONFIG, ...JSON.parse(saved) });
      }
    } catch {}
  }, [configStorageKey]);

  const handleSaveConfig = (nextConfig: ProductionReportsUiConfig) => {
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
      const data = await erpService.getOrders(user!.companyId, forceRefresh);
      setOrders(data);
    } catch (err) {
      console.error('Error fetching orders:', err);
    } finally {
      setLoading(false);
    }
  }

  const startDate = useMemo(() => {
    const d = parseLocalDateBounds(dateRange.start, false);
    return d || new Date(0);
  }, [dateRange.start]);

  const endDate = useMemo(() => {
    const d = parseLocalDateBounds(dateRange.end, true);
    return d || new Date();
  }, [dateRange.end]);

  const normalizedSearch = searchTerm.toLowerCase();

  // Classic grouping logic preserved cleanly for Classic View
  const reportData = orders.reduce((acc, order) => {
    const orderDate = order.deliveryDate ? parseLocalDateBounds(order.deliveryDate, false) : null;
    if (!orderDate || orderDate < startDate || orderDate > endDate) {
      return acc;
    }

    const clientName = order.clientName || '';
    const lineItems =
      Array.isArray(order.items) && order.items.length > 0
        ? order.items
        : order.itemName || order.itemId
          ? [
              {
                itemId: order.itemId || '',
                itemName: order.itemName || '',
                quantity: order.quantity || 0,
                printDesign: order.printDesign
              }
            ]
          : [];

    lineItems.forEach((item) => {
      const itemName = item.itemName || '';
      const printDesign = item.printDesign || '';

      const matchesSearch =
        !normalizedSearch ||
        clientName.toLowerCase().includes(normalizedSearch) ||
        itemName.toLowerCase().includes(normalizedSearch) ||
        printDesign.toLowerCase().includes(normalizedSearch);

      if (!matchesSearch) return;

      const key = `${order.clientId || clientName}-${item.itemId || itemName}-${printDesign || 'none'}`;
      if (!acc[key]) {
        acc[key] = {
          clientName,
          itemName: itemName || 'N/A',
          printDesign: printDesign || 'NO DESIGN',
          totalQuantity: 0,
          orderIds: new Set<string>(),
          orderCount: 0,
          lastOrderDate: order.deliveryDate
        };
      }
      acc[key].totalQuantity += Number(item.quantity) || 0;
      acc[key].orderIds.add(order.id);
      acc[key].orderCount = acc[key].orderIds.size;
      if (orderDate > new Date(acc[key].lastOrderDate)) {
        acc[key].lastOrderDate = order.deliveryDate;
      }
    });

    return acc;
  }, {} as Record<string, any>);

  const sortedReport = Object.values(reportData).sort((a, b) => b.totalQuantity - a.totalQuantity);

  // Enhanced Workbench multi-item aggregation supporting type/status filters, machine/value columns, and optional Client Summary grouping
  const workbenchRows: ProductionReportRow[] = useMemo(() => {
    if (!isWorkbenchMode) return [];
    const grouped: Record<string, {
      key: string;
      clientName: string;
      itemNames: Set<string>;
      designNames: Set<string>;
      primaryItemName: string;
      primaryDesign: string;
      machines: Set<string>;
      orderTypes: Set<string>;
      statuses: Set<string>;
      totalQuantity: number;
      totalValue: number;
      orderIds: Set<string>;
      lastOrderDate: string;
    }> = {};

    orders.forEach((order) => {
      const orderDate = order.deliveryDate ? parseLocalDateBounds(order.deliveryDate, false) : null;
      if (!orderDate || orderDate < startDate || orderDate > endDate) return;

      const effectiveType = order.orderType || 'Production';
      if (typeFilter !== 'All' && effectiveType !== typeFilter) return;
      if (statusFilter !== 'All' && order.status !== statusFilter) return;

      const clientName = order.clientName || '';
      const lineItems =
        Array.isArray(order.items) && order.items.length > 0
          ? order.items
          : [
              {
                itemId: order.itemId || '',
                itemName: order.itemName || 'N/A',
                quantity: Number(order.quantity) || 0,
                price: Number(order.price) || 0,
                printDesign: order.printDesign || '',
                machineName: order.machineName || '',
              },
            ];

      const orderTotalQty = lineItems.reduce((s, it) => s + (Number(it.quantity) || 0), 0);

      lineItems.forEach((item) => {
        const itemName = item.itemName || 'N/A';
        const printDesign = item.printDesign || '';
        const machineName = (item as any).machineName || order.machineName || '';

        const matchesSearch =
          !normalizedSearch ||
          clientName.toLowerCase().includes(normalizedSearch) ||
          itemName.toLowerCase().includes(normalizedSearch) ||
          printDesign.toLowerCase().includes(normalizedSearch) ||
          machineName.toLowerCase().includes(normalizedSearch) ||
          (order.orderNumber || '').toLowerCase().includes(normalizedSearch);

        if (!matchesSearch) return;

        const qty = Number(item.quantity) || 0;
        const rawLineValue = qty * (Number((item as any).price) || 0);
        const lineValue =
          rawLineValue > 0
            ? rawLineValue
            : order.totalAmount && orderTotalQty > 0
            ? (Number(order.totalAmount) * qty) / orderTotalQty
            : orderTotalQty === 0
            ? Number(order.totalAmount) || 0
            : 0;

        const key = uiConfig.groupByClientOnly
          ? `C:${order.clientId || clientName}`
          : `${order.clientId || clientName}-${item.itemId || itemName}-${printDesign || 'none'}`;

        if (!grouped[key]) {
          grouped[key] = {
            key,
            clientName,
            itemNames: new Set<string>(),
            designNames: new Set<string>(),
            primaryItemName: itemName || 'N/A',
            primaryDesign: printDesign || 'NO DESIGN',
            machines: new Set<string>(),
            orderTypes: new Set<string>(),
            statuses: new Set<string>(),
            totalQuantity: 0,
            totalValue: 0,
            orderIds: new Set<string>(),
            lastOrderDate: order.deliveryDate,
          };
        }

        const bucket = grouped[key];
        if (itemName && itemName !== 'N/A') bucket.itemNames.add(itemName);
        if (printDesign) bucket.designNames.add(printDesign);
        if (machineName) bucket.machines.add(machineName);
        bucket.orderTypes.add(effectiveType);
        if (order.status) bucket.statuses.add(order.status);
        bucket.totalQuantity += qty;
        bucket.totalValue += lineValue;
        bucket.orderIds.add(order.id);
        if (orderDate > (parseLocalDateBounds(bucket.lastOrderDate, false) || new Date(0))) {
          bucket.lastOrderDate = order.deliveryDate;
        }
      });
    });

    return Object.values(grouped)
      .map((g) => ({
        key: g.key,
        clientName: g.clientName,
        itemName: uiConfig.groupByClientOnly
          ? Array.from(g.itemNames).join(', ') || 'N/A'
          : g.primaryItemName,
        printDesign: uiConfig.groupByClientOnly
          ? Array.from(g.designNames).join(', ') || 'NO DESIGN'
          : g.primaryDesign,
        machines: Array.from(g.machines),
        orderTypes: Array.from(g.orderTypes),
        statuses: Array.from(g.statuses),
        totalQuantity: g.totalQuantity,
        totalValue: g.totalValue,
        orderCount: g.orderIds.size,
        orderIds: Array.from(g.orderIds),
        lastOrderDate: g.lastOrderDate,
      }))
      .sort((a, b) => b.totalQuantity - a.totalQuantity);
  }, [isWorkbenchMode, orders, startDate, endDate, typeFilter, statusFilter, normalizedSearch, uiConfig.groupByClientOnly]);

  const formatReportDate = (rawDate: string | undefined) => {
    if (!rawDate) return 'N/A';
    const d = parseLocalDateBounds(rawDate, false) || new Date(rawDate);
    return isNaN(d.getTime()) ? 'N/A' : format(d, 'dd MMM yyyy');
  };

  const reportSubtitle = [
    `Period: ${formatReportDate(dateRange.start)} to ${formatReportDate(dateRange.end)}`,
    typeFilter !== 'All' ? `Type: ${typeFilter}` : null,
    statusFilter !== 'All' ? `Status: ${statusFilter}` : null,
    uiConfig.groupByClientOnly ? 'Client Summary' : 'Item & Design Breakdown',
  ].filter(Boolean).join(' | ');

  const computeExportTotals = () => {
    const distinctOrders = new Set<string>();
    let totalQty = 0;
    let totalVal = 0;
    workbenchRows.forEach((r) => {
      totalQty += r.totalQuantity;
      totalVal += r.totalValue;
      r.orderIds.forEach((oid) => distinctOrders.add(oid));
    });
    return {
      distinctOrdersCount: distinctOrders.size,
      totalQty,
      totalVal,
    };
  };

  const buildWorkbenchPrintHtml = () => {
    const { distinctOrdersCount, totalQty, totalVal } = computeExportTotals();

    const columns: Array<{ label: string; align: 'left' | 'center' | 'right'; width?: string }> = [
      { label: '#', align: 'center', width: '5%' },
      { label: 'Client Name', align: 'left' },
      { label: 'Item / Bag', align: 'left' },
      ...(uiConfig.showDesignColumn ? [{ label: 'Print Design', align: 'left' as const }] : []),
      ...(uiConfig.showMachineColumn ? [{ label: 'Machine', align: 'left' as const }] : []),
      { label: 'Orders', align: 'center', width: '8%' },
      { label: 'Total Qty', align: 'right', width: '11%' },
      ...(uiConfig.showFinancialValue ? [{ label: 'Value (৳)', align: 'right' as const, width: '11%' }] : []),
      { label: 'Last Order', align: 'center', width: '13%' },
    ];

    const bodyRows = workbenchRows.map((r, idx) => {
      const clientLabel =
        uiConfig.showOrderTypeAndStatus && r.orderTypes.length > 0
          ? `${r.clientName || 'N/A'} (${r.orderTypes.join(', ')})`
          : r.clientName || 'N/A';
      const lastOrderLabel =
        uiConfig.showOrderTypeAndStatus && r.statuses.length > 0
          ? `${formatReportDate(r.lastOrderDate)} · ${r.statuses.join(', ')}`
          : formatReportDate(r.lastOrderDate);

      return {
        cells: [
          String(idx + 1),
          clientLabel,
          r.itemName,
          ...(uiConfig.showDesignColumn ? [r.printDesign] : []),
          ...(uiConfig.showMachineColumn ? [r.machines.join(', ') || '—'] : []),
          String(r.orderCount),
          `${Math.round(r.totalQuantity).toLocaleString()} Pcs`,
          ...(uiConfig.showFinancialValue ? [formatNumber(r.totalValue)] : []),
          lastOrderLabel,
        ],
      };
    });

    const totalRow = {
      isTotal: true,
      cells: [
        '',
        'GRAND TOTAL',
        `${workbenchRows.length} Rows`,
        ...(uiConfig.showDesignColumn ? [''] : []),
        ...(uiConfig.showMachineColumn ? [''] : []),
        String(distinctOrdersCount),
        `${Math.round(totalQty).toLocaleString()} Pcs`,
        ...(uiConfig.showFinancialValue ? [`৳ ${formatNumber(totalVal)}`] : []),
        `${formatReportDate(dateRange.start)} — ${formatReportDate(dateRange.end)}`,
      ],
    };

    const summaryCards = [
      { label: 'Total Orders', value: String(distinctOrdersCount) },
      { label: 'Total Quantity', value: `${Math.round(totalQty).toLocaleString()} Pcs` },
      ...(uiConfig.showFinancialValue
        ? [{ label: 'Total Value', value: `৳ ${formatNumber(totalVal)}` }]
        : []),
    ];

    return buildReportPrintHtml({
      title: 'Production Analytics Report',
      subtitle: reportSubtitle,
      settings,
      company,
      summaryCards,
      sections: [
        {
          columns,
          rows: bodyRows.length > 0 ? [...bodyRows, totalRow] : [],
        },
      ],
    });
  };

  const handleWorkbenchPrint = () => executePrint(buildWorkbenchPrintHtml());

  const handleWorkbenchPDF = () => {
    printToPDF({
      title: 'Production Analytics Report',
      subtitle: reportSubtitle,
      fileName: `Production_Report_${dateRange.start}_to_${dateRange.end}`,
      htmlContent: buildWorkbenchPrintHtml(),
      settings,
      company,
    });
  };

  const handleWorkbenchExcel = () => {
    const { distinctOrdersCount, totalQty, totalVal } = computeExportTotals();
    const headers = [
      '#',
      'Client Name',
      'Item / Bag',
      ...(uiConfig.showDesignColumn ? ['Print Design'] : []),
      ...(uiConfig.showMachineColumn ? ['Machine'] : []),
      ...(uiConfig.showOrderTypeAndStatus ? ['Order Types', 'Statuses'] : []),
      'Orders',
      'Total Qty',
      ...(uiConfig.showFinancialValue ? ['Total Value'] : []),
      'Last Order',
    ];

    const rows = workbenchRows.map((r, idx) => {
      const row: Record<string, any> = {
        '#': idx + 1,
        'Client Name': r.clientName || 'N/A',
        'Item / Bag': r.itemName,
        'Orders': r.orderCount,
        'Total Qty': Math.round(r.totalQuantity),
        'Last Order': formatReportDate(r.lastOrderDate),
      };
      if (uiConfig.showDesignColumn) row['Print Design'] = r.printDesign;
      if (uiConfig.showMachineColumn) row['Machine'] = r.machines.join(', ') || '—';
      if (uiConfig.showOrderTypeAndStatus) {
        row['Order Types'] = r.orderTypes.join(', ');
        row['Statuses'] = r.statuses.join(', ');
      }
      if (uiConfig.showFinancialValue) row['Total Value'] = Number(r.totalValue.toFixed(2));
      return row;
    });

    const footerRow: Record<string, any> = {
      '#': '',
      'Client Name': 'GRAND TOTAL',
      'Item / Bag': `${workbenchRows.length} Rows`,
      'Orders': distinctOrdersCount,
      'Total Qty': Math.round(totalQty),
      'Last Order': `${formatReportDate(dateRange.start)} — ${formatReportDate(dateRange.end)}`,
    };
    if (uiConfig.showDesignColumn) footerRow['Print Design'] = '';
    if (uiConfig.showMachineColumn) footerRow['Machine'] = '';
    if (uiConfig.showOrderTypeAndStatus) {
      footerRow['Order Types'] = '';
      footerRow['Statuses'] = '';
    }
    if (uiConfig.showFinancialValue) footerRow['Total Value'] = Number(totalVal.toFixed(2));

    exportStructuredExcel({
      fileName: `Production_Report_${dateRange.start}_to_${dateRange.end}`,
      sheetName: 'Production Report',
      title: 'Production Analytics Report',
      subtitle: reportSubtitle,
      headers,
      rows,
      footerRow,
      settings,
      company,
    });
  };

  const handleWorkbenchEmail = () => {
    const totalQty = workbenchRows.reduce((s, r) => s + r.totalQuantity, 0);
    const totalVal = workbenchRows.reduce((s, r) => s + r.totalValue, 0);
    shareReportViaEmail({
      title: 'Production Analytics Report',
      subtitle: reportSubtitle,
      settings,
      company,
      summaryLines: [
        `Total Qty: ${Math.round(totalQty).toLocaleString()} Pcs`,
        ...(uiConfig.showFinancialValue ? [`Total Value: ৳ ${formatNumber(totalVal)}`] : []),
        '',
        ...workbenchRows.slice(0, 15).map(
          (r) => `- ${r.clientName} | ${r.itemName}${uiConfig.showDesignColumn ? ` (${r.printDesign})` : ''}: ${Math.round(r.totalQuantity)} Pcs`
        ),
        ...(workbenchRows.length > 15 ? [`... and ${workbenchRows.length - 15} more rows`] : []),
      ],
    });
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setTypeFilter('All');
    setStatusFilter('All');
    setDateRange({
      start: format(new Date(new Date().setDate(new Date().getDate() - 30)), 'yyyy-MM-dd'),
      end: format(new Date(), 'yyyy-MM-dd'),
    });
  };

  const exportToPDF = () => {
    const doc = new jsPDF();
    
    // Add header
    doc.setFontSize(20);
    doc.setTextColor(40);
    doc.text('PRODUCTION REPORT', 14, 22);
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Period: ${formatReportDate(dateRange.start)} to ${formatReportDate(dateRange.end)}`, 14, 30);
    doc.text(`Generated on: ${format(new Date(), 'dd MMM yyyy HH:mm')}`, 14, 35);

    const tableData = sortedReport.map(row => [
      row.clientName,
      row.itemName,
      row.printDesign,
      row.totalQuantity.toLocaleString(),
      row.orderCount.toString(),
      formatReportDate(row.lastOrderDate)
    ]);

    autoTable(doc, {
      startY: 45,
      head: [['Client Name', 'Item/Bag', 'Design', 'Total Qty', 'Orders', 'Last Order']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [0, 0, 0], textColor: [255, 255, 255], fontSize: 8 },
      styles: { fontSize: 8, cellPadding: 3 },
      columnStyles: {
        3: { halign: 'center' },
        4: { halign: 'center' },
        5: { halign: 'right' }
      }
    });

    doc.save(`Production_Report_${format(new Date(), 'yyyy-MM-dd')}.pdf`);
  };

  if (isWorkbenchMode) {
    return (
      <>
        <ProductionReportsWorkbench
          rows={workbenchRows}
          loading={loading}
          startDate={dateRange.start}
          endDate={dateRange.end}
          onStartDateChange={(val) => setDateRange((prev) => ({ ...prev, start: val }))}
          onEndDateChange={(val) => setDateRange((prev) => ({ ...prev, end: val }))}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          typeFilter={typeFilter}
          onTypeFilterChange={setTypeFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          uiConfig={uiConfig}
          isModalOpen={isConfigOpen}
          onOpenConfig={() => setIsConfigOpen(true)}
          onToggleGrouping={() =>
            handleSaveConfig({
              ...uiConfig,
              groupByClientOnly: !uiConfig.groupByClientOnly,
            })
          }
          onRefresh={() => fetchData(true)}
          onResetFilters={handleResetFilters}
          onPrint={handleWorkbenchPrint}
          onDownloadPDF={handleWorkbenchPDF}
          onDownloadExcel={handleWorkbenchExcel}
          onEmailReport={handleWorkbenchEmail}
          formatReportDate={formatReportDate}
        />
        <ProductionReportsConfigModal
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
          config={uiConfig}
          onSave={handleSaveConfig}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col min-h-full bg-background transition-colors min-h-0">
      <div className="sticky top-0 z-[40] bg-background border-b border-border shadow-sm p-4 lg:p-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-4 pb-4 border-b border-border">
          <div className="flex items-center gap-4">
            {(settings.companyLogo || settings.systemLogo) && (
              <div className="w-12 h-12 bg-foreground/5 rounded-lg overflow-hidden flex items-center justify-center border border-border">
                <ResilientImage
                  src={settings.companyLogo || settings.systemLogo}
                  alt="Logo"
                  className="w-full h-full object-contain"
                  fallbackClassName="w-full h-full border-0 rounded-none"
                  compact
                />
              </div>
            )}
            <div className="space-y-1">
              <div className="flex items-center gap-3 text-primary mb-1">
                <BarChart3 className="w-5 h-5" />
                <span className="text-[10px] uppercase tracking-[0.3em] font-bold text-foreground">Analytics</span>
              </div>
              <h1 className="text-xl lg:text-2xl font-mono text-foreground uppercase tracking-tighter">Production Reports</h1>
              <p className="text-[10px] text-gray-500 uppercase font-bold">{settings.companyName}</p>
            </div>
          </div>
          <div className="flex w-full md:w-auto justify-end gap-2">
            <button 
              onClick={() => window.print()}
              className="px-4 py-2 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:opacity-90 transition-all flex items-center gap-2"
            >
              <Printer className="w-3 h-3" />
              Print
            </button>
            <button 
              onClick={exportToPDF}
              className="px-4 py-2 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:opacity-90 transition-all flex items-center gap-2"
            >
              <Download className="w-3 h-3" />
              PDF
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 bg-muted/30 p-4 border border-border">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input 
              type="text"
              placeholder="FILTER BY CLIENT, ITEM, DESIGN..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-background border border-border py-2 pl-10 pr-4 text-[10px] uppercase tracking-widest outline-none focus:border-primary"
            />
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
            <DateInput
              value={dateRange.start}
              onChange={(val) => setDateRange({ ...dateRange, start: val })}
              ariaLabel="Start Date"
              fieldSize="semi-compact"
              hideCalendarIcon
              className="flex-1 min-w-[105px]"
              inputClassName="bg-background border border-border py-2 px-3 h-8 rounded-none text-[10px] outline-none focus:border-primary"
            />
            <span className="text-muted-foreground text-[10px]">TO</span>
            <DateInput
              value={dateRange.end}
              onChange={(val) => setDateRange({ ...dateRange, end: val })}
              ariaLabel="End Date"
              fieldSize="semi-compact"
              hideCalendarIcon
              className="flex-1 min-w-[105px]"
              inputClassName="bg-background border border-border py-2 px-3 h-8 rounded-none text-[10px] outline-none focus:border-primary"
            />
          </div>
        </div>
      </div>

      <div className="flex-1 p-4 lg:p-6 min-h-0">
        {loading ? (
          <div className="flex justify-center py-20">
            <BarChart3 className="w-8 h-8 text-primary animate-pulse" />
          </div>
        ) : (
          <div className="border border-border bg-card">
            <div className="overflow-x-auto no-scrollbar">
              <table className="w-full text-left border-collapse min-w-[800px] border-separate border-spacing-0">
                <thead>
                  <tr className="bg-muted text-[10px] font-bold uppercase tracking-widest text-muted-foreground sticky top-[188px] lg:top-[164px] z-20 shadow-sm">
                    <th className="p-4 border-b border-border">Client Name (Ledger)</th>
                    <th className="p-4 border-b border-border">Raw Item/Bag</th>
                    <th className="p-4 border-b border-border">Print Design Needed</th>
                    <th className="p-4 text-center border-b border-border">Total Qty</th>
                    <th className="p-4 text-center border-b border-border">Orders</th>
                    <th className="p-4 text-right border-b border-border">Last Order</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sortedReport.map((row, idx) => (
                <tr key={idx} className="hover:bg-muted/20 transition-colors group">
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <User className="w-3 h-3 text-muted-foreground" />
                      <span className="text-xs font-bold text-foreground uppercase">{row.clientName}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <Package className="w-3 h-3 text-muted-foreground" />
                      <span className="text-[10px] text-muted-foreground uppercase">{row.itemName}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <Printer className="w-3 h-3 text-primary" />
                      <span className="text-[10px] font-bold text-primary uppercase italic">{row.printDesign}</span>
                    </div>
                  </td>
                  <td className="p-4 text-center font-bold text-xs">
                    {row.totalQuantity.toLocaleString()}
                  </td>
                  <td className="p-4 text-center text-xs">
                    {row.orderCount}
                  </td>
                  <td className="p-4 text-right text-[10px] text-muted-foreground">
                    {formatReportDate(row.lastOrderDate)}
                  </td>
                </tr>
              ))}
              {sortedReport.length === 0 && (
                <EmptyState
                  variant="reports"
                  colSpan={6}
                  title="No data available for the selected period"
                  description="Try adjusting your date range or search terms to view print order analytics."
                />
              )}
            </tbody>
          </table>
        </div>
      </div>
    )}
      </div>
    </div>
  );
}
