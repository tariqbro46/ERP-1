import { jsPDF } from 'jspdf';
import {
  formatPrintedAmount,
  PRINT_FONTS_LINK_TAG,
  ensurePrintFontsInHtml,
  buildVoucherPrintHtml,
  resolvePrintFooterText,
  type VoucherExportLookups
} from './printUtils';
import { formatDate as formatReportDate } from './dateUtils';
import { formatVoucherNo } from '../lib/utils';
import {
  DEFAULT_APP_BRANDING,
  escapeHtml,
  resolveCompanyLegalIdentity,
  sanitizeAssetUrl
} from '../constants/appIdentity';
import {
  buildBalanceSheetPrintHtml,
  buildDaybookPrintHtml,
  buildProfitAndLossPrintHtml,
  buildTrialBalancePrintHtml,
  formatBdAmount,
  formatDrCrAmount,
  formatStatementDate,
  normalizeStatementDatePair,
  resolveReportCurrency,
  sanitizeFileSegment
} from './reports/financialStatementReports';

export interface PrintToPdfOptions {
  title: string;
  subtitle?: string;
  fileName?: string;
  htmlContent?: string;
  elementId?: string;
  element?: HTMLElement;
  settings?: any;
  company?: any;
  orientation?: 'portrait' | 'landscape';
  fitToOnePageIfClose?: boolean;
  onStart?: () => void;
  onSuccess?: () => void;
  onError?: (err: any) => void;
}

/**
 * Show a sleek non-intrusive bottom-right progress toast while generating PDF
 */
function showPdfToast(initialMessage = 'Generating PDF... Please wait') {
  const existing = document.getElementById('global-pdf-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.id = 'global-pdf-toast';
  toast.style.position = 'fixed';
  toast.style.bottom = '24px';
  toast.style.right = '24px';
  toast.style.backgroundColor = '#0f172a';
  toast.style.color = '#ffffff';
  toast.style.padding = '12px 20px';
  toast.style.borderRadius = '8px';
  toast.style.boxShadow = '0 10px 25px -5px rgba(0,0,0,0.4)';
  toast.style.fontSize = '13px';
  toast.style.fontWeight = '600';
  toast.style.zIndex = '99999999';
  toast.style.display = 'flex';
  toast.style.alignItems = 'center';
  toast.style.gap = '10px';
  toast.style.fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  const spinner = document.createElement('span');
  spinner.style.display = 'inline-block';
  spinner.style.width = '14px';
  spinner.style.height = '14px';
  spinner.style.border = '2px solid #ffffff';
  spinner.style.borderTopColor = 'transparent';
  spinner.style.borderRadius = '50%';
  spinner.style.animation = 'pdfSpin 0.8s linear infinite';
  spinner.style.flexShrink = '0';

  const iconSpan = document.createElement('span');
  iconSpan.style.display = 'none';
  iconSpan.style.flexShrink = '0';

  const messageSpan = document.createElement('span');
  messageSpan.textContent = String(initialMessage ?? '');

  toast.appendChild(spinner);
  toast.appendChild(iconSpan);
  toast.appendChild(messageSpan);

  if (!document.getElementById('pdf-toast-style')) {
    const style = document.createElement('style');
    style.id = 'pdf-toast-style';
    style.textContent = `@keyframes pdfSpin { to { transform: rotate(360deg); } }`;
    document.head.appendChild(style);
  }
  document.body.appendChild(toast);

  return {
    success: (msg = 'PDF saved offline successfully!') => {
      toast.style.backgroundColor = '#16a34a';
      spinner.style.display = 'none';
      iconSpan.style.display = 'inline';
      iconSpan.textContent = '✓';
      messageSpan.textContent = String(msg ?? '');
      setTimeout(() => {
        if (document.body.contains(toast)) toast.remove();
      }, 2500);
    },
    error: (msg = 'Failed to generate PDF') => {
      toast.style.backgroundColor = '#dc2626';
      spinner.style.display = 'none';
      iconSpan.style.display = 'inline';
      iconSpan.textContent = '✕';
      messageSpan.textContent = String(msg ?? '');
      setTimeout(() => {
        if (document.body.contains(toast)) toast.remove();
      }, 3500);
    }
  };
}

/**
 * Returns formal company header HTML conforming strictly to RULE[AGENTS_md]:
 * - Single top-right page numbering ONLY in the top header area.
 * - Never place duplicate "Page 1" above table headers or column headers.
 * - Formal company header with logo, uppercase name, address, contact info.
 */
export function getPdfHeaderHtml(
  settings: any = {},
  title: string,
  subtitle?: string,
  company?: any
): string {
  const legal = resolveCompanyLegalIdentity(settings, company);
  const safeLogoUrl = sanitizeAssetUrl(legal.companyLogo || '');
  const logoHtml = safeLogoUrl ? `
    <div style="width: 72px; height: 72px; margin-right: 18px; flex-shrink: 0;">
      <img src="${escapeHtml(safeLogoUrl)}" style="width: 100%; height: 100%; object-fit: contain;" referrerPolicy="no-referrer" />
    </div>
  ` : '';
  const logoSpacerHtml = safeLogoUrl
    ? `<div aria-hidden="true" style="width: 72px; height: 72px; margin-left: 18px; flex-shrink: 0;"></div>`
    : '';

  const companyName = escapeHtml((legal.companyName || '').toUpperCase());
  const address = escapeHtml(legal.companyAddress || '');
  const vatLine = legal.vatBinTin ? `VAT/BIN/TIN: ${escapeHtml(legal.vatBinTin)}` : '';

  const contactItems: string[] = [];
  if (settings.showPrintPhone !== false && legal.printPhone) contactItems.push(`Phone: ${escapeHtml(legal.printPhone)}`);
  if (settings.showPrintEmail !== false && legal.printEmail) contactItems.push(`Email: ${escapeHtml(legal.printEmail)}`);
  if (settings.showPrintWebsite !== false && legal.printWebsite) contactItems.push(`Web: ${escapeHtml(legal.printWebsite)}`);

  return `
    <div style="position: relative; border-bottom: 2px solid #111827; padding-bottom: 12px; margin-bottom: 16px;">
      <div style="display: flex; align-items: center; justify-content: center;">
        ${logoHtml}
        <div style="flex: 1; text-align: center;">
          ${companyName ? `
            <div style="font-size: 20px; font-weight: 800; letter-spacing: 0.5px; color: #000000; text-transform: uppercase;">
              ${companyName}
            </div>
          ` : ''}
          ${address ? `<div style="font-size: 10px; color: #374151; margin-top: 2px; white-space: pre-line;">${address}</div>` : ''}
          ${vatLine ? `<div style="font-size: 9px; color: #374151; margin-top: 2px;">${vatLine}</div>` : ''}
          ${contactItems.length > 0 ? `<div style="font-size: 9px; color: #4b5563; margin-top: 2px;">${contactItems.join(' | ')}</div>` : ''}
          ${settings.showPrintHeader !== false && legal.printHeader ? `<div style="font-size: 10px; font-style: italic; color: #4b5563; margin-top: 3px;">${escapeHtml(legal.printHeader)}</div>` : ''}
          
          <div style="margin-top: 8px;">
            <span style="display: inline-block; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; color: #111827; border-bottom: 1.5px solid #111827; padding-bottom: 1px;">
              ${escapeHtml(String(title || '').toUpperCase())}
            </span>
          </div>
          ${subtitle ? `<div style="font-size: 10px; font-weight: 600; color: #4b5563; margin-top: 3px;">${escapeHtml(subtitle)}</div>` : ''}
        </div>
        ${logoSpacerHtml}
      </div>
    </div>
  `;
}

/**
 * Returns formal signatures section HTML
 */
export function getPdfSignaturesHtml(settings: any = {}): string {
  const show1 = settings.showSignature1 !== false;
  const show2 = settings.showSignature2 !== false;
  const show3 = settings.showSignature3 !== false;
  if (!show1 && !show2 && !show3) return '';

  const alignment = settings.signatureAlignment || 'spread';
  const justifyMap: Record<string, string> = {
    spread: 'space-between',
    left: 'flex-start',
    center: 'center',
    right: 'flex-end'
  };

  const sig1 = escapeHtml(settings.printSignature1 || 'Prepared By');
  const sig2 = escapeHtml(settings.printSignature2 || 'Authorized Signatory');
  const sig3 = escapeHtml(settings.printSignature3 || "Receiver's Signature");

  return `
    <div style="display: flex; justify-content: ${justifyMap[alignment] || 'space-between'}; gap: 24px; margin-top: 48px; padding-top: 10px; page-break-inside: avoid; break-inside: avoid;">
      ${show1 ? `
        <div style="border-top: 1px solid #111827; width: 160px; text-align: center; padding-top: 4px; font-size: 10px; font-weight: 700; text-transform: uppercase; color: #111827;">
          ${sig1}
        </div>
      ` : ''}
      ${show2 ? `
        <div style="border-top: 1px solid #111827; width: 160px; text-align: center; padding-top: 4px; font-size: 10px; font-weight: 700; text-transform: uppercase; color: #111827;">
          ${sig2}
        </div>
      ` : ''}
      ${show3 ? `
        <div style="border-top: 1px solid #111827; width: 160px; text-align: center; padding-top: 4px; font-size: 10px; font-weight: 700; text-transform: uppercase; color: #111827;">
          ${sig3}
        </div>
      ` : ''}
    </div>
  `;
}

/**
 * Returns formal footer section HTML
 */
export function getPdfFooterHtml(settings: any = {}, company?: any): string {
  const legal = resolveCompanyLegalIdentity(settings, company);
  const footerText = escapeHtml(resolvePrintFooterText(settings, legal));
  const rawDevText = settings.showDeveloperContact !== false
    ? (settings.appIdentity?.softwareFooterText || settings.developerContactText || DEFAULT_APP_BRANDING.softwareFooterText)
    : '';
  const devText = escapeHtml(rawDevText);
  const now = new Date();
  const formattedDate = escapeHtml(formatReportDate(now.toISOString(), settings.dateFormat || 'DD-MM-YYYY'));
  const formattedTime = escapeHtml(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

  return `
    <div data-pdf-page-footer="true" style="margin-top: 22px; padding-top: 8px; width: 100%; page-break-inside: avoid; break-inside: avoid;">
      <div style="border-top: 0.75px solid #cbd5e1; padding-top: 5px; display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 7.6px; color: #6b7280;">
        <div style="text-align: left; flex: 1;">This is a Computer Generated Document</div>
        <div style="text-align: center; white-space: nowrap;">Printed on: ${formattedDate} ${formattedTime}</div>
        <div style="text-align: right; flex: 1;">${devText}</div>
      </div>
      ${footerText ? `<div style="margin-top: 3px; text-align: center; font-size: 8.4px; font-weight: 600; color: #1f2937;">${footerText}</div>` : ''}
    </div>
  `;
}

type RgbColor = { r: number; g: number; b: number; a: number };

interface PdfRectPrim {
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  color: RgbColor;
  isFooter: boolean;
}

interface PdfLinePrim {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  widthPx: number;
  style: 'solid' | 'double' | 'dashed' | 'dotted';
  color: RgbColor;
  orientation: 'h' | 'v';
  isFooter: boolean;
}

interface PdfImagePrim {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  x: number;
  y: number;
  w: number;
  h: number;
  isFooter: boolean;
}

interface PdfTextPrim {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSizePx: number;
  fontFamily: 'helvetica' | 'courier';
  fontStyle: 'normal' | 'bold' | 'italic' | 'bolditalic';
  cssFont: string;
  color: RgbColor;
  align: 'left' | 'center' | 'right';
  underline: boolean;
  isWinAnsi: boolean;
  isFooter: boolean;
}

interface PdfAtomicBlock {
  top: number;
  bottom: number;
  isFooter: boolean;
}

interface ExtractedPdfScene {
  rects: PdfRectPrim[];
  lines: PdfLinePrim[];
  images: PdfImagePrim[];
  texts: PdfTextPrim[];
  blocks: PdfAtomicBlock[];
  forcedBreaks: number[];
  footerTop: number | null;
  footerBottom: number | null;
  hasUnicode: boolean;
  hasUnsupportedComplexGraphic: boolean;
}

const UNICODE_FONT_VFS_NAME = 'HindSiliguri-Regular.ttf';
const UNICODE_FONT_FAMILY = 'HindSiliguriPDF';
const UNICODE_FONT_URLS = [
  'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/hindsiliguri/HindSiliguri-Regular.ttf',
  'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/notosansbengali/static/NotoSansBengali-Regular.ttf',
  'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/tirobangla/TiroBangla-Regular.ttf'
];

let cachedUnicodeFontBase64: string | null = null;
let unicodeFontLoadPromise: Promise<string | null> | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

function isValidTrueTypeBuffer(buffer: ArrayBuffer): boolean {
  if (!buffer || buffer.byteLength < 1024) return false;
  const view = new Uint8Array(buffer, 0, 4);
  // TrueType sfnt version: 0x00010000 or 'true' (0x74727565)
  const is00010000 = view[0] === 0x00 && view[1] === 0x01 && view[2] === 0x00 && view[3] === 0x00;
  const isTrue = view[0] === 0x74 && view[1] === 0x72 && view[2] === 0x75 && view[3] === 0x65;
  return is00010000 || isTrue;
}

async function loadUnicodePdfFontBase64(): Promise<string | null> {
  if (cachedUnicodeFontBase64 !== null) return cachedUnicodeFontBase64;
  if (unicodeFontLoadPromise) return unicodeFontLoadPromise;

  unicodeFontLoadPromise = (async () => {
    for (const url of UNICODE_FONT_URLS) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2400);
      try {
        const res = await fetch(url, { mode: 'cors', cache: 'force-cache', signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        if (!isValidTrueTypeBuffer(buf)) continue;
        cachedUnicodeFontBase64 = arrayBufferToBase64(buf);
        return cachedUnicodeFontBase64;
      } catch {
        clearTimeout(timer);
      }
    }
    return null;
  })().finally(() => {
    unicodeFontLoadPromise = null;
  });

  return unicodeFontLoadPromise;
}

function registerUnicodeFont(pdf: jsPDF, base64: string | null): boolean {
  if (!base64) return false;
  try {
    if (!pdf.existsFileInVFS(UNICODE_FONT_VFS_NAME)) {
      pdf.addFileToVFS(UNICODE_FONT_VFS_NAME, base64);
    }
    pdf.addFont(UNICODE_FONT_VFS_NAME, UNICODE_FONT_FAMILY, 'normal', undefined, 'Identity-H');
    return true;
  } catch {
    return false;
  }
}

function parseCssColor(raw: string | null | undefined): RgbColor | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'none') return null;
  const rgbaMatch = s.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
  if (rgbaMatch) {
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[1]) || 0)));
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[2]) || 0)));
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[3]) || 0)));
    const a = rgbaMatch[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbaMatch[4]))) : 1;
    if (a <= 0.01) return null;
    if (a < 0.99) {
      return {
        r: Math.round(r * a + 255 * (1 - a)),
        g: Math.round(g * a + 255 * (1 - a)),
        b: Math.round(b * a + 255 * (1 - a)),
        a: 1
      };
    }
    return { r, g, b, a: 1 };
  }
  return null;
}

