import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Plus, Trash2, Save, Printer, Loader2, RefreshCw, PlusCircle, Trash, Share2, MessageSquare, Mail, X, Download, Scan, Calendar as CalendarIcon, AlertCircle, AlertTriangle, CheckCircle2, Settings2, TrendingUp, Info } from 'lucide-react';
import { cn, formatNumber, formatQuantity, formatToYMD } from '../lib/utils';
import { erpService, deduplicateByName } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { SearchableSelect } from './SearchableSelect';
import { DateInput } from './DateInput';
import { QuickLedgerModal } from './QuickLedgerModal';
import { QuickItemModal } from './QuickItemModal';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useCacheSync } from '../hooks/useCacheSync';
import { printVoucher, resolveLedgerStreetAddress, type VoucherExportLookups } from '../utils/printUtils';
import { printVoucherToPDF } from '../utils/pdfExportService';
import { pdfService } from '../services/pdfService';
import { errorService } from '../services/errorService';
import { BankDetails, VoucherType, UserRole, Company, Ledger, Voucher, UserProfile, VoucherEntry as VoucherEntryType, InventoryEntry, Item } from '../types';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { SkeletonLoader } from './SkeletonLoader';
import { VoucherWorkbench } from './voucher/VoucherWorkbench';
import { containVoucherTab, VoucherInventoryLoadIssue } from './voucher/types';

