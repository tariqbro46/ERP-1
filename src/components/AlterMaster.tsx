import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { 
  Users, 
  UserPlus, 
  Package, 
  MapPin, 
  Settings, 
  FileText, 
  Layers, 
  Database,
  ChevronRight,
  Search,
  Plus,
  ArrowLeft,
  CreditCard,
  LayoutGrid,
  AlertTriangle,
  Trash2,
  Clock,
  Wallet,
  FolderTree,
  Tags,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { erpService, deduplicateByName } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useCacheSync } from '../hooks/useCacheSync';
import { motion, AnimatePresence } from 'framer-motion';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { Loader2, X, SlidersHorizontal } from 'lucide-react';
import { EditableHeader } from './EditableHeader';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { SkeletonLoader } from './SkeletonLoader';
import { AlterWorkbench } from './alter/AlterWorkbench';
import {
  MasterInlineFormModal,
  isInlineMasterCategory,
  deleteInlineMasterItem,
} from './masters/MasterInlineFormModal';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { formatNumber } from '../lib/utils';

interface MasterCategory {
  id: string;
  label: string;
  labelKey: string;
  icon: any;
  collection: string;
  route?: string;
}

const MASTER_CATEGORIES: MasterCategory[] = [
  // Accounting Masters
  { id: 'groups', label: 'Group', labelKey: 'alter.groups', icon: Layers, collection: 'ledger_groups' },
  { id: 'ledgers', label: 'Ledger', labelKey: 'alter.ledgers', icon: UserPlus, collection: 'ledgers' },
  { id: 'voucher_types', label: 'Voucher Type', labelKey: 'alter.voucherTypes', icon: FileText, collection: 'voucher_types' },
  { id: 'credit_limit', label: 'Credit Limit', labelKey: 'alter.creditLimit', icon: CreditCard, collection: 'ledgers' },
  // Inventory Masters
  { id: 'stock_groups', label: 'Stock Group', labelKey: 'alter.stockGroups', icon: FolderTree, collection: 'stock_groups' },
  { id: 'stock_categories', label: 'Stock Category', labelKey: 'alter.stockCategories', icon: Tags, collection: 'stock_categories' },
  { id: 'stock_items', label: 'Stock Items', labelKey: 'alter.stockItems', icon: Package, collection: 'items' },
  { id: 'units', label: 'Unit', labelKey: 'alter.units', icon: Settings, collection: 'units' },
  { id: 'locations', label: 'Godowns', labelKey: 'alter.locations', icon: MapPin, collection: 'godowns' },
  // Payroll Masters
  { id: 'employee_categories', label: 'Employee Category', labelKey: 'alter.employeeCategories', icon: Tags, collection: 'employee_categories' },
  { id: 'employee_groups', label: 'Employee Group', labelKey: 'alter.employeeGroups', icon: Users, collection: 'employee_groups' },
  { id: 'employees', label: 'Employee', labelKey: 'alter.employees', icon: Users, collection: 'employees' },
  { id: 'attendance_types', label: 'Attendance / Production Type', labelKey: 'alter.attendanceTypes', icon: Clock, collection: 'attendance_types' },
  { id: 'pay_heads', label: 'Pay Head', labelKey: 'alter.payHeads', icon: Wallet, collection: 'pay_heads' },
  { id: 'payroll_voucher_types', label: 'Payroll Voucher Type', labelKey: 'alter.payrollVoucherTypes', icon: FileText, collection: 'voucher_types' },
];

const getCategoryGroup = (id: string): 'accounting' | 'inventory' | 'payroll' => {
  if (['groups', 'ledgers', 'voucher_types', 'credit_limit'].includes(id)) return 'accounting';
  if (['stock_groups', 'stock_categories', 'stock_items', 'units', 'locations'].includes(id)) return 'inventory';
  return 'payroll';
};

const DEDUPED_MASTER_COLLECTIONS = new Set([
  'ledger_groups',
  'voucher_types',
  'stock_groups',
  'stock_categories',
  'employee_groups',
  'employee_categories',
  'attendance_types',
  'pay_heads',
  'units',
  'godowns',
]);

