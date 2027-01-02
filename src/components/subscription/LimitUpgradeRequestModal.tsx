import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { cn, formatNumber } from '../../lib/utils';
import { useUXFeature } from '../../contexts/UXMatrixContext';
import { getVisibleTabbableElements } from '../voucher/types';
import { LimitDimensionKey, LimitUpgradeRequest } from '../../types';

export const LIMIT_DIMENSION_META: Array<{
  key: LimitDimensionKey;
  label: string;
  bnLabel: string;
  unit?: string;
  displayOnly?: boolean;
}> = [
  { key: 'ledgers', label: 'Ledgers', bnLabel: 'লেজার' },
  { key: 'vouchers', label: 'Vouchers', bnLabel: 'ভাউচার' },
  { key: 'items', label: 'Items', bnLabel: 'আইটেম' },
  { key: 'users', label: 'Users', bnLabel: 'ইউজার' },
  { key: 'godowns', label: 'Godowns', bnLabel: 'গোডাউন' },
  { key: 'employees', label: 'Employees', bnLabel: 'কর্মচারী' },
  { key: 'storageMb', label: 'Storage', bnLabel: 'স্টোরেজ', unit: 'MB', displayOnly: true },
  { key: 'quotaLimit', label: 'Daily Ops Quota', bnLabel: 'দৈনিক কোটা', unit: 'ops' },
];

const MAX_LIMIT_VALUE = 100_000_000;

export function formatLimitDisplay(val: number | undefined | null, unit?: string): string {
  if (val === undefined || val === null || Number.isNaN(Number(val))) return 'Unlimited';
  const num = Number(val);
  if (num === -1) return 'Unlimited';
  const formatted = formatNumber(Math.round(num));
  return unit ? `${formatted} ${unit}` : formatted;
}

function formatCellValue(val?: number | null): string {
  if (val === undefined || val === null || Number.isNaN(Number(val))) return '∞';
  const num = Number(val);
  if (num === -1) return '∞';
  return formatNumber(Math.round(num));
}

function parseLimitInput(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === '') return NaN;
  return Number(trimmed);
}

export interface LimitSideDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  widthClassName?: string;
  bodyClassName?: string;
  closeOnBackdropClick?: boolean;
  closeOnEsc?: boolean;
  id?: string;
}

