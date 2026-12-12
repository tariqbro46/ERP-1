import React, { useState, useEffect, useMemo } from 'react';
import { 
  Package, 
  TrendingUp, 
  AlertTriangle, 
  Search, 
  Filter, 
  LayoutGrid, 
  List as ListIcon, 
  ChevronRight,
  Printer,
  ShoppingCart,
  CheckCircle2,
  XCircle,
  AlertCircle
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { EditableHeader } from './EditableHeader';
import { formatCurrency, formatNumber, formatQuantity, cn } from '../lib/utils';
import { printUtils, buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import {
  InventoryOverviewWorkbench,
  InventorySortOrder,
  InventoryStatusFilter,
} from './inventory/InventoryOverviewWorkbench';

export function InventoryOverview() {
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isWorkbenchMode = settings.inventoryOverviewPageUiStyle !== 'classic';

  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showLowStockOnly, setShowLowStockOnly] = useState(() => searchParams.get('filter') === 'lowStock');
  const [statusFilter, setStatusFilter] = useState<InventoryStatusFilter>(() =>
    searchParams.get('filter') === 'lowStock' ? 'lowStock' : 'all'
  );
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<InventorySortOrder>('default');

  useEffect(() => {
    fetchInventory(false);
  }, [user?.companyId]);

  useEffect(() => {
    if (searchParams.get('filter') === 'lowStock') {
      setShowLowStockOnly(true);
      setStatusFilter('lowStock');
    }
  }, [searchParams]);

  async function fetchInventory(forceRefresh = false) {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const data = await erpService.getItems(user.companyId, forceRefresh);
      setItems(data || []);
    } catch (err) {
      console.error('Error fetching inventory:', err);
    } finally {
      setLoading(false);
    }
  }

  // Threshold calculation utility
  const getItemThreshold = (item: any): number => {
    return Number(item.low_stock_threshold ?? item.reorder_level ?? 0);
  };

  const isItemLowStock = (item: any): boolean => {
    const threshold = getItemThreshold(item);
    const stock = Number(item.current_stock || 0);
    return threshold > 0 ? stock <= threshold : stock <= 0;
  };

  const lowStockItems = useMemo(() => {
    return items.filter(isItemLowStock);
  }, [items]);

  const outOfStockItems = useMemo(() => {
    return items.filter(item => Number(item.current_stock || 0) <= 0);
  }, [items]);

  const totalStockValue = useMemo(() => {
    return items.reduce((sum, item) => sum + ((Number(item.current_stock) || 0) * (Number(item.avg_cost) || 0)), 0);
  }, [items]);

  const categories = useMemo(() => {
    return Array.from(new Set(items.map((i) => i.category).filter(Boolean))).sort((a, b) =>
      String(a).localeCompare(String(b))
    );
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter(item => {
      const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.category || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.part_no || '').toLowerCase().includes(searchTerm.toLowerCase());
      
      if (!matchesSearch) return false;
      if (showLowStockOnly) return isItemLowStock(item);
      return true;
    });
  }, [items, searchTerm, showLowStockOnly]);

  const workbenchFilteredItems = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const list = items.filter((item) => {
      const matchesSearch =
        !query ||
        String(item.name || '').toLowerCase().includes(query) ||
        String(item.category || '').toLowerCase().includes(query) ||
        String(item.part_no || '').toLowerCase().includes(query);
      if (!matchesSearch) return false;
      if (categoryFilter !== 'all' && (item.category || '') !== categoryFilter) return false;
      if (statusFilter === 'lowStock') return isItemLowStock(item);
      if (statusFilter === 'outOfStock') return Number(item.current_stock || 0) <= 0;
      return true;
    });

    if (sortOrder === 'az') {
      return [...list].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    }
    if (sortOrder === 'stock_asc') {
      return [...list].sort((a, b) => (Number(a.current_stock) || 0) - (Number(b.current_stock) || 0));
    }
    if (sortOrder === 'value_desc') {
      return [...list].sort(
        (a, b) =>
          (Number(b.current_stock) || 0) * (Number(b.avg_cost) || 0) -
          (Number(a.current_stock) || 0) * (Number(a.avg_cost) || 0)
      );
    }
    return list;
  }, [items, searchTerm, categoryFilter, statusFilter, sortOrder]);

  const handleWorkbenchStatusChange = (nextStatus: InventoryStatusFilter) => {
    setStatusFilter(nextStatus);
    setShowLowStockOnly(nextStatus === 'lowStock');
    if (nextStatus === 'lowStock') {
      setSearchParams({ filter: 'lowStock' });
    } else {
      setSearchParams({});
    }
  };

  const handleResetWorkbenchFilters = () => {
    setSearchTerm('');
    setCategoryFilter('all');
    setSortOrder('default');
    handleWorkbenchStatusChange('all');
  };

  const handleToggleLowStock = () => {
    const nextVal = !showLowStockOnly;
    setShowLowStockOnly(nextVal);
    setStatusFilter(nextVal ? 'lowStock' : 'all');
    if (nextVal) {
      setSearchParams({ filter: 'lowStock' });
    } else {
      setSearchParams({});
    }
  };

  const handlePrintReorderList = () => {
    if (isWorkbenchMode) {
      const reorderMeta = buildOverviewExportMeta(lowStockItems, t('invOverviewWb.printReorderList'));
      executePrint(
        buildReportPrintHtml({
          title: reorderMeta.title,
          subtitle: reorderMeta.subtitle,
          settings,
          company,
          sections: [
            {
              columns: reorderMeta.columns,
              rows: reorderMeta.rows.map((r) => ({ cells: r.cells })),
            },
          ],
        })
      );
      return;
    }
    printUtils.printElement('inventory-reorder-report', t('invOv.printReorderTitle'), settings);
  };

  const buildOverviewExportMeta = (sourceItems = workbenchFilteredItems, customTitle?: string) => {
    const title = customTitle || t('invOverviewWb.title');
    const subtitle = t('invOverviewWb.filteredCount', { count: sourceItems.length });
    return {
      title,
      subtitle,
      fileName: 'Inventory_Overview_Report',
      sheetName: 'InventoryOverview',
      columns: [
        { label: '#', align: 'center' as const, width: '6%' },
        { label: t('invOverviewWb.colItemName'), align: 'left' as const, width: '24%' },
        { label: t('invOverviewWb.colCategory'), align: 'left' as const, width: '14%' },
        { label: t('invOverviewWb.colStatus'), align: 'center' as const, width: '14%' },
        { label: t('invOverviewWb.colCurrentStock'), align: 'right' as const, width: '12%' },
        { label: t('invOverviewWb.colMinThreshold'), align: 'right' as const, width: '10%' },
        { label: t('invOverviewWb.colAvgCost'), align: 'right' as const, width: '10%' },
        { label: t('invOverviewWb.colTotalValue'), align: 'right' as const, width: '10%' },
      ],
      rows: sourceItems.map((item, idx) => {
        const threshold = getItemThreshold(item);
        const isOut = Number(item.current_stock || 0) <= 0;
        const isLow = isItemLowStock(item);
        const unitLabel = item.unit_name || item.unit || 'Pcs';
        const statusLabel = isOut
          ? t('invOverviewWb.statusOutOfStock')
          : isLow
            ? t('invOverviewWb.statusLowStock')
            : t('invOverviewWb.statusInStock');
        const stockFormatted = `${formatQuantity(item.current_stock || 0, unitLabel)} ${unitLabel}`;
        const thresholdFormatted = threshold > 0 ? `${formatQuantity(threshold, unitLabel)} ${unitLabel}` : '—';
        const rowVal = (Number(item.current_stock) || 0) * (Number(item.avg_cost) || 0);
        return {
          cells: [
            String(idx + 1),
            String(item.name || ''),
            String(item.category || '—'),
            statusLabel,
            stockFormatted,
            thresholdFormatted,
            formatCurrency(item.avg_cost || 0),
            formatCurrency(rowVal),
          ],
          excelRow: {
            '#': idx + 1,
            [t('invOverviewWb.colItemName')]: item.name || '',
            [t('invOverviewWb.colCategory')]: item.category || '',
            [t('invOverviewWb.colStatus')]: statusLabel,
            [t('invOverviewWb.colCurrentStock')]: stockFormatted,
            [t('invOverviewWb.colMinThreshold')]: thresholdFormatted,
            [t('invOverviewWb.colAvgCost')]: Number(item.avg_cost) || 0,
            [t('invOverviewWb.colTotalValue')]: rowVal,
          },
        };
      }),
    };
  };

  const buildOverviewPrintHtml = () => {
    const meta = buildOverviewExportMeta();
    return buildReportPrintHtml({
      title: meta.title,
      subtitle: meta.subtitle,
      settings,
      company,
      sections: [
        {
          columns: meta.columns,
          rows: meta.rows.map((r) => ({ cells: r.cells })),
        },
      ],
    });
  };

  const handlePrint = () => {
    executePrint(buildOverviewPrintHtml());
  };

  const handleDownloadPDF = () => {
    const meta = buildOverviewExportMeta();
    printToPDF({
      title: meta.title,
      subtitle: meta.subtitle,
      fileName: meta.fileName,
      htmlContent: buildOverviewPrintHtml(),
      settings,
      company,
    });
  };

  const handleExportExcel = () => {
    const meta = buildOverviewExportMeta();
    exportStructuredExcel({
      fileName: meta.fileName,
      sheetName: meta.sheetName,
      title: meta.title,
      subtitle: meta.subtitle,
      headers: meta.columns.map((c) => c.label),
      rows: meta.rows.map((r) => r.excelRow),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const meta = buildOverviewExportMeta();
    shareReportViaEmail({
      title: meta.title,
      subtitle: meta.subtitle,
      settings,
      company,
      summaryLines: [
        t('alterWb.emailTotalRows', { count: meta.rows.length }),
        '',
        ...meta.rows.slice(0, 15).map((r) => `- ${r.cells.slice(1).join(' | ')}`),
        ...(meta.rows.length > 15 ? [t('alterWb.emailMoreRows', { count: meta.rows.length - 15 })] : []),
      ],
    });
  };

  if (isWorkbenchMode) {
    return (
      <InventoryOverviewWorkbench
        items={items}
        filteredItems={workbenchFilteredItems}
        lowStockItems={lowStockItems}
        outOfStockItems={outOfStockItems}
        categories={categories}
        totalStockValue={totalStockValue}
        loading={loading}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        statusFilter={statusFilter}
        onStatusFilterChange={handleWorkbenchStatusChange}
        categoryFilter={categoryFilter}
        onCategoryFilterChange={setCategoryFilter}
        sortOrder={sortOrder}
        onSortOrderChange={setSortOrder}
        onAddItem={() => navigate('/inventory/items/new')}
        onEditItem={(item) => navigate(`/inventory/items/edit/${item.id}`)}
        onOrderItem={(item) => navigate(`/vouchers/new?vType=Purchase&itemId=${item.id}`)}
        onRefresh={() => fetchInventory(true)}
        onResetFilters={handleResetWorkbenchFilters}
        onPrint={handlePrint}
        onPrintReorderList={handlePrintReorderList}
        onDownloadPDF={handleDownloadPDF}
        onExportExcel={handleExportExcel}
        onEmailReport={handleEmailReport}
      />
    );
  }

  if (loading) {
    return <SkeletonLoader type="cards" />;
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background font-mono transition-colors">
      {/* Permanent Fixed Header Area */}
      <div className="flex-none p-4 lg:p-6 pb-3 space-y-4 border-b border-border bg-background z-20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <EditableHeader 
            pageId="inventory_overview"
            defaultTitle={t('invOverviewWb.title')} 
            defaultSubtitle={t('invOv.defaultSubtitle')}
          />
          <div className="flex items-center gap-2 shrink-0">
            {lowStockItems.length > 0 && (
              <button 
                onClick={handlePrintReorderList}
                className="px-3 py-2 border border-rose-500/30 text-rose-600 bg-rose-500/10 text-[10px] font-bold uppercase tracking-widest hover:bg-rose-500/20 transition-all flex items-center gap-1.5"
                title={t('invOverviewWb.printReorderList')}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('invOverviewWb.printReorderList')}</span>
              </button>
            )}
            <button 
              onClick={() => navigate('/inventory/items/new')}
              className="px-4 py-2 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:opacity-90 transition-all flex items-center gap-2 shadow-sm"
            >
              {t('invOverviewWb.addItem')}
            </button>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-card border border-border p-4 space-y-1 rounded-sm shadow-xs">
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest">{t('invOverviewWb.totalStockValue')}</p>
            <h2 className="text-xl lg:text-2xl font-bold text-foreground">{formatCurrency(totalStockValue)}</h2>
            <div className="flex items-center gap-1 text-[10px] text-emerald-500">
              <TrendingUp className="w-3 h-3" />
              <span>{t('invOverviewWb.acrossItems', { count: items.length })}</span>
            </div>
          </div>

          {/* Interactive Low Stock Alert Card */}
          <div 
            onClick={handleToggleLowStock}
            className={cn(
              "p-4 space-y-1 rounded-sm border cursor-pointer transition-all relative overflow-hidden shadow-xs",
              showLowStockOnly 
                ? "bg-rose-500/15 border-rose-500 ring-2 ring-rose-500/20" 
                : "bg-card border-border hover:border-rose-500/50 hover:bg-rose-500/5"
            )}
          >
            <div className="flex justify-between items-start">
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-bold">{t('invOverviewWb.lowStockAlerts')}</p>
              {lowStockItems.length > 0 && (
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500"></span>
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-2">
              <h2 className={cn("text-xl lg:text-2xl font-bold", lowStockItems.length > 0 ? "text-rose-600" : "text-foreground")}>
                {lowStockItems.length}
              </h2>
              {outOfStockItems.length > 0 && (
                <span className="text-[10px] font-bold text-rose-600 uppercase bg-rose-500/10 px-1.5 py-0.5 rounded">
                  {t('invOv.outOfStockBadge', { count: outOfStockItems.length })}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 text-[10px] text-rose-500">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span className="truncate">{showLowStockOnly ? t('invOverviewWb.clickToShowAll') : t('invOverviewWb.clickToFilterLow')}</span>
            </div>
          </div>

          <div className="bg-card border border-border p-4 space-y-1 rounded-sm shadow-xs">
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest">{t('invOverviewWb.totalCategories')}</p>
            <h2 className="text-xl lg:text-2xl font-bold text-foreground">
              {new Set(items.map(i => i.category).filter(Boolean)).size}
            </h2>
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <Package className="w-3 h-3" />
              <span>{t('invOverviewWb.organizedGroups')}</span>
            </div>
          </div>
        </div>

        {/* Filters, Search & Mode Bar */}
        <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 bg-muted/40 p-3 border border-border rounded-sm">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input 
              type="text"
              placeholder={t('invOverviewWb.searchPlaceholder')}
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full bg-background border border-border pl-10 pr-4 py-2 text-xs outline-none focus:border-foreground transition-colors"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Filter Toggle Buttons */}
            <div className="flex items-center border border-border rounded-xs overflow-hidden bg-background">
              <button
                type="button"
                onClick={() => { setShowLowStockOnly(false); setSearchParams({}); }}
                className={cn(
                  "px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors",
                  !showLowStockOnly ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted"
                )}
              >
                {t('invOv.allItemsCount', { count: items.length })}
              </button>
              <button
                type="button"
                onClick={() => { setShowLowStockOnly(true); setSearchParams({ filter: 'lowStock' }); }}
                className={cn(
                  "px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5",
                  showLowStockOnly 
                    ? "bg-rose-600 text-white font-black" 
                    : lowStockItems.length > 0 
                      ? "text-rose-600 hover:bg-rose-500/10 font-bold" 
                      : "text-muted-foreground hover:bg-muted"
                )}
              >
                <AlertTriangle className="w-3 h-3" />
                <span>{t('invOv.lowStockCount', { count: lowStockItems.length })}</span>
              </button>
            </div>

            {/* Grid / List toggle */}
            <div className="flex border border-border rounded-xs overflow-hidden bg-background">
              <button 
                onClick={() => setViewMode('grid')}
                className={cn("p-1.5", viewMode === 'grid' ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted')}
                title={t('invOv.gridView')}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button 
                onClick={() => setViewMode('list')}
                className={cn("p-1.5", viewMode === 'list' ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted')}
                title={t('invOv.tableView')}
              >
                <ListIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Low Stock Active Warning Alert Banner */}
        {showLowStockOnly && (
          <div className="flex items-center justify-between gap-3 p-3 bg-rose-500/10 border border-rose-500/30 rounded-sm text-rose-700 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span className="text-xs font-bold">
                {t('invOverviewWb.lowStockBanner', { count: filteredItems.length })}
              </span>
            </div>
            <button
              onClick={() => { setShowLowStockOnly(false); setSearchParams({}); }}
              className="text-[10px] font-bold uppercase tracking-widest text-rose-600 underline hover:text-rose-700 shrink-0"
            >
              {t('invOv.resetToAll')}
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Data Section with Sticky Table Header */}
      <div className="flex-1 overflow-y-auto p-4 lg:p-6" id="inventory-reorder-report">
        {viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredItems.map(item => {
              const threshold = getItemThreshold(item);
              const isLow = isItemLowStock(item);
              const isOutOfStock = Number(item.current_stock || 0) <= 0;
              const deficit = Math.max(0, threshold - Number(item.current_stock || 0));

              return (
                <div 
                  key={item.id}
                  className={cn(
                    "bg-card border p-4 space-y-3 transition-all rounded-sm relative flex flex-col justify-between group",
                    isOutOfStock 
                      ? "border-rose-500/60 bg-rose-500/[0.03] shadow-xs" 
                      : isLow 
                        ? "border-amber-500/60 bg-amber-500/[0.03] shadow-xs" 
                        : "border-border hover:border-foreground/30"
                  )}
                >
                  <div className="space-y-3">
                    <div className="flex justify-between items-start gap-2">
                      <div className="p-2.5 bg-foreground/5 rounded-md group-hover:bg-foreground/10 transition-colors shrink-0">
                        <Package className="w-4 h-4 text-muted-foreground" />
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {isOutOfStock ? (
                          <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded bg-rose-600 text-white flex items-center gap-1 shadow-xs">
                            <XCircle className="w-3 h-3" /> {t('invOverviewWb.statusOutOfStock')}
                          </span>
                        ) : isLow ? (
                          <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded bg-amber-500 text-slate-950 flex items-center gap-1 shadow-xs">
                            <AlertTriangle className="w-3 h-3" /> {t('invOverviewWb.statusLowStock')}
                          </span>
                        ) : (
                          <span className="text-[9px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> {t('invOverviewWb.statusInStock')}
                          </span>
                        )}
                        {threshold > 0 && (
                          <span className="text-[9px] font-bold text-muted-foreground">
                            {t('invOv.minAlert')}: {formatQuantity(threshold, item.unit_name || item.unit)} {item.unit_name || item.unit || 'pcs'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div onClick={() => navigate(`/inventory/items/edit/${item.id}`)} className="cursor-pointer">
                      <h3 className="font-bold text-sm text-foreground uppercase tracking-tight group-hover:text-primary transition-colors">
                        {item.name}
                      </h3>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-0.5">
                        {item.category || t('invOv.uncategorized')} {item.part_no ? `• ${t('invOverviewWb.partPrefix')}: ${item.part_no}` : ''}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-3 border-t border-border/60">
                      <div>
                        <p className="text-[9px] text-muted-foreground uppercase tracking-widest">{t('invOverviewWb.colCurrentStock')}</p>
                        <p className={cn(
                          "text-sm font-bold",
                          isOutOfStock ? "text-rose-600 font-black" : isLow ? "text-amber-600 font-black" : "text-foreground"
                        )}>
                          {formatQuantity(item.current_stock || 0, item.unit_name || item.unit)} <span className="text-[10px] font-normal text-muted-foreground">{item.unit_name || item.unit || 'pcs'}</span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[9px] text-muted-foreground uppercase tracking-widest">{t('invOverviewWb.colAvgCost')}</p>
                        <p className="text-sm font-bold text-foreground">{formatCurrency(item.avg_cost || 0)}</p>
                      </div>
                    </div>

                    {isLow && deficit > 0 && (
                      <div className="p-2 bg-rose-500/10 border border-rose-500/20 rounded-xs flex items-center justify-between text-[10px]">
                        <span className="text-rose-600 font-bold uppercase tracking-wider">{t('invOv.reorderDeficit')}</span>
                        <span className="font-black text-rose-600">
                          {formatQuantity(deficit, item.unit_name || item.unit)} {item.unit_name || item.unit || 'pcs'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 flex items-center gap-2">
                    <button
                      onClick={() => navigate(`/inventory/items/edit/${item.id}`)}
                      className="flex-1 py-1.5 text-[10px] font-bold uppercase tracking-wider border border-border hover:bg-muted transition-colors rounded-xs text-center"
                    >
                      {t('invOv.editDetails')}
                    </button>
                    {isLow && (
                      <button
                        onClick={() => navigate(`/vouchers/new?vType=Purchase&itemId=${item.id}`)}
                        className="py-1.5 px-3 bg-foreground text-background text-[10px] font-bold uppercase tracking-wider hover:opacity-90 transition-opacity rounded-xs flex items-center gap-1"
                        title={t('invOverviewWb.orderItemTooltip')}
                      >
                        <ShoppingCart className="w-3 h-3" />
                        <span>{t('invOverviewWb.orderBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs border-b border-border shadow-xs">
                  <tr>
                    <th className="p-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{t('invOverviewWb.colItemName')}</th>
                    <th className="p-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{t('invOverviewWb.colCategory')}</th>
                    <th className="p-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{t('invOverviewWb.colStatus')}</th>
                    <th className="p-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-right">{t('invOverviewWb.colCurrentStock')}</th>
                    <th className="p-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-right">{t('invOverviewWb.colMinThreshold')}</th>
                    <th className="p-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-right">{t('invOverviewWb.colDeficit')}</th>
                    <th className="p-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-right">{t('invOverviewWb.colAvgCost')}</th>
                    <th className="p-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-right">{t('invOverviewWb.colTotalValue')}</th>
                    <th className="p-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground text-center">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredItems.map(item => {
                    const threshold = getItemThreshold(item);
                    const isLow = isItemLowStock(item);
                    const isOutOfStock = Number(item.current_stock || 0) <= 0;
                    const deficit = Math.max(0, threshold - Number(item.current_stock || 0));

                    return (
                      <tr 
                        key={item.id}
                        className={cn(
                          "hover:bg-muted/50 transition-colors group",
                          isOutOfStock ? "bg-rose-500/[0.04]" : isLow ? "bg-amber-500/[0.03]" : ""
                        )}
                      >
                        <td className="p-3">
                          <div className="flex items-center gap-2.5">
                            <Package className="w-4 h-4 text-muted-foreground shrink-0" />
                            <div>
                              <span 
                                onClick={() => navigate(`/inventory/items/edit/${item.id}`)}
                                className="text-xs font-bold text-foreground uppercase tracking-tight hover:underline cursor-pointer"
                              >
                                {item.name}
                              </span>
                              {item.part_no && (
                                <p className="text-[9px] text-muted-foreground">{t('invOverviewWb.partPrefix')}: {item.part_no}</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-3">
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">{item.category || '-'}</span>
                        </td>
                        <td className="p-3">
                          {isOutOfStock ? (
                            <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-rose-600 text-white">
                              <XCircle className="w-3 h-3" /> {t('invOverviewWb.statusOutOfStock')}
                            </span>
                          ) : isLow ? (
                            <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500 text-slate-950">
                              <AlertTriangle className="w-3 h-3" /> {t('invOverviewWb.statusLowStock')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600">
                              <CheckCircle2 className="w-3 h-3" /> {t('invOverviewWb.statusInStock')}
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex flex-col items-end">
                            <span className={cn(
                              "text-xs font-bold",
                              isOutOfStock ? "text-rose-600 font-black" : isLow ? "text-amber-600 font-black" : "text-foreground"
                            )}>
                              {formatQuantity(item.current_stock || 0, item.unit_name || item.unit)}
                            </span>
                            <span className="text-[9px] text-muted-foreground">{item.unit_name || item.unit || 'pcs'}</span>
                          </div>
                        </td>
                        <td className="p-3 text-right">
                          <span className="text-xs font-mono text-muted-foreground">
                            {threshold > 0 ? formatQuantity(threshold, item.unit_name || item.unit) : '-'}
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          {deficit > 0 ? (
                            <span className="text-xs font-black text-rose-600 font-mono">
                              +{formatQuantity(deficit, item.unit_name || item.unit)}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono text-xs text-foreground">
                          {formatCurrency(item.avg_cost || 0)}
                        </td>
                        <td className="p-3 text-right font-mono text-xs font-bold text-foreground">
                          {formatCurrency((Number(item.current_stock) || 0) * (Number(item.avg_cost) || 0))}
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {isLow && (
                              <button
                                onClick={() => navigate(`/vouchers/new?vType=Purchase&itemId=${item.id}`)}
                                className="p-1.5 bg-foreground text-background rounded hover:opacity-80 transition-opacity"
                                title={t('invOverviewWb.orderItemTooltip')}
                              >
                                <ShoppingCart className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => navigate(`/inventory/items/edit/${item.id}`)}
                              className="p-1.5 hover:bg-muted text-muted-foreground hover:text-foreground rounded transition-colors"
                              title={t('invOv.editItemTooltip')}
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {filteredItems.length === 0 && (
          <div className="py-20 text-center border border-dashed border-border rounded-sm text-muted-foreground uppercase text-[10px] tracking-widest space-y-2">
            <AlertCircle className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
            <p>{t('invOv.noMatchingItems')}</p>
            {showLowStockOnly && (
              <button
                onClick={() => { setShowLowStockOnly(false); setSearchParams({}); }}
                className="mt-2 text-primary underline text-xs font-bold"
              >
                {t('invOv.viewAllItems')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

