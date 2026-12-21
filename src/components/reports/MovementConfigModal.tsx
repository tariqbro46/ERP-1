import React, { useEffect, useState } from 'react';
import { Check, Eye, Palette, SlidersHorizontal } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { EnterpriseModal } from '../ui/EnterpriseModal';
import { ConfigToggleRow } from '../ui/ConfigToggleRow';

export type NameDisplayMode = 'alias_name' | 'alias_only' | 'name_alias' | 'name_only';

export type MovementSortMethod =
  | 'default'
  | 'az'
  | 'za'
  | 'amount_desc'
  | 'amount_asc'
  | 'qty_desc'
  | 'qty_asc'
  | 'rate_desc'
  | 'rate_asc';

export type MovementGroupBy = 'ledgers' | 'stock_items';
export type MovementGroupingType = 'stock_group_wise' | 'stock_item_wise';
export type MovementReportFormat = 'condensed' | 'detailed';
export type MovementSortSide = 'inwards' | 'outwards';

export interface MovementReportConfig {
  showQuantity: boolean;
  showAlternateUnits: boolean;
  showEffectiveRate: boolean;
  showRates: boolean;
  showValue: boolean;
  showPrimarySide: boolean;
  showSecondarySide: boolean;
  showSuppliers: boolean;
  showTransfersInwardProduction: boolean;
  showJobWorkTransferInward: boolean;
  showBuyers: boolean;
  showTransfersOutwardConsumption: boolean;
  showJobWorkTransferOutward: boolean;
  enableStripeView: boolean;
  itemNameFormat: NameDisplayMode;
  groupNameFormat: NameDisplayMode;
  ledgerNameFormat: NameDisplayMode;
  sortingMethod: MovementSortMethod;
  sortBySide: MovementSortSide;
  groupBy: MovementGroupBy;
  typeOfGrouping: MovementGroupingType;
  reportFormat: MovementReportFormat;
  expandAllLevels: boolean;
}

export const DEFAULT_MOVEMENT_CONFIG: MovementReportConfig = {
  showQuantity: true,
  showAlternateUnits: false,
  showEffectiveRate: true,
  showRates: true,
  showValue: true,
  showPrimarySide: true,
  showSecondarySide: true,
  showSuppliers: true,
  showTransfersInwardProduction: true,
  showJobWorkTransferInward: true,
  showBuyers: true,
  showTransfersOutwardConsumption: true,
  showJobWorkTransferOutward: true,
  enableStripeView: false,
  itemNameFormat: 'name_only',
  groupNameFormat: 'name_only',
  ledgerNameFormat: 'name_only',
  sortingMethod: 'default',
  sortBySide: 'inwards',
  groupBy: 'stock_items',
  typeOfGrouping: 'stock_item_wise',
  reportFormat: 'condensed',
  expandAllLevels: false,
};

export const isNumericSortMethod = (method: MovementSortMethod): boolean =>
  method === 'amount_desc' ||
  method === 'amount_asc' ||
  method === 'qty_desc' ||
  method === 'qty_asc' ||
  method === 'rate_desc' ||
  method === 'rate_asc';

export const sanitizeMovementConfig = (cfg: MovementReportConfig): MovementReportConfig => {
  const expandAllLevels = cfg.reportFormat === 'detailed' ? Boolean(cfg.expandAllLevels) : false;
  const typeOfGrouping =
    cfg.groupBy === 'stock_items'
      ? cfg.typeOfGrouping
      : DEFAULT_MOVEMENT_CONFIG.typeOfGrouping;
  const sortBySide = isNumericSortMethod(cfg.sortingMethod)
    ? cfg.sortBySide
    : DEFAULT_MOVEMENT_CONFIG.sortBySide;

  return {
    ...cfg,
    expandAllLevels,
    typeOfGrouping,
    sortBySide,
  };
};

interface MovementConfigModalProps {
  isOpen: boolean;
  variant: 'ledger_group' | 'stock_group' | 'stock_category' | 'stock_item';
  config: MovementReportConfig;
  onClose: () => void;
  onSave: (next: MovementReportConfig) => void;
}

