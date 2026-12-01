import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as LucideIcons from 'lucide-react';
import { ArrowLeft, ChevronRight, Layers, Search, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { erpService } from '../services/erpService';
import { NAV_ITEMS } from '../constants/navigation';
import { MenuConfig } from '../types';
import { EditableHeader } from './EditableHeader';
import { cn } from '../lib/utils';

const getGroupAccent = (id: string, groupName: string) => {
  const cleanId = id.toLowerCase();
  const cleanGroup = groupName.toLowerCase();

  if (
    cleanId.includes('account') ||
    cleanId.includes('ledger') ||
    cleanId.includes('financial') ||
    cleanId.includes('accounting') ||
    cleanGroup.includes('account') ||
    cleanGroup.includes('statement')
  ) {
    return 'text-blue-600 dark:text-blue-400';
  }
  if (
    cleanId.includes('stock') ||
    cleanId.includes('item') ||
    cleanId.includes('inventory') ||
    cleanId.includes('godown') ||
    cleanId.includes('location') ||
    cleanGroup.includes('inventory')
  ) {
    return 'text-emerald-600 dark:text-emerald-400';
  }
  if (
    cleanId.includes('pay') ||
    cleanId.includes('employee') ||
    cleanId.includes('attendance') ||
    cleanId.includes('hr') ||
    cleanGroup.includes('payroll')
  ) {
    return 'text-violet-600 dark:text-violet-400';
  }
  return 'text-primary';
};

export const GroupDashboard: React.FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { isSuperAdmin } = useAuth();
  const { groupPageUiStyle = 'workbench' } = useSettings();

  const [menuConfig, setMenuConfig] = useState<MenuConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const desktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const mobileRowRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    let active = true;
    let cached: MenuConfig | null = erpService._menuConfigCache || null;
    if (!cached) {
      try {
        const persisted = localStorage.getItem('swr_system_menu');
        if (persisted) {
          cached = JSON.parse(persisted) as MenuConfig;
        }
      } catch (e) {}
    }

    if (cached) {
      setMenuConfig(cached);
      setLoading(false);
      return () => {
        active = false;
      };
    }

    erpService
      .getMenuConfig(false)
      .then((config) => {
        if (active) {
          setMenuConfig(config);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const groupsSource = useMemo(() => {
    if (menuConfig?.groups && menuConfig.groups.length > 0) {
      return menuConfig.groups as Array<any>;
    }
    return NAV_ITEMS as Array<any>;
  }, [menuConfig]);

  const group = useMemo(() => {
    const target = groupId?.toLowerCase() || '';
    return groupsSource.find(
      (g) => g.id === groupId || (g.group && g.group.toLowerCase() === target)
    );
  }, [groupsSource, groupId]);

  const groupTitle = useMemo(() => {
    if (!group) return '';
    return group.groupKey && t(group.groupKey) !== group.groupKey ? t(group.groupKey) : group.group;
  }, [group, t]);

  const getLocalizedItemLabel = (item: any) =>
    item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label;

  const getLocalizedDescription = (item: any) => {
    const exactKey = `reportsWb.desc.${item.id}`;
    const exactTranslated = t(exactKey);
    if (exactTranslated && exactTranslated !== exactKey) return exactTranslated;

    const normalizedId = String(item.id || '').replace(/-sub$/, '');
    const normalizedKey = `reportsWb.desc.${normalizedId}`;
    const normalizedTranslated = t(normalizedKey);
    if (normalizedTranslated && normalizedTranslated !== normalizedKey) return normalizedTranslated;

    return getLocalizedItemLabel(item);
  };

  const filteredItems = useMemo(() => {
    if (!group?.items) return [];
    return (group.items as Array<any>).filter((item) => {
      if (group.id === 'group-reports' || group.group?.toLowerCase() === 'reports') {
        const itemsToHide = [
          'Balance Sheet',
          'Profit & Loss',
          'Stock Summary',
          'Ratio Analysis',
          'Display More Reports',
        ];
        if (itemsToHide.includes(item.label)) return false;
      }

      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      const matchesLabel = (item.label || '').toLowerCase().includes(q);
      const matchesLocalized = item.labelKey ? t(item.labelKey).toLowerCase().includes(q) : false;
      const matchesId = (item.id || '').toLowerCase().includes(q);
      const matchesDesc = getLocalizedDescription(item).toLowerCase().includes(q);
      return matchesLabel || matchesLocalized || matchesId || matchesDesc;
    });
  }, [group, searchQuery, t]);

  useEffect(() => {
    setSelectedIndex(0);
    setHasNavigated(false);
  }, [groupId, searchQuery]);

  useEffect(() => {
    if (selectedIndex >= filteredItems.length && filteredItems.length > 0) {
      setSelectedIndex(0);
    }
  }, [filteredItems.length, selectedIndex]);

  useEffect(() => {
    if (!hasNavigated || groupPageUiStyle === 'classic') return;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const el = isMobile
      ? mobileRowRefs.current[selectedIndex]
      : desktopRowRefs.current[selectedIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, hasNavigated, groupPageUiStyle]);

  useEffect(() => {
    if (groupPageUiStyle === 'classic' || !group) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"]')) {
        return;
      }
      const tag = target?.tagName?.toUpperCase() || '';
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (e.key === '/' && !isEditable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === 'Escape') {
        if (searchQuery) {
          e.preventDefault();
          setSearchQuery('');
          setSelectedIndex(0);
          setHasNavigated(false);
          searchInputRef.current?.focus();
        } else if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.blur();
        }
        return;
      }

      if (filteredItems.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev + 1 < filteredItems.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHasNavigated(true);
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredItems.length - 1));
        return;
      }

      if (
        e.key === 'Enter' &&
        tag !== 'BUTTON' &&
        tag !== 'A' &&
        tag !== 'SELECT' &&
        tag !== 'TEXTAREA'
      ) {
        const item = filteredItems[selectedIndex];
        if (item?.to) {
          e.preventDefault();
          navigate(item.to);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredItems, group, groupPageUiStyle, navigate, searchQuery, selectedIndex]);

  const resolveIcon = (item: any) => {
    if (typeof item.icon === 'string') {
      return (LucideIcons as any)[item.icon] || LucideIcons.Package;
    }
    if (item.icon) return item.icon;
    if (item.iconName && (LucideIcons as any)[item.iconName]) {
      return (LucideIcons as any)[item.iconName];
    }
    return LucideIcons.Package;
  };

  if (loading) {
    return (
      <div className="min-h-full bg-background p-3 sm:p-5">
        <div className="bg-card border border-border rounded-xl divide-y divide-border overflow-hidden">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="px-4 py-3 flex items-center justify-between gap-4 animate-pulse">
              <div className="h-4 bg-muted rounded w-48" />
              <div className="h-4 bg-muted rounded w-20" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!group) {
    return (
      <div className="min-h-full bg-background text-foreground p-6 flex flex-col items-center justify-center">
        <div className="bg-card border border-border rounded-xl p-8 max-w-md w-full text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-muted border border-border flex items-center justify-center mx-auto text-muted-foreground">
            <Layers className="w-5 h-5" />
          </div>
          <h2 className="text-base font-bold text-foreground">{t('groupWb.notFoundTitle')}</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t('groupWb.notFoundDesc')}
          </p>
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="px-3.5 py-2 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
            >
              {t('groupWb.backToReports')}
            </button>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {t('groupWb.backToDashboard')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Classic Card Grid View (preserved with theme tokens + fixed header visibility)
  if (groupPageUiStyle === 'classic') {
    return (
      <div className="flex flex-col min-h-full bg-background text-foreground transition-colors">
        <div className="sticky top-0 z-20 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-6 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="p-2 bg-background border border-border hover:bg-muted rounded-lg transition-colors text-foreground cursor-pointer shrink-0"
                aria-label={t('groupWb.back')}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <EditableHeader
                  pageId={`group_${groupId}`}
                  defaultTitle={groupTitle}
                  defaultSubtitle={t('groupWb.subtitle', { group: groupTitle })}
                />
              </div>
            </div>
            {isSuperAdmin && group.hidden && (
              <span className="text-[11px] font-medium text-muted-foreground">
                {t('groupWb.hidden')}
              </span>
            )}
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder={t('groupWb.searchPlaceholder', { group: groupTitle })}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 pl-9 pr-9 bg-background border border-border focus:border-primary rounded-lg outline-none focus:ring-2 focus:ring-primary/15 transition-all text-xs sm:text-sm text-foreground placeholder:text-muted-foreground"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 p-4 lg:p-6">
          {filteredItems.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {filteredItems.map((item) => {
                const Icon = resolveIcon(item);
                const accent = getGroupAccent(item.id, group.group);
                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    className="flex flex-col p-4 bg-card border border-border hover:border-primary/50 rounded-xl transition-colors text-left group"
                  >
                    <div className="flex items-center gap-3 w-full mb-2">
                      <div className="p-2.5 rounded-lg bg-muted border border-border shrink-0">
                        <Icon className={cn('w-4 h-4', accent)} />
                      </div>
                      <h3 className="font-semibold text-foreground group-hover:text-primary transition-colors text-sm sm:text-base leading-snug truncate">
                        {getLocalizedItemLabel(item)}
                      </h3>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2 flex-1">
                      {getLocalizedDescription(item)}
                    </p>
                    <div className="flex items-center justify-between pt-3 mt-3 border-t border-border/60 text-xs">
                      <span className="font-mono text-[11px] text-muted-foreground truncate">
                        {item.to}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-primary shrink-0">
                        {t('groupWb.open')}
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-2.5">
              <Layers className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
              <p className="text-sm font-semibold text-foreground">
                {t('groupWb.emptyTitle', { query: searchQuery })}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('groupWb.emptyHint', { group: groupTitle })}
              </p>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-3.5 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/15 transition-colors cursor-pointer"
                >
                  {t('groupWb.clearSearch')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Enterprise Ledger & Workbench View (Default)
  return (
    <div className="min-h-full bg-background text-foreground flex flex-col">
      {/* Compact Sticky Header with Visible Breadcrumb, Title, Count & Search */}
      <div className="sticky top-0 z-20 bg-card/95 backdrop-blur-md border-b border-border px-3 py-2.5 sm:px-5 sm:py-3 shrink-0">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
          <div className="min-w-0 shrink-0">
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Link to="/reports" className="hover:text-foreground hover:underline transition-colors">
                {t('nav.reports')}
              </Link>
              <span aria-hidden="true">/</span>
              <span className="truncate">{groupTitle}</span>
            </div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-foreground truncate">
                {groupTitle}
              </h1>
              <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                · {t('groupWb.sectionsCount', { count: filteredItems.length })}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-1 md:max-w-xl md:justify-end min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setHasNavigated(false);
                }}
                placeholder={t('groupWb.searchPlaceholder', { group: groupTitle })}
                className="w-full h-9 bg-background border border-border rounded-lg pl-8 pr-10 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    title={t('groupWb.clearSearch')}
                    className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted-foreground bg-muted border border-border rounded">
                    /
                  </kbd>
                )}
              </div>
            </div>

            <div className="hidden lg:flex items-center gap-1.5 text-[11px] text-muted-foreground shrink-0">
              <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] text-foreground">↑↓</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] text-foreground">Enter</kbd>
            </div>
          </div>
        </div>
      </div>

      {/* Main Workbench Table / Mobile List */}
      <div className="flex-1 p-3 sm:p-5">
        {filteredItems.length > 0 ? (
          <>
            <div className="hidden md:block bg-card border border-border rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-muted/50 border-b border-border sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-12 align-middle">
                        #
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[240px] align-middle">
                        {t('groupWb.col.section')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[280px] align-middle">
                        {t('groupWb.col.description')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-48 align-middle">
                        {t('groupWb.col.route')}
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-24 align-middle">
                        {t('groupWb.col.action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredItems.map((item, idx) => {
                      const Icon = resolveIcon(item);
                      const accent = getGroupAccent(item.id, group.group);
                      const isSelected = selectedIndex === idx;
                      const desc = getLocalizedDescription(item);

                      return (
                        <tr
                          key={item.id}
                          ref={(el) => {
                            desktopRowRefs.current[idx] = el;
                          }}
                          onClick={() => {
                            setSelectedIndex(idx);
                            navigate(item.to);
                          }}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={cn(
                            'cursor-pointer transition-colors',
                            isSelected ? 'bg-primary/10 hover:bg-primary/15' : 'hover:bg-muted/40'
                          )}
                        >
                          <td className="px-3 py-2.5 text-center text-xs font-medium text-muted-foreground tabular-nums align-middle">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-7 h-7 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0">
                                <Icon className={cn('w-3.5 h-3.5', accent)} />
                              </div>
                              <span className="text-xs sm:text-sm font-semibold text-foreground truncate">
                                {getLocalizedItemLabel(item)}
                              </span>
                              {item.hidden && isSuperAdmin && (
                                <span className="text-[10px] text-muted-foreground shrink-0">
                                  · {t('groupWb.hidden')}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-muted-foreground align-middle" title={desc}>
                            <span className="line-clamp-1">{desc}</span>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground align-middle whitespace-nowrap">
                            {item.to}
                          </td>
                          <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                              {t('groupWb.open')}
                              <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="md:hidden bg-card border border-border rounded-xl divide-y divide-border overflow-hidden">
              {filteredItems.map((item, idx) => {
                const Icon = resolveIcon(item);
                const accent = getGroupAccent(item.id, group.group);
                const isSelected = selectedIndex === idx;

                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      mobileRowRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => {
                      setSelectedIndex(idx);
                      navigate(item.to);
                    }}
                    className={cn(
                      'w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors cursor-pointer',
                      isSelected ? 'bg-primary/10' : 'hover:bg-muted/40'
                    )}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className={cn('w-4 h-4', accent)} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-foreground truncate">
                          {getLocalizedItemLabel(item)}
                        </div>
                        <div className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                          {getLocalizedDescription(item)}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-2.5">
            <Layers className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
            <p className="text-sm font-semibold text-foreground">
              {t('groupWb.emptyTitle', { query: searchQuery })}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('groupWb.emptyHint', { group: groupTitle })}
            </p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-3.5 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/15 transition-colors cursor-pointer"
              >
                {t('groupWb.clearSearch')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
