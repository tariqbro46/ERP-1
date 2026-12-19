import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  FolderTree,
  Layers,
  Mail,
  Package,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag,
  Users,
  X,
} from 'lucide-react';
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
  parseEntryDate,
} from '../lib/utils';
import { DateInput } from './DateInput';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { printToPDF } from '../utils/pdfExportService';
import { buildReportPrintHtml, executePrint, type ReportPrintRow } from '../utils/printUtils';
import {
  formatStatementDate,
  normalizeStatementDatePair,
  resolveReportCurrency,
  sanitizeFileSegment,
} from '../utils/reports/financialStatementReports';
import {
  MovementAnalysisWorkbench,
  MovementMatrixRow,
  MovementWorkbenchFamily,
  PartyTransactionRow,
  SelectorOption,
  StockItemBucket,
  StockItemPartyRow,
} from './reports/MovementAnalysisWorkbench';
import {
  DEFAULT_MOVEMENT_CONFIG,
  MovementReportConfig,
  NameDisplayMode,
} from './reports/MovementConfigModal';
import { containVoucherTab } from './voucher/types';

type MovementSectionId =
  | 'ledger'
  | 'group'
  | 'stock-item'
  | 'stock-group'
  | 'stock-category'
  | 'stock-movement-reports';

type MovementReportMode =
  | 'ledger-stock'
  | 'ledger-movement'
  | 'ledger-wise'
  | 'group-stock'
  | 'group-movement'
  | 'ledger-group-stock'
  | 'group-wise'
  | 'stock-item'
  | 'stock-movement'
  | 'stock-group'
  | 'stock-category';

interface HubReportEntry {
  key: string;
  sectionId: MovementSectionId;
  mode: MovementReportMode;
  titleKey: string;
  descKey: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
}

const VALID_MODES = new Set<string>([
  'ledger-stock',
  'ledger-movement',
  'ledger-wise',
  'group-stock',
  'group-movement',
  'ledger-group-stock',
  'group-wise',
  'stock-item',
  'stock-movement',
  'stock-group',
  'stock-category',
]);

const getFamilyForMode = (mode: MovementReportMode | null): MovementWorkbenchFamily => {
  if (mode === 'ledger-stock' || mode === 'ledger-movement' || mode === 'ledger-wise') return 'ledger';
  if (
    mode === 'group-stock' ||
    mode === 'group-movement' ||
    mode === 'ledger-group-stock' ||
    mode === 'group-wise'
  ) {
    return 'group';
  }
  if (mode === 'stock-group') return 'stock_group';
  if (mode === 'stock-category') return 'stock_category';
  return 'stock_item';
};

type MovementConfigVariant = 'ledger_group' | 'stock_group' | 'stock_category' | 'stock_item';

const getConfigStorageKey = (variant: MovementConfigVariant) =>
  `wb_cfg_movement_${variant}`;

