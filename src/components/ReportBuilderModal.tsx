import React, { useState } from 'react';
import {
  Check, MoveUp, MoveDown, Trash2, Layout, Type, AlignLeft,
  AlignCenter, AlignRight, Palette, Eye, EyeOff, FileText, Download, Printer, Save, RefreshCw
} from 'lucide-react';
import { ReportLayoutTemplate, ReportSectionConfig } from '../types';
import { downloadHtmlAsPDF } from '../utils/exportUtils';
import { executePrint } from '../utils/printUtils';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { cn } from '../lib/utils';
import { escapeHtml, sanitizeCssColor } from '../constants/appIdentity';

const ALLOWED_CUSTOM_REPORT_TAGS = new Set([
  'b', 'strong', 'i', 'em', 'u', 'br', 'p', 'span', 'small', 'div', 'ul', 'ol', 'li'
]);
const DROP_CUSTOM_REPORT_TAGS = new Set([
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed',
  'svg', 'math', 'noscript', 'template', 'link', 'meta', 'base', 'form'
]);

function sanitizeReportCustomHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  if (typeof DOMParser === 'undefined') {
    return escapeHtml(rawHtml).replace(/\n/g, '<br/>');
  }
  try {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(rawHtml, 'text/html');
    const serializeNode = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE) {
        return escapeHtml(node.textContent || '');
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return '';
      }
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (DROP_CUSTOM_REPORT_TAGS.has(tag)) {
        return '';
      }
      const childrenHtml = Array.from(el.childNodes).map(serializeNode).join('');
      if (!ALLOWED_CUSTOM_REPORT_TAGS.has(tag)) {
        return childrenHtml;
      }
      if (tag === 'br') return '<br/>';
      return `<${tag}>${childrenHtml}</${tag}>`;
    };
    return Array.from(parsed.body.childNodes).map(serializeNode).join('');
  } catch {
    return escapeHtml(rawHtml).replace(/\n/g, '<br/>');
  }
}

const DEFAULT_SECTIONS: ReportSectionConfig[] = [
  {
    id: 'header',
    type: 'header',
    title: 'Company Header Block',
    visible: true,
    align: 'center',
    fontSize: 'lg',
    fontFamily: 'Courier',
    textColor: '#000000',
    bgColor: '#ffffff',
    paddingY: 4,
    marginBottom: 8,
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: '#000000'
  },
  {
    id: 'title_period',
    type: 'title_period',
    title: 'Report Title & Period',
    visible: true,
    align: 'center',
    fontSize: 'base',
    fontFamily: 'Courier',
    textColor: '#000000',
    paddingY: 4,
    marginBottom: 8
  },
  {
    id: 'summary_cards',
    type: 'summary_cards',
    title: 'KPI Summary Cards (Opening/Debit/Credit/Closing)',
    visible: true,
    fontSize: 'sm',
    fontFamily: 'Courier',
    textColor: '#000000',
    bgColor: '#f8fafc',
    marginBottom: 12
  },
  {
    id: 'data_table',
    type: 'data_table',
    title: 'Main Data Table',
    visible: true,
    fontSize: 'sm',
    fontFamily: 'Courier',
    textColor: '#000000',
    tableHeaderBg: '#f1f5f9',
    tableHeaderTextColor: '#000000',
    tableBorderColor: '#cbd5e1',
    zebraStriping: true,
    visibleColumns: {
      date: true,
      v_type: true,
      v_no: true,
      particulars: true,
      narration: true,
      debit: true,
      credit: true,
      balance: true
    },
    columnTitles: {
      date: 'Date',
      v_type: 'Vch Type',
      v_no: 'Vch No.',
      particulars: 'Particulars',
      narration: 'Narration / Item Details',
      debit: 'Debit (Dr)',
      credit: 'Credit (Cr)',
      balance: 'Balance'
    },
    marginBottom: 16
  },
  {
    id: 'custom_text',
    type: 'custom_text',
    title: 'Terms / Declaration Notes',
    visible: true,
    align: 'left',
    fontSize: 'xs',
    fontFamily: 'Courier',
    textColor: '#475569',
    customHtml: 'Note: This statement is computer-generated and verified by TallyFlow ERP. Subject to Chapai Nawabgonj jurisdiction.',
    marginBottom: 12
  },
  {
    id: 'signatures',
    type: 'signatures',
    title: 'Signatures & Seal',
    visible: true,
    align: 'right',
    fontSize: 'xs',
    fontFamily: 'Courier',
    textColor: '#000000',
    marginBottom: 12
  },
  {
    id: 'footer',
    type: 'footer',
    title: 'Page Footer Note',
    visible: true,
    align: 'center',
    fontSize: 'xs',
    fontFamily: 'Courier',
    textColor: '#94a3b8',
    marginBottom: 4
  }
];

