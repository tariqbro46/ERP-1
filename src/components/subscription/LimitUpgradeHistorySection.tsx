import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  History,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { LimitUpgradeHistoryEntry, LimitUpgradeRequest } from '../../types';
import { LIMIT_DIMENSION_META, formatLimitDisplay } from './LimitUpgradeRequestModal';

interface LimitUpgradeHistorySectionProps {
  requests: LimitUpgradeRequest[];
  history: LimitUpgradeHistoryEntry[];
  loading: boolean;
  canRequest: boolean;
  isBn?: boolean;
  formatDate: (date: any) => string;
  onOpenRequestModal: () => void;
  onCancelPending: (requestId: string) => void;
  cancellingId?: string | null;
}

const STATUS_STYLE: Record<string, string> = {
  invited: 'bg-sky-500/10 text-sky-500 border-sky-500/25',
  pending: 'bg-amber-500/10 text-amber-500 border-amber-500/25',
  approved: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/25',
  partially_approved: 'bg-indigo-500/10 text-indigo-500 border-indigo-500/25',
  rejected: 'bg-rose-500/10 text-rose-500 border-rose-500/25',
  cancelled: 'bg-muted text-muted-foreground border-border',
  direct_override: 'bg-violet-500/10 text-violet-500 border-violet-500/25',
};

const getDimLabel = (key: string, isBn: boolean) => {
  const m = LIMIT_DIMENSION_META.find((d) => d.key === key);
  return { label: (isBn ? m?.bnLabel : m?.label) || key, unit: m?.unit };
};

export const LimitUpgradeHistorySection: React.FC<LimitUpgradeHistorySectionProps> = ({
  requests,
  history,
  loading,
  canRequest,
  isBn = false,
  formatDate,
  onOpenRequestModal,
  onCancelPending,
  cancellingId,
}) => {
  const activeInvited = requests.find((r) => r.status === 'invited');
  const activePending = requests.find((r) => r.status === 'pending');

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden">
      <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-2.5 bg-muted/20">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-primary" />
          <h3 className="text-xs font-bold uppercase tracking-widest text-foreground">
            {isBn ? 'লিমিট আপগ্রেড হিস্টোরি ও ব্রেকডাউন' : 'Limit Upgrade History & Breakdown'}
          </h3>
        </div>
        {canRequest && (
          <button
            type="button"
            onClick={onOpenRequestModal}
            className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest hover:bg-primary/90 inline-flex items-center gap-1.5 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>
              {activePending
                ? isBn
                  ? 'পেন্ডিং রিকোয়েস্ট দেখুন'
                  : 'View Pending Request'
                : activeInvited
                  ? isBn
                    ? 'ইনভাইটেড ফর্ম পূরণ করুন'
                    : 'Complete Invited Form'
                  : isBn
                    ? 'লিমিট আপগ্রেড চাই'
                    : 'Request Limit Upgrade'}
            </span>
          </button>
        )}
      </div>

      <div className="p-4 space-y-4">
        {activeInvited && !activePending && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-primary">
                  {isBn ? 'ফাউন্ডার আপনার জন্য লিমিট রিকোয়েস্ট ফর্ম চালু করেছেন' : 'Founder enabled a Limit Upgrade Request form for your company'}
                </p>
                {activeInvited.invitedMessage && (
                  <p className="text-[11px] text-muted-foreground">{activeInvited.invitedMessage}</p>
                )}
              </div>
            </div>
            {canRequest && (
              <button
                type="button"
                onClick={onOpenRequestModal}
                className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-wider hover:bg-primary/90"
              >
                {isBn ? 'ফর্ম খুলুন' : 'Open Form'}
              </button>
            )}
          </div>
        )}

        {loading ? (
          <p className="text-xs text-muted-foreground py-6 text-center">
            {isBn ? 'লোড হচ্ছে...' : 'Loading limit upgrade history...'}
          </p>
        ) : requests.length === 0 && history.length === 0 ? (
          <p className="text-xs text-muted-foreground py-6 text-center">
            {isBn
              ? 'এখনো কোনো লিমিট আপগ্রেড রিকোয়েস্ট বা হিস্টোরি নেই।'
              : 'No limit upgrade requests or history recorded yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto border border-border rounded-xl">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 border-b border-border sticky top-0 z-10">
                <tr>
                  <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wider align-middle">
                    {isBn ? 'তারিখ' : 'Date'}
                  </th>
                  <th className="py-2 px-3 text-center text-[10px] font-bold uppercase tracking-wider align-middle">
                    {isBn ? 'স্ট্যাটাস' : 'Status'}
                  </th>
                  <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wider align-middle">
                    {isBn ? 'ব্রেকডাউন (আগের → চাহিদা / অনুমোদিত)' : 'Breakdown (Old → Requested / Approved)'}
                  </th>
                  <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wider align-middle">
                    {isBn ? 'রিভিউয়ার নোট' : 'Reviewer / Note'}
                  </th>
                  <th className="py-2 px-3 text-right text-[10px] font-bold uppercase tracking-wider align-middle">
                    {isBn ? 'অ্যাকশন' : 'Action'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {requests.map((req) => {
                  const matchedHist = history.find(
                    (h) => h.requestId === req.id && h.action !== 'invited'
                  );
                  const StatusIcon =
                    req.status === 'approved' || req.status === 'partially_approved'
                      ? CheckCircle2
                      : req.status === 'rejected'
                        ? XCircle
                        : Clock;
                  return (
                    <tr key={req.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-2.5 px-3 align-middle whitespace-nowrap text-muted-foreground font-mono text-[11px]">
                        {formatDate(req.reviewedAt || req.updatedAt || req.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 text-center align-middle">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider',
                            STATUS_STYLE[req.status] || STATUS_STYLE.cancelled
                          )}
                        >
                          <StatusIcon className="w-3 h-3" />
                          {req.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-middle">
                        <div className="flex flex-wrap gap-1.5">
                          {(req.items || []).map((it) => {
                            const { label, unit } = getDimLabel(it.key, isBn);
                            const histChange = matchedHist?.changes?.find((c) => c.key === it.key);
                            const oldV = histChange ? histChange.oldValue : it.currentLimit;
                            const reqV = histChange ? histChange.requestedValue : it.requestedLimit;
                            const appV =
                              it.approvedLimit !== undefined
                                ? it.approvedLimit
                                : histChange && req.status !== 'rejected'
                                  ? histChange.newValue
                                  : undefined;
                            return (
                              <span
                                key={it.key}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-muted/60 border border-border text-[10px] font-mono"
                              >
                                <span className="font-sans font-semibold text-foreground">{label}:</span>
                                <span className="text-muted-foreground">{formatLimitDisplay(oldV, unit)}</span>
                                <ArrowRight className="w-2.5 h-2.5 text-muted-foreground" />
                                <span className="text-amber-600 dark:text-amber-400">
                                  {formatLimitDisplay(reqV, unit)}
                                </span>
                                {appV !== undefined && (
                                  <>
                                    <span className="text-muted-foreground">/</span>
                                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                      {formatLimitDisplay(appV, unit)}
                                    </span>
                                  </>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-middle text-[11px] text-muted-foreground max-w-xs">
                        {req.founderNote || req.invitedMessage || req.reason || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                        {req.status === 'pending' && canRequest ? (
                          <button
                            type="button"
                            disabled={cancellingId === req.id}
                            onClick={() => onCancelPending(req.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-[10px] font-bold uppercase tracking-wider disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            {isBn ? 'বাতিল' : 'Cancel'}
                          </button>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
