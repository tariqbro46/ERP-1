import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Download, Filter, Package, Printer, Search } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import {
  cn,
  compareInventorySequence,
  formatCurrency,
  formatOptionalDate,
  formatQuantity,
  formatVoucherNo,
  getMovementType,
  parseEntryDate,
} from '../lib/utils';
import { DateInput } from './DateInput';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { printToPDF } from '../utils/pdfExportService';
import {
  buildReportPrintHtml,
  executePrint,
  resolveCurrencyDisplaySymbol,
  type ReportPrintRow,
} from '../utils/printUtils';
import { StockItemReportWorkbench, type StockItemSummaryRow } from './reports/StockItemReportWorkbench';

interface SummaryRowInternal extends StockItemSummaryRow {
  monthYear?: { month: number; year: number };
}

const DATE_FNS_FORMAT_MAP: Record<string, string> = {
  'DD-MM-YYYY': 'dd-MM-yyyy',
  'MM-DD-YYYY': 'MM-dd-yyyy',
  'YYYY-MM-DD': 'yyyy-MM-dd',
  'DD/MM/YYYY': 'dd/MM/yyyy',
  'MM/DD/YYYY': 'MM/dd/yyyy',
  'DD.MM.YYYY': 'dd.MM.yyyy',
};

const resolveItemUnit = (item: any, allUnits: any[]): string => {
  if (!item) return '';
  const unitId = item.unit_id ?? item.unitId;
  const matched =
    unitId !== undefined && unitId !== null && String(unitId).trim() !== ''
      ? (allUnits || []).find((u: any) => String(u?.id ?? '') === String(unitId))
      : undefined;
  const candidates = [
    matched?.short_name,
    matched?.symbol,
    matched?.name,
    item.unit_name,
    item.unitName,
    item.unit,
    item.units?.short_name,
    item.units?.symbol,
    item.units?.name,
  ];
  for (const c of candidates) {
    const s = String(c ?? '').trim();
    if (s && s !== '-' && s !== '—' && !['n/a', 'null', 'undefined'].includes(s.toLowerCase())) {
      return s;
    }
  }
  return '';
};

const formatBdAmount = (amount: number): string =>
  new Intl.NumberFormat('en-BD', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);

