import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format, startOfMonth } from 'date-fns';
import { AlertTriangle, Check, Edit2, Loader2, Percent, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { erpService } from '../services/erpService';
import { Ledger, TaxRate } from '../types';
import { formatNumber } from '../lib/utils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { EnterpriseModal } from '../components/ui/EnterpriseModal';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import {
  DEFAULT_TAX_MANAGEMENT_CONFIG,
  TaxManagementConfigModal,
  TaxManagementUiConfig,
} from '../components/tax/TaxManagementConfigModal';
import {
  PeriodTaxSummary,
  TaxManagementWorkbench,
} from '../components/tax/TaxManagementWorkbench';
import { isVisibleFocusableElement } from '../components/voucher/types';

export default function TaxManagement() {
  const { user, company } = useAuth();
  const { showNotification } = useNotification();
  const { t } = useLanguage();
  const settings = useSettings();
  const curr = settings.baseCurrencySymbol || '৳';
  const isWorkbenchMode = settings.taxManagementPageUiStyle === 'workbench';

  const [taxRates, setTaxRates] = useState<TaxRate[]>([]);
  const [periodVouchers, setPeriodVouchers] = useState<any[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [masterLoading, setMasterLoading] = useState(true);
  const [periodLoading, setPeriodLoading] = useState(false);
  const loading = masterLoading || (isWorkbenchMode && periodLoading);

  // Classic add state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTax, setNewTax] = useState<Partial<TaxRate>>({
    name: '',
    rate: 0,
    type: 'VAT',
    isActive: true,
  });

  // Workbench filters & config state
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | 'VAT' | 'GST' | 'Service Tax' | 'Sales Tax'>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Inactive'>('All');
  const [dateRange, setDateRange] = useState({
    start: format(startOfMonth(new Date()), 'yyyy-MM-dd'),
    end: format(new Date(), 'yyyy-MM-dd'),
  });
  const [isConfigOpen, setIsConfigOpen] = useState(false);

  // Add/Edit Modal & Delete Confirmation Modal state
  const [taxModalOpen, setTaxModalOpen] = useState(false);
  const [editingTax, setEditingTax] = useState<TaxRate | null>(null);
  const [taxForm, setTaxForm] = useState<{
    name: string;
    rate: string;
    type: TaxRate['type'];
    description: string;
    isActive: boolean;
  }>({
    name: '',
    rate: '0',
    type: 'VAT',
    description: '',
    isActive: true,
  });
  const [savingTax, setSavingTax] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaxRate | null>(null);
  const [deleting, setDeleting] = useState(false);

  const taxFormRef = useRef<HTMLFormElement>(null);
  const confirmDeleteBtnRef = useRef<HTMLButtonElement>(null);

  const configStorageKey = `tax_mgmt_wb_cfg_${user?.companyId || 'default'}`;
  const [uiConfig, setUiConfig] = useState<TaxManagementUiConfig>(() => {
    try {
      const saved = localStorage.getItem(`tax_mgmt_wb_cfg_${user?.companyId || 'default'}`);
      return saved ? { ...DEFAULT_TAX_MANAGEMENT_CONFIG, ...JSON.parse(saved) } : DEFAULT_TAX_MANAGEMENT_CONFIG;
    } catch {
      return DEFAULT_TAX_MANAGEMENT_CONFIG;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(configStorageKey);
      if (saved) {
        setUiConfig({ ...DEFAULT_TAX_MANAGEMENT_CONFIG, ...JSON.parse(saved) });
      }
    } catch {}
  }, [configStorageKey]);

  const handleSaveConfig = (nextConfig: TaxManagementUiConfig) => {
    setUiConfig(nextConfig);
    try {
      localStorage.setItem(configStorageKey, JSON.stringify(nextConfig));
    } catch {}
  };

  const loadMasterData = useCallback(
    async (forceRefresh = false) => {
      if (!user?.companyId) return;
      setMasterLoading(true);
      try {
        const ratesPromise = erpService.getTaxRates(user.companyId, forceRefresh);
        if (isWorkbenchMode) {
          const [ratesData, ledgersData] = await Promise.all([
            ratesPromise,
            erpService.getLedgers(user.companyId, forceRefresh),
          ]);
          setTaxRates(ratesData);
          setLedgers(ledgersData || []);
        } else {
          const ratesData = await ratesPromise;
          setTaxRates(ratesData);
        }
      } catch (error) {
        console.error('Error loading tax rates:', error);
      } finally {
        setMasterLoading(false);
      }
    },
    [isWorkbenchMode, user?.companyId]
  );

  const loadPeriodVouchers = useCallback(
    async (forceRefresh = false) => {
      if (!user?.companyId || !isWorkbenchMode) return;
      setPeriodLoading(true);
      try {
        const vouchersData = await erpService.getVouchersByDateRange(
          user.companyId,
          dateRange.start,
          dateRange.end,
          forceRefresh
        );
        setPeriodVouchers(vouchersData || []);
      } catch (error) {
        console.error('Error loading period tax vouchers:', error);
      } finally {
        setPeriodLoading(false);
      }
    },
    [dateRange.end, dateRange.start, isWorkbenchMode, user?.companyId]
  );

  useEffect(() => {
    loadMasterData(false);
  }, [loadMasterData]);

  useEffect(() => {
    loadPeriodVouchers(false);
  }, [loadPeriodVouchers]);

  // Compute real tax totals from period vouchers & Duties & Taxes ledgers
  const periodSummary = useMemo<PeriodTaxSummary>(() => {
    let salesBaseAmount = 0;
    let salesTaxAmount = 0;
    let purchaseBaseAmount = 0;
    let purchaseTaxAmount = 0;
    let salesVoucherCount = 0;
    let purchaseVoucherCount = 0;
    const rateMatches: Record<string, { lineCount: number; taxAmount: number }> = {};

    periodVouchers.forEach((v) => {
      const vType = String(v.v_type || '').toLowerCase();
      const isSales = vType === 'sales';
      const isSalesReturn = vType === 'credit note' || vType === 'sales return';
      const isPurchase = vType === 'purchase';
      const isPurchaseReturn = vType === 'debit note' || vType === 'purchase return';
      if (!isSales && !isSalesReturn && !isPurchase && !isPurchaseReturn) return;

      const sign = isSalesReturn || isPurchaseReturn ? -1 : 1;
      const inv = Array.isArray(v.inventory) ? v.inventory : [];
      let voucherLineTax = 0;
      let voucherLineBase = 0;

      inv.forEach((item: any) => {
        const qty = Number(item.qty) || 0;
        const rate = Number(item.rate) || 0;
        const disc = Number(item.disc_percent ?? item.discount_percent ?? 0) || 0;
        const taxPct = Number(item.tax_percent) || 0;
        const sub = qty * rate * (1 - disc / 100);
        const lineTax = sub * (taxPct / 100);
        voucherLineBase += sub;
        voucherLineTax += lineTax;

        if (taxPct > 0) {
          const key = taxPct.toFixed(2);
          if (!rateMatches[key]) {
            rateMatches[key] = { lineCount: 0, taxAmount: 0 };
          }
          rateMatches[key].lineCount += 1;
          rateMatches[key].taxAmount += sign * lineTax;
        }
      });

      const resolvedTax = Number(v.tax_amount) || voucherLineTax;
      const resolvedTotal = Number(v.total_amount ?? v.grand_total ?? 0) || 0;
      const resolvedBase =
        voucherLineBase > 0 ? voucherLineBase : Math.max(0, resolvedTotal - resolvedTax);

      if (isSales || isSalesReturn) {
        salesVoucherCount += 1;
        salesBaseAmount += sign * resolvedBase;
        salesTaxAmount += sign * resolvedTax;
      } else {
        purchaseVoucherCount += 1;
        purchaseBaseAmount += sign * resolvedBase;
        purchaseTaxAmount += sign * resolvedTax;
      }
    });

    const dutiesLedgerBalance = ledgers
      .filter((l) => {
        const nat = String(l.nature || (l as any).ledger_groups?.nature || '').trim();
        if (nat === 'Expense' || nat === 'Income') return false;
        const gName = String(l.group_name || (l as any).ledger_groups?.name || '').toLowerCase().trim();
        if (gName.includes('expense') || gName.includes('income')) return false;
        return l.group_id === 'g_duties' || gName.includes('duties') || gName.includes('tax');
      })
      .reduce((sum, l) => sum + (Number(l.current_balance ?? l.opening_balance) || 0), 0);

    return {
      salesBaseAmount,
      salesTaxAmount,
      purchaseBaseAmount,
      purchaseTaxAmount,
      netPayable: salesTaxAmount - purchaseTaxAmount,
      dutiesLedgerBalance,
      salesVoucherCount,
      purchaseVoucherCount,
      rateMatches,
    };
  }, [ledgers, periodVouchers]);

  const filteredTaxRates = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return taxRates.filter((tax) => {
      const matchesSearch =
        !q ||
        (tax.name || '').toLowerCase().includes(q) ||
        (tax.type || '').toLowerCase().includes(q) ||
        (tax.description || '').toLowerCase().includes(q);
      const matchesType = typeFilter === 'All' || tax.type === typeFilter;
      const matchesStatus =
        statusFilter === 'All' ||
        (statusFilter === 'Active' ? Boolean(tax.isActive) : !tax.isActive);
      return matchesSearch && matchesType && matchesStatus;
    });
  }, [searchTerm, statusFilter, taxRates, typeFilter]);

  const handleCreateTaxClassic = async () => {
    if (!user?.companyId || !newTax.name) return;
    try {
      await erpService.createTaxRate({
        ...newTax,
        companyId: user.companyId,
      } as TaxRate);
      showNotification(t('taxWb.createdSuccess'));
      setShowAddForm(false);
      setNewTax({ name: '', rate: 0, type: 'VAT', isActive: true });
      loadMasterData(false);
    } catch (error) {
      showNotification(t('taxWb.saveFailed'), 'error');
    }
  };

  const openAddTaxModal = () => {
    setEditingTax(null);
    setTaxForm({
      name: '',
      rate: '0',
      type: 'VAT',
      description: '',
      isActive: true,
    });
    setTaxModalOpen(true);
  };

  const openEditTaxModal = (tax: TaxRate) => {
    setEditingTax(tax);
    setTaxForm({
      name: tax.name || '',
      rate: String(tax.rate ?? 0),
      type: tax.type || 'VAT',
      description: tax.description || '',
      isActive: Boolean(tax.isActive),
    });
    setTaxModalOpen(true);
  };

  const handleSaveTaxModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId) return;
    if (!taxForm.name.trim()) {
      showNotification(t('taxWb.nameRequired'), 'error');
      return;
    }
    setSavingTax(true);
    try {
      const payload: Partial<TaxRate> = {
        companyId: user.companyId,
        name: taxForm.name.trim(),
        rate: parseFloat(taxForm.rate) || 0,
        type: taxForm.type,
        description: taxForm.description.trim(),
        isActive: taxForm.isActive,
      };
      if (editingTax) {
        await erpService.updateTaxRate(editingTax.id, payload, user.companyId);
        showNotification(t('taxWb.updatedSuccess'));
      } else {
        await erpService.createTaxRate(payload);
        showNotification(t('taxWb.createdSuccess'));
      }
      setTaxModalOpen(false);
      setEditingTax(null);
      await loadMasterData(false);
    } catch (error) {
      showNotification(t('taxWb.saveFailed'), 'error');
    } finally {
      setSavingTax(false);
    }
  };

  const handleToggleActive = async (tax: TaxRate) => {
    if (!user?.companyId || togglingId === tax.id) return;
    setTogglingId(tax.id);
    try {
      await erpService.updateTaxRate(tax.id, { isActive: !tax.isActive }, user.companyId);
      setTaxRates((prev) =>
        prev.map((item) => (item.id === tax.id ? { ...item, isActive: !tax.isActive } : item))
      );
      showNotification(t('taxWb.updatedSuccess'));
    } catch (error) {
      showNotification(t('taxWb.saveFailed'), 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const executeDeleteTaxRate = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await erpService.deleteTaxRate(deleteTarget.id, user?.companyId);
      setTaxRates((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      showNotification(t('taxWb.deletedSuccess'));
      setDeleteTarget(null);
    } catch (error) {
      showNotification(t('taxWb.deleteFailed'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  useEffect(() => {
    if (!deleteTarget) return;
    const raf = requestAnimationFrame(() => {
      confirmDeleteBtnRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [deleteTarget]);

  const handleModalFormEnter = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.tagName === 'TEXTAREA' || target?.tagName === 'BUTTON') return;
    const formEl = taxFormRef.current;
    if (!formEl) return;
    const focusables = Array.from(
      formEl.querySelectorAll<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button[type="submit"]:not([disabled])'
      )
    ).filter((el) => isVisibleFocusableElement(el));
    const currentIdx = focusables.indexOf(e.currentTarget as HTMLElement);
    if (currentIdx === -1) return;
    const nextEl = focusables[currentIdx + 1];
    if (nextEl && nextEl.getAttribute('type') !== 'submit') {
      e.preventDefault();
      nextEl.focus();
      if (nextEl instanceof HTMLInputElement) nextEl.select();
    } else if (nextEl && nextEl.getAttribute('type') === 'submit') {
      e.preventDefault();
      nextEl.click();
    }
  };

  // Accounting formatting helpers for Dr / Cr tax position
  const formatNetTaxDisplay = (val: number) => {
    const absVal = formatNumber(Math.abs(val));
    if (val > 0) return `${curr} ${absVal} Cr (${t('taxWb.taxPayableCr')})`;
    if (val < 0) return `${curr} ${absVal} Dr (${t('taxWb.inputCreditDr')})`;
    return `${curr} ${absVal}`;
  };

  const formatDutiesBalanceDisplay = (val: number) => {
    const absVal = formatNumber(Math.abs(val));
    if (val > 0) return `${curr} ${absVal} Dr`;
    if (val < 0) return `${curr} ${absVal} Cr`;
    return `${curr} ${absVal}`;
  };

  // Exports
  const reportSubtitle = [
    t('taxWb.exportPeriodRange', {
      start: formatReportDate(dateRange.start, settings.dateFormat),
      end: formatReportDate(dateRange.end, settings.dateFormat),
    }),
    typeFilter !== 'All' ? `${t('taxWb.taxType')}: ${typeFilter}` : t('taxWb.allTypes'),
    statusFilter !== 'All'
      ? `${t('taxWb.status')}: ${statusFilter === 'Active' ? t('taxWb.active') : t('taxWb.inactive')}`
      : t('taxWb.allStatuses'),
  ].join(' | ');

  const buildTaxPrintHtml = () =>
    buildReportPrintHtml({
      title: t('taxWb.reportTitle'),
      subtitle: reportSubtitle,
      settings,
      company,
      summaryCards: [
        { label: t('taxWb.totalRates'), value: String(filteredTaxRates.length) },
        { label: t('taxWb.salesOutputTax'), value: `${curr} ${formatNumber(periodSummary.salesTaxAmount)}` },
        { label: t('taxWb.purchaseInputTax'), value: `${curr} ${formatNumber(periodSummary.purchaseTaxAmount)}` },
        { label: t('taxWb.netTaxPayable'), value: formatNetTaxDisplay(periodSummary.netPayable) },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '6%' },
            { label: t('taxWb.taxName'), align: 'left', width: '28%' },
            { label: t('taxWb.taxType'), align: 'center', width: '14%' },
            { label: t('taxWb.ratePercent'), align: 'right', width: '12%' },
            { label: t('taxWb.description'), align: 'left', width: '24%' },
            { label: t('taxWb.status'), align: 'center', width: '16%' },
          ],
          rows: filteredTaxRates.map((tax, idx) => ({
            cells: [
              String(idx + 1),
              tax.name,
              tax.type,
              `${formatNumber(tax.rate)}%`,
              tax.description || '—',
              tax.isActive ? t('taxWb.active') : t('taxWb.inactive'),
            ],
          })),
        },
      ],
    });

  const handlePrint = () => executePrint(buildTaxPrintHtml());

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('taxWb.reportTitle'),
      subtitle: reportSubtitle,
      fileName: 'Tax_VAT_Compliance_Report',
      htmlContent: buildTaxPrintHtml(),
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    const colName = t('taxWb.taxName');
    const colType = t('taxWb.taxType');
    const colRate = t('taxWb.ratePercent');
    const colDesc = t('taxWb.description');
    const colMatchedLines = t('taxWb.matchedLinesCol');
    const colMatchedTax = t('taxWb.voucherMatches');
    const colStatus = t('taxWb.status');

    const headers = ['#', colName, colType, colRate, colDesc, colMatchedLines, colMatchedTax, colStatus];
    const rows = filteredTaxRates.map((tax, idx) => {
      const rateKey = Number(tax.rate || 0).toFixed(2);
      const usage = periodSummary.rateMatches[rateKey] || { lineCount: 0, taxAmount: 0 };
      return {
        '#': idx + 1,
        [colName]: tax.name,
        [colType]: tax.type,
        [colRate]: Number(tax.rate) || 0,
        [colDesc]: tax.description || '—',
        [colMatchedLines]: usage.lineCount,
        [colMatchedTax]: Number(usage.taxAmount.toFixed(2)),
        [colStatus]: tax.isActive ? t('taxWb.active') : t('taxWb.inactive'),
      };
    });

    exportStructuredExcel({
      fileName: 'Tax_VAT_Compliance_Report',
      sheetName: 'Tax Rates & Summary',
      title: t('taxWb.reportTitle'),
      subtitle: reportSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: t('taxWb.reportTitle'),
      subtitle: reportSubtitle,
      settings,
      company,
      summaryLines: [
        `${t('taxWb.activeDefinitions')}: ${taxRates.filter((r) => r.isActive).length} / ${taxRates.length}`,
        `${t('taxWb.salesOutputTax')}: ${curr} ${formatNumber(periodSummary.salesTaxAmount)}`,
        `${t('taxWb.purchaseInputTax')}: ${curr} ${formatNumber(periodSummary.purchaseTaxAmount)}`,
        `${t('taxWb.netTaxPayable')}: ${formatNetTaxDisplay(periodSummary.netPayable)}`,
        `${t('taxWb.dutiesLedgerBal')}: ${formatDutiesBalanceDisplay(periodSummary.dutiesLedgerBalance)}`,
      ],
    });
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setTypeFilter('All');
    setStatusFilter('All');
    setDateRange({
      start: format(startOfMonth(new Date()), 'yyyy-MM-dd'),
      end: format(new Date(), 'yyyy-MM-dd'),
    });
  };

  const deleteConfirmModal = (
    <EnterpriseModal
      isOpen={Boolean(deleteTarget)}
      onClose={() => {
        if (!deleting) setDeleteTarget(null);
      }}
      size="md"
      title={t('taxWb.deleteTitle')}
      subtitle={deleteTarget?.name}
      icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
      footer={
        <>
          <span className="text-[11px] text-muted-foreground">
            {t('prodWb.deleteShortcutHint')}
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="h-9 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={confirmDeleteBtnRef}
              type="button"
              disabled={deleting}
              onClick={executeDeleteTaxRate}
              className="h-9 px-4 rounded-lg bg-rose-600 text-white hover:bg-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              {deleting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>{t('common.delete')}</span>
            </button>
          </div>
        </>
      }
    >
      <div className="space-y-3 text-sm text-foreground">
        <p className="text-muted-foreground leading-relaxed">{t('taxWb.deleteConfirm')}</p>
        {deleteTarget && (
          <div className="px-3 py-2 rounded-lg bg-muted/60 border border-border text-xs font-mono flex items-center justify-between">
            <span className="font-bold text-foreground uppercase">{deleteTarget.name}</span>
            <span>
              {deleteTarget.type} · {formatNumber(deleteTarget.rate)}%
            </span>
          </div>
        )}
      </div>
    </EnterpriseModal>
  );

  const taxFormModal = (
    <EnterpriseModal
      isOpen={taxModalOpen}
      onClose={() => {
        if (!savingTax) setTaxModalOpen(false);
      }}
      size="md"
      title={editingTax ? t('taxWb.editTaxRate') : t('taxWb.addTaxRate')}
      subtitle={editingTax ? t('taxWb.editSubtitle') : t('taxWb.createSubtitle')}
      icon={<Percent className="w-4 h-4 text-emerald-500" />}
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <button
            type="button"
            disabled={savingTax}
            onClick={() => setTaxModalOpen(false)}
            className="h-9 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold transition-colors cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={savingTax}
            onClick={() => taxFormRef.current?.requestSubmit()}
            className="h-9 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            {savingTax ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>{t('common.save')}</span>
          </button>
        </div>
      }
    >
      <form ref={taxFormRef} onSubmit={handleSaveTaxModal} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('taxWb.taxName')} *
            </label>
            <input
              type="text"
              required
              value={taxForm.name}
              onChange={(e) => setTaxForm((p) => ({ ...p, name: e.target.value }))}
              onKeyDown={handleModalFormEnter}
              placeholder={t('taxWb.taxNamePlaceholder')}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('taxWb.taxType')}
            </label>
            <select
              value={taxForm.type}
              onChange={(e) =>
                setTaxForm((p) => ({ ...p, type: e.target.value as TaxRate['type'] }))
              }
              onKeyDown={handleModalFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
            >
              <option value="VAT">VAT</option>
              <option value="GST">GST</option>
              <option value="Service Tax">Service Tax</option>
              <option value="Sales Tax">Sales Tax</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('taxWb.ratePercent')}
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={taxForm.rate}
              onChange={(e) => setTaxForm((p) => ({ ...p, rate: e.target.value }))}
              onKeyDown={handleModalFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground font-mono outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('taxWb.description')}
            </label>
            <input
              type="text"
              value={taxForm.description}
              onChange={(e) => setTaxForm((p) => ({ ...p, description: e.target.value }))}
              onKeyDown={handleModalFormEnter}
              placeholder={t('taxWb.descriptionPlaceholder')}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>

          <div className="sm:col-span-2 flex items-center justify-between px-3 py-2.5 rounded-lg border border-border bg-muted/20">
            <span className="text-xs font-semibold text-foreground">{t('taxWb.status')}</span>
            <button
              type="button"
              role="switch"
              aria-checked={taxForm.isActive}
              onClick={() => setTaxForm((p) => ({ ...p, isActive: !p.isActive }))}
              className="inline-flex items-center gap-2 cursor-pointer"
            >
              <span
                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                  taxForm.isActive
                    ? 'bg-emerald-600 text-white'
                    : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                {taxForm.isActive ? t('taxWb.active') : t('taxWb.inactive')}
              </span>
            </button>
          </div>
        </div>
        <button type="submit" className="hidden" aria-hidden="true" />
      </form>
    </EnterpriseModal>
  );

  if (isWorkbenchMode) {
    return (
      <>
        <TaxManagementWorkbench
          taxRates={taxRates}
          filteredTaxRates={filteredTaxRates}
          loading={loading}
          startDate={dateRange.start}
          endDate={dateRange.end}
          onStartDateChange={(val) => setDateRange((p) => ({ ...p, start: val }))}
          onEndDateChange={(val) => setDateRange((p) => ({ ...p, end: val }))}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          typeFilter={typeFilter}
          onTypeFilterChange={setTypeFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          periodSummary={periodSummary}
          uiConfig={uiConfig}
          isModalOpen={isConfigOpen || taxModalOpen || Boolean(deleteTarget)}
          togglingId={togglingId}
          onOpenConfig={() => setIsConfigOpen(true)}
          onAddTaxRate={openAddTaxModal}
          onEditTaxRate={openEditTaxModal}
          onToggleActive={handleToggleActive}
          onDeleteTaxRate={(tax) => setDeleteTarget(tax)}
          onRefresh={() => {
            loadMasterData(true);
            loadPeriodVouchers(true);
          }}
          onResetFilters={handleResetFilters}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleDownloadExcel}
          onEmailReport={handleEmailReport}
        />
        <TaxManagementConfigModal
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
          config={uiConfig}
          onSave={handleSaveConfig}
        />
        {taxFormModal}
        {deleteConfirmModal}
      </>
    );
  }

  return (
    <div className="flex flex-col min-h-full bg-background font-mono">
      {/* Sticky Header */}
      <div className="sticky top-0 bg-background border-b border-border shadow-sm px-4 lg:px-6 py-4 z-30">
        <div className="flex justify-between items-center">
          <div className="flex items-baseline gap-4">
            <h1 className="text-xl lg:text-2xl font-mono text-foreground uppercase tracking-tighter">Tax & VAT Management</h1>
            <p className="text-[10px] text-gray-500 uppercase tracking-widest hidden sm:block">Configuration and Compliance</p>
          </div>
          <button 
            onClick={() => setShowAddForm(true)}
            className="flex items-center gap-2 px-4 py-2 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all shadow-sm"
          >
            <Plus className="w-4 h-4" /> Add Tax Rate
          </button>
        </div>
      </div>

      <div className="p-4 lg:p-6 space-y-6">
        {showAddForm && (
          <div className="bg-card border border-border p-6 shadow-xl max-w-2xl mx-auto">
            <h3 className="text-sm font-bold uppercase tracking-widest mb-6 pb-2 border-b border-border">Create New Tax Definition</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">Tax Name</label>
                <input 
                  type="text"
                  value={newTax.name}
                  onChange={e => setNewTax({...newTax, name: e.target.value})}
                  placeholder="e.g. Standard VAT"
                  className="w-full bg-background border border-border p-3 text-xs focus:ring-1 focus:ring-foreground outline-none uppercase"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">Tax Percentage (%)</label>
                <input 
                  type="number"
                  value={newTax.rate}
                  onChange={e => setNewTax({...newTax, rate: parseFloat(e.target.value) || 0})}
                  placeholder="0.00"
                  className="w-full bg-background border border-border p-3 text-xs focus:ring-1 focus:ring-foreground outline-none"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">Tax Type</label>
                <select 
                  value={newTax.type}
                  onChange={e => setNewTax({...newTax, type: e.target.value as any})}
                  className="w-full bg-background border border-border p-3 text-xs focus:ring-1 focus:ring-foreground outline-none"
                >
                  <option value="VAT">VAT</option>
                  <option value="GST">GST</option>
                  <option value="Service Tax">Service Tax</option>
                  <option value="Sales Tax">Sales Tax</option>
                </select>
              </div>
            </div>
            <div className="flex gap-3 mt-8">
              <button 
                onClick={handleCreateTaxClassic}
                className="flex-1 py-3 bg-emerald-600 text-white text-[11px] font-bold uppercase tracking-widest hover:bg-emerald-700 transition-all"
              >
                Create Tax Rate
              </button>
              <button 
                onClick={() => setShowAddForm(false)}
                className="px-6 py-3 border border-border text-[11px] font-bold uppercase tracking-widest hover:bg-foreground/5 transition-all"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="bg-card border border-border shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-muted/95 backdrop-blur-sm z-20 shadow-sm border-b border-border">
                <tr>
                  <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest">Tax Name</th>
                  <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest">Type</th>
                  <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest">Rate (%)</th>
                  <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest">Status</th>
                  <th className="px-6 py-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {taxRates.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-xs text-gray-500 uppercase tracking-widest">
                      {loading ? 'Scanning Compliance Database...' : 'No tax rates defined'}
                    </td>
                  </tr>
                ) : (
                  taxRates.map(tax => (
                    <tr key={tax.id} className="hover:bg-foreground/5 transition-colors group">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded bg-foreground/10 flex items-center justify-center">
                            <Percent className="w-4 h-4 text-emerald-500" />
                          </div>
                          <span className="text-xs font-bold text-foreground uppercase tracking-wider">{tax.name}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-[10px] font-medium text-gray-500 uppercase px-2 py-1 bg-muted rounded">{tax.type}</span>
                      </td>
                      <td className="px-6 py-4 font-mono text-sm text-foreground">{tax.rate}%</td>
                      <td className="px-6 py-4">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(tax)}
                          disabled={togglingId === tax.id}
                          className={`text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded cursor-pointer ${tax.isActive ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500'}`}
                        >
                          {tax.isActive ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditTaxModal(tax)}
                            className="text-gray-400 hover:text-emerald-500 p-2 transition-colors cursor-pointer"
                            title="Edit"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(tax)}
                            className="text-gray-400 hover:text-red-500 p-2 transition-colors cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-6 bg-emerald-500/5 border border-emerald-500/20 rounded-lg space-y-2">
            <h4 className="text-[10px] text-emerald-600 font-bold uppercase tracking-widest">Automatic Calculation</h4>
            <p className="text-[11px] text-gray-500">Tax is automatically applied to Sales and Purchase vouchers based on line item percentages.</p>
          </div>
          <div className="p-6 bg-blue-500/5 border border-blue-500/20 rounded-lg space-y-2">
            <h4 className="text-[10px] text-blue-600 font-bold uppercase tracking-widest">Tax Reports</h4>
            <p className="text-[11px] text-gray-500">Generate VAT-6.3 and GST summaries automatically from your transaction history.</p>
          </div>
          <div className="p-6 bg-purple-500/5 border border-purple-500/20 rounded-lg space-y-2">
            <h4 className="text-[10px] text-purple-600 font-bold uppercase tracking-widest">Cloud Sync</h4>
            <p className="text-[11px] text-gray-500">All tax data is encrypted and synced with your company records for audit compliance.</p>
          </div>
        </div>
      </div>

      {taxFormModal}
      {deleteConfirmModal}
    </div>
  );
}
