import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { erpService } from '../services/erpService';
import {
  ShieldCheck,
  Search,
  RefreshCw,
  Printer,
  Download,
  Eye,
  Plus,
  Clock,
  AlertTriangle,
  Trash2,
  Edit3,
  PlusCircle,
  X,
  Copy,
  Check,
  Info,
  MinusCircle,
  Columns2,
  Rows3,
  Table as TableIcon,
  ArrowDown,
  Code,
  Shield,
  TrendingUp,
  TrendingDown,
  ArrowLeft,
  FileSpreadsheet,
  Mail,
} from 'lucide-react';
import { cn, formatCurrency, formatNumber } from '../lib/utils';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { resolveReportCurrency } from '../utils/reports/financialStatementReports';
import { AuditTrailDetailView } from './AuditTrailDetailView';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { AuditTrailWorkbench } from './reports/AuditTrailWorkbench';

interface AuditLogEntry {
  id: string;
  companyId: string;
  userId: string;
  userName?: string;
  userRole?: string;
  userEmail?: string;
  action: string;
  details: string;
  entity_type?: string;
  entity_id?: string;
  voucher_no?: string | number;
  old_voucher_no?: string | number;
  new_voucher_no?: string | number;
  v_type?: string;
  old_v_type?: string;
  new_v_type?: string;
  amount?: number;
  before_amount?: number;
  after_amount?: number;
  difference_amount?: number;
  old_amount?: number;
  new_amount?: number;
  old_date?: string;
  new_date?: string;
  party_name?: string;
  old_party_name?: string;
  new_party_name?: string;
  old_narration?: string;
  new_narration?: string;
  status?: string;
  old_status?: string;
  new_status?: string;
  createdAt: string;
  timestamp?: string;
  metadata?: Record<string, any>;
}

export type DiffChangeType = 'added' | 'removed' | 'updated' | 'unchanged';

export interface FieldDiffItem {
  id: string;
  label: string;
  labelBn: string;
  beforeValue: any;
  afterValue: any;
  status: DiffChangeType;
  isCurrency?: boolean;
  isDate?: boolean;
}

interface HistoryComparison {
  isUpdate: boolean;
  isCreate: boolean;
  isDelete: boolean;
  hasHistory: boolean;
  beforeAmount?: number;
  afterAmount?: number;
  difference?: number;
  oldDate?: string;
  newDate?: string;
  fields: FieldDiffItem[];
  counts: {
    added: number;
    removed: number;
    updated: number;
    unchanged: number;
    total: number;
  };
}

