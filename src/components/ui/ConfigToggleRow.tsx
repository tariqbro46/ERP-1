import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '../../lib/utils';
import { useUXFeature } from '../../contexts/UXMatrixContext';

interface ConfigToggleRowProps {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  statusHighlight?: boolean;
  onText?: string;
  offText?: string;
  compact?: boolean;
}

export const ConfigToggleRow: React.FC<ConfigToggleRowProps> = ({
  label,
  value,
  onChange,
  disabled = false,
  statusHighlight = false,
  onText = 'ON',
  offText = 'OFF',
  compact = false,
}) => {
  const prefersReduced = useReducedMotion();
  const squashEnabled = useUXFeature('toggleSquash');
  const animateSquash = !prefersReduced && squashEnabled && !disabled;

  return (
    <div
      onClick={() => !disabled && onChange(!value)}
      className={cn(
        'flex items-center justify-between gap-3 rounded-xl border transition-colors',
        label ? 'px-3' : 'px-1.5 border-transparent bg-transparent',
        disabled
          ? 'opacity-45 cursor-not-allowed bg-muted/20 border-border/50'
          : label
            ? 'cursor-pointer border-border/70 bg-background/60 hover:bg-muted/50'
            : 'cursor-pointer',
        compact ? 'py-1.5' : 'py-2.5'
      )}
    >
      {label ? (
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs sm:text-sm font-medium text-foreground truncate">{label}</span>
          {statusHighlight && (
            <span
              className={cn(
                'text-[10px] tracking-wide shrink-0',
                value
                  ? 'px-1.5 py-0.5 rounded font-bold bg-highlight text-highlight-foreground'
                  : 'font-normal text-muted-foreground'
              )}
            >
              {value ? onText : offText}
            </span>
          )}
        </div>
      ) : null}
      <motion.button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label || (value ? onText : offText)}
        disabled={disabled}
        whileTap={animateSquash ? { scale: 0.94 } : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) onChange(!value);
        }}
        className={cn(
          'relative inline-flex h-5 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer',
          value ? 'justify-end bg-highlight' : 'justify-start bg-muted-foreground/30'
        )}
      >
        <motion.span
          layout={animateSquash}
          transition={{ type: 'spring', stiffness: 520, damping: 30, mass: 0.6 }}
          whileTap={animateSquash ? { scaleX: 1.28, scaleY: 0.86 } : undefined}
          className="inline-block h-4 w-4 rounded-full bg-white shadow-xs"
        />
      </motion.button>
    </div>
  );
};
