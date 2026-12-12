import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Database,
  Loader2,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { DASHBOARD_ITEM } from '../../constants/navigation';

export interface SidebarWorkbenchProps {
  pathname: string;
  safeCompanyName: string;
  safeCompanyLogo: string;
  companyMonogram: string;
  slogan?: string;
  company: any;
  activePlan?: any;
  user: any;
  appNameFallback: string;
  userCompanies: any[];
  isOrgDropdownOpen: boolean;
  onToggleOrgDropdown: () => void;
  onCloseOrgDropdown: () => void;
  orgDropdownRef: React.RefObject<HTMLDivElement | null>;
  isSwitchingOrg: boolean;
  onSwitchCompany: (companyId: string) => void;
  menuLoading: boolean;
  menuGroups: any[];
  expandedGroups: Set<string>;
  onToggleGroup: (groupName: string) => void;
  onExpandAllGroups: () => void;
  onCollapseAllGroups: () => void;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  hasPermission: (permission: string) => boolean;
  isFeatureEnabled: (feature?: string) => boolean;
  isSidebarOpen: boolean;
  onCloseSidebar: () => void;
  isSidebarCollapsed: boolean;
  onSetSidebarCollapsed: (collapsed: boolean) => void;
  onOpenQuotaDashboard: () => void;
  appVersion: string;
  onOpenWhatsNew: () => void;
  onNavigate: (to: string) => void;
}

type NavigableNode =
  | { kind: 'item'; id: string; to: string }
  | { kind: 'group'; id: string; groupName: string };