export const MovementConfigModal: React.FC<MovementConfigModalProps> = ({
  isOpen,
  variant,
  config,
  onClose,
  onSave,
}) => {
  const { t } = useLanguage();
  const [local, setLocal] = useState<MovementReportConfig>(() =>
    sanitizeMovementConfig(config)
  );

  useEffect(() => {
    setLocal(sanitizeMovementConfig(config));
  }, [config, isOpen]);

  const updateLocal = (updater: (prev: MovementReportConfig) => MovementReportConfig) => {
    setLocal((prev) => sanitizeMovementConfig(updater(prev)));
  };

  const isStockGroup = variant === 'stock_group';
  const isStockCategory = variant === 'stock_category';
  const isLedgerOrGroup = variant === 'ledger_group';
  const isStockItem = variant === 'stock_item';

  const yesText = t('movementCfg.yes');
  const noText = t('movementCfg.no');

  const nameFormatOptions: Array<{ value: NameDisplayMode; label: string }> = [
    { value: 'alias_name', label: t('movementCfg.aliasName') },
    { value: 'alias_only', label: t('movementCfg.aliasOnly') },
    { value: 'name_alias', label: t('movementCfg.nameAlias') },
    { value: 'name_only', label: t('movementCfg.nameOnly') },
  ];

  const sortOptions: Array<{ value: MovementSortMethod; label: string }> = [
    { value: 'default', label: t('movementCfg.sortDefault') },
    { value: 'az', label: t('movementCfg.sortAlphaAZ') },
    { value: 'za', label: t('movementCfg.sortAlphaZA') },
    { value: 'amount_desc', label: t('movementCfg.sortAmountDesc') },
    { value: 'amount_asc', label: t('movementCfg.sortAmountAsc') },
    { value: 'qty_desc', label: t('movementCfg.sortQtyDesc') },
    { value: 'qty_asc', label: t('movementCfg.sortQtyAsc') },
    { value: 'rate_desc', label: t('movementCfg.sortRateDesc') },
    { value: 'rate_asc', label: t('movementCfg.sortRateAsc') },
  ];

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={t('movementCfg.title')}
      subtitle={t('movementCfg.subtitle')}
      icon={<SlidersHorizontal className="w-4 h-4" />}
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setLocal(sanitizeMovementConfig({ ...DEFAULT_MOVEMENT_CONFIG }))}
            className="px-3.5 py-2 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            {t('movementCfg.resetDefaults')}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(sanitizeMovementConfig(local));
                onClose();
              }}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t('movementCfg.applySave')}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Left Column: Display & Content */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 pb-1.5 border-b border-border/70">
            <Eye className="w-3.5 h-3.5 text-primary" />
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('finWb.displaySection')}
            </h3>
          </div>

          {isStockGroup && (
            <>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  {t('movementCfg.formatOfReport')}
                </label>
                <select
                  value={local.reportFormat}
                  onChange={(e) =>
                    updateLocal((p) => ({
                      ...p,
                      reportFormat: e.target.value as MovementReportFormat,
                    }))
                  }
                  className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-medium text-foreground outline-none focus:border-primary cursor-pointer"
                >
                  <option value="condensed">{t('movementCfg.formatCondensed')}</option>
                  <option value="detailed">{t('movementCfg.formatDetailed')}</option>
                </select>
              </div>

              <ConfigToggleRow
                compact
                label={t('movementCfg.expandAllLevels')}
                value={local.expandAllLevels}
                disabled={local.reportFormat !== 'detailed'}
                onChange={(v) => updateLocal((p) => ({ ...p, expandAllLevels: v }))}
                statusHighlight
                onText={yesText}
                offText={noText}
              />
            </>
          )}

          <ConfigToggleRow
            compact
            label={t('movementCfg.showQuantity')}
            value={local.showQuantity}
            onChange={(v) => updateLocal((p) => ({ ...p, showQuantity: v }))}
            statusHighlight
            onText={yesText}
            offText={noText}
          />

          {isStockItem ? (
            <>
              <ConfigToggleRow
                compact
                label={t('movementCfg.showRates')}
                value={local.showRates}
                onChange={(v) => updateLocal((p) => ({ ...p, showRates: v }))}
                statusHighlight
                onText={yesText}
                offText={noText}
              />
              <ConfigToggleRow
                compact
                label={t('movementCfg.showValue')}
                value={local.showValue}
                onChange={(v) => updateLocal((p) => ({ ...p, showValue: v }))}
                statusHighlight
                onText={yesText}
                offText={noText}
              />

              <div className="pt-2 border-t border-border/70 space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t('movementCfg.movementSectionsTitle')}
                </h4>
                <ConfigToggleRow
                  compact
                  label={t('movementCfg.showSuppliers')}
                  value={local.showSuppliers}
                  onChange={(v) => updateLocal((p) => ({ ...p, showSuppliers: v }))}
                  statusHighlight
                  onText={yesText}
                  offText={noText}
                />
                <ConfigToggleRow
                  compact
                  label={t('movementCfg.showTransfersInwardProduction')}
                  value={local.showTransfersInwardProduction}
                  onChange={(v) =>
                    updateLocal((p) => ({ ...p, showTransfersInwardProduction: v }))
                  }
                  statusHighlight
                  onText={yesText}
                  offText={noText}
                />
                <ConfigToggleRow
                  compact
                  label={t('movementCfg.showJobWorkTransferInward')}
                  value={local.showJobWorkTransferInward}
                  onChange={(v) =>
                    updateLocal((p) => ({ ...p, showJobWorkTransferInward: v }))
                  }
                  statusHighlight
                  onText={yesText}
                  offText={noText}
                />
                <ConfigToggleRow
                  compact
                  label={t('movementCfg.showBuyers')}
                  value={local.showBuyers}
                  onChange={(v) => updateLocal((p) => ({ ...p, showBuyers: v }))}
                  statusHighlight
                  onText={yesText}
                  offText={noText}
                />
                <ConfigToggleRow
                  compact
                  label={t('movementCfg.showTransfersOutwardConsumption')}
                  value={local.showTransfersOutwardConsumption}
                  onChange={(v) =>
                    updateLocal((p) => ({ ...p, showTransfersOutwardConsumption: v }))
                  }
                  statusHighlight
                  onText={yesText}
                  offText={noText}
                />
                <ConfigToggleRow
                  compact
                  label={t('movementCfg.showJobWorkTransferOutward')}
                  value={local.showJobWorkTransferOutward}
                  onChange={(v) =>
                    updateLocal((p) => ({ ...p, showJobWorkTransferOutward: v }))
                  }
                  statusHighlight
                  onText={yesText}
                  offText={noText}
                />
              </div>
            </>
          ) : (
            <>
              <ConfigToggleRow
                compact
                label={t('movementCfg.showAlternateUnits')}
                value={local.showAlternateUnits}
                onChange={(v) => updateLocal((p) => ({ ...p, showAlternateUnits: v }))}
                statusHighlight
                onText={yesText}
                offText={noText}
              />
              <ConfigToggleRow
                compact
                label={t('movementCfg.showEffectiveRate')}
                value={local.showEffectiveRate}
                onChange={(v) => updateLocal((p) => ({ ...p, showEffectiveRate: v }))}
                statusHighlight
                onText={yesText}
                offText={noText}
              />
              <ConfigToggleRow
                compact
                label={t('movementCfg.showValue')}
                value={local.showValue}
                onChange={(v) => updateLocal((p) => ({ ...p, showValue: v }))}
                statusHighlight
                onText={yesText}
                offText={noText}
              />
              <ConfigToggleRow
                compact
                label={
                  isStockGroup || isStockCategory
                    ? t('movementCfg.showInward')
                    : t('movementCfg.showPurchases')
                }
                value={local.showPrimarySide}
                onChange={(v) => updateLocal((p) => ({ ...p, showPrimarySide: v }))}
                statusHighlight
                onText={yesText}
                offText={noText}
              />
              <ConfigToggleRow
                compact
                label={
                  isStockGroup || isStockCategory
                    ? t('movementCfg.showOutward')
                    : t('movementCfg.showSales')
                }
                value={local.showSecondarySide}
                onChange={(v) => updateLocal((p) => ({ ...p, showSecondarySide: v }))}
                statusHighlight
                onText={yesText}
                offText={noText}
              />
            </>
          )}
        </div>

        {/* Right Column: Formatting, Sorting & Appearance */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 pb-1.5 border-b border-border/70">
            <Palette className="w-3.5 h-3.5 text-primary" />
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('finWb.appearanceSection')}
            </h3>
          </div>

          <ConfigToggleRow
            compact
            label={t('wb.stripeView')}
            value={local.enableStripeView}
            onChange={(v) => updateLocal((p) => ({ ...p, enableStripeView: v }))}
            statusHighlight
            onText={t('wb.on')}
            offText={t('wb.off')}
          />

          {isStockItem ? (
            <>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  {t('movementCfg.displayNameLedgers')}
                </label>
                <select
                  value={local.ledgerNameFormat}
                  onChange={(e) =>
                    updateLocal((p) => ({
                      ...p,
                      ledgerNameFormat: e.target.value as NameDisplayMode,
                    }))
                  }
                  className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-medium text-foreground outline-none focus:border-primary cursor-pointer"
                >
                  {nameFormatOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  {t('movementCfg.sortingMethod')}
                </label>
                <select
                  value={local.sortingMethod}
                  onChange={(e) =>
                    updateLocal((p) => ({
                      ...p,
                      sortingMethod: e.target.value as MovementSortMethod,
                    }))
                  }
                  className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-medium text-foreground outline-none focus:border-primary cursor-pointer"
                >
                  {sortOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : (
            (isLedgerOrGroup || isStockGroup || isStockCategory) && (
              <>
                {isStockGroup && (
                  <>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-muted-foreground block">
                        {t('movementCfg.groupBy')}
                      </label>
                      <select
                        value={local.groupBy}
                        onChange={(e) =>
                          updateLocal((p) => ({
                            ...p,
                            groupBy: e.target.value as MovementGroupBy,
                          }))
                        }
                        className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-medium text-foreground outline-none focus:border-primary cursor-pointer"
                      >
                        <option value="ledgers">{t('movementCfg.groupByLedgers')}</option>
                        <option value="stock_items">{t('movementCfg.groupByStockItems')}</option>
                      </select>
                    </div>

                    {local.groupBy === 'stock_items' && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-muted-foreground block">
                          {t('movementCfg.typeOfGrouping')}
                        </label>
                        <select
                          value={local.typeOfGrouping}
                          onChange={(e) =>
                            updateLocal((p) => ({
                              ...p,
                              typeOfGrouping: e.target.value as MovementGroupingType,
                            }))
                          }
                          className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-medium text-foreground outline-none focus:border-primary cursor-pointer"
                        >
                          <option value="stock_group_wise">
                            {t('movementCfg.groupingStockGroupWise')}
                          </option>
                          <option value="stock_item_wise">
                            {t('movementCfg.groupingStockItemWise')}
                          </option>
                        </select>
                      </div>
                    )}
                  </>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-muted-foreground block">
                    {isStockGroup
                      ? t('movementCfg.displayNameItemsFor')
                      : t('movementCfg.displayNameItems')}
                  </label>
                  <select
                    value={local.itemNameFormat}
                    onChange={(e) =>
                      updateLocal((p) => ({
                        ...p,
                        itemNameFormat: e.target.value as NameDisplayMode,
                      }))
                    }
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-medium text-foreground outline-none focus:border-primary cursor-pointer"
                  >
                    {nameFormatOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {isStockGroup && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground block">
                      {t('movementCfg.displayNameGroupsFor')}
                    </label>
                    <select
                      value={local.groupNameFormat}
                      onChange={(e) =>
                        updateLocal((p) => ({
                          ...p,
                          groupNameFormat: e.target.value as NameDisplayMode,
                        }))
                      }
                      className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-medium text-foreground outline-none focus:border-primary cursor-pointer"
                    >
                      {nameFormatOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-muted-foreground block">
                    {t('movementCfg.sortingMethod')}
                  </label>
                  <select
                    value={local.sortingMethod}
                    onChange={(e) =>
                      updateLocal((p) => ({
                        ...p,
                        sortingMethod: e.target.value as MovementSortMethod,
                      }))
                    }
                    className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-medium text-foreground outline-none focus:border-primary cursor-pointer"
                  >
                    {sortOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {isStockGroup && isNumericSortMethod(local.sortingMethod) && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground block">
                      {t('movementCfg.sortBySide')}
                    </label>
                    <select
                      value={local.sortBySide}
                      onChange={(e) =>
                        updateLocal((p) => ({
                          ...p,
                          sortBySide: e.target.value as MovementSortSide,
                        }))
                      }
                      className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-medium text-foreground outline-none focus:border-primary cursor-pointer"
                    >
                      <option value="inwards">{t('movementCfg.sortInwards')}</option>
                      <option value="outwards">{t('movementCfg.sortOutwards')}</option>
                    </select>
                  </div>
                )}
              </>
            )
          )}
        </div>
      </div>
    </EnterpriseModal>
  );
};
