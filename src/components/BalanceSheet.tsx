import React, { useState, useEffect } from 'react';
import { Loader2, Printer, Download, ChevronDown, ChevronRight, ArrowLeft, AlertCircle, FileSpreadsheet, Mail } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { cn, formatNumber, parseEntryDate, getMovementType } from '../lib/utils';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { executePrint, formatPrintedAmount } from '../utils/printUtils';
import { exportToCSV, exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { getPdfHeaderHtml, getPdfSignaturesHtml, getPdfFooterHtml, printToPDF } from '../utils/pdfExportService';
import { escapeHtml, resolveCompanyLegalIdentity } from '../constants/appIdentity';
import { DateInput } from './DateInput';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { EditableHeader } from './EditableHeader';
import { useNavigate } from 'react-router-dom';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { BalanceSheetWorkbench } from './reports/BalanceSheetWorkbench';
import {
  FinancialReportConfigModal,
  type FinancialReportUiConfig,
} from './reports/FinancialReportConfigModal';

export function BalanceSheet() {
  const navigate = useNavigate();
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const [loading, setLoading] = useState(true);
  const [asOnDate, setAsOnDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 0).toLocaleDateString('en-CA');
  });
  const [assetGroups, setAssetGroups] = useState<any[]>([]);
  const [liabilityGroups, setLiabilityGroups] = useState<any[]>([]);
  const [openingBalanceDiff, setOpeningBalanceDiff] = useState(0);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [fullPageHtml, setFullPageHtml] = useState<string | null>(null);
  const [uiConfig, setUiConfig] = useState<FinancialReportUiConfig>(() => {
    try {
      const savedStripe = localStorage.getItem('wb_stripe_balance_sheet');
      const savedSubs = localStorage.getItem('wb_bs_show_subs');
      const savedPct = localStorage.getItem('wb_bs_show_pct');
      const savedHideZero = localStorage.getItem('wb_bs_hide_zero');
      return {
        enableStripeView: savedStripe === 'true',
        showSubGroups: savedSubs === null ? true : savedSubs === 'true',
        showPercentages: savedPct === 'true',
        hideZeroRows: savedHideZero === 'true',
      };
    } catch {
      return {
        enableStripeView: false,
        showSubGroups: true,
        showPercentages: false,
        hideZeroRows: false,
      };
    }
  });

  const saveUiConfig = (next: FinancialReportUiConfig) => {
    setUiConfig(next);
    try {
      localStorage.setItem('wb_stripe_balance_sheet', String(next.enableStripeView));
      localStorage.setItem('wb_bs_show_subs', String(next.showSubGroups));
      localStorage.setItem('wb_bs_show_pct', String(next.showPercentages));
      localStorage.setItem('wb_bs_hide_zero', String(next.hideZeroRows));
    } catch {
      // Ignore storage errors
    }
  };

  const fetchBalances = async (forceRefresh = false) => {
    if (!user?.companyId) return;

    if (!forceRefresh) {
      const cached = erpService.getCachedData(`balancesheet_${asOnDate}`, user.companyId);
      if (cached) {
        setAssetGroups(cached.assetsFinal || []);
        setLiabilityGroups(cached.liabilitiesFinal || []);
        setOpeningBalanceDiff(cached.openingDiff || 0);
        setLoading(false);
        return;
      }
      setLoading(true);
    } else {
      setLoading(true);
    }

      try {
        const [ledgers, vEntries, items, invEntries, groupsData] = await Promise.all([
          erpService.getLedgers(user.companyId),
          erpService.getVoucherEntriesByDate(user.companyId, asOnDate),
          erpService.getItems(user.companyId),
          erpService.getInventoryEntriesByDate(user.companyId, '1900-01-01', asOnDate),
          erpService.getLedgerGroups(user.companyId),
        ]);

        const cachedVouchers = erpService.getCachedCollectionSnapshot('vouchers', user.companyId) || [];
        const voucherMap: Record<string, any> = cachedVouchers.reduce((acc: any, v: any) => {
          if (v?.id) acc[v.id] = v;
          return acc;
        }, {});

        const missingVoucherIds = Array.from(
          new Set(
            (invEntries || [])
              .filter((e: any) => !e.v_type && e.voucher_id && !voucherMap[e.voucher_id])
              .map((e: any) => String(e.voucher_id).trim())
              .filter(Boolean)
          )
        );
        if (missingVoucherIds.length > 0) {
          const resolvedVouchers = await erpService.getVouchersByIds(user.companyId, missingVoucherIds);
          Object.entries(resolvedVouchers || {}).forEach(([id, v]) => {
            if (v) voucherMap[id] = v;
          });
        }

        // Enrich inventory entries with voucher data
        const enrichedInv = (invEntries || []).map((e: any) => {
          const v = voucherMap[e.voucher_id] || {};
          return {
            ...e,
            v_type: e.v_type || v.v_type || '',
            m_type: e.m_type || e.movement_type || e.entry_type || ''
          };
        });

        // 1. Calculate Closing Stock using per-godown simulation matching ProfitAndLoss
        const itemStates: Record<string, { total: number; godowns: Record<string, number> }> = {};
        items.forEach(i => {
          const godownBalances: Record<string, number> = {};
          (i.opening_godowns || []).forEach((ag: any) => {
            if (ag.godown_id) godownBalances[ag.godown_id] = Number(ag.qty) || 0;
          });
          itemStates[i.id] = {
            total: Number(i.opening_qty) || 0,
            godowns: godownBalances
          };
        });

        const sortedInv = [...enrichedInv].sort((a, b) => {
          const da = parseEntryDate(a.date, a.created_at);
          const db = parseEntryDate(b.date, b.created_at);
          if (da.getTime() !== db.getTime()) return da.getTime() - db.getTime();
          return (a.created_at?.seconds || 0) - (b.created_at?.seconds || 0);
        });

        for (const entry of sortedInv) {
          if (!itemStates[entry.item_id]) {
            const itm = items.find(i => i.id === entry.item_id);
            if (!itm) continue;
            const godownBalances: Record<string, number> = {};
            (itm.opening_godowns || []).forEach((ag: any) => {
              if (ag.godown_id) godownBalances[ag.godown_id] = Number(ag.qty) || 0;
            });
            itemStates[entry.item_id] = {
              total: Number(itm.opening_qty) || 0,
              godowns: godownBalances
            };
          }
          const state = itemStates[entry.item_id];
          const mType = getMovementType(entry);
          const qty = (Number(entry.qty) || 0) + (Number(entry.free_qty) || 0);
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
        }

        const closingStockValue = Object.entries(itemStates).reduce((sum, [id, state]) => {
          const itm = items.find(i => i.id === id);
          const rate = Number(itm?.avg_cost) || Number(itm?.opening_rate) || 0;
          const val = state.total * rate;
          return sum + (val > 0 ? val : 0);
        }, 0);

        // 2. Calculate Individual Ledger Balances
        const ledgerBalances: Record<string, number> = {};
        ledgers.forEach(l => {
          const ledgerEntries = vEntries?.filter(e => e.ledger_id === l.id) || [];
          const periodMovement = ledgerEntries.reduce((sum, e) => sum + (Number(e.debit) || 0) - (Number(e.credit) || 0), 0);
          ledgerBalances[l.id] = (Number(l.opening_balance) || 0) + periodMovement;
        });

        const groupIdByName: Record<string, string> = {};
        const groupById: Record<string, any> = {};
        const groupByName: Record<string, any> = {};
        (groupsData || []).forEach((g: any) => {
          if (g?.id) groupById[g.id] = g;
          if (g?.name) {
            const k = g.name.toLowerCase().trim();
            groupByName[k] = g;
            if (g.id) groupIdByName[k] = g.id;
          }
        });

        const resolveLedgerHierarchy = (l: any) => {
          const names: string[] = [];
          const visited = new Set<string>();
          let cur: any =
            (l.group_id && groupById[l.group_id]) ||
            groupByName[String(l.group_name || '').toLowerCase().trim()];
          let explicitNature = '';

          while (cur && !visited.has(cur.id)) {
            visited.add(cur.id);
            if (cur.name) names.push(String(cur.name));
            if (!explicitNature && cur.nature) explicitNature = String(cur.nature);
            cur = cur.parent_id ? groupById[cur.parent_id] : null;
          }

          if (l.group_name && !names.some((n) => n.toLowerCase().trim() === String(l.group_name).toLowerCase().trim())) {
            names.unshift(String(l.group_name));
          }

          let nature = explicitNature || String(l.nature || '');
          const lowerChain = names.map((n) => n.toLowerCase());
          if (!nature) {
            if (lowerChain.some((n) => n.includes('sales') || n.includes('income'))) nature = 'Income';
            else if (lowerChain.some((n) => n.includes('purchase') || n.includes('expense'))) nature = 'Expense';
            else if (lowerChain.some((n) => n.includes('capital') || n.includes('loan') || n.includes('creditor') || n.includes('liabilit') || n.includes('duties') || n.includes('provisions'))) nature = 'Liability';
            else nature = 'Asset';
          }

          return { chain: names, nature };
        };

        // 3. Define Standard Report Hierarchy and categorization logic
        const catEntries: Array<[string, string[]]> = [
          ['Capital Account', ['Capital Account', 'Reserves & Surplus']],
          ['Loans (Liability)', ['Loans (Liability)', 'Secured Loans', 'Unsecured Loans', 'Bank OD', 'Bank OCC']],
          ['Current Liabilities', ['Current Liabilities', 'Sundry Creditors', 'Duties & Taxes', 'Provisions']],
          ['Fixed Assets', ['Fixed Assets']],
          ['Investments', ['Investments']],
          ['Current Assets', ['Current Assets', 'Bank Accounts', 'Cash-in-hand', 'Sundry Debtors', 'Loans & Advances (Asset)', 'Stock-in-hand', 'Deposits (Asset)']]
        ];

        const getCategory = (chain: string[], nature: string) => {
          for (const gNameRaw of chain) {
            const gName = gNameRaw.toLowerCase();
            for (const [cat, matches] of catEntries) {
              if (matches.some(m => gName.includes(m.toLowerCase()))) return cat;
            }
          }
          return nature === 'Asset' ? 'Current Assets' : 'Current Liabilities';
        };

        const plLedger = ledgers.find(l => {
          const n = (l.name || '').toLowerCase();
          return n.includes('profit & loss') || n.includes('profit and loss') || n.includes('p & l');
        });

        const ledgerMeta = new Map<string, { chain: string[]; nature: string }>();
        ledgers.forEach(l => {
          ledgerMeta.set(l.id, resolveLedgerHierarchy(l));
        });

        // 4. Group Asset/Liability data by Categories (strictly excluding Income, Expense, and P&L container ledger)
        const categories: Record<string, any> = {};
        ledgers.forEach(l => {
          if (plLedger && l.id === plLedger.id) return;
          const meta = ledgerMeta.get(l.id) || { chain: [l.group_name || 'Others'], nature: l.nature || 'Asset' };
          if (meta.nature === 'Income' || meta.nature === 'Expense') return;

          const cat = getCategory(meta.chain, meta.nature);
          if (!categories[cat]) {
            categories[cat] = {
              name: cat,
              groupId: groupIdByName[cat.toLowerCase()] || '',
              total: 0,
              groups: {}
            };
          }
          
          const balance = ledgerBalances[l.id] || 0;
          if (balance === 0) return;

          const gName = l.group_name || 'Others';
          if (!categories[cat].groups[gName]) {
            categories[cat].groups[gName] = {
              name: gName,
              balance: 0,
              groupId: l.group_id || groupIdByName[gName.toLowerCase().trim()] || ''
            };
          }
          categories[cat].groups[gName].balance += balance;
          categories[cat].total += balance;
        });

        // 5. Special Sections (P&L, Stock)
        const incomeL = ledgers.filter(l => (ledgerMeta.get(l.id)?.nature || l.nature) === 'Income');
        const expenseL = ledgers.filter(l => (ledgerMeta.get(l.id)?.nature || l.nature) === 'Expense');
        const totalIncome = incomeL.reduce((sum, l) => sum + (-(Number(ledgerBalances[l.id]) || 0)), 0);
        const totalExpense = expenseL.reduce((sum, l) => sum + (Number(ledgerBalances[l.id]) || 0), 0);

        const openingStockValue = items.reduce((sum, itm) => {
          const godownSum = Array.isArray(itm.opening_godowns)
            ? itm.opening_godowns.reduce((s: number, g: any) => s + (Number(g.qty) || 0), 0)
            : 0;
          const qty = itm.opening_qty !== undefined ? (Number(itm.opening_qty) || 0) : godownSum;
          const rate = Number(itm.opening_rate) || Number(itm.avg_cost) || 0;
          const explicitVal = Number(itm.opening_value) || 0;
          return sum + Math.max(0, explicitVal > 0 ? explicitVal : qty * rate);
        }, 0);

        const hasStockLedger = ledgers.some(l => {
          const n = (l.name || '').toLowerCase();
          const gn = (l.group_name || '').toLowerCase();
          return n === 'opening stock' || n.includes('stock-in-hand') || gn.includes('stock-in-hand');
        });

        const plOpeningCredit = plLedger ? -(Number(plLedger.opening_balance) || 0) : 0;
        const netProfit = (totalIncome + closingStockValue) - (totalExpense + (!hasStockLedger ? openingStockValue : 0));

        // Assets (Debit-positive)
        const assetsFinal: any[] = [];
        ['Fixed Assets', 'Investments', 'Current Assets'].forEach(name => {
          const cat = categories[name];
          if (!cat && !(name === 'Current Assets' && closingStockValue > 0)) return;
          const safeCat = cat || {
            name,
            groupId: groupIdByName[name.toLowerCase()] || '',
            total: 0,
            groups: {}
          };

          let subItems: any[] = Object.values(safeCat.groups).map((g: any) => ({
            name: g.name,
            balance: g.balance,
            groupId: g.groupId || groupIdByName[(g.name || '').toLowerCase().trim()] || ''
          }));

          let catTotal = safeCat.total;
          if (name === 'Current Assets') {
            subItems.push({ name: 'Closing Stock', balance: closingStockValue, isSystem: true, type: 'Stock' });
            catTotal += closingStockValue;
          }

          assetsFinal.push({
            name: safeCat.name,
            groupId: safeCat.groupId || groupIdByName[safeCat.name.toLowerCase()] || '',
            total: catTotal,
            subItems
          });
        });

        // Liabilities (normalized to Credit-positive so contra debit balances subtract accurately)
        const liabilitiesFinal: any[] = [];
        ['Capital Account', 'Loans (Liability)', 'Current Liabilities'].forEach(name => {
          const cat = categories[name];
          if (cat) {
            liabilitiesFinal.push({
              name: cat.name,
              groupId: cat.groupId || groupIdByName[cat.name.toLowerCase()] || '',
              total: -cat.total,
              subItems: Object.values(cat.groups).map((g: any) => ({
                name: g.name,
                balance: -g.balance,
                groupId: g.groupId || groupIdByName[(g.name || '').toLowerCase().trim()] || ''
              }))
            });
          }
        });

        // P&L Container (Profit is positive Credit, Loss is negative)
        liabilitiesFinal.push({ 
          name: 'Profit & Loss A/c', 
          total: plOpeningCredit + netProfit, 
          subItems: [
            { name: 'Opening Balance', balance: plOpeningCredit, isPLSub: true },
            { name: 'Current Period', balance: netProfit, isPLSub: true }
          ],
          isPLContainer: true
        });

        const totalOpeningDebit =
          ledgers.reduce((sum, l) => sum + (Number(l.opening_balance) > 0 ? Number(l.opening_balance) : 0), 0) +
          (!hasStockLedger ? openingStockValue : 0);
        const totalOpeningCredit = ledgers.reduce((sum, l) => sum + (Number(l.opening_balance) < 0 ? Math.abs(Number(l.opening_balance)) : 0), 0);
        const openingDiff = totalOpeningDebit - totalOpeningCredit;

        // Save fresh results to cache
        erpService.setCachedData(`balancesheet_${asOnDate}`, user.companyId, {
          assetsFinal,
          liabilitiesFinal,
          openingDiff
        });

        setAssetGroups(assetsFinal);
        setLiabilityGroups(liabilitiesFinal);
        setOpeningBalanceDiff(openingDiff);

      } catch (err) {
        console.error('Error fetching balance sheet:', err);
      } finally {
        setLoading(false);
      }
  };

  useEffect(() => {
    fetchBalances();
  }, [asOnDate, user?.companyId]);

  const toggleGroup = (name: string) => {
    const newSet = new Set(expandedGroups);
    if (newSet.has(name)) newSet.delete(name);
    else newSet.add(name);
    setExpandedGroups(newSet);
  };

  const totalAssets = assetGroups.reduce((sum, g) => sum + (Number(g.total) || 0), 0);
  const totalLiabilitiesCombined = liabilityGroups.reduce((sum, g) => sum + (Number(g.total) || 0), 0);
  
  // Final Balance Check (keep true side totals so imbalances are surfaced cleanly)
  const absTotalAssets = totalAssets + (openingBalanceDiff < 0 ? Math.abs(openingBalanceDiff) : 0);
  const absTotalLiabilities = totalLiabilitiesCombined + (openingBalanceDiff > 0 ? Math.abs(openingBalanceDiff) : 0);
  const balanceMismatch = Number((absTotalAssets - absTotalLiabilities).toFixed(2));
  const hasBalanceMismatch = Math.abs(balanceMismatch) > 0.01;
  
  const finalBalanceValue = Math.max(absTotalAssets, absTotalLiabilities);

  const formatSignedBalanceHtml = (balance: number) => {
    const absText = formatPrintedAmount(Math.abs(balance));
    return balance < 0 ? `(-)${absText}` : absText;
  };

  const buildBalanceSheetHtml = () => {
    const formattedAsOn = formatReportDate(asOnDate, settings.dateFormat);
    const isLayout2 = settings?.reportLayout === 'Layout 2';

    const liabilitiesRowsHtml = liabilityGroups.map((group: any) => `
      <tr style="font-weight: 700; background-color: ${isLayout2 ? '#ffffff' : '#f9fafb'};">
        <td style="border: 1px solid #111827; padding: 5px 8px; text-transform: uppercase; vertical-align: middle;">${escapeHtml(group.name)}</td>
        <td style="border: 1px solid #111827; padding: 5px 8px; text-align: right; vertical-align: middle;">${formatPrintedAmount(Math.abs(group.total))}</td>
      </tr>
      ${(group.subItems || []).map((sub: any) => `
        <tr style="color: #374151;">
          <td style="border: 1px solid #e5e7eb; padding: 3px 8px 3px 20px; font-size: 8.5px; font-style: italic; vertical-align: middle;">• ${escapeHtml(sub.name)}</td>
          <td style="border: 1px solid #e5e7eb; padding: 3px 8px; text-align: right; font-size: 8.5px; font-style: italic; vertical-align: middle;">${formatSignedBalanceHtml(Number(sub.balance || 0))}</td>
        </tr>
      `).join('')}
    `).join('');

    const assetsRowsHtml = assetGroups.map((group: any) => `
      <tr style="font-weight: 700; background-color: ${isLayout2 ? '#ffffff' : '#f9fafb'};">
        <td style="border: 1px solid #111827; padding: 5px 8px; text-transform: uppercase; vertical-align: middle;">${escapeHtml(group.name)}</td>
        <td style="border: 1px solid #111827; padding: 5px 8px; text-align: right; vertical-align: middle;">${formatPrintedAmount(Math.abs(group.total))}</td>
      </tr>
      ${(group.subItems || []).map((sub: any) => `
        <tr style="color: #374151;">
          <td style="border: 1px solid #e5e7eb; padding: 3px 8px 3px 20px; font-size: 8.5px; font-style: italic; vertical-align: middle;">• ${escapeHtml(sub.name)}</td>
          <td style="border: 1px solid #e5e7eb; padding: 3px 8px; text-align: right; font-size: 8.5px; font-style: italic; vertical-align: middle;">${formatSignedBalanceHtml(Number(sub.balance || 0))}</td>
        </tr>
      `).join('')}
    `).join('');

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Balance Sheet - ${escapeHtml(formattedAsOn)}</title>
          <style>
            * { box-sizing: border-box; }
            body {
              font-family: ${isLayout2 ? 'Arial, Helvetica, sans-serif' : "'JetBrains Mono', Courier, monospace"};
              color: #000000;
              background: #ffffff;
              padding: 16px;
              margin: 0;
              font-size: 10px;
            }
            table { width: 100%; border-collapse: collapse; }
            th, td { vertical-align: middle !important; }
            @media print {
              @page { margin: 10mm; }
            }
          </style>
        </head>
        <body>
          ${getPdfHeaderHtml(settings, 'BALANCE SHEET', `As on ${formattedAsOn}`, company)}
          <div style="display: flex; gap: 12px; width: 100%; align-items: stretch;">
            <div style="flex: 1; display: flex; flex-direction: column;">
              <table>
                <thead>
                  <tr>
                    <th style="text-align: left; width: 65%; border: 1px solid #111827; background-color: ${isLayout2 ? '#ffffff' : '#f3f4f6'}; padding: 6px 8px; font-size: 10px; text-transform: uppercase;">LIABILITIES</th>
                    <th style="text-align: right; width: 35%; border: 1px solid #111827; background-color: ${isLayout2 ? '#ffffff' : '#f3f4f6'}; padding: 6px 8px; font-size: 10px; text-transform: uppercase;">AMOUNT (৳)</th>
                  </tr>
                </thead>
                <tbody>
                  ${liabilitiesRowsHtml}
                  ${openingBalanceDiff > 0 ? `
                    <tr style="color: #dc2626; font-style: italic;">
                      <td style="border: 1px solid #111827; padding: 5px 8px; vertical-align: middle;">Difference in opening balances</td>
                      <td style="border: 1px solid #111827; padding: 5px 8px; text-align: right; vertical-align: middle;">${formatPrintedAmount(Math.abs(openingBalanceDiff))}</td>
                    </tr>
                  ` : ''}
                </tbody>
                <tfoot>
                  <tr style="font-weight: 800; border-top: 2px solid #000; border-bottom: 3px double #000; background-color: ${isLayout2 ? '#ffffff' : '#f9fafb'};">
                    <td style="border: 1px solid #111827; padding: 7px 8px; text-transform: uppercase; vertical-align: middle;">TOTAL LIABILITIES</td>
                    <td style="border: 1px solid #111827; padding: 7px 8px; text-align: right; vertical-align: middle;">৳ ${formatSignedBalanceHtml(absTotalLiabilities)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div style="flex: 1; display: flex; flex-direction: column;">
              <table>
                <thead>
                  <tr>
                    <th style="text-align: left; width: 65%; border: 1px solid #111827; background-color: ${isLayout2 ? '#ffffff' : '#f3f4f6'}; padding: 6px 8px; font-size: 10px; text-transform: uppercase;">ASSETS</th>
                    <th style="text-align: right; width: 35%; border: 1px solid #111827; background-color: ${isLayout2 ? '#ffffff' : '#f3f4f6'}; padding: 6px 8px; font-size: 10px; text-transform: uppercase;">AMOUNT (৳)</th>
                  </tr>
                </thead>
                <tbody>
                  ${assetsRowsHtml}
                  ${openingBalanceDiff < 0 ? `
                    <tr style="color: #dc2626; font-style: italic;">
                      <td style="border: 1px solid #111827; padding: 5px 8px; vertical-align: middle;">Difference in opening balances</td>
                      <td style="border: 1px solid #111827; padding: 5px 8px; text-align: right; vertical-align: middle;">${formatPrintedAmount(Math.abs(openingBalanceDiff))}</td>
                    </tr>
                  ` : ''}
                </tbody>
                <tfoot>
                  <tr style="font-weight: 800; border-top: 2px solid #000; border-bottom: 3px double #000; background-color: ${isLayout2 ? '#ffffff' : '#f9fafb'};">
                    <td style="border: 1px solid #111827; padding: 7px 8px; text-transform: uppercase; vertical-align: middle;">TOTAL ASSETS</td>
                    <td style="border: 1px solid #111827; padding: 7px 8px; text-align: right; vertical-align: middle;">৳ ${formatSignedBalanceHtml(absTotalAssets)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
          ${hasBalanceMismatch ? `
            <div style="margin-top: 10px; padding: 7px 10px; border: 1px solid #dc2626; background-color: #fef2f2; color: #991b1b; font-size: 9.5px; font-weight: 700;">
              Balance Sheet Discrepancy Detected: Assets − Liabilities = ৳ ${formatSignedBalanceHtml(balanceMismatch)}
            </div>
          ` : ''}
          ${getPdfSignaturesHtml(settings)}
          ${getPdfFooterHtml(settings)}
        </body>
      </html>
    `;
  };

  const buildBalanceSheetExportRows = () => {
    const rows: Array<{
      side: string;
      levelGroup: string;
      particulars: string;
      amount: number | '';
    }> = [];

    liabilityGroups.forEach((g: any) => {
      rows.push({
        side: 'Liabilities',
        levelGroup: 'Primary Group',
        particulars: g.name,
        amount: Number(Math.abs(g.total).toFixed(2))
      });
      (g.subItems || []).forEach((item: any) => {
        rows.push({
          side: 'Liabilities',
          levelGroup: g.name,
          particulars: `  ${item.name}`,
          amount: Number(Number(item.balance || 0).toFixed(2))
        });
      });
    });

    if (openingBalanceDiff > 0) {
      rows.push({
        side: 'Liabilities',
        levelGroup: 'Adjustment',
        particulars: 'Difference in opening balances',
        amount: Number(Math.abs(openingBalanceDiff).toFixed(2))
      });
    }

    assetGroups.forEach((g: any) => {
      rows.push({
        side: 'Assets',
        levelGroup: 'Primary Group',
        particulars: g.name,
        amount: Number(Math.abs(g.total).toFixed(2))
      });
      (g.subItems || []).forEach((item: any) => {
        rows.push({
          side: 'Assets',
          levelGroup: g.name,
          particulars: `  ${item.name}`,
          amount: Number(Number(item.balance || 0).toFixed(2))
        });
      });
    });

    if (openingBalanceDiff < 0) {
      rows.push({
        side: 'Assets',
        levelGroup: 'Adjustment',
        particulars: 'Difference in opening balances',
        amount: Number(Math.abs(openingBalanceDiff).toFixed(2))
      });
    }

    return rows;
  };

  const handlePrint = () => {
    executePrint(buildBalanceSheetHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title: 'Balance Sheet',
      subtitle: `As on ${formatReportDate(asOnDate, settings.dateFormat)}`,
      fileName: `Balance_Sheet_${asOnDate}`,
      htmlContent: buildBalanceSheetHtml(),
      settings,
      company
    });
  };

  const handleDownloadExcel = () => {
    const rows = buildBalanceSheetExportRows().map(r => [
      r.side,
      r.levelGroup,
      r.particulars,
      r.amount
    ]);
    exportStructuredExcel({
      fileName: `Balance_Sheet_${asOnDate}`,
      sheetName: 'Balance Sheet',
      title: 'Balance Sheet',
      subtitle: `As on ${formatReportDate(asOnDate, settings.dateFormat)}`,
      headers: ['Side', 'Level / Group', 'Particulars', 'Amount'],
      rows,
      footerRow: ['Summary', 'Total', 'Balanced Statement Total', Number(finalBalanceValue.toFixed(2))],
      extraRows: [
        ['Summary', 'Total', 'Total Liabilities', Number(absTotalLiabilities.toFixed(2))],
        ['Summary', 'Total', 'Total Assets', Number(absTotalAssets.toFixed(2))]
      ],
      settings,
      company
    });
  };

  const handleDownload = () => {
    const rows = buildBalanceSheetExportRows().map(r => ({
      'Side': r.side,
      'Level / Group': r.levelGroup,
      'Particulars': r.particulars,
      'Amount': r.amount === '' ? '' : formatNumber(r.amount)
    }));
    rows.push({
      'Side': 'Summary',
      'Level / Group': 'Total',
      'Particulars': 'Total Liabilities',
      'Amount': formatNumber(absTotalLiabilities)
    });
    rows.push({
      'Side': 'Summary',
      'Level / Group': 'Total',
      'Particulars': 'Total Assets',
      'Amount': formatNumber(absTotalAssets)
    });
    rows.push({
      'Side': 'Summary',
      'Level / Group': 'Total',
      'Particulars': 'Balanced Statement Total',
      'Amount': formatNumber(finalBalanceValue)
    });

    exportToCSV(
      `Balance_Sheet_${asOnDate}`,
      `Balance Sheet (As on ${formatReportDate(asOnDate, settings.dateFormat)})`,
      rows,
      ['Side', 'Level / Group', 'Particulars', 'Amount'],
      settings,
      company
    );
  };

  const handleEmailReport = () => {
    const legal = resolveCompanyLegalIdentity(settings, company);
    const summaryLines = [
      `Total Liabilities: ৳ ${formatNumber(absTotalLiabilities)}`,
      `Total Assets: ৳ ${formatNumber(absTotalAssets)}`,
      `Balanced Statement Total: ৳ ${formatNumber(finalBalanceValue)}`,
      ...(openingBalanceDiff !== 0
        ? [`Difference in Opening Balances: ৳ ${formatNumber(Math.abs(openingBalanceDiff))}`]
        : []),
      '',
      'Liabilities Breakdown:',
      ...liabilityGroups.map((g: any) => `- ${g.name}: ৳ ${formatNumber(Math.abs(g.total))}`),
      '',
      'Assets Breakdown:',
      ...assetGroups.map((g: any) => `- ${g.name}: ৳ ${formatNumber(Math.abs(g.total))}`)
    ];

    shareReportViaEmail({
      title: 'Balance Sheet',
      subtitle: `As on ${formatReportDate(asOnDate, settings.dateFormat)}`,
      summaryLines,
      settings,
      company,
      recipientEmail: legal.printEmail || ''
    });
  };

  const liabilitiesToRender = liabilityGroups;
  const assetsToRender = assetGroups;

  if (settings.balanceSheetPageUiStyle === 'workbench') {
    return (
      <>
        <BalanceSheetWorkbench
          asOnDate={asOnDate}
          onAsOnDateChange={setAsOnDate}
          loading={loading}
          liabilityGroups={liabilityGroups}
          assetGroups={assetGroups}
          openingBalanceDiff={openingBalanceDiff}
          finalBalanceValue={finalBalanceValue}
          totalLiabilities={absTotalLiabilities}
          totalAssets={absTotalAssets}
          balanceMismatch={balanceMismatch}
          uiConfig={uiConfig}
          isModalOpen={isConfigOpen || !!fullPageHtml}
          onToggleStripeView={() =>
            saveUiConfig({ ...uiConfig, enableStripeView: !uiConfig.enableStripeView })
          }
          onOpenConfig={() => setIsConfigOpen(true)}
          onRefresh={() => fetchBalances(true)}
          onFullPageView={() => setFullPageHtml(buildBalanceSheetHtml())}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleDownloadExcel}
          onEmailReport={handleEmailReport}
          onNavigate={navigate}
        />

        <FinancialReportConfigModal
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
          config={uiConfig}
          onSave={saveUiConfig}
          title={t('finWb.configBalanceSheet')}
          supportsSubGroups
        />

        <EnterpriseModal
          isOpen={!!fullPageHtml}
          onClose={() => setFullPageHtml(null)}
          title={t('repWb.fullPagePreviewTitle', {
            report: t('reports.balanceSheet'),
            period: formatReportDate(asOnDate, settings.dateFormat),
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
              title="Balance Sheet Full Page Preview"
              srcDoc={fullPageHtml}
              className="w-full h-full border-0 bg-white"
            />
          )}
        </EnterpriseModal>
      </>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-background transition-colors overflow-hidden">
      {/* Fixed Header Section */}
      <div className="flex-none bg-background border-b border-border shadow-sm px-4 lg:px-6 py-4 space-y-6 sticky top-0 z-30">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end border-b border-border pb-4 gap-4">
          <div className="flex-1 w-full sm:max-w-xs">
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <DateInput
                  label={t('reports.asOnDate')}
                  value={asOnDate}
                  onChange={setAsOnDate}
                  className="w-full"
                />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-end">
            <button 
              onClick={handlePrint}
              disabled={loading}
              className="p-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex justify-center items-center disabled:opacity-50"
              title={t('common.print')}
              id="print-btn"
            >
              <Printer className="w-4 h-4" />
            </button>
            <button 
              onClick={handleDownloadExcel}
              disabled={loading}
              className="px-3 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors flex items-center gap-1.5 text-[10px] font-bold uppercase disabled:opacity-50"
              title={t('repWb.exportExcelTooltip')}
              id="excel-btn"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> {t('common.excel')}
            </button>
            <button 
              onClick={handleDownload}
              disabled={loading}
              className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 text-[10px] font-bold uppercase disabled:opacity-50"
              title={t('common.downloadCsv')}
              id="csv-btn"
            >
              <Download className="w-3 h-3" /> {t('common.csv')}
            </button>
            <button 
              onClick={handleDownloadPDF}
              disabled={loading}
              className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 text-[10px] font-bold uppercase disabled:opacity-50"
              title={t('repWb.printPdfTooltip')}
              id="pdf-btn"
            >
              <Download className="w-3 h-3" /> {t('repWb.printToPdfLabel')}
            </button>
            <button 
              onClick={handleEmailReport}
              disabled={loading}
              className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5 text-[10px] font-bold uppercase disabled:opacity-50"
              title={t('repWb.emailShareTooltip')}
              id="email-btn"
            >
              <Mail className="w-3.5 h-3.5" /> {t('common.email')}
            </button>
          </div>
        </div>
      </div>

      {/* Report Content Section */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-0 bg-background scroll-smooth">
        <div id="balance-sheet-report" className="p-4 lg:p-6 min-h-full flex flex-col bg-background">
          {loading ? (
            <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
          ) : (
          <div className="flex-1 border border-border bg-card shadow-sm rounded-xl overflow-hidden flex flex-col">
            <div className="grid grid-cols-1 lg:grid-cols-2 lg:divide-x divide-border flex-1">
            {/* Liabilities Side */}
            <div className="flex flex-col border-r border-border">
              <div className="bg-muted px-4 py-2 border-b border-border flex justify-between items-center group">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-widest">{t('common.particulars')}</span>
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-widest">{t('common.amount')}</span>
              </div>
              
              <div className="flex-1 min-h-[500px]">
                {liabilitiesToRender.map(group => (
                  <div key={group.name} className="flex flex-col">
                    <div 
                      onClick={() => {
                        if (group.isPLContainer) navigate(`/reports/pl?to=${asOnDate}`);
                        else navigate(`/reports/group-summary?groupId=${group.groupId || ''}&groupName=${encodeURIComponent(group.name)}&to=${asOnDate}`);
                      }}
                      className="px-4 py-3 flex justify-between items-center transition-colors border-l-4 border-transparent cursor-pointer hover:bg-muted/80 hover:border-primary"
                    >
                      <span className="text-sm font-medium text-foreground uppercase tracking-tight">
                        {group.name}
                      </span>
                      <span className="text-sm font-bold text-foreground tabular-nums">
                        {group.total < 0 ? `(-)${formatNumber(Math.abs(group.total))}` : formatNumber(group.total)}
                      </span>
                    </div>

                    {group.subItems.map((item: any) => (
                      <div 
                        key={item.name}
                        onClick={() => {
                          if (item.isPLSub) navigate(`/reports/pl?to=${asOnDate}`);
                          else navigate(item.groupId ? `/reports/group-summary?groupId=${item.groupId}&groupName=${encodeURIComponent(item.name)}&to=${asOnDate}` : `/reports/ledger?ledgerId=${item.id}`);
                        }}
                        className="px-8 py-1.5 flex justify-between items-center group/item transition-colors border-l-4 border-transparent cursor-pointer hover:bg-muted/60 hover:border-primary/40"
                      >
                        <span className="text-[13px] italic text-muted-foreground font-medium group-hover/item:text-primary transition-colors">
                          {item.name}
                        </span>
                        <span className="text-[13px] text-muted-foreground tabular-nums italic">
                          {item.balance < 0 ? `(-)${formatNumber(Math.abs(item.balance))}` : formatNumber(item.balance)}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}

                {openingBalanceDiff > 0 && (
                  <div className="px-4 py-3 border-t border-border/5 mt-4">
                    <div className="flex justify-between items-center bg-rose-500/5 p-2 rounded-lg">
                      <span className="text-sm text-rose-600 italic font-medium">{t('reports.differenceInOpening')}</span>
                      <span className="text-sm text-rose-600 font-bold tabular-nums">{formatNumber(Math.abs(openingBalanceDiff))}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-auto px-4 py-3 border-t border-border bg-muted/20 flex justify-between items-center">
                <span className="text-sm font-black uppercase tracking-tight text-foreground pl-4">{t('common.total')}</span>
                <span className="text-sm font-black text-foreground tabular-nums border-b-2 border-double border-foreground py-0.5">
                  {absTotalLiabilities < 0 ? `(-)${formatNumber(Math.abs(absTotalLiabilities))}` : formatNumber(absTotalLiabilities)}
                </span>
              </div>
            </div>

            {/* Assets Side */}
            <div className="flex flex-col">
              <div className="bg-muted px-4 py-2 border-b border-border flex justify-between items-center group">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-widest">{t('common.particulars')}</span>
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-widest">{t('common.amount')}</span>
              </div>

              <div className="flex-1 min-h-[500px]">
                {assetsToRender.map(group => (
                  <div key={group.name} className="flex flex-col">
                    <div 
                      onClick={() => {
                        navigate(`/reports/group-summary?groupId=${group.groupId || ''}&groupName=${encodeURIComponent(group.name)}&to=${asOnDate}`);
                      }}
                      className="px-4 py-3 flex justify-between items-center transition-colors border-l-4 border-transparent cursor-pointer hover:bg-muted/80 hover:border-primary"
                    >
                      <span className="text-sm font-medium text-foreground uppercase tracking-tight">{group.name}</span>
                      <span className="text-sm font-bold text-foreground tabular-nums">
                        {group.total < 0 ? `(-)${formatNumber(Math.abs(group.total))}` : formatNumber(group.total)}
                      </span>
                    </div>

                    {group.subItems.map((item: any) => (
                      <div 
                        key={item.name}
                        onClick={() => {
                          navigate(item.type === 'Stock' ? `/reports/stock?to=${asOnDate}` : (item.groupId ? `/reports/group-summary?groupId=${item.groupId}&groupName=${encodeURIComponent(item.name)}&to=${asOnDate}` : `/reports/ledger?ledgerId=${item.id}`));
                        }}
                        className="px-8 py-1.5 flex justify-between items-center group/item transition-colors border-l-4 border-transparent cursor-pointer hover:bg-muted/60 hover:border-primary/40"
                      >
                        <span className="text-[13px] italic text-muted-foreground font-medium group-hover/item:text-primary transition-colors">
                          {item.name}
                        </span>
                        <span className="text-[13px] text-muted-foreground tabular-nums italic">
                          {item.balance < 0 ? `(-)${formatNumber(Math.abs(item.balance))}` : formatNumber(item.balance)}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}

                {openingBalanceDiff < 0 && (
                  <div className="px-4 py-3 border-t border-border/5 mt-4">
                    <div className="flex justify-between items-center bg-rose-500/5 p-2 rounded-lg">
                      <span className="text-sm text-rose-600 italic font-medium">{t('reports.differenceInOpening')}</span>
                      <span className="text-sm text-rose-600 font-bold tabular-nums">{formatNumber(Math.abs(openingBalanceDiff))}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-auto px-4 py-3 border-t border-border bg-muted/20 flex justify-between items-center">
                <span className="text-sm font-black uppercase tracking-tight text-foreground pl-4">{t('common.total')}</span>
                <span className="text-sm font-black text-foreground tabular-nums border-b-2 border-double border-foreground py-0.5">
                  {absTotalAssets < 0 ? `(-)${formatNumber(Math.abs(absTotalAssets))}` : formatNumber(absTotalAssets)}
                </span>
              </div>
            </div>
          </div>
          {hasBalanceMismatch && (
            <div className="px-4 py-2.5 bg-rose-500/10 border-t border-rose-500/30 flex items-center justify-between gap-2 text-xs text-rose-600 dark:text-rose-400 font-semibold">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Balance Sheet Mismatch (Assets − Liabilities)</span>
              </div>
              <span className="tabular-nums font-bold">
                ৳ {balanceMismatch < 0 ? `(-)${formatNumber(Math.abs(balanceMismatch))}` : formatNumber(balanceMismatch)}
              </span>
            </div>
          )}
        </div>
          )}
      </div>
    </div>
  </div>
);
}

