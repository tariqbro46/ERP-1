import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Search,
  Printer,
  Download,
  MessageSquare,
  Phone,
  Mail,
  CheckCircle2,
  RefreshCw,
  FileText,
  Settings2,
  ExternalLink,
  Copy,
  Check,
  Send,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { erpService } from '../services/erpService';
import { EditableHeader } from './EditableHeader';
import { SkeletonLoader } from './SkeletonLoader';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { formatCurrency, cn, ensureDate } from '../lib/utils';
import { buildReportPrintHtml, executePrint, printUtils, type ReportPrintRow } from '../utils/printUtils';
import { exportToCSV } from '../utils/exportUtils';
import {
  formatBdAmount,
  formatStatementDate,
  resolveReportCurrency,
} from '../utils/reports/financialStatementReports';
import { DuePaymentAlertsWorkbench, DueCustomerRow } from './reports/DuePaymentAlertsWorkbench';

interface MessageTemplates {
  whatsapp: string;
  sms: string;
  emailSubject: string;
  emailBody: string;
}

const DEFAULT_TEMPLATES: MessageTemplates = {
  whatsapp: `সুপ্রিয় {{customerName}},\n{{companyName}} থেকে বিনীতভাবে জানানো যাচ্ছে যে, আপনার পূর্বের বিল বাবদ মোট বকেয়া পাওনা ৳{{dueAmount}} টাকা।\n\nঅনুগ্রহ করে দ্রুততম সময়ের মধ্যে বকেয়া পরিশোধ করার জন্য অনুরোধ করা হলো।\n\nযেকোনো সহযোগিতার জন্য যোগাযোগ করুন: {{contactPhone}}\nধন্যবাদান্তে,\n{{companyName}}`,
  sms: `Priyo {{customerName}}, {{companyName}} er bokeya paona ৳{{dueAmount}} tk druto porishodh korar onurodh roilo. Helpline: {{contactPhone}}`,
  emailSubject: `বকেয়া পরিশোধের তাগাদাপত্র / Payment Due Reminder - {{companyName}}`,
  emailBody: `সম্মানিত {{customerName}},\n\nশুভেচ্ছা গ্রহণ করবেন। {{companyName}}-এর সাথে ব্যবসায়িক সম্পর্ক বজায় রাখার জন্য আপনাকে ধন্যবাদ।\n\nআপনার অবগতির জন্য জানানো যাচ্ছে যে, আপনার হিসাব বিবরণী অনুযায়ী বর্তমান বকেয়া পাওনা মোট ৳{{dueAmount}} টাকা (গত {{daysOverdue}} দিন যাবৎ বকেয়া)।\n\nউক্ত বকেয়া অর্থ দ্রুত পরিশোধ করে ব্যবসায়িক লেনদেন সচল রাখতে আপনার আন্তরিক সহযোগিতা কামনা করছি।\n\nবকেয়া বিবরণ:\n- কাস্টমার নাম: {{customerName}}\n- বকেয়ার পরিমাণ: ৳{{dueAmount}}\n- যোগাযোগের নম্বর: {{contactPhone}}\n\nধন্যবাদান্তে,\n{{companyName}}`,
};

const EXCLUDED_GROUP_IDS = new Set([
  'g_cash',
  'g_bank',
  'g_fixed_assets',
  'g_stock',
  'g_capital',
  'g_loans',
  'g_direct_exp',
  'g_indirect_exp',
  'g_direct_inc',
  'g_indirect_inc',
  'g_sales',
  'g_purchase',
]);

const EXCLUDED_GROUP_REGEX = /\b(cash|bank|fixed asset|stock|inventory|expense|income|sales|purchase|capital|reserve|loan|overdraft|bank od|duties|taxes)\b/i;
const DEBTOR_GROUP_REGEX = /debtor|customer|client|receivable|দেনাদার/i;
const CREDITOR_GROUP_REGEX = /creditor|supplier|vendor|payable|পাওনাদার|সরবরাহকারী/i;