export const PRESET_TEMPLATES: Record<string, ReportLayoutTemplate> = {
  tally_classic: {
    id: 'tally_classic',
    name: 'Tally Classic',
    description: 'Traditional monospaced font with high contrast borders',
    paperSize: 'a4',
    orientation: 'portrait',
    marginTop: 10,
    marginBottom: 10,
    marginLeft: 10,
    marginRight: 10,
    fontFamily: 'Courier',
    baseFontSize: 12,
    primaryColor: '#000000',
    accentColor: '#1e293b',
    sections: DEFAULT_SECTIONS
  },
  modern_minimal: {
    id: 'modern_minimal',
    name: 'Modern Minimalist',
    description: 'Clean typography, soft borders, generous white space',
    paperSize: 'a4',
    orientation: 'portrait',
    marginTop: 12,
    marginBottom: 12,
    marginLeft: 12,
    marginRight: 12,
    fontFamily: 'Inter',
    baseFontSize: 13,
    primaryColor: '#0f172a',
    accentColor: '#2563eb',
    sections: DEFAULT_SECTIONS.map(s => {
      if (s.id === 'data_table') {
        return {
          ...s,
          fontFamily: 'Inter',
          tableHeaderBg: '#1e293b',
          tableHeaderTextColor: '#ffffff',
          tableBorderColor: '#e2e8f0',
          zebraStriping: true
        };
      }
      return { ...s, fontFamily: 'Inter' };
    })
  },
  corporate_formal: {
    id: 'corporate_formal',
    name: 'Corporate Formal',
    description: 'Double header lines, authoritative structure for official audits',
    paperSize: 'a4',
    orientation: 'portrait',
    marginTop: 10,
    marginBottom: 10,
    marginLeft: 10,
    marginRight: 10,
    fontFamily: 'Times-Roman',
    baseFontSize: 12,
    primaryColor: '#000000',
    accentColor: '#0f172a',
    sections: DEFAULT_SECTIONS.map(s => ({
      ...s,
      fontFamily: 'Times-Roman',
      borderStyle: s.id === 'header' ? 'double' : 'solid'
    }))
  }
};

interface ReportBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave?: (template: ReportLayoutTemplate) => void;
  sampleData?: any;
}

