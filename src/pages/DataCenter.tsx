import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FileJson,
  FileText,
  Loader2,
  Shield,
  Table,
  Trash2,
} from 'lucide-react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { cn, formatNumber } from '../lib/utils';
import { DateInput } from '../components/DateInput';
import { EnterpriseModal } from '../components/ui/EnterpriseModal';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import {
  DataCenterConfigModal,
  DataCenterUiConfig,
  DEFAULT_DATA_CENTER_CONFIG,
} from '../components/datacenter/DataCenterConfigModal';
import {
  DataCenterActivityItem,
  DataCenterCategory,
  DataCenterDatasetItem,
  DataCenterWorkbench,
} from '../components/datacenter/DataCenterWorkbench';

export default function DataCenter() {
  const { user, company } = useAuth();
  const { showNotification } = useNotification();
  const { t } = useLanguage();
  const settings = useSettings();
  const isWorkbenchMode = settings.dataCenterPageUiStyle === 'workbench';

  const [exporting, setExporting] = useState<string | null>(null);
  const [cacheRevision, setCacheRevision] = useState(0);

  // Initialize date range with current month
  const todayStr = new Date().toISOString().split('T')[0];
  const firstDayOfMonthStr = `${todayStr.slice(0, 7)}-01`;
  const [fromDate, setFromDate] = useState<string>(firstDayOfMonthStr);
  const [toDate, setToDate] = useState<string>(todayStr);
  const [activePreset, setActivePreset] = useState<string>('this_month');

  // Workbench filters
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<DataCenterCategory | 'All'>('All');
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const clearConfirmBtnRef = useRef<HTMLButtonElement>(null);

  const historyStorageKey = `dc_export_history_${user?.companyId || 'default'}`;
  const configStorageKey = `dc_wb_cfg_${user?.companyId || 'default'}`;

  const [recentActivities, setRecentActivities] = useState<DataCenterActivityItem[]>(() => {
    try {
      const saved = localStorage.getItem(
        `dc_export_history_${user?.companyId || 'default'}`
      );
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(historyStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        setRecentActivities(Array.isArray(parsed) ? parsed : []);
      } else {
        setRecentActivities([]);
      }
    } catch {
      setRecentActivities([]);
    }
  }, [historyStorageKey]);

  const [uiConfig, setUiConfig] = useState<DataCenterUiConfig>(() => {
    try {
      const saved = localStorage.getItem(`dc_wb_cfg_${user?.companyId || 'default'}`);
      return saved
        ? { ...DEFAULT_DATA_CENTER_CONFIG, ...JSON.parse(saved) }
        : DEFAULT_DATA_CENTER_CONFIG;
    } catch {
      return DEFAULT_DATA_CENTER_CONFIG;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(configStorageKey);
      if (saved) {
        setUiConfig({ ...DEFAULT_DATA_CENTER_CONFIG, ...JSON.parse(saved) });
      }
    } catch {}
  }, [configStorageKey]);

  const handleSaveConfig = (nextConfig: DataCenterUiConfig) => {
    setUiConfig(nextConfig);
    try {
      localStorage.setItem(configStorageKey, JSON.stringify(nextConfig));
    } catch {}
  };

  const recordActivity = useCallback(
    (entry: Omit<DataCenterActivityItem, 'id' | 'time'>) => {
      const timeStr = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      const fullEntry: DataCenterActivityItem = {
        ...entry,
        id: `dc_act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        time: timeStr,
      };
      setRecentActivities((prev) => {
        const next = [fullEntry, ...prev].slice(0, 25);
        try {
          localStorage.setItem(historyStorageKey, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [historyStorageKey]
  );

  const applyPreset = (preset: string) => {
    setActivePreset(preset);
    const now = new Date();
    if (preset === 'this_month') {
      setFromDate(`${now.toISOString().slice(0, 7)}-01`);
      setToDate(now.toISOString().split('T')[0]);
    } else if (preset === 'last_30_days') {
      const past30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      setFromDate(past30.toISOString().split('T')[0]);
      setToDate(now.toISOString().split('T')[0]);
    } else if (preset === 'fy_current') {
      const yr = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      setFromDate(`${yr}-04-01`);
      setToDate(`${yr + 1}-03-31`);
    } else if (preset === 'all') {
      setFromDate('2020-01-01');
      setToDate('2030-12-31');
    }
  };

  // Compute dataset catalog strictly from zero-read caches
  const datasets = useMemo<DataCenterDatasetItem[]>(() => {
    const companyId = user?.companyId || '';
    const cachedVouchers = companyId
      ? erpService.getCachedVouchersByDateRange(companyId, fromDate, toDate)
      : null;

    const snapCount = (col: string): number | null => {
      if (!companyId) return null;
      const arr = erpService.getCachedCollectionSnapshot(col, companyId);
      return arr ? arr.length : null;
    };

    return [
      {
        id: 'vouchers',
        collection: 'vouchers',
        title: t('dcWb.dataset.vouchers.title'),
        description: `${t('dcWb.dataset.vouchers.desc')} (${fromDate} → ${toDate})`,
        category: 'transactions',
        periodSensitive: true,
        cachedCount: cachedVouchers ? cachedVouchers.length : null,
      },
      {
        id: 'ledgers',
        collection: 'ledgers',
        title: t('dcWb.dataset.ledgers.title'),
        description: t('dcWb.dataset.ledgers.desc'),
        category: 'masters',
        periodSensitive: false,
        cachedCount: snapCount('ledgers'),
      },
      {
        id: 'items',
        collection: 'items',
        title: t('dcWb.dataset.items.title'),
        description: t('dcWb.dataset.items.desc'),
        category: 'masters',
        periodSensitive: false,
        cachedCount: snapCount('items'),
      },
      {
        id: 'orders',
        collection: 'orders',
        title: t('dcWb.dataset.orders.title'),
        description: t('dcWb.dataset.orders.desc'),
        category: 'operations',
        periodSensitive: false,
        cachedCount: snapCount('orders'),
      },
      {
        id: 'machines',
        collection: 'machines',
        title: t('dcWb.dataset.machines.title'),
        description: t('dcWb.dataset.machines.desc'),
        category: 'operations',
        periodSensitive: false,
        cachedCount: snapCount('machines'),
      },
      {
        id: 'employees',
        collection: 'employees',
        title: t('dcWb.dataset.employees.title'),
        description: t('dcWb.dataset.employees.desc'),
        category: 'operations',
        periodSensitive: false,
        cachedCount: snapCount('employees'),
      },
      {
        id: 'godowns',
        collection: 'godowns',
        title: t('dcWb.dataset.godowns.title'),
        description: t('dcWb.dataset.godowns.desc'),
        category: 'masters',
        periodSensitive: false,
        cachedCount: snapCount('godowns'),
      },
      {
        id: 'batches',
        collection: 'batches',
        title: t('dcWb.dataset.batches.title'),
        description: t('dcWb.dataset.batches.desc'),
        category: 'operations',
        periodSensitive: false,
        cachedCount: snapCount('batches'),
      },
      {
        id: 'purchase_orders',
        collection: 'purchase_orders',
        title: t('dcWb.dataset.purchase_orders.title'),
        description: t('dcWb.dataset.purchase_orders.desc'),
        category: 'operations',
        periodSensitive: false,
        cachedCount: snapCount('purchase_orders'),
      },
      {
        id: 'leads',
        collection: 'leads',
        title: t('dcWb.dataset.leads.title'),
        description: t('dcWb.dataset.leads.desc'),
        category: 'operations',
        periodSensitive: false,
        cachedCount: snapCount('leads'),
      },
    ];
  }, [fromDate, t, toDate, user?.companyId, cacheRevision]);

  const filteredDatasets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return datasets.filter((ds) => {
      const matchesCat = categoryFilter === 'All' || ds.category === categoryFilter;
      const matchesSearch =
        !q ||
        ds.title.toLowerCase().includes(q) ||
        ds.description.toLowerCase().includes(q) ||
        ds.collection.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [categoryFilter, datasets, searchTerm]);

  const resolveDatasetRows = useCallback(
    async (datasetId: string): Promise<{ data: any[]; label: string; collection: string }> => {
      const companyId = user?.companyId || '';
      const ds = datasets.find((d) => d.id === datasetId);
      const col = ds?.collection || datasetId;
      const label = ds?.title || datasetId;

      if (datasetId === 'vouchers') {
        const cached = erpService.getCachedVouchersByDateRange(companyId, fromDate, toDate);
        const rows = cached ?? (await erpService.getVouchersByDateRange(companyId, fromDate, toDate));
        return { data: rows || [], label: `${label} (${fromDate} → ${toDate})`, collection: col };
      }

      const cached = erpService.getCachedCollectionSnapshot(col, companyId);
      if (cached !== null) {
        return { data: cached, label, collection: col };
      }

      if (col === 'ledgers') {
        const rows = await erpService.getLedgers(companyId);
        return { data: rows || [], label, collection: col };
      }
      if (col === 'items') {
        const rows = await erpService.getItems(companyId);
        return { data: rows || [], label, collection: col };
      }
      if (col === 'orders') {
        const rows = await erpService.getOrders(companyId);
        return { data: rows || [], label, collection: col };
      }
      if (col === 'machines') {
        const rows = await erpService.getMachines(companyId);
        return { data: rows || [], label, collection: col };
      }

      const rows = await erpService.getCollection(col, companyId);
      return { data: rows || [], label, collection: col };
    },
    [datasets, fromDate, toDate, user?.companyId]
  );

  const handleExport = async (format: 'xlsx' | 'json', datasetId: string) => {
    const companyId = user?.companyId || '';
    if (!companyId) {
      showNotification(t('dcWb.exportFailed'), 'error');
      return;
    }

    setExporting(`${datasetId}-${format}`);
    try {
      const { data, label } = await resolveDatasetRows(datasetId);
      setCacheRevision((c) => c + 1);

      if (!data || data.length === 0) {
        showNotification(t('dcWb.noRecordsToExport'), 'warning');
        return;
      }

      const fileName = `${datasetId}_export_${fromDate}_to_${toDate}`;

      if (format === 'xlsx') {
        erpService.exportToExcel(data, fileName);
      } else {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${fileName}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }

      showNotification(
        t('dcWb.exportSuccess', { count: data.length, dataset: label }),
        'success'
      );

      recordActivity({
        type: `${format.toUpperCase()} · ${label}`,
        format: format === 'xlsx' ? 'XLSX' : 'JSON',
        details: `${data.length} records exported`,
        success: true,
      });
    } catch (error) {
      console.error('Export error:', error);
      showNotification(t('dcWb.exportFailed'), 'error');
    } finally {
      setExporting(null);
    }
  };

  const handleFullBackup = async () => {
    const companyId = user?.companyId || '';
    if (!companyId) {
      showNotification(t('dcWb.exportFailed'), 'error');
      return;
    }

    setExporting('full-backup');
    try {
      // Ensure core masters & bounded period vouchers are included, plus any already-cached operational datasets
      const cachedVouchers = erpService.getCachedVouchersByDateRange(companyId, fromDate, toDate);
      const [vouchers, ledgers, items] = await Promise.all([
        cachedVouchers !== null
          ? Promise.resolve(cachedVouchers)
          : erpService.getVouchersByDateRange(companyId, fromDate, toDate),
        erpService.getLedgers(companyId),
        erpService.getItems(companyId),
      ]);

      const bundleDatasets: Record<string, any[]> = {
        vouchers: vouchers || [],
        ledgers: ledgers || [],
        items: items || [],
      };

      const optionalCols = [
        'orders',
        'machines',
        'employees',
        'godowns',
        'batches',
        'purchase_orders',
        'leads',
      ];
      optionalCols.forEach((col) => {
        const snap = erpService.getCachedCollectionSnapshot(col, companyId);
        if (snap && snap.length > 0) {
          bundleDatasets[col] = snap;
        }
      });

      const datasetNames = Object.keys(bundleDatasets);
      const totalRecords = datasetNames.reduce(
        (sum, k) => sum + (bundleDatasets[k]?.length || 0),
        0
      );

      const archivePayload = {
        exportedAt: new Date().toISOString(),
        companyId,
        companyName: company?.name || settings.companyName || 'ERP Workspace',
        dateRange: { fromDate, toDate },
        summary: Object.fromEntries(
          datasetNames.map((k) => [k, bundleDatasets[k]?.length || 0])
        ),
        datasets: bundleDatasets,
      };

      const blob = new Blob([JSON.stringify(archivePayload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `erp_workspace_backup_${fromDate}_to_${toDate}.json`;
      a.click();
      URL.revokeObjectURL(url);

      setCacheRevision((c) => c + 1);
      showNotification(
        t('dcWb.backupSuccess', {
          datasets: datasetNames.length,
          records: totalRecords,
        }),
        'success'
      );

      recordActivity({
        type: t('dcWb.fullBackup'),
        format: 'BUNDLE',
        details: `${datasetNames.length} datasets · ${totalRecords} records (${fromDate} → ${toDate})`,
        success: true,
      });
    } catch (error) {
      console.error('Full backup error:', error);
      showNotification(t('dcWb.exportFailed'), 'error');
    } finally {
      setExporting(null);
    }
  };

  // Manifest Print / PDF / Excel / Email for Workbench Export Dropdown
  const buildManifestPrintHtml = useCallback(() => {
    const totalRecs = filteredDatasets.reduce((sum, d) => sum + (d.cachedCount ?? 0), 0);

    return buildReportPrintHtml({
      title: t('dcWb.reportTitle'),
      subtitle: `${t('taxWb.periodFrom')}: ${fromDate} — ${t('taxWb.periodTo')}: ${toDate}`,
      settings,
      company,
      summaryCards: [
        { label: t('dcWb.totalDatasets'), value: String(filteredDatasets.length) },
        { label: t('dcWb.totalCachedRecords'), value: totalRecs.toLocaleString() },
        { label: t('dcWb.exportsLogged'), value: String(recentActivities.length) },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '40px' },
            { label: t('dcWb.datasetCol'), align: 'left' },
            { label: t('dcWb.categoryCol'), align: 'center', width: '130px' },
            { label: t('dcWb.scopeStatusCol'), align: 'center', width: '140px' },
            { label: t('dcWb.recordsCol'), align: 'right', width: '100px' },
          ],
          rows: [
            ...filteredDatasets.map((ds, i) => ({
              cells: [
                String(i + 1),
                `${ds.title} (${ds.collection})`,
                t(`dcWb.category.${ds.category}`),
                ds.periodSensitive
                  ? t('dcWb.scope.dateBounded')
                  : ds.cachedCount !== null
                  ? t('dcWb.scope.cachedReady')
                  : t('dcWb.scope.cachedEmpty'),
                ds.cachedCount !== null ? ds.cachedCount.toLocaleString() : '—',
              ],
            })),
            {
              cells: [
                '',
                t('dcWb.totalCachedRecords'),
                '',
                '',
                totalRecs.toLocaleString(),
              ],
              isTotal: true,
            },
          ],
          emptyMessage: t('dcWb.noDatasetsFound'),
        },
      ],
    });
  }, [company, filteredDatasets, fromDate, recentActivities.length, settings, t, toDate]);

  const handlePrintManifest = () => {
    executePrint(buildManifestPrintHtml());
  };

  const handleDownloadManifestPdf = async () => {
    try {
      await printToPDF({
        title: t('dcWb.reportTitle'),
        subtitle: `${fromDate} → ${toDate}`,
        fileName: `Data_Center_Manifest_${fromDate}_to_${toDate}`,
        htmlContent: buildManifestPrintHtml(),
        settings,
        company,
      });
      recordActivity({
        type: t('dcWb.reportTitle'),
        format: 'PDF',
        details: `${filteredDatasets.length} datasets manifest exported`,
        success: true,
      });
    } catch {
      showNotification(t('dcWb.exportFailed'), 'error');
    }
  };

  const handleDownloadManifestExcel = () => {
    exportStructuredExcel({
      title: t('dcWb.reportTitle'),
      subtitle: `${fromDate} to ${toDate}`,
      fileName: `Data_Center_Manifest_${fromDate}_to_${toDate}`,
      sheetName: 'Data Center Manifest',
      settings,
      company,
      headers: [
        '#',
        t('dcWb.datasetCol'),
        'Collection',
        t('dcWb.categoryCol'),
        t('dcWb.scopeStatusCol'),
        t('dcWb.recordsCol'),
      ],
      rows: filteredDatasets.map((ds, i) => [
        i + 1,
        ds.title,
        ds.collection,
        t(`dcWb.category.${ds.category}`),
        ds.periodSensitive
          ? t('dcWb.scope.dateBounded')
          : ds.cachedCount !== null
          ? t('dcWb.scope.cachedReady')
          : t('dcWb.scope.cachedEmpty'),
        ds.cachedCount ?? 0,
      ]),
    });
    recordActivity({
      type: t('dcWb.reportTitle'),
      format: 'XLSX',
      details: `${filteredDatasets.length} datasets manifest exported`,
      success: true,
    });
  };

  const handleEmailManifest = () => {
    shareReportViaEmail({
      title: t('dcWb.reportTitle'),
      subtitle: `${fromDate} to ${toDate}`,
      summaryLines: [
        `${t('dcWb.totalDatasets')}: ${filteredDatasets.length}`,
        `${t('dcWb.totalCachedRecords')}: ${filteredDatasets
          .reduce((sum, d) => sum + (d.cachedCount ?? 0), 0)
          .toLocaleString()}`,
      ],
      settings,
      company,
    });
  };

  const handleConfirmClearHistory = () => {
    setRecentActivities([]);
    try {
      localStorage.removeItem(historyStorageKey);
    } catch {}
    setClearConfirmOpen(false);
    showNotification(t('dcWb.historyCleared'), 'info');
  };

  const clearHistoryModal = (
    <EnterpriseModal
      isOpen={clearConfirmOpen}
      onClose={() => setClearConfirmOpen(false)}
      size="md"
      title={t('dcWb.clearHistoryTitle')}
      icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <button
            type="button"
            onClick={() => setClearConfirmOpen(false)}
            className="h-9 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            ref={clearConfirmBtnRef}
            type="button"
            onClick={handleConfirmClearHistory}
            className="h-9 px-4 rounded-lg bg-rose-600 text-white hover:bg-rose-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t('dcWb.clearHistory')}</span>
          </button>
        </div>
      }
    >
      <div
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleConfirmClearHistory();
          }
        }}
        className="text-xs text-foreground leading-relaxed py-2"
      >
        <p>{t('dcWb.clearHistoryConfirm')}</p>
      </div>
    </EnterpriseModal>
  );

  // Classic core & operational dataset groupings
  const coreModules = datasets.filter((d) => ['vouchers', 'ledgers', 'items'].includes(d.id));
  const cachedModules = datasets.filter(
    (d) => !['vouchers', 'ledgers', 'items'].includes(d.id)
  );

  if (isWorkbenchMode) {
    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-background">
        <DataCenterWorkbench
          datasets={datasets}
          filteredDatasets={filteredDatasets}
          recentActivities={recentActivities}
          exportingKey={exporting}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          categoryFilter={categoryFilter}
          onCategoryFilterChange={setCategoryFilter}
          activePreset={activePreset}
          onApplyPreset={applyPreset}
          fromDate={fromDate}
          toDate={toDate}
          onFromDateChange={(val) => {
            setFromDate(val);
            setActivePreset('custom');
          }}
          onToDateChange={(val) => {
            setToDate(val);
            setActivePreset('custom');
          }}
          uiConfig={uiConfig}
          isModalOpen={isConfigOpen || clearConfirmOpen}
          onOpenConfig={() => setIsConfigOpen(true)}
          onToggleActivityDrawer={() =>
            handleSaveConfig({
              ...uiConfig,
              showActivityDrawer: !uiConfig.showActivityDrawer,
            })
          }
          onRefreshCacheCounts={() => {
            setCacheRevision((c) => c + 1);
            showNotification(t('dcWb.cacheRefreshed'), 'info');
          }}
          onClearHistory={() => setClearConfirmOpen(true)}
          onResetFilters={() => {
            setSearchTerm('');
            setCategoryFilter('All');
            applyPreset('this_month');
          }}
          onExportDataset={handleExport}
          onFullBackup={handleFullBackup}
          onPrintManifest={handlePrintManifest}
          onDownloadManifestPdf={handleDownloadManifestPdf}
          onDownloadManifestExcel={handleDownloadManifestExcel}
          onEmailManifest={handleEmailManifest}
        />

        <DataCenterConfigModal
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
          config={uiConfig}
          onSave={handleSaveConfig}
        />

        {clearHistoryModal}
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-full bg-background font-mono italic">
      {/* Fixed / Permanent Page Header per Layout and Scrolling rule */}
      <div className="sticky top-0 bg-background/95 backdrop-blur-md border-b border-border shadow-sm px-4 lg:px-6 py-3.5 z-30 not-italic">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="text-xl lg:text-2xl font-bold font-mono text-foreground uppercase tracking-tighter">
              Data Export &amp; Backup Center
            </h1>
            <span className="text-[10px] uppercase tracking-widest px-2.5 py-0.5 bg-emerald-500/10 text-emerald-600 font-bold border border-emerald-500/20 rounded">
              Zero-Deep-Scan Protection
            </span>
          </div>

          {/* Date Range Controls & Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-muted/60 p-1 rounded border border-border text-[11px] font-sans">
              <button
                type="button"
                onClick={() => applyPreset('this_month')}
                className={cn(
                  'px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer',
                  activePreset === 'this_month'
                    ? 'bg-foreground text-background shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('dcWb.preset.this_month')}
              </button>
              <button
                type="button"
                onClick={() => applyPreset('last_30_days')}
                className={cn(
                  'px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer',
                  activePreset === 'last_30_days'
                    ? 'bg-foreground text-background shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('dcWb.preset.last_30_days')}
              </button>
              <button
                type="button"
                onClick={() => applyPreset('fy_current')}
                className={cn(
                  'px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer',
                  activePreset === 'fy_current'
                    ? 'bg-foreground text-background shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('dcWb.preset.fy_current')}
              </button>
              <button
                type="button"
                onClick={() => applyPreset('all')}
                className={cn(
                  'px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer',
                  activePreset === 'all'
                    ? 'bg-foreground text-background shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('dcWb.preset.all')}
              </button>
            </div>

            <div className="flex items-center gap-1.5 bg-card border border-border px-2.5 py-1 rounded text-xs font-mono">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
              <DateInput
                value={fromDate}
                onChange={(val) => {
                  setFromDate(val);
                  setActivePreset('custom');
                }}
                compact
                hideCalendarIcon
                className="w-[88px] shrink-0"
                inputClassName="bg-transparent border-0 focus:ring-0 p-0 h-5 text-[11px] font-mono text-foreground"
              />
              <span className="text-muted-foreground text-xs">→</span>
              <DateInput
                value={toDate}
                onChange={(val) => {
                  setToDate(val);
                  setActivePreset('custom');
                }}
                compact
                hideCalendarIcon
                className="w-[88px] shrink-0"
                inputClassName="bg-transparent border-0 focus:ring-0 p-0 h-5 text-[11px] font-mono text-foreground"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Data Section */}
      <div className="p-4 lg:p-6 space-y-8 flex-1 overflow-y-auto">
        {/* Security & Quota Protection Banner */}
        <div className="bg-foreground text-background p-6 lg:p-8 flex items-center gap-6 relative overflow-hidden not-italic rounded-lg shadow-sm">
          <div className="shrink-0 hidden sm:flex w-16 h-16 bg-white/10 items-center justify-center rounded-full">
            <Shield className="w-8 h-8 text-white" />
          </div>
          <div className="space-y-2 relative z-10">
            <h2 className="text-sm font-bold uppercase tracking-widest flex items-center gap-2">
              End-to-End Local ERP Export Center
            </h2>
            <p className="text-[11px] leading-relaxed uppercase opacity-80 max-w-2xl">
              All exports are processed locally in your browser using cached ERP datasets and date-bounded indexed Firestore queries to safeguard your cloud quota.
            </p>
          </div>
          <div className="absolute top-0 right-0 p-3">
            <button
              type="button"
              onClick={handleFullBackup}
              disabled={Boolean(exporting)}
              className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500 text-white hover:bg-emerald-600 text-[10px] uppercase font-bold tracking-widest rounded cursor-pointer disabled:opacity-50"
            >
              {exporting === 'full-backup' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{t('dcWb.fullBackup')}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 not-italic">
          {/* Core Bounded Exports */}
          <div className="space-y-6">
            <div className="border-b border-border pb-2 flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-widest flex items-center gap-2 text-foreground">
                <Download className="w-3.5 h-3.5" /> Core System Exports
              </h3>
              <span className="text-[10px] text-muted-foreground font-mono">
                {fromDate} ~ {toDate}
              </span>
            </div>

            <div className="space-y-4">
              {coreModules.map((mod) => {
                const Icon = mod.id === 'vouchers' ? Table : mod.id === 'ledgers' ? Database : FileText;
                return (
                  <div
                    key={mod.id}
                    className="bg-card border border-border p-5 rounded-lg shadow-xs flex items-center justify-between group hover:border-foreground/30 transition-all gap-3"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="p-3 bg-muted rounded-md group-hover:bg-foreground group-hover:text-background transition-colors shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-xs font-bold uppercase tracking-tight">{mod.title}</h4>
                          {mod.periodSensitive && (
                            <span className="text-[9px] px-1.5 py-0.2 bg-blue-500/10 text-blue-600 font-bold rounded">
                              Date-Filtered
                            </span>
                          )}
                          {mod.cachedCount !== null && (
                            <span className="text-[9px] px-1.5 py-0.2 bg-emerald-500/10 text-emerald-600 font-bold rounded">
                              {mod.cachedCount} cached
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground uppercase">{mod.description}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleExport('xlsx', mod.id)}
                        disabled={Boolean(exporting)}
                        className="flex items-center gap-1.5 px-3 py-2 border border-border hover:bg-emerald-600 hover:text-white transition-all rounded text-xs font-bold disabled:opacity-50 cursor-pointer shadow-xs"
                        title={t('dcWb.exportXlsx')}
                      >
                        <Table className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline text-[10px] uppercase">Excel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExport('json', mod.id)}
                        disabled={Boolean(exporting)}
                        className="flex items-center gap-1.5 px-3 py-2 border border-border hover:bg-blue-600 hover:text-white transition-all rounded text-xs font-bold disabled:opacity-50 cursor-pointer shadow-xs"
                        title={t('dcWb.exportJson')}
                      >
                        <FileJson className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline text-[10px] uppercase">JSON</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Cached Operational Datasets */}
          <div className="space-y-6">
            <h3 className="text-[11px] font-bold uppercase tracking-widest border-b border-border pb-2 flex items-center gap-2 text-foreground">
              <Database className="w-3.5 h-3.5" /> {t('dcWb.classicCachedPanelTitle')}
            </h3>

            <div className="bg-card border border-border p-5 rounded-lg space-y-4 shadow-xs">
              <p className="text-[10px] text-muted-foreground uppercase leading-relaxed">
                {t('dcWb.classicCachedPanelDesc')}
              </p>

              <div className="space-y-2.5">
                {cachedModules.map((mod) => (
                  <div
                    key={mod.id}
                    className="p-3 bg-muted/40 border border-border rounded flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase truncate">{mod.title}</p>
                      <p className="text-[9px] text-muted-foreground uppercase">
                        {mod.cachedCount !== null
                          ? `${mod.cachedCount} ${t('dcWb.recordsCol')}`
                          : t('dcWb.scope.cachedEmpty')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleExport('xlsx', mod.id)}
                        disabled={Boolean(exporting)}
                        className="px-2.5 py-1.5 border border-border bg-background hover:bg-emerald-600 hover:text-white rounded text-[10px] font-bold uppercase transition-colors cursor-pointer disabled:opacity-50"
                      >
                        XLSX
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExport('json', mod.id)}
                        disabled={Boolean(exporting)}
                        className="px-2.5 py-1.5 border border-border bg-background hover:bg-blue-600 hover:text-white rounded text-[10px] font-bold uppercase transition-colors cursor-pointer disabled:opacity-50"
                      >
                        JSON
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Audit Log / Real Export Activity */}
        <div className="bg-card border border-border p-6 rounded-lg space-y-4 not-italic uppercase shadow-xs">
          <div className="border-b border-border pb-2 flex items-center justify-between">
            <h3 className="text-[11px] font-bold uppercase tracking-widest flex items-center gap-2 text-foreground">
              <Clock className="w-3.5 h-3.5" /> {t('dcWb.activityDrawerTitle')}
            </h3>
            {recentActivities.length > 0 && (
              <button
                type="button"
                onClick={() => setClearConfirmOpen(true)}
                className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
              >
                {t('dcWb.clearHistory')}
              </button>
            )}
          </div>
          <div className="text-[11px] space-y-3 font-mono">
            {recentActivities.length === 0 ? (
              <p className="text-[10px] text-muted-foreground py-3">{t('dcWb.noActivityYet')}</p>
            ) : (
              recentActivities.map((act) => (
                <div
                  key={act.id}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 text-muted-foreground py-1 border-b border-border/40 last:border-0"
                >
                  <span className="w-24 text-xs font-bold text-foreground">{act.time}</span>
                  <span className="w-40 font-bold text-foreground truncate">{act.type}</span>
                  <span className="flex-1 opacity-80 text-[10px]">{act.details}</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {clearHistoryModal}
    </div>
  );
}
