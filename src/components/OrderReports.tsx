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
import { formatNumber, formatOptionalDate, formatQuantity, parseOptionalDate } from '../lib/utils';
import { resolveCompanyLegalIdentity } from '../constants/appIdentity';
import { EmptyState } from './EmptyState';
import { ResilientImage } from './ImageNotFoundFrame';
import { DateInput } from './DateInput';
import {
  buildReportPrintHtml,
  executePrint,
  resolveCurrencyDisplaySymbol,
  type ReportPrintColumn,
  type ReportPrintRow,
} from '../utils/printUtils';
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

interface InternalProductionRow extends ProductionReportRow {
  orderNumbers: string[];
  units: string[];
}

const DATE_FNS_FORMAT_MAP: Record<string, string> = {
  'DD-MM-YYYY': 'dd-MM-yyyy',
  'MM-DD-YYYY': 'MM-dd-yyyy',
  'YYYY-MM-DD': 'yyyy-MM-dd',
  'DD/MM/YYYY': 'dd/MM/yyyy',
  'MM/DD/YYYY': 'MM/dd/yyyy',
  'DD.MM.YYYY': 'dd.MM.yyyy',
};

const cleanText = (val: any): string => {
  const s = String(val ?? '').trim();
  if (!s || s === '—' || s === '-' || ['n/a', 'null', 'undefined'].includes(s.toLowerCase())) {
    return '';
  }
  return s;
};

const displayPrintCell = (val: any, extraBlankValues: string[] = []): string => {
  const s = cleanText(val);
  if (!s) return '—';
  const lower = s.toLowerCase();
  if (extraBlankValues.some((b) => lower === b.toLowerCase())) return '—';
  return s;
};

