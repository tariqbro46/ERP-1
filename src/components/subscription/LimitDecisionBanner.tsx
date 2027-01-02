import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useNotification } from '../../contexts/NotificationContext';
import { cn } from '../../lib/utils';
import type { LimitUpgradeDecision } from '../../types';

interface LimitDecisionEventDetail {
  companyId: string;
  decision: LimitUpgradeDecision;
}

const DECISION_FRESH_MS = 24 * 60 * 60 * 1000;

const DIMENSION_LABELS: Record<string, { en: string; bn: string }> = {
  ledgers: { en: 'Ledgers', bn: 'লেজার' },
  vouchers: { en: 'Vouchers', bn: 'ভাউচার' },
  items: { en: 'Items', bn: 'আইটেম' },
  users: { en: 'Users', bn: 'ইউজার' },
  godowns: { en: 'Godowns', bn: 'গোডাউন' },
  employees: { en: 'Employees', bn: 'কর্মচারী' },
  storageMb: { en: 'Storage (MB)', bn: 'স্টোরেজ (MB)' },
  quotaLimit: { en: 'Daily Quota', bn: 'দৈনিক কোটা' },
};

const formatLimitValue = (val: number | undefined): string => {
  if (val === -1) return '∞';
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return Number(val).toLocaleString('en-US');
};

const getDeltaInfo = (
  oldVal: number | undefined,
  nextVal: number | undefined
): { label: string; kind: 'up' | 'down' | 'inf' | 'same' } | null => {
  if (typeof oldVal !== 'number' || typeof nextVal !== 'number') return null;
  if (!Number.isFinite(oldVal) || !Number.isFinite(nextVal)) return null;
  if (oldVal === nextVal) return { label: '0', kind: 'same' };
  if (nextVal === -1) return { label: '∞', kind: 'inf' };
  if (oldVal === -1) return { label: 'cap', kind: 'down' };
  const diff = Math.round(nextVal - oldVal);
  if (diff > 0) return { label: `+${diff.toLocaleString('en-US')}`, kind: 'up' };
  return { label: `−${Math.abs(diff).toLocaleString('en-US')}`, kind: 'down' };
};

const readSeenTokens = (key: string): string[] => {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map((x) => String(x)) : [];
  } catch {
    return [];
  }
};

const isDecisionFresh = (dec: LimitUpgradeDecision): boolean => {
  const decidedMs = Date.parse(String(dec.decidedAt || ''));
  return Number.isFinite(decidedMs) && Date.now() - decidedMs <= DECISION_FRESH_MS;
};

const isDecisionAlreadySeen = (
  companyId: string,
  uid: string | undefined,
  dec: LimitUpgradeDecision
): boolean => {
  const legacyKey = `tallyflow_seen_limit_decisions_${companyId}`;
  const userKey = uid ? `tallyflow_seen_limit_decisions_${companyId}_${uid}` : legacyKey;
  const seen = new Set<string>([...readSeenTokens(legacyKey), ...readSeenTokens(userKey)]);
  if (seen.has(String(dec.decisionId))) return true;
  if (dec.requestId && seen.has(`req:${dec.requestId}`)) return true;
  return false;
};

const markDecisionAsSeen = (
  companyId: string,
  uid: string | undefined,
  dec: LimitUpgradeDecision
) => {
  const userKey = uid
    ? `tallyflow_seen_limit_decisions_${companyId}_${uid}`
    : `tallyflow_seen_limit_decisions_${companyId}`;
  const existing = readSeenTokens(userKey);
  const next = new Set<string>(existing);
  next.add(String(dec.decisionId));
  if (dec.requestId) next.add(`req:${dec.requestId}`);
  const trimmed = Array.from(next).slice(-40);
  try {
    localStorage.setItem(userKey, JSON.stringify(trimmed));
  } catch {}
};

