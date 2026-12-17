import {
  DEFAULT_APP_BRANDING,
  escapeHtml,
  resolveCompanyLegalIdentity,
  sanitizeAssetUrl
} from '../../constants/appIdentity';
import {
  formatNumber,
  formatOptionalDate,
  formatQuantity,
  formatVoucherNo,
  getMovementType,
  parseOptionalDate
} from '../../lib/utils';
import {
  PRINT_FONTS_LINK_TAG,
  resolveCurrencyDisplaySymbol,
  resolvePrintFooterText
} from '../printUtils';

export type StatementOrientation = 'portrait' | 'landscape';

const DATE_FNS_FORMAT_MAP: Record<string, string> = {
  'DD-MM-YYYY': 'dd-MM-yyyy',
  'MM-DD-YYYY': 'MM-dd-yyyy',
  'YYYY-MM-DD': 'yyyy-MM-dd',
  'DD/MM/YYYY': 'dd/MM/yyyy',
  'MM/DD/YYYY': 'MM/dd/yyyy',
  'DD.MM.YYYY': 'dd.MM.yyyy'
};

export const formatStatementDate = (
  value: any,
  dateFormat: string = 'DD-MM-YYYY',
  fallback: string = '—'
): string => {
  const fnsFmt = DATE_FNS_FORMAT_MAP[dateFormat] || 'dd-MM-yyyy';
  return formatOptionalDate(value, fnsFmt, fallback);
};

export const normalizeStatementDatePair = (
  startDate?: string,
  endDate?: string
): { effectiveStart: string; effectiveEnd: string } => {
  const s = String(startDate || '');
  const e = String(endDate || '');
  const ps = parseOptionalDate(s);
  const pe = parseOptionalDate(e);
  if (ps && pe && ps.getTime() > pe.getTime()) {
    return { effectiveStart: e, effectiveEnd: s };
  }
  return { effectiveStart: s, effectiveEnd: e };
};

