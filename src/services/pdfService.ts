import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

export const pdfService = {
  generateVoucherPDF: (voucher: any, settings: any = {}) => {
    const doc = new jsPDF();
    const curr = settings?.baseCurrencySymbol || voucher?.currency || '৳';
    const safeTotal = Number(voucher?.total_amount) || 0;
    
    // Header
    if (settings?.showPrintHeader) {
      doc.setFontSize(20);
      doc.text(settings.companyName || '', 105, 20, { align: 'center' });
      doc.setFontSize(10);
      doc.text(settings.companyAddress || '', 105, 30, { align: 'center' });
      if (settings.showPrintPhone && settings.printPhone) doc.text(`Phone: ${settings.printPhone}`, 105, 35, { align: 'center' });
      if (settings.showPrintEmail && settings.printEmail) doc.text(`Email: ${settings.printEmail}`, 105, 40, { align: 'center' });
    }

    doc.setFontSize(14);
    doc.text(`${voucher?.v_type || 'Voucher'} Voucher`, 105, 55, { align: 'center' });
    
    doc.setFontSize(10);
    doc.text(`Voucher No: ${voucher?.v_no || ''}`, 20, 70);
    doc.text(`Date: ${voucher?.v_date || ''}`, 190, 70, { align: 'right' });

    // Table
    const tableData = (voucher?.entries || []).map((e: any) => [
      e.ledger_name || 'N/A',
      Number(e.debit) ? `${curr} ${e.debit}` : '',
      Number(e.credit) ? `${curr} ${e.credit}` : ''
    ]);

    (doc as any).autoTable({
      startY: 80,
      head: [['Particulars', 'Debit', 'Credit']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [40, 40, 40] }
    });

    const finalY = (doc as any).lastAutoTable?.finalY || 80;
    doc.text(`Total Amount: ${curr} ${safeTotal}`, 190, finalY + 10, { align: 'right' });
    
    if (voucher?.narration) {
      doc.text(`Narration: ${voucher.narration}`, 20, finalY + 20);
    }

    // Signatures
    const sigY = finalY + 50;
    if (settings?.showSignature1) doc.text(settings.printSignature1 || 'Prepared By', 20, sigY, { align: 'left' });
    if (settings?.showSignature2) doc.text(settings.printSignature2 || 'Checked By', 105, sigY, { align: 'center' });
    if (settings?.showSignature3) doc.text(settings.printSignature3 || 'Authorized Signatory', 190, sigY, { align: 'right' });

    return doc;
  },

  shareViaWhatsApp: (voucher: any, settings: any = {}) => {
    const vType = voucher?.v_type as keyof typeof settings.whatsappTemplates;
    let message = settings?.whatsappTemplates?.[vType] || settings?.whatsappTemplates?.Sales || '';
    const safeTotal = Number(voucher?.total_amount) || 0;
    const curr = settings?.baseCurrencySymbol || voucher?.currency || '৳';
    
    // Replace shortcodes
    message = String(message)
      .replace(/{{companyName}}/g, settings?.companyName || '')
      .replace(/{{voucherNo}}/g, voucher?.v_no || '')
      .replace(/{{date}}/g, voucher?.v_date || '')
      .replace(/{{currency}}/g, curr)
      .replace(/{{totalAmount}}/g, safeTotal.toLocaleString())
      .replace(/{{narration}}/g, voucher?.narration || '')
      .replace(/{{vType}}/g, voucher?.v_type || '');

    const url = `https://wa.me/?text=${encodeURIComponent(message)}`;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  },

  shareViaEmail: (voucher: any, settings: any = {}) => {
    const safeTotal = Number(voucher?.total_amount) || 0;
    const curr = settings?.baseCurrencySymbol || voucher?.currency || '৳';
    const subject = `${voucher?.v_type || 'Voucher'} Voucher - ${voucher?.v_no || ''}`;
    const body = `${settings?.companyName || ''}\n\n${voucher?.v_type || 'Voucher'} Voucher Details:\nNo: ${voucher?.v_no || ''}\nDate: ${voucher?.v_date || ''}\nAmount: ${curr} ${safeTotal}\n\nRegards,\n${settings?.companyName || ''}`;
    const url = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = url;
  }
};
