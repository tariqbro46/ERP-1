import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDate as formatReportDate } from './dateUtils';
import { pdfExportService, printToPDF } from './pdfExportService';
import { resolvePrintFooterText, type VoucherExportLookups } from './printUtils';
import {
  exportStructuredExcel,
  exportService,
  sanitizeSpreadsheetCell,
  shareReportViaEmail,
  type EmailReportOptions,
  type StructuredExcelOptions
} from '../services/exportService';
import {
  resolveCompanyLegalIdentity,
  sanitizeAssetUrl
} from '../constants/appIdentity';

export const exportToExcel = exportService.exportToExcel;
export {
  exportStructuredExcel,
  sanitizeSpreadsheetCell,
  shareReportViaEmail,
  type EmailReportOptions,
  type StructuredExcelOptions
};

export async function downloadHtmlAsPDF(htmlContent: string, fileName: string) {
  const cleanBase = String(fileName || 'document').replace(/\.pdf$/i, '').trim() || 'document';
  const titleMatch = String(htmlContent || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const derivedTitle = titleMatch
    ? titleMatch[1].replace(/<[^>]+>/g, '').trim()
    : cleanBase.replace(/_/g, ' ');
  const isLandscape = /@page[\s\S]*?size\s*:[^;}]*landscape/i.test(String(htmlContent || ''));

  return printToPDF({
    title: derivedTitle || 'Report',
    fileName: cleanBase,
    htmlContent: String(htmlContent || ''),
    orientation: isLandscape ? 'landscape' : 'portrait'
  });
}

