import React from 'react';
import { BankDetails } from '../../types';

export type VoucherUiFieldSize = 'small' | 'semi-compact' | 'medium' | 'large';

export interface InventoryRow {
  item_id: string;
  item_name?: string;
  isLegacyRow?: boolean;
  godown_id: string;
  godown_name?: string;
  qty: number;
  free_qty: number;
  rate: number;
  disc_percent: number;
  tax_percent: number;
  amount: number;
  unit: string;
  batch_no: string;
  expiry_date: string;
  description?: string;
  entry_type: string;
}

export interface StockJournalRow {
  item_id: string;
  item_name?: string;
  isLegacyRow?: boolean;
  godown_id: string;
  godown_name?: string;
  qty: number;
  rate: number;
  amount: number;
  unit: string;
  entry_type: string;
}

export interface VoucherInventoryLoadIssue {
  reason: 'query_failed' | 'missing_items';
  itemNamesHint: string;
  totalAmountHint: number;
  errorMessage?: string;
  overrideAllowed: boolean;
}

export interface AccountingRow {
  ledger_id: string;
  debit: number;
  credit: number;
  amount: number;
  type: string;
}

export interface VoucherTypeVisualMeta {
  type: string;
  shortcut: string;
  badgeText: string;
  activeBorder: string;
  activeBg: string;
  activeText: string;
  accentBar: string;
  buttonBg: string;
  buttonHover: string;
}

export const VOUCHER_TYPE_META: Record<string, VoucherTypeVisualMeta> = {
  Sales: {
    type: 'Sales',
    shortcut: 'F8',
    badgeText: 'OUTWARD · RECEIVABLE',
    activeBorder: 'border-emerald-500 dark:border-emerald-400',
    activeBg: 'bg-emerald-500/15 dark:bg-emerald-500/20',
    activeText: 'text-emerald-700 dark:text-emerald-300',
    accentBar: 'bg-emerald-500',
    buttonBg: 'bg-emerald-600 dark:bg-emerald-500',
    buttonHover: 'hover:bg-emerald-700 dark:hover:bg-emerald-600',
  },
  Purchase: {
    type: 'Purchase',
    shortcut: 'F9',
    badgeText: 'INWARD · PAYABLE',
    activeBorder: 'border-blue-500 dark:border-blue-400',
    activeBg: 'bg-blue-500/15 dark:bg-blue-500/20',
    activeText: 'text-blue-700 dark:text-blue-300',
    accentBar: 'bg-blue-500',
    buttonBg: 'bg-blue-600 dark:bg-blue-500',
    buttonHover: 'hover:bg-blue-700 dark:hover:bg-blue-600',
  },
  Payment: {
    type: 'Payment',
    shortcut: 'F5',
    badgeText: 'CASH / BANK OUT',
    activeBorder: 'border-rose-500 dark:border-rose-400',
    activeBg: 'bg-rose-500/15 dark:bg-rose-500/20',
    activeText: 'text-rose-700 dark:text-rose-300',
    accentBar: 'bg-rose-500',
    buttonBg: 'bg-rose-600 dark:bg-rose-500',
    buttonHover: 'hover:bg-rose-700 dark:hover:bg-rose-600',
  },
  Receipt: {
    type: 'Receipt',
    shortcut: 'F6',
    badgeText: 'CASH / BANK IN',
    activeBorder: 'border-amber-500 dark:border-amber-400',
    activeBg: 'bg-amber-500/15 dark:bg-amber-500/20',
    activeText: 'text-amber-800 dark:text-amber-300',
    accentBar: 'bg-amber-500',
    buttonBg: 'bg-amber-600 dark:bg-amber-500',
    buttonHover: 'hover:bg-amber-700 dark:hover:bg-amber-600',
  },
  Contra: {
    type: 'Contra',
    shortcut: 'F4',
    badgeText: 'FUND TRANSFER',
    activeBorder: 'border-indigo-500 dark:border-indigo-400',
    activeBg: 'bg-indigo-500/15 dark:bg-indigo-500/20',
    activeText: 'text-indigo-700 dark:text-indigo-300',
    accentBar: 'bg-indigo-500',
    buttonBg: 'bg-indigo-600 dark:bg-indigo-500',
    buttonHover: 'hover:bg-indigo-700 dark:hover:bg-indigo-600',
  },
  Journal: {
    type: 'Journal',
    shortcut: 'F7',
    badgeText: 'ADJUSTMENT',
    activeBorder: 'border-purple-500 dark:border-purple-400',
    activeBg: 'bg-purple-500/15 dark:bg-purple-500/20',
    activeText: 'text-purple-700 dark:text-purple-300',
    accentBar: 'bg-purple-500',
    buttonBg: 'bg-purple-600 dark:bg-purple-500',
    buttonHover: 'hover:bg-purple-700 dark:hover:bg-purple-600',
  },
  'Physical Stock': {
    type: 'Physical Stock',
    shortcut: 'F10',
    badgeText: 'STOCK COUNT',
    activeBorder: 'border-orange-500 dark:border-orange-400',
    activeBg: 'bg-orange-500/15 dark:bg-orange-500/20',
    activeText: 'text-orange-700 dark:text-orange-300',
    accentBar: 'bg-orange-500',
    buttonBg: 'bg-orange-600 dark:bg-orange-500',
    buttonHover: 'hover:bg-orange-700 dark:hover:bg-orange-600',
  },
  'Stock Journal': {
    type: 'Stock Journal',
    shortcut: '',
    badgeText: 'PRODUCTION · TRANSFER',
    activeBorder: 'border-cyan-500 dark:border-cyan-400',
    activeBg: 'bg-cyan-500/15 dark:bg-cyan-500/20',
    activeText: 'text-cyan-700 dark:text-cyan-300',
    accentBar: 'bg-cyan-500',
    buttonBg: 'bg-cyan-600 dark:bg-cyan-500',
    buttonHover: 'hover:bg-cyan-700 dark:hover:bg-cyan-600',
  },
};

