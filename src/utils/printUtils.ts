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
  return configured || DEFAULT_PRINT_FOOTER;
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
  if (!value) return 'N/A';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 'N/A';
    return formatDate(trimmed, dateFormat || 'DD-MM-YYYY');
  }
  const parsed = ensureDate(value);
  if (Number.isNaN(parsed.getTime())) return 'N/A';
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
  const upper = candidate.toUpperCase();
  if (!candidate || candidate === '৳' || upper === 'BDT' || upper === 'TAKA') return '৳';
  if (candidate === '$' || upper === 'USD') return '$';
  if (candidate === '€' || upper === 'EUR') return '€';
  if (candidate === '£' || upper === 'GBP') return '£';
  if (candidate === '₹' || upper === 'INR') return '₹';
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
  if (!s || s === '—' || s === '-' || s === '–' || s.toLowerCase() === 'n/a') return '';
  return s;
};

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
  return formatted === 'N/A' ? '' : formatted;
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
    consignee_name: String(voucher.consignee_name || '').trim(),
    consignee_address: cleanAddressField(voucher.consignee_address),
    consignee_phone: String(voucher.consignee_phone || '').trim(),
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
    ({ label, qty }) => `${formatPrintedQuantity(qty, label)}${label ? ` ${escapeHtml(label)}` : ''}`
  );
  if (parts.length === 0) return '';
  return parts.length > 2 ? parts.join('<br />') : parts.join(', ');
};

