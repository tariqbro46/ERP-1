import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area, LineChart, Line, PieChart, Pie, Cell, Legend
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Activity, TrendingUp, Landmark, Wallet, CreditCard, 
  Package, Boxes, ShieldAlert, AlertCircle, Building2,
  RefreshCw, Calendar, Users, Truck, BookOpen, ChevronDown,
  Printer, Download, Search, X, Check, FileDown, Phone, Mail, MapPin, SlidersHorizontal,
  Maximize2, PieChart as PieChartIcon, ShieldCheck, CheckCircle2, RotateCw
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { erpService } from '../services/erpService';
import { cn, formatNumber, formatQuantity, getMovementType, parseEntryDate, formatToYMD } from '../lib/utils';
import { SkeletonLoader } from './SkeletonLoader';
import { executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel } from '../utils/exportUtils';
import { resolveCompanyLegalIdentity } from '../constants/appIdentity';
import { jsPDF } from 'jspdf';
import { DateInput } from './DateInput';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { BusinessIntelligenceWorkbench } from './reports/BusinessIntelligenceWorkbench';

type ActiveTab = 'accounting' | 'inventory' | 'banking';
type StockSortOption = 'valuation' | 'quantity';
type ChartRangeOption = '12 MONTHS' | 'JAN-JUN' | 'JUL-DEC';
type GraphModalType = 
  | 'sales_purchase' 
  | 'profit_trend' 
  | 'cash_flow_volume' 
  | 'cost_centres' 
  | 'stock_movement' 
  | 'stock_groups' 
  | 'stock_categories' 
  | 'liquidity_composition' 
  | 'cash_flow_dynamics' 
  | null;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CATEGORY_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', 
  '#06b6d4', '#eab308', '#6366f1', '#14b8a6', '#f97316', 
  '#a855f7', '#0284c7', '#84cc16', '#d946ef', '#f43f5e',
  '#22c55e', '#38bdf8', '#fb923c', '#c084fc', '#fb7185'
];

export interface DetailedLedgerReportItem {
  id: string;
  name: string;
  group: string;
  rawBalance: number;
  balance: number;
  isDr: boolean;
  turnover: number;
  address: string;
  addressWithCountry: string;
  addressWithoutCountry: string;
  phone: string;
  email: string;
}

