import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import { cn } from '../../lib/utils';
import { parseDateInput } from '../../utils/dateUtils';
import { VoucherUiFieldSize } from './types';

type DateSegment = 'day' | 'month' | 'year';

const SEGMENT_RANGES: Record<DateSegment, [number, number]> = {
  day: [0, 2],
  month: [3, 5],
  year: [6, 10],
};

interface SegmentedDateInputProps {
  value: string; // ISO date string YYYY-MM-DD
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  tabIndex?: number;
  compact?: boolean;
  fieldSize?: VoucherUiFieldSize;
  highlighted?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  id?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

const getTodayParts = () => {
  const now = new Date();
  return {
    day: String(now.getDate()).padStart(2, '0'),
    month: String(now.getMonth() + 1).padStart(2, '0'),
    year: String(now.getFullYear()).padStart(4, '0'),
  };
};

const parseIsoToParts = (
  iso: string | undefined | null
): { day: string; month: string; year: string } | null => {
  if (!iso) return null;
  const trimmed = iso.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
    return {
      year: match[1],
      month: match[2],
      day: match[3],
    };
  }
  const parsed = parseDateInput(trimmed);
  if (parsed) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(parsed);
    if (m) {
      return { year: m[1], month: m[2], day: m[3] };
    }
  }
  return null;
};

const formatDisplayParts = (parts: { day: string; month: string; year: string }): string =>
  `${parts.day}-${parts.month}-${parts.year}`;

const getDaysInMonth = (month: number, year: number): number => {
  if (month < 1 || month > 12 || year < 1900 || year > 2100) return 31;
  return new Date(year, month, 0).getDate();
};

const expandTwoDigitYear = (rawYear: string): string => {
  if (rawYear.length === 4) return rawYear;
  if (rawYear.length === 2) {
    const y = parseInt(rawYear, 10);
    return String(y < 50 ? 2000 + y : 1900 + y);
  }
  return rawYear;
};

const clampIsoParts = (
  dayStr: string,
  monthStr: string,
  yearStr: string
): { day: string; month: string; year: string; iso: string } | null => {
  const expandedYear = expandTwoDigitYear(yearStr);
  if (!/^\d{4}$/.test(expandedYear)) return null;
  const yNum = Math.min(Math.max(parseInt(expandedYear, 10), 1900), 2100);
  const mNum = Math.min(Math.max(parseInt(monthStr, 10) || 1, 1), 12);
  const maxDays = getDaysInMonth(mNum, yNum);
  const dNum = Math.min(Math.max(parseInt(dayStr, 10) || 1, 1), maxDays);

  const day = String(dNum).padStart(2, '0');
  const month = String(mNum).padStart(2, '0');
  const year = String(yNum).padStart(4, '0');
  return { day, month, year, iso: `${year}-${month}-${day}` };
};

const segmentForCaret = (caretPos: number | null): DateSegment => {
  if (caretPos === null || caretPos <= 2) return 'day';
  if (caretPos <= 5) return 'month';
  return 'year';
};

