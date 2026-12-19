import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, MapPin, Printer, Search } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { compareInventorySequence, formatCurrency, formatNumber, getMovementType } from '../lib/utils';
import { ReportPrintFooter, ReportPrintHeader } from './ReportPrintHeader';
import { buildReportPrintHtml, executePrint, type ReportPrintRow } from '../utils/printUtils';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { printToPDF } from '../utils/pdfExportService';
import { resolveReportCurrency } from '../utils/reports/financialStatementReports';
import { LocationStockWorkbench } from './reports/LocationStockWorkbench';

export function LocationStockReport() {
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const navigate = useNavigate();

  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [loading, setLoading] = useState(true);
  const [godowns, setGodowns] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_location_stock') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_location_stock', String(next));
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
      const [godownsRes, allInv, allItems] = allowNetwork
        ? await Promise.all([
            erpService.getGodowns(companyId, effectiveForce),
            erpService.getCollection('inventory_entries', companyId, 5000, effectiveForce),
            erpService.getItems(companyId, effectiveForce),
          ])
        : [
            erpService.getCachedCollectionSnapshot('godowns', companyId) || [],
            erpService.getCachedCollectionSnapshot('inventory_entries', companyId) || [],
            erpService.getCachedCollectionSnapshot('items', companyId) || [],
          ];

      if (reqId !== reqIdRef.current) return;

      // Enrich with cached vouchers snapshot only (zero extra Firestore reads)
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

      if (reqId !== reqIdRef.current) return;
      setGodowns(godownsRes || []);
      setInventory(enrichedInv);
      setItems(allItems || []);
    } catch (err) {
      if (reqId === reqIdRef.current) {
        console.error('Error fetching location data:', err);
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
      setGodowns([]);
      setInventory([]);
      setItems([]);
    }
    lastCompanyIdRef.current = companyId;
    fetchData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.companyId]);

  // Simulate chronological godown balances per item so Physical Stock & normalized movement types match StockSummary
  const godownAggregates = useMemo(() => {
    const qtyByGodown: Record<string, number> = {};
    const valByGodown: Record<string, number> = {};

    const entriesByItem: Record<string, any[]> = {};
    inventory.forEach((inv) => {
      const key = String(inv.item_id);
      if (!entriesByItem[key]) entriesByItem[key] = [];
      entriesByItem[key].push(inv);
    });
    Object.values(entriesByItem).forEach((list) => list.sort(compareInventorySequence));

    items.forEach((item) => {
      const godownBalances: Record<string, number> = {};
      (item.opening_godowns || []).forEach((ag: any) => {
        if (ag.godown_id) godownBalances[ag.godown_id] = Number(ag.qty) || 0;
      });

      const relevant = entriesByItem[String(item.id)] || [];
      relevant.forEach((inv) => {
        const qty = (Number(inv.qty) || 0) + (Number(inv.free_qty) || 0);
        const mType = inv.m_type || getMovementType(inv);
        const isPhysical = (inv.v_type || '').toLowerCase() === 'physical stock' || !!inv.is_physical_snapshot;
        const gId = inv.godown_id;

        if (isPhysical) {
          if (gId) {
            godownBalances[gId] = qty;
          } else {
            Object.keys(godownBalances).forEach((k) => {
              godownBalances[k] = 0;
            });
          }
        } else if (gId) {
          const adj = mType === 'inward' ? qty : -qty;
          godownBalances[gId] = (Number(godownBalances[gId]) || 0) + adj;
        }
      });

      const rate = Number(item.avg_cost) || Number(item.opening_rate) || 0;
      Object.entries(godownBalances).forEach(([gId, gQty]) => {
        qtyByGodown[gId] = (qtyByGodown[gId] || 0) + gQty;
        if (gQty > 0) {
          valByGodown[gId] = (valByGodown[gId] || 0) + gQty * rate;
        }
      });
    });

    return { qtyByGodown, valByGodown };
  }, [items, inventory]);

  const processedGodowns = useMemo(
    () =>
      godowns
        .map((g) => ({
          ...g,
          totalQty: godownAggregates.qtyByGodown[g.id] || 0,
          totalValue: godownAggregates.valByGodown[g.id] || 0,
        }))
        .filter((g) => (g.name || '').toLowerCase().includes(search.toLowerCase()))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [godowns, godownAggregates, search]
  );

  const totalValue = processedGodowns.reduce((sum, g) => sum + g.totalValue, 0);
  const totalQty = processedGodowns.reduce((sum, g) => sum + g.totalQty, 0);

  const reportCurrency = resolveReportCurrency(settings, company);
  const reportSubtitle = [
    t('location.subtitle'),
    search.trim() ? `Search: ${search.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');
  const todayStamp = new Date().toISOString().split('T')[0];

  const buildPrintDoc = () => {
    const rows: ReportPrintRow[] = processedGodowns.map((g) => ({
      cells: [g.name, formatNumber(g.totalQty), formatCurrency(g.totalValue, reportCurrency)],
    }));
    if (processedGodowns.length > 0) {
      rows.push({
        isTotal: true,
        cells: [t('location.grandTotal'), formatNumber(totalQty), formatCurrency(totalValue, reportCurrency)],
      });
    }

    return buildReportPrintHtml({
      title: t('location.title'),
      subtitle: reportSubtitle,
      settings,
      company,
      orientation: 'portrait',
      summaryCards: [
        { label: t('invWb.locationCol'), value: String(processedGodowns.length) },
        { label: t('location.netQty'), value: formatNumber(totalQty) },
        { label: t('location.closingValue'), value: formatCurrency(totalValue, reportCurrency) },
      ],
      sections: [
        {
          columns: [
            { label: t('invWb.locationCol'), align: 'left', width: '50%' },
            { label: t('location.netQty'), align: 'right', width: '22%' },
            { label: `${t('location.closingValue')} (${reportCurrency})`, align: 'right', width: '28%' },
          ],
          rows,
          emptyMessage: t('location.noLocations'),
        },
      ],
    });
  };

  const handlePrint = () => executePrint(buildPrintDoc());

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('location.title'),
      subtitle: reportSubtitle,
      fileName: `Location_Stock_Report_${todayStamp}`,
      htmlContent: buildPrintDoc(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    exportStructuredExcel({
      fileName: `Location_Stock_Report_${todayStamp}`,
      sheetName: 'Locations',
      title: t('location.title'),
      subtitle: reportSubtitle,
      headers: [t('invWb.locationCol'), t('location.netQty'), t('location.closingValue')],
      rows: processedGodowns.map((g) => [g.name, Number(g.totalQty.toFixed(2)), Number(g.totalValue.toFixed(2))]),
      footerRow: [t('location.grandTotal'), Number(totalQty.toFixed(2)), Number(totalValue.toFixed(2))],
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: t('location.title'),
      subtitle: reportSubtitle,
      summaryLines: [
        `${t('invWb.locationsCount', { count: processedGodowns.length })}`,
        `${t('location.netQty')}: ${formatNumber(totalQty)}`,
        `${t('location.totalAcross')}: ${formatCurrency(totalValue, reportCurrency)}`,
      ],
      settings,
      company,
    });
  };

  if (isWorkbenchMode) {
    return (
      <LocationStockWorkbench
        loading={loading}
        locations={processedGodowns}
        search={search}
        onSearchChange={setSearch}
        totalValue={totalValue}
        totalQty={totalQty}
        stripeView={stripeView}
        onToggleStripeView={toggleStripeView}
        onRefresh={() => fetchData(true)}
        onResetFilters={() => setSearch('')}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
        onOpenLocation={(godownId) => navigate('/reports/stock', { state: { godownId } })}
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
        <div className="flex flex-col sm:flex-row justify-between items-start md:items-end border-b border-border pb-4 gap-4">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate(-1)} className="p-2 hover:bg-foreground/5 rounded-full transition-colors cursor-pointer">
              <ArrowLeft className="w-6 h-6 text-foreground" />
            </button>
            <div className="flex flex-col">
              <h1 className="text-xl lg:text-2xl text-foreground uppercase tracking-tighter">{t('location.title')}</h1>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest">{t('location.subtitle')}</p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6 w-full sm:w-auto">
            <div className="text-left sm:text-right">
              <p className="text-[9px] text-muted-foreground uppercase tracking-widest">{t('location.totalAcross')}</p>
              <p className="text-lg lg:text-xl text-foreground font-bold">{formatCurrency(totalValue)}</p>
            </div>
            <div className="flex gap-2 w-full sm:w-auto justify-end">
              <button
                onClick={handlePrint}
                className="px-3 py-2 bg-card border border-border text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 text-[10px] font-bold uppercase cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {t('common.print')}
              </button>
              <button
                onClick={handleDownloadPDF}
                className="px-3 py-2 bg-card border border-border text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 text-[10px] font-bold uppercase cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {t('common.pdf')}
              </button>
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex bg-card border border-border px-4 py-2 gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
            <input
              type="text"
              placeholder={t('invWb.searchLocations')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-background border border-border text-foreground pl-10 pr-4 py-2 text-xs outline-none focus:border-foreground transition-colors uppercase tracking-widest"
            />
          </div>
        </div>
      </div>

      {/* Scrollable Content Section */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col p-0">
        <div className="p-4 lg:p-6 flex-1 min-h-0 flex flex-col">
          <div id="location-report" className="flex-1 min-h-0 flex flex-col bg-card border border-border overflow-hidden p-0 print:p-8 print:border-none print:shadow-none">
            <div className="shrink-0">
              <ReportPrintHeader title={t('location.title')} subtitle={t('location.subtitle')} />
            </div>

            <div className="flex-1 min-h-0 overflow-auto no-scrollbar">
              <table className="w-full text-left text-xs border-separate border-spacing-0">
                <thead className="sticky top-0 z-10 bg-muted">
                  <tr className="border-b border-border text-muted-foreground uppercase bg-muted text-[10px] tracking-widest">
                    <th className="px-6 py-4 font-bold border-b border-border align-middle">{t('common.particulars')}</th>
                    <th className="px-6 py-4 font-bold text-right border-b border-border align-middle">{t('location.netQty')}</th>
                    <th className="px-6 py-4 font-bold text-right border-b border-border align-middle">{t('location.closingValue')} (৳)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {processedGodowns.map((godown) => (
                    <tr
                      key={godown.id}
                      onClick={() => navigate('/reports/stock', { state: { godownId: godown.id } })}
                      className="hover:bg-foreground/5 transition-colors cursor-pointer group"
                    >
                      <td className="px-6 py-4 align-middle">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-foreground/5 rounded-lg text-muted-foreground group-hover:text-primary transition-colors">
                            <MapPin className="w-4 h-4" />
                          </div>
                          <span className="text-foreground font-bold uppercase tracking-tight">{godown.name}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right text-foreground font-mono align-middle">
                        {formatNumber(godown.totalQty)}
                      </td>
                      <td className="px-6 py-4 text-right text-foreground font-mono font-bold align-middle">
                        {formatCurrency(godown.totalValue)}
                      </td>
                    </tr>
                  ))}
                  {processedGodowns.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-6 py-12 text-center text-muted-foreground uppercase tracking-widest italic align-middle">
                        {t('location.noLocations')}
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="bg-muted border-t-2 border-border font-bold text-foreground">
                  <tr>
                    <td className="px-6 py-4 uppercase text-[10px] text-muted-foreground tracking-widest align-middle">{t('location.grandTotal')}</td>
                    <td className="px-6 py-4 text-right font-mono border-l border-border align-middle">
                      {formatNumber(totalQty)}
                    </td>
                    <td className="px-6 py-4 text-right font-mono border-l border-border text-lg align-middle">
                      {formatCurrency(totalValue)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="shrink-0">
              <ReportPrintFooter />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