export const LimitSideDrawer: React.FC<LimitSideDrawerProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  headerExtra,
  footer,
  children,
  widthClassName = 'sm:max-w-xl lg:max-w-2xl',
  bodyClassName,
  closeOnBackdropClick = true,
  closeOnEsc = true,
  id,
}) => {
  const overlayRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const stageFocusEnabled = useUXFeature('stageFocus');
  const animateStage = !prefersReduced && stageFocusEnabled;

  useEffect(() => {
    if (!isOpen) return;
    const prevActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    const hadModalClass = document.body.classList.contains('erp-modal-open');

    document.body.classList.add('erp-modal-open');
    document.body.style.overflow = 'hidden';

    const rafId = requestAnimationFrame(() => {
      const panelEl = panelRef.current;
      if (!panelEl) return;
      if (document.activeElement && panelEl.contains(document.activeElement)) return;
      const tabbables = getVisibleTabbableElements(panelEl);
      const firstControl = tabbables.find(
        (el) => !el.closest('.drawer-header') && el.getAttribute('aria-label') !== 'Close panel'
      );
      (firstControl || tabbables[0])?.focus({ preventScroll: true });
    });

    return () => {
      cancelAnimationFrame(rafId);
      const remaining = Array.from(document.querySelectorAll('[data-enterprise-modal="true"]')).filter(
        (el) => el !== overlayRef.current
      );
      if (remaining.length === 0) {
        document.body.style.overflow = prevOverflow;
        if (!hadModalClass) {
          document.body.classList.remove('erp-modal-open');
        }
      }
      requestAnimationFrame(() => {
        if (prevActive && prevActive !== document.body && document.contains(prevActive)) {
          const activeEl = document.activeElement;
          if (!activeEl || activeEl === document.body || activeEl === document.documentElement) {
            prevActive.focus({ preventScroll: true });
          }
        }
      });
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !closeOnEsc) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const modals = document.querySelectorAll('[data-enterprise-modal="true"]');
      if (modals.length > 0 && modals[modals.length - 1] !== overlayRef.current) {
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-searchable-select-open="true"]')) {
        return;
      }
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeOnEsc, onClose]);

  const handlePanelKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || e.defaultPrevented || !panelRef.current) return;
    const modals = document.querySelectorAll('[data-enterprise-modal="true"]');
    if (modals.length > 0 && modals[modals.length - 1] !== overlayRef.current) {
      return;
    }
    const visibleTabbables = getVisibleTabbableElements(panelRef.current);
    if (visibleTabbables.length === 0) return;

    const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const currentIdx = activeEl ? visibleTabbables.indexOf(activeEl) : -1;
    let nextIdx: number;
    if (currentIdx === -1) {
      nextIdx = e.shiftKey ? visibleTabbables.length - 1 : 0;
    } else if (e.shiftKey) {
      nextIdx = (currentIdx - 1 + visibleTabbables.length) % visibleTabbables.length;
    } else {
      nextIdx = (currentIdx + 1) % visibleTabbables.length;
    }
    e.preventDefault();
    e.stopPropagation();
    visibleTabbables[nextIdx].focus();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key={id || 'limit-side-drawer-overlay'}
          ref={overlayRef}
          id={id}
          data-enterprise-modal="true"
          role="dialog"
          aria-modal="true"
          initial={animateStage ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={animateStage ? { opacity: 0 } : undefined}
          transition={{ duration: animateStage ? 0.18 : 0, ease: 'easeOut' }}
          onClick={(e) => {
            if (closeOnBackdropClick && e.target === e.currentTarget) {
              onClose();
            }
          }}
          className="fixed inset-0 z-[9500] flex justify-end bg-slate-950/60 backdrop-blur-sm"
        >
          <motion.div
            ref={panelRef}
            onKeyDown={handlePanelKeyDown}
            onClick={(e) => e.stopPropagation()}
            initial={animateStage ? { x: '100%' } : false}
            animate={{ x: 0 }}
            exit={animateStage ? { x: '100%' } : undefined}
            transition={
              animateStage
                ? { type: 'spring', stiffness: 400, damping: 36, mass: 0.85 }
                : { duration: 0 }
            }
            className={cn(
              'relative z-10 flex flex-col w-full h-full max-h-[100dvh] bg-card text-card-foreground border-l border-border shadow-2xl overflow-hidden',
              widthClassName
            )}
          >
            {/* Sticky Header */}
            <div className="drawer-header shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-border bg-card">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {icon && (
                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/15 flex items-center justify-center shrink-0">
                    {icon}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm sm:text-base font-bold text-foreground tracking-tight leading-snug truncate">
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="text-xs text-muted-foreground leading-tight truncate mt-0.5">
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {headerExtra}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close panel"
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors border border-transparent hover:border-border cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className={cn('flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3.5 no-scrollbar', bodyClassName)}>
              {children}
            </div>

            {/* Sticky Footer */}
            {footer && (
              <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-border bg-muted/40 flex flex-wrap items-center justify-between gap-2">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

interface LimitUpgradeRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyId: string;
  companyName: string;
  currentLimits: Partial<Record<LimitDimensionKey, number>>;
  usageStats: Partial<Record<LimitDimensionKey, number>>;
  activePendingRequest: LimitUpgradeRequest | null;
  activeInvitedRequest: LimitUpgradeRequest | null;
  isBn?: boolean;
  submitting: boolean;
  cancellingPending: boolean;
  onSubmit: (payload: {
    items: Array<{
      key: LimitDimensionKey;
      currentLimit: number;
      currentUsage?: number;
      requestedLimit: number;
    }>;
    reason: string;
    invitedRequestId?: string;
  }) => Promise<void>;
  onCancelPending: (requestId: string) => Promise<void>;
}

interface RowDraft {
  enabled: boolean;
  value: string;
}

export const LimitUpgradeRequestModal: React.FC<LimitUpgradeRequestModalProps> = ({
  isOpen,
  onClose,
  companyName,
  currentLimits,
  usageStats,
  activePendingRequest,
  activeInvitedRequest,
  isBn = false,
  submitting,
  cancellingPending,
  onSubmit,
  onCancelPending,
}) => {
  const [drafts, setDrafts] = useState<Record<LimitDimensionKey, RowDraft>>(
    {} as Record<LimitDimensionKey, RowDraft>
  );
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const invitedKeys = new Set(activeInvitedRequest?.items?.map((i) => i.key) || []);
    const next = {} as Record<LimitDimensionKey, RowDraft>;
    for (const meta of LIMIT_DIMENSION_META) {
      const cur = Number(currentLimits[meta.key] ?? -1);
      const preselected = invitedKeys.size > 0 ? invitedKeys.has(meta.key) : meta.key === 'ledgers';
      next[meta.key] = {
        enabled: preselected,
        value: Number.isFinite(cur) ? String(Math.round(cur)) : '-1',
      };
    }
    setDrafts(next);
    setReason('');
    setFormError('');
  }, [isOpen, activeInvitedRequest, currentLimits]);

  const setRowToValue = (key: LimitDimensionKey, nextVal: number, enable = true) => {
    const normalized =
      nextVal === -1 ? -1 : Math.min(MAX_LIMIT_VALUE, Math.max(0, Math.round(nextVal)));
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        enabled: enable ? true : Boolean(prev[key]?.enabled),
        value: String(normalized),
      },
    }));
  };

  const handleResetAllToCurrent = () => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const meta of LIMIT_DIMENSION_META) {
        const cur = Number(currentLimits[meta.key] ?? -1);
        next[meta.key] = {
          enabled: Boolean(prev[meta.key]?.enabled),
          value: Number.isFinite(cur) ? String(Math.round(cur)) : '-1',
        };
      }
      return next;
    });
  };

  const selectedItems = useMemo(() => {
    return LIMIT_DIMENSION_META.filter((m) => drafts[m.key]?.enabled).map((meta) => {
      const d = drafts[meta.key];
      const cur = Number(currentLimits[meta.key] ?? -1);
      const usage = usageStats[meta.key];
      const parsed = d ? parseLimitInput(d.value) : NaN;
      return {
        meta,
        currentLimit: cur,
        currentUsage: usage,
        requestedLimit: parsed,
        unlimited: parsed === -1,
      };
    });
  }, [drafts, currentLimits, usageStats]);

  const warnings = useMemo(() => {
    const list: string[] = [];
    for (const item of selectedItems) {
      if (item.unlimited || Number.isNaN(item.requestedLimit)) continue;
      if (item.currentLimit !== -1 && item.requestedLimit < item.currentLimit) {
        list.push(
          isBn
            ? `${item.meta.bnLabel}: বর্তমান লিমিট (${formatNumber(item.currentLimit)}) থেকে কম (${formatNumber(item.requestedLimit)})।`
            : `${item.meta.label}: ${formatNumber(item.requestedLimit)} lowers current limit (${formatNumber(item.currentLimit)}).`
        );
      } else if (item.currentUsage !== undefined && item.requestedLimit < item.currentUsage) {
        list.push(
          isBn
            ? `${item.meta.bnLabel}: বর্তমান ব্যবহার (${formatNumber(item.currentUsage)}) থেকে কম।`
            : `${item.meta.label}: ${formatNumber(item.requestedLimit)} is below current usage (${formatNumber(item.currentUsage)}).`
        );
      }
    }
    return list;
  }, [selectedItems, isBn]);

  const handleConfirm = async () => {
    setFormError('');
    if (selectedItems.length === 0) {
      setFormError(
        isBn
          ? 'কমপক্ষে ১টি ডাইমেনশন নির্বাচন করুন।'
          : 'Select at least one limit dimension.'
      );
      return;
    }

    const payloadItems: Array<{
      key: LimitDimensionKey;
      currentLimit: number;
      currentUsage?: number;
      requestedLimit: number;
    }> = [];

    for (const item of selectedItems) {
      if (
        !Number.isInteger(item.requestedLimit) ||
        (item.requestedLimit !== -1 &&
          (item.requestedLimit < 0 || item.requestedLimit > MAX_LIMIT_VALUE))
      ) {
        setFormError(
          isBn
            ? `${item.meta.bnLabel}-এর জন্য ০ বা তার বেশি পূর্ণসংখ্যা (অথবা আনলিমিটেডের জন্য -1) দিন।`
            : `Enter a valid integer (>= 0) or -1 for Unlimited on ${item.meta.label}.`
        );
        return;
      }
      payloadItems.push({
        key: item.meta.key,
        currentLimit: item.currentLimit,
        ...(item.currentUsage !== undefined ? { currentUsage: item.currentUsage } : {}),
        requestedLimit: item.requestedLimit,
      });
    }

    await onSubmit({
      items: payloadItems,
      reason: reason.trim(),
      invitedRequestId: activeInvitedRequest?.id,
    });
  };

  const hasPendingBlock = Boolean(activePendingRequest);

  return (
    <LimitSideDrawer
      isOpen={isOpen}
      onClose={() => !submitting && !cancellingPending && onClose()}
      title={isBn ? 'লিমিট আপগ্রেড রিকোয়েস্ট' : 'Request Limit Upgrade'}
      subtitle={companyName}
      icon={<SlidersHorizontal className="w-4 h-4 text-primary" />}
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <button
            type="button"
            disabled={submitting || cancellingPending}
            onClick={onClose}
            className="px-3.5 py-2 border border-border rounded-lg text-xs font-bold uppercase tracking-wider text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isBn ? 'বন্ধ করুন' : 'Cancel'}
          </button>
          {!hasPendingBlock && (
            <button
              type="button"
              disabled={submitting || selectedItems.length === 0}
              onClick={handleConfirm}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{isBn ? 'জমা দিন' : 'Submit Request'}</span>
            </button>
          )}
        </div>
      }
    >
      {hasPendingBlock && activePendingRequest ? (
        <div className="space-y-3.5">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1 flex-1 min-w-0">
                <p className="text-xs font-bold text-foreground">
                  {isBn
                    ? 'একটি পেন্ডিং রিকোয়েস্ট ইতিমধ্যে চালু আছে'
                    : 'A pending request is already active'}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {isBn
                    ? 'নতুন রিকোয়েস্ট পাঠাতে আগেরটি বাতিল করুন।'
                    : 'Cancel the active request below to submit a new one.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activePendingRequest.items.map((it) => {
                const meta = LIMIT_DIMENSION_META.find((m) => m.key === it.key);
                return (
                  <span
                    key={it.key}
                    className="px-2 py-0.5 rounded bg-background border border-border text-[10px] font-bold font-mono"
                  >
                    {isBn ? meta?.bnLabel || it.key : meta?.label || it.key}:{' '}
                    {formatLimitDisplay(it.currentLimit, meta?.unit)} →{' '}
                    <span className="text-primary">
                      {formatLimitDisplay(it.requestedLimit, meta?.unit)}
                    </span>
                  </span>
                );
              })}
            </div>
            {activePendingRequest.reason && (
              <p className="text-xs text-muted-foreground italic">
                “{activePendingRequest.reason}”
              </p>
            )}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={cancellingPending}
              onClick={() => onCancelPending(activePendingRequest.id)}
              className="px-3.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {cancellingPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>{isBn ? 'বাতিল করে নতুন ফর্ম খুলুন' : 'Cancel & Start New'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {activeInvitedRequest && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5 flex items-start gap-2">
              <Sparkles className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <p className="text-[11px] font-bold text-primary uppercase tracking-wider">
                  {isBn ? 'ফাউন্ডার এই ফর্মটি চালু করেছেন' : 'Form Enabled by Founder'}
                </p>
                {activeInvitedRequest.invitedMessage && (
                  <p className="text-xs text-muted-foreground">
                    {activeInvitedRequest.invitedMessage}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Quick Toolbar */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {isBn
                ? 'কপি করতে বর্তমান লিমিটে ক্লিক করুন'
                : 'Click Current value to copy'}
            </span>
            <button
              type="button"
              onClick={handleResetAllToCurrent}
              className="px-2 py-1 rounded-md border border-border bg-background hover:bg-muted text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              {isBn ? 'রিসেট' : 'Reset All'}
            </button>
          </div>

          {/* Compact 4-Column Table (No Unlimited Column) */}
          <div className="overflow-x-auto border border-border rounded-xl">
            <table className="w-full text-xs">
              <thead className="bg-muted/60 border-b border-border sticky top-0 z-10">
                <tr>
                  <th className="py-1.5 px-2.5 text-left font-bold uppercase tracking-wider text-[10px] align-middle">
                    {isBn ? 'ডাইমেনশন' : 'Dimension'}
                  </th>
                  <th className="py-1.5 px-2.5 text-right font-bold uppercase tracking-wider text-[10px] align-middle">
                    {isBn ? 'ব্যবহার' : 'Usage'}
                  </th>
                  <th className="py-1.5 px-2.5 text-right font-bold uppercase tracking-wider text-[10px] align-middle">
                    {isBn ? 'বর্তমান' : 'Current'}
                  </th>
                  <th className="py-1.5 px-2.5 text-right font-bold uppercase tracking-wider text-[10px] align-middle">
                    {isBn ? 'নতুন লিমিট' : 'Requested'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {LIMIT_DIMENSION_META.map((meta) => {
                  const draft = drafts[meta.key] || { enabled: false, value: '' };
                  const cur = Number(currentLimits[meta.key] ?? -1);
                  const normalizedCur = Number.isFinite(cur) ? Math.round(cur) : -1;
                  const usage = usageStats[meta.key];
                  const parsedVal = parseLimitInput(draft.value);
                  const isUnlimitedVal = parsedVal === -1;
                  const isMatchingCurrent = !Number.isNaN(parsedVal) && parsedVal === normalizedCur;
                  const isModified = !Number.isNaN(parsedVal) && parsedVal !== normalizedCur;

                  return (
                    <tr
                      key={meta.key}
                      className={cn(
                        'transition-colors',
                        draft.enabled ? 'bg-primary/[0.03]' : 'opacity-70 hover:opacity-100'
                      )}
                    >
                      <td className="py-1.5 px-2.5 align-middle whitespace-nowrap">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={draft.enabled}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [meta.key]: { ...draft, enabled: e.target.checked },
                              }))
                            }
                            className="rounded border-border text-primary focus:ring-primary"
                          />
                          <span className="font-semibold text-foreground inline-flex items-center gap-1">
                            {meta.key === 'storageMb' && (
                              <Database className="w-3 h-3 text-muted-foreground" />
                            )}
                            {isBn ? meta.bnLabel : meta.label}
                            {meta.unit && (
                              <span className="text-[10px] font-normal text-muted-foreground">
                                ({meta.unit})
                              </span>
                            )}
                          </span>
                          {meta.displayOnly && (
                            <span className="px-1 py-0.5 rounded bg-muted text-muted-foreground text-[9px] font-bold uppercase tracking-wider">
                              {isBn ? 'তথ্য' : 'Info'}
                            </span>
                          )}
                        </label>
                      </td>

                      <td className="py-1.5 px-2.5 text-right font-mono text-muted-foreground align-middle whitespace-nowrap">
                        {usage !== undefined ? formatNumber(Math.round(usage)) : '—'}
                      </td>

                      {/* Clickable Current Value */}
                      <td className="py-1.5 px-2.5 text-right align-middle whitespace-nowrap">
                        <button
                          type="button"
                          title={isBn ? 'বর্তমান মান কপি করুন' : 'Copy current limit'}
                          onClick={() => setRowToValue(meta.key, normalizedCur, true)}
                          className={cn(
                            'px-1.5 py-0.5 rounded font-mono text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                            isMatchingCurrent && draft.enabled
                              ? 'bg-muted text-foreground font-bold ring-1 ring-border'
                              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                          )}
                        >
                          {formatCellValue(normalizedCur)}
                        </button>
                      </td>

                      {/* Target Input + 1-Click Reset */}
                      <td className="py-1.5 px-2.5 text-right align-middle whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isUnlimitedVal && (
                            <span
                              title="Unlimited (-1)"
                              className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-mono font-bold"
                            >
                              ∞
                            </span>
                          )}
                          <input
                            type="number"
                            min={-1}
                            max={MAX_LIMIT_VALUE}
                            step={1}
                            disabled={!draft.enabled}
                            value={draft.value}
                            placeholder="-1 = ∞"
                            aria-label={`Requested limit for ${meta.label}`}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [meta.key]: { value: e.target.value, enabled: true },
                              }))
                            }
                            className="w-24 px-2 py-1 rounded border border-border bg-background text-right font-mono text-xs text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 disabled:opacity-45"
                          />
                          <button
                            type="button"
                            title={isBn ? 'বর্তমান মানে ফিরুন' : 'Reset to current'}
                            disabled={!isModified}
                            onClick={() => setRowToValue(meta.key, normalizedCur, false)}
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

          <p className="text-[10px] text-muted-foreground">
            {isBn ? (
              <>
                আনলিমিটেড লিমিটের জন্য <code className="font-mono text-foreground">-1</code> লিখুন।
              </>
            ) : (
              <>
                Optional: enter <code className="font-mono text-foreground">-1</code> for Unlimited (∞).
              </>
            )}
          </p>

          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              {isBn ? 'কারণ / নোট' : 'Reason / Note'}
            </label>
            <textarea
              rows={2}
              maxLength={1500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isBn
                  ? 'কেন বাড়তি লিমিট প্রয়োজন তা সংক্ষেপে লিখুন...'
                  : 'Briefly explain why higher limits are needed...'
              }
              className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs text-foreground outline-none focus:border-primary resize-none"
            />
          </div>

          {warnings.length > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 space-y-0.5">
              {warnings.map((w, idx) => (
                <p
                  key={idx}
                  className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {formError && <p className="text-xs text-rose-500 font-semibold">{formError}</p>}
        </div>
      )}
    </LimitSideDrawer>
  );
};
