import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  X,
  Search,
  Keyboard,
  FileText,
  Lightbulb,
  ExternalLink,
  ChevronDown,
  HelpCircle,
  AlertTriangle,
  BellRing,
  Sparkles,
  Sliders,
  ArrowRight,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';

export default function SystemGuideFloatingButton() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const {
    showDashboardLowStockAlert = true,
    showDashboardDueAlert = true,
    showDashboardCashBank = false,
    showDashboardTopExpenses = false,
    updateSettings,
  } = useSettings();

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'features' | 'quick' | 'hotkeys'>('features');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    dash: false,
    vouch: false,
    ledger: false,
    item: false,
  });

  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        const clickedTrigger = (event.target as HTMLElement).closest('#system-guide-trigger-btn');
        if (!clickedTrigger) {
          setIsOpen(false);
        }
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const toggleSection = (id: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const sections = useMemo(
    () => [
      {
        id: 'dash',
        title: t('sysGuide.sec.dashTitle'),
        icon: FileText,
        description: t('sysGuide.sec.dashDesc'),
        points: [t('sysGuide.sec.dashPt1'), t('sysGuide.sec.dashPt2')],
      },
      {
        id: 'vouch',
        title: t('sysGuide.sec.vouchTitle'),
        icon: BookOpen,
        description: t('sysGuide.sec.vouchDesc'),
        points: [t('sysGuide.sec.vouchPt1'), t('sysGuide.sec.vouchPt2')],
      },
      {
        id: 'ledger',
        title: t('sysGuide.sec.ledgerTitle'),
        icon: HelpCircle,
        description: t('sysGuide.sec.ledgerDesc'),
        points: [t('sysGuide.sec.ledgerPt1'), t('sysGuide.sec.ledgerPt2')],
      },
      {
        id: 'item',
        title: t('sysGuide.sec.itemTitle'),
        icon: Lightbulb,
        description: t('sysGuide.sec.itemDesc'),
        points: [t('sysGuide.sec.itemPt1'), t('sysGuide.sec.itemPt2')],
      },
    ],
    [t]
  );

  const shortcuts = useMemo(
    () => [
      { key: 'Alt + D', label: t('sysGuide.hk.dashboard') },
      { key: 'Alt + V', label: t('sysGuide.hk.voucher') },
      { key: 'Alt + L', label: t('sysGuide.hk.ledger') },
      { key: 'Alt + I', label: t('sysGuide.hk.inventory') },
      { key: 'Alt + B', label: t('sysGuide.hk.bi') },
      { key: 'Alt + G', label: t('sysGuide.hk.goto') },
      { key: 'Ctrl + K', label: t('sysGuide.hk.search') },
      { key: 'F4 - F10', label: t('sysGuide.hk.switchVoucher') },
      { key: 'Alt + H / ?', label: t('sysGuide.hk.cheatsheet') },
      { key: 'Esc', label: t('sysGuide.hk.closeModal') },
    ],
    [t]
  );

  const filteredSections = useMemo(() => {
    if (!searchQuery.trim()) return sections;
    const q = searchQuery.toLowerCase();
    return sections.filter(
      (sec) =>
        sec.title.toLowerCase().includes(q) ||
        sec.description.toLowerCase().includes(q) ||
        sec.points.some((pt) => pt.toLowerCase().includes(q))
    );
  }, [searchQuery, sections]);

  return (
    <div className="fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-40 select-none">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            ref={panelRef}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.15 }}
            className="absolute bottom-14 right-0 w-[350px] sm:w-[410px] bg-card border border-border rounded-xl shadow-2xl overflow-hidden flex flex-col z-50 text-foreground"
          >
            {/* Header */}
            <div className="px-4 py-3 bg-muted/40 border-b border-border flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-xs sm:text-sm tracking-tight text-foreground leading-none">
                    {t('sysGuide.title')}
                  </h3>
                  <p className="text-[10px] text-muted-foreground mt-1 tracking-wider uppercase font-mono font-semibold">
                    {t('sysGuide.subtitle')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg transition-colors border border-transparent hover:border-border cursor-pointer"
                title={t('sysGuide.dismiss')}
                aria-label={t('sysGuide.dismiss')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tab Switcher */}
            <div className="px-3.5 pt-2.5 pb-2 border-b border-border bg-card">
              <div className="flex bg-muted p-1 rounded-lg w-full border border-border">
                <button
                  type="button"
                  onClick={() => setActiveTab('features')}
                  className={cn(
                    'flex-1 text-center py-1.5 text-[11px] font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer',
                    activeTab === 'features'
                      ? 'bg-background text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Sliders className="w-3.5 h-3.5 text-primary" />
                  <span>{t('sysGuide.tab.features')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('quick')}
                  className={cn(
                    'flex-1 text-center py-1.5 text-[11px] font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer',
                    activeTab === 'quick'
                      ? 'bg-background text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{t('sysGuide.tab.guide')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('hotkeys')}
                  className={cn(
                    'flex-1 text-center py-1.5 text-[11px] font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer',
                    activeTab === 'hotkeys'
                      ? 'bg-background text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  <span>{t('sysGuide.tab.hotkeys')}</span>
                </button>
              </div>
            </div>

            {/* Search Input for Guide Tab */}
            {activeTab === 'quick' && (
              <div className="px-3.5 py-2 border-b border-border bg-muted/20">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('sysGuide.searchPlaceholder')}
                    className="w-full pl-8 pr-3 py-1.5 bg-background border border-border rounded-lg text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>
            )}

            {/* Scrollable Body */}
            <div className="flex-1 max-h-[330px] overflow-y-auto p-3.5 space-y-2.5 scroll-smooth">
              {activeTab === 'quick' ? (
                <div className="space-y-2">
                  {filteredSections.map((sec) => {
                    const isExpanded = expandedSections[sec.id];
                    const Icon = sec.icon;
                    return (
                      <div
                        key={sec.id}
                        className={cn(
                          'border rounded-lg transition-colors overflow-hidden',
                          isExpanded ? 'border-primary/40 bg-primary/5' : 'border-border bg-background'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSection(sec.id)}
                          className="w-full flex items-center justify-between p-2.5 text-left transition-colors hover:bg-muted/40 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5">
                            <div
                              className={cn(
                                'w-7 h-7 rounded-md flex items-center justify-center shrink-0',
                                isExpanded
                                  ? 'bg-primary/15 text-primary'
                                  : 'bg-muted text-muted-foreground'
                              )}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <span className="font-semibold text-xs text-foreground leading-snug">
                              {sec.title}
                            </span>
                          </div>
                          <ChevronDown
                            className={cn(
                              'w-4 h-4 text-muted-foreground transition-transform',
                              isExpanded && 'rotate-180'
                            )}
                          />
                        </button>

                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.15 }}
                            >
                              <div className="px-3 pb-3 pt-2 border-t border-border text-[11px] leading-relaxed text-muted-foreground space-y-2 bg-background">
                                <p>{sec.description}</p>
                                <div className="space-y-1.5 pl-2 border-l-2 border-primary/30">
                                  {sec.points.map((pt, i) => (
                                    <div key={i} className="flex gap-1.5 items-start">
                                      <span className="text-primary text-[10px] mt-0.5">•</span>
                                      <span className="text-foreground/90">{pt}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                  {filteredSections.length === 0 && (
                    <div className="p-8 text-center text-xs text-muted-foreground font-medium">
                      {t('sysGuide.noGuidelinesMatch')}
                    </div>
                  )}
                </div>
              ) : activeTab === 'features' ? (
                <div className="space-y-2.5">
                  <div className="p-2.5 rounded-lg bg-muted/40 border border-border">
                    <span className="text-[11px] font-bold text-foreground block">
                      {t('sysGuide.featuresControlTitle')}
                    </span>
                    <p className="text-[10.5px] text-muted-foreground mt-0.5 leading-relaxed">
                      {t('sysGuide.featuresControlDesc')}
                    </p>
                  </div>

                  {/* Cash vs. Bank Balance Chart Toggle */}
                  <div className="p-3 rounded-lg border border-border bg-background space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                          <Sliders className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <h4 className="text-xs font-semibold text-foreground">
                            {t('sysGuide.toggle.cashBankTitle')}
                          </h4>
                          <span
                            className={cn(
                              'text-[10px] font-mono font-semibold',
                              showDashboardCashBank
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-muted-foreground'
                            )}
                          >
                            {showDashboardCashBank ? t('sysGuide.stateShow') : t('sysGuide.stateHide')}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={showDashboardCashBank}
                        onClick={() =>
                          updateSettings({ showDashboardCashBank: !showDashboardCashBank })
                        }
                        className={cn(
                          'w-10 h-5.5 rounded-full transition-colors relative cursor-pointer shrink-0',
                          showDashboardCashBank ? 'bg-emerald-600' : 'bg-muted-foreground/35'
                        )}
                        title={
                          showDashboardCashBank
                            ? t('sysGuide.toggle.hideCashBank')
                            : t('sysGuide.toggle.showCashBank')
                        }
                      >
                        <div
                          className={cn(
                            'w-4 h-4 rounded-full bg-white transition-transform absolute top-[3px] shadow-xs',
                            showDashboardCashBank ? 'left-[22px]' : 'left-[3px]'
                          )}
                        />
                      </button>
                    </div>
                    <p className="text-[10.5px] text-muted-foreground leading-relaxed">
                      {t('sysGuide.toggle.cashBankDesc')}
                    </p>
                  </div>

                  {/* Top 5 Expenses Chart Toggle */}
                  <div className="p-3 rounded-lg border border-border bg-background space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400">
                          <Sliders className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <h4 className="text-xs font-semibold text-foreground">
                            {t('sysGuide.toggle.topExpensesTitle')}
                          </h4>
                          <span
                            className={cn(
                              'text-[10px] font-mono font-semibold',
                              showDashboardTopExpenses
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-muted-foreground'
                            )}
                          >
                            {showDashboardTopExpenses
                              ? t('sysGuide.stateShow')
                              : t('sysGuide.stateHide')}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={showDashboardTopExpenses}
                        onClick={() =>
                          updateSettings({ showDashboardTopExpenses: !showDashboardTopExpenses })
                        }
                        className={cn(
                          'w-10 h-5.5 rounded-full transition-colors relative cursor-pointer shrink-0',
                          showDashboardTopExpenses ? 'bg-rose-600' : 'bg-muted-foreground/35'
                        )}
                        title={
                          showDashboardTopExpenses
                            ? t('sysGuide.toggle.hideTopExpenses')
                            : t('sysGuide.toggle.showTopExpenses')
                        }
                      >
                        <div
                          className={cn(
                            'w-4 h-4 rounded-full bg-white transition-transform absolute top-[3px] shadow-xs',
                            showDashboardTopExpenses ? 'left-[22px]' : 'left-[3px]'
                          )}
                        />
                      </button>
                    </div>
                    <p className="text-[10.5px] text-muted-foreground leading-relaxed">
                      {t('sysGuide.toggle.topExpensesDesc')}
                    </p>
                  </div>

                  {/* Low Stock Warning Toggle */}
                  <div className="p-3 rounded-lg border border-border bg-background space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400">
                          <AlertTriangle className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <h4 className="text-xs font-semibold text-foreground">
                            {t('sysGuide.toggle.lowStockTitle')}
                          </h4>
                          <span
                            className={cn(
                              'text-[10px] font-mono font-semibold',
                              showDashboardLowStockAlert
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-muted-foreground'
                            )}
                          >
                            {showDashboardLowStockAlert
                              ? t('sysGuide.stateShow')
                              : t('sysGuide.stateHide')}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={showDashboardLowStockAlert}
                        onClick={() =>
                          updateSettings({
                            showDashboardLowStockAlert: !showDashboardLowStockAlert,
                          })
                        }
                        className={cn(
                          'w-10 h-5.5 rounded-full transition-colors relative cursor-pointer shrink-0',
                          showDashboardLowStockAlert ? 'bg-rose-600' : 'bg-muted-foreground/35'
                        )}
                        title={
                          showDashboardLowStockAlert
                            ? t('sysGuide.toggle.hideLowStock')
                            : t('sysGuide.toggle.showLowStock')
                        }
                      >
                        <div
                          className={cn(
                            'w-4 h-4 rounded-full bg-white transition-transform absolute top-[3px] shadow-xs',
                            showDashboardLowStockAlert ? 'left-[22px]' : 'left-[3px]'
                          )}
                        />
                      </button>
                    </div>
                    <p className="text-[10.5px] text-muted-foreground leading-relaxed">
                      {t('sysGuide.toggle.lowStockDesc')}
                    </p>
                  </div>

                  {/* Due Receivables Alert Toggle */}
                  <div className="p-3 rounded-lg border border-border bg-background space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400">
                          <BellRing className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <h4 className="text-xs font-semibold text-foreground">
                            {t('sysGuide.toggle.dueAlertTitle')}
                          </h4>
                          <span
                            className={cn(
                              'text-[10px] font-mono font-semibold',
                              showDashboardDueAlert
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-muted-foreground'
                            )}
                          >
                            {showDashboardDueAlert
                              ? t('sysGuide.stateShow')
                              : t('sysGuide.stateHide')}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={showDashboardDueAlert}
                        onClick={() =>
                          updateSettings({ showDashboardDueAlert: !showDashboardDueAlert })
                        }
                        className={cn(
                          'w-10 h-5.5 rounded-full transition-colors relative cursor-pointer shrink-0',
                          showDashboardDueAlert ? 'bg-amber-600' : 'bg-muted-foreground/35'
                        )}
                        title={
                          showDashboardDueAlert
                            ? t('sysGuide.toggle.hideDueAlert')
                            : t('sysGuide.toggle.showDueAlert')
                        }
                      >
                        <div
                          className={cn(
                            'w-4 h-4 rounded-full bg-white transition-transform absolute top-[3px] shadow-xs',
                            showDashboardDueAlert ? 'left-[22px]' : 'left-[3px]'
                          )}
                        />
                      </button>
                    </div>
                    <p className="text-[10.5px] text-muted-foreground leading-relaxed">
                      {t('sysGuide.toggle.dueAlertDesc')}
                    </p>
                  </div>

                  {/* Release Notes Link */}
                  <div className="p-3 rounded-lg border border-primary/25 bg-primary/5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-primary shrink-0" />
                      <div>
                        <h5 className="text-xs font-semibold text-foreground">
                          {t('sysGuide.whatsNewBannerTitle')}
                        </h5>
                        <p className="text-[10px] text-muted-foreground">
                          {t('sysGuide.whatsNewBannerDesc')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        navigate('/release-notes');
                      }}
                      className="px-2.5 py-1 bg-primary text-primary-foreground rounded-md text-[11px] font-semibold hover:bg-primary/90 transition-colors shrink-0 cursor-pointer"
                    >
                      {t('sysGuide.viewBtn')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <table className="w-full font-mono text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-border text-left">
                        <th className="pb-2 font-semibold uppercase text-[10px] tracking-wider text-muted-foreground align-middle">
                          {t('sysGuide.hkColKey')}
                        </th>
                        <th className="pb-2 font-semibold uppercase text-[10px] tracking-wider text-muted-foreground pl-4 align-middle">
                          {t('sysGuide.hkColAction')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60 text-foreground">
                      {shortcuts.map((sh, idx) => (
                        <tr key={idx} className="hover:bg-muted/30 transition-colors">
                          <td className="py-2 whitespace-nowrap align-middle">
                            <kbd className="px-2 py-0.5 bg-muted border border-border rounded text-[10px] font-semibold font-mono tracking-wide text-foreground">
                              {sh.key}
                            </kbd>
                          </td>
                          <td className="py-2 pl-4 text-[11.5px] font-sans font-medium align-middle">
                            {sh.label}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Open Full Cheatsheet Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      window.dispatchEvent(new CustomEvent('open_keyboard_shortcuts'));
                    }}
                    className="w-full p-2.5 rounded-lg bg-primary/10 hover:bg-primary/15 border border-primary/25 flex items-center justify-between gap-2 text-xs font-semibold text-foreground transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-left">
                      <div className="p-1.5 rounded-md bg-primary text-primary-foreground">
                        <Keyboard className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-primary">
                          {t('sysGuide.fullCheatsheetTitle')}
                        </div>
                        <div className="text-[10px] text-muted-foreground font-medium">
                          {t('sysGuide.fullCheatsheetDesc')}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-primary shrink-0" />
                  </button>
                </div>
              )}
            </div>

            {/* Bottom Actions */}
            <div className="p-2.5 sm:p-3 bg-muted/40 border-t border-border flex items-center justify-between gap-1.5 flex-wrap">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  id="guide-release-notes-btn"
                  onClick={() => {
                    setIsOpen(false);
                    navigate('/release-notes');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-background hover:bg-muted text-foreground border border-border text-[11px] font-semibold rounded-md transition-colors cursor-pointer"
                  title={t('sysGuide.releaseNotesTooltip')}
                >
                  <FileText className="w-3.5 h-3.5 text-primary" />
                  <span>{t('sysGuide.releaseNotesBtn')}</span>
                </button>

                <button
                  type="button"
                  id="guide-whats-new-btn"
                  onClick={() => {
                    setIsOpen(false);
                    window.dispatchEvent(new CustomEvent('open_whats_new'));
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-500/10 hover:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[11px] font-semibold rounded-md transition-colors cursor-pointer"
                  title={t('sysGuide.whatsNewTooltip')}
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{t('sysGuide.whatsNewBtn')}</span>
                </button>
              </div>

              <button
                type="button"
                id="guide-full-guide-btn"
                onClick={() => {
                  setIsOpen(false);
                  navigate('/instructions');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-primary hover:bg-primary/90 text-primary-foreground text-[11px] font-semibold rounded-md transition-colors shrink-0 cursor-pointer"
                title={t('sysGuide.fullGuideTooltip')}
              >
                <span>{t('sysGuide.fullGuideBtn')}</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Primary Floating Trigger Button */}
      <button
        type="button"
        id="system-guide-trigger-btn"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'w-11 h-11 rounded-full shadow-lg hover:shadow-xl flex items-center justify-center transition-all duration-200 select-none relative cursor-pointer border',
          isOpen
            ? 'bg-card text-foreground border-border rotate-90'
            : 'bg-primary text-primary-foreground border-primary/20 hover:bg-primary/90'
        )}
        title={t('sysGuide.triggerTooltip')}
        aria-label={t('sysGuide.triggerTooltip')}
      >
        <BookOpen className="w-5 h-5" />
      </button>
    </div>
  );
}
