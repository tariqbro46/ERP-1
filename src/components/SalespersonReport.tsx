import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Users, TrendingUp, Target, Award, Loader2, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { cn, formatNumber } from '../lib/utils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import {
  formatBdAmount,
  formatStatementDate,
  normalizeStatementDatePair,
  resolveReportCurrency,
  sanitizeFileSegment,
} from '../utils/reports/financialStatementReports';
import { SearchableSelect } from './SearchableSelect';
import { ResilientImage } from './ImageNotFoundFrame';
import { DateInput } from './DateInput';
import {
  SalespersonReportWorkbench,
  SalespersonWorkbenchStat,
} from './reports/SalespersonReportWorkbench';

export function SalespersonReport() {
  const { user, company } = useAuth();
  const settings = useSettings();
  const curr = resolveReportCurrency(settings, company);
  const { t } = useLanguage();
  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const defaultStartDate = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    return d.toLocaleDateString('en-CA');
  }, []);
  const defaultEndDate = useMemo(() => new Date().toLocaleDateString('en-CA'), []);

  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<SalespersonWorkbenchStat[]>([]);
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [selectedSalespersonId, setSelectedSalespersonId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [stripeView, setStripeView] = useState(false);

  const tRef = useRef(t);
  tRef.current = t;
  const reqIdRef = useRef(0);
  const lastCompanyIdRef = useRef<string | undefined>(undefined);

  const fetchStats = useCallback(async (forceRefresh = false) => {
    const companyId = user?.companyId;
    if (!companyId) {
      setLoading(false);
      return;
    }
    const reqId = ++reqIdRef.current;
    const allowNetwork = erpService.canQueryNetwork();
    const effectiveForce = forceRefresh && allowNetwork;
    setLoading(true);
    try {
      const [vouchers, users] = allowNetwork
        ? await Promise.all([
            erpService.getVouchersByDateRange(companyId, startDate, endDate, effectiveForce),
            erpService.getCompanyUsers(companyId, effectiveForce),
          ])
        : [
            (erpService.getCachedCollectionSnapshot('vouchers', companyId) || []).filter((v: any) => {
              const d = String(v?.v_date || v?.date || '').slice(0, 10);
              return !d || (d >= startDate && d <= endDate);
            }),
            erpService.getCachedCollectionSnapshot('users', companyId) || [],
          ];

      if (reqId !== reqIdRef.current) return;

      const salesVouchers = (vouchers || []).filter((v: any) => v.v_type === 'Sales');

      const salespersonStats: SalespersonWorkbenchStat[] = (users as any[]).map((u) => {
        const userSales = salesVouchers.filter((v: any) => v.salesperson_id === u.uid);
        const totalSales = userSales.reduce((sum: number, v: any) => sum + (Number(v.total_amount) || 0), 0);
        const target = Number(u.target_amount) || 0;
        const achievement = target > 0 ? (totalSales / target) * 100 : 0;

        return {
          uid: String(u.uid || ''),
          name: String(u.displayName || u.name || u.email || tRef.current('spWb.unnamed')),
          email: String(u.email || ''),
          totalSales,
          target,
          achievement,
          voucherCount: userSales.length,
        };
      });

      setStats(salespersonStats.sort((a, b) => b.totalSales - a.totalSales));
    } catch (err) {
      if (reqId === reqIdRef.current) {
        console.error('Error fetching salesperson stats:', err);
      }
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [endDate, startDate, user?.companyId]);

  useEffect(() => {
    const companyId = user?.companyId;
    if (lastCompanyIdRef.current !== undefined && lastCompanyIdRef.current !== companyId) {
      setStats([]);
    }
    lastCompanyIdRef.current = companyId;
    fetchStats(false);
  }, [fetchStats, user?.companyId]);

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    if (endDate && val > endDate) {
      setEndDate(val);
    }
  };

  const handleEndDateChange = (val: string) => {
    setEndDate(val);
    if (startDate && val < startDate) {
      setStartDate(val);
    }
  };

  const handleResetFilters = () => {
    setStartDate(defaultStartDate);
    setEndDate(defaultEndDate);
    setSelectedSalespersonId('');
    setSearchTerm('');
  };

  const filteredStats = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return stats.filter((s) => {
      if (selectedSalespersonId && s.uid !== selectedSalespersonId) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q);
    });
  }, [searchTerm, selectedSalespersonId, stats]);

  const totalCompanySales = filteredStats.reduce((sum, s) => sum + s.totalSales, 0);
  const totalVouchersCount = filteredStats.reduce((sum, s) => sum + s.voucherCount, 0);
  const activeStaffCount = filteredStats.filter((s) => s.voucherCount > 0).length;
  const topPerformer = filteredStats.length > 0 ? filteredStats[0] : null;

  const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(startDate, endDate);
  const selectedSalespersonName =
    selectedSalespersonId &&
    selectedSalespersonId !== 'all' &&
    selectedSalespersonId !== 'ALL'
      ? stats.find(
          (s) =>
            String((s as any).id ?? (s as any).userId ?? s.email ?? s.name) ===
            String(selectedSalespersonId)
        )?.name || ''
      : '';
  const periodSubtitle = [
    `${formatStatementDate(effectiveStart, settings.dateFormat)} — ${formatStatementDate(effectiveEnd, settings.dateFormat)}`,
    selectedSalespersonName ? `Staff: ${selectedSalespersonName}` : '',
    searchTerm.trim() ? `Search: ${searchTerm.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const buildSalespersonPrintHtml = () => {
    return buildReportPrintHtml({
      title: t('spWb.title'),
      subtitle: periodSubtitle,
      settings,
      company,
      orientation: 'portrait',
      summaryCards: [
        { label: t('spWb.totalSales'), value: `${curr} ${formatBdAmount(totalCompanySales)}` },
        { label: t('spWb.topPerformer'), value: topPerformer?.name || 'N/A' },
        { label: t('spWb.activeStaff'), value: `${activeStaffCount} / ${filteredStats.length}` },
        { label: t('spWb.totalVouchers'), value: String(totalVouchersCount) },
      ],
      sections: [
        {
          columns: [
            { label: t('spWb.salesperson'), align: 'left', width: '36%' },
            { label: `${t('spWb.target')} (${curr})`, align: 'right', width: '18%' },
            { label: `${t('spWb.achieved')} (${curr})`, align: 'right', width: '18%' },
            { label: t('spWb.progress'), align: 'right', width: '14%' },
            { label: t('spWb.vouchers'), align: 'right', width: '14%' },
          ],
          rows: [
            ...filteredStats.map((stat) => ({
              cells: [
                stat.email ? `${stat.name} (${stat.email})` : stat.name,
                formatBdAmount(stat.target),
                formatBdAmount(stat.totalSales),
                `${stat.achievement.toFixed(1)}%`,
                String(stat.voucherCount),
              ],
            })),
            ...(filteredStats.length > 0
              ? [
                  {
                    isTotal: true,
                    cells: [
                      t('common.total'),
                      `${curr} ${formatBdAmount(filteredStats.reduce((s, r) => s + r.target, 0))}`,
                      `${curr} ${formatBdAmount(totalCompanySales)}`,
                      '',
                      String(totalVouchersCount),
                    ],
                  },
                ]
              : []),
          ],
          emptyMessage: t('spWb.noData'),
        },
      ],
    });
  };

  const handlePrint = () => {
    executePrint(buildSalespersonPrintHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('spWb.title'),
      subtitle: periodSubtitle,
      fileName: `Salesperson_Performance_${sanitizeFileSegment(effectiveStart)}_to_${sanitizeFileSegment(effectiveEnd)}`,
      htmlContent: buildSalespersonPrintHtml(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    exportStructuredExcel({
      fileName: `Salesperson_Performance_${startDate}_to_${endDate}`,
      sheetName: 'Sales Performance',
      title: t('spWb.title'),
      subtitle: periodSubtitle,
      headers: [
        t('spWb.salesperson'),
        t('common.email'),
        t('spWb.target'),
        t('spWb.achieved'),
        t('spWb.progress'),
        t('spWb.vouchers'),
      ],
      rows: filteredStats.map((s) => [
        s.name,
        s.email,
        s.target,
        s.totalSales,
        `${s.achievement.toFixed(1)}%`,
        s.voucherCount,
      ]),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: t('spWb.title'),
      subtitle: periodSubtitle,
      settings,
      company,
      summaryLines: [
        `${t('spWb.totalSales')}: ${curr} ${formatNumber(totalCompanySales)}`,
        `${t('spWb.topPerformer')}: ${topPerformer?.name || 'N/A'}`,
        `${t('spWb.activeStaff')}: ${activeStaffCount} / ${filteredStats.length}`,
        `${t('spWb.totalVouchers')}: ${String(totalVouchersCount)}`,
      ],
    });
  };

  if (isWorkbenchMode) {
    return (
      <SalespersonReportWorkbench
        loading={loading}
        stats={stats}
        filteredStats={filteredStats}
        startDate={startDate}
        endDate={endDate}
        onStartDateChange={handleStartDateChange}
        onEndDateChange={handleEndDateChange}
        selectedSalespersonId={selectedSalespersonId}
        onSelectedSalespersonIdChange={setSelectedSalespersonId}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        totalCompanySales={totalCompanySales}
        totalVouchersCount={totalVouchersCount}
        topPerformer={topPerformer}
        activeStaffCount={activeStaffCount}
        stripeView={stripeView}
        onToggleStripeView={() => setStripeView((p) => !p)}
        onRefresh={() => fetchStats(true)}
        onResetFilters={handleResetFilters}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
      />
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden p-4 lg:p-6 gap-4 lg:gap-6 font-mono transition-colors">
      <div className="shrink-0 flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-4">
          {(settings.companyLogo || settings.systemLogo) && (
            <div className="w-12 h-12 bg-foreground/5 rounded-lg overflow-hidden flex items-center justify-center border border-border">
              <ResilientImage
                src={settings.companyLogo || settings.systemLogo}
                alt="Logo"
                className="w-full h-full object-contain"
                fallbackClassName="w-full h-full border-0 rounded-none"
                compact
              />
            </div>
          )}
          <div className="flex flex-col">
            <h1 className="text-xl lg:text-2xl font-mono text-foreground uppercase tracking-tighter flex items-center gap-3">
              <Award className="w-6 h-6 text-amber-500" />
              {t('spWb.title')}
            </h1>
            <p className="text-[10px] text-muted-foreground uppercase font-bold">{settings.companyName}</p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-4 w-full md:w-auto">
          <div className="flex gap-4">
            <div className="flex-1">
              <label className="text-[9px] text-muted-foreground uppercase font-bold mb-1 block">
                {t('common.from')}
              </label>
              <DateInput
                value={startDate}
                onChange={handleStartDateChange}
                ariaLabel={t('common.from')}
                compact
                className="w-full min-w-[125px]"
                inputClassName="w-full bg-card border border-border text-foreground text-[10px] p-2 h-8 rounded-none outline-none focus:border-foreground uppercase font-bold"
              />
            </div>
            <div className="flex-1">
              <label className="text-[9px] text-muted-foreground uppercase font-bold mb-1 block">
                {t('common.to')}
              </label>
              <DateInput
                value={endDate}
                onChange={handleEndDateChange}
                ariaLabel={t('common.to')}
                compact
                className="w-full min-w-[125px]"
                inputClassName="w-full bg-card border border-border text-foreground text-[10px] p-2 h-8 rounded-none outline-none focus:border-foreground uppercase font-bold"
              />
            </div>
          </div>

          <div className="w-full sm:w-64">
            <label className="text-[9px] text-muted-foreground uppercase font-bold mb-1 block">
              {t('spWb.salesperson')}
            </label>
            <SearchableSelect
              options={[{ id: '', name: t('spWb.allStaff') }, ...stats.map((s) => ({ id: s.uid, name: s.name }))]}
              value={selectedSalespersonId}
              onChange={setSelectedSalespersonId}
              placeholder={t('spWb.selectSalesperson')}
            />
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border p-3 lg:p-6 rounded-xl shadow-sm space-y-2 lg:space-y-4">
          <div className="flex items-center justify-between">
            <div className="p-1.5 bg-indigo-500/10 rounded-lg">
              <TrendingUp className="w-4 h-4 lg:w-5 lg:h-5 text-indigo-500" />
            </div>
          </div>
          <div>
            <p className="text-[8px] lg:text-[10px] text-muted-foreground uppercase tracking-widest font-bold">
              {t('spWb.totalSales')}
            </p>
            <h3 className="text-sm lg:text-2xl font-bold text-foreground mt-1 truncate">
              {curr} {formatNumber(totalCompanySales)}
            </h3>
          </div>
        </div>

        <div className="bg-card border border-border p-3 lg:p-6 rounded-xl shadow-sm space-y-2 lg:space-y-4">
          <div className="flex items-center justify-between">
            <div className="p-1.5 bg-amber-500/10 rounded-lg">
              <Target className="w-4 h-4 lg:w-5 lg:h-5 text-amber-500" />
            </div>
          </div>
          <div>
            <p className="text-[8px] lg:text-[10px] text-muted-foreground uppercase tracking-widest font-bold">
              {t('spWb.topPerformer')}
            </p>
            <h3 className="text-sm lg:text-2xl font-bold text-foreground mt-1 truncate">
              {topPerformer?.name || 'N/A'}
            </h3>
            {topPerformer && (
              <p className="text-[8px] lg:text-[10px] text-emerald-500 font-bold mt-1">
                {topPerformer.achievement.toFixed(1)}%
              </p>
            )}
          </div>
        </div>

        <div className="bg-card border border-border p-3 lg:p-6 rounded-xl shadow-sm space-y-2 lg:space-y-4">
          <div className="flex items-center justify-between">
            <div className="p-1.5 bg-emerald-500/10 rounded-lg">
              <Users className="w-4 h-4 lg:w-5 lg:h-5 text-emerald-500" />
            </div>
          </div>
          <div>
            <p className="text-[8px] lg:text-[10px] text-muted-foreground uppercase tracking-widest font-bold">
              {t('spWb.activeStaff')}
            </p>
            <h3 className="text-sm lg:text-2xl font-bold text-foreground mt-1 truncate">{activeStaffCount}</h3>
            <p className="text-[8px] lg:text-[10px] text-muted-foreground font-bold mt-1">
              {t('spWb.outOf')} {stats.length}
            </p>
          </div>
        </div>

        <div className="bg-card border border-border p-3 lg:p-6 rounded-xl shadow-sm space-y-2 lg:space-y-4">
          <div className="flex items-center justify-between">
            <div className="p-1.5 bg-blue-500/10 rounded-lg">
              <Award className="w-4 h-4 lg:w-5 lg:h-5 text-blue-500" />
            </div>
          </div>
          <div>
            <p className="text-[8px] lg:text-[10px] text-muted-foreground uppercase tracking-widest font-bold">
              {t('spWb.totalVouchers')}
            </p>
            <h3 className="text-sm lg:text-2xl font-bold text-foreground mt-1 truncate">
              {String(totalVouchersCount)}
            </h3>
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="flex-1 min-h-0 flex flex-col bg-card border border-border rounded-xl overflow-hidden shadow-sm">
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-20 bg-muted">
              <tr className="border-b border-border">
                <th className="px-6 py-4 text-[10px] text-muted-foreground uppercase tracking-widest font-bold align-middle">
                  {t('spWb.salesperson')}
                </th>
                <th className="px-6 py-4 text-[10px] text-muted-foreground uppercase tracking-widest font-bold text-right align-middle">
                  {t('spWb.target')}
                </th>
                <th className="px-6 py-4 text-[10px] text-muted-foreground uppercase tracking-widest font-bold text-right align-middle">
                  {t('spWb.achieved')}
                </th>
                <th className="px-6 py-4 text-[10px] text-muted-foreground uppercase tracking-widest font-bold text-center align-middle">
                  {t('spWb.progress')}
                </th>
                <th className="px-6 py-4 text-[10px] text-muted-foreground uppercase tracking-widest font-bold text-right align-middle">
                  {t('spWb.vouchers')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center align-middle">
                    <Loader2 className="w-6 h-6 text-muted-foreground animate-spin mx-auto" />
                  </td>
                </tr>
              ) : filteredStats.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground text-xs align-middle">
                    {t('spWb.noData')}
                  </td>
                </tr>
              ) : (
                filteredStats.map((stat) => (
                  <tr key={stat.uid} className="hover:bg-foreground/[0.02] transition-colors group">
                    <td className="px-6 py-4 align-middle">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-background border border-border flex items-center justify-center text-foreground font-bold text-xs">
                          {stat.name[0]?.toUpperCase() || '?'}
                        </div>
                        <div>
                          <p className="text-sm text-foreground font-bold">{stat.name}</p>
                          <p className="text-[10px] text-muted-foreground">{stat.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right text-sm font-bold text-foreground align-middle">
                      {curr} {formatNumber(stat.target)}
                    </td>
                    <td className="px-6 py-4 text-right align-middle">
                      <div className="flex flex-col items-end">
                        <span className="text-sm font-bold text-foreground">{curr} {formatNumber(stat.totalSales)}</span>
                        <span
                          className={cn(
                            'text-[9px] font-bold flex items-center gap-0.5',
                            stat.achievement >= 100 ? 'text-emerald-500' : 'text-amber-500'
                          )}
                        >
                          {stat.achievement >= 100 ? (
                            <ArrowUpRight className="w-2.5 h-2.5" />
                          ) : (
                            <ArrowDownRight className="w-2.5 h-2.5" />
                          )}
                          {stat.achievement.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 align-middle">
                      <div className="w-full max-w-[120px] mx-auto h-1.5 bg-foreground/10 rounded overflow-hidden">
                        <div
                          className={cn(
                            'h-full transition-all duration-500',
                            stat.achievement >= 100
                              ? 'bg-emerald-500'
                              : stat.achievement >= 50
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                          )}
                          style={{ width: `${Math.min(stat.achievement, 100)}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right text-sm font-bold text-muted-foreground align-middle">
                      {String(stat.voucherCount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
