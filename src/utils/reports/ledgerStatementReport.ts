import {
  compareLedgerVouchers,
  formatOptionalDate,
  formatQuantity,
  formatVoucherNo,
  parseOptionalDate
} from '../../lib/utils';
import { DEFAULT_APP_BRANDING, escapeHtml, sanitizeAssetUrl } from '../../constants/appIdentity';
import {
  DEFAULT_PRINT_FOOTER,
  PRINT_FONTS_LINK_TAG,
  resolveCurrencyDisplaySymbol
} from '../printUtils';

export interface LedgerReportData {
  companyName: string;
  companyAddress: string;
  companyEmail: string;
  companyPhone: string;
  companyWebsite?: string;
  companyLogo?: string;
  vatBinTin?: string;
  printHeader?: string;
  printFooter?: string;
  showPrintFooter?: boolean;
  softwareFooterText?: string;
  showDeveloperContact?: boolean;
  reportLayout?: 'Layout 1' | 'Layout 2' | string;
  dateFormat?: string;
  currencySymbol?: string;
  selectedLedgerId?: string;
  ledgerName: string;
  ledgerAddress?: string;
  startDate: string;
  endDate: string;
  openingBalance: number;
  entries: any[];
  ledgers?: any[];
  items?: any[];
  units?: any[];
  users?: any[];
  config?: {
    format?: 'Detailed' | 'Condensed';
    showNarration?: boolean;
    showInventoryDetails?: boolean;
    showEnteredBy?: boolean;
    showRunningBalance?: boolean;
    enableStripeView?: boolean;
    showStockDescriptions?: boolean;
    provideStockItemDesc?: boolean;
    stockItemDescMaxLength?: number;
  };
}

const DATE_FNS_FORMAT_MAP: Record<string, string> = {
  'DD-MM-YYYY': 'dd-MM-yyyy',
  'MM-DD-YYYY': 'MM-dd-yyyy',
  'YYYY-MM-DD': 'yyyy-MM-dd',
  'DD/MM/YYYY': 'dd/MM/yyyy',
  'MM/DD/YYYY': 'MM/dd/yyyy',
  'DD.MM.YYYY': 'dd.MM.yyyy'
};

const formatLedgerDate = (value: any, dateFormat: string = 'DD-MM-YYYY', fallback: string = '—'): string => {
  const fnsFmt = DATE_FNS_FORMAT_MAP[dateFormat] || 'dd-MM-yyyy';
  return formatOptionalDate(value, fnsFmt, fallback);
};

const formatLedgerAmount = (amount: number): string =>
  new Intl.NumberFormat('en-BD', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number(amount) || 0);

const cleanLabel = (value: any): string => {
  const s = String(value ?? '').trim();
  if (!s || s === '-' || s === '—' || ['n/a', 'null', 'undefined'].includes(s.toLowerCase())) return '';
  return s;
};

const resolveLineDebitCredit = (line: any): { debit: number; credit: number } => {
  let debit = Number(line?.debit) || 0;
  let credit = Number(line?.credit) || 0;
  if (debit === 0 && credit === 0) {
    const amt = Number(line?.amount) || 0;
    if (amt !== 0) {
      const side = String(line?.type || line?.dr_cr || line?.drcr || '').trim().toLowerCase();
      if (side === 'cr' || side === 'credit') credit = Math.abs(amt);
      else debit = Math.abs(amt);
    }
  }
  return { debit, credit };
};

