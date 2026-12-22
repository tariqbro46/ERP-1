import React, { useState, useEffect } from 'react';
import { Search, Printer, Download, FileSpreadsheet, Mail, FileText, Settings as SettingsIcon, Calculator, MoreVertical, RefreshCw } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { cn, formatNumber, formatQuantity, formatVoucherNo, compareLedgerVouchers, parseOptionalDate } from '../lib/utils';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { DEFAULT_PRINT_FOOTER, executePrint, resolveLedgerStreetAddress } from '../utils/printUtils';
import { exportToCSV, exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { printToPDF } from '../utils/pdfExportService';
import { generateLedgerStatementHtml } from '../utils/reports/ledgerStatementReport';
import { normalizeStatementDatePair } from '../utils/reports/financialStatementReports';
import { resolveCompanyLegalIdentity, DEFAULT_APP_BRANDING } from '../constants/appIdentity';
import { DateInput } from './DateInput';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { EditableHeader } from './EditableHeader';
import { ReportConfigModal, sanitizeReportConfig } from './ReportConfigModal';
import { QuickAdjustmentModal } from './QuickAdjustmentModal';
import { ReportConfig } from '../types';
import { VoucherContextMenu } from './TableContextMenu';
import { LedgerStatementWorkbench } from './reports/LedgerStatementWorkbench';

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

export function LedgerStatement() {
  const { user, company } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t } = useLanguage();
  const settings = useSettings();
  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';
  const companyIdentity = resolveCompanyLegalIdentity(settings, company);
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [ledgersLoaded, setLedgersLoaded] = useState(false);
  const [selectedLedger, setSelectedLedger] = useState<string>(() => {
    return searchParams.get('ledgerId') || sessionStorage.getItem('last_selected_ledger_id') || '';
  });
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [showLedgerList, setShowLedgerList] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [startDate, setStartDate] = useState(() => {
    return searchParams.get('from') || sessionStorage.getItem('last_selected_ledger_from') || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toLocaleDateString('en-CA');
  });
  const [endDate, setEndDate] = useState(() => {
    return searchParams.get('to') || sessionStorage.getItem('last_selected_ledger_to') || new Date().toLocaleDateString('en-CA');
  });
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
    if (selectedLedger) {
      sessionStorage.setItem('last_selected_ledger_id', selectedLedger);
    } else {
      sessionStorage.removeItem('last_selected_ledger_id');
    }
  }, [selectedLedger]);

  useEffect(() => {
    if (startDate) {
      sessionStorage.setItem('last_selected_ledger_from', startDate);
    }
  }, [startDate]);

  useEffect(() => {
    if (endDate) {
      sessionStorage.setItem('last_selected_ledger_to', endDate);
    }
  }, [endDate]);
  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [godowns, setGodowns] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);
  const [config, setConfig] = useState<ReportConfig>(DEFAULT_CONFIG);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [openingBalance, setOpeningBalance] = useState(0);
  const [fullPageHtml, setFullPageHtml] = useState<string | null>(null);

  const urlLedgerId = searchParams.get('ledgerId') || '';

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '—';
    const date = parseOptionalDate(dateStr);
    if (!date || Number.isNaN(date.getTime())) return '—';
    const day = date.getDate();
    const month = date.toLocaleString('en-GB', { month: 'short' });
    const year = date.getFullYear().toString().slice(-2);
    return `${day}-${month}-${year}`;
  };

  const ledgerMountedRef = React.useRef(true);
  const ledgerConfigCompanyRef = React.useRef('');
  const ledgerConfigDirtyRef = React.useRef(false);
  const ledgerFetchReqIdRef = React.useRef(0);
  const entriesReqIdRef = React.useRef(0);
  const ledgerMastersEpochRef = React.useRef(0);
  const ledgerLoadedMastersRef = React.useRef<{ companyId: string; items: boolean; godowns: boolean; users: boolean }>({
    companyId: '',
    items: false,
    godowns: false,
    users: false,
  });
  const ledgerMastersInFlightRef = React.useRef<{ companyId: string; items: boolean; godowns: boolean; users: boolean }>({
    companyId: '',
    items: false,
    godowns: false,
    users: false,
  });

  useEffect(() => {
    ledgerMountedRef.current = true;
    return () => {
      ledgerMountedRef.current = false;
    };
  }, []);

  const ensureLedgerScope = (cid: string) => {
    if (ledgerLoadedMastersRef.current.companyId !== cid) {
      ledgerFetchReqIdRef.current += 1;
      ledgerMastersEpochRef.current += 1;
      entriesReqIdRef.current += 1;
      ledgerLoadedMastersRef.current = { companyId: cid, items: false, godowns: false, users: false };
      ledgerMastersInFlightRef.current = { companyId: cid, items: false, godowns: false, users: false };
      setItems([]);
      setGodowns([]);
      setUsers([]);
      setLedgers([]);
      setLedgersLoaded(false);
      setEntries([]);
    }
    return ledgerMastersEpochRef.current;
  };

  useEffect(() => {
    const cid = user?.companyId || '';
    const companyChanged = ledgerConfigCompanyRef.current !== cid;
    if (companyChanged) {
      ledgerConfigCompanyRef.current = cid;
      ledgerConfigDirtyRef.current = false;
    }
    if (isConfigOpen || (ledgerConfigDirtyRef.current && !companyChanged)) {
      return;
    }
    if (settings.ledgerConfig) {
      setConfig(sanitizeReportConfig(settings.ledgerConfig));
    } else {
      setConfig(sanitizeReportConfig({ ...DEFAULT_CONFIG, showRunningBalance: settings.showRunningBalance }));
    }
  }, [user?.companyId, settings.ledgerConfig, settings.showRunningBalance, isConfigOpen]);

  const needLedgerItems =
    config.format === 'Detailed' ||
    Boolean(config.showInventoryDetails) ||
    Boolean(config.showStockDescriptions);
  const needLedgerGodowns = needLedgerItems;
  const needLedgerUsers = Boolean(config.showEnteredBy);

  useEffect(() => {
    async function fetchData() {
      if (!user?.companyId) return;
      const cid = user.companyId;
      const mastersEpoch = ensureLedgerScope(cid);
      const fetchReqId = ++ledgerFetchReqIdRef.current;
      const effCfg =
        settings.ledgerConfig || { ...DEFAULT_CONFIG, showRunningBalance: settings.showRunningBalance };
      const effNeedItems =
        effCfg.format === 'Detailed' ||
        Boolean(effCfg.showInventoryDetails) ||
        Boolean(effCfg.showStockDescriptions);
      const effNeedGodowns = effNeedItems;
      const effNeedUsers = Boolean(effCfg.showEnteredBy);

      const shouldFetchItems =
        effNeedItems &&
        !ledgerLoadedMastersRef.current.items &&
        !ledgerMastersInFlightRef.current.items;
      const shouldFetchGodowns =
        effNeedGodowns &&
        !ledgerLoadedMastersRef.current.godowns &&
        !ledgerMastersInFlightRef.current.godowns;
      const shouldFetchUsers =
        effNeedUsers &&
        !ledgerLoadedMastersRef.current.users &&
        !ledgerMastersInFlightRef.current.users;

      if (shouldFetchItems) ledgerMastersInFlightRef.current.items = true;
      if (shouldFetchGodowns) ledgerMastersInFlightRef.current.godowns = true;
      if (shouldFetchUsers) ledgerMastersInFlightRef.current.users = true;

      try {
        const [lData, iData, gData, uData] = await Promise.all([
          erpService.getLedgers(cid),
          shouldFetchItems ? erpService.getItems(cid) : Promise.resolve(null),
          shouldFetchGodowns ? erpService.getGodowns(cid) : Promise.resolve(null),
          shouldFetchUsers ? erpService.getUsersByCompany(cid) : Promise.resolve(null),
        ]);
        if (ledgerMountedRef.current && mastersEpoch === ledgerMastersEpochRef.current) {
          if (iData !== null) {
            setItems(iData);
            ledgerLoadedMastersRef.current.items = true;
          }
          if (gData !== null) {
            setGodowns(gData);
            ledgerLoadedMastersRef.current.godowns = true;
          }
          if (uData !== null) {
            setUsers(uData);
            ledgerLoadedMastersRef.current.users = true;
          }
        }
        if (
          !ledgerMountedRef.current ||
          fetchReqId !== ledgerFetchReqIdRef.current ||
          mastersEpoch !== ledgerMastersEpochRef.current
        ) {
          return;
        }
        if (lData) {
          setLedgers(lData);
          // Set selected ledger from URL if present
          if (urlLedgerId) {
            setSelectedLedger(urlLedgerId);
            const l = lData.find((l: any) => l.id === urlLedgerId);
            if (l) setLedgerSearch(l.name);
          } else if (selectedLedger) {
            const l = lData.find((l: any) => l.id === selectedLedger);
            if (l) setLedgerSearch(l.name);
          }
        }
        setLedgersLoaded(true);
      } catch (err) {
        if (fetchReqId === ledgerFetchReqIdRef.current) {
          console.error('Error loading ledger statement masters:', err);
        }
      } finally {
        if (mastersEpoch === ledgerMastersEpochRef.current && ledgerMastersInFlightRef.current.companyId === cid) {
          if (shouldFetchItems) ledgerMastersInFlightRef.current.items = false;
          if (shouldFetchGodowns) ledgerMastersInFlightRef.current.godowns = false;
          if (shouldFetchUsers) ledgerMastersInFlightRef.current.users = false;
        }
      }
    }
    fetchData();
  }, [user?.companyId, urlLedgerId]);

  useEffect(() => {
    const cid = user?.companyId;
    if (!cid) return;
    const mastersEpoch = ensureLedgerScope(cid);
    const fetchMissingItems =
      needLedgerItems &&
      !ledgerLoadedMastersRef.current.items &&
      !ledgerMastersInFlightRef.current.items;
    const fetchMissingGodowns =
      needLedgerGodowns &&
      !ledgerLoadedMastersRef.current.godowns &&
      !ledgerMastersInFlightRef.current.godowns;
    const fetchMissingUsers =
      needLedgerUsers &&
      !ledgerLoadedMastersRef.current.users &&
      !ledgerMastersInFlightRef.current.users;
    if (!fetchMissingItems && !fetchMissingGodowns && !fetchMissingUsers) return;

    if (fetchMissingItems) ledgerMastersInFlightRef.current.items = true;
    if (fetchMissingGodowns) ledgerMastersInFlightRef.current.godowns = true;
    if (fetchMissingUsers) ledgerMastersInFlightRef.current.users = true;

    Promise.all([
      fetchMissingItems ? erpService.getItems(cid) : Promise.resolve(null),
      fetchMissingGodowns ? erpService.getGodowns(cid) : Promise.resolve(null),
      fetchMissingUsers ? erpService.getUsersByCompany(cid) : Promise.resolve(null),
    ])
      .then(([iData, gData, uData]) => {
        if (!ledgerMountedRef.current || mastersEpoch !== ledgerMastersEpochRef.current) return;
        if (iData !== null) {
          setItems(iData);
          ledgerLoadedMastersRef.current.items = true;
        }
        if (gData !== null) {
          setGodowns(gData);
          ledgerLoadedMastersRef.current.godowns = true;
        }
        if (uData !== null) {
          setUsers(uData);
          ledgerLoadedMastersRef.current.users = true;
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mastersEpoch === ledgerMastersEpochRef.current && ledgerMastersInFlightRef.current.companyId === cid) {
          if (fetchMissingItems) ledgerMastersInFlightRef.current.items = false;
          if (fetchMissingGodowns) ledgerMastersInFlightRef.current.godowns = false;
          if (fetchMissingUsers) ledgerMastersInFlightRef.current.users = false;
        }
      });
  }, [user?.companyId, needLedgerItems, needLedgerGodowns, needLedgerUsers]);

  const handleSaveConfig = async (newConfig: ReportConfig) => {
    if (!user?.companyId) return;
    try {
      await erpService.updateSettings(user.companyId, { ledgerConfig: newConfig });
      ledgerConfigDirtyRef.current = false;
      setConfig(newConfig);
      setIsConfigOpen(false);
    } catch (err) {
      console.error('Failed to save config:', err);
    }
  };

  const fetchEntries = async () => {
    if (!selectedLedger || !user?.companyId || !startDate || !endDate) {
      setEntries([]);
      return;
    }

    const cid = String(user.companyId).trim();
    const reqId = ++entriesReqIdRef.current;

    const toLocalYmd = (val: any): string => {
      const parsed = parseOptionalDate(val);
      if (!parsed || Number.isNaN(parsed.getTime())) return '';
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };

    const norm = (val: any): string => String(val ?? '').trim().toLowerCase();

    const { effectiveStart, effectiveEnd } = normalizeStatementDatePair(startDate, endDate);
    const queryStart = toLocalYmd(effectiveStart) || effectiveStart;
    const queryEnd = toLocalYmd(effectiveEnd) || effectiveEnd;

    setLoading(true);
    try {
      const targetLedgerId = String(selectedLedger).trim();
      const l = ledgers.find(
        (item) =>
          String(item?.id ?? '').trim() === targetLedgerId ||
          norm(item?.name) === norm(targetLedgerId)
      );
      const selectedLedgerNameLower = norm(l?.name || ledgerSearch);
      const effectiveLedgerId = String(l?.id ?? targetLedgerId).trim();

      const ledgerById = new Map<string, any>();
      ledgers.forEach((ledgerItem) => {
        const lid = String(ledgerItem?.id ?? '').trim();
        if (lid) ledgerById.set(lid, ledgerItem);
      });

      const [data, movementBefore] = await Promise.all([
        erpService.getVoucherWithEntries(cid, effectiveLedgerId, queryStart, queryEnd),
        erpService.getLedgerMovementBeforeDate(cid, effectiveLedgerId, queryStart)
      ]);
      if (reqId !== entriesReqIdRef.current) return;

      setOpeningBalance((l?.opening_balance || 0) + movementBefore);

      const getVoucherLines = (v: any): any[] =>
        Array.isArray(v?.voucher_entries)
          ? v.voucher_entries
          : Array.isArray(v?.entries)
            ? v.entries
            : Array.isArray(v?.ledger_entries)
              ? v.ledger_entries
              : [];

      const readLineAmounts = (line: any) => {
        let debit = Number(line?.debit) || 0;
        let credit = Number(line?.credit) || 0;
        if (debit === 0 && credit === 0) {
          const amt = Number(line?.amount) || 0;
          if (amt !== 0) {
            const side = String(line?.type || line?.dr_cr || line?.drcr || '').trim().toLowerCase();
            if (side === 'cr' || side === 'credit') credit = Math.abs(amt);
            else debit = Math.abs(amt);
          }
        }
        return { debit, credit };
      };

      const lineMatchesTarget = (line: any): boolean => {
        const candidateIds = [
          line?.ledger_id,
          line?.ledgerId,
          line?.account_id,
          line?.accountId,
          line?.party_id,
          line?.partyId,
        ]
          .map((x) => String(x ?? '').trim())
          .filter(Boolean);
        if (candidateIds.includes(effectiveLedgerId) || candidateIds.includes(targetLedgerId)) {
          return true;
        }
        if (selectedLedgerNameLower) {
          const lookupName = candidateIds.map((id) => norm(ledgerById.get(id)?.name));
          const candidateNames = [
            line?.ledger_name,
            line?.ledgerName,
            line?.account_name,
            line?.accountName,
            line?.party_name,
            line?.partyName,
            line?.particulars,
            line?.name,
            ...lookupName,
          ].map(norm);
          if (candidateNames.includes(selectedLedgerNameLower)) {
            return true;
          }
        }
        return false;
      };

      const voucherMatchesTarget = (v: any): boolean => {
        const topIds = [
          v?.partyId,
          v?.party_id,
          v?.partyLedgerId,
          v?.party_ledger_id,
          v?.ledgerId,
          v?.ledger_id,
          v?.accountId,
          v?.account_id,
          v?.supplierId,
          v?.supplier_id,
          v?.customerId,
          v?.customer_id,
        ]
          .map((x) => String(x ?? '').trim())
          .filter(Boolean);
        if (topIds.includes(effectiveLedgerId) || topIds.includes(targetLedgerId)) {
          return true;
        }
        if (selectedLedgerNameLower) {
          const topNames = [
            v?.partyName,
            v?.party_name,
            v?.partyLedgerName,
            v?.party_ledger_name,
            v?.supplierName,
            v?.supplier_name,
            v?.customerName,
            v?.customer_name,
            v?.ledgerName,
            v?.ledger_name,
            v?.ledgers,
          ].map(norm);
          if (topNames.includes(selectedLedgerNameLower)) {
            return true;
          }
        }
        return getVoucherLines(v).some(lineMatchesTarget);
      };

      const matchesCompanyScope = (v: any): boolean => {
        const vCid = String(v?.companyId ?? v?.company_id ?? '').trim();
        return !vCid || vCid === cid;
      };

      const isInDateWindow = (v: any): boolean => {
        const vy = toLocalYmd(v?.v_date || v?.date || v?.voucher_date || v?.createdAt);
        if (!vy) return false;
        return vy >= queryStart && vy <= queryEnd;
      };

      // Merge primary results with already-cached vouchers (0 extra Firestore reads)
      const mergedMap = new Map<string, any>();
      (Array.isArray(data) ? data : []).forEach((v: any) => {
        if (v?.id && matchesCompanyScope(v) && isInDateWindow(v)) {
          mergedMap.set(String(v.id), v);
        }
      });

      const cachedVouchers = erpService.getCachedCollectionSnapshot('vouchers', cid) || [];
      cachedVouchers.forEach((v: any) => {
        const vid = String(v?.id ?? '').trim();
        if (!vid || mergedMap.has(vid)) return;
        if (matchesCompanyScope(v) && isInDateWindow(v) && voucherMatchesTarget(v)) {
          mergedMap.set(vid, v);
        }
      });

      // Fallback only if still empty (uses cached-first targeted range query; zero extra listeners)
      if (mergedMap.size === 0 && erpService.canQueryNetwork()) {
        try {
          const rangeVouchers = await erpService.getVouchersByDateRange(cid, queryStart, queryEnd, false);
          if (reqId !== entriesReqIdRef.current) return;
          (rangeVouchers || []).forEach((v: any) => {
            const vid = String(v?.id ?? '').trim();
            if (!vid || mergedMap.has(vid)) return;
            if (matchesCompanyScope(v) && isInDateWindow(v) && voucherMatchesTarget(v)) {
              mergedMap.set(vid, v);
            }
          });
        } catch {
          // Keep graceful empty result on network/quota fallback
        }
      }

      const mergedVouchers = Array.from(mergedMap.values());

      const processed = mergedVouchers.map((v: any) => {
        const allLines = getVoucherLines(v);
        // Sum all entries for our selected ledger (handles IDs, compound vouchers, and normalized names)
        const matchingEntries = allLines.filter(lineMatchesTarget);
        let totalDebit = 0;
        let totalCredit = 0;
        matchingEntries.forEach((e: any) => {
          const amt = readLineAmounts(e);
          totalDebit += amt.debit;
          totalCredit += amt.credit;
        });

        // If matched via top-level partyId/ledgerId/partyName without attached entry lines, derive side safely
        if (matchingEntries.length === 0 && totalDebit === 0 && totalCredit === 0) {
          const fallbackAmount = Number(v?.total_amount ?? v?.amount ?? 0) || 0;
          const vTypeLower = norm(v?.v_type);
          if (fallbackAmount > 0) {
            if (vTypeLower === 'purchase' || vTypeLower === 'credit note' || vTypeLower === 'receipt') {
              totalCredit = fallbackAmount;
            } else if (vTypeLower === 'sales' || vTypeLower === 'sale' || vTypeLower === 'debit note' || vTypeLower === 'payment') {
              totalDebit = fallbackAmount;
            } else if (Number(v?.debit) || Number(v?.credit)) {
              totalDebit = Number(v?.debit) || 0;
              totalCredit = Number(v?.credit) || 0;
            }
          }
        }

        // Find non-zero opposite/other ledger lines for accurate particulars
        const otherEntries = allLines.filter((e: any) => {
          if (lineMatchesTarget(e)) return false;
          const amt = readLineAmounts(e);
          return amt.debit > 0 || amt.credit > 0;
        });

        const resolveOtherName = (line: any) => {
          const lid = String(line?.ledger_id ?? line?.ledgerId ?? line?.account_id ?? line?.accountId ?? '').trim();
          return (
            String(ledgerById.get(lid)?.name || '').trim() ||
            String(line?.ledger_name || line?.ledgerName || '').trim() ||
            String(line?.account_name || line?.accountName || '').trim() ||
            String(line?.party_name || line?.partyName || '').trim() ||
            String(line?.particulars || '').trim() ||
            String(line?.name || '').trim()
          );
        };

        let particulars = 'Self';
        if (otherEntries.length === 1) {
          particulars = resolveOtherName(otherEntries[0]) || 'Unknown';
        } else if (otherEntries.length > 1) {
          particulars = 'As per details';
        } else {
          const vTypeLower = norm(v?.v_type);
          const fallbackName = [
            v?.cash_bank_ledger_name,
            v?.sales_purchase_ledger_name,
            v?.partyLedgerName,
            v?.party_ledger_name,
            v?.partyName,
            v?.supplierName,
            v?.ledgerName,
            v?.ledger_name,
            v?.particulars,
            vTypeLower === 'purchase' ? 'Purchase A/c' : vTypeLower === 'sales' ? 'Sales A/c' : '',
          ]
            .map((val) => String(val ?? '').trim())
            .find((val) => val && val.toLowerCase() !== selectedLedgerNameLower);
          if (fallbackName) particulars = fallbackName;
        }

        return {
          id: v.id,
          debit: totalDebit,
          credit: totalCredit,
          vouchers: v,
          particulars
        };
      });

      processed.sort(compareLedgerVouchers);
      if (reqId !== entriesReqIdRef.current) return;
      setEntries(processed);
    } catch (err) {
      if (reqId !== entriesReqIdRef.current) return;
      console.error('LedgerStatement Error:', err);
    } finally {
      if (reqId === entriesReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!ledgersLoaded) return;
    fetchEntries();
  }, [selectedLedger, startDate, endDate, ledgersLoaded]);

  useEffect(() => {
    const onRefreshReq = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.companyId || detail.companyId === user?.companyId) {
        if (ledgersLoaded) fetchEntries();
      }
    };
    window.addEventListener('erp_report_refresh_requested', onRefreshReq);
    return () => window.removeEventListener('erp_report_refresh_requested', onRefreshReq);
  }, [user?.companyId, selectedLedger, startDate, endDate, ledgersLoaded]);

  useEffect(() => {
    const onF12 = (e: KeyboardEvent) => {
      if (e.key === 'F12') {
        e.preventDefault();
        setIsConfigOpen(true);
      }
    };
    window.addEventListener('keydown', onF12);
    return () => window.removeEventListener('keydown', onF12);
  }, []);

  const filteredLedgers = ledgers.filter(l => 
    l.name.toLowerCase().includes(ledgerSearch.toLowerCase())
  );

  const handleLedgerSelect = (ledger: any) => {
    setSelectedLedger(ledger.id);
    setLedgerSearch(ledger.name);
    setShowLedgerList(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!showLedgerList) {
      if (e.key === 'ArrowDown') setShowLedgerList(true);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(prev => (prev + 1 >= filteredLedgers.length ? 0 : prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(prev => (prev - 1 < 0 ? filteredLedgers.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0 && activeIndex < filteredLedgers.length) {
        e.preventDefault();
        handleLedgerSelect(filteredLedgers[activeIndex]);
      }
    } else if (e.key === 'Escape') {
      setShowLedgerList(false);
    }
  };

    const currentLedger = ledgers.find(l => l.id === selectedLedger);
    const groupName = currentLedger?.group_name?.toLowerCase() || '';
    const isDebtor = groupName.includes('debtor') || groupName.includes('asset') || groupName.includes('receivable');
    const isCreditor = groupName.includes('creditor') || groupName.includes('liability') || groupName.includes('payable');
    const isExpense = groupName.includes('expense');

    const openingBalanceVal = openingBalance;
    const totalDebit = entries.reduce((sum, e) => sum + (e.debit || 0), 0);
    const totalCredit = entries.reduce((sum, e) => sum + (e.credit || 0), 0);
    
    // Calculate display totals that include opening balance
    const displayOpeningDebit = openingBalance > 0 ? openingBalance : 0;
    const displayOpeningCredit = openingBalance < 0 ? Math.abs(openingBalance) : 0;
    
    const displayTotalDebit = totalDebit + displayOpeningDebit;
    const displayTotalCredit = totalCredit + displayOpeningCredit;

    let runningBalance = openingBalanceVal;

  const generateLedgerReportHtml = () => {
    if (!selectedLedger) return '';
    const cachedUnits = user?.companyId
      ? erpService.getCachedCollectionSnapshot('units', user.companyId) || []
      : [];
    return generateLedgerStatementHtml({
      companyName: companyIdentity.companyName,
      companyAddress: companyIdentity.companyAddress,
      companyEmail: companyIdentity.printEmail || '',
      companyPhone: companyIdentity.printPhone || '',
      companyWebsite: companyIdentity.printWebsite || '',
      companyLogo: companyIdentity.companyLogo,
      vatBinTin: companyIdentity.vatBinTin || '',
      printHeader: settings.showPrintHeader !== false ? companyIdentity.printHeader : '',
      printFooter: companyIdentity.printFooter || settings.printFooter || '',
      showPrintFooter: settings.showPrintFooter !== false,
      softwareFooterText: settings.appIdentity?.softwareFooterText || settings.developerContactText || DEFAULT_APP_BRANDING.softwareFooterText,
      showDeveloperContact: settings.showDeveloperContact !== false,
      reportLayout: settings.reportLayout,
      dateFormat: settings.dateFormat || 'DD-MM-YYYY',
      currencySymbol: settings.baseCurrencySymbol || '৳',
      selectedLedgerId: selectedLedger,
      ledgerName: currentLedger?.name || 'Ledger Account',
      ledgerAddress: resolveLedgerStreetAddress(currentLedger),
      startDate,
      endDate,
      openingBalance,
      entries,
      ledgers,
      items,
      units: cachedUnits,
      users,
      config: {
        format: config.format,
        showNarration: config.showNarration,
        showInventoryDetails: config.showInventoryDetails,
        showEnteredBy: config.showEnteredBy,
        showRunningBalance: config.showRunningBalance,
        enableStripeView: config.enableStripeView,
        showStockDescriptions: config.showStockDescriptions,
        provideStockItemDesc: settings.provideStockItemDesc === true,
        stockItemDescMaxLength:
          settings.systemConfig?.voucherStockItemDescMaxLength ??
          settings.voucherStockItemDescMaxLength ??
          45
      }
    });
  };

  const buildLedgerSpreadsheetPayload = () => {
    const ledgerName = currentLedger?.name || 'Ledger Account';
    const headers = [
      'Date',
      'Particulars',
      'Vch Type',
      'Ref No',
      'Serial No',
      'Debit',
      'Credit',
      ...(config.showRunningBalance ? ['Running Balance'] : [])
    ];

    const rows: Record<string, any>[] = [];
    rows.push({
      date: formatReportDate(startDate, settings.dateFormat),
      particulars: 'Opening Balance',
      vch_type: '',
      ref_no: '',
      serial_no: '',
      debit: openingBalance > 0 ? Number(openingBalance.toFixed(2)) : '',
      credit: openingBalance < 0 ? Number(Math.abs(openingBalance).toFixed(2)) : '',
      ...(config.showRunningBalance
        ? {
            running_balance: `${formatNumber(Math.abs(openingBalance))} ${openingBalance >= 0 ? 'Dr' : 'Cr'}`
          }
        : {})
    });

    let bal = openingBalanceVal;
    entries.forEach((e) => {
      const dr = Number(e.debit || 0);
      const cr = Number(e.credit || 0);
      bal += dr - cr;
      rows.push({
        date: formatReportDate(e.vouchers?.v_date, settings.dateFormat),
        particulars: e.particulars || '',
        vch_type: e.vouchers?.v_type || '',
        ref_no: formatVoucherNo(e.vouchers?.v_no || e.vouchers?.ref_no || e.vouchers?.reference_no),
        serial_no: e.vouchers?.serial_no || e.vouchers?.auto_serial_no || '',
        debit: dr > 0 ? Number(dr.toFixed(2)) : '',
        credit: cr > 0 ? Number(cr.toFixed(2)) : '',
        ...(config.showRunningBalance
          ? { running_balance: `${formatNumber(Math.abs(bal))} ${bal >= 0 ? 'Dr' : 'Cr'}` }
          : {})
      });

      if (config.format === 'Detailed' && e.vouchers?.inventory?.length) {
        e.vouchers.inventory.forEach((inv: any) => {
          const itemObj = items.find(i => i.id === inv.item_id);
          const itemName = itemObj?.name || inv.item_name || 'Item';
          const unitLabel = inv.unit || itemObj?.unit || itemObj?.units?.name || 'Pcs';
          const qtyDisplay = `${formatQuantity(inv.qty, unitLabel)} ${unitLabel}`;
          const itemAmount = Number((inv.amount ?? (Number(inv.qty || 0) * Number(inv.rate || 0))).toFixed(2));
          rows.push({
            date: '',
            particulars: `  • ${itemName} (${qtyDisplay} @ ${formatNumber(inv.rate)} = ${formatNumber(itemAmount)})`,
            vch_type: 'Item',
            ref_no: '',
            serial_no: '',
            debit: '',
            credit: '',
            ...(config.showRunningBalance ? { running_balance: '' } : {})
          });
        });
      }

      if (config.showNarration && e.vouchers?.narration) {
        rows.push({
          date: '',
          particulars: `  Narration: ${e.vouchers.narration}`,
          vch_type: '',
          ref_no: '',
          serial_no: '',
          debit: '',
          credit: '',
          ...(config.showRunningBalance ? { running_balance: '' } : {})
        });
      }

      if (config.showEnteredBy) {
        const creator = users.find(u => u.uid === e.vouchers?.createdBy)?.displayName || 'System';
        rows.push({
          date: '',
          particulars: `  By: ${creator}`,
          vch_type: '',
          ref_no: '',
          serial_no: '',
          debit: '',
          credit: '',
          ...(config.showRunningBalance ? { running_balance: '' } : {})
        });
      }
    });

    const closingLabel = `${formatNumber(Math.abs(bal))} ${bal >= 0 ? 'Dr' : 'Cr'}`;
    const footerRow: Record<string, any> = {
      date: '',
      particulars: 'Grand Total (incl. Opening)',
      vch_type: '',
      ref_no: '',
      serial_no: '',
      debit: Number(displayTotalDebit.toFixed(2)),
      credit: Number(displayTotalCredit.toFixed(2)),
      ...(config.showRunningBalance ? { running_balance: `Closing: ${closingLabel}` } : {})
    };

    const safeLedgerSlug = ledgerName.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || 'Ledger';
    return {
      ledgerName,
      safeLedgerSlug,
      headers,
      rows,
      footerRow,
      closingLabel
    };
  };

  const handlePrint = () => {
    if (!selectedLedger) return;
    const html = generateLedgerReportHtml();
    if (!html) return;
    executePrint(html);
  };

  const handleDownloadExcel = () => {
    if (!selectedLedger) return;
    const payload = buildLedgerSpreadsheetPayload();
    exportStructuredExcel({
      fileName: `Ledger_Statement_${payload.safeLedgerSlug}_${startDate}_to_${endDate}`,
      sheetName: 'Ledger Statement',
      title: `Ledger Statement - ${payload.ledgerName}`,
      subtitle: `Period: ${formatReportDate(startDate, settings.dateFormat)} to ${formatReportDate(endDate, settings.dateFormat)}${currentLedger?.address ? ` | Address: ${currentLedger.address}` : ''}`,
      headers: payload.headers,
      rows: payload.rows,
      footerRow: payload.footerRow,
      settings,
      company
    });
  };

  const handleDownloadCSV = () => {
    if (!selectedLedger) return;
    const payload = buildLedgerSpreadsheetPayload();
    exportToCSV(
      `Ledger_Statement_${payload.safeLedgerSlug}_${startDate}_to_${endDate}`,
      `Ledger Statement: ${payload.ledgerName} (${formatReportDate(startDate, settings.dateFormat)} to ${formatReportDate(endDate, settings.dateFormat)})`,
      [...payload.rows, payload.footerRow],
      payload.headers,
      settings,
      company
    );
  };

  const handleDownloadPDF = () => {
    if (!selectedLedger) return;
    const html = generateLedgerReportHtml();
    if (!html) return;
    const ledgerName = (currentLedger?.name || 'Ledger').replace(/\s+/g, '_');
    const safeTitleName = currentLedger?.name || 'Ledger Account';
    printToPDF({
      title: `Ledger Statement: ${safeTitleName}`,
      subtitle: `Period: ${formatReportDate(startDate, settings.dateFormat)} to ${formatReportDate(endDate, settings.dateFormat)}`,
      fileName: `Ledger_Statement_${ledgerName}_${startDate}_to_${endDate}`,
      htmlContent: html,
      settings,
      company,
      orientation: 'portrait',
      fitToOnePageIfClose: true
    });
  };

  const handleEmailReport = () => {
    if (!selectedLedger) return;
    const payload = buildLedgerSpreadsheetPayload();
    shareReportViaEmail({
      title: `Ledger Statement - ${payload.ledgerName}`,
      subtitle: `Period: ${formatReportDate(startDate, settings.dateFormat)} to ${formatReportDate(endDate, settings.dateFormat)}`,
      settings,
      company,
      summaryLines: [
        `Ledger Account: ${payload.ledgerName}`,
        `Opening Balance: ${formatNumber(Math.abs(openingBalance))} ${openingBalance >= 0 ? 'Dr' : 'Cr'}`,
        `Period Debit Total: ${formatNumber(totalDebit)}`,
        `Period Credit Total: ${formatNumber(totalCredit)}`,
        `Closing Balance: ${payload.closingLabel}`,
        `Transactions Count: ${entries.length}`
      ]
    });
  };

  const handleFullPageView = () => {
    const html = generateLedgerReportHtml();
    if (!html) return;
    setFullPageHtml(html);
  };

  const toggleStripeView = () => {
    handleSaveConfig({ ...config, enableStripeView: !config.enableStripeView });
  };

  const sharedModals = (
    <>
      <ReportConfigModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        config={config}
        onSave={handleSaveConfig}
        title={t('ledger.statement')}
      />

      {selectedLedger && (
        <QuickAdjustmentModal
          isOpen={showAdjustmentModal}
          onClose={() => setShowAdjustmentModal(false)}
          onSuccess={() => {
            fetchEntries();
            async function refreshLedgers() {
              if (!user?.companyId) return;
              const data = await erpService.getLedgers(user.companyId);
              if (data) setLedgers(data);
            }
            refreshLedgers();
          }}
          partyLedgerId={selectedLedger}
          partyName={currentLedger?.name || ''}
          currentBalance={runningBalance}
        />
      )}

      <VoucherContextMenu
        isOpen={contextMenu.isOpen}
        position={contextMenu.position}
        onClose={() => setContextMenu(prev => ({ ...prev, isOpen: false, position: null }))}
        voucher={contextMenu.voucher}
        particulars={contextMenu.particulars}
        amount={contextMenu.amount}
        date={contextMenu.date}
        onRefresh={fetchEntries}
        onDeleted={fetchEntries}
      />

      <EnterpriseModal
        isOpen={!!fullPageHtml}
        onClose={() => setFullPageHtml(null)}
        title={`${t('ledgerWb.fullPagePreview')} — ${currentLedger?.name || t('ledger.statement')}`}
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
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
          </div>
        }
      >
        {fullPageHtml && (
          <iframe
            title="Ledger Statement Full Page Preview"
            srcDoc={fullPageHtml}
            className="w-full h-full border-0 bg-white"
          />
        )}
      </EnterpriseModal>
    </>
  );

  if (isWorkbenchMode) {
    return (
      <>
        <LedgerStatementWorkbench
          ledgers={ledgers}
          selectedLedger={selectedLedger}
          ledgerSearch={ledgerSearch}
          onLedgerSearchChange={(val) => {
            setLedgerSearch(val);
            if (!val) setSelectedLedger('');
          }}
          onSelectLedger={handleLedgerSelect}
          startDate={startDate}
          endDate={endDate}
          onStartDateChange={setStartDate}
          onEndDateChange={setEndDate}
          entries={entries}
          items={items}
          users={users}
          openingBalance={openingBalance}
          config={config}
          loading={loading}
          dateFormat={settings.dateFormat}
          isModalOpen={isConfigOpen || showAdjustmentModal || Boolean(fullPageHtml) || contextMenu.isOpen}
          onRefresh={fetchEntries}
          onOpenConfig={() => setIsConfigOpen(true)}
          onToggleStripeView={toggleStripeView}
          onOpenAdjustment={() => setShowAdjustmentModal(true)}
          onFullPageView={handleFullPageView}
          onPrint={handlePrint}
          onDownloadExcel={handleDownloadExcel}
          onDownloadCSV={handleDownloadCSV}
          onDownloadPDF={handleDownloadPDF}
          onEmailReport={handleEmailReport}
          onOpenVoucher={(voucherId) => navigate(`/vouchers/view/${voucherId}`)}
          onOpenContextMenu={(payload) =>
            setContextMenu({
              isOpen: true,
              position: payload.position,
              voucher: payload.voucher,
              particulars: payload.particulars,
              amount: payload.amount,
              date: payload.date,
            })
          }
        />
        {sharedModals}
      </>
    );
  }

  return (
    <div className={cn(
      "h-screen flex flex-col transition-colors overflow-hidden",
      settings.reportsPageUiStyle === 'modern' ? "bg-muted/30" : "bg-background"
    )}>
      {/* Fixed Header Section */}
      <div className={cn(
        "flex-none border-b shadow-sm px-4 lg:px-6 py-4 space-y-4 z-30",
        settings.reportsPageUiStyle === 'modern'
          ? "bg-card/95 backdrop-blur-md border-border"
          : "bg-background border-border"
      )}>
        {/* Line 1: Search box and From-to date picker in 1 line */}
        <div className="flex flex-col md:flex-row items-end gap-4 w-full">
          {/* Search box */}
          <div className="flex-1 w-full relative">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
              <input
                type="text"
                placeholder={t('ledger.searchLedgers')}
                value={ledgerSearch || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setLedgerSearch(val);
                  if (!val) {
                    setSelectedLedger('');
                  }
                  setShowLedgerList(true);
                  setActiveIndex(-1);
                }}
                onKeyDown={handleKeyDown}
                onFocus={() => setShowLedgerList(true)}
                className="w-full bg-muted/40 border border-border text-foreground pl-11 pr-4 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all rounded-lg"
              />
            </div>
            
            {showLedgerList && ledgerSearch && (
              <div className="absolute z-50 w-full mt-1 bg-card border border-border shadow-xl max-h-60 overflow-y-auto rounded-xl">
                {filteredLedgers.length > 0 ? (
                  filteredLedgers.map((l, idx) => (
                    <button
                      key={l.id}
                      onClick={() => handleLedgerSelect(l)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={cn(
                        "w-full text-left px-4 py-3 text-sm text-foreground hover:bg-muted/60 border-b border-border/50 last:border-none transition-colors",
                        activeIndex === idx && "bg-primary/10 text-primary"
                      )}
                    >
                      {l.name}
                    </button>
                  ))
                ) : (
                  <div className="px-4 py-3 text-sm text-muted-foreground">{t('ledgerWb.noMatchingLedgers')}</div>
                )}
              </div>
            )}
            {showLedgerList && (
              <div 
                data-modal-ignore="true"
                className="fixed inset-0 z-40" 
                onClick={() => setShowLedgerList(false)}
              />
            )}
          </div>

          {/* From-to date picker */}
          <div className="flex items-center gap-2 w-full md:w-auto md:shrink-0">
            <div className="w-full sm:w-40">
              <DateInput
                label={t('common.from')}
                value={startDate}
                onChange={setStartDate}
                className="w-full"
              />
            </div>
            <div className="w-full sm:w-40">
              <DateInput
                label={t('common.to')}
                value={endDate}
                onChange={setEndDate}
                className="w-full"
              />
            </div>
          </div>
        </div>

        {/* Line 2: Other buttons aligned right */}
        <div className="flex flex-wrap gap-2 justify-end items-center w-full">
          {/* Adjust Button */}
          <button 
            onClick={() => setShowAdjustmentModal(true)}
            disabled={!selectedLedger}
            className="px-3 py-2 bg-primary/10 border border-primary/20 rounded-lg text-primary hover:bg-primary hover:text-primary-foreground transition-all flex items-center justify-center gap-2 disabled:opacity-50 text-[10px] font-bold uppercase tracking-widest cursor-pointer"
            title={t('ledgerWb.adjust')}
          >
            <Calculator className="w-3.5 h-3.5" /> {t('ledgerWb.adjust')}
          </button>

          {/* Configure Button */}
          <button 
            onClick={() => setIsConfigOpen(true)}
            className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 text-[10px] font-bold uppercase cursor-pointer"
            title={t('ledgerWb.configureF12')}
          >
            <SettingsIcon className="w-3 h-3" /> {t('ledgerWb.configureF12')}
          </button>

          {/* Refresh Button */}
          <button 
            onClick={fetchEntries}
            disabled={loading || !selectedLedger}
            className="p-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex justify-center disabled:opacity-50 cursor-pointer"
            title={t('wb.refresh')}
          >
            <RefreshCw className={cn("w-4 h-4", loading && "animate-spin")} />
          </button>

          {/* Print Button */}
          <button 
            onClick={handlePrint}
            disabled={!selectedLedger}
            className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 disabled:opacity-50 text-[10px] font-bold uppercase cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            {t('common.print')}
          </button>

          {/* Excel (.xlsx Primary) Button */}
          <button
            onClick={handleDownloadExcel}
            disabled={!selectedLedger}
            className="px-3 py-2 border border-border rounded-lg text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-600 hover:text-white transition-colors flex items-center gap-2 disabled:opacity-50 text-[10px] font-bold uppercase cursor-pointer"
            title={t('wb.exportExcel')}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> EXCEL
          </button>

          {/* CSV Button */}
          <button 
            onClick={handleDownloadCSV}
            disabled={!selectedLedger}
            className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 disabled:opacity-50 text-[10px] font-bold uppercase cursor-pointer"
            title={t('ledgerWb.exportCsv')}
          >
            <Download className="w-3 h-3" /> CSV
          </button>

          {/* PDF Button */}
          <button 
            onClick={handleDownloadPDF}
            disabled={!selectedLedger}
            className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 disabled:opacity-50 text-[10px] font-bold uppercase cursor-pointer"
            title={t('wb.printPdf')}
          >
            <Download className="w-3 h-3" /> {t('wb.printPdf')}
          </button>

          {/* Email Button */}
          <button
            onClick={handleEmailReport}
            disabled={!selectedLedger}
            className="px-3 py-2 bg-card border border-border rounded-lg text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 disabled:opacity-50 text-[10px] font-bold uppercase cursor-pointer"
            title={t('wb.emailReport')}
          >
            <Mail className="w-3.5 h-3.5" /> {t('common.email')}
          </button>

          {/* Full Page View Button */}
          <button 
            onClick={handleFullPageView}
            disabled={!selectedLedger}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-[10px] font-bold uppercase tracking-widest hover:opacity-90 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" /> {t('wb.fullPageView')}
          </button>
        </div>
      </div>

      {/* Report Content Section */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-0 scroll-smooth">
        <div className={cn(
          "p-4 lg:p-6 space-y-6 min-h-full flex flex-col",
          settings.reportLayout === 'Layout 2' ? "bg-white" : "bg-background"
        )}>
          {selectedLedger && loading ? (
            <SkeletonLoader type="table" pageKey="ledgers" isFullPage={false} />
          ) : (
          <div id="ledger-report" className={cn(
            "bg-card border border-border relative flex-1 flex flex-col",
            settings.reportLayout === 'Layout 2' ? "bg-white text-black p-8 min-h-[800px] pb-32" : "rounded-xl overflow-hidden shadow-xs"
          )}>
          {settings.reportLayout === 'Layout 2' && (
            <div className="relative text-center mb-6 border-b-2 border-black pb-4">
              {companyIdentity.companyName && (
                <h2 className="text-xl font-bold uppercase text-black">{companyIdentity.companyName}</h2>
              )}
              {companyIdentity.companyAddress && (
                <p className="text-xs text-black whitespace-pre-line">{companyIdentity.companyAddress}</p>
              )}
              {companyIdentity.vatBinTin && (
                <p className="text-[10px] text-black">VAT/BIN/TIN: {companyIdentity.vatBinTin}</p>
              )}
              {(companyIdentity.printPhone || companyIdentity.printEmail) && (
                <p className="text-[10px] text-black">
                  {[companyIdentity.printPhone ? `Phone: ${companyIdentity.printPhone}` : '', companyIdentity.printEmail ? `E-Mail : ${companyIdentity.printEmail}` : ''].filter(Boolean).join(' | ')}
                </p>
              )}

              <div className="mt-4">
                <h3 className="text-lg font-bold text-black">{currentLedger?.name}</h3>
                {currentLedger?.address && <p className="text-xs text-black">{currentLedger.address}</p>}
                <p className="text-xs font-bold text-black border-t border-black/10 mt-1 pt-1">{formatReportDate(startDate, settings.dateFormat)} to {formatReportDate(endDate, settings.dateFormat)}</p>
              </div>
            </div>
          )}
          <div className="flex-1 min-h-0">
            <table className={cn(
              "w-full text-left text-xs min-w-[700px] border-separate border-spacing-0 h-full",
              settings.reportLayout === 'Layout 2' ? "border-y border-black table-fixed" : ""
            )}>
              <thead className={cn(
                "sticky top-0 z-20 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.1)]",
                settings.reportLayout === 'Layout 2' ? "bg-white" : "bg-card"
              )}>
              <tr className={cn(
                "border-b border-border text-muted-foreground uppercase bg-muted/50",
                settings.reportLayout === 'Layout 2' && "border-y-2 border-black text-black font-bold bg-white"
              )}>
                <th className={cn("px-6 py-4 font-medium border-b border-border align-middle", settings.reportLayout === 'Layout 2' ? "w-[12%] border-black" : "w-[120px]")}>{t('common.date')}</th>
                <th className={cn("px-6 py-4 font-medium border-b border-border align-middle", settings.reportLayout === 'Layout 2' ? "w-[28%] border-black" : "")}>{t('ledger.particulars')}</th>
                <th className={cn("px-6 py-4 font-medium border-b border-border align-middle", settings.reportLayout === 'Layout 2' ? "w-[10%] border-black" : "")}>{t('ledger.vchType')}</th>
                <th className={cn("px-6 py-4 font-medium border-b border-border align-middle", settings.reportLayout === 'Layout 2' ? "w-[10%] border-black" : "")}>{t('ledgerWb.refNo')}</th>
                <th className={cn("px-6 py-4 font-medium border-b border-border align-middle", settings.reportLayout === 'Layout 2' ? "w-[6%] border-black" : "")}>{t('ledgerWb.serialNo')}</th>
                <th className={cn("px-6 py-4 font-medium text-right border-b border-border align-middle", settings.reportLayout === 'Layout 2' ? "w-[10%] border-black" : "")}>{t('reports.debit')}</th>
                <th className={cn("px-6 py-4 font-medium text-right border-b border-border align-middle", settings.reportLayout === 'Layout 2' ? "w-[10%] border-black" : "")}>{t('reports.credit')}</th>
                {config.showRunningBalance && (
                  <th className={cn("px-6 py-4 font-medium text-right border-b border-border align-middle", settings.reportLayout === 'Layout 2' ? "w-[14%] border-black" : "")}>{t('ledger.runningBalance')}</th>
                )}
              </tr>
            </thead>
            <tbody className={cn(
              "text-foreground/80",
              settings.reportLayout === 'Layout 2' && "text-black"
            )}>
              {!selectedLedger ? (
                <tr><td colSpan={config.showRunningBalance ? 8 : 7} className="px-6 py-10 text-center text-muted-foreground align-middle">{t('ledger.selectToView')}</td></tr>
              ) : (
                <>
                  {/* Opening Balance Row */}
                  {(() => {
                    let rowCounter = 1;
                    const openingBalanceRowIsStripe = config.enableStripeView && rowCounter % 2 !== 0;
                    rowCounter++;
                    
                    return (
                      <>
                        <tr className={cn(
                          "border-b border-border/50 bg-muted/20 font-bold italic hover:bg-muted/80 cursor-pointer border-l-4 border-transparent hover:border-primary transition-colors",
                          settings.reportLayout === 'Layout 2' && "bg-white border-black text-black border",
                          settings.reportLayout === 'Layout 2' && openingBalanceRowIsStripe && "bg-[#F3F4F6]"
                        )}>
                          <td className={cn("px-6 py-4 align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}>{formatReportDate(startDate, settings.dateFormat)}</td>
                          <td className={cn("px-6 py-4 align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}>{t('ledger.openingBalance')}</td>
                          <td className={cn("px-6 py-4 align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}></td>
                          <td className={cn("px-6 py-4 align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}></td>
                          <td className={cn("px-6 py-4 align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}></td>
                          <td className={cn("px-6 py-4 text-right tabular-nums align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}>
                            {openingBalance > 0 ? formatNumber(openingBalance) : ''}
                          </td>
                          <td className={cn("px-6 py-4 text-right tabular-nums align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}>
                            {openingBalance < 0 ? formatNumber(Math.abs(openingBalance)) : ''}
                          </td>
                          {config.showRunningBalance && (
                            <td className={cn("px-6 py-4 text-right text-foreground tabular-nums align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}>
                            </td>
                          )}
                        </tr>

                        {entries.length === 0 ? (
                          <tr><td colSpan={config.showRunningBalance ? 8 : 7} className="px-6 py-10 text-center text-muted-foreground italic">{t('ledger.noTransactions')}</td></tr>
                        ) : entries.map((e, idx) => {
                          runningBalance += (e.debit || 0) - (e.credit || 0);
                          const currentBalance = runningBalance;
                          
                          const mainRowIsStripe = config.enableStripeView && rowCounter % 2 !== 0;
                          rowCounter++;

                          return (
                            <React.Fragment key={e.id}>
                              <tr 
                                className={cn(
                                  "border-b border-border/50 hover:bg-muted/80 transition-colors cursor-pointer group border-l-4 border-transparent hover:border-primary",
                                  config.enableStripeView && settings.reportLayout !== 'Layout 2' && idx % 2 !== 0 && "bg-foreground/[0.06]",
                                  settings.reportLayout === 'Layout 2' && "bg-white text-black border-black/10 hover:bg-gray-50",
                                  settings.reportLayout === 'Layout 2' && mainRowIsStripe && "bg-[#F3F4F6]"
                                )}
                                onClick={() => navigate(`/vouchers/view/${e.id}`)}
                                onContextMenu={(eEvent) => {
                                  eEvent.preventDefault();
                                  setContextMenu({
                                    isOpen: true,
                                    position: { x: eEvent.clientX, y: eEvent.clientY },
                                    voucher: e.vouchers || { id: e.id, v_type: e.vouchers?.v_type, total_amount: (e.debit || e.credit || 0) },
                                    particulars: e.particulars,
                                    amount: e.debit || e.credit || 0,
                                    date: e.vouchers?.v_date
                                  });
                                }}
                              >
                                <td className={cn("px-6 py-4 whitespace-nowrap align-middle", settings.reportLayout === 'Layout 2' ? "text-black" : "text-foreground")}>{formatReportDate(e.vouchers?.v_date, settings.dateFormat)}</td>
                                <td className="px-6 py-4 align-middle">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className={cn("font-bold", settings.reportLayout === 'Layout 2' ? "text-black" : "text-foreground")}>
                                      {settings.reportLayout === 'Layout 2' ? `${e.debit > 0 ? 'Dr' : 'Cr'} ` : ''}{e.particulars}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        const rect = ev.currentTarget.getBoundingClientRect();
                                        setContextMenu({
                                          isOpen: true,
                                          position: { x: rect.left, y: rect.bottom + 4 },
                                          voucher: e.vouchers || { id: e.id, v_type: e.vouchers?.v_type, total_amount: (e.debit || e.credit || 0) },
                                          particulars: e.particulars,
                                          amount: e.debit || e.credit || 0,
                                          date: e.vouchers?.v_date
                                        });
                                      }}
                                      className="opacity-0 group-hover:opacity-100 p-1 hover:bg-muted/80 rounded transition-all text-muted-foreground hover:text-foreground shrink-0"
                                      title="Actions (Right-click)"
                                    >
                                      <MoreVertical className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                                <td className={cn("px-6 py-4 uppercase text-[10px] align-middle", settings.reportLayout === 'Layout 2' ? "text-black" : "text-muted-foreground")}>{e.vouchers?.v_type}</td>
                                <td className={cn("px-6 py-4 text-[10px] tabular-nums align-middle", settings.reportLayout === 'Layout 2' ? "text-black" : "text-foreground")}>
                                  {formatVoucherNo(e.vouchers?.v_no || e.vouchers?.ref_no || e.vouchers?.reference_no)}
                                </td>
                                <td className={cn("px-6 py-4 tabular-nums text-[10px] align-middle", settings.reportLayout === 'Layout 2' ? "text-black" : "text-foreground")}>
                                  {e.vouchers?.serial_no || e.vouchers?.auto_serial_no || '-'}
                                </td>
                                <td className={cn("px-6 py-4 text-right tabular-nums align-middle", settings.reportLayout === 'Layout 2' ? "text-black" : "text-foreground")}>{e.debit > 0 ? e.debit.toLocaleString(undefined, { minimumFractionDigits: 2 }) : '-'}</td>
                                <td className={cn("px-6 py-4 text-right tabular-nums align-middle", settings.reportLayout === 'Layout 2' ? "text-black" : "text-foreground")}>{e.credit > 0 ? e.credit.toLocaleString(undefined, { minimumFractionDigits: 2 }) : '-'}</td>
                                {config.showRunningBalance && (
                                  <td className={cn("px-6 py-4 text-right font-bold tabular-nums align-middle", settings.reportLayout === 'Layout 2' ? "text-black" : "text-foreground")}>
                                    {Math.abs(currentBalance).toLocaleString(undefined, { minimumFractionDigits: 2 })} {currentBalance >= 0 ? 'Dr' : 'Cr'}
                                  </td>
                                )}
                              </tr>
                              {config.format === 'Detailed' && config.showInventoryDetails && e.vouchers?.inventory && e.vouchers.inventory.map((item: any, iIdx: number) => {
                                const invRowIsStripe = config.enableStripeView && rowCounter % 2 !== 0;
                                rowCounter++;
                                const unitLabel = item.unit || 'Pcs';
                                return (
                                  <tr key={`inv-${idx}-${iIdx}`} className={cn(
                                    "border-b border-border/50",
                                    settings.reportLayout === 'Layout 2' && "bg-white text-black",
                                    settings.reportLayout === 'Layout 2' && invRowIsStripe && "bg-[#F3F4F6]"
                                  )}>
                                    <td className="align-middle"></td>
                                    <td className="px-6 py-1 pl-10 align-middle">
                                      <div className="flex flex-col">
                                        <div className="flex justify-between items-center gap-4">
                                          <span className="text-[11px] font-medium">{items.find(i => i.id === item.item_id)?.name || item.item_name}</span>
                                          <span className="text-[10px] text-muted-foreground tabular-nums whitespace-nowrap">{formatQuantity(item.qty, unitLabel)} {unitLabel}</span>
                                        </div>
                                        {config.format === 'Detailed' && config.showInventoryDetails && config.showStockDescriptions && item.description && (
                                          <span className="text-[9px] italic text-muted-foreground">{item.description}</span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="align-middle"></td>
                                    <td className="align-middle"></td>
                                    <td className="align-middle"></td>
                                    <td className="px-6 py-1 text-right text-[11px] tabular-nums text-muted-foreground italic align-middle">
                                      {formatNumber(item.rate)}
                                    </td>
                                    <td className="px-6 py-1 text-right text-[11px] tabular-nums align-middle">
                                      {formatNumber(item.amount ?? (Number(item.qty || 0) * Number(item.rate || 0)))}
                                    </td>
                                    {config.showRunningBalance && <td className="align-middle"></td>}
                                  </tr>
                                );
                              })}
                              {config.showNarration && e.vouchers?.narration && (() => {
                                const narrationRowIsStripe = config.enableStripeView && rowCounter % 2 !== 0;
                                rowCounter++;
                                return (
                                  <tr className={cn(
                                    "border-b border-border/50",
                                    settings.reportLayout === 'Layout 2' && "bg-white text-black",
                                    settings.reportLayout === 'Layout 2' && narrationRowIsStripe && "bg-[#F3F4F6]"
                                  )}>
                                    <td className="align-middle"></td>
                                    <td colSpan={config.showRunningBalance ? 7 : 6} className={cn("px-6 py-1 pl-10 italic text-[10px] align-middle", settings.reportLayout === 'Layout 2' ? "text-black" : "text-muted-foreground")}>
                                      {e.vouchers.narration}
                                    </td>
                                  </tr>
                                );
                              })()}
                              {config.showEnteredBy && (() => {
                                const enteredByRowIsStripe = config.enableStripeView && rowCounter % 2 !== 0;
                                rowCounter++;
                                return (
                                  <tr className={cn(
                                    "border-b border-border/50",
                                    settings.reportLayout === 'Layout 2' && "bg-white text-black",
                                    settings.reportLayout === 'Layout 2' && enteredByRowIsStripe && "bg-[#F3F4F6]"
                                  )}>
                                    <td className="align-middle"></td>
                                    <td colSpan={config.showRunningBalance ? 7 : 6} className="px-6 py-1 pl-16 uppercase text-[8px] text-muted-foreground align-middle">
                                      {t('ledgerWb.byUser')}: {users.find(u => u.uid === e.vouchers?.createdBy)?.displayName || t('ledgerWb.systemUser')}
                                    </td>
                                  </tr>
                                );
                              })()}
                            </React.Fragment>
                          );
                        })}
                  
                  <tr className={cn(
                    "border-t border-border font-bold",
                    settings.reportLayout === 'Layout 2' ? "bg-white text-black border border-black shadow-[0_-2px_10px_-3px_rgba(0,0,0,0.1)]" : "bg-muted/40 shadow-[0_-2px_4px_rgba(0,0,0,0.05)]"
                  )}>
                    <td className={cn("px-6 py-4 align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}></td>
                    <td className={cn("px-6 py-4 align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}>{t('common.grandTotal')}</td>
                    <td className={cn("px-6 py-4 align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}></td>
                    <td className={cn("px-6 py-4 align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}></td>
                    <td className={cn("px-6 py-4 align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}></td>
                    <td className={cn("px-6 py-4 text-right tabular-nums align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}>
                      {displayTotalDebit > 0 ? formatNumber(displayTotalDebit) : ''}
                    </td>
                    <td className={cn("px-6 py-4 text-right tabular-nums align-middle", settings.reportLayout === 'Layout 2' && "border border-black")}>
                      {displayTotalCredit > 0 ? formatNumber(displayTotalCredit) : ''}
                    </td>
                    {config.showRunningBalance && (
                      <td className={cn("px-6 py-4 text-right text-foreground font-bold bg-muted/10 tabular-nums align-middle", settings.reportLayout === 'Layout 2' && "border border-black bg-white")}>
                      </td>
                    )}
                  </tr>

                  {/* Totals Row Removed as requested */}
                </>
              );
            })()}
          </>
        )}
      </tbody>
          </table>
          {settings.reportLayout === 'Layout 2' && (
            <div className="absolute bottom-4 left-8 right-8 text-center border-t border-gray-100 pt-4">
              {settings.showPrintFooter !== false && (
                <p className="text-[10px] text-gray-600">
                  {String(companyIdentity.printFooter || settings.printFooter || '').trim() || DEFAULT_PRINT_FOOTER}
                </p>
              )}
              {settings.showDeveloperContact && (
                <p 
                  className={cn(
                    "text-[8px] text-gray-400 mt-1 whitespace-pre-line",
                    settings.developerContactAlignment === 'left' ? "text-left" : settings.developerContactAlignment === 'right' ? "text-right" : "text-center"
                  )}
                >
                  {settings.appIdentity?.softwareFooterText || settings.developerContactText || DEFAULT_APP_BRANDING.softwareFooterText}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
          )}

      {sharedModals}
    </div>
  </div>
</div>
);
}
