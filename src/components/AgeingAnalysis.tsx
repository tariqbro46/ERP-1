import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import {
  cn,
  compareInventorySequence,
  formatCurrency,
  formatQuantity,
  getMovementType,
  parseEntryDate,
} from '../lib/utils';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { printToPDF } from '../utils/pdfExportService';
import { buildReportPrintHtml, executePrint, type ReportPrintRow } from '../utils/printUtils';
import {
  formatStatementDate,
  resolveReportCurrency,
} from '../utils/reports/financialStatementReports';
import { AgeingAnalysisWorkbench } from './reports/AgeingAnalysisWorkbench';

export function AgeingAnalysis() {
  const { user, company } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const settings = useSettings();

  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [loading, setLoading] = useState(true);
  const [ageingData, setAgeingData] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_ageing_analysis') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_ageing_analysis', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const intervals = useMemo(
    () => [
      { key: 'lt30', label: t('invWb.ageLt30'), min: 0, max: 30 },
      { key: '30to60', label: t('invWb.age30to60'), min: 30, max: 60 },
      { key: '60to90', label: t('invWb.age60to90'), min: 60, max: 90 },
      { key: 'gt90', label: t('invWb.ageGt90'), min: 90, max: 999999 },
    ],
    [t]
  );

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
      const [stockItems, invEntries, catsRes, unitsRes] = allowNetwork
        ? await Promise.all([
            erpService.getItems(companyId, effectiveForce),
            erpService.getCollection('inventory_entries', companyId, 5000, effectiveForce),
            effectiveForce
              ? erpService.getCollection('stock_categories', companyId, 500, true)
              : erpService.getStockCategories(companyId),
            erpService.getCollection('units', companyId, 500, effectiveForce),
          ])
        : [
            erpService.getCachedCollectionSnapshot('items', companyId) || [],
            erpService.getCachedCollectionSnapshot('inventory_entries', companyId) || [],
            erpService.getCachedCollectionSnapshot('stock_categories', companyId) || [],
            erpService.getCachedCollectionSnapshot('units', companyId) || [],
          ];

      if (reqId !== reqIdRef.current) return;

      setCategories(catsRes || []);

      // Enrich with cached vouchers snapshot only (zero extra Firestore reads)
      const cachedVouchers = erpService.getCachedCollectionSnapshot('vouchers', companyId) || [];
      const vMap: Record<string, any> = {};
      cachedVouchers.forEach((v: any) => {
        vMap[v.id] = v;
      });

      const enrichedInv: any[] = (invEntries || []).map((e: any) => {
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

      const now = new Date();
      const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

      const analysis = stockItems
        .map((item: any) => {
          const itemInwardDesc = enrichedInv
            .filter((e: any) => {
              if (String(e.item_id) !== String(item.id)) return false;
              const isPhysical = (e.v_type || '').toLowerCase() === 'physical stock' || !!e.is_physical_snapshot;
              return !isPhysical && (e.m_type || getMovementType(e)) === 'inward';
            })
            // Most recent inward batches first so remaining stock aligns chronologically (FIFO)
            .sort((a: any, b: any) => compareInventorySequence(b, a));

          let remainingStock = Number(item.current_stock) || 0;
          const ageing = [0, 0, 0, 0];

          for (const entry of itemInwardDesc) {
            if (remainingStock <= 0) break;
            const entryQty = (Number(entry.qty) || 0) + (Number(entry.free_qty) || 0);
            if (entryQty <= 0) continue;

            const takenQty = Math.min(remainingStock, entryQty);
            const entryDateMs = parseEntryDate(entry.date, entry.v_createdAt || entry.created_at).getTime();
            const daysOld = Math.max(0, Math.floor((todayMidnight - entryDateMs) / 86400000));

            if (daysOld < 30) ageing[0] += takenQty;
            else if (daysOld < 60) ageing[1] += takenQty;
            else if (daysOld < 90) ageing[2] += takenQty;
            else ageing[3] += takenQty;

            remainingStock -= takenQty;
          }

          if (remainingStock > 0) {
            ageing[3] += remainingStock;
          }

          const unitName = unitsRes.find((u: any) => u.id === item.unit_id)?.name || item.unit || 'Pcs';
          const rate = Number(item.avg_cost || item.opening_rate || 0);
          return {
            ...item,
            unitName,
            ageing,
            stockValue: (Number(item.current_stock) || 0) * rate,
          };
        })
        .filter((item: any) => (Number(item.current_stock) || 0) > 0);

      if (reqId !== reqIdRef.current) return;
      setAgeingData(analysis);
    } catch (err) {
      if (reqId === reqIdRef.current) {
        console.error('Error fetching ageing data:', err);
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
      setAgeingData([]);
      setCategories([]);
      setSelectedCategory('');
    }
    lastCompanyIdRef.current = companyId;
    fetchData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.companyId]);

  const filteredItems = useMemo(
    () =>
      ageingData.filter((item) => {
        const matchesSearch =
          (item.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          (item.part_no || '').toLowerCase().includes(searchTerm.toLowerCase());
        const matchesCategory = !selectedCategory || item.category_id === selectedCategory;
        return matchesSearch && matchesCategory;
      }),
    [ageingData, searchTerm, selectedCategory]
  );

  const reportCurrency = resolveReportCurrency(settings, company);
  const todayStamp = new Date().toISOString().split('T')[0];
  const activeCategoryName = selectedCategory
    ? categories.find((c) => String(c.id) === String(selectedCategory))?.name || ''
    : '';
  const reportSubtitle = [
    t('invWb.ageingSubtitle'),
    `As on ${formatStatementDate(todayStamp, settings.dateFormat)}`,
    activeCategoryName ? `Category: ${activeCategoryName}` : '',
    searchTerm.trim() ? `Search: ${searchTerm.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const buildPrintDoc = () => {
    const totalQty = filteredItems.reduce((s, i) => s + (Number(i.current_stock) || 0), 0);
    const totalVal = filteredItems.reduce((s, i) => s + (Number(i.stockValue) || 0), 0);
    const isWholeUnit = (u: string) => ['pcs', 'pc', 'nos'].includes(u.toLowerCase().trim());
    const uniqueUnits = Array.from(
      new Set(filteredItems.map((i) => String(i.unitName || 'Pcs').trim()).filter(Boolean))
    );
    const commonUnit =
      uniqueUnits.length === 1
        ? uniqueUnits[0]
        : uniqueUnits.length > 1 && uniqueUnits.every(isWholeUnit)
          ? 'Pcs'
          : '';

    const rows: ReportPrintRow[] = filteredItems.map((i) => ({
      cells: [
        i.name,
        `${formatQuantity(i.current_stock, i.unitName)} ${i.unitName || 'Pcs'}`,
        ...i.ageing.map((q: number) => (q > 0 ? formatQuantity(q, i.unitName) : '—')),
        formatCurrency(i.stockValue, reportCurrency),
      ],
    }));

    if (filteredItems.length > 0) {
      rows.push({
        isTotal: true,
        cells: [
          t('common.grandTotal'),
          commonUnit ? `${formatQuantity(totalQty, commonUnit)} ${commonUnit}` : '—',
          ...intervals.map((_, idx) =>
            commonUnit
              ? formatQuantity(
                  filteredItems.reduce((s, i) => s + (Number(i.ageing[idx]) || 0), 0),
                  commonUnit
                )
              : '—'
          ),
          formatCurrency(totalVal, reportCurrency),
        ],
      });
    }

    return buildReportPrintHtml({
      title: t('invWb.ageingTitle'),
      subtitle: reportSubtitle,
      settings,
      company,
      orientation: 'landscape',
      summaryCards: [
        { label: t('item.name'), value: String(filteredItems.length) },
        {
          label: t('invWb.totalQtyCol'),
          value:
            filteredItems.length === 0
              ? '0'
              : commonUnit
                ? `${formatQuantity(totalQty, commonUnit)} ${commonUnit}`
                : 'Mixed units',
        },
        { label: t('common.value'), value: formatCurrency(totalVal, reportCurrency) },
      ],
      sections: [
        {
          columns: [
            { label: t('item.name'), align: 'left', width: '26%' },
            { label: t('invWb.totalQtyCol'), align: 'right', width: '13%' },
            ...intervals.map((int) => ({ label: int.label, align: 'right' as const })),
            { label: `${t('common.value')} (${reportCurrency})`, align: 'right', width: '15%' },
          ],
          rows,
          emptyMessage: t('invWb.noPositiveStock'),
        },
      ],
      note:
        filteredItems.length > 0 && !commonUnit
          ? 'Quantity totals are omitted because listed items use mixed units of measure.'
          : undefined,
    });
  };

  const handlePrint = () => executePrint(buildPrintDoc());

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('invWb.ageingTitle'),
      subtitle: reportSubtitle,
      fileName: `Stock_Ageing_Analysis_${todayStamp}`,
      htmlContent: buildPrintDoc(),
      orientation: 'landscape',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    const totalQty = filteredItems.reduce((s, i) => s + (Number(i.current_stock) || 0), 0);
    const totalVal = filteredItems.reduce((s, i) => s + (Number(i.stockValue) || 0), 0);

    exportStructuredExcel({
      fileName: `Stock_Ageing_Analysis_${todayStamp}`,
      sheetName: 'Ageing',
      title: t('invWb.ageingTitle'),
      subtitle: reportSubtitle,
      headers: [t('item.name'), t('invWb.totalQtyCol'), ...intervals.map((int) => int.label), t('common.value')],
      rows: filteredItems.map((i) => [
        i.name,
        Number((Number(i.current_stock) || 0).toFixed(2)),
        ...i.ageing.map((q: number) => Number((q || 0).toFixed(2))),
        Number((Number(i.stockValue) || 0).toFixed(2)),
      ]),
      footerRow: [
        t('common.grandTotal'),
        Number(totalQty.toFixed(2)),
        ...intervals.map((_, idx) => Number(filteredItems.reduce((s, i) => s + (i.ageing[idx] || 0), 0).toFixed(2))),
        Number(totalVal.toFixed(2)),
      ],
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const totalVal = filteredItems.reduce((s, i) => s + (Number(i.stockValue) || 0), 0);
    shareReportViaEmail({
      title: t('invWb.ageingTitle'),
      subtitle: reportSubtitle,
      summaryLines: [
        `${t('invWb.itemsCount', { count: filteredItems.length })}`,
        `${t('invWb.stockValue')}: ${formatCurrency(totalVal, reportCurrency)}`,
      ],
      settings,
      company,
    });
  };

  if (isWorkbenchMode) {
    return (
      <AgeingAnalysisWorkbench
        loading={loading}
        filteredItems={filteredItems}
        categories={categories}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        intervals={intervals}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        stripeView={stripeView}
        onToggleStripeView={toggleStripeView}
        onRefresh={() => fetchData(true)}
        onResetFilters={() => {
          setSelectedCategory('');
          setSearchTerm('');
        }}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
        onOpenItem={(itemId) => navigate(`/reports/stock-item?id=${itemId}`)}
      />
    );
  }

  if (loading) {
    return <SkeletonLoader type="table" />;
  }

  return (
    <div className="h-full flex flex-col overflow-hidden bg-background">
      <div className="p-6 pb-4 shrink-0">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate(-1)} className="p-2 hover:bg-muted rounded-full transition-colors cursor-pointer">
              <ArrowLeft className="w-6 h-6 text-foreground" />
            </button>
            <div>
              <h1 className="text-3xl font-bold text-foreground">{t('invWb.ageingTitle')}</h1>
              <p className="text-muted-foreground">{t('invWb.ageingSubtitle')}</p>
            </div>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder={t('stockItem.filterPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-4 py-2 bg-card text-foreground border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 w-full md:w-64"
            />
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden p-6 pt-0">
        <div className="bg-card rounded-xl border border-border shadow-sm h-full flex flex-col min-h-0 overflow-hidden">
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-20 bg-muted shadow-sm">
                <tr className="bg-muted border-b border-border text-[10px] uppercase font-bold tracking-widest text-muted-foreground">
                  <th className="px-6 py-4 align-middle">{t('item.name')}</th>
                  <th className="px-6 py-4 text-right align-middle">{t('invWb.totalQtyCol')}</th>
                  {intervals.map((int) => (
                    <th key={int.key} className="px-6 py-4 text-right whitespace-nowrap align-middle">{int.label}</th>
                  ))}
                  <th className="px-6 py-4 text-right align-middle">{t('common.value')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {filteredItems.length > 0 ? (
                  filteredItems.map((item, idx) => (
                    <tr
                      key={item.id || idx}
                      onClick={() => navigate(`/reports/stock-item?id=${item.id}`)}
                      className="hover:bg-muted/40 transition-colors cursor-pointer"
                    >
                      <td className="px-6 py-4 font-medium text-foreground align-middle">{item.name}</td>
                      <td className="px-6 py-4 text-right font-bold text-foreground align-middle">
                        {formatQuantity(item.current_stock, item.unitName)} {item.unitName}
                      </td>
                      {item.ageing.map((qty: number, iidx: number) => (
                        <td
                          key={iidx}
                          className={cn(
                            'px-6 py-4 text-right align-middle',
                            qty > 0 ? 'text-foreground' : 'text-muted-foreground/40'
                          )}
                        >
                          {qty > 0 ? formatQuantity(qty, item.unitName) : '-'}
                        </td>
                      ))}
                      <td className="px-6 py-4 text-right font-medium text-primary align-middle">
                        {formatCurrency(item.stockValue)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={intervals.length + 3} className="px-6 py-12 text-center text-muted-foreground align-middle">
                      {t('invWb.noPositiveStock')}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="bg-muted font-bold border-t-2 border-border sticky bottom-0 z-20 shadow-[0_-1px_2px_rgba(0,0,0,0.05)]">
                <tr className="text-sm text-foreground">
                  <td className="px-6 py-4 uppercase tracking-widest text-[10px] font-mono align-middle">{t('common.grandTotal')}</td>
                  <td className="px-6 py-4 text-right align-middle">
                    {formatQuantity(filteredItems.reduce((sum, i) => sum + i.current_stock, 0))}
                  </td>
                  {intervals.map((int, idx) => (
                    <td key={int.key} className="px-6 py-4 text-right align-middle">
                      {formatQuantity(filteredItems.reduce((sum, i) => sum + (i.ageing[idx] || 0), 0))}
                    </td>
                  ))}
                  <td className="px-6 py-4 text-right text-primary align-middle">
                    {formatCurrency(filteredItems.reduce((sum, i) => sum + i.stockValue, 0))}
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
