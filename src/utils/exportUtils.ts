import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { convertNumberToWords } from './printUtils';
import { pdfExportService, printToPDF } from './pdfExportService';
import {
  exportStructuredExcel,
  exportService,
  sanitizeSpreadsheetCell,
  shareReportViaEmail,
  type EmailReportOptions,
  type StructuredExcelOptions
} from '../services/exportService';
import {
  DEFAULT_APP_BRANDING,
  resolveCompanyLegalIdentity,
  sanitizeAssetUrl
} from '../constants/appIdentity';
import { ensureDate } from '../lib/utils';

export const exportToExcel = exportService.exportToExcel;
export {
  exportStructuredExcel,
  sanitizeSpreadsheetCell,
  shareReportViaEmail,
  type EmailReportOptions,
  type StructuredExcelOptions
};

export async function downloadHtmlAsPDF(htmlContent: string, fileName: string) {
  const cleanFileName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;

  // Show progress notification in bottom-right corner as requested
  const toast = document.createElement('div');
  toast.id = 'pdf-download-toast';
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
  toast.innerHTML = `<span style="display:inline-block; width:14px; height:14px; border:2px solid #ffffff; border-top-color:transparent; border-radius:50%; animation:pdfSpin 0.8s linear infinite;"></span> Generating PDF... Please wait`;

  if (!document.getElementById('pdf-toast-anim')) {
    const style = document.createElement('style');
    style.id = 'pdf-toast-anim';
    style.textContent = `@keyframes pdfSpin { to { transform: rotate(360deg); } }`;
    document.head.appendChild(style);
  }
  document.body.appendChild(toast);

  try {
    // Create an invisible iframe to render the exact HTML with computed styles
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.top = '0';
    iframe.style.left = '0';
    iframe.style.width = '794px'; // Standard A4 portrait width in pixels
    iframe.style.height = '1123px';
    iframe.style.border = 'none';
    iframe.style.zIndex = '9999999'; // Highest z-index during capture
    iframe.style.backgroundColor = '#ffffff';
    document.body.appendChild(iframe);

    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!iframeDoc) throw new Error("Could not initialize iframe for PDF export");

    // Write full HTML content into iframe
    iframeDoc.open();
    iframeDoc.write(htmlContent);
    iframeDoc.close();

    // Wait for styles and fonts to render
    await new Promise((resolve) => setTimeout(resolve, 350));

    // Dynamically import html2canvas
    const html2canvasModule: any = await import('html2canvas');
    const html2canvas = html2canvasModule.default || html2canvasModule;

    // Capture the iframe body
    const canvas = await html2canvas(iframeDoc.body, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
      windowWidth: 794
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.98);
    const pdf = new jsPDF('portrait', 'mm', 'a4');
    const imgWidth = 210; // A4 width in mm
    const pageHeight = 297; // A4 height in mm
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = 0;

    pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    // Add extra pages if report spans multiple A4 pages
    while (heightLeft > 5) {
      position -= pageHeight;
      pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;
    }

    const totalPages = (pdf as any).internal.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      pdf.setPage(p);
      pdf.setFontSize(8);
      pdf.setTextColor(75, 85, 99);
      pdf.text(`Page ${p} of ${totalPages}`, imgWidth - 8, 7, { align: 'right' });
    }

    pdf.save(cleanFileName);

    if (document.body.contains(iframe)) {
      document.body.removeChild(iframe);
    }

    toast.style.backgroundColor = '#16a34a';
    toast.innerHTML = `✓ PDF downloaded successfully!`;
    setTimeout(() => {
      if (document.body.contains(toast)) {
        document.body.removeChild(toast);
      }
    }, 2000);
  } catch (err) {
    console.error('Error generating PDF:', err);
    toast.style.backgroundColor = '#dc2626';
    toast.innerHTML = `✕ PDF generation failed`;
    setTimeout(() => {
      if (document.body.contains(toast)) {
        document.body.removeChild(toast);
      }
    }, 3000);
  }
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
  csvRows.push(escapeCsvText(`Date: ${new Date().toLocaleDateString()}`));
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
    const dateText = `Date of Print: ${new Date().toLocaleDateString()}`;
    const dateWidth = doc.getTextWidth(dateText);
    // Right align with the table (which has 14mm margin by default)
    doc.text(dateText, pageWidth - 14 - dateWidth, y + 6);
    y += 15;
  }

  const tableData = data.map(row => {
    const rowArray: any = headers.map(header => {
      const key = header.toLowerCase().replace(/ /g, '_');
      const val = row[key];
      if (typeof val === 'number') {
        return val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      }
      return val !== undefined ? val : '';
    });
    rowArray.isShaded = row.isShaded;
    rowArray.isOpeningBalance = row.particulars === 'Opening Balance';
    rowArray.isClosingBalance = row.particulars === 'Closing Balance';
    return rowArray;
  });

  autoTable(doc, {
    head: [headers],
    body: tableData,
    startY: y,
    theme: settings.reportLayout === 'Layout 2' ? 'grid' : 'grid',
    headStyles: { 
      fillColor: settings.reportLayout === 'Layout 2' ? [255, 255, 255] : [240, 240, 240], 
      textColor: 0, 
      font: 'courier',
      fontStyle: 'bold', 
      halign: 'left',
      lineWidth: 0.1,
      lineColor: [0, 0, 0]
    },
    bodyStyles: {
      font: 'courier',
      textColor: 0,
      lineWidth: 0.1,
      lineColor: [0, 0, 0]
    },
    styles: { 
      fontSize: 8, 
      cellPadding: 2,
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
      // Footer
      if (settings.printFooter) {
        doc.setFontSize(8);
        doc.setTextColor(100);
        const footerWidth = doc.getTextWidth(settings.printFooter);
        doc.text(settings.printFooter, (pageWidth - footerWidth) / 2, doc.internal.pageSize.height - 10);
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

export function exportVoucherToPDF(voucher: any, settings: any = {}, company?: any) {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width; // A4 width: 210mm
  const pageHeight = doc.internal.pageSize.height; // A4 height: 297mm
  
  // Font courier matches accounting style
  doc.setFont('courier');
  
  const legal = resolveCompanyLegalIdentity(settings, company);
  const safeLogo = sanitizeAssetUrl(legal.companyLogo || '');
  let currentY = 15;
  
  // 1. Draw Company Logo on left independently (doesn't affect center alignment of text)
  if (safeLogo) {
    try {
      doc.addImage(safeLogo, 'PNG', 15, 12, 18, 18, undefined, 'FAST');
    } catch (e) {
      console.error('Error adding logo to PDF:', e);
    }
  }
  
  // 2. Draw Center Aligned Company Header Text
  doc.setFont('courier', 'bold');
  doc.setFontSize(18);
  const compName = (legal.companyName || '').toUpperCase();
  // Center is (pageWidth / 2)
  if (compName) {
    doc.text(compName, pageWidth / 2, currentY + 4, { align: 'center' });
    currentY += 9;
  }
  
  doc.setFont('courier', 'normal');
  doc.setFontSize(9);
  
  if (legal.companyAddress) {
    const addressLines = doc.splitTextToSize(legal.companyAddress, 140);
    addressLines.forEach((line: string) => {
      doc.text(line, pageWidth / 2, currentY, { align: 'center' });
      currentY += 4;
    });
  }
  
  const contactParts = [];
  if (legal.printPhone) contactParts.push(`Phone: ${legal.printPhone}`);
  if (legal.printEmail) contactParts.push(`Email: ${legal.printEmail}`);
  if (legal.printWebsite) contactParts.push(`Web: ${legal.printWebsite}`);
  
  if (contactParts.length > 0) {
    const contactStr = contactParts.join(' | ');
    doc.text(contactStr, pageWidth / 2, currentY, { align: 'center' });
    currentY += 5;
  }
  
  if (legal.printHeader) {
    doc.setFont('courier', 'italic');
    doc.text(legal.printHeader, pageWidth / 2, currentY, { align: 'center' });
    currentY += 5;
  }
  
  // Draw header bottom solid separator
  doc.setDrawColor(0);
  doc.setLineWidth(0.5);
  doc.line(15, currentY + 1, pageWidth - 15, currentY + 1);
  currentY += 10;
  
  const curr = settings?.baseCurrencySymbol || voucher?.currency || '৳';
  const safeTotal = Number(voucher?.total_amount) || 0;

  // 3. Draw Bold Voucher Title (Centred & positioned below header)
  doc.setFont('courier', 'bold');
  doc.setFontSize(13);
  const titleText = `${String(voucher?.v_type || 'Voucher').toUpperCase()} VOUCHER`;
  const titleWidth = doc.getTextWidth(titleText);
  // Draw small outline box around the bold title
  doc.rect((pageWidth - titleWidth) / 2 - 4, currentY - 4, titleWidth + 8, 7);
  doc.text(titleText, pageWidth / 2, currentY, { align: 'center' });
  currentY += 12;
  
  // 4. Draw Metadata & Party Info
  doc.setFontSize(9);
  
  const col1X = 15;
  const col2X = pageWidth - 15;
  
  const partyNameStr = voucher.party_ledger_name || voucher.ledger_name || 'N/A';
  const partyAddressStr = voucher.party_address || 'N/A';
  
  // Left meta details: Party & Address left-aligned
  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.text(`Party: ${partyNameStr}`, col1X, currentY);
  
  doc.setFontSize(9);
  doc.text('Address: ', col1X, currentY + 5);
  doc.setFont('courier', 'normal');
  
  const addressLines = doc.splitTextToSize(partyAddressStr, 100);
  let addrOffset = 0;
  addressLines.forEach((line: string) => {
    doc.text(line, col1X + 20, currentY + 5 + addrOffset);
    addrOffset += 4;
  });
  
  // Right meta details: Date, Serial, Voucher No, Ref No - all right-aligned
  doc.setFontSize(9);
  let rightY = currentY;
  
  doc.setFont('courier', 'bold');
  const dateStr = `Date: ${voucher.v_date ? ensureDate(voucher.v_date).toLocaleDateString() : 'N/A'}`;
  doc.text(dateStr, col2X, rightY, { align: 'right' });
  rightY += 5;
  
  if (voucher.serial_no || voucher.auto_serial_no) {
    const serialStr = `Serial No: ${voucher.serial_no || voucher.auto_serial_no}`;
    doc.text(serialStr, col2X, rightY, { align: 'right' });
    rightY += 5;
  }
  
  const vNoStr = `Voucher No: ${voucher.v_no || ''}`;
  doc.text(vNoStr, col2X, rightY, { align: 'right' });
  rightY += 5;
  
  if (voucher.reference_no) {
    const refStr = `Ref No: ${voucher.reference_no}`;
    doc.text(refStr, col2X, rightY, { align: 'right' });
    rightY += 5;
  }
  
  currentY = Math.max(currentY + 5 + addrOffset, rightY) + 6;
  
  // Helper to format quantity
  const formatQty = (q: number, u: string = '') => {
    const safeQ = Number(q) || 0;
    const norm = (u || '').toLowerCase();
    if (norm === 'pcs' || norm === 'pc' || norm === 'nos') return Math.round(safeQ).toString();
    return Number(safeQ.toFixed(2)).toString();
  };
  
  const formatAmt = (a: number) => (Number(a) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  
  // 5. Draw Table based on Voucher Type
  const type = voucher.v_type;
  
  if (type === 'Sales' || type === 'Purchase') {
    // Generate Inventory Table without Location details in Item Description
    const headers = [['Item Description', 'Qty', 'Rate', 'Amount']];
    const body = (voucher.inventory || []).map((item: any) => [
      item.item_name || '',
      `${formatQty(item.qty, item.unit)} ${item.unit || ''}`,
      formatAmt(item.rate),
      formatAmt((Number(item.qty) || 0) * (Number(item.rate) || 0))
    ]);
    
    // Add Total row
    body.push([
      'TOTAL',
      '',
      '',
      `${curr} ${formatAmt(safeTotal)}`
    ]);
    
    autoTable(doc, {
      head: headers,
      body: body,
      startY: currentY,
      theme: 'grid',
      headStyles: { fillColor: [242, 242, 242], textColor: 0, font: 'courier', fontStyle: 'bold' },
      bodyStyles: { font: 'courier', textColor: 0 },
      styles: { fontSize: 8 },
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right', cellWidth: 35 },
        2: { halign: 'right', cellWidth: 35 },
        3: { halign: 'right', cellWidth: 40 }
      },
      didParseCell: (data) => {
        if (data.row.index === body.length - 1) {
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });
    
  } else if (type === 'Stock Journal') {
    // Stock Journal Layout is split. In PDF, we render Consumption and Production as two sub-tables without Location
    const consumption = (voucher.inventory || []).filter((i: any) => i.entry_type === 'Consumption');
    const production = (voucher.inventory || []).filter((i: any) => i.entry_type === 'Production');
    const totalConsumption = consumption.reduce((acc: number, item: any) => acc + ((Number(item.qty) || 0) * (Number(item.rate) || 0)), 0);
    const totalProduction = production.reduce((acc: number, item: any) => acc + ((Number(item.qty) || 0) * (Number(item.rate) || 0)), 0);
    
    // Title row 1
    doc.setFont('courier', 'bold');
    doc.text('SOURCE (CONSUMPTION)', 15, currentY);
    currentY += 3;
    
    const consBody = consumption.map((item: any) => [
      item.item_name || '',
      `${formatQty(item.qty, item.unit)} ${item.unit || ''}`,
      formatAmt((Number(item.qty) || 0) * (Number(item.rate) || 0))
    ]);
    consBody.push(['TOTAL CONSUMPTION', '', `${curr} ${formatAmt(totalConsumption)}`]);
    
    autoTable(doc, {
      head: [['Item Name', 'Qty', 'Amount']],
      body: consBody,
      startY: currentY,
      theme: 'grid',
      headStyles: { fillColor: [242, 242, 242], textColor: 0, font: 'courier', fontStyle: 'bold' },
      bodyStyles: { font: 'courier', textColor: 0 },
      styles: { fontSize: 8 },
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right', cellWidth: 40 },
        2: { halign: 'right', cellWidth: 45 }
      },
      didParseCell: (data) => {
        if (data.row.index === consBody.length - 1) {
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });
    
    // @ts-ignore
    currentY = doc.lastAutoTable.finalY + 8;
    
    doc.setFont('courier', 'bold');
    doc.text('DESTINATION (PRODUCTION)', 15, currentY);
    currentY += 3;
    
    const prodBody = production.map((item: any) => [
      item.item_name || '',
      `${formatQty(item.qty, item.unit)} ${item.unit || ''}`,
      formatAmt((Number(item.qty) || 0) * (Number(item.rate) || 0))
    ]);
    prodBody.push(['TOTAL PRODUCTION', '', `${curr} ${formatAmt(totalProduction)}`]);
    
    autoTable(doc, {
      head: [['Item Name', 'Qty', 'Amount']],
      body: prodBody,
      startY: currentY,
      theme: 'grid',
      headStyles: { fillColor: [242, 242, 242], textColor: 0, font: 'courier', fontStyle: 'bold' },
      bodyStyles: { font: 'courier', textColor: 0 },
      styles: { fontSize: 8 },
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right', cellWidth: 40 },
        2: { halign: 'right', cellWidth: 45 }
      },
      didParseCell: (data) => {
        if (data.row.index === prodBody.length - 1) {
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });
    
  } else {
    // Payment, Receipt, Journal, Contra Vouchers
    const headers = [['Particulars', 'Debit', 'Credit']];
    const body = (voucher.entries || []).map((entry: any) => [
      (entry.ledger_name || '') + (entry.narration ? `\n(${entry.narration})` : ''),
      Number(entry.debit) > 0 ? formatAmt(entry.debit) : '',
      Number(entry.credit) > 0 ? formatAmt(entry.credit) : ''
    ]);
    
    body.push([
      'TOTAL',
      `${curr} ${formatAmt(safeTotal)}`,
      `${curr} ${formatAmt(safeTotal)}`
    ]);
    
    autoTable(doc, {
      head: headers,
      body: body,
      startY: currentY,
      theme: 'grid',
      headStyles: { fillColor: [242, 242, 242], textColor: 0, font: 'courier', fontStyle: 'bold' },
      bodyStyles: { font: 'courier', textColor: 0 },
      styles: { fontSize: 8 },
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right', cellWidth: 40 },
        2: { halign: 'right', cellWidth: 40 }
      },
      didParseCell: (data) => {
        if (data.row.index === body.length - 1) {
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });
  }
  
  // @ts-ignore
  currentY = doc.lastAutoTable.finalY + 12;
  
  // 6. Draw Amount in Words (Above narration!)
  doc.setFont('courier', 'bold');
  doc.text('Amount in words:', 15, currentY);
  doc.setFont('courier', 'italic');
  const amountStr = convertNumberToWords(safeTotal, curr);
  const wordsLines = doc.splitTextToSize(amountStr, pageWidth - 30);
  wordsLines.forEach((line: string) => {
    currentY += 4;
    doc.text(line, 15, currentY);
  });
  
  currentY += 8;
  
  // 7. Draw Narration Section (Below Amount in Words)
  doc.setFont('courier', 'bold');
  doc.text('Narration:', 15, currentY);
  doc.setFont('courier', 'italic');
  const narrationStr = voucher.narration || 'N/A';
  const narrLines = doc.splitTextToSize(narrationStr, pageWidth - 30);
  narrLines.forEach((line: string) => {
    currentY += 4;
    doc.text(line, 15, currentY);
  });
  
  // 8. Signatures at bottom of page
  const sigY = pageHeight - 35;
  doc.setLineWidth(0.3);
  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  
  // Prepared by
  doc.line(15, sigY, 65, sigY);
  doc.text('PREPARED BY', 40, sigY + 4, { align: 'center' });
  
  // Authorized Signatory
  doc.line(85, sigY, 135, sigY);
  doc.text('AUTHORIZED SIGNATORY', 110, sigY + 4, { align: 'center' });
  
  // Receiver's signature
  doc.line(155, sigY, 195, sigY);
  doc.text("RECEIVER'S SIGNATURE", 175, sigY + 4, { align: 'center' });
  
  // 9. Footer Text at absolute bottom
  let footY = pageHeight - 15;
  doc.setLineWidth(0.2);
  doc.setDrawColor(180);
  doc.line(15, footY, pageWidth - 15, footY);
  
  doc.setFont('courier', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100);
  
  if (settings.showPrintFooter !== false && settings.printFooter) {
    doc.text(settings.printFooter, 15, footY + 4);
  }
  
  if (settings.showDeveloperContact !== false) {
    const devText = settings.appIdentity?.softwareFooterText || settings.developerContactText || DEFAULT_APP_BRANDING.softwareFooterText;
    if (devText) {
      doc.text(devText, pageWidth - 15, footY + 4, { align: 'right' });
    }
  }
  
  doc.save(`Voucher_${voucher.v_no}.pdf`);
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
