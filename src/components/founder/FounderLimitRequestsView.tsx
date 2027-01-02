import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Infinity as InfinityIcon,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { erpService } from '../../services/erpService';
import { cn, formatNumber } from '../../lib/utils';
import { LimitDimensionKey, LimitUpgradeHistoryEntry, LimitUpgradeRequest } from '../../types';
import {
  LIMIT_DIMENSION_META,
  LimitSideDrawer,
  formatLimitDisplay,
} from '../subscription/LimitUpgradeRequestModal';
import { CompanyStats, safeFormatDate } from './types';

interface FounderLimitRequestsViewProps {
  companies: CompanyStats[];
  requests: LimitUpgradeRequest[];
  history: LimitUpgradeHistoryEntry[];
  onRefresh: () => Promise<void>;
  showNotification: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const STATUS_BADGE: Record<string, string> = {
  invited: 'bg-sky-500/10 text-sky-500 border-sky-500/30',
  pending: 'bg-amber-500/10 text-amber-500 border-amber-500/30',
  approved: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30',
  partially_approved: 'bg-indigo-500/10 text-indigo-500 border-indigo-500/30',
  rejected: 'bg-rose-500/10 text-rose-500 border-rose-500/30',
  cancelled: 'bg-muted text-muted-foreground border-border',
};

const MAX_LIMIT_VALUE = 100_000_000;

function formatCellValue(val?: number | null): string {
  if (val === undefined || val === null || Number.isNaN(Number(val))) return '∞';
  const num = Number(val);
  return num === -1 ? '∞' : formatNumber(Math.round(num));
}

function toInputStr(val: number): string {
  return Number.isFinite(val) ? String(Math.round(val)) : '-1';
}

function parseOverrideNumber(raw?: string): number {
  if (raw === undefined) return NaN;
  const trimmed = raw.trim();
  return trimmed === '' ? NaN : Number(trimmed);
}

export const FounderLimitRequestsView: React.FC<FounderLimitRequestsViewProps> = ({
  companies,
  requests,
  history,
  onRefresh,
  showNotification,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | LimitUpgradeRequest['status']>('all');
  const [activeRequest, setActiveRequest] = useState<LimitUpgradeRequest | null>(null);
  const [overrideValues, setOverrideValues] = useState<Record<string, string>>({});
  const [decisionNote, setDecisionNote] = useState('');
  const [noteManuallyEdited, setNoteManuallyEdited] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [extraDim, setExtraDim] = useState<LimitDimensionKey | ''>('');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteCompanyId, setInviteCompanyId] = useState('');
  const [inviteDims, setInviteDims] = useState<LimitDimensionKey[]>(['ledgers']);
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviteDays, setInviteDays] = useState(14);
  const [sendingInvite, setSendingInvite] = useState(false);
  const [refreshingList, setRefreshingList] = useState(false);
  const didMountRefreshRef = useRef(false);

  const toTimestampMs = (value: any): number => {
    if (!value) return 0;
    if (typeof value?.toDate === 'function') return value.toDate().getTime();
    if (typeof value?.seconds === 'number') return value.seconds * 1000;
    if (value instanceof Date) return value.getTime();
    const parsed = Date.parse(String(value));
    return Number.isFinite(parsed) ? parsed : 0;
  };

  useEffect(() => {
    if (didMountRefreshRef.current) return;
    didMountRefreshRef.current = true;
    onRefresh().catch(() => {});
  }, [onRefresh]);

  const handleManualRefresh = async () => {
    setRefreshingList(true);
    try {
      await onRefresh();
    } finally {
      setRefreshingList(false);
    }
  };

