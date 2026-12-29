import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Printer,
  Download,
  Mail,
  Edit,
  Trash2,
  Loader2,
  User,
  FileText,
  AlertTriangle,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import {
  formatCurrency,
  formatNumber,
  formatQuantity,
  formatVoucherNo,
  getDailyDatabaseResetCountdown,
  isQuotaLimitErrorLike,
  containsDatabaseVendorName,
  parseOptionalDate,
  type DailyResetCountdown,
} from '../lib/utils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { normalizeVoucherForExport, printUtils, resolveLedgerStreetAddress, type VoucherExportLookups } from '../utils/printUtils';
import { shareReportViaEmail } from '../utils/exportUtils';
import { pdfExportService } from '../utils/pdfExportService';
import { EditableHeader } from './EditableHeader';
import { useNotification } from '../contexts/NotificationContext';
import { DEFAULT_APP_BRANDING, resolveCompanyLegalIdentity } from '../constants/appIdentity';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { containVoucherTab } from './voucher/types';

function isDailyUsageLimitActive(company: any, user: any, isSuperAdmin: boolean): boolean {
  try {
    if (typeof erpService.isQuotaCooldownActive === 'function' && erpService.isQuotaCooldownActive()) {
      return true;
    }
  } catch (err) {
    console.debug('[VoucherDetail:quota] cooldown check failed:', err);
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const cooldownUntil = Number(localStorage.getItem('erp_quota_cooldown_until') || '0');
      if (cooldownUntil > Date.now()) {
        return true;
      }
    }
  } catch (err) {
    console.debug('[VoucherDetail:quota] localStorage cooldown read failed:', err);
  }

  if (isSuperAdmin) return false;

  const companyLimit = company?.quotaLimit !== undefined ? Number(company.quotaLimit) : 10000;
  const isUnlimited = companyLimit === -1;

  const userLimit = user?.quotaLimit !== undefined ? Number(user.quotaLimit) : undefined;
  const userUsed = Number(user?.quotaUsed || 0);
  if (userLimit !== undefined && userLimit > 0 && userUsed >= userLimit) {
    return true;
  }

  if (isUnlimited) return false;

  if (company && company.quotaUsed !== undefined) {
    const companyUsed = Number(company.quotaUsed || 0);
    if (companyLimit > 0 ? companyUsed >= companyLimit : companyUsed > 0) {
      return true;
    }
  }

  try {
    if (typeof erpService.isQuotaExceeded === 'function' && erpService.isQuotaExceeded(company?.id)) {
      return true;
    }
  } catch (err) {
    console.debug('[VoucherDetail:quota] exceeded check failed:', err);
  }

  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('company_quota_exceeded') === 'true') {
      return true;
    }
  } catch (err) {
    console.debug('[VoucherDetail:quota] localStorage exceeded read failed:', err);
  }

  return false;
}

