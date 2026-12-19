import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { BarChart2, Book, Users, Package, FileText } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { formatNumber } from '../lib/utils';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { StatisticsWorkbench, StatSection } from './reports/StatisticsWorkbench';

export function Statistics() {
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<any>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [stripeView, setStripeView] = useState(false);

  const tRef = useRef(t);
  tRef.current = t;
  const reqIdRef = useRef(0);
  const lastCompanyIdRef = useRef<string | undefined>(undefined);

  const fetchStats = useCallback(async () => {
    const companyId = user?.companyId;
    if (!companyId) {
      setLoading(false);
      return;
    }
    const reqId = ++reqIdRef.current;
    const allowNetwork = erpService.canQueryNetwork();
    setLoading(true);
    try {
      const [
        ledgers,
        groups,
        items,
        vTypes,
        godowns,
        units,
        employees,
        voucherCount,
        vEntryCount,
        invEntryCount,
        vouchers,
      ] = allowNetwork
        ? await Promise.all([
            erpService.getLedgers(companyId),
            erpService.getLedgerGroups(companyId),
            erpService.getItems(companyId),
            erpService.getVoucherTypes(companyId),
            erpService.getGodowns(companyId),
            erpService.getUnits(companyId),
            erpService.getEmployees(companyId),
            erpService.getCollectionCount('vouchers', companyId),
            erpService.getCollectionCount('voucher_entries', companyId),
            erpService.getCollectionCount('inventory_entries', companyId),
            erpService.getRecentVouchers(companyId, 50),
          ])
        : (() => {
            const cLedgers = erpService.getCachedCollectionSnapshot('ledgers', companyId) || [];
            const cGroups = erpService.getCachedCollectionSnapshot('ledger_groups', companyId) || [];
            const cItems = erpService.getCachedCollectionSnapshot('items', companyId) || [];
            const cVTypes = erpService.getCachedCollectionSnapshot('voucher_types', companyId) || [];
            const cGodowns = erpService.getCachedCollectionSnapshot('godowns', companyId) || [];
            const cUnits = erpService.getCachedCollectionSnapshot('units', companyId) || [];
            const cEmployees = erpService.getCachedCollectionSnapshot('employees', companyId) || [];
            const cVouchers = erpService.getCachedCollectionSnapshot('vouchers', companyId) || [];
            const cVEntries = erpService.getCachedCollectionSnapshot('voucher_entries', companyId) || [];
            const cInvEntries = erpService.getCachedCollectionSnapshot('inventory_entries', companyId) || [];
            return [
              cLedgers,
              cGroups,
              cItems,
              cVTypes,
              cGodowns,
              cUnits,
              cEmployees,
              cVouchers.length,
              cVEntries.length,
              cInvEntries.length,
              cVouchers.slice(0, 50),
            ];
          })();

      if (reqId !== reqIdRef.current) return;

      // Count vouchers by type
      const vouchersByType: Record<string, number> = {};
      (vouchers || []).forEach((v: any) => {
        const vType = v.v_type || tRef.current('statWb.others');
        vouchersByType[vType] = (vouchersByType[vType] || 0) + 1;
      });

      setStats({
        counts: {
          ledgers: (ledgers || []).length,
          groups: (groups || []).length,
          items: (items || []).length,
          vouchers: Number(voucherCount) || 0,
          vTypes: (vTypes || []).length,
          vEntries: Number(vEntryCount) || 0,
          invEntries: Number(invEntryCount) || 0,
          godowns: (godowns || []).length,
          units: (units || []).length,
          employees: (employees || []).length,
        },
        vouchersByType,
      });
    } catch (err) {
      if (reqId === reqIdRef.current) {
        console.error('Error fetching statistics:', err);
      }
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [user?.companyId]);

  useEffect(() => {
    const companyId = user?.companyId;
    if (lastCompanyIdRef.current !== undefined && lastCompanyIdRef.current !== companyId) {
      setStats(null);
    }
    lastCompanyIdRef.current = companyId;
    fetchStats();
  }, [fetchStats, user?.companyId]);

  const counts = stats?.counts || {
    ledgers: 0,
    groups: 0,
    items: 0,
    vouchers: 0,
    vTypes: 0,
    vEntries: 0,
    invEntries: 0,
    godowns: 0,
    units: 0,
    employees: 0,
  };

  const classicSections = useMemo(
    () => [
      {
        title: t('statWb.accountsMasters'),
        icon: Book,
        items: [
          { label: t('statWb.ledgerGroups'), value: counts.groups },
          { label: t('statWb.ledgers'), value: counts.ledgers },
          { label: t('statWb.voucherTypes'), value: counts.vTypes },
        ],
      },
      {
        title: t('statWb.inventoryMasters'),
        icon: Package,
        items: [
          { label: t('statWb.stockItems'), value: counts.items },
          { label: t('statWb.godowns'), value: counts.godowns },
          { label: t('statWb.units'), value: counts.units },
        ],
      },
      {
        title: t('statWb.transactions'),
        icon: FileText,
        items: [
          { label: t('statWb.totalVouchers'), value: counts.vouchers },
          { label: t('statWb.accountingEntries'), value: counts.vEntries },
          { label: t('statWb.inventoryEntries'), value: counts.invEntries },
        ],
      },
      {
        title: t('statWb.others'),
        icon: Users,
        items: [{ label: t('statWb.employees'), value: counts.employees }],
      },
    ],
    [counts, t]
  );

  const filteredSections: StatSection[] = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return classicSections
      .map((sec) => {
        if (!q) {
          return { title: sec.title, items: sec.items };
        }
        const sectionMatches = sec.title.toLowerCase().includes(q);
        const items = sectionMatches
          ? sec.items
          : sec.items.filter((item) => item.label.toLowerCase().includes(q));
        return { title: sec.title, items };
      })
      .filter((sec) => sec.items.length > 0);
  }, [classicSections, searchTerm]);

  const filteredVouchersByType = useMemo<[string, number][]>(() => {
    const entries = Object.entries(stats?.vouchersByType || {}) as [string, number][];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(([type]) => type.toLowerCase().includes(q));
  }, [searchTerm, stats?.vouchersByType]);

  const totalMastersCount =
    counts.groups +
    counts.ledgers +
    counts.vTypes +
    counts.items +
    counts.godowns +
    counts.units +
    counts.employees;

  const statsSubtitle = [
    t('statWb.subtitle'),
    searchTerm.trim() ? `Search: ${searchTerm.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const buildStatsPrintHtml = () => {
    const visibleVoucherTotal = filteredVouchersByType.reduce(
      (sum, [, count]) => sum + (Number(count) || 0),
      0
    );
    const voucherRows = filteredVouchersByType.map(([type, count]) => ({
      cells: [type, formatNumber(count)],
    }));
    if (filteredVouchersByType.length > 0) {
      voucherRows.push({
        isTotal: true,
        cells: [t('common.total'), formatNumber(visibleVoucherTotal)],
      } as any);
    }

    return buildReportPrintHtml({
      title: t('statWb.title'),
      subtitle: statsSubtitle,
      settings,
      company,
      orientation: 'portrait',
      summaryCards: [
        { label: t('statWb.totalMasters'), value: formatNumber(totalMastersCount) },
        { label: t('statWb.totalVouchers'), value: formatNumber(counts.vouchers) },
      ],
      sections: [
        {
          columns: [
            { label: t('statWb.metricLabel'), align: 'left', width: '75%' },
            { label: t('statWb.countLabel'), align: 'right', width: '25%' },
          ],
          rows: filteredSections.flatMap((sec) =>
            sec.items.map((item) => ({
              cells: [`${sec.title} — ${item.label}`, formatNumber(item.value)],
            }))
          ),
          emptyMessage: t('common.noData'),
        },
        {
          heading: t('statWb.vouchersCount'),
          columns: [
            { label: t('statWb.voucherTypes'), align: 'left', width: '75%' },
            { label: t('statWb.countLabel'), align: 'right', width: '25%' },
          ],
          rows: voucherRows,
          emptyMessage: t('statWb.noVouchers'),
        },
      ],
    });
  };

  const handlePrint = () => {
    executePrint(buildStatsPrintHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('statWb.title'),
      subtitle: statsSubtitle,
      fileName: `System_Statistics_Summary_${new Date().toISOString().split('T')[0]}`,
      htmlContent: buildStatsPrintHtml(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    const rows = [
      ...filteredSections.flatMap((sec) =>
        sec.items.map((item) => ({
          section: sec.title,
          metric: item.label,
          count: item.value,
        }))
      ),
      ...filteredVouchersByType.map(([type, count]) => ({
        section: t('statWb.vouchersCount'),
        metric: type,
        count,
      })),
    ];

    exportStructuredExcel({
      fileName: 'System_Statistics_Summary',
      sheetName: 'Statistics',
      title: t('statWb.title'),
      subtitle: t('statWb.subtitle'),
      headers: [t('statWb.metricLabel'), t('statWb.voucherTypes'), t('statWb.countLabel')],
      rows,
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: t('statWb.title'),
      subtitle: t('statWb.subtitle'),
      settings,
      company,
      summaryLines: [
        `${t('statWb.totalMasters')}: ${formatNumber(totalMastersCount)}`,
        `${t('statWb.totalVouchers')}: ${formatNumber(counts.vouchers)}`,
        ...filteredSections.flatMap((sec) =>
          sec.items.map((item) => `${sec.title} - ${item.label}: ${formatNumber(item.value)}`)
        ),
      ],
    });
  };

  if (isWorkbenchMode) {
    return (
      <StatisticsWorkbench
        loading={loading}
        sections={filteredSections}
        vouchersByType={filteredVouchersByType}
        totalVouchersCount={counts.vouchers}
        totalMastersCount={totalMastersCount}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        stripeView={stripeView}
        onToggleStripeView={() => setStripeView((p) => !p)}
        onRefresh={fetchStats}
        onResetFilters={() => setSearchTerm('')}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
      />
    );
  }

  if (loading) {
    return <SkeletonLoader type="cards" />;
  }

  return (
    <div className="h-full flex flex-col overflow-hidden pt-4 bg-background">
      <div className="flex-1 overflow-y-auto p-4 lg:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
          <div className="space-y-6">
            {classicSections.map((section, idx) => (
              <div key={idx} className="bg-background rounded-xl border border-border overflow-hidden shadow-sm">
                <div className="px-6 py-4 border-b border-border bg-background flex items-center gap-2 sticky top-0 z-10 shadow-sm">
                  <section.icon className="w-5 h-5 text-primary" />
                  <h3 className="font-semibold text-foreground uppercase tracking-widest text-[10px]">
                    {section.title}
                  </h3>
                </div>
                <div className="divide-y divide-border">
                  {section.items.map((item, iidx) => (
                    <div
                      key={iidx}
                      className="px-6 py-3 flex justify-between items-center hover:bg-foreground/5 transition-colors"
                    >
                      <span className="text-foreground/70">{item.label}</span>
                      <span className="font-bold text-foreground">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-background rounded-xl border border-border overflow-hidden shadow-sm h-fit">
            <div className="px-6 py-4 border-b border-border bg-background flex items-center gap-2 sticky top-0 z-10 shadow-sm">
              <BarChart2 className="w-5 h-5 text-primary" />
              <h3 className="font-semibold text-foreground uppercase tracking-widest text-[10px]">
                {t('statWb.vouchersCount')}
              </h3>
            </div>
            <div className="divide-y divide-border">
              {Object.keys(stats?.vouchersByType || {}).length > 0 ? (
                Object.entries(stats.vouchersByType).map(([type, count]) => (
                  <div
                    key={type}
                    className="px-6 py-3 flex justify-between items-center hover:bg-foreground/5 transition-colors"
                  >
                    <span className="text-foreground/70">{type}</span>
                    <span className="font-bold text-foreground">{count as number}</span>
                  </div>
                ))
              ) : (
                <div className="px-6 py-8 text-center text-muted-foreground">{t('statWb.noVouchers')}</div>
              )}
              <div className="px-6 py-4 bg-background flex justify-between items-center font-bold sticky bottom-0 z-10 border-t border-border shadow-[0_-1px_2px_rgba(0,0,0,0.05)]">
                <span className="uppercase tracking-widest text-[10px] font-mono">{t('common.total')}</span>
                <span className="text-primary text-xl font-black">{counts.vouchers}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