export interface VoucherWorkbenchProps {
  vType: string;
  setVType: (type: string) => void;
  vDate: string;
  setVDate: (val: string) => void;
  refNo: string;
  setRefNo: (val: string) => void;
  refNoInputRef: React.RefObject<HTMLInputElement | null>;
  autoSerialNo: number | null;
  isRefreshingSerial: boolean;
  fetchSerial: (forceSync?: boolean) => void;
  currency: string;
  setCurrency: (val: string) => void;
  exchangeRate: number;
  setExchangeRate: (val: number) => void;
  baseCurrencySymbol: string;

  partyLedgerId: string;
  setPartyLedgerId: (val: string) => void;
  salesPurchaseLedgerId: string;
  setSalesPurchaseLedgerId: (val: string) => void;
  bankCashLedgerId: string;
  setBankCashLedgerId: (val: string) => void;
  salespersonId: string;
  setSalespersonId: (val: string) => void;
  selectedMillWarehouseId?: string;
  setSelectedMillWarehouseId?: (val: string) => void;
  consigneeName?: string;
  setConsigneeName?: (val: string) => void;
  consigneeAddress?: string;
  setConsigneeAddress?: (val: string) => void;
  consigneePhone?: string;
  setConsigneePhone?: (val: string) => void;
  shipToLabel?: 'Ship to' | 'Delivery to';
  showShipTo?: boolean;

  ledgers: any[];
  items: any[];
  godowns: any[];
  units: any[];
  users: any[];
  balances: Record<string, number>;
  itemStocks: Record<string, number>;

  invEntries: InventoryRow[];
  setInvEntries: React.Dispatch<React.SetStateAction<InventoryRow[]>>;
  consumptionEntries: StockJournalRow[];
  setConsumptionEntries: React.Dispatch<React.SetStateAction<StockJournalRow[]>>;
  productionEntries: StockJournalRow[];
  setProductionEntries: React.Dispatch<React.SetStateAction<StockJournalRow[]>>;
  accEntries: AccountingRow[];
  setAccEntries: React.Dispatch<React.SetStateAction<AccountingRow[]>>;

  bankDetails: BankDetails;
  setBankDetails: React.Dispatch<React.SetStateAction<BankDetails>>;
  barcodeInput: string;
  setBarcodeInput: (val: string) => void;
  handleBarcodeScan: (code: string) => void;

  narration: string;
  setNarration: (val: string) => void;
  globalDiscount: number;
  setGlobalDiscount: (val: number) => void;
  globalDiscountType: 'fixed' | 'percent';
  setGlobalDiscountType: (val: 'fixed' | 'percent') => void;
  finalTotal: number;
  totalTaxAmount: number;
  totalInvAmount: number;
  totalSingleAmount: number;
  totalDebit: number;
  totalCredit: number;

  isEdit: boolean;
  loading: boolean;
  quotaLocked: boolean;

  isInventoryEnabled: boolean;
  isGodownEnabled: boolean;
  isTaxEnabled: boolean;
  isMultiCurrencyEnabled: boolean;
  isBatchEnabled: boolean;
  isExpiryEnabled: boolean;
  isBarcodeEnabled: boolean;
  showFreeQty: boolean;
  showDiscPercent: boolean;
  showTaxPercent: boolean;
  showCurrency: boolean;
  showExRate: boolean;
  showSalesperson: boolean;
  showBalanceOption: boolean;
  showQuantityOption: boolean;
  showBalancedBadge: boolean;
  provideStockItemDesc: boolean;
  stockItemDescMaxLength: number;

  fieldSize: VoucherUiFieldSize;
  isFieldCompact: boolean;
  isLayout2: boolean;
  voucherHeaderCompact: boolean;
  voucherTableCompact: boolean;

  isPhysicalStock: boolean;
  isInventory: boolean;
  isStockJournal: boolean;
  isSingleEntry: boolean;
  isJournal: boolean;
  showBankDetails: boolean;

  showShareMenu: boolean;
  setShowShareMenu: React.Dispatch<React.SetStateAction<boolean>>;
  focusedItemId: string | null;
  setFocusedItemId: (id: string | null) => void;
  itemStats: any;

