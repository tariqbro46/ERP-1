import React, { useState, useEffect, useCallback } from 'react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { useCacheSync } from '../hooks/useCacheSync';
import { Package, Search, Edit2, Plus, Loader2, Filter, Activity, AlertTriangle, X } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { cn, formatNumber, formatQuantity } from '../lib/utils';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { ItemWorkbench } from './inventory/ItemWorkbench';

export function ItemMaster() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const curr = settings.baseCurrencySymbol || '৳';
  const getOptionalPrice = (raw: any): number | null => {
    if (raw === undefined || raw === null || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  };
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [lowStockOnly, setLowStockOnly] = useState(() => searchParams.get('filter') === 'lowStock');
  const [viewMode, setViewMode] = useState<'master' | 'pricelist'>('master');
  const [recalculating, setRecalculating] = useState(false);

  useEffect(() => {
    setLowStockOnly(searchParams.get('filter') === 'lowStock');
  }, [searchParams]);

  const handleRecalculateAll = async () => {
    if (!user?.companyId) return;
    setRecalculating(true);
    try {
      await Promise.all(items.map(item => erpService.recalculateItemStats(item.id)));
      // Refresh items
      const [itemsData, unitsData] = await Promise.all([
        erpService.getItems(user.companyId),
        erpService.getUnits(user.companyId)
      ]);
      
      const itemsWithUnits = itemsData.map(item => ({
        ...item,
        units: unitsData.find(u => u.id === item.unit_id) || unitsData.find(u => u.name.toLowerCase() === item.unit_id?.toLowerCase())
      }));
      
      setItems(itemsWithUnits);
    } catch (err) {
      console.error('Error recalculating stats:', err);
    } finally {
      setRecalculating(false);
    }
  };

  useEffect(() => {
    async function fetchData() {
      if (!user?.companyId) return;
      try {
        const [itemsData, unitsData] = await Promise.all([
          erpService.getItems(user.companyId),
          erpService.getUnits(user.companyId)
        ]);
        
        const itemsWithUnits = itemsData.map(item => ({
          ...item,
          units: unitsData.find(u => u.id === item.unit_id) || unitsData.find(u => u.name.toLowerCase() === item.unit_id?.toLowerCase())
        }));
        
        setItems(itemsWithUnits);
      } catch (err) {
        console.error('Error fetching items:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [user?.companyId]);

  const syncItemsFromCache = useCallback(() => {
    if (!user?.companyId) return;
    const itemsSnap = erpService.getCachedCollectionSnapshot('items', user.companyId);
    const unitsSnap = erpService.getCachedCollectionSnapshot('units', user.companyId);
    if (!itemsSnap) return;
    const unitsList = unitsSnap || [];
    const itemsWithUnits = itemsSnap.map((item: any) => ({
      ...item,
      units: unitsList.find((u: any) => u.id === item.unit_id) || unitsList.find((u: any) => u.name?.toLowerCase() === item.unit_id?.toLowerCase()) || item.units
    }));
    setItems(itemsWithUnits);
  }, [user?.companyId]);

  useCacheSync(user?.companyId, ['items', 'units'], syncItemsFromCache);

  const categories = ['All', ...Array.from(new Set(items.map(i => i.category)))];

  const isItemLowStock = (item: any) => {
    const thresh = Number(item.low_stock_threshold ?? item.reorder_level ?? 0);
    const stock = Number(item.current_stock || 0);
    return thresh > 0 ? stock <= thresh : stock <= 0;
  };

  const lowStockCount = items.filter(isItemLowStock).length;

  const filteredItems = items
    .filter(item => {
      const matchesSearch = item.name.toLowerCase().includes(search.toLowerCase()) || 
                           item.part_no?.toLowerCase().includes(search.toLowerCase()) ||
                           item.barcode?.toLowerCase().includes(search.toLowerCase());
      const matchesCategory = categoryFilter === 'All' || item.category === categoryFilter;
      const matchesLowStock = !lowStockOnly || isItemLowStock(item);
      return matchesSearch && matchesCategory && matchesLowStock;
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const itemReportSubtitle = [
    viewMode === 'pricelist' ? 'Price List' : 'Master Directory',
    categoryFilter !== 'All' ? `Category: ${categoryFilter}` : 'All Categories',
    lowStockOnly ? 'Low Stock Only' : null,
  ].filter(Boolean).join(' | ');

  const buildItemsPrintHtml = () => {
    const isPriceList = viewMode === 'pricelist';
    return buildReportPrintHtml({
      title: isPriceList ? 'Item Price List' : 'Item Master Directory',
      subtitle: itemReportSubtitle,
      settings,
      company,
      summaryCards: [
        { label: 'Total Items', value: String(filteredItems.length) },
        { label: 'Low Stock Alerts', value: String(filteredItems.filter(isItemLowStock).length) },
      ],
      sections: [
        {
          columns: isPriceList
            ? [
                { label: '#', align: 'center', width: '6%' },
                { label: 'Item Name', align: 'left', width: '30%' },
                { label: 'Category', align: 'left', width: '16%' },
                { label: 'Standard Price', align: 'right', width: '16%' },
                { label: 'Wholesale Price', align: 'right', width: '16%' },
                { label: 'Retail Price', align: 'right', width: '16%' },
              ]
            : [
                { label: '#', align: 'center', width: '6%' },
                { label: 'Item Name', align: 'left', width: '28%' },
                { label: 'Category', align: 'left', width: '15%' },
                { label: 'Part No', align: 'left', width: '13%' },
                { label: 'Unit', align: 'center', width: '8%' },
                { label: 'Current Stock', align: 'right', width: '15%' },
                { label: 'Avg Cost', align: 'right', width: '15%' },
              ],
          rows: filteredItems.map((item, idx) => {
            const unitName = item.units?.name || '';
            if (isPriceList) {
              const std = Number(item.standard_price || 0);
              const wholesale = getOptionalPrice(item.wholesale_price ?? item.wholesalePrice);
              const retail = getOptionalPrice(item.retail_price ?? item.retailPrice);
              return {
                cells: [
                  String(idx + 1),
                  item.name || '',
                  item.category || '',
                  formatNumber(std),
                  wholesale !== null ? formatNumber(wholesale) : '—',
                  retail !== null ? formatNumber(retail) : '—',
                ],
              };
            }
            return {
              cells: [
                String(idx + 1),
                item.name || '',
                item.category || '',
                item.part_no || '—',
                unitName || '—',
                `${formatQuantity(item.current_stock || 0, unitName)} ${unitName}`.trim(),
                formatNumber(item.avg_cost || 0),
              ],
            };
          }),
        },
      ],
    });
  };

  const handleExportExcel = () => {
    const isPriceList = viewMode === 'pricelist';
    const headers = isPriceList
      ? ['#', 'Item Name', 'Category', 'Standard Price', 'Wholesale Price', 'Retail Price', 'Current Stock', 'Unit']
      : ['#', 'Item Name', 'Barcode', 'Category', 'Part No', 'Unit', 'Opening Qty', 'Opening Rate', 'Current Stock', 'Avg Cost'];

    const rows = filteredItems.map((item, idx) => {
      const unitName = item.units?.name || '';
      if (isPriceList) {
        const std = Number(item.standard_price || 0);
        const wholesale = getOptionalPrice(item.wholesale_price ?? item.wholesalePrice);
        const retail = getOptionalPrice(item.retail_price ?? item.retailPrice);
        return {
          '#': idx + 1,
          'Item Name': item.name || '',
          'Category': item.category || '',
          'Standard Price': Number(std.toFixed(2)),
          'Wholesale Price': wholesale !== null ? Number(wholesale.toFixed(2)) : '',
          'Retail Price': retail !== null ? Number(retail.toFixed(2)) : '',
          'Current Stock': formatQuantity(item.current_stock || 0, unitName),
          'Unit': unitName,
        };
      }
      return {
        '#': idx + 1,
        'Item Name': item.name || '',
        'Barcode': item.barcode || '',
        'Category': item.category || '',
        'Part No': item.part_no || '',
        'Unit': unitName,
        'Opening Qty': formatQuantity(item.opening_qty || 0, unitName),
        'Opening Rate': Number(Number(item.opening_rate || 0).toFixed(2)),
        'Current Stock': formatQuantity(item.current_stock || 0, unitName),
        'Avg Cost': Number(Number(item.avg_cost || 0).toFixed(2)),
      };
    });

    exportStructuredExcel({
      fileName: isPriceList ? 'Item_Price_List' : 'Item_Master_Directory',
      sheetName: isPriceList ? 'Price List' : 'Item Master',
      title: isPriceList ? 'Item Price List' : 'Item Master Directory',
      subtitle: itemReportSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handlePrint = () => {
    executePrint(buildItemsPrintHtml());
  };

  const handleDownloadPDF = () => {
    const isPriceList = viewMode === 'pricelist';
    printToPDF({
      title: isPriceList ? 'Item Price List' : 'Item Master Directory',
      subtitle: itemReportSubtitle,
      fileName: isPriceList ? 'Item_Price_List' : 'Item_Master_Directory',
      htmlContent: buildItemsPrintHtml(),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: viewMode === 'pricelist' ? 'Item Price List' : 'Item Master Directory',
      subtitle: itemReportSubtitle,
      settings,
      company,
      summaryLines: [
        `Total Items: ${filteredItems.length}`,
        `Low Stock Items: ${filteredItems.filter(isItemLowStock).length}`,
        '',
        ...filteredItems.slice(0, 15).map((item) => {
          const unitName = item.units?.name || '';
          return viewMode === 'pricelist'
            ? `- ${item.name} (${item.category}): Std ${curr} ${formatNumber(item.standard_price)}`
            : `- ${item.name} (${item.category}): ${formatQuantity(item.current_stock || 0, unitName)} ${unitName} | Avg ${curr} ${formatNumber(item.avg_cost)}`;
        }),
        ...(filteredItems.length > 15 ? [`... and ${filteredItems.length - 15} more items`] : []),
      ],
    });
  };

  const handleToggleLowStock = (nextState: boolean) => {
    setLowStockOnly(nextState);
    if (nextState) {
      setSearchParams({ filter: 'lowStock' });
    } else {
      searchParams.delete('filter');
      setSearchParams(searchParams);
    }
  };

  if (settings.itemPageUiStyle === 'workbench') {
    return (
      <ItemWorkbench
        items={items}
        filteredItems={filteredItems}
        categories={categories}
        loading={loading}
        recalculating={recalculating}
        search={search}
        onSearchChange={setSearch}
        categoryFilter={categoryFilter}
        onCategoryFilterChange={setCategoryFilter}
        lowStockOnly={lowStockOnly}
        onToggleLowStockOnly={handleToggleLowStock}
        lowStockCount={lowStockCount}
        isItemLowStock={isItemLowStock}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        onRecalculateAll={handleRecalculateAll}
        onCreateItem={() => navigate('/inventory/items/new')}
        onEditItem={(id) => navigate(`/inventory/items/edit/${id}`)}
        onExportExcel={handleExportExcel}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onEmailReport={handleEmailReport}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-background transition-colors overflow-hidden">
      {/* Fixed Header Section */}
      <div className="flex-none bg-background border-b border-border shadow-[var(--shadow-surface)] px-4 lg:px-6 py-3.5 z-30">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Left part: Search and Dropdown in 1 line, search being larger, dropdown being smaller */}
          <div className="flex-1 flex items-center gap-3 max-w-2xl">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input 
                type="text"
                placeholder={t('item.searchPlaceholder')}
                value={search || ''}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-card border border-border text-foreground pl-10 pr-4 py-2 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all rounded-lg"
              />
            </div>
            <div className="relative w-40 flex-shrink-0">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <select 
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full bg-card border border-border text-foreground pl-10 pr-8 py-2 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all uppercase appearance-none rounded-lg cursor-pointer"
              >
                {categories.map(cat => (
                  <option key={String(cat)} value={String(cat)}>{String(cat).toUpperCase()}</option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                const nextState = !lowStockOnly;
                setLowStockOnly(nextState);
                if (nextState) {
                  setSearchParams({ filter: 'lowStock' });
                } else {
                  searchParams.delete('filter');
                  setSearchParams(searchParams);
                }
              }}
              className={cn(
                "px-3 py-2 border text-[10px] font-bold uppercase tracking-wider rounded-lg transition-all flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap",
                lowStockOnly 
                  ? "bg-rose-500 text-white border-rose-600 shadow-xs" 
                  : "bg-card border-border text-muted-foreground hover:text-foreground hover:bg-muted/50"
              )}
              title="Filter low stock and reorder level items"
            >
              <AlertTriangle className={cn("w-3.5 h-3.5", lowStockOnly ? "text-white" : "text-rose-500")} />
              <span>{lowStockOnly ? t('item.lowStockFilter') : t('stock.lowStock')}</span>
              {lowStockCount > 0 && (
                <span className={cn(
                  "px-1.5 py-0.2 rounded-full text-[9px] font-bold tabular-nums",
                  lowStockOnly ? "bg-white text-rose-600" : "bg-rose-500/20 text-rose-600 dark:text-rose-400"
                )}>
                  {lowStockCount}
                </span>
              )}
            </button>
          </div>

          {/* Right part: View modes, Recalculate, Create Item */}
          <div className="flex flex-wrap items-center gap-3 flex-shrink-0">
            <div className="flex gap-3 mr-1">
              <button 
                onClick={() => setViewMode('master')}
                className={`text-xs uppercase tracking-wider pb-1 border-b-2 transition-all cursor-pointer whitespace-nowrap ${viewMode === 'master' ? 'border-primary text-foreground font-bold' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
              >
                {t('item.masterView')}
              </button>
              <button 
                onClick={() => setViewMode('pricelist')}
                className={`text-xs uppercase tracking-wider pb-1 border-b-2 transition-all cursor-pointer whitespace-nowrap ${viewMode === 'pricelist' ? 'border-primary text-foreground font-bold' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
              >
                {t('item.priceList')}
              </button>
            </div>
            <button 
              onClick={handleRecalculateAll}
              disabled={recalculating}
              className="px-3 py-1.5 rounded-lg border border-border bg-card text-[10px] font-bold uppercase tracking-wider hover:bg-muted transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {recalculating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
              {t('item.recalculateStats')}
            </button>
            <button 
              onClick={() => navigate('/inventory/items/new')}
              className="px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-wider hover:bg-primary/90 transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('item.createNewItem')}
            </button>
            <div className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider pl-1 tabular-nums whitespace-nowrap">
              {t('item.totalItems')}: {filteredItems.length}
            </div>
          </div>
        </div>
      </div>

      {/* Fixed spacer to prevent the "jump" when scrolling starts */}
      <div className="flex-none h-4 lg:h-6 bg-background z-20" />

      {/* Scrollable Content Section */}
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
        <div className="px-4 lg:px-6 pb-4 lg:pb-6">
          {lowStockOnly && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300 animate-fadeIn">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>
                  <strong>Low Stock Warning Filter:</strong> Showing {filteredItems.length} item{filteredItems.length !== 1 ? 's' : ''} at or below minimum reorder threshold.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLowStockOnly(false);
                  searchParams.delete('filter');
                  setSearchParams(searchParams);
                }}
                className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider bg-rose-500/20 hover:bg-rose-500/30 text-rose-800 dark:text-rose-200 px-2.5 py-1 rounded-md transition-colors"
              >
                <span>{t('item.showAllItems')}</span>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="bg-card border border-border rounded-xl overflow-hidden shadow-[var(--shadow-surface)]">
          {loading ? (
            <SkeletonLoader type="table" pageKey="inventory" isFullPage={false} />
          ) : filteredItems.length === 0 ? (
            <div className="text-center py-20">
              <Package className="w-12 h-12 text-border mx-auto mb-4" />
              <p className="text-xs text-muted-foreground uppercase tracking-wider">{t('item.noItemsFound')}</p>
            </div>
          ) : viewMode === 'master' ? (
            <>
              {/* Mobile View: Cards */}
              <div className="block md:hidden divide-y divide-border/50">
                {filteredItems.map(item => (
                  <div key={item.id} className="p-4 space-y-3 hover:bg-muted/30 transition-colors cursor-pointer group" onClick={() => navigate(`/inventory/items/edit/${item.id}`)}>
                    <div className="flex justify-between items-start">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-muted/60 border border-border">
                          <Package className="w-4 h-4 text-muted-foreground" />
                        </div>
                        <div>
                          <p className="text-xs text-foreground font-bold uppercase tracking-wide">{item.name}</p>
                          <span className="text-[9px] text-muted-foreground uppercase tracking-wider px-1.5 py-0.5 rounded bg-muted border border-border inline-block mt-0.5">
                            {item.category}
                          </span>
                        </div>
                      </div>
                      <Edit2 className="w-3.5 h-3.5 text-muted-foreground" />
                    </div>
                    <div className="flex justify-between items-end">
                      <div className="space-y-1 tabular-nums">
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{t('item.partNo')}: {item.part_no || '---'}</p>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{t('item.openingQty')}: {formatQuantity(item.opening_qty || 0, item.units?.name)} @ {curr} {formatNumber(item.opening_rate)}</p>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{t('item.avgCost')}: {curr} {formatNumber(item.avg_cost)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{t('item.currentStock')}</p>
                        <div className="flex items-center justify-end gap-1.5 mt-0.5">
                          {isItemLowStock(item) && (
                            <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 border border-rose-500/20">
                              Low
                            </span>
                          )}
                          <p className={cn(
                            "text-sm font-bold tabular-nums",
                            item.current_stock > 0 ? (isItemLowStock(item) ? "text-amber-600 dark:text-amber-400" : "text-emerald-500") : "text-rose-500"
                          )}>
                            {formatQuantity(item.current_stock || 0, item.units?.name)} <span className="text-[10px] uppercase">{item.units?.name}</span>
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop View: Table */}
              <div className="hidden md:block overflow-auto max-h-[calc(100vh-12rem)]">
                <table className="w-full text-left border-separate border-spacing-0 min-w-[800px] table-fixed">
                  <thead className="sticky top-0 z-30">
                    <tr className="shadow-xs">
                      <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold border-b border-border align-middle w-[25%]">{t('item.name')}</th>
                      <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold border-b border-border align-middle w-[12%]">{t('item.category')}</th>
                      <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold border-b border-border align-middle w-[12%]">{t('item.partNo')}</th>
                      <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold border-b border-border align-middle w-[8%]">{t('item.unit')}</th>
                      <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold text-right border-b border-border align-middle w-[10%]">{t('item.openingQty')}</th>
                      <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold text-right border-b border-border align-middle w-[10%]">{t('item.openingRate')}</th>
                      <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold text-right border-b border-border align-middle w-[12%]">{t('item.currentStock')}</th>
                      <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold text-right border-b border-border align-middle w-[10%]">{t('item.avgCost')}</th>
                      <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-right w-[5%] border-b border-border align-middle"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {filteredItems.map(item => (
                      <tr key={item.id} className="group hover:bg-muted/40 transition-colors">
                        <td className="px-5 py-3.5 align-middle">
                          <div className="flex items-center gap-3">
                            <div className="p-2 rounded-lg bg-muted/60 border border-border group-hover:border-primary/40 transition-colors">
                              <Package className="w-4 h-4 text-muted-foreground group-hover:text-foreground" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs text-foreground font-semibold uppercase tracking-wide truncate">{item.name}</p>
                              {item.barcode && <p className="text-[10px] text-muted-foreground mt-0.5 tabular-nums">SKU: {item.barcode}</p>}
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 align-middle">
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider px-2 py-0.5 rounded bg-muted border border-border inline-block">
                            {item.category}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-muted-foreground tabular-nums align-middle">
                          {item.part_no || '---'}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-muted-foreground uppercase align-middle">
                          {item.units?.name}
                        </td>
                        <td className="px-5 py-3.5 text-right text-xs text-muted-foreground tabular-nums align-middle">
                          {formatQuantity(item.opening_qty || 0, item.units?.name)}
                        </td>
                        <td className="px-5 py-3.5 text-right text-xs text-muted-foreground tabular-nums align-middle">
                          {curr} {formatNumber(item.opening_rate)}
                        </td>
                        <td className="px-5 py-3.5 text-right align-middle">
                          <div className="flex items-center justify-end gap-1.5">
                            {isItemLowStock(item) && (
                              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 border border-rose-500/20">
                                Low
                              </span>
                            )}
                            <p className={cn(
                              "text-xs font-bold tabular-nums",
                              item.current_stock > 0 ? (isItemLowStock(item) ? "text-amber-600 dark:text-amber-400" : "text-emerald-500") : "text-rose-500"
                            )}>
                              {formatQuantity(item.current_stock || 0, item.units?.name)}
                            </p>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right text-xs text-muted-foreground tabular-nums align-middle">
                          {curr} {formatNumber(item.avg_cost)}
                        </td>
                        <td className="px-5 py-3.5 text-right align-middle">
                          <button 
                            onClick={() => navigate(`/inventory/items/edit/${item.id}`)}
                            className="p-2 rounded-lg bg-card border border-border text-muted-foreground hover:text-foreground hover:border-primary/40 transition-all opacity-0 group-hover:opacity-100 cursor-pointer"
                            title={t('item.edit')}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              {/* Mobile View: Price List Cards */}
              <div className="block md:hidden divide-y divide-border/50">
                {filteredItems.map(item => (
                  <div
                    key={item.id}
                    onClick={() => navigate(`/inventory/items/edit/${item.id}`)}
                    className="p-4 space-y-3 hover:bg-muted/30 transition-colors cursor-pointer"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-foreground font-bold uppercase tracking-wide truncate">{item.name}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="text-[9px] text-muted-foreground uppercase tracking-wider px-1.5 py-0.5 rounded bg-muted border border-border inline-block">
                            {item.category}
                          </span>
                          <span className="text-[10px] text-muted-foreground tabular-nums">
                            SKU: {item.barcode || '---'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/inventory/items/edit/${item.id}`);
                        }}
                        className="text-primary text-[10px] uppercase font-bold hover:underline shrink-0 cursor-pointer"
                      >
                        {t('common.update')}
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/50 tabular-nums">
                      <div>
                        <p className="text-[9px] text-muted-foreground uppercase tracking-wider">{t('item.standardPrice')}</p>
                        <p className="text-xs font-semibold text-foreground mt-0.5">{curr} {formatNumber(item.standard_price)}</p>
                      </div>
                      <div>
                        <p className="text-[9px] text-muted-foreground uppercase tracking-wider">{t('item.wholesalePrice')}</p>
                        <p className="text-xs font-semibold text-blue-500 mt-0.5">
                          {getOptionalPrice(item.wholesale_price ?? item.wholesalePrice) !== null
                            ? `${curr} ${formatNumber(getOptionalPrice(item.wholesale_price ?? item.wholesalePrice))}`
                            : '—'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[9px] text-muted-foreground uppercase tracking-wider">{t('item.retailPrice')}</p>
                        <p className="text-xs font-semibold text-emerald-500 mt-0.5">
                          {getOptionalPrice(item.retail_price ?? item.retailPrice) !== null
                            ? `${curr} ${formatNumber(getOptionalPrice(item.retail_price ?? item.retailPrice))}`
                            : '—'}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop View: Price List Table */}
              <div className="hidden md:block overflow-auto max-h-[calc(100vh-12rem)]">
              <table className="w-full text-left border-separate border-spacing-0 min-w-[800px]">
                <thead className="sticky top-0 z-30">
                  <tr className="shadow-xs">
                    <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold border-b border-border align-middle">{t('item.name')}</th>
                    <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold border-b border-border align-middle">{t('item.category')}</th>
                    <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold text-right border-b border-border align-middle">{t('item.standardPrice')}</th>
                    <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold text-right border-b border-border align-middle">{t('item.wholesalePrice')}</th>
                    <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-[10px] text-muted-foreground uppercase tracking-wider font-semibold text-right border-b border-border align-middle">{t('item.retailPrice')}</th>
                    <th className="bg-muted/80 backdrop-blur-sm px-5 py-3.5 text-right w-20 border-b border-border align-middle"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filteredItems.map(item => (
                    <tr key={item.id} className="group hover:bg-muted/40 transition-colors">
                      <td className="px-5 py-3.5 align-middle">
                        <p className="text-xs text-foreground font-semibold uppercase tracking-wide">{item.name}</p>
                        <p className="text-[10px] text-muted-foreground mt-0.5 tabular-nums">SKU: {item.barcode || '---'}</p>
                      </td>
                      <td className="px-5 py-3.5 align-middle">
                        <span className="text-[10px] text-muted-foreground uppercase tracking-wider px-2 py-0.5 rounded bg-muted border border-border inline-block">
                          {item.category}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right text-xs tabular-nums align-middle">
                        {curr} {formatNumber(item.standard_price)}
                      </td>
                      <td className="px-5 py-3.5 text-right text-xs tabular-nums text-blue-500 align-middle">
                        {getOptionalPrice(item.wholesale_price ?? item.wholesalePrice) !== null
                          ? `${curr} ${formatNumber(getOptionalPrice(item.wholesale_price ?? item.wholesalePrice))}`
                          : '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right text-xs tabular-nums text-emerald-500 align-middle">
                        {getOptionalPrice(item.retail_price ?? item.retailPrice) !== null
                          ? `${curr} ${formatNumber(getOptionalPrice(item.retail_price ?? item.retailPrice))}`
                          : '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right align-middle">
                        <button
                          onClick={() => navigate(`/inventory/items/edit/${item.id}`)}
                          className="text-primary text-xs uppercase font-bold hover:underline cursor-pointer"
                        >
                          {t('common.update')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      </div>
    </div>
  </div>
);
}
