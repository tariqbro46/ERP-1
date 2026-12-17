import React from 'react';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { cn } from '../lib/utils';
import { useLanguage } from '../contexts/LanguageContext';
import { resolveCompanyLegalIdentity } from '../constants/appIdentity';
import { resolvePrintFooterText } from '../utils/printUtils';

interface ReportPrintHeaderProps {
  title: string;
  subtitle?: string;
  className?: string;
}

export function ReportPrintHeader({ title, subtitle, className }: ReportPrintHeaderProps) {
  const settings = useSettings();
  const { company } = useAuth();
  const { language } = useLanguage();

  if (!settings) return null;

  const legal = resolveCompanyLegalIdentity(settings, company);
  const headerName = settings.printHeader || legal.companyName;

  return (
    <div className={cn("hidden print:block mb-8 border-b-2 border-primary/20 pb-6", className)}>
      <div className="flex justify-between items-start gap-8">
        {/* Company Info */}
        <div className="flex-1 space-y-2">
          {settings.showPrintHeader && headerName && (
            <h1 className="text-3xl font-black text-primary uppercase tracking-tighter">
              {headerName}
            </h1>
          )}
          
          <div className="text-xs font-semibold text-gray-600 space-y-1">
            {settings.showPrintPhone && legal.printPhone && (
              <p>Phone: {legal.printPhone}</p>
            )}
            {settings.showPrintEmail && legal.printEmail && (
              <p>Email: {legal.printEmail}</p>
            )}
            {settings.showPrintWebsite && legal.printWebsite && (
              <p>Website: {legal.printWebsite}</p>
            )}
          </div>
        </div>

        {/* Report Title */}
        <div className="text-right">
          <h2 className="text-2xl font-bold text-gray-900 uppercase tracking-tight">{title}</h2>
          {subtitle && <p className="text-sm text-gray-500 font-medium mt-1 uppercase">{subtitle}</p>}
          <p className="text-[10px] text-gray-400 mt-2 font-bold uppercase tracking-widest">
            Printed on {new Date().toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>
      </div>
    </div>
  );
}

export function ReportPrintFooter() {
  const settings = useSettings();
  const { company } = useAuth();

  if (!settings) return null;

  const legal = resolveCompanyLegalIdentity(settings, company);
  const footerText = resolvePrintFooterText(settings, legal);
  const hasSignatures = Boolean(
    settings.showSignature1 || settings.showSignature2 || settings.showSignature3
  );

  return (
    <div className="hidden print:block mt-10 pt-5 border-t border-gray-200 break-inside-avoid">
      {/* Signatures */}
      {hasSignatures && (
        <div className={cn(
          "grid grid-cols-3 gap-10 mb-6",
          settings.signatureAlignment === 'right' ? "justify-items-end" :
          settings.signatureAlignment === 'center' ? "justify-items-center" : "justify-items-start"
        )}>
          {settings.showSignature1 && (
            <div className="text-center space-y-2 w-44">
              <div className="h-px bg-gray-400 w-full" />
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-600">
                {settings.printSignature1 || 'Authorized Signatory'}
              </p>
            </div>
          )}
          {settings.showSignature2 && (
            <div className="text-center space-y-2 w-44">
              <div className="h-px bg-gray-400 w-full" />
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-600">
                {settings.printSignature2 || 'Checked By'}
              </p>
            </div>
          )}
          {settings.showSignature3 && (
            <div className="text-center space-y-2 w-44">
              <div className="h-px bg-gray-400 w-full" />
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-600">
                {settings.printSignature3 || 'Receiver Signatory'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Footer Text */}
      {footerText && (
        <div className="pt-2.5 border-t border-gray-200 text-center" data-pdf-page-footer="true">
          <p className="text-[10px] text-gray-700 font-semibold leading-relaxed tracking-wide">
            {footerText}
          </p>
        </div>
      )}
    </div>
  );
}