export const AlterMaster: React.FC = () => {
  const { t, language } = useLanguage();
  const { company, isAdmin, isSuperAdmin, isFounder } = useAuth();
  const canCleanDuplicates = Boolean(isAdmin || isSuperAdmin || isFounder);
  const { showNotification } = useNotification();
  const settings = useSettings();
  const { 
    alterPageUiStyle, 
    enableUserSortViewPref = false, 
    alterColumnsPerRow = 3,
    userSettings = {}, 
    updateUserSettings 
  } = settings;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const categoryParam = searchParams.get('category') || '';
  const [selectedCategory, setSelectedCategory] = useState<MasterCategory | null>(() =>
    MASTER_CATEGORIES.find((c) => c.id === categoryParam) || null
  );
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Tabs for Modern UI
  const [activeTab, setActiveTab] = useState<'all' | 'accounting' | 'inventory' | 'payroll'>('all');

  // Inline editing state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteConfirmBtnRef = useRef<HTMLButtonElement>(null);

  // Explicit admin-only duplicate unit scan/cleanup state (never auto-runs)
  const [isCleanupModalOpen, setIsCleanupModalOpen] = useState(false);
  const [cleanupLoading, setCleanupLoading] = useState(false);
  const [cleanupResult, setCleanupResult] = useState<{
    scanned: number;
    duplicateGroups: number;
    removed: number;
    skippedInUse: number;
    dryRun: boolean;
    details: Array<{
      normalizedName: string;
      keptId: string;
      duplicateIds: string[];
      removedIds: string[];
      skippedIds: string[];
    }>;
  } | null>(null);
  const [cleanupError, setCleanupError] = useState<string | null>(null);

  const isInlineEditableCategory = React.useMemo(
    () => isInlineMasterCategory(selectedCategory?.id),
    [selectedCategory?.id]
  );

  useEffect(() => {
    const matched = MASTER_CATEGORIES.find((c) => c.id === categoryParam) || null;
    setSelectedCategory((prev) => (prev?.id === matched?.id ? prev : matched));
  }, [categoryParam]);

  const handleSelectCategory = useCallback(
    (cat: MasterCategory | null) => {
      setSelectedCategory(cat);
      setSearchQuery('');
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (cat) next.set('category', cat.id);
          else next.delete('category');
          return next;
        },
        { replace: false }
      );
    },
    [setSearchParams]
  );

  const filterItemsForCategory = useCallback((catId: string, list: any[]) => {
    const raw = list || [];
    if (catId === 'payroll_voucher_types') {
      return raw.filter(
        (v: any) =>
          v?.module === 'payroll' ||
          ['Payroll', 'Attendance'].includes(String(v?.base_type || ''))
      );
    }
    if (catId === 'voucher_types') {
      return raw.filter(
        (v: any) =>
          v?.module !== 'payroll' &&
          !['Payroll', 'Attendance'].includes(String(v?.base_type || ''))
      );
    }
    return raw;
  }, []);

  useEffect(() => {
    if (selectedCategory && company?.id) {
      fetchItems();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory?.id, company?.id]);

  const syncSelectedCategoryFromCache = useCallback((colName: string) => {
    if (!selectedCategory || !company?.id || selectedCategory.collection !== colName) return;
    const snap = erpService.getCachedCollectionSnapshot(colName, company.id);
    if (!snap) return;
    const prepared = DEDUPED_MASTER_COLLECTIONS.has(colName) ? deduplicateByName(snap) : snap;
    setItems(filterItemsForCategory(selectedCategory.id, prepared));
  }, [selectedCategory, company?.id, filterItemsForCategory]);

  useCacheSync(
    company?.id,
    [
      'ledger_groups',
      'ledgers',
      'voucher_types',
      'stock_groups',
      'stock_categories',
      'items',
      'units',
      'godowns',
      'employee_categories',
      'employee_groups',
      'employees',
      'attendance_types',
      'pay_heads',
    ],
    syncSelectedCategoryFromCache
  );

  const fetchItems = async (forceRefresh = false) => {
    if (!selectedCategory || !company) return;
    setLoading(true);
    try {
      let data: any[] = [];
      
      switch (selectedCategory.id) {
        case 'voucher_types':
        case 'payroll_voucher_types': {
          const allTypes = forceRefresh
            ? deduplicateByName(await erpService.getCollection('voucher_types', company.id, 5000, true))
            : await erpService.getVoucherTypes(company.id);
          data = filterItemsForCategory(selectedCategory.id, allTypes);
          break;
        }
        case 'groups':
          data = forceRefresh
            ? deduplicateByName(await erpService.getCollection('ledger_groups', company.id, 5000, true))
            : await erpService.getLedgerGroups(company.id);
          break;
        case 'stock_groups':
          data = forceRefresh
            ? deduplicateByName(await erpService.getCollection('stock_groups', company.id, 5000, true))
            : await erpService.getStockGroups(company.id);
          break;
        case 'stock_categories':
          data = forceRefresh
            ? deduplicateByName(await erpService.getCollection('stock_categories', company.id, 5000, true))
            : await erpService.getStockCategories(company.id);
          break;
        case 'employee_categories':
          data = await erpService.getEmployeeCategories(company.id, forceRefresh);
          break;
        case 'employee_groups':
          data = await erpService.getEmployeeGroups(company.id, forceRefresh);
          break;
        case 'attendance_types':
          data = await erpService.getAttendanceTypes(company.id, forceRefresh);
          break;
        case 'pay_heads':
          data = deduplicateByName(await erpService.getPayHeads(company.id, forceRefresh));
          break;
        case 'ledgers':
        case 'credit_limit':
          data = await erpService.getLedgers(company.id, forceRefresh);
          break;
        case 'stock_items':
          data = await erpService.getItems(company.id, forceRefresh);
          break;
        case 'units':
          data = forceRefresh
            ? deduplicateByName(await erpService.getCollection('units', company.id, 5000, true))
            : await erpService.getUnits(company.id);
          break;
        case 'locations':
          data = await erpService.getGodowns(company.id, forceRefresh);
          break;
        case 'employees':
          data = await erpService.getEmployees(company.id, forceRefresh);
          break;
        default:
          data = await erpService.getCollection(selectedCategory.collection, company.id, 5000, forceRefresh);
      }
      
      const prepared = DEDUPED_MASTER_COLLECTIONS.has(selectedCategory.collection)
        ? deduplicateByName(data)
        : data;
      setItems(prepared);
    } catch (error) {
      console.error('Error fetching items:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleItemClick = (item: any) => {
    if (!selectedCategory) return;

    switch (selectedCategory.id) {
      case 'ledgers':
      case 'credit_limit':
        navigate(`/accounts/ledgers/edit/${item.id}`);
        break;
      case 'stock_items':
        navigate(`/inventory/items/edit/${item.id}`);
        break;
      case 'locations':
        navigate(`/inventory/godowns?edit=${encodeURIComponent(item.id)}`);
        break;
      case 'employees':
        navigate(`/employees?edit=${encodeURIComponent(item.id)}`);
        break;
      default:
        if (isInlineMasterCategory(selectedCategory.id)) {
          setEditingItem(item);
          setIsEditModalOpen(true);
        }
        break;
    }
  };

  const handleCreateNew = () => {
    if (!selectedCategory) return;

    switch (selectedCategory.id) {
      case 'ledgers':
      case 'credit_limit':
        navigate('/accounts/ledgers/new');
        break;
      case 'stock_items':
        navigate('/inventory/items/new');
        break;
      case 'locations':
        navigate('/inventory/godowns?new=true');
        break;
      case 'employees':
        navigate('/employees?new=true');
        break;
      default:
        if (isInlineMasterCategory(selectedCategory.id)) {
          setEditingItem(null);
          setIsEditModalOpen(true);
        }
        break;
    }
  };

  const handleConfirmDeleteInlineItem = useCallback(async () => {
    if (!pendingDeleteItem || !selectedCategory || !company?.id) return;
    if (!isInlineMasterCategory(selectedCategory.id)) return;
    setDeleting(true);
    try {
      await deleteInlineMasterItem(selectedCategory.id, pendingDeleteItem.id, company.id);
      if (editingItem?.id === pendingDeleteItem.id) {
        setIsEditModalOpen(false);
        setEditingItem(null);
      }
      setPendingDeleteItem(null);
      showNotification(t('common.deleteSuccess'));
      syncSelectedCategoryFromCache(selectedCategory.collection);
    } catch (error: any) {
      console.error('Error deleting inline master record:', error);
      showNotification(error?.message || t('alterWb.deleteError'), 'error');
    } finally {
      setDeleting(false);
    }
  }, [pendingDeleteItem, selectedCategory, company?.id, editingItem?.id, showNotification, t, syncSelectedCategoryFromCache]);

  const handleScanDuplicateUnits = useCallback(async () => {
    if (!company?.id || !canCleanDuplicates) return;
    setIsCleanupModalOpen(true);
    setCleanupLoading(true);
    setCleanupError(null);
    setCleanupResult(null);
    try {
      const result = await erpService.findAndCleanExactDuplicateMasters(company.id, 'units', {
        dryRun: true,
      });
      console.info('[UNIT_DEDUPE_DRY_RUN]', result);
      setCleanupResult(result);
    } catch (err: any) {
      console.error('Error scanning duplicate units:', err);
      setCleanupError(
        err?.message ||
          (language === 'bn'
            ? 'ডুপ্লিকেট ইউনিট স্ক্যান করতে সমস্যা হয়েছে।'
            : 'Failed to scan duplicate units.')
      );
    } finally {
      setCleanupLoading(false);
    }
  }, [company?.id, canCleanDuplicates, language]);

  const handleConfirmCleanDuplicateUnits = useCallback(async () => {
    if (!company?.id || !canCleanDuplicates || !cleanupResult?.dryRun || cleanupResult.removed === 0) {
      return;
    }
    setCleanupLoading(true);
    setCleanupError(null);
    try {
      const result = await erpService.findAndCleanExactDuplicateMasters(company.id, 'units', {
        dryRun: false,
      });
      console.info('[UNIT_DEDUPE_CLEANED]', result);
      setCleanupResult(result);
      showNotification(
        language === 'bn'
          ? `ক্লিনআপ সম্পন্ন: ${result.removed}টি অব্যবহৃত ডুপ্লিকেট ইউনিট মুছে ফেলা হয়েছে (${result.skippedInUse}টি ব্যবহৃত রেকর্ড সুরক্ষিত)।`
          : `Cleanup complete: removed ${result.removed} unreferenced duplicate unit(s) (${result.skippedInUse} in-use record(s) kept safe).`
      );
      if (selectedCategory?.id === 'units') {
        await fetchItems(true);
      }
    } catch (err: any) {
      console.error('Error cleaning duplicate units:', err);
      setCleanupError(
        err?.message ||
          (language === 'bn'
            ? 'ডুপ্লিকেট ইউনিট ক্লিনআপ করতে সমস্যা হয়েছে।'
            : 'Failed to clean duplicate units.')
      );
    } finally {
      setCleanupLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company?.id, canCleanDuplicates, cleanupResult, language, selectedCategory?.id, showNotification]);

  useEffect(() => {
    if (!pendingDeleteItem) return;
    const raf = requestAnimationFrame(() => {
      deleteConfirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !deleting) {
        const activeEl = document.activeElement;
        if (
          activeEl?.tagName === 'BUTTON' &&
          (activeEl.getAttribute('data-confirm-cancel') === 'true' ||
            activeEl.getAttribute('aria-label') === 'Close modal')
        ) {
          return;
        }
        e.preventDefault();
        handleConfirmDeleteInlineItem();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingDeleteItem, deleting, handleConfirmDeleteInlineItem]);

  const getAlterGridColsClass = (cols: number) => {
    switch (cols) {
      case 1: return 'grid-cols-1';
      case 2: return 'grid-cols-1 md:grid-cols-2';
      case 3: return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
      case 4: return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';
      case 5: return 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';
      default:
        return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';
    }
  };

  const activeAlterColumns = enableUserSortViewPref && userSettings.alterColumns 
    ? Number(userSettings.alterColumns) 
    : Number(alterColumnsPerRow);

  const filteredItems = React.useMemo(() => {
    const baseItems =
      selectedCategory && DEDUPED_MASTER_COLLECTIONS.has(selectedCategory.collection)
        ? deduplicateByName(items)
        : items;
    const rawFiltered = baseItems.filter(item => 
      (item.name || item.label || '').toLowerCase().includes(searchQuery.toLowerCase())
    );

    if (!enableUserSortViewPref) return rawFiltered;

    const alterSortBy = userSettings.alterSortBy || 'default';
    if (alterSortBy === 'default') return rawFiltered;

    return [...rawFiltered].sort((a, b) => {
      const nameA = (a.name || a.label || a.id || '').toLowerCase();
      const nameB = (b.name || b.label || b.id || '').toLowerCase();

      if (alterSortBy === 'az') {
        return nameA.localeCompare(nameB);
      }
      if (alterSortBy === 'za') {
        return nameB.localeCompare(nameA);
      }
      return 0;
    });
  }, [items, selectedCategory, searchQuery, enableUserSortViewPref, userSettings.alterSortBy]);

  const filteredCategories = React.useMemo(() => {
    const rawFiltered = MASTER_CATEGORIES.filter(cat => {
      const belongsToGroup = activeTab === 'all' || getCategoryGroup(cat.id) === activeTab;
      const matchesSearch = searchQuery === '' || 
        t(cat.labelKey).toLowerCase().includes(searchQuery.toLowerCase()) ||
        cat.label.toLowerCase().includes(searchQuery.toLowerCase());
      return belongsToGroup && matchesSearch;
    });

    if (!enableUserSortViewPref) return rawFiltered;

    const alterSortBy = userSettings.alterSortBy || 'default';
    if (alterSortBy === 'default') return rawFiltered;

    return [...rawFiltered].sort((a, b) => {
      const labelA = (a.labelKey && t(a.labelKey) !== a.labelKey ? t(a.labelKey) : a.label || '').toLowerCase();
      const labelB = (b.labelKey && t(b.labelKey) !== b.labelKey ? t(b.labelKey) : b.label || '').toLowerCase();

      if (alterSortBy === 'az') {
        return labelA.localeCompare(labelB);
      }
      if (alterSortBy === 'za') {
        return labelB.localeCompare(labelA);
      }
      return 0;
    });
  }, [activeTab, searchQuery, t, enableUserSortViewPref, userSettings.alterSortBy]);

  // Render original classic configuration
  const renderClassic = () => (
    <div className="flex flex-col h-full overflow-hidden bg-background text-foreground transition-colors">
      <div className="flex-none z-[40] bg-background border-b border-border shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            {selectedCategory && (
              <button 
                onClick={() => handleSelectCategory(null)}
                className="p-2 hover:bg-muted rounded-full transition-colors text-foreground cursor-pointer"
                id="classic-back-btn"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
            )}
            {selectedCategory ? (
              <h1 className="text-2xl font-bold text-foreground">
                {t(selectedCategory.labelKey)}
              </h1>
            ) : (
              <EditableHeader 
                pageId="alter_master"
                defaultTitle={t('common.alteration')}
                defaultSubtitle={t('alterWb.subtitle')}
              />
            )}
          </div>
          {selectedCategory && (
            <button
              onClick={handleCreateNew}
              id="classic-create-btn"
              className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {t('common.create')}
            </button>
          )}
        </div>

        {selectedCategory && (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder={t('alterWb.searchCategoryPrefix', { name: t(selectedCategory.labelKey) })}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-muted/40 border border-border rounded-lg focus:ring-2 focus:ring-primary/30 focus:border-primary outline-none transition-all text-xs text-foreground placeholder:text-muted-foreground"
            />
          </div>
        )}

        {enableUserSortViewPref && (
          <div className="flex flex-wrap items-center gap-4 bg-muted/40 border border-border p-2.5 px-3 rounded-xl shadow-xs" id="alter-user-preferences-classic">
            <div className="flex items-center gap-1.5 text-muted-foreground font-sans">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="text-[10px] uppercase font-extrabold tracking-wider text-muted-foreground">{t('alterWb.preferences')}</span>
            </div>
            
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-muted-foreground">{t('alterWb.sortByLabel')}</span>
              <select
                value={userSettings.alterSortBy || 'default'}
                onChange={(e) => updateUserSettings({ alterSortBy: e.target.value })}
                className="bg-card border border-border hover:border-foreground/30 text-foreground text-[11px] font-bold rounded-lg px-2.5 py-1 outline-none cursor-pointer focus:ring-2 focus:ring-primary/15 transition-all"
              >
                <option value="default">{t('alterWb.sortDefault')}</option>
                <option value="az">{t('alterWb.sortAZ')}</option>
                <option value="za">{t('alterWb.sortZA')}</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-muted-foreground">{t('alterWb.viewColumnsLabel')}</span>
              <select
                value={userSettings.alterColumns || alterColumnsPerRow}
                onChange={(e) => updateUserSettings({ alterColumns: Number(e.target.value) })}
                className="bg-card border border-border hover:border-foreground/30 text-foreground text-[11px] font-bold rounded-lg px-2.5 py-1 outline-none cursor-pointer focus:ring-2 focus:ring-primary/15 transition-all"
              >
                <option value={1}>{t('alterWb.colOption1')}</option>
                <option value={2}>{t('alterWb.colOption2')}</option>
                <option value={3}>{t('alterWb.colOption3')}</option>
                <option value={4}>{t('alterWb.colOption4')}</option>
                <option value={5}>{t('alterWb.colOption5')}</option>
              </select>
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-6">
        <AnimatePresence mode="wait">
          {!selectedCategory ? (
            <motion.div 
              key="categories"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className={`grid ${getAlterGridColsClass(activeAlterColumns)} gap-4`}
            >
              {MASTER_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  id={`classic-cat-${cat.id}`}
                  onClick={() => handleSelectCategory(cat)}
                  className="flex items-center gap-4 p-6 bg-card rounded-xl border border-border hover:border-primary hover:shadow-md transition-all text-left group cursor-pointer"
                >
                  <div className="p-3 bg-primary/10 rounded-lg group-hover:bg-primary/20 transition-colors">
                    <cat.icon className="w-6 h-6 text-primary" />
                  </div>
                  <div className="flex-1">
                    <h3 className="font-semibold text-foreground">{t(cat.labelKey)}</h3>
                    <p className="text-sm text-muted-foreground">{t('alterWb.alterCardDesc', { name: t(cat.labelKey) })}</p>
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors" />
                </button>
              ))}
            </motion.div>
          ) : (
            <motion.div 
              key="items"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="bg-card rounded-xl border border-border overflow-hidden"
            >
              <div className="min-h-0">
                {loading ? (
                  <div className="p-8 text-center text-muted-foreground">{t('common.loading')}</div>
                ) : filteredItems.length > 0 ? (
                  <div className="divide-y divide-border/60">
                    {filteredItems.map((item) => (
                      <button
                        key={item.id}
                        onClick={() => handleItemClick(item)}
                        className="w-full flex items-center justify-between p-4 hover:bg-primary/5 transition-colors text-left group cursor-pointer"
                      >
                        <div>
                          <div className="font-medium text-foreground group-hover:text-primary">
                            {item.name || item.label || item.id}
                          </div>
                          {item.alias && (
                            <div className="text-sm text-muted-foreground">({item.alias})</div>
                          )}
                          {selectedCategory.id === 'credit_limit' && (
                            <div className="text-sm text-primary font-medium">
                              {t('alterWb.limitLabel')} {item.credit_limit || 0}
                            </div>
                          )}
                        </div>
                        <ChevronRight className="w-5 h-5 text-muted-foreground/60 group-hover:text-primary" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="p-8 text-center text-muted-foreground">
                    {t('alterWb.noItemsFound')}
                    <button 
                      onClick={handleCreateNew}
                      className="ml-2 text-primary hover:underline font-medium cursor-pointer"
                    >
                      {t('alterWb.createNew')}
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );

  // Render upgraded custom modern layout
  const renderModern = () => (
    <div className="flex flex-col h-full overflow-hidden bg-background text-foreground transition-colors">
      {/* Sticky Header Section */}
      <div className="flex-none z-30 bg-card/95 backdrop-blur-md border-b border-border shadow-sm px-5 lg:px-6 py-4 space-y-4">
        {selectedCategory ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <motion.button 
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => handleSelectCategory(null)}
                id="modern-back-btn"
                className="p-2.5 bg-muted/50 border border-border hover:bg-muted rounded-xl transition-colors text-foreground shadow-sm cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </motion.button>
              <div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary uppercase tracking-widest">
                    <span>{t('common.alteration')}</span>
                    <span>/</span>
                    <span className="text-muted-foreground capitalize">{getCategoryGroup(selectedCategory.id)}</span>
                  </div>
                  <h1 className="text-2xl font-bold text-foreground">
                    {t(selectedCategory.labelKey)}
                  </h1>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <motion.button
                whileHover={{ scale: 1.02, y: -1 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleCreateNew}
                id="modern-create-btn"
                className="flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-xl hover:bg-primary/90 shadow-md shadow-primary/15 transition-colors text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {t('common.create')}
              </motion.button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 w-full">
            {/* Group Menu */}
            <div className="flex items-center bg-muted/60 border border-border/60 p-1 rounded-xl self-start md:self-auto overflow-x-auto max-w-full shrink-0">
              {(['all', 'accounting', 'inventory', 'payroll'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
                    activeTab === tab
                      ? 'bg-card text-primary shadow-sm font-extrabold border border-border/60'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab === 'all' ? t('alterWb.tabAll') : tab === 'accounting' ? t('alterWb.tabAccounts') : tab === 'inventory' ? t('alterWb.tabInventory') : t('alterWb.tabPayroll')}
                </button>
              ))}
            </div>

            {/* Search box */}
            <div className="relative flex-1 w-full md:w-auto">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder={t('alterWb.quickSearchPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-11 pr-5 py-2.5 bg-muted/40 hover:bg-muted/60 focus:bg-background border border-border focus:border-primary rounded-xl outline-none focus:ring-4 focus:ring-primary/10 transition-all text-xs text-foreground placeholder:text-muted-foreground font-medium"
              />
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Total Modules badge */}
            <div className="bg-primary/10 text-primary rounded-xl px-4 py-2 border border-primary/20 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide shrink-0">
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{t('alterWb.totalModules', { count: MASTER_CATEGORIES.length })}</span>
            </div>
          </div>
        )}

        {/* Selected Category view search row fallback */}
        {selectedCategory && (
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder={t('alterWb.searchCategoryPrefix', { name: t(selectedCategory.labelKey) })}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-11 pr-5 py-2.5 bg-muted/40 hover:bg-muted/60 focus:bg-background border border-border focus:border-primary rounded-xl outline-none focus:ring-4 focus:ring-primary/10 transition-all text-xs text-foreground placeholder:text-muted-foreground font-medium"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {enableUserSortViewPref && (
          <div className="flex flex-wrap items-center gap-4 bg-muted/40 border border-border mt-3 p-2 px-3 rounded-xl shadow-xs" id="alter-user-preferences-modern">
            <div className="flex items-center gap-1.5 text-muted-foreground font-sans">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="text-[10px] uppercase font-extrabold tracking-wider text-muted-foreground">{t('alterWb.preferences')}</span>
            </div>
            
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-muted-foreground">{t('alterWb.sortByLabel')}</span>
              <select
                value={userSettings.alterSortBy || 'default'}
                onChange={(e) => updateUserSettings({ alterSortBy: e.target.value })}
                className="bg-card border border-border hover:border-foreground/30 text-foreground text-[11px] font-bold rounded-lg px-2.5 py-1 outline-none cursor-pointer focus:ring-2 focus:ring-primary/15 transition-all"
              >
                <option value="default">{t('alterWb.sortDefault')}</option>
                <option value="az">{t('alterWb.sortAZ')}</option>
                <option value="za">{t('alterWb.sortZA')}</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-muted-foreground">{t('alterWb.viewColumnsLabel')}</span>
              <select
                value={userSettings.alterColumns || alterColumnsPerRow}
                onChange={(e) => updateUserSettings({ alterColumns: Number(e.target.value) })}
                className="bg-card border border-border hover:border-foreground/30 text-foreground text-[11px] font-bold rounded-lg px-2.5 py-1 outline-none cursor-pointer focus:ring-2 focus:ring-primary/15 transition-all"
              >
                <option value={1}>{t('alterWb.colOption1')}</option>
                <option value={2}>{t('alterWb.colOption2')}</option>
                <option value={3}>{t('alterWb.colOption3')}</option>
                <option value={4}>{t('alterWb.colOption4')}</option>
                <option value={5}>{t('alterWb.colOption5')}</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Main Body Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto p-5 lg:p-6 pb-24">
        <AnimatePresence mode="wait">
          {!selectedCategory ? (
            <motion.div 
              key="modern-categories"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className={`grid ${getAlterGridColsClass(activeAlterColumns)} gap-5`}
            >
              {filteredCategories.map((cat, idx) => {
                const group = getCategoryGroup(cat.id);
                const groupConfig = {
                  accounting: { bg: 'bg-blue-500/10', text: 'text-blue-600 dark:text-blue-400', border: 'hover:border-blue-500/50', iconBg: 'bg-gradient-to-tr from-blue-500 to-indigo-500' },
                  inventory: { bg: 'bg-emerald-500/10', text: 'text-emerald-600 dark:text-emerald-400', border: 'hover:border-emerald-500/50', iconBg: 'bg-gradient-to-tr from-emerald-500 to-teal-500' },
                  payroll: { bg: 'bg-violet-500/10', text: 'text-violet-600 dark:text-violet-400', border: 'hover:border-violet-500/50', iconBg: 'bg-gradient-to-tr from-violet-500 to-fuchsia-500' },
                }[group];

                return (
                  <motion.button
                    key={cat.id}
                    id={`modern-cat-${cat.id}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.05 }}
                    onClick={() => handleSelectCategory(cat)}
                    className={`flex flex-col p-5 bg-card rounded-2xl border border-border hover:shadow-xl hover:shadow-black/5 transition-all text-left group relative overflow-hidden cursor-pointer ${groupConfig.border}`}
                  >
                    {/* Glowing highlight in background */}
                    <div className="absolute -right-8 -top-8 w-24 h-24 bg-muted rounded-full group-hover:scale-150 transition-all duration-500 -z-0 opacity-20" />

                    {/* Top Row: Icon and Title on its right side */}
                    <div className="flex items-center gap-3 w-full mb-3 z-10">
                      {/* Icon Container */}
                      <div className={`p-3 rounded-xl text-white ${groupConfig.iconBg} shadow-sm group-hover:scale-110 transition-transform flex-shrink-0`}>
                        <cat.icon className="w-5 h-5 paint-icon" />
                      </div>
                      
                      {/* Title & Badge */}
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-foreground text-sm sm:text-base md:text-lg group-hover:text-primary transition-colors tracking-tight leading-snug">
                          {t(cat.labelKey)}
                        </h3>
                      </div>
                    </div>

                    {/* Bottom container: Paragraph starts directly underneath the icon container, left-aligned */}
                    <div className="w-full z-10">
                      <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                        {t('alterWb.modernCardDesc', { name: t(cat.labelKey).toLowerCase() })}
                      </p>
                    </div>

                    {/* Dynamic corner pointer arrow */}
                    <div className="absolute right-4 bottom-4 text-primary opacity-0 group-hover:opacity-100 transition-all transform translate-x-2 group-hover:translate-x-0 z-10">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </motion.button>
                );
              })}

              {filteredCategories.length === 0 && (
                <div className="col-span-full py-16 text-center text-muted-foreground bg-card rounded-2xl border border-border flex flex-col items-center justify-center p-6">
                  <Database className="w-12 h-12 text-muted-foreground/50 mb-3" />
                  <p className="font-semibold text-foreground">{t('alterWb.noCategoriesFound')}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{t('alterWb.noCategoriesHint')}</p>
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div 
              key="modern-items"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden"
            >
              <div className="min-h-0">
                {loading ? (
                  <div className="p-6">
                    <SkeletonLoader type="table" pageKey="ledgers" isFullPage={false} />
                  </div>
                ) : filteredItems.length > 0 ? (
                  <div className="divide-y divide-border/60">
                    {filteredItems.map((item, idx) => (
                      <motion.button
                        key={item.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: Math.min(idx * 0.02, 0.4) }}
                        onClick={() => handleItemClick(item)}
                        className="w-full flex items-center justify-between p-4.5 xs:p-5 hover:bg-muted/50 transition-all text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-8 h-8 rounded-lg bg-muted/60 border border-border flex items-center justify-center text-xs font-bold text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary transition-colors">
                            {idx + 1}
                          </div>
                          <div>
                            <div className="font-semibold text-foreground group-hover:text-primary transition-colors">
                              {item.name || item.label || item.id}
                            </div>
                            {item.alias && (
                              <div className="text-xs text-muted-foreground mt-0.5">{t('alterWb.aliasPrefix')} {item.alias}</div>
                            )}
                            
                            {/* Metadata badges for modern mode */}
                            <div className="flex items-center gap-1.5 mt-1">
                              {selectedCategory.id === 'credit_limit' && (
                                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                                  {t('alterWb.limitLabel')} {settings.baseCurrencySymbol || '৳'}{Number(item.credit_limit || 0).toLocaleString()}
                                </span>
                              )}
                              {item.nature && (
                                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-muted text-muted-foreground">
                                  {item.nature}
                                </span>
                              )}
                              {item.formal_name && (
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                  {item.formal_name}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-5 h-5 text-muted-foreground/60 group-hover:text-primary transition-all group-hover:translate-x-1" />
                      </motion.button>
                    ))}
                  </div>
                ) : (
                  <div className="p-16 text-center text-muted-foreground flex flex-col items-center justify-center">
                    <Database className="w-12 h-12 text-muted-foreground/50 mb-4" />
                    <p className="font-semibold text-foreground">{t('alterWb.noRecordsConfigured')}</p>
                    <p className="text-xs text-muted-foreground max-w-xs mt-1">{t('alterWb.noRecordsHint')}</p>
                    
                    <motion.button 
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={handleCreateNew}
                      className="mt-5 px-5 py-2.5 bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider rounded-xl hover:bg-primary/90 transition-colors shadow-lg shadow-primary/15 cursor-pointer"
                    >
                      {t('alterWb.createFirstRecord')}
                    </motion.button>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );

  const buildAlterExportMeta = () => {
    if (selectedCategory) {
      const title = t(selectedCategory.labelKey);
      const subtitle = `${t('common.alteration')} | ${filteredItems.length} ${t('alterWb.col.recordName')}`;
      return {
        title,
        subtitle,
        fileName: `Alter_${selectedCategory.id}`,
        sheetName: selectedCategory.label,
        columns: [
          { label: '#', align: 'center' as const, width: '8%' },
          { label: t('alterWb.col.recordName'), align: 'left' as const, width: '48%' },
          { label: t('alterWb.col.details'), align: 'left' as const, width: '44%' },
        ],
        rows: filteredItems.map((item, idx) => {
          const metaParts: string[] = [];
          if (item.alias) metaParts.push(`${t('alterWb.aliasLabel')}: ${item.alias}`);
          if (selectedCategory.id === 'credit_limit') {
            metaParts.push(`${t('alterWb.limitLabel')}: ${settings.baseCurrencySymbol || '৳'} ${formatNumber(Number(item.credit_limit || 0))}`);
          }
          if (item.nature) metaParts.push(String(item.nature));
          if (item.parent_name) metaParts.push(String(item.parent_name));
          if (item.base_type) metaParts.push(String(item.base_type));
          if (item.prefix) metaParts.push(`${t('alterWb.prefixLabel')}: ${item.prefix}`);
          if (item.parent_group) metaParts.push(String(item.parent_group));
          if (item.parent_category) metaParts.push(String(item.parent_category));
          if (item.category_name) metaParts.push(String(item.category_name));
          if (item.attendance_type) metaParts.push(String(item.attendance_type));
          if (item.period_type) metaParts.push(String(item.period_type));
          if (item.calculationType) metaParts.push(`${item.type || 'Earning'} · ${item.calculationType}`);
          if (item.formal_name) metaParts.push(String(item.formal_name));
          if (selectedCategory.id === 'units' && item.decimal_places !== undefined && item.decimal_places !== null) {
            metaParts.push(`${t('alterWb.decimalsShort')}: ${item.decimal_places}`);
          }
          if (item.description) metaParts.push(String(item.description));
          return {
            cells: [
              String(idx + 1),
              String(item.name || item.label || item.id || ''),
              metaParts.length > 0 ? metaParts.join(' · ') : '—',
            ],
            excelRow: {
              '#': idx + 1,
              [t('alterWb.col.recordName')]: String(item.name || item.label || item.id || ''),
              [t('alterWb.col.details')]: metaParts.length > 0 ? metaParts.join(' · ') : '',
            },
          };
        }),
      };
    }

    const title = t('common.alteration');
    const subtitle = `${t(`alterWb.tab.${activeTab}`)} | ${filteredCategories.length}`;
    return {
      title,
      subtitle,
      fileName: 'Alteration_Directory',
      sheetName: 'Alteration',
      columns: [
        { label: '#', align: 'center' as const, width: '8%' },
        { label: t('alterWb.col.category'), align: 'left' as const, width: '28%' },
        { label: t('alterWb.col.group'), align: 'left' as const, width: '20%' },
        { label: t('alterWb.col.summary'), align: 'left' as const, width: '44%' },
      ],
      rows: filteredCategories.map((cat, idx) => {
        const group = getCategoryGroup(cat.id);
        const groupLabel =
          group === 'accounting'
            ? t('alterWb.tab.accounting')
            : group === 'inventory'
            ? t('alterWb.tab.inventory')
            : t('alterWb.tab.payroll');
        const desc = t(`alterWb.catDesc.${cat.id}`);
        return {
          cells: [String(idx + 1), t(cat.labelKey), groupLabel, desc],
          excelRow: {
            '#': idx + 1,
            [t('alterWb.col.category')]: t(cat.labelKey),
            [t('alterWb.col.group')]: groupLabel,
            [t('alterWb.col.summary')]: desc,
          },
        };
      }),
    };
  };

  const buildAlterPrintHtml = () => {
    const meta = buildAlterExportMeta();
    return buildReportPrintHtml({
      title: meta.title,
      subtitle: meta.subtitle,
      settings,
      company,
      sections: [
        {
          columns: meta.columns,
          rows: meta.rows.map((r) => ({ cells: r.cells })),
        },
      ],
    });
  };

  const handleExportExcel = () => {
    const meta = buildAlterExportMeta();
    exportStructuredExcel({
      fileName: meta.fileName,
      sheetName: meta.sheetName,
      title: meta.title,
      subtitle: meta.subtitle,
      headers: meta.columns.map((c) => c.label),
      rows: meta.rows.map((r) => r.excelRow),
      settings,
      company,
    });
  };

  const handlePrint = () => {
    executePrint(buildAlterPrintHtml());
  };

  const handleDownloadPDF = () => {
    const meta = buildAlterExportMeta();
    printToPDF({
      title: meta.title,
      subtitle: meta.subtitle,
      fileName: meta.fileName,
      htmlContent: buildAlterPrintHtml(),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const meta = buildAlterExportMeta();
    shareReportViaEmail({
      title: meta.title,
      subtitle: meta.subtitle,
      settings,
      company,
      summaryLines: [
        t('alterWb.emailTotalRows', { count: meta.rows.length }),
        '',
        ...meta.rows.slice(0, 15).map((r) => `- ${r.cells.slice(1).join(' | ')}`),
        ...(meta.rows.length > 15 ? [t('alterWb.emailMoreRows', { count: meta.rows.length - 15 })] : []),
      ],
    });
  };

  return (
    <div className="h-full overflow-hidden">
      {alterPageUiStyle === 'modern' ? (
        renderModern()
      ) : alterPageUiStyle === 'classic' ? (
        renderClassic()
      ) : (
        <AlterWorkbench
          categories={MASTER_CATEGORIES}
          filteredCategories={filteredCategories}
          selectedCategory={selectedCategory}
          onSelectCategory={handleSelectCategory}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          filteredItems={filteredItems}
          loading={loading}
          onItemClick={handleItemClick}
          onDeleteItem={isInlineEditableCategory ? (item) => setPendingDeleteItem(item) : undefined}
          onCreateNew={handleCreateNew}
          onRefresh={() => fetchItems(true)}
          onExportExcel={handleExportExcel}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onEmailReport={handleEmailReport}
          isEditModalOpen={isEditModalOpen || Boolean(pendingDeleteItem) || isCleanupModalOpen}
          enableUserSortViewPref={enableUserSortViewPref}
          sortBy={userSettings.alterSortBy || 'default'}
          onSortChange={(val) => updateUserSettings({ alterSortBy: val })}
          getCategoryGroup={getCategoryGroup}
          onScanDuplicateUnits={canCleanDuplicates ? handleScanDuplicateUnits : undefined}
          scanDuplicateUnitsLabel={
            language === 'bn' ? 'ডুপ্লিকেট ইউনিট স্ক্যান' : 'Scan Duplicate Units'
          }
        />
      )}

      {/* Shared Inline Create/Edit Form Modal */}
      <MasterInlineFormModal
        isOpen={isEditModalOpen}
        category={isInlineMasterCategory(selectedCategory?.id) ? selectedCategory.id : null}
        categoryLabel={t(selectedCategory?.labelKey || '')}
        companyId={company?.id}
        editingItem={editingItem}
        existingItems={items}
        onClose={() => setIsEditModalOpen(false)}
        onSaved={() => {
          if (selectedCategory) syncSelectedCategoryFromCache(selectedCategory.collection);
        }}
        onDeleted={() => {
          if (selectedCategory) syncSelectedCategoryFromCache(selectedCategory.collection);
        }}
      />

      {/* Custom Delete Confirmation Modal */}
      <EnterpriseModal
        isOpen={Boolean(pendingDeleteItem)}
        onClose={() => !deleting && setPendingDeleteItem(null)}
        title={t('alterWb.deleteConfirmTitle')}
        subtitle={t('common.cannotUndone')}
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        size="md"
        footer={
          <div className="flex justify-end gap-3 w-full">
            <button
              type="button"
              data-confirm-cancel="true"
              disabled={deleting}
              onClick={() => setPendingDeleteItem(null)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={deleteConfirmBtnRef}
              type="button"
              disabled={deleting}
              onClick={handleConfirmDeleteInlineItem}
              className="flex items-center gap-2 px-5 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-rose-500 transition-all disabled:opacity-50 cursor-pointer"
            >
              {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              {t('common.confirmDelete')}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-foreground leading-relaxed">
            {t('alterWb.deleteConfirmBody', {
              name: pendingDeleteItem?.name || pendingDeleteItem?.label || pendingDeleteItem?.id || '',
            })}
          </p>
          <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl">
            <p className="text-xs text-rose-600 dark:text-rose-400 leading-relaxed">
              <span className="font-bold uppercase">{t('common.warning')}:</span> {t('alterWb.deleteWarningInUse')}
            </p>
          </div>
        </div>
      </EnterpriseModal>

      {/* Explicit Admin-Triggered Duplicate Unit Scan & Safe Cleanup Modal */}
      <EnterpriseModal
        isOpen={isCleanupModalOpen}
        onClose={() => !cleanupLoading && setIsCleanupModalOpen(false)}
        title={language === 'bn' ? 'ডুপ্লিকেট ইউনিট স্ক্যান ও নিরাপদ ক্লিনআপ' : 'Duplicate Units Scan & Safe Cleanup'}
        subtitle={
          language === 'bn'
            ? 'প্রথমে ড্রাই-রান করে অব্যবহৃত ডুপ্লিকেট ইউনিটগুলো যাচাই করা হয়'
            : 'Dry-run inspects exact duplicate units before any unreferenced cleanup'
        }
        icon={<Database className="w-4 h-4 text-amber-500" />}
        size="lg"
        footer={
          <div className="flex justify-end gap-3 w-full">
            <button
              type="button"
              disabled={cleanupLoading}
              onClick={() => setIsCleanupModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            {cleanupResult?.dryRun && cleanupResult.removed > 0 && (
              <button
                type="button"
                disabled={cleanupLoading}
                onClick={handleConfirmCleanDuplicateUnits}
                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-amber-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-amber-500 transition-all disabled:opacity-50 cursor-pointer"
              >
                {cleanupLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                {language === 'bn'
                  ? `অব্যবহৃত ডুপ্লিকেট মুছুন (${cleanupResult.removed})`
                  : `Clean Unreferenced (${cleanupResult.removed})`}
              </button>
            )}
          </div>
        }
      >
        <div className="space-y-4">
          {cleanupLoading && !cleanupResult ? (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
              <span className="text-xs font-medium">
                {language === 'bn' ? 'ডুপ্লিকেট ইউনিট যাচাই করা হচ্ছে...' : 'Scanning stored units...'}
              </span>
            </div>
          ) : cleanupError ? (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-600 dark:text-rose-400">
              {cleanupError}
            </div>
          ) : cleanupResult ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl border border-border bg-muted/30">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {language === 'bn' ? 'স্ক্যান' : 'Scanned'}
                  </div>
                  <div className="text-lg font-bold text-foreground tabular-nums">{cleanupResult.scanned}</div>
                </div>
                <div className="p-3 rounded-xl border border-border bg-muted/30">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {language === 'bn' ? 'ডুপ্লিকেট গ্রুপ' : 'Dup Groups'}
                  </div>
                  <div className="text-lg font-bold text-foreground tabular-nums">{cleanupResult.duplicateGroups}</div>
                </div>
                <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    {cleanupResult.dryRun
                      ? language === 'bn'
                        ? 'মোছা যাবে'
                        : 'Cleanable'
                      : language === 'bn'
                        ? 'মুছে ফেলা'
                        : 'Removed'}
                  </div>
                  <div className="text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                    {cleanupResult.removed}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    {language === 'bn' ? 'সুরক্ষিত (ব্যবহৃত)' : 'Kept (In Use)'}
                  </div>
                  <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {cleanupResult.skippedInUse}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl border border-border bg-muted/20 text-xs text-muted-foreground leading-relaxed">
                {language === 'bn'
                  ? 'নিরাপত্তা নীতি: ইউনিক বা কোনো আইটেমে ব্যবহৃত ইউনিট কখনোই মুছে ফেলা হবে না। শুধুমাত্র হুবহু একই নামের অব্যবহৃত অতিরিক্ত রেকর্ডগুলো ক্লিন করা হবে।'
                  : 'Safety guarantee: Unique or referenced units are never deleted. Only unreferenced exact-duplicate records can be removed.'}
              </div>

              {cleanupResult.details.length > 0 ? (
                <div className="max-h-56 overflow-y-auto border border-border rounded-xl divide-y divide-border/70">
                  {cleanupResult.details.map((group) => (
                    <div key={group.normalizedName} className="px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-foreground uppercase">{group.normalizedName}</div>
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {language === 'bn'
                          ? `রাখা: ${group.keptId.slice(0, 8)} · অতিরিক্ত: ${group.removedIds.length} · ব্যবহৃত: ${group.skippedIds.length}`
                          : `Keep: ${group.keptId.slice(0, 8)} · Extra: ${group.removedIds.length} · In use: ${group.skippedIds.length}`}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {language === 'bn'
                    ? 'কোনো ডুপ্লিকেট ইউনিট পাওয়া যায়নি।'
                    : 'No exact duplicate units found.'}
                </div>
              )}
            </>
          ) : null}
        </div>
      </EnterpriseModal>
    </div>
  );
};
