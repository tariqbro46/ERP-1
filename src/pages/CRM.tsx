import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  UserPlus,
  Phone,
  Mail,
  Search,
  Filter,
  TrendingUp,
  Clock,
  Check,
  Plus,
  Trash2,
  X,
  AlertTriangle,
  Loader2,
  ArrowRightCircle,
  ShoppingBag,
  MessageSquare,
} from 'lucide-react';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { Lead, Interaction } from '../types';
import { cn, formatNumber } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { EnterpriseModal } from '../components/ui/EnterpriseModal';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import {
  CRMConfigModal,
  CRMUiConfig,
  DEFAULT_CRM_CONFIG,
} from '../components/crm/CRMConfigModal';
import { CRMWorkbench } from '../components/crm/CRMWorkbench';
import { isVisibleFocusableElement } from '../components/voucher/types';

export default function CRM() {
  const { user, company } = useAuth();
  const { showNotification } = useNotification();
  const { t } = useLanguage();
  const settings = useSettings();
  const curr = settings.baseCurrencySymbol || '৳';
  const navigate = useNavigate();
  const isWorkbenchMode = settings.crmPageUiStyle === 'workbench';

  const [leads, setLeads] = useState<Lead[]>([]);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<Lead['status'] | 'All'>('All');
  const [sourceFilter, setSourceFilter] = useState('All');

  // Classic & shared states
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [newInteraction, setNewInteraction] = useState<{ type: Interaction['type']; details: string }>({
    type: 'Call',
    details: '',
  });
  const [savingClassicInteraction, setSavingClassicInteraction] = useState(false);

  // Workbench UI config & modals
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [leadForm, setLeadForm] = useState<{
    name: string;
    phone: string;
    email: string;
    source: string;
    status: Lead['status'];
    estimatedValue: string;
    notes: string;
  }>({
    name: '',
    phone: '',
    email: '',
    source: '',
    status: 'New',
    estimatedValue: '0',
    notes: '',
  });
  const [savingLead, setSavingLead] = useState(false);
  const [convertingLeadId, setConvertingLeadId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [deleting, setDeleting] = useState(false);

  const leadFormRef = useRef<HTMLFormElement>(null);
  const classicAddFormRef = useRef<HTMLFormElement>(null);
  const [savingClassicLead, setSavingClassicLead] = useState(false);
  const confirmDeleteBtnRef = useRef<HTMLButtonElement>(null);

  const configStorageKey = `crm_wb_cfg_${user?.companyId || 'default'}`;
  const [uiConfig, setUiConfig] = useState<CRMUiConfig>(() => {
    try {
      const saved = localStorage.getItem(`crm_wb_cfg_${user?.companyId || 'default'}`);
      return saved ? { ...DEFAULT_CRM_CONFIG, ...JSON.parse(saved) } : DEFAULT_CRM_CONFIG;
    } catch {
      return DEFAULT_CRM_CONFIG;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(configStorageKey);
      if (saved) {
        setUiConfig({ ...DEFAULT_CRM_CONFIG, ...JSON.parse(saved) });
      }
    } catch {}
  }, [configStorageKey]);

  const handleSaveConfig = (nextConfig: CRMUiConfig) => {
    setUiConfig(nextConfig);
    try {
      localStorage.setItem(configStorageKey, JSON.stringify(nextConfig));
    } catch {}
  };

  const statusColors: Record<string, string> = {
    New: 'bg-blue-500/10 text-blue-500 border-blue-500/20',
    Qualified: 'bg-purple-500/10 text-purple-500 border-purple-500/20',
    Proposal: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
    Negotiation: 'bg-indigo-500/10 text-indigo-500 border-indigo-500/20',
    Won: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
    Lost: 'bg-red-500/10 text-red-500 border-red-500/20',
  };

  const loadCRMData = useCallback(
    async (forceRefresh = false) => {
      if (!user?.companyId) return;
      setLoading(true);
      try {
        const [leadsData, interactionsData] = await Promise.all([
          erpService.getLeads(user.companyId, forceRefresh),
          erpService.getInteractions(user.companyId, forceRefresh),
        ]);
        setLeads(leadsData);
        setInteractions(interactionsData || []);
        setSelectedLead((prev) =>
          prev ? leadsData.find((l) => l.id === prev.id) || null : null
        );
      } catch (error) {
        console.error('Error loading CRM data:', error);
        showNotification('Failed to load leads', 'error');
      } finally {
        setLoading(false);
      }
    },
    [showNotification, user?.companyId]
  );

  useEffect(() => {
    loadCRMData(false);
  }, [loadCRMData]);

  const distinctSources = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => {
      if (l.source && l.source.trim()) {
        set.add(l.source.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return leads.filter((lead) => {
      const matchesSearch =
        !q ||
        (lead.name || '').toLowerCase().includes(q) ||
        (lead.phone || '').toLowerCase().includes(q) ||
        (lead.email || '').toLowerCase().includes(q) ||
        (lead.source || '').toLowerCase().includes(q) ||
        (lead.notes || '').toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'All' || lead.status === statusFilter;
      const matchesSource =
        sourceFilter === 'All' || (lead.source || '').trim() === sourceFilter;
      return matchesSearch && matchesStatus && matchesSource;
    });
  }, [leads, searchTerm, sourceFilter, statusFilter]);

  const executeDeleteLead = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await erpService.deleteLead(deleteTarget.id, user?.companyId);
      setLeads((prev) => prev.filter((l) => l.id !== deleteTarget.id));
      if (selectedLead?.id === deleteTarget.id) setSelectedLead(null);
      showNotification(t('crmWb.leadDeleted'));
      setDeleteTarget(null);
    } catch (error) {
      showNotification('Failed to delete lead', 'error');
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

  const handleUpdateStatus = async (leadId: string, newStatus: Lead['status']) => {
    try {
      await erpService.updateLead(leadId, { status: newStatus }, user?.companyId);
      setLeads((prev) =>
        prev.map((l) => (l.id === leadId ? { ...l, status: newStatus } : l))
      );
      setSelectedLead((prev) =>
        prev && prev.id === leadId ? { ...prev, status: newStatus } : prev
      );
      showNotification('Status updated');
    } catch (error) {
      showNotification('Failed to update status', 'error');
    }
  };

  const handleAddInteraction = async (
    leadId: string,
    type: Interaction['type'],
    details: string
  ) => {
    if (!user?.companyId || !details.trim()) return;
    const nowIso = new Date().toISOString();
    const id = await erpService.addInteraction({
      companyId: user.companyId,
      leadId,
      userId: user.uid,
      userName: user.displayName || user.email || 'User',
      type,
      details: details.trim(),
      date: nowIso,
    });
    if (id) {
      const created: Interaction = {
        id,
        companyId: user.companyId,
        leadId,
        userId: user.uid,
        userName: user.displayName || user.email || 'User',
        type,
        details: details.trim(),
        date: nowIso,
        createdAt: nowIso,
      };
      setInteractions((prev) => [created, ...prev]);
      setLeads((prev) =>
        prev.map((l) => (l.id === leadId ? { ...l, lastContactDate: nowIso } : l))
      );
      setSelectedLead((prev) =>
        prev && prev.id === leadId ? { ...prev, lastContactDate: nowIso } : prev
      );
      showNotification(t('crmWb.interactionAdded'));
    }
  };

  const handleDeleteInteraction = async (interactionId: string) => {
    try {
      await erpService.deleteInteraction(interactionId, user?.companyId);
      setInteractions((prev) => prev.filter((i) => i.id !== interactionId));
      showNotification(t('crmWb.interactionDeleted'));
    } catch (error) {
      showNotification('Failed to delete interaction', 'error');
    }
  };

  const handleConvertToLedger = async (lead: Lead) => {
    if (!user?.companyId || convertingLeadId) return;
    setConvertingLeadId(lead.id);
    try {
      const [existingLedgers, groups] = await Promise.all([
        erpService.getLedgers(user.companyId),
        erpService.getLedgerGroups(user.companyId),
      ]);

      const normalizedName = (lead.name || '').trim().toLowerCase();
      let targetLedger = existingLedgers.find(
        (l) => (l.name || '').trim().toLowerCase() === normalizedName
      );

      if (!targetLedger) {
        const debtorsGroup = groups.find(
          (g: any) =>
            g.id === 'g_debtors' ||
            String(g.name || '').toLowerCase().includes('sundry debtor')
        );
        targetLedger = await erpService.createLedger(user.companyId, {
          name: lead.name.trim(),
          group_id: debtorsGroup?.id || 'g_debtors',
          group_name: debtorsGroup?.name || 'Sundry Debtors',
          nature: debtorsGroup?.nature || 'Asset',
          primary_mobile: lead.phone || '',
          contact_phone: lead.phone || '',
          email: lead.email || '',
          opening_balance: 0,
        });
      }

      if (targetLedger?.id) {
        const nextUpdates: Partial<Lead> = {
          convertedLedgerId: targetLedger.id,
          convertedLedgerName: targetLedger.name,
          status: lead.status === 'New' ? 'Qualified' : lead.status,
        };
        await erpService.updateLead(lead.id, nextUpdates, user.companyId);
        setLeads((prev) =>
          prev.map((l) => (l.id === lead.id ? { ...l, ...nextUpdates } : l))
        );
        setSelectedLead((prev) =>
          prev && prev.id === lead.id ? { ...prev, ...nextUpdates } : prev
        );
        showNotification(
          t('crmWb.ledgerConvertedSuccess', { name: targetLedger.name })
        );
      }
    } catch (error: any) {
      console.error('Convert lead to ledger error:', error);
      showNotification(error?.message || t('crmWb.ledgerConvertFailed'), 'error');
    } finally {
      setConvertingLeadId(null);
    }
  };

  const handleCreateOrderFromLead = (lead: Lead) => {
    navigate('/production/orders/new', {
      state: {
        prefillClientId: lead.convertedLedgerId || '',
        prefillClientName: lead.name || '',
        prefillNotes: lead.notes || '',
        prefillOrderType: 'Production' as const,
        leadId: lead.id,
      },
    });
  };

  const openAddLeadModal = () => {
    setEditingLead(null);
    setLeadForm({
      name: '',
      phone: '',
      email: '',
      source: 'Direct',
      status: 'New',
      estimatedValue: '0',
      notes: '',
    });
    setLeadModalOpen(true);
  };

  const openEditLeadModal = (lead: Lead) => {
    setEditingLead(lead);
    setLeadForm({
      name: lead.name || '',
      phone: lead.phone || '',
      email: lead.email || '',
      source: lead.source || '',
      status: lead.status || 'New',
      estimatedValue: String(Number(lead.estimatedValue) || 0),
      notes: lead.notes || '',
    });
    setLeadModalOpen(true);
  };

  const handleSaveLeadModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || !leadForm.name.trim()) return;
    setSavingLead(true);
    try {
      const payload: Partial<Lead> = {
        companyId: user.companyId,
        name: leadForm.name.trim(),
        phone: leadForm.phone.trim(),
        email: leadForm.email.trim(),
        source: leadForm.source.trim() || 'Direct',
        status: leadForm.status,
        estimatedValue: parseFloat(leadForm.estimatedValue) || 0,
        notes: leadForm.notes.trim(),
      };
      if (editingLead) {
        await erpService.updateLead(editingLead.id, payload, user.companyId);
        showNotification(t('crmWb.leadUpdated'));
      } else {
        await erpService.createLead(payload);
        showNotification(t('crmWb.leadAdded'));
      }
      setLeadModalOpen(false);
      setEditingLead(null);
      await loadCRMData(false);
    } catch (error) {
      showNotification('Failed to save lead', 'error');
    } finally {
      setSavingLead(false);
    }
  };

  const handleModalFormEnter = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.tagName === 'TEXTAREA' || target?.tagName === 'BUTTON') return;
    const formEl = leadFormRef.current;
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

  const handleClassicAddFormEnter = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.tagName === 'TEXTAREA' || target?.tagName === 'BUTTON') return;
    const formEl = classicAddFormRef.current;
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

  // Exports
  const reportSubtitle = [
    statusFilter !== 'All' ? `Status: ${statusFilter}` : 'All Statuses',
    sourceFilter !== 'All' ? `Source: ${sourceFilter}` : 'All Sources',
  ].join(' | ');

  const buildCRMPrintHtml = () => {
    const totalPipeline = filteredLeads.reduce(
      (s, l) => s + (Number(l.estimatedValue) || 0),
      0
    );
    const wonCount = filteredLeads.filter((l) => l.status === 'Won').length;

    return buildReportPrintHtml({
      title: t('crmWb.reportTitle'),
      subtitle: reportSubtitle,
      settings,
      company,
      orientation: 'landscape',
      summaryCards: [
        { label: t('crmWb.totalLeads'), value: String(filteredLeads.length) },
        { label: t('crmWb.wonDeals'), value: String(wonCount) },
        { label: t('crmWb.pipelineValue'), value: `${curr} ${formatNumber(totalPipeline)}` },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '6%' },
            { label: t('crmWb.leadContact'), align: 'left', width: '24%' },
            { label: t('crmWb.phone'), align: 'left', width: '16%' },
            { label: t('crmWb.email'), align: 'left', width: '20%' },
            { label: t('crmWb.source'), align: 'center', width: '12%' },
            { label: t('crmWb.estimatedValue'), align: 'right', width: '12%' },
            { label: t('common.status'), align: 'center', width: '10%' },
          ],
          rows: filteredLeads.map((lead, idx) => ({
            cells: [
              String(idx + 1),
              lead.name,
              lead.phone || '—',
              lead.email || '—',
              lead.source || 'Direct',
              formatNumber(Number(lead.estimatedValue) || 0),
              lead.status,
            ],
          })),
        },
      ],
    });
  };

  const handlePrint = () => executePrint(buildCRMPrintHtml());

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('crmWb.reportTitle'),
      subtitle: reportSubtitle,
      fileName: 'CRM_Pipeline_Report',
      htmlContent: buildCRMPrintHtml(),
      settings,
      company,
      orientation: 'landscape',
    });
  };

  const handleDownloadExcel = () => {
    const headers = ['#', 'Lead Name', 'Phone', 'Email', 'Source', 'Estimated Value', 'Status', 'Linked Ledger', 'Notes'];
    const rows = filteredLeads.map((lead, idx) => ({
      '#': idx + 1,
      'Lead Name': lead.name,
      'Phone': lead.phone || '—',
      'Email': lead.email || '—',
      'Source': lead.source || 'Direct',
      'Estimated Value': Number(lead.estimatedValue) || 0,
      'Status': lead.status,
      'Linked Ledger': lead.convertedLedgerName || '—',
      'Notes': lead.notes || '—',
    }));

    exportStructuredExcel({
      fileName: 'CRM_Pipeline_Report',
      sheetName: 'CRM Leads',
      title: t('crmWb.reportTitle'),
      subtitle: reportSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const totalPipeline = filteredLeads.reduce(
      (s, l) => s + (Number(l.estimatedValue) || 0),
      0
    );
    shareReportViaEmail({
      title: t('crmWb.reportTitle'),
      subtitle: reportSubtitle,
      settings,
      company,
      summaryLines: [
        `Total Leads: ${filteredLeads.length}`,
        `Won Deals: ${filteredLeads.filter((l) => l.status === 'Won').length}`,
        `Total Pipeline Value: ${curr} ${formatNumber(totalPipeline)}`,
      ],
    });
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('All');
    setSourceFilter('All');
  };

  const deleteConfirmModal = (
    <EnterpriseModal
      isOpen={Boolean(deleteTarget)}
      onClose={() => {
        if (!deleting) setDeleteTarget(null);
      }}
      size="md"
      title={t('crmWb.deleteTitle')}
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
              onClick={executeDeleteLead}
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
        <p className="text-muted-foreground leading-relaxed">{t('crmWb.deleteConfirm')}</p>
        {deleteTarget && (
          <div className="px-3 py-2 rounded-lg bg-muted/60 border border-border text-xs font-mono flex items-center justify-between">
            <span className="font-bold text-foreground uppercase">{deleteTarget.name}</span>
            <span>{deleteTarget.phone || deleteTarget.email || deleteTarget.status}</span>
          </div>
        )}
      </div>
    </EnterpriseModal>
  );

  const leadFormModal = (
    <EnterpriseModal
      isOpen={leadModalOpen}
      onClose={() => {
        if (!savingLead) setLeadModalOpen(false);
      }}
      size="md"
      title={editingLead ? t('crmWb.editLead') : t('crmWb.addLead')}
      subtitle={t('crmWb.leadModalSubtitle')}
      icon={<UserPlus className="w-4 h-4 text-primary" />}
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <button
            type="button"
            disabled={savingLead}
            onClick={() => setLeadModalOpen(false)}
            className="h-9 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold transition-colors cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={savingLead}
            onClick={() => leadFormRef.current?.requestSubmit()}
            className="h-9 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            {savingLead ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>{t('common.save')}</span>
          </button>
        </div>
      }
    >
      <form ref={leadFormRef} onSubmit={handleSaveLeadModal} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('crmWb.fullName')} *
            </label>
            <input
              type="text"
              required
              value={leadForm.name}
              onChange={(e) => setLeadForm((p) => ({ ...p, name: e.target.value }))}
              onKeyDown={handleModalFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('crmWb.phone')} *
            </label>
            <input
              type="text"
              required
              value={leadForm.phone}
              onChange={(e) => setLeadForm((p) => ({ ...p, phone: e.target.value }))}
              onKeyDown={handleModalFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('crmWb.email')}
            </label>
            <input
              type="email"
              value={leadForm.email}
              onChange={(e) => setLeadForm((p) => ({ ...p, email: e.target.value }))}
              onKeyDown={handleModalFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('crmWb.source')}
            </label>
            <input
              type="text"
              value={leadForm.source}
              onChange={(e) => setLeadForm((p) => ({ ...p, source: e.target.value }))}
              onKeyDown={handleModalFormEnter}
              placeholder={t('crmWb.sourcePlaceholder')}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('common.status')}
            </label>
            <select
              value={leadForm.status}
              onChange={(e) =>
                setLeadForm((p) => ({ ...p, status: e.target.value as Lead['status'] }))
              }
              onKeyDown={handleModalFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
            >
              <option value="New">{t('crmWb.status.New')}</option>
              <option value="Qualified">{t('crmWb.status.Qualified')}</option>
              <option value="Proposal">{t('crmWb.status.Proposal')}</option>
              <option value="Negotiation">{t('crmWb.status.Negotiation')}</option>
              <option value="Won">{t('crmWb.status.Won')}</option>
              <option value="Lost">{t('crmWb.status.Lost')}</option>
            </select>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('crmWb.estimatedValue')}
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={leadForm.estimatedValue}
              onChange={(e) => setLeadForm((p) => ({ ...p, estimatedValue: e.target.value }))}
              onKeyDown={handleModalFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground font-mono outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('crmWb.notes')}
            </label>
            <textarea
              rows={3}
              value={leadForm.notes}
              onChange={(e) => setLeadForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder={t('crmWb.notesPlaceholder')}
              className="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 resize-none"
            />
          </div>
        </div>
        <button type="submit" className="hidden" aria-hidden="true" />
      </form>
    </EnterpriseModal>
  );

  const classicSelectedInteractions = useMemo(() => {
    if (!selectedLead) return [];
    return interactions.filter((i) => i.leadId === selectedLead.id);
  }, [interactions, selectedLead]);

  if (isWorkbenchMode) {
    return (
      <>
        <CRMWorkbench
          leads={leads}
          filteredLeads={filteredLeads}
          interactions={interactions}
          distinctSources={distinctSources}
          loading={loading}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          sourceFilter={sourceFilter}
          onSourceFilterChange={setSourceFilter}
          selectedLead={selectedLead}
          onSelectLead={setSelectedLead}
          uiConfig={uiConfig}
          isModalOpen={isConfigOpen || leadModalOpen || Boolean(deleteTarget)}
          convertingLeadId={convertingLeadId}
          onOpenConfig={() => setIsConfigOpen(true)}
          onToggleDetailPanel={() =>
            handleSaveConfig({ ...uiConfig, showDetailPanel: !uiConfig.showDetailPanel })
          }
          onAddLead={openAddLeadModal}
          onEditLead={openEditLeadModal}
          onDeleteLead={(lead) => setDeleteTarget(lead)}
          onStatusChange={(lead, status) => handleUpdateStatus(lead.id, status)}
          onAddInteraction={handleAddInteraction}
          onDeleteInteraction={handleDeleteInteraction}
          onConvertToLedger={handleConvertToLedger}
          onCreateOrderFromLead={handleCreateOrderFromLead}
          onRefresh={() => loadCRMData(true)}
          onResetFilters={handleResetFilters}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onDownloadExcel={handleDownloadExcel}
          onEmailReport={handleEmailReport}
        />
        <CRMConfigModal
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
          config={uiConfig}
          onSave={handleSaveConfig}
        />
        {leadFormModal}
        {deleteConfirmModal}
      </>
    );
  }

  return (
    <div className="flex flex-col min-h-full bg-background font-mono">
      {/* Sticky Header */}
      <div className="sticky top-0 bg-background border-b border-border shadow-sm px-4 lg:px-6 py-4 z-30">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-baseline gap-4">
            <h1 className="text-xl lg:text-2xl font-mono text-foreground uppercase tracking-tighter">{t('crmWb.classicTitle')}</h1>
            <p className="text-[10px] text-gray-500 uppercase tracking-widest hidden lg:block">{t('crmWb.classicSubtitle')}</p>
          </div>
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input 
                type="text"
                placeholder={t('crmWb.searchClassicPlaceholder')}
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full bg-muted border border-border pl-10 pr-4 py-2 text-xs focus:ring-1 focus:ring-foreground outline-none uppercase placeholder:text-gray-400"
              />
            </div>
            <button 
              onClick={() => setShowAddForm(true)}
              className="flex items-center gap-2 px-4 py-2 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all shadow-sm shrink-0"
            >
              <UserPlus className="w-4 h-4" /> {t('crmWb.addLead')}
            </button>
          </div>
        </div>
      </div>

      <div className="p-4 lg:p-6 flex flex-col lg:flex-row gap-6 h-[calc(100vh-140px)]">
        {/* Lead List */}
        <div className="flex-1 overflow-hidden flex flex-col bg-card border border-border rounded-none shadow-sm">
          <div className="p-4 border-b border-border bg-muted/30 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Filter className="w-3 h-3 text-gray-400" />
              <select 
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as any)}
                className="bg-transparent text-[10px] uppercase font-bold tracking-widest outline-none border-none py-1 focus:ring-0"
              >
                <option value="All">{t('crmWb.allStatuses')}</option>
                <option value="New">{t('crmWb.status.New')}</option>
                <option value="Qualified">{t('crmWb.status.Qualified')}</option>
                <option value="Proposal">{t('crmWb.status.Proposal')}</option>
                <option value="Negotiation">{t('crmWb.status.Negotiation')}</option>
                <option value="Won">{t('crmWb.status.Won')}</option>
                <option value="Lost">{t('crmWb.status.Lost')}</option>
              </select>
            </div>
            <span className="text-[10px] text-gray-400 uppercase tracking-widest">{t('crmWb.leadFoundCount', { count: filteredLeads.length })}</span>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar">
            {loading ? (
              <div className="flex justify-center p-12">
                <Clock className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : filteredLeads.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center">
                <Users className="w-12 h-12 text-gray-300 mb-4" />
                <p className="text-[10px] text-gray-500 uppercase tracking-widest">{t('crmWb.noLeadsClassic')}</p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {filteredLeads.map(lead => (
                  <div 
                    key={lead.id}
                    onClick={() => setSelectedLead(lead)}
                    className={cn(
                      "p-4 cursor-pointer transition-all hover:bg-foreground/5",
                      selectedLead?.id === lead.id ? "bg-foreground/5 border-l-4 border-foreground" : "border-l-4 border-transparent"
                    )}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <h3 className="text-xs font-bold uppercase tracking-widest">{lead.name}</h3>
                      <div className="flex items-center gap-2">
                        <select
                          value={lead.status}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => handleUpdateStatus(lead.id, e.target.value as Lead['status'])}
                          className={cn(
                            "text-[9px] font-bold uppercase tracking-tighter px-2 py-0.5 border rounded-sm outline-none",
                            statusColors[lead.status]
                          )}
                        >
                          <option value="New">{t('crmWb.status.New')}</option>
                          <option value="Qualified">{t('crmWb.status.Qualified')}</option>
                          <option value="Proposal">{t('crmWb.status.Proposal')}</option>
                          <option value="Negotiation">{t('crmWb.status.Negotiation')}</option>
                          <option value="Won">{t('crmWb.status.Won')}</option>
                          <option value="Lost">{t('crmWb.status.Lost')}</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-3">
                      <div className="flex items-center gap-2 text-[10px] text-gray-500 uppercase tracking-widest">
                        <Phone className="w-3 h-3" /> {lead.phone}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-gray-500 truncate uppercase tracking-widest">
                        <Mail className="w-3 h-3" /> {lead.email}
                      </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-[9px] text-gray-400 uppercase tracking-widest flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {t('crmWb.sourceLabel')}: {lead.source || t('crmWb.unknownSource')}
                      </span>
                      <div className="flex items-center gap-2">
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(lead);
                          }}
                          className="p-1 hover:bg-rose-500/10 rounded transition-colors text-rose-500"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Lead Details / Dashboard */}
        <div className="w-full lg:w-[450px] flex flex-col gap-6 overflow-y-auto no-scrollbar">
          {!selectedLead ? (
            <div className="flex-1 flex flex-col items-center justify-center bg-card border border-border p-12 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-foreground/5 flex items-center justify-center mb-4">
                <TrendingUp className="w-8 h-8 text-gray-400" />
              </div>
              <h2 className="text-sm font-bold uppercase tracking-widest">{t('crmWb.selectLeadClassicTitle')}</h2>
              <p className="text-[10px] text-gray-500 uppercase tracking-widest max-w-[200px] leading-relaxed">
                {t('crmWb.selectLeadClassicHint')}
              </p>
            </div>
          ) : (
            <motion.div 
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex-1 flex flex-col space-y-6"
            >
              {/* Profile Card */}
              <div className="bg-card border border-border p-6 shadow-sm space-y-6">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded bg-foreground flex items-center justify-center text-background text-lg font-bold">
                    {selectedLead.name[0]}
                  </div>
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-widest leading-none mb-1">{selectedLead.name}</h2>
                    <p className="text-[10px] text-gray-500 uppercase tracking-widest">
                      {t('crmWb.customerRef')}: LD-{selectedLead.id.slice(-6).toUpperCase()}
                    </p>
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-4 border-t border-border pt-6 mt-6">
                  <div className="space-y-1">
                    <p className="text-[9px] text-gray-400 uppercase tracking-widest">{t('crmWb.totalValueLabel')}</p>
                    <p className="text-xs font-mono font-bold tracking-tight">{curr} {formatNumber(Number(selectedLead.estimatedValue) || 0)}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[9px] text-gray-400 uppercase tracking-widest">{t('crmWb.stageScore')}</p>
                    <p className="text-xs font-mono font-bold tracking-tight text-emerald-500">
                      {selectedLead.status === 'Won' ? '100%' : selectedLead.status === 'Lost' ? '0%' : selectedLead.status === 'Negotiation' ? '80%' : selectedLead.status === 'Proposal' ? '60%' : selectedLead.status === 'Qualified' ? '35%' : '15%'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
                  {!selectedLead.convertedLedgerId && (
                    <button
                      type="button"
                      onClick={() => handleConvertToLedger(selectedLead)}
                      disabled={convertingLeadId === selectedLead.id}
                      className="px-3 py-1.5 bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowRightCircle className="w-3 h-3" /> {t('crmWb.convertToLedger')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCreateOrderFromLead(selectedLead)}
                    className="px-3 py-1.5 bg-blue-600 text-white text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShoppingBag className="w-3 h-3" /> {t('crmWb.createOrder')}
                  </button>
                </div>
              </div>

              {/* Interactions */}
              <div className="bg-card border border-border flex-1 flex flex-col min-h-[400px]">
                <div className="p-4 border-b border-border bg-muted/30 flex items-center justify-between">
                  <h3 className="text-[10px] font-bold uppercase tracking-widest">{t('crmWb.timelineClassic')}</h3>
                  <span className="text-[9px] text-muted-foreground font-bold uppercase">
                    {t('crmWb.loggedCount', { count: classicSelectedInteractions.length })}
                  </span>
                </div>
                
                <div className="flex-1 p-6 space-y-6 overflow-y-auto">
                  {classicSelectedInteractions.length === 0 ? (
                    <p className="text-[10px] text-gray-500 uppercase tracking-widest">
                      {t('crmWb.noInteractionsClassic')}
                    </p>
                  ) : (
                    <div className="relative pl-6 space-y-8 border-l border-border">
                      {classicSelectedInteractions.map((item) => (
                        <div key={item.id} className="relative group">
                          <div className="absolute -left-[31px] top-0 w-2.5 h-2.5 rounded-full bg-foreground ring-4 ring-foreground/5" />
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <div className="flex items-center gap-2">
                                <MessageSquare className="w-3 h-3 text-foreground" />
                                <span className="text-[9px] font-bold uppercase tracking-widest">{t(`crmWb.interaction.${item.type}`)}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteInteraction(item.id)}
                                title={t('common.delete')}
                                aria-label={t('common.delete')}
                                className="opacity-60 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-all cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <p className="text-[10px] text-gray-500 leading-relaxed">{item.details}</p>
                            <p className="text-[8px] text-gray-400 mt-2 uppercase">
                              {item.date ? format(new Date(item.date), 'dd MMM yy HH:mm') : t('crmWb.recent')} • {item.userName || t('crmWb.erpUser')}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-4 border-t border-border bg-muted/50">
                  <div className="flex gap-2 mb-2">
                    {(['Call', 'Meeting', 'Note'] as Interaction['type'][]).map(type => (
                      <button 
                        key={type}
                        type="button"
                        onClick={() => setNewInteraction({...newInteraction, type})}
                        className={cn(
                          "px-3 py-1 text-[8px] font-bold uppercase tracking-widest transition-all",
                          newInteraction.type === type ? "bg-foreground text-background" : "bg-card text-gray-500 border border-border"
                        )}
                      >
                        {t(`crmWb.interaction.${type}`)}
                      </button>
                    ))}
                  </div>
                  <div className="relative">
                    <textarea 
                      value={newInteraction.details}
                      onChange={e => setNewInteraction({...newInteraction, details: e.target.value})}
                      placeholder={t('crmWb.addUpdatePlaceholder')}
                      className="w-full bg-background border border-border p-3 text-[11px] focus:ring-1 focus:ring-foreground outline-none resize-none uppercase"
                      rows={2}
                    />
                    <button
                      type="button"
                      disabled={savingClassicInteraction || !newInteraction.details.trim()}
                      onClick={async () => {
                        if (!selectedLead || !newInteraction.details.trim()) return;
                        setSavingClassicInteraction(true);
                        try {
                          await handleAddInteraction(selectedLead.id, newInteraction.type, newInteraction.details);
                          setNewInteraction({ ...newInteraction, details: '' });
                        } finally {
                          setSavingClassicInteraction(false);
                        }
                      }}
                      className="absolute right-2 bottom-2 p-1.5 bg-foreground text-background rounded hover:bg-foreground/90 transition-all disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </div>
      </div>

      {/* Add Lead Modal */}
      <EnterpriseModal
        isOpen={showAddForm}
        onClose={() => {
          if (!savingClassicLead) setShowAddForm(false);
        }}
        size="md"
        title={t('crmWb.addLead')}
        subtitle={t('crmWb.leadModalSubtitle')}
        icon={<UserPlus className="w-4 h-4 text-primary" />}
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              disabled={savingClassicLead}
              onClick={() => setShowAddForm(false)}
              className="h-9 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={savingClassicLead}
              onClick={() => classicAddFormRef.current?.requestSubmit()}
              className="h-9 px-5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              {savingClassicLead ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>{t('common.save')}</span>
            </button>
          </div>
        }
      >
        <form
          ref={classicAddFormRef}
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!user?.companyId || savingClassicLead) return;
            const formData = new FormData(e.currentTarget);
            const data = {
              companyId: user.companyId,
              name: String(formData.get('name') || '').trim(),
              email: String(formData.get('email') || '').trim(),
              phone: String(formData.get('phone') || '').trim(),
              status: 'New' as const,
              source: String(formData.get('source') || '').trim() || 'Direct',
              estimatedValue: parseFloat(String(formData.get('estimatedValue') || '0')) || 0,
            };
            if (!data.name) return;
            setSavingClassicLead(true);
            try {
              await erpService.createLead(data);
              showNotification(t('crmWb.leadAdded'));
              setShowAddForm(false);
              await loadCRMData(false);
            } catch (error) {
              showNotification(t('crmWb.saveFailed'), 'error');
            } finally {
              setSavingClassicLead(false);
            }
          }}
        >
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('crmWb.fullName')} *
            </label>
            <input
              name="name"
              required
              onKeyDown={handleClassicAddFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('crmWb.phone')} *
            </label>
            <input
              name="phone"
              required
              onKeyDown={handleClassicAddFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground font-mono outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('crmWb.email')}
            </label>
            <input
              name="email"
              type="email"
              onKeyDown={handleClassicAddFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {t('crmWb.source')}
              </label>
              <input
                name="source"
                placeholder={t('crmWb.sourcePlaceholder')}
                onKeyDown={handleClassicAddFormEnter}
                className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {t('crmWb.estimatedValue')}
              </label>
              <input
                name="estimatedValue"
                type="number"
                step="0.01"
                min="0"
                defaultValue="0"
                onKeyDown={handleClassicAddFormEnter}
                className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs text-foreground font-mono outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
              />
            </div>
          </div>
          <button type="submit" className="hidden" aria-hidden="true" />
        </form>
      </EnterpriseModal>

      {leadFormModal}
      {deleteConfirmModal}
    </div>
  );
}