  bankTxTypeRef: React.RefObject<HTMLSelectElement | null>;
  bankInstNoRef: React.RefObject<HTMLInputElement | null>;
  bankInstDateRef: React.RefObject<HTMLInputElement | null>;
  bankNameRef: React.RefObject<HTMLInputElement | null>;
  narrationRef: React.RefObject<HTMLTextAreaElement | null>;

  openQuickLedger: (hint: string, field: 'party' | 'sales' | 'account' | 'particulars', rowIdx?: number | null) => void;
  openQuickItem: (rowIdx: number) => void;
  setIsVoucherSettingsOpen: (open: boolean) => void;
  setIsClearModalOpen: (open: boolean) => void;
  handleSave: () => void;
  handleDelete: () => void;
  handlePrint?: () => void;
  handleDownloadPDF: () => void;
  handleShare: (platform: 'whatsapp' | 'email') => void;
  isBalanced: () => boolean | string;
  getValidationError: () => string;
  isCashOrBankLedger: (ledger: any) => boolean;
  formatBalance: (bal: number) => string;
  calculateRowAmount: (qty: number, rate: number, disc: number, tax: number) => number;
  fetchItemStock: (itemId: string, godownId: string) => void;
  checkLimit: (feature: any, currentCount?: number) => boolean;
  showNotification: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  t: (key: string) => string;
  language: string;
  inventoryLoadIssue?: VoucherInventoryLoadIssue | null;
  isReloadingVoucherItems?: boolean;
  onReloadVoucherItems?: () => void;
  onAllowOverwriteMissingItems?: () => void;
}

const VOUCHER_TABBABLE_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

const TOOLBAR_ENTER_SELECTOR =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function isVisibleFocusableElement(el: HTMLElement): boolean {
  if (el.tabIndex < 0 || el.getAttribute('tabindex') === '-1') return false;
  if ((el as HTMLButtonElement).disabled) return false;
  if (el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
  if (el.getClientRects().length === 0) return false;
  if (typeof window !== 'undefined' && window.getComputedStyle(el).visibility === 'hidden') {
    return false;
  }
  return true;
}

export function getVisibleTabbableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];

  return Array.from(container.querySelectorAll<HTMLElement>(VOUCHER_TABBABLE_SELECTOR))
    .filter(isVisibleFocusableElement)
    .map((el, domIdx) => ({
      el,
      tabOrder: el.tabIndex > 0 ? el.tabIndex : 0,
      domIdx,
    }))
    .sort((a, b) => {
      if (a.tabOrder > 0 && b.tabOrder > 0) {
        return a.tabOrder !== b.tabOrder
          ? a.tabOrder - b.tabOrder
          : a.domIdx - b.domIdx;
      }
      if (a.tabOrder > 0) return -1;
      if (b.tabOrder > 0) return 1;
      return a.domIdx - b.domIdx;
    })
    .map((item) => item.el);
}

export function advanceToolbarFocus(
  scope: HTMLElement | null,
  currentEl: HTMLElement | null
): void {
  if (!scope || !currentEl) return;

  const focusables = Array.from(
    scope.querySelectorAll<HTMLElement>(TOOLBAR_ENTER_SELECTOR)
  ).filter(isVisibleFocusableElement);

  const idx = focusables.indexOf(currentEl);
  if (idx === -1 || focusables.length === 0) return;

  const nextEl = focusables[(idx + 1) % focusables.length];
  nextEl?.focus();
  if (
    nextEl instanceof HTMLInputElement &&
    nextEl.type === 'text' &&
    nextEl.dataset.segmentedDate !== 'true'
  ) {
    nextEl.select();
  }
}

export function focusFirstInContainer(container: HTMLElement | null): boolean {
  if (!container) return false;
  const tabbables = getVisibleTabbableElements(container);
  if (tabbables.length > 0) {
    tabbables[0].focus({ preventScroll: true });
    return true;
  }
  return false;
}

export function containVoucherTab(
  e: React.KeyboardEvent<HTMLElement>,
  container: HTMLElement | null
): void {
  if (e.key !== 'Tab' || e.defaultPrevented || !container) return;
  if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) {
    return;
  }
  const targetEl = e.target instanceof Element ? e.target : null;
  if (targetEl?.closest('[role="dialog"], [data-enterprise-modal="true"]')) {
    return;
  }

  const visibleTabbables = getVisibleTabbableElements(container);
  if (visibleTabbables.length === 0) return;

  const activeEl =
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  const currentIdx = activeEl ? visibleTabbables.indexOf(activeEl) : -1;

  let nextIdx: number;
  if (currentIdx === -1) {
    nextIdx = e.shiftKey ? visibleTabbables.length - 1 : 0;
  } else if (e.shiftKey) {
    nextIdx = (currentIdx - 1 + visibleTabbables.length) % visibleTabbables.length;
  } else {
    nextIdx = (currentIdx + 1) % visibleTabbables.length;
  }

  e.preventDefault();
  visibleTabbables[nextIdx].focus();
}


