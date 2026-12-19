import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ExternalLink, History, MapPin, Package, Search, ShoppingCart, Tag, TrendingUp } from 'lucide-react';
import { SkeletonLoader } from './SkeletonLoader';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import {
  cn,
  compareInventorySequence,
  formatCurrency,
  formatQuantity,
  getMovementType,
} from '../lib/utils';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { printToPDF } from '../utils/pdfExportService';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import {
  formatStatementDate,
  resolveReportCurrency,
  sanitizeFileSegment,
} from '../utils/reports/financialStatementReports';
import { StockQueryWorkbench, type StockQueryDetails } from './reports/StockQueryWorkbench';

export function StockQuery() {
  const { user, company } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const settings = useSettings();

  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<any[]>([]);
  const [godowns, setGodowns] = useState<any[]>([]);
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [details, setDetails] = useState<StockQueryDetails | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_stock_query') === 'true';
    } catch {
      return false;
    }
  });

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_stock_query', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const filteredItems = useMemo(
    () =>
      items.filter(
        (i) =>
          (i.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          (i.part_no || '').toLowerCase().includes(searchTerm.toLowerCase())
      ),
    [items, searchTerm]
  );

  const reqIdRef = useRef(0);
  const selectReqIdRef = useRef(0);
  const lastCompanyIdRef = useRef<string | undefined>(undefined);

  const loadMasterData = async (forceRefresh = false, preferredItemId?: string) => {
    const companyId = user?.companyId;
    if (!companyId) return;
    const reqId = ++reqIdRef.current;
    const allowNetwork = erpService.canQueryNetwork();
    const effectiveForce = forceRefresh && allowNetwork;
    setLoading(true);
    try {
      const [stockItems, unitsRes, godownsRes, ledgersRes] = allowNetwork
        ? await Promise.all([
            erpService.getItems(companyId, effectiveForce),
            erpService.getCollection('units', companyId, 500, effectiveForce),
            erpService.getGodowns(companyId, effectiveForce),
            erpService.getLedgers(companyId, effectiveForce),
          ])
        : [
            erpService.getCachedCollectionSnapshot('items', companyId) || [],
            erpService.getCachedCollectionSnapshot('units', companyId) || [],
            erpService.getCachedCollectionSnapshot('godowns', companyId) || [],
            erpService.getCachedCollectionSnapshot('ledgers', companyId) || [],
          ];

      if (reqId !== reqIdRef.current) return;

      const mappedItems = stockItems.map((item: any) => ({
        ...item,
        unitName: unitsRes.find((u: any) => u.id === item.unit_id)?.name || item.unit || 'Pcs',
      }));

      setItems(mappedItems);
      setGodowns(godownsRes || []);
      setLedgers(ledgersRes || []);

      const targetItem =
        (preferredItemId && mappedItems.find((i) => String(i.id) === String(preferredItemId))) || mappedItems[0];
      if (targetItem) {
        await handleItemSelect(targetItem, godownsRes || [], ledgersRes || [], effectiveForce);
      } else {
        setLoading(false);
      }
    } catch (err) {
      if (reqId === reqIdRef.current) {
        console.error('Error fetching items for stock query:', err);
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const companyId = user?.companyId;
    if (lastCompanyIdRef.current !== undefined && lastCompanyIdRef.current !== companyId) {
      setItems([]);
      setGodowns([]);
      setLedgers([]);
      setSelectedItem(null);
      setDetails(null);
    }
    lastCompanyIdRef.current = companyId;
    loadMasterData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.companyId]);

  async function handleItemSelect(
    item: any,
    godownList: any[] = godowns,
    ledgerList: any[] = ledgers,
    forceRefresh = false
  ) {
    const companyId = user?.companyId;
    if (!companyId || !item) return;
    const selectReqId = ++selectReqIdRef.current;
    const allowNetwork = erpService.canQueryNetwork();
    const effectiveForce = forceRefresh && allowNetwork;
    setSelectedItem(item);
    setLoading(true);
    try {
      const itemInvEntries = allowNetwork
        ? await erpService.getItemInventoryEntries(companyId, item.id, effectiveForce)
        : (erpService.getCachedCollectionSnapshot('inventory_entries', companyId) || []).filter(
            (e: any) => String(e.item_id) === String(item.id)
          );
      if (selectReqId !== selectReqIdRef.current) return;
      const uniqueVoucherIds = Array.from(new Set(itemInvEntries.map((e: any) => e.voucher_id).filter(Boolean)));
      const voucherMap: Record<string, any> = {};
      if (allowNetwork && uniqueVoucherIds.length > 0) {
        const fetchedMap = await erpService.getVouchersByIds(companyId, uniqueVoucherIds);
        Object.assign(voucherMap, fetchedMap || {});
      }
      if (selectReqId !== selectReqIdRef.current) return;

      // Inspect cached vouchers snapshot only (zero extra Firestore reads)
      const existingIds = new Set(itemInvEntries.map((e: any) => e.id).filter(Boolean));
      const existingPairs = new Set(itemInvEntries.map((e: any) => `${e.voucher_id}_${e.item_id}`));
      const cachedVouchers = erpService.getCachedCollectionSnapshot('vouchers', user.companyId) || [];
      cachedVouchers.forEach((v: any) => {
        const embedded = v.inventory || v.inventory_entries;
        if (Array.isArray(embedded)) {
          embedded.forEach((invItem: any, idx: number) => {
            if (String(invItem.item_id) === String(item.id)) {
              const pairKey = `${v.id}_${invItem.item_id}`;
              const pseudoId = invItem.id || `inv_${v.id}_${idx}`;
              if (!existingIds.has(pseudoId) && !existingPairs.has(pairKey)) {
                itemInvEntries.push({
                  ...invItem,
                  id: pseudoId,
                  voucher_id: v.id,
                  v_type: invItem.v_type || v.v_type || '',
                  date: invItem.date || v.v_date || '',
                  created_at: invItem.created_at || v.created_at,
                });
                voucherMap[v.id] = voucherMap[v.id] || v;
                existingIds.add(pseudoId);
                existingPairs.add(pairKey);
              }
            }
          });
        }
      });

      // Build zero-read lookup of cached voucher_entries grouped by voucher_id
      const cachedEntriesByVoucherId: Record<string, any[]> = {};
      const cachedAllEntries = erpService.getCachedCollectionSnapshot('voucher_entries', user.companyId);
      if (Array.isArray(cachedAllEntries)) {
        cachedAllEntries.forEach((entry: any) => {
          const vid = String(entry?.voucher_id || '').trim();
          if (vid) {
            if (!cachedEntriesByVoucherId[vid]) cachedEntriesByVoucherId[vid] = [];
            cachedEntriesByVoucherId[vid].push(entry);
          }
        });
      }

      const effectiveLedgers =
        Array.isArray(ledgerList) && ledgerList.length > 0
          ? ledgerList
          : erpService.getCachedCollectionSnapshot('ledgers', user.companyId) || [];

      const getEntriesForVoucher = (voucherObj: any, voucherId: string): any[] => {
        if (Array.isArray(voucherObj?.entries) && voucherObj.entries.length > 0) return voucherObj.entries;
        if (Array.isArray(voucherObj?.voucher_entries) && voucherObj.voucher_entries.length > 0) return voucherObj.voucher_entries;
        if (voucherId && Array.isArray(cachedEntriesByVoucherId[voucherId]) && cachedEntriesByVoucherId[voucherId].length > 0) {
          return cachedEntriesByVoucherId[voucherId];
        }
        if (voucherId && companyId) {
          try {
            const rawDetail = localStorage.getItem(`voucher_detail_${companyId}_${voucherId}`);
            if (rawDetail) {
              const parsed = JSON.parse(rawDetail);
              const detailData = parsed?.data || parsed;
              const arr = Array.isArray(detailData?.entries)
                ? detailData.entries
                : Array.isArray(detailData?.voucher_entries)
                  ? detailData.voucher_entries
                  : [];
              if (arr.length > 0) {
                cachedEntriesByVoucherId[voucherId] = arr;
                return arr;
              }
            }
          } catch {
            // Ignore malformed localStorage cache
          }
        }
        return [];
      };

      const isNonPartyAccountLedger = (ledger: any, salesPurchaseId?: string) => {
        if (!ledger) return false;
        if (salesPurchaseId && ledger.id === salesPurchaseId) return true;
        const gName = String(ledger.group_name || ledger.ledger_groups?.name || '').toLowerCase();
        const lName = String(ledger.name || '').toLowerCase();
        const gId = String(ledger.group_id || '').toLowerCase();
        return (
          gId === 'g_sales' ||
          gId === 'g_purchase' ||
          gName.includes('sales account') ||
          gName.includes('purchase account') ||
          gName.includes('duties') ||
          gName.includes('taxes') ||
          lName === 'sales a/c' ||
          lName === 'purchase a/c'
        );
      };

      const isPreferredPartyLedger = (ledger: any) => {
        if (!ledger) return false;
        const gName = String(ledger.group_name || ledger.ledger_groups?.name || '').toLowerCase();
        const gId = String(ledger.group_id || '').toLowerCase();
        return (
          gName.includes('debtor') ||
          gName.includes('creditor') ||
          gName.includes('cash') ||
          gName.includes('bank') ||
          gId === 'g_debtors' ||
          gId === 'g_creditors' ||
          gId === 'g_cash' ||
          gId === 'g_bank'
        );
      };

      const enriched = itemInvEntries
        .filter((e: any) => String(e.item_id) === String(item.id))
        .map((e: any) => {
          const voucherId = String(e.voucher_id || '').trim();
          const v =
            voucherMap[voucherId] ||
            cachedVouchers.find((cv: any) => String(cv?.id || '') === voucherId) ||
            {};
          const vType = (v.v_type || v.type || e.v_type || '').toString();
          const vTypeLower = vType.trim().toLowerCase();
          const movementData = {
            ...e,
            v_type: vType,
            m_type: e.m_type || e.movement_type || e.entry_type || v.m_type || v.movement_type || '',
          };
          const resolvedMType = getMovementType(movementData);

          const idCandidates = [
            v.party_ledger_id,
            v.partyId,
            v.party_id,
            v.party_ledger?.id,
            v.supplierId,
            v.supplier_id,
            v.clientId,
            v.client_id,
            v.customerId,
            v.customer_id,
            v.ledger_id,
            v.ledgerId,
            e.party_ledger_id,
            e.partyId,
            e.party_id,
            e.supplierId,
            e.clientId,
            e.ledger_id,
            e.ledgerId,
          ]
            .map((val) => String(val || '').trim())
            .filter(Boolean);

          const matchedLedgerById = idCandidates
            .map((lid) => effectiveLedgers.find((l: any) => l.id === lid))
            .find(Boolean);

          let partyLedgerId = matchedLedgerById?.id || idCandidates[0] || '';

          const nameCandidates = [
            v.party_ledger_name,
            v.partyName,
            v.party_name,
            v.supplierName,
            v.supplier_name,
            v.customerName,
            v.customer_name,
            v.clientName,
            v.client_name,
            v.ledger_name,
            v.ledgerName,
            e.party_ledger_name,
            e.party_name,
            e.partyName,
            e.ledger_name,
            e.ledgerName,
          ]
            .map((val) => String(val || '').trim())
            .filter((val) => val && val.toLowerCase() !== 'unknown ledger');

          const rawParticulars = String(v.particulars || '').trim();
          const meaningfulParticulars =
            rawParticulars &&
            rawParticulars.toLowerCase() !== vTypeLower &&
            rawParticulars.toLowerCase() !== 'voucher'
              ? rawParticulars
              : '';

          let partyName = matchedLedgerById?.name || nameCandidates[0] || meaningfulParticulars || '';

          // If still unresolved, inspect cached voucher accounting entries (0 extra reads)
          if (!partyName || !partyLedgerId) {
            const vEntries = getEntriesForVoucher(v, voucherId);
            if (vEntries.length > 0) {
              const salesPurchaseId = String(v.sales_purchase_ledger_id || v.salesPurchaseLedgerId || v.account_ledger_id || '').trim();
              const nonAccountEntries = vEntries.filter((ve: any) => {
                const lid = String(ve?.ledger_id || ve?.ledgerId || '').trim();
                const lObj = lid ? effectiveLedgers.find((l: any) => l.id === lid) : null;
                if (salesPurchaseId && lid === salesPurchaseId) return false;
                if (lObj && isNonPartyAccountLedger(lObj, salesPurchaseId)) return false;
                return Boolean(lid || ve?.ledger_name || ve?.ledgerName);
              });

              const preferredEntry =
                nonAccountEntries.find((ve: any) => {
                  const lid = String(ve?.ledger_id || ve?.ledgerId || '').trim();
                  const lObj = lid ? effectiveLedgers.find((l: any) => l.id === lid) : null;
                  return isPreferredPartyLedger(lObj);
                }) ||
                nonAccountEntries[0] ||
                vEntries[0];

              if (preferredEntry) {
                const entryLedgerId = String(preferredEntry.ledger_id || preferredEntry.ledgerId || '').trim();
                const entryLedger = entryLedgerId
                  ? effectiveLedgers.find((l: any) => l.id === entryLedgerId)
                  : null;
                if (!partyLedgerId && entryLedgerId) {
                  partyLedgerId = entryLedger?.id || entryLedgerId;
                }
                if (!partyName) {
                  const rawEntryName = String(preferredEntry.ledger_name || preferredEntry.ledgerName || '').trim();
                  partyName =
                    entryLedger?.name ||
                    (rawEntryName && rawEntryName.toLowerCase() !== 'unknown ledger' ? rawEntryName : '');
                }
              }
            }
          }

          // Cross-resolve missing ID from name so View Ledger links also work
          if (!partyLedgerId && partyName) {
            const matchedByName = effectiveLedgers.find(
              (l: any) => String(l.name || '').trim().toLowerCase() === partyName.toLowerCase()
            );
            if (matchedByName) {
              partyLedgerId = matchedByName.id;
              partyName = matchedByName.name;
            }
          }

          return {
            ...e,
            voucher_id: e.voucher_id || v.id,
            v_type: vType || (resolvedMType === 'inward' ? 'Purchase' : 'Sales'),
            date: e.date || v.v_date || '',
            v_no: v.v_no || v.reference_no || e.v_no || '-',
            v_serial_no: v.serial_no || v.auto_serial_no || e.serial_no || 0,
            party_ledger_id: partyLedgerId,
            party_name: partyName,
            m_type: resolvedMType,
            v_createdAt: v.createdAt || v.created_at || e.created_at || null,
          };
        })
        .sort(compareInventorySequence);

      // Simulate godown balances and net running stock chronologically
      const godownBalances: Record<string, number> = {};
      (item.opening_godowns || []).forEach((ag: any) => {
        if (ag.godown_id) godownBalances[ag.godown_id] = Number(ag.qty) || 0;
      });
      let runningTotal = Number(item.opening_qty) || 0;

      enriched.forEach((e: any) => {
        const entryQty = (Number(e.qty) || 0) + (Number(e.free_qty) || 0);
        const mType = e.m_type || getMovementType(e);
        const isPhysical = e.is_physical_snapshot === true || String(e.v_type || '').toLowerCase() === 'physical stock';
        const eGodownId = e.godown_id;

        let adj = 0;
        if (isPhysical) {
          if (eGodownId) {
            adj = entryQty - (Number(godownBalances[eGodownId]) || 0);
            godownBalances[eGodownId] = entryQty;
          } else {
            adj = entryQty - runningTotal;
            runningTotal = entryQty;
            Object.keys(godownBalances).forEach((k) => {
              godownBalances[k] = 0;
            });
          }
        } else {
          adj = mType === 'inward' ? entryQty : -entryQty;
          if (eGodownId) {
            godownBalances[eGodownId] = (Number(godownBalances[eGodownId]) || 0) + adj;
          }
        }

        if (!isPhysical || eGodownId) {
          runningTotal += adj;
        }
      });

      const isNonPhysical = (e: any) =>
        !(e.is_physical_snapshot === true || String(e.v_type || '').toLowerCase() === 'physical stock');
      const reversed = [...enriched].reverse();
      const lastPurchase = reversed.find((e) => isNonPhysical(e) && getMovementType(e) === 'inward') || null;
      const lastSales = reversed.find((e) => isNonPhysical(e) && getMovementType(e) === 'outward') || null;

      const stockByGodown = godownList
        .map((g: any) => ({
          id: g.id,
          name: g.name,
          qty: godownBalances[g.id] || 0,
        }))
        .filter((g) => Math.abs(g.qty) > 0.0001);

      setDetails({
        calculatedStock: runningTotal,
        lastPurchase,
        lastSales,
        stockByGodown,
        recentHistory: reversed.slice(0, 10), // Most recent movements first
      });
    } catch (err) {
      console.error('Error fetching stock query details:', err);
    } finally {
      setLoading(false);
    }
  }

  const handleOpenLedger = (ledgerId?: string, voucherId?: string) => {
    if (ledgerId) {
      navigate(`/reports/ledger?ledgerId=${ledgerId}`);
    } else if (voucherId) {
      navigate(`/vouchers/view/${voucherId}`);
    }
  };

  const handleOpenVoucher = (voucherId?: string) => {
    if (voucherId) {
      navigate(`/vouchers/view/${voucherId}`);
    }
  };

  const reportCurrency = resolveReportCurrency(settings, company);

  const buildPrintDoc = () => {
    if (!selectedItem || !details) return '';
    const unit = selectedItem.unitName || 'Pcs';
    const avgCost = Number(selectedItem.avg_cost || selectedItem.opening_rate || 0);
    const val = details.calculatedStock * avgCost;

    return buildReportPrintHtml({
      title: `${t('invWb.stockQueryTitle')} - ${selectedItem.name}`,
      subtitle: selectedItem.part_no ? `SKU: ${selectedItem.part_no}` : undefined,
      settings,
      company,
      orientation: 'portrait',
      summaryCards: [
        { label: t('invWb.inHand'), value: `${formatQuantity(details.calculatedStock, unit)} ${unit}` },
        { label: t('invWb.avgCost'), value: formatCurrency(avgCost, reportCurrency) },
        { label: t('invWb.stockValue'), value: formatCurrency(val, reportCurrency) },
      ],
      sections: [
        {
          heading: t('invWb.stockByGodown'),
          columns: [
            { label: t('invWb.locationCol'), align: 'left', width: '70%' },
            { label: t('stockItem.qty'), align: 'right', width: '30%' },
          ],
          rows: details.stockByGodown.map((g) => ({
            cells: [g.name, `${formatQuantity(g.qty, unit)} ${unit}`],
          })),
          emptyMessage: t('invWb.noGodownStock'),
        },
        {
          heading: t('invWb.recentMovements'),
          columns: [
            { label: t('common.date'), align: 'left', width: '13%' },
            { label: t('common.type'), align: 'left', width: '13%' },
            { label: t('common.particulars'), align: 'left', width: '30%' },
            { label: t('repWb.inward'), align: 'right', width: '14%' },
            { label: t('repWb.outward'), align: 'right', width: '14%' },
            { label: `${t('invWb.rate')} (${reportCurrency})`, align: 'right', width: '16%' },
          ],
          rows: details.recentHistory.map((h) => {
            const mType = getMovementType(h);
            const qty = (Number(h.qty) || 0) + (Number(h.free_qty) || 0);
            return {
              cells: [
                formatStatementDate(h.date || h.created_at?.toDate?.() || '', settings.dateFormat),
                h.v_type || mType,
                h.party_name || '—',
                mType === 'inward' ? `${formatQuantity(qty, unit)} ${unit}` : '—',
                mType === 'outward' ? `${formatQuantity(qty, unit)} ${unit}` : '—',
                formatCurrency(Number(h.rate) || 0, reportCurrency),
              ],
            };
          }),
          emptyMessage: t('invWb.noMovementsRecorded'),
        },
      ],
    });
  };

  const handlePrint = () => {
    const html = buildPrintDoc();
    if (html) executePrint(html);
  };

  const handleDownloadPDF = () => {
    if (!selectedItem) return;
    const html = buildPrintDoc();
    if (!html) return;
    printToPDF({
      title: `${t('invWb.stockQueryTitle')} - ${selectedItem.name}`,
      subtitle: selectedItem.part_no ? `SKU: ${selectedItem.part_no}` : undefined,
      fileName: `Stock_Query_${sanitizeFileSegment(selectedItem.name, 'Item')}`,
      htmlContent: html,
      orientation: 'portrait',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    if (!selectedItem || !details) return;
    const unit = selectedItem.unitName || 'Pcs';
    exportStructuredExcel({
      fileName: `Stock_Query_${sanitizeFileSegment(selectedItem.name, 'Item')}`,
      sheetName: 'Stock Query',
      title: `${t('invWb.stockQueryTitle')} - ${selectedItem.name}`,
      subtitle: `${t('invWb.inHand')}: ${formatQuantity(details.calculatedStock, unit)} ${unit} | ${t('invWb.avgCost')}: ${formatCurrency(Number(selectedItem.avg_cost || selectedItem.opening_rate || 0), reportCurrency)}`,
      headers: [t('common.date'), t('common.type'), t('common.particulars'), `${t('repWb.inward')} (${unit})`, `${t('repWb.outward')} (${unit})`, t('invWb.rate')],
      rows: details.recentHistory.map((h) => {
        const mType = getMovementType(h);
        const qty = (Number(h.qty) || 0) + (Number(h.free_qty) || 0);
        return [
          formatStatementDate(h.date || h.created_at?.toDate?.() || '', settings.dateFormat),
          h.v_type || mType,
          h.party_name || '—',
          mType === 'inward' ? Number(qty.toFixed(2)) : 0,
          mType === 'outward' ? Number(qty.toFixed(2)) : 0,
          Number((Number(h.rate) || 0).toFixed(2)),
        ];
      }),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    if (!selectedItem || !details) return;
    const unit = selectedItem.unitName || 'Pcs';
    const avgCost = Number(selectedItem.avg_cost || selectedItem.opening_rate || 0);
    shareReportViaEmail({
      title: `${t('invWb.stockQueryTitle')} - ${selectedItem.name}`,
      summaryLines: [
        `${t('invWb.inHand')}: ${formatQuantity(details.calculatedStock, unit)} ${unit}`,
        `${t('invWb.avgCost')}: ${formatCurrency(avgCost, reportCurrency)}`,
        `${t('invWb.stockValue')}: ${formatCurrency(details.calculatedStock * avgCost, reportCurrency)}`,
      ],
      settings,
      company,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (filteredItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1 >= filteredItems.length ? 0 : prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 < 0 ? filteredItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && activeIndex < filteredItems.length) {
      e.preventDefault();
      handleItemSelect(filteredItems[activeIndex]);
    }
  };

  if (isWorkbenchMode) {
    return (
      <StockQueryWorkbench
        loading={loading}
        filteredItems={filteredItems}
        selectedItem={selectedItem}
        onSelectItem={(item) => handleItemSelect(item)}
        details={details}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        dateFormat={settings.dateFormat}
        stripeView={stripeView}
        onToggleStripeView={toggleStripeView}
        onRefresh={() => loadMasterData(true, selectedItem?.id)}
        onResetFilters={() => setSearchTerm('')}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
        onOpenLedger={handleOpenLedger}
        onOpenVoucher={handleOpenVoucher}
      />
    );
  }

  if (loading && !selectedItem) {
    return <SkeletonLoader type="profile" />;
  }

  const effectiveStock = details ? details.calculatedStock : Number(selectedItem?.current_stock || 0);
  const avgCost = Number(selectedItem?.avg_cost || selectedItem?.opening_rate || 0);

  return (
    <div className="h-full flex flex-col overflow-hidden bg-background">
      <div className="p-6 pb-4 shrink-0 border-b border-border">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate(-1)} className="p-2 hover:bg-muted rounded-full transition-colors cursor-pointer">
            <ArrowLeft className="w-6 h-6 text-foreground" />
          </button>
          <div>
            <h1 className="text-3xl font-bold text-foreground">{t('invWb.stockQueryTitle')}</h1>
            <p className="text-muted-foreground">{t('invWb.stockQuerySubtitle')}</p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden p-6">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 h-full">
          {/* Item List Sidebar */}
          <div className="lg:col-span-1 flex flex-col min-h-0">
            <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm flex flex-col h-full">
              <div className="p-4 border-b border-border bg-muted/60 shrink-0">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder={t('stockItem.filterPlaceholder')}
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setActiveIndex(-1);
                    }}
                    onKeyDown={handleKeyDown}
                    className="pl-10 pr-4 py-2 text-sm bg-background text-foreground border border-border rounded-lg w-full focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-border/50">
                {filteredItems.map((item, idx) => (
                  <button
                    key={item.id}
                    onClick={() => handleItemSelect(item)}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={cn(
                      'w-full px-4 py-3 text-left transition-colors flex flex-col cursor-pointer',
                      selectedItem?.id === item.id || activeIndex === idx
                        ? 'bg-primary/10 border-l-4 border-primary'
                        : 'hover:bg-muted/50'
                    )}
                  >
                    <span className="font-medium text-foreground truncate">{item.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {t('invWb.stockLabel')} {formatQuantity(Number(item.current_stock || 0), item.unitName)} {item.unitName}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Item Details */}
          <div className="lg:col-span-3 flex flex-col min-h-0 overflow-y-auto">
            <div className="space-y-6">
              {selectedItem && details ? (
                <>
                  {/* Header Stats */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-card p-6 rounded-xl border border-border shadow-sm">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium text-muted-foreground">{t('invWb.inHand')}</span>
                        <Package className="w-5 h-5 text-primary" />
                      </div>
                      <div className="text-2xl font-bold text-foreground">
                        {formatQuantity(effectiveStock, selectedItem.unitName)}{' '}
                        <span className="text-sm font-normal text-muted-foreground">{selectedItem.unitName}</span>
                      </div>
                    </div>
                    <div className="bg-card p-6 rounded-xl border border-border shadow-sm">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium text-muted-foreground">{t('invWb.avgCost')}</span>
                        <Tag className="w-5 h-5 text-emerald-500" />
                      </div>
                      <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(avgCost)}
                      </div>
                    </div>
                    <div className="bg-card p-6 rounded-xl border border-border shadow-sm">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium text-muted-foreground">{t('invWb.stockValue')}</span>
                        <TrendingUp className="w-5 h-5 text-blue-500" />
                      </div>
                      <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                        {formatCurrency(effectiveStock * avgCost)}
                      </div>
                    </div>
                  </div>

                  {/* Buying/Selling Details */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
                      <div className="px-6 py-4 border-b border-border bg-muted/60 font-semibold text-foreground flex items-center gap-2">
                        <ShoppingCart className="w-4 h-4" />
                        {t('invWb.lastPurchase')}
                      </div>
                      <div className="p-6">
                        {details.lastPurchase ? (
                          <div className="space-y-4">
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">{t('common.date')}</span>
                              <span className="font-medium text-foreground">
                                {formatReportDate(details.lastPurchase.date || details.lastPurchase.created_at?.toDate?.() || '', settings.dateFormat)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">{t('stockItem.qty')}</span>
                              <span className="font-medium text-foreground">
                                {formatQuantity((Number(details.lastPurchase.qty) || 0) + (Number(details.lastPurchase.free_qty) || 0), selectedItem.unitName)}{' '}
                                {selectedItem.unitName}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">{t('invWb.rate')}</span>
                              <span className="font-medium text-foreground">{formatCurrency(Number(details.lastPurchase.rate) || 0)}</span>
                            </div>
                            <div className="pt-4 border-t border-border/60 flex justify-between items-center">
                              <span className="text-muted-foreground truncate">
                                {details.lastPurchase.party_name || t('invWb.partyLedger')}
                              </span>
                              {(details.lastPurchase.party_ledger_id || details.lastPurchase.voucher_id) && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenLedger(details.lastPurchase.party_ledger_id, details.lastPurchase.voucher_id)}
                                  className="font-medium text-primary hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                                >
                                  <span>{details.lastPurchase.party_ledger_id ? t('invWb.viewLedger') : t('invWb.viewVoucher')}</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="text-center py-4 text-muted-foreground">{t('invWb.noPurchaseHistory')}</div>
                        )}
                      </div>
                    </div>

                    <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
                      <div className="px-6 py-4 border-b border-border bg-muted/60 font-semibold text-foreground flex items-center gap-2">
                        <ShoppingCart className="w-4 h-4" />
                        {t('invWb.lastSales')}
                      </div>
                      <div className="p-6">
                        {details.lastSales ? (
                          <div className="space-y-4">
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">{t('common.date')}</span>
                              <span className="font-medium text-foreground">
                                {formatReportDate(details.lastSales.date || details.lastSales.created_at?.toDate?.() || '', settings.dateFormat)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">{t('stockItem.qty')}</span>
                              <span className="font-medium text-foreground">
                                {formatQuantity((Number(details.lastSales.qty) || 0) + (Number(details.lastSales.free_qty) || 0), selectedItem.unitName)}{' '}
                                {selectedItem.unitName}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">{t('invWb.rate')}</span>
                              <span className="font-medium text-foreground">{formatCurrency(Number(details.lastSales.rate) || 0)}</span>
                            </div>
                            <div className="pt-4 border-t border-border/60 flex justify-between items-center">
                              <span className="text-muted-foreground truncate">
                                {details.lastSales.party_name || t('invWb.partyLedger')}
                              </span>
                              {(details.lastSales.party_ledger_id || details.lastSales.voucher_id) && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenLedger(details.lastSales.party_ledger_id, details.lastSales.voucher_id)}
                                  className="font-medium text-primary hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                                >
                                  <span>{details.lastSales.party_ledger_id ? t('invWb.viewLedger') : t('invWb.viewVoucher')}</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="text-center py-4 text-muted-foreground">{t('invWb.noSalesHistory')}</div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Godown Wise Stock */}
                  <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
                    <div className="px-6 py-4 border-b border-border bg-muted/60 flex items-center gap-2 sticky top-0 z-10 shadow-sm">
                      <MapPin className="w-4 h-4" />
                      <span className="font-semibold text-foreground uppercase tracking-widest text-[10px]">{t('invWb.stockByGodown')}</span>
                    </div>
                    <div className="divide-y divide-border/60">
                      {details.stockByGodown.length > 0 ? (
                        details.stockByGodown.map((g, idx) => (
                          <div key={idx} className="px-6 py-3 flex justify-between items-center hover:bg-muted/40 transition-colors">
                            <span className="text-foreground/80">{g.name}</span>
                            <span className="font-medium text-foreground">
                              {formatQuantity(g.qty, selectedItem.unitName)} {selectedItem.unitName}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="px-6 py-8 text-center text-muted-foreground">{t('invWb.noGodownStock')}</div>
                      )}
                    </div>
                  </div>

                  {/* Recent History */}
                  <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
                    <div className="px-6 py-4 border-b border-border bg-muted/60 flex items-center gap-2 sticky top-0 z-10 shadow-sm">
                      <History className="w-4 h-4" />
                      <span className="font-semibold text-foreground uppercase tracking-widest text-[10px]">{t('invWb.recentMovements')}</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 z-20 bg-muted shadow-sm">
                          <tr className="border-b border-border text-[10px] uppercase font-bold tracking-widest text-muted-foreground">
                            <th className="px-6 py-3 align-middle">{t('common.date')}</th>
                            <th className="px-6 py-3 align-middle">{t('common.type')}</th>
                            <th className="px-6 py-3 text-right align-middle">{t('repWb.inward')}</th>
                            <th className="px-6 py-3 text-right align-middle">{t('repWb.outward')}</th>
                            <th className="px-6 py-3 text-right align-middle">{t('invWb.rate')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50">
                          {details.recentHistory.map((h: any, idx: number) => {
                            const mType = getMovementType(h);
                            const qty = (Number(h.qty) || 0) + (Number(h.free_qty) || 0);
                            return (
                              <tr
                                key={idx}
                                onClick={() => handleOpenVoucher(h.voucher_id)}
                                className={cn('hover:bg-muted/40 transition-colors', h.voucher_id && 'cursor-pointer')}
                              >
                                <td className="px-6 py-3 text-sm text-foreground align-middle">
                                  {formatReportDate(h.date || h.created_at?.toDate?.() || '', settings.dateFormat)}
                                </td>
                                <td className="px-6 py-3 align-middle">
                                  <span
                                    className={cn(
                                      'px-2 py-0.5 rounded text-[10px] uppercase font-bold',
                                      mType === 'inward'
                                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                    )}
                                  >
                                    {h.v_type || mType}
                                  </span>
                                </td>
                                <td className="px-6 py-3 text-right text-foreground align-middle">
                                  {mType === 'inward' ? `${formatQuantity(qty, selectedItem.unitName)} ${selectedItem.unitName}` : '-'}
                                </td>
                                <td className="px-6 py-3 text-right text-foreground align-middle">
                                  {mType === 'outward' ? `${formatQuantity(qty, selectedItem.unitName)} ${selectedItem.unitName}` : '-'}
                                </td>
                                <td className="px-6 py-3 text-right text-foreground align-middle">
                                  {formatCurrency(Number(h.rate) || 0)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : (
                <div className="bg-card rounded-xl border border-border p-12 text-center text-muted-foreground italic shadow-inner">
                  {t('invWb.selectQueryPrompt')}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
