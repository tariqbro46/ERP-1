import React, { useState, useEffect } from 'react';
import { Send, AlertTriangle, CheckCircle2, Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { erpService } from '../services/erpService';
import { useNotification } from '../contexts/NotificationContext';
import { EnterpriseModal } from './ui/EnterpriseModal';

interface QuotaResetRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  companyName?: string;
}

export const QuotaResetRequestModal: React.FC<QuotaResetRequestModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  companyName: companyNameProp,
}) => {
  const { user, company } = useAuth();
  const resolvedCompanyName = companyNameProp || company?.name;
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [reason, setReason] = useState('');
  const [requestedAmount, setRequestedAmount] = useState<string>('25000');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setReason('');
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      showNotification(t('quotaRequest.reasonRequired'), 'error');
      return;
    }

    const amountVal = parseInt(requestedAmount, 10);
    if (isNaN(amountVal) || amountVal < 1000) {
      showNotification(t('quotaRequest.amountInvalid'), 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      await erpService.submitQuotaResetRequest({
        userId: user?.uid || 'unknown',
        userName: user?.displayName || user?.email || 'Unknown User',
        userEmail: user?.email || '',
        companyId: company?.id || 'unknown',
        companyName: resolvedCompanyName || t('quotaRequest.unknownCompany'),
        reason: reason.trim(),
        requestedAmount: amountVal,
      });

      showNotification(t('quotaRequest.submitSuccess'), 'success');
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Error submitting quota reset request:', err);
      showNotification(err.message || t('quotaRequest.submitError'), 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      className="max-w-lg"
      title={t('quotaRequest.title')}
      subtitle={t('quotaRequest.subtitle')}
      icon={<ShieldAlert className="w-4 h-4 text-amber-500" />}
      headerClassName="bg-amber-500/10 border-amber-500/20"
      footer={
        <div className="w-full flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            form="quota-reset-request-form"
            disabled={isSubmitting}
            className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{t('quotaRequest.sending')}</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>{t('quotaRequest.sendBtn')}</span>
              </>
            )}
          </button>
        </div>
      }
    >
      <form id="quota-reset-request-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5 text-xs text-foreground leading-relaxed">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>{t('quotaRequest.infoText')}</span>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
            {t('quotaRequest.extraOpsLabel')}
          </label>
          <div className="relative">
            <input
              type="number"
              min={1000}
              max={1000000}
              step={1000}
              value={requestedAmount}
              onChange={(e) => setRequestedAmount(e.target.value)}
              className="w-full h-10 bg-background border border-border rounded-xl px-3.5 pr-14 text-sm font-mono font-bold text-foreground focus:border-primary outline-none transition-colors"
              required
            />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-muted-foreground uppercase">
              {t('quotaDash.opsUnit')}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {t('quotaRequest.extraOpsHint')}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
            {t('quotaRequest.reasonLabel')}
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t('quotaRequest.reasonPlaceholder')}
            rows={4}
            className="w-full bg-background border border-border rounded-xl p-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary outline-none transition-colors resize-none"
            required
          />
        </div>

        <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-1 text-xs text-muted-foreground">
          <div className="flex items-center justify-between gap-2">
            <span>{t('quotaRequest.companyLabel')}</span>
            <span className="text-foreground font-semibold truncate">{resolvedCompanyName || 'N/A'}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>{t('quotaRequest.requesterLabel')}</span>
            <span className="text-foreground font-semibold truncate">
              {user?.displayName || user?.email}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{t('quotaRequest.footerHint')}</span>
        </div>
      </form>
    </EnterpriseModal>
  );
};

export default QuotaResetRequestModal;
