import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Search,
  Download,
  Printer,
  FileSpreadsheet,
  Mail,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { formatCurrency, formatQuantity } from '../lib/utils';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { resolveReportCurrency } from '../utils/reports/financialStatementReports';
import { SkeletonLoader } from './SkeletonLoader';
import { NegativeReportsWorkbench } from './reports/NegativeReportsWorkbench';

interface NegativeReportsProps {
  type: 'ledger' | 'stock';
}

export const NegativeReports: React.FC<NegativeReportsProps> = ({ type }) => {
  const { t } = useLanguage();
  const { company } = useAuth();
  const settings = useSettings();
  const navigate = useNavigate();
  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [stripeView, setStripeView] = useState(false);

  const reqIdRef = useRef(0);
  const lastScopeRef = useRef<string>('');

  useEffect(() => {
    const companyId = company?.id;
    const scopeKey = `${companyId || ''}:${type}`;
    if (lastScopeRef.current && lastScopeRef.current !== scopeKey) {
      setItems([]);
    }
    lastScopeRef.current = scopeKey;
    if (companyId) {
      fetchData(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company?.id, type]);

  const fetchData = async (forceRefresh = false) => {
    const companyId = company?.id;
    if (!companyId) return;
    const reqId = ++reqIdRef.current;
    const allowNetwork = erpService.canQueryNetwork();
    const effectiveForce = forceRefresh && allowNetwork;
    setLoading(true);
    try {
      if (type === 'ledger') {
        const [ledgers, groups] = allowNetwork
          ? await Promise.all([
              erpService.getLedgers(companyId, effectiveForce),
              effectiveForce
                ? erpService.getCollection('ledger_groups', companyId, 500, true)
                : erpService.getLedgerGroups(companyId),
            ])
          : [
              erpService.getCachedCollectionSnapshot('ledgers', companyId) || [],
              erpService.getCachedCollectionSnapshot('ledger_groups', companyId) || [],
            ];
        if (reqId !== reqIdRef.current) return;
        const groupMap = new Map<string, any>();
        const groupNameMap = new Map<string, any>();
        groups.forEach((g: any) => {
          if (g?.id) groupMap.set(g.id, g);
          if (g?.name) groupNameMap.set(String(g.name).toLowerCase().trim(), g);
        });

        const resolveNature = (ledger: any): string => {
          const visited = new Set<string>();
          let cur: any =
            (ledger.group_id && groupMap.get(ledger.group_id)) ||
            groupNameMap.get(String(ledger.group_name || ledger.ledger_groups?.name || '').toLowerCase().trim());
          let foundNature = '';
          const names: string[] = [];

          while (cur && !visited.has(cur.id)) {
            visited.add(cur.id);
            if (cur.name) names.push(String(cur.name).toLowerCase());
            if (!foundNature && cur.nature) foundNature = String(cur.nature);
            cur = cur.parent_id ? groupMap.get(cur.parent_id) : null;
          }

          const resolved = foundNature || String(ledger.nature || ledger.ledger_groups?.nature || '');
          if (resolved) return resolved;

          const hint = `${String(ledger.group_name || '').toLowerCase()} ${names.join(' ')}`;
          if (hint.includes('sales') || hint.includes('income')) return 'Income';
          if (hint.includes('purchase') || hint.includes('expense')) return 'Expense';
          if (hint.includes('capital') || hint.includes('loan') || hint.includes('creditor') || hint.includes('liabilit') || hint.includes('duties') || hint.includes('provision')) return 'Liability';
          return 'Asset';
        };

        const negativeLedgers = ledgers.filter((ledger) => {
          const balance = Number(ledger.current_balance ?? ledger.opening_balance ?? 0);
          if (Math.abs(balance) < 0.001) return false;
          const nature = resolveNature(ledger);
          if (!nature) return false;

          // Assets and Expenses are normally Debit (+)
          // Liabilities and Incomes are normally Credit (-)
          if (nature === 'Asset' || nature === 'Expense') {
            return balance < -0.001;
          }
          return balance > 0.001;
        });
        if (reqId !== reqIdRef.current) return;
        setItems(negativeLedgers);
      } else {
        const [stockItems, godownStockRows, godowns] = allowNetwork
          ? await Promise.all([
              erpService.getItems(companyId, effectiveForce),
              erpService.getCollection('godown_stock', companyId, 5000, effectiveForce).catch(() => []),
              erpService.getGodowns(companyId, effectiveForce).catch(() => []),
            ])
          : [
              erpService.getCachedCollectionSnapshot('items', companyId) || [],
              erpService.getCachedCollectionSnapshot('godown_stock', companyId) || [],
              erpService.getCachedCollectionSnapshot('godowns', companyId) || [],
            ];
        if (reqId !== reqIdRef.current) return;
        const itemMap = new Map<string, any>();
        stockItems.forEach((it: any) => {
          if (it?.id) itemMap.set(it.id, it);
        });
        const godownMap = new Map<string, any>();
        (godowns || []).forEach((g: any) => {
          if (g?.id) godownMap.set(g.id, g);
        });

        const negativeRows: any[] = [];
        stockItems.forEach((item: any) => {
          const qty = Number(item.current_stock ?? 0);
          if (qty < -0.001) {
            negativeRows.push({
              ...item,
              itemId: item.id,
              rowKey: `item_${item.id}`,
              negativeQty: qty,
            });
          }
        });

        (godownStockRows || []).forEach((gs: any) => {
          const gQty = Number(gs.current_stock ?? 0);
          if (gQty < -0.001) {
            const masterItem = itemMap.get(gs.item_id);
            const gName = godownMap.get(gs.godown_id)?.name || gs.godown_name || 'Godown';
            const baseName = masterItem?.name || gs.item_name || 'Unknown Item';
            negativeRows.push({
              ...(masterItem || {}),
              id: gs.item_id || gs.id,
              itemId: gs.item_id || gs.id,
              rowKey: `gs_${gs.item_id}_${gs.godown_id}`,
              name: `${baseName} (${gName})`,
              alias: masterItem?.alias || '',
              category: masterItem?.category || gName,
              unit: masterItem?.unit_name || masterItem?.unit || 'Pcs',
              unit_name: masterItem?.unit_name || masterItem?.unit || 'Pcs',
              current_stock: gQty,
              negativeQty: gQty,
              godownName: gName,
            });
          }
        });

        if (reqId !== reqIdRef.current) return;
        setItems(negativeRows);
      }
    } catch (error) {
      if (reqId === reqIdRef.current) {
        console.error('Error fetching negative reports:', error);
      }
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.alias || '').toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  const reportCurrency = resolveReportCurrency(settings, company);
  const reportTitle = type === 'ledger' ? t('negWb.ledgerTitle') : t('negWb.stockTitle');
  const reportSubtitle = [
    `${type === 'ledger' ? t('negWb.ledgerSubtitle') : t('negWb.stockSubtitle')} (${filteredItems.length})`,
    searchQuery.trim() ? `Search: ${searchQuery.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const getGroupOrCategory = (item: any) =>
    type === 'ledger'
      ? item.group_name || item.ledger_groups?.name || t('negWb.uncategorized')
      : item.category || t('negWb.uncategorized');

  const getFormattedBalanceOrQty = (item: any) => {
    if (type === 'ledger') {
      const bal = Number(item.current_balance ?? item.opening_balance ?? 0);
      return `${formatCurrency(Math.abs(bal), reportCurrency)} ${bal < 0 ? 'Cr' : 'Dr'}`;
    }
    const unitLabel = item.unit_name || item.unit || 'Pcs';
    return `${formatQuantity(Number(item.negativeQty ?? item.current_stock ?? 0), unitLabel)} ${unitLabel}`;
  };

  const buildNegativePrintHtml = () => {
    return buildReportPrintHtml({
      title: reportTitle,
      subtitle: reportSubtitle,
      settings,
      company,
      orientation: 'portrait',
      summaryCards: [
        { label: t('negWb.reportType'), value: reportTitle },
        { label: t('negWb.exceptionsFound'), value: String(filteredItems.length) },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '7%' },
            { label: type === 'ledger' ? t('ledger.name') : t('item.name'), width: '43%' },
            { label: type === 'ledger' ? t('ledger.group') : t('item.category'), width: '28%' },
            {
              label:
                type === 'ledger'
                  ? `${t('negWb.balanceCol')} (${reportCurrency})`
                  : t('negWb.stockQtyCol'),
              align: 'right',
              width: '22%',
            },
          ],
          rows: filteredItems.map((item, idx) => ({
            cells: [
              String(idx + 1),
              item.name || '',
              getGroupOrCategory(item),
              getFormattedBalanceOrQty(item),
            ],
            tone: 'negative',
          })),
          emptyMessage:
            type === 'ledger' ? t('negWb.noNegativeLedgers') : t('negWb.noNegativeStock'),
        },
      ],
    });
  };

  const handlePrint = () => {
    executePrint(buildNegativePrintHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title: reportTitle,
      subtitle: reportSubtitle,
      fileName: `${type === 'ledger' ? 'Negative_Ledgers' : 'Negative_Stock'}_${new Date().toISOString().split('T')[0]}`,
      htmlContent: buildNegativePrintHtml(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    const headers =
      type === 'ledger'
        ? [t('ledger.name'), t('ledger.alias'), t('ledger.group'), t('negWb.balanceCol')]
        : [t('item.name'), t('ledger.alias'), t('item.category'), t('common.quantity'), t('item.unit')];

    const rows = filteredItems.map((item) =>
      type === 'ledger'
        ? {
            ledger_name: item.name || '',
            alias: item.alias || '',
            group: getGroupOrCategory(item),
            abnormal_balance: getFormattedBalanceOrQty(item),
          }
        : {
            item_name: item.name || '',
            alias: item.alias || '',
            category: getGroupOrCategory(item),
            quantity: Number(formatQuantity(Number(item.negativeQty ?? item.current_stock ?? 0), item.unit_name || item.unit || 'Pcs')),
            unit: item.unit_name || item.unit || 'Pcs',
          }
    );

    exportStructuredExcel({
      fileName: `${type === 'ledger' ? 'Negative_Ledgers' : 'Negative_Stock'}_${new Date().toISOString().split('T')[0]}`,
      sheetName: type === 'ledger' ? 'Negative Ledgers' : 'Negative Stock',
      title: reportTitle,
      subtitle: reportSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: reportTitle,
      subtitle: reportSubtitle,
      settings,
      company,
      summaryLines: [
        `${t('negWb.exceptionsFound')}: ${filteredItems.length}`,
        ...filteredItems.slice(0, 10).map((item) => `${item.name}: ${getFormattedBalanceOrQty(item)}`),
      ],
    });
  };

  const handleOpenItem = (item: any) => {
    navigate(type === 'ledger' ? `/reports/ledger?ledgerId=${item.id}` : `/reports/stock-item?id=${item.itemId || item.id}`);
  };

  if (isWorkbenchMode) {
    return (
      <NegativeReportsWorkbench
        type={type}
        loading={loading}
        items={filteredItems}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        stripeView={stripeView}
        onToggleStripeView={() => setStripeView((p) => !p)}
        getGroupOrCategory={getGroupOrCategory}
        getFormattedBalanceOrQty={getFormattedBalanceOrQty}
        onOpenItem={handleOpenItem}
        onRefresh={() => fetchData(true)}
        onResetFilters={() => setSearchQuery('')}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
      />
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden bg-background">
      <div className="p-6 pb-4 shrink-0 border-b border-border bg-card/80 backdrop-blur-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <button
              onClick={() => navigate(-1)}
              className="p-2 bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors cursor-pointer"
              title={t('common.back')}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-foreground tracking-tight">
                {type === 'ledger' ? t('nav.negativeLedger') : t('nav.negativeStock')}
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                {type === 'ledger' ? t('negWb.ledgerSubtitle') : t('negWb.stockSubtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleDownloadExcel}
              className="flex items-center gap-2 px-3.5 py-2 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 rounded-lg hover:bg-emerald-600 hover:text-white transition-colors text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" /> {t('negWb.excel')}
            </button>
            <button
              onClick={handleDownloadPDF}
              className="flex items-center gap-2 px-3.5 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-xs font-semibold shadow-xs cursor-pointer"
            >
              <Download className="w-4 h-4" /> {t('negWb.pdf')}
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-2 px-3.5 py-2 bg-card border border-border text-foreground rounded-lg hover:bg-muted transition-colors text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-4 h-4 text-muted-foreground" /> {t('negWb.print')}
            </button>
            <button
              onClick={handleEmailReport}
              className="flex items-center gap-2 px-3.5 py-2 bg-card border border-border text-foreground rounded-lg hover:bg-muted transition-colors text-xs font-semibold cursor-pointer"
            >
              <Mail className="w-4 h-4 text-muted-foreground" /> {t('negWb.email')}
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden p-6">
        <div className="bg-card rounded-xl border border-border shadow-[var(--shadow-surface)] h-full flex flex-col min-h-0">
          <div className="p-4 border-b border-border bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder={t('common.search')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-background border border-border text-foreground text-sm rounded-lg focus:border-primary focus:ring-2 focus:ring-primary/15 outline-none transition-all"
              />
            </div>
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <AlertCircle className="w-4 h-4 text-amber-500" />
              <span className="tabular-nums">
                {t('negWb.exceptionsFound')}: {filteredItems.length}
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-auto">
            {loading ? (
              <div className="p-6">
                <SkeletonLoader type="table" pageKey="reports" isFullPage={false} />
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-20 bg-muted/90 backdrop-blur-sm">
                  <tr className="border-b border-border">
                    <th className="px-6 py-3.5 text-xs uppercase tracking-wider font-semibold text-muted-foreground align-middle">
                      {type === 'ledger' ? t('ledger.name') : t('item.name')}
                    </th>
                    <th className="px-6 py-3.5 text-xs uppercase tracking-wider font-semibold text-muted-foreground align-middle">
                      {type === 'ledger' ? t('ledger.group') : t('item.category')}
                    </th>
                    <th className="px-6 py-3.5 text-xs uppercase tracking-wider font-semibold text-muted-foreground text-right align-middle">
                      {type === 'ledger' ? t('common.amount') : t('common.quantity')}
                    </th>
                    <th className="px-6 py-3.5 text-xs uppercase tracking-wider font-semibold text-muted-foreground text-center align-middle">
                      {t('common.actions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredItems.length > 0 ? (
                    filteredItems.map((item) => (
                      <tr key={item.rowKey || item.id} className="hover:bg-rose-500/5 transition-colors">
                        <td className="px-6 py-3.5 align-middle">
                          <div className="font-semibold text-sm text-foreground">{item.name}</div>
                          {item.alias && <div className="text-xs text-muted-foreground">{item.alias}</div>}
                        </td>
                        <td className="px-6 py-3.5 text-sm text-muted-foreground align-middle">
                          {getGroupOrCategory(item)}
                        </td>
                        <td className="px-6 py-3.5 text-right align-middle">
                          <span className="font-semibold text-sm text-rose-600 dark:text-rose-400 tabular-nums">
                            {getFormattedBalanceOrQty(item)}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-center align-middle">
                          <button
                            onClick={() => handleOpenItem(item)}
                            className="text-primary hover:underline text-xs font-semibold cursor-pointer"
                          >
                            {t('negWb.viewDetails')}
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground align-middle">
                        <div className="flex flex-col items-center gap-2">
                          <div className="w-12 h-12 bg-emerald-500/10 rounded-full flex items-center justify-center mb-2">
                            <AlertCircle className="w-6 h-6 text-emerald-500" />
                          </div>
                          <p className="font-semibold text-foreground">
                            {type === 'ledger' ? t('negWb.noNegativeLedgers') : t('negWb.noNegativeStock')}
                          </p>
                          <p className="text-xs text-muted-foreground">{t('negWb.allGood')}</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
