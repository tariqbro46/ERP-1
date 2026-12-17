import { resolveCompanyLegalIdentity } from '../constants/appIdentity';
import { ensureDate } from '../lib/utils';
import { formatDate } from '../utils/dateUtils';
import { printVoucherToPDF } from '../utils/pdfExportService';
import {
  resolveCurrencyDisplaySymbol,
  type VoucherExportLookups
} from '../utils/printUtils';

export interface UnifiedVoucherPdfHandle {
  save: (fileName?: string) => Promise<void>;
}

const formatShareDate = (value: any, dateFormat?: string): string => {
  if (!value) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? formatDate(trimmed, dateFormat || 'DD-MM-YYYY') : '';
  }
  const parsed = ensureDate(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return formatDate(parsed.toISOString(), dateFormat || 'DD-MM-YYYY');
};

export const pdfService = {
  downloadVoucherPDF: (
    voucher: any,
    settings: any = {},
    company?: any,
    lookups?: VoucherExportLookups,
    fileName?: string
  ): Promise<void> => {
    return printVoucherToPDF(voucher, settings, company, lookups, fileName);
  },

  /**
   * Returns a save-compatible handle backed by the single unified HTML-to-PDF renderer
   * so Bangla glyphs, currency symbols (৳), and A4 layout match Print 1-to-1.
   */
  generateVoucherPDF: (
    voucher: any,
    settings: any = {},
    company?: any,
    lookups?: VoucherExportLookups
  ): UnifiedVoucherPdfHandle => {
    return {
      save: (fileName?: string) =>
        printVoucherToPDF(voucher, settings, company, lookups, fileName)
    };
  },

  shareViaWhatsApp: (voucher: any, settings: any = {}, company?: any) => {
    const vType = voucher?.v_type as keyof typeof settings.whatsappTemplates;
    let message = settings?.whatsappTemplates?.[vType] || settings?.whatsappTemplates?.Sales || '';
    const safeTotal = Number(voucher?.total_amount) || 0;
    const curr = resolveCurrencyDisplaySymbol(
      settings?.baseCurrencySymbol || voucher?.currency,
      settings
    );
    const legal = resolveCompanyLegalIdentity(settings, company);
    const companyName = legal.companyName || settings?.companyName || '';
    const vNo = voucher?.v_no || voucher?.reference_no || voucher?.ref_no || '';
    const formattedDate = formatShareDate(voucher?.v_date || voucher?.date, settings?.dateFormat);

    message = String(message)
      .replace(/{{companyName}}/g, companyName)
      .replace(/{{voucherNo}}/g, String(vNo))
      .replace(/{{date}}/g, formattedDate)
      .replace(/{{currency}}/g, curr)
      .replace(/{{totalAmount}}/g, safeTotal.toLocaleString())
      .replace(/{{narration}}/g, String(voucher?.narration || ''))
      .replace(/{{vType}}/g, String(voucher?.v_type || ''));

    const url = `https://wa.me/?text=${encodeURIComponent(message)}`;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  },

  shareViaEmail: (voucher: any, settings: any = {}, company?: any) => {
    const safeTotal = Number(voucher?.total_amount) || 0;
    const curr = resolveCurrencyDisplaySymbol(
      settings?.baseCurrencySymbol || voucher?.currency,
      settings
    );
    const legal = resolveCompanyLegalIdentity(settings, company);
    const companyName = legal.companyName || settings?.companyName || '';
    const vType = voucher?.v_type || 'Voucher';
    const vNo = voucher?.v_no || voucher?.reference_no || voucher?.ref_no || '';
    const formattedDate = formatShareDate(voucher?.v_date || voucher?.date, settings?.dateFormat);
    const subject = `${vType} Voucher${vNo ? ` - ${vNo}` : ''}`;
    const body = `${companyName}\n\n${vType} Voucher Details:\nNo: ${vNo}\nDate: ${formattedDate}\nAmount: ${curr} ${safeTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\n\nRegards,\n${companyName}`;
    const url = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = url;
  }
};
