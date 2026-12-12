import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Printer, Download, ArrowLeft, Loader2, ChevronRight } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { formatCurrency, formatNumber, formatVoucherNo, cn } from '../lib/utils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { EditableHeader } from './EditableHeader';
import { ReportPrintHeader, ReportPrintFooter } from './ReportPrintHeader';
import { printUtils } from '../utils/printUtils';
import { exportUtils, exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { DateInput } from './DateInput';
import { GroupVoucherWorkbench } from './reports/GroupVoucherWorkbench';

export function GroupVoucher() {
  const { user, company } = useAuth();
  const settings = useSettings();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<any[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<string>(
    searchParams.get('groupId') || (location.state as any)?.groupId || ''
  );
  const [vouchers, setVouchers] = useState<any[]>([]);
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState({
    from: searchParams.get('from') || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toLocaleDateString('en-CA'),
    to: searchParams.get('to') || new Date().toLocaleDateString('en-CA')
  });
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_group_voucher') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_group_voucher', String(next));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    async function fetchGroups() {
      if (!user?.companyId) return;
      try {
        const [gData, lData] = await Promise.all([
          erpService.getLedgerGroups(user.companyId),
          erpService.getLedgers(user.companyId)
        ]);
        const uniqueGroups = Array.from(new Map<string, any>(gData.map((g: any) => [g.name.trim().toLowerCase(), g])).values());
        setGroups(uniqueGroups);
        setLedgers(lData);

        const paramGroupId = searchParams.get('groupId') || (location.state as any)?.groupId;
        const paramGroupName = searchParams.get('groupName') || (location.state as any)?.groupName;
        if (paramGroupId && uniqueGroups.some(g => g.id === paramGroupId)) {
          setSelectedGroup(paramGroupId);
        } else if (paramGroupName) {
          const matched = uniqueGroups.find(g => g.name.toLowerCase() === String(paramGroupName).toLowerCase());
          if (matched) setSelectedGroup(matched.id);
        }
      } catch (err) {
        console.error('Error fetching groups:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchGroups();
  }, [user?.companyId]);

  const fetchVouchers = async () => {
    if (!user?.companyId || !selectedGroup) {
      setVouchers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const effectiveFrom = dateRange.from <= dateRange.to ? dateRange.from : dateRange.to;
      const effectiveTo = dateRange.from <= dateRange.to ? dateRange.to : dateRange.from;
      const data = await erpService.getVouchersByGroup(user.companyId, selectedGroup, effectiveFrom, effectiveTo);
      setVouchers(data);
    } catch (err) {
      console.error('Error fetching group vouchers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVouchers();
  }, [user?.companyId, selectedGroup, dateRange]);

  const getCounterpartyName = (v: any) => {
    if (!v.entries || v.entries.length === 0) return v.party_ledger_name || t('grpVch.multipleLedgers');

    const getChildGroupIds = (parentId: string): string[] => {
      let ids = [parentId];
      const children = groups.filter(g => g.parent_id === parentId);
      children.forEach(child => {
        ids = [...ids, ...getChildGroupIds(child.id)];
      });
      return ids;
    };
    const targetGroupIds = getChildGroupIds(selectedGroup);
    const groupLedgerIds = ledgers.filter(l => targetGroupIds.includes(l.group_id)).map(l => l.id);

    const inGroupEntries = (v.entries || []).filter((e: any) => groupLedgerIds.includes(e.ledger_id));
    if (inGroupEntries.length === 1) {
      return ledgers.find(l => l.id === inGroupEntries[0].ledger_id)?.name || inGroupEntries[0].ledger_name || t('grpVch.generalLedger');
    } else if (inGroupEntries.length > 1) {
      const names = inGroupEntries.map((e: any) => ledgers.find(l => l.id === e.ledger_id)?.name || e.ledger_name).filter(Boolean);
      return names.length > 0 ? names.join(', ') : t('grpVch.multipleLedgers');
    }

    const otherEntries = (v.entries || []).filter((e: any) => !groupLedgerIds.includes(e.ledger_id));
    if (otherEntries.length === 1) {
      return ledgers.find(l => l.id === otherEntries[0].ledger_id)?.name || otherEntries[0].ledger_name || v.party_ledger_name || t('grpVch.generalLedger');
    } else if (otherEntries.length > 1) {
      const names = otherEntries.map((e: any) => ledgers.find(l => l.id === e.ledger_id)?.name || e.ledger_name).filter(Boolean);
      return names.length > 0 ? names.join(', ') : t('grpVch.multipleLedgers');
    }

    return v.party_ledger_name || v.particulars || t('grpVch.generalLedger');
  };

  const filteredVouchers = vouchers.filter(v =>
    (v.v_no || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (v.party_ledger_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    getCounterpartyName(v).toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalAmount = filteredVouchers.reduce((sum, v) => sum + (v.total_amount || 0), 0);
  const selectedGroupName = groups.find(g => g.id === selectedGroup)?.name || t('grpVch.title');

  const handlePrint = () => {
    printUtils.printElement('group-voucher-report', `${t('grpVch.title')} - ${selectedGroupName}`, settings);
  };

  const handleDownload = () => {
    exportUtils.exportToPDF('group-voucher-report', 'Group_Voucher_Report');
  };

  const handleDownloadExcel = () => {
    const rows = filteredVouchers.map((v) => ({
      date: formatReportDate(v.v_date, settings.dateFormat),
      vch_no: formatVoucherNo(v.v_no),
      particulars: getCounterpartyName(v),
      vch_type: v.v_type || '',
      amount: Number(Number(v.total_amount || 0).toFixed(2)),
    }));

    exportStructuredExcel({
      fileName: `Group_Voucher_${selectedGroupName.replace(/\s+/g, '_')}_${dateRange.from}_to_${dateRange.to}`,
      sheetName: 'Group Vouchers',
      title: `${t('grpVch.title')} — ${selectedGroupName}`,
      subtitle: `${formatReportDate(dateRange.from, settings.dateFormat)} ${t('common.to')} ${formatReportDate(dateRange.to, settings.dateFormat)}`,
      headers: [t('grpVch.date'), t('grpVch.voucherNo'), t('grpVch.particulars'), t('grpVch.voucherType'), t('grpVch.amount')],
      rows,
      footerRow: {
        date: '',
        vch_no: '',
        particulars: t('grpVch.total'),
        vch_type: String(filteredVouchers.length),
        amount: Number(totalAmount.toFixed(2)),
      },
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: `${t('grpVch.title')} — ${selectedGroupName}`,
      subtitle: `${formatReportDate(dateRange.from, settings.dateFormat)} ${t('common.to')} ${formatReportDate(dateRange.to, settings.dateFormat)}`,
      settings,
      company,
      summaryLines: [
        `${t('grpVch.selectGroup')}: ${selectedGroupName}`,
        `${t('grpVch.total')}: ${formatNumber(totalAmount)}`,
      ],
    });
  };

  if (isWorkbenchMode) {
    return (
      <GroupVoucherWorkbench
        loading={loading}
        groups={groups}
        selectedGroup={selectedGroup}
        onSelectGroup={setSelectedGroup}
        startDate={dateRange.from}
        endDate={dateRange.to}
        onStartDateChange={(val) => setDateRange(prev => ({ ...prev, from: val }))}
        onEndDateChange={(val) => setDateRange(prev => ({ ...prev, to: val }))}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        filteredVouchers={filteredVouchers}
        getCounterpartyName={getCounterpartyName}
        dateFormat={settings.dateFormat}
        stripeView={stripeView}
        onToggleStripeView={toggleStripeView}
        onRefresh={fetchVouchers}
        onPrint={handlePrint}
        onDownloadPDF={handleDownload}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
        onOpenVoucher={(voucherId) => navigate(`/vouchers/view/${voucherId}`)}
      />
    );
  }

  if (loading && groups.length === 0) {
    return <SkeletonLoader type="table" />;
  }

  return (
    <div className="h-full flex flex-col overflow-hidden bg-background text-foreground">
      <div className="p-6 pb-4 shrink-0">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => navigate(-1)}
              className="p-2 hover:bg-muted rounded-full transition-colors cursor-pointer"
              title={t('common.back')}
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <EditableHeader 
              pageId="group_voucher"
              defaultTitle={t('grpVch.title')}
              defaultSubtitle={t('grpVch.subtitle')}
            />
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={handlePrint}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {t('common.print')}
            </button>
            <button 
              onClick={handleDownload}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-primary-foreground bg-primary rounded-lg hover:bg-primary/90 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {t('common.downloadPdf')}
            </button>
          </div>
        </div>

        <div className="bg-card p-4 rounded-xl border border-border shadow-sm">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder={t('grpVch.searchPlaceholder')}
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-background border border-border text-foreground rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <DateInput
                value={dateRange.from}
                onChange={(val) => setDateRange({ ...dateRange, from: val })}
                fieldSize="semi-compact"
                className="w-[140px] shrink-0"
                inputClassName="px-3 py-2 bg-background border border-border text-foreground rounded-lg focus:ring-2 focus:ring-primary text-sm h-9"
              />
              <span className="text-muted-foreground text-xs font-bold uppercase">{t('common.to')}</span>
              <DateInput
                value={dateRange.to}
                onChange={(val) => setDateRange({ ...dateRange, to: val })}
                fieldSize="semi-compact"
                className="w-[140px] shrink-0"
                inputClassName="px-3 py-2 bg-background border border-border text-foreground rounded-lg focus:ring-2 focus:ring-primary text-sm h-9"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden p-6 pt-0">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 h-full">
          <div className={cn(
            "lg:col-span-1 flex flex-col min-h-0 bg-card rounded-xl border shadow-sm transition-all",
            !selectedGroup ? "ring-2 ring-primary/50 border-primary" : "border-border"
          )}>
            <div className="px-4 py-3 border-b border-border bg-muted/40 font-bold text-[10px] uppercase tracking-widest text-muted-foreground shrink-0">
              {t('grpVch.selectGroup')}
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-border">
              {groups.map(group => (
                <button
                  key={group.id}
                  onClick={() => setSelectedGroup(group.id)}
                  className={cn(
                    "w-full px-4 py-3 text-left text-sm transition-colors flex items-center justify-between hover:bg-muted/50 cursor-pointer",
                    selectedGroup === group.id ? "bg-primary/10 text-primary font-semibold" : "text-muted-foreground"
                  )}
                >
                  {group.name}
                  {selectedGroup === group.id && <ChevronRight className="w-4 h-4" />}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3 flex flex-col min-h-0">
            <div id="group-voucher-report" className="flex-1 bg-card rounded-xl border border-border overflow-hidden shadow-sm flex flex-col min-h-0 print:p-8 print:border-none print:shadow-none">
              <div className="shrink-0">
                <ReportPrintHeader title={t('grpVch.title')} subtitle={`${selectedGroupName} (${formatReportDate(dateRange.from, settings.dateFormat)} ${t('common.to')} ${formatReportDate(dateRange.to, settings.dateFormat)})`} />
              </div>
              
              <div className="flex-1 overflow-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-20 bg-card shadow-sm">
                    <tr className="border-b border-border bg-muted/40">
                      <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-muted-foreground align-middle">{t('grpVch.date')}</th>
                      <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-muted-foreground align-middle">{t('grpVch.voucherNo')}</th>
                      <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-muted-foreground align-middle">{t('grpVch.particulars')}</th>
                      <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-muted-foreground align-middle">{t('grpVch.voucherType')}</th>
                      <th className="px-6 py-4 text-[10px] uppercase tracking-widest font-mono text-muted-foreground text-right align-middle">{t('grpVch.amount')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {loading ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-12 text-center align-middle">
                          <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" />
                        </td>
                      </tr>
                    ) : !selectedGroup ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground align-middle">
                          <p className="font-semibold text-foreground">{t('grpSum.pleaseSelectGroup')}</p>
                        </td>
                      </tr>
                    ) : filteredVouchers.length > 0 ? filteredVouchers.map((v) => (
                      <tr 
                        key={v.id} 
                        className="hover:bg-muted/40 transition-colors cursor-pointer group"
                        onClick={() => navigate(`/vouchers/view/${v.id}`)}
                      >
                        <td className="px-6 py-4 text-sm text-muted-foreground align-middle">
                          {formatReportDate(v.v_date, settings.dateFormat)}
                        </td>
                        <td className="px-6 py-4 text-sm font-medium text-foreground align-middle">
                          {formatVoucherNo(v.v_no)}
                        </td>
                        <td className="px-6 py-4 text-sm text-muted-foreground font-medium group-hover:text-primary transition-colors align-middle">
                          {getCounterpartyName(v)}
                        </td>
                        <td className="px-6 py-4 text-sm text-muted-foreground align-middle">
                          {v.v_type}
                        </td>
                        <td className="px-6 py-4 text-sm font-bold text-foreground text-right align-middle tabular-nums">
                          {formatCurrency(v.total_amount)}
                        </td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground align-middle">
                          {t('grpVch.noVouchers')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {filteredVouchers.length > 0 && (
                <div className="shrink-0 bg-muted/40 p-6 flex justify-between items-center font-bold border-t border-border">
                  <span className="text-foreground uppercase tracking-widest text-[10px] font-mono">{t('grpVch.total')}</span>
                  <span className="text-primary text-lg tabular-nums">{formatCurrency(totalAmount)}</span>
                </div>
              )}

              <div className="print:block hidden">
                <ReportPrintFooter />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
