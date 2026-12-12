import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

interface ReportPlaceholderProps {
  title: string;
}

export const ReportPlaceholder: React.FC<ReportPlaceholderProps> = ({ title }) => {
  const { t } = useLanguage();
  const navigate = useNavigate();

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-background text-foreground flex flex-col">
      {/* Compact Fixed Workbench Header */}
      <div className="shrink-0 px-4 sm:px-6 py-3 border-b border-border bg-card flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-1.5 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
            title={t('reportPlaceholder.goBack')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="text-sm sm:text-base font-bold text-foreground truncate">{title}</h1>
        </div>
      </div>

      {/* Centered Enterprise Empty/Development Card */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-card rounded-xl border border-border p-8 sm:p-10 text-center shadow-sm space-y-5">
          <div className="w-14 h-14 bg-primary/10 border border-primary/20 rounded-xl flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7 text-primary" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg sm:text-xl font-bold text-foreground">
              {t('reportPlaceholder.heading')}
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              {t('reportPlaceholder.desc', { title })}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-lg text-xs font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('reportPlaceholder.goBack')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