const firstPositiveNumber = (...values: any[]): number => {
  for (const v of values) {
    if (v === null || v === undefined || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
};

const formatBdAmount = (amount: number): string =>
  new Intl.NumberFormat('en-BD', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);

const parseLocalDateBounds = (raw: any, endOfDay = false): Date | null => {
  const parsed = parseOptionalDate(raw);
  if (!parsed) return null;
  return endOfDay
    ? new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 23, 59, 59, 999)
    : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 0, 0, 0, 0);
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

  const { startDate, endDate, effectiveStartIso, effectiveEndIso } = useMemo(() => {
    const rawStart = parseLocalDateBounds(dateRange.start, false);
    const rawEnd = parseLocalDateBounds(dateRange.end, true);
    if (rawStart && rawEnd && rawStart.getTime() > rawEnd.getTime()) {
      return {
        startDate: new Date(rawEnd.getFullYear(), rawEnd.getMonth(), rawEnd.getDate(), 0, 0, 0, 0),
        endDate: new Date(rawStart.getFullYear(), rawStart.getMonth(), rawStart.getDate(), 23, 59, 59, 999),
        effectiveStartIso: dateRange.end,
        effectiveEndIso: dateRange.start,
      };
    }
    return {
      startDate: rawStart || new Date(0),
      endDate: rawEnd || new Date(8640000000000000),
      effectiveStartIso: dateRange.start,
      effectiveEndIso: dateRange.end,
    };
  }, [dateRange.start, dateRange.end]);

  // Zero-read cached master snapshots to resolve missing names/units/machines without extra Firestore reads
  const lookups = useMemo(() => {
    const cid = user?.companyId || '';
    const toMap = (list: any[]) => {
      const m = new Map<string, any>();
      if (Array.isArray(list)) {
        for (const r of list) {
          const k = String(r?.id ?? '').trim();
          if (k) m.set(k, r);
        }
      }
      return m;
    };
    return {
      ledgers: cid ? toMap(erpService.getCachedCollectionSnapshot('ledgers', cid) || []) : new Map<string, any>(),
      items: cid ? toMap(erpService.getCachedCollectionSnapshot('items', cid) || []) : new Map<string, any>(),
      machines: cid ? toMap(erpService.getCachedCollectionSnapshot('machines', cid) || []) : new Map<string, any>(),
      units: cid ? toMap(erpService.getCachedCollectionSnapshot('units', cid) || []) : new Map<string, any>(),
    };
  }, [user?.companyId, orders]);

  const normalizedSearch = searchTerm.trim().toLowerCase();

  const aggregateRows = useMemo(() => {
    return (opts: { groupByClientOnly: boolean; applyTypeAndStatus: boolean }): InternalProductionRow[] => {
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
        orderNumbers: Set<string>;
        units: Set<string>;
        totalQuantity: number;
        totalValue: number;
        orderIds: Set<string>;
        lastOrderDate: string;
      }> = {};

      orders.forEach((order) => {
        const orderAny = order as any;
        const rawOrderDate = order.deliveryDate || orderAny.orderDate || orderAny.date || order.createdAt;
        const orderDate = parseLocalDateBounds(rawOrderDate, false);
        if (!orderDate || orderDate < startDate || orderDate > endDate) return;
        const orderDateIso = format(orderDate, 'yyyy-MM-dd');

        const effectiveType = order.orderType || 'Production';
        if (opts.applyTypeAndStatus) {
          if (typeFilter !== 'All' && effectiveType !== typeFilter) return;
          if (statusFilter !== 'All' && order.status !== statusFilter) return;
        }

        const clientId = cleanText(order.clientId || orderAny.partyId || orderAny.customerId);
        const clientName = cleanText(
          order.clientName ||
            orderAny.partyName ||
            orderAny.party_ledger_name ||
            orderAny.customerName ||
            (clientId ? lookups.ledgers.get(clientId)?.name : '')
        );
        const orderNumber = cleanText(
          order.orderNumber || orderAny.orderNo || orderAny.order_no || orderAny.refNo
        );
        const hasLegacyItem = Boolean(
          cleanText(order.itemName) ||
            cleanText(order.itemId) ||
            cleanText(order.finishedItemName) ||
            cleanText(order.finishedItemId) ||
            (Number(order.quantity) || 0) > 0 ||
            (Number(order.totalAmount) || 0) > 0
        );
        const lineItems: any[] =
          Array.isArray(order.items) && order.items.length > 0
            ? order.items
            : hasLegacyItem
              ? [
                  {
                    itemId: order.itemId || '',
                    itemName: order.itemName || '',
                    finishedItemId: order.finishedItemId || '',
                    finishedItemName: order.finishedItemName || '',
                    quantity: Number(order.quantity) || 0,
                    price: Number(order.price) || 0,
                    amount: orderAny.amount,
                    printDesign: order.printDesign || '',
                    machineId: order.machineId || '',
                    machineName: order.machineName || '',
                  },
                ]
              : [];

        if (lineItems.length === 0) return;

        // Pre-compute explicit line values and prorate any remaining order total across unpriced lines only
        const parsedLines = lineItems.map((item) => {
          const qty = Number(item.quantity ?? item.qty) || 0;
          const explicitLineAmt = firstPositiveNumber(item.amount, item.total, item.lineTotal, item.subtotal);
          const unitPrice = firstPositiveNumber(
            item.price,
            item.rate,
            item.unitPrice,
            item.unit_price,
            item.negotiatedPrice
          );
          const explicitVal = explicitLineAmt > 0 ? explicitLineAmt : qty > 0 && unitPrice > 0 ? qty * unitPrice : 0;
          return { item, qty, explicitVal };
        });

        const orderHeaderRate = firstPositiveNumber(order.price, orderAny.rate);
        const orderTotal = firstPositiveNumber(
          order.totalAmount,
          orderAny.grandTotal,
          orderAny.amount,
          orderAny.subtotal
        );
        const sumExplicit = parsedLines.reduce((s, p) => s + p.explicitVal, 0);
        const unpricedLines = parsedLines.filter((p) => p.explicitVal === 0);
        const remainingTotal = Math.max(0, orderTotal - sumExplicit);
        const unpricedQty = unpricedLines.reduce((s, p) => s + p.qty, 0);

        parsedLines.forEach(({ item, qty, explicitVal }) => {
          const itemId = cleanText(item.itemId || item.item_id || item.finishedItemId || item.finished_item_id);
          const itemObj = itemId ? lookups.items.get(itemId) : undefined;
          const finishedId = cleanText(item.finishedItemId || item.finished_item_id);
          const finishedObj = finishedId ? lookups.items.get(finishedId) : undefined;

          const rawItemName = cleanText(
            item.itemName || item.name || item.item_name || item.productName || itemObj?.name
          );
          const finishedItemName = cleanText(
            item.finishedItemName || item.finished_item_name || finishedObj?.name
          );
          const itemName = rawItemName || finishedItemName;
          const printDesign = cleanText(item.printDesign || item.design || item.designName || order.printDesign);

          const machineId = cleanText(item.machineId || item.machine_id || order.machineId || orderAny.machine_id);
          const machineName = cleanText(
            item.machineName ||
              item.machine_name ||
              (machineId ? lookups.machines.get(machineId)?.name : '') ||
              order.machineName ||
              orderAny.machine_name
          );

          const unitObj = itemObj?.unit_id ? lookups.units.get(String(itemObj.unit_id)) : undefined;
          const unit = cleanText(
            item.unit ||
              item.unitName ||
              item.unit_name ||
              unitObj?.short_name ||
              unitObj?.symbol ||
              unitObj?.name ||
              itemObj?.unit_name ||
              itemObj?.unit
          );

          const matchesSearch =
            !normalizedSearch ||
            clientName.toLowerCase().includes(normalizedSearch) ||
            itemName.toLowerCase().includes(normalizedSearch) ||
            printDesign.toLowerCase().includes(normalizedSearch) ||
            machineName.toLowerCase().includes(normalizedSearch) ||
            orderNumber.toLowerCase().includes(normalizedSearch);

          if (!matchesSearch) return;

          let lineValue = explicitVal;
          if (lineValue === 0 && remainingTotal > 0 && unpricedLines.length > 0) {
            lineValue =
              unpricedQty > 0
                ? (remainingTotal * qty) / unpricedQty
                : remainingTotal / unpricedLines.length;
          } else if (lineValue === 0 && orderHeaderRate > 0 && qty > 0) {
            lineValue = qty * orderHeaderRate;
          }

          const key = opts.groupByClientOnly
            ? `C:${clientId || clientName || order.id}`
            : `${clientId || clientName}-${itemId || itemName}-${printDesign || 'none'}`;

          if (!grouped[key]) {
            grouped[key] = {
              key,
              clientName,
              itemNames: new Set<string>(),
              designNames: new Set<string>(),
              primaryItemName: itemName || '—',
              primaryDesign: printDesign || 'NO DESIGN',
              machines: new Set<string>(),
              orderTypes: new Set<string>(),
              statuses: new Set<string>(),
              orderNumbers: new Set<string>(),
              units: new Set<string>(),
              totalQuantity: 0,
              totalValue: 0,
              orderIds: new Set<string>(),
              lastOrderDate: orderDateIso,
            };
          }

          const bucket = grouped[key];
          if (itemName) bucket.itemNames.add(itemName);
          if (printDesign) bucket.designNames.add(printDesign);
          if (machineName) bucket.machines.add(machineName);
          if (orderNumber) bucket.orderNumbers.add(orderNumber);
          if (unit) bucket.units.add(unit);
          bucket.orderTypes.add(effectiveType);
          if (order.status) bucket.statuses.add(order.status);
          bucket.totalQuantity += qty;
          bucket.totalValue += lineValue;
          bucket.orderIds.add(order.id);
          if (orderDateIso > bucket.lastOrderDate) {
            bucket.lastOrderDate = orderDateIso;
          }
        });
      });

      return Object.values(grouped)
        .map((g) => ({
          key: g.key,
          clientName: g.clientName,
          itemName: opts.groupByClientOnly
            ? Array.from(g.itemNames).join(', ') || '—'
            : g.primaryItemName,
          printDesign: opts.groupByClientOnly
            ? Array.from(g.designNames).join(', ') || 'NO DESIGN'
            : g.primaryDesign,
          machines: Array.from(g.machines),
          orderTypes: Array.from(g.orderTypes),
          statuses: Array.from(g.statuses),
          orderNumbers: Array.from(g.orderNumbers),
          units: Array.from(g.units),
          totalQuantity: g.totalQuantity,
          totalValue: g.totalValue,
          orderCount: g.orderIds.size,
          orderIds: Array.from(g.orderIds),
          lastOrderDate: g.lastOrderDate,
        }))
        .sort((a, b) => b.totalQuantity - a.totalQuantity);
    };
  }, [orders, startDate, endDate, typeFilter, statusFilter, normalizedSearch, lookups]);

  const sortedReport = useMemo(
    () => (isWorkbenchMode ? [] : aggregateRows({ groupByClientOnly: false, applyTypeAndStatus: false })),
    [isWorkbenchMode, aggregateRows]
  );

  const workbenchRows: InternalProductionRow[] = useMemo(
    () => (isWorkbenchMode ? aggregateRows({ groupByClientOnly: uiConfig.groupByClientOnly, applyTypeAndStatus: true }) : []),
    [isWorkbenchMode, aggregateRows, uiConfig.groupByClientOnly]
  );

  const curr = resolveCurrencyDisplaySymbol(settings.baseCurrencySymbol, settings);

  const formatQty = (q: any, unit?: string) => {
    const n = Number(q) || 0;
    if (unit) return `${formatQuantity(n, unit)} ${unit}`;
    return formatNumber(n);
  };

  const formatRowQty = (q: number, units: string[]) =>
    units.length === 1 ? formatQty(q, units[0]) : formatQty(q);

  const formatOrderNumbersCell = (orderNumbers: string[]) => {
    if (!orderNumbers || orderNumbers.length === 0) return '—';
    if (orderNumbers.length <= 4) return orderNumbers.join(', ');
    return `${orderNumbers.slice(0, 4).join(', ')} +${orderNumbers.length - 4}`;
  };

  const formatReportDate = (rawDate: any) => {
    const fnsFmt = DATE_FNS_FORMAT_MAP[settings.dateFormat || 'DD-MM-YYYY'] || 'dd-MM-yyyy';
    return formatOptionalDate(rawDate, fnsFmt, '—');
  };

  const reportSubtitle = [
    `Period: ${formatReportDate(effectiveStartIso)} to ${formatReportDate(effectiveEndIso)}`,
    typeFilter !== 'All' ? `Type: ${typeFilter}` : null,
    statusFilter !== 'All' ? `Status: ${statusFilter}` : null,
    uiConfig.groupByClientOnly ? 'Client Summary' : 'Item & Design Breakdown',
  ].filter(Boolean).join(' | ');

  const classicSubtitle = `Period: ${formatReportDate(effectiveStartIso)} to ${formatReportDate(effectiveEndIso)} | Item & Design Breakdown`;

  const computeTotalsForRows = (rows: InternalProductionRow[]) => {
    const distinctOrders = new Set<string>();
    const allUnits = new Set<string>();
    let totalQty = 0;
    let totalVal = 0;
    let hasOrderNumbers = false;
    rows.forEach((r) => {
      totalQty += r.totalQuantity;
      totalVal += r.totalValue;
      r.orderIds.forEach((oid) => distinctOrders.add(oid));
      r.units.forEach((u) => allUnits.add(u));
      if (r.orderNumbers.length > 0) hasOrderNumbers = true;
    });
    return {
      distinctOrdersCount: distinctOrders.size,
      totalQty,
      totalVal,
      singleUnit: allUnits.size === 1 ? Array.from(allUnits)[0] : undefined,
      hasOrderNumbers,
    };
  };

  const buildOrderReportPrintPayload = (
    rows: InternalProductionRow[],
    subtitle: string,
    opts: {
      showDesign: boolean;
      showMachine: boolean;
      showValue: boolean;
      showTypeStatus: boolean;
    }
  ): { html: string; orientation: 'portrait' | 'landscape' } => {
    const { distinctOrdersCount, totalQty, totalVal, singleUnit, hasOrderNumbers } = computeTotalsForRows(rows);

    const columns: ReportPrintColumn[] = [
      { label: '#', align: 'center', width: '4%' },
      { label: 'Client Name', align: 'left' },
      ...(hasOrderNumbers ? [{ label: 'Order No.', align: 'left' as const, width: '11%' }] : []),
      { label: 'Item / Bag', align: 'left' },
      ...(opts.showDesign ? [{ label: 'Print Design', align: 'left' as const }] : []),
      ...(opts.showMachine ? [{ label: 'Machine', align: 'left' as const, width: '12%' }] : []),
      { label: 'Orders', align: 'center', width: '6%' },
      { label: 'Total Qty', align: 'right', width: '10%' },
      ...(opts.showValue ? [{ label: `Value (${curr})`, align: 'right' as const, width: '11%' }] : []),
      { label: 'Last Order', align: 'center', width: '12%' },
    ];

    const orientation: 'portrait' | 'landscape' = columns.length >= 8 ? 'landscape' : 'portrait';

    const bodyRows: ReportPrintRow[] = rows.map((r, idx) => {
      const cleanClient = displayPrintCell(r.clientName);
      const clientLabel =
        opts.showTypeStatus && r.orderTypes.length > 0 && cleanClient !== '—'
          ? `${cleanClient} (${r.orderTypes.join(', ')})`
          : cleanClient;
      const lastDateText = formatReportDate(r.lastOrderDate);
      const lastOrderLabel =
        opts.showTypeStatus && r.statuses.length > 0
          ? `${lastDateText} · ${r.statuses.join(', ')}`
          : lastDateText;

      return {
        cells: [
          String(idx + 1),
          clientLabel,
          ...(hasOrderNumbers ? [formatOrderNumbersCell(r.orderNumbers)] : []),
          displayPrintCell(r.itemName),
          ...(opts.showDesign ? [displayPrintCell(r.printDesign, ['NO DESIGN'])] : []),
          ...(opts.showMachine ? [r.machines.length > 0 ? r.machines.join(', ') : '—'] : []),
          String(r.orderCount),
          formatRowQty(r.totalQuantity, r.units),
          ...(opts.showValue ? [formatBdAmount(r.totalValue)] : []),
          lastOrderLabel,
        ],
      };
    });

    const totalRow: ReportPrintRow = {
      isTotal: true,
      cells: [
        '',
        'GRAND TOTAL',
        ...(hasOrderNumbers ? [''] : []),
        `${rows.length} Rows`,
        ...(opts.showDesign ? [''] : []),
        ...(opts.showMachine ? [''] : []),
        String(distinctOrdersCount),
        formatQty(totalQty, singleUnit),
        ...(opts.showValue ? [formatBdAmount(totalVal)] : []),
        `${formatReportDate(effectiveStartIso)} to ${formatReportDate(effectiveEndIso)}`,
      ],
    };

    const summaryCards = [
      { label: 'Total Orders', value: String(distinctOrdersCount) },
      { label: 'Total Quantity', value: formatQty(totalQty, singleUnit) },
      ...(opts.showValue ? [{ label: 'Total Value', value: `${curr} ${formatBdAmount(totalVal)}` }] : []),
    ];

    const html = buildReportPrintHtml({
      title: 'Production Analytics Report',
      subtitle,
      settings,
      company,
      orientation,
      summaryCards,
      sections: [
        {
          columns,
          rows: bodyRows.length > 0 ? [...bodyRows, totalRow] : [],
          emptyMessage: 'No production or order records found for the selected period',
        },
      ],
    });

    return { html, orientation };
  };

  const getWorkbenchPrintPayload = () =>
    buildOrderReportPrintPayload(workbenchRows, reportSubtitle, {
      showDesign: uiConfig.showDesignColumn,
      showMachine: uiConfig.showMachineColumn,
      showValue: uiConfig.showFinancialValue,
      showTypeStatus: uiConfig.showOrderTypeAndStatus,
    });

  const getClassicPrintPayload = () =>
    buildOrderReportPrintPayload(sortedReport, classicSubtitle, {
      showDesign: true,
      showMachine: true,
      showValue: true,
      showTypeStatus: false,
    });

  const handleWorkbenchPrint = () => executePrint(getWorkbenchPrintPayload().html);

  const handleWorkbenchPDF = () => {
    const { html, orientation } = getWorkbenchPrintPayload();
    printToPDF({
      title: 'Production Analytics Report',
      subtitle: reportSubtitle,
      fileName: `Production_Report_${effectiveStartIso}_to_${effectiveEndIso}`,
      htmlContent: html,
      settings,
      company,
      orientation,
      fitToOnePageIfClose: true,
    });
  };

  const handleWorkbenchExcel = () => {
    const { distinctOrdersCount, totalQty, totalVal, hasOrderNumbers } = computeTotalsForRows(workbenchRows);
    const headers = [
      '#',
      'Client Name',
      ...(hasOrderNumbers ? ['Order No.'] : []),
      'Item / Bag',
      ...(uiConfig.showDesignColumn ? ['Print Design'] : []),
      ...(uiConfig.showMachineColumn ? ['Machine'] : []),
      ...(uiConfig.showOrderTypeAndStatus ? ['Order Types', 'Statuses'] : []),
      'Orders',
      'Total Qty',
      ...(uiConfig.showFinancialValue ? [`Total Value (${curr})`] : []),
      'Last Order',
    ];
    const valueHeader = `Total Value (${curr})`;

    const rows = workbenchRows.map((r, idx) => {
      const row: Record<string, any> = {
        '#': idx + 1,
        'Client Name': displayPrintCell(r.clientName),
        'Item / Bag': displayPrintCell(r.itemName),
        'Orders': r.orderCount,
        'Total Qty': Number.isInteger(r.totalQuantity) ? r.totalQuantity : Number(r.totalQuantity.toFixed(2)),
        'Last Order': formatReportDate(r.lastOrderDate),
      };
      if (hasOrderNumbers) row['Order No.'] = r.orderNumbers.join(', ') || '—';
      if (uiConfig.showDesignColumn) row['Print Design'] = displayPrintCell(r.printDesign, ['NO DESIGN']);
      if (uiConfig.showMachineColumn) row['Machine'] = r.machines.join(', ') || '—';
      if (uiConfig.showOrderTypeAndStatus) {
        row['Order Types'] = r.orderTypes.join(', ');
        row['Statuses'] = r.statuses.join(', ');
      }
      if (uiConfig.showFinancialValue) row[valueHeader] = Number(r.totalValue.toFixed(2));
      return row;
    });

    const footerRow: Record<string, any> = {
      '#': '',
      'Client Name': 'GRAND TOTAL',
      'Item / Bag': `${workbenchRows.length} Rows`,
      'Orders': distinctOrdersCount,
      'Total Qty': Number.isInteger(totalQty) ? totalQty : Number(totalQty.toFixed(2)),
      'Last Order': `${formatReportDate(effectiveStartIso)} to ${formatReportDate(effectiveEndIso)}`,
    };
    if (hasOrderNumbers) footerRow['Order No.'] = '';
    if (uiConfig.showDesignColumn) footerRow['Print Design'] = '';
    if (uiConfig.showMachineColumn) footerRow['Machine'] = '';
    if (uiConfig.showOrderTypeAndStatus) {
      footerRow['Order Types'] = '';
      footerRow['Statuses'] = '';
    }
    if (uiConfig.showFinancialValue) footerRow[valueHeader] = Number(totalVal.toFixed(2));

    exportStructuredExcel({
      fileName: `Production_Report_${effectiveStartIso}_to_${effectiveEndIso}`,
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
    const { distinctOrdersCount, totalQty, totalVal, singleUnit } = computeTotalsForRows(workbenchRows);
    shareReportViaEmail({
      title: 'Production Analytics Report',
      subtitle: reportSubtitle,
      settings,
      company,
      summaryLines: [
        `Total Orders: ${distinctOrdersCount}`,
        `Total Qty: ${formatQty(totalQty, singleUnit)}`,
        ...(uiConfig.showFinancialValue ? [`Total Value: ${curr} ${formatBdAmount(totalVal)}`] : []),
        '',
        ...workbenchRows.slice(0, 15).map(
          (r) =>
            `- ${displayPrintCell(r.clientName)} | ${displayPrintCell(r.itemName)}${
              uiConfig.showDesignColumn && displayPrintCell(r.printDesign, ['NO DESIGN']) !== '—'
                ? ` (${r.printDesign})`
                : ''
            }: ${formatRowQty(r.totalQuantity, r.units)}`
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

  const handleClassicPrint = () => executePrint(getClassicPrintPayload().html);

  const exportToPDF = () => {
    const { html, orientation } = getClassicPrintPayload();
    printToPDF({
      title: 'Production Analytics Report',
      subtitle: classicSubtitle,
      fileName: `Production_Report_${effectiveStartIso}_to_${effectiveEndIso}`,
      htmlContent: html,
      settings,
      company,
      orientation,
      fitToOnePageIfClose: true,
    });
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
              <p className="text-[10px] text-gray-500 uppercase font-bold">{resolveCompanyLegalIdentity(settings, company).companyName || settings.companyName}</p>
            </div>
          </div>
          <div className="flex w-full md:w-auto justify-end gap-2">
            <button 
              onClick={handleClassicPrint}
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
                      <span className="text-xs font-bold text-foreground uppercase">{displayPrintCell(row.clientName)}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <Package className="w-3 h-3 text-muted-foreground" />
                      <span className="text-[10px] text-muted-foreground uppercase">{displayPrintCell(row.itemName)}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <Printer className="w-3 h-3 text-primary" />
                      <span className="text-[10px] font-bold text-primary uppercase italic">{row.printDesign}</span>
                    </div>
                  </td>
                  <td className="p-4 text-center font-bold text-xs">
                    {formatRowQty(row.totalQuantity, row.units)}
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
