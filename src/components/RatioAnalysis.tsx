import React, { useState, useEffect, useRef } from 'react';
import { Activity, TrendingUp, Scale, Package, Loader2, Download, Printer, FileSpreadsheet, Mail, ArrowLeft, Info, BarChart2, Calendar } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { useNavigate } from 'react-router-dom';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { cn, formatNumber, formatToYMD, parseEntryDate, getMovementType, compareInventorySequence } from '../lib/utils';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportToCSV, exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import {
  formatDrCrAmount,
  formatStatementDate,
  resolveReportCurrency,
  sanitizeFileSegment,
} from '../utils/reports/financialStatementReports';
import { DateInput } from './DateInput';
import { EditableHeader } from './EditableHeader';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { RatioAnalysisWorkbench } from './reports/RatioAnalysisWorkbench';

export function RatioAnalysis() {
  const navigate = useNavigate();
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [showExplanation, setShowExplanation] = useState(true);
  const [viewVertical, setViewVertical] = useState(false);
  const [asOnDate, setAsOnDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 0).toLocaleDateString('en-CA');
  });
  const [fullPageHtml, setFullPageHtml] = useState<string | null>(null);
  const [enableStripeView, setEnableStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_ratio_analysis') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setEnableStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_ratio_analysis', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const reqIdRef = useRef(0);
  const lastCompanyIdRef = useRef<string | undefined>(undefined);

  const fetchAnalysisData = async (forceRefresh = false) => {
    const companyId = user?.companyId;
    if (!companyId || !/^\d{4}-\d{2}-\d{2}$/.test(asOnDate)) return;
    const reqId = ++reqIdRef.current;
    const allowNetwork = erpService.canQueryNetwork();
    const effectiveForce = forceRefresh && allowNetwork;
    setLoading(true);
    try {
        const [ledgers, vEntries, items, invEntries, vouchers] = allowNetwork
          ? await Promise.all([
              erpService.getLedgers(companyId, effectiveForce),
              erpService.getVoucherEntriesByDate(companyId, asOnDate, effectiveForce),
              erpService.getItems(companyId, effectiveForce),
              erpService.getInventoryEntriesByDate(companyId, '1900-01-01', asOnDate, effectiveForce),
              erpService.getVouchersByDateRange(companyId, '1900-01-01', asOnDate, effectiveForce)
            ])
          : [
              erpService.getCachedCollectionSnapshot('ledgers', companyId) || [],
              erpService.getCachedCollectionSnapshot('voucher_entries', companyId) || [],
              erpService.getCachedCollectionSnapshot('items', companyId) || [],
              erpService.getCachedCollectionSnapshot('inventory_entries', companyId) || [],
              erpService.getCachedCollectionSnapshot('vouchers', companyId) || []
            ];

        if (reqId !== reqIdRef.current) return;

        // Determine active financial year start (falls back to inception if unset or > asOnDate)
        const rawFyStart = settings.financialYearStart ? formatToYMD(settings.financialYearStart) : '';
        const hasValidFyStart = Boolean(rawFyStart && rawFyStart <= asOnDate);
        const fyStartDate = hasValidFyStart ? parseEntryDate(rawFyStart, null) : null;
        const asOnEndDate = parseEntryDate(asOnDate, null);
        asOnEndDate.setHours(23, 59, 59, 999);

        // 1. Calculate Cumulative Balance Sheet Balances (as of asOnDate)
        //    and Period-Consistent P&L Balances (FY-to-date when FY start <= asOnDate, else inception-to-date)
        const ledgerBalances: Record<string, number> = {};
        const fyMovementBalances: Record<string, number> = {};

        ledgers.forEach(l => {
          ledgerBalances[l.id] = Number(l.opening_balance) || 0;
          // Include opening_balance in FY movement only if no FY start scoping is splitting prior periods
          fyMovementBalances[l.id] = hasValidFyStart ? 0 : (Number(l.opening_balance) || 0);
        });

        (vEntries || []).forEach((e: any) => {
          const delta = (Number(e.debit) || 0) - (Number(e.credit) || 0);
          const lId = e.ledger_id;
          if (!lId) return;
          if (ledgerBalances[lId] === undefined) ledgerBalances[lId] = 0;
          ledgerBalances[lId] += delta;

          if (!hasValidFyStart) {
            if (fyMovementBalances[lId] === undefined) fyMovementBalances[lId] = 0;
            fyMovementBalances[lId] += delta;
          } else if (fyStartDate) {
            const eDate = parseEntryDate(e.v_date || e.date, e.createdAt);
            if (eDate >= fyStartDate && eDate <= asOnEndDate) {
              if (fyMovementBalances[lId] === undefined) fyMovementBalances[lId] = 0;
              fyMovementBalances[lId] += delta;
            }
          }
        });

        // If FY start is active, preserve ledger opening_balance when there are no pre-FY entries on P&L ledgers
        const hasPreFyEntries = hasValidFyStart && fyStartDate
          ? (vEntries || []).some((e: any) => parseEntryDate(e.v_date || e.date, e.createdAt) < fyStartDate)
          : false;
        const plBalances = hasPreFyEntries ? fyMovementBalances : ledgerBalances;

        // 2. Chronological Stock Valuation (aligned with StockSummary & ProfitAndLoss)
        const voucherMap: Record<string, any> = {};
        (vouchers || []).forEach((v: any) => {
          if (v?.id) voucherMap[v.id] = v;
        });

        const enrichedInv = (invEntries || []).map((e: any) => {
          const v = voucherMap[e.voucher_id] || {};
          const vType = (e.v_type || v.v_type || '').toString();
          const mType = e.m_type || e.movement_type || e.entry_type || v.m_type || v.movement_type || '';
          return {
            ...e,
            v_type: vType,
            v_no: e.v_no || v.v_no || '',
            v_serial_no: e.v_serial_no || v.serial_no || 0,
            v_createdAt: e.created_at || v.createdAt,
            date: e.date || v.v_date || '',
            m_type: getMovementType({ ...e, v_type: vType, m_type: mType })
          };
        }).sort((a: any, b: any) => compareInventorySequence(a, b));

        const calculateStockValue = (targetEndDate: Date | null): number => {
          const itemStates: Record<string, { total: number; godowns: Record<string, number> }> = {};
          (items || []).forEach((item: any) => {
            const godownBalances: Record<string, number> = {};
            (item.opening_godowns || []).forEach((ag: any) => {
              if (ag.godown_id) godownBalances[ag.godown_id] = Number(ag.qty) || 0;
            });
            itemStates[item.id] = {
              total: Number(item.opening_qty) || 0,
              godowns: godownBalances
            };
          });

          if (targetEndDate) {
            enrichedInv.forEach((entry: any) => {
              const entryDate = parseEntryDate(entry.date, entry.v_createdAt);
              if (entryDate > targetEndDate) return;

              const state = itemStates[entry.item_id];
              if (!state) return;

              const qty = (Number(entry.qty) || 0) + (Number(entry.free_qty) || 0);
              const mType = entry.m_type || getMovementType(entry);
              const isPhysical = (entry.v_type || '').toLowerCase() === 'physical stock' || !!entry.is_physical_snapshot;
              const gId = entry.godown_id;

              let adjustment = 0;
              if (isPhysical) {
                if (gId) {
                  const oldVal = state.godowns[gId] || 0;
                  adjustment = qty - oldVal;
                  state.godowns[gId] = qty;
                } else {
                  adjustment = qty - state.total;
                  state.total = qty;
                  Object.keys(state.godowns).forEach(k => {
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
          }

          return (items || []).reduce((sum: number, item: any) => {
            const state = itemStates[item.id];
            const qty = state ? Math.max(0, state.total) : 0;
            const rate = Number(item?.avg_cost) || Number(item?.opening_rate) || 0;
            return sum + (qty * rate);
          }, 0);
        };

        let dayBeforeFyEnd: Date | null = null;
        if (hasPreFyEntries && fyStartDate) {
          dayBeforeFyEnd = new Date(fyStartDate.getTime() - 1);
        }

        const openingStockValue = calculateStockValue(dayBeforeFyEnd);
        const closingStockValue = calculateStockValue(asOnEndDate);

        // 3. Safe Ledger Group Matching with Nature Verification (prevents opposite-nature or OD/charge misclassifications)
        const getLedgerNature = (l: any): string =>
          String(l?.nature || l?.ledger_groups?.nature || '').trim();

        const matchesGroup = (
          l: any,
          includesAny: string[],
          excludesAny: string[] = [],
          allowedNatures?: string[]
        ): boolean => {
          const nat = getLedgerNature(l);
          if (allowedNatures && allowedNatures.length > 0 && nat && !allowedNatures.includes(nat)) {
            return false;
          }
          const g = String(l?.group_name || l?.ledger_groups?.name || '').toLowerCase().trim();
          if (!g) return false;
          if (excludesAny.some(ex => g.includes(ex))) return false;
          return includesAny.some(inc => g.includes(inc));
        };

        const sumGroup = (
          balances: Record<string, number>,
          includesAny: string[],
          excludesAny: string[] = [],
          allowedNatures?: string[],
          nameExcludes: string[] = []
        ): number => {
          return ledgers
            .filter(l => {
              if (!matchesGroup(l, includesAny, excludesAny, allowedNatures)) return false;
              if (nameExcludes.length > 0) {
                const lName = String(l?.name || '').toLowerCase();
                if (nameExcludes.some(nx => lName.includes(nx))) return false;
              }
              return true;
            })
            .reduce((sum, l) => sum + (balances[l.id] || 0), 0);
        };

        const currentAssetsVal =
          sumGroup(
            ledgerBalances,
            ['current asset', 'bank account', 'cash-in-hand', 'cash in hand', 'sundry debtor', 'loans & advances (asset)', 'deposits (asset)'],
            ['expense', 'income', 'liability', 'bank od', 'bank occ', 'overdraft'],
            ['Asset'],
            ['charge', 'fee']
          ) + closingStockValue;
        const currentLiabilitiesVal = Math.max(
          0,
          -sumGroup(
            ledgerBalances,
            ['current liabilit', 'sundry creditor', 'duties & taxes', 'provision', 'bank od', 'bank occ'],
            ['asset', 'expense', 'income', 'loans & advances'],
            ['Liability']
          )
        );
        const workingCapital = currentAssetsVal - currentLiabilitiesVal;

        const cashInHand = sumGroup(ledgerBalances, ['cash-in-hand', 'cash in hand'], ['expense', 'income', 'liability'], ['Asset']);
        const bankAccounts = sumGroup(
          ledgerBalances,
          ['bank account'],
          ['bank od', 'bank occ', 'overdraft', 'expense', 'income', 'liability', 'charge'],
          ['Asset'],
          ['charge', 'fee']
        );
        const bankOD = Math.max(0, -sumGroup(ledgerBalances, ['bank od', 'bank occ', 'overdraft'], ['asset', 'expense', 'income'], ['Liability']));
        const debtors = sumGroup(ledgerBalances, ['sundry debtor'], ['expense', 'income', 'liability'], ['Asset']);
        const creditors = Math.max(0, -sumGroup(ledgerBalances, ['sundry creditor'], ['asset', 'expense', 'income'], ['Liability']));

        // 4. Trading & P&L Math (Preserving Dr/Cr Signs: Credit Income is negative in Dr-Cr, Debit Expense is positive)
        let salesVal = 0;
        let directIncomeVal = 0;
        let purchaseVal = 0;
        let directExpenseVal = 0;
        let indirectIncomeVal = 0;
        let indirectExpenseVal = 0;

        let cumTotalIncome = 0;
        let cumTotalExpense = 0;

        ledgers.forEach(l => {
          const bal = plBalances[l.id] || 0;
          const cumBal = ledgerBalances[l.id] || 0;
          const nat = getLedgerNature(l);

          if (nat === 'Income') cumTotalIncome += -cumBal;
          if (nat === 'Expense') cumTotalExpense += cumBal;

          if (matchesGroup(l, ['sales account', 'sales'], ['expense', 'purchase', 'promotion', 'commission', 'discount'], ['Income'])) {
            salesVal += -bal;
          } else if (matchesGroup(l, ['direct income'], ['indirect', 'expense'], ['Income'])) {
            directIncomeVal += -bal;
          } else if (matchesGroup(l, ['purchase account', 'purchase'], ['income', 'sales'], ['Expense'])) {
            purchaseVal += bal;
          } else if (matchesGroup(l, ['direct expense'], ['indirect', 'income'], ['Expense'])) {
            directExpenseVal += bal;
          } else if (nat === 'Income') {
            indirectIncomeVal += -bal;
          } else if (nat === 'Expense') {
            indirectExpenseVal += bal;
          }
        });

        const cogs = openingStockValue + purchaseVal + directExpenseVal - closingStockValue;
        const grossProfit = (salesVal + directIncomeVal + closingStockValue) - (openingStockValue + purchaseVal + directExpenseVal);
        const netProfit = grossProfit + indirectIncomeVal - indirectExpenseVal;

        const initialOpeningStock = calculateStockValue(null);
        const cumNetProfit = (cumTotalIncome + closingStockValue) - (cumTotalExpense + initialOpeningStock);

        const capitalAcc = -sumGroup(ledgerBalances, ['capital account', 'reserve'], ['asset', 'expense', 'income'], ['Liability']);
        const loansLiability = Math.max(
          0,
          -sumGroup(
            ledgerBalances,
            ['loans (liability)', 'secured loan', 'unsecured loan'],
            ['loans & advances', 'asset', 'expense', 'income'],
            ['Liability']
          )
        );
        const equityBase = capitalAcc + cumNetProfit;

        setData({
          groups: [
            { name: 'Working Capital', value: workingCapital, formula: '(Current Assets-Current Liabilities)' },
            { name: 'Cash-in-Hand', value: cashInHand },
            { name: 'Bank Accounts', value: bankAccounts },
            { name: 'Bank OD A/c', value: -bankOD },
            { name: 'Sundry Debtors', value: debtors },
            { name: 'Sundry Creditors', value: -creditors },
            { name: 'Sales Accounts', value: -salesVal },
            { name: 'Purchase Accounts', value: purchaseVal },
            { name: 'Stock-in-Hand', value: closingStockValue },
            { name: 'Nett Profit', value: -netProfit },
            {
              name: 'Wkg. Capital Turnover',
              value: workingCapital > 0 && salesVal > 0 ? (salesVal / workingCapital) : null,
              note: workingCapital < 0
                ? 'Negative Working Capital'
                : workingCapital === 0
                  ? 'Zero Working Capital'
                  : salesVal <= 0
                    ? 'Zero Sales'
                    : undefined,
              formula: '(Sales Accounts / Working Capital)',
              isRatio: true
            },
            {
              name: 'Inventory Turnover',
              value: closingStockValue > 0 && salesVal > 0 ? (salesVal / closingStockValue) : null,
              note: closingStockValue < 0
                ? 'Negative Closing Stock'
                : closingStockValue === 0
                  ? 'Zero Closing Stock'
                  : salesVal <= 0
                    ? 'Zero Sales'
                    : undefined,
              formula: '(Sales Accounts / Closing Stock)',
              isRatio: true
            },
          ],
          ratios: [
            {
              name: 'Current Ratio',
              value: currentLiabilitiesVal > 0 ? (currentAssetsVal / currentLiabilitiesVal) : null,
              note: currentLiabilitiesVal < 0 ? 'Negative Current Liabilities' : (currentLiabilitiesVal === 0 ? 'Zero Current Liabilities' : undefined),
              formula: '(Current Assets : Current Liabilities)',
              type: 'ratio'
            },
            {
              name: 'Quick Ratio',
              value: currentLiabilitiesVal > 0 ? ((currentAssetsVal - closingStockValue) / currentLiabilitiesVal) : null,
              note: currentLiabilitiesVal < 0 ? 'Negative Current Liabilities' : (currentLiabilitiesVal === 0 ? 'Zero Current Liabilities' : undefined),
              formula: '(Current Assets-Stock-in-Hand : Current Liabilities)',
              type: 'ratio'
            },
            {
              name: 'Debt/Equity Ratio',
              value: equityBase > 0 ? (loansLiability / equityBase) : null,
              note: equityBase < 0 ? 'Negative Equity' : 'Zero Equity',
              formula: '(Loans (Liability) : Capital Account + Nett Profit)',
              type: 'ratio'
            },
            {
              name: 'Gross Profit %',
              value: salesVal > 0 ? ((grossProfit / salesVal) * 100) : null,
              note: salesVal <= 0 ? 'Zero Sales' : undefined,
              formula: '(Gross Profit / Sales Accounts) %',
              type: 'percent'
            },
            {
              name: 'Nett Profit %',
              value: salesVal > 0 ? ((netProfit / salesVal) * 100) : null,
              note: salesVal <= 0 ? 'Zero Sales' : undefined,
              formula: '(Nett Profit / Sales Accounts) %',
              type: 'percent'
            },
            {
              name: 'Operating Cost %',
              value: salesVal > 0 ? (((cogs + indirectExpenseVal) / salesVal) * 100) : null,
              note: salesVal <= 0 ? 'Zero Sales' : undefined,
              formula: '((COGS + Indirect Expenses) / Sales Accounts) %',
              type: 'percent'
            },
            {
              name: 'Recv. Turnover in days',
              value: salesVal > 0 && debtors >= 0 ? (debtors > 0 ? (debtors / (salesVal / 365)) : 0) : null,
              note: salesVal <= 0 ? 'Zero Sales' : (debtors < 0 ? 'Negative Debtors' : undefined),
              formula: '(payment performance of Debtors)',
              type: 'days'
            },
            {
              name: 'Return on Investment %',
              value: equityBase > 0 ? ((netProfit / equityBase) * 100) : null,
              note: equityBase < 0 ? 'Negative Equity' : 'Zero Equity',
              formula: '(Nett Profit / Capital Account + Nett Profit) %',
              type: 'percent'
            },
            {
              name: 'Return on Wkg. Capital %',
              value: workingCapital > 0 ? ((netProfit / workingCapital) * 100) : null,
              note: workingCapital < 0 ? 'Negative Working Capital' : 'Zero Working Capital',
              formula: '(Nett Profit / Working Capital) %',
              type: 'percent'
            },
          ]
        });
        if (reqId !== reqIdRef.current) return;
      } catch (err) {
        if (reqId === reqIdRef.current) {
          console.error('Ratio analysis error:', err);
        }
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
  };

  useEffect(() => {
    const companyId = user?.companyId;
    if (lastCompanyIdRef.current !== undefined && lastCompanyIdRef.current !== companyId) {
      setData(null);
    }
    lastCompanyIdRef.current = companyId;
    fetchAnalysisData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.companyId, asOnDate, settings.financialYearStart]);

  const reportCurrency = resolveReportCurrency(settings, company);
  const asOnSubtitle = `As on ${formatStatementDate(asOnDate, settings.dateFormat)}`;

  const formatGroupDisplay = (group: any) => {
    if (group.value === null || group.value === undefined || Number.isNaN(Number(group.value))) {
      return group.note ? `N/A (${group.note})` : 'N/A';
    }
    return group.isRatio
      ? Number(group.value).toFixed(2)
      : formatDrCrAmount(Number(group.value));
  };

  const formatRatioDisplay = (ratio: any) => {
    if (ratio.value === null || ratio.value === undefined || Number.isNaN(Number(ratio.value))) {
      return ratio.note ? `N/A (${ratio.note})` : 'N/A';
    }
    return ratio.type === 'ratio'
      ? `${Number(ratio.value).toFixed(2)} : 1`
      : ratio.type === 'percent'
        ? `${Number(ratio.value).toFixed(2)} %`
        : `${Number(ratio.value).toFixed(2)} days`;
  };

  const buildRatioAnalysisPrintHtml = () => {
    const groups = data?.groups || [];
    const ratios = data?.ratios || [];

    const workingCap = groups.find((g: any) => g.name === 'Working Capital');
    const netProfitGroup = groups.find((g: any) => g.name === 'Nett Profit');
    const currentRatio = ratios.find((r: any) => r.name === 'Current Ratio');
    const gpRatio = ratios.find((r: any) => r.name === 'Gross Profit %');

    return buildReportPrintHtml({
      title: 'Ratio Analysis Report',
      subtitle: asOnSubtitle,
      settings,
      company,
      orientation: 'portrait',
      summaryCards: [
        {
          label: 'Working Capital',
          value: workingCap ? `${reportCurrency} ${formatGroupDisplay(workingCap)}` : `${reportCurrency} 0.00`
        },
        {
          label: 'Nett Profit',
          value: netProfitGroup ? `${reportCurrency} ${formatGroupDisplay(netProfitGroup)}` : `${reportCurrency} 0.00`
        },
        { label: 'Current Ratio', value: currentRatio ? formatRatioDisplay(currentRatio) : 'N/A' },
        { label: 'Gross Profit %', value: gpRatio ? formatRatioDisplay(gpRatio) : 'N/A' }
      ],
      sections: [
        {
          heading: 'Principal Groups',
          columns: [
            { label: 'Particulars', width: '44%' },
            { label: 'Formula / Basis', width: '32%' },
            { label: `Value (${reportCurrency})`, align: 'right', width: '24%' }
          ],
          rows: groups.map((g: any) => ({
            cells: [g.name, showExplanation && g.formula ? g.formula : '—', formatGroupDisplay(g)],
            tone: g.value === null || g.value === undefined ? 'negative' : (g.isRatio ? 'neutral' : (g.value >= 0 ? 'positive' : 'negative'))
          })),
          emptyMessage: 'No group data available'
        },
        {
          heading: 'Principal Ratios',
          columns: [
            { label: 'Particulars', width: '44%' },
            { label: 'Formula / Basis', width: '32%' },
            { label: 'Value', align: 'right', width: '24%' }
          ],
          rows: ratios.map((r: any) => ({
            cells: [r.name, showExplanation && r.formula ? r.formula : '—', formatRatioDisplay(r)],
            tone: r.value === null || r.value === undefined ? 'negative' : (r.value >= 0 ? 'positive' : 'negative')
          })),
          emptyMessage: 'No ratio data available'
        }
      ]
    });
  };

  const handlePrint = () => {
    if (!data) return;
    executePrint(buildRatioAnalysisPrintHtml());
  };

  const handleDownloadPDF = () => {
    if (!data) return;
    printToPDF({
      title: 'Ratio Analysis Report',
      subtitle: asOnSubtitle,
      fileName: `Ratio_Analysis_${sanitizeFileSegment(asOnDate)}`,
      htmlContent: buildRatioAnalysisPrintHtml(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company
    });
  };

  const handleDownloadExcel = () => {
    if (!data) return;
    const rows: Record<string, any>[] = [
      ...data.groups.map((g: any) => ({
        section: 'Principal Groups',
        particulars: g.name,
        formula: g.formula || '',
        value: g.value === null || g.value === undefined ? 'N/A' : Number(Math.abs(g.value).toFixed(2)),
        unit_sign: g.value === null || g.value === undefined ? (g.note || 'N/A') : (g.isRatio ? 'Ratio' : (g.value >= 0 ? 'Dr' : 'Cr'))
      })),
      ...data.ratios.map((r: any) => ({
        section: 'Principal Ratios',
        particulars: r.name,
        formula: r.formula || '',
        value: r.value === null || r.value === undefined ? 'N/A' : Number(r.value.toFixed(2)),
        unit_sign: r.value === null || r.value === undefined ? (r.note || 'N/A') : (r.type === 'ratio' ? ': 1' : r.type === 'percent' ? '%' : 'days')
      }))
    ];

    exportStructuredExcel({
      fileName: `Ratio_Analysis_${asOnDate}`,
      sheetName: 'Ratio Analysis',
      title: 'Ratio Analysis Report',
      subtitle: asOnSubtitle,
      headers: ['Section', 'Particulars', 'Formula', 'Value', 'Unit / Sign'],
      rows: rows.map(r => [r.section, r.particulars, r.formula, r.value, r.unit_sign]),
      settings,
      company
    });
  };

  const handleDownloadCSV = () => {
    if (!data) return;
    const exportData: any[] = [];
    exportData.push({ Type: 'GROUP', Particulars: 'PRINCIPAL GROUPS', Formula: '', Value: '' });
    data.groups.forEach((g: any) =>
      exportData.push({
        Type: 'GROUP',
        Particulars: g.name,
        Formula: g.formula || '',
        Value: formatGroupDisplay(g)
      })
    );
    exportData.push({ Type: 'RATIO', Particulars: 'PRINCIPAL RATIOS', Formula: '', Value: '' });
    data.ratios.forEach((r: any) =>
      exportData.push({
        Type: 'RATIO',
        Particulars: r.name,
        Formula: r.formula || '',
        Value: formatRatioDisplay(r)
      })
    );
    exportToCSV(`Ratio_Analysis_${asOnDate}`, 'Ratio Analysis', exportData, ['Type', 'Particulars', 'Formula', 'Value'], settings, company);
  };

  const handleEmailReport = () => {
    if (!data) return;
    shareReportViaEmail({
      title: 'Ratio Analysis Report',
      subtitle: asOnSubtitle,
      settings,
      company,
      summaryLines: [
        'PRINCIPAL GROUPS:',
        ...data.groups.map((g: any) => `- ${g.name}: ${formatGroupDisplay(g)}`),
        '',
        'PRINCIPAL RATIOS:',
        ...data.ratios.map((r: any) => `- ${r.name}: ${formatRatioDisplay(r)}`)
      ]
    });
  };

  const activeData = data || { groups: [], ratios: [] };

  if (settings.ratioAnalysisPageUiStyle === 'workbench') {
    return (
      <>
        <RatioAnalysisWorkbench
          asOnDate={asOnDate}
          onAsOnDateChange={setAsOnDate}
          loading={loading}
          groups={activeData.groups}
          ratios={activeData.ratios}
          showExplanation={showExplanation}
          onToggleExplanation={() => setShowExplanation((prev) => !prev)}
          viewVertical={viewVertical}
          onToggleVertical={() => setViewVertical((prev) => !prev)}
          enableStripeView={enableStripeView}
          onToggleStripeView={toggleStripeView}
          isModalOpen={!!fullPageHtml}
          onRefresh={() => fetchAnalysisData(true)}
          onFullPageView={() => data && setFullPageHtml(buildRatioAnalysisPrintHtml())}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleDownloadExcel}
          onEmailReport={handleEmailReport}
        />

        <EnterpriseModal
          isOpen={!!fullPageHtml}
          onClose={() => setFullPageHtml(null)}
          title={t('repWb.fullPagePreviewTitle', {
            report: t('nav.ratioAnalysis'),
            period: asOnSubtitle,
          })}
          size="full"
          className="h-[90vh]"
          bodyClassName="p-0 overflow-hidden bg-white"
          headerExtra={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="px-3 py-1.5 text-xs font-bold uppercase border border-border bg-card text-foreground hover:bg-muted rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> {t('common.print')}
              </button>
              <button
                type="button"
                onClick={handleDownloadPDF}
                className="px-3 py-1.5 text-xs font-bold uppercase bg-primary text-primary-foreground hover:opacity-90 rounded-lg flex items-center gap-1.5 transition-opacity cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> {t('common.pdf')}
              </button>
            </div>
          }
        >
          {fullPageHtml && (
            <iframe
              title="Ratio Analysis Full Page Preview"
              sandbox="allow-same-origin"
              srcDoc={fullPageHtml}
              className="w-full h-full border-0 bg-white"
            />
          )}
        </EnterpriseModal>
      </>
    );
  }

  const renderGroups = () => (
    <div className="flex flex-col">
      <div className="bg-muted px-4 py-2.5 border-b border-border flex justify-between items-center">
        <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">{t('repWb.principalGroups')}</span>
      </div>
      <div className="flex-1 divide-y divide-border/40">
        {activeData.groups.map((group: any) => (
          <div key={group.name} className="px-4 py-2.5 group hover:bg-muted/70 transition-colors cursor-pointer border-l-4 border-transparent hover:border-primary">
            <div className="flex justify-between items-center gap-3">
              <div className="flex flex-col min-w-0">
                <span className="text-[13px] font-semibold text-foreground leading-tight">
                  {group.name}
                </span>
                {showExplanation && group.formula && (
                  <span className="text-[11px] italic text-muted-foreground leading-tight mt-0.5">{group.formula}</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {group.value === null || group.value === undefined ? (
                  <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                    N/A{group.note ? ` · ${group.note}` : ''}
                  </span>
                ) : (
                  <>
                    <span className="text-[13px] font-bold text-foreground tabular-nums">
                      {group.isRatio ? group.value.toFixed(2) : formatNumber(Math.abs(group.value))}
                    </span>
                    {!group.isRatio && (
                      <span className="text-[11px] font-semibold text-muted-foreground min-w-[20px]">
                        {group.value >= 0 ? 'Dr' : 'Cr'}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderRatios = () => (
    <div className={cn("flex flex-col", viewVertical ? "" : "bg-muted/5")}>
      <div className="bg-muted px-4 py-2.5 border-b border-border flex justify-between items-center">
        <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">{t('repWb.principalRatios')}</span>
      </div>
      <div className="flex-1 divide-y divide-border/40">
        {activeData.ratios.map((ratio: any) => (
          <div key={ratio.name} className="px-4 py-2.5 group hover:bg-muted/70 transition-colors cursor-pointer border-l-4 border-transparent hover:border-primary">
            <div className="flex justify-between items-center gap-3">
              <div className="flex flex-col min-w-0">
                <span className="text-[13px] font-semibold text-foreground leading-tight">
                  {ratio.name}
                </span>
                {showExplanation && ratio.formula && (
                  <span className="text-[11px] italic text-muted-foreground leading-tight mt-0.5">{ratio.formula}</span>
                )}
              </div>
              {ratio.value === null || ratio.value === undefined ? (
                <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 shrink-0">
                  N/A{ratio.note ? ` · ${ratio.note}` : ''}
                </span>
              ) : (
                <span className="text-[13px] font-bold text-foreground tabular-nums shrink-0">
                  {ratio.type === 'ratio' ? `${ratio.value.toFixed(2)} : 1` : 
                   ratio.type === 'percent' ? `${ratio.value.toFixed(2)} %` : 
                   `${ratio.value.toFixed(2)} ${t('repWb.daysUnit')}`}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background transition-colors">
      {/* Fixed Header Section */}
      <div className="flex-none bg-card/90 backdrop-blur-sm border-b border-border shadow-xs px-4 lg:px-6 py-4 z-30">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
          <div className="flex-1 w-full sm:max-w-xs">
            <DateInput
              label={t('reports.asOnDate')}
              value={asOnDate}
              onChange={setAsOnDate}
              className="w-full"
            />
          </div>
          <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-end">
            <button 
              onClick={() => setShowExplanation(!showExplanation)}
              className={cn("px-3 py-2 rounded-lg border flex items-center gap-1.5 text-[11px] font-semibold transition-colors", showExplanation ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground hover:text-foreground hover:bg-muted")}
            >
              <Info className="w-3.5 h-3.5" /> {showExplanation ? t('repWb.hideExplanation') : t('repWb.showExplanationBtn')}
            </button>
            <button 
              onClick={() => setViewVertical(!viewVertical)}
              className={cn("px-3 py-2 rounded-lg border flex items-center gap-1.5 text-[11px] font-semibold transition-colors", viewVertical ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground hover:text-foreground hover:bg-muted")}
            >
              <BarChart2 className="w-3.5 h-3.5" /> {viewVertical ? t('repWb.standardView') : t('repWb.verticalAnalysis')}
            </button>
            <button
              onClick={handleDownloadExcel}
              disabled={loading || !data}
              className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors flex items-center gap-1.5 text-[11px] font-semibold disabled:opacity-50"
              title={t('repWb.exportExcelTooltip')}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> {t('common.excel')}
            </button>
            <button
              onClick={handleDownloadCSV}
              disabled={loading || !data}
              className="px-3 py-2 rounded-lg bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex items-center gap-1.5 text-[11px] font-semibold disabled:opacity-50"
              title={t('common.downloadCsv')}
            >
              <Download className="w-3.5 h-3.5" /> {t('common.csv')}
            </button>
            <button 
              onClick={handlePrint}
              disabled={loading || !data}
              className="px-3 py-2 rounded-lg bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex items-center gap-1.5 text-[11px] font-semibold disabled:opacity-50"
              title={t('common.print')}
            >
              <Printer className="w-3.5 h-3.5" /> {t('common.print')}
            </button>
            <button
              onClick={handleDownloadPDF}
              disabled={loading || !data}
              className="px-3.5 py-2 rounded-lg bg-primary text-primary-foreground border border-primary hover:bg-primary/90 transition-colors flex items-center gap-1.5 text-[11px] font-semibold shadow-xs disabled:opacity-50"
              title={t('repWb.printPdfTooltip')}
            >
              <Download className="w-3.5 h-3.5" /> {t('common.pdf')}
            </button>
            <button
              onClick={handleEmailReport}
              disabled={loading || !data}
              className="px-3 py-2 rounded-lg bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex items-center gap-1.5 text-[11px] font-semibold disabled:opacity-50"
              title={t('repWb.emailShareTooltip')}
            >
              <Mail className="w-3.5 h-3.5" /> {t('common.email')}
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Content Section */}
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar p-0 bg-background">
        <div id="ratio-analysis-report" className="p-4 lg:p-6 space-y-6 pb-20">
          {loading ? (
            <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
          ) : (
            <div className="border border-border bg-card shadow-[var(--shadow-surface)] rounded-xl overflow-hidden">
              {viewVertical ? (
                <div className="flex flex-col divide-y divide-border">
                  {renderGroups()}
                  {renderRatios()}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 lg:divide-x divide-border">
                  {renderGroups()}
                  {renderRatios()}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

