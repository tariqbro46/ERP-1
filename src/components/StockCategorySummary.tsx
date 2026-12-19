import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Filter, Search, Tag } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { compareInventorySequence, formatCurrency, formatNumber, getMovementType } from '../lib/utils';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { printToPDF } from '../utils/pdfExportService';
import { buildReportPrintHtml, executePrint, type ReportPrintRow } from '../utils/printUtils';
import { resolveReportCurrency } from '../utils/reports/financialStatementReports';
import { StockCategorySummaryWorkbench } from './reports/StockCategorySummaryWorkbench';

function simulateItemStock(item: any, itemEntries: any[], godownId: string | null): number {
  const godownBalances: Record<string, number> = {};
  (item.opening_godowns || []).forEach((ag: any) => {
    if (ag.godown_id) godownBalances[ag.godown_id] = Number(ag.qty) || 0;
  });
  let currentTotalStock = Number(item.opening_qty) || 0;

  itemEntries.forEach((inv) => {
    const qty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
    const mType = inv.m_type || getMovementType(inv);
    const isPhysical = (inv.v_type || '').toLowerCase() === 'physical stock' || !!inv.is_physical_snapshot;
    const invGodownId = inv.godown_id;

    let adjustment = 0;
    if (isPhysical) {
      if (invGodownId) {
        adjustment = qty - (Number(godownBalances[invGodownId]) || 0);
        godownBalances[invGodownId] = qty;
      } else {
        adjustment = qty - currentTotalStock;
        currentTotalStock = qty;
        Object.keys(godownBalances).forEach((k) => {
          godownBalances[k] = 0;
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
  });

  return godownId ? godownBalances[godownId] || 0 : currentTotalStock;
}

export function StockCategorySummary() {
  const { user, company } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const settings = useSettings();

  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [loading, setLoading] = useState(true);
  const [rawStockCategories, setRawStockCategories] = useState<any[]>([]);
  const [rawStockItems, setRawStockItems] = useState<any[]>([]);
  const [rawEntriesByItem, setRawEntriesByItem] = useState<Record<string, any[]>>({});
  const [hasFullInvSnapshot, setHasFullInvSnapshot] = useState(false);
  const [godowns, setGodowns] = useState<any[]>([]);
  const [selectedGodown, setSelectedGodown] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [hideZeroStock, setHideZeroStock] = useState(false);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_stock_category') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_stock_category', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const reqIdRef = useRef(0);
  const lastCompanyIdRef = useRef<string | undefined>(undefined);

  const fetchData = async (forceRefresh = false) => {
    const companyId = user?.companyId;
    if (!companyId) return;
    const reqId = ++reqIdRef.current;
    const allowNetwork = erpService.canQueryNetwork();
    const effectiveForce = forceRefresh && allowNetwork;
    setLoading(true);
    try {
      const [stockCategories, stockItems, godownsRes, allInv] = allowNetwork
        ? await Promise.all([
            effectiveForce
              ? erpService.getCollection('stock_categories', companyId, 500, true)
              : erpService.getStockCategories(companyId),
            erpService.getItems(companyId, effectiveForce),
            erpService.getGodowns(companyId, effectiveForce),
            erpService.getCollection('inventory_entries', companyId, 5000, effectiveForce),
          ])
        : [
            erpService.getCachedCollectionSnapshot('stock_categories', companyId) || [],
            erpService.getCachedCollectionSnapshot('items', companyId) || [],
            erpService.getCachedCollectionSnapshot('godowns', companyId) || [],
            erpService.getCachedCollectionSnapshot('inventory_entries', companyId) || [],
          ];

      if (reqId !== reqIdRef.current) return;

      const isCompleteInv = allowNetwork && Array.isArray(allInv) && allInv.length < 5000;
      setGodowns(godownsRes || []);
      setHasFullInvSnapshot(isCompleteInv);

      // Enrich inventory entries with cached vouchers snapshot only (zero extra Firestore reads)
      const cachedVouchers = erpService.getCachedCollectionSnapshot('vouchers', companyId) || [];
      const vMap: Record<string, any> = {};
      cachedVouchers.forEach((v: any) => {
        vMap[v.id] = v;
      });

      const enrichedInv: any[] = (allInv || []).map((e: any) => {
        const v = vMap[e.voucher_id] || {};
        const vType = (e.v_type || v.v_type || '').toString();
        const movementData = {
          ...e,
          v_type: vType,
          m_type: e.m_type || e.movement_type || e.entry_type || v.m_type || v.movement_type || '',
        };
        return {
          ...e,
          v_type: vType,
          date: e.date || v.v_date || '',
          v_createdAt: v.createdAt || v.created_at || e.created_at || null,
          m_type: getMovementType(movementData),
        };
      });

      const existingIds = new Set(enrichedInv.map((e) => e.id).filter(Boolean));
      const existingPairs = new Set(enrichedInv.map((e) => `${e.voucher_id}_${e.item_id}`));
      cachedVouchers.forEach((v: any) => {
        const embedded = v.inventory || v.inventory_entries;
        if (Array.isArray(embedded)) {
          embedded.forEach((e: any, idx: number) => {
            if (!e.item_id) return;
            const pairKey = `${v.id}_${e.item_id}`;
            const pseudoId = e.id || `${v.id}_inv_${idx}`;
            if (!existingIds.has(pseudoId) && !existingPairs.has(pairKey)) {
              const vType = (e.v_type || v.v_type || '').toString();
              const movementData = {
                ...e,
                v_type: vType,
                m_type: e.m_type || e.movement_type || e.entry_type || v.m_type || v.movement_type || '',
              };
              enrichedInv.push({
                ...e,
                id: pseudoId,
                voucher_id: v.id,
                v_type: vType,
                date: e.date || v.v_date || '',
                v_createdAt: v.createdAt || v.created_at || e.created_at || null,
                m_type: getMovementType(movementData),
              });
              existingIds.add(pseudoId);
              existingPairs.add(pairKey);
            }
          });
        }
      });

      const entriesByItem: Record<string, any[]> = {};
      enrichedInv.forEach((inv) => {
        const key = String(inv.item_id);
        if (!entriesByItem[key]) entriesByItem[key] = [];
        entriesByItem[key].push(inv);
      });
      Object.values(entriesByItem).forEach((list) => list.sort(compareInventorySequence));

      if (reqId !== reqIdRef.current) return;
      setRawStockCategories(stockCategories || []);
      setRawStockItems(stockItems || []);
      setRawEntriesByItem(entriesByItem);
    } catch (err) {
      if (reqId === reqIdRef.current) {
        console.error('Error fetching stock category summary:', err);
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
      setRawStockCategories([]);
      setRawStockItems([]);
      setRawEntriesByItem({});
      setHasFullInvSnapshot(false);
      setGodowns([]);
      setSelectedGodown('');
    }
    lastCompanyIdRef.current = companyId;
    fetchData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.companyId]);

  const categories = useMemo(() => {
    const matchedItemIds = new Set<string>();
    const summary = (rawStockCategories || []).map((cat: any) => {
      const catNameLower = String(cat.name || '').trim().toLowerCase();
      const catItems = rawStockItems.filter((item: any) => {
        const match =
          (item.category_id && String(item.category_id) === String(cat.id)) ||
          (!item.category_id && catNameLower && String(item.category || '').trim().toLowerCase() === catNameLower);
        if (match) matchedItemIds.add(String(item.id));
        return match;
      });

      let totalQty = 0;
      let totalValue = 0;
      catItems.forEach((item: any) => {
        const itemEntries = rawEntriesByItem[String(item.id)] || [];
        const qty =
          selectedGodown || (hasFullInvSnapshot && itemEntries.length > 0)
            ? simulateItemStock(item, itemEntries, selectedGodown || null)
            : Number(item.current_stock) || 0;
        totalQty += qty;
        totalValue += qty * (Number(item.avg_cost) || Number(item.opening_rate) || 0);
      });

      return {
        ...cat,
        itemCount: catItems.length,
        totalQty,
        totalValue,
      };
    });

    const uncategorizedItems = rawStockItems.filter((item: any) => !matchedItemIds.has(String(item.id)));
    if (uncategorizedItems.length > 0) {
      let totalQty = 0;
      let totalValue = 0;
      uncategorizedItems.forEach((item: any) => {
        const itemEntries = rawEntriesByItem[String(item.id)] || [];
        const qty =
          selectedGodown || (hasFullInvSnapshot && itemEntries.length > 0)
            ? simulateItemStock(item, itemEntries, selectedGodown || null)
            : Number(item.current_stock) || 0;
        totalQty += qty;
        totalValue += qty * (Number(item.avg_cost) || Number(item.opening_rate) || 0);
      });

      summary.push({
        id: 'uncategorized',
        name: t('invWb.uncategorized'),
        itemCount: uncategorizedItems.length,
        totalQty,
        totalValue,
      });
    }

    return summary;
  }, [rawStockCategories, rawStockItems, rawEntriesByItem, hasFullInvSnapshot, selectedGodown, t]);

  const filteredCategories = useMemo(
    () =>
      categories
        .filter((c) => {
          const matchesSearch = (c.name || '').toLowerCase().includes(searchTerm.toLowerCase());
          const hasGodownStock = !selectedGodown || Math.abs(Number(c.totalQty) || 0) > 0.0001;
          const matchesZero = !hideZeroStock || Math.abs(Number(c.totalQty) || 0) > 0.0001;
          return matchesSearch && hasGodownStock && matchesZero;
        })
        .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [categories, searchTerm, selectedGodown, hideZeroStock]
  );

  const scopeLabel = selectedGodown
    ? `${t('invWb.locationPrefix')} ${godowns.find((g) => g.id === selectedGodown)?.name || ''}`
    : t('invWb.allLocations');

  const reportCurrency = resolveReportCurrency(settings, company);
  const reportSubtitle = [
    scopeLabel,
    hideZeroStock ? 'Hiding Zero Stock' : '',
    searchTerm.trim() ? `Search: ${searchTerm.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');
  const todayStamp = new Date().toISOString().split('T')[0];

  const buildPrintDoc = () => {
    const totalQty = filteredCategories.reduce((s, c) => s + (Number(c.totalQty) || 0), 0);
    const totalValue = filteredCategories.reduce((s, c) => s + (Number(c.totalValue) || 0), 0);
    const totalItems = filteredCategories.reduce((s, c) => s + (Number(c.itemCount) || 0), 0);

    const rows: ReportPrintRow[] = filteredCategories.map((c) => ({
      cells: [c.name, String(c.itemCount), formatNumber(c.totalQty), formatCurrency(c.totalValue, reportCurrency)],
    }));
    if (filteredCategories.length > 0) {
      rows.push({
        isTotal: true,
        cells: [t('common.grandTotal'), String(totalItems), formatNumber(totalQty), formatCurrency(totalValue, reportCurrency)],
      });
    }

    return buildReportPrintHtml({
      title: t('invWb.stockCatTitle'),
      subtitle: reportSubtitle,
      settings,
      company,
      orientation: 'portrait',
      summaryCards: [
        { label: t('invWb.categoryNameCol'), value: String(filteredCategories.length) },
        { label: t('invWb.itemsSummaryCol'), value: String(totalItems) },
        { label: t('invWb.totalQuantity'), value: formatNumber(totalQty) },
        { label: t('invWb.estimatedValue'), value: formatCurrency(totalValue, reportCurrency) },
      ],
      sections: [
        {
          columns: [
            { label: t('invWb.categoryNameCol'), align: 'left', width: '42%' },
            { label: t('invWb.itemsSummaryCol'), align: 'right', width: '14%' },
            { label: t('invWb.totalQuantity'), align: 'right', width: '19%' },
            { label: `${t('invWb.estimatedValue')} (${reportCurrency})`, align: 'right', width: '25%' },
          ],
          rows,
          emptyMessage: 'No stock categories match the selected filters',
        },
      ],
    });
  };

  const handlePrint = () => executePrint(buildPrintDoc());

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('invWb.stockCatTitle'),
      subtitle: reportSubtitle,
      fileName: `Stock_Category_Summary_${todayStamp}`,
      htmlContent: buildPrintDoc(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    const totalQty = filteredCategories.reduce((s, c) => s + (Number(c.totalQty) || 0), 0);
    const totalValue = filteredCategories.reduce((s, c) => s + (Number(c.totalValue) || 0), 0);
    const totalItems = filteredCategories.reduce((s, c) => s + (Number(c.itemCount) || 0), 0);

    exportStructuredExcel({
      fileName: `Stock_Category_Summary_${todayStamp}`,
      sheetName: 'Stock Categories',
      title: t('invWb.stockCatTitle'),
      subtitle: reportSubtitle,
      headers: [t('invWb.categoryNameCol'), t('invWb.itemsSummaryCol'), t('invWb.totalQuantity'), t('invWb.estimatedValue')],
      rows: filteredCategories.map((c) => [c.name, c.itemCount, Number(c.totalQty.toFixed(2)), Number(c.totalValue.toFixed(2))]),
      footerRow: [t('common.grandTotal'), totalItems, Number(totalQty.toFixed(2)), Number(totalValue.toFixed(2))],
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const totalValue = filteredCategories.reduce((s, c) => s + (Number(c.totalValue) || 0), 0);
    shareReportViaEmail({
      title: t('invWb.stockCatTitle'),
      subtitle: reportSubtitle,
      summaryLines: [
        `${t('invWb.stockCatTitle')}: ${filteredCategories.length}`,
        `${t('invWb.estimatedValue')}: ${formatCurrency(totalValue, reportCurrency)}`,
      ],
      settings,
      company,
    });
  };

  if (isWorkbenchMode) {
    return (
      <StockCategorySummaryWorkbench
        loading={loading}
        categories={filteredCategories}
        godowns={godowns}
        selectedGodown={selectedGodown}
        onSelectGodown={setSelectedGodown}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        hideZeroStock={hideZeroStock}
        onToggleHideZeroStock={() => setHideZeroStock((p) => !p)}
        stripeView={stripeView}
        onToggleStripeView={toggleStripeView}
        onRefresh={() => fetchData(true)}
        onResetFilters={() => {
          setSelectedGodown('');
          setSearchTerm('');
          setHideZeroStock(false);
        }}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
        onOpenCategory={(categoryId) => navigate('/reports/stock', { state: { categoryId } })}
      />
    );
  }

  if (loading) {
    return <SkeletonLoader type="table" />;
  }

  return (
    <div className="flex flex-col h-full bg-background font-mono transition-colors overflow-hidden">
      {/* Fixed Header Section */}
      <div className="flex-none bg-background border-b border-border shadow-sm px-4 lg:px-6 py-4 space-y-6 z-30">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate(-1)} className="p-2 hover:bg-foreground/5 rounded-full transition-colors cursor-pointer">
              <ArrowLeft className="w-6 h-6 text-foreground" />
            </button>
            <div>
              <h1 className="text-xl font-bold text-foreground">{t('invWb.stockCatTitle')}</h1>
              <p className="text-xs text-muted-foreground uppercase tracking-widest font-bold">{scopeLabel}</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 bg-card border border-border px-3 py-1.5 rounded-lg">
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
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder={t('invWb.searchCategories')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 pr-4 py-2 bg-card border border-border rounded-lg outline-none focus:border-foreground text-foreground text-xs uppercase tracking-widest w-full md:w-64 transition-colors"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Content Section */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-0">
        <div className="p-4 lg:p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCategories.map((cat) => (
              <div
                key={cat.id}
                className="bg-card p-6 rounded-xl border border-border shadow-sm hover:border-foreground transition-all flex flex-col group"
              >
                <div className="flex justify-between items-start mb-6">
                  <div className="p-3 bg-primary/5 rounded-lg text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                    <Tag className="w-6 h-6" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    {t('invWb.itemsCount', { count: cat.itemCount })}
                  </span>
                </div>

                <h3 className="text-xl font-bold text-foreground mb-4">{cat.name}</h3>

                <div className="space-y-3 mb-6 flex-1 italic text-xs uppercase tracking-widest border-t border-border pt-4">
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">{t('invWb.totalQuantity')}</span>
                    <span className="font-bold text-foreground">{formatNumber(cat.totalQty)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">{t('invWb.estimatedValue')}</span>
                    <span className="font-bold text-primary">{formatCurrency(cat.totalValue)}</span>
                  </div>
                </div>

                <button
                  onClick={() => navigate('/reports/stock', { state: { categoryId: cat.id } })}
                  className="mt-auto pt-4 border-t border-border flex items-center justify-between text-[10px] font-bold text-primary hover:gap-2 transition-all uppercase tracking-widest cursor-pointer"
                >
                  {t('invWb.viewItems')}
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {filteredCategories.length === 0 && (
            <div className="text-center py-20 bg-foreground/5 rounded-2xl border border-dashed border-border">
              <p className="text-muted-foreground italic uppercase text-[10px] tracking-widest">{t('invWb.noCategoriesFound')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