function normalizeCommonPunctuationForPdf(text: string): string {
  return text
    .replace(/\u00A0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');
}

function isPureLatin1Safe(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) continue;
    if (code >= 0xa0 && code <= 0xff) continue;
    return false;
  }
  return true;
}

function toAsciiFallbackText(text: string): string {
  return normalizeCommonPunctuationForPdf(text)
    .replace(/\u09F3/g, 'TK')
    .replace(/\u20B9/g, 'Rs.')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\u20AC/g, 'EUR')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function applyCssTextTransform(text: string, transform: string): string {
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize') {
    return text.replace(/(^|[\s(\[/.,;:-])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
  }
  return text;
}

function mapCssFontToPdf(fontFamily: string, fontWeight: string, fontStyle: string): {
  family: 'helvetica' | 'courier';
  style: 'normal' | 'bold' | 'italic' | 'bolditalic';
} {
  const famLower = String(fontFamily || '').toLowerCase();
  const family: 'helvetica' | 'courier' =
    famLower.includes('mono') || famLower.includes('courier') || famLower.includes('consolas')
      ? 'courier'
      : 'helvetica';
  const weightNum = parseInt(fontWeight, 10);
  const isBold = fontWeight === 'bold' || fontWeight === 'bolder' || (Number.isFinite(weightNum) && weightNum >= 600);
  const isItalic = fontStyle === 'italic' || fontStyle === 'oblique';
  const style: 'normal' | 'bold' | 'italic' | 'bolditalic' =
    isBold && isItalic ? 'bolditalic' : isBold ? 'bold' : isItalic ? 'italic' : 'normal';
  return { family, style };
}

function mapCssBorderStyle(raw: string): 'solid' | 'double' | 'dashed' | 'dotted' | null {
  if (!raw || raw === 'none' || raw === 'hidden') return null;
  if (raw === 'double') return 'double';
  if (raw === 'dashed') return 'dashed';
  if (raw === 'dotted') return 'dotted';
  return 'solid';
}

function borderStylePriority(style: 'solid' | 'double' | 'dashed' | 'dotted'): number {
  if (style === 'double') return 4;
  if (style === 'solid') return 3;
  if (style === 'dashed') return 2;
  return 1;
}

function isWhitespaceOnly(text: string): boolean {
  return !text || !text.replace(/[\s\u00A0\u200B\uFEFF]/g, '').length;
}

function isCombiningMark(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 0x0300 && code <= 0x036f) ||
    (code >= 0x0981 && code <= 0x0983) ||
    code === 0x09bc ||
    (code >= 0x09be && code <= 0x09cd) ||
    code === 0x09d7 ||
    (code >= 0x09e2 && code <= 0x09e3) ||
    code === 0x200c ||
    code === 0x200d
  );
}