function Toggle({ enabled, onChange, label, tooltip }: { enabled: boolean, onChange: () => void, label: string, tooltip?: string }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-border/70 last:border-0 gap-2">
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="text-xs font-medium text-foreground">{label}</span>
        {tooltip && (
          <span
            className="relative group inline-flex items-center shrink-0"
            tabIndex={0}
            aria-label={tooltip}
            title={tooltip}
          >
            <Info className="w-3.5 h-3.5 text-muted-foreground hover:text-foreground transition-colors cursor-help" />
            <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 w-max max-w-[220px] rounded-md bg-foreground text-background px-2 py-1 text-[10px] font-medium leading-snug shadow-md opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity z-50 text-center">
              {tooltip}
            </span>
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={onChange}
        className={cn(
          "w-10 h-5 rounded-full transition-all relative cursor-pointer shrink-0",
          enabled ? "bg-primary" : "bg-muted-foreground/25"
        )}
      >
        <div className={cn(
          "absolute top-1 w-3 h-3 rounded-full transition-all bg-white shadow-xs",
          enabled ? "right-1" : "left-1"
        )} />
      </button>
    </div>
  );
}

const getVoucherColor = (type: string) => {
  switch (type) {
    case 'Sales': return 'text-emerald-500';
    case 'Purchase': return 'text-blue-500';
    case 'Payment': return 'text-rose-500';
    case 'Receipt': return 'text-amber-500';
    case 'Contra': return 'text-indigo-500';
    case 'Journal': return 'text-purple-500';
    case 'Physical Stock': return 'text-orange-500';
    case 'Stock Journal': return 'text-cyan-500';
    default: return 'text-emerald-500';
  }
};

const getVoucherBgColor = (type: string) => {
  switch (type) {
    case 'Sales': return 'bg-emerald-500';
    case 'Purchase': return 'bg-blue-500';
    case 'Payment': return 'bg-rose-500';
    case 'Receipt': return 'bg-amber-500';
    case 'Contra': return 'bg-indigo-500';
    case 'Journal': return 'bg-purple-500';
    case 'Physical Stock': return 'bg-orange-500';
    case 'Stock Journal': return 'bg-cyan-500';
    default: return 'bg-emerald-500';
  }
};

const getVoucherHoverBgColor = (type: string) => {
  switch (type) {
    case 'Sales': return 'hover:bg-emerald-600';
    case 'Purchase': return 'hover:bg-blue-600';
    case 'Payment': return 'hover:bg-rose-600';
    case 'Receipt': return 'hover:bg-amber-600';
    case 'Contra': return 'hover:bg-indigo-600';
    case 'Journal': return 'hover:bg-purple-600';
    case 'Physical Stock': return 'hover:bg-orange-600';
    case 'Stock Journal': return 'hover:bg-cyan-600';
    default: return 'hover:bg-emerald-600';
  }
};

import { useSubscription } from '../hooks/useSubscription';

export function VoucherEntry() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const { user, company, isSuperAdmin, isAdmin } = useAuth();
  const { t, language } = useLanguage();
  const { checkLimit, isUnlimitedLimit } = useSubscription();
  const isEdit = !!id;
  const { showNotification } = useNotification();
  const settings = useSettings();
  const isLayout2 = settings.voucherLayout === 'Layout 2';
  const isWorkbench = settings.voucherEntryUiMode === 'workbench';
  const classicWorkspaceRef = useRef<HTMLDivElement>(null);

  const effectiveQuotaLimit = company?.quotaLimit !== undefined ? Number(company.quotaLimit) : 10000;
  const isUnlimited = effectiveQuotaLimit === -1;
  const isCompanyQuotaExceeded = Boolean(
    !isSuperAdmin && !isUnlimited && (
      erpService.isQuotaExceeded(user?.companyId) ||
      (company && company.quotaUsed !== undefined && company.quotaUsed >= effectiveQuotaLimit) ||
      localStorage.getItem('company_quota_exceeded') === 'true'
    )
  );

  const [quotaLocked, setQuotaLocked] = useState(isCompanyQuotaExceeded);

  useEffect(() => {
    setQuotaLocked(isCompanyQuotaExceeded);
  }, [isCompanyQuotaExceeded]);

  useEffect(() => {
    const handleQuotaEvent = () => {
      if (!isSuperAdmin) setQuotaLocked(true);
    };
    window.addEventListener('erp_quota_exceeded_attempt', handleQuotaEvent);
    return () => window.removeEventListener('erp_quota_exceeded_attempt', handleQuotaEvent);
  }, [isSuperAdmin]);
  
  // Custom classes for Voucher Entry to scale down or up the entire page based on Founder select
  const fieldSize = settings.voucherFieldSize || 'medium';
  const isFieldCompact = fieldSize === 'small' || fieldSize === 'semi-compact';
  
  const textLabelClass = cn(
    "text-muted-foreground uppercase font-semibold tracking-wider block select-none leading-none",
    fieldSize === 'small' ? "text-[9px]" : 
    fieldSize === 'semi-compact' ? "text-[9.5px]" :
    fieldSize === 'large' ? "text-[11px]" : 
    "text-[10px]"
  );
  
  const inputPaddingClass = cn(
    "w-full bg-background border border-border rounded-lg text-foreground transition-all duration-150 outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 font-medium",
    fieldSize === 'small' ? "px-2 py-1 text-[11px] h-7" : 
    fieldSize === 'semi-compact' ? "px-2.5 py-1 text-xs h-8 md:h-8.5" : 
    fieldSize === 'large' ? "px-3 py-2 text-sm h-11" : 
    "px-2.5 py-1.5 text-xs lg:text-sm h-9 md:h-10"
  );
  
  const tablePaddingClass = cn(
    "transition-all duration-150 align-middle",
    fieldSize === 'small' ? "px-2 py-1" : 
    fieldSize === 'semi-compact' ? "px-2.5 py-1.5" : 
    fieldSize === 'large' ? "px-4 lg:px-5 py-2.5" : 
    (settings.voucherTableCompact ? "px-2.5 py-1.5" : "px-3.5 py-2")
  );

  const tableTopPaddingClass = cn(
    "transition-all duration-150 align-top",
    fieldSize === 'small' ? "px-2 py-1" : 
    fieldSize === 'semi-compact' ? "px-2.5 py-1.5" : 
    fieldSize === 'large' ? "px-4 lg:px-5 py-2.5" : 
    (settings.voucherTableCompact ? "px-2.5 py-1.5" : "px-3.5 py-2")
  );

  const tableControlHeightClass = cn(
    fieldSize === 'small' ? "h-7" : 
    fieldSize === 'semi-compact' ? "h-8" : 
    fieldSize === 'large' ? "h-11" : 
    (isFieldCompact || settings.voucherTableCompact) ? "h-7" : "h-10"
  );
  
  const tableHeaderPaddingClass = cn(
    "transition-all duration-150 font-semibold uppercase tracking-wider align-middle",
    fieldSize === 'small' ? "px-2 py-1.5 text-[9px]" : 
    fieldSize === 'semi-compact' ? "px-2.5 py-1.5 text-[9.5px]" : 
    fieldSize === 'large' ? "px-4 lg:px-5 py-3 text-[11px]" : 
    (settings.voucherTableCompact ? "px-2.5 py-2 text-[10px]" : "px-3.5 py-2.5 text-[10px]")
  );
 
  const tableInputPaddingClass = cn(
    "w-full bg-background border border-border/80 rounded-md text-foreground transition-all duration-150 outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 tabular-nums",
    fieldSize === 'small' ? "px-1.5 py-0.5 text-[11px]" : 
    fieldSize === 'semi-compact' ? "px-2 py-1 text-xs" : 
    fieldSize === 'large' ? "px-2.5 py-1.5 text-xs lg:text-sm" : 
    "px-2 py-1 text-xs"
  );
 
  const tableTextClass = cn(
    "transition-all duration-150 tabular-nums",
    fieldSize === 'small' ? "text-[11px]" : 
    fieldSize === 'semi-compact' ? "text-xs" : 
    fieldSize === 'large' ? "text-sm" : 
    "text-xs"
  );
 
  const tableSubTextClass = cn(
    "transition-all duration-150 tabular-nums",
    fieldSize === 'small' ? "text-[9px]" : 
    fieldSize === 'semi-compact' ? "text-[9.5px]" : 
    fieldSize === 'large' ? "text-xs" : 
    "text-[10px]"
  );

  const { 
    notifications, 
    features = [], 
    companyName, 
    baseCurrencySymbol = '৳', 
    refNoFormat, 
    showFreeQty, 
    showDiscPercent, 
    showTaxPercent, 
    showCurrency = true,
    showExRate = true,
    showSalesperson = true,
    provideStockItemDesc = false,
    showPrintItemDescription = true,
    showPrintNarration = true,
    voucherStockItemDescMaxLength = 45,
    systemConfig,
    updateSettings, 
    voucherHeaderCompact, 
    voucherTableCompact,
    warningSelectItemsInPhysicalStock = 'Please select Item Name in the item table.',
    warningInvalidQtyInPhysicalStock = 'Please fill in a valid Quantity for all selected items.',
    warningPrefixSelectFill = 'Please select or fill in:',
    warningPartyName = 'Party Name',
    warningSupplierName = 'Supplier Name',
    warningSalesLedger = 'Sales Ledger',
    warningPurchaseLedger = 'Purchase Ledger',
    warningItemsListEmpty = 'Items List (Please add at least one item)',
    warningItemNameEmpty = 'Item Name',
    warningQuantityEmpty = 'Quantity (for all items)',
    warningRateEmpty = 'Rate (for all items)',
    warningConsumptionItems = 'Consumption Items',
    warningSourceItemName = 'Source Item Name',
    warningSourceItemQty = 'Source Item Quantity',
    warningProductionItems = 'Production Items',
    warningDestItemName = 'Destination Item Name',
    warningDestItemQty = 'Destination Item Quantity',
    warningSingleAccount = 'Account (Bank/Cash)',
    warningSingleParticulars = 'Particulars Ledger',
    warningSingleAmount = 'Amount for Particulars',
    warningJournalLedgerName = 'Please select Ledger Name under Particulars.',
    warningJournalDebitCreditAmount = 'Please enter Debit or Credit Amount.',
    warningJournalNotBalanced = 'Voucher is not balanced. Difference: ৳ {DIFF} (Debit: ৳ {DEBIT}, Credit: ৳ {CREDIT})'
  } = settings;
  const _rawDescMaxLen = Math.round(
    Number(systemConfig?.voucherStockItemDescMaxLength ?? voucherStockItemDescMaxLength ?? 45)
  );
  const stockItemDescMaxLength = Number.isFinite(_rawDescMaxLen)
    ? Math.min(120, Math.max(10, _rawDescMaxLen))
    : 45;
  const [vType, setVType] = useState('Sales');

  const isInventoryEnabled = features.find(f => f.id === 'inv')?.enabled ?? true;
  const godownFeature = features.find(f => f.id === 'godown');
  const isGodownEnabled = godownFeature ? godownFeature.enabled : true;
  const isTaxEnabled = features.find(f => f.id === 'tax')?.enabled ?? true;
  const isMultiCurrencyEnabled = features.find(f => f.id === 'curr')?.enabled ?? true;
  const isBatchEnabled = features.find(f => f.id === 'batch')?.enabled ?? false;
  const isExpiryEnabled = features.find(f => f.id === 'expiry')?.enabled ?? false;
  const isBarcodeEnabled = features.find(f => f.id === 'barcode')?.enabled ?? false;

  const toggleFeature = (id: string) => {
    const defaultEnabledMap: Record<string, boolean> = {
      inv: true,
      godown: true,
      tax: true,
      curr: true,
      batch: false,
      expiry: false,
      barcode: false,
    };
    const exists = features.some(f => f.id === id);
    const newFeatures = exists
      ? features.map(f => f.id === id ? { ...f, enabled: !f.enabled } : f)
      : [...features, { id, label: id, enabled: !(defaultEnabledMap[id] ?? false) }];
    updateSettings({ features: newFeatures });
  };

  const handleVoucherTypeChangeRef = useRef<(nextType: string) => void>(() => {});

  useEffect(() => {
    if (!isInventoryEnabled && (vType === 'Sales' || vType === 'Purchase')) {
      handleVoucherTypeChangeRef.current('Payment');
    }
  }, [isInventoryEnabled, vType]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      
      let targetVType = '';
      if (e.key === 'F4') {
        targetVType = 'Contra';
      } else if (e.key === 'F5') {
        targetVType = 'Payment';
      } else if (e.key === 'F6') {
        targetVType = 'Receipt';
      } else if (e.key === 'F7') {
        targetVType = 'Journal';
      } else if (e.key === 'F8') {
        targetVType = 'Sales';
      } else if (e.key === 'F9') {
        targetVType = 'Purchase';
      } else if (e.key === 'F10') {
        targetVType = 'Physical Stock';
      }

      if (targetVType) {
        if (!isInventoryEnabled && ['Sales', 'Purchase', 'Physical Stock'].includes(targetVType)) {
          showNotification('Inventory is currently disabled in Features', 'error');
          return;
        }
        e.preventDefault();
        handleVoucherTypeChangeRef.current(targetVType);
        showNotification(`${targetVType} Voucher Selected`, 'success');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isInventoryEnabled, showNotification]);
  const [ledgers, setLedgers] = useState<any[]>(() =>
    user?.companyId ? (erpService.getCachedCollectionSnapshot('ledgers', user.companyId) || []) : []
  );
  const [items, setItems] = useState<any[]>(() =>
    user?.companyId ? erpService.getCachedItemsSnapshot(user.companyId) : []
  );
  const [godowns, setGodowns] = useState<any[]>(() =>
    user?.companyId ? deduplicateByName(erpService.getCachedCollectionSnapshot('godowns', user.companyId) || []) : []
  );
  const [units, setUnits] = useState<any[]>(() =>
    user?.companyId ? deduplicateByName(erpService.getCachedCollectionSnapshot('units', user.companyId) || []) : []
  );
  const [users, setUsers] = useState<any[]>([]);
  const [salespersonId, setSalespersonId] = useState('');
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [itemStats, setItemStats] = useState<any>(null);

  useEffect(() => {
    async function fetchStats() {
      if (focusedItemId && user?.companyId) {
        const foundItem = items.find(i => i.id === focusedItemId);
        if (foundItem) {
          setItemStats({
            currentStock: Number(foundItem.current_stock !== undefined ? foundItem.current_stock : (foundItem.opening_qty || 0)),
            lastRate: Number(foundItem.rate || foundItem.purchase_price || foundItem.opening_rate || 0)
          });
          return;
        }
        try {
          const stats = await erpService.getItemStats(focusedItemId, user.companyId);
          setItemStats(stats);
        } catch (err) {
          console.error('Error fetching item stats:', err);
        }
      } else {
        setItemStats(null);
      }
    }
    fetchStats();
  }, [focusedItemId, user?.companyId, items]);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(isEdit);
  const refNoInputRef = useRef<HTMLInputElement>(null);
  const bankTxTypeRef = useRef<HTMLSelectElement>(null);
  const bankInstNoRef = useRef<HTMLInputElement>(null);
  const bankInstDateRef = useRef<HTMLInputElement>(null);
  const bankNameRef = useRef<HTMLInputElement>(null);
  const narrationRef = useRef<HTMLTextAreaElement>(null);

  // Auto-focus logic
  const focusRefNo = () => {
    setTimeout(() => {
      refNoInputRef.current?.focus();
    }, 100);
  };

  useEffect(() => {
    focusRefNo();
  }, [vType]);

  useEffect(() => {
    if (!loading && !isEdit) {
      focusRefNo();
    }
  }, [loading]);
  const [showShareMenu, setShowShareMenu] = useState(false);
  
  // Quick Create State
  const [isQuickLedgerOpen, setIsQuickLedgerOpen] = useState(false);
  const [isQuickItemOpen, setIsQuickItemOpen] = useState(false);
  const [isVoucherSettingsOpen, setIsVoucherSettingsOpen] = useState(false);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [quickLedgerHint, setQuickLedgerHint] = useState('');
  const [pendingRowIdx, setPendingRowIdx] = useState<number | null>(null);
  const [pendingField, setPendingField] = useState<'party' | 'sales' | 'account' | 'particulars' | null>(null);
  
  // Common Header Fields (tenant-scoped sticky voucher date)
  const voucherDateStorageKey = user?.companyId
    ? `lastVoucherDate_${user.companyId}`
    : 'lastVoucherDate';
  const prevVoucherDateKeyRef = useRef(voucherDateStorageKey);

  const [vDate, setVDate] = useState(() => {
    return localStorage.getItem(voucherDateStorageKey) || new Date().toISOString().split('T')[0];
  });

  // Track sticky date scoped by active company without leaking prior company's date
  useEffect(() => {
    if (prevVoucherDateKeyRef.current !== voucherDateStorageKey) {
      prevVoucherDateKeyRef.current = voucherDateStorageKey;
      if (!isEdit) {
        const nextSaved = localStorage.getItem(voucherDateStorageKey);
        setVDate(nextSaved || new Date().toISOString().split('T')[0]);
      }
      return;
    }
    if (!isEdit) {
      localStorage.setItem(voucherDateStorageKey, vDate);
    }
  }, [vDate, voucherDateStorageKey, isEdit]);
  const [refNo, setRefNo] = useState('');
  const [partyLedgerId, setPartyLedgerId] = useState('');
  const [selectedMillWarehouseId, setSelectedMillWarehouseId] = useState('');
  const [consigneeName, setConsigneeName] = useState('');
  const [consigneeAddress, setConsigneeAddress] = useState('');
  const [consigneePhone, setConsigneePhone] = useState('');
  const [salesPurchaseLedgerId, setSalesPurchaseLedgerId] = useState('');
  const [bankCashLedgerId, setBankCashLedgerId] = useState('');
  const [bankDetails, setBankDetails] = useState<BankDetails>({
    transaction_type: 'Cheque',
    instrument_no: '',
    instrument_date: new Date().toISOString().split('T')[0],
    bank_name: ''
  });
  const [narration, setNarration] = useState('');
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [globalDiscountType, setGlobalDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [currency, setCurrency] = useState(baseCurrencySymbol);
  const [exchangeRate, setExchangeRate] = useState(1);
  const [autoSerialNo, setAutoSerialNo] = useState<number | null>(null);
  const [itemStocks, setItemStocks] = useState<Record<string, number>>({});
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [barcodeInput, setBarcodeInput] = useState('');

  const fetchItemStock = async (itemId: string, godownId: string) => {
    if (!itemId || !user?.companyId) return;
    const item = items.find(i => i.id === itemId);
    if (item) {
      const key = `${itemId}-${godownId}`;
      const nextStock = item.current_stock || 0;
      setItemStocks(prev => (prev[key] === nextStock ? prev : { ...prev, [key]: nextStock }));
    }
  };

  const fetchBalance = async (ledgerId: string) => {
    if (!ledgerId || !user?.companyId) return;
    const localLedger =
      ledgers.find(l => l.id === ledgerId) ||
      (erpService.getCachedCollectionSnapshot('ledgers', user.companyId) || []).find((l: any) => l.id === ledgerId);
    if (localLedger && (localLedger.current_balance !== undefined || localLedger.opening_balance !== undefined)) {
      const localBal = Number(localLedger.current_balance ?? localLedger.opening_balance ?? 0);
      if (Number.isFinite(localBal)) {
        setBalances(prev => (prev[ledgerId] === localBal ? prev : { ...prev, [ledgerId]: localBal }));
        return;
      }
    }
    const bal = await erpService.getLedgerBalance(ledgerId, user.companyId);
    setBalances(prev => (prev[ledgerId] === bal ? prev : { ...prev, [ledgerId]: bal }));
  };

  useEffect(() => {
    if (!isWorkbench && partyLedgerId) fetchBalance(partyLedgerId);
  }, [partyLedgerId, isWorkbench]);

  const prevPartyLedgerIdRef = useRef(partyLedgerId);
  useEffect(() => {
    if (prevPartyLedgerIdRef.current !== partyLedgerId) {
      const prevId = prevPartyLedgerIdRef.current;
      prevPartyLedgerIdRef.current = partyLedgerId;
      if (prevId && !isEdit) {
        setSelectedMillWarehouseId('');
        setConsigneeName('');
        setConsigneeAddress('');
        setConsigneePhone('');
      } else if (prevId && isEdit && selectedMillWarehouseId) {
        const nextParty = ledgers.find(l => l.id === partyLedgerId);
        const matches = Array.isArray(nextParty?.mill_warehouses) &&
          nextParty.mill_warehouses.some((m: any) => String(m?.id || '') === selectedMillWarehouseId);
        if (!matches) {
          setSelectedMillWarehouseId('');
          setConsigneeName('');
          setConsigneeAddress('');
          setConsigneePhone('');
        }
      }
    }
  }, [partyLedgerId, isEdit, selectedMillWarehouseId, ledgers]);

  useEffect(() => {
    if (!isWorkbench && salesPurchaseLedgerId) fetchBalance(salesPurchaseLedgerId);
  }, [salesPurchaseLedgerId, isWorkbench]);

  useEffect(() => {
    if (!isWorkbench && bankCashLedgerId) fetchBalance(bankCashLedgerId);
  }, [bankCashLedgerId, isWorkbench]);

  const formatBalance = (bal: number) => {
    const abs = Math.abs(bal);
    const type = bal >= 0 ? 'Dr' : 'Cr';
    return `${baseCurrencySymbol || '৳'} ${formatNumber(abs)} ${type}`;
  };

  // Inventory Entries (Sales/Purchase)
  const [invEntries, setInvEntries] = useState<Array<{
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
  }>>([
    { item_id: '', item_name: '', isLegacyRow: false, godown_id: '', godown_name: '', qty: 0, free_qty: 0, rate: 0, disc_percent: 0, tax_percent: 0, amount: 0, unit: 'pcs', batch_no: '', expiry_date: '', description: '', entry_type: 'Inward' }
  ]);

  // Stock Journal specific entries
  const [consumptionEntries, setConsumptionEntries] = useState<any[]>([
    { item_id: '', godown_id: '', godown_name: '', qty: 0, rate: 0, amount: 0, unit: 'pcs', entry_type: 'Consumption' }
  ]);
  const [productionEntries, setProductionEntries] = useState<any[]>([
    { item_id: '', godown_id: '', godown_name: '', qty: 0, rate: 0, amount: 0, unit: 'pcs', entry_type: 'Production' }
  ]);

  // Accounting Entries (Journal/Payment/Receipt/Contra)
  const [accEntries, setAccEntries] = useState([
    { ledger_id: '', debit: 0, credit: 0, amount: 0, type: 'Dr' }
  ]);

  // Source production/sales order when converting an order to a Sales Voucher
  const [sourceOrder, setSourceOrder] = useState<any>(null);
  const [sourcePo, setSourcePo] = useState<any>(null);
  const [editSourceVoucher, setEditSourceVoucher] = useState<any>(null);
  const [inventoryLoadIssue, setInventoryLoadIssue] = useState<VoucherInventoryLoadIssue | null>(null);
  const [isReloadingVoucherItems, setIsReloadingVoucherItems] = useState(false);
  const resolvedEditLedgersRef = useRef(false);
  const resolvedEditItemsRef = useRef(false);
  const resolvedEditGodownsRef = useRef(false);

  const resolveOrderItemForVoucher = (item: any, order: any, availableItems: Item[]) => {
    const rawItemId = item.itemId || '';
    const rawItemName = item.itemName || '';
    let resolvedItemId = rawItemId;

    if (order?.isConvertedToFinishGoods) {
      if (item.finishedItemId) {
        resolvedItemId = item.finishedItemId;
      } else {
        const expectedFinishName = (
          item.finishedItemName ||
          (item.printDesign ? `${rawItemName} - ${item.printDesign}` : rawItemName)
        ).trim().toLowerCase();
        const finishMatch = availableItems.find(
          (i) => (i.name || '').trim().toLowerCase() === expectedFinishName
        );
        if (finishMatch) {
          resolvedItemId = finishMatch.id;
        }
      }
    }

    const matchedItem = availableItems.find((i) => i.id === resolvedItemId);
    return {
      resolvedItemId,
      unit: matchedItem?.unit_name || 'pcs'
    };
  };

  useEffect(() => {
    invEntries.forEach(e => {
      if (e.item_id) fetchItemStock(e.item_id, e.godown_id);
    });
  }, [invEntries]);

  useEffect(() => {
    if (isWorkbench) return;
    accEntries.forEach(e => {
      if (e.ledger_id && balances[e.ledger_id] === undefined) fetchBalance(e.ledger_id);
    });
  }, [accEntries, isWorkbench]);

  useEffect(() => {
    if (isEdit) {
      fetchVoucher();
    } else {
      setInventoryLoadIssue(null);
      if (location.state?.orderData) {
        handleOrderConversion(location.state.orderData);
      } else if (location.state?.purchaseOrderData) {
        handlePurchaseOrderConversion(location.state.purchaseOrderData);
      }
    }
  }, [id, location.state]);

  const handlePurchaseOrderConversion = (po: any) => {
    if (!isInventoryEnabled) {
      showNotification('Inventory features are disabled. Cannot convert PO to Purchase Voucher.', 'error');
      return;
    }
    setSourcePo(po);
    setVType('Purchase');

    const rawSupplierId = po.supplierId && po.supplierId !== 'custom' ? String(po.supplierId) : '';
    const matchedLedger = ledgers.find(
      (l) =>
        (rawSupplierId && l.id === rawSupplierId) ||
        (po.supplierName &&
          (l.name || '').trim().toLowerCase() === String(po.supplierName).trim().toLowerCase())
    );
    const resolvedLedgerId = matchedLedger?.id || rawSupplierId || '';
    setPartyLedgerId(resolvedLedgerId);

    if (po.poNumber) {
      const customSupplierNote =
        !resolvedLedgerId && po.supplierName ? ` · Supplier: ${po.supplierName}` : '';
      setNarration(`Against PO: ${po.poNumber}${customSupplierNote}${po.notes ? ` — ${po.notes}` : ''}`);
    }
    const sourceItems = Array.isArray(po.items) ? po.items : [];
    if (sourceItems.length > 0) {
      setInvEntries(
        sourceItems.map((it: any) => {
          const matchedItem = items.find(
            (i) =>
              (it.itemId && i.id === it.itemId) ||
              (it.itemName &&
                (i.name || '').trim().toLowerCase() === String(it.itemName).trim().toLowerCase())
          );
          const qty = Number(it.qty) || 0;
          const rate = Number(it.rate) || 0;
          return {
            item_id: matchedItem?.id || it.itemId || '',
            godown_id: '',
            qty,
            free_qty: 0,
            rate,
            disc_percent: 0,
            tax_percent: 0,
            amount: qty * rate,
            unit: matchedItem?.unit_name || it.unit || 'pcs',
            batch_no: '',
            expiry_date: '',
            entry_type: 'Inward',
          };
        })
      );
    }
  };

  const handleOrderConversion = (order: any) => {
    if (!isInventoryEnabled) {
      showNotification('Inventory features are disabled. Cannot convert order to Sales Voucher.', 'error');
      return;
    }
    setSourceOrder(order);
    setVType('Sales');
    setPartyLedgerId(order.clientId || '');

    const sourceItems =
      order.items && order.items.length > 0
        ? order.items
        : [
            {
              itemId: order.itemId || '',
              itemName: order.itemName || '',
              quantity: order.quantity || 0,
              price: order.price || 0,
              printDesign: order.printDesign,
              finishedItemId: order.finishedItemId,
              finishedItemName: order.finishedItemName
            }
          ];

    const newInvEntries = sourceItems.map((item: any) => {
      const { resolvedItemId, unit } = resolveOrderItemForVoucher(item, order, items);
      const qty = Number(item.quantity) || 0;
      const rate = Number(item.price) || 0;
      return {
        item_id: resolvedItemId,
        godown_id: '',
        qty,
        free_qty: 0,
        rate,
        disc_percent: 0,
        tax_percent: 0,
        amount: qty * rate,
        unit,
        batch_no: '',
        expiry_date: '',
        entry_type: 'Outward'
      };
    });
    setInvEntries(newInvEntries);
  };

  // Once items master list finishes loading, resolve finished-good item IDs/units for converted orders if needed
  useEffect(() => {
    if (!sourceOrder || items.length === 0) return;
    const sourceItems =
      sourceOrder.items && sourceOrder.items.length > 0
        ? sourceOrder.items
        : [
            {
              itemId: sourceOrder.itemId || '',
              itemName: sourceOrder.itemName || '',
              printDesign: sourceOrder.printDesign,
              finishedItemId: sourceOrder.finishedItemId,
              finishedItemName: sourceOrder.finishedItemName
            }
          ];

    setInvEntries((prev) => {
      let changed = false;
      const next = prev.map((entry, idx) => {
        const src = sourceItems[idx];
        if (!src) return entry;
        const { resolvedItemId, unit } = resolveOrderItemForVoucher(src, sourceOrder, items);
        if (
          resolvedItemId &&
          (entry.item_id === (src.itemId || '') || !entry.item_id) &&
          (resolvedItemId !== entry.item_id || (unit && entry.unit !== unit))
        ) {
          changed = true;
          return { ...entry, item_id: resolvedItemId, unit };
        }
        return entry;
      });
      return changed ? next : prev;
    });
  }, [items, sourceOrder]);

  // Once items master list finishes loading, resolve item IDs and units for converted Purchase Orders
  useEffect(() => {
    if (!sourcePo || items.length === 0) return;
    const sourceItems = Array.isArray(sourcePo.items) ? sourcePo.items : [];
    if (sourceItems.length === 0) return;

    setInvEntries((prev) => {
      let changed = false;
      const next = prev.map((entry, idx) => {
        const src = sourceItems[idx];
        if (!src) return entry;
        const matchedItem = items.find(
          (i) =>
            (src.itemId && i.id === src.itemId) ||
            (entry.item_id && i.id === entry.item_id) ||
            (src.itemName &&
              (i.name || '').trim().toLowerCase() === String(src.itemName).trim().toLowerCase())
        );
        if (!matchedItem) return entry;
        const nextId = matchedItem.id;
        const nextUnit = matchedItem.unit_name || entry.unit || 'pcs';
        if (entry.item_id !== nextId || entry.unit !== nextUnit) {
          changed = true;
          return { ...entry, item_id: nextId, unit: nextUnit };
        }
        return entry;
      });
      return changed ? next : prev;
    });
  }, [items, sourcePo]);

  // Resolve Purchase Order supplier ledger once ledgers finish loading (never leaving 'custom')
  useEffect(() => {
    if (!sourcePo || ledgers.length === 0) return;
    if (partyLedgerId === 'custom') {
      setPartyLedgerId('');
    }
    const rawId = sourcePo.supplierId && sourcePo.supplierId !== 'custom' ? String(sourcePo.supplierId) : '';
    const matched = ledgers.find(
      (l) =>
        (rawId && l.id === rawId) ||
        (sourcePo.supplierName &&
          (l.name || '').trim().toLowerCase() === String(sourcePo.supplierName).trim().toLowerCase())
    );
    if (matched && partyLedgerId !== matched.id) {
      setPartyLedgerId(matched.id);
    }
  }, [ledgers, partyLedgerId, sourcePo]);

  const handleVoucherTypeChange = (nextType: string) => {
    if (!nextType) return;
    if (!isInventoryEnabled && ['Sales', 'Purchase', 'Physical Stock', 'Stock Journal'].includes(nextType)) {
      showNotification('Inventory is currently disabled in Features', 'error');
      return;
    }
    if (nextType === vType) return;
    setVType(nextType);
    if (!isEdit) {
      setPartyLedgerId('');
      setSelectedMillWarehouseId('');
      setConsigneeName('');
      setConsigneeAddress('');
      setConsigneePhone('');
      setSalesPurchaseLedgerId('');
      setBankCashLedgerId('');
      setNarration('');
      setGlobalDiscount(0);
      setGlobalDiscountType('fixed');
      setSalespersonId('');
      setSourceOrder(null);
      setSourcePo(null);
      setInventoryLoadIssue(null);
      setBankDetails({
        transaction_type: 'Cheque',
        instrument_no: '',
        instrument_date: new Date().toISOString().split('T')[0],
        bank_name: ''
      });
      setAccEntries([
        { ledger_id: '', debit: 0, credit: 0, amount: 0, type: nextType === 'Receipt' ? 'Cr' : 'Dr' }
      ]);
      const nextLower = nextType.toLowerCase();
      const defaultDirection = ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'debit note'].includes(nextLower)
        ? 'Outward'
        : 'Inward';
      setInvEntries([
        {
          item_id: '',
          item_name: '',
          isLegacyRow: false,
          godown_id: '',
          godown_name: '',
          qty: 0,
          free_qty: 0,
          rate: 0,
          disc_percent: 0,
          tax_percent: 0,
          amount: 0,
          unit: 'pcs',
          batch_no: '',
          expiry_date: '',
          entry_type: defaultDirection
        }
      ]);
      setConsumptionEntries([
        { item_id: '', godown_id: '', godown_name: '', qty: 0, rate: 0, amount: 0, unit: 'pcs', entry_type: 'Consumption' }
      ]);
      setProductionEntries([
        { item_id: '', godown_id: '', godown_name: '', qty: 0, rate: 0, amount: 0, unit: 'pcs', entry_type: 'Production' }
      ]);
    }
  };
  handleVoucherTypeChangeRef.current = handleVoucherTypeChange;

  const handleClearVoucher = () => {
    setVDate(new Date().toISOString().split('T')[0]);
    setRefNo('');
    setPartyLedgerId('');
    setSelectedMillWarehouseId('');
    setConsigneeName('');
    setConsigneeAddress('');
    setConsigneePhone('');
    setSalesPurchaseLedgerId('');
    setBankCashLedgerId('');
    setNarration('');
    setGlobalDiscount(0);
    setGlobalDiscountType('fixed');
    setCurrency(baseCurrencySymbol);
    setExchangeRate(1);
    setSalespersonId('');
    setSourceOrder(null);
    setSourcePo(null);
    setInventoryLoadIssue(null);
    setAccEntries([{ ledger_id: '', debit: 0, credit: 0, amount: 0, type: vType === 'Receipt' ? 'Cr' : 'Dr' }]);
    const clearDirection = ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'debit note'].includes(vType.toLowerCase()) ? 'Outward' : 'Inward';
    setInvEntries([{ item_id: '', item_name: '', isLegacyRow: false, godown_id: '', godown_name: '', qty: 0, free_qty: 0, rate: 0, disc_percent: 0, tax_percent: 0, amount: 0, unit: 'pcs', batch_no: '', expiry_date: '', entry_type: clearDirection }]);
    setIsClearModalOpen(false);
    showNotification('Voucher cleared successfully', 'success');
    focusRefNo();
  };

  async function fetchNextNo() {
    if (!user?.companyId) return;
    try {
      const nextNo = await erpService.getNextVoucherNumber(user.companyId, vType, refNoFormat);
      setRefNo(nextNo);
    } catch (err) {
      console.error('Error fetching next no:', err);
    }
  }

  const [isRefreshingSerial, setIsRefreshingSerial] = useState(false);

  const fetchSerial = async (forceSync = false) => {
    if (!user?.companyId) return;
    if (forceSync) setIsRefreshingSerial(true);
    try {
      const next = await erpService.getNextAutoSerialNo(user.companyId, vType, false, forceSync);
      setAutoSerialNo(next);
      if (forceSync) {
        showNotification('Counter synced successfully', 'success');
      }
    } catch (err) {
      console.error('Error fetching serial:', err);
    } finally {
      if (forceSync) setIsRefreshingSerial(false);
    }
  };

  useEffect(() => {
    if (!isEdit && user?.companyId) {
      fetchSerial();
      setRefNo(''); // Always start empty as requested
    }
  }, [vType, isEdit, user?.companyId]);

  const canonicalizeVoucherType = (rawType?: string): string => {
    const trimmed = String(rawType || 'Sales').trim();
    const known = [
      'Sales',
      'Purchase',
      'Payment',
      'Receipt',
      'Contra',
      'Journal',
      'Physical Stock',
      'Stock Journal',
      'Delivery Note',
      'Receipt Note',
      'Rejection Out',
      'Rejection In',
      'Sales Return',
      'Purchase Return',
      'Material In',
      'Material Out',
      'Credit Note',
      'Debit Note'
    ];
    const matched = known.find((k) => k.toLowerCase() === trimmed.toLowerCase());
    return matched || trimmed || 'Sales';
  };

  const getVoucherFallbackItemName = (voucherObj: any, totalRows: number, rowIdx: number): string => {
    const rawNames = typeof voucherObj?.item_names === 'string' ? voucherObj.item_names.trim() : '';
    if (!rawNames) return '';
    if (totalRows <= 1) return rawNames;
    const parts = rawNames.split(',').map((s: string) => s.trim()).filter(Boolean);
    if (parts.length === totalRows) {
      return parts[rowIdx] || '';
    }
    return '';
  };

  const resolveMasterItem = (
    raw: any,
    itemList: any[],
    fallbackVoucherItemName = '',
    voucherObj: any = null,
    rowIdx = 0,
    totalRows = 1
  ) => {
    const augmentedRaw = fallbackVoucherItemName && !raw?.item_name && !raw?.itemName
      ? { ...raw, item_name: fallbackVoucherItemName }
      : raw;
    const effectiveItems = itemList.length > 0
      ? itemList
      : erpService.getCachedItemsSnapshot(user?.companyId || voucherObj?.companyId);
    return erpService.resolveInventoryRowWithCache(
      augmentedRaw,
      voucherObj,
      effectiveItems,
      rowIdx,
      totalRows,
      user?.companyId || voucherObj?.companyId
    );
  };

  const resolveRowGodown = (raw: any, availableGodowns: any[]) => {
    const rawIdCandidate =
      raw?.godown_id ??
      raw?.godownId ??
      raw?.location_id ??
      raw?.locationId ??
      (typeof raw?.godown === 'string' ? raw.godown : raw?.godown?.id) ??
      (typeof raw?.location === 'string' ? raw.location : raw?.location?.id) ??
      '';
    const rawGodownId = String(rawIdCandidate || '').trim();
    const rawNameCandidate =
      raw?.godown_name ??
      raw?.godownName ??
      raw?.location_name ??
      raw?.locationName ??
      (typeof raw?.godown === 'object' ? raw?.godown?.name : '') ??
      (typeof raw?.location === 'object' ? raw?.location?.name : '') ??
      '';
    const rawGodownName = String(rawNameCandidate || '').trim();
    const matchedById = rawGodownId
      ? availableGodowns.find((g) => String(g.id || '').trim() === rawGodownId)
      : undefined;
    const matchedByName =
      !matchedById && (rawGodownName || rawGodownId)
        ? availableGodowns.find((g) => {
            const gName = String(g.name || '').trim().toLowerCase();
            return (
              (rawGodownName && gName === rawGodownName.toLowerCase()) ||
              (rawGodownId && gName === rawGodownId.toLowerCase())
            );
          })
        : undefined;
    const matchedGodown = matchedById || matchedByName;
    return {
      godown_id: matchedGodown?.id || rawGodownId,
      godown_name: matchedGodown?.name || rawGodownName || ''
    };
  };

  async function fetchVoucher(bypassCache = false) {
    if (!id) return;
    if (!bypassCache) setLoading(true);
    resolvedEditLedgersRef.current = false;
    resolvedEditItemsRef.current = false;
    resolvedEditGodownsRef.current = false;
    try {
      const v = await erpService.getVoucherById(id, { bypassCache });
      if (!v) {
        showNotification('Voucher not found', 'error');
        navigate('/vouchers');
        return;
      }

      const resolvedVType = canonicalizeVoucherType(v.v_type || v.type);
      const resolvedVTypeLower = resolvedVType.toLowerCase();
      const vInventory: any[] = Array.isArray(v.inventory)
        ? v.inventory
        : Array.isArray(v.inventory_entries)
          ? v.inventory_entries
          : Array.isArray(v.items)
            ? v.items
            : [];
      const vEntries: any[] = Array.isArray(v.entries)
        ? v.entries
        : Array.isArray(v.voucher_entries)
          ? v.voucher_entries
          : [];

      setVType(resolvedVType);
      setVDate(formatToYMD(v.v_date || new Date()));
      setRefNo(v.v_no || v.reference_no || '');
      setNarration(v.narration || '');
      setGlobalDiscount(Number(v.discount_amount) || 0);
      setGlobalDiscountType(v.discount_type || 'fixed');
      setCurrency(v.currency || baseCurrencySymbol);
      setExchangeRate(Number(v.exchange_rate) || 1);
      setSalespersonId(v.salesperson_id || '');
      setSelectedMillWarehouseId(v.mill_warehouse_id || '');
      setConsigneeName(v.consignee_name || '');
      setConsigneeAddress(v.consignee_address || '');
      setConsigneePhone(v.consignee_phone || '');
      setAutoSerialNo(v.serial_no || v.auto_serial_no || null);
      if (v.bank_details) {
        setBankDetails({
          transaction_type: v.bank_details.transaction_type || 'Cheque',
          instrument_no: v.bank_details.instrument_no || '',
          instrument_date: v.bank_details.instrument_date || new Date().toISOString().split('T')[0],
          bank_name: v.bank_details.bank_name || ''
        });
      }

      const isInventoryVoucherType = [
        'sales', 'purchase', 'delivery note', 'receipt note',
        'rejection out', 'rejection in', 'sales return', 'purchase return',
        'physical stock', 'material in', 'material out'
      ].includes(resolvedVTypeLower);

      const itemNamesHint = String(v.item_names || '').trim();
      const totalAmountHint = Number(v.total_amount || 0);
      const hasMissingOrFailedInventory =
        (isInventoryVoucherType || resolvedVTypeLower === 'stock journal') &&
        vInventory.length === 0 &&
        Boolean(
          v._inventoryLoadFailed ||
          v._missingInventory ||
          itemNamesHint ||
          (resolvedVTypeLower !== 'physical stock' && totalAmountHint > 0)
        );

      if (hasMissingOrFailedInventory) {
        setInventoryLoadIssue({
          reason: v._inventoryLoadFailed ? 'query_failed' : 'missing_items',
          itemNamesHint,
          totalAmountHint,
          errorMessage: v._loadErrorMessage || '',
          overrideAllowed: false
        });
      } else {
        setInventoryLoadIssue(null);
      }

      const isOutwardDefault = ['sales', 'delivery note', 'rejection out', 'purchase return', 'physical stock', 'material out'].includes(resolvedVTypeLower);
      const targetCompanyId = user?.companyId || v.companyId;
      const effectiveItems = items.length > 0 ? items : erpService.getCachedItemsSnapshot(targetCompanyId);
      const effectiveGodowns = godowns.length > 0 ? godowns : deduplicateByName(erpService.getCachedCollectionSnapshot('godowns', targetCompanyId) || []);
      const effectiveUnits = units.length > 0 ? units : deduplicateByName(erpService.getCachedCollectionSnapshot('units', targetCompanyId) || []);

      if (isInventoryVoucherType) {
        const resolvedPartyId =
          v.party_ledger_id ||
          v.partyId ||
          v.party_id ||
          vEntries[0]?.ledger_id ||
          vEntries[0]?.ledgerId ||
          '';
        const resolvedSalesPurchaseId =
          v.sales_purchase_ledger_id ||
          v.salesPurchaseLedgerId ||
          v.account_ledger_id ||
          vEntries.find((e: any) => (e?.ledger_id || e?.ledgerId) && (e.ledger_id || e.ledgerId) !== resolvedPartyId)?.ledger_id ||
          vEntries[1]?.ledger_id ||
          vEntries[1]?.ledgerId ||
          '';

        setPartyLedgerId(resolvedPartyId);
        setSalesPurchaseLedgerId(resolvedSalesPurchaseId);

        const inv = vInventory.map((i: any, idx: number) => {
          const fallbackVoucherItemName = getVoucherFallbackItemName(v, vInventory.length, idx);
          const { resolvedItemId, resolvedItemName, hasRowData, matchedItem } = resolveMasterItem(
            i,
            effectiveItems,
            fallbackVoucherItemName,
            v,
            idx,
            vInventory.length
          );
          const resolvedGodown = resolveRowGodown(i, effectiveGodowns);
          const unitFromMaster = matchedItem?.unit_id
            ? effectiveUnits.find((u: any) => u.id === matchedItem.unit_id)?.name
            : '';
          const qtyVal = Number(i.physical_qty !== undefined ? i.physical_qty : (i.qty ?? i.quantity ?? 0));
          const rateVal = Number(i.rate ?? i.price ?? i.unit_price ?? 0);
          const discVal = Number(i.discount_percent ?? i.disc_percent ?? i.discountPercent ?? i.discPercent ?? 0);
          const taxVal = Number(i.tax_percent ?? i.taxPercent ?? 0);
          const rawAmount = Number(i.amount ?? i.total ?? i.total_amount ?? i.line_total ?? 0);
          const computedAmount = rawAmount || calculateRowAmount(qtyVal, rateVal, discVal, taxVal);
          return {
            item_id: resolvedItemId,
            item_name: resolvedItemName,
            isLegacyRow: !matchedItem && hasRowData,
            godown_id: resolvedGodown.godown_id,
            godown_name: resolvedGodown.godown_name,
            qty: qtyVal,
            free_qty: Number(i.free_qty ?? i.freeQty ?? 0),
            rate: rateVal,
            disc_percent: discVal,
            tax_percent: taxVal,
            batch_no: i.batch_no || '',
            expiry_date: i.expiry_date || '',
            description: String(i.description || ''),
            amount: computedAmount,
            unit: i.unit_name || i.unit || i.per || i.uom || matchedItem?.unit_name || unitFromMaster || 'pcs',
            entry_type: i.entry_type || i.movement_type || i.m_type || (isOutwardDefault ? 'Outward' : 'Inward')
          };
        });
        setInvEntries(
          inv.length > 0
            ? inv
            : [{ item_id: '', item_name: '', isLegacyRow: false, godown_id: '', godown_name: '', qty: 0, free_qty: 0, rate: 0, disc_percent: 0, tax_percent: 0, amount: 0, unit: 'pcs', batch_no: '', expiry_date: '', description: '', entry_type: isOutwardDefault ? 'Outward' : 'Inward' }]
        );
      } else if (resolvedVTypeLower === 'stock journal') {
        const consumptionRaw = vInventory.filter((i: any) => {
          const et = String(i.entry_type || '').toLowerCase();
          const mt = String(i.movement_type || i.m_type || '').toLowerCase();
          return et === 'consumption' || (et !== 'production' && mt === 'outward');
        });
        const productionRaw = vInventory.filter((i: any) => {
          const et = String(i.entry_type || '').toLowerCase();
          const mt = String(i.movement_type || i.m_type || '').toLowerCase();
          return et === 'production' || (et !== 'consumption' && mt === 'inward');
        });
        const consumption = consumptionRaw.map((i: any, idx: number) => {
            const { resolvedItemId, resolvedItemName, hasRowData, matchedItem } = resolveMasterItem(
              i,
              effectiveItems,
              '',
              v,
              idx,
              consumptionRaw.length
            );
            const resolvedGodown = resolveRowGodown(i, effectiveGodowns);
            const unitFromMaster = matchedItem?.unit_id
              ? effectiveUnits.find((u: any) => u.id === matchedItem.unit_id)?.name
              : '';
            const qtyVal = Number(i.qty ?? i.quantity ?? 0);
            const rateVal = Number(i.rate ?? i.price ?? i.unit_price ?? 0);
            return {
              ...i,
              item_id: resolvedItemId,
              item_name: resolvedItemName,
              isLegacyRow: !matchedItem && hasRowData,
              godown_id: resolvedGodown.godown_id,
              godown_name: resolvedGodown.godown_name,
              qty: qtyVal,
              rate: rateVal,
              amount: Number(i.amount ?? i.total ?? i.total_amount ?? i.line_total ?? (qtyVal * rateVal)),
              unit: i.unit_name || i.unit || i.per || i.uom || matchedItem?.unit_name || unitFromMaster || 'pcs',
              entry_type: 'Consumption'
            };
          });
        const production = productionRaw.map((i: any, idx: number) => {
            const { resolvedItemId, resolvedItemName, hasRowData, matchedItem } = resolveMasterItem(
              i,
              effectiveItems,
              '',
              v,
              idx,
              productionRaw.length
            );
            const resolvedGodown = resolveRowGodown(i, effectiveGodowns);
            const unitFromMaster = matchedItem?.unit_id
              ? effectiveUnits.find((u: any) => u.id === matchedItem.unit_id)?.name
              : '';
            const qtyVal = Number(i.qty ?? i.quantity ?? 0);
            const rateVal = Number(i.rate ?? i.price ?? i.unit_price ?? 0);
            return {
              ...i,
              item_id: resolvedItemId,
              item_name: resolvedItemName,
              isLegacyRow: !matchedItem && hasRowData,
              godown_id: resolvedGodown.godown_id,
              godown_name: resolvedGodown.godown_name,
              qty: qtyVal,
              rate: rateVal,
              amount: Number(i.amount ?? i.total ?? i.total_amount ?? i.line_total ?? (qtyVal * rateVal)),
              unit: i.unit_name || i.unit || i.per || i.uom || matchedItem?.unit_name || unitFromMaster || 'pcs',
              entry_type: 'Production'
            };
          });
        setConsumptionEntries(consumption.length > 0 ? consumption : [{ item_id: '', item_name: '', isLegacyRow: false, godown_id: '', godown_name: '', qty: 0, rate: 0, amount: 0, unit: 'pcs', entry_type: 'Consumption' }]);
        setProductionEntries(production.length > 0 ? production : [{ item_id: '', item_name: '', isLegacyRow: false, godown_id: '', godown_name: '', qty: 0, rate: 0, amount: 0, unit: 'pcs', entry_type: 'Production' }]);
      } else if (resolvedVTypeLower === 'journal' || resolvedVTypeLower === 'contra') {
        setPartyLedgerId(v.party_ledger_id || vEntries[0]?.ledger_id || vEntries[0]?.ledgerId || '');
        setAccEntries(
          vEntries.length > 0
            ? vEntries.map((e: any) => {
                const debit = Number(e.debit || 0);
                const credit = Number(e.credit || 0);
                return {
                  ledger_id: e.ledger_id || e.ledgerId || '',
                  debit,
                  credit,
                  type: debit > 0 ? 'Dr' : 'Cr',
                  amount: Math.max(debit, credit)
                };
              })
            : [{ ledger_id: '', debit: 0, credit: 0, type: 'Dr', amount: 0 }]
        );
      } else if (resolvedVTypeLower === 'payment' || resolvedVTypeLower === 'receipt') {
        let mainIdx = -1;
        if (v.bank_cash_ledger_id) {
          mainIdx = vEntries.findIndex((e: any) => (e?.ledger_id || e?.ledgerId) === v.bank_cash_ledger_id);
        }
        if (mainIdx === -1 && ledgers.length > 0) {
          mainIdx = vEntries.findIndex((e: any) => {
            const lid = e?.ledger_id || e?.ledgerId;
            const foundL = ledgers.find((l) => l.id === lid);
            return foundL && isCashOrBankLedger(foundL);
          });
        }
        if (mainIdx === -1 && vEntries.length > 0) {
          mainIdx = vEntries.length - 1;
        }
        const mainEntry = mainIdx >= 0 ? vEntries[mainIdx] : null;
        setBankCashLedgerId(v.bank_cash_ledger_id || mainEntry?.ledger_id || mainEntry?.ledgerId || '');
        const otherEntries = mainIdx >= 0 ? vEntries.filter((_, idx) => idx !== mainIdx) : vEntries;
        setAccEntries(
          otherEntries.length > 0
            ? otherEntries.map((e: any) => {
                const debit = Number(e.debit || 0);
                const credit = Number(e.credit || 0);
                return {
                  ledger_id: e.ledger_id || e.ledgerId || '',
                  amount: Math.max(debit, credit),
                  debit,
                  credit,
                  type: debit > 0 ? 'Dr' : 'Cr'
                };
              })
            : [{ ledger_id: '', debit: 0, credit: 0, type: resolvedVTypeLower === 'payment' ? 'Dr' : 'Cr', amount: 0 }]
        );
      } else {
        setAccEntries(
          vEntries.length > 0
            ? vEntries.map((e: any) => {
                const debit = Number(e.debit || 0);
                const credit = Number(e.credit || 0);
                return {
                  ledger_id: e.ledger_id || e.ledgerId || '',
                  debit,
                  credit,
                  type: debit > 0 ? 'Dr' : 'Cr',
                  amount: Math.max(debit, credit)
                };
              })
            : [{ ledger_id: '', debit: 0, credit: 0, type: 'Dr', amount: 0 }]
        );
      }

      setEditSourceVoucher({
        ...v,
        v_type: resolvedVType,
        entries: vEntries,
        inventory: vInventory
      });
      if (bypassCache) {
        if (vInventory.length > 0) {
          showNotification(t('voucher.reloadItems'), 'success');
        } else {
          showNotification(
            v._loadErrorMessage || t('voucher.missingInventoryTitle'),
            v._inventoryLoadFailed ? 'error' : 'warning'
          );
        }
      }
    } catch (err) {
      console.error('Error fetching voucher:', err);
      showNotification('Failed to load voucher data', 'error');
    } finally {
      setLoading(false);
      setInitialLoading(false);
    }
  }

  const handleReloadVoucherItems = async () => {
    if (!id || isReloadingVoucherItems) return;
    setIsReloadingVoucherItems(true);
    try {
      await fetchVoucher(true);
    } finally {
      setIsReloadingVoucherItems(false);
    }
  };

  const handleAllowOverwriteMissingItems = () => {
    setInventoryLoadIssue((prev) => (prev ? { ...prev, overrideAllowed: true } : prev));
    showNotification(t('voucher.replaceUnlockedBadge'), 'warning');
  };

  // Late-resolution effect when master collections finish loading after fetchVoucher() in edit mode
  useEffect(() => {
    if (!isEdit || !editSourceVoucher) return;
    const vEntries: any[] = Array.isArray(editSourceVoucher.entries) ? editSourceVoucher.entries : [];
    const vInventory: any[] = Array.isArray(editSourceVoucher.inventory) ? editSourceVoucher.inventory : [];
    const resolvedTypeLower = String(editSourceVoucher.v_type || vType || '').toLowerCase();
    const isInvType = [
      'sales', 'purchase', 'delivery note', 'receipt note',
      'rejection out', 'rejection in', 'sales return', 'purchase return',
      'physical stock', 'material in', 'material out'
    ].includes(resolvedTypeLower);

    if (ledgers.length > 0 && !resolvedEditLedgersRef.current) {
      resolvedEditLedgersRef.current = true;
      if (isInvType && resolvedTypeLower !== 'physical stock') {
        if (!partyLedgerId) {
          const partyNameHint = String(
            editSourceVoucher.party_ledger_name ||
            editSourceVoucher.ledger_name ||
            editSourceVoucher.party_name ||
            vEntries[0]?.ledger_name ||
            ''
          ).trim().toLowerCase();
          if (partyNameHint) {
            const matched = ledgers.find((l) => String(l.name || '').trim().toLowerCase() === partyNameHint);
            if (matched) setPartyLedgerId(matched.id);
          }
        }
        if (!salesPurchaseLedgerId) {
          const spEntry = vEntries.find((e: any) => e?.ledger_id && e.ledger_id !== partyLedgerId);
          if (spEntry?.ledger_id) {
            setSalesPurchaseLedgerId(spEntry.ledger_id);
          } else {
            const spNameHint = String(vEntries[1]?.ledger_name || '').trim().toLowerCase();
            const matchedSp = spNameHint
              ? ledgers.find((l) => String(l.name || '').trim().toLowerCase() === spNameHint)
              : null;
            if (matchedSp) {
              setSalesPurchaseLedgerId(matchedSp.id);
            } else {
              const targetDefault = ['sales', 'delivery note', 'sales return', 'credit note'].includes(resolvedTypeLower)
                ? 'sales a/c'
                : 'purchase a/c';
              const defLedger = ledgers.find((l) => String(l.name || '').trim().toLowerCase() === targetDefault);
              if (defLedger) setSalesPurchaseLedgerId(defLedger.id);
            }
          }
        }
      } else if ((resolvedTypeLower === 'payment' || resolvedTypeLower === 'receipt') && !bankCashLedgerId && vEntries.length > 0) {
        const cashBankIdx = vEntries.findIndex((e: any) => {
          const lid = e?.ledger_id || e?.ledgerId;
          const foundL = ledgers.find((l) => l.id === lid);
          return foundL && isCashOrBankLedger(foundL);
        });
        if (cashBankIdx >= 0) {
          const mainEntry = vEntries[cashBankIdx];
          setBankCashLedgerId(mainEntry?.ledger_id || mainEntry?.ledgerId || '');
          const otherEntries = vEntries.filter((_, idx) => idx !== cashBankIdx);
          if (otherEntries.length > 0) {
            setAccEntries(otherEntries.map((e: any) => ({
              ledger_id: e.ledger_id || e.ledgerId || '',
              amount: Math.max(Number(e.debit || 0), Number(e.credit || 0)),
              debit: Number(e.debit || 0),
              credit: Number(e.credit || 0),
              type: Number(e.debit || 0) > 0 ? 'Dr' : 'Cr'
            })));
          }
        }
      }
    }

    if (items.length > 0 && vInventory.length > 0) {
      if (isInvType) {
        setInvEntries((prev) => {
          let changed = false;
          const next = prev.map((row, idx) => {
            const normalizedId = String(row.item_id || '').trim();
            const matchedExisting = normalizedId
              ? items.find((it) => String(it.id || '').trim() === normalizedId)
              : undefined;
            if (matchedExisting) {
              if (row.isLegacyRow || row.item_id !== matchedExisting.id || row.item_name !== matchedExisting.name) {
                changed = true;
                return { ...row, item_id: matchedExisting.id, item_name: matchedExisting.name, isLegacyRow: false };
              }
              return row;
            }
            const src = vInventory[idx] || {};
            const fallbackVoucherItemName = getVoucherFallbackItemName(editSourceVoucher, vInventory.length, idx);
            const { matchedItem, resolvedItemId, resolvedItemName, hasRowData } = resolveMasterItem(
              { ...src, ...row, item_name: row.item_name || src.item_name || src.itemName || src.name },
              items,
              fallbackVoucherItemName,
              editSourceVoucher,
              idx,
              vInventory.length
            );
            if (!matchedItem) {
              const nextLegacyFlag = Boolean(row.isLegacyRow || hasRowData);
              const nextItemId = row.item_id || resolvedItemId;
              const nextItemName = row.item_name || resolvedItemName;
              if (nextItemId !== row.item_id || nextItemName !== row.item_name || nextLegacyFlag !== Boolean(row.isLegacyRow)) {
                changed = true;
                return { ...row, item_id: nextItemId, item_name: nextItemName, isLegacyRow: nextLegacyFlag };
              }
              return row;
            }
            const nextUnit = src.unit_name || src.unit || matchedItem.unit_name || row.unit || 'pcs';
            changed = true;
            return {
              ...row,
              item_id: matchedItem.id,
              item_name: matchedItem.name,
              isLegacyRow: false,
              unit: nextUnit
            };
          });
          return changed ? next : prev;
        });
      } else if (resolvedTypeLower === 'stock journal') {
        const consSrc = vInventory.filter((i: any) => {
          const et = String(i.entry_type || '').toLowerCase();
          const mt = String(i.movement_type || i.m_type || '').toLowerCase();
          return et === 'consumption' || (et !== 'production' && mt === 'outward');
        });
        const prodSrc = vInventory.filter((i: any) => {
          const et = String(i.entry_type || '').toLowerCase();
          const mt = String(i.movement_type || i.m_type || '').toLowerCase();
          return et === 'production' || (et !== 'consumption' && mt === 'inward');
        });
        const resolveJournalList = (prev: any[], srcList: any[]) => {
          let changed = false;
          const next = prev.map((row, idx) => {
            const normalizedId = String(row.item_id || '').trim();
            const matchedExisting = normalizedId
              ? items.find((it) => String(it.id || '').trim() === normalizedId)
              : undefined;
            if (matchedExisting) {
              if (row.isLegacyRow || row.item_id !== matchedExisting.id || row.item_name !== matchedExisting.name) {
                changed = true;
                return { ...row, item_id: matchedExisting.id, item_name: matchedExisting.name, isLegacyRow: false };
              }
              return row;
            }
            const src = srcList[idx] || {};
            const { matchedItem, resolvedItemId, resolvedItemName, hasRowData } = resolveMasterItem(
              { ...src, ...row, item_name: row.item_name || src.item_name || src.itemName || src.name },
              items,
              '',
              editSourceVoucher,
              idx,
              srcList.length
            );
            if (!matchedItem) {
              const nextLegacyFlag = Boolean(row.isLegacyRow || hasRowData);
              const nextItemId = row.item_id || resolvedItemId;
              const nextItemName = row.item_name || resolvedItemName;
              if (nextItemId !== row.item_id || nextItemName !== row.item_name || nextLegacyFlag !== Boolean(row.isLegacyRow)) {
                changed = true;
                return { ...row, item_id: nextItemId, item_name: nextItemName, isLegacyRow: nextLegacyFlag };
              }
              return row;
            }
            changed = true;
            return {
              ...row,
              item_id: matchedItem.id,
              item_name: matchedItem.name,
              isLegacyRow: false,
              unit: src.unit_name || src.unit || matchedItem.unit_name || row.unit || 'pcs'
            };
          });
          return changed ? next : prev;
        };
        setConsumptionEntries((prev) => resolveJournalList(prev, consSrc));
        setProductionEntries((prev) => resolveJournalList(prev, prodSrc));
      }
      resolvedEditItemsRef.current = true;
    }

    if (godowns.length > 0 && !resolvedEditGodownsRef.current && vInventory.length > 0) {
      resolvedEditGodownsRef.current = true;
      const resolveGodownRows = (prev: any[], srcList: any[]) => {
        let changed = false;
        const next = prev.map((row, idx) => {
          const src = srcList[idx] || {};
          const resolved = resolveRowGodown({ ...src, ...row }, godowns);
          if (resolved.godown_id !== row.godown_id || resolved.godown_name !== (row.godown_name || '')) {
            changed = true;
            return { ...row, godown_id: resolved.godown_id, godown_name: resolved.godown_name };
          }
          return row;
        });
        return changed ? next : prev;
      };
      if (isInvType) {
        setInvEntries((prev) => resolveGodownRows(prev, vInventory));
      } else if (resolvedTypeLower === 'stock journal') {
        const consSrc = vInventory.filter((i: any) => {
          const et = String(i.entry_type || '').toLowerCase();
          const mt = String(i.movement_type || i.m_type || '').toLowerCase();
          return et === 'consumption' || (et !== 'production' && mt === 'outward');
        });
        const prodSrc = vInventory.filter((i: any) => {
          const et = String(i.entry_type || '').toLowerCase();
          const mt = String(i.movement_type || i.m_type || '').toLowerCase();
          return et === 'production' || (et !== 'consumption' && mt === 'inward');
        });
        setConsumptionEntries((prev) => resolveGodownRows(prev, consSrc));
        setProductionEntries((prev) => resolveGodownRows(prev, prodSrc));
      }
    }
  }, [isEdit, editSourceVoucher, ledgers, items, godowns, vType, partyLedgerId, salesPurchaseLedgerId, bankCashLedgerId]);

  useEffect(() => {
    if (ledgers.length > 0 && !isEdit) {
      if (vType === 'Sales') {
        const salesLedger = ledgers.find(l => l.name.toLowerCase() === 'sales a/c');
        if (salesLedger) setSalesPurchaseLedgerId(salesLedger.id);
      } else if (vType === 'Purchase') {
        const purchaseLedger = ledgers.find(l => l.name.toLowerCase() === 'purchase a/c');
        if (purchaseLedger) setSalesPurchaseLedgerId(purchaseLedger.id);
      }
    }
  }, [vType, ledgers, isEdit]);

  const mastersScopeEpochRef = useRef(0);
  const loadedMastersScopeRef = useRef<{
    companyId: string;
    ledgers: boolean;
    inv: boolean;
    godowns: boolean;
    users: boolean;
  }>({ companyId: '', ledgers: false, inv: false, godowns: false, users: false });
  const mastersInFlightRef = useRef<{
    companyId: string;
    ledgers: boolean;
    inv: boolean;
    godowns: boolean;
    users: boolean;
  }>({ companyId: '', ledgers: false, inv: false, godowns: false, users: false });

  const isInvVoucherType = (tVal: string) => [
    'sales', 'purchase', 'delivery note', 'receipt note',
    'rejection out', 'rejection in', 'sales return', 'purchase return',
    'physical stock', 'material in', 'material out', 'stock journal'
  ].includes(String(tVal || '').toLowerCase());

  async function fetchData() {
    if (!user?.companyId) return;
    const cid = user.companyId;
    if (loadedMastersScopeRef.current.companyId !== cid) {
      mastersScopeEpochRef.current += 1;
      loadedMastersScopeRef.current = { companyId: cid, ledgers: false, inv: false, godowns: false, users: false };
      mastersInFlightRef.current = { companyId: cid, ledgers: false, inv: false, godowns: false, users: false };
      setLedgers([]);
      setItems([]);
      setUnits([]);
      setGodowns([]);
      setUsers([]);
    }
    const reqEpoch = mastersScopeEpochRef.current;
    const needInvMasters = isInventoryEnabled && (isEdit || isInvVoucherType(vType));
    const needGodowns = needInvMasters && isGodownEnabled;
    const needUsers = Boolean(showSalesperson);

    const shouldLoadLedgers = !loadedMastersScopeRef.current.ledgers && !mastersInFlightRef.current.ledgers;
    const shouldLoadInv = needInvMasters && !loadedMastersScopeRef.current.inv && !mastersInFlightRef.current.inv;
    const shouldLoadGodowns = needGodowns && !loadedMastersScopeRef.current.godowns && !mastersInFlightRef.current.godowns;
    const shouldLoadUsers = needUsers && !loadedMastersScopeRef.current.users && !mastersInFlightRef.current.users;

    if (!shouldLoadLedgers && !shouldLoadInv && !shouldLoadGodowns && !shouldLoadUsers) return;

    if (shouldLoadLedgers) mastersInFlightRef.current.ledgers = true;
    if (shouldLoadInv) mastersInFlightRef.current.inv = true;
    if (shouldLoadGodowns) mastersInFlightRef.current.godowns = true;
    if (shouldLoadUsers) mastersInFlightRef.current.users = true;

    try {
      const [lData, iData, gData, uData, unitData] = await Promise.all([
        shouldLoadLedgers ? erpService.getLedgers(cid) : Promise.resolve(null),
        shouldLoadInv ? erpService.getItems(cid) : Promise.resolve(null),
        shouldLoadGodowns ? erpService.getGodowns(cid) : Promise.resolve(null),
        shouldLoadUsers ? erpService.getCompanyUsers(cid) : Promise.resolve(null),
        shouldLoadInv ? erpService.getUnits(cid) : Promise.resolve(null),
      ]);
      if (reqEpoch !== mastersScopeEpochRef.current || loadedMastersScopeRef.current.companyId !== cid) return;

      if (lData !== null) {
        setLedgers(lData || []);
        loadedMastersScopeRef.current.ledgers = true;
      }
      if (iData !== null) {
        setItems(iData || []);
      }
      if (unitData !== null) {
        setUnits(unitData || []);
      }
      if (shouldLoadInv) {
        loadedMastersScopeRef.current.inv = true;
      }
      if (gData !== null) {
        setGodowns(gData || []);
        loadedMastersScopeRef.current.godowns = true;
      }
      if (uData !== null) {
        setUsers(uData || []);
        loadedMastersScopeRef.current.users = true;
      }
    } catch (err) {
      if (reqEpoch !== mastersScopeEpochRef.current) return;
      console.error('Error loading voucher master data:', err);
    } finally {
      if (reqEpoch === mastersScopeEpochRef.current && mastersInFlightRef.current.companyId === cid) {
        if (shouldLoadLedgers) mastersInFlightRef.current.ledgers = false;
        if (shouldLoadInv) mastersInFlightRef.current.inv = false;
        if (shouldLoadGodowns) mastersInFlightRef.current.godowns = false;
        if (shouldLoadUsers) mastersInFlightRef.current.users = false;
      }
    }
  }

  useEffect(() => {
    if (!user?.companyId) return;
    fetchData();
  }, [user?.companyId, vType, isInventoryEnabled, isGodownEnabled, showSalesperson, isEdit]);

  const syncMasterFromCache = useCallback((colName: string) => {
    if (!user?.companyId) return;
    const snap = erpService.getCachedCollectionSnapshot(colName, user.companyId);
    if (!snap) return;
    if (colName === 'ledgers') setLedgers(snap);
    else if (colName === 'items') setItems(snap);
    else if (colName === 'godowns') setGodowns(deduplicateByName(snap));
    else if (colName === 'units') setUnits(deduplicateByName(snap));
  }, [user?.companyId]);

  useCacheSync(user?.companyId, ['ledgers', 'items', 'godowns', 'units'], syncMasterFromCache);

  const handleQuickLedgerSuccess = (newLedger: any) => {
    setLedgers(prev => [...prev, newLedger].sort((a, b) => a.name.localeCompare(b.name)));
    
    // Auto-select the new ledger based on where it was triggered
    if (pendingField === 'party') setPartyLedgerId(newLedger.id);
    if (pendingField === 'sales') setSalesPurchaseLedgerId(newLedger.id);
    if (pendingField === 'account') setBankCashLedgerId(newLedger.id);
    if (pendingField === 'particulars' && pendingRowIdx !== null) {
      const next = [...accEntries];
      next[pendingRowIdx].ledger_id = newLedger.id;
      setAccEntries(next);
    }
    showNotification('Ledger created successfully');
  };

  const handleQuickItemSuccess = (newItem: any) => {
    setItems(prev => [...prev, newItem].sort((a, b) => a.name.localeCompare(b.name)));
    if (pendingRowIdx !== null) {
      const next = [...invEntries];
      next[pendingRowIdx].item_id = newItem.id;
      next[pendingRowIdx].unit = newItem.unit_name || 'pcs';
      setInvEntries(next);
    }
    showNotification('Item created successfully');
  };

  const openQuickLedger = (hint: string, field: 'party' | 'sales' | 'account' | 'particulars', rowIdx: number | null = null) => {
    setQuickLedgerHint(hint);
    setPendingField(field);
    setPendingRowIdx(rowIdx);
    setIsQuickLedgerOpen(true);
  };

  const isPhysicalStock = vType.toLowerCase() === 'physical stock';
  const isInventory = [
    'sales', 'purchase', 'delivery note', 'receipt note', 
    'rejection out', 'rejection in', 'sales return', 'purchase return', 
    'physical stock', 'material in', 'material out'
  ].includes(vType.toLowerCase());
  const isStockJournal = vType.toLowerCase() === 'stock journal';
  const isSingleEntry = vType.toLowerCase() === 'payment' || vType.toLowerCase() === 'receipt';
  const isJournal = vType.toLowerCase() === 'journal' || vType.toLowerCase() === 'contra';

  const handleBarcodeScan = async (code: string) => {
    if (!code.trim() || !user?.companyId) return;
    try {
      const data = await erpService.getItemByBarcode(user.companyId, code);
      if (data) {
        const vTypeLower = vType.toLowerCase();
        const isOutwardScan = ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'debit note'].includes(vTypeLower);
        const scannedRate = vType === 'Sales'
          ? Number((data as any).selling_price ?? (data as any).sales_rate ?? (data as any).sale_price ?? (data as any).rate ?? (data as any).mrp ?? data.opening_rate ?? data.avg_cost ?? 0)
          : Number((data as any).purchase_price ?? data.opening_rate ?? 0);
        const scannedTax = Number(data.tax_percent || 0);
        const scannedAmount = calculateRowAmount(1, scannedRate, 0, scannedTax);
        const newItem = {
          item_id: data.id,
          godown_id: '',
          qty: 1,
          free_qty: 0,
          rate: scannedRate,
          disc_percent: 0,
          tax_percent: scannedTax,
          amount: scannedAmount,
          unit: data.unit_name || 'pcs',
          batch_no: '',
          expiry_date: ''
        };
        
        // Check if last entry is empty
        const last = invEntries[invEntries.length - 1];
        if (!last.item_id) {
          const next = [...invEntries];
          next[invEntries.length - 1] = { ...newItem, entry_type: isOutwardScan ? 'Outward' : 'Inward' };
          setInvEntries(next);
        } else {
          setInvEntries([...invEntries, { ...newItem, entry_type: isOutwardScan ? 'Outward' : 'Inward' }]);
        }
        setBarcodeInput('');
        showNotification(`Added ${data.name}`);
      }
    } catch (err) {
      console.error('Barcode error:', err);
    }
  };
  const calculateRowAmount = (qty: number, rate: number, disc: number, tax: number) => {
    const gross = qty * rate;
    const discount = gross * (disc / 100);
    const afterDiscount = gross - discount;
    const taxAmount = afterDiscount * (tax / 100);
    return afterDiscount + taxAmount;
  };

  const totalInvAmount = invEntries.reduce((sum, i) => sum + (i.amount || 0), 0);
  const totalTaxAmount = invEntries.reduce((sum, i) => {
    const gross = i.qty * i.rate;
    const discount = gross * (i.disc_percent / 100);
    const afterDiscount = gross - discount;
    return sum + (afterDiscount * (i.tax_percent / 100));
  }, 0);
  const totalDebit = accEntries.reduce((sum, e) => sum + Number(e.debit || 0), 0);
  const totalCredit = accEntries.reduce((sum, e) => sum + Number(e.credit || 0), 0);
  const totalSingleAmount = accEntries.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  
  const calculateFinalTotal = (baseTotal: number) => {
    if (globalDiscountType === 'percent') {
      return baseTotal - (baseTotal * (globalDiscount / 100));
    }
    return baseTotal - globalDiscount;
  };

  const finalTotal = calculateFinalTotal(isInventory ? totalInvAmount : (isSingleEntry ? totalSingleAmount : totalDebit));

  const isBalanced = () => {
    if (isEdit && (isInventory || isStockJournal) && inventoryLoadIssue && !inventoryLoadIssue.overrideAllowed) {
      return false;
    }
    if (isInventory) {
      if (isPhysicalStock) {
        const activeEntries = invEntries.filter(i => i.item_id || i.isLegacyRow);
        if (activeEntries.length === 0) return false;
        return activeEntries.every(i => {
          const q = Number(i.qty);
          // Allow 0 for physical stock, but reject negative/NaN
          return !isNaN(q) && q >= 0;
        });
      }
      return partyLedgerId && salesPurchaseLedgerId && invEntries.length > 0 && invEntries.every(i => (i.item_id || i.isLegacyRow) && Number(i.qty) > 0);
    }
    if (isStockJournal) {
      return consumptionEntries.length > 0 &&
             productionEntries.length > 0 &&
             consumptionEntries.every(e => (e.item_id || e.isLegacyRow) && e.qty > 0) && 
             productionEntries.every(e => (e.item_id || e.isLegacyRow) && e.qty > 0);
    }
    if (isSingleEntry) return bankCashLedgerId && accEntries.some(e => e.ledger_id && e.amount > 0);
    if (isJournal) {
      const nonZeroRows = accEntries.filter(e => Number(e.debit) > 0 || Number(e.credit) > 0);
      return nonZeroRows.length > 0 && nonZeroRows.every(e => Boolean(e.ledger_id)) && Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0;
    }
    return false;
  };

  const getValidationError = () => {
    if (isEdit && (isInventory || isStockJournal) && inventoryLoadIssue && !inventoryLoadIssue.overrideAllowed) {
      return t('voucher.saveBlockedMissingInventory');
    }
    if (isInventory) {
      if (isPhysicalStock) {
        const activeEntries = invEntries.filter(i => i.item_id || i.isLegacyRow);
        if (invEntries.length === 0 || activeEntries.length === 0) {
          return warningSelectItemsInPhysicalStock;
        }
        const missingQty = activeEntries.some(i => (i.item_id || i.isLegacyRow) && (isNaN(Number(i.qty)) || Number(i.qty) < 0));
        if (missingQty) {
          return warningInvalidQtyInPhysicalStock;
        }
        return "";
      }

      const missing: string[] = [];
      if (!partyLedgerId) {
        missing.push(vType === 'Sales' ? warningPartyName : warningSupplierName);
      }
      if (!salesPurchaseLedgerId) {
        missing.push(vType === 'Sales' ? warningSalesLedger : warningPurchaseLedger);
      }

      // Check items list
      const hasEntries = invEntries.length > 0;
      const hasUnselectedItem = invEntries.some(i => !i.item_id && !i.isLegacyRow);
      const hasZeroQty = invEntries.some(i => (i.item_id || i.isLegacyRow) && (!i.qty || Number(i.qty) <= 0));
      const hasZeroRate = invEntries.some(i => (i.item_id || i.isLegacyRow) && (!i.rate || Number(i.rate) <= 0));

      if (!hasEntries) {
        missing.push(warningItemsListEmpty);
      } else if (hasUnselectedItem) {
        missing.push(warningItemNameEmpty);
      } else {
        if (hasZeroQty) missing.push(warningQuantityEmpty);
        if (hasZeroRate) missing.push(warningRateEmpty);
      }

      if (missing.length > 0) {
        return `${warningPrefixSelectFill} ${missing.join(', ')}`;
      }
      return "";
    }

    if (isStockJournal) {
      const missing: string[] = [];
      const hasCons = consumptionEntries.length > 0;
      const consMissingItem = consumptionEntries.some(e => !e.item_id && !e.isLegacyRow);
      const consMissingQty = consumptionEntries.some(e => (e.item_id || e.isLegacyRow) && (!e.qty || Number(e.qty) <= 0));

      const hasProd = productionEntries.length > 0;
      const prodMissingItem = productionEntries.some(e => !e.item_id && !e.isLegacyRow);
      const prodMissingQty = productionEntries.some(e => (e.item_id || e.isLegacyRow) && (!e.qty || Number(e.qty) <= 0));

      if (!hasCons) {
        missing.push(warningConsumptionItems);
      } else {
        if (consMissingItem) missing.push(warningSourceItemName);
        if (consMissingQty) missing.push(warningSourceItemQty);
      }

      if (!hasProd) {
        missing.push(warningProductionItems);
      } else {
        if (prodMissingItem) missing.push(warningDestItemName);
        if (prodMissingQty) missing.push(warningDestItemQty);
      }

      if (missing.length > 0) {
        return `${warningPrefixSelectFill} ${missing.join(', ')}`;
      }
      return "";
    }

    if (isSingleEntry) {
      const missing: string[] = [];
      if (!bankCashLedgerId) {
        missing.push(warningSingleAccount);
      }

      const hasParticularsLedger = accEntries.some(e => e.ledger_id);
      const hasParticularsAmount = accEntries.some(e => e.ledger_id && e.amount > 0);

      if (!hasParticularsLedger) {
        missing.push(warningSingleParticulars);
      } else if (!hasParticularsAmount) {
        missing.push(warningSingleAmount);
      }

      if (missing.length > 0) {
        return `${warningPrefixSelectFill} ${missing.join(', ')}`;
      }
      return "";
    }

    if (isJournal) {
      const hasLedger = accEntries.some(e => e.ledger_id);
      if (!hasLedger) {
        return warningJournalLedgerName;
      }
      if (totalDebit === 0 && totalCredit === 0) {
        return warningJournalDebitCreditAmount;
      }
      if (Math.abs(totalDebit - totalCredit) >= 0.01) {
        const diffStr = formatNumber(Math.abs(totalDebit - totalCredit));
        const drStr = formatNumber(totalDebit);
        const crStr = formatNumber(totalCredit);
        return warningJournalNotBalanced
          .replace(/{DIFF}/g, diffStr)
          .replace(/{DEBIT}/g, drStr)
          .replace(/{CREDIT}/g, crStr)
          .replace(/{SYMBOL}/g, baseCurrencySymbol);
      }
      return "";
    }

    return "";
  };

  const isCashOrBankLedger = (ledger: any) => {
    if (!ledger) return false;
    const gName = String(ledger.group_name || ledger.ledger_groups?.name || '').toLowerCase().trim();
    const lName = String(ledger.name || '').toLowerCase().trim();
    const gId = String(ledger.group_id || ledger.parent_group_id || '').toLowerCase().trim();

    // Direct Group IDs for Bank and Cash
    if (gId === 'g_bank' || gId === 'g_cash') return true;

    // Check group name for bank or cash keywords (e.g. Bank Accounts, Cash-in-Hand, Bank OCC, Bank OD)
    if (
      gName.includes('bank') ||
      gName.includes('cash') ||
      gName === 'cash-in-hand' ||
      gName === 'bank accounts' ||
      gName === 'bank account' ||
      gName.includes('bank occ') ||
      gName.includes('bank od')
    ) {
      return true;
    }

    // Check if ledger explicitly contains bank details
    if (
      Boolean(ledger.bank_account_no && String(ledger.bank_account_no).trim()) ||
      Boolean(ledger.bank_name && String(ledger.bank_name).trim())
    ) {
      return true;
    }

    // Check ledger name for bank / cash naming (excluding debtors, creditors, expense heads)
    const isExcludedGroup = (
      gName.includes('debtor') ||
      gName.includes('creditor') ||
      gName.includes('expense') ||
      gName.includes('income') ||
      gName.includes('purchase') ||
      gName.includes('sales')
    );

    if (!isExcludedGroup) {
      if (
        lName.includes('bank') ||
        lName.includes('cash') ||
        lName.startsWith('ibbl') ||
        lName.includes('islami bank') ||
        lName.includes('city bank') ||
        lName.includes('bkash') ||
        lName.includes('nagad') ||
        lName.includes('rocket') ||
        lName.includes('upay')
      ) {
        return true;
      }
    }

    return false;
  };

  const isBankLedger = (ledgerId: string) => {
    const ledger = ledgers.find(l => l.id === ledgerId);
    if (!ledger) return false;
    const gName = String(ledger.group_name || ledger.ledger_groups?.name || '').toLowerCase().trim();
    const lName = String(ledger.name || '').toLowerCase().trim();
    const gId = String(ledger.group_id || ledger.parent_group_id || '').toLowerCase().trim();

    if (gId === 'g_bank') return true;
    if (gName.includes('bank') && !gName.includes('cash')) return true;
    if (
      Boolean(ledger.bank_account_no && String(ledger.bank_account_no).trim()) ||
      Boolean(ledger.bank_name && String(ledger.bank_name).trim())
    ) {
      return true;
    }
    const isExcludedGroup = (
      gName.includes('debtor') ||
      gName.includes('creditor') ||
      gName.includes('expense') ||
      gName.includes('income')
    );
    if (!isExcludedGroup && (
      lName.includes('bank') || 
      lName.startsWith('ibbl') || 
      lName.includes('islami bank') || 
      lName.includes('city bank')
    )) {
      return true;
    }
    return false;
  };

  const showBankDetails = (isSingleEntry && isBankLedger(bankCashLedgerId)) || 
                         (isJournal && accEntries.some(e => isBankLedger(e.ledger_id))) ||
                         (vType === 'Contra' && (isBankLedger(bankCashLedgerId) || accEntries.some(e => isBankLedger(e.ledger_id))));

  const buildInventoryAccEntries = () => {
    const vTypeLower = vType.toLowerCase();
    const isOutwardAcc = ['sales', 'delivery note', 'purchase return', 'debit note', 'material out'].includes(vTypeLower);
    const partyLedger = ledgers.find(l => l.id === partyLedgerId);
    const mainSalesPurchaseLedger = ledgers.find(l => l.id === salesPurchaseLedgerId);
    const partyName = partyLedger?.name || 'Party';
    const spName = mainSalesPurchaseLedger?.name || (isOutwardAcc ? 'Sales' : 'Purchase');

    const netTotal = Number((Number(finalTotal) || 0).toFixed(2));
    const roundedTax = Number((Number(totalTaxAmount) || 0).toFixed(2));
    const rawDisc = Number(globalDiscount) || 0;
    const effectiveGlobalDiscount = Number((globalDiscountType === 'percent' ? (totalInvAmount * rawDisc) / 100 : rawDisc).toFixed(2));

    const eligibleLedgers = ledgers.filter(l => l.id !== partyLedgerId && l.id !== salesPurchaseLedgerId);
    const taxLedger =
      eligibleLedgers.find(l => {
        const gName = String(l.group_name || l.ledger_groups?.name || '').toLowerCase();
        return gName.includes('duties') || gName.includes('tax');
      }) ||
      eligibleLedgers.find(l => {
        const lName = String(l.name || '').toLowerCase();
        const nature = String(l.nature || l.ledger_groups?.nature || '').toLowerCase();
        return (lName.includes('gst') || lName.includes('vat') || lName.includes('tax')) && nature !== 'asset' && nature !== 'income';
      });

    const discountLedger = eligibleLedgers.find(l => {
      const lName = String(l.name || '').toLowerCase();
      if (!lName.includes('discount')) return false;
      return isOutwardAcc
        ? (lName.includes('allowed') || String(l.nature || '').toLowerCase() === 'expense' || !lName.includes('received'))
        : (lName.includes('received') || String(l.nature || '').toLowerCase() === 'income' || !lName.includes('allowed'));
    });

    const appliedTax = roundedTax > 0 && taxLedger ? roundedTax : 0;
    const appliedDisc = effectiveGlobalDiscount > 0 && discountLedger ? effectiveGlobalDiscount : 0;
    const goodsAmount = Number((netTotal - appliedTax + appliedDisc).toFixed(2));

    if (goodsAmount < 0 || (!appliedTax && !appliedDisc)) {
      return [
        {
          ledger_id: partyLedgerId,
          ledger_name: partyName,
          debit: isOutwardAcc ? netTotal : 0,
          credit: !isOutwardAcc ? netTotal : 0,
          entry_index: 0
        },
        {
          ledger_id: salesPurchaseLedgerId,
          ledger_name: spName,
          debit: !isOutwardAcc ? netTotal : 0,
          credit: isOutwardAcc ? netTotal : 0,
          entry_index: 1
        }
      ];
    }

    const rows: Array<{ ledger_id: string; ledger_name: string; debit: number; credit: number; entry_index: number }> = [
      {
        ledger_id: partyLedgerId,
        ledger_name: partyName,
        debit: isOutwardAcc ? netTotal : 0,
        credit: !isOutwardAcc ? netTotal : 0,
        entry_index: 0
      },
      {
        ledger_id: salesPurchaseLedgerId,
        ledger_name: spName,
        debit: !isOutwardAcc ? goodsAmount : 0,
        credit: isOutwardAcc ? goodsAmount : 0,
        entry_index: 1
      }
    ];

    if (appliedTax > 0 && taxLedger) {
      rows.push({
        ledger_id: taxLedger.id,
        ledger_name: taxLedger.name || 'Tax / VAT',
        debit: !isOutwardAcc ? appliedTax : 0,
        credit: isOutwardAcc ? appliedTax : 0,
        entry_index: rows.length
      });
    }

    if (appliedDisc > 0 && discountLedger) {
      rows.push({
        ledger_id: discountLedger.id,
        ledger_name: discountLedger.name || (isOutwardAcc ? 'Discount Allowed' : 'Discount Received'),
        debit: isOutwardAcc ? appliedDisc : 0,
        credit: !isOutwardAcc ? appliedDisc : 0,
        entry_index: rows.length
      });
    }

    return rows;
  };

  const handleSave = async () => {
    if (quotaLocked || isCompanyQuotaExceeded) {
      showNotification(
        language === 'bn' 
          ? 'কোটা লিমিট শেষ হয়ে গেছে! কোনো ভাওচার এন্ট্রি সম্পন্ন করা সম্ভব নয়।' 
          : 'Database quota limit exceeded! Cannot create or save vouchers.',
        'error'
      );
      window.dispatchEvent(new CustomEvent('erp_quota_exceeded_attempt', { detail: { path: 'vouchers' } }));
      return;
    }

    if (isEdit && (isInventory || isStockJournal) && inventoryLoadIssue && !inventoryLoadIssue.overrideAllowed) {
      showNotification(t('voucher.saveBlockedMissingInventory'), 'error');
      return;
    }

    if (!isBalanced() || !user?.companyId) return;
    setLoading(true);
    try {
      // Check subscription limits
      if (!isEdit && !isUnlimitedLimit('vouchers')) {
        const count = await erpService.getCollectionCount('vouchers', user.companyId);
        if (!checkLimit('vouchers', count)) {
          setLoading(false);
          return;
        }
      }

      if (exchangeRate !== 1) {
        if (!checkLimit('multiCurrency')) {
          setLoading(false);
          return;
        }
      }

      // Determine the primary "Party" or "Particulars" ledger name for reports
      let partyLedgerName = '';
      
      if (isInventory && !isPhysicalStock) {
        partyLedgerName = ledgers.find(l => l.id === partyLedgerId)?.name || '';
      } else if (vType === 'Payment' || vType === 'Receipt' || vType === 'Contra') {
        // For Receipt/Payment/Contra, we ALWAYS prioritize the ledgers selected in the rows 
        // (the "Particulars" table) as the primary report party.
        const rowEntries = accEntries.filter(e => e.ledger_id && e.amount > 0);
        
        if (rowEntries.length === 1) {
          partyLedgerName = ledgers.find(l => l.id === rowEntries[0].ledger_id)?.name || '';
        } else if (rowEntries.length > 1) {
          const names = rowEntries.map(e => ledgers.find(l => l.id === e.ledger_id)?.name).filter(Boolean);
          partyLedgerName = names.length > 0 ? names.join(', ') : 'Multiple Ledgers';
        } else {
          // Fallback only if no rows have ledgers yet
          partyLedgerName = vType;
        }
      } else if (vType === 'Journal') {
        const drEntries = accEntries.filter(e => e.type === 'Dr');
        const crEntries = accEntries.filter(e => e.type === 'Cr');
        if (drEntries.length === 1) {
          partyLedgerName = ledgers.find(l => l.id === drEntries[0].ledger_id)?.name || '';
        } else if (drEntries.length > 1) {
          const names = drEntries.map(e => ledgers.find(l => l.id === e.ledger_id)?.name).filter(Boolean);
          partyLedgerName = names.length > 0 ? names.join(', ') : 'Multiple Ledgers';
        } else {
          partyLedgerName = 'Journal';
        }
      }
      
      // If still empty, try legacy logic to find Debtors/Creditors if applicable
      if (!partyLedgerName) {
        const isDebtorOrCreditor = (l: any) => 
          ['Sundry Debtors', 'Sundry Creditors', 'Sundry Debtor', 'Sundry Creditor', 'Debtors', 'Creditors'].includes(l.group_name);

        const partyLedger = ledgers.find(l => 
          (l.id === partyLedgerId || l.id === bankCashLedgerId || accEntries.some(e => e.ledger_id === l.id)) &&
          isDebtorOrCreditor(l)
        );
        partyLedgerName = partyLedger?.name || '';
      }

      const itemNames = isInventory ? invEntries.map(i => items.find(item => item.id === i.item_id)?.name || i.item_name).filter(Boolean).join(', ') : (isStockJournal ? [...consumptionEntries, ...productionEntries].map(i => items.find(item => item.id === i.item_id)?.name || i.item_name).filter(Boolean).join(', ') : '');

      let saveAddressLedger = partyLedgerId ? ledgers.find(l => l.id === partyLedgerId) : undefined;
      if (!saveAddressLedger && isSingleEntry) {
        const activeAcc = accEntries.filter(e => e.ledger_id && Number(e.amount) > 0);
        if (activeAcc.length === 1) saveAddressLedger = ledgers.find(l => l.id === activeAcc[0].ledger_id);
      }
      const partyAddress = resolveLedgerStreetAddress(saveAddressLedger);

      const voucher: any = {
        v_no: refNo,
        v_type: vType,
        v_date: vDate,
        narration,
        particulars: partyLedgerName || vType,
        party_ledger_name: partyLedgerName,
        ledger_name: partyLedgerName,
        party_address: partyAddress,
        item_names: itemNames,
        total_amount: Number((Number(finalTotal) || 0).toFixed(2)),
        tax_amount: Number((Number(totalTaxAmount) || 0).toFixed(2)),
        discount_amount: Number((Number(globalDiscount) || 0).toFixed(2)),
        discount_type: globalDiscountType,
        currency,
        exchange_rate: exchangeRate,
        salesperson_id: salespersonId,
        serial_no: autoSerialNo,
        party_ledger_id: partyLedgerId,
        sales_purchase_ledger_id: salesPurchaseLedgerId,
        mill_warehouse_id: selectedMillWarehouseId || '',
        consignee_name: consigneeName.trim(),
        consignee_address: consigneeAddress.trim(),
        consignee_phone: consigneePhone.trim(),
        ...(isEdit && (isInventory || isStockJournal) && inventoryLoadIssue && !inventoryLoadIssue.overrideAllowed
          ? { __guardMissingInventoryWipe: true }
          : {})
      };

      if (showBankDetails && bankDetails) {
        // Ensure no undefined fields in bankDetails
        const cleanBankDetails = {
          transaction_type: bankDetails.transaction_type || 'Others',
          instrument_no: bankDetails.instrument_no || '',
          instrument_date: bankDetails.instrument_date || '',
          bank_name: bankDetails.bank_name || ''
        };
        voucher.bank_details = cleanBankDetails;
      }
      
      let finalAccEntries = [];
      if (isInventory && !isPhysicalStock) {
        finalAccEntries = buildInventoryAccEntries().map(({ ledger_name: _ignoredName, ...entry }) => entry);
      } else if (isPhysicalStock) {
        // Physical Stock usually doesn't have accounting entries
        finalAccEntries = [];
      } else if (isSingleEntry) {
        const roundedSingleTotal = Number((Number(totalSingleAmount) || 0).toFixed(2));
        const mainEntry = {
          ledger_id: bankCashLedgerId,
          debit: vType === 'Receipt' ? roundedSingleTotal : 0,
          credit: vType === 'Payment' ? roundedSingleTotal : 0,
          entry_index: accEntries.length
        };
        const subEntries = accEntries.filter(e => e.ledger_id && Number(e.amount) > 0).map((e, idx) => {
          const roundedAmt = Number((Number(e.amount) || 0).toFixed(2));
          return {
            ledger_id: e.ledger_id,
            debit: vType === 'Payment' ? roundedAmt : 0,
            credit: vType === 'Receipt' ? roundedAmt : 0,
            entry_index: idx
          };
        });
        finalAccEntries = [...subEntries, mainEntry];
      } else if (isJournal) {
        finalAccEntries = accEntries.filter(e => e.ledger_id && (Number(e.debit) > 0 || Number(e.credit) > 0)).map((e, idx) => ({
          ...e,
          debit: Number((Number(e.debit) || 0).toFixed(2)),
          credit: Number((Number(e.credit) || 0).toFixed(2)),
          entry_index: idx
        }));
      }

      const inventoryData = isInventory ? invEntries.filter(i => i.item_id || i.isLegacyRow || i.item_name).map(i => {
        const vTypeLower = vType.toLowerCase();
        const isOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'debit note'].includes(vTypeLower);
        const direction = isOutward ? 'Outward' : 'Inward';
        const { isLegacyRow: _ignoredLegacy, ...cleanRow } = i;
        const clampedDesc = String(i.description || '').trim().slice(0, stockItemDescMaxLength);
        return { 
          ...cleanRow, 
          description: clampedDesc,
          entry_type: direction,
          m_type: direction,
          movement_type: direction,
          ...( !isPhysicalStock && partyLedgerId ? { party_ledger_id: partyLedgerId } : {} ),
          ...( !isPhysicalStock && partyLedgerName ? { party_ledger_name: partyLedgerName } : {} ),
          item_name: items.find(item => item.id === i.item_id)?.name || i.item_name || ''
        };
      }) : (isStockJournal ? [...consumptionEntries.filter(i => i.item_id || i.isLegacyRow || i.item_name).map(e => ({ ...e, entry_type: 'Consumption' as const, m_type: 'Outward', movement_type: 'Outward' })), ...productionEntries.filter(i => i.item_id || i.isLegacyRow || i.item_name).map(e => ({ ...e, entry_type: 'Production' as const, m_type: 'Inward', movement_type: 'Inward' }))].map(({ isLegacyRow: _ignoredLegacy, ...i }) => ({
        ...i,
        item_name: items.find(item => item.id === i.item_id)?.name || i.item_name || ''
      })) : []);

      const syncMillWarehouseToLedger = async () => {
        const cName = consigneeName.trim();
        const cAddr = consigneeAddress.trim();
        const cPhone = consigneePhone.trim();
        if (
          settings.showVoucherShipTo === false ||
          isPhysicalStock ||
          isStockJournal ||
          !isInventory ||
          !partyLedgerId ||
          (!cName && !cAddr && !cPhone)
        ) {
          return;
        }
        const targetLedger = ledgers.find((l) => l.id === partyLedgerId);
        if (!targetLedger) return;
        const norm = (s: string) => String(s || '').trim().toLowerCase();
        const existingList: Array<{ id: string; name: string; location: string; phone: string }> =
          Array.isArray(targetLedger.mill_warehouses)
            ? targetLedger.mill_warehouses.map((mw: any, idx: number) => ({
                id: String(mw?.id || `mw_legacy_${idx}`),
                name: String(mw?.name || '').trim(),
                location: String(mw?.location || '').trim(),
                phone: String(mw?.phone || '').trim(),
              }))
            : [];
        const updatedList = [...existingList];
        let changed = false;
        let matchIdx = selectedMillWarehouseId
          ? updatedList.findIndex((m) => m.id === selectedMillWarehouseId)
          : -1;
        if (matchIdx === -1 && cName) {
          matchIdx = updatedList.findIndex((m) => norm(m.name) === norm(cName));
        }
        if (matchIdx === -1) {
          matchIdx = updatedList.findIndex(
            (m) =>
              norm(m.name) === norm(cName) &&
              norm(m.location) === norm(cAddr) &&
              norm(m.phone) === norm(cPhone)
          );
        }
        if (matchIdx >= 0) {
          const prev = updatedList[matchIdx];
          const nextEntry = {
            ...prev,
            name: cName || prev.name,
            location: cAddr || prev.location,
            phone: cPhone || prev.phone,
          };
          if (
            nextEntry.name !== prev.name ||
            nextEntry.location !== prev.location ||
            nextEntry.phone !== prev.phone
          ) {
            updatedList[matchIdx] = nextEntry;
            changed = true;
          }
        } else {
          updatedList.push({
            id: `mw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: cName,
            location: cAddr,
            phone: cPhone,
          });
          changed = true;
        }
        if (changed) {
          try {
            await erpService.updateLedger(partyLedgerId, { mill_warehouses: updatedList });
            setLedgers((prev) =>
              prev.map((l) =>
                l.id === partyLedgerId ? { ...l, mill_warehouses: updatedList } : l
              )
            );
          } catch (syncErr) {
            console.warn('Voucher saved, but failed to sync Mill / Warehouse to ledger:', syncErr);
          }
        }
      };

      if (isEdit) {
        await erpService.updateVoucher(
          id!, 
          voucher, 
          finalAccEntries, 
          inventoryData
        );
        await syncMillWarehouseToLedger();
        showNotification('Voucher updated successfully');
      } else {
        await erpService.createVoucher(
          user.companyId,
          user.uid,
          voucher, 
          finalAccEntries, 
          inventoryData
        );
        await syncMillWarehouseToLedger();
        if (sourceOrder?.id && vType === 'Sales') {
          try {
            await erpService.updateOrder(
              sourceOrder.id,
              { isConvertedToSalesVoucher: true },
              user.companyId
            );
          } catch (orderErr) {
            console.warn('Voucher saved, but failed to mark source order converted:', orderErr);
          }
          setSourceOrder(null);
        }
        showNotification(notifications.voucherSaved);
        if (!isEdit) {
          // Reset all fields for new entry
          const resetIsOutward = ['sales', 'delivery note', 'rejection out', 'purchase return', 'material out', 'debit note'].includes(vType.toLowerCase());
          setNarration('');
          setPartyLedgerId('');
          setSelectedMillWarehouseId('');
          setConsigneeName('');
          setConsigneeAddress('');
          setConsigneePhone('');
          setBankCashLedgerId('');
          setAccEntries([{ ledger_id: '', debit: 0, credit: 0, amount: 0, type: vType === 'Payment' || vType === 'Receipt' ? (vType === 'Payment' ? 'Dr' : 'Cr') : 'Dr' }]);
          setInvEntries([{ item_id: '', godown_id: '', qty: 0, free_qty: 0, rate: 0, amount: 0, disc_percent: 0, tax_percent: 0, unit: '', batch_no: '', expiry_date: '', entry_type: resetIsOutward ? 'Outward' : 'Inward' }]);
          setConsumptionEntries([{ item_id: '', godown_id: '', godown_name: '', qty: 0, rate: 0, amount: 0, unit: 'pcs', entry_type: 'Consumption' }]);
          setProductionEntries([{ item_id: '', godown_id: '', godown_name: '', qty: 0, rate: 0, amount: 0, unit: 'pcs', entry_type: 'Production' }]);
          setGlobalDiscount(0);
          setSalespersonId('');
          setRefNo(''); 
          // Refresh serial number
          const nextSerial = await erpService.getNextAutoSerialNo(user.companyId, vType, false);
          setAutoSerialNo(nextSerial);
        }
      }
      if (isEdit) {
        navigate(-1);
      }
    } catch (err: any) {
      console.error('Error saving voucher:', err);
      const isOverwriteBlocked = String(err?.message || '').includes('INVENTORY_OVERWRITE_BLOCKED');
      const isQuota = erpService.isQuotaError(err) || quotaLocked || isCompanyQuotaExceeded || localStorage.getItem('company_quota_exceeded') === 'true';
      if (isOverwriteBlocked) {
        setInventoryLoadIssue((prev) => (prev ? { ...prev, overrideAllowed: false } : prev));
        showNotification(t('voucher.saveBlockedMissingInventory'), 'error');
      } else if (isQuota) {
        showNotification(
          language === 'bn' 
            ? 'কোটা সীমা শেষ হয়ে গেছে! ভাওচার এন্ট্রি সম্পন্ন করা সম্ভব হয়নি।' 
            : 'Database quota exceeded! Voucher could not be saved.',
          'error'
        );
        window.dispatchEvent(new CustomEvent('erp_quota_exceeded_attempt', { detail: { path: 'vouchers', error: err } }));
      } else {
        showNotification(language === 'bn' ? 'ভাওচার সেভ করা ব্যর্থ হয়েছে' : 'Failed to save voucher', 'error');
      }

      // Log to technical logs
      errorService.logError({
        message: `Voucher Save Failed: ${err.message || 'Unknown Error'}`,
        stack: err.stack,
        componentName: 'VoucherEntry',
        severity: 'error',
        companyId: user?.companyId,
        metadata: {
          vType,
          vNo: refNo,
          isEdit,
          voucherData: {
            v_type: vType,
            total: finalTotal,
            party: partyLedgerId
          }
        }
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!user?.companyId) return;
    console.log('Deleting voucher with ID:', id);
    setLoading(true);
    try {
      if (!id) throw new Error('No voucher ID found');
      await erpService.deleteVoucher(id);
      showNotification('Voucher deleted successfully');
      navigate('/reports/daybook');
    } catch (err) {
      console.error('Error deleting voucher:', err);
      showNotification('Failed to delete voucher');
    } finally {
      setLoading(false);
    }
  };

  const getVoucherExportLookups = (): VoucherExportLookups => ({
    ledgers,
    items,
    godowns,
    units,
    users,
  });

  const buildVoucherExportPayload = () => {
    const trimmedRef = String(refNo || '').trim();
    const partyLedger: any = partyLedgerId
      ? ledgers.find((l: any) => l.id === partyLedgerId)
      : undefined;
    const bankCashLedgerName = bankCashLedgerId
      ? ledgers.find((l: any) => l.id === bankCashLedgerId)?.name || ''
      : '';
    const salesPurchaseLedgerName = salesPurchaseLedgerId
      ? ledgers.find((l: any) => l.id === salesPurchaseLedgerId)?.name || ''
      : '';
    const salespersonObj: any = salespersonId
      ? users.find((u: any) => u.uid === salespersonId || u.id === salespersonId)
      : undefined;
    const salespersonName =
      salespersonObj?.displayName || salespersonObj?.name || salespersonObj?.email || '';

    const canReuseEditParty = Boolean(
      isEdit &&
      editSourceVoucher &&
      (!partyLedgerId || partyLedgerId === editSourceVoucher.party_ledger_id)
    );

    let partyLedgerName = '';
    if (isInventory && !isPhysicalStock) {
      partyLedgerName =
        partyLedger?.name ||
        (canReuseEditParty ? (editSourceVoucher?.party_ledger_name || editSourceVoucher?.party_name || '') : '');
    } else if (isSingleEntry) {
      const names = accEntries
        .filter((e: any) => e.ledger_id && Number(e.amount) > 0)
        .map((e: any) => ledgers.find((l: any) => l.id === e.ledger_id)?.name)
        .filter(Boolean);
      partyLedgerName = names.join(', ');
    } else if (isJournal) {
      const names = accEntries
        .filter((e: any) => e.ledger_id && Number(e.debit) > 0)
        .map((e: any) => ledgers.find((l: any) => l.id === e.ledger_id)?.name)
        .filter(Boolean);
      partyLedgerName = names.join(', ');
    }

    let addressSourceLedger: any = partyLedger;
    if (!addressSourceLedger && isSingleEntry) {
      const activeRows = accEntries.filter((e: any) => e.ledger_id && Number(e.amount) > 0);
      if (activeRows.length === 1) {
        addressSourceLedger = ledgers.find((l: any) => l.id === activeRows[0].ledger_id);
      }
    }
    const partyAddress =
      resolveLedgerStreetAddress(addressSourceLedger) ||
      (canReuseEditParty ? String(editSourceVoucher?.party_address || '').trim() : '');
    const partyPhone =
      addressSourceLedger?.primary_mobile ||
      addressSourceLedger?.contact_phone ||
      addressSourceLedger?.phone ||
      (canReuseEditParty ? (editSourceVoucher?.party_phone || '') : '');
    const partyEmail =
      addressSourceLedger?.email ||
      addressSourceLedger?.contact_email ||
      (canReuseEditParty ? (editSourceVoucher?.party_email || '') : '');
    const partyVatNo =
      addressSourceLedger?.vat_no ||
      (canReuseEditParty ? (editSourceVoucher?.party_vat_no || '') : '');
    const partyContactName =
      addressSourceLedger?.contact_name ||
      (canReuseEditParty ? (editSourceVoucher?.party_contact_name || '') : '');

    let entries: Array<{ ledger_id?: string; ledger_name: string; debit: number; credit: number; narration?: string }> = [];
    if (isInventory && !isPhysicalStock) {
      entries = buildInventoryAccEntries().map((e: any) => ({
        ledger_id: e.ledger_id,
        ledger_name: e.ledger_name || ledgers.find((l: any) => l.id === e.ledger_id)?.name || 'Unknown',
        debit: Number(e.debit) || 0,
        credit: Number(e.credit) || 0,
        narration: e.narration || '',
      }));
    } else if (isPhysicalStock || isStockJournal) {
      entries = [];
    } else if (isSingleEntry) {
      const subEntries = accEntries
        .filter((e: any) => e.ledger_id && Number(e.amount) > 0)
        .map((e: any) => ({
          ledger_id: e.ledger_id,
          ledger_name: ledgers.find((l: any) => l.id === e.ledger_id)?.name || 'Unknown',
          debit: vType === 'Payment' ? Number(e.amount) || 0 : 0,
          credit: vType === 'Receipt' ? Number(e.amount) || 0 : 0,
          narration: e.narration || '',
        }));
      const mainEntry = bankCashLedgerId
        ? [
            {
              ledger_id: bankCashLedgerId,
              ledger_name: bankCashLedgerName || 'Unknown',
              debit: vType === 'Receipt' ? Number(totalSingleAmount) || 0 : 0,
              credit: vType === 'Payment' ? Number(totalSingleAmount) || 0 : 0,
            },
          ]
        : [];
      entries = [...subEntries, ...mainEntry];
    } else {
      entries = accEntries
        .filter((e: any) => e.ledger_id && (Number(e.debit) > 0 || Number(e.credit) > 0))
        .map((e: any) => ({
          ledger_id: e.ledger_id,
          ledger_name: ledgers.find((l: any) => l.id === e.ledger_id)?.name || 'Unknown',
          debit: Number(e.debit) || 0,
          credit: Number(e.credit) || 0,
          narration: e.narration || '',
        }));
    }

    const mapInventoryRow = (i: any, entryTypeOverride?: string) => {
      const matchedItem: any = items.find((item: any) => item.id === i.item_id);
      const matchedGodown: any = i.godown_id
        ? godowns.find((g: any) => g.id === i.godown_id)
        : undefined;
      const matchedUnit: any = matchedItem?.unit_id
        ? units.find((u: any) => u.id === matchedItem.unit_id)
        : undefined;
      return {
        item_id: i.item_id,
        item_name: matchedItem?.name || i.item_name || 'Unknown Item',
        godown_id: i.godown_id || '',
        godown_name: i.godown_name || matchedGodown?.name || '',
        qty: Number(i.qty) || 0,
        free_qty: Number(i.free_qty) || 0,
        rate: Number(i.rate) || 0,
        disc_percent: Number(i.disc_percent) || 0,
        tax_percent: Number(i.tax_percent) || 0,
        amount: Number(i.amount) || 0,
        unit: i.unit || matchedItem?.unit_name || matchedUnit?.short_name || matchedUnit?.name || '',
        batch_no: i.batch_no || i.lot_no || '',
        mfg_date: i.mfg_date || i.mfg_dt || i.manufacturing_date || '',
        expiry_date: i.expiry_date || '',
        part_no: i.part_no || matchedItem?.part_no || '',
        description: String(i.description || '').trim().slice(0, stockItemDescMaxLength),
        entry_type: entryTypeOverride || i.entry_type,
      };
    };

    const inventory = isInventory
      ? invEntries
          .filter((i: any) => i.item_id || i.isLegacyRow || i.item_name)
          .map((i: any) => mapInventoryRow(i))
      : isStockJournal
        ? [
            ...consumptionEntries
              .filter((i: any) => i.item_id || i.isLegacyRow || i.item_name)
              .map((i: any) => mapInventoryRow(i, 'Consumption')),
            ...productionEntries
              .filter((i: any) => i.item_id || i.isLegacyRow || i.item_name)
              .map((i: any) => mapInventoryRow(i, 'Production')),
          ]
        : [];

    return {
      id: id || undefined,
      v_no: trimmedRef,
      reference_no: trimmedRef,
      ref_no: trimmedRef,
      serial_no: autoSerialNo || '',
      v_date: vDate,
      v_type: vType,
      party_ledger_id: partyLedgerId || undefined,
      party_ledger_name: partyLedgerName,
      party_address: partyAddress,
      party_phone: partyPhone,
      party_email: partyEmail,
      party_vat_no: partyVatNo,
      party_contact_name: partyContactName,
      sales_purchase_ledger_id: salesPurchaseLedgerId || undefined,
      sales_purchase_ledger_name: salesPurchaseLedgerName,
      bank_cash_ledger_id: bankCashLedgerId || undefined,
      bank_cash_ledger_name: bankCashLedgerName,
      bank_details: showBankDetails && bankDetails ? bankDetails : undefined,
      salesperson_id: salespersonId || undefined,
      salesperson_name: salespersonName,
      discount_amount: Number(globalDiscount) || 0,
      discount_type: globalDiscountType,
      tax_amount: Number(totalTaxAmount) || 0,
      currency,
      exchange_rate: exchangeRate,
      narration,
      total_amount: finalTotal,
      ...(isEdit && editSourceVoucher
        ? {
            buyer_order_no: editSourceVoucher.buyer_order_no || undefined,
            order_no: editSourceVoucher.order_no || undefined,
            supplier_invoice_no: editSourceVoucher.supplier_invoice_no || undefined,
            payment_terms: editSourceVoucher.payment_terms || undefined,
            reference_date: editSourceVoucher.reference_date || undefined,
            declaration: editSourceVoucher.declaration || undefined,
          }
        : {}),
      mill_warehouse_id: selectedMillWarehouseId || undefined,
      consignee_name: consigneeName.trim() || undefined,
      consignee_address: consigneeAddress.trim() || undefined,
      consignee_phone: consigneePhone.trim() || undefined,
      entries,
      inventory,
    };
  };

  const handlePrint = () => {
    try {
      printVoucher(buildVoucherExportPayload(), settings, company, getVoucherExportLookups());
    } catch (err) {
      console.error('Error printing voucher:', err);
      showNotification(t('ctxMenu.printFailed'), 'error');
    }
  };

  const handleDownloadPDF = async () => {
    try {
      const trimmedRef = String(refNo || '').trim();
      const serialStr = autoSerialNo ? String(autoSerialNo) : '';
      const safeFileId = (trimmedRef || serialStr || 'Draft').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Draft';
      await printVoucherToPDF(
        buildVoucherExportPayload(),
        settings,
        company,
        getVoucherExportLookups(),
        `Voucher_${safeFileId}.pdf`
      );
    } catch (err) {
      console.error('Error generating voucher PDF:', err);
      showNotification(t('ctxMenu.pdfFailed'), 'error');
    }
  };

  const handleShare = (platform: 'whatsapp' | 'email') => {
    const payload = buildVoucherExportPayload();
    if (platform === 'whatsapp') {
      pdfService.shareViaWhatsApp(payload, settings, company);
      showNotification(t('ctxMenu.whatsappOpening'), 'success');
    } else {
      pdfService.shareViaEmail(payload, settings, company);
      showNotification(t('ctxMenu.emailOpening'), 'success');
    }
    setShowShareMenu(false);
  };

  if (initialLoading) {
    return <SkeletonLoader type="form" pageKey="vouchers" />;
  }

  return (
    <>
      {isWorkbench ? (
        <VoucherWorkbench
          vType={vType}
          setVType={handleVoucherTypeChange}
          vDate={vDate}
          setVDate={setVDate}
          refNo={refNo}
          setRefNo={setRefNo}
          refNoInputRef={refNoInputRef}
          autoSerialNo={autoSerialNo}
          isRefreshingSerial={isRefreshingSerial}
          fetchSerial={fetchSerial}
          currency={currency}
          setCurrency={setCurrency}
          exchangeRate={exchangeRate}
          setExchangeRate={setExchangeRate}
          baseCurrencySymbol={baseCurrencySymbol}
          partyLedgerId={partyLedgerId}
          setPartyLedgerId={setPartyLedgerId}
          salesPurchaseLedgerId={salesPurchaseLedgerId}
          setSalesPurchaseLedgerId={setSalesPurchaseLedgerId}
          bankCashLedgerId={bankCashLedgerId}
          setBankCashLedgerId={setBankCashLedgerId}
          salespersonId={salespersonId}
          setSalespersonId={setSalespersonId}
          selectedMillWarehouseId={selectedMillWarehouseId}
          setSelectedMillWarehouseId={setSelectedMillWarehouseId}
          consigneeName={consigneeName}
          setConsigneeName={setConsigneeName}
          consigneeAddress={consigneeAddress}
          setConsigneeAddress={setConsigneeAddress}
          consigneePhone={consigneePhone}
          setConsigneePhone={setConsigneePhone}
          shipToLabel={settings.printShipToLabel === 'Delivery to' ? 'Delivery to' : 'Ship to'}
          showShipTo={settings.showVoucherShipTo !== false}
          ledgers={ledgers}
          items={items}
          godowns={godowns}
          units={units}
          users={users}
          balances={balances}
          itemStocks={itemStocks}
          invEntries={invEntries}
          setInvEntries={setInvEntries}
          consumptionEntries={consumptionEntries}
          setConsumptionEntries={setConsumptionEntries}
          productionEntries={productionEntries}
          setProductionEntries={setProductionEntries}
          accEntries={accEntries}
          setAccEntries={setAccEntries}
          bankDetails={bankDetails}
          setBankDetails={setBankDetails}
          barcodeInput={barcodeInput}
          setBarcodeInput={setBarcodeInput}
          handleBarcodeScan={handleBarcodeScan}
          narration={narration}
          setNarration={setNarration}
          globalDiscount={globalDiscount}
          setGlobalDiscount={setGlobalDiscount}
          globalDiscountType={globalDiscountType}
          setGlobalDiscountType={setGlobalDiscountType}
          finalTotal={finalTotal}
          totalTaxAmount={totalTaxAmount}
          totalInvAmount={totalInvAmount}
          totalSingleAmount={totalSingleAmount}
          totalDebit={totalDebit}
          totalCredit={totalCredit}
          isEdit={isEdit}
          loading={loading}
          quotaLocked={quotaLocked}
          isInventoryEnabled={isInventoryEnabled}
          isGodownEnabled={isGodownEnabled}
          isTaxEnabled={isTaxEnabled}
          isMultiCurrencyEnabled={isMultiCurrencyEnabled}
          isBatchEnabled={isBatchEnabled}
          isExpiryEnabled={isExpiryEnabled}
          isBarcodeEnabled={isBarcodeEnabled}
          showFreeQty={showFreeQty}
          showDiscPercent={showDiscPercent}
          showTaxPercent={showTaxPercent}
          showCurrency={showCurrency}
          showExRate={showExRate}
          showSalesperson={showSalesperson}
          showBalanceOption={settings.voucherShowBalance !== false}
          showQuantityOption={settings.voucherShowQuantity !== false}
          showBalancedBadge={settings.voucherShowBalancedBadge !== false}
          provideStockItemDesc={provideStockItemDesc === true}
          stockItemDescMaxLength={stockItemDescMaxLength}
          fieldSize={fieldSize}
          isFieldCompact={isFieldCompact}
          isLayout2={isLayout2}
          voucherHeaderCompact={voucherHeaderCompact}
          voucherTableCompact={voucherTableCompact}
          isPhysicalStock={isPhysicalStock}
          isInventory={isInventory}
          isStockJournal={isStockJournal}
          isSingleEntry={isSingleEntry}
          isJournal={isJournal}
          showBankDetails={showBankDetails}
          showShareMenu={showShareMenu}
          setShowShareMenu={setShowShareMenu}
          focusedItemId={focusedItemId}
          setFocusedItemId={setFocusedItemId}
          itemStats={itemStats}
          bankTxTypeRef={bankTxTypeRef}
          bankInstNoRef={bankInstNoRef}
          bankInstDateRef={bankInstDateRef}
          bankNameRef={bankNameRef}
          narrationRef={narrationRef}
          openQuickLedger={openQuickLedger}
          openQuickItem={(rowIdx) => {
            setPendingRowIdx(rowIdx);
            setIsQuickItemOpen(true);
          }}
          setIsVoucherSettingsOpen={setIsVoucherSettingsOpen}
          setIsClearModalOpen={setIsClearModalOpen}
          handleSave={handleSave}
          handleDelete={() => setIsDeleteModalOpen(true)}
          handlePrint={handlePrint}
          handleDownloadPDF={handleDownloadPDF}
          handleShare={handleShare}
          isBalanced={isBalanced}
          getValidationError={getValidationError}
          isCashOrBankLedger={isCashOrBankLedger}
          formatBalance={formatBalance}
          calculateRowAmount={calculateRowAmount}
          fetchItemStock={fetchItemStock}
          checkLimit={checkLimit}
          showNotification={showNotification}
          t={t}
          language={language}
          inventoryLoadIssue={inventoryLoadIssue}
          isReloadingVoucherItems={isReloadingVoucherItems}
          onReloadVoucherItems={handleReloadVoucherItems}
          onAllowOverwriteMissingItems={handleAllowOverwriteMissingItems}
        />
      ) : (
    <div
      ref={classicWorkspaceRef}
      onKeyDown={(e) => containVoucherTab(e, classicWorkspaceRef.current)}
      className={cn(
        "bg-background flex flex-col transition-colors",
        isLayout2 ? "h-[calc(100vh-6.5rem)] lg:h-[calc(100vh-4.5rem)] overflow-hidden" : "min-h-full"
      )}
    >
      <div className="bg-card flex flex-col flex-1 min-h-0">
        {/* Voucher Header Section */}
        <div className={cn(
          "border-b border-border bg-card/95 backdrop-blur-md shrink-0 sticky top-0 z-40 shadow-[var(--shadow-surface)]",
          isLayout2 
            ? "p-2 lg:p-3 space-y-2"
            : (voucherHeaderCompact ? "p-2.5 lg:p-3.5 space-y-3" : "p-3 lg:p-5 space-y-3.5 lg:space-y-4")
        )}>
          {/* Quota Exceeded Inline Alert Banner */}
          {quotaLocked && (
            <div className="bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-rose-600 dark:text-rose-300 text-xs font-semibold">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>
                  {language === 'bn' 
                    ? 'কোটা লিমিট শেষ হয়ে গেছে! কোনো ভাওচার এন্ট্রি বা সংরক্ষণ করা সম্ভব নয়।' 
                    : 'Database quota limit exceeded! Voucher creation and editing are disabled.'}
                </span>
              </div>
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('erp_quota_exceeded_attempt', { detail: { path: 'vouchers' } }))}
                className="text-[10px] uppercase font-bold tracking-wider px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer shrink-0 shadow-xs"
              >
                {language === 'bn' ? 'বিস্তারিত' : 'Details'}
              </button>
            </div>
          )}

          {/* Row 0: Voucher Type (Mobile only at top) */}
          <div className="lg:hidden grid grid-cols-1 gap-2">
            <div className="space-y-1 col-span-1">
              <div className="flex justify-between items-center">
                <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('common.voucherType')}</label>
                <button 
                  type="button"
                  onClick={() => setIsVoucherSettingsOpen(true)}
                  className="text-[10px] text-primary hover:underline font-semibold uppercase"
                >
                  {t('nav.settings')}
                </button>
              </div>
              <select
                value={vType}
                onChange={e => handleVoucherTypeChange(e.target.value)}
                tabIndex={10}
                className={cn(
                  "w-full bg-background border border-border rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 font-bold uppercase",
                  getVoucherColor(vType)
                )}
              >
                {['Sales', 'Purchase', 'Payment', 'Receipt', 'Contra', 'Journal', 'Physical Stock', 'Stock Journal']
                  .filter(type => isInventoryEnabled || (type !== 'Sales' && type !== 'Purchase' && type !== 'Physical Stock' && type !== 'Stock Journal'))
                  .map(type => (
                    <option key={type} value={type}>{type}</option>
                  ))}
              </select>
            </div>
          </div>

          {/* Row 1: Reference No., Date, Currency, Ex. Rate, Voucher Type (Desktop) */}
          <div className={cn("grid grid-cols-2 lg:grid-cols-5 gap-2 lg:gap-6", isLayout2 && "gap-1.5 lg:gap-3")}>
            <div className={cn("space-y-1", !isLayout2 && "lg:space-y-2")}>
              <div className="flex justify-between items-center h-4 mb-0.5">
                <label className={textLabelClass}>{t('common.referenceNo')}</label>
              </div>
              <input 
                ref={refNoInputRef}
                type="text" 
                value={refNo || ''}
                onChange={e => setRefNo(e.target.value)}
                placeholder="e.g. REF-001"
                tabIndex={1}
                autoFocus
                className={inputPaddingClass} 
              />
            </div>
            <div className={cn("space-y-1", !isLayout2 && "lg:space-y-2")}>
              <div className="flex justify-between items-center h-4 mb-0.5">
                <label className={textLabelClass}>{t('common.date')}</label>
              </div>
              <DateInput 
                value={vDate || ''}
                onChange={setVDate}
                tabIndex={2}
                className="w-full"
                compact={isFieldCompact}
                fieldSize={fieldSize}
              />
            </div>

            {isMultiCurrencyEnabled ? (
              <>
                <div className={cn("space-y-1 transition-opacity", !isLayout2 && "lg:space-y-2", !showCurrency && "opacity-40 pointer-events-none")}>
                  <div className="flex items-center justify-between h-4 mb-0.5">
                    <label className={textLabelClass}>{t('common.currency')}</label>
                  </div>
                  <select
                    value={currency}
                    disabled={!showCurrency}
                    onChange={e => {
                      if (e.target.value !== baseCurrencySymbol) {
                        if (!checkLimit('multiCurrency')) return;
                      }
                      setCurrency(e.target.value);
                    }}
                    tabIndex={showCurrency ? 3 : -1}
                    className={inputPaddingClass}
                  >
                    <option value="BDT">BDT (৳)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="INR">INR (₹)</option>
                  </select>
                </div>
                <div className={cn("space-y-1 transition-opacity", !isLayout2 && "lg:space-y-2", !showExRate && "opacity-40 pointer-events-none")}>
                  <div className="flex items-center justify-between gap-1.5 h-4 mb-0.5">
                    <label className={textLabelClass}>{t('common.exchangeRate')}</label>
                    <div className="group relative flex items-center">
                      <AlertCircle className="w-3 h-3 text-gray-400 cursor-help" />
                      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 p-2 bg-foreground text-background text-[8px] uppercase tracking-widest rounded hidden group-hover:block z-50">
                        {t('common.exchangeRateDesc')}
                      </div>
                    </div>
                  </div>
                  <input
                    type="number"
                    step="0.0001"
                    value={exchangeRate}
                    disabled={!showExRate}
                    onChange={e => {
                      const val = Number(e.target.value);
                      if (val !== 1) {
                        if (!checkLimit('multiCurrency')) return;
                      }
                      setExchangeRate(val);
                    }}
                    onFocus={e => e.target.value === '0' && e.target.select()}
                    tabIndex={showExRate ? 4 : -1}
                    className={inputPaddingClass}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="hidden lg:block col-span-1 text-xs"></div>
                <div className="hidden lg:block col-span-1 text-xs"></div>
              </>
            )}

            {/* Voucher Type for Desktop (Row 1, Col 5) */}
            <div className={cn("hidden lg:block space-y-1", !isLayout2 && "lg:space-y-2")}>
              <div className="flex justify-between items-center h-4 mb-0.5">
                <label className={textLabelClass}>{t('common.voucherType')}</label>
                <button 
                  onClick={() => setIsVoucherSettingsOpen(true)}
                  className="text-[9px] text-primary hover:underline font-bold uppercase leading-none"
                >
                  {t('nav.settings')}
                </button>
              </div>
              <select
                value={vType}
                onChange={e => handleVoucherTypeChange(e.target.value)}
                tabIndex={5}
                className={cn(
                  inputPaddingClass,
                  "font-bold uppercase",
                  getVoucherColor(vType)
                )}
              >
                {['Sales', 'Purchase', 'Payment', 'Receipt', 'Contra', 'Journal', 'Physical Stock', 'Stock Journal']
                  .filter(type => isInventoryEnabled || (type !== 'Sales' && type !== 'Purchase' && type !== 'Physical Stock' && type !== 'Stock Journal'))
                  .map(type => (
                    <option key={type} value={type}>{type}</option>
                  ))}
              </select>
            </div>
          </div>

            {/* Row 2: Party A/c Name, Sales Ledger, Salesperson/Received by/Provided by */}
            {!isPhysicalStock && !isStockJournal && (
              <div className={cn("grid grid-cols-2 lg:grid-cols-5 gap-2 lg:gap-6", isLayout2 && "gap-1.5 lg:gap-3")}>
                {/* Slot 1: Party A/c Name or Account (Bank/Cash) */}
                {(isInventory || isJournal) ? (
                  <div className={cn("space-y-1 col-span-2 lg:col-span-3", !isLayout2 && "lg:space-y-2")}>
                    <div className="flex justify-between items-center h-4 mb-0.5">
                      <label className={textLabelClass}>{t('common.partyName')}</label>
                      <button 
                        type="button" 
                        onClick={() => openQuickLedger('Sundry', 'party')}
                        className="text-[10px] text-muted-foreground hover:text-primary flex items-center gap-1 leading-none cursor-pointer"
                      >
                        <PlusCircle className="w-2.5 h-2.5" /> {t('common.quick')}
                      </button>
                    </div>
                    <SearchableSelect
                      options={ledgers}
                      value={partyLedgerId}
                      onChange={setPartyLedgerId}
                      placeholder={t('voucher.selectParty')}
                      onQuickCreate={() => openQuickLedger('Sundry', 'party')}
                      tabIndex={6}
                      compact={isFieldCompact}
                      fieldSize={fieldSize}
                    />
                    {partyLedgerId && balances[partyLedgerId] !== undefined && (
                      <p className="text-[10px] text-muted-foreground uppercase mt-1 whitespace-nowrap tabular-nums">
                        {t('common.currentBalance')}: <span className="font-bold text-foreground">{formatBalance(balances[partyLedgerId])}</span>
                      </p>
                    )}
                  </div>
                ) : isSingleEntry ? (
                  <div className={cn("space-y-1 col-span-2 lg:col-span-3", !isLayout2 && "lg:space-y-2")}>
                    <div className="flex justify-between items-center h-4 mb-0.5">
                      <label className={textLabelClass}>{t('common.account')}</label>
                      <button 
                        type="button" 
                        onClick={() => openQuickLedger('Bank', 'account')}
                        className="text-[10px] text-muted-foreground hover:text-primary flex items-center gap-1 leading-none cursor-pointer"
                      >
                        <PlusCircle className="w-2.5 h-2.5" /> {t('common.quick')}
                      </button>
                    </div>
                    <SearchableSelect
                      options={ledgers.filter(l => isCashOrBankLedger(l) || l.id === bankCashLedgerId)}
                      value={bankCashLedgerId}
                      onChange={setBankCashLedgerId}
                      placeholder={t('voucher.selectAccount')}
                      onQuickCreate={() => openQuickLedger('Bank', 'account')}
                      tabIndex={6}
                      compact={isFieldCompact}
                      fieldSize={fieldSize}
                    />
                    {bankCashLedgerId && balances[bankCashLedgerId] !== undefined && (
                      <p className="text-[10px] text-muted-foreground uppercase mt-1 whitespace-nowrap tabular-nums">
                        {t('common.currentBalance')}: <span className="font-bold text-foreground">{formatBalance(balances[bankCashLedgerId])}</span>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="hidden lg:block lg:col-span-3"></div>
                )}
    
                {/* Slot 2: Sales/Purchase Ledger */}
                {isInventory ? (
                  <div className={cn("space-y-1 col-span-1 lg:col-span-1", !isLayout2 && "lg:space-y-2")}>
                    <div className="flex justify-between items-center h-4 mb-0.5">
                      <label className={textLabelClass}>
                        {vType === 'Sales' ? t('common.salesLedger') : t('common.purchaseLedger')}
                      </label>
                      <button 
                        type="button" 
                        onClick={() => openQuickLedger(vType, 'sales')}
                        className="text-[10px] text-muted-foreground hover:text-primary flex items-center gap-1 leading-none cursor-pointer"
                      >
                        <PlusCircle className="w-2.5 h-2.5" /> {t('common.quick')}
                      </button>
                    </div>
                    <SearchableSelect
                      options={ledgers.filter(l => {
                        if (salesPurchaseLedgerId && l.id === salesPurchaseLedgerId) return true;
                        const gName = String(l.group_name || l.ledger_groups?.name || '').toLowerCase().trim();
                        const vTypeLower = vType.toLowerCase();
                        const isSalesFamily = ['sales', 'delivery note', 'sales return', 'credit note'].includes(vTypeLower);
                        const isPurchaseFamily = ['purchase', 'receipt note', 'purchase return', 'debit note'].includes(vTypeLower);
                        return gName.includes(vTypeLower) || 
                               (isSalesFamily && (gName.includes('sales') || l.group_id === 'g_sales' || l.name?.toLowerCase().includes('sales'))) ||
                               (isPurchaseFamily && (gName.includes('purchase') || l.group_id === 'g_purchase' || l.name?.toLowerCase().includes('purchase')));
                      })}
                      value={salesPurchaseLedgerId}
                      onChange={setSalesPurchaseLedgerId}
                      placeholder={vType === 'Sales' ? t('common.salesLedger') : t('common.purchaseLedger')}
                      onQuickCreate={() => openQuickLedger(vType, 'sales')}
                      tabIndex={7}
                      compact={isFieldCompact}
                      fieldSize={fieldSize}
                    />
                    {salesPurchaseLedgerId && balances[salesPurchaseLedgerId] !== undefined && (
                      <p className="text-[10px] text-muted-foreground uppercase mt-1 whitespace-nowrap tabular-nums">
                        {t('common.currentBalance')}: <span className="font-bold text-foreground">{formatBalance(balances[salesPurchaseLedgerId])}</span>
                      </p>
                    )}
                  </div>
                ) : (vType !== 'Payment' && vType !== 'Receipt') ? (
                  <div className="hidden lg:block lg:col-span-1"></div>
                ) : null}
    
                {/* Slot 3: Salesperson / Received by / Provided by */}
                {(vType === 'Sales' || vType === 'Purchase' || vType === 'Payment' || vType === 'Receipt') ? (
                  <div className={cn(
                    "space-y-1 col-span-1", 
                    (vType === 'Payment' || vType === 'Receipt') ? "lg:col-span-2" : "lg:col-span-1",
                    !isLayout2 && "lg:space-y-2",
                    !showSalesperson && "opacity-40 pointer-events-none"
                  )}>
                    <div className="flex justify-between items-center h-4 mb-0.5">
                      <label className={textLabelClass}>
                        {vType === 'Sales' ? t('common.salesperson') : (vType === 'Payment' ? t('common.providedBy') : t('common.receivedBy'))}
                      </label>
                    </div>
                    <select
                      value={salespersonId}
                      onChange={e => setSalespersonId(e.target.value)}
                      tabIndex={8}
                      className={inputPaddingClass}
                    >
                      <option value="">{t('common.select')} {vType === 'Sales' ? t('common.salesperson') : (vType === 'Payment' ? t('common.providedBy') : t('common.receivedBy'))}...</option>
                      {users.map(u => (
                        <option key={u.uid} value={u.uid}>{u.displayName || u.email}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="hidden lg:block lg:col-span-1"></div>
                )}
              </div>
            )}

            {/* Classic Mill / Warehouse & Ship to / Delivery to Strip */}
            {settings.showVoucherShipTo !== false && !isPhysicalStock && !isStockJournal && isInventory && partyLedgerId && (() => {
              const activeParty = ledgers.find((l) => l.id === partyLedgerId);
              const partyMills: Array<{ id: string; name: string; location: string; phone: string }> =
                Array.isArray(activeParty?.mill_warehouses) ? activeParty.mill_warehouses : [];
              const classicShipToLabel = settings.printShipToLabel === 'Delivery to' ? 'Delivery to' : 'Ship to';
              return (
                <div className="pt-2 border-t border-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-end">
                  {partyMills.length > 0 && (
                    <div className="space-y-1 lg:col-span-3">
                      <label className={textLabelClass}>
                        {language === 'bn' ? 'মিল / ওয়্যারহাউস' : 'Mill / Warehouse'}
                      </label>
                      <select
                        value={selectedMillWarehouseId}
                        onChange={(e) => {
                          const mwId = e.target.value;
                          setSelectedMillWarehouseId(mwId);
                          if (!mwId) {
                            setConsigneeName('');
                            setConsigneeAddress('');
                            setConsigneePhone('');
                            return;
                          }
                          const found = partyMills.find((m) => String(m.id) === mwId);
                          if (found) {
                            setConsigneeName(found.name || '');
                            setConsigneeAddress(found.location || '');
                            setConsigneePhone(found.phone || '');
                          }
                        }}
                        tabIndex={9}
                        className={inputPaddingClass}
                      >
                        <option value="">{language === 'bn' ? '— নির্বাচন করুন —' : '— Select Mill / Warehouse —'}</option>
                        {partyMills.map((mw, idx) => (
                          <option key={mw.id || idx} value={mw.id || `mw_${idx}`}>
                            {mw.name || mw.location || `Mill ${idx + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className={cn('space-y-1', partyMills.length > 0 ? 'lg:col-span-3' : 'lg:col-span-4')}>
                    <label className={textLabelClass}>{classicShipToLabel} — {language === 'bn' ? 'নাম' : 'Name'}</label>
                    <input
                      type="text"
                      list={partyMills.length > 0 ? 'classic-mill-warehouse-list' : undefined}
                      value={consigneeName}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setConsigneeName(nextVal);
                        const trimmedLower = nextVal.trim().toLowerCase();
                        if (!trimmedLower) {
                          if (!consigneeAddress && !consigneePhone) setSelectedMillWarehouseId('');
                          return;
                        }
                        const matched = partyMills.find(
                          (m) => String(m.name || '').trim().toLowerCase() === trimmedLower
                        );
                        if (matched) {
                          setSelectedMillWarehouseId(matched.id || '');
                          setConsigneeAddress(matched.location || '');
                          setConsigneePhone(matched.phone || '');
                        }
                      }}
                      placeholder="Mill / Warehouse Name"
                      tabIndex={10}
                      className={inputPaddingClass}
                    />
                    {partyMills.length > 0 && (
                      <datalist id="classic-mill-warehouse-list">
                        {partyMills.map((mw, idx) =>
                          mw.name ? <option key={mw.id || idx} value={mw.name} /> : null
                        )}
                      </datalist>
                    )}
                  </div>
                  <div className={cn('space-y-1', partyMills.length > 0 ? 'lg:col-span-3' : 'lg:col-span-4')}>
                    <label className={textLabelClass}>{language === 'bn' ? 'লোকেশন' : 'Location'}</label>
                    <input
                      type="text"
                      value={consigneeAddress}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setConsigneeAddress(nextVal);
                        if (!nextVal.trim() && !consigneeName.trim() && !consigneePhone.trim()) {
                          setSelectedMillWarehouseId('');
                        }
                      }}
                      placeholder="Location"
                      tabIndex={11}
                      className={inputPaddingClass}
                    />
                  </div>
                  <div className={cn('space-y-1', partyMills.length > 0 ? 'lg:col-span-3' : 'lg:col-span-4')}>
                    <label className={textLabelClass}>{language === 'bn' ? 'ফোন (নামসহ)' : 'Phone (Contact)'}</label>
                    <input
                      type="text"
                      value={consigneePhone}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setConsigneePhone(nextVal);
                        if (!nextVal.trim() && !consigneeName.trim() && !consigneeAddress.trim()) {
                          setSelectedMillWarehouseId('');
                        }
                      }}
                      placeholder="017xxxxxxxx (Name)"
                      tabIndex={12}
                      className={inputPaddingClass}
                    />
                  </div>
                </div>
              );
            })()}
        </div>

        {/* Main Entry Table */}
        <div className={cn("flex-1 overflow-y-auto no-scrollbar overflow-x-auto border-b border-border", voucherTableCompact && "p-0.5")}>
          {(isInventory || isStockJournal) && inventoryLoadIssue && (
            <div
              className={cn(
                "m-3 rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs",
                inventoryLoadIssue.reason === 'query_failed' && !inventoryLoadIssue.overrideAllowed
                  ? "bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300"
                  : "bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-300"
              )}
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5 min-w-0">
                  <div className="font-bold">
                    {inventoryLoadIssue.reason === 'query_failed'
                      ? t('voucher.inventoryLoadFailedTitle')
                      : t('voucher.missingInventoryTitle')}
                  </div>
                  <p className="text-[11px] opacity-90 leading-snug">{t('voucher.inventoryRecoveryDesc')}</p>
                  {inventoryLoadIssue.itemNamesHint && (
                    <p className="text-[11px] font-medium truncate">
                      {t('voucher.savedItemsHint')}: {inventoryLoadIssue.itemNamesHint}
                    </p>
                  )}
                  {inventoryLoadIssue.errorMessage && (
                    <p className="text-[10px] font-mono opacity-80 truncate">{inventoryLoadIssue.errorMessage}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isReloadingVoucherItems}
                  onClick={handleReloadVoucherItems}
                  className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={cn("w-3.5 h-3.5", isReloadingVoucherItems && "animate-spin")} />
                  {isReloadingVoucherItems ? t('voucher.reloadingItems') : t('voucher.reloadItems')}
                </button>
                {!inventoryLoadIssue.overrideAllowed ? (
                  <button
                    type="button"
                    onClick={handleAllowOverwriteMissingItems}
                    className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-background/80 hover:bg-background text-foreground text-[11px] font-semibold cursor-pointer"
                  >
                    {t('voucher.allowReplaceItems')}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-2.5 py-1 rounded-lg">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t('voucher.replaceUnlockedBadge')}
                  </span>
                )}
              </div>
            </div>
          )}
          {isStockJournal ? (
            <div className="flex flex-col lg:flex-row divide-y lg:divide-y-0 lg:divide-x divide-border min-h-[400px]">
              {/* Source (Consumption) */}
              <div className="flex-1 p-2 lg:p-4 space-y-4">
                <div className="flex items-center gap-2 border-b border-border pb-2">
                  <div className="w-1 h-3 bg-rose-500 rounded-full" />
                  <h4 className="text-[10px] font-bold uppercase tracking-widest text-rose-500">Source (Consumption)</h4>
                </div>
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-foreground/5 text-gray-500 uppercase text-[8px]">
                    <tr>
                      <th className={cn("border-b border-border tracking-wider text-left min-w-[15ch]", tableHeaderPaddingClass)}>{t('common.itemName')}</th>
                      <th className={cn("border-b border-border tracking-wider text-left w-[25ch]", tableHeaderPaddingClass)}>{t('common.godown')}</th>
                      <th className={cn("border-b border-border tracking-wider text-right w-16", tableHeaderPaddingClass)}>{t('production.qty')}</th>
                      <th className={cn("border-b border-border tracking-wider text-right w-20", tableHeaderPaddingClass)}>{t('common.rate')}</th>
                      <th className={cn("border-b border-border tracking-wider text-right w-20", tableHeaderPaddingClass)}>{t('common.amount')}</th>
                      <th className={cn("border-b border-border w-8", tableHeaderPaddingClass)}></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {consumptionEntries.map((e, idx) => (
                      <tr key={idx} className="group hover:bg-muted/80 transition-colors">
                        <td className={tablePaddingClass}>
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
                                  const next = [...consumptionEntries];
                                  const item = items.find((i) => i.id === val);
                                  next[idx].item_id = val;
                                  next[idx].item_name = item?.name || '';
                                  next[idx].isLegacyRow = false;
                                  setConsumptionEntries(next);
                                }} 
                                tabIndex={100 + idx * 10}
                                compact={isFieldCompact || voucherTableCompact}
                                fieldSize={fieldSize}
                              />
                            );
                          })()}
                        </td>
                        <td className={tablePaddingClass}>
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
                                  const next = [...consumptionEntries];
                                  const g = godowns.find((gd) => gd.id === val);
                                  next[idx].godown_id = val;
                                  next[idx].godown_name = g?.name || '';
                                  setConsumptionEntries(next);
                                }} 
                                tabIndex={101 + idx * 10}
                                compact={isFieldCompact || voucherTableCompact}
                                fieldSize={fieldSize}
                              />
                            );
                          })()}
                        </td>
                        <td className={cn("w-20", tablePaddingClass)}>
                          <input type="number" className={cn(tableInputPaddingClass, "text-right")} value={e.qty || ''} onChange={val => {
                            const next = [...consumptionEntries];
                            next[idx].qty = Number(val.target.value);
                            next[idx].amount = next[idx].qty * (next[idx].rate || 0);
                            setConsumptionEntries(next);
                          }} tabIndex={102 + idx * 10} />
                        </td>
                        <td className={cn("w-24", tablePaddingClass)}>
                          <input type="number" className={cn(tableInputPaddingClass, "text-right")} value={e.rate || ''} onChange={val => {
                            const next = [...consumptionEntries];
                            next[idx].rate = Number(val.target.value);
                            next[idx].amount = (next[idx].qty || 0) * next[idx].rate;
                            setConsumptionEntries(next);
                          }} tabIndex={103 + idx * 10} />
                        </td>
                        <td className={cn("w-24", tablePaddingClass)}>
                          <input type="number" className={cn(tableInputPaddingClass, "text-right")} value={e.amount || ''} onFocus={e => e.target.value === '0' && e.target.select()} onChange={val => {
                            const next = [...consumptionEntries];
                            const newAmount = Number(val.target.value);
                            next[idx].amount = newAmount;
                            if (next[idx].qty > 0) {
                              next[idx].rate = newAmount / next[idx].qty;
                            }
                            setConsumptionEntries(next);
                          }} tabIndex={104 + idx * 10} />
                        </td>
                        <td className={cn("text-center", tablePaddingClass)}>
                          <button onClick={() => setConsumptionEntries(consumptionEntries.filter((_, i) => i !== idx))}><Trash2 className="w-3 h-3 text-rose-500/50 group-hover:text-rose-500" /></button>
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-border/50">
                      <td colSpan={6} className={isLayout2 ? "p-1" : "p-2"}>
                        <button onClick={() => setConsumptionEntries([...consumptionEntries, { item_id: '', godown_id: '', qty: 0, rate: 0, amount: 0, unit: 'pcs', entry_type: 'Consumption' }])} className="text-[8px] font-bold text-rose-500 uppercase tracking-widest flex items-center gap-1 hover:underline">
                          <PlusCircle className="w-2 h-2" /> Add Item
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Destination (Production) */}
              <div className="flex-1 p-2 lg:p-4 space-y-4">
                <div className="flex items-center gap-2 border-b border-border pb-2">
                  <div className="w-1 h-3 bg-emerald-500 rounded-full" />
                  <h4 className="text-[10px] font-bold uppercase tracking-widest text-emerald-500">Destination (Production)</h4>
                </div>
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-foreground/5 text-gray-500 uppercase text-[8px]">
                    <tr>
                      <th className={cn("border-b border-border tracking-wider text-left min-w-[15ch]", tableHeaderPaddingClass)}>Item Name</th>
                      <th className={cn("border-b border-border tracking-wider text-left w-[25ch]", tableHeaderPaddingClass)}>Godown</th>
                      <th className={cn("border-b border-border tracking-wider text-right w-16", tableHeaderPaddingClass)}>Qty</th>
                      <th className={cn("border-b border-border tracking-wider text-right w-20", tableHeaderPaddingClass)}>Rate</th>
                      <th className={cn("border-b border-border tracking-wider text-right w-20", tableHeaderPaddingClass)}>Amount</th>
                      <th className={cn("border-b border-border w-8", tableHeaderPaddingClass)}></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {productionEntries.map((e, idx) => (
                      <tr key={idx} className="group hover:bg-muted/80 transition-colors">
                        <td className={tablePaddingClass}>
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
                                  const next = [...productionEntries];
                                  const item = items.find((i) => i.id === val);
                                  next[idx].item_id = val;
                                  next[idx].item_name = item?.name || '';
                                  next[idx].isLegacyRow = false;
                                  setProductionEntries(next);
                                }} 
                                tabIndex={500 + idx * 10}
                                compact={isFieldCompact || voucherTableCompact}
                                fieldSize={fieldSize}
                              />
                            );
                          })()}
                        </td>
                        <td className={tablePaddingClass}>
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
                                  const next = [...productionEntries];
                                  const g = godowns.find((gd) => gd.id === val);
                                  next[idx].godown_id = val;
                                  next[idx].godown_name = g?.name || '';
                                  setProductionEntries(next);
                                }} 
                                tabIndex={501 + idx * 10}
                                compact={isFieldCompact || voucherTableCompact}
                                fieldSize={fieldSize}
                              />
                            );
                          })()}
                        </td>
                        <td className={cn("w-20", tablePaddingClass)}>
                          <input type="number" className={cn(tableInputPaddingClass, "text-right")} value={e.qty || ''} onChange={val => {
                            const next = [...productionEntries];
                            next[idx].qty = Number(val.target.value);
                            next[idx].amount = next[idx].qty * (next[idx].rate || 0);
                            setProductionEntries(next);
                          }} tabIndex={502 + idx * 10} />
                        </td>
                        <td className={cn("w-24", tablePaddingClass)}>
                          <input type="number" className={cn(tableInputPaddingClass, "text-right")} value={e.rate || ''} onChange={val => {
                            const next = [...productionEntries];
                            next[idx].rate = Number(val.target.value);
                            next[idx].amount = (next[idx].qty || 0) * next[idx].rate;
                            setProductionEntries(next);
                          }} tabIndex={503 + idx * 10} />
                        </td>
                        <td className={cn("w-24", tablePaddingClass)}>
                          <input type="number" className={cn(tableInputPaddingClass, "text-right")} value={e.amount || ''} onFocus={e => e.target.value === '0' && e.target.select()} onChange={val => {
                            const next = [...productionEntries];
                            const newAmount = Number(val.target.value);
                            next[idx].amount = newAmount;
                            if (next[idx].qty > 0) {
                              next[idx].rate = newAmount / next[idx].qty;
                            }
                            setProductionEntries(next);
                          }} tabIndex={504 + idx * 10} />
                        </td>
                        <td className={cn("text-center", tablePaddingClass)}>
                          <button onClick={() => setProductionEntries(productionEntries.filter((_, i) => i !== idx))}><Trash2 className="w-3 h-3 text-emerald-500/50 group-hover:text-emerald-500" /></button>
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-border/50">
                      <td colSpan={6} className={isLayout2 ? "p-1" : "p-2"}>
                        <button onClick={() => setProductionEntries([...productionEntries, { item_id: '', godown_id: '', qty: 0, rate: 0, amount: 0, unit: 'pcs', entry_type: 'Production' }])} className="text-[8px] font-bold text-emerald-500 uppercase tracking-widest flex items-center gap-1 hover:underline">
                          <PlusCircle className="w-2 h-2" /> Add Item
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : isInventory ? (
            <div className="min-w-full">
              {/* Desktop Table Header */}
              <table className="w-full text-left text-xs border-collapse hidden lg:table min-w-[920px]">
                <thead className={cn("bg-muted/60 text-muted-foreground uppercase sticky top-0 z-10 backdrop-blur-sm", isLayout2 ? "text-[9px]" : "text-[10px]")}>
                  <tr>
                    <th className={cn("border-b border-border min-w-[16ch] align-middle", tableHeaderPaddingClass)}>
                      <div className="flex justify-between items-center">
                        <span>{t('common.itemName')}</span>
                        <button 
                          type="button" 
                          onClick={() => {
                            setPendingRowIdx(invEntries.length - 1);
                            setIsQuickItemOpen(true);
                          }}
                          className="text-[10px] text-primary hover:underline font-semibold uppercase flex items-center gap-1 cursor-pointer"
                        >
                          <PlusCircle className="w-2.5 h-2.5" /> {t('common.quick')}
                        </button>
                      </div>
                    </th>
                    <th className={cn("border-b border-border w-[40ch] align-middle", tableHeaderPaddingClass)}>{t('common.godown')}</th>
                    {isBatchEnabled && !isPhysicalStock && (
                      <th className={cn("border-b border-border text-left w-32 align-middle", tableHeaderPaddingClass)}>{t('common.batch')}</th>
                    )}
                    {isExpiryEnabled && !isPhysicalStock && (
                      <th className={cn("border-b border-border text-left w-32 align-middle", tableHeaderPaddingClass)}>{t('common.expiry')}</th>
                    )}
                    <th className={cn("border-b border-border text-right w-32 align-middle", tableHeaderPaddingClass)}>{t('common.quantity')}</th>
                    {showFreeQty && !isPhysicalStock && (
                      <th className={cn("border-b border-border text-right w-32 align-middle", tableHeaderPaddingClass)}>{t('common.free')}</th>
                    )}
                    {!isPhysicalStock && (
                      <>
                        <th className={cn("border-b border-border text-right w-40 align-middle", tableHeaderPaddingClass)}>{t('common.rate')}</th>
                        <th className={cn("border-b border-border text-center w-24 align-middle", tableHeaderPaddingClass)}>{t('common.per')}</th>
                        {showDiscPercent && (
                          <th className={cn("border-b border-border text-right w-32 align-middle", tableHeaderPaddingClass)}>{t('common.discPercent')}</th>
                        )}
                        {isTaxEnabled && showTaxPercent && (
                          <th className={cn("border-b border-border text-right w-32 align-middle", tableHeaderPaddingClass)}>{t('common.taxPercent')}</th>
                        )}
                        <th className={cn("border-b border-border text-right w-32 align-middle", tableHeaderPaddingClass)}>{t('common.amount')}</th>
                      </>
                    )}
                    <th className={cn("border-b border-border w-10 align-middle", tableHeaderPaddingClass)}></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {invEntries.map((entry, idx) => (
                    <tr key={idx} data-valign="top" className="group hover:bg-muted/40 focus-within:bg-primary/[0.03] transition-colors align-top">
                      <td data-valign="top" className={cn("min-w-[16ch]", tableTopPaddingClass)}>
                        <div className="flex flex-col gap-1 items-start w-full">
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
                                  const item = items.find(i => i.id === val);
                                  const unitFromMaster = units.find(u => u.id === item?.unit_id)?.name;
                                  next[idx].item_id = val;
                                  next[idx].item_name = item?.name || '';
                                  next[idx].isLegacyRow = false;
                                  next[idx].unit = item?.unit_name || unitFromMaster || 'pcs';
                                  setInvEntries(next);
                                  fetchItemStock(val, entry.godown_id);
                                  setFocusedItemId(val);
                                }}
                                onFocus={() => setFocusedItemId(entry.item_id)}
                                placeholder={t('voucher.selectItem')}
                                onQuickCreate={() => {
                                  setPendingRowIdx(idx);
                                  setIsQuickItemOpen(true);
                                }}
                                tabIndex={9 + idx * 10}
                                compact={isFieldCompact || voucherTableCompact}
                                fieldSize={fieldSize}
                              />
                            );
                          })()}
                          {entry.item_id && itemStocks[`${entry.item_id}-${entry.godown_id}`] !== undefined && (
                            <div className="pt-0.5 space-y-0.5 w-full">
                              <p className={cn("text-muted-foreground uppercase leading-tight tabular-nums", tableSubTextClass)}>
                                {t('item.currentStock')}: <span className="font-bold text-foreground tabular-nums">{formatQuantity(itemStocks[`${entry.item_id}-${entry.godown_id}`], entry.unit)} {entry.unit}</span>
                              </p>
                              {(() => {
                                const stock = Number(itemStocks[`${entry.item_id}-${entry.godown_id}`] || 0);
                                const selectedItem = items.find(i => i.id === entry.item_id);
                                const threshold = Number(selectedItem?.low_stock_threshold ?? selectedItem?.reorder_level ?? 0);
                                const isOut = stock <= 0;
                                const isLow = threshold > 0 && stock <= threshold;
                                const isExceeding = (vType === 'Sales' || vType === 'Delivery Note' || vType === 'Material Out') && entry.qty > stock;

                                if (isExceeding) {
                                  return (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-rose-600 bg-rose-500/10 px-1.5 py-0.5 rounded tabular-nums">
                                      <AlertTriangle className="w-2.5 h-2.5 shrink-0" /> Exceeds stock ({formatQuantity(stock, entry.unit)} avail)
                                    </span>
                                  );
                                }
                                if (isOut) {
                                  return (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-rose-600 bg-rose-500/10 px-1.5 py-0.5 rounded">
                                      <AlertTriangle className="w-2.5 h-2.5 shrink-0" /> Out of Stock (0 remaining)
                                    </span>
                                  );
                                }
                                if (isLow) {
                                  return (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-600 bg-amber-500/10 px-1.5 py-0.5 rounded tabular-nums">
                                      <AlertTriangle className="w-2.5 h-2.5 shrink-0" /> Low Stock Warning (Min: {formatQuantity(threshold, entry.unit)})
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                            </div>
                          )}
                          {provideStockItemDesc && (
                            <div className="flex items-center gap-1.5 w-full pt-0.5">
                              <input
                                type="text"
                                maxLength={stockItemDescMaxLength}
                                tabIndex={9 + idx * 10}
                                value={entry.description || ''}
                                onChange={(e) => {
                                  const next = [...invEntries];
                                  next[idx].description = e.target.value.slice(0, stockItemDescMaxLength);
                                  setInvEntries(next);
                                }}
                                placeholder={t('voucher.itemDescPlaceholder')}
                                className={cn(tableInputPaddingClass, 'h-7 text-[11px] font-normal')}
                              />
                              {(entry.description || '').length > 0 && (
                                <span className="text-[9px] text-muted-foreground tabular-nums shrink-0">
                                  {(entry.description || '').length}/{stockItemDescMaxLength}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                      <td data-valign="top" className={cn("w-[30ch] lg:w-[40ch]", tableTopPaddingClass)}>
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
                              tabIndex={10 + idx * 10}
                              compact={isFieldCompact || voucherTableCompact}
                              fieldSize={fieldSize}
                            />
                          );
                        })()}
                      </td>
                      {isBatchEnabled && !isPhysicalStock && (
                        <td data-valign="top" className={cn("w-32", tableTopPaddingClass)}>
                          <input 
                            type="text" 
                            className={cn(tableInputPaddingClass, tableControlHeightClass)}
                            placeholder={t('common.batch')}
                            value={entry.batch_no || ''} 
                            onChange={e => {
                              const next = [...invEntries];
                              next[idx].batch_no = e.target.value;
                              setInvEntries(next);
                            }} 
                          />
                        </td>
                      )}
                      {isExpiryEnabled && !isPhysicalStock && (
                        <td data-valign="top" className={cn("w-32", tableTopPaddingClass)}>
                          <DateInput 
                            value={entry.expiry_date || ''} 
                            onChange={val => {
                              const next = [...invEntries];
                              next[idx].expiry_date = val;
                              setInvEntries(next);
                            }} 
                            className="w-full"
                            compact={isFieldCompact || voucherTableCompact}
                            fieldSize={fieldSize}
                          />
                        </td>
                      )}
                      <td data-valign="top" className={cn("w-32", tableTopPaddingClass)}>
                        <div className={cn("flex items-center justify-end", tableControlHeightClass)}>
                          <input 
                            type="number" 
                            tabIndex={11 + idx * 10}
                            className={cn("bg-transparent border-none text-foreground outline-none w-full h-full text-right tabular-nums", tableTextClass)} 
                            value={entry.qty ?? ''} 
                            onFocus={e => e.target.value === '0' && e.target.select()}
                            onChange={e => {
                              const next = [...invEntries];
                              const val = Number(e.target.value);
                              next[idx].qty = val;
                              
                              // Auto-calculate free quantity based on scheme
                              const item = items.find(i => i.id === entry.item_id);
                              if (item && item.scheme_qty && item.scheme_free_qty && val >= item.scheme_qty) {
                                const multiplier = Math.floor(val / item.scheme_qty);
                                next[idx].free_qty = multiplier * item.scheme_free_qty;
                              }

                              next[idx].amount = calculateRowAmount(next[idx].qty, next[idx].rate, next[idx].disc_percent, next[idx].tax_percent);
                              setInvEntries(next);
                            }} 
                          />
                        </div>
                      </td>
                      {showFreeQty && !isPhysicalStock && (
                        <td data-valign="top" className={cn("w-32", tableTopPaddingClass)}>
                          <div className={cn("flex items-center justify-end", tableControlHeightClass)}>
                            <input 
                              type="number" 
                              tabIndex={12 + idx * 10}
                              className={cn("bg-transparent border-none text-foreground outline-none w-full h-full text-right text-emerald-500 font-bold tabular-nums", tableTextClass)} 
                              value={entry.free_qty ?? ''} 
                              onFocus={e => e.target.value === '0' && e.target.select()}
                              onChange={e => {
                                const next = [...invEntries];
                                next[idx].free_qty = Number(e.target.value);
                                setInvEntries(next);
                              }} 
                            />
                          </div>
                        </td>
                      )}
                      {!isPhysicalStock && (
                        <>
                          <td data-valign="top" className={cn("w-40", tableTopPaddingClass)}>
                            <div className={cn("flex items-center justify-end", tableControlHeightClass)}>
                              <input 
                                type="number" 
                                tabIndex={13 + idx * 10}
                                className={cn("bg-transparent border-none text-foreground outline-none w-full h-full text-right tabular-nums", tableTextClass)} 
                                value={entry.rate ?? ''} 
                                onFocus={e => e.target.value === '0' && e.target.select()}
                                onChange={e => {
                                  const next = [...invEntries];
                                  next[idx].rate = Number(e.target.value);
                                  next[idx].amount = calculateRowAmount(next[idx].qty, next[idx].rate, next[idx].disc_percent, next[idx].tax_percent);
                                  setInvEntries(next);
                                }} 
                              />
                            </div>
                          </td>
                          <td data-valign="top" className={cn("text-center text-muted-foreground uppercase w-24", tableTopPaddingClass)}>
                            <div className={cn("flex items-center justify-center", tableControlHeightClass)}>
                              <span 
                                tabIndex={14 + idx * 10}
                                className={cn("outline-none focus:ring-1 focus:ring-foreground/20 px-1 rounded", tableTextClass)}
                              >
                                {entry.unit}
                              </span>
                            </div>
                          </td>
                          {showDiscPercent && (
                            <td data-valign="top" className={cn("w-32", tableTopPaddingClass)}>
                              <div className={cn("flex items-center justify-end", tableControlHeightClass)}>
                                <input 
                                  type="number" 
                                  tabIndex={15 + idx * 10}
                                  className={cn("bg-transparent border-none text-foreground outline-none w-full h-full text-right tabular-nums", tableTextClass)} 
                                  value={entry.disc_percent ?? ''} 
                                  onFocus={e => e.target.value === '0' && e.target.select()}
                                  onChange={e => {
                                    const next = [...invEntries];
                                    next[idx].disc_percent = Number(e.target.value);
                                    next[idx].amount = calculateRowAmount(next[idx].qty, next[idx].rate, next[idx].disc_percent, next[idx].tax_percent);
                                    setInvEntries(next);
                                  }} 
                                />
                              </div>
                            </td>
                          )}
                          {isTaxEnabled && showTaxPercent && (
                            <td data-valign="top" className={cn("w-32", tableTopPaddingClass)}>
                              <input 
                                type="number" 
                                tabIndex={16 + idx * 10}
                                className={cn(tableInputPaddingClass, tableControlHeightClass, "text-right tabular-nums")} 
                                value={entry.tax_percent ?? ''} 
                                onFocus={e => e.target.value === '0' && e.target.select()}
                                onChange={e => {
                                  const next = [...invEntries];
                                  next[idx].tax_percent = Number(e.target.value);
                                  next[idx].amount = calculateRowAmount(next[idx].qty, next[idx].rate, next[idx].disc_percent, next[idx].tax_percent);
                                  setInvEntries(next);
                                }} 
                              />
                            </td>
                          )}
                          <td data-valign="top" className={cn("text-right text-foreground font-bold w-32", tableTopPaddingClass)}>
                            <div className={cn("flex items-center justify-end", tableControlHeightClass)}>
                              <input 
                                type="number"
                                tabIndex={17 + idx * 10}
                                className={cn("bg-transparent border-none text-foreground outline-none w-full h-full text-right font-bold tabular-nums", tableTextClass)} 
                                value={entry.amount || ''}
                                onFocus={e => e.target.value === '0' && e.target.select()}
                                onChange={e => {
                                  const next = [...invEntries];
                                  const newAmount = Number(e.target.value);
                                  next[idx].amount = newAmount;
                                  
                                  if (next[idx].qty > 0) {
                                    const taxFactor = 1 + (next[idx].tax_percent / 100);
                                    const discFactor = 1 - (next[idx].disc_percent / 100);
                                    next[idx].rate = newAmount / (taxFactor * discFactor * next[idx].qty);
                                  }
                                  setInvEntries(next);
                                }}
                              />
                            </div>
                          </td>
                        </>
                      )}
                      <td data-valign="top" className={cn("text-center", tableTopPaddingClass)}>
                        <div className={cn("flex items-center justify-center", tableControlHeightClass)}>
                          <button
                            type="button"
                            onClick={() => setInvEntries(invEntries.filter((_, i) => i !== idx))}
                            className="inline-flex items-center justify-center p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title={t('common.deleteItem')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {/* ADD ITEM Button Row */}
                  <tr className="border-t border-border/50">
                    <td colSpan={15} className={tablePaddingClass}>
                      <div className="flex justify-end">
                        <button 
                          type="button"
                          onClick={() => setInvEntries([...invEntries, { item_id: '', godown_id: '', qty: 0, free_qty: 0, rate: 0, disc_percent: 0, tax_percent: 0, amount: 0, unit: 'pcs', batch_no: '', expiry_date: '', description: '', entry_type: vType.toLowerCase() === 'sales' || vType.toLowerCase() === 'physical stock' ? 'Outward' : 'Inward' }])}
                          tabIndex={500}
                          className={cn(
                            "text-white text-[10px] font-bold uppercase tracking-wider rounded-lg transition-all flex items-center gap-2 shadow-xs cursor-pointer",
                            isLayout2 ? "px-3 py-1.5 text-[9px]" : "px-4 py-2 text-[10px]",
                            getVoucherBgColor(vType),
                            getVoucherHoverBgColor(vType)
                          )}
                        >
                          <PlusCircle className="w-3.5 h-3.5" /> {t('common.addItem')}
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Mobile Stacked View */}
              <div className="lg:hidden divide-y divide-border">
                {invEntries.map((entry, idx) => (
                  <div key={idx} className="p-4 space-y-3 bg-card relative group">
                    <button 
                      onClick={() => setInvEntries(invEntries.filter((_, i) => i !== idx))}
                      className="absolute top-2 right-4 p-1 text-rose-500 flex items-center gap-1 hover:bg-rose-500/10 rounded transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span className="text-[8px] font-bold uppercase tracking-widest">{t('common.deleteItem')}</span>
                    </button>

                    <div className="space-y-1">
                      <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.nameOfItem')}</label>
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
                              const item = items.find(i => i.id === val);
                              const unitFromMaster = units.find(u => u.id === item?.unit_id)?.name;
                              next[idx].item_id = val;
                              next[idx].item_name = item?.name || '';
                              next[idx].isLegacyRow = false;
                              next[idx].unit = item?.unit_name || unitFromMaster || 'pcs';
                              setInvEntries(next);
                              fetchItemStock(val, entry.godown_id);
                              setFocusedItemId(val);
                            }}
                            onFocus={() => setFocusedItemId(entry.item_id)}
                            placeholder={t('voucher.selectItem')}
                            onQuickCreate={() => {
                              setPendingRowIdx(idx);
                              setIsQuickItemOpen(true);
                            }}
                            compact={isFieldCompact}
                            fieldSize={fieldSize}
                          />
                        );
                      })()}
                      {entry.item_id && itemStocks[`${entry.item_id}-${entry.godown_id}`] !== undefined && (
                        <div className="mt-1 space-y-0.5">
                          <p className="text-[8px] text-gray-500 uppercase">
                            {t('item.currentStock')}: <span className="font-bold text-foreground">{formatQuantity(itemStocks[`${entry.item_id}-${entry.godown_id}`], entry.unit)} {entry.unit}</span>
                          </p>
                          {(() => {
                            const stock = Number(itemStocks[`${entry.item_id}-${entry.godown_id}`] || 0);
                            const selectedItem = items.find(i => i.id === entry.item_id);
                            const threshold = Number(selectedItem?.low_stock_threshold ?? selectedItem?.reorder_level ?? 0);
                            const isOut = stock <= 0;
                            const isLow = threshold > 0 && stock <= threshold;
                            const isExceeding = (vType === 'Sales' || vType === 'Delivery Note' || vType === 'Material Out') && entry.qty > stock;

                            if (isExceeding) {
                              return (
                                <span className="inline-flex items-center gap-1 text-[8px] font-bold text-rose-600 bg-rose-500/10 px-1 py-0.5 rounded">
                                  <AlertTriangle className="w-2.5 h-2.5 shrink-0" /> Exceeds stock ({formatQuantity(stock, entry.unit)} avail)
                                </span>
                              );
                            }
                            if (isOut) {
                              return (
                                <span className="inline-flex items-center gap-1 text-[8px] font-bold text-rose-600 bg-rose-500/10 px-1 py-0.5 rounded">
                                  <AlertTriangle className="w-2.5 h-2.5 shrink-0" /> Out of Stock (0 remaining)
                                </span>
                              );
                            }
                            if (isLow) {
                              return (
                                <span className="inline-flex items-center gap-1 text-[8px] font-bold text-amber-600 bg-amber-500/10 px-1 py-0.5 rounded">
                                  <AlertTriangle className="w-2.5 h-2.5 shrink-0" /> Low Stock (Min: {formatQuantity(threshold, entry.unit)})
                                </span>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      )}
                      {provideStockItemDesc && (
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={stockItemDescMaxLength}
                            value={entry.description || ''}
                            onChange={(e) => {
                              const next = [...invEntries];
                              next[idx].description = e.target.value.slice(0, stockItemDescMaxLength);
                              setInvEntries(next);
                            }}
                            placeholder={t('voucher.itemDescPlaceholder')}
                            className="w-full bg-background border border-border rounded-md px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/70 outline-none focus:border-primary"
                          />
                          {(entry.description || '').length > 0 && (
                            <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                              {(entry.description || '').length}/{stockItemDescMaxLength}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-start gap-3">
                      <div className="flex-1 min-w-[140px] space-y-1">
                        <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.godown')}</label>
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
                              compact={isFieldCompact}
                              fieldSize={fieldSize}
                            />
                          );
                        })()}
                      </div>
                      <div className="flex-1 min-w-[100px] space-y-1">
                        <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.quantity')}</label>
                        <input 
                          type="number" 
                          className="w-full bg-background border border-border text-foreground p-1.5 text-xs outline-none focus:border-foreground" 
                          value={entry.qty ?? ''} 
                          onFocus={e => e.target.value === '0' && e.target.select()}
                          onChange={e => {
                            const next = [...invEntries];
                            const val = Number(e.target.value);
                            next[idx].qty = val;
                            const item = items.find(i => i.id === entry.item_id);
                            if (item && item.scheme_qty && item.scheme_free_qty && val >= item.scheme_qty) {
                              const multiplier = Math.floor(val / item.scheme_qty);
                              next[idx].free_qty = multiplier * item.scheme_free_qty;
                            }
                            next[idx].amount = calculateRowAmount(next[idx].qty, next[idx].rate, next[idx].disc_percent, next[idx].tax_percent);
                            setInvEntries(next);
                          }} 
                        />
                      </div>

                      {showFreeQty && (
                        <div className="flex-1 min-w-[80px] space-y-1">
                          <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.free')}</label>
                          <input 
                            type="number" 
                            className="w-full bg-background border border-border text-emerald-500 font-bold p-1.5 text-xs outline-none focus:border-foreground" 
                            value={entry.free_qty ?? ''} 
                            onFocus={e => e.target.value === '0' && e.target.select()}
                            onChange={e => {
                              const next = [...invEntries];
                              next[idx].free_qty = Number(e.target.value);
                              setInvEntries(next);
                            }} 
                          />
                        </div>
                      )}
                      
                      <div className="flex-1 min-w-[100px] space-y-1">
                        <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.rate')}</label>
                        <input 
                          type="number" 
                          className="w-full bg-background border border-border text-foreground p-1.5 text-xs outline-none focus:border-foreground" 
                          value={entry.rate ?? ''} 
                          onFocus={e => e.target.value === '0' && e.target.select()}
                          onChange={e => {
                            const next = [...invEntries];
                            next[idx].rate = Number(e.target.value);
                            next[idx].amount = calculateRowAmount(next[idx].qty, next[idx].rate, next[idx].disc_percent, next[idx].tax_percent);
                            setInvEntries(next);
                          }} 
                        />
                      </div>

                      <div className="flex-1 min-w-[120px] space-y-1">
                        <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.per')}</label>
                        <div className="w-full bg-background border border-border text-gray-500 p-1.5 text-xs uppercase text-center font-bold">
                          {entry.unit}
                        </div>
                      </div>

                      {showDiscPercent && (
                        <div className="flex-1 min-w-[80px] space-y-1">
                          <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.discPercent')}</label>
                          <input 
                            type="number" 
                            className="w-full bg-background border border-border text-foreground p-1.5 text-xs outline-none focus:border-foreground" 
                            value={entry.disc_percent ?? ''} 
                            onFocus={e => e.target.value === '0' && e.target.select()}
                            onChange={e => {
                              const next = [...invEntries];
                              next[idx].disc_percent = Number(e.target.value);
                              next[idx].amount = calculateRowAmount(next[idx].qty, next[idx].rate, next[idx].disc_percent, next[idx].tax_percent);
                              setInvEntries(next);
                            }} 
                          />
                        </div>
                      )}

                      {isTaxEnabled && showTaxPercent && (
                        <div className="flex-1 min-w-[80px] space-y-1">
                          <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.taxPercent')}</label>
                          <input 
                            type="number" 
                            className="w-full bg-background border border-border text-foreground p-1.5 text-xs outline-none focus:border-foreground" 
                            value={entry.tax_percent ?? ''} 
                            onFocus={e => e.target.value === '0' && e.target.select()}
                            onChange={e => {
                              const next = [...invEntries];
                              next[idx].tax_percent = Number(e.target.value);
                              next[idx].amount = calculateRowAmount(next[idx].qty, next[idx].rate, next[idx].disc_percent, next[idx].tax_percent);
                              setInvEntries(next);
                            }} 
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex justify-between items-center pt-2 border-t border-border/50">
                      <span className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.amount')}</span>
                      <div className="flex items-center gap-1">
                        <span className="text-sm text-foreground font-bold">{baseCurrencySymbol}</span>
                        <input 
                          type="number"
                          className="w-24 bg-background border border-border text-foreground p-1 text-right text-sm font-bold outline-none focus:border-foreground"
                          value={entry.amount || ''}
                          onFocus={e => e.target.value === '0' && e.target.select()}
                          onChange={e => {
                            const next = [...invEntries];
                            const newAmount = Number(e.target.value);
                            next[idx].amount = newAmount;
                            
                            if (next[idx].qty > 0) {
                              const taxFactor = 1 + (next[idx].tax_percent / 100);
                              const discFactor = 1 - (next[idx].disc_percent / 100);
                              next[idx].rate = newAmount / (taxFactor * discFactor * next[idx].qty);
                            }
                            setInvEntries(next);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}

                {itemStats && focusedItemId && (
                  <div className="mx-4 p-3 bg-foreground/5 border border-border text-[10px] space-y-2 animate-in fade-in slide-in-from-top-1 duration-200">
                    <div className="flex justify-between items-center text-gray-500 uppercase font-black tracking-tighter border-b border-border/50 pb-1">
                      <span>Item Info: {items.find(i => i.id === focusedItemId)?.name}</span>
                      <TrendingUp className="w-3 h-3" />
                    </div>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="space-y-0.5">
                        <span className="text-gray-400 block uppercase font-bold text-[8px]">Closing Stock</span>
                        <span className="text-foreground font-black text-xs">
                          {itemStats.currentStock} {items.find(i => i.id === focusedItemId)?.unit}
                        </span>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-gray-400 block uppercase font-bold text-[8px]">Standard Rate</span>
                        <span className="text-foreground font-black text-xs">
                          {baseCurrencySymbol} {formatNumber((vType === 'Sales' ? items.find(i => i.id === focusedItemId)?.last_sale_rate : items.find(i => i.id === focusedItemId)?.last_purchase_rate) || items.find(i => i.id === focusedItemId)?.opening_rate || 0)}
                        </span>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-gray-400 block uppercase font-bold text-[8px]">Total Inward</span>
                        <span className="text-emerald-500 font-black text-xs">{itemStats.totalInward || 0}</span>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-gray-400 block uppercase font-bold text-[8px]">Total Outward</span>
                        <span className="text-rose-500 font-black text-xs">{itemStats.totalOutward || 0}</span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="p-4">
                  <button 
                    type="button"
                    onClick={() => setInvEntries([...invEntries, { item_id: '', godown_id: '', qty: 0, free_qty: 0, rate: 0, disc_percent: 0, tax_percent: 0, amount: 0, unit: 'pcs', batch_no: '', expiry_date: '', entry_type: vType === 'Sales' ? 'Outward' : 'Inward' }])}
                    className={cn(
                      "w-full py-3 rounded-xl text-white text-[10px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-xs cursor-pointer",
                      getVoucherBgColor(vType),
                      getVoucherHoverBgColor(vType)
                    )}
                  >
                    <PlusCircle className="w-4 h-4" /> {t('common.addItem')}
                  </button>
                </div>
              </div>
            </div>
          ) : isSingleEntry ? (
            <table className="w-full text-left text-xs border-collapse min-w-[600px]">
              <thead className={cn("bg-muted/60 text-muted-foreground uppercase sticky top-0 z-10", isLayout2 ? "text-[9px]" : "text-[10px]")}>
                <tr>
                  <th className={cn("border-b border-border font-semibold tracking-wider", tableHeaderPaddingClass)}>{t('common.particulars')}</th>
                  <th className={cn("border-b border-border font-semibold tracking-wider text-right w-40", tableHeaderPaddingClass)}>{t('common.amount')}</th>
                  <th className={cn("border-b border-border w-10", tableHeaderPaddingClass)}></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {accEntries.map((entry, idx) => (
                  <tr key={idx} className="group hover:bg-muted/40 focus-within:bg-primary/[0.03] transition-colors">
                    <td className={tablePaddingClass}>
                      <div className="flex items-center gap-2">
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
                          tabIndex={100 + idx * 10}
                          compact={isFieldCompact || voucherTableCompact}
                          fieldSize={fieldSize}
                        />
                      </div>
                    </td>
                    <td className={cn("w-48", tablePaddingClass)}>
                      <input 
                        type="number" 
                        tabIndex={101 + idx * 10} 
                        className={cn("bg-transparent border-none text-foreground outline-none w-full text-right", tableTextClass)} 
                        value={entry.amount ?? ''} 
                        onFocus={e => e.target.value === '0' && e.target.select()} 
                        onChange={e => {
                          const next = [...accEntries];
                          next[idx].amount = Number(e.target.value);
                          setAccEntries(next);
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                            if (idx < accEntries.length - 1) {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const nextInput = document.querySelector(`[tabindex="${100 + (idx + 1) * 10}"]`) as HTMLElement;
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
                    <td className={cn("w-10 text-center align-middle", tablePaddingClass)}>
                      <button
                        type="button"
                        onClick={() => setAccEntries(accEntries.filter((_, i) => i !== idx))}
                        className="inline-flex items-center justify-center p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title={t('common.deleteItem')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {/* ADD ITEM Button Row */}
                <tr className="border-t border-border/50">
                  <td colSpan={3} className={tablePaddingClass}>
                    <div className="flex justify-end">
                      <button 
                        type="button"
                        onClick={() => setAccEntries([...accEntries, { ledger_id: '', debit: 0, credit: 0, amount: 0, type: 'Dr' }])}
                        tabIndex={500}
                        onKeyDown={e => {
                          if (e.key === 'Tab' && !e.shiftKey && showBankDetails) {
                            e.preventDefault();
                            bankTxTypeRef.current?.focus();
                          }
                        }}
                        className={cn(
                          "text-white text-[10px] font-bold uppercase tracking-wider rounded-lg transition-all flex items-center gap-2 shadow-xs cursor-pointer",
                          isLayout2 ? "px-3 py-1.5 text-[9px]" : "px-4 py-2 text-[10px]",
                          getVoucherBgColor(vType),
                          getVoucherHoverBgColor(vType)
                        )}
                      >
                        <PlusCircle className="w-3.5 h-3.5" /> {t('common.addItem')}
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs border-collapse min-w-[800px]">
              <thead className={cn("bg-muted/60 text-muted-foreground uppercase sticky top-0 z-10", isLayout2 ? "text-[9px]" : "text-[10px]")}>
                <tr>
                  <th className={cn("border-b border-border w-20", tableHeaderPaddingClass)}>{t('common.drCr')}</th>
                  <th className={cn("border-b border-border font-semibold tracking-wider", tableHeaderPaddingClass)}>{t('common.particulars')}</th>
                  <th className={cn("border-b border-border font-semibold tracking-wider text-right w-48", tableHeaderPaddingClass)}>{t('common.debit')}</th>
                  <th className={cn("border-b border-border font-semibold tracking-wider text-right w-48", tableHeaderPaddingClass)}>{t('common.credit')}</th>
                  <th className={cn("border-b border-border w-10", tableHeaderPaddingClass)}></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {accEntries.map((entry, idx) => (
                  <tr key={idx} className="group hover:bg-muted/40 focus-within:bg-primary/[0.03] transition-colors">
                    <td className={cn("w-20", tablePaddingClass)}>
                      <select 
                        value={entry.type}
                        tabIndex={100 + idx * 10}
                        onChange={e => {
                          const next = [...accEntries];
                          next[idx].type = e.target.value;
                          if (next[idx].type === 'Dr') next[idx].credit = 0;
                          else next[idx].debit = 0;
                          setAccEntries(next);
                        }}
                        className={cn("bg-transparent border-none text-foreground outline-none w-full", isLayout2 ? "text-[11px]" : "text-xs")}
                      >
                        <option value="Dr">Dr</option>
                        <option value="Cr">Cr</option>
                      </select>
                    </td>
                    <td className={tablePaddingClass}>
                      <div className="flex items-center gap-2">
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
                          tabIndex={101 + idx * 10}
                          compact={isFieldCompact || voucherTableCompact}
                          fieldSize={fieldSize}
                        />
                      </div>
                    </td>
                    <td className={cn("w-48", tablePaddingClass)}>
                      <input 
                        type="number" 
                        disabled={entry.type === 'Cr'}
                        tabIndex={102 + idx * 10}
                        className={cn(
                          "bg-transparent border-none text-foreground outline-none w-full text-right",
                          tableTextClass,
                          entry.type === 'Cr' && "opacity-20"
                        )} 
                        value={entry.debit ?? ''} 
                        onFocus={e => e.target.value === '0' && e.target.select()}
                        onChange={e => {
                          const next = [...accEntries];
                          next[idx].debit = Number(e.target.value);
                          setAccEntries(next);
                        }} 
                        onKeyDown={e => {
                          if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                            if (idx < accEntries.length - 1) {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const nextInput = document.querySelector(`[tabindex="${100 + (idx + 1) * 10}"]`) as HTMLElement;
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
                    <td className={cn("w-48", tablePaddingClass)}>
                      <input 
                        type="number" 
                        disabled={entry.type === 'Dr'}
                        tabIndex={103 + idx * 10}
                        className={cn(
                          "bg-transparent border-none text-foreground outline-none w-full text-right",
                          tableTextClass,
                          entry.type === 'Dr' && "opacity-20"
                        )} 
                        value={entry.credit ?? ''} 
                        onFocus={e => e.target.value === '0' && e.target.select()}
                        onChange={e => {
                          const next = [...accEntries];
                          next[idx].credit = Number(e.target.value);
                          setAccEntries(next);
                        }} 
                        onKeyDown={e => {
                          if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                            if (idx < accEntries.length - 1) {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const nextInput = document.querySelector(`[tabindex="${100 + (idx + 1) * 10}"]`) as HTMLElement;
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
                    <td className={cn("w-10 text-center align-middle", tablePaddingClass)}>
                      <button
                        type="button"
                        onClick={() => setAccEntries(accEntries.filter((_, i) => i !== idx))}
                        className="inline-flex items-center justify-center p-1.5 rounded-md text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title={t('common.deleteItem')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {/* ADD ITEM Button Row */}
                <tr className="border-t border-border/50">
                  <td colSpan={5} className={tablePaddingClass}>
                    <div className="flex justify-end">
                      <button 
                        type="button"
                        onClick={() => setAccEntries([...accEntries, { ledger_id: '', debit: 0, credit: 0, amount: 0, type: 'Dr' }])}
                        tabIndex={500}
                        onKeyDown={e => {
                          if (e.key === 'Tab' && !e.shiftKey && showBankDetails) {
                            e.preventDefault();
                            bankTxTypeRef.current?.focus();
                          }
                        }}
                        className={cn(
                          "text-white text-[10px] font-bold uppercase tracking-wider rounded-lg transition-all flex items-center gap-2 shadow-xs cursor-pointer",
                          isLayout2 ? "px-3 py-1.5 text-[9px]" : "px-4 py-2 text-[10px]",
                          getVoucherBgColor(vType),
                          getVoucherHoverBgColor(vType)
                        )}
                      >
                        <PlusCircle className="w-3.5 h-3.5" /> {t('common.addItem')}
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
        {isInventory && isBarcodeEnabled && (
          <div className="p-4 border-b border-border flex justify-end items-center">
            <div className="flex items-center gap-2">
              <label className="text-[9px] text-gray-500 uppercase font-bold">{t('common.barcodeScan')}</label>
              <input
                type="text"
                value={barcodeInput}
                onChange={e => setBarcodeInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleBarcodeScan(barcodeInput);
                  }
                }}
                placeholder={t('common.barcodeScan')}
                className="bg-background border border-border text-foreground p-1 text-[10px] outline-none focus:border-foreground w-40"
              />
            </div>
          </div>
        )}
        {/* Bank Transaction Details */}
        {showBankDetails && (
          <div className="bg-foreground/5 p-4 border-b border-border">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-1 h-3 bg-highlight rounded-full" />
              <h4 className="text-[10px] font-bold uppercase tracking-widest text-gray-500">{t('common.bankDetails')}</h4>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">
              <div className="space-y-1">
                <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{t('common.transactionType')}</label>
                <select
                  ref={bankTxTypeRef}
                  tabIndex={990}
                  value={bankDetails.transaction_type}
                  onChange={(e) => setBankDetails({ ...bankDetails, transaction_type: e.target.value as any })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                      e.preventDefault();
                      bankInstNoRef.current?.focus();
                    }
                  }}
                  className={cn("w-full bg-background border border-border text-xs outline-none focus:border-foreground font-medium", isLayout2 ? "p-1 text-[11px]" : "p-1.5 lg:p-2")}
                >
                  <option value="Cheque">Cheque</option>
                  <option value="e-Fund Transfer">e-Fund Transfer</option>
                  <option value="Others">Others</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className={textLabelClass}>{t('common.instNo')}</label>
                <input
                  ref={bankInstNoRef}
                  tabIndex={991}
                  type="text"
                  value={bankDetails.instrument_no}
                  onChange={(e) => setBankDetails({ ...bankDetails, instrument_no: e.target.value })}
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
                  className={inputPaddingClass}
                />
              </div>
              <div className="space-y-1">
                <DateInput
                  inputRef={bankInstDateRef}
                  tabIndex={992}
                  label={t('common.instDate')}
                  value={bankDetails.instrument_date}
                  onChange={(val) => setBankDetails({ ...bankDetails, instrument_date: val })}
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
                <label className={textLabelClass}>{t('common.bankName')}</label>
                <input
                  ref={bankNameRef}
                  tabIndex={993}
                  type="text"
                  value={bankDetails.bank_name}
                  onChange={(e) => setBankDetails({ ...bankDetails, bank_name: e.target.value })}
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
                  className={inputPaddingClass}
                />
              </div>
            </div>
          </div>
        )}
        {/* Footer Section */}
        <div className={cn(
          "bg-muted/25 shrink-0 transition-all border-t border-border",
          isLayout2 
            ? "sticky bottom-0 bg-card/95 backdrop-blur-md p-2 lg:p-3 space-y-2 z-30 shadow-[0_-4px_14px_rgba(0,0,0,0.06)]"
            : (voucherHeaderCompact ? "p-3 lg:p-4 space-y-3" : "p-4 lg:p-6 space-y-5")
        )}>
          <div className={cn("grid grid-cols-1 lg:grid-cols-5 gap-4 lg:gap-6", isLayout2 && "gap-2.5 lg:gap-4")}>
            <div className="space-y-1.5 lg:col-span-3">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('common.narration')}</label>
              <textarea
                ref={narrationRef}
                value={narration || ''}
                onChange={e => setNarration(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Tab' && e.shiftKey && showBankDetails) {
                    e.preventDefault();
                    bankNameRef.current?.focus();
                  }
                }}
                tabIndex={1000}
                className={cn(
                  "w-full bg-background border border-border rounded-xl text-foreground p-2.5 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all resize-none",
                  isLayout2 ? "h-12 lg:h-14 text-[11px] p-2" : "h-16 lg:h-20"
                )}
                placeholder={t('common.narration')}
              />
            </div>
            <div className="flex flex-col justify-end items-end space-y-2.5 lg:col-span-2">
              <div className={cn(
                "flex items-center gap-4 bg-background border border-border px-3.5 py-2.5 rounded-xl mb-1 w-full lg:w-auto justify-between lg:justify-end",
                isLayout2 && "px-3 py-1.5 mb-0.5 rounded-lg"
              )}>
                <label htmlFor="globalDiscount" className={cn("text-[10px] text-muted-foreground uppercase font-semibold cursor-pointer tracking-wider", isLayout2 && "text-[9px]")}>{t('common.disc')}</label>
                <div className="flex items-center gap-2">
                  <input 
                    id="globalDiscount"
                    type="number" 
                    value={globalDiscount ?? ''} 
                    onFocus={e => e.target.value === '0' && e.target.select()}
                    onChange={e => setGlobalDiscount(Number(e.target.value))}
                    tabIndex={1001}
                    className={cn(
                      "w-24 bg-transparent border-none text-right outline-none font-bold tabular-nums",
                      isLayout2 ? "text-sm" : "text-lg"
                    )}
                    placeholder="0"
                  />
                  <select 
                    value={globalDiscountType}
                    onChange={e => setGlobalDiscountType(e.target.value as 'fixed' | 'percent')}
                    tabIndex={1002}
                    className="bg-transparent border-none text-xs outline-none font-semibold text-muted-foreground cursor-pointer"
                  >
                    <option value="fixed">{baseCurrencySymbol} {t('common.taka')}</option>
                    <option value="percent">% {t('common.percent')}</option>
                  </select>
                </div>
              </div>
              <div className="text-right space-y-0.5 w-full">
                {totalTaxAmount > 0 && (
                  <p className={cn("text-xs text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums", isLayout2 && "text-[10px]")}>
                    {t('common.tax')}: {currency} {formatNumber(totalTaxAmount)}
                  </p>
                )}
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">{t('common.totalAmount')}</p>
                <p className={cn(
                  "text-foreground font-bold tracking-tight tabular-nums",
                  isLayout2 ? "text-xl lg:text-2xl" : "text-2xl lg:text-3xl"
                )}>
                  {currency} {formatNumber(finalTotal)}
                </p>
              </div>
              <div className={cn("flex flex-wrap gap-2 w-full lg:w-auto justify-end", isLayout2 && "gap-1.5")}>
                {isEdit && (
                  <button 
                    type="button"
                    onClick={() => setIsDeleteModalOpen(true)}
                    disabled={loading}
                    className={cn(
                      "flex-1 lg:flex-none rounded-lg border border-rose-500/30 text-[10px] font-semibold text-rose-500 uppercase tracking-wider hover:bg-rose-500/10 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer",
                      isLayout2 ? "px-4 py-1.5 text-[9.5px]" : "px-5 py-2"
                    )}
                  >
                    <Trash className="w-3.5 h-3.5" /> {t('common.delete')}
                  </button>
                )}
                {(isEdit || isBalanced()) && (
                  <div className="relative flex-1 lg:flex-none">
                    <button 
                      type="button"
                      onClick={() => setShowShareMenu(!showShareMenu)}
                      className={cn(
                        "w-full rounded-lg border border-border bg-background text-[10px] font-semibold text-muted-foreground uppercase tracking-wider hover:text-foreground hover:bg-muted transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer",
                        isLayout2 ? "px-4 py-1.5 text-[9.5px]" : "px-5 py-2"
                      )}
                    >
                      <Share2 className="w-3.5 h-3.5" /> {t('common.share')}
                    </button>
                    {showShareMenu && (
                      <div className="absolute bottom-full left-0 mb-2 w-48 bg-card border border-border rounded-xl shadow-[var(--shadow-modal)] overflow-hidden z-50">
                        <button 
                          type="button"
                          onClick={() => handleShare('whatsapp')}
                          className="w-full flex items-center gap-3 px-4 py-3 text-xs font-medium hover:bg-muted text-left cursor-pointer"
                        >
                          <MessageSquare className="w-4 h-4 text-emerald-500" />
                          {t('common.whatsapp')}
                        </button>
                        <button 
                          type="button"
                          onClick={() => handleShare('email')}
                          className="w-full flex items-center gap-3 px-4 py-3 text-xs font-medium hover:bg-muted text-left cursor-pointer border-t border-border/60"
                        >
                          <Mail className="w-4 h-4 text-primary" />
                          {t('common.email')}
                        </button>
                      </div>
                    )}
                  </div>
                )}
                <button 
                  type="button"
                  onClick={handlePrint}
                  disabled={loading || !isBalanced()}
                  tabIndex={1003}
                  className={cn(
                    "flex-1 lg:flex-none rounded-lg border border-border bg-background text-[10px] font-semibold text-muted-foreground uppercase tracking-wider hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer",
                    isLayout2 ? "px-4 py-1.5 text-[9.5px]" : "px-5 py-2"
                  )}
                >
                  <Printer className="w-3.5 h-3.5" /> {t('common.print')}
                </button>
                <button 
                  type="button"
                  onClick={handleDownloadPDF}
                  disabled={loading || !isBalanced()}
                  tabIndex={-1}
                  className={cn(
                    "flex-1 lg:flex-none rounded-lg border border-border bg-background text-[10px] font-semibold text-muted-foreground uppercase tracking-wider hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer",
                    isLayout2 ? "px-4 py-1.5 text-[9.5px]" : "px-5 py-2"
                  )}
                >
                  <Download className="w-3.5 h-3.5" /> {t('vdWb.printToPdf')}
                </button>
                <button 
                  type="button"
                  onClick={() => setIsClearModalOpen(true)}
                  className={cn(
                    "flex-1 lg:flex-none rounded-lg border border-amber-500/40 text-[10px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider hover:bg-amber-500/10 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer",
                    isLayout2 ? "px-4 py-1.5 text-[9.5px]" : "px-5 py-2"
                  )}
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
                      window.dispatchEvent(new CustomEvent('erp_quota_exceeded_attempt', { detail: { path: 'vouchers' } }));
                      return;
                    }
                    handleSave();
                  }}
                  disabled={(!isBalanced() && !quotaLocked) || loading}
                  tabIndex={1004}
                  title={quotaLocked ? (language === 'bn' ? 'কোটা সীমা শেষ হয়ে গেছে' : 'Database quota exceeded') : undefined}
                  className={cn(
                    "flex-1 lg:flex-none rounded-lg font-bold uppercase tracking-wider transition-all whitespace-nowrap flex items-center justify-center gap-2",
                    isLayout2 ? "px-6 py-1.5 text-[10px]" : "px-8 py-2 text-[11px]",
                    quotaLocked
                      ? "bg-rose-600 hover:bg-rose-700 text-white shadow-sm cursor-pointer"
                      : isBalanced() 
                        ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm cursor-pointer" 
                        : "bg-muted text-muted-foreground border border-border cursor-not-allowed"
                  )}
                >
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : quotaLocked ? (language === 'bn' ? 'কোটা শেষ' : 'Quota Exceeded') : (isEdit ? t('common.update') : t('common.saveVoucher'))}
                </button>
              </div>
          </div>
        </div>
      </div>

      {/* Validation Error Bar */}
      {!isBalanced() && (
        partyLedgerId ||
        bankCashLedgerId ||
        totalDebit > 0 ||
        totalInvAmount > 0 ||
        totalSingleAmount > 0 ||
        invEntries.some(i => i.item_id) ||
        consumptionEntries.some(e => e.item_id) ||
        productionEntries.some(e => e.item_id) ||
        (inventoryLoadIssue && !inventoryLoadIssue.overrideAllowed)
      ) && (() => {
        const errorMsg = getValidationError();
        if (!errorMsg) return null;
        return (
          <div className="bg-red-50 border-t border-red-200 dark:bg-red-950/60 dark:border-red-900/50 px-6 py-2.5 text-xs text-red-800 dark:text-red-300 text-center flex items-center justify-center gap-2 font-medium tabular-nums">
            <AlertCircle className="w-4 h-4 text-red-500 dark:text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        );
      })()}
      </div>
    </div>
      )}
      
      <QuickLedgerModal
      isOpen={isQuickLedgerOpen}
      onClose={() => setIsQuickLedgerOpen(false)}
      onSuccess={handleQuickLedgerSuccess}
      initialGroup={quickLedgerHint}
    />

    <QuickItemModal
      isOpen={isQuickItemOpen}
      onClose={() => setIsQuickItemOpen(false)}
      onSuccess={handleQuickItemSuccess}
    />

    <ClearModal 
      isOpen={isClearModalOpen}
      onClose={() => setIsClearModalOpen(false)}
      onConfirm={handleClearVoucher}
    />

    <DeleteModal
      isOpen={isDeleteModalOpen}
      onClose={() => setIsDeleteModalOpen(false)}
      onConfirm={() => {
        setIsDeleteModalOpen(false);
        handleDelete();
      }}
      loading={loading}
    />

      {/* Voucher Settings Shortcut Modal */}
      <EnterpriseModal
        isOpen={isVoucherSettingsOpen}
        onClose={() => setIsVoucherSettingsOpen(false)}
        title={t('voucher.config')}
        subtitle={t('voucher.invSettings') + ' • ' + t('voucher.displaySettings')}
        icon={<Settings2 className="w-4 h-4" />}
        size="lg"
        footer={
          <div className="w-full flex justify-end">
            <button
              type="button"
              onClick={() => setIsVoucherSettingsOpen(false)}
              className="px-6 py-2 bg-primary text-primary-foreground rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-colors cursor-pointer"
            >
              {t('common.close')}
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <p className="text-[11px] text-muted-foreground uppercase font-bold tracking-wider mb-2">{t('voucher.invSettings')}</p>
            <div className="bg-muted/20 border border-border rounded-xl px-4 py-1">
              <Toggle 
                label={t('voucher.maintainInv')} 
                enabled={isInventoryEnabled} 
                onChange={() => toggleFeature('inv')} 
              />
              <Toggle 
                label={t('voucher.maintainGodowns')} 
                enabled={isGodownEnabled} 
                onChange={() => toggleFeature('godown')} 
              />
              <Toggle 
                label={t('voucher.maintainBatches')} 
                enabled={isBatchEnabled} 
                onChange={() => toggleFeature('batch')} 
              />
              <Toggle 
                label={t('voucher.trackExpiry')} 
                enabled={isExpiryEnabled} 
                onChange={() => toggleFeature('expiry')} 
              />
              <Toggle 
                label={t('voucher.barcodeScanning')} 
                enabled={isBarcodeEnabled} 
                onChange={() => toggleFeature('barcode')} 
              />
              <Toggle 
                label="Show Salesperson/Received by" 
                enabled={showSalesperson} 
                onChange={() => updateSettings({ showSalesperson: !showSalesperson })} 
              />
              <Toggle 
                label={language === 'bn'
                  ? `${settings.printShipToLabel === 'Delivery to' ? 'Delivery to' : 'Ship to'} তথ্য দেখান`
                  : `Show ${settings.printShipToLabel === 'Delivery to' ? 'Delivery to' : 'Ship to'} Fields`} 
                enabled={settings.showVoucherShipTo !== false} 
                onChange={() => updateSettings({ showVoucherShipTo: !(settings.showVoucherShipTo !== false) })} 
              />
              <Toggle 
                label={t('voucher.provideStockItemDesc')} 
                enabled={provideStockItemDesc === true} 
                onChange={() => updateSettings({ provideStockItemDesc: !(provideStockItemDesc === true) })} 
                tooltip={t('voucher.itemDescMaxChars', { max: stockItemDescMaxLength })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] text-muted-foreground uppercase font-bold tracking-wider mb-2">{t('voucher.displaySettings')}</p>
            <div className="bg-muted/20 border border-border rounded-xl px-4 py-1">
              <Toggle 
                label={t('voucher.showFreeQty')} 
                enabled={showFreeQty} 
                onChange={() => updateSettings({ showFreeQty: !showFreeQty })} 
              />
              <Toggle 
                label={t('voucher.showDiscPercent')} 
                enabled={showDiscPercent} 
                onChange={() => updateSettings({ showDiscPercent: !showDiscPercent })} 
              />
              <Toggle 
                label={t('voucher.showTaxPercent')} 
                enabled={showTaxPercent} 
                onChange={() => updateSettings({ showTaxPercent: !showTaxPercent })} 
              />
              <Toggle 
                label="Show Currency" 
                enabled={showCurrency} 
                onChange={() => updateSettings({ showCurrency: !showCurrency })} 
              />
              <Toggle 
                label="Show Exchange Rate" 
                enabled={showExRate} 
                onChange={() => updateSettings({ showExRate: !showExRate })} 
              />
              <Toggle 
                label={t('voucher.showPrintItemDesc')} 
                enabled={showPrintItemDescription !== false} 
                onChange={() => updateSettings({ showPrintItemDescription: !(showPrintItemDescription !== false) })} 
              />
              <Toggle 
                label={t('voucher.showPrintNarration')} 
                enabled={showPrintNarration !== false} 
                onChange={() => updateSettings({ showPrintNarration: !(showPrintNarration !== false) })} 
              />
              <Toggle 
                label={t('voucher.enableMultiCurrency')} 
                enabled={isMultiCurrencyEnabled} 
                onChange={() => toggleFeature('curr')} 
              />
              <Toggle 
                label={t('voucher.enableTaxCalc')} 
                enabled={isTaxEnabled} 
                onChange={() => toggleFeature('tax')} 
              />
            </div>
          </div>
        </div>
      </EnterpriseModal>
    </>
  );
}

function ClearModal({ isOpen, onClose, onConfirm }: { isOpen: boolean, onClose: () => void, onConfirm: () => void }) {
  const { t } = useLanguage();
  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      title={t('common.warning')}
      icon={<AlertCircle className="w-4 h-4 text-rose-500" />}
      size="md"
      footer={
        <div className="flex justify-end gap-3 w-full">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 border border-border rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-muted transition-colors cursor-pointer"
          >
            {t('common.back')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-5 py-2 bg-rose-600 text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-rose-500 transition-colors cursor-pointer"
          >
            {t('common.clearVoucher')}
          </button>
        </div>
      }
    >
      <p className="text-sm text-muted-foreground leading-relaxed">
        {t('common.clearVoucherConfirm')}
      </p>
    </EnterpriseModal>
  );
}

function DeleteModal({ isOpen, onClose, onConfirm, loading }: { isOpen: boolean, onClose: () => void, onConfirm: () => void, loading: boolean }) {
  const { t, language } = useLanguage();
  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      title={t('common.warning')}
      icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
      size="md"
      footer={
        <div className="flex justify-end gap-3 w-full">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-5 py-2 border border-border rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
          >
            {t('common.back')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="px-5 py-2 bg-rose-600 text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-rose-500 transition-colors cursor-pointer disabled:opacity-50"
          >
            {t('common.delete')}
          </button>
        </div>
      }
    >
      <p className="text-sm text-muted-foreground leading-relaxed">
        {language === 'bn'
          ? 'আপনি কি নিশ্চিতভাবে এই ভাওচারটি মুছে ফেলতে চান? সংশ্লিষ্ট লেজার এবং স্টক ব্যালেন্স পূর্বাবস্থায় ফিরে যাবে।'
          : 'Are you sure you want to delete this voucher? Linked ledger and stock balances will be reversed.'}
      </p>
    </EnterpriseModal>
  );
}