const renderItemSublineHtml = (
  item: any,
  settings?: any,
  opts: { includeGodown?: boolean; includeBatch?: boolean; includeDisc?: boolean } = {}
): string => {
  const { includeGodown = true, includeBatch = true, includeDisc = true } = opts;
  const parts: string[] = [];
  if (includeGodown && item.godown_name) parts.push(`Location: ${escapeHtml(item.godown_name)}`);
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
  if (item.description) parts.push(escapeHtml(item.description));
  if (parts.length === 0) return '';
  return `<div class="subline">${parts.join(' &middot; ')}</div>`;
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
  const partyNameStr = escapeHtml(voucher?.party_ledger_name || voucher?.party_name || voucher?.ledger_name || '');
  const partyAddressStr = escapeHtml(cleanAddressField(voucher?.party_address));
  const partyPhoneStr = escapeHtml(voucher?.party_phone || voucher?.contact_phone || voucher?.primary_mobile || '');
  const serialVal = escapeHtml(voucher?.serial_no || voucher?.auto_serial_no || '');
  const vNoRaw = String(voucher?.v_no || '').trim();
  const refRaw = String(voucher?.reference_no || voucher?.ref_no || '').trim();
  const vNoVal = escapeHtml(vNoRaw || refRaw || '—');
  const showRefRow = Boolean(refRaw && refRaw !== (vNoRaw || refRaw));
  const formattedVoucherDate = escapeHtml(formatPrintDate(voucher?.v_date || voucher?.date, settings?.dateFormat));
  const bank = voucher?.bank_details || {};
  const cashBank = voucher?.cash_bank_ledger_name || voucher?.bank_cash_ledger_name || voucher?.bank_ledger_name || voucher?.cash_ledger_name || '';
  const spLedger = voucher?.sales_purchase_ledger_name || '';
  const payMode = voucher?.payment_mode || bank.transaction_type || '';
  const bankName = voucher?.bank_name || bank.bank_name || '';
  const chequeNo = voucher?.cheque_no || bank.instrument_no || bank.inst_no || '';
  const chequeDateRaw = voucher?.cheque_date || bank.instrument_date || bank.inst_date || '';
  const salespersonName = String(voucher?.salesperson_name || '').trim();
  const exchangeRate = Number(voucher?.exchange_rate) || 1;
  const currencyDisplay = escapeHtml(voucher?.currency || '৳');

  const showAddressPlaceholder =
    Boolean(partyNameStr) &&
    vType !== 'stock journal' &&
    vType !== 'physical stock' &&
    vType !== 'contra' &&
    vType !== 'journal';

  const detailParts: string[] = [];
  if (cashBank) detailParts.push(`<span><strong>Account:</strong> ${escapeHtml(cashBank)}</span>`);
  if (spLedger && (vType === 'sales' || vType === 'purchase' || INVENTORY_VOUCHER_TYPE_SET.has(vType))) {
    detailParts.push(`<span><strong>Ledger:</strong> ${escapeHtml(spLedger)}</span>`);
  }
  if (payMode && String(payMode).toLowerCase() !== 'others') {
    detailParts.push(`<span><strong>Mode:</strong> ${escapeHtml(payMode)}</span>`);
  }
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
      <div class="meta-left">
        <div class="meta-kicker">${escapeHtml(partyLabel.replace(/:$/, ''))}</div>
        ${partyNameStr ? `<div class="meta-party">${partyNameStr}</div>` : `<div class="meta-muted">—</div>`}
        ${partyAddressStr
          ? `<div class="meta-line"><strong>Address:</strong> ${partyAddressStr}</div>`
          : showAddressPlaceholder
            ? `<div class="meta-line"><strong>Address:</strong> —</div>`
            : ''}
        ${partyPhoneStr ? `<div class="meta-line"><strong>Phone:</strong> ${partyPhoneStr}</div>` : ''}
        ${detailParts.length > 0 ? `<div class="meta-extra">${detailParts.join('<span class="meta-sep">|</span>')}</div>` : ''}
      </div>
      <div class="meta-right">
        <table class="meta-kv">
          <tbody>
            <tr>
              <td class="kv-label">Voucher No:</td>
              <td class="kv-val">${vNoVal}</td>
            </tr>
            ${serialVal ? `
              <tr>
                <td class="kv-label">Serial No:</td>
                <td class="kv-val">${serialVal}</td>
              </tr>
            ` : ''}
            <tr>
              <td class="kv-label">Date:</td>
              <td class="kv-val">${formattedVoucherDate}</td>
            </tr>
            ${showRefRow ? `
              <tr>
                <td class="kv-label">Ref No:</td>
                <td class="kv-val">${escapeHtml(refRaw)}</td>
              </tr>
            ` : ''}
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

function renderInventoryTableHtml(v: any, settings: any, attached: boolean = false): string {
  const curr = escapeHtml(v.currency || '৳');
  const items: any[] = Array.isArray(v.inventory) ? v.inventory : [];
  const subtotal = items.reduce((s, item) => s + (Number(item.amount) || 0), 0);
  const rawDisc = Number(v.discount_amount) || 0;
  const effectiveDiscount =
    v.discount_type === 'percent' ? Number(((subtotal * rawDisc) / 100).toFixed(2)) : rawDisc;
  const taxAmount = Number(v.tax_amount) || 0;
  const grandTotal = Number(v.total_amount) || 0;
  const taxIsAdditive =
    taxAmount > 0 && Math.abs(subtotal - effectiveDiscount + taxAmount - grandTotal) <= 0.05;
  const showBreakdown = effectiveDiscount > 0 || taxAmount > 0;
  const totalQtyHtml = formatGroupedQuantitiesHtml(items);

  return `
    <table class="data-table tp-grid-table${attached ? ' tp-attached-top' : ''}">
      <thead>
        <tr>
          <th style="width: 5%;" class="text-center">SI<br />No.</th>
          <th style="width: 34%;">Description of Goods</th>
          <th style="width: 13%;" class="num-cell">Quantity</th>
          <th style="width: 12%;" class="num-cell">Rate</th>
          <th style="width: 7%;" class="text-center">per</th>
          <th style="width: 8%;" class="num-cell">Disc. %</th>
          <th style="width: 21%;" class="num-cell">Amount (${curr})</th>
        </tr>
      </thead>
      <tbody>
        ${items.map((item: any, idx: number) => {
          const qty = Number(item.qty) || 0;
          const freeQty = Number(item.free_qty) || 0;
          const rate = Number(item.rate) || 0;
          const discPct = Number(item.disc_percent) || 0;
          const amount = Number(item.amount) || 0;
          const unitStr = escapeHtml(item.unit || '');
          return `
            <tr>
              <td class="text-center">${idx + 1}</td>
              <td class="desc-cell">
                <div class="item-title">${escapeHtml(item.item_name || '—')}</div>
                ${renderItemSublineHtml(item, settings, { includeGodown: true, includeBatch: true, includeDisc: false })}
              </td>
              <td class="num-cell">
                <strong>${formatPrintedQuantity(qty, item.unit)}${unitStr ? ` ${unitStr}` : ''}</strong>
                ${freeQty > 0 ? `<div class="subline">+${formatPrintedQuantity(freeQty, item.unit)} Free</div>` : ''}
              </td>
              <td class="num-cell">${formatPrintedAmount(rate)}</td>
              <td class="text-center">${unitStr || '—'}</td>
              <td class="num-cell">${discPct > 0 ? `${Number(discPct.toFixed(2))}%` : ''}</td>
              <td class="num-cell font-semibold">${formatPrintedAmount(amount)}</td>
            </tr>
          `;
        }).join('')}
        ${showBreakdown ? `
          <tr class="summary-row">
            <td colspan="6" class="text-right">Subtotal</td>
            <td class="num-cell">${formatPrintedAmount(subtotal)}</td>
          </tr>
        ` : ''}
        ${effectiveDiscount > 0 ? `
          <tr class="summary-row">
            <td colspan="6" class="text-right">Less: Discount${v.discount_type === 'percent' ? ` (${rawDisc}%)` : ''}</td>
            <td class="num-cell">- ${formatPrintedAmount(effectiveDiscount)}</td>
          </tr>
        ` : ''}
        ${taxAmount > 0 ? `
          <tr class="summary-row">
            <td colspan="6" class="text-right">${taxIsAdditive ? 'Add: Tax / VAT' : 'Tax / VAT (Included)'}</td>
            <td class="num-cell">${formatPrintedAmount(taxAmount)}</td>
          </tr>
        ` : ''}
      </tbody>
      <tfoot>
        <tr class="grand-total-row">
          <td colspan="2" class="text-right">Total</td>
          <td class="num-cell" style="text-transform: none;">${totalQtyHtml}</td>
          <td></td>
          <td></td>
          <td></td>
          <td class="num-cell">${curr} ${formatPrintedAmount(grandTotal)}</td>
        </tr>
      </tfoot>
    </table>
  `;
}

function renderPhysicalStockTableHtml(v: any, settings: any): string {
  const curr = escapeHtml(v.currency || '৳');
  const items: any[] = Array.isArray(v.inventory) ? v.inventory : [];
  const hasAmount = items.some((item: any) => (Number(item.amount) || 0) !== 0 || (Number(item.rate) || 0) !== 0);
  const totalValue = items.reduce((s, item) => s + (Number(item.amount) || 0), 0);
  const totalQtyHtml = formatGroupedQuantitiesHtml(items);
  const colCount = hasAmount ? 7 : 6;

  return `
    <table class="data-table tp-grid-table">
      <thead>
        <tr>
          <th style="width: ${hasAmount ? '25%' : '30%'};">Name of Item</th>
          <th style="width: ${hasAmount ? '14%' : '16%'};">Location</th>
          <th style="width: ${hasAmount ? '12%' : '14%'};">Batch/Lot No.</th>
          <th style="width: ${hasAmount ? '10%' : '11%'};" class="text-center">Mfg Dt.</th>
          <th style="width: ${hasAmount ? '10%' : '12%'};" class="text-center">Expiry Date</th>
          <th style="width: ${hasAmount ? '13%' : '17%'};" class="num-cell">Quantity</th>
          ${hasAmount ? `<th style="width: 16%;" class="num-cell">Amount (${curr})</th>` : ''}
        </tr>
      </thead>
      <tbody>
        ${items.length === 0
          ? `<tr><td colspan="${colCount}" class="text-center empty-row">No stock items recorded</td></tr>`
          : items.map((item: any) => {
              const unitStr = escapeHtml(item.unit || '');
              const mfgStr = formatOptionalPrintDate(item.mfg_date, settings?.dateFormat);
              const expStr = formatOptionalPrintDate(item.expiry_date, settings?.dateFormat);
              return `
                <tr>
                  <td class="desc-cell">
                    <div class="item-title">${escapeHtml(item.item_name || '—')}</div>
                    ${renderItemSublineHtml(item, settings, { includeGodown: false, includeBatch: false, includeDisc: false })}
                  </td>
                  <td class="desc-cell">${escapeHtml(item.godown_name || '—')}</td>
                  <td class="desc-cell">${escapeHtml(item.batch_no || '—')}</td>
                  <td class="text-center">${escapeHtml(mfgStr || '—')}</td>
                  <td class="text-center">${escapeHtml(expStr || '—')}</td>
                  <td class="num-cell font-semibold">${formatPrintedQuantity(item.qty, item.unit)}${unitStr ? ` ${unitStr}` : ''}</td>
                  ${hasAmount ? `<td class="num-cell font-semibold">${formatPrintedAmount(item.amount)}</td>` : ''}
                </tr>
              `;
            }).join('')}
      </tbody>
      ${items.length > 0 ? `
        <tfoot>
          <tr class="grand-total-row">
            <td colspan="5" class="text-right">Total</td>
            <td class="num-cell" style="text-transform: none;">${totalQtyHtml}</td>
            ${hasAmount ? `<td class="num-cell">${curr} ${formatPrintedAmount(totalValue)}</td>` : ''}
          </tr>
        </tfoot>
      ` : ''}
    </table>
  `;
}

function renderAccountingTableHtml(
  v: any,
  settings?: any,
  opts: { attached?: boolean; includeNarrationRow?: boolean } = {}
): string {
  const { attached = false, includeNarrationRow = true } = opts;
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

  const instParts = buildInstrumentDetailParts(v, settings, true);
  const showNarrationBlock = includeNarrationRow && Boolean(v.narration || instParts.length > 0);

  return `
    <table class="data-table tp-ledger-table${attached ? ' tp-attached-top' : ''}">
      <thead>
        <tr>
          <th style="width: 56%;">Particulars</th>
          <th style="width: 22%;" class="num-cell">Debit (${curr})</th>
          <th style="width: 22%;" class="num-cell">Credit (${curr})</th>
        </tr>
      </thead>
      <tbody>
        ${orderedEntries.length === 0
          ? `<tr><td colspan="3" class="text-center empty-row">No accounting entries recorded</td></tr>`
          : orderedEntries.map((entry: any) => {
              const debit = Number(entry.debit) || 0;
              const credit = Number(entry.credit) || 0;
              const ledgerLabel = escapeHtml(entry.ledger_name || '—');
              let particularsHtml = `<div class="tp-part-row"><span class="tp-part-name">${ledgerLabel}</span></div>`;
              if (debit > 0 && credit === 0) {
                particularsHtml = `
                  <div class="tp-part-row">
                    <span class="tp-part-name">${ledgerLabel}</span>
                    <span class="tp-drcr">Dr</span>
                  </div>
                `;
              } else if (credit > 0 && debit === 0) {
                particularsHtml = `
                  <div class="tp-part-row tp-part-to">
                    <span class="tp-to-prefix">To</span>
                    <span class="tp-part-name">${ledgerLabel}</span>
                  </div>
                `;
              }
              return `
                <tr class="tp-entry-row">
                  <td class="desc-cell">
                    ${particularsHtml}
                    ${entry.narration ? `<div class="subline${credit > 0 && debit === 0 ? ' tp-indent-sub' : ''}" style="font-style: italic;">${escapeHtml(entry.narration)}</div>` : ''}
                  </td>
                  <td class="num-cell">${debit > 0 ? formatPrintedAmount(debit) : ''}</td>
                  <td class="num-cell">${credit > 0 ? formatPrintedAmount(credit) : ''}</td>
                </tr>
              `;
            }).join('')}
        ${showNarrationBlock ? `
          <tr class="tp-narration-row">
            <td class="desc-cell tp-narration-cell">
              ${v.narration ? `<div class="tp-field-label">On Account of :</div><div class="tp-narration-text">${escapeHtml(v.narration)}</div>` : ''}
              ${instParts.length > 0 ? `<div class="subline" style="margin-top: ${v.narration ? '4px' : '0'};">${instParts.join(' &nbsp;|&nbsp; ')}</div>` : ''}
            </td>
            <td class="num-cell"></td>
            <td class="num-cell"></td>
          </tr>
        ` : ''}
      </tbody>
      <tfoot>
        <tr class="grand-total-row">
          <td class="text-right">Total</td>
          <td class="num-cell">${curr} ${formatPrintedAmount(totalDebit)}</td>
          <td class="num-cell">${curr} ${formatPrintedAmount(totalCredit)}</td>
        </tr>
      </tfoot>
    </table>
  `;
}

function renderPaymentReceiptTableHtml(v: any, settings: any, isPayment: boolean): string {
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
          .map((e: any) => {
            const nm = escapeHtml(e.ledger_name || '—');
            if (throughEntries.length > 1) {
              const amt = isPayment ? Number(e.credit) || 0 : Number(e.debit) || 0;
              return `${nm} (${curr} ${formatPrintedAmount(amt)})`;
            }
            return nm;
          })
          .join(', ')
      : v.cash_bank_ledger_name
        ? escapeHtml(v.cash_bank_ledger_name)
        : '';

  const instParts = buildInstrumentDetailParts(v, settings, true);
  const partyMetaParts: string[] = [];
  partyMetaParts.push(v.party_address ? escapeHtml(v.party_address) : 'Address: —');
  if (v.party_phone) partyMetaParts.push(`Phone: ${escapeHtml(v.party_phone)}`);

  const renderedAccountRows =
    accountRows.length > 0
      ? accountRows
          .map((entry: any, idx: number) => {
            const debit = Number(entry.debit) || 0;
            const credit = Number(entry.credit) || 0;
            const isOpposite = isPayment ? credit > 0 && debit === 0 : debit > 0 && credit === 0;
            const amt = isPayment ? (debit > 0 ? debit : credit) : (credit > 0 ? credit : debit);
            const entryAddr =
              cleanAddressField(entry.ledger_address) ||
              (accountRows.length === 1 && idx === 0 ? cleanAddressField(v.party_address) : '');
            const entryPhone = String(
              entry.ledger_phone ||
                (accountRows.length === 1 && idx === 0 ? v.party_phone : '') ||
                ''
            ).trim();
            const entryMetaParts: string[] = [];
            if (entryAddr) {
              entryMetaParts.push(escapeHtml(entryAddr));
            } else if (accountRows.length === 1 && idx === 0 && entry.ledger_name) {
              entryMetaParts.push('Address: —');
            }
            if (entryPhone) entryMetaParts.push(`Phone: ${escapeHtml(entryPhone)}`);
            return `
              <tr class="tp-entry-row">
                <td class="desc-cell tp-pr-indent">
                  <div class="item-title">${escapeHtml(entry.ledger_name || '—')}${isOpposite ? ` <span class="tp-drcr">(${isPayment ? 'Cr' : 'Dr'})</span>` : ''}</div>
                  ${entryMetaParts.length > 0 ? `<div class="subline" style="white-space: pre-line;">${entryMetaParts.join(' &middot; ')}</div>` : ''}
                  ${entry.narration ? `<div class="subline" style="font-style: italic;">${escapeHtml(entry.narration)}</div>` : ''}
                </td>
                <td class="num-cell font-semibold">${formatPrintedAmount(amt)}${isOpposite ? ` ${isPayment ? 'Cr' : 'Dr'}` : ''}</td>
              </tr>
            `;
          })
          .join('')
      : v.party_ledger_name
        ? `
          <tr class="tp-entry-row">
            <td class="desc-cell tp-pr-indent">
              <div class="item-title">${escapeHtml(v.party_ledger_name)}</div>
              <div class="subline" style="white-space: pre-line;">${partyMetaParts.join(' &middot; ')}</div>
            </td>
            <td class="num-cell font-semibold">${formatPrintedAmount(displayTotal)}</td>
          </tr>
        `
        : `<tr><td colspan="2" class="text-center empty-row">No accounting entries recorded</td></tr>`;

  return `
    <table class="data-table tp-ledger-table">
      <thead>
        <tr>
          <th style="width: 74%;">Particulars</th>
          <th style="width: 26%;" class="num-cell">Amount (${curr})</th>
        </tr>
      </thead>
      <tbody>
        <tr class="tp-section-label-row">
          <td class="desc-cell"><span class="tp-field-label">Account :</span></td>
          <td class="num-cell"></td>
        </tr>
        ${renderedAccountRows}
        <tr class="tp-narration-row">
          <td class="desc-cell tp-pr-details-cell">
            ${throughText ? `
              <div class="tp-pr-block">
                <div class="tp-field-label">Through :</div>
                <div class="tp-pr-value">${throughText}</div>
                ${instParts.length > 0 ? `<div class="subline">${instParts.join(' &nbsp;|&nbsp; ')}</div>` : ''}
              </div>
            ` : instParts.length > 0 ? `
              <div class="tp-pr-block">
                <div class="subline">${instParts.join(' &nbsp;|&nbsp; ')}</div>
              </div>
            ` : ''}
            ${v.narration ? `
              <div class="tp-pr-block">
                <div class="tp-field-label">On Account of :</div>
                <div class="tp-narration-text">${escapeHtml(v.narration)}</div>
              </div>
            ` : ''}
            <div class="tp-pr-block" style="margin-bottom: 0;">
              <div class="tp-field-label">Amount (in words) :</div>
              <div class="tp-words-value">${escapeHtml(convertNumberToWords(displayTotal, rawCurr))}</div>
            </div>
          </td>
          <td class="num-cell"></td>
        </tr>
      </tbody>
      <tfoot>
        <tr class="grand-total-row">
          <td class="text-right">Total</td>
          <td class="num-cell">${curr} ${formatPrintedAmount(displayTotal)}</td>
        </tr>
      </tfoot>
    </table>
  `;
}

function renderStockJournalSectionHtml(heading: string, rows: any[], curr: string, settings: any): string {
  const total = rows.reduce((s, item) => s + (Number(item.amount) || 0), 0);
  const totalQtyHtml = formatGroupedQuantitiesHtml(rows);
  return `
    <div class="sj-section">
      <div class="sj-heading">${escapeHtml(heading)}</div>
      <table class="data-table tp-grid-table">
        <thead>
          <tr>
            <th style="width: 34%;">Item Name</th>
            <th style="width: 18%;">Location</th>
            <th style="width: 15%;" class="num-cell">Quantity</th>
            <th style="width: 13%;" class="num-cell">Rate</th>
            <th style="width: 20%;" class="num-cell">Amount (${curr})</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length === 0
            ? `<tr><td colspan="5" class="text-center empty-row">No items recorded</td></tr>`
            : rows.map((item: any) => {
                const unitStr = escapeHtml(item.unit || '');
                return `
                  <tr>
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
              }).join('')}
        </tbody>
        <tfoot>
          <tr class="grand-total-row">
            <td colspan="2" class="text-right">Total</td>
            <td class="num-cell" style="text-transform: none;">${totalQtyHtml}</td>
            <td></td>
            <td class="num-cell">${curr} ${formatPrintedAmount(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  `;
}

function renderSalesPurchaseBoxedHtml(
  v: any,
  settings: any,
  companyInfo: {
    name: string;
    address: string;
    vat: string;
    phone: string;
    email: string;
    website: string;
    logoUrl: string;
    printHeader: string;
  }
): string {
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

  const vNoRaw = String(v?.v_no || '').trim();
  const refRaw = String(v?.reference_no || v?.ref_no || '').trim();
  const serialVal = String(v?.serial_no || v?.auto_serial_no || '').trim();
  const formattedDate = formatPrintDate(v?.v_date || v?.date, settings?.dateFormat);
  const refDate = formatOptionalPrintDate(v?.reference_date, settings?.dateFormat);
  const chequeDate = formatOptionalPrintDate(v?.cheque_date, settings?.dateFormat);
  const exchangeRate = Number(v?.exchange_rate) || 1;
  const displayCurrency = v?.currency || '৳';

  const metaCells: Array<{ label: string; value: string }> = [
    { label: vTypeLower === 'sales' ? 'Invoice No.' : 'Voucher No.', value: vNoRaw || refRaw || '—' },
    { label: 'Dated', value: formattedDate }
  ];
  if (serialVal && serialVal !== (vNoRaw || refRaw)) {
    metaCells.push({ label: 'Serial No.', value: serialVal });
  }
  if (refRaw && refRaw !== (vNoRaw || refRaw)) {
    metaCells.push({
      label: refDate ? 'Reference No. & Date' : 'Reference No.',
      value: refDate ? `${refRaw} (${refDate})` : refRaw
    });
  } else if (v?.supplier_invoice_no && v.supplier_invoice_no !== vNoRaw) {
    metaCells.push({ label: 'Supplier Inv. No.', value: v.supplier_invoice_no });
  }
  const modeOrTerms =
    v?.payment_terms ||
    (v?.payment_mode && String(v.payment_mode).toLowerCase() !== 'others' ? v.payment_mode : '');
  if (modeOrTerms) {
    metaCells.push({ label: 'Mode/Terms of Payment', value: String(modeOrTerms) });
  }
  if (v?.order_no) {
    metaCells.push({ label: "Buyer's Order No.", value: String(v.order_no) });
  }
  if (v?.cash_bank_ledger_name) {
    metaCells.push({ label: 'Account', value: String(v.cash_bank_ledger_name) });
  }
  if (v?.sales_purchase_ledger_name) {
    metaCells.push({ label: 'Ledger', value: String(v.sales_purchase_ledger_name) });
  }
  if (v?.salesperson_name) {
    metaCells.push({ label: 'Salesperson', value: String(v.salesperson_name) });
  }
  if (v?.bank_name) {
    metaCells.push({ label: 'Bank Name', value: String(v.bank_name) });
  }
  if (v?.cheque_no) {
    metaCells.push({
      label: 'Cheque / Inst. No.',
      value: chequeDate ? `${v.cheque_no} (${chequeDate})` : String(v.cheque_no)
    });
  }
  if (exchangeRate !== 1) {
    metaCells.push({ label: 'Exchange Rate', value: `${displayCurrency} (1 = ${exchangeRate})` });
  }

  const metaRowsHtml: string[] = [];
  for (let i = 0; i < metaCells.length; i += 2) {
    const left = metaCells[i];
    const right = metaCells[i + 1];
    if (right) {
      metaRowsHtml.push(`
        <tr>
          <td class="tp-meta-cell">
            <div class="tp-meta-k">${escapeHtml(left.label)}</div>
            <div class="tp-meta-v">${escapeHtml(left.value)}</div>
          </td>
          <td class="tp-meta-cell">
            <div class="tp-meta-k">${escapeHtml(right.label)}</div>
            <div class="tp-meta-v">${escapeHtml(right.value)}</div>
          </td>
        </tr>
      `);
    } else {
      metaRowsHtml.push(`
        <tr>
          <td class="tp-meta-cell" colspan="2">
            <div class="tp-meta-k">${escapeHtml(left.label)}</div>
            <div class="tp-meta-v">${escapeHtml(left.value)}</div>
          </td>
        </tr>
      `);
    }
  }

  const companyContactLines: string[] = [];
  if (companyInfo.vat) companyContactLines.push(`VAT/BIN/TIN: ${escapeHtml(companyInfo.vat)}`);
  const cInline: string[] = [];
  if (settings?.showPrintPhone !== false && companyInfo.phone) cInline.push(`Phone: ${escapeHtml(companyInfo.phone)}`);
  if (settings?.showPrintEmail !== false && companyInfo.email) cInline.push(`Email: ${escapeHtml(companyInfo.email)}`);
  if (cInline.length > 0) companyContactLines.push(cInline.join(' &nbsp;|&nbsp; '));
  if (settings?.showPrintWebsite !== false && companyInfo.website) {
    companyContactLines.push(`Web: ${escapeHtml(companyInfo.website)}`);
  }

  const hasConsignee = Boolean(
    v?.consignee_name &&
      (v.consignee_name.toLowerCase() !== String(v.party_ledger_name || '').toLowerCase() ||
        (v.consignee_address && v.consignee_address !== v.party_address))
  );

  const partyContactParts: string[] = [];
  if (v?.party_phone) partyContactParts.push(`Contact: ${escapeHtml(v.party_phone)}`);
  if (v?.party_email) partyContactParts.push(`Email: ${escapeHtml(v.party_email)}`);

  const inv: any[] = Array.isArray(v?.inventory) ? v.inventory : [];
  const tableHtml =
    inv.length > 0
      ? renderInventoryTableHtml(v, settings, true)
      : renderAccountingTableHtml(v, settings, { attached: true, includeNarrationRow: false });

  const safeTotal = Number(v?.total_amount) || 0;
  const declarationText =
    v?.declaration ||
    settings?.printDeclaration ||
    (vTypeLower === 'sales'
      ? 'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.'
      : '');
  const showSig = !(
    settings?.showSignature1 === false &&
    settings?.showSignature2 === false &&
    settings?.showSignature3 === false
  );

  return `
    <div class="tp-inv-header">
      <div class="tp-inv-left">
        <div class="tp-inv-party-block tp-inv-company-block">
          ${companyInfo.logoUrl ? `<div class="tp-inv-logo"><img src="${escapeHtml(companyInfo.logoUrl)}" referrerPolicy="no-referrer" alt="Logo" /></div>` : ''}
          <div style="flex: 1; min-width: 0;">
            ${companyInfo.name ? `<div class="tp-inv-company-name">${escapeHtml(companyInfo.name)}</div>` : ''}
            ${companyInfo.address ? `<div class="tp-inv-line" style="white-space: pre-line;">${escapeHtml(companyInfo.address)}</div>` : ''}
            ${companyContactLines.map(line => `<div class="tp-inv-line">${line}</div>`).join('')}
            ${settings?.showPrintHeader !== false && companyInfo.printHeader ? `<div class="tp-inv-note">${escapeHtml(companyInfo.printHeader)}</div>` : ''}
          </div>
        </div>
        ${hasConsignee ? `
          <div class="tp-inv-party-block tp-inv-divider">
            <div style="min-width: 0; width: 100%;">
              <div class="tp-meta-k">Consignee (Ship to)</div>
              <div class="tp-inv-party-name">${escapeHtml(v.consignee_name)}</div>
              ${v.consignee_address
                ? `<div class="tp-inv-line" style="white-space: pre-line;">${escapeHtml(v.consignee_address)}</div>`
                : `<div class="tp-inv-line tp-muted-line">Address: —</div>`}
              ${v.consignee_phone ? `<div class="tp-inv-line">Contact: ${escapeHtml(v.consignee_phone)}</div>` : ''}
            </div>
          </div>
        ` : ''}
        <div class="tp-inv-party-block tp-inv-divider tp-inv-buyer-block">
          <div style="min-width: 0; width: 100%;">
            <div class="tp-meta-k">${escapeHtml(partyTitle)}</div>
            <div class="tp-inv-party-name">${escapeHtml(v?.party_ledger_name || '—')}</div>
            ${v?.party_address
              ? `<div class="tp-inv-line" style="white-space: pre-line;">${escapeHtml(v.party_address)}</div>`
              : `<div class="tp-inv-line tp-muted-line">Address: —</div>`}
            ${v?.party_vat_no ? `<div class="tp-inv-line">VAT/BIN/TIN: ${escapeHtml(v.party_vat_no)}</div>` : ''}
            ${v?.party_contact_name ? `<div class="tp-inv-line">Attn: ${escapeHtml(v.party_contact_name)}</div>` : ''}
            ${partyContactParts.length > 0 ? `<div class="tp-inv-line">${partyContactParts.join(' &nbsp;|&nbsp; ')}</div>` : ''}
          </div>
        </div>
      </div>
      <div class="tp-inv-right">
        <table class="tp-inv-meta-table">
          <tbody>
            ${metaRowsHtml.join('')}
          </tbody>
        </table>
      </div>
    </div>

    ${tableHtml}

    <div class="tp-inv-footer-box">
      <div class="tp-inv-words-row">
        <div>
          <div class="tp-meta-k">Amount Chargeable (in words)</div>
          <div class="tp-words-value">${escapeHtml(convertNumberToWords(safeTotal, displayCurrency))}</div>
        </div>
        <div class="tp-eoe">E. &amp; O.E</div>
      </div>
      ${v?.narration ? `
        <div class="tp-inv-narration-row">
          <span class="tp-meta-k" style="display: inline; margin-right: 4px;">Remarks / Narration:</span>
          <span class="tp-narration-text">${escapeHtml(v.narration)}</span>
        </div>
      ` : ''}
      ${declarationText || showSig ? `
        <div class="tp-inv-bottom-split">
          <div class="tp-inv-decl">
            ${declarationText ? `
              <div class="tp-meta-k" style="text-decoration: underline; margin-bottom: 2px;">Declaration</div>
              <div>${escapeHtml(declarationText)}</div>
            ` : ''}
          </div>
          ${showSig ? `
            <div class="tp-inv-sign">
              <div class="tp-sig-for">${companyInfo.name ? `for <strong>${escapeHtml(companyInfo.name)}</strong>` : '&nbsp;'}</div>
              <div class="tp-inv-sign-label">Authorised Signatory</div>
            </div>
          ` : ''}
        </div>
      ` : ''}
    </div>
  `;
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

  let mainContentHtml = '';
  if (isSalesPurchase) {
    mainContentHtml = `
      <div class="voucher-title-wrap tp-inv-title-wrap">
        <span class="voucher-title-text">${escapeHtml(headingText)}</span>
      </div>
      ${renderSalesPurchaseBoxedHtml(v, settings, companyInfo)}
    `;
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

    mainContentHtml = `
      ${centeredHeaderHtml}
      ${renderTallyNoDateBarHtml(v, settings)}
      ${renderStockJournalSectionHtml('Source (Consumption)', consumption, curr, settings)}
      ${renderStockJournalSectionHtml('Destination (Production)', production, curr, settings)}
      ${other.length > 0 ? renderStockJournalSectionHtml('Other Stock Items', other, curr, settings) : ''}
      ${consumption.length > 0 && production.length > 0 ? `
        <div class="tp-summary-strip">
          <span><strong>Total Consumption:</strong> ${curr} ${formatPrintedAmount(consTotal)}</span>
          <span><strong>Total Production:</strong> ${curr} ${formatPrintedAmount(prodTotal)}</span>
        </div>
      ` : ''}
      ${v.narration ? `
        <div class="info-strip narration-strip">
          <strong>Narration:</strong> ${escapeHtml(v.narration)}
        </div>
      ` : ''}
      ${renderTallySignaturesHtml(['Checked by', 'Verified by', 'Authorised Signatory'], companyInfo.name, settings)}
    `;
  } else if (isPhysicalStock) {
    mainContentHtml = `
      ${centeredHeaderHtml}
      ${renderTallyNoDateBarHtml(v, settings)}
      ${renderPhysicalStockTableHtml(v, settings)}
      ${v.narration ? `
        <div class="info-strip narration-strip">
          <strong>Narration:</strong> ${escapeHtml(v.narration)}
        </div>
      ` : ''}
      ${renderTallySignaturesHtml(['Checked by', 'Verified by', 'Authorised Signatory'], companyInfo.name, settings)}
    `;
  } else if (isPayment || isReceipt) {
    const sigLabels = isPayment
      ? ["Receiver's Signature", 'Authorised Signatory']
      : ['Authorised Signatory'];
    mainContentHtml = `
      ${centeredHeaderHtml}
      ${renderTallyNoDateBarHtml(v, settings)}
      ${renderPaymentReceiptTableHtml(v, settings, isPayment)}
      ${renderTallySignaturesHtml(sigLabels, companyInfo.name, settings)}
    `;
  } else {
    // Contra, Journal, and any other double-entry accounting voucher
    const entries: any[] = Array.isArray(v.entries) ? v.entries : [];
    const totalDebit = entries.reduce((s, e) => s + (Number(e.debit) || 0), 0);
    const totalCredit = entries.reduce((s, e) => s + (Number(e.credit) || 0), 0);
    const wordsTotal = Math.max(totalDebit, totalCredit, safeTotal);

    mainContentHtml = `
      ${centeredHeaderHtml}
      ${renderTallyNoDateBarHtml(v, settings)}
      ${renderAccountingTableHtml(v, settings, { attached: false, includeNarrationRow: true })}
      <div class="info-strip">
        <strong>Amount (in words) :</strong>
        <span class="tp-words-value" style="margin-left: 4px;">${escapeHtml(convertNumberToWords(wordsTotal, displayCurrency))}</span>
      </div>
      ${renderTallySignaturesHtml(['Authorised Signatory'], companyInfo.name, settings)}
    `;
  }

  const printedAt = formatPrintedTimestamp(settings);
  const softwareFooter = escapeHtml(
    settings?.appIdentity?.softwareFooterText ||
      settings?.developerContactText ||
      DEFAULT_APP_BRANDING.softwareFooterText
  );
  const footerNote = escapeHtml(resolvePrintFooterText(settings, legal));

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
            margin: 10mm 9mm;
            @top-right {
              content: "Page " counter(page) " of " counter(pages);
              font-size: 7.5px;
              font-weight: 600;
              color: #4b5563;
              font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', Arial, sans-serif;
            }
          }
          html, body {
            margin: 0;
            padding: 0;
            width: 100%;
            height: auto;
            min-height: 0;
            background: #ffffff;
            color: #111827;
            font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
            font-size: 9.5px;
            line-height: 1.35;
            overflow-x: visible;
          }
          body {
            padding: 28px 26px 18px 26px;
          }
          .voucher-doc {
            width: 100%;
            height: auto;
            min-height: 0;
            display: flex;
            flex-direction: column;
            page-break-after: avoid;
            break-after: avoid;
          }
          .voucher-main {
            flex: 1 0 auto;
            width: 100%;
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
            width: 54px;
            height: 54px;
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
            font-size: 16.5px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.3px;
            color: #000000;
            margin: 0;
            line-height: 1.2;
          }
          .company-info {
            font-size: 8.8px;
            color: #1f2937;
            margin-top: 1.5px;
            line-height: 1.3;
          }
          .print-header-note {
            font-size: 8.2px;
            font-style: italic;
            color: #374151;
            margin-top: 2px;
          }
          .voucher-title-wrap {
            text-align: center;
            margin: 2px 0 8px 0;
            page-break-after: avoid;
            break-after: avoid;
          }
          .tp-inv-title-wrap {
            margin: 0 0 6px 0;
          }
          .voucher-title-text {
            display: inline-block;
            font-size: 12px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.7px;
            color: #000000;
            border-bottom: 0.9px solid #1f2937;
            padding: 0 12px 2px 12px;
          }
          .tp-nodate-bar {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
            font-size: 9.1px;
            color: #111827;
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
            font-size: 8.5px;
            color: #374151;
          }
          /* TallyPrime Boxed Invoice Header (Sales / Purchase / Notes) */
          .tp-inv-header {
            display: flex;
            align-items: stretch;
            border: 0.75px solid #1f2937;
            width: 100%;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .tp-inv-left {
            width: 52%;
            border-right: 0.75px solid #374151;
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
            gap: 10px;
            padding: 7px 10px;
          }
          .tp-inv-buyer-block {
            flex: 1 0 auto;
          }
          .tp-inv-divider {
            border-top: 0.75px solid #374151;
          }
          .tp-inv-logo {
            width: 46px;
            height: 46px;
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
            font-size: 12px;
            font-weight: 800;
            color: #000000;
            line-height: 1.25;
            word-break: break-word;
          }
          .tp-inv-party-name {
            font-size: 10px;
            font-weight: 800;
            color: #000000;
            line-height: 1.25;
            margin-top: 1px;
            word-break: break-word;
          }
          .tp-inv-line {
            font-size: 8.3px;
            color: #1f2937;
            line-height: 1.3;
            margin-top: 1.5px;
            word-break: break-word;
          }
          .tp-muted-line {
            color: #6b7280;
          }
          .tp-inv-note {
            font-size: 7.7px;
            font-style: italic;
            color: #374151;
            margin-top: 2px;
          }
          table.tp-inv-meta-table {
            width: 100%;
            height: 100%;
            border-collapse: collapse;
            margin: 0;
            table-layout: fixed;
          }
          table.tp-inv-meta-table td.tp-meta-cell {
            border-right: 0.75px solid #4b5563;
            border-bottom: 0.75px solid #4b5563;
            padding: 5px 8px;
            vertical-align: middle !important;
            width: 50%;
            word-break: break-word;
          }
          table.tp-inv-meta-table td.tp-meta-cell:last-child {
            border-right: none;
          }
          table.tp-inv-meta-table tbody tr:last-child td.tp-meta-cell {
            border-bottom: none;
          }
          .tp-meta-k {
            font-size: 7.8px;
            color: #4b5563;
            line-height: 1.2;
          }
          .tp-meta-v {
            font-size: 9px;
            font-weight: 700;
            color: #000000;
            line-height: 1.25;
            margin-top: 1px;
            font-variant-numeric: tabular-nums;
          }
          /* Tables */
          .sj-section {
            margin-bottom: 10px;
          }
          .sj-heading {
            font-size: 8.8px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            color: #000000;
            background: #f8fafc;
            border: 0.75px solid #1f2937;
            border-bottom: none;
            padding: 4px 8px;
            text-align: center;
            page-break-after: avoid;
            break-after: avoid;
          }
          table.data-table {
            width: 100%;
            max-width: 100%;
            border-collapse: collapse;
            margin: 0 0 8px 0;
            table-layout: auto;
          }
          table.tp-attached-top {
            margin-top: -0.75px;
            margin-bottom: 0;
          }
          .sj-section table.data-table {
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
          table.data-table th, table.data-table td {
            border: 0.75px solid #4b5563;
            padding: 4.5px 7px;
            font-size: 8.8px;
            vertical-align: middle !important;
            line-height: 1.3;
          }
          table.data-table th {
            background: #f8fafc;
            border-color: #1f2937;
            font-size: 8.1px;
            font-weight: 700;
            color: #000000;
            text-align: left;
            padding: 5px 7px;
          }
          table.tp-ledger-table tbody td {
            border-top: none;
            border-bottom: none;
            padding: 4px 8px;
          }
          table.tp-ledger-table tbody tr:first-child td {
            padding-top: 7px;
          }
          table.tp-ledger-table tbody tr.tp-section-label-row td {
            padding-bottom: 1px;
          }
          table.tp-ledger-table tbody tr.tp-narration-row td {
            padding-top: 12px;
            padding-bottom: 7px;
          }
          .tp-part-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
          }
          .tp-part-to {
            justify-content: flex-start;
            padding-left: 14px;
          }
          .tp-to-prefix {
            font-weight: 600;
            color: #374151;
            min-width: 16px;
          }
          .tp-part-name {
            font-weight: 700;
            color: #000000;
            word-break: break-word;
          }
          .tp-drcr {
            font-size: 8.2px;
            font-weight: 700;
            color: #111827;
            flex-shrink: 0;
          }
          .tp-indent-sub {
            padding-left: 30px;
          }
          .tp-pr-indent {
            padding-left: 18px !important;
          }
          .tp-pr-block {
            margin-bottom: 6px;
          }
          .tp-field-label {
            font-size: 8.2px;
            font-weight: 700;
            color: #374151;
            line-height: 1.25;
          }
          .tp-pr-value {
            font-size: 9px;
            font-weight: 700;
            color: #000000;
            padding-left: 10px;
            margin-top: 1px;
          }
          .tp-narration-text {
            font-size: 8.6px;
            font-style: italic;
            color: #1f2937;
            white-space: pre-wrap;
            word-break: break-word;
            padding-left: 10px;
            margin-top: 1px;
          }
          .tp-words-value {
            font-size: 8.9px;
            font-weight: 700;
            color: #000000;
            text-transform: capitalize;
          }
          .tp-pr-details-cell .tp-words-value {
            padding-left: 10px;
            margin-top: 1px;
          }
          .tp-pr-details-cell .subline {
            padding-left: 10px;
          }
          .desc-cell {
            text-align: left;
            word-break: break-word;
            overflow-wrap: break-word;
          }
          .item-title {
            font-weight: 700;
            color: #000000;
          }
          .subline {
            font-size: 7.7px;
            color: #4b5563;
            margin-top: 1.5px;
            line-height: 1.25;
          }
          .num-cell {
            text-align: right !important;
            white-space: nowrap;
            font-variant-numeric: tabular-nums;
            padding-right: 9px !important;
            padding-left: 6px !important;
            letter-spacing: 0;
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
            color: #6b7280;
            font-style: italic;
            padding: 14px 8px !important;
          }
          tr.summary-row td {
            background: #f9fafb;
            font-weight: 600;
            color: #1f2937;
          }
          tr.grand-total-row td {
            background: #f8fafc;
            font-weight: 800;
            font-size: 9.1px;
            color: #000000;
            border-top: 0.9px solid #1f2937;
            border-bottom: 2.5px double #1f2937;
            padding: 5px 7px;
          }
          /* Sales/Purchase Attached Footer Box */
          .tp-inv-footer-box {
            border: 0.75px solid #1f2937;
            border-top: none;
            width: 100%;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .tp-inv-words-row {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 12px;
            padding: 6px 10px;
          }
          .tp-eoe {
            font-size: 7.7px;
            font-style: italic;
            color: #374151;
            white-space: nowrap;
            flex-shrink: 0;
          }
          .tp-inv-narration-row {
            border-top: 0.6px solid #cbd5e1;
            padding: 4px 10px;
            font-size: 8.3px;
          }
          .tp-inv-narration-row .tp-narration-text {
            padding-left: 0;
            display: inline;
          }
          .tp-inv-bottom-split {
            display: flex;
            align-items: stretch;
            border-top: 0.75px solid #374151;
          }
          .tp-inv-decl {
            width: 56%;
            padding: 6px 10px;
            font-size: 7.7px;
            color: #374151;
            line-height: 1.3;
          }
          .tp-inv-sign {
            width: 44%;
            border-left: 0.75px solid #374151;
            padding: 6px 10px;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            align-items: flex-end;
            min-height: 60px;
          }
          .tp-inv-sign-label {
            font-size: 8.3px;
            font-weight: 700;
            color: #111827;
          }
          /* Strips & Signatures */
          .tp-summary-strip {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
            border: 0.75px solid #374151;
            background: #f8fafc;
            padding: 5px 10px;
            margin-bottom: 8px;
            font-size: 8.7px;
            font-variant-numeric: tabular-nums;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .info-strip {
            border: 0.75px solid #cbd5e1;
            background: #f8fafc;
            padding: 5px 10px;
            margin-bottom: 8px;
            font-size: 8.7px;
            color: #111827;
            line-height: 1.35;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .narration-strip {
            background: #ffffff;
            font-style: italic;
            color: #1f2937;
            white-space: pre-wrap;
            word-break: break-word;
          }
          .tp-sig-row {
            display: flex;
            align-items: flex-end;
            gap: 24px;
            margin-top: 26px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .tp-sig-slot {
            width: 175px;
            text-align: center;
          }
          .tp-sig-slot.tp-sig-right {
            text-align: right;
            width: 210px;
          }
          .tp-sig-for {
            font-size: 8.2px;
            color: #1f2937;
            margin-bottom: 28px;
            min-height: 11px;
          }
          .tp-sig-line {
            border-top: 0.75px solid #1f2937;
            padding-top: 4px;
            font-size: 8.4px;
            font-weight: 700;
            color: #111827;
          }
          .voucher-footer {
            margin-top: auto;
            margin-bottom: 0;
            padding-top: 12px;
            width: 100%;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .voucher-footer-meta {
            border-top: 0.6px solid #cbd5e1;
            padding-top: 4px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
            font-size: 7.3px;
            color: #4b5563;
          }
          .voucher-footer-thanks {
            margin-top: 3px;
            text-align: center;
            font-size: 8.4px;
            font-weight: 600;
            color: #1f2937;
            letter-spacing: 0.15px;
          }
          /* Keep compatibility with getVoucherMetaHtml callers */
          .meta-box {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 14px;
            border: 0.75px solid #374151;
            background: #f8fafc;
            padding: 8px 12px;
            margin-bottom: 8px;
          }
          @media print {
            html, body {
              height: auto !important;
              min-height: 0 !important;
              margin: 0 !important;
              padding: 0 !important;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .voucher-doc {
              /* 297mm A4 minus 20mm top/bottom @page margins = 277mm; 266mm leaves a safe cushion to avoid blank page 2 */
              min-height: 266mm;
            }
          }
        </style>
      </head>
      <body>
        <div class="voucher-doc">
          <div class="voucher-main">
            ${mainContentHtml}
          </div>
          <div class="voucher-footer" data-pdf-page-footer="true">
            <div class="voucher-footer-meta">
              <div style="text-align: left; flex: 1;">This is a Computer Generated Document</div>
              <div style="text-align: center; white-space: nowrap;">Printed: ${escapeHtml(printedAt)}</div>
              <div style="text-align: right; flex: 1;">${settings?.showDeveloperContact !== false && softwareFooter ? softwareFooter : ''}</div>
            </div>
            ${footerNote ? `<div class="voucher-footer-thanks">${footerNote}</div>` : ''}
          </div>
        </div>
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