export function generateLedgerStatementHtml(data: LedgerReportData): string {
  const {
    companyName = '',
    companyAddress = '',
    companyEmail = '',
    companyPhone = '',
    companyWebsite = '',
    companyLogo = '',
    vatBinTin = '',
    printHeader = '',
    printFooter = '',
    showPrintFooter = true,
    softwareFooterText = DEFAULT_APP_BRANDING.softwareFooterText,
    showDeveloperContact = true,
    reportLayout = 'Layout 2',
    dateFormat = 'DD-MM-YYYY',
    currencySymbol = '৳',
    selectedLedgerId = '',
    ledgerName = '',
    ledgerAddress = '',
    startDate,
    endDate,
    openingBalance = 0,
    entries = [],
    ledgers = [],
    items = [],
    units = [],
    users = [],
    config = {
      format: 'Detailed',
      showNarration: true,
      showInventoryDetails: false,
      showEnteredBy: false,
      showRunningBalance: true,
      enableStripeView: false,
      showStockDescriptions: false
    }
  } = data;

  const showRunningBalance = config.showRunningBalance !== false;
  const totalColCount = showRunningBalance ? 7 : 6;
  const isLayout1 = reportLayout === 'Layout 1';
  const safeLogoUrl = sanitizeAssetUrl(companyLogo || '');
  const curr = resolveCurrencyDisplaySymbol(currencySymbol || '৳');
  const safeCurr = escapeHtml(curr);
  const cleanLedgerName = cleanLabel(ledgerName) || 'Ledger Account';

  const parsedStart = parseOptionalDate(startDate);
  const parsedEnd = parseOptionalDate(endDate);
  const isSwapped = Boolean(parsedStart && parsedEnd && parsedStart.getTime() > parsedEnd.getTime());
  const effectiveStart = isSwapped ? endDate : startDate;
  const effectiveEnd = isSwapped ? startDate : endDate;

  const formattedStartDate = formatLedgerDate(effectiveStart, dateFormat, '—');
  const formattedEndDate = formatLedgerDate(effectiveEnd, dateFormat, '—');
  const periodText = `${formattedStartDate} to ${formattedEndDate}`;
  const now = new Date();
  const printedAt = `${formatLedgerDate(now, dateFormat, '')} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`.trim();

  const safeCompanyName = escapeHtml(companyName);
  const safeCompanyAddress = escapeHtml(companyAddress);
  const safeCompanyEmail = escapeHtml(companyEmail);
  const safeCompanyPhone = escapeHtml(companyPhone);
  const safeCompanyWebsite = escapeHtml(companyWebsite);
  const safeVatBinTin = escapeHtml(vatBinTin);
  const safePrintHeader = escapeHtml(printHeader);
  const safeLedgerName = escapeHtml(cleanLedgerName);
  const safeLedgerAddress = escapeHtml(cleanLabel(ledgerAddress));
  const safeFormattedStartDate = escapeHtml(formattedStartDate);
  const safePeriodText = escapeHtml(periodText);
  const resolvedFooter =
    showPrintFooter === false ? '' : String(printFooter || '').trim() || DEFAULT_PRINT_FOOTER;

  const ledgerMap = new Map<string, any>();
  for (const l of ledgers || []) {
    const id = String(l?.id ?? '').trim();
    if (id) ledgerMap.set(id, l);
  }
  const itemMap = new Map<string, any>();
  for (const it of items || []) {
    const id = String(it?.id ?? '').trim();
    if (id) itemMap.set(id, it);
  }
  const unitMap = new Map<string, any>();
  for (const u of units || []) {
    const id = String(u?.id ?? '').trim();
    if (id) unitMap.set(id, u);
  }
  const userMap = new Map<string, any>();
  for (const u of users || []) {
    const uid = String(u?.uid ?? '').trim();
    const id = String(u?.id ?? '').trim();
    const email = String(u?.email ?? '').trim().toLowerCase();
    if (uid) userMap.set(uid, u);
    if (id) userMap.set(id, u);
    if (email) userMap.set(email, u);
  }

  const resolveVoucherNoDisplay = (v: any, entry: any): string => {
    const candidates = [
      v?.v_no,
      v?.voucher_no,
      v?.ref_no,
      v?.reference_no,
      v?.invoice_no,
      entry?.v_no,
      entry?.ref_no,
      entry?.reference_no
    ];
    for (const c of candidates) {
      const formatted = formatVoucherNo(c);
      if (formatted !== '-') return formatted;
    }
    const serial = v?.serial_no ?? v?.auto_serial_no ?? v?.serialNo ?? entry?.serial_no;
    if (serial !== undefined && serial !== null && String(serial).trim() !== '' && String(serial).trim() !== '0') {
      return String(serial).trim();
    }
    return '—';
  };

  const resolveUnitLabel = (inv: any, itemObj: any): string => {
    const unitId = String(inv?.unit_id ?? itemObj?.unit_id ?? itemObj?.unitId ?? '').trim();
    const uObj = unitId ? unitMap.get(unitId) : undefined;
    const candidates = [
      inv?.unit,
      inv?.unit_name,
      inv?.unitName,
      uObj?.short_name,
      uObj?.symbol,
      uObj?.name,
      itemObj?.unit_name,
      itemObj?.unit,
      itemObj?.units?.short_name,
      itemObj?.units?.name
    ];
    for (const c of candidates) {
      const cleaned = cleanLabel(c);
      if (cleaned) return cleaned;
    }
    return '';
  };

  const normalizedSelectedId = String(selectedLedgerId || '').trim();
  const safeOpening = Number(openingBalance) || 0;
  let runningBalance = safeOpening;
  let totalDebit = 0;
  let totalCredit = 0;
  let rowCounter = 1;

  // Process transaction rows sorted: same date -> Sales/Purchase first, then Receipt/Payment
  const sortedEntries = [...(entries || [])].sort(compareLedgerVouchers);

  const rowsHtml = sortedEntries.length > 0
    ? sortedEntries.map((entry) => {
        const v = entry?.vouchers || {};
        const amounts = resolveLineDebitCredit(entry);
        const debitVal = amounts.debit;
        const creditVal = amounts.credit;
        totalDebit += debitVal;
        totalCredit += creditVal;

        runningBalance += debitVal - creditVal;
        const balanceAbsStr = formatLedgerAmount(Math.abs(runningBalance));
        const balanceSign = runningBalance >= 0 ? 'Dr' : 'Cr';

        const voucherDate = escapeHtml(
          formatLedgerDate(v.v_date || v.date || entry?.v_date || entry?.date, dateFormat, '—')
        );
        const voucherType = escapeHtml(
          cleanLabel(v.v_type || v.type || entry?.v_type || '') || '—'
        );
        const voucherNo = escapeHtml(resolveVoucherNoDisplay(v, entry));

        // Resolve accurate contra particulars from voucher ledger lines
        const rawLines: any[] = Array.isArray(v.voucher_entries)
          ? v.voucher_entries
          : Array.isArray(v.entries)
            ? v.entries
            : Array.isArray(v.ledger_entries)
              ? v.ledger_entries
              : [];
        const nonZeroOthers = normalizedSelectedId
          ? rawLines
              .map((line: any) => ({ line, ...resolveLineDebitCredit(line) }))
              .filter(({ line, debit, credit }) => {
                const lid = String(line?.ledger_id ?? line?.ledgerId ?? '').trim();
                return lid !== normalizedSelectedId && (debit > 0 || credit > 0);
              })
          : [];

        const resolveOtherName = (line: any): string => {
          const lid = String(line?.ledger_id ?? line?.ledgerId ?? '').trim();
          return (
            cleanLabel(lid ? ledgerMap.get(lid)?.name : '') ||
            cleanLabel(line?.ledger_name) ||
            cleanLabel(line?.account_name) ||
            cleanLabel(line?.particulars) ||
            cleanLabel(line?.name)
          );
        };

        const rawParticulars = cleanLabel(entry?.particulars);
        const isGenericParticulars =
          !rawParticulars ||
          ['unknown', 'self', 'as per details'].includes(rawParticulars.toLowerCase());

        let particulars = rawParticulars;
        if (nonZeroOthers.length === 1 && isGenericParticulars) {
          particulars = resolveOtherName(nonZeroOthers[0].line) || rawParticulars;
        } else if (nonZeroOthers.length > 1 && isGenericParticulars) {
          particulars = 'As per details';
        }
        if (!particulars || ['unknown', 'self'].includes(particulars.toLowerCase())) {
          const fallbackCandidates = [
            v.party_ledger_name,
            v.cash_bank_ledger_name,
            v.sales_purchase_ledger_name,
            v.particulars,
            v.ledger_name
          ];
          const distinctFallback = fallbackCandidates
            .map(cleanLabel)
            .find((c) => c && c.toLowerCase() !== cleanLedgerName.toLowerCase());
          particulars = distinctFallback || rawParticulars || '—';
        }

        const hasPrefix = /^(Dr|Cr|To|By)\s+/i.test(particulars);
        const prefix =
          debitVal > 0 && creditVal > 0
            ? 'Dr/Cr'
            : debitVal > 0
              ? 'Dr'
              : creditVal > 0
                ? 'Cr'
                : '';
        const particularsDisplay = escapeHtml(
          hasPrefix || !prefix || particulars === '—' ? particulars : `${prefix} ${particulars}`
        );

        const isStriped = Boolean(config.enableStripeView && rowCounter % 2 !== 0);
        const rowBg = isStriped ? 'background-color: #f3f4f6;' : '';
        rowCounter++;

        // Compound contra ledger lines (Detailed mode when multiple opposite lines exist)
        let contraDetailsHtml = '';
        if (config.format === 'Detailed' && nonZeroOthers.length > 1) {
          const contraLines = nonZeroOthers
            .map(({ line, debit, credit }) => {
              const name = resolveOtherName(line) || 'Ledger Account';
              const side = debit >= credit ? 'Dr' : 'Cr';
              const amt = debit >= credit ? debit : credit;
              return `
                <div style="display: flex; justify-content: space-between; gap: 8px; font-size: 8.5px; line-height: 1.35; color: #1f2937; padding-left: 14px;">
                  <div style="flex: 1; text-align: left;">${escapeHtml(name)}</div>
                  <div style="text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums;">${formatLedgerAmount(amt)} ${side}</div>
                </div>
              `;
            })
            .join('');
          contraDetailsHtml = `
            <tr class="sub-row" style="${rowBg}">
              <td></td>
              <td colspan="${totalColCount - 1}" style="padding: 1px 6px 2px 6px; vertical-align: middle;">
                ${contraLines}
              </td>
            </tr>
          `;
        }

        // Inventory items formatting (Detailed or showInventoryDetails)
        let inventoryHtml = '';
        const invList: any[] = Array.isArray(v.inventory)
          ? v.inventory
          : Array.isArray(v.inventory_entries)
            ? v.inventory_entries
            : Array.isArray(v.items)
              ? v.items
              : [];
        if ((config.format === 'Detailed' || config.showInventoryDetails) && invList.length > 0) {
          const invItems = invList
            .map((inv: any) => {
              const itemId = String(inv?.item_id ?? inv?.itemId ?? '').trim();
              const itemObj = itemId ? itemMap.get(itemId) : undefined;
              const itemName = escapeHtml(
                cleanLabel(itemObj?.name) || cleanLabel(inv?.item_name) || cleanLabel(inv?.name) || 'Item'
              );
              const unitLabel = resolveUnitLabel(inv, itemObj);
              const qtyNum = Number(inv?.qty ?? inv?.quantity) || 0;
              const rateNum = Number(inv?.rate ?? inv?.price) || 0;
              const amtNum =
                inv?.amount !== undefined && inv?.amount !== null && inv?.amount !== '' && Number.isFinite(Number(inv.amount))
                  ? Number(inv.amount)
                  : qtyNum * rateNum;
              const qtyStr = escapeHtml(
                unitLabel ? `${formatQuantity(qtyNum, unitLabel)} ${unitLabel}` : formatQuantity(qtyNum, '')
              );
              const rateStr = escapeHtml(
                rateNum > 0
                  ? unitLabel
                    ? `${formatLedgerAmount(rateNum)}/${unitLabel}`
                    : formatLedgerAmount(rateNum)
                  : '—'
              );
              const amountStr = escapeHtml(formatLedgerAmount(amtNum));
              const descAllowed =
                config.showStockDescriptions === true && config.provideStockItemDesc === true;
              const rawMaxLen = Math.round(Number(config.stockItemDescMaxLength ?? 45));
              const maxDescLen = Number.isFinite(rawMaxLen) ? Math.min(120, Math.max(10, rawMaxLen)) : 45;
              const descText = descAllowed ? cleanLabel(inv?.description).slice(0, maxDescLen) : '';
              const descHtml =
                descText
                  ? `<div style="font-size: 8px; font-style: italic; color: #4b5563; padding-left: 20px;">${escapeHtml(descText)}</div>`
                  : '';

              return `
                <div style="display: flex; justify-content: space-between; gap: 6px; font-size: 8.5px; line-height: 1.35; color: #111827; padding-left: 14px;">
                  <div style="width: 44%; text-align: left;">${itemName}</div>
                  <div style="width: 18%; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums;">${qtyStr}</div>
                  <div style="width: 19%; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums;">${rateStr}</div>
                  <div style="width: 19%; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums;">${amountStr}</div>
                </div>
                ${descHtml}
              `;
            })
            .join('');

          inventoryHtml = `
            <tr class="sub-row" style="${rowBg}">
              <td></td>
              <td colspan="${totalColCount - 1}" style="padding: 1px 6px 2.5px 6px; vertical-align: middle;">
                ${invItems}
              </td>
            </tr>
          `;
        }

        // Narration
        let narrationHtml = '';
        const narrationText = cleanLabel(v.narration ?? entry?.narration);
        if (config.showNarration && narrationText) {
          narrationHtml = `
            <tr class="sub-row" style="${rowBg}">
              <td></td>
              <td colspan="${totalColCount - 1}" style="padding: 1px 6px 2px 18px; font-size: 8.4px; font-style: italic; color: #374151; vertical-align: middle;">
                ${escapeHtml(narrationText)}
              </td>
            </tr>
          `;
        }

        // Entered By
        let enteredByHtml = '';
        if (config.showEnteredBy) {
          const creatorKey = String(v.createdBy ?? v.enteredBy ?? '').trim();
          const creatorObj = creatorKey
            ? userMap.get(creatorKey) || userMap.get(creatorKey.toLowerCase())
            : undefined;
          const creatorName =
            cleanLabel(creatorObj?.displayName) ||
            cleanLabel(creatorObj?.name) ||
            cleanLabel(v.createdByName) ||
            cleanLabel(v.enteredByName) ||
            cleanLabel(creatorObj?.email) ||
            'System';
          enteredByHtml = `
            <tr class="sub-row" style="${rowBg}">
              <td></td>
              <td colspan="${totalColCount - 1}" style="padding: 1px 6px 2px 18px; font-size: 7.9px; text-transform: uppercase; color: #6b7280; vertical-align: middle;">
                By: ${escapeHtml(creatorName)}
              </td>
            </tr>
          `;
        }

        return `
          <tbody class="entry-group">
            <tr class="entry-main" style="${rowBg}">
              <td class="date-col">${voucherDate}</td>
              <td class="part-col">${particularsDisplay}</td>
              <td class="center-col">${voucherType}</td>
              <td class="center-col vno-col">${voucherNo}</td>
              <td class="num-col">${debitVal > 0 ? formatLedgerAmount(debitVal) : ''}</td>
              <td class="num-col">${creditVal > 0 ? formatLedgerAmount(creditVal) : ''}</td>
              ${showRunningBalance ? `<td class="num-col">${balanceAbsStr} ${balanceSign}</td>` : ''}
            </tr>
            ${contraDetailsHtml}
            ${inventoryHtml}
            ${narrationHtml}
            ${enteredByHtml}
          </tbody>
        `;
      }).join('')
    : `
      <tbody>
        <tr>
          <td colspan="${totalColCount}" style="text-align: center; padding: 14px 8px; color: #64748b; font-style: italic; vertical-align: middle;">
            No transactions recorded in the selected period
          </td>
        </tr>
      </tbody>
    `;

  // Closing calculations (Positive = Dr, Negative = Cr)
  const isOpeningDr = safeOpening >= 0;
  const openingDrVal = isOpeningDr ? Math.abs(safeOpening) : 0;
  const openingCrVal = !isOpeningDr ? Math.abs(safeOpening) : 0;

  const totalDebitWithOpening = totalDebit + openingDrVal;
  const totalCreditWithOpening = totalCredit + openingCrVal;
  const finalBalance = runningBalance;
  const isFinalDr = finalBalance >= 0;

  const grandTotal = Math.max(totalDebitWithOpening, totalCreditWithOpening);

  // Balancing closing entry sits on the opposite side of its net balance
  const closingBalanceDebit = !isFinalDr && Math.abs(finalBalance) > 0.0001 ? formatLedgerAmount(Math.abs(finalBalance)) : '';
  const closingBalanceCredit = isFinalDr && Math.abs(finalBalance) > 0.0001 ? formatLedgerAmount(Math.abs(finalBalance)) : '';

  const contactItems: string[] = [];
  if (safeCompanyPhone) contactItems.push(`Phone: ${safeCompanyPhone}`);
  if (safeCompanyEmail) contactItems.push(`E-Mail: ${safeCompanyEmail}`);
  if (safeCompanyWebsite) contactItems.push(`Web: ${safeCompanyWebsite}`);

  const fontStack = isLayout1
    ? "'JetBrains Mono', 'Hind Siliguri', 'Noto Sans Bengali', Courier, monospace"
    : "'Inter', 'Hind Siliguri', 'Noto Sans Bengali', Arial, Helvetica, sans-serif";

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Ledger Statement${safeLedgerName ? ` - ${safeLedgerName}` : ''}</title>
        ${PRINT_FONTS_LINK_TAG}
        <style>
          * { box-sizing: border-box; }
          @page {
            size: A4 portrait;
            margin: 12mm 10mm;
            @top-right {
              content: "Page " counter(page) " of " counter(pages);
              font-family: ${fontStack};
              font-size: 8.5px;
              font-weight: 600;
              color: #4b5563;
            }
          }
          body {
            font-family: ${fontStack};
            margin: 0;
            padding: 28px 24px 20px 24px;
            color: #000000;
            background-color: #ffffff;
            font-size: 9.5px;
            line-height: 1.35;
          }
          .header-container {
            text-align: center;
            margin-bottom: 8px;
            position: relative;
          }
          .company-title {
            font-size: 16.5px;
            font-weight: 800;
            text-transform: uppercase;
            color: #000000;
            margin-bottom: 2px;
          }
          .company-sub {
            font-size: 9.5px;
            color: #1f2937;
            margin-bottom: 1px;
          }
          .header-line {
            border-bottom: 1.5px solid #000000;
            margin: 6px 0 8px 0;
            width: 100%;
          }
          .ledger-title {
            font-size: 13.5px;
            font-weight: 800;
            color: #000000;
            margin-bottom: 1px;
          }
          .ledger-subtitle {
            font-size: 9.8px;
            color: #1f2937;
            margin-bottom: 1px;
          }
          .period-title {
            font-size: 9.8px;
            font-weight: 700;
            margin-top: 3px;
            margin-bottom: 8px;
            color: #000000;
          }
          table.report-table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            border: 1px solid #111827;
            font-size: 9px;
          }
          table.report-table thead {
            display: table-header-group;
          }
          table.report-table tbody.entry-group {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          table.report-table tr {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          table.report-table th {
            border: 1px solid #111827;
            padding: 5px 4px;
            font-weight: 700;
            font-size: 8.4px;
            text-transform: uppercase;
            letter-spacing: 0.015em;
            text-align: left;
            color: #000000;
            vertical-align: middle !important;
            background-color: ${isLayout1 ? '#f3f4f6' : '#f8fafc'} !important;
          }
          table.report-table td {
            border-left: 1px solid #94a3b8;
            border-right: 1px solid #94a3b8;
            border-top: 1px solid #cbd5e1;
            border-bottom: 1px solid #cbd5e1;
            padding: 3.5px 4.5px;
            font-size: 8.8px;
            vertical-align: middle !important;
            word-break: break-word;
          }
          table.report-table tr.sub-row td {
            border-top: none;
            border-bottom: 1px solid #e2e8f0;
          }
          table.report-table tbody.entry-group tr.entry-main td {
            border-top: 1px solid #94a3b8;
          }
          .date-col {
            white-space: nowrap;
            font-variant-numeric: tabular-nums;
          }
          .part-col {
            font-weight: 700;
            color: #000000;
          }
          .vno-col {
            font-variant-numeric: tabular-nums;
            word-break: break-all;
          }
          .num-col {
            text-align: right !important;
            white-space: nowrap;
            word-break: normal !important;
            font-variant-numeric: tabular-nums;
          }
          .center-col {
            text-align: center !important;
          }
          .opening-row td {
            font-weight: 700;
            background-color: #f8fafc;
            border-top: 1px solid #111827;
            border-bottom: 1px solid #475569;
            padding: 4px 4.5px;
          }
          .subtotal-row td {
            font-weight: 700;
            border-top: 1px solid #111827;
            border-bottom: 1px solid #94a3b8;
            padding: 4px 4.5px;
          }
          .closing-row td {
            font-weight: 700;
            padding: 4px 4.5px;
          }
          .grand-total-row td {
            border-top: 1.5px solid #000000;
            border-bottom: 3px double #000000;
            font-weight: 800;
            background-color: ${isLayout1 ? '#f9fafb' : '#ffffff'};
            padding: 4.5px 4.5px;
          }
          .ledger-doc {
            display: flex;
            flex-direction: column;
            width: 100%;
          }
          .ledger-main {
            flex: 1 0 auto;
            width: 100%;
          }
          .report-footer {
            margin-top: auto;
            padding-top: 12px;
            width: 100%;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .report-footer-meta {
            padding-top: 5px;
            border-top: 0.75px solid #cbd5e1;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
            font-size: 7.9px;
            color: #4b5563;
          }
          .report-footer-thanks {
            margin-top: 3px;
            text-align: center;
            font-size: 8.6px;
            font-weight: 600;
            color: #1f2937;
            letter-spacing: 0.02em;
          }
          @media print {
            body {
              padding: 0;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .ledger-doc {
              display: block;
              min-height: 0;
            }
            .report-footer {
              margin-top: 16px;
              padding-top: 8px;
            }
          }
        </style>
      </head>
      <body>
        <div class="ledger-doc">
          <div class="ledger-main">
            <div class="header-container">
              <div style="display: flex; align-items: center; justify-content: center;">
                ${safeLogoUrl ? `<img src="${escapeHtml(safeLogoUrl)}" style="width: 54px; height: 54px; object-fit: contain; margin-right: 12px; flex-shrink: 0;" referrerPolicy="no-referrer" />` : ''}
                <div style="flex: 1; text-align: center;">
                  ${safeCompanyName ? `<div class="company-title">${safeCompanyName}</div>` : ''}
                  ${safeCompanyAddress ? `<div class="company-sub" style="white-space: pre-line;">${safeCompanyAddress}</div>` : ''}
                  ${safeVatBinTin ? `<div class="company-sub">VAT/BIN/TIN: ${safeVatBinTin}</div>` : ''}
                  ${contactItems.length > 0 ? `<div class="company-sub">${contactItems.join(' | ')}</div>` : ''}
                  ${safePrintHeader ? `<div class="company-sub" style="font-style: italic;">${safePrintHeader}</div>` : ''}
                </div>
                ${safeLogoUrl ? `<div aria-hidden="true" style="width: 54px; height: 54px; margin-left: 12px; flex-shrink: 0;"></div>` : ''}
              </div>
              <div class="header-line"></div>

              <div class="ledger-title">${safeLedgerName}</div>
              <div class="ledger-subtitle">Ledger Account</div>
              ${safeLedgerAddress ? `<div class="ledger-subtitle">${safeLedgerAddress}</div>` : ''}
              <div class="period-title">${safePeriodText}</div>
            </div>

            <table class="report-table">
              <thead>
                <tr>
                  <th style="width: 11%;">Date</th>
                  <th style="width: ${showRunningBalance ? '28%' : '41%'};">Particulars</th>
                  <th class="center-col" style="width: ${showRunningBalance ? '10%' : '11%'};">Vch Type</th>
                  <th class="center-col" style="width: ${showRunningBalance ? '10%' : '11%'};">Vch No.</th>
                  <th class="num-col" style="width: 13%;">Debit (${safeCurr})</th>
                  <th class="num-col" style="width: 13%;">Credit (${safeCurr})</th>
                  ${showRunningBalance ? `<th class="num-col" style="width: 15%;">Balance (${safeCurr})</th>` : ''}
                </tr>
              </thead>

              <tbody style="page-break-inside: avoid; break-inside: avoid;">
                <tr class="opening-row">
                  <td class="date-col">${safeFormattedStartDate}</td>
                  <td>${isOpeningDr ? 'Dr' : 'Cr'} Opening Balance</td>
                  <td></td>
                  <td></td>
                  <td class="num-col">${openingDrVal > 0 ? formatLedgerAmount(openingDrVal) : ''}</td>
                  <td class="num-col">${openingCrVal > 0 ? formatLedgerAmount(openingCrVal) : ''}</td>
                  ${showRunningBalance ? `<td class="num-col">${formatLedgerAmount(Math.abs(safeOpening))} ${isOpeningDr ? 'Dr' : 'Cr'}</td>` : ''}
                </tr>
              </tbody>

              ${rowsHtml}

              <tbody style="page-break-inside: avoid; break-inside: avoid;">
                <tr class="subtotal-row">
                  <td></td>
                  <td>Current Total</td>
                  <td></td>
                  <td></td>
                  <td class="num-col">${formatLedgerAmount(totalDebitWithOpening)}</td>
                  <td class="num-col">${formatLedgerAmount(totalCreditWithOpening)}</td>
                  ${showRunningBalance ? '<td></td>' : ''}
                </tr>

                <tr class="closing-row">
                  <td></td>
                  <td>${isFinalDr ? 'Dr' : 'Cr'} Closing Balance</td>
                  <td></td>
                  <td></td>
                  <td class="num-col">${closingBalanceDebit}</td>
                  <td class="num-col">${closingBalanceCredit}</td>
                  ${showRunningBalance ? `<td class="num-col">${formatLedgerAmount(Math.abs(finalBalance))} ${isFinalDr ? 'Dr' : 'Cr'}</td>` : ''}
                </tr>

                <tr class="grand-total-row">
                  <td></td>
                  <td>Grand Total</td>
                  <td></td>
                  <td></td>
                  <td class="num-col">${formatLedgerAmount(grandTotal)}</td>
                  <td class="num-col">${formatLedgerAmount(grandTotal)}</td>
                  ${showRunningBalance ? '<td></td>' : ''}
                </tr>
              </tbody>
            </table>
          </div>
          ${(resolvedFooter || (showDeveloperContact && softwareFooterText)) ? `
            <div class="report-footer" data-pdf-page-footer="true">
              <div class="report-footer-meta">
                <div style="text-align: left; flex: 1;">This is a Computer Generated Document</div>
                <div style="text-align: center; white-space: nowrap;">Printed: ${escapeHtml(printedAt)}</div>
                <div style="text-align: right; flex: 1;">${showDeveloperContact ? escapeHtml(softwareFooterText) : ''}</div>
              </div>
              ${resolvedFooter ? `<div class="report-footer-thanks">${escapeHtml(resolvedFooter)}</div>` : ''}
            </div>
          ` : ''}
        </div>
      </body>
    </html>
  `;
}