export function ReportBuilderModal({ isOpen, onClose, onSave, sampleData }: ReportBuilderModalProps) {
  const [template, setTemplate] = useState<ReportLayoutTemplate>(() => {
    const saved = localStorage.getItem('tallyflow_custom_report_template');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        // fallback
      }
    }
    return PRESET_TEMPLATES.tally_classic;
  });

  const { showNotification } = useNotification();
  const { t } = useLanguage();
  const [selectedSectionId, setSelectedSectionId] = useState<string>('header');
  const [activeTab, setActiveTab] = useState<'widgets' | 'style' | 'presets'>('widgets');

  const selectedSection = template.sections.find(s => s.id === selectedSectionId);

  // Helper to update sections
  const updateSection = (id: string, key: keyof ReportSectionConfig, value: any) => {
    setTemplate(prev => ({
      ...prev,
      sections: prev.sections.map(sec => sec.id === id ? { ...sec, [key]: value } : sec)
    }));
  };

  // Move Section Up/Down
  const moveSection = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= template.sections.length) return;

    const newSections = [...template.sections];
    const temp = newSections[index];
    newSections[index] = newSections[targetIndex];
    newSections[targetIndex] = temp;

    setTemplate(prev => ({ ...prev, sections: newSections }));
  };

  // Toggle Visibility
  const toggleVisibility = (id: string) => {
    setTemplate(prev => ({
      ...prev,
      sections: prev.sections.map(s => s.id === id ? { ...s, visible: !s.visible } : s)
    }));
  };

  // Delete Section
  const deleteSection = (id: string) => {
    setTemplate(prev => ({
      ...prev,
      sections: prev.sections.filter(s => s.id !== id)
    }));
    if (selectedSectionId === id && template.sections.length > 1) {
      setSelectedSectionId(template.sections[0].id);
    }
  };

  // Add New Custom Section
  const addSection = (type: ReportSectionConfig['type']) => {
    const newId = `custom_${type}_${Date.now()}`;
    const newSec: ReportSectionConfig = {
      id: newId,
      type: type,
      title: type === 'custom_text' ? t('reportBuilder.sec.customText') : type === 'divider' ? t('reportBuilder.dividerLine') : t('reportBuilder.customBlock'),
      visible: true,
      align: 'left',
      fontSize: 'sm',
      fontFamily: template.fontFamily as any,
      textColor: '#000000',
      marginBottom: 8,
      customHtml: type === 'custom_text' ? t('reportBuilder.defaultCustomNotes') : ''
    };
    setTemplate(prev => ({ ...prev, sections: [...prev.sections, newSec] }));
    setSelectedSectionId(newId);
    setActiveTab('style');
  };

  // Save Template
  const handleSave = () => {
    localStorage.setItem('tallyflow_custom_report_template', JSON.stringify(template));
    if (onSave) onSave(template);
    showNotification(t('reportBuilder.savedSuccess'), 'success');
    onClose();
  };

  // Generate Sample HTML for live preview / print / PDF download
  const generatePreviewHtml = () => {
    const company = sampleData?.company || { name: t('reportBuilder.sampleOrg'), address: t('reportBuilder.sampleAddress'), phone: '', email: '' };
    const safeCompanyName = escapeHtml(company.name || '');
    const safeCompanyAddress = escapeHtml(company.address || '');
    const safeCompanyEmail = escapeHtml(company.email || '');
    const safeCompanyPhone = escapeHtml(company.phone || '');
    const safeLedgerName = escapeHtml(sampleData?.ledgerName || t('reportBuilder.sampleLedger'));
    const safePeriod = escapeHtml(sampleData?.period || '01-Apr-2026 to 03-Aug-2026');

    let htmlSections = '';

    template.sections.forEach(sec => {
      if (!sec.visible) return;

      const safeAlign = sec.align === 'left' || sec.align === 'center' || sec.align === 'right' ? sec.align : '';
      const alignCss = safeAlign ? `text-align: ${safeAlign};` : '';
      const fontCss = sec.fontFamily ? `font-family: ${sec.fontFamily === 'Courier' ? 'monospace' : sec.fontFamily === 'Times-Roman' ? 'serif' : 'sans-serif'};` : '';
      const safeTextColor = sec.textColor ? sanitizeCssColor(sec.textColor, '#000000') : '';
      const safeBgColor = sec.bgColor ? sanitizeCssColor(sec.bgColor, 'transparent') : '';
      const safeBorderColor = sanitizeCssColor(sec.borderColor, '#000000');
      const safeBorderStyle = sec.borderStyle && ['none', 'solid', 'double', 'dashed'].includes(sec.borderStyle) ? sec.borderStyle : 'none';
      const safeBorderWidth = Number.isFinite(Number(sec.borderWidth)) && Number(sec.borderWidth) > 0 ? Math.min(Number(sec.borderWidth), 12) : 1;
      const safeMarginBottom = Number.isFinite(Number(sec.marginBottom)) && Number(sec.marginBottom) >= 0 ? Math.min(Number(sec.marginBottom), 120) : 0;
      const safePaddingY = Number.isFinite(Number(sec.paddingY)) && Number(sec.paddingY) >= 0 ? Math.min(Number(sec.paddingY), 80) : 0;

      const textColorCss = safeTextColor ? `color: ${safeTextColor};` : '';
      const bgColorCss = safeBgColor ? `background-color: ${safeBgColor};` : '';
      const borderCss = safeBorderStyle !== 'none' ? `border: ${safeBorderWidth}px ${safeBorderStyle} ${safeBorderColor};` : '';
      const mbCss = safeMarginBottom ? `margin-bottom: ${safeMarginBottom}px;` : '';
      const paddingCss = safePaddingY ? `padding-top: ${safePaddingY}px; padding-bottom: ${safePaddingY}px;` : '';

      const styleString = `${alignCss} ${fontCss} ${textColorCss} ${bgColorCss} ${borderCss} ${mbCss} ${paddingCss}`.trim();

      if (sec.type === 'header') {
        htmlSections += `
          <div style="${styleString} padding: 10px; border-bottom: 2px solid #000; text-align: center;">
            <h1 style="font-size: 18px; font-weight: bold; margin: 0; text-transform: uppercase;">${safeCompanyName}</h1>
            <p style="font-size: 11px; margin: 3px 0; color: #334155;">${safeCompanyAddress}</p>
            <p style="font-size: 10px; margin: 0; color: #475569;">${escapeHtml(t('reportBuilder.sampleEmailLabel'))}: ${safeCompanyEmail} | ${escapeHtml(t('reportBuilder.samplePhoneLabel'))}: ${safeCompanyPhone}</p>
          </div>
        `;
      } else if (sec.type === 'title_period') {
        htmlSections += `
          <div style="${styleString} margin-top: 10px; text-align: center;">
            <h2 style="font-size: 14px; font-weight: bold; margin: 0; text-transform: uppercase; text-decoration: underline;">${escapeHtml(t('reportBuilder.sampleStatementTitle', { name: safeLedgerName }))}</h2>
            <p style="font-size: 11px; margin: 4px 0 0 0; color: #475569;">${escapeHtml(t('reportBuilder.samplePeriodLabel', { period: safePeriod }))}</p>
          </div>
        `;
      } else if (sec.type === 'summary_cards') {
        htmlSections += `
          <div style="${styleString} display: flex; justify-content: space-between; border: 1px solid #cbd5e1; border-radius: 4px; padding: 8px 12px; margin-top: 10px;">
            <div><span style="font-size: 10px; color: #64748b;">${escapeHtml(t('reportBuilder.sampleOpeningBalance'))}</span> <strong style="font-size: 12px;">৳ 25,000.00 Cr</strong></div>
            <div><span style="font-size: 10px; color: #64748b;">${escapeHtml(t('reportBuilder.sampleTotalDebit'))}</span> <strong style="font-size: 12px; color: #dc2626;">৳ 15,400.00</strong></div>
            <div><span style="font-size: 10px; color: #64748b;">${escapeHtml(t('reportBuilder.sampleTotalCredit'))}</span> <strong style="font-size: 12px; color: #16a34a;">৳ 40,400.00</strong></div>
            <div><span style="font-size: 10px; color: #64748b;">${escapeHtml(t('reportBuilder.sampleClosingBalance'))}</span> <strong style="font-size: 12px; color: #2563eb;">৳ 50,000.00 Cr</strong></div>
          </div>
        `;
      } else if (sec.type === 'data_table') {
        const cols = sec.visibleColumns || { date: true, v_type: true, v_no: true, particulars: true, debit: true, credit: true, balance: true };
        const titles = sec.columnTitles || {};
        const safeTableHeaderBg = sanitizeCssColor(sec.tableHeaderBg, '#f1f5f9');
        const safeTableHeaderTextColor = sanitizeCssColor(sec.tableHeaderTextColor, '#000000');
        const safeTableBorderColor = sanitizeCssColor(sec.tableBorderColor, '#cbd5e1');
        const safeRowBorderColor = sanitizeCssColor(sec.tableBorderColor, '#e2e8f0');

        htmlSections += `
          <div style="${styleString} margin-top: 10px; width: 100%;">
            <style>
              .report-builder-table th, .report-builder-table td { vertical-align: middle; }
            </style>
            <table class="report-builder-table" style="width: 100%; border-collapse: collapse; font-size: 11px;">
              <thead>
                <tr style="background-color: ${safeTableHeaderBg}; color: ${safeTableHeaderTextColor}; border-top: 1px solid #000; border-bottom: 1px solid #000;">
                  ${cols.date ? `<th style="padding: 6px; text-align: left; border: 1px solid ${safeTableBorderColor};">${escapeHtml(titles.date || t('reportBuilder.sampleColDate'))}</th>` : ''}
                  ${cols.v_type ? `<th style="padding: 6px; text-align: left; border: 1px solid ${safeTableBorderColor};">${escapeHtml(titles.v_type || t('reportBuilder.sampleColVchType'))}</th>` : ''}
                  ${cols.v_no ? `<th style="padding: 6px; text-align: left; border: 1px solid ${safeTableBorderColor};">${escapeHtml(titles.v_no || t('reportBuilder.sampleColVchNo'))}</th>` : ''}
                  ${cols.particulars ? `<th style="padding: 6px; text-align: left; border: 1px solid ${safeTableBorderColor};">${escapeHtml(titles.particulars || t('reportBuilder.sampleColParticulars'))}</th>` : ''}
                  ${cols.debit ? `<th style="padding: 6px; text-align: right; border: 1px solid ${safeTableBorderColor};">${escapeHtml(titles.debit || t('reportBuilder.sampleColDebit'))}</th>` : ''}
                  ${cols.credit ? `<th style="padding: 6px; text-align: right; border: 1px solid ${safeTableBorderColor};">${escapeHtml(titles.credit || t('reportBuilder.sampleColCredit'))}</th>` : ''}
                  ${cols.balance ? `<th style="padding: 6px; text-align: right; border: 1px solid ${safeTableBorderColor};">${escapeHtml(titles.balance || t('reportBuilder.sampleColBalance'))}</th>` : ''}
                </tr>
              </thead>
              <tbody>
                <tr style="background-color: #ffffff;">
                  ${cols.date ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">01-Apr-2026</td>` : ''}
                  ${cols.v_type ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">${escapeHtml(t('reportBuilder.sampleOpeningType'))}</td>` : ''}
                  ${cols.v_no ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">-</td>` : ''}
                  ${cols.particulars ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">${escapeHtml(t('reportBuilder.sampleOpeningParticular'))}</td>` : ''}
                  ${cols.debit ? `<td style="padding: 5px; text-align: right; border: 1px solid ${safeRowBorderColor};">-</td>` : ''}
                  ${cols.credit ? `<td style="padding: 5px; text-align: right; border: 1px solid ${safeRowBorderColor};">-</td>` : ''}
                  ${cols.balance ? `<td style="padding: 5px; text-align: right; font-weight: bold; border: 1px solid ${safeRowBorderColor};">25,000.00 Cr</td>` : ''}
                </tr>
                <tr style="background-color: ${sec.zebraStriping ? '#f8fafc' : '#ffffff'};">
                  ${cols.date ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">10-Apr-2026</td>` : ''}
                  ${cols.v_type ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">${escapeHtml(t('reportBuilder.sampleSalesType'))}</td>` : ''}
                  ${cols.v_no ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">SAL-1024</td>` : ''}
                  ${cols.particulars ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">${escapeHtml(t('reportBuilder.sampleSalesParticular'))}<br/><small style="color:#64748b;">${escapeHtml(t('reportBuilder.sampleSalesSubtext'))}</small></td>` : ''}
                  ${cols.debit ? `<td style="padding: 5px; text-align: right; border: 1px solid ${safeRowBorderColor};">15,400.00</td>` : ''}
                  ${cols.credit ? `<td style="padding: 5px; text-align: right; border: 1px solid ${safeRowBorderColor};">-</td>` : ''}
                  ${cols.balance ? `<td style="padding: 5px; text-align: right; font-weight: bold; border: 1px solid ${safeRowBorderColor};">9,600.00 Cr</td>` : ''}
                </tr>
                <tr style="background-color: #ffffff;">
                  ${cols.date ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">15-Apr-2026</td>` : ''}
                  ${cols.v_type ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">${escapeHtml(t('reportBuilder.sampleReceiptType'))}</td>` : ''}
                  ${cols.v_no ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">RCT-0588</td>` : ''}
                  ${cols.particulars ? `<td style="padding: 5px; border: 1px solid ${safeRowBorderColor};">${escapeHtml(t('reportBuilder.sampleReceiptParticular'))}</td>` : ''}
                  ${cols.debit ? `<td style="padding: 5px; text-align: right; border: 1px solid ${safeRowBorderColor};">-</td>` : ''}
                  ${cols.credit ? `<td style="padding: 5px; text-align: right; border: 1px solid ${safeRowBorderColor};">40,400.00</td>` : ''}
                  ${cols.balance ? `<td style="padding: 5px; text-align: right; font-weight: bold; border: 1px solid ${safeRowBorderColor};">50,000.00 Cr</td>` : ''}
                </tr>
              </tbody>
              <tfoot>
                <tr style="background-color: #f1f5f9; font-weight: bold; border-top: 2px solid #000; border-bottom: 2px solid #000;">
                  <td colspan="${(cols.date?1:0)+(cols.v_type?1:0)+(cols.v_no?1:0)+(cols.particulars?1:0)}" style="padding: 6px; text-align: right;">${escapeHtml(t('reportBuilder.sampleTotalTransactions'))}</td>
                  ${cols.debit ? `<td style="padding: 6px; text-align: right;">৳ 15,400.00</td>` : ''}
                  ${cols.credit ? `<td style="padding: 6px; text-align: right;">৳ 40,400.00</td>` : ''}
                  ${cols.balance ? `<td style="padding: 6px; text-align: right;">৳ 50,000.00 Cr</td>` : ''}
                </tr>
              </tfoot>
            </table>
          </div>
        `;
      } else if (sec.type === 'custom_text') {
        htmlSections += `
          <div style="${styleString} font-size: 11px; padding: 6px 0; border-top: 1px dashed #cbd5e1; margin-top: 10px;">
            ${sanitizeReportCustomHtml(sec.customHtml || '')}
          </div>
        `;
      } else if (sec.type === 'signatures') {
        htmlSections += `
          <div style="${styleString} margin-top: 35px; display: flex; justify-content: space-between; font-size: 11px;">
            <div style="text-align: center; width: 180px; border-top: 1px solid #000; padding-top: 4px;">${escapeHtml(t('reportBuilder.sigPreparedBy'))}</div>
            <div style="text-align: center; width: 180px; border-top: 1px solid #000; padding-top: 4px;">${escapeHtml(t('reportBuilder.sigVerifiedAccountant'))}</div>
            <div style="text-align: center; width: 180px; border-top: 1px solid #000; padding-top: 4px;">${escapeHtml(t('reportBuilder.sigAuthorizedSeal'))}</div>
          </div>
        `;
      } else if (sec.type === 'footer') {
        htmlSections += `
          <div style="${styleString} margin-top: 20px; text-align: center; font-size: 10px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 6px;">
            ${escapeHtml(t('reportBuilder.sampleFooterText'))}
          </div>
        `;
      } else if (sec.type === 'divider') {
        htmlSections += `
          <div style="${styleString} margin: 12px 0; border-bottom: 1px solid #000;"></div>
        `;
      }
    });

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>${escapeHtml(t('reportBuilder.samplePreviewTitle'))}</title>
        <style>
          @page { size: A4 portrait; margin: 10mm; }
          body { font-family: ${template.fontFamily === 'Courier' ? 'monospace' : template.fontFamily === 'Times-Roman' ? 'serif' : 'sans-serif'}; background: #ffffff; color: #000000; padding: 15px; margin: 0; }
        </style>
      </head>
      <body>
        <div style="width: 760px; margin: 0 auto; background: #ffffff;">
          ${htmlSections}
        </div>
      </body>
      </html>
    `;
  };

  const handleTestDownloadPDF = () => {
    const html = generatePreviewHtml();
    downloadHtmlAsPDF(html, `Custom_Report_Template_Preview`);
  };

  const handleTestPrint = () => {
    const html = generatePreviewHtml();
    executePrint(html);
  };

  const getSectionLabel = (sec: ReportSectionConfig) => {
    if (sec.id === 'header') return t('reportBuilder.sec.header');
    if (sec.id === 'title_period') return t('reportBuilder.sec.titlePeriod');
    if (sec.id === 'summary_cards') return t('reportBuilder.sec.summaryCards');
    if (sec.id === 'data_table') return t('reportBuilder.sec.dataTable');
    if (sec.id === 'custom_text') return t('reportBuilder.sec.customText');
    if (sec.id === 'signatures') return t('reportBuilder.sec.signatures');
    if (sec.id === 'footer') return t('reportBuilder.sec.footer');
    if (sec.type === 'custom_text') return t('reportBuilder.customTextBlock');
    if (sec.type === 'divider') return t('reportBuilder.dividerLine');
    return sec.title;
  };

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="full"
      className="max-w-[96vw] h-[94vh]"
      bodyClassName="p-0 flex flex-col min-h-0 overflow-hidden"
      title={t('reportBuilder.title')}
      subtitle={t('reportBuilder.subtitle')}
      icon={<Layout className="w-4 h-4 text-primary" />}
      headerExtra={
        <div className="hidden lg:flex items-center gap-2">
          {/* Preset Selector */}
          <div className="flex items-center gap-1.5 bg-muted/60 border border-border rounded-lg px-2.5 py-1.5 text-xs">
            <Palette className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="text-muted-foreground font-semibold">{t('reportBuilder.preset')}:</span>
            <select
              value={template.id}
              onChange={(e) => {
                const presetKey = e.target.value;
                if (PRESET_TEMPLATES[presetKey]) {
                  setTemplate(PRESET_TEMPLATES[presetKey]);
                }
              }}
              className="bg-transparent text-foreground font-bold outline-none cursor-pointer"
            >
              <option value="tally_classic" className="bg-card">{t('reportBuilder.presetTallyClassic')}</option>
              <option value="modern_minimal" className="bg-card">{t('reportBuilder.presetModernMinimal')}</option>
              <option value="corporate_formal" className="bg-card">{t('reportBuilder.presetCorporateFormal')}</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setTemplate(PRESET_TEMPLATES.tally_classic)}
            className="px-2.5 py-1.5 text-xs font-semibold text-foreground bg-card hover:bg-muted border border-border rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
            title={t('reportBuilder.resetTitle')}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t('reportBuilder.reset')}</span>
          </button>

          <button
            type="button"
            onClick={handleTestPrint}
            className="px-2.5 py-1.5 text-xs font-semibold text-foreground bg-card hover:bg-muted border border-border rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-primary" />
            <span>{t('reportBuilder.printTest')}</span>
          </button>

          <button
            type="button"
            onClick={handleTestDownloadPDF}
            className="px-2.5 py-1.5 text-xs font-semibold text-foreground bg-card hover:bg-muted border border-border rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{t('reportBuilder.downloadPdf')}</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="px-3.5 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors flex items-center gap-1.5 font-bold shadow-xs cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{t('reportBuilder.saveApply')}</span>
          </button>
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 w-full">
          <span className="text-[11px] text-muted-foreground">
            {t('reportBuilder.a4PreviewBadge')}
          </span>
          <div className="flex flex-wrap items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setTemplate(PRESET_TEMPLATES.tally_classic)}
              className="px-2.5 py-1.5 text-xs font-semibold border border-border rounded-lg bg-card hover:bg-muted cursor-pointer inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t('reportBuilder.reset')}</span>
            </button>
            <button
              type="button"
              onClick={handleTestPrint}
              className="px-2.5 py-1.5 text-xs font-semibold border border-border rounded-lg bg-card hover:bg-muted cursor-pointer inline-flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t('reportBuilder.printTest')}</span>
            </button>
            <button
              type="button"
              onClick={handleTestDownloadPDF}
              className="px-2.5 py-1.5 text-xs font-semibold border border-border rounded-lg bg-card hover:bg-muted cursor-pointer inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('reportBuilder.downloadPdf')}</span>
            </button>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-semibold border border-border rounded-lg bg-card hover:bg-muted text-foreground cursor-pointer"
            >
              {t('common.close')}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="lg:hidden px-4 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer inline-flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t('reportBuilder.saveApply')}</span>
            </button>
          </div>
        </div>
      }
    >
      {/* Main Builder Body: Left Sidebar + Center Paper Canvas */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* Left Sidebar Inspector */}
        <div className="w-full md:w-96 bg-card border-b md:border-b-0 md:border-r border-border flex flex-col shrink-0 max-h-[45vh] md:max-h-none">
          {/* Navigation Tabs */}
          <div className="flex border-b border-border bg-muted/30 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('widgets')}
              className={cn(
                'flex-1 py-2.5 text-[11px] font-bold uppercase tracking-wider text-center border-b-2 transition-all cursor-pointer',
                activeTab === 'widgets'
                  ? 'border-primary text-primary bg-card'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              {t('reportBuilder.tabWidgets')}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('style')}
              className={cn(
                'flex-1 py-2.5 text-[11px] font-bold uppercase tracking-wider text-center border-b-2 transition-all cursor-pointer',
                activeTab === 'style'
                  ? 'border-primary text-primary bg-card'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              {t('reportBuilder.tabStyle')}
            </button>
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar">
            {activeTab === 'widgets' && (
              <div className="space-y-4">
                <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  {t('reportBuilder.activeSections', { count: template.sections.length })}
                </div>

                {/* Sections List */}
                <div className="space-y-2">
                  {template.sections.map((sec, index) => {
                    const isSelected = sec.id === selectedSectionId;
                    return (
                      <div
                        key={sec.id}
                        onClick={() => {
                          setSelectedSectionId(sec.id);
                          setActiveTab('style');
                        }}
                        className={cn(
                          'p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2',
                          isSelected
                            ? 'bg-primary/10 border-primary text-foreground shadow-xs'
                            : 'bg-muted/30 border-border text-foreground hover:bg-muted/60'
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleVisibility(sec.id);
                            }}
                            className={cn(
                              'p-1 rounded hover:bg-muted cursor-pointer',
                              sec.visible ? 'text-primary' : 'text-muted-foreground'
                            )}
                            title={sec.visible ? t('reportBuilder.visible') : t('reportBuilder.hidden')}
                          >
                            {sec.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>

                          <span
                            className={cn(
                              'text-xs font-semibold truncate',
                              !sec.visible && 'line-through opacity-50'
                            )}
                          >
                            {getSectionLabel(sec)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => moveSection(index, 'up')}
                            className="p-1 hover:bg-muted text-muted-foreground hover:text-foreground rounded disabled:opacity-30 cursor-pointer"
                            title={t('reportBuilder.moveUp')}
                          >
                            <MoveUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={index === template.sections.length - 1}
                            onClick={() => moveSection(index, 'down')}
                            className="p-1 hover:bg-muted text-muted-foreground hover:text-foreground rounded disabled:opacity-30 cursor-pointer"
                            title={t('reportBuilder.moveDown')}
                          >
                            <MoveDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSection(sec.id)}
                            className="p-1 hover:bg-rose-500/15 text-muted-foreground hover:text-rose-600 rounded transition-colors cursor-pointer"
                            title={t('reportBuilder.deleteSection')}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Add New Widget Buttons */}
                <div className="pt-3 border-t border-border">
                  <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-2">
                    {t('reportBuilder.addNewBlock')}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => addSection('custom_text')}
                      className="p-2 bg-muted/40 hover:bg-muted border border-border rounded-lg text-xs font-medium text-foreground flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                    >
                      <Type className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{t('reportBuilder.customNotes')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addSection('divider')}
                      className="p-2 bg-muted/40 hover:bg-muted border border-border rounded-lg text-xs font-medium text-foreground flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-primary" />
                      <span>{t('reportBuilder.dividerLine')}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'style' && (
              <div className="space-y-4">
                {selectedSection ? (
                  <>
                    <div className="pb-2 border-b border-border flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-primary uppercase tracking-wider truncate">
                        {t('reportBuilder.inspectorTitle', { title: getSectionLabel(selectedSection) })}
                      </span>
                      <span className="text-[10px] bg-muted px-2 py-0.5 rounded text-muted-foreground font-mono shrink-0">
                        {selectedSection.type}
                      </span>
                    </div>

                    {/* Font Family */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">{t('reportBuilder.fontFamily')}</label>
                      <select
                        value={selectedSection.fontFamily || template.fontFamily}
                        onChange={(e) => updateSection(selectedSection.id, 'fontFamily', e.target.value)}
                        className="w-full bg-background border border-border rounded-lg px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
                      >
                        <option value="Courier">{t('reportBuilder.fontCourier')}</option>
                        <option value="Helvetica">{t('reportBuilder.fontHelvetica')}</option>
                        <option value="Inter">{t('reportBuilder.fontInter')}</option>
                        <option value="Times-Roman">{t('reportBuilder.fontTimes')}</option>
                      </select>
                    </div>

                    {/* Text Alignment */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">{t('reportBuilder.textAlignment')}</label>
                      <div className="flex bg-muted/50 border border-border rounded-lg p-1 gap-1">
                        <button
                          type="button"
                          onClick={() => updateSection(selectedSection.id, 'align', 'left')}
                          className={cn(
                            'flex-1 py-1.5 rounded flex justify-center cursor-pointer transition-colors',
                            selectedSection.align === 'left'
                              ? 'bg-primary text-primary-foreground'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          <AlignLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSection(selectedSection.id, 'align', 'center')}
                          className={cn(
                            'flex-1 py-1.5 rounded flex justify-center cursor-pointer transition-colors',
                            selectedSection.align === 'center'
                              ? 'bg-primary text-primary-foreground'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          <AlignCenter className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSection(selectedSection.id, 'align', 'right')}
                          className={cn(
                            'flex-1 py-1.5 rounded flex justify-center cursor-pointer transition-colors',
                            selectedSection.align === 'right'
                              ? 'bg-primary text-primary-foreground'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          <AlignRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Border Style */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">{t('reportBuilder.borderStyle')}</label>
                      <select
                        value={selectedSection.borderStyle || 'none'}
                        onChange={(e) => updateSection(selectedSection.id, 'borderStyle', e.target.value)}
                        className="w-full bg-background border border-border rounded-lg px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
                      >
                        <option value="none">{t('reportBuilder.borderNone')}</option>
                        <option value="solid">{t('reportBuilder.borderSolid')}</option>
                        <option value="double">{t('reportBuilder.borderDouble')}</option>
                        <option value="dashed">{t('reportBuilder.borderDashed')}</option>
                      </select>
                    </div>

                    {/* Custom Text Content */}
                    {selectedSection.type === 'custom_text' && (
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-foreground">{t('reportBuilder.customTextLabel')}</label>
                        <textarea
                          value={selectedSection.customHtml || ''}
                          onChange={(e) => updateSection(selectedSection.id, 'customHtml', e.target.value)}
                          rows={3}
                          className="w-full bg-background border border-border rounded-lg p-2.5 text-xs text-foreground outline-none focus:border-primary"
                        />
                      </div>
                    )}

                    {/* Table Columns Customizer (Workbench Table) */}
                    {selectedSection.type === 'data_table' && (
                      <div className="space-y-3 pt-3 border-t border-border">
                        <div className="text-[11px] font-bold text-primary uppercase tracking-wider">
                          {t('reportBuilder.tableColsTitle')}
                        </div>

                        <div className="border border-border rounded-xl overflow-hidden bg-background">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="sticky top-0 bg-muted/70 border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                              <tr>
                                <th className="py-1.5 px-3">{t('reportBuilder.colColumnName')}</th>
                                <th className="py-1.5 px-3 text-right w-20">{t('reportBuilder.colVisible')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/70">
                              {Object.entries(selectedSection.visibleColumns || {}).map(([colKey, isVis]) => (
                                <tr key={colKey} className="hover:bg-muted/40 transition-colors">
                                  <td className="py-1.5 px-3 capitalize font-medium text-foreground">
                                    {selectedSection.columnTitles?.[colKey] || colKey}
                                  </td>
                                  <td className="py-1.5 px-3 text-right">
                                    <input
                                      type="checkbox"
                                      checked={isVis}
                                      onChange={(e) => {
                                        const updated = { ...selectedSection.visibleColumns, [colKey]: e.target.checked };
                                        updateSection(selectedSection.id, 'visibleColumns', updated);
                                      }}
                                      className="w-4 h-4 rounded accent-primary cursor-pointer"
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Zebra Striping Toggle */}
                        <label className="flex items-center justify-between p-2.5 bg-muted/40 rounded-xl border border-border text-xs cursor-pointer">
                          <span className="font-medium text-foreground">{t('reportBuilder.enableZebra')}</span>
                          <input
                            type="checkbox"
                            checked={selectedSection.zebraStriping ?? true}
                            onChange={(e) => updateSection(selectedSection.id, 'zebraStriping', e.target.checked)}
                            className="w-4 h-4 rounded accent-primary cursor-pointer"
                          />
                        </label>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-center py-8 text-muted-foreground text-xs">
                    {t('reportBuilder.emptyInspector')}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Center Canvas Preview Paper */}
        <div className="flex-1 bg-muted/50 p-4 sm:p-6 overflow-auto flex justify-center items-start">
          <div className="w-[794px] min-h-[1000px] bg-white text-black shadow-2xl rounded-lg p-8 font-mono text-xs border border-border relative select-none shrink-0">
            <div className="absolute top-2 right-3 text-[9px] text-slate-400 uppercase tracking-widest font-sans font-bold">
              {t('reportBuilder.a4PreviewBadge')}
            </div>

            {/* Render Canvas Sections */}
            <div dangerouslySetInnerHTML={{ __html: generatePreviewHtml() }} />
          </div>
        </div>
      </div>
    </EnterpriseModal>
  );
}
