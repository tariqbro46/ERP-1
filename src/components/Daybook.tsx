import React, { useState, useEffect } from 'react';
import { Search, Filter, Download, Printer, FileSpreadsheet, ArrowRight, MessageCircle, Mail, Settings as SettingsIcon, ArrowLeft, Eye, MoreVertical, ChevronLeft, ChevronRight, RotateCw } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { useNavigate } from 'react-router-dom';
import { cn, formatNumber, formatQuantity, formatVoucherNo, parseEntryDate, parseOptionalDate } from '../lib/utils';
import { erpService } from '../services/erpService';
import { pdfService } from '../services/pdfService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { executePrint, resolveCurrencyDisplaySymbol } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import {
  buildDaybookPrintHtml,
  formatStatementDate,
  normalizeStatementDatePair
} from '../utils/reports/financialStatementReports';
import { DateInput } from './DateInput';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { EditableHeader } from './EditableHeader';
import { ReportConfigModal, sanitizeReportConfig } from './ReportConfigModal';
import { ReportConfig } from '../types';
import { VoucherContextMenu } from './TableContextMenu';
import { DaybookWorkbench } from './reports/DaybookWorkbench';

const DEFAULT_CONFIG: ReportConfig = {
  showNarration: false,
  format: 'Condensed',
  showInventoryDetails: false,
  showStockDescriptions: false,
  showPaymentMode: false,
  showBankDetails: false,
  showCostCentre: false,
  showEnteredBy: false,
  showRunningBalance: true,
  ledgerDisplayName: 'Name Only',
  sortingMethod: 'Default',
  enableStripeView: false,
};

