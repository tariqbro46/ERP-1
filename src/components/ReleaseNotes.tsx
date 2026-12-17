import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronRight,
  History,
  LayoutGrid,
  PlusCircle,
  Printer,
  Search,
  Sparkles,
  Wrench,
  Zap,
} from 'lucide-react';
import { RELEASE_NOTES, LATEST_VERSION } from '../data/releaseNotes';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_APP_BRANDING, escapeHtml } from '../constants/appIdentity';
import { cn } from '../lib/utils';
import { executePrint, PRINT_FONTS_LINK_TAG } from '../utils/printUtils';
import { ReleaseManagerModal } from './ReleaseManagerModal';
import { Navbar } from './landing/Navbar';
import { Footer } from './landing/Footer';

export function ReleaseNotes() {
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const isBn = language === 'bn';
  const { appIdentity, appVersion } = useSettings();
  const { isFounder, user } = useAuth();

  const appDisplayName = appIdentity?.appName || DEFAULT_APP_BRANDING.appName;
  const resolvedVersion = (appVersion || LATEST_VERSION || 'v1.9.9.54-alpha.1').startsWith('v')
    ? appVersion || LATEST_VERSION || 'v1.9.9.54-alpha.1'
    : `v${appVersion || LATEST_VERSION || '1.9.9.54-alpha.1'}`;

  const [preferClassicShell, setPreferClassicShell] = useState(false);
  const useInAppWorkbenchShell = Boolean(user) && !preferClassicShell;

  const [selectedVersion, setSelectedVersion] = useState<string>(LATEST_VERSION);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | 'new' | 'improvements' | 'fixes'>('all');
  const [isReleaseModalOpen, setIsReleaseModalOpen] = useState(false);

  const activeRelease = useMemo(() => {
    return RELEASE_NOTES.find((r) => r.version === selectedVersion) || RELEASE_NOTES[0];
  }, [selectedVersion]);

  const filteredRelease = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();

    const matchesSearch = (item: any) => {
      if (!term) return true;
      return (
        item.title.toLowerCase().includes(term) ||
        item.bnTitle.toLowerCase().includes(term) ||
        item.description.toLowerCase().includes(term) ||
        item.bnDescription.toLowerCase().includes(term) ||
        (item.module && item.module.toLowerCase().includes(term))
      );
    };

    const newFeatures =
      activeCategory === 'all' || activeCategory === 'new'
        ? activeRelease.newFeatures.filter(matchesSearch)
        : [];

    const improvements =
      activeCategory === 'all' || activeCategory === 'improvements'
        ? activeRelease.improvements.filter(matchesSearch)
        : [];

    const bugFixes =
      activeCategory === 'all' || activeCategory === 'fixes'
        ? activeRelease.bugFixes.filter(matchesSearch)
        : [];

    return {
      newFeatures,
      improvements,
      bugFixes,
      total: newFeatures.length + improvements.length + bugFixes.length,
    };
  }, [activeRelease, searchTerm, activeCategory]);

  const handlePrint = () => {
    const safeAppName = escapeHtml(appDisplayName);
    const safeVersion = escapeHtml(activeRelease.version);
    const pageHeading = escapeHtml(t('nav.item.releaseNotes'));
    const releaseTitle = escapeHtml(isBn ? activeRelease.bnTitle || activeRelease.title : activeRelease.title);
    const releaseSummary = escapeHtml(isBn ? activeRelease.bnSummary || activeRelease.summary : activeRelease.summary);
    const releaseDateText = escapeHtml(isBn ? activeRelease.bnReleaseDate || activeRelease.releaseDate : activeRelease.releaseDate);
    const categoryLabelMap: Record<typeof activeCategory, string> = {
      all: '',
      new: t('releaseNotes.catNew'),
      improvements: t('releaseNotes.catImprovements'),
      fixes: t('releaseNotes.catFixes'),
    };
    const activeFilters: string[] = [];
    if (activeCategory !== 'all') activeFilters.push(categoryLabelMap[activeCategory]);
    if (searchTerm.trim()) activeFilters.push(`"${searchTerm.trim()}"`);

    const renderSection = (heading: string, cls: string, items: any[], showModule = false) => {
      if (items.length === 0) return '';
      return `
        <h3 class="${cls}">${escapeHtml(heading)} (${items.length})</h3>
        <ul>
          ${items
            .map((item) => {
              const title = escapeHtml(isBn ? item.bnTitle || item.title : item.title);
              const desc = escapeHtml(isBn ? item.bnDescription || item.description : item.description);
              const mod = showModule && item.module ? ` (${escapeHtml(item.module)})` : '';
              return `
                <li>
                  <strong>${title}</strong>${mod}<br/>
                  <div class="desc">${desc}</div>
                </li>
              `;
            })
            .join('')}
        </ul>
      `;
    };

    const bodySections =
      filteredRelease.total > 0
        ? [
            renderSection(t('releaseNotes.sectionNew'), 'new-h3', filteredRelease.newFeatures, true),
            renderSection(t('releaseNotes.sectionImprovements'), 'imp-h3', filteredRelease.improvements),
            renderSection(t('releaseNotes.sectionFixes'), 'fix-h3', filteredRelease.bugFixes),
          ].join('')
        : `<p class="empty">${escapeHtml(t('releaseNotes.noMatches'))}</p>`;

    executePrint(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${pageHeading} ${safeVersion} - ${safeAppName}</title>
          ${PRINT_FONTS_LINK_TAG}
          <style>
            @page {
              size: A4 portrait;
              margin: 12mm 10mm;
              @top-right {
                content: "Page " counter(page) " of " counter(pages);
                font-size: 8.5px;
                font-weight: 600;
                color: #4b5563;
                font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', sans-serif;
              }
            }
            body { font-family: 'Inter', 'Hind Siliguri', 'Noto Sans Bengali', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 20px; color: #0f172a; line-height: 1.55; background: #fff; }
            h1 { color: #1e3a8a; margin: 0 0 4px 0; font-size: 22px; }
            .meta { color: #475569; font-size: 12px; margin-bottom: 16px; }
            .summary { background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px 14px; border-radius: 6px; margin-bottom: 20px; }
            h3 { margin-top: 20px; padding-bottom: 5px; font-size: 15px; border-bottom: 2px solid #e2e8f0; page-break-after: avoid; break-after: avoid; }
            .new-h3 { color: #059669; border-bottom-color: #059669; }
            .imp-h3 { color: #d97706; border-bottom-color: #d97706; }
            .fix-h3 { color: #2563eb; border-bottom-color: #2563eb; }
            ul { padding-left: 20px; margin-top: 8px; }
            li { margin-bottom: 10px; page-break-inside: avoid; break-inside: avoid; }
            .desc { color: #334155; font-size: 12.5px; }
            .empty { color: #64748b; font-style: italic; margin-top: 16px; }
            @media print {
              body { padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            }
          </style>
        </head>
        <body>
          <h1>${safeAppName} - ${pageHeading} (${safeVersion})</h1>
          <div class="meta">
            ${releaseDateText}${activeFilters.length > 0 ? ` &nbsp;|&nbsp; ${escapeHtml(activeFilters.join(' · '))}` : ''}
          </div>
          <div class="summary">
            <strong>${releaseTitle}</strong><br/>
            <span>${releaseSummary}</span>
          </div>
          ${bodySections}
        </body>
      </html>
    `);
  };

  return (
    <div
      className="min-h-screen flex flex-col bg-background text-foreground selection:bg-primary/15 selection:text-foreground"
      style={{ fontFamily: "'DM Sans', 'Hind Siliguri', sans-serif" }}
    >
      {useInAppWorkbenchShell ? (
        <header className="sticky top-0 z-30 h-14 border-b border-border bg-card/95 backdrop-blur-sm px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('docs.backToDashboard')}</span>
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-muted-foreground min-w-0">
              <span className="font-bold text-foreground truncate">{appDisplayName}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{resolvedVersion}</span>
              <span aria-hidden="true">·</span>
              <span className="text-primary font-semibold truncate">{t('nav.item.releaseNotes')}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/instructions"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-primary" />
              <span>{t('docs.badgeLabel')}</span>
            </Link>
            <button
              type="button"
              onClick={() => setPreferClassicShell(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              title={t('docs.switchPublicShell')}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('docs.publicViewBtn')}</span>
            </button>
          </div>
        </header>
      ) : (
        <Navbar />
      )}

      <main
        className={cn(
          'flex-1 pb-24 relative overflow-x-clip',
          useInAppWorkbenchShell ? 'pt-6 sm:pt-8' : 'pt-24 sm:pt-28'
        )}
      >
        {/* Subtle Architectural Hairline Grid matching Enterprise Ledger & Workbench */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-35 dark:opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
            backgroundSize: '72px 72px',
            color: 'var(--border)',
            maskImage: 'radial-gradient(ellipse 85% 65% at 50% 8%, black 30%, transparent 82%)',
            WebkitMaskImage: 'radial-gradient(ellipse 85% 65% at 50% 8%, black 30%, transparent 82%)',
          }}
        />

        <div
          className={cn(
            'relative z-10 mx-auto px-4 sm:px-6 lg:px-8',
            useInAppWorkbenchShell ? 'max-w-[1440px]' : 'max-w-7xl'
          )}
        >
          {/* Top Monospace Metadata Rail + Subtle Breadcrumb */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 border-b border-border">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono font-medium uppercase tracking-[0.12em] text-muted-foreground">
              <span className="text-foreground font-semibold">{appDisplayName}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{resolvedVersion}</span>
              <span aria-hidden="true">·</span>
              <span>{t('releaseNotes.metaLabel')}</span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {user && preferClassicShell && (
                <button
                  type="button"
                  onClick={() => setPreferClassicShell(false)}
                  className="text-[11px] font-mono font-semibold text-primary hover:underline cursor-pointer"
                >
                  {t('docs.workbenchViewBtn')}
                </button>
              )}
              <nav
                aria-label="Breadcrumb"
                className="text-[11.5px] font-mono text-muted-foreground flex items-center gap-1.5"
              >
                <Link
                  to={user ? '/dashboard' : '/'}
                  className="hover:text-foreground transition-colors"
                >
                  {user ? t('nav.dashboard') : t('nav.breadcrumbHome')}
                </Link>
                <span aria-hidden="true">/</span>
                <span className="text-foreground font-medium">
                  {t('nav.item.releaseNotes')}
                </span>
              </nav>
            </div>
          </div>

          {/* Editorial Header & Search Controls */}
          <header className="pt-8 sm:pt-10 pb-8 border-b border-border flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-[11.5px] font-mono uppercase tracking-[0.14em] text-primary font-semibold">
                {t('releaseNotes.eyebrow')}
              </p>
              <h1
                className="mt-2.5 font-bold tracking-[-0.03em] text-foreground leading-[1.09]"
                style={{
                  fontFamily: "'Plus Jakarta Sans', 'Hind Siliguri', sans-serif",
                  fontSize: 'clamp(1.85rem, 3.4vw, 2.9rem)',
                  textWrap: 'balance',
                }}
              >
                {t('releaseNotes.heading')}
              </h1>
              <p className="mt-3 text-sm sm:text-[15px] text-muted-foreground leading-relaxed">
                {t('releaseNotes.subheading')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
              <div className="relative flex-1 sm:w-64 min-w-[200px]">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  placeholder={t('releaseNotes.searchPlaceholder')}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-card border border-border rounded-lg text-xs text-foreground placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-hidden"
                />
              </div>

              {isFounder && (
                <button
                  type="button"
                  onClick={() => setIsReleaseModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>{t('releaseNotes.newReleaseBtn')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors shrink-0 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('releaseNotes.printBtn')}</span>
              </button>
            </div>
          </header>

          {/* Two-Column Release Explorer */}
          <div className="pt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Side: Version Selector */}
            <aside className="lg:col-span-4 rounded-xl border border-border bg-card overflow-hidden">
              <div className="px-4 py-3.5 border-b border-border flex items-center justify-between bg-muted/30">
                <span className="text-xs font-bold text-foreground flex items-center gap-2">
                  <History className="w-4 h-4 text-primary" />
                  <span>{t('releaseNotes.versionsTitle')}</span>
                </span>
                <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                  {t('releaseNotes.versionsCount', { count: RELEASE_NOTES.length })}
                </span>
              </div>

              <div className="p-2.5 space-y-1.5 max-h-[540px] overflow-y-auto no-scrollbar">
                {RELEASE_NOTES.map((rel) => {
                  const isSelected = rel.version === selectedVersion;
                  return (
                    <button
                      key={rel.version}
                      type="button"
                      onClick={() => setSelectedVersion(rel.version)}
                      className={cn(
                        'w-full text-left p-3 rounded-lg transition-colors flex flex-col gap-1 border cursor-pointer',
                        isSelected
                          ? 'bg-primary/10 border-primary/40 text-foreground'
                          : 'bg-transparent border-transparent hover:bg-muted/60 text-muted-foreground'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-mono">
                          <span
                            className={cn(
                              'font-bold tabular-nums',
                              isSelected ? 'text-primary' : 'text-foreground'
                            )}
                          >
                            {rel.version}
                          </span>
                          {rel.isLatest && (
                            <>
                              <span aria-hidden="true" className="text-border">
                                ·
                              </span>
                              <span className="text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400">
                                {t('releaseNotes.latestTag')}
                              </span>
                            </>
                          )}
                        </div>
                        <ChevronRight
                          className={cn(
                            'w-4 h-4 transition-transform',
                            isSelected ? 'text-primary translate-x-0.5' : 'opacity-40'
                          )}
                        />
                      </div>

                      <p className="text-xs font-semibold text-foreground truncate">
                        {isBn ? rel.bnTitle : rel.title}
                      </p>

                      <span className="text-[11px] text-muted-foreground flex items-center gap-1.5 font-mono">
                        <Calendar className="w-3 h-3 opacity-70" />
                        <span>{isBn ? rel.bnReleaseDate : rel.releaseDate}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Right Side: Active Release Ledger */}
            <section className="lg:col-span-8 rounded-xl border border-border bg-card overflow-hidden">
              {/* Selected Release Header */}
              <div className="p-6 border-b border-border bg-muted/25">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-muted-foreground">
                  <span className="font-bold text-foreground tabular-nums">
                    {activeRelease.version}
                  </span>
                  {activeRelease.isLatest && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t('releaseNotes.latestReleaseBadge')}</span>
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{isBn ? activeRelease.bnReleaseDate : activeRelease.releaseDate}</span>
                  </span>
                </div>

                <h2
                  className="mt-2.5 text-xl sm:text-2xl font-bold text-foreground tracking-tight"
                  style={{ fontFamily: "'Plus Jakarta Sans', 'Hind Siliguri', sans-serif" }}
                >
                  {isBn ? activeRelease.bnTitle : activeRelease.title}
                </h2>
                <p className="mt-2 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {isBn ? activeRelease.bnSummary : activeRelease.summary}
                </p>

                {/* Category Filter Segmented Controls */}
                <div className="flex flex-wrap items-center gap-2 mt-5 pt-4 border-t border-border">
                  <button
                    type="button"
                    onClick={() => setActiveCategory('all')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer',
                      activeCategory === 'all'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <span>{t('releaseNotes.catAll')}</span>
                    <span className="font-mono text-[11px] opacity-80 tabular-nums">
                      (
                      {activeRelease.newFeatures.length +
                        activeRelease.improvements.length +
                        activeRelease.bugFixes.length}
                      )
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveCategory('new')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer',
                      activeCategory === 'new'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-muted text-muted-foreground hover:text-emerald-700 dark:hover:text-emerald-400'
                    )}
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>{t('releaseNotes.catNew')}</span>
                    <span className="font-mono text-[11px] opacity-80 tabular-nums">
                      ({activeRelease.newFeatures.length})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveCategory('improvements')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer',
                      activeCategory === 'improvements'
                        ? 'bg-amber-600 text-white'
                        : 'bg-muted text-muted-foreground hover:text-amber-700 dark:hover:text-amber-400'
                    )}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{t('releaseNotes.catImprovements')}</span>
                    <span className="font-mono text-[11px] opacity-80 tabular-nums">
                      ({activeRelease.improvements.length})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveCategory('fixes')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer',
                      activeCategory === 'fixes'
                        ? 'bg-blue-700 text-white'
                        : 'bg-muted text-muted-foreground hover:text-blue-700 dark:hover:text-blue-400'
                    )}
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>{t('releaseNotes.catFixes')}</span>
                    <span className="font-mono text-[11px] opacity-80 tabular-nums">
                      ({activeRelease.bugFixes.length})
                    </span>
                  </button>
                </div>
              </div>

              {/* Changelog Items */}
              <div className="p-6 space-y-8">
                {filteredRelease.total === 0 ? (
                  <div className="text-center py-12 text-muted-foreground">
                    <p className="text-sm font-semibold">{t('releaseNotes.noMatches')}</p>
                  </div>
                ) : (
                  <>
                    {filteredRelease.newFeatures.length > 0 && (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <PlusCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                          <h3 className="text-xs font-mono uppercase font-bold tracking-[0.12em] text-emerald-700 dark:text-emerald-400">
                            {t('releaseNotes.sectionNew')}
                          </h3>
                        </div>

                        <div className="divide-y divide-border rounded-lg border border-border">
                          {filteredRelease.newFeatures.map((item) => (
                            <div key={item.id} className="p-4 space-y-1.5">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <h4 className="text-sm font-bold text-foreground">
                                  {isBn ? item.bnTitle : item.title}
                                </h4>
                                <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground">
                                  {item.badge && <span>{item.badge}</span>}
                                  {item.badge && item.module && <span aria-hidden="true">·</span>}
                                  {item.module && <span>{item.module}</span>}
                                </div>
                              </div>
                              <p className="text-xs sm:text-[13px] text-muted-foreground leading-relaxed">
                                {isBn ? item.bnDescription : item.description}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {filteredRelease.improvements.length > 0 && (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <Zap className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                          <h3 className="text-xs font-mono uppercase font-bold tracking-[0.12em] text-amber-700 dark:text-amber-400">
                            {t('releaseNotes.sectionImprovements')}
                          </h3>
                        </div>

                        <div className="divide-y divide-border rounded-lg border border-border">
                          {filteredRelease.improvements.map((item) => (
                            <div key={item.id} className="p-4 space-y-1.5">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <h4 className="text-sm font-bold text-foreground">
                                  {isBn ? item.bnTitle : item.title}
                                </h4>
                                {item.module && (
                                  <span className="text-[11px] font-mono text-muted-foreground">
                                    {item.module}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs sm:text-[13px] text-muted-foreground leading-relaxed">
                                {isBn ? item.bnDescription : item.description}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {filteredRelease.bugFixes.length > 0 && (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <Wrench className="w-4 h-4 text-primary" />
                          <h3 className="text-xs font-mono uppercase font-bold tracking-[0.12em] text-primary">
                            {t('releaseNotes.sectionFixes')}
                          </h3>
                        </div>

                        <div className="divide-y divide-border rounded-lg border border-border">
                          {filteredRelease.bugFixes.map((item) => (
                            <div key={item.id} className="p-4 space-y-1.5">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />
                                  <h4 className="text-sm font-bold text-foreground">
                                    {isBn ? item.bnTitle : item.title}
                                  </h4>
                                </div>
                                {item.module && (
                                  <span className="text-[11px] font-mono text-muted-foreground">
                                    {item.module}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs sm:text-[13px] text-muted-foreground leading-relaxed pl-5">
                                {isBn ? item.bnDescription : item.description}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        </div>
      </main>

      {!useInAppWorkbenchShell && <Footer />}

      {isFounder && (
        <ReleaseManagerModal
          isOpen={isReleaseModalOpen}
          onClose={() => setIsReleaseModalOpen(false)}
          onPublished={(newVer) => {
            setSelectedVersion(newVer);
          }}
        />
      )}
    </div>
  );
}