export function exportToCSV(
  filename: string,
  title: string,
  data: any[],
  headers: string[],
  settings: any = {},
  company?: any
) {
  const csvRows: string[] = [];
  const legal = resolveCompanyLegalIdentity(settings, company);
  const escapeCsvText = (val: unknown) => `"${String(sanitizeSpreadsheetCell(val)).replace(/"/g, '""')}"`;

  // Header section
  if (legal.companyName) {
    csvRows.push(escapeCsvText(legal.companyName));
  }
  if (legal.companyAddress) {
    const addressLines = String(legal.companyAddress).split('\n');
    addressLines.forEach((line: string) => {
      if (line.trim()) csvRows.push(escapeCsvText(line));
    });
  }
  if (legal.vatBinTin) {
    csvRows.push(escapeCsvText(`VAT/BIN/TIN: ${legal.vatBinTin}`));
  }

  const contactInfo: string[] = [];
  if (settings?.showPrintPhone !== false && legal.printPhone) contactInfo.push(`Phone: ${legal.printPhone}`);
  if (settings?.showPrintEmail !== false && legal.printEmail) contactInfo.push(`Email: ${legal.printEmail}`);
  if (settings?.showPrintWebsite !== false && legal.printWebsite) contactInfo.push(`Web: ${legal.printWebsite}`);
  if (contactInfo.length > 0) csvRows.push(escapeCsvText(contactInfo.join(' | ')));

  if (settings?.showPrintHeader !== false && legal.printHeader) {
    csvRows.push(escapeCsvText(legal.printHeader));
  }

  csvRows.push('');
  csvRows.push(escapeCsvText(title.toUpperCase()));
  csvRows.push(escapeCsvText(`Date: ${formatReportDate(new Date().toISOString(), settings?.dateFormat)}`));
  csvRows.push('');

  // Table headers
  csvRows.push(headers.map(h => escapeCsvText(h)).join(','));

  // Data rows
  for (const row of data || []) {
    const values = headers.map(header => {
      const normalizedKey = header.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      const simpleKey = header.toLowerCase().replace(/ /g, '_');
      const val =
        row?.[header] !== undefined
          ? row[header]
          : row?.[simpleKey] !== undefined
            ? row[simpleKey]
            : row?.[normalizedKey] !== undefined
              ? row[normalizedKey]
              : '';
      return escapeCsvText(val);
    });
    csvRows.push(values.join(','));
  }

  // Footer section
  if (settings?.showPrintFooter !== false && settings?.printFooter) {
    csvRows.push('');
    csvRows.push(escapeCsvText(settings.printFooter));
  }

  const csvContent = `\uFEFF${csvRows.join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename.replace(/\.csv$/i, '')}.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportToPDF(
  filename: string,
  title: string,
  data?: any[],
  headers?: string[],
  settings: any = {},
  company?: any
) {
  if (!data || !headers) {
    return exportElementToPDF(filename, title, settings, company);
  }
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.width;
  
  // Set Courier font for the whole document to match the classic accounting look
  doc.setFont('courier');
  
  const safePdfText = (val: unknown) =>
    String(val ?? '')
      .replace(/\u09F3/g, 'TK')
      .replace(/[\u2014\u2013]/g, '-')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u00A0/g, ' ')
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');

  const legal = resolveCompanyLegalIdentity(settings, company);
  const safeLogo = sanitizeAssetUrl(legal.companyLogo || '');

  // Header
  let y = 26;
  
  // Add Logo if available
  if (safeLogo) {
    try {
      // We assume the logo is either a Base64 string or a valid URL
      // For PDF, Base64 is safer if it's already loaded
      doc.addImage(safeLogo, 'PNG', 14, 10, 20, 20, undefined, 'FAST');
    } catch (e) {
      console.error('Error adding logo to PDF:', e);
    }
  }

  if (settings.reportLayout === 'Layout 2') {
    doc.setFontSize(18);
    doc.setFont('courier', 'bold');
    const companyName = legal.companyName;
    if (companyName) {
      const nameWidth = doc.getTextWidth(companyName);
      doc.text(companyName, (pageWidth - nameWidth) / 2, 20);
    }
    
    doc.setFontSize(9);
    doc.setFont('courier', 'normal');
    let yPos = 26;
    if (legal.companyAddress) {
      const addrWidth = doc.getTextWidth(legal.companyAddress);
      doc.text(legal.companyAddress, (pageWidth - addrWidth) / 2, yPos);
      yPos += 4;
    }
    if (legal.printEmail) {
      const emailText = `E-Mail : ${legal.printEmail}`;
      const emailWidth = doc.getTextWidth(emailText);
      doc.text(emailText, (pageWidth - emailWidth) / 2, yPos);
      doc.line((pageWidth - emailWidth) / 2, yPos + 0.5, (pageWidth + emailWidth) / 2, yPos + 0.5);
      yPos += 8;
    }

    doc.setFontSize(14);
    doc.setFont('courier', 'bold');
    const isExplicitLedgerTitle = title.toLowerCase().includes('ledger');
    const titleParts = title.split(':');
    const mainTitle = isExplicitLedgerTitle
      ? (titleParts[1]?.split('(')[0]?.trim() || title.toUpperCase())
      : title.toUpperCase();
    const mainTitleWidth = doc.getTextWidth(mainTitle);
    doc.text(mainTitle, (pageWidth - mainTitleWidth) / 2, yPos);
    yPos += 5;

    doc.setFontSize(9);
    doc.setFont('courier', 'normal');
    if (isExplicitLedgerTitle) {
      const label = 'Ledger Account';
      const labelWidth = doc.getTextWidth(label);
      doc.text(label, (pageWidth - labelWidth) / 2, yPos);
      yPos += 4;
    }

    const period = titleParts[1]?.split('(')[1]?.replace(')', '') || '';
    if (period) {
      const periodWidth = doc.getTextWidth(period);
      doc.text(period, (pageWidth - periodWidth) / 2, yPos);
      yPos += 6;
    }
    yPos += 4;
    
    y = yPos;
  } else {
    doc.setFontSize(20);
    doc.setTextColor(0);
    doc.setFont('courier', 'bold');
    const companyName = legal.companyName;
    if (companyName) {
      const nameWidth = doc.getTextWidth(companyName);
      doc.text(companyName, (pageWidth - nameWidth) / 2, 20);
    }
    
    doc.setFontSize(9);
    doc.setFont('courier', 'normal');
    y = 26;
    
    if (legal.companyAddress) {
      const lines = doc.splitTextToSize(legal.companyAddress, 180);
      lines.forEach((line: string) => {
        const lineWidth = doc.getTextWidth(line);
        doc.text(line, (pageWidth - lineWidth) / 2, y);
        y += 4;
      });
    }
    
    const contactInfo = [];
    if (legal.printPhone) contactInfo.push(`Phone: ${legal.printPhone}`);
    if (legal.printEmail) contactInfo.push(`Email: ${legal.printEmail}`);
    if (legal.printWebsite) contactInfo.push(`Web: ${legal.printWebsite}`);
    
    if (contactInfo.length > 0) {
      const infoText = contactInfo.join(' | ');
      const infoWidth = doc.getTextWidth(infoText);
      doc.text(infoText, (pageWidth - infoWidth) / 2, y);
      y += 6;
    }

    if (legal.printHeader) {
      doc.setFontSize(10);
      doc.setFont('courier', 'bold');
      const headerWidth = doc.getTextWidth(legal.printHeader);
      doc.text(legal.printHeader, (pageWidth - headerWidth) / 2, y);
      y += 6;
    }
    
    // Divider
    doc.setDrawColor(0);
    doc.setLineWidth(0.5);
    doc.line(14, y, pageWidth - 14, y);
    y += 10;

    doc.setFontSize(14);
    doc.setFont('courier', 'bold');
    const titleText = title.toUpperCase();
    const titleWidth = doc.getTextWidth(titleText);
    doc.text(titleText, (pageWidth - titleWidth) / 2, y);
    
    doc.setFontSize(9);
    doc.setFont('courier', 'normal');
    const dateText = `Date of Print: ${formatReportDate(new Date().toISOString(), settings?.dateFormat)}`;
    const dateWidth = doc.getTextWidth(dateText);
    // Right align with the table (which has 14mm margin by default)
    doc.text(dateText, pageWidth - 14 - dateWidth, y + 6);
    y += 15;
  }

  const safeHeaders = headers.map(h => safePdfText(h));
  const tableData = data.map(row => {
    const rowArray: any = headers.map(header => {
      const key = header.toLowerCase().replace(/ /g, '_');
      const val = row[key];
      if (typeof val === 'number') {
        return val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      }
      return val !== undefined ? safePdfText(val) : '';
    });
    rowArray.isShaded = row.isShaded;
    rowArray.isOpeningBalance = row.particulars === 'Opening Balance';
    rowArray.isClosingBalance = row.particulars === 'Closing Balance';
    return rowArray;
  });

  autoTable(doc, {
    head: [safeHeaders],
    body: tableData,
    startY: y,
    theme: settings.reportLayout === 'Layout 2' ? 'grid' : 'grid',
    headStyles: { 
      fillColor: settings.reportLayout === 'Layout 2' ? [255, 255, 255] : [240, 240, 240], 
      textColor: 0, 
      font: 'courier',
      fontStyle: 'bold', 
      halign: 'left',
      valign: 'middle',
      lineWidth: 0.1,
      lineColor: [0, 0, 0]
    },
    bodyStyles: {
      font: 'courier',
      textColor: 0,
      valign: 'middle',
      lineWidth: 0.1,
      lineColor: [0, 0, 0]
    },
    styles: { 
      fontSize: 8, 
      cellPadding: 2,
      valign: 'middle',
    },
    columnStyles: headers.reduce((acc: any, header, index) => {
      const h = header.toLowerCase();
      if (h.includes('debit') || h.includes('credit') || h.includes('amount') || h.includes('balance') || h.includes('rate') || h.includes('value') || h.includes('quantity')) {
        acc[index] = { halign: 'right' };
      }
      return acc;
    }, {}),
    didParseCell: (data) => {
      if (data.section === 'body') {
        const rowRaw = data.row.raw as any;
        if (rowRaw && rowRaw.isShaded) {
          data.cell.styles.fillColor = [243, 244, 246]; // #F3F4F6
        }
        
        if (rowRaw && (rowRaw.isOpeningBalance || rowRaw.isClosingBalance)) {
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
    didDrawPage: () => {
      const footerText = resolvePrintFooterText(settings, legal);
      if (footerText) {
        const safeFooter = safePdfText(footerText).trim();
        if (safeFooter) {
          doc.setFontSize(8);
          doc.setTextColor(75);
          doc.text(safeFooter, pageWidth / 2, doc.internal.pageSize.height - 8, { align: 'center' });
        }
      }
    }
  });

  const totalPages = (doc as any).internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(80);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - 14, 10, { align: 'right' });
  }

  doc.save(`${filename}.pdf`);
}

export function exportElementToPDF(
  elementId: string,
  filename: string,
  settings: any = {},
  company?: any
) {
  const element = document.getElementById(elementId);
  if (!element) return;

  const title = filename.replace(/_/g, ' ').toUpperCase();
  printToPDF({
    element,
    title,
    fileName: filename,
    settings,
    company
  });
}

export function exportVoucherToPDF(
  voucherInput: any,
  settings: any = {},
  company?: any,
  lookups?: VoucherExportLookups
) {
  if (!voucherInput) return Promise.resolve();
  return pdfExportService.printVoucherToPDF(voucherInput, settings, company, lookups);
}

export const exportUtils = {
  exportToCSV,
  exportToExcel,
  exportStructuredExcel,
  exportToPDF,
  exportElementToPDF,
  exportVoucherToPDF,
  downloadHtmlAsPDF,
  printToPDF,
  shareReportViaEmail,
  pdfExportService
};