export function StockItemReport() {
  const { user, company } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const locationState = location.state as { itemId?: string } | null;
  const { t } = useLanguage();
  const settings = useSettings();

  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [godowns, setGodowns] = useState<any[]>([]);
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [selectedGodown, setSelectedGodown] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [rawItemEntries, setRawItemEntries] = useState<{ itemId: string; entries: any[] }>({ itemId: '', entries: [] });
  const [activeIndex, setActiveIndex] = useState(-1);
  const [openingBalance, setOpeningBalance] = useState(0);
  const [openingValue, setOpeningValue] = useState(0);
  const [closingValue, setClosingValue] = useState(0);
  const [calculatedCurrentStock, setCalculatedCurrentStock] = useState<number | null>(null);
  const [summaryData, setSummaryData] = useState<SummaryRowInternal[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [viewMode, setViewMode] = useState<'summary' | 'transactions'>('summary');
  const [viewType, setViewType] = useState<'monthly' | 'daily'>('monthly');
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_stock_item') === 'true';
    } catch {
      return false;
    }
  });

  const defaultStart = () => new Date(new Date().getFullYear(), new Date().getMonth(), 1).toLocaleDateString('en-CA');
  const defaultEnd = () => new Date().toLocaleDateString('en-CA');

  const [startDate, setStartDate] = useState(() => searchParams.get('from') || defaultStart());
  const [endDate, setEndDate] = useState(() => searchParams.get('to') || defaultEnd());

  useEffect(() => {
    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');
    if (fromParam) setStartDate(fromParam);
    if (toParam) setEndDate(toParam);
  }, [searchParams]);

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_stock_item', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const filteredItems = useMemo(
    () =>
      items.filter(
        (i) =>
          (i.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          (i.part_no || '').toLowerCase().includes(searchTerm.toLowerCase())
      ),
    [items, searchTerm]
  );

  const loadMasterAndSelect = async (forceRefresh = false, preferredItem?: any) => {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const [stockItems, unitsRes, godownsRes, ledgersRes] = await Promise.all([
        erpService.getItems(user.companyId, forceRefresh),
        erpService.getCollection('units', user.companyId, 500, forceRefresh),
        erpService.getGodowns(user.companyId, forceRefresh),
        erpService.getLedgers(user.companyId, forceRefresh),
      ]);
      setItems(stockItems);
      setUnits(unitsRes);
      setGodowns(godownsRes || []);
      setLedgers(ledgersRes || []);

      const forceId = preferredItem?.id || searchParams.get('id') || locationState?.itemId;
      const targetItem = forceId
        ? stockItems.find((i) => String(i.id) === String(forceId)) || stockItems[0]
        : stockItems[0];

      if (targetItem) {
        await handleItemSelect(targetItem, unitsRes, startDate, endDate, ledgersRes, forceRefresh);
      } else {
        setLoading(false);
      }
    } catch (err) {
      console.error('Error fetching stock item report data:', err);
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMasterAndSelect(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.companyId]);

  useEffect(() => {
    if (selectedItem && rawItemEntries.itemId === String(selectedItem.id)) {
      computeStockItemReport(selectedItem, rawItemEntries.entries, startDate, endDate, selectedGodown);
    } else if (selectedItem) {
      handleItemSelect(selectedItem, units, startDate, endDate, ledgers, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate, selectedGodown]);

  const computeStockItemReport = (
    item: any,
    enrichedInvEntries: any[],
    from: string,
    to: string,
    godownId: string
  ) => {
    const effectiveFrom = from <= to ? from : to;
    const effectiveTo = from <= to ? to : from;
    const start = parseEntryDate(effectiveFrom, null);
    const end = parseEntryDate(effectiveTo, null);
    end.setHours(23, 59, 59, 999);

    const godownBalances: Record<string, number> = {};
    (item.opening_godowns || []).forEach((ag: any) => {
      if (ag.godown_id) godownBalances[ag.godown_id] = Number(ag.qty) || 0;
    });
    let runningTotal = Number(item.opening_qty) || 0;

    const sortedHistory = enrichedInvEntries
      .filter((e: any) => String(e.item_id) === String(item.id))
      .sort(compareInventorySequence);

    const fallbackCostRate = Number(item.opening_rate) || Number(item.avg_cost) || 0;
    let openingQty = godownId ? godownBalances[godownId] || 0 : runningTotal;
    let runningCostVal = Math.max(0, openingQty * fallbackCostRate);
    let openingCostVal = runningCostVal;

    sortedHistory.forEach((e: any) => {
      const dateObj = parseEntryDate(e.date, e.v_createdAt || e.created_at);
      if (dateObj >= start) return;

      const qtyVal = Number(e.qty) || 0;
      const freeQty = Number(e.free_qty) || 0;
      const total = qtyVal + freeQty;
      const mType = getMovementType(e);
      const isPhysical = e.is_physical_snapshot === true || String(e.v_type || '').toLowerCase() === 'physical stock';
      const eGodownId = e.godown_id;

      const activeQtyBefore = godownId ? godownBalances[godownId] || 0 : runningTotal;
      const unitCostBefore = activeQtyBefore > 0 ? Math.max(0, runningCostVal) / activeQtyBefore : fallbackCostRate;

      let adj = 0;
      if (isPhysical) {
        if (eGodownId) {
          adj = total - (Number(godownBalances[eGodownId]) || 0);
          godownBalances[eGodownId] = total;
        } else {
          adj = total - runningTotal;
          runningTotal = total;
          Object.keys(godownBalances).forEach((k) => {
            godownBalances[k] = 0;
          });
        }
      } else {
        adj = mType === 'inward' ? total : -total;
        if (eGodownId) {
          godownBalances[eGodownId] = (Number(godownBalances[eGodownId]) || 0) + adj;
        }
      }

      if (!isPhysical || eGodownId) {
        runningTotal += adj;
      }

      const affectsSelectedScope = !godownId || (isPhysical && !eGodownId) || eGodownId === godownId;
      const activeQtyAfter = godownId ? godownBalances[godownId] || 0 : runningTotal;

      if (affectsSelectedScope) {
        const rate = Number(e.rate) || 0;
        const rawAmt = e.amount;
        const hasExplicitAmt =
          rawAmt !== undefined && rawAmt !== null && rawAmt !== '' && Number.isFinite(Number(rawAmt)) && Number(rawAmt) > 0;
        if (isPhysical) {
          const valRate = rate > 0 ? rate : hasExplicitAmt && total > 0 ? Number(rawAmt) / total : unitCostBefore;
          runningCostVal = activeQtyAfter > 0 ? activeQtyAfter * valRate : 0;
        } else if (mType === 'inward') {
          runningCostVal += hasExplicitAmt ? Number(rawAmt) : qtyVal * (rate > 0 ? rate : unitCostBefore);
        } else {
          // Deduct outward at weighted average unit cost so profitable sales never produce negative valuation
          runningCostVal = activeQtyAfter > 0 ? Math.max(0, runningCostVal - total * unitCostBefore) : 0;
        }
      }

      openingQty = activeQtyAfter;
      openingCostVal = runningCostVal;
    });

    setOpeningBalance(openingQty);
    setOpeningValue(openingCostVal);

    const periodEntries = sortedHistory.filter((e: any) => {
      const dateObj = parseEntryDate(e.date, e.v_createdAt || e.created_at);
      const isPhysicalGlobal = (e.is_physical_snapshot === true || String(e.v_type || '').toLowerCase() === 'physical stock') && !e.godown_id;
      return dateObj >= start && dateObj <= end && (!godownId || e.godown_id === godownId || isPhysicalGlobal);
    });

    const applyPeriodEntry = (
      e: any,
      state: {
        activeQty: number;
        costVal: number;
        godownMap: Record<string, number>;
        totalStock: number;
      }
    ) => {
      const qtyVal = Number(e.qty) || 0;
      const freeQty = Number(e.free_qty) || 0;
      const total = qtyVal + freeQty;
      const rate = Number(e.rate) || 0;
      const rawAmt = e.amount;
      const hasExplicitAmt =
        rawAmt !== undefined && rawAmt !== null && rawAmt !== '' && Number.isFinite(Number(rawAmt)) && Number(rawAmt) > 0;
      const billValue =
        hasExplicitAmt && (rate === 0 || Math.abs(Number(rawAmt) - qtyVal * rate) > 0.01)
          ? Number(rawAmt)
          : qtyVal * rate;
      const mType = getMovementType(e);
      const isPhysical = e.is_physical_snapshot === true || String(e.v_type || '').toLowerCase() === 'physical stock';
      const eGodownId = e.godown_id;

      const prevActiveQty = state.activeQty;
      const unitCostBefore = prevActiveQty > 0 ? Math.max(0, state.costVal) / prevActiveQty : fallbackCostRate;

      let adj = 0;
      if (isPhysical) {
        if (eGodownId) {
          adj = total - (Number(state.godownMap[eGodownId]) || 0);
          state.godownMap[eGodownId] = total;
        } else {
          adj = total - state.totalStock;
          state.totalStock = total;
          Object.keys(state.godownMap).forEach((k) => {
            state.godownMap[k] = 0;
          });
        }
      } else {
        adj = mType === 'inward' ? total : -total;
        if (eGodownId) {
          state.godownMap[eGodownId] = (Number(state.godownMap[eGodownId]) || 0) + adj;
        }
      }

      if (!isPhysical || eGodownId) {
        state.totalStock += adj;
      }

      const nextActiveQty = godownId ? state.godownMap[godownId] || 0 : state.totalStock;
      const actualAdj = nextActiveQty - prevActiveQty;

      let inQty = 0;
      let inVal = 0;
      let outQty = 0;
      let outVal = 0;

      if (isPhysical) {
        const valRate = rate > 0 ? rate : unitCostBefore;
        if (actualAdj >= 0) {
          inQty = actualAdj;
          inVal = actualAdj * valRate;
        } else {
          outQty = Math.abs(actualAdj);
          outVal = Math.abs(actualAdj) * valRate;
        }
        state.costVal = nextActiveQty > 0 ? nextActiveQty * valRate : 0;
      } else if (mType === 'inward') {
        inQty = total;
        inVal = billValue;
        state.costVal += hasExplicitAmt ? Number(rawAmt) : qtyVal * (rate > 0 ? rate : unitCostBefore);
      } else {
        outQty = total;
        outVal = billValue;
        state.costVal = nextActiveQty > 0 ? Math.max(0, state.costVal - total * unitCostBefore) : 0;
      }

      state.activeQty = nextActiveQty;
      return { inQty, inVal, outQty, outVal, actualAdj, nextActiveQty, nextCostVal: state.costVal };
    };

    const diffDays = Math.ceil(Math.abs(end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    const summaryRows: SummaryRowInternal[] = [
      {
        label: 'Opening Balance',
        isOpening: true,
        inwardQty: 0,
        inwardValue: 0,
        outwardQty: 0,
        outwardValue: 0,
        closingQty: openingQty,
        closingValue: openingCostVal,
      },
    ];

    const simState = {
      activeQty: openingQty,
      costVal: openingCostVal,
      godownMap: { ...godownBalances },
      totalStock: runningTotal,
    };

    if (diffDays <= 31) {
      setViewType('daily');
      const curr = new Date(start);
      const toYMD = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

      while (curr <= end) {
        const targetDateObj = new Date(curr);
        const targetStr = toYMD(targetDateObj);
        const dayEntries = periodEntries.filter((e: any) => {
          const eDate = parseEntryDate(e.date, e.v_createdAt || e.created_at);
          return (
            eDate.getFullYear() === targetDateObj.getFullYear() &&
            eDate.getMonth() === targetDateObj.getMonth() &&
            eDate.getDate() === targetDateObj.getDate()
          );
        });

        let dayInQty = 0;
        let dayInVal = 0;
        let dayOutQty = 0;
        let dayOutVal = 0;

        for (const e of dayEntries) {
          const res = applyPeriodEntry(e, simState);
          dayInQty += res.inQty;
          dayInVal += res.inVal;
          dayOutQty += res.outQty;
          dayOutVal += res.outVal;
        }

        summaryRows.push({
          label: targetStr,
          inwardQty: dayInQty,
          inwardValue: dayInVal,
          outwardQty: dayOutQty,
          outwardValue: dayOutVal,
          closingQty: simState.activeQty,
          closingValue: simState.costVal,
        });
        curr.setDate(curr.getDate() + 1);
      }
    } else {
      setViewType('monthly');
      const curr = new Date(start);
      curr.setDate(1);

      while (curr <= end) {
        const monthIdx = curr.getMonth();
        const year = curr.getFullYear();

        const mEntries = periodEntries.filter((e: any) => {
          const dateObj = parseEntryDate(e.date, e.v_createdAt || e.created_at);
          return dateObj.getMonth() === monthIdx && dateObj.getFullYear() === year;
        });

        let mInQty = 0;
        let mInVal = 0;
        let mOutQty = 0;
        let mOutVal = 0;

        for (const e of mEntries) {
          const res = applyPeriodEntry(e, simState);
          mInQty += res.inQty;
          mInVal += res.inVal;
          mOutQty += res.outQty;
          mOutVal += res.outVal;
        }

        summaryRows.push({
          label: curr.toLocaleString('default', { month: 'short', year: 'numeric' }),
          monthYear: { month: monthIdx, year },
          inwardQty: mInQty,
          inwardValue: mInVal,
          outwardQty: mOutQty,
          outwardValue: mOutVal,
          closingQty: simState.activeQty,
          closingValue: simState.costVal,
        });
        curr.setMonth(curr.getMonth() + 1);
      }
    }

    setSummaryData(summaryRows);
    setCalculatedCurrentStock(simState.activeQty);
    setClosingValue(simState.costVal);

    const txState = {
      activeQty: openingQty,
      costVal: openingCostVal,
      godownMap: { ...godownBalances },
      totalStock: runningTotal,
    };
    const transactionsWithBalance = periodEntries.map((tx: any) => {
      const res = applyPeriodEntry(tx, txState);
      return {
        ...tx,
        adjustment_qty: res.actualAdj,
        closing_balance: res.nextActiveQty,
        closing_value: res.nextCostVal,
        inward_qty: res.inQty,
        inward_value: res.inVal,
        outward_qty: res.outQty,
        outward_value: res.outVal,
        line_value: res.inVal > 0 ? res.inVal : res.outVal > 0 ? res.outVal : Number(tx.amount) || (Number(tx.qty) || 0) * (Number(tx.rate) || 0),
      };
    });

    setTransactions(transactionsWithBalance);
  };

  async function handleItemSelect(
    item: any,
    allUnits: any[] = units,
    from: string = startDate,
    to: string = endDate,
    allLedgers: any[] = ledgers,
    forceRefresh = false
  ) {
    if (!user?.companyId || !item) return;

    const unitName = resolveItemUnit(item, allUnits);
    const itemWithUnit = { ...item, unitName };
    setSelectedItem(itemWithUnit);
    setActiveIndex(-1);

    if (!forceRefresh && rawItemEntries.itemId === String(item.id)) {
      computeStockItemReport(itemWithUnit, rawItemEntries.entries, from, to, selectedGodown);
      return;
    }

    setLoading(true);

    try {
      const allInvEntries = await erpService.getItemInventoryEntries(user.companyId, item.id, forceRefresh);
      const uniqueVoucherIds = Array.from(new Set(allInvEntries.map((e: any) => e.voucher_id).filter(Boolean)));
      const voucherMap = await erpService.getVouchersByIds(user.companyId, uniqueVoucherIds);

      // Inspect cached vouchers snapshot only (zero extra Firestore reads)
      const existingEntryIds = new Set(allInvEntries.map((e: any) => e.id).filter(Boolean));
      const existingPairs = new Set(allInvEntries.map((e: any) => `${e.voucher_id}_${e.item_id}`));
      const cachedVouchers = erpService.getCachedCollectionSnapshot('vouchers', user.companyId) || [];
      cachedVouchers.forEach((v: any) => {
        const embedded = v.inventory || v.inventory_entries;
        if (Array.isArray(embedded)) {
          embedded.forEach((invItem: any, idx: number) => {
            if (String(invItem.item_id) === String(item.id)) {
              const pairKey = `${v.id}_${invItem.item_id}`;
              const pseudoId = invItem.id || `inv_${v.id}_${idx}`;
              if (!existingEntryIds.has(pseudoId) && !existingPairs.has(pairKey)) {
                allInvEntries.push({
                  ...invItem,
                  id: pseudoId,
                  voucher_id: v.id,
                  v_type: invItem.v_type || v.v_type || '',
                  date: invItem.date || v.v_date || '',
                  created_at: invItem.created_at || v.created_at,
                });
                voucherMap[v.id] = voucherMap[v.id] || v;
                existingPairs.add(pairKey);
                existingEntryIds.add(pseudoId);
              }
            }
          });
        }
      });

      const currentLedgersList = allLedgers && allLedgers.length > 0 ? allLedgers : ledgers;

      const enrichedInvEntries = allInvEntries.map((e: any) => {
        const v = voucherMap[e.voucher_id] || {};
        const vType = (v.v_type || e.v_type || '').toString();
        const voucherId = e.voucher_id || v.id;

        const movementData = {
          ...e,
          v_type: vType,
          m_type: e.m_type || e.movement_type || e.entry_type || v.m_type || v.movement_type || '',
        };
        const resolvedMType = getMovementType(movementData);

        let partyName = v.party_ledger_name || v.particulars || e.party_name || v.ledger_name || '';
        if (!partyName && v.party_ledger_id) {
          const l = currentLedgersList.find((ledger: any) => String(ledger.id) === String(v.party_ledger_id));
          if (l) partyName = l.name;
        }
        if (!partyName) {
          const vLines: any[] = Array.isArray(v.voucher_entries)
            ? v.voucher_entries
            : Array.isArray(v.entries)
              ? v.entries
              : [];
          const candidateLine = vLines.find((line: any) => {
            const name = String(
              line?.ledger_name ||
                currentLedgersList.find((ledger: any) => String(ledger.id) === String(line?.ledger_id))?.name ||
                ''
            ).trim();
            if (!name) return false;
            const lower = name.toLowerCase();
            return !lower.includes('sales') && !lower.includes('purchase') && !lower.includes('stock');
          });
          if (candidateLine) {
            partyName =
              candidateLine.ledger_name ||
              currentLedgersList.find((ledger: any) => String(ledger.id) === String(candidateLine.ledger_id))?.name ||
              '';
          }
        }
        if (!partyName) {
          partyName = resolvedMType === 'inward' ? t('invWb.supplierAccount') : t('invWb.customerAccount');
        }

        return {
          ...e,
          v_id: voucherId,
          voucher_id: voucherId,
          v_type: vType || (resolvedMType === 'inward' ? 'Purchase' : 'Sales'),
          date: e.date || v.v_date || '',
          m_type: resolvedMType,
          v_no: v.v_no || v.voucher_no || v.ref_no || v.reference_no || e.v_no || '-',
          v_serial_no: v.serial_no || v.auto_serial_no || e.serial_no || 0,
          party_name: partyName,
          v_createdAt: v.createdAt || v.created_at || e.created_at || null,
        };
      });

      setRawItemEntries({ itemId: String(item.id), entries: enrichedInvEntries });
      computeStockItemReport(itemWithUnit, enrichedInvEntries, from, to, selectedGodown);
      } catch (err) {
      console.error('Error calculating stock item summary:', err);
    } finally {
      setLoading(false);
    }
  }

  const formatQty = (qty: number) => {
    if (Math.abs(qty) < 0.0001) return '-';
    return formatQuantity(qty, selectedItem?.unitName || '');
  };

  const safeFormatStockDate = (value: any): string => {
    const fnsFmt = DATE_FNS_FORMAT_MAP[settings.dateFormat || 'DD-MM-YYYY'] || 'dd-MM-yyyy';
    return formatOptionalDate(value, fnsFmt, '—');
  };

  const buildPrintDocument = () => {
    if (!selectedItem) return '';
    const unit = resolveItemUnit(selectedItem, units);
    const curr = resolveCurrencyDisplaySymbol(settings.baseCurrencySymbol, settings);
    const effectiveFrom = startDate && endDate && startDate > endDate ? endDate : startDate;
    const effectiveTo = startDate && endDate && startDate > endDate ? startDate : endDate;
    const godownName = selectedGodown
      ? godowns.find((g) => String(g.id) === String(selectedGodown))?.name || t('invWb.allGodowns')
      : t('invWb.allGodowns');
    const itemLabel = selectedItem.part_no
      ? `${selectedItem.name} (${selectedItem.part_no})`
      : selectedItem.name;
    const periodSubtitle = `${itemLabel} | ${godownName} | ${safeFormatStockDate(effectiveFrom)} ${t('common.to')} ${safeFormatStockDate(effectiveTo)}`;

    const withUnit = (qty: number) => {
      const safe = Math.abs(qty) < 0.0001 ? 0 : qty;
      return unit ? `${formatQuantity(safe, unit)} ${unit}` : formatQuantity(safe, '');
    };
    const fmtQtyBal = (qty: number) => formatQuantity(Math.abs(qty) < 0.0001 ? 0 : qty, unit);
    const fmtQtyMove = (qty: number) => (Math.abs(qty) < 0.0001 ? '—' : formatQuantity(qty, unit));
    const fmtCurrVal = (val: number) => `${curr} ${formatBdAmount(val)}`;
    const colWithUnit = (label: string) => (unit ? `${label} (${unit})` : label);

    if (viewMode === 'summary') {
      const colLabel = viewType === 'daily' ? t('common.date') : t('stockItem.month');
      const nonOp = summaryData.filter((r) => !r.isOpening);
      const totalInQ = nonOp.reduce((s, r) => s + r.inwardQty, 0);
      const totalInV = nonOp.reduce((s, r) => s + r.inwardValue, 0);
      const totalOutQ = nonOp.reduce((s, r) => s + r.outwardQty, 0);
      const totalOutV = nonOp.reduce((s, r) => s + r.outwardValue, 0);
      const finalClQ = summaryData.length > 0 ? summaryData[summaryData.length - 1].closingQty : openingBalance;
      const finalClV = summaryData.length > 0 ? summaryData[summaryData.length - 1].closingValue : openingValue;

      const summaryRows: ReportPrintRow[] = [
        ...summaryData.map((r) =>
          r.isOpening
            ? {
                isOpening: true,
                cells: [
                  t('invWb.openingBalance'),
                  '—',
                  '—',
                  '—',
                  '—',
                  fmtQtyBal(openingBalance),
                  formatBdAmount(openingValue),
                ],
              }
            : {
                cells: [
                  viewType === 'daily' ? safeFormatStockDate(r.label) : r.label,
                  fmtQtyMove(r.inwardQty),
                  Math.abs(r.inwardValue) > 0.0001 ? formatBdAmount(r.inwardValue) : '—',
                  fmtQtyMove(r.outwardQty),
                  Math.abs(r.outwardValue) > 0.0001 ? formatBdAmount(r.outwardValue) : '—',
                  fmtQtyBal(r.closingQty),
                  formatBdAmount(r.closingValue),
                ],
              }
        ),
        {
          isTotal: true,
          cells: [
            t('common.total'),
            fmtQtyBal(totalInQ),
            formatBdAmount(totalInV),
            fmtQtyBal(totalOutQ),
            formatBdAmount(totalOutV),
            fmtQtyBal(finalClQ),
            formatBdAmount(finalClV),
          ],
        },
      ];

      return buildReportPrintHtml({
        title: t('stockItem.title'),
        subtitle: periodSubtitle,
        settings,
        company,
        orientation: 'landscape',
        summaryCards: [
          { label: t('invWb.openingBalance'), value: withUnit(openingBalance), subValue: fmtCurrVal(openingValue) },
          { label: t('stockItem.inward'), value: withUnit(totalInQ), subValue: fmtCurrVal(totalInV) },
          { label: t('stockItem.outward'), value: withUnit(totalOutQ), subValue: fmtCurrVal(totalOutV) },
          { label: t('invWb.closing'), value: withUnit(finalClQ), subValue: fmtCurrVal(finalClV) },
        ],
        sections: [
          {
            columns: [
              { label: colLabel, align: 'left', width: '16%' },
              { label: colWithUnit(t('stockItem.inward')), align: 'right', width: '12%' },
              { label: `${t('stockItem.inward')} ${t('stockItem.val')} (${curr})`, align: 'right', width: '16%' },
              { label: colWithUnit(t('stockItem.outward')), align: 'right', width: '12%' },
              { label: `${t('stockItem.outward')} ${t('stockItem.val')} (${curr})`, align: 'right', width: '16%' },
              { label: colWithUnit(t('invWb.closing')), align: 'right', width: '12%' },
              { label: `${t('invWb.closing')} ${t('stockItem.val')} (${curr})`, align: 'right', width: '16%' },
            ],
            rows: summaryRows,
          },
        ],
      });
    }

    const txTotalInQ = transactions.reduce((s, tx) => s + (Number(tx.inward_qty) || 0), 0);
    const txTotalInV = transactions.reduce((s, tx) => s + (Number(tx.inward_value) || 0), 0);
    const txTotalOutQ = transactions.reduce((s, tx) => s + (Number(tx.outward_qty) || 0), 0);
    const txTotalOutV = transactions.reduce((s, tx) => s + (Number(tx.outward_value) || 0), 0);
    const txFinalClQ = transactions.length > 0 ? Number(transactions[transactions.length - 1].closing_balance) || 0 : openingBalance;
    const txFinalClV = transactions.length > 0 ? Number(transactions[transactions.length - 1].closing_value) || 0 : openingValue;

    const txRows: ReportPrintRow[] = [
      {
        isOpening: true,
        cells: [
          safeFormatStockDate(effectiveFrom),
          t('invWb.openingBalance'),
          '—',
          '—',
          '—',
          '—',
          '—',
          '—',
          fmtQtyBal(openingBalance),
          formatBdAmount(openingValue),
        ],
      },
      ...(transactions.length > 0
        ? transactions.map((tx) => {
            const cleanVNo = formatVoucherNo(tx.v_no);
            const rawSerial = tx.v_serial_no ?? tx.serial_no ?? tx.auto_serial_no ?? '';
            const serialStr =
              rawSerial !== undefined && rawSerial !== null && String(rawSerial).trim() !== '' && String(rawSerial).trim() !== '0'
                ? String(rawSerial).trim()
                : '';
            const vNoDisplay =
              cleanVNo !== '-'
                ? serialStr && serialStr !== cleanVNo
                  ? `${cleanVNo} / ${serialStr}`
                  : cleanVNo
                : serialStr || '—';
            const inQty = Number(tx.inward_qty) || 0;
            const outQty = Number(tx.outward_qty) || 0;
            const rateVal = Number(tx.rate) || 0;
            const amtVal = Number(tx.line_value ?? (Number(tx.qty) || 0) * rateVal) || 0;

            return {
              cells: [
                safeFormatStockDate(tx.date || tx.v_createdAt || tx.created_at),
                tx.party_name || '—',
                tx.v_type || '—',
                vNoDisplay,
                fmtQtyMove(inQty),
                fmtQtyMove(outQty),
                rateVal > 0 ? formatBdAmount(rateVal) : '—',
                amtVal > 0 ? formatBdAmount(amtVal) : '—',
                fmtQtyBal(Number(tx.closing_balance) || 0),
                formatBdAmount(Number(tx.closing_value) || 0),
              ],
            };
          })
        : [
            {
              cells: ['', 'No stock movements recorded in the selected period', '', '', '', '', '', '', '', ''],
            },
          ]),
      {
        isTotal: true,
        cells: [
          '',
          t('common.total'),
          '',
          '',
          fmtQtyBal(txTotalInQ),
          fmtQtyBal(txTotalOutQ),
          '',
          '',
          fmtQtyBal(txFinalClQ),
          formatBdAmount(txFinalClV),
        ],
      },
    ];

    return buildReportPrintHtml({
      title: `${t('stockItem.title')} (${t('invWb.transactionsTab')})`,
      subtitle: periodSubtitle,
      settings,
      company,
      orientation: 'landscape',
      summaryCards: [
        { label: t('invWb.openingBalance'), value: withUnit(openingBalance), subValue: fmtCurrVal(openingValue) },
        { label: t('stockItem.inward'), value: withUnit(txTotalInQ), subValue: fmtCurrVal(txTotalInV) },
        { label: t('stockItem.outward'), value: withUnit(txTotalOutQ), subValue: fmtCurrVal(txTotalOutV) },
        { label: t('invWb.closing'), value: withUnit(txFinalClQ), subValue: fmtCurrVal(txFinalClV) },
      ],
      sections: [
        {
          columns: [
            { label: t('common.date'), align: 'left', width: '9%' },
            { label: t('common.particulars'), align: 'left', width: '21%' },
            { label: t('common.type'), align: 'center', width: '9%' },
            { label: t('invWb.vchNo'), align: 'center', width: '9%' },
            { label: colWithUnit(t('stockItem.inward')), align: 'right', width: '8%' },
            { label: colWithUnit(t('stockItem.outward')), align: 'right', width: '8%' },
            { label: `${t('invWb.rate')} (${curr})`, align: 'right', width: '8%' },
            { label: `${t('common.amount')} (${curr})`, align: 'right', width: '10%' },
            { label: colWithUnit(t('invWb.closing')), align: 'right', width: '8%' },
            { label: `${t('invWb.closing')} ${t('stockItem.val')} (${curr})`, align: 'right', width: '10%' },
          ],
          rows: txRows,
        },
      ],
    });
  };

  const handlePrint = () => {
    const html = buildPrintDocument();
    if (html) executePrint(html);
  };

  const handleDownloadPDF = () => {
    if (!selectedItem) return;
    const html = buildPrintDocument();
    if (!html) return;
    const safeItemSlug = String(selectedItem.name || 'Item').replace(/\s+/g, '_');
    const effectiveFrom = startDate && endDate && startDate > endDate ? endDate : startDate;
    const effectiveTo = startDate && endDate && startDate > endDate ? startDate : endDate;
    printToPDF({
      title: `${t('stockItem.title')} - ${selectedItem.name}`,
      subtitle: `${safeFormatStockDate(effectiveFrom)} ${t('common.to')} ${safeFormatStockDate(effectiveTo)}`,
      fileName: `Stock_Item_${safeItemSlug}_${viewMode}_${effectiveFrom}_to_${effectiveTo}`,
      htmlContent: html,
      settings,
      company,
      orientation: 'landscape',
      fitToOnePageIfClose: true,
    });
  };

  const handleDownloadExcel = () => {
    if (!selectedItem) return;
    const unit = resolveItemUnit(selectedItem, units);
    const colWithUnit = (label: string) => (unit ? `${label} (${unit})` : label);
    const effectiveFrom = startDate && endDate && startDate > endDate ? endDate : startDate;
    const effectiveTo = startDate && endDate && startDate > endDate ? startDate : endDate;
    const subtitle = `${selectedItem.name} (${safeFormatStockDate(effectiveFrom)} to ${safeFormatStockDate(effectiveTo)})`;

    if (viewMode === 'summary') {
      const label = viewType === 'daily' ? t('common.date') : t('stockItem.month');
      const nonOp = summaryData.filter((r) => !r.isOpening);
      exportStructuredExcel({
        fileName: `Stock_Item_${selectedItem.name}_Summary`,
        sheetName: 'Summary',
        title: `${t('stockItem.title')} - ${selectedItem.name}`,
        subtitle,
        headers: [label, colWithUnit('Inward'), 'Inward Value', colWithUnit('Outward'), 'Outward Value', colWithUnit('Closing'), 'Closing Value'],
        rows: summaryData.map((r) =>
          r.isOpening
            ? [t('invWb.openingBalance'), 0, 0, 0, 0, Number(openingBalance.toFixed(2)), Number(openingValue.toFixed(2))]
            : [
                viewType === 'daily' ? safeFormatStockDate(r.label) : r.label,
                Number(r.inwardQty.toFixed(2)),
                Number(r.inwardValue.toFixed(2)),
                Number(r.outwardQty.toFixed(2)),
                Number(r.outwardValue.toFixed(2)),
                Number(r.closingQty.toFixed(2)),
                Number(r.closingValue.toFixed(2)),
              ]
        ),
        footerRow: [
          t('common.total'),
          Number(nonOp.reduce((s, r) => s + r.inwardQty, 0).toFixed(2)),
          Number(nonOp.reduce((s, r) => s + r.inwardValue, 0).toFixed(2)),
          Number(nonOp.reduce((s, r) => s + r.outwardQty, 0).toFixed(2)),
          Number(nonOp.reduce((s, r) => s + r.outwardValue, 0).toFixed(2)),
          Number((summaryData[summaryData.length - 1]?.closingQty ?? openingBalance).toFixed(2)),
          Number((summaryData[summaryData.length - 1]?.closingValue ?? openingValue).toFixed(2)),
        ],
        settings,
        company,
      });
    } else {
      exportStructuredExcel({
        fileName: `Stock_Item_${selectedItem.name}_Transactions`,
        sheetName: 'Transactions',
        title: `${t('stockItem.title')} - ${selectedItem.name}`,
        subtitle,
        headers: ['Date', 'Particulars', 'Type', 'Vch No', colWithUnit('Inward'), colWithUnit('Outward'), 'Rate', 'Amount', colWithUnit('Closing'), 'Closing Value'],
        rows: [
          [safeFormatStockDate(effectiveFrom), t('invWb.openingBalance'), '', '', 0, 0, '', '', Number(openingBalance.toFixed(2)), Number(openingValue.toFixed(2))],
          ...transactions.map((tx) => [
            safeFormatStockDate(tx.date || tx.v_createdAt || tx.created_at),
            tx.party_name || '',
            tx.v_type || '',
            formatVoucherNo(tx.v_no),
            Number((Number(tx.inward_qty) || 0).toFixed(2)),
            Number((Number(tx.outward_qty) || 0).toFixed(2)),
            Number((Number(tx.rate) || 0).toFixed(2)),
            Number((Number(tx.line_value ?? (Number(tx.qty) || 0) * (Number(tx.rate) || 0)) || 0).toFixed(2)),
            Number((Number(tx.closing_balance) || 0).toFixed(2)),
            Number((Number(tx.closing_value) || 0).toFixed(2)),
          ]),
        ],
        settings,
        company,
      });
    }
  };

  const handleEmailReport = () => {
    if (!selectedItem) return;
    const unit = resolveItemUnit(selectedItem, units);
    const curr = resolveCurrencyDisplaySymbol(settings.baseCurrencySymbol, settings);
    const withUnit = (qty: number) => (unit ? `${formatQuantity(qty, unit)} ${unit}` : formatQuantity(qty, ''));
    const effStock = calculatedCurrentStock !== null ? calculatedCurrentStock : Number(selectedItem.current_stock || 0);
    shareReportViaEmail({
      title: `${t('stockItem.title')} - ${selectedItem.name}`,
      subtitle: `${safeFormatStockDate(startDate)} ${t('common.to')} ${safeFormatStockDate(endDate)}`,
      summaryLines: [
        `${t('invWb.openingBalance')}: ${withUnit(openingBalance)} (${curr} ${formatBdAmount(openingValue)})`,
        `${t('stockItem.currentStock')} ${withUnit(effStock)}`,
        `${t('invWb.stockValue')}: ${curr} ${formatBdAmount(closingValue)}`,
      ],
      settings,
      company,
    });
  };

  const handleSummaryDrillDown = (row: SummaryRowInternal) => {
    if (row.isOpening) return;
    if (viewType === 'monthly' && row.monthYear) {
      const { year, month } = row.monthYear;
      const firstDay = new Date(year, month, 1).toLocaleDateString('en-CA');
      const lastDay = new Date(year, month + 1, 0).toLocaleDateString('en-CA');
      setStartDate(firstDay);
      setEndDate(lastDay);
    } else if (viewType === 'daily') {
      setStartDate(row.label);
      setEndDate(row.label);
    }
    setViewMode('transactions');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (filteredItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1 >= filteredItems.length ? 0 : prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 < 0 ? filteredItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && activeIndex < filteredItems.length) {
      e.preventDefault();
      handleItemSelect(filteredItems[activeIndex]);
    }
  };

  if (isWorkbenchMode) {
    return (
      <StockItemReportWorkbench
        loading={loading}
        items={items}
        filteredItems={filteredItems}
        selectedItem={selectedItem}
        onSelectItem={(item) => handleItemSelect(item)}
        godowns={godowns}
        selectedGodown={selectedGodown}
        onSelectGodown={setSelectedGodown}
        startDate={startDate}
        endDate={endDate}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        viewType={viewType}
        summaryData={summaryData}
        transactions={transactions}
        openingBalance={openingBalance}
        openingValue={openingValue}
        calculatedCurrentStock={calculatedCurrentStock}
        closingValue={closingValue}
        dateFormat={settings.dateFormat}
        stripeView={stripeView}
        onToggleStripeView={toggleStripeView}
        onRefresh={() => loadMasterAndSelect(true, selectedItem)}
        onResetFilters={() => {
          setSelectedGodown('');
          setSearchTerm('');
          setStartDate(defaultStart());
          setEndDate(defaultEnd());
        }}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
        onSummaryRowDrillDown={handleSummaryDrillDown}
        onOpenVoucher={(voucherId) => navigate(`/vouchers/view/${voucherId}`)}
      />
    );
  }

  if (loading && !selectedItem) {
    return <SkeletonLoader type="table" />;
  }

  return (
    <div className="flex flex-col h-screen bg-background font-mono transition-colors overflow-hidden">
      {/* Fixed Header Section */}
      <div className="flex-none bg-background border-b border-border shadow-sm px-6 py-4 space-y-4 z-30">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate(-1)} className="p-2 hover:bg-muted rounded-full transition-colors cursor-pointer">
            <ArrowLeft className="w-5 h-5 text-foreground" />
          </button>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 w-full">
            <div className="flex flex-col">
              <h1 className="text-xl font-bold text-foreground uppercase tracking-tighter">{t('stockItem.title')}</h1>
              <div className="flex items-center gap-1 mt-1 font-bold">
                <button
                  onClick={() => setViewMode('summary')}
                  className={cn(
                    'px-3 py-1 text-[10px] uppercase tracking-wider rounded-sm transition-all border border-transparent cursor-pointer',
                    viewMode === 'summary' ? 'bg-primary text-primary-foreground border-primary' : 'text-muted-foreground hover:bg-muted border-border'
                  )}
                >
                  {t('invWb.summaryTab')}
                </button>
                <button
                  onClick={() => setViewMode('transactions')}
                  className={cn(
                    'px-3 py-1 text-[10px] uppercase tracking-wider rounded-sm transition-all border border-transparent cursor-pointer',
                    viewMode === 'transactions' ? 'bg-primary text-primary-foreground border-primary' : 'text-muted-foreground hover:bg-muted border-border'
                  )}
                >
                  {t('invWb.transactionsTab')}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 bg-muted/50 border border-border rounded-sm px-3 py-1.5 focus-within:border-foreground transition-colors">
                <Filter className="w-3.5 h-3.5 text-muted-foreground" />
                <select
                  value={selectedGodown}
                  onChange={(e) => setSelectedGodown(e.target.value)}
                  className="bg-transparent border-none text-[10px] font-bold text-foreground uppercase tracking-widest outline-none focus:ring-0"
                >
                  <option value="">{t('invWb.allGodowns')}</option>
                  {godowns.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2 bg-muted/50 border border-border rounded-sm px-3 py-1.5 focus-within:border-foreground transition-colors">
                <DateInput value={startDate} onChange={setStartDate} className="w-28 py-0.5 text-[10px] border-0 bg-transparent shadow-none" />
                <span className="text-muted-foreground font-bold uppercase text-[9px] px-1 italic">{t('common.to')}</span>
                <DateInput value={endDate} onChange={setEndDate} className="w-28 py-0.5 text-[10px] border-0 bg-transparent shadow-none" />
              </div>
              <div className="flex items-center gap-2 border-l border-border pl-3 font-bold">
                <button onClick={handlePrint} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-sm transition-all cursor-pointer" title={t('wb.print')}>
                  <Printer className="w-4 h-4" />
                </button>
                <button onClick={handleDownloadPDF} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-sm transition-all cursor-pointer" title={t('common.pdf')}>
                  <Download className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Content Section */}
      <div className="flex-1 overflow-hidden">
        <div className="h-full p-6 grid grid-cols-1 lg:grid-cols-4 gap-8">
          <div className="lg:col-span-1 flex flex-col min-h-0">
            <div className="bg-card rounded-xl border border-border shadow-sm flex flex-col flex-1 overflow-hidden">
              <div className="p-4 border-b border-border bg-muted/60">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder={t('stockItem.filterPlaceholder')}
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setActiveIndex(-1);
                    }}
                    onKeyDown={handleKeyDown}
                    className="pl-10 pr-4 py-2 text-sm bg-background text-foreground border border-border rounded-lg w-full focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-border/50 font-medium no-scrollbar">
                {filteredItems.map((item, idx) => (
                  <button
                    key={item.id}
                    onClick={() => handleItemSelect(item)}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={cn(
                      'w-full px-4 py-3 text-left transition-colors capitalize cursor-pointer text-foreground',
                      selectedItem?.id === item.id || activeIndex === idx
                        ? 'bg-primary/10 border-l-4 border-primary text-primary font-semibold'
                        : 'hover:bg-muted/50'
                    )}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-3 flex flex-col min-h-0">
            {selectedItem ? (
              <div className="bg-card rounded-xl border border-border shadow-sm flex flex-col flex-1 overflow-hidden">
                <div className="px-6 py-4 border-b border-border bg-muted/60 flex items-center justify-between flex-none">
                  <div className="flex items-center gap-2">
                    <Package className="w-5 h-5 text-primary" />
                    <span className="font-bold text-foreground capitalize">{selectedItem.name}</span>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {t('stockItem.currentStock')}{' '}
                    <span
                      className={cn(
                        'font-bold font-mono',
                        (calculatedCurrentStock !== null ? calculatedCurrentStock : Number(selectedItem.current_stock || 0)) < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-primary'
                      )}
                    >
                      {formatQty(calculatedCurrentStock !== null ? calculatedCurrentStock : Number(selectedItem.current_stock || 0))}{' '}
                      {selectedItem.unitName}
                    </span>
                  </div>
                </div>

                <div id="stock-item-report-table" className="flex-1 overflow-x-auto print:p-8 overflow-y-auto no-scrollbar">
                  {viewMode === 'summary' ? (
                    <table className="w-full min-h-full text-left border-collapse">
                      <thead>
                        <tr className="bg-muted border-b border-border text-[10px] uppercase font-bold tracking-widest text-muted-foreground sticky top-0 z-10 h-10">
                          <th rowSpan={2} className="px-6 py-0 border-r border-border bg-muted align-middle">
                            {viewType === 'daily' ? t('common.date') : t('stockItem.month')}
                          </th>
                          <th colSpan={2} className="px-6 py-1 text-center border-b border-border bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 align-middle">
                            {t('stockItem.inward')} ({selectedItem.unitName})
                          </th>
                          <th colSpan={2} className="px-6 py-1 text-center border-b border-border bg-rose-500/15 text-rose-700 dark:text-rose-300 align-middle">
                            {t('stockItem.outward')} ({selectedItem.unitName})
                          </th>
                          <th rowSpan={2} className="px-6 py-0 text-right bg-muted align-middle">
                            {t('invWb.closing')} ({selectedItem.unitName})
                          </th>
                        </tr>
                        <tr className="bg-muted border-b border-border text-[10px] uppercase font-bold tracking-widest text-muted-foreground sticky top-[40px] z-10 h-10">
                          <th className="px-6 py-0 text-right bg-emerald-500/10 align-middle">{t('stockItem.qty')}</th>
                          <th className="px-6 py-0 text-right border-r border-border bg-emerald-500/10 align-middle">{t('stockItem.val')}</th>
                          <th className="px-6 py-0 text-right bg-rose-500/10 align-middle">{t('stockItem.qty')}</th>
                          <th className="px-6 py-0 text-right bg-rose-500/10 align-middle">{t('stockItem.val')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {summaryData.map((row, idx) =>
                          row.isOpening ? (
                            <tr key={`op-${idx}`} className="bg-muted/40 italic">
                              <td className="px-6 py-3 font-medium text-muted-foreground border-r border-border/50 align-middle">
                                {t('invWb.openingBalance')}
                              </td>
                              <td className="px-6 py-3 text-right align-middle">-</td>
                              <td className="px-6 py-3 text-right border-r border-border/50 align-middle">-</td>
                              <td className="px-6 py-3 text-right align-middle">-</td>
                              <td className="px-6 py-3 text-right align-middle">-</td>
                              <td className="px-6 py-3 text-right font-bold text-muted-foreground align-middle">
                                {formatQty(openingBalance)}
                              </td>
                            </tr>
                          ) : (
                            <tr
                              key={idx}
                              className="hover:bg-primary/5 transition-colors cursor-pointer group"
                              onClick={() => handleSummaryDrillDown(row)}
                            >
                              <td className="px-6 py-3 font-medium text-foreground border-r border-border/50 group-hover:text-primary transition-colors align-middle">
                                {viewType === 'daily' ? formatReportDate(row.label, settings.dateFormat) : row.label}
                              </td>
                              <td className="px-6 py-3 text-right text-emerald-600 dark:text-emerald-400 align-middle">
                                {formatQty(row.inwardQty)}
                              </td>
                              <td className="px-6 py-3 text-right text-emerald-700 dark:text-emerald-300 border-r border-border/50 align-middle">
                                {row.inwardValue > 0 ? formatCurrency(row.inwardValue) : '-'}
                              </td>
                              <td className="px-6 py-3 text-right text-rose-600 dark:text-rose-400 align-middle">
                                {formatQty(row.outwardQty)}
                              </td>
                              <td className="px-6 py-3 text-right text-rose-700 dark:text-rose-300 align-middle">
                                {row.outwardValue > 0 ? formatCurrency(row.outwardValue) : '-'}
                              </td>
                              <td className="px-6 py-3 text-right font-bold text-primary align-middle">
                                {formatQty(row.closingQty)}
                              </td>
                            </tr>
                          )
                        )}
                        <tr className="h-full border-none pointer-events-none">
                          <td colSpan={6} className="p-0 border-none bg-transparent" />
                        </tr>
                      </tbody>
                      <tfoot className="bg-muted font-bold border-t border-border sticky bottom-0">
                        <tr>
                          <td className="px-6 py-4 border-r border-border/50 uppercase text-[10px] align-middle">{t('common.total')}</td>
                          <td className="px-6 py-4 text-right align-middle">
                            {formatQty(summaryData.filter((m) => !m.isOpening).reduce((sum, m) => sum + m.inwardQty, 0))}
                          </td>
                          <td className="px-6 py-4 text-right border-r border-border/50 align-middle">
                            {formatCurrency(summaryData.filter((m) => !m.isOpening).reduce((sum, m) => sum + m.inwardValue, 0))}
                          </td>
                          <td className="px-6 py-4 text-right align-middle">
                            {formatQty(summaryData.filter((m) => !m.isOpening).reduce((sum, m) => sum + m.outwardQty, 0))}
                          </td>
                          <td className="px-6 py-4 text-right align-middle">
                            {formatCurrency(summaryData.filter((m) => !m.isOpening).reduce((sum, m) => sum + m.outwardValue, 0))}
                          </td>
                          <td className="px-6 py-4 text-right text-primary align-middle">
                            {formatQty(summaryData.length > 0 ? summaryData[summaryData.length - 1].closingQty : openingBalance)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  ) : (
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-muted border-b border-border text-[10px] uppercase font-bold tracking-widest text-muted-foreground sticky top-0 z-10 h-10">
                          <th className="px-6 py-2 align-middle">{t('common.date')}</th>
                          <th className="px-6 py-2 align-middle">{t('common.type')}</th>
                          <th className="px-6 py-2 align-middle">{t('invWb.vchNo')}</th>
                          <th className="px-6 py-2 align-middle">{t('common.particulars')}</th>
                          <th className="px-6 py-2 text-right align-middle">{t('stockItem.qty')} ({selectedItem.unitName})</th>
                          <th className="px-6 py-2 text-right align-middle">{t('invWb.rate')}</th>
                          <th className="px-6 py-2 text-right align-middle">{t('common.amount')}</th>
                          <th className="px-6 py-2 text-right border-l border-border align-middle">{t('invWb.closing')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {transactions.length > 0 ? (
                          <>
                            <tr className="bg-muted/40 italic border-b border-border/50">
                              <td className="px-6 py-3 text-sm text-muted-foreground font-medium align-middle">{t('invWb.openingBalance')}</td>
                              <td colSpan={3} className="align-middle" />
                              <td className="px-6 py-3 text-sm text-right font-bold text-muted-foreground italic align-middle">
                                {formatQty(openingBalance)}
                              </td>
                              <td className="align-middle" />
                              <td className="px-6 py-3 text-sm text-right font-bold text-muted-foreground italic align-middle">
                                {formatCurrency(openingValue)}
                              </td>
                              <td className="px-6 py-3 text-sm text-right font-bold text-muted-foreground italic border-l border-border/50 align-middle">
                                {formatQty(openingBalance)}
                              </td>
                            </tr>
                            {transactions.map((tx, idx) => {
                              const isPhysical = tx.v_type?.toLowerCase() === 'physical stock' || tx.is_physical_snapshot;
                              const adjQty = Number(tx.adjustment_qty || 0);
                              const isPos = isPhysical ? adjQty >= 0 : getMovementType(tx) === 'inward';
                              return (
                                <tr
                                  key={idx}
                                  onClick={() => {
                                    const targetId = tx.v_id || tx.voucher_id;
                                    if (targetId) navigate(`/vouchers/view/${targetId}`);
                                  }}
                                  className="hover:bg-primary/5 transition-colors cursor-pointer group"
                                >
                                  <td className="px-6 py-3 text-sm text-foreground group-hover:text-primary align-middle">
                                    {formatReportDate(tx.date || tx.created_at?.toDate?.() || '', settings.dateFormat)}
                                  </td>
                                  <td className="px-6 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground align-middle">
                                    {tx.v_type}
                                  </td>
                                  <td className="px-6 py-3 text-sm text-muted-foreground align-middle">
                                    {tx.v_no && tx.v_no !== '-'
                                      ? `${tx.v_no}${tx.serial_no || tx.auto_serial_no ? ` / SN:${tx.serial_no || tx.auto_serial_no}` : ''}`
                                      : '-'}
                                  </td>
                                  <td className="px-6 py-3 text-sm font-medium text-foreground capitalize align-middle">
                                    {tx.party_name}
                                  </td>
                                  <td className={cn('px-6 py-3 text-sm text-right font-bold align-middle', isPos ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
                                    {isPhysical ? (
                                      <div className="flex flex-col items-end">
                                        <span>{formatQty(tx.qty)}</span>
                                        <span className="text-[10px] opacity-70 font-medium italic">
                                          ({adjQty >= 0 ? '+' : ''}{formatQty(adjQty)})
                                        </span>
                                      </div>
                                    ) : (
                                      formatQty((Number(tx.qty) || 0) + (Number(tx.free_qty) || 0))
                                    )}
                                  </td>
                                  <td className="px-6 py-3 text-sm text-right text-muted-foreground align-middle">
                                    {formatCurrency(Number(tx.rate) || 0)}
                                  </td>
                                  <td className="px-6 py-3 text-sm text-right font-bold text-foreground align-middle">
                                    {formatCurrency((Number(tx.qty) || 0) * (Number(tx.rate) || 0))}
                                  </td>
                                  <td className="px-6 py-3 text-sm text-right font-bold text-primary border-l border-border/50 align-middle">
                                    {formatQty(tx.closing_balance)}
                                  </td>
                                </tr>
                              );
                            })}
                          </>
                        ) : (
                          <tr>
                            <td colSpan={8} className="px-6 py-12 text-center text-muted-foreground italic align-middle">
                              {t('invWb.noTransactions')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-card rounded-xl border border-border p-12 text-center text-muted-foreground italic">
                {t('stockItem.selectPrompt')}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