export const formatBdAmount = (amount: number): string => {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? (Math.abs(num) < 0.0005 ? 0 : num) : 0;
  return new Intl.NumberFormat('en-BD', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(safe);
};

export const formatSignedBdAmount = (amount: number): string => {
  const num = Number(amount);
  if (!Number.isFinite(num) || Math.abs(num) < 0.005) return '0.00';
  const absText = formatBdAmount(Math.abs(num));
  return num < 0 ? `(-)${absText}` : absText;
};

export const resolveReportCurrency = (settings?: any, company?: any): string =>
  resolveCurrencyDisplaySymbol(
    settings?.baseCurrencySymbol || company?.baseCurrencySymbol || company?.currency,
    settings
  );

export const sanitizeFileSegment = (value: any, fallback: string = 'Report'): string => {
  const cleaned = String(value ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9\u0980-\u09FF_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
};

export const formatDrCrAmount = (amount: number): string => {
  const num = Number(amount);
  if (!Number.isFinite(num) || Math.abs(num) < 0.005) return '0.00';
  return `${formatBdAmount(Math.abs(num))} ${num >= 0 ? 'Dr' : 'Cr'}`;
};

export const formatVoucherRefDisplay = (v: any): string => {
  const raw = v?.v_no || v?.reference_no || v?.ref_no || '';
  const formatted = formatVoucherNo(raw == null ? '' : String(raw));
  return formatted === '-' ? '—' : formatted;
};

export const resolveVoucherDebitCredit = (v: any): { debit: number; credit: number } => {
  const vTypeLower = String(v?.v_type || v?.type || '').trim().toLowerCase();
  const attachedEntries = Array.isArray(v?.entries)
    ? v.entries
    : Array.isArray(v?.voucher_entries)
      ? v.voucher_entries
      : [];

  let entryDr = 0;
  let entryCr = 0;
  attachedEntries.forEach((e: any) => {
    let d = Number(e?.debit) || 0;
    let c = Number(e?.credit) || 0;
    if (d === 0 && c === 0) {
      const a = Number(e?.amount) || 0;
      if (a !== 0) {
        const side = String(e?.type || e?.dr_cr || e?.drcr || '').trim().toLowerCase();
        if (side === 'cr' || side === 'credit') c = Math.abs(a);
        else d = Math.abs(a);
      }
    }
    entryDr += d;
    entryCr += c;
  });

  const rawAmt = Number(v?.total_amount) || Number(v?.amount) || 0;
  const isDebitType = ['sales', 'payment', 'debit note', 'purchase return'].includes(vTypeLower);
  const isCreditType = ['purchase', 'receipt', 'credit note', 'sales return'].includes(vTypeLower);

  if (vTypeLower === 'journal' || vTypeLower === 'contra') {
    if (attachedEntries.length > 0 && (entryDr > 0 || entryCr > 0)) {
      return { debit: entryDr, credit: entryCr };
    }
    return {
      debit: Number(v?.debit) || rawAmt,
      credit: Number(v?.credit) || rawAmt
    };
  }
  if (isDebitType) {
    return { debit: rawAmt || Math.max(entryDr, entryCr), credit: 0 };
  }
  if (isCreditType) {
    return { debit: 0, credit: rawAmt || Math.max(entryDr, entryCr) };
  }
  if (attachedEntries.length > 0 && (entryDr > 0 || entryCr > 0)) {
    return { debit: entryDr, credit: entryCr };
  }
  return {
    debit: Number(v?.debit) || rawAmt,
    credit: Number(v?.credit) || 0
  };
};

const cleanLabel = (value: any): string => {
  const s = String(value ?? '').trim();
  if (!s || s === '-' || s === '—') return '';
  const lower = s.toLowerCase();
  if (lower === 'n/a' || lower === 'null' || lower === 'undefined') return '';
  return s;
};

const cleanVchNo = (value: any): string => {
  const formatted = formatVoucherNo(value == null ? '' : String(value));
  return formatted === '-' ? '' : formatted;
};

interface SummaryCard {
  label: string;
  value: string;
  subValue?: string;
  tone?: 'default' | 'positive' | 'negative';
}

interface StatementShellOptions {
  title: string;
  subtitle?: string;
  documentTitle?: string;
  settings?: any;
  company?: any;
  orientation: StatementOrientation;
  summaryCards?: SummaryCard[];
  bodyHtml: string;
  extraCss?: string;
  compactSignatures?: boolean;
}

const buildStatementSignaturesHtml = (settings: any = {}, compact: boolean = false): string => {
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
  const gap = alignment === 'spread' ? '16px' : '36px';
  const marginTop = compact ? '30px' : '38px';

  return `
    <div class="stmt-signatures" style="justify-content: ${justifyMap[alignment] || 'space-between'}; gap: ${gap}; margin-top: ${marginTop};">
      ${show1 ? `<div class="stmt-sig-line">${escapeHtml(settings?.printSignature1 || 'Prepared By')}</div>` : ''}
      ${show2 ? `<div class="stmt-sig-line">${escapeHtml(settings?.printSignature2 || 'Checked By')}</div>` : ''}
      ${show3 ? `<div class="stmt-sig-line">${escapeHtml(settings?.printSignature3 || 'Authorized Signatory')}</div>` : ''}
    </div>
  `;
};

const buildStatementShellHtml = ({
  title,
  subtitle,
  documentTitle,
  settings = {},
  company,
  orientation,
  summaryCards = [],
  bodyHtml,
  extraCss = '',
  compactSignatures = false
}: StatementShellOptions): string => {
  const legal = resolveCompanyLegalIdentity(settings, company);
  const safeLogoUrl = sanitizeAssetUrl(legal.companyLogo || '');
  const isLayout1 = settings?.reportLayout === 'Layout 1';
  const fontStack = isLayout1
    ? "'JetBrains Mono', 'Hind Siliguri', 'Noto Sans Bengali', Courier, monospace"
    : "'Inter', 'Hind Siliguri', 'Noto Sans Bengali', Arial, Helvetica, sans-serif";
  const headerBg = isLayout1 ? '#f3f4f6' : '#f8fafc';
  const totalBg = isLayout1 ? '#f3f4f6' : '#f8fafc';
  const groupBg = isLayout1 ? '#f8fafc' : '#f1f5f9';

  const contactParts: string[] = [];
  if (settings?.showPrintPhone !== false && cleanLabel(legal.printPhone)) {
    contactParts.push(`Phone: ${escapeHtml(legal.printPhone)}`);
  }
  if (settings?.showPrintEmail !== false && cleanLabel(legal.printEmail)) {
    contactParts.push(`E-Mail: ${escapeHtml(legal.printEmail)}`);
  }
  if (settings?.showPrintWebsite !== false && cleanLabel(legal.printWebsite)) {
    contactParts.push(`Web: ${escapeHtml(legal.printWebsite)}`);
  }

  const now = new Date();
  const dateFmt = settings?.dateFormat || 'DD-MM-YYYY';
  const printedAt = `${formatStatementDate(now, dateFmt, '')} ${now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  })}`.trim();

  const resolvedFooter = resolvePrintFooterText(settings, legal);
  const showDeveloperContact = settings?.showDeveloperContact !== false;
  const softwareFooter = showDeveloperContact
    ? String(
        settings?.appIdentity?.softwareFooterText ||
          settings?.developerContactText ||
          DEFAULT_APP_BRANDING.softwareFooterText ||
          ''
      ).trim()
    : '';

  const summaryHtml =
    summaryCards.length > 0
      ? `
        <div class="stmt-summary-grid" style="grid-template-columns: repeat(${summaryCards.length}, minmax(0, 1fr));">
          ${summaryCards
            .map((card) => {
              const toneColor =
                card.tone === 'positive'
                  ? '#15803d'
                  : card.tone === 'negative'
                    ? '#b91c1c'
                    : '#000000';
              return `
                <div class="stmt-summary-card">
                  <div class="stmt-summary-label">${escapeHtml(card.label)}</div>
                  <div class="stmt-summary-value" style="color: ${toneColor};">${escapeHtml(card.value)}</div>
                  ${card.subValue ? `<div class="stmt-summary-sub">${escapeHtml(card.subValue)}</div>` : ''}
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : '';

  const pageMargin = orientation === 'landscape' ? '10mm 8mm' : '11mm 9mm';
  const bodyPad = orientation === 'landscape' ? '26px 22px 18px 22px' : '28px 24px 20px 24px';

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(documentTitle || title)}</title>
        ${PRINT_FONTS_LINK_TAG}
        <style>
          * { box-sizing: border-box; }
          @page {
            size: A4 ${orientation};
            margin: ${pageMargin};
            @top-right {
              content: "Page " counter(page) " of " counter(pages);
              font-family: ${fontStack};
              font-size: 8px;
              font-weight: 600;
              color: #4b5563;
            }
          }
          body {
            font-family: ${fontStack};
            margin: 0;
            padding: ${bodyPad};
            color: #000000;
            background-color: #ffffff;
            font-size: 9.2px;
            line-height: 1.32;
          }
          .stmt-doc {
            display: flex;
            flex-direction: column;
            width: 100%;
          }
          .stmt-main {
            flex: 1 0 auto;
            width: 100%;
          }
          .stmt-header {
            display: flex;
            align-items: center;
            justify-content: center;
            padding-bottom: 7px;
            border-bottom: 1.25px solid #000000;
            margin-bottom: 8px;
          }
          .stmt-logo-box {
            width: 54px;
            height: 54px;
            flex-shrink: 0;
          }
          .stmt-logo-box img {
            width: 100%;
            height: 100%;
            object-fit: contain;
          }
          .stmt-header-center {
            flex: 1;
            text-align: center;
            min-width: 0;
          }
          .stmt-company-name {
            font-size: 16px;
            font-weight: 800;
            text-transform: uppercase;
            color: #000000;
            letter-spacing: 0.02em;
            line-height: 1.2;
          }
          .stmt-company-sub {
            font-size: 8.6px;
            color: #1f2937;
            margin-top: 1.5px;
            white-space: pre-line;
          }
          .stmt-print-header {
            font-size: 8.4px;
            font-style: italic;
            color: #374151;
            margin-top: 2px;
          }
          .stmt-title-block {
            text-align: center;
            margin-bottom: 8px;
          }
          .stmt-title {
            display: inline-block;
            font-size: 12.2px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: #000000;
            border-bottom: 0.75px solid #000000;
            padding-bottom: 1px;
          }
          .stmt-subtitle {
            font-size: 8.8px;
            font-weight: 600;
            color: #1f2937;
            margin-top: 2.5px;
          }
          .stmt-summary-grid {
            display: grid;
            gap: 6px;
            margin-bottom: 9px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .stmt-summary-card {
            border: 0.75px solid #94a3b8;
            background-color: #f8fafc;
            padding: 5px 8px;
          }
          .stmt-summary-label {
            font-size: 7.4px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            color: #475569;
            margin-bottom: 1.5px;
          }
          .stmt-summary-value {
            font-size: 10px;
            font-weight: 800;
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .stmt-summary-sub {
            font-size: 7.5px;
            color: #475569;
            margin-top: 1px;
            font-variant-numeric: tabular-nums;
          }
          table.stmt-table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            border: 0.75px solid #111827;
            font-size: 8.8px;
          }
          table.stmt-table thead {
            display: table-header-group;
          }
          table.stmt-table tfoot {
            display: table-row-group;
          }
          table.stmt-table tr {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          table.stmt-table th {
            border: 0.75px solid #111827;
            background-color: ${headerBg};
            color: #000000;
            font-weight: 700;
            font-size: 8.1px;
            text-transform: uppercase;
            letter-spacing: 0.02em;
            padding: 4.5px 5.5px;
            text-align: left;
            vertical-align: middle !important;
          }
          table.stmt-table td {
            border-left: 0.5px solid #64748b;
            border-right: 0.5px solid #64748b;
            border-top: 0.5px solid #cbd5e1;
            border-bottom: 0.5px solid #cbd5e1;
            padding: 3.5px 5.5px;
            color: #000000;
            vertical-align: middle !important;
            word-break: break-word;
            overflow-wrap: anywhere;
          }
          table.stmt-table th.num-col,
          table.stmt-table td.num-col {
            text-align: right;
            white-space: nowrap;
            word-break: normal;
            overflow-wrap: normal;
            font-variant-numeric: tabular-nums;
          }
          table.stmt-table th.center-col,
          table.stmt-table td.center-col {
            text-align: center;
          }
          table.stmt-table td.date-col {
            white-space: nowrap;
            word-break: normal;
            font-variant-numeric: tabular-nums;
          }
          table.stmt-table tr.group-row td {
            background-color: ${groupBg};
            font-weight: 700;
            border-top: 0.75px solid #334155;
            border-bottom: 0.5px solid #94a3b8;
          }
          table.stmt-table tr.stripe-row td {
            background-color: #f8fafc;
          }
          table.stmt-table tr.total-row td {
            background-color: ${totalBg};
            font-weight: 800;
            color: #000000;
            border-top: 1px solid #000000;
            border-bottom: 2.5px double #000000;
            padding-top: 5px;
            padding-bottom: 5px;
          }
          table.stmt-table tr.empty-row td {
            text-align: center;
            color: #64748b;
            font-style: italic;
            padding: 14px 8px;
          }
          .stmt-note {
            margin-top: 7px;
            font-size: 8px;
            color: #374151;
            line-height: 1.35;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .stmt-alert {
            margin-top: 8px;
            padding: 6px 8px;
            border: 0.75px solid #dc2626;
            background-color: #fef2f2;
            color: #991b1b;
            font-size: 8.4px;
            font-weight: 700;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .stmt-signatures {
            display: flex;
            align-items: flex-end;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .stmt-sig-line {
            border-top: 0.75px solid #000000;
            width: 155px;
            text-align: center;
            padding-top: 3.5px;
            font-size: 8.4px;
            font-weight: 700;
            text-transform: uppercase;
            color: #111827;
          }
          .report-footer {
            margin-top: 18px;
            padding-top: 8px;
            width: 100%;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .report-footer-meta {
            border-top: 0.75px solid #cbd5e1;
            padding-top: 4.5px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
            font-size: 7.7px;
            color: #4b5563;
          }
          .report-footer-thanks {
            margin-top: 3px;
            text-align: center;
            font-size: 8.5px;
            font-weight: 600;
            color: #1f2937;
            letter-spacing: 0.02em;
          }
          ${extraCss}
          @media print {
            body {
              padding: 0;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .stmt-doc {
              display: block;
              min-height: 0;
            }
            .report-footer {
              margin-top: 14px;
              padding-top: 6px;
            }
          }
        </style>
      </head>
      <body>
        <div class="stmt-doc">
          <div class="stmt-main">
            <div class="stmt-header">
              ${safeLogoUrl ? `<div class="stmt-logo-box" style="margin-right: 12px;"><img src="${escapeHtml(safeLogoUrl)}" referrerPolicy="no-referrer" /></div>` : ''}
              <div class="stmt-header-center">
                ${cleanLabel(legal.companyName) ? `<div class="stmt-company-name">${escapeHtml(legal.companyName)}</div>` : ''}
                ${cleanLabel(legal.companyAddress) ? `<div class="stmt-company-sub">${escapeHtml(legal.companyAddress)}</div>` : ''}
                ${cleanLabel(legal.vatBinTin) ? `<div class="stmt-company-sub">VAT/BIN/TIN: ${escapeHtml(legal.vatBinTin)}</div>` : ''}
                ${contactParts.length > 0 ? `<div class="stmt-company-sub">${contactParts.join(' | ')}</div>` : ''}
                ${settings?.showPrintHeader !== false && cleanLabel(legal.printHeader) ? `<div class="stmt-print-header">${escapeHtml(legal.printHeader)}</div>` : ''}
              </div>
              ${safeLogoUrl ? `<div class="stmt-logo-box" style="margin-left: 12px;" aria-hidden="true"></div>` : ''}
            </div>

            <div class="stmt-title-block">
              <div class="stmt-title">${escapeHtml(title)}</div>
              ${subtitle ? `<div class="stmt-subtitle">${escapeHtml(subtitle)}</div>` : ''}
            </div>

            ${summaryHtml}
            ${bodyHtml}
            ${buildStatementSignaturesHtml(settings, compactSignatures)}
          </div>

          <div class="report-footer" data-pdf-page-footer="true">
            <div class="report-footer-meta">
              <div style="text-align: left; flex: 1;">This is a Computer Generated Document</div>
              <div style="text-align: center; white-space: nowrap;">Printed: ${escapeHtml(printedAt)}</div>
              <div style="text-align: right; flex: 1;">${escapeHtml(softwareFooter)}</div>
            </div>
            ${resolvedFooter ? `<div class="report-footer-thanks">${escapeHtml(resolvedFooter)}</div>` : ''}
          </div>
        </div>
      </body>
    </html>
  `;
};

// ============================================================================
// 1. BALANCE SHEET
// ============================================================================

export interface BalanceSheetPrintOptions {
  liabilityGroups: any[];
  assetGroups: any[];
  openingBalanceDiff?: number;
  asOnDate: string;
  settings?: any;
  company?: any;
  showSubGroups?: boolean;
  hideZeroRows?: boolean;
}

interface TAccountCellRow {
  kind: 'group' | 'sub' | 'section' | 'diff' | 'highlight-pos' | 'highlight-neg' | 'empty';
  label: string;
  amount: string;
  negative?: boolean;
}

const renderPairedTAccountTable = (
  leftHeader: string,
  rightHeader: string,
  safeCurr: string,
  leftRows: TAccountCellRow[],
  rightRows: TAccountCellRow[],
  leftTotalLabel: string,
  leftTotalAmount: string,
  rightTotalLabel: string,
  rightTotalAmount: string,
  emptyMessage: string
): string => {
  const maxLen = Math.max(leftRows.length, rightRows.length);
  const blankCell = (): TAccountCellRow => ({ kind: 'empty', label: '', amount: '' });

  const renderSide = (row: TAccountCellRow, isLeft: boolean): string => {
    const spineClass = isLeft ? ' t-spine' : '';
    if (row.kind === 'empty') {
      return `<td class="t-empty"></td><td class="num-col t-empty${spineClass}"></td>`;
    }
    if (row.kind === 'section') {
      return `<td colspan="2" class="t-section${spineClass}">${escapeHtml(row.label)}</td>`;
    }
    const cls =
      row.kind === 'group'
        ? 't-group'
        : row.kind === 'sub'
          ? 't-sub'
          : row.kind === 'diff'
            ? 't-diff'
            : row.kind === 'highlight-pos'
              ? 't-pos'
              : 't-neg';
    const negClass = row.negative ? ' t-neg-val' : '';
    return `
      <td class="${cls} t-label">${row.kind === 'sub' ? '&bull; ' : ''}${escapeHtml(row.label)}</td>
      <td class="num-col ${cls}${negClass}${spineClass}">${escapeHtml(row.amount)}</td>
    `;
  };

  const bodyRowsHtml =
    maxLen > 0
      ? Array.from({ length: maxLen }, (_, idx) => {
          const left = leftRows[idx] || blankCell();
          const right = rightRows[idx] || blankCell();
          return `<tr>${renderSide(left, true)}${renderSide(right, false)}</tr>`;
        }).join('')
      : `<tr class="empty-row"><td colspan="4">${escapeHtml(emptyMessage)}</td></tr>`;

  return `
    <table class="stmt-table t-account-table">
      <thead>
        <tr>
          <th style="width: 34%;">${escapeHtml(leftHeader)}</th>
          <th class="num-col t-spine" style="width: 16%;">Amount (${safeCurr})</th>
          <th style="width: 34%;">${escapeHtml(rightHeader)}</th>
          <th class="num-col" style="width: 16%;">Amount (${safeCurr})</th>
        </tr>
      </thead>
      <tbody>
        ${bodyRowsHtml}
      </tbody>
      <tfoot>
        <tr class="total-row">
          <td style="text-transform: uppercase;">${escapeHtml(leftTotalLabel)}</td>
          <td class="num-col t-spine">${escapeHtml(leftTotalAmount)}</td>
          <td style="text-transform: uppercase;">${escapeHtml(rightTotalLabel)}</td>
          <td class="num-col">${escapeHtml(rightTotalAmount)}</td>
        </tr>
      </tfoot>
    </table>
  `;
};

const T_ACCOUNT_EXTRA_CSS = `
  table.t-account-table th.t-spine,
  table.t-account-table td.t-spine {
    border-right: 0.75px solid #111827 !important;
  }
  table.t-account-table td.t-group {
    font-weight: 700;
    background-color: #f8fafc;
    border-top: 0.5px solid #64748b;
    border-bottom: 0.5px solid #94a3b8;
  }
  table.t-account-table td.t-group.t-label {
    text-transform: uppercase;
    font-size: 8.4px;
    letter-spacing: 0.01em;
  }
  table.t-account-table td.t-sub {
    font-size: 8.1px;
    color: #334155;
    font-style: italic;
    padding-top: 2.5px;
    padding-bottom: 2.5px;
    border-top: 0.5px solid #e2e8f0;
    border-bottom: 0.5px solid #e2e8f0;
  }
  table.t-account-table td.t-sub.t-label {
    padding-left: 16px;
  }
  table.t-account-table td.t-section {
    font-size: 7.4px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #475569;
    background-color: #f1f5f9;
    padding: 3px 5.5px;
    border-top: 0.5px solid #94a3b8;
    border-bottom: 0.5px solid #cbd5e1;
  }
  table.t-account-table td.t-diff {
    color: #b91c1c;
    font-style: italic;
    font-weight: 600;
    background-color: #fef2f2;
    border-top: 0.5px solid #fca5a5;
    border-bottom: 0.5px solid #fca5a5;
  }
  table.t-account-table td.t-pos {
    color: #15803d;
    font-weight: 700;
    background-color: #f0fdf4;
    border-top: 0.5px solid #86efac;
  }
  table.t-account-table td.t-neg {
    color: #b91c1c;
    font-weight: 700;
    background-color: #fef2f2;
    border-top: 0.5px solid #fca5a5;
  }
  table.t-account-table td.t-neg-val {
    color: #b91c1c;
  }
  table.t-account-table td.t-empty {
    border-top: 0.5px solid #f1f5f9;
    border-bottom: 0.5px solid #f1f5f9;
    background-color: #ffffff;
  }
`;

export function buildBalanceSheetPrintHtml(options: BalanceSheetPrintOptions): string {
  const {
    liabilityGroups = [],
    assetGroups = [],
    openingBalanceDiff = 0,
    asOnDate,
    settings = {},
    company,
    showSubGroups = true,
    hideZeroRows = false
  } = options;

  const curr = resolveCurrencyDisplaySymbol(
    settings?.baseCurrencySymbol || company?.baseCurrencySymbol || company?.currency,
    settings
  );
  const safeCurr = escapeHtml(curr);
  const formattedAsOn = formatStatementDate(asOnDate, settings?.dateFormat || 'DD-MM-YYYY');
  const openDiff = Number(openingBalanceDiff) || 0;

  // Always compute totals from complete unfiltered groups (preserves contra/loss signs)
  const totalLiabilitiesRaw = liabilityGroups.reduce((sum, g) => sum + (Number(g?.total) || 0), 0);
  const totalAssetsRaw = assetGroups.reduce((sum, g) => sum + (Number(g?.total) || 0), 0);

  // openingDiff = totalOpeningDebit - totalOpeningCredit
  // Positive (> 0) -> balancing difference sits on Liabilities side
  // Negative (< 0) -> balancing difference sits on Assets side
  const hasOpeningDiff = Math.abs(openDiff) > 0.005;
  const totalLiabilities = totalLiabilitiesRaw + (openDiff > 0.005 ? Math.abs(openDiff) : 0);
  const totalAssets = totalAssetsRaw + (openDiff < -0.005 ? Math.abs(openDiff) : 0);
  const mismatch = Number((totalAssets - totalLiabilities).toFixed(2));
  const hasMismatch = Math.abs(mismatch) > 0.01;

  const buildSideRows = (groups: any[]): TAccountCellRow[] => {
    const out: TAccountCellRow[] = [];
    groups.forEach((group) => {
      const groupTotal = Number(group?.total) || 0;
      const rawSubs = Array.isArray(group?.subItems) ? group.subItems : [];
      const visibleSubs = hideZeroRows
        ? rawSubs.filter((sub: any) => Math.abs(Number(sub?.balance) || 0) >= 0.005)
        : rawSubs;

      if (hideZeroRows && Math.abs(groupTotal) < 0.005 && visibleSubs.length === 0) {
        return;
      }

      out.push({
        kind: 'group',
        label: String(group?.name || 'Unnamed Group'),
        amount: formatSignedBdAmount(groupTotal),
        negative: groupTotal < -0.005
      });

      if (showSubGroups && visibleSubs.length > 0) {
        visibleSubs.forEach((sub: any) => {
          const subBal = Number(sub?.balance) || 0;
          out.push({
            kind: 'sub',
            label: String(sub?.name || ''),
            amount: formatSignedBdAmount(subBal),
            negative: subBal < -0.005
          });
        });
      }
    });
    return out;
  };

  const leftRows = buildSideRows(liabilityGroups);
  const rightRows = buildSideRows(assetGroups);

  if (openDiff > 0.005) {
    leftRows.push({
      kind: 'diff',
      label: 'Difference in opening balances',
      amount: formatBdAmount(Math.abs(openDiff))
    });
  } else if (openDiff < -0.005) {
    rightRows.push({
      kind: 'diff',
      label: 'Difference in opening balances',
      amount: formatBdAmount(Math.abs(openDiff))
    });
  }

  const pnlGroup = liabilityGroups.find((g) => {
    const n = String(g?.name || '').toLowerCase();
    return n.includes('profit & loss') || n.includes('profit and loss');
  });
  const pnlVal = pnlGroup ? Number(pnlGroup.total) || 0 : null;

  const summaryCards: SummaryCard[] = [
    {
      label: `Total Liabilities (${curr})`,
      value: `${curr} ${formatSignedBdAmount(totalLiabilities)}`
    },
    {
      label: `Total Assets (${curr})`,
      value: `${curr} ${formatSignedBdAmount(totalAssets)}`
    }
  ];
  if (pnlVal !== null) {
    summaryCards.push({
      label: pnlVal < -0.005 ? `Profit & Loss (Loss)` : `Profit & Loss A/c`,
      value: `${curr} ${formatSignedBdAmount(pnlVal)}`,
      tone: pnlVal > 0.005 ? 'positive' : pnlVal < -0.005 ? 'negative' : 'default'
    });
  }
  if (hasMismatch) {
    summaryCards.push({
      label: 'Difference (Assets − Liab.)',
      value: `${curr} ${formatSignedBdAmount(mismatch)}`,
      tone: 'negative'
    });
  } else if (hasOpeningDiff) {
    summaryCards.push({
      label: 'Opening Diff.',
      value: `${curr} ${formatBdAmount(Math.abs(openDiff))}`,
      subValue: openDiff > 0 ? 'On Liabilities side' : 'On Assets side',
      tone: 'negative'
    });
  }

  const tableHtml = renderPairedTAccountTable(
    'Liabilities',
    'Assets',
    safeCurr,
    leftRows,
    rightRows,
    'Total Liabilities',
    `${curr} ${formatSignedBdAmount(totalLiabilities)}`,
    'Total Assets',
    `${curr} ${formatSignedBdAmount(totalAssets)}`,
    'No balances recorded as on this date'
  );

  const alertHtml = hasMismatch
    ? `<div class="stmt-alert">Balance Sheet Discrepancy Detected: Assets &minus; Liabilities = ${safeCurr} ${escapeHtml(formatSignedBdAmount(mismatch))}</div>`
    : '';

  return buildStatementShellHtml({
    title: 'Balance Sheet',
    subtitle: `As on ${formattedAsOn}`,
    documentTitle: `Balance Sheet - ${formattedAsOn}`,
    settings,
    company,
    orientation: 'portrait',
    summaryCards,
    bodyHtml: `${tableHtml}${alertHtml}`,
    extraCss: T_ACCOUNT_EXTRA_CSS
  });
}

// ============================================================================
// 2. PROFIT & LOSS ACCOUNT
// ============================================================================

export interface ProfitAndLossPrintOptions {
  tradingData: any;
  plData: any;
  startDate: string;
  endDate: string;
  settings?: any;
  company?: any;
  hideZeroRows?: boolean;
}

export function buildProfitAndLossPrintHtml(options: ProfitAndLossPrintOptions): string {
  const {
    tradingData = {},
    plData = {},
    startDate,
    endDate,
    settings = {},
    company,
    hideZeroRows = false
  } = options;

  const curr = resolveCurrencyDisplaySymbol(
    settings?.baseCurrencySymbol || company?.baseCurrencySymbol || company?.currency,
    settings
  );
  const safeCurr = escapeHtml(curr);
  const dateFmt = settings?.dateFormat || 'DD-MM-YYYY';
  const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(startDate, endDate);
  const formattedStart = formatStatementDate(effectiveStart, dateFmt);
  const formattedEnd = formatStatementDate(effectiveEnd, dateFmt);
  const periodSubtitle =
    formattedStart === formattedEnd
      ? `For ${formattedStart}`
      : `For the Period: ${formattedStart} to ${formattedEnd}`;

  const openingStock = Number(tradingData?.openingStock) || 0;
  const closingStock = Number(tradingData?.closingStock) || 0;
  const purchaseGroups = Array.isArray(tradingData?.purchaseGroups) ? tradingData.purchaseGroups : [];
  const directExpenseGroups = Array.isArray(tradingData?.directExpenseGroups)
    ? tradingData.directExpenseGroups
    : [];
  const salesGroups = Array.isArray(tradingData?.salesGroups) ? tradingData.salesGroups : [];
  const directIncomeGroups = Array.isArray(tradingData?.directIncomeGroups)
    ? tradingData.directIncomeGroups
    : [];
  const indirectExpenseGroups = Array.isArray(plData?.indirectExpenseGroups)
    ? plData.indirectExpenseGroups
    : [];
  const indirectIncomeGroups = Array.isArray(plData?.indirectIncomeGroups)
    ? plData.indirectIncomeGroups
    : [];

  // Preserve ERP sign convention (Dr positive, Cr negative) so contra returns subtract properly
  const totalPurchases = purchaseGroups.reduce((s: number, g: any) => s + (Number(g?.balance) || 0), 0);
  const totalDirectExp = directExpenseGroups.reduce((s: number, g: any) => s + (Number(g?.balance) || 0), 0);
  const totalIndirectExp = indirectExpenseGroups.reduce(
    (s: number, g: any) => s + (Number(g?.balance) || 0),
    0
  );
  const totalSales = -salesGroups.reduce((s: number, g: any) => s + (Number(g?.balance) || 0), 0);
  const totalDirectInc = -directIncomeGroups.reduce((s: number, g: any) => s + (Number(g?.balance) || 0), 0);
  const totalIndirectInc = -indirectIncomeGroups.reduce(
    (s: number, g: any) => s + (Number(g?.balance) || 0),
    0
  );

  const tradingDebit = openingStock + totalPurchases + totalDirectExp;
  const tradingCredit = totalSales + totalDirectInc + closingStock;
  const grossProfit = tradingCredit - tradingDebit;

  const debitTotal = tradingDebit + totalIndirectExp;
  const creditTotal = tradingCredit + totalIndirectInc;
  const netProfit = creditTotal - debitTotal;
  const finalTotal = Math.max(
    debitTotal + (netProfit > 0 ? netProfit : 0),
    creditTotal + (netProfit < 0 ? Math.abs(netProfit) : 0)
  );

  const shouldInclude = (val: number) => !hideZeroRows || Math.abs(val) >= 0.005;

  const leftRows: TAccountCellRow[] = [];
  const rightRows: TAccountCellRow[] = [];

  const leftTrading: TAccountCellRow[] = [];
  if (shouldInclude(openingStock)) {
    leftTrading.push({
      kind: 'group',
      label: 'Opening Stock',
      amount: formatSignedBdAmount(openingStock),
      negative: openingStock < -0.005
    });
  }
  purchaseGroups.forEach((g: any) => {
    const val = Number(g?.balance) || 0;
    if (shouldInclude(val)) {
      leftTrading.push({
        kind: 'group',
        label: String(g?.name || 'Purchase Accounts'),
        amount: formatSignedBdAmount(val),
        negative: val < -0.005
      });
    }
  });
  directExpenseGroups.forEach((g: any) => {
    const val = Number(g?.balance) || 0;
    if (shouldInclude(val)) {
      leftTrading.push({
        kind: 'group',
        label: String(g?.name || 'Direct Expenses'),
        amount: formatSignedBdAmount(val),
        negative: val < -0.005
      });
    }
  });

  const leftIndirect: TAccountCellRow[] = [];
  indirectExpenseGroups.forEach((g: any) => {
    const val = Number(g?.balance) || 0;
    if (shouldInclude(val)) {
      leftIndirect.push({
        kind: 'group',
        label: String(g?.name || 'Indirect Expenses'),
        amount: formatSignedBdAmount(val),
        negative: val < -0.005
      });
    }
  });

  if (leftTrading.length > 0 && leftIndirect.length > 0) {
    leftRows.push({ kind: 'section', label: 'Trading / Direct', amount: '' });
  }
  leftRows.push(...leftTrading);
  if (leftIndirect.length > 0) {
    leftRows.push({ kind: 'section', label: 'Indirect Expenses', amount: '' });
    leftRows.push(...leftIndirect);
  }

  const rightTrading: TAccountCellRow[] = [];
  salesGroups.forEach((g: any) => {
    const val = -(Number(g?.balance) || 0);
    if (shouldInclude(val)) {
      rightTrading.push({
        kind: 'group',
        label: String(g?.name || 'Sales Accounts'),
        amount: formatSignedBdAmount(val),
        negative: val < -0.005
      });
    }
  });
  directIncomeGroups.forEach((g: any) => {
    const val = -(Number(g?.balance) || 0);
    if (shouldInclude(val)) {
      rightTrading.push({
        kind: 'group',
        label: String(g?.name || 'Direct Incomes'),
        amount: formatSignedBdAmount(val),
        negative: val < -0.005
      });
    }
  });
  if (shouldInclude(closingStock)) {
    rightTrading.push({
      kind: 'group',
      label: 'Closing Stock',
      amount: formatSignedBdAmount(closingStock),
      negative: closingStock < -0.005
    });
  }

  const rightIndirect: TAccountCellRow[] = [];
  indirectIncomeGroups.forEach((g: any) => {
    const val = -(Number(g?.balance) || 0);
    if (shouldInclude(val)) {
      rightIndirect.push({
        kind: 'group',
        label: String(g?.name || 'Indirect Incomes'),
        amount: formatSignedBdAmount(val),
        negative: val < -0.005
      });
    }
  });

  if (rightTrading.length > 0 && rightIndirect.length > 0) {
    rightRows.push({ kind: 'section', label: 'Trading / Direct', amount: '' });
  }
  rightRows.push(...rightTrading);
  if (rightIndirect.length > 0) {
    rightRows.push({ kind: 'section', label: 'Indirect Incomes', amount: '' });
    rightRows.push(...rightIndirect);
  }

  // Pad shorter side before balancing Nett Profit / Nett Loss so it anchors cleanly above TOTAL
  if (netProfit > 0.005) {
    while (leftRows.length < rightRows.length - 1) {
      leftRows.push({ kind: 'empty', label: '', amount: '' });
    }
    leftRows.push({
      kind: 'highlight-pos',
      label: 'Nett Profit (Transferred to Capital)',
      amount: formatBdAmount(netProfit)
    });
  } else if (netProfit < -0.005) {
    while (rightRows.length < leftRows.length - 1) {
      rightRows.push({ kind: 'empty', label: '', amount: '' });
    }
    rightRows.push({
      kind: 'highlight-neg',
      label: 'Nett Loss (Transferred to Capital)',
      amount: formatBdAmount(Math.abs(netProfit))
    });
  }

  const summaryCards: SummaryCard[] = [
    {
      label: `Total Incomes (${curr})`,
      value: `${curr} ${formatSignedBdAmount(creditTotal)}`
    },
    {
      label: `Total Expenses (${curr})`,
      value: `${curr} ${formatSignedBdAmount(debitTotal)}`
    },
    {
      label: grossProfit >= -0.005 ? 'Gross Profit' : 'Gross Loss',
      value: `${curr} ${formatBdAmount(Math.abs(grossProfit))}`,
      tone: grossProfit > 0.005 ? 'positive' : grossProfit < -0.005 ? 'negative' : 'default'
    },
    {
      label: netProfit >= -0.005 ? 'Nett Profit' : 'Nett Loss',
      value: `${curr} ${formatBdAmount(Math.abs(netProfit))}`,
      tone: netProfit > 0.005 ? 'positive' : netProfit < -0.005 ? 'negative' : 'default'
    }
  ];

  const formattedTotal = `${curr} ${formatSignedBdAmount(finalTotal)}`;
  const tableHtml = renderPairedTAccountTable(
    'Particulars (Expenses)',
    'Particulars (Incomes)',
    safeCurr,
    leftRows,
    rightRows,
    'Total',
    formattedTotal,
    'Total',
    formattedTotal,
    'No income or expense balances recorded in the selected period'
  );

  return buildStatementShellHtml({
    title: 'Profit & Loss A/c',
    subtitle: periodSubtitle,
    documentTitle: `Profit & Loss Account - ${formattedStart} to ${formattedEnd}`,
    settings,
    company,
    orientation: 'portrait',
    summaryCards,
    bodyHtml: tableHtml,
    extraCss: T_ACCOUNT_EXTRA_CSS
  });
}

// ============================================================================
// 3. TRIAL BALANCE
// ============================================================================

export interface TrialBalancePrintOptions {
  viewFormat?: 'condensed' | 'detailed';
  groups?: any[];
  ledgers?: any[];
  profitAndLoss?: any;
  diff?: any;
  grandTotalDebit?: number;
  grandTotalCredit?: number;
  startDate?: string;
  endDate?: string;
  asOnDate?: string;
  settings?: any;
  company?: any;
}

export interface TrialBalancePrintResult {
  html: string;
  orientation: StatementOrientation;
  subtitle?: string;
}

interface SixColTotals {
  openDr: number;
  openCr: number;
  txnDr: number;
  txnCr: number;
  closeDr: number;
  closeCr: number;
}

const emptySix = (): SixColTotals => ({
  openDr: 0,
  openCr: 0,
  txnDr: 0,
  txnCr: 0,
  closeDr: 0,
  closeCr: 0
});

const addSix = (target: SixColTotals, src: SixColTotals) => {
  target.openDr += src.openDr;
  target.openCr += src.openCr;
  target.txnDr += src.txnDr;
  target.txnCr += src.txnCr;
  target.closeDr += src.closeDr;
  target.closeCr += src.closeCr;
};

const hasAnySix = (t: SixColTotals): boolean =>
  t.openDr >= 0.005 ||
  t.openCr >= 0.005 ||
  t.txnDr >= 0.005 ||
  t.txnCr >= 0.005 ||
  t.closeDr >= 0.005 ||
  t.closeCr >= 0.005;

const extractLedgerSix = (l: any): SixColTotals => {
  const openRaw = Number(l?.openingBalance ?? l?.opening_balance ?? 0) || 0;
  const txnDr = Number(l?.periodDebit ?? 0) || 0;
  const txnCr = Number(l?.periodCredit ?? 0) || 0;
  let closeDr = Number(l?.debit ?? 0) || 0;
  let closeCr = Number(l?.credit ?? 0) || 0;
  if (closeDr === 0 && closeCr === 0 && l?.debit === undefined && l?.credit === undefined) {
    const closeRaw = Number(l?.closingBalance ?? l?.current_balance ?? 0) || 0;
    if (closeRaw > 0) closeDr = closeRaw;
    else if (closeRaw < 0) closeCr = Math.abs(closeRaw);
  }
  return {
    openDr: openRaw > 0 ? openRaw : 0,
    openCr: openRaw < 0 ? Math.abs(openRaw) : 0,
    txnDr,
    txnCr,
    closeDr,
    closeCr
  };
};

const fmtCell = (val: number): string => (Math.abs(val) >= 0.005 ? formatBdAmount(val) : '');

export function buildTrialBalancePrintHtml(
  options: TrialBalancePrintOptions
): TrialBalancePrintResult {
  const {
    viewFormat = 'condensed',
    groups,
    ledgers = [],
    profitAndLoss,
    startDate,
    endDate,
    asOnDate,
    settings = {},
    company
  } = options;

  const curr = resolveCurrencyDisplaySymbol(
    settings?.baseCurrencySymbol || company?.baseCurrencySymbol || company?.currency,
    settings
  );
  const safeCurr = escapeHtml(curr);
  const dateFmt = settings?.dateFormat || 'DD-MM-YYYY';
  const formatLabel = viewFormat === 'detailed' ? 'Detailed' : 'Condensed';

  let subtitle: string | undefined;
  if (startDate || endDate) {
    const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(
      startDate || endDate,
      endDate || startDate
    );
    const fs = formatStatementDate(effectiveStart, dateFmt);
    const fe = formatStatementDate(effectiveEnd, dateFmt);
    subtitle =
      fs === fe ? `As on ${fe} (${formatLabel})` : `Period: ${fs} to ${fe} (${formatLabel})`;
  } else if (asOnDate) {
    subtitle = `As on ${formatStatementDate(asOnDate, dateFmt)} (${formatLabel})`;
  } else {
    subtitle = formatLabel;
  }

  const isHierarchical = Array.isArray(groups);
  const hasExplicitPnl = Boolean(profitAndLoss && profitAndLoss.isExplicitLedger !== false);
  const derivedPnlMemo = Boolean(profitAndLoss && profitAndLoss.isExplicitLedger === false);

  // Detect whether detailed opening/period fields exist so legacy callers still render cleanly
  const ledgerHasSixFields = (l: any) =>
    l && (l.openingBalance !== undefined || l.periodDebit !== undefined || l.periodCredit !== undefined);

  let supportsSixCols = false;
  if (isHierarchical && groups!.length > 0) {
    supportsSixCols = groups!.some((g) => {
      if (Array.isArray(g?.directLedgers) && g.directLedgers.some(ledgerHasSixFields)) return true;
      if (
        Array.isArray(g?.subgroups) &&
        g.subgroups.some((s: any) => Array.isArray(s?.ledgers) && s.ledgers.some(ledgerHasSixFields))
      ) {
        return true;
      }
      return false;
    });
  } else {
    supportsSixCols = ledgers.some(ledgerHasSixFields);
  }

  const extraCss = `
    table.tb-table th.band-end,
    table.tb-table td.band-end {
      border-right: 0.75px solid #111827 !important;
    }
    table.tb-table tr.tb-primary td {
      background-color: #f1f5f9;
      font-weight: 700;
      border-top: 0.75px solid #334155;
      border-bottom: 0.5px solid #94a3b8;
      font-size: 8.5px;
    }
    table.tb-table tr.tb-primary td.tb-name {
      text-transform: uppercase;
      letter-spacing: 0.015em;
    }
    table.tb-table tr.tb-sub td {
      font-weight: 600;
      font-size: 8.2px;
      background-color: #ffffff;
      border-bottom: 0.5px solid #cbd5e1;
    }
    table.tb-table tr.tb-sub td.tb-name {
      padding-left: 16px;
    }
    table.tb-table tr.tb-ledger td {
      font-size: 7.9px;
      font-style: italic;
      color: #334155;
      padding-top: 2.5px;
      padding-bottom: 2.5px;
      border-top: 0.5px solid #e2e8f0;
      border-bottom: 0.5px solid #e2e8f0;
    }
    table.tb-table tr.tb-ledger.tb-depth-2 td.tb-name {
      padding-left: 30px;
    }
    table.tb-table tr.tb-ledger.tb-depth-1 td.tb-name {
      padding-left: 16px;
    }
    table.tb-table tr.tb-pnl td {
      font-weight: 700;
      font-style: italic;
      background-color: #f8fafc;
      border-top: 0.75px solid #334155;
    }
    table.tb-table tr.tb-diff td {
      font-style: italic;
      font-weight: 600;
      color: #b91c1c;
      background-color: #fef2f2;
      border-top: 0.5px solid #fca5a5;
    }
    table.tb-table th.band-head {
      text-align: center;
      font-size: 7.9px;
      padding: 3.5px 4px;
    }
    table.tb-table th.sub-head {
      font-size: 7.6px;
      padding: 3px 4.5px;
    }
  `;

  if (supportsSixCols) {
    const totals = emptySix();
    let rowsHtml = '';
    let activeGroupCount = 0;

    const renderSixCells = (t: SixColTotals): string => `
      <td class="num-col">${fmtCell(t.openDr)}</td>
      <td class="num-col band-end">${fmtCell(t.openCr)}</td>
      <td class="num-col">${fmtCell(t.txnDr)}</td>
      <td class="num-col band-end">${fmtCell(t.txnCr)}</td>
      <td class="num-col">${fmtCell(t.closeDr)}</td>
      <td class="num-col">${fmtCell(t.closeCr)}</td>
    `;

    if (isHierarchical) {
      groups!.forEach((group) => {
        const gTotals = emptySix();
        const subBlocks: Array<{
          name: string;
          totals: SixColTotals;
          ledgers: Array<{ name: string; totals: SixColTotals }>;
        }> = [];

        (group.subgroups || []).forEach((sub: any) => {
          const sTotals = emptySix();
          const visLedgers: Array<{ name: string; totals: SixColTotals }> = [];
          (sub.ledgers || []).forEach((l: any) => {
            const lt = extractLedgerSix(l);
            addSix(sTotals, lt);
            if (hasAnySix(lt)) {
              visLedgers.push({ name: String(l?.name || ''), totals: lt });
            }
          });
          addSix(gTotals, sTotals);
          if (hasAnySix(sTotals) || visLedgers.length > 0) {
            subBlocks.push({ name: String(sub?.name || ''), totals: sTotals, ledgers: visLedgers });
          }
        });

        const directBlocks: Array<{ name: string; totals: SixColTotals }> = [];
        (group.directLedgers || []).forEach((l: any) => {
          const lt = extractLedgerSix(l);
          addSix(gTotals, lt);
          if (hasAnySix(lt)) {
            directBlocks.push({ name: String(l?.name || ''), totals: lt });
          }
        });

        if (!hasAnySix(gTotals)) return;
        activeGroupCount += 1;
        addSix(totals, gTotals);

        rowsHtml += `
          <tr class="tb-primary">
            <td class="tb-name band-end">${escapeHtml(group?.name || '')}</td>
            ${renderSixCells(gTotals)}
          </tr>
        `;

        if (viewFormat === 'detailed') {
          subBlocks.forEach((sb) => {
            rowsHtml += `
              <tr class="tb-sub">
                <td class="tb-name band-end">${escapeHtml(sb.name)}</td>
                ${renderSixCells(sb.totals)}
              </tr>
            `;
            sb.ledgers.forEach((lb) => {
              rowsHtml += `
                <tr class="tb-ledger tb-depth-2">
                  <td class="tb-name band-end">&bull; ${escapeHtml(lb.name)}</td>
                  ${renderSixCells(lb.totals)}
                </tr>
              `;
            });
          });

          directBlocks.forEach((db) => {
            rowsHtml += `
              <tr class="tb-ledger tb-depth-1">
                <td class="tb-name band-end">${escapeHtml(db.name)}</td>
                ${renderSixCells(db.totals)}
              </tr>
            `;
          });
        }
      });
    } else {
      ledgers.forEach((l) => {
        const lt = extractLedgerSix(l);
        if (!hasAnySix(lt)) return;
        activeGroupCount += 1;
        addSix(totals, lt);
        const gName = cleanLabel(l?.group_name || l?.ledger_groups?.name);
        rowsHtml += `
          <tr>
            <td class="band-end">
              <strong>${escapeHtml(l?.name || '')}</strong>${gName ? ` <span style="font-size: 7.5px; color: #64748b;">(${escapeHtml(gName)})</span>` : ''}
            </td>
            ${renderSixCells(lt)}
          </tr>
        `;
      });
    }

    if (hasExplicitPnl) {
      const pnlSix = extractLedgerSix(profitAndLoss);
      if (hasAnySix(pnlSix)) {
        addSix(totals, pnlSix);
        rowsHtml += `
          <tr class="tb-pnl">
            <td class="band-end">${escapeHtml(profitAndLoss.name || 'Profit & Loss A/c')}</td>
            ${renderSixCells(pnlSix)}
          </tr>
        `;
      }
    }

    const openDiff = totals.openDr - totals.openCr;
    const txnDiff = totals.txnDr - totals.txnCr;
    const closeDiff = totals.closeDr - totals.closeCr;
    const diffSix: SixColTotals = {
      openDr: openDiff < -0.005 ? Math.abs(openDiff) : 0,
      openCr: openDiff > 0.005 ? openDiff : 0,
      txnDr: 0,
      txnCr: 0,
      closeDr: closeDiff < -0.005 ? Math.abs(closeDiff) : 0,
      closeCr: closeDiff > 0.005 ? closeDiff : 0
    };
    const hasOpenOrCloseDiff = hasAnySix(diffSix);

    if (hasOpenOrCloseDiff) {
      rowsHtml += `
        <tr class="tb-diff">
          <td class="band-end">Difference in opening balances</td>
          ${renderSixCells(diffSix)}
        </tr>
      `;
    }

    if (!rowsHtml) {
      rowsHtml = `<tr class="empty-row"><td colspan="7">No records or balances found for the selected period</td></tr>`;
    }

    const grand: SixColTotals = {
      openDr: totals.openDr + diffSix.openDr,
      openCr: totals.openCr + diffSix.openCr,
      txnDr: totals.txnDr,
      txnCr: totals.txnCr,
      closeDr: totals.closeDr + diffSix.closeDr,
      closeCr: totals.closeCr + diffSix.closeCr
    };

    const hasTxnMismatch = Math.abs(txnDiff) > 0.01;
    const isBalanced = Math.abs(closeDiff) <= 0.005 && !hasTxnMismatch;

    const summaryCards: SummaryCard[] = [
      {
        label: `Opening Total (${curr})`,
        value: `${curr} ${formatBdAmount(Math.max(totals.openDr, totals.openCr))}`,
        subValue:
          Math.abs(openDiff) > 0.005
            ? `Diff: ${formatBdAmount(Math.abs(openDiff))} ${openDiff > 0 ? 'Dr' : 'Cr'}`
            : 'Balanced'
      },
      {
        label: `Period Debit (${curr})`,
        value: `${curr} ${formatBdAmount(totals.txnDr)}`
      },
      {
        label: `Period Credit (${curr})`,
        value: `${curr} ${formatBdAmount(totals.txnCr)}`
      },
      {
        label: `Closing Total (${curr})`,
        value: `${curr} ${formatBdAmount(Math.max(grand.closeDr, grand.closeCr))}`,
        subValue: isBalanced
          ? `${activeGroupCount} ${isHierarchical ? 'Groups' : 'Accounts'} • Balanced`
          : `Diff: ${formatBdAmount(Math.abs(closeDiff))}`,
        tone: isBalanced ? 'positive' : 'negative'
      }
    ];

    const tableHtml = `
      <table class="stmt-table tb-table">
        <thead>
          <tr>
            <th rowspan="2" class="band-end" style="width: 28%;">Particulars</th>
            <th colspan="2" class="band-head band-end" style="width: 24%;">Opening Balance (${safeCurr})</th>
            <th colspan="2" class="band-head band-end" style="width: 24%;">Transactions (${safeCurr})</th>
            <th colspan="2" class="band-head" style="width: 24%;">Closing Balance (${safeCurr})</th>
          </tr>
          <tr>
            <th class="num-col sub-head" style="width: 12%;">Debit</th>
            <th class="num-col sub-head band-end" style="width: 12%;">Credit</th>
            <th class="num-col sub-head" style="width: 12%;">Debit</th>
            <th class="num-col sub-head band-end" style="width: 12%;">Credit</th>
            <th class="num-col sub-head" style="width: 12%;">Debit</th>
            <th class="num-col sub-head" style="width: 12%;">Credit</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
        <tfoot>
          <tr class="total-row">
            <td class="band-end" style="letter-spacing: 0.08em; text-transform: uppercase;">Grand Total</td>
            <td class="num-col">${formatBdAmount(grand.openDr)}</td>
            <td class="num-col band-end">${formatBdAmount(grand.openCr)}</td>
            <td class="num-col">${formatBdAmount(grand.txnDr)}</td>
            <td class="num-col band-end">${formatBdAmount(grand.txnCr)}</td>
            <td class="num-col">${formatBdAmount(grand.closeDr)}</td>
            <td class="num-col">${formatBdAmount(grand.closeCr)}</td>
          </tr>
        </tfoot>
      </table>
    `;

    const notes: string[] = [];
    if (derivedPnlMemo && profitAndLoss) {
      const dr = Number(profitAndLoss.debit) || 0;
      const cr = Number(profitAndLoss.credit) || 0;
      const side = cr >= dr ? 'Net Profit (Cr)' : 'Net Loss (Dr)';
      const amt = Math.max(dr, cr);
      notes.push(
        `<div class="stmt-note"><strong>Memo &mdash; ${escapeHtml(profitAndLoss.name || 'Profit & Loss A/c')}:</strong> ${side} ${safeCurr} ${escapeHtml(formatBdAmount(amt))} (derived from Income &amp; Expense groups above; not added again to totals).</div>`
      );
    }
    if (hasTxnMismatch) {
      notes.push(
        `<div class="stmt-alert">Note: Period transaction Debit (${safeCurr} ${escapeHtml(formatBdAmount(totals.txnDr))}) and Credit (${safeCurr} ${escapeHtml(formatBdAmount(totals.txnCr))}) differ by ${safeCurr} ${escapeHtml(formatBdAmount(Math.abs(txnDiff)))}.</div>`
      );
    }

    const html = buildStatementShellHtml({
      title: `Trial Balance (${formatLabel})`,
      subtitle,
      documentTitle: `Trial Balance (${formatLabel})`,
      settings,
      company,
      orientation: 'landscape',
      summaryCards,
      bodyHtml: `${tableHtml}${notes.join('')}`,
      extraCss,
      compactSignatures: true
    });

    return { html, orientation: 'landscape', subtitle };
  }

  // Fallback for legacy callers supplying closing-only data (portrait, 3 or 4 columns)
  let sumDr = 0;
  let sumCr = 0;
  let rowsHtml = '';

  if (isHierarchical) {
    groups!.forEach((group) => {
      const gd = Number(group?.debit) || 0;
      const gc = Number(group?.credit) || 0;
      sumDr += gd;
      sumCr += gc;
      rowsHtml += `
        <tr class="tb-primary">
          <td class="tb-name band-end">${escapeHtml(group?.name || '')}</td>
          <td class="num-col">${fmtCell(gd)}</td>
          <td class="num-col">${fmtCell(gc)}</td>
        </tr>
      `;
      if (viewFormat === 'detailed') {
        (group.subgroups || []).forEach((sub: any) => {
          rowsHtml += `
            <tr class="tb-sub">
              <td class="tb-name band-end">${escapeHtml(sub?.name || '')}</td>
              <td class="num-col">${fmtCell(Number(sub?.debit) || 0)}</td>
              <td class="num-col">${fmtCell(Number(sub?.credit) || 0)}</td>
            </tr>
          `;
          (sub.ledgers || []).forEach((sl: any) => {
            rowsHtml += `
              <tr class="tb-ledger tb-depth-2">
                <td class="tb-name band-end">&bull; ${escapeHtml(sl?.name || '')}</td>
                <td class="num-col">${fmtCell(Number(sl?.debit) || 0)}</td>
                <td class="num-col">${fmtCell(Number(sl?.credit) || 0)}</td>
              </tr>
            `;
          });
        });
        (group.directLedgers || []).forEach((dl: any) => {
          rowsHtml += `
            <tr class="tb-ledger tb-depth-1">
              <td class="tb-name band-end">${escapeHtml(dl?.name || '')}</td>
              <td class="num-col">${fmtCell(Number(dl?.debit) || 0)}</td>
              <td class="num-col">${fmtCell(Number(dl?.credit) || 0)}</td>
            </tr>
          `;
        });
      }
    });
  } else {
    ledgers.forEach((l) => {
      const bal = Number(l?.current_balance ?? l?.closingBalance ?? 0) || 0;
      const dr = bal > 0 ? bal : 0;
      const cr = bal < 0 ? Math.abs(bal) : 0;
      if (dr < 0.005 && cr < 0.005) return;
      sumDr += dr;
      sumCr += cr;
      const gName = cleanLabel(l?.ledger_groups?.name || l?.group_name);
      rowsHtml += `
        <tr>
          <td class="band-end"><strong>${escapeHtml(l?.name || '')}</strong>${gName ? ` <span style="font-size: 7.8px; color: #64748b;">(${escapeHtml(gName)})</span>` : ''}</td>
          <td class="num-col">${fmtCell(dr)}</td>
          <td class="num-col">${fmtCell(cr)}</td>
        </tr>
      `;
    });
  }

  if (hasExplicitPnl) {
    const pd = Number(profitAndLoss.debit) || 0;
    const pc = Number(profitAndLoss.credit) || 0;
    sumDr += pd;
    sumCr += pc;
    rowsHtml += `
      <tr class="tb-pnl">
        <td class="band-end">${escapeHtml(profitAndLoss.name || 'Profit & Loss A/c')}</td>
        <td class="num-col">${fmtCell(pd)}</td>
        <td class="num-col">${fmtCell(pc)}</td>
      </tr>
    `;
  }

  const diff = sumDr - sumCr;
  const diffDr = diff < -0.005 ? Math.abs(diff) : 0;
  const diffCr = diff > 0.005 ? diff : 0;
  if (diffDr > 0 || diffCr > 0) {
    rowsHtml += `
      <tr class="tb-diff">
        <td class="band-end">Difference in opening balances</td>
        <td class="num-col">${fmtCell(diffDr)}</td>
        <td class="num-col">${fmtCell(diffCr)}</td>
      </tr>
    `;
  }

  if (!rowsHtml) {
    rowsHtml = `<tr class="empty-row"><td colspan="3">No records or balances found for the selected period</td></tr>`;
  }

  const grandDr = sumDr + diffDr;
  const grandCr = sumCr + diffCr;

  const tableHtml = `
    <table class="stmt-table tb-table">
      <thead>
        <tr>
          <th rowspan="2" class="band-end" style="width: 56%;">Particulars</th>
          <th colspan="2" class="band-head" style="width: 44%;">Closing Balance (${safeCurr})</th>
        </tr>
        <tr>
          <th class="num-col sub-head" style="width: 22%;">Debit</th>
          <th class="num-col sub-head" style="width: 22%;">Credit</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      <tfoot>
        <tr class="total-row">
          <td class="band-end" style="letter-spacing: 0.08em; text-transform: uppercase;">Grand Total</td>
          <td class="num-col">${formatBdAmount(grandDr)}</td>
          <td class="num-col">${formatBdAmount(grandCr)}</td>
        </tr>
      </tfoot>
    </table>
  `;

  const html = buildStatementShellHtml({
    title: `Trial Balance (${formatLabel})`,
    subtitle,
    documentTitle: `Trial Balance (${formatLabel})`,
    settings,
    company,
    orientation: 'portrait',
    summaryCards: [
      { label: `Total Debit (${curr})`, value: `${curr} ${formatBdAmount(grandDr)}` },
      { label: `Total Credit (${curr})`, value: `${curr} ${formatBdAmount(grandCr)}` },
      {
        label: 'Status',
        value: Math.abs(diff) <= 0.005 ? 'Balanced' : `Diff: ${curr} ${formatBdAmount(Math.abs(diff))}`,
        tone: Math.abs(diff) <= 0.005 ? 'positive' : 'negative'
      }
    ],
    bodyHtml: tableHtml,
    extraCss
  });

  return { html, orientation: 'portrait', subtitle };
}

// ============================================================================
// 4. DAY BOOK
// ============================================================================

export interface DaybookPrintOptions {
  vouchers: any[];
  startDate: string;
  endDate: string;
  settings?: any;
  company?: any;
  items?: any[];
  units?: any[];
  users?: any[];
  config?: {
    format?: 'Condensed' | 'Detailed' | string;
    showNarration?: boolean;
    showInventoryDetails?: boolean;
    showStockDescriptions?: boolean;
    showPaymentMode?: boolean;
    showBankDetails?: boolean;
    showEnteredBy?: boolean;
    enableStripeView?: boolean;
  };
  getLedgerNameFn?: (v: any) => string;
}

const formatUnitQtyMap = (map: Map<string, number>): string => {
  const parts: string[] = [];
  map.forEach((qty, unit) => {
    if (qty > 0.0001) {
      const qStr = formatQuantity(qty, unit || undefined);
      parts.push(unit ? `${qStr} ${unit}` : qStr);
    }
  });
  return parts.join(', ');
};

export function buildDaybookPrintHtml(options: DaybookPrintOptions): string {
  const {
    vouchers = [],
    startDate,
    endDate,
    settings = {},
    company,
    items = [],
    units = [],
    users = [],
    config = {},
    getLedgerNameFn
  } = options;

  const curr = resolveCurrencyDisplaySymbol(
    settings?.baseCurrencySymbol || company?.baseCurrencySymbol || company?.currency,
    settings
  );
  const safeCurr = escapeHtml(curr);
  const dateFmt = settings?.dateFormat || 'DD-MM-YYYY';
  const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(startDate, endDate);
  const formattedStart = formatStatementDate(effectiveStart, dateFmt);
  const formattedEnd = formatStatementDate(effectiveEnd, dateFmt);
  const periodSubtitle =
    formattedStart === formattedEnd
      ? `For ${formattedStart}`
      : `For ${formattedStart} to ${formattedEnd}`;

  const itemMap = new Map<string, any>();
  items.forEach((i) => {
    if (i?.id != null) itemMap.set(String(i.id), i);
  });

  const unitMap = new Map<string, any>();
  units.forEach((u) => {
    if (u?.id != null) unitMap.set(String(u.id), u);
  });

  const userMap = new Map<string, any>();
  users.forEach((u) => {
    if (u?.id != null) userMap.set(String(u.id), u);
    if (u?.uid != null) userMap.set(String(u.uid), u);
  });

  const resolveUnit = (inv: any, itemObj: any): string => {
    const unitFromItem =
      itemObj?.unit_id != null ? unitMap.get(String(itemObj.unit_id)) : undefined;
    return cleanLabel(
      inv?.unit ||
        inv?.unit_name ||
        unitFromItem?.short_name ||
        unitFromItem?.symbol ||
        unitFromItem?.name ||
        itemObj?.unit_name ||
        itemObj?.unit ||
        itemObj?.units?.short_name ||
        itemObj?.units?.name ||
        ''
    );
  };

  let totalDebit = 0;
  let totalCredit = 0;
  const totalInByUnit = new Map<string, number>();
  const totalOutByUnit = new Map<string, number>();
  const vTypeCounts = new Map<string, number>();

  const isDetailed = config.format === 'Detailed';
  const showQtyRate = isDetailed || Boolean(config.showInventoryDetails);

  const rowsHtml =
    vouchers.length > 0
      ? vouchers
          .map((v, idx) => {
            const vType = cleanLabel(v?.v_type || v?.type) || 'Voucher';
            const vTypeLower = vType.toLowerCase();
            vTypeCounts.set(vType, (vTypeCounts.get(vType) || 0) + 1);

            const attachedEntries = Array.isArray(v?.entries)
              ? v.entries
              : Array.isArray(v?.voucher_entries)
                ? v.voucher_entries
                : [];

            let entryDr = 0;
            let entryCr = 0;
            attachedEntries.forEach((e: any) => {
              let d = Number(e?.debit) || 0;
              let c = Number(e?.credit) || 0;
              if (d === 0 && c === 0) {
                const a = Number(e?.amount) || 0;
                if (a !== 0) {
                  const side = String(e?.type || e?.dr_cr || e?.drcr || '').trim().toLowerCase();
                  if (side === 'cr' || side === 'credit') c = Math.abs(a);
                  else d = Math.abs(a);
                }
              }
              entryDr += d;
              entryCr += c;
            });

            const rawAmt = Number(v?.total_amount) || Number(v?.amount) || 0;
            const isDebitType = ['sales', 'payment', 'debit note', 'purchase return'].includes(
              vTypeLower
            );
            const isCreditType = ['purchase', 'receipt', 'credit note', 'sales return'].includes(
              vTypeLower
            );

            let debitVal = 0;
            let creditVal = 0;

            if (vTypeLower === 'journal' || vTypeLower === 'contra') {
              if (attachedEntries.length > 0 && (entryDr > 0 || entryCr > 0)) {
                debitVal = entryDr;
                creditVal = entryCr;
              } else {
                debitVal = Number(v?.debit) || rawAmt;
                creditVal = Number(v?.credit) || rawAmt;
              }
            } else if (isDebitType) {
              debitVal = rawAmt || Math.max(entryDr, entryCr);
            } else if (isCreditType) {
              creditVal = rawAmt || Math.max(entryDr, entryCr);
            } else if (attachedEntries.length > 0 && (entryDr > 0 || entryCr > 0)) {
              debitVal = entryDr;
              creditVal = entryCr;
            } else {
              debitVal = Number(v?.debit) || rawAmt;
              creditVal = Number(v?.credit) || 0;
            }

            totalDebit += debitVal;
            totalCredit += creditVal;

            const invList = Array.isArray(v?.inventory)
              ? v.inventory
              : Array.isArray(v?.inventory_entries)
                ? v.inventory_entries
                : Array.isArray(v?.items)
                  ? v.items
                  : [];

            const rowInByUnit = new Map<string, number>();
            const rowOutByUnit = new Map<string, number>();
            const subLines: string[] = [];

            if (invList.length > 0) {
              const itemParts = invList
                .map((inv: any) => {
                  const itemObj =
                    inv?.item_id != null ? itemMap.get(String(inv.item_id)) : undefined;
                  const name = cleanLabel(itemObj?.name || inv?.item_name) || 'Item';
                  const unit = resolveUnit(inv, itemObj);
                  const qty = (Number(inv?.qty ?? inv?.quantity) || 0) + (Number(inv?.free_qty) || 0);

                  if (qty > 0.0001) {
                    const mType = getMovementType({
                      ...inv,
                      v_type: inv?.v_type || vType
                    });
                    if (mType === 'inward') {
                      rowInByUnit.set(unit, (rowInByUnit.get(unit) || 0) + qty);
                      totalInByUnit.set(unit, (totalInByUnit.get(unit) || 0) + qty);
                    } else {
                      rowOutByUnit.set(unit, (rowOutByUnit.get(unit) || 0) + qty);
                      totalOutByUnit.set(unit, (totalOutByUnit.get(unit) || 0) + qty);
                    }
                  }

                  const batchPrefix = cleanLabel(inv?.batch) ? `${cleanLabel(inv.batch)} ` : '';
                  const desc =
                    config.showStockDescriptions && cleanLabel(inv?.description || itemObj?.description)
                      ? ` — ${cleanLabel(inv?.description || itemObj?.description)}`
                      : '';

                  if (showQtyRate) {
                    const qText = `${formatQuantity(qty, unit || undefined)}${unit ? ` ${unit}` : ''}`;
                    const rate = Number(inv?.rate) || 0;
                    const rateText = rate > 0 ? ` @ ${formatNumber(rate)}` : '';
                    return `${batchPrefix}${name} (${qText}${rateText})${desc}`.trim();
                  }
                  return `${batchPrefix}${name}${desc}`.trim();
                })
                .filter(Boolean);

              if (itemParts.length > 0) {
                subLines.push(
                  `<div class="db-sub-item">${escapeHtml(itemParts.join(', '))}</div>`
                );
              }
            } else if (cleanLabel(v?.item_names)) {
              subLines.push(`<div class="db-sub-item">${escapeHtml(v.item_names)}</div>`);
            }

            if (config.showPaymentMode && cleanLabel(v?.payment_mode || v?.mode)) {
              subLines.push(
                `<div class="db-sub-meta">Mode: ${escapeHtml(v.payment_mode || v.mode)}</div>`
              );
            }

            if (config.showBankDetails) {
              const bankBits = [
                cleanLabel(v?.bank_name),
                cleanLabel(v?.cheque_no || v?.instrument_no)
                  ? `No: ${cleanLabel(v.cheque_no || v.instrument_no)}`
                  : ''
              ].filter(Boolean);
              if (bankBits.length > 0) {
                subLines.push(
                  `<div class="db-sub-meta">Bank: ${escapeHtml(bankBits.join(' | '))}</div>`
                );
              }
            }

            if (config.showNarration && cleanLabel(v?.narration || v?.notes)) {
              subLines.push(
                `<div class="db-sub-narr">(${escapeHtml(v.narration || v.notes)})</div>`
              );
            }

            if (config.showEnteredBy) {
              const creatorId = v?.created_by || v?.user_id || v?.entered_by_id;
              const uObj = creatorId != null ? userMap.get(String(creatorId)) : undefined;
              const creatorName = cleanLabel(
                uObj?.name || uObj?.displayName || v?.created_by_name || v?.entered_by
              );
              if (creatorName) {
                subLines.push(`<div class="db-sub-meta">By: ${escapeHtml(creatorName)}</div>`);
              }
            }

            const primaryName = cleanLabel(
              getLedgerNameFn
                ? getLedgerNameFn(v)
                : v?.party_ledger_name || v?.ledger_name || v?.particulars || vType
            ) || vType;

            const vNo = cleanVchNo(v?.v_no || v?.voucher_no || v?.invoice_no);
            const refNo = cleanVchNo(v?.reference_no || v?.ref_no);
            const vNoHtml =
              vNo && refNo && vNo !== refNo
                ? `<div>${escapeHtml(vNo)}</div><div class="db-ref-sub">Ref: ${escapeHtml(refNo)}</div>`
                : escapeHtml(vNo || refNo || '—');

            const serialNo = cleanLabel(v?.serial_no ?? v?.auto_serial_no) || '—';
            const inQtyStr = formatUnitQtyMap(rowInByUnit);
            const outQtyStr = formatUnitQtyMap(rowOutByUnit);
            const stripeCls = config.enableStripeView && idx % 2 === 1 ? ' class="stripe-row"' : '';

            return `
              <tr${stripeCls}>
                <td class="date-col">${escapeHtml(formatStatementDate(v?.v_date || v?.date, dateFmt))}</td>
                <td>
                  <div class="db-party">${escapeHtml(primaryName)}</div>
                  ${subLines.join('')}
                </td>
                <td class="db-vtype">${escapeHtml(vType)}</td>
                <td class="db-vno">${vNoHtml}</td>
                <td class="center-col db-serial">${escapeHtml(serialNo)}</td>
                <td class="num-col">
                  ${debitVal >= 0.005 ? `<span class="db-amt">${formatBdAmount(debitVal)}</span>` : ''}
                  ${inQtyStr ? `<div class="db-qty">In: ${escapeHtml(inQtyStr)}</div>` : ''}
                </td>
                <td class="num-col">
                  ${creditVal >= 0.005 ? `<span class="db-amt">${formatBdAmount(creditVal)}</span>` : ''}
                  ${outQtyStr ? `<div class="db-qty">Out: ${escapeHtml(outQtyStr)}</div>` : ''}
                </td>
              </tr>
            `;
          })
          .join('')
      : `<tr class="empty-row"><td colspan="7">No vouchers recorded in the selected period</td></tr>`;

  const netDiff = totalDebit - totalCredit;
  const netLabel =
    Math.abs(netDiff) < 0.005
      ? `${curr} 0.00`
      : `${curr} ${formatBdAmount(Math.abs(netDiff))} ${netDiff > 0 ? 'Dr' : 'Cr'}`;

  const summaryCards: SummaryCard[] = [
    {
      label: 'Total Vouchers',
      value: String(vouchers.length),
      subValue: isDetailed ? 'Detailed view' : 'Condensed view'
    },
    {
      label: `Total Debit (${curr})`,
      value: `${curr} ${formatBdAmount(totalDebit)}`
    },
    {
      label: `Total Credit (${curr})`,
      value: `${curr} ${formatBdAmount(totalCredit)}`
    },
    {
      label: 'Net (Dr − Cr)',
      value: netLabel
    }
  ];

  // Show quantity totals inside footer only when single unit; otherwise list clearly in note below
  const totalInKeys = Array.from(totalInByUnit.keys());
  const totalOutKeys = Array.from(totalOutByUnit.keys());
  const footerInQty = totalInKeys.length === 1 ? formatUnitQtyMap(totalInByUnit) : '';
  const footerOutQty = totalOutKeys.length === 1 ? formatUnitQtyMap(totalOutByUnit) : '';

  const tableHtml = `
    <table class="stmt-table db-table">
      <thead>
        <tr>
          <th style="width: 10%;">Date</th>
          <th style="width: 31%;">Particulars</th>
          <th style="width: 10%;">Vch Type</th>
          <th style="width: 11%;">Vch / Ref No.</th>
          <th class="center-col" style="width: 7%;">Serial</th>
          <th class="num-col" style="width: 15.5%;">
            Debit (${safeCurr})
            <div class="db-sub-th">Inwards Qty</div>
          </th>
          <th class="num-col" style="width: 15.5%;">
            Credit (${safeCurr})
            <div class="db-sub-th">Outwards Qty</div>
          </th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      <tfoot>
        <tr class="total-row">
          <td colspan="5" style="text-align: right; text-transform: uppercase;">Total :</td>
          <td class="num-col">
            ${formatBdAmount(totalDebit)}
            ${footerInQty ? `<div class="db-qty-total">In: ${escapeHtml(footerInQty)}</div>` : ''}
          </td>
          <td class="num-col">
            ${formatBdAmount(totalCredit)}
            ${footerOutQty ? `<div class="db-qty-total">Out: ${escapeHtml(footerOutQty)}</div>` : ''}
          </td>
        </tr>
      </tfoot>
    </table>
  `;

  const noteParts: string[] = [];
  if (vTypeCounts.size > 0) {
    const breakdown = Array.from(vTypeCounts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, count]) => `${k}: ${count}`)
      .join(' | ');
    noteParts.push(
      `<div class="stmt-note"><strong>Voucher Summary:</strong> ${escapeHtml(breakdown)}</div>`
    );
  }
  if (totalInKeys.length > 1 || totalOutKeys.length > 1) {
    const qtyBits: string[] = [];
    if (totalInByUnit.size > 0) qtyBits.push(`Inwards: ${formatUnitQtyMap(totalInByUnit)}`);
    if (totalOutByUnit.size > 0) qtyBits.push(`Outwards: ${formatUnitQtyMap(totalOutByUnit)}`);
    noteParts.push(
      `<div class="stmt-note"><strong>Quantity Totals:</strong> ${escapeHtml(qtyBits.join(' | '))}</div>`
    );
  }

  const extraCss = `
    table.db-table {
      font-size: 8.5px;
    }
    table.db-table td {
      padding: 3.5px 4.5px;
    }
    .db-sub-th {
      font-size: 6.9px;
      font-weight: 500;
      text-transform: none;
      color: #475569;
      margin-top: 1px;
    }
    .db-party {
      font-weight: 700;
      color: #000000;
    }
    .db-sub-item {
      padding-left: 8px;
      font-size: 7.7px;
      color: #1f2937;
      font-style: italic;
      margin-top: 1.5px;
    }
    .db-sub-narr {
      padding-left: 8px;
      font-size: 7.6px;
      color: #475569;
      font-style: italic;
      margin-top: 1px;
    }
    .db-sub-meta {
      padding-left: 8px;
      font-size: 7.4px;
      color: #475569;
      margin-top: 1px;
    }
    .db-vtype {
      font-size: 8px;
      font-weight: 600;
    }
    .db-vno {
      font-size: 8px;
      font-variant-numeric: tabular-nums;
    }
    .db-ref-sub {
      font-size: 7.1px;
      color: #475569;
      margin-top: 1px;
    }
    .db-serial {
      font-size: 7.8px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      word-break: normal;
    }
    .db-amt {
      font-weight: 700;
    }
    .db-qty {
      font-size: 7.3px;
      color: #475569;
      font-weight: 400;
      margin-top: 1px;
    }
    .db-qty-total {
      font-size: 7.4px;
      color: #1f2937;
      font-weight: 600;
      margin-top: 1px;
    }
  `;

  return buildStatementShellHtml({
    title: 'Day Book',
    subtitle: periodSubtitle,
    documentTitle: `Day Book - ${formattedStart} to ${formattedEnd}`,
    settings,
    company,
    orientation: 'portrait',
    summaryCards,
    bodyHtml: `${tableHtml}${noteParts.join('')}`,
    extraCss
  });
}