function extractTextLineFragments(
  iframeDoc: Document,
  textNode: Text,
  whiteSpace: string,
  textTransform: string
): Array<{ text: string; left: number; top: number; right: number; bottom: number }> {
  const raw = textNode.nodeValue || '';
  if (!raw) return [];

  const preserveNewlines =
    whiteSpace === 'pre' ||
    whiteSpace === 'pre-wrap' ||
    whiteSpace === 'pre-line' ||
    whiteSpace === 'break-spaces';
  const preserveSpaces =
    whiteSpace === 'pre' || whiteSpace === 'pre-wrap' || whiteSpace === 'break-spaces';

  if (!preserveSpaces && isWhitespaceOnly(raw)) return [];

  const finalizeText = (str: string): string => {
    let out = normalizeCommonPunctuationForPdf(str);
    if (!preserveSpaces) {
      out = out.replace(/[ \t\r\n\f]+/g, ' ').trim();
    } else {
      out = out.replace(/\r/g, '');
    }
    if (!out) return '';
    return applyCssTextTransform(out, textTransform);
  };

  const range = iframeDoc.createRange();
  range.selectNodeContents(textNode);
  const wholeRects = Array.from(range.getClientRects()).filter(r => r.width > 0.25 && r.height > 0.25);
  if (wholeRects.length === 0) return [];

  if (wholeRects.length === 1 && (!preserveNewlines || !raw.includes('\n'))) {
    const cleaned = finalizeText(raw);
    if (!cleaned || isWhitespaceOnly(cleaned)) return [];
    const r = wholeRects[0];
    return [{ text: cleaned, left: r.left, top: r.top, right: r.right, bottom: r.bottom }];
  }

  const lines: Array<{ raw: string; left: number; top: number; right: number; bottom: number }> = [];
  const pushPiece = (piece: string, rect: DOMRect) => {
    const midY = (rect.top + rect.bottom) / 2;
    const prev = lines[lines.length - 1];
    if (prev) {
      const prevMidY = (prev.top + prev.bottom) / 2;
      const tol = Math.max(3, Math.min(prev.bottom - prev.top, rect.bottom - rect.top) * 0.45);
      if (Math.abs(midY - prevMidY) <= tol) {
        prev.raw += piece;
        if (rect.left < prev.left) prev.left = rect.left;
        if (rect.top < prev.top) prev.top = rect.top;
        if (rect.right > prev.right) prev.right = rect.right;
        if (rect.bottom > prev.bottom) prev.bottom = rect.bottom;
        return;
      }
    }
    lines.push({
      raw: piece,
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom
    });
  };

  let forceNewLine = false;
  const tokens = raw.match(/\n|[^\s\n]+|[^\S\n]+/g) || [];
  let offset = 0;

  for (const token of tokens) {
    const start = offset;
    const end = start + token.length;
    offset = end;

    if (token === '\n') {
      if (preserveNewlines) forceNewLine = true;
      continue;
    }

    if (!preserveSpaces && /^[ \t\r\f]+$/.test(token)) {
      if (lines.length > 0 && !forceNewLine) {
        lines[lines.length - 1].raw += ' ';
      }
      continue;
    }

    try {
      range.setStart(textNode, start);
      range.setEnd(textNode, end);
    } catch {
      continue;
    }

    const tokRects = Array.from(range.getClientRects()).filter(r => r.width > 0.15 && r.height > 0.25);
    if (tokRects.length === 0) continue;

    if (tokRects.length === 1) {
      if (forceNewLine) {
        forceNewLine = false;
        const r = tokRects[0];
        lines.push({ raw: token, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      } else {
        pushPiece(token, tokRects[0]);
      }
    } else {
      // Single long unbroken token wrapped across lines: group by base char + combining marks
      let i = 0;
      while (i < token.length) {
        let j = i + 1;
        while (j < token.length && isCombiningMark(token[j])) j++;
        if (token.charCodeAt(j - 1) === 0x09cd && j < token.length) {
          j++;
          while (j < token.length && isCombiningMark(token[j])) j++;
        }
        try {
          range.setStart(textNode, start + i);
          range.setEnd(textNode, start + j);
          const cRects = Array.from(range.getClientRects()).filter(r => r.width > 0.05 && r.height > 0.25);
          if (cRects.length > 0) {
            if (forceNewLine) {
              forceNewLine = false;
              const r = cRects[0];
              lines.push({ raw: token.slice(i, j), left: r.left, top: r.top, right: r.right, bottom: r.bottom });
            } else {
              pushPiece(token.slice(i, j), cRects[0]);
            }
          }
        } catch {
          // ignore malformed range boundary
        }
        i = j;
      }
    }
  }

  return lines
    .map(l => ({
      text: finalizeText(l.raw),
      left: l.left,
      top: l.top,
      right: l.right,
      bottom: l.bottom
    }))
    .filter(l => l.text.length > 0 && !isWhitespaceOnly(l.text));
}

function captureImgElementToDataUrl(img: HTMLImageElement, iframeDoc: Document): { dataUrl: string; format: 'PNG' | 'JPEG' } | null {
  try {
    const src = String(img.currentSrc || img.src || '').trim();
    if (!src) return null;
    if (/^data:image\/(png|jpeg|jpg);base64,/i.test(src)) {
      const format: 'PNG' | 'JPEG' = /^data:image\/png/i.test(src) ? 'PNG' : 'JPEG';
      return { dataUrl: src, format };
    }
    if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
    const canvas = iframeDoc.createElement('canvas');
    const maxDim = 640;
    const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/png'), format: 'PNG' };
  } catch {
    return null;
  }
}

function extractSceneFromIframe(iframeDoc: Document, iframeWin: Window): ExtractedPdfScene {
  const rects: PdfRectPrim[] = [];
  const lineMap = new Map<string, PdfLinePrim>();
  const images: PdfImagePrim[] = [];
  const texts: PdfTextPrim[] = [];
  const blocks: PdfAtomicBlock[] = [];
  const forcedBreaksSet = new Set<number>();
  let footerTop: number | null = null;
  let footerBottom: number | null = null;
  let hasUnicode = false;
  let hasUnsupportedComplexGraphic = false;

  const trackFooterBounds = (top: number, bottom: number) => {
    if (footerTop === null || top < footerTop) footerTop = top;
    if (footerBottom === null || bottom > footerBottom) footerBottom = bottom;
  };

  const addLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    widthPx: number,
    style: 'solid' | 'double' | 'dashed' | 'dotted',
    color: RgbColor,
    orientation: 'h' | 'v',
    isFooter: boolean
  ) => {
    const ax1 = orientation === 'h' ? Math.min(x1, x2) : x1;
    const ax2 = orientation === 'h' ? Math.max(x1, x2) : x2;
    const ay1 = orientation === 'v' ? Math.min(y1, y2) : y1;
    const ay2 = orientation === 'v' ? Math.max(y1, y2) : y2;
    const len = orientation === 'h' ? ax2 - ax1 : ay2 - ay1;
    if (len < 0.5) return;

    const key =
      orientation === 'h'
        ? `h:${Math.round(ay1 * 2)}:${Math.round(ax1)}:${Math.round(ax2)}`
        : `v:${Math.round(ax1 * 2)}:${Math.round(ay1)}:${Math.round(ay2)}`;
    const existing = lineMap.get(key);
    const candidate: PdfLinePrim = {
      x1: ax1,
      y1: ay1,
      x2: ax2,
      y2: ay2,
      widthPx,
      style,
      color,
      orientation,
      isFooter
    };
    if (!existing) {
      lineMap.set(key, candidate);
    } else {
      const pNew = borderStylePriority(candidate.style);
      const pOld = borderStylePriority(existing.style);
      const darkNew = -(candidate.color.r + candidate.color.g + candidate.color.b);
      const darkOld = -(existing.color.r + existing.color.g + existing.color.b);
      if (
        pNew > pOld ||
        (pNew === pOld && candidate.widthPx > existing.widthPx + 0.05) ||
        (pNew === pOld && Math.abs(candidate.widthPx - existing.widthPx) <= 0.05 && darkNew > darkOld)
      ) {
        lineMap.set(key, candidate);
      }
    }
    if (isFooter) trackFooterBounds(Math.min(ay1, ay2), Math.max(ay1, ay2) + widthPx);
  };

  const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'HEAD', 'META', 'LINK', 'TITLE', 'TEMPLATE']);
  const tableInnerContainers = new Set(['THEAD', 'TBODY', 'TFOOT', 'TR', 'COLGROUP', 'COL']);

  const walk = (node: Node, insideFooter: boolean, insideCollapsedTable: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (!parent) return;
      const style = iframeWin.getComputedStyle(parent);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) <= 0.01) return;
      const color = parseCssColor(style.color) || { r: 0, g: 0, b: 0, a: 1 };
      const fontSizePx = parseFloat(style.fontSize) || 10;
      const mapped = mapCssFontToPdf(style.fontFamily, style.fontWeight, style.fontStyle);
      const alignRaw = style.textAlign;
      const align: 'left' | 'center' | 'right' =
        alignRaw === 'right' || alignRaw === 'end'
          ? 'right'
          : alignRaw === 'center'
            ? 'center'
            : 'left';
      const underline = String(style.textDecorationLine || style.textDecoration || '').includes('underline');
      const cssFont = `${style.fontStyle === 'italic' || style.fontStyle === 'oblique' ? 'italic ' : ''}${style.fontWeight || '400'} ${fontSizePx}px ${style.fontFamily}`;

      const fragments = extractTextLineFragments(iframeDoc, node as Text, style.whiteSpace || 'normal', style.textTransform || 'none');
      for (const frag of fragments) {
        const winAnsi = isPureLatin1Safe(frag.text);
        if (!winAnsi) hasUnicode = true;
        texts.push({
          text: frag.text,
          x: frag.left,
          y: frag.top,
          w: frag.right - frag.left,
          h: frag.bottom - frag.top,
          fontSizePx,
          fontFamily: mapped.family,
          fontStyle: mapped.style,
          cssFont,
          color,
          align,
          underline,
          isWinAnsi: winAnsi,
          isFooter: insideFooter
        });
        if (insideFooter) trackFooterBounds(frag.top, frag.bottom);
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (skipTags.has(tag)) return;
    if (
      el.hasAttribute('data-non-printable') ||
      el.classList.contains('no-print') ||
      el.classList.contains('non-printable') ||
      el.classList.contains('print:hidden')
    ) {
      return;
    }

    const style = iframeWin.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) <= 0.01) return;

    const isFooter = insideFooter || el.getAttribute('data-pdf-page-footer') === 'true';
    const isTable = tag === 'TABLE';
    const nextCollapsedTable = isTable
      ? style.borderCollapse === 'collapse'
      : tag === 'TD' || tag === 'TH'
        ? false
        : insideCollapsedTable;

    const rect = el.getBoundingClientRect();

    // Record atomic non-splitting blocks (rows and break-inside: avoid containers)
    if (rect.height > 2 && rect.width > 2 && tag !== 'BODY' && tag !== 'HTML' && tag !== 'TABLE') {
      const breakInside = String(style.breakInside || (style as any).pageBreakInside || '');
      if (tag === 'TR' || breakInside === 'avoid' || el.classList.contains('payslip-sheet')) {
        blocks.push({ top: rect.top, bottom: rect.bottom, isFooter });
      }
      const breakAfter = String(style.breakAfter || (style as any).pageBreakAfter || '');
      if ((breakAfter === 'page' || breakAfter === 'always') && rect.bottom > 50) {
        forcedBreaksSet.add(Math.round(rect.bottom));
      }
    }

    // Background fill
    if (rect.width > 0.5 && rect.height > 0.5 && tag !== 'BODY' && tag !== 'HTML') {
      const bg = parseCssColor(style.backgroundColor);
      if (bg && !(bg.r >= 254 && bg.g >= 254 && bg.b >= 254)) {
        const radius = parseFloat(style.borderTopLeftRadius) || 0;
        rects.push({
          x: rect.left,
          y: rect.top,
          w: rect.width,
          h: rect.height,
          radius: Math.min(radius, rect.width / 2, rect.height / 2),
          color: bg,
          isFooter
        });
        if (isFooter) trackFooterBounds(rect.top, rect.bottom);
      }
    }

    // Borders (for border-collapse: collapse tables, draw borders on TD/TH/TABLE edges rather than TR/TBODY wrappers)
    const skipCollapsedWrapperBorders = insideCollapsedTable && tableInnerContainers.has(tag);
    if (rect.width > 0.5 && rect.height >= 0 && tag !== 'BODY' && tag !== 'HTML' && !skipCollapsedWrapperBorders) {
      const sides: Array<{
        w: string;
        s: string;
        c: string;
        draw: (wPx: number, st: 'solid' | 'double' | 'dashed' | 'dotted', col: RgbColor) => void;
      }> = [
        {
          w: style.borderTopWidth,
          s: style.borderTopStyle,
          c: style.borderTopColor,
          draw: (wPx, st, col) => addLine(rect.left, rect.top, rect.right, rect.top, wPx, st, col, 'h', isFooter)
        },
        {
          w: style.borderBottomWidth,
          s: style.borderBottomStyle,
          c: style.borderBottomColor,
          draw: (wPx, st, col) => addLine(rect.left, rect.bottom, rect.right, rect.bottom, wPx, st, col, 'h', isFooter)
        },
        {
          w: style.borderLeftWidth,
          s: style.borderLeftStyle,
          c: style.borderLeftColor,
          draw: (wPx, st, col) => addLine(rect.left, rect.top, rect.left, rect.bottom, wPx, st, col, 'v', isFooter)
        },
        {
          w: style.borderRightWidth,
          s: style.borderRightStyle,
          c: style.borderRightColor,
          draw: (wPx, st, col) => addLine(rect.right, rect.top, rect.right, rect.bottom, wPx, st, col, 'v', isFooter)
        }
      ];

      // For border-collapse: collapse, skip the outer <table> element's own border when it has cells so edge double/thin borders don't double-paint
      const skipOuterTableBorder = isTable && style.borderCollapse === 'collapse' && Boolean(el.querySelector('td, th'));
      if (!skipOuterTableBorder) {
        for (const side of sides) {
          const wPx = parseFloat(side.w) || 0;
          if (wPx <= 0.05) continue;
          const bStyle = mapCssBorderStyle(side.s);
          if (!bStyle) continue;
          const col = parseCssColor(side.c);
          if (!col) continue;
          side.draw(wPx, bStyle, col);
        }
      }
    }

    // Images (e.g. company logos)
    if (tag === 'IMG' && rect.width > 1 && rect.height > 1) {
      const imgEl = el as HTMLImageElement;
      const captured = captureImgElementToDataUrl(imgEl, iframeDoc);
      if (captured) {
        let drawX = rect.left;
        let drawY = rect.top;
        let drawW = rect.width;
        let drawH = rect.height;
        if (imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0 && style.objectFit === 'contain') {
          const scale = Math.min(rect.width / imgEl.naturalWidth, rect.height / imgEl.naturalHeight);
          drawW = imgEl.naturalWidth * scale;
          drawH = imgEl.naturalHeight * scale;
          drawX = rect.left + (rect.width - drawW) / 2;
          drawY = rect.top + (rect.height - drawH) / 2;
        }
        images.push({
          dataUrl: captured.dataUrl,
          format: captured.format,
          x: drawX,
          y: drawY,
          w: drawW,
          h: drawH,
          isFooter
        });
        if (isFooter) trackFooterBounds(drawY, drawY + drawH);
      }
      return;
    }

    // Embedded canvas (e.g. charts)
    if (tag === 'CANVAS' && rect.width > 2 && rect.height > 2) {
      try {
        const dataUrl = (el as HTMLCanvasElement).toDataURL('image/png');
        images.push({
          dataUrl,
          format: 'PNG',
          x: rect.left,
          y: rect.top,
          w: rect.width,
          h: rect.height,
          isFooter
        });
        if (isFooter) trackFooterBounds(rect.top, rect.bottom);
      } catch {
        if (rect.width > 80 && rect.height > 80) hasUnsupportedComplexGraphic = true;
      }
      return;
    }

    if (tag === 'SVG') {
      if (rect.width > 90 && rect.height > 60) {
        hasUnsupportedComplexGraphic = true;
      }
      return;
    }

    // Recurse children (for TD/TH reset collapsed table wrapper flag, while keeping insideCollapsedTable for TR/TBODY/etc.)
    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      walk(children[i], isFooter, nextCollapsedTable);
    }
  };

  walk(iframeDoc.body, false, false);

  return {
    rects,
    lines: Array.from(lineMap.values()),
    images,
    texts,
    blocks,
    forcedBreaks: Array.from(forcedBreaksSet).sort((a, b) => a - b),
    footerTop,
    footerBottom,
    hasUnicode,
    hasUnsupportedComplexGraphic
  };
}