export const LimitDecisionBanner: React.FC = () => {
  const { company, user } = useAuth();
  const { language } = useLanguage();
  const { showNotification } = useNotification();
  const navigate = useNavigate();
  const isBn = language === 'bn';

  const [activeState, setActiveState] = useState<{
    companyId: string;
    decision: LimitUpgradeDecision;
  } | null>(null);
  const shownInSessionRef = useRef<Set<string>>(new Set());

  const tryShowDecision = useCallback(
    (targetCompanyId: string, dec: LimitUpgradeDecision | undefined | null) => {
      if (!dec?.decisionId || !targetCompanyId) return;
      if (!company?.id || targetCompanyId !== company.id) return;
      if (!isDecisionFresh(dec)) return;

      const sessionKey = `${targetCompanyId}:${user?.uid || ''}:${dec.decisionId}:${dec.requestId || ''}`;
      if (shownInSessionRef.current.has(sessionKey)) return;
      if (isDecisionAlreadySeen(targetCompanyId, user?.uid, dec)) return;

      shownInSessionRef.current.add(sessionKey);
      markDecisionAsSeen(targetCompanyId, user?.uid, dec);

      if (typeof window !== 'undefined') {
        const win = window as Window & {
          __pendingLimitDecision?: { companyId: string; decision: LimitUpgradeDecision };
        };
        if (win.__pendingLimitDecision?.decision?.decisionId === dec.decisionId) {
          delete win.__pendingLimitDecision;
        }
      }

      setActiveState({ companyId: targetCompanyId, decision: dec });
      showNotification(
        dec.title ||
          (dec.status === 'rejected'
            ? isBn
              ? 'লিমিট অনুরোধ প্রত্যাখ্যান হয়েছে'
              : 'Limit request rejected'
            : isBn
              ? 'লিমিট আপডেট হয়েছে'
              : 'Limits updated'),
        dec.status === 'rejected' ? 'warning' : 'success'
      );
    },
    [company?.id, user?.uid, showNotification, isBn]
  );

  // Clear banner if user switches to a different company
  useEffect(() => {
    if (activeState && company?.id && activeState.companyId !== company.id) {
      setActiveState(null);
    }
  }, [activeState, company?.id]);

  // Consume any decision queued before mount or present on the active company document
  useEffect(() => {
    if (!company?.id) return;
    if (typeof window !== 'undefined') {
      const win = window as Window & {
        __pendingLimitDecision?: { companyId: string; decision: LimitUpgradeDecision };
      };
      if (win.__pendingLimitDecision?.companyId === company.id) {
        tryShowDecision(win.__pendingLimitDecision.companyId, win.__pendingLimitDecision.decision);
        return;
      }
    }
    const lastDecision = company.limitRequestAccess?.lastDecision;
    if (lastDecision?.decisionId) {
      tryShowDecision(company.id, lastDecision);
    }
  }, [
    company?.id,
    company?.limitRequestAccess?.lastDecision?.decisionId,
    company?.limitRequestAccess?.lastDecision?.requestId,
    tryShowDecision,
  ]);

  // Listen for live decision events dispatched by AuthContext (or demo mode)
  useEffect(() => {
    const handler = (evt: Event) => {
      const detail = (evt as CustomEvent<LimitDecisionEventDetail>)?.detail;
      if (!detail?.decision?.decisionId) return;
      tryShowDecision(detail.companyId, detail.decision);
    };

    window.addEventListener('erp:limit-decision', handler);
    return () => window.removeEventListener('erp:limit-decision', handler);
  }, [tryShowDecision]);

  // Allow dismissing via Escape key
  useEffect(() => {
    if (!activeState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveState(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeState]);

  if (!activeState) return null;

  const activeDecision = activeState.decision;
  const isRejected = activeDecision.status === 'rejected';
  const isPartial = activeDecision.status === 'partially_approved';
  const changes = Array.isArray(activeDecision.changes) ? activeDecision.changes : [];

  const summaryLine = (() => {
    if (changes.length > 0) {
      if (isRejected) {
        return isBn
          ? 'আপনার লিমিট আপগ্রেড অনুরোধ অনুমোদিত হয়নি।'
          : 'Your requested limit changes were not approved.';
      }
      if (isPartial) {
        return isBn
          ? 'সমন্বয়কৃত নতুন লিমিট কার্যকর হয়েছে।'
          : 'Updated limits applied with negotiated adjustments.';
      }
      return isBn
        ? 'আপনার নতুন লিমিট সাথে সাথে কার্যকর হয়েছে।'
        : 'New account limits are now active.';
    }
    const raw = String(activeDecision.message || '');
    const note = String(activeDecision.decisionNote || '').trim();
    if (!note) return raw;
    const suffix = ` Note: ${note}`;
    return raw.endsWith(suffix) ? raw.slice(0, -suffix.length).trim() : raw;
  })();

  return (
    <div
      id="limit-decision-banner"
      role="alert"
      aria-live="assertive"
      className="fixed top-16 right-4 z-[9990] w-[calc(100vw-2rem)] max-w-[360px] animate-in fade-in slide-in-from-top-2 duration-150 select-none"
    >
      <div
        className={cn(
          'rounded-lg border border-border border-l-[3px] shadow-xl backdrop-blur-md bg-card/95 text-card-foreground px-3.5 py-3 space-y-2.5',
          isRejected ? 'border-l-rose-500' : 'border-l-emerald-500'
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <h4 className="text-[12.5px] font-semibold text-foreground leading-snug tracking-tight">
              {activeDecision.title}
            </h4>
            {summaryLine && (
              <p className="text-[11px] text-muted-foreground leading-snug truncate" title={summaryLine}>
                {summaryLine}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label={isBn ? 'নোটিফিকেশন বন্ধ করুন' : 'Close notification'}
            onClick={() => setActiveState(null)}
            className="p-0.5 -mr-1 -mt-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {changes.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {changes.slice(0, 6).map((c) => {
              const labelObj = DIMENSION_LABELS[c.key];
              const label = labelObj ? (isBn ? labelObj.bn : labelObj.en) : c.key;
              const unitSuffix = c.key === 'storageMb' ? ' MB' : '';
              const targetVal = isRejected ? c.requestedValue : c.newValue;
              const delta = getDeltaInfo(c.oldValue, targetVal);
              return (
                <span
                  key={c.key}
                  className="inline-flex items-center flex-wrap gap-x-1 gap-y-0.5 px-2 py-0.5 rounded bg-muted/60 border border-border/80 text-[10.5px] leading-tight tabular-nums"
                >
                  <span className="font-medium text-foreground/85">{label}</span>
                  <span className="text-muted-foreground">
                    {formatLimitValue(c.oldValue)}
                    {c.oldValue !== -1 ? unitSuffix : ''}
                  </span>
                  <span className="text-muted-foreground/60">→</span>
                  <span
                    className={cn(
                      'font-semibold',
                      isRejected ? 'text-muted-foreground line-through decoration-rose-500/60' : 'text-foreground'
                    )}
                  >
                    {formatLimitValue(targetVal)}
                    {targetVal !== -1 ? unitSuffix : ''}
                  </span>
                  {delta && !isRejected && delta.kind !== 'same' && (
                    <span
                      className={cn(
                        'font-semibold',
                        delta.kind === 'down'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      )}
                    >
                      ({delta.label})
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        )}

        {activeDecision.decisionNote && (
          <p className="text-[10.5px] text-muted-foreground leading-snug border-t border-border/60 pt-2 break-words">
            <span className="font-medium text-foreground/75 mr-1">
              {isBn ? 'নোট:' : 'Note:'}
            </span>
            {activeDecision.decisionNote}
          </p>
        )}

        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => {
              setActiveState(null);
              navigate('/subscription');
            }}
            className="px-2.5 py-1 rounded text-[11px] font-semibold bg-foreground text-background hover:opacity-90 transition-opacity cursor-pointer"
          >
            {isBn ? 'সাবস্ক্রিপশন দেখুন' : 'View Subscription'}
          </button>
          <button
            type="button"
            onClick={() => setActiveState(null)}
            className="px-2 py-1 rounded text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            {isBn ? 'বন্ধ করুন' : 'Dismiss'}
          </button>
        </div>
      </div>
    </div>
  );
};

