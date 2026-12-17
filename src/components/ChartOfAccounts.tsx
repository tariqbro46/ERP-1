import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { erpService, deduplicateByName } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useCacheSync } from '../hooks/useCacheSync';
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FolderOpen,
  FileText,
  Edit2,
  Search,
  Plus,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { formatNumber, formatQuantity, cn } from '../lib/utils';
import { soundService } from '../services/soundService';
import { SkeletonLoader } from './SkeletonLoader';
import { useSettings } from '../contexts/SettingsContext';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { AccountsWorkbench } from './accounts/AccountsWorkbench';
import {
  COA_MASTER_TYPES,
  COA_SECTIONS,
  CoaMasterId,
  CoaSectionId,
  getCoaMasterDef,
} from './accounts/coaMasters';
import {
  InlineMasterCategory,
  MasterInlineFormModal,
  isInlineMasterCategory,
} from './masters/MasterInlineFormModal';

const STANDARD_SYSTEM_GROUPS = [
  { id: 'g_debtors', name: 'Sundry Debtors', nature: 'Asset' },
  { id: 'g_creditors', name: 'Sundry Creditors', nature: 'Liability' },
  { id: 'g_cash', name: 'Cash-in-Hand', nature: 'Asset' },
  { id: 'g_bank', name: 'Bank Accounts', nature: 'Asset' },
  { id: 'g_sales', name: 'Sales Accounts', nature: 'Income' },
  { id: 'g_purchase', name: 'Purchase Accounts', nature: 'Expense' },
  { id: 'g_direct_exp', name: 'Direct Expenses', nature: 'Expense' },
  { id: 'g_indirect_exp', name: 'Indirect Expenses', nature: 'Expense' },
  { id: 'g_direct_inc', name: 'Direct Incomes', nature: 'Income' },
  { id: 'g_indirect_inc', name: 'Indirect Incomes', nature: 'Income' },
  { id: 'g_current_assets', name: 'Current Assets', nature: 'Asset' },
  { id: 'g_current_liabilities', name: 'Current Liabilities', nature: 'Liability' },
  { id: 'g_fixed_assets', name: 'Fixed Assets', nature: 'Asset' },
  { id: 'g_capital', name: 'Capital Account', nature: 'Liability' },
];

const DEDUPED_MASTER_COLLECTIONS = new Set([
  'ledger_groups',
  'voucher_types',
  'stock_groups',
  'stock_categories',
  'units',
  'godowns',
  'employee_categories',
  'employee_groups',
  'attendance_types',
  'pay_heads',
]);

