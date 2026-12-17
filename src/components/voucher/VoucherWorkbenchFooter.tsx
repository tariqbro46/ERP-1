import React from 'react';
import {
  AlertCircle,
  Download,
  Loader2,
  Mail,
  MessageSquare,
  Printer,
  Scan,
  Share2,
  Trash,
  X,
} from 'lucide-react';
import { cn, formatNumber } from '../../lib/utils';
import { DateInput } from '../DateInput';
import { VOUCHER_TYPE_META, VoucherWorkbenchProps } from './types';

export const VoucherWorkbenchFooter: React.FC<VoucherWorkbenchProps> = ({
  vType,
  currency,
  baseCurrencySymbol,
  bankDetails,
  setBankDetails,
  barcodeInput,
  setBarcodeInput,
  handleBarcodeScan,
  narration,
  setNarration,
  globalDiscount,
  setGlobalDiscount,
  globalDiscountType,
  setGlobalDiscountType,
  finalTotal,
  totalTaxAmount,
  totalInvAmount,
  totalSingleAmount,
  totalDebit,
  partyLedgerId,
  bankCashLedgerId,
  invEntries,
  consumptionEntries,
  productionEntries,
  isEdit,
  loading,
  quotaLocked,
  isInventory,
  isSingleEntry,
  isPhysicalStock,
  isStockJournal,
  isBarcodeEnabled,
  showBankDetails,
  showBalancedBadge,
  showShareMenu,
  setShowShareMenu,
  fieldSize,
  isFieldCompact,
  voucherHeaderCompact,
  isLayout2,
  bankTxTypeRef,
  bankInstNoRef,
  bankInstDateRef,
  bankNameRef,
  narrationRef,
  setIsClearModalOpen,
  handleSave,
  handleDelete,
  handlePrint,
  handleDownloadPDF,
  handleShare,
  isBalanced,
  getValidationError,
  showNotification,
  t,
  language,
  inventoryLoadIssue,
}) => {
  const activeMeta = VOUCHER_TYPE_META[vType] || VOUCHER_TYPE_META.Sales;
  const subTotal = isInventory
    ? totalInvAmount
    : isSingleEntry
      ? totalSingleAmount
      : totalDebit;

  const hasStartedEntering = Boolean(
    partyLedgerId ||
      bankCashLedgerId ||
      totalDebit > 0 ||
      totalInvAmount > 0 ||
      totalSingleAmount > 0 ||
      invEntries.some((i) => i.item_id) ||
      consumptionEntries.some((e) => e.item_id) ||
      productionEntries.some((e) => e.item_id) ||
      (inventoryLoadIssue && !inventoryLoadIssue.overrideAllowed)
  );

  const errorMsg =
    !isBalanced() && hasStartedEntering ? getValidationError() : '';

  const inputClass = cn(
    'w-full bg-background border border-border rounded-lg text-foreground transition-colors outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 font-medium',
    fieldSize === 'small'
      ? 'px-2.5 py-0.5 text-[11px] h-7'
      : fieldSize === 'semi-compact'
        ? 'px-2.5 py-1 text-xs h-8'
        : fieldSize === 'large'
          ? 'px-3.5 py-2 text-sm h-11'
          : 'px-3 py-1.5 text-xs sm:text-sm h-10'
  );

  return (
    <div className="shrink-0">
      {/* Barcode Scanner Strip (Hidden unless Inventory + Barcode enabled) */}
      {isInventory && isBarcodeEnabled && (
        <div className="px-3 py-2.5 sm:px-5 border-b border-border bg-muted/20 flex flex-wrap items-center justify-end gap-2">
          <label className="text-xs font-semibold text-muted-foreground inline-flex items-center gap-1.5">
            <Scan className="w-3.5 h-3.5" />
            {t('common.barcodeScan')}
          </label>
          <input
            type="text"
            tabIndex={4990}
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleBarcodeScan(barcodeInput);
              }
            }}
            placeholder={t('common.barcodeScan')}
            className="bg-background border border-border rounded-lg text-foreground px-3 py-1.5 text-xs outline-none focus:border-primary w-full sm:w-56"
          />
        </div>
      )}

      {/* Bank Transaction Details (Shown only when Bank ledger selected) */}
      {showBankDetails && (
        <div className="px-3 py-3 sm:px-5 border-b border-border bg-muted/25 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
            {t('common.bankDetails')}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground font-semibold">
                {t('common.transactionType')}
              </label>
              <select
                ref={bankTxTypeRef}
                tabIndex={5000}
                value={bankDetails.transaction_type}
                onChange={(e) =>
                  setBankDetails({
                    ...bankDetails,
                    transaction_type: e.target.value as any,
                  })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                    e.preventDefault();
                    bankInstNoRef.current?.focus();
                  }
                }}
                className={inputClass}
              >
                <option value="Cheque">Cheque</option>
                <option value="e-Fund Transfer">e-Fund Transfer</option>
                <option value="Others">Others</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground font-semibold">
                {t('common.instNo')}
              </label>
              <input
                ref={bankInstNoRef}
                tabIndex={5001}
                type="text"
                value={bankDetails.instrument_no}
                onChange={(e) =>
                  setBankDetails({
                    ...bankDetails,
                    instrument_no: e.target.value,
                  })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                    e.preventDefault();
                    bankInstDateRef.current?.focus();
                  } else if (e.key === 'Tab' && e.shiftKey) {
                    e.preventDefault();
                    bankTxTypeRef.current?.focus();
                  }
                }}
                placeholder={t('common.instNo')}
                className={inputClass}
              />
            </div>

            <div className="space-y-1">
              <DateInput
                inputRef={bankInstDateRef}
                tabIndex={5002}
                label={t('common.instDate')}
                value={bankDetails.instrument_date}
                onChange={(val) =>
                  setBankDetails({ ...bankDetails, instrument_date: val })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                    e.preventDefault();
                    bankNameRef.current?.focus();
                  } else if (e.key === 'Tab' && e.shiftKey) {
                    e.preventDefault();
                    bankInstNoRef.current?.focus();
                  }
                }}
                className="w-full"
                compact={isFieldCompact}
                fieldSize={fieldSize}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground font-semibold">
                {t('common.bankName')}
              </label>
              <input
                ref={bankNameRef}
                tabIndex={5003}
                type="text"
                value={bankDetails.bank_name}
                onChange={(e) =>
                  setBankDetails({ ...bankDetails, bank_name: e.target.value })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                    e.preventDefault();
                    narrationRef.current?.focus();
                  } else if (e.key === 'Tab' && e.shiftKey) {
                    e.preventDefault();
                    bankInstDateRef.current?.focus();
                  }
                }}
                placeholder={t('common.bankName')}
                className={inputClass}
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Footer: Narration + Totals + Actions */}
      <div
        className={cn(
          'bg-muted/20 border-t border-border transition-colors',
          isLayout2
            ? 'md:sticky md:bottom-0 bg-card/95 md:backdrop-blur-md px-3 py-2.5 sm:px-5 sm:py-3 z-20'
            : voucherHeaderCompact
              ? 'px-3 py-3 sm:px-5 sm:py-3.5'
              : 'px-3 py-3.5 sm:px-5 sm:py-4'
        )}
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          {/* Left: Narration */}
          <div className="lg:col-span-7 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-muted-foreground">
                {t('common.narration')}
              </label>
              {showBalancedBadge && (
                <span
                  className={cn(
                    'text-[11px] font-semibold tabular-nums',
                    isBalanced()
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-muted-foreground'
                  )}
                >
                  {isBalanced() ? t('voucher.balanced') : t('voucher.unbalanced')}
                </span>
              )}
            </div>
            <textarea
              ref={narrationRef}
              value={narration || ''}
              onChange={(e) => setNarration(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Tab' && e.shiftKey && showBankDetails) {
                  e.preventDefault();
                  bankNameRef.current?.focus();
                }
              }}
              tabIndex={5010}
              className={cn(
                'w-full bg-background border border-border rounded-lg text-foreground p-2.5 text-xs sm:text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors resize-none',
                isLayout2 ? 'h-14' : 'h-20'
              )}
              placeholder={t('common.narration')}
            />
          </div>

          {/* Right: Discount + Summary + Action Bar */}
          <div className="lg:col-span-5 flex flex-col items-stretch sm:items-end space-y-3">
            {!isPhysicalStock && !isStockJournal && (
              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 w-full">
                <div className="flex items-center gap-2 bg-background border border-border rounded-lg px-3 py-1.5">
                  <label
                    htmlFor="wbGlobalDiscount"
                    className="text-xs font-semibold text-muted-foreground cursor-pointer whitespace-nowrap"
                  >
                    {t('common.disc')}
                  </label>
                  <input
                    id="wbGlobalDiscount"
                    type="number"
                    value={globalDiscount ?? ''}
                    onFocus={(e) => e.target.value === '0' && e.target.select()}
                    onChange={(e) => setGlobalDiscount(Number(e.target.value))}
                    tabIndex={5011}
                    className="w-20 bg-transparent text-right text-sm font-bold outline-none tabular-nums"
                    placeholder="0"
                  />
                  <select
                    value={globalDiscountType}
                    onChange={(e) =>
                      setGlobalDiscountType(e.target.value as 'fixed' | 'percent')
                    }
                    tabIndex={5012}
                    className="bg-transparent text-xs font-semibold text-muted-foreground outline-none cursor-pointer"
                  >
                    <option value="fixed">
                      {baseCurrencySymbol} {t('common.taka')}
                    </option>
                    <option value="percent">% {t('common.percent')}</option>
                  </select>
                </div>

                <div className="text-right tabular-nums ml-auto sm:ml-0">
                  {(globalDiscount > 0 || totalTaxAmount > 0) && (
                    <div className="flex items-center justify-end gap-3 text-[11px] text-muted-foreground">
                      <span>
                        {t('common.subTotal')}: {currency} {formatNumber(subTotal)}
                      </span>
                      {totalTaxAmount > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          {t('common.tax')}: {currency} {formatNumber(totalTaxAmount)}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="text-[11px] text-muted-foreground font-medium">
                    {t('voucher.netPayable')}
                  </div>
                  <div className="text-2xl font-bold tracking-tight text-foreground">
                    {currency} {formatNumber(finalTotal)}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 w-full">
              {isEdit && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={handleDelete}
                  disabled={loading}
                  className="px-3.5 py-2 rounded-lg border border-rose-500/35 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Trash className="w-3.5 h-3.5" /> {t('common.delete')}
                </button>
              )}

              {(isEdit || isBalanced()) && (
                <div className="relative">
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowShareMenu(!showShareMenu)}
                    className="px-3.5 py-2 rounded-lg border border-border bg-background text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" /> {t('common.share')}
                  </button>
                  {showShareMenu && (
                    <div className="absolute bottom-full right-0 mb-2 w-44 bg-card border border-border rounded-lg shadow-lg overflow-hidden z-50">
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => handleShare('whatsapp')}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium hover:bg-muted text-left cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4 text-emerald-500" />
                        {t('common.whatsapp')}
                      </button>
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => handleShare('email')}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium hover:bg-muted text-left cursor-pointer border-t border-border/60"
                      >
                        <Mail className="w-4 h-4 text-blue-500" />
                        {t('common.email')}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  if (!loading) {
                    if (handlePrint) handlePrint();
                    else handleDownloadPDF?.();
                  }
                }}
                disabled={loading || !isBalanced()}
                tabIndex={5013}
                className="px-3.5 py-2 rounded-lg border border-border bg-background text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> {t('common.print')}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!loading) handleDownloadPDF?.();
                }}
                disabled={loading || !isBalanced()}
                tabIndex={-1}
                className="px-3.5 py-2 rounded-lg border border-border bg-background text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> {t('vdWb.printToPdf')}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={() => setIsClearModalOpen(true)}
                className="px-3.5 py-2 rounded-lg border border-amber-500/40 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <X className="w-3.5 h-3.5" /> {t('common.clear')}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (quotaLocked) {
                    showNotification(
                      language === 'bn'
                        ? 'কোটা লিমিট শেষ হয়ে গেছে! কোনো ভাওচার এন্ট্রি বা সংরক্ষণ করা সম্ভব নয়।'
                        : 'Database quota limit exceeded! Cannot create or save vouchers.',
                      'error'
                    );
                    window.dispatchEvent(
                      new CustomEvent('erp_quota_exceeded_attempt', {
                        detail: { path: 'vouchers' },
                      })
                    );
                    return;
                  }
                  handleSave();
                }}
                disabled={(!isBalanced() && !quotaLocked) || loading}
                tabIndex={5014}
                className={cn(
                  'flex-1 sm:flex-none px-5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap inline-flex items-center justify-center gap-2 shadow-xs',
                  quotaLocked
                    ? 'bg-rose-600 hover:bg-rose-700 text-white cursor-pointer'
                    : isBalanced()
                      ? cn(
                          'text-white cursor-pointer',
                          activeMeta.buttonBg,
                          activeMeta.buttonHover
                        )
                      : 'bg-muted text-muted-foreground border border-border cursor-not-allowed'
                )}
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : quotaLocked ? (
                  language === 'bn' ? (
                    'কোটা শেষ'
                  ) : (
                    'Quota Exceeded'
                  )
                ) : isEdit ? (
                  t('common.update')
                ) : (
                  t('common.saveVoucher')
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Validation Error Bar */}
      {errorMsg && (
        <div className="bg-rose-50 dark:bg-rose-950/60 border-t border-rose-200 dark:border-rose-900/50 px-4 py-2 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-center gap-2 font-medium tabular-nums">
          <AlertCircle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
};