export const SidebarWorkbench: React.FC<SidebarWorkbenchProps> = ({
  pathname,
  safeCompanyName,
  safeCompanyLogo,
  companyMonogram,
  slogan,
  company,
  activePlan,
  user,
  appNameFallback,
  userCompanies,
  isOrgDropdownOpen,
  onToggleOrgDropdown,
  onCloseOrgDropdown,
  orgDropdownRef,
  isSwitchingOrg,
  onSwitchCompany,
  menuLoading,
  menuGroups,
  expandedGroups,
  onToggleGroup,
  onExpandAllGroups,
  onCollapseAllGroups,
  isAdmin,
  isSuperAdmin,
  hasPermission,
  isFeatureEnabled,
  isSidebarOpen,
  onCloseSidebar,
  isSidebarCollapsed,
  onSetSidebarCollapsed,
  onOpenQuotaDashboard,
  appVersion,
  onOpenWhatsNew,
  onNavigate,
}) => {
  const { t } = useLanguage();
  const sidebarRef = useRef<HTMLElement>(null);
  const filterInputRef = useRef<HTMLInputElement>(null);
  const nodeRefs = useRef<(HTMLElement | null)[]>([]);

  const [filterQuery, setFilterQuery] = useState('');
  const [focusedIdx, setFocusedIdx] = useState(0);
  const [isSidebarFocused, setIsSidebarFocused] = useState(false);

  const effectiveCollapsed = isSidebarCollapsed && !isSidebarOpen;
  const normalizedQuery = filterQuery.trim().toLowerCase();

  const resolveLabel = (labelKey?: string, fallback?: string) => {
    if (labelKey) {
      const translated = t(labelKey);
      if (translated && translated !== labelKey) return translated;
    }
    return fallback || '';
  };

  const quickLinks = useMemo(
    () => [
      {
        id: 'wb-dashboard',
        to: DASHBOARD_ITEM.to,
        icon: DASHBOARD_ITEM.icon,
        label: resolveLabel(DASHBOARD_ITEM.labelKey, DASHBOARD_ITEM.label),
      },
      {
        id: 'wb-bi',
        to: '/business-intelligence',
        icon: BarChart3,
        label: resolveLabel('nav.businessIntelligence', t('sidebarWb.businessIntelligence')),
      },
      {
        id: 'wb-search',
        to: '/search',
        icon: Search,
        label: resolveLabel('common.search', t('sidebarWb.search')),
      },
    ],
    [t]
  );

  const filteredQuickLinks = useMemo(() => {
    if (!normalizedQuery) return quickLinks;
    return quickLinks.filter(
      (q) =>
        q.label.toLowerCase().includes(normalizedQuery) ||
        q.to.toLowerCase().includes(normalizedQuery)
    );
  }, [quickLinks, normalizedQuery]);

  const preparedGroups = useMemo(() => {
    return menuGroups
      .filter((group) => !group.hidden)
      .map((group) => {
        const groupTitle = resolveLabel(group.groupKey, group.group);
        const visibleItems = (group.items || [])
          .filter((item: any) => {
            if (item.hidden) return false;
            if (item.adminOnly && !isAdmin) return false;
            if (item.superAdminOnly && !isSuperAdmin) return false;
            if (item.permission && !hasPermission(item.permission)) return false;
            return true;
          })
          .map((item: any) => ({
            ...item,
            resolvedLabel: resolveLabel(item.labelKey, item.label),
            isSubscribed: !item.feature || isFeatureEnabled(item.feature),
          }));

        if (visibleItems.length === 0) return null;

        if (!normalizedQuery) {
          return {
            ...group,
            groupTitle,
            items: visibleItems,
            isOpen: expandedGroups.has(group.group),
          };
        }

        const groupMatches = groupTitle.toLowerCase().includes(normalizedQuery);
        const matchingItems = groupMatches
          ? visibleItems
          : visibleItems.filter(
              (item: any) =>
                item.resolvedLabel.toLowerCase().includes(normalizedQuery) ||
                (item.label || '').toLowerCase().includes(normalizedQuery) ||
                (item.to || '').toLowerCase().includes(normalizedQuery)
            );

        if (matchingItems.length === 0) return null;

        return {
          ...group,
          groupTitle,
          items: matchingItems,
          isOpen: true,
        };
      })
      .filter(Boolean) as any[];
  }, [
    menuGroups,
    isAdmin,
    isSuperAdmin,
    hasPermission,
    isFeatureEnabled,
    expandedGroups,
    normalizedQuery,
    t,
  ]);

  const { navigableNodes, nodeIndexMap } = useMemo(() => {
    const nodes: NavigableNode[] = [];
    const indexMap = new Map<string, number>();

    filteredQuickLinks.forEach((q) => {
      indexMap.set(q.id, nodes.length);
      nodes.push({ kind: 'item', id: q.id, to: q.to });
    });

    preparedGroups.forEach((group) => {
      if (!normalizedQuery) {
        const gKey = `group:${group.id}`;
        indexMap.set(gKey, nodes.length);
        nodes.push({ kind: 'group', id: gKey, groupName: group.group });
      }
      if (group.isOpen) {
        group.items.forEach((item: any) => {
          const iKey = `item:${group.id}:${item.id}`;
          indexMap.set(iKey, nodes.length);
          nodes.push({ kind: 'item', id: iKey, to: item.to });
        });
      }
    });

    return { navigableNodes: nodes, nodeIndexMap: indexMap };
  }, [filteredQuickLinks, preparedGroups, normalizedQuery]);

  useEffect(() => {
    setFocusedIdx(0);
  }, [normalizedQuery]);

  useEffect(() => {
    if (focusedIdx >= navigableNodes.length && navigableNodes.length > 0) {
      setFocusedIdx(0);
    }
  }, [navigableNodes.length, focusedIdx]);

  // Global Alt+F focuses quick filter; internal sidebar focus handles /, ↑, ↓, Enter, Esc cleanly
  useEffect(() => {
    const isModalOpen = () => {
      if (typeof document === 'undefined') return false;
      return (
        document.body.classList.contains('erp-modal-open') ||
        Boolean(
          document.activeElement?.closest('[role="dialog"], [data-enterprise-modal="true"]')
        )
      );
    };

    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (isModalOpen()) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() || '';
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      // Dedicated Alt+F shortcut to jump into sidebar filter without conflicting with page '/' or input typing
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'f') {
        if (isEditable && target !== filterInputRef.current) return;
        e.preventDefault();
        if (effectiveCollapsed) {
          onSetSidebarCollapsed(false);
          window.setTimeout(() => {
            filterInputRef.current?.focus();
            filterInputRef.current?.select();
          }, 50);
        } else {
          filterInputRef.current?.focus();
          filterInputRef.current?.select();
        }
        return;
      }

      const insideSidebar = Boolean(
        sidebarRef.current && target && sidebarRef.current.contains(target)
      );
      if (!insideSidebar) return;

      if (e.key === '/' && target !== filterInputRef.current && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        if (effectiveCollapsed) {
          onSetSidebarCollapsed(false);
          window.setTimeout(() => {
            filterInputRef.current?.focus();
            filterInputRef.current?.select();
          }, 50);
        } else {
          filterInputRef.current?.focus();
          filterInputRef.current?.select();
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (filterQuery) {
          setFilterQuery('');
          setFocusedIdx(0);
          filterInputRef.current?.focus();
        } else if (target === filterInputRef.current) {
          filterInputRef.current?.blur();
          setIsSidebarFocused(false);
        } else {
          (target as HTMLElement | null)?.blur?.();
          setIsSidebarFocused(false);
          if (isSidebarOpen) onCloseSidebar();
        }
        return;
      }

      if (navigableNodes.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = focusedIdx + 1 < navigableNodes.length ? focusedIdx + 1 : 0;
        setFocusedIdx(nextIdx);
        nodeRefs.current[nextIdx]?.scrollIntoView({ block: 'nearest' });
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx = focusedIdx > 0 ? focusedIdx - 1 : navigableNodes.length - 1;
        setFocusedIdx(prevIdx);
        nodeRefs.current[prevIdx]?.scrollIntoView({ block: 'nearest' });
        return;
      }

      if (e.key === 'ArrowRight' && target !== filterInputRef.current) {
        const node = navigableNodes[focusedIdx];
        if (node?.kind === 'group' && !expandedGroups.has(node.groupName)) {
          e.preventDefault();
          onToggleGroup(node.groupName);
        }
        return;
      }

      if (e.key === 'ArrowLeft' && target !== filterInputRef.current) {
        const node = navigableNodes[focusedIdx];
        if (node?.kind === 'group' && expandedGroups.has(node.groupName)) {
          e.preventDefault();
          onToggleGroup(node.groupName);
        }
        return;
      }

      if (e.key === 'Enter') {
        const node = navigableNodes[focusedIdx];
        if (!node) return;
        // Let native buttons/links handle Enter when directly focused unless typing in filter input
        if (target !== filterInputRef.current && (tag === 'A' || tag === 'BUTTON')) {
          if (node.kind === 'item') {
            setIsSidebarFocused(false);
            window.dispatchEvent(new CustomEvent('erp_transfer_page_focus'));
          }
          return;
        }
        e.preventDefault();
        if (node.kind === 'item') {
          setIsSidebarFocused(false);
          onNavigate(node.to);
          if (isSidebarOpen) onCloseSidebar();
          window.dispatchEvent(new CustomEvent('erp_transfer_page_focus'));
        } else if (node.kind === 'group') {
          onToggleGroup(node.groupName);
        }
      }
    };

    window.addEventListener('keydown', handleWindowKeyDown, true);
    return () => window.removeEventListener('keydown', handleWindowKeyDown, true);
  }, [
    effectiveCollapsed,
    expandedGroups,
    filterQuery,
    focusedIdx,
    isSidebarOpen,
    navigableNodes,
    onCloseSidebar,
    onNavigate,
    onSetSidebarCollapsed,
    onToggleGroup,
  ]);

  const allGroupsExpanded =
    preparedGroups.length > 0 && preparedGroups.every((g) => expandedGroups.has(g.group));

  const renderCollapsedTooltip = (title: string, subtitle?: string) => (
    <div className="hidden lg:block absolute left-full ml-2.5 px-2.5 py-1 rounded-md whitespace-nowrap shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50 border border-border bg-card text-foreground text-[11px] font-medium">
      {subtitle && (
        <div className="text-[9px] uppercase tracking-wider font-semibold text-primary">
          {subtitle}
        </div>
      )}
      <div>{title}</div>
    </div>
  );

  return (
    <aside
      ref={sidebarRef}
      onFocusCapture={() => setIsSidebarFocused(true)}
      onBlurCapture={(e) => {
        if (!sidebarRef.current?.contains(e.relatedTarget as Node)) {
          setIsSidebarFocused(false);
        }
      }}
      className={cn(
        'app-sidebar fixed inset-y-0 left-0 z-50 flex flex-col bg-card border-r border-border text-foreground transition-all duration-200 select-none',
        'lg:relative lg:translate-x-0',
        isSidebarOpen ? 'translate-x-0' : '-translate-x-full',
        effectiveCollapsed ? 'w-14' : 'w-60'
      )}
    >
      {/* Top Organization Switcher Header */}
      <div className="h-14 flex-none border-b border-border bg-background/60 px-2.5 flex items-center justify-between gap-2 relative shrink-0">
        <div className="flex items-center gap-2 overflow-hidden min-w-0 flex-1">
          <button
            type="button"
            onClick={onToggleOrgDropdown}
            className="w-8 h-8 rounded-lg border border-border bg-background flex items-center justify-center overflow-hidden shrink-0 hover:border-primary/50 transition-colors cursor-pointer"
            title={t('sidebarWb.switchOrg')}
          >
            {safeCompanyLogo ? (
              <img
                src={safeCompanyLogo}
                alt="Logo"
                className="w-full h-full object-contain p-0.5"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="font-bold text-xs text-primary font-mono">{companyMonogram}</span>
            )}
          </button>

          {!effectiveCollapsed && (
            <button
              type="button"
              onClick={onToggleOrgDropdown}
              className="min-w-0 flex-1 text-left flex items-center justify-between gap-1 rounded-md px-1.5 py-1 hover:bg-muted/70 transition-colors cursor-pointer group"
              title={t('sidebarWb.switchOrg')}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-bold tracking-tight text-foreground truncate group-hover:text-primary transition-colors">
                    {safeCompanyName || appNameFallback}
                  </span>
                  {activePlan && (
                    <span className="text-[8px] font-bold uppercase px-1 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 shrink-0">
                      {activePlan.name}
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-muted-foreground truncate leading-tight">
                  {(company as any)?.slogan || (company as any)?.address || slogan || appNameFallback}
                </p>
              </div>
              <ChevronsUpDown
                className={cn(
                  'w-3.5 h-3.5 text-muted-foreground shrink-0 transition-transform',
                  isOrgDropdownOpen && 'rotate-180 text-primary'
                )}
              />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onCloseSidebar}
          aria-label={t('sidebarWb.closeMenu')}
          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted lg:hidden shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Organization Switcher Popover (Reuses existing userCompanies state) */}
        {isOrgDropdownOpen && (
          <div
            ref={orgDropdownRef}
            className={cn(
              'absolute z-50 rounded-xl border border-border bg-card text-foreground shadow-xl overflow-hidden',
              effectiveCollapsed ? 'left-full ml-2 top-2 w-64' : 'top-14 left-2 right-2'
            )}
          >
            <div className="px-2.5 py-2 border-b border-border bg-muted/40 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-primary" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('sidebarWb.selectOrg')}
                </span>
              </div>
              {isSwitchingOrg && <Loader2 className="w-3 h-3 animate-spin text-primary" />}
            </div>

            <div className="max-h-52 overflow-y-auto p-1 space-y-0.5">
              {userCompanies.length > 0 ? (
                userCompanies.map((c) => {
                  const isCurrent = c.id === company?.id || c.id === user?.companyId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={isSwitchingOrg}
                      onClick={() => onSwitchCompany(c.id)}
                      className={cn(
                        'w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-left transition-colors cursor-pointer',
                        isCurrent
                          ? 'bg-primary/10 text-primary font-semibold'
                          : 'hover:bg-muted text-foreground'
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={cn(
                            'w-6 h-6 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0',
                            isCurrent
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted text-muted-foreground'
                          )}
                        >
                          {c.name ? c.name.charAt(0).toUpperCase() : 'C'}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs truncate leading-tight">{c.name}</p>
                          <p className="text-[10px] text-muted-foreground truncate leading-tight">
                            {c.address || c.email || t('sidebarWb.active')}
                          </p>
                        </div>
                      </div>
                      {isCurrent && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                    </button>
                  );
                })
              ) : (
                <div className="p-3 text-center text-xs text-muted-foreground">
                  {safeCompanyName || appNameFallback}
                </div>
              )}
            </div>

            <div className="p-1.5 border-t border-border bg-muted/30">
              <Link
                to="/companies"
                onClick={() => {
                  onCloseOrgDropdown();
                  if (window.innerWidth < 1024) onCloseSidebar();
                }}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-semibold bg-primary/10 hover:bg-primary/15 text-primary border border-primary/20 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('sidebarWb.manageOrg')}</span>
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Inline Quick-Filter & Expand/Collapse All Toolbar */}
      <div className="px-2 py-2 border-b border-border/70 shrink-0 bg-card">
        {!effectiveCollapsed ? (
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={filterInputRef}
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder={t('sidebarWb.filterPlaceholder')}
                aria-label={t('sidebarWb.focusFilter')}
                className="w-full h-8 bg-background border border-border rounded-lg pl-7 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-colors"
              />
              {filterQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setFilterQuery('');
                    filterInputRef.current?.focus();
                  }}
                  title={t('sidebarWb.clearFilter')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              ) : (
                <kbd className="hidden xl:inline-flex absolute right-1.5 top-1/2 -translate-y-1/2 px-1 py-0.5 rounded border border-border bg-muted text-[9px] font-mono text-muted-foreground">
                  Alt+F
                </kbd>
              )}
            </div>
            <button
              type="button"
              onClick={allGroupsExpanded ? onCollapseAllGroups : onExpandAllGroups}
              title={allGroupsExpanded ? t('sidebarWb.collapseAll') : t('sidebarWb.expandAll')}
              className="h-8 w-8 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              {allGroupsExpanded ? (
                <ChevronsDownUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronsUpDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              onSetSidebarCollapsed(false);
              window.setTimeout(() => {
                filterInputRef.current?.focus();
                filterInputRef.current?.select();
              }, 60);
            }}
            title={t('sidebarWb.focusFilter')}
            className="w-9 h-8 mx-auto rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center relative group cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            {renderCollapsedTooltip(t('sidebarWb.focusFilter'))}
          </button>
        )}
      </div>

      {/* Scrollable Navigation Body */}
      <nav className="flex-1 py-2 px-1.5 overflow-y-auto no-scrollbar overflow-x-hidden space-y-1">
        {menuLoading ? (
          <div className="px-2 py-2 space-y-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-7 rounded-md bg-muted/60 erp-skeleton-item" />
            ))}
          </div>
        ) : (
          <>
            {/* Top Quick Links */}
            {filteredQuickLinks.length > 0 && (
              <div className="space-y-0.5 pb-1.5 border-b border-border/60">
                {filteredQuickLinks.map((ql) => {
                  const Icon = ql.icon;
                  const isActive = pathname === ql.to;
                  const nodeIdx = nodeIndexMap.get(ql.id) ?? -1;
                  const isKbFocused = isSidebarFocused && nodeIdx === focusedIdx;

                  return (
                    <Link
                      key={ql.id}
                      to={ql.to}
                      ref={(el) => {
                        if (nodeIdx >= 0) nodeRefs.current[nodeIdx] = el;
                      }}
                      onClick={() => {
                        if (nodeIdx >= 0) setFocusedIdx(nodeIdx);
                        setIsSidebarFocused(false);
                        window.dispatchEvent(new CustomEvent('erp_transfer_page_focus'));
                      }}
                      title={effectiveCollapsed ? ql.label : undefined}
                      className={cn(
                        'flex items-center transition-colors rounded-lg group relative border-l-2',
                        effectiveCollapsed
                          ? 'w-10 h-9 mx-auto justify-center border-l-0'
                          : 'justify-between px-2.5 py-1.5 text-xs',
                        isActive
                          ? 'bg-primary/10 text-primary font-semibold border-primary'
                          : 'text-muted-foreground hover:text-foreground hover:bg-muted/70 border-transparent',
                        isKbFocused && 'ring-1 ring-primary/50 bg-primary/10 text-foreground'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={cn(
                            'w-4 h-4 shrink-0',
                            isActive
                              ? 'text-primary'
                              : 'text-muted-foreground group-hover:text-foreground'
                          )}
                        />
                        {!effectiveCollapsed && <span className="truncate">{ql.label}</span>}
                      </div>
                      {!effectiveCollapsed && isActive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                      )}
                      {effectiveCollapsed && renderCollapsedTooltip(ql.label)}
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Menu Groups & Items */}
            {preparedGroups.length > 0 ? (
              preparedGroups.map((group) => {
                const groupNodeIdx = !normalizedQuery
                  ? (nodeIndexMap.get(`group:${group.id}`) ?? -1)
                  : -1;
                const isGroupKbFocused =
                  isSidebarFocused && groupNodeIdx >= 0 && groupNodeIdx === focusedIdx;

                if (effectiveCollapsed) {
                  return (
                    <div key={group.id} className="pt-1 space-y-0.5">
                      <div className="w-7 mx-auto border-t border-border/70 my-1" />
                      {group.items.map((item: any) => {
                        const Icon = item.icon || Package;
                        const isActive = pathname === item.to;
                        return (
                          <Link
                            key={item.id}
                            to={item.to}
                            onClick={() => {
                              setIsSidebarFocused(false);
                              window.dispatchEvent(new CustomEvent('erp_transfer_page_focus'));
                            }}
                            title={`${group.groupTitle} › ${item.resolvedLabel}`}
                            className={cn(
                              'w-10 h-9 mx-auto rounded-lg flex items-center justify-center transition-colors relative group',
                              isActive
                                ? 'bg-primary/10 text-primary ring-1 ring-primary/25'
                                : 'text-muted-foreground hover:text-foreground hover:bg-muted/70',
                              !item.isSubscribed && 'opacity-45 grayscale'
                            )}
                          >
                            <Icon className="w-4 h-4" />
                            {renderCollapsedTooltip(item.resolvedLabel, group.groupTitle)}
                          </Link>
                        );
                      })}
                    </div>
                  );
                }

                return (
                  <div key={group.id} className="pt-1">
                    {!normalizedQuery && (
                      <button
                        type="button"
                        ref={(el) => {
                          if (groupNodeIdx >= 0) nodeRefs.current[groupNodeIdx] = el;
                        }}
                        onClick={() => {
                          if (groupNodeIdx >= 0) setFocusedIdx(groupNodeIdx);
                          onToggleGroup(group.group);
                        }}
                        className={cn(
                          'w-full px-2.5 py-1 rounded-md flex items-center justify-between text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer',
                          group.isOpen
                            ? 'text-foreground/90 hover:bg-muted/50'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/50',
                          isGroupKbFocused && 'ring-1 ring-primary/50 bg-primary/10 text-foreground'
                        )}
                      >
                        <span className="truncate">{group.groupTitle}</span>
                        {group.isOpen ? (
                          <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-muted-foreground shrink-0" />
                        )}
                      </button>
                    )}

                    {normalizedQuery && (
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground truncate">
                        {group.groupTitle}
                      </div>
                    )}

                    {group.isOpen && (
                      <div className="mt-0.5 space-y-0.5 pl-1">
                        {group.items.map((item: any) => {
                          const Icon = item.icon || Package;
                          const isActive = pathname === item.to;
                          const itemNodeIdx =
                            nodeIndexMap.get(`item:${group.id}:${item.id}`) ?? -1;
                          const isItemKbFocused =
                            isSidebarFocused && itemNodeIdx >= 0 && itemNodeIdx === focusedIdx;

                          return (
                            <Link
                              key={item.id}
                              to={item.to}
                              ref={(el) => {
                                if (itemNodeIdx >= 0) nodeRefs.current[itemNodeIdx] = el;
                              }}
                              onClick={() => {
                                if (itemNodeIdx >= 0) setFocusedIdx(itemNodeIdx);
                                setIsSidebarFocused(false);
                                window.dispatchEvent(new CustomEvent('erp_transfer_page_focus'));
                              }}
                              className={cn(
                                'flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors border-l-2 group',
                                isActive
                                  ? 'bg-primary/10 text-primary font-semibold border-primary'
                                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/70 border-transparent',
                                !item.isSubscribed && 'opacity-50 grayscale-[0.4]',
                                isItemKbFocused &&
                                  'ring-1 ring-primary/50 bg-primary/10 text-foreground'
                              )}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Icon
                                  className={cn(
                                    'w-3.5 h-3.5 shrink-0',
                                    isActive
                                      ? 'text-primary'
                                      : 'text-muted-foreground group-hover:text-foreground'
                                  )}
                                />
                                <span className="truncate">{item.resolvedLabel}</span>
                              </div>
                              {isActive && (
                                <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              filteredQuickLinks.length === 0 && (
                <div className="px-3 py-6 text-center space-y-2">
                  <p className="text-xs text-muted-foreground">
                    {t('sidebarWb.emptyFilter', { query: filterQuery })}
                  </p>
                  {filterQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterQuery('');
                        filterInputRef.current?.focus();
                      }}
                      className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                    >
                      {t('sidebarWb.clearFilter')}
                    </button>
                  )}
                </div>
              )
            )}
          </>
        )}
      </nav>

      {/* Compact Footer: Usage Bar + Collapse/Expand + Version */}
      <div
        className={cn(
          'border-t border-border bg-background/60 shrink-0',
          effectiveCollapsed ? 'p-1.5' : 'px-2.5 py-2 space-y-1.5'
        )}
      >
        {company &&
          !effectiveCollapsed &&
          (() => {
            const used = company.quotaUsed || 0;
            const limitVal =
              company.quotaLimit !== undefined ? Number(company.quotaLimit) : 10000;
            const isUnlimited = limitVal === -1;
            const pct = isUnlimited
              ? 0
              : limitVal <= 0
                ? used > 0
                  ? 100
                  : 0
                : Math.min(100, Math.max(0, Math.round((used / limitVal) * 100)));
            const displayRule = company.quotaDisplayRule || 'exceed_50';
            const shouldShow = isUnlimited
              ? displayRule === 'always'
              : displayRule === 'always' || pct >= 50;
            if (!shouldShow) return null;

            return (
              <button
                type="button"
                onClick={onOpenQuotaDashboard}
                title={t('sidebarWb.usageTooltip')}
                className="w-full text-left p-1.5 rounded-lg border border-border bg-card hover:bg-muted/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-[10px] font-semibold text-foreground mb-1">
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <Database className="w-3 h-3 text-primary" />
                    {t('sidebarWb.usageToday')}
                  </span>
                  <span
                    className={cn(
                      'font-mono tabular-nums',
                      pct >= 90
                        ? 'text-rose-600 dark:text-rose-400'
                        : pct >= 75
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    )}
                  >
                    {isUnlimited ? '∞' : `${pct}%`}
                  </span>
                </div>
                <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-500',
                      pct >= 90 ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-500' : 'bg-emerald-500'
                    )}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
              </button>
            );
          })()}

        {!effectiveCollapsed ? (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onSetSidebarCollapsed(true)}
              title={`${t('sidebarWb.collapse')} (Alt+M)`}
              className="flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
              <span>{t('sidebarWb.collapse')}</span>
            </button>

            <button
              type="button"
              onClick={onOpenWhatsNew}
              title={t('sidebarWb.whatsNewTooltip', { version: appVersion })}
              className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded text-[10px] font-mono text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span className="tabular-nums">{appVersion}</span>
            </button>
          </div>
        ) : (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => onSetSidebarCollapsed(false)}
              title={`${t('sidebarWb.expand')} (Alt+M)`}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors relative group cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
              {renderCollapsedTooltip(t('sidebarWb.expand'))}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
