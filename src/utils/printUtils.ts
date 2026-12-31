import {
  DEFAULT_APP_BRANDING,
  escapeHtml,
  resolveCompanyLegalIdentity,
  sanitizeAssetUrl
} from '../constants/appIdentity';
import { ensureDate } from '../lib/utils';
import { formatDate } from './dateUtils';

export const PRINT_GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700;800&family=Hind+Siliguri:wght@400;500;600;700&family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap';

export const PRINT_FONTS_LINK_TAG = `<link rel="stylesheet" href="${PRINT_GOOGLE_FONTS_URL}" />`;

export const DEFAULT_PRINT_FOOTER = 'Thanks For your Business';

export const resolvePrintFooterText = (settings?: any, legal?: any): string => {
  if (settings?.showPrintFooter === false) return '';
  const configured = String(legal?.printFooter ?? settings?.printFooter ?? '').trim();
  if (!configured || /^thank(?:s|\s+you)\s+for\s+your\s+business[.!]*$/i.test(configured)) {
    return DEFAULT_PRINT_FOOTER;
  }
  return configured;
};

export const ensurePrintFontsInHtml = (html: string): string => {
  if (!html) return html;
  if (html.includes('Hind+Siliguri') || html.includes('Noto+Sans+Bengali')) return html;
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `  ${PRINT_FONTS_LINK_TAG}\n</head>`);
  }
  return `${PRINT_FONTS_LINK_TAG}${html}`;
};

const formatPrintDate = (value: any, dateFormat?: string): string => {
  if (!value) return '—';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '—';
    return formatDate(trimmed, dateFormat || 'DD-MM-YYYY');
  }
  const parsed = ensureDate(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return formatDate(parsed.toISOString(), dateFormat || 'DD-MM-YYYY');
};