export function BusinessIntelligence() {
  const { user, company } = useAuth();
  const { theme } = useTheme();
  const settings = useSettings();
  const { t } = useLanguage();
  const { baseCurrencySymbol } = settings;
  const navigate = useNavigate();
  const isWorkbenchMode = settings.businessIntelligencePageUiStyle !== 'classic';

  const [activeTab, setActiveTab] = useState<ActiveTab>('accounting');
  const [stockSortBy, setStockSortBy] = useState<StockSortOption>('valuation');
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  // Individual chart range filters: '12 MONTHS' | 'JAN-JUN' | 'JUL-DEC'
  const [salesTrendRange, setSalesTrendRange] = useState<ChartRangeOption>('12 MONTHS');
  const [profitTrendRange, setProfitTrendRange] = useState<ChartRangeOption>('12 MONTHS');
  const [volumeTrendRange, setVolumeTrendRange] = useState<ChartRangeOption>('12 MONTHS');
  const [stockTrendRange, setStockTrendRange] = useState<ChartRangeOption>('12 MONTHS');

  const currencySymbol = baseCurrencySymbol || '৳';

  // Period filters - defaults to current month: 1st date to Today (matching other reports)
  const [periodStart, setPeriodStart] = useState(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}-01`;
  });
  const [periodEnd, setPeriodEnd] = useState(() => {
    return formatToYMD(new Date());
  });

  // Cached data holders
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [vouchers, setVouchers] = useState<any[]>([]);
  const [voucherEntries, setVoucherEntries] = useState<any[]>([]);
  const [inventoryEntries, setInventoryEntries] = useState<any[]>([]);
  const [stockGroups, setStockGroups] = useState<any[]>([]);
  const [stockCategories, setStockCategories] = useState<any[]>([]);
  const [godowns, setGodowns] = useState<any[]>([]);
  const [ledgerGroups, setLedgerGroups] = useState<any[]>([]);

  // Detailed Top Ledgers Modal state
  const [ledgerModalType, setLedgerModalType] = useState<'debtors' | 'creditors' | null>(null);
  const [ledgerLimitOption, setLedgerLimitOption] = useState<'10' | '20' | '30' | '40' | 'custom'>('10');
  const [customLedgerCount, setCustomLedgerCount] = useState<number>(20);
  const [includeAddress, setIncludeAddress] = useState<boolean>(true);
  const [includeCountry, setIncludeCountry] = useState<boolean>(false);
  const [includePhone, setIncludePhone] = useState<boolean>(true);
  const [includeEmail, setIncludeEmail] = useState<boolean>(true);
  const [modalSearchQuery, setModalSearchQuery] = useState<string>('');
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  // Graph Popup Modal state for all charts
  const [activeGraphModal, setActiveGraphModal] = useState<GraphModalType>(null);
  const [graphModalSearch, setGraphModalSearch] = useState<string>('');
  const [graphModalRange, setGraphModalRange] = useState<ChartRangeOption>('12 MONTHS');
  const [isExportingGraphPdf, setIsExportingGraphPdf] = useState<boolean>(false);

  // Targeted verification state
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [verificationStats, setVerificationStats] = useState<{
    verifiedAt: Date | null;
    adjustedCount: number;
    checkedCount: number;
  }>({
    verifiedAt: null,
    adjustedCount: 0,
    checkedCount: 0
  });

  // Backward compatibility alias for category modal
  const isCategoryModalOpen = activeGraphModal === 'stock_categories';
  const setIsCategoryModalOpen = (open: boolean) => setActiveGraphModal(open ? 'stock_categories' : null);
  const categoryModalSearch = graphModalSearch;
  const setCategoryModalSearch = setGraphModalSearch;

  const effectiveRange = useMemo(() => {
    const startYear = Math.min(
      Number(periodStart.slice(0, 4)) || new Date().getFullYear(),
      Number(periodEnd.slice(0, 4)) || new Date().getFullYear()
    );
    const todayStr = formatToYMD(new Date());
    return {
      start: `${startYear}-01-01`,
      end: periodEnd > todayStr ? periodEnd : todayStr,
    };
  }, [periodStart, periodEnd]);

  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      if (!user?.companyId) return;
      setLoading(true);
      try {
        const shouldForceRefresh = refreshKey > 0;
        const cachedVouchers = !shouldForceRefresh
          ? erpService.getCachedCollectionSnapshot('vouchers', user.companyId)
          : null;
        const cachedVoucherEntries = !shouldForceRefresh
          ? erpService.getCachedCollectionSnapshot('voucher_entries', user.companyId)
          : null;
        const cachedInventoryEntries = !shouldForceRefresh
          ? erpService.getCachedCollectionSnapshot('inventory_entries', user.companyId)
          : null;

        const [
          ledgersRes,
          itemsRes,
          vouchersRes,
          stockGroupsRes,
          stockCategoriesRes,
          godownsRes,
          ledgerGroupsRes
        ] = await Promise.all([
          erpService.getLedgers(user.companyId, shouldForceRefresh).catch(() => []),
          erpService.getItems(user.companyId, shouldForceRefresh).catch(() => []),
          cachedVouchers
            ? Promise.resolve(cachedVouchers)
            : erpService
                .getVouchersByDateRange(
                  user.companyId,
                  effectiveRange.start,
                  effectiveRange.end,
                  shouldForceRefresh
                )
                .catch(() => []),
          erpService.getStockGroups(user.companyId).catch(() => []),
          erpService.getStockCategories(user.companyId).catch(() => []),
          erpService.getGodowns(user.companyId, shouldForceRefresh).catch(() => []),
          erpService.getLedgerGroups(user.companyId).catch(() => [])
        ]);

        const resolvedVouchers = Array.isArray(vouchersRes) ? vouchersRes : [];
        const derivedEntries =
          Array.isArray(cachedVoucherEntries) && cachedVoucherEntries.length > 0
            ? cachedVoucherEntries
            : resolvedVouchers.flatMap((v: any) =>
                Array.isArray(v.entries) ? v.entries : []
              );
        const derivedInventory =
          Array.isArray(cachedInventoryEntries) && cachedInventoryEntries.length > 0
            ? cachedInventoryEntries
            : resolvedVouchers.flatMap((v: any) =>
                Array.isArray(v.inventory) ? v.inventory : []
              );

        if (isMounted) {
          setLedgers(Array.isArray(ledgersRes) ? ledgersRes : []);
          setItems(Array.isArray(itemsRes) ? itemsRes : []);
          setVouchers(resolvedVouchers);
          setVoucherEntries(derivedEntries);
          setInventoryEntries(derivedInventory);
          setStockGroups(Array.isArray(stockGroupsRes) ? stockGroupsRes : []);
          setStockCategories(Array.isArray(stockCategoriesRes) ? stockCategoriesRes : []);
          setGodowns(Array.isArray(godownsRes) ? godownsRes : []);
          setLedgerGroups(Array.isArray(ledgerGroupsRes) ? ledgerGroupsRes : []);
        }
      } catch (err) {
        console.error('Failed to load business intelligence data:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    loadData();
    return () => { isMounted = false; };
  }, [user?.companyId, refreshKey, effectiveRange.start, effectiveRange.end]);

  // ==========================================
  // 1. LOOKUP MAPS & INVENTORY TELEMETRY (Client-side Computed from Real Data & Period)
  // ==========================================
  const voucherMap = useMemo(() => {
    const map: Record<string, any> = {};
    vouchers.forEach(v => {
      if (v.id) map[v.id] = v;
    });
    return map;
  }, [vouchers]);

  // Enriched inventory entries matching StockSummary.tsx exactly, including embedded voucher inventory
  const enrichedInventory = useMemo(() => {
    const list: any[] = (inventoryEntries || []).map((e: any) => {
      const v = voucherMap[e.voucher_id] || {};
      const vType = (e.v_type || v.v_type || '').toString();
      const dateStr = e.date || e.v_date || v.v_date || v.date || '';
      const movementData = {
        ...e,
        v_type: vType,
        m_type: e.m_type || e.movement_type || e.entry_type || v.m_type || v.movement_type || ''
      };
      return {
        ...e,
        v_type: vType,
        date: dateStr,
        created_at: e.created_at || v.created_at,
        m_type: getMovementType(movementData)
      };
    });

    // Also incorporate embedded inventory from vouchers if not already present in inventory_entries
    const existingEntryIds = new Set(list.map(e => e.id).filter(Boolean));
    vouchers.forEach((v: any) => {
      const embeddedInv = v.inventory || v.inventory_entries;
      if (Array.isArray(embeddedInv)) {
        embeddedInv.forEach((e: any, idx: number) => {
          const pseudoId = e.id || `${v.id}_inv_${idx}`;
          if (!existingEntryIds.has(pseudoId) && !list.some(item => item.voucher_id === v.id && item.item_id === e.item_id)) {
            const vType = (e.v_type || v.v_type || '').toString();
            const dateStr = e.date || v.v_date || v.date || '';
            const movementData = {
              ...e,
              v_type: vType,
              m_type: e.m_type || e.movement_type || e.entry_type || v.m_type || v.movement_type || ''
            };
            list.push({
              ...e,
              id: pseudoId,
              voucher_id: v.id,
              v_type: vType,
              date: dateStr,
              created_at: e.created_at || v.created_at,
              m_type: getMovementType(movementData)
            });
          }
        });
      }
    });

    return list;
  }, [inventoryEntries, voucherMap, vouchers]);

  // Consolidated voucher entries (collection + any embedded entries from vouchers)
  const allVoucherEntries = useMemo(() => {
    const list: any[] = [...(voucherEntries || [])];
    const existingEntryIds = new Set(voucherEntries.map(e => e.id).filter(Boolean));
    vouchers.forEach((v: any) => {
      const embeddedEntries = v.entries || v.voucher_entries;
      if (Array.isArray(embeddedEntries)) {
        embeddedEntries.forEach((e: any, idx: number) => {
          const pseudoId = e.id || `${v.id}_entry_${idx}`;
          if (!existingEntryIds.has(pseudoId) && !list.some(item => item.voucher_id === v.id && item.ledger_id === e.ledger_id)) {
            list.push({
              ...e,
              id: pseudoId,
              voucher_id: v.id,
              date: e.date || v.v_date || v.date || '',
              created_at: e.created_at || v.created_at
            });
          }
        });
      }
    });
    return list;
  }, [voucherEntries, vouchers]);

  // Vouchers strictly within selected period using robust date parsing
  const periodVouchers = useMemo(() => {
    const startStr = formatToYMD(parseEntryDate(periodStart, null));
    const endStr = formatToYMD(parseEntryDate(periodEnd, null));
    return vouchers.filter(v => {
      const vDateStr = formatToYMD(parseEntryDate(v.v_date || v.date, v.created_at));
      return vDateStr >= startStr && vDateStr <= endStr;
    });
  }, [vouchers, periodStart, periodEnd]);

  const inventoryAnalytics = useMemo(() => {
    const startStr = formatToYMD(parseEntryDate(periodStart, null));
    const endStr = formatToYMD(parseEntryDate(periodEnd, null));

    const groupNameMap: Record<string, string> = {};
    stockGroups.forEach(g => {
      if (g.id && g.name) groupNameMap[g.id] = g.name;
    });

    const categoryNameMap: Record<string, string> = {};
    stockCategories.forEach(c => {
      if (c.id && c.name) categoryNameMap[c.id] = c.name;
    });

    let totalStockValue = 0;
    let totalStockQty = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let openingStockValuation = 0;
    let closingStockValuation = 0;

    const groupMap: Record<string, { name: string; value: number; count: number; qty: number }> = {};
    const categoryMap: Record<string, { name: string; value: number; count: number; qty: number }> = {};
    const itemTrendList: { id: string; name: string; stock: number; value: number; unit: string; rate: number }[] = [];

    stockGroups.forEach(g => {
      if (g.name) groupMap[g.name] = { name: g.name, value: 0, count: 0, qty: 0 };
    });
    stockCategories.forEach(c => {
      if (c.name) categoryMap[c.name] = { name: c.name, value: 0, count: 0, qty: 0 };
    });

    // Exact StockSummary.tsx simulation per item
    items.forEach(it => {
      const godownBalances: Record<string, number> = {};
      (it.opening_godowns || []).forEach((ag: any) => {
        if (ag.godown_id) {
          godownBalances[ag.godown_id] = Number(ag.qty) || 0;
        }
      });

      let currentTotalStock = Number(it.opening_qty) || 0;
      let periodInward = 0;
      let periodOutward = 0;
      let periodOpening = 0;
      let openingFound = false;

      // Filter and sort inventory entries for this item chronologically
      const relevantEntries = enrichedInventory
        .filter(inv => String(inv.item_id) === String(it.id))
        .sort((a, b) => {
          const d_a = parseEntryDate(a.date, a.created_at);
          const d_b = parseEntryDate(b.date, b.created_at);
          if (d_a.getTime() !== d_b.getTime()) return d_a.getTime() - d_b.getTime();
          return (a.created_at?.seconds || 0) - (b.created_at?.seconds || 0);
        });

      relevantEntries.forEach(inv => {
        const entryDateObj = parseEntryDate(inv.date, inv.created_at);
        const entryDateStr = formatToYMD(entryDateObj);

        if (entryDateStr > endStr) return;

        if (!openingFound && entryDateStr >= startStr) {
          periodOpening = currentTotalStock;
          openingFound = true;
        }

        const qty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
        const mType = inv.m_type || getMovementType(inv);
        const isPhysical = (inv.v_type || '').toLowerCase() === 'physical stock' || !!inv.is_physical_snapshot;
        const invGodownId = inv.godown_id;

        let adjustment = 0;
        if (isPhysical) {
          if (invGodownId) {
            const oldGodownStock = Number(godownBalances[invGodownId]) || 0;
            adjustment = qty - oldGodownStock;
            godownBalances[invGodownId] = qty;
          } else {
            adjustment = qty - currentTotalStock;
            currentTotalStock = qty;
            Object.keys(godownBalances).forEach(key => {
              godownBalances[key] = 0;
            });
          }
        } else {
          adjustment = mType === 'inward' ? qty : -qty;
          if (invGodownId) {
            godownBalances[invGodownId] = (Number(godownBalances[invGodownId]) || 0) + adjustment;
          }
        }

        if (!isPhysical || invGodownId) {
          currentTotalStock += adjustment;
        }

        if (entryDateStr >= startStr && entryDateStr <= endStr) {
          if (isPhysical) {
            if (adjustment >= 0) periodInward += adjustment;
            else periodOutward += Math.abs(adjustment);
          } else {
            if (mType === 'inward') periodInward += qty;
            else periodOutward += qty;
          }
        }
      });

      if (!openingFound) {
        periodOpening = currentTotalStock;
      }

      const finalClosing = currentTotalStock;
      // In StockSummary.tsx: rate is avg_cost || opening_rate || 0
      const rate = Number(it.avg_cost || it.opening_rate || 0);
      const startVal = periodOpening * rate;
      const endVal = finalClosing * rate;

      openingStockValuation += startVal;
      closingStockValuation += endVal;

      totalStockQty += finalClosing;
      totalStockValue += endVal;

      const reorder = Number(it.low_stock_threshold ?? it.reorder_level ?? 0);
      if (finalClosing <= 0) {
        outOfStockCount++;
      } else if (reorder > 0 && finalClosing <= reorder) {
        lowStockCount++;
      }

      const gName = (
        (it.group_id && groupNameMap[it.group_id]) ||
        it.group_name ||
        it.group ||
        it.stock_group ||
        (it.category as string) ||
        'General Items'
      ).trim();

      const catName = (
        (it.category_id && categoryNameMap[it.category_id]) ||
        it.category_name ||
        it.category ||
        'Standard Category'
      ).trim();

      if (!groupMap[gName]) {
        groupMap[gName] = { name: gName, value: 0, count: 0, qty: 0 };
      }
      groupMap[gName].value += endVal;
      groupMap[gName].count += 1;
      groupMap[gName].qty += finalClosing;

      if (!categoryMap[catName]) {
        categoryMap[catName] = { name: catName, value: 0, count: 0, qty: 0 };
      }
      categoryMap[catName].value += endVal;
      categoryMap[catName].count += 1;
      categoryMap[catName].qty += finalClosing;

      itemTrendList.push({
        id: it.id,
        name: it.name || 'Stock Item',
        stock: finalClosing,
        value: endVal,
        unit: it.unit || it.unit_name || 'Pcs',
        rate
      });
    });

    const allStockGroups = Object.values(groupMap)
      .map(data => ({
        name: data.name,
        value: Math.round(data.value),
        count: data.count,
        qty: data.qty
      }))
      .filter(data => data.count > 0 || data.value > 0)
      .sort((a, b) => b.value - a.value);

    const topStockGroups = allStockGroups.slice(0, 5);

    const allStockCategories = Object.values(categoryMap)
      .map(data => ({
        name: data.name,
        value: Math.round(data.value),
        count: data.count,
        qty: data.qty
      }))
      .filter(data => data.count > 0 || data.value > 0)
      .sort((a, b) => b.value - a.value);

    const sortedStockItems = [...itemTrendList].sort((a, b) => {
      if (stockSortBy === 'quantity') {
        return b.stock - a.stock;
      }
      return b.value - a.value;
    }).slice(0, 5);

    // Real monthly movement and valuation trajectory
    const stockMonthlyTrends = MONTH_NAMES.map((m, idx) => {
      let mInward = 0;
      let mOutward = 0;
      enrichedInventory.forEach(e => {
        const entryDateObj = parseEntryDate(e.date, e.created_at);
        if (isNaN(entryDateObj.getTime())) return;
        if (entryDateObj.getMonth() === idx) {
          const qty = (Number(e.qty) || 0) + (Number(e.free_qty) || 0);
          if (e.m_type === 'inward') mInward += qty;
          else mOutward += qty;
        }
      });
      return {
        month: m,
        valuation: Math.round(totalStockValue),
        inward: mInward,
        outward: mOutward,
        turnoverQty: mInward + mOutward
      };
    });

    return {
      totalStockValue,
      totalStockQty,
      lowStockCount,
      outOfStockCount,
      totalItemsCount: items.length,
      avgItemValue: items.length > 0 ? Math.round(totalStockValue / items.length) : 0,
      openingStockValuation,
      closingStockValuation,
      allStockGroups,
      topStockGroups,
      allStockCategories,
      sortedStockItems,
      stockMonthlyTrends
    };
  }, [items, stockGroups, stockCategories, enrichedInventory, periodStart, periodEnd, stockSortBy]);

  // ==========================================
  // 2. ACCOUNTING TELEMETRY (Client-side Computed from Real Data & Period)
  // ==========================================
  const accountingAnalytics = useMemo(() => {
    const startStr = formatToYMD(parseEntryDate(periodStart, null));
    const endStr = formatToYMD(parseEntryDate(periodEnd, null));

    let salesTotal = 0;
    let purchaseTotal = 0;
    let directExpense = 0;
    let indirectExpense = 0;
    let directIncome = 0;
    let indirectIncome = 0;
    let totalAssets = 0;
    let totalLiabilities = 0;
    let currentAssets = 0;
    let currentLiabilities = 0;

    const openingStock = inventoryAnalytics.openingStockValuation;
    const closingStock = inventoryAnalytics.closingStockValuation;

    const costCenterBalances: Record<string, number> = {};

    // 0. Pre-index Ledger Groups Map & Classification Helpers
    const ledgerGroupMap: Record<string, any> = {};
    ledgerGroups.forEach(g => {
      if (g && g.id) ledgerGroupMap[g.id] = g;
    });

    const isExpenseLedger = (ledger: any) => {
      if (!ledger) return false;
      const grp = ledgerGroupMap[ledger.group_id] || ledger.ledger_groups;
      const gName = (grp?.name || ledger.group_name || ledger.group || '').toLowerCase();
      const gId = (ledger.group_id || grp?.id || '').toLowerCase();
      const nat = (ledger.nature || grp?.nature || ledger.ledger_groups?.nature || '').trim().toLowerCase();
      const lNameLower = ((ledger.name || '') + ' ' + (ledger.alias || '')).toLowerCase();

      return (
        nat === 'expense' ||
        gId === 'g_indirect_exp' ||
        gId === 'g_direct_exp' ||
        gId.includes('expense') ||
        gId.includes('expence') ||
        gName.includes('expense') ||
        gName.includes('expence') ||
        gName.includes('খরচ') ||
        gName.includes('ব্যয়') ||
        gName.includes('indirect') ||
        gName.includes('direct exp') ||
        gName.includes('cost') ||
        lNameLower.includes('expence') ||
        lNameLower.includes('expense') ||
        lNameLower.includes('খরচ') ||
        lNameLower.includes('ব্যয়') ||
        lNameLower.includes('godown') ||
        lNameLower.includes('construction') ||
        lNameLower.includes('salary') ||
        lNameLower.includes('rent') ||
        lNameLower.includes('bill') ||
        lNameLower.includes('maintenance') ||
        lNameLower.includes('repair') ||
        lNameLower.includes('freight') ||
        lNameLower.includes('wages')
      );
    };

    const isIncomeLedger = (ledger: any) => {
      if (!ledger) return false;
      const grp = ledgerGroupMap[ledger.group_id] || ledger.ledger_groups;
      const gName = (grp?.name || ledger.group_name || ledger.group || '').toLowerCase();
      const gId = (ledger.group_id || grp?.id || '').toLowerCase();
      const nat = (ledger.nature || grp?.nature || ledger.ledger_groups?.nature || '').trim().toLowerCase();
      const lNameLower = ((ledger.name || '') + ' ' + (ledger.alias || '')).toLowerCase();

      return (
        nat === 'income' ||
        gId === 'g_indirect_inc' ||
        gId === 'g_direct_inc' ||
        gId.includes('income') ||
        gName.includes('income') ||
        gName.includes('revenue') ||
        gName.includes('sales') ||
        gName.includes('আয়') ||
        lNameLower.includes('income') ||
        lNameLower.includes('discount received') ||
        lNameLower.includes('commission received') ||
        lNameLower.includes('interest received')
      );
    };

    // 1. Pre-index voucher entries up to periodEnd, inside period, and after periodEnd
    const entriesUpToEndByLedger: Record<string, { debits: number; credits: number; count: number }> = {};
    const entriesInPeriodByLedger: Record<string, { debits: number; credits: number }> = {};
    const entriesAfterEndByLedger: Record<string, { debits: number; credits: number }> = {};

    allVoucherEntries.forEach(e => {
      const lId = e.ledger_id;
      if (!lId) return;
      const v = voucherMap[e.voucher_id] || {};
      const entryDateObj = parseEntryDate(e.date || e.v_date || v.v_date || v.date, e.created_at || v.created_at);
      const d = formatToYMD(entryDateObj);
      const debit = Number(e.debit || 0);
      const credit = Number(e.credit || 0);

      if (!entriesUpToEndByLedger[lId]) entriesUpToEndByLedger[lId] = { debits: 0, credits: 0, count: 0 };
      if (!entriesInPeriodByLedger[lId]) entriesInPeriodByLedger[lId] = { debits: 0, credits: 0 };
      if (!entriesAfterEndByLedger[lId]) entriesAfterEndByLedger[lId] = { debits: 0, credits: 0 };

      if (d <= endStr) {
        entriesUpToEndByLedger[lId].debits += debit;
        entriesUpToEndByLedger[lId].credits += credit;
        entriesUpToEndByLedger[lId].count += 1;
      } else {
        entriesAfterEndByLedger[lId].debits += debit;
        entriesAfterEndByLedger[lId].credits += credit;
      }
      if (d >= startStr && d <= endStr) {
        entriesInPeriodByLedger[lId].debits += debit;
        entriesInPeriodByLedger[lId].credits += credit;
      }
    });

    const ledgerByIdMap: Record<string, any> = {};
    const cashBankLedgerIds = new Set<string>();
    ledgers.forEach(l => {
      if (!l?.id) return;
      ledgerByIdMap[l.id] = l;
      const grp = ledgerGroupMap[l.group_id] || l.ledger_groups;
      const gLower = (grp?.name || l.group_name || l.group || '').toLowerCase();
      const lLower = (l.name || '').toLowerCase();
      const nat = (l.nature || grp?.nature || l.ledger_groups?.nature || '').trim().toLowerCase();
      const isExcludedFromLiquid =
        nat === 'expense' ||
        nat === 'income' ||
        nat === 'liability' ||
        gLower.includes('expense') ||
        gLower.includes('expence') ||
        gLower.includes('income') ||
        gLower.includes('loan') ||
        gLower.includes('bank od') ||
        gLower.includes('bank occ') ||
        gLower.includes('overdraft') ||
        lLower.includes('charge') ||
        lLower.includes('fee') ||
        lLower.includes('interest') ||
        lLower.includes('expense') ||
        lLower.includes('expence');
      const isCashOrBankNameOrGroup =
        gLower.includes('cash-in-hand') ||
        gLower.includes('cash in hand') ||
        gLower.includes('bank accounts') ||
        gLower.includes('bank account') ||
        lLower.includes('cash in hand') ||
        lLower.includes('petty cash') ||
        lLower.includes('bank') ||
        lLower.includes('bkash') ||
        lLower.includes('nagad') ||
        lLower.includes('rocket');
      const isVerifiedAssetOrLiquidGroup =
        nat === 'asset' ||
        (nat === '' &&
          (gLower.includes('cash-in-hand') ||
            gLower.includes('cash in hand') ||
            gLower.includes('bank accounts') ||
            gLower.includes('bank account')));
      if (!isExcludedFromLiquid && isVerifiedAssetOrLiquidGroup && isCashOrBankNameOrGroup) {
        cashBankLedgerIds.add(l.id);
      }
    });

    const entriesByVoucherId: Record<string, any[]> = {};
    allVoucherEntries.forEach(entry => {
      if (!entry?.voucher_id) return;
      if (!entriesByVoucherId[entry.voucher_id]) entriesByVoucherId[entry.voucher_id] = [];
      entriesByVoucherId[entry.voucher_id].push(entry);
    });

    // 2. Analyze Period Vouchers for Sales, Purchases, Expenses, Incomes & Cost Centres
    let voucherSales = 0;
    let voucherPurchase = 0;

    const ledgerTurnovers: Record<string, number> = {};

    periodVouchers.forEach(v => {
      const amt = Number(v.total_amount || 0);
      const vType = (v.v_type || '').toLowerCase();
      const partyId = v.party_ledger_id;
      const partyName = v.party_ledger_name || v.particulars || '';

      if (partyId) {
        ledgerTurnovers[partyId] = (ledgerTurnovers[partyId] || 0) + amt;
      }
      if (partyName) {
        ledgerTurnovers[partyName] = (ledgerTurnovers[partyName] || 0) + amt;
      }

      if (vType === 'sales') {
        voucherSales += amt;
      } else if (vType === 'purchase') {
        voucherPurchase += amt;
      }
    });

    salesTotal = voucherSales;
    purchaseTotal = voucherPurchase;

    // Direct vs Indirect Expenses and Incomes from allVoucherEntries strictly in the selected period (startStr to endStr)
    allVoucherEntries.forEach(entry => {
      const v = voucherMap[entry.voucher_id] || {};
      const entryDateObj = parseEntryDate(entry.date || entry.v_date || v.v_date || v.date, entry.created_at || v.created_at);
      const d = formatToYMD(entryDateObj);
      if (d < startStr || d > endStr) return;

      const l = ledgerByIdMap[entry.ledger_id];
      if (!l) return;
      const grp = ledgerGroupMap[l.group_id] || l.ledger_groups;
      const gName = (grp?.name || l.group_name || l.group || '').toLowerCase();
      const nature = (l.nature || grp?.nature || l.ledger_groups?.nature || '').trim();
      const debit = Number(entry.debit || 0);
      const credit = Number(entry.credit || 0);

      if (gName.includes('sales accounts') || (nature === 'Income' && gName.includes('sales'))) {
        if (salesTotal === 0) salesTotal += Math.max(0, credit - debit);
      } else if (gName.includes('purchase accounts') || (nature === 'Expense' && gName.includes('purchase'))) {
        if (purchaseTotal === 0) purchaseTotal += Math.max(0, debit - credit);
      } else if (gName.includes('direct expense') || (nature === 'Expense' && gName.includes('direct'))) {
        directExpense += Math.max(0, debit - credit);
        const cleanName = (l.name || 'Direct Expense').replace(/Account|A\/c|Ledger/gi, '').trim();
        if (cleanName) {
          costCenterBalances[cleanName] = (costCenterBalances[cleanName] || 0) + Math.max(0, debit - credit);
        }
      } else if (gName.includes('direct income') || (nature === 'Income' && gName.includes('direct'))) {
        directIncome += Math.max(0, credit - debit);
      } else if (isExpenseLedger(l) || nature === 'Expense' || gName.includes('expense')) {
        indirectExpense += Math.max(0, debit - credit);
        const cleanName = (l.name || 'Expense Head').replace(/Account|A\/c|Ledger/gi, '').trim();
        if (cleanName) {
          costCenterBalances[cleanName] = (costCenterBalances[cleanName] || 0) + Math.max(0, debit - credit);
        }
      } else if (isIncomeLedger(l) || nature === 'Income' || gName.includes('income')) {
        indirectIncome += Math.max(0, credit - debit);
      }
    });

    // 3. Process All Ledgers for Balance Sheet & Detailed Debtors / Creditors as of periodEnd
    const allDebtors: DetailedLedgerReportItem[] = [];
    const allCreditors: DetailedLedgerReportItem[] = [];

    // Pre-identify debtor and creditor group IDs from ledgerGroups
    const debtorGroupIds = new Set(
      ledgerGroups
        .filter(g => {
          const n = (g.name || '').toLowerCase();
          const id = (g.id || '').toLowerCase();
          return (
            id === 'g_debtors' ||
            id.includes('debtor') ||
            n.includes('debtor') ||
            n.includes('customer') ||
            n.includes('receivable') ||
            n.includes('client') ||
            n.includes('দেনাদার') ||
            n.includes('গ্রাহক')
          );
        })
        .map(g => g.id)
    );

    const creditorGroupIds = new Set(
      ledgerGroups
        .filter(g => {
          const n = (g.name || '').toLowerCase();
          const id = (g.id || '').toLowerCase();
          return (
            id === 'g_creditors' ||
            id.includes('creditor') ||
            n.includes('creditor') ||
            n.includes('supplier') ||
            n.includes('vendor') ||
            n.includes('payable') ||
            n.includes('পাওনাদার') ||
            n.includes('সরবরাহকারী')
          );
        })
        .map(g => g.id)
    );

    const salesPartyLedgerIds = new Set<string>();
    const purchasePartyLedgerIds = new Set<string>();
    const customerActivityLedgerIds = new Set<string>();
    const supplierActivityLedgerIds = new Set<string>();

    vouchers.forEach((v: any) => {
      const vType = (v.v_type || '').toLowerCase();
      const partyId = v.party_ledger_id || v.party_id;
      if (partyId) {
        if (vType === 'sales') salesPartyLedgerIds.add(partyId);
        else if (vType === 'purchase') purchasePartyLedgerIds.add(partyId);
      }
    });

    allVoucherEntries.forEach(e => {
      const v = voucherMap[e.voucher_id] || {};
      const vType = (e.v_type || v.v_type || '').toLowerCase();
      const debit = Number(e.debit || 0);
      const credit = Number(e.credit || 0);
      const lId = e.ledger_id;
      if (!lId) return;

      if (vType === 'sales' && debit > 0) customerActivityLedgerIds.add(lId);
      if (vType === 'purchase' && credit > 0) supplierActivityLedgerIds.add(lId);
      if (vType === 'receipt' && credit > 0) customerActivityLedgerIds.add(lId);
    });

    ledgers.forEach(l => {
      const grp = ledgerGroupMap[l.group_id] || l.ledger_groups;
      const gName = (grp?.name || l.group_name || l.group || 'General Accounts').trim();
      const gLower = gName.toLowerCase();
      const nature = l.nature || grp?.nature || l.ledger_groups?.nature || '';
      const opBal = Number(l.opening_balance || 0);

      const entriesUpEnd = entriesUpToEndByLedger[l.id];
      const todayStr = formatToYMD(new Date());
      let balAsOfEnd: number;

      // In SAPIENT ERP:
      // Authoritative Ledger Balance:
      // 1. In Firestore, every voucher transaction atomically increments `current_balance` on the ledger record.
      // 2. If the period end is today or later (endStr >= todayStr), `current_balance` IS the exact closing balance.
      // 3. If a historical period is selected (endStr < todayStr), we rewind: current_balance - (debits_after_end - credits_after_end).
      // 4. If current_balance is undefined, fall back to opening_balance + sum(debit) - sum(credit).
      if (l.current_balance !== undefined && l.current_balance !== null) {
        const curBal = Number(l.current_balance);
        if (endStr >= todayStr) {
          balAsOfEnd = curBal;
        } else {
          const afterDebits = entriesAfterEndByLedger[l.id]?.debits || 0;
          const afterCredits = entriesAfterEndByLedger[l.id]?.credits || 0;
          balAsOfEnd = curBal - (afterDebits - afterCredits);
        }
      } else if (entriesUpEnd && entriesUpEnd.count > 0) {
        balAsOfEnd = opBal + entriesUpEnd.debits - entriesUpEnd.credits;
      } else {
        balAsOfEnd = opBal;
      }

      const absBal = Math.abs(balAsOfEnd);
      
      // Calculate address: ONLY use actual street/city/division address (never use mailing_name as address)
      const streetParts = [l.address, l.division, l.postal_code]
        .filter(Boolean)
        .map(s => String(s || '').trim())
        .filter(Boolean);
      let baseAddr = streetParts.join(', ');
      if (l.country) {
        const reg = new RegExp(`,?\\s*${l.country}\\s*$`, 'i');
        baseAddr = baseAddr.replace(reg, '').trim();
      }
      baseAddr = baseAddr.replace(/,?\s*Bangladesh\s*$/i, '').trim();

      const hasRealAddress = Boolean(baseAddr);
      const addressWithoutCountry = hasRealAddress ? baseAddr : '—';
      const addressWithCountry = hasRealAddress 
        ? (l.country ? `${baseAddr}, ${l.country}` : baseAddr)
        : '—';
      const fullAddress = addressWithoutCountry;

      const fullPhone = l.primary_mobile || l.contact_phone || '—';
      const fullEmail = l.email || l.contact_email || '—';
      const turnoverInPeriod = ledgerTurnovers[l.id] || ledgerTurnovers[l.name] || (entriesInPeriodByLedger[l.id] ? entriesInPeriodByLedger[l.id].debits + entriesInPeriodByLedger[l.id].credits : 0);

      // Balance Sheet Classification as of periodEnd
      if (nature === 'Asset' || gLower.includes('asset') || gLower.includes('bank') || gLower.includes('cash') || gLower.includes('debtor')) {
        totalAssets += balAsOfEnd;
        if (!gLower.includes('fixed') && !gLower.includes('long term')) {
          currentAssets += Math.max(0, balAsOfEnd);
        }
      } else if (nature === 'Liability' || gLower.includes('liabilit') || gLower.includes('creditor') || gLower.includes('capital') || gLower.includes('loan')) {
        totalLiabilities += absBal;
        if (!gLower.includes('capital') && !gLower.includes('loan') && !gLower.includes('long term')) {
          currentLiabilities += absBal;
        }
      }

      // Comprehensive Sundry Debtors & Creditors identification
      let isDebtor = false;
      let isCreditor = false;

      // Strict exclusion check: Expenses, Income, Nominal, Bank, Cash, Capital, Tax, Duty, Loans, Fixed Assets
      const lNameLower = ((l.name || '') + ' ' + (l.alias || '')).toLowerCase();
      const isExpenseOrNominal = 
        isExpenseLedger(l) ||
        isIncomeLedger(l) ||
        nature === 'Expense' || 
        nature === 'Income' || 
        gLower.includes('expense') || 
        gLower.includes('expence') || 
        gLower.includes('income') || 
        gLower.includes('direct') || 
        gLower.includes('indirect') || 
        gLower.includes('cost') ||
        gLower.includes('bank') || 
        gLower.includes('cash') || 
        gLower.includes('tax') || 
        gLower.includes('vat') || 
        gLower.includes('duty') || 
        gLower.includes('capital') || 
        gLower.includes('loan') || 
        gLower.includes('fixed') || 
        gLower.includes('investment') ||
        gLower.includes('deposit') ||
        lNameLower.includes('expence') ||
        lNameLower.includes('expense') ||
        lNameLower.includes('godown') ||
        lNameLower.includes('construction') ||
        lNameLower.includes('খরচ') ||
        lNameLower.includes('ব্যয়') ||
        lNameLower.includes('salary') ||
        lNameLower.includes('rent') ||
        lNameLower.includes('bill') ||
        lNameLower.includes('maintenance') ||
        lNameLower.includes('repair') ||
        lNameLower.includes('freight') ||
        lNameLower.includes('wages') ||
        lNameLower.includes('transport');

      if (!isExpenseOrNominal) {
        // 1. Direct Group ID match
        if (l.group_id === 'g_debtors' || debtorGroupIds.has(l.group_id)) isDebtor = true;
        if (l.group_id === 'g_creditors' || creditorGroupIds.has(l.group_id)) isCreditor = true;

        // 2. Group name matching
        if (!isDebtor && (gLower.includes('debtor') || gLower.includes('customer') || gLower.includes('receivable') || gLower.includes('client') || gLower.includes('দেনাদার') || gLower.includes('গ্রাহক'))) {
          isDebtor = true;
        }
        if (!isCreditor && (gLower.includes('creditor') || gLower.includes('supplier') || gLower.includes('vendor') || gLower.includes('payable') || gLower.includes('পাওনাদার') || gLower.includes('সরবরাহকারী'))) {
          isCreditor = true;
        }

        // 3. Check parent group in hierarchy if present
        if (!isDebtor && !isCreditor && grp?.parent_id) {
          const parent = ledgerGroupMap[grp.parent_id];
          if (parent) {
            const pName = (parent.name || '').toLowerCase();
            const pId = (parent.id || '').toLowerCase();
            if (pId === 'g_debtors' || pName.includes('debtor') || pName.includes('customer') || pName.includes('receivable') || pName.includes('client') || pName.includes('দেনাদার') || pName.includes('গ্রাহক')) {
              isDebtor = true;
            } else if (pId === 'g_creditors' || pName.includes('creditor') || pName.includes('supplier') || pName.includes('vendor') || pName.includes('payable') || pName.includes('পাওনাদার') || pName.includes('সরবরাহকারী')) {
              isCreditor = true;
            }
          }
        }

        // 4. Check if ledger appears as party in sales or purchase vouchers
        if (!isDebtor && !isCreditor) {
          if (salesPartyLedgerIds.has(l.id)) {
            isDebtor = true;
          } else if (purchasePartyLedgerIds.has(l.id)) {
            isCreditor = true;
          }
        }

        // 5. Check name/alias heuristic if still unclassified
        if (!isDebtor && !isCreditor) {
          if (nature === 'Asset' && (lNameLower.includes('customer') || lNameLower.includes('client') || lNameLower.includes('debtor') || lNameLower.includes('গ্রাহক') || lNameLower.includes('দেনাদার'))) {
            isDebtor = true;
          } else if (nature === 'Liability' && (lNameLower.includes('supplier') || lNameLower.includes('vendor') || lNameLower.includes('creditor') || lNameLower.includes('সরবরাহকারী') || lNameLower.includes('পাওনাদার'))) {
            isCreditor = true;
          }
        }

        // 6. Broad classification for active party ledgers under Current Assets / Current Liabilities
        if (!isDebtor && !isCreditor) {
          if ((nature === 'Asset' || gLower.includes('current asset')) && turnoverInPeriod > 0) {
            isDebtor = true;
          } else if ((nature === 'Liability' || gLower.includes('current liabilit')) && turnoverInPeriod > 0) {
            isCreditor = true;
          }
        }
      }

      // Hard safety guard: Never allow nominal or expense accounts into Debtors or Creditors
      if (isExpenseOrNominal) {
        isDebtor = false;
        isCreditor = false;
      }

      if (isDebtor) {
        // Debtor: positive / Dr = normal outstanding (Green), negative / Cr = customer advance (Red)
        const isDr = balAsOfEnd >= 0;
        allDebtors.push({
          id: l.id,
          name: l.name || 'Customer Account',
          group: gName,
          rawBalance: balAsOfEnd,
          balance: absBal,
          isDr,
          turnover: turnoverInPeriod,
          address: fullAddress,
          addressWithCountry,
          addressWithoutCountry,
          phone: fullPhone,
          email: fullEmail
        });
      }

      if (isCreditor) {
        // Creditor: negative / Cr = normal payable to vendor (Red), positive / Dr = advance paid to vendor (Green)
        const isDr = balAsOfEnd > 0;
        allCreditors.push({
          id: l.id,
          name: l.name || 'Supplier Account',
          group: gName,
          rawBalance: balAsOfEnd,
          balance: absBal,
          isDr,
          turnover: turnoverInPeriod,
          address: fullAddress,
          addressWithCountry,
          addressWithoutCountry,
          phone: fullPhone,
          email: fullEmail
        });
      }
    });

    // Add Closing stock value to current assets and total assets
    totalAssets += closingStock;
    currentAssets += closingStock;

    // Trading Account metrics in selected period
    const totalTradingIncome = salesTotal + directIncome + closingStock;
    const totalTradingExpense = openingStock + purchaseTotal + directExpense;
    const grossProfit = totalTradingIncome - totalTradingExpense;
    const netProfit = grossProfit + indirectIncome - indirectExpense;

    // Financial Ratios as of periodEnd (null when denominator <= 0)
    const currentRatio: number | null = currentLiabilities > 0 ? (currentAssets / currentLiabilities) : null;
    const quickAssets = Math.max(0, currentAssets - closingStock);
    const quickRatio: number | null = currentLiabilities > 0 ? (quickAssets / currentLiabilities) : null;
    const netWorth = totalAssets - totalLiabilities;
    const debtEquityRatio: number | null = netWorth > 0 ? (totalLiabilities / netWorth) : null;
    const grossProfitMargin: number | null = salesTotal > 0 ? (grossProfit / salesTotal) * 100 : null;
    const netProfitMargin: number | null = salesTotal > 0 ? (netProfit / salesTotal) * 100 : null;
    const workingCapital = currentAssets - currentLiabilities;

    // Top Cost Centres: real expense heads sorted by amount in period
    const allCostCentres = Object.entries(costCenterBalances)
      .filter(([name, amount]) => amount > 0 && name.length > 1)
      .map(([name, amount]) => ({ name, amount: Math.abs(amount) }))
      .sort((a, b) => b.amount - a.amount);

    const topCostCentres = allCostCentres.slice(0, 5);

    // Sort All Debtors & Creditors by balance descending
    allDebtors.sort((a, b) => b.balance - a.balance);
    allCreditors.sort((a, b) => b.balance - a.balance);

    const topDebtors = allDebtors.slice(0, 5);
    const topCreditors = allCreditors.slice(0, 5);

    // 12-Month Real Monthly Trends (Jan through Dec)
    const monthlyTrends = MONTH_NAMES.map((m, idx) => ({
      month: m,
      monthIndex: idx,
      sales: 0,
      purchase: 0,
      payments: 0,
      receipts: 0,
      directExpense: 0,
      directIncome: 0,
      indirectExpense: 0,
      indirectIncome: 0,
      grossProfit: 0,
      netProfit: 0,
      inflows: 0,
      outflows: 0,
      totalVolume: 0
    }));

    vouchers.forEach(v => {
      const vDateObj = parseEntryDate(v.v_date || v.date, v.created_at);
      if (isNaN(vDateObj.getTime())) return;

      const mIdx = vDateObj.getMonth();
      if (mIdx >= 0 && mIdx < 12) {
        const amt = Number(v.total_amount || 0);
        const vType = (v.v_type || '').toLowerCase();
        const target = monthlyTrends[mIdx];
        const vEntries = entriesByVoucherId[v.id] || [];

        if (vType === 'sales') {
          target.sales += amt;
          if (vEntries.length > 0) {
            const cashDebits = vEntries
              .filter(e => cashBankLedgerIds.has(e.ledger_id))
              .reduce((sum, e) => sum + Math.max(0, Number(e.debit || 0) - Number(e.credit || 0)), 0);
            target.inflows += cashDebits;
          } else if (v.party_ledger_id && cashBankLedgerIds.has(v.party_ledger_id)) {
            target.inflows += amt;
          }
        } else if (vType === 'purchase') {
          target.purchase += amt;
          if (vEntries.length > 0) {
            const cashCredits = vEntries
              .filter(e => cashBankLedgerIds.has(e.ledger_id))
              .reduce((sum, e) => sum + Math.max(0, Number(e.credit || 0) - Number(e.debit || 0)), 0);
            target.outflows += cashCredits;
          } else if (v.party_ledger_id && cashBankLedgerIds.has(v.party_ledger_id)) {
            target.outflows += amt;
          }
        } else if (vType === 'payment') {
          target.payments += amt;
          target.outflows += amt;
        } else if (vType === 'receipt') {
          target.receipts += amt;
          target.inflows += amt;
        }
        target.totalVolume = target.inflows + target.outflows;
      }
    });

    allVoucherEntries.forEach(entry => {
      const v = voucherMap[entry.voucher_id] || {};
      const entryDateObj = parseEntryDate(entry.date || entry.v_date || v.v_date || v.date, entry.created_at || v.created_at);
      if (isNaN(entryDateObj.getTime())) return;
      const mIdx = entryDateObj.getMonth();
      if (mIdx < 0 || mIdx >= 12) return;

      const l = ledgerByIdMap[entry.ledger_id];
      if (!l) return;
      const grp = ledgerGroupMap[l.group_id] || l.ledger_groups;
      const gName = (grp?.name || l.group_name || l.group || '').toLowerCase();
      const nature = (l.nature || grp?.nature || l.ledger_groups?.nature || '').trim();
      const debit = Number(entry.debit || 0);
      const credit = Number(entry.credit || 0);
      const target = monthlyTrends[mIdx];

      if (gName.includes('sales accounts') || (nature === 'Income' && gName.includes('sales'))) {
        // Sales turnover comes from sales vouchers when present
      } else if (gName.includes('purchase accounts') || (nature === 'Expense' && gName.includes('purchase'))) {
        // Purchase volume comes from purchase vouchers when present
      } else if (gName.includes('direct expense') || (nature === 'Expense' && gName.includes('direct'))) {
        target.directExpense += Math.max(0, debit - credit);
      } else if (gName.includes('direct income') || (nature === 'Income' && gName.includes('direct'))) {
        target.directIncome += Math.max(0, credit - debit);
      } else if (isExpenseLedger(l) || nature === 'Expense' || gName.includes('expense')) {
        target.indirectExpense += Math.max(0, debit - credit);
      } else if (isIncomeLedger(l) || nature === 'Income' || gName.includes('income')) {
        target.indirectIncome += Math.max(0, credit - debit);
      }
    });

    monthlyTrends.forEach(m => {
      m.grossProfit = m.sales + m.directIncome - m.purchase - m.directExpense;
      m.netProfit = m.grossProfit + m.indirectIncome - m.indirectExpense;
    });

    return {
      salesTotal,
      purchaseTotal,
      directExpense,
      directIncome,
      indirectExpense,
      indirectIncome,
      openingStock,
      closingStock,
      grossProfit,
      netProfit,
      totalAssets,
      totalLiabilities,
      currentAssets,
      currentLiabilities,
      netWorth,
      currentRatio,
      quickRatio,
      debtEquityRatio,
      grossProfitMargin,
      netProfitMargin,
      workingCapital,
      allDebtors,
      allCreditors,
      topDebtors,
      topCreditors,
      allCostCentres,
      topCostCentres,
      monthlyTrends
    };
  }, [ledgers, items, vouchers, allVoucherEntries, voucherMap, periodVouchers, periodStart, periodEnd, ledgerGroups, inventoryAnalytics.openingStockValuation, inventoryAnalytics.closingStockValuation]);

  // ==========================================
  // 3. LIQUIDITY & BANKING TELEMETRY (Client-side Computed from Period)
  // ==========================================
  const bankingAnalytics = useMemo(() => {
    let totalCash = 0;
    let totalBank = 0;

    const cashAccounts: { name: string; balance: number }[] = [];
    const bankAccounts: { name: string; balance: number }[] = [];
    const cashBankLedgerIds = new Set<string>();

    const biLedgerGroupMap: Record<string, any> = {};
    ledgerGroups.forEach(g => {
      if (g && g.id) biLedgerGroupMap[g.id] = g;
    });

    // Pre-index entries up to periodEnd
    const ledgerMovementUpToEnd: Record<string, number> = {};
    const entriesByVoucherId: Record<string, any[]> = {};
    allVoucherEntries.forEach(e => {
      if (e?.voucher_id) {
        if (!entriesByVoucherId[e.voucher_id]) entriesByVoucherId[e.voucher_id] = [];
        entriesByVoucherId[e.voucher_id].push(e);
      }
      const v = voucherMap[e.voucher_id] || {};
      const entryDateObj = parseEntryDate(e.date || e.v_date || v.v_date || v.date, e.created_at || v.created_at);
      const d = !isNaN(entryDateObj.getTime()) ? formatToYMD(entryDateObj) : '';
      if (!d || d <= periodEnd) {
        const lId = e.ledger_id;
        if (!lId) return;
        const debit = Number(e.debit || 0);
        const credit = Number(e.credit || 0);
        ledgerMovementUpToEnd[lId] = (ledgerMovementUpToEnd[lId] || 0) + (debit - credit);
      }
    });

    ledgers.forEach(l => {
      const opBal = Number(l.opening_balance || 0);
      const movement = ledgerMovementUpToEnd[l.id];
      const bal = movement !== undefined ? (opBal + movement) : Number(l.current_balance ?? opBal);
      const grp = biLedgerGroupMap[l.group_id] || l.ledger_groups;
      const gLower = (grp?.name || l.group_name || l.group || '').toLowerCase();
      const lLower = (l.name || '').toLowerCase();
      const nat = (l.nature || grp?.nature || l.ledger_groups?.nature || '').trim().toLowerCase();

      const isNonLiquidAccount =
        nat === 'expense' ||
        nat === 'income' ||
        nat === 'liability' ||
        gLower.includes('expense') ||
        gLower.includes('expence') ||
        gLower.includes('income') ||
        gLower.includes('loan') ||
        gLower.includes('bank od') ||
        gLower.includes('bank occ') ||
        gLower.includes('overdraft') ||
        lLower.includes('charge') ||
        lLower.includes('fee') ||
        lLower.includes('interest') ||
        lLower.includes('expense') ||
        lLower.includes('expence');

      const hasVerifiedAssetOrLiquidGroup =
        nat === 'asset' ||
        (nat === '' &&
          (gLower.includes('cash-in-hand') ||
            gLower.includes('cash in hand') ||
            gLower.includes('bank accounts') ||
            gLower.includes('bank account')));

      const isCashMatch =
        gLower.includes('cash-in-hand') ||
        gLower.includes('cash in hand') ||
        lLower.includes('cash in hand') ||
        lLower.includes('petty cash');
      const isBankMatch =
        gLower.includes('bank accounts') ||
        gLower.includes('bank account') ||
        lLower.includes('bank') ||
        lLower.includes('bkash') ||
        lLower.includes('nagad') ||
        lLower.includes('rocket');

      const isCash = !isNonLiquidAccount && hasVerifiedAssetOrLiquidGroup && isCashMatch;
      const isBank = !isNonLiquidAccount && hasVerifiedAssetOrLiquidGroup && !isCash && isBankMatch;

      if (isCash) {
        cashBankLedgerIds.add(l.id);
        totalCash += bal;
        cashAccounts.push({ name: l.name, balance: bal });
      } else if (isBank) {
        cashBankLedgerIds.add(l.id);
        totalBank += bal;
        bankAccounts.push({ name: l.name, balance: bal });
      }
    });

    // Recent banking vouchers strictly in selected period
    const recentActivities = periodVouchers
      .filter(v => ['receipt', 'payment', 'contra'].includes((v.v_type || '').toLowerCase()))
      .sort((a, b) => new Date(b.v_date || b.date || 0).getTime() - new Date(a.v_date || a.date || 0).getTime())
      .slice(0, 10);

    const totalLiquidity = totalCash + totalBank;

    const allLiquidAccounts = [
      ...cashAccounts.map(a => ({ ...a, type: 'Cash in Hand', color: '#10b981' })),
      ...bankAccounts.map(a => ({ ...a, type: 'Bank / MFS Account', color: '#3b82f6' }))
    ].sort((a, b) => b.balance - a.balance);

    const liquidityBreakdown = [
      { name: t('bi.cashInHand'), value: Math.max(0, totalCash), color: '#10b981' },
      { name: t('bi.bankAccounts'), value: Math.max(0, totalBank), color: '#3b82f6' }
    ];

    // Real Cash flow dynamics in selected period (excludes credit Sales/Purchase)
    let periodInflow = 0;
    let periodOutflow = 0;
    periodVouchers.forEach(v => {
      const amt = Number(v.total_amount || 0);
      const type = (v.v_type || '').toLowerCase();
      if (type === 'receipt') {
        periodInflow += amt;
      } else if (type === 'payment') {
        periodOutflow += amt;
      } else if (type === 'sales') {
        const vEntries = entriesByVoucherId[v.id] || [];
        if (vEntries.length > 0) {
          periodInflow += vEntries
            .filter(e => cashBankLedgerIds.has(e.ledger_id))
            .reduce((sum, e) => sum + Math.max(0, Number(e.debit || 0) - Number(e.credit || 0)), 0);
        } else if (v.party_ledger_id && cashBankLedgerIds.has(v.party_ledger_id)) {
          periodInflow += amt;
        }
      } else if (type === 'purchase') {
        const vEntries = entriesByVoucherId[v.id] || [];
        if (vEntries.length > 0) {
          periodOutflow += vEntries
            .filter(e => cashBankLedgerIds.has(e.ledger_id))
            .reduce((sum, e) => sum + Math.max(0, Number(e.credit || 0) - Number(e.debit || 0)), 0);
        } else if (v.party_ledger_id && cashBankLedgerIds.has(v.party_ledger_id)) {
          periodOutflow += amt;
        }
      }
    });

    const flowData = [
      { key: 'inflow', name: t('bi.totalInflow'), amount: periodInflow, color: '#10b981' },
      { key: 'outflow', name: t('bi.totalOutflow'), amount: periodOutflow, color: '#ef4444' }
    ];

    return {
      totalCash,
      totalBank,
      totalLiquidity,
      cashAccounts,
      bankAccounts,
      allLiquidAccounts,
      liquidityBreakdown,
      flowData,
      recentActivities
    };
  }, [ledgers, ledgerGroups, vouchers, allVoucherEntries, voucherMap, periodVouchers, periodEnd, t]);

  // Targeted verification function: queries raw source vouchers for top debtors & creditors
  const runTargetedVerification = async (silent = false) => {
    if (!user?.companyId || isVerifying) return;
    const debtors = accountingAnalytics.topDebtors || [];
    const creditors = accountingAnalytics.topCreditors || [];
    const targetIds = Array.from(new Set([...debtors.map(d => d.id), ...creditors.map(c => c.id)])).filter(Boolean);
    if (targetIds.length === 0) return;

    if (!silent) setIsVerifying(true);
    try {
      const results = await erpService.verifyTargetedLedgerBalances(user.companyId, targetIds);
      const adjustedCount = Object.values(results || {}).filter((r: any) => r && r.adjusted).length;
      setVerificationStats({
        verifiedAt: new Date(),
        adjustedCount,
        checkedCount: targetIds.length
      });
      if (adjustedCount > 0) {
        const freshLedgers = await erpService.getLedgers(user.companyId, true);
        setLedgers(freshLedgers);
      }
    } catch (err) {
      console.warn('Targeted verification error:', err);
    } finally {
      if (!silent) setIsVerifying(false);
    }
  };

  const getFilteredMonthlyData = (data: any[], range: ChartRangeOption) => {
    if (range === 'JAN-JUN') return data.slice(0, 6);
    if (range === 'JUL-DEC') return data.slice(6, 12);
    return data;
  };

  const renderRangeDropdown = (value: ChartRangeOption, onChange: (val: ChartRangeOption) => void) => (
    <div className="relative inline-flex items-center" onClick={e => e.stopPropagation()}>
      <select
        value={value}
        onChange={e => onChange(e.target.value as ChartRangeOption)}
        className="bg-muted/70 hover:bg-muted text-foreground border border-border text-[9px] font-bold uppercase rounded px-2.5 py-1 pr-6 cursor-pointer outline-none focus:ring-1 focus:ring-primary appearance-none transition-colors"
      >
        <option value="12 MONTHS">{t('biWb.range12Months')}</option>
        <option value="JAN-JUN">{t('biWb.rangeJanJun')}</option>
        <option value="JUL-DEC">{t('biWb.rangeJulDec')}</option>
      </select>
      <ChevronDown className="w-3 h-3 text-muted-foreground absolute right-1.5 pointer-events-none" />
    </div>
  );

  // Derived state for the detailed modal
  const modalBaseList = useMemo(() => {
    if (!ledgerModalType) return [];
    return ledgerModalType === 'debtors' ? accountingAnalytics.allDebtors : accountingAnalytics.allCreditors;
  }, [ledgerModalType, accountingAnalytics.allDebtors, accountingAnalytics.allCreditors]);

  const modalFilteredList = useMemo(() => {
    let list = modalBaseList;
    if (modalSearchQuery.trim()) {
      const q = modalSearchQuery.toLowerCase().trim();
      list = list.filter(item => 
        (item.name || '').toLowerCase().includes(q) ||
        (item.group || '').toLowerCase().includes(q) ||
        (item.address || '').toLowerCase().includes(q) ||
        (item.phone || '').toLowerCase().includes(q) ||
        (item.email || '').toLowerCase().includes(q)
      );
    }
    const limit = ledgerLimitOption === 'custom' 
      ? Math.max(1, customLedgerCount || list.length) 
      : parseInt(ledgerLimitOption, 10);
    return list.slice(0, limit);
  }, [modalBaseList, modalSearchQuery, ledgerLimitOption, customLedgerCount]);

  const generateAndExportPdf = async (mode: 'download' | 'print') => {
    if (!ledgerModalType) return;
    setIsExportingPdf(true);

    try {
      const isDebtors = ledgerModalType === 'debtors';
      const reportTitle = isDebtors ? t('bi.debtorsReportTitle') : t('bi.creditorsReportTitle');
      const fileName = `${isDebtors ? 'Sundry_Debtors' : 'Sundry_Creditors'}_Report_${periodStart}_to_${periodEnd}.pdf`;
      const legal = resolveCompanyLegalIdentity(settings);
      const companyTitle = (legal.companyName || '').toUpperCase();
      const companyAddress = legal.companyAddress || '';
      const companyPhone = legal.printPhone || '';
      const companyEmail = legal.printEmail || '';

      let totalDr = 0;
      let totalCr = 0;
      modalFilteredList.forEach(item => {
        if (item.isDr) totalDr += item.balance;
        else totalCr += item.balance;
      });

      const totalCols = 2 + (includeAddress ? 1 : 0) + (includePhone ? 1 : 0) + (includeEmail ? 1 : 0);

      // Multi-page balanced pagination filling content up to 1.2 in footer margin:
      // Page 1 has room for company header: 34 items
      // Subsequent pages: 38 items
      const page1Cap = 34;
      const otherPagesCap = 38;
      const pages: typeof modalFilteredList[] = [];
      const listCopy = [...modalFilteredList];

      if (listCopy.length <= page1Cap + 1) {
        pages.push(listCopy);
      } else {
        pages.push(listCopy.splice(0, page1Cap));
        while (listCopy.length > 0) {
          if (listCopy.length <= otherPagesCap + 1) {
            pages.push(listCopy.splice(0, listCopy.length));
            break;
          }
          pages.push(listCopy.splice(0, otherPagesCap));
        }
      }

      const totalPages = pages.length;

      const pagesHtml = pages.map((pageItems, pageIdx) => {
        const pageNum = pageIdx + 1;
        const isFirstPage = pageNum === 1;
        let startSerial = 0;
        for (let p = 0; p < pageIdx; p++) {
          startSerial += pages[p].length;
        }

        const rowsHtml = pageItems.map((item, idx) => {
          const serial = startSerial + idx + 1;
          const balanceColor = item.isDr ? '#059669' : '#dc2626';
          const addrText = includeCountry ? (item.addressWithCountry || '—') : (item.addressWithoutCountry || '—');
          return `
            <tr style="height: 24px;">
              <td style="text-align: center; vertical-align: middle; color: #475569; font-size: 8.5px; padding: 4px 6px 5.5px 6px; border-bottom: 1px solid #e2e8f0; line-height: 1.15; box-sizing: border-box;">${serial}</td>
              <td style="text-align: left; vertical-align: middle; font-weight: 700; color: #0f172a; font-size: 8.5px; padding: 4px 6px 5.5px 6px; border-bottom: 1px solid #e2e8f0; line-height: 1.15; box-sizing: border-box;">${item.name}</td>
              ${includeAddress ? `<td style="text-align: left; vertical-align: middle; color: #334155; font-size: 8.5px; padding: 4px 6px 5.5px 6px; border-bottom: 1px solid #e2e8f0; line-height: 1.15; box-sizing: border-box;">${addrText}</td>` : ''}
              ${includePhone ? `<td style="text-align: left; vertical-align: middle; color: #334155; font-size: 8.5px; font-family: monospace; padding: 4px 6px 5.5px 6px; border-bottom: 1px solid #e2e8f0; line-height: 1.15; box-sizing: border-box;">${item.phone || '—'}</td>` : ''}
              ${includeEmail ? `<td style="text-align: left; vertical-align: middle; color: #334155; font-size: 8.5px; padding: 4px 6px 5.5px 6px; border-bottom: 1px solid #e2e8f0; line-height: 1.15; box-sizing: border-box;">${item.email || '—'}</td>` : ''}
              <td style="text-align: right; vertical-align: middle; font-weight: 700; font-family: monospace; font-size: 9px; color: ${balanceColor}; padding: 4px 6px 5.5px 6px; border-bottom: 1px solid #e2e8f0; white-space: nowrap; line-height: 1.15; box-sizing: border-box;">
                ${currencySymbol} ${formatNumber(item.balance)} <span style="font-size: 8px; font-weight: 700;">${item.isDr ? 'Dr' : 'Cr'}</span>
              </td>
            </tr>
          `;
        }).join('');

        return `
          <div class="pdf-page" style="width: 794px; height: 1123px; box-sizing: border-box; padding: 48px 29px 115px 29px; background: #ffffff; position: relative; overflow: hidden; display: flex; flex-direction: column;">
            <!-- Top Page Header -->
            <div style="position: relative; border-bottom: ${isFirstPage ? '2px solid #0f172a' : '1px solid #cbd5e1'}; padding-bottom: ${isFirstPage ? '8px' : '5px'}; margin-bottom: 8px; text-align: center;">
              <!-- Page Number strictly at top-right corner as per persistent instructions -->
              <div style="position: absolute; top: 0; right: 0; font-size: 9.5px; font-weight: 700; font-family: monospace; color: #475569;">
                ${t('bi.pageLabel')} ${pageNum}
              </div>

              ${isFirstPage ? `
                <div style="font-size: 17px; font-weight: 800; letter-spacing: 0.5px; color: #0f172a; text-transform: uppercase; line-height: 1.25;">
                  ${companyTitle}
                </div>
                ${companyAddress ? `<div style="font-size: 9px; color: #475569; margin-top: 2px; line-height: 1.3;">${companyAddress}</div>` : ''}
                ${(companyPhone || companyEmail) ? `<div style="font-size: 8.5px; color: #475569; margin-top: 2px;">${[companyPhone && `${t('bi.telLabel')}: ${companyPhone}`, companyEmail && `${t('bi.emailLabel')}: ${companyEmail}`].filter(Boolean).join(' | ')}</div>` : ''}
                <div style="font-size: 13px; font-weight: 800; margin-top: 6px; letter-spacing: 0.5px; text-transform: uppercase; color: #0f172a;">
                  ${reportTitle}
                </div>
                <div style="font-size: 9.5px; font-weight: 600; color: #475569; margin-top: 3px;">
                  ${t('bi.periodLabel')}: ${periodStart} - ${periodEnd}
                </div>
              ` : `
                <div style="display: flex; justify-content: space-between; align-items: baseline; padding-right: 50px;">
                  <span style="font-size: 11px; font-weight: 800; text-transform: uppercase; color: #0f172a;">
                    ${companyTitle} &mdash; ${reportTitle}
                  </span>
                  <span style="font-size: 9px; font-weight: 600; color: #64748b;">
                    ${t('bi.periodLabel')}: ${periodStart} - ${periodEnd}
                  </span>
                </div>
              `}
            </div>

            <!-- Table with repeated Table Header on Every Page -->
            <table style="width: 100%; border-collapse: collapse; margin-top: 2px;">
              <thead>
                <tr>
                  <th style="width: 32px; text-align: center; vertical-align: middle; padding: 6px 5px; border-top: 1.5px solid #0f172a; border-bottom: 1.5px solid #0f172a; font-size: 8.5px; font-weight: 800; text-transform: uppercase; background-color: #f8fafc; color: #0f172a;">#</th>
                  <th style="text-align: left; vertical-align: middle; padding: 6px 5px; border-top: 1.5px solid #0f172a; border-bottom: 1.5px solid #0f172a; font-size: 8.5px; font-weight: 800; text-transform: uppercase; background-color: #f8fafc; color: #0f172a;">${isDebtors ? t('bi.customerDebtor') : t('bi.supplierCreditor')}</th>
                  ${includeAddress ? `<th style="text-align: left; vertical-align: middle; padding: 6px 5px; border-top: 1.5px solid #0f172a; border-bottom: 1.5px solid #0f172a; font-size: 8.5px; font-weight: 800; text-transform: uppercase; background-color: #f8fafc; color: #0f172a;">${t('bi.colAddress')}</th>` : ''}
                  ${includePhone ? `<th style="text-align: left; vertical-align: middle; padding: 6px 5px; border-top: 1.5px solid #0f172a; border-bottom: 1.5px solid #0f172a; font-size: 8.5px; font-weight: 800; text-transform: uppercase; background-color: #f8fafc; color: #0f172a;">${t('bi.colPhone')}</th>` : ''}
                  ${includeEmail ? `<th style="text-align: left; vertical-align: middle; padding: 6px 5px; border-top: 1.5px solid #0f172a; border-bottom: 1.5px solid #0f172a; font-size: 8.5px; font-weight: 800; text-transform: uppercase; background-color: #f8fafc; color: #0f172a;">${t('bi.colEmail')}</th>` : ''}
                  <th style="text-align: right; vertical-align: middle; padding: 6px 5px; border-top: 1.5px solid #0f172a; border-bottom: 1.5px solid #0f172a; font-size: 8.5px; font-weight: 800; text-transform: uppercase; background-color: #f8fafc; color: #0f172a;">${t('reports.closingBalance')}</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
        `;
      }).join('');

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.left = '-9999px';
      iframe.style.top = '0';
      iframe.style.width = '794px';
      iframe.style.height = '1200px';
      iframe.style.border = 'none';
      document.body.appendChild(iframe);

      const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!iframeDoc) throw new Error('Could not access iframe document');

      iframeDoc.open();
      iframeDoc.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8" />
          <title>${reportTitle}</title>
          <style>
            * { box-sizing: border-box; }
            body { margin: 0; padding: 0; background: #ffffff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Courier New", monospace; }
          </style>
        </head>
        <body>
          ${pagesHtml}
        </body>
        </html>
      `);
      iframeDoc.close();

      await new Promise(r => setTimeout(r, 400));

      const html2canvasModule: any = await import('html2canvas');
      const html2canvas = html2canvasModule.default || html2canvasModule;

      const pageElements = iframeDoc.querySelectorAll('.pdf-page');
      const pdf = new jsPDF('portrait', 'mm', 'a4');

      for (let i = 0; i < pageElements.length; i++) {
        if (i > 0) pdf.addPage();
        const canvas = await html2canvas(pageElements[i] as HTMLElement, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          windowWidth: 794
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.98);
        pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
      }

      iframe.remove();

      if (mode === 'download') {
        pdf.save(fileName);
      } else {
        // Print mode: invoke native print directly on the identical PDF blob
        const pdfBlob = pdf.output('blob');
        const blobUrl = URL.createObjectURL(pdfBlob);
        let blobRevoked = false;
        const cleanupPrintResources = (frame?: HTMLIFrameElement) => {
          if (frame && document.body.contains(frame)) {
            document.body.removeChild(frame);
          }
          if (!blobRevoked) {
            blobRevoked = true;
            URL.revokeObjectURL(blobUrl);
          }
        };

        const printIframe = document.createElement('iframe');
        printIframe.style.position = 'fixed';
        printIframe.style.left = '-9999px';
        printIframe.style.top = '0';
        printIframe.style.width = '1000px';
        printIframe.style.height = '1000px';
        printIframe.style.border = '0';
        printIframe.src = blobUrl;
        document.body.appendChild(printIframe);

        const fallbackTimer = window.setTimeout(() => cleanupPrintResources(printIframe), 15000);

        printIframe.onload = () => {
          try {
            printIframe.contentWindow?.focus();
            printIframe.contentWindow?.print();
          } catch (e) {
            console.warn('Direct iframe print unavailable; falling back to PDF download:', e);
            pdf.save(fileName);
          }
          window.setTimeout(() => {
            window.clearTimeout(fallbackTimer);
            cleanupPrintResources(printIframe);
          }, 3500);
        };
      }
    } catch (err) {
      console.error('Failed to generate PDF:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const exportGraphModalPdf = async (mode: 'download' | 'print') => {
    if (!activeGraphModal) return;
    setIsExportingGraphPdf(true);

    try {
      // 1. Capture the visual graph from the modal DOM
      const chartContainer = document.getElementById('bi-modal-graph-capture-container');
      let chartImgData = '';
      if (chartContainer) {
        const html2canvasModule: any = await import('html2canvas');
        const html2canvas = html2canvasModule.default || html2canvasModule;
        const chartCanvas = await html2canvas(chartContainer, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          onclone: (clonedDoc: Document) => {
            const el = clonedDoc.getElementById('bi-modal-graph-capture-container');
            if (el) {
              el.style.backgroundColor = '#ffffff';
              el.style.color = '#0f172a';
              const texts = el.querySelectorAll('text, tspan');
              texts.forEach((t: any) => {
                t.style.fill = '#1e293b';
              });
              const grids = el.querySelectorAll('.recharts-cartesian-grid line');
              grids.forEach((g: any) => {
                g.style.stroke = '#cbd5e1';
              });
            }
          }
        });
        chartImgData = chartCanvas.toDataURL('image/jpeg', 0.95);
      }

      // 2. Configure report metadata, KPIs and table data based on active modal type
      const legal = resolveCompanyLegalIdentity(settings);
      const companyTitle = (legal.companyName || '').toUpperCase();
      const companyAddress = legal.companyAddress || '';
      const companyPhone = legal.printPhone || '';
      const companyEmail = legal.printEmail || '';

      let reportTitle = '';
      let filePrefix = '';
      let kpiBoxes: { label: string; value: string }[] = [];
      let tableHeaders: string[] = [];
      let tableRows: { cols: (string | number)[]; isRightAligned: boolean[] }[] = [];

      if (activeGraphModal === 'sales_purchase') {
        reportTitle = t('bi.pdfTitle.sales_purchase');
        filePrefix = 'Sales_Purchase_Trend';
        kpiBoxes = [
          { label: t('bi.grossSales'), value: `${currencySymbol} ${formatNumber(accountingAnalytics.salesTotal)}` },
          { label: t('bi.grossPurchases'), value: `${currencySymbol} ${formatNumber(accountingAnalytics.purchaseTotal)}` },
          { label: t('bi.tradeMargin'), value: `${currencySymbol} ${formatNumber(accountingAnalytics.salesTotal - accountingAnalytics.purchaseTotal)}` },
          { label: t('bi.totalTurnoverVolume'), value: `${currencySymbol} ${formatNumber(accountingAnalytics.salesTotal + accountingAnalytics.purchaseTotal)}` }
        ];
        tableHeaders = ['#', t('bi.month'), t('biWb.salesTurnover'), t('biWb.purchaseVolume'), t('bi.tradeMargin')];
        tableRows = getFilteredMonthlyData(accountingAnalytics.monthlyTrends, graphModalRange).map((m, idx) => ({
          cols: [
            idx + 1,
            m.month,
            `${currencySymbol} ${formatNumber(m.sales)}`,
            `${currencySymbol} ${formatNumber(m.purchase)}`,
            `${currencySymbol} ${formatNumber(m.sales - m.purchase)}`
          ],
          isRightAligned: [false, false, true, true, true]
        }));
      } else if (activeGraphModal === 'profit_trend') {
        reportTitle = t('bi.pdfTitle.profit_trend');
        filePrefix = 'Profitability_Trend';
        kpiBoxes = [
          { label: t('bi.grossProfit'), value: `${currencySymbol} ${formatNumber(accountingAnalytics.grossProfit)}` },
          { label: t('bi.netProfit'), value: `${currencySymbol} ${formatNumber(accountingAnalytics.netProfit)}` },
          {
            label: t('bi.grossMarginPct'),
            value: accountingAnalytics.grossProfitMargin !== null ? `${accountingAnalytics.grossProfitMargin.toFixed(1)}%` : 'N/A'
          },
          {
            label: t('bi.netMarginPct'),
            value: accountingAnalytics.netProfitMargin !== null ? `${accountingAnalytics.netProfitMargin.toFixed(1)}%` : 'N/A'
          }
        ];
        tableHeaders = ['#', t('bi.month'), t('bi.grossProfit'), t('bi.netProfit'), t('bi.grossMarginPct')];
        tableRows = getFilteredMonthlyData(accountingAnalytics.monthlyTrends, graphModalRange).map((m, idx) => {
          const marginLabel = m.sales > 0 ? `${((m.grossProfit / m.sales) * 100).toFixed(1)}%` : 'N/A';
          return {
            cols: [
              idx + 1,
              m.month,
              `${currencySymbol} ${formatNumber(m.grossProfit)}`,
              `${currencySymbol} ${formatNumber(m.netProfit)}`,
              marginLabel
            ],
            isRightAligned: [false, false, true, true, true]
          };
        });
      } else if (activeGraphModal === 'cash_flow_volume') {
        reportTitle = t('bi.pdfTitle.cash_flow_volume');
        filePrefix = 'Cash_Flow_Volume';
        kpiBoxes = [
          { label: t('biWb.totalInflows'), value: `${currencySymbol} ${formatNumber(bankingAnalytics.flowData[0]?.amount || 0)}` },
          { label: t('biWb.totalOutflows'), value: `${currencySymbol} ${formatNumber(bankingAnalytics.flowData[1]?.amount || 0)}` },
          { label: t('bi.netFlow'), value: `${currencySymbol} ${formatNumber((bankingAnalytics.flowData[0]?.amount || 0) - (bankingAnalytics.flowData[1]?.amount || 0))}` },
          { label: t('bi.totalLiquidFunds'), value: `${currencySymbol} ${formatNumber(bankingAnalytics.totalLiquidity)}` }
        ];
        tableHeaders = ['#', t('bi.month'), t('bi.inflows'), t('bi.outflows'), t('bi.netFlow')];
        tableRows = getFilteredMonthlyData(accountingAnalytics.monthlyTrends, graphModalRange).map((m, idx) => ({
          cols: [
            idx + 1,
            m.month,
            `${currencySymbol} ${formatNumber(m.inflows)}`,
            `${currencySymbol} ${formatNumber(m.outflows)}`,
            `${currencySymbol} ${formatNumber(m.inflows - m.outflows)}`
          ],
          isRightAligned: [false, false, true, true, true]
        }));
      } else if (activeGraphModal === 'cost_centres') {
        reportTitle = t('bi.pdfTitle.cost_centres');
        filePrefix = 'Cost_Centre_Allocation';
        const totalAllocated = accountingAnalytics.allCostCentres?.reduce((s, c) => s + c.amount, 0) || 0;
        kpiBoxes = [
          { label: t('bi.allocatedExpenses'), value: `${currencySymbol} ${formatNumber(totalAllocated)}` },
          { label: t('bi.activeCostHeads'), value: `${accountingAnalytics.allCostCentres?.length || 0}` },
          { label: t('bi.topCostHead'), value: accountingAnalytics.topCostCentres[0]?.name || t('bi.noneLabel') },
          { label: t('bi.topHeadAmount'), value: `${currencySymbol} ${formatNumber(accountingAnalytics.topCostCentres[0]?.amount || 0)}` }
        ];
        tableHeaders = ['#', t('bi.costHeadLedger'), t('bi.allocatedAmount'), t('bi.sharePct')];
        const filtered = (accountingAnalytics.allCostCentres || []).filter(c => 
          !graphModalSearch.trim() || c.name.toLowerCase().includes(graphModalSearch.toLowerCase().trim())
        );
        tableRows = filtered.map((c, idx) => ({
          cols: [
            idx + 1,
            c.name,
            `${currencySymbol} ${formatNumber(c.amount)}`,
            `${totalAllocated > 0 ? ((c.amount / totalAllocated) * 100).toFixed(1) : '0.0'}%`
          ],
          isRightAligned: [false, false, true, true]
        }));
      } else if (activeGraphModal === 'stock_movement') {
        reportTitle = t('bi.pdfTitle.stock_movement');
        filePrefix = 'Stock_Movement_Report';
        kpiBoxes = [
          { label: t('bi.closingValuation'), value: `${currencySymbol} ${formatNumber(inventoryAnalytics.closingStockValuation)}` },
          { label: t('bi.openingValuation'), value: `${currencySymbol} ${formatNumber(inventoryAnalytics.openingStockValuation)}` },
          { label: t('bi.catalogItems'), value: `${inventoryAnalytics.totalItemsCount}` },
          { label: t('bi.totalInStockUnits'), value: formatQuantity(inventoryAnalytics.totalStockQty, 'Pcs') }
        ];
        tableHeaders = ['#', t('bi.month'), t('bi.valuation'), t('bi.inwardQty'), t('bi.outwardQty'), t('bi.netMovement')];
        tableRows = getFilteredMonthlyData(inventoryAnalytics.stockMonthlyTrends, graphModalRange).map((m, idx) => {
          const netM = m.inward - m.outward;
          return {
            cols: [
              idx + 1,
              m.month,
              `${currencySymbol} ${formatNumber(m.valuation)}`,
              `+${formatQuantity(m.inward, 'Pcs')}`,
              `-${formatQuantity(m.outward, 'Pcs')}`,
              `${netM >= 0 ? '+' : ''}${formatQuantity(netM, 'Pcs')}`
            ],
            isRightAligned: [false, false, true, true, true, true]
          };
        });
      } else if (activeGraphModal === 'stock_groups') {
        reportTitle = t('bi.pdfTitle.stock_groups');
        filePrefix = 'Stock_Groups_Report';
        kpiBoxes = [
          { label: t('bi.totalStockValue'), value: `${currencySymbol} ${formatNumber(inventoryAnalytics.totalStockValue)}` },
          { label: t('bi.stockGroups'), value: `${inventoryAnalytics.allStockGroups?.length || 0}` },
          { label: t('bi.catalogItems'), value: `${inventoryAnalytics.totalItemsCount}` },
          { label: t('bi.totalInStockUnits'), value: formatQuantity(inventoryAnalytics.totalStockQty, 'Pcs') }
        ];
        tableHeaders = ['#', t('bi.stockGroup'), t('bi.itemsCountCol'), t('bi.inStockQty'), t('bi.valuation'), t('bi.sharePct')];
        const filtered = (inventoryAnalytics.allStockGroups || []).filter(g =>
          !graphModalSearch.trim() || g.name.toLowerCase().includes(graphModalSearch.toLowerCase().trim())
        );
        tableRows = filtered.map((g, idx) => ({
          cols: [
            idx + 1,
            g.name,
            g.count,
            formatQuantity(g.qty, 'Pcs'),
            `${currencySymbol} ${formatNumber(g.value)}`,
            `${inventoryAnalytics.totalStockValue > 0 ? ((g.value / inventoryAnalytics.totalStockValue) * 100).toFixed(1) : '0.0'}%`
          ],
          isRightAligned: [false, false, true, true, true, true]
        }));
      } else if (activeGraphModal === 'stock_categories') {
        reportTitle = t('bi.pdfTitle.stock_categories');
        filePrefix = 'Stock_Categories_Report';
        kpiBoxes = [
          { label: t('bi.totalStockValue'), value: `${currencySymbol} ${formatNumber(inventoryAnalytics.totalStockValue)}` },
          { label: t('bi.categoriesRegistered'), value: `${inventoryAnalytics.allStockCategories?.length || 0}` },
          { label: t('bi.catalogItems'), value: `${inventoryAnalytics.totalItemsCount}` },
          { label: t('bi.totalInStockUnits'), value: formatQuantity(inventoryAnalytics.totalStockQty, 'Pcs') }
        ];
        tableHeaders = ['#', t('bi.categoryName'), t('bi.inStockQty'), t('bi.valuation'), t('bi.sharePct')];
        tableRows = modalFilteredCategories.map((c, idx) => ({
          cols: [
            idx + 1,
            c.name,
            formatQuantity(c.qty, 'Pcs'),
            `${currencySymbol} ${formatNumber(c.value)}`,
            `${inventoryAnalytics.totalStockValue > 0 ? ((c.value / inventoryAnalytics.totalStockValue) * 100).toFixed(1) : '0.0'}%`
          ],
          isRightAligned: [false, false, true, true, true]
        }));
      } else if (activeGraphModal === 'liquidity_composition') {
        reportTitle = t('bi.pdfTitle.liquidity_composition');
        filePrefix = 'Liquidity_Composition_Report';
        kpiBoxes = [
          { label: t('bi.totalLiquidFunds'), value: `${currencySymbol} ${formatNumber(bankingAnalytics.totalLiquidity)}` },
          { label: t('bi.cashInHand'), value: `${currencySymbol} ${formatNumber(bankingAnalytics.totalCash)}` },
          { label: t('bi.bankAccounts'), value: `${currencySymbol} ${formatNumber(bankingAnalytics.totalBank)}` },
          { label: t('bi.activeAccounts'), value: `${bankingAnalytics.allLiquidAccounts?.length || 0}` }
        ];
        tableHeaders = ['#', t('bi.accountName'), t('common.type'), t('bi.closingBalance'), t('bi.sharePct')];
        const filtered = (bankingAnalytics.allLiquidAccounts || []).filter(a =>
          !graphModalSearch.trim() || a.name.toLowerCase().includes(graphModalSearch.toLowerCase().trim())
        );
        tableRows = filtered.map((a, idx) => ({
          cols: [
            idx + 1,
            a.name,
            a.type === 'Cash in Hand' ? t('bi.cashInHand') : t('bi.bankAccounts'),
            `${currencySymbol} ${formatNumber(a.balance)}`,
            `${bankingAnalytics.totalLiquidity > 0 ? ((Math.max(0, a.balance) / bankingAnalytics.totalLiquidity) * 100).toFixed(1) : '0.0'}%`
          ],
          isRightAligned: [false, false, false, true, true]
        }));
      } else if (activeGraphModal === 'cash_flow_dynamics') {
        reportTitle = t('bi.pdfTitle.cash_flow_dynamics');
        filePrefix = 'Cash_Flow_Dynamics_Report';
        const inflowAmt = bankingAnalytics.flowData[0]?.amount || 0;
        const outflowAmt = bankingAnalytics.flowData[1]?.amount || 0;
        const totalFlow = inflowAmt + outflowAmt;
        kpiBoxes = [
          { label: t('bi.totalInflow'), value: `${currencySymbol} ${formatNumber(inflowAmt)}` },
          { label: t('bi.totalOutflow'), value: `${currencySymbol} ${formatNumber(outflowAmt)}` },
          { label: t('bi.netFlowPosition'), value: `${currencySymbol} ${formatNumber(inflowAmt - outflowAmt)}` },
          { label: t('bi.flowRatio'), value: outflowAmt > 0 ? `${(inflowAmt / outflowAmt).toFixed(2)} : 1` : 'N/A' }
        ];
        tableHeaders = ['#', t('bi.flowStream'), t('common.amount'), t('bi.sharePct')];
        tableRows = (bankingAnalytics.flowData || []).map((f, idx) => ({
          cols: [
            idx + 1,
            f.name,
            `${currencySymbol} ${formatNumber(f.amount)}`,
            `${totalFlow > 0 ? ((f.amount / totalFlow) * 100).toFixed(1) : '0.0'}%`
          ],
          isRightAligned: [false, false, true, true]
        }));
      }

      const fileName = `${filePrefix}_${periodStart}_to_${periodEnd}.pdf`;

      // 3. Multi-page Pagination: Page 1 with chart + KPIs + first 12 items; Page 2+ up to 34 items
      const page1Cap = chartImgData ? 12 : 28;
      const otherPagesCap = 34;
      const pages: typeof tableRows[] = [];
      const listCopy = [...tableRows];

      if (listCopy.length <= page1Cap) {
        pages.push(listCopy);
      } else {
        pages.push(listCopy.splice(0, page1Cap));
        while (listCopy.length > 0) {
          if (listCopy.length <= otherPagesCap) {
            pages.push(listCopy.splice(0, listCopy.length));
            break;
          }
          pages.push(listCopy.splice(0, otherPagesCap));
        }
      }

      const totalPages = pages.length;

      const pagesHtml = pages.map((pageItems, pageIdx) => {
        const pageNum = pageIdx + 1;
        const isFirstPage = pageNum === 1;

        const rowsHtml = pageItems.length > 0 ? pageItems.map(row => {
          return `
            <tr style="height: 24px;">
              ${row.cols.map((colVal, cIdx) => {
                const isRight = row.isRightAligned[cIdx];
                return `
                  <td style="text-align: ${isRight ? 'right' : 'left'}; vertical-align: middle; color: #1e293b; font-size: 8.5px; font-weight: ${isRight ? '700' : '500'}; font-family: ${isRight ? 'monospace' : 'inherit'}; padding: 4px 6px 5.5px 6px; border-bottom: 1px solid #e2e8f0; line-height: 1.15; box-sizing: border-box;">
                    ${colVal}
                  </td>
                `;
              }).join('')}
            </tr>
          `;
        }).join('') : `
          <tr>
            <td colspan="${tableHeaders.length}" style="text-align: center; padding: 20px; color: #64748b; font-size: 9px; font-style: italic;">
              ${t('common.noData')}
            </td>
          </tr>
        `;

        return `
          <div class="pdf-page" style="width: 794px; height: 1123px; box-sizing: border-box; padding: 48px 29px 115px 29px; background: #ffffff; position: relative; overflow: hidden; display: flex; flex-direction: column;">
            <!-- Top Page Header -->
            <div style="position: relative; border-bottom: ${isFirstPage ? '2px solid #0f172a' : '1px solid #cbd5e1'}; padding-bottom: ${isFirstPage ? '8px' : '5px'}; margin-bottom: 8px; text-align: center;">
              <!-- Single Page Number strictly at top-right corner as per persistent instructions -->
              <div style="position: absolute; top: 0; right: 0; font-size: 9.5px; font-weight: 700; font-family: monospace; color: #475569;">
                ${t('bi.pageLabel')} ${pageNum}
              </div>

              ${isFirstPage ? `
                <div style="font-size: 17px; font-weight: 800; letter-spacing: 0.5px; color: #0f172a; text-transform: uppercase; line-height: 1.25;">
                  ${companyTitle}
                </div>
                ${companyAddress ? `<div style="font-size: 9px; color: #475569; margin-top: 2px; line-height: 1.3;">${companyAddress}</div>` : ''}
                ${(companyPhone || companyEmail) ? `<div style="font-size: 8.5px; color: #475569; margin-top: 2px;">${[companyPhone && `${t('bi.telLabel')}: ${companyPhone}`, companyEmail && `${t('bi.emailLabel')}: ${companyEmail}`].filter(Boolean).join(' | ')}</div>` : ''}
                <div style="font-size: 13px; font-weight: 800; margin-top: 6px; letter-spacing: 0.5px; text-transform: uppercase; color: #0f172a;">
                  ${reportTitle}
                </div>
                <div style="font-size: 9.5px; font-weight: 600; color: #475569; margin-top: 3px;">
                  ${t('bi.periodLabel')}: ${periodStart} - ${periodEnd}
                </div>
              ` : `
                <div style="display: flex; justify-content: space-between; align-items: baseline; padding-right: 50px;">
                  <span style="font-size: 11px; font-weight: 800; text-transform: uppercase; color: #0f172a;">
                    ${companyTitle} &mdash; ${reportTitle}
                  </span>
                  <span style="font-size: 9px; font-weight: 600; color: #64748b;">
                    ${t('bi.periodLabel')}: ${periodStart} - ${periodEnd}
                  </span>
                </div>
              `}
            </div>

            <!-- Page 1 Visuals: 4-Box KPI Strip & High-Res Graph -->
            ${isFirstPage ? `
              <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 6px; margin-bottom: 10px;">
                ${kpiBoxes.map(b => `
                  <div style="border: 1px solid #cbd5e1; border-radius: 4px; padding: 6px 8px; background-color: #f8fafc;">
                    <div style="font-size: 7.5px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.3px;">${b.label}</div>
                    <div style="font-size: 11px; font-weight: 800; color: #0f172a; margin-top: 2px; font-family: monospace;">${b.value}</div>
                  </div>
                `).join('')}
              </div>

              ${chartImgData ? `
                <div style="text-align: center; margin-bottom: 10px; border: 1px solid #e2e8f0; border-radius: 4px; padding: 6px; background: #ffffff;">
                  <img src="${chartImgData}" style="max-height: 240px; width: 100%; object-fit: contain;" />
                </div>
              ` : ''}
            ` : ''}

            <!-- Table with repeated Table Header on Every Page -->
            <table style="width: 100%; border-collapse: collapse; margin-top: 4px;">
              <thead>
                <tr>
                  ${tableHeaders.map((header, hIdx) => {
                    const isRight = hIdx >= 2;
                    return `
                      <th style="text-align: ${isRight ? 'right' : 'left'}; vertical-align: middle; padding: 6px 6px; border-top: 1.5px solid #0f172a; border-bottom: 1.5px solid #0f172a; font-size: 8.5px; font-weight: 800; text-transform: uppercase; background-color: #f8fafc; color: #0f172a;">
                        ${header}
                      </th>
                    `;
                  }).join('')}
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
        `;
      }).join('');

      // 4. Render into isolated hidden iframe for html2canvas & jsPDF
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.left = '-9999px';
      iframe.style.top = '0';
      iframe.style.width = '794px';
      iframe.style.height = '1200px';
      iframe.style.border = 'none';
      document.body.appendChild(iframe);

      const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!iframeDoc) throw new Error('Could not access iframe document');

      iframeDoc.open();
      iframeDoc.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8" />
          <title>${reportTitle}</title>
          <style>
            * { box-sizing: border-box; }
            body { margin: 0; padding: 0; background: #ffffff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Courier New", monospace; }
          </style>
        </head>
        <body>
          ${pagesHtml}
        </body>
        </html>
      `);
      iframeDoc.close();

      await new Promise(r => setTimeout(r, 450));

      const html2canvasModule: any = await import('html2canvas');
      const html2canvas = html2canvasModule.default || html2canvasModule;

      const pageElements = iframeDoc.querySelectorAll('.pdf-page');
      const pdf = new jsPDF('portrait', 'mm', 'a4');

      for (let i = 0; i < pageElements.length; i++) {
        if (i > 0) pdf.addPage();
        const canvas = await html2canvas(pageElements[i] as HTMLElement, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          windowWidth: 794
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.98);
        pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
      }

      iframe.remove();

      // 5. Download or Native Print using the identical PDF blob generator
      if (mode === 'download') {
        pdf.save(fileName);
      } else {
        const pdfBlob = pdf.output('blob');
        const blobUrl = URL.createObjectURL(pdfBlob);
        let blobRevoked = false;
        const cleanupPrintResources = (frame?: HTMLIFrameElement) => {
          if (frame && document.body.contains(frame)) {
            document.body.removeChild(frame);
          }
          if (!blobRevoked) {
            blobRevoked = true;
            URL.revokeObjectURL(blobUrl);
          }
        };

        const printIframe = document.createElement('iframe');
        printIframe.style.position = 'fixed';
        printIframe.style.left = '-9999px';
        printIframe.style.top = '0';
        printIframe.style.width = '1000px';
        printIframe.style.height = '1000px';
        printIframe.style.border = '0';
        printIframe.src = blobUrl;
        document.body.appendChild(printIframe);

        const fallbackTimer = window.setTimeout(() => cleanupPrintResources(printIframe), 15000);

        printIframe.onload = () => {
          try {
            printIframe.contentWindow?.focus();
            printIframe.contentWindow?.print();
          } catch (e) {
            console.warn('Direct iframe print unavailable; falling back to PDF download:', e);
            pdf.save(fileName);
          }
          window.setTimeout(() => {
            window.clearTimeout(fallbackTimer);
            cleanupPrintResources(printIframe);
          }, 3500);
        };
      }
    } catch (err) {
      console.error('Failed to export graph modal report:', err);
    } finally {
      setIsExportingGraphPdf(false);
    }
  };

  const modalFilteredCategories = useMemo(() => {
    if (!categoryModalSearch.trim()) return inventoryAnalytics.allStockCategories;
    const q = categoryModalSearch.toLowerCase();
    return inventoryAnalytics.allStockCategories.filter(c => c.name.toLowerCase().includes(q));
  }, [inventoryAnalytics.allStockCategories, categoryModalSearch]);

  const handleExportActiveTabExcel = () => {
    const subtitle = `${t('bi.period')}: ${periodStart} - ${periodEnd}`;
    if (activeTab === 'accounting') {
      exportStructuredExcel({
        fileName: `BI_Accounting_${periodStart}_to_${periodEnd}`,
        sheetName: 'Accounting BI',
        title: t('bi.accounting'),
        subtitle,
        headers: ['#', t('bi.customerDebtor'), t('common.group'), t('reports.closingBalance'), 'Dr/Cr'],
        rows: accountingAnalytics.allDebtors.map((d, idx) => ({
          '#': idx + 1,
          [t('bi.customerDebtor')]: d.name,
          [t('common.group')]: d.group,
          [t('reports.closingBalance')]: d.balance,
          'Dr/Cr': d.isDr ? 'Dr' : 'Cr',
        })),
        settings,
        company,
      });
    } else if (activeTab === 'inventory') {
      exportStructuredExcel({
        fileName: `BI_Inventory_${periodStart}_to_${periodEnd}`,
        sheetName: 'Inventory BI',
        title: t('bi.inventory'),
        subtitle,
        headers: ['#', t('common.itemName'), t('bi.inStockQty'), t('bi.valuation')],
        rows: inventoryAnalytics.sortedStockItems.map((it, idx) => ({
          '#': idx + 1,
          [t('common.itemName')]: it.name,
          [t('bi.inStockQty')]: it.stock,
          [t('bi.valuation')]: it.value,
        })),
        settings,
        company,
      });
    } else {
      exportStructuredExcel({
        fileName: `BI_Banking_${periodStart}_to_${periodEnd}`,
        sheetName: 'Banking BI',
        title: t('bi.bankAndCash'),
        subtitle,
        headers: ['#', t('common.date'), t('biWb.colVoucherType'), t('biWb.colParticulars'), t('common.amount')],
        rows: bankingAnalytics.recentActivities.map((v, idx) => ({
          '#': idx + 1,
          [t('common.date')]: v.v_date || v.date || 'N/A',
          [t('biWb.colVoucherType')]: v.v_type || 'Voucher',
          [t('biWb.colParticulars')]: v.party_ledger_name || v.particulars || '',
          [t('common.amount')]: Number(v.total_amount) || 0,
        })),
        settings,
        company,
      });
    }
  };

  const handleResetFilters = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    setPeriodStart(`${year}-${month}-01`);
    setPeriodEnd(formatToYMD(now));
  };

  if (loading && !isWorkbenchMode) {
    return <SkeletonLoader type="cards" pageKey="analytics" />;
  }

  return (
    <>
      {isWorkbenchMode ? (
        <BusinessIntelligenceWorkbench
          activeTab={activeTab}
          onTabChange={setActiveTab}
          periodStart={periodStart}
          periodEnd={periodEnd}
          onPeriodStartChange={setPeriodStart}
          onPeriodEndChange={setPeriodEnd}
          currencySymbol={currencySymbol}
          loading={loading}
          theme={theme}
          accountingAnalytics={accountingAnalytics}
          inventoryAnalytics={inventoryAnalytics}
          bankingAnalytics={bankingAnalytics}
          salesTrendRange={salesTrendRange}
          onSalesTrendRangeChange={setSalesTrendRange}
          profitTrendRange={profitTrendRange}
          onProfitTrendRangeChange={setProfitTrendRange}
          volumeTrendRange={volumeTrendRange}
          onVolumeTrendRangeChange={setVolumeTrendRange}
          stockTrendRange={stockTrendRange}
          onStockTrendRangeChange={setStockTrendRange}
          stockSortBy={stockSortBy}
          onStockSortByChange={setStockSortBy}
          isVerifying={isVerifying}
          verificationStats={verificationStats}
          onRunTargetedVerification={() => runTargetedVerification(false)}
          onRefresh={() => setRefreshKey((prev) => prev + 1)}
          onResetFilters={handleResetFilters}
          onOpenLedgerModal={(type) => {
            setLedgerModalType(type);
            setModalSearchQuery('');
          }}
          onOpenGraphModal={(modal, defaultRange) => {
            setActiveGraphModal(modal);
            if (defaultRange) setGraphModalRange(defaultRange);
            setGraphModalSearch('');
          }}
          onExportActiveTabExcel={handleExportActiveTabExcel}
          onNavigate={navigate}
          isModalOpen={Boolean(ledgerModalType || activeGraphModal)}
          categoryColors={CATEGORY_COLORS}
        />
      ) : (
        <div className="flex flex-col h-full bg-background transition-colors font-mono tracking-tight overflow-hidden">
      {/* 1. Permanent/Fixed Header: Tabs on Left & Period on Right */}
      <div className="shrink-0 bg-background/95 backdrop-blur-md border-b border-border shadow-xs px-4 lg:px-6 py-2.5 z-30">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          {/* Left: Navigation Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setActiveTab('accounting')}
              className={cn(
                "px-3.5 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap",
                activeTab === 'accounting'
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              )}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>{t('bi.accounting')}</span>
            </button>

            <button
              onClick={() => setActiveTab('inventory')}
              className={cn(
                "px-3.5 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap",
                activeTab === 'inventory'
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              )}
            >
              <Package className="w-3.5 h-3.5" />
              <span>{t('bi.inventory')}</span>
            </button>

            <button
              onClick={() => setActiveTab('banking')}
              className={cn(
                "px-3.5 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap",
                activeTab === 'banking'
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              )}
            >
              <Landmark className="w-3.5 h-3.5" />
              <span>{t('bi.bankAndCash')}</span>
            </button>
          </div>

          {/* Right: Period Selector & Refresh */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 bg-muted/40 border border-border px-2.5 py-1 rounded">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="text-[10px] font-bold text-muted-foreground uppercase">{t('bi.period')}</span>
              <DateInput
                value={periodStart}
                onChange={setPeriodStart}
                ariaLabel={t('bi.period')}
                compact
                hideCalendarIcon
                className="w-[88px] shrink-0"
                inputClassName="bg-transparent text-[11px] border-0 focus:ring-0 p-0 h-5 font-mono text-foreground"
              />
              <span className="text-muted-foreground text-xs font-bold">-</span>
              <DateInput
                value={periodEnd}
                onChange={setPeriodEnd}
                ariaLabel={t('bi.period')}
                compact
                hideCalendarIcon
                className="w-[88px] shrink-0"
                inputClassName="bg-transparent text-[11px] border-0 focus:ring-0 p-0 h-5 font-mono text-foreground"
              />
            </div>

            <button
              onClick={() => runTargetedVerification(false)}
              disabled={isVerifying || loading}
              className={cn(
                "p-1.5 rounded transition-all cursor-pointer flex items-center gap-1.5 text-[11px] uppercase font-bold px-3 border shadow-xs",
                verificationStats.verifiedAt 
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20" 
                  : "bg-muted/50 hover:bg-muted text-foreground border-border"
              )}
              title={verificationStats.verifiedAt 
                ? `Targeted verified against source voucher entries at ${verificationStats.verifiedAt.toLocaleTimeString()} (${verificationStats.checkedCount} checked, ${verificationStats.adjustedCount} synchronized)` 
                : "Re-calculate and verify top ledger balances directly from source voucher entries"}
            >
              {isVerifying ? (
                <RotateCw className="w-3.5 h-3.5 animate-spin text-primary" />
              ) : verificationStats.verifiedAt ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-primary" />
              )}
              <span>{isVerifying ? t('bi.verifying') : verificationStats.verifiedAt ? t('bi.verified') : t('bi.verifyBalances')}</span>
            </button>

            <button
              onClick={() => setRefreshKey(prev => prev + 1)}
              className="p-1.5 rounded bg-muted/50 hover:bg-muted text-foreground border border-border transition-colors cursor-pointer flex items-center gap-1.5 text-[11px] uppercase font-bold px-3"
              title={t('common.refresh')}
            >
              <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
              <span>{t('common.refresh')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Scrollable Viewport Section */}
      <div className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-6">
        <AnimatePresence mode="wait">
          {/* TAB 1: ACCOUNTING ANALYTICS */}
          {activeTab === 'accounting' && (
            <motion.div 
              key="tab-accounting"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="space-y-6"
            >
              {/* Trading & Profit Summary KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-card border border-border p-4 rounded-sm flex flex-col justify-between shadow-xs">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center justify-between">
                    {t('bi.grossProfit')} <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                  </span>
                  <p className="text-2xl font-bold text-foreground mt-2 font-mono">
                    {currencySymbol} {formatNumber(accountingAnalytics.grossProfit)}
                  </p>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                    {accountingAnalytics.grossProfitMargin !== null
                      ? t('bi.marginValue', { value: accountingAnalytics.grossProfitMargin.toFixed(1) })
                      : 'N/A'}
                  </span>
                </div>

                <div className="bg-card border border-border p-4 rounded-sm flex flex-col justify-between shadow-xs">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center justify-between">
                    {t('bi.netProfit')} <span className="text-sm font-bold text-blue-500">{currencySymbol}</span>
                  </span>
                  <p className="text-2xl font-bold text-foreground mt-2 font-mono">
                    {currencySymbol} {formatNumber(accountingAnalytics.netProfit)}
                  </p>
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-mono mt-1">
                    {accountingAnalytics.netProfitMargin !== null
                      ? t('bi.marginValue', { value: accountingAnalytics.netProfitMargin.toFixed(1) })
                      : 'N/A'}
                  </span>
                </div>

                <div className="bg-card border border-border p-4 rounded-sm flex flex-col justify-between shadow-xs">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center justify-between">
                    {t('bi.assetsVsLiabilities')} <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                  </span>
                  <p className="text-2xl font-bold text-foreground mt-2 font-mono">
                    {currencySymbol} {formatNumber(accountingAnalytics.totalAssets)}
                  </p>
                  <span className="text-[10px] text-muted-foreground font-mono mt-1">
                    {t('bi.liabNetWorth', {
                      liab: `${currencySymbol} ${formatNumber(accountingAnalytics.totalLiabilities)}`,
                      worth: `${currencySymbol} ${formatNumber(accountingAnalytics.netWorth)}`
                    })}
                  </span>
                </div>

                <div className="bg-card border border-border p-4 rounded-sm flex flex-col justify-between shadow-xs">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center justify-between">
                    {t('bi.currentRatio')} <Activity className="w-3.5 h-3.5 text-amber-500" />
                  </span>
                  <p className="text-2xl font-bold text-foreground mt-2 font-mono">
                    {accountingAnalytics.currentRatio !== null ? `${accountingAnalytics.currentRatio.toFixed(2)} : 1` : 'N/A'}
                  </p>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                    {t('bi.quickWorkingCap', {
                      quick: accountingAnalytics.quickRatio !== null ? accountingAnalytics.quickRatio.toFixed(2) : 'N/A',
                      wc: `${currencySymbol} ${formatNumber(accountingAnalytics.workingCapital)}`
                    })}
                  </span>
                </div>
              </div>

              {/* Trading Details Breakdown Section */}
              <div className="bg-card border border-border rounded-sm p-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-border pb-2.5 mb-3">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-primary" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {t('bi.tradingDetails')}
                    </h3>
                  </div>
                  <span className="text-[9px] bg-primary/10 text-primary border border-primary/20 px-2 py-0.5 rounded font-mono uppercase font-bold">
                    {t('bi.tradingAccount')}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono">
                  <div className="p-3 bg-blue-500/5 border border-blue-500/10 rounded">
                    <span className="text-[9px] text-blue-600 dark:text-blue-400 uppercase font-bold block">{t('bi.grossSales')}</span>
                    <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(accountingAnalytics.salesTotal)}</span>
                  </div>
                  <div className="p-3 bg-amber-500/5 border border-amber-500/10 rounded">
                    <span className="text-[9px] text-amber-600 dark:text-amber-400 uppercase font-bold block">{t('bi.grossPurchases')}</span>
                    <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(accountingAnalytics.purchaseTotal)}</span>
                  </div>
                  <div className="p-3 bg-rose-500/5 border border-rose-500/10 rounded">
                    <span className="text-[9px] text-rose-600 dark:text-rose-400 uppercase font-bold block">{t('bi.directExpenses')}</span>
                    <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(accountingAnalytics.directExpense)}</span>
                  </div>
                  <div className="p-3 bg-emerald-500/5 border border-emerald-500/10 rounded">
                    <span className="text-[9px] text-emerald-600 dark:text-emerald-400 uppercase font-bold block">{t('bi.directIncomes')}</span>
                    <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(accountingAnalytics.directIncome)}</span>
                  </div>
                  <div className="p-3 bg-indigo-500/5 border border-indigo-500/10 rounded">
                    <span className="text-[9px] text-indigo-600 dark:text-indigo-400 uppercase font-bold block">{t('bi.openingStock')}</span>
                    <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(accountingAnalytics.openingStock)}</span>
                  </div>
                  <div className="p-3 bg-teal-500/5 border border-teal-500/10 rounded">
                    <span className="text-[9px] text-teal-600 dark:text-teal-400 uppercase font-bold block">{t('bi.closingStock')}</span>
                    <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(accountingAnalytics.closingStock)}</span>
                  </div>
                </div>
              </div>

              {/* Charts Section: Sales vs Purchase Trend & Profit Trajectory */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div 
                  onClick={() => {
                    setActiveGraphModal('sales_purchase');
                    setGraphModalRange(salesTrendRange);
                  }}
                  className="bg-card border border-border p-5 rounded-sm flex flex-col justify-between shadow-xs bi-chart-card relative select-none cursor-pointer hover:border-primary/50 transition-all group"
                  title={t('bi.clickEnlargeHint')}
                >
                  <div className="flex items-center justify-between border-b border-border/50 pb-3 mb-4">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                        {t('biWb.salesPurchaseChartTitle')}
                        <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary transition-colors" />
                      </h3>
                      <p className="text-[9px] text-muted-foreground font-mono">{t('bi.salesPurchaseSub')}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {renderRangeDropdown(salesTrendRange, setSalesTrendRange)}
                      <span className="text-[9px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                        {t('bi.enlarge')} ↗
                      </span>
                    </div>
                  </div>
                  <div className="h-[230px] w-full relative select-none" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart 
                        data={getFilteredMonthlyData(accountingAnalytics.monthlyTrends, salesTrendRange)}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                        <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                        <Tooltip 
                          contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                          formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                        />
                        <Area type="monotone" dataKey="sales" name={t('biWb.salesTurnover')} stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.15} />
                        <Area type="monotone" dataKey="purchase" name={t('biWb.purchaseVolume')} stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.15} />
                        <Legend verticalAlign="bottom" iconType="circle" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="text-center mt-2 pt-2 border-t border-border/40">
                    <span className="text-[9px] text-primary/80 group-hover:text-primary font-bold tracking-tight">
                      {t('bi.clickFullPopup')}
                    </span>
                  </div>
                </div>

                <div 
                  onClick={() => {
                    setActiveGraphModal('profit_trend');
                    setGraphModalRange(profitTrendRange);
                  }}
                  className="bg-card border border-border p-5 rounded-sm flex flex-col justify-between shadow-xs bi-chart-card relative select-none cursor-pointer hover:border-primary/50 transition-all group"
                  title={t('bi.clickEnlargeHint')}
                >
                  <div className="flex items-center justify-between border-b border-border/50 pb-3 mb-4">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                        {t('biWb.profitTrendChartTitle')}
                        <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary transition-colors" />
                      </h3>
                      <p className="text-[9px] text-muted-foreground font-mono">{t('bi.profitTrendSub')}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {renderRangeDropdown(profitTrendRange, setProfitTrendRange)}
                      <span className="text-[9px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                        {t('bi.enlarge')} ↗
                      </span>
                    </div>
                  </div>
                  <div className="h-[230px] w-full relative select-none" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart 
                        data={getFilteredMonthlyData(accountingAnalytics.monthlyTrends, profitTrendRange)}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                        <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                        <Tooltip 
                          contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                          formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                        />
                        <Line type="monotone" dataKey="grossProfit" name={t('bi.grossProfit')} stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                        <Line type="monotone" dataKey="netProfit" name={t('bi.netProfit')} stroke="#6366f1" strokeWidth={2.5} dot={{ r: 3 }} />
                        <Legend verticalAlign="bottom" iconType="circle" />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="text-center mt-2 pt-2 border-t border-border/40">
                    <span className="text-[9px] text-primary/80 group-hover:text-primary font-bold tracking-tight">
                      {t('bi.clickFullPopup')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Monthly Volume Trend & Cost Centre Allocation */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Clear Monthly Transaction Volume & Cash Flow Trend */}
                <div 
                  onClick={() => {
                    setActiveGraphModal('cash_flow_volume');
                    setGraphModalRange(volumeTrendRange);
                  }}
                  className="bg-card border border-border p-5 rounded-sm flex flex-col justify-between shadow-xs bi-chart-card relative select-none cursor-pointer hover:border-primary/50 transition-all group"
                  title={t('bi.clickEnlargeHint')}
                >
                  <div className="flex items-center justify-between border-b border-border/50 pb-3 mb-4">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                        {t('biWb.volumeFlowChartTitle')}
                        <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary transition-colors" />
                      </h3>
                      <p className="text-[9px] text-muted-foreground font-mono">{t('bi.volumeFlowSub')}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {renderRangeDropdown(volumeTrendRange, setVolumeTrendRange)}
                      <span className="text-[9px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                        {t('bi.enlarge')} ↗
                      </span>
                    </div>
                  </div>
                  <div className="h-[220px] w-full relative select-none" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart 
                        data={getFilteredMonthlyData(accountingAnalytics.monthlyTrends, volumeTrendRange)}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                        <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                        <Tooltip 
                          contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                          formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                        />
                        <Bar dataKey="inflows" name={t('biWb.totalInflows')} fill="#10b981" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="outflows" name={t('biWb.totalOutflows')} fill="#ef4444" radius={[3, 3, 0, 0]} />
                        <Legend verticalAlign="bottom" iconType="circle" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="text-center mt-2 pt-2 border-t border-border/40">
                    <span className="text-[9px] text-primary/80 group-hover:text-primary font-bold tracking-tight">
                      {t('bi.clickFullPopup')}
                    </span>
                  </div>
                </div>

                {/* Real Cost Centre Allocation */}
                <div 
                  onClick={() => {
                    setActiveGraphModal('cost_centres');
                    setGraphModalSearch('');
                  }}
                  className="bg-card border border-border p-5 rounded-sm flex flex-col justify-between shadow-xs bi-chart-card relative select-none cursor-pointer hover:border-primary/50 transition-all group"
                  title={t('bi.clickEnlargeHint')}
                >
                  <div className="flex items-center justify-between border-b border-border/50 pb-3 mb-4">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                        {t('biWb.costCentreChartTitle')}
                        <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary transition-colors" />
                      </h3>
                      <p className="text-[9px] text-muted-foreground font-mono">{t('bi.costCentresSub')}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] bg-rose-500/10 text-rose-500 border border-rose-500/20 px-2 py-0.5 rounded font-bold">
                        {t('bi.costAllocationBadge')}
                      </span>
                      <span className="text-[9px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                        {t('bi.enlarge')} ↗
                      </span>
                    </div>
                  </div>
                  <div className="h-[220px] w-full relative select-none" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                    {accountingAnalytics.topCostCentres.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart 
                          data={accountingAnalytics.topCostCentres} 
                          layout="vertical" 
                          margin={{ left: 15 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} horizontal={false} />
                          <XAxis type="number" tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                          <YAxis dataKey="name" type="category" width={115} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                          <Tooltip 
                            contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                            formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('biWb.allocatedExpense')]}
                          />
                          <Bar dataKey="amount" name={t('biWb.allocatedExpense')} fill="#e11d48" radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-muted-foreground italic">
                        {t('bi.noExpensesInPeriod')}
                      </div>
                    )}
                  </div>
                  <div className="text-center mt-2 pt-2 border-t border-border/40">
                    <span className="text-[9px] text-primary/80 group-hover:text-primary font-bold tracking-tight">
                      {t('bi.clickFullPopup')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sundry Debtors & Sundry Creditors Tables with Sticky Headers */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Top Ledgers (Sundry Debtors) */}
                <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs">
                  <div className="p-3.5 border-b border-border flex justify-between items-center bg-muted/20">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-emerald-500" />
                      <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                        {t('bi.topDebtors')}
                      </h4>
                      {verificationStats.verifiedAt && (
                        <span className="text-[9px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded font-bold flex items-center gap-1" title="Targeted verified from raw source voucher entries">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          <span>{t('bi.verified')}</span>
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => {
                        setLedgerModalType('debtors');
                        setModalSearchQuery('');
                      }}
                      className="text-[10px] text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 transition-all cursor-pointer flex items-center gap-1 shadow-xs"
                      title="View all debtors in detailed configurable modal"
                    >
                      <span>{t('bi.viewMore')}</span>
                      <span className="text-xs">&rarr;</span>
                    </button>
                  </div>
                  <div className="overflow-x-auto max-h-[260px]">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="sticky top-0 bg-card text-[10px] uppercase text-muted-foreground border-b border-border shadow-xs z-10">
                        <tr>
                          <th className="p-2.5 align-middle">{t('bi.customerDebtor')}</th>
                          <th className="p-2.5 align-middle">{t('common.group')}</th>
                          <th className="p-2.5 text-right align-middle">{t('reports.closingBalance')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {accountingAnalytics.topDebtors.length > 0 ? (
                          accountingAnalytics.topDebtors.map(d => {
                            // If Debtor balance is Debit (Dr, >= 0), it is green. If Credit (Cr, < 0), it is red.
                            const isDr = d.rawBalance !== undefined ? d.rawBalance >= 0 : true;
                            return (
                              <tr 
                                key={d.id || d.name} 
                                onClick={() => navigate(`/reports/ledger?ledgerId=${d.id}`)}
                                className="hover:bg-primary/10 transition-colors cursor-pointer group"
                                title="Click to view detailed Ledger Statement"
                              >
                                <td className="p-2.5 font-bold text-foreground group-hover:text-primary transition-colors align-middle">
                                  <div className="flex items-center gap-1.5">
                                    <span>{d.name}</span>
                                    <span className="text-[9px] text-muted-foreground group-hover:text-primary opacity-0 group-hover:opacity-100 transition-opacity">&rarr;</span>
                                  </div>
                                </td>
                                <td className="p-2.5 text-[10px] text-muted-foreground align-middle">{d.group}</td>
                                <td className={cn(
                                  "p-2.5 text-right font-bold font-mono align-middle",
                                  isDr ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                                )}>
                                  {currencySymbol} {formatNumber(d.balance)} <span className="text-[10px] font-bold">{isDr ? 'Dr' : 'Cr'}</span>
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={3} className="p-4 text-center text-muted-foreground text-xs italic align-middle">
                              {t('bi.noDebtorsRecorded')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Top Ledgers (Sundry Creditors) */}
                <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs">
                  <div className="p-3.5 border-b border-border flex justify-between items-center bg-muted/20">
                    <div className="flex items-center gap-2">
                      <Truck className="w-4 h-4 text-rose-500" />
                      <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                        {t('bi.topCreditors')}
                      </h4>
                      {verificationStats.verifiedAt && (
                        <span className="text-[9px] bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 px-1.5 py-0.5 rounded font-bold flex items-center gap-1" title="Targeted verified from raw source voucher entries">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          <span>{t('bi.verified')}</span>
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => {
                        setLedgerModalType('creditors');
                        setModalSearchQuery('');
                      }}
                      className="text-[10px] text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 transition-all cursor-pointer flex items-center gap-1 shadow-xs"
                      title="View all creditors in detailed configurable modal"
                    >
                      <span>{t('bi.viewMore')}</span>
                      <span className="text-xs">&rarr;</span>
                    </button>
                  </div>
                  <div className="overflow-x-auto max-h-[260px]">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="sticky top-0 bg-card text-[10px] uppercase text-muted-foreground border-b border-border shadow-xs z-10">
                        <tr>
                          <th className="p-2.5 align-middle">{t('bi.supplierCreditor')}</th>
                          <th className="p-2.5 align-middle">{t('common.group')}</th>
                          <th className="p-2.5 text-right align-middle">{t('reports.closingBalance')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {accountingAnalytics.topCreditors.length > 0 ? (
                          accountingAnalytics.topCreditors.map(c => {
                            // If Creditor balance is Debit (Dr, >= 0, e.g. advance paid), it is green. If Credit (Cr, < 0, normal payable), it is red.
                            const isDr = c.rawBalance !== undefined ? c.rawBalance >= 0 : false;
                            return (
                              <tr 
                                key={c.id || c.name} 
                                onClick={() => navigate(`/reports/ledger?ledgerId=${c.id}`)}
                                className="hover:bg-primary/10 transition-colors cursor-pointer group"
                                title="Click to view detailed Ledger Statement"
                              >
                                <td className="p-2.5 font-bold text-foreground group-hover:text-primary transition-colors align-middle">
                                  <div className="flex items-center gap-1.5">
                                    <span>{c.name}</span>
                                    <span className="text-[9px] text-muted-foreground group-hover:text-primary opacity-0 group-hover:opacity-100 transition-opacity">&rarr;</span>
                                  </div>
                                </td>
                                <td className="p-2.5 text-[10px] text-muted-foreground align-middle">{c.group}</td>
                                <td className={cn(
                                  "p-2.5 text-right font-bold font-mono align-middle",
                                  isDr ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                                )}>
                                  {currencySymbol} {formatNumber(c.balance)} <span className="text-[10px] font-bold">{isDr ? 'Dr' : 'Cr'}</span>
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={3} className="p-4 text-center text-muted-foreground text-xs italic align-middle">
                              {t('bi.noCreditorsRecorded')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 2: INVENTORY ANALYTICS */}
          {activeTab === 'inventory' && (
            <motion.div 
              key="tab-inventory"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="space-y-6"
            >
              {/* Summary Metric Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-card border border-border p-4 rounded-sm flex flex-col justify-between shadow-xs">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center justify-between">
                    {t('bi.totalStockValue')} <Package className="w-3.5 h-3.5 text-amber-500" />
                  </span>
                  <p className="text-2xl font-bold text-foreground mt-2 font-mono">
                    {currencySymbol} {formatNumber(inventoryAnalytics.totalStockValue)}
                  </p>
                  <span className="text-[10px] text-muted-foreground font-mono mt-1">
                    {t('bi.unitsAvgItem', {
                      qty: formatQuantity(inventoryAnalytics.totalStockQty, 'Pcs'),
                      avg: `${currencySymbol}${formatNumber(inventoryAnalytics.avgItemValue)}`
                    })}
                  </span>
                </div>

                <div className="bg-card border border-border p-4 rounded-sm flex flex-col justify-between shadow-xs">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center justify-between">
                    {t('bi.totalRegisteredItems')} <Boxes className="w-3.5 h-3.5 text-blue-500" />
                  </span>
                  <p className="text-2xl font-bold text-foreground mt-2 font-mono">
                    {inventoryAnalytics.totalItemsCount}
                  </p>
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-mono mt-1">
                    {t('bi.activeProductCatalog')}
                  </span>
                </div>

                <div className="bg-card border border-border p-4 rounded-sm flex flex-col justify-between shadow-xs">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center justify-between">
                    {t('bi.lowStockReorder')} <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                  </span>
                  <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-2 font-mono">
                    {inventoryAnalytics.lowStockCount}
                  </p>
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-mono mt-1">
                    {t('bi.reorderTriggered')}
                  </span>
                </div>

                <div className="bg-card border border-border p-4 rounded-sm flex flex-col justify-between shadow-xs">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center justify-between">
                    {t('bi.outOfStockItems')} <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                  </span>
                  <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-2 font-mono">
                    {inventoryAnalytics.outOfStockCount}
                  </p>
                  <span className="text-[10px] text-rose-500 font-mono mt-1">
                    {t('bi.zeroBalanceItems')}
                  </span>
                </div>
              </div>

              {/* Chart Breakdown: Movement Trend & Top Stock Groups Valuation */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div 
                  onClick={() => {
                    setActiveGraphModal('stock_movement');
                    setGraphModalRange(stockTrendRange);
                  }}
                  className="bg-card border border-border p-5 rounded-sm flex flex-col justify-between shadow-xs bi-chart-card relative select-none cursor-pointer hover:border-primary/50 transition-all group"
                  title={t('bi.clickEnlargeHint')}
                >
                  <div className="flex items-center justify-between border-b border-border/50 pb-3 mb-4">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                        {t('biWb.stockMovementChartTitle')}
                        <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary transition-colors" />
                      </h3>
                      <p className="text-[9px] text-muted-foreground font-mono">{t('bi.stockMovementSub')}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {renderRangeDropdown(stockTrendRange, setStockTrendRange)}
                      <span className="text-[9px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                        {t('bi.enlarge')} ↗
                      </span>
                    </div>
                  </div>
                  <div className="h-[230px] w-full relative select-none" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart 
                        data={getFilteredMonthlyData(inventoryAnalytics.stockMonthlyTrends, stockTrendRange)}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                        <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                        <Tooltip 
                          contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                          formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                        />
                        <Area type="monotone" dataKey="valuation" name={t('bi.valuation')} stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.15} />
                        <Legend verticalAlign="bottom" iconType="circle" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="text-center mt-2 pt-2 border-t border-border/40">
                    <span className="text-[9px] text-primary/80 group-hover:text-primary font-bold tracking-tight">
                      {t('bi.clickFullPopup')}
                    </span>
                  </div>
                </div>

                {/* Top 5 Stock Groups Valuation */}
                <div 
                  onClick={() => {
                    setActiveGraphModal('stock_groups');
                    setGraphModalSearch('');
                  }}
                  className="bg-card border border-border p-5 rounded-sm flex flex-col justify-between shadow-xs bi-chart-card relative select-none cursor-pointer hover:border-primary/50 transition-all group"
                  title={t('bi.clickEnlargeHint')}
                >
                  <div className="flex items-center justify-between border-b border-border/50 pb-3 mb-4">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                        {t('biWb.stockGroupsChartTitle')}
                        <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary transition-colors" />
                      </h3>
                      <p className="text-[9px] text-muted-foreground font-mono">{t('bi.stockGroupsSub')}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] bg-blue-500/10 text-blue-500 border border-blue-500/20 px-2 py-0.5 rounded font-bold">
                        {t('bi.groupsCountBadge', { count: inventoryAnalytics.allStockGroups?.length || inventoryAnalytics.topStockGroups.length })}
                      </span>
                      <span className="text-[9px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                        {t('bi.enlarge')} ↗
                      </span>
                    </div>
                  </div>
                  <div className="h-[230px] w-full relative select-none" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                    {inventoryAnalytics.topStockGroups.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart 
                          data={inventoryAnalytics.topStockGroups}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                          <XAxis dataKey="name" fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                          <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                          <Tooltip 
                            contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                            formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('bi.valuation')]}
                          />
                          <Bar dataKey="value" name={t('bi.valuation')} fill="#3b82f6" radius={[4, 4, 0, 0]} />
                          <Legend verticalAlign="bottom" iconType="circle" />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-muted-foreground italic">
                        {t('bi.noStockGroups')}
                      </div>
                    )}
                  </div>
                  <div className="text-center mt-2 pt-2 border-t border-border/40">
                    <span className="text-[9px] text-primary/80 group-hover:text-primary font-bold tracking-tight">
                      {t('bi.clickFullPopup')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Stock Category Trend Pie (All Categories) & Top Stock Items Table with Tabs */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div 
                  onClick={() => {
                    setActiveGraphModal('stock_categories');
                    setGraphModalSearch('');
                  }}
                  className="bg-card border border-border p-5 rounded-sm flex flex-col justify-between shadow-xs bi-chart-card relative select-none cursor-pointer hover:border-primary/50 transition-all group"
                  title={t('bi.clickEnlargeHint')}
                >
                  <div className="flex items-center justify-between border-b border-border/50 pb-3 mb-2">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                        {t('biWb.stockCategoryChartTitle')}
                        <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary transition-colors" />
                      </h3>
                      <p className="text-[9px] text-muted-foreground font-mono">{t('bi.stockCategorySub')}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 px-2 py-0.5 rounded font-bold">
                        {t('bi.categoriesCountBadge', { count: inventoryAnalytics.allStockCategories.length })}
                      </span>
                      <span className="text-[9px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold flex items-center gap-0.5">
                        {t('bi.enlarge')} ↗
                      </span>
                    </div>
                  </div>

                  {/* Clean Circle / Donut Chart without internal Legend collision */}
                  <div className="h-[155px] w-full flex items-center justify-center relative select-none my-1" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                    {inventoryAnalytics.allStockCategories.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={inventoryAnalytics.allStockCategories}
                            cx="50%"
                            cy="50%"
                            innerRadius={45}
                            outerRadius={68}
                            paddingAngle={3}
                            dataKey="value"
                          >
                            {inventoryAnalytics.allStockCategories.map((_, index) => (
                              <Cell key={`cell-${index}`} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip 
                            contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                            formatter={(val: any, name: any) => [`${currencySymbol} ${formatNumber(val)}`, name || t('bi.valuation')]}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-muted-foreground italic">
                        {t('bi.noProductCategories')}
                      </div>
                    )}
                  </div>

                  {/* Category Names Legend: Strictly 2 lines maximum under the graph */}
                  {inventoryAnalytics.allStockCategories.length > 0 && (
                    <div className="mt-1 pt-2 border-t border-border/40">
                      <div className="h-[2.6rem] overflow-hidden flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[10px] font-mono select-none px-1 leading-tight">
                        {inventoryAnalytics.allStockCategories.map((cat, index) => (
                          <div 
                            key={cat.name} 
                            className="flex items-center gap-1 whitespace-nowrap" 
                            title={`${cat.name}: ${currencySymbol} ${formatNumber(cat.value)} (${cat.qty})`}
                          >
                            <span 
                              className="w-2 h-2 rounded-full inline-block shrink-0 shadow-2xs" 
                              style={{ backgroundColor: CATEGORY_COLORS[index % CATEGORY_COLORS.length] }} 
                            />
                            <span className="text-muted-foreground hover:text-foreground transition-colors max-w-[110px] truncate text-[9.5px]">
                              {cat.name}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="text-center mt-1">
                        <span className="text-[9px] text-primary/80 group-hover:text-primary font-bold tracking-tight">
                          {t('bi.clickFullPopup')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Top 5 Stock Items with Quantity vs. Valuation Tabs */}
                <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs">
                  <div className="p-3.5 border-b border-border flex justify-between items-center bg-muted/20 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <Boxes className="w-4 h-4 text-primary" />
                      <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                        {t('bi.top5StockItems')}
                      </h4>
                    </div>

                    {/* Quantity vs Valuation Tab Toggle */}
                    <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded border border-border">
                      <button
                        onClick={() => setStockSortBy('quantity')}
                        className={cn(
                          "px-2.5 py-1 text-[10px] font-bold uppercase rounded transition-all cursor-pointer",
                          stockSortBy === 'quantity'
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {t('common.quantity')}
                      </button>
                      <button
                        onClick={() => setStockSortBy('valuation')}
                        className={cn(
                          "px-2.5 py-1 text-[10px] font-bold uppercase rounded transition-all cursor-pointer",
                          stockSortBy === 'valuation'
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {t('bi.valuation')}
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto max-h-[260px]">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="sticky top-0 bg-card text-[10px] uppercase text-muted-foreground border-b border-border shadow-xs z-10">
                        <tr>
                          <th className="p-2.5 align-middle">{t('common.itemName')}</th>
                          <th className={cn("p-2.5 text-right align-middle", stockSortBy === 'quantity' && "text-primary font-bold")}>{t('bi.inStockQty')}</th>
                          <th className={cn("p-2.5 text-right align-middle", stockSortBy === 'valuation' && "text-amber-500 font-bold")}>{t('bi.valuation')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {inventoryAnalytics.sortedStockItems.length > 0 ? (
                          inventoryAnalytics.sortedStockItems.map(item => (
                            <tr 
                              key={item.id || item.name} 
                              onClick={() => item.id && navigate(`/reports/stock-item?itemId=${item.id}`)}
                              className="hover:bg-primary/10 transition-colors cursor-pointer group"
                              title="Click to view detailed Stock Item Report"
                            >
                              <td className="p-2.5 font-bold text-foreground group-hover:text-primary transition-colors align-middle">
                                <div className="flex items-center gap-1.5">
                                  <span>{item.name}</span>
                                  <span className="text-[9px] text-muted-foreground group-hover:text-primary opacity-0 group-hover:opacity-100 transition-opacity">&rarr;</span>
                                </div>
                              </td>
                              <td className={cn("p-2.5 text-right align-middle", stockSortBy === 'quantity' ? "font-bold text-foreground" : "text-muted-foreground")}>
                                {formatQuantity(item.stock, item.unit)}
                              </td>
                              <td className={cn("p-2.5 text-right font-bold align-middle", stockSortBy === 'valuation' ? "text-amber-500" : "text-foreground")}>
                                {currencySymbol} {formatNumber(item.value)}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={3} className="p-4 text-center text-muted-foreground text-xs italic align-middle">
                              {t('bi.noInventoryItems')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 3: BANK & CASH ANALYTICS */}
          {activeTab === 'banking' && (
            <motion.div 
              key="tab-banking"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="space-y-6"
            >
              {/* Summary Metric Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-card border border-border p-4 rounded-sm flex flex-col justify-between shadow-xs">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center justify-between">
                    {t('bi.totalLiquidFunds')} <Wallet className="w-3.5 h-3.5 text-emerald-500" />
                  </span>
                  <p className="text-2xl font-bold text-foreground mt-2 font-mono">
                    {currencySymbol} {formatNumber(bankingAnalytics.totalLiquidity)}
                  </p>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                    {t('bi.liquidCollective')}
                  </span>
                </div>

                <div className="bg-card border border-border p-4 rounded-sm flex flex-col justify-between shadow-xs">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center justify-between">
                    {t('bi.cashInHand')} <span className="text-sm font-bold text-emerald-600">{currencySymbol}</span>
                  </span>
                  <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2 font-mono">
                    {currencySymbol} {formatNumber(bankingAnalytics.totalCash)}
                  </p>
                  <span className="text-[10px] text-muted-foreground font-mono mt-1">
                    {t('bi.cashHeadsActive', { count: bankingAnalytics.cashAccounts.length })}
                  </span>
                </div>

                <div className="bg-card border border-border p-4 rounded-sm flex flex-col justify-between shadow-xs">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center justify-between">
                    {t('bi.bankAccounts')} <Landmark className="w-3.5 h-3.5 text-blue-500" />
                  </span>
                  <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-2 font-mono">
                    {currencySymbol} {formatNumber(bankingAnalytics.totalBank)}
                  </p>
                  <span className="text-[10px] text-muted-foreground font-mono mt-1">
                    {t('bi.bankAccountsActive', { count: bankingAnalytics.bankAccounts.length })}
                  </span>
                </div>
              </div>

              {/* Visuals: Cash vs Bank Composition & Flow Dynamics */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div 
                  onClick={() => {
                    setActiveGraphModal('liquidity_composition');
                    setGraphModalSearch('');
                  }}
                  className="bg-card border border-border p-5 rounded-sm flex flex-col justify-between shadow-xs bi-chart-card relative select-none cursor-pointer hover:border-primary/50 transition-all group"
                  title={t('bi.clickEnlargeHint')}
                >
                  <div className="flex items-center justify-between border-b border-border/50 pb-3 mb-4">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                        {t('bi.liquidityComposition')}
                        <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary transition-colors" />
                      </h3>
                      <p className="text-[9px] text-muted-foreground font-mono">{t('bi.liquiditySub')}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 px-2 py-0.5 rounded font-bold">
                        {t('bi.compositionBadge')}
                      </span>
                      <span className="text-[9px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                        {t('bi.enlarge')} ↗
                      </span>
                    </div>
                  </div>
                  <div className="h-[220px] w-full flex items-center justify-center relative select-none" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={bankingAnalytics.liquidityBreakdown}
                          cx="50%"
                          cy="50%"
                          innerRadius={55}
                          outerRadius={85}
                          paddingAngle={4}
                          dataKey="value"
                        >
                          {bankingAnalytics.liquidityBreakdown.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip 
                          contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                          formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('common.total')]}
                        />
                        <Legend verticalAlign="bottom" iconType="circle" />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="text-center mt-2 pt-2 border-t border-border/40">
                    <span className="text-[9px] text-primary/80 group-hover:text-primary font-bold tracking-tight">
                      {t('bi.clickFullPopup')}
                    </span>
                  </div>
                </div>

                <div 
                  onClick={() => {
                    setActiveGraphModal('cash_flow_dynamics');
                    setGraphModalSearch('');
                  }}
                  className="bg-card border border-border p-5 rounded-sm flex flex-col justify-between shadow-xs bi-chart-card relative select-none cursor-pointer hover:border-primary/50 transition-all group"
                  title={t('bi.clickEnlargeHint')}
                >
                  <div className="flex items-center justify-between border-b border-border/50 pb-3 mb-4">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                        {t('bi.cashFlowDynamics')}
                        <Maximize2 className="w-3 h-3 text-muted-foreground group-hover:text-primary transition-colors" />
                      </h3>
                      <p className="text-[9px] text-muted-foreground font-mono">{t('bi.cashFlowSub')}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] bg-blue-500/10 text-blue-500 border border-blue-500/20 px-2 py-0.5 rounded font-bold">
                        {t('bi.flowDynamicsBadge')}
                      </span>
                      <span className="text-[9px] text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded font-bold">
                        {t('bi.enlarge')} ↗
                      </span>
                    </div>
                  </div>
                  <div className="h-[220px] w-full relative select-none" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart 
                        data={bankingAnalytics.flowData}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                        <XAxis dataKey="name" fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                        <Tooltip 
                          contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                          formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('common.amount')]}
                        />
                        <Bar dataKey="amount" radius={[4, 4, 0, 0]}>
                          {bankingAnalytics.flowData.map((entry, index) => (
                            <Cell key={`bar-${index}`} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="text-center mt-2 pt-2 border-t border-border/40">
                    <span className="text-[9px] text-primary/80 group-hover:text-primary font-bold tracking-tight">
                      {t('bi.clickFullPopup')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Cash & Bank Accounts Detail Register */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs">
                  <div className="p-3.5 border-b border-border flex justify-between items-center bg-muted/20">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {t('bi.cashHeadsPettyCash')}
                    </h4>
                    <span className="text-[10px] font-bold text-emerald-500">
                      {currencySymbol} {formatNumber(bankingAnalytics.totalCash)}
                    </span>
                  </div>
                  <div className="divide-y divide-border/40 max-h-[220px] overflow-y-auto">
                    {bankingAnalytics.cashAccounts.length > 0 ? (
                      bankingAnalytics.cashAccounts.map(acc => (
                        <div key={acc.name} className="p-3 flex items-center justify-between hover:bg-muted/10 transition-colors">
                          <div className="flex items-center gap-2">
                            <Wallet className="w-3.5 h-3.5 text-emerald-500" />
                            <span className="font-bold text-foreground text-xs">{acc.name}</span>
                          </div>
                          <span className="font-bold text-foreground font-mono text-xs">
                            {currencySymbol} {formatNumber(acc.balance)}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="p-4 text-center text-xs text-muted-foreground">
                        {t('bi.noCashHeads')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs">
                  <div className="p-3.5 border-b border-border flex justify-between items-center bg-muted/20">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {t('bi.bankAccountsWallets')}
                    </h4>
                    <span className="text-[10px] font-bold text-blue-500">
                      {currencySymbol} {formatNumber(bankingAnalytics.totalBank)}
                    </span>
                  </div>
                  <div className="divide-y divide-border/40 max-h-[220px] overflow-y-auto">
                    {bankingAnalytics.bankAccounts.length > 0 ? (
                      bankingAnalytics.bankAccounts.map(acc => (
                        <div key={acc.name} className="p-3 flex items-center justify-between hover:bg-muted/10 transition-colors">
                          <div className="flex items-center gap-2">
                            <Landmark className="w-3.5 h-3.5 text-blue-500" />
                            <span className="font-bold text-foreground text-xs">{acc.name}</span>
                          </div>
                          <span className="font-bold text-foreground font-mono text-xs">
                            {currencySymbol} {formatNumber(acc.balance)}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="p-4 text-center text-xs text-muted-foreground">
                        {t('bi.noBankAccounts')}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Banking Activities Table with Sticky Header */}
              <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs">
                <div className="p-3.5 border-b border-border flex justify-between items-center bg-muted/20">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-primary" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {t('bi.recentBankingActivities')}
                    </h4>
                  </div>
                  <button 
                    onClick={() => navigate('/reports/cash-flow')}
                    className="text-[10px] text-primary font-bold uppercase hover:underline cursor-pointer"
                  >
                    {t('bi.viewAllRegisters')}
                  </button>
                </div>
                <div className="overflow-x-auto max-h-[280px]">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="sticky top-0 bg-card text-[10px] uppercase text-muted-foreground border-b border-border shadow-xs z-10">
                      <tr>
                        <th className="p-2.5 align-middle">{t('common.date')}</th>
                        <th className="p-2.5 align-middle">{t('biWb.colVoucherType')}</th>
                        <th className="p-2.5 align-middle">{t('biWb.colParticulars')}</th>
                        <th className="p-2.5 text-right align-middle">{t('common.amount')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {bankingAnalytics.recentActivities.length > 0 ? (
                        bankingAnalytics.recentActivities.map(v => (
                          <tr key={v.id || v.v_no} className="hover:bg-muted/10 transition-colors">
                            <td className="p-2.5 text-muted-foreground align-middle">{v.v_date || v.date || 'N/A'}</td>
                            <td className="p-2.5 align-middle">
                              <span className={cn(
                                "px-1.5 py-0.5 text-[9px] rounded font-bold uppercase",
                                v.v_type?.toLowerCase() === 'receipt' ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20" :
                                v.v_type?.toLowerCase() === 'payment' ? "bg-rose-500/10 text-rose-500 border border-rose-500/20" :
                                "bg-blue-500/10 text-blue-500 border border-blue-500/20"
                              )}>
                                {v.v_type || t('biWb.voucherFallback')}
                              </span>
                            </td>
                            <td className="p-2.5 font-bold text-foreground align-middle">
                              {v.party_ledger_name || v.particulars || t('bi.bankingTransfer')}
                            </td>
                            <td className="p-2.5 text-right font-bold text-foreground align-middle">
                              {currencySymbol} {formatNumber(v.total_amount || 0)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} className="p-4 text-center text-muted-foreground text-xs italic align-middle">
                            {t('bi.noRecentBanking')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
      )}

      {/* 3. Detailed Top Ledgers Modal (Sundry Debtors / Sundry Creditors) */}
      <EnterpriseModal
        isOpen={Boolean(ledgerModalType)}
        onClose={() => setLedgerModalType(null)}
        title={ledgerModalType === 'debtors' ? t('bi.modalTitle.debtors') : t('bi.modalTitle.creditors')}
        subtitle={
          <span className="font-mono text-[10px]">
            {t('bi.periodLabel')}: <span className="font-bold text-foreground">{periodStart}</span> - <span className="font-bold text-foreground">{periodEnd}</span>
          </span>
        }
        icon={
          ledgerModalType === 'debtors' ? (
            <Users className="w-5 h-5 text-emerald-500" />
          ) : (
            <Truck className="w-5 h-5 text-rose-500" />
          )
        }
        size="full"
        className="max-w-[96vw] xl:max-w-7xl font-mono"
        bodyClassName="p-0 flex flex-col min-h-0 overflow-hidden"
        headerExtra={
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => generateAndExportPdf('print')}
              className="px-3 py-1.5 rounded bg-muted hover:bg-muted/80 text-foreground border border-border text-xs font-bold uppercase flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              title={t('bi.print')}
            >
              <Printer className="w-3.5 h-3.5 text-primary" />
              <span>{isExportingPdf ? t('bi.preparing') : t('bi.print')}</span>
            </button>

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => generateAndExportPdf('download')}
              className="px-3 py-1.5 rounded bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold uppercase flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-50"
              title={t('bi.savePdf')}
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? t('bi.generating') : t('bi.savePdf')}</span>
            </button>
          </div>
        }
      >

              {/* Controls Toolbar: Count Selector, Field Toggles, Search */}
              <div className="p-3 border-b border-border bg-card/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
                {/* Left: Ledger Count Selector Buttons */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground mr-1 flex items-center gap-1">
                    <SlidersHorizontal className="w-3 h-3" /> {t('bi.showLabel')}
                  </span>
                  {(['10', '20', '30', '40'] as const).map(cnt => (
                    <button
                      key={cnt}
                      onClick={() => setLedgerLimitOption(cnt)}
                      className={cn(
                        "px-2.5 py-1 text-[11px] font-bold rounded border transition-colors cursor-pointer",
                        ledgerLimitOption === cnt
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-muted/40 hover:bg-muted text-foreground border-border"
                      )}
                    >
                      {t('bi.nLedgers', { count: cnt })}
                    </button>
                  ))}
                  <button
                    onClick={() => setLedgerLimitOption('custom')}
                    className={cn(
                      "px-2.5 py-1 text-[11px] font-bold rounded border transition-colors cursor-pointer",
                      ledgerLimitOption === 'custom'
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-muted/40 hover:bg-muted text-foreground border-border"
                    )}
                  >
                    {t('bi.custom')}
                  </button>

                  {ledgerLimitOption === 'custom' && (
                    <div className="flex items-center gap-1 bg-muted/60 px-2 py-0.5 rounded border border-border">
                      <span className="text-[10px] text-muted-foreground font-bold">{t('bi.qtyLabel')}</span>
                      <input
                        type="number"
                        min="1"
                        max={modalBaseList.length || 500}
                        value={customLedgerCount}
                        onChange={e => setCustomLedgerCount(Math.max(1, parseInt(e.target.value, 10) || 1))}
                        className="w-14 bg-transparent text-xs font-bold font-mono outline-none border-none p-0 text-foreground"
                      />
                    </div>
                  )}
                </div>

                {/* Center / Right: Checkboxes to toggle Address, With Country, Phone, Email & Search */}
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-2.5 border-r border-border pr-3">
                    <label className="flex items-center gap-1.5 text-[11px] cursor-pointer text-foreground font-bold select-none">
                      <input
                        type="checkbox"
                        checked={includeAddress}
                        onChange={e => {
                          setIncludeAddress(e.target.checked);
                          if (!e.target.checked) setIncludeCountry(false);
                        }}
                        className="rounded border-border text-primary focus:ring-primary w-3.5 h-3.5 cursor-pointer"
                      />
                      <span>{t('bi.address')}</span>
                    </label>

                    {includeAddress && (
                      <label className="flex items-center gap-1.5 text-[10.5px] cursor-pointer text-primary font-bold select-none bg-primary/10 hover:bg-primary/20 px-2 py-0.5 rounded border border-primary/25 transition-all">
                        <input
                          type="checkbox"
                          checked={includeCountry}
                          onChange={e => setIncludeCountry(e.target.checked)}
                          className="rounded border-border text-primary focus:ring-primary w-3 h-3 cursor-pointer"
                        />
                        <span>{t('bi.withCountry')}</span>
                      </label>
                    )}

                    <label className="flex items-center gap-1.5 text-[11px] cursor-pointer text-foreground font-bold select-none">
                      <input
                        type="checkbox"
                        checked={includePhone}
                        onChange={e => setIncludePhone(e.target.checked)}
                        className="rounded border-border text-primary focus:ring-primary w-3.5 h-3.5 cursor-pointer"
                      />
                      <span>{t('bi.phone')}</span>
                    </label>

                    <label className="flex items-center gap-1.5 text-[11px] cursor-pointer text-foreground font-bold select-none">
                      <input
                        type="checkbox"
                        checked={includeEmail}
                        onChange={e => setIncludeEmail(e.target.checked)}
                        className="rounded border-border text-primary focus:ring-primary w-3.5 h-3.5 cursor-pointer"
                      />
                      <span>{t('bi.email')}</span>
                    </label>
                  </div>

                  {/* Search box */}
                  <div className="relative min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={modalSearchQuery}
                      onChange={e => setModalSearchQuery(e.target.value)}
                      placeholder={t('bi.searchModalPlaceholder')}
                      className="w-full bg-muted/40 hover:bg-muted/60 text-foreground text-xs rounded border border-border pl-8 pr-2.5 py-1 outline-none focus:ring-1 focus:ring-primary placeholder:text-muted-foreground"
                    />
                  </div>
                </div>
              </div>

              {/* Modal Table with Sticky Header */}
              <div className="overflow-y-auto flex-1 p-0">
                <table className="w-full text-left text-xs font-mono border-collapse">
                  <thead className="sticky top-0 bg-muted/95 backdrop-blur-sm text-[10px] uppercase text-muted-foreground border-b border-border shadow-xs z-10">
                    <tr>
                      <th className="p-2.5 text-center w-12 align-middle">#</th>
                      <th className="p-2.5 text-left align-middle">
                        {ledgerModalType === 'debtors' ? t('bi.customerDebtor') : t('bi.supplierCreditor')}
                      </th>
                      {includeAddress && <th className="p-2.5 text-left align-middle">{t('bi.colAddress')}</th>}
                      {includePhone && <th className="p-2.5 text-left align-middle">{t('bi.colPhone')}</th>}
                      {includeEmail && <th className="p-2.5 text-left align-middle">{t('bi.colEmail')}</th>}
                      <th className="p-2.5 text-right align-middle">{t('reports.closingBalance')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {modalFilteredList.length > 0 ? (
                      modalFilteredList.map((item, index) => {
                        const addr = includeCountry ? (item.addressWithCountry || item.address) : (item.addressWithoutCountry || '—');
                        return (
                          <tr 
                            key={item.id || item.name} 
                            onClick={() => {
                              setLedgerModalType(null);
                              navigate(`/reports/ledger?ledgerId=${item.id}`);
                            }}
                            className="hover:bg-primary/10 transition-colors cursor-pointer group"
                          >
                            <td className="p-2.5 text-center text-[10px] text-muted-foreground font-bold align-middle">
                              {index + 1}
                            </td>
                            <td className="p-2.5 font-bold text-foreground group-hover:text-primary transition-colors text-left align-middle">
                              <div className="flex items-center gap-1.5">
                                <span>{item.name}</span>
                                <span className="text-[9px] text-muted-foreground group-hover:text-primary opacity-0 group-hover:opacity-100 transition-opacity">&rarr;</span>
                              </div>
                            </td>
                            {includeAddress && (
                              <td className="p-2.5 text-[10px] text-foreground/80 max-w-[240px] truncate text-left align-middle" title={addr}>
                                {addr}
                              </td>
                            )}
                            {includePhone && (
                              <td className="p-2.5 text-[10px] text-foreground/90 font-mono text-left align-middle">
                                {item.phone || '—'}
                              </td>
                            )}
                            {includeEmail && (
                              <td className="p-2.5 text-[10px] text-foreground/80 text-left align-middle">
                                {item.email || '—'}
                              </td>
                            )}
                            <td className={cn(
                              "p-2.5 text-right font-bold font-mono whitespace-nowrap align-middle",
                              item.isDr ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                            )}>
                              {currencySymbol} {formatNumber(item.balance)}{" "}
                              <span className="text-[10px] font-bold">
                                {item.isDr ? 'Dr' : 'Cr'}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td
                          colSpan={2 + (includeAddress ? 1 : 0) + (includePhone ? 1 : 0) + (includeEmail ? 1 : 0)}
                          className="p-8 text-center text-muted-foreground text-xs italic align-middle"
                        >
                          {t('bi.noMatchingLedgers')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Modal Footer Summary */}
              <div className="p-3 border-t border-border bg-muted/20 flex flex-wrap items-center justify-between text-xs font-mono shrink-0 gap-2">
                <span className="text-[11px] text-muted-foreground font-bold">
                  {ledgerModalType === 'debtors'
                    ? t('bi.showingRegisteredDebtors', { shown: modalFilteredList.length, total: modalBaseList.length })
                    : t('bi.showingRegisteredCreditors', { shown: modalFilteredList.length, total: modalBaseList.length })}
                </span>
                <div className="flex items-center gap-4 text-xs font-bold">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Dr: {currencySymbol} {formatNumber(modalFilteredList.filter(i => i.isDr).reduce((acc, i) => acc + i.balance, 0))}
                  </span>
                  <span className="text-rose-600 dark:text-rose-400">
                    Cr: {currencySymbol} {formatNumber(modalFilteredList.filter(i => !i.isDr).reduce((acc, i) => acc + i.balance, 0))}
                  </span>
                </div>
              </div>
      </EnterpriseModal>

      {/* 4. Unified Large Graph Detail Popup Modal (Supports all 9 charts) */}
      <EnterpriseModal
        isOpen={Boolean(activeGraphModal)}
        onClose={() => {
          setActiveGraphModal(null);
          setGraphModalSearch('');
        }}
        title={activeGraphModal ? t(`bi.graphTitle.${activeGraphModal}`) : ''}
        subtitle={
          <span className="font-mono text-[10px] sm:text-[11px]">
            {t('bi.periodLabel')}: <span className="font-bold text-foreground">{periodStart}</span> - <span className="font-bold text-foreground">{periodEnd}</span>
          </span>
        }
        icon={
          <>
            {activeGraphModal === 'sales_purchase' && <TrendingUp className="w-5 h-5 text-blue-500" />}
            {activeGraphModal === 'profit_trend' && <Activity className="w-5 h-5 text-emerald-500" />}
            {activeGraphModal === 'cash_flow_volume' && <Activity className="w-5 h-5 text-teal-500" />}
            {activeGraphModal === 'cost_centres' && <Building2 className="w-5 h-5 text-rose-500" />}
            {activeGraphModal === 'stock_movement' && <Package className="w-5 h-5 text-amber-500" />}
            {activeGraphModal === 'stock_groups' && <Boxes className="w-5 h-5 text-blue-500" />}
            {activeGraphModal === 'stock_categories' && <PieChartIcon className="w-5 h-5 text-emerald-500" />}
            {activeGraphModal === 'liquidity_composition' && <Wallet className="w-5 h-5 text-emerald-500" />}
            {activeGraphModal === 'cash_flow_dynamics' && <Landmark className="w-5 h-5 text-blue-500" />}
          </>
        }
        size="full"
        className="font-mono"
        bodyClassName="p-0 flex flex-col min-h-0 overflow-hidden"
        headerExtra={
          <div className="flex items-center gap-2 flex-wrap">
            {activeGraphModal && ['sales_purchase', 'profit_trend', 'cash_flow_volume', 'stock_movement'].includes(activeGraphModal) && (
              <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded border border-border">
                {(['12 MONTHS', 'JAN-JUN', 'JUL-DEC'] as ChartRangeOption[]).map(r => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setGraphModalRange(r)}
                    className={cn(
                      "px-2.5 py-1 text-[10px] font-bold uppercase rounded transition-all cursor-pointer",
                      graphModalRange === r
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {r === '12 MONTHS' ? t('biWb.range12Months') : r === 'JAN-JUN' ? t('biWb.rangeJanJun') : t('biWb.rangeJulDec')}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              disabled={isExportingGraphPdf}
              onClick={() => exportGraphModalPdf('print')}
              className="px-3 py-1.5 rounded bg-muted hover:bg-muted/80 text-foreground border border-border text-xs font-bold uppercase flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              title={t('bi.print')}
            >
              <Printer className="w-3.5 h-3.5 text-primary" />
              <span>{isExportingGraphPdf ? t('bi.preparing') : t('bi.print')}</span>
            </button>

            <button
              type="button"
              disabled={isExportingGraphPdf}
              onClick={() => exportGraphModalPdf('download')}
              className="px-3 py-1.5 rounded bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold uppercase flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-50"
              title={t('bi.savePdf')}
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{isExportingGraphPdf ? t('bi.generating') : t('bi.savePdf')}</span>
            </button>
          </div>
        }
        footer={
          <div className="flex justify-between items-center w-full">
            <span className="text-[10px] text-muted-foreground font-mono">
              {t('bi.pressEscToDismiss')}
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveGraphModal(null);
                setGraphModalSearch('');
              }}
              className="px-4 py-1.5 rounded bg-muted hover:bg-muted/80 text-foreground border border-border text-xs font-bold uppercase transition-colors cursor-pointer"
            >
              {t('bi.close')}
            </button>
          </div>
        }
      >

              {/* Modal Top KPI Metric Strip */}
              <div className="px-4 py-3 bg-muted/15 border-b border-border grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono shrink-0">
                {activeGraphModal === 'sales_purchase' && (
                  <>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-blue-500 block">{t('bi.grossSales')}</span>
                      <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(accountingAnalytics.salesTotal)}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-amber-500 block">{t('bi.grossPurchases')}</span>
                      <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(accountingAnalytics.purchaseTotal)}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-emerald-500 block">{t('bi.tradeMargin')}</span>
                      <span className={cn(
                        "text-base font-bold",
                        (accountingAnalytics.salesTotal - accountingAnalytics.purchaseTotal) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                      )}>
                        {currencySymbol} {formatNumber(accountingAnalytics.salesTotal - accountingAnalytics.purchaseTotal)}
                      </span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-purple-500 block">{t('bi.totalTurnoverVolume')}</span>
                      <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(accountingAnalytics.salesTotal + accountingAnalytics.purchaseTotal)}</span>
                    </div>
                  </>
                )}

                {activeGraphModal === 'profit_trend' && (
                  <>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-emerald-500 block">{t('bi.grossProfit')}</span>
                      <span className="text-base font-bold text-emerald-600 dark:text-emerald-400">{currencySymbol} {formatNumber(accountingAnalytics.grossProfit)}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-indigo-500 block">{t('bi.netProfit')}</span>
                      <span className="text-base font-bold text-indigo-600 dark:text-indigo-400">{currencySymbol} {formatNumber(accountingAnalytics.netProfit)}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-teal-500 block">{t('bi.grossMarginPct')}</span>
                      <span className="text-base font-bold text-foreground">
                        {accountingAnalytics.grossProfitMargin !== null ? `${accountingAnalytics.grossProfitMargin.toFixed(1)}%` : 'N/A'}
                      </span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-blue-500 block">{t('bi.netMarginPct')}</span>
                      <span className="text-base font-bold text-foreground">
                        {accountingAnalytics.netProfitMargin !== null ? `${accountingAnalytics.netProfitMargin.toFixed(1)}%` : 'N/A'}
                      </span>
                    </div>
                  </>
                )}

                {activeGraphModal === 'cash_flow_volume' && (
                  <>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-emerald-500 block">{t('biWb.totalInflows')}</span>
                      <span className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                        {currencySymbol} {formatNumber(accountingAnalytics.monthlyTrends.reduce((s, m) => s + m.inflows, 0))}
                      </span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-rose-500 block">{t('biWb.totalOutflows')}</span>
                      <span className="text-base font-bold text-rose-600 dark:text-rose-400">
                        {currencySymbol} {formatNumber(accountingAnalytics.monthlyTrends.reduce((s, m) => s + m.outflows, 0))}
                      </span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-teal-500 block">{t('bi.netCashGeneration')}</span>
                      <span className="text-base font-bold text-foreground">
                        {currencySymbol} {formatNumber(accountingAnalytics.monthlyTrends.reduce((s, m) => s + (m.inflows - m.outflows), 0))}
                      </span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-purple-500 block">{t('bi.collectiveVolume')}</span>
                      <span className="text-base font-bold text-foreground">
                        {currencySymbol} {formatNumber(accountingAnalytics.monthlyTrends.reduce((s, m) => s + m.totalVolume, 0))}
                      </span>
                    </div>
                  </>
                )}

                {activeGraphModal === 'cost_centres' && (
                  <>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-rose-500 block">{t('bi.allocatedExpenses')}</span>
                      <span className="text-base font-bold text-rose-600 dark:text-rose-400">
                        {currencySymbol} {formatNumber(accountingAnalytics.allCostCentres?.reduce((s, c) => s + c.amount, 0) || 0)}
                      </span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-blue-500 block">{t('bi.activeCostHeads')}</span>
                      <span className="text-base font-bold text-foreground">{accountingAnalytics.allCostCentres?.length || 0}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-amber-500 block">{t('bi.topCostHead')}</span>
                      <span className="text-sm font-bold text-foreground truncate block" title={accountingAnalytics.topCostCentres[0]?.name || t('bi.noneLabel')}>
                        {accountingAnalytics.topCostCentres[0]?.name || t('bi.noneLabel')}
                      </span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-purple-500 block">{t('bi.topHeadAmount')}</span>
                      <span className="text-base font-bold text-foreground">
                        {currencySymbol} {formatNumber(accountingAnalytics.topCostCentres[0]?.amount || 0)}
                      </span>
                    </div>
                  </>
                )}

                {activeGraphModal === 'stock_movement' && (
                  <>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-amber-500 block">{t('bi.closingValuation')}</span>
                      <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(inventoryAnalytics.closingStockValuation)}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-blue-500 block">{t('bi.openingValuation')}</span>
                      <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(inventoryAnalytics.openingStockValuation)}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-emerald-500 block">{t('bi.totalInStockUnits')}</span>
                      <span className="text-base font-bold text-foreground">{formatQuantity(inventoryAnalytics.totalStockQty, 'Pcs')}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-purple-500 block">{t('bi.catalogItems')}</span>
                      <span className="text-base font-bold text-foreground">{inventoryAnalytics.totalItemsCount}</span>
                    </div>
                  </>
                )}

                {activeGraphModal === 'stock_groups' && (
                  <>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-blue-500 block">{t('bi.stockGroups')}</span>
                      <span className="text-base font-bold text-foreground">{inventoryAnalytics.allStockGroups?.length || 0}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-amber-500 block">{t('bi.totalInventoryValue')}</span>
                      <span className="text-base font-bold text-amber-600 dark:text-amber-400">{currencySymbol} {formatNumber(inventoryAnalytics.totalStockValue)}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-emerald-500 block">{t('bi.totalInStockUnits')}</span>
                      <span className="text-base font-bold text-foreground">{formatQuantity(inventoryAnalytics.totalStockQty, 'Pcs')}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-purple-500 block">{t('bi.topGroup')}</span>
                      <span className="text-sm font-bold text-foreground truncate block" title={inventoryAnalytics.topStockGroups[0]?.name || t('bi.noneLabel')}>
                        {inventoryAnalytics.topStockGroups[0]?.name || t('bi.noneLabel')}
                      </span>
                    </div>
                  </>
                )}

                {activeGraphModal === 'stock_categories' && (
                  <>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-emerald-500 block">{t('bi.categoriesRegistered')}</span>
                      <span className="text-base font-bold text-foreground">{inventoryAnalytics.allStockCategories.length}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-amber-500 block">{t('bi.totalValuation')}</span>
                      <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(inventoryAnalytics.totalStockValue)}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-blue-500 block">{t('bi.totalInStockUnits')}</span>
                      <span className="text-base font-bold text-foreground">{formatQuantity(inventoryAnalytics.totalStockQty, 'Pcs')}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-purple-500 block">{t('bi.topCategory')}</span>
                      <span className="text-sm font-bold text-foreground truncate block" title={inventoryAnalytics.allStockCategories[0]?.name || t('bi.noneLabel')}>
                        {inventoryAnalytics.allStockCategories[0]?.name || t('bi.noneLabel')}
                      </span>
                    </div>
                  </>
                )}

                {activeGraphModal === 'liquidity_composition' && (
                  <>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-emerald-500 block">{t('bi.totalLiquidFunds')}</span>
                      <span className="text-base font-bold text-emerald-600 dark:text-emerald-400">{currencySymbol} {formatNumber(bankingAnalytics.totalLiquidity)}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-blue-500 block">{t('bi.cashInHand')}</span>
                      <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(bankingAnalytics.totalCash)}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-indigo-500 block">{t('bi.bankAccounts')}</span>
                      <span className="text-base font-bold text-foreground">{currencySymbol} {formatNumber(bankingAnalytics.totalBank)}</span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-purple-500 block">{t('bi.activeAccounts')}</span>
                      <span className="text-base font-bold text-foreground">{bankingAnalytics.allLiquidAccounts?.length || 0}</span>
                    </div>
                  </>
                )}

                {activeGraphModal === 'cash_flow_dynamics' && (
                  <>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-emerald-500 block">{t('bi.totalInflow')}</span>
                      <span className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                        {currencySymbol} {formatNumber(bankingAnalytics.flowData[0]?.amount || 0)}
                      </span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-rose-500 block">{t('bi.totalOutflow')}</span>
                      <span className="text-base font-bold text-rose-600 dark:text-rose-400">
                        {currencySymbol} {formatNumber(bankingAnalytics.flowData[1]?.amount || 0)}
                      </span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-teal-500 block">{t('bi.netFlowPosition')}</span>
                      <span className={cn(
                        "text-base font-bold",
                        ((bankingAnalytics.flowData[0]?.amount || 0) - (bankingAnalytics.flowData[1]?.amount || 0)) >= 0 
                          ? "text-emerald-600 dark:text-emerald-400" 
                          : "text-rose-600 dark:text-rose-400"
                      )}>
                        {currencySymbol} {formatNumber((bankingAnalytics.flowData[0]?.amount || 0) - (bankingAnalytics.flowData[1]?.amount || 0))}
                      </span>
                    </div>
                    <div className="p-2.5 bg-card border border-border rounded">
                      <span className="text-[9px] uppercase font-bold text-blue-500 block">{t('bi.flowRatio')}</span>
                      <span className="text-base font-bold text-foreground">
                        {(bankingAnalytics.flowData[1]?.amount || 0) > 0
                          ? `${((bankingAnalytics.flowData[0]?.amount || 0) / (bankingAnalytics.flowData[1]?.amount || 0)).toFixed(2)} : 1`
                          : 'N/A'}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Modal Body: Two Columns (Left: Enlarged Chart, Right: Detailed Data Table) */}
              <div className="p-4 sm:p-6 overflow-y-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Column: Enlarged Chart Container */}
                <div className="lg:col-span-6 bg-muted/10 border border-border/70 rounded-md p-4 flex flex-col justify-between relative select-none min-h-[350px]">
                  <div className="w-full flex items-center justify-between border-b border-border/40 pb-2 mb-2">
                    <span className="text-[11px] uppercase font-bold text-muted-foreground tracking-wider">
                      {t('bi.interactiveTelemetry')}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {t('bi.hoverToViewAmounts')}
                    </span>
                  </div>

                  <div 
                    id="bi-modal-graph-capture-container" 
                    className="w-full h-[280px] sm:h-[320px] flex items-center justify-center relative select-none my-auto" 
                    style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
                  >
                    {/* 1. Sales & Purchase Monthly AreaChart */}
                    {activeGraphModal === 'sales_purchase' && (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={getFilteredMonthlyData(accountingAnalytics.monthlyTrends, graphModalRange)}>
                          <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                          <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                          <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                          <Tooltip 
                            contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                            formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                          />
                          <Area type="monotone" dataKey="sales" name={t('biWb.salesTurnover')} stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.2} strokeWidth={2} />
                          <Area type="monotone" dataKey="purchase" name={t('biWb.purchaseVolume')} stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.2} strokeWidth={2} />
                          <Legend verticalAlign="bottom" iconType="circle" />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}

                    {/* 2. Profit Trend LineChart */}
                    {activeGraphModal === 'profit_trend' && (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={getFilteredMonthlyData(accountingAnalytics.monthlyTrends, graphModalRange)}>
                          <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                          <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                          <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                          <Tooltip 
                            contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                            formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                          />
                          <Line type="monotone" dataKey="grossProfit" name={t('bi.grossProfit')} stroke="#10b981" strokeWidth={3} dot={{ r: 4 }} />
                          <Line type="monotone" dataKey="netProfit" name={t('bi.netProfit')} stroke="#6366f1" strokeWidth={3} dot={{ r: 4 }} />
                          <Legend verticalAlign="bottom" iconType="circle" />
                        </LineChart>
                      </ResponsiveContainer>
                    )}

                    {/* 3. Monthly Cash Flow Volume BarChart */}
                    {activeGraphModal === 'cash_flow_volume' && (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={getFilteredMonthlyData(accountingAnalytics.monthlyTrends, graphModalRange)}>
                          <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                          <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                          <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                          <Tooltip 
                            contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                            formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                          />
                          <Bar dataKey="inflows" name={t('biWb.totalInflows')} fill="#10b981" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="outflows" name={t('biWb.totalOutflows')} fill="#ef4444" radius={[4, 4, 0, 0]} />
                          <Legend verticalAlign="bottom" iconType="circle" />
                        </BarChart>
                      </ResponsiveContainer>
                    )}

                    {/* 4. Cost Centres Horizontal BarChart */}
                    {activeGraphModal === 'cost_centres' && (
                      accountingAnalytics.allCostCentres?.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart 
                            data={accountingAnalytics.allCostCentres.slice(0, 10)} 
                            layout="vertical" 
                            margin={{ left: 20 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} horizontal={false} />
                            <XAxis type="number" tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                            <YAxis dataKey="name" type="category" width={120} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                            <Tooltip 
                              contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                              formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('biWb.allocatedExpense')]}
                            />
                            <Bar dataKey="amount" name={t('biWb.allocatedExpense')} fill="#e11d48" radius={[0, 4, 4, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-full flex items-center justify-center text-xs text-muted-foreground italic">
                          {t('bi.noExpensesInPeriod')}
                        </div>
                      )
                    )}

                    {/* 5. Stock Movement AreaChart */}
                    {activeGraphModal === 'stock_movement' && (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={getFilteredMonthlyData(inventoryAnalytics.stockMonthlyTrends, graphModalRange)}>
                          <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                          <XAxis dataKey="month" interval={0} fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                          <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                          <Tooltip 
                            contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                            formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`]}
                          />
                          <Area type="monotone" dataKey="valuation" name={t('bi.valuation')} stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.25} strokeWidth={2} />
                          <Legend verticalAlign="bottom" iconType="circle" />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}

                    {/* 6. Stock Groups BarChart */}
                    {activeGraphModal === 'stock_groups' && (
                      (inventoryAnalytics.allStockGroups?.length || 0) > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={inventoryAnalytics.allStockGroups?.slice(0, 8) || []}>
                            <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                            <XAxis dataKey="name" fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                            <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                            <Tooltip 
                              contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                              formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('bi.valuation')]}
                            />
                            <Bar dataKey="value" name={t('bi.valuation')} fill="#3b82f6" radius={[4, 4, 0, 0]} />
                            <Legend verticalAlign="bottom" iconType="circle" />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-full flex items-center justify-center text-xs text-muted-foreground italic">
                          {t('bi.noStockGroups')}
                        </div>
                      )
                    )}

                    {/* 7. Stock Categories Donut Chart */}
                    {activeGraphModal === 'stock_categories' && (
                      <>
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={inventoryAnalytics.allStockCategories}
                              cx="50%"
                              cy="50%"
                              innerRadius={70}
                              outerRadius={115}
                              paddingAngle={3}
                              dataKey="value"
                            >
                              {inventoryAnalytics.allStockCategories.map((_, index) => (
                                <Cell key={`large-pie-${index}`} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip 
                              contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                              formatter={(val: any, name: any) => [`${currencySymbol} ${formatNumber(val)}`, name || t('bi.valuation')]}
                            />
                          </PieChart>
                        </ResponsiveContainer>

                        {/* Donut Center Summary */}
                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                          <span className="text-[9px] uppercase font-bold text-muted-foreground tracking-widest">
                            {t('bi.totalValuation')}
                          </span>
                          <span className="text-base sm:text-lg font-bold text-foreground font-mono mt-0.5">
                            {currencySymbol} {formatNumber(inventoryAnalytics.totalStockValue)}
                          </span>
                          <span className="text-[10px] text-muted-foreground font-mono mt-0.5">
                            {formatQuantity(inventoryAnalytics.totalStockQty, 'Pcs')} {t('bi.totalQtySuffix')}
                          </span>
                        </div>
                      </>
                    )}

                    {/* 8. Liquidity Composition Donut Chart */}
                    {activeGraphModal === 'liquidity_composition' && (
                      <>
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={bankingAnalytics.liquidityBreakdown}
                              cx="50%"
                              cy="50%"
                              innerRadius={70}
                              outerRadius={115}
                              paddingAngle={4}
                              dataKey="value"
                            >
                              {bankingAnalytics.liquidityBreakdown.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip 
                              contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                              formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('common.total')]}
                            />
                            <Legend verticalAlign="bottom" iconType="circle" />
                          </PieChart>
                        </ResponsiveContainer>

                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                          <span className="text-[9px] uppercase font-bold text-muted-foreground tracking-widest">
                            {t('bi.liquidReserves')}
                          </span>
                          <span className="text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">
                            {currencySymbol} {formatNumber(bankingAnalytics.totalLiquidity)}
                          </span>
                        </div>
                      </>
                    )}

                    {/* 9. Cash Flow Dynamics BarChart */}
                    {activeGraphModal === 'cash_flow_dynamics' && (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={bankingAnalytics.flowData}>
                          <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                          <XAxis dataKey="name" fontSize={9} stroke="#888" axisLine={false} tickLine={false} />
                          <YAxis tickFormatter={v => `${currencySymbol}${formatNumber(v)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                          <Tooltip 
                            contentStyle={{ backgroundColor: theme === 'dark' ? '#141414' : '#fff', border: '1px solid #333', fontSize: '11px', fontFamily: 'monospace' }}
                            formatter={(val: any) => [`${currencySymbol} ${formatNumber(val)}`, t('common.amount')]}
                          />
                          <Bar dataKey="amount" radius={[4, 4, 0, 0]}>
                            {bankingAnalytics.flowData.map((entry, index) => (
                              <Cell key={`bar-${index}`} fill={entry.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>

                  <div className="w-full text-center text-[10px] text-muted-foreground border-t border-border/40 pt-2 font-mono">
                    {t('bi.telemetryNote')}
                  </div>
                </div>

                {/* Right Column: Detailed Data Table & Breakdown */}
                <div className="lg:col-span-6 flex flex-col justify-between space-y-3">
                  {/* Search Bar for searchable datasets */}
                  {['cost_centres', 'stock_groups', 'stock_categories', 'liquidity_composition'].includes(activeGraphModal) && (
                    <div className="flex items-center justify-between gap-2">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <input
                          type="text"
                          placeholder={t('bi.searchRecordsPlaceholder')}
                          value={graphModalSearch}
                          onChange={e => setGraphModalSearch(e.target.value)}
                          className="w-full pl-8 pr-3 py-1.5 bg-muted/40 border border-border rounded text-xs font-mono text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-primary"
                        />
                      </div>
                      {graphModalSearch && (
                        <button
                          onClick={() => setGraphModalSearch('')}
                          className="text-[10px] text-muted-foreground hover:text-foreground underline font-mono"
                        >
                          {t('bi.clear')}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Scrollable Detailed Data Table */}
                  <div className="overflow-x-auto max-h-[350px] border border-border rounded bg-card">
                    {/* TABLE 1 & 2 & 3: Monthly Trends (Sales/Purchase, Profit, Volume) */}
                    {['sales_purchase', 'profit_trend', 'cash_flow_volume'].includes(activeGraphModal) && (
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border shadow-2xs z-10">
                          <tr>
                            <th className="p-2.5 align-middle">{t('bi.month')}</th>
                            {activeGraphModal === 'sales_purchase' && (
                              <>
                                <th className="p-2.5 text-right align-middle">{t('biWb.salesTurnover')}</th>
                                <th className="p-2.5 text-right align-middle">{t('bi.grossPurchases')}</th>
                                <th className="p-2.5 text-right align-middle">{t('bi.tradeMargin')}</th>
                              </>
                            )}
                            {activeGraphModal === 'profit_trend' && (
                              <>
                                <th className="p-2.5 text-right align-middle">{t('bi.grossProfit')}</th>
                                <th className="p-2.5 text-right align-middle">{t('bi.netProfit')}</th>
                                <th className="p-2.5 text-right align-middle">{t('bi.grossMarginPct')}</th>
                              </>
                            )}
                            {activeGraphModal === 'cash_flow_volume' && (
                              <>
                                <th className="p-2.5 text-right align-middle">{t('bi.inflows')}</th>
                                <th className="p-2.5 text-right align-middle">{t('bi.outflows')}</th>
                                <th className="p-2.5 text-right align-middle">{t('bi.netFlow')}</th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/40">
                          {getFilteredMonthlyData(accountingAnalytics.monthlyTrends, graphModalRange).map(m => {
                            const tradeMargin = m.sales - m.purchase;
                            const marginLabel = m.sales > 0 ? `${((m.grossProfit / m.sales) * 100).toFixed(1)}%` : 'N/A';
                            const netFlow = m.inflows - m.outflows;

                            return (
                              <tr key={m.month} className="hover:bg-muted/15 transition-colors">
                                <td className="p-2.5 font-bold text-foreground align-middle">{m.month}</td>
                                {activeGraphModal === 'sales_purchase' && (
                                  <>
                                    <td className="p-2.5 text-right font-bold text-blue-600 dark:text-blue-400 align-middle">
                                      {currencySymbol} {formatNumber(m.sales)}
                                    </td>
                                    <td className="p-2.5 text-right font-bold text-amber-600 dark:text-amber-400 align-middle">
                                      {currencySymbol} {formatNumber(m.purchase)}
                                    </td>
                                    <td className={cn("p-2.5 text-right font-bold align-middle", tradeMargin >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                                      {currencySymbol} {formatNumber(tradeMargin)}
                                    </td>
                                  </>
                                )}
                                {activeGraphModal === 'profit_trend' && (
                                  <>
                                    <td className="p-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400 align-middle">
                                      {currencySymbol} {formatNumber(m.grossProfit)}
                                    </td>
                                    <td className="p-2.5 text-right font-bold text-indigo-600 dark:text-indigo-400 align-middle">
                                      {currencySymbol} {formatNumber(m.netProfit)}
                                    </td>
                                    <td className="p-2.5 text-right font-bold text-muted-foreground align-middle">
                                      {marginLabel}
                                    </td>
                                  </>
                                )}
                                {activeGraphModal === 'cash_flow_volume' && (
                                  <>
                                    <td className="p-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400 align-middle">
                                      {currencySymbol} {formatNumber(m.inflows)}
                                    </td>
                                    <td className="p-2.5 text-right font-bold text-rose-600 dark:text-rose-400 align-middle">
                                      {currencySymbol} {formatNumber(m.outflows)}
                                    </td>
                                    <td className={cn("p-2.5 text-right font-bold align-middle", netFlow >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                                      {currencySymbol} {formatNumber(netFlow)}
                                    </td>
                                  </>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}

                    {/* TABLE 4: Cost Centres Detailed List */}
                    {activeGraphModal === 'cost_centres' && (
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border shadow-2xs z-10">
                          <tr>
                            <th className="p-2.5 align-middle">#</th>
                            <th className="p-2.5 align-middle">{t('bi.costHeadLedger')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.allocatedAmount')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.sharePct')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/40">
                          {(() => {
                            const totalExp = accountingAnalytics.allCostCentres?.reduce((s, c) => s + c.amount, 0) || 0;
                            const filtered = (accountingAnalytics.allCostCentres || []).filter(c => 
                              !graphModalSearch.trim() || c.name.toLowerCase().includes(graphModalSearch.toLowerCase().trim())
                            );

                            if (filtered.length === 0) {
                              return (
                                <tr>
                                  <td colSpan={4} className="p-6 text-center text-muted-foreground text-xs italic align-middle">
                                    {t('bi.noMatchingCostCentres')}
                                  </td>
                                </tr>
                              );
                            }

                            return filtered.map((c, idx) => (
                              <tr key={c.name} className="hover:bg-muted/15 transition-colors">
                                <td className="p-2.5 text-muted-foreground text-[10px] font-bold align-middle">{idx + 1}</td>
                                <td className="p-2.5 font-bold text-foreground truncate max-w-[200px] align-middle" title={c.name}>{c.name}</td>
                                <td className="p-2.5 text-right font-bold text-rose-600 dark:text-rose-400 align-middle">
                                  {currencySymbol} {formatNumber(c.amount)}
                                </td>
                                <td className="p-2.5 text-right text-muted-foreground font-bold align-middle">
                                  {totalExp > 0 ? ((c.amount / totalExp) * 100).toFixed(1) : '0.0'}%
                                </td>
                              </tr>
                            ));
                          })()}
                        </tbody>
                      </table>
                    )}

                    {/* TABLE 5: Stock Movement Monthly Detailed List */}
                    {activeGraphModal === 'stock_movement' && (
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border shadow-2xs z-10">
                          <tr>
                            <th className="p-2.5 align-middle">{t('bi.month')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.valuation')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.inwardQty')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.outwardQty')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.netMovement')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/40">
                          {getFilteredMonthlyData(inventoryAnalytics.stockMonthlyTrends, graphModalRange).map(m => {
                            const netM = m.inward - m.outward;
                            return (
                              <tr key={m.month} className="hover:bg-muted/15 transition-colors">
                                <td className="p-2.5 font-bold text-foreground align-middle">{m.month}</td>
                                <td className="p-2.5 text-right font-bold text-amber-500 align-middle">
                                  {currencySymbol} {formatNumber(m.valuation)}
                                </td>
                                <td className="p-2.5 text-right text-emerald-600 dark:text-emerald-400 font-mono align-middle">
                                  +{formatQuantity(m.inward, 'Pcs')}
                                </td>
                                <td className="p-2.5 text-right text-rose-600 dark:text-rose-400 font-mono align-middle">
                                  -{formatQuantity(m.outward, 'Pcs')}
                                </td>
                                <td className={cn("p-2.5 text-right font-bold font-mono align-middle", netM >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                                  {netM >= 0 ? '+' : ''}{formatQuantity(netM, 'Pcs')}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}

                    {/* TABLE 6: Stock Groups Detailed List */}
                    {activeGraphModal === 'stock_groups' && (
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border shadow-2xs z-10">
                          <tr>
                            <th className="p-2.5 align-middle">#</th>
                            <th className="p-2.5 align-middle">{t('bi.stockGroup')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.itemsCountCol')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.inStockQty')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.valuation')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.sharePct')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/40">
                          {(() => {
                            const totalVal = inventoryAnalytics.totalStockValue || 0;
                            const filtered = (inventoryAnalytics.allStockGroups || []).filter(g =>
                              !graphModalSearch.trim() || g.name.toLowerCase().includes(graphModalSearch.toLowerCase().trim())
                            );

                            if (filtered.length === 0) {
                              return (
                                <tr>
                                  <td colSpan={6} className="p-6 text-center text-muted-foreground text-xs italic align-middle">
                                    {t('bi.noMatchingStockGroups')}
                                  </td>
                                </tr>
                              );
                            }

                            return filtered.map((g, idx) => (
                              <tr key={g.name} className="hover:bg-muted/15 transition-colors">
                                <td className="p-2.5 text-muted-foreground text-[10px] font-bold align-middle">{idx + 1}</td>
                                <td className="p-2.5 font-bold text-foreground truncate max-w-[160px] align-middle" title={g.name}>{g.name}</td>
                                <td className="p-2.5 text-right text-muted-foreground align-middle">{g.count}</td>
                                <td className="p-2.5 text-right font-mono align-middle">{formatQuantity(g.qty, 'Pcs')}</td>
                                <td className="p-2.5 text-right font-bold text-foreground align-middle">
                                  {currencySymbol} {formatNumber(g.value)}
                                </td>
                                <td className="p-2.5 text-right font-bold text-blue-600 dark:text-blue-400 align-middle">
                                  {totalVal > 0 ? ((g.value / totalVal) * 100).toFixed(1) : '0.0'}%
                                </td>
                              </tr>
                            ));
                          })()}
                        </tbody>
                      </table>
                    )}

                    {/* TABLE 7: Stock Categories Detailed List */}
                    {activeGraphModal === 'stock_categories' && (
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border shadow-2xs z-10">
                          <tr>
                            <th className="p-2.5 align-middle">{t('bi.categoryName')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.inStockQty')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.valuation')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.sharePct')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/40">
                          {(() => {
                            const filtered = modalFilteredCategories;
                            if (filtered.length === 0) {
                              return (
                                <tr>
                                  <td colSpan={4} className="p-6 text-center text-muted-foreground text-xs italic align-middle">
                                    {t('bi.noMatchingCategories')}
                                  </td>
                                </tr>
                              );
                            }

                            return filtered.map(cat => {
                              const origIndex = inventoryAnalytics.allStockCategories.findIndex(c => c.name === cat.name);
                              const color = CATEGORY_COLORS[(origIndex >= 0 ? origIndex : 0) % CATEGORY_COLORS.length];
                              const share = inventoryAnalytics.totalStockValue > 0 
                                ? (cat.value / inventoryAnalytics.totalStockValue) * 100 
                                : 0;
                              return (
                                <tr key={cat.name} className="hover:bg-muted/20 transition-colors">
                                  <td className="p-2.5 font-bold text-foreground align-middle">
                                    <div className="flex items-center gap-2">
                                      <span 
                                        className="w-3 h-3 rounded-full inline-block shrink-0 shadow-2xs" 
                                        style={{ backgroundColor: color }} 
                                      />
                                      <span className="truncate max-w-[170px]" title={cat.name}>
                                        {cat.name}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="p-2.5 text-right text-muted-foreground font-mono align-middle">
                                    {formatQuantity(cat.qty, 'Pcs')}
                                  </td>
                                  <td className="p-2.5 text-right font-bold text-foreground font-mono align-middle">
                                    {currencySymbol} {formatNumber(cat.value)}
                                  </td>
                                  <td className="p-2.5 text-right font-mono text-emerald-600 dark:text-emerald-400 font-bold align-middle">
                                    {share.toFixed(1)}%
                                  </td>
                                </tr>
                              );
                            });
                          })()}
                        </tbody>
                      </table>
                    )}

                    {/* TABLE 8: Liquidity Accounts Detailed List */}
                    {activeGraphModal === 'liquidity_composition' && (
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border shadow-2xs z-10">
                          <tr>
                            <th className="p-2.5 align-middle">#</th>
                            <th className="p-2.5 align-middle">{t('bi.accountName')}</th>
                            <th className="p-2.5 align-middle">{t('common.type')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.closingBalance')}</th>
                            <th className="p-2.5 text-right align-middle">{t('bi.sharePct')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/40">
                          {(() => {
                            const totalLiq = bankingAnalytics.totalLiquidity || 0;
                            const filtered = (bankingAnalytics.allLiquidAccounts || []).filter(a =>
                              !graphModalSearch.trim() || a.name.toLowerCase().includes(graphModalSearch.toLowerCase().trim())
                            );

                            if (filtered.length === 0) {
                              return (
                                <tr>
                                  <td colSpan={5} className="p-6 text-center text-muted-foreground text-xs italic align-middle">
                                    {t('bi.noMatchingLiquidAccounts')}
                                  </td>
                                </tr>
                              );
                            }

                            return filtered.map((acc, idx) => (
                              <tr key={acc.name} className="hover:bg-muted/15 transition-colors">
                                <td className="p-2.5 text-muted-foreground text-[10px] font-bold align-middle">{idx + 1}</td>
                                <td className="p-2.5 font-bold text-foreground truncate max-w-[170px] align-middle" title={acc.name}>{acc.name}</td>
                                <td className="p-2.5 align-middle">
                                  <span className={cn(
                                    "px-1.5 py-0.5 text-[9px] rounded font-bold uppercase",
                                    acc.type === 'Cash in Hand' 
                                      ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20" 
                                      : "bg-blue-500/10 text-blue-500 border border-blue-500/20"
                                  )}>
                                    {acc.type === 'Cash in Hand' ? t('bi.cashInHand') : t('bi.bankAccounts')}
                                  </span>
                                </td>
                                <td className="p-2.5 text-right font-bold text-foreground font-mono align-middle">
                                  {currencySymbol} {formatNumber(acc.balance)}
                                </td>
                                <td className="p-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400 font-mono align-middle">
                                  {totalLiq > 0 ? ((Math.max(0, acc.balance) / totalLiq) * 100).toFixed(1) : '0.0'}%
                                </td>
                              </tr>
                            ));
                          })()}
                        </tbody>
                      </table>
                    )}

                    {/* TABLE 9: Cash Flow Dynamics Detailed Breakdown */}
                    {activeGraphModal === 'cash_flow_dynamics' && (
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-[10px] uppercase text-muted-foreground border-b border-border shadow-2xs z-10">
                          <tr>
                            <th className="p-2.5 align-middle">{t('bi.flowStream')}</th>
                            <th className="p-2.5 align-middle">{t('bi.classification')}</th>
                            <th className="p-2.5 text-right align-middle">{t('common.amount')}</th>
                            <th className="p-2.5 text-right align-middle">{t('common.status')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/40">
                          {bankingAnalytics.flowData.map((item: any, idx: number) => {
                            const isInflow = item.key ? item.key === 'inflow' : idx === 0;
                            return (
                              <tr key={item.key || item.name} className="hover:bg-muted/15 transition-colors">
                                <td className="p-2.5 font-bold text-foreground align-middle">{item.name}</td>
                                <td className="p-2.5 text-muted-foreground align-middle">
                                  {isInflow ? t('bi.inflowDesc') : t('bi.outflowDesc')}
                                </td>
                                <td className={cn(
                                  "p-2.5 text-right font-bold font-mono align-middle",
                                  isInflow ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                                )}>
                                  {currencySymbol} {formatNumber(item.amount)}
                                </td>
                                <td className="p-2.5 text-right font-bold align-middle">
                                  <span className={cn(
                                    "px-2 py-0.5 rounded text-[9px] uppercase font-bold",
                                    isInflow
                                      ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20" 
                                      : "bg-rose-500/10 text-rose-500 border border-rose-500/20"
                                  )}>
                                    {isInflow ? t('bi.incoming') : t('bi.outgoing')}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>

                  {/* Summary Footer Bar for Data Table */}
                  <div className="p-3 bg-muted/40 border border-border rounded flex items-center justify-between text-xs font-mono">
                    <span className="font-bold text-muted-foreground uppercase text-[10px]">
                      {activeGraphModal === 'sales_purchase' && t('bi.totalTurnoverVolume')}
                      {activeGraphModal === 'profit_trend' && t('bi.cumulativeNetProfit')}
                      {activeGraphModal === 'cash_flow_volume' && t('bi.totalTurnoverVolume')}
                      {activeGraphModal === 'cost_centres' && t('bi.allocatedExpenses')}
                      {activeGraphModal === 'stock_movement' && t('bi.closingValuation')}
                      {activeGraphModal === 'stock_groups' && t('bi.totalInventoryValue')}
                      {activeGraphModal === 'stock_categories' && t('bi.totalInventoryValue')}
                      {activeGraphModal === 'liquidity_composition' && t('bi.totalLiquidFunds')}
                      {activeGraphModal === 'cash_flow_dynamics' && t('bi.netCashGeneration')}
                    </span>
                    <span className="text-sm font-bold text-foreground font-mono">
                      {activeGraphModal === 'sales_purchase' && `${currencySymbol} ${formatNumber(accountingAnalytics.salesTotal + accountingAnalytics.purchaseTotal)}`}
                      {activeGraphModal === 'profit_trend' && `${currencySymbol} ${formatNumber(accountingAnalytics.netProfit)}`}
                      {activeGraphModal === 'cash_flow_volume' && `${currencySymbol} ${formatNumber(accountingAnalytics.monthlyTrends.reduce((s, m) => s + m.totalVolume, 0))}`}
                      {activeGraphModal === 'cost_centres' && `${currencySymbol} ${formatNumber(accountingAnalytics.allCostCentres?.reduce((s, c) => s + c.amount, 0) || 0)}`}
                      {activeGraphModal === 'stock_movement' && `${currencySymbol} ${formatNumber(inventoryAnalytics.closingStockValuation)}`}
                      {activeGraphModal === 'stock_groups' && `${currencySymbol} ${formatNumber(inventoryAnalytics.totalStockValue)}`}
                      {activeGraphModal === 'stock_categories' && `${currencySymbol} ${formatNumber(inventoryAnalytics.totalStockValue)}`}
                      {activeGraphModal === 'liquidity_composition' && `${currencySymbol} ${formatNumber(bankingAnalytics.totalLiquidity)}`}
                      {activeGraphModal === 'cash_flow_dynamics' && `${currencySymbol} ${formatNumber((bankingAnalytics.flowData[0]?.amount || 0) - (bankingAnalytics.flowData[1]?.amount || 0))}`}
                    </span>
                  </div>
                </div>
              </div>
            </EnterpriseModal>
    </>
  );
}