export const SegmentedDateInput: React.FC<SegmentedDateInputProps> = ({
  value,
  onChange,
  className,
  placeholder = 'DD-MM-YYYY',
  label,
  disabled,
  tabIndex,
  compact,
  fieldSize,
  highlighted,
  onKeyDown,
  id,
  inputRef: externalInputRef,
}) => {
  const internalInputRef = useRef<HTMLInputElement>(null);
  const activeInputRef = externalInputRef || internalInputRef;

  const [displayValue, setDisplayValue] = useState<string>(() => {
    const parts = parseIsoToParts(value);
    return parts ? formatDisplayParts(parts) : '';
  });
  const [isFocused, setIsFocused] = useState(false);

  const activeSegmentRef = useRef<DateSegment>('day');
  const digitBufferRef = useRef<string>('');
  const pointerDownRef = useRef<boolean>(false);
  const pendingSelectionRef = useRef<[number, number] | null>(null);

  // Sync incoming value when not actively editing
  useEffect(() => {
    if (!isFocused) {
      const parts = parseIsoToParts(value);
      setDisplayValue(parts ? formatDisplayParts(parts) : '');
    }
  }, [value, isFocused]);

  // Keep selection snapped to the active segment right after React commits displayValue
  useLayoutEffect(() => {
    if (!isFocused || !pendingSelectionRef.current) return;
    const el = activeInputRef.current;
    const [start, end] = pendingSelectionRef.current;
    pendingSelectionRef.current = null;
    if (el && document.activeElement === el) {
      try {
        el.setSelectionRange(start, end);
      } catch {
        // Ignore if input is not selectable
      }
    }
  }, [displayValue, isFocused, activeInputRef]);

  const applySelectionRange = (range: [number, number]) => {
    const el = activeInputRef.current;
    if (el && document.activeElement === el) {
      try {
        el.setSelectionRange(range[0], range[1]);
      } catch {
        // Ignore
      }
    }
  };

  const applySelection = (seg: DateSegment) => {
    activeSegmentRef.current = seg;
    digitBufferRef.current = '';
    applySelectionRange(SEGMENT_RANGES[seg]);
  };

  const setDisplayAndSelect = (nextDisplay: string, seg: DateSegment) => {
    const range = SEGMENT_RANGES[seg];
    pendingSelectionRef.current = range;
    if (nextDisplay === displayValue) {
      pendingSelectionRef.current = null;
      requestAnimationFrame(() => applySelectionRange(range));
    } else {
      setDisplayValue(nextDisplay);
    }
  };

  const getCurrentParts = (): { day: string; month: string; year: string } => {
    const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(displayValue);
    if (match) {
      return { day: match[1], month: match[2], year: match[3] };
    }
    return parseIsoToParts(value) || getTodayParts();
  };

  const commitDisplayParts = (
    parts: { day: string; month: string; year: string },
    emitEvenIfClamped: boolean
  ) => {
    const yNum = parseInt(parts.year, 10);
    const mNum = parseInt(parts.month, 10);
    const dNum = parseInt(parts.day, 10);
    if (
      /^\d{4}$/.test(parts.year) &&
      yNum >= 1900 &&
      yNum <= 2100 &&
      mNum >= 1 &&
      mNum <= 12
    ) {
      const maxDays = getDaysInMonth(mNum, yNum);
      if (dNum >= 1 && dNum <= maxDays) {
        const iso = `${parts.year}-${parts.month}-${parts.day}`;
        if (iso !== value) {
          onChange(iso);
        }
        return;
      }
      if (emitEvenIfClamped) {
        const clamped = clampIsoParts(parts.day, parts.month, parts.year);
        if (clamped) {
          setDisplayValue(formatDisplayParts(clamped));
          if (clamped.iso !== value) {
            onChange(clamped.iso);
          }
        }
      }
    }
  };

  const handleFocus = () => {
    setIsFocused(true);
    if (!/^\d{2}-\d{2}-\d{4}$/.test(displayValue)) {
      const seeded = parseIsoToParts(value) || getTodayParts();
      setDisplayValue(formatDisplayParts(seeded));
    }

    if (!pointerDownRef.current) {
      // Focused via Tab / Shift+Tab / programmatic focus -> always select DD (0..2)
      activeSegmentRef.current = 'day';
      digitBufferRef.current = '';
      pendingSelectionRef.current = SEGMENT_RANGES.day;
      requestAnimationFrame(() => applySelection('day'));
    }
  };

  const handleMouseDown = () => {
    pointerDownRef.current = true;
  };

  const handleMouseUp = () => {
    const wasPointerDown = pointerDownRef.current;
    pointerDownRef.current = false;
    const el = activeInputRef.current;
    if (!el) return;

    const caret = el.selectionStart;
    const targetSeg =
      !wasPointerDown || caret === null ? 'day' : segmentForCaret(caret);

    pendingSelectionRef.current = SEGMENT_RANGES[targetSeg];
    requestAnimationFrame(() => applySelection(targetSeg));
  };

  const handleBlur = () => {
    setIsFocused(false);
    const parts = getCurrentParts();
    // If user left mid-way through typing a 2-digit year (e.g. "26" stored as "0026"), expand it cleanly
    let rawYear = parts.year;
    if (activeSegmentRef.current === 'year' && digitBufferRef.current.length === 2) {
      rawYear = digitBufferRef.current;
    }
    digitBufferRef.current = '';

    const clamped = clampIsoParts(parts.day, parts.month, rawYear);
    if (clamped) {
      setDisplayValue(formatDisplayParts(clamped));
      if (clamped.iso !== value) {
        onChange(clamped.iso);
      }
    } else {
      const fallback = parseIsoToParts(value);
      setDisplayValue(fallback ? formatDisplayParts(fallback) : '');
    }
  };

  const handleDigitInput = (digit: string) => {
    const parts = getCurrentParts();
    const el = activeInputRef.current;
    const seg =
      digitBufferRef.current.length > 0
        ? activeSegmentRef.current
        : el && el.selectionStart !== null
          ? segmentForCaret(el.selectionStart)
          : activeSegmentRef.current;

    activeSegmentRef.current = seg;

    if (seg === 'day') {
      const nextBuf = digitBufferRef.current + digit;
      if (nextBuf.length === 1) {
        digitBufferRef.current = nextBuf;
        const previewDay = nextBuf.padStart(2, '0');
        const nextParts = { ...parts, day: previewDay };
        setDisplayAndSelect(formatDisplayParts(nextParts), 'day');
        commitDisplayParts(nextParts, false);
        return;
      }

      const rawDay = parseInt(nextBuf.slice(0, 2), 10);
      const clampedDay = String(Math.min(Math.max(rawDay, 1), 31)).padStart(2, '0');
      const nextParts = { ...parts, day: clampedDay };
      activeSegmentRef.current = 'month';
      digitBufferRef.current = '';
      setDisplayAndSelect(formatDisplayParts(nextParts), 'month');
      commitDisplayParts(nextParts, false);
      return;
    }

    if (seg === 'month') {
      const nextBuf = digitBufferRef.current + digit;
      if (nextBuf.length === 1) {
        digitBufferRef.current = nextBuf;
        const previewMonth = nextBuf.padStart(2, '0');
        const nextParts = { ...parts, month: previewMonth };
        setDisplayAndSelect(formatDisplayParts(nextParts), 'month');
        commitDisplayParts(nextParts, false);
        return;
      }

      const rawMonth = parseInt(nextBuf.slice(0, 2), 10);
      const clampedMonth = String(Math.min(Math.max(rawMonth, 1), 12)).padStart(2, '0');
      const nextParts = { ...parts, month: clampedMonth };
      activeSegmentRef.current = 'year';
      digitBufferRef.current = '';
      setDisplayAndSelect(formatDisplayParts(nextParts), 'year');
      commitDisplayParts(nextParts, false);
      return;
    }

    // seg === 'year'
    const nextBuf = digitBufferRef.current + digit;
    if (nextBuf.length < 4) {
      digitBufferRef.current = nextBuf;
      const previewYear = nextBuf.padStart(4, '0');
      const nextParts = { ...parts, year: previewYear };
      setDisplayAndSelect(formatDisplayParts(nextParts), 'year');
      return;
    }

    const rawYear = parseInt(nextBuf.slice(0, 4), 10);
    const clampedYearNum = Math.min(Math.max(rawYear, 1900), 2100);
    const clampedYear = String(clampedYearNum).padStart(4, '0');
    const mNum = Math.min(Math.max(parseInt(parts.month, 10) || 1, 1), 12);
    const maxDays = getDaysInMonth(mNum, clampedYearNum);
    const dNum = Math.min(Math.max(parseInt(parts.day, 10) || 1, 1), maxDays);
    const nextParts = {
      day: String(dNum).padStart(2, '0'),
      month: String(mNum).padStart(2, '0'),
      year: clampedYear,
    };
    activeSegmentRef.current = 'year';
    digitBufferRef.current = '';
    setDisplayAndSelect(formatDisplayParts(nextParts), 'year');
    commitDisplayParts(nextParts, true);
  };

  const stepSegment = (delta: number) => {
    const parts = getCurrentParts();
    const seg = activeSegmentRef.current;
    digitBufferRef.current = '';

    if (seg === 'day') {
      const yNum = parseInt(parts.year, 10) || new Date().getFullYear();
      const mNum = parseInt(parts.month, 10) || 1;
      const maxDays = getDaysInMonth(mNum, yNum);
      let nextDay = (parseInt(parts.day, 10) || 1) + delta;
      if (nextDay > maxDays) nextDay = 1;
      if (nextDay < 1) nextDay = maxDays;
      const nextParts = { ...parts, day: String(nextDay).padStart(2, '0') };
      setDisplayAndSelect(formatDisplayParts(nextParts), 'day');
      commitDisplayParts(nextParts, true);
      return;
    }

    if (seg === 'month') {
      let nextMonth = (parseInt(parts.month, 10) || 1) + delta;
      if (nextMonth > 12) nextMonth = 1;
      if (nextMonth < 1) nextMonth = 12;
      const yNum = parseInt(parts.year, 10) || new Date().getFullYear();
      const maxDays = getDaysInMonth(nextMonth, yNum);
      const nextDay = Math.min(Math.max(parseInt(parts.day, 10) || 1, 1), maxDays);
      const nextParts = {
        ...parts,
        day: String(nextDay).padStart(2, '0'),
        month: String(nextMonth).padStart(2, '0'),
      };
      setDisplayAndSelect(formatDisplayParts(nextParts), 'month');
      commitDisplayParts(nextParts, true);
      return;
    }

    const curY = parseInt(parts.year, 10) || new Date().getFullYear();
    const nextY = Math.min(Math.max(curY + delta, 1900), 2100);
    const mNum = parseInt(parts.month, 10) || 1;
    const maxDays = getDaysInMonth(mNum, nextY);
    const nextDay = Math.min(Math.max(parseInt(parts.day, 10) || 1, 1), maxDays);
    const nextParts = {
      ...parts,
      day: String(nextDay).padStart(2, '0'),
      year: String(nextY).padStart(4, '0'),
    };
    setDisplayAndSelect(formatDisplayParts(nextParts), 'year');
    commitDisplayParts(nextParts, true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (onKeyDown) {
      onKeyDown(e);
      if (e.defaultPrevented) return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }

    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      handleDigitInput(e.key);
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const seg = activeSegmentRef.current;
      if (seg === 'year') {
        if (digitBufferRef.current.length === 2) {
          const parts = getCurrentParts();
          const expanded = expandTwoDigitYear(digitBufferRef.current);
          const nextParts = { ...parts, year: expanded };
          activeSegmentRef.current = 'month';
          digitBufferRef.current = '';
          setDisplayAndSelect(formatDisplayParts(nextParts), 'month');
          commitDisplayParts(nextParts, false);
          return;
        }
        applySelection('month');
      } else if (seg === 'month') {
        applySelection('day');
      } else {
        applySelection('day');
      }
      return;
    }

    if (e.key === 'ArrowRight' || e.key === '-' || e.key === '/' || e.key === '.') {
      e.preventDefault();
      const seg = activeSegmentRef.current;
      if (seg === 'day') {
        applySelection('month');
      } else if (seg === 'month') {
        applySelection('year');
      } else {
        applySelection('year');
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      stepSegment(1);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      stepSegment(-1);
      return;
    }

    if (e.key === 'Home') {
      e.preventDefault();
      applySelection('day');
      return;
    }

    if (e.key === 'End') {
      e.preventDefault();
      applySelection('year');
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      const seg = activeSegmentRef.current;
      if (digitBufferRef.current.length > 0) {
        const nextBuf = digitBufferRef.current.slice(0, -1);
        digitBufferRef.current = nextBuf;
        const parts = getCurrentParts();
        if (seg === 'day') {
          const fallbackDay = parseIsoToParts(value)?.day || '01';
          const nextDay = nextBuf ? nextBuf.padStart(2, '0') : fallbackDay;
          setDisplayAndSelect(formatDisplayParts({ ...parts, day: nextDay }), 'day');
        } else if (seg === 'month') {
          const fallbackMonth = parseIsoToParts(value)?.month || '01';
          const nextMonth = nextBuf ? nextBuf.padStart(2, '0') : fallbackMonth;
          setDisplayAndSelect(formatDisplayParts({ ...parts, month: nextMonth }), 'month');
        } else {
          const fallbackYear = parseIsoToParts(value)?.year || getTodayParts().year;
          const nextYear = nextBuf ? nextBuf.padStart(4, '0') : fallbackYear;
          setDisplayAndSelect(formatDisplayParts({ ...parts, year: nextYear }), 'year');
        }
        return;
      }

      if (seg === 'year') {
        applySelection('month');
      } else if (seg === 'month') {
        applySelection('day');
      } else {
        applySelection('day');
      }
      return;
    }

    if (e.key === 'Enter') {
      handleBlur();
      activeInputRef.current?.blur();
      return;
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text').trim();
    if (!text) return;
    e.preventDefault();
    const parsed = parseIsoToParts(text);
    if (parsed) {
      const clamped = clampIsoParts(parsed.day, parsed.month, parsed.year);
      if (clamped) {
        digitBufferRef.current = '';
        setDisplayAndSelect(formatDisplayParts(clamped), 'day');
        if (clamped.iso !== value) {
          onChange(clamped.iso);
        }
      }
    }
  };

  const handleFallbackChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.trim();
    const parsed = parseIsoToParts(raw);
    if (parsed) {
      const clamped = clampIsoParts(parsed.day, parsed.month, parsed.year);
      if (clamped) {
        setDisplayValue(formatDisplayParts(clamped));
        if (clamped.iso !== value) {
          onChange(clamped.iso);
        }
      }
    }
  };

  return (
    <div className={cn(compact ? 'space-y-0.5 w-full' : 'space-y-1 w-full', className)}>
      {label && (
        <label
          className={cn(
            'text-muted-foreground uppercase font-bold tracking-widest',
            compact ? 'text-[9px]' : 'text-[10px]'
          )}
        >
          {label}
        </label>
      )}
      <div className="relative group">
        <input
          ref={activeInputRef}
          id={id}
          type="text"
          inputMode="numeric"
          value={displayValue}
          onChange={handleFallbackChange}
          onFocus={handleFocus}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          disabled={disabled}
          tabIndex={tabIndex}
          placeholder={placeholder}
          aria-label={label || 'Date (DD-MM-YYYY)'}
          className={cn(
            'w-full bg-background border rounded-lg text-foreground transition-colors outline-none font-medium tabular-nums selection:bg-primary selection:text-primary-foreground',
            highlighted
              ? 'border-amber-500 ring-2 ring-amber-500/30 bg-amber-500/5 animate-pulse'
              : 'border-border focus:border-primary focus:ring-2 focus:ring-primary/15',
            fieldSize === 'small'
              ? 'px-2 py-0.5 pr-6 text-[11px] h-7'
              : fieldSize === 'semi-compact'
                ? 'px-2.5 py-1 pr-7 text-xs h-8'
                : fieldSize === 'large'
                  ? 'px-3 py-2 pr-9 text-sm h-11'
                  : compact
                    ? 'px-2 py-1 pr-6 text-[11px] leading-tight'
                    : 'px-2.5 py-1.5 pr-8 text-xs sm:text-sm h-10',
            disabled && 'opacity-50 cursor-not-allowed'
          )}
        />
        {/* Native date picker trigger via hidden input */}
        <input
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          className={cn(
            'absolute top-1/2 -translate-y-1/2 w-4 h-4 opacity-0 cursor-pointer z-10',
            compact || fieldSize === 'small' || fieldSize === 'semi-compact'
              ? 'right-1.5'
              : 'right-2.5'
          )}
          value={value}
          onChange={(e) => {
            if (e.target.value) {
              const parts = parseIsoToParts(e.target.value);
              if (parts) {
                setDisplayValue(formatDisplayParts(parts));
              }
              onChange(e.target.value);
            }
          }}
          disabled={disabled}
        />
        <div
          className={cn(
            'absolute top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground',
            compact || fieldSize === 'small' || fieldSize === 'semi-compact'
              ? 'right-1.5'
              : 'right-2.5'
          )}
        >
          <Calendar
            className={
              compact || fieldSize === 'small' || fieldSize === 'semi-compact'
                ? 'w-3 h-3'
                : 'w-3.5 h-3.5'
            }
          />
        </div>
      </div>
    </div>
  );
};
