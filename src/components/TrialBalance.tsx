import React, { useState, useEffect, useMemo } from 'react';
import { 
  Search, 
  Printer, 
  Download, 
  Filter, 
  Loader2, 
  ArrowLeft, 
  ChevronRight, 
  ChevronDown, 
  FileText, 
  Folder, 
  RefreshCw,
  SlidersHorizontal,
  ExternalLink,
  FileSpreadsheet,
  Mail,
  AlertCircle
} from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { cn, formatNumber, parseEntryDate, getMovementType } from '../lib/utils';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { executePrint, resolveCurrencyDisplaySymbol } from '../utils/printUtils';
import { exportToCSV, exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { printToPDF } from '../utils/pdfExportService';
import {
  buildTrialBalancePrintHtml,
  formatStatementDate,
  normalizeStatementDatePair
} from '../utils/reports/financialStatementReports';
import { resolveCompanyLegalIdentity } from '../constants/appIdentity';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { useNavigate } from 'react-router-dom';
import { EditableHeader } from './EditableHeader';
import { DateInput } from './DateInput';
import { soundService } from '../services/soundService';
import { TrialBalanceWorkbench } from './reports/TrialBalanceWorkbench';

interface LedgerItem {
  id: string;
  name: string;
  alias?: string;
  group_id?: string;
  group_name?: string;
  openingBalance: number;
  periodDebit: number;
  periodCredit: number;
  closingBalance: number;
  debit: number;
  credit: number;
}

interface SubgroupItem {
  id: string;
  name: string;
  parentGroupName: string;
  ledgers: LedgerItem[];
  debit: number;
  credit: number;
}

interface PrimaryGroupItem {
  id: string;
  name: string;
  nature: string;
  subgroups: SubgroupItem[];
  directLedgers: LedgerItem[];
  debit: number;
  credit: number;
}

const PRIMARY_GROUP_ORDER = [
  'Current Liabilities',
  'Current Assets',
  'Sales Accounts',
  'Purchase Accounts',
  'Direct Expenses',
  'Indirect Expenses',
  'Direct Incomes',
  'Indirect Incomes',
  'Capital Account',
  'Loans (Liability)',
  'Fixed Assets',
  'Investments',
  'Branch / Divisions',
  'Misc. Expenses (ASSET)',
  'Suspense A/c'
];

export function TrialBalance() {
  const navigate = useNavigate();
  const { user, company } = useAuth();
  const { t, language } = useLanguage();
  const settings = useSettings();
  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isPartialFallback, setIsPartialFallback] = useState(false);
  const [rawLedgers, setRawLedgers] = useState<any[]>([]);
  const [rawGroups, setRawGroups] = useState<any[]>([]);
  const [vouchers, setVouchers] = useState<any[]>([]);
  const [stockItems, setStockItems] = useState<any[]>([]);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_trial_balance') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_trial_balance', String(next));
      } catch {}
      return next;
    });
  };

  // Format mode: 'condensed' vs 'detailed'
  const [viewFormat, setViewFormat] = useState<'condensed' | 'detailed'>('condensed');

  // Collapse state for primary groups and subgroups
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [expandedSubgroups, setExpandedSubgroups] = useState<Record<string, boolean>>({});
  
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1).toLocaleDateString('en-CA');
  });
  const [endDate, setEndDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 0).toLocaleDateString('en-CA');
  });

  const tbReqIdRef = React.useRef(0);

  const fetchData = async (forceRefresh = false) => {
    if (!user?.companyId || !endDate || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return;
    const reqId = ++tbReqIdRef.current;
    const effectiveQueryEnd = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) && startDate > endDate ? startDate : endDate;
    try {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);

      const canQueryNetwork = erpService.canQueryNetwork();
      const hasValidQueryEnd = Boolean(effectiveQueryEnd && /^\d{4}-\d{2}-\d{2}$/.test(effectiveQueryEnd));
      const allowForce = forceRefresh && canQueryNetwork;

      const usedCachedVouchers = !(canQueryNetwork && hasValidQueryEnd);
      const [ledgersData, groupsData, vouchersData, itemsData] = await Promise.all([
        erpService.getLedgers(user.companyId, allowForce),
        erpService.getLedgerGroups(user.companyId),
        !usedCachedVouchers
          ? erpService.getVoucherEntriesByDateRange(user.companyId, '1900-01-01', effectiveQueryEnd, allowForce)
          : Promise.resolve(erpService.getCachedCollectionSnapshot('voucher_entries', user.companyId) || []),
        erpService.getItems(user.companyId, allowForce).catch(() => [])
      ]);
      if (reqId !== tbReqIdRef.current) return;

      setIsPartialFallback(usedCachedVouchers || !erpService.canQueryNetwork() || erpService.isCacheFallbackActive());
      setRawLedgers(ledgersData || []);
      setRawGroups(groupsData || []);
      setVouchers(vouchersData || []);
      setStockItems(itemsData || []);
    } catch (err) {
      if (reqId !== tbReqIdRef.current) return;
      console.error('Error fetching trial balance data:', err);
    } finally {
      if (reqId === tbReqIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    if (!endDate || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return;
    fetchData();
  }, [user?.companyId, endDate]);

  useEffect(() => {
    const onRefreshReq = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.companyId || detail.companyId === user?.companyId) {
        fetchData(true);
      }
    };
    window.addEventListener('erp_report_refresh_requested', onRefreshReq);
    return () => window.removeEventListener('erp_report_refresh_requested', onRefreshReq);
  }, [user?.companyId, startDate, endDate]);

  // Keyboard shortcut for toggling Condensed / Detailed (Alt+F1 or F5 in Tally)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.altKey && e.key === 'F1') || e.key === 'F5') {
        e.preventDefault();
        setViewFormat(prev => prev === 'condensed' ? 'detailed' : 'condensed');
        soundService.play('click');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Compute calculated balances for each ledger using O(L + V) index map
  const computedLedgers = useMemo<LedgerItem[]>(() => {
    const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(startDate, endDate);
    const byLedger = new Map<string, any[]>();
    vouchers.forEach((e) => {
      const lid = e?.ledger_id;
      if (!lid) return;
      const bucket = byLedger.get(lid);
      if (bucket) bucket.push(e);
      else byLedger.set(lid, [e]);
    });

    return rawLedgers.map(l => {
      const ledgerEntries = byLedger.get(l.id) || [];
      let movementBefore = 0;
      let periodDebit = 0;
      let periodCredit = 0;

      for (let i = 0; i < ledgerEntries.length; i++) {
        const e = ledgerEntries[i];
        if (!e.v_date) continue;
        if (e.v_date < effectiveStart) {
          movementBefore += Number(e.debit || 0) - Number(e.credit || 0);
        } else if (e.v_date <= effectiveEnd) {
          periodDebit += Number(e.debit || 0);
          periodCredit += Number(e.credit || 0);
        }
      }

      const openingBalance = (Number(l.opening_balance) || 0) + movementBefore;
      const closingBalance = openingBalance + periodDebit - periodCredit;

      const debit = closingBalance > 0 ? closingBalance : 0;
      const credit = closingBalance < 0 ? Math.abs(closingBalance) : 0;

      return {
        id: l.id,
        name: l.name,
        alias: l.alias,
        group_id: l.group_id,
        group_name: l.group_name || l.ledger_groups?.name || 'General Accounts',
        openingBalance,
        periodDebit,
        periodCredit,
        closingBalance,
        debit,
        credit
      };
    });
  }, [rawLedgers, vouchers, startDate, endDate]);

  // Hierarchical grouping structure matching Tally & screenshots
  const trialBalanceTree = useMemo(() => {
    // Helper to identify parent group
    const resolveParentGroupName = (gName: string, gId?: string): string => {
      const lower = (gName || '').toLowerCase().trim();
      const raw = rawGroups.find(g => g.id === gId || (g.name && g.name.toLowerCase().trim() === lower));

      // 1. If explicit parent_id in database
      if (raw && raw.parent_id) {
        const parentGroup = rawGroups.find(p => p.id === raw.parent_id);
        if (parentGroup && parentGroup.name) {
          return parentGroup.name;
        }
      }

      // 2. Standard Tally hierarchy mapping
      if (
        lower.includes('debtor') || 
        lower.includes('customer') || 
        lower.includes('cash') || 
        lower.includes('bank') || 
        lower.includes('stock') || 
        lower.includes('deposit') || 
        lower.includes('advance') ||
        lower === 'current assets'
      ) {
        return 'Current Assets';
      }

      if (
        lower.includes('creditor') || 
        lower.includes('supplier') || 
        lower.includes('vendor') || 
        lower.includes('duty') || 
        lower.includes('tax') || 
        lower.includes('provision') ||
        lower === 'current liabilities'
      ) {
        return 'Current Liabilities';
      }

      if (lower.includes('sale')) return 'Sales Accounts';
      if (lower.includes('purchase')) return 'Purchase Accounts';
      if (lower.includes('direct exp') || lower === 'direct expense' || lower === 'direct expenses') return 'Direct Expenses';
      if (lower.includes('indirect exp') || lower.includes('cost') || lower === 'indirect expense' || lower === 'indirect expenses') return 'Indirect Expenses';
      if (lower.includes('direct inc')) return 'Direct Incomes';
      if (lower.includes('indirect inc')) return 'Indirect Incomes';
      if (lower.includes('capital') || lower.includes('reserve') || lower.includes('surplus')) return 'Capital Account';
      if (lower.includes('loan') || lower.includes('od a/c')) return 'Loans (Liability)';
      if (lower.includes('fixed') || lower.includes('asset')) return 'Fixed Assets';
      if (lower.includes('investment')) return 'Investments';

      return 'Current Assets';
    };

    // Helper to determine if a group is a recognized sub-group vs a top group
    const isKnownSubgroup = (gName: string): boolean => {
      const lower = gName.toLowerCase().trim();
      const subNames = [
        'sundry creditors',
        'sundry debtors',
        'cash-in-hand',
        'cash in hand',
        'bank accounts',
        'opening stock',
        'stock-in-hand',
        'loans & advances (asset)',
        'loans and advances',
        'duties & taxes',
        'provisions',
        'bank od a/c',
        'secured loans',
        'unsecured loans',
        'reserves & surplus',
        'deposits (asset)'
      ];
      return subNames.some(s => lower.includes(s));
    };

    const groupMap = new Map<string, PrimaryGroupItem>();

    // Initialize standard primary groups
    PRIMARY_GROUP_ORDER.forEach(pName => {
      groupMap.set(pName, {
        id: `pg_${pName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        name: pName,
        nature: pName.includes('Liabilit') || pName.includes('Capital') || pName.includes('Loans') ? 'Liability' :
                pName.includes('Asset') ? 'Asset' :
                pName.includes('Sales') || pName.includes('Income') ? 'Income' : 'Expense',
        subgroups: [],
        directLedgers: [],
        debit: 0,
        credit: 0
      });
    });

    // Bucket each ledger
    computedLedgers.forEach(ledger => {
      // Check search filter
      if (search.trim()) {
        const query = search.toLowerCase().trim();
        const matches = 
          ledger.name.toLowerCase().includes(query) ||
          (ledger.alias && ledger.alias.toLowerCase().includes(query)) ||
          ledger.group_name.toLowerCase().includes(query);
        if (!matches) return;
      }

      // Special check: Opening Stock or Profit & Loss A/c
      const lNameLower = ledger.name.toLowerCase();
      if (lNameLower.includes('profit & loss') || lNameLower === 'profit and loss a/c') {
        // Will be displayed in dedicated P&L row
        return;
      }

      const rawGroupName = ledger.group_name;
      const parentName = resolveParentGroupName(rawGroupName, ledger.group_id);
      
      let pGroup = groupMap.get(parentName);
      if (!pGroup) {
        pGroup = {
          id: `pg_${parentName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
          name: parentName,
          nature: 'Asset',
          subgroups: [],
          directLedgers: [],
          debit: 0,
          credit: 0
        };
        groupMap.set(parentName, pGroup);
      }

      // Is it a subgroup (e.g. Sundry Creditors, Sundry Debtors, Bank Accounts, Cash-in-Hand)?
      const isSub = isKnownSubgroup(rawGroupName);

      if (isSub) {
        let sub = pGroup.subgroups.find(s => s.name.toLowerCase().trim() === rawGroupName.toLowerCase().trim());
        if (!sub) {
          sub = {
            id: `sub_${rawGroupName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
            name: rawGroupName,
            parentGroupName: parentName,
            ledgers: [],
            debit: 0,
            credit: 0
          };
          pGroup.subgroups.push(sub);
        }
        sub.ledgers.push(ledger);
        sub.debit += ledger.debit;
        sub.credit += ledger.credit;
      } else {
        // Direct ledger under primary group (e.g. Mess Bills under Current Liabilities, Sales A/C under Sales Accounts)
        pGroup.directLedgers.push(ledger);
      }

      pGroup.debit += ledger.debit;
      pGroup.credit += ledger.credit;
    });

    // Check if Opening Stock is tracked via items stock valuation and not yet present as a ledger
    const currentAssetsGroup = groupMap.get('Current Assets');
    if (currentAssetsGroup && stockItems.length > 0) {
      const hasStockLedger = currentAssetsGroup.subgroups.some(s => s.name.toLowerCase().includes('stock')) ||
                             currentAssetsGroup.directLedgers.some(l => l.name.toLowerCase().includes('stock'));
      
      if (!hasStockLedger && user?.companyId) {
        const cachedInvEntries = erpService.getCachedCollectionSnapshot('inventory_entries', user.companyId);
        const cachedVouchers = erpService.getCachedCollectionSnapshot('vouchers', user.companyId);
        const voucherTypeMap = new Map<string, string>();
        (cachedVouchers || []).forEach((v: any) => {
          if (v?.id) voucherTypeMap.set(v.id, v.v_type || '');
        });

        let totalStockValue = 0;
        const periodStartDate = parseEntryDate(startDate, null);

        if (cachedInvEntries && cachedInvEntries.length > 0) {
          const itemStates: Record<string, { total: number; godowns: Record<string, number> }> = {};
          stockItems.forEach((item: any) => {
            const godowns: Record<string, number> = {};
            (item.opening_godowns || []).forEach((ag: any) => {
              if (ag.godown_id) godowns[ag.godown_id] = Number(ag.qty) || 0;
            });
            const baseQty =
              item.opening_qty !== undefined
                ? Number(item.opening_qty) || 0
                : Object.values(godowns).reduce((s, q) => s + q, 0);
            itemStates[item.id] = { total: baseQty, godowns };
          });

          const preStartEntries = cachedInvEntries
            .filter((entry: any) => parseEntryDate(entry.date, entry.created_at) < periodStartDate)
            .sort((a: any, b: any) => {
              const dA = parseEntryDate(a.date, a.created_at);
              const dB = parseEntryDate(b.date, b.created_at);
              if (dA.getTime() !== dB.getTime()) return dA.getTime() - dB.getTime();
              return (a.created_at?.seconds || 0) - (b.created_at?.seconds || 0);
            });

          preStartEntries.forEach((entry: any) => {
            const state = itemStates[entry.item_id];
            if (!state) return;
            const enrichedEntry = {
              ...entry,
              v_type: entry.v_type || voucherTypeMap.get(entry.voucher_id) || '',
              m_type: entry.m_type || entry.movement_type || entry.entry_type || '',
            };
            const qty = (Number(enrichedEntry.qty) || 0) + (Number(enrichedEntry.free_qty) || 0);
            const mType = getMovementType(enrichedEntry);
            const isPhysical =
              enrichedEntry.v_type?.toLowerCase() === 'physical stock' ||
              !!enrichedEntry.is_physical_snapshot;
            const gId = enrichedEntry.godown_id;

            let adjustment = 0;
            if (isPhysical) {
              if (gId) {
                const oldVal = state.godowns[gId] || 0;
                adjustment = qty - oldVal;
                state.godowns[gId] = qty;
              } else {
                adjustment = qty - state.total;
                state.total = qty;
                Object.keys(state.godowns).forEach((k) => {
                  state.godowns[k] = 0;
                });
              }
            } else {
              adjustment = mType === 'inward' ? qty : -qty;
              if (gId) state.godowns[gId] = (state.godowns[gId] || 0) + adjustment;
            }

            if (!isPhysical || gId) {
              state.total += adjustment;
            }
          });

          totalStockValue = stockItems.reduce((sum: number, item: any) => {
            const qty = itemStates[item.id]?.total ?? 0;
            const rate = Number(item.avg_cost || item.opening_rate || item.purchase_price || item.rate || 0);
            return sum + Math.max(0, qty * rate);
          }, 0);
        } else {
          totalStockValue = stockItems.reduce((sum: number, item: any) => {
            const godownSum = Array.isArray(item.opening_godowns)
              ? item.opening_godowns.reduce((s: number, g: any) => s + (Number(g.qty) || 0), 0)
              : 0;
            const qty = Number(item.opening_qty ?? godownSum);
            const rate = Number(item.opening_rate || item.avg_cost || item.purchase_price || item.rate || 0);
            const explicitVal = Number(item.opening_value || 0);
            return sum + (explicitVal > 0 ? explicitVal : qty * rate);
          }, 0);
        }

        if (totalStockValue > 0) {
          currentAssetsGroup.directLedgers.unshift({
            id: 'virtual_opening_stock',
            name: t('tbWb.openingStock'),
            group_name: 'Current Assets',
            openingBalance: totalStockValue,
            periodDebit: 0,
            periodCredit: 0,
            closingBalance: totalStockValue,
            debit: totalStockValue,
            credit: 0
          });
          currentAssetsGroup.debit += totalStockValue;
        }
      }
    }

    // Filter out primary groups that have 0 debit and 0 credit (unless explicitly searching)
    const activeGroups: PrimaryGroupItem[] = [];
    PRIMARY_GROUP_ORDER.forEach(pName => {
      const g = groupMap.get(pName);
      if (g && (g.debit > 0 || g.credit > 0 || g.directLedgers.length > 0 || g.subgroups.length > 0)) {
        // Sort subgroups & direct ledgers nicely
        g.subgroups.sort((a, b) => a.name.localeCompare(b.name));
        g.directLedgers.sort((a, b) => a.name.localeCompare(b.name));
        activeGroups.push(g);
      }
    });

    // Add any custom active groups not in PRIMARY_GROUP_ORDER
    groupMap.forEach((g, key) => {
      if (!PRIMARY_GROUP_ORDER.includes(key) && (g.debit > 0 || g.credit > 0)) {
        activeGroups.push(g);
      }
    });

    return activeGroups;
  }, [computedLedgers, rawGroups, stockItems, search, startDate, user?.companyId, t]);

  // Profit & Loss calculation for Trial Balance
  const profitAndLossRow = useMemo(() => {
    // 1. Look for explicit Profit & Loss ledger (already excluded from trialBalanceTree)
    const explicitPnl = computedLedgers.find(l => {
      const n = l.name.toLowerCase();
      return n.includes('profit & loss') || n.includes('profit and loss');
    });

    if (explicitPnl && (explicitPnl.debit > 0 || explicitPnl.credit > 0)) {
      return {
        name: explicitPnl.name,
        openingBalance: explicitPnl.openingBalance,
        periodDebit: explicitPnl.periodDebit,
        periodCredit: explicitPnl.periodCredit,
        debit: explicitPnl.debit,
        credit: explicitPnl.credit,
        isExplicitLedger: true
      };
    }

    // 2. Derived net profit/loss from nominal groups (informational memo only — already counted in Income/Expense groups)
    let totalIncome = 0;
    let totalExpense = 0;

    trialBalanceTree.forEach(g => {
      if (g.nature === 'Income' || g.name.includes('Sales') || g.name.includes('Income')) {
        totalIncome += (g.credit - g.debit);
      } else if (g.nature === 'Expense' || g.name.includes('Purchase') || g.name.includes('Expense')) {
        totalExpense += (g.debit - g.credit);
      }
    });

    const netProfit = totalIncome - totalExpense;
    if (Math.abs(netProfit) > 0.01) {
      return {
        name: t('tbWb.plAccount'),
        debit: netProfit < 0 ? Math.abs(netProfit) : 0,
        credit: netProfit > 0 ? netProfit : 0,
        isExplicitLedger: false
      };
    }

    return null;
  }, [computedLedgers, trialBalanceTree, t]);

  // Difference in opening balances calculation without double-counting derived P&L
  const totalsAndDiff = useMemo(() => {
    let sumDebit = 0;
    let sumCredit = 0;

    trialBalanceTree.forEach(g => {
      sumDebit += g.debit;
      sumCredit += g.credit;
    });

    if (profitAndLossRow?.isExplicitLedger) {
      sumDebit += profitAndLossRow.debit;
      sumCredit += profitAndLossRow.credit;
    }

    const diff = sumDebit - sumCredit;
    let diffDebit = 0;
    let diffCredit = 0;

    if (Math.abs(diff) > 0.005) {
      if (diff > 0) {
        // Debits exceed credits -> difference placed on Credit side
        diffCredit = diff;
      } else {
        // Credits exceed debits -> difference placed on Debit side
        diffDebit = Math.abs(diff);
      }
    }

    const grandTotalDebit = sumDebit + diffDebit;
    const grandTotalCredit = sumCredit + diffCredit;

    return {
      sumDebit,
      sumCredit,
      diffDebit,
      diffCredit,
      hasDiff: Math.abs(diff) > 0.005,
      diffAmount: Math.abs(diff),
      grandTotalDebit,
      grandTotalCredit
    };
  }, [trialBalanceTree, profitAndLossRow]);

  const toggleGroupCollapse = (groupName: string) => {
    setCollapsedGroups(prev => ({
      ...prev,
      [groupName]: !prev[groupName]
    }));
  };

  const toggleSubgroupExpand = (subgroupId: string) => {
    setExpandedSubgroups(prev => ({
      ...prev,
      [subgroupId]: !prev[subgroupId]
    }));
  };

  const expandAll = () => {
    setCollapsedGroups({});
    const allSubs: Record<string, boolean> = {};
    trialBalanceTree.forEach(g => {
      g.subgroups.forEach(s => {
        allSubs[s.id] = true;
      });
    });
    setExpandedSubgroups(allSubs);
    setViewFormat('detailed');
    soundService.play('click');
  };

  const collapseAll = () => {
    const allGroups: Record<string, boolean> = {};
    trialBalanceTree.forEach(g => {
      allGroups[g.name] = true;
    });
    setCollapsedGroups(allGroups);
    setExpandedSubgroups({});
    setViewFormat('condensed');
    soundService.play('click');
  };

  const buildTrialBalanceExportRows = () => {
    const rows: Array<{
      level: string;
      particulars: string;
      group: string;
      debit: number;
      credit: number;
    }> = [];

    trialBalanceTree.forEach(g => {
      rows.push({
        level: 'Primary Group',
        particulars: g.name.toUpperCase(),
        group: 'PRIMARY GROUP',
        debit: g.debit > 0 ? Number(g.debit.toFixed(2)) : 0,
        credit: g.credit > 0 ? Number(g.credit.toFixed(2)) : 0
      });
      if (viewFormat === 'detailed') {
        g.subgroups.forEach(s => {
          rows.push({
            level: 'Subgroup',
            particulars: `  ${s.name}`,
            group: g.name,
            debit: s.debit > 0 ? Number(s.debit.toFixed(2)) : 0,
            credit: s.credit > 0 ? Number(s.credit.toFixed(2)) : 0
          });
          s.ledgers.forEach(l => {
            rows.push({
              level: 'Ledger',
              particulars: `    ${l.name}`,
              group: s.name,
              debit: l.debit > 0 ? Number(l.debit.toFixed(2)) : 0,
              credit: l.credit > 0 ? Number(l.credit.toFixed(2)) : 0
            });
          });
        });
        g.directLedgers.forEach(l => {
          rows.push({
            level: 'Ledger',
            particulars: `  ${l.name}`,
            group: g.name,
            debit: l.debit > 0 ? Number(l.debit.toFixed(2)) : 0,
            credit: l.credit > 0 ? Number(l.credit.toFixed(2)) : 0
          });
        });
      }
    });

    if (profitAndLossRow?.isExplicitLedger) {
      rows.push({
        level: 'P&L',
        particulars: profitAndLossRow.name,
        group: 'Profit & Loss A/c',
        debit: profitAndLossRow.debit > 0 ? Number(profitAndLossRow.debit.toFixed(2)) : 0,
        credit: profitAndLossRow.credit > 0 ? Number(profitAndLossRow.credit.toFixed(2)) : 0
      });
    }

    if (totalsAndDiff.hasDiff) {
      rows.push({
        level: 'Adjustment',
        particulars: 'Difference in opening balances',
        group: 'Opening Balance Difference',
        debit: totalsAndDiff.diffDebit > 0 ? Number(totalsAndDiff.diffDebit.toFixed(2)) : 0,
        credit: totalsAndDiff.diffCredit > 0 ? Number(totalsAndDiff.diffCredit.toFixed(2)) : 0
      });
    }

    return rows;
  };

  const getTrialBalancePrintPayload = () => {
    const query = search.trim().toLowerCase();
    const matchesQuery = (name?: string) =>
      !query || String(name || '').toLowerCase().includes(query);

    const excludedExplicitPnl = computedLedgers.find((l) => {
      const n = l.name.toLowerCase();
      return (n.includes('profit & loss') || n === 'profit and loss a/c') && matchesQuery(l.name);
    });
    const hasActiveExplicitPnl = Boolean(
      excludedExplicitPnl &&
        (Math.abs(excludedExplicitPnl.openingBalance) >= 0.005 ||
          excludedExplicitPnl.periodDebit >= 0.005 ||
          excludedExplicitPnl.periodCredit >= 0.005 ||
          excludedExplicitPnl.debit >= 0.005 ||
          excludedExplicitPnl.credit >= 0.005)
    );

    const pnlForPrint = hasActiveExplicitPnl && excludedExplicitPnl
      ? {
          name: excludedExplicitPnl.name,
          openingBalance: excludedExplicitPnl.openingBalance,
          periodDebit: excludedExplicitPnl.periodDebit,
          periodCredit: excludedExplicitPnl.periodCredit,
          debit: excludedExplicitPnl.debit,
          credit: excludedExplicitPnl.credit,
          isExplicitLedger: true
        }
      : profitAndLossRow && (profitAndLossRow.isExplicitLedger ? matchesQuery(profitAndLossRow.name) : trialBalanceTree.length > 0)
        ? profitAndLossRow
        : null;

    return buildTrialBalancePrintHtml({
      viewFormat,
      groups: trialBalanceTree,
      ledgers: computedLedgers,
      profitAndLoss: pnlForPrint,
      diff: totalsAndDiff,
      grandTotalDebit: totalsAndDiff.grandTotalDebit,
      grandTotalCredit: totalsAndDiff.grandTotalCredit,
      startDate,
      endDate,
      asOnDate: endDate,
      settings,
      company
    });
  };

  const handlePrint = () => {
    soundService.play('click');
    const { html } = getTrialBalancePrintPayload();
    executePrint(html);
  };

  const handleDownloadPDF = () => {
    soundService.play('click');
    const { html, orientation, subtitle } = getTrialBalancePrintPayload();
    const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(startDate, endDate);
    const formatLabel = viewFormat === 'condensed' ? 'Condensed' : 'Detailed';
    printToPDF({
      title: `Trial Balance (${formatLabel})`,
      subtitle,
      fileName: `Trial_Balance_${viewFormat}_${effectiveStart}_to_${effectiveEnd}`,
      htmlContent: html,
      orientation,
      fitToOnePageIfClose: true,
      settings,
      company
    });
  };

  const handleDownloadExcel = () => {
    soundService.play('click');
    const periodSubtitle = `Period: ${formatReportDate(startDate, settings.dateFormat)} to ${formatReportDate(endDate, settings.dateFormat)} (${viewFormat === 'condensed' ? 'Condensed' : 'Detailed'})`;
    const rows = buildTrialBalanceExportRows().map(r => [
      r.level,
      r.particulars,
      r.group,
      r.debit > 0 ? r.debit : '',
      r.credit > 0 ? r.credit : ''
    ]);

    exportStructuredExcel({
      fileName: `Trial_Balance_${viewFormat}_${startDate}_to_${endDate}`,
      sheetName: 'Trial Balance',
      title: `Trial Balance (${viewFormat === 'condensed' ? 'Condensed' : 'Detailed'})`,
      subtitle: periodSubtitle,
      headers: ['Level', 'Particulars', 'Group', 'Debit', 'Credit'],
      rows,
      footerRow: [
        'Total',
        'Grand Total',
        '',
        Number(totalsAndDiff.grandTotalDebit.toFixed(2)),
        Number(totalsAndDiff.grandTotalCredit.toFixed(2))
      ],
      settings,
      company
    });
  };

  const handleDownloadCSV = () => {
    soundService.play('click');
    const periodSubtitle = `Period: ${formatReportDate(startDate, settings.dateFormat)} to ${formatReportDate(endDate, settings.dateFormat)} (${viewFormat === 'condensed' ? 'Condensed' : 'Detailed'})`;
    const exportRows = buildTrialBalanceExportRows().map(r => ({
      'Level': r.level,
      'Particulars': r.particulars,
      'Group': r.group,
      'Debit': r.debit > 0 ? formatNumber(r.debit) : '',
      'Credit': r.credit > 0 ? formatNumber(r.credit) : ''
    }));

    exportRows.push({
      'Level': 'Total',
      'Particulars': 'Grand Total',
      'Group': 'TOTAL',
      'Debit': formatNumber(totalsAndDiff.grandTotalDebit),
      'Credit': formatNumber(totalsAndDiff.grandTotalCredit)
    });

    exportToCSV(
      `Trial_Balance_${viewFormat}_${startDate}_to_${endDate}`,
      `Trial Balance (${viewFormat === 'condensed' ? 'Condensed' : 'Detailed'}) — ${periodSubtitle}`,
      exportRows,
      ['Level', 'Particulars', 'Group', 'Debit', 'Credit'],
      settings,
      company
    );
  };

  const handleEmailReport = () => {
    soundService.play('click');
    const legal = resolveCompanyLegalIdentity(settings, company);
    const curr = resolveCurrencyDisplaySymbol(undefined, settings);
    const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(startDate, endDate);
    const periodSubtitle = `${formatStatementDate(effectiveStart, settings.dateFormat)} to ${formatStatementDate(effectiveEnd, settings.dateFormat)} (${viewFormat === 'condensed' ? 'Condensed' : 'Detailed'})`;
    const summaryLines = [
      `View Format: ${viewFormat === 'condensed' ? 'Condensed' : 'Detailed'}`,
      `Grand Total Debit: ${curr} ${formatNumber(totalsAndDiff.grandTotalDebit)}`,
      `Grand Total Credit: ${curr} ${formatNumber(totalsAndDiff.grandTotalCredit)}`,
      ...(profitAndLossRow
        ? [`${profitAndLossRow.name}: Dr ${curr} ${formatNumber(profitAndLossRow.debit)} / Cr ${curr} ${formatNumber(profitAndLossRow.credit)}`]
        : []),
      ...(totalsAndDiff.hasDiff
        ? [`Difference in Opening Balances: ${curr} ${formatNumber(totalsAndDiff.diffAmount)}`]
        : []),
      '',
      'Primary Groups:',
      ...trialBalanceTree.map(g => `- ${g.name}: Dr ${curr} ${formatNumber(g.debit)} | Cr ${curr} ${formatNumber(g.credit)}`)
    ];

    shareReportViaEmail({
      title: 'Trial Balance',
      subtitle: periodSubtitle,
      summaryLines,
      settings,
      company,
      recipientEmail: legal.printEmail || ''
    });
  };

  const handleOpenLedger = (ledgerId: string) => {
    if (ledgerId === 'virtual_opening_stock') {
      navigate(`/reports/stock?from=${startDate}&to=${endDate}`);
      return;
    }
    navigate(`/reports/ledger?ledgerId=${ledgerId}&from=${startDate}&to=${endDate}`);
  };

  const partialFallbackBanner = isPartialFallback ? (
    <div
      role="status"
      className="flex-none flex items-center gap-2 px-4 lg:px-6 py-2 bg-amber-500/10 border-b border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-medium"
    >
      <AlertCircle className="w-4 h-4 shrink-0" />
      <span>
        {language === 'bn'
          ? 'অফলাইন বা কোটা কুলডাউন সক্রিয়: আংশিক ক্যাশড ডেটা থেকে এই রিপোর্ট দেখানো হচ্ছে। সম্পূর্ণ হিসাবের জন্য অনলাইনে এসে রিফ্রেশ করুন।'
          : 'Offline or quota cooldown active: displaying report from partial cached snapshots. Reconnect and refresh for complete figures.'}
      </span>
    </div>
  ) : null;

  if (isWorkbenchMode) {
    const workbenchContent = (
      <TrialBalanceWorkbench
        loading={loading}
        refreshing={refreshing}
        startDate={startDate}
        endDate={endDate}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        search={search}
        onSearchChange={setSearch}
        viewFormat={viewFormat}
        onViewFormatChange={(fmt) => {
          setViewFormat(fmt);
          soundService.play('click');
        }}
        collapsedGroups={collapsedGroups}
        expandedSubgroups={expandedSubgroups}
        onToggleGroupCollapse={toggleGroupCollapse}
        onToggleSubgroupExpand={toggleSubgroupExpand}
        onExpandAll={expandAll}
        onCollapseAll={collapseAll}
        trialBalanceTree={trialBalanceTree}
        profitAndLossRow={profitAndLossRow}
        totalsAndDiff={totalsAndDiff}
        stripeView={stripeView}
        onToggleStripeView={toggleStripeView}
        onRefresh={() => fetchData(true)}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onDownloadCSV={handleDownloadCSV}
        onEmailReport={handleEmailReport}
        onOpenLedger={handleOpenLedger}
      />
    );
    if (isPartialFallback) {
      return (
        <div className="flex flex-col h-full min-h-0 overflow-hidden">
          {partialFallbackBanner}
          <div className="flex-1 min-h-0 overflow-hidden">{workbenchContent}</div>
        </div>
      );
    }
    return workbenchContent;
  }

  if (loading) {
    return <SkeletonLoader type="table" pageKey="reports" />;
  }

  return (
    <div className={cn(
      "flex flex-col h-full bg-background transition-colors text-[11px] overflow-hidden select-none",
      settings.reportsPageUiStyle === 'modern' ? "bg-muted/30" : "bg-background"
    )}>
      {partialFallbackBanner}
      {/* Permanent Fixed Header */}
      <div className={cn(
        "flex-none border-b shadow-sm px-4 lg:px-6 py-3.5 space-y-3 z-[40]",
        settings.reportsPageUiStyle === 'modern'
          ? "bg-card/95 backdrop-blur-md border-border"
          : "bg-background/95 backdrop-blur-md border-border"
      )}>
        {/* Top Title & Navigation */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="flex items-center gap-3">
            <button 
              onClick={() => navigate(-1)}
              className="p-1.5 bg-card border border-border text-muted-foreground hover:text-foreground rounded-lg transition-colors cursor-pointer"
              title={t('common.back')}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <EditableHeader 
              pageId="trial_balance"
              defaultTitle={t('tbWb.title')}
              defaultSubtitle={resolveCompanyLegalIdentity(settings, company).companyName || t('tbWb.subtitle')}
            />
          </div>

          {/* Action Buttons: Refresh, Print, Excel, CSV, PDF, Email */}
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            <button
              onClick={() => fetchData(true)}
              disabled={refreshing}
              className="px-2.5 py-1.5 border border-border text-foreground hover:bg-muted text-[11px] font-semibold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
              title={t('wb.refresh')}
            >
              <RefreshCw className={cn("w-3.5 h-3.5", refreshing && "animate-spin text-primary")} />
              <span className="hidden md:inline">{t('wb.refresh')}</span>
            </button>

            <button 
              onClick={handlePrint}
              className="px-2.5 py-1.5 bg-card border border-border text-foreground hover:bg-muted text-[11px] font-semibold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
              title={t('wb.print')}
            >
              <Printer className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="hidden sm:inline">{t('common.print')}</span>
            </button>

            <button 
              onClick={handleDownloadExcel}
              className="px-2.5 py-1.5 bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-bold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
              title={t('wb.exportExcel')}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>EXCEL</span>
            </button>

            <button 
              onClick={handleDownloadCSV}
              className="px-2.5 py-1.5 bg-card border border-border text-foreground hover:bg-muted text-[11px] font-semibold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
              title={t('ledgerWb.exportCsv')}
            >
              <Download className="w-3.5 h-3.5 text-muted-foreground" />
              <span>CSV</span>
            </button>

            <button 
              onClick={handleDownloadPDF}
              className="px-3 py-1.5 bg-primary text-primary-foreground hover:opacity-90 text-[11px] font-bold rounded-lg flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
              title={t('wb.printPdf')}
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>

            <button 
              onClick={handleEmailReport}
              className="px-2.5 py-1.5 bg-card border border-border text-foreground hover:bg-muted text-[11px] font-semibold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
              title={t('wb.emailReport')}
            >
              <Mail className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="hidden sm:inline">{t('common.email')}</span>
            </button>
          </div>
        </div>

        {/* Filter Toolbar: Format Toggle (Condensed vs Detailed) + Date Pickers + Search */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pt-1 border-t border-border/50">
          {/* Format Mode Toggle & Hierarchy Expanders */}
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-1 bg-muted/60 dark:bg-card border border-border rounded-lg shadow-inner">
              <button
                type="button"
                onClick={() => {
                  setViewFormat('condensed');
                  soundService.play('click');
                }}
                className={cn(
                  "px-3 py-1 text-[11px] font-bold uppercase rounded-md transition-all cursor-pointer flex items-center gap-1.5",
                  viewFormat === 'condensed'
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>{t('tbWb.condensed')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setViewFormat('detailed');
                  soundService.play('click');
                }}
                className={cn(
                  "px-3 py-1 text-[11px] font-bold uppercase rounded-md transition-all cursor-pointer flex items-center gap-1.5",
                  viewFormat === 'detailed'
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>{t('tbWb.detailed')}</span>
              </button>
            </div>

            <button
              onClick={expandAll}
              className="px-2 py-1 border border-border text-muted-foreground hover:text-foreground text-[10px] font-bold uppercase rounded transition-colors cursor-pointer"
            >
              {t('tbWb.expandAll')}
            </button>

            <button
              onClick={collapseAll}
              className="px-2 py-1 border border-border text-muted-foreground hover:text-foreground text-[10px] font-bold uppercase rounded transition-colors cursor-pointer"
            >
              {t('tbWb.collapseAll')}
            </button>
          </div>

          {/* Date Range & Search Box */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-muted-foreground uppercase font-semibold">{t('common.from')}:</span>
              <DateInput
                value={startDate}
                onChange={setStartDate}
                className="w-32 bg-card text-[11px]"
              />
              <span className="text-[10px] text-muted-foreground uppercase font-semibold ml-1">{t('common.to')}:</span>
              <DateInput
                value={endDate}
                onChange={setEndDate}
                className="w-32 bg-card text-[11px]"
              />
            </div>

            <div className="relative min-w-[200px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <input
                type="text"
                placeholder={t('tbWb.searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-card border border-border text-foreground pl-8 pr-6 py-1 text-[11px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors rounded-lg placeholder:text-muted-foreground"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground font-bold cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Scrollable Table Area */}
      <div className="flex-1 min-h-0 p-4 lg:p-6 flex flex-col overflow-hidden">
        <div id="trial-balance-report" className="flex-1 min-h-0 flex flex-col bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          <div className="flex-1 min-h-0 overflow-auto no-scrollbar">
          <table className="w-full text-left text-xs border-collapse">
            {/* Table Sticky Header */}
            <thead className="sticky top-0 z-20 bg-muted/90 dark:bg-card/95 backdrop-blur-md shadow-xs">
              <tr className="border-b border-border text-[10px] uppercase tracking-widest text-muted-foreground">
                <th 
                  rowSpan={2} 
                  className="px-4 py-2.5 font-bold border-r border-border text-foreground align-middle"
                >
                  {t('tbWb.particulars')}
                </th>
                <th 
                  colSpan={2} 
                  className="px-4 py-1.5 font-bold text-center border-b border-border text-foreground align-middle"
                >
                  {t('tbWb.closingBalance')}
                </th>
              </tr>
              <tr className="border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                <th 
                  className="px-4 py-2 font-bold text-right w-44 md:w-56 border-r border-border text-foreground align-middle"
                >
                  {t('tbWb.debit')}
                </th>
                <th 
                  className="px-4 py-2 font-bold text-right w-44 md:w-56 text-foreground align-middle"
                >
                  {t('tbWb.credit')}
                </th>
              </tr>
            </thead>

            {/* Table Body */}
            <tbody className="divide-y divide-border/40">
              {trialBalanceTree.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-6 py-16 text-center text-muted-foreground uppercase tracking-widest text-[11px] align-middle">
                    {t('tbWb.noRecords')}
                  </td>
                </tr>
              ) : (
                trialBalanceTree.map(group => {
                  const isGroupCollapsed = viewFormat === 'condensed' 
                    ? !collapsedGroups[group.name]
                    : collapsedGroups[group.name] === true;

                  return (
                    <React.Fragment key={group.id}>
                      {/* 1. Primary Group Header Row */}
                      <tr 
                        onClick={() => toggleGroupCollapse(group.name)}
                        className={cn(
                          "cursor-pointer transition-colors group select-none",
                          "bg-muted/40 dark:bg-card hover:bg-muted/70 dark:hover:bg-muted/30 font-bold border-t border-b border-border/80"
                        )}
                      >
                        <td className="px-4 py-2.5 text-foreground border-r border-border align-middle">
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground group-hover:text-foreground transition-transform">
                              {isGroupCollapsed ? (
                                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                              )}
                            </span>
                            <span className="font-bold text-foreground text-xs uppercase tracking-wide">
                              {group.name}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-2.5 text-right font-bold text-foreground tabular-nums border-r border-border align-middle">
                          {group.debit > 0 ? formatNumber(group.debit) : ''}
                        </td>

                        <td className="px-4 py-2.5 text-right font-bold text-foreground tabular-nums align-middle">
                          {group.credit > 0 ? formatNumber(group.credit) : ''}
                        </td>
                      </tr>

                      {/* 2. Subgroups & Direct Ledgers */}
                      {!isGroupCollapsed && (
                        <>
                          {group.subgroups.map(sub => {
                            const isSubExpanded = !!expandedSubgroups[sub.id];

                            return (
                              <React.Fragment key={sub.id}>
                                <tr 
                                  onClick={() => toggleSubgroupExpand(sub.id)}
                                  className="hover:bg-muted/30 dark:hover:bg-muted/20 transition-colors group cursor-pointer"
                                >
                                  <td className="py-2 pr-4 pl-8 text-foreground border-r border-border align-middle">
                                    <div className="flex items-center gap-2">
                                      <span className="text-muted-foreground/70 group-hover:text-foreground">
                                        {isSubExpanded ? (
                                          <ChevronDown className="w-3 h-3 shrink-0" />
                                        ) : (
                                          <ChevronRight className="w-3 h-3 shrink-0" />
                                        )}
                                      </span>
                                      <Folder className="w-3 h-3 text-muted-foreground shrink-0" />
                                      <span className="font-semibold text-foreground text-[11px]">
                                        {sub.name}
                                      </span>
                                      <span className="text-[9px] text-muted-foreground font-normal">
                                        ({sub.ledgers.length})
                                      </span>
                                    </div>
                                  </td>

                                  <td className="px-4 py-2 text-right font-semibold text-foreground tabular-nums border-r border-border align-middle">
                                    {sub.debit > 0 ? formatNumber(sub.debit) : ''}
                                  </td>

                                  <td className="px-4 py-2 text-right font-semibold text-foreground tabular-nums align-middle">
                                    {sub.credit > 0 ? formatNumber(sub.credit) : ''}
                                  </td>
                                </tr>

                                {isSubExpanded && sub.ledgers.map(ledger => (
                                  <tr 
                                    key={ledger.id}
                                    onClick={() => handleOpenLedger(ledger.id)}
                                    className="hover:bg-foreground/5 transition-colors group cursor-pointer text-[10.5px]"
                                  >
                                    <td className="py-1.5 pr-4 pl-14 text-muted-foreground hover:text-primary border-r border-border italic align-middle">
                                      <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                          <FileText className="w-3 h-3 text-muted-foreground/60 shrink-0" />
                                          <span>{ledger.name}</span>
                                          {ledger.alias && (
                                            <span className="text-[9px] opacity-75 font-normal">({ledger.alias})</span>
                                          )}
                                        </div>
                                        <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 text-primary shrink-0 transition-opacity" />
                                      </div>
                                    </td>

                                    <td className="px-4 py-1.5 text-right font-normal text-muted-foreground group-hover:text-foreground tabular-nums border-r border-border align-middle">
                                      {ledger.debit > 0 ? formatNumber(ledger.debit) : ''}
                                    </td>

                                    <td className="px-4 py-1.5 text-right font-normal text-muted-foreground group-hover:text-foreground tabular-nums align-middle">
                                      {ledger.credit > 0 ? formatNumber(ledger.credit) : ''}
                                    </td>
                                  </tr>
                                ))}
                              </React.Fragment>
                            );
                          })}

                          {group.directLedgers.map(ledger => (
                            <tr 
                              key={ledger.id}
                              onClick={() => handleOpenLedger(ledger.id)}
                              className="hover:bg-foreground/5 transition-colors group cursor-pointer text-[11px]"
                            >
                              <td className="py-2 pr-4 pl-8 text-foreground group-hover:text-primary border-r border-border italic font-normal align-middle">
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <FileText className="w-3 h-3 text-muted-foreground/60 shrink-0" />
                                    <span>{ledger.name}</span>
                                    {ledger.alias && (
                                      <span className="text-[9px] text-muted-foreground font-normal">({ledger.alias})</span>
                                    )}
                                  </div>
                                  <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 text-primary shrink-0 transition-opacity" />
                                </div>
                              </td>

                              <td className="px-4 py-2 text-right font-normal text-foreground tabular-nums border-r border-border align-middle">
                                {ledger.debit > 0 ? formatNumber(ledger.debit) : ''}
                              </td>

                              <td className="px-4 py-2 text-right font-normal text-foreground tabular-nums align-middle">
                                {ledger.credit > 0 ? formatNumber(ledger.credit) : ''}
                              </td>
                            </tr>
                          ))}
                        </>
                      )}
                    </React.Fragment>
                  );
                })
              )}

              {/* 3. Profit & Loss A/c Row (only explicit carried-forward ledger in totals; derived net profit shown as memo) */}
              {profitAndLossRow && profitAndLossRow.isExplicitLedger && (
                <tr className="border-t border-border font-normal italic text-foreground hover:bg-muted/20">
                  <td className="px-4 py-2.5 border-r border-border align-middle">
                    <div className="flex items-center gap-2">
                      <span className="w-3.5 h-3.5 shrink-0" />
                      <span>{profitAndLossRow.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums border-r border-border align-middle">
                    {profitAndLossRow.debit > 0 ? formatNumber(profitAndLossRow.debit) : ''}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold text-foreground tabular-nums align-middle">
                    {profitAndLossRow.credit > 0 ? formatNumber(profitAndLossRow.credit) : ''}
                  </td>
                </tr>
              )}
              {profitAndLossRow && !profitAndLossRow.isExplicitLedger && (
                <tr className="border-t border-border bg-muted/15 text-muted-foreground italic">
                  <td colSpan={3} className="px-4 py-2 text-[11px] align-middle">
                    <div className="flex items-center justify-between gap-2">
                      <span>{profitAndLossRow.name}</span>
                      <span className="font-semibold tabular-nums text-foreground">
                        {profitAndLossRow.credit > 0
                          ? `Net Profit: ৳ ${formatNumber(profitAndLossRow.credit)}`
                          : `Net Loss: ৳ ${formatNumber(profitAndLossRow.debit)}`}
                      </span>
                    </div>
                  </td>
                </tr>
              )}

              {/* 4. Difference in opening balances Row */}
              {totalsAndDiff.hasDiff && (
                <tr className="border-t border-border font-normal italic text-foreground hover:bg-rose-500/5">
                  <td className="px-4 py-2.5 border-r border-border text-muted-foreground align-middle">
                    <div className="flex items-center gap-2">
                      <span className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('tbWb.openingDiff')}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right text-foreground font-semibold tabular-nums border-r border-border align-middle">
                    {totalsAndDiff.diffDebit > 0 ? formatNumber(totalsAndDiff.diffDebit) : ''}
                  </td>
                  <td className="px-4 py-2.5 text-right text-foreground font-semibold tabular-nums align-middle">
                    {totalsAndDiff.diffCredit > 0 ? formatNumber(totalsAndDiff.diffCredit) : ''}
                  </td>
                </tr>
              )}
            </tbody>

            {/* 5. Grand Total Row */}
            <tfoot className="bg-muted/60 dark:bg-card border-t-2 border-b-4 border-double border-foreground/80 font-bold text-foreground">
              <tr>
                <td className="px-4 py-3 border-r border-border uppercase tracking-widest text-xs align-middle">
                  <span className="tracking-widest font-extrabold">{t('tbWb.grandTotal')}</span>
                </td>
                <td className="px-4 py-3 text-right text-foreground font-extrabold text-xs tabular-nums border-r border-border align-middle">
                  {formatNumber(totalsAndDiff.grandTotalDebit)}
                </td>
                <td className="px-4 py-3 text-right text-foreground font-extrabold text-xs tabular-nums align-middle">
                  {formatNumber(totalsAndDiff.grandTotalCredit)}
                </td>
              </tr>
            </tfoot>
          </table>
          </div>
        </div>
      </div>
    </div>
  );
}