export function Daybook() {
  const navigate = useNavigate();
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const { showNotification } = useNotification();
  const [vouchers, setVouchers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(30);
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [godowns, setGodowns] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [config, setConfig] = useState<ReportConfig>(DEFAULT_CONFIG);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [startDate, setStartDate] = useState(() => {
    return new Date().toLocaleDateString('en-CA');
  });
  const [endDate, setEndDate] = useState(() => {
    return new Date().toLocaleDateString('en-CA');
  });
  const [highlightDates, setHighlightDates] = useState(false);
  const [isCachedFallback, setIsCachedFallback] = useState(false);
  const [fullPageHtml, setFullPageHtml] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    isOpen: boolean;
    position: { x: number; y: number } | null;
    voucher: any;
    particulars?: string;
    amount?: number;
    date?: string;
  }>({
    isOpen: false,
    position: null,
    voucher: null
  });

  useEffect(() => {
    if (company && company.enableDaybookDateHighlight !== false) {
      setHighlightDates(true);
      const timer = setTimeout(() => {
        setHighlightDates(false);
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [company?.id, company?.enableDaybookDateHighlight]);

  const daybookConfigCompanyRef = React.useRef('');
  const daybookConfigDirtyRef = React.useRef(false);
  const daybookMountedRef = React.useRef(true);

  useEffect(() => {
    daybookMountedRef.current = true;
    return () => {
      daybookMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const cid = user?.companyId || '';
    const companyChanged = daybookConfigCompanyRef.current !== cid;
    if (companyChanged) {
      daybookConfigCompanyRef.current = cid;
      daybookConfigDirtyRef.current = false;
    }

    let savedStripe: string | null = null;
    try {
      savedStripe = localStorage.getItem('wb_stripe_daybook');
    } catch {
      // Ignore storage errors
    }

    if (isConfigOpen || (daybookConfigDirtyRef.current && !companyChanged)) {
      return;
    }

    if (settings.daybookConfig) {
      setConfig(sanitizeReportConfig({
        ...settings.daybookConfig,
        ...(savedStripe !== null ? { enableStripeView: savedStripe === 'true' } : {}),
      }));
    } else if (companyChanged) {
      setConfig(sanitizeReportConfig({
        ...DEFAULT_CONFIG,
        ...(savedStripe !== null ? { enableStripeView: savedStripe === 'true' } : {}),
      }));
    } else if (savedStripe !== null) {
      setConfig((prev) => ({ ...prev, enableStripeView: savedStripe === 'true' }));
    }
  }, [user?.companyId, settings.daybookConfig, isConfigOpen]);

  const daybookReqIdRef = React.useRef(0);
  const daybookMastersEpochRef = React.useRef(0);
  const daybookLoadedMastersRef = React.useRef<{ companyId: string; items: boolean; godowns: boolean; users: boolean }>({
    companyId: '',
    items: false,
    godowns: false,
    users: false,
  });
  const daybookMastersInFlightRef = React.useRef<{ companyId: string; items: boolean; godowns: boolean; users: boolean }>({
    companyId: '',
    items: false,
    godowns: false,
    users: false,
  });

  const ensureDaybookScope = (cid: string) => {
    if (daybookLoadedMastersRef.current.companyId !== cid) {
      daybookReqIdRef.current += 1;
      daybookMastersEpochRef.current += 1;
      daybookLoadedMastersRef.current = { companyId: cid, items: false, godowns: false, users: false };
      daybookMastersInFlightRef.current = { companyId: cid, items: false, godowns: false, users: false };
      setItems([]);
      setGodowns([]);
      setUsers([]);
      setLedgers([]);
      setVouchers([]);
    }
    return daybookMastersEpochRef.current;
  };

  const needDaybookItems =
    config.format === 'Detailed' ||
    Boolean(config.showInventoryDetails) ||
    Boolean(config.showStockDescriptions);
  const needDaybookGodowns = needDaybookItems;
  const needDaybookUsers = Boolean(config.showEnteredBy);

  const fetchVouchers = async (forceRefresh = false) => {
    if (!user?.companyId || !startDate || !endDate) return;
    const cid = user.companyId;
    const mastersEpoch = ensureDaybookScope(cid);
    const reqId = ++daybookReqIdRef.current;
    const allowForce = forceRefresh && erpService.canQueryNetwork();
    const { effectiveStart: qStart, effectiveEnd: qEnd } = normalizeStatementDatePair(startDate, endDate);

    const shouldFetchItems =
      needDaybookItems &&
      ((allowForce && !daybookMastersInFlightRef.current.items) ||
        (!daybookLoadedMastersRef.current.items && !daybookMastersInFlightRef.current.items));
    const shouldFetchGodowns =
      needDaybookGodowns &&
      ((allowForce && !daybookMastersInFlightRef.current.godowns) ||
        (!daybookLoadedMastersRef.current.godowns && !daybookMastersInFlightRef.current.godowns));
    const shouldFetchUsers =
      needDaybookUsers &&
      ((allowForce && !daybookMastersInFlightRef.current.users) ||
        (!daybookLoadedMastersRef.current.users && !daybookMastersInFlightRef.current.users));

    if (shouldFetchItems) daybookMastersInFlightRef.current.items = true;
    if (shouldFetchGodowns) daybookMastersInFlightRef.current.godowns = true;
    if (shouldFetchUsers) daybookMastersInFlightRef.current.users = true;

    setLoading(true);
    try {
      const [vData, iData, gData, uData, lData] = await Promise.all([
        config.format === 'Detailed'
          ? erpService.getVouchersDetailedByDateRange(cid, qStart, qEnd, allowForce)
          : erpService.getVouchersByDateRange(cid, qStart, qEnd, allowForce),
        shouldFetchItems
          ? erpService.getItems(cid, allowForce)
          : Promise.resolve(null),
        shouldFetchGodowns
          ? erpService.getGodowns(cid, allowForce)
          : Promise.resolve(null),
        shouldFetchUsers
          ? erpService.getUsersByCompany(cid)
          : Promise.resolve(null),
        erpService.getLedgers(cid, allowForce)
      ]);
      if (mastersEpoch === daybookMastersEpochRef.current && daybookMountedRef.current) {
        if (iData !== null) {
          setItems(iData);
          daybookLoadedMastersRef.current.items = true;
        }
        if (gData !== null) {
          setGodowns(gData);
          daybookLoadedMastersRef.current.godowns = true;
        }
        if (uData !== null) {
          setUsers(uData);
          daybookLoadedMastersRef.current.users = true;
        }
      }
      if (reqId !== daybookReqIdRef.current || mastersEpoch !== daybookMastersEpochRef.current) return;

      setLedgers(lData);

      const processed = (vData || []).map(v => ({
        ...v,
        particulars: getLedgerName(v, lData)
      }));

      // Apply sorting
      const sorted = sortVouchers(processed);
      setVouchers(sorted);
      setCurrentPage(1);
      setIsCachedFallback(erpService.isCacheFallbackActive());
    } catch (err) {
      if (reqId !== daybookReqIdRef.current || mastersEpoch !== daybookMastersEpochRef.current) return;
      console.error('Error fetching vouchers:', err);
      setIsCachedFallback(erpService.isCacheFallbackActive());
    } finally {
      if (mastersEpoch === daybookMastersEpochRef.current && daybookMastersInFlightRef.current.companyId === cid) {
        if (shouldFetchItems) daybookMastersInFlightRef.current.items = false;
        if (shouldFetchGodowns) daybookMastersInFlightRef.current.godowns = false;
        if (shouldFetchUsers) daybookMastersInFlightRef.current.users = false;
      }
      if (reqId === daybookReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const cid = user?.companyId;
    if (!cid) return;
    const mastersEpoch = ensureDaybookScope(cid);
    const fetchMissingItems =
      needDaybookItems &&
      !daybookLoadedMastersRef.current.items &&
      !daybookMastersInFlightRef.current.items;
    const fetchMissingGodowns =
      needDaybookGodowns &&
      !daybookLoadedMastersRef.current.godowns &&
      !daybookMastersInFlightRef.current.godowns;
    const fetchMissingUsers =
      needDaybookUsers &&
      !daybookLoadedMastersRef.current.users &&
      !daybookMastersInFlightRef.current.users;
    if (!fetchMissingItems && !fetchMissingGodowns && !fetchMissingUsers) return;

    if (fetchMissingItems) daybookMastersInFlightRef.current.items = true;
    if (fetchMissingGodowns) daybookMastersInFlightRef.current.godowns = true;
    if (fetchMissingUsers) daybookMastersInFlightRef.current.users = true;

    Promise.all([
      fetchMissingItems ? erpService.getItems(cid) : Promise.resolve(null),
      fetchMissingGodowns ? erpService.getGodowns(cid) : Promise.resolve(null),
      fetchMissingUsers ? erpService.getUsersByCompany(cid) : Promise.resolve(null),
    ])
      .then(([iData, gData, uData]) => {
        if (!daybookMountedRef.current || mastersEpoch !== daybookMastersEpochRef.current) return;
        if (iData !== null) {
          setItems(iData);
          daybookLoadedMastersRef.current.items = true;
        }
        if (gData !== null) {
          setGodowns(gData);
          daybookLoadedMastersRef.current.godowns = true;
        }
        if (uData !== null) {
          setUsers(uData);
          daybookLoadedMastersRef.current.users = true;
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mastersEpoch === daybookMastersEpochRef.current && daybookMastersInFlightRef.current.companyId === cid) {
          if (fetchMissingItems) daybookMastersInFlightRef.current.items = false;
          if (fetchMissingGodowns) daybookMastersInFlightRef.current.godowns = false;
          if (fetchMissingUsers) daybookMastersInFlightRef.current.users = false;
        }
      });
  }, [user?.companyId, needDaybookItems, needDaybookGodowns, needDaybookUsers]);

  const sortVouchers = (data: any[]) => {
    const sorted = [...data];
    switch (config.sortingMethod) {
      case 'Alphabetical (A to Z)':
        sorted.sort((a, b) => (a.particulars || '').localeCompare(b.particulars || ''));
        break;
      case 'Alphabetical (Z to A)':
        sorted.sort((a, b) => (b.particulars || '').localeCompare(a.particulars || ''));
        break;
      case 'Amount (Decreasing)':
        sorted.sort((a, b) => (Number(b.total_amount) || 0) - (Number(a.total_amount) || 0));
        break;
      case 'Amount (Increasing)':
        sorted.sort((a, b) => (Number(a.total_amount) || 0) - (Number(b.total_amount) || 0));
        break;
      case 'Voucher Number (Ascending)':
        sorted.sort((a, b) => (a.v_no || '').localeCompare(b.v_no || '', undefined, { numeric: true }));
        break;
      case 'Voucher Number (Descending)':
        sorted.sort((a, b) => (b.v_no || '').localeCompare(a.v_no || '', undefined, { numeric: true }));
        break;
      case 'Auto Serial No':
        sorted.sort((a, b) => (a.serial_no || a.auto_serial_no || 0) - (b.serial_no || b.auto_serial_no || 0));
        break;
      case 'In Sequence of entry':
        sorted.sort((a, b) => {
          const timeA = parseOptionalDate(a.createdAt)?.getTime() || 0;
          const timeB = parseOptionalDate(b.createdAt)?.getTime() || 0;
          return timeA - timeB;
        });
        break;
      default:
        // Default Sort: Type Order (Sales, Purchase, Credit Note, Debit Note, Receipt, Payment) then Voucher Number then Serial No
        const typeOrder: Record<string, number> = {
          'Sales': 1,
          'Purchase': 2,
          'Credit Note': 3,
          'Debit Note': 4,
          'Receipt': 5,
          'Payment': 6,
          'Contra': 7,
          'Journal': 8
        };
        sorted.sort((a, b) => {
          const dateA = parseEntryDate(a.v_date, a.createdAt).getTime();
          const dateB = parseEntryDate(b.v_date, b.createdAt).getTime();
          if (dateA !== dateB) return dateA - dateB;

          const orderA = typeOrder[a.v_type] || 99;
          const orderB = typeOrder[b.v_type] || 99;
          if (orderA !== orderB) return orderA - orderB;
          
          const vNoComp = (a.v_no || '').localeCompare(b.v_no || '', undefined, { numeric: true });
          if (vNoComp !== 0) return vNoComp;

          return (a.serial_no || a.auto_serial_no || 0) - (b.serial_no || b.auto_serial_no || 0);
        });
    }
    return sorted;
  };

  const totalPages = Math.max(1, Math.ceil(vouchers.length / pageSize));
  const paginatedVouchers = vouchers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  useEffect(() => {
    fetchVouchers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.companyId, startDate, endDate, config.format]);

  useEffect(() => {
    const onRefreshReq = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.companyId || detail.companyId === user?.companyId) {
        fetchVouchers(true);
      }
    };
    window.addEventListener('erp_report_refresh_requested', onRefreshReq);
    return () => window.removeEventListener('erp_report_refresh_requested', onRefreshReq);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.companyId, startDate, endDate, config.format]);

  useEffect(() => {
    if (vouchers.length > 0) {
      setVouchers(prev => sortVouchers(prev));
    }
  }, [config.sortingMethod]);

  const handleSaveConfig = async (newConfig: ReportConfig) => {
    if (!user?.companyId) return;
    try {
      await erpService.updateSettings(user.companyId, { daybookConfig: newConfig });
      try {
        localStorage.setItem('wb_stripe_daybook', String(!!newConfig.enableStripeView));
      } catch {
        // Ignore storage errors
      }
      daybookConfigDirtyRef.current = false;
      setConfig(newConfig);
      setIsConfigOpen(false);
      showNotification('Configuration saved', 'success');
    } catch (err) {
      showNotification('Failed to save configuration', 'error');
    }
  };

  const handleToggleStripeView = (nextVal: boolean) => {
    try {
      localStorage.setItem('wb_stripe_daybook', String(nextVal));
    } catch {
      // Ignore storage errors
    }
    setConfig((prev) => ({ ...prev, enableStripeView: nextVal }));
  };

  const normalizeParticularsText = (val: any): string => String(val ?? '').trim();

  const isPurchaseVType = (vType: any): boolean => {
    const t = normalizeParticularsText(vType).toLowerCase();
    return t === 'purchase' || t === 'purchase voucher' || t === 'purchase invoice';
  };

  const isSalesVType = (vType: any): boolean => {
    const t = normalizeParticularsText(vType).toLowerCase();
    return t === 'sales' || t === 'sale' || t === 'sales voucher' || t === 'sales invoice';
  };

  const isGenericPurchaseLabel = (name: string): boolean => {
    const n = normalizeParticularsText(name).toLowerCase().replace(/\s+/g, ' ');
    return (
      n === 'purchase' ||
      n === 'purchase a/c' ||
      n === 'purchase ac' ||
      n === 'purchase account' ||
      n === 'purchase ledger'
    );
  };

  const isGenericSalesLabel = (name: string): boolean => {
    const n = normalizeParticularsText(name).toLowerCase().replace(/\s+/g, ' ');
    return (
      n === 'sales' ||
      n === 'sale' ||
      n === 'sales a/c' ||
      n === 'sales ac' ||
      n === 'sales account' ||
      n === 'sales ledger'
    );
  };

  const isPartyGroupLabel = (group: string): boolean => {
    const g = normalizeParticularsText(group).toLowerCase();
    return (
      g.includes('sundry creditor') ||
      g.includes('sundry debtor') ||
      g.includes('supplier') ||
      g.includes('customer') ||
      g.includes('payable') ||
      g.includes('receivable')
    );
  };

  const getOtherPartyName = (v: any, currentLedgers: any[]) => {
    const entries = Array.isArray(v?.entries)
      ? v.entries
      : Array.isArray(v?.voucher_entries)
        ? v.voucher_entries
        : Array.isArray(v?.ledger_entries)
          ? v.ledger_entries
          : [];
    if (entries.length === 0) return null;

    const findLedger = (ledgerId: any) => {
      const targetId = normalizeParticularsText(ledgerId);
      if (!targetId) return undefined;
      return currentLedgers.find((l) => normalizeParticularsText(l?.id) === targetId);
    };

    const getEntryLedgerId = (e: any) =>
      e?.ledger_id ?? e?.ledgerId ?? e?.account_id ?? e?.accountId ?? e?.party_id ?? e?.partyId;

    const resolveEntryName = (e: any): string => {
      const ledger = findLedger(getEntryLedgerId(e));
      return (
        normalizeParticularsText(ledger?.name) ||
        normalizeParticularsText(e?.party_name) ||
        normalizeParticularsText(e?.partyName) ||
        normalizeParticularsText(e?.ledger_name) ||
        normalizeParticularsText(e?.ledgerName) ||
        normalizeParticularsText(e?.account_name) ||
        normalizeParticularsText(e?.accountName) ||
        normalizeParticularsText(e?.particulars) ||
        normalizeParticularsText(e?.name)
      );
    };

    const resolveEntryGroup = (e: any): string => {
      const ledger = findLedger(getEntryLedgerId(e));
      return normalizeParticularsText(
        ledger?.ledger_groups?.name || ledger?.group_name || ledger?.group || e?.group_name || e?.groupName
      );
    };

    const vTypeLower = normalizeParticularsText(v?.v_type).toLowerCase();

    // For Receipt/Payment/Contra, find the ledger that isn't Cash/Bank
    if (['receipt', 'payment', 'contra'].includes(vTypeLower)) {
      const isBankCash = (name: string, group: string) => {
        const n = name.toLowerCase();
        const g = group.toLowerCase();
        return n.includes('cash') || n.includes('bank') || g.includes('cash') || g.includes('bank');
      };

      const otherNames = entries
        .map((e: any) => ({ name: resolveEntryName(e), group: resolveEntryGroup(e) }))
        .filter((x) => x.name && !isBankCash(x.name, x.group))
        .map((x) => x.name);

      const uniqueNames = Array.from(new Set(otherNames));
      if (uniqueNames.length === 1) {
        return uniqueNames[0];
      } else if (uniqueNames.length > 1) {
        return uniqueNames.join(', ');
      }
    }

    // For Sales/Purchase, resolve the party/supplier ledger that isn't the Sales/Purchase account
    const isPurchase = isPurchaseVType(v?.v_type);
    const isSales = isSalesVType(v?.v_type);
    if (isPurchase || isSales) {
      const isSalesPurchaseAccount = (name: string, group: string) => {
        const g = group.toLowerCase();
        if (
          g.includes('sales account') ||
          g.includes('purchase account') ||
          g === 'sales' ||
          g === 'purchase'
        ) {
          return true;
        }
        return isGenericPurchaseLabel(name) || isGenericSalesLabel(name);
      };

      const nonAccountEntries = entries
        .map((e: any) => ({ name: resolveEntryName(e), group: resolveEntryGroup(e) }))
        .filter((x) => x.name && !isSalesPurchaseAccount(x.name, x.group));

      const partyFirst = nonAccountEntries.find((x) => isPartyGroupLabel(x.group));
      if (partyFirst?.name) return partyFirst.name;
      if (nonAccountEntries.length > 0) return nonAccountEntries[0].name;
    }

    return null;
  };

  const getLedgerName = (v: any, currentLedgers: any[] = ledgers) => {
    const findLedgerNameById = (id: any): string => {
      const targetId = normalizeParticularsText(id);
      if (!targetId) return '';
      return normalizeParticularsText(
        currentLedgers.find((l) => normalizeParticularsText(l?.id) === targetId)?.name
      );
    };

    const isPurchase = isPurchaseVType(v?.v_type);
    const isSales = isSalesVType(v?.v_type);
    const isValidTradeParty = (candidate: string): boolean => {
      const c = normalizeParticularsText(candidate);
      if (!c) return false;
      if (isPurchase && isGenericPurchaseLabel(c)) return false;
      if (isSales && isGenericSalesLabel(c)) return false;
      return true;
    };

    let name = '';

    if (isPurchase || isSales) {
      const explicitPartyCandidates = [
        v?.partyName,
        v?.supplierName,
        v?.partyLedgerName,
        v?.party_ledger_name,
        v?.supplier_name,
        v?.customerName,
        v?.customer_name,
        v?.party_name,
        findLedgerNameById(v?.partyId ?? v?.party_id),
        findLedgerNameById(v?.partyLedgerId ?? v?.party_ledger_id),
        findLedgerNameById(v?.supplierId ?? v?.supplier_id),
        findLedgerNameById(v?.customerId ?? v?.customer_id),
      ];
      name = explicitPartyCandidates.map(normalizeParticularsText).find(isValidTradeParty) || '';

      if (!name) {
        const otherParty = getOtherPartyName(v, currentLedgers);
        if (otherParty && isValidTradeParty(otherParty)) {
          name = otherParty;
        }
      }

      if (!name) {
        const secondaryCandidates = [
          v?.ledgerName,
          v?.ledger_name,
          v?.ledgers,
          findLedgerNameById(v?.ledgerId ?? v?.ledger_id),
          findLedgerNameById(v?.accountId ?? v?.account_id),
          v?.particulars,
        ];
        name = secondaryCandidates.map(normalizeParticularsText).find(isValidTradeParty) || '';
      }

      if (!name) {
        name = isPurchase ? 'Purchase A/c' : 'Sales A/c';
      }
    } else {
      const otherParty = getOtherPartyName(v, currentLedgers);
      name =
        otherParty ||
        normalizeParticularsText(v?.partyName) ||
        normalizeParticularsText(v?.supplierName) ||
        normalizeParticularsText(v?.partyLedgerName) ||
        normalizeParticularsText(v?.party_ledger_name) ||
        normalizeParticularsText(v?.party_name) ||
        findLedgerNameById(v?.partyId ?? v?.party_id ?? v?.partyLedgerId ?? v?.party_ledger_id) ||
        normalizeParticularsText(v?.ledgerName) ||
        normalizeParticularsText(v?.ledger_name) ||
        normalizeParticularsText(v?.ledgers) ||
        normalizeParticularsText(v?.particulars) ||
        normalizeParticularsText(v?.v_type) ||
        'Voucher';
    }

    const alias = v?.alias || '';

    switch (config.ledgerDisplayName) {
      case 'Alias (Name)':
        return alias ? `${alias} (${name})` : name;
      case 'Alias Only':
        return alias || name;
      case 'Name (Alias)':
        return alias ? `${name} (${alias})` : name;
      default:
        return name;
    }
  };

  const { effectiveStart: dbEffectiveStart, effectiveEnd: dbEffectiveEnd } =
    normalizeStatementDatePair(startDate, endDate);
  const daybookPeriodSubtitle = `Period: ${formatStatementDate(dbEffectiveStart, settings.dateFormat)} to ${formatStatementDate(dbEffectiveEnd, settings.dateFormat)}`;

  const generateDaybookReportHtml = () => {
    const cachedUnits = user?.companyId
      ? erpService.getCachedCollectionSnapshot('units', user.companyId) || []
      : [];
    return buildDaybookPrintHtml({
      vouchers,
      startDate,
      endDate,
      settings,
      company,
      items,
      units: cachedUnits,
      users,
      config,
      getLedgerNameFn: (v) => getLedgerName(v)
    });
  };

  const handleFullPageView = () => {
    setFullPageHtml(generateDaybookReportHtml());
  };

  const handlePrint = () => {
    executePrint(generateDaybookReportHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title: 'Daybook',
      subtitle: daybookPeriodSubtitle,
      fileName: `Daybook_Report_${dbEffectiveStart}_to_${dbEffectiveEnd}`,
      htmlContent: generateDaybookReportHtml(),
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company
    });
  };

  const handleDownloadExcel = () => {
    const exportData = vouchers.flatMap(v => {
      const rows: Record<string, any>[] = [{
        'Date': formatReportDate(v.v_date, settings.dateFormat),
        'Particulars': getLedgerName(v) + (config.format !== 'Detailed' && config.showInventoryDetails && v.item_names ? ` (${v.item_names})` : ''),
        'Vch Type': v.v_type || '',
        'Vch No': formatVoucherNo(v.v_no || v.reference_no),
        'Serial No': v.serial_no || v.auto_serial_no || '',
        'Amount': Number((Number(v.total_amount) || 0).toFixed(2))
      }];

      if (config.showNarration && v.narration) {
        rows.push({
          'Date': '',
          'Particulars': `(${v.narration})`,
          'Vch Type': '',
          'Vch No': '',
          'Serial No': '',
          'Amount': ''
        });
      }

      if (config.format === 'Detailed' && v.inventory && v.inventory.length > 0) {
        v.inventory.forEach((item: any) => {
          const itemObj = items.find(i => i.id === item.item_id);
          const itemName = itemObj?.name || item.item_name || 'Unknown';
          const itemUnit = item.unit || itemObj?.unit || itemObj?.units?.name || 'Pcs';
          rows.push({
            'Date': '',
            'Particulars': `  > ${itemName} (${formatQuantity(item.qty || 0, itemUnit)} ${itemUnit} @ ${formatNumber(Number(item.rate || 0))})`,
            'Vch Type': '',
            'Vch No': '',
            'Serial No': '',
            'Amount': item.amount !== undefined && item.amount !== null ? Number(Number(item.amount).toFixed(2)) : ''
          });
        });
      }
      return rows;
    });

    const totalAmount = vouchers.reduce((sum, v) => sum + (Number(v.total_amount) || 0), 0);
    const headers = ['Date', 'Particulars', 'Vch Type', 'Vch No', 'Serial No', 'Amount'];
    exportStructuredExcel({
      fileName: `Daybook_${startDate}_to_${endDate}`,
      sheetName: 'Daybook',
      title: 'Daybook Report',
      subtitle: daybookPeriodSubtitle,
      headers,
      rows: exportData,
      footerRow: {
        'Date': '',
        'Particulars': 'TOTAL',
        'Vch Type': '',
        'Vch No': '',
        'Serial No': '',
        'Amount': Number(totalAmount.toFixed(2))
      },
      settings,
      company
    });
  };

  const handleEmailReport = () => {
    const curr = resolveCurrencyDisplaySymbol(undefined, settings);
    const totalAmount = vouchers.reduce((sum, v) => sum + (Number(v.total_amount) || 0), 0);
    shareReportViaEmail({
      title: 'Daybook Report',
      subtitle: daybookPeriodSubtitle,
      settings,
      company,
      summaryLines: [
        `Total Vouchers: ${vouchers.length}`,
        `Total Voucher Amount: ${curr} ${formatNumber(totalAmount)}`,
        '',
        ...vouchers.slice(0, 15).map(v => `- ${formatStatementDate(v.v_date, settings.dateFormat)} | ${v.v_type} #${formatVoucherNo(v.v_no || v.reference_no)} | ${getLedgerName(v)}: ${curr} ${formatNumber(v.total_amount || 0)}`),
        ...(vouchers.length > 15 ? [`... and ${vouchers.length - 15} more vouchers`] : [])
      ]
    });
  };

  const handleShareWhatsApp = (v: any) => {
    pdfService.shareViaWhatsApp(v, settings);
    showNotification('Opening WhatsApp...', 'success');
  };

  const handleShareEmail = (v: any) => {
    pdfService.shareViaEmail(v, settings);
    showNotification('Opening Email Client...', 'success');
  };

  const isWorkbenchMode = settings.daybookPageUiStyle === 'workbench';

  return (
    <div className={cn(
      "flex flex-col h-screen transition-colors overflow-hidden",
      !isWorkbenchMode && settings.reportsPageUiStyle === 'modern' ? "bg-muted/30" : "bg-background"
    )}>
      {isWorkbenchMode ? (
        <DaybookWorkbench
          vouchers={vouchers}
          items={items}
          godowns={godowns}
          users={users}
          config={config}
          loading={loading}
          startDate={startDate}
          endDate={endDate}
          highlightDates={highlightDates}
          dateFormat={settings.dateFormat}
          pageSize={pageSize}
          isModalOrMenuOpen={isConfigOpen || !!fullPageHtml || contextMenu.isOpen}
          onStartDateChange={setStartDate}
          onEndDateChange={setEndDate}
          onPageSizeChange={setPageSize}
          onRefresh={() => {
            fetchVouchers(true);
            showNotification(t('daybook.refreshedToast'), 'success');
          }}
          onOpenConfig={() => setIsConfigOpen(true)}
          onToggleStripeView={handleToggleStripeView}
          onFullPageView={handleFullPageView}
          onPrint={handlePrint}
          onDownloadExcel={handleDownloadExcel}
          onDownloadPDF={handleDownloadPDF}
          onEmailReport={handleEmailReport}
          onShareWhatsApp={handleShareWhatsApp}
          onShareEmail={handleShareEmail}
          onOpenVoucher={(voucherId) => navigate(`/vouchers/view/${voucherId}`)}
          onOpenContextMenu={(payload) =>
            setContextMenu({
              isOpen: true,
              ...payload,
            })
          }
          getLedgerName={getLedgerName}
        />
      ) : (
        <>
      {/* Fixed Header Section */}
      <div className={cn(
        "flex-none border-b shadow-sm px-4 lg:px-6 py-4 space-y-6 z-30",
        settings.reportsPageUiStyle === 'modern'
          ? "bg-card/95 backdrop-blur-md border-border"
          : "bg-background border-border"
      )}>
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end border-b border-border pb-4 gap-4">
          <div className="flex-1 w-full sm:max-w-md">
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <DateInput
                  label={t('common.from')}
                  value={startDate}
                  onChange={setStartDate}
                  className="w-full"
                  highlighted={highlightDates}
                />
              </div>
              <div className="flex-1">
                <DateInput
                  label={t('common.to')}
                  value={endDate}
                  onChange={setEndDate}
                  className="w-full"
                  highlighted={highlightDates}
                />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-end items-center">
            {isCachedFallback && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-[10px] font-semibold whitespace-nowrap">
                {t('common.cachedBadge')}
              </span>
            )}
            <button 
              type="button"
              onClick={() => {
                fetchVouchers(true);
                showNotification(t('daybook.refreshedToast'), 'success');
              }}
              disabled={loading}
              className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 text-[10px] font-bold uppercase whitespace-nowrap cursor-pointer"
              title={t('daybook.refreshTooltip')}
            >
              <RotateCw className={cn("w-3 h-3", loading && "animate-spin")} /> {t('daybook.refreshBtn')}
            </button>
            <button 
              onClick={() => setIsConfigOpen(true)}
              className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 text-[10px] font-bold uppercase whitespace-nowrap"
              title={t('daybook.configureReport')}
            >
              <SettingsIcon className="w-3 h-3" /> {t('common.f12Configure')}
            </button>
            <button 
              onClick={handleFullPageView}
              disabled={vouchers.length === 0}
              className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex justify-center items-center gap-2 text-[10px] font-bold uppercase whitespace-nowrap disabled:opacity-50"
              title={t('daybook.fullPageTooltip')}
            >
              <Eye className="w-3 h-3" /> {t('daybook.fullPageBtn')}
            </button>
            <button 
              onClick={handlePrint}
              disabled={vouchers.length === 0}
              className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex justify-center items-center gap-2 text-[10px] font-bold uppercase whitespace-nowrap disabled:opacity-50"
            >
              <Printer className="w-3 h-3" /> {t('common.print')}
            </button>
            <button 
              onClick={handleDownloadExcel}
              disabled={vouchers.length === 0}
              className="px-3 py-2 border border-emerald-200 rounded-lg bg-emerald-50/70 text-emerald-700 hover:bg-emerald-600 hover:text-white transition-colors flex items-center gap-2 disabled:opacity-50 text-[10px] font-bold uppercase whitespace-nowrap"
              title={t('repWb.exportExcelTooltip')}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> {t('common.excel')}
            </button>
            <button 
              onClick={handleDownloadPDF}
              disabled={vouchers.length === 0}
              className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 disabled:opacity-50 text-[10px] font-bold uppercase whitespace-nowrap"
              title={t('repWb.printPdfTooltip')}
            >
              <Download className="w-3 h-3" /> {t('repWb.printToPdfLabel')}
            </button>
            <button
              onClick={handleEmailReport}
              disabled={vouchers.length === 0}
              className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 disabled:opacity-50 text-[10px] font-bold uppercase whitespace-nowrap"
              title={t('repWb.emailShareTooltip')}
            >
              <Mail className="w-3.5 h-3.5" /> {t('common.email')}
            </button>
          </div>
        </div>
      </div>

      {/* Report Content Section */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div id="daybook-report" className="flex-1 min-h-0 flex flex-col bg-background overflow-hidden">
          <div className="p-4 lg:p-6 flex-1 min-h-0 flex flex-col overflow-hidden">
          {loading ? (
            <SkeletonLoader type="table" pageKey="daybook" isFullPage={false} />
          ) : (
          <>
          {/* Mobile View: Cards */}
          <div className="block lg:hidden divide-y divide-border/50 flex-1 min-h-0 overflow-y-auto no-scrollbar bg-card border border-border rounded-xl">
            {vouchers.length === 0 ? (
              <div className="p-10 text-center text-muted-foreground">{t('daybook.noTransactions')}</div>
            ) : paginatedVouchers.map((v, idx) => (
              <div 
                key={v.id} 
                className={cn(
                  "p-4 space-y-3 hover:bg-muted/80 transition-colors cursor-pointer group border-l-4 border-transparent hover:border-primary",
                  config.enableStripeView && idx % 2 !== 0 && "bg-foreground/[0.06]"
                )}
                onClick={() => navigate(`/vouchers/view/${v.id}`)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({
                    isOpen: true,
                    position: { x: e.clientX, y: e.clientY },
                    voucher: v,
                    particulars: getLedgerName(v),
                    amount: v.total_amount,
                    date: v.v_date
                  });
                }}
              >
                <div className="flex justify-between items-start">
                  <span className="text-[10px] text-gray-500 uppercase">{v.v_date}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-primary uppercase bg-primary/10 px-2 py-0.5 rounded">{v.v_type}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        setContextMenu({
                          isOpen: true,
                          position: { x: rect.left - 180, y: rect.bottom + 4 },
                          voucher: v,
                          particulars: getLedgerName(v),
                          amount: v.total_amount,
                          date: v.v_date
                        });
                      }}
                      className="p-1 text-gray-400 hover:text-foreground rounded"
                      title={t('common.actions')}
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="flex justify-between items-center">
                  <div className="flex flex-col">
                    <span className="text-xs font-bold text-foreground">
                      {getLedgerName(v)}
                    </span>
                    {config.showInventoryDetails && v.item_names && (
                      <span className="text-[9px] text-muted-foreground uppercase tracking-widest">{v.item_names}</span>
                    )}
                    {config.showNarration && v.narration && (
                      <span className="text-[9px] text-gray-500 italic">({v.narration})</span>
                    )}
                    {config.showEnteredBy && (
                      <span className="text-[8px] text-gray-400 uppercase">{t('common.providedBy')}: {users.find(u => u.uid === v.createdBy)?.displayName || t('daybook.systemUser')}</span>
                    )}
                    <span className="text-[10px] text-muted-foreground tabular-nums">{formatVoucherNo(v.v_no || v.reference_no)}{(v.serial_no || v.auto_serial_no) ? ` / SN:${v.serial_no || v.auto_serial_no}` : ''}</span>
                  </div>
                  <span className="text-sm font-bold text-foreground tabular-nums">৳ {formatNumber(v.total_amount)}</span>
                </div>
                <div className="flex gap-2 pt-2 border-t border-border/20">
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleShareWhatsApp(v); }}
                    className="flex-1 py-1.5 bg-emerald-500/10 text-emerald-500 text-[9px] font-bold uppercase rounded-lg flex items-center justify-center gap-1"
                  >
                    <MessageCircle className="w-3 h-3" /> {t('common.whatsapp')}
                  </button>
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleShareEmail(v); }}
                    className="flex-1 py-1.5 bg-primary/10 text-primary text-[9px] font-bold uppercase rounded-lg flex items-center justify-center gap-1"
                  >
                    <Mail className="w-3 h-3" /> {t('common.email')}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop View: Table */}
          <div className="hidden lg:flex lg:flex-col relative flex-1 min-h-0 bg-card border border-border rounded-xl overflow-hidden shadow-xs">
            <div className="flex-1 min-h-0 overflow-auto no-scrollbar">
            <table className="w-full text-left text-xs min-w-[700px] lg:min-w-0 border-separate border-spacing-0">
              <thead className="sticky top-0 z-20 bg-muted/95 backdrop-blur-sm shadow-sm ring-1 ring-border">
                <tr className="text-muted-foreground uppercase text-[9px] font-bold tracking-widest">
                  <th className="px-4 lg:px-6 py-4 font-medium border-b border-border sticky top-0 align-middle">{t('common.date')}</th>
                  <th className="px-4 lg:px-6 py-4 font-medium border-b border-border sticky top-0 align-middle">{t('common.particulars')}</th>
                  <th className="px-4 lg:px-6 py-4 font-medium uppercase border-b border-border sticky top-0 align-middle">{t('common.vchType')}</th>
                  <th className="px-4 lg:px-6 py-4 font-medium uppercase border-b border-border sticky top-0 align-middle">{t('wb.refNo')}</th>
                  <th className="px-4 lg:px-6 py-4 font-medium uppercase border-b border-border sticky top-0 align-middle">{t('wb.serialNo')}</th>
                  <th className="px-4 lg:px-6 py-4 font-medium uppercase text-right border-b border-border sticky top-0 align-middle">{t('common.amount')}</th>
                  <th className="px-4 lg:px-6 py-4 font-medium uppercase text-right border-b border-border sticky top-0 align-middle">{t('common.share')}</th>
                </tr>
              </thead>
              <tbody className="text-foreground/80">
                {vouchers.length === 0 ? (
                  <tr><td colSpan={7} className="px-6 py-10 text-center text-muted-foreground align-middle">{t('daybook.noTransactionsPeriod')}</td></tr>
                ) : paginatedVouchers.map((v, idx) => (
                  <React.Fragment key={v.id}>
                    <tr 
                      className={cn(
                        "border-b border-border/50 hover:bg-muted/80 cursor-pointer group transition-colors border-l-4 border-transparent hover:border-primary",
                        config.enableStripeView && idx % 2 !== 0 && "bg-foreground/[0.06]"
                      )}
                      onClick={() => navigate(`/vouchers/view/${v.id}`)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setContextMenu({
                          isOpen: true,
                          position: { x: e.clientX, y: e.clientY },
                          voucher: v,
                          particulars: getLedgerName(v),
                          amount: v.total_amount,
                          date: v.v_date
                        });
                      }}
                    >
                      <td className="px-4 lg:px-6 py-4 whitespace-nowrap align-middle">{formatReportDate(v.v_date, settings.dateFormat)}</td>
                      <td className="px-4 lg:px-6 py-4 align-middle">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <span className="text-foreground font-bold">
                              {getLedgerName(v)}
                            </span>
                            <ArrowRight className="w-3 h-3 text-gray-700 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                          {config.showInventoryDetails && v.item_names && (
                            <span className="text-[9px] text-muted-foreground uppercase tracking-widest">
                              {v.item_names}
                            </span>
                          )}
                          {config.showNarration && v.narration && (
                            <span className="text-[9px] text-gray-500 italic">({v.narration})</span>
                          )}
                          {config.showEnteredBy && (
                            <span className="text-[8px] text-gray-400 uppercase">{t('common.providedBy')}: {users.find(u => u.uid === v.createdBy)?.displayName || t('daybook.systemUser')}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 lg:px-6 py-4 uppercase text-[10px] text-muted-foreground align-middle">{v.v_type}</td>
                      <td className="px-4 lg:px-6 py-4 tabular-nums align-middle">{formatVoucherNo(v.v_no || v.reference_no)}</td>
                      <td className="px-4 lg:px-6 py-4 tabular-nums text-[10px] text-secondary align-middle">
                        {v.serial_no || v.auto_serial_no || '-'}
                      </td>
                      <td className="px-4 lg:px-6 py-4 text-right text-foreground font-bold tabular-nums align-middle">৳ {formatNumber(v.total_amount)}</td>
                      <td className="px-4 lg:px-6 py-4 text-right align-middle">
                        <div className="flex justify-end items-center gap-1.5">
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleShareWhatsApp(v); }}
                            className="p-1.5 text-emerald-500 hover:bg-emerald-500/10 rounded transition-colors"
                            title={t('wb.whatsappShare')}
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleShareEmail(v); }}
                            className="p-1.5 text-primary hover:bg-primary/10 rounded transition-colors"
                            title={t('wb.emailShare')}
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </button>
                          <button 
                            onClick={(e) => { 
                              e.stopPropagation(); 
                              const rect = e.currentTarget.getBoundingClientRect();
                              setContextMenu({
                                isOpen: true,
                                position: { x: rect.left - 180, y: rect.bottom + 4 },
                                voucher: v,
                                particulars: getLedgerName(v),
                                amount: v.total_amount,
                                date: v.v_date
                              });
                            }}
                            className="p-1.5 text-gray-400 hover:text-foreground hover:bg-muted rounded transition-colors"
                            title={t('daybook.moreActionsTitle')}
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {config.format === 'Detailed' && config.showInventoryDetails && v.inventory && v.inventory.length > 0 && (
                      <tr className="bg-foreground/[0.02] border-b border-border/30">
                        <td colSpan={7} className="px-4 lg:px-12 py-2 align-middle">
                          <table className="w-full text-[10px] text-gray-500">
                            <thead>
                              <tr className="border-b border-border/20 uppercase text-[8px]">
                                <th className="py-1 text-left align-middle">{t('common.nameOfItem')}</th>
                                <th className="py-1 text-left align-middle">{t('common.godown')}</th>
                                <th className="py-1 text-right align-middle">{t('common.quantity')}</th>
                                <th className="py-1 text-right align-middle">{t('common.free')}</th>
                                <th className="py-1 text-right align-middle">{t('common.rate')}</th>
                                <th className="py-1 text-center align-middle">{t('common.per')}</th>
                                <th className="py-1 text-right align-middle">{t('common.discPercent')}</th>
                                <th className="py-1 text-right align-middle">{t('common.taxPercent')}</th>
                                <th className="py-1 text-right align-middle">{t('common.amount')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {v.inventory.map((item: any, iIdx: number) => (
                                <tr key={iIdx} className="border-b border-border/10 last:border-0">
                                  <td className="py-1 align-middle">
                                    <div className="flex flex-col">
                                      <span>{items.find(i => i.id === item.item_id)?.name || t('daybook.unknownItem')}</span>
                                      {config.format === 'Detailed' && config.showInventoryDetails && config.showStockDescriptions && item.description && (
                                        <span className="text-[9px] italic text-gray-400">{item.description}</span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-1 align-middle">{godowns.find(g => g.id === item.godown_id)?.name || '-'}</td>
                                  <td className="py-1 text-right tabular-nums align-middle">{formatQuantity(item.qty, item.unit)}</td>
                                  <td className="py-1 text-right tabular-nums align-middle">{formatQuantity(item.free_qty || 0, item.unit)}</td>
                                  <td className="py-1 text-right tabular-nums align-middle">{formatNumber(item.rate)}</td>
                                  <td className="py-1 text-center align-middle">{item.unit || 'pcs'}</td>
                                  <td className="py-1 text-right tabular-nums align-middle">{item.disc_percent || 0}%</td>
                                  <td className="py-1 text-right tabular-nums align-middle">{item.tax_percent || 0}%</td>
                                  <td className="py-1 text-right font-bold text-foreground/70 tabular-nums align-middle">{formatNumber(item.amount)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
            </div>
          </div>

          {/* Smart Pagination Controls (30 records per page) */}
          {vouchers.length > 0 && (
            <div className="shrink-0 flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-muted/30 border-t border-border mt-4 rounded-xl">
              <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                <span>
                  {t('wb.showingRows')
                    .replace('{from}', String(Math.min((currentPage - 1) * pageSize + 1, vouchers.length)))
                    .replace('{to}', String(Math.min(currentPage * pageSize, vouchers.length)))
                    .replace('{total}', String(vouchers.length))}
                </span>
                <div className="flex items-center gap-1.5 ml-2 border-l border-border pl-3">
                  <span className="text-[10px] uppercase font-sans">{t('wb.rowsPerPage')}:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="px-2 py-0.5 bg-background border border-border rounded-lg text-xs tabular-nums text-foreground focus:outline-hidden cursor-pointer"
                  >
                    <option value={30}>30</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage(prev => Math.max(1, prev - 1));
                    document.getElementById('daybook-report')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  disabled={currentPage === 1}
                  className="p-1.5 rounded border border-border bg-background hover:bg-muted text-foreground disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-xs"
                  title={t('wb.previousPage')}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1)
                    .filter(p => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                    .reduce((acc: (number | string)[], p, idx, arr) => {
                      if (idx > 0 && (p as number) - (arr[idx - 1] as number) > 1) {
                        acc.push('...');
                      }
                      acc.push(p);
                      return acc;
                    }, [])
                    .map((p, pIdx) => (
                      typeof p === 'number' ? (
                        <button
                          key={pIdx}
                          type="button"
                          onClick={() => {
                            setCurrentPage(p);
                            document.getElementById('daybook-report')?.scrollIntoView({ behavior: 'smooth' });
                          }}
                          className={cn(
                            "w-7 h-7 text-xs font-bold rounded flex items-center justify-center transition-colors cursor-pointer",
                            currentPage === p
                              ? "bg-primary text-primary-foreground shadow-xs"
                              : "hover:bg-muted text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {p}
                        </button>
                      ) : (
                        <span key={pIdx} className="px-1 text-xs text-muted-foreground">...</span>
                      )
                    ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage(prev => Math.min(totalPages, prev + 1));
                    document.getElementById('daybook-report')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  disabled={currentPage === totalPages}
                  className="p-1.5 rounded border border-border bg-background hover:bg-muted text-foreground disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-xs"
                  title={t('wb.nextPage')}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
          </>
          )}
        </div>
      </div>
      </div>
        </>
      )}

      <ReportConfigModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        config={config}
        onSave={handleSaveConfig}
        title={t('nav.daybook')}
      />

      <VoucherContextMenu
        isOpen={contextMenu.isOpen}
        position={contextMenu.position}
        onClose={() => setContextMenu(prev => ({ ...prev, isOpen: false, position: null }))}
        voucher={contextMenu.voucher}
        particulars={contextMenu.particulars}
        amount={contextMenu.amount}
        date={contextMenu.date}
        onRefresh={() => fetchVouchers(true)}
        onDeleted={() => fetchVouchers(false)}
      />

      <EnterpriseModal
        isOpen={!!fullPageHtml}
        onClose={() => setFullPageHtml(null)}
        title={t('repWb.fullPagePreviewTitle', {
          report: t('nav.daybook'),
          period: daybookPeriodSubtitle,
        })}
        size="full"
        className="h-[90vh]"
        bodyClassName="p-0 overflow-hidden bg-white"
        headerExtra={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1.5 text-xs font-bold uppercase border border-border bg-card text-foreground hover:bg-muted rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> {t('common.print')}
            </button>
            <button
              type="button"
              onClick={handleDownloadPDF}
              className="px-3 py-1.5 text-xs font-bold uppercase bg-primary text-primary-foreground hover:opacity-90 rounded-lg flex items-center gap-1.5 transition-opacity cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> {t('common.pdf')}
            </button>
          </div>
        }
      >
        {fullPageHtml && (
          <iframe
            title="Daybook Full Page Preview"
            srcDoc={fullPageHtml}
            className="w-full h-full border-0 bg-white"
          />
        )}
      </EnterpriseModal>
    </div>
  );
}