export function DuePaymentAlerts() {
  const navigate = useNavigate();
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();

  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_due_payment') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = useCallback(() => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_due_payment', String(next));
      } catch {}
      return next;
    });
  }, []);

  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState<DueCustomerRow[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [partyTypeFilter, setPartyTypeFilter] = useState<'receivable' | 'payable' | 'all'>('receivable');
  const [ageFilter, setAgeFilter] = useState<'all' | 'critical' | 'medium' | 'low'>('all');
  const [contactFilter, setContactFilter] = useState<'all' | 'has_phone' | 'has_email'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'done'>('all');

  // Modal states
  const [activeNoticeCustomer, setActiveNoticeCustomer] = useState<DueCustomerRow | null>(null);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isSmsDialogCustomer, setIsSmsDialogCustomer] = useState<DueCustomerRow | null>(null);
  const [smsCopied, setSmsCopied] = useState(false);
  const [whatsappCustomer, setWhatsappCustomer] = useState<DueCustomerRow | null>(null);
  const [whatsappCopied, setWhatsappCopied] = useState(false);

  const templateStorageKey = `due_payment_templates_${user?.companyId || 'default'}`;
  const [templates, setTemplates] = useState<MessageTemplates>(() => {
    try {
      const stored = localStorage.getItem(templateStorageKey);
      return stored ? { ...DEFAULT_TEMPLATES, ...JSON.parse(stored) } : DEFAULT_TEMPLATES;
    } catch {
      return DEFAULT_TEMPLATES;
    }
  });

  const todayDateStr = new Date().toISOString().slice(0, 10);
  const followUpStorageKey = `due_followups_${user?.companyId || 'default'}_${todayDateStr}`;
  const [followedUpIds, setFollowedUpIds] = useState<Record<string, boolean>>(() => {
    try {
      const stored = localStorage.getItem(followUpStorageKey);
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  });

  const persistFollowUps = useCallback(
    (next: Record<string, boolean>) => {
      try {
        localStorage.setItem(followUpStorageKey, JSON.stringify(next));
      } catch (e) {
        console.error('LocalStorage write error:', e);
      }
    },
    [followUpStorageKey]
  );

  const toggleFollowUp = useCallback(
    (id: string) => {
      setFollowedUpIds((prev) => {
        const next = { ...prev, [id]: !prev[id] };
        persistFollowUps(next);
        return next;
      });
    },
    [persistFollowUps]
  );

  const markFollowedUp = useCallback(
    (id: string) => {
      setFollowedUpIds((prev) => {
        if (prev[id]) return prev;
        const next = { ...prev, [id]: true };
        persistFollowUps(next);
        return next;
      });
    },
    [persistFollowUps]
  );

  const saveTemplates = (newTemplates: MessageTemplates) => {
    setTemplates(newTemplates);
    try {
      localStorage.setItem(templateStorageKey, JSON.stringify(newTemplates));
    } catch (e) {
      console.error('LocalStorage template save error:', e);
    }
    setIsTemplateModalOpen(false);
  };

  const loadDueData = useCallback(async () => {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const cachedVouchers = erpService.getCachedCollectionSnapshot('vouchers', user.companyId);
      const [ledgers, ledgerGroups, vouchers] = await Promise.all([
        erpService.getLedgers(user.companyId),
        erpService.getLedgerGroups(user.companyId),
        cachedVouchers
          ? Promise.resolve(cachedVouchers)
          : erpService.getRecentVouchers(user.companyId, 100).catch(() => []),
      ]);

      const groupById = new Map<string, any>();
      const groupByName = new Map<string, any>();
      (ledgerGroups || []).forEach((g: any) => {
        if (g?.id) groupById.set(g.id, g);
        if (g?.name) groupByName.set(String(g.name).trim().toLowerCase(), g);
      });

      const classifyPartyGroup = (ledger: any) => {
        const visited = new Set<string>();
        const ids: string[] = [];
        const names: string[] = [];

        const rawDirectName = String(ledger.group_name || ledger.ledger_groups?.name || '').trim();
        if (rawDirectName) names.push(rawDirectName);

        const rawGroupId = ledger.group_id || ledger.parent_group_id || '';
        let current: any =
          (rawGroupId ? groupById.get(rawGroupId) : null) ||
          (rawDirectName ? groupByName.get(rawDirectName.toLowerCase()) : null);

        if (rawGroupId) ids.push(String(rawGroupId));

        while (current && current.id && !visited.has(current.id)) {
          visited.add(current.id);
          ids.push(String(current.id));
          if (current.name) names.push(String(current.name));
          current = current.parent_id ? groupById.get(current.parent_id) : null;
        }

        const isExcluded =
          ids.some((id) => EXCLUDED_GROUP_IDS.has(id.toLowerCase())) ||
          names.some((n) => EXCLUDED_GROUP_REGEX.test(n));

        const isDebtorGroup =
          ids.some((id) => id.toLowerCase() === 'g_debtors') ||
          names.some((n) => DEBTOR_GROUP_REGEX.test(n));

        const isCreditorGroup =
          ids.some((id) => id.toLowerCase() === 'g_creditors') ||
          names.some((n) => CREDITOR_GROUP_REGEX.test(n));

        return { isExcluded, isDebtorGroup, isCreditorGroup };
      };

      const now = new Date();
      const dueList: DueCustomerRow[] = [];

      (ledgers || []).forEach((ledger: any) => {
        const balance = Number(ledger.current_balance ?? ledger.opening_balance ?? 0);
        if (Math.abs(balance) <= 0.005) return;

        const { isExcluded, isDebtorGroup, isCreditorGroup } = classifyPartyGroup(ledger);
        if (isExcluded) return;

        let partyType: 'receivable' | 'payable' | null = null;
        if (isDebtorGroup && balance > 0.005) {
          partyType = 'receivable';
        } else if (isCreditorGroup && balance < -0.005) {
          partyType = 'payable';
        }
        if (!partyType) return;

        const matchedVouchers = (vouchers || []).filter(
          (v: any) =>
            v.party_ledger_id === ledger.id ||
            v.ledger_id === ledger.id ||
            (v.party_name && v.party_name === ledger.name) ||
            (Array.isArray(v.voucher_entries) &&
              v.voucher_entries.some((e: any) => e.ledger_id === ledger.id))
        );

        const preferredType = partyType === 'receivable' ? 'Sales' : 'Purchase';
        const typedVouchers = matchedVouchers
          .filter((v: any) => v.v_type === preferredType)
          .sort((a: any, b: any) => String(b.v_date || '').localeCompare(String(a.v_date || '')));
        const allSorted = matchedVouchers
          .slice()
          .sort((a: any, b: any) => String(b.v_date || '').localeCompare(String(a.v_date || '')));

        const lastVoucher = typedVouchers[0] || allSorted[0];
        const creditDays = Number(ledger.credit_period || ledger.credit_days || 0) || 0;

        let daysOverdue = 0;
        let ageBasis: DueCustomerRow['age_basis'] = 'current';

        if (lastVoucher?.due_date) {
          const dueDate = ensureDate(lastVoucher.due_date);
          if (!isNaN(dueDate.getTime())) {
            daysOverdue = Math.max(0, Math.floor((now.getTime() - dueDate.getTime()) / 86400000));
            ageBasis = 'due_date';
          }
        } else if (lastVoucher?.v_date) {
          const vDate = ensureDate(lastVoucher.v_date);
          if (!isNaN(vDate.getTime())) {
            const elapsed = Math.max(0, Math.floor((now.getTime() - vDate.getTime()) / 86400000));
            daysOverdue = Math.max(0, elapsed - creditDays);
            ageBasis = 'invoice';
          }
        } else if (ledger.opening_date || ledger.created_at || ledger.createdAt) {
          const baseDate = ensureDate(ledger.opening_date || ledger.created_at || ledger.createdAt);
          if (!isNaN(baseDate.getTime())) {
            const elapsed = Math.max(0, Math.floor((now.getTime() - baseDate.getTime()) / 86400000));
            daysOverdue = Math.max(0, elapsed - creditDays);
            ageBasis = 'opening';
          }
        }

        let urgency: 'low' | 'medium' | 'critical' = 'low';
        if (daysOverdue > 30) {
          urgency = 'critical';
        } else if (daysOverdue >= 15) {
          urgency = 'medium';
        }

        dueList.push({
          id: ledger.id,
          name: ledger.name,
          group_name:
            ledger.group_name ||
            ledger.ledger_groups?.name ||
            (partyType === 'payable' ? 'Sundry Creditors' : 'Sundry Debtors'),
          phone: ledger.primary_mobile || ledger.contact_phone || ledger.phone || '',
          email: ledger.email || ledger.contact_email || '',
          address: ledger.address || '',
          due_amount: Math.abs(balance),
          credit_limit: ledger.credit_limit,
          last_invoice_date: lastVoucher?.v_date,
          days_overdue: daysOverdue,
          urgency,
          party_type: partyType,
          age_basis: ageBasis,
        });
      });

      dueList.sort((a, b) => b.due_amount - a.due_amount);
      setCustomers(dueList);
    } catch (err) {
      console.error('Error calculating due payment data:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.companyId]);

  useEffect(() => {
    loadDueData();
  }, [loadDueData]);

  const cleanPhoneNumber = (rawPhone: string) => {
    let clean = (rawPhone || '').replace(/[^0-9]/g, '');
    if (!clean) return '';
    if (clean.startsWith('01') && clean.length === 11) {
      clean = '880' + clean.slice(1);
    }
    return clean;
  };

  const compileMessage = (template: string, customer: DueCustomerRow) => {
    const compName = (settings as any).companyName || 'TallyFlow ERP';
    const compPhone = (settings as any).companyPhone || user?.email || '';
    return template
      .replace(/{{customerName}}/g, customer.name)
      .replace(/{{companyName}}/g, compName)
      .replace(/{{dueAmount}}/g, customer.due_amount.toLocaleString())
      .replace(/{{daysOverdue}}/g, customer.days_overdue.toString())
      .replace(/{{contactPhone}}/g, compPhone);
  };

  const openWhatsAppDialog = useCallback((customer: DueCustomerRow) => {
    setWhatsappCustomer(customer);
    setWhatsappCopied(false);
  }, []);

  const openSmsDialog = useCallback((customer: DueCustomerRow) => {
    setIsSmsDialogCustomer(customer);
    setSmsCopied(false);
  }, []);

  const launchNativeSms = (customer: DueCustomerRow) => {
    const phone = cleanPhoneNumber(customer.phone);
    const msg = compileMessage(templates.sms, customer);
    const smsUrl = `sms:${phone}?body=${encodeURIComponent(msg)}`;
    window.location.href = smsUrl;
    markFollowedUp(customer.id);
  };

  const sendEmail = (customer: DueCustomerRow) => {
    const subject = compileMessage(templates.emailSubject, customer);
    const body = compileMessage(templates.emailBody, customer);
    const mailto = `mailto:${customer.email || ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = mailto;
    markFollowedUp(customer.id);
  };

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (partyTypeFilter !== 'all' && c.party_type !== partyTypeFilter) return false;

      const search = searchTerm.toLowerCase();
      const matchSearch =
        !searchTerm ||
        c.name.toLowerCase().includes(search) ||
        c.phone.includes(search) ||
        c.email.toLowerCase().includes(search) ||
        c.group_name.toLowerCase().includes(search);
      if (!matchSearch) return false;

      if (ageFilter === 'critical' && c.days_overdue <= 30) return false;
      if (ageFilter === 'medium' && (c.days_overdue < 15 || c.days_overdue > 30)) return false;
      if (ageFilter === 'low' && c.days_overdue >= 15) return false;

      if (contactFilter === 'has_phone' && !c.phone) return false;
      if (contactFilter === 'has_email' && !c.email) return false;

      const isDone = !!followedUpIds[c.id];
      if (statusFilter === 'pending' && isDone) return false;
      if (statusFilter === 'done' && !isDone) return false;

      return true;
    });
  }, [customers, partyTypeFilter, searchTerm, ageFilter, contactFilter, statusFilter, followedUpIds]);

  const scopedParties = useMemo(() => {
    if (partyTypeFilter === 'all') return customers;
    return customers.filter((c) => c.party_type === partyTypeFilter);
  }, [customers, partyTypeFilter]);

  const totalReceivable = useMemo(() => {
    return scopedParties.reduce((sum, c) => sum + c.due_amount, 0);
  }, [scopedParties]);

  const criticalDueCount = useMemo(() => {
    return scopedParties.filter((c) => c.days_overdue > 30).length;
  }, [scopedParties]);

  const completedFollowUps = useMemo(() => {
    return scopedParties.filter((c) => !!followedUpIds[c.id]).length;
  }, [scopedParties, followedUpIds]);

  const handleExportCSV = () => {
    const exportData = filteredCustomers.map((c, idx) => ({
      SL: idx + 1,
      'Party Name': c.name,
      'Party Type': c.party_type === 'payable' ? t('dueWb.payableTag') : t('dueWb.receivableTag'),
      'Account Group': c.group_name,
      'Phone / Mobile': c.phone || 'N/A',
      Email: c.email || 'N/A',
      'Due Amount': c.due_amount,
      'Days Overdue': c.days_overdue,
      'Urgency Status': c.urgency.toUpperCase(),
      'Followed Up Today': followedUpIds[c.id] ? 'YES' : 'NO',
    }));
    exportToCSV(
      `Due_Payment_Alerts_${todayDateStr}`,
      t('dueWb.title'),
      exportData,
      [
        'Party Name',
        'Party Type',
        'Phone / Mobile',
        'Email',
        'Due Amount',
        'Days Overdue',
        'Urgency Status',
        'Followed Up Today',
      ],
      settings
    );
  };

  const handlePrint = () => {
    const curr = resolveReportCurrency(settings, company);
    const totalFilteredDue = filteredCustomers.reduce((sum, c) => sum + (Number(c.due_amount) || 0), 0);
    const subtitleParts = [
      `As on ${formatStatementDate(todayDateStr || new Date().toISOString().split('T')[0], settings.dateFormat)}`,
      partyTypeFilter !== 'all'
        ? `Type: ${partyTypeFilter === 'payable' ? t('dueWb.payableTag') : t('dueWb.receivableTag')}`
        : 'All Parties',
      ageFilter !== 'all' ? `Ageing: ${ageFilter}` : '',
      contactFilter !== 'all' ? `Contact: ${contactFilter.replace(/_/g, ' ')}` : '',
      statusFilter !== 'all' ? `Follow-up: ${statusFilter}` : '',
      searchTerm.trim() ? `Search: ${searchTerm.trim()}` : '',
    ].filter(Boolean);

    const rows: ReportPrintRow[] = filteredCustomers.map((c, idx) => ({
      cells: [
        String(idx + 1),
        c.name || '—',
        c.party_type === 'payable' ? t('dueWb.payableTag') : t('dueWb.receivableTag'),
        c.group_name || '—',
        c.phone || '—',
        c.email || '—',
        `${Number(c.days_overdue || 0)}d`,
        formatBdAmount(Number(c.due_amount || 0)),
      ],
    }));

    if (filteredCustomers.length > 0) {
      rows.push({
        cells: [
          '',
          'Grand Total',
          `${filteredCustomers.length} Parties`,
          '',
          '',
          '',
          '',
          `${curr} ${formatBdAmount(totalFilteredDue)}`,
        ],
        isTotal: true,
      });
    }

    const html = buildReportPrintHtml({
      title: t('dueWb.title'),
      subtitle: subtitleParts.join(' | '),
      settings,
      company,
      orientation: 'landscape',
      summaryCards: [
        { label: 'Parties Shown', value: String(filteredCustomers.length) },
        { label: `Total Due (${curr})`, value: `${curr} ${formatBdAmount(totalFilteredDue)}` },
        { label: 'Critical (>30d)', value: String(criticalDueCount) },
        { label: 'Followed Up Today', value: String(completedFollowUps) },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '4%' },
            { label: 'Party Name', align: 'left', width: '21%' },
            { label: 'Type', align: 'left', width: '9%' },
            { label: 'Group', align: 'left', width: '16%' },
            { label: 'Phone', align: 'left', width: '12%' },
            { label: 'Email', align: 'left', width: '16%' },
            { label: 'Overdue', align: 'right', width: '8%' },
            { label: `Due Amount (${curr})`, align: 'right', width: '14%' },
          ],
          rows,
          emptyMessage: 'No overdue parties match the selected filters',
        },
      ],
    });
    executePrint(html);
  };

  const handleOpenLedger = useCallback(
    (ledgerId: string) => {
      navigate(`/reports/ledger?ledgerId=${ledgerId}`);
    },
    [navigate]
  );

  const isModalOpen = Boolean(
    activeNoticeCustomer || isTemplateModalOpen || isSmsDialogCustomer || whatsappCustomer
  );

  const whatsappUrl = useMemo(() => {
    if (!whatsappCustomer) return '';
    const phone = cleanPhoneNumber(whatsappCustomer.phone);
    const msg = compileMessage(templates.whatsapp, whatsappCustomer);
    return phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [whatsappCustomer, templates.whatsapp]);

  return (
    <>
      {isWorkbenchMode ? (
        <DuePaymentAlertsWorkbench
          loading={loading}
          searchTerm={searchTerm}
          onSearchTermChange={setSearchTerm}
          partyTypeFilter={partyTypeFilter}
          onPartyTypeFilterChange={setPartyTypeFilter}
          ageFilter={ageFilter}
          onAgeFilterChange={setAgeFilter}
          contactFilter={contactFilter}
          onContactFilterChange={setContactFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          filteredCustomers={filteredCustomers}
          followedUpIds={followedUpIds}
          stripeView={stripeView}
          onToggleStripeView={toggleStripeView}
          onToggleFollowUp={toggleFollowUp}
          onOpenWhatsApp={openWhatsAppDialog}
          onOpenSms={openSmsDialog}
          onSendEmail={sendEmail}
          onOpenNotice={setActiveNoticeCustomer}
          onOpenLedger={handleOpenLedger}
          onOpenTemplates={() => setIsTemplateModalOpen(true)}
          onPrint={handlePrint}
          onExportCSV={handleExportCSV}
          onRefresh={loadDueData}
          isModalOpen={isModalOpen}
        />
      ) : (
        <div className="flex flex-col h-full bg-background text-foreground select-none overflow-hidden">
          <div className="shrink-0 border-b border-border bg-card shadow-xs sticky top-0 z-30 p-4 lg:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => navigate(-1)}
                  className="p-2 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                  title={t('common.back')}
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div>
                  <div className="flex items-center gap-2">
                    <EditableHeader
                      pageId="due_payment_alerts"
                      defaultTitle={t('dueWb.title')}
                      className="text-base lg:text-lg font-black tracking-tight"
                    />
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                      {t('dueWb.badge')}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">{t('dueWb.subtitle')}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => setIsTemplateModalOpen(true)}
                  className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>{t('dueWb.templateConfig')}</span>
                </button>
                <button
                  onClick={handlePrint}
                  className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t('dueWb.printReport')}</span>
                </button>
                <button
                  onClick={handleExportCSV}
                  className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('dueWb.exportCsv')}</span>
                </button>
                <button
                  onClick={loadDueData}
                  className="p-1.5 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                  title={t('wb.refresh')}
                >
                  <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div className="p-3 rounded-xl border border-border bg-background flex flex-col justify-between">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                  {partyTypeFilter === 'payable' ? t('dueWb.totalPayable') : t('dueWb.totalReceivable')}
                </span>
                <span
                  className={cn(
                    'text-base lg:text-lg font-black mt-1 tabular-nums',
                    partyTypeFilter === 'payable'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                  )}
                >
                  {formatCurrency(totalReceivable)}
                </span>
              </div>

              <div className="p-3 rounded-xl border border-border bg-background flex flex-col justify-between">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                  {t('dueWb.dueDebtors')}
                </span>
                <span className="text-base lg:text-lg font-black text-foreground mt-1 tabular-nums">
                  {scopedParties.length} {t('dueWb.accountsSuffix')}
                </span>
              </div>

              <div className="p-3 rounded-xl border border-rose-500/20 bg-rose-500/5 flex flex-col justify-between">
                <span className="text-[10px] uppercase font-bold text-rose-600 dark:text-rose-400 tracking-wider">
                  {t('dueWb.criticalOverdue')}
                </span>
                <span className="text-base lg:text-lg font-black text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
                  {criticalDueCount} {t('dueWb.overdueSuffix')}
                </span>
              </div>

              <div className="p-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 flex flex-col justify-between">
                <span className="text-[10px] uppercase font-bold text-emerald-600 dark:text-emerald-400 tracking-wider">
                  {t('dueWb.remindersSentToday')}
                </span>
                <span className="text-base lg:text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                  {completedFollowUps} / {scopedParties.length}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={t('dueWb.searchPlaceholder')}
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-background border border-border rounded-lg focus:outline-hidden focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
                <select
                  value={partyTypeFilter}
                  onChange={(e) => setPartyTypeFilter(e.target.value as 'receivable' | 'payable' | 'all')}
                  className="text-xs bg-background border border-border rounded-lg px-2.5 py-1.5 focus:outline-hidden font-medium shrink-0"
                >
                  <option value="receivable">{t('dueWb.typeReceivable')}</option>
                  <option value="payable">{t('dueWb.typePayable')}</option>
                  <option value="all">{t('dueWb.typeAll')}</option>
                </select>

                <select
                  value={ageFilter}
                  onChange={(e) => setAgeFilter(e.target.value as any)}
                  className="text-xs bg-background border border-border rounded-lg px-2.5 py-1.5 focus:outline-hidden font-medium shrink-0"
                >
                  <option value="all">{t('dueWb.ageAll')}</option>
                  <option value="critical">{t('dueWb.ageCritical')}</option>
                  <option value="medium">{t('dueWb.ageMedium')}</option>
                  <option value="low">{t('dueWb.ageLow')}</option>
                </select>

                <select
                  value={contactFilter}
                  onChange={(e) => setContactFilter(e.target.value as any)}
                  className="text-xs bg-background border border-border rounded-lg px-2.5 py-1.5 focus:outline-hidden font-medium shrink-0"
                >
                  <option value="all">{t('dueWb.contactAll')}</option>
                  <option value="has_phone">{t('dueWb.contactPhone')}</option>
                  <option value="has_email">{t('dueWb.contactEmail')}</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="text-xs bg-background border border-border rounded-lg px-2.5 py-1.5 focus:outline-hidden font-medium shrink-0"
                >
                  <option value="all">{t('dueWb.statusAll')}</option>
                  <option value="pending">{t('dueWb.statusPending')}</option>
                  <option value="done">{t('dueWb.statusDone')}</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 lg:p-6" id="due-payment-statement-table">
            {loading ? (
              <div className="py-20 text-center space-y-3">
                <SkeletonLoader rows={8} />
              </div>
            ) : filteredCustomers.length === 0 ? (
              <div className="py-20 text-center border border-dashed border-border rounded-xl space-y-3 bg-card/40">
                <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500/60 print:hidden" />
                <p className="text-sm font-bold text-foreground">{t('dueWb.emptyTitle')}</p>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  {t('dueWb.emptyHint')}
                </p>
              </div>
            ) : (
              <div className="border border-border rounded-xl bg-card overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-muted/80 backdrop-blur-md z-10 border-b border-border uppercase font-black tracking-wider text-[10px] text-muted-foreground shadow-xs">
                      <tr>
                        <th className="p-3 text-center w-12 align-middle">#</th>
                        <th className="p-3 align-middle">{t('dueWb.colParty')}</th>
                        <th className="p-3 align-middle">{t('dueWb.colContact')}</th>
                        <th className="p-3 text-right align-middle">{t('dueWb.colDueAmount')}</th>
                        <th className="p-3 text-center align-middle">{t('dueWb.colOverdueAge')}</th>
                        <th className="p-3 text-center align-middle">{t('dueWb.colStatus')}</th>
                        <th className="p-3 text-center w-48 align-middle print:hidden">{t('dueWb.colDispatch')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border font-medium">
                      {filteredCustomers.map((cust, idx) => {
                        const isFollowedUp = !!followedUpIds[cust.id];

                        return (
                          <tr
                            key={cust.id}
                            className={cn(
                              'transition-colors hover:bg-muted/40',
                              isFollowedUp && 'bg-emerald-500/5 opacity-85'
                            )}
                          >
                            <td className="p-3 text-center font-mono text-muted-foreground text-[11px] align-middle">
                              {idx + 1}
                            </td>

                            <td
                              className="p-3 align-middle cursor-pointer"
                              onClick={() => handleOpenLedger(cust.id)}
                            >
                              <div className="font-bold text-foreground flex items-center gap-1.5">
                                <span className="hover:text-primary transition-colors">{cust.name}</span>
                                {cust.days_overdue > 30 && (
                                  <span
                                    className="p-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 print:hidden"
                                    title={t('dueWb.urgentTag')}
                                  >
                                    <AlertTriangle className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-muted-foreground">
                                {cust.group_name} {cust.address ? `• ${cust.address}` : ''}
                              </div>
                            </td>

                            <td className="p-3 align-middle">
                              <div className="space-y-0.5">
                                {cust.phone ? (
                                  <div className="flex items-center gap-1 text-[11px] font-mono text-foreground">
                                    <Phone className="w-3 h-3 text-emerald-600 shrink-0 print:hidden" />
                                    <span>{cust.phone}</span>
                                  </div>
                                ) : (
                                  <span className="text-[10px] text-muted-foreground italic">
                                    {t('dueWb.noPhone')}
                                  </span>
                                )}
                                {cust.email && (
                                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground truncate max-w-[180px]">
                                    <Mail className="w-2.5 h-2.5 shrink-0 print:hidden" />
                                    <span>{cust.email}</span>
                                  </div>
                                )}
                              </div>
                            </td>

                            <td className="p-3 text-right align-middle">
                              <div
                                className={cn(
                                  'font-black font-mono text-sm tabular-nums',
                                  cust.party_type === 'payable'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                )}
                              >
                                {formatCurrency(cust.due_amount)}{' '}
                                <span className="text-[10px] font-bold">
                                  {cust.party_type === 'payable' ? 'Cr' : 'Dr'}
                                </span>
                              </div>
                              {cust.last_invoice_date && (
                                <div className="text-[10px] text-muted-foreground tabular-nums">
                                  {t('dueWb.invPrefix')}: {cust.last_invoice_date}
                                </div>
                              )}
                            </td>

                            <td className="p-3 text-center align-middle">
                              <span
                                className={cn(
                                  'inline-block px-2 py-0.5 rounded text-[10px] font-bold border tabular-nums',
                                  cust.urgency === 'critical'
                                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                                    : cust.urgency === 'medium'
                                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                                    : 'bg-muted text-muted-foreground border-border'
                                )}
                              >
                                {cust.days_overdue === 0
                                  ? t('dueWb.currentTag')
                                  : `${cust.days_overdue} ${t('dueWb.daysUnit')}`}
                                {cust.urgency === 'critical' ? ` (${t('dueWb.urgentTag')})` : ''}
                              </span>
                            </td>

                            <td className="p-3 text-center align-middle">
                              <button
                                onClick={() => toggleFollowUp(cust.id)}
                                className={cn(
                                  'inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-bold transition-all print:hidden',
                                  isFollowedUp
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                                )}
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{isFollowedUp ? t('dueWb.sent') : t('dueWb.pending')}</span>
                              </button>
                              <span className="hidden print:inline text-[10px] font-bold">
                                {isFollowedUp ? t('dueWb.sent') : t('dueWb.pending')}
                              </span>
                            </td>

                            <td className="p-3 text-center align-middle print:hidden">
                              <div className="flex items-center justify-center gap-1.5 print:hidden">
                                <button
                                  onClick={() => openWhatsAppDialog(cust)}
                                  className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-xs print:hidden"
                                  title={t('dueWb.sendWhatsapp')}
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  onClick={() => openSmsDialog(cust)}
                                  className="p-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-xs print:hidden"
                                  title={t('dueWb.sendSms')}
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  onClick={() => sendEmail(cust)}
                                  disabled={!cust.email}
                                  className={cn(
                                    'p-1.5 rounded-lg transition-colors shadow-xs print:hidden',
                                    cust.email
                                      ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                                      : 'bg-muted text-muted-foreground/40 cursor-not-allowed'
                                  )}
                                  title={t('dueWb.sendEmail')}
                                >
                                  <Mail className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  onClick={() => setActiveNoticeCustomer(cust)}
                                  className="p-1.5 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shadow-xs print:hidden"
                                  title={t('dueWb.noticeTitle')}
                                >
                                  <FileText className="w-3.5 h-3.5" />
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
          </div>
        </div>
      )}

      {/* WHATSAPP DISPATCH MODAL (Safe external anchor, zero window.open) */}
      <EnterpriseModal
        isOpen={Boolean(whatsappCustomer)}
        onClose={() => setWhatsappCustomer(null)}
        title={t('dueWb.whatsappTitle')}
        subtitle={whatsappCustomer?.name}
        icon={<MessageSquare className="w-4 h-4" />}
        size="md"
        footer={
          whatsappCustomer ? (
            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(compileMessage(templates.whatsapp, whatsappCustomer));
                  setWhatsappCopied(true);
                  setTimeout(() => setWhatsappCopied(false), 2000);
                }}
                className="flex-1 py-2 px-3 rounded-lg border border-border bg-background hover:bg-muted font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {whatsappCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{whatsappCopied ? t('dueWb.copied') : t('dueWb.copyMessage')}</span>
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  markFollowedUp(whatsappCustomer.id);
                  setWhatsappCustomer(null);
                }}
                className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t('dueWb.openWhatsApp')}</span>
              </a>
            </div>
          ) : undefined
        }
      >
        {whatsappCustomer && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-muted-foreground uppercase">
                {t('dueWb.whatsappRecipient')}
              </label>
              <div className="font-mono text-sm font-bold text-foreground p-2.5 rounded-lg bg-muted/40 border border-border tabular-nums">
                {whatsappCustomer.phone || t('dueWb.noPhone')}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-muted-foreground uppercase">
                {t('dueWb.whatsappMessage')}
              </label>
              <div className="p-3 rounded-lg bg-muted/30 border border-border text-xs leading-relaxed whitespace-pre-wrap">
                {compileMessage(templates.whatsapp, whatsappCustomer)}
              </div>
            </div>
          </div>
        )}
      </EnterpriseModal>

      {/* SMS PROTOCOL & COPY DIALOG MODAL */}
      <EnterpriseModal
        isOpen={Boolean(isSmsDialogCustomer)}
        onClose={() => setIsSmsDialogCustomer(null)}
        title={t('dueWb.smsTitle')}
        subtitle={isSmsDialogCustomer?.name}
        icon={<Phone className="w-4 h-4" />}
        size="md"
        footer={
          isSmsDialogCustomer ? (
            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(compileMessage(templates.sms, isSmsDialogCustomer));
                  setSmsCopied(true);
                  setTimeout(() => setSmsCopied(false), 2000);
                }}
                className="flex-1 py-2 px-3 rounded-lg border border-border bg-background hover:bg-muted font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {smsCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{smsCopied ? t('dueWb.copied') : t('dueWb.copyText')}</span>
              </button>

              <button
                type="button"
                onClick={() => launchNativeSms(isSmsDialogCustomer)}
                className="flex-1 py-2 px-3 rounded-lg bg-blue-600 text-white hover:bg-blue-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{t('dueWb.launchSmsApp')}</span>
              </button>
            </div>
          ) : undefined
        }
      >
        {isSmsDialogCustomer && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-muted-foreground uppercase">
                {t('dueWb.recipientMobile')}
              </label>
              <div className="font-mono text-sm font-bold text-foreground p-2.5 rounded-lg bg-muted/40 border border-border tabular-nums">
                {isSmsDialogCustomer.phone || t('dueWb.noPhone')}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-muted-foreground uppercase">
                {t('dueWb.smsContent')}
              </label>
              <div className="p-3 rounded-lg bg-muted/30 border border-border text-xs leading-relaxed whitespace-pre-wrap">
                {compileMessage(templates.sms, isSmsDialogCustomer)}
              </div>
            </div>
          </div>
        )}
      </EnterpriseModal>

      {/* FORMAL DUE DEMAND NOTICE & STATEMENT MODAL */}
      <EnterpriseModal
        isOpen={Boolean(activeNoticeCustomer)}
        onClose={() => setActiveNoticeCustomer(null)}
        title={t('dueWb.noticeTitle')}
        subtitle={activeNoticeCustomer?.name}
        icon={<FileText className="w-4 h-4" />}
        size="xl"
        headerExtra={
          <button
            type="button"
            onClick={() =>
              printUtils.printElement('formal-demand-notice-printable', t('dueWb.noticeTitle'), settings, company)
            }
            className="px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5 hover:bg-primary/90 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('dueWb.printNotice')}</span>
          </button>
        }
        footer={
          activeNoticeCustomer ? (
            <div className="flex flex-wrap items-center justify-between gap-3 w-full">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openWhatsAppDialog(activeNoticeCustomer)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-700 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{t('dueWb.sendWhatsapp')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openSmsDialog(activeNoticeCustomer)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-blue-700 cursor-pointer"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{t('dueWb.sendSms')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => sendEmail(activeNoticeCustomer)}
                  disabled={!activeNoticeCustomer.email}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{t('dueWb.sendEmail')}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setActiveNoticeCustomer(null)}
                className="px-4 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-bold cursor-pointer"
              >
                {t('common.close')}
              </button>
            </div>
          ) : undefined
        }
      >
        {activeNoticeCustomer && (
          <div className="space-y-6 text-foreground" id="formal-demand-notice-printable">
            <div className="border-b border-border pb-4 flex justify-between items-start">
              <div>
                <h2 className="text-lg font-black text-foreground uppercase tracking-tight">
                  {settings.companyName || 'TallyFlow ERP'}
                </h2>
                <p className="text-xs text-muted-foreground">{settings.companyAddress || ''}</p>
                {(settings as any).companyPhone && (
                  <p className="text-xs text-muted-foreground">{(settings as any).companyPhone}</p>
                )}
              </div>
              <div className="text-right">
                <span className="px-2.5 py-1 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold text-xs border border-rose-500/20">
                  {t('dueWb.demandNoticeBadge')}
                </span>
                <p className="text-[11px] text-muted-foreground mt-1 tabular-nums">{todayDateStr}</p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-muted/30 border border-border space-y-1">
              <p className="text-[10px] uppercase font-bold text-muted-foreground">{t('dueWb.toLabel')}</p>
              <p className="text-sm font-bold text-foreground">{activeNoticeCustomer.name}</p>
              {activeNoticeCustomer.address && (
                <p className="text-xs text-muted-foreground">{activeNoticeCustomer.address}</p>
              )}
              {activeNoticeCustomer.phone && (
                <p className="text-xs text-muted-foreground">{activeNoticeCustomer.phone}</p>
              )}
              {activeNoticeCustomer.email && (
                <p className="text-xs text-muted-foreground">{activeNoticeCustomer.email}</p>
              )}
            </div>

            <div className="space-y-3 text-xs leading-relaxed">
              <p className="font-bold text-sm text-foreground">
                {t('dueWb.noticeSubject').replace('{amount}', activeNoticeCustomer.due_amount.toLocaleString())}
              </p>
              <p>{t('dueWb.noticeSalutation')}</p>
              <p>
                {t('dueWb.noticeBody1')
                  .replace('{amount}', activeNoticeCustomer.due_amount.toLocaleString())
                  .replace('{days}', String(activeNoticeCustomer.days_overdue))}
              </p>
              <p>{t('dueWb.noticeBody2')}</p>
            </div>

            <div className="border border-border rounded-lg overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted text-muted-foreground uppercase text-[10px]">
                  <tr>
                    <th className="p-2.5 align-middle">{t('dueWb.accountHead')}</th>
                    <th className="p-2.5 text-center align-middle">{t('dueWb.overdueDaysCol')}</th>
                    <th className="p-2.5 text-right align-middle">{t('dueWb.totalOutstanding')}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-border font-bold">
                    <td className="p-2.5 align-middle">
                      {activeNoticeCustomer.name} ({activeNoticeCustomer.group_name})
                    </td>
                    <td className="p-2.5 text-center tabular-nums align-middle">
                      {activeNoticeCustomer.days_overdue} {t('dueWb.daysUnit')}
                    </td>
                    <td className="p-2.5 text-right tabular-nums text-rose-600 dark:text-rose-400 text-sm align-middle">
                      {formatCurrency(activeNoticeCustomer.due_amount)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="pt-10 flex justify-between items-end text-xs text-muted-foreground">
              <div className="border-t border-border pt-1 w-36 text-center">
                {t('dueWb.preparedBy')}
              </div>
              <div className="border-t border-border pt-1 w-36 text-center font-bold text-foreground">
                {t('dueWb.authorizedSign')}
              </div>
            </div>
          </div>
        )}
      </EnterpriseModal>

      {/* MESSAGE TEMPLATES CONFIGURATION MODAL */}
      {isTemplateModalOpen && (
        <TemplateConfigModal
          initialTemplates={templates}
          onSave={saveTemplates}
          onClose={() => setIsTemplateModalOpen(false)}
        />
      )}
    </>
  );
}

function TemplateConfigModal({
  initialTemplates,
  onSave,
  onClose,
}: {
  initialTemplates: MessageTemplates;
  onSave: (t: MessageTemplates) => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [form, setForm] = useState<MessageTemplates>(initialTemplates);
  const [activeTab, setActiveTab] = useState<'whatsapp' | 'sms' | 'email'>('whatsapp');

  return (
    <EnterpriseModal
      isOpen={true}
      onClose={onClose}
      title={t('dueWb.templateModalTitle')}
      subtitle={t('dueWb.templateModalSubtitle')}
      icon={<Settings2 className="w-4 h-4" />}
      size="lg"
      footer={
        <div className="flex justify-between items-center w-full">
          <button
            type="button"
            onClick={() => setForm(DEFAULT_TEMPLATES)}
            className="text-xs text-muted-foreground hover:text-foreground underline cursor-pointer"
          >
            {t('dueWb.resetDefaults')}
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-border bg-background hover:bg-muted text-xs font-bold cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => onSave(form)}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 shadow-xs cursor-pointer"
            >
              {t('dueWb.saveTemplates')}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="px-4 py-2.5 bg-muted/30 rounded-xl border border-border text-[11px] text-muted-foreground flex flex-wrap gap-2 items-center">
          <span className="font-bold">{t('dueWb.tagsLabel')}</span>
          <span className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">&#123;&#123;customerName&#125;&#125;</span>
          <span className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">&#123;&#123;dueAmount&#125;&#125;</span>
          <span className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">&#123;&#123;companyName&#125;&#125;</span>
          <span className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">&#123;&#123;daysOverdue&#125;&#125;</span>
          <span className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">&#123;&#123;contactPhone&#125;&#125;</span>
        </div>

        <div className="flex border-b border-border gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('whatsapp')}
            className={cn(
              'px-3 py-1.5 text-xs font-bold border-b-2 transition-colors cursor-pointer',
              activeTab === 'whatsapp'
                ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {t('dueWb.tabWhatsapp')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sms')}
            className={cn(
              'px-3 py-1.5 text-xs font-bold border-b-2 transition-colors cursor-pointer',
              activeTab === 'sms'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {t('dueWb.tabSms')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('email')}
            className={cn(
              'px-3 py-1.5 text-xs font-bold border-b-2 transition-colors cursor-pointer',
              activeTab === 'email'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {t('dueWb.tabEmail')}
          </button>
        </div>

        <div className="space-y-4 text-xs">
          {activeTab === 'whatsapp' && (
            <div className="space-y-2">
              <label className="text-[11px] font-bold text-foreground">{t('dueWb.whatsappBodyLabel')}</label>
              <textarea
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                rows={8}
                className="w-full p-3 bg-background border border-border rounded-lg text-xs leading-relaxed focus:outline-hidden focus:ring-1 focus:ring-primary"
              />
            </div>
          )}

          {activeTab === 'sms' && (
            <div className="space-y-2">
              <label className="text-[11px] font-bold text-foreground">{t('dueWb.smsBodyLabel')}</label>
              <textarea
                value={form.sms}
                onChange={(e) => setForm({ ...form, sms: e.target.value })}
                rows={5}
                className="w-full p-3 bg-background border border-border rounded-lg text-xs leading-relaxed focus:outline-hidden focus:ring-1 focus:ring-primary"
              />
              <p className="text-[10px] text-muted-foreground">{t('dueWb.smsLengthHint')}</p>
            </div>
          )}

          {activeTab === 'email' && (
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-foreground">{t('dueWb.emailSubjectLabel')}</label>
                <input
                  type="text"
                  value={form.emailSubject}
                  onChange={(e) => setForm({ ...form, emailSubject: e.target.value })}
                  className="w-full p-2.5 bg-background border border-border rounded-lg text-xs focus:outline-hidden focus:ring-1 focus:ring-primary"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-foreground">{t('dueWb.emailBodyLabel')}</label>
                <textarea
                  value={form.emailBody}
                  onChange={(e) => setForm({ ...form, emailBody: e.target.value })}
                  rows={8}
                  className="w-full p-3 bg-background border border-border rounded-lg text-xs leading-relaxed focus:outline-hidden focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </EnterpriseModal>
  );
}