function renderShapedTextGlyphImage(
  iframeDoc: Document,
  item: PdfTextPrim
): {
  dataUrl: string;
  measuredWidthPx: number;
  padXPx: number;
  centerOffsetYPx: number;
  widthPx: number;
  heightPx: number;
} | null {
  try {
    const dpiScale = 4;
    const canvas = iframeDoc.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.font = item.cssFont;
    const metrics = ctx.measureText(item.text);
    const measuredW = Math.max(metrics.width || 0, 1);
    const ascent =
      (metrics.fontBoundingBoxAscent && metrics.fontBoundingBoxAscent > 0
        ? metrics.fontBoundingBoxAscent
        : metrics.actualBoundingBoxAscent && metrics.actualBoundingBoxAscent > 0
          ? metrics.actualBoundingBoxAscent
          : item.fontSizePx * 0.8);
    const descent =
      (metrics.fontBoundingBoxDescent && metrics.fontBoundingBoxDescent > 0
        ? metrics.fontBoundingBoxDescent
        : metrics.actualBoundingBoxDescent && metrics.actualBoundingBoxDescent > 0
          ? metrics.actualBoundingBoxDescent
          : item.fontSizePx * 0.28);

    const padX = Math.max(2, Math.ceil(item.fontSizePx * 0.18));
    const padTop = Math.max(2, Math.ceil(item.fontSizePx * 0.42));
    const padBottom = Math.max(2, Math.ceil(item.fontSizePx * 0.38));

    const cssW = Math.ceil(measuredW + padX * 2);
    const cssH = Math.ceil(ascent + descent + padTop + padBottom);
    canvas.width = Math.max(2, cssW * dpiScale);
    canvas.height = Math.max(2, cssH * dpiScale);

    ctx.scale(dpiScale, dpiScale);
    ctx.font = item.cssFont;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = `rgb(${item.color.r}, ${item.color.g}, ${item.color.b})`;
    ctx.fillText(item.text, padX, padTop + ascent);

    const centerOffsetYPx = padTop + (ascent + descent) / 2;

    return {
      dataUrl: canvas.toDataURL('image/png'),
      measuredWidthPx: measuredW,
      padXPx: padX,
      centerOffsetYPx,
      widthPx: cssW,
      heightPx: cssH
    };
  } catch {
    return null;
  }
}

function drawPdfTextItem(
  pdf: jsPDF,
  iframeDoc: Document,
  item: PdfTextPrim,
  pxToMm: number,
  offsetXMm: number,
  yShiftPx: number,
  hasUnicodeFont: boolean,
  glyphCache: Map<string, ReturnType<typeof renderShapedTextGlyphImage>>
) {
  const pxToPt = pxToMm * (72 / 25.4);
  const baseFontSizePt = Math.max(4, item.fontSizePx * pxToPt);
  const topPx = item.y + yShiftPx;
  const targetWidthMm = Math.max(0.5, item.w * pxToMm);
  const baselineYMm = (topPx + item.h * 0.78) * pxToMm;

  const anchorXMm =
    item.align === 'right'
      ? offsetXMm + (item.x + item.w) * pxToMm
      : item.align === 'center'
        ? offsetXMm + (item.x + item.w / 2) * pxToMm
        : offsetXMm + item.x * pxToMm;

  if (item.isWinAnsi) {
    pdf.setFont(item.fontFamily, item.fontStyle);
    pdf.setFontSize(baseFontSizePt);
    const measuredMm = pdf.getTextWidth(item.text);
    let finalPt = baseFontSizePt;
    if (measuredMm > targetWidthMm * 1.03 && measuredMm > 0) {
      finalPt = Math.max(3.8, baseFontSizePt * Math.max(0.76, targetWidthMm / measuredMm));
      pdf.setFontSize(finalPt);
    }
    pdf.setTextColor(item.color.r, item.color.g, item.color.b);
    pdf.text(item.text, anchorXMm, baselineYMm, {
      align: item.align,
      renderingMode: 'fill'
    });
  } else {
    // 1. Crisp HarfBuzz-shaped 4x DPI visual glyph (exact Bangla conjuncts & ৳)
    const cacheKey = `${item.cssFont}|${item.color.r},${item.color.g},${item.color.b}|${item.text}`;
    let glyph = glyphCache.get(cacheKey);
    if (glyph === undefined) {
      glyph = renderShapedTextGlyphImage(iframeDoc, item);
      glyphCache.set(cacheKey, glyph);
    }
    if (glyph) {
      const renderedY = topPx + item.h / 2 - glyph.centerOffsetYPx;
      let renderedX = item.x - glyph.padXPx;
      if (item.align === 'right') {
        renderedX = item.x + item.w - glyph.measuredWidthPx - glyph.padXPx;
      } else if (item.align === 'center') {
        renderedX = item.x + (item.w - glyph.measuredWidthPx) / 2 - glyph.padXPx;
      }
      try {
        pdf.addImage(
          glyph.dataUrl,
          'PNG',
          offsetXMm + renderedX * pxToMm,
          renderedY * pxToMm,
          glyph.widthPx * pxToMm,
          glyph.heightPx * pxToMm,
          undefined,
          'FAST'
        );
      } catch {
        // continue with selectable text overlay
      }
    }

    // 2. Invisible selectable Unicode text overlay for copy/search/selection
    let drewUnicodeOverlay = false;
    if (hasUnicodeFont) {
      try {
        pdf.setFont(UNICODE_FONT_FAMILY, 'normal');
        pdf.setFontSize(baseFontSizePt);
        const measuredMm = pdf.getTextWidth(item.text);
        if (measuredMm > 0 && targetWidthMm > 0) {
          const fitRatio = Math.min(1.15, Math.max(0.5, targetWidthMm / measuredMm));
          pdf.setFontSize(Math.max(3.5, baseFontSizePt * fitRatio));
        }
        pdf.text(item.text, anchorXMm, baselineYMm, {
          align: item.align,
          renderingMode: 'invisible'
        });
        drewUnicodeOverlay = true;
      } catch {
        drewUnicodeOverlay = false;
      }
    }
    if (!drewUnicodeOverlay) {
      const fallback = toAsciiFallbackText(item.text).trim();
      if (fallback) {
        pdf.setFont(item.fontFamily, item.fontStyle);
        pdf.setFontSize(baseFontSizePt);
        const measuredMm = pdf.getTextWidth(fallback);
        if (measuredMm > 0 && targetWidthMm > 0) {
          const fitRatio = Math.min(1.1, Math.max(0.55, targetWidthMm / measuredMm));
          pdf.setFontSize(Math.max(3.5, baseFontSizePt * fitRatio));
        }
        pdf.setTextColor(item.color.r, item.color.g, item.color.b);
        pdf.text(fallback, anchorXMm, baselineYMm, {
          align: item.align,
          renderingMode: glyph ? 'invisible' : 'fill'
        });
      }
    }
  }

  if (item.underline) {
    pdf.setDrawColor(item.color.r, item.color.g, item.color.b);
    pdf.setLineWidth(Math.max(0.14, item.fontSizePx * pxToMm * 0.065));
    pdf.setLineDashPattern([], 0);
    const uy = baselineYMm + Math.max(0.35, item.fontSizePx * pxToMm * 0.14);
    pdf.line(offsetXMm + item.x * pxToMm, uy, offsetXMm + (item.x + item.w) * pxToMm, uy);
  }
}

function drawPdfLineItem(
  pdf: jsPDF,
  line: PdfLinePrim,
  pxToMm: number,
  offsetXMm: number,
  yShiftPx: number
) {
  pdf.setDrawColor(line.color.r, line.color.g, line.color.b);
  const x1 = offsetXMm + line.x1 * pxToMm;
  const x2 = offsetXMm + line.x2 * pxToMm;
  const y1 = (line.y1 + yShiftPx) * pxToMm;
  const y2 = (line.y2 + yShiftPx) * pxToMm;

  if (line.style === 'double') {
    pdf.setLineDashPattern([], 0);
    pdf.setLineWidth(0.17);
    const gap = Math.max(0.5, Math.min(0.75, line.widthPx * pxToMm * 0.65));
    if (line.orientation === 'h') {
      pdf.line(x1, y1 - gap / 2, x2, y2 - gap / 2);
      pdf.line(x1, y1 + gap / 2, x2, y2 + gap / 2);
    } else {
      pdf.line(x1 - gap / 2, y1, x2 - gap / 2, y2);
      pdf.line(x1 + gap / 2, y1, x2 + gap / 2, y2);
    }
    return;
  }

  // Keep hairline borders refined and crisp (never overly heavy/boxy)
  const rawMm = line.widthPx * pxToMm;
  const strokeMm = Math.max(0.14, Math.min(0.55, rawMm <= 1.05 * pxToMm ? rawMm * 0.85 : rawMm));
  pdf.setLineWidth(strokeMm);
  if (line.style === 'dashed') {
    pdf.setLineDashPattern([1.4, 1.0], 0);
  } else if (line.style === 'dotted') {
    pdf.setLineDashPattern([0.35, 0.65], 0);
  } else {
    pdf.setLineDashPattern([], 0);
  }
  pdf.line(x1, y1, x2, y2);
  if (line.style !== 'solid') {
    pdf.setLineDashPattern([], 0);
  }
}

