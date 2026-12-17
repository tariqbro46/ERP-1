import React, { useEffect, useRef, useState, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Eye,
  Pencil,
  Printer,
  Download,
  Copy,
  Hash,
  MessageCircle,
  Mail,
  Trash2,
  Loader2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotification } from '../contexts/NotificationContext';
import { normalizeVoucherForExport, printUtils, resolveLedgerStreetAddress, type VoucherExportLookups } from '../utils/printUtils';
import { pdfExportService } from '../utils/pdfExportService';
import { pdfService } from '../services/pdfService';
import { erpService } from '../services/erpService';
import { formatNumber, formatVoucherNo, cn } from '../lib/utils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { EnterpriseModal } from './ui/EnterpriseModal';

export interface ContextMenuItem {
  id: string;
  label: string;
  sublabel?: string;
  icon: React.ReactNode;
  onClick: () => void;
  variant?: 'default' | 'danger' | 'primary';
  shortcut?: string;
  disabled?: boolean;
  divider?: boolean;
}

export interface TableContextMenuProps {
  isOpen: boolean;
  position: { x: number; y: number } | null;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  badge?: string;
  badgeColor?: string;
  items: ContextMenuItem[];
}

export function TableContextMenu({
  isOpen,
  position,
  onClose,
  title,
  subtitle,
  badge,
  badgeColor = 'bg-primary/10 text-primary border-primary/20',
  items,
}: TableContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useLayoutEffect(() => {
    if (!isOpen || !position) return;

    const computePosition = () => {
      const menu = menuRef.current;
      const width = menu?.offsetWidth || 236;
      const height = menu?.offsetHeight || 300;

      const pad = 12;
      const maxX = window.innerWidth - width - pad;
      const maxY = window.innerHeight - height - pad;

      const x = Math.max(pad, Math.min(position.x, maxX));
      const y = Math.max(pad, Math.min(position.y, maxY));

      setCoords({ x, y });
    };

    computePosition();
    const timer = setTimeout(computePosition, 10);
    return () => clearTimeout(timer);
  }, [isOpen, position]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    const handleScroll = (e: Event) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !position) return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      style={{
        position: 'fixed',
        left: `${coords.x}px`,
        top: `${coords.y}px`,
        zIndex: 9999,
      }}
      className="bg-card border border-border shadow-[var(--shadow-modal)] rounded-xl py-1 min-w-[232px] max-w-[290px] text-xs font-sans text-card-foreground animate-in fade-in zoom-in-95 duration-100 select-none ring-1 ring-black/5 dark:ring-white/5"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {(title || badge) && (
        <div className="px-3 py-2 border-b border-border flex flex-col gap-0.5 bg-muted/40 rounded-t-xl">
          <div className="flex items-center justify-between gap-2">
            {badge && (
              <span className={cn('text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border shrink-0', badgeColor)}>
                {badge}
              </span>
            )}
            {title && (
              <span className="font-semibold text-foreground truncate flex-1 text-right text-[11px] font-mono tabular-nums">
                {title}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-[10px] text-muted-foreground truncate font-mono tabular-nums">
              {subtitle}
            </p>
          )}
        </div>
      )}

      <div className="py-1">
        {items.map((item, idx) => {
          if (item.divider) {
            return <div key={`div-${idx}`} className="my-1 border-t border-border/60" />;
          }

          const isDanger = item.variant === 'danger';
          const isPrimary = item.variant === 'primary';

          return (
            <button
              key={item.id || idx}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                onClose();
                item.onClick();
              }}
              className={cn(
                'w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-3 text-xs transition-colors rounded-lg mx-auto max-w-[calc(100%-8px)] cursor-pointer group',
                isDanger
                  ? 'text-rose-600 hover:bg-rose-500/10 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300'
                  : isPrimary
                  ? 'text-primary font-medium hover:bg-primary/10'
                  : 'text-foreground hover:bg-muted/80 hover:text-foreground',
                item.disabled && 'opacity-50 cursor-not-allowed pointer-events-none'
              )}
            >
              <div className="flex items-center gap-2.5 truncate">
                <span
                  className={cn(
                    'w-4 h-4 flex items-center justify-center shrink-0',
                    isDanger
                      ? 'text-rose-500'
                      : isPrimary
                      ? 'text-primary'
                      : 'text-muted-foreground group-hover:text-foreground'
                  )}
                >
                  {item.icon}
                </span>
                <span className="truncate font-medium">{item.label}</span>
              </div>
              {item.shortcut && (
                <span className="text-[9px] font-mono text-muted-foreground/80 shrink-0 uppercase px-1.5 py-0.5 bg-muted/60 rounded border border-border/60">
                  {item.shortcut}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>,
    document.body
  );
}

export interface VoucherContextMenuProps {
  isOpen: boolean;
  position: { x: number; y: number } | null;
  onClose: () => void;
  voucher: any;
  particulars?: string;
  amount?: number;
  date?: string;
  onDeleted?: () => void;
  onRefresh?: () => void;
}

interface PendingDeleteVoucher {
  id: string;
  vType: string;
  vNo: string;
  particulars: string;
  amount: number;
  date: string;
}

export function VoucherContextMenu({
  isOpen,
  position,
  onClose,
  voucher,
  particulars,
  amount,
  date,
  onDeleted,
  onRefresh,
}: VoucherContextMenuProps) {
  const navigate = useNavigate();
  const settings = useSettings();
  const { user, company, hasPermission } = useAuth();
  const { t } = useLanguage();
  const curr = settings.baseCurrencySymbol || voucher?.currency || '৳';
  const { showNotification } = useNotification();
  const [isProcessing, setIsProcessing] = useState(false);
  const [pendingDeleteVoucher, setPendingDeleteVoucher] = useState<PendingDeleteVoucher | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  if (!voucher && !pendingDeleteVoucher) return null;

  const voucherId = voucher?.id || voucher?.v_id;
  const vType = voucher?.v_type || voucher?.vouchers?.v_type || 'Voucher';
  const vNo = formatVoucherNo(
    voucher?.v_no || voucher?.vouchers?.v_no || voucher?.reference_no || voucher?.vouchers?.reference_no || voucher?.ref_no
  );
  const serialNo =
    voucher?.serial_no || voucher?.auto_serial_no || voucher?.vouchers?.serial_no || voucher?.vouchers?.auto_serial_no || '';
  const resolvedDate = date || voucher?.v_date || voucher?.vouchers?.v_date || voucher?.date || '';
  const resolvedParticulars =
    particulars || voucher?.party_name || voucher?.party_ledger_name || voucher?.particulars || t('ctxMenu.defaultParticulars');
  const resolvedAmount =
    amount !== undefined ? amount : voucher?.total_amount ?? (voucher?.debit || voucher?.credit || 0);

  const canEdit = hasPermission('acc_vouchers_alter');
  const canDelete = hasPermission('acc_vouchers_delete');

  const getFullVoucher = async () => {
    if (!voucher) return null;
    const inventoryVoucherTypes = new Set([
      'sales',
      'purchase',
      'stock journal',
      'delivery note',
      'receipt note',
      'physical stock',
      'credit note',
      'debit note',
      'sales return',
      'purchase return',
      'rejection in',
      'rejection out',
      'material in',
      'material out',
      'stock transfer',
    ]);
    const normalizedType = String(voucher.v_type || voucher.vouchers?.v_type || '').trim().toLowerCase();
    const requiresInventory = inventoryVoucherTypes.has(normalizedType);
    const requiresEntries = normalizedType !== 'physical stock' && normalizedType !== 'stock journal';
    const hasEntries =
      (Array.isArray(voucher.entries) && voucher.entries.length > 0) ||
      (Array.isArray(voucher.voucher_entries) && voucher.voucher_entries.length > 0);
    const hasInventory =
      (Array.isArray(voucher.inventory) && voucher.inventory.length > 0) ||
      (Array.isArray(voucher.inventory_entries) && voucher.inventory_entries.length > 0) ||
      (Array.isArray(voucher.items) && voucher.items.length > 0);

    const normalizeVoucher = async (v: any) => {
      if (!v) return v;
      const enriched = { ...v };
      if (!enriched.party_ledger_name && !enriched.party_name && !enriched.particulars && particulars) {
        enriched.particulars = particulars;
      }

      let ledgers = user?.companyId
        ? erpService.getCachedCollectionSnapshot('ledgers', user.companyId) || undefined
        : undefined;
      if (user?.companyId && !ledgers && (!enriched.party_address || !enriched.party_ledger_name)) {
        try {
          ledgers = (await erpService.getLedgers(user.companyId)) || undefined;
        } catch (err) {
          console.warn('Could not load ledgers for voucher export:', err);
        }
      }

      const lookups: VoucherExportLookups | undefined = user?.companyId
        ? {
            ledgers,
            items: erpService.getCachedCollectionSnapshot('items', user.companyId) || undefined,
            godowns: erpService.getCachedCollectionSnapshot('godowns', user.companyId) || undefined,
            units: erpService.getCachedCollectionSnapshot('units', user.companyId) || undefined,
            users: erpService.getCachedCollectionSnapshot('users', user.companyId) || undefined,
          }
        : undefined;
      if ((!enriched.party_address || !enriched.party_phone) && Array.isArray(lookups?.ledgers)) {
        const pId =
          enriched.party_ledger_id ||
          enriched.partyId ||
          enriched.party_id ||
          enriched.client_id ||
          enriched.customer_id ||
          enriched.supplier_id;
        const pName = String(enriched.party_ledger_name || enriched.party_name || enriched.ledger_name || '')
          .trim()
          .toLowerCase();
        const matched = lookups.ledgers.find(
          (l: any) =>
            (pId && l.id === pId) ||
            (pName && String(l.name || '').trim().toLowerCase() === pName)
        );
        if (matched) {
          const resolvedAddr = resolveLedgerStreetAddress(matched);
          if (!enriched.party_address && resolvedAddr) enriched.party_address = resolvedAddr;
          if (!enriched.party_phone && (matched.primary_mobile || matched.contact_phone || matched.phone)) {
            enriched.party_phone = matched.primary_mobile || matched.contact_phone || matched.phone;
          }
        }
      }
      return normalizeVoucherForExport(enriched, curr, lookups);
    };

    if ((!requiresEntries || hasEntries) && (!requiresInventory || hasInventory)) {
      return await normalizeVoucher(voucher);
    }
    try {
      if (voucherId) {
        const full = await erpService.getVoucherById(voucherId);
        if (full) return await normalizeVoucher(full);
      }
    } catch (e) {
      console.warn('Could not fetch full voucher details:', e);
    }
    return await normalizeVoucher(voucher.vouchers || voucher);
  };

  const handlePrint = async () => {
    setIsProcessing(true);
    try {
      const full = await getFullVoucher();
      if (full) {
        printUtils.printVoucher(full, settings, company);
        showNotification(t('ctxMenu.printOpening'), 'success');
      }
    } catch (e) {
      console.error('Failed to print voucher:', e);
      showNotification(t('ctxMenu.printFailed'), 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadPDF = async () => {
    setIsProcessing(true);
    try {
      const full = await getFullVoucher();
      if (full) {
        await pdfExportService.printVoucherToPDF(full, settings, company);
        showNotification(t('ctxMenu.pdfDownloading'), 'success');
      }
    } catch (e) {
      console.error('Failed to download PDF:', e);
      showNotification(t('ctxMenu.pdfFailed'), 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopyDetails = () => {
    const formatted = [
      `[${vType}] ${vNo !== '-' ? vNo : ''}`,
      resolvedDate ? `${t('ctxMenu.copyFieldDate')}: ${formatReportDate(resolvedDate, settings.dateFormat)}` : '',
      `${t('ctxMenu.particularsLabel')}: ${resolvedParticulars}`,
      `${t('ctxMenu.amountLabel')}: ${curr} ${formatNumber(resolvedAmount)}`,
      serialNo ? `${t('ctxMenu.copyFieldSerial')}: ${serialNo}` : '',
      voucher?.narration ? `${t('ctxMenu.copyFieldNarration')}: ${voucher.narration}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (navigator.clipboard) {
      navigator.clipboard.writeText(formatted);
      showNotification(t('ctxMenu.detailsCopied'), 'success');
    }
  };

  const handleCopyVoucherNo = () => {
    const textToCopy = vNo !== '-' ? vNo : serialNo;
    if (textToCopy && navigator.clipboard) {
      navigator.clipboard.writeText(textToCopy);
      showNotification(t('ctxMenu.copiedValue').replace('{value}', textToCopy), 'success');
    }
  };

  const handleShareWhatsApp = async () => {
    try {
      const full = await getFullVoucher();
      if (full) {
        pdfService.shareViaWhatsApp(full, settings, company);
        showNotification(t('ctxMenu.whatsappOpening'), 'success');
      }
    } catch (e) {
      showNotification(t('ctxMenu.whatsappFailed'), 'error');
    }
  };

  const handleShareEmail = async () => {
    try {
      const full = await getFullVoucher();
      if (full) {
        pdfService.shareViaEmail(full, settings, company);
        showNotification(t('ctxMenu.emailOpening'), 'success');
      }
    } catch (e) {
      showNotification(t('ctxMenu.emailFailed'), 'error');
    }
  };

  const requestDelete = () => {
    if (!voucherId) return;
    setPendingDeleteVoucher({
      id: voucherId,
      vType,
      vNo,
      particulars: resolvedParticulars,
      amount: resolvedAmount,
      date: resolvedDate,
    });
  };

  const confirmDeleteVoucher = async () => {
    if (!pendingDeleteVoucher) return;
    setIsDeleting(true);
    try {
      await erpService.deleteVoucher(pendingDeleteVoucher.id);
      showNotification(t('ctxMenu.deleteSuccess'), 'success');
      setPendingDeleteVoucher(null);
      if (onDeleted) onDeleted();
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error('Error deleting voucher:', err);
      showNotification(t('ctxMenu.deleteFailed'), 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const items: ContextMenuItem[] = [
    {
      id: 'view',
      label: t('ctxMenu.viewDetails'),
      icon: <Eye className="w-4 h-4" />,
      onClick: () => {
        if (voucherId) navigate(`/vouchers/view/${voucherId}`);
      },
    },
    {
      id: 'edit',
      label: t('ctxMenu.editVoucher'),
      icon: <Pencil className="w-4 h-4" />,
      disabled: !canEdit,
      onClick: () => {
        if (voucherId) navigate(`/vouchers/edit/${voucherId}`);
      },
    },
    {
      id: 'print',
      label: t('ctxMenu.printVoucher'),
      icon: isProcessing ? <Loader2 className="w-4 h-4 animate-spin text-primary" /> : <Printer className="w-4 h-4" />,
      onClick: handlePrint,
    },
    {
      id: 'pdf',
      label: t('ctxMenu.downloadPdf'),
      icon: <Download className="w-4 h-4" />,
      onClick: handleDownloadPDF,
    },
    {
      id: 'div-1',
      label: '',
      icon: null,
      onClick: () => {},
      divider: true,
    },
    {
      id: 'copy-details',
      label: t('ctxMenu.copyDetails'),
      icon: <Copy className="w-4 h-4" />,
      onClick: handleCopyDetails,
    },
    {
      id: 'copy-vno',
      label: t('ctxMenu.copyVoucherNo'),
      icon: <Hash className="w-4 h-4" />,
      disabled: vNo === '-' && !serialNo,
      onClick: handleCopyVoucherNo,
    },
    {
      id: 'div-2',
      label: '',
      icon: null,
      onClick: () => {},
      divider: true,
    },
    {
      id: 'share-whatsapp',
      label: t('ctxMenu.shareWhatsapp'),
      icon: <MessageCircle className="w-4 h-4 text-emerald-500" />,
      onClick: handleShareWhatsApp,
    },
    {
      id: 'share-email',
      label: t('ctxMenu.shareEmail'),
      icon: <Mail className="w-4 h-4 text-blue-500" />,
      onClick: handleShareEmail,
    },
  ];

  if (canDelete) {
    items.push(
      {
        id: 'div-delete',
        label: '',
        icon: null,
        onClick: () => {},
        divider: true,
      },
      {
        id: 'delete',
        label: t('ctxMenu.deleteVoucher'),
        icon: <Trash2 className="w-4 h-4 text-rose-500" />,
        variant: 'danger',
        onClick: requestDelete,
      }
    );
  }

  let badgeColor = 'bg-primary/10 text-primary border-primary/20';
  if (vType === 'Sales') badgeColor = 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20';
  else if (vType === 'Purchase') badgeColor = 'bg-blue-500/10 text-blue-600 border-blue-500/20';
  else if (vType === 'Payment') badgeColor = 'bg-amber-500/10 text-amber-600 border-amber-500/20';
  else if (vType === 'Receipt') badgeColor = 'bg-teal-500/10 text-teal-600 border-teal-500/20';
  else if (vType === 'Journal') badgeColor = 'bg-purple-500/10 text-purple-600 border-purple-500/20';

  const subtitle = [
    resolvedDate ? formatReportDate(resolvedDate, settings.dateFormat) : '',
    `${curr} ${formatNumber(resolvedAmount)}`,
  ]
    .filter(Boolean)
    .join(' • ');

  return (
    <>
      {voucher && (
        <TableContextMenu
          isOpen={isOpen}
          position={position}
          onClose={onClose}
          title={vNo !== '-' ? vNo : serialNo || vType}
          subtitle={subtitle}
          badge={vType}
          badgeColor={badgeColor}
          items={items}
        />
      )}

      <EnterpriseModal
        isOpen={Boolean(pendingDeleteVoucher)}
        onClose={() => {
          if (!isDeleting) setPendingDeleteVoucher(null);
        }}
        title={t('ctxMenu.deleteConfirmTitle')}
        subtitle={
          pendingDeleteVoucher
            ? `${pendingDeleteVoucher.vType}${pendingDeleteVoucher.vNo !== '-' ? ` #${pendingDeleteVoucher.vNo}` : ''}`
            : undefined
        }
        icon={<Trash2 className="w-5 h-5 text-rose-500" />}
        size="md"
        className="max-w-md"
        closeOnEsc={!isDeleting}
        closeOnBackdropClick={!isDeleting}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setPendingDeleteVoucher(null)}
              className="px-4 py-2 text-xs font-semibold border border-border rounded-lg text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={confirmDeleteVoucher}
              className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('ctxMenu.confirmDeleteBtn')}</span>
            </button>
          </div>
        }
      >
        {pendingDeleteVoucher && (
          <div className="space-y-3 text-sm">
            <p className="text-foreground leading-relaxed">
              {t('ctxMenu.deleteConfirmBody')
                .replace('{vType}', pendingDeleteVoucher.vType)
                .replace('{vNo}', pendingDeleteVoucher.vNo !== '-' ? `#${pendingDeleteVoucher.vNo}` : '')}
            </p>
            <div className="p-3 rounded-lg bg-muted/40 border border-border text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{t('ctxMenu.particularsLabel')}</span>
                <span className="font-semibold text-foreground truncate max-w-[230px]">
                  {pendingDeleteVoucher.particulars}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{t('ctxMenu.amountLabel')}</span>
                <span className="font-mono font-bold text-foreground tabular-nums">
                  {curr} {formatNumber(pendingDeleteVoucher.amount)}
                </span>
              </div>
            </div>
          </div>
        )}
      </EnterpriseModal>
    </>
  );
}

