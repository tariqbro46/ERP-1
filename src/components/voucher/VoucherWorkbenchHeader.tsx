import React, { useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Eye,
  EyeOff,
  PlusCircle,
  Settings2,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { SearchableSelect } from '../SearchableSelect';
import { SegmentedDateInput } from './SegmentedDateInput';
import { VOUCHER_TYPE_META, VoucherWorkbenchProps } from './types';

const ALL_VOUCHER_TYPES = [
  'Sales',
  'Purchase',
  'Payment',
  'Receipt',
  'Contra',
  'Journal',
  'Physical Stock',
  'Stock Journal',
];

export const VoucherWorkbenchHeader: React.FC<VoucherWorkbenchProps> = ({
  vType,
  setVType,
  vDate,
  setVDate,
  refNo,
  setRefNo,
  refNoInputRef,
  currency,
  setCurrency,
  exchangeRate,
  setExchangeRate,
  baseCurrencySymbol,
  partyLedgerId,
  setPartyLedgerId,
  salesPurchaseLedgerId,
  setSalesPurchaseLedgerId,
  bankCashLedgerId,
  setBankCashLedgerId,
  salespersonId,
  setSalespersonId,
  selectedMillWarehouseId = '',
  setSelectedMillWarehouseId,
  consigneeName = '',
  setConsigneeName,
  consigneeAddress = '',
  setConsigneeAddress,
  consigneePhone = '',
  setConsigneePhone,
  shipToLabel = 'Ship to',
  showShipTo = true,
  ledgers,
  users,
  balances,
  isInventoryEnabled,
  isMultiCurrencyEnabled,
  showCurrency,
  showExRate,
  showSalesperson,
  showBalanceOption,
  fieldSize,
  isFieldCompact,
  isLayout2,
  voucherHeaderCompact,
  isPhysicalStock,
  isInventory,
  isStockJournal,
  isSingleEntry,
  isJournal,
  openQuickLedger,
  setIsVoucherSettingsOpen,
  isCashOrBankLedger,
  formatBalance,
  checkLimit,
  t,
  language,
}) => {
  const [revealedBalances, setRevealedBalances] = useState<
    Record<string, boolean>
  >({});
  const [showManualShipTo, setShowManualShipTo] = useState(false);

  const selectedPartyLedger = partyLedgerId
    ? ledgers.find((l) => l.id === partyLedgerId)
    : undefined;
  const partyMillWarehouses: Array<{ id: string; name: string; location: string; phone: string }> =
    Array.isArray(selectedPartyLedger?.mill_warehouses)
      ? selectedPartyLedger.mill_warehouses
      : [];
  const hasConsigneeValue = Boolean(consigneeName || consigneeAddress || consigneePhone);
  const showShipToStrip =
    showShipTo &&
    !isPhysicalStock &&
    !isStockJournal &&
    isInventory &&
    Boolean(partyLedgerId) &&
    (partyMillWarehouses.length > 0 || hasConsigneeValue || showManualShipTo);

  const baseAvailableTypes = ALL_VOUCHER_TYPES.filter(
    (type) =>
      isInventoryEnabled ||
      (type !== 'Sales' &&
        type !== 'Purchase' &&
        type !== 'Physical Stock' &&
        type !== 'Stock Journal')
  );
  const availableTypes = vType && !baseAvailableTypes.includes(vType)
    ? [vType, ...baseAvailableTypes]
    : baseAvailableTypes;

  const activeMeta = VOUCHER_TYPE_META[vType] || VOUCHER_TYPE_META.Sales;
  const showCurrencyField = isMultiCurrencyEnabled && showCurrency;
  const showExRateField = isMultiCurrencyEnabled && showExRate;
  const showSalespersonField =
    showSalesperson &&
    (vType === 'Sales' ||
      vType === 'Purchase' ||
      vType === 'Payment' ||
      vType === 'Receipt');
  const hasOptionalConfigFields =
    showCurrencyField || showExRateField || showSalespersonField;
  const hasPartyOrAccountRow =
    !isPhysicalStock &&
    !isStockJournal &&
    (isInventory || isJournal || isSingleEntry);

  const heightClass =
    fieldSize === 'small'
      ? 'h-7'
      : fieldSize === 'semi-compact'
        ? 'h-8'
        : fieldSize === 'large'
          ? 'h-11'
          : 'h-10';

  const labelClass = cn(
    'text-muted-foreground font-semibold tracking-wide select-none leading-none whitespace-nowrap',
    fieldSize === 'small'
      ? 'text-[10px]'
      : fieldSize === 'semi-compact'
        ? 'text-[10.5px]'
        : fieldSize === 'large'
          ? 'text-xs'
          : 'text-[11px]'
  );

  const inputClass = cn(
    'w-full bg-background border border-border rounded-lg text-foreground transition-colors outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 font-medium tabular-nums',
    fieldSize === 'small'
      ? 'px-2.5 py-0.5 text-[11px] h-7'
      : fieldSize === 'semi-compact'
        ? 'px-2.5 py-1 text-xs h-8'
        : fieldSize === 'large'
          ? 'px-3.5 py-2 text-sm h-11'
          : 'px-3 py-1.5 text-xs sm:text-sm h-10'
  );

  const salesPurchaseOptions = ledgers.filter((l) => {
    if (salesPurchaseLedgerId && l.id === salesPurchaseLedgerId) return true;
    const gName = String(l.group_name || l.ledger_groups?.name || '')
      .toLowerCase()
      .trim();
    const vTypeLower = vType.toLowerCase();
    const isSalesFamily = ['sales', 'delivery note', 'sales return', 'credit note'].includes(vTypeLower);
    const isPurchaseFamily = ['purchase', 'receipt note', 'purchase return', 'debit note'].includes(vTypeLower);
    return (
      gName.includes(vTypeLower) ||
      (isSalesFamily &&
        (gName.includes('sales') || l.group_id === 'g_sales' || l.name?.toLowerCase().includes('sales'))) ||
      (isPurchaseFamily &&
        (gName.includes('purchase') || l.group_id === 'g_purchase' || l.name?.toLowerCase().includes('purchase')))
    );
  });

  const bankCashOptions = ledgers.filter((l) => isCashOrBankLedger(l) || (bankCashLedgerId && l.id === bankCashLedgerId));

  const resolveInMemoryBalance = (ledgerId: string): number => {
    if (balances[ledgerId] !== undefined) {
      return Number(balances[ledgerId]);
    }
    const ledger = ledgers.find((l) => l.id === ledgerId);
    return Number(ledger?.current_balance ?? ledger?.opening_balance ?? 0);
  };

  const renderOnDemandBalance = (
    slot: 'party' | 'sales' | 'account',
    ledgerId: string
  ) => {
    if (!showBalanceOption || !ledgerId) return null;
    const key = `${slot}:${ledgerId}`;
    const isShown = Boolean(revealedBalances[key]);

    if (!isShown) {
      return (
        <div className="pt-0.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={() =>
              setRevealedBalances((prev) => ({ ...prev, [key]: true }))
            }
            className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-1 cursor-pointer leading-tight"
          >
            <Eye className="w-3 h-3 shrink-0" />
            {t('voucher.showBalance')}
          </button>
        </div>
      );
    }

    const bal = resolveInMemoryBalance(ledgerId);
    return (
      <div className="pt-0.5 flex items-center justify-between gap-2 text-[11px] leading-tight tabular-nums">
        <span className="text-muted-foreground truncate">
          {t('common.currentBalance')}:{' '}
          <strong className="text-foreground">{formatBalance(bal)}</strong>
        </span>
        <button
          type="button"
          tabIndex={-1}
          onClick={() =>
            setRevealedBalances((prev) => ({ ...prev, [key]: false }))
          }
          className="text-[10px] text-muted-foreground hover:text-foreground inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
        >
          <EyeOff className="w-3 h-3" />
          {t('voucher.hideBalance')}
        </button>
      </div>
    );
  };

  return (
    <div
      className={cn(
        'border-b border-border bg-card shrink-0 z-30',
        isLayout2 ? 'md:sticky md:top-0' : 'md:sticky md:top-0',
        voucherHeaderCompact
          ? 'px-3 py-2 sm:px-4 sm:py-2.5 space-y-2'
          : 'px-3 py-2.5 sm:px-5 sm:py-3.5 space-y-2.5'
      )}
    >
      {/* Primary Single Balanced Header Row on Desktop / Responsive Grid on Mobile */}
      <div className="grid grid-cols-2 gap-2.5 lg:flex lg:items-start lg:gap-2.5">
        {/* Reference No. (Compact) */}
        <div className="col-span-1 order-2 lg:order-1 lg:w-[130px] xl:w-[144px] lg:shrink-0 space-y-1">
          <div className="flex items-center justify-between h-4">
            <label className={labelClass}>{t('common.referenceNo')}</label>
          </div>
          <input
            ref={refNoInputRef}
            type="text"
            value={refNo || ''}
            onChange={(e) => setRefNo(e.target.value)}
            placeholder="e.g. REF-001"
            tabIndex={1}
            autoFocus
            className={inputClass}
          />
        </div>

        {/* Date (Compact) */}
        <div className="col-span-1 order-3 lg:order-2 lg:w-[138px] xl:w-[150px] lg:shrink-0 space-y-1">
          <div className="flex items-center justify-between h-4">
            <label className={labelClass}>{t('common.date')}</label>
          </div>
          <SegmentedDateInput
            value={vDate || ''}
            onChange={setVDate}
            tabIndex={2}
            className="w-full"
            compact={isFieldCompact}
            fieldSize={fieldSize}
          />
        </div>

        {/* Party Name + Sales/Purchase Ledger (Inventory) OR Party Name (Journal) OR Account (Single Entry) */}
        {!isPhysicalStock && !isStockJournal && isInventory && (
          <>
            <div className="col-span-2 order-4 lg:order-3 lg:flex-1 lg:min-w-[210px] space-y-1">
              <div className="flex items-center justify-between gap-2 h-4">
                <label className={labelClass}>{t('common.partyName')}</label>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => openQuickLedger('Sundry', 'party')}
                  className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-1 cursor-pointer leading-none"
                >
                  <PlusCircle className="w-3 h-3" /> {t('common.quick')}
                </button>
              </div>
              <SearchableSelect
                options={ledgers}
                value={partyLedgerId}
                onChange={setPartyLedgerId}
                placeholder={t('voucher.selectParty')}
                onQuickCreate={() => openQuickLedger('Sundry', 'party')}
                tabIndex={3}
                compact={isFieldCompact}
                fieldSize={fieldSize}
              />
              {renderOnDemandBalance('party', partyLedgerId)}
            </div>

            <div className="col-span-2 order-5 lg:order-4 lg:w-[190px] xl:w-[225px] lg:shrink-0 space-y-1">
              <div className="flex items-center justify-between gap-2 h-4">
                <label className={labelClass}>
                  {vType === 'Sales'
                    ? t('common.salesLedger')
                    : t('common.purchaseLedger')}
                </label>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => openQuickLedger(vType, 'sales')}
                  className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-1 cursor-pointer leading-none"
                >
                  <PlusCircle className="w-3 h-3" /> {t('common.quick')}
                </button>
              </div>
              <SearchableSelect
                options={salesPurchaseOptions}
                value={salesPurchaseLedgerId}
                onChange={setSalesPurchaseLedgerId}
                placeholder={
                  vType === 'Sales'
                    ? t('common.salesLedger')
                    : t('common.purchaseLedger')
                }
                onQuickCreate={() => openQuickLedger(vType, 'sales')}
                tabIndex={4}
                compact={isFieldCompact}
                fieldSize={fieldSize}
              />
              {renderOnDemandBalance('sales', salesPurchaseLedgerId)}
            </div>
          </>
        )}

        {!isPhysicalStock && !isStockJournal && isJournal && (
          <div className="col-span-2 order-4 lg:order-3 lg:flex-1 lg:min-w-[240px] space-y-1">
            <div className="flex items-center justify-between gap-2 h-4">
              <label className={labelClass}>{t('common.partyName')}</label>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => openQuickLedger('Sundry', 'party')}
                className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-1 cursor-pointer leading-none"
              >
                <PlusCircle className="w-3 h-3" /> {t('common.quick')}
              </button>
            </div>
            <SearchableSelect
              options={ledgers}
              value={partyLedgerId}
              onChange={setPartyLedgerId}
              placeholder={t('voucher.selectParty')}
              onQuickCreate={() => openQuickLedger('Sundry', 'party')}
              tabIndex={3}
              compact={isFieldCompact}
              fieldSize={fieldSize}
            />
            {renderOnDemandBalance('party', partyLedgerId)}
          </div>
        )}

        {!isPhysicalStock && !isStockJournal && isSingleEntry && (
          <div className="col-span-2 order-4 lg:order-3 lg:flex-1 lg:min-w-[240px] space-y-1">
            <div className="flex items-center justify-between gap-2 h-4">
              <label className={labelClass}>{t('common.account')}</label>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => openQuickLedger('Bank', 'account')}
                className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-1 cursor-pointer leading-none"
              >
                <PlusCircle className="w-3 h-3" /> {t('common.quick')}
              </button>
            </div>
            <SearchableSelect
              options={bankCashOptions}
              value={bankCashLedgerId}
              onChange={setBankCashLedgerId}
              placeholder={t('voucher.selectAccount')}
              onQuickCreate={() => openQuickLedger('Bank', 'account')}
              tabIndex={3}
              compact={isFieldCompact}
              fieldSize={fieldSize}
            />
            {renderOnDemandBalance('account', bankCashLedgerId)}
          </div>
        )}

        {/* Colored Voucher Type Dropdown + Settings Trigger (Skipped on Tab) */}
        <div
          className={cn(
            'col-span-2 order-1 lg:order-5 lg:w-[215px] xl:w-[235px] lg:shrink-0 space-y-1',
            !hasPartyOrAccountRow && 'lg:ml-auto'
          )}
        >
          <div className="flex items-center justify-between gap-2 h-4">
            <label className={labelClass}>{t('common.voucherType')}</label>
            <span
              className={cn(
                'text-[9.5px] font-bold uppercase tracking-wider truncate',
                activeMeta.activeText
              )}
            >
              {activeMeta.badgeText}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <span
                className={cn(
                  'pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full',
                  activeMeta.accentBar
                )}
                aria-hidden="true"
              />
              <select
                value={vType}
                onChange={(e) => setVType(e.target.value)}
                aria-label={t('common.voucherType')}
                tabIndex={-1}
                className={cn(
                  'w-full appearance-none rounded-lg border-2 pl-6 pr-7 font-bold text-xs sm:text-sm outline-none transition-colors cursor-pointer',
                  heightClass,
                  activeMeta.activeBorder,
                  activeMeta.activeBg,
                  activeMeta.activeText
                )}
              >
                {availableTypes.map((type) => {
                  const meta = VOUCHER_TYPE_META[type];
                  return (
                    <option
                      key={type}
                      value={type}
                      className="bg-card text-foreground font-semibold"
                    >
                      {type}
                      {meta?.shortcut ? ` (${meta.shortcut})` : ''}
                    </option>
                  );
                })}
              </select>
              <ChevronDown
                className={cn(
                  'pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4',
                  activeMeta.activeText
                )}
                aria-hidden="true"
              />
            </div>

            <button
              type="button"
              tabIndex={-1}
              onClick={() => setIsVoucherSettingsOpen(true)}
              title={t('nav.settings')}
              aria-label={t('nav.settings')}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors whitespace-nowrap shrink-0 cursor-pointer px-2.5',
                heightClass
              )}
            >
              <Settings2 className="w-4 h-4 text-primary shrink-0" />
              <span className="lg:hidden">{t('nav.settings')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Optional Configuration Strip (Completely Hidden when all fields are OFF) */}
      {hasOptionalConfigFields && (
        <div className="pt-2 border-t border-border/60 grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-start gap-2.5">
          {showCurrencyField && (
            <div className="space-y-1 lg:w-[155px]">
              <div className="flex items-center justify-between h-4">
                <label className={labelClass}>{t('common.currency')}</label>
              </div>
              <select
                value={currency}
                onChange={(e) => {
                  if (e.target.value !== baseCurrencySymbol) {
                    if (!checkLimit('multiCurrency')) return;
                  }
                  setCurrency(e.target.value);
                }}
                tabIndex={5}
                className={inputClass}
              >
                <option value="BDT">BDT (৳)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="INR">INR (₹)</option>
              </select>
            </div>
          )}

          {showExRateField && (
            <div className="space-y-1 lg:w-[175px]">
              <div className="flex items-center justify-between gap-1.5 h-4">
                <label className={labelClass}>{t('common.exchangeRate')}</label>
                <div className="group relative flex items-center">
                  <AlertCircle className="w-3 h-3 text-muted-foreground cursor-help" />
                  <div className="absolute bottom-full right-0 mb-2 w-48 p-2 bg-foreground text-background text-[10px] rounded shadow-md hidden group-hover:block z-50">
                    {t('common.exchangeRateDesc')}
                  </div>
                </div>
              </div>
              <input
                type="number"
                step="0.0001"
                value={exchangeRate}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val !== 1) {
                    if (!checkLimit('multiCurrency')) return;
                  }
                  setExchangeRate(val);
                }}
                onFocus={(e) => e.target.value === '0' && e.target.select()}
                tabIndex={6}
                className={inputClass}
              />
            </div>
          )}

          {showSalespersonField && (
            <div className="space-y-1 lg:w-[235px]">
              <div className="flex items-center justify-between h-4">
                <label className={labelClass}>
                  {vType === 'Sales'
                    ? t('common.salesperson')
                    : vType === 'Payment'
                      ? t('common.providedBy')
                      : t('common.receivedBy')}
                </label>
              </div>
              <select
                value={salespersonId}
                onChange={(e) => setSalespersonId(e.target.value)}
                tabIndex={7}
                className={inputClass}
              >
                <option value="">
                  {t('common.select')}{' '}
                  {vType === 'Sales'
                    ? t('common.salesperson')
                    : vType === 'Payment'
                      ? t('common.providedBy')
                      : t('common.receivedBy')}
                  ...
                </option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName || u.email}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
      {/* Mill / Warehouse & Ship to / Delivery to Strip (Inventory Vouchers) */}
      {showShipTo && !isPhysicalStock && !isStockJournal && isInventory && partyLedgerId && (
        showShipToStrip ? (
          <div className="pt-2 border-t border-border/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-end">
            {partyMillWarehouses.length > 0 && (
              <div className="space-y-1 lg:col-span-3">
                <label className={labelClass}>
                  {language === 'bn' ? 'মিল / ওয়্যারহাউস নির্বাচন' : 'Select Mill / Warehouse'}
                </label>
                <select
                  value={selectedMillWarehouseId}
                  onChange={(e) => {
                    const mwId = e.target.value;
                    setSelectedMillWarehouseId?.(mwId);
                    if (!mwId) {
                      setConsigneeName?.('');
                      setConsigneeAddress?.('');
                      setConsigneePhone?.('');
                      return;
                    }
                    const found = partyMillWarehouses.find((m) => String(m.id) === mwId);
                    if (found) {
                      setConsigneeName?.(found.name || '');
                      setConsigneeAddress?.(found.location || '');
                      setConsigneePhone?.(found.phone || '');
                    }
                  }}
                  tabIndex={8}
                  className={inputClass}
                >
                  <option value="">
                    {language === 'bn' ? '— নির্বাচন করুন —' : '— Select Mill / Warehouse —'}
                  </option>
                  {partyMillWarehouses.map((mw, idx) => (
                    <option key={mw.id || idx} value={mw.id || `mw_${idx}`}>
                      {mw.name || mw.location || `Mill ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className={cn('space-y-1', partyMillWarehouses.length > 0 ? 'lg:col-span-3' : 'lg:col-span-4')}>
              <label className={labelClass}>{shipToLabel} — {language === 'bn' ? 'নাম' : 'Name'}</label>
              <input
                type="text"
                list={partyMillWarehouses.length > 0 ? 'voucher-mill-warehouse-list' : undefined}
                value={consigneeName}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setConsigneeName?.(nextVal);
                  const trimmedLower = nextVal.trim().toLowerCase();
                  if (!trimmedLower) {
                    if (!consigneeAddress && !consigneePhone) {
                      setSelectedMillWarehouseId?.('');
                    }
                    return;
                  }
                  const matched = partyMillWarehouses.find(
                    (m) => String(m.name || '').trim().toLowerCase() === trimmedLower
                  );
                  if (matched) {
                    setSelectedMillWarehouseId?.(matched.id || '');
                    setConsigneeAddress?.(matched.location || '');
                    setConsigneePhone?.(matched.phone || '');
                  }
                }}
                placeholder={language === 'bn' ? 'মিল / ওয়্যারহাউসের নাম' : 'Mill / Warehouse Name'}
                tabIndex={9}
                className={inputClass}
              />
              {partyMillWarehouses.length > 0 && (
                <datalist id="voucher-mill-warehouse-list">
                  {partyMillWarehouses.map((mw, idx) =>
                    mw.name ? <option key={mw.id || idx} value={mw.name} /> : null
                  )}
                </datalist>
              )}
            </div>
            <div className={cn('space-y-1', partyMillWarehouses.length > 0 ? 'lg:col-span-3' : 'lg:col-span-4')}>
              <label className={labelClass}>{language === 'bn' ? 'লোকেশন' : 'Location'}</label>
              <input
                type="text"
                value={consigneeAddress}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setConsigneeAddress?.(nextVal);
                  if (!nextVal.trim() && !consigneeName.trim() && !consigneePhone.trim()) {
                    setSelectedMillWarehouseId?.('');
                  }
                }}
                placeholder={language === 'bn' ? 'ডেলিভারি ঠিকানা / লোকেশন' : 'Delivery location'}
                tabIndex={10}
                className={inputClass}
              />
            </div>
            <div className={cn('space-y-1', partyMillWarehouses.length > 0 ? 'lg:col-span-3' : 'lg:col-span-4')}>
              <div className="flex items-center justify-between gap-2">
                <label className={labelClass}>{language === 'bn' ? 'ফোন (নামসহ)' : 'Phone (Contact)'}</label>
                {hasConsigneeValue && (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      setSelectedMillWarehouseId?.('');
                      setConsigneeName?.('');
                      setConsigneeAddress?.('');
                      setConsigneePhone?.('');
                      setShowManualShipTo(false);
                    }}
                    className="text-[10px] text-rose-500 hover:underline cursor-pointer"
                  >
                    {language === 'bn' ? 'মুছুন' : 'Clear'}
                  </button>
                )}
              </div>
              <input
                type="text"
                value={consigneePhone}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setConsigneePhone?.(nextVal);
                  if (!nextVal.trim() && !consigneeName.trim() && !consigneeAddress.trim()) {
                    setSelectedMillWarehouseId?.('');
                  }
                }}
                placeholder="017xxxxxxxx (Name)"
                tabIndex={11}
                className={inputClass}
              />
            </div>
          </div>
        ) : (
          <div className="pt-1 flex justify-end">
            <button
              type="button"
              tabIndex={8}
              onClick={() => setShowManualShipTo(true)}
              className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <PlusCircle className="w-3 h-3" />
              {shipToLabel}
            </button>
          </div>
        )
      )}
    </div>
  );
};