function computeContentPages(
  bodyBottomPx: number,
  pageHeightPx: number,
  contTopMarginPx: number,
  contBottomMarginPx: number,
  blocks: PdfAtomicBlock[],
  texts: PdfTextPrim[],
  forcedBreaks: number[]
): Array<{ startPx: number; endPx: number; topOffsetPx: number }> {
  const pages: Array<{ startPx: number; endPx: number; topOffsetPx: number }> = [];
  const bodyBlocks = blocks.filter(b => !b.isFooter && b.bottom > b.top);
  const bodyTexts = texts.filter(t => !t.isFooter);
  let cursor = 0;
  let guard = 0;

  while (cursor < bodyBottomPx - 2 && guard < 200) {
    guard++;
    const isFirst = pages.length === 0;
    const topOffsetPx = isFirst ? 0 : contTopMarginPx;
    const usableHeightPx = Math.max(80, pageHeightPx - topOffsetPx - contBottomMarginPx);
    let endPx = Math.min(bodyBottomPx + 2, cursor + usableHeightPx);

    // Honor explicit CSS page-break-after (e.g. multiple payslips)
    const forced = forcedBreaks.find(fb => fb > cursor + 24 && fb < endPx);
    if (forced !== undefined) {
      endPx = forced;
    } else if (endPx < bodyBottomPx - 2) {
      let adjusted = endPx;
      // Avoid cutting through indivisible blocks (<tr>, break-inside: avoid) that fit on one page
      for (const b of bodyBlocks) {
        if (b.top > cursor + 12 && b.top < adjusted && b.bottom > adjusted && b.bottom - b.top <= usableHeightPx * 0.88) {
          adjusted = Math.min(adjusted, b.top - 1);
        }
      }
      // Never slice a single line of text across two pages
      for (const t of bodyTexts) {
        const tBottom = t.y + t.h;
        if (t.y > cursor + 6 && t.y < adjusted && tBottom > adjusted) {
          adjusted = Math.min(adjusted, t.y - 1.5);
        }
      }
      if (adjusted > cursor + usableHeightPx * 0.25) {
        endPx = adjusted;
      }
    }

    if (endPx <= cursor + 1) break;
    pages.push({ startPx: cursor, endPx, topOffsetPx });
    cursor = endPx;
  }

  if (pages.length === 0) {
    pages.push({ startPx: 0, endPx: Math.max(bodyBottomPx, 100), topOffsetPx: 0 });
  }
  return pages;
}

async function renderIframeToSelectableVectorPdf(
  iframeDoc: Document,
  iframeWin: Window,
  captureWidthPx: number,
  effectiveOrientation: 'portrait' | 'landscape',
  fitToOnePageIfClose: boolean,
  title: string
): Promise<{ pdf: jsPDF; totalPages: number } | null> {
  const scene = extractSceneFromIframe(iframeDoc, iframeWin);
  if (scene.texts.length === 0 && scene.images.length === 0) return null;
  if (scene.hasUnsupportedComplexGraphic) return null;

  const pageWidthMm = effectiveOrientation === 'landscape' ? 297 : 210;
  const pageHeightMm = effectiveOrientation === 'landscape' ? 210 : 297;
  let pxToMm = pageWidthMm / captureWidthPx;
  let offsetXMm = 0;

  const hasFooter =
    scene.footerTop !== null &&
    scene.footerBottom !== null &&
    scene.footerBottom > scene.footerTop;
  const footerHeightPx = hasFooter ? (scene.footerBottom! - scene.footerTop!) : 0;
  const minFooterGapPx = 10;
  const bottomMarginMm = 8;
  const contTopMarginMm = 11;
  const contBottomMarginMm = 9.5;

  let bodyBottomPx = 0;
  for (const t of scene.texts) if (!t.isFooter) bodyBottomPx = Math.max(bodyBottomPx, t.y + t.h);
  for (const r of scene.rects) if (!r.isFooter) bodyBottomPx = Math.max(bodyBottomPx, r.y + r.h);
  for (const l of scene.lines) if (!l.isFooter) bodyBottomPx = Math.max(bodyBottomPx, Math.max(l.y1, l.y2) + l.widthPx);
  for (const im of scene.images) if (!im.isFooter) bodyBottomPx = Math.max(bodyBottomPx, im.y + im.h);

  const totalNaturalHeightPx = hasFooter
    ? Math.max(scene.footerBottom!, bodyBottomPx + minFooterGapPx + footerHeightPx)
    : bodyBottomPx;
  const totalNaturalHeightMm = totalNaturalHeightPx * pxToMm;
  const hasForcedBreaks = scene.forcedBreaks.some(fb => fb > 24 && fb < bodyBottomPx - 12);

  const maxSinglePageHeightMm = pageHeightMm - bottomMarginMm;
  const fitsSinglePageNaturally = !hasForcedBreaks && totalNaturalHeightMm <= maxSinglePageHeightMm;
  const fitsSinglePageScaled =
    !hasForcedBreaks &&
    fitToOnePageIfClose &&
    totalNaturalHeightMm > maxSinglePageHeightMm &&
    totalNaturalHeightMm <= pageHeightMm * 1.32;

  if (fitsSinglePageScaled) {
    pxToMm = (pageHeightMm - bottomMarginMm - 2) / totalNaturalHeightPx;
    offsetXMm = Math.max(0, (pageWidthMm - captureWidthPx * pxToMm) / 2);
  }

  const unicodeFontBase64 = scene.hasUnicode ? await loadUnicodePdfFontBase64() : null;
  const pdf = new jsPDF({
    orientation: effectiveOrientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
    putOnlyUsedFonts: true
  });
  pdf.setDocumentProperties({ title: String(title || 'Document') });
  const hasUnicodeFont = registerUnicodeFont(pdf, unicodeFontBase64);

  const pageHeightPx = pageHeightMm / pxToMm;
  const bottomMarginPx = bottomMarginMm / pxToMm;
  const contTopMarginPx = contTopMarginMm / pxToMm;
  const contBottomMarginPx = contBottomMarginMm / pxToMm;
  const effectiveContBottomMarginPx = hasFooter
    ? Math.min(pageHeightPx * 0.28, Math.max(contBottomMarginPx, bottomMarginPx + footerHeightPx + minFooterGapPx))
    : contBottomMarginPx;

  const pageSlices =
    fitsSinglePageNaturally || fitsSinglePageScaled
      ? [{ startPx: 0, endPx: Math.max(bodyBottomPx + 4, 100), topOffsetPx: 0 }]
      : computeContentPages(
          bodyBottomPx,
          pageHeightPx,
          contTopMarginPx,
          effectiveContBottomMarginPx,
          scene.blocks,
          scene.texts,
          scene.forcedBreaks
        );

  const bodyTexts = scene.texts.filter(t => !t.isFooter);
  const bodyImages = scene.images.filter(im => !im.isFooter);
  const bodyRects = scene.rects.filter(r => !r.isFooter);
  const bodyLines = scene.lines.filter(l => !l.isFooter);

  // Drop empty trailing slices (no trailing blank pages)
  const sliceHasContent = (s: { startPx: number; endPx: number }) => {
    const hasT = bodyTexts.some(t => {
      const mid = t.y + t.h / 2;
      return mid >= s.startPx && mid < s.endPx;
    });
    if (hasT) return true;
    const hasI = bodyImages.some(im => {
      const mid = im.y + im.h / 2;
      return mid >= s.startPx && mid < s.endPx;
    });
    return hasI;
  };
  while (pageSlices.length > 1 && !sliceHasContent(pageSlices[pageSlices.length - 1])) {
    pageSlices.pop();
  }

  const glyphCache = new Map<string, ReturnType<typeof renderShapedTextGlyphImage>>();
  let lastPageRenderedBottomPx = 0;

  pageSlices.forEach((slice, pageIdx) => {
    if (pageIdx > 0) pdf.addPage();
    const yShiftPx = slice.topOffsetPx - slice.startPx;
    let renderedBottomPx = slice.topOffsetPx;

    // 1. Background rectangles
    for (const r of bodyRects) {
      if (r.y + r.h <= slice.startPx || r.y >= slice.endPx) continue;
      const clippedTop = Math.max(r.y, slice.startPx);
      const clippedBottom = Math.min(r.y + r.h, slice.endPx);
      const h = clippedBottom - clippedTop;
      if (h <= 0.2) continue;
      pdf.setFillColor(r.color.r, r.color.g, r.color.b);
      if (r.radius > 0.5 && clippedTop === r.y && clippedBottom === r.y + r.h) {
        const radMm = r.radius * pxToMm;
        pdf.roundedRect(offsetXMm + r.x * pxToMm, (clippedTop + yShiftPx) * pxToMm, r.w * pxToMm, h * pxToMm, radMm, radMm, 'F');
      } else {
        pdf.rect(offsetXMm + r.x * pxToMm, (clippedTop + yShiftPx) * pxToMm, r.w * pxToMm, h * pxToMm, 'F');
      }
      renderedBottomPx = Math.max(renderedBottomPx, clippedBottom + yShiftPx);
    }

    // 2. Crisp vector borders/lines
    for (const l of bodyLines) {
      const lTop = Math.min(l.y1, l.y2);
      const lBottom = Math.max(l.y1, l.y2);
      if (l.orientation === 'h') {
        if (lTop < slice.startPx - 0.5 || lTop > slice.endPx + 0.5) continue;
        drawPdfLineItem(pdf, l, pxToMm, offsetXMm, yShiftPx);
        renderedBottomPx = Math.max(renderedBottomPx, lTop + l.widthPx + yShiftPx);
      } else {
        if (lBottom <= slice.startPx || lTop >= slice.endPx) continue;
        const cTop = Math.max(lTop, slice.startPx);
        const cBottom = Math.min(lBottom, slice.endPx);
        if (cBottom - cTop < 0.3) continue;
        drawPdfLineItem(pdf, { ...l, y1: cTop, y2: cBottom }, pxToMm, offsetXMm, yShiftPx);
        renderedBottomPx = Math.max(renderedBottomPx, cBottom + yShiftPx);
      }
    }

    // 3. Images
    for (const im of bodyImages) {
      const mid = im.y + im.h / 2;
      if (mid < slice.startPx || mid >= slice.endPx) continue;
      try {
        pdf.addImage(
          im.dataUrl,
          im.format,
          offsetXMm + im.x * pxToMm,
          (im.y + yShiftPx) * pxToMm,
          im.w * pxToMm,
          im.h * pxToMm,
          undefined,
          'FAST'
        );
        renderedBottomPx = Math.max(renderedBottomPx, im.y + im.h + yShiftPx);
      } catch {
        // skip unreadable image
      }
    }

    // 4. Selectable text
    for (const t of bodyTexts) {
      const mid = t.y + t.h / 2;
      if (mid < slice.startPx || mid >= slice.endPx) continue;
      drawPdfTextItem(pdf, iframeDoc, t, pxToMm, offsetXMm, yShiftPx, hasUnicodeFont, glyphCache);
      renderedBottomPx = Math.max(renderedBottomPx, t.y + t.h + yShiftPx);
    }

    if (pageIdx === pageSlices.length - 1) {
      lastPageRenderedBottomPx = renderedBottomPx;
    }
  });

  // 5. Render pinned bottom footer at the very bottom of the final page (never overlapping content)
  let totalPages = pageSlices.length;
  if (hasFooter) {
    const pinnedFooterTopPx = pageHeightPx - bottomMarginPx - footerHeightPx;
    let footerShiftPx = pinnedFooterTopPx - scene.footerTop!;
    if (pinnedFooterTopPx < lastPageRenderedBottomPx + minFooterGapPx) {
      // If only slightly shy, place right under content with safe clearance inside bottom edge
      const tightTopPx = lastPageRenderedBottomPx + 5;
      if (tightTopPx + footerHeightPx <= pageHeightPx - 1.5 / pxToMm) {
        footerShiftPx = tightTopPx - scene.footerTop!;
      } else {
        // No room left on last page: put footer cleanly at bottom of a new page
        pdf.addPage();
        totalPages += 1;
        footerShiftPx = pinnedFooterTopPx - scene.footerTop!;
      }
    }

    for (const r of scene.rects) {
      if (!r.isFooter) continue;
      pdf.setFillColor(r.color.r, r.color.g, r.color.b);
      pdf.rect(offsetXMm + r.x * pxToMm, (r.y + footerShiftPx) * pxToMm, r.w * pxToMm, r.h * pxToMm, 'F');
    }
    for (const l of scene.lines) {
      if (!l.isFooter) continue;
      drawPdfLineItem(pdf, l, pxToMm, offsetXMm, footerShiftPx);
    }
    for (const im of scene.images) {
      if (!im.isFooter) continue;
      try {
        pdf.addImage(
          im.dataUrl,
          im.format,
          offsetXMm + im.x * pxToMm,
          (im.y + footerShiftPx) * pxToMm,
          im.w * pxToMm,
          im.h * pxToMm,
          undefined,
          'FAST'
        );
      } catch {
        // ignore
      }
    }
    for (const t of scene.texts) {
      if (!t.isFooter) continue;
      drawPdfTextItem(pdf, iframeDoc, t, pxToMm, offsetXMm, footerShiftPx, hasUnicodeFont, glyphCache);
    }
  }

  return { pdf, totalPages: Math.max(1, totalPages) };
}

