import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, SlidersHorizontal, X, XCircle } from 'lucide-react';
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

const formatLimitValue = (val: number | undefined, isBn: boolean): string => {
  if (val === -1) return isBn ? 'আনলিমিটেড' : '∞';
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return Number(val).toLocaleString('en-US');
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

  const statusLabel = isRejected
    ? isBn
      ? 'প্রত্যাখ্যাত'
      : 'rejected'
    : isPartial
      ? isBn
        ? 'আংশিক অনুমোদিত'
        : 'partially approved'
      : isBn
        ? 'অনুমোদিত'
        : 'approved';

  const cleanMessage = (() => {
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
      className="fixed top-16 right-4 z-[9990] w-[calc(100vw-2rem)] max-w-sm animate-in fade-in slide-in-from-top-3 duration-200 select-none"
    >
      <div
        className={cn(
          'rounded-xl border shadow-2xl backdrop-blur-md p-4 bg-card/95 text-card-foreground',
          isRejected
            ? 'border-rose-500/40'
            : isPartial
              ? 'border-indigo-500/40'
              : 'border-emerald-500/40'
        )}
      >
        <div className="flex items-start gap-3">
          <div
            className={cn(
              'p-2 rounded-lg border shrink-0',
              isRejected
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                : isPartial
                  ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-500'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
            )}
          >
            {isRejected ? <XCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border',
                  isRejected
                    ? 'bg-rose-500/10 text-rose-500 border-rose-500/30'
                    : isPartial
                      ? 'bg-indigo-500/10 text-indigo-500 border-indigo-500/30'
                      : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                )}
              >
                {statusLabel}
              </span>
            </div>

            <div className="text-xs font-bold text-foreground leading-snug">
              {activeDecision.title}
            </div>

            {cleanMessage && (
              <p className="text-[11px] text-muted-foreground leading-relaxed break-words">
                {cleanMessage}
              </p>
            )}

            {changes.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {changes.slice(0, 6).map((c) => {
                  const labelObj = DIMENSION_LABELS[c.key];
                  const label = labelObj ? (isBn ? labelObj.bn : labelObj.en) : c.key;
                  const targetVal = isRejected ? c.requestedValue : c.newValue;
                  return (
                    <span
                      key={c.key}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-border bg-muted/60 text-[10px] font-medium text-foreground"
                    >
                      <span className="text-muted-foreground">{label}:</span>
                      <span>
                        {formatLimitValue(c.oldValue, isBn)} → {formatLimitValue(targetVal, isBn)}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}

            {activeDecision.decisionNote && (
              <div className="text-[10.5px] leading-snug px-2 py-1.5 rounded-md bg-muted/50 border border-border text-foreground/90 break-words">
                <span className="font-semibold text-muted-foreground mr-1">
                  {isBn ? 'নোট:' : 'Note:'}
                </span>
                {activeDecision.decisionNote}
              </div>
            )}

            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveState(null);
                  navigate('/subscription');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-primary text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3 h-3" />
                {isBn ? 'সাবস্ক্রিপশন দেখুন' : 'View Subscription'}
              </button>
              <button
                type="button"
                onClick={() => setActiveState(null)}
                className="px-2 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                {isBn ? 'বন্ধ করুন' : 'Dismiss'}
              </button>
            </div>
          </div>

          <button
            type="button"
            aria-label={isBn ? 'নোটিফিকেশন বন্ধ করুন' : 'Close notification'}
            onClick={() => setActiveState(null)}
            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