export function ChartOfAccounts() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, company } = useAuth();
  const { language, t } = useLanguage();
  const settings = useSettings();
  const isBn = language === 'bn';

  const masterParam = searchParams.get('master');
  const initialMaster = getCoaMasterDef(masterParam)?.id || null;

  const [selectedMaster, setSelectedMaster] = useState<CoaMasterId | null>(initialMaster);
  const [sectionFilter, setSectionFilter] = useState<'all' | CoaSectionId>('all');

  const [rawGroups, setRawGroups] = useState<any[]>([]);
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [masterItems, setMasterItems] = useState<any[]>([]);
  const [unitsMap, setUnitsMap] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [natureFilter, setNatureFilter] = useState<string>('all');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Inline modal state for Group & inline master alteration/creation
  const [inlineModalOpen, setInlineModalOpen] = useState(false);
  const [inlineCategory, setInlineCategory] = useState<InlineMasterCategory | null>(null);
  const [inlineEditingItem, setInlineEditingItem] = useState<any | null>(null);

  useEffect(() => {
    const matched = getCoaMasterDef(masterParam)?.id || null;
    setSelectedMaster((prev) => (prev === matched ? prev : matched));
  }, [masterParam]);

  const handleSelectMaster = useCallback(
    (masterId: CoaMasterId | null) => {
      setSelectedMaster(masterId);
      setSearch('');
      setNatureFilter('all');
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (masterId) next.set('master', masterId);
          else next.delete('master');
          return next;
        },
        { replace: false }
      );
    },
    [setSearchParams]
  );

  const fetchData = useCallback(
    async (forceRefresh = false) => {
      if (!user?.companyId || !selectedMaster) return;
      try {
        if (forceRefresh) setRefreshing(true);
        else setLoading(true);

        const companyId = user.companyId;
        switch (selectedMaster) {
          case 'groups':
          case 'ledgers': {
            const [g, l] = await Promise.all([
              forceRefresh
                ? deduplicateByName(
                    await erpService.getCollection('ledger_groups', companyId, 5000, true)
                  )
                : erpService.getLedgerGroups(companyId),
              erpService.getLedgers(companyId, forceRefresh),
            ]);
            setRawGroups(g || []);
            setLedgers(l || []);
            break;
          }
          case 'voucher_types': {
            const list = forceRefresh
              ? deduplicateByName(
                  await erpService.getCollection('voucher_types', companyId, 5000, true)
                )
              : await erpService.getVoucherTypes(companyId);
            setMasterItems(list || []);
            break;
          }
          case 'stock_groups': {
            const list = forceRefresh
              ? deduplicateByName(
                  await erpService.getCollection('stock_groups', companyId, 5000, true)
                )
              : await erpService.getStockGroups(companyId);
            setMasterItems(list || []);
            break;
          }
          case 'stock_items': {
            const cachedUnits = erpService.getCachedCollectionSnapshot('units', companyId);
            const [itemsList, unitsList] = await Promise.all([
              erpService.getItems(companyId, forceRefresh),
              cachedUnits ? Promise.resolve(cachedUnits) : erpService.getUnits(companyId),
            ]);
            const uMap: Record<string, string> = {};
            (unitsList || []).forEach((u: any) => {
              if (u?.id && u?.name) uMap[u.id] = u.name;
            });
            setUnitsMap(uMap);
            setMasterItems(itemsList || []);
            break;
          }
          case 'stock_categories': {
            const list = forceRefresh
              ? deduplicateByName(
                  await erpService.getCollection('stock_categories', companyId, 5000, true)
                )
              : await erpService.getStockCategories(companyId);
            setMasterItems(list || []);
            break;
          }
          case 'units': {
            const list = forceRefresh
              ? deduplicateByName(await erpService.getCollection('units', companyId, 5000, true))
              : await erpService.getUnits(companyId);
            setMasterItems(list || []);
            break;
          }
          case 'godowns': {
            const list = await erpService.getGodowns(companyId, forceRefresh);
            setMasterItems(list || []);
            break;
          }
          case 'employee_categories': {
            const list = await erpService.getEmployeeCategories(companyId, forceRefresh);
            setMasterItems(list || []);
            break;
          }
          case 'employee_groups': {
            const list = await erpService.getEmployeeGroups(companyId, forceRefresh);
            setMasterItems(list || []);
            break;
          }
          case 'employees': {
            const list = await erpService.getEmployees(companyId, forceRefresh);
            setMasterItems(list || []);
            break;
          }
          case 'attendance_types': {
            const list = await erpService.getAttendanceTypes(companyId, forceRefresh);
            setMasterItems(list || []);
            break;
          }
          case 'pay_heads': {
            const list = await erpService.getPayHeads(companyId, forceRefresh);
            setMasterItems(deduplicateByName(list || []));
            break;
          }
        }
      } catch (err) {
        console.error('Error fetching chart of accounts master:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user?.companyId, selectedMaster]
  );

  useEffect(() => {
    if (selectedMaster && user?.companyId) {
      fetchData(false);
    }
  }, [selectedMaster, user?.companyId, fetchData]);

  const syncCoaFromCache = useCallback(
    (colName: string) => {
      if (!user?.companyId || !selectedMaster) return;
      const snap = erpService.getCachedCollectionSnapshot(colName, user.companyId);
      if (!snap) return;

      if (selectedMaster === 'groups' || selectedMaster === 'ledgers') {
        if (colName === 'ledger_groups') {
          setRawGroups(deduplicateByName(snap));
        } else if (colName === 'ledgers') {
          setLedgers(snap);
        }
        return;
      }

      if (selectedMaster === 'stock_items' && colName === 'units') {
        const uMap: Record<string, string> = {};
        snap.forEach((u: any) => {
          if (u?.id && u?.name) uMap[u.id] = u.name;
        });
        setUnitsMap(uMap);
        return;
      }

      const activeDef = getCoaMasterDef(selectedMaster);
      if (activeDef && activeDef.collection === colName) {
        setMasterItems(
          DEDUPED_MASTER_COLLECTIONS.has(colName) ? deduplicateByName(snap) : snap
        );
      }
    },
    [user?.companyId, selectedMaster]
  );

  useCacheSync(
    user?.companyId,
    [
      'ledger_groups',
      'ledgers',
      'voucher_types',
      'stock_groups',
      'items',
      'stock_categories',
      'units',
      'godowns',
      'employee_categories',
      'employee_groups',
      'employees',
      'attendance_types',
      'pay_heads',
    ],
    syncCoaFromCache
  );

  // Build unified, robust catalog of accounting groups
  const groups = useMemo(() => {
    const groupMap = new Map<string, any>();

    // 1. Add standard system groups as base reference
    STANDARD_SYSTEM_GROUPS.forEach((sg) => {
      const key = sg.name.toLowerCase().trim();
      groupMap.set(key, { ...sg, isStandard: true, isSynthetic: true });
    });

    // 2. Add/merge actual groups from database
    (rawGroups || []).forEach((g) => {
      if (!g || !g.name) return;
      const key = g.name.toLowerCase().trim();
      const existing = groupMap.get(key);
      groupMap.set(key, {
        ...existing,
        ...g,
        id: g.id || existing?.id || key,
        name: g.name,
        nature: g.nature || existing?.nature || 'Asset',
        isSynthetic: false,
      });
    });

    // 3. Ensure any group referenced in existing ledgers is accounted for
    (ledgers || []).forEach((l) => {
      const gName = (l.group_name || l.ledger_groups?.name || '').trim();
      if (gName) {
        const key = gName.toLowerCase();
        if (!groupMap.has(key)) {
          groupMap.set(key, {
            id: l.group_id || `g_${key.replace(/[^a-z0-9]/g, '_')}`,
            name: gName,
            nature: l.nature || l.ledger_groups?.nature || 'Asset',
            isSynthetic: true,
          });
        }
      }
    });

    return Array.from(groupMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [rawGroups, ledgers]);

  // Robust function to determine if a ledger belongs to a group
  const isLedgerInGroup = useCallback(
    (l: any, group: any): boolean => {
      if (!l || !group) return false;

      const groupNameLower = (group.name || '').toLowerCase().trim();
      const ledgerGroupName = (l.group_name || l.ledger_groups?.name || l.group || '')
        .toLowerCase()
        .trim();
      const ledgerGroupId = String(
        l.group_id || l.ledger_groups?.id || l.parent_group_id || (l as any).groupId || ''
      ).trim();

      const isDebtorGroup = groupNameLower.includes('debtor') || groupNameLower.includes('receivable');
      const isCreditorGroup = groupNameLower.includes('creditor') || groupNameLower.includes('payable');

      if (ledgerGroupId && (ledgerGroupId === group.id || ledgerGroupId === group.parent_id)) {
        return true;
      }

      if (groupNameLower && ledgerGroupName && groupNameLower === ledgerGroupName) {
        return true;
      }

      const sameNamedGroupIds = rawGroups
        .filter((g) => (g.name || '').toLowerCase().trim() === groupNameLower)
        .map((g) => g.id);

      if (sameNamedGroupIds.length > 0 && sameNamedGroupIds.includes(ledgerGroupId)) {
        return true;
      }

      if (isDebtorGroup) {
        if (ledgerGroupId === 'g_debtors' || sameNamedGroupIds.includes('g_debtors')) return true;
        if (
          ledgerGroupName.includes('debtor') ||
          ledgerGroupName.includes('customer') ||
          ledgerGroupName.includes('client') ||
          ledgerGroupName.includes('receivable') ||
          ledgerGroupName.includes('গ্রাহক') ||
          ledgerGroupName.includes('দেনাদার')
        ) {
          const lNameLower = ((l.name || '') + ' ' + (l.alias || '')).toLowerCase();
          const isExpense =
            lNameLower.includes('expense') ||
            lNameLower.includes('expence') ||
            lNameLower.includes('খরচ') ||
            lNameLower.includes('ব্যয়') ||
            l.nature === 'Expense';
          if (!isExpense) return true;
        }

        const matchingRawGroup = rawGroups.find((g) => g.id === ledgerGroupId);
        if (matchingRawGroup) {
          const rawParentId = matchingRawGroup.parent_id || matchingRawGroup.parent_group_id;
          const rawParentName = (
            matchingRawGroup.parent_name ||
            matchingRawGroup.parent ||
            ''
          ).toLowerCase();
          if (
            rawParentId === group.id ||
            rawParentId === 'g_debtors' ||
            sameNamedGroupIds.includes(rawParentId) ||
            rawParentName.includes('debtor') ||
            rawParentName.includes('receivable')
          ) {
            return true;
          }
        }

        if ((l as any).party_type === 'customer' || (l as any).is_customer) {
          return true;
        }
      }

      if (isCreditorGroup) {
        if (ledgerGroupId === 'g_creditors' || sameNamedGroupIds.includes('g_creditors')) return true;
        if (
          ledgerGroupName.includes('creditor') ||
          ledgerGroupName.includes('supplier') ||
          ledgerGroupName.includes('vendor') ||
          ledgerGroupName.includes('payable') ||
          ledgerGroupName.includes('সরবরাহকারী') ||
          ledgerGroupName.includes('পাওনাদার')
        ) {
          return true;
        }

        const matchingRawGroup = rawGroups.find((g) => g.id === ledgerGroupId);
        if (matchingRawGroup) {
          const rawParentId = matchingRawGroup.parent_id || matchingRawGroup.parent_group_id;
          const rawParentName = (
            matchingRawGroup.parent_name ||
            matchingRawGroup.parent ||
            ''
          ).toLowerCase();
          if (
            rawParentId === group.id ||
            rawParentId === 'g_creditors' ||
            sameNamedGroupIds.includes(rawParentId) ||
            rawParentName.includes('creditor') ||
            rawParentName.includes('payable')
          ) {
            return true;
          }
        }
      }

      if (groupNameLower === 'current assets') {
        const isSpecialChild =
          ledgerGroupName.includes('debtor') ||
          ledgerGroupName.includes('creditor') ||
          ledgerGroupName.includes('bank') ||
          ledgerGroupName.includes('cash') ||
          ledgerGroupId === 'g_debtors' ||
          ledgerGroupId === 'g_bank' ||
          ledgerGroupId === 'g_cash';

        if (isSpecialChild) {
          return false;
        }
      }

      if (groupNameLower === 'current liabilities') {
        const isSpecialChild =
          ledgerGroupName.includes('creditor') ||
          ledgerGroupName.includes('supplier') ||
          ledgerGroupName.includes('vendor') ||
          ledgerGroupId === 'g_creditors';

        if (isSpecialChild) {
          return false;
        }
      }

      const matchingRawGroup = rawGroups.find((g) => g.id === ledgerGroupId);
      if (matchingRawGroup && matchingRawGroup.parent_id) {
        if (
          matchingRawGroup.parent_id === group.id ||
          sameNamedGroupIds.includes(matchingRawGroup.parent_id)
        ) {
          return true;
        }
      }

      return false;
    },
    [rawGroups]
  );

  // Filtered ledgers by search term
  const filteredLedgers = useMemo(() => {
    const term = search.toLowerCase().trim();
    if (!term) return ledgers;
    return ledgers
      .filter(
        (l) =>
          (l.name && l.name.toLowerCase().includes(term)) ||
          (l.alias && l.alias.toLowerCase().includes(term)) ||
          (l.group_name && l.group_name.toLowerCase().includes(term)) ||
          (l.ledger_groups?.name && l.ledger_groups.name.toLowerCase().includes(term)) ||
          (l.contact_phone && l.contact_phone.includes(term)) ||
          (l.primary_mobile && l.primary_mobile.includes(term))
      )
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [ledgers, search]);

  // Groups mapped with their respective ledgers
  const groupDataList = useMemo(() => {
    return groups.map((group) => {
      const matchingLedgers = filteredLedgers
        .filter((l) => isLedgerInGroup(l, group))
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

      const totalBalance = matchingLedgers.reduce((sum, l) => {
        return sum + Number(l.current_balance ?? l.opening_balance ?? 0);
      }, 0);

      return {
        ...group,
        ledgers: matchingLedgers,
        count: matchingLedgers.length,
        totalBalance,
      };
    });
  }, [groups, filteredLedgers, isLedgerInGroup]);

  // Filter groups according to search and nature tabs
  const displayGroups = useMemo(() => {
    const term = search.trim().toLowerCase();
    return groupDataList.filter((g) => {
      if (natureFilter !== 'all') {
        if (natureFilter === 'debtors') {
          const gLow = g.name.toLowerCase();
          const isDebtor =
            gLow.includes('debtor') ||
            gLow.includes('receivable') ||
            gLow.includes('customer') ||
            gLow.includes('client') ||
            gLow.includes('গ্রাহক') ||
            gLow.includes('দেনাদার');
          if (!isDebtor) return false;
        }
        if (natureFilter === 'creditors') {
          const gLow = g.name.toLowerCase();
          const isCreditor =
            gLow.includes('creditor') ||
            gLow.includes('payable') ||
            gLow.includes('supplier') ||
            gLow.includes('vendor') ||
            gLow.includes('সরবরাহকারী') ||
            gLow.includes('পাওনাদার');
          if (!isCreditor) return false;
        }
        if (['Asset', 'Liability', 'Income', 'Expense'].includes(natureFilter) && g.nature !== natureFilter) {
          return false;
        }
      }
      if (term !== '') {
        if (selectedMaster === 'groups') {
          return (
            g.name.toLowerCase().includes(term) ||
            String(g.nature || '').toLowerCase().includes(term) ||
            String(g.alias || '').toLowerCase().includes(term) ||
            String(g.parent_name || '').toLowerCase().includes(term) ||
            g.count > 0
          );
        }
        return g.count > 0;
      }
      return true;
    });
  }, [groupDataList, natureFilter, search, selectedMaster]);

  // Filtered flat items for non-hierarchy masters
  const filteredMasterItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [...(masterItems || [])].sort((a, b) =>
      String(a?.name || a?.label || '').localeCompare(String(b?.name || b?.label || ''))
    );
    if (!q) return list;
    return list.filter((it) => {
      const hay = [
        it?.name,
        it?.label,
        it?.alias,
        it?.formal_name,
        it?.base_type,
        it?.prefix,
        it?.parent_group,
        it?.parent_category,
        it?.category_name,
        it?.category,
        it?.group_name,
        it?.group,
        it?.part_no,
        it?.location,
        it?.address,
        it?.designation,
        it?.department,
        it?.attendance_type,
        it?.type,
        it?.calculationType,
        it?.description,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [masterItems, search]);

  const getMasterItemMeta = useCallback(
    (masterId: CoaMasterId, item: any): { parentOrType: string; details: string } => {
      switch (masterId) {
        case 'voucher_types':
          return {
            parentOrType: item.base_type || 'Voucher',
            details:
              [
                item.prefix ? `${t('alterWb.prefixLabel')}: ${item.prefix}` : '',
                item.module === 'payroll' ? t('coa.sec.payroll') : '',
                item.description || '',
              ]
                .filter(Boolean)
                .join(' · ') || '—',
          };
        case 'stock_groups':
          return {
            parentOrType:
              item.parent_group || item.parent_name || t('alterWb.noParentCategory'),
            details:
              [
                item.should_quantities_be_added
                  ? t('alterWb.shouldQuantitiesAddedLabel')
                  : '',
                item.description || '',
              ]
                .filter(Boolean)
                .join(' · ') || '—',
          };
        case 'stock_items': {
          const unitLabel = item.unit_name || unitsMap[item.unit_id] || '';
          const qtyVal = Number(item.current_stock ?? item.opening_qty ?? 0);
          return {
            parentOrType:
              item.group_name || item.group || item.category || t('item.primaryGroup'),
            details:
              [
                unitLabel,
                item.part_no ? `Part: ${item.part_no}` : '',
                qtyVal !== 0 ? `${formatQuantity(qtyVal, unitLabel)} ${unitLabel}`.trim() : '',
              ]
                .filter(Boolean)
                .join(' · ') || '—',
          };
        }
        case 'stock_categories':
          return {
            parentOrType: item.parent_category || t('alterWb.noParentCategory'),
            details: item.description || '—',
          };
        case 'units':
          return {
            parentOrType: item.formal_name || '—',
            details: `${t('alterWb.decimalsShort')}: ${item.decimal_places ?? 0}`,
          };
        case 'godowns':
          return {
            parentOrType: item.location || item.address || '—',
            details:
              [item.contact_person, item.phone || item.contact_phone, item.description]
                .filter(Boolean)
                .join(' · ') || '—',
          };
        case 'employee_categories':
          return {
            parentOrType:
              [
                item.allocate_revenue !== false ? t('alterWb.allocateRevenueLabel') : '',
                item.allocate_non_revenue ? t('alterWb.allocateNonRevenueLabel') : '',
              ]
                .filter(Boolean)
                .join(' · ') || '—',
            details: item.description || '—',
          };
        case 'employee_groups':
          return {
            parentOrType: item.category_name || t('alterWb.primaryEmployeeCategory'),
            details:
              [item.parent_group, item.description].filter(Boolean).join(' · ') || '—',
          };
        case 'employees':
          return {
            parentOrType: item.group_name || item.designation || '—',
            details:
              [item.department, item.phone, item.status].filter(Boolean).join(' · ') || '—',
          };
        case 'attendance_types':
          return {
            parentOrType: item.attendance_type || '—',
            details: [item.period_type, item.description].filter(Boolean).join(' · ') || '—',
          };
        case 'pay_heads':
          return {
            parentOrType: item.type || 'Earning',
            details:
              [
                item.calculationType,
                item.percentage ? `${item.percentage}%` : '',
                item.ratePerHour ? `${item.ratePerHour}/hr` : '',
                item.description,
              ]
                .filter(Boolean)
                .join(' · ') || '—',
          };
        default:
          return { parentOrType: '—', details: '—' };
      }
    },
    [t, unitsMap]
  );

  const toggleGroupCollapse = useCallback((groupKey: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  }, []);

  const expandAll = useCallback(() => {
    setCollapsedGroups({});
    soundService.play('click');
  }, []);

  const collapseAll = useCallback(() => {
    const allCollapsed: Record<string, boolean> = {};
    groups.forEach((g) => {
      allCollapsed[g.name] = true;
    });
    setCollapsedGroups(allCollapsed);
    soundService.play('click');
  }, [groups]);

  const handleEditGroup = useCallback((group: any) => {
    setInlineCategory('groups');
    setInlineEditingItem(group);
    setInlineModalOpen(true);
  }, []);

  const handleCreateMasterItem = useCallback(() => {
    if (!selectedMaster) return;
    switch (selectedMaster) {
      case 'ledgers':
        navigate('/accounts/ledgers/new');
        break;
      case 'stock_items':
        navigate('/inventory/items/new');
        break;
      case 'godowns':
        navigate('/inventory/godowns?new=true');
        break;
      case 'employees':
        navigate('/employees?new=true');
        break;
      default:
        if (isInlineMasterCategory(selectedMaster)) {
          setInlineCategory(selectedMaster);
          setInlineEditingItem(null);
          setInlineModalOpen(true);
        }
        break;
    }
  }, [selectedMaster, navigate]);

  const handleEditMasterItem = useCallback(
    (item: any) => {
      if (!selectedMaster || !item) return;
      switch (selectedMaster) {
        case 'ledgers':
          navigate(`/accounts/ledgers/edit/${item.id}`);
          break;
        case 'stock_items':
          navigate(`/inventory/items/edit/${item.id}`);
          break;
        case 'godowns':
          navigate(`/inventory/godowns?edit=${encodeURIComponent(item.id)}`);
          break;
        case 'employees':
          navigate(`/employees?edit=${encodeURIComponent(item.id)}`);
          break;
        default:
          if (isInlineMasterCategory(selectedMaster)) {
            setInlineCategory(selectedMaster);
            setInlineEditingItem(item);
            setInlineModalOpen(true);
          }
          break;
      }
    },
    [selectedMaster, navigate]
  );

  const handleInlineModalSaved = useCallback(
    (savedItem: any, isNew: boolean) => {
      if (!inlineCategory) return;
      if (inlineCategory === 'groups') {
        const snap = user?.companyId
          ? erpService.getCachedCollectionSnapshot('ledger_groups', user.companyId)
          : null;
        if (snap) {
          setRawGroups(deduplicateByName(snap));
        } else if (savedItem) {
          setRawGroups((prev) =>
            isNew
              ? deduplicateByName([...prev, savedItem])
              : prev.map((g) => (g.id === savedItem.id ? { ...g, ...savedItem } : g))
          );
        }
        return;
      }

      const activeDef = getCoaMasterDef(inlineCategory);
      const snap =
        activeDef && user?.companyId
          ? erpService.getCachedCollectionSnapshot(activeDef.collection, user.companyId)
          : null;
      if (snap) {
        setMasterItems(
          DEDUPED_MASTER_COLLECTIONS.has(activeDef!.collection)
            ? deduplicateByName(snap)
            : snap
        );
      } else if (savedItem && selectedMaster === inlineCategory) {
        setMasterItems((prev) =>
          isNew
            ? [...prev, savedItem]
            : prev.map((it) => (it.id === savedItem.id ? { ...it, ...savedItem } : it))
        );
      }
    },
    [inlineCategory, selectedMaster, user?.companyId]
  );

  const handleInlineModalDeleted = useCallback(
    (deletedId: string) => {
      if (!inlineCategory) return;
      if (inlineCategory === 'groups') {
        const snap = user?.companyId
          ? erpService.getCachedCollectionSnapshot('ledger_groups', user.companyId)
          : null;
        if (snap) {
          setRawGroups(deduplicateByName(snap));
        } else {
          setRawGroups((prev) => prev.filter((g) => g.id !== deletedId));
        }
        return;
      }

      const activeDef = getCoaMasterDef(inlineCategory);
      const snap =
        activeDef && user?.companyId
          ? erpService.getCachedCollectionSnapshot(activeDef.collection, user.companyId)
          : null;
      if (snap) {
        setMasterItems(
          DEDUPED_MASTER_COLLECTIONS.has(activeDef!.collection)
            ? deduplicateByName(snap)
            : snap
        );
      } else if (selectedMaster === inlineCategory) {
        setMasterItems((prev) => prev.filter((it) => it.id !== deletedId));
      }
    },
    [inlineCategory, selectedMaster, user?.companyId]
  );

  // Helper for balance display and color coding (Classic mode)
  const renderBalance = (ledger: any, groupName: string) => {
    const balance = Number(ledger.current_balance ?? ledger.opening_balance ?? 0);
    const gLower = groupName.toLowerCase();
    const isDebtor = gLower.includes('debtor');
    const isCreditor = gLower.includes('creditor');

    if (balance === 0) {
      return <span className="text-muted-foreground font-mono tabular-nums">0.00</span>;
    }

    let isDr = balance > 0;
    let badgeColor = 'text-emerald-500';

    if (isDebtor) {
      isDr = balance >= 0;
      badgeColor = isDr ? 'text-emerald-500 font-bold' : 'text-rose-500 font-bold';
    } else if (isCreditor) {
      isDr = balance > 0;
      badgeColor = balance <= 0 ? 'text-rose-500 font-bold' : 'text-emerald-500 font-bold';
    } else {
      badgeColor = isDr ? 'text-emerald-500' : 'text-rose-500';
    }

    return (
      <span
        className={cn(
          'font-mono text-xs flex items-center justify-end gap-1.5 tabular-nums',
          badgeColor
        )}
      >
        <span>{formatNumber(Math.abs(balance))}</span>
        <span
          className={cn(
            'text-[9px] px-1 py-0.2 rounded font-bold uppercase',
            isDr ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500'
          )}
        >
          {isDr ? 'Dr' : 'Cr'}
        </span>
      </span>
    );
  };

  const getLedgerExportBalance = (ledger: any, groupName: string) => {
    const balance = Number(ledger.current_balance ?? ledger.opening_balance ?? 0);
    const gLower = (groupName || '').toLowerCase();
    const isDebtor = gLower.includes('debtor');
    const isCreditor = gLower.includes('creditor');
    if (balance === 0) return { amount: 0, type: '' };
    let isDr = balance > 0;
    if (isDebtor) isDr = balance >= 0;
    else if (isCreditor) isDr = balance > 0;
    return {
      amount: Math.abs(balance),
      type: isDr ? 'Dr' : 'Cr',
    };
  };

  const selectedMasterDef = getCoaMasterDef(selectedMaster);

  const accountsSubtitle = [
    selectedMasterDef ? t(selectedMasterDef.listTitleKey) : t('coa.listOfMasters'),
    !selectedMaster && sectionFilter !== 'all' ? t(`coa.sec.${sectionFilter}`) : null,
    selectedMaster === 'ledgers' || selectedMaster === 'groups'
      ? natureFilter === 'all'
        ? t('wb.tab.all')
        : `Filter: ${natureFilter}`
      : null,
    search.trim() ? `Search: "${search.trim()}"` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  const buildMasterExportPrintHtml = () => {
    if (!selectedMaster) {
      const q = search.trim().toLowerCase();
      const visibleMasters = COA_MASTER_TYPES.filter((m) => {
        if (sectionFilter !== 'all' && m.section !== sectionFilter) return false;
        if (!q) return true;
        return (
          t(m.labelKey).toLowerCase().includes(q) ||
          t(m.descKey).toLowerCase().includes(q)
        );
      });
      return buildReportPrintHtml({
        title: t('coa.listOfMasters'),
        subtitle: accountsSubtitle,
        settings,
        company,
        summaryCards: [{ label: t('coa.listOfMasters'), value: String(visibleMasters.length) }],
        sections: [
          {
            columns: [
              { label: '#', align: 'center', width: '8%' },
              { label: t('coa.col.masterType'), align: 'left', width: '32%' },
              { label: t('alterWb.col.group'), align: 'left', width: '22%' },
              { label: t('coa.col.details'), align: 'left', width: '38%' },
            ],
            rows: visibleMasters.map((m, idx) => ({
              cells: [
                String(idx + 1),
                t(m.labelKey),
                t(`coa.sec.${m.section}`),
                t(m.descKey),
              ],
            })),
          },
        ],
      });
    }

    if (selectedMaster === 'ledgers' || selectedMaster === 'groups') {
      const isSearch = selectedMaster === 'ledgers' && search.trim().length > 0;
      const rows: Array<{
        cells: string[];
        tone?: 'positive' | 'negative' | 'neutral';
        isTotal?: boolean;
        isGroupHeader?: boolean;
      }> = [];

      if (isSearch) {
        filteredLedgers.forEach((ledger, idx) => {
          const gName = ledger.group_name || ledger.ledger_groups?.name || 'General Accounts';
          const bal = getLedgerExportBalance(ledger, gName);
          rows.push({
            cells: [
              String(idx + 1),
              ledger.name || '',
              gName,
              ledger.contact_phone || ledger.primary_mobile || '—',
              bal.amount === 0 ? '0.00' : `${formatNumber(bal.amount)} ${bal.type}`,
            ],
            tone: bal.type === 'Dr' ? 'positive' : bal.type === 'Cr' ? 'negative' : 'neutral',
          });
        });
      } else {
        let rowNum = 0;
        displayGroups.forEach((group) => {
          const grpBal = getLedgerExportBalance({ current_balance: group.totalBalance }, group.name);
          rows.push({
            cells: [
              '',
              `${group.name} (${group.nature}) [${group.count}]`,
              group.nature || '',
              '—',
              grpBal.amount === 0 ? '0.00' : `${formatNumber(grpBal.amount)} ${grpBal.type}`,
            ],
            isGroupHeader: true,
          });
          (group.ledgers || []).forEach((ledger: any) => {
            rowNum += 1;
            const bal = getLedgerExportBalance(ledger, group.name);
            rows.push({
              cells: [
                String(rowNum),
                `    ↳ ${ledger.name || ''}`,
                group.name || '',
                ledger.contact_phone || ledger.primary_mobile || '—',
                bal.amount === 0 ? '0.00' : `${formatNumber(bal.amount)} ${bal.type}`,
              ],
              tone: bal.type === 'Dr' ? 'positive' : bal.type === 'Cr' ? 'negative' : 'neutral',
            });
          });
        });
      }

      const scopedLedgerCount = isSearch
        ? filteredLedgers.length
        : new Set(
            displayGroups.flatMap((g: any) =>
              (g.ledgers || []).map((l: any) => l.id || l.name)
            )
          ).size;

      return buildReportPrintHtml({
        title: selectedMasterDef ? t(selectedMasterDef.listTitleKey) : t('accounts.chartOfAccounts'),
        subtitle: accountsSubtitle,
        settings,
        company,
        summaryCards: [
          {
            label: t('coa.master.ledgers'),
            value: String(scopedLedgerCount),
          },
          { label: t('coa.master.groups'), value: String(displayGroups.length) },
        ],
        sections: [
          {
            columns: [
              { label: '#', align: 'center', width: '7%' },
              { label: t('common.particulars'), align: 'left', width: '37%' },
              { label: t('wb.col.group'), align: 'left', width: '22%' },
              { label: t('wb.col.phone'), align: 'left', width: '16%' },
              { label: t('wb.col.balance'), align: 'right', width: '18%' },
            ],
            rows,
          },
        ],
      });
    }

    return buildReportPrintHtml({
      title: selectedMasterDef ? t(selectedMasterDef.listTitleKey) : t('accounts.chartOfAccounts'),
      subtitle: accountsSubtitle,
      settings,
      company,
      summaryCards: [
        {
          label: selectedMasterDef ? t(selectedMasterDef.labelKey) : '',
          value: String(filteredMasterItems.length),
        },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '8%' },
            { label: t('common.particulars'), align: 'left', width: '34%' },
            { label: t('coa.col.parentOrCategory'), align: 'left', width: '24%' },
            { label: t('coa.col.details'), align: 'left', width: '34%' },
          ],
          rows: filteredMasterItems.map((item, idx) => {
            const meta = getMasterItemMeta(selectedMaster, item);
            return {
              cells: [
                String(idx + 1),
                String(item.name || item.label || item.id || ''),
                meta.parentOrType,
                meta.details,
              ],
            };
          }),
        },
      ],
    });
  };

  const handleExportExcel = () => {
    if (!selectedMaster) {
      const q = search.trim().toLowerCase();
      const visibleMasters = COA_MASTER_TYPES.filter((m) => {
        if (sectionFilter !== 'all' && m.section !== sectionFilter) return false;
        if (!q) return true;
        return t(m.labelKey).toLowerCase().includes(q) || t(m.descKey).toLowerCase().includes(q);
      });
      exportStructuredExcel({
        fileName: 'Chart_of_Accounts_Masters',
        sheetName: 'Masters',
        title: t('coa.listOfMasters'),
        subtitle: accountsSubtitle,
        headers: ['#', t('coa.col.masterType'), t('alterWb.col.group'), t('coa.col.details')],
        rows: visibleMasters.map((m, idx) => ({
          '#': idx + 1,
          [t('coa.col.masterType')]: t(m.labelKey),
          [t('alterWb.col.group')]: t(`coa.sec.${m.section}`),
          [t('coa.col.details')]: t(m.descKey),
        })),
        settings,
        company,
      });
      return;
    }

    if (selectedMaster === 'ledgers' || selectedMaster === 'groups') {
      const isSearch = selectedMaster === 'ledgers' && search.trim().length > 0;
      const headers = ['#', 'Ledger / Group Name', 'Group', 'Nature', 'Phone', 'Credit Limit', 'Balance', 'Dr/Cr'];
      const rows: Record<string, any>[] = [];

      if (isSearch) {
        filteredLedgers.forEach((ledger, idx) => {
          const gName = ledger.group_name || ledger.ledger_groups?.name || 'General Accounts';
          const bal = getLedgerExportBalance(ledger, gName);
          rows.push({
            '#': idx + 1,
            'Ledger / Group Name': ledger.name || '',
            Group: gName,
            Nature: ledger.nature || '',
            Phone: ledger.contact_phone || ledger.primary_mobile || '',
            'Credit Limit': ledger.credit_limit ? Number(Number(ledger.credit_limit).toFixed(2)) : '',
            Balance: Number(bal.amount.toFixed(2)),
            'Dr/Cr': bal.type,
          });
        });
      } else {
        let rowNum = 0;
        displayGroups.forEach((group) => {
          const grpBal = getLedgerExportBalance({ current_balance: group.totalBalance }, group.name);
          rows.push({
            '#': '',
            'Ledger / Group Name': `[GROUP] ${group.name}`,
            Group: group.name,
            Nature: group.nature || '',
            Phone: '',
            'Credit Limit': '',
            Balance: Number(grpBal.amount.toFixed(2)),
            'Dr/Cr': grpBal.type,
          });
          (group.ledgers || []).forEach((ledger: any) => {
            rowNum += 1;
            const bal = getLedgerExportBalance(ledger, group.name);
            rows.push({
              '#': rowNum,
              'Ledger / Group Name': ledger.name || '',
              Group: group.name,
              Nature: ledger.nature || group.nature || '',
              Phone: ledger.contact_phone || ledger.primary_mobile || '',
              'Credit Limit': ledger.credit_limit ? Number(Number(ledger.credit_limit).toFixed(2)) : '',
              Balance: Number(bal.amount.toFixed(2)),
              'Dr/Cr': bal.type,
            });
          });
        });
      }

      exportStructuredExcel({
        fileName: `Chart_of_Accounts_${selectedMaster}`,
        sheetName: 'Chart of Accounts',
        title: selectedMasterDef ? t(selectedMasterDef.listTitleKey) : 'Chart of Accounts',
        subtitle: accountsSubtitle,
        headers,
        rows,
        settings,
        company,
      });
      return;
    }

    const headers = ['#', t('common.particulars'), t('coa.col.parentOrCategory'), t('coa.col.details')];
    const rows = filteredMasterItems.map((item, idx) => {
      const meta = getMasterItemMeta(selectedMaster, item);
      return {
        '#': idx + 1,
        [t('common.particulars')]: String(item.name || item.label || item.id || ''),
        [t('coa.col.parentOrCategory')]: meta.parentOrType,
        [t('coa.col.details')]: meta.details,
      };
    });

    exportStructuredExcel({
      fileName: `COA_${selectedMaster}`,
      sheetName: selectedMaster,
      title: selectedMasterDef ? t(selectedMasterDef.listTitleKey) : 'Chart of Accounts',
      subtitle: accountsSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handlePrint = () => {
    executePrint(buildMasterExportPrintHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title: selectedMasterDef ? t(selectedMasterDef.listTitleKey) : t('coa.listOfMasters'),
      subtitle: accountsSubtitle,
      fileName: selectedMaster ? `COA_${selectedMaster}` : 'Chart_of_Accounts',
      htmlContent: buildMasterExportPrintHtml(),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    if (!selectedMaster) {
      const q = search.trim().toLowerCase();
      const visibleMasters = COA_MASTER_TYPES.filter((m) => {
        if (sectionFilter !== 'all' && m.section !== sectionFilter) return false;
        if (!q) return true;
        return (
          t(m.labelKey).toLowerCase().includes(q) ||
          t(m.descKey).toLowerCase().includes(q)
        );
      });
      shareReportViaEmail({
        title: t('coa.listOfMasters'),
        subtitle: accountsSubtitle,
        settings,
        company,
        summaryLines: visibleMasters.map((m) => `- ${t(m.labelKey)}: ${t(m.descKey)}`),
      });
      return;
    }

    if (selectedMaster === 'ledgers' || selectedMaster === 'groups') {
      const scopedList = search.trim()
        ? filteredLedgers
        : Array.from(
            new Map(
              displayGroups
                .flatMap((g: any) => g.ledgers || [])
                .map((l: any) => [l.id || l.name, l])
            ).values()
          );
      const sourceList = scopedList;
      shareReportViaEmail({
        title: selectedMasterDef ? t(selectedMasterDef.listTitleKey) : 'Chart of Accounts',
        subtitle: accountsSubtitle,
        settings,
        company,
        summaryLines: [
          `Total Ledgers: ${sourceList.length}`,
          `Groups Shown: ${displayGroups.length}`,
          '',
          ...sourceList.slice(0, 15).map((ledger) => {
            const gName = ledger.group_name || ledger.ledger_groups?.name || 'General Accounts';
            const bal = getLedgerExportBalance(ledger, gName);
            return `- ${ledger.name} (${gName}): ${formatNumber(bal.amount)} ${bal.type}`.trim();
          }),
          ...(sourceList.length > 15 ? [`... and ${sourceList.length - 15} more ledgers`] : []),
        ],
      });
      return;
    }

    shareReportViaEmail({
      title: selectedMasterDef ? t(selectedMasterDef.listTitleKey) : 'Chart of Accounts',
      subtitle: accountsSubtitle,
      settings,
      company,
      summaryLines: [
        `Total Records: ${filteredMasterItems.length}`,
        '',
        ...filteredMasterItems.slice(0, 20).map((item) => {
          const meta = getMasterItemMeta(selectedMaster, item);
          return `- ${item.name || item.label || item.id} (${meta.parentOrType})`;
        }),
        ...(filteredMasterItems.length > 20
          ? [`... and ${filteredMasterItems.length - 20} more`]
          : []),
      ],
    });
  };

  const inlineCategoryLabel = inlineCategory
    ? t(getCoaMasterDef(inlineCategory)?.labelKey || `alter.${inlineCategory}`)
    : '';

  useEffect(() => {
    const subviewTitle =
      inlineModalOpen && inlineCategory
        ? `${inlineEditingItem ? t('common.edit') : t('alterWb.createTitle')} ${inlineCategoryLabel}`
        : null;
    window.dispatchEvent(new CustomEvent('coa_active_subview', { detail: subviewTitle }));
    return () => {
      window.dispatchEvent(new CustomEvent('coa_active_subview', { detail: null }));
    };
  }, [inlineModalOpen, inlineCategory, inlineEditingItem, inlineCategoryLabel, t]);

  useEffect(() => {
    if (settings.accountsPageUiStyle === 'workbench') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        inlineModalOpen ||
        (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open'))
      ) {
        return;
      }
      if (e.key === 'Escape') {
        if (search) {
          e.preventDefault();
          setSearch('');
        } else if (selectedMaster) {
          e.preventDefault();
          handleSelectMaster(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settings.accountsPageUiStyle, inlineModalOpen, search, selectedMaster, handleSelectMaster]);

  const inlineExistingItems = useMemo(() => {
    if (inlineCategory === 'groups') return groups;
    return masterItems;
  }, [inlineCategory, groups, masterItems]);

  const inlineModal = (
    <MasterInlineFormModal
      isOpen={inlineModalOpen}
      category={inlineCategory}
      categoryLabel={inlineCategoryLabel}
      companyId={user?.companyId}
      editingItem={inlineEditingItem}
      existingItems={inlineExistingItems}
      onClose={() => {
        setInlineModalOpen(false);
        setInlineEditingItem(null);
      }}
      onSaved={handleInlineModalSaved}
      onDeleted={handleInlineModalDeleted}
    />
  );

  if (settings.accountsPageUiStyle === 'workbench') {
    return (
      <>
        <AccountsWorkbench
          selectedMaster={selectedMaster}
          onSelectMaster={handleSelectMaster}
          sectionFilter={sectionFilter}
          onSectionFilterChange={setSectionFilter}
          masterItems={filteredMasterItems}
          getMasterItemMeta={getMasterItemMeta}
          ledgers={ledgers}
          filteredLedgers={filteredLedgers}
          displayGroups={displayGroups}
          collapsedGroups={collapsedGroups}
          loading={loading}
          refreshing={refreshing}
          search={search}
          onSearchChange={setSearch}
          natureFilter={natureFilter}
          onNatureFilterChange={setNatureFilter}
          onToggleGroupCollapse={toggleGroupCollapse}
          onExpandAll={expandAll}
          onCollapseAll={collapseAll}
          onRefresh={() => fetchData(true)}
          onCreateLedger={(groupId) =>
            navigate(groupId ? `/accounts/ledgers/new?group_id=${groupId}` : '/accounts/ledgers/new')
          }
          onViewStatement={(ledgerId) => navigate(`/reports/ledger?ledgerId=${ledgerId}`)}
          onEditLedger={(ledgerId) => navigate(`/accounts/ledgers/edit/${ledgerId}`)}
          onEditGroup={handleEditGroup}
          onCreateMasterItem={handleCreateMasterItem}
          onEditMasterItem={handleEditMasterItem}
          onExportExcel={handleExportExcel}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onEmailReport={handleEmailReport}
          isInlineModalOpen={inlineModalOpen}
        />
        {inlineModal}
      </>
    );
  }

  // Classic Chart of Accounts View (with TallyPrime List of Masters & List of ... drill-down)
  const visibleClassicMasters = COA_MASTER_TYPES.filter((m) => {
    if (sectionFilter !== 'all' && m.section !== sectionFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t(m.labelKey).toLowerCase().includes(q) ||
      t(m.listTitleKey).toLowerCase().includes(q) ||
      t(m.descKey).toLowerCase().includes(q)
    );
  });

  const isClassicHierarchy = selectedMaster === 'ledgers' || selectedMaster === 'groups';

  return (
    <div className="flex flex-col h-full bg-background font-mono transition-colors text-[11px] overflow-hidden select-none">
      {/* Permanent Fixed Header */}
      <div className="flex-none bg-background/95 backdrop-blur-sm border-b border-border z-30 shadow-xs py-3 px-4 lg:px-6 space-y-2.5">
        {/* Search & Action Controls Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder={
                !selectedMasterDef
                  ? t('coa.searchMasters')
                  : isClassicHierarchy
                  ? isBn
                    ? 'লেজারের নাম, গ্রুপ বা ফোন নম্বর দিয়ে খুঁজুন...'
                    : 'Search ledgers by name, alias, group, or phone...'
                  : t('coa.searchListPlaceholder', { name: t(selectedMasterDef.labelKey) })
              }
              value={search || ''}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-card border border-border text-foreground pl-10 pr-8 py-2 text-[11px] outline-none focus:border-primary transition-colors rounded-lg font-mono placeholder:text-muted-foreground"
              autoFocus
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs cursor-pointer font-bold"
              >
                ✕
              </button>
            )}
          </div>

          {selectedMaster && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => fetchData(true)}
                disabled={refreshing}
                className="px-2.5 py-1.5 border border-border text-foreground hover:bg-muted text-[11px] font-semibold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
                title={isBn ? 'ডেটাবেজ থেকে রিফ্রেশ করুন' : 'Refresh from database'}
              >
                <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin text-primary')} />
                <span className="hidden sm:inline">{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
              </button>

              {isClassicHierarchy && (
                <>
                  <button
                    onClick={expandAll}
                    className="px-2.5 py-1.5 border border-border text-foreground hover:bg-muted text-[11px] font-semibold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
                    title={isBn ? 'সকল গ্রুপ খুলুন' : 'Expand All Groups'}
                  >
                    <span>{isBn ? 'সব প্রসারিত' : 'Expand All'}</span>
                  </button>

                  <button
                    onClick={collapseAll}
                    className="px-2.5 py-1.5 border border-border text-foreground hover:bg-muted text-[11px] font-semibold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
                    title={isBn ? 'সকল গ্রুপ বন্ধ করুন' : 'Collapse All Groups'}
                  >
                    <span>{isBn ? 'সব সংকুচিত' : 'Collapse All'}</span>
                  </button>
                </>
              )}

              <button
                onClick={handleCreateMasterItem}
                className="px-3 py-1.5 bg-primary text-primary-foreground hover:opacity-90 text-[11px] font-bold rounded-lg flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{selectedMaster === 'ledgers' ? t('wb.newLedger') : t('common.create')}</span>
              </button>
            </div>
          )}
        </div>

        {/* Filter Tabs Strip */}
        {(!selectedMaster || isClassicHierarchy) && (
          <div className="flex items-center justify-between gap-3">

          {!selectedMaster ? (
            <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border/50 self-start md:self-auto overflow-x-auto max-w-full">
              {(['all', 'accounting', 'inventory', 'payroll'] as const).map((sec) => (
                <button
                  key={sec}
                  onClick={() => setSectionFilter(sec)}
                  className={cn(
                    'px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer',
                    sectionFilter === sec
                      ? 'bg-card text-foreground shadow-xs border border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {sec === 'all' ? t('alterWb.tab.all') : t(`coa.sec.${sec}`)}
                </button>
              ))}
            </div>
          ) : isClassicHierarchy ? (
            <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border/50 self-start md:self-auto overflow-x-auto max-w-full">
              {[
                { id: 'all', label: isBn ? 'সকল' : 'All' },
                { id: 'debtors', label: isBn ? 'সান্ড্রি ডেটরস (গ্রাহক)' : 'Sundry Debtors', highlight: true },
                { id: 'creditors', label: isBn ? 'সান্ড্রি ক্রেডিটরস (সাপ্লায়ার)' : 'Sundry Creditors' },
                { id: 'Asset', label: isBn ? 'সম্পদ' : 'Assets' },
                { id: 'Liability', label: isBn ? 'দায়' : 'Liabilities' },
                { id: 'Income', label: isBn ? 'আয়' : 'Income' },
                { id: 'Expense', label: isBn ? 'ব্যয়' : 'Expense' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setNatureFilter(tab.id);
                    soundService.play('click');
                  }}
                  className={cn(
                    'px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer',
                    natureFilter === tab.id
                      ? tab.highlight
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-card text-foreground shadow-xs border border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : null}
          </div>
        )}
      </div>

      {/* Main Scrollable Content */}
      <div
        className={cn(
          'flex-1 min-h-0 p-4 lg:p-6 no-scrollbar',
          selectedMaster && !isClassicHierarchy && filteredMasterItems.length > 0
            ? 'flex flex-col overflow-hidden'
            : 'overflow-y-auto'
        )}
      >
        <div
          className={cn(
            'bg-card border border-border rounded-xl p-4 lg:p-6 shadow-xs',
            selectedMaster && !isClassicHierarchy && filteredMasterItems.length > 0 && 'flex-1 min-h-0 flex flex-col overflow-hidden'
          )}
        >
          {!selectedMaster ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {COA_SECTIONS.map((sec) => {
                const secItems = visibleClassicMasters.filter((m) => m.section === sec.id);
                if (secItems.length === 0) return null;
                return (
                  <div
                    key={sec.id}
                    className="rounded-xl border border-border bg-background/50 overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-muted/60 border-b border-border font-bold text-xs uppercase tracking-wider text-foreground">
                      {t(sec.labelKey)}
                    </div>
                    <div className="divide-y divide-border/50">
                      {secItems.map((master) => {
                        const Icon = master.icon;
                        return (
                          <button
                            key={master.id}
                            type="button"
                            onClick={() => handleSelectMaster(master.id)}
                            className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-muted/50 transition-colors text-left cursor-pointer group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <Icon className="w-4 h-4 text-primary shrink-0" />
                              <div className="min-w-0">
                                <div className="font-bold text-foreground group-hover:text-primary transition-colors truncate">
                                  {t(master.labelKey)}
                                </div>
                                <div className="text-[10px] text-muted-foreground truncate">
                                  {t(master.descKey)}
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : loading ? (
            <SkeletonLoader type="table" pageKey="ledgers" isFullPage={false} />
          ) : isClassicHierarchy ? (
            selectedMaster === 'ledgers' && search.trim() ? (
              /* Flat search results view for Ledgers */
              <div className="space-y-2">
                <div className="text-[10px] text-muted-foreground uppercase tracking-widest pb-2 border-b border-border flex items-center justify-between">
                  <span>
                    Search Results: {filteredLedgers.length}{' '}
                    {isBn ? 'টি লেজার পাওয়া গেছে' : 'ledgers found'}
                  </span>
                  <span className="text-primary font-bold">"{search}"</span>
                </div>

                {filteredLedgers.length === 0 ? (
                  <div className="text-center py-20 text-muted-foreground uppercase tracking-widest">
                    {isBn ? 'কোনো লেজার খুঁজে পাওয়া যায়নি' : 'No matching ledgers found'}
                  </div>
                ) : (
                  <div className="divide-y divide-border/40">
                    {filteredLedgers.map((ledger) => {
                      const groupName =
                        ledger.group_name || ledger.ledger_groups?.name || 'General Accounts';
                      return (
                        <div
                          key={ledger.id}
                          onClick={() => navigate(`/accounts/ledgers/edit/${ledger.id}`)}
                          className="flex flex-col sm:flex-row sm:items-center justify-between py-2.5 px-3 group hover:bg-muted/50 rounded-lg transition-colors gap-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-3">
                            <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5">
                              <span className="font-bold text-foreground group-hover:text-primary transition-colors">
                                {ledger.name}
                              </span>
                              {ledger.alias && (
                                <span className="text-[9px] text-muted-foreground italic">
                                  ({ledger.alias})
                                </span>
                              )}
                              <span className="text-[9px] px-1.5 py-0.5 bg-muted border border-border rounded text-muted-foreground font-semibold">
                                {groupName}
                              </span>
                              {ledger.primary_mobile && (
                                <span className="text-[9px] text-muted-foreground font-mono">
                                  {ledger.primary_mobile}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-5 pl-6 sm:pl-0">
                            <div>{renderBalance(ledger, groupName)}</div>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`/reports/ledger?ledgerId=${ledger.id}`);
                                }}
                                className="p-1.5 hover:bg-card border border-transparent hover:border-border text-muted-foreground hover:text-primary rounded transition-all cursor-pointer"
                                title={isBn ? 'লেজার স্টেটমেন্ট দেখুন' : 'View Ledger Statement'}
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`/accounts/ledgers/edit/${ledger.id}`);
                                }}
                                className="p-1.5 hover:bg-card border border-transparent hover:border-border text-muted-foreground hover:text-foreground rounded transition-all cursor-pointer"
                                title={t('ledger.edit')}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* Hierarchical Groups / Ledgers View */
              <div className="space-y-6">
                {displayGroups.length === 0 ? (
                  <div className="text-center py-20 text-muted-foreground uppercase tracking-widest">
                    {isBn
                      ? 'এই ক্যাটাগরিতে কোনো গ্রুপ পাওয়া যায়নি'
                      : 'No groups found under this category'}
                  </div>
                ) : (
                  displayGroups.map((group) => {
                    const isCollapsed = !!collapsedGroups[group.name];
                    const isDebtorGroup = group.name.toLowerCase().includes('debtor');
                    const isCreditorGroup = group.name.toLowerCase().includes('creditor');

                    return (
                      <div
                        key={group.id || group.name}
                        className={cn(
                          'rounded-xl border transition-all',
                          isDebtorGroup
                            ? 'border-emerald-500/30 bg-emerald-500/5 shadow-xs'
                            : isCreditorGroup
                            ? 'border-rose-500/30 bg-rose-500/5 shadow-xs'
                            : 'border-border/80 bg-background/50'
                        )}
                      >
                        <div
                          onClick={() =>
                            selectedMaster === 'groups'
                              ? handleEditGroup(group)
                              : toggleGroupCollapse(group.name)
                          }
                          className={cn(
                            'flex items-center justify-between px-4 py-3 cursor-pointer select-none rounded-t-xl transition-colors',
                            isDebtorGroup
                              ? 'hover:bg-emerald-500/10'
                              : isCreditorGroup
                              ? 'hover:bg-rose-500/10'
                              : 'hover:bg-muted/40'
                          )}
                        >
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleGroupCollapse(group.name);
                              }}
                              className="p-0.5 rounded hover:bg-card text-muted-foreground cursor-pointer"
                            >
                              {isCollapsed ? (
                                <ChevronRight className="w-4 h-4 shrink-0" />
                              ) : (
                                <ChevronDown className="w-4 h-4 shrink-0" />
                              )}
                            </button>

                            {isCollapsed ? (
                              <Folder
                                className={cn(
                                  'w-4 h-4',
                                  isDebtorGroup
                                    ? 'text-emerald-500'
                                    : isCreditorGroup
                                    ? 'text-rose-500'
                                    : 'text-amber-500'
                                )}
                              />
                            ) : (
                              <FolderOpen
                                className={cn(
                                  'w-4 h-4',
                                  isDebtorGroup
                                    ? 'text-emerald-500'
                                    : isCreditorGroup
                                    ? 'text-rose-500'
                                    : 'text-amber-500'
                                )}
                              />
                            )}

                            <span
                              className={cn(
                                'font-bold text-xs uppercase tracking-wider',
                                isDebtorGroup
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : isCreditorGroup
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-foreground'
                              )}
                            >
                              {group.name}
                            </span>

                            <span className="text-[9px] text-muted-foreground font-normal tracking-wider">
                              ({group.nature})
                            </span>

                            <span
                              className={cn(
                                'text-[9px] px-2 py-0.5 rounded-full font-bold tabular-nums',
                                group.count > 0
                                  ? isDebtorGroup
                                    ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30'
                                    : 'bg-muted text-foreground border border-border'
                                  : 'bg-muted/40 text-muted-foreground'
                              )}
                            >
                              {group.count} {isBn ? 'টি লেজার' : 'Ledgers'}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {group.count > 0 && (
                              <div className="text-[11px] font-mono tabular-nums mr-1">
                                <span className="text-[10px] text-muted-foreground mr-1.5 uppercase tracking-wider">
                                  {isBn ? 'মোট ব্যালেন্স:' : 'Total:'}
                                </span>
                                <span
                                  className={cn(
                                    'font-bold',
                                    isDebtorGroup
                                      ? group.totalBalance >= 0
                                        ? 'text-emerald-500'
                                        : 'text-rose-500'
                                      : isCreditorGroup
                                      ? group.totalBalance <= 0
                                        ? 'text-rose-500'
                                        : 'text-emerald-500'
                                      : 'text-foreground'
                                  )}
                                >
                                  {formatNumber(Math.abs(group.totalBalance))}{' '}
                                  {group.totalBalance >= 0 ? 'Dr' : 'Cr'}
                                </span>
                              </div>
                            )}

                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleEditGroup(group);
                              }}
                              className="p-1 hover:bg-card border border-transparent hover:border-border rounded text-muted-foreground hover:text-foreground transition-all cursor-pointer"
                              title={t('coa.editGroup')}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/accounts/ledgers/new?group_id=${group.id}`);
                              }}
                              className="p-1 hover:bg-card border border-transparent hover:border-border rounded text-muted-foreground hover:text-foreground transition-all cursor-pointer"
                              title={isBn ? 'এই গ্রুপে নতুন লেজার তৈরি করুন' : 'Add ledger to this group'}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {!isCollapsed && (
                          <div className="border-t border-border/50 px-4 py-2 bg-card/40 rounded-b-xl">
                            {group.ledgers.length === 0 ? (
                              <div className="text-[10px] text-muted-foreground italic uppercase tracking-wider py-2 pl-6">
                                {t('accounts.noLedgersInGroup')}
                              </div>
                            ) : (
                              <div className="divide-y divide-border/30 pl-4">
                                {group.ledgers.map((ledger: any) => (
                                  <div
                                    key={ledger.id}
                                    onClick={() => navigate(`/accounts/ledgers/edit/${ledger.id}`)}
                                    className="flex flex-col sm:flex-row sm:items-center justify-between py-2 group hover:bg-foreground/5 px-2.5 -ml-2 rounded-lg transition-colors gap-2 cursor-pointer"
                                  >
                                    <div className="flex items-center gap-3 text-muted-foreground text-[11px] group-hover:text-foreground transition-colors">
                                      <FileText className="w-3.5 h-3.5 text-muted-foreground/70 shrink-0" />
                                      <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5">
                                        <span className="font-bold sm:font-semibold text-foreground group-hover:text-primary transition-colors">
                                          {ledger.name}
                                        </span>
                                        {ledger.alias && (
                                          <span className="text-[9px] text-muted-foreground italic">
                                            ({ledger.alias})
                                          </span>
                                        )}
                                        {ledger.contact_phone && (
                                          <span className="text-[9px] text-muted-foreground font-mono">
                                            {ledger.contact_phone}
                                          </span>
                                        )}
                                        {ledger.credit_limit > 0 && (
                                          <span className="text-[8px] px-1.5 py-0.2 bg-amber-500/10 text-amber-500 border border-amber-500/20 rounded font-mono tabular-nums">
                                            Limit: {formatNumber(ledger.credit_limit)}
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-between sm:justify-end gap-5 pl-6 sm:pl-0">
                                      <div>{renderBalance(ledger, group.name)}</div>

                                      <div className="flex items-center gap-1 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            navigate(`/reports/ledger?ledgerId=${ledger.id}`);
                                          }}
                                          className="p-1 bg-card border border-border text-muted-foreground hover:text-primary hover:border-primary rounded transition-all cursor-pointer"
                                          title={isBn ? 'লেজার স্টেটমেন্ট দেখুন' : 'View Ledger Statement'}
                                        >
                                          <ExternalLink className="w-3 h-3" />
                                        </button>
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            navigate(`/accounts/ledgers/edit/${ledger.id}`);
                                          }}
                                          className="p-1 bg-card border border-border text-muted-foreground hover:text-foreground hover:border-foreground rounded transition-all cursor-pointer"
                                          title={t('ledger.edit')}
                                        >
                                          <Edit2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )
          ) : filteredMasterItems.length === 0 ? (
            <div className="text-center py-20 space-y-3">
              <p className="text-muted-foreground uppercase tracking-widest">{t('coa.emptyList')}</p>
              <button
                type="button"
                onClick={handleCreateMasterItem}
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('common.create')}</span>
              </button>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-auto no-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-20 bg-muted/90 border-b border-border">
                  <tr>
                    <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground text-center align-middle w-12">
                      #
                    </th>
                    <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground align-middle">
                      {t('common.particulars')}
                    </th>
                    <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground align-middle">
                      {t('coa.col.parentOrCategory')}
                    </th>
                    <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground align-middle">
                      {t('coa.col.details')}
                    </th>
                    <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground text-right align-middle w-24">
                      {t('common.actions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filteredMasterItems.map((item, idx) => {
                    const meta = getMasterItemMeta(selectedMaster, item);
                    return (
                      <tr
                        key={item.id || idx}
                        onClick={() => handleEditMasterItem(item)}
                        className="hover:bg-muted/40 transition-colors cursor-pointer group"
                      >
                        <td className="px-3 py-2.5 text-center text-muted-foreground tabular-nums align-middle">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-foreground group-hover:text-primary transition-colors align-middle">
                          {item.name || item.label || item.id}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground align-middle">
                          {meta.parentOrType}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground tabular-nums align-middle">
                          {meta.details}
                        </td>
                        <td className="px-3 py-2.5 text-right align-middle">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEditMasterItem(item);
                            }}
                            className="p-1.5 rounded border border-border bg-card text-muted-foreground hover:text-primary transition-colors cursor-pointer inline-flex items-center justify-center"
                            title={t('common.edit')}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      {inlineModal}
    </div>
  );
}
