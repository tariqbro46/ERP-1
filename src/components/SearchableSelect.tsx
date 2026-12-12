import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { cn } from '../lib/utils';

interface Option {
  id: string;
  name: string;
  [key: string]: any;
}

interface SearchableSelectProps {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  onQuickCreate?: () => void;
  quickCreateLabel?: string;
  disabled?: boolean;
  tabIndex?: number;
  allowCustom?: boolean;
  onFocus?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  compact?: boolean;
  fieldSize?: 'small' | 'semi-compact' | 'medium' | 'large';
  fallbackLabel?: string;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Select...",
  className,
  onQuickCreate,
  quickCreateLabel = "Add New",
  disabled = false,
  tabIndex,
  allowCustom = false,
  onFocus,
  onKeyDown,
  compact = false,
  fieldSize,
  fallbackLabel
}: SearchableSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const listRef = useRef<HTMLDivElement>(null);

  const matchedOption = options.find(opt => opt.id === value);
  const selectedOption =
    matchedOption ||
    (allowCustom && value ? { id: value, name: value } : null) ||
    (fallbackLabel ? { id: value || fallbackLabel, name: fallbackLabel } : null);

  useEffect(() => {
    if (isOpen && activeIndex >= 0 && listRef.current) {
      const activeElement = listRef.current.children[activeIndex] as HTMLElement;
      if (activeElement) {
        activeElement.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [activeIndex, isOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleDocEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        (event as any).stopImmediatePropagation?.();
        setIsOpen(false);
        inputRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', handleDocEscape, true);
    return () => window.removeEventListener('keydown', handleDocEscape, true);
  }, [isOpen]);

  // Sync search term with selected value when not open
  useEffect(() => {
    if (!isOpen) {
      setSearchTerm(selectedOption ? selectedOption.name : '');
      setActiveIndex(-1);
    }
  }, [selectedOption?.id, selectedOption?.name, isOpen]);

  const filteredOptions = options.filter(opt =>
    opt.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleSelect = (id: string, name: string) => {
    onChange(id);
    setSearchTerm(name);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVal = e.target.value;
    setSearchTerm(newVal);
    setIsOpen(true);
    setActiveIndex(-1);
    if (onFocus) onFocus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        setIsOpen(true);
        return;
      }
      onKeyDown?.(e);
      return;
    }

    const totalOptions = filteredOptions.length;
    
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(prev => (prev + 1 >= totalOptions ? 0 : prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(prev => (prev - 1 < 0 ? totalOptions - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0 && activeIndex < totalOptions) {
        e.preventDefault();
        handleSelect(filteredOptions[activeIndex].id, filteredOptions[activeIndex].name);
        onKeyDown?.(e);
      } else if (allowCustom && searchTerm) {
        e.preventDefault();
        handleSelect(searchTerm, searchTerm);
        onKeyDown?.(e);
      } else if (
        totalOptions > 0 &&
        searchTerm.trim() !== '' &&
        searchTerm.trim().toLowerCase() !== (selectedOption?.name || '').trim().toLowerCase()
      ) {
        e.preventDefault();
        handleSelect(filteredOptions[0].id, filteredOptions[0].name);
        onKeyDown?.(e);
      } else {
        setIsOpen(false);
        onKeyDown?.(e);
      }
    } else if (e.key === 'Tab') {
      if (isOpen && activeIndex >= 0 && filteredOptions.length > 0) {
        onChange(filteredOptions[activeIndex].id);
      }
      setIsOpen(false);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      (e.nativeEvent as any)?.stopImmediatePropagation?.();
      setIsOpen(false);
    } else {
      onKeyDown?.(e);
    }
  };

  const handleBlur = () => {
    if (allowCustom && searchTerm) {
      const match = options.find(opt => opt.name.toLowerCase() === searchTerm.toLowerCase());
      if (match) {
        onChange(match.id);
      } else {
        onChange(searchTerm);
      }
    } else if (!searchTerm) {
      onChange('');
    }
    
    // Use a small timeout to allow click events on options to fire
    setTimeout(() => setIsOpen(false), 150);
  };

  return (
    <div
      className={cn("relative w-full", className)}
      ref={containerRef}
      data-searchable-select-open={isOpen ? "true" : undefined}
    >
      <div className="relative flex items-center group">
        <div className={cn(
          "absolute top-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center text-muted-foreground group-focus-within:text-primary transition-colors", 
          fieldSize === 'small' || compact ? "left-2" :
          fieldSize === 'semi-compact' ? "left-2.5" :
          fieldSize === 'large' ? "left-3.5" : "left-3"
        )}>
          <Search className={cn(
            "transition-all", 
            fieldSize === 'small' || compact ? "w-3 h-3" :
            fieldSize === 'semi-compact' ? "w-3.5 h-3.5" :
            fieldSize === 'large' ? "w-4 h-4" : "w-3.5 h-3.5"
          )} />
        </div>
        <input
          ref={inputRef}
          type="text"
          value={searchTerm}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            setIsOpen(true);
            if (onFocus) onFocus();
          }}
          onBlur={handleBlur}
          disabled={disabled}
          placeholder={placeholder}
          tabIndex={tabIndex}
          className={cn(
            "w-full bg-background border border-border transition-all outline-none uppercase tracking-widest font-bold",
            fieldSize === 'small' ? "py-0.5 pl-7 pr-7 text-[11px] h-7" :
            fieldSize === 'semi-compact' ? "py-1 lg:py-1.5 pl-8 pr-8 text-[11.5px] h-8" :
            fieldSize === 'large' ? "py-2 pl-12 pr-12 text-sm h-11" :
            compact 
              ? "py-0.5 pl-7 pr-7 text-[11px] h-7 leading-tight" 
              : "py-2 pl-9 pr-9 text-xs h-10",
            isOpen ? "border-primary ring-1 ring-primary/20" : "hover:border-primary/50",
            disabled && "opacity-50 cursor-not-allowed"
          )}
        />
        <div className={cn(
          "absolute flex items-center gap-0.5", 
          fieldSize === 'small' || compact ? "right-1.5" :
          fieldSize === 'semi-compact' ? "right-2" :
          fieldSize === 'large' ? "right-3.5" : "right-3"
        )}>
          {searchTerm && !disabled && (
            <button 
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSearchTerm('');
                onChange('');
                inputRef.current?.focus();
              }}
              className="p-0.5 hover:bg-foreground/10 rounded-full text-gray-400 hover:text-foreground"
            >
              <X className={cn(
                "transition-all", 
                fieldSize === 'small' || compact ? "w-2.5 h-2.5" :
                fieldSize === 'semi-compact' ? "w-3 h-3" :
                fieldSize === 'large' ? "w-3.5 h-3.5" : "w-3 h-3"
              )} />
            </button>
          )}
          <ChevronDown className={cn(
            "text-gray-400 transition-transform pointer-events-none", 
            fieldSize === 'small' || compact ? "w-3 h-3" :
            fieldSize === 'semi-compact' ? "w-3.5 h-3.5" :
            fieldSize === 'large' ? "w-4 h-4" : "w-4 h-4", 
            isOpen && "rotate-180"
          )} />
        </div>
      </div>

      {isOpen && (searchTerm || filteredOptions.length > 0 || onQuickCreate || allowCustom) && (
        <div className="absolute z-50 w-full mt-1 bg-card border border-border shadow-xl max-h-64 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-100">
          <div className="overflow-y-auto flex-1 no-scrollbar" ref={listRef}>
            {allowCustom && searchTerm && !options.find(o => o.name.toLowerCase() === searchTerm.toLowerCase()) && (
              <div
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelect(searchTerm, searchTerm)}
                className="px-4 py-3 text-[10px] text-primary uppercase font-bold cursor-pointer hover:bg-primary/5 italic border-b border-border flex items-center gap-2"
              >
                <span className="w-4 h-4 rounded-full bg-primary/10 flex items-center justify-center text-[8px]">+</span>
                Add New: "{searchTerm}"
              </div>
            )}
            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt, idx) => (
                <div
                  key={opt.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(opt.id, opt.name)}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={cn(
                    "px-4 py-2.5 text-[10px] uppercase font-bold cursor-pointer transition-colors flex items-center justify-between",
                    opt.id === value || activeIndex === idx ? "bg-primary/10 text-primary border-r-2 border-primary" : "hover:bg-muted text-foreground"
                  )}
                >
                  <span>{opt.name}</span>
                  {(opt.id === value) && <div className="w-1.5 h-1.5 rounded-full bg-primary" />}
                </div>
              ))
            ) : !allowCustom && (
              <div className="px-4 py-6 text-[10px] text-muted-foreground uppercase text-center font-bold tracking-widest italic">
                No matches found
              </div>
            )}
          </div>

          {onQuickCreate && (
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onQuickCreate();
                setIsOpen(false);
              }}
              className="p-3 border-t border-border bg-muted/30 text-primary hover:bg-primary hover:text-white text-[10px] font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2"
            >
              + {quickCreateLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