const loadSavedConfig = (variant: MovementConfigVariant): MovementReportConfig => {
  try {
    const raw = localStorage.getItem(getConfigStorageKey(variant));
    if (raw) {
      return { ...DEFAULT_MOVEMENT_CONFIG, ...JSON.parse(raw) };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_MOVEMENT_CONFIG };
};

const formatEntityDisplayName = (entity: any, mode: NameDisplayMode): string => {
  const name = String(entity?.name || '').trim();
  const alias = String(entity?.alias || entity?.part_no || entity?.code || '').trim();
  if (!alias || alias.toLowerCase() === name.toLowerCase()) return name;
  if (mode === 'alias_only') return alias;
  if (mode === 'alias_name') return name ? `${alias} (${name})` : alias;
  if (mode === 'name_alias') return name ? `${name} (${alias})` : alias;
  return name;
};

export function MovementAnalysis() {
  const { user, company } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useLanguage();
  const settings = useSettings();

  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const rawMode = searchParams.get('mode') || '';
  const activeMode: MovementReportMode | null =
    isWorkbenchMode && VALID_MODES.has(rawMode) ? (rawMode as MovementReportMode) : null;

  const urlCategoryId = searchParams.get('categoryId') || '';
  const urlStockGroupId = searchParams.get('stockGroupId') || '';
  const urlLedgerGroupId = searchParams.get('ledgerGroupId') || '';
  const urlLedgerId = searchParams.get('ledgerId') || '';
  const urlItemId = searchParams.get('itemId') || '';

  const [loading, setLoading] = useState<boolean>(() => Boolean(activeMode || !isWorkbenchMode));
  const [rawStockItems, setRawStockItems] = useState<any[]>([]);
  const [rawInvEntries, setRawInvEntries] = useState<any[]>([]);
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [ledgerGroups, setLedgerGroups] = useState<any[]>([]);
  const [stockGroups, setStockGroups] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [resolvedVouchersById, setResolvedVouchersById] = useState<Record<string, any>>({});

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(urlCategoryId);
  const [selectedEntityIds, setSelectedEntityIds] = useState<string[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [selectedCategoryItemDrill, setSelectedCategoryItemDrill] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [selectedPartyDrill, setSelectedPartyDrill] = useState<{
    side: 'inward' | 'outward';
    party: StockItemPartyRow;
  } | null>(null);

  const activeFamily: MovementWorkbenchFamily = getFamilyForMode(activeMode);
  const activeConfigVariant: MovementConfigVariant =
    activeFamily === 'stock_item' || Boolean(selectedCategoryItemDrill)
      ? 'stock_item'
      : activeFamily === 'stock_group'
      ? 'stock_group'
      : activeFamily === 'stock_category'
      ? 'stock_category'
      : 'ledger_group';

  const [reportConfig, setReportConfig] = useState<MovementReportConfig>(() =>
    loadSavedConfig(activeConfigVariant)
  );

  // Hub-specific state
  const [hubSearch, setHubSearch] = useState('');
  const [hubSectionFilter, setHubSectionFilter] = useState<'all' | MovementSectionId>('all');
  const [hubSelectedIndex, setHubSelectedIndex] = useState(0);
  const [hubHasNavigated, setHubHasNavigated] = useState(false);
  const [hubOpenMenu, setHubOpenMenu] = useState<'export' | 'configure' | 'actions' | null>(null);

  const hubRef = useRef<HTMLDivElement>(null);
  const hubSearchInputRef = useRef<HTMLInputElement>(null);
  const hubMenuRef = useRef<HTMLDivElement>(null);
  const hubDesktopRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const hubMobileRowRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [activeIndex, setActiveIndex] = useState(-1);
  const [stripeView, setStripeView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wb_stripe_movement_analysis') === 'true';
    } catch {
      return false;
    }
  });

  const defaultFrom = () => new Date(new Date().getFullYear(), 0, 1).toLocaleDateString('en-CA');
  const defaultTo = () => new Date().toLocaleDateString('en-CA');

  const [dateRange, setDateRange] = useState({
    from: defaultFrom(),
    to: defaultTo(),
  });

  // Sync entity selection (unselected by default unless explicit ID param in URL) & config per variant
  useEffect(() => {
    setSelectedCategory(urlCategoryId);
    setSearchTerm('');
    setSelectedCategoryItemDrill(null);
    setSelectedPartyDrill(null);
    setExpandedIds(new Set());

    if (activeFamily === 'ledger') {
      setSelectedEntityIds(urlLedgerId ? [urlLedgerId] : []);
    } else if (activeFamily === 'group') {
      setSelectedEntityIds(urlLedgerGroupId ? urlLedgerGroupId.split(',').filter(Boolean) : []);
    } else if (activeFamily === 'stock_item') {
      setSelectedEntityIds(urlItemId ? [urlItemId] : []);
    } else if (activeFamily === 'stock_group') {
      setSelectedEntityIds(urlStockGroupId ? [urlStockGroupId] : []);
    } else if (activeFamily === 'stock_category') {
      setSelectedEntityIds(urlCategoryId ? urlCategoryId.split(',').filter(Boolean) : []);
    } else {
      setSelectedEntityIds([]);
    }
  }, [activeMode, activeFamily, urlCategoryId, urlItemId, urlLedgerGroupId, urlLedgerId, urlStockGroupId]);

  useEffect(() => {
    setReportConfig(loadSavedConfig(activeConfigVariant));
  }, [activeConfigVariant]);

  useEffect(() => {
    setSelectedPartyDrill(null);
  }, [dateRange.from, dateRange.to]);

  const handleSaveConfig = (next: MovementReportConfig) => {
    setReportConfig(next);
    try {
      localStorage.setItem(getConfigStorageKey(activeConfigVariant), JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const toggleStripeView = () => {
    setStripeView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wb_stripe_movement_analysis', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const hubSections = useMemo(
    () => [
      {
        id: 'ledger' as MovementSectionId,
        title: t('movementHub.sec.ledger'),
        accent: 'text-blue-600 dark:text-blue-400',
        entries: [
          {
            key: 'ledger:ledger-stock',
            sectionId: 'ledger' as MovementSectionId,
            mode: 'ledger-stock' as MovementReportMode,
            titleKey: 'movementHub.rep.ledgerStockMovement',
            descKey: 'movementHub.desc.ledgerStockMovement',
            path: '/reports/movement?mode=ledger-stock',
            icon: FileText,
          },
          {
            key: 'ledger:ledger-movement',
            sectionId: 'ledger' as MovementSectionId,
            mode: 'ledger-movement' as MovementReportMode,
            titleKey: 'movementHub.rep.ledgerMovement',
            descKey: 'movementHub.desc.ledgerMovement',
            path: '/reports/movement?mode=ledger-movement',
            icon: BookOpen,
          },
          {
            key: 'ledger:ledger-wise',
            sectionId: 'ledger' as MovementSectionId,
            mode: 'ledger-wise' as MovementReportMode,
            titleKey: 'movementHub.rep.ledgerWiseStockMovement',
            descKey: 'movementHub.desc.ledgerWiseStockMovement',
            path: '/reports/movement?mode=ledger-wise',
            icon: Users,
          },
        ],
      },
      {
        id: 'group' as MovementSectionId,
        title: t('movementHub.sec.group'),
        accent: 'text-violet-600 dark:text-violet-400',
        entries: [
          {
            key: 'group:group-stock',
            sectionId: 'group' as MovementSectionId,
            mode: 'group-stock' as MovementReportMode,
            titleKey: 'movementHub.rep.groupStockMovement',
            descKey: 'movementHub.desc.groupStockMovement',
            path: '/reports/movement?mode=group-stock',
            icon: Layers,
          },
          {
            key: 'group:group-movement',
            sectionId: 'group' as MovementSectionId,
            mode: 'group-movement' as MovementReportMode,
            titleKey: 'movementHub.rep.groupMovement',
            descKey: 'movementHub.desc.groupMovement',
            path: '/reports/movement?mode=group-movement',
            icon: FolderTree,
          },
          {
            key: 'group:ledger-group-stock',
            sectionId: 'group' as MovementSectionId,
            mode: 'ledger-group-stock' as MovementReportMode,
            titleKey: 'movementHub.rep.ledgerGroupStockMovement',
            descKey: 'movementHub.desc.ledgerGroupStockMovement',
            path: '/reports/movement?mode=ledger-group-stock',
            icon: BookOpen,
          },
          {
            key: 'group:group-wise',
            sectionId: 'group' as MovementSectionId,
            mode: 'group-wise' as MovementReportMode,
            titleKey: 'movementHub.rep.groupWiseStockMovement',
            descKey: 'movementHub.desc.groupWiseStockMovement',
            path: '/reports/movement?mode=group-wise',
            icon: Activity,
          },
        ],
      },
      {
        id: 'stock-item' as MovementSectionId,
        title: t('movementHub.sec.stockItem'),
        accent: 'text-emerald-600 dark:text-emerald-400',
        entries: [
          {
            key: 'stock-item:stock-item',
            sectionId: 'stock-item' as MovementSectionId,
            mode: 'stock-item' as MovementReportMode,
            titleKey: 'movementHub.rep.stockItemMovement',
            descKey: 'movementHub.desc.stockItemMovement',
            path: '/reports/movement?mode=stock-item',
            icon: Package,
          },
          {
            key: 'stock-item:stock-movement',
            sectionId: 'stock-item' as MovementSectionId,
            mode: 'stock-movement' as MovementReportMode,
            titleKey: 'movementHub.rep.stockMovement',
            descKey: 'movementHub.desc.stockMovement',
            path: '/reports/movement?mode=stock-movement',
            icon: Activity,
          },
        ],
      },
      {
        id: 'stock-group' as MovementSectionId,
        title: t('movementHub.sec.stockGroup'),
        accent: 'text-teal-600 dark:text-teal-400',
        entries: [
          {
            key: 'stock-group:stock-group',
            sectionId: 'stock-group' as MovementSectionId,
            mode: 'stock-group' as MovementReportMode,
            titleKey: 'movementHub.rep.stockGroupMovement',
            descKey: 'movementHub.desc.stockGroupMovement',
            path: '/reports/movement?mode=stock-group',
            icon: Layers,
          },
        ],
      },
      {
        id: 'stock-category' as MovementSectionId,
        title: t('movementHub.sec.stockCategory'),
        accent: 'text-amber-600 dark:text-amber-400',
        entries: [
          {
            key: 'stock-category:stock-category',
            sectionId: 'stock-category' as MovementSectionId,
            mode: 'stock-category' as MovementReportMode,
            titleKey: 'movementHub.rep.stockCategoryMovement',
            descKey: 'movementHub.desc.stockCategoryMovement',
            path: '/reports/movement?mode=stock-category',
            icon: Tag,
          },
        ],
      },
      {
        id: 'stock-movement-reports' as MovementSectionId,
        title: t('movementHub.sec.stockMovementReports'),
        accent: 'text-primary',
        entries: [
          {
            key: 'all:ledger-stock',
            sectionId: 'stock-movement-reports' as MovementSectionId,
            mode: 'ledger-stock' as MovementReportMode,
            titleKey: 'movementHub.rep.ledgerStockMovement',
            descKey: 'movementHub.desc.ledgerStockMovement',
            path: '/reports/movement?mode=ledger-stock',
            icon: FileText,
          },
          {
            key: 'all:ledger-movement',
            sectionId: 'stock-movement-reports' as MovementSectionId,
            mode: 'ledger-movement' as MovementReportMode,
            titleKey: 'movementHub.rep.ledgerMovement',
            descKey: 'movementHub.desc.ledgerMovement',
            path: '/reports/movement?mode=ledger-movement',
            icon: BookOpen,
          },
          {
            key: 'all:group-stock',
            sectionId: 'stock-movement-reports' as MovementSectionId,
            mode: 'group-stock' as MovementReportMode,
            titleKey: 'movementHub.rep.groupStockMovement',
            descKey: 'movementHub.desc.groupStockMovement',
            path: '/reports/movement?mode=group-stock',
            icon: Layers,
          },
          {
            key: 'all:group-movement',
            sectionId: 'stock-movement-reports' as MovementSectionId,
            mode: 'group-movement' as MovementReportMode,
            titleKey: 'movementHub.rep.groupMovement',
            descKey: 'movementHub.desc.groupMovement',
            path: '/reports/movement?mode=group-movement',
            icon: FolderTree,
          },
          {
            key: 'all:ledger-group-stock',
            sectionId: 'stock-movement-reports' as MovementSectionId,
            mode: 'ledger-group-stock' as MovementReportMode,
            titleKey: 'movementHub.rep.ledgerGroupStockMovement',
            descKey: 'movementHub.desc.ledgerGroupStockMovement',
            path: '/reports/movement?mode=ledger-group-stock',
            icon: BookOpen,
          },
          {
            key: 'all:group-wise',
            sectionId: 'stock-movement-reports' as MovementSectionId,
            mode: 'group-wise' as MovementReportMode,
            titleKey: 'movementHub.rep.groupWiseStockMovement',
            descKey: 'movementHub.desc.groupWiseStockMovement',
            path: '/reports/movement?mode=group-wise',
            icon: Activity,
          },
          {
            key: 'all:stock-item',
            sectionId: 'stock-movement-reports' as MovementSectionId,
            mode: 'stock-item' as MovementReportMode,
            titleKey: 'movementHub.rep.stockItemMovement',
            descKey: 'movementHub.desc.stockItemMovement',
            path: '/reports/movement?mode=stock-item',
            icon: Package,
          },
          {
            key: 'all:stock-movement',
            sectionId: 'stock-movement-reports' as MovementSectionId,
            mode: 'stock-movement' as MovementReportMode,
            titleKey: 'movementHub.rep.stockMovement',
            descKey: 'movementHub.desc.stockMovement',
            path: '/reports/movement?mode=stock-movement',
            icon: Activity,
          },
          {
            key: 'all:stock-group',
            sectionId: 'stock-movement-reports' as MovementSectionId,
            mode: 'stock-group' as MovementReportMode,
            titleKey: 'movementHub.rep.stockGroupMovement',
            descKey: 'movementHub.desc.stockGroupMovement',
            path: '/reports/movement?mode=stock-group',
            icon: Layers,
          },
          {
            key: 'all:stock-category',
            sectionId: 'stock-movement-reports' as MovementSectionId,
            mode: 'stock-category' as MovementReportMode,
            titleKey: 'movementHub.rep.stockCategoryMovement',
            descKey: 'movementHub.desc.stockCategoryMovement',
            path: '/reports/movement?mode=stock-category',
            icon: Tag,
          },
        ],
      },
    ],
    [t]
  );

  const sortBy = settings.enableUserSortViewPref ? settings.userSettings?.reportsSortBy || 'default' : 'default';

  const filteredHubSections = useMemo(() => {
    const q = hubSearch.trim().toLowerCase();
    return hubSections
      .filter((sec) => hubSectionFilter === 'all' || sec.id === hubSectionFilter)
      .map((sec) => {
        const matched = sec.entries.filter((entry) => {
          if (!q) return true;
          const title = t(entry.titleKey).toLowerCase();
          const desc = t(entry.descKey).toLowerCase();
          const secTitle = sec.title.toLowerCase();
          return (
            title.includes(q) ||
            desc.includes(q) ||
            secTitle.includes(q) ||
            entry.mode.toLowerCase().includes(q) ||
            entry.path.toLowerCase().includes(q)
          );
        });

        const sorted =
          sortBy === 'az'
            ? [...matched].sort((a, b) => t(a.titleKey).localeCompare(t(b.titleKey)))
            : sortBy === 'za'
            ? [...matched].sort((a, b) => t(b.titleKey).localeCompare(t(a.titleKey)))
            : sortBy === 'code_az'
            ? [...matched].sort((a, b) => a.mode.localeCompare(b.mode))
            : matched;

        return { ...sec, entries: sorted };
      })
      .filter((sec) => sec.entries.length > 0);
  }, [hubSections, hubSectionFilter, hubSearch, sortBy, t]);

  const flatHubRows = useMemo(() => {
    const rows: Array<HubReportEntry & { sectionTitle: string; accent: string; rowNumber: number }> = [];
    let counter = 1;
    filteredHubSections.forEach((sec) => {
      sec.entries.forEach((entry) => {
        rows.push({
          ...entry,
          sectionTitle: sec.title,
          accent: sec.accent,
          rowNumber: counter++,
        });
      });
    });
    return rows;
  }, [filteredHubSections]);

  // Reset Hub keyboard selection when filter changes
  useEffect(() => {
    setHubSelectedIndex(0);
    setHubHasNavigated(false);
  }, [hubSearch, hubSectionFilter, sortBy]);

  useEffect(() => {
    if (hubSelectedIndex >= flatHubRows.length && flatHubRows.length > 0) {
      setHubSelectedIndex(0);
    }
  }, [flatHubRows.length, hubSelectedIndex]);

  useEffect(() => {
    if (!hubHasNavigated || activeMode || !isWorkbenchMode) return;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const el = isMobile
      ? hubMobileRowRefs.current[hubSelectedIndex]
      : hubDesktopRowRefs.current[hubSelectedIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [hubSelectedIndex, hubHasNavigated, activeMode, isWorkbenchMode]);

  useEffect(() => {
    if (!hubOpenMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (hubMenuRef.current && !hubMenuRef.current.contains(e.target as Node)) {
        setHubOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [hubOpenMenu]);

  // Hub keyboard shortcuts
  useEffect(() => {
    if (!isWorkbenchMode || activeMode) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('erp-modal-open')) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [data-enterprise-modal="true"]')) return;

      const tag = target?.tagName?.toUpperCase() || '';
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (e.key === '/' && !isEditable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setHubHasNavigated(false);
        hubSearchInputRef.current?.focus();
        hubSearchInputRef.current?.select();
        return;
      }

      if (e.key === 'Escape') {
        if (hubOpenMenu) {
          e.preventDefault();
          setHubOpenMenu(null);
          return;
        }
        if (hubSearch) {
          e.preventDefault();
          setHubSearch('');
          setHubSelectedIndex(0);
          setHubHasNavigated(false);
          hubSearchInputRef.current?.focus();
          return;
        }
        if (hubHasNavigated || document.activeElement === hubSearchInputRef.current) {
          setHubHasNavigated(false);
          hubSearchInputRef.current?.blur();
        }
        return;
      }

      if (flatHubRows.length === 0) return;

      if (e.key === 'ArrowDown' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHubHasNavigated(true);
        setHubSelectedIndex((prev) => (prev + 1 < flatHubRows.length ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        setHubHasNavigated(true);
        setHubSelectedIndex((prev) => (prev > 0 ? prev - 1 : flatHubRows.length - 1));
        return;
      }

      if (
        e.key === 'Enter' &&
        !hubOpenMenu &&
        tag !== 'BUTTON' &&
        tag !== 'A' &&
        tag !== 'SELECT' &&
        tag !== 'TEXTAREA'
      ) {
        const entry = flatHubRows[hubSelectedIndex];
        if (entry?.path) {
          e.preventDefault();
          navigate(entry.path);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeMode, flatHubRows, hubHasNavigated, hubOpenMenu, hubSearch, hubSelectedIndex, isWorkbenchMode, navigate]);

  const reqIdRef = useRef(0);
  const lastCompanyIdRef = useRef<string | undefined>(undefined);

  const fetchData = async (forceRefresh = false) => {
    const companyId = user?.companyId;
    if (!companyId) return;
    const reqId = ++reqIdRef.current;
    const allowNetwork = erpService.canQueryNetwork();
    const effectiveForce = forceRefresh && allowNetwork;
    setLoading(true);
    try {
      const needsLedgerData =
        activeFamily === 'ledger' ||
        activeFamily === 'group' ||
        activeFamily === 'stock_item' ||
        activeFamily === 'stock_group' ||
        activeFamily === 'stock_category';

      const needsStockGroups = Boolean(activeMode);

      const [
        stockItems,
        catsRes,
        allInvEntries,
        unitsRes,
        stockGroupsRes,
        ledgersRes,
        ledgerGroupsRes,
      ] = allowNetwork
        ? await Promise.all([
            erpService.getItems(companyId, effectiveForce),
            effectiveForce
              ? erpService.getCollection('stock_categories', companyId, 500, true)
              : erpService.getStockCategories(companyId),
            erpService.getCollection('inventory_entries', companyId, 5000, effectiveForce),
            erpService.getCollection('units', companyId, 500, effectiveForce),
            needsStockGroups
              ? effectiveForce
                ? erpService.getCollection('stock_groups', companyId, 500, true)
                : erpService.getStockGroups(companyId)
              : Promise.resolve(erpService.getCachedCollectionSnapshot('stock_groups', companyId) || []),
            needsLedgerData
              ? erpService.getLedgers(companyId, effectiveForce)
              : Promise.resolve(erpService.getCachedCollectionSnapshot('ledgers', companyId) || []),
            needsLedgerData
              ? erpService.getLedgerGroups(companyId)
              : Promise.resolve(erpService.getCachedCollectionSnapshot('ledger_groups', companyId) || []),
          ])
        : [
            erpService.getCachedCollectionSnapshot('items', companyId) || [],
            erpService.getCachedCollectionSnapshot('stock_categories', companyId) || [],
            erpService.getCachedCollectionSnapshot('inventory_entries', companyId) || [],
            erpService.getCachedCollectionSnapshot('units', companyId) || [],
            erpService.getCachedCollectionSnapshot('stock_groups', companyId) || [],
            erpService.getCachedCollectionSnapshot('ledgers', companyId) || [],
            erpService.getCachedCollectionSnapshot('ledger_groups', companyId) || [],
          ];

      if (reqId !== reqIdRef.current) return;

      setRawStockItems(stockItems || []);
      setCategories(catsRes || []);
      setUnits(unitsRes || []);
      setStockGroups(stockGroupsRes || []);
      setLedgers(ledgersRes || []);
      setLedgerGroups(ledgerGroupsRes || []);

      // Enrich with cached vouchers snapshot first, plus targeted ID lookup only for missing voucher_ids when ledger data is needed
      const cachedVouchers = erpService.getCachedCollectionSnapshot('vouchers', companyId) || [];
      const vMap: Record<string, any> = {};
      cachedVouchers.forEach((v: any) => {
        if (v?.id) vMap[v.id] = v;
      });

      if (allowNetwork && needsLedgerData && Array.isArray(allInvEntries) && allInvEntries.length > 0) {
        const missingVoucherIds = Array.from(
          new Set(
            allInvEntries
              .filter((e: any) => {
                const vid = String(e?.voucher_id || '').trim();
                if (!vid || vMap[vid]) return false;
                const hasDirectParty = Boolean(
                  (e.party_ledger_id || e.partyId || e.party_id || e.ledger_id) &&
                    (e.party_ledger_name || e.party_name || e.partyName || e.ledger_name)
                );
                return !hasDirectParty;
              })
              .map((e: any) => String(e.voucher_id).trim())
              .filter(Boolean)
          )
        );
        if (missingVoucherIds.length > 0) {
          const fetchedByIds = await erpService.getVouchersByIds(companyId, missingVoucherIds);
          if (reqId !== reqIdRef.current) return;
          Object.entries(fetchedByIds || {}).forEach(([id, v]) => {
            if (v) vMap[id] = v;
          });
        }
      }
      setResolvedVouchersById(vMap);

      const enrichedInv: any[] = (allInvEntries || []).map((e: any) => {
        const v = vMap[e.voucher_id] || {};
        const vType = (e.v_type || v.v_type || '').toString();
        const movementData = {
          ...e,
          v_type: vType,
          m_type: e.m_type || e.movement_type || e.entry_type || v.m_type || v.movement_type || '',
        };
        return {
          ...e,
          v_type: vType,
          v_no: e.v_no || v.v_no || '',
          date: e.date || v.v_date || '',
          v_createdAt: v.createdAt || v.created_at || e.created_at || null,
          m_type: getMovementType(movementData),
        };
      });

      const existingIds = new Set(enrichedInv.map((e) => e.id).filter(Boolean));
      const existingPairs = new Set(enrichedInv.map((e) => `${e.voucher_id}_${e.item_id}`));
      cachedVouchers.forEach((v: any) => {
        const embedded = v.inventory || v.inventory_entries;
        if (Array.isArray(embedded)) {
          embedded.forEach((e: any, idx: number) => {
            if (!e.item_id) return;
            const pairKey = `${v.id}_${e.item_id}`;
            const pseudoId = e.id || `${v.id}_inv_${idx}`;
            if (!existingIds.has(pseudoId) && !existingPairs.has(pairKey)) {
              const vType = (e.v_type || v.v_type || '').toString();
              const movementData = {
                ...e,
                v_type: vType,
                m_type: e.m_type || e.movement_type || e.entry_type || v.m_type || v.movement_type || '',
              };
              enrichedInv.push({
                ...e,
                id: pseudoId,
                voucher_id: v.id,
                v_type: vType,
                v_no: e.v_no || v.v_no || '',
                date: e.date || v.v_date || '',
                v_createdAt: v.createdAt || v.created_at || e.created_at || null,
                m_type: getMovementType(movementData),
              });
              existingIds.add(pseudoId);
              existingPairs.add(pairKey);
            }
          });
        }
      });

      if (reqId !== reqIdRef.current) return;
      setRawInvEntries(enrichedInv);
    } catch (err) {
      if (reqId === reqIdRef.current) {
        console.error('Error fetching movement analysis:', err);
      }
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  };

  const items = useMemo(() => {
    const effectiveFrom = dateRange.from <= dateRange.to ? dateRange.from : dateRange.to;
    const effectiveTo = dateRange.from <= dateRange.to ? dateRange.to : dateRange.from;
    const startDate = parseEntryDate(effectiveFrom, null);
    const endDate = parseEntryDate(effectiveTo, null);
    endDate.setHours(23, 59, 59, 999);

    const entriesByItem: Record<string, any[]> = {};
    rawInvEntries.forEach((e) => {
      const id = String(e.item_id);
      if (!entriesByItem[id]) entriesByItem[id] = [];
      entriesByItem[id].push({
        ...e,
        dateObj: parseEntryDate(e.date, e.v_createdAt || e.created_at),
      });
    });

    return rawStockItems.map((item: any) => {
      const sortedEntries = (entriesByItem[String(item.id)] || []).sort(compareInventorySequence);
      const godownBalances: Record<string, number> = {};
      (item.opening_godowns || []).forEach((ag: any) => {
        if (ag.godown_id) godownBalances[ag.godown_id] = Number(ag.qty) || 0;
      });

      let runningStock = Number(item.opening_qty) || 0;
      let openingQty = runningStock;
      let inwardQty = 0;
      let inwardValue = 0;
      let outwardQty = 0;
      let outwardValue = 0;

      for (const e of sortedEntries) {
        if (e.dateObj > endDate) break;
        const total = (Number(e.qty) || 0) + (Number(e.free_qty) || 0);
        const qtyVal = Number(e.qty) || 0;
        const rate = Number(e.rate) || 0;
        const isPhysical = (e.v_type || '').toLowerCase() === 'physical stock' || !!e.is_physical_snapshot;
        const mType = e.m_type || getMovementType(e);

        let adj = 0;
        if (isPhysical) {
          if (e.godown_id) {
            adj = total - (Number(godownBalances[e.godown_id]) || 0);
            godownBalances[e.godown_id] = total;
            runningStock += adj;
          } else {
            adj = total - runningStock;
            runningStock = total;
            Object.keys(godownBalances).forEach((k) => {
              godownBalances[k] = 0;
            });
          }
        } else {
          adj = mType === 'inward' ? total : -total;
          if (e.godown_id) {
            godownBalances[e.godown_id] = (Number(godownBalances[e.godown_id]) || 0) + adj;
          }
          runningStock += adj;
        }

        if (e.dateObj < startDate) {
          openingQty = runningStock;
        } else if (isPhysical) {
          if (adj >= 0) {
            inwardQty += adj;
            inwardValue += adj * rate;
          } else {
            const absAdj = Math.abs(adj);
            outwardQty += absAdj;
            outwardValue += absAdj * rate;
          }
        } else if (mType === 'inward') {
          inwardQty += total;
          inwardValue += qtyVal * rate;
        } else {
          outwardQty += total;
          outwardValue += qtyVal * rate;
        }
      }

      const closingQty = runningStock;
      const altUnitId = item.alt_unit_id || item.secondary_unit_id || '';
      const altUnitName = String(
        item.alt_unit_name ||
          item.alt_unit ||
          item.secondary_unit ||
          (altUnitId ? units.find((u: any) => u.id === altUnitId)?.name : '') ||
          ''
      ).trim();
      const altConversion = Number(
        item.alt_conversion || item.conversion_factor || item.alt_qty_per_main || item.secondary_conversion || 0
      );

      return {
        ...item,
        unitName: units.find((u: any) => u.id === item.unit_id)?.name || item.unit || 'Pcs',
        altUnitName,
        altConversion: altConversion > 0 ? altConversion : 0,
        openingQty,
        inwardQty,
        outwardQty,
        inwardValue,
        outwardValue,
        closingQty,
        effectiveRateIn: inwardQty > 0 ? inwardValue / inwardQty : 0,
        effectiveRateOut: outwardQty > 0 ? outwardValue / outwardQty : 0,
      };
    });
  }, [rawStockItems, rawInvEntries, units, dateRange]);

  useEffect(() => {
    const companyId = user?.companyId;
    if (lastCompanyIdRef.current !== undefined && lastCompanyIdRef.current !== companyId) {
      setRawStockItems([]);
      setCategories([]);
      setUnits([]);
      setStockGroups([]);
      setLedgers([]);
      setLedgerGroups([]);
      setResolvedVouchersById({});
      setRawInvEntries([]);
    }
    lastCompanyIdRef.current = companyId;
    // Only load movement data when in Classic mode OR when user opens a detail report (?mode=...)
    if (isWorkbenchMode && !activeMode) {
      setLoading(false);
      return;
    }
    fetchData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.companyId, isWorkbenchMode, activeMode]);

  // Classic Mode filtered items (kept 100% intact)
  const filteredItems = useMemo(
    () =>
      items.filter((item) => {
        const matchesSearch =
          (item.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          (item.part_no || '').toLowerCase().includes(searchTerm.toLowerCase());
        const matchesCategory = !selectedCategory || item.category_id === selectedCategory;
        const hasData = item.inwardQty !== 0 || item.outwardQty !== 0 || item.openingQty !== 0;
        return matchesCategory && (searchTerm ? matchesSearch : matchesSearch && hasData);
      }),
    [items, searchTerm, selectedCategory]
  );

  // Zero-read Cached Voucher / Entry / Party Ledger Lookup
  const ledgerLookup = useMemo(() => {
    const companyId = user?.companyId || '';
    const cachedVouchers = companyId ? erpService.getCachedCollectionSnapshot('vouchers', companyId) || [] : [];
    const vMap: Record<string, any> = { ...resolvedVouchersById };
    cachedVouchers.forEach((v: any) => {
      if (v?.id && !vMap[v.id]) vMap[v.id] = v;
    });

    const cachedEntriesByVoucherId: Record<string, any[]> = {};
    const cachedAllEntries = companyId ? erpService.getCachedCollectionSnapshot('voucher_entries', companyId) : null;
    if (Array.isArray(cachedAllEntries)) {
      cachedAllEntries.forEach((ve: any) => {
        const vid = String(ve?.voucher_id || '').trim();
        if (vid) {
          if (!cachedEntriesByVoucherId[vid]) cachedEntriesByVoucherId[vid] = [];
          cachedEntriesByVoucherId[vid].push(ve);
        }
      });
    }

    const ledgerById: Record<string, any> = {};
    ledgers.forEach((l) => {
      if (l?.id) ledgerById[l.id] = l;
    });

    const getEntriesForVoucher = (v: any, voucherId: string): any[] => {
      if (Array.isArray(v?.entries) && v.entries.length > 0) return v.entries;
      if (Array.isArray(v?.voucher_entries) && v.voucher_entries.length > 0) return v.voucher_entries;
      if (voucherId && Array.isArray(cachedEntriesByVoucherId[voucherId]) && cachedEntriesByVoucherId[voucherId].length > 0) {
        return cachedEntriesByVoucherId[voucherId];
      }
      if (voucherId && companyId) {
        try {
          const raw = localStorage.getItem(`voucher_detail_${companyId}_${voucherId}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            const detail = parsed?.data || parsed;
            const arr = Array.isArray(detail?.entries)
              ? detail.entries
              : Array.isArray(detail?.voucher_entries)
              ? detail.voucher_entries
              : [];
            if (arr.length > 0) {
              cachedEntriesByVoucherId[voucherId] = arr;
              return arr;
            }
          }
        } catch {
          // ignore storage errors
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

    const resolveEntryContext = (e: any) => {
      const voucherId = String(e.voucher_id || '').trim();
      const v = vMap[voucherId] || {};
      const vType = (e.v_type || v.v_type || v.type || '').toString();
      const vNo = String(e.v_no || v.v_no || v.voucher_no || '').trim();
      const vTypeLower = vType.trim().toLowerCase();
      const isPhysical = vTypeLower === 'physical stock' || !!e.is_physical_snapshot;
      const isTransfer = vTypeLower === 'stock transfer' || vTypeLower === 'stock journal';
      const mType = e.m_type || getMovementType({ ...e, v_type: vType });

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

      const matchedLedgerById = idCandidates.map((lid) => ledgerById[lid]).find(Boolean);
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

      let partyName = matchedLedgerById?.name || nameCandidates[0] || '';

      if (!partyName || !partyLedgerId) {
        const vEntries = getEntriesForVoucher(v, voucherId);
        if (vEntries.length > 0) {
          const salesPurchaseId = String(
            v.sales_purchase_ledger_id || v.salesPurchaseLedgerId || v.account_ledger_id || ''
          ).trim();
          const nonAccountEntries = vEntries.filter((ve: any) => {
            const lid = String(ve?.ledger_id || ve?.ledgerId || '').trim();
            const lObj = lid ? ledgerById[lid] : null;
            if (salesPurchaseId && lid === salesPurchaseId) return false;
            if (lObj && isNonPartyAccountLedger(lObj, salesPurchaseId)) return false;
            return Boolean(lid || ve?.ledger_name || ve?.ledgerName);
          });
          const preferredEntry =
            nonAccountEntries.find((ve: any) => {
              const lid = String(ve?.ledger_id || ve?.ledgerId || '').trim();
              return isPreferredPartyLedger(lid ? ledgerById[lid] : null);
            }) ||
            nonAccountEntries[0] ||
            vEntries[0];

          if (preferredEntry) {
            const entryLedgerId = String(preferredEntry.ledger_id || preferredEntry.ledgerId || '').trim();
            const entryLedger = entryLedgerId ? ledgerById[entryLedgerId] : null;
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

      if (!partyLedgerId && partyName) {
        const matchedByName = ledgers.find(
          (l) => String(l.name || '').trim().toLowerCase() === partyName.toLowerCase()
        );
        if (matchedByName) {
          partyLedgerId = matchedByName.id;
          partyName = matchedByName.name;
        }
      }

      const matchedLedgerObj = partyLedgerId ? ledgerById[partyLedgerId] || matchedLedgerById : matchedLedgerById;

      if (!partyName) {
        if (isPhysical) partyName = t('movementHub.physicalAdjustment');
        else if (isTransfer) partyName = t('movementHub.internalTransfer');
        else partyName = t('movementHub.unassignedParty');
      }

      const bucketKey =
        partyLedgerId ||
        (isPhysical
          ? '__physical_adj__'
          : isTransfer
          ? '__internal_transfer__'
          : '__unassigned__');

      const resolvedGroupId = String(
        matchedLedgerObj?.group_id ||
          matchedLedgerObj?.ledger_groups?.id ||
          (isPhysical
            ? '__grp_physical__'
            : isTransfer
            ? '__grp_transfer__'
            : '__grp_unassigned__')
      );
      const resolvedGroupName =
        matchedLedgerObj?.group_name ||
        matchedLedgerObj?.ledger_groups?.name ||
        ledgerGroups.find((g) => g.id === resolvedGroupId)?.name ||
        (isPhysical
          ? t('movementHub.physicalAdjustment')
          : isTransfer
          ? t('movementHub.internalTransfer')
          : t('movementHub.unassignedParty'));

      return {
        voucherId,
        vType,
        vNo,
        isPhysical,
        isTransfer,
        movementRaw: String(
          e.m_type || e.movement_type || e.entry_type || v.m_type || v.movement_type || ''
        )
          .trim()
          .toLowerCase(),
        mType,
        partyLedgerId: bucketKey,
        partyLedgerObj: matchedLedgerObj || null,
        partyName,
        groupId: resolvedGroupId,
        groupName: resolvedGroupName,
      };
    };

    return { resolveEntryContext };
  }, [ledgerGroups, ledgers, resolvedVouchersById, t, user?.companyId]);

  const itemById = useMemo(() => {
    const map: Record<string, any> = {};
    items.forEach((it) => {
      if (it?.id) map[String(it.id)] = it;
    });
    return map;
  }, [items]);

  // Helper to compute quantities & values consistently across all movement views
  const computeInvEntryMetrics = (e: any) => {
    const billedQty = Number(e.qty) || 0;
    const freeQty = Number(e.free_qty) || 0;
    const totalQty = billedQty + freeQty;
    const basicRate = Number(e.rate) || 0;
    const basicValue = billedQty * basicRate;
    const discPct = Number(e.discount_percent ?? e.disc_percent) || 0;
    const taxPct = Number(e.tax_percent) || 0;
    const rawAmt = Number(e.amount);
    const effectiveValue =
      e.amount !== undefined && e.amount !== null && rawAmt !== 0
        ? rawAmt
        : basicValue * (1 - discPct / 100) * (1 + taxPct / 100);
    return { billedQty, freeQty, totalQty, basicRate, basicValue, effectiveValue };
  };

  // Recursive sorting for Matrix rows according to MovementReportConfig
  const sortMatrixRows = (
    rows: MovementMatrixRow[],
    cfg: MovementReportConfig,
    family: MovementWorkbenchFamily
  ): MovementMatrixRow[] => {
    const getNumericVal = (r: MovementMatrixRow) => {
      const useOutward =
        family === 'stock_group'
          ? cfg.sortBySide === 'outwards'
          : !cfg.showPrimarySide && cfg.showSecondarySide;
      const useInwardOnly =
        family === 'stock_group'
          ? cfg.sortBySide === 'inwards'
          : cfg.showPrimarySide && !cfg.showSecondarySide;

      if (cfg.sortingMethod === 'amount_desc' || cfg.sortingMethod === 'amount_asc') {
        if (useOutward) return r.secondaryValue;
        if (useInwardOnly) return r.primaryValue;
        return r.primaryValue + r.secondaryValue;
      }
      if (cfg.sortingMethod === 'qty_desc' || cfg.sortingMethod === 'qty_asc') {
        if (useOutward) return r.secondaryQty;
        if (useInwardOnly) return r.primaryQty;
        return r.primaryQty + r.secondaryQty;
      }
      if (cfg.sortingMethod === 'rate_desc' || cfg.sortingMethod === 'rate_asc') {
        if (useOutward) return r.secondaryRate;
        if (useInwardOnly) return r.primaryRate;
        const totQ = r.primaryQty + r.secondaryQty;
        return totQ > 0 ? (r.primaryValue + r.secondaryValue) / totQ : 0;
      }
      return 0;
    };

    const mapped = rows.map((r) =>
      Array.isArray(r.children) && r.children.length > 0
        ? { ...r, children: sortMatrixRows(r.children, cfg, family) }
        : r
    );

    if (cfg.sortingMethod === 'default') return mapped;
    return [...mapped].sort((a, b) => {
      if (cfg.sortingMethod === 'az') return a.name.localeCompare(b.name);
      if (cfg.sortingMethod === 'za') return b.name.localeCompare(a.name);
      const va = getNumericVal(a);
      const vb = getNumericVal(b);
      if (
        cfg.sortingMethod === 'amount_desc' ||
        cfg.sortingMethod === 'qty_desc' ||
        cfg.sortingMethod === 'rate_desc'
      ) {
        return vb - va;
      }
      return va - vb;
    });
  };

  // Selector options per active family (sorted nicely for quick discovery)
  const selectorOptions = useMemo<SelectorOption[]>(() => {
    if (!activeMode) return [];
    if (activeFamily === 'ledger') {
      return [...ledgers]
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
        .map((l) => {
          const gName =
            l.group_name ||
            l.ledger_groups?.name ||
            ledgerGroups.find((g) => g.id === l.group_id)?.name ||
            '';
          return { id: l.id, name: l.name || l.id, subLabel: gName };
        });
    }
    if (activeFamily === 'group') {
      return [...ledgerGroups]
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
        .map((g) => ({
          id: g.id,
          name: g.name || g.id,
          subLabel: g.nature || g.parent_name || '',
        }));
    }
    if (activeFamily === 'stock_group') {
      return [...stockGroups]
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
        .map((sg) => ({
          id: sg.id,
          name: formatEntityDisplayName(sg, reportConfig.groupNameFormat),
          subLabel: sg.alias ? `${sg.alias}` : '',
        }));
    }
    if (activeFamily === 'stock_category') {
      const catCounts: Record<string, number> = {};
      let uncatCount = 0;
      items.forEach((it) => {
        const cId = String(it.category_id || '').trim();
        if (cId) catCounts[cId] = (catCounts[cId] || 0) + 1;
        else uncatCount += 1;
      });
      const opts: SelectorOption[] = [...categories]
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
        .map((cat) => ({
          id: cat.id,
          name: cat.name || cat.id,
          subLabel: catCounts[cat.id] ? t('movementHub.subItemsCount', { count: catCounts[cat.id] }) : undefined,
        }));
      if (uncatCount > 0) {
        opts.push({
          id: '__uncategorized__',
          name: t('invWb.uncategorized'),
          subLabel: t('movementHub.subItemsCount', { count: uncatCount }),
        });
      }
      return opts;
    }
    if (activeFamily === 'stock_item') {
      return [...items]
        .filter((it) => !urlCategoryId || it.category_id === urlCategoryId)
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
        .map((it) => {
          const sgName = stockGroups.find((sg) => sg.id === (it.group_id || it.stock_group_id))?.name || '';
          return {
            id: it.id,
            name: formatEntityDisplayName(it, reportConfig.itemNameFormat),
            subLabel: [sgName, it.unitName].filter(Boolean).join(' · '),
          };
        });
    }
    return [];
  }, [
    activeFamily,
    activeMode,
    categories,
    items,
    ledgerGroups,
    ledgers,
    reportConfig.groupNameFormat,
    reportConfig.itemNameFormat,
    stockGroups,
    t,
    urlCategoryId,
  ]);

  // Period-filtered entries cache
  const periodInvEntries = useMemo(() => {
    const effectiveFrom = dateRange.from <= dateRange.to ? dateRange.from : dateRange.to;
    const effectiveTo = dateRange.from <= dateRange.to ? dateRange.to : dateRange.from;
    const startDate = parseEntryDate(effectiveFrom, null);
    const endDate = parseEntryDate(effectiveTo, null);
    endDate.setHours(23, 59, 59, 999);

    return rawInvEntries
      .map((e) => ({
        entry: e,
        dateObj: parseEntryDate(e.date, e.v_createdAt || e.created_at),
      }))
      .filter(({ dateObj }) => dateObj >= startDate && dateObj <= endDate)
      .sort((a, b) => compareInventorySequence({ ...a.entry, dateObj: a.dateObj }, { ...b.entry, dateObj: b.dateObj }));
  }, [dateRange.from, dateRange.to, rawInvEntries]);

  // 1 & 2) Ledger Movement & Group Movement Matrix Rows (Purchases vs Sales for Stock Items)
  const ledgerOrGroupMatrixRows = useMemo<MovementMatrixRow[]>(() => {
    if (activeFamily !== 'ledger' && activeFamily !== 'group') return [];
    if (selectedEntityIds.length === 0) return [];

    const selectedSet = new Set(selectedEntityIds);
    if (activeFamily === 'group') {
      let added = true;
      while (added) {
        added = false;
        ledgerGroups.forEach((lg) => {
          const id = String(lg?.id || '').trim();
          const pId = String(lg?.parent_id || lg?.parentId || lg?.parent_group_id || '').trim();
          if (id && pId && selectedSet.has(pId) && !selectedSet.has(id)) {
            selectedSet.add(id);
            added = true;
          }
        });
      }
    }
    const itemBuckets: Record<
      string,
      {
        id: string;
        name: string;
        subLabel: string;
        unitName: string;
        altUnitName: string;
        altConversion: number;
        primaryQty: number;
        primaryValue: number;
        secondaryQty: number;
        secondaryValue: number;
      }
    > = {};

    periodInvEntries.forEach(({ entry: e }) => {
      const ctx = ledgerLookup.resolveEntryContext(e);
      if (activeFamily === 'ledger' && !selectedSet.has(ctx.partyLedgerId)) return;
      if (activeFamily === 'group' && !selectedSet.has(ctx.groupId)) return;

      const itemId = String(e.item_id || '').trim();
      if (!itemId) return;
      const itemObj = itemById[itemId];
      const displayName = itemObj
        ? formatEntityDisplayName(itemObj, reportConfig.itemNameFormat)
        : String(e.item_name || e.name || itemId);

      if (!itemBuckets[itemId]) {
        itemBuckets[itemId] = {
          id: itemId,
          name: displayName,
          subLabel: itemObj?.part_no ? `#${itemObj.part_no}` : '',
          unitName: itemObj?.unitName || e.unit || 'Pcs',
          altUnitName: itemObj?.altUnitName || '',
          altConversion: itemObj?.altConversion || 0,
          primaryQty: 0,
          primaryValue: 0,
          secondaryQty: 0,
          secondaryValue: 0,
        };
      }

      const b = itemBuckets[itemId];
      const { totalQty, effectiveValue } = computeInvEntryMetrics(e);
      if (ctx.mType === 'inward') {
        b.primaryQty += totalQty;
        b.primaryValue += effectiveValue;
      } else {
        b.secondaryQty += totalQty;
        b.secondaryValue += effectiveValue;
      }
    });

    const q = searchTerm.trim().toLowerCase();
    const rawRows: MovementMatrixRow[] = Object.values(itemBuckets)
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.subLabel.toLowerCase().includes(q))
      .map((r) => ({
        id: r.id,
        name: r.name,
        subLabel: r.subLabel || undefined,
        unitName: r.unitName,
        altUnitName: r.altUnitName || undefined,
        altConversion: r.altConversion || undefined,
        primaryQty: r.primaryQty,
        primaryRate: r.primaryQty > 0 ? r.primaryValue / r.primaryQty : 0,
        primaryValue: r.primaryValue,
        secondaryQty: r.secondaryQty,
        secondaryRate: r.secondaryQty > 0 ? r.secondaryValue / r.secondaryQty : 0,
        secondaryValue: r.secondaryValue,
      }));

    return sortMatrixRows(rawRows, reportConfig, activeFamily);
  }, [
    activeFamily,
    itemById,
    ledgerGroups,
    ledgerLookup,
    periodInvEntries,
    reportConfig,
    searchTerm,
    selectedEntityIds,
  ]);

  // 3) Stock Item Movement (and Stock Category Item Drill-down): Inward Suppliers + Outward Buyers + Drill-down transactions
  const { inwardParties, outwardParties } = useMemo<{
    inwardParties: StockItemPartyRow[];
    outwardParties: StockItemPartyRow[];
  }>(() => {
    const isItemActive = activeFamily === 'stock_item' && selectedEntityIds.length > 0;
    const isCatDrillActive = activeFamily === 'stock_category' && selectedCategoryItemDrill !== null;
    if (!isItemActive && !isCatDrillActive) {
      return { inwardParties: [], outwardParties: [] };
    }

    const targetItemId = selectedCategoryItemDrill ? selectedCategoryItemDrill.id : selectedEntityIds[0];
    const targetItem = itemById[targetItemId];
    const unitName = targetItem?.unitName || 'Pcs';
    const altUnitName = targetItem?.altUnitName || undefined;
    const altConversion = targetItem?.altConversion || undefined;

    type PartyAcc = {
      id: string;
      name: string;
      bucket: StockItemBucket;
      subLabel: string;
      qty: number;
      billedQty: number;
      basicValue: number;
      effectiveValue: number;
      transactions: PartyTransactionRow[];
    };

    const inwardMap: Record<string, PartyAcc> = {};
    const outwardMap: Record<string, PartyAcc> = {};

    periodInvEntries.forEach(({ entry: e }, idx) => {
      if (String(e.item_id || '').trim() !== targetItemId) return;
      const ctx = ledgerLookup.resolveEntryContext(e);
      const vTypeLower = (ctx.vType || '').trim().toLowerCase();
      const moveRaw = ctx.movementRaw;
      const isJobWork =
        vTypeLower.includes('job work') || vTypeLower === 'material in' || vTypeLower === 'material out';
      const isTransferProdOrCons =
        !isJobWork &&
        (ctx.isTransfer ||
          ctx.isPhysical ||
          vTypeLower.includes('manufacturing') ||
          moveRaw === 'production' ||
          moveRaw === 'consumption');

      let bucket: StockItemBucket;
      if (ctx.mType === 'inward') {
        if (isJobWork) {
          if (!reportConfig.showJobWorkTransferInward) return;
          bucket = 'jobwork_in';
        } else if (isTransferProdOrCons) {
          if (!reportConfig.showTransfersInwardProduction) return;
          bucket = 'transfers_in';
        } else {
          if (!reportConfig.showSuppliers) return;
          bucket = 'suppliers';
        }
      } else {
        if (isJobWork) {
          if (!reportConfig.showJobWorkTransferOutward) return;
          bucket = 'jobwork_out';
        } else if (isTransferProdOrCons) {
          if (!reportConfig.showTransfersOutwardConsumption) return;
          bucket = 'transfers_out';
        } else {
          if (!reportConfig.showBuyers) return;
          bucket = 'buyers';
        }
      }

      const displayPartyName = ctx.partyLedgerObj
        ? formatEntityDisplayName(ctx.partyLedgerObj, reportConfig.ledgerNameFormat) || ctx.partyName
        : ctx.partyName;

      const { billedQty, totalQty, basicValue, effectiveValue } = computeInvEntryMetrics(e);
      const bucketMap = ctx.mType === 'inward' ? inwardMap : outwardMap;
      const mapKey = `${bucket}::${ctx.partyLedgerId}`;

      if (!bucketMap[mapKey]) {
        bucketMap[mapKey] = {
          id: ctx.partyLedgerId,
          name: displayPartyName,
          bucket,
          subLabel: ctx.groupName,
          qty: 0,
          billedQty: 0,
          basicValue: 0,
          effectiveValue: 0,
          transactions: [],
        };
      }

      const acc = bucketMap[mapKey];
      acc.qty += totalQty;
      acc.billedQty += billedQty;
      acc.basicValue += basicValue;
      acc.effectiveValue += effectiveValue;
      acc.transactions.push({
        id: String(e.id || `${ctx.voucherId}_${idx}`),
        voucherId: ctx.voucherId,
        voucherNo: ctx.vNo,
        vType: ctx.vType || (ctx.mType === 'inward' ? 'Purchase' : 'Sales'),
        date: e.date || '',
        particulars: ctx.vType || (ctx.mType === 'inward' ? 'Purchase' : 'Sales'),
        qty: totalQty,
        unitName,
        altUnitName,
        altConversion,
        totalValue: effectiveValue,
        effectiveRate: totalQty > 0 ? effectiveValue / totalQty : 0,
      });
    });

    const sortPartyRows = (rows: StockItemPartyRow[]): StockItemPartyRow[] => {
      const m = reportConfig.sortingMethod;
      if (!m || m === 'default') return [...rows].sort((a, b) => b.value - a.value);
      return [...rows].sort((a, b) => {
        if (m === 'az') return a.name.localeCompare(b.name);
        if (m === 'za') return b.name.localeCompare(a.name);
        if (m === 'amount_desc') return b.value - a.value;
        if (m === 'amount_asc') return a.value - b.value;
        if (m === 'qty_desc') return b.qty - a.qty;
        if (m === 'qty_asc') return a.qty - b.qty;
        if (m === 'rate_desc') return b.effectiveRate - a.effectiveRate;
        if (m === 'rate_asc') return a.effectiveRate - b.effectiveRate;
        return b.value - a.value;
      });
    };

    const q = !selectedPartyDrill ? searchTerm.trim().toLowerCase() : '';
    const mapToRows = (accMap: Record<string, PartyAcc>): StockItemPartyRow[] =>
      sortPartyRows(
        Object.values(accMap)
          .filter((p) => !q || p.name.toLowerCase().includes(q) || p.subLabel.toLowerCase().includes(q))
          .map((p) => ({
            id: p.id,
            name: p.name,
            bucket: p.bucket,
            subLabel: `${p.subLabel} · ${t('movementHub.subTxnsCount', { count: p.transactions.length })}`,
            unitName,
            altUnitName,
            altConversion,
            qty: p.qty,
            basicRate: p.billedQty > 0 ? p.basicValue / p.billedQty : 0,
            effectiveRate: p.qty > 0 ? p.effectiveValue / p.qty : 0,
            value: p.effectiveValue,
            transactions: p.transactions,
          }))
      );

    return {
      inwardParties: mapToRows(inwardMap),
      outwardParties: mapToRows(outwardMap),
    };
  }, [
    activeFamily,
    itemById,
    ledgerLookup,
    periodInvEntries,
    reportConfig.ledgerNameFormat,
    reportConfig.showBuyers,
    reportConfig.showJobWorkTransferInward,
    reportConfig.showJobWorkTransferOutward,
    reportConfig.showSuppliers,
    reportConfig.showTransfersInwardProduction,
    reportConfig.showTransfersOutwardConsumption,
    reportConfig.sortingMethod,
    searchTerm,
    selectedCategoryItemDrill,
    selectedEntityIds,
    selectedPartyDrill,
    t,
  ]);

  // 4) Stock Group Movement Matrix Rows (Selected Stock Group -> Group by Stock Items or Ledgers, Condensed/Detailed)
  const stockGroupMatrixRows = useMemo<MovementMatrixRow[]>(() => {
    if (activeFamily !== 'stock_group' || selectedEntityIds.length === 0) return [];

    const selectedGroupId = selectedEntityIds[0];
    const descendantGroupIds = new Set<string>([selectedGroupId]);
    let added = true;
    while (added) {
      added = false;
      stockGroups.forEach((sg) => {
        const sgId = String(sg?.id || '').trim();
        const pId = String(sg?.parent_id || sg?.parentId || sg?.parent_group_id || '').trim();
        if (sgId && pId && descendantGroupIds.has(pId) && !descendantGroupIds.has(sgId)) {
          descendantGroupIds.add(sgId);
          added = true;
        }
      });
    }

    const matchingItemIds = new Set<string>();
    items.forEach((it) => {
      const gId = String(it.group_id || it.stock_group_id || '').trim();
      if (descendantGroupIds.has(gId)) matchingItemIds.add(String(it.id));
    });

    const sgById: Record<string, any> = {};
    stockGroups.forEach((sg) => {
      if (sg?.id) sgById[sg.id] = sg;
    });

    const isDetailed = reportConfig.reportFormat === 'detailed';
    const q = searchTerm.trim().toLowerCase();

    if (reportConfig.groupBy === 'ledgers') {
      type ChildItemAcc = {
        id: string;
        name: string;
        unitName: string;
        altUnitName?: string;
        altConversion?: number;
        primaryQty: number;
        primaryValue: number;
        secondaryQty: number;
        secondaryValue: number;
      };
      type LedgerAcc = {
        id: string;
        name: string;
        subLabel: string;
        unitSet: Set<string>;
        primaryQty: number;
        primaryValue: number;
        secondaryQty: number;
        secondaryValue: number;
        childrenMap: Record<string, ChildItemAcc>;
      };

      const ledgerAccMap: Record<string, LedgerAcc> = {};
      periodInvEntries.forEach(({ entry: e }) => {
        const itemId = String(e.item_id || '').trim();
        if (!matchingItemIds.has(itemId)) return;
        const ctx = ledgerLookup.resolveEntryContext(e);
        const itemObj = itemById[itemId];
        const { totalQty, effectiveValue } = computeInvEntryMetrics(e);

        if (!ledgerAccMap[ctx.partyLedgerId]) {
          ledgerAccMap[ctx.partyLedgerId] = {
            id: ctx.partyLedgerId,
            name: ctx.partyName,
            subLabel: ctx.groupName,
            unitSet: new Set<string>(),
            primaryQty: 0,
            primaryValue: 0,
            secondaryQty: 0,
            secondaryValue: 0,
            childrenMap: {},
          };
        }

        const lAcc = ledgerAccMap[ctx.partyLedgerId];
        if (itemObj?.unitName) lAcc.unitSet.add(itemObj.unitName);
        if (ctx.mType === 'inward') {
          lAcc.primaryQty += totalQty;
          lAcc.primaryValue += effectiveValue;
        } else {
          lAcc.secondaryQty += totalQty;
          lAcc.secondaryValue += effectiveValue;
        }

        if (isDetailed) {
          if (!lAcc.childrenMap[itemId]) {
            lAcc.childrenMap[itemId] = {
              id: itemId,
              name: itemObj ? formatEntityDisplayName(itemObj, reportConfig.itemNameFormat) : itemId,
              unitName: itemObj?.unitName || 'Pcs',
              altUnitName: itemObj?.altUnitName || undefined,
              altConversion: itemObj?.altConversion || undefined,
              primaryQty: 0,
              primaryValue: 0,
              secondaryQty: 0,
              secondaryValue: 0,
            };
          }
          const c = lAcc.childrenMap[itemId];
          if (ctx.mType === 'inward') {
            c.primaryQty += totalQty;
            c.primaryValue += effectiveValue;
          } else {
            c.secondaryQty += totalQty;
            c.secondaryValue += effectiveValue;
          }
        }
      });

      const rawRows: MovementMatrixRow[] = Object.values(ledgerAccMap)
        .filter((l) => {
          if (!q) return true;
          if (l.name.toLowerCase().includes(q) || l.subLabel.toLowerCase().includes(q)) return true;
          return Object.values(l.childrenMap).some((c) => c.name.toLowerCase().includes(q));
        })
        .map((l) => ({
          id: l.id,
          name: l.name,
          subLabel: l.subLabel,
          unitName: l.unitSet.size === 1 ? Array.from(l.unitSet)[0] : '',
          primaryQty: l.primaryQty,
          primaryRate: l.primaryQty > 0 ? l.primaryValue / l.primaryQty : 0,
          primaryValue: l.primaryValue,
          secondaryQty: l.secondaryQty,
          secondaryRate: l.secondaryQty > 0 ? l.secondaryValue / l.secondaryQty : 0,
          secondaryValue: l.secondaryValue,
          children: isDetailed
            ? Object.values(l.childrenMap).map((c) => ({
                id: c.id,
                name: c.name,
                unitName: c.unitName,
                altUnitName: c.altUnitName,
                altConversion: c.altConversion,
                primaryQty: c.primaryQty,
                primaryRate: c.primaryQty > 0 ? c.primaryValue / c.primaryQty : 0,
                primaryValue: c.primaryValue,
                secondaryQty: c.secondaryQty,
                secondaryRate: c.secondaryQty > 0 ? c.secondaryValue / c.secondaryQty : 0,
                secondaryValue: c.secondaryValue,
              }))
            : undefined,
        }));

      return sortMatrixRows(rawRows, reportConfig, activeFamily);
    }

    // Group by Stock Items (either Stock Item-wise or Stock Group-wise)
    type ItemAcc = {
      id: string;
      name: string;
      groupId: string;
      unitName: string;
      altUnitName?: string;
      altConversion?: number;
      primaryQty: number;
      primaryValue: number;
      secondaryQty: number;
      secondaryValue: number;
      ledgerChildren: Record<
        string,
        {
          id: string;
          name: string;
          unitName: string;
          primaryQty: number;
          primaryValue: number;
          secondaryQty: number;
          secondaryValue: number;
        }
      >;
    };

    const itemAccMap: Record<string, ItemAcc> = {};
    periodInvEntries.forEach(({ entry: e }) => {
      const itemId = String(e.item_id || '').trim();
      if (!matchingItemIds.has(itemId)) return;
      const itemObj = itemById[itemId];
      const { totalQty, effectiveValue } = computeInvEntryMetrics(e);
      const mType = e.m_type || getMovementType(e);
      const itemGroupId = String(itemObj?.group_id || itemObj?.stock_group_id || selectedGroupId).trim();

      if (!itemAccMap[itemId]) {
        itemAccMap[itemId] = {
          id: itemId,
          name: itemObj ? formatEntityDisplayName(itemObj, reportConfig.itemNameFormat) : itemId,
          groupId: itemGroupId,
          unitName: itemObj?.unitName || 'Pcs',
          altUnitName: itemObj?.altUnitName || undefined,
          altConversion: itemObj?.altConversion || undefined,
          primaryQty: 0,
          primaryValue: 0,
          secondaryQty: 0,
          secondaryValue: 0,
          ledgerChildren: {},
        };
      }

      const iAcc = itemAccMap[itemId];
      if (mType === 'inward') {
        iAcc.primaryQty += totalQty;
        iAcc.primaryValue += effectiveValue;
      } else {
        iAcc.secondaryQty += totalQty;
        iAcc.secondaryValue += effectiveValue;
      }

      if (isDetailed && reportConfig.typeOfGrouping === 'stock_item_wise') {
        const ctx = ledgerLookup.resolveEntryContext(e);
        if (!iAcc.ledgerChildren[ctx.partyLedgerId]) {
          iAcc.ledgerChildren[ctx.partyLedgerId] = {
            id: ctx.partyLedgerId,
            name: ctx.partyName,
            unitName: iAcc.unitName,
            primaryQty: 0,
            primaryValue: 0,
            secondaryQty: 0,
            secondaryValue: 0,
          };
        }
        const lc = iAcc.ledgerChildren[ctx.partyLedgerId];
        if (mType === 'inward') {
          lc.primaryQty += totalQty;
          lc.primaryValue += effectiveValue;
        } else {
          lc.secondaryQty += totalQty;
          lc.secondaryValue += effectiveValue;
        }
      }
    });

    if (reportConfig.typeOfGrouping === 'stock_group_wise') {
      type SubGroupAcc = {
        id: string;
        name: string;
        unitSet: Set<string>;
        primaryQty: number;
        primaryValue: number;
        secondaryQty: number;
        secondaryValue: number;
        items: MovementMatrixRow[];
      };

      const sgBucketMap: Record<string, SubGroupAcc> = {};
      Object.values(itemAccMap).forEach((iAcc) => {
        const gObj = sgById[iAcc.groupId];
        const gName = gObj
          ? formatEntityDisplayName(gObj, reportConfig.groupNameFormat)
          : iAcc.groupId;
        if (q && !iAcc.name.toLowerCase().includes(q) && !gName.toLowerCase().includes(q)) return;

        if (!sgBucketMap[iAcc.groupId]) {
          sgBucketMap[iAcc.groupId] = {
            id: iAcc.groupId,
            name: gName,
            unitSet: new Set<string>(),
            primaryQty: 0,
            primaryValue: 0,
            secondaryQty: 0,
            secondaryValue: 0,
            items: [],
          };
        }
        const b = sgBucketMap[iAcc.groupId];
        if (iAcc.unitName) b.unitSet.add(iAcc.unitName);
        b.primaryQty += iAcc.primaryQty;
        b.primaryValue += iAcc.primaryValue;
        b.secondaryQty += iAcc.secondaryQty;
        b.secondaryValue += iAcc.secondaryValue;
        b.items.push({
          id: iAcc.id,
          name: iAcc.name,
          unitName: iAcc.unitName,
          altUnitName: iAcc.altUnitName,
          altConversion: iAcc.altConversion,
          primaryQty: iAcc.primaryQty,
          primaryRate: iAcc.primaryQty > 0 ? iAcc.primaryValue / iAcc.primaryQty : 0,
          primaryValue: iAcc.primaryValue,
          secondaryQty: iAcc.secondaryQty,
          secondaryRate: iAcc.secondaryQty > 0 ? iAcc.secondaryValue / iAcc.secondaryQty : 0,
          secondaryValue: iAcc.secondaryValue,
        });
      });

      const rawGroupRows: MovementMatrixRow[] = Object.values(sgBucketMap).map((b) => ({
        id: b.id,
        name: b.name,
        subLabel: t('movementHub.subItemsCount', { count: b.items.length }),
        unitName: b.unitSet.size === 1 ? Array.from(b.unitSet)[0] : '',
        primaryQty: b.primaryQty,
        primaryRate: b.primaryQty > 0 ? b.primaryValue / b.primaryQty : 0,
        primaryValue: b.primaryValue,
        secondaryQty: b.secondaryQty,
        secondaryRate: b.secondaryQty > 0 ? b.secondaryValue / b.secondaryQty : 0,
        secondaryValue: b.secondaryValue,
        isGroupRow: true,
        children: b.items,
      }));

      return sortMatrixRows(rawGroupRows, reportConfig, activeFamily);
    }

    // Stock Item-wise
    const rawItemRows: MovementMatrixRow[] = Object.values(itemAccMap)
      .filter((iAcc) => !q || iAcc.name.toLowerCase().includes(q))
      .map((iAcc) => ({
        id: iAcc.id,
        name: iAcc.name,
        unitName: iAcc.unitName,
        altUnitName: iAcc.altUnitName,
        altConversion: iAcc.altConversion,
        primaryQty: iAcc.primaryQty,
        primaryRate: iAcc.primaryQty > 0 ? iAcc.primaryValue / iAcc.primaryQty : 0,
        primaryValue: iAcc.primaryValue,
        secondaryQty: iAcc.secondaryQty,
        secondaryRate: iAcc.secondaryQty > 0 ? iAcc.secondaryValue / iAcc.secondaryQty : 0,
        secondaryValue: iAcc.secondaryValue,
        children: isDetailed
          ? Object.values(iAcc.ledgerChildren).map((lc) => ({
              id: lc.id,
              name: lc.name,
              unitName: lc.unitName,
              primaryQty: lc.primaryQty,
              primaryRate: lc.primaryQty > 0 ? lc.primaryValue / lc.primaryQty : 0,
              primaryValue: lc.primaryValue,
              secondaryQty: lc.secondaryQty,
              secondaryRate: lc.secondaryQty > 0 ? lc.secondaryValue / lc.secondaryQty : 0,
              secondaryValue: lc.secondaryValue,
              isGroupRow: true, // mark child ledger row so click navigates cleanly to ledger-stock
            }))
          : undefined,
      }));

    return sortMatrixRows(rawItemRows, reportConfig, activeFamily);
  }, [
    activeFamily,
    itemById,
    items,
    ledgerLookup,
    periodInvEntries,
    reportConfig,
    searchTerm,
    selectedEntityIds,
    stockGroups,
    t,
  ]);

  // 5) Stock Categories Movement Matrix Rows (Selected Categories -> Transacted Stock Items in Period)
  const stockCategoryRows = useMemo<MovementMatrixRow[]>(() => {
    if (activeFamily !== 'stock_category' || selectedEntityIds.length === 0) return [];

    const selectedCatSet = new Set(selectedEntityIds);
    const selectedCatNames = new Set(
      categories
        .filter((c) => c?.id && selectedCatSet.has(String(c.id)))
        .map((c) => String(c.name || '').trim().toLowerCase())
        .filter(Boolean)
    );
    let added = true;
    while (added) {
      added = false;
      categories.forEach((c) => {
        const cId = String(c?.id || '').trim();
        const pId = String(c?.parent_id || c?.parentId || c?.parent_category_id || '').trim();
        const pName = String(c?.parent_category || c?.parentCategory || '').trim().toLowerCase();
        const isChildById = Boolean(pId && selectedCatSet.has(pId));
        const isChildByName = Boolean(pName && selectedCatNames.has(pName));
        if (cId && (isChildById || isChildByName) && !selectedCatSet.has(cId)) {
          selectedCatSet.add(cId);
          const cName = String(c?.name || '').trim().toLowerCase();
          if (cName) selectedCatNames.add(cName);
          added = true;
        }
      });
    }

    const matchingItemIds = new Set<string>();
    items.forEach((it) => {
      const cId = String(it.category_id || '').trim() || '__uncategorized__';
      const cName = String(it.category || it.category_name || '').trim().toLowerCase();
      if (selectedCatSet.has(cId) || (cName && selectedCatNames.has(cName))) {
        matchingItemIds.add(String(it.id));
      }
    });

    const catById: Record<string, any> = {};
    categories.forEach((c) => {
      if (c?.id) catById[c.id] = c;
    });

    type CatItemAcc = {
      id: string;
      name: string;
      subLabel: string;
      unitName: string;
      altUnitName?: string;
      altConversion?: number;
      primaryQty: number;
      primaryValue: number;
      secondaryQty: number;
      secondaryValue: number;
    };

    const itemBuckets: Record<string, CatItemAcc> = {};
    periodInvEntries.forEach(({ entry: e }) => {
      const itemId = String(e.item_id || '').trim();
      if (!matchingItemIds.has(itemId)) return;
      const itemObj = itemById[itemId];
      const { totalQty, effectiveValue } = computeInvEntryMetrics(e);
      const mType = e.m_type || getMovementType(e);
      const cId = String(itemObj?.category_id || '').trim();
      const catName = cId ? catById[cId]?.name || '' : '';

      if (!itemBuckets[itemId]) {
        itemBuckets[itemId] = {
          id: itemId,
          name: itemObj ? formatEntityDisplayName(itemObj, reportConfig.itemNameFormat) : itemId,
          subLabel: [selectedEntityIds.length > 1 ? catName : '', itemObj?.part_no ? `#${itemObj.part_no}` : '']
            .filter(Boolean)
            .join(' · '),
          unitName: itemObj?.unitName || e.unit || 'Pcs',
          altUnitName: itemObj?.altUnitName || undefined,
          altConversion: itemObj?.altConversion || undefined,
          primaryQty: 0,
          primaryValue: 0,
          secondaryQty: 0,
          secondaryValue: 0,
        };
      }

      const b = itemBuckets[itemId];
      if (mType === 'inward') {
        b.primaryQty += totalQty;
        b.primaryValue += effectiveValue;
      } else {
        b.secondaryQty += totalQty;
        b.secondaryValue += effectiveValue;
      }
    });

    const q = !selectedCategoryItemDrill ? searchTerm.trim().toLowerCase() : '';
    const rawRows: MovementMatrixRow[] = Object.values(itemBuckets)
      .filter((row) => !q || row.name.toLowerCase().includes(q) || row.subLabel.toLowerCase().includes(q))
      .map((row) => ({
        id: row.id,
        name: row.name,
        subLabel: row.subLabel || undefined,
        unitName: row.unitName,
        altUnitName: row.altUnitName,
        altConversion: row.altConversion,
        primaryQty: row.primaryQty,
        primaryRate: row.primaryQty > 0 ? row.primaryValue / row.primaryQty : 0,
        primaryValue: row.primaryValue,
        secondaryQty: row.secondaryQty,
        secondaryRate: row.secondaryQty > 0 ? row.secondaryValue / row.secondaryQty : 0,
        secondaryValue: row.secondaryValue,
      }));

    return sortMatrixRows(rawRows, reportConfig, 'stock_category');
  }, [
    activeFamily,
    categories,
    itemById,
    items,
    periodInvEntries,
    reportConfig,
    searchTerm,
    selectedCategoryItemDrill,
    selectedEntityIds,
  ]);

  const activeMatrixRows = useMemo<MovementMatrixRow[]>(() => {
    if (activeFamily === 'ledger' || activeFamily === 'group') return ledgerOrGroupMatrixRows;
    if (activeFamily === 'stock_group') return stockGroupMatrixRows;
    if (activeFamily === 'stock_category') return stockCategoryRows;
    return [];
  }, [activeFamily, ledgerOrGroupMatrixRows, stockCategoryRows, stockGroupMatrixRows]);

  const activeModeTitle = useMemo(() => {
    switch (activeMode) {
      case 'ledger-stock':
        return t('movementHub.rep.ledgerStockMovement');
      case 'ledger-movement':
        return t('movementHub.rep.ledgerMovement');
      case 'ledger-wise':
        return t('movementHub.rep.ledgerWiseStockMovement');
      case 'group-stock':
        return t('movementHub.rep.groupStockMovement');
      case 'group-movement':
        return t('movementHub.rep.groupMovement');
      case 'ledger-group-stock':
        return t('movementHub.rep.ledgerGroupStockMovement');
      case 'group-wise':
        return t('movementHub.rep.groupWiseStockMovement');
      case 'stock-group':
        return t('movementHub.rep.stockGroupMovement');
      case 'stock-category':
        return t('movementHub.rep.stockCategoryMovement');
      case 'stock-item':
        return t('movementHub.rep.stockItemMovement');
      case 'stock-movement':
      default:
        return t('movementHub.rep.stockMovement');
    }
  }, [activeMode, t]);

  const highlightText = (text: string, query: string) => {
    if (!query) return text;
    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escapedQuery})`, 'gi'));
    return (
      <>
        {parts.map((part, i) =>
          part.toLowerCase() === query.toLowerCase() ? (
            <mark key={i} className="bg-amber-200 dark:bg-amber-500/30 text-amber-900 dark:text-amber-200 border-b border-amber-500 rounded-sm px-0.5">
              {part}
            </mark>
          ) : (
            part
          )
        )}
      </>
    );
  };

  const selectedEntitySummary = useMemo(() => {
    if (selectedEntityIds.length === 0) return '';
    return selectedEntityIds
      .map((id) => selectorOptions.find((o) => o.id === id)?.name || id)
      .join(', ');
  }, [selectedEntityIds, selectorOptions]);

  const reportCurrency = resolveReportCurrency(settings, company);
  const { effectiveStart: normalizedFrom, effectiveEnd: normalizedTo } = normalizeStatementDatePair(
    dateRange.from,
    dateRange.to
  );
  const periodSubtitle = `${formatStatementDate(normalizedFrom, settings.dateFormat)} ${t('common.to')} ${formatStatementDate(normalizedTo, settings.dateFormat)}`;
  const detailSubtitle = [selectedEntitySummary, selectedCategoryItemDrill?.name, periodSubtitle]
    .filter(Boolean)
    .join(' · ');

  // Hub Directory Print/PDF/Excel/Email
  const buildHubPrintDoc = () =>
    buildReportPrintHtml({
      title: t('movementHub.directoryTitle'),
      subtitle: company?.name || t('movementHub.directorySubtitle'),
      settings,
      company,
      orientation: 'landscape',
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '6%' },
            { label: t('groupWb.col.section'), align: 'left', width: '28%' },
            { label: t('groupWb.col.description'), align: 'left', width: '44%' },
            { label: t('groupWb.col.route'), align: 'left', width: '22%' },
          ],
          rows: flatHubRows.map((row) => ({
            cells: [String(row.rowNumber), `${row.sectionTitle} · ${t(row.titleKey)}`, t(row.descKey), row.path],
          })),
          emptyMessage: 'No movement reports found',
        },
      ],
    });

  const handleHubDownloadPDF = () => {
    printToPDF({
      title: t('movementHub.directoryTitle'),
      subtitle: company?.name || t('movementHub.directorySubtitle'),
      fileName: 'Movement_Analysis_Directory',
      htmlContent: buildHubPrintDoc(),
      orientation: 'landscape',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleHubExportExcel = () => {
    exportStructuredExcel({
      fileName: 'Movement_Analysis_Directory',
      sheetName: 'Movement Reports',
      title: t('movementHub.directoryTitle'),
      subtitle: company?.name || t('movementHub.directorySubtitle'),
      headers: ['#', t('invBooks.colGroup'), t('groupWb.col.section'), t('groupWb.col.description'), t('groupWb.col.route')],
      rows: flatHubRows.map((row) => [
        row.rowNumber,
        row.sectionTitle,
        t(row.titleKey),
        t(row.descKey),
        row.path,
      ]),
      settings,
      company,
    });
  };

  const handleHubEmail = () => {
    shareReportViaEmail({
      title: t('movementHub.directoryTitle'),
      subtitle: company?.name || t('movementHub.directorySubtitle'),
      summaryLines: flatHubRows.slice(0, 12).map((row) => `${row.rowNumber}. ${t(row.titleKey)} (${row.path})`),
      settings,
      company,
    });
  };

  // Detail Print/PDF/Excel/Email (supports Stock Item breakdown, Party Drill-Down, Matrix reports, & Classic)
  const buildDetailPrintDoc = () => {
    if (!isWorkbenchMode) {
      const totOpen = filteredItems.reduce((s, i) => s + i.openingQty, 0);
      const totInQ = filteredItems.reduce((s, i) => s + i.inwardQty, 0);
      const totInV = filteredItems.reduce((s, i) => s + i.inwardValue, 0);
      const totOutQ = filteredItems.reduce((s, i) => s + i.outwardQty, 0);
      const totOutV = filteredItems.reduce((s, i) => s + i.outwardValue, 0);
      const totClose = filteredItems.reduce((s, i) => s + i.closingQty, 0);
      const formatWithUnit = (qty: number, unitName?: string) =>
        unitName ? `${formatQuantity(qty, unitName)} ${unitName}` : formatQuantity(qty);

      const classicRows: ReportPrintRow[] = filteredItems.map((i) => ({
        cells: [
          i.name,
          formatWithUnit(i.openingQty, i.unitName),
          formatWithUnit(i.inwardQty, i.unitName),
          formatCurrency(i.effectiveRateIn, reportCurrency),
          formatCurrency(i.inwardValue, reportCurrency),
          formatWithUnit(i.outwardQty, i.unitName),
          formatCurrency(i.effectiveRateOut, reportCurrency),
          formatCurrency(i.outwardValue, reportCurrency),
          formatWithUnit(i.closingQty, i.unitName),
        ],
      }));
      if (filteredItems.length > 0) {
        classicRows.push({
          isTotal: true,
          cells: [
            t('common.grandTotal'),
            formatQuantity(totOpen),
            formatQuantity(totInQ),
            '—',
            formatCurrency(totInV, reportCurrency),
            formatQuantity(totOutQ),
            '—',
            formatCurrency(totOutV, reportCurrency),
            formatQuantity(totClose),
          ],
        });
      }

      return buildReportPrintHtml({
        title: t('invWb.movementTitle'),
        subtitle: periodSubtitle,
        settings,
        company,
        orientation: 'landscape',
        sections: [
          {
            columns: [
              { label: t('item.name'), align: 'left' },
              { label: t('invWb.openingQty'), align: 'right' },
              { label: `${t('stockItem.inward')} ${t('stockItem.qty')}`, align: 'right' },
              { label: `${t('stockItem.inward')} ${t('invWb.avgRate')}`, align: 'right' },
              { label: `${t('stockItem.inward')} ${t('stockItem.val')}`, align: 'right' },
              { label: `${t('stockItem.outward')} ${t('stockItem.qty')}`, align: 'right' },
              { label: `${t('stockItem.outward')} ${t('invWb.avgRate')}`, align: 'right' },
              { label: `${t('stockItem.outward')} ${t('stockItem.val')}`, align: 'right' },
              { label: t('invWb.closingQty'), align: 'right' },
            ],
            rows: classicRows,
            emptyMessage: 'No stock movement records found for the selected period',
          },
        ],
      });
    }

    const isStockItemView = activeFamily === 'stock_item' || Boolean(selectedCategoryItemDrill);

    if (isStockItemView) {
      if (selectedPartyDrill) {
        const txns = selectedPartyDrill.party.transactions;
        const totQty = txns.reduce((s, r) => s + r.qty, 0);
        const totVal = txns.reduce((s, r) => s + r.totalValue, 0);
        const effRate = totQty > 0 ? totVal / totQty : 0;
        const unitName = selectedPartyDrill.party.unitName;

        const partyRows: ReportPrintRow[] = txns.map((tx) => ({
          cells: [
            formatStatementDate(tx.date, settings.dateFormat),
            tx.voucherNo ? `${tx.particulars} (#${tx.voucherNo})` : tx.particulars,
            unitName ? `${formatQuantity(tx.qty, unitName)} ${unitName}` : formatQuantity(tx.qty),
            formatCurrency(tx.totalValue, reportCurrency),
            formatCurrency(tx.effectiveRate, reportCurrency),
          ],
        }));
        if (txns.length > 0) {
          partyRows.push({
            isTotal: true,
            cells: [
              t('movementRep.total'),
              '',
              unitName ? `${formatQuantity(totQty, unitName)} ${unitName}` : formatQuantity(totQty),
              formatCurrency(totVal, reportCurrency),
              formatCurrency(effRate, reportCurrency),
            ],
          });
        }

        return buildReportPrintHtml({
          title: `${activeModeTitle} · ${selectedPartyDrill.party.name}`,
          subtitle: detailSubtitle,
          settings,
          company,
          orientation: 'landscape',
          sections: [
            {
              columns: [
                { label: t('movementRep.date'), align: 'left' },
                { label: t('movementRep.particulars'), align: 'left' },
                { label: t('movementRep.quantity'), align: 'right' },
                { label: t('movementRep.totalValue'), align: 'right' },
                { label: t('movementRep.effectiveRate'), align: 'right' },
              ],
              rows: partyRows,
              emptyMessage: 'No transactions recorded for this party',
            },
          ],
        });
      }

      const buildSideRows = (parties: StockItemPartyRow[], sideLabel: string): ReportPrintRow[] => {
        const totQty = parties.reduce((s, p) => s + p.qty, 0);
        const totVal = parties.reduce((s, p) => s + p.value, 0);
        const eff = totQty > 0 ? totVal / totQty : 0;
        const unit = parties[0]?.unitName;
        const rows: ReportPrintRow[] = parties.map((p) => {
          const cells: string[] = [p.name];
          if (reportConfig.showQuantity) {
            cells.push(p.unitName ? `${formatQuantity(p.qty, p.unitName)} ${p.unitName}` : formatQuantity(p.qty));
          }
          if (reportConfig.showRates) {
            cells.push(formatCurrency(p.basicRate, reportCurrency));
            cells.push(formatCurrency(p.effectiveRate, reportCurrency));
          }
          if (reportConfig.showValue) cells.push(formatCurrency(p.value, reportCurrency));
          return { cells };
        });
        if (parties.length > 0) {
          rows.push({
            isTotal: true,
            cells: (() => {
              const cells: string[] = [`${t('movementRep.total')} (${sideLabel})`];
              if (reportConfig.showQuantity) {
                cells.push(unit ? `${formatQuantity(totQty, unit)} ${unit}` : formatQuantity(totQty));
              }
              if (reportConfig.showRates) {
                cells.push('—');
                cells.push(formatCurrency(eff, reportCurrency));
              }
              if (reportConfig.showValue) cells.push(formatCurrency(totVal, reportCurrency));
              return cells;
            })(),
          });
        }
        return rows;
      };

      const cols: Array<{ label: string; align: 'left' | 'right' | 'center' }> = [
        { label: t('movementRep.particulars'), align: 'left' },
      ];
      if (reportConfig.showQuantity) cols.push({ label: t('movementRep.quantity'), align: 'right' });
      if (reportConfig.showRates) {
        cols.push({ label: t('movementRep.basicRate'), align: 'right' });
        cols.push({ label: t('movementRep.effectiveRate'), align: 'right' });
      }
      if (reportConfig.showValue) cols.push({ label: t('movementRep.value'), align: 'right' });

      const showInBlock =
        reportConfig.showSuppliers ||
        reportConfig.showTransfersInwardProduction ||
        reportConfig.showJobWorkTransferInward;
      const showOutBlock =
        reportConfig.showBuyers ||
        reportConfig.showTransfersOutwardConsumption ||
        reportConfig.showJobWorkTransferOutward;

      const sections: Array<{
        heading: string;
        columns: Array<{ label: string; align: 'left' | 'right' | 'center' }>;
        rows: ReportPrintRow[];
        emptyMessage?: string;
      }> = [];
      if (reportConfig.showSuppliers) {
        sections.push({
          heading: t('movementRep.movementInwardSuppliers'),
          columns: cols,
          rows: buildSideRows(inwardParties.filter((p) => !p.bucket || p.bucket === 'suppliers'), t('movementRep.suppliers')),
          emptyMessage: 'No movement records in this category',
        });
      }
      if (reportConfig.showTransfersInwardProduction) {
        sections.push({
          heading: t('movementRep.transfersInwardProduction'),
          columns: cols,
          rows: buildSideRows(inwardParties.filter((p) => p.bucket === 'transfers_in'), t('movementRep.inward')),
          emptyMessage: 'No movement records in this category',
        });
      }
      if (reportConfig.showJobWorkTransferInward) {
        sections.push({
          heading: t('movementRep.jobWorkTransferInward'),
          columns: cols,
          rows: buildSideRows(inwardParties.filter((p) => p.bucket === 'jobwork_in'), t('movementRep.inward')),
          emptyMessage: 'No movement records in this category',
        });
      }
      if (reportConfig.showBuyers) {
        sections.push({
          heading: t('movementRep.movementOutwardBuyers'),
          columns: cols,
          rows: buildSideRows(outwardParties.filter((p) => !p.bucket || p.bucket === 'buyers'), t('movementRep.buyers')),
          emptyMessage: 'No movement records in this category',
        });
      }
      if (reportConfig.showTransfersOutwardConsumption) {
        sections.push({
          heading: t('movementRep.transfersOutwardConsumption'),
          columns: cols,
          rows: buildSideRows(outwardParties.filter((p) => p.bucket === 'transfers_out'), t('movementRep.outward')),
          emptyMessage: 'No movement records in this category',
        });
      }
      if (reportConfig.showJobWorkTransferOutward) {
        sections.push({
          heading: t('movementRep.jobWorkTransferOutward'),
          columns: cols,
          rows: buildSideRows(outwardParties.filter((p) => p.bucket === 'jobwork_out'), t('movementRep.outward')),
          emptyMessage: 'No movement records in this category',
        });
      }

      return buildReportPrintHtml({
        title: selectedCategoryItemDrill ? `${activeModeTitle} · ${selectedCategoryItemDrill.name}` : activeModeTitle,
        subtitle: detailSubtitle,
        settings,
        company,
        orientation: 'landscape',
        sections,
      });
    }

    // Matrix print/PDF
    const isLedgerOrGroup = activeFamily === 'ledger' || activeFamily === 'group';
    const primaryLabel = isLedgerOrGroup ? t('movementRep.purchases') : t('movementRep.inward');
    const secondaryLabel = isLedgerOrGroup ? t('movementRep.sales') : t('movementRep.outward');
    const columns: Array<{ label: string; align: 'left' | 'right' | 'center' }> = [
      { label: t('movementRep.particulars'), align: 'left' },
    ];
    if (reportConfig.showPrimarySide) {
      if (reportConfig.showQuantity) columns.push({ label: `${primaryLabel} ${t('movementRep.quantity')}`, align: 'right' });
      if (reportConfig.showEffectiveRate) columns.push({ label: `${primaryLabel} ${t('movementRep.effRate')}`, align: 'right' });
      if (reportConfig.showValue) columns.push({ label: `${primaryLabel} ${t('movementRep.value')}`, align: 'right' });
    }
    if (reportConfig.showSecondarySide) {
      if (reportConfig.showQuantity) columns.push({ label: `${secondaryLabel} ${t('movementRep.quantity')}`, align: 'right' });
      if (reportConfig.showEffectiveRate) columns.push({ label: `${secondaryLabel} ${t('movementRep.effRate')}`, align: 'right' });
      if (reportConfig.showValue) columns.push({ label: `${secondaryLabel} ${t('movementRep.value')}`, align: 'right' });
    }

    const flatPrintRows: ReportPrintRow[] = [];
    const appendRow = (r: MovementMatrixRow, prefix = '') => {
      const cells: string[] = [`${prefix}${r.name}`];
      const fmtQ = (q: number) => (r.unitName ? `${formatQuantity(q, r.unitName)} ${r.unitName}` : formatQuantity(q));
      if (reportConfig.showPrimarySide) {
        if (reportConfig.showQuantity) cells.push(fmtQ(r.primaryQty));
        if (reportConfig.showEffectiveRate) cells.push(formatCurrency(r.primaryRate, reportCurrency));
        if (reportConfig.showValue) cells.push(formatCurrency(r.primaryValue, reportCurrency));
      }
      if (reportConfig.showSecondarySide) {
        if (reportConfig.showQuantity) cells.push(fmtQ(r.secondaryQty));
        if (reportConfig.showEffectiveRate) cells.push(formatCurrency(r.secondaryRate, reportCurrency));
        if (reportConfig.showValue) cells.push(formatCurrency(r.secondaryValue, reportCurrency));
      }
      flatPrintRows.push({ cells });
      const showKids =
        ((activeFamily === 'stock_group' && reportConfig.reportFormat === 'detailed' && reportConfig.expandAllLevels) ||
          expandedIds.has(r.id)) &&
        Array.isArray(r.children) &&
        r.children.length > 0;
      if (showKids) {
        r.children!.forEach((c) => appendRow(c, '  ↳ '));
      }
    };
    activeMatrixRows.forEach((r) => appendRow(r));

    if (activeMatrixRows.length > 0) {
      const totPQty = activeMatrixRows.reduce((s, r) => s + r.primaryQty, 0);
      const totPVal = activeMatrixRows.reduce((s, r) => s + r.primaryValue, 0);
      const totSQty = activeMatrixRows.reduce((s, r) => s + r.secondaryQty, 0);
      const totSVal = activeMatrixRows.reduce((s, r) => s + r.secondaryValue, 0);

      const totalCells: string[] = [t('movementRep.grandTotal')];
      if (reportConfig.showPrimarySide) {
        if (reportConfig.showQuantity) totalCells.push(formatQuantity(totPQty));
        if (reportConfig.showEffectiveRate) totalCells.push('—');
        if (reportConfig.showValue) totalCells.push(formatCurrency(totPVal, reportCurrency));
      }
      if (reportConfig.showSecondarySide) {
        if (reportConfig.showQuantity) totalCells.push(formatQuantity(totSQty));
        if (reportConfig.showEffectiveRate) totalCells.push('—');
        if (reportConfig.showValue) totalCells.push(formatCurrency(totSVal, reportCurrency));
      }
      flatPrintRows.push({ isTotal: true, cells: totalCells });
    }

    return buildReportPrintHtml({
      title: activeModeTitle,
      subtitle: detailSubtitle,
      settings,
      company,
      orientation: 'landscape',
      sections: [
        {
          columns,
          rows: flatPrintRows,
          emptyMessage: 'No stock movement records found for the selected period',
        },
      ],
    });
  };

  const handlePrint = () => executePrint(buildDetailPrintDoc());

  const handleDownloadPDF = () => {
    printToPDF({
      title: isWorkbenchMode && activeMode ? activeModeTitle : t('invWb.movementTitle'),
      subtitle: isWorkbenchMode ? detailSubtitle : periodSubtitle,
      fileName: `Movement_Analysis_${sanitizeFileSegment(activeMode || 'Report', 'Report')}_${sanitizeFileSegment(normalizedFrom)}_to_${sanitizeFileSegment(normalizedTo)}`,
      htmlContent: buildDetailPrintDoc(),
      orientation: 'landscape',
      fitToOnePageIfClose: true,
      settings,
      company,
    });
  };

  const handleDownloadExcel = () => {
    if (!isWorkbenchMode) {
      const totOpen = filteredItems.reduce((s, i) => s + i.openingQty, 0);
      const totInQ = filteredItems.reduce((s, i) => s + i.inwardQty, 0);
      const totInV = filteredItems.reduce((s, i) => s + i.inwardValue, 0);
      const totOutQ = filteredItems.reduce((s, i) => s + i.outwardQty, 0);
      const totOutV = filteredItems.reduce((s, i) => s + i.outwardValue, 0);
      const totClose = filteredItems.reduce((s, i) => s + i.closingQty, 0);

      exportStructuredExcel({
        fileName: 'Movement_Analysis_Classic',
        sheetName: 'Movements',
        title: t('invWb.movementTitle'),
        subtitle: periodSubtitle,
        headers: [
          t('item.name'),
          t('invWb.openingQty'),
          `${t('stockItem.inward')} ${t('stockItem.qty')}`,
          `${t('stockItem.inward')} ${t('invWb.avgRate')}`,
          `${t('stockItem.inward')} ${t('stockItem.val')}`,
          `${t('stockItem.outward')} ${t('stockItem.qty')}`,
          `${t('stockItem.outward')} ${t('invWb.avgRate')}`,
          `${t('stockItem.outward')} ${t('stockItem.val')}`,
          t('invWb.closingQty'),
        ],
        rows: filteredItems.map((i) => [
          i.name,
          Number(i.openingQty.toFixed(2)),
          Number(i.inwardQty.toFixed(2)),
          Number(i.effectiveRateIn.toFixed(2)),
          Number(i.inwardValue.toFixed(2)),
          Number(i.outwardQty.toFixed(2)),
          Number(i.effectiveRateOut.toFixed(2)),
          Number(i.outwardValue.toFixed(2)),
          Number(i.closingQty.toFixed(2)),
        ]),
        footerRow: [
          t('common.grandTotal'),
          Number(totOpen.toFixed(2)),
          Number(totInQ.toFixed(2)),
          '',
          Number(totInV.toFixed(2)),
          Number(totOutQ.toFixed(2)),
          '',
          Number(totOutV.toFixed(2)),
          Number(totClose.toFixed(2)),
        ],
        settings,
      });
      return;
    }

    const isStockItemView = activeFamily === 'stock_item' || Boolean(selectedCategoryItemDrill);

    if (isStockItemView) {
      if (selectedPartyDrill) {
        const txns = selectedPartyDrill.party.transactions;
        const totQty = txns.reduce((s, r) => s + r.qty, 0);
        const totVal = txns.reduce((s, r) => s + r.totalValue, 0);
        const effRate = totQty > 0 ? totVal / totQty : 0;

        exportStructuredExcel({
          fileName: `Party_Transactions_${selectedPartyDrill.party.name}`,
          sheetName: 'Transactions',
          title: `${activeModeTitle} · ${selectedPartyDrill.party.name}`,
          subtitle: detailSubtitle,
          headers: [
            t('movementRep.date'),
            t('movementRep.particulars'),
            t('movementRep.quantity'),
            t('movementRep.totalValue'),
            t('movementRep.effectiveRate'),
          ],
          rows: txns.map((tx) => [
            formatReportDate(tx.date, settings.dateFormat),
            tx.voucherNo ? `${tx.particulars} (#${tx.voucherNo})` : tx.particulars,
            Number(tx.qty.toFixed(2)),
            Number(tx.totalValue.toFixed(2)),
            Number(tx.effectiveRate.toFixed(2)),
          ]),
          footerRow: [
            t('movementRep.total'),
            '',
            Number(totQty.toFixed(2)),
            Number(totVal.toFixed(2)),
            Number(effRate.toFixed(2)),
          ],
          settings,
        });
        return;
      }

      const headers: string[] = [t('movementRep.particulars')];
      if (reportConfig.showQuantity) headers.push(t('movementRep.quantity'));
      if (reportConfig.showRates) {
        headers.push(t('movementRep.basicRate'));
        headers.push(t('movementRep.effectiveRate'));
      }
      if (reportConfig.showValue) headers.push(t('movementRep.value'));

      const rows: Array<Array<string | number>> = [];
      const appendSection = (heading: string, parties: StockItemPartyRow[], sideLabel: string) => {
        const padEmpty = new Array(Math.max(0, headers.length - 1)).fill('');
        rows.push([heading, ...padEmpty]);
        parties.forEach((p) => {
          const r: Array<string | number> = [p.name];
          if (reportConfig.showQuantity) r.push(Number(p.qty.toFixed(2)));
          if (reportConfig.showRates) {
            r.push(Number(p.basicRate.toFixed(2)));
            r.push(Number(p.effectiveRate.toFixed(2)));
          }
          if (reportConfig.showValue) r.push(Number(p.value.toFixed(2)));
          rows.push(r);
        });
        const totQ = parties.reduce((s, p) => s + p.qty, 0);
        const totV = parties.reduce((s, p) => s + p.value, 0);
        const eff = totQ > 0 ? totV / totQ : 0;
        const totRow: Array<string | number> = [`${t('movementRep.total')} (${sideLabel})`];
        if (reportConfig.showQuantity) totRow.push(Number(totQ.toFixed(2)));
        if (reportConfig.showRates) {
          totRow.push('');
          totRow.push(Number(eff.toFixed(2)));
        }
        if (reportConfig.showValue) totRow.push(Number(totV.toFixed(2)));
        rows.push(totRow);
      };

      if (reportConfig.showSuppliers) {
        appendSection(
          t('movementRep.movementInwardSuppliers'),
          inwardParties.filter((p) => !p.bucket || p.bucket === 'suppliers'),
          t('movementRep.suppliers')
        );
      }
      if (reportConfig.showTransfersInwardProduction) {
        appendSection(
          t('movementRep.transfersInwardProduction'),
          inwardParties.filter((p) => p.bucket === 'transfers_in'),
          t('movementRep.inward')
        );
      }
      if (reportConfig.showJobWorkTransferInward) {
        appendSection(
          t('movementRep.jobWorkTransferInward'),
          inwardParties.filter((p) => p.bucket === 'jobwork_in'),
          t('movementRep.inward')
        );
      }
      if (reportConfig.showBuyers) {
        appendSection(
          t('movementRep.movementOutwardBuyers'),
          outwardParties.filter((p) => !p.bucket || p.bucket === 'buyers'),
          t('movementRep.buyers')
        );
      }
      if (reportConfig.showTransfersOutwardConsumption) {
        appendSection(
          t('movementRep.transfersOutwardConsumption'),
          outwardParties.filter((p) => p.bucket === 'transfers_out'),
          t('movementRep.outward')
        );
      }
      if (reportConfig.showJobWorkTransferOutward) {
        appendSection(
          t('movementRep.jobWorkTransferOutward'),
          outwardParties.filter((p) => p.bucket === 'jobwork_out'),
          t('movementRep.outward')
        );
      }

      exportStructuredExcel({
        fileName: `Stock_Item_Movement_${activeMode || 'Report'}`,
        sheetName: 'Item Movement',
        title: selectedCategoryItemDrill ? `${activeModeTitle} · ${selectedCategoryItemDrill.name}` : activeModeTitle,
        subtitle: detailSubtitle,
        headers,
        rows,
        settings,
      });
      return;
    }

    const isLedgerOrGroup = activeFamily === 'ledger' || activeFamily === 'group';
    const primaryLabel = isLedgerOrGroup ? t('movementRep.purchases') : t('movementRep.inward');
    const secondaryLabel = isLedgerOrGroup ? t('movementRep.sales') : t('movementRep.outward');
    const headers: string[] = [t('movementRep.particulars')];
    if (reportConfig.showPrimarySide) {
      if (reportConfig.showQuantity) headers.push(`${primaryLabel} ${t('movementRep.quantity')}`);
      if (reportConfig.showEffectiveRate) headers.push(`${primaryLabel} ${t('movementRep.effRate')}`);
      if (reportConfig.showValue) headers.push(`${primaryLabel} ${t('movementRep.value')}`);
    }
    if (reportConfig.showSecondarySide) {
      if (reportConfig.showQuantity) headers.push(`${secondaryLabel} ${t('movementRep.quantity')}`);
      if (reportConfig.showEffectiveRate) headers.push(`${secondaryLabel} ${t('movementRep.effRate')}`);
      if (reportConfig.showValue) headers.push(`${secondaryLabel} ${t('movementRep.value')}`);
    }

    const rows: Array<Array<string | number>> = [];
    const pushRow = (r: MovementMatrixRow, prefix = '') => {
      const cells: Array<string | number> = [`${prefix}${r.name}`];
      if (reportConfig.showPrimarySide) {
        if (reportConfig.showQuantity) cells.push(Number(r.primaryQty.toFixed(2)));
        if (reportConfig.showEffectiveRate) cells.push(Number(r.primaryRate.toFixed(2)));
        if (reportConfig.showValue) cells.push(Number(r.primaryValue.toFixed(2)));
      }
      if (reportConfig.showSecondarySide) {
        if (reportConfig.showQuantity) cells.push(Number(r.secondaryQty.toFixed(2)));
        if (reportConfig.showEffectiveRate) cells.push(Number(r.secondaryRate.toFixed(2)));
        if (reportConfig.showValue) cells.push(Number(r.secondaryValue.toFixed(2)));
      }
      rows.push(cells);
      const showKids =
        ((activeFamily === 'stock_group' && reportConfig.reportFormat === 'detailed' && reportConfig.expandAllLevels) ||
          expandedIds.has(r.id)) &&
        Array.isArray(r.children) &&
        r.children.length > 0;
      if (showKids) r.children!.forEach((c) => pushRow(c, '  ↳ '));
    };
    activeMatrixRows.forEach((r) => pushRow(r));

    const totPQty = activeMatrixRows.reduce((s, r) => s + r.primaryQty, 0);
    const totPVal = activeMatrixRows.reduce((s, r) => s + r.primaryValue, 0);
    const totSQty = activeMatrixRows.reduce((s, r) => s + r.secondaryQty, 0);
    const totSVal = activeMatrixRows.reduce((s, r) => s + r.secondaryValue, 0);

    const footerRow: Array<string | number> = [t('movementRep.grandTotal')];
    if (reportConfig.showPrimarySide) {
      if (reportConfig.showQuantity) footerRow.push(Number(totPQty.toFixed(2)));
      if (reportConfig.showEffectiveRate) footerRow.push('');
      if (reportConfig.showValue) footerRow.push(Number(totPVal.toFixed(2)));
    }
    if (reportConfig.showSecondarySide) {
      if (reportConfig.showQuantity) footerRow.push(Number(totSQty.toFixed(2)));
      if (reportConfig.showEffectiveRate) footerRow.push('');
      if (reportConfig.showValue) footerRow.push(Number(totSVal.toFixed(2)));
    }

    exportStructuredExcel({
      fileName: `Movement_Analysis_${activeMode || 'Report'}`,
      sheetName: 'Movements',
      title: activeModeTitle,
      subtitle: detailSubtitle,
      headers,
      rows,
      footerRow,
      settings,
    });
  };

  const handleEmailReport = () => {
    if (activeFamily === 'stock_item' || Boolean(selectedCategoryItemDrill)) {
      const inVal = inwardParties.reduce((s, p) => s + p.value, 0);
      const outVal = outwardParties.reduce((s, p) => s + p.value, 0);
      shareReportViaEmail({
        title: selectedCategoryItemDrill ? `${activeModeTitle} · ${selectedCategoryItemDrill.name}` : activeModeTitle,
        subtitle: detailSubtitle,
        summaryLines: [
          `${t('movementRep.movementInwardSuppliers')}: ${formatCurrency(inVal)}`,
          `${t('movementRep.movementOutwardBuyers')}: ${formatCurrency(outVal)}`,
        ],
        settings,
      });
      return;
    }

    const totInV = activeMatrixRows.reduce((s, r) => s + r.primaryValue, 0);
    const totOutV = activeMatrixRows.reduce((s, r) => s + r.secondaryValue, 0);
    shareReportViaEmail({
      title: activeModeTitle,
      subtitle: detailSubtitle,
      summaryLines: [
        `${t('invWb.itemsCount', { count: activeMatrixRows.length })}`,
        `${activeFamily === 'ledger' || activeFamily === 'group' ? t('movementRep.purchases') : t('movementRep.inward')}: ${formatCurrency(totInV)}`,
        `${activeFamily === 'ledger' || activeFamily === 'group' ? t('movementRep.sales') : t('movementRep.outward')}: ${formatCurrency(totOutV)}`,
      ],
      settings,
    });
  };

  const handleOpenMatrixRow = (row: MovementMatrixRow) => {
    if (!activeMode) return;
    if (activeFamily === 'stock_category') {
      setSelectedCategoryItemDrill({ id: row.id, name: row.name });
      setSelectedPartyDrill(null);
      setSearchTerm('');
      return;
    }
    if (activeFamily === 'ledger' || activeFamily === 'group') {
      navigate(`/reports/movement?mode=stock-item&itemId=${encodeURIComponent(row.id)}`);
      return;
    }
    if (activeFamily === 'stock_group') {
      if (row.isGroupRow) {
        if (Array.isArray(row.children) && row.children.length > 0) {
          setExpandedIds((prev) => {
            const next = new Set(prev);
            if (next.has(row.id)) next.delete(row.id);
            else next.add(row.id);
            return next;
          });
        } else if (!row.id.startsWith('__')) {
          navigate(`/reports/movement?mode=ledger-stock&ledgerId=${encodeURIComponent(row.id)}`);
        }
        return;
      }
      if (itemById[row.id]) {
        navigate(`/reports/movement?mode=stock-item&itemId=${encodeURIComponent(row.id)}`);
      } else if (!row.id.startsWith('__')) {
        navigate(`/reports/movement?mode=ledger-stock&ledgerId=${encodeURIComponent(row.id)}`);
      }
      return;
    }
    navigate('/reports/stock-item', { state: { itemId: row.id } });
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
      navigate('/reports/stock-item', { state: { itemId: filteredItems[activeIndex].id } });
    }
  };

  // 1) Workbench Hub Directory View (Default on /#/reports/movement without ?mode=...)
  if (isWorkbenchMode && !activeMode) {
    let flatIndexTracker = 0;

    return (
      <div
        ref={hubRef}
        onKeyDown={(e) => containVoucherTab(e, hubRef.current)}
        className="flex flex-col h-full flex-1 min-h-0 bg-background text-foreground overflow-hidden"
      >
        {/* Compact Sticky Workbench Toolbar (Matches Account Books / GroupDashboard without duplicate back/title/count) */}
        <div className="flex-none z-20 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 shadow-xs">
          <div className="flex flex-col lg:flex-row lg:items-center lg:flex-nowrap justify-between gap-2.5">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 max-w-xl min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={hubSearchInputRef}
                  type="text"
                  value={hubSearch}
                  onFocus={() => setHubHasNavigated(false)}
                  onChange={(e) => {
                    setHubSearch(e.target.value);
                    setHubHasNavigated(false);
                  }}
                  placeholder={t('movementHub.searchPlaceholder')}
                  className="w-full h-8 bg-background border border-border rounded-lg pl-8 pr-10 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {hubSearch ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => {
                        setHubSearch('');
                        hubSearchInputRef.current?.focus();
                      }}
                      title={t('groupWb.clearSearch')}
                      className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted-foreground bg-muted border border-border rounded">
                      /
                    </kbd>
                  )}
                </div>
              </div>

              <div className="relative shrink-0">
                <Filter className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={hubSectionFilter}
                  onChange={(e) => setHubSectionFilter(e.target.value as 'all' | MovementSectionId)}
                  aria-label={t('movementHub.allSections')}
                  className="h-8 bg-background border border-border rounded-lg pl-8 pr-7 text-xs font-medium text-foreground outline-none focus:border-primary appearance-none cursor-pointer"
                >
                  <option value="all">{t('movementHub.allSections')}</option>
                  {hubSections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.title}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3 h-3 text-muted-foreground absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0" ref={hubMenuRef}>
              <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-muted-foreground mr-1">
                <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] text-foreground">
                  ↑↓
                </kbd>
                <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] text-foreground">
                  Enter
                </kbd>
              </div>

              {/* Export */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setHubOpenMenu((p) => (p === 'export' ? null : 'export'))}
                  className="h-8 px-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  aria-expanded={hubOpenMenu === 'export'}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{t('wb.exportMenu')}</span>
                  <ChevronDown className="w-3 h-3 opacity-75" />
                </button>

                {hubOpenMenu === 'export' && (
                  <div className="absolute right-0 mt-1.5 w-56 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        setHubOpenMenu(null);
                        executePrint(buildHubPrintDoc());
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <span>{t('wb.print')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHubOpenMenu(null);
                        handleHubEmail();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <span>{t('wb.emailReport')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHubOpenMenu(null);
                        handleHubDownloadPDF();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <span>{t('wb.printPdf')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHubOpenMenu(null);
                        handleHubExportExcel();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{t('wb.exportExcel')}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Configure */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setHubOpenMenu((p) => (p === 'configure' ? null : 'configure'))}
                  className={cn(
                    'h-8 px-2.5 rounded-lg border transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap',
                    stripeView
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                      : 'border-border bg-card text-foreground hover:bg-muted'
                  )}
                  aria-expanded={hubOpenMenu === 'configure'}
                >
                  <SlidersHorizontal
                    className={cn(
                      'w-3.5 h-3.5',
                      stripeView ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
                    )}
                  />
                  <span>{t('wb.configureMenu')}</span>
                  <ChevronDown className="w-3 h-3 opacity-75" />
                </button>

                {hubOpenMenu === 'configure' && (
                  <div className="absolute right-0 mt-1.5 w-60 bg-card border border-border rounded-xl shadow-lg p-3 z-50 space-y-3">
                    <button
                      type="button"
                      onClick={toggleStripeView}
                      className="w-full flex items-center justify-between gap-2 text-xs text-foreground hover:bg-muted px-2 py-1.5 rounded-lg cursor-pointer transition-colors"
                    >
                      <span className="font-medium">{t('wb.stripeView')}</span>
                      <span
                        className={cn(
                          'w-4 h-4 rounded border flex items-center justify-center transition-colors',
                          stripeView
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-border bg-background'
                        )}
                      >
                        {stripeView && <Check className="w-3 h-3" />}
                      </span>
                    </button>

                    {settings.enableUserSortViewPref && (
                      <div className="space-y-1 border-t border-border/70 pt-2.5">
                        <span className="text-[11px] font-medium text-muted-foreground block">
                          {t('wb.sortOrder')}
                        </span>
                        <select
                          value={sortBy}
                          onChange={(e) => settings.updateUserSettings({ reportsSortBy: e.target.value })}
                          className="w-full h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground outline-none cursor-pointer"
                        >
                          <option value="default">{t('reportsWb.sortDefault')}</option>
                          <option value="az">{t('reportsWb.sortAZ')}</option>
                          <option value="za">{t('reportsWb.sortZA')}</option>
                          <option value="code_az">{t('reportsWb.sortCodeAZ')}</option>
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setHubOpenMenu((p) => (p === 'actions' ? null : 'actions'))}
                  className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  aria-expanded={hubOpenMenu === 'actions'}
                >
                  <span>{t('wb.actionsMenu')}</span>
                  <ChevronDown className="w-3 h-3 text-muted-foreground" />
                </button>

                {hubOpenMenu === 'actions' && (
                  <div className="absolute right-0 mt-1.5 w-48 bg-card border border-border rounded-xl shadow-lg py-1.5 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        setHubOpenMenu(null);
                        setHubSearch('');
                        setHubSectionFilter('all');
                        hubSearchInputRef.current?.focus();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-foreground hover:bg-muted flex items-center gap-2.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <span>{t('wb.resetFilters')}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Full-Viewport Table & Mobile List */}
        <div className="flex-1 min-h-0 p-3 sm:p-4 lg:p-5 flex flex-col overflow-hidden">
          {flatHubRows.length > 0 ? (
            <>
              {/* Desktop Workbench Table */}
              <div className="hidden md:flex flex-1 min-h-0 flex-col bg-card border border-border rounded-xl overflow-hidden shadow-xs">
                <div className="flex-1 min-h-0 overflow-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-muted border-b border-border sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-center w-12 align-middle">
                          #
                        </th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[260px] align-middle">
                          {t('groupWb.col.section')}
                        </th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground min-w-[280px] align-middle">
                          {t('groupWb.col.description')}
                        </th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-64 align-middle">
                          {t('groupWb.col.route')}
                        </th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right w-24 align-middle">
                          {t('groupWb.col.action')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {filteredHubSections.map((section) => (
                        <React.Fragment key={section.id}>
                          <tr className="bg-muted/60 border-y border-border/80">
                            <td
                              colSpan={5}
                              className="px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-foreground align-middle"
                            >
                              <span className={cn('mr-2', section.accent)}>●</span>
                              {section.title}
                            </td>
                          </tr>
                          {section.entries.map((entry) => {
                            const rowIdx = flatIndexTracker++;
                            const Icon = entry.icon;
                            const isSelected = hubHasNavigated && hubSelectedIndex === rowIdx;
                            const titleText = t(entry.titleKey);
                            const descText = t(entry.descKey);

                            return (
                              <tr
                                key={entry.key}
                                ref={(el) => {
                                  hubDesktopRowRefs.current[rowIdx] = el;
                                }}
                                onClick={() => {
                                  setHubSelectedIndex(rowIdx);
                                  navigate(entry.path);
                                }}
                                onMouseEnter={() => setHubSelectedIndex(rowIdx)}
                                className={cn(
                                  'cursor-pointer transition-colors',
                                  isSelected
                                    ? 'bg-primary/10 hover:bg-primary/15'
                                    : stripeView && rowIdx % 2 !== 0
                                    ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                    : 'hover:bg-muted/40'
                                )}
                              >
                                <td className="px-3 py-2.5 text-center text-xs font-medium text-muted-foreground tabular-nums align-middle">
                                  {rowIdx + 1}
                                </td>
                                <td className="px-3 py-2.5 align-middle">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-7 h-7 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0">
                                      <Icon className={cn('w-3.5 h-3.5', section.accent)} />
                                    </div>
                                    <span className="text-xs sm:text-sm font-semibold text-foreground truncate">
                                      {titleText}
                                    </span>
                                  </div>
                                </td>
                                <td
                                  className="px-3 py-2.5 text-xs text-muted-foreground align-middle"
                                  title={descText}
                                >
                                  <span className="line-clamp-1">{descText}</span>
                                </td>
                                <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground align-middle whitespace-nowrap">
                                  {entry.path}
                                </td>
                                <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap">
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                                    {t('groupWb.open')}
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Compact List */}
              <div className="md:hidden flex-1 min-h-0 overflow-y-auto bg-card border border-border rounded-xl divide-y divide-border">
                {(() => {
                  let mobileIdxTracker = 0;
                  return filteredHubSections.map((section) => (
                    <div key={section.id} className="divide-y divide-border/70">
                      <div className="px-3.5 py-2 bg-muted/60 text-[11px] font-bold uppercase tracking-wider text-foreground">
                        <span className={cn('mr-1.5', section.accent)}>●</span>
                        {section.title}
                      </div>
                      {section.entries.map((entry) => {
                        const mIdx = mobileIdxTracker++;
                        const Icon = entry.icon;
                        const isSelected = hubHasNavigated && hubSelectedIndex === mIdx;
                        return (
                          <button
                            key={entry.key}
                            ref={(el) => {
                              hubMobileRowRefs.current[mIdx] = el;
                            }}
                            type="button"
                            onClick={() => {
                              setHubSelectedIndex(mIdx);
                              navigate(entry.path);
                            }}
                            className={cn(
                              'w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors cursor-pointer',
                              isSelected
                                ? 'bg-primary/10'
                                : stripeView && mIdx % 2 !== 0
                                ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]'
                                : 'hover:bg-muted/40'
                            )}
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0 mt-0.5">
                                <Icon className={cn('w-4 h-4', section.accent)} />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-foreground truncate">
                                  {t(entry.titleKey)}
                                </div>
                                <div className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                                  {t(entry.descKey)}
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  ));
                })()}
              </div>
            </>
          ) : (
            <div className="bg-card border border-border rounded-xl py-12 px-4 text-center space-y-2.5">
              <Activity className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
              <p className="text-sm font-semibold text-foreground">
                {t('movementHub.emptyTitle', { query: hubSearch })}
              </p>
              <p className="text-xs text-muted-foreground">{t('movementHub.emptyHint')}</p>
              {(hubSearch || hubSectionFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setHubSearch('');
                    setHubSectionFilter('all');
                    hubSearchInputRef.current?.focus();
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/15 transition-colors cursor-pointer"
                >
                  {t('groupWb.clearSearch')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2) Workbench Detailed Report View (/reports/movement?mode=...)
  if (isWorkbenchMode && activeMode) {
    return (
      <MovementAnalysisWorkbench
        family={activeFamily}
        reportTitle={activeModeTitle}
        loading={loading}
        dateFormat={settings.dateFormat}
        selectorOptions={selectorOptions}
        selectedIds={selectedEntityIds}
        multiSelect={activeFamily === 'group' || activeFamily === 'stock_category'}
        onChangeSelectedIds={(next) => {
          setSelectedEntityIds(next);
          setSelectedCategoryItemDrill(null);
          setSelectedPartyDrill(null);
          setExpandedIds(new Set());
        }}
        startDate={dateRange.from}
        endDate={dateRange.to}
        onStartDateChange={(val) => setDateRange((p) => ({ ...p, from: val }))}
        onEndDateChange={(val) => setDateRange((p) => ({ ...p, to: val }))}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        matrixRows={activeMatrixRows}
        expandedIds={expandedIds}
        onToggleExpand={(id) =>
          setExpandedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          })
        }
        onOpenMatrixRow={handleOpenMatrixRow}
        inwardParties={inwardParties}
        outwardParties={outwardParties}
        selectedItemDrill={selectedCategoryItemDrill}
        onSelectItemDrill={(next) => {
          setSelectedCategoryItemDrill(next);
          setSelectedPartyDrill(null);
          setSearchTerm('');
        }}
        selectedPartyDrill={selectedPartyDrill}
        onSelectPartyDrill={setSelectedPartyDrill}
        onConfirmOpenVoucher={(voucherId, mode) => {
          if (!voucherId) return;
          navigate(mode === 'edit' ? `/vouchers/edit/${voucherId}` : `/vouchers/view/${voucherId}`);
        }}
        config={reportConfig}
        onSaveConfig={handleSaveConfig}
        onBackToHub={() => navigate('/reports/movement')}
        onRefresh={() => fetchData(true)}
        onResetFilters={() => {
          setSelectedCategory('');
          setSelectedEntityIds([]);
          setSearchTerm('');
          setSelectedCategoryItemDrill(null);
          setSelectedPartyDrill(null);
          setExpandedIds(new Set());
          setDateRange({ from: defaultFrom(), to: defaultTo() });
          if (urlCategoryId || urlStockGroupId || urlLedgerGroupId || urlLedgerId || urlItemId) {
            setSearchParams({ mode: activeMode }, { replace: true });
          }
        }}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
      />
    );
  }

  // 3) Classic / Modern / Grid View (100% intact)
  if (loading) {
    return <SkeletonLoader type="table" />;
  }

  const totalOpenQty = filteredItems.reduce((sum, i) => sum + i.openingQty, 0);
  const totalInQty = filteredItems.reduce((sum, i) => sum + i.inwardQty, 0);
  const totalInVal = filteredItems.reduce((sum, i) => sum + i.inwardValue, 0);
  const totalOutQty = filteredItems.reduce((sum, i) => sum + i.outwardQty, 0);
  const totalOutVal = filteredItems.reduce((sum, i) => sum + i.outwardValue, 0);
  const totalCloseQty = filteredItems.reduce((sum, i) => sum + i.closingQty, 0);

  return (
    <div className="h-full flex flex-col overflow-hidden bg-background">
      <div className="p-6 pb-4 shrink-0">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate(-1)} className="p-2 hover:bg-muted rounded-full transition-colors cursor-pointer">
              <ArrowLeft className="w-6 h-6 text-foreground" />
            </button>
            <div>
              <h1 className="text-3xl font-bold text-foreground">{t('invWb.movementTitle')}</h1>
              <p className="text-muted-foreground">{t('invWb.movementSubtitle')}</p>
            </div>
          </div>
          <div className="flex flex-col md:flex-row items-center gap-2">
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none z-10" />
              <DateInput
                value={dateRange.from}
                onChange={(val) => setDateRange((prev) => ({ ...prev, from: val }))}
                fieldSize="semi-compact"
                hideCalendarIcon
                className="w-[140px] shrink-0"
                inputClassName="pl-10 pr-3 py-2 bg-card border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/20 h-9"
              />
            </div>
            <span className="text-muted-foreground font-bold uppercase text-[9px]">{t('common.to')}</span>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none z-10" />
              <DateInput
                value={dateRange.to}
                onChange={(val) => setDateRange((prev) => ({ ...prev, to: val }))}
                fieldSize="semi-compact"
                hideCalendarIcon
                className="w-[140px] shrink-0"
                inputClassName="pl-10 pr-3 py-2 bg-card border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/20 h-9"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-4 items-end mb-2">
          <div className="relative max-w-md flex-1">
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
              className="pl-10 pr-4 py-2 bg-card text-foreground border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 w-full"
            />
          </div>
          <div className="relative min-w-[200px]">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="pl-10 pr-4 py-2 bg-card text-foreground border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 w-full text-sm appearance-none"
            >
              <option value="">{t('wb.allCategories')}</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden p-6 pt-0">
        <div className="bg-card rounded-xl border border-border shadow-sm h-full flex flex-col min-h-0 overflow-hidden">
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-20 bg-muted shadow-sm border-b border-border">
                <tr className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground bg-muted">
                  <th rowSpan={2} className="px-6 py-4 border-r border-border align-middle">
                    {t('item.name')}
                  </th>
                  <th rowSpan={2} className="px-6 py-4 border-r border-border text-right align-middle">
                    {t('invWb.openingQty')}
                  </th>
                  <th colSpan={3} className="px-6 py-2 text-center bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-b border-border align-middle">
                    {t('invWb.inwardSection')}
                  </th>
                  <th colSpan={3} className="px-6 py-2 text-center bg-rose-500/10 text-rose-700 dark:text-rose-300 border-b border-border align-middle">
                    {t('invWb.outwardSection')}
                  </th>
                  <th rowSpan={2} className="px-6 py-4 border-l border-border bg-primary/10 text-primary text-right align-middle">
                    {t('invWb.closingQty')}
                  </th>
                </tr>
                <tr className="bg-muted text-[10px] uppercase font-bold tracking-widest text-muted-foreground">
                  <th className="px-6 py-3 text-right align-middle">{t('stockItem.qty')}</th>
                  <th className="px-6 py-3 text-right align-middle">{t('invWb.avgRate')}</th>
                  <th className="px-6 py-3 text-right border-r border-border align-middle">{t('stockItem.val')}</th>
                  <th className="px-6 py-3 text-right align-middle">{t('stockItem.qty')}</th>
                  <th className="px-6 py-3 text-right align-middle">{t('invWb.avgRate')}</th>
                  <th className="px-6 py-3 text-right align-middle">{t('stockItem.val')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {filteredItems.length > 0 ? (
                  filteredItems.map((item, idx) => (
                    <tr
                      key={item.id || idx}
                      className={cn('hover:bg-muted/40 transition-colors capitalize cursor-pointer', activeIndex === idx && 'bg-primary/5')}
                      onClick={() => navigate('/reports/stock-item', { state: { itemId: item.id } })}
                    >
                      <td className="px-6 py-4 font-medium text-foreground border-r border-border/40 italic align-middle">
                        {highlightText(item.name, searchTerm)}
                      </td>
                      <td className="px-6 py-4 text-right border-r border-border/40 font-bold text-muted-foreground align-middle">
                        {formatQuantity(item.openingQty, item.unitName)} {item.unitName}
                      </td>
                      <td className="px-6 py-4 text-right text-emerald-600 dark:text-emerald-400 font-medium align-middle">
                        {formatQuantity(item.inwardQty, item.unitName)} {item.unitName}
                      </td>
                      <td className="px-6 py-4 text-right text-muted-foreground align-middle">
                        {formatCurrency(item.effectiveRateIn)}
                      </td>
                      <td className="px-6 py-4 text-right text-emerald-700 dark:text-emerald-300 font-bold border-r border-border/40 align-middle">
                        {formatCurrency(item.inwardValue)}
                      </td>
                      <td className="px-6 py-4 text-right text-rose-600 dark:text-rose-400 font-medium align-middle">
                        {formatQuantity(item.outwardQty, item.unitName)} {item.unitName}
                      </td>
                      <td className="px-6 py-4 text-right text-muted-foreground align-middle">
                        {formatCurrency(item.effectiveRateOut)}
                      </td>
                      <td className="px-6 py-4 text-right text-rose-700 dark:text-rose-300 font-bold border-r border-border/40 align-middle">
                        {formatCurrency(item.outwardValue)}
                      </td>
                      <td className="px-6 py-4 text-right text-primary font-bold border-l border-border/40 bg-primary/5 align-middle">
                        {formatQuantity(item.closingQty, item.unitName)} {item.unitName}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={9} className="px-6 py-12 text-center text-muted-foreground italic align-middle">
                      {t('invWb.noMovementPeriod')}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="bg-muted font-bold border-t-2 border-border sticky bottom-0 z-20 shadow-[0_-1px_2px_rgba(0,0,0,0.05)]">
                <tr className="text-[10px] uppercase font-bold tracking-widest text-foreground">
                  <td className="px-6 py-4 border-r border-border font-mono align-middle">{t('common.grandTotal')}</td>
                  <td className="px-6 py-4 text-right border-r border-border align-middle">{formatQuantity(totalOpenQty)}</td>
                  <td className="px-6 py-4 text-right text-emerald-600 dark:text-emerald-400 align-middle">{formatQuantity(totalInQty)}</td>
                  <td className="px-6 py-4 align-middle" />
                  <td className="px-6 py-4 text-right text-emerald-600 dark:text-emerald-400 border-r border-border align-middle">
                    {formatCurrency(totalInVal)}
                  </td>
                  <td className="px-6 py-4 text-right text-rose-600 dark:text-rose-400 align-middle">{formatQuantity(totalOutQty)}</td>
                  <td className="px-6 py-4 align-middle" />
                  <td className="px-6 py-4 text-right text-rose-600 dark:text-rose-400 border-r border-border text-sm align-middle">
                    {formatCurrency(totalOutVal)}
                  </td>
                  <td className="px-6 py-4 text-right text-primary bg-primary/5 text-sm align-middle">{formatQuantity(totalCloseQty)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