function canvasSliceHasInk(source: HTMLCanvasElement, startY: number, sliceHeight: number): boolean {
  const sy = Math.max(0, Math.floor(startY));
  const sh = Math.min(source.height - sy, Math.ceil(sliceHeight));
  if (sh <= 2 || source.width <= 0) return false;
  const ctx = source.getContext('2d');
  if (!ctx) return true;
  try {
    const { data } = ctx.getImageData(0, sy, source.width, sh);
    const stepX = 6;
    const stepY = 4;
    let inkPixels = 0;
    for (let y = 0; y < sh; y += stepY) {
      const rowOffset = y * source.width * 4;
      for (let x = 0; x < source.width; x += stepX) {
        const idx = rowOffset + x * 4;
        if (data[idx + 3] > 20 && (data[idx] < 245 || data[idx + 1] < 245 || data[idx + 2] < 245)) {
          inkPixels += 1;
          if (inkPixels >= 8) return true;
        }
      }
    }
    return false;
  } catch {
    return true;
  }
}

/**
 * Master PDF Export Engine:
 * Takes complete HTML content or DOM element, renders in standard A4 portrait or landscape,
 * and saves as an offline professional PDF.
 */
export async function printToPDF(options: PrintToPdfOptions): Promise<void> {
  const {
    title,
    subtitle,
    fileName = `${title.toLowerCase().replace(/[\s&/]+/g, '_')}_${new Date().toISOString().split('T')[0]}`,
    htmlContent,
    elementId,
    element,
    settings = {},
    company,
    orientation,
    fitToOnePageIfClose = false,
    onStart,
    onSuccess,
    onError
  } = options;

  const effectiveOrientation: 'portrait' | 'landscape' =
    orientation ||
    (htmlContent && /@page[\s\S]*?size\s*:[^;}]*landscape/i.test(htmlContent)
      ? 'landscape'
      : 'portrait');

  const safeBaseName = String(fileName).replace(/[\\/:*?"<>|]+/g, '_').replace(/\.pdf$/i, '');
  const cleanFileName = `${safeBaseName || 'report'}.pdf`;
  const toast = showPdfToast(`Generating ${title} PDF...`);
  if (onStart) onStart();

  let iframe: HTMLIFrameElement | null = null;

  try {
    let finalHtml = '';

    if (htmlContent) {
      finalHtml = ensurePrintFontsInHtml(htmlContent);
    } else {
      let targetElement: HTMLElement | null = element || null;
      if (!targetElement && elementId) {
        targetElement = document.getElementById(elementId);
      }

      if (!targetElement) {
        throw new Error(`Target element ${elementId || ''} not found for PDF generation.`);
      }

      // Clone element and clean up non-printable elements
      const clone = targetElement.cloneNode(true) as HTMLElement;

      // Remove buttons, inputs, icons, dropdowns, and interactive controls
      const removeSelectors = [
        'button',
        'input',
        'select',
        'textarea',
        '[data-non-printable]',
        '.no-print',
        '.non-printable',
        '[title="Actions"]',
        '[title*="Right-click"]',
        '[id$="-btn"]'
      ];
      removeSelectors.forEach(selector => {
        clone.querySelectorAll(selector).forEach(el => el.remove());
      });
      clone.querySelectorAll('[class]').forEach(el => {
        if (el.classList.contains('print:hidden')) el.remove();
      });

      const isLayout2 = settings?.reportLayout === 'Layout 2';
      const fontStack = isLayout2
        ? "'Inter', 'Hind Siliguri', 'Noto Sans Bengali', Arial, Helvetica, sans-serif"
        : "'JetBrains Mono', 'Hind Siliguri', 'Noto Sans Bengali', Courier, monospace";

      // Wrap inside formal company report template
      finalHtml = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8" />
            <title>${escapeHtml(title)}</title>
            ${PRINT_FONTS_LINK_TAG}
            <style>
              * { box-sizing: border-box; }
              @page {
                size: A4 ${effectiveOrientation};
                margin: 12mm 10mm;
              }
              body {
                font-family: ${fontStack};
                color: #000000;
                background-color: #ffffff;
                margin: 0;
                padding: 28px 24px 20px 24px;
                font-size: 10px;
                line-height: 1.4;
              }
              table {
                width: 100%;
                border-collapse: collapse;
                margin-bottom: 12px;
                border: 0.75px solid #111827;
              }
              thead { display: table-header-group; }
              tfoot { display: table-row-group; }
              tr { page-break-inside: avoid; break-inside: avoid; }
              th, td {
                border: 0.5px solid ${isLayout2 ? '#64748b' : '#94a3b8'};
                padding: 4.5px 7px;
                font-size: 9px;
                vertical-align: middle !important;
              }
              th {
                border: 0.75px solid #111827;
                background-color: ${isLayout2 ? '#f8fafc' : '#f3f4f6'};
                font-weight: 700;
                text-transform: uppercase;
                font-size: 8.5px;
                color: #000000;
              }
              .text-right { text-align: right; font-variant-numeric: tabular-nums; }
              .text-center { text-align: center; }
              .font-bold { font-weight: 700; }
              .grand-total, .grand-total td {
                border-top: 1px solid #000000;
                border-bottom: 2.25px double #000000;
                font-weight: 800;
                background-color: #f9fafb;
              }
            </style>
          </head>
          <body>
            ${getPdfHeaderHtml(settings, title, subtitle, company)}
            <div class="report-body">
              ${clone.innerHTML}
            </div>
            ${getPdfSignaturesHtml(settings)}
            ${getPdfFooterHtml(settings, company)}
          </body>
        </html>
      `;
    }

    const targetWidthPx = effectiveOrientation === 'landscape' ? 1123 : 794;
    const a4HeightPx = effectiveOrientation === 'landscape' ? 794 : 1123;

    // Direct high-fidelity iframe + html2canvas + jsPDF engine
    iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-9999px';
    iframe.style.top = '0';
    iframe.style.width = `${targetWidthPx}px`;
    iframe.style.height = `${a4HeightPx}px`;
    iframe.style.border = 'none';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.zIndex = '-999';
    document.body.appendChild(iframe);

    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!iframeDoc) throw new Error('Could not access iframe document');

    iframeDoc.open();
    iframeDoc.write(finalHtml);
    iframeDoc.close();

    // Neutralize viewport/print min-heights so short documents (including vouchers) flow naturally with zero artificial blank voids or trailing blank pages.
    const isVoucherDoc = Boolean(iframeDoc.querySelector('.voucher-doc'));
    const resetStyle = iframeDoc.createElement('style');
    resetStyle.setAttribute('data-pdf-capture-reset', 'true');
    const voucherMinHeightPx = effectiveOrientation === 'landscape' ? 726 : 1044;
    resetStyle.textContent = isVoucherDoc
      ? `
        html, body {
          width: ${targetWidthPx}px !important;
          max-width: ${targetWidthPx}px !important;
          margin: 0 !important;
          box-sizing: border-box !important;
          height: auto !important;
          min-height: 0 !important;
          overflow-x: hidden !important;
        }
        .voucher-doc {
          width: 100% !important;
          max-width: 100% !important;
          height: auto !important;
          min-height: ${voucherMinHeightPx}px !important;
          max-height: none !important;
          overflow-x: hidden !important;
          display: flex !important;
          flex-direction: column !important;
        }
        tfoot { display: table-row-group !important; }
      `
      : `
        html, body { height: auto !important; min-height: 0 !important; overflow-x: visible !important; }
        .print-layout-wrapper, .voucher-doc, .report-doc, .ledger-doc { height: auto !important; min-height: 0 !important; }
        tfoot { display: table-row-group !important; }
      `;
    (iframeDoc.head || iframeDoc.documentElement).appendChild(resetStyle);

    // Wait briefly for fonts and images inside iframe with bounded timeout
    const waitForImages = Promise.all(
      Array.from(iframeDoc.getElementsByTagName('img')).map(img =>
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
      )
    );
    const waitForFonts = iframeDoc.fonts?.ready
      ? iframeDoc.fonts.ready.catch(() => undefined)
      : Promise.resolve();
    await Promise.race([
      Promise.all([waitForFonts, waitForImages]),
      new Promise<void>(resolve => setTimeout(resolve, 1800))
    ]);
    await new Promise<void>(resolve => setTimeout(resolve, 120));

    // If a non-voucher template relies purely on @page margins (padding: 0 on screen), apply clean A4 screen padding.
    // Voucher templates define exact 8mm margins and must never be overwritten.
    if (!isVoucherDoc) {
      const computedBodyStyle = iframe.contentWindow?.getComputedStyle(iframeDoc.body);
      if (computedBodyStyle) {
        const padTop = parseFloat(computedBodyStyle.paddingTop) || 0;
        const padLeft = parseFloat(computedBodyStyle.paddingLeft) || 0;
        if (padTop < 22 || padLeft < 14) {
          iframeDoc.body.style.padding = `${Math.max(padTop, 32)}px ${Math.max(parseFloat(computedBodyStyle.paddingRight) || 0, 26)}px ${Math.max(parseFloat(computedBodyStyle.paddingBottom) || 0, 22)}px ${Math.max(padLeft, 26)}px`;
        }
      }
    }

    // Measure exact rendered dimensions so nothing clips horizontally or shrinks/double-scales
    iframe.style.width = `${targetWidthPx}px`;
    iframe.style.height = '1px';
    let captureWidth = targetWidthPx;
    if (!isVoucherDoc) {
      const rawScrollWidth = Math.max(
        targetWidthPx,
        Math.ceil(iframeDoc.body.scrollWidth || targetWidthPx),
        Math.ceil(iframeDoc.documentElement?.scrollWidth || targetWidthPx)
      );
      captureWidth = rawScrollWidth > targetWidthPx ? rawScrollWidth + 6 : targetWidthPx;
      if (captureWidth > targetWidthPx) {
        iframe.style.width = `${captureWidth}px`;
      }
    }
    const contentHeight = Math.max(
      100,
      Math.ceil(
        Math.max(
          iframeDoc.body.scrollHeight || 0,
          iframeDoc.body.offsetHeight || 0,
          iframeDoc.body.getBoundingClientRect?.().height || 0,
          iframeDoc.documentElement?.scrollHeight || 0
        )
      )
    );
    iframe.style.height = `${contentHeight}px`;
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

    const pageWidth = effectiveOrientation === 'landscape' ? 297 : 210;
    const pageHeight = effectiveOrientation === 'landscape' ? 210 : 297;

    // Primary path: Selectable-text hybrid vector DOM-to-PDF renderer (crisp text & borders, Unicode/Bangla/৳ safe)
    let pdf: jsPDF | null = null;
    let totalPages = 1;
    try {
      const iframeWin = iframe.contentWindow;
      if (iframeWin) {
        const vectorResult = await renderIframeToSelectableVectorPdf(
          iframeDoc,
          iframeWin,
          captureWidth,
          effectiveOrientation,
          fitToOnePageIfClose,
          title
        );
        if (vectorResult) {
          pdf = vectorResult.pdf;
          totalPages = vectorResult.totalPages;
        }
      }
    } catch (vectorErr) {
      console.warn('Vector PDF renderer failed, falling back to raster capture:', vectorErr);
      pdf = null;
    }

    // Fallback path: html2canvas raster capture + invisible selectable text overlay
    if (!pdf) {
      const html2canvasModule: any = await import('html2canvas');
      const html2canvas = html2canvasModule.default || html2canvasModule;

      const canvas = await html2canvas(iframeDoc.body, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        width: captureWidth,
        height: contentHeight,
        windowWidth: captureWidth,
        windowHeight: contentHeight,
        x: 0,
        y: 0,
        scrollX: 0,
        scrollY: 0
      });

      pdf = new jsPDF({
        orientation: effectiveOrientation,
        unit: 'mm',
        format: 'a4',
        compress: true
      });
      const pxPerMm = canvas.width / pageWidth;
      const pageSliceHeightPx = Math.floor(pageHeight * pxPerMm);

      const slices: Array<{ sy: number; sh: number }> = [];
      const singlePageOverflowRatio = pageSliceHeightPx > 0 ? canvas.height / pageSliceHeightPx : 1;
      const fitsOnSinglePage =
        canvas.height <= pageSliceHeightPx ||
        (fitToOnePageIfClose && singlePageOverflowRatio <= 1.32);

      if (fitsOnSinglePage) {
        slices.push({ sy: 0, sh: canvas.height });
      } else {
        for (let sy = 0; sy < canvas.height; sy += pageSliceHeightPx) {
          const sh = Math.min(pageSliceHeightPx, canvas.height - sy);
          if (sy === 0 || (sh > 3 * pxPerMm && canvasSliceHasInk(canvas, sy, sh))) {
            slices.push({ sy, sh });
          }
        }
        while (slices.length > 1) {
          const last = slices[slices.length - 1];
          if (!canvasSliceHasInk(canvas, last.sy, last.sh)) {
            slices.pop();
          } else {
            break;
          }
        }
      }

      totalPages = Math.max(1, slices.length);
      const pageCanvas = document.createElement('canvas');
      const pageCtx = pageCanvas.getContext('2d');
      let fallbackTexts: PdfTextPrim[] = [];
      if (iframe.contentWindow) {
        try {
          fallbackTexts = extractSceneFromIframe(iframeDoc, iframe.contentWindow).texts;
        } catch {
          fallbackTexts = [];
        }
      }
      const hasFallbackUnicode = fallbackTexts.some(t => !t.isWinAnsi);
      const fallbackUnicodeFont = hasFallbackUnicode
        ? registerUnicodeFont(pdf, await loadUnicodePdfFontBase64())
        : false;
      const canvasScale = canvas.width / captureWidth;

      slices.forEach((slice, index) => {
        if (index > 0) pdf!.addPage();
        let domPxToMm = pageWidth / captureWidth;
        let imgOffsetX = 0;
        let domStartY = slice.sy / canvasScale;
        let domEndY = (slice.sy + slice.sh) / canvasScale;

        if (slices.length === 1) {
          const imgData = canvas.toDataURL('image/jpeg', 0.96);
          const naturalHeightMm = canvas.height / pxPerMm;
          if (naturalHeightMm > pageHeight) {
            const drawHeight = pageHeight;
            const drawWidth = (canvas.width / canvas.height) * pageHeight;
            imgOffsetX = Math.max(0, (pageWidth - drawWidth) / 2);
            domPxToMm = drawWidth / captureWidth;
            pdf!.addImage(imgData, 'JPEG', imgOffsetX, 0, drawWidth, drawHeight);
          } else {
            pdf!.addImage(imgData, 'JPEG', 0, 0, pageWidth, naturalHeightMm);
          }
        } else if (!pageCtx) {
          const imgData = canvas.toDataURL('image/jpeg', 0.96);
          pdf!.addImage(imgData, 'JPEG', 0, -(slice.sy / pxPerMm), pageWidth, canvas.height / pxPerMm);
        } else {
          const sliceHeightMm = slice.sh / pxPerMm;
          pageCanvas.width = canvas.width;
          pageCanvas.height = slice.sh;
          pageCtx.fillStyle = '#ffffff';
          pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          pageCtx.drawImage(canvas, 0, slice.sy, canvas.width, slice.sh, 0, 0, canvas.width, slice.sh);
          const sliceData = pageCanvas.toDataURL('image/jpeg', 0.96);
          pdf!.addImage(sliceData, 'JPEG', 0, 0, pageWidth, sliceHeightMm);
        }

        // Invisible text layer so even fallback raster PDFs remain selectable/searchable
        for (const t of fallbackTexts) {
          const mid = t.y + t.h / 2;
          if (mid < domStartY || mid >= domEndY) continue;
          const pt = Math.max(4, t.fontSizePx * domPxToMm * (72 / 25.4));
          const by = (t.y - domStartY + t.h * 0.78) * domPxToMm;
          const ax =
            t.align === 'right'
              ? imgOffsetX + (t.x + t.w) * domPxToMm
              : t.align === 'center'
                ? imgOffsetX + (t.x + t.w / 2) * domPxToMm
                : imgOffsetX + t.x * domPxToMm;
          try {
            if (!t.isWinAnsi && fallbackUnicodeFont) {
              pdf!.setFont(UNICODE_FONT_FAMILY, 'normal');
              pdf!.setFontSize(pt);
              pdf!.text(t.text, ax, by, { align: t.align, renderingMode: 'invisible' });
            } else {
              const safeTxt = t.isWinAnsi ? t.text : toAsciiFallbackText(t.text);
              if (safeTxt) {
                pdf!.setFont(t.fontFamily, t.fontStyle);
                pdf!.setFontSize(pt);
                pdf!.text(safeTxt, ax, by, { align: t.align, renderingMode: 'invisible' });
              }
            }
          } catch {
            // ignore invisible overlay error
          }
        }
      });
    }

    for (let p = 1; p <= totalPages; p++) {
      pdf.setPage(p);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(75, 85, 99);
      pdf.text(`Page ${p} of ${totalPages}`, pageWidth - 8, 6.8, { align: 'right', renderingMode: 'fill' });
    }

    pdf.save(cleanFileName);

    toast.success(`${title} saved as PDF!`);
    if (onSuccess) onSuccess();
  } catch (err: any) {
    console.error('Print to PDF error:', err);
    toast.error('Failed to save PDF');
    if (onError) onError(err);
  } finally {
    if (iframe && iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

/**
 * 1. Balance Sheet: Professional Two-Column Financial Statement PDF
 */
export async function printBalanceSheetToPDF(
  data: {
    liabilityGroups: any[];
    assetGroups: any[];
    totalLiabilities: number;
    totalAssets: number;
    openingBalanceDiff?: number;
    asOnDate: string;
  },
  settings: any = {},
  company?: any
): Promise<void> {
  const { liabilityGroups, assetGroups, openingBalanceDiff = 0, asOnDate } = data;
  const formattedAsOn = formatStatementDate(asOnDate, settings?.dateFormat);
  const contentHtml = buildBalanceSheetPrintHtml({
    liabilityGroups,
    assetGroups,
    openingBalanceDiff,
    asOnDate,
    settings,
    company
  });

  return printToPDF({
    title: 'Balance Sheet',
    subtitle: `As on ${formattedAsOn}`,
    fileName: `Balance_Sheet_${asOnDate}`,
    htmlContent: contentHtml,
    orientation: 'portrait',
    fitToOnePageIfClose: true,
    settings,
    company
  });
}

/**
 * 2. Profit & Loss: Professional Trading & P&L Statement PDF
 */
export async function printProfitAndLossToPDF(
  data: {
    tradingData: any;
    plData: any;
    startDate: string;
    endDate: string;
  },
  settings: any = {},
  company?: any
): Promise<void> {
  const { tradingData, plData, startDate, endDate } = data;
  const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(startDate, endDate);
  const subtitle = `Period: ${formatStatementDate(effectiveStart, settings?.dateFormat)} to ${formatStatementDate(effectiveEnd, settings?.dateFormat)}`;
  const contentHtml = buildProfitAndLossPrintHtml({
    tradingData,
    plData,
    startDate,
    endDate,
    settings,
    company
  });

  return printToPDF({
    title: 'Profit & Loss Account',
    subtitle,
    fileName: `Profit_And_Loss_${effectiveStart}_to_${effectiveEnd}`,
    htmlContent: contentHtml,
    orientation: 'portrait',
    fitToOnePageIfClose: true,
    settings,
    company
  });
}

/**
 * 3. Daybook: Professional Daily Journal / Transaction Statement PDF
 */
export async function printDaybookToPDF(
  vouchers: any[],
  settings: any = {},
  startDate: string,
  endDate: string,
  getLedgerNameFn?: (v: any) => string,
  company?: any
): Promise<void> {
  const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(startDate, endDate);
  const subtitle = `Period: ${formatStatementDate(effectiveStart, settings?.dateFormat)} to ${formatStatementDate(effectiveEnd, settings?.dateFormat)}`;
  const contentHtml = buildDaybookPrintHtml({
    vouchers,
    startDate,
    endDate,
    settings,
    company,
    config: { showNarration: true },
    getLedgerNameFn
  });

  return printToPDF({
    title: 'Daybook',
    subtitle,
    fileName: `Daybook_${effectiveStart}_to_${effectiveEnd}`,
    htmlContent: contentHtml,
    orientation: 'portrait',
    fitToOnePageIfClose: true,
    settings,
    company
  });
}

/**
 * 4. Voucher: Professional Offline Invoice / Voucher PDF
 * Uses the exact same unified HTML renderer as printVoucher so Print and PDF match 1-to-1.
 */
export async function printVoucherToPDF(
  voucher: any,
  settings: any = {},
  company?: any,
  lookups?: VoucherExportLookups,
  customFileName?: string
): Promise<void> {
  if (!voucher) return;
  const vType = String(voucher?.v_type || voucher?.type || 'Voucher').trim() || 'Voucher';
  const vNoDisplay = String(voucher?.v_no || voucher?.reference_no || voucher?.ref_no || '—').trim() || '—';
  const safeFileId =
    String(
      voucher?.v_no ||
        voucher?.reference_no ||
        voucher?.ref_no ||
        voucher?.serial_no ||
        voucher?.auto_serial_no ||
        voucher?.id ||
        'Draft'
    )
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Draft';
  const resolvedFileName = customFileName
    ? String(customFileName).replace(/\.pdf$/i, '')
    : `Voucher_${vType.replace(/\s+/g, '_')}_${safeFileId}`;
  const htmlContent = buildVoucherPrintHtml(voucher, settings, company, lookups);

  return printToPDF({
    title: `${vType} Voucher`,
    subtitle: `No: ${vNoDisplay}`,
    fileName: resolvedFileName,
    htmlContent,
    orientation: 'portrait',
    fitToOnePageIfClose: true,
    settings,
    company
  });
}

/**
 * 5. Ledger Statement: Professional Account Statement PDF
 */
export async function printLedgerStatementToPDF(
  ledger: any,
  entries: any[],
  settings: any = {},
  startDate: string,
  endDate: string,
  company?: any
): Promise<void> {
  const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(startDate, endDate);
  const formattedFrom = formatStatementDate(effectiveStart, settings?.dateFormat);
  const formattedTo = formatStatementDate(effectiveEnd, settings?.dateFormat);
  const subtitle = `Period: ${formattedFrom} to ${formattedTo}`;
  const openingBalance = Number(ledger?.opening_balance || 0);
  const currRaw = resolveReportCurrency(settings, company);
  const curr = escapeHtml(currRaw);
  const isLayout2 = settings?.reportLayout === 'Layout 2';
  const fontStack = isLayout2
    ? "'Inter', 'Hind Siliguri', 'Noto Sans Bengali', Arial, Helvetica, sans-serif"
    : "'JetBrains Mono', 'Hind Siliguri', 'Noto Sans Bengali', Courier, monospace";
  let runningBal = openingBalance;

  let totalDebit = 0;
  let totalCredit = 0;
  const safeEntries = Array.isArray(entries) ? entries : [];

  const rows = safeEntries.length > 0
    ? safeEntries.map(e => {
        const dr = Number(e.debit || 0);
        const cr = Number(e.credit || 0);
        totalDebit += dr;
        totalCredit += cr;
        runningBal += (dr - cr);
        const vNo = formatVoucherNo(e.vouchers?.v_no || e.vouchers?.ref_no || e.vouchers?.reference_no);

        return `
          <tr>
            <td>${escapeHtml(formatStatementDate(e.vouchers?.v_date || e.v_date || e.date, settings?.dateFormat))}</td>
            <td>
              <strong>${escapeHtml(e.particulars || '')}</strong>
              ${e.narration ? `<div style="font-size: 8px; color: #4b5563; font-style: italic; margin-top: 1px;">(${escapeHtml(e.narration)})</div>` : ''}
            </td>
            <td style="text-transform: uppercase;">${escapeHtml(e.vouchers?.v_type || e.v_type || '')}</td>
            <td>${escapeHtml(vNo === '-' ? '—' : vNo)}</td>
            <td class="num-cell">${dr > 0.004 ? formatBdAmount(dr) : ''}</td>
            <td class="num-cell">${cr > 0.004 ? formatBdAmount(cr) : ''}</td>
            <td class="num-cell" style="font-weight: 700;">${escapeHtml(formatDrCrAmount(runningBal))}</td>
          </tr>
        `;
      }).join('')
    : `<tr><td colspan="7" style="text-align: center; color: #64748b; padding: 12px;">No transactions recorded in the selected period</td></tr>`;

  const ledgerTitle = String(ledger?.name || 'Ledger').trim() || 'Ledger';
  const contentHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Ledger Statement: ${escapeHtml(ledgerTitle)}</title>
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
          body { font-family: ${fontStack}; color: #000; background: #fff; padding: 28px 24px 20px 24px; margin: 0; font-size: 10px; line-height: 1.4; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 12px; border: 0.75px solid #111827; }
          thead { display: table-header-group; }
          tfoot { display: table-row-group; }
          tr { page-break-inside: avoid; break-inside: avoid; }
          th, td { border: 0.5px solid ${isLayout2 ? '#64748b' : '#94a3b8'}; padding: 4.5px 7px; font-size: 9px; vertical-align: middle !important; }
          th { border: 0.75px solid #111827; background-color: ${isLayout2 ? '#f8fafc' : '#f3f4f6'}; text-transform: uppercase; font-weight: 700; font-size: 8.5px; color: #000; }
          td.num-cell { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
        </style>
      </head>
      <body>
        <div class="report-doc">
          <div class="report-main">
            ${getPdfHeaderHtml(settings, `LEDGER STATEMENT: ${ledgerTitle.toUpperCase()}`, subtitle, company)}
            <table>
              <thead>
                <tr>
                  <th style="width: 11%; text-align: left;">DATE</th>
                  <th style="width: 29%; text-align: left;">PARTICULARS</th>
                  <th style="width: 10%; text-align: left;">VCH TYPE</th>
                  <th style="width: 10%; text-align: left;">VCH NO</th>
                  <th style="width: 12%; text-align: right;">DEBIT (${curr})</th>
                  <th style="width: 12%; text-align: right;">CREDIT (${curr})</th>
                  <th style="width: 16%; text-align: right;">BALANCE (${curr})</th>
                </tr>
              </thead>
              <tbody>
                <tr style="background-color: #f8fafc; font-weight: 700;">
                  <td>${escapeHtml(formattedFrom)}</td>
                  <td colspan="5">Opening Balance</td>
                  <td class="num-cell">${escapeHtml(formatDrCrAmount(openingBalance))}</td>
                </tr>
                ${rows}
              </tbody>
              <tfoot>
                <tr style="font-weight: 800; border-top: 1px solid #000; background-color: #f9fafb;">
                  <td colspan="4" style="text-align: right; text-transform: uppercase;">PERIOD TOTALS:</td>
                  <td class="num-cell">${curr} ${formatBdAmount(totalDebit)}</td>
                  <td class="num-cell">${curr} ${formatBdAmount(totalCredit)}</td>
                  <td></td>
                </tr>
                <tr style="font-weight: 800; border-bottom: 2.25px double #000; background-color: #f3f4f6;">
                  <td colspan="4" style="text-align: right; text-transform: uppercase;">CLOSING BALANCE:</td>
                  <td colspan="3" class="num-cell">${curr} ${escapeHtml(formatDrCrAmount(runningBal))}</td>
                </tr>
              </tfoot>
            </table>
            ${getPdfSignaturesHtml(settings)}
          </div>
          ${getPdfFooterHtml(settings, company)}
        </div>
      </body>
    </html>
  `;

  return printToPDF({
    title: `Ledger Statement: ${ledgerTitle}`,
    subtitle,
    fileName: `Ledger_${sanitizeFileSegment(ledgerTitle, 'Statement')}_${effectiveStart}_to_${effectiveEnd}`,
    htmlContent: contentHtml,
    orientation: 'portrait',
    fitToOnePageIfClose: true,
    settings,
    company
  });
}

/**
 * 6. Trial Balance: Professional Trial Balance PDF
 */
export async function printTrialBalanceToPDF(
  ledgers: any[],
  settings: any = {},
  asOnDate?: string,
  options?: {
    viewFormat?: 'condensed' | 'detailed';
    groups?: any[];
    profitAndLoss?: any;
    diff?: any;
    grandTotalDebit?: number;
    grandTotalCredit?: number;
    startDate?: string;
    endDate?: string;
    company?: any;
  }
): Promise<void> {
  const viewFormat = options?.viewFormat || 'condensed';
  const result = buildTrialBalancePrintHtml({
    viewFormat,
    groups: options?.groups,
    ledgers,
    profitAndLoss: options?.profitAndLoss,
    diff: options?.diff,
    grandTotalDebit: options?.grandTotalDebit,
    grandTotalCredit: options?.grandTotalCredit,
    startDate: options?.startDate,
    endDate: options?.endDate,
    asOnDate,
    settings,
    company: options?.company
  });

  const endTag = options?.endDate || asOnDate || new Date().toISOString().split('T')[0];
  const fileSuffix = options?.startDate
    ? (() => {
        const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(options.startDate, endTag);
        return `${effectiveStart}_to_${effectiveEnd}`;
      })()
    : endTag;

  return printToPDF({
    title: `Trial Balance (${viewFormat === 'condensed' ? 'Condensed' : 'Detailed'})`,
    subtitle: result.subtitle,
    fileName: `Trial_Balance_${viewFormat}_${fileSuffix}`,
    htmlContent: result.html,
    orientation: result.orientation,
    fitToOnePageIfClose: true,
    settings,
    company: options?.company
  });
}

/**
 * 7. Universal Page PDF: Captures the active main content container of EVERY page in the application.
 */
export async function printCurrentPageToPDF(settings: any = {}, company?: any): Promise<void> {
  // Strategy: Find candidate report or main scrollable container
  const candidates = [
    '#balance-sheet-report',
    '#pl-report',
    '#daybook-report',
    '#ledger-statement-report',
    '#trial-balance-report',
    '#voucher-print-area',
    '#register-report',
    'main [data-report-container]',
    'main .overflow-y-auto',
    'main'
  ];

  let targetEl: HTMLElement | null = null;
  for (const selector of candidates) {
    const el = document.querySelector(selector) as HTMLElement;
    if (el && el.offsetHeight > 100) {
      targetEl = el;
      break;
    }
  }

  if (!targetEl) {
    targetEl = document.querySelector('main') as HTMLElement || document.body;
  }

  // Derive a neat page title from document or top header
  const titleEl = document.querySelector('header h2') || document.querySelector('h1') || document.querySelector('h2');
  const pageTitle = titleEl ? titleEl.textContent?.trim() || 'Report' : 'Financial Statement';

  return printToPDF({
    title: pageTitle,
    subtitle: `Generated on ${formatStatementDate(new Date(), settings?.dateFormat)}`,
    fileName: `${sanitizeFileSegment(pageTitle, 'Report')}_${new Date().toISOString().split('T')[0]}`,
    element: targetEl,
    fitToOnePageIfClose: true,
    settings,
    company
  });
}

export const pdfExportService = {
  printToPDF,
  printBalanceSheetToPDF,
  printProfitAndLossToPDF,
  printDaybookToPDF,
  printVoucherToPDF,
  printLedgerStatementToPDF,
  printTrialBalanceToPDF,
  printCurrentPageToPDF,
  getPdfHeaderHtml,
  getPdfSignaturesHtml,
  getPdfFooterHtml
};
