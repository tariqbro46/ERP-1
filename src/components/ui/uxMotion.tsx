import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useReducedMotion,
} from 'motion/react';
import { AlertCircle, ChevronDown, Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { UXPageKey } from '../../config/uxMatrixConfig';
import { useUXFeature } from '../../contexts/UXMatrixContext';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.7 };
const SPRING_SOFT = { type: 'spring' as const, stiffness: 320, damping: 28 };

/* -------------------------------------------------------------------------- */
/* #1 Skeleton Loader & Reveal                                                */
/* -------------------------------------------------------------------------- */
interface SkeletonRevealProps {
  children: React.ReactNode;
  className?: string;
  page?: UXPageKey;
  delay?: number;
}

export function SkeletonReveal({
  children,
  className,
  page,
  delay = 0,
}: SkeletonRevealProps) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('skeletonReveal', page);

  if (prefersReduced || !enabled) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay, ease: EASE_OUT_EXPO }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/* #2 Text Reveal                                                             */
/* -------------------------------------------------------------------------- */
interface TextRevealProps {
  children: React.ReactNode;
  className?: string;
  page?: UXPageKey;
  delay?: number;
  as?: 'div' | 'span' | 'h1' | 'h2' | 'h3' | 'p';
}

export function TextReveal({
  children,
  className,
  page,
  delay = 0,
  as = 'div',
}: TextRevealProps) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('textReveal', page);
  const Tag = as;

  if (prefersReduced || !enabled) {
    return <Tag className={className}>{children}</Tag>;
  }

  return (
    <span className={cn('inline-block overflow-hidden align-bottom', className)}>
      <motion.span
        className="inline-block"
        initial={{ y: '100%', opacity: 0 }}
        animate={{ y: '0%', opacity: 1 }}
        transition={{ duration: 0.36, delay, ease: EASE_OUT_EXPO }}
      >
        {children}
      </motion.span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* #3 Shimmer Text                                                            */
/* -------------------------------------------------------------------------- */
interface ShimmerTextProps {
  children: React.ReactNode;
  className?: string;
  active?: boolean;
  page?: UXPageKey;
}

export function ShimmerText({
  children,
  className,
  active = true,
  page,
}: ShimmerTextProps) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('shimmerText', page);

  return (
    <span
      className={cn(
        active && enabled && !prefersReduced && 'ux-shimmer-text',
        className
      )}
    >
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* #6 Number Pop-in (tabular-nums)                                            */
/* -------------------------------------------------------------------------- */
interface AnimatedNumberProps {
  value: string | number;
  className?: string;
  page?: UXPageKey;
}

export function AnimatedNumber({ value, className, page }: AnimatedNumberProps) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('numberPopIn', page);
  const stringValue = String(value);

  if (prefersReduced || !enabled) {
    return <span className={cn('tabular-nums', className)}>{stringValue}</span>;
  }

  return (
    <span className={cn('inline-flex overflow-hidden tabular-nums', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={stringValue}
          initial={{ y: 8, opacity: 0, scale: 0.94 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: -8, opacity: 0, scale: 0.94 }}
          transition={SPRING_SNAPPY}
          className="inline-block tabular-nums"
        >
          {stringValue}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* #7 Text State Swaps                                                        */
/* -------------------------------------------------------------------------- */
interface StateLabelSwapProps {
  label: React.ReactNode;
  stateKey: string;
  className?: string;
  page?: UXPageKey;
}

export function StateLabelSwap({
  label,
  stateKey,
  className,
  page,
}: StateLabelSwapProps) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('textStateSwaps', page);

  if (prefersReduced || !enabled) {
    return <span className={className}>{label}</span>;
  }

  return (
    <span className={cn('inline-flex items-center overflow-hidden', className)}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={stateKey}
          initial={{ y: 6, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -6, opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          className="inline-flex items-center gap-1.5"
        >
          {label}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* #8 Success Check (SVG stroke draw)                                         */
/* -------------------------------------------------------------------------- */
interface SuccessCheckProps {
  size?: number;
  className?: string;
  page?: UXPageKey;
  withCircle?: boolean;
}

export function SuccessCheck({
  size = 18,
  className,
  page,
  withCircle = true,
}: SuccessCheckProps) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('successCheck', page);
  const animateDraw = !prefersReduced && enabled;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0 text-emerald-500', className)}
    >
      {withCircle && (
        <motion.circle
          cx="12"
          cy="12"
          r="9.5"
          stroke="currentColor"
          strokeWidth="2"
          initial={animateDraw ? { pathLength: 0, opacity: 0.4 } : false}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.32, ease: EASE_OUT_EXPO }}
        />
      )}
      <motion.path
        d="M7.5 12.2l3 3 6-6.2"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={animateDraw ? { pathLength: 0, opacity: 0 } : false}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{
          duration: 0.28,
          delay: withCircle ? 0.12 : 0,
          ease: EASE_OUT_EXPO,
        }}
      />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* #9 Error State Shake                                                       */
/* -------------------------------------------------------------------------- */
interface ErrorShakeProps {
  shakeKey?: number | string | boolean;
  children: React.ReactNode;
  className?: string;
  page?: UXPageKey;
}

export function ErrorShake({
  shakeKey,
  children,
  className,
  page,
}: ErrorShakeProps) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('errorShake', page);
  const [trigger, setTrigger] = useState(0);
  const prevKeyRef = useRef(shakeKey);

  useEffect(() => {
    if (shakeKey && shakeKey !== prevKeyRef.current) {
      setTrigger((t) => t + 1);
    }
    prevKeyRef.current = shakeKey;
  }, [shakeKey]);

  if (prefersReduced || !enabled || !trigger) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      key={trigger}
      initial={{ x: 0 }}
      animate={{ x: [0, -6, 6, -4, 4, -2, 0] }}
      transition={{ duration: 0.36, ease: 'easeOut' }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/* #11 Tap Pill Glide (Scoped LayoutGroup!)                                   */
/* -------------------------------------------------------------------------- */
export interface SegmentedTabItem<T extends string> {
  id: T;
  label: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface SegmentedTabsProps<T extends string> {
  groupId: string;
  items: SegmentedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  itemClassName?: string;
  pillClassName?: string;
  page?: UXPageKey;
  ariaLabel?: string;
}

export function SegmentedTabs<T extends string>({
  groupId,
  items,
  value,
  onChange,
  className,
  itemClassName,
  pillClassName,
  page,
  ariaLabel = 'Segmented tabs',
}: SegmentedTabsProps<T>) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('tapPillGlide', page);
  const useGlide = !prefersReduced && enabled;

  return (
    <LayoutGroup id={`ux-tabs-${groupId}`}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={cn(
          'inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-border bg-muted/60',
          className
        )}
      >
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.id)}
              className={cn(
                'relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                active
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
                itemClassName
              )}
            >
              {active &&
                (useGlide ? (
                  <motion.span
                    layoutId={`ux-pill-${groupId}`}
                    transition={SPRING_SNAPPY}
                    className={cn(
                      'absolute inset-0 rounded-lg bg-card border border-border/70 shadow-xs',
                      pillClassName
                    )}
                  />
                ) : (
                  <span
                    className={cn(
                      'absolute inset-0 rounded-lg bg-card border border-border/70 shadow-xs',
                      pillClassName
                    )}
                  />
                ))}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                <span>{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[9px] font-black leading-none tabular-nums">
                    {item.badge}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

/* -------------------------------------------------------------------------- */
/* #12 Skeleton Handoff (Zero-CLS reserved height crossfade)                  */
/* -------------------------------------------------------------------------- */
interface SkeletonHandoffProps {
  loading: boolean;
  skeleton: React.ReactNode;
  children: React.ReactNode;
  minHeight?: string | number;
  className?: string;
  page?: UXPageKey;
}

export function SkeletonHandoff({
  loading,
  skeleton,
  children,
  minHeight,
  className,
  page,
}: SkeletonHandoffProps) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('skeletonHandoff', page);
  const style = minHeight !== undefined ? { minHeight } : undefined;

  if (prefersReduced || !enabled) {
    return (
      <div className={className} style={style}>
        {loading ? skeleton : children}
      </div>
    );
  }

  return (
    <div className={cn('relative w-full', className)} style={style}>
      <AnimatePresence mode="wait" initial={false}>
        {loading ? (
          <motion.div
            key="ux-skeleton"
            initial={{ opacity: 0.92 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="w-full"
          >
            {skeleton}
          </motion.div>
        ) : (
          <motion.div
            key="ux-content"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="w-full"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* #13 Button to Progress                                                     */
/* -------------------------------------------------------------------------- */
export type ActionButtonStatus = 'idle' | 'loading' | 'success' | 'error';

interface ActionProgressButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  status: ActionButtonStatus;
  idleLabel: React.ReactNode;
  loadingLabel?: React.ReactNode;
  successLabel?: React.ReactNode;
  errorLabel?: React.ReactNode;
  page?: UXPageKey;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger';
}

export function ActionProgressButton({
  status,
  idleLabel,
  loadingLabel = 'Working...',
  successLabel = 'Done',
  errorLabel = 'Retry',
  page,
  variant = 'primary',
  className,
  disabled,
  type = 'button',
  ...rest
}: ActionProgressButtonProps) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('buttonToProgress', page);

  const variantClasses =
    variant === 'secondary'
      ? 'bg-secondary text-secondary-foreground border border-border hover:bg-muted'
      : variant === 'outline'
        ? 'bg-transparent text-foreground border border-border hover:bg-muted'
        : variant === 'danger'
          ? 'bg-rose-600 text-white hover:bg-rose-700'
          : 'bg-primary text-primary-foreground hover:opacity-90';

  const statusClasses =
    status === 'success'
      ? 'bg-emerald-600 text-white border-emerald-600'
      : status === 'error'
        ? 'bg-rose-600 text-white border-rose-600'
        : variantClasses;

  const content =
    status === 'loading' ? (
      <>
        <Loader2 className={cn('w-3.5 h-3.5 shrink-0', !prefersReduced && 'animate-spin')} />
        <span>{loadingLabel}</span>
      </>
    ) : status === 'success' ? (
      <>
        <SuccessCheck size={15} className="text-white" page={page} withCircle={false} />
        <span>{successLabel}</span>
      </>
    ) : status === 'error' ? (
      <>
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{errorLabel}</span>
      </>
    ) : (
      idleLabel
    );

  return (
    <button
      type={type}
      disabled={disabled || status === 'loading'}
      aria-busy={status === 'loading'}
      className={cn(
        'inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors shadow-xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed min-w-[112px]',
        statusClasses,
        className
      )}
      {...rest}
    >
      {enabled && !prefersReduced ? (
        <StateLabelSwap stateKey={status} label={content} page={page} />
      ) : (
        <span className="inline-flex items-center gap-1.5">{content}</span>
      )}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* #15 Pulse to Confirm (two-step inline confirmation)                        */
/* -------------------------------------------------------------------------- */
interface ConfirmPulseButtonProps {
  label: React.ReactNode;
  confirmLabel?: React.ReactNode;
  onConfirm: () => void;
  className?: string;
  confirmClassName?: string;
  resetMs?: number;
  disabled?: boolean;
  page?: UXPageKey;
}

export function ConfirmPulseButton({
  label,
  confirmLabel = 'Click again to confirm',
  onConfirm,
  className,
  confirmClassName,
  resetMs = 3500,
  disabled = false,
  page,
}: ConfirmPulseButtonProps) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('pulseToConfirm', page);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), resetMs);
    return () => window.clearTimeout(timer);
  }, [armed, resetMs]);

  const handleClick = () => {
    if (disabled) return;
    if (!armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    onConfirm();
  };

  return (
    <motion.button
      type="button"
      disabled={disabled}
      onClick={handleClick}
      animate={
        armed && enabled && !prefersReduced
          ? { scale: [1, 1.04, 1] }
          : { scale: 1 }
      }
      transition={
        armed && enabled && !prefersReduced
          ? { duration: 0.9, repeat: Infinity, ease: 'easeInOut' }
          : { duration: 0.15 }
      }
      className={cn(
        'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
        armed
          ? cn(
              'bg-amber-500 text-white border-amber-500 shadow-sm',
              confirmClassName
            )
          : cn(
              'bg-card text-foreground border-border hover:bg-muted',
              className
            )
      )}
    >
      <StateLabelSwap
        stateKey={armed ? 'armed' : 'idle'}
        label={armed ? confirmLabel : label}
        page={page}
      />
    </motion.button>
  );
}

/* -------------------------------------------------------------------------- */
/* #16 Expand the Same Element (scoped LayoutGroup)                           */
/* -------------------------------------------------------------------------- */
interface ExpandableSurfaceProps {
  groupId: string;
  expanded: boolean;
  onToggle: () => void;
  summary: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  page?: UXPageKey;
}

export function ExpandableSurface({
  groupId,
  expanded,
  onToggle,
  summary,
  children,
  className,
  page,
}: ExpandableSurfaceProps) {
  const prefersReduced = useReducedMotion();
  const enabled = useUXFeature('expandSameElement', page);
  const useMotionLayout = !prefersReduced && enabled;

  return (
    <LayoutGroup id={`ux-expand-${groupId}`}>
      <motion.div
        layout={useMotionLayout}
        transition={SPRING_SOFT}
        className={cn(
          'rounded-xl border border-border bg-card overflow-hidden transition-colors',
          className
        )}
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors cursor-pointer"
        >
          <div className="min-w-0 flex-1">{summary}</div>
          <ChevronDown
            className={cn(
              'w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-200',
              expanded && 'rotate-180'
            )}
          />
        </button>
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              key="panel"
              initial={useMotionLayout ? { opacity: 0, height: 0 } : false}
              animate={{ opacity: 1, height: 'auto' }}
              exit={useMotionLayout ? { opacity: 0, height: 0 } : undefined}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
              className="overflow-hidden border-t border-border/70"
            >
              <div className="p-4">{children}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </LayoutGroup>
  );
}

/* -------------------------------------------------------------------------- */
/* #18 Fitts's Law safe hit-area helper                                       */
/* -------------------------------------------------------------------------- */
interface FittsActionProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  page?: UXPageKey;
}

export function FittsAction({
  className,
  page,
  type = 'button',
  ...rest
}: FittsActionProps) {
  const enabled = useUXFeature('fittsLaw', page);
  return (
    <button
      type={type}
      className={cn(
        'relative inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer',
        enabled && 'ux-fitts-target',
        className
      )}
      {...rest}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* #19 Hick's Law progressive overflow action group                           */
/* -------------------------------------------------------------------------- */
export interface ProgressiveActionItem {
  id: string;
  label: string;
  onClick: () => void;
  icon?: React.ComponentType<{ className?: string }>;
  shortcut?: string;
  primary?: boolean;
  disabled?: boolean;
  danger?: boolean;
}

interface ProgressiveActionGroupProps {
  actions: ProgressiveActionItem[];
  maxVisible?: number;
  moreLabel?: string;
  className?: string;
  page?: UXPageKey;
}

export function ProgressiveActionGroup({
  actions,
  maxVisible = 2,
  moreLabel = 'More',
  className,
  page,
}: ProgressiveActionGroupProps) {
  const enabled = useUXFeature('hicksLaw', page);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const visibleActions = enabled ? actions.slice(0, maxVisible) : actions;
  const overflowActions = enabled ? actions.slice(maxVisible) : [];

  return (
    <div className={cn('relative inline-flex items-center gap-2 flex-wrap', className)} ref={menuRef}>
      {visibleActions.map((act) => {
        const Icon = act.icon;
        return (
          <button
            key={act.id}
            type="button"
            disabled={act.disabled}
            onClick={act.onClick}
            title={act.shortcut ? `${act.label} (${act.shortcut})` : act.label}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-50',
              act.primary
                ? 'bg-primary text-primary-foreground border-primary hover:opacity-90'
                : act.danger
                  ? 'bg-rose-500/10 text-rose-600 border-rose-500/20 hover:bg-rose-500/20'
                  : 'bg-card text-foreground border-border hover:bg-muted'
            )}
          >
            {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
            <span>{act.label}</span>
          </button>
        );
      })}

      {overflowActions.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-border bg-card text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            <span>{moreLabel}</span>
            <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', open && 'rotate-180')} />
          </button>

          {open && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1.5 z-50 min-w-[180px] rounded-xl border border-border bg-card shadow-[var(--shadow-modal)] p-1.5"
            >
              {overflowActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.id}
                    type="button"
                    role="menuitem"
                    disabled={act.disabled}
                    onClick={() => {
                      setOpen(false);
                      act.onClick();
                    }}
                    className={cn(
                      'w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer disabled:opacity-50',
                      act.danger
                        ? 'text-rose-600 hover:bg-rose-500/10'
                        : 'text-foreground hover:bg-muted'
                    )}
                  >
                    <span className="inline-flex items-center gap-2">
                      {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                      <span>{act.label}</span>
                    </span>
                    {act.shortcut && (
                      <kbd className="text-[10px] font-mono text-muted-foreground px-1 py-0.5 rounded bg-muted">
                        {act.shortcut}
                      </kbd>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
