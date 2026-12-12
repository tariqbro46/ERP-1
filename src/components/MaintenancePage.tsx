import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Wrench, Clock, RefreshCw, LogOut, ShieldAlert, Rocket } from 'lucide-react';

export default function MaintenancePage() {
  const { logout, user } = useAuth();
  const { t } = useLanguage();
  const {
    maintenanceEndTime,
    maintenanceReason,
    maintenanceUpdates,
    companyName = 'TallyFlow ERP',
  } = useSettings();

  const [timeLeft, setTimeLeft] = useState({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    isExpired: false,
  });

  useEffect(() => {
    if (!maintenanceEndTime) {
      setTimeLeft((prev) => ({ ...prev, isExpired: true }));
      return;
    }

    const calculateTimeLeft = () => {
      const difference = new Date(maintenanceEndTime).getTime() - Date.now();

      if (difference <= 0) {
        return {
          days: 0,
          hours: 0,
          minutes: 0,
          seconds: 0,
          isExpired: true,
        };
      }

      return {
        days: Math.floor(difference / (1000 * 60 * 60 * 24)),
        hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
        minutes: Math.floor((difference / 1000 / 60) % 60),
        seconds: Math.floor((difference / 1000) % 60),
        isExpired: false,
      };
    };

    setTimeLeft(calculateTimeLeft());

    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft());
    }, 1000);

    return () => clearInterval(timer);
  }, [maintenanceEndTime]);

  const handleCheckStatus = () => {
    window.location.reload();
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-6 relative overflow-hidden font-sans select-none">
      {/* Subtle Architectural Hairline Grid matching Enterprise Workbench */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-40 dark:opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          color: 'var(--border)',
          maskImage: 'radial-gradient(ellipse 70% 60% at 50% 50%, black 40%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 70% 60% at 50% 50%, black 40%, transparent 100%)',
        }}
      />

      <div className="max-w-2xl w-full relative z-10 space-y-6">
        {/* Header Branding */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-400 rounded-md text-[11px] font-mono font-semibold tracking-wider uppercase">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{t('maintenance.badge')}</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            {companyName}
          </h1>
          <p className="text-xs text-muted-foreground max-w-md uppercase tracking-widest font-mono">
            {t('maintenance.subtitle')}
          </p>
        </div>

        {/* Live Countdown Clock */}
        {!timeLeft.isExpired && (
          <div className="bg-card border border-border rounded-xl p-6 shadow-sm space-y-4">
            <div className="text-center">
              <span className="text-[11px] font-mono uppercase tracking-widest text-muted-foreground inline-flex items-center justify-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>{t('maintenance.countdownLabel')}</span>
              </span>
            </div>

            <div className="grid grid-cols-4 gap-3 max-w-md mx-auto">
              <div className="flex flex-col items-center bg-muted/40 border border-border rounded-lg p-3">
                <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-foreground tracking-tight">
                  {String(timeLeft.days).padStart(2, '0')}
                </span>
                <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground mt-1">
                  {t('maintenance.days')}
                </span>
              </div>

              <div className="flex flex-col items-center bg-muted/40 border border-border rounded-lg p-3">
                <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 tracking-tight">
                  {String(timeLeft.hours).padStart(2, '0')}
                </span>
                <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground mt-1">
                  {t('maintenance.hours')}
                </span>
              </div>

              <div className="flex flex-col items-center bg-muted/40 border border-border rounded-lg p-3">
                <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 tracking-tight">
                  {String(timeLeft.minutes).padStart(2, '0')}
                </span>
                <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground mt-1">
                  {t('maintenance.minutes')}
                </span>
              </div>

              <div className="flex flex-col items-center bg-muted/40 border border-border rounded-lg p-3">
                <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-primary tracking-tight">
                  {String(timeLeft.seconds).padStart(2, '0')}
                </span>
                <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground mt-1">
                  {t('maintenance.seconds')}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Details Section */}
        {(maintenanceReason || maintenanceUpdates) && (
          <div className="space-y-4">
            {maintenanceReason && (
              <div className="bg-card border border-border rounded-xl p-5 space-y-2.5">
                <h3 className="text-[11px] font-mono font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 border-b border-border pb-2">
                  <Wrench className="w-3.5 h-3.5 text-primary" />
                  <span>{t('maintenance.reasonTitle')}</span>
                </h3>
                <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed whitespace-pre-wrap">
                  {maintenanceReason}
                </p>
              </div>
            )}

            {maintenanceUpdates && (
              <div className="bg-card border border-border rounded-xl p-5 space-y-2.5">
                <h3 className="text-[11px] font-mono font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 border-b border-border pb-2">
                  <Rocket className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{t('maintenance.upgradesTitle')}</span>
                </h3>
                <div className="text-xs sm:text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed">
                  {maintenanceUpdates}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Action Controls */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4 border-t border-border">
          <button
            type="button"
            onClick={handleCheckStatus}
            className="w-full sm:w-auto px-5 py-2.5 bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold rounded-lg shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{t('maintenance.checkStatusBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => logout()}
            className="w-full sm:w-auto px-5 py-2.5 bg-card border border-border hover:bg-muted text-foreground text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            <span>{t('maintenance.switchAccountBtn')}</span>
          </button>
        </div>

        {/* Footnote Metadata */}
        <div className="text-center text-[11px] text-muted-foreground font-mono space-y-0.5">
          <div>
            {t('maintenance.loggedInAs')}{' '}
            <span className="text-foreground font-medium">{user?.email || 'N/A'}</span>
          </div>
          <div>{t('maintenance.controlPanelFootnote')}</div>
        </div>
      </div>
    </div>
  );
}
