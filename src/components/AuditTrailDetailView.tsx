import React, { useState, useEffect, useMemo } from 'react';
import { 
  Shield, 
  ShieldAlert, 
  ShieldCheck, 
  AlertTriangle, 
  Search, 
  Filter, 
  Download, 
  RefreshCw, 
  X, 
  Copy, 
  Check, 
  ExternalLink, 
  Terminal, 
  Database, 
  Globe, 
  User, 
  Clock, 
  Laptop, 
  ArrowRight, 
  Lock, 
  Eye, 
  FileJson, 
  Layers,
  ChevronRight,
  Activity,
  AlertOctagon,
  Ban
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { SystemAuditLog } from '../types';
import { securityAuditService } from '../services/securityAuditService';
import { cn } from '../lib/utils';
import { format } from 'date-fns';
import { EnterpriseModal } from './ui/EnterpriseModal';

interface AuditTrailDetailViewProps {
  isOpen: boolean;
  onClose: () => void;
  initialSelectedLogId?: string | null;
}

export const AuditTrailDetailView: React.FC<AuditTrailDetailViewProps> = ({
  isOpen,
  onClose,
  initialSelectedLogId
}) => {
  const { user } = useAuth();
  const { showNotification } = useNotification();
  const { t } = useLanguage();

  // Strict Founder-Only Gate Check
  const isFounder = useMemo(() => {
    if (!user) return false;
    const email = user.email?.toLowerCase();
    const role = user.role;
    return role === 'Founder' || email === 'sapientman46@gmail.com';
  }, [user]);

  // State
  const [logs, setLogs] = useState<SystemAuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEventType, setSelectedEventType] = useState<string>('ALL');
  const [selectedSeverity, setSelectedSeverity] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [timeRange, setTimeRange] = useState<'24h' | '7d' | '30d' | 'all'>('all');
  const [selectedLog, setSelectedLog] = useState<SystemAuditLog | null>(null);
  const [activeDetailTab, setActiveDetailTab] = useState<'diff' | 'raw' | 'threat'>('diff');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Fetch logs on mount / open
  const fetchAuditLogs = async (force: boolean = false) => {
    if (!isFounder) return;
    setLoading(true);
    try {
      const data = await securityAuditService.getAuditLogs({ forceRefresh: force, limitCount: 150 });
      setLogs(data);
      if (initialSelectedLogId) {
        const found = data.find(l => l.id === initialSelectedLogId);
        if (found) setSelectedLog(found);
      }
    } catch (e) {
      console.error('Failed to load audit logs:', e);
      showNotification(t('secAudit.loadFailed'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchAuditLogs();
    }
  }, [isOpen, isFounder]);

  // Filter logs
  const filteredLogs = useMemo(() => {
    return logs.filter(log => {
      // Search term
      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const matchesSearch = 
          log.action.toLowerCase().includes(term) ||
          log.actor.email.toLowerCase().includes(term) ||
          log.actor.displayName.toLowerCase().includes(term) ||
          log.network.ipAddress.toLowerCase().includes(term) ||
          log.databaseTarget.collectionName.toLowerCase().includes(term) ||
          log.databaseTarget.documentId.toLowerCase().includes(term) ||
          (log.threatDetails?.reason && log.threatDetails.reason.toLowerCase().includes(term));
        if (!matchesSearch) return false;
      }

      // Event Type
      if (selectedEventType !== 'ALL' && log.eventType !== selectedEventType) {
        return false;
      }

      // Severity
      if (selectedSeverity !== 'ALL' && log.severity !== selectedSeverity) {
        return false;
      }

      // Status
      if (selectedStatus !== 'ALL' && log.status !== selectedStatus) {
        return false;
      }

      // Time Range
      if (timeRange !== 'all') {
        const logDate = new Date(log.timestamp).getTime();
        const now = Date.now();
        const diffHours = (now - logDate) / (1000 * 60 * 60);
        if (timeRange === '24h' && diffHours > 24) return false;
        if (timeRange === '7d' && diffHours > 24 * 7) return false;
        if (timeRange === '30d' && diffHours > 24 * 30) return false;
      }

      return true;
    });
  }, [logs, searchTerm, selectedEventType, selectedSeverity, selectedStatus, timeRange]);

  // Statistics
  const stats = useMemo(() => {
    const total = logs.length;
    const blocked = logs.filter(l => l.status === 'blocked').length;
    const suspicious = logs.filter(l => l.status === 'suspicious' || l.severity === 'critical').length;
    const mutations = logs.filter(l => l.changeHistory?.hasDiff).length;
    const uniqueIps = new Set(logs.map(l => l.network.ipAddress)).size;
    return { total, blocked, suspicious, mutations, uniqueIps };
  }, [logs]);

  // Copy to clipboard helper
  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(label);
    showNotification(t('secAudit.copiedLabel', { label }), 'success');
    setTimeout(() => setCopiedField(null), 2000);
  };

  // Export to CSV
  const handleExportCsv = () => {
    try {
      const headers = ['Timestamp', 'Severity', 'Status', 'Event Type', 'Action', 'Actor Email', 'Actor Role', 'Company', 'IP Address', 'Browser', 'OS', 'Target Collection', 'Target Doc ID'];
      const rows = filteredLogs.map(l => [
        `"${l.timestamp}"`,
        `"${l.severity}"`,
        `"${l.status}"`,
        `"${l.eventType}"`,
        `"${l.action.replace(/"/g, '""')}"`,
        `"${l.actor.email}"`,
        `"${l.actor.role}"`,
        `"${l.actor.companyName || ''}"`,
        `"${l.network.ipAddress}"`,
        `"${l.network.browser || ''}"`,
        `"${l.network.os || ''}"`,
        `"${l.databaseTarget.collectionName}"`,
        `"${l.databaseTarget.documentId}"`
      ]);

      const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `system_audit_trail_${format(new Date(), 'yyyy-MM-dd_HH-mm')}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showNotification(t('secAudit.csvSuccess'), 'success');
    } catch {
      showNotification(t('secAudit.csvFailed'), 'error');
    }
  };

  // Export to JSON
  const handleExportJson = () => {
    try {
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(filteredLogs, null, 2));
      const link = document.createElement('a');
      link.setAttribute('href', dataStr);
      link.setAttribute('download', `system_audit_trail_${format(new Date(), 'yyyy-MM-dd_HH-mm')}.json`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showNotification(t('secAudit.jsonSuccess'), 'success');
    } catch {
      showNotification(t('secAudit.jsonFailed'), 'error');
    }
  };

  if (!isOpen) return null;

  // Non-Founder Access Denied Protection Screen
  if (!isFounder) {
    return (
      <EnterpriseModal
        isOpen={isOpen}
        onClose={onClose}
        size="md"
        className="max-w-lg border-rose-500/40"
        title={t('secAudit.accessDeniedTitle')}
        icon={<Lock className="w-5 h-5 text-rose-500" />}
        footer={
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-secondary hover:bg-secondary/80 text-foreground font-bold rounded-xl uppercase tracking-wider text-xs transition-colors cursor-pointer"
          >
            {t('secAudit.closeWarning')}
          </button>
        }
      >
        <div className="space-y-4 text-center">
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t('secAudit.accessDeniedDesc')}
          </p>
          <div className="p-3 bg-muted/40 rounded-xl text-left border border-border text-[11px] font-mono text-muted-foreground space-y-1">
            <div className="text-rose-500 font-bold uppercase text-[10px]">
              {t('secAudit.invariantEnforced')}
            </div>
            <div>{t('secAudit.userLabel')}: {user?.email || t('secAudit.anonymous')}</div>
            <div>{t('secAudit.roleLabel')}: {user?.role || t('secAudit.guest')}</div>
            <div>{t('secAudit.statusLabel')}: {t('secAudit.blockedLogged')}</div>
          </div>
        </div>
      </EnterpriseModal>
    );
  }

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="full"
      className="max-w-7xl h-[94vh]"
      bodyClassName="p-0 flex flex-col min-h-0 overflow-hidden"
      icon={<Shield className="w-5 h-5 text-indigo-500" />}
      title={
        <span className="flex items-center gap-2 flex-wrap">
          <span>{t('secAudit.title')}</span>
          <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-widest bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 inline-flex items-center gap-1">
            <ShieldCheck className="w-3 h-3" /> {t('secAudit.founderAccess')}
          </span>
        </span>
      }
      subtitle={t('secAudit.subtitle')}
      headerExtra={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchAuditLogs(true)}
            disabled={loading}
            className="px-3 py-1.5 bg-muted hover:bg-muted/80 text-foreground rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors border border-border cursor-pointer disabled:opacity-50"
            title={t('secAudit.refreshTitle')}
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            <span>{t('common.refresh')}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 bg-muted hover:bg-muted/80 text-foreground rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors border border-border cursor-pointer"
            title={t('secAudit.csvTitle')}
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="px-3 py-1.5 bg-muted hover:bg-muted/80 text-foreground rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors border border-border cursor-pointer"
            title={t('secAudit.jsonTitle')}
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>
        </div>
      }
      footer={
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 w-full text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              {t('secAudit.kernelActive')}
            </span>
            <span>•</span>
            <span>{t('secAudit.zeroTrustEnabled')}</span>
            <span>•</span>
            <span>
              {t('secAudit.showingEvents', {
                shown: filteredLogs.length,
                total: logs.length,
              })}
            </span>
          </div>

          <div className="text-[10px] font-mono text-muted-foreground">
            {t('secAudit.strictAccessFounder')}
          </div>
        </div>
      }
    >
      {/* Security Metric Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 bg-muted/20 border-b border-border shrink-0">
        <div className="bg-card border border-border rounded-xl p-3 shadow-2xs">
          <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-blue-500" /> {t('secAudit.statTotalEvents')}
          </div>
          <div className="text-lg font-bold font-mono text-foreground mt-1">{stats.total}</div>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 shadow-2xs">
          <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider flex items-center gap-1.5">
            <Ban className="w-3.5 h-3.5 text-rose-500" /> {t('secAudit.statBlocked')}
          </div>
          <div className="text-lg font-bold font-mono text-rose-500 mt-1 flex items-center gap-2">
            {stats.blocked}
            {stats.blocked > 0 && (
              <span className="text-[9px] px-1.5 py-0.5 bg-rose-500/10 text-rose-500 rounded font-bold uppercase animate-pulse">
                {t('secAudit.alertBadge')}
              </span>
            )}
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 shadow-2xs">
          <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> {t('secAudit.statSuspicious')}
          </div>
          <div className="text-lg font-bold font-mono text-amber-500 mt-1">{stats.suspicious}</div>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 shadow-2xs">
          <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-emerald-500" /> {t('secAudit.statMutations')}
          </div>
          <div className="text-lg font-bold font-mono text-emerald-500 mt-1">{stats.mutations}</div>
        </div>

        <div className="bg-card border border-border rounded-xl p-3 shadow-2xs col-span-2 sm:col-span-1">
          <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-indigo-500" /> {t('secAudit.statIps')}
          </div>
          <div className="text-lg font-bold font-mono text-foreground mt-1">{stats.uniqueIps}</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-3.5 sm:p-4 border-b border-border bg-card/60 flex flex-wrap items-center gap-2.5 shrink-0">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={t('secAudit.searchPlaceholder')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-background border border-border rounded-lg pl-9 pr-14 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs cursor-pointer"
            >
              {t('secAudit.clear')}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedEventType}
            onChange={(e) => setSelectedEventType(e.target.value)}
            className="bg-background border border-border rounded-lg px-2.5 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary font-medium cursor-pointer"
          >
            <option value="ALL">{t('secAudit.allEventTypes')}</option>
            <option value="UNAUTHORIZED_ACCESS_ATTEMPT">{t('secAudit.evUnauthorized')}</option>
            <option value="PERMISSION_DENIED">{t('secAudit.evPermissionDenied')}</option>
            <option value="ROLE_PRIVILEGE_CHANGE">{t('secAudit.evPrivilegeChange')}</option>
            <option value="QUOTA_OVERRIDE">{t('secAudit.evQuotaOverride')}</option>
            <option value="DATA_MUTATION">{t('secAudit.evDataMutation')}</option>
            <option value="DATA_DELETION">{t('secAudit.evDataDeletion')}</option>
            <option value="LOGIN">{t('secAudit.evLogin')}</option>
            <option value="SECURITY_ALERT">{t('secAudit.evSecurityAlert')}</option>
          </select>

          <select
            value={selectedSeverity}
            onChange={(e) => setSelectedSeverity(e.target.value)}
            className="bg-background border border-border rounded-lg px-2.5 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary font-medium cursor-pointer"
          >
            <option value="ALL">{t('secAudit.allSeverities')}</option>
            <option value="critical">{t('secAudit.sevCritical')}</option>
            <option value="high">{t('secAudit.sevHigh')}</option>
            <option value="medium">{t('secAudit.sevMedium')}</option>
            <option value="low">{t('secAudit.sevLow')}</option>
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="bg-background border border-border rounded-lg px-2.5 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary font-medium cursor-pointer"
          >
            <option value="ALL">{t('secAudit.allStatuses')}</option>
            <option value="blocked">{t('secAudit.statusBlocked')}</option>
            <option value="allowed">{t('secAudit.statusAllowed')}</option>
            <option value="suspicious">{t('secAudit.statusSuspicious')}</option>
          </select>

          <div className="flex rounded-lg border border-border bg-background p-0.5 text-xs font-semibold">
            {(['24h', '7d', '30d', 'all'] as const).map((range) => (
              <button
                type="button"
                key={range}
                onClick={() => setTimeRange(range)}
                className={cn(
                  'px-2 py-1 rounded text-[11px] cursor-pointer transition-colors',
                  timeRange === range
                    ? 'bg-primary text-primary-foreground font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {range === 'all' ? t('secAudit.timeAll') : range}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content Area: Table + Side Detail Drawer */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col lg:flex-row">
        {/* Main Table Section (Scrollable with Sticky Header) */}
        <div
          className={cn(
            'flex-1 overflow-y-auto border-r border-border',
            selectedLog ? 'lg:max-w-[60%]' : 'w-full'
          )}
        >
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur border-b border-border shadow-xs">
              <tr>
                <th className="p-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground text-center">
                  #
                </th>
                <th className="p-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('secAudit.colTime')}
                </th>
                <th className="p-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('secAudit.colStatusSeverity')}
                </th>
                <th className="p-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('secAudit.colActionEvent')}
                </th>
                <th className="p-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('secAudit.colActor')}
                </th>
                <th className="p-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('secAudit.colIpDevice')}
                </th>
                <th className="p-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('secAudit.colDbTarget')}
                </th>
                <th className="p-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground text-right">
                  {t('secAudit.colInspect')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredLogs.length > 0 ? (
                filteredLogs.map((log, index) => {
                  const isSelected = selectedLog?.id === log.id;
                  const isBlocked = log.status === 'blocked';

                  return (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className={cn(
                        'transition-colors cursor-pointer group',
                        isSelected ? 'bg-primary/10 border-l-4 border-l-primary' : 'hover:bg-muted/40',
                        isBlocked && !isSelected && 'bg-rose-500/[0.03]'
                      )}
                    >
                      <td className="p-3 text-center text-[11px] font-mono text-muted-foreground">
                        {index + 1}
                      </td>
                      <td className="p-3 whitespace-nowrap text-xs">
                        <div className="font-semibold text-foreground">
                          {format(new Date(log.timestamp), 'dd MMM yyyy')}
                        </div>
                        <div className="text-[10px] font-mono text-muted-foreground">
                          {format(new Date(log.timestamp), 'HH:mm:ss')} BST
                        </div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider flex items-center gap-1',
                              log.status === 'blocked'
                                ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                                : log.status === 'suspicious'
                                  ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                                  : 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                            )}
                          >
                            {log.status === 'blocked' ? (
                              <Ban className="w-2.5 h-2.5" />
                            ) : (
                              <ShieldCheck className="w-2.5 h-2.5" />
                            )}
                            {log.status}
                          </span>
                          <span
                            className={cn(
                              'text-[8px] font-bold uppercase tracking-wider px-1.5 rounded',
                              log.severity === 'critical'
                                ? 'bg-rose-500 text-white animate-pulse'
                                : log.severity === 'high'
                                  ? 'bg-orange-500/10 text-orange-500'
                                  : log.severity === 'medium'
                                    ? 'bg-amber-500/10 text-amber-500'
                                    : 'bg-slate-500/10 text-slate-400'
                            )}
                          >
                            {log.severity}
                          </span>
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="max-w-[260px]">
                          <p
                            className={cn(
                              'text-xs font-bold truncate',
                              isBlocked ? 'text-rose-500' : 'text-foreground'
                            )}
                          >
                            {log.action}
                          </p>
                          {log.threatDetails?.reason && (
                            <p className="text-[10px] text-muted-foreground truncate italic">
                              {log.threatDetails.reason}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="text-xs">
                          <div className="font-semibold text-foreground flex items-center gap-1.5">
                            <User className="w-3 h-3 text-muted-foreground" />
                            <span className="truncate max-w-[130px]">{log.actor.displayName || 'System'}</span>
                          </div>
                          <div className="text-[10px] text-muted-foreground font-mono truncate max-w-[150px]">
                            {log.actor.email}
                          </div>
                          <span className="inline-block text-[9px] px-1 bg-muted rounded font-bold uppercase text-muted-foreground mt-0.5">
                            {log.actor.role}
                          </span>
                        </div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="text-xs">
                          <div className="font-mono font-bold text-foreground flex items-center gap-1">
                            <Globe className="w-3 h-3 text-primary" />
                            <span>{log.network.ipAddress}</span>
                          </div>
                          <div className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
                            <Laptop className="w-3 h-3" />
                            <span>{log.network.browser || 'Browser'} / {log.network.os || 'OS'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="text-xs">
                          <div className="font-bold text-primary font-mono flex items-center gap-1">
                            <Database className="w-3 h-3" />
                            <span>{log.databaseTarget.collectionName}</span>
                          </div>
                          <div className="text-[10px] text-muted-foreground font-mono truncate max-w-[120px]">
                            {log.databaseTarget.documentId}
                          </div>
                          {log.changeHistory?.hasDiff && (
                            <span className="text-[9px] text-emerald-500 font-bold">
                              {t('secAudit.fieldsAltered', {
                                count: log.changeHistory.changedFields?.length || 0,
                              })}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLog(log);
                          }}
                          className={cn(
                            'px-2.5 py-1 text-[10px] font-bold uppercase rounded-lg border transition-all inline-flex items-center gap-1 ml-auto cursor-pointer',
                            isSelected
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-muted/60 hover:bg-muted text-foreground border-border'
                          )}
                        >
                          <Eye className="w-3 h-3" />
                          <span>{t('secAudit.inspectBtn')}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="p-12 text-center text-muted-foreground">
                    <Shield className="w-10 h-10 mx-auto text-muted-foreground/30 mb-2" />
                    <p className="text-sm font-semibold">{t('secAudit.noEventsMatch')}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchTerm('');
                        setSelectedEventType('ALL');
                        setSelectedSeverity('ALL');
                        setSelectedStatus('ALL');
                        setTimeRange('all');
                      }}
                      className="mt-2 text-xs text-primary font-bold hover:underline cursor-pointer"
                    >
                      {t('secAudit.resetFilters')}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Side Drawer: Detailed Event Inspector */}
        {selectedLog ? (
          <div className="flex-1 lg:max-w-[40%] bg-card flex flex-col overflow-y-auto border-t lg:border-t-0 border-border">
            {/* Drawer Header */}
            <div className="p-4 border-b border-border bg-muted/30 flex items-center justify-between sticky top-0 z-10 backdrop-blur">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'p-1.5 rounded-lg',
                    selectedLog.status === 'blocked'
                      ? 'bg-rose-500/10 text-rose-500'
                      : 'bg-primary/10 text-primary'
                  )}
                >
                  <Terminal className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t('secAudit.forensicInspector')}
                  </h3>
                  <p className="text-[10px] font-mono text-muted-foreground">{selectedLog.id}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(JSON.stringify(selectedLog, null, 2), t('secAudit.fullJsonLabel'))}
                  className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors cursor-pointer"
                  title={t('secAudit.copyFullJson')}
                >
                  {copiedField === t('secAudit.fullJsonLabel') ? (
                    <Check className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors cursor-pointer"
                  title={t('secAudit.closeDrawer')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Drawer Body */}
            <div className="p-4 space-y-5 flex-1">
              {/* Threat Banner */}
              {selectedLog.threatDetails && (
                <div
                  className={cn(
                    'p-3 rounded-xl border text-xs space-y-1.5',
                    selectedLog.status === 'blocked'
                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                  )}
                >
                  <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[10px]">
                    <AlertOctagon className="w-3.5 h-3.5" />
                    <span>{t('secAudit.threatAssessment')}</span>
                  </div>
                  <div className="font-semibold text-foreground text-xs">
                    {selectedLog.threatDetails.reason}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10px] pt-1">
                    <div>
                      <span className="text-muted-foreground">{t('secAudit.attackVector')}: </span>
                      <span className="font-mono font-bold text-foreground">
                        {selectedLog.threatDetails.attackVector || t('secAudit.directRequest')}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">{t('secAudit.enforcement')}: </span>
                      <span className="font-mono font-bold text-foreground">
                        {selectedLog.threatDetails.mitigationTaken}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Actor & Identity Card */}
              <div className="bg-muted/30 border border-border rounded-xl p-3 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-primary" /> {t('secAudit.actorIdentity')}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[9px] font-bold uppercase">
                    {selectedLog.actor.role}
                  </span>
                </div>
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-foreground">
                    {selectedLog.actor.displayName || t('secAudit.anonymousActor')}
                  </div>
                  <div className="text-muted-foreground font-mono flex items-center justify-between">
                    <span>{selectedLog.actor.email}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(selectedLog.actor.email, t('secAudit.emailLabel'))}
                      className="text-[10px] hover:text-foreground text-muted-foreground cursor-pointer"
                    >
                      {t('secAudit.copyBtn')}
                    </button>
                  </div>
                  {selectedLog.actor.companyName && (
                    <div className="text-[11px] text-muted-foreground pt-1">
                      {t('secAudit.companyLabel')}:{' '}
                      <span className="font-semibold text-foreground">{selectedLog.actor.companyName}</span> (
                      {selectedLog.actor.companyId})
                    </div>
                  )}
                  <div className="text-[10px] text-muted-foreground font-mono">
                    UID: {selectedLog.actor.uid}
                  </div>
                </div>
              </div>

              {/* Network & Client Hardware Card */}
              <div className="bg-muted/30 border border-border rounded-xl p-3 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-indigo-500" /> {t('secAudit.clientHardwareIp')}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(selectedLog.network.ipAddress, t('secAudit.ipAddress'))}
                    className="text-primary hover:underline flex items-center gap-1 text-[10px] cursor-pointer"
                  >
                    <Copy className="w-3 h-3" /> {t('secAudit.copyIp')}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">{t('secAudit.ipAddress')}</span>
                    <span className="font-mono font-bold text-foreground">{selectedLog.network.ipAddress}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">{t('secAudit.geoLocation')}</span>
                    <span className="font-medium text-foreground">
                      {selectedLog.network.location || 'Dhaka, Bangladesh'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">{t('secAudit.browser')}</span>
                    <span className="font-medium text-foreground">
                      {selectedLog.network.browser || t('secAudit.unknown')}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">{t('secAudit.operatingSystem')}</span>
                    <span className="font-medium text-foreground">
                      {selectedLog.network.os || t('secAudit.unknown')}
                    </span>
                  </div>
                </div>

                {/* Raw User Agent block */}
                <div className="pt-2">
                  <span className="text-[10px] text-muted-foreground block mb-1">
                    {t('secAudit.rawUserAgent')}
                  </span>
                  <div className="p-2 bg-background border border-border rounded-lg text-[10px] font-mono text-muted-foreground break-all select-all">
                    {selectedLog.network.userAgent}
                  </div>
                </div>
              </div>

              {/* Database Change History / Diff Inspector */}
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <div className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-emerald-500" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {t('secAudit.dbChangeHistory')}
                    </h4>
                  </div>

                  {/* Inspector Tabs */}
                  <div className="flex rounded-lg border border-border bg-background p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('diff')}
                      className={cn(
                        'px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider cursor-pointer',
                        activeDetailTab === 'diff'
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {t('secAudit.diffView')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('raw')}
                      className={cn(
                        'px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider cursor-pointer',
                        activeDetailTab === 'raw'
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {t('secAudit.rawJson')}
                    </button>
                  </div>
                </div>

                {/* Target details */}
                <div className="text-xs flex items-center justify-between bg-muted/40 p-2.5 rounded-lg border border-border font-mono">
                  <div>
                    <span className="text-muted-foreground">{t('secAudit.collectionLabel')}: </span>
                    <span className="font-bold text-primary">{selectedLog.databaseTarget.collectionName}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">{t('secAudit.docLabel')}: </span>
                    <span className="font-bold text-foreground">{selectedLog.databaseTarget.documentId}</span>
                  </div>
                  <div>
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[9px] font-bold uppercase',
                        selectedLog.databaseTarget.operation === 'DELETE'
                          ? 'bg-rose-500/10 text-rose-500'
                          : selectedLog.databaseTarget.operation === 'CREATE'
                            ? 'bg-emerald-500/10 text-emerald-500'
                            : 'bg-blue-500/10 text-blue-500'
                      )}
                    >
                      {selectedLog.databaseTarget.operation}
                    </span>
                  </div>
                </div>

                {/* Tab 1: Diff View */}
                {activeDetailTab === 'diff' && (
                  <div className="space-y-2">
                    {selectedLog.changeHistory?.changedFields && selectedLog.changeHistory.changedFields.length > 0 ? (
                      <div className="border border-border rounded-xl overflow-hidden divide-y divide-border">
                        {selectedLog.changeHistory.changedFields.map((fieldDiff, i) => (
                          <div key={i} className="p-3 bg-card space-y-1.5 text-xs">
                            <div className="font-mono font-bold text-primary text-[11px] flex items-center gap-1.5">
                              <Layers className="w-3 h-3 text-muted-foreground" />
                              <span>{fieldDiff.field}</span>
                            </div>
                            <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                              <div className="p-2 bg-rose-500/10 border border-rose-500/20 rounded-lg text-rose-400">
                                <div className="text-[9px] uppercase font-bold text-rose-500 mb-0.5">
                                  {t('secAudit.previousValue')}
                                </div>
                                <div className="break-all">{JSON.stringify(fieldDiff.oldValue)}</div>
                              </div>
                              <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-400">
                                <div className="text-[9px] uppercase font-bold text-emerald-500 mb-0.5">
                                  {t('secAudit.newValue')}
                                </div>
                                <div className="break-all">{JSON.stringify(fieldDiff.newValue)}</div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-6 text-center text-muted-foreground bg-muted/20 rounded-xl border border-border text-xs italic">
                        {t('secAudit.noScalarDiff')}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 2: Raw JSON */}
                {activeDetailTab === 'raw' && (
                  <div className="relative">
                    <pre className="p-3 bg-black/80 text-emerald-400 rounded-xl border border-border text-[11px] font-mono overflow-x-auto max-h-[300px] select-all">
                      {JSON.stringify(selectedLog, null, 2)}
                    </pre>
                  </div>
                )}
              </div>

              {/* Action footer inside drawer */}
              <div className="pt-3 border-t border-border flex items-center justify-between text-xs">
                <div className="text-[10px] text-muted-foreground">
                  {t('secAudit.loggedAt')}: {format(new Date(selectedLog.timestamp), 'dd MMM yyyy, HH:mm:ss')}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    showNotification(t('secAudit.flagSuccess', { email: selectedLog.actor.email }), 'info');
                  }}
                  className="px-3 py-1.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 border border-rose-500/30 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                >
                  {t('secAudit.flagAccount')}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="hidden lg:flex flex-1 lg:max-w-[40%] bg-card/40 items-center justify-center p-8 text-center text-muted-foreground">
            <div className="space-y-2 max-w-xs">
              <Shield className="w-12 h-12 mx-auto text-muted-foreground/30" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                {t('secAudit.selectEventTitle')}
              </h3>
              <p className="text-xs leading-relaxed">
                {t('secAudit.selectEventDesc')}
              </p>
            </div>
          </div>
        )}
      </div>
    </EnterpriseModal>
  );
};
