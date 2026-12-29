import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useUXFeature } from '../../contexts/UXMatrixContext';
import { getVisibleTabbableElements } from '../voucher/types';

export type EnterpriseModalSize = 'md' | 'lg' | 'xl' | '2xl' | 'full';

interface EnterpriseModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  size?: EnterpriseModalSize;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  closeOnBackdropClick?: boolean;
  closeOnEsc?: boolean;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  headerClassName?: string;
  footerClassName?: string;
  overlayClassName?: string;
  hideCloseButton?: boolean;
  id?: string;
}

const SIZE_CLASSES: Record<EnterpriseModalSize, string> = {
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-5xl',
  full: 'max-w-6xl',
};

let activeEnterpriseModals = 0;
let initialBodyOverflow: string | null = null;

export function EnterpriseModal({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  size = 'lg',
  headerExtra,
  footer,
  closeOnBackdropClick = true,
  closeOnEsc = true,
  children,
  className,
  bodyClassName,
  headerClassName,
  footerClassName,
  overlayClassName,
  hideCloseButton = false,
  id,
}: EnterpriseModalProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const stageFocusEnabled = useUXFeature('stageFocus');
  const animateStage = !prefersReduced && stageFocusEnabled;

  useEffect(() => {
    if (!isOpen) return;
    const previousActiveElement =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (activeEnterpriseModals === 0) {
      initialBodyOverflow = document.body.style.overflow;
      document.body.classList.add('erp-modal-open');
      document.body.style.overflow = 'hidden';
    }
    activeEnterpriseModals += 1;

    const rafId = requestAnimationFrame(() => {
      const dialogEl = modalRef.current;
      if (!dialogEl) return;
      if (document.activeElement && dialogEl.contains(document.activeElement)) return;
      const tabbables = getVisibleTabbableElements(dialogEl);
      const firstFormControl = tabbables.find(
        (el) => !el.closest('.modal-header') && el.getAttribute('aria-label') !== 'Close modal'
      );
      (firstFormControl || tabbables[0])?.focus({ preventScroll: true });
    });

    return () => {
      cancelAnimationFrame(rafId);
      activeEnterpriseModals = Math.max(0, activeEnterpriseModals - 1);
      if (activeEnterpriseModals === 0) {
        document.body.style.overflow = initialBodyOverflow ?? '';
        initialBodyOverflow = null;
        const hasOtherModal = !!document.querySelector('[data-enterprise-modal="true"]');
        if (!hasOtherModal) {
          document.body.classList.remove('erp-modal-open');
        }
      }
      requestAnimationFrame(() => {
        if (
          previousActiveElement &&
          previousActiveElement !== document.body &&
          document.contains(previousActiveElement)
        ) {
          const activeEl = document.activeElement;
          if (!activeEl || activeEl === document.body || activeEl === document.documentElement) {
            previousActiveElement.focus({ preventScroll: true });
          }
        }
      });
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !closeOnEsc) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeOnEsc, onClose]);

  const handleModalKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || e.defaultPrevented || !modalRef.current) return;
    const modals = document.querySelectorAll('[data-enterprise-modal="true"]');
    if (modals.length > 0 && modals[modals.length - 1] !== overlayRef.current) {
      return;
    }
    const visibleTabbables = getVisibleTabbableElements(modalRef.current);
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
          key={id || 'enterprise-modal-overlay'}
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
          className={cn(
            'fixed inset-0 z-[9500] flex items-center justify-center p-3 sm:p-5 md:p-6 bg-slate-950/60 backdrop-blur-md',
            overlayClassName
          )}
        >
          <motion.div
            ref={modalRef}
            onKeyDown={handleModalKeyDown}
            onClick={(e) => e.stopPropagation()}
            initial={animateStage ? { opacity: 0, scale: 0.96, y: 10 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={animateStage ? { opacity: 0, scale: 0.97, y: 6 } : undefined}
            transition={
              animateStage
                ? { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }
                : { duration: 0 }
            }
            className={cn(
              'relative z-10 w-full bg-card text-card-foreground border border-border rounded-2xl shadow-[var(--shadow-modal)] flex flex-col max-h-[92vh] overflow-hidden',
              SIZE_CLASSES[size],
              className
            )}
          >
        {(title || icon || headerExtra || !hideCloseButton) && (
          <div
            className={cn(
              'modal-header flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-border bg-card shrink-0',
              headerClassName
            )}
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              {icon && (
                <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary border border-primary/15 flex items-center justify-center shrink-0 mt-0.5">
                  {icon}
                </div>
              )}
              <div className="min-w-0 flex-1">
                {title && (
                  <h2 className="text-sm sm:text-base font-bold text-foreground tracking-tight leading-snug truncate">
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {headerExtra}
              {!hideCloseButton && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors border border-transparent hover:border-border cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

        <div className={cn('flex-1 overflow-y-auto p-5 sm:p-6 no-scrollbar', bodyClassName)}>
          {children}
        </div>

        {footer && (
          <div
            className={cn(
              'px-5 sm:px-6 py-3.5 border-t border-border bg-muted/40 flex flex-wrap items-center justify-between gap-3 shrink-0',
              footerClassName
            )}
          >
            {footer}
          </div>
        )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
