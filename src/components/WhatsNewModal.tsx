import React, { useState } from 'react';
import {
  Sparkles,
  Rocket,
  ShieldCheck,
  Palette,
  Bug,
  Calendar,
  ExternalLink,
  Check,
  ChevronRight,
  GitBranch,
  History,
  ArrowUpCircle,
} from 'lucide-react';
import { RELEASE_NOTES, LATEST_VERSION, markReleaseAsSeen } from '../data/releaseNotes';
import { useLanguage } from '../contexts/LanguageContext';
import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';
import { EnterpriseModal } from './ui/EnterpriseModal';

interface WhatsNewModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  defaultTab?: 'whats-new' | 'changelog';
}

const stripLeadingV = (ver: string) => String(ver || '').replace(/^v+/i, '');

const getReleaseChanges = (rel: (typeof RELEASE_NOTES)[number]) => [
  ...(rel.newFeatures || []).map((item) => ({ ...item, type: 'feature' as const })),
  ...(rel.improvements || []).map((item) => ({ ...item, type: 'ui' as const })),
  ...(rel.bugFixes || []).map((item) => ({ ...item, type: 'fix' as const })),
];

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({
  isOpen: isOpenProp,
  onClose: onCloseProp,
  defaultTab = 'whats-new',
}) => {
  const { language, t } = useLanguage();
  const [internalOpen, setInternalOpen] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(true);
  const [selectedVersion, setSelectedVersion] = useState<string>(LATEST_VERSION);
  const [activeTab, setActiveTab] = useState<'whats-new' | 'changelog'>(defaultTab);

  const isOpen = isOpenProp !== undefined ? isOpenProp : internalOpen;

  React.useEffect(() => {
    const handleOpenEvent = () => setInternalOpen(true);
    window.addEventListener('open_whats_new', handleOpenEvent);
    return () => window.removeEventListener('open_whats_new', handleOpenEvent);
  }, []);

  const activeRelease =
    RELEASE_NOTES.find((r) => r.version === selectedVersion) || RELEASE_NOTES[0];
  const activeChanges = getReleaseChanges(activeRelease);

  const handleDismiss = () => {
    if (dontShowAgain) {
      markReleaseAsSeen(LATEST_VERSION);
    }
    if (onCloseProp) {
      onCloseProp();
    } else {
      setInternalOpen(false);
    }
  };

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'feature':
        return <Rocket className="w-4 h-4 text-emerald-500 shrink-0" />;
      case 'ui':
        return <Palette className="w-4 h-4 text-violet-500 shrink-0" />;
      case 'security':
        return <ShieldCheck className="w-4 h-4 text-sky-500 shrink-0" />;
      case 'fix':
        return <Bug className="w-4 h-4 text-amber-500 shrink-0" />;
      default:
        return <Sparkles className="w-4 h-4 text-primary shrink-0" />;
    }
  };

  const getTypeBadgeClass = (type: string) => {
    switch (type) {
      case 'feature':
        return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20';
      case 'ui':
        return 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20';
      case 'security':
        return 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20';
      case 'fix':
        return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20';
      default:
        return 'bg-primary/10 text-primary border-primary/20';
    }
  };

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'feature':
        return t('whatsNew.type.feature');
      case 'ui':
        return t('whatsNew.type.ui');
      case 'security':
        return t('whatsNew.type.security');
      case 'fix':
        return t('whatsNew.type.fix');
      default:
        return t('whatsNew.type.other');
    }
  };

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={handleDismiss}
      size="2xl"
      className="max-w-3xl"
      title={t('whatsNew.title')}
      subtitle={t('whatsNew.subtitle', { version: stripLeadingV(LATEST_VERSION) })}
      icon={<Sparkles className="w-4 h-4 text-primary" />}
      bodyClassName="p-0 flex flex-col min-h-0 overflow-hidden"
      headerExtra={
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 bg-primary/10 text-primary border border-primary/20 rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider">
          <GitBranch className="w-3 h-3" />
          <span>{t('whatsNew.releaseTag', { version: stripLeadingV(LATEST_VERSION) })}</span>
        </div>
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="rounded border-border text-primary focus:ring-primary/20 w-3.5 h-3.5 cursor-pointer"
            />
            <span>{t('whatsNew.dontShowAgain')}</span>
          </label>

          <div className="flex items-center gap-2.5">
            <Link
              to="/release-notes"
              onClick={handleDismiss}
              className="px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5"
            >
              <span>{t('whatsNew.fullPageView')}</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
            <button
              type="button"
              onClick={handleDismiss}
              className="px-5 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg hover:bg-primary/90 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t('whatsNew.gotIt')}</span>
            </button>
          </div>
        </div>
      }
    >
      {/* Sticky Tabs + Version Switcher */}
      <div className="sticky top-0 z-10 border-b border-border bg-card shrink-0">
        <div className="px-5 sm:px-6 pt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('whats-new')}
            className={cn(
              'px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer',
              activeTab === 'whats-new'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('whatsNew.tabWhatsNew')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('changelog')}
            className={cn(
              'px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer',
              activeTab === 'changelog'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            <History className="w-3.5 h-3.5" />
            <span>{t('whatsNew.tabChangelog')}</span>
          </button>
        </div>

        {activeTab === 'whats-new' && (
          <div className="px-5 sm:px-6 py-2 bg-muted/30 border-t border-border/60 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground shrink-0 mr-1">
              {t('whatsNew.selectVersion')}
            </span>
            {RELEASE_NOTES.map((rel) => (
              <button
                key={rel.version}
                type="button"
                onClick={() => setSelectedVersion(rel.version)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors shrink-0 border flex items-center gap-1.5 cursor-pointer',
                  selectedVersion === rel.version
                    ? 'bg-primary text-primary-foreground border-primary font-bold shadow-xs'
                    : 'bg-card text-muted-foreground border-border hover:bg-muted'
                )}
              >
                <span>v{stripLeadingV(rel.version)}</span>
                {rel.version === LATEST_VERSION && (
                  <span
                    className={cn(
                      'text-[9px] px-1 rounded font-bold uppercase',
                      selectedVersion === rel.version
                        ? 'bg-primary-foreground/20 text-primary-foreground'
                        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    )}
                  >
                    {t('whatsNew.latestBadge')}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scrollable Release Content */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 no-scrollbar">
        {activeTab === 'whats-new' ? (
          <>
            <div className="pb-4 border-b border-border/60">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 bg-primary/10 text-primary border border-primary/20 rounded text-[11px] font-mono font-bold">
                    v{stripLeadingV(activeRelease.version)}
                  </span>
                  <span className="text-[11px] text-muted-foreground flex items-center gap-1 font-mono">
                    <Calendar className="w-3 h-3" />
                    {language === 'bn' && activeRelease.bnReleaseDate
                      ? activeRelease.bnReleaseDate
                      : activeRelease.releaseDate}
                  </span>
                </div>
                {activeRelease.version === LATEST_VERSION && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    {t('whatsNew.currentRelease')}
                  </span>
                )}
              </div>
              <h3 className="text-base sm:text-lg font-bold text-foreground">
                {language === 'bn' && activeRelease.bnTitle
                  ? activeRelease.bnTitle
                  : activeRelease.title}
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
                {language === 'bn' && activeRelease.bnSummary
                  ? activeRelease.bnSummary
                  : activeRelease.summary}
              </p>
            </div>

            <div className="space-y-3">
              {activeChanges.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="p-3.5 rounded-xl bg-muted/25 border border-border/70 hover:border-border transition-colors flex gap-3 items-start"
                >
                  <div className="p-2 rounded-lg bg-card border border-border shrink-0">
                    {getTypeIcon(item.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="text-xs sm:text-sm font-bold text-foreground">
                        {language === 'bn' && item.bnTitle ? item.bnTitle : item.title}
                      </span>
                      <span
                        className={cn(
                          'text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border tracking-wider',
                          getTypeBadgeClass(item.type)
                        )}
                      >
                        {getTypeLabel(item.type)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {language === 'bn' && item.bnDescription
                        ? item.bnDescription
                        : item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="space-y-5">
            {RELEASE_NOTES.map((rel) => (
              <div
                key={rel.version}
                className="relative pl-6 border-l-2 border-border pb-4 last:pb-0"
              >
                <div
                  className={cn(
                    'absolute -left-[9px] top-0.5 w-4 h-4 rounded-full border-2 bg-card flex items-center justify-center',
                    rel.version === LATEST_VERSION ? 'border-primary' : 'border-muted-foreground'
                  )}
                >
                  <div
                    className={cn(
                      'w-1.5 h-1.5 rounded-full',
                      rel.version === LATEST_VERSION ? 'bg-primary' : 'bg-muted-foreground'
                    )}
                  />
                </div>

                <div className="flex items-center justify-between flex-wrap gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-foreground">v{stripLeadingV(rel.version)}</span>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      {language === 'bn' && rel.bnReleaseDate ? rel.bnReleaseDate : rel.releaseDate}
                    </span>
                    {rel.version === LATEST_VERSION && (
                      <span className="px-1.5 py-0.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[9px] font-bold uppercase rounded border border-emerald-500/20">
                        {t('whatsNew.latestBadge')}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVersion(rel.version);
                      setActiveTab('whats-new');
                    }}
                    className="text-[11px] text-primary hover:underline flex items-center gap-1 font-semibold cursor-pointer"
                  >
                    <span>{t('whatsNew.viewDetails')}</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>

                <h4 className="text-xs sm:text-sm font-bold text-foreground mb-1">
                  {language === 'bn' && rel.bnTitle ? rel.bnTitle : rel.title}
                </h4>
                <p className="text-xs text-muted-foreground mb-3">
                  {language === 'bn' && rel.bnSummary ? rel.bnSummary : rel.summary}
                </p>

                <div className="space-y-1.5 bg-muted/30 p-3 rounded-xl border border-border/60">
                  {getReleaseChanges(rel).map((c, cIdx) => (
                    <div key={c.id || cIdx} className="flex items-start gap-2 text-xs">
                      <ArrowUpCircle className="w-3.5 h-3.5 text-primary/70 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <span className="font-semibold text-foreground">
                          {language === 'bn' && c.bnTitle ? c.bnTitle : c.title}:
                        </span>{' '}
                        <span className="text-muted-foreground">
                          {language === 'bn' && c.bnDescription ? c.bnDescription : c.description}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </EnterpriseModal>
  );
};

export default WhatsNewModal;
