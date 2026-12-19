import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  PlusCircle,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { cn, formatQuantity } from '../../lib/utils';
import { SearchableSelect } from '../SearchableSelect';
import { DateInput } from '../DateInput';
import { VOUCHER_TYPE_META, VoucherWorkbenchProps } from './types';

export const VoucherWorkbenchGrid: React.FC<VoucherWorkbenchProps> = ({
  vType,
  ledgers,
  items,
  godowns,
  units,
  baseCurrencySymbol,
  itemStocks,
  invEntries,
  setInvEntries,
  consumptionEntries,
  setConsumptionEntries,
  productionEntries,
  setProductionEntries,
  accEntries,
  setAccEntries,
  isGodownEnabled,
  isTaxEnabled,
  isBatchEnabled,
  isExpiryEnabled,
  showFreeQty,
  showDiscPercent,
  showTaxPercent,
  showQuantityOption,
  provideStockItemDesc,
  stockItemDescMaxLength,
  fieldSize,
  isFieldCompact,
  voucherTableCompact,
  isPhysicalStock,
  isInventory,
  isStockJournal,
  isSingleEntry,
  showBankDetails,
  setFocusedItemId,
  bankTxTypeRef,
  narrationRef,
  openQuickLedger,
  openQuickItem,
  calculateRowAmount,
  fetchItemStock,
  t,
  inventoryLoadIssue,
  isReloadingVoucherItems,
  onReloadVoucherItems,
  onAllowOverwriteMissingItems,
}) => {
  const [revealedStocks, setRevealedStocks] = useState<Record<string, boolean>>(
    {}
  );

  const activeMeta = VOUCHER_TYPE_META[vType] || VOUCHER_TYPE_META.Sales;
  const compactSelect = isFieldCompact || voucherTableCompact;

  const thClass = cn(
    'border-b border-border font-semibold tracking-wide text-muted-foreground uppercase align-middle whitespace-nowrap',
    fieldSize === 'small'
      ? 'px-2 py-2 text-[10px]'
      : fieldSize === 'semi-compact'
        ? 'px-2.5 py-2 text-[10.5px]'
        : fieldSize === 'large'
          ? 'px-4 py-3 text-xs'
          : 'px-3 py-2.5 text-[11px]'
  );

  const tdClass = cn(
    'align-middle',
    fieldSize === 'small'
      ? 'px-2 py-1.5'
      : fieldSize === 'semi-compact'
        ? 'px-2.5 py-2'
        : fieldSize === 'large'
          ? 'px-4 py-3'
          : voucherTableCompact
            ? 'px-2.5 py-1.5'
            : 'px-3 py-2'
  );

  const tdTopClass = cn(
    'align-top',
    fieldSize === 'small'
      ? 'px-2 py-1.5'
      : fieldSize === 'semi-compact'
        ? 'px-2.5 py-2'
        : fieldSize === 'large'
          ? 'px-4 py-3'
          : voucherTableCompact
            ? 'px-2.5 py-1.5'
            : 'px-3 py-2'
  );

  const controlHeightClass = cn(
    fieldSize === 'small'
      ? 'h-7'
      : fieldSize === 'semi-compact'
        ? 'h-8'
        : fieldSize === 'large'
          ? 'h-11'
          : compactSelect
            ? 'h-7'
            : 'h-10'
  );

  const cellInputClass = cn(
    'w-full bg-background border border-border rounded-md text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 tabular-nums transition-colors',
    fieldSize === 'small'
      ? 'px-2 py-0.5 text-xs h-7'
      : fieldSize === 'semi-compact'
        ? 'px-2.5 py-1 text-xs h-8'
        : fieldSize === 'large'
          ? 'px-3 py-2 text-sm h-11'
          : compactSelect
            ? 'px-2 py-0.5 text-xs h-7'
            : 'px-2.5 py-1.5 text-xs sm:text-sm h-10'
  );

  const showRateBlock = !isPhysicalStock;
  const showBatchCol = isBatchEnabled && !isPhysicalStock;
  const showExpiryCol = isExpiryEnabled && !isPhysicalStock;
  const showFreeCol = showFreeQty && !isPhysicalStock;
  const showDiscCol = showDiscPercent && !isPhysicalStock;
  const showTaxCol = isTaxEnabled && showTaxPercent && !isPhysicalStock;

  const totalInvCols =
    3 + // #, Item Name, Quantity
    (isGodownEnabled ? 1 : 0) +
    (showBatchCol ? 1 : 0) +
    (showExpiryCol ? 1 : 0) +
    (showFreeCol ? 1 : 0) +
    (showRateBlock ? 3 : 0) + // Rate, Per, Amount
    (showDiscCol ? 1 : 0) +
    (showTaxCol ? 1 : 0) +
    1; // Delete action

  const resolveInMemoryStock = (itemId: string, godownId: string): number => {
    const key = `${itemId}-${godownId || ''}`;
    if (itemStocks[key] !== undefined) {
      return Number(itemStocks[key]);
    }
    const selectedItem = items.find((i) => i.id === itemId);
    return Number(selectedItem?.current_stock ?? selectedItem?.opening_qty ?? 0);
  };

  const renderOnDemandStockStatus = (
    rowKey: string,
    itemId: string,
    godownId: string,
    qty: number,
    unit: string
  ) => {
    if (!showQuantityOption || !itemId) return null;

    const compositeKey = `${rowKey}:${itemId}:${godownId || ''}`;
    const isShown = Boolean(revealedStocks[compositeKey]);

    if (!isShown) {
      return (
        <div className="mt-1">
          <button
            type="button"
            tabIndex={-1}
            onClick={() =>
              setRevealedStocks((prev) => ({ ...prev, [compositeKey]: true }))
            }
            className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-1 cursor-pointer leading-tight"
          >
            <Eye className="w-3 h-3 shrink-0" />
            {t('voucher.showQuantity')}
          </button>
        </div>
      );
    }

    const stock = resolveInMemoryStock(itemId, godownId);
    const selectedItem = items.find((i) => i.id === itemId);
    const threshold = Number(
      selectedItem?.low_stock_threshold ?? selectedItem?.reorder_level ?? 0
    );
    const isOut = stock <= 0;
    const isLow = threshold > 0 && stock <= threshold;
    const isExceeding =
      (vType === 'Sales' ||
        vType === 'Delivery Note' ||
        vType === 'Material Out') &&
      qty > stock;

    return (
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] leading-tight tabular-nums mt-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-muted-foreground">
            {t('item.currentStock')}:{' '}
            <strong className="text-foreground">
              {formatQuantity(stock, unit)} {unit}
            </strong>
          </span>
          {isExceeding ? (
            <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              {t('voucher.exceedsStock')} ({formatQuantity(stock, unit)})
            </span>
          ) : isOut ? (
            <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              {t('voucher.outOfStock')}
            </span>
          ) : isLow ? (
            <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              {t('voucher.lowStock')} ({formatQuantity(threshold, unit)})
            </span>
          ) : null}
        </div>
        <button
          type="button"
          tabIndex={-1}
          onClick={() =>
            setRevealedStocks((prev) => ({ ...prev, [compositeKey]: false }))
          }
          className="text-[10px] text-muted-foreground hover:text-foreground inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
        >
          <EyeOff className="w-3 h-3" />
          {t('voucher.hideQuantity')}
        </button>
      </div>
    );
  };

  const renderInventoryLoadBanner = () => {
    if (!inventoryLoadIssue) return null;
    const isQueryFailed = inventoryLoadIssue.reason === 'query_failed';
    return (
      <div
        className={cn(
          'mx-3 mt-3 sm:mx-4 rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs',
          isQueryFailed && !inventoryLoadIssue.overrideAllowed
            ? 'bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300'
            : 'bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-300'
        )}
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5 min-w-0">
            <div className="font-bold">
              {isQueryFailed
                ? t('voucher.inventoryLoadFailedTitle')
                : t('voucher.missingInventoryTitle')}
            </div>
            <p className="text-[11px] opacity-90 leading-snug">
              {t('voucher.inventoryRecoveryDesc')}
            </p>
            {inventoryLoadIssue.itemNamesHint && (
              <p className="text-[11px] font-medium truncate">
                {t('voucher.savedItemsHint')}: {inventoryLoadIssue.itemNamesHint}
              </p>
            )}
            {inventoryLoadIssue.errorMessage && (
              <p className="text-[10px] font-mono opacity-80 truncate">
                {inventoryLoadIssue.errorMessage}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onReloadVoucherItems && (
            <button
              type="button"
              tabIndex={-1}
              disabled={isReloadingVoucherItems}
              onClick={onReloadVoucherItems}
              className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={cn(
                  'w-3.5 h-3.5',
                  isReloadingVoucherItems && 'animate-spin'
                )}
              />
              {isReloadingVoucherItems
                ? t('voucher.reloadingItems')
                : t('voucher.reloadItems')}
            </button>
          )}
          {!inventoryLoadIssue.overrideAllowed && onAllowOverwriteMissingItems ? (
            <button
              type="button"
              tabIndex={-1}
              onClick={onAllowOverwriteMissingItems}
              className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-background/80 hover:bg-background text-foreground text-[11px] font-semibold cursor-pointer"
            >
              {t('voucher.allowReplaceItems')}
            </button>
          ) : inventoryLoadIssue.overrideAllowed ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-2.5 py-1 rounded-lg">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t('voucher.replaceUnlockedBadge')}
            </span>
          ) : null}
        </div>
      </div>
    );
  };

  if (isStockJournal) {
    const renderStockPane = (
      title: string,
      accentClass: string,
      entries: typeof consumptionEntries,
      setEntries: typeof setConsumptionEntries,
      entryType: 'Consumption' | 'Production',
      tabBase: number,
      addTabIndex: number
    ) => (
      <div className="flex-1 p-3 sm:p-4 space-y-3 min-w-0">
        <div className="flex items-center justify-between border-b border-border pb-2">
          <h4 className={cn('text-xs font-bold uppercase tracking-wider', accentClass)}>
            {title}
          </h4>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {entries.length} {t('voucher.rowsCount')}
          </span>
        </div>

        {/* Desktop/Tablet Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-muted/50 sticky top-0 z-10">
              <tr>
                <th className={cn(thClass, 'min-w-[16ch]')}>{t('common.itemName')}</th>
                {isGodownEnabled && (
                  <th className={cn(thClass, 'w-[22ch]')}>{t('common.godown')}</th>
                )}
                <th className={cn(thClass, 'text-right w-24')}>{t('production.qty')}</th>
                <th className={cn(thClass, 'text-right w-28')}>{t('common.rate')}</th>
                <th className={cn(thClass, 'text-right w-28')}>{t('common.amount')}</th>
                <th className={cn(thClass, 'w-10 text-center')}></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {entries.map((e, idx) => (
                <tr key={idx} data-valign="top" className="hover:bg-muted/30 transition-colors align-top">
                  <td data-valign="top" className={tdTopClass}>
                    {(() => {
                      const normalizedId = String(e.item_id || '').trim();
                      const matchedMaster = normalizedId
                        ? items.find((it) => String(it.id || '').trim() === normalizedId)
                        : undefined;
                      const isMatched = Boolean(matchedMaster);
                      const cleanName = e.item_name && String(e.item_name).trim().toLowerCase() !== 'unknown item'
                        ? String(e.item_name).trim()
                        : '';
                      const hasLegacyContent = Boolean(e.isLegacyRow || normalizedId || cleanName);
                      const rowFallback = !isMatched && hasLegacyContent ? (cleanName || t('voucher.unmatchedItemFallback')) : undefined;
                      const rowOptions = rowFallback && normalizedId ? [{ id: normalizedId, name: rowFallback }, ...items] : items;
                      return (
                        <SearchableSelect
                          options={rowOptions}
                          value={matchedMaster?.id || e.item_id}
                          fallbackLabel={rowFallback}
                          onChange={(val) => {
                            const next = [...entries];
                            const item = items.find((i) => i.id === val);
                            next[idx].item_id = val;
                            next[idx].item_name = item?.name || '';
                            next[idx].isLegacyRow = false;
                            setEntries(next);
                          }}
                          tabIndex={tabBase + idx * 10}
                          compact={compactSelect}
                          fieldSize={fieldSize}
                        />
                      );
                    })()}
                  </td>
                  {isGodownEnabled && (
                    <td data-valign="top" className={tdTopClass}>
                      {(() => {
                        const normalizedGodownId = String(e.godown_id || '').trim();
                        const matchedGodown = normalizedGodownId
                          ? godowns.find((g) => String(g.id || '').trim() === normalizedGodownId)
                          : undefined;
                        const cleanGodownName = e.godown_name && String(e.godown_name).trim().toLowerCase() !== 'unknown godown'
                          ? String(e.godown_name).trim()
                          : '';
                        const godownFallback = !matchedGodown && (normalizedGodownId || cleanGodownName)
                          ? (cleanGodownName || t('voucher.unmatchedGodownFallback'))
                          : undefined;
                        const godownOptions = godownFallback && normalizedGodownId
                          ? [{ id: normalizedGodownId, name: godownFallback }, ...godowns]
                          : godowns;
                        return (
                          <SearchableSelect
                            options={godownOptions}
                            value={matchedGodown?.id || e.godown_id}
                            fallbackLabel={godownFallback}
                            onChange={(val) => {
                              const next = [...entries];
                              const g = godowns.find((gd) => gd.id === val);
                              next[idx].godown_id = val;
                              next[idx].godown_name = g?.name || '';
                              setEntries(next);
                            }}
                            tabIndex={tabBase + 1 + idx * 10}
                            compact={compactSelect}
                            fieldSize={fieldSize}
                          />
                        );
                      })()}
                    </td>
                  )}
                  <td data-valign="top" className={tdTopClass}>
                    <input
                      type="number"
                      className={cn(cellInputClass, 'text-right')}
                      value={e.qty || ''}
                      onChange={(ev) => {
                        const next = [...entries];
                        next[idx].qty = Number(ev.target.value);
                        next[idx].amount = next[idx].qty * (next[idx].rate || 0);
                        setEntries(next);
                      }}
                      tabIndex={tabBase + 2 + idx * 10}
                    />
                  </td>
                  <td data-valign="top" className={tdTopClass}>
                    <input
                      type="number"
                      className={cn(cellInputClass, 'text-right')}
                      value={e.rate || ''}
                      onChange={(ev) => {
                        const next = [...entries];
                        next[idx].rate = Number(ev.target.value);
                        next[idx].amount = (next[idx].qty || 0) * next[idx].rate;
                        setEntries(next);
                      }}
                      tabIndex={tabBase + 3 + idx * 10}
                    />
                  </td>
                  <td data-valign="top" className={tdTopClass}>
                    <input
                      type="number"
                      className={cn(cellInputClass, 'text-right font-semibold')}
                      value={e.amount || ''}
                      onFocus={(ev) => ev.target.value === '0' && ev.target.select()}
                      onChange={(ev) => {
                        const next = [...entries];
                        const newAmount = Number(ev.target.value);
                        next[idx].amount = newAmount;
                        if (next[idx].qty > 0) {
                          next[idx].rate = newAmount / next[idx].qty;
                        }
                        setEntries(next);
                      }}
                      tabIndex={tabBase + 4 + idx * 10}
                    />
                  </td>
                  <td data-valign="top" className={cn(tdTopClass, 'text-center')}>
                    <div className={cn('flex items-center justify-center', controlHeightClass)}>
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setEntries(entries.filter((_, i) => i !== idx))}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title={t('common.deleteItem')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards for Stock Journal */}
        <div className="md:hidden space-y-2.5">
          {entries.map((e, idx) => (
            <div key={idx} className="p-3 rounded-lg border border-border bg-background space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                  #{idx + 1}
                </span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setEntries(entries.filter((_, i) => i !== idx))}
                  className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {(() => {
                const normalizedId = String(e.item_id || '').trim();
                const matchedMaster = normalizedId
                  ? items.find((it) => String(it.id || '').trim() === normalizedId)
                  : undefined;
                const isMatched = Boolean(matchedMaster);
                const cleanName = e.item_name && String(e.item_name).trim().toLowerCase() !== 'unknown item'
                  ? String(e.item_name).trim()
                  : '';
                const hasLegacyContent = Boolean(e.isLegacyRow || normalizedId || cleanName);
                const rowFallback = !isMatched && hasLegacyContent ? (cleanName || t('voucher.unmatchedItemFallback')) : undefined;
                const rowOptions = rowFallback && normalizedId ? [{ id: normalizedId, name: rowFallback }, ...items] : items;
                return (
                  <SearchableSelect
                    options={rowOptions}
                    value={matchedMaster?.id || e.item_id}
                    fallbackLabel={rowFallback}
                    onChange={(val) => {
                      const next = [...entries];
                      const item = items.find((i) => i.id === val);
                      next[idx].item_id = val;
                      next[idx].item_name = item?.name || '';
                      next[idx].isLegacyRow = false;
                      setEntries(next);
                    }}
                    tabIndex={tabBase + idx * 10}
                    placeholder={t('voucher.selectItem')}
                    compact={compactSelect}
                    fieldSize={fieldSize}
                  />
                );
              })()}
              {isGodownEnabled && (() => {
                const normalizedGodownId = String(e.godown_id || '').trim();
                const matchedGodown = normalizedGodownId
                  ? godowns.find((g) => String(g.id || '').trim() === normalizedGodownId)
                  : undefined;
                const cleanGodownName = e.godown_name && String(e.godown_name).trim().toLowerCase() !== 'unknown godown'
                  ? String(e.godown_name).trim()
                  : '';
                const godownFallback = !matchedGodown && (normalizedGodownId || cleanGodownName)
                  ? (cleanGodownName || t('voucher.unmatchedGodownFallback'))
                  : undefined;
                const godownOptions = godownFallback && normalizedGodownId
                  ? [{ id: normalizedGodownId, name: godownFallback }, ...godowns]
                  : godowns;
                return (
                  <SearchableSelect
                    options={godownOptions}
                    value={matchedGodown?.id || e.godown_id}
                    fallbackLabel={godownFallback}
                    onChange={(val) => {
                      const next = [...entries];
                      const g = godowns.find((gd) => gd.id === val);
                      next[idx].godown_id = val;
                      next[idx].godown_name = g?.name || '';
                      setEntries(next);
                    }}
                    tabIndex={tabBase + 1 + idx * 10}
                    placeholder={t('voucher.selectGodown')}
                    compact={compactSelect}
                    fieldSize={fieldSize}
                  />
                );
              })()}
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] text-muted-foreground">{t('production.qty')}</label>
                  <input
                    type="number"
                    tabIndex={tabBase + 2 + idx * 10}
                    className={cn(cellInputClass, 'text-right')}
                    value={e.qty || ''}
                    onChange={(ev) => {
                      const next = [...entries];
                      next[idx].qty = Number(ev.target.value);
                      next[idx].amount = next[idx].qty * (next[idx].rate || 0);
                      setEntries(next);
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-muted-foreground">{t('common.rate')}</label>
                  <input
                    type="number"
                    tabIndex={tabBase + 3 + idx * 10}
                    className={cn(cellInputClass, 'text-right')}
                    value={e.rate || ''}
                    onChange={(ev) => {
                      const next = [...entries];
                      next[idx].rate = Number(ev.target.value);
                      next[idx].amount = (next[idx].qty || 0) * next[idx].rate;
                      setEntries(next);
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-muted-foreground">{t('common.amount')}</label>
                  <input
                    type="number"
                    tabIndex={tabBase + 4 + idx * 10}
                    className={cn(cellInputClass, 'text-right font-semibold')}
                    value={e.amount || ''}
                    onChange={(ev) => {
                      const next = [...entries];
                      const newAmount = Number(ev.target.value);
                      next[idx].amount = newAmount;
                      if (next[idx].qty > 0) {
                        next[idx].rate = newAmount / next[idx].qty;
                      }
                      setEntries(next);
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          tabIndex={addTabIndex}
          onClick={() =>
            setEntries([
              ...entries,
              {
                item_id: '',
                godown_id: '',
                qty: 0,
                rate: 0,
                amount: 0,
                unit: 'pcs',
                entry_type: entryType,
              },
            ])
          }
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white transition-colors cursor-pointer',
            activeMeta.buttonBg,
            activeMeta.buttonHover
          )}
        >
          <PlusCircle className="w-3.5 h-3.5" /> {t('common.addItem')}
        </button>
      </div>
    );

    return (
      <div className="flex-1 md:overflow-y-auto overflow-x-auto border-b border-border">
        {renderInventoryLoadBanner()}
        <div className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-border min-h-[320px]">
          {renderStockPane(
            t('voucher.sourceConsumption'),
            'text-rose-600 dark:text-rose-400',
            consumptionEntries,
            setConsumptionEntries,
            'Consumption',
            20,
            1999
          )}
          {renderStockPane(
            t('voucher.destinationProduction'),
            'text-emerald-600 dark:text-emerald-400',
            productionEntries,
            setProductionEntries,
            'Production',
            2000,
            4500
          )}
        </div>
      </div>
    );
  }

  if (isInventory) {
    return (
      <div className="flex-1 md:overflow-y-auto overflow-x-auto border-b border-border">
        {renderInventoryLoadBanner()}
        {/* Desktop & Tablet Table */}
        <div className="hidden md:block min-w-full">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead className="bg-muted/50 sticky top-0 z-10 backdrop-blur-xs">
              <tr>
                <th className={cn(thClass, 'w-10 text-center')}>#</th>
                <th className={cn(thClass, 'min-w-[22ch]')}>
                  <div className="flex items-center justify-between gap-2">
                    <span>{t('common.itemName')}</span>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => openQuickItem(invEntries.length - 1)}
                      className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-1 normal-case cursor-pointer"
                    >
                      <PlusCircle className="w-3 h-3" /> {t('common.quick')}
                    </button>
                  </div>
                </th>
                {isGodownEnabled && (
                  <th className={cn(thClass, 'w-[24ch]')}>{t('common.godown')}</th>
                )}
                {showBatchCol && (
                  <th className={cn(thClass, 'w-32')}>{t('common.batch')}</th>
                )}
                {showExpiryCol && (
                  <th className={cn(thClass, 'w-32')}>{t('common.expiry')}</th>
                )}
                <th className={cn(thClass, 'text-right w-28')}>{t('common.quantity')}</th>
                {showFreeCol && (
                  <th className={cn(thClass, 'text-right w-24')}>{t('common.free')}</th>
                )}
                {showRateBlock && (
                  <>
                    <th className={cn(thClass, 'text-right w-32')}>{t('common.rate')}</th>
                    <th className={cn(thClass, 'text-center w-20')}>{t('common.per')}</th>
                    {showDiscCol && (
                      <th className={cn(thClass, 'text-right w-24')}>{t('common.discPercent')}</th>
                    )}
                    {showTaxCol && (
                      <th className={cn(thClass, 'text-right w-24')}>{t('common.taxPercent')}</th>
                    )}
                    <th className={cn(thClass, 'text-right w-32')}>{t('common.amount')}</th>
                  </>
                )}
                <th className={cn(thClass, 'w-10 text-center')}></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {invEntries.map((entry, idx) => (
                <tr
                  key={idx}
                  data-valign="top"
                  className="group hover:bg-muted/35 focus-within:bg-primary/[0.03] transition-colors align-top"
                >
                  <td data-valign="top" className={cn(tdTopClass, 'text-center text-xs text-muted-foreground tabular-nums')}>
                    <div className={cn('flex items-center justify-center', controlHeightClass)}>
                      {idx + 1}
                    </div>
                  </td>
                  <td data-valign="top" className={cn(tdTopClass, 'min-w-[22ch]')}>
                    {(() => {
                      const normalizedId = String(entry.item_id || '').trim();
                      const matchedMaster = normalizedId
                        ? items.find((it) => String(it.id || '').trim() === normalizedId)
                        : undefined;
                      const isMatched = Boolean(matchedMaster);
                      const cleanName = entry.item_name && String(entry.item_name).trim().toLowerCase() !== 'unknown item'
                        ? String(entry.item_name).trim()
                        : '';
                      const hasLegacyContent = Boolean(entry.isLegacyRow || normalizedId || cleanName);
                      const rowFallback = !isMatched && hasLegacyContent ? (cleanName || t('voucher.unmatchedItemFallback')) : undefined;
                      const rowOptions = rowFallback && normalizedId ? [{ id: normalizedId, name: rowFallback }, ...items] : items;
                      return (
                        <SearchableSelect
                          options={rowOptions}
                          value={matchedMaster?.id || entry.item_id}
                          fallbackLabel={rowFallback}
                          onChange={(val) => {
                            const next = [...invEntries];
                            const item = items.find((i) => i.id === val);
                            const unitFromMaster = units.find(
                              (u) => u.id === item?.unit_id
                            )?.name;
                            next[idx].item_id = val;
                            next[idx].item_name = item?.name || '';
                            next[idx].isLegacyRow = false;
                            next[idx].unit =
                              item?.unit_name || unitFromMaster || 'pcs';
                            setInvEntries(next);
                            fetchItemStock(val, entry.godown_id);
                            setFocusedItemId(val);
                          }}
                          onFocus={() => setFocusedItemId(entry.item_id)}
                          placeholder={t('voucher.selectItem')}
                          onQuickCreate={() => openQuickItem(idx)}
                          tabIndex={20 + idx * 15}
                          compact={compactSelect}
                          fieldSize={fieldSize}
                        />
                      );
                    })()}
                    {renderOnDemandStockStatus(
                      `desktop-inv-${idx}`,
                      entry.item_id,
                      entry.godown_id,
                      entry.qty,
                      entry.unit
                    )}
                    {provideStockItemDesc && (
                      <div className="mt-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={stockItemDescMaxLength}
                          tabIndex={20 + idx * 15 + 1}
                          value={entry.description || ''}
                          onChange={(e) => {
                            const next = [...invEntries];
                            next[idx].description = e.target.value.slice(0, stockItemDescMaxLength);
                            setInvEntries(next);
                          }}
                          placeholder={t('voucher.itemDescPlaceholder')}
                          className="w-full bg-background border border-border/80 rounded-md px-2 py-1 text-[11px] text-foreground placeholder:text-muted-foreground/70 outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                        />
                        {(entry.description || '').length > 0 && (
                          <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                            {(entry.description || '').length}/{stockItemDescMaxLength}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  {isGodownEnabled && (
                    <td data-valign="top" className={cn(tdTopClass, 'w-[24ch]')}>
                      {(() => {
                        const normalizedGodownId = String(entry.godown_id || '').trim();
                        const matchedGodown = normalizedGodownId
                          ? godowns.find((g) => String(g.id || '').trim() === normalizedGodownId)
                          : undefined;
                        const cleanGodownName = entry.godown_name && String(entry.godown_name).trim().toLowerCase() !== 'unknown godown'
                          ? String(entry.godown_name).trim()
                          : '';
                        const godownFallback = !matchedGodown && (normalizedGodownId || cleanGodownName)
                          ? (cleanGodownName || t('voucher.unmatchedGodownFallback'))
                          : undefined;
                        const godownOptions = godownFallback && normalizedGodownId
                          ? [{ id: normalizedGodownId, name: godownFallback }, ...godowns]
                          : godowns;
                        return (
                          <SearchableSelect
                            options={godownOptions}
                            value={matchedGodown?.id || entry.godown_id}
                            fallbackLabel={godownFallback}
                            onChange={(val) => {
                              const next = [...invEntries];
                              const g = godowns.find((gd) => gd.id === val);
                              next[idx].godown_id = val;
                              next[idx].godown_name = g?.name || '';
                              setInvEntries(next);
                            }}
                            placeholder={t('voucher.selectGodown')}
                            tabIndex={21 + idx * 15}
                            compact={compactSelect}
                            fieldSize={fieldSize}
                          />
                        );
                      })()}
                    </td>
                  )}
                  {showBatchCol && (
                    <td data-valign="top" className={cn(tdTopClass, 'w-32')}>
                      <input
                        type="text"
                        tabIndex={22 + idx * 15}
                        className={cellInputClass}
                        placeholder={t('common.batch')}
                        value={entry.batch_no || ''}
                        onChange={(e) => {
                          const next = [...invEntries];
                          next[idx].batch_no = e.target.value;
                          setInvEntries(next);
                        }}
                      />
                    </td>
                  )}
                  {showExpiryCol && (
                    <td data-valign="top" className={cn(tdTopClass, 'w-32')}>
                      <DateInput
                        value={entry.expiry_date || ''}
                        onChange={(val) => {
                          const next = [...invEntries];
                          next[idx].expiry_date = val;
                          setInvEntries(next);
                        }}
                        tabIndex={23 + idx * 15}
                        className="w-full"
                        compact={compactSelect}
                        fieldSize={fieldSize}
                      />
                    </td>
                  )}
                  <td data-valign="top" className={cn(tdTopClass, 'w-28')}>
                    <input
                      type="number"
                      tabIndex={24 + idx * 15}
                      className={cn(cellInputClass, 'text-right')}
                      value={entry.qty ?? ''}
                      onFocus={(e) => e.target.value === '0' && e.target.select()}
                      onChange={(e) => {
                        const next = [...invEntries];
                        const val = Number(e.target.value);
                        next[idx].qty = val;
                        const item = items.find((i) => i.id === entry.item_id);
                        if (
                          item &&
                          item.scheme_qty &&
                          item.scheme_free_qty &&
                          val >= item.scheme_qty
                        ) {
                          const multiplier = Math.floor(val / item.scheme_qty);
                          next[idx].free_qty = multiplier * item.scheme_free_qty;
                        }
                        next[idx].amount = calculateRowAmount(
                          next[idx].qty,
                          next[idx].rate,
                          next[idx].disc_percent,
                          next[idx].tax_percent
                        );
                        setInvEntries(next);
                      }}
                    />
                  </td>
                  {showFreeCol && (
                    <td data-valign="top" className={cn(tdTopClass, 'w-24')}>
                      <input
                        type="number"
                        tabIndex={25 + idx * 15}
                        className={cn(
                          cellInputClass,
                          'text-right font-semibold text-emerald-600 dark:text-emerald-400'
                        )}
                        value={entry.free_qty ?? ''}
                        onFocus={(e) => e.target.value === '0' && e.target.select()}
                        onChange={(e) => {
                          const next = [...invEntries];
                          next[idx].free_qty = Number(e.target.value);
                          setInvEntries(next);
                        }}
                      />
                    </td>
                  )}
                  {showRateBlock && (
                    <>
                      <td data-valign="top" className={cn(tdTopClass, 'w-32')}>
                        <input
                          type="number"
                          tabIndex={26 + idx * 15}
                          className={cn(cellInputClass, 'text-right')}
                          value={entry.rate ?? ''}
                          onFocus={(e) => e.target.value === '0' && e.target.select()}
                          onChange={(e) => {
                            const next = [...invEntries];
                            next[idx].rate = Number(e.target.value);
                            next[idx].amount = calculateRowAmount(
                              next[idx].qty,
                              next[idx].rate,
                              next[idx].disc_percent,
                              next[idx].tax_percent
                            );
                            setInvEntries(next);
                          }}
                        />
                      </td>
                      <td data-valign="top" className={cn(tdTopClass, 'text-center text-xs font-medium text-muted-foreground uppercase w-20')}>
                        <div className={cn('flex items-center justify-center', controlHeightClass)}>
                          {entry.unit}
                        </div>
                      </td>
                      {showDiscCol && (
                        <td data-valign="top" className={cn(tdTopClass, 'w-24')}>
                          <input
                            type="number"
                            tabIndex={27 + idx * 15}
                            className={cn(cellInputClass, 'text-right')}
                            value={entry.disc_percent ?? ''}
                            onFocus={(e) => e.target.value === '0' && e.target.select()}
                            onChange={(e) => {
                              const next = [...invEntries];
                              next[idx].disc_percent = Number(e.target.value);
                              next[idx].amount = calculateRowAmount(
                                next[idx].qty,
                                next[idx].rate,
                                next[idx].disc_percent,
                                next[idx].tax_percent
                              );
                              setInvEntries(next);
                            }}
                          />
                        </td>
                      )}
                      {showTaxCol && (
                        <td data-valign="top" className={cn(tdTopClass, 'w-24')}>
                          <input
                            type="number"
                            tabIndex={28 + idx * 15}
                            className={cn(cellInputClass, 'text-right')}
                            value={entry.tax_percent ?? ''}
                            onFocus={(e) => e.target.value === '0' && e.target.select()}
                            onChange={(e) => {
                              const next = [...invEntries];
                              next[idx].tax_percent = Number(e.target.value);
                              next[idx].amount = calculateRowAmount(
                                next[idx].qty,
                                next[idx].rate,
                                next[idx].disc_percent,
                                next[idx].tax_percent
                              );
                              setInvEntries(next);
                            }}
                          />
                        </td>
                      )}
                      <td data-valign="top" className={cn(tdTopClass, 'w-32')}>
                        <input
                          type="number"
                          tabIndex={29 + idx * 15}
                          className={cn(cellInputClass, 'text-right font-bold')}
                          value={entry.amount || ''}
                          onFocus={(e) => e.target.value === '0' && e.target.select()}
                          onChange={(e) => {
                            const next = [...invEntries];
                            const newAmount = Number(e.target.value);
                            next[idx].amount = newAmount;
                            if (next[idx].qty > 0) {
                              const taxFactor = 1 + next[idx].tax_percent / 100;
                              const discFactor =
                                1 - next[idx].disc_percent / 100;
                              next[idx].rate =
                                newAmount /
                                (taxFactor * discFactor * next[idx].qty);
                            }
                            setInvEntries(next);
                          }}
                        />
                      </td>
                    </>
                  )}
                  <td data-valign="top" className={cn(tdTopClass, 'text-center w-10')}>
                    <div className={cn('flex items-center justify-center', controlHeightClass)}>
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() =>
                          setInvEntries(invEntries.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title={t('common.deleteItem')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              <tr className="border-t border-border/70">
                <td colSpan={totalInvCols} className={tdClass}>
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setInvEntries([
                          ...invEntries,
                          {
                            item_id: '',
                            godown_id: '',
                            qty: 0,
                            free_qty: 0,
                            rate: 0,
                            disc_percent: 0,
                            tax_percent: 0,
                            amount: 0,
                            unit: 'pcs',
                            batch_no: '',
                            expiry_date: '',
                            description: '',
                            entry_type:
                              vType.toLowerCase() === 'sales' ||
                              vType.toLowerCase() === 'physical stock'
                                ? 'Outward'
                                : 'Inward',
                          },
                        ])
                      }
                      tabIndex={4500}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors shadow-xs cursor-pointer',
                        activeMeta.buttonBg,
                        activeMeta.buttonHover
                      )}
                    >
                      <PlusCircle className="w-3.5 h-3.5" /> {t('common.addItem')}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="md:hidden divide-y divide-border">
          {invEntries.map((entry, idx) => (
            <div key={idx} className="p-3 sm:p-4 space-y-3 bg-card">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                  {t('voucher.lineItems')} #{idx + 1}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => openQuickItem(idx)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 rounded-md cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" /> {t('common.quick')}
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() =>
                      setInvEntries(invEntries.filter((_, i) => i !== idx))
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> {t('common.deleteItem')}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground font-semibold">
                  {t('common.nameOfItem')}
                </label>
                {(() => {
                  const normalizedId = String(entry.item_id || '').trim();
                  const matchedMaster = normalizedId
                    ? items.find((it) => String(it.id || '').trim() === normalizedId)
                    : undefined;
                  const isMatched = Boolean(matchedMaster);
                  const cleanName = entry.item_name && String(entry.item_name).trim().toLowerCase() !== 'unknown item'
                    ? String(entry.item_name).trim()
                    : '';
                  const hasLegacyContent = Boolean(entry.isLegacyRow || normalizedId || cleanName);
                  const rowFallback = !isMatched && hasLegacyContent ? (cleanName || t('voucher.unmatchedItemFallback')) : undefined;
                  const rowOptions = rowFallback && normalizedId ? [{ id: normalizedId, name: rowFallback }, ...items] : items;
                  return (
                    <SearchableSelect
                      options={rowOptions}
                      value={matchedMaster?.id || entry.item_id}
                      fallbackLabel={rowFallback}
                      onChange={(val) => {
                        const next = [...invEntries];
                        const item = items.find((i) => i.id === val);
                        const unitFromMaster = units.find(
                          (u) => u.id === item?.unit_id
                        )?.name;
                        next[idx].item_id = val;
                        next[idx].item_name = item?.name || '';
                        next[idx].isLegacyRow = false;
                        next[idx].unit =
                          item?.unit_name || unitFromMaster || 'pcs';
                        setInvEntries(next);
                        fetchItemStock(val, entry.godown_id);
                        setFocusedItemId(val);
                      }}
                      onFocus={() => setFocusedItemId(entry.item_id)}
                      placeholder={t('voucher.selectItem')}
                      onQuickCreate={() => openQuickItem(idx)}
                      tabIndex={20 + idx * 15}
                      compact={isFieldCompact}
                      fieldSize={fieldSize}
                    />
                  );
                })()}
                {renderOnDemandStockStatus(
                  `mobile-inv-${idx}`,
                  entry.item_id,
                  entry.godown_id,
                  entry.qty,
                  entry.unit
                )}
                {provideStockItemDesc && (
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={stockItemDescMaxLength}
                      tabIndex={20 + idx * 15 + 1}
                      value={entry.description || ''}
                      onChange={(e) => {
                        const next = [...invEntries];
                        next[idx].description = e.target.value.slice(0, stockItemDescMaxLength);
                        setInvEntries(next);
                      }}
                      placeholder={t('voucher.itemDescPlaceholder')}
                      className="w-full bg-background border border-border rounded-md px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/70 outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                    />
                    {(entry.description || '').length > 0 && (
                      <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                        {(entry.description || '').length}/{stockItemDescMaxLength}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {isGodownEnabled && (
                  <div className="col-span-2 sm:col-span-1 space-y-1">
                    <label className="text-[11px] text-muted-foreground font-semibold">
                      {t('common.godown')}
                    </label>
                    {(() => {
                      const normalizedGodownId = String(entry.godown_id || '').trim();
                      const matchedGodown = normalizedGodownId
                        ? godowns.find((g) => String(g.id || '').trim() === normalizedGodownId)
                        : undefined;
                      const cleanGodownName = entry.godown_name && String(entry.godown_name).trim().toLowerCase() !== 'unknown godown'
                        ? String(entry.godown_name).trim()
                        : '';
                      const godownFallback = !matchedGodown && (normalizedGodownId || cleanGodownName)
                        ? (cleanGodownName || t('voucher.unmatchedGodownFallback'))
                        : undefined;
                      const godownOptions = godownFallback && normalizedGodownId
                        ? [{ id: normalizedGodownId, name: godownFallback }, ...godowns]
                        : godowns;
                      return (
                        <SearchableSelect
                          options={godownOptions}
                          value={matchedGodown?.id || entry.godown_id}
                          fallbackLabel={godownFallback}
                          onChange={(val) => {
                            const next = [...invEntries];
                            const g = godowns.find((gd) => gd.id === val);
                            next[idx].godown_id = val;
                            next[idx].godown_name = g?.name || '';
                            setInvEntries(next);
                          }}
                          tabIndex={21 + idx * 15}
                          placeholder={t('voucher.selectGodown')}
                          compact={isFieldCompact}
                          fieldSize={fieldSize}
                        />
                      );
                    })()}
                  </div>
                )}

                {showBatchCol && (
                  <div className="space-y-1">
                    <label className="text-[11px] text-muted-foreground font-semibold">
                      {t('common.batch')}
                    </label>
                    <input
                      type="text"
                      tabIndex={22 + idx * 15}
                      className={cellInputClass}
                      placeholder={t('common.batch')}
                      value={entry.batch_no || ''}
                      onChange={(e) => {
                        const next = [...invEntries];
                        next[idx].batch_no = e.target.value;
                        setInvEntries(next);
                      }}
                    />
                  </div>
                )}

                {showExpiryCol && (
                  <div className="space-y-1">
                    <label className="text-[11px] text-muted-foreground font-semibold">
                      {t('common.expiry')}
                    </label>
                    <DateInput
                      value={entry.expiry_date || ''}
                      onChange={(val) => {
                        const next = [...invEntries];
                        next[idx].expiry_date = val;
                        setInvEntries(next);
                      }}
                      tabIndex={23 + idx * 15}
                      className="w-full"
                      compact={isFieldCompact}
                      fieldSize={fieldSize}
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] text-muted-foreground font-semibold">
                    {t('common.quantity')} ({entry.unit})
                  </label>
                  <input
                    type="number"
                    tabIndex={24 + idx * 15}
                    className={cn(cellInputClass, 'text-right')}
                    value={entry.qty ?? ''}
                    onFocus={(e) => e.target.value === '0' && e.target.select()}
                    onChange={(e) => {
                      const next = [...invEntries];
                      const val = Number(e.target.value);
                      next[idx].qty = val;
                      const item = items.find((i) => i.id === entry.item_id);
                      if (
                        item &&
                        item.scheme_qty &&
                        item.scheme_free_qty &&
                        val >= item.scheme_qty
                      ) {
                        const multiplier = Math.floor(val / item.scheme_qty);
                        next[idx].free_qty = multiplier * item.scheme_free_qty;
                      }
                      next[idx].amount = calculateRowAmount(
                        next[idx].qty,
                        next[idx].rate,
                        next[idx].disc_percent,
                        next[idx].tax_percent
                      );
                      setInvEntries(next);
                    }}
                  />
                </div>

                {showFreeCol && (
                  <div className="space-y-1">
                    <label className="text-[11px] text-muted-foreground font-semibold">
                      {t('common.free')}
                    </label>
                    <input
                      type="number"
                      tabIndex={25 + idx * 15}
                      className={cn(
                        cellInputClass,
                        'text-right font-semibold text-emerald-600 dark:text-emerald-400'
                      )}
                      value={entry.free_qty ?? ''}
                      onFocus={(e) => e.target.value === '0' && e.target.select()}
                      onChange={(e) => {
                        const next = [...invEntries];
                        next[idx].free_qty = Number(e.target.value);
                        setInvEntries(next);
                      }}
                    />
                  </div>
                )}

                {showRateBlock && (
                  <>
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground font-semibold">
                        {t('common.rate')}
                      </label>
                      <input
                        type="number"
                        tabIndex={26 + idx * 15}
                        className={cn(cellInputClass, 'text-right')}
                        value={entry.rate ?? ''}
                        onFocus={(e) => e.target.value === '0' && e.target.select()}
                        onChange={(e) => {
                          const next = [...invEntries];
                          next[idx].rate = Number(e.target.value);
                          next[idx].amount = calculateRowAmount(
                            next[idx].qty,
                            next[idx].rate,
                            next[idx].disc_percent,
                            next[idx].tax_percent
                          );
                          setInvEntries(next);
                        }}
                      />
                    </div>

                    {showDiscCol && (
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground font-semibold">
                          {t('common.discPercent')}
                        </label>
                        <input
                          type="number"
                          tabIndex={27 + idx * 15}
                          className={cn(cellInputClass, 'text-right')}
                          value={entry.disc_percent ?? ''}
                          onFocus={(e) => e.target.value === '0' && e.target.select()}
                          onChange={(e) => {
                            const next = [...invEntries];
                            next[idx].disc_percent = Number(e.target.value);
                            next[idx].amount = calculateRowAmount(
                              next[idx].qty,
                              next[idx].rate,
                              next[idx].disc_percent,
                              next[idx].tax_percent
                            );
                            setInvEntries(next);
                          }}
                        />
                      </div>
                    )}

                    {showTaxCol && (
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground font-semibold">
                          {t('common.taxPercent')}
                        </label>
                        <input
                          type="number"
                          tabIndex={28 + idx * 15}
                          className={cn(cellInputClass, 'text-right')}
                          value={entry.tax_percent ?? ''}
                          onFocus={(e) => e.target.value === '0' && e.target.select()}
                          onChange={(e) => {
                            const next = [...invEntries];
                            next[idx].tax_percent = Number(e.target.value);
                            next[idx].amount = calculateRowAmount(
                              next[idx].qty,
                              next[idx].rate,
                              next[idx].disc_percent,
                              next[idx].tax_percent
                            );
                            setInvEntries(next);
                          }}
                        />
                      </div>
                    )}
                  </>
                )}
              </div>

              {showRateBlock && (
                <div className="flex items-center justify-between pt-2 border-t border-border/70">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {t('common.amount')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-foreground">
                      {baseCurrencySymbol}
                    </span>
                    <input
                      type="number"
                      tabIndex={29 + idx * 15}
                      className={cn(cellInputClass, 'w-28 text-right font-bold')}
                      value={entry.amount || ''}
                      onFocus={(e) => e.target.value === '0' && e.target.select()}
                      onChange={(e) => {
                        const next = [...invEntries];
                        const newAmount = Number(e.target.value);
                        next[idx].amount = newAmount;
                        if (next[idx].qty > 0) {
                          const taxFactor = 1 + next[idx].tax_percent / 100;
                          const discFactor = 1 - next[idx].disc_percent / 100;
                          next[idx].rate =
                            newAmount /
                            (taxFactor * discFactor * next[idx].qty);
                        }
                        setInvEntries(next);
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          ))}

          <div className="p-3 sm:p-4">
            <button
              type="button"
              tabIndex={4500}
              onClick={() =>
                setInvEntries([
                  ...invEntries,
                  {
                    item_id: '',
                    godown_id: '',
                    qty: 0,
                    free_qty: 0,
                    rate: 0,
                    disc_percent: 0,
                    tax_percent: 0,
                    amount: 0,
                    unit: 'pcs',
                    batch_no: '',
                    expiry_date: '',
                    description: '',
                    entry_type:
                      vType === 'Sales' || vType === 'Physical Stock'
                        ? 'Outward'
                        : 'Inward',
                  },
                ])
              }
              className={cn(
                'w-full py-2.5 rounded-lg text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer',
                activeMeta.buttonBg,
                activeMeta.buttonHover
              )}
            >
              <PlusCircle className="w-4 h-4" /> {t('common.addItem')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isSingleEntry) {
    return (
      <div className="flex-1 md:overflow-y-auto overflow-x-auto border-b border-border">
        {/* Desktop/Tablet Table */}
        <table className="hidden md:table w-full text-left border-collapse min-w-[560px]">
          <thead className="bg-muted/50 sticky top-0 z-10">
            <tr>
              <th className={cn(thClass, 'w-10 text-center')}>#</th>
              <th className={thClass}>{t('common.particulars')}</th>
              <th className={cn(thClass, 'text-right w-48')}>{t('common.amount')}</th>
              <th className={cn(thClass, 'w-12 text-center')}></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {accEntries.map((entry, idx) => (
              <tr
                key={idx}
                data-valign="top"
                className="group hover:bg-muted/35 focus-within:bg-primary/[0.03] transition-colors align-top"
              >
                <td data-valign="top" className={cn(tdTopClass, 'text-center text-xs text-muted-foreground tabular-nums')}>
                  <div className={cn('flex items-center justify-center', controlHeightClass)}>
                    {idx + 1}
                  </div>
                </td>
                <td data-valign="top" className={tdTopClass}>
                  <SearchableSelect
                    options={ledgers}
                    value={entry.ledger_id}
                    onChange={(val) => {
                      const next = [...accEntries];
                      next[idx].ledger_id = val;
                      setAccEntries(next);
                    }}
                    placeholder={t('voucher.selectParticulars')}
                    onQuickCreate={() => openQuickLedger('', 'particulars', idx)}
                    tabIndex={20 + idx * 10}
                    compact={compactSelect}
                    fieldSize={fieldSize}
                  />
                </td>
                <td data-valign="top" className={cn(tdTopClass, 'w-48')}>
                  <input
                    type="number"
                    tabIndex={21 + idx * 10}
                    className={cn(cellInputClass, 'text-right font-bold')}
                    value={entry.amount ?? ''}
                    onFocus={(e) => e.target.value === '0' && e.target.select()}
                    onChange={(e) => {
                      const next = [...accEntries];
                      next[idx].amount = Number(e.target.value);
                      setAccEntries(next);
                    }}
                    onKeyDown={(e) => {
                      if (
                        e.key === 'Enter' ||
                        (e.key === 'Tab' && !e.shiftKey)
                      ) {
                        if (idx < accEntries.length - 1) {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const nextInput = document.querySelector(
                              `[tabindex="${20 + (idx + 1) * 10}"]`
                            ) as HTMLElement;
                            nextInput?.focus();
                          }
                        } else if (showBankDetails) {
                          e.preventDefault();
                          bankTxTypeRef.current?.focus();
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          narrationRef.current?.focus();
                        }
                      }
                    }}
                  />
                </td>
                <td data-valign="top" className={cn(tdTopClass, 'text-center w-12')}>
                  <div className={cn('flex items-center justify-center', controlHeightClass)}>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() =>
                        setAccEntries(accEntries.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      title={t('common.deleteItem')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            <tr className="border-t border-border/70">
              <td colSpan={4} className={tdClass}>
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setAccEntries([
                        ...accEntries,
                        { ledger_id: '', debit: 0, credit: 0, amount: 0, type: 'Dr' },
                      ])
                    }
                    tabIndex={4500}
                    onKeyDown={(e) => {
                      if (
                        e.key === 'Tab' &&
                        !e.shiftKey &&
                        showBankDetails
                      ) {
                        e.preventDefault();
                        bankTxTypeRef.current?.focus();
                      }
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors shadow-xs cursor-pointer',
                      activeMeta.buttonBg,
                      activeMeta.buttonHover
                    )}
                  >
                    <PlusCircle className="w-3.5 h-3.5" /> {t('common.addItem')}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Mobile Cards for Single Entry */}
        <div className="md:hidden divide-y divide-border">
          {accEntries.map((entry, idx) => (
            <div key={idx} className="p-3 space-y-2.5 bg-card">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                  #{idx + 1}
                </span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() =>
                    setAccEntries(accEntries.filter((_, i) => i !== idx))
                  }
                  className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <SearchableSelect
                options={ledgers}
                value={entry.ledger_id}
                onChange={(val) => {
                  const next = [...accEntries];
                  next[idx].ledger_id = val;
                  setAccEntries(next);
                }}
                tabIndex={20 + idx * 10}
                placeholder={t('voucher.selectParticulars')}
                onQuickCreate={() => openQuickLedger('', 'particulars', idx)}
                compact={compactSelect}
                fieldSize={fieldSize}
              />
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground font-semibold">
                  {t('common.amount')}
                </label>
                <input
                  type="number"
                  tabIndex={21 + idx * 10}
                  className={cn(cellInputClass, 'text-right font-bold')}
                  value={entry.amount ?? ''}
                  onFocus={(e) => e.target.value === '0' && e.target.select()}
                  onChange={(e) => {
                    const next = [...accEntries];
                    next[idx].amount = Number(e.target.value);
                    setAccEntries(next);
                  }}
                />
              </div>
            </div>
          ))}
          <div className="p-3">
            <button
              type="button"
              tabIndex={4500}
              onClick={() =>
                setAccEntries([
                  ...accEntries,
                  { ledger_id: '', debit: 0, credit: 0, amount: 0, type: 'Dr' },
                ])
              }
              className={cn(
                'w-full py-2.5 rounded-lg text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer',
                activeMeta.buttonBg,
                activeMeta.buttonHover
              )}
            >
              <PlusCircle className="w-4 h-4" /> {t('common.addItem')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Default: Double Entry (Journal / Contra)
  return (
    <div className="flex-1 md:overflow-y-auto overflow-x-auto border-b border-border">
      {/* Desktop/Tablet Table */}
      <table className="hidden md:table w-full text-left border-collapse min-w-[680px]">
        <thead className="bg-muted/50 sticky top-0 z-10">
          <tr>
            <th className={cn(thClass, 'w-10 text-center')}>#</th>
            <th className={cn(thClass, 'w-24')}>{t('common.drCr')}</th>
            <th className={thClass}>{t('common.particulars')}</th>
            <th className={cn(thClass, 'text-right w-44')}>{t('common.debit')}</th>
            <th className={cn(thClass, 'text-right w-44')}>{t('common.credit')}</th>
            <th className={cn(thClass, 'w-12 text-center')}></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {accEntries.map((entry, idx) => (
            <tr
              key={idx}
              data-valign="top"
              className="group hover:bg-muted/35 focus-within:bg-primary/[0.03] transition-colors align-top"
            >
              <td data-valign="top" className={cn(tdTopClass, 'text-center text-xs text-muted-foreground tabular-nums')}>
                <div className={cn('flex items-center justify-center', controlHeightClass)}>
                  {idx + 1}
                </div>
              </td>
              <td data-valign="top" className={cn(tdTopClass, 'w-24')}>
                <select
                  value={entry.type}
                  tabIndex={20 + idx * 10}
                  onChange={(e) => {
                    const next = [...accEntries];
                    next[idx].type = e.target.value;
                    if (next[idx].type === 'Dr') next[idx].credit = 0;
                    else next[idx].debit = 0;
                    setAccEntries(next);
                  }}
                  className={cn(cellInputClass, 'font-semibold')}
                >
                  <option value="Dr">Dr</option>
                  <option value="Cr">Cr</option>
                </select>
              </td>
              <td data-valign="top" className={tdTopClass}>
                <SearchableSelect
                  options={ledgers}
                  value={entry.ledger_id}
                  onChange={(val) => {
                    const next = [...accEntries];
                    next[idx].ledger_id = val;
                    setAccEntries(next);
                  }}
                  placeholder={t('voucher.selectParticulars')}
                  onQuickCreate={() => openQuickLedger('', 'particulars', idx)}
                  tabIndex={21 + idx * 10}
                  compact={compactSelect}
                  fieldSize={fieldSize}
                />
              </td>
              <td data-valign="top" className={cn(tdTopClass, 'w-44')}>
                <input
                  type="number"
                  disabled={entry.type === 'Cr'}
                  tabIndex={entry.type === 'Cr' ? -1 : 22 + idx * 10}
                  className={cn(
                    cellInputClass,
                    'text-right font-semibold',
                    entry.type === 'Cr' && 'opacity-30 cursor-not-allowed'
                  )}
                  value={entry.debit ?? ''}
                  onFocus={(e) => e.target.value === '0' && e.target.select()}
                  onChange={(e) => {
                    const next = [...accEntries];
                    next[idx].debit = Number(e.target.value);
                    setAccEntries(next);
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' ||
                      (e.key === 'Tab' && !e.shiftKey)
                    ) {
                      if (idx < accEntries.length - 1) {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const nextInput = document.querySelector(
                            `[tabindex="${20 + (idx + 1) * 10}"]`
                          ) as HTMLElement;
                          nextInput?.focus();
                        }
                      } else if (showBankDetails && entry.type === 'Dr') {
                        e.preventDefault();
                        bankTxTypeRef.current?.focus();
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        narrationRef.current?.focus();
                      }
                    }
                  }}
                />
              </td>
              <td data-valign="top" className={cn(tdTopClass, 'w-44')}>
                <input
                  type="number"
                  disabled={entry.type === 'Dr'}
                  tabIndex={entry.type === 'Dr' ? -1 : 23 + idx * 10}
                  className={cn(
                    cellInputClass,
                    'text-right font-semibold',
                    entry.type === 'Dr' && 'opacity-30 cursor-not-allowed'
                  )}
                  value={entry.credit ?? ''}
                  onFocus={(e) => e.target.value === '0' && e.target.select()}
                  onChange={(e) => {
                    const next = [...accEntries];
                    next[idx].credit = Number(e.target.value);
                    setAccEntries(next);
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' ||
                      (e.key === 'Tab' && !e.shiftKey)
                    ) {
                      if (idx < accEntries.length - 1) {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const nextInput = document.querySelector(
                            `[tabindex="${20 + (idx + 1) * 10}"]`
                          ) as HTMLElement;
                          nextInput?.focus();
                        }
                      } else if (showBankDetails) {
                        e.preventDefault();
                        bankTxTypeRef.current?.focus();
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        narrationRef.current?.focus();
                      }
                    }
                  }}
                />
              </td>
              <td data-valign="top" className={cn(tdTopClass, 'text-center w-12')}>
                <div className={cn('flex items-center justify-center', controlHeightClass)}>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() =>
                      setAccEntries(accEntries.filter((_, i) => i !== idx))
                    }
                    className="p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    title={t('common.deleteItem')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
          <tr className="border-t border-border/70">
            <td colSpan={6} className={tdClass}>
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() =>
                    setAccEntries([
                      ...accEntries,
                      { ledger_id: '', debit: 0, credit: 0, amount: 0, type: 'Dr' },
                    ])
                  }
                  tabIndex={4500}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Tab' &&
                      !e.shiftKey &&
                      showBankDetails
                    ) {
                      e.preventDefault();
                      bankTxTypeRef.current?.focus();
                    }
                  }}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors shadow-xs cursor-pointer',
                    activeMeta.buttonBg,
                    activeMeta.buttonHover
                  )}
                >
                  <PlusCircle className="w-3.5 h-3.5" /> {t('common.addItem')}
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Mobile Cards for Journal / Contra */}
      <div className="md:hidden divide-y divide-border">
        {accEntries.map((entry, idx) => (
          <div key={idx} className="p-3 space-y-2.5 bg-card">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                #{idx + 1}
              </span>
              <button
                type="button"
                tabIndex={-1}
                onClick={() =>
                  setAccEntries(accEntries.filter((_, i) => i !== idx))
                }
                className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-1 space-y-1">
                <label className="text-[11px] text-muted-foreground font-semibold">
                  {t('common.drCr')}
                </label>
                <select
                  value={entry.type}
                  tabIndex={20 + idx * 10}
                  onChange={(e) => {
                    const next = [...accEntries];
                    next[idx].type = e.target.value;
                    if (next[idx].type === 'Dr') next[idx].credit = 0;
                    else next[idx].debit = 0;
                    setAccEntries(next);
                  }}
                  className={cn(cellInputClass, 'font-semibold')}
                >
                  <option value="Dr">Dr</option>
                  <option value="Cr">Cr</option>
                </select>
              </div>
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] text-muted-foreground font-semibold">
                  {entry.type === 'Dr' ? t('common.debit') : t('common.credit')}
                </label>
                <input
                  type="number"
                  tabIndex={22 + idx * 10}
                  className={cn(cellInputClass, 'text-right font-bold')}
                  value={entry.type === 'Dr' ? entry.debit ?? '' : entry.credit ?? ''}
                  onFocus={(e) => e.target.value === '0' && e.target.select()}
                  onChange={(e) => {
                    const next = [...accEntries];
                    if (entry.type === 'Dr') {
                      next[idx].debit = Number(e.target.value);
                    } else {
                      next[idx].credit = Number(e.target.value);
                    }
                    setAccEntries(next);
                  }}
                />
              </div>
            </div>
            <SearchableSelect
              options={ledgers}
              value={entry.ledger_id}
              onChange={(val) => {
                const next = [...accEntries];
                next[idx].ledger_id = val;
                setAccEntries(next);
              }}
              tabIndex={21 + idx * 10}
              placeholder={t('voucher.selectParticulars')}
              onQuickCreate={() => openQuickLedger('', 'particulars', idx)}
              compact={compactSelect}
              fieldSize={fieldSize}
            />
          </div>
        ))}
        <div className="p-3">
          <button
            type="button"
            tabIndex={4500}
            onClick={() =>
              setAccEntries([
                ...accEntries,
                { ledger_id: '', debit: 0, credit: 0, amount: 0, type: 'Dr' },
              ])
            }
            className={cn(
              'w-full py-2.5 rounded-lg text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer',
              activeMeta.buttonBg,
              activeMeta.buttonHover
            )}
          >
            <PlusCircle className="w-4 h-4" /> {t('common.addItem')}
          </button>
        </div>
      </div>
    </div>
  );
};
