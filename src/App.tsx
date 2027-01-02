import React from 'react';
import { soundService } from './services/soundService';
import { HashRouter as Router, Routes, Route, Link, useLocation, Navigate } from 'react-router-dom';
import { useSettings, SIDEBAR_BG_OPTIONS, SIDEBAR_TEXT_OPTIONS } from './contexts/SettingsContext';
import { useTheme, Theme } from './contexts/ThemeContext';
import { LATEST_VERSION } from './data/releaseNotes';
import { resolveUserAvatar } from './utils/avatarPresets';
import {
  NOTIFICATIONS_CHANGED_EVENT,
  filterVisibleNotifications,
  getUnreadNotifications,
} from './utils/notificationUtils';
import * as LucideIcons from 'lucide-react';
import { 
  LayoutDashboard, 
  BookOpen, 
  Settings as SettingsIcon, 
  Database,
  ChevronRight,
  LogOut,
  Package,
  Plus,
  Menu,
  X,
  Building2,
  Award,
  Search,
  AlertCircle,
  BarChart3,
  ChevronsUpDown,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Check,
  Loader2,
  Keyboard
} from 'lucide-react';
import { Dashboard } from './components/Dashboard';
import { VoucherEntry } from './components/VoucherEntry';
import { Notes } from './components/Notes';
import { LedgerCreation } from './components/LedgerCreation';
import { ItemCreation } from './components/ItemCreation';
import { ItemMaster } from './components/ItemMaster';
import { Daybook } from './components/Daybook';
import { StockSummary } from './components/StockSummary';
import { LocationStockReport } from './components/LocationStockReport';
import { StockItemReport } from './components/StockItemReport';
import { BalanceSheet } from './components/BalanceSheet';
import { ProfitAndLoss } from './components/ProfitAndLoss';
import { LedgerStatement } from './components/LedgerStatement';
import { DuePaymentAlerts } from './components/DuePaymentAlerts';
import { AuditTrail } from './components/AuditTrail';
import { ChartOfAccounts } from './components/ChartOfAccounts';
import { getCoaMasterDef } from './components/accounts/coaMasters';
import { Settings } from './components/Settings';
import { GoToSearch } from './components/GoToSearch';
import { TrialBalance } from './components/TrialBalance';
import { RatioAnalysis } from './components/RatioAnalysis';
import { FinancialInsights } from './components/FinancialInsights';
import { BusinessIntelligence } from './components/BusinessIntelligence'; import { LimitDecisionBanner } from './components/subscription/LimitDecisionBanner';
import { GodownMaster } from './components/GodownMaster';
import { EmployeeMaster } from './components/EmployeeMaster';
import { PayrollManagement } from './components/PayrollManagement';
import { PayrollReports } from './components/PayrollReports';
import { UserManagement } from './components/UserManagement';
import { CompanyManagement } from './components/CompanyManagement';
import { SalespersonReport } from './components/SalespersonReport';
import { OrderManagement } from './components/OrderManagement';
import OrderEntry from './components/OrderEntry';
import { MachineManagement } from './components/MachineManagement';
import OrderReports from './components/OrderReports';
import FounderPanel from './components/FounderPanel';
import FounderDocsDesk from './components/FounderDocsDesk';
import SubscriptionRequired from './components/SubscriptionRequired';
import { SubscriptionPage } from './components/SubscriptionPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import FacebookProfileMenu from './components/FacebookProfileMenu';
import QuotaDashboardModal from './components/QuotaDashboardModal';
import NotificationPage from './components/NotificationPage';
import SearchPage from './components/SearchPage';
import HelpPage from './components/HelpPage';
import UserProfile from './components/UserProfile';
import { AlterMaster } from './components/AlterMaster';
import { ReportsMenu } from './components/ReportsMenu';
import { GlobalSearch } from './components/GlobalSearch';
import { NegativeReports } from './components/NegativeReports';
import { CashFlow } from './components/CashFlow';
import { FundsFlow } from './components/FundsFlow';
import { Statistics } from './components/Statistics';
import { AgeingAnalysis } from './components/AgeingAnalysis';
import { StockQuery } from './components/StockQuery';
import { MovementAnalysis } from './components/MovementAnalysis';
import { RegisterReport } from './components/RegisterReport';
import { GroupSummary } from './components/GroupSummary';
import { GroupVoucher } from './components/GroupVoucher';
import { CashBankBooks } from './components/CashBankBooks';
import { UnitMaster } from './components/UnitMaster';
import { InventoryOverview } from './components/InventoryOverview';
import { StockGroupSummary } from './components/StockGroupSummary';
import { StockCategorySummary } from './components/StockCategorySummary';
import { InventoryBooks } from './components/InventoryBooks';
import { AccountBooks } from './components/AccountBooks';
import MaintenancePage from './components/MaintenancePage';
import QuotaExceededModal from './components/QuotaExceededModal';
import { GroupDashboard } from './components/GroupDashboard';
import { VoucherDetail } from './components/VoucherDetail';
import { PageHelp } from './components/PageHelp';
import TaxManagement from './pages/TaxManagement';
import CRM from './pages/CRM';
import PurchaseManagement from './pages/PurchaseManagement';
import InventoryAdvanced from './pages/InventoryAdvanced';
import DataCenter from './pages/DataCenter';
import AIInsights from './pages/AIInsights';
import SystemGuideFloatingButton from './components/SystemGuideFloatingButton';
import { WhatsNewModal } from './components/WhatsNewModal';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { ReleaseNotes } from './components/ReleaseNotes';
import { cn } from './lib/utils';
import { resolveCompanyLegalIdentity, DEFAULT_APP_BRANDING } from './constants/appIdentity';
import { useAuth } from './contexts/AuthContext';
import { LanguageProvider, useLanguage } from './contexts/LanguageContext';
import { Login, Register } from './components/Auth';
import { useNavigate } from 'react-router-dom';
import { NAV_ITEMS, PAGE_TITLES, DASHBOARD_ITEM } from './constants/navigation';
import { FeatureGuard } from './components/FeatureGuard';
import { erpService, deduplicateMenuConfig } from './services/erpService';
import { MenuConfig } from './types';
import { useSubscription } from './hooks/useSubscription';
import { SkeletonLoader } from './components/SkeletonLoader';
import { SidebarWorkbench } from './components/sidebar/SidebarWorkbench';
import { focusFirstInContainer, isVisibleFocusableElement } from './components/voucher/types';
import {
  LoaderIcon,
  LOADER_BLUR_CLASSES,
  LOADER_OVERLAY_CLASSES,
  LOADER_PANEL_CLASSES,
  LOADER_SUBLABEL_CLASSES,
  LOADER_TEXT_CLASSES,
  LoaderBlurStyle,
  LoaderThemeStyle
} from './contexts/LoaderContext';

import { Home } from './pages/landing/Home';
import { Features } from './pages/landing/Features';
import { About } from './pages/landing/About';
import { Contact } from './pages/landing/Contact';
import { Pricing } from './pages/landing/Pricing';
import { PrivacyPolicy } from './pages/landing/PrivacyPolicy';
import { TermsOfService } from './pages/landing/TermsOfService';
import { DataSecurity } from './pages/landing/DataSecurity';
import { UserGuide } from './pages/landing/UserGuide';
import { RefundPolicy } from './pages/landing/RefundPolicy';
import { SystemStatus } from './pages/landing/SystemStatus';

const getColorfulItemStyle = (to: string, active: boolean) => {
  const isDashboard = to === '/dashboard';
  const isMasters = to.includes('/item') || to.includes('/accounts') || to.includes('/godown');
  const isVoucher = to.includes('/voucher') || to.includes('/invoice') || to.includes('/sales') || to.includes('/purchase');
  const isBook = to.includes('/daybook') || to.includes('/trail') || to.includes('/ledger');
  const isReport = to.includes('/balance') || to.includes('/profit') || to.includes('/ratio') || to.includes('/reports');
  const isProduction = to.includes('/manufacturing') || to.includes('/machine') || to.includes('/production');
  const isAdv = to.includes('/tax') || to.includes('/crm') || to.includes('/supply');
  
  if (active) {
    if (isDashboard) return { bg: "bg-sky-500/10 text-sky-400 border-sky-500", icon: "text-sky-500", dot: "bg-sky-400" };
    if (isMasters) return { bg: "bg-pink-500/10 text-pink-400 border-pink-500", icon: "text-pink-500", dot: "bg-pink-400" };
    if (isVoucher) return { bg: "bg-emerald-500/10 text-emerald-400 border-emerald-500", icon: "text-emerald-500", dot: "bg-emerald-400" };
    if (isBook) return { bg: "bg-amber-500/10 text-amber-400 border-amber-500", icon: "text-amber-500", dot: "bg-amber-400" };
    if (isReport) return { bg: "bg-teal-500/10 text-teal-400 border-teal-500", icon: "text-teal-500", dot: "bg-teal-400" };
    if (isProduction) return { bg: "bg-orange-500/10 text-orange-400 border-orange-500", icon: "text-orange-500", dot: "bg-orange-400" };
    if (isAdv) return { bg: "bg-indigo-500/10 text-indigo-400 border-indigo-500", icon: "text-indigo-500", dot: "bg-indigo-400" };
    
    return { bg: "bg-blue-500/10 text-blue-400 border-blue-500", icon: "text-blue-500", dot: "bg-blue-400" };
  } else {
    if (isDashboard) return { bg: "hover:bg-sky-500/5 text-slate-400 hover:text-sky-400 border-transparent", icon: "text-sky-500/70 group-hover:text-sky-500", dot: "bg-sky-400/50" };
    if (isMasters) return { bg: "hover:bg-pink-500/5 text-slate-400 hover:text-pink-400 border-transparent", icon: "text-pink-500/70 group-hover:text-pink-500", dot: "bg-pink-400/50" };
    if (isVoucher) return { bg: "hover:bg-emerald-500/5 text-slate-400 hover:text-emerald-400 border-transparent", icon: "text-emerald-500/70 group-hover:text-emerald-500", dot: "bg-emerald-400/50" };
    if (isBook) return { bg: "hover:bg-amber-500/5 text-slate-400 hover:text-amber-400 border-transparent", icon: "text-amber-500/70 group-hover:text-amber-500", dot: "bg-amber-400/50" };
    if (isReport) return { bg: "hover:bg-teal-500/5 text-slate-400 hover:text-teal-400 border-transparent", icon: "text-teal-500/70 group-hover:text-teal-500", dot: "bg-teal-400/50" };
    if (isProduction) return { bg: "hover:bg-orange-500/5 text-slate-400 hover:text-orange-400 border-transparent", icon: "text-orange-500/70 group-hover:text-orange-500", dot: "bg-orange-400/50" };
    if (isAdv) return { bg: "hover:bg-indigo-500/5 text-slate-400 hover:text-indigo-400 border-transparent", icon: "text-indigo-500/70 group-hover:text-indigo-500", dot: "bg-indigo-400/50" };
    
    return { bg: "hover:bg-blue-500/5 text-slate-400 hover:text-blue-400 border-transparent", icon: "text-blue-500/70 group-hover:text-blue-500", dot: "bg-blue-400/50" };
  }
};

const isSidebarReallyDark = (sidebarBgColor: string | undefined, currentTheme: string) => {
  if (sidebarBgColor && sidebarBgColor !== 'default') {
    const bgOpt = SIDEBAR_BG_OPTIONS.find(o => o.id === sidebarBgColor);
    return bgOpt ? bgOpt.isDark : true;
  }
  return currentTheme !== 'classic' && currentTheme !== 'light';
};

const getTextColorOpt = (opt: any, isDark: boolean) => {
  if (!opt) return null;
  if (isDark) {
    return {
      textClass: opt.textClass,
      activeClass: opt.activeClass,
      mutedClass: opt.mutedClass
    };
  } else {
    return {
      textClass: opt.lightTextClass || opt.textClass || 'text-stone-600 hover:text-stone-900',
      activeClass: opt.lightActiveClass || opt.activeClass || 'text-stone-950 bg-stone-100 border-stone-800',
      mutedClass: opt.lightMutedClass || opt.mutedClass || 'text-stone-500'
    };
  }
};

const SidebarItem = ({ to, icon: Icon, label, active, indent }: any) => {
  const { theme } = useTheme();
  const { menuBarStyle, sidebarBgColor, sidebarTextColor } = useSettings();
  const isDark = isSidebarReallyDark(sidebarBgColor, theme);
  const isColorful = menuBarStyle === 'colorful';
  const colorful = isColorful ? getColorfulItemStyle(to, active) : null;
  const baseCustomTextOpt = sidebarTextColor && sidebarTextColor !== 'default'
    ? SIDEBAR_TEXT_OPTIONS.find(o => o.id === sidebarTextColor)
    : null;
  const customTextOpt = getTextColorOpt(baseCustomTextOpt, isDark);

  return (
    <Link
      to={to}
      className={cn(
        "flex items-center justify-between px-4 py-2.5 transition-colors duration-150 group border-l-2 border-transparent",
        isColorful 
          ? colorful.bg 
          : customTextOpt
            ? active
              ? `${customTextOpt.activeClass}`
              : `${customTextOpt.textClass} hover:bg-black/5 hover:dark:bg-white/5`
            : active 
              ? "bg-primary/10 text-primary border-primary" 
              : "text-gray-500 hover:bg-card hover:text-foreground"
      )}
    >
      <div className={cn("flex items-center gap-3", indent && "ml-4")}>
        <Icon className={cn(
          "w-3.5 h-3.5 transition-colors duration-200", 
          isColorful 
            ? colorful.icon 
            : customTextOpt
              ? active ? "text-inherit" : "opacity-75 group-hover:opacity-100"
              : active ? "text-primary" : "text-gray-600 group-hover:text-gray-400"
        )} />
        <span className={cn(
          "text-[10px] font-mono uppercase tracking-widest transition-colors duration-200",
          isColorful ? "font-semibold tracking-wider font-sans normal-case" : "",
          isColorful && active && "font-black"
        )}>{label}</span>
      </div>
      {active && (
        <div className={cn(
          "w-1.5 h-1.5 rounded-full shadow-sm", 
          isColorful 
            ? colorful.dot 
            : customTextOpt
              ? "bg-current"
              : "bg-primary"
        )} />
      )}
    </Link>
  );
};

const SidebarGroup = ({ title, children, isOpen, onToggle, to }: { title: string, children: React.ReactNode, isOpen: boolean, onToggle: () => void, to?: string }) => {
  const { theme } = useTheme();
  const { menuBarStyle, sidebarBgColor, sidebarTextColor } = useSettings();
  const isDark = isSidebarReallyDark(sidebarBgColor, theme);
  const isColorful = menuBarStyle === 'colorful';
  const baseCustomTextOpt = sidebarTextColor && sidebarTextColor !== 'default'
    ? SIDEBAR_TEXT_OPTIONS.find(o => o.id === sidebarTextColor)
    : null;
  const customTextOpt = getTextColorOpt(baseCustomTextOpt, isDark);

  const buttonBgClass = customTextOpt 
    ? isOpen 
      ? isDark ? "bg-white/5" : "bg-black/5" 
      : isDark ? "hover:bg-white/5" : "hover:bg-black/5"
    : isOpen 
      ? "bg-primary/5" 
      : "hover:bg-card";

  return (
    <div className="mb-2">
      <div className="flex items-center group transition-colors select-none">
        {to ? (
          <Link 
            to={to}
            className={cn(
              "flex-1 px-4 py-3 flex items-center justify-between transition-colors",
              buttonBgClass
            )}
          >
            <div className="flex items-center gap-2">
              <div className={cn(
                "h-[1.5px] w-3 transition-all", 
                isOpen 
                  ? isColorful 
                    ? "bg-indigo-500" 
                    : customTextOpt 
                      ? "bg-current" 
                      : "bg-primary" 
                  : "bg-border/40"
              )} />
              <p className={cn(
                "text-[9px] uppercase tracking-[0.2em] font-extrabold whitespace-nowrap transition-colors",
                isOpen 
                  ? isColorful 
                    ? "text-indigo-400" 
                    : customTextOpt 
                      ? "text-inherit" 
                      : "text-primary" 
                  : customTextOpt 
                    ? customTextOpt.mutedClass || "opacity-75"
                    : "text-gray-500 group-hover:text-gray-300"
              )}>{title}</p>
            </div>
          </Link>
        ) : (
          <button 
            onClick={onToggle}
            className={cn(
              "flex-1 px-4 py-3 flex items-center justify-between transition-colors",
              buttonBgClass
            )}
          >
            <div className="flex items-center gap-2">
              <div className={cn(
                "h-[1.5px] w-3 transition-all", 
                isOpen 
                  ? isColorful 
                    ? "bg-indigo-500" 
                    : customTextOpt 
                      ? "bg-current" 
                      : "bg-primary" 
                  : "bg-border/40"
              )} />
              <p className={cn(
                "text-[9px] uppercase tracking-[0.2em] font-extrabold whitespace-nowrap transition-colors",
                isOpen 
                  ? isColorful 
                    ? "text-indigo-400" 
                    : customTextOpt 
                      ? "text-inherit" 
                      : "text-primary" 
                  : customTextOpt 
                    ? customTextOpt.mutedClass || "opacity-75"
                    : "text-gray-500 group-hover:text-gray-300"
              )}>{title}</p>
            </div>
          </button>
        )}
        <button 
          onClick={onToggle}
          className={cn(
            "px-3 py-3 transition-colors",
            buttonBgClass
          )}
        >
          <ChevronRight className={cn(
            "w-3 h-3 transition-transform duration-300",
            isOpen 
              ? isColorful 
                ? "rotate-90 text-indigo-400" 
                : customTextOpt 
                  ? "rotate-90 text-inherit" 
                  : "rotate-90 text-primary" 
              : customTextOpt 
                ? "opacity-60" 
                : "text-gray-500 group-hover:text-gray-300"
          )} />
        </button>
      </div>
      <div className={cn(
        "overflow-hidden transition-all duration-300 ease-in-out",
        isOpen ? "max-h-[800px] opacity-100" : "max-h-0 opacity-0"
      )}>
        <div className="py-1 space-y-0.5">
          {children}
        </div>
      </div>
    </div>
  );
};