  const filteredRequests = useMemo(() => {
    const norm = (s: unknown) => String(s || '').trim().toLowerCase();
    const base = statusFilter === 'all' ? requests : requests.filter((r) => norm(r.status) === statusFilter);
    return [...base].sort((a, b) => {
      const aPending = norm(a.status) === 'pending' ? 0 : 1;
      const bPending = norm(b.status) === 'pending' ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt);
    });
  }, [requests, statusFilter]);

  const resolveCompanyCurrent = (companyId: string, key: LimitDimensionKey): number => {
    const comp = companies.find((c) => c.id === companyId);
    if (key === 'quotaLimit') {
      return typeof comp?.quotaLimit === 'number' && Number.isFinite(comp.quotaLimit)
        ? comp.quotaLimit
        : 10000;
    }
    const val = (comp?.customLimits as Record<string, unknown> | undefined)?.[key];
    return typeof val === 'number' && Number.isFinite(val) ? val : -1;
  };

  const buildDecisionNoteDraft = (
    req: LimitUpgradeRequest,
    overrides: Record<string, string>
  ): string => {
    const parts: string[] = [];
    for (const [key, raw] of Object.entries(overrides)) {
      const nextVal = parseOverrideNumber(raw);
      if (Number.isNaN(nextVal) || !Number.isInteger(nextVal)) continue;
      const reqItem = req.items.find((i) => i.key === key);
      const curRaw = reqItem
        ? Number(reqItem.currentLimit)
        : resolveCompanyCurrent(req.companyId, key as LimitDimensionKey);
      const curVal = Number.isFinite(curRaw) ? Math.round(curRaw) : -1;
      if (nextVal !== curVal) {
        const label = LIMIT_DIMENSION_META.find((m) => m.key === key)?.label || key;
        parts.push(`${label} ${formatCellValue(curVal)}→${formatCellValue(nextVal)}`);
      }
    }
    if (parts.length === 0) return 'Kept current limits.';
    return `Approved: ${parts.join(', ')}.`.slice(0, 1500);
  };

  const commitOverrides = (
    nextOverrides: Record<string, string>,
    req: LimitUpgradeRequest | null = activeRequest
  ) => {
    setOverrideValues(nextOverrides);
    if (req && !noteManuallyEdited) {
      setDecisionNote(buildDecisionNoteDraft(req, nextOverrides));
    }
  };

  const openNegotiation = (req: LimitUpgradeRequest) => {
    const nextOverrides: Record<string, string> = {};
    (req.items || []).forEach((it) => {
      const val = it.approvedLimit !== undefined ? it.approvedLimit : it.requestedLimit;
      nextOverrides[it.key] = toInputStr(Number(val));
    });
    setOverrideValues(nextOverrides);
    const existingNote = (req.founderNote || '').trim();
    if (existingNote) {
      setDecisionNote(existingNote);
      setNoteManuallyEdited(true);
    } else {
      setDecisionNote(buildDecisionNoteDraft(req, nextOverrides));
      setNoteManuallyEdited(false);
    }
    setExtraDim('');
    setActiveRequest(req);
  };

  const setRowValue = (key: string, nextVal: number) => {
    const clamped =
      nextVal === -1 ? -1 : Math.min(MAX_LIMIT_VALUE, Math.max(0, Math.round(nextVal)));
    commitOverrides({ ...overrideValues, [key]: String(clamped) });
  };

  const handleBumpRow = (key: string, delta: number, fallbackBase: number) => {
    const curNum = parseOverrideNumber(overrideValues[key]);
    const base =
      !Number.isNaN(curNum) && curNum >= 0 ? curNum : fallbackBase >= 0 ? fallbackBase : 0;
    const next = Math.min(MAX_LIMIT_VALUE, Math.max(0, Math.round(base + delta)));
    commitOverrides({ ...overrideValues, [key]: String(next) });
  };

  const handleToggleUnlimited = (key: string, fallbackFinite: number) => {
    const curNum = parseOverrideNumber(overrideValues[key]);
    const nextStr = curNum === -1 ? String(fallbackFinite >= 0 ? Math.round(fallbackFinite) : 0) : '-1';
    commitOverrides({ ...overrideValues, [key]: nextStr });
  };

  const handleResetRow = (key: string) => {
    if (!activeRequest) return;
    const reqItem = activeRequest.items.find((i) => i.key === key);
    if (reqItem) {
      const initialVal =
        reqItem.approvedLimit !== undefined ? reqItem.approvedLimit : reqItem.requestedLimit;
      setRowValue(key, Number(initialVal));
    } else {
      setRowValue(key, resolveCompanyCurrent(activeRequest.companyId, key as LimitDimensionKey));
    }
  };

  const handleResetAllToCurrent = () => {
    if (!activeRequest) return;
    const next: Record<string, string> = {};
    Object.keys(overrideValues).forEach((key) => {
      const reqItem = activeRequest.items.find((i) => i.key === key);
      const cur = reqItem
        ? Number(reqItem.currentLimit)
        : resolveCompanyCurrent(activeRequest.companyId, key as LimitDimensionKey);
      next[key] = toInputStr(cur);
    });
    commitOverrides(next);
  };

  const handleUseAllRequested = () => {
    if (!activeRequest) return;
    const next: Record<string, string> = {};
    Object.keys(overrideValues).forEach((key) => {
      const reqItem = activeRequest.items.find((i) => i.key === key);
      next[key] = reqItem
        ? toInputStr(Number(reqItem.requestedLimit))
        : toInputStr(resolveCompanyCurrent(activeRequest.companyId, key as LimitDimensionKey));
    });
    commitOverrides(next);
  };

  const handleAddExtraDim = () => {
    if (!extraDim || !activeRequest || overrideValues[extraDim] !== undefined) return;
    const cur = resolveCompanyCurrent(activeRequest.companyId, extraDim);
    commitOverrides({ ...overrideValues, [extraDim]: toInputStr(cur) });
    setExtraDim('');
  };

  const handleRegenerateNote = () => {
    if (!activeRequest) return;
    setDecisionNote(buildDecisionNoteDraft(activeRequest, overrideValues));
    setNoteManuallyEdited(false);
  };

  const handleDecision = async (decision: 'approve' | 'reject') => {
    if (!activeRequest) return;
    const overrides: Record<string, number> = {};
    if (decision === 'approve') {
      for (const [key, raw] of Object.entries(overrideValues)) {
        const num = parseOverrideNumber(raw);
        if (!Number.isInteger(num) || (num !== -1 && (num < 0 || num > MAX_LIMIT_VALUE))) {
          showNotification(
            `Invalid override for ${key}. Enter an integer >= 0 or -1 for Unlimited.`,
            'error'
          );
          return;
        }
        overrides[key] = num;
      }
    }
    const trimmedNote = decisionNote.trim();
    const finalNote =
      decision === 'reject' && (!trimmedNote || !noteManuallyEdited)
        ? 'Rejected limit upgrade request.'
        : trimmedNote;

    setProcessing(true);
    try {
      const res = await erpService.reviewLimitUpgradeRequest({
        requestId: activeRequest.id,
        companyId: activeRequest.companyId,
        decision,
        decisionNote: finalNote,
        overrides,
      });
      showNotification(
        decision === 'approve'
          ? `Limits updated (${res?.status || 'approved'}). Company notified.`
          : 'Request rejected and company notified.',
        'success'
      );
      setActiveRequest(null);
      await onRefresh();
    } catch (err: any) {
      showNotification(err?.message || `Failed to ${decision} request`, 'error');
    } finally {
      setProcessing(false);
    }
  };

  const handleSendInvite = async () => {
    if (!inviteCompanyId) {
      showNotification('Select a company first.', 'error');
      return;
    }
    const comp = companies.find((c) => c.id === inviteCompanyId);
    setSendingInvite(true);
    try {
      await erpService.enableCompanyLimitRequestForm({
        companyId: inviteCompanyId,
        companyName: comp?.name || inviteCompanyId,
        suggestedDimensions: inviteDims.length > 0 ? inviteDims : ['ledgers'],
        message: inviteMessage.trim(),
        expiresInDays: inviteDays,
      });
      showNotification(`Limit Request Form enabled for ${comp?.name || inviteCompanyId}.`, 'success');
      setInviteOpen(false);
      setInviteMessage('');
      setInviteCompanyId('');
      setInviteDims(['ledgers']);
      await onRefresh();
    } catch (err: any) {
      showNotification(err?.message || 'Failed to enable limit request form', 'error');
    } finally {
      setSendingInvite(false);
    }
  };

  const downgradeWarnings = useMemo(() => {
    if (!activeRequest) return [];
    const warns: string[] = [];
    for (const [key, raw] of Object.entries(overrideValues)) {
      const num = parseOverrideNumber(raw);
      if (Number.isNaN(num) || num === -1) continue;
      const item = activeRequest.items.find((it) => it.key === key);
      const label = LIMIT_DIMENSION_META.find((m) => m.key === key)?.label || key;
      if (item && item.currentUsage !== undefined && num < item.currentUsage) {
        warns.push(`${label}: ${formatNumber(num)} is below current usage (${formatNumber(item.currentUsage)}).`);
      } else if (item && item.currentLimit !== -1 && num < item.currentLimit) {
        warns.push(`${label}: ${formatNumber(num)} lowers current limit (${formatNumber(item.currentLimit)}).`);
      }
    }
    return warns;
  }, [activeRequest, overrideValues]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'pending', 'invited', 'approved', 'partially_approved', 'rejected', 'cancelled'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={cn(
                'px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider border transition-colors cursor-pointer',
                statusFilter === st
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-muted-foreground border-border hover:text-foreground'
              )}
            >
              {st.replace('_', ' ')} (
              {st === 'all'
                ? requests.length
                : requests.filter((r) => String(r.status || '').trim().toLowerCase() === st).length}
              )
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshingList}
            className="px-2.5 py-1.5 rounded-lg border border-border bg-background text-foreground text-[10px] font-bold uppercase tracking-wider hover:bg-muted inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            title="Refresh limit requests"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', refreshingList && 'animate-spin')} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest hover:bg-primary/90 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Send Limit Request Form
          </button>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto max-h-[60vh]">
          <table className="w-full text-xs">
            <thead className="bg-muted/60 border-b border-border sticky top-0 z-10">
              <tr>
                <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wider align-middle">Company</th>
                <th className="py-2 px-3 text-center text-[10px] font-bold uppercase tracking-wider align-middle">Status</th>
                <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wider align-middle">Requested Breakdown</th>
                <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wider align-middle">Reason / Note</th>
                <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wider align-middle">Updated</th>
                <th className="py-2 px-3 text-right text-[10px] font-bold uppercase tracking-wider align-middle">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-muted-foreground align-middle">
                    No limit upgrade requests in this view.
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-muted/20 transition-colors">
                    <td className="py-2 px-3 align-middle">
                      <div className="font-bold text-foreground">{req.companyName}</div>
                      <div className="text-[10px] text-muted-foreground font-mono">{req.companyId}</div>
                    </td>
                    <td className="py-2 px-3 text-center align-middle">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider',
                          STATUS_BADGE[req.status] || STATUS_BADGE.cancelled
                        )}
                      >
                        {req.status === 'pending' && <Clock className="w-3 h-3" />}
                        {(req.status === 'approved' || req.status === 'partially_approved') && <CheckCircle2 className="w-3 h-3" />}
                        {req.status === 'rejected' && <XCircle className="w-3 h-3" />}
                        {req.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2 px-3 align-middle">
                      <div className="flex flex-wrap gap-1.5">
                        {(req.items || []).map((it) => {
                          const meta = LIMIT_DIMENSION_META.find((m) => m.key === it.key);
                          const unitSuffix = meta?.key === 'storageMb' ? ' MB' : '';
                          const isDecided =
                            req.status === 'approved' || req.status === 'partially_approved';
                          const isRejectedReq = req.status === 'rejected';
                          const hasNegotiated =
                            isDecided &&
                            it.approvedLimit !== undefined &&
                            it.approvedLimit !== it.requestedLimit;
                          const targetVal =
                            isDecided && it.approvedLimit !== undefined
                              ? it.approvedLimit
                              : it.requestedLimit;
                          const oldNum = Number(it.currentLimit);
                          const targetNum = Number(targetVal);
                          const delta = (() => {
                            if (!Number.isFinite(oldNum) || !Number.isFinite(targetNum)) return null;
                            if (oldNum === targetNum) return { text: '0', kind: 'same' as const };
                            if (targetNum === -1) return { text: '∞', kind: 'inf' as const };
                            if (oldNum === -1) return { text: 'cap', kind: 'down' as const };
                            const d = Math.round(targetNum - oldNum);
                            return d > 0
                              ? { text: `+${formatNumber(d)}`, kind: 'up' as const }
                              : { text: `−${formatNumber(Math.abs(d))}`, kind: 'down' as const };
                          })();
                          return (
                            <span
                              key={it.key}
                              className="inline-flex items-center flex-wrap gap-x-1 gap-y-0.5 px-2 py-0.5 rounded bg-muted/50 border border-border/80 text-[10.5px] leading-tight tabular-nums"
                            >
                              <span className="font-sans font-medium text-foreground/90">
                                {meta?.label || it.key}
                              </span>
                              <span className="text-muted-foreground">
                                {formatCellValue(it.currentLimit)}
                                {it.currentLimit !== -1 ? unitSuffix : ''}
                              </span>
                              <ArrowRight className="w-2.5 h-2.5 text-muted-foreground/60 shrink-0" />
                              {hasNegotiated && (
                                <span className="text-muted-foreground/70 line-through decoration-muted-foreground/50">
                                  {formatCellValue(it.requestedLimit)}
                                  {it.requestedLimit !== -1 ? unitSuffix : ''}
                                </span>
                              )}
                              <span
                                className={cn(
                                  'font-semibold',
                                  isRejectedReq
                                    ? 'text-muted-foreground line-through decoration-rose-500/60'
                                    : isDecided
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-foreground'
                                )}
                              >
                                {formatCellValue(targetVal)}
                                {targetVal !== -1 ? unitSuffix : ''}
                              </span>
                              {delta && !isRejectedReq && delta.kind !== 'same' && (
                                <span
                                  className={cn(
                                    'px-1 py-px rounded text-[9.5px] font-semibold leading-none',
                                    delta.kind === 'down'
                                      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
                                      : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                  )}
                                >
                                  {delta.text}
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td
                      className="py-2 px-3 align-middle text-[11px] text-muted-foreground max-w-xs truncate"
                      title={req.founderNote || req.reason || req.invitedMessage || ''}
                    >
                      {req.founderNote || req.reason || req.invitedMessage || '—'}
                    </td>
                    <td className="py-2 px-3 align-middle font-mono text-[10px] text-muted-foreground whitespace-nowrap tabular-nums">
                      {safeFormatDate(req.reviewedAt || req.updatedAt || req.createdAt, 'dd MMM yyyy HH:mm')}
                    </td>
                    <td className="py-2 px-3 text-right align-middle whitespace-nowrap">
                      {req.status === 'pending' ? (
                        <button
                          type="button"
                          onClick={() => openNegotiation(req)}
                          className="px-3 py-1 rounded-lg bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-wider hover:bg-primary/90 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          Review / Negotiate
                        </button>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">{req.reviewedByEmail || '—'}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {history.length > 0 && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-2 border-b border-border bg-muted/30 text-[10px] font-bold uppercase tracking-widest text-foreground">
            Recent Immutable Decision History ({history.length})
          </div>
          <div className="overflow-x-auto max-h-60">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 border-b border-border sticky top-0 z-10">
                <tr>
                  <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wider align-middle">When</th>
                  <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wider align-middle">Company</th>
                  <th className="py-2 px-3 text-center text-[10px] font-bold uppercase tracking-wider align-middle">Action</th>
                  <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wider align-middle">Diff (Old → New)</th>
                  <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wider align-middle">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {history.slice(0, 25).map((h) => (
                  <tr key={h.id} className="hover:bg-muted/15 transition-colors">
                    <td className="py-2 px-3 align-middle font-mono text-[10px] text-muted-foreground whitespace-nowrap tabular-nums">
                      {safeFormatDate(h.createdAt, 'dd MMM yyyy HH:mm')}
                    </td>
                    <td className="py-2 px-3 align-middle font-semibold text-foreground">{h.companyName}</td>
                    <td className="py-2 px-3 align-middle text-center">
                      <span className={cn('px-2 py-0.5 rounded border text-[9.5px] font-bold uppercase tracking-wide', STATUS_BADGE[h.action] || STATUS_BADGE.cancelled)}>
                        {h.action.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2 px-3 align-middle">
                      {h.changes?.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {h.changes.map((c) => {
                            const meta = LIMIT_DIMENSION_META.find((m) => m.key === c.key);
                            const unitSuffix = meta?.key === 'storageMb' ? ' MB' : '';
                            const oldNum = Number(c.oldValue);
                            const newNum = Number(c.newValue);
                            const delta = (() => {
                              if (!Number.isFinite(oldNum) || !Number.isFinite(newNum)) return null;
                              if (oldNum === newNum) return { text: 'unchanged', kind: 'same' as const };
                              if (newNum === -1) return { text: '∞', kind: 'inf' as const };
                              if (oldNum === -1) return { text: 'cap', kind: 'down' as const };
                              const d = Math.round(newNum - oldNum);
                              return d > 0
                                ? { text: `+${formatNumber(d)}`, kind: 'up' as const }
                                : { text: `−${formatNumber(Math.abs(d))}`, kind: 'down' as const };
                            })();
                            return (
                              <span
                                key={`${h.id}-${c.key}`}
                                className="inline-flex items-center flex-wrap gap-x-1 gap-y-0.5 px-2 py-0.5 rounded bg-muted/50 border border-border/80 text-[10.5px] leading-tight tabular-nums"
                              >
                                <span className="font-sans font-medium text-foreground/90">
                                  {meta?.label || c.key}
                                </span>
                                <span className="text-muted-foreground">
                                  {formatCellValue(c.oldValue)}
                                  {c.oldValue !== -1 ? unitSuffix : ''}
                                </span>
                                <ArrowRight className="w-2.5 h-2.5 text-muted-foreground/60 shrink-0" />
                                <span
                                  className={cn(
                                    'font-semibold',
                                    delta?.kind === 'same'
                                      ? 'text-muted-foreground'
                                      : delta?.kind === 'down'
                                        ? 'text-rose-700 dark:text-rose-400'
                                        : 'text-emerald-700 dark:text-emerald-400'
                                  )}
                                >
                                  {formatCellValue(c.newValue)}
                                  {c.newValue !== -1 ? unitSuffix : ''}
                                </span>
                                {delta && delta.kind !== 'same' && (
                                  <span
                                    className={cn(
                                      'px-1 py-px rounded text-[9.5px] font-semibold leading-none',
                                      delta.kind === 'down'
                                        ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
                                        : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                    )}
                                  >
                                    {delta.text}
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-[10.5px] text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-2 px-3 align-middle text-[11px] text-muted-foreground max-w-xs truncate" title={h.decisionNote || ''}>
                      {h.decisionNote || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Right-Side Negotiation Drawer */}
      <LimitSideDrawer
        isOpen={Boolean(activeRequest)}
        onClose={() => !processing && setActiveRequest(null)}
        title="Negotiate & Decide Limit Request"
        subtitle={activeRequest?.companyName || ''}
        icon={<SlidersHorizontal className="w-4 h-4 text-primary" />}
        widthClassName="sm:max-w-2xl lg:max-w-3xl"
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            <button
              type="button"
              disabled={processing}
              onClick={() => handleDecision('reject')}
              className="px-3.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              Reject Request
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={processing}
                onClick={() => setActiveRequest(null)}
                className="px-3.5 py-2 rounded-lg border border-border text-xs font-bold uppercase tracking-wider text-foreground hover:bg-muted disabled:opacity-50 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => handleDecision('approve')}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {processing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                Approve & Apply
              </button>
            </div>
          </div>
        }
      >
        {activeRequest && (
          <div className="space-y-3.5">
            {activeRequest.reason && (
              <div className="rounded-lg bg-muted/40 border border-border px-3 py-2 text-xs text-foreground">
                <span className="font-bold uppercase tracking-wider text-[10px] text-muted-foreground mr-1.5">Reason:</span>
                {activeRequest.reason}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Click Current / Requested to copy
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResetAllToCurrent}
                  className="px-2 py-1 rounded-md border border-border bg-background hover:bg-muted text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset All to Current
                </button>
                <button
                  type="button"
                  onClick={handleUseAllRequested}
                  className="px-2 py-1 rounded-md border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 transition-colors cursor-pointer"
                >
                  Use Requested
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-border rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-muted/60 border-b border-border sticky top-0 z-10">
                  <tr>
                    <th className="py-1.5 px-2.5 text-left text-[10px] font-bold uppercase tracking-wider align-middle">Dimension</th>
                    <th className="py-1.5 px-2.5 text-right text-[10px] font-bold uppercase tracking-wider align-middle">Current</th>
                    <th className="py-1.5 px-2.5 text-right text-[10px] font-bold uppercase tracking-wider align-middle">Requested</th>
                    <th className="py-1.5 px-2.5 text-right text-[10px] font-bold uppercase tracking-wider align-middle">Approved Override</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {Object.keys(overrideValues).map((key) => {
                    const meta = LIMIT_DIMENSION_META.find((m) => m.key === key);
                    const reqItem = activeRequest.items.find((i) => i.key === key);
                    const rawVal = overrideValues[key] ?? '';
                    const currentVal = reqItem
                      ? Number(reqItem.currentLimit)
                      : resolveCompanyCurrent(activeRequest.companyId, key as LimitDimensionKey);
                    const normalizedCurrent = Number.isFinite(currentVal) ? Math.round(currentVal) : -1;
                    const requestedVal = reqItem ? Number(reqItem.requestedLimit) : null;
                    const parsedOverride = parseOverrideNumber(rawVal);
                    const isUnlimited = parsedOverride === -1;
                    const isMatchCurrent = !Number.isNaN(parsedOverride) && parsedOverride === normalizedCurrent;
                    const isMatchRequested =
                      requestedVal !== null && !Number.isNaN(parsedOverride) && parsedOverride === Math.round(requestedVal);
                    const initialVal = reqItem
                      ? Number(reqItem.approvedLimit !== undefined ? reqItem.approvedLimit : reqItem.requestedLimit)
                      : normalizedCurrent;
                    const isModified = !Number.isNaN(parsedOverride) && parsedOverride !== Math.round(initialVal);

                    return (
                      <tr key={key} className={cn('transition-colors', isModified ? 'bg-primary/[0.04]' : 'hover:bg-muted/20')}>
                        <td className="py-1.5 px-2.5 align-middle font-semibold text-foreground whitespace-nowrap">
                          <span>{meta?.label || key}</span>
                          {meta?.unit && <span className="ml-1 text-[10px] font-normal text-muted-foreground">({meta.unit})</span>}
                          {meta?.displayOnly && (
                            <span className="ml-1.5 px-1 py-0.5 rounded bg-muted text-[9px] font-bold text-muted-foreground uppercase">Info</span>
                          )}
                        </td>

                        <td className="py-1.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <button
                            type="button"
                            title="Copy current value"
                            onClick={() => setRowValue(key, normalizedCurrent)}
                            className={cn(
                              'px-1.5 py-0.5 rounded font-mono text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                              isMatchCurrent ? 'bg-muted text-foreground font-bold ring-1 ring-border' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                            )}
                          >
                            {formatCellValue(normalizedCurrent)}
                          </button>
                        </td>

                        <td className="py-1.5 px-2.5 text-right align-middle whitespace-nowrap">
                          {requestedVal !== null ? (
                            <button
                              type="button"
                              title="Copy requested value"
                              onClick={() => setRowValue(key, requestedVal)}
                              className={cn(
                                'px-1.5 py-0.5 rounded font-mono text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50',
                                isMatchRequested
                                  ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold ring-1 ring-amber-500/40'
                                  : 'text-amber-600 dark:text-amber-400 hover:bg-amber-500/15'
                              )}
                            >
                              {formatCellValue(requestedVal)}
                            </button>
                          ) : (
                            <span className="px-1.5 py-0.5 text-[10px] text-muted-foreground italic">Added</span>
                          )}
                        </td>

                        <td className="py-1.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <input
                              type="number"
                              min={-1}
                              max={MAX_LIMIT_VALUE}
                              step={1}
                              value={isUnlimited ? '' : rawVal}
                              placeholder={isUnlimited ? '∞' : '0'}
                              aria-label={`Approved override for ${meta?.label || key}`}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => commitOverrides({ ...overrideValues, [key]: e.target.value })}
                              className={cn(
                                'w-20 px-2 py-1 rounded border bg-background text-right font-mono text-xs outline-none focus:border-primary focus:ring-1 focus:ring-primary/30',
                                isUnlimited ? 'border-emerald-500/50 text-emerald-600 dark:text-emerald-400 font-bold' : 'border-border text-foreground'
                              )}
                            />
                            <button
                              type="button"
                              title="Add 500"
                              onClick={() => handleBumpRow(key, 500, normalizedCurrent)}
                              className="px-1.5 h-6 inline-flex items-center justify-center rounded border border-border bg-background hover:bg-muted text-[10px] font-mono font-bold text-foreground transition-colors cursor-pointer"
                            >
                              +500
                            </button>
                            <button
                              type="button"
                              title="Toggle Unlimited (-1)"
                              onClick={() => handleToggleUnlimited(key, normalizedCurrent)}
                              className={cn(
                                'w-6 h-6 inline-flex items-center justify-center rounded border transition-colors cursor-pointer',
                                isUnlimited
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
                                  : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted'
                              )}
                            >
                              <InfinityIcon className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Keep current"
                              onClick={() => setRowValue(key, normalizedCurrent)}
                              className="px-1.5 h-6 inline-flex items-center justify-center rounded border border-border bg-background hover:bg-muted text-[10px] font-bold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                            >
                              Keep
                            </button>
                            <button
                              type="button"
                              title="Reset row"
                              disabled={!isModified}
                              onClick={() => handleResetRow(key)}
                              className="w-6 h-6 inline-flex items-center justify-center rounded border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-1 min-w-[210px]">
                <select
                  value={extraDim}
                  onChange={(e) => setExtraDim(e.target.value as LimitDimensionKey | '')}
                  aria-label="Select extra dimension override"
                  className="flex-1 max-w-[240px] px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs text-foreground outline-none focus:border-primary"
                >
                  <option value="">Add dimension override…</option>
                  {LIMIT_DIMENSION_META.filter((m) => overrideValues[m.key] === undefined).map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}{m.unit ? ` (${m.unit})` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!extraDim}
                  onClick={handleAddExtraDim}
                  className="px-2.5 py-1.5 rounded-lg border border-border bg-muted/50 hover:bg-muted text-xs font-bold text-foreground inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
              <span className="text-[10px] text-muted-foreground">
                Use <code className="font-mono text-foreground">∞</code> or <code className="font-mono text-foreground">-1</code> for Unlimited
              </span>
            </div>

            {downgradeWarnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 space-y-0.5">
                {downgradeWarnings.map((w, i) => (
                  <p key={i} className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                  Decision Note
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    title="Auto-draft summary from current overrides"
                    onClick={handleRegenerateNote}
                    className="px-2 py-0.5 rounded border border-border bg-background hover:bg-muted text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-primary" />
                    Auto
                  </button>
                  <button
                    type="button"
                    disabled={!decisionNote}
                    title="Clear decision note"
                    onClick={() => {
                      setDecisionNote('');
                      setNoteManuallyEdited(true);
                    }}
                    className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <textarea
                rows={2}
                maxLength={1500}
                value={decisionNote}
                onChange={(e) => {
                  setDecisionNote(e.target.value);
                  setNoteManuallyEdited(true);
                }}
                placeholder="Decision or adjustment note..."
                className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground outline-none focus:border-primary resize-none"
              />
            </div>
          </div>
        )}
      </LimitSideDrawer>

      {/* Right-Side Invite / Enable Form Drawer */}
      <LimitSideDrawer
        isOpen={inviteOpen}
        onClose={() => !sendingInvite && setInviteOpen(false)}
        title="Enable Limit Request Form"
        subtitle="Allow a company to submit a tailored request"
        icon={<Send className="w-4 h-4 text-primary" />}
        widthClassName="sm:max-w-lg"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              disabled={sendingInvite}
              onClick={() => setInviteOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-border text-xs font-bold uppercase tracking-wider hover:bg-muted cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={sendingInvite || !inviteCompanyId}
              onClick={handleSendInvite}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {sendingInvite ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Send & Enable Form
            </button>
          </div>
        }
      >
        <div className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Company</label>
            <select
              value={inviteCompanyId}
              onChange={(e) => setInviteCompanyId(e.target.value)}
              className="w-full rounded-lg border border-border bg-background p-2 text-xs outline-none focus:border-primary"
            >
              <option value="">Select company...</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Suggested Dimensions</label>
            <div className="flex flex-wrap gap-1.5">
              {LIMIT_DIMENSION_META.map((m) => {
                const active = inviteDims.includes(m.key);
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() =>
                      setInviteDims((prev) =>
                        prev.includes(m.key) ? prev.filter((k) => k !== m.key) : [...prev, m.key]
                      )
                    }
                    className={cn(
                      'px-2.5 py-1 rounded-md border text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-muted-foreground border-border hover:text-foreground'
                    )}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Expiry (Days)</label>
            <input
              type="number"
              min={1}
              max={90}
              value={inviteDays}
              onChange={(e) => setInviteDays(Math.min(90, Math.max(1, Number(e.target.value) || 14)))}
              className="w-28 rounded-lg border border-border bg-background p-2 text-xs font-mono outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Message to Company</label>
            <textarea
              rows={3}
              maxLength={1000}
              value={inviteMessage}
              onChange={(e) => setInviteMessage(e.target.value)}
              placeholder="e.g., Please submit the new limits you need..."
              className="w-full rounded-lg border border-border bg-background p-2.5 text-xs outline-none focus:border-primary resize-none"
            />
          </div>
        </div>
      </LimitSideDrawer>
    </div>
  );
};
