import React, { useMemo, useState } from 'react';
import {
  Loader2,
  Save,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn } from '../../lib/utils';
import { SettingsUiConfig } from './SettingsConfigModal';

export interface SettingsTabDescriptor {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface SettingsWorkbenchProps {
  tabs: SettingsTabDescriptor[];
  activeTab: string;
  onTabChange: (tabId: string) => void;
  uiConfig: SettingsUiConfig;
  onOpenConfig: () => void;
  onSaveActive?: (() => void) | null;
  isSaving?: boolean;
  saveLabel?: string;
  renderTabContent: () => React.ReactNode;
}

const CATEGORY_GROUPS: Array<{
  id: string;
  labelKey: string;
  tabIds: string[];
}> = [
  { id: 'organization', labelKey: 'settingsWb.cat.organization', tabIds: ['company', 'features'] },
  { id: 'appearance', labelKey: 'settingsWb.cat.appearance', tabIds: ['ui', 'sounds'] },
  { id: 'accountingPrint', labelKey: 'settingsWb.cat.accountingPrint', tabIds: ['voucher', 'print', 'reports'] },
  { id: 'securityAccess', labelKey: 'settingsWb.cat.securityAccess', tabIds: ['security', 'subscription'] },
  { id: 'communications', labelKey: 'settingsWb.cat.communications', tabIds: ['notifications', 'whatsapp', 'integrations'] },
  { id: 'backupTools', labelKey: 'settingsWb.cat.backupTools', tabIds: ['backup', 'shortcuts'] },
];

export const SettingsWorkbench: React.FC<SettingsWorkbenchProps> = ({
  tabs,
  activeTab,
  onTabChange,
  uiConfig,
  onOpenConfig,
  onSaveActive,
  isSaving = false,
  saveLabel,
  renderTabContent,
}) => {
  const { language, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const activeTabLabel = useMemo(
    () => tabs.find((tab) => tab.id === activeTab)?.label || t('settingsWb.title'),
    [tabs, activeTab, t]
  );

  const groupedTabs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const tabMap = new Map(tabs.map((tab) => [tab.id, tab]));
    const assignedIds = new Set<string>();

    const groups = CATEGORY_GROUPS.map((group) => {
      const groupTitle = t(group.labelKey);
      const groupMatches = q ? groupTitle.toLowerCase().includes(q) : true;
      const items = group.tabIds
        .map((id) => {
          assignedIds.add(id);
          return tabMap.get(id);
        })
        .filter((item): item is SettingsTabDescriptor => Boolean(item))
        .filter((item) => !q || groupMatches || item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q));

      return {
        id: group.id,
        label: groupTitle,
        items,
      };
    }).filter((group) => group.items.length > 0);

    const unassigned = tabs.filter(
      (tab) =>
        !assignedIds.has(tab.id) &&
        (!q || tab.label.toLowerCase().includes(q) || tab.id.toLowerCase().includes(q))
    );
    if (unassigned.length > 0) {
      groups.push({
        id: 'other',
        label: t('settingsWb.cat.backupTools'),
        items: unassigned,
      });
    }

    return groups;
  }, [tabs, searchQuery, t]);

  return (
    <div className="h-[calc(100dvh-3.5rem)] flex flex-col bg-background overflow-hidden">
      {/* Crisp Single-Line Fixed Header Toolbar */}
      <header className="flex-none bg-card/95 backdrop-blur-sm border-b border-border px-3 sm:px-5 py-2.5 z-30">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-foreground tracking-tight truncate">
              {activeTabLabel}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative w-44 sm:w-64">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('settingsWb.searchPlaceholder')}
                className="w-full h-8 pl-8 pr-7 rounded-lg border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t('common.clear')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenConfig}
              title={t('settingsWb.configTitle')}
              className={cn(
                'h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                uiConfig.enableStripeView
                  ? 'bg-highlight hover:bg-highlight/90 text-highlight-foreground border-highlight shadow-xs'
                  : 'border-border bg-background hover:bg-muted text-foreground'
              )}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('settingsWb.configure')}</span>
            </button>

            {onSaveActive && (
              <button
                type="button"
                onClick={onSaveActive}
                disabled={isSaving}
                className="h-8 px-3.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs whitespace-nowrap"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{isSaving ? (language === 'bn' ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : (saveLabel || t('settings.save'))}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Bounded Split Workbench Body */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Clean Category-Grouped Navigation Rail (No Group Counts) */}
        <aside
          className={cn(
            'shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-muted/20 overflow-x-auto lg:overflow-y-auto p-2.5 sm:p-3 no-scrollbar',
            uiConfig.compactSidebar ? 'lg:w-52' : 'lg:w-60'
          )}
        >
          {groupedTabs.length === 0 ? (
            <div className="px-2 py-4 text-center space-y-2">
              <p className="text-xs text-muted-foreground">{t('settingsWb.noMatchingSection')}</p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                {t('settingsWb.clearSearch')}
              </button>
            </div>
          ) : (
            <nav aria-label={t('settingsWb.title')} className="flex lg:flex-col gap-2 lg:gap-4">
              {groupedTabs.map((group) => (
                <div key={group.id} className="shrink-0 lg:shrink space-y-1">
                  <div className="hidden lg:block px-2.5 pt-1 pb-0.5">
                    <span className="text-[11px] font-semibold text-muted-foreground tracking-wide">
                      {group.label}
                    </span>
                  </div>
                  <div className="flex lg:flex-col gap-1">
                    {group.items.map((tab) => {
                      const Icon = tab.icon;
                      const isActive = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => onTabChange(tab.id)}
                          className={cn(
                            'flex items-center gap-2.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap text-left',
                            uiConfig.compactSidebar ? 'px-2.5 py-1.5' : 'px-3 py-2',
                            isActive
                              ? 'bg-primary text-primary-foreground font-semibold shadow-2xs'
                              : 'text-muted-foreground hover:text-foreground hover:bg-muted/80 font-medium'
                          )}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          )}
        </aside>

        {/* Independent Scrollable Settings Content Pane */}
        <main
          className={cn(
            'flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 lg:p-6',
            uiConfig.enableStripeView ? 'bg-muted/20' : 'bg-background'
          )}
        >
          <div className="w-full">
            {renderTabContent()}
          </div>
        </main>
      </div>
    </div>
  );
};