export function VoucherDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, company, isSuperAdmin } = useAuth();
  const { t, language } = useLanguage();
  const { showNotification } = useNotification();
  const settings = useSettings();
  const legal = resolveCompanyLegalIdentity(settings, company);
  const appDisplayName = settings.appIdentity?.appName || DEFAULT_APP_BRANDING.appName;
  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const workbenchRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  const [loading, setLoading] = useState(true);
  const [voucher, setVoucher] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [isQuotaFetchBlocked, setIsQuotaFetchBlocked] = useState(false);
  const [quotaLimitActive, setQuotaLimitActive] = useState<boolean>(() =>
    isDailyUsageLimitActive(company, user, isSuperAdmin)
  );
  const [countdown, setCountdown] = useState<DailyResetCountdown>(() =>
    getDailyDatabaseResetCountdown()
  );
  const [partyName, setPartyName] = useState<string>('');
  const [partyAddress, setPartyAddress] = useState<string>('');
  const [partyPhone, setPartyPhone] = useState<string>('');
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [reloadingItems, setReloadingItems] = useState(false);

  const authQuotaRef = useRef({ company, user, isSuperAdmin });
  authQuotaRef.current = { company, user, isSuperAdmin };

  useEffect(() => {
    setQuotaLimitActive(isDailyUsageLimitActive(company, user, isSuperAdmin));
  }, [
    company?.id,
    company?.quotaUsed,
    company?.quotaLimit,
    user?.quotaUsed,
    user?.quotaLimit,
    isSuperAdmin,
  ]);

  useEffect(() => {
    const syncQuotaState = () => {
      const { company: c, user: u, isSuperAdmin: sa } = authQuotaRef.current;
      setQuotaLimitActive(isDailyUsageLimitActive(c, u, sa));
    };
    const handleCooldownStarted = () => setQuotaLimitActive(true);
    const handleExceededAttempt = () => {
      if (!authQuotaRef.current.isSuperAdmin) {
        setQuotaLimitActive(true);
      }
    };
    const handleResetSuccess = () => {
      setIsQuotaFetchBlocked(false);
      syncQuotaState();
    };
    const handleStorage = (e: StorageEvent) => {
      if (
        e.key === 'company_quota_exceeded' ||
        e.key === 'erp_quota_cooldown_until' ||
        e.key === 'erp_quota_cooldown_reason'
      ) {
        syncQuotaState();
      }
    };

    window.addEventListener('erp_quota_cooldown_started', handleCooldownStarted);
    window.addEventListener('erp_quota_cooldown_cleared', syncQuotaState);
    window.addEventListener('erp_quota_exceeded_attempt', handleExceededAttempt);
    window.addEventListener('company_quota_reset_success', handleResetSuccess);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('erp_quota_cooldown_started', handleCooldownStarted);
      window.removeEventListener('erp_quota_cooldown_cleared', syncQuotaState);
      window.removeEventListener('erp_quota_exceeded_attempt', handleExceededAttempt);
      window.removeEventListener('company_quota_reset_success', handleResetSuccess);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const showUsageLimitCard = !loading && !voucher && (isQuotaFetchBlocked || quotaLimitActive);

  useEffect(() => {
    if (!showUsageLimitCard) return;
    const tick = () => setCountdown(getDailyDatabaseResetCountdown(new Date()));
    tick();
    const intervalId = window.setInterval(tick, 1000);
    return () => window.clearInterval(intervalId);
  }, [showUsageLimitCard]);

  const nextResetMs = countdown.nextReset.getTime();
  const formattedResetTime = useMemo(() => {
    const target = new Date(nextResetMs);
    const localTimeEn = target.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const localTimeBn = target.toLocaleTimeString('bn-BD', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return t('vdWb.usageLimitLocalTime', {
      bst: language === 'bn' ? countdown.bstTimeLabelBn : countdown.bstTimeLabelEn,
      local: language === 'bn' ? localTimeBn : localTimeEn,
    });
  }, [nextResetMs, countdown.bstTimeLabelBn, countdown.bstTimeLabelEn, language, t]);

  const handleGoBack = useCallback(() => {
    if (window.history.length > 2) {
      navigate(-1);
    } else {
      navigate('/dashboard');
    }
  }, [navigate]);

  const handleReloadItems = useCallback(async () => {
    if (!id || reloadingItems) return;
    setReloadingItems(true);
    try {
      const fresh = await erpService.getVoucherById(id, { bypassCache: true });
      if (fresh) {
        setVoucher(fresh);
        const freshInv: any[] = Array.isArray(fresh.inventory)
          ? fresh.inventory
          : Array.isArray(fresh.inventory_entries)
            ? fresh.inventory_entries
            : Array.isArray(fresh.items)
              ? fresh.items
              : [];
        if (freshInv.length > 0) {
          showNotification(t('voucher.reloadItems'), 'success');
        } else {
          showNotification(
            fresh._loadErrorMessage || t('voucher.missingInventoryTitle'),
            fresh._inventoryLoadFailed ? 'error' : 'warning'
          );
        }
      }
    } catch (err) {
      console.error('Error reloading voucher items:', err);
      showNotification(t('voucher.inventoryLoadFailedTitle'), 'error');
    } finally {
      setReloadingItems(false);
    }
  }, [id, reloadingItems, showNotification, t]);

  useEffect(() => {
    let cancelled = false;
    async function fetchVoucher() {
      if (!id) {
        setVoucher(null);
        setError(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      setVoucher(null);
      setIsQuotaFetchBlocked(false);

      const { company: c0, user: u0, isSuperAdmin: sa0 } = authQuotaRef.current;
      const limitBefore = isDailyUsageLimitActive(c0, u0, sa0);

      try {
        const data = await erpService.getVoucherById(id);
        if (cancelled) return;
        setVoucher(data);
        if (!data) {
          const { company: c1, user: u1, isSuperAdmin: sa1 } = authQuotaRef.current;
          const limitAfter = isDailyUsageLimitActive(c1, u1, sa1);
          if (limitBefore || limitAfter) {
            setIsQuotaFetchBlocked(true);
            setQuotaLimitActive(true);
          }
        }
      } catch (err: any) {
        if (cancelled) return;
        console.error('Error fetching voucher:', err);
        let parsedMsg = '';
        if (err?.message) {
          const rawMsg = String(err.message);
          if (rawMsg.includes('{')) {
            try {
              parsedMsg = String(JSON.parse(rawMsg)?.error || '');
            } catch {
              parsedMsg = rawMsg;
            }
          } else {
            parsedMsg = rawMsg;
          }
        }
        const { company: c1, user: u1, isSuperAdmin: sa1 } = authQuotaRef.current;
        const limitHit =
          limitBefore ||
          isDailyUsageLimitActive(c1, u1, sa1) ||
          isQuotaLimitErrorLike(err) ||
          isQuotaLimitErrorLike(parsedMsg);
        if (limitHit) {
          setIsQuotaFetchBlocked(true);
          setQuotaLimitActive(true);
          setError(null);
        } else {
          const safeMsg = parsedMsg && !containsDatabaseVendorName(parsedMsg) ? parsedMsg : null;
          setError(safeMsg);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    fetchVoucher();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const curr = settings.baseCurrencySymbol || voucher?.currency || '৳';

  useEffect(() => {
    let cancelled = false;
    setPartyName('');
    setPartyAddress('');
    setPartyPhone('');

    async function fetchPartyAddress() {
      if (!voucher || !user?.companyId) return;
      try {
        const cleanVal = (raw: unknown) => {
          const s = String(raw || '').trim();
          return !s || s === '—' || s === '–' || s === '-' ? '' : s;
        };
        const cachedLedgers = erpService.getCachedCollectionSnapshot('ledgers', user.companyId);
        const inferred = normalizeVoucherForExport(
          voucher,
          curr,
          cachedLedgers ? { ledgers: cachedLedgers } : undefined
        );

        const existingName = cleanVal(
          voucher.party_ledger_name || voucher.party_name || voucher.ledger_name || inferred?.party_ledger_name
        );
        const existingAddress = cleanVal(
          voucher.party_address || voucher.billing_address || voucher.buyer_address || voucher.supplier_address || inferred?.party_address
        );
        const existingPhone = cleanVal(
          voucher.party_phone || voucher.contact_phone || voucher.primary_mobile || inferred?.party_phone
        );
        if (!cancelled) {
          if (existingName) setPartyName(existingName);
          if (existingAddress) setPartyAddress(existingAddress);
          if (existingPhone) setPartyPhone(existingPhone);
        }

        const partyId =
          voucher.party_ledger_id ||
          voucher.partyId ||
          voucher.party_id ||
          voucher.client_id ||
          voucher.customer_id ||
          voucher.supplier_id ||
          inferred?.party_ledger_id ||
          '';
        const lookupName = existingName.toLowerCase();

        // Check cached ledgers first to avoid unnecessary single-doc Firestore reads
        const canFetchLiveLedger = !quotaLimitActive && !isQuotaFetchBlocked && !erpService.isQuotaCooldownActive();
        const needsLedgerFetch = !existingAddress || !existingName;
        const ledgers = needsLedgerFetch
          ? (cachedLedgers || (canFetchLiveLedger ? await erpService.getLedgers(user.companyId) : []))
          : (cachedLedgers || []);
        if (cancelled) return;

        const matched = (ledgers || []).find(
          (l: any) =>
            (partyId && l.id === partyId) ||
            (lookupName && String(l.name || '').trim().toLowerCase() === lookupName)
        );
        const applyLedger = (ledgerObj: any) => {
          if (!ledgerObj || cancelled) return;
          if (!existingName && cleanVal(ledgerObj.name)) setPartyName(String(ledgerObj.name).trim());
          const ledgerAddr = resolveLedgerStreetAddress(ledgerObj);
          if (ledgerAddr && (!existingAddress || ledgerAddr.length > existingAddress.length)) {
            setPartyAddress(ledgerAddr);
          }
          const ledgerPhone = cleanVal(ledgerObj.primary_mobile || ledgerObj.contact_phone || ledgerObj.phone);
          if (!existingPhone && ledgerPhone) setPartyPhone(ledgerPhone);
        };

        if (matched) {
          applyLedger(matched);
          return;
        }

        if (needsLedgerFetch && partyId && canFetchLiveLedger) {
          const ledger = await erpService.getLedgerById(partyId);
          applyLedger(ledger);
        }
      } catch (err) {
        console.error('Error fetching party address:', err);
      }
    }
    fetchPartyAddress();
    return () => {
      cancelled = true;
    };
  }, [voucher, user?.companyId, curr]);

  const buildNormalizedVoucher = () => {
    const lookups: VoucherExportLookups | undefined = user?.companyId
      ? {
          ledgers: erpService.getCachedCollectionSnapshot('ledgers', user.companyId) || undefined,
          items: erpService.getCachedCollectionSnapshot('items', user.companyId) || undefined,
          godowns: erpService.getCachedCollectionSnapshot('godowns', user.companyId) || undefined,
          units: erpService.getCachedCollectionSnapshot('units', user.companyId) || undefined,
          users: erpService.getCachedCollectionSnapshot('users', user.companyId) || undefined,
        }
      : undefined;
    return normalizeVoucherForExport(
      {
        ...voucher,
        party_ledger_name: partyName || voucher.party_ledger_name || '',
        party_address: partyAddress || voucher.party_address || '',
        party_phone: partyPhone || voucher.party_phone || '',
      },
      curr,
      lookups
    );
  };

  const handlePrint = () => {
    if (voucher) {
      printUtils.printVoucher(buildNormalizedVoucher(), settings, company);
    }
  };

  const handleDownload = () => {
    if (voucher) {
      pdfExportService.printVoucherToPDF(buildNormalizedVoucher(), settings, company);
    }
  };

  const handleEmailVoucher = () => {
    if (!voucher) return;
    const emailPartyName = partyName || voucher.party_ledger_name || voucher.ledger_name || t('vdWb.genericTransaction');
    shareReportViaEmail({
      title: `${voucher.v_type || ''} ${t('vdWb.voucherSuffix')} (${formatVoucherNo(voucher.v_no || voucher.reference_no || '-')})`,
      subtitle: `${formatReportDate(voucher.v_date, settings.dateFormat)} | ${emailPartyName}`,
      settings,
      company,
      summaryLines: [
        `${t('vdWb.refNoLabel')} ${formatVoucherNo(voucher.reference_no || voucher.v_no || '-')}`,
        `${t('vdWb.serialNoLabel')} ${voucher.serial_no || voucher.auto_serial_no || '-'}`,
        `${t('vdWb.dateLabel')} ${formatReportDate(voucher.v_date, settings.dateFormat)}`,
        `${t('vdWb.particulars')}: ${emailPartyName}`,
        `${t('common.total')}: ${curr} ${formatNumber(Number(voucher.total_amount) || 0)}`,
      ],
    });
  };

  const confirmDeleteVoucher = useCallback(async () => {
    if (!voucher || isDeleting) return;
    setIsDeleting(true);
    try {
      await erpService.deleteVoucher(voucher.id);
      showNotification(t('vdWb.deletedSuccess'), 'success');
      setIsDeleteModalOpen(false);
      navigate(-1);
    } catch (err) {
      console.error('Error deleting voucher:', err);
      showNotification(t('vdWb.deleteFailed'), 'error');
    } finally {
      setIsDeleting(false);
    }
  }, [isDeleting, navigate, showNotification, t, voucher]);

  useEffect(() => {
    if (!isDeleteModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !isDeleting) {
        if (cancelBtnRef.current && document.activeElement === cancelBtnRef.current) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        confirmDeleteVoucher();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [confirmDeleteVoucher, isDeleteModalOpen, isDeleting]);

  const deleteConfirmModal = (
    <EnterpriseModal
      isOpen={isDeleteModalOpen}
      onClose={() => !isDeleting && setIsDeleteModalOpen(false)}
      title={t('vdWb.deleteTitle')}
      icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
      size="md"
      footer={
        <div className="flex items-center justify-between w-full gap-3">
          <span className="text-[11px] text-muted-foreground hidden sm:inline">{t('vdWb.enterEscHint')}</span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              ref={cancelBtnRef}
              type="button"
              disabled={isDeleting}
              onClick={() => setIsDeleteModalOpen(false)}
              className="h-9 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={confirmDeleteVoucher}
              className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('vdWb.deleteConfirmBtn')}</span>
            </button>
          </div>
        </div>
      }
    >
      <p className="text-sm text-foreground leading-relaxed py-2">{t('vdWb.deleteConfirmMsg')}</p>
    </EnterpriseModal>
  );

  if (loading) {
    return <SkeletonLoader type="form" pageKey="vouchers" />;
  }

  if (showUsageLimitCard) {
    const padTwo = (n: number) => String(Math.max(0, n)).padStart(2, '0');
    return (
      <div className="flex flex-col h-full flex-1 min-h-0 w-full bg-background text-foreground overflow-hidden p-4 sm:p-6">
        <div className="w-full max-w-none max-h-full flex flex-col bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          {/* Top Workbench Header Row */}
          <div className="flex-none px-5 py-4 sm:px-6 sm:py-5 lg:px-8 border-b border-border bg-muted/20 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1 max-w-3xl min-w-0">
              <h2 className="text-lg sm:text-xl font-semibold text-foreground tracking-tight">
                {t('vdWb.usageLimitTitle')}
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {t('vdWb.usageLimitDesc')}
              </p>
            </div>

            <div className="shrink-0">
              <button
                type="button"
                onClick={handleGoBack}
                className="w-full md:w-auto h-9 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs sm:text-sm font-medium transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>{t('common.goBack')}</span>
              </button>
            </div>
          </div>

          {/* Main Wide Grid Row */}
          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="w-full grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-border">
              {/* Primary Column: Live Reset Countdown */}
              <div className="lg:col-span-7 px-5 py-6 sm:px-6 sm:py-7 lg:p-8 flex flex-col justify-center space-y-4">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('vdWb.usageLimitResetsIn')}
                </p>

                <div
                  className="w-full grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2.5 sm:gap-4"
                  role="timer"
                  aria-label={t('vdWb.usageLimitResetsIn')}
                >
                  <div className="bg-muted/30 border border-border rounded-lg py-5 px-3 sm:py-6 sm:px-5 flex flex-col items-center justify-center">
                    <span className="text-3xl sm:text-4xl font-semibold font-mono tabular-nums text-foreground tracking-tight leading-none">
                      {padTwo(countdown.totalHours)}
                    </span>
                    <span className="text-xs text-muted-foreground mt-2.5">
                      {t('vdWb.usageLimitHours')}
                    </span>
                  </div>
                  <span
                    aria-hidden="true"
                    className="text-xl sm:text-2xl font-mono text-muted-foreground/60 pb-5 select-none"
                  >
                    :
                  </span>
                  <div className="bg-muted/30 border border-border rounded-lg py-5 px-3 sm:py-6 sm:px-5 flex flex-col items-center justify-center">
                    <span className="text-3xl sm:text-4xl font-semibold font-mono tabular-nums text-foreground tracking-tight leading-none">
                      {padTwo(countdown.minutes)}
                    </span>
                    <span className="text-xs text-muted-foreground mt-2.5">
                      {t('vdWb.usageLimitMinutes')}
                    </span>
                  </div>
                  <span
                    aria-hidden="true"
                    className="text-xl sm:text-2xl font-mono text-muted-foreground/60 pb-5 select-none"
                  >
                    :
                  </span>
                  <div className="bg-muted/30 border border-border rounded-lg py-5 px-3 sm:py-6 sm:px-5 flex flex-col items-center justify-center">
                    <span className="text-3xl sm:text-4xl font-semibold font-mono tabular-nums text-foreground tracking-tight leading-none">
                      {padTwo(countdown.seconds)}
                    </span>
                    <span className="text-xs text-muted-foreground mt-2.5">
                      {t('vdWb.usageLimitSeconds')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Secondary Column: Scheduled Reset & Safety Note */}
              <div className="lg:col-span-5 bg-muted/10 divide-y divide-border flex flex-col">
                <div className="px-5 py-5 sm:px-6 lg:px-8 lg:py-6 space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t('vdWb.usageLimitNextResetLabel')}
                  </p>
                  <p className="text-sm sm:text-base font-medium font-mono tabular-nums text-foreground">
                    {formattedResetTime}
                  </p>
                </div>

                <div className="px-5 py-5 sm:px-6 lg:px-8 lg:py-6 flex-1 flex items-center">
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {t('vdWb.usageLimitSafeNote')}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !voucher) {
    return (
      <div className="p-8 text-center bg-background min-h-screen flex flex-col items-center justify-center">
        <h2 className="text-xl font-bold text-foreground mb-4">{error || t('vdWb.notFound')}</h2>
        <button
          onClick={handleGoBack}
          className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors cursor-pointer"
        >
          {t('common.goBack')}
        </button>
      </div>
    );
  }

  const displayVNo = formatVoucherNo(voucher.v_no || voucher.reference_no || '-');
  const displaySerial = voucher.serial_no || voucher.auto_serial_no || '-';
  const displayPartyName = partyName || voucher.party_ledger_name || voucher.ledger_name || t('vdWb.genericTransaction');
  const rawPartyAddr = String(partyAddress || voucher.party_address || '').trim();
  const displayPartyAddress =
    !rawPartyAddr || ['n/a', 'null', 'undefined', '-', '–', '—'].includes(rawPartyAddr.toLowerCase())
      ? '—'
      : rawPartyAddr;
  const parsedCreatedAt = parseOptionalDate(voucher.createdAt);
  const displayCreatedAt = parsedCreatedAt ? parsedCreatedAt.toLocaleString() : '—';
  const safeEntries: any[] = Array.isArray(voucher.entries)
    ? voucher.entries
    : Array.isArray(voucher.voucher_entries)
      ? voucher.voucher_entries
      : [];
  const rawEntryDebit = safeEntries.reduce((sum, e) => sum + (Number(e?.debit) || 0), 0);
  const rawEntryCredit = safeEntries.reduce((sum, e) => sum + (Number(e?.credit) || 0), 0);
  const entryTotalDebit = rawEntryDebit > 0 || rawEntryCredit > 0 ? rawEntryDebit : (Number(voucher.total_amount) || 0);
  const entryTotalCredit = rawEntryDebit > 0 || rawEntryCredit > 0 ? rawEntryCredit : (Number(voucher.total_amount) || 0);
  const safeInventory: any[] = Array.isArray(voucher.inventory)
    ? voucher.inventory
    : Array.isArray(voucher.inventory_entries)
      ? voucher.inventory_entries
      : Array.isArray(voucher.items)
        ? voucher.items
        : [];
  const vTypeLower = String(voucher.v_type || voucher.type || '').toLowerCase().trim();
  const isInventoryBearingType = [
    'sales',
    'purchase',
    'delivery note',
    'receipt note',
    'rejection out',
    'rejection in',
    'sales return',
    'purchase return',
    'physical stock',
    'material in',
    'material out',
    'stock journal',
  ].includes(vTypeLower);
  const hasMissingInventoryWarning =
    safeInventory.length === 0 &&
    Boolean(
      voucher._inventoryLoadFailed ||
        voucher._missingInventory ||
        (isInventoryBearingType &&
          (String(voucher.item_names || '').trim() ||
            (vTypeLower !== 'physical stock' && Number(voucher.total_amount || 0) > 0)))
    );

  if (isWorkbenchMode) {
    return (
      <>
        <div
          ref={workbenchRef}
          onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
          className="flex flex-col h-full flex-1 min-h-0 bg-background text-foreground overflow-hidden"
        >
          {/* Fixed Enterprise Workbench Toolbar */}
          <div className="flex-none bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 z-30 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-primary shrink-0" />
                  <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-xs font-mono font-bold">
                    {displayVNo}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground truncate">
                    {voucher.v_type} • {formatReportDate(voucher.v_date, settings.dateFormat)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => navigate(`/vouchers/edit/${voucher.id}`)}
                  className="h-8 px-3 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>{t('common.edit')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDeleteModalOpen(true)}
                  className="h-8 px-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white transition-colors text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('common.delete')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleEmailVoucher}
                  className="h-8 px-3 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{t('wb.emailReport')}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="h-8 px-3 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t('common.print')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('vdWb.printToPdf')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Scrollable Voucher Document Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-6">
            <div id="voucher-print-area" className="max-w-4xl mx-auto bg-card border border-border rounded-xl shadow-xs overflow-hidden">
              {/* Company & Voucher Meta Header */}
              <div className="p-6 lg:p-8 border-b border-border bg-muted/20 flex flex-col sm:flex-row justify-between gap-4">
                <div className="space-y-1">
                  {legal.companyName && (
                    <h2 className="text-xl font-bold uppercase text-foreground">{legal.companyName}</h2>
                  )}
                  {legal.companyAddress && (
                    <p className="text-xs text-muted-foreground whitespace-pre-line">{legal.companyAddress}</p>
                  )}
                  <div className="text-[11px] text-muted-foreground flex flex-wrap gap-3 pt-1">
                    {legal.printPhone && <span>{t('vdWb.phoneLabel')} {legal.printPhone}</span>}
                    {legal.printEmail && <span>{t('vdWb.emailLabel')} {legal.printEmail}</span>}
                  </div>
                </div>

                <div className="sm:text-right space-y-1.5 shrink-0">
                  <div className="text-base font-bold text-foreground uppercase border-b-2 border-primary pb-1 inline-block">
                    {voucher.v_type} {t('vdWb.voucherSuffix')}
                  </div>
                  <div className="text-xs text-muted-foreground space-y-1">
                    <div className="flex sm:justify-end gap-3">
                      <span>{t('vdWb.refNoLabel')}</span>
                      <span className="font-mono font-bold text-foreground">{displayVNo}</span>
                    </div>
                    <div className="flex sm:justify-end gap-3">
                      <span>{t('vdWb.serialNoLabel')}</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {displaySerial}
                      </span>
                    </div>
                    <div className="flex sm:justify-end gap-3">
                      <span>{t('vdWb.dateLabel')}</span>
                      <span className="font-mono font-bold text-foreground">
                        {formatReportDate(voucher.v_date, settings.dateFormat)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-6 lg:p-8 space-y-6">
                {/* Party Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-border pb-5">
                  <div className="flex items-start gap-3">
                    <User className="w-4 h-4 text-muted-foreground mt-1 shrink-0" />
                    <div>
                      <span className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground block mb-0.5">
                        {t('vdWb.particulars')}
                      </span>
                      <span className="font-bold text-foreground text-base block">
                        {displayPartyName}
                      </span>
                      <span className="text-xs text-muted-foreground block mt-1">
                        {t('vdWb.addressLabel')} {displayPartyAddress}
                      </span>
                    </div>
                  </div>
                  {voucher.reference_no && (
                    <div className="sm:text-right">
                      <span className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground block mb-0.5">
                        {t('vdWb.reference')}
                      </span>
                      <span className="font-bold font-mono text-foreground">{voucher.reference_no}</span>
                    </div>
                  )}
                </div>

                {/* Accounting Entries Table */}
                {safeEntries.length > 0 && (
                  <div className="border border-border rounded-lg overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-muted">
                        <tr className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground border-b border-border">
                          <th className="px-4 py-2.5 align-middle">{t('vdWb.particulars')}</th>
                          <th className="px-4 py-2.5 text-right align-middle">{t('vdWb.debit')} ({curr})</th>
                          <th className="px-4 py-2.5 text-right align-middle">{t('vdWb.credit')} ({curr})</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50 text-xs">
                        {safeEntries.map((entry: any, idx: number) => (
                          <tr key={idx} className="hover:bg-muted/30">
                            <td className="px-4 py-2.5 align-middle">
                              <div className="font-semibold text-foreground">{entry.ledger_name}</div>
                              {entry.narration && (
                                <div className="text-[11px] text-muted-foreground italic mt-0.5">
                                  ({entry.narration})
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono align-middle">
                              {entry.debit > 0 ? formatNumber(entry.debit) : ''}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono align-middle">
                              {entry.credit > 0 ? formatNumber(entry.credit) : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-muted/60 border-t-2 border-border font-bold text-xs">
                        <tr>
                          <td className="px-4 py-2.5 uppercase tracking-wider text-[11px] align-middle">
                            {t('common.total')}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono align-middle">
                            {formatNumber(entryTotalDebit)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono align-middle">
                            {formatNumber(entryTotalCredit)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}

                {/* Inventory Table or Missing-Inventory Recovery */}
                {safeInventory.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="text-[11px] uppercase tracking-wider font-bold text-primary border-l-2 border-primary pl-2">
                      {t('vdWb.inventoryDetails')}
                    </div>
                    <div className="border border-border rounded-lg overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-muted">
                          <tr className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground border-b border-border">
                            <th className="px-4 py-2.5 align-middle">{t('vdWb.itemDescription')}</th>
                            <th className="px-4 py-2.5 text-right align-middle">{t('vdWb.quantity')}</th>
                            <th className="px-4 py-2.5 text-right align-middle">{t('vdWb.rate')}</th>
                            <th className="px-4 py-2.5 text-right align-middle">{t('vdWb.amount')} ({curr})</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50 text-xs">
                          {safeInventory.map((item: any, idx: number) => (
                            <tr key={idx} className="hover:bg-muted/30">
                              <td className="px-4 py-2.5 align-middle">
                                <div className="font-semibold text-foreground">{item.item_name}</div>
                                {item.godown_name && (
                                  <div className="text-[10px] text-muted-foreground mt-0.5">
                                    {t('vdWb.locationLabel')} {item.godown_name}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono align-middle">
                                {formatQuantity(item.qty, item.unit)} {item.unit}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono align-middle">
                                {formatNumber(item.rate)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono font-semibold align-middle">
                                {formatNumber((Number(item.qty) || 0) * (Number(item.rate) || 0))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : hasMissingInventoryWarning ? (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1 text-xs text-amber-900 dark:text-amber-200 min-w-0">
                        <div className="font-bold">
                          {voucher._inventoryLoadFailed
                            ? t('voucher.inventoryLoadFailedTitle')
                            : t('voucher.missingInventoryTitle')}
                        </div>
                        <p className="text-[11px] opacity-90">{t('voucher.detailMissingInventoryDesc')}</p>
                        {voucher.item_names && (
                          <p className="text-[11px] font-semibold">
                            {t('voucher.savedItemsHint')}: {voucher.item_names}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={reloadingItems}
                      onClick={handleReloadItems}
                      className="h-8 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${reloadingItems ? 'animate-spin' : ''}`} />
                      <span>{reloadingItems ? t('voucher.reloadingItems') : t('voucher.reloadItems')}</span>
                    </button>
                  </div>
                ) : null}

                {voucher.narration && (
                  <div className="pt-2">
                    <span className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">
                      {t('vdWb.narration')}
                    </span>
                    <p className="text-sm italic text-foreground leading-relaxed">{voucher.narration}</p>
                  </div>
                )}

                <div className="pt-2 text-xs text-muted-foreground">
                  <span className="uppercase tracking-wider text-[10px] font-bold block mb-1">
                    {t('vdWb.amountInWords')}
                  </span>
                  <span className="text-foreground font-bold italic">
                    {curr} {formatNumber(voucher.total_amount)}
                  </span>
                </div>

                <div className="pt-6 flex flex-col sm:flex-row justify-between sm:items-end gap-4 border-t border-border border-dashed">
                  <div className="text-[10px] text-muted-foreground uppercase space-y-1">
                    <div>
                      {t('vdWb.enteredBy')} {voucher.createdBy || 'System'}
                    </div>
                    <div>
                      {t('vdWb.createdAt')}{' '}
                      {displayCreatedAt}
                    </div>
                  </div>
                  <div className="w-48 text-center border-t border-foreground pt-2">
                    <span className="text-[10px] uppercase font-bold text-foreground">
                      {t('vdWb.authorizedSignatory')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="px-6 py-3 bg-muted/40 border-t border-border flex justify-between items-center">
                <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
                  {t('vdWb.generatedReceipt')}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-tight text-foreground">
                  {appDisplayName}
                </span>
              </div>
            </div>
          </div>
        </div>
        {deleteConfirmModal}
      </>
    );
  }

  return (
    <>
      <div className="flex-1 overflow-y-auto no-scrollbar bg-background transition-colors min-h-full">
        <div className="p-4 lg:p-6 max-w-4xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-border pb-6">
            <div className="flex items-center gap-4">
              <EditableHeader
                pageId="voucher_detail"
                defaultTitle={`${voucher.v_type} ${t('vdWb.voucherSuffix')}`}
                defaultSubtitle={`${t('vdWb.voucherNoLabel')} ${displayVNo}`}
              />
            </div>
            <div className="flex flex-wrap gap-2 w-full sm:w-auto">
              <button
                onClick={() => navigate(`/vouchers/edit/${voucher.id}`)}
                className="flex-1 sm:flex-none px-4 py-2 bg-card border border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-all flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-widest cursor-pointer"
              >
                <Edit className="w-4 h-4" /> {t('common.edit')}
              </button>
              <button
                onClick={() => setIsDeleteModalOpen(true)}
                className="flex-1 sm:flex-none px-4 py-2 bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white transition-all flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-widest cursor-pointer"
              >
                <Trash2 className="w-4 h-4" /> {t('common.delete')}
              </button>
              <button
                onClick={handlePrint}
                className="px-4 py-2 bg-card border border-border text-muted-foreground hover:text-foreground transition-all flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <Printer className="w-4 h-4" /> {t('common.print')}
              </button>
              <button
                onClick={handleDownload}
                className="px-4 py-2 bg-primary/10 border border-primary/20 text-primary hover:bg-primary hover:text-white transition-all flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <Download className="w-4 h-4" /> {t('vdWb.printToPdf')}
              </button>
            </div>
          </div>

          {/* Voucher Content Area */}
          <div id="voucher-print-area" className="bg-card border border-border shadow-sm overflow-hidden font-mono">
            {/* Company Info */}
            <div className="p-8 border-b border-border bg-foreground/[0.02]">
              <div className="flex justify-between items-start">
                <div className="space-y-1">
                  {legal.companyName && (
                    <h1 className="text-2xl font-bold uppercase text-foreground">{legal.companyName}</h1>
                  )}
                  <p className="text-xs text-muted-foreground whitespace-pre-line">{legal.companyAddress}</p>
                  <div className="text-[10px] text-muted-foreground space-x-4">
                    {legal.printPhone && <span>{t('vdWb.phoneLabel')} {legal.printPhone}</span>}
                    {legal.printEmail && <span>{t('vdWb.emailLabel')} {legal.printEmail}</span>}
                  </div>
                </div>
                <div className="text-right space-y-1">
                  <div className="text-xl font-bold text-foreground uppercase border-b-2 border-primary pb-1 mb-2 inline-block">
                    {voucher.v_type} {t('vdWb.voucherSuffix')}
                  </div>
                  <div className="flex flex-col text-xs text-muted-foreground">
                    <div className="flex justify-between gap-4">
                      <span className="uppercase tracking-widest">{t('vdWb.refNoLabel')}</span>
                      <span className="font-bold text-foreground">{displayVNo}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="uppercase tracking-widest">{t('vdWb.serialNoLabel')}</span>
                      <span className="font-bold text-emerald-600">{displaySerial}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="uppercase tracking-widest">{t('vdWb.dateLabel')}</span>
                      <span className="font-bold text-foreground">
                        {formatReportDate(voucher.v_date, settings.dateFormat)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-8 space-y-8 text-foreground">
              {/* Meta Info */}
              <div className="grid grid-cols-2 gap-8 text-sm border-b border-border pb-8">
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <User className="w-4 h-4 text-muted-foreground mt-1" />
                    <div>
                      <span className="text-[10px] uppercase text-muted-foreground block mb-1">
                        {t('vdWb.particulars')}
                      </span>
                      <span className="font-bold text-foreground text-base block">
                        {displayPartyName}
                      </span>
                      <span className="text-xs text-muted-foreground block mt-1">
                        {t('vdWb.addressLabel')} {displayPartyAddress}
                      </span>
                    </div>
                  </div>
                </div>
                {voucher.reference_no && (
                  <div className="text-right">
                    <span className="text-[10px] uppercase text-muted-foreground block mb-1">
                      {t('vdWb.reference')}
                    </span>
                    <span className="font-bold font-mono text-foreground">{voucher.reference_no}</span>
                  </div>
                )}
              </div>

              {/* Entries Table */}
              {safeEntries.length > 0 && (
                <div className="space-y-2">
                  <div className="grid grid-cols-12 gap-4 border-b border-border pb-2 text-[10px] uppercase tracking-widest font-bold text-muted-foreground">
                    <div className="col-span-8">{t('vdWb.particulars')}</div>
                    <div className="col-span-2 text-right">{t('vdWb.debit')} ({curr})</div>
                    <div className="col-span-2 text-right">{t('vdWb.credit')} ({curr})</div>
                  </div>
                  {safeEntries.map((entry: any, idx: number) => (
                    <div key={idx} className="grid grid-cols-12 gap-4 py-3 border-b border-border/50 text-xs items-center">
                      <div className="col-span-8">
                        <div className="font-medium">{entry.ledger_name}</div>
                        {entry.narration && (
                          <div className="text-[10px] text-muted-foreground italic mt-1 line-clamp-1">
                            ({entry.narration})
                          </div>
                        )}
                      </div>
                      <div className="col-span-2 text-right font-mono">
                        {entry.debit > 0 ? formatNumber(entry.debit) : ''}
                      </div>
                      <div className="col-span-2 text-right font-mono">
                        {entry.credit > 0 ? formatNumber(entry.credit) : ''}
                      </div>
                    </div>
                  ))}
                  <div className="grid grid-cols-12 gap-4 py-4 font-bold text-foreground text-sm border-t-2 border-border items-center">
                    <div className="col-span-8 uppercase text-[10px] tracking-widest pt-1">{t('common.total')}</div>
                    <div className="col-span-2 text-right font-mono">
                      {formatNumber(entryTotalDebit)}
                    </div>
                    <div className="col-span-2 text-right font-mono">
                      {formatNumber(entryTotalCredit)}
                    </div>
                  </div>
                </div>
              )}

              {/* Inventory Table or Missing-Inventory Recovery */}
              {safeInventory.length > 0 ? (
                <div className="space-y-4 pt-4">
                  <div className="text-[10px] uppercase tracking-widest font-bold text-primary border-l-2 border-primary pl-2">
                    {t('vdWb.inventoryDetails')}
                  </div>
                  <div className="grid grid-cols-12 gap-4 border-b border-border pb-2 text-[10px] uppercase tracking-widest font-bold text-muted-foreground">
                    <div className="col-span-6">{t('vdWb.itemDescription')}</div>
                    <div className="col-span-2 text-right">{t('vdWb.quantity')}</div>
                    <div className="col-span-2 text-right">{t('vdWb.rate')}</div>
                    <div className="col-span-2 text-right">{t('vdWb.amount')} ({curr})</div>
                  </div>
                  {safeInventory.map((item: any, idx: number) => (
                    <div key={idx} className="grid grid-cols-12 gap-4 py-3 border-b border-border/50 text-xs items-center">
                      <div className="col-span-6">
                        <div className="font-medium">{item.item_name}</div>
                        {item.godown_name && (
                          <div className="text-[9px] text-muted-foreground mt-1">
                            {t('vdWb.locationLabel')} {item.godown_name}
                          </div>
                        )}
                      </div>
                      <div className="col-span-2 text-right font-mono">
                        {formatQuantity(item.qty, item.unit)} {item.unit}
                      </div>
                      <div className="col-span-2 text-right font-mono">{formatNumber(item.rate)}</div>
                      <div className="col-span-2 text-right font-mono">
                        {formatNumber((Number(item.qty) || 0) * (Number(item.rate) || 0))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : hasMissingInventoryWarning ? (
                <div className="rounded border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3 print:hidden font-sans">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs text-amber-900 dark:text-amber-200 min-w-0">
                      <div className="font-bold">
                        {voucher._inventoryLoadFailed
                          ? t('voucher.inventoryLoadFailedTitle')
                          : t('voucher.missingInventoryTitle')}
                      </div>
                      <p className="text-[11px] opacity-90">{t('voucher.detailMissingInventoryDesc')}</p>
                      {voucher.item_names && (
                        <p className="text-[11px] font-semibold">
                          {t('voucher.savedItemsHint')}: {voucher.item_names}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={reloadingItems}
                    onClick={handleReloadItems}
                    className="px-3 py-1.5 rounded bg-primary text-primary-foreground hover:bg-primary/90 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${reloadingItems ? 'animate-spin' : ''}`} />
                    <span>{reloadingItems ? t('voucher.reloadingItems') : t('voucher.reloadItems')}</span>
                  </button>
                </div>
              ) : null}

              {/* Narration */}
              {voucher.narration && (
                <div className="pt-4">
                  <span className="text-[10px] uppercase text-muted-foreground block mb-1">{t('vdWb.narration')}</span>
                  <p className="text-sm italic text-foreground leading-relaxed">{voucher.narration}</p>
                </div>
              )}

              {/* Amount in words */}
              <div className="pt-8 text-[10px] text-muted-foreground">
                <span className="uppercase tracking-widest block mb-1">{t('vdWb.amountInWords')}</span>
                <span className="text-foreground font-bold italic">{curr} {formatNumber(voucher.total_amount)}</span>
              </div>

              {/* User Info */}
              <div className="pt-8 flex justify-between items-end border-t border-border border-dashed">
                <div className="text-[8px] text-muted-foreground uppercase space-y-1">
                  <div>
                    {t('vdWb.enteredBy')} {voucher.createdBy || 'System'}
                  </div>
                  <div>
                    {t('vdWb.createdAt')}{' '}
                    {displayCreatedAt}
                  </div>
                </div>
                <div className="w-48 text-center border-t border-foreground pt-2">
                  <span className="text-[10px] uppercase font-bold text-foreground">
                    {t('vdWb.authorizedSignatory')}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer App Info */}
            <div className="p-4 bg-muted/50 border-t border-border flex justify-between items-center opacity-70">
              <span className="text-[8px] uppercase tracking-widest text-muted-foreground">
                {t('vdWb.generatedReceipt')}
              </span>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 bg-foreground rounded-sm flex items-center justify-center text-[6px] text-background font-bold">
                  {(appDisplayName || 'E').charAt(0).toUpperCase()}
                </div>
                <span className="text-[8px] font-bold uppercase tracking-tight text-foreground">
                  {appDisplayName}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
      {deleteConfirmModal}
    </>
  );
}
