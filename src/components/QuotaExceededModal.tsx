import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  Clock,
  Crown,
  Sparkles,
  RefreshCw,
  ArrowRight,
  Zap,
  Send,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNavigate } from 'react-router-dom';
import { erpService } from '../services/erpService';
import { QuotaResetRequestModal } from './QuotaResetRequestModal';
import { useNotification } from '../contexts/NotificationContext';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { getFirestoreDailyResetWindow } from '../lib/utils';

interface QuotaExceededModalProps {
  isOpen: boolean;
  onClose: () => void;
  company?: any;
  quotaData?: {
    reads: number;
    writes: number;
    deletes: number;
    total: number;
    limit: number;
    scope?: 'user' | 'company';
    userUsed?: number;
    userLimit?: number;
  };
}

export const QuotaExceededModal: React.FC<QuotaExceededModalProps> = ({
  isOpen,
  onClose,
  company: companyProp,
  quotaData,
}) => {
  const { user, company: authCompany, isFounder } = useAuth();
  const activeCompany = companyProp || authCompany;
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const { showNotification } = useNotification();
  const [timeRemaining, setTimeRemaining] = useState<{
    hours: number;
    minutes: number;
    seconds: number;
  }>({ hours: 0, minutes: 0, seconds: 0 });
  const [isResetting, setIsResetting] = useState(false);
  const [isResetRequestModalOpen, setIsResetRequestModalOpen] = useState(false);
  const [resetRequested, setResetRequested] = useState(false);

  const resetWindow = useMemo(() => {
    return getFirestoreDailyResetWindow(new Date());
  }, [isOpen]);

  const formattedTimes = useMemo(() => {
    const { nextReset, bstTimeLabelEn, bstTimeLabelBn } = resetWindow;
    const localTimeEn = nextReset.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const localTimeBn = nextReset.toLocaleTimeString('bn-BD', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return {
      en: `${bstTimeLabelEn} · ${localTimeEn} (Local)`,
      bn: `${bstTimeLabelBn} · ${localTimeBn} (স্থানীয় সময়)`,
    };
  }, [resetWindow]);

  useEffect(() => {
    if (!isOpen) return;

    const updateTimer = () => {
      const now = new Date();
      const target = getFirestoreDailyResetWindow(now).nextReset;
      const diff = Math.max(0, target.getTime() - now.getTime());
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      setTimeRemaining({ hours, minutes, seconds });
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [isOpen]);

  const handleUpgrade = () => {
    onClose();
    navigate('/subscription');
  };

  const handleFounderReset = async () => {
    if (!isFounder || !activeCompany?.id) return;
    setIsResetting(true);
    try {
      erpService.clearQuotaCooldown();
      await erpService.resetCompanyQuota(activeCompany.id, Date.now(), {
        isAutoReset: false,
        syncUsersFirestore: true,
      });
      if (user?.uid) {
        await erpService.resetUserQuota(user.uid, activeCompany.id);
      }
      showNotification(t('quotaExceeded.founderResetSuccess'), 'success');
      onClose();
    } catch (err: any) {
      console.error('Error resetting quota:', err);
      showNotification(err.message || t('quotaExceeded.founderResetFailed'), 'error');
    } finally {
      setIsResetting(false);
    }
  };

  const resolvedReads = quotaData?.reads ?? Number(activeCompany?.quotaReads || 0);
  const resolvedWrites = quotaData?.writes ?? Number(activeCompany?.quotaWrites || 0);
  const resolvedDeletes = quotaData?.deletes ?? Number(activeCompany?.quotaDeletes || 0);
  const totalUsed =
    quotaData?.total ?? Number(activeCompany?.quotaUsed || resolvedReads + resolvedWrites + resolvedDeletes);
  const limit = quotaData?.limit ?? (activeCompany?.quotaLimit !== undefined ? Number(activeCompany.quotaLimit) : 10000);
  const resolvedUserUsed = quotaData?.userUsed ?? Number((user as any)?.quotaUsed || 0);
  const resolvedUserLimit = quotaData?.userLimit ?? (user as any)?.quotaLimit;
  const isUserLimitExceeded =
    quotaData?.scope === 'user' ||
    (resolvedUserLimit !== undefined && resolvedUserLimit > 0 && resolvedUserUsed >= resolvedUserLimit);
  const progressPercent = isUserLimitExceeded
    ? Math.min(100, Math.round((resolvedUserUsed / Math.max(1, resolvedUserLimit || 100)) * 100))
    : limit < 0
      ? 0
      : Math.min(100, Math.round((totalUsed / Math.max(1, limit)) * 100));

  const formatTwoDigits = (n: number) => String(n).padStart(2, '0');

  return (
    <>
      <EnterpriseModal
        isOpen={isOpen}
        onClose={onClose}
        size="xl"
        closeOnBackdropClick={false}
        title={
          isUserLimitExceeded
            ? t('quotaExceeded.userTitle')
            : t('quotaExceeded.companyTitle')
        }
        subtitle={
          isUserLimitExceeded
            ? t('quotaExceeded.userSubtitle')
            : t('quotaExceeded.companySubtitle')
        }
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        headerClassName="bg-rose-500/10 border-rose-500/20"
        footerClassName="bg-muted/40 border-t border-border"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              {t('quotaExceeded.closeBtn')}
            </button>
            <div className="flex flex-wrap items-center gap-2">
              {!isFounder && (
                resetRequested ? (
                  <div className="px-3.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{t('quotaExceeded.resetRequested')}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsResetRequestModalOpen(true)}
                    className="px-4 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t('quotaExceeded.requestReset')}</span>
                  </button>
                )
              )}

              {!isUserLimitExceeded && (
                <button
                  type="button"
                  onClick={handleUpgrade}
                  className="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('quotaExceeded.upgradeNow')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}

              {isFounder && (
                <button
                  type="button"
                  onClick={handleFounderReset}
                  disabled={isResetting}
                  className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isResetting ? 'animate-spin' : ''}`} />
                  <span>
                    {isResetting ? t('quotaExceeded.resetting') : t('quotaExceeded.founderReset')}
                  </span>
                </button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Status Banner */}
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            <p className="text-xs text-foreground leading-relaxed">
              {isUserLimitExceeded
                ? t('quotaExceeded.userNotice', {
                    used: resolvedUserUsed.toLocaleString(),
                    limit: (resolvedUserLimit || 0).toLocaleString(),
                  })
                : t('quotaExceeded.companyNotice')}
            </p>
          </div>

          {/* Usage Progress Card */}
          <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span className="text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider text-[11px]">
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                {isUserLimitExceeded
                  ? t('quotaExceeded.userUsageLabel')
                  : t('quotaExceeded.companyUsageLabel')}
              </span>
              <span className="text-rose-600 dark:text-rose-400 font-bold font-mono">
                {isUserLimitExceeded
                  ? `${resolvedUserUsed.toLocaleString()} / ${(resolvedUserLimit || 0).toLocaleString()} (${progressPercent}%)`
                  : `${totalUsed.toLocaleString()} / ${limit < 0 ? '∞' : limit.toLocaleString()} (${progressPercent}%)`}
              </span>
            </div>

            <div className="w-full h-2.5 bg-muted rounded-full overflow-hidden border border-border">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-rose-600 transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-center">
              <div className="p-2.5 rounded-lg bg-card border border-border">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                  {t('quotaDash.reads')}
                </span>
                <span className="text-sm font-black font-mono text-sky-600 dark:text-sky-400">
                  {resolvedReads.toLocaleString()}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-card border border-border">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                  {t('quotaDash.writes')}
                </span>
                <span className="text-sm font-black font-mono text-amber-600 dark:text-amber-400">
                  {resolvedWrites.toLocaleString()}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-card border border-border">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                  {t('quotaDash.deletes')}
                </span>
                <span className="text-sm font-black font-mono text-rose-600 dark:text-rose-400">
                  {resolvedDeletes.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Countdown */}
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <h4 className="text-xs font-bold text-foreground">
                  {t('quotaExceeded.nextResetTitle')}
                </h4>
                <p className="text-xs text-muted-foreground">
                  {language === 'bn' ? formattedTimes.bn : formattedTimes.en}
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-card border border-border font-mono text-sm font-black text-amber-600 dark:text-amber-400 shrink-0">
              <span>{formatTwoDigits(timeRemaining.hours)}</span>
              <span className="text-muted-foreground">:</span>
              <span>{formatTwoDigits(timeRemaining.minutes)}</span>
              <span className="text-muted-foreground">:</span>
              <span>{formatTwoDigits(timeRemaining.seconds)}</span>
            </div>
          </div>

          {/* Plan Info */}
          <div className="p-3.5 rounded-xl bg-muted/30 border border-border flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {isUserLimitExceeded ? (
                <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
              ) : (
                <Crown className="w-4 h-4 text-primary shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-foreground truncate">
                  {t('quotaExceeded.currentPlanLabel', {
                    plan:
                      activeCompany?.subscription_plan ||
                      activeCompany?.plan ||
                      t('quotaDash.freePlan'),
                  })}
                </p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {isUserLimitExceeded
                    ? t('quotaExceeded.userGuidance')
                    : t('quotaExceeded.companyGuidance')}
                </p>
              </div>
            </div>
          </div>
        </div>
      </EnterpriseModal>

      <QuotaResetRequestModal
        isOpen={isResetRequestModalOpen}
        onClose={() => setIsResetRequestModalOpen(false)}
        onSuccess={() => setResetRequested(true)}
        companyName={activeCompany?.name}
      />
    </>
  );
};

export default QuotaExceededModal;
