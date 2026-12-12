import React from 'react';
import {
  Archive,
  ArrowRight,
  Building2,
  Check,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn } from '../../lib/utils';
import { ResilientImage } from '../ImageNotFoundFrame';
import { CompanyUiConfig } from './CompanyConfigModal';

interface CompanyWorkbenchProps {
  companies: any[];
  filteredCompanies: any[];
  currentCompanyId?: string;
  isFounder: boolean;
  loading: boolean;
  switchingId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: string;
  onStatusFilterChange: (f: string) => void;
  uiConfig: CompanyUiConfig;
  onOpenConfig: () => void;
  onRefresh: () => void;
  onOpenCreateModal: () => void;
  onEditCompany: (company: any) => void;
  onSwitchCompany: (companyId: string) => void;
  onRequestDeleteCompany: (company: any) => void;
}

export const CompanyWorkbench: React.FC<CompanyWorkbenchProps> = ({
  companies,
  filteredCompanies,
  currentCompanyId,
  isFounder,
  loading,
  switchingId,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  uiConfig,
  onOpenConfig,
  onRefresh,
  onOpenCreateModal,
  onEditCompany,
  onSwitchCompany,
  onRequestDeleteCompany,
}) => {
  const { t } = useLanguage();

  const currentEntity = companies.find((c) => c.id === currentCompanyId);
  const trialCount = companies.filter(
    (c) => String(c.subscriptionStatus || 'trial').toLowerCase() === 'trial'
  ).length;
  const activeCount = companies.filter(
    (c) => String(c.subscriptionStatus || '').toLowerCase() === 'active'
  ).length;

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] bg-background text-foreground overflow-hidden">
      {/* Fixed Workbench Toolbar */}
      <div className="shrink-0 bg-card border-b border-border px-4 sm:px-6 py-3 z-20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-foreground truncate">
                {t('companyWb.title')}
              </h1>
              <p className="text-[11px] text-muted-foreground truncate hidden sm:block">
                {t('companyWb.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t('companyWb.searchPlaceholder')}
                className="pl-8 pr-7 py-1.5 bg-background border border-border rounded-lg text-xs text-foreground placeholder:text-muted-foreground w-48 sm:w-64 focus:outline-none focus:border-primary"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label={t('common.clear')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
              aria-label={t('companyWb.colPlan')}
              className="px-2.5 py-1.5 bg-background border border-border rounded-lg text-xs font-medium text-foreground focus:outline-none focus:border-primary"
            >
              <option value="all">{t('companyWb.filterAll')}</option>
              <option value="current">{t('companyWb.filterCurrent')}</option>
              <option value="active">{t('companyWb.filterActive')}</option>
              <option value="trial">{t('companyWb.filterTrial')}</option>
            </select>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
              <span className="hidden md:inline">{t('common.refresh')}</span>
            </button>

            <button
              type="button"
              onClick={onOpenCreateModal}
              className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('companyWb.newCompany')}</span>
            </button>

            <button
              type="button"
              onClick={onOpenConfig}
              className={cn(
                'px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                uiConfig.enableStripeView
                  ? 'border-emerald-600/40 bg-emerald-600/10 text-emerald-600 dark:text-emerald-400'
                  : 'border-border bg-background hover:bg-muted text-foreground'
              )}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('settingsWb.configure')}</span>
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        {uiConfig.showSummaryStrip && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-3 pt-3 border-t border-border/70">
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">{t('companyWb.totalCompanies')}</span>
              <span className="text-sm font-bold tabular-nums text-foreground">{companies.length}</span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted-foreground shrink-0">{t('companyWb.activeWorkspace')}</span>
              <span className="text-xs font-bold text-primary truncate">{currentEntity?.name || '—'}</span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">{t('companyWb.trialCompanies')}</span>
              <span className="text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">{trialCount}</span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">{t('companyWb.paidCompanies')}</span>
              <span className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{activeCount}</span>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Entity Ledger Table */}
      <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-6">
        <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-muted/90 backdrop-blur-xs text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-3 px-3 text-center w-12" style={{ verticalAlign: 'middle' }}>
                    {t('companyWb.colIndex')}
                  </th>
                  <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>
                    {t('companyWb.colEntity')}
                  </th>
                  {uiConfig.showContactCol && (
                    <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>
                      {t('companyWb.colContact')}
                    </th>
                  )}
                  {uiConfig.showPlanCol && (
                    <th className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                      {t('companyWb.colPlan')}
                    </th>
                  )}
                  <th className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                    {t('companyWb.colWorkspace')}
                  </th>
                  <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>
                    {t('companyWb.colActions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {loading && companies.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-14 text-center text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                      <Loader2 className="w-5 h-5 animate-spin inline-block" />
                    </td>
                  </tr>
                ) : filteredCompanies.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                      {t('companyWb.noCompanies')}
                    </td>
                  </tr>
                ) : (
                  filteredCompanies.map((comp, idx) => {
                    const isCurrent = comp.id === currentCompanyId;
                    const subStatus = String(comp.subscriptionStatus || 'trial').toLowerCase();
                    const isTrial = subStatus === 'trial';
                    const rowPad = uiConfig.compactRows ? 'py-2' : 'py-3';

                    return (
                      <tr
                        key={comp.id}
                        className={cn(
                          'transition-colors',
                          isCurrent
                            ? 'bg-primary/5'
                            : uiConfig.enableStripeView && idx % 2 === 1
                              ? 'bg-muted/35 hover:bg-muted/55'
                              : 'hover:bg-muted/35'
                        )}
                      >
                        <td className={cn(rowPad, 'px-3 text-center text-muted-foreground tabular-nums')} style={{ verticalAlign: 'middle' }}>
                          {idx + 1}
                        </td>
                        <td className={cn(rowPad, 'px-4')} style={{ verticalAlign: 'middle' }}>
                          <div className="flex items-center gap-3">
                            <div
                              className={cn(
                                'w-9 h-9 rounded-lg border flex items-center justify-center overflow-hidden shrink-0',
                                isCurrent ? 'border-primary/50 bg-primary/10' : 'border-border bg-muted/40'
                              )}
                            >
                              {comp.logo_url ? (
                                <ResilientImage
                                  src={comp.logo_url}
                                  alt={comp.name || 'Logo'}
                                  className="w-full h-full object-contain"
                                  fallbackClassName="w-full h-full border-0 rounded-none"
                                  compact
                                />
                              ) : (
                                <Building2 className={cn('w-4 h-4', isCurrent ? 'text-primary' : 'text-muted-foreground')} />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-foreground truncate">{comp.name || '—'}</div>
                              {comp.slogan && (
                                <div className="text-[11px] text-muted-foreground truncate">{comp.slogan}</div>
                              )}
                            </div>
                          </div>
                        </td>

                        {uiConfig.showContactCol && (
                          <td className={cn(rowPad, 'px-4 text-muted-foreground')} style={{ verticalAlign: 'middle' }}>
                            <div className="text-foreground/90 truncate max-w-[260px]">
                              {comp.address || t('companyWb.noAddress')}
                            </div>
                            {(comp.phone || comp.email) && (
                              <div className="text-[11px] text-muted-foreground truncate max-w-[260px]">
                                {comp.phone || ''} {comp.phone && comp.email ? '•' : ''} {comp.email || ''}
                              </div>
                            )}
                          </td>
                        )}

                        {uiConfig.showPlanCol && (
                          <td className={cn(rowPad, 'px-4 text-center')} style={{ verticalAlign: 'middle' }}>
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide',
                                  isTrial
                                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                )}
                              >
                                {isTrial ? t('companyWb.statusTrial') : t('companyWb.statusActive')}
                              </span>
                              <span className="text-[11px] text-muted-foreground font-medium uppercase">
                                {comp.planType || comp.plan || t('companyWb.planFree')}
                              </span>
                            </div>
                          </td>
                        )}

                        <td className={cn(rowPad, 'px-4 text-center')} style={{ verticalAlign: 'middle' }}>
                          {isCurrent ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold">
                              <Check className="w-3 h-3" />
                              <span>{t('company.current')}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSwitchCompany(comp.id)}
                              disabled={Boolean(switchingId)}
                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-border bg-background hover:bg-primary hover:text-primary-foreground hover:border-primary text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {switchingId === comp.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <ArrowRight className="w-3 h-3" />
                              )}
                              <span>{t('companyWb.switchAction')}</span>
                            </button>
                          )}
                        </td>

                        <td className={cn(rowPad, 'px-4 text-right')} style={{ verticalAlign: 'middle' }}>
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onEditCompany(comp)}
                              disabled={Boolean(switchingId)}
                              title={t('companyWb.editAction')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border bg-background hover:bg-muted text-foreground text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>{t('companyWb.editAction')}</span>
                            </button>

                            {!isCurrent && (
                              <button
                                type="button"
                                onClick={() => onRequestDeleteCompany(comp)}
                                disabled={Boolean(switchingId)}
                                title={isFounder ? t('companyWb.deleteAction') : t('companyWb.archiveAction')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {isFounder ? <Trash2 className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                                <span>{isFounder ? t('companyWb.deleteAction') : t('companyWb.archiveAction')}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