function Layout({ children, onOpenSearch }: { children: React.ReactNode, onOpenSearch: () => void }) {
  const location = useLocation();
  const [coaSubviewTitle, setCoaSubviewTitle] = React.useState<string | null>(null);
  const { theme, setTheme } = useTheme();
  const { language, t } = useLanguage();
  const { user, company, logout, isAdmin, isSuperAdmin, hasPermission } = useAuth();
  const searchIconColor = company?.search_config?.iconColor;
  const { isFeatureEnabled } = useSubscription();
  const { 
    companyName, 
    companyLogo,
    logoBgColor,
    slogan, 
    features = [], 
    menuBarStyle: rawMenuBarStyle = 'workbench', 
    layoutWidth = 'constrained', 
    sidebarDefaultExpanded = true,
    mobileBottomNavItems = [],
    uiStyle: rawUiStyle = 'UI/UX 1',
    reportsPageUiStyle: rawReportsPageUiStyle = 'workbench',
    glassBackground: rawGlassBackground = 'aurora',
    colourSystemMode: rawColourSystemMode = 'tallyflow_enterprise',
    appVersion = LATEST_VERSION,
    statusOnlineText = 'Status: Online',
    showGoToShortcut = true,
    showTopbarSearch = true,
    showTopbarNotifications = true,
    showTopbarInstructions = true,
    showScrollingBar = false,
    subscriptionPlans = [],
    sidebarBgColor = 'default',
    sidebarTextColor = 'default',
    appIdentity
  } = useSettings();

  // Safety normalization: silently coerce any legacy/unknown persisted value to the locked baseline
  const menuBarStyle = (rawMenuBarStyle === 'workbench' ? rawMenuBarStyle : 'workbench') as typeof rawMenuBarStyle;
  const uiStyle = (rawUiStyle === 'UI/UX 1' ? rawUiStyle : 'UI/UX 1') as typeof rawUiStyle;
  const reportsPageUiStyle = (rawReportsPageUiStyle === 'workbench' ? rawReportsPageUiStyle : 'workbench') as typeof rawReportsPageUiStyle;
  const glassBackground = (rawGlassBackground === 'aurora' ? rawGlassBackground : 'aurora') as typeof rawGlassBackground;
  const colourSystemMode = (rawColourSystemMode === 'tallyflow_enterprise' ? rawColourSystemMode : 'tallyflow_enterprise') as typeof rawColourSystemMode;

  const companyIdentity = resolveCompanyLegalIdentity(
    { companyName, companyLogo, companyAddress: (company as any)?.address },
    company
  );
  const safeCompanyName = companyIdentity.companyName || '';
  const safeCompanyLogo = companyIdentity.companyLogo || '';
  const companyMonogram = (safeCompanyName || 'C').charAt(0).toUpperCase();
  const activePlan = subscriptionPlans.find(p => p.id === company?.planId);

  React.useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-colour-system', colourSystemMode);
    root.setAttribute('data-ui-style', uiStyle);
    root.setAttribute('data-glass-bg', glassBackground);
    root.setAttribute('data-reports-style', reportsPageUiStyle);
    return () => {
      root.removeAttribute('data-colour-system');
      root.removeAttribute('data-ui-style');
      root.removeAttribute('data-glass-bg');
      root.removeAttribute('data-reports-style');
    };
  }, [colourSystemMode, uiStyle, glassBackground, reportsPageUiStyle]);

  const navigate = useNavigate();

  const [dynamicMenu, setDynamicMenu] = React.useState<MenuConfig | null>(() => {
    try {
      return erpService.getCachedMenuConfig();
    } catch (e) {
      return null;
    }
  });

  const [menuLoading, setMenuLoading] = React.useState(() => {
    try {
      return !erpService.getCachedMenuConfig();
    } catch (e) {
      return true;
    }
  });

  React.useEffect(() => {
    const unsubscribe = erpService.subscribeToMenuConfig((config) => {
      if (config) {
        setDynamicMenu(config);
        setMenuLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);

  const getIcon = React.useCallback((name: string) => {
    const Icon = (LucideIcons as any)[name];
    return Icon || LucideIcons.Package;
  }, []);

  const menuGroups = React.useMemo(() => {
    let finalGroups = [];
    
    if (!dynamicMenu) {
      finalGroups = NAV_ITEMS;
    } else {
      const cleanedMenu = deduplicateMenuConfig(dynamicMenu);
      finalGroups = cleanedMenu ? cleanedMenu.groups : [];
    }

    // Merges groups with the same group name to avoid duplicate sections and resolve React key warnings
    const mergedGroupsMap = new Map<string, any>();
    finalGroups.forEach(g => {
      const existing = mergedGroupsMap.get(g.group);
      if (existing) {
        const existingItemIds = new Set(existing.items.map((i: any) => i.id || i.to));
        g.items.forEach((item: any) => {
          const key = item.id || item.to;
          if (!existingItemIds.has(key)) {
            existing.items.push(item);
            existingItemIds.add(key);
          }
        });
      } else {
        mergedGroupsMap.set(g.group, { ...g, items: [...g.items] });
      }
    });
    finalGroups = Array.from(mergedGroupsMap.values());

    return finalGroups
      .filter(group => !group.hidden)
      .map((group) => ({
      ...group,
      items: group.items.map((item) => ({
        ...item,
        icon: typeof item.icon === 'string' ? getIcon(item.icon) : item.icon
      }))
    }));
  }, [dynamicMenu, getIcon]);

  React.useEffect(() => {
    setCoaSubviewTitle(null);
  }, [location.pathname, location.search]);

  React.useEffect(() => {
    const handleCoaSubview = (e: Event) => {
      const detail = (e as CustomEvent<string | null>).detail;
      setCoaSubviewTitle(detail || null);
    };
    window.addEventListener('coa_active_subview', handleCoaSubview);
    return () => window.removeEventListener('coa_active_subview', handleCoaSubview);
  }, []);

  const getPageTitle = (): string => {
    // 1. Chart of Accounts & active master sub-view / alteration modal
    if (location.pathname === '/accounts') {
      if (coaSubviewTitle) {
        return coaSubviewTitle;
      }
      const masterParam = new URLSearchParams(location.search).get('master');
      const coaDef = getCoaMasterDef(masterParam);
      if (coaDef) {
        return t(coaDef.listTitleKey);
      }
      return t('coa.listOfMasters');
    }

    if (location.pathname === '/accounts/ledgers/create') {
      return t('nav.createLedger');
    }

    if (location.pathname.startsWith('/accounts/ledgers/edit/')) {
      return t('ledger.edit');
    }

    if (location.pathname.startsWith('/inventory/items/edit/')) {
      return t('item.edit');
    }

    if (location.pathname === '/reports/ledger-statement') {
      return t('nav.ledgerStatement');
    }

    // 1a. Exact match for reports page Create / Alter
    if (location.pathname === '/reports') {
      return t('nav.reports') || 'Reports';
    }

    // 1b. Exact match for alter page
    if (location.pathname === '/alter') {
      return t('nav.createAlter') || 'Create / Alter';
    }

    // 1c. Match for voucher details route
    if (location.pathname.startsWith('/vouchers/view/')) {
      return 'Voucher Details';
    }

    // 2. Exact match for search page
    if (location.pathname === '/search') {
      return 'Search';
    }

    // 3. Exact match for instructions page
    if (location.pathname === '/instructions') {
      return 'System Guide';
    }

    // 4. Exact match for notifications page
    if (location.pathname === '/notifications') {
      return 'Notifications';
    }

    // 5. Direct match in PAGE_TITLES
    if (PAGE_TITLES[location.pathname]) {
      const key = PAGE_TITLES[location.pathname];
      return key.startsWith('nav.') ? t(key) : key;
    }

    // 6. Dynamic group route: /group/:groupId
    if (location.pathname.startsWith('/group/')) {
      const gId = location.pathname.slice(7); // "/group/" has length 7
      const foundGroup = menuGroups.find(g => g.id === gId);
      if (foundGroup) {
        return foundGroup.groupKey && t(foundGroup.groupKey) !== foundGroup.groupKey 
          ? t(foundGroup.groupKey) 
          : foundGroup.group;
      }
    }

    // 7. Edit routes
    if (location.pathname.includes('/edit/')) {
      return t('nav.editRecord') || 'Edit Record';
    }

    // 8. Try scanning for matching navigate route inside NAV_ITEMS or menuGroups
    for (const group of menuGroups) {
      if (group.id === 'group-' + location.pathname.split('/').filter(Boolean).pop()) {
        return group.groupKey && t(group.groupKey) !== group.groupKey ? t(group.groupKey) : group.group;
      }
      for (const item of group.items) {
        if (item.to === location.pathname || item.to === '/' + location.pathname.split('/').filter(Boolean).join('/')) {
          return item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label;
        }
      }
    }

    // 9. General nested reports or secondary routes mapping
    const segments = location.pathname.split('/').filter(Boolean);
    if (segments.length > 0) {
      const subRouteMap: Record<string, string> = {
        'cash-bank': 'Cash/Bank Books',
        'stock-item': 'Stock Item Report',
        'location': 'Location Stock Report',
        'stock-group-summary': 'Stock Group Summary',
        'stock-category-summary': 'Stock Category Summary',
        'stock-transfer-register': 'Stock Transfer Register',
        'physical-stock-register': 'Physical Stock Register',
        'contra-register': 'Contra Register',
        'payment-register': 'Payment Register',
        'receipt-register': 'Receipt Register',
        'sales-register': 'Sales Register',
        'purchase-register': 'Purchase Register',
        'journal-register': 'Journal Register',
        'pay-slip': 'Pay Slip',
        'pay-sheet': 'Pay Sheet',
        'attendance-sheet': 'Attendance Sheet',
        'payment-advice': 'Payment Advice',
        'payroll-statement': 'Payroll Statement',
        'payroll-register': 'Payroll Register',
        'attendance-register': 'Attendance Register',
        'employee-profile': 'Employee Profile',
        'employee-head-count': 'Employee Head Count',
        'cash-flow': 'Cash Flow',
        'funds-flow': 'Funds Flow',
        'ageing-analysis': 'Ageing Analysis',
        'movement': 'Movement Analysis',
        'stock-query': 'Stock Query',
        'group-summary': 'Group Summary',
        'group-voucher': 'Group Voucher',
        'statistics': 'Statistics',
        'notifications': 'Notifications',
      };
      
      const lastSegment = segments[segments.length - 1];
      if (subRouteMap[lastSegment]) {
        return subRouteMap[lastSegment];
      }

      // Fallback: Capitalize and space separate
      const readable = lastSegment
        .split('-')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
      return readable;
    }

    return 'Dashboard';
  };

  const currentPageTitle = getPageTitle();

  // Quota Exceeded & Cache Fallback Check
  const [quotaExceededFlag, setQuotaExceededFlag] = React.useState<boolean>(() => {
    return localStorage.getItem('company_quota_exceeded') === 'true' || erpService.isQuotaCooldownActive();
  });
  const [isCacheFallbackMode, setIsCacheFallbackMode] = React.useState<boolean>(() => {
    return erpService.isCacheFallbackActive();
  });

  const effectiveQuotaLimit = company?.quotaLimit !== undefined ? Number(company.quotaLimit) : 10000;
  const isUnlimited = effectiveQuotaLimit === -1;
  const isUserQuotaExceeded = Boolean(
    !isSuperAdmin && user?.quotaLimit !== undefined && user.quotaLimit !== -1 && (user?.quotaUsed || 0) >= user.quotaLimit
  );
  const isQuotaExceeded = Boolean(
    !isSuperAdmin && !isUnlimited && (
      (company && company.quotaUsed !== undefined && company.quotaUsed >= effectiveQuotaLimit) ||
      isUserQuotaExceeded ||
      quotaExceededFlag ||
      localStorage.getItem('company_quota_exceeded') === 'true' ||
      erpService.isQuotaCooldownActive()
    )
  );

  const openQuotaModalOncePerSession = React.useCallback((companyId?: string) => {
    const key = `quota_modal_auto_shown_${companyId || 'global'}`;
    try {
      if (sessionStorage.getItem(key) === 'true') return;
      sessionStorage.setItem(key, 'true');
    } catch {}
    setIsQuotaModalOpen(true);
  }, []);

  const clearQuotaModalSessionFlag = React.useCallback((companyId?: string) => {
    try {
      sessionStorage.removeItem(`quota_modal_auto_shown_${companyId || 'global'}`);
      sessionStorage.removeItem('quota_modal_auto_shown_global');
    } catch {}
  }, []);

  React.useEffect(() => {
    if (isUnlimited) {
      if (localStorage.getItem('company_quota_exceeded') === 'true') {
        localStorage.removeItem('company_quota_exceeded');
        setQuotaExceededFlag(false);
        setIsQuotaModalOpen(false);
        clearQuotaModalSessionFlag(company?.id);
      }
      return;
    }
    if (company && company.quotaUsed !== undefined) {
      if (company.quotaUsed < effectiveQuotaLimit) {
        if (!erpService.isQuotaCooldownActive() && localStorage.getItem('company_quota_exceeded') === 'true') {
          localStorage.removeItem('company_quota_exceeded');
          setQuotaExceededFlag(false);
          setIsQuotaModalOpen(false);
          clearQuotaModalSessionFlag(company?.id);
        }
      } else if (!isSuperAdmin) {
        localStorage.setItem('company_quota_exceeded', 'true');
        setQuotaExceededFlag(true);
        openQuotaModalOncePerSession(company?.id);
      }
    }
  }, [company?.id, company?.quotaUsed, company?.quotaLimit, isSuperAdmin, effectiveQuotaLimit, isUnlimited, openQuotaModalOncePerSession, clearQuotaModalSessionFlag]);

  React.useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'company_quota_exceeded') {
        setQuotaExceededFlag(e.newValue === 'true');
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const isInventoryEnabled = features.find(f => f.id === 'inv')?.enabled ?? true;
  const [expandedGroups, setExpandedGroups] = React.useState<Set<string>>(new Set());
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = React.useState(false);
  const [isProfileDropdownOpen, setIsProfileDropdownOpen] = React.useState(false);
  const [unreadNotificationCount, setUnreadNotificationCount] = React.useState(0);
  const [draftNotificationCount, setDraftNotificationCount] = React.useState(0);
  const [isQuotaDashboardOpen, setIsQuotaDashboardOpen] = React.useState(false);
  const [isQuotaModalOpen, setIsQuotaModalOpen] = React.useState(false);
  const [isOffline, setIsOffline] = React.useState(!navigator.onLine);

  React.useEffect(() => {
    // If any legacy component triggers open_github_version_release, route to current version release notes modal
    const handleOpenGithubRelease = () => {
      window.dispatchEvent(new CustomEvent('open_whats_new'));
    };
    window.addEventListener('open_github_version_release', handleOpenGithubRelease);
    return () => {
      window.removeEventListener('open_github_version_release', handleOpenGithubRelease);
    };
  }, []);

  const cacheFallbackTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    const clearFallbackTimer = () => {
      if (cacheFallbackTimerRef.current) {
        clearTimeout(cacheFallbackTimerRef.current);
        cacheFallbackTimerRef.current = null;
      }
    };

    const scheduleFallbackAutoClear = () => {
      clearFallbackTimer();
      if (!erpService.isQuotaCooldownActive() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        cacheFallbackTimerRef.current = setTimeout(() => {
          if (!erpService.isQuotaCooldownActive() && !erpService.isQuotaExceeded(company?.id)) {
            setIsCacheFallbackMode(false);
          }
        }, 10000);
      }
    };

    const handleQuotaExceededAttempt = () => {
      if (isSuperAdmin) return;
      setQuotaExceededFlag(true);
      setIsCacheFallbackMode(true);
      clearFallbackTimer();
      openQuotaModalOncePerSession(company?.id);
    };
    const handleCooldownStarted = () => {
      setIsCacheFallbackMode(true);
      clearFallbackTimer();
      if (!isSuperAdmin) {
        setQuotaExceededFlag(true);
        openQuotaModalOncePerSession(company?.id);
      }
    };
    const handleCooldownCleared = () => {
      clearFallbackTimer();
      setIsCacheFallbackMode(false);
      setQuotaExceededFlag(localStorage.getItem('company_quota_exceeded') === 'true');
      clearQuotaModalSessionFlag(company?.id);
    };
    const handleQuotaResetSuccess = () => {
      clearFallbackTimer();
      setIsCacheFallbackMode(false);
      setQuotaExceededFlag(false);
      setIsQuotaModalOpen(false);
      clearQuotaModalSessionFlag(company?.id);
    };
    const handleCacheFallback = () => {
      setIsCacheFallbackMode(true);
      scheduleFallbackAutoClear();
    };
    window.addEventListener('erp_quota_exceeded_attempt', handleQuotaExceededAttempt);
    window.addEventListener('erp_quota_cooldown_started', handleCooldownStarted);
    window.addEventListener('erp_quota_cooldown_cleared', handleCooldownCleared);
    window.addEventListener('company_quota_reset_success', handleQuotaResetSuccess);
    window.addEventListener('erp_cache_fallback_used', handleCacheFallback);
    return () => {
      clearFallbackTimer();
      window.removeEventListener('erp_quota_exceeded_attempt', handleQuotaExceededAttempt);
      window.removeEventListener('erp_quota_cooldown_started', handleCooldownStarted);
      window.removeEventListener('erp_quota_cooldown_cleared', handleCooldownCleared);
      window.removeEventListener('company_quota_reset_success', handleQuotaResetSuccess);
      window.removeEventListener('erp_cache_fallback_used', handleCacheFallback);
    };
  }, [isSuperAdmin, company?.id, openQuotaModalOncePerSession, clearQuotaModalSessionFlag]);

  React.useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      if (!erpService.isQuotaCooldownActive() && !erpService.isQuotaExceeded(company?.id)) {
        setIsCacheFallbackMode(false);
      }
    };
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [company?.id]);

  React.useEffect(() => {
    if (!user) {
      setUnreadNotificationCount(0);
      setDraftNotificationCount(0);
      return;
    }
    const companyId = user.companyId || '';
    const applyNotificationsList = (list: any[]) => {
      const visible = filterVisibleNotifications(list, isSuperAdmin);
      setUnreadNotificationCount(getUnreadNotifications(visible, user.uid).length);
      setDraftNotificationCount(
        isSuperAdmin ? visible.filter(n => n.status === 'draft').length : 0
      );
    };
    const fetchUnreadCount = async () => {
      try {
        const snap = erpService.getCachedNotificationsSnapshot(user.uid, companyId, isSuperAdmin);
        if (snap.data !== null) {
          applyNotificationsList(snap.data);
          if (!snap.isStale) {
            return;
          }
        }
        const list = await erpService.getNotifications(
          user.uid,
          companyId,
          isSuperAdmin,
          false
        );
        applyNotificationsList(list);
      } catch (err) {
        console.error('Error fetching unread count in App layout:', err);
      }
    };
    fetchUnreadCount();
    const handleNotificationsChanged = () => {
      fetchUnreadCount();
    };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, handleNotificationsChanged);
    // Refresh every 10 minutes to preserve free read quota (zero extra onSnapshot listeners)
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (erpService.isQuotaCooldownActive()) return;
      fetchUnreadCount();
    }, 600000);
    return () => {
      clearInterval(interval);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, handleNotificationsChanged);
    };
  }, [user?.uid, user?.companyId, isSuperAdmin]);

  React.useEffect(() => {
    if (!import.meta.env.DEV || !user) return;
    console.debug('[TopbarBadge]', {
      showTopbarNotifications,
      unreadNotificationCount,
      draftNotificationCount,
      menuBarStyle,
      companyId: user.companyId || '',
      isSuperAdmin,
    });
  }, [showTopbarNotifications, unreadNotificationCount, draftNotificationCount, menuBarStyle, user?.companyId, isSuperAdmin]);

  const refreshUnreadNotificationCount = React.useCallback(async () => {
    if (!user) return;
    const companyId = user.companyId || '';
    try {
      const snap = erpService.getCachedNotificationsSnapshot(user.uid, companyId, isSuperAdmin);
      if (snap.data !== null) {
        const visibleSnap = filterVisibleNotifications(snap.data, isSuperAdmin);
        setUnreadNotificationCount(getUnreadNotifications(visibleSnap, user.uid).length);
        setDraftNotificationCount(
          isSuperAdmin ? visibleSnap.filter(n => n.status === 'draft').length : 0
        );
        if (!snap.isStale) {
          return;
        }
      }
      const list = await erpService.getNotifications(
        user.uid,
        companyId,
        isSuperAdmin,
        false
      );
      const visible = filterVisibleNotifications(list, isSuperAdmin);
      setUnreadNotificationCount(getUnreadNotifications(visible, user.uid).length);
      setDraftNotificationCount(
        isSuperAdmin ? visible.filter(n => n.status === 'draft').length : 0
      );
    } catch (err) {
      console.error('Error refreshing unread count:', err);
    }
  }, [user?.uid, user?.companyId, isSuperAdmin]);

  const [activeRibbonTab, setActiveRibbonTab] = React.useState('Dashboard');
  const [hoveredMacGroup, setHoveredMacGroup] = React.useState<string | null>(null);
  const [isWinStartOpen, setIsWinStartOpen] = React.useState(false);
  const [winSearchQuery, setWinSearchQuery] = React.useState('');
  const macMenuTimeoutRef = React.useRef<NodeJS.Timeout | null>(null);

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const dropdownRef = React.useRef<HTMLDivElement>(null);
  const orgDropdownRef = React.useRef<HTMLDivElement>(null);
  const [userCompanies, setUserCompanies] = React.useState<any[]>([]);
  const [isOrgDropdownOpen, setIsOrgDropdownOpen] = React.useState(false);
  const [isSwitchingOrg, setIsSwitchingOrg] = React.useState(false);

  const userCompaniesFetchedUidRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!user?.uid) {
      userCompaniesFetchedUidRef.current = null;
      return;
    }
    if (userCompaniesFetchedUidRef.current === user.uid) return;
    userCompaniesFetchedUidRef.current = user.uid;
    const fetchCompanies = async () => {
      try {
        const list = await erpService.getUserCompanies(user.uid);
        setUserCompanies(list);
      } catch (err) {
        userCompaniesFetchedUidRef.current = null;
        console.error('Error fetching user companies:', err);
      }
    };
    fetchCompanies();
  }, [user?.uid]);

  React.useEffect(() => {
    const handleClickOutsideOrg = (event: MouseEvent) => {
      if (orgDropdownRef.current && !orgDropdownRef.current.contains(event.target as Node)) {
        setIsOrgDropdownOpen(false);
      }
    };
    if (isOrgDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutsideOrg);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutsideOrg);
    };
  }, [isOrgDropdownOpen]);

  const handleSwitchCompany = async (targetCompanyId: string) => {
    if (!user?.uid || targetCompanyId === user.companyId) {
      setIsOrgDropdownOpen(false);
      return;
    }
    setIsSwitchingOrg(true);
    try {
      await erpService.switchCompany(user.uid, targetCompanyId);
      setIsOrgDropdownOpen(false);
    } catch (err) {
      console.error('Error switching company:', err);
    } finally {
      setIsSwitchingOrg(false);
    }
  };
  
  // Sync body.erp-modal-open for all open dialog/modal overlays across the app (including legacy modals)
  React.useEffect(() => {
    const syncModalState = () => {
      const enterpriseOpen = !!document.querySelector('[data-enterprise-modal="true"]');
      let legacyOpen = false;
      const fixedOverlays = document.querySelectorAll('.fixed.inset-0:not([data-modal-ignore="true"])');
      for (let i = 0; i < fixedOverlays.length; i++) {
        const el = fixedOverlays[i] as HTMLElement;
        const cls = typeof el.className === 'string' ? el.className : '';
        const hasModalBackdrop =
          cls.includes('backdrop-blur') ||
          cls.includes('bg-black/') ||
          cls.includes('bg-slate-9') ||
          cls.includes('bg-background/') ||
          el.getAttribute('role') === 'dialog';
        if (!hasModalBackdrop) continue;
        const style = window.getComputedStyle(el);
        if (style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0') {
          legacyOpen = true;
          break;
        }
      }
      const hasModal = enterpriseOpen || legacyOpen;
      document.body.classList.toggle('erp-modal-open', hasModal);
    };

    syncModalState();
    const observer = new MutationObserver(syncModalState);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'data-enterprise-modal', 'data-modal-ignore'],
    });

    return () => {
      observer.disconnect();
      document.body.classList.remove('erp-modal-open');
    };
  }, []);

  const hasNavigatedPathRef = React.useRef(false);

  const transferFocusToActivePage = React.useCallback((forceTransfer = false) => {
    const timers: number[] = [];
    let cancelled = false;
    let rafId = 0;

    const isModalActive = () =>
      document.body.classList.contains('erp-modal-open') ||
      Boolean(document.querySelector('[role="dialog"], [data-enterprise-modal="true"]'));

    const attemptFocus = (allowContainerFallback: boolean) => {
      if (cancelled || isModalActive()) return true;
      const container = scrollRef.current;
      if (!container) return false;

      const activeEl =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;

      // Preserve focus if the newly mounted page already focused an inner control (e.g., SearchWorkbench autoFocus)
      if (
        activeEl &&
        activeEl !== container &&
        container.contains(activeEl) &&
        isVisibleFocusableElement(activeEl)
      ) {
        return true;
      }

      if (
        !forceTransfer &&
        activeEl &&
        activeEl !== document.body &&
        activeEl !== container &&
        !activeEl.closest('.app-sidebar') &&
        !container.contains(activeEl)
      ) {
        return true;
      }

      if (focusFirstInContainer(container)) {
        return true;
      }

      if (allowContainerFallback) {
        container.focus({ preventScroll: true });
      }
      return false;
    };

    rafId = window.requestAnimationFrame(() => {
      if (attemptFocus(true)) return;
      timers.push(
        window.setTimeout(() => {
          if (attemptFocus(false)) return;
          timers.push(window.setTimeout(() => attemptFocus(true), 140));
        }, 60)
      );
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  React.useEffect(() => {
    let cleanupTransfer: (() => void) | undefined;
    const handleTransferEvent = () => {
      cleanupTransfer?.();
      cleanupTransfer = transferFocusToActivePage(true);
    };
    window.addEventListener('erp_transfer_page_focus', handleTransferEvent);
    return () => {
      cleanupTransfer?.();
      window.removeEventListener('erp_transfer_page_focus', handleTransferEvent);
    };
  }, [transferFocusToActivePage]);

  // Close sidebar, scroll to top, and move focus into the active page on navigation
  React.useEffect(() => {
    setIsSidebarOpen(false);
    setIsProfileDropdownOpen(false);
    if (scrollRef.current) {
      scrollRef.current.scrollTo(0, 0);
    }
    soundService.play('navigation');

    if (!hasNavigatedPathRef.current) {
      hasNavigatedPathRef.current = true;
      if (!document.activeElement?.closest('.app-sidebar')) {
        return;
      }
    }
    return transferFocusToActivePage(false);
  }, [location.pathname, transferFocusToActivePage]);

  // Handle click outside for profile dropdown
  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsProfileDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    
    const handleGlobalShortcut = (e: KeyboardEvent) => {
      // ALT SHORTCUTS FOR FAST ACTION NAVIGATION
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === 'd') {
          e.preventDefault();
          navigate('/dashboard');
        } else if (key === 'v') {
          e.preventDefault();
          navigate('/vouchers/new');
        } else if (key === 'l') {
          e.preventDefault();
          navigate('/accounts/ledgers/new');
        } else if (key === 'i') {
          e.preventDefault();
          navigate('/inventory/items');
        } else if (key === 's') {
          e.preventDefault();
          navigate('/settings');
        } else if (key === 'b') {
          e.preventDefault();
          navigate('/business-intelligence');
        } else if (key === 'r') {
          e.preventDefault();
          navigate('/reports/daybook');
        } else if (key === 'n') {
          e.preventDefault();
          navigate('/notes');
        } else if (key === 'h') {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('open_keyboard_shortcuts'));
        } else if (key === 'm') {
          e.preventDefault();
          setIsSidebarCollapsed(prev => !prev);
        }
      }

      // '?' key opens Keyboard Shortcuts Cheatsheet (when outside input/textarea)
      if (e.key === '?' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        if (document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('open_keyboard_shortcuts'));
        }
      }

      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        onOpenSearch();
      } else if (e.key === '/') {
        // Only trigger if not already typing in an input/textarea
        if (document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
          e.preventDefault();
          onOpenSearch();
        }
      }
    };
    document.addEventListener('keydown', handleGlobalShortcut);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener('keydown', handleGlobalShortcut);
    };
  }, [navigate, onOpenSearch]);

  // Initialize expandedGroups based on sidebarDefaultExpanded
  React.useEffect(() => {
    if (sidebarDefaultExpanded) {
      setExpandedGroups(new Set(menuGroups.map(item => item.group)));
    } else {
      setExpandedGroups(new Set());
    }
  }, [sidebarDefaultExpanded, menuGroups]);

  // Auto-expand group based on current path
  React.useEffect(() => {
    let groupToExpand: string | null = null;
    if (location.pathname.startsWith('/accounts') || location.pathname.startsWith('/inventory')) {
      groupToExpand = 'Masters';
    } else if (location.pathname.startsWith('/vouchers')) {
      groupToExpand = 'Transactions';
    } else if (location.pathname.startsWith('/payroll')) {
      groupToExpand = 'Payroll';
    } else if (location.pathname.startsWith('/reports')) {
      groupToExpand = 'Reports';
    } else if (location.pathname === '/notes' || location.pathname === '/settings') {
      groupToExpand = 'Utilities';
    }

    if (groupToExpand) {
      setExpandedGroups(prev => {
        if (prev.has(groupToExpand!)) return prev;
        const next = new Set(prev);
        next.add(groupToExpand!);
        return next;
      });
    }
  }, [location.pathname]);

  const toggleGroup = (group: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(group)) {
        next.delete(group);
      } else {
        next.add(group);
      }
      return next;
    });
  };

  const renderClassicSidebar = () => {
    const isColorful = menuBarStyle === 'colorful';
    const customBgOpt = sidebarBgColor && sidebarBgColor !== 'default'
      ? SIDEBAR_BG_OPTIONS.find(o => o.id === sidebarBgColor)
      : null;
    const customTextOpt = sidebarTextColor && sidebarTextColor !== 'default'
      ? SIDEBAR_TEXT_OPTIONS.find(o => o.id === sidebarTextColor)
      : null;

    return (
      <aside className={cn(
        "app-sidebar fixed inset-y-0 left-0 z-50 flex flex-col transition-transform duration-300",
        customBgOpt
          ? customBgOpt.className
          : isColorful 
            ? "bg-slate-900 border-r border-[#1e1b4b]/40 text-slate-100 shadow-[4px_0_24px_rgba(8,10,30,0.3)]" 
            : "bg-background border-r border-border text-foreground",
        customTextOpt && !customBgOpt ? "text-foreground" : "",
        menuBarStyle === 'classic' || menuBarStyle === 'colorful' ? "lg:relative lg:translate-x-0" : "lg:fixed lg:z-[60]",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full",
        "w-64"
      )}>
        <div className={cn(
          "h-14 flex-none px-4 border-b flex items-center justify-between shrink-0",
          customBgOpt ? "border-border/10" : isColorful ? "border-[#1e1b4b]/40" : "border-border"
        )}>
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-8 h-8 rounded-sm flex-shrink-0 flex items-center justify-center overflow-hidden">
              {safeCompanyLogo ? (
                <img src={safeCompanyLogo} alt="Logo" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
              ) : (
                <div className={cn("w-full h-full flex items-center justify-center", customBgOpt ? "bg-white/10" : isColorful ? "bg-indigo-600" : "bg-foreground")}>
                  <span className={cn("font-bold text-base", customBgOpt ? "text-inherit" : isColorful ? "text-white" : "text-background")}>{companyMonogram}</span>
                </div>
              )}
            </div>
            <div className="transition-opacity duration-300 relative group/logo min-w-0">
              <h1 className={cn(
                "text-xs sm:text-[13px] font-bold tracking-tight truncate max-w-[130px] leading-tight", 
                customBgOpt ? (customBgOpt.isDark ? "text-slate-100" : "text-stone-900") : isColorful ? "text-slate-100" : "text-foreground"
              )}>{safeCompanyName || 'Organization'}</h1>
              <div className="flex items-center gap-2 mt-0.5">
                <p className={cn(
                  "text-[10px] uppercase tracking-wider truncate max-w-[110px] leading-tight", 
                  customBgOpt ? (customBgOpt.isDark ? "text-slate-400" : "text-stone-500") : isColorful ? "text-slate-400" : "text-gray-500"
                )}>{slogan}</p>
                {activePlan && (
                  <span className={cn(
                    "text-[7.5px] font-bold uppercase tracking-tighter px-1 py-0.2 rounded shrink-0",
                    customBgOpt ? "text-highlight bg-white/10" : isColorful ? "text-highlight bg-highlight/10 border border-highlight/20" : "text-primary bg-primary/5"
                  )}>
                    {activePlan.name}
                  </span>
                )}
              </div>
              {isAdmin && (
                <Link 
                  to="/settings/company" 
                  className={cn(
                    "absolute -right-6 top-1/2 -translate-y-1/2 opacity-0 group-hover/logo:opacity-100 transition-opacity p-1 rounded",
                    customBgOpt ? "hover:bg-white/10" : isColorful ? "hover:bg-slate-800" : "hover:bg-foreground/5"
                  )}
                  title="Edit Company Logo & Info"
                >
                  <SettingsIcon className={cn("w-3 h-3", customBgOpt ? "text-inherit" : isColorful ? "text-slate-400" : "text-gray-400")} />
                </Link>
              )}
            </div>
          </div>
          <button 
            onClick={() => setIsSidebarOpen(false)}
            className={cn("p-1 rounded lg:hidden", customBgOpt ? "hover:bg-white/10" : isColorful ? "hover:bg-slate-800" : "hover:bg-foreground/5")}
          >
            <X className={cn("w-5 h-5", customBgOpt ? "text-inherit" : isColorful ? "text-slate-400" : "text-gray-500")} />
          </button>
        </div>

        <nav className="flex-1 py-2 overflow-y-auto no-scrollbar overflow-x-hidden">
          {menuLoading ? (
            <div className="px-4 py-3 space-y-6">
              {/* Dashboard item skeleton */}
              <div className="flex items-center gap-3 py-2 px-2">
                <div className="h-5 w-5 bg-muted/25 rounded-md erp-skeleton-item"></div>
                <div className="h-4 bg-muted/20 rounded-md w-28 erp-skeleton-item"></div>
              </div>
              
              {/* Group 1 */}
              <div className="space-y-3">
                <div className="h-3 bg-muted/20 rounded-md w-16 px-2 mb-1"></div>
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 py-1.5 px-3">
                    <div className="h-4 w-4 bg-muted/10 rounded"></div>
                    <div className="h-3.5 bg-muted/10 rounded-md w-24"></div>
                  </div>
                ))}
              </div>

              {/* Group 2 */}
              <div className="space-y-3">
                <div className="h-3 bg-muted/20 rounded-md w-20 px-2 mb-1"></div>
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 py-1.5 px-3">
                    <div className="h-4 w-4 bg-muted/10 rounded"></div>
                    <div className="h-3.5 bg-muted/10 rounded-md w-32"></div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="px-3 mb-2 space-y-1">
                  <SidebarItem 
                    to={DASHBOARD_ITEM.to} 
                    icon={DASHBOARD_ITEM.icon} 
                    label={isSidebarCollapsed ? "" : (DASHBOARD_ITEM.labelKey && t(DASHBOARD_ITEM.labelKey) !== DASHBOARD_ITEM.labelKey ? t(DASHBOARD_ITEM.labelKey) : DASHBOARD_ITEM.label)} 
                    active={location.pathname === DASHBOARD_ITEM.to} 
                  />
                  <SidebarItem 
                    to="/business-intelligence" 
                    icon={BarChart3} 
                    label={isSidebarCollapsed ? "" : "Business Intelligence"} 
                    active={location.pathname === '/business-intelligence'} 
                  />
                  <SidebarItem 
                    to="/search" 
                    icon={LucideIcons.Search} 
                    label={isSidebarCollapsed ? "" : t('common.search') || "Search"} 
                    active={location.pathname === '/search'} 
                  />
              </div>

              {menuGroups.map((group) => {
                if (group.hidden) return null;
                
                // Check if at least one item in the group is visible to the user
                const visibleItems = group.items.filter((item: any) => {
                  if (item.hidden) return false;
                  if (item.adminOnly && !isAdmin) return false;
                  if (item.superAdminOnly && !isSuperAdmin) return false;
                  if (item.permission && !hasPermission(item.permission)) return false;
                  return true;
                });

                if (visibleItems.length === 0) return null;

                return (
                  <SidebarGroup 
                    key={group.id}
                    title={isSidebarCollapsed ? (group.groupKey && t(group.groupKey) !== group.groupKey ? t(group.groupKey).charAt(0) : group.group.charAt(0)) : (group.groupKey && t(group.groupKey) !== group.groupKey ? t(group.groupKey) : group.group)} 
                    isOpen={expandedGroups.has(group.group)} 
                    onToggle={() => toggleGroup(group.group)}
                    to={group.to}
                  >
                    {visibleItems.map((item: any) => {
                      const isSubscribed = !item.feature || isFeatureEnabled(item.feature);
                      
                      return (
                        <div key={item.id} className={cn(!isSubscribed && "opacity-50 grayscale-[0.5]")}>
                          <SidebarItem 
                            to={item.to} 
                            icon={item.icon} 
                            label={isSidebarCollapsed ? "" : (item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label)} 
                            active={location.pathname === item.to} 
                          />
                        </div>
                      );
                    })}
                  </SidebarGroup>
                );
              })}
            </>
          )}
        </nav>

        <div className={cn(
          "px-3 py-1.5 border-t flex flex-col gap-1", 
          isSidebarCollapsed && "p-2",
          customBgOpt ? "border-border/10 bg-black/10" : isColorful ? "border-slate-800 bg-slate-950/40" : "border-border"
        )}>
          {company && !isSidebarCollapsed && (() => {
            const used = company.quotaUsed || 0;
            const limitVal = company.quotaLimit !== undefined ? Number(company.quotaLimit) : 10000;
            const isUnlimited = limitVal === -1;
            const pct = isUnlimited
              ? 0
              : limitVal <= 0
                ? used > 0
                  ? 100
                  : 0
                : Math.min(100, Math.max(0, Math.round((used / limitVal) * 100)));
            const displayRule = company.quotaDisplayRule || 'exceed_50';
            const shouldShow = isUnlimited ? displayRule === 'always' : (displayRule === 'always' || pct >= 50);

            if (!shouldShow) return null;

            return (
              <div 
                id="interactive-quota-sidebar-trigger"
                onClick={() => setIsQuotaDashboardOpen(true)}
                className="pt-1 pb-1 px-1.5 font-mono space-y-1 bg-white/5 hover:bg-white/10 rounded-lg border border-white/5 cursor-pointer hover:border-white/10 transition-all duration-200 group"
                title="Click to view detailed Database operational metrics"
              >
                <div className="flex items-center justify-between text-[10px] tracking-wider text-slate-300 uppercase p-0 m-0 font-bold group-hover:text-white">
                  <span className="select-none flex items-center gap-1 text-slate-300 whitespace-nowrap">
                    <Database className="w-3 h-3 text-primary" />
                    Usage (Today):
                  </span>
                  <span className={cn(
                    "font-extrabold tabular-nums",
                    pct >= 90 ? "text-rose-400" : 
                    pct >= 75 ? "text-amber-400" : "text-emerald-400"
                  )}>
                    {isUnlimited ? '∞' : `${pct}%`}
                  </span>
                </div>
                <div className="w-full bg-slate-800 h-1 rounded-full overflow-hidden">
                  <div 
                    className={cn(
                      "h-full rounded-full transition-all duration-500",
                      pct >= 90 ? "bg-rose-500" :
                      pct >= 75 ? "bg-amber-500" :
                      "bg-emerald-500"
                    )}
                    style={{ width: `${isUnlimited ? 100 : Math.min(100, pct)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[8px] text-slate-400 p-0 m-0 font-bold tracking-tight tabular-nums">
                  <span className="text-slate-500 group-hover:text-slate-300 transition-colors">Details ↗</span>
                  <span>{used.toLocaleString()} / {isUnlimited ? '∞' : limitVal.toLocaleString()}</span>
                </div>
              </div>
            );
          })()}
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-1.5 rounded-full bg-highlight" />
              <span className={cn(
                "text-[8px] font-mono uppercase tracking-widest", 
                customBgOpt ? (customBgOpt.isDark ? "text-slate-400" : "text-stone-500") : isColorful ? "text-slate-400" : "text-gray-400"
              )}>{statusOnlineText}</span>
            </div>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open_whats_new'))}
              className={cn(
                "text-[8px] font-mono uppercase tracking-widest cursor-pointer hover:underline", 
                customBgOpt ? (customBgOpt.isDark ? "text-slate-400" : "text-stone-500") : isColorful ? "text-slate-400" : "text-gray-400"
              )}
              title={language === 'bn' ? `বর্তমান সংস্করণ ${appVersion}-এর রিলিজ নোট দেখুন` : `View What's New in Version ${appVersion}`}
            >
              {appVersion}
            </button>
          </div>
        </div>
      </aside>
    );
  };

  const renderFirebaseConsoleSidebar = () => {
    const isDarkTheme = theme === 'dark';
    const activeLogoBg = logoBgColor || 'transparent';

    return (
      <aside
        className={cn(
          "app-sidebar fixed inset-y-0 left-0 z-50 flex flex-col transition-all duration-300 ease-in-out font-sans select-none",
          isDarkTheme
            ? "bg-slate-900 border-r border-slate-800 text-slate-300 shadow-2xl"
            : "bg-[#f8f9fa] border-r border-slate-200 text-slate-700 shadow-xl",
          "lg:relative lg:translate-x-0",
          isSidebarOpen ? "translate-x-0" : "-translate-x-full",
          isSidebarCollapsed ? "w-16" : "w-64"
        )}
      >
        {/* Header: Logo & Active Switched Company Branding with Dropdown Switcher */}
        <div className={cn(
          "h-14 flex-none border-b flex items-center justify-between px-3 shrink-0 transition-colors relative",
          isDarkTheme ? "border-slate-800 bg-slate-950/50" : "border-slate-200 bg-white"
        )}>
          <div className="flex items-center gap-2.5 overflow-hidden min-w-0 flex-1">
            {/* Logo Container with Configured Background Color */}
            <div
              onClick={() => isSidebarCollapsed && setIsOrgDropdownOpen(!isOrgDropdownOpen)}
              className={cn(
                "w-9 h-9 rounded-xl flex items-center justify-center overflow-hidden shrink-0 transition-all cursor-pointer group/logo",
                isDarkTheme ? "border border-white/10 shadow-sm" : "border border-slate-200 shadow-xs",
                activeLogoBg === 'transparent' && (isDarkTheme ? "bg-slate-800" : "bg-slate-100")
              )}
              style={{
                backgroundColor: activeLogoBg !== 'transparent' ? activeLogoBg : undefined
              }}
              title={isSidebarCollapsed ? (safeCompanyName || 'Switch Company') : undefined}
            >
              {safeCompanyLogo ? (
                <img
                  src={safeCompanyLogo}
                  alt="Logo"
                  className="w-full h-full object-contain p-1 rounded-lg"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-1.5">
                  <div className="grid grid-cols-2 gap-0.5 w-full h-full">
                    <div className="rounded-[2px] bg-amber-400" />
                    <div className="rounded-[2px] bg-red-400" />
                    <div className="rounded-[2px] bg-sky-400" />
                    <div className="rounded-[2px] bg-emerald-400" />
                  </div>
                </div>
              )}
            </div>

            {/* Active Switched Company Name & Slogan with Switcher Trigger */}
            {!isSidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setIsOrgDropdownOpen(!isOrgDropdownOpen)}
                  className={cn(
                    "w-full text-left flex items-center justify-between rounded-lg p-1 -m-1 transition-all group/sw cursor-pointer",
                    isDarkTheme ? "hover:bg-slate-800/80" : "hover:bg-slate-100/90"
                  )}
                  title="Click to Switch Organization / Branch"
                >
                  <div className="min-w-0 flex-1 pr-1">
                    <div className="flex items-center gap-1.5">
                      <h1 className={cn(
                        "text-xs sm:text-[13px] font-bold tracking-tight truncate leading-tight transition-colors",
                        isDarkTheme ? "text-white group-hover/sw:text-primary" : "text-slate-900 group-hover/sw:text-primary"
                      )}>
                        {safeCompanyName || appIdentity?.appName || DEFAULT_APP_BRANDING.appName}
                      </h1>
                      {activePlan && (
                        <span className={cn(
                          "text-[7.5px] font-extrabold uppercase px-1 py-0.2 rounded shrink-0",
                          isDarkTheme ? "bg-amber-500/20 text-amber-300 border border-amber-500/30" : "bg-amber-100 text-amber-800 border border-amber-300"
                        )}>
                          {activePlan.name}
                        </span>
                      )}
                    </div>
                    <p className={cn(
                      "text-[10px] sm:text-[10.5px] font-medium truncate uppercase tracking-wider leading-tight mt-0.5",
                      isDarkTheme ? "text-slate-400" : "text-slate-500"
                    )}>
                      {(company as any)?.slogan || (company as any)?.address || slogan || 'Enterprise ERP'}
                    </p>
                  </div>
                  <ChevronsUpDown className={cn(
                    "w-3.5 h-3.5 shrink-0 transition-transform duration-200",
                    isDarkTheme ? "text-slate-400 group-hover/sw:text-slate-200" : "text-slate-400 group-hover/sw:text-slate-700",
                    isOrgDropdownOpen && "rotate-180"
                  )} />
                </button>
              </div>
            )}
          </div>

          {/* Close button on mobile */}
          <button
            type="button"
            onClick={() => setIsSidebarOpen(false)}
            className={cn(
              "p-1 rounded-lg lg:hidden shrink-0 transition-colors",
              isDarkTheme ? "text-slate-400 hover:text-white hover:bg-slate-800" : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            )}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Organization / Branch Switcher Popover Menu */}
        {isOrgDropdownOpen && (
          <div
            ref={orgDropdownRef}
            className={cn(
              "absolute z-50 rounded-xl shadow-2xl overflow-hidden backdrop-blur-md animate-in fade-in duration-150 border",
              isDarkTheme ? "bg-slate-900 border-slate-700 text-slate-100" : "bg-white border-slate-200 text-slate-800",
              isSidebarCollapsed ? "left-full ml-2 top-2 w-72" : "top-14 left-2.5 right-2.5"
            )}
          >
            <div className={cn(
              "p-2.5 border-b flex items-center justify-between",
              isDarkTheme ? "border-slate-800 bg-slate-950/70" : "border-slate-100 bg-slate-50"
            )}>
              <div className="flex items-center gap-2">
                <Building2 className="w-3.5 h-3.5 text-primary" />
                <span className={cn("text-[10px] font-bold uppercase tracking-wider", isDarkTheme ? "text-slate-200" : "text-slate-700")}>
                  Select Organization / Branch
                </span>
              </div>
              {isSwitchingOrg && <Loader2 className="w-3 h-3 animate-spin text-primary" />}
            </div>

            <div className="max-h-56 overflow-y-auto p-1.5 space-y-1 custom-scrollbar">
              {userCompanies.length > 0 ? (
                userCompanies.map((c) => {
                  const isCurrent = c.id === company?.id || c.id === user?.companyId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={isSwitchingOrg}
                      onClick={() => handleSwitchCompany(c.id)}
                      className={cn(
                        "w-full p-2 rounded-lg flex items-center justify-between text-left transition-all group cursor-pointer",
                        isCurrent
                          ? isDarkTheme
                            ? "bg-primary/15 text-primary font-semibold ring-1 ring-primary/30"
                            : "bg-primary/10 text-primary font-semibold ring-1 ring-primary/20"
                          : isDarkTheme
                            ? "hover:bg-slate-800/60 text-slate-300 hover:text-white"
                            : "hover:bg-slate-100 text-slate-700 hover:text-slate-900"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className={cn(
                          "w-6 h-6 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0",
                          isCurrent
                            ? "bg-primary text-primary-foreground"
                            : isDarkTheme ? "bg-slate-800 text-slate-400 group-hover:bg-slate-700" : "bg-slate-200 text-slate-600 group-hover:bg-slate-300"
                        )}>
                          {c.name ? c.name.charAt(0).toUpperCase() : 'C'}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate leading-tight">{c.name}</p>
                          <p className={cn("text-[9px] truncate leading-tight", isDarkTheme ? "text-slate-400" : "text-slate-500")}>
                            {c.address || c.email || 'Active'}
                          </p>
                        </div>
                      </div>
                      {isCurrent && <Check className="w-3.5 h-3.5 shrink-0 text-primary" />}
                    </button>
                  );
                })
              ) : (
                <div className={cn("p-3 text-center text-xs", isDarkTheme ? "text-slate-400" : "text-slate-500")}>
                  {safeCompanyName || 'Organization'} (Active)
                </div>
              )}
            </div>

            <div className={cn("p-1.5 border-t", isDarkTheme ? "border-slate-800 bg-slate-950/40" : "border-slate-100 bg-slate-50/80")}>
              <Link
                to="/companies"
                onClick={() => {
                  setIsOrgDropdownOpen(false);
                  if (window.innerWidth < 1024) setIsSidebarOpen(false);
                }}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-medium border transition-colors bg-primary/10 hover:bg-primary/15 text-primary border-primary/20"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Manage Organizations & Branches</span>
              </Link>
            </div>
          </div>
        )}

        {/* Navigation Categories (Accordion / Collapsible) */}
        <nav className="flex-1 py-2 px-2 overflow-y-auto no-scrollbar overflow-x-hidden space-y-1">
          {/* Quick Dashboard & Search Items */}
          <div className="space-y-0.5 mb-1.5">
            {!isSidebarCollapsed ? (
              <>
                <Link
                  to={DASHBOARD_ITEM.to}
                  className={cn(
                    "flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all group",
                    location.pathname === DASHBOARD_ITEM.to
                      ? "bg-primary/10 text-primary font-semibold shadow-xs ring-1 ring-primary/20"
                      : isDarkTheme
                        ? "text-slate-300 hover:text-white hover:bg-slate-800/60"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <LayoutDashboard className={cn(
                      "w-4 h-4 shrink-0 transition-colors",
                      location.pathname === DASHBOARD_ITEM.to
                        ? "text-primary"
                        : isDarkTheme ? "text-slate-400 group-hover:text-slate-200" : "text-slate-500 group-hover:text-slate-700"
                    )} />
                    <span className="truncate">
                      {DASHBOARD_ITEM.labelKey && t(DASHBOARD_ITEM.labelKey) !== DASHBOARD_ITEM.labelKey ? t(DASHBOARD_ITEM.labelKey) : DASHBOARD_ITEM.label}
                    </span>
                  </div>
                  {location.pathname === DASHBOARD_ITEM.to && (
                    <div className="w-1.5 h-1.5 rounded-full shrink-0 bg-primary" />
                  )}
                </Link>

                <Link
                  to="/business-intelligence"
                  className={cn(
                    "flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all group",
                    location.pathname === '/business-intelligence'
                      ? "bg-primary/10 text-primary font-semibold shadow-xs ring-1 ring-primary/20"
                      : isDarkTheme
                        ? "text-slate-300 hover:text-white hover:bg-slate-800/60"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <BarChart3 className={cn(
                      "w-4 h-4 shrink-0 transition-colors",
                      location.pathname === '/business-intelligence'
                        ? "text-primary"
                        : isDarkTheme ? "text-slate-400 group-hover:text-slate-200" : "text-slate-500 group-hover:text-slate-700"
                    )} />
                    <span className="truncate">Business Intelligence</span>
                  </div>
                  {location.pathname === '/business-intelligence' && (
                    <div className="w-1.5 h-1.5 rounded-full shrink-0 bg-primary" />
                  )}
                </Link>

                <Link
                  to="/search"
                  className={cn(
                    "flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all group",
                    location.pathname === '/search'
                      ? "bg-primary/10 text-primary font-semibold shadow-xs ring-1 ring-primary/20"
                      : isDarkTheme
                        ? "text-slate-300 hover:text-white hover:bg-slate-800/60"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Search className={cn(
                      "w-4 h-4 shrink-0 transition-colors",
                      location.pathname === '/search'
                        ? "text-primary"
                        : isDarkTheme ? "text-slate-400 group-hover:text-slate-200" : "text-slate-500 group-hover:text-slate-700"
                    )} />
                    <span className="truncate">{t('common.search') || "Search"}</span>
                  </div>
                  {location.pathname === '/search' && (
                    <div className="w-1.5 h-1.5 rounded-full shrink-0 bg-primary" />
                  )}
                </Link>
              </>
            ) : (
              <>
                <Link
                  to={DASHBOARD_ITEM.to}
                  className={cn(
                    "w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-all group relative my-1",
                    location.pathname === DASHBOARD_ITEM.to
                      ? "bg-primary/10 text-primary shadow-xs ring-1 ring-primary/20"
                      : isDarkTheme ? "text-slate-400 hover:text-white hover:bg-slate-800/60" : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                  title="Dashboard"
                >
                  <LayoutDashboard className={cn(
                    "w-4 h-4",
                    location.pathname === DASHBOARD_ITEM.to
                      ? "text-primary"
                      : isDarkTheme ? "text-slate-400 group-hover:text-slate-200" : "text-slate-500 group-hover:text-slate-700"
                  )} />
                  <div className={cn(
                    "absolute left-full ml-3 px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shadow-xl opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50 border",
                    isDarkTheme ? "bg-slate-950 border-slate-700 text-slate-100" : "bg-white border-slate-200 text-slate-800"
                  )}>
                    Dashboard
                  </div>
                </Link>

                <Link
                  to="/business-intelligence"
                  className={cn(
                    "w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-all group relative my-1",
                    location.pathname === '/business-intelligence'
                      ? "bg-primary/10 text-primary shadow-xs ring-1 ring-primary/20"
                      : isDarkTheme ? "text-slate-400 hover:text-white hover:bg-slate-800/60" : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                  title="Business Intelligence"
                >
                  <BarChart3 className={cn(
                    "w-4 h-4",
                    location.pathname === '/business-intelligence'
                      ? "text-primary"
                      : isDarkTheme ? "text-slate-400 group-hover:text-slate-200" : "text-slate-500 group-hover:text-slate-700"
                  )} />
                  <div className={cn(
                    "absolute left-full ml-3 px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shadow-xl opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50 border",
                    isDarkTheme ? "bg-slate-950 border-slate-700 text-slate-100" : "bg-white border-slate-200 text-slate-800"
                  )}>
                    Business Intelligence
                  </div>
                </Link>

                <Link
                  to="/search"
                  className={cn(
                    "w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-all group relative my-1",
                    location.pathname === '/search'
                      ? "bg-primary/10 text-primary shadow-xs ring-1 ring-primary/20"
                      : isDarkTheme ? "text-slate-400 hover:text-white hover:bg-slate-800/60" : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/60"
                  )}
                  title="Search"
                >
                  <Search className={cn(
                    "w-4 h-4",
                    location.pathname === '/search'
                      ? "text-primary"
                      : isDarkTheme ? "text-slate-400 group-hover:text-slate-200" : "text-slate-500 group-hover:text-slate-700"
                  )} />
                  <div className={cn(
                    "absolute left-full ml-3 px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shadow-xl opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50 border",
                    isDarkTheme ? "bg-slate-950 border-slate-700 text-slate-100" : "bg-white border-slate-200 text-slate-800"
                  )}>
                    Search
                  </div>
                </Link>
              </>
            )}
          </div>

          {/* Group Accordions */}
          {menuGroups.map((group) => {
            if (group.hidden) return null;
            const visibleItems = group.items.filter((item: any) => {
              if (item.hidden) return false;
              if (item.adminOnly && !isAdmin) return false;
              if (item.superAdminOnly && !isSuperAdmin) return false;
              if (item.permission && !hasPermission(item.permission)) return false;
              return true;
            });
            if (visibleItems.length === 0) return null;

            const groupTitle = group.groupKey && t(group.groupKey) !== group.groupKey ? t(group.groupKey) : group.group;
            const isGroupOpen = expandedGroups.has(group.group);

            if (isSidebarCollapsed) {
              return (
                <div key={group.id} className="py-1">
                  <div className={cn("w-8 mx-auto border-t my-1.5", isDarkTheme ? "border-slate-800/80" : "border-slate-200")} />
                  {visibleItems.map((item: any) => {
                    const isSubscribed = !item.feature || isFeatureEnabled(item.feature);
                    const isActive = location.pathname === item.to;
                    const ItemIcon = item.icon || Package;
                    const itemLabel = item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label;

                    return (
                      <Link
                        key={item.id}
                        to={item.to}
                        className={cn(
                          "w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-all group relative my-0.5",
                          isActive
                            ? "bg-primary/10 text-primary shadow-xs ring-1 ring-primary/20"
                            : isDarkTheme ? "text-slate-400 hover:text-white hover:bg-slate-800/60" : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/60",
                          !isSubscribed && "opacity-40 grayscale"
                        )}
                        title={`${groupTitle} › ${itemLabel}`}
                      >
                        <ItemIcon className={cn(
                          "w-4 h-4",
                          isActive
                            ? "text-primary"
                            : isDarkTheme ? "text-slate-400 group-hover:text-slate-200" : "text-slate-500 group-hover:text-slate-700"
                        )} />
                        <div className={cn(
                          "absolute left-full ml-3 px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shadow-xl opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50 border",
                          isDarkTheme ? "bg-slate-950 border-slate-700 text-slate-100" : "bg-white border-slate-200 text-slate-800"
                        )}>
                          <div className="text-[9px] uppercase tracking-wider font-bold text-primary">
                            {groupTitle}
                          </div>
                          <div>{itemLabel}</div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              );
            }

            return (
              <div key={group.id} className="pt-1.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.group)}
                  className={cn(
                    "w-full px-3 py-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider transition-colors select-none group cursor-pointer",
                    isDarkTheme ? "text-slate-400 hover:text-slate-200" : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  <span className="truncate">{groupTitle}</span>
                  <ChevronDown className={cn(
                    "w-3.5 h-3.5 transition-transform duration-200",
                    isGroupOpen
                      ? "rotate-0 " + (isDarkTheme ? "text-slate-300" : "text-slate-700")
                      : "-rotate-90 " + (isDarkTheme ? "text-slate-500 group-hover:text-slate-400" : "text-slate-400 group-hover:text-slate-600")
                  )} />
                </button>

                <div className={cn(
                  "space-y-0.5 overflow-hidden transition-all duration-300 ease-in-out",
                  isGroupOpen ? "max-h-[800px] opacity-100 pt-0.5" : "max-h-0 opacity-0"
                )}>
                  {visibleItems.map((item: any) => {
                    const isSubscribed = !item.feature || isFeatureEnabled(item.feature);
                    const isActive = location.pathname === item.to;
                    const ItemIcon = item.icon || Package;
                    const itemLabel = item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label;

                    return (
                      <div key={item.id} className={cn(!isSubscribed && "opacity-40 grayscale-[0.5]")}>
                        <Link
                          to={item.to}
                          className={cn(
                            "flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all group",
                            isActive
                              ? "bg-primary/10 text-primary font-semibold shadow-xs ring-1 ring-primary/20"
                              : isDarkTheme
                                ? "text-slate-300 hover:text-white hover:bg-slate-800/60"
                                : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <ItemIcon className={cn(
                              "w-4 h-4 shrink-0 transition-colors",
                              isActive
                                ? "text-primary"
                                : isDarkTheme ? "text-slate-400 group-hover:text-slate-200" : "text-slate-500 group-hover:text-slate-700"
                            )} />
                            <span className="truncate">{itemLabel}</span>
                          </div>
                          {isActive && (
                            <div className="w-1.5 h-1.5 rounded-full shrink-0 bg-primary" />
                          )}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom Section: Quota & Collapse/Expand Toggle */}
        <div className={cn(
          "border-t shrink-0 transition-all",
          isDarkTheme ? "border-slate-800 bg-slate-950/60" : "border-slate-200 bg-slate-100/90",
          isSidebarCollapsed ? "p-2" : "p-2.5 space-y-1.5"
        )}>
          {/* Quota widget if applicable */}
          {company && !isSidebarCollapsed && (() => {
            const used = company.quotaUsed || 0;
            const limitVal = company.quotaLimit !== undefined ? Number(company.quotaLimit) : 10000;
            const isUnlimited = limitVal === -1;
            const pct = isUnlimited
              ? 0
              : limitVal <= 0
                ? used > 0
                  ? 100
                  : 0
                : Math.min(100, Math.max(0, Math.round((used / limitVal) * 100)));
            const displayRule = company.quotaDisplayRule || 'exceed_50';
            const shouldShow = isUnlimited ? displayRule === 'always' : (displayRule === 'always' || pct >= 50);
            if (!shouldShow) return null;

            return (
              <div 
                onClick={() => setIsQuotaDashboardOpen(true)}
                className={cn(
                  "p-1.5 rounded-lg border cursor-pointer transition-all group",
                  isDarkTheme
                    ? "bg-slate-900/90 hover:bg-slate-800/90 border-slate-800"
                    : "bg-white hover:bg-slate-50 border-slate-200"
                )}
                title="View Database Usage"
              >
                <div className={cn("flex items-center justify-between text-[9px] font-bold uppercase tracking-wider mb-1", isDarkTheme ? "text-slate-300" : "text-slate-700")}>
                  <span className="flex items-center gap-1">
                    <Database className="w-3 h-3 text-primary" />
                    Usage (Today):
                  </span>
                  <span className={cn(
                    isUnlimited ? "text-emerald-500" : pct >= 90 ? "text-rose-500" : pct >= 75 ? "text-amber-500" : "text-emerald-500"
                  )}>{isUnlimited ? '∞' : `${pct}%`}</span>
                </div>
                <div className={cn("w-full h-1 rounded-full overflow-hidden", isDarkTheme ? "bg-slate-800" : "bg-slate-200")}>
                  <div 
                    className={cn(
                      "h-full rounded-full transition-all duration-500",
                      isUnlimited ? "bg-emerald-500" : pct >= 90 ? "bg-rose-500" : pct >= 75 ? "bg-amber-500" : "bg-emerald-500"
                    )}
                    style={{ width: `${isUnlimited ? 100 : Math.min(100, pct)}%` }}
                  />
                </div>
              </div>
            );
          })()}

          {/* Bottom toggle button */}
          {!isSidebarCollapsed ? (
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsSidebarCollapsed(true)}
                className={cn(
                  "flex items-center gap-2 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer",
                  isDarkTheme ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800" : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/80"
                )}
                title="Collapse sidebar"
              >
                <PanelLeftClose className="w-4 h-4" />
                <span>Collapse</span>
              </button>

              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open_whats_new'))}
                className={cn(
                  "flex items-center gap-1.5 text-[9px] font-mono px-1.5 py-0.5 rounded cursor-pointer transition-colors group border border-transparent hover:border-border/60 whitespace-nowrap",
                  isDarkTheme ? "text-slate-400 hover:text-white hover:bg-slate-800" : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/80"
                )}
                title={language === 'bn' ? `বর্তমান সংস্করণ ${appVersion}-এর রিলিজ নোট দেখুন` : `View What's New in Version ${appVersion}`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-highlight group-hover:bg-primary" />
                <span className="font-bold tabular-nums">{appVersion}</span>
              </button>
            </div>
          ) : (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setIsSidebarCollapsed(false)}
                className={cn(
                  "w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer group relative",
                  isDarkTheme ? "text-slate-400 hover:text-white hover:bg-slate-800" : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/80"
                )}
                title="Expand sidebar"
              >
                <PanelLeftOpen className={cn("w-5 h-5 transition-transform group-hover:scale-110", isDarkTheme ? "text-slate-400 group-hover:text-white" : "text-slate-500 group-hover:text-slate-900")} />
                <div className={cn(
                  "absolute left-full ml-3 px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shadow-xl opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50 border",
                  isDarkTheme ? "bg-slate-950 border-slate-700 text-slate-100" : "bg-white border-slate-200 text-slate-800"
                )}>
                  Expand sidebar
                </div>
              </button>
            </div>
          )}
        </div>
      </aside>
    );
  };

  const renderRibbonMenu = () => {
    return (
      <div className="app-ribbon bg-card border-b border-border hidden lg:block">
        <div className="flex border-b border-border px-4 items-center justify-between">
          <div className="flex">
            <button
              onClick={() => setActiveRibbonTab('Dashboard')}
              className={cn(
                "px-4 py-1.5 text-[9px] font-bold uppercase tracking-widest transition-all border-b-2",
                activeRibbonTab === 'Dashboard' 
                  ? "border-primary text-primary" 
                  : "border-transparent text-gray-500 hover:text-foreground"
              )}
            >
              {t('nav.dashboard')}
            </button>
            {menuGroups.filter(group => !group.hidden).map(group => (
              <button
                key={group.group}
                onClick={() => setActiveRibbonTab(group.group)}
                className={cn(
                  "px-4 py-1.5 text-[9px] font-bold uppercase tracking-widest transition-all border-b-2",
                  activeRibbonTab === group.group 
                    ? "border-primary text-primary" 
                    : "border-transparent text-gray-500 hover:text-foreground"
                )}
              >
                {t(group.groupKey)}
              </button>
            ))}
          </div>
          {showTopbarInstructions && (
            <div className="flex items-center gap-3 pr-4">
              <PageHelp />
            </div>
          )}
        </div>
        <div className="p-2 flex items-center gap-6 overflow-x-auto no-scrollbar">
          {activeRibbonTab === 'Dashboard' ? (
            <Link
              to={DASHBOARD_ITEM.to}
              className={cn(
                "flex flex-col items-center gap-1 min-w-[70px] p-1.5 rounded hover:bg-foreground/5 transition-all group",
                location.pathname === DASHBOARD_ITEM.to ? "bg-foreground/5" : ""
              )}
            >
              <DASHBOARD_ITEM.icon className={cn(
                "w-5 h-5 transition-transform group-hover:scale-110",
                location.pathname === DASHBOARD_ITEM.to ? "text-primary" : "text-gray-500"
              )} />
              <span className={cn(
                "text-[8px] font-bold uppercase tracking-tighter text-center",
                location.pathname === DASHBOARD_ITEM.to ? "text-primary" : "text-gray-500"
              )}>
                {t(DASHBOARD_ITEM.labelKey)}
              </span>
            </Link>
          ) : (
            menuGroups.find(g => g.group === activeRibbonTab)?.items.map((item: any) => {
              if (item.hidden) return null;
              if (item.adminOnly && !isAdmin) return null;
              if (item.superAdminOnly && !isSuperAdmin) return null;
              if (item.permission && !hasPermission(item.permission)) return null;

              const isSubscribed = !item.feature || isFeatureEnabled(item.feature);
              
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  className={cn(
                    "flex flex-col items-center gap-1 min-w-[70px] p-1.5 rounded hover:bg-foreground/5 transition-all group",
                    location.pathname === item.to ? "bg-foreground/5" : "",
                    !isSubscribed && "opacity-40 grayscale-[0.5]"
                  )}
                >
                  <item.icon className={cn(
                    "w-5 h-5 transition-transform group-hover:scale-110",
                    location.pathname === item.to ? "text-primary" : "text-gray-500"
                  )} />
                    <span className={cn(
                      "text-[8px] font-bold uppercase tracking-tighter text-center",
                      location.pathname === item.to ? "text-primary" : "text-gray-500"
                    )}>
                      {t(item.labelKey)}
                    </span>
                </Link>
              );
            })
          )}
        </div>
      </div>
    );
  };

  const renderMacOSMenu = () => (
    <div className="app-macos-bar bg-background/80 backdrop-blur-md border-b border-border h-10 px-4 flex items-center justify-between hidden lg:flex fixed top-0 left-0 right-0 z-[60]">
      <div className="flex items-center gap-6">
        {location.pathname !== '/dashboard' && (
          <button 
            onClick={() => {
              if (window.history.length > 2) {
                navigate(-1);
              } else {
                navigate('/dashboard');
              }
            }}
            className="p-1 hover:bg-foreground/5 rounded-full transition-colors group flex items-center gap-1"
            title={t('common.back')}
          >
            <LucideIcons.ArrowLeft className="w-4 h-4 text-gray-500 group-hover:text-foreground" />
          </button>
        )}
        <div className="flex items-center gap-2 mr-4">
          <div className="w-5 h-5 rounded-full flex items-center justify-center overflow-hidden">
            {safeCompanyLogo ? (
              <img src={safeCompanyLogo} alt="Logo" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-full h-full bg-foreground flex items-center justify-center">
                <span className="text-background font-bold text-[10px]">{companyMonogram}</span>
              </div>
            )}
          </div>
          <span className="text-xs font-bold">{safeCompanyName || 'Organization'}</span>
        </div>
        
        <div className="flex items-center gap-2">
          <Link
            to={DASHBOARD_ITEM.to}
            className={cn(
              "text-[11px] font-medium px-2 py-1 rounded transition-colors",
              location.pathname === DASHBOARD_ITEM.to ? "bg-foreground/5 text-primary" : "text-gray-500 hover:text-foreground"
            )}
          >
            {t('nav.dashboard')}
          </Link>
          <Link
            to="/business-intelligence"
            className={cn(
              "text-[11px] font-medium px-2 py-1 rounded transition-colors",
              location.pathname === '/business-intelligence' ? "bg-foreground/5 text-primary" : "text-gray-500 hover:text-foreground"
            )}
          >
            Business Intelligence
          </Link>
          {menuGroups.filter(group => !group.hidden).map(group => (
            <div 
              key={group.group} 
              className="relative"
              onMouseEnter={() => {
                if (macMenuTimeoutRef.current) clearTimeout(macMenuTimeoutRef.current);
                setHoveredMacGroup(group.group);
              }}
              onMouseLeave={() => {
                macMenuTimeoutRef.current = setTimeout(() => {
                  setHoveredMacGroup(null);
                }, 300);
              }}
            >
              <button className={cn(
                "text-[11px] font-medium px-2 py-1 rounded transition-colors",
                hoveredMacGroup === group.group ? "bg-foreground/5 text-foreground" : "text-gray-500 hover:text-foreground"
              )}>
                {t(group.groupKey)}
              </button>
              {hoveredMacGroup === group.group && (
                <div 
                  className="absolute top-full left-0 mt-0 w-48 bg-card border border-border shadow-2xl py-1 z-50 rounded-b-md overflow-hidden animate-in fade-in zoom-in-95 duration-150"
                  onMouseEnter={() => {
                    if (macMenuTimeoutRef.current) clearTimeout(macMenuTimeoutRef.current);
                  }}
                  onMouseLeave={() => {
                    macMenuTimeoutRef.current = setTimeout(() => {
                      setHoveredMacGroup(null);
                    }, 300);
                  }}
                >
                  {group.items.map((item: any) => {
                    if (item.hidden) return null;
                    if (item.feature && features.find(f => f.id === item.feature)?.enabled === false) return null;
                    if (item.adminOnly && !isAdmin) return null;
                    if (item.superAdminOnly && !isSuperAdmin) return null;
                    if (item.permission && !hasPermission(item.permission)) return null;
                    
                    return (
                      <Link
                        key={item.id}
                        to={item.to}
                        className={cn(
                          "flex items-center gap-3 px-4 py-2 text-[11px] transition-colors",
                          location.pathname === item.to 
                            ? "bg-primary text-primary-foreground" 
                            : "text-gray-500 hover:text-foreground hover:bg-foreground/5"
                        )}
                      >
                        <item.icon className="w-3.5 h-3.5" />
                        {t(item.labelKey)}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Center Title for macOS */}
      <div className="absolute left-1/2 -translate-x-1/2 pointer-events-none">
        <span className="text-[11px] font-bold text-primary uppercase tracking-widest">
          {currentPageTitle}
        </span>
      </div>

      {/* Right side controls for macOS */}
      <div className="flex items-center gap-4">
        {showTopbarSearch && (
          <button 
            onClick={onOpenSearch}
            className="p-2 hover:bg-foreground/5 rounded-full transition-colors group flex items-center gap-2"
            title="Search (Cmd+K or /)"
            style={searchIconColor ? { color: searchIconColor } : {}}
          >
            <Search className="w-5 h-5 text-gray-500 group-hover:text-foreground" />
            <kbd className="hidden sm:inline-flex h-5 select-none items-center gap-1 rounded border border-border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
              /
            </kbd>
          </button>
        )}
        {showTopbarInstructions && <PageHelp />}
        
        <div className="relative overflow-visible" ref={dropdownRef}>
          <button 
            type="button"
            onClick={() => setIsProfileDropdownOpen(!isProfileDropdownOpen)}
            className="flex items-center hover:bg-foreground/5 p-1 rounded-full transition-colors relative overflow-visible shrink-0 cursor-pointer"
            data-unread-count={unreadNotificationCount}
            data-topbar-notifs={String(showTopbarNotifications !== false)}
          >
            <div className="relative shrink-0 overflow-visible">
              <div className="w-8 h-8 rounded-full border border-border overflow-hidden bg-card">
                <img 
                  src={resolveUserAvatar(user?.photoURL, user?.avatarPresetId)} 
                  alt="Profile"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
              {unreadNotificationCount > 0 && (
                <span
                  className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-background shadow-sm z-30 pointer-events-none"
                  title={`${unreadNotificationCount} unread notifications`}
                  aria-label={`${unreadNotificationCount} unread notifications`}
                />
              )}
            </div>
          </button>

          <FacebookProfileMenu 
            isOpen={isProfileDropdownOpen} 
            onClose={() => setIsProfileDropdownOpen(false)} 
            uiStyle={uiStyle} 
            onNotificationsUpdated={refreshUnreadNotificationCount}
            unreadNotificationCount={unreadNotificationCount}
            draftNotificationCount={isSuperAdmin ? draftNotificationCount : 0}
          />
        </div>
      </div>
    </div>
  );

  const renderWindows11Menu = () => {
    const allItems = [DASHBOARD_ITEM, ...menuGroups.flatMap(g => g.items)].filter((item: any) => {
      if (item.feature && features.find(f => f.id === item.feature)?.enabled === false) return false;
      if (item.adminOnly && !isAdmin) return false;
      if (item.superAdminOnly && !isSuperAdmin) return false;
      if (winSearchQuery && !item.label.toLowerCase().includes(winSearchQuery.toLowerCase())) return false;
      return true;
    });

    return (
      <>
        {isWinStartOpen && (
          <div 
            data-modal-ignore="true"
            className="fixed inset-0 z-[60]"
            onClick={() => setIsWinStartOpen(false)}
          >
            <div 
              className="absolute bottom-20 left-1/2 -translate-x-1/2 w-[600px] max-w-[95vw] bg-background/90 backdrop-blur-2xl border border-border/50 rounded-3xl shadow-2xl p-8 animate-in slide-in-from-bottom-10 duration-300"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-6">
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                  <input 
                    type="text"
                    placeholder={t('common.searchAppsPlaceholder')}
                    value={winSearchQuery}
                    onChange={(e) => setWinSearchQuery(e.target.value)}
                    className="w-full bg-foreground/5 border border-border/50 rounded-xl py-3 pl-12 pr-4 text-xs font-mono outline-none focus:border-primary transition-colors"
                    autoFocus
                  />
                </div>
              </div>

              <div className="mb-8">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">
                    {winSearchQuery ? t('common.searchResults') : t('common.pinnedApps')}
                  </h3>
                  {!winSearchQuery && (
                    <button className="text-[10px] font-bold text-primary uppercase tracking-widest hover:underline">
                      {t('common.allApps')}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-6 gap-2 max-h-[320px] overflow-y-auto no-scrollbar">
                  {allItems.map(item => (
                    <Link
                      key={item.id}
                      to={item.to}
                      onClick={() => {
                        setIsWinStartOpen(false);
                        setWinSearchQuery('');
                      }}
                      className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-foreground/5 transition-all group"
                    >
                      <div className="w-10 h-10 rounded-lg bg-card border border-border flex items-center justify-center group-hover:scale-110 transition-transform shadow-sm">
                        <item.icon className="w-5 h-5 text-foreground/70" />
                      </div>
                      <span className="text-[9px] text-center font-medium truncate w-full">{item.label}</span>
                    </Link>
                  ))}
                  {allItems.length === 0 && (
                    <div className="col-span-6 py-10 text-center text-gray-500 text-[10px] uppercase tracking-widest">
                      {t('common.noResultsFound')}
                    </div>
                  )}
                </div>
              </div>
              
              <div className="pt-6 border-t border-border flex flex-col gap-4">
                <div className="px-2">
                  <p className="text-[8px] font-bold text-gray-400 uppercase tracking-widest mb-2">{t('common.selectTheme')}</p>
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    {(['light', 'dark', 'emerald', 'amber', 'rose', 'slate', 'classic'] as Theme[]).map((t) => (
                      <button
                        key={t}
                        onClick={() => setTheme(t)}
                        className={cn(
                          "min-w-[32px] h-8 rounded-md border-2 transition-all flex items-center justify-center",
                          theme === t ? "border-primary scale-110 shadow-lg" : "border-transparent hover:border-border"
                        )}
                        title={t.charAt(0).toUpperCase() + t.slice(1)}
                      >
                        <div className={cn(
                          "w-full h-full rounded-sm",
                          t === 'light' ? "bg-white border border-gray-200" : 
                          t === 'dark' ? "bg-zinc-900" : 
                          t === 'emerald' ? "bg-emerald-500" : 
                          t === 'amber' ? "bg-amber-500" : 
                          t === 'rose' ? "bg-rose-500" : 
                          t === 'slate' ? "bg-slate-500" : 
                          "bg-zinc-800"
                        )} />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full border border-border overflow-hidden bg-card">
                      <img 
                        src={resolveUserAvatar(user?.photoURL, user?.avatarPresetId)} 
                        alt="Profile"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-widest">{user?.displayName || t('common.user')}</span>
                  </div>
                  <button 
                    onClick={logout}
                    className="p-2 hover:bg-rose-500/10 rounded-lg text-rose-500 transition-colors"
                    title={t('common.logout')}
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
        
        <div className="app-win11-bar fixed bottom-4 left-1/2 -translate-x-1/2 bg-background/80 backdrop-blur-xl border border-border/50 h-14 px-2 rounded-2xl flex items-center gap-1 shadow-2xl z-50 hidden lg:flex">
          {showTopbarSearch && (
            <button 
              onClick={onOpenSearch}
              className="p-2.5 rounded-xl transition-all hover:bg-foreground/10 group text-gray-500 hover:text-foreground"
              title="Search (Cmd+K or /)"
              style={searchIconColor ? { color: searchIconColor } : {}}
            >
              <Search className="w-6 h-6" />
            </button>
          )}
          {showTopbarSearch && showTopbarInstructions && <div className="w-[1px] h-6 bg-border mx-2" />}
          {showTopbarInstructions && <PageHelp />}
          {showTopbarInstructions && <div className="w-[1px] h-6 bg-border mx-2" />}
          <button 
            onClick={() => setIsWinStartOpen(!isWinStartOpen)}
            className={cn(
              "p-2.5 rounded-xl transition-all hover:bg-foreground/10 group relative",
              isWinStartOpen ? "bg-foreground/5" : ""
            )}
          >
            <div className="grid grid-cols-2 gap-0.5 w-6 h-6">
              <div className="bg-blue-500 rounded-sm" />
              <div className="bg-emerald-500 rounded-sm" />
              <div className="bg-amber-500 rounded-sm" />
              <div className="bg-rose-500 rounded-sm" />
            </div>
          </button>

          <div className="w-[1px] h-6 bg-border mx-2" />

          <Link 
            to="/dashboard" 
            className={cn(
              "p-2.5 rounded-xl transition-all hover:bg-foreground/10 group relative",
              location.pathname === '/dashboard' ? "bg-foreground/5" : ""
            )}
          >
            <LayoutDashboard className={cn("w-6 h-6", location.pathname === '/dashboard' ? "text-primary" : "text-gray-500")} />
            {location.pathname === '/dashboard' && <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-primary rounded-full" />}
          </Link>
          
          {menuGroups.flatMap(g => g.items).filter(item => {
            return mobileBottomNavItems.includes(item.label);
          }).map(item => (
            <Link 
              key={item.id}
              to={item.to} 
              className={cn(
                "p-2.5 rounded-xl transition-all hover:bg-foreground/10 group relative",
                location.pathname === item.to ? "bg-foreground/5" : ""
              )}
              title={item.label}
            >
              <item.icon className={cn("w-6 h-6", location.pathname === item.to ? "text-primary" : "text-gray-500")} />
              {location.pathname === item.to && <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-primary rounded-full" />}
            </Link>
          ))}
        </div>
      </>
    );
  };

  // If access is disabled and user is not a super admin, show subscription required page
  // (Safely evaluated after all React hooks have run to prevent React Error #310)
  if (company && company.isAccessEnabled === false && !isSuperAdmin) {
    return <SubscriptionRequired />;
  }

  return (
    <div 
      className="flex h-screen h-[100dvh] bg-background text-foreground overflow-hidden relative"
      data-ui-style={uiStyle}
      data-glass-bg={glassBackground}
      data-reports-style={reportsPageUiStyle}
      data-colour-system={colourSystemMode}
    >
      {/* Placeholder Warning Banner */}
      {user?.companyId === 'placeholder' && (
        <div className="fixed top-0 left-0 right-0 z-[100] bg-amber-500 text-white text-[10px] font-bold uppercase tracking-widest py-1 px-4 flex justify-between items-center shadow-lg">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-3 h-3" />
            <span>{t('common.placeholderWarning')}</span>
          </div>
          <Link to="/companies" className="underline hover:text-white/80">{t('common.switchCompany')}</Link>
        </div>
      )}
      
      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div 
          data-modal-ignore="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Conditional Sidebar rendering */}
      {menuBarStyle === 'firebase_console'
        ? renderFirebaseConsoleSidebar()
        : menuBarStyle === 'workbench'
        ? (
          <SidebarWorkbench
            pathname={location.pathname}
            safeCompanyName={safeCompanyName}
            safeCompanyLogo={safeCompanyLogo}
            companyMonogram={companyMonogram}
            slogan={slogan}
            company={company}
            activePlan={activePlan}
            user={user}
            appNameFallback={appIdentity?.appName || DEFAULT_APP_BRANDING.appName}
            userCompanies={userCompanies}
            isOrgDropdownOpen={isOrgDropdownOpen}
            onToggleOrgDropdown={() => setIsOrgDropdownOpen((prev) => !prev)}
            onCloseOrgDropdown={() => setIsOrgDropdownOpen(false)}
            orgDropdownRef={orgDropdownRef}
            isSwitchingOrg={isSwitchingOrg}
            onSwitchCompany={handleSwitchCompany}
            menuLoading={menuLoading}
            menuGroups={menuGroups}
            expandedGroups={expandedGroups}
            onToggleGroup={toggleGroup}
            onExpandAllGroups={() => setExpandedGroups(new Set(menuGroups.map((g) => g.group)))}
            onCollapseAllGroups={() => setExpandedGroups(new Set())}
            isAdmin={isAdmin}
            isSuperAdmin={isSuperAdmin}
            hasPermission={hasPermission}
            isFeatureEnabled={isFeatureEnabled}
            isSidebarOpen={isSidebarOpen}
            onCloseSidebar={() => setIsSidebarOpen(false)}
            isSidebarCollapsed={isSidebarCollapsed}
            onSetSidebarCollapsed={setIsSidebarCollapsed}
            onOpenQuotaDashboard={() => setIsQuotaDashboardOpen(true)}
            appVersion={appVersion}
            onOpenWhatsNew={() => window.dispatchEvent(new CustomEvent('open_whats_new'))}
            onNavigate={(to) => navigate(to)}
          />
        )
        : (menuBarStyle === 'classic' || menuBarStyle === 'colorful' || isSidebarOpen)
        ? renderClassicSidebar()
        : null}

      {/* Main Content */}
      <main className="flex-1 flex flex-col w-full overflow-hidden h-full">
        {menuBarStyle !== 'macos' && (
          <header className={cn(
            "app-topbar h-14 flex-none border-b border-border bg-background flex items-center px-4 lg:px-6 z-[500] transition-colors relative",
            uiStyle === 'UI/UX 2' && "bg-primary border-primary/80 text-primary-foreground"
          )}>
            <div className="flex-1 flex items-center justify-start gap-3 lg:gap-4 z-10 min-w-0">
              {/* Desktop/Classic Menu Bar Style */}
              {menuBarStyle !== 'classic' && menuBarStyle !== 'colorful' && menuBarStyle !== 'firebase_console' && menuBarStyle !== 'workbench' && (
                <div className="flex items-center gap-3 hidden lg:flex">
                  <div className={cn(
                    "w-8 h-8 rounded-sm flex items-center justify-center overflow-hidden",
                    uiStyle === 'UI/UX 2' ? "bg-primary-foreground" : "bg-foreground"
                  )}>
                    {safeCompanyLogo ? (
                      <img src={safeCompanyLogo} alt="Logo" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                    ) : (
                      <span className={cn(
                        "font-bold text-lg",
                        uiStyle === 'UI/UX 2' ? "text-primary" : "text-background"
                      )}>{companyMonogram}</span>
                    )}
                  </div>
                  <h1 className={cn(
                    "text-sm font-bold tracking-tighter truncate",
                    uiStyle === 'UI/UX 2' ? "text-primary-foreground" : "text-foreground"
                  )}>
                    {safeCompanyName || 'Organization'}
                  </h1>
                  {activePlan && (
                    <div className={cn(
                      "px-2 py-0.5 rounded text-[8px] font-bold uppercase tracking-widest flex items-center gap-1",
                      uiStyle === 'UI/UX 2' ? "bg-primary-foreground/20 text-primary-foreground" : "bg-primary/10 text-primary"
                    )}>
                      <Award className="w-2.5 h-2.5" />
                      {activePlan.name}
                    </div>
                  )}
                </div>
              )}

              {/* Navigation / Menu Toggle */}
              {location.pathname !== '/dashboard' ? (
                <div className="flex items-center gap-1">
                  <button 
                    onClick={() => {
                      if (window.history.length > 2) {
                        navigate(-1);
                      } else {
                        navigate('/dashboard');
                      }
                    }}
                    className="p-2 hover:bg-foreground/5 rounded-full transition-colors group flex items-center gap-1"
                    title={t('common.back')}
                  >
                    <LucideIcons.ArrowLeft className={cn("w-5 h-5", uiStyle === 'UI/UX 2' ? "text-primary-foreground" : "text-foreground")} />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-3 lg:hidden">
                  <div className="flex items-center gap-2">
                    <Link 
                      to={isAdmin ? "/settings/company" : "#"}
                      className={cn(
                        "w-6 h-6 rounded-sm flex items-center justify-center overflow-hidden transition-transform",
                        isAdmin && "active:scale-90"
                      )}
                    >
                      {safeCompanyLogo ? (
                        <img src={safeCompanyLogo} alt="Logo" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                      ) : (
                        <div className={cn(
                          "w-full h-full flex items-center justify-center",
                          uiStyle === 'UI/UX 2' ? "bg-primary-foreground" : "bg-foreground"
                        )}>
                          <span className={cn(
                            "font-bold text-xs",
                            uiStyle === 'UI/UX 2' ? "text-primary" : "text-background"
                          )}>{companyMonogram}</span>
                        </div>
                      )}
                    </Link>
                    {activePlan && (
                      <div className={cn(
                        "hidden sm:flex px-1.5 py-0.5 rounded text-[7px] font-bold uppercase tracking-tighter items-center gap-0.5",
                        uiStyle === 'UI/UX 2' ? "bg-primary-foreground/20 text-primary-foreground" : "bg-primary/10 text-primary"
                      )}>
                        <Award className="w-2 h-2" />
                        {activePlan.name}
                      </div>
                    )}
                    <Link
                      to="/release-notes"
                      className={cn(
                        "px-2 py-0.5 rounded-md text-[9px] font-mono font-semibold tracking-wider flex items-center gap-1.5 transition-colors border shrink-0 whitespace-nowrap",
                        uiStyle === 'UI/UX 2'
                          ? "bg-primary-foreground/15 text-primary-foreground border-primary-foreground/25 hover:bg-primary-foreground/25"
                          : "bg-highlight/10 text-highlight border-highlight/25 hover:bg-highlight/20"
                      )}
                      title={language === 'bn' ? `বর্তমান সিস্টেম সংস্করণ: ${LATEST_VERSION} (রিলিজ নোট দেখতে ক্লিক করুন)` : `Current App Version: ${LATEST_VERSION} (Click to view release notes)`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-highlight" />
                      <span className="tabular-nums">{LATEST_VERSION}</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Center Title - Perfectly centered excluding sidebar by taking the absolute center of the header bar */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none z-0">
              <h2 className={cn(
                "text-xs sm:text-sm font-bold uppercase tracking-widest text-center truncate max-w-[150px] sm:max-w-md",
                uiStyle === 'UI/UX 2' ? "text-primary-foreground" : "text-primary"
              )}>
                {currentPageTitle}
              </h2>
            </div>

            <div className="flex-1 flex items-center justify-end gap-3 lg:gap-6 z-[510] min-w-0">
              {showTopbarSearch && (
                <button 
                  onClick={onOpenSearch}
                  className={cn(
                    "hidden md:flex p-2 rounded-full transition-colors group items-center gap-2",
                    uiStyle === 'UI/UX 2' ? "hover:bg-primary-foreground/10" : "hover:bg-foreground/5"
                  )}
                  title="Search (Cmd+K or /)"
                  style={searchIconColor ? { color: searchIconColor } : {}}
                >
                  <Search className={cn("w-5 h-5", uiStyle === 'UI/UX 2' ? "text-primary-foreground" : "text-gray-500 group-hover:text-foreground")} />
                  <kbd className={cn(
                    "hidden sm:inline-flex h-5 select-none items-center gap-1 rounded border px-1.5 font-mono text-[10px] font-medium transition-colors",
                    uiStyle === 'UI/UX 2' ? "bg-primary-foreground/20 border-primary-foreground/20 text-primary-foreground" : "border-border bg-muted text-muted-foreground"
                  )}>
                    /
                  </kbd>
                </button>
              )}
              
              {showTopbarInstructions && (
                <div className="hidden md:block">
                  <PageHelp />
                </div>
              )}
              
              {showGoToShortcut && (
                <div className="hidden md:flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('open_goto_search'))}
                    className={cn(
                      "flex items-center gap-1.5 h-8 text-[10px] font-mono px-2.5 rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0",
                      uiStyle === 'UI/UX 2' ? "bg-primary-foreground/10 hover:bg-primary-foreground/20 border-primary-foreground/20 text-primary-foreground" : "bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground border-border"
                    )}
                    title={language === 'bn' ? "যেকোনো মেনু বা পেজে যেতে Alt+G চাপুন" : "Press Alt+G to jump anywhere"}
                  >
                    <kbd className={cn(
                      "px-1 py-0.2 border rounded text-[9px] font-bold",
                      uiStyle === 'UI/UX 2' ? "bg-primary-foreground/15 border-primary-foreground/30 text-primary-foreground" : "bg-card border-border text-foreground"
                    )}>Alt</kbd>
                    <span>+</span>
                    <kbd className={cn(
                      "px-1 py-0.2 border rounded text-[9px] font-bold",
                      uiStyle === 'UI/UX 2' ? "bg-primary-foreground/15 border-primary-foreground/30 text-primary-foreground" : "bg-card border-border text-foreground"
                    )}>G</kbd>
                    <span className="ml-0.5 uppercase tracking-wider font-semibold">{t('common.goTo')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('open_keyboard_shortcuts'))}
                    className={cn(
                      "flex items-center gap-1.5 h-8 text-[10px] font-mono px-2.5 rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0",
                      uiStyle === 'UI/UX 2' ? "bg-primary-foreground/10 hover:bg-primary-foreground/20 border-primary-foreground/20 text-primary-foreground" : "bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground border-border"
                    )}
                    title={language === 'bn' ? "সকল কিবোর্ড শর্টকাট গাইড ও বিশ্লেষণ (Alt+H অথবা ?)" : "View All Keyboard Shortcuts (Alt+H or ?)"}
                  >
                    <Keyboard className={cn("w-3.5 h-3.5", uiStyle === 'UI/UX 2' ? "text-primary-foreground" : "text-primary")} />
                    <span className="font-semibold">{language === 'bn' ? 'শর্টকাট' : 'Shortcuts'}</span>
                    <kbd className={cn(
                      "px-1 py-0.2 border rounded text-[9px] font-bold",
                      uiStyle === 'UI/UX 2' ? "bg-primary-foreground/15 border-primary-foreground/30 text-primary-foreground" : "bg-card border-border text-foreground"
                    )}>?</kbd>
                  </button>
                </div>
              )}
              <div className="flex items-center gap-3 relative overflow-visible shrink-0" ref={dropdownRef}>
                <button 
                  type="button"
                  onClick={() => setIsProfileDropdownOpen(!isProfileDropdownOpen)}
                  className="relative group overflow-visible inline-flex items-center justify-center shrink-0 cursor-pointer"
                  data-unread-count={unreadNotificationCount}
                  data-topbar-notifs={String(showTopbarNotifications !== false)}
                >
                  <div className="relative shrink-0 overflow-visible">
                    <div className={cn(
                      "w-8 h-8 rounded-full border overflow-hidden bg-card transition-all relative",
                      uiStyle === 'UI/UX 2' ? "border-white/40 hover:border-white" : "border-border hover:border-foreground"
                    )}>
                      <img 
                        src={resolveUserAvatar(user?.photoURL, user?.avatarPresetId)} 
                        alt="Profile"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    {unreadNotificationCount > 0 && (
                      <span
                        className={cn(
                          "absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 shadow-sm z-30 pointer-events-none",
                          uiStyle === 'UI/UX 2' ? "ring-primary" : "ring-background"
                        )}
                        title={`${unreadNotificationCount} unread notifications`}
                        aria-label={`${unreadNotificationCount} unread notifications`}
                      />
                    )}
                  </div>
                </button>

                <FacebookProfileMenu 
                  isOpen={isProfileDropdownOpen} 
                  onClose={() => setIsProfileDropdownOpen(false)} 
                  uiStyle={uiStyle} 
                  onNotificationsUpdated={refreshUnreadNotificationCount}
                  unreadNotificationCount={unreadNotificationCount}
                  draftNotificationCount={isSuperAdmin ? draftNotificationCount : 0}
                />
              </div>
            </div>
          </header>
        )}

        {/* Conditional Top Menu rendering */}
        {menuBarStyle === 'ribbon' && renderRibbonMenu()}
        {menuBarStyle === 'macos' && renderMacOSMenu()}

        <div ref={scrollRef} 
        tabIndex={-1}
        data-scrolling-tables={showScrollingBar}
        className={cn(
          "flex-1 pb-16 lg:pb-0 flex flex-col min-h-0 overflow-y-auto scroll-smooth outline-none",
          !showScrollingBar && "no-scrollbar",
          menuBarStyle === 'macos' && "pt-10"
        )}>
          <div className={cn(
            "w-full mx-auto flex-1 flex flex-col min-h-0",
            (layoutWidth === 'constrained' && !location.pathname.startsWith('/vouchers/')) ? "max-w-7xl" : "max-w-full",
            (location.pathname === '/dashboard' || location.pathname.startsWith('/reports/') || location.pathname === '/daybook' || location.pathname.startsWith('/inventory/') || location.pathname.startsWith('/vouchers/')) && "min-h-full"
          )}>
            {children}
            {location.pathname === '/dashboard' && (user?.showSystemGuide ?? true) && (
              <SystemGuideFloatingButton />
            )}
          </div>
        </div>

        {/* Windows 11 Style Taskbar */}
        {menuBarStyle === 'windows11' && renderWindows11Menu()}

        {/* Mobile Bottom Navigation */}
        <nav className="app-mobile-nav lg:hidden fixed bottom-0 left-0 right-0 bg-card border-t border-border h-16 flex items-center justify-around px-2 z-40">
          <Link 
            to="/dashboard" 
            className={cn(
              "flex flex-col items-center gap-1 px-2.5 py-1 transition-colors flex-1 min-w-0",
              location.pathname === '/dashboard' ? "text-primary font-extrabold" : "text-gray-500"
            )}
          >
            <LayoutDashboard className="w-5 h-5 flex-shrink-0" />
            <span className="text-[9px] font-black uppercase tracking-tighter truncate w-full text-center">Dashboard</span>
          </Link>

          {(() => {
            const seenLabels = new Set<string>();
            const mobileNavLinks = menuGroups
              .flatMap(g => g.items)
              .filter(item => {
                if (!item) return false;
                if (!mobileBottomNavItems.includes(item.label) || item.label === 'Dashboard') return false;
                if (seenLabels.has(item.label)) return false;
                seenLabels.add(item.label);
                return true;
              })
              .slice(0, 4);

            if (mobileNavLinks.length > 0) {
              return mobileNavLinks.map(item => {
                const IconComponent = item.icon || LucideIcons.Package;
                const isActive = location.pathname === item.to;
                return (
                  <Link 
                    key={item.id || item.to}
                    to={item.to} 
                    className={cn(
                      "flex flex-col items-center gap-1 px-2.5 py-1 transition-colors flex-1 min-w-0",
                      isActive ? "text-primary font-extrabold" : "text-gray-500"
                    )}
                  >
                    <IconComponent className="w-5 h-5 flex-shrink-0" />
                    <span className="text-[9px] font-black uppercase tracking-tighter truncate w-full text-center">
                      {item.labelKey && t(item.labelKey) !== item.labelKey ? t(item.labelKey) : item.label}
                    </span>
                  </Link>
                );
              });
            } else {
              return (
                <>
                  {showTopbarSearch && (
                    <Link 
                      to="/search" 
                      className={cn(
                        "flex flex-col items-center gap-1 px-2.5 py-1 transition-colors flex-1 min-w-0",
                        location.pathname === '/search' ? "text-primary font-extrabold" : "text-gray-500"
                      )}
                    >
                      <Search className="w-5 h-5 flex-shrink-0" />
                      <span className="text-[9px] font-black uppercase tracking-tighter truncate w-full text-center">Search</span>
                    </Link>
                  )}

                  {showTopbarInstructions && (
                    <Link 
                      to="/instructions" 
                      className={cn(
                        "flex flex-col items-center gap-1 px-2.5 py-1 transition-colors flex-1 min-w-0",
                        location.pathname === '/instructions' ? "text-primary font-extrabold" : "text-gray-500"
                      )}
                    >
                      <BookOpen className="w-5 h-5 flex-shrink-0" />
                      <span className="text-[9px] font-black uppercase tracking-tighter truncate w-full text-center">Guide</span>
                    </Link>
                  )}

                  {showTopbarNotifications && (
                    <Link 
                      to="/notifications" 
                      className={cn(
                        "flex flex-col items-center gap-1 px-2.5 py-1 transition-colors flex-1 min-w-0",
                        location.pathname === '/notifications' ? "text-primary font-extrabold" : "text-gray-500"
                      )}
                    >
                      <LucideIcons.Bell className="w-5 h-5 flex-shrink-0" />
                      <span className="text-[9px] font-black uppercase tracking-tighter truncate w-full text-center">Alerts</span>
                    </Link>
                  )}
                </>
              );
            }
          })()}

          <button 
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className={cn(
              "flex flex-col items-center gap-1 px-2.5 py-1 transition-colors flex-1 min-w-0",
              isSidebarOpen ? "text-primary font-extrabold" : "text-gray-500"
            )}
          >
            <Menu className="w-5 h-5 flex-shrink-0" />
            <span className="text-[9px] font-black uppercase tracking-tighter truncate w-full text-center">{t('nav.menu')}</span>
          </button>
        </nav>
      </main>
      
      <GoToSearch />
      <QuotaDashboardModal isOpen={isQuotaDashboardOpen} onClose={() => setIsQuotaDashboardOpen(false)} company={company} />
      <QuotaExceededModal isOpen={isQuotaModalOpen} onClose={() => setIsQuotaModalOpen(false)} company={company} />
      <WhatsNewModal />
      <KeyboardShortcutsModal />
      {isOffline && (
        <div id="offline-toast" className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[9999] animate-in fade-in slide-in-from-bottom-5 duration-300">
          <div className="bg-slate-900 border border-slate-800 text-slate-100 pl-4 pr-5 py-3 rounded-xl shadow-2xl flex items-center gap-3 select-none">
            <div className="p-1.5 bg-slate-950 rounded-lg text-rose-400">
              <LucideIcons.CloudOff className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[12px] font-bold text-slate-100 flex items-center gap-2">
                {language === 'bn' ? 'আপনি বর্তমানে অফলাইনে আছেন' : 'You are currently offline'}
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Subtle non-blocking Cached Mode Toast when serving cached data during cooldown/fallback */}
      {isCacheFallbackMode && !isQuotaExceeded && !isOffline && (
        <div
          id="cache-fallback-toast"
          className="fixed left-1/2 -translate-x-1/2 bottom-8 z-[9995] select-none transition-all duration-200"
        >
          <div className="bg-slate-900/95 border border-amber-500/40 text-slate-100 pl-3.5 pr-3 py-2 rounded-xl shadow-xl flex items-center gap-3 backdrop-blur-md">
            <LucideIcons.Database className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="text-[11px] font-medium text-amber-100">
              {t('common.cachedModeNotice')}
            </div>
            <button
              type="button"
              onClick={() => setIsCacheFallbackMode(false)}
              className="p-1 rounded hover:bg-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
              aria-label={t('common.close')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Database Quota Exceeded Floating Notification Toast */}
      {isQuotaExceeded && (
        <div id="quota-exceeded-toast" className={cn(
          "fixed left-1/2 -translate-x-1/2 z-[9998] animate-in fade-in slide-in-from-bottom-5 duration-300 select-none",
          isOffline ? "bottom-24" : "bottom-8"
        )}>
          <div className="bg-slate-900/95 border border-rose-500/50 text-slate-100 pl-4 pr-3.5 py-2.5 rounded-xl shadow-2xl flex items-center gap-3.5 backdrop-blur-md">
            <div className="p-1.5 bg-rose-950/80 border border-rose-500/30 rounded-lg text-rose-400 shrink-0">
              <LucideIcons.Database className="w-4 h-4 text-rose-400" />
            </div>
            <div className="flex items-center gap-3">
              <div>
                <div className="text-[12px] font-bold text-slate-100 flex items-center gap-2">
                  <span>{language === 'bn' ? 'কোটা সীমা শেষ হয়ে গেছে!' : 'Database Quota Exceeded!'}</span>
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />
                </div>
                <div className="text-[10px] text-rose-300/80 font-medium">
                  {language === 'bn' ? 'ক্যাশ করা তথ্য পড়া যাচ্ছে • নতুন এন্ট্রি সাময়িকভাবে বন্ধ' : 'Cached views remain readable • Database writes paused'}
                </div>
              </div>
              <button 
                onClick={() => setIsQuotaDashboardOpen(true)}
                className="text-[10px] uppercase font-bold tracking-wider px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer shrink-0 shadow-sm"
              >
                {language === 'bn' ? 'বিস্তারিত' : 'Details'}
              </button>
            </div>
          </div>
        </div>
      )}
      <LimitDecisionBanner />
    </div>
  );
}

function AppContent() {
  const { user, loading, isFounder } = useAuth();
  const { language, t } = useLanguage();
  const { 
    englishFont = 'Inter', 
    banglaFont = 'Hind Siliguri',
    colourSystemMode = 'tallyflow_enterprise',
    loaderBlurStyle = 'md',
    loaderIconStyle = 'spinner',
    loaderPhrases,
    loaderTheme = 'glass',
    adaptiveLoaderEnabled = true,
    maintenanceEnabled = false,
    landingPageEnabled = true,
    loading: settingsLoading
  } = useSettings();

  // Apply fonts globally
  React.useEffect(() => {
    const font = language === 'en' ? englishFont : banglaFont;
    document.documentElement.style.setProperty(
      '--app-font',
      font === 'system-ui' ? 'system-ui, sans-serif' : `"${font}", sans-serif`
    );
  }, [language, englishFont, banglaFont]);

  // Apply selectable colour system globally on <html> so themes, Layout, and portals stay synced
  React.useEffect(() => {
    document.documentElement.setAttribute('data-colour-system', colourSystemMode);
  }, [colourSystemMode]);
  
  const parsedLoaderPhrases = React.useMemo(() => {
    if (!loaderPhrases) return [];
    return loaderPhrases
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
  }, [loaderPhrases]);

  const [bootPhraseIndex, setBootPhraseIndex] = React.useState(0);

  React.useEffect(() => {
    if (!(loading || settingsLoading) || !adaptiveLoaderEnabled || parsedLoaderPhrases.length <= 1) {
      setBootPhraseIndex(0);
      return;
    }
    const interval = setInterval(() => {
      setBootPhraseIndex((prev) => (prev + 1) % parsedLoaderPhrases.length);
    }, 900);
    return () => clearInterval(interval);
  }, [loading, settingsLoading, adaptiveLoaderEnabled, parsedLoaderPhrases]);

  if (loading || settingsLoading) {
    const activeBlur: LoaderBlurStyle = (loaderBlurStyle || 'md') as LoaderBlurStyle;
    const activeTheme: LoaderThemeStyle = (loaderTheme || 'glass') as LoaderThemeStyle;
    const activeBootPhrase =
      adaptiveLoaderEnabled && parsedLoaderPhrases.length > 0
        ? parsedLoaderPhrases[bootPhraseIndex % parsedLoaderPhrases.length]
        : t('appShell.preparingWorkspace');

    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          'h-screen flex items-center justify-center bg-background text-foreground p-4 relative overflow-hidden',
          LOADER_BLUR_CLASSES[activeBlur] ?? LOADER_BLUR_CLASSES.md,
          LOADER_OVERLAY_CLASSES[activeTheme] ?? LOADER_OVERLAY_CLASSES.glass
        )}
      >
        <div
          className={cn(
            'flex flex-col items-center gap-3 px-6 py-5 rounded-xl border border-t-2 border-t-[var(--primary)] min-w-[220px]',
            LOADER_PANEL_CLASSES[activeTheme] ?? LOADER_PANEL_CLASSES.glass
          )}
        >
          <LoaderIcon style={loaderIconStyle} size="sm" />
          <div className="flex flex-col items-center gap-0.5 text-center">
            {adaptiveLoaderEnabled && (
              <span
                className={cn(
                  'text-[9px] font-mono font-bold uppercase tracking-widest',
                  LOADER_SUBLABEL_CLASSES[activeTheme] ?? LOADER_SUBLABEL_CLASSES.glass
                )}
              >
                {t('appShell.preparingWorkspace')}
              </span>
            )}
            <span
              className={cn(
                'text-xs font-medium tracking-wide',
                LOADER_TEXT_CLASSES[activeTheme] ?? LOADER_TEXT_CLASSES.glass
              )}
            >
              {activeBootPhrase}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (maintenanceEnabled && !isFounder && user) {
    return <MaintenancePage />;
  }

  return (
    <Router>
      <Routes>
        {/* Public Landing & Documentation Pages */}
        <Route path="/" element={
          landingPageEnabled ? <Home /> : (user ? <Navigate to="/dashboard" replace /> : <LoginWrapper />)
        } />
        <Route path="/features" element={
          landingPageEnabled ? <Features /> : (user ? <Navigate to="/dashboard" replace /> : <LoginWrapper />)
        } />
        <Route path="/about" element={
          landingPageEnabled ? <About /> : (user ? <Navigate to="/dashboard" replace /> : <LoginWrapper />)
        } />
        <Route path="/contact" element={<Contact />} />
        <Route path="/pricing" element={
          landingPageEnabled ? <Pricing /> : (user ? <Navigate to="/dashboard" replace /> : <LoginWrapper />)
        } />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/refund-policy" element={<RefundPolicy />} />
        <Route path="/refund" element={<RefundPolicy />} />
        <Route path="/cancellation-policy" element={<RefundPolicy />} />
        <Route path="/security" element={<DataSecurity />} />
        <Route path="/status" element={<SystemStatus />} />
        <Route path="/system-health" element={<SystemStatus />} />
        <Route path="/guide" element={<UserGuide />} />
        <Route path="/faq" element={<UserGuide />} />
        <Route path="/docs" element={<HelpPage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/instructions" element={<HelpPage />} />
        <Route path="/release-notes" element={<ReleaseNotes />} />
        <Route path="/whats-new" element={<ReleaseNotes />} />
        <Route path="/changelog" element={<ReleaseNotes />} />

        {/* Dedicated Lightweight Founder Docs & Link Desk (Strictly Founder-Gated) */}
        <Route
          path="/founder-desk"
          element={isFounder ? <FounderDocsDesk /> : <Navigate to={user ? '/dashboard' : '/login'} replace />}
        />
        <Route
          path="/founder-content-desk"
          element={isFounder ? <FounderDocsDesk /> : <Navigate to={user ? '/dashboard' : '/login'} replace />}
        />
        
        {/* Auth Pages */}
        <Route path="/login" element={
          user ? <Navigate to="/dashboard" /> : <LoginWrapper />
        } />
        <Route path="/register" element={
          user ? <Navigate to="/dashboard" /> : <RegisterWrapper />
        } />

        {/* Protected App Routes */}
        <Route path="/*" element={<ProtectedRoute />} />
      </Routes>
    </Router>
  );
}

function LoginWrapper() {
  const navigate = useNavigate();
  return <Login onToggle={() => navigate('/register')} />;
}

function RegisterWrapper() {
  const navigate = useNavigate();
  return <Register onToggle={() => navigate('/login')} />;
}

function RouteGuardFallback({ fullScreen = false }: { fullScreen?: boolean }) {
  const { loaderIconStyle = 'spinner' } = useSettings();
  const { t } = useLanguage();
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex items-center justify-center bg-background text-foreground p-4',
        fullScreen ? 'min-h-screen' : 'min-h-[50vh]'
      )}
    >
      <div className="flex items-center gap-3 px-5 py-3.5 rounded-xl border border-border bg-card shadow-sm">
        <LoaderIcon style={loaderIconStyle} size="sm" />
        <span className="text-xs font-medium text-muted-foreground">
          {t('common.loading')}
        </span>
      </div>
    </div>
  );
}

function ProtectedRoute() {
  const { user, isFounder, isSuperAdmin, logout, firebaseUser, loading } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [isSearchOpen, setIsSearchOpen] = React.useState(false);

  if (loading) return <RouteGuardFallback fullScreen />;

  if (firebaseUser && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-4">
        <div className="max-w-md w-full bg-card p-7 sm:p-8 rounded-xl shadow-sm border border-border text-center space-y-5">
          <div className="w-14 h-14 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-foreground tracking-tight">
              {t('common.profileNotFound')}
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              {t('common.profileNotFoundDesc')}
            </p>
          </div>
          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={() => logout()}
              className="w-full py-2.5 px-4 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {t('common.signOutTryAgain')}
            </button>
            <p className="text-xs text-muted-foreground font-mono">
              {t('common.loggedInAs')}{' '}
              <span className="font-semibold text-foreground">{firebaseUser.email}</span>
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" />;
  }

  if (!user.companyId && !isSuperAdmin) {
    return (
      <div className="h-screen bg-background text-foreground flex flex-col overflow-hidden">
        <header className="h-14 shrink-0 border-b border-border bg-card flex items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-primary text-primary-foreground rounded-lg flex items-center justify-center font-bold text-sm">
              E
            </div>
            <span className="text-sm font-bold tracking-tight text-foreground">
              {t('common.erpSystem')}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <PageHelp />
            <button
              type="button"
              onClick={() => logout()}
              className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-rose-600 dark:text-rose-400 transition-colors cursor-pointer"
            >
              {t('common.logout')}
            </button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">
          <CompanyManagement />
        </div>
      </div>
    );
  }

  return (
    <Layout onOpenSearch={() => setIsSearchOpen(true)}>
      <ErrorBoundary>
        <Routes>
          <Route path="/dashboard" element={<FeatureGuard permission="ana_dashboard"><Dashboard /></FeatureGuard>} />
          <Route path="/tax-management" element={<FeatureGuard feature="enableTax"><TaxManagement /></FeatureGuard>} />
          <Route path="/crm" element={<FeatureGuard feature="enableCRM"><CRM /></FeatureGuard>} />
          <Route path="/supply-chain" element={<FeatureGuard feature="enableSupplyChain"><PurchaseManagement /></FeatureGuard>} />
          <Route path="/inventory-advanced" element={<FeatureGuard feature="enableInventory"><InventoryAdvanced /></FeatureGuard>} />
          <Route path="/data-center" element={<FeatureGuard feature="enableDataExport"><DataCenter /></FeatureGuard>} />
          <Route path="/ai-insights" element={<FeatureGuard feature="enableAI"><AIInsights /></FeatureGuard>} />
          <Route path="/vouchers/new" element={<FeatureGuard permission="acc_vouchers_create"><VoucherEntry /></FeatureGuard>} />
          <Route path="/vouchers/edit/:id" element={<FeatureGuard permission="acc_vouchers_alter"><VoucherEntry /></FeatureGuard>} />
          <Route path="/vouchers/view/:id" element={<FeatureGuard permission="acc_reports_view"><VoucherDetail /></FeatureGuard>} />
          <Route path="/accounts/ledgers/new" element={<FeatureGuard permission="acc_masters_create"><LedgerCreation /></FeatureGuard>} />
          <Route path="/accounts/ledgers/create" element={<FeatureGuard permission="acc_masters_create"><LedgerCreation /></FeatureGuard>} />
          <Route path="/accounts/ledgers/edit/:id" element={<FeatureGuard permission="acc_masters_alter"><LedgerCreation /></FeatureGuard>} />
          <Route path="/inventory" element={<FeatureGuard feature="inv" permission="inv_masters_view"><ItemMaster /></FeatureGuard>} />
          <Route path="/inventory/overview" element={<FeatureGuard feature="inv" permission="inv_masters_view"><InventoryOverview /></FeatureGuard>} />
          <Route path="/inventory/items" element={<FeatureGuard feature="inv" permission="inv_masters_view"><ItemMaster /></FeatureGuard>} />
          <Route path="/inventory/items/new" element={<FeatureGuard feature="inv" permission="inv_masters_create"><ItemCreation /></FeatureGuard>} />
          <Route path="/inventory/items/edit/:id" element={<FeatureGuard feature="inv" permission="inv_masters_alter"><ItemCreation /></FeatureGuard>} />
          <Route path="/inventory/godowns" element={<FeatureGuard feature="inv" permission="inv_masters_view"><GodownMaster /></FeatureGuard>} />
          <Route path="/inventory/units" element={<FeatureGuard feature="inv" permission="inv_masters_view"><UnitMaster /></FeatureGuard>} />
          <Route path="/employees" element={<FeatureGuard permission="pay_masters"><EmployeeMaster /></FeatureGuard>} />
          <Route path="/payroll" element={<FeatureGuard feature="pay" permission="pay_transactions"><PayrollManagement /></FeatureGuard>} />
          <Route path="/reports/daybook" element={<FeatureGuard permission="acc_reports_view"><Daybook /></FeatureGuard>} />
          <Route path="/reports/stock" element={<FeatureGuard feature="inv" permission="inv_reports_view"><StockSummary /></FeatureGuard>} />
          <Route path="/reports/balance-sheet" element={<FeatureGuard permission="acc_reports_financial"><BalanceSheet /></FeatureGuard>} />
          <Route path="/reports/pl" element={<FeatureGuard permission="acc_reports_financial"><ProfitAndLoss /></FeatureGuard>} />
          <Route path="/reports/ratios" element={<FeatureGuard feature="adv_reports" permission="ana_ratio"><RatioAnalysis /></FeatureGuard>} />
          <Route path="/reports/financial-insights" element={<FeatureGuard feature="insights" permission="ana_insights"><FinancialInsights /></FeatureGuard>} />
          <Route path="/business-intelligence" element={<FeatureGuard permission="ana_dashboard"><BusinessIntelligence /></FeatureGuard>} />
          <Route path="/reports/business-intelligence" element={<FeatureGuard permission="ana_dashboard"><BusinessIntelligence /></FeatureGuard>} />
          <Route path="/production/orders" element={<FeatureGuard feature="ord" permission="ord_view"><OrderManagement /></FeatureGuard>} />
          <Route path="/production/machines" element={<FeatureGuard feature="mac" permission="mac_manage"><MachineManagement /></FeatureGuard>} />
          <Route path="/production/orders/new" element={<FeatureGuard feature="ord" permission="ord_create"><OrderEntry /></FeatureGuard>} />
          <Route path="/production/orders/edit/:id" element={<FeatureGuard feature="ord" permission="ord_alter"><OrderEntry /></FeatureGuard>} />
          <Route path="/production/reports" element={<FeatureGuard feature="ord" permission="ord_reports"><OrderReports /></FeatureGuard>} />
          <Route path="/reports/ledger" element={<FeatureGuard permission="acc_reports_view"><LedgerStatement /></FeatureGuard>} />
          <Route path="/reports/ledger-statement" element={<FeatureGuard permission="acc_reports_view"><LedgerStatement /></FeatureGuard>} />
          <Route path="/reports/due-payments" element={<FeatureGuard permission="acc_reports_view"><DuePaymentAlerts /></FeatureGuard>} />
          <Route path="/due-payments" element={<Navigate to="/reports/due-payments" replace />} />
          <Route path="/reports/audit-trail" element={<FeatureGuard permission="acc_reports_view"><AuditTrail /></FeatureGuard>} />
          <Route path="/audit-trail" element={<Navigate to="/reports/audit-trail" replace />} />
          <Route path="/reports/cash-bank" element={<FeatureGuard permission="acc_reports_view"><CashBankBooks /></FeatureGuard>} />
          <Route path="/reports/trial-balance" element={<FeatureGuard permission="acc_reports_view"><TrialBalance /></FeatureGuard>} />
          <Route path="/reports/stock-item" element={<FeatureGuard feature="inv" permission="inv_reports_view"><StockItemReport /></FeatureGuard>} />
          <Route path="/reports/location" element={<FeatureGuard feature="inv" permission="inv_reports_view"><LocationStockReport /></FeatureGuard>} />
          <Route path="/reports/stock-group-summary" element={<FeatureGuard feature="inv" permission="inv_reports_view"><StockGroupSummary /></FeatureGuard>} />
          <Route path="/reports/stock-category-summary" element={<FeatureGuard feature="inv" permission="inv_reports_view"><StockCategorySummary /></FeatureGuard>} />
          <Route path="/reports/stock-transfer-register" element={<FeatureGuard feature="inv" permission="inv_reports_view"><RegisterReport type="Stock Transfer" title="Stock Transfer Register" /></FeatureGuard>} />
          <Route path="/reports/physical-stock-register" element={<FeatureGuard feature="inv" permission="inv_reports_view"><RegisterReport type="Physical Stock" title="Physical Stock Register" /></FeatureGuard>} />
          <Route path="/reports/contra-register" element={<FeatureGuard permission="acc_reports_view"><RegisterReport type="Contra" title="Contra Register" /></FeatureGuard>} />
          <Route path="/reports/payment-register" element={<FeatureGuard permission="acc_reports_view"><RegisterReport type="Payment" title="Payment Register" /></FeatureGuard>} />
          <Route path="/reports/receipt-register" element={<FeatureGuard permission="acc_reports_view"><RegisterReport type="Receipt" title="Receipt Register" /></FeatureGuard>} />
          <Route path="/reports/sales-register" element={<FeatureGuard permission="acc_reports_view"><RegisterReport type="Sales" title="Sales Register" /></FeatureGuard>} />
          <Route path="/reports/purchase-register" element={<FeatureGuard permission="acc_reports_view"><RegisterReport type="Purchase" title="Purchase Register" /></FeatureGuard>} />
          <Route path="/reports/journal-register" element={<FeatureGuard permission="acc_reports_view"><RegisterReport type="Journal" title="Journal Register" /></FeatureGuard>} />
          <Route path="/reports/negative-ledger" element={<FeatureGuard permission="acc_reports_view"><NegativeReports type="ledger" /></FeatureGuard>} />
          <Route path="/reports/negative-stock" element={<FeatureGuard feature="inv" permission="inv_reports_view"><NegativeReports type="stock" /></FeatureGuard>} />
          <Route path="/reports/pay-slip" element={<FeatureGuard feature="pay" permission="pay_transactions"><PayrollReports type="payslip" /></FeatureGuard>} />
          <Route path="/reports/pay-sheet" element={<FeatureGuard feature="pay" permission="pay_transactions"><PayrollReports type="paysheet" /></FeatureGuard>} />
          <Route path="/reports/attendance-sheet" element={<FeatureGuard feature="pay" permission="pay_transactions"><PayrollReports type="attendance_sheet" /></FeatureGuard>} />
          <Route path="/reports/payment-advice" element={<FeatureGuard feature="pay" permission="pay_transactions"><PayrollReports type="payment_advice" /></FeatureGuard>} />
          <Route path="/reports/payroll-statement" element={<FeatureGuard feature="pay" permission="pay_transactions"><PayrollReports type="payroll_statement" /></FeatureGuard>} />
          <Route path="/reports/payroll-register" element={<FeatureGuard feature="pay" permission="pay_transactions"><PayrollReports type="payroll_register" /></FeatureGuard>} />
          <Route path="/reports/attendance-register" element={<FeatureGuard feature="pay" permission="pay_transactions"><PayrollReports type="attendance_register" /></FeatureGuard>} />
          <Route path="/reports/employee-profile" element={<FeatureGuard feature="pay" permission="pay_masters"><PayrollReports type="employee_profile" /></FeatureGuard>} />
          <Route path="/reports/employee-head-count" element={<FeatureGuard feature="pay" permission="pay_masters"><PayrollReports type="headcount" /></FeatureGuard>} />
          <Route path="/reports/cash-flow" element={<FeatureGuard feature="adv_reports" permission="ana_cashflow"><CashFlow /></FeatureGuard>} />
          <Route path="/reports/funds-flow" element={<FeatureGuard feature="adv_reports" permission="ana_cashflow"><FundsFlow /></FeatureGuard>} />
          <Route path="/reports/ageing-analysis" element={<FeatureGuard feature="inv" permission="ana_ageing"><AgeingAnalysis /></FeatureGuard>} />
          <Route path="/reports/movement" element={<FeatureGuard feature="inv" permission="inv_reports_view"><MovementAnalysis /></FeatureGuard>} />
          <Route path="/reports/stock-query" element={<FeatureGuard feature="inv" permission="inv_reports_view"><StockQuery /></FeatureGuard>} />
          <Route path="/reports/group-summary" element={<FeatureGuard permission="acc_reports_view"><GroupSummary /></FeatureGuard>} />
          <Route path="/reports/group-voucher" element={<FeatureGuard permission="acc_reports_view"><GroupVoucher /></FeatureGuard>} />
          <Route path="/reports/sales-performance" element={<FeatureGuard permission="pay_masters"><SalespersonReport /></FeatureGuard>} />
          <Route path="/reports/statistics" element={<FeatureGuard permission="ana_dashboard"><Statistics /></FeatureGuard>} />
          <Route path="/reports" element={<ReportsMenu />} />
          <Route path="/reports/inventory-books" element={<FeatureGuard feature="inv"><InventoryBooks /></FeatureGuard>} />
          <Route path="/reports/account-books" element={<FeatureGuard permission="acc_reports_view"><AccountBooks /></FeatureGuard>} />
          <Route path="/alter" element={<FeatureGuard permission="acc_masters_alter"><AlterMaster /></FeatureGuard>} />
          <Route path="/group/:groupId" element={<GroupDashboard />} />
          <Route path="/notes" element={<Notes />} />
          <Route path="/subscription" element={<SubscriptionPage />} />
          <Route path="/accounts" element={<ChartOfAccounts />} />
          <Route path="/settings" element={<SettingsRouteGuard><Settings /></SettingsRouteGuard>} />
          <Route path="/settings/company" element={<SettingsRouteGuard><Settings activeTab="company" /></SettingsRouteGuard>} />
          <Route path="/settings/ui" element={<SettingsRouteGuard><Settings activeTab="ui" /></SettingsRouteGuard>} />
          <Route path="/settings/vouchers" element={<SettingsRouteGuard><Settings activeTab="voucher" /></SettingsRouteGuard>} />
          <Route path="/settings/print" element={<SettingsRouteGuard><Settings activeTab="print" /></SettingsRouteGuard>} />
          <Route path="/settings/features" element={<SettingsRouteGuard><Settings activeTab="features" /></SettingsRouteGuard>} />
          <Route path="/settings/security" element={<SettingsRouteGuard><Settings activeTab="security" /></SettingsRouteGuard>} />
          <Route path="/settings/notifications" element={<SettingsRouteGuard><Settings activeTab="notifications" /></SettingsRouteGuard>} />
          <Route path="/settings/whatsapp" element={<SettingsRouteGuard><Settings activeTab="whatsapp" /></SettingsRouteGuard>} />
          <Route path="/companies" element={<AdminRouteGuard><CompanyManagement /></AdminRouteGuard>} />
          <Route path="/users" element={<AdminRouteGuard><UserManagement /></AdminRouteGuard>} />
          <Route path="/founder" element={isFounder ? <FounderPanel /> : <Navigate to="/" replace />} />
          <Route path="/founder/:category" element={isFounder ? <FounderPanel /> : <Navigate to="/" replace />} />
          <Route path="/founder/:category/:section" element={isFounder ? <FounderPanel /> : <Navigate to="/" replace />} />
           <Route path="/notifications" element={<NotificationPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/instructions" element={<HelpPage />} />
          <Route path="/release-notes" element={<ReleaseNotes />} />
          <Route path="/whats-new" element={<ReleaseNotes />} />
          <Route path="/profile" element={<UserProfile />} />
          <Route path="*" element={
            <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center">
              <div className="max-w-md w-full bg-card border border-border rounded-xl p-8 space-y-5 shadow-sm">
                <div className="w-14 h-14 bg-rose-500/10 border border-rose-500/20 rounded-xl flex items-center justify-center mx-auto">
                  <AlertCircle className="w-7 h-7 text-rose-600 dark:text-rose-400" />
                </div>
                <div className="space-y-2">
                  <h1 className="text-2xl font-bold text-foreground tracking-tight">
                    {t('appShell.notFoundTitle')}
                  </h1>
                  <p className="text-xs sm:text-sm text-muted-foreground">
                    {t('appShell.notFoundPath')}{' '}
                    <code className="bg-muted border border-border px-2 py-0.5 rounded font-mono text-xs text-foreground">
                      {location.pathname}
                    </code>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="px-6 py-2.5 bg-primary text-primary-foreground rounded-lg font-semibold text-xs hover:bg-primary/90 transition-colors cursor-pointer"
                >
                  {t('appShell.backToHome')}
                </button>
              </div>
            </div>
          } />
        </Routes>
      </ErrorBoundary>
      <GlobalSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
    </Layout>
  );
}

function SettingsRouteGuard({ children, feature }: { children: React.ReactNode; feature?: string }) {
  const { user, isFounder, isSuperAdmin, isAdmin, loading } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  if (loading) return <RouteGuardFallback />;

  const canAccess = Boolean(isFounder || isSuperAdmin || isAdmin);

  if (!canAccess) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
            <LucideIcons.ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-foreground">{t('settingsWb.accessDeniedTitle')}</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">{t('settingsWb.accessDeniedDesc')}</p>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="px-5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
          >
            {t('settingsWb.backToDashboard')}
          </button>
        </div>
      </div>
    );
  }

  if (feature) {
    return <FeatureGuard feature={feature}>{children}</FeatureGuard>;
  }

  return <>{children}</>;
}

function AdminRouteGuard({ children }: { children: React.ReactNode }) {
  const { isFounder, isSuperAdmin, isAdmin, loading } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  if (loading) return <RouteGuardFallback />;

  const canAccess = Boolean(isFounder || isSuperAdmin || isAdmin);

  if (!canAccess) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
            <LucideIcons.ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-foreground">{t('companyWb.accessDeniedTitle')}</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">{t('companyWb.accessDeniedDesc')}</p>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="px-5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
          >
            {t('settingsWb.backToDashboard')}
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
}