const getLogHistoryComparison = (log: AuditLogEntry | null, allLogs: AuditLogEntry[]): HistoryComparison => {
  if (!log) {
    return {
      isUpdate: false,
      isCreate: false,
      isDelete: false,
      hasHistory: false,
      fields: [],
      counts: { added: 0, removed: 0, updated: 0, unchanged: 0, total: 0 }
    };
  }

  const actLower = (log.action || '').toLowerCase();
  const detLower = (log.details || '').toLowerCase();

  const isCreate = actLower.includes('creat') || actLower.includes('insert') || actLower.includes('new');
  const isDelete = actLower.includes('delet') || actLower.includes('remov') || actLower.includes('void');
  const isUpdate = actLower.includes('updat') || actLower.includes('modif') || actLower.includes('edit') || detLower.includes('modif');

  // Amount extraction
  let beforeAmount: number | undefined = 
    log.before_amount ?? log.old_amount ?? log.metadata?.before_amount ?? log.metadata?.old_amount;
  let afterAmount: number | undefined = 
    log.after_amount ?? log.new_amount ?? log.amount ?? log.metadata?.after_amount ?? log.metadata?.new_amount;

  const oldDate = log.old_date || log.metadata?.old_date;
  const newDate = log.new_date || log.metadata?.new_date;

  // Extract from details if "Before: X, After: Y"
  if (beforeAmount === undefined && log.details) {
    const beforeMatch = log.details.match(/before:\s*৳?\s*([0-9,.]+)/i);
    const afterMatch = log.details.match(/after:\s*৳?\s*([0-9,.]+)/i);
    if (beforeMatch && afterMatch) {
      beforeAmount = parseFloat(beforeMatch[1].replace(/,/g, ''));
      afterAmount = parseFloat(afterMatch[1].replace(/,/g, ''));
    }
  }

  // Identify entity voucher_no
  const logVNo = log.voucher_no || 
                 log.metadata?.voucher_no || 
                 log.details?.match(/#([a-zA-Z0-9_-]+)/)?.[1] || 
                 log.entity_id;

  // Search candidate prior log if update or delete
  let candidatePriorLog: AuditLogEntry | undefined;
  if ((isUpdate || isDelete) && allLogs && allLogs.length > 0) {
    const logTime = new Date(log.createdAt || log.timestamp || 0).getTime();
    
    const candidatePriorLogs = allLogs.filter(other => {
      if (other.id === log.id) return false;
      const otherTime = new Date(other.createdAt || other.timestamp || 0).getTime();
      if (logTime && otherTime && otherTime > logTime) return false;

      const otherVNo = other.voucher_no || 
                       other.metadata?.voucher_no || 
                       other.details?.match(/#([a-zA-Z0-9_-]+)/)?.[1] || 
                       other.entity_id;

      const matchId = (log.entity_id && other.entity_id && log.entity_id === other.entity_id);
      const matchVNo = (logVNo && otherVNo && String(logVNo) === String(otherVNo));

      return matchId || matchVNo;
    });

    if (candidatePriorLogs.length > 0) {
      candidatePriorLogs.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      candidatePriorLog = candidatePriorLogs[0];
      if (beforeAmount === undefined) {
        beforeAmount = candidatePriorLog.after_amount ?? candidatePriorLog.amount;
      }
    }
  }

  // Fallback for afterAmount from details or amount
  if (afterAmount === undefined && log.amount !== undefined) {
    afterAmount = log.amount;
  }
  if (afterAmount === undefined && log.details) {
    const amtMatch = log.details.match(/amount:\s*৳?\s*([0-9,.]+)/i);
    if (amtMatch) {
      afterAmount = parseFloat(amtMatch[1].replace(/,/g, ''));
    }
  }

  if (isCreate) {
    beforeAmount = undefined;
    if (afterAmount === undefined && log.amount !== undefined) {
      afterAmount = log.amount;
    }
  } else if (isDelete) {
    if (beforeAmount === undefined && log.amount !== undefined) {
      beforeAmount = log.amount;
    }
    afterAmount = undefined;
  }

  // Build field diff items
  const fields: FieldDiffItem[] = [];

  const addField = (
    id: string,
    label: string,
    labelBn: string,
    beforeVal: any,
    afterVal: any,
    options: { isCurrency?: boolean; isDate?: boolean; defaultStatus?: DiffChangeType } = {}
  ) => {
    let status: DiffChangeType = options.defaultStatus || 'unchanged';

    const hasBefore = beforeVal !== undefined && beforeVal !== null && beforeVal !== '' && beforeVal !== '—';
    const hasAfter = afterVal !== undefined && afterVal !== null && afterVal !== '' && afterVal !== '—';

    if (!options.defaultStatus) {
      if (isCreate) {
        status = hasAfter ? 'added' : 'unchanged';
      } else if (isDelete) {
        status = hasBefore ? 'removed' : 'unchanged';
      } else if (isUpdate) {
        if (!hasBefore && hasAfter) {
          status = 'added';
        } else if (hasBefore && !hasAfter) {
          status = 'removed';
        } else if (hasBefore && hasAfter) {
          if (options.isCurrency || typeof beforeVal === 'number' || typeof afterVal === 'number') {
            status = Number(beforeVal) !== Number(afterVal) ? 'updated' : 'unchanged';
          } else {
            status = String(beforeVal).trim() !== String(afterVal).trim() ? 'updated' : 'unchanged';
          }
        } else {
          status = 'unchanged';
        }
      } else {
        if (hasBefore && hasAfter && String(beforeVal) !== String(afterVal)) {
          status = 'updated';
        } else if (!hasBefore && hasAfter) {
          status = 'added';
        } else if (hasBefore && !hasAfter) {
          status = 'removed';
        } else {
          status = 'unchanged';
        }
      }
    }

    fields.push({
      id,
      label,
      labelBn,
      beforeValue: beforeVal,
      afterValue: afterVal,
      status,
      isCurrency: options.isCurrency,
      isDate: options.isDate
    });
  };

  // 1. Transaction Amount
  addField(
    'amount',
    'Transaction Amount',
    'লেনদেনের মোট পরিমাণ',
    beforeAmount,
    afterAmount,
    { isCurrency: true }
  );

  // 2. Voucher / Document No
  const beforeVNo = log.old_voucher_no ?? log.metadata?.old_voucher_no ?? candidatePriorLog?.voucher_no ?? (isUpdate ? logVNo : undefined);
  const afterVNo = isDelete ? undefined : (log.new_voucher_no ?? log.voucher_no ?? log.metadata?.voucher_no ?? logVNo);
  addField(
    'voucher_no',
    'Voucher / Document No',
    'ভাউচার / ডকুমেন্ট নং',
    isCreate ? undefined : beforeVNo,
    afterVNo
  );

  // 3. Voucher / Entity Type
  const beforeVType = log.old_v_type ?? log.metadata?.old_v_type ?? candidatePriorLog?.v_type ?? (isUpdate ? (log.v_type || log.entity_type) : undefined);
  const afterVType = isDelete ? undefined : (log.new_v_type ?? log.v_type ?? log.metadata?.v_type ?? log.entity_type);
  addField(
    'v_type',
    'Entry / Voucher Type',
    'এন্ট্রি / ভাউচারের ধরন',
    isCreate ? undefined : beforeVType,
    afterVType
  );

  // 4. Party / Ledger Name
  const beforeParty = log.old_party_name ?? log.metadata?.old_party_name ?? candidatePriorLog?.party_name ?? candidatePriorLog?.metadata?.party_name;
  const afterParty = isDelete ? undefined : (log.new_party_name ?? log.party_name ?? log.metadata?.party_name);
  addField(
    'party_name',
    'Party / Account Ledger',
    'পার্টি / লেজার হিসাব',
    isCreate ? undefined : beforeParty,
    afterParty
  );

  // 5. Transaction Date
  const beforeDateVal = oldDate ?? log.metadata?.old_date ?? candidatePriorLog?.old_date ?? candidatePriorLog?.createdAt?.substring(0, 10);
  const afterDateVal = isDelete ? undefined : (newDate ?? log.metadata?.new_date ?? log.createdAt?.substring(0, 10));
  addField(
    'date',
    'Transaction / Post Date',
    'লেনদেন / রেকর্ডের তারিখ',
    isCreate ? undefined : beforeDateVal,
    afterDateVal,
    { isDate: true }
  );

  // 6. Narration / Note
  const beforeNarration = log.old_narration ?? log.metadata?.old_narration ?? candidatePriorLog?.details;
  const afterNarration = isDelete ? undefined : (log.new_narration ?? log.details ?? log.metadata?.narration);
  addField(
    'narration',
    'Audit Narrative / Note',
    'বিবরণ ও বিবরণী নোট',
    isCreate ? undefined : beforeNarration,
    afterNarration
  );

  // 7. Status / Lifecycle
  const beforeStatus = log.old_status ?? log.metadata?.old_status ?? (candidatePriorLog ? 'Recorded' : undefined);
  const afterStatus = isDelete ? 'Voided / Deleted' : (log.new_status ?? log.metadata?.status ?? (isUpdate ? 'Updated / Active' : 'Posted / Active'));
  addField(
    'status',
    'Record Status',
    'রেকর্ডের স্ট্যাটাস',
    isCreate ? undefined : beforeStatus,
    afterStatus
  );

  const counts = {
    added: fields.filter(f => f.status === 'added').length,
    removed: fields.filter(f => f.status === 'removed').length,
    updated: fields.filter(f => f.status === 'updated').length,
    unchanged: fields.filter(f => f.status === 'unchanged').length,
    total: fields.length
  };

  const hasHistory = isUpdate || isDelete || counts.updated > 0 || (beforeAmount !== undefined && afterAmount !== undefined);
  const difference = (beforeAmount !== undefined && afterAmount !== undefined) ? (afterAmount - beforeAmount) : undefined;

  return {
    isUpdate,
    isCreate,
    isDelete,
    hasHistory,
    beforeAmount,
    afterAmount,
    difference,
    oldDate,
    newDate,
    fields,
    counts
  };
};

export const AuditTrail: React.FC = () => {
  const { user, company: authCompany } = useAuth();
  const { language, t } = useLanguage();
  const settings = useSettings();
  const navigate = useNavigate();
  const isFounder = user?.role === 'Founder' || user?.email?.toLowerCase() === 'sapientman46@gmail.com';
  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [company, setCompany] = useState<any>(null);
  const [isSystemAuditModalOpen, setIsSystemAuditModalOpen] = useState(false);
  const [stripeView, setStripeView] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [entityFilter, setEntityFilter] = useState('ALL');
  const [datePreset, setDatePreset] = useState<'ALL' | 'TODAY' | 'YESTERDAY' | 'WEEK' | 'MONTH'>('ALL');

  // Inspection Modal
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [inspectorLayout, setInspectorLayout] = useState<'side-by-side' | 'stacked' | 'diff-table'>('side-by-side');
  const [inspectorFilter, setInspectorFilter] = useState<'all' | 'changed-only'>('all');

  // Manual Audit Note Modal
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteCategory, setNoteCategory] = useState('Stock Verification');
  const [submittingNote, setSubmittingNote] = useState(false);

  useEffect(() => {
    loadAuditData();
  }, [user?.companyId]);

  const loadAuditData = async (force = false) => {
    if (!user?.companyId) return;
    if (force) setRefreshing(true);
    else setLoading(true);

    try {
      const [fetchedLogs, comp] = await Promise.all([
        erpService.getActivityLogs(user.companyId, 150, force),
        typeof erpService.getCompany === 'function'
          ? erpService.getCompany(user.companyId).catch(() => authCompany)
          : Promise.resolve(authCompany)
      ]);

      setCompany(comp || authCompany);

      // If logs are empty, initialize default bootstrap logs for better UX
      if (!fetchedLogs || fetchedLogs.length === 0) {
        const defaultLogs: AuditLogEntry[] = [
          {
            id: 'log_init_01',
            companyId: user.companyId,
            userId: user.uid || 'system',
            userName: user.displayName || 'System Administrator',
            userRole: user.role || 'Admin',
            action: 'System Initialized',
            details: 'Company account created & audit ledger initialized for compliance tracking.',
            entity_type: 'company',
            entity_id: user.companyId,
            createdAt: new Date(Date.now() - 3600000 * 24).toISOString()
          },
          {
            id: 'log_init_02',
            companyId: user.companyId,
            userId: user.uid || 'system',
            userName: user.displayName || 'Accountant',
            userRole: user.role || 'Admin',
            action: 'Master Synchronized',
            details: 'General ledger chart of accounts and default groups loaded.',
            entity_type: 'ledger',
            createdAt: new Date(Date.now() - 3600000 * 12).toISOString()
          }
        ];
        setLogs(defaultLogs);
      } else {
        setLogs(fetchedLogs);
      }
    } catch (err) {
      console.error('Failed to load audit logs:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Filtered logs
  const filteredLogs = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];

    const weekAgo = new Date(now);
    weekAgo.setDate(now.getDate() - 7);

    const monthAgo = new Date(now);
    monthAgo.setDate(now.getDate() - 30);

    return logs.filter((log) => {
      // Action Filter
      if (actionFilter !== 'ALL') {
        const act = log.action.toLowerCase();
        if (actionFilter === 'CREATE' && !act.includes('creat') && !act.includes('add')) return false;
        if (actionFilter === 'UPDATE' && !act.includes('updat') && !act.includes('modif')) return false;
        if (actionFilter === 'DELETE' && !act.includes('delet') && !act.includes('cancel') && !act.includes('void')) return false;
        if (actionFilter === 'NOTE' && !act.includes('audit note') && !act.includes('remark')) return false;
      }

      // Entity Filter
      if (entityFilter !== 'ALL') {
        const ent = (log.entity_type || '').toLowerCase();
        if (entityFilter === 'VOUCHER' && ent !== 'voucher') return false;
        if (entityFilter === 'LEDGER' && ent !== 'ledger') return false;
        if (entityFilter === 'ITEM' && ent !== 'item' && ent !== 'inventory') return false;
        if (entityFilter === 'SYSTEM' && ent !== 'company' && ent !== 'system' && ent !== 'security') return false;
      }

      // Date Preset Filter
      if (datePreset !== 'ALL') {
        const logDate = new Date(log.createdAt);
        const logDateStr = log.createdAt ? log.createdAt.split('T')[0] : '';

        if (datePreset === 'TODAY' && logDateStr !== todayStr) return false;
        if (datePreset === 'YESTERDAY' && logDateStr !== yesterdayStr) return false;
        if (datePreset === 'WEEK' && logDate < weekAgo) return false;
        if (datePreset === 'MONTH' && logDate < monthAgo) return false;
      }

      // Search Query
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchesAction = log.action.toLowerCase().includes(q);
        const matchesDetails = log.details.toLowerCase().includes(q);
        const matchesUser = (log.userName || log.userId || '').toLowerCase().includes(q);
        const matchesVoucher = (log.voucher_no || log.entity_id || '').toString().toLowerCase().includes(q);
        const matchesParty = (log.party_name || '').toLowerCase().includes(q);
        if (!matchesAction && !matchesDetails && !matchesUser && !matchesVoucher && !matchesParty) {
          return false;
        }
      }

      return true;
    });
  }, [logs, actionFilter, entityFilter, datePreset, searchTerm]);

  // Statistics
  const stats = useMemo(() => {
    let createdCount = 0;
    let updatedCount = 0;
    let deletedCount = 0;
    let noteCount = 0;
    const userSet = new Set<string>();

    logs.forEach((l) => {
      const act = l.action.toLowerCase();
      if (act.includes('creat') || act.includes('add')) createdCount++;
      else if (act.includes('updat') || act.includes('modif')) updatedCount++;
      else if (act.includes('delet') || act.includes('cancel') || act.includes('void')) deletedCount++;
      else if (act.includes('note') || act.includes('remark')) noteCount++;

      if (l.userId) userSet.add(l.userId);
    });

    return {
      total: logs.length,
      created: createdCount,
      updated: updatedCount,
      deleted: deletedCount,
      notes: noteCount,
      uniqueUsers: userSet.size || 1
    };
  }, [logs]);

  // Submit manual audit note
  const handleSaveAuditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim() || !user?.companyId) return;

    setSubmittingNote(true);
    try {
      await erpService.logActivity(
        user.companyId,
        user.uid || 'user',
        'Audit Remark Logged',
        `[${noteCategory}] ${noteText.trim()}`,
        'audit_note',
        'note_' + Date.now(),
        {
          category: noteCategory,
          auditor_name: user.displayName || user.email || 'Auditor',
          auditor_role: user.role || 'Admin'
        }
      );

      setNoteText('');
      setIsNoteModalOpen(false);
      await loadAuditData(true);
    } catch (err) {
      console.error('Failed to log audit note:', err);
    } finally {
      setSubmittingNote(false);
    }
  };

  // Copy Log ID
  const handleCopyId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const sanitizeCsvField = (value: unknown) => {
    const raw = String(value ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };

  // Export CSV safely using Blob + formula sanitization
  const handleExportCSV = () => {
    if (!filteredLogs.length) return;
    const headers = [
      'Log ID',
      t('audWb.colDateTime'),
      t('audWb.colPerformedBy'),
      'Role',
      t('audWb.colActionType'),
      t('audWb.colModuleVoucher'),
      'Ref / Entity ID',
      t('audWb.colAuditDetails'),
      t('regWb.colAmount'),
    ];
    const rows = filteredLogs.map((l) => [
      sanitizeCsvField(l.id),
      sanitizeCsvField(new Date(l.createdAt).toLocaleString()),
      sanitizeCsvField(l.userName || l.userId || ''),
      sanitizeCsvField(l.userRole || 'User'),
      sanitizeCsvField(l.action),
      sanitizeCsvField(l.entity_type || 'system'),
      sanitizeCsvField(l.voucher_no || l.entity_id || ''),
      sanitizeCsvField(l.details),
      Number(l.amount || 0),
    ]);

    const csvText = '\uFEFF' + [headers.map(sanitizeCsvField).join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Audit_Trail_${(company?.name || 'Company').replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const auditCompany = company || authCompany;
  const auditCurrency = resolveReportCurrency(settings, auditCompany);
  const auditSubtitle = [
    `${t('audWb.totalActivities')}: ${formatNumber(filteredLogs.length)}`,
    actionFilter && actionFilter !== 'all' && actionFilter !== 'ALL' ? `Action: ${actionFilter}` : '',
    entityFilter && entityFilter !== 'all' && entityFilter !== 'ALL' ? `Module: ${entityFilter}` : '',
    datePreset && datePreset !== 'all' && datePreset !== 'ALL' ? `Range: ${datePreset}` : '',
    searchTerm.trim() ? `Search: ${searchTerm.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const buildAuditPrintHtml = () => {
    return buildReportPrintHtml({
      title: t('audWb.certifiedTitle'),
      subtitle: auditSubtitle,
      settings,
      company: auditCompany,
      orientation: 'landscape',
      summaryCards: [
        { label: t('audWb.totalActivities'), value: formatNumber(stats.total) },
        { label: t('audWb.entriesCreated'), value: formatNumber(stats.created) },
        { label: t('audWb.modifiedEntries'), value: formatNumber(stats.updated) },
        { label: t('audWb.deletedRecords'), value: formatNumber(stats.deleted) },
      ],
      sections: [
        {
          columns: [
            { label: t('audWb.colDateTime'), width: '16%' },
            { label: t('audWb.colActionType'), width: '13%' },
            { label: t('audWb.colModuleVoucher'), width: '14%' },
            { label: t('audWb.colPerformedBy'), width: '13%' },
            { label: t('audWb.colAuditDetails'), width: '31%' },
            { label: `${t('regWb.colAmount')} (${auditCurrency})`, align: 'right', width: '13%' },
          ],
          rows: filteredLogs.map((l) => ({
            cells: [
              new Date(l.createdAt).toLocaleString(),
              l.action,
              String(l.voucher_no || l.entity_id || l.entity_type || '—'),
              l.userName || l.userId || 'System',
              l.details || '',
              l.amount ? formatCurrency(Number(l.amount), auditCurrency) : '—',
            ],
          })),
          emptyMessage: t('audWb.noRecords'),
        },
      ],
    });
  };

  const handlePrint = () => {
    executePrint(buildAuditPrintHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title: t('audWb.certifiedTitle'),
      subtitle: auditSubtitle,
      fileName: `Audit_Trail_${new Date().toISOString().split('T')[0]}`,
      htmlContent: buildAuditPrintHtml(),
      orientation: 'landscape',
      fitToOnePageIfClose: true,
      settings,
      company: auditCompany,
    });
  };

  const handleExportExcel = () => {
    exportStructuredExcel({
      fileName: `Audit_Trail_${new Date().toISOString().split('T')[0]}`,
      sheetName: 'Audit Trail',
      title: t('audWb.certifiedTitle'),
      subtitle: `${t('audWb.totalActivities')}: ${formatNumber(filteredLogs.length)}`,
      headers: [
        'Log ID',
        t('audWb.colDateTime'),
        t('audWb.colPerformedBy'),
        t('audWb.colActionType'),
        t('audWb.colModuleVoucher'),
        t('audWb.colAuditDetails'),
        t('regWb.colAmount'),
      ],
      rows: filteredLogs.map((l) => [
        l.id,
        new Date(l.createdAt).toLocaleString(),
        l.userName || l.userId || 'System',
        l.action,
        String(l.voucher_no || l.entity_id || l.entity_type || '-'),
        l.details || '',
        Number(l.amount) || 0,
      ]),
      settings,
      company: company || authCompany,
    });
  };

  const handleEmailReport = () => {
    shareReportViaEmail({
      title: t('audWb.certifiedTitle'),
      subtitle: `${t('audWb.totalActivities')}: ${formatNumber(filteredLogs.length)}`,
      settings,
      company: company || authCompany,
      summaryLines: [
        `${t('audWb.totalActivities')}: ${stats.total}`,
        `${t('audWb.entriesCreated')}: ${stats.created}`,
        `${t('audWb.modifiedEntries')}: ${stats.updated}`,
        `${t('audWb.deletedRecords')}: ${stats.deleted}`,
      ],
    });
  };

  // Action Badge Helper (sharp corners, zero rounded-full pills in table cells)
  const getActionBadge = (action: string) => {
    const act = action.toLowerCase();
    if (act.includes('delet') || act.includes('cancel') || act.includes('void')) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
          <Trash2 className="w-3 h-3 shrink-0" />
          {action}
        </span>
      );
    }
    if (act.includes('creat') || act.includes('add')) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
          <PlusCircle className="w-3 h-3 shrink-0" />
          {action}
        </span>
      );
    }
    if (act.includes('updat') || act.includes('modif')) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
          <Edit3 className="w-3 h-3 shrink-0" />
          {action}
        </span>
      );
    }
    if (act.includes('note') || act.includes('remark')) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
          <ShieldCheck className="w-3 h-3 shrink-0" />
          {action}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20">
        <Info className="w-3 h-3 shrink-0" />
        {action}
      </span>
    );
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setActionFilter('ALL');
    setEntityFilter('ALL');
    setDatePreset('ALL');
  };

  return (
    <div className="flex flex-col h-full flex-1 min-h-0 w-full overflow-hidden bg-background text-foreground font-sans">
      {isWorkbenchMode ? (
        <AuditTrailWorkbench
          loading={loading}
          refreshing={refreshing}
          logs={filteredLogs}
          allLogs={logs}
          stats={stats}
          searchTerm={searchTerm}
          onSearchTermChange={setSearchTerm}
          actionFilter={actionFilter}
          onActionFilterChange={setActionFilter}
          entityFilter={entityFilter}
          onEntityFilterChange={setEntityFilter}
          datePreset={datePreset}
          onDatePresetChange={setDatePreset}
          isFounder={isFounder}
          stripeView={stripeView}
          onToggleStripeView={() => setStripeView((p) => !p)}
          getActionBadge={getActionBadge}
          getRowHistorySummary={(log) => {
            const itemHistory = getLogHistoryComparison(log, logs);
            return {
              hasHistory: itemHistory.hasHistory,
              beforeAmount: itemHistory.beforeAmount,
              afterAmount: itemHistory.afterAmount,
              difference: itemHistory.difference,
            };
          }}
          onInspectLog={(log) => setSelectedLog(log)}
          onOpenRemarkModal={() => setIsNoteModalOpen(true)}
          onOpenSystemAuditModal={() => setIsSystemAuditModalOpen(true)}
          onRefresh={() => loadAuditData(true)}
          onResetFilters={handleResetFilters}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onExportCSV={handleExportCSV}
          onExportExcel={handleExportExcel}
          onEmailReport={handleEmailReport}
        />
      ) : (
        <>
          {/* ========================================================================= */}
          {/* 1. FIXED PERMANENT HEADER */}
          {/* ========================================================================= */}
          <header className={cn(
            "shrink-0 z-20 border-b border-border bg-card shadow-xs print:hidden transition-all duration-150",
            selectedLog && "hidden"
          )}>
            <div className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => navigate(-1)}
                  className="p-2 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                  title={t('common.back')}
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="p-2.5 rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20 shadow-xs">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-xl font-black tracking-tight">
                      {t('audWb.title')}
                    </h1>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">
                      {t('audWb.badge')}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t('audWb.subtitle')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {isFounder && (
                  <button
                    onClick={() => setIsSystemAuditModalOpen(true)}
                    className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                    title={t('audWb.systemAuditBtn')}
                  >
                    <Shield className="w-4 h-4" />
                    <span>{t('audWb.systemAuditBtn')}</span>
                  </button>
                )}

                <button
                  onClick={() => setIsNoteModalOpen(true)}
                  className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('audWb.addRemark')}</span>
                </button>

                <button
                  onClick={() => loadAuditData(true)}
                  disabled={refreshing}
                  className="p-2 border border-border rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors cursor-pointer"
                  title={t('wb.refresh')}
                >
                  <RefreshCw className={cn("w-4 h-4", refreshing && "animate-spin text-primary")} />
                </button>

                <button
                  onClick={handleExportExcel}
                  disabled={filteredLogs.length === 0}
                  className="px-3 py-2 border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>{t('negWb.excel')}</span>
                </button>

                <button
                  onClick={handleExportCSV}
                  disabled={filteredLogs.length === 0}
                  className="px-3 py-2 border border-border bg-card hover:bg-muted/50 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-emerald-600" />
                  <span>{t('audWb.exportCsv')}</span>
                </button>

                <button
                  onClick={handleDownloadPDF}
                  disabled={filteredLogs.length === 0}
                  className="px-3 py-2 border border-border bg-card hover:bg-muted/50 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-primary" />
                  <span>{t('negWb.pdf')}</span>
                </button>

                <button
                  onClick={handlePrint}
                  className="px-3 py-2 border border-border bg-card hover:bg-muted/50 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-primary" />
                  <span>{t('audWb.printCertified')}</span>
                </button>

                <button
                  onClick={handleEmailReport}
                  className="px-3 py-2 border border-border bg-card hover:bg-muted/50 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Mail className="w-4 h-4 text-muted-foreground" />
                  <span>{t('negWb.email')}</span>
                </button>
              </div>
            </div>

        <div className="px-6 py-2.5 bg-muted/30 border-t border-border grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground">{t('audWb.totalActivities')}</p>
              <p className="text-sm font-black">{formatNumber(stats.total)}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600">
              <PlusCircle className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground">{t('audWb.entriesCreated')}</p>
              <p className="text-sm font-black text-emerald-600">{formatNumber(stats.created)}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground">{t('audWb.modifiedEntries')}</p>
              <p className="text-sm font-black text-blue-600">{formatNumber(stats.updated)}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground">{t('audWb.deletedRecords')}</p>
              <p className="text-sm font-black text-rose-600">{formatNumber(stats.deleted)}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-600">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground">{t('audWb.auditRemarks')}</p>
              <p className="text-sm font-black text-purple-600">{formatNumber(stats.notes)}</p>
            </div>
          </div>
        </div>

        {/* Filter Controls Bar */}
        <div className="px-6 py-3 border-t border-border flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder={t('audWb.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9.5 pr-4 py-2 bg-background border border-border rounded-xl text-xs focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="flex items-center gap-1 bg-background border border-border rounded-xl p-1 text-xs">
              <span className="text-[10px] font-bold uppercase text-muted-foreground px-2">
                {t('audWb.actionLabel')}
              </span>
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="bg-transparent text-xs font-semibold outline-none pr-2 py-0.5 cursor-pointer"
              >
                <option value="ALL">{t('audWb.allActions')}</option>
                <option value="CREATE">{t('audWb.created')}</option>
                <option value="UPDATE">{t('audWb.updated')}</option>
                <option value="DELETE">{t('audWb.deleted')}</option>
                <option value="NOTE">{t('audWb.remarks')}</option>
              </select>
            </div>

            <div className="flex items-center gap-1 bg-background border border-border rounded-xl p-1 text-xs">
              <span className="text-[10px] font-bold uppercase text-muted-foreground px-2">
                {t('audWb.moduleLabel')}
              </span>
              <select
                value={entityFilter}
                onChange={(e) => setEntityFilter(e.target.value)}
                className="bg-transparent text-xs font-semibold outline-none pr-2 py-0.5 cursor-pointer"
              >
                <option value="ALL">{t('audWb.allModules')}</option>
                <option value="VOUCHER">{t('audWb.vouchers')}</option>
                <option value="LEDGER">{t('audWb.ledgers')}</option>
                <option value="ITEM">{t('audWb.inventoryItems')}</option>
                <option value="SYSTEM">{t('audWb.systemSettings')}</option>
              </select>
            </div>

            <div className="flex items-center bg-background border border-border rounded-xl p-0.5 text-xs">
              {(['ALL', 'TODAY', 'YESTERDAY', 'WEEK', 'MONTH'] as const).map((preset) => (
                <button
                  key={preset}
                  onClick={() => setDatePreset(preset)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer",
                    datePreset === preset
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {preset === 'ALL' && t('audWb.presetAll')}
                  {preset === 'TODAY' && t('audWb.presetToday')}
                  {preset === 'YESTERDAY' && t('audWb.presetYesterday')}
                  {preset === 'WEEK' && t('audWb.presetWeek')}
                  {preset === 'MONTH' && t('audWb.presetMonth')}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-auto bg-muted/10 p-6 print:p-0 print:overflow-visible">
        {loading ? (
          <div className="h-64 flex flex-col items-center justify-center gap-3">
            <RefreshCw className="w-8 h-8 text-primary animate-spin" />
            <p className="text-xs font-medium text-muted-foreground">{t('audWb.loading')}</p>
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="h-64 border border-dashed border-border rounded-2xl flex flex-col items-center justify-center p-8 text-center bg-card">
            <div className="p-3 rounded-xl bg-muted text-muted-foreground mb-3">
              <ShieldCheck className="w-8 h-8" />
            </div>
            <h3 className="text-sm font-bold">{t('audWb.noRecords')}</h3>
            <p className="text-xs text-muted-foreground max-w-sm mt-1">{t('audWb.noRecordsDesc')}</p>
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur-md border-b border-border shadow-xs">
                <tr>
                  <th className="py-3 px-4 font-black text-muted-foreground uppercase tracking-wider text-[10px] align-middle">
                    {t('audWb.colDateTime')}
                  </th>
                  <th className="py-3 px-4 font-black text-muted-foreground uppercase tracking-wider text-[10px] align-middle">
                    {t('audWb.colActionType')}
                  </th>
                  <th className="py-3 px-4 font-black text-muted-foreground uppercase tracking-wider text-[10px] align-middle">
                    {t('audWb.colModuleVoucher')}
                  </th>
                  <th className="py-3 px-4 font-black text-muted-foreground uppercase tracking-wider text-[10px] align-middle">
                    {t('audWb.colPerformedBy')}
                  </th>
                  <th className="py-3 px-4 font-black text-muted-foreground uppercase tracking-wider text-[10px] align-middle">
                    {t('audWb.colAuditDetails')}
                  </th>
                  <th className="py-3 px-4 font-black text-muted-foreground uppercase tracking-wider text-[10px] text-right print:hidden align-middle">
                    {t('audWb.colInspect')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredLogs.map((log) => {
                  const dateObj = new Date(log.createdAt);
                  const isRecent = Date.now() - dateObj.getTime() < 3600000;

                  return (
                    <tr
                      key={log.id}
                      className="hover:bg-muted/40 transition-colors group cursor-pointer"
                      onClick={() => setSelectedLog(log)}
                    >
                      <td className="py-3 px-4 whitespace-nowrap align-middle">
                        <div className="font-bold text-foreground">
                          {dateObj.toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-US', {
                            year: 'numeric',
                            month: 'short',
                            day: '2-digit',
                          })}
                        </div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                          <span>{dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          {isRecent && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                              NEW
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap align-middle">
                        {getActionBadge(log.action)}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap align-middle">
                        <span className="font-mono font-bold text-foreground bg-muted/60 px-2 py-0.5 rounded-md text-[11px] border border-border">
                          {log.voucher_no || log.entity_id || (log.entity_type ? log.entity_type.toUpperCase() : 'SYSTEM')}
                        </span>
                        {log.v_type && (
                          <div className="text-[10px] text-muted-foreground mt-0.5 font-medium">
                            {log.v_type}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap align-middle">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center font-bold text-[10px]">
                            {(log.userName || log.userId || 'U')[0].toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold leading-tight text-foreground">
                              {log.userName || log.userId || 'System'}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              {log.userRole || 'Operator'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 align-middle">
                        <p className="text-foreground leading-relaxed font-medium line-clamp-2 max-w-xl">
                          {log.details}
                        </p>
                        {(() => {
                          const itemHistory = getLogHistoryComparison(log, logs);
                          if (itemHistory.hasHistory) {
                            return (
                              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold border border-rose-500/20">
                                  <span>{t('audWb.beforeLabel')}</span>
                                  <span className="font-mono">{formatCurrency(itemHistory.beforeAmount ?? 0)}</span>
                                </span>
                                <span className="text-muted-foreground text-[10px]">➔</span>
                                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20">
                                  <span>{t('audWb.afterLabel')}</span>
                                  <span className="font-mono">{formatCurrency(itemHistory.afterAmount ?? 0)}</span>
                                </span>
                                {itemHistory.difference !== undefined && (
                                  <span className={cn(
                                    "text-[10px] px-1.5 py-0.5 rounded font-mono font-bold",
                                    itemHistory.difference > 0 ? "text-emerald-600 bg-emerald-500/10" : itemHistory.difference < 0 ? "text-rose-600 bg-rose-500/10" : "text-muted-foreground"
                                  )}>
                                    ({itemHistory.difference > 0 ? `+${formatCurrency(itemHistory.difference)}` : formatCurrency(itemHistory.difference)})
                                  </span>
                                )}
                              </div>
                            );
                          }
                          if (log.amount !== undefined && log.amount > 0) {
                            return (
                              <span className="inline-block mt-1 text-[11px] font-black text-primary font-mono">
                                {t('audWb.amountLabel')} {formatCurrency(log.amount)}
                              </span>
                            );
                          }
                          return null;
                        })()}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap print:hidden align-middle">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLog(log);
                          }}
                          className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-primary hover:bg-muted transition-colors cursor-pointer"
                          title={t('audWb.inspectTitle')}
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
        </>
      )}

      {/* ========================================================================= */}
      {/* 3. AUDIT INSPECTION MODAL (Detailed Audit Record) */}
      {/* ========================================================================= */}
      {(() => {
        const history = getLogHistoryComparison(selectedLog, logs);
        const displayedFields = history.fields.filter((f) =>
          inspectorFilter === 'changed-only' ? f.status !== 'unchanged' : true
        );

        const getFieldLabel = (field: FieldDiffItem) => {
          const key = `auditInspector.field.${field.id}`;
          const translated = t(key);
          return translated !== key ? translated : field.label;
        };

        const renderDiffBadge = (status: DiffChangeType) => {
          switch (status) {
            case 'updated':
              return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                  <Edit3 className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                  <span>{t('auditInspector.badgeUpdated')}</span>
                </span>
              );
            case 'added':
              return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                  <PlusCircle className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>{t('auditInspector.badgeAdded')}</span>
                </span>
              );
            case 'removed':
              return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30">
                  <MinusCircle className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                  <span>{t('auditInspector.badgeRemoved')}</span>
                </span>
              );
            case 'unchanged':
            default:
              return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-muted-foreground border border-border">
                  <span>{t('auditInspector.badgeUnchanged')}</span>
                </span>
              );
          }
        };

        const renderFieldValue = (val: any, isCurrency?: boolean, isDate?: boolean, fallback = '—') => {
          if (val === undefined || val === null || val === '') {
            return <span className="text-muted-foreground italic font-normal text-xs">{fallback}</span>;
          }
          if (isCurrency && typeof val === 'number') {
            return <span className="font-mono font-bold">{formatCurrency(val)}</span>;
          }
          if (isDate && val) {
            return <span className="font-mono">{String(val)}</span>;
          }
          if (typeof val === 'number') {
            return <span className="font-mono font-bold">{formatNumber(val)}</span>;
          }
          return <span>{String(val)}</span>;
        };

        return (
          <EnterpriseModal
            id="audit-record-inspector-modal"
            isOpen={Boolean(selectedLog)}
            onClose={() => setSelectedLog(null)}
            size="full"
            className="max-w-5xl"
            bodyClassName="p-5 sm:p-6 space-y-4 text-xs"
            icon={<ShieldCheck className="w-5 h-5 text-primary" />}
            title={
              selectedLog ? (
                <span className="flex items-center gap-2">
                  <span>{t('auditInspector.title')}</span>
                  <span className="scale-90 origin-left">{getActionBadge(selectedLog.action)}</span>
                </span>
              ) : (
                t('auditInspector.title')
              )
            }
            subtitle={
              selectedLog ? (
                <span className="inline-flex items-center gap-2 font-mono text-[11px]">
                  <span>ID: {selectedLog.id}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyId(selectedLog.id)}
                    className="text-muted-foreground hover:text-primary transition-colors inline-flex items-center gap-1 cursor-pointer"
                    title={t('auditInspector.copyLogIdTitle')}
                  >
                    {copiedId ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    {copiedId && <span>{t('auditInspector.copiedShort')}</span>}
                  </button>
                </span>
              ) : undefined
            }
            headerExtra={
              <div className="hidden sm:inline-flex items-center p-1 rounded-xl bg-muted border border-border text-xs">
                <button
                  type="button"
                  onClick={() => setInspectorLayout('side-by-side')}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer',
                    inspectorLayout === 'side-by-side'
                      ? 'bg-card text-foreground shadow-xs border border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                  title={t('auditInspector.layoutSideTitle')}
                >
                  <Columns2 className="w-3.5 h-3.5 text-primary" />
                  <span>{t('auditInspector.layoutSide')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorLayout('stacked')}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer',
                    inspectorLayout === 'stacked'
                      ? 'bg-card text-foreground shadow-xs border border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                  title={t('auditInspector.layoutStackedTitle')}
                >
                  <Rows3 className="w-3.5 h-3.5 text-primary" />
                  <span>{t('auditInspector.layoutStacked')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorLayout('diff-table')}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer',
                    inspectorLayout === 'diff-table'
                      ? 'bg-card text-foreground shadow-xs border border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                  title={t('auditInspector.layoutTableTitle')}
                >
                  <TableIcon className="w-3.5 h-3.5 text-primary" />
                  <span>{t('auditInspector.layoutTable')}</span>
                </button>
              </div>
            }
            footer={
              selectedLog ? (
                <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                  <button
                    type="button"
                    onClick={() => handleCopyId(selectedLog.id)}
                    className="px-3 py-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-[11px] font-bold shadow-2xs transition-colors cursor-pointer"
                  >
                    {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId ? t('auditInspector.copiedFull') : t('auditInspector.copyLogId')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedLog(null)}
                    className="px-4 py-1.5 bg-primary text-primary-foreground rounded-lg font-bold text-xs shadow-xs hover:bg-primary/90 transition-all cursor-pointer"
                  >
                    {t('auditInspector.closeInspector')}
                  </button>
                </div>
              ) : undefined
            }
          >
            {selectedLog && (
              <>
                {/* 1. Executive Summary Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-muted/30 rounded-xl border border-border">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground">
                      {t('auditInspector.action')}
                    </span>
                    <div className="mt-0.5">{getActionBadge(selectedLog.action)}</div>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground">
                      {t('auditInspector.entityType')}
                    </span>
                    <p className="font-bold mt-0.5 capitalize">{selectedLog.entity_type || 'System'}</p>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground">
                      {t('auditInspector.user')}
                    </span>
                    <p className="font-bold mt-0.5">{selectedLog.userName || selectedLog.userId || 'System'}</p>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground">
                      {t('auditInspector.recordedAt')}
                    </span>
                    <p className="font-bold mt-0.5">{new Date(selectedLog.createdAt).toLocaleString()}</p>
                  </div>
                </div>

                {/* Narrative Statement */}
                <div>
                  <span className="text-[10px] uppercase font-bold text-muted-foreground">
                    {t('auditInspector.fullNarrative')}
                  </span>
                  <div className="mt-1 p-3 rounded-xl bg-background border border-border leading-relaxed font-medium text-foreground">
                    {selectedLog.details}
                  </div>
                </div>

                {/* 2. Visual Diff Summary Toolbar */}
                <div className="rounded-xl border border-border bg-card p-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
                  {/* Status Indicator Chips */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-bold text-muted-foreground mr-1">
                      {t('auditInspector.diffSummary')}
                    </span>
                    {/* Yellow for Updated */}
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-black font-mono border flex items-center gap-1',
                        history.counts.updated > 0
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
                          : 'bg-muted text-muted-foreground border-border opacity-60'
                      )}
                    >
                      <Edit3 className="w-3 h-3 text-amber-500" />
                      <span>
                        {history.counts.updated} {t('auditInspector.countUpdated')}
                      </span>
                    </span>

                    {/* Green for Added */}
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-black font-mono border flex items-center gap-1',
                        history.counts.added > 0
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                          : 'bg-muted text-muted-foreground border-border opacity-60'
                      )}
                    >
                      <PlusCircle className="w-3 h-3 text-emerald-500" />
                      <span>
                        {history.counts.added} {t('auditInspector.countAdded')}
                      </span>
                    </span>

                    {/* Red for Removed */}
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-black font-mono border flex items-center gap-1',
                        history.counts.removed > 0
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30'
                          : 'bg-muted text-muted-foreground border-border opacity-60'
                      )}
                    >
                      <MinusCircle className="w-3 h-3 text-rose-500" />
                      <span>
                        {history.counts.removed} {t('auditInspector.countRemoved')}
                      </span>
                    </span>

                    {/* Gray for Unchanged */}
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono border bg-muted text-muted-foreground border-border">
                      <span>
                        {history.counts.unchanged} {t('auditInspector.countUnchanged')}
                      </span>
                    </span>
                  </div>

                  {/* Filter & Net Financial Change */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Financial Difference Pill */}
                    {history.difference !== undefined && (
                      <div className="flex items-center gap-1 text-[11px] font-black font-mono">
                        {history.difference > 0 && <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />}
                        {history.difference < 0 && <TrendingDown className="w-3.5 h-3.5 text-rose-600" />}
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full border',
                            history.difference > 0
                              ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                              : history.difference < 0
                                ? 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                                : 'bg-muted text-muted-foreground border-border'
                          )}
                        >
                          {history.difference > 0
                            ? `+${formatCurrency(history.difference)} ${t('auditInspector.netLabel')}`
                            : `${formatCurrency(history.difference)} ${t('auditInspector.netLabel')}`}
                        </span>
                      </div>
                    )}

                    {/* Filter Toggle: All vs Changed Only */}
                    <div className="inline-flex items-center p-0.5 rounded-lg bg-muted border border-border">
                      <button
                        type="button"
                        onClick={() => setInspectorFilter('all')}
                        className={cn(
                          'px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer',
                          inspectorFilter === 'all'
                            ? 'bg-card text-foreground shadow-2xs font-black'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {t('auditInspector.allFieldsCount', { count: history.counts.total })}
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectorFilter('changed-only')}
                        className={cn(
                          'px-2 py-0.5 rounded text-[10px] font-bold transition-colors flex items-center gap-1 cursor-pointer',
                          inspectorFilter === 'changed-only'
                            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 font-black'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <span>{t('auditInspector.changedOnly')}</span>
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* 3. COMPARISON GRID LAYOUTS */}
                {displayedFields.length === 0 ? (
                  <div className="p-8 text-center bg-muted/20 border border-dashed border-border rounded-xl">
                    <p className="text-muted-foreground font-medium">
                      {t('auditInspector.noChangedFields')}
                    </p>
                    <button
                      type="button"
                      onClick={() => setInspectorFilter('all')}
                      className="mt-2 text-xs font-bold text-primary hover:underline cursor-pointer"
                    >
                      {t('auditInspector.showAllFields')}
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Mode A: Side-by-Side Comparison Grid */}
                    {inspectorLayout === 'side-by-side' && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                        {/* LEFT COLUMN: BEFORE (Old State) */}
                        <div className="rounded-xl border border-rose-500/25 bg-rose-500/[0.02] dark:bg-rose-950/[0.05] overflow-hidden flex flex-col shadow-xs">
                          <div className="px-4 py-2.5 bg-rose-500/10 border-b border-rose-500/20 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                              <span className="font-black text-xs uppercase tracking-wider text-rose-700 dark:text-rose-400">
                                {t('auditInspector.beforeOldState')}
                              </span>
                            </div>
                            <span className="text-[10px] font-bold text-rose-700 dark:text-rose-400 px-2 py-0.5 rounded bg-rose-500/15">
                              {t('auditInspector.previousRevision')}
                            </span>
                          </div>

                          <div className="p-3.5 space-y-2.5 flex-1">
                            {displayedFields.map((field) => {
                              const isUpd = field.status === 'updated';
                              const isRem = field.status === 'removed';
                              const isAdd = field.status === 'added';
                              return (
                                <div
                                  key={`before-${field.id}`}
                                  className={cn(
                                    'p-2.5 rounded-xl border transition-colors flex flex-col justify-between min-h-[62px]',
                                    isUpd
                                      ? 'bg-amber-500/10 border-amber-500/30'
                                      : isRem
                                        ? 'bg-rose-500/10 border-rose-500/30'
                                        : isAdd
                                          ? 'bg-muted/20 border-dashed border-border opacity-70'
                                          : 'bg-muted/30 border-border'
                                  )}
                                >
                                  <div className="flex items-center justify-between text-[11px] mb-1">
                                    <span className="font-bold text-muted-foreground">{getFieldLabel(field)}</span>
                                    {renderDiffBadge(field.status)}
                                  </div>
                                  <div
                                    className={cn(
                                      'text-xs',
                                      isUpd
                                        ? 'line-through text-muted-foreground font-mono'
                                        : isRem
                                          ? 'text-rose-600 dark:text-rose-400 font-bold'
                                          : isAdd
                                            ? 'text-muted-foreground italic text-[11px]'
                                            : 'font-medium text-foreground'
                                    )}
                                  >
                                    {isAdd
                                      ? t('auditInspector.notPresentPrior')
                                      : renderFieldValue(field.beforeValue, field.isCurrency, field.isDate)}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* RIGHT COLUMN: AFTER (Updated State) */}
                        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.02] dark:bg-emerald-950/[0.05] overflow-hidden flex flex-col shadow-xs">
                          <div className="px-4 py-2.5 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                              <span className="font-black text-xs uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                {t('auditInspector.afterUpdatedState')}
                              </span>
                            </div>
                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded bg-emerald-500/15">
                              {t('auditInspector.activeRecord')}
                            </span>
                          </div>

                          <div className="p-3.5 space-y-2.5 flex-1">
                            {displayedFields.map((field) => {
                              const isUpd = field.status === 'updated';
                              const isRem = field.status === 'removed';
                              const isAdd = field.status === 'added';
                              return (
                                <div
                                  key={`after-${field.id}`}
                                  className={cn(
                                    'p-2.5 rounded-xl border transition-colors flex flex-col justify-between min-h-[62px]',
                                    isUpd
                                      ? 'bg-amber-500/15 border-amber-500/40 shadow-xs ring-1 ring-amber-500/20'
                                      : isAdd
                                        ? 'bg-emerald-500/15 border-emerald-500/40 shadow-xs ring-1 ring-emerald-500/20'
                                        : isRem
                                          ? 'bg-muted/20 border-dashed border-border opacity-70'
                                          : 'bg-muted/30 border-border'
                                  )}
                                >
                                  <div className="flex items-center justify-between text-[11px] mb-1">
                                    <span className="font-bold text-muted-foreground">{getFieldLabel(field)}</span>
                                    {renderDiffBadge(field.status)}
                                  </div>
                                  <div
                                    className={cn(
                                      'text-xs',
                                      isUpd
                                        ? 'font-bold text-amber-800 dark:text-amber-300'
                                        : isAdd
                                          ? 'font-bold text-emerald-800 dark:text-emerald-300'
                                          : isRem
                                            ? 'text-muted-foreground italic text-[11px]'
                                            : 'font-medium text-foreground'
                                    )}
                                  >
                                    {isRem
                                      ? t('auditInspector.removedRevision')
                                      : renderFieldValue(field.afterValue, field.isCurrency, field.isDate)}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Mode B: Stacked Grid Comparison */}
                    {inspectorLayout === 'stacked' && (
                      <div className="space-y-3">
                        {/* BEFORE CARD */}
                        <div className="rounded-xl border border-rose-500/25 bg-rose-500/[0.02] dark:bg-rose-950/[0.05] overflow-hidden shadow-xs">
                          <div className="px-4 py-2.5 bg-rose-500/10 border-b border-rose-500/20 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                              <span className="font-black text-xs uppercase tracking-wider text-rose-700 dark:text-rose-400">
                                {t('auditInspector.stackedBefore')}
                              </span>
                            </div>
                            <span className="text-[10px] font-bold text-rose-700 dark:text-rose-400 px-2 py-0.5 rounded bg-rose-500/15">
                              {t('auditInspector.priorRevision')}
                            </span>
                          </div>
                          <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {displayedFields.map((field) => (
                              <div
                                key={`stacked-before-${field.id}`}
                                className={cn(
                                  'p-2.5 rounded-lg border',
                                  field.status === 'updated'
                                    ? 'bg-amber-500/10 border-amber-500/30'
                                    : field.status === 'removed'
                                      ? 'bg-rose-500/10 border-rose-500/30'
                                      : field.status === 'added'
                                        ? 'bg-muted/20 border-dashed border-border opacity-70'
                                        : 'bg-muted/30 border-border'
                                )}
                              >
                                <div className="flex items-center justify-between text-[11px] mb-1">
                                  <span className="font-bold text-muted-foreground">{getFieldLabel(field)}</span>
                                  {renderDiffBadge(field.status)}
                                </div>
                                <div
                                  className={cn(
                                    'text-xs',
                                    field.status === 'updated'
                                      ? 'line-through text-muted-foreground font-mono'
                                      : field.status === 'removed'
                                        ? 'text-rose-600 font-bold'
                                        : field.status === 'added'
                                          ? 'text-muted-foreground italic text-[11px]'
                                          : 'font-medium text-foreground'
                                  )}
                                >
                                  {field.status === 'added'
                                    ? '—'
                                    : renderFieldValue(field.beforeValue, field.isCurrency, field.isDate)}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Middle Direction Divider */}
                        <div className="flex items-center justify-center py-1">
                          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-muted border border-border text-[11px] font-bold text-muted-foreground shadow-2xs">
                            <ArrowDown className="w-3.5 h-3.5 text-primary" />
                            <span>{t('auditInspector.transformedModified')}</span>
                            {history.difference !== undefined && (
                              <span
                                className={cn(
                                  'font-mono font-black ml-1',
                                  history.difference > 0
                                    ? 'text-emerald-600'
                                    : history.difference < 0
                                      ? 'text-rose-600'
                                      : 'text-muted-foreground'
                                )}
                              >
                                ({history.difference > 0 ? `+${formatCurrency(history.difference)}` : formatCurrency(history.difference)})
                              </span>
                            )}
                          </div>
                        </div>

                        {/* AFTER CARD */}
                        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.02] dark:bg-emerald-950/[0.05] overflow-hidden shadow-xs">
                          <div className="px-4 py-2.5 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                              <span className="font-black text-xs uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                {t('auditInspector.stackedAfter')}
                              </span>
                            </div>
                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded bg-emerald-500/15">
                              {t('auditInspector.activeRecord')}
                            </span>
                          </div>
                          <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {displayedFields.map((field) => (
                              <div
                                key={`stacked-after-${field.id}`}
                                className={cn(
                                  'p-2.5 rounded-lg border',
                                  field.status === 'updated'
                                    ? 'bg-amber-500/15 border-amber-500/40 shadow-xs ring-1 ring-amber-500/20'
                                    : field.status === 'added'
                                      ? 'bg-emerald-500/15 border-emerald-500/40 shadow-xs ring-1 ring-emerald-500/20'
                                      : field.status === 'removed'
                                        ? 'bg-muted/20 border-dashed border-border opacity-70'
                                        : 'bg-muted/30 border-border'
                                )}
                              >
                                <div className="flex items-center justify-between text-[11px] mb-1">
                                  <span className="font-bold text-muted-foreground">{getFieldLabel(field)}</span>
                                  {renderDiffBadge(field.status)}
                                </div>
                                <div
                                  className={cn(
                                    'text-xs',
                                    field.status === 'updated'
                                      ? 'font-bold text-amber-800 dark:text-amber-300'
                                      : field.status === 'added'
                                        ? 'font-bold text-emerald-800 dark:text-emerald-300'
                                        : field.status === 'removed'
                                          ? 'text-muted-foreground italic text-[11px]'
                                          : 'font-medium text-foreground'
                                  )}
                                >
                                  {field.status === 'removed'
                                    ? '—'
                                    : renderFieldValue(field.afterValue, field.isCurrency, field.isDate)}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Mode C: Structured Diff Table (Workbench Table) */}
                    {inspectorLayout === 'diff-table' && (
                      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur-xs">
                            <tr className="border-b border-border text-[11px] font-black uppercase text-muted-foreground">
                              <th className="py-2.5 px-3.5">{t('auditInspector.colAttribute')}</th>
                              <th className="py-2.5 px-3.5 bg-rose-500/5 text-rose-700 dark:text-rose-400">
                                {t('auditInspector.colBefore')}
                              </th>
                              <th className="py-2.5 px-3.5 text-center">{t('auditInspector.colDiffStatus')}</th>
                              <th className="py-2.5 px-3.5 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400">
                                {t('auditInspector.colAfter')}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {displayedFields.map((field) => {
                              const isUpd = field.status === 'updated';
                              const isRem = field.status === 'removed';
                              const isAdd = field.status === 'added';
                              return (
                                <tr
                                  key={`table-${field.id}`}
                                  className={cn(
                                    'transition-colors',
                                    isUpd
                                      ? 'bg-amber-500/[0.04]'
                                      : isAdd
                                        ? 'bg-emerald-500/[0.04]'
                                        : isRem
                                          ? 'bg-rose-500/[0.04]'
                                          : 'hover:bg-muted/30'
                                  )}
                                >
                                  <td className="py-2.5 px-3.5 font-bold text-foreground">
                                    <span>{getFieldLabel(field)}</span>
                                    <span className="block text-[10px] font-mono text-muted-foreground font-normal">
                                      {field.id}
                                    </span>
                                  </td>
                                  <td
                                    className={cn(
                                      'py-2.5 px-3.5 bg-rose-500/[0.02]',
                                      isUpd
                                        ? 'line-through text-muted-foreground font-mono'
                                        : isRem
                                          ? 'text-rose-600 font-bold'
                                          : isAdd
                                            ? 'text-muted-foreground italic text-[11px]'
                                            : 'text-foreground font-medium'
                                    )}
                                  >
                                    {isAdd ? '—' : renderFieldValue(field.beforeValue, field.isCurrency, field.isDate)}
                                  </td>
                                  <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                                    {renderDiffBadge(field.status)}
                                  </td>
                                  <td
                                    className={cn(
                                      'py-2.5 px-3.5 bg-emerald-500/[0.02]',
                                      isUpd
                                        ? 'font-bold text-amber-800 dark:text-amber-300'
                                        : isAdd
                                          ? 'font-bold text-emerald-800 dark:text-emerald-300'
                                          : isRem
                                            ? 'text-muted-foreground italic text-[11px]'
                                            : 'text-foreground font-medium'
                                    )}
                                  >
                                    {isRem ? '—' : renderFieldValue(field.afterValue, field.isCurrency, field.isDate)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}

                {/* 4. Collapsible Raw Audit Metadata Payload */}
                <details className="group rounded-xl border border-border bg-muted/20 overflow-hidden text-xs">
                  <summary className="px-4 py-2.5 flex items-center justify-between cursor-pointer font-bold text-muted-foreground hover:text-foreground transition-colors select-none">
                    <div className="flex items-center gap-2">
                      <Code className="w-4 h-4 text-primary" />
                      <span>{t('auditInspector.rawPayload')}</span>
                    </div>
                    <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-muted border border-border">
                      {t('auditInspector.expandCollapse')}
                    </span>
                  </summary>
                  <div className="p-3.5 bg-card border-t border-border">
                    <pre className="p-3 rounded-lg bg-muted/60 font-mono text-[11px] leading-relaxed overflow-x-auto text-foreground border border-border">
                      {JSON.stringify(
                        {
                          id: selectedLog.id,
                          action: selectedLog.action,
                          entity_type: selectedLog.entity_type,
                          entity_id: selectedLog.entity_id,
                          voucher_no: selectedLog.voucher_no,
                          amount: selectedLog.amount,
                          before_amount: selectedLog.before_amount,
                          after_amount: selectedLog.after_amount,
                          party_name: selectedLog.party_name,
                          createdAt: selectedLog.createdAt,
                          details: selectedLog.details,
                          metadata: selectedLog.metadata,
                        },
                        null,
                        2
                      )}
                    </pre>
                  </div>
                </details>
              </>
            )}
          </EnterpriseModal>
        );
      })()}

      {/* ========================================================================= */}
      {/* 4. MANUAL AUDIT REMARK MODAL */}
      {/* ========================================================================= */}
      <EnterpriseModal
        isOpen={isNoteModalOpen}
        onClose={() => setIsNoteModalOpen(false)}
        title={t('auditInspector.remarkTitle')}
        icon={<ShieldCheck className="w-4 h-4 text-purple-600" />}
        size="md"
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setIsNoteModalOpen(false)}
              className="px-4 py-2 border border-border rounded-xl text-xs font-bold hover:bg-muted cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="audit-remark-form"
              disabled={submittingNote || !noteText.trim()}
              className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {submittingNote && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('auditInspector.remarkSaveBtn')}</span>
            </button>
          </div>
        }
      >
        <form id="audit-remark-form" onSubmit={handleSaveAuditNote} className="space-y-4 text-xs">
          <div>
            <label className="block font-bold text-muted-foreground mb-1.5">
              {t('auditInspector.remarkCategory')}
            </label>
            <select
              value={noteCategory}
              onChange={(e) => setNoteCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-background border border-border font-medium outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="Stock Verification">{t('auditInspector.catStockVerification')}</option>
              <option value="Bank Reconciliation">{t('auditInspector.catBankReconciliation')}</option>
              <option value="Cash Count">{t('auditInspector.catCashCount')}</option>
              <option value="Voucher Review">{t('auditInspector.catVoucherReview')}</option>
              <option value="Tax & VAT Filing">{t('auditInspector.catTaxVat')}</option>
              <option value="General Remark">{t('auditInspector.catGeneral')}</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-muted-foreground mb-1.5">
              {t('auditInspector.remarkObservation')}
            </label>
            <textarea
              required
              rows={4}
              placeholder={t('auditInspector.remarkPlaceholder')}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              className="w-full p-3 rounded-xl bg-background border border-border font-medium outline-none focus:ring-2 focus:ring-primary/20 resize-none leading-relaxed"
            />
          </div>

          <div className="p-3 bg-purple-500/10 rounded-xl border border-purple-500/20 text-[11px] text-purple-700 dark:text-purple-300">
            {t('auditInspector.remarkImmutableNotice')}
          </div>
        </form>
      </EnterpriseModal>

      {/* ========================================================================= */}
      {/* 5. FORMAL CERTIFIED PRINT / PDF LAYOUT */}
      {/* Strict User Rule: Page numbers MUST ONLY appear at top right corner */}
      {/* ========================================================================= */}
      <div className="hidden print:block p-8 bg-white text-black font-sans text-xs">
        {/* Top Header with Strict Top-Right Page Number */}
        <div className="flex justify-between items-start border-b-2 border-black pb-4 mb-4">
          <div>
            <h1 className="text-xl font-bold uppercase tracking-wider">{company?.name || t('auditPrint.companyNameFallback')}</h1>
            <p className="text-xs text-gray-700">{company?.address || t('auditPrint.addressFallback')}</p>
            <p className="text-xs text-gray-700">{t('auditPrint.phoneLabel')}: {company?.phone || 'N/A'} | {t('auditPrint.emailLabel')}: {company?.email || 'N/A'}</p>
            <h2 className="text-sm font-bold uppercase mt-2 text-black underline">
              {t('auditPrint.title')}
            </h2>
          </div>
          {/* Top-Right Page Numbering ONLY */}
          <div className="text-right">
            <p className="text-xs font-bold font-mono">{t('auditPrint.pageOf')}</p>
            <p className="text-[10px] text-gray-600">{t('auditPrint.generatedLabel')}: {new Date().toLocaleString()}</p>
            <p className="text-[10px] text-gray-600">{t('auditPrint.auditorLabel')}: {user?.displayName || user?.email || t('auditPrint.authorizedAuditor')}</p>
          </div>
        </div>

        {/* Audit Metrics Table */}
        <div className="grid grid-cols-4 gap-2 border border-black p-2 mb-4 text-[10px]">
          <div><strong>{t('auditPrint.totalLogs')}</strong> {stats.total}</div>
          <div><strong>{t('auditPrint.created')}</strong> {stats.created}</div>
          <div><strong>{t('auditPrint.modified')}</strong> {stats.updated}</div>
          <div><strong>{t('auditPrint.deletedVoid')}</strong> {stats.deleted}</div>
        </div>

        {/* Print Table */}
        <table className="w-full text-left border-collapse text-[10px] mb-8">
          <thead>
            <tr className="border-b-2 border-black bg-gray-100">
              <th className="py-2 px-1 font-bold">{t('auditPrint.colDateTime')}</th>
              <th className="py-2 px-1 font-bold">{t('auditPrint.colAction')}</th>
              <th className="py-2 px-1 font-bold">{t('auditPrint.colModuleRef')}</th>
              <th className="py-2 px-1 font-bold">{t('auditPrint.colUser')}</th>
              <th className="py-2 px-1 font-bold">{t('auditPrint.colDetails')}</th>
              <th className="py-2 px-1 font-bold text-right">{t('auditPrint.colAmount')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-300">
            {filteredLogs.map((l) => (
              <tr key={l.id}>
                <td className="py-1 px-1 whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</td>
                <td className="py-1 px-1 font-bold whitespace-nowrap">{l.action}</td>
                <td className="py-1 px-1 font-mono">{l.voucher_no || l.entity_id || l.entity_type}</td>
                <td className="py-1 px-1">{l.userName || l.userId}</td>
                <td className="py-1 px-1">{l.details}</td>
                <td className="py-1 px-1 text-right font-mono">{l.amount ? formatNumber(l.amount) : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Signatures */}
        <div className="grid grid-cols-3 gap-8 pt-12 text-center text-xs">
          <div className="border-t border-black pt-1">
            <p className="font-bold">{t('auditPrint.sigPreparedBy')}</p>
            <p className="text-[10px] text-gray-600">{t('auditPrint.sigPreparedRole')}</p>
          </div>
          <div className="border-t border-black pt-1">
            <p className="font-bold">{t('auditPrint.sigVerifiedBy')}</p>
            <p className="text-[10px] text-gray-600">{t('auditPrint.sigVerifiedRole')}</p>
          </div>
          <div className="border-t border-black pt-1">
            <p className="font-bold">{t('auditPrint.sigAuthorized')}</p>
            <p className="text-[10px] text-gray-600">{t('auditPrint.sigAuthorizedRole')}</p>
          </div>
        </div>
      </div>

      {/* Sovereign System Audit Trail & Forensics Modal (Founder Only) */}
      <AuditTrailDetailView
        isOpen={isSystemAuditModalOpen}
        onClose={() => setIsSystemAuditModalOpen(false)}
      />
    </div>
  );
};