const formatPrintedTimestamp = (settings?: any): string => {
  const now = new Date();
  const datePart = formatDate(now.toISOString(), settings?.dateFormat || 'DD-MM-YYYY');
  const timePart = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${datePart} ${timePart}`.trim();
};

const getSignatureHtml = (settings: any = {}) => {
  const show1 = settings?.showSignature1 !== false;
  const show2 = settings?.showSignature2 !== false;
  const show3 = settings?.showSignature3 !== false;
  if (!show1 && !show2 && !show3) return '';

  const alignment = settings?.signatureAlignment || 'spread';
  const justifyMap: Record<string, string> = {
    spread: 'space-between',
    left: 'flex-start',
    center: 'center',
    right: 'flex-end'
  };

  const gap = alignment === 'spread' ? '0' : '40px';

  return `
    <div class="footer-signatures" style="display: flex; justify-content: ${justifyMap[alignment] || 'space-between'}; gap: ${gap}; margin-top: 48px; page-break-inside: avoid; break-inside: avoid;">
      ${show1 ? `<div class="signature">${escapeHtml(settings?.printSignature1 || 'Prepared By')}</div>` : ''}
      ${show2 ? `<div class="signature">${escapeHtml(settings?.printSignature2 || 'Authorized Signatory')}</div>` : ''}
      ${show3 ? `<div class="signature">${escapeHtml(settings?.printSignature3 || "Receiver's Signature")}</div>` : ''}
    </div>
  `;
};

export const executePrint = (html: string) => {
  const isLandscape = /@page[\s\S]*?size\s*:[^;}]*landscape/i.test(String(html || ''));
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-modals allow-same-origin');
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '0';
  iframe.style.width = isLandscape ? '1123px' : '794px';
  iframe.style.height = isLandscape ? '794px' : '1123px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.zIndex = '-999';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!doc) {
    if (document.body.contains(iframe)) {
      document.body.removeChild(iframe);
    }
    return;
  }

  doc.open();
  doc.write(ensurePrintFontsInHtml(html));
  doc.close();

  let hasPrinted = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const doPrint = () => {
    if (hasPrinted) return;
    hasPrinted = true;
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (err) {
      console.warn('Iframe print error, falling back to window print', err);
      window.print();
    }
    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
    }, 2500);
  };

  const images = Array.from(doc.getElementsByTagName('img'));
  const pendingImages = images.map(img =>
    img.complete
      ? Promise.resolve()
      : new Promise<void>(resolve => {
          const done = () => {
            img.onload = null;
            img.onerror = null;
            resolve();
          };
          img.onload = done;
          img.onerror = done;
        })
  );

  const fontsReady = doc.fonts?.ready
    ? Promise.race([
        doc.fonts.ready.catch(() => undefined),
        new Promise<void>(resolve => setTimeout(resolve, 1200))
      ])
    : Promise.resolve();

  fallbackTimer = setTimeout(doPrint, images.length > 0 ? 2500 : 1200);

  Promise.all([fontsReady, ...pendingImages]).then(() => {
    if (hasPrinted) return;
    setTimeout(doPrint, images.length > 0 ? 120 : 80);
  });
};

const getHeaderHtml = (settings: any, title: string, subtitle?: string, company?: any) => {
  const legal = resolveCompanyLegalIdentity(settings, company);
  const safeLogoUrl = sanitizeAssetUrl(legal.companyLogo || '');
  const logoHtml = safeLogoUrl ? `
    <div class="logo-container" style="width: 72px; height: 72px; margin-right: 18px; flex-shrink: 0;">
      <img src="${escapeHtml(safeLogoUrl)}" style="width: 100%; height: 100%; object-fit: contain;" referrerPolicy="no-referrer" />
    </div>
  ` : '';
  const logoSpacerHtml = safeLogoUrl
    ? `<div class="logo-spacer" aria-hidden="true" style="width: 72px; height: 72px; margin-left: 18px; flex-shrink: 0;"></div>`
    : '';

  const contactParts: string[] = [];
  if (settings?.showPrintPhone !== false && legal.printPhone) contactParts.push(`Phone: ${escapeHtml(legal.printPhone)}`);
  if (settings?.showPrintEmail !== false && legal.printEmail) contactParts.push(`Email: ${escapeHtml(legal.printEmail)}`);
  if (settings?.showPrintWebsite !== false && legal.printWebsite) contactParts.push(`Web: ${escapeHtml(legal.printWebsite)}`);

  return `
    <div class="header" style="position: relative; display: flex; align-items: center; justify-content: center; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 16px; text-align: left;">
      ${logoHtml}
      <div style="flex: 1; text-align: center;">
        ${legal.companyName ? `<div class="company-name">${escapeHtml(legal.companyName)}</div>` : ''}
        ${legal.companyAddress ? `<div class="company-info" style="white-space: pre-line;">${escapeHtml(legal.companyAddress)}</div>` : ''}
        ${legal.vatBinTin ? `<div class="company-info">VAT/BIN/TIN: ${escapeHtml(legal.vatBinTin)}</div>` : ''}
        ${contactParts.length > 0 ? `<div class="company-info">${contactParts.join(' | ')}</div>` : ''}
        ${settings?.showPrintHeader !== false && legal.printHeader ? `<div class="print-header">${escapeHtml(legal.printHeader)}</div>` : ''}
        <div class="report-title">${escapeHtml(String(title || '').toUpperCase())}</div>
        ${subtitle ? `<div style="font-size: 11px; margin-top: 4px; font-weight: 600;">${escapeHtml(subtitle)}</div>` : ''}
      </div>
      ${logoSpacerHtml}
    </div>
  `;
};

export function resolveCurrencyDisplaySymbol(raw?: string, settings?: any): string {
  const candidate = String(raw || settings?.baseCurrencySymbol || '৳').trim();
  const normalizedUpper = candidate.toUpperCase().replace(/\.+$/, '').trim();
  if (
    !candidate ||
    candidate === '৳' ||
    normalizedUpper === 'BDT' ||
    normalizedUpper === 'TAKA' ||
    normalizedUpper === 'TK'
  ) {
    return '৳';
  }
  if (candidate === '$' || normalizedUpper === 'USD') return '$';
  if (candidate === '€' || normalizedUpper === 'EUR') return '€';
  if (candidate === '£' || normalizedUpper === 'GBP') return '£';
  if (candidate === '₹' || normalizedUpper === 'INR') return '₹';
  return candidate;
}

function resolveCurrencyNames(currencyInput: string = '৳'): { major: string; minor: string; useSouthAsianGrouping: boolean } {
  const raw = String(currencyInput || '৳').trim();
  const upper = raw.toUpperCase();
  if (!raw || raw === '৳' || upper === 'BDT' || upper === 'TAKA' || upper === 'TK') {
    return { major: 'Taka', minor: 'Paisa', useSouthAsianGrouping: true };
  }
  if (raw === '₹' || upper === 'INR') {
    return { major: 'Rupees', minor: 'Paise', useSouthAsianGrouping: true };
  }
  if (raw === '$' || upper === 'USD') {
    return { major: 'Dollars', minor: 'Cents', useSouthAsianGrouping: false };
  }
  if (raw === '€' || upper === 'EUR') {
    return { major: 'Euros', minor: 'Cents', useSouthAsianGrouping: false };
  }
  if (raw === '£' || upper === 'GBP') {
    return { major: 'Pounds', minor: 'Pence', useSouthAsianGrouping: false };
  }
  return { major: upper, minor: 'Cents', useSouthAsianGrouping: false };
}

export function convertNumberToWords(num: number, currencyInput: string = '৳'): string {
  const numericVal = Number(num) || 0;
  const { major, minor, useSouthAsianGrouping } = resolveCurrencyNames(currencyInput);
  if (numericVal === 0) return `Zero ${major} Only`;
  
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  
  const convertLessThanOneThousand = (n: number): string => {
    if (n === 0) return '';
    let str = '';
    if (n >= 100) {
      str += ones[Math.floor(n / 100)] + ' Hundred ';
      n %= 100;
    }
    if (n >= 20) {
      str += tens[Math.floor(n / 10)] + ' ';
      n %= 10;
    }
    if (n > 0) {
      str += ones[n] + ' ';
    }
    return str.trim();
  };

  const convertSouthAsian = (n: number): string => {
    if (n === 0) return '';
    let result = '';
    if (n >= 10000000) {
      result += convertSouthAsian(Math.floor(n / 10000000)) + ' Crore ';
      n %= 10000000;
    }
    if (n >= 100000) {
      result += convertLessThanOneThousand(Math.floor(n / 100000)) + ' Lakh ';
      n %= 100000;
    }
    if (n >= 1000) {
      result += convertLessThanOneThousand(Math.floor(n / 1000)) + ' Thousand ';
      n %= 1000;
    }
    if (n > 0) {
      result += convertLessThanOneThousand(n) + ' ';
    }
    return result.trim();
  };

  const convertInternational = (n: number): string => {
    if (n === 0) return '';
    let result = '';
    if (n >= 1000000000) {
      result += convertInternational(Math.floor(n / 1000000000)) + ' Billion ';
      n %= 1000000000;
    }
    if (n >= 1000000) {
      result += convertLessThanOneThousand(Math.floor(n / 1000000)) + ' Million ';
      n %= 1000000;
    }
    if (n >= 1000) {
      result += convertLessThanOneThousand(Math.floor(n / 1000)) + ' Thousand ';
      n %= 1000;
    }
    if (n > 0) {
      result += convertLessThanOneThousand(n) + ' ';
    }
    return result.trim();
  };

  const absNum = Math.abs(numericVal);
  const roundedStr = absNum.toFixed(2);
  const [intStr, decStr] = roundedStr.split('.');
  const integerPart = parseInt(intStr, 10) || 0;
  const decimalPart = parseInt(decStr || '0', 10) || 0;
  
  const converter = useSouthAsianGrouping ? convertSouthAsian : convertInternational;
  let words = integerPart > 0 ? `${converter(integerPart)} ${major}` : `Zero ${major}`;
  if (decimalPart > 0) {
    words += ' and ' + convertLessThanOneThousand(decimalPart) + ' ' + minor;
  }
  words += ' Only';
  return words.replace(/\s+/g, ' ').trim();
}

export function formatPrintedQuantity(qty: number, unit: string = ''): string {
  const safeQty = Number(qty) || 0;
  const normUnit = (unit || '').toLowerCase();
  if (normUnit === 'pcs' || normUnit === 'pc' || normUnit === 'nos') {
    return Math.round(safeQty).toString();
  }
  return Number(safeQty.toFixed(2)).toString();
}

export function formatPrintedAmount(amt: number): string {
  const safeAmt = Number(amt) || 0;
  return safeAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export interface VoucherExportLookups {
  ledgers?: any[];
  items?: any[];
  godowns?: any[];
  units?: any[];
  users?: any[];
}

const INVENTORY_VOUCHER_TYPE_SET = new Set([
  'sales',
  'purchase',
  'credit note',
  'debit note',
  'delivery note',
  'receipt note',
  'sales return',
  'purchase return',
  'rejection in',
  'rejection out',
  'material in',
  'material out',
  'stock transfer'
]);

const toIdMap = (list?: any[], idField: string = 'id'): Map<string, any> => {
  const map = new Map<string, any>();
  if (!Array.isArray(list)) return map;
  for (const row of list) {
    const key = String(row?.[idField] ?? '').trim();
    if (key) map.set(key, row);
  }
  return map;
};

export const cleanAddressField = (val: any): string => {
  const s = String(val ?? '').trim();
  const lower = s.toLowerCase();
  if (
    !s ||
    s === '—' ||
    s === '-' ||
    s === '–' ||
    lower === 'n/a' ||
    lower === 'null' ||
    lower === 'undefined'
  ) {
    return '';
  }
  return s;
};

const cleanMetaValue = (val: any): string => {
  const s = String(val ?? '').trim();
  const lower = s.toLowerCase();
  if (
    !s ||
    s === '0' ||
    s === '—' ||
    s === '-' ||
    s === '–' ||
    lower === 'n/a' ||
    lower === 'null' ||
    lower === 'undefined'
  ) {
    return '';
  }
  return s;
};

function renderColgroupHtml(widths: string[]): string {
  return `<colgroup>${widths.map(w => `<col style="width: ${w};" />`).join('')}</colgroup>`;
}

function clampMetaOneLine(val: string, fullSpan: boolean = false): string {
  const s = String(val ?? '').trim();
  if (!s) return '—';
  const maxChars = fullSpan ? 54 : 24;
  return s.length > maxChars ? `${s.slice(0, maxChars - 1).trimEnd()}…` : s;
}

function renderFillTableCardHtml(
  colWidths: string[],
  headerHtml: string,
  bodyRowsHtml: string,
  totalRowHtml: string,
  extraWrapClass: string = ''
): string {
  return `
    <div class="tp-table-fill-zone${extraWrapClass ? ` ${extraWrapClass}` : ''}">
      <table class="data-table tp-grid-table tp-inner-items-table">
        ${renderColgroupHtml(colWidths)}
        ${headerHtml}
        <tbody>${bodyRowsHtml}</tbody>
      </table>
      <div class="tp-table-fill-spacer" aria-hidden="true"></div>
      ${totalRowHtml ? `
        <table class="data-table tp-grid-table tp-inner-total-table">
          ${renderColgroupHtml(colWidths)}
          <tbody>${totalRowHtml}</tbody>
        </table>
      ` : ''}
    </div>
  `;
}

export const resolveLedgerStreetAddress = (ledger?: any): string => {
  if (!ledger) return '';
  // Never fall back to mailing_name; require a real street address before appending division/postal code.
  const street = cleanAddressField(ledger.address);
  if (!street) return '';
  const parts = [street];
  const lowerStreet = street.toLowerCase();
  const division = cleanAddressField(ledger.division);
  const postal = cleanAddressField(ledger.postal_code);
  if (division && !lowerStreet.includes(division.toLowerCase())) parts.push(division);
  if (postal && !lowerStreet.includes(postal.toLowerCase())) parts.push(postal);
  return parts.join(', ');
};

const mergePartyAddress = (rawAddress: string, ledgerAddress: string): string => {
  const cleanRaw = cleanAddressField(rawAddress);
  const cleanLedger = cleanAddressField(ledgerAddress);
  if (!cleanRaw) return cleanLedger;
  if (!cleanLedger) return cleanRaw;
  const rawLower = cleanRaw.toLowerCase();
  const ledgerLower = cleanLedger.toLowerCase();
  // If the stored voucher address is just the bare street prefix of the full ledger address, prefer the fuller address.
  if (ledgerLower.startsWith(rawLower) && cleanLedger.length > cleanRaw.length) {
    return cleanLedger;
  }
  return cleanRaw;
};

const formatOptionalPrintDate = (value: any, dateFormat?: string): string => {
  if (!value) return '';
  const formatted = formatPrintDate(value, dateFormat);
  return formatted === 'N/A' || formatted === '—' ? '' : formatted;
};

export function normalizeVoucherForExport(
  voucher: any,
  fallbackCurrency: string = '৳',
  lookups?: VoucherExportLookups
) {
  if (!voucher) return voucher;

  const ledgerMap = toIdMap(lookups?.ledgers);
  const itemMap = toIdMap(lookups?.items);
  const godownMap = toIdMap(lookups?.godowns);
  const unitMap = toIdMap(lookups?.units);
  const userMap = toIdMap(lookups?.users, 'uid');

  const vType = String(voucher.v_type || voucher.type || 'Voucher').trim() || 'Voucher';
  const vTypeLower = vType.toLowerCase();

  const rawEntries: any[] = Array.isArray(voucher.entries)
    ? voucher.entries
    : Array.isArray(voucher.voucher_entries)
      ? voucher.voucher_entries
      : [];

  const findLedgerByName = (name: string): any | undefined => {
    const target = String(name || '').trim().toLowerCase();
    if (!target || !Array.isArray(lookups?.ledgers)) return undefined;
    return lookups.ledgers.find(
      (l: any) => String(l?.name || '').trim().toLowerCase() === target
    );
  };

  const entries = rawEntries
    .map((e: any) => {
      const ledgerId = String(e?.ledger_id || e?.account_id || '').trim();
      const rawName = String(
        e?.ledger_name || e?.account_name || e?.particulars || ''
      ).trim();
      const matchedLedger =
        (ledgerId ? ledgerMap.get(ledgerId) : undefined) ||
        (rawName ? findLedgerByName(rawName) : undefined);
      const ledgerName = rawName || String(matchedLedger?.name || '').trim();
      const debit = Number(e?.debit) || (e?.type === 'Dr' ? Number(e?.amount) || 0 : 0);
      const credit = Number(e?.credit) || (e?.type === 'Cr' ? Number(e?.amount) || 0 : 0);
      const narration = String(e?.narration || e?.description || '').trim();
      const ledgerAddress = mergePartyAddress(
        cleanAddressField(e?.ledger_address || e?.address),
        resolveLedgerStreetAddress(matchedLedger)
      );
      const ledgerPhone = String(
        e?.ledger_phone ||
          e?.phone ||
          matchedLedger?.primary_mobile ||
          matchedLedger?.contact_phone ||
          matchedLedger?.phone ||
          ''
      ).trim();
      return {
        ...e,
        ledger_id: ledgerId || String(matchedLedger?.id || '').trim(),
        ledger_name: ledgerName,
        ledger_address: ledgerAddress,
        ledger_phone: ledgerPhone,
        debit,
        credit,
        narration
      };
    })
    .filter((e: any) => e.ledger_name || e.ledger_id || e.debit !== 0 || e.credit !== 0);

  const rawInventory: any[] = Array.isArray(voucher.inventory)
    ? voucher.inventory
    : Array.isArray(voucher.inventory_entries)
      ? voucher.inventory_entries
      : Array.isArray(voucher.items)
        ? voucher.items
        : [];

  const inventory = rawInventory
    .map((item: any) => {
      const itemId = String(item?.item_id || item?.product_id || '').trim();
      const matchedItem = itemId ? itemMap.get(itemId) : undefined;
      const itemName = String(
        item?.item_name || item?.name || item?.product_name || matchedItem?.name || ''
      ).trim();
      const godownId = String(item?.godown_id || item?.warehouse_id || '').trim();
      const matchedGodown = godownId ? godownMap.get(godownId) : undefined;
      const godownName = String(
        item?.godown_name || item?.location || item?.warehouse_name || matchedGodown?.name || ''
      ).trim();
      const qty = Number(item?.qty ?? item?.quantity ?? 0) || 0;
      const freeQty = Number(item?.free_qty ?? 0) || 0;
      const unitObj = matchedItem?.unit_id
        ? unitMap.get(String(matchedItem.unit_id).trim())
        : undefined;
      const unitFromMap = unitObj?.short_name || unitObj?.symbol || unitObj?.name || '';
      const unit = String(
        item?.unit || item?.unit_name || matchedItem?.unit_name || matchedItem?.unit || unitFromMap || ''
      ).trim();
      const rate = Number(item?.rate ?? item?.price ?? 0) || 0;
      const discPercent = Number(item?.disc_percent ?? item?.discount_percent ?? item?.discount ?? 0) || 0;
      const taxPercent = Number(item?.tax_percent ?? item?.tax_rate ?? item?.vat_rate ?? 0) || 0;
      const hasExplicitAmount =
        item?.amount !== undefined &&
        item?.amount !== null &&
        item?.amount !== '' &&
        Number.isFinite(Number(item?.amount));
      const amount = hasExplicitAmount ? Number(item.amount) : qty * rate;
      const batchNo = String(item?.batch_no || item?.batch || item?.lot_no || '').trim();
      const mfgDate = String(
        item?.mfg_date || item?.mfg_dt || item?.manufacturing_date || item?.mfd_date || ''
      ).trim();
      const expiryDate = String(item?.expiry_date || item?.exp_date || item?.expiry || '').trim();
      const partNo = String(item?.part_no || matchedItem?.part_no || '').trim();
      const entryType = String(item?.entry_type || '').trim();
      const mType = String(item?.m_type || item?.movement_type || '').trim();
      const description = String(item?.description || '').trim();
      return {
        ...item,
        item_id: itemId,
        item_name: itemName,
        godown_id: godownId,
        godown_name: godownName,
        qty,
        free_qty: freeQty,
        unit,
        rate,
        disc_percent: discPercent,
        tax_percent: taxPercent,
        amount,
        batch_no: batchNo,
        mfg_date: mfgDate,
        expiry_date: expiryDate,
        part_no: partNo,
        entry_type: entryType,
        m_type: mType,
        description
      };
    })
    .filter((i: any) => i.item_name || i.item_id || i.qty !== 0 || i.amount !== 0);

  const spLedgerId = String(voucher.sales_purchase_ledger_id || '').trim();
  const matchedSpLedger = spLedgerId ? ledgerMap.get(spLedgerId) : undefined;
  const salesPurchaseLedgerName = String(
    voucher.sales_purchase_ledger_name || matchedSpLedger?.name || ''
  ).trim();

  const genericPartyLabels = new Set([
    '',
    '—',
    '-',
    '–',
    'party',
    'unknown',
    'general',
    'n/a',
    'voucher',
    'multiple ledgers',
    vTypeLower,
    'sales',
    'sales invoice',
    'sales voucher',
    'sales account',
    'purchase',
    'purchase voucher',
    'purchase account',
    'payment',
    'receipt',
    'contra',
    'journal',
    'stock journal',
    'physical stock',
    'delivery note',
    'receipt note',
    'debit note',
    'credit note',
    'sales return',
    'purchase return'
  ]);
  const isGenericPartyLabel = (val: string) =>
    genericPartyLabels.has(String(val || '').trim().toLowerCase());

  let partyLedgerId = String(
    voucher.party_ledger_id ||
      voucher.partyId ||
      voucher.party_id ||
      voucher.client_id ||
      voucher.customer_id ||
      voucher.supplier_id ||
      ''
  ).trim();

  const rawPartyCandidates = [
    voucher.party_ledger_name,
    voucher.party_name,
    voucher.buyer_name,
    voucher.customer_name,
    voucher.supplier_name,
    voucher.client_name,
    voucher.ledger_name,
    voucher.account_name
  ];
  let partyName = '';
  for (const candidate of rawPartyCandidates) {
    const trimmed = String(candidate || '').trim();
    if (trimmed && !isGenericPartyLabel(trimmed)) {
      partyName = trimmed;
      break;
    }
  }

  const bank = voucher.bank_details || {};
  const bankCashLedgerId = String(
    voucher.bank_cash_ledger_id || voucher.cash_bank_ledger_id || ''
  ).trim();
  const matchedBankCashLedger = bankCashLedgerId ? ledgerMap.get(bankCashLedgerId) : undefined;
  let cashBankLedger = String(
    voucher.cash_bank_ledger_name ||
      voucher.bank_cash_ledger_name ||
      voucher.bank_ledger_name ||
      voucher.cash_ledger_name ||
      matchedBankCashLedger?.name ||
      ''
  ).trim();

  if (
    !cashBankLedger &&
    (vTypeLower === 'payment' || vTypeLower === 'receipt' || vTypeLower === 'contra')
  ) {
    const matched = entries.find((e: any) => {
      const name = String(e?.ledger_name || '').trim();
      if (!name) return false;
      if (partyName && name.toLowerCase() === partyName.toLowerCase()) return false;
      return /cash|bank|bkash|nagad|rocket|upay|mobile\s*bank/i.test(name);
    });
    if (matched?.ledger_name) cashBankLedger = String(matched.ledger_name);
  }

  const isInventoryPartyVoucher =
    vTypeLower !== 'stock journal' &&
    vTypeLower !== 'physical stock' &&
    (INVENTORY_VOUCHER_TYPE_SET.has(vTypeLower) || inventory.length > 0);

  if (isInventoryPartyVoucher && (!partyLedgerId || !partyName)) {
    const invWithParty = rawInventory.find(
      (i: any) =>
        String(i?.party_ledger_id || '').trim() ||
        (!isGenericPartyLabel(String(i?.party_ledger_name || '')) && String(i?.party_ledger_name || '').trim())
    );
    if (invWithParty) {
      if (!partyLedgerId && invWithParty.party_ledger_id) {
        partyLedgerId = String(invWithParty.party_ledger_id).trim();
      }
      if (!partyName && invWithParty.party_ledger_name && !isGenericPartyLabel(invWithParty.party_ledger_name)) {
        partyName = String(invWithParty.party_ledger_name).trim();
      }
    }
  }

  if (isInventoryPartyVoucher && (!partyLedgerId || !partyName) && entries.length > 0) {
    const isOutwardPartySide = new Set([
      'sales',
      'delivery note',
      'purchase return',
      'debit note',
      'material out',
      'rejection out'
    ]).has(vTypeLower);
    const spNameLower = salesPurchaseLedgerName.toLowerCase();
    const isNonPartyEntry = (e: any) => {
      if (spLedgerId && e.ledger_id && e.ledger_id === spLedgerId) return true;
      const nm = String(e.ledger_name || '').trim();
      const lower = nm.toLowerCase();
      if (spNameLower && lower === spNameLower) return true;
      if (isGenericPartyLabel(nm)) return true;
      if (/^(sales|purchase)\b|vat|tax|gst|duty|duties|discount|round\s*off|output\s+vat|input\s+vat/i.test(lower)) {
        return true;
      }
      return false;
    };
    const preferredEntry =
      entries.find((e: any) => (isOutwardPartySide ? e.debit > 0 : e.credit > 0) && !isNonPartyEntry(e)) ||
      entries.find((e: any) => !isNonPartyEntry(e));
    if (preferredEntry) {
      if (!partyLedgerId && preferredEntry.ledger_id) partyLedgerId = String(preferredEntry.ledger_id).trim();
      if (!partyName && preferredEntry.ledger_name) partyName = String(preferredEntry.ledger_name).trim();
    }
  }

  if ((!partyName || !partyLedgerId) && (vTypeLower === 'payment' || vTypeLower === 'receipt')) {
    const counterEntries = entries.filter((e: any) => {
      const onPrimarySide = vTypeLower === 'payment' ? e.debit > 0 : e.credit > 0;
      if (!onPrimarySide) return false;
      if (bankCashLedgerId && e.ledger_id && e.ledger_id === bankCashLedgerId) return false;
      const nm = String(e.ledger_name || '').trim();
      if (cashBankLedger && nm.toLowerCase() === cashBankLedger.toLowerCase()) return false;
      return Boolean(nm || e.ledger_id);
    });
    if (counterEntries.length === 1 && !partyLedgerId && counterEntries[0].ledger_id) {
      partyLedgerId = String(counterEntries[0].ledger_id).trim();
    }
    if (!partyName && counterEntries.length > 0) {
      partyName = counterEntries.map((e: any) => e.ledger_name).filter(Boolean).join(', ');
    }
  } else if (!partyName && voucher.particulars) {
    const p = String(voucher.particulars).trim();
    if (p && !isGenericPartyLabel(p)) partyName = p;
  }

  // Resolve matched party ledger AFTER all ID and name fallbacks (so address/phone resolve even for inferred parties)
  const matchedPartyById = partyLedgerId ? ledgerMap.get(partyLedgerId) : undefined;
  const matchedPartyByName = !matchedPartyById && partyName ? findLedgerByName(partyName) : undefined;
  const matchedPartyLedger = matchedPartyById || matchedPartyByName;
  if (matchedPartyLedger) {
    if (!partyLedgerId && matchedPartyLedger.id) partyLedgerId = String(matchedPartyLedger.id).trim();
    if (!partyName && matchedPartyLedger.name) partyName = String(matchedPartyLedger.name).trim();
  }

  const salespersonId = String(voucher.salesperson_id || '').trim();
  const matchedUser = salespersonId
    ? userMap.get(salespersonId) ||
      (Array.isArray(lookups?.users)
        ? lookups.users.find((u: any) => String(u?.id || '').trim() === salespersonId)
        : undefined)
    : undefined;
  const salespersonName = String(
    voucher.salesperson_name || matchedUser?.displayName || matchedUser?.email || ''
  ).trim();

  const rawVoucherPartyAddress =
    cleanAddressField(voucher.party_address) ||
    cleanAddressField(voucher.billing_address) ||
    cleanAddressField(voucher.buyer_address) ||
    cleanAddressField(voucher.supplier_address) ||
    cleanAddressField(voucher.customer_address) ||
    cleanAddressField(voucher.ledger_address) ||
    cleanAddressField(voucher.address);
  const partyAddress = mergePartyAddress(
    rawVoucherPartyAddress,
    resolveLedgerStreetAddress(matchedPartyLedger)
  );
  const partyPhone = String(
    voucher.party_phone ||
      voucher.contact_phone ||
      voucher.primary_mobile ||
      matchedPartyLedger?.primary_mobile ||
      matchedPartyLedger?.contact_phone ||
      matchedPartyLedger?.phone ||
      ''
  ).trim();
  const partyEmail = String(
    voucher.party_email ||
      matchedPartyLedger?.email ||
      matchedPartyLedger?.contact_email ||
      ''
  ).trim();
  const partyVatNo = String(
    voucher.party_vat_no ||
      voucher.party_bin ||
      voucher.party_tin ||
      matchedPartyLedger?.vat_no ||
      ''
  ).trim();
  const partyContactName = String(
    voucher.party_contact_name ||
      matchedPartyLedger?.contact_name ||
      ''
  ).trim();

  const refNo = String(voucher.reference_no ?? voucher.ref_no ?? '').trim();
  const vNo = String(voucher.v_no ?? '').trim() || refNo;
  const serialNo =
    voucher.serial_no !== undefined && voucher.serial_no !== null && String(voucher.serial_no).trim() !== ''
      ? String(voucher.serial_no).trim()
      : voucher.auto_serial_no !== undefined &&
          voucher.auto_serial_no !== null &&
          String(voucher.auto_serial_no).trim() !== ''
        ? String(voucher.auto_serial_no).trim()
        : '';

  const exchangeRate = Number(voucher.exchange_rate) || 1;
  const rawBaseSymbol = resolveCurrencyDisplaySymbol(fallbackCurrency || '৳');
  const rawVoucherSymbol = voucher.currency
    ? resolveCurrencyDisplaySymbol(voucher.currency)
    : '';
  const currency =
    rawVoucherSymbol && exchangeRate !== 1 && rawVoucherSymbol !== rawBaseSymbol
      ? rawVoucherSymbol
      : rawBaseSymbol || rawVoucherSymbol || '৳';

  const discountAmount =
    Number(voucher.discount_amount ?? voucher.global_discount ?? voucher.discount ?? 0) || 0;
  const discountType = String(voucher.discount_type || voucher.global_discount_type || 'fixed');
  const taxAmount = Number(voucher.tax_amount ?? voucher.total_tax_amount ?? 0) || 0;

  const computedInvSubtotal = inventory.reduce((s: number, i: any) => s + (Number(i.amount) || 0), 0);
  const totalDebit = entries.reduce((s: number, e: any) => s + (Number(e.debit) || 0), 0);
  const totalCredit = entries.reduce((s: number, e: any) => s + (Number(e.credit) || 0), 0);

  const explicitTotal =
    voucher.total_amount !== undefined &&
    voucher.total_amount !== null &&
    voucher.total_amount !== '' &&
    Number.isFinite(Number(voucher.total_amount))
      ? Number(voucher.total_amount)
      : null;

  let resolvedTotal = 0;
  if (explicitTotal !== null && explicitTotal > 0) {
    resolvedTotal = explicitTotal;
  } else if (vTypeLower === 'stock journal') {
    const consTotal = inventory
      .filter((i: any) => {
        const et = i.entry_type.toLowerCase();
        const mt = i.m_type.toLowerCase();
        return et === 'consumption' || (!et && mt === 'outward');
      })
      .reduce((s: number, i: any) => s + (Number(i.amount) || 0), 0);
    const prodTotal = inventory
      .filter((i: any) => {
        const et = i.entry_type.toLowerCase();
        const mt = i.m_type.toLowerCase();
        return et === 'production' || (!et && mt === 'inward');
      })
      .reduce((s: number, i: any) => s + (Number(i.amount) || 0), 0);
    resolvedTotal = Math.max(consTotal, prodTotal, computedInvSubtotal);
  } else if (inventory.length > 0 && computedInvSubtotal > 0) {
    const effectiveDisc =
      discountType === 'percent' ? (computedInvSubtotal * discountAmount) / 100 : discountAmount;
    resolvedTotal = Math.max(0, Number((computedInvSubtotal - effectiveDisc).toFixed(2)));
  } else if (totalDebit > 0 || totalCredit > 0) {
    resolvedTotal = Math.max(totalDebit, totalCredit);
  } else {
    resolvedTotal = explicitTotal ?? 0;
  }

  return {
    ...voucher,
    v_type: vType,
    entries,
    inventory,
    v_no: vNo,
    reference_no: refNo,
    ref_no: refNo,
    serial_no: serialNo,
    v_date: voucher.v_date || voucher.date || '',
    currency,
    exchange_rate: exchangeRate,
    party_ledger_id: partyLedgerId,
    party_ledger_name: partyName,
    party_address: partyAddress,
    party_phone: partyPhone,
    party_email: partyEmail,
    party_vat_no: partyVatNo,
    party_contact_name: partyContactName,
    consignee_name: String(voucher.consignee_name || voucher.mill_warehouse_name || '').trim(),
    consignee_address: cleanAddressField(voucher.consignee_address || voucher.delivery_location || voucher.mill_warehouse_location),
    consignee_phone: String(voucher.consignee_phone || voucher.delivery_phone || voucher.mill_warehouse_phone || '').trim(),
    reference_date: voucher.reference_date || voucher.ref_date || '',
    order_no: String(voucher.buyer_order_no || voucher.order_no || '').trim(),
    supplier_invoice_no: String(voucher.supplier_invoice_no || '').trim(),
    payment_terms: String(voucher.payment_terms || voucher.mode_of_payment || '').trim(),
    declaration: String(voucher.declaration || '').trim(),
    payment_mode: String(voucher.payment_mode || bank.transaction_type || '').trim(),
    bank_name: String(voucher.bank_name || bank.bank_name || '').trim(),
    bank_account: String(voucher.bank_account || bank.account_no || bank.bank_account_no || '').trim(),
    cash_bank_ledger_name: cashBankLedger,
    bank_cash_ledger_name: cashBankLedger,
    sales_purchase_ledger_name: salesPurchaseLedgerName,
    salesperson_name: salespersonName,
    cheque_no: String(voucher.cheque_no || bank.instrument_no || bank.inst_no || '').trim(),
    cheque_date: voucher.cheque_date || bank.instrument_date || bank.inst_date || '',
    discount_amount: discountAmount,
    discount_type: discountType,
    tax_amount: taxAmount,
    subtotal_amount: computedInvSubtotal,
    total_debit: totalDebit,
    total_credit: totalCredit,
    total_amount: resolvedTotal,
    narration: String(voucher.narration ?? '').trim()
  };
}

const getVoucherPartyLabel = (vType: string): string => {
  const t = String(vType || '').trim().toLowerCase();
  if (t === 'sales' || t === 'delivery note' || t === 'sales return' || t === 'credit note') {
    return 'Customer / Party';
  }
  if (t === 'purchase' || t === 'receipt note' || t === 'purchase return' || t === 'debit note') {
    return 'Supplier / Party';
  }
  if (t === 'payment') return 'Paid To';
  if (t === 'receipt') return 'Received From';
  if (t === 'contra') return 'Account / Transfer';
  if (t === 'stock journal' || t === 'physical stock' || t === 'stock transfer') {
    return 'Reference / Note';
  }
  return 'Particulars / Party';
};

const getVoucherHeadingText = (vType: string): string => {
  const clean = String(vType || 'Voucher').trim();
  const upper = clean.toUpperCase();
  if (upper === 'SALES') return 'SALES INVOICE';
  if (upper === 'PHYSICAL STOCK') return 'PHYSICAL STOCK VERIFICATION';
  if (
    upper.endsWith('VOUCHER') ||
    upper.endsWith('NOTE') ||
    upper.endsWith('INVOICE') ||
    upper.endsWith('RETURN') ||
    upper.endsWith('TRANSFER')
  ) {
    return upper;
  }
  return `${upper} VOUCHER`;
};

const formatGroupedQuantitiesHtml = (rows: any[]): string => {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  const buckets = new Map<string, { label: string; qty: number }>();
  for (const row of rows) {
    const q = Number(row?.qty) || 0;
    const rawUnit = String(row?.unit || '').trim();
    const key = rawUnit.toLowerCase();
    const existing = buckets.get(key);
    if (existing) {
      existing.qty += q;
    } else {
      buckets.set(key, { label: rawUnit, qty: q });
    }
  }
  const parts = Array.from(buckets.values()).map(
    ({ label, qty }) => `${formatPrintedQuantity(qty, label)}${label ? `&nbsp;${escapeHtml(label)}` : ''}`
  );
  if (parts.length === 0) return '';
  return parts.length > 1 ? parts.join('<br />') : parts[0];
};

const isAdditionalItemDescEnabled = (settings?: any): boolean =>
  settings?.provideStockItemDesc === true &&
  settings?.showPrintItemDescription !== false;

const getItemAdditionalDesc = (item: any, settings?: any): string => {
  if (!isAdditionalItemDescEnabled(settings)) return '';
  const raw = String(item?.description ?? '').trim();
  if (!raw) return '';
  const rawMax = Math.round(
    Number(
      settings?.systemConfig?.voucherStockItemDescMaxLength ??
        settings?.voucherStockItemDescMaxLength ??
        45
    )
  );
  const maxLen = Number.isFinite(rawMax) ? Math.min(120, Math.max(10, rawMax)) : 45;
  return raw.slice(0, maxLen).trim();
};

const renderItemAdditionalDescHtml = (item: any, settings?: any): string => {
  const desc = getItemAdditionalDesc(item, settings);
  if (!desc) return '';
  return `<div class="item-additional-desc">${escapeHtml(desc).replace(/\r?\n/g, '<br />')}</div>`;
};

const estimateWrappedLineCount = (text: string, charsPerLine: number): number => {
  const clean = String(text ?? '').trim();
  if (!clean) return 0;
  return clean
    .split(/\r?\n/)
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.trim().length / charsPerLine)), 0);
};

const buildItemSublineParts = (
  item: any,
  settings?: any,
  opts: { includeGodown?: boolean; includeBatch?: boolean; includeDisc?: boolean } = {}
): string[] => {
  const { includeGodown = true, includeBatch = true, includeDisc = true } = opts;
  const parts: string[] = [];
  const founderLocationAllowed =
    settings?.systemConfig?.voucherPrintLocationEnabled === true ||
    (settings?.systemConfig?.voucherPrintLocationEnabled === undefined &&
      settings?.voucherPrintLocationEnabled === true);
  const showItemLocation =
    founderLocationAllowed && settings?.showPrintItemLocation !== false;
  if (includeGodown && showItemLocation && item.godown_name) {
    parts.push(`Location: ${escapeHtml(item.godown_name)}`);
  }
  if (item.part_no) parts.push(`Part No.: ${escapeHtml(item.part_no)}`);
  if (includeBatch && item.batch_no) parts.push(`Batch: ${escapeHtml(item.batch_no)}`);
  if (includeBatch && item.mfg_date) {
    const mfg = formatOptionalPrintDate(item.mfg_date, settings?.dateFormat);
    if (mfg) parts.push(`Mfg: ${escapeHtml(mfg)}`);
  }
  if (includeBatch && item.expiry_date) {
    const exp = formatOptionalPrintDate(item.expiry_date, settings?.dateFormat);
    if (exp) parts.push(`Exp: ${escapeHtml(exp)}`);
  }
  if (includeDisc && Number(item.disc_percent) > 0) parts.push(`Disc: ${Number(item.disc_percent)}%`);
  if (Number(item.tax_percent) > 0) parts.push(`Tax: ${Number(item.tax_percent)}%`);
  return parts;
};

const renderItemSublineHtml = (
  item: any,
  settings?: any,
  opts: { includeGodown?: boolean; includeBatch?: boolean; includeDisc?: boolean } = {}
): string => {
  const parts = buildItemSublineParts(item, settings, opts);
  if (parts.length === 0) return '';
  return `<div class="subline">${parts.join(' &middot; ')}</div>`;
};

const estimateInventoryRowHeightPx = (
  item: any,
  settings?: any,
  compact: boolean = false
): number => {
  const basePaddingAndBorders = compact ? 9 : 16; // compact: 4+4+1; normal: 7.5+7.5+1
  const titleLines = Math.max(1, estimateWrappedLineCount(item?.item_name || '—', compact ? 38 : 35));
  const titleHeight = titleLines * (compact ? 12.4 : 14.4);

  const desc = getItemAdditionalDesc(item, settings);
  const descLines = desc ? estimateWrappedLineCount(desc, compact ? 48 : 44) : 0;
  const descHeight = descLines > 0 ? (compact ? 1 : 2) + descLines * (compact ? 10.2 : 12.2) : 0;

  const subText = buildItemSublineParts(item, settings, {
    includeGodown: true,
    includeBatch: true,
    includeDisc: false
  })
    .join(' · ')
    .replace(/&middot;/g, '·');
  const subLines = subText ? estimateWrappedLineCount(subText, compact ? 48 : 44) : 0;
  const subHeight = Math.max(
    subLines > 0 ? (compact ? 1 : 1.5) + subLines * (compact ? 10 : 12) : 0,
    Number(item?.free_qty) > 0 ? (compact ? 11 : 13.5) : 0
  );

  return Math.max(
    compact ? 22 : 31,
    Math.ceil(basePaddingAndBorders + titleHeight + descHeight + subHeight)
  );
};

const paginateInventoryItemsWithDescriptions = (
  items: any[],
  settings: any,
  opts: {
    hasBreakdownRows: boolean;
    breakdownRowCount: number;
    extraTotalLines?: number;
    page1HeaderOverheadPx?: number;
    finalFooterOverheadPx?: number;
  }
): { pages: Array<{ items: any[]; startIndex: number }>; compact: boolean } => {
  if (items.length === 0) return { pages: [{ items: [], startIndex: 0 }], compact: false };

  // Real A4 printable height at 96dpi (276.5mm ≈ 1045px, matching pdfExportService margins)
  const USABLE_PAGE_HEIGHT_PX = 1045;
  const CONT_HEADER_OVERHEAD_PX = 74; // .tp-cont-header (32) + margin (8) + thead (32) + borders (2)
  const CONT_FOOTER_OVERHEAD_PX = 48; // cont-notice-row (30) + margin-bottom (8) + safety buffer (10)

  const page1HeaderPx = opts.page1HeaderOverheadPx ?? 280;
  const endExtraPx =
    (opts.hasBreakdownRows ? opts.breakdownRowCount * 31 : 0) +
    Math.max(0, opts.extraTotalLines || 0) * 15;
  const finalFooterPx = (opts.finalFooterOverheadPx ?? 290) + endExtraPx;

  // Height/flow-based budgets (no fixed item count cap on Page 1)
  const PAGE_1_SINGLE_BUDGET = Math.max(180, USABLE_PAGE_HEIGHT_PX - page1HeaderPx - finalFooterPx);
  const PAGE_1_CONT_BUDGET = Math.max(260, USABLE_PAGE_HEIGHT_PX - page1HeaderPx - CONT_FOOTER_OVERHEAD_PX);
  const CONT_BUDGET = Math.max(360, USABLE_PAGE_HEIGHT_PX - CONT_HEADER_OVERHEAD_PX - CONT_FOOTER_OVERHEAD_PX);
  const CONT_FINAL_BUDGET = Math.max(240, USABLE_PAGE_HEIGHT_PX - CONT_HEADER_OVERHEAD_PX - finalFooterPx);

  const heights = items.map((item) => estimateInventoryRowHeightPx(item, settings, false));
  const totalHeight = heights.reduce((sum, h) => sum + h, 0);

  // Fits naturally on 1 single page with normal spacing
  if (totalHeight <= PAGE_1_SINGLE_BUDGET) {
    return { pages: [{ items, startIndex: 0 }], compact: false };
  }

  const pages: Array<{ items: any[]; startIndex: number }> = [];
  let cursor = 0;

  while (cursor < items.length) {
    const isPage1 = pages.length === 0;
    const remainingHeight = heights.slice(cursor).reduce((sum, h) => sum + h, 0);

    // If remaining items fit naturally on this final page WITH totals/declaration/signature/footer
    const finalBudget = isPage1 ? PAGE_1_SINGLE_BUDGET : CONT_FINAL_BUDGET;
    if (remainingHeight <= finalBudget) {
      pages.push({ items: items.slice(cursor), startIndex: cursor });
      break;
    }

    const contBudget = isPage1 ? PAGE_1_CONT_BUDGET : CONT_BUDGET;
    let take = 0;
    let usedHeight = 0;

    while (cursor + take < items.length) {
      const h = heights[cursor + take];
      if (take > 0 && usedHeight + h > contBudget) break;
      usedHeight += h;
      take += 1;
    }

    // Never leave zero item rows on the final totals/signature page
    if (cursor + take >= items.length && take > 1) {
      take -= 1;
    }

    // Ensure progress even for an unusually tall single row
    if (take === 0) take = 1;

    pages.push({ items: items.slice(cursor, cursor + take), startIndex: cursor });
    cursor += take;
  }

  // 1) Widow-page / single-item pull-up: if only 1 orphan item spilled onto Page 2
  //    and descriptions are short (<= 2 lines), try tightening vertical spacing slightly
  //    so all items fit cleanly on Page 1 without empty space or a 1-item tail page.
  if (pages.length === 2 && pages[1].items.length === 1) {
    const allShortDescs = items.every((item) => {
      const desc = getItemAdditionalDesc(item, settings);
      return !desc || estimateWrappedLineCount(desc, 48) <= 2;
    });
    if (allShortDescs) {
      const compactHeights = items.map((item) => estimateInventoryRowHeightPx(item, settings, true));
      const compactTotalHeight = compactHeights.reduce((sum, h) => sum + h, 0);
      const compactHeaderPx = Math.max(210, page1HeaderPx - 46);
      const compactEndExtraPx =
        (opts.hasBreakdownRows ? opts.breakdownRowCount * 22 : 0) +
        Math.max(0, opts.extraTotalLines || 0) * 12;
      const compactFooterPx = Math.max(175, (opts.finalFooterOverheadPx ?? 290) - 82) + compactEndExtraPx;
      const compactSingleBudget = Math.max(260, USABLE_PAGE_HEIGHT_PX - compactHeaderPx - compactFooterPx);
      if (compactTotalHeight <= compactSingleBudget) {
        return { pages: [{ items, startIndex: 0 }], compact: true };
      }
    }
  }

  // 2) Balanced fallback split: if content genuinely cannot fit on 1 page without clipping/cramping,
  //    rebalance the final 2 pages so we never leave a 1-item tail page.
  if (pages.length >= 2 && pages[pages.length - 1].items.length === 1) {
    const prevIdx = pages.length - 2;
    const prevStart = pages[prevIdx].startIndex;
    const combinedCount = pages[prevIdx].items.length + pages[pages.length - 1].items.length;
    if (combinedCount >= 2) {
      const idealTailCount = Math.max(
        Math.min(combinedCount - 1, 2),
        Math.floor(combinedCount / 2)
      );
      let chosenTailCount = 1;
      for (let tailCount = idealTailCount; tailCount >= 2; tailCount--) {
        const tailStart = prevStart + combinedCount - tailCount;
        const tailHeight = heights.slice(tailStart, prevStart + combinedCount).reduce((s, h) => s + h, 0);
        if (tailHeight <= CONT_FINAL_BUDGET) {
          chosenTailCount = tailCount;
          break;
        }
      }
      if (chosenTailCount > 1) {
        const splitAt = prevStart + combinedCount - chosenTailCount;
        pages[prevIdx] = {
          items: items.slice(prevStart, splitAt),
          startIndex: prevStart
        };
        pages[pages.length - 1] = {
          items: items.slice(splitAt, prevStart + combinedCount),
          startIndex: splitAt
        };
      }
    }
  }

  return { pages, compact: false };
};

const buildInstrumentDetailParts = (v: any, settings?: any, includeSalesperson: boolean = true): string[] => {
  const parts: string[] = [];
  const vType = String(v?.v_type || '').trim().toLowerCase();
  if (v?.payment_mode && String(v.payment_mode).toLowerCase() !== 'others') {
    parts.push(`Mode: ${escapeHtml(v.payment_mode)}`);
  }
  if (v?.bank_name) parts.push(`Bank: ${escapeHtml(v.bank_name)}`);
  if (v?.cheque_no) {
    const chDt = formatOptionalPrintDate(v.cheque_date, settings?.dateFormat);
    parts.push(`Cheque/Inst. No.: ${escapeHtml(v.cheque_no)}${chDt ? ` (${escapeHtml(chDt)})` : ''}`);
  }
  if (includeSalesperson && v?.salesperson_name) {
    const roleLabel =
      vType === 'payment' ? 'Provided By' : vType === 'receipt' ? 'Received By' : 'Handled By';
    parts.push(`${roleLabel}: ${escapeHtml(v.salesperson_name)}`);
  }
  return parts;
};

export function getVoucherMetaHtml(voucher: any, partyLabel: string = 'Party Name', settings?: any) {
  const vType = String(voucher?.v_type || '').trim().toLowerCase();
  const showPartyName = settings?.showPrintPartyName !== false;
  const showPartyAddr = settings?.showPrintPartyAddress !== false;
  const showPartyPhone = settings?.showPrintPartyPhone !== false;
  const showPartyEmail = settings?.showPrintPartyEmail !== false;
  const showShipToName = settings?.showPrintShipToName !== false;
  const showShipToAddr = settings?.showPrintShipToAddress !== false;
  const showShipToPhone = settings?.showPrintShipToPhone !== false;
  const shipToLabel = settings?.printShipToLabel === 'Delivery to' ? 'Delivery to' : 'Ship to';

  const partyNameStr = escapeHtml(voucher?.party_ledger_name || voucher?.party_name || voucher?.ledger_name || '');
  const partyAddressStr = escapeHtml(cleanAddressField(voucher?.party_address));
  const partyPhoneStr = escapeHtml(voucher?.party_phone || voucher?.contact_phone || voucher?.primary_mobile || '');
  const partyEmailStr = escapeHtml(voucher?.party_email || voucher?.contact_email || '');
  const consigneeNameStr = escapeHtml(String(voucher?.consignee_name || voucher?.mill_warehouse_name || '').trim());
  const consigneeAddrStr = escapeHtml(cleanAddressField(voucher?.consignee_address || voucher?.delivery_location || voucher?.mill_warehouse_location));
  const consigneePhoneStr = escapeHtml(String(voucher?.consignee_phone || voucher?.delivery_phone || voucher?.mill_warehouse_phone || '').trim());
  const hasConsignee = Boolean(
    (showShipToName && consigneeNameStr) ||
    (showShipToAddr && consigneeAddrStr) ||
    (showShipToPhone && consigneePhoneStr)
  );

  const serialVal = escapeHtml(voucher?.serial_no || voucher?.auto_serial_no || '');
  const vNoRaw = String(voucher?.v_no || '').trim();
  const refRaw = String(voucher?.reference_no || voucher?.ref_no || '').trim();
  const mergedNoRefRaw =
    vNoRaw && refRaw && vNoRaw.toLowerCase() !== refRaw.toLowerCase()
      ? `${vNoRaw} / ${refRaw}`
      : (vNoRaw || refRaw || '—');
  const mergedNoRef = escapeHtml(mergedNoRefRaw);
  const formattedVoucherDate = escapeHtml(formatPrintDate(voucher?.v_date || voucher?.date, settings?.dateFormat));
  const bank = voucher?.bank_details || {};
  const cashBank = voucher?.cash_bank_ledger_name || voucher?.bank_cash_ledger_name || voucher?.bank_ledger_name || voucher?.cash_ledger_name || '';
  const bankName = voucher?.bank_name || bank.bank_name || '';
  const chequeNo = voucher?.cheque_no || bank.instrument_no || bank.inst_no || '';
  const chequeDateRaw = voucher?.cheque_date || bank.instrument_date || bank.inst_date || '';
  const salespersonName = String(voucher?.salesperson_name || '').trim();
  const exchangeRate = Number(voucher?.exchange_rate) || 1;
  const currencyDisplay = escapeHtml(voucher?.currency || '৳');
  const voucherTypeLabel = escapeHtml(String(voucher?.v_type || 'Voucher'));

  const showAddressPlaceholder =
    showPartyAddr &&
    Boolean(partyNameStr) &&
    vType !== 'stock journal' &&
    vType !== 'physical stock' &&
    vType !== 'contra' &&
    vType !== 'journal';

  const detailParts: string[] = [];
  if (cashBank) detailParts.push(`<span><strong>Account:</strong> ${escapeHtml(cashBank)}</span>`);
  if (bankName) detailParts.push(`<span><strong>Bank:</strong> ${escapeHtml(bankName)}</span>`);
  if (chequeNo) {
    const chDate = chequeDateRaw ? ` (${escapeHtml(formatPrintDate(chequeDateRaw, settings?.dateFormat))})` : '';
    detailParts.push(`<span><strong>Cheque/Inst:</strong> ${escapeHtml(chequeNo)}${chDate}</span>`);
  }
  if (salespersonName) {
    const spRole =
      vType === 'sales' ? 'Salesperson' : vType === 'payment' ? 'Provided By' : 'Received By';
    detailParts.push(`<span><strong>${spRole}:</strong> ${escapeHtml(salespersonName)}</span>`);
  }

  return `
    <div class="meta-box">
      <div class="meta-left" style="${hasConsignee ? 'display:grid;grid-template-columns:1fr 1fr;gap:12px;' : ''}">
        <div>
          <div class="meta-kicker">${escapeHtml(partyLabel.replace(/:$/, ''))}</div>
          ${showPartyName ? (partyNameStr ? `<div class="meta-party">${partyNameStr}</div>` : `<div class="meta-muted">—</div>`) : ''}
          ${showPartyAddr ? (
            partyAddressStr
              ? `<div class="meta-line"><strong>Address:</strong> ${partyAddressStr}</div>`
              : showAddressPlaceholder
                ? `<div class="meta-line"><strong>Address:</strong> —</div>`
                : ''
          ) : ''}
          ${showPartyPhone && partyPhoneStr ? `<div class="meta-line"><strong>Phone:</strong> ${partyPhoneStr}</div>` : ''}
          ${showPartyEmail && partyEmailStr ? `<div class="meta-line"><strong>Email:</strong> ${partyEmailStr}</div>` : ''}
          ${detailParts.length > 0 ? `<div class="meta-extra">${detailParts.join('<span class="meta-sep">|</span>')}</div>` : ''}
        </div>
        ${hasConsignee ? `
          <div style="border-left:0.6px solid #cbd5e1;padding-left:12px;">
            <div class="meta-kicker">${escapeHtml(shipToLabel)}</div>
            ${showShipToName && consigneeNameStr ? `<div class="meta-party">${consigneeNameStr}</div>` : ''}
            ${showShipToAddr && consigneeAddrStr ? `<div class="meta-line"><strong>Location:</strong> ${consigneeAddrStr}</div>` : ''}
            ${showShipToPhone && consigneePhoneStr ? `<div class="meta-line"><strong>Phone:</strong> ${consigneePhoneStr}</div>` : ''}
          </div>
        ` : ''}
      </div>
      <div class="meta-right">
        <table class="meta-kv">
          <tbody>
            <tr>
              <td class="kv-label">Voucher Type:</td>
              <td class="kv-val">${voucherTypeLabel}</td>
            </tr>
            <tr>
              <td class="kv-label">Date:</td>
              <td class="kv-val">${formattedVoucherDate}</td>
            </tr>
            <tr>
              <td class="kv-label">Serial Number:</td>
              <td class="kv-val">${serialVal || '—'}</td>
            </tr>
            <tr>
              <td class="kv-label">Voucher &amp; Reference No.:</td>
              <td class="kv-val">${mergedNoRef}</td>
            </tr>
            ${exchangeRate !== 1 ? `
              <tr>
                <td class="kv-label">Currency:</td>
                <td class="kv-val">${currencyDisplay} (${exchangeRate})</td>
              </tr>
            ` : ''}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderTallyNoDateBarHtml(v: any, settings: any): string {
  const vNoRaw = String(v?.v_no || '').trim();
  const refRaw = String(v?.reference_no || v?.ref_no || '').trim();
  const displayNo = escapeHtml(vNoRaw || refRaw || '—');
  const serialVal = String(v?.serial_no || v?.auto_serial_no || '').trim();
  const showRef = Boolean(refRaw && refRaw !== (vNoRaw || refRaw));
  const formattedDate = escapeHtml(formatPrintDate(v?.v_date || v?.date, settings?.dateFormat));
  const exchangeRate = Number(v?.exchange_rate) || 1;
  const curr = escapeHtml(v?.currency || '৳');

  const leftParts = [`<span>No. : <strong>${displayNo}</strong></span>`];
  if (serialVal && serialVal !== (vNoRaw || refRaw)) {
    leftParts.push(`<span class="tp-bar-sub">Serial No. : <strong>${escapeHtml(serialVal)}</strong></span>`);
  }
  if (showRef) {
    leftParts.push(`<span class="tp-bar-sub">Ref. No. : <strong>${escapeHtml(refRaw)}</strong></span>`);
  }

  const rightParts = [`<span>Dated : <strong>${formattedDate}</strong></span>`];
  if (exchangeRate !== 1) {
    rightParts.push(`<span class="tp-bar-sub">Currency : <strong>${curr} (${exchangeRate})</strong></span>`);
  }

  return `
    <div class="tp-nodate-bar">
      <div class="tp-bar-group">${leftParts.join('')}</div>
      <div class="tp-bar-group tp-bar-right">${rightParts.join('')}</div>
    </div>
  `;
}

function renderTallySignaturesHtml(
  labels: string[],
  companyName: string,
  settings: any = {}
): string {
  if (
    settings?.showSignature1 === false &&
    settings?.showSignature2 === false &&
    settings?.showSignature3 === false
  ) {
    return '';
  }
  if (!labels.length) return '';

  const justify = labels.length === 1 ? 'flex-end' : 'space-between';
  return `
    <div class="tp-sig-row" style="justify-content: ${justify};">
      ${labels
        .map((label, idx) => {
          const isAuthSlot = idx === labels.length - 1 && /signatory/i.test(label);
          return `
            <div class="tp-sig-slot${labels.length === 1 ? ' tp-sig-right' : ''}">
              ${isAuthSlot && companyName ? `<div class="tp-sig-for">for <strong>${escapeHtml(companyName)}</strong></div>` : '<div class="tp-sig-for">&nbsp;</div>'}
              <div class="tp-sig-line">${escapeHtml(label)}</div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderInventoryTableHtml(
  v: any,
  settings: any,
  attached: boolean = false,
  pageOpts?: {
    sliceItems?: any[];
    startIndex?: number;
    showSummaryFooter?: boolean;
    continuationNotice?: boolean;
  }
): string {
  const currSymbol = resolveCurrencyDisplaySymbol(v.currency || settings?.baseCurrencySymbol || '৳', settings) || '৳';
  const curr = escapeHtml(currSymbol);
  const allItems: any[] = Array.isArray(v.inventory) ? v.inventory : [];
  const items: any[] = pageOpts?.sliceItems ?? allItems;
  const startIndex = pageOpts?.startIndex ?? 0;
  const showSummaryFooter = pageOpts?.showSummaryFooter !== false;
  const continuationNotice = pageOpts?.continuationNotice === true;
  const subtotal = allItems.reduce((s, item) => s + (Number(item.amount) || 0), 0);
  const rawDisc = Number(v.discount_amount) || 0;
  const effectiveDiscount =
    v.discount_type === 'percent' ? Number(((subtotal * rawDisc) / 100).toFixed(2)) : rawDisc;
  const taxAmount = Number(v.tax_amount) || 0;
  const grandTotal = Number(v.total_amount) || 0;
  const taxIsAdditive =
    taxAmount > 0 && Math.abs(subtotal - effectiveDiscount + taxAmount - grandTotal) <= 0.05;
  const showBreakdown = effectiveDiscount > 0 || taxAmount > 0;
  const totalQtyHtml = formatGroupedQuantitiesHtml(allItems);
  const colWidths = ['5.5%', '33.5%', '14%', '11%', '8%', '8%', '20%'];

  const headerHtml = `
      <thead>
        <tr>
          <th class="text-center nowrap-cell">Sl No.</th>
          <th>Description of Goods</th>
          <th class="num-cell nowrap-cell">Quantity</th>
          <th class="num-cell nowrap-cell">Rate</th>
          <th class="text-center nowrap-cell">per</th>
          <th class="num-cell nowrap-cell">Disc. %</th>
          <th class="num-cell nowrap-cell curr-header">Amount (${curr})</th>
        </tr>
      </thead>
  `;
  const rowsHtml =
    items.length === 0
      ? `<tr><td colspan="7" class="text-center empty-row">No goods/items recorded</td></tr>`
      : items
          .map((item: any, idx: number) => {
            const qty = Number(item.qty) || 0;
            const freeQty = Number(item.free_qty) || 0;
            const rate = Number(item.rate) || 0;
            const discPct = Number(item.disc_percent) || 0;
            const amount = Number(item.amount) || 0;
            const unitStr = escapeHtml(item.unit || '');
            return `
                <tr>
                  <td class="text-center tabular-nums nowrap-cell">${startIndex + idx + 1}</td>
                  <td class="desc-cell">
                    <div class="item-title">${escapeHtml(item.item_name || '—')}</div>
                    ${renderItemAdditionalDescHtml(item, settings)}
                    ${renderItemSublineHtml(item, settings, { includeGodown: true, includeBatch: true, includeDisc: false })}
                  </td>
                  <td class="num-cell nowrap-cell">
                    <strong class="nowrap-cell">${formatPrintedQuantity(qty, item.unit)}${unitStr ? `&nbsp;${unitStr}` : ''}</strong>
                    ${freeQty > 0 ? `<div class="subline nowrap-cell">+${formatPrintedQuantity(freeQty, item.unit)}&nbsp;Free</div>` : ''}
                  </td>
                  <td class="num-cell nowrap-cell">${formatPrintedAmount(rate)}</td>
                  <td class="text-center nowrap-cell">${unitStr || '—'}</td>
                  <td class="num-cell nowrap-cell">${discPct > 0 ? `${Number(discPct.toFixed(2))}%` : '—'}</td>
                  <td class="num-cell nowrap-cell font-semibold">${curr} ${formatPrintedAmount(amount)}</td>
                </tr>
              `;
          })
          .join('');

  const summaryRowsHtml = showSummaryFooter
    ? `
        ${showBreakdown ? `
          <tr class="summary-row">
            <td colspan="6" class="text-right">Subtotal</td>
            <td class="num-cell nowrap-cell">${curr} ${formatPrintedAmount(subtotal)}</td>
          </tr>
        ` : ''}
        ${effectiveDiscount > 0 ? `
          <tr class="summary-row">
            <td colspan="6" class="text-right">Less: Discount${v.discount_type === 'percent' ? ` (${rawDisc}%)` : ''}</td>
            <td class="num-cell nowrap-cell">- ${curr} ${formatPrintedAmount(effectiveDiscount)}</td>
          </tr>
        ` : ''}
        ${taxAmount > 0 ? `
          <tr class="summary-row">
            <td colspan="6" class="text-right">${taxIsAdditive ? 'Add: Tax / VAT' : 'Tax / VAT (Included)'}</td>
            <td class="num-cell nowrap-cell">${curr} ${formatPrintedAmount(taxAmount)}</td>
          </tr>
        ` : ''}
      `
    : '';
  const totalRowHtml = showSummaryFooter
    ? `
        <tr class="grand-total-row">
          <td colspan="2" class="text-right">Total</td>
          <td class="num-cell nowrap-cell total-qty-cell" style="text-transform: none;">${totalQtyHtml || '—'}</td>
          <td colspan="3"></td>
          <td class="num-cell nowrap-cell">${curr} ${formatPrintedAmount(grandTotal)}</td>
        </tr>
      `
    : continuationNotice
      ? `
        <tr class="cont-notice-row">
          <td colspan="7" class="text-right">Continued on next page…</td>
        </tr>
      `
      : '';

  return renderFillTableCardHtml(
    colWidths,
    headerHtml,
    rowsHtml,
    `${summaryRowsHtml}${totalRowHtml}`,
    attached ? 'tp-fill-attached' : ''
  );
}

function resolvePhysicalBookQty(item: any): number | null {
  const candidates = [item?.book_qty, item?.system_qty, item?.previous_stock, item?.old_stock, item?.stock_before];
  for (const val of candidates) {
    if (val !== undefined && val !== null && val !== '' && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return null;
}

function renderPhysicalStockSummaryHtml(v: any): string {
  const items: any[] = Array.isArray(v.inventory) ? v.inventory : [];
  const totalItems = items.length;
  const bookRows = items
    .map((item: any) => ({ qty: resolvePhysicalBookQty(item), unit: item?.unit || '' }))
    .filter((r): r is { qty: number; unit: string } => r.qty !== null);
  const hasBookQty = bookRows.length > 0;
  const hasValue = items.some((item: any) => (Number(item?.amount) || 0) !== 0);
  const totalValue = items.reduce((s, item) => s + (Number(item?.amount) || 0), 0);
  const curr = escapeHtml(v.currency || '৳');

  const physQtyHtml = formatGroupedQuantitiesHtml(items) || '—';
  const bookQtyHtml = hasBookQty ? formatGroupedQuantitiesHtml(bookRows) : '—';
  const diffRows = items
    .map((item: any) => {
      const b = resolvePhysicalBookQty(item);
      if (b === null) return null;
      return { qty: (Number(item?.qty) || 0) - b, unit: item?.unit || '' };
    })
    .filter((r): r is { qty: number; unit: string } => r !== null);
  const hasDiff = diffRows.length > 0;
  const diffBuckets = new Map<string, { label: string; qty: number }>();
  diffRows.forEach((r) => {
    const key = String(r.unit || '').trim().toLowerCase();
    const existing = diffBuckets.get(key);
    if (existing) existing.qty += r.qty;
    else diffBuckets.set(key, { label: String(r.unit || '').trim(), qty: r.qty });
  });
  const diffParts = Array.from(diffBuckets.values()).map(({ label, qty }) => {
    const sign = qty > 0 ? '+' : '';
    return `${sign}${formatPrintedQuantity(qty, label)}${label ? ` ${escapeHtml(label)}` : ''}`;
  });
  const netDiffHtml = hasDiff ? (diffParts.length > 1 ? diffParts.join('<br />') : diffParts[0]) : '—';

  return `
    <div class="tp-verify-summary">
      <div class="tp-verify-cell">
        <div class="tp-meta-k">Total Items Verified</div>
        <div class="tp-meta-v">${totalItems}</div>
      </div>
      <div class="tp-verify-cell">
        <div class="tp-meta-k">Total Book Qty</div>
        <div class="tp-meta-v">${bookQtyHtml}</div>
      </div>
      <div class="tp-verify-cell">
        <div class="tp-meta-k">Total Physical Qty</div>
        <div class="tp-meta-v">${physQtyHtml}</div>
      </div>
      <div class="tp-verify-cell">
        <div class="tp-meta-k">${hasDiff || !hasValue ? 'Net Difference' : 'Estimated Value'}</div>
        <div class="tp-meta-v">${hasDiff ? netDiffHtml : hasValue ? `${curr} ${formatPrintedAmount(totalValue)}` : '—'}</div>
      </div>
    </div>
  `;
}

function renderPhysicalStockTableHtml(v: any, settings: any, attached: boolean = false): string {
  const items: any[] = Array.isArray(v.inventory) ? v.inventory : [];
  const totalPhysQtyHtml = formatGroupedQuantitiesHtml(items);
  const bookRows = items
    .map((item: any) => ({ qty: resolvePhysicalBookQty(item), unit: item?.unit || '' }))
    .filter((r): r is { qty: number; unit: string } => r.qty !== null);
  const totalBookQtyHtml = bookRows.length > 0 ? formatGroupedQuantitiesHtml(bookRows) : '—';

  const diffBuckets = new Map<string, { label: string; qty: number }>();
  let anyDiff = false;
  items.forEach((item: any) => {
    const b = resolvePhysicalBookQty(item);
    if (b === null) return;
    anyDiff = true;
    const label = String(item?.unit || '').trim();
    const key = label.toLowerCase();
    const d = (Number(item?.qty) || 0) - b;
    const existing = diffBuckets.get(key);
    if (existing) existing.qty += d;
    else diffBuckets.set(key, { label, qty: d });
  });
  const totalDiffParts = anyDiff
    ? Array.from(diffBuckets.values()).map(
        ({ label, qty }) => `${qty > 0 ? '+' : ''}${formatPrintedQuantity(qty, label)}${label ? ` ${escapeHtml(label)}` : ''}`
      )
    : [];
  const totalDiffHtml = totalDiffParts.length > 0
    ? (totalDiffParts.length > 1 ? totalDiffParts.join('<br />') : totalDiffParts[0])
    : '—';
  const colWidths = ['6%', '28%', '14%', '11%', '12%', '11%', '18%'];

  const headerHtml = `
      <thead>
        <tr>
          <th class="text-center">Sl No.</th>
          <th>Description of Item</th>
          <th>Godown</th>
          <th class="num-cell">Book Qty</th>
          <th class="num-cell">Physical Qty</th>
          <th class="num-cell">Difference</th>
          <th>Remarks</th>
        </tr>
      </thead>
  `;
  const rowsHtml =
    items.length === 0
      ? `<tr><td colspan="7" class="text-center empty-row">No stock items recorded</td></tr>`
      : items
          .map((item: any, idx: number) => {
            const unitStr = escapeHtml(item.unit || '');
            const codeStr = String(item.part_no || item.item_code || item.code || item.sku || '').trim();
            const bookQty = resolvePhysicalBookQty(item);
            const physQty = Number(item.qty) || 0;
            const diffQty = bookQty !== null ? physQty - bookQty : null;
            const diffClass = diffQty === null || diffQty === 0 ? '' : diffQty > 0 ? 'tp-diff-pos' : 'tp-diff-neg';
            const remarkParts: string[] = [];
            if (item.remarks || item.note) {
              remarkParts.push(escapeHtml(item.remarks || item.note));
            } else if (
              settings?.provideStockItemDesc === true &&
              settings?.showPrintItemDescription !== false &&
              item.description
            ) {
              const rawMax = Math.round(
                Number(settings?.systemConfig?.voucherStockItemDescMaxLength ?? settings?.voucherStockItemDescMaxLength ?? 45)
              );
              const maxLen = Number.isFinite(rawMax) ? Math.min(120, Math.max(10, rawMax)) : 45;
              const clippedDesc = String(item.description).trim().slice(0, maxLen);
              if (clippedDesc) remarkParts.push(escapeHtml(clippedDesc));
            }
            if (item.batch_no) remarkParts.push(`Batch: ${escapeHtml(item.batch_no)}`);
            const expStr = formatOptionalPrintDate(item.expiry_date, settings?.dateFormat);
            if (expStr) remarkParts.push(`Exp: ${escapeHtml(expStr)}`);
            return `
                <tr>
                  <td class="text-center tabular-nums">${idx + 1}</td>
                  <td class="desc-cell">
                    <div class="item-title">${escapeHtml(item.item_name || '—')}</div>
                    ${codeStr ? `<div class="subline">Code: ${escapeHtml(codeStr)}</div>` : ''}
                  </td>
                  <td class="desc-cell">${escapeHtml(item.godown_name || '—')}</td>
                  <td class="num-cell">${bookQty !== null ? `${formatPrintedQuantity(bookQty, item.unit)}${unitStr ? ` ${unitStr}` : ''}` : '—'}</td>
                  <td class="num-cell font-semibold">${formatPrintedQuantity(physQty, item.unit)}${unitStr ? ` ${unitStr}` : ''}</td>
                  <td class="num-cell ${diffClass}">${diffQty !== null ? `${diffQty > 0 ? '+' : ''}${formatPrintedQuantity(diffQty, item.unit)}${unitStr ? ` ${unitStr}` : ''}` : '—'}</td>
                  <td class="desc-cell">${remarkParts.length > 0 ? remarkParts.join(' &middot; ') : '—'}</td>
                </tr>
              `;
          })
          .join('');
  const totalRowHtml =
    items.length > 0
      ? `
          <tr class="grand-total-row">
            <td colspan="3" class="text-right">Total</td>
            <td class="num-cell total-qty-cell" style="text-transform: none;">${totalBookQtyHtml}</td>
            <td class="num-cell total-qty-cell" style="text-transform: none;">${totalPhysQtyHtml || '—'}</td>
            <td class="num-cell total-qty-cell" style="text-transform: none;">${totalDiffHtml}</td>
            <td></td>
          </tr>
        `
      : '';

  return renderFillTableCardHtml(
    colWidths,
    headerHtml,
    rowsHtml,
    totalRowHtml,
    attached ? 'tp-fill-attached' : ''
  );
}

function renderAccountingTableHtml(
  v: any,
  settings?: any,
  opts: { attached?: boolean; includeNarrationRow?: boolean; mode?: 'contra' | 'journal' } = {}
): string {
  const { attached = false, mode } = opts;
  const vTypeLower = String(v?.v_type || '').trim().toLowerCase();
  const isContra = mode === 'contra' || (!mode && vTypeLower === 'contra');
  const curr = escapeHtml(v.currency || '৳');
  const entries: any[] = Array.isArray(v.entries) ? v.entries : [];
  const debitFirst = entries.filter((e: any) => (Number(e.debit) || 0) > 0 && (Number(e.credit) || 0) === 0);
  const bothSides = entries.filter((e: any) => (Number(e.debit) || 0) > 0 && (Number(e.credit) || 0) > 0);
  const creditRows = entries.filter((e: any) => (Number(e.credit) || 0) > 0 && (Number(e.debit) || 0) === 0);
  const zeroRows = entries.filter((e: any) => (Number(e.debit) || 0) === 0 && (Number(e.credit) || 0) === 0);
  const orderedEntries = [...debitFirst, ...bothSides, ...creditRows, ...zeroRows];

  const totalDebit =
    entries.length > 0
      ? entries.reduce((s, e) => s + (Number(e.debit) || 0), 0)
      : Number(v.total_amount) || 0;
  const totalCredit =
    entries.length > 0
      ? entries.reduce((s, e) => s + (Number(e.credit) || 0), 0)
      : Number(v.total_amount) || 0;

  const fallbackRef = cleanMetaValue(v?.reference_no || v?.ref_no);
  const thirdColHeader = isContra ? 'Type (Dr/Cr)' : 'Ref / Note';
  const colWidths = isContra
    ? ['7%', '41%', '14%', '19%', '19%']
    : ['7%', '37%', '18%', '19%', '19%'];

  const headerHtml = `
      <thead>
        <tr>
          <th class="text-center">Sl No.</th>
          <th>${isContra ? 'Account / Particulars' : 'Particulars / Ledger'}</th>
          <th class="${isContra ? 'text-center' : ''}">${thirdColHeader}</th>
          <th class="num-cell">Debit (${curr})</th>
          <th class="num-cell">Credit (${curr})</th>
        </tr>
      </thead>
  `;
  const rowsHtml =
    orderedEntries.length === 0
      ? `<tr><td colspan="5" class="text-center empty-row">No accounting entries recorded</td></tr>`
      : orderedEntries
          .map((entry: any, idx: number) => {
            const debit = Number(entry.debit) || 0;
            const credit = Number(entry.credit) || 0;
            const ledgerLabel = escapeHtml(entry.ledger_name || '—');
            const typeBadge =
              debit > 0 && credit === 0
                ? 'Dr'
                : credit > 0 && debit === 0
                  ? 'Cr'
                  : debit > 0 && credit > 0
                    ? 'Dr / Cr'
                    : '—';
            const entryNote = String(
              entry.ref_no || entry.reference_no || entry.bill_ref || entry.narration || (idx === 0 && !isContra ? fallbackRef : '')
            ).trim();
            const modeParts = isContra ? buildInstrumentDetailParts(v, settings, false) : [];
            return `
                <tr>
                  <td class="text-center tabular-nums">${idx + 1}</td>
                  <td class="desc-cell">
                    <div class="item-title">${ledgerLabel}</div>
                    ${isContra && entry.narration ? `<div class="subline">${escapeHtml(entry.narration)}</div>` : ''}
                    ${isContra && idx === 0 && modeParts.length > 0 ? `<div class="subline">${modeParts.join(' &middot; ')}</div>` : ''}
                  </td>
                  <td class="${isContra ? 'text-center font-semibold' : 'desc-cell'}">${isContra ? typeBadge : escapeHtml(entryNote || '—')}</td>
                  <td class="num-cell font-semibold">${debit > 0 ? formatPrintedAmount(debit) : ''}</td>
                  <td class="num-cell font-semibold">${credit > 0 ? formatPrintedAmount(credit) : ''}</td>
                </tr>
              `;
          })
          .join('');
  const totalRowHtml = `
        <tr class="grand-total-row">
          <td colspan="3" class="text-right">Total</td>
          <td class="num-cell">${curr} ${formatPrintedAmount(totalDebit)}</td>
          <td class="num-cell">${curr} ${formatPrintedAmount(totalCredit)}</td>
        </tr>
  `;

  return renderFillTableCardHtml(
    colWidths,
    headerHtml,
    rowsHtml,
    totalRowHtml,
    attached ? 'tp-fill-attached' : ''
  );
}

function renderPaymentReceiptTableHtml(
  v: any,
  settings: any,
  isPayment: boolean,
  attached: boolean = false
): string {
  const rawCurr = v.currency || '৳';
  const curr = escapeHtml(rawCurr);
  const entries: any[] = Array.isArray(v.entries) ? v.entries : [];
  const primaryEntries = entries.filter((e: any) =>
    isPayment ? (Number(e.debit) || 0) > 0 : (Number(e.credit) || 0) > 0
  );
  const contraEntries = entries.filter((e: any) =>
    isPayment ? (Number(e.credit) || 0) > 0 : (Number(e.debit) || 0) > 0
  );

  const cashBankNameLower = String(v.cash_bank_ledger_name || '').trim().toLowerCase();
  const cashBankRegex = /cash|bank|bkash|nagad|rocket|upay|mobile\s*bank/i;

  let throughEntries: any[] = [];
  if (contraEntries.length === 1) {
    throughEntries = contraEntries;
  } else if (contraEntries.length > 1) {
    const matchedByName = cashBankNameLower
      ? contraEntries.filter((e: any) => String(e.ledger_name || '').trim().toLowerCase() === cashBankNameLower)
      : [];
    if (matchedByName.length > 0) {
      throughEntries = matchedByName;
    } else {
      const matchedCashBank = contraEntries.filter((e: any) => cashBankRegex.test(String(e.ledger_name || '')));
      throughEntries = matchedCashBank.length > 0 ? matchedCashBank : contraEntries;
    }
  }

  const throughSet = new Set(throughEntries);
  const accountRows = entries.filter((e: any) => !throughSet.has(e));

  const totalDebit = entries.reduce((s, e) => s + (Number(e.debit) || 0), 0);
  const totalCredit = entries.reduce((s, e) => s + (Number(e.credit) || 0), 0);
  const primarySum = primaryEntries.reduce(
    (s, e) => s + (isPayment ? Number(e.debit) || 0 : Number(e.credit) || 0),
    0
  );
  const displayTotal =
    primarySum > 0
      ? primarySum
      : Math.max(totalDebit, totalCredit, Number(v.total_amount) || 0);

  const throughText =
    throughEntries.length > 0
      ? throughEntries
          .map((e: any) => String(e.ledger_name || '').trim())
          .filter(Boolean)
          .join(', ')
      : String(v.cash_bank_ledger_name || '').trim();

  const rawMode = String(v.payment_mode || v.payment_terms || '').trim();
  const defaultModeLabel =
    rawMode && rawMode.toLowerCase() !== 'others'
      ? rawMode
      : /bank/i.test(throughText)
        ? 'Bank'
        : /bkash|nagad|rocket|upay|mobile\s*bank/i.test(throughText)
          ? 'Mobile Banking'
          : /cash/i.test(throughText)
            ? 'Cash'
            : '—';
  const colWidths = ['7%', '31%', '24%', '17%', '21%'];

  const headerHtml = `
      <thead>
        <tr>
          <th class="text-center">Sl No.</th>
          <th>Particulars</th>
          <th>Ledger Account</th>
          <th class="text-center">Mode</th>
          <th class="num-cell">Amount (${curr})</th>
        </tr>
      </thead>
  `;

  const renderedRows =
    accountRows.length > 0
      ? accountRows
          .map((entry: any, idx: number) => {
            const debit = Number(entry.debit) || 0;
            const credit = Number(entry.credit) || 0;
            const isOpposite = isPayment ? credit > 0 && debit === 0 : debit > 0 && credit === 0;
            const amt = isPayment ? (debit > 0 ? debit : credit) : (credit > 0 ? credit : debit);
            const rowTitle = escapeHtml(entry.ledger_name || v.party_ledger_name || '—');
            return `
              <tr>
                <td class="text-center tabular-nums">${idx + 1}</td>
                <td class="desc-cell">
                  <div class="item-title">${rowTitle}${isOpposite ? ` <span class="tp-drcr">(${isPayment ? 'Cr' : 'Dr'})</span>` : ''}</div>
                  ${entry.narration ? `<div class="subline">${escapeHtml(entry.narration)}</div>` : ''}
                </td>
                <td class="desc-cell">${escapeHtml(throughText || '—')}</td>
                <td class="text-center">${escapeHtml(defaultModeLabel)}</td>
                <td class="num-cell font-semibold">${formatPrintedAmount(amt)}${isOpposite ? ` ${isPayment ? 'Cr' : 'Dr'}` : ''}</td>
              </tr>
            `;
          })
          .join('')
      : v.party_ledger_name
        ? `
          <tr>
            <td class="text-center tabular-nums">1</td>
            <td class="desc-cell">
              <div class="item-title">${escapeHtml(v.party_ledger_name)}</div>
            </td>
            <td class="desc-cell">${escapeHtml(throughText || '—')}</td>
            <td class="text-center">${escapeHtml(defaultModeLabel)}</td>
            <td class="num-cell font-semibold">${formatPrintedAmount(displayTotal)}</td>
          </tr>
        `
        : `<tr><td colspan="5" class="text-center empty-row">No accounting entries recorded</td></tr>`;

  const totalRowHtml = `
        <tr class="grand-total-row">
          <td colspan="4" class="text-right">Total</td>
          <td class="num-cell">${curr} ${formatPrintedAmount(displayTotal)}</td>
        </tr>
  `;

  return renderFillTableCardHtml(
    colWidths,
    headerHtml,
    renderedRows,
    totalRowHtml,
    attached ? 'tp-fill-attached' : ''
  );
}

function renderStockJournalSectionHtml(
  heading: string,
  rows: any[],
  curr: string,
  settings: any,
  attached: boolean = false
): string {
  const total = rows.reduce((s, item) => s + (Number(item.amount) || 0), 0);
  const totalQtyHtml = formatGroupedQuantitiesHtml(rows);
  const colWidths = ['7%', '32%', '16%', '14%', '13%', '18%'];
  const headerHtml = `
        <thead>
          <tr>
            <th class="text-center">Sl No.</th>
            <th>Description of Item</th>
            <th>Godown</th>
            <th class="num-cell">Quantity</th>
            <th class="num-cell">Rate</th>
            <th class="num-cell">Amount (${curr})</th>
          </tr>
        </thead>
  `;
  const rowsHtml =
    rows.length === 0
      ? `<tr><td colspan="6" class="text-center empty-row">No items recorded</td></tr>`
      : rows
          .map((item: any, idx: number) => {
            const unitStr = escapeHtml(item.unit || '');
            return `
                  <tr>
                    <td class="text-center tabular-nums">${idx + 1}</td>
                    <td class="desc-cell">
                      <div class="item-title">${escapeHtml(item.item_name || '—')}</div>
                      ${renderItemSublineHtml(item, settings, { includeGodown: false, includeBatch: true, includeDisc: false })}
                    </td>
                    <td class="desc-cell">${escapeHtml(item.godown_name || '—')}</td>
                    <td class="num-cell">${formatPrintedQuantity(item.qty, item.unit)}${unitStr ? ` ${unitStr}` : ''}</td>
                    <td class="num-cell">${formatPrintedAmount(item.rate)}</td>
                    <td class="num-cell font-semibold">${formatPrintedAmount(item.amount)}</td>
                  </tr>
                `;
          })
          .join('');
  const totalRowHtml = `
          <tr class="grand-total-row">
            <td colspan="3" class="text-right">Total</td>
            <td class="num-cell total-qty-cell" style="text-transform: none;">${totalQtyHtml || '—'}</td>
            <td></td>
            <td class="num-cell">${curr} ${formatPrintedAmount(total)}</td>
          </tr>
  `;

  return `
    <div class="sj-section${attached ? ' sj-section-attached' : ''}">
      <div class="sj-heading${attached ? ' tp-attached-heading' : ''}">${escapeHtml(heading)}</div>
      ${renderFillTableCardHtml(colWidths, headerHtml, rowsHtml, totalRowHtml, 'sj-fill-card')}
    </div>
  `;
}

interface VoucherCompanyInfo {
  name: string;
  address: string;
  vat: string;
  phone: string;
  email: string;
  website: string;
  logoUrl: string;
  printHeader: string;
}

interface MetaCell {
  label: string;
  value: string;
  colSpan?: 2;
}

function buildCompactMetaGridRowsHtml(metaCells: MetaCell[]): string {
  const rows: string[] = [];
  let i = 0;
  while (i < metaCells.length) {
    const cell = metaCells[i];
    if (cell.colSpan === 2) {
      const clampedVal = clampMetaOneLine(cell.value, true);
      rows.push(`
        <tr>
          <td class="tp-meta-cell" colspan="2">
            <div class="tp-meta-k">${escapeHtml(cell.label)}</div>
            <div class="tp-meta-v" title="${escapeHtml(cell.value)}">${escapeHtml(clampedVal)}</div>
          </td>
        </tr>
      `);
      i += 1;
      continue;
    }
    const next = metaCells[i + 1];
    if (next && next.colSpan !== 2) {
      const clampedLeft = clampMetaOneLine(cell.value, false);
      const clampedRight = clampMetaOneLine(next.value, false);
      rows.push(`
        <tr>
          <td class="tp-meta-cell">
            <div class="tp-meta-k">${escapeHtml(cell.label)}</div>
            <div class="tp-meta-v" title="${escapeHtml(cell.value)}">${escapeHtml(clampedLeft)}</div>
          </td>
          <td class="tp-meta-cell">
            <div class="tp-meta-k">${escapeHtml(next.label)}</div>
            <div class="tp-meta-v" title="${escapeHtml(next.value)}">${escapeHtml(clampedRight)}</div>
          </td>
        </tr>
      `);
      i += 2;
    } else {
      const clampedVal = clampMetaOneLine(cell.value, true);
      rows.push(`
        <tr>
          <td class="tp-meta-cell" colspan="2">
            <div class="tp-meta-k">${escapeHtml(cell.label)}</div>
            <div class="tp-meta-v" title="${escapeHtml(cell.value)}">${escapeHtml(clampedVal)}</div>
          </td>
        </tr>
      `);
      i += 1;
    }
  }
  return rows.join('');
}

function renderTallyBoxedHeaderHtml(
  v: any,
  settings: any,
  companyInfo: VoucherCompanyInfo,
  opts: {
    partyTitle: string;
    primaryNoLabel?: string;
    showPartyAddress?: boolean;
    extraMetaCells?: MetaCell[];
  }
): string {
  const vTypeLower = String(v?.v_type || '').trim().toLowerCase();
  const vNoRaw = cleanMetaValue(v?.v_no);
  const refClean = cleanMetaValue(v?.reference_no ?? v?.ref_no);
  const serialVal = cleanMetaValue(v?.serial_no ?? v?.auto_serial_no);
  const formattedDate = formatPrintDate(v?.v_date || v?.date, settings?.dateFormat);
  const refDate = formatOptionalPrintDate(v?.reference_date, settings?.dateFormat);
  const chequeDate = formatOptionalPrintDate(v?.cheque_date, settings?.dateFormat);
  const exchangeRate = Number(v?.exchange_rate) || 1;
  const displayCurrency = v?.currency || '৳';

  const showPartyName = settings?.showPrintPartyName !== false;
  const showPartyAddr = opts.showPartyAddress !== false && settings?.showPrintPartyAddress !== false;
  const showPartyPhone = settings?.showPrintPartyPhone !== false;
  const showPartyEmail = settings?.showPrintPartyEmail !== false;
  const showShipToName = settings?.showPrintShipToName !== false;
  const showShipToAddr = settings?.showPrintShipToAddress !== false;
  const showShipToPhone = settings?.showPrintShipToPhone !== false;
  const shipToLabel = settings?.printShipToLabel === 'Delivery to' ? 'Delivery to' : 'Ship to';

  const mergedNoRefBase =
    vNoRaw && refClean && vNoRaw.toLowerCase() !== refClean.toLowerCase()
      ? `${vNoRaw} / ${refClean}`
      : (vNoRaw || refClean || '—');
  const mergedNoRefDisplay =
    refDate && refClean ? `${mergedNoRefBase} (${refDate})` : mergedNoRefBase;

  const metaCells: MetaCell[] = [
    { label: 'Voucher Type', value: String(v?.v_type || 'Voucher') },
    { label: 'Date', value: formattedDate },
    { label: 'Serial Number', value: serialVal || '—' },
    {
      label: 'Voucher & Reference No.',
      value: mergedNoRefDisplay
    }
  ];

  if (opts.extraMetaCells && opts.extraMetaCells.length > 0) {
    metaCells.push(...opts.extraMetaCells);
  }

  if (v?.order_no) {
    const orderStr = String(v.order_no);
    metaCells.push({
      label: "Buyer's Order No.",
      value: orderStr,
      ...(orderStr.length > 22 ? { colSpan: 2 as const } : {})
    });
  }
  if (v?.supplier_invoice_no && v.supplier_invoice_no !== vNoRaw) {
    metaCells.push({ label: 'Supplier Inv. No.', value: String(v.supplier_invoice_no) });
  }
  if (v?.salesperson_name) {
    const spLabel =
      vTypeLower === 'sales' ? 'Salesperson' : vTypeLower === 'payment' ? 'Provided By' : vTypeLower === 'receipt' ? 'Received By' : 'Handled By';
    metaCells.push({ label: spLabel, value: String(v.salesperson_name), colSpan: 2 });
  }
  if (v?.bank_name) {
    metaCells.push({ label: 'Bank Name', value: String(v.bank_name), colSpan: 2 });
  }
  if (v?.cheque_no) {
    metaCells.push({
      label: 'Cheque / Inst. No.',
      value: chequeDate ? `${v.cheque_no} (${chequeDate})` : String(v.cheque_no),
      colSpan: 2
    });
  }
  if (exchangeRate !== 1) {
    metaCells.push({ label: 'Exchange Rate', value: `${displayCurrency} (1 = ${exchangeRate})` });
  }

  const companyContactLines: string[] = [];
  if (companyInfo.vat) companyContactLines.push(`VAT/BIN/TIN: ${escapeHtml(companyInfo.vat)}`);
  const cInline: string[] = [];
  if (settings?.showPrintPhone === true && companyInfo.phone) cInline.push(`Phone: ${escapeHtml(companyInfo.phone)}`);
  if (settings?.showPrintEmail === true && companyInfo.email) cInline.push(`Email: ${escapeHtml(companyInfo.email)}`);
  if (cInline.length > 0) companyContactLines.push(cInline.join(' &nbsp;|&nbsp; '));
  if (settings?.showPrintWebsite === true && companyInfo.website) {
    companyContactLines.push(`Web: ${escapeHtml(companyInfo.website)}`);
  }

  const consigneeNameVal = String(v?.consignee_name || '').trim();
  const consigneeAddrVal = cleanAddressField(v?.consignee_address);
  const consigneePhoneVal = String(v?.consignee_phone || '').trim();
  const isShipToEligibleType =
    vTypeLower === 'sales' ||
    vTypeLower === 'delivery note' ||
    vTypeLower === 'purchase' ||
    vTypeLower === 'receipt note' ||
    vTypeLower === 'sales return' ||
    vTypeLower === 'purchase return' ||
    vTypeLower === 'credit note' ||
    vTypeLower === 'debit note';
  const hasConsignee =
    isShipToEligibleType &&
    Boolean(
      (showShipToName && consigneeNameVal) ||
      (showShipToAddr && consigneeAddrVal) ||
      (showShipToPhone && consigneePhoneVal)
    );

  const partyContactParts: string[] = [];
  if (showPartyPhone && v?.party_phone) partyContactParts.push(`Contact: ${escapeHtml(v.party_phone)}`);
  if (showPartyEmail && v?.party_email) partyContactParts.push(`Email: ${escapeHtml(v.party_email)}`);

  const displayPartyName = String(v?.party_ledger_name || '').trim() || (vTypeLower === 'stock journal' ? 'Internal Stock Transfer' : vTypeLower === 'physical stock' ? 'Physical Inventory Verification' : '—');
  const displayPartyAddr = cleanAddressField(v?.party_address);

  const hasLogo = Boolean(companyInfo.logoUrl && settings?.showPrintLogo !== false);

  return `
    <div class="tp-card tp-company-meta-card">
      <div class="tp-inv-left">
        <div class="tp-inv-party-block tp-inv-company-block">
          <div class="tp-inv-logo"${hasLogo ? '' : ' style="visibility: hidden;" aria-hidden="true"'}>
            ${hasLogo ? `<img src="${escapeHtml(companyInfo.logoUrl)}" referrerPolicy="no-referrer" alt="Logo" />` : ''}
          </div>
          <div class="tp-company-text-slot">
            <div class="tp-inv-company-name">${escapeHtml(companyInfo.name || '—')}</div>
            ${companyInfo.address ? `<div class="tp-inv-line" style="white-space: pre-line;">${escapeHtml(companyInfo.address)}</div>` : ''}
            <div class="tp-contact-slot">
              ${companyContactLines.map(line => `<div class="tp-inv-line">${line}</div>`).join('')}
              ${settings?.showPrintHeader === true && companyInfo.printHeader ? `<div class="tp-inv-note">${escapeHtml(companyInfo.printHeader)}</div>` : ''}
            </div>
          </div>
        </div>
      </div>
      <div class="tp-inv-right">
        <table class="tp-inv-meta-table">
          <tbody>
            ${buildCompactMetaGridRowsHtml(metaCells)}
          </tbody>
        </table>
      </div>
    </div>
    <div class="tp-card tp-party-card${hasConsignee ? ' tp-party-card-split' : ''}">
      <div class="${hasConsignee ? 'tp-party-col' : 'tp-party-inner'}">
        <div class="tp-meta-k">${escapeHtml(opts.partyTitle)}</div>
        ${showPartyName ? `<div class="tp-inv-party-name">${escapeHtml(displayPartyName)}</div>` : ''}
        ${showPartyAddr
          ? displayPartyAddr
            ? `<div class="tp-inv-line" style="white-space: pre-line;">${escapeHtml(displayPartyAddr)}</div>`
            : `<div class="tp-inv-line tp-muted-line">Address: —</div>`
          : ''}
        ${v?.party_vat_no ? `<div class="tp-inv-line">VAT/BIN/TIN: ${escapeHtml(v.party_vat_no)}</div>` : ''}
        ${v?.party_contact_name ? `<div class="tp-inv-line">Attn: ${escapeHtml(v.party_contact_name)}</div>` : ''}
        ${partyContactParts.length > 0 ? `<div class="tp-inv-line">${partyContactParts.join(' &nbsp;|&nbsp; ')}</div>` : ''}
      </div>
      ${hasConsignee ? `
        <div class="tp-consignee-col">
          <div class="tp-meta-k">${escapeHtml(shipToLabel)}</div>
          ${showShipToName && consigneeNameVal ? `<div class="tp-inv-party-name">${escapeHtml(consigneeNameVal)}</div>` : ''}
          ${showShipToAddr && consigneeAddrVal
            ? `<div class="tp-inv-line" style="white-space: pre-line;">${escapeHtml(consigneeAddrVal)}</div>`
            : ''}
          ${showShipToPhone && consigneePhoneVal ? `<div class="tp-inv-line">Phone: ${escapeHtml(consigneePhoneVal)}</div>` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

function renderTallyFooterBoxHtml(opts: {
  companyName: string;
  settings: any;
  wordsLabel?: string;
  wordsAmount?: number;
  currency?: string;
  narration?: string;
  certificationText?: string;
  declarationText?: string;
  sigLabels?: string[];
  showEoe?: boolean;
}): string {
  const {
    companyName,
    settings,
    wordsLabel = 'Amount Chargeable (in words)',
    wordsAmount,
    currency = '৳',
    narration = '',
    certificationText = '',
    declarationText = '',
    sigLabels = ['Authorised Signatory'],
    showEoe = true
  } = opts;

  const showSig =
    !(
      settings?.showSignature1 === false &&
      settings?.showSignature2 === false &&
      settings?.showSignature3 === false
    ) && sigLabels.length > 0;

  return `
    <div class="tp-card tp-words-card">
      ${wordsAmount !== undefined ? `
        <div class="tp-inv-words-row">
          <div style="min-width: 0; flex: 1;">
            <div class="tp-meta-k">${escapeHtml(wordsLabel)}</div>
            <div class="tp-words-value">${escapeHtml(convertNumberToWords(Number(wordsAmount) || 0, currency))}</div>
          </div>
          <div class="tp-eoe"${showEoe ? '' : ' style="visibility: hidden;" aria-hidden="true"'}>E. &amp; O.E.</div>
        </div>
      ` : ''}
      ${certificationText ? `
        <div class="tp-inv-narration-row${wordsAmount !== undefined ? '' : ' tp-no-border-top'}">
          <span class="tp-meta-k" style="display: inline; font-weight: 700; margin-right: 4px;">Certification:</span>
          <span class="tp-cert-text">${escapeHtml(certificationText)}</span>
        </div>
      ` : ''}
      ${settings?.showPrintNarration !== false ? `
        <div class="tp-inv-narration-row">
          <span class="tp-meta-k" style="display: inline; font-weight: 700; margin-right: 4px;">Narration / Remarks:</span>
          <span class="tp-narration-text">${narration ? escapeHtml(narration) : '—'}</span>
        </div>
      ` : ''}
    </div>
    <div class="tp-card tp-sign-card">
      <div class="tp-inv-decl">
        <div class="tp-meta-k" style="text-decoration: underline; margin-bottom: 3px; font-weight: 700;${declarationText ? '' : ' visibility: hidden;'}">Declaration</div>
        <div>${declarationText ? escapeHtml(declarationText) : '&nbsp;'}</div>
      </div>
      <div class="tp-inv-sign${sigLabels.length > 1 ? ' tp-inv-sign-multi' : ''}">
        <div class="tp-sig-for"${showSig ? '' : ' style="visibility: hidden;" aria-hidden="true"'}>${companyName ? `for <strong>${escapeHtml(companyName)}</strong>` : '&nbsp;'}</div>
        <div class="tp-inv-sign-labels"${showSig ? '' : ' style="visibility: hidden;" aria-hidden="true"'}>
          ${sigLabels.map((lbl, idx) => `<span class="tp-inv-sign-label${idx === sigLabels.length - 1 ? ' tp-inv-sign-primary' : ''}">${escapeHtml(lbl)}</span>`).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderContinuationHeaderHtml(
  v: any,
  settings: any,
  companyInfo: VoucherCompanyInfo,
  headingText: string
): string {
  const vNoRaw = cleanMetaValue(v?.v_no);
  const refClean = cleanMetaValue(v?.reference_no ?? v?.ref_no);
  const mergedNoRef =
    vNoRaw && refClean && vNoRaw.toLowerCase() !== refClean.toLowerCase()
      ? `${vNoRaw} / ${refClean}`
      : (vNoRaw || refClean || '—');
  const formattedDate = formatPrintDate(v?.v_date || v?.date, settings?.dateFormat);
  return `
    <div class="tp-cont-header">
      <div class="tp-cont-header-left">
        <span class="tp-cont-title">${escapeHtml(headingText)}</span>
        <span class="tp-cont-badge">(Continued)</span>
        ${companyInfo.name ? `<span class="tp-cont-company">&middot; ${escapeHtml(companyInfo.name)}</span>` : ''}
      </div>
      <div class="tp-cont-header-right">
        <span>No.: <strong>${escapeHtml(mergedNoRef)}</strong></span>
        <span>Date: <strong>${escapeHtml(formattedDate)}</strong></span>
      </div>
    </div>
  `;
}

function buildSalesPurchaseBoxedContent(
  v: any,
  settings: any,
  companyInfo: VoucherCompanyInfo,
  headingText: string,
  footerNote: string
): { html: string; paginated: boolean; compact: boolean } {
  const vTypeLower = String(v?.v_type || '').trim().toLowerCase();
  const isOutwardParty = new Set([
    'sales',
    'delivery note',
    'sales return',
    'credit note',
    'rejection in'
  ]).has(vTypeLower);
  const isInwardParty = new Set([
    'purchase',
    'receipt note',
    'purchase return',
    'debit note',
    'rejection out'
  ]).has(vTypeLower);
  const partyTitle = isOutwardParty
    ? 'Buyer (Bill to)'
    : isInwardParty
      ? 'Supplier (Bill from)'
      : getVoucherPartyLabel(v?.v_type || '');

  const inv: any[] = Array.isArray(v?.inventory) ? v.inventory : [];
  const safeTotal = Number(v?.total_amount) || 0;
  const displayCurrency = v?.currency || '৳';
  const declarationText =
    v?.declaration ||
    settings?.printDeclaration ||
    (vTypeLower === 'purchase'
      ? 'We declare that this voucher shows the actual purchase price of the goods received and that all particulars are true and correct.'
      : 'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.');

  const headerHtml = renderTallyBoxedHeaderHtml(v, settings, companyInfo, {
    partyTitle,
    primaryNoLabel: vTypeLower === 'sales' ? 'Invoice No.' : 'Voucher No.',
    showPartyAddress: true
  });
  const footerBoxHtml = renderTallyFooterBoxHtml({
    companyName: companyInfo.name,
    settings,
    wordsLabel: 'Amount Chargeable (in words)',
    wordsAmount: safeTotal,
    currency: displayCurrency,
    narration: v?.narration || '',
    declarationText,
    sigLabels: ['Authorised Signatory'],
    showEoe: true
  });

  const hasAnyAdditionalDesc =
    inv.length > 0 &&
    isAdditionalItemDescEnabled(settings) &&
    inv.some((item: any) => Boolean(getItemAdditionalDesc(item, settings)));

  if (hasAnyAdditionalDesc) {
    const subtotal = inv.reduce((s, item) => s + (Number(item.amount) || 0), 0);
    const rawDisc = Number(v?.discount_amount) || 0;
    const effectiveDiscount =
      v?.discount_type === 'percent' ? Number(((subtotal * rawDisc) / 100).toFixed(2)) : rawDisc;
    const taxAmount = Number(v?.tax_amount) || 0;
    const hasBreakdownRows = effectiveDiscount > 0 || taxAmount > 0;
    const breakdownRowCount =
      (hasBreakdownRows ? 1 : 0) + (effectiveDiscount > 0 ? 1 : 0) + (taxAmount > 0 ? 1 : 0);
    const distinctUnitsCount = new Set(
      inv.map((item: any) => String(item?.unit || '').trim().toLowerCase()).filter(Boolean)
    ).size;

    // Estimate actual Page 1 header & final footer heights dynamically so Page 1 fits maximally
    const extraMetaRows =
      (v?.order_no ? 1 : 0) +
      (v?.supplier_invoice_no && v.supplier_invoice_no !== cleanMetaValue(v?.v_no) ? 1 : 0) +
      (v?.salesperson_name ? 1 : 0) +
      (v?.bank_name ? 1 : 0) +
      (v?.cheque_no ? 1 : 0) +
      ((Number(v?.exchange_rate) || 1) !== 1 ? 1 : 0);
    const companyAddrLines = companyInfo.address ? estimateWrappedLineCount(companyInfo.address, 42) : 0;
    const partyAddrLines = v?.party_address ? estimateWrappedLineCount(v.party_address, 40) : 1;
    const consigneeAddrLines = v?.consignee_address ? estimateWrappedLineCount(v.consignee_address, 36) : 0;
    const page1HeaderOverheadPx =
      276 +
      Math.ceil(extraMetaRows / 2) * 48 +
      Math.max(0, companyAddrLines - 2) * 15 +
      Math.max(0, Math.max(partyAddrLines, consigneeAddrLines) - 2) * 15;

    const showNarration = settings?.showPrintNarration !== false;
    const narrationLines = showNarration && v?.narration ? estimateWrappedLineCount(v.narration, 92) : 0;
    const finalFooterOverheadPx =
      286 + (showNarration ? Math.max(0, narrationLines - 1) * 15 : -30);

    const paginationResult = paginateInventoryItemsWithDescriptions(inv, settings, {
      hasBreakdownRows,
      breakdownRowCount,
      extraTotalLines: distinctUnitsCount > 1 ? distinctUnitsCount - 1 : 0,
      page1HeaderOverheadPx,
      finalFooterOverheadPx
    });
    const { pages, compact } = paginationResult;

    if (pages.length > 1) {
      const renderedPages = pages
        .map((page, pageIdx) => {
          const isFirst = pageIdx === 0;
          const isLast = pageIdx === pages.length - 1;
          const pageHeader = isFirst
            ? `<div class="voucher-title-wrap tp-inv-title-wrap"><span class="voucher-title-text">${escapeHtml(headingText)}</span></div>${headerHtml}`
            : renderContinuationHeaderHtml(v, settings, companyInfo, headingText);
          const pageTable = renderInventoryTableHtml(v, settings, false, {
            sliceItems: page.items,
            startIndex: page.startIndex,
            showSummaryFooter: isLast,
            continuationNotice: !isLast
          });
          return `
            <div class="voucher-page${!isLast ? ' voucher-page-break' : ''}">
              <div class="voucher-main">
                ${pageHeader}
                ${pageTable}
                ${isLast ? footerBoxHtml : ''}
              </div>
              ${isLast ? `<div class="voucher-footer"${footerNote ? '' : ' style="visibility: hidden;" aria-hidden="true"'}><div class="voucher-footer-thanks">${footerNote || '&nbsp;'}</div></div>` : ''}
            </div>
          `;
        })
        .join('');
      return { html: renderedPages, paginated: true, compact: false };
    }

    if (compact) {
      const tableHtml =
        inv.length > 0
          ? renderInventoryTableHtml(v, settings, false)
          : renderAccountingTableHtml(v, settings, { attached: false, includeNarrationRow: false });
      return {
        html: `${headerHtml}${tableHtml}${footerBoxHtml}`,
        paginated: false,
        compact: true
      };
    }
  }

  const tableHtml =
    inv.length > 0
      ? renderInventoryTableHtml(v, settings, false)
      : renderAccountingTableHtml(v, settings, { attached: false, includeNarrationRow: false });

  return {
    html: `${headerHtml}${tableHtml}${footerBoxHtml}`,
    paginated: false,
    compact: false
  };
}

export function getSalesVoucherHtml(voucher: any, settings: any = {}) {
  const v = normalizeVoucherForExport(voucher, resolveCurrencyDisplaySymbol(settings?.baseCurrencySymbol || voucher?.currency, settings)) || {};
  return `${getVoucherMetaHtml(v, getVoucherPartyLabel(v.v_type || 'Sales'), settings)}${v.inventory.length > 0 ? renderInventoryTableHtml(v, settings) : renderAccountingTableHtml(v, settings)}`;
}

export function getPurchaseVoucherHtml(voucher: any, settings: any = {}) {
  const v = normalizeVoucherForExport(voucher, resolveCurrencyDisplaySymbol(settings?.baseCurrencySymbol || voucher?.currency, settings)) || {};
  return `${getVoucherMetaHtml(v, getVoucherPartyLabel(v.v_type || 'Purchase'), settings)}${v.inventory.length > 0 ? renderInventoryTableHtml(v, settings) : renderAccountingTableHtml(v, settings)}`;
}

export function getPaymentVoucherHtml(voucher: any, settings: any = {}) {
  const v = normalizeVoucherForExport(voucher, resolveCurrencyDisplaySymbol(settings?.baseCurrencySymbol || voucher?.currency, settings)) || {};
  return `${renderTallyNoDateBarHtml(v, settings)}${renderPaymentReceiptTableHtml(v, settings, true)}`;
}

export function getReceiptVoucherHtml(voucher: any, settings: any = {}) {
  const v = normalizeVoucherForExport(voucher, resolveCurrencyDisplaySymbol(settings?.baseCurrencySymbol || voucher?.currency, settings)) || {};
  return `${renderTallyNoDateBarHtml(v, settings)}${renderPaymentReceiptTableHtml(v, settings, false)}`;
}

export function getJournalVoucherHtml(voucher: any, settings: any = {}) {
  const v = normalizeVoucherForExport(voucher, resolveCurrencyDisplaySymbol(settings?.baseCurrencySymbol || voucher?.currency, settings)) || {};
  return `${renderTallyNoDateBarHtml(v, settings)}${renderAccountingTableHtml(v, settings)}`;
}

export function getStockJournalVoucherHtml(voucher: any, settings: any = {}) {
  const v = normalizeVoucherForExport(voucher, resolveCurrencyDisplaySymbol(settings?.baseCurrencySymbol || voucher?.currency, settings)) || {};
  const curr = escapeHtml(v.currency || '৳');
  const inv: any[] = Array.isArray(v.inventory) ? v.inventory : [];
  const consumption = inv.filter((i: any) => {
    const et = String(i.entry_type || '').toLowerCase();
    const mt = String(i.m_type || '').toLowerCase();
    return et === 'consumption' || (!et && mt === 'outward');
  });
  const production = inv.filter((i: any) => {
    const et = String(i.entry_type || '').toLowerCase();
    const mt = String(i.m_type || '').toLowerCase();
    return et === 'production' || (!et && mt === 'inward');
  });
  const other = inv.filter((i: any) => !consumption.includes(i) && !production.includes(i));

  return `
    ${renderTallyNoDateBarHtml(v, settings)}
    ${renderStockJournalSectionHtml('Source (Consumption)', consumption, curr, settings)}
    ${renderStockJournalSectionHtml('Destination (Production)', production, curr, settings)}
    ${other.length > 0 ? renderStockJournalSectionHtml('Other Stock Items', other, curr, settings) : ''}
  `;
}

export function buildVoucherPrintHtml(
  voucher: any,
  settings: any = {},
  company?: any,
  lookups?: VoucherExportLookups
): string {
  const baseCurrency = resolveCurrencyDisplaySymbol(settings?.baseCurrencySymbol || voucher?.currency || '৳', settings);
  const v = normalizeVoucherForExport(voucher, baseCurrency, lookups) || {};
  const vType = String(v.v_type || 'Voucher').trim() || 'Voucher';
  const vTypeLower = vType.toLowerCase();
  const inv: any[] = Array.isArray(v.inventory) ? v.inventory : [];

  const hasStockJournalRows =
    vTypeLower === 'stock journal' ||
    inv.some((i: any) => {
      const et = String(i?.entry_type || '').toLowerCase();
      return et === 'consumption' || et === 'production';
    });
  const isPhysicalStock = vTypeLower === 'physical stock';
  const isPayment = vTypeLower === 'payment';
  const isReceipt = vTypeLower === 'receipt';
  const isSalesPurchase =
    !hasStockJournalRows &&
    !isPhysicalStock &&
    (INVENTORY_VOUCHER_TYPE_SET.has(vTypeLower) || inv.length > 0);

  const legal = resolveCompanyLegalIdentity(settings, company);
  const companyInfo = {
    name: legal.companyName || '',
    address: legal.companyAddress || '',
    vat: String(legal.vatBinTin || company?.vat_no || '').trim(),
    phone: String(legal.printPhone || company?.phone || '').trim(),
    email: String(legal.printEmail || company?.email || '').trim(),
    website: String(legal.printWebsite || company?.website || '').trim(),
    logoUrl: sanitizeAssetUrl(legal.companyLogo || company?.logo_url || company?.logo || ''),
    printHeader: legal.printHeader || ''
  };

  const logoHtml = companyInfo.logoUrl
    ? `<div class="logo-box"><img src="${escapeHtml(companyInfo.logoUrl)}" referrerPolicy="no-referrer" alt="Logo" /></div>`
    : '';
  const logoSpacerHtml = companyInfo.logoUrl
    ? `<div class="logo-spacer" aria-hidden="true"></div>`
    : '';

  const contactParts: string[] = [];
  if (settings?.showPrintPhone !== false && companyInfo.phone) contactParts.push(`Phone: ${escapeHtml(companyInfo.phone)}`);
  if (settings?.showPrintEmail !== false && companyInfo.email) contactParts.push(`Email: ${escapeHtml(companyInfo.email)}`);
  if (settings?.showPrintWebsite !== false && companyInfo.website) contactParts.push(`Web: ${escapeHtml(companyInfo.website)}`);

  const headingText = getVoucherHeadingText(vType);
  const docTitle = `${headingText}${v.v_no ? ` - ${v.v_no}` : ''}`;
  const displayCurrency = v.currency || baseCurrency;
  const safeTotal = Number(v.total_amount) || 0;

  const centeredHeaderHtml = `
    <div class="voucher-header">
      ${logoHtml}
      <div class="header-center">
        ${companyInfo.name ? `<h1 class="company-name">${escapeHtml(companyInfo.name)}</h1>` : ''}
        ${companyInfo.address ? `<div class="company-info" style="white-space: pre-line;">${escapeHtml(companyInfo.address)}</div>` : ''}
        ${companyInfo.vat ? `<div class="company-info">VAT/BIN/TIN: ${escapeHtml(companyInfo.vat)}</div>` : ''}
        ${contactParts.length > 0 ? `<div class="company-info">${contactParts.join(' &nbsp;|&nbsp; ')}</div>` : ''}
        ${settings?.showPrintHeader !== false && companyInfo.printHeader ? `<div class="print-header-note">${escapeHtml(companyInfo.printHeader)}</div>` : ''}
      </div>
      ${logoSpacerHtml}
    </div>
    <div class="voucher-title-wrap">
      <span class="voucher-title-text">${escapeHtml(headingText)}</span>
    </div>
  `;

  const unifiedTitleHtml = `
    <div class="voucher-title-wrap tp-inv-title-wrap">
      <span class="voucher-title-text">${escapeHtml(headingText)}</span>
    </div>
  `;

  const footerNote = escapeHtml(resolvePrintFooterText(settings, legal));

  let mainContentHtml = '';
  let paginatedVoucherHtml = '';
  let compactVoucher = false;
  if (isSalesPurchase) {
    const builtSalesPurchase = buildSalesPurchaseBoxedContent(
      v,
      settings,
      companyInfo,
      headingText,
      footerNote
    );
    compactVoucher = builtSalesPurchase.compact;
    if (builtSalesPurchase.paginated) {
      paginatedVoucherHtml = builtSalesPurchase.html;
    } else {
      mainContentHtml = `
        ${unifiedTitleHtml}
        ${builtSalesPurchase.html}
      `;
    }
  } else if (hasStockJournalRows) {
    const curr = escapeHtml(displayCurrency);
    const consumption = inv.filter((i: any) => {
      const et = String(i.entry_type || '').toLowerCase();
      const mt = String(i.m_type || '').toLowerCase();
      return et === 'consumption' || (!et && mt === 'outward');
    });
    const production = inv.filter((i: any) => {
      const et = String(i.entry_type || '').toLowerCase();
      const mt = String(i.m_type || '').toLowerCase();
      return et === 'production' || (!et && mt === 'inward');
    });
    const other = inv.filter((i: any) => !consumption.includes(i) && !production.includes(i));
    const consTotal = consumption.reduce((s, item) => s + (Number(item.amount) || 0), 0);
    const prodTotal = production.reduce((s, item) => s + (Number(item.amount) || 0), 0);
    const wordsTotal = Math.max(consTotal, prodTotal, safeTotal);

    mainContentHtml = `
      ${unifiedTitleHtml}
      ${renderTallyBoxedHeaderHtml(v, settings, companyInfo, {
        partyTitle: 'Transfer / Particulars',
        primaryNoLabel: 'Voucher No.',
        showPartyAddress: false
      })}
      <div class="sj-sections-wrap">
        ${renderStockJournalSectionHtml('CONSUMPTION (SOURCE)', consumption, curr, settings, false)}
        ${renderStockJournalSectionHtml('PRODUCTION (DESTINATION)', production, curr, settings, false)}
        ${other.length > 0 ? renderStockJournalSectionHtml('OTHER STOCK ITEMS', other, curr, settings, false) : ''}
      </div>
      ${renderTallyFooterBoxHtml({
        companyName: companyInfo.name,
        settings,
        wordsLabel: 'Amount (in words)',
        wordsAmount: wordsTotal,
        currency: displayCurrency,
        narration: v.narration || '',
        declarationText:
          v?.declaration ||
          settings?.printDeclaration ||
          'Stock quantities transferred between source consumption and destination production have been duly verified.',
        sigLabels: ['Checked by', 'Verified by', 'Authorised Signatory'],
        showEoe: false
      })}
    `;
  } else if (isPhysicalStock) {
    mainContentHtml = `
      ${unifiedTitleHtml}
      ${renderTallyBoxedHeaderHtml(v, settings, companyInfo, {
        partyTitle: 'Verification Summary / Location',
        primaryNoLabel: 'Voucher No.',
        showPartyAddress: false
      })}
      ${renderPhysicalStockSummaryHtml(v)}
      ${renderPhysicalStockTableHtml(v, settings, false)}
      ${renderTallyFooterBoxHtml({
        companyName: companyInfo.name,
        settings,
        certificationText: 'Certified that the physical stock quantities stated above have been physically counted, verified, and reconciled against records.',
        narration: v.narration || '',
        declarationText:
          v?.declaration ||
          settings?.printDeclaration ||
          'All physical stock verification entries recorded above are true and correct to the best of our knowledge.',
        sigLabels: ['Checked by', 'Verified by', 'Authorised Signatory'],
        showEoe: false
      })}
    `;
  } else if (isPayment || isReceipt) {
    const entries: any[] = Array.isArray(v.entries) ? v.entries : [];
    const primarySum = entries
      .filter((e: any) => (isPayment ? (Number(e.debit) || 0) > 0 : (Number(e.credit) || 0) > 0))
      .reduce((s, e) => s + (isPayment ? Number(e.debit) || 0 : Number(e.credit) || 0), 0);
    const totalDebit = entries.reduce((s, e) => s + (Number(e.debit) || 0), 0);
    const totalCredit = entries.reduce((s, e) => s + (Number(e.credit) || 0), 0);
    const wordsTotal = primarySum > 0 ? primarySum : Math.max(totalDebit, totalCredit, safeTotal);
    const sigLabels = isPayment
      ? ["Receiver's Signature", 'Authorised Signatory']
      : ['Authorised Signatory'];

    mainContentHtml = `
      ${unifiedTitleHtml}
      ${renderTallyBoxedHeaderHtml(v, settings, companyInfo, {
        partyTitle: isPayment ? 'Payee (Paid to)' : 'Received From',
        primaryNoLabel: 'Voucher No.',
        showPartyAddress: true
      })}
      ${renderPaymentReceiptTableHtml(v, settings, isPayment, false)}
      ${renderTallyFooterBoxHtml({
        companyName: companyInfo.name,
        settings,
        wordsLabel: 'Amount (in words)',
        wordsAmount: wordsTotal,
        currency: displayCurrency,
        narration: v.narration || '',
        declarationText:
          v?.declaration ||
          settings?.printDeclaration ||
          (isPayment
            ? 'We acknowledge that the above payment has been duly disbursed and recorded against the specified ledger account(s).'
            : 'We acknowledge receipt of the above sum with thanks, subject to realization in case of cheque/instrument.'),
        sigLabels,
        showEoe: true
      })}
    `;
  } else {
    // Contra, Journal, and any other double-entry accounting voucher
    const isContra = vTypeLower === 'contra';
    const entries: any[] = Array.isArray(v.entries) ? v.entries : [];
    const totalDebit = entries.reduce((s, e) => s + (Number(e.debit) || 0), 0);
    const totalCredit = entries.reduce((s, e) => s + (Number(e.credit) || 0), 0);
    const wordsTotal = Math.max(totalDebit, totalCredit, safeTotal);

    mainContentHtml = `
      ${unifiedTitleHtml}
      ${renderTallyBoxedHeaderHtml(v, settings, companyInfo, {
        partyTitle: isContra ? 'Account / Transfer Particulars' : 'Particulars / Ledger Summary',
        primaryNoLabel: 'Voucher No.',
        showPartyAddress: false
      })}
      ${renderAccountingTableHtml(v, settings, {
        attached: false,
        includeNarrationRow: false,
        mode: isContra ? 'contra' : 'journal'
      })}
      ${renderTallyFooterBoxHtml({
        companyName: companyInfo.name,
        settings,
        wordsLabel: 'Amount (in words)',
        wordsAmount: wordsTotal,
        currency: displayCurrency,
        narration: v.narration || '',
        declarationText: v?.declaration || settings?.printDeclaration || '',
        sigLabels: ['Prepared by', 'Authorised Signatory'],
        showEoe: false
      })}
    `;
  }

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(docTitle)}</title>
        ${PRINT_FONTS_LINK_TAG}
        <style>
          * { box-sizing: border-box; }
          @page {
            size: A4 portrait;
            margin: 8mm;
            @top-right {
              content: "Page " counter(page) " of " counter(pages);
              font-size: 7.5px;
              font-weight: 600;
              color: #4b5563;
              font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', Arial, sans-serif;
            }
          }
          html, body {
            margin: 0 auto;
            padding: 0;
            width: 794px;
            max-width: 794px;
            height: auto;
            min-height: 0;
            background: #ffffff;
            color: #111827;
            font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
            font-size: 12px;
            line-height: 1.44;
            overflow-x: hidden;
          }
          body {
            padding: 8mm;
          }
          .tabular-nums {
            font-variant-numeric: tabular-nums;
          }
          .voucher-doc {
            width: 100%;
            max-width: 100%;
            height: auto;
            min-height: 1044px;
            max-height: none;
            overflow-x: hidden;
            display: flex;
            flex-direction: column;
            page-break-after: avoid;
            break-after: avoid;
          }
          .voucher-main {
            width: 100%;
            flex: 1 1 auto;
            display: flex;
            flex-direction: column;
            min-height: 0;
          }
          .voucher-header {
            display: flex;
            align-items: center;
            justify-content: center;
            padding-bottom: 6px;
            margin-bottom: 6px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .logo-box, .logo-spacer {
            width: 50px;
            height: 50px;
            flex-shrink: 0;
          }
          .logo-box {
            margin-right: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .logo-spacer {
            margin-left: 12px;
          }
          .logo-box img {
            max-width: 100%;
            max-height: 100%;
            object-fit: contain;
          }
          .header-center {
            flex: 1;
            text-align: center;
            min-width: 0;
          }
          .company-name {
            font-size: 14.5px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.3px;
            color: #0f172a;
            margin: 0;
            line-height: 1.2;
          }
          .company-info {
            font-size: 8.4px;
            color: #334155;
            margin-top: 1.5px;
            line-height: 1.3;
          }
          .print-header-note {
            font-size: 7.9px;
            font-style: italic;
            color: #475569;
            margin-top: 2px;
          }
          .voucher-title-wrap {
            text-align: center;
            margin: 0 0 14px 0;
            page-break-after: avoid;
            break-after: avoid;
          }
          .tp-inv-title-wrap {
            margin: 0 0 14px 0;
          }
          .voucher-title-text {
            display: inline-block;
            font-size: 16.5px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 1px;
            color: #0f172a;
            border-bottom: 1.25px solid #334155;
            padding: 0 18px 3px 18px;
          }
          .tp-nodate-bar {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
            font-size: 8.8px;
            color: #0f172a;
            margin: 4px 0 5px 0;
            padding: 0 2px;
            page-break-after: avoid;
            break-after: avoid;
          }
          .tp-bar-group {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 14px;
            font-variant-numeric: tabular-nums;
          }
          .tp-bar-right {
            justify-content: flex-end;
            text-align: right;
          }
          .tp-bar-sub {
            font-size: 8.2px;
            color: #334155;
          }
          /* Option-Safe Segmented 6-Block Cards */
          .tp-card {
            border: 0.75px solid #334155;
            width: 100%;
            margin: 0 0 8px 0;
            background: #ffffff;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .tp-company-meta-card,
          .tp-inv-header {
            display: flex;
            align-items: stretch;
            width: 100%;
            page-break-inside: avoid;
            break-inside: avoid;
            page-break-after: avoid;
            break-after: avoid;
          }
          .tp-inv-left {
            width: 52%;
            border-right: 0.6px solid #64748b;
            display: flex;
            flex-direction: column;
            min-width: 0;
          }
          .tp-inv-right {
            width: 48%;
            min-width: 0;
            display: flex;
            flex-direction: column;
          }
          .tp-inv-party-block {
            display: flex;
            align-items: flex-start;
            gap: 12px;
            padding: 13px 15px;
            flex: 1 0 auto;
          }
          .tp-company-text-slot {
            flex: 1;
            min-width: 0;
          }
          .tp-contact-slot {
            min-height: 26px;
            margin-top: 2px;
          }
          .tp-party-card {
            padding: 11px 15px;
            min-height: 66px;
            page-break-after: avoid;
            break-after: avoid;
          }
          .tp-party-inner {
            min-width: 0;
            width: 100%;
          }
          .tp-consignee-inner {
            margin-top: 8px;
            padding-top: 7px;
            border-top: 0.6px dashed #cbd5e1;
            min-width: 0;
            width: 100%;
          }
          .tp-party-card-split {
            display: flex;
            flex-direction: row;
            align-items: stretch;
            padding: 0 !important;
            gap: 0;
          }
          .tp-party-col {
            width: 52%;
            padding: 11px 15px;
            min-width: 0;
            box-sizing: border-box;
          }
          .tp-consignee-col {
            width: 48%;
            padding: 11px 15px;
            border-left: 0.6px solid #64748b;
            min-width: 0;
            box-sizing: border-box;
          }
          .tp-inv-buyer-block {
            flex: 1 0 auto;
          }
          .tp-inv-divider {
            border-top: 0.6px solid #64748b;
          }
          .tp-inv-logo {
            width: 52px;
            height: 52px;
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .tp-inv-logo img {
            max-width: 100%;
            max-height: 100%;
            object-fit: contain;
          }
          .tp-inv-company-name {
            font-size: 15.5px;
            font-weight: 800;
            color: #0f172a;
            line-height: 1.25;
            word-break: break-word;
          }
          .tp-inv-party-name {
            font-size: 13px;
            font-weight: 700;
            color: #0f172a;
            line-height: 1.28;
            margin-top: 2px;
            word-break: break-word;
          }
          .tp-inv-line {
            font-size: 11px;
            color: #334155;
            line-height: 1.38;
            margin-top: 2px;
            word-break: break-word;
          }
          .tp-muted-line {
            color: #64748b;
          }
          .tp-inv-note {
            font-size: 10px;
            font-style: italic;
            color: #475569;
            margin-top: 3px;
          }
          table.tp-inv-meta-table {
            width: 100%;
            height: 100%;
            border-collapse: collapse;
            margin: 0;
            table-layout: fixed;
          }
          table.tp-inv-meta-table td.tp-meta-cell {
            border-right: 0.6px solid #94a3b8;
            border-bottom: 0.6px solid #94a3b8;
            padding: 11px 13px;
            vertical-align: middle !important;
            width: 50%;
            min-width: 0;
            overflow: hidden;
          }
          table.tp-inv-meta-table td.tp-meta-cell:last-child {
            border-right: none;
          }
          table.tp-inv-meta-table tbody tr:last-child td.tp-meta-cell {
            border-bottom: none;
          }
          .tp-meta-k {
            font-size: 10px;
            color: #475569;
            line-height: 1.24;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 100%;
          }
          .tp-meta-v {
            display: block;
            font-size: 11.8px;
            font-weight: 700;
            color: #0f172a;
            line-height: 1.32;
            margin-top: 2px;
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 100%;
          }
          /* Physical Stock Verification Summary Strip */
          .tp-verify-summary {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            border: 0.75px solid #334155;
            margin: 0 0 8px 0;
            background: #f8fafc;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .tp-verify-cell {
            padding: 9px 12px;
            border-right: 0.6px solid #94a3b8;
          }
          .tp-verify-cell:last-child {
            border-right: none;
          }
          /* Tables (Rule 2: Flex-Fill Middle Card with Natural Row Heights & Pinned Total Row) */
          .sj-sections-wrap {
            flex: 1 1 auto;
            display: flex;
            flex-direction: column;
            gap: 8px;
            margin: 0 0 8px 0;
            min-height: 0;
          }
          .sj-section,
          .sj-section-attached {
            flex: 1 1 auto;
            display: flex;
            flex-direction: column;
            margin: 0;
            min-height: 0;
          }
          .sj-heading {
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.6px;
            color: #0f172a;
            background: #f1f5f9;
            border: 0.75px solid #334155;
            border-bottom: none;
            padding: 7px 12px;
            text-align: center;
            page-break-after: avoid;
            break-after: avoid;
          }
          .tp-attached-heading {
            margin-top: 0;
          }
          .tp-table-fill-zone {
            flex: 1 1 auto;
            display: flex;
            flex-direction: column;
            border: 0.75px solid #334155;
            background: #ffffff;
            margin: 0 0 8px 0;
            min-height: 140px;
            overflow: visible;
          }
          .sj-fill-card {
            margin-bottom: 0;
            min-height: 110px;
          }
          .tp-table-fill-spacer {
            flex: 1 1 auto;
            min-height: 0;
          }
          table.data-table {
            width: 100%;
            max-width: 100%;
            border-collapse: collapse;
            margin: 0;
            table-layout: fixed;
          }
          table.tp-attached-top {
            margin-top: 0;
            margin-bottom: 0;
          }
          .sj-section table.data-table,
          .sj-table {
            margin-bottom: 0;
          }
          table.data-table thead {
            display: table-header-group;
          }
          table.data-table tfoot {
            display: table-row-group;
          }
          table.data-table tr {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .tp-table-fill-zone table.tp-inner-items-table th:first-child,
          .tp-table-fill-zone table.tp-inner-items-table td:first-child,
          .tp-table-fill-zone table.tp-inner-total-table td:first-child {
            border-left: none;
          }
          .tp-table-fill-zone table.tp-inner-items-table th:last-child,
          .tp-table-fill-zone table.tp-inner-items-table td:last-child,
          .tp-table-fill-zone table.tp-inner-total-table td:last-child {
            border-right: none;
          }
          .tp-table-fill-zone table.tp-inner-items-table thead tr:first-child th {
            border-top: none;
          }
          .tp-table-fill-zone table.tp-inner-total-table tr:first-child td {
            border-top: 0.75px solid #334155;
          }
          .tp-table-fill-zone table.tp-inner-total-table tr.grand-total-row td {
            border-bottom: none;
            border-top: 0.75px solid #334155;
          }
          table.data-table th, table.data-table td,
          table.tp-inner-items-table th, table.tp-inner-items-table td {
            border: 0.6px solid #94a3b8;
            padding: 7.5px 9px;
            font-size: 11.6px;
            vertical-align: middle !important;
            line-height: 1.24;
            color: #0f172a;
          }
          table.data-table th,
          table.tp-inner-items-table th {
            background: #f8fafc;
            border-color: #475569;
            font-size: 10.6px;
            font-weight: 700;
            color: #0f172a;
            text-align: left;
            padding: 8px 9px;
          }
          .tp-diff-pos {
            color: #15803d !important;
            font-weight: 600;
          }
          .tp-diff-neg {
            color: #b91c1c !important;
            font-weight: 600;
          }
          .tp-drcr {
            font-size: 10px;
            font-weight: 700;
            color: #334155;
          }
          .tp-narration-text {
            font-size: 11px;
            font-style: italic;
            color: #334155;
            white-space: pre-wrap;
            word-break: break-word;
          }
          .tp-cert-text {
            font-size: 10.8px;
            color: #334155;
          }
          .tp-words-value {
            font-size: 11.4px;
            font-weight: 700;
            color: #0f172a;
            text-transform: capitalize;
            margin-top: 2px;
            line-height: 1.34;
            white-space: normal;
            word-break: normal;
            overflow-wrap: normal;
            hyphens: none;
            max-height: calc(1.34em * 2 + 2px);
            overflow: hidden;
          }
          .desc-cell {
            text-align: left;
            word-break: break-word;
            overflow-wrap: break-word;
          }
          .item-title {
            font-weight: 700;
            color: #0f172a;
          }
          .subline {
            font-size: 9.8px;
            color: #475569;
            margin-top: 1.5px;
            line-height: 1.22;
          }
          .item-additional-desc {
            font-size: 9.6px;
            color: #334155;
            margin-top: 2px;
            line-height: 1.25;
            white-space: normal;
            word-break: break-word;
            overflow-wrap: break-word;
          }
          .voucher-main > .voucher-title-wrap,
          .voucher-main > .tp-company-meta-card,
          .voucher-main > .tp-party-card,
          .voucher-main > .tp-cont-header,
          .voucher-main > .tp-words-card,
          .voucher-main > .tp-sign-card {
            flex-shrink: 0;
          }
          .voucher-page {
            width: 100%;
            max-width: 100%;
            height: auto;
            min-height: 980px;
            display: flex;
            flex-direction: column;
          }
          .voucher-page-break {
            page-break-after: always;
            break-after: page;
            margin-bottom: 12px;
          }
          .voucher-desc-compact .tp-inv-title-wrap {
            margin: 0 0 8px 0;
          }
          .voucher-desc-compact .tp-card {
            margin: 0 0 5px 0;
          }
          .voucher-desc-compact .tp-inv-party-block {
            padding: 9px 12px;
          }
          .voucher-desc-compact .tp-party-card,
          .voucher-desc-compact .tp-party-col,
          .voucher-desc-compact .tp-consignee-col {
            padding: 8px 12px;
            min-height: 50px;
          }
          .voucher-desc-compact table.tp-inv-meta-table td.tp-meta-cell {
            padding: 7px 10px;
          }
          .voucher-desc-compact .tp-table-fill-zone {
            margin: 0 0 6px 0;
          }
          .voucher-desc-compact table.data-table th,
          .voucher-desc-compact table.data-table td,
          .voucher-desc-compact table.tp-inner-items-table th,
          .voucher-desc-compact table.tp-inner-items-table td {
            padding: 4px 8px;
            font-size: 10.6px;
            line-height: 1.16;
          }
          .voucher-desc-compact table.data-table th,
          .voucher-desc-compact table.tp-inner-items-table th {
            padding: 5.5px 8px;
            font-size: 10px;
          }
          .voucher-desc-compact .item-additional-desc {
            font-size: 8.7px;
            line-height: 1.13;
            margin-top: 1px;
          }
          .voucher-desc-compact .subline {
            font-size: 8.8px;
            line-height: 1.12;
            margin-top: 1px;
          }
          .voucher-desc-compact tr.summary-row td {
            padding: 4px 8px;
            font-size: 10.4px;
          }
          .voucher-desc-compact tr.grand-total-row td {
            padding: 5px 8px;
            font-size: 11px;
          }
          .voucher-desc-compact .tp-inv-words-row {
            padding: 7px 12px;
          }
          .voucher-desc-compact .tp-inv-narration-row {
            padding: 5px 12px;
          }
          .voucher-desc-compact .tp-inv-decl,
          .voucher-desc-compact .tp-inv-sign {
            padding: 8px 12px;
            min-height: 92px;
          }
          .voucher-desc-compact .tp-sig-for {
            margin-bottom: 36px;
          }
          .voucher-desc-compact .voucher-footer {
            margin-top: 6px;
            padding-top: 5px;
            min-height: 22px;
          }
          .tp-cont-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            border: 0.75px solid #334155;
            background: #f8fafc;
            padding: 7px 12px;
            margin: 0 0 8px 0;
            page-break-after: avoid;
            break-after: avoid;
          }
          .tp-cont-header-left {
            display: flex;
            align-items: center;
            gap: 6px;
            min-width: 0;
          }
          .tp-cont-title {
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            color: #0f172a;
          }
          .tp-cont-badge {
            font-size: 9.5px;
            font-weight: 700;
            color: #475569;
            text-transform: uppercase;
          }
          .tp-cont-company {
            font-size: 10px;
            font-weight: 600;
            color: #334155;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .tp-cont-header-right {
            display: flex;
            align-items: center;
            gap: 12px;
            font-size: 10px;
            color: #334155;
            white-space: nowrap;
            flex-shrink: 0;
          }
          tr.cont-notice-row td {
            background: #f8fafc;
            font-size: 9.8px;
            font-style: italic;
            font-weight: 600;
            color: #475569;
            padding: 7px 10px !important;
            border-top: 0.75px solid #334155;
            border-bottom: none;
          }
          .curr-header {
            font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', Arial, sans-serif !important;
          }
          .nowrap-cell,
          .num-cell strong {
            white-space: nowrap !important;
          }
          .num-cell {
            text-align: right !important;
            white-space: nowrap !important;
            font-variant-numeric: tabular-nums;
            padding-right: 7px !important;
            padding-left: 5px !important;
            letter-spacing: 0;
            font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', Arial, sans-serif;
          }
          .total-qty-cell {
            white-space: nowrap !important;
            line-height: 1.28 !important;
            vertical-align: middle !important;
          }
          .text-right {
            text-align: right !important;
          }
          .text-center {
            text-align: center !important;
          }
          .font-semibold {
            font-weight: 600;
          }
          .empty-row {
            color: #64748b;
            font-style: italic;
            padding: 12px 8px !important;
          }
          tr.summary-row td {
            background: #f8fafc;
            font-weight: 600;
            color: #1e293b;
            padding: 6.5px 9px;
          }
          tr.grand-total-row td {
            background: #f8fafc;
            font-weight: 800;
            font-size: 12px;
            color: #0f172a;
            border-top: 0.75px solid #334155;
            border-bottom: 2px double #334155;
            padding: 8px 9px;
          }
          /* Segmented Block 5 (Words/Narration) & Block 6 (Declaration/Signatory) */
          .tp-words-card {
            min-height: 44px;
            max-height: 112px;
            overflow: hidden;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .tp-inv-words-row {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 14px;
            padding: 11px 15px;
          }
          .tp-eoe {
            font-size: 10px;
            font-style: italic;
            color: #475569;
            white-space: nowrap;
            flex-shrink: 0;
          }
          .tp-inv-narration-row {
            border-top: 0.6px dashed #cbd5e1;
            padding: 8px 15px;
            font-size: 11px;
          }
          .tp-no-border-top {
            border-top: none;
          }
          .tp-sign-card {
            display: flex;
            align-items: stretch;
            margin-bottom: 0;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .tp-inv-decl {
            width: 52%;
            padding: 13px 15px;
            font-size: 10.2px;
            color: #334155;
            line-height: 1.44;
            min-height: 128px;
          }
          .tp-inv-sign {
            width: 48%;
            border-left: 0.6px solid #64748b;
            padding: 13px 15px;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            align-items: flex-end;
            min-height: 128px;
          }
          .tp-inv-sign-multi {
            align-items: stretch;
          }
          .tp-inv-sign-multi .tp-sig-for {
            text-align: right;
          }
          .tp-inv-sign-labels {
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            gap: 12px;
            width: 100%;
          }
          .tp-inv-sign:not(.tp-inv-sign-multi) .tp-inv-sign-labels {
            justify-content: flex-end;
          }
          .tp-inv-sign-label {
            font-size: 10.5px;
            font-weight: 600;
            color: #334155;
            white-space: nowrap;
          }
          .tp-inv-sign-primary {
            font-weight: 700;
            color: #0f172a;
          }
          .tp-sig-for {
            font-size: 10.6px;
            color: #334155;
            margin-bottom: 66px;
            min-height: 14px;
          }
          /* Bottom Document Footer (Fixed Reserved Slot) */
          .voucher-footer {
            margin-top: 12px;
            margin-bottom: 0;
            padding-top: 8px;
            min-height: 28px;
            border-top: 0.75px solid #cbd5e1;
            width: 100%;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .voucher-footer-thanks {
            text-align: center;
            font-size: 11.4px;
            font-weight: 600;
            color: #1e293b;
            letter-spacing: 0.2px;
          }
          /* Compatibility with standalone getVoucherMetaHtml callers */
          .meta-box {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 14px;
            border: 0.75px solid #475569;
            background: #f8fafc;
            padding: 8px 12px;
            margin-bottom: 8px;
          }
          @media print {
            html, body {
              width: 100% !important;
              max-width: 100% !important;
              height: auto !important;
              min-height: 0 !important;
              margin: 0 !important;
              padding: 0 !important;
              overflow: visible !important;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .voucher-doc {
              width: 100% !important;
              max-width: 100% !important;
              height: auto !important;
              min-height: 276mm !important;
              max-height: none !important;
              display: flex !important;
              flex-direction: column !important;
            }
            .voucher-page {
              width: 100% !important;
              max-width: 100% !important;
              height: auto !important;
              min-height: 258mm !important;
              max-height: none !important;
              display: flex !important;
              flex-direction: column !important;
            }
            .voucher-page-break {
              page-break-after: always !important;
              break-after: page !important;
              margin-bottom: 0 !important;
            }
          }
        </style>
      </head>
      <body>
        ${paginatedVoucherHtml || `
          <div class="voucher-doc${compactVoucher ? ' voucher-desc-compact' : ''}">
            <div class="voucher-main">
              ${mainContentHtml}
            </div>
            <div class="voucher-footer"${footerNote ? '' : ' style="visibility: hidden;" aria-hidden="true"'}>
              <div class="voucher-footer-thanks">${footerNote || '&nbsp;'}</div>
            </div>
          </div>
        `}
      </body>
    </html>
  `;
}

export function printVoucher(
  voucher: any,
  settings: any = {},
  company?: any,
  lookups?: VoucherExportLookups
) {
  if (!voucher) return;
  executePrint(buildVoucherPrintHtml(voucher, settings, company, lookups));
}

export function printProfitAndLoss(data: any, settings: any = {}, company?: any) {
  const softwareFooter = escapeHtml(settings.appIdentity?.softwareFooterText || settings.developerContactText || DEFAULT_APP_BRANDING.softwareFooterText);
  const html = `
    <html>
      <head>
        <title>Profit & Loss A/c</title>
        <style>
          body { font-family: 'JetBrains Mono', 'Courier New', 'Hind Siliguri', 'Noto Sans Bengali', Courier, monospace; padding: 20px; color: #000; }
          .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 20px; }
          .company-name { font-size: 24px; font-weight: bold; text-transform: uppercase; }
          .company-info { font-size: 12px; margin-top: 5px; }
          .report-title { font-size: 18px; margin-top: 10px; text-decoration: underline; font-weight: bold; }
          .print-header { font-size: 12px; margin-top: 5px; font-style: italic; }
          .container { display: flex; border: 1px solid #000; }
          .side { flex: 1; border-right: 1px solid #000; }
          .side:last-child { border-right: none; }
          .side-header { background: #f2f2f2; padding: 8px; font-weight: bold; border-bottom: 1px solid #000; display: flex; justify-content: space-between; font-size: 12px; }
          .row { padding: 4px 8px; display: flex; justify-content: space-between; font-size: 11px; }
          .total-row { border-top: 1px solid #000; font-weight: bold; padding: 8px; display: flex; justify-content: space-between; font-size: 12px; }
          .signature { border-top: 1px solid #000; width: 180px; text-align: center; padding-top: 5px; font-size: 12px; font-weight: bold; text-transform: uppercase; }
          .print-footer { margin-top: 30px; text-align: center; font-size: 10px; border-top: 1px solid #ccc; padding-top: 10px; color: #666; position: relative; }
          .dev-contact {
            position: absolute;
            ${settings.developerContactAlignment === 'left' ? 'left: 0; text-align: left;' : settings.developerContactAlignment === 'right' ? 'right: 0; text-align: right;' : 'left: 0; right: 0; text-align: center;'}
            bottom: -8px;
            font-size: 7px;
            color: #999;
            line-height: 1.2;
            white-space: pre-line;
          }
          @media print { .no-print { display: none; } }
        </style>
      </head>
      <body>
        ${getHeaderHtml(settings, 'PROFIT & LOSS A/C', `For the period ended ${formatPrintDate(new Date().toISOString(), settings?.dateFormat)}`, company)}
        
        <div class="container">
          <div class="side">
            <div class="side-header"><span>Particulars</span><span>Amount</span></div>
            <div class="row"><span>Opening Stock</span><span>${data.trading.openingStock.toFixed(2)}</span></div>
            ${data.trading.purchaseGroups.map((g: any) => `<div class="row"><span>${escapeHtml(g.name)}</span><span>${Math.abs(g.balance).toFixed(2)}</span></div>`).join('')}
            ${data.trading.directExpenseGroups.map((g: any) => `<div class="row"><span>${escapeHtml(g.name)}</span><span>${Math.abs(g.balance).toFixed(2)}</span></div>`).join('')}
            ${data.grossProfit > 0 ? `<div class="row profit"><span>Gross Profit c/o</span><span>${data.grossProfit.toFixed(2)}</span></div>` : ''}
            
            <div style="height: 20px;"></div>
            <div class="side-header"><span>Indirect Expenses</span><span></span></div>
            ${data.pl.indirectExpenseGroups.map((g: any) => `<div class="row"><span>${escapeHtml(g.name)}</span><span>${Math.abs(g.balance).toFixed(2)}</span></div>`).join('')}
            ${data.netProfit > 0 ? `<div class="row profit"><span>Net Profit</span><span>${data.netProfit.toFixed(2)}</span></div>` : ''}
          </div>
          
          <div class="side">
            <div class="side-header"><span>Particulars</span><span>Amount</span></div>
            ${data.trading.salesGroups.map((g: any) => `<div class="row"><span>${escapeHtml(g.name)}</span><span>${Math.abs(g.balance).toFixed(2)}</span></div>`).join('')}
            ${data.trading.directIncomeGroups.map((g: any) => `<div class="row"><span>${escapeHtml(g.name)}</span><span>${Math.abs(g.balance).toFixed(2)}</span></div>`).join('')}
            <div class="row"><span>Closing Stock</span><span>${data.trading.closingStock.toFixed(2)}</span></div>
            ${data.grossProfit < 0 ? `<div class="row loss"><span>Gross Loss c/o</span><span>${Math.abs(data.grossProfit).toFixed(2)}</span></div>` : ''}
 
            <div style="height: 20px;"></div>
            <div class="side-header"><span>Indirect Incomes</span><span></span></div>
            <div class="row"><span>Gross Profit b/f</span><span>${data.grossProfit > 0 ? data.grossProfit.toFixed(2) : '0.00'}</span></div>
            ${data.pl.indirectIncomeGroups.map((g: any) => `<div class="row"><span>${escapeHtml(g.name)}</span><span>${Math.abs(g.balance).toFixed(2)}</span></div>`).join('')}
            ${data.netProfit < 0 ? `<div class="row loss"><span>Net Loss</span><span>${Math.abs(data.netProfit).toFixed(2)}</span></div>` : ''}
          </div>
        </div>
 
        ${getSignatureHtml(settings)}
 
        <div class="print-footer" data-pdf-page-footer="true">
          ${escapeHtml(resolvePrintFooterText(settings))}
          ${settings.showDeveloperContact && softwareFooter ? `
            <div class="dev-contact">
              ${softwareFooter}
            </div>
          ` : ''}
        </div>
      </body>
    </html>
  `;

  executePrint(html);
}

export function printBalanceSheet(data: any, settings: any = {}, company?: any) {
  const softwareFooter = escapeHtml(settings.appIdentity?.softwareFooterText || settings.developerContactText || DEFAULT_APP_BRANDING.softwareFooterText);
  const html = `
    <html>
      <head>
        <title>Balance Sheet</title>
        <style>
          body { font-family: 'JetBrains Mono', 'Courier New', 'Hind Siliguri', 'Noto Sans Bengali', Courier, monospace; padding: 20px; color: #000; }
          .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 20px; }
          .company-name { font-size: 24px; font-weight: bold; text-transform: uppercase; }
          .company-info { font-size: 12px; margin-top: 5px; }
          .report-title { font-size: 18px; margin-top: 10px; text-decoration: underline; font-weight: bold; }
          .print-header { font-size: 12px; margin-top: 5px; font-style: italic; }
          .container { display: flex; border: 1px solid #000; }
          .side { flex: 1; border-right: 1px solid #000; }
          .side:last-child { border-right: none; }
          .side-header { background: #f2f2f2; padding: 8px; font-weight: bold; border-bottom: 1px solid #000; display: flex; justify-content: space-between; font-size: 12px; }
          .row { padding: 4px 8px; display: flex; justify-content: space-between; font-size: 11px; }
          .total-row { border-top: 1px solid #000; font-weight: bold; padding: 8px; display: flex; justify-content: space-between; font-size: 12px; }
          .signature { border-top: 1px solid #000; width: 180px; text-align: center; padding-top: 5px; font-size: 12px; font-weight: bold; text-transform: uppercase; }
          .print-footer { margin-top: 30px; text-align: center; font-size: 10px; border-top: 1px solid #ccc; padding-top: 10px; color: #666; position: relative; }
          .dev-contact {
            position: absolute;
            ${settings.developerContactAlignment === 'left' ? 'left: 0; text-align: left;' : settings.developerContactAlignment === 'right' ? 'right: 0; text-align: right;' : 'left: 0; right: 0; text-align: center;'}
            bottom: -8px;
            font-size: 7px;
            color: #999;
            line-height: 1.2;
            white-space: pre-line;
          }
          @media print { .no-print { display: none; } }
        </style>
      </head>
      <body>
        ${getHeaderHtml(settings, 'BALANCE SHEET', `As on ${formatPrintDate(new Date().toISOString(), settings?.dateFormat)}`, company)}
        
        <div class="container">
          <div class="side">
            <div class="side-header"><span>Liabilities</span><span>Amount</span></div>
            ${data.liabilities.map((g: any) => `<div class="row"><span>${escapeHtml(g.name)}</span><span>${Math.abs(g.balance).toFixed(2)}</span></div>`).join('')}
            ${data.netProfit > 0 ? `<div class="row"><span>Profit & Loss A/c (Net Profit)</span><span>${data.netProfit.toFixed(2)}</span></div>` : ''}
            <div class="total-row"><span>Total</span><span>${data.totalLiabilities.toFixed(2)}</span></div>
          </div>
          
          <div class="side">
            <div class="side-header"><span>Assets</span><span>Amount</span></div>
            ${data.assets.map((g: any) => `<div class="row"><span>${escapeHtml(g.name)}</span><span>${Math.abs(g.balance).toFixed(2)}</span></div>`).join('')}
            <div class="row"><span>Closing Stock</span><span>${data.closingStock.toFixed(2)}</span></div>
            ${data.netProfit < 0 ? `<div class="row"><span>Profit & Loss A/c (Net Loss)</span><span>${Math.abs(data.netProfit).toFixed(2)}</span></div>` : ''}
            <div class="total-row"><span>Total</span><span>${data.totalAssets.toFixed(2)}</span></div>
          </div>
        </div>
 
        ${getSignatureHtml(settings)}
 
        <div class="print-footer" data-pdf-page-footer="true">
          ${escapeHtml(resolvePrintFooterText(settings))}
          ${settings.showDeveloperContact && softwareFooter ? `
            <div class="dev-contact">
              ${softwareFooter}
            </div>
          ` : ''}
        </div>
      </body>
    </html>
  `;

  executePrint(html);
}

export function printReport(title: string, data: any[], columns: string[], settings: any = {}, company?: any) {
  const rows: ReportPrintRow[] = (data || []).map((row) => ({
    cells: columns.map((col) => {
      const key = col.toLowerCase().replace(/ /g, '_');
      const val = row?.[key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        return val.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      }
      return val == null ? '' : String(val);
    })
  }));

  const html = buildReportPrintHtml({
    title,
    subtitle: `Date of Print: ${formatPrintDate(new Date().toISOString(), settings?.dateFormat)}`,
    settings,
    company,
    orientation: columns.length >= 7 ? 'landscape' : 'portrait',
    sections: [
      {
        columns: columns.map((col) => {
          const key = col.toLowerCase().replace(/ /g, '_');
          const hasNumeric = (data || []).some((row) => typeof row?.[key] === 'number');
          return { label: col, align: hasNumeric ? 'right' : 'left' };
        }),
        rows,
        emptyMessage: 'No records found'
      }
    ]
  });

  executePrint(html);
}

export interface ReportPrintSummaryCard {
  label: string;
  value: string;
  subValue?: string;
}

export interface ReportPrintColumn {
  label: string;
  align?: 'left' | 'right' | 'center';
  width?: string;
}

export interface ReportPrintRow {
  cells: string[];
  isTotal?: boolean;
  isSubTotal?: boolean;
  isOpening?: boolean;
  isGroupHeader?: boolean;
  tone?: 'positive' | 'negative' | 'neutral';
}

export interface ReportPrintSection {
  heading?: string;
  columns: ReportPrintColumn[];
  rows: ReportPrintRow[];
  emptyMessage?: string;
}

export interface BuildReportPrintHtmlOptions {
  title: string;
  subtitle?: string;
  settings?: any;
  company?: any;
  summaryCards?: ReportPrintSummaryCard[];
  sections: ReportPrintSection[];
  note?: string;
  orientation?: 'portrait' | 'landscape';
}

export function buildReportPrintHtml(options: BuildReportPrintHtmlOptions): string {
  const {
    title,
    subtitle,
    settings = {},
    company,
    summaryCards = [],
    sections,
    note,
    orientation = 'portrait'
  } = options;

  const isLayout2 = settings?.reportLayout === 'Layout 2';
  const pageOrientation = orientation === 'landscape' ? 'landscape' : 'portrait';
  const printedAt = formatPrintedTimestamp(settings);
  const fontStack = isLayout2
    ? "'Inter', 'Hind Siliguri', 'Noto Sans Bengali', Arial, Helvetica, sans-serif"
    : "'JetBrains Mono', 'Hind Siliguri', 'Noto Sans Bengali', Courier, monospace";
  const softwareFooter = escapeHtml(
    settings?.appIdentity?.softwareFooterText ||
    settings?.developerContactText ||
    DEFAULT_APP_BRANDING.softwareFooterText
  );
  const legal = resolveCompanyLegalIdentity(settings, company);
  const reportFooterNote = escapeHtml(resolvePrintFooterText(settings, legal));

  const summaryHtml = summaryCards.length > 0 ? `
    <div class="summary-grid" style="display: grid; grid-template-columns: repeat(${Math.min(summaryCards.length, 4)}, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px; page-break-inside: avoid; break-inside: avoid;">
      ${summaryCards.map(card => `
        <div style="border: 0.75px solid ${isLayout2 ? '#334155' : '#94a3b8'}; padding: 6px 9px; background: ${isLayout2 ? '#ffffff' : '#f8fafc'};">
          <div style="font-size: 8.5px; text-transform: uppercase; color: ${isLayout2 ? '#334155' : '#475569'}; font-weight: 700; letter-spacing: 0.02em;">${escapeHtml(card.label)}</div>
          <div style="font-size: 12px; font-weight: 800; color: #000000; margin-top: 2px; font-variant-numeric: tabular-nums;">${escapeHtml(card.value)}</div>
          ${card.subValue ? `<div style="font-size: 8.8px; font-weight: 600; color: #374151; margin-top: 1px; font-variant-numeric: tabular-nums;">${escapeHtml(card.subValue)}</div>` : ''}
        </div>
      `).join('')}
    </div>
  ` : '';

  const sectionsHtml = sections.map(sec => {
    const colCount = sec.columns.length;
    const isCompact = colCount >= 8;
    const rowsHtml = sec.rows.length > 0
      ? sec.rows.map(row => {
          const toneColor =
            row.tone === 'positive' ? '#15803d' :
            row.tone === 'negative' ? '#b91c1c' :
            '#000000';
          const rowClass = row.isTotal
            ? 'total-row'
            : row.isSubTotal
              ? 'subtotal-row'
              : row.isOpening
                ? 'opening-row'
                : row.isGroupHeader
                  ? 'group-header-row'
                  : '';
          return `
            <tr class="${rowClass}">
              ${row.cells.map((cell, idx) => {
                const align = sec.columns[idx]?.align || 'left';
                const colorStyle = row.tone && idx === row.cells.length - 1 ? `color: ${toneColor};` : '';
                const numClass = align === 'right' ? ' class="num-cell"' : '';
                return `<td${numClass} style="text-align: ${align}; vertical-align: middle; ${colorStyle}">${escapeHtml(cell)}</td>`;
              }).join('')}
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="${colCount}" style="text-align: center; vertical-align: middle; color: #64748b; padding: 14px;">${escapeHtml(sec.emptyMessage || 'No records found')}</td></tr>`;

    return `
      <div class="section-block" style="margin-bottom: 14px;">
        ${sec.heading ? `<div class="section-heading">${escapeHtml(sec.heading)}</div>` : ''}
        <table class="${isCompact ? 'compact-table' : ''}">
          <thead>
            <tr>
              ${sec.columns.map(col => `
                <th style="text-align: ${col.align || 'left'}; vertical-align: middle; ${col.width ? `width: ${col.width};` : ''}">${escapeHtml(col.label)}</th>
              `).join('')}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;
  }).join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title)}</title>
        ${PRINT_FONTS_LINK_TAG}
        <style>
          * { box-sizing: border-box; }
          @page {
            size: A4 ${pageOrientation};
            margin: 12mm 10mm;
            @top-right {
              content: "Page " counter(page) " of " counter(pages);
              font-size: 8.5px;
              font-weight: 600;
              color: #4b5563;
              font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', sans-serif;
            }
          }
          body {
            font-family: ${fontStack};
            padding: 34px 28px 24px 28px;
            margin: 0;
            color: #000000;
            background: #ffffff;
            font-size: 10px;
            line-height: 1.4;
          }
          .company-name { font-size: 20px; font-weight: 800; text-transform: uppercase; color: #000; }
          .company-info { font-size: 10px; margin-top: 2px; color: #1f2937; }
          .report-title { font-size: 15px; margin-top: 8px; text-decoration: underline; font-weight: 800; color: #000; }
          .print-header { font-size: 10px; margin-top: 4px; font-style: italic; }
          .section-heading {
            font-size: 10.5px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.6px;
            margin-bottom: 5px;
            color: #000;
            page-break-after: avoid;
            break-after: avoid;
          }
          table { width: 100%; border-collapse: collapse; margin-bottom: 4px; border: 0.75px solid #111827; }
          thead { display: table-header-group; }
          tfoot { display: table-row-group; }
          tr { page-break-inside: avoid; break-inside: avoid; }
          th, td {
            border: 0.5px solid ${isLayout2 ? '#64748b' : '#94a3b8'};
            padding: 4.5px 7px;
            font-size: 9.2px;
            vertical-align: middle !important;
          }
          td {
            white-space: pre-wrap;
            word-break: break-word;
          }
          td.num-cell {
            white-space: nowrap;
            word-break: normal;
            font-variant-numeric: tabular-nums;
            padding-right: 7px;
          }
          th {
            border: 0.75px solid #111827;
            background-color: ${isLayout2 ? '#f8fafc' : '#f3f4f6'};
            font-weight: 700;
            text-transform: uppercase;
            font-size: 8.6px;
            letter-spacing: 0.02em;
            color: #000000;
          }
          table.compact-table th, table.compact-table td {
            padding: 3.5px 5px;
            font-size: 8.3px;
          }
          table.compact-table th {
            font-size: 7.9px;
          }
          table.compact-table td.num-cell {
            padding-right: 5px;
          }
          .opening-row td {
            font-weight: 700;
            background-color: #f8fafc;
            border-bottom: 0.75px solid #475569;
          }
          .subtotal-row td {
            font-weight: 700;
            border-top: 0.75px solid #111827;
          }
          .group-header-row td {
            font-weight: 700;
            border-top: 0.75px solid #334155;
            border-bottom: 0.75px solid #94a3b8;
            background-color: ${isLayout2 ? '#f8fafc' : '#f1f5f9'};
            color: #000000;
          }
          .total-row td {
            font-weight: 800;
            border-top: 1px solid #000000;
            border-bottom: 2.25px double #000000;
            background-color: ${isLayout2 ? '#ffffff' : '#f9fafb'};
          }
          .signature {
            border-top: 1px solid #000;
            width: 170px;
            text-align: center;
            padding-top: 5px;
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
          }
          .print-footer {
            margin-top: auto;
            padding-top: 16px;
            font-size: 8px;
            color: #4b5563;
            width: 100%;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .print-footer-meta {
            border-top: 0.75px solid #cbd5e1;
            padding-top: 5px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
          }
          .print-footer-thanks {
            margin-top: 3px;
            text-align: center;
            font-size: 8.6px;
            font-weight: 600;
            color: #1f2937;
          }
          .report-doc {
            display: flex;
            flex-direction: column;
            width: 100%;
          }
          .report-main {
            flex: 1 0 auto;
            width: 100%;
          }
          .print\\:hidden, .no-print, .non-printable, [data-non-printable] { display: none !important; }
          @media print {
            body {
              padding: 0;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .report-doc {
              display: block;
              min-height: 0;
            }
            .print-footer {
              margin-top: 16px;
              padding-top: 8px;
            }
            .print\\:hidden, .no-print, .non-printable, [data-non-printable] { display: none !important; }
          }
        </style>
      </head>
      <body>
        <div class="report-doc">
          <div class="report-main">
            ${getHeaderHtml(settings, title, subtitle, company)}
            ${summaryHtml}
            ${sectionsHtml}
            ${note ? `<div style="font-size: 9.5px; font-style: italic; color: #374151; margin-top: 8px;">${escapeHtml(note)}</div>` : ''}
            ${getSignatureHtml(settings)}
          </div>
          <div class="print-footer" data-pdf-page-footer="true">
            <div class="print-footer-meta">
              <div style="text-align: left; flex: 1;">This is a Computer Generated Document</div>
              <div style="text-align: center; white-space: nowrap;">Printed: ${escapeHtml(printedAt)}</div>
              <div style="text-align: right; flex: 1;">${settings?.showDeveloperContact !== false && softwareFooter ? softwareFooter : ''}</div>
            </div>
            ${reportFooterNote ? `<div class="print-footer-thanks">${reportFooterNote}</div>` : ''}
          </div>
        </div>
      </body>
    </html>
  `;
}

export interface PayslipPrintItem {
  employeeName: string;
  employeeId?: string;
  designation?: string;
  department?: string;
  periodLabel: string;
  title?: string;
  status?: string;
  daysWorkedLabel?: string;
  overtimeLabel?: string;
  earnings: Array<{ label: string; amount: number }>;
  deductions: Array<{ label: string; amount: number }>;
  netSalary: number;
  note?: string;
}

export interface BuildPayslipsPrintHtmlOptions {
  slips: PayslipPrintItem[];
  settings?: any;
  company?: any;
  currency?: string;
  documentTitle?: string;
}

export function buildPayslipsPrintHtml(options: BuildPayslipsPrintHtmlOptions): string {
  const { slips, settings = {}, company, documentTitle = 'Payslip' } = options;
  const rawCurrency = resolveCurrencyDisplaySymbol(
    options.currency || settings?.baseCurrencySymbol || company?.baseCurrencySymbol || company?.currency,
    settings
  );
  const curr = escapeHtml(rawCurrency);
  const legal = resolveCompanyLegalIdentity(settings, company);
  const slipFooterText = escapeHtml(resolvePrintFooterText(settings, legal));
  const printedAt = formatPrintedTimestamp(settings);
  const softwareFooter = escapeHtml(
    settings?.appIdentity?.softwareFooterText ||
    settings?.developerContactText ||
    DEFAULT_APP_BRANDING.softwareFooterText
  );

  const cardsHtml = slips.map((slip) => {
    const earnings = slip.earnings || [];
    const deductions = slip.deductions || [];
    const maxRows = Math.max(earnings.length, deductions.length, 1);
    const totalEarnings = earnings.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const totalDeductions = deductions.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const net = Number(slip.netSalary) || 0;

    const bodyRows = Array.from({ length: maxRows }).map((_, idx) => {
      const e = earnings[idx];
      const d = deductions[idx];
      return `
        <tr>
          <td>${e ? escapeHtml(e.label) : ''}</td>
          <td class="num">${e ? formatPrintedAmount(e.amount) : ''}</td>
          <td>${d ? escapeHtml(d.label) : ''}</td>
          <td class="num">${d ? formatPrintedAmount(d.amount) : ''}</td>
        </tr>
      `;
    }).join('');

    return `
      <div class="payslip-sheet">
        ${getHeaderHtml(settings, slip.title || 'SALARY PAYSLIP', slip.periodLabel, company)}
        <div class="emp-grid">
          <div><span class="lbl">Employee Name:</span> <strong>${escapeHtml(slip.employeeName || '—')}</strong></div>
          <div><span class="lbl">Employee ID:</span> <strong>${escapeHtml(slip.employeeId || '—')}</strong></div>
          <div><span class="lbl">Designation:</span> ${escapeHtml(slip.designation || '—')}</div>
          <div><span class="lbl">Department:</span> ${escapeHtml(slip.department || '—')}</div>
          ${slip.daysWorkedLabel ? `<div><span class="lbl">Days Worked:</span> ${escapeHtml(slip.daysWorkedLabel)}</div>` : ''}
          ${slip.overtimeLabel ? `<div><span class="lbl">Overtime:</span> ${escapeHtml(slip.overtimeLabel)}</div>` : ''}
          ${slip.status ? `<div><span class="lbl">Status:</span> <strong>${escapeHtml(slip.status)}</strong></div>` : ''}
        </div>
        <table>
          <thead>
            <tr>
              <th style="width: 32%; text-align: left;">Earnings</th>
              <th style="width: 18%; text-align: right;">Amount (${curr})</th>
              <th style="width: 32%; text-align: left;">Deductions</th>
              <th style="width: 18%; text-align: right;">Amount (${curr})</th>
            </tr>
          </thead>
          <tbody>
            ${bodyRows}
          </tbody>
          <tfoot>
            <tr class="subtotal-row">
              <td>Total Earnings</td>
              <td class="num">${curr} ${formatPrintedAmount(totalEarnings)}</td>
              <td>Total Deductions</td>
              <td class="num">${curr} ${formatPrintedAmount(totalDeductions)}</td>
            </tr>
          </tfoot>
        </table>
        <div class="net-box">
          <div>
            <div class="net-label">Net Salary Payable</div>
            <div class="net-words">${escapeHtml(convertNumberToWords(net, rawCurrency))}</div>
          </div>
          <div class="net-amount">${curr} ${formatPrintedAmount(net)}</div>
        </div>
        ${slip.note ? `<div class="slip-note"><strong>Note:</strong> ${escapeHtml(slip.note)}</div>` : ''}
        <div class="sig-row">
          <div class="sig-box">Employee Signature</div>
          <div class="sig-box">${escapeHtml(settings?.printSignature2 || 'Authorized Signatory')}</div>
        </div>
        <div class="slip-footer"${slips.length === 1 ? ' data-pdf-page-footer="true"' : ''}>
          <div>${slipFooterText}</div>
          <div>Printed: ${escapeHtml(printedAt)}</div>
          <div>${settings?.showDeveloperContact !== false && softwareFooter ? softwareFooter : ''}</div>
        </div>
      </div>
    `;
  }).join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(documentTitle)}</title>
        ${PRINT_FONTS_LINK_TAG}
        <style>
          * { box-sizing: border-box; }
          @page {
            size: A4 portrait;
            margin: 12mm 10mm;
            @top-right {
              content: "Page " counter(page) " of " counter(pages);
              font-size: 8.5px;
              font-weight: 600;
              color: #4b5563;
              font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', sans-serif;
            }
          }
          body {
            font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', Arial, Helvetica, sans-serif;
            margin: 0;
            padding: 16px;
            color: #000000;
            background: #ffffff;
            font-size: 10.5px;
            line-height: 1.4;
          }
          .payslip-sheet {
            border: 0.75px solid #111827;
            padding: 18px 20px;
            margin-bottom: 20px;
            background: #ffffff;
            page-break-inside: avoid;
            break-inside: avoid;
            page-break-after: always;
            break-after: page;
          }
          .payslip-sheet:last-child {
            margin-bottom: 0;
            page-break-after: auto;
            break-after: auto;
          }
          .company-name { font-size: 19px; font-weight: 800; text-transform: uppercase; color: #000; }
          .company-info { font-size: 10px; margin-top: 2px; color: #1f2937; }
          .report-title { font-size: 14px; margin-top: 8px; text-decoration: underline; font-weight: 800; color: #000; }
          .print-header { font-size: 10px; margin-top: 3px; font-style: italic; }
          .emp-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 6px 18px;
            border: 0.75px solid #cbd5e1;
            background: #f8fafc;
            padding: 10px 12px;
            margin-bottom: 14px;
            font-size: 10px;
          }
          .emp-grid .lbl { color: #475569; font-weight: 600; margin-right: 4px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 14px; border: 0.75px solid #111827; }
          th, td {
            border: 0.5px solid #64748b;
            padding: 5.5px 9px;
            font-size: 10px;
            vertical-align: middle !important;
          }
          th { border: 0.75px solid #111827; background: #f3f4f6; font-weight: 800; text-transform: uppercase; color: #000; }
          td.num { text-align: right; font-variant-numeric: tabular-nums; font-family: 'JetBrains Mono', monospace; white-space: nowrap; }
          .subtotal-row td { font-weight: 800; background: #f9fafb; border-top: 1px solid #000; }
          .net-box {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 16px;
            border: 1px solid #000000;
            background: #f8fafc;
            padding: 10px 14px;
            margin-bottom: 12px;
          }
          .net-label { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #000; }
          .net-words { font-size: 9.5px; font-style: italic; color: #334155; margin-top: 2px; }
          .net-amount { font-size: 16px; font-weight: 800; color: #000; font-family: 'JetBrains Mono', monospace; white-space: nowrap; }
          .slip-note { font-size: 9.5px; font-style: italic; color: #374151; margin-bottom: 12px; }
          .sig-row {
            display: flex;
            justify-content: space-between;
            margin-top: 42px;
            padding-top: 8px;
          }
          .sig-box {
            border-top: 1px solid #000;
            width: 180px;
            text-align: center;
            padding-top: 5px;
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
          }
          .slip-footer {
            margin-top: 18px;
            border-top: 1px solid #cbd5e1;
            padding-top: 6px;
            display: flex;
            justify-content: space-between;
            gap: 10px;
            font-size: 8px;
            color: #4b5563;
          }
          @media print {
            body { padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
        </style>
      </head>
      <body>
        ${cardsHtml || `<div style="text-align:center; padding: 40px; color: #64748b;">No payslips found.</div>`}
      </body>
    </html>
  `;
}

export function printElement(
  elementId: string,
  title: string,
  settings: any = {},
  company?: any,
  orientation: 'portrait' | 'landscape' = 'portrait'
) {
  const element = document.getElementById(elementId);
  if (!element) return;
  const pageOrientation = orientation === 'landscape' ? 'landscape' : 'portrait';

  const clone = element.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('button, input, select, textarea, [data-non-printable], .no-print, .non-printable').forEach((el) => {
    el.remove();
  });
  clone.querySelectorAll('[class]').forEach((el) => {
    if (el.classList.contains('print:hidden')) {
      el.remove();
    }
  });
  clone
    .querySelectorAll('script, iframe, object, embed, link, meta, base, form, style, foreignObject, animate, set, animateTransform, animateMotion, use, feImage, mpath, discard')
    .forEach((el) => el.remove());
  const isUnsafeUrl = (rawVal: string): boolean => {
    const normalized = rawVal.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
    if (!normalized) return false;
    if (
      normalized.startsWith('javascript:') ||
      normalized.startsWith('vbscript:') ||
      normalized.startsWith('data:text/html') ||
      normalized.startsWith('data:image/svg')
    ) {
      return true;
    }
    if (normalized.startsWith('data:')) {
      return !/^data:image\/(png|jpeg|jpg|webp|gif);/.test(normalized);
    }
    return false;
  };
  clone.querySelectorAll('*').forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      const attrName = attr.name.toLowerCase();
      const attrValue = (attr.value || '').trim();
      if (attrName.startsWith('on')) {
        el.removeAttribute(attr.name);
        return;
      }
      if (attrName === 'style') {
        const decommented = attrValue
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_m, hex) => {
            const code = parseInt(hex, 16);
            return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
          })
          .replace(/\\([^\n])/g, '$1');
        if (/url\s*\(|image-set\s*\(|expression\s*\(|@import/i.test(decommented)) {
          const cleanedStyle = decommented
            .replace(/(?:url|image-set|expression)\s*\([^)]*\)/gi, 'none')
            .replace(/@import[^;]*;?/gi, '');
          el.setAttribute(attr.name, cleanedStyle);
          return;
        }
      }
      if (
        attrName === 'href' ||
        attrName === 'src' ||
        attrName === 'xlink:href' ||
        attrName === 'formaction' ||
        attrName === 'action' ||
        attrName === 'poster' ||
        attrName === 'data' ||
        attrName === 'background'
      ) {
        if (isUnsafeUrl(attrValue)) {
          el.removeAttribute(attr.name);
        }
        return;
      }
      if (attrName === 'srcset') {
        const candidates = attrValue.split(',').map((part) => part.trim()).filter(Boolean);
        const safeCandidates = candidates.filter((part) => !isUnsafeUrl(part.split(/\s+/)[0] || ''));
        if (safeCandidates.length === 0) {
          el.removeAttribute(attr.name);
        } else {
          el.setAttribute(attr.name, safeCandidates.join(', '));
        }
      }
    });
  });

  const isLayout2 = settings?.reportLayout === 'Layout 2';
  const fontStack = isLayout2
    ? "'Inter', 'Hind Siliguri', 'Noto Sans Bengali', Arial, Helvetica, sans-serif"
    : "'JetBrains Mono', 'Hind Siliguri', 'Noto Sans Bengali', Courier, monospace";
  const legal = resolveCompanyLegalIdentity(settings, company);
  const footerNote = escapeHtml(resolvePrintFooterText(settings, legal));
  const printedAt = formatPrintedTimestamp(settings);
  const softwareFooter = escapeHtml(
    settings?.appIdentity?.softwareFooterText ||
    settings?.developerContactText ||
    DEFAULT_APP_BRANDING.softwareFooterText
  );

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title)}</title>
        ${PRINT_FONTS_LINK_TAG}
        <style>
          * { box-sizing: border-box; }
          @page {
            size: A4 ${pageOrientation};
            margin: 12mm 10mm;
            @top-right {
              content: "Page " counter(page) " of " counter(pages);
              font-size: 8.5px;
              font-weight: 600;
              color: #4b5563;
              font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', sans-serif;
            }
          }
          body { font-family: ${fontStack}; padding: 28px 24px 20px 24px; margin: 0; color: #000; background: #fff; font-size: 10px; line-height: 1.4; }
          .company-name { font-size: 20px; font-weight: 800; text-transform: uppercase; color: #000; }
          .company-info { font-size: 10px; margin-top: 2px; color: #1f2937; }
          .report-title { font-size: 15px; margin-top: 8px; text-decoration: underline; font-weight: 800; color: #000; }
          .print-header { font-size: 10px; margin-top: 4px; font-style: italic; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 12px; border: 0.75px solid #111827; }
          thead { display: table-header-group; }
          tfoot { display: table-row-group; }
          tr { page-break-inside: avoid; break-inside: avoid; }
          th, td { border: 0.5px solid ${isLayout2 ? '#64748b' : '#94a3b8'}; padding: 4.5px 7px; text-align: left; font-size: 9.2px; vertical-align: middle !important; }
          th { background-color: ${isLayout2 ? '#f8fafc' : '#f3f4f6'}; font-size: 8.6px; font-weight: 700; text-transform: uppercase; color: #000; border: 0.75px solid #111827; }
          .text-right { text-align: right; font-variant-numeric: tabular-nums; }
          .text-center { text-align: center; }
          .font-bold { font-weight: 700; }
          .uppercase { text-transform: uppercase; }
          .tracking-widest { letter-spacing: 0.06em; }
          .bg-gray-50 { background-color: #f9fafb; }
          .text-primary { color: #000; }
          .signature { border-top: 1px solid #000; width: 170px; text-align: center; padding-top: 5px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
          .no-scrollbar::-webkit-scrollbar { display: none; }
          .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
          .print\\:hidden, .no-print, .non-printable, [data-non-printable] { display: none !important; }
          @media print {
            body { padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .print\\:hidden, .no-print, .non-printable, [data-non-printable] { display: none !important; }
          }
        </style>
      </head>
      <body>
        <div class="report-doc">
          <div class="report-main">
            ${getHeaderHtml(settings, title, undefined, company)}
            ${clone.innerHTML}
            ${getSignatureHtml(settings)}
          </div>
          <div data-pdf-page-footer="true" style="margin-top: 16px; padding-top: 6px; page-break-inside: avoid; break-inside: avoid;">
            <div style="border-top: 0.75px solid #cbd5e1; padding-top: 5px; display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 8px; color: #4b5563;">
              <div style="text-align: left; flex: 1;">This is a Computer Generated Document</div>
              <div style="text-align: center; white-space: nowrap;">Printed: ${escapeHtml(printedAt)}</div>
              <div style="text-align: right; flex: 1;">${settings?.showDeveloperContact !== false && softwareFooter ? softwareFooter : ''}</div>
            </div>
            ${footerNote ? `<div style="margin-top: 3px; text-align: center; font-size: 8.6px; font-weight: 600; color: #1f2937;">${footerNote}</div>` : ''}
          </div>
        </div>
      </body>
    </html>
  `;

  executePrint(html);
}

export const printUtils = {
  printVoucher,
  buildVoucherPrintHtml,
  printProfitAndLoss,
  printBalanceSheet,
  printReport,
  printElement,
  buildReportPrintHtml,
  buildPayslipsPrintHtml,
  normalizeVoucherForExport,
  resolveCurrencyDisplaySymbol,
  resolveLedgerStreetAddress,
  resolvePrintFooterText,
  DEFAULT_PRINT_FOOTER
};
