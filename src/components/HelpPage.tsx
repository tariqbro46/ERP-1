import React, { useState, useMemo, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart2,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  CornerDownRight,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Keyboard,
  Layers,
  LayoutGrid,
  Lightbulb,
  Link2,
  Monitor,
  Package,
  Printer,
  Rocket,
  Search,
  Settings,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Users,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  HELP_DOCS,
  DOC_SCREENSHOTS,
  DOCS_SCREENSHOTS_UPDATED_EVENT,
  normalizeScreenshotUrl,
  readStoredScreenshots,
  DocCategory,
  DocSubSection,
} from '../constants/helpContent';
import { LATEST_VERSION } from '../data/releaseNotes';
import { cn } from '../lib/utils';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { Navbar } from './landing/Navbar';
import { Footer } from './landing/Footer';
import ScreenshotManagerModal from './ScreenshotManagerModal';
import { AppScreenshotCard } from './AppScreenshotCard';

const isFounderOnlySection = (sec: DocSubSection) =>
  sec.id === 'set-screenshots' ||
  sec.id === 'faq-custom-screenshots' ||
  sec.planBadge === 'Founder Only';

function KeyCap({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center font-mono tabular-nums text-[11px] font-semibold px-1.5 py-0.5 rounded border border-border bg-muted text-foreground shadow-2xs',
        className
      )}
    >
      {children}
    </kbd>
  );
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripMarkdownTokens(text: string): string {
  return text.replace(/^###\s+/gm, '').replace(/\*\*(.*?)\*\*/g, '$1');
}

function highlightMatch(text: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const regex = new RegExp(`(${escapeRegExp(trimmed)})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark
        key={i}
        className="bg-amber-200/80 dark:bg-amber-500/30 text-foreground rounded-xs px-0.5 font-semibold"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  if (parts.length <= 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold text-foreground">
        {part}
      </strong>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

function renderFormattedDocContent(rawContent: string): React.ReactNode {
  const blocks = rawContent
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-4">
      {blocks.map((block, bIdx) => {
        const lines = block
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length === 0) return null;

        const headingLine = lines[0].startsWith('### ') ? lines[0].slice(4).trim() : null;
        const bodyLines = headingLine ? lines.slice(1) : lines;

        const hasListOrNumbered = bodyLines.some(
          (line) => /^-\s+/.test(line) || /^[0-9০-৯]+[.)]\s+/.test(line)
        );

        return (
          <div key={bIdx} className="space-y-2.5">
            {headingLine && (
              <h4 className="font-bold text-foreground text-xs sm:text-[14px] tracking-tight pt-2 first:pt-0 pb-1.5 border-b border-border">
                {headingLine}
              </h4>
            )}

            {hasListOrNumbered ? (
              <div className="space-y-2">
                {bodyLines.map((line, lIdx) => {
                  const bulletMatch = line.match(/^-\s+(.*)$/);
                  const numberedMatch = line.match(/^([0-9০-৯]+)[.)]\s+(.*)$/);

                  if (bulletMatch) {
                    return (
                      <div
                        key={lIdx}
                        className="flex items-start gap-2.5 text-xs sm:text-[13.5px] text-foreground/85 leading-relaxed pl-1"
                      >
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 mt-2"
                        />
                        <span>{renderInlineBold(bulletMatch[1])}</span>
                      </div>
                    );
                  }

                  if (numberedMatch) {
                    const numLabel = numberedMatch[1];
                    const itemBody = numberedMatch[2];
                    const colonIdx = itemBody.indexOf(':');
                    const hasPrefixLabel = colonIdx > 0 && colonIdx < 52;

                    return (
                      <div
                        key={lIdx}
                        className="flex items-start gap-2.5 text-xs sm:text-[13.5px] text-foreground/85 leading-relaxed"
                      >
                        <span className="min-w-[20px] h-5 px-1 rounded bg-muted border border-border text-foreground font-mono text-[10.5px] font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                          {numLabel}
                        </span>
                        <span>
                          {hasPrefixLabel ? (
                            <>
                              <strong className="font-semibold text-foreground">
                                {itemBody.slice(0, colonIdx + 1)}
                              </strong>
                              {renderInlineBold(itemBody.slice(colonIdx + 1))}
                            </>
                          ) : (
                            renderInlineBold(itemBody)
                          )}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <p
                      key={lIdx}
                      className="text-xs sm:text-[14px] text-foreground/85 leading-[1.75]"
                    >
                      {renderInlineBold(line)}
                    </p>
                  );
                })}
              </div>
            ) : (
              bodyLines.map((line, lIdx) => (
                <p
                  key={lIdx}
                  className="text-foreground/85 text-xs sm:text-[14px] leading-[1.75]"
                >
                  {renderInlineBold(line)}
                </p>
              ))
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function HelpPage() {
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const { appIdentity, appVersion } = useSettings();
  const { isFounder, user } = useAuth();

  const activeLang: 'en' | 'bn' = language === 'bn' ? 'bn' : 'en';
  const isBn = activeLang === 'bn';

  const appName = appIdentity?.appName || 'TallyFlow ERP';
  const resolvedVersion = (appVersion || LATEST_VERSION || 'v1.9.9.54-alpha.1').startsWith('v')
    ? appVersion || LATEST_VERSION || 'v1.9.9.54-alpha.1'
    : `v${appVersion || LATEST_VERSION || '1.9.9.54-alpha.1'}`;

  // When signed in, offer the clean in-app Enterprise Workbench shell by default with option to view classic/public shell
  const [preferClassicShell, setPreferClassicShell] = useState(false);
  const useInAppWorkbenchShell = Boolean(user) && !preferClassicShell;

  const [searchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState('getting-started');
  const [activeSectionId, setActiveSectionId] = useState<string>('gs-interface');
  const [mobileChaptersOpen, setMobileChaptersOpen] = useState(false);
  const [isScreenshotModalOpen, setIsScreenshotModalOpen] = useState(false);
  const [screenshotRefreshTick, setScreenshotRefreshTick] = useState(0);
  const [storedScreenshots, setStoredScreenshots] = useState<Record<string, string>>(() =>
    readStoredScreenshots()
  );
  const [feedbackGiven, setFeedbackGiven] = useState<Record<string, 'yes' | 'no'>>({});

  useEffect(() => {
    const sync = () => setStoredScreenshots(readStoredScreenshots());
    sync();
    window.addEventListener(DOCS_SCREENSHOTS_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(DOCS_SCREENSHOTS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [screenshotRefreshTick, isScreenshotModalOpen]);

  const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
    rocket: Rocket,
    'book-open': BookOpen,
    'file-text': FileText,
    package: Package,
    users: Users,
    'bar-chart-2': BarChart2,
    keyboard: Keyboard,
    'help-circle': HelpCircle,
    settings: Settings,
    layers: Layers,
  };

  // Gate Founder-only documentation sections cleanly from non-founder visitors
  const visibleDocs = useMemo(() => {
    if (isFounder) return HELP_DOCS;
    return HELP_DOCS.map((cat) => ({
      ...cat,
      sections: cat.sections.filter((sec) => !isFounderOnlySection(sec)),
    })).filter((cat) => cat.sections.length > 0);
  }, [isFounder]);

  const activeCategory = useMemo(() => {
    return visibleDocs.find((cat) => cat.id === activeCategoryId) || visibleDocs[0];
  }, [visibleDocs, activeCategoryId]);

  useEffect(() => {
    const targetSectionParam = searchParams.get('section');
    if (!targetSectionParam) return;
    for (const cat of visibleDocs) {
      if (cat.id === targetSectionParam && cat.sections.length > 0) {
        setActiveCategoryId(cat.id);
        setActiveSectionId(cat.sections[0].id);
        return;
      }
      const found = cat.sections.find((s) => s.id === targetSectionParam);
      if (found) {
        setActiveCategoryId(cat.id);
        setActiveSectionId(found.id);
        return;
      }
    }
  }, [searchParams, visibleDocs]);

  useEffect(() => {
    if (activeCategory && activeCategory.sections.length > 0) {
      const sectionExists = activeCategory.sections.some((s) => s.id === activeSectionId);
      if (!sectionExists) {
        setActiveSectionId(activeCategory.sections[0].id);
      }
    }
  }, [activeCategoryId, activeCategory, activeSectionId]);

  const activeSection = useMemo(() => {
    if (!activeCategory) return null;
    return (
      activeCategory.sections.find((s) => s.id === activeSectionId) ||
      activeCategory.sections[0] ||
      null
    );
  }, [activeCategory, activeSectionId]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];

    const query = searchQuery.toLowerCase();
    const matches: { category: DocCategory; section: DocSubSection }[] = [];

    visibleDocs.forEach((cat) => {
      cat.sections.forEach((sec) => {
        const titleMatch = (isBn ? sec.bnTitle : sec.title).toLowerCase().includes(query);
        const contentMatch = (isBn ? sec.bnContent : sec.content).toLowerCase().includes(query);
        const whereMatch = ((isBn ? sec.bnWhereToFind : sec.whereToFind) || '')
          .toLowerCase()
          .includes(query);
        const pointsMatch =
          (isBn ? sec.bnPoints : sec.points)?.some((pt) => pt.toLowerCase().includes(query)) ||
          false;
        const fieldsMatch =
          sec.fields?.some(
            (f) =>
              (isBn ? f.bnName : f.name).toLowerCase().includes(query) ||
              (isBn ? f.bnDescription : f.description).toLowerCase().includes(query)
          ) || false;

        if (titleMatch || contentMatch || whereMatch || pointsMatch || fieldsMatch) {
          matches.push({ category: cat, section: sec });
        }
      });
    });

    return matches;
  }, [searchQuery, isBn, visibleDocs]);

  const handleFeedback = (sectionId: string, value: 'yes' | 'no') => {
    setFeedbackGiven((prev) => ({ ...prev, [sectionId]: value }));
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT';

      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !isInputFocused)) {
        e.preventDefault();
        const searchInput = document.getElementById('docs-search-input');
        searchInput?.focus();
      } else if (e.key === 'Escape' && searchQuery) {
        setSearchQuery('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchQuery]);

  const isSearching = searchQuery.trim().length > 0;

  const allSectionsWithCat = useMemo(() => {
    const list: { category: DocCategory; section: DocSubSection }[] = [];
    visibleDocs.forEach((cat) => {
      cat.sections.forEach((sec) => {
        list.push({ category: cat, section: sec });
      });
    });
    return list;
  }, [visibleDocs]);

  const currentFlatIndex = useMemo(() => {
    return allSectionsWithCat.findIndex((item) => item.section.id === activeSectionId);
  }, [allSectionsWithCat, activeSectionId]);

  const prevSection = currentFlatIndex > 0 ? allSectionsWithCat[currentFlatIndex - 1] : null;
  const nextSection =
    currentFlatIndex < allSectionsWithCat.length - 1 ? allSectionsWithCat[currentFlatIndex + 1] : null;

  const scrollToAnchor = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const selectTopic = (categoryId: string, sectionId?: string) => {
    const targetCat = visibleDocs.find((c) => c.id === categoryId) || visibleDocs[0];
    const resolvedSectionId = sectionId || targetCat?.sections[0]?.id || '';
    if (targetCat) {
      setActiveCategoryId(targetCat.id);
    }
    if (resolvedSectionId) {
      setActiveSectionId(resolvedSectionId);
    }
    setSearchQuery('');
    setMobileChaptersOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resolvedScreenshot = useMemo(() => {
    if (!activeSection) return null;

    const customSrc = normalizeScreenshotUrl(
      storedScreenshots[activeSection.id] || storedScreenshots[activeCategoryId]
    );
    const registryEntry =
      DOC_SCREENSHOTS[activeSection.id] || DOC_SCREENSHOTS[activeCategoryId] || null;

    const src =
      customSrc ||
      normalizeScreenshotUrl(activeSection.screenshotSrc) ||
      normalizeScreenshotUrl(registryEntry?.src);
    if (!src) return null;

    const sectionTitle = isBn ? activeSection.bnTitle : activeSection.title;
    const defaultCaption = t('docs.screenshot.defaultCaption', {
      title: sectionTitle,
      appName,
    });

    const alt = isBn
      ? activeSection.screenshotBnAlt || registryEntry?.bnAlt || sectionTitle
      : activeSection.screenshotAlt || registryEntry?.alt || sectionTitle;

    const caption = isBn
      ? activeSection.screenshotBnCaption || registryEntry?.bnCaption || defaultCaption
      : activeSection.screenshotCaption || registryEntry?.caption || defaultCaption;

    const route = activeSection.path || registryEntry?.route || `/${activeCategoryId}`;

    return { src, alt, caption, route };
  }, [activeSection, activeCategoryId, storedScreenshots, isBn, appName, t]);

  return (
    <div
      className="min-h-screen flex flex-col bg-background text-foreground selection:bg-primary/15 selection:text-foreground"
      style={{ fontFamily: "'DM Sans', 'Hind Siliguri', sans-serif" }}
    >
      {useInAppWorkbenchShell ? (
        <header className="sticky top-0 z-30 h-14 border-b border-border bg-card/95 backdrop-blur-sm px-4 sm:px-6 flex items-center justify-between gap-3 print:hidden">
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
              <span className="font-bold text-foreground truncate">{appName}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{resolvedVersion}</span>
              <span aria-hidden="true">·</span>
              <span className="text-primary font-semibold truncate">{t('docs.badgeLabel')}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/release-notes"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-primary" />
              <span>{t('nav.item.releaseNotes')}</span>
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
          className="pointer-events-none absolute inset-0 opacity-35 dark:opacity-20 print:hidden"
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
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 border-b border-border print:hidden">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono font-medium uppercase tracking-[0.12em] text-muted-foreground">
              <span className="text-foreground font-semibold">{appName}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{resolvedVersion}</span>
              <span aria-hidden="true">·</span>
              <span>{t('docs.metaTrail')}</span>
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
                <span className="text-foreground font-medium">{t('docs.badgeLabel')}</span>
              </nav>
            </div>
          </div>

          {/* Editorial Docs Header + Quick Search & Utility Controls */}
          <header className="pt-7 sm:pt-9 pb-7 border-b border-border flex flex-col lg:flex-row lg:items-end justify-between gap-6 print:hidden">
            <div className="max-w-2xl">
              <p className="text-[11.5px] font-mono uppercase tracking-[0.14em] text-primary font-semibold">
                {t('docs.eyebrow')}
              </p>
              <h1
                className="mt-2 font-bold tracking-[-0.03em] text-foreground leading-[1.09]"
                style={{
                  fontFamily: "'Plus Jakarta Sans', 'Hind Siliguri', sans-serif",
                  fontSize: 'clamp(1.75rem, 3.2vw, 2.65rem)',
                  textWrap: 'balance',
                }}
              >
                {t('docs.pageHeading', { appName })}
              </h1>
              <p className="mt-2.5 text-sm sm:text-[15px] text-muted-foreground leading-relaxed">
                {t('docs.pageSubheading')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
              <div className="relative flex-1 sm:w-72 min-w-[220px]">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <input
                  id="docs-search-input"
                  type="text"
                  placeholder={t('docs.searchPlaceholder')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-12 py-2 bg-card border border-border rounded-lg text-xs text-foreground placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-hidden transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    ESC
                  </button>
                )}
              </div>

              {isFounder && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsScreenshotModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-primary" />
                    <span>{t('docs.screenshotsBtn')}</span>
                  </button>
                  <Link
                    to="/founder-desk"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-primary/30 bg-primary/10 hover:bg-primary/15 text-xs font-semibold text-primary transition-colors shrink-0 whitespace-nowrap"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{t('founderDesk.openFromDocsBtn')}</span>
                  </Link>
                </>
              )}

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                title={t('docs.printTitle')}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('docs.printBtn')}</span>
              </button>
            </div>
          </header>

          {/* Mobile / Tablet Collapsible Chapter & Topic Selector */}
          {!isSearching && (
            <div className="lg:hidden pt-6 print:hidden">
              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setMobileChaptersOpen((prev) => !prev)}
                  aria-expanded={mobileChaptersOpen}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-muted-foreground block">
                      {t('docs.mobileChapterLabel')}
                    </span>
                    <span className="text-xs font-bold text-foreground truncate block mt-0.5">
                      {isBn ? activeCategory.bnTitle : activeCategory.title}
                      {activeSection ? ` · ${isBn ? activeSection.bnTitle : activeSection.title}` : ''}
                    </span>
                  </div>
                  <ChevronDown
                    className={cn(
                      'w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-150',
                      mobileChaptersOpen && 'rotate-180'
                    )}
                  />
                </button>

                {mobileChaptersOpen && (
                  <div className="border-t border-border p-3 space-y-2 max-h-80 overflow-y-auto">
                    {visibleDocs.map((cat, cIdx) => {
                      const Icon = iconMap[cat.iconName] || BookOpen;
                      const isSelectedCat = cat.id === activeCategoryId;
                      return (
                        <div key={cat.id} className="space-y-1">
                          <button
                            type="button"
                            onClick={() => selectTopic(cat.id)}
                            className={cn(
                              'w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs font-semibold transition-colors cursor-pointer',
                              isSelectedCat
                                ? 'bg-primary text-primary-foreground'
                                : 'text-foreground/80 hover:bg-muted'
                            )}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span className="text-[10px] font-mono opacity-70 tabular-nums shrink-0">
                                {String(cIdx + 1).padStart(2, '0')}
                              </span>
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{isBn ? cat.bnTitle : cat.title}</span>
                            </span>
                            <span className="text-[10px] font-mono opacity-75 shrink-0 ml-2 tabular-nums">
                              {String(cat.sections.length).padStart(2, '0')}
                            </span>
                          </button>

                          {isSelectedCat && (
                            <div className="pl-4 space-y-1">
                              {cat.sections.map((sec) => {
                                const isSecActive = sec.id === activeSectionId;
                                return (
                                  <button
                                    key={sec.id}
                                    type="button"
                                    onClick={() => selectTopic(cat.id, sec.id)}
                                    className={cn(
                                      'w-full text-left px-2.5 py-1.5 rounded-md text-[11.5px] transition-colors cursor-pointer',
                                      isSecActive
                                        ? 'bg-primary/15 text-primary font-semibold'
                                        : 'text-muted-foreground hover:text-foreground'
                                    )}
                                  >
                                    {isBn ? sec.bnTitle : sec.title}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Main Workbench Grid */}
          <div className="pt-8 lg:pt-9 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* LEFT SIDEBAR: Sticky Chapters & Sections */}
            {!isSearching && (
              <aside
                className={cn(
                  'hidden lg:block lg:col-span-3 lg:sticky rounded-xl border border-border bg-card overflow-hidden print:hidden',
                  useInAppWorkbenchShell ? 'lg:top-20' : 'lg:top-24'
                )}
              >
                <div className="px-4 py-3.5 border-b border-border flex items-center justify-between bg-muted/30">
                  <div>
                    <span className="text-[11px] font-mono font-bold uppercase tracking-[0.12em] text-muted-foreground block">
                      {t('docs.chaptersHeading')}
                    </span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {t('docs.chaptersSub')}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                    {visibleDocs.length}
                  </span>
                </div>

                <nav
                  aria-label={t('docs.chaptersAriaLabel')}
                  className="p-2.5 space-y-1 max-h-[calc(100vh-14rem)] overflow-y-auto no-scrollbar"
                >
                  {visibleDocs.map((cat, cIdx) => {
                    const Icon = iconMap[cat.iconName] || BookOpen;
                    const isSelectedCat = cat.id === activeCategoryId;

                    return (
                      <div key={cat.id} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => selectTopic(cat.id)}
                          className={cn(
                            'w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors cursor-pointer group',
                            isSelectedCat
                              ? 'bg-muted border border-border text-foreground font-semibold'
                              : 'border border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground font-medium'
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[10px] font-mono text-muted-foreground tabular-nums shrink-0">
                              {String(cIdx + 1).padStart(2, '0')}
                            </span>
                            <Icon
                              className={cn(
                                'w-3.5 h-3.5 shrink-0',
                                isSelectedCat
                                  ? 'text-primary'
                                  : 'text-muted-foreground group-hover:text-foreground'
                              )}
                            />
                            <span className="text-xs truncate">
                              {isBn ? cat.bnTitle : cat.title}
                            </span>
                          </div>
                          {cat.badge && (
                            <span className="text-[10px] font-mono text-muted-foreground shrink-0 ml-2">
                              {cat.badge}
                            </span>
                          )}
                        </button>

                        {isSelectedCat && (
                          <div className="pl-3 ml-3.5 py-0.5 space-y-0.5 border-l border-border">
                            {cat.sections.map((sec) => {
                              const isSectionActive = sec.id === activeSectionId;
                              return (
                                <button
                                  key={sec.id}
                                  type="button"
                                  onClick={() => selectTopic(cat.id, sec.id)}
                                  className={cn(
                                    'w-full text-left px-2.5 py-1.5 rounded-md text-[11.5px] transition-colors flex items-center justify-between gap-2 cursor-pointer',
                                    isSectionActive
                                      ? 'bg-primary text-primary-foreground font-semibold'
                                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/60 font-medium'
                                  )}
                                >
                                  <span className="truncate">
                                    {isBn ? sec.bnTitle : sec.title}
                                  </span>
                                  {sec.hotkey && (
                                    <span
                                      className={cn(
                                        'text-[10px] font-mono shrink-0 tabular-nums',
                                        isSectionActive
                                          ? 'text-primary-foreground/85'
                                          : 'text-muted-foreground'
                                      )}
                                    >
                                      {sec.hotkey}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </nav>
              </aside>
            )}

            {/* CENTER / MAIN DOCUMENTATION CONTENT */}
            <div
              className={cn(
                isSearching ? 'lg:col-span-12' : 'lg:col-span-9 xl:col-span-7',
                'min-w-0'
              )}
            >
              <AnimatePresence mode="wait">
                {isSearching ? (
                  <motion.div
                    key="search-view"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.15 }}
                    className="space-y-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                      <div>
                        <h2 className="text-sm font-bold text-foreground tabular-nums">
                          {t('docs.searchResultsCount', {
                            count: searchResults.length,
                            query: searchQuery,
                          })}
                        </h2>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {t('docs.searchResultsHint')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="text-xs font-semibold text-primary hover:underline px-3 py-1.5 rounded-lg border border-border bg-card cursor-pointer"
                      >
                        {t('docs.clearSearch')}
                      </button>
                    </div>

                    {searchResults.length > 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {searchResults.map(({ category, section }, idx) => {
                          const catTitle = isBn ? category.bnTitle : category.title;
                          const secTitle = isBn ? section.bnTitle : section.title;
                          const cleanExcerpt = stripMarkdownTokens(
                            isBn ? section.bnContent : section.content
                          );
                          const whereLabel = isBn ? section.bnWhereToFind : section.whereToFind;

                          return (
                            <button
                              key={`${category.id}-${section.id}-${idx}`}
                              type="button"
                              onClick={() => selectTopic(category.id, section.id)}
                              className="text-left bg-card rounded-xl border border-border p-5 hover:border-primary/50 transition-colors cursor-pointer space-y-2.5 group"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-muted-foreground">
                                <span className="text-primary font-semibold truncate">
                                  {highlightMatch(catTitle, searchQuery)}
                                </span>
                                {section.hotkey && (
                                  <KeyCap className="shrink-0">{section.hotkey}</KeyCap>
                                )}
                              </div>

                              <h3 className="font-bold text-foreground text-sm sm:text-base group-hover:text-primary transition-colors">
                                {highlightMatch(secTitle, searchQuery)}
                              </h3>

                              <p className="text-muted-foreground text-xs sm:text-[13px] leading-relaxed line-clamp-3">
                                {highlightMatch(cleanExcerpt, searchQuery)}
                              </p>

                              {whereLabel && (
                                <div className="flex items-center gap-1.5 text-[11.5px] font-mono text-muted-foreground pt-1">
                                  <Compass className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">
                                    {highlightMatch(whereLabel, searchQuery)}
                                  </span>
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-center py-16 bg-card rounded-xl border border-border p-6">
                        <Search className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                        <p className="text-base text-foreground font-bold">
                          {t('docs.noResultsTitle')}
                        </p>
                        <p className="text-xs text-muted-foreground max-w-sm mx-auto mt-1.5 leading-relaxed">
                          {t('docs.noResultsHint')}
                        </p>
                      </div>
                    )}
                  </motion.div>
                ) : activeSection ? (
                  <motion.div
                    key={`${activeCategoryId}-${activeSection.id}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.15 }}
                    className="space-y-7"
                  >
                    {/* Section Metadata & Heading */}
                    <div className="space-y-4 border-b border-border pb-6">
                      <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-mono text-muted-foreground">
                        <button
                          type="button"
                          onClick={() => selectTopic(activeCategory.id)}
                          className="text-primary font-semibold hover:underline cursor-pointer"
                        >
                          {isBn ? activeCategory.bnTitle : activeCategory.title}
                        </button>
                        {activeSection.hotkey && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1.5">
                              <Keyboard className="w-3.5 h-3.5 text-muted-foreground" />
                              <KeyCap>{activeSection.hotkey}</KeyCap>
                            </span>
                          </>
                        )}
                        {activeSection.planBadge && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 dark:text-amber-400 font-semibold">
                              {activeSection.planBadge}
                            </span>
                          </>
                        )}
                        {activeSection.path && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-muted-foreground">{activeSection.path}</span>
                          </>
                        )}
                      </div>

                      <div className="space-y-2">
                        <h2
                          className="text-2xl sm:text-3xl font-bold text-foreground tracking-[-0.025em]"
                          style={{
                            fontFamily: "'Plus Jakarta Sans', 'Hind Siliguri', sans-serif",
                            textWrap: 'balance',
                          }}
                        >
                          {isBn ? activeSection.bnTitle : activeSection.title}
                        </h2>
                        <p className="text-xs sm:text-[13px] text-muted-foreground leading-relaxed">
                          {isBn ? activeCategory.bnDescription : activeCategory.description}
                        </p>
                      </div>

                      {activeSection.whereToFind && (
                        <div className="flex items-start gap-2.5 bg-card border border-border p-3.5 rounded-xl text-xs text-foreground/90">
                          <Compass className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                          <div>
                            <span className="font-mono font-semibold uppercase tracking-[0.1em] text-[10.5px] text-muted-foreground block mb-0.5">
                              {t('docs.whereToFindLabel')}
                            </span>
                            <span className="font-mono font-medium text-foreground">
                              {isBn ? activeSection.bnWhereToFind : activeSection.whereToFind}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Real App Screen Reference */}
                    <div id="doc-screen-reference" className="scroll-mt-24 space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-[11px] font-mono font-semibold uppercase tracking-[0.12em] text-muted-foreground flex items-center gap-1.5">
                          <Monitor className="w-3.5 h-3.5 text-primary" />
                          <span>{t('docs.screenshot.heading')}</span>
                        </h3>
                        {isFounder && (
                          <button
                            type="button"
                            onClick={() => setIsScreenshotModalOpen(true)}
                            className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>{t('docs.screenshot.manage')}</span>
                          </button>
                        )}
                      </div>

                      <AppScreenshotCard
                        src={resolvedScreenshot?.src}
                        alt={
                          resolvedScreenshot?.alt ||
                          (isBn ? activeSection.bnTitle : activeSection.title)
                        }
                        caption={resolvedScreenshot?.caption || t('docs.screenshot.pendingDesc')}
                        route={
                          resolvedScreenshot?.route ||
                          activeSection.path ||
                          `/${activeCategoryId}`
                        }
                        imageContainerClassName="p-3 sm:p-5"
                        imageClassName="max-h-[540px]"
                        fallbackClassName="min-h-[240px] sm:min-h-[320px]"
                      />
                    </div>

                    {/* Main Description & Purpose */}
                    <section
                      id="docs-purpose"
                      className="scroll-mt-24 bg-card rounded-xl border border-border p-6 space-y-4"
                    >
                      <h3 className="font-bold text-foreground text-sm sm:text-base tracking-tight flex items-center gap-2 border-b border-border pb-3">
                        <BookOpen className="w-4 h-4 text-primary" />
                        <span>{t('docs.purposeHeading')}</span>
                      </h3>
                      {renderFormattedDocContent(
                        isBn ? activeSection.bnContent : activeSection.content
                      )}
                    </section>

                    {/* Step-by-Step How-To Action Checklist */}
                    {activeSection.points && activeSection.points.length > 0 && (
                      <section
                        id="docs-steps"
                        className="scroll-mt-24 bg-card rounded-xl border border-border p-6 space-y-4"
                      >
                        <div className="border-b border-border pb-3 flex items-center justify-between gap-2">
                          <h3 className="font-bold text-foreground text-sm sm:text-base tracking-tight flex items-center gap-2">
                            {activeCategory.id === 'shortcuts' ? (
                              <Keyboard className="w-4 h-4 text-primary" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            )}
                            <span>
                              {activeCategory.id === 'shortcuts'
                                ? t('docs.shortcutsRefHeading')
                                : t('docs.howToHeading')}
                            </span>
                          </h3>
                          <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                            {activeSection.points.length}{' '}
                            {activeCategory.id === 'shortcuts'
                              ? t('docs.unitKeys')
                              : t('docs.unitSteps')}
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          {(isBn ? activeSection.bnPoints : activeSection.points)?.map(
                            (point, pIdx) => {
                              const arrowIdx = point.indexOf('->');
                              const isHotkeyRow =
                                activeCategory.id === 'shortcuts' && arrowIdx > 0;

                              if (isHotkeyRow) {
                                const comboText = point.slice(0, arrowIdx).trim();
                                const descText = point.slice(arrowIdx + 2).trim();
                                return (
                                  <div
                                    key={pIdx}
                                    className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 text-xs sm:text-[13.5px] text-foreground/85 bg-muted/40 p-3.5 rounded-lg border border-border"
                                  >
                                    <div className="sm:w-44 shrink-0">
                                      <KeyCap>{comboText}</KeyCap>
                                    </div>
                                    <span className="leading-relaxed">{descText}</span>
                                  </div>
                                );
                              }

                              const colonIdx = point.indexOf(':');
                              const hasBoldLead = colonIdx > 0 && colonIdx < 52;

                              return (
                                <div
                                  key={pIdx}
                                  className="flex items-start gap-3 text-xs sm:text-[13.5px] text-foreground/85 bg-muted/40 p-3.5 rounded-lg border border-border"
                                >
                                  <span className="w-5 h-5 rounded-md bg-primary text-primary-foreground flex items-center justify-center font-mono font-bold text-[10.5px] shrink-0 mt-0.5 tabular-nums">
                                    {pIdx + 1}
                                  </span>
                                  <span className="leading-relaxed">
                                    {hasBoldLead ? (
                                      <>
                                        <strong className="font-semibold text-foreground">
                                          {point.slice(0, colonIdx + 1)}
                                        </strong>
                                        {point.slice(colonIdx + 1)}
                                      </>
                                    ) : (
                                      point
                                    )}
                                  </span>
                                </div>
                              );
                            }
                          )}
                        </div>
                      </section>
                    )}

                    {/* Option & Field Definitions Reference Table */}
                    {activeSection.fields && activeSection.fields.length > 0 && (
                      <section
                        id="docs-fields"
                        className="scroll-mt-24 bg-card rounded-xl border border-border overflow-hidden"
                      >
                        <div className="p-5 border-b border-border bg-muted/40">
                          <h3 className="font-bold text-foreground text-sm sm:text-base tracking-tight flex items-center gap-2">
                            <Layers className="w-4 h-4 text-primary" />
                            <span>{t('docs.fieldsHeading')}</span>
                          </h3>
                          <p className="text-xs text-muted-foreground mt-1">
                            {t('docs.fieldsSubheading')}
                          </p>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead className="sticky top-0 bg-muted border-b border-border font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">
                              <tr>
                                <th className="px-4 py-3 align-middle">{t('docs.colFieldName')}</th>
                                <th className="px-4 py-3 align-middle">{t('docs.colFieldType')}</th>
                                <th className="px-4 py-3 align-middle">{t('docs.colFieldPurpose')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {activeSection.fields.map((f, fIdx) => (
                                <tr
                                  key={fIdx}
                                  className="hover:bg-muted/30 transition-colors"
                                >
                                  <td className="px-4 py-3 align-middle font-semibold text-foreground whitespace-nowrap">
                                    <div className="flex items-center gap-2">
                                      <span>{isBn ? f.bnName : f.name}</span>
                                      {f.required && (
                                        <span className="text-[10px] font-mono font-semibold text-rose-600 dark:text-rose-400">
                                          · {t('docs.requiredTag')}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 align-middle font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                                    {f.type}
                                  </td>
                                  <td className="px-4 py-3 align-middle text-muted-foreground leading-relaxed">
                                    {isBn ? f.bnDescription : f.description}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </section>
                    )}

                    {/* Real-World Business Example Walkthrough */}
                    {activeSection.example && (
                      <section
                        id="docs-example"
                        className="scroll-mt-24 bg-card rounded-xl border border-border border-l-4 border-l-primary p-6 space-y-4"
                      >
                        <div className="flex items-start gap-2.5 border-b border-border pb-3.5">
                          <Sparkles className="w-4 h-4 text-primary shrink-0 mt-1" />
                          <div>
                            <span className="text-[10.5px] font-mono font-semibold uppercase tracking-[0.12em] text-primary block">
                              {t('docs.caseStudyEyebrow')}
                            </span>
                            <h4 className="font-bold text-sm sm:text-base text-foreground mt-0.5">
                              {isBn ? activeSection.example.bnScenario : activeSection.example.scenario}
                            </h4>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <span className="text-[10.5px] font-mono uppercase tracking-[0.1em] text-muted-foreground block">
                            {t('docs.caseStudyWalkthrough')}
                          </span>
                          {(isBn ? activeSection.example.bnSteps : activeSection.example.steps).map(
                            (step, sIdx) => (
                              <div
                                key={sIdx}
                                className="flex items-start gap-2.5 text-xs sm:text-[13px] text-foreground/85 bg-muted/40 p-3 rounded-lg border border-border"
                              >
                                <CornerDownRight className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                                <span className="leading-relaxed">{step}</span>
                              </div>
                            )
                          )}
                        </div>
                      </section>
                    )}

                    {/* Pro-Tips & Warnings Callouts */}
                    {(activeSection.tip || activeSection.warning) && (
                      <section id="docs-tips" className="scroll-mt-24 space-y-4">
                        {activeSection.tip && (
                          <div className="flex gap-3 bg-primary/5 border border-primary/25 text-foreground p-4 sm:p-5 rounded-xl text-xs sm:text-[13.5px] leading-relaxed">
                            <Lightbulb className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                            <div className="space-y-1">
                              <span className="font-mono font-semibold uppercase tracking-[0.1em] text-[10.5px] text-primary block">
                                {t('docs.proTipHeading')}
                              </span>
                              <p>{isBn ? activeSection.bnTip : activeSection.tip}</p>
                            </div>
                          </div>
                        )}

                        {activeSection.warning && (
                          <div className="flex gap-3 bg-rose-500/5 border border-rose-500/25 text-foreground p-4 sm:p-5 rounded-xl text-xs sm:text-[13.5px] leading-relaxed">
                            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                            <div className="space-y-1">
                              <span className="font-mono font-semibold uppercase tracking-[0.1em] text-[10.5px] text-rose-600 dark:text-rose-400 block">
                                {t('docs.warningHeading')}
                              </span>
                              <p>{isBn ? activeSection.bnWarning : activeSection.warning}</p>
                            </div>
                          </div>
                        )}
                      </section>
                    )}

                    {/* Next & Previous Topic Navigation Footer */}
                    <div className="pt-6 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-4 print:hidden">
                      {prevSection ? (
                        <button
                          type="button"
                          onClick={() => selectTopic(prevSection.category.id, prevSection.section.id)}
                          className="flex items-center gap-3 p-4 rounded-xl border border-border bg-card hover:border-primary/50 text-left transition-colors group cursor-pointer"
                        >
                          <ArrowLeft className="w-4 h-4 text-muted-foreground group-hover:text-primary shrink-0 transition-colors" />
                          <div className="min-w-0">
                            <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-muted-foreground block">
                              {t('docs.prevTopic')}
                            </span>
                            <span className="text-xs font-bold text-foreground truncate block group-hover:text-primary mt-0.5">
                              {isBn ? prevSection.section.bnTitle : prevSection.section.title}
                            </span>
                          </div>
                        </button>
                      ) : (
                        <div />
                      )}

                      {nextSection ? (
                        <button
                          type="button"
                          onClick={() => selectTopic(nextSection.category.id, nextSection.section.id)}
                          className="flex items-center justify-between gap-3 p-4 rounded-xl border border-border bg-card hover:border-primary/50 text-right transition-colors group sm:ml-auto w-full cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-muted-foreground block">
                              {t('docs.nextTopic')}
                            </span>
                            <span className="text-xs font-bold text-foreground truncate block group-hover:text-primary mt-0.5">
                              {isBn ? nextSection.section.bnTitle : nextSection.section.title}
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary shrink-0 transition-colors" />
                        </button>
                      ) : (
                        <div />
                      )}
                    </div>

                    {/* Article Feedback Widget */}
                    <div className="bg-card rounded-xl p-5 border border-border flex flex-col sm:flex-row items-center justify-between gap-4 print:hidden">
                      <div>
                        <p className="text-xs font-bold text-foreground">
                          {t('docs.feedbackQuestion')}
                        </p>
                        <p className="text-[11.5px] text-muted-foreground mt-0.5">
                          {t('docs.feedbackSub')}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {feedbackGiven[activeSection.id] ? (
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                            <Check className="w-3.5 h-3.5" />
                            <span>{t('docs.feedbackThanks')}</span>
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleFeedback(activeSection.id, 'yes')}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-background hover:bg-emerald-500/10 border border-border text-foreground hover:text-emerald-600 dark:hover:text-emerald-400 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <ThumbsUp className="w-3.5 h-3.5" />
                              <span>{t('common.yes')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFeedback(activeSection.id, 'no')}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-background hover:bg-rose-500/10 border border-border text-foreground hover:text-rose-600 dark:hover:text-rose-400 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <ThumbsDown className="w-3.5 h-3.5" />
                              <span>{t('common.no')}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>

            {/* RIGHT RAIL: ON THIS PAGE */}
            {!isSearching && activeSection && (
              <aside
                className={cn(
                  'hidden xl:block xl:col-span-2 xl:sticky space-y-5 print:hidden',
                  useInAppWorkbenchShell ? 'xl:top-20' : 'xl:top-24'
                )}
              >
                <div>
                  <span className="text-[11px] font-mono font-semibold text-muted-foreground uppercase tracking-[0.12em] block mb-3">
                    {t('docs.onThisPage')}
                  </span>
                  <nav className="space-y-1.5 border-t border-border pt-3 text-xs font-medium text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => scrollToAnchor('doc-screen-reference')}
                      className="block w-full text-left py-1 hover:text-primary transition-colors cursor-pointer"
                    >
                      {t('docs.screenshot.heading')}
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollToAnchor('docs-purpose')}
                      className="block w-full text-left py-1 hover:text-primary transition-colors cursor-pointer"
                    >
                      {t('docs.tocPurpose')}
                    </button>
                    {activeSection.points && activeSection.points.length > 0 && (
                      <button
                        type="button"
                        onClick={() => scrollToAnchor('docs-steps')}
                        className="block w-full text-left py-1 hover:text-primary transition-colors cursor-pointer"
                      >
                        {t('docs.tocSteps')}
                      </button>
                    )}
                    {activeSection.fields && activeSection.fields.length > 0 && (
                      <button
                        type="button"
                        onClick={() => scrollToAnchor('docs-fields')}
                        className="block w-full text-left py-1 hover:text-primary transition-colors cursor-pointer"
                      >
                        {t('docs.tocFields')}
                      </button>
                    )}
                    {activeSection.example && (
                      <button
                        type="button"
                        onClick={() => scrollToAnchor('docs-example')}
                        className="block w-full text-left py-1 hover:text-primary transition-colors cursor-pointer"
                      >
                        {t('docs.tocExample')}
                      </button>
                    )}
                    {(activeSection.tip || activeSection.warning) && (
                      <button
                        type="button"
                        onClick={() => scrollToAnchor('docs-tips')}
                        className="block w-full text-left py-1 hover:text-primary transition-colors cursor-pointer"
                      >
                        {t('docs.tocTips')}
                      </button>
                    )}
                  </nav>
                </div>

                <div className="p-4 bg-card rounded-xl border border-border space-y-2">
                  <span className="text-[10.5px] font-mono font-semibold uppercase tracking-[0.12em] text-muted-foreground block">
                    {t('docs.quickShortcutLabel')}
                  </span>
                  <p className="text-[11.5px] text-muted-foreground leading-relaxed">
                    <KeyCap>Alt+V</KeyCap> · {t('nav.voucherEntry')}
                    <br />
                    <KeyCap className="mt-1">Alt+L</KeyCap> · {t('nav.createLedger')}
                  </p>
                </div>
              </aside>
            )}
          </div>
        </div>
      </main>

      {!useInAppWorkbenchShell && <Footer />}

      {isFounder && (
        <ScreenshotManagerModal
          isOpen={isScreenshotModalOpen}
          onClose={() => setIsScreenshotModalOpen(false)}
          lang={activeLang}
          initialCategoryId={activeSection?.id || activeCategoryId}
          onUpdate={() => setScreenshotRefreshTick((n) => n + 1)}
        />
      )}
    </div>
  );
}
