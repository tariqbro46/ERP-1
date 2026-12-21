import React from 'react';
import { cn } from '../../lib/utils';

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
}) => (
  <div
    onClick={() => !disabled && onChange(!value)}
    className={cn(
      'flex items-center justify-between gap-3 px-3 rounded-xl border transition-colors',
      disabled
        ? 'opacity-45 cursor-not-allowed bg-muted/20 border-border/50'
        : 'cursor-pointer border-border/70 bg-background/60 hover:bg-muted/50',
      compact ? 'py-2' : 'py-2.5'
    )}
  >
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
    <button
      type="button"
      role="switch"
      aria-checked={value}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!value);
      }}
      className={cn(
        'relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors focus:outline-none',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        value ? 'bg-highlight' : 'bg-muted-foreground/30'
      )}
    >
      <span
        className={cn(
          'inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform',
          value ? 'translate-x-5' : 'translate-x-1'
        )}
      />
    </button>
  </div>
);
