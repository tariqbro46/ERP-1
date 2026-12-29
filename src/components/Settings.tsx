import React, { useState, useRef } from 'react';
import { Settings as SettingsIcon, Shield, ShieldAlert, Bell, Database, Keyboard, Globe, AlertCircle, Save, Printer, Cloud, MessageSquare, Mail, Download, Upload, Loader2, Trash2, Building2, ClipboardList, LayoutDashboard, CreditCard, Zap, CheckCircle2, Volume2, FileSpreadsheet, AlertTriangle } from 'lucide-react';
import * as LucideIcons from 'lucide-react';
import { format } from 'date-fns';
import { useSettings, SIDEBAR_BG_OPTIONS, SIDEBAR_TEXT_OPTIONS } from '../contexts/SettingsContext';
import { useNotification } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import { useSubscription } from '../hooks/useSubscription';
import { erpService } from '../services/erpService';
import { useNavigate, Link } from 'react-router-dom';
import { cn, ensureDate, formatNumber, formatOptionalDate, formatOptionalDateRange } from '../lib/utils';
import { NAV_ITEMS } from '../constants/navigation';
import { AVAILABLE_FEATURES } from '../constants/features';
import { MenuConfig, SubscriptionPlan } from '../types';
import { useTheme, Theme } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { soundService } from '../services/soundService';
import { desktopService } from '../services/desktopService';
import { ResilientImage } from './ImageNotFoundFrame';
import { DateInput } from './DateInput';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { exportStructuredExcel } from '../utils/exportUtils';
import { SettingsWorkbench } from './settings/SettingsWorkbench';
import { SettingsWorkbenchPanels, SETTINGS_SHORTCUTS, MobileBottomNavPreview } from './settings/SettingsWorkbenchPanels';
import {
  SettingsConfigModal,
  SettingsUiConfig,
  DEFAULT_SETTINGS_UI_CONFIG,
} from './settings/SettingsConfigModal';

interface BackupHistoryEntry {
  id: string;
  timestamp: string;
  type: string;
  format: string;
  status: string;
  detail?: string;
}

const SETTINGS_UI_STORAGE_KEY = 'tallyflow_settings_ui_config_v1';

export function Settings({ activeTab: initialTab }: { activeTab?: string }) {
  const { user, company, isAdmin, isFounder, isSuperAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const settingsContext = useSettings();
  const { activePlan: subscriptionHookPlan } = useSubscription();

  const { 
    companyName, 
    companyLogo,
    companyAddress,
    slogan, 
    printHeader,
    printFooter,
    printPhone,
    printEmail,
    printWebsite,
    showPrintHeader,
    showPrintPhone,
    showPrintEmail,
    showPrintWebsite,
    showPrintFooter,
    showPrintItemLocation = true,
    showPrintItemDescription = true,
    showPrintNarration = true,
    showPrintPartyName = true,
    showPrintPartyAddress = true,
    showPrintPartyPhone = true,
    showPrintPartyEmail = true,
    showPrintShipToName = true,
    showPrintShipToAddress = true,
    showPrintShipToPhone = true,
    printShipToLabel = 'Ship to',
    voucherPrintLocationEnabled = false,
    systemConfig,
    printSignature1,
    printSignature2,
    printSignature3,
    showSignature1,
    showSignature2,
    showSignature3,
    signatureAlignment,
    financialYearStart,
    baseCurrencySymbol,
    timezone,
    refNoFormat,
    showFreeQty,
    showDiscPercent,
    showTaxPercent,
    showCurrency,
    showExRate,
    showRunningBalance,
    showMobileNav,
    mobileBottomNavItems = [],
    dateFormat,
    reportLayout,
    dashboardDesign,
    globalDashboardDesign,
    uiStyle,
    colourSystemMode = 'tallyflow_enterprise',
    glassBackground,
    customControlCenterTheme,
    splashSubDesign,
    menuBarStyle,
    layoutWidth,
    sidebarDefaultExpanded,
    enableTax,
    enableCRM,
    enableSupplyChain,
    enableInventory,
    enableDataExport,
    enableAI,
    showScrollingBar,
    showQuickActions,
    dashboardQuickActions = ['voucher', 'item', 'ledger', 'godown', 'users'],
    dashboardCards = ['revenue', 'profit', 'ledgers', 'stock'],
    englishFont,
    banglaFont,
    notifications, 
    whatsappTemplates,
    features = [], 
    subscriptionPlans = [],
    appFeatures = [],
    sidebarBgColor,
    sidebarTextColor,
    systemUiStyle,
    systemMenuBarStyle,
    soundEnabled,
    soundVolume,
    soundScheme,
    soundSuccess,
    soundError,
    soundWarning,
    soundDelete,
    soundClick,
    soundNavigation,
    settingsPageUiStyle = 'classic',
    tallyVaultEnabled = false,
    securityControlEnabled = true,
    smtpEnabled = false,
    smtpHost = '',
    smtpPort = '587',
    smtpUser = '',
    smtpFromName = '',
    integrationGoogleDriveEnabled = false,
    integrationGoogleDriveFolder = 'TallyFlow Backups',
    integrationSmsGatewayEnabled = false,
    integrationSmsProvider = 'SSLWireless',
    integrationSmsSenderId = '',
    updateSettings,
    updateUserSettings
  } = settingsContext;
  const { showNotification } = useNotification();
  const canAccessSettings = Boolean(
    isFounder || isSuperAdmin || isAdmin || user?.role === 'Admin'
  );
  const [activeTab, setActiveTab] = useState(initialTab || 'company');
  const [pendingLanguage, setPendingLanguage] = useState<'en' | 'bn' | null>(null);
  const [isSavingActive, setIsSavingActive] = useState(false);

  const handleRequestLanguageChange = (nextLang: 'en' | 'bn') => {
    if (nextLang === language) return;
    setPendingLanguage(nextLang);
  };

  const handleConfirmLanguageChange = () => {
    if (!pendingLanguage) return;
    const nextLang = pendingLanguage;
    setLanguage(nextLang);
    setPendingLanguage(null);
    showNotification(
      nextLang === 'bn' ? 'ভাষা বাংলায় পরিবর্তন করা হয়েছে।' : 'Language switched to English.',
      'success'
    );
  };

  // Update activeTab if initialTab changes (from route)
  React.useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);
  
  // Local state for form fields
  const [localCompanyName, setLocalCompanyName] = useState(companyName || '');
  const [localCompanyLogo, setLocalCompanyLogo] = useState(companyLogo || '');
  const [localCompanyAddress, setLocalCompanyAddress] = useState(companyAddress || '');
  const [localSlogan, setLocalSlogan] = useState(slogan || '');
  const [localMenuBarStyle, setLocalMenuBarStyle] = useState(menuBarStyle || 'workbench');
  const [localSidebarBgColor, setLocalSidebarBgColor] = useState(sidebarBgColor || 'default');
  const [localSidebarTextColor, setLocalSidebarTextColor] = useState(sidebarTextColor || 'default');
  const [localLayoutWidth, setLocalLayoutWidth] = useState(layoutWidth || 'constrained');
  const [localPrintHeader, setLocalPrintHeader] = useState(printHeader || '');
  const [localPrintFooter, setLocalPrintFooter] = useState(printFooter || '');
  const [localPrintPhone, setLocalPrintPhone] = useState(printPhone || '');
  const [localPrintEmail, setLocalPrintEmail] = useState(printEmail || '');
  const [localPrintWebsite, setLocalPrintWebsite] = useState(printWebsite || '');
  const [localShowPrintHeader, setLocalShowPrintHeader] = useState(showPrintHeader ?? true);
  const [localShowPrintPhone, setLocalShowPrintPhone] = useState(showPrintPhone ?? true);
  const [localShowPrintEmail, setLocalShowPrintEmail] = useState(showPrintEmail ?? true);
  const [localShowPrintWebsite, setLocalShowPrintWebsite] = useState(showPrintWebsite ?? true);
  const [localShowPrintFooter, setLocalShowPrintFooter] = useState(showPrintFooter ?? true);
  const [localShowPrintItemLocation, setLocalShowPrintItemLocation] = useState(showPrintItemLocation ?? true);
  const [localShowPrintItemDescription, setLocalShowPrintItemDescription] = useState(showPrintItemDescription ?? true);
  const [localShowPrintNarration, setLocalShowPrintNarration] = useState(showPrintNarration ?? true);
  const [localShowPrintPartyName, setLocalShowPrintPartyName] = useState(showPrintPartyName ?? true);
  const [localShowPrintPartyAddress, setLocalShowPrintPartyAddress] = useState(showPrintPartyAddress ?? true);
  const [localShowPrintPartyPhone, setLocalShowPrintPartyPhone] = useState(showPrintPartyPhone ?? true);
  const [localShowPrintPartyEmail, setLocalShowPrintPartyEmail] = useState(showPrintPartyEmail ?? true);
  const [localShowPrintShipToName, setLocalShowPrintShipToName] = useState(showPrintShipToName ?? true);
  const [localShowPrintShipToAddress, setLocalShowPrintShipToAddress] = useState(showPrintShipToAddress ?? true);
  const [localShowPrintShipToPhone, setLocalShowPrintShipToPhone] = useState(showPrintShipToPhone ?? true);
  const [localPrintShipToLabel, setLocalPrintShipToLabel] = useState<'Ship to' | 'Delivery to'>(printShipToLabel === 'Delivery to' ? 'Delivery to' : 'Ship to');
  const canConfigurePrintLocation =
    systemConfig?.voucherPrintLocationEnabled === true ||
    (systemConfig?.voucherPrintLocationEnabled === undefined && voucherPrintLocationEnabled === true);
  const [localPrintSignature1, setLocalPrintSignature1] = useState(printSignature1 || '');
  const [localPrintSignature2, setLocalPrintSignature2] = useState(printSignature2 || '');
  const [localPrintSignature3, setLocalPrintSignature3] = useState(printSignature3 || '');
  const [localShowSignature1, setLocalShowSignature1] = useState(showSignature1 ?? true);
  const [localShowSignature2, setLocalShowSignature2] = useState(showSignature2 ?? true);
  const [localShowSignature3, setLocalShowSignature3] = useState(showSignature3 ?? true);
  const [localSignatureAlignment, setLocalSignatureAlignment] = useState(signatureAlignment || 'spread');
  const [localFinancialYearStart, setLocalFinancialYearStart] = useState(financialYearStart || '');
  const [localDateFormat, setLocalDateFormat] = useState(dateFormat || 'DD-MM-YYYY');
  const [localBaseCurrencySymbol, setLocalBaseCurrencySymbol] = useState(baseCurrencySymbol || '৳');
  const [localTimezone, setLocalTimezone] = useState(timezone || 'UTC+06:00 (Dhaka)');
  const [localRefNoFormat, setLocalRefNoFormat] = useState(refNoFormat || 'SAL/{YEAR}/{NO}');
  const [localShowFreeQty, setLocalShowFreeQty] = useState(showFreeQty ?? true);
  const [localShowDiscPercent, setLocalShowDiscPercent] = useState(showDiscPercent ?? true);
  const [localShowTaxPercent, setLocalShowTaxPercent] = useState(showTaxPercent ?? true);
  const [localShowCurrency, setLocalShowCurrency] = useState(showCurrency ?? true);
  const [localShowExRate, setLocalShowExRate] = useState(showExRate ?? true);
  const [localShowRunningBalance, setLocalShowRunningBalance] = useState(showRunningBalance ?? true);
  const [localShowMobileNav, setLocalShowMobileNav] = useState(showMobileNav ?? false);
  const [localMobileBottomNavItems, setLocalMobileBottomNavItems] = useState<string[]>(mobileBottomNavItems || []);
  const [localReportLayout, setLocalReportLayout] = useState(reportLayout || 'Layout 2');
  const [localDashboardDesign, setLocalDashboardDesign] = useState(globalDashboardDesign || dashboardDesign || 'workbench');
  const [localUIStyle, setLocalUIStyle] = useState(uiStyle || 'UI/UX 1');
  const [localGlassBackground, setLocalGlassBackground] = useState(glassBackground || 'aurora');
  const [localCustomControlCenterTheme, setLocalCustomControlCenterTheme] = useState<'emerald' | 'indigo' | 'slate' | 'cyber'>(customControlCenterTheme || 'emerald');
  const [localSplashSubDesign, setLocalSplashSubDesign] = useState<'grid' | 'neon' | 'editorial'>(splashSubDesign || 'grid');
  const [localSidebarDefaultExpanded, setLocalSidebarDefaultExpanded] = useState(sidebarDefaultExpanded ?? true);
  const [localShowScrollingBar, setLocalShowScrollingBar] = useState(showScrollingBar ?? false);
  const [localShowQuickActions, setLocalShowQuickActions] = useState(showQuickActions ?? true);
  const [localDashboardQuickActions, setLocalDashboardQuickActions] = useState<string[]>(dashboardQuickActions || ['voucher', 'item', 'ledger', 'godown', 'users']);
  const [localDashboardCards, setLocalDashboardCards] = useState<string[]>(dashboardCards || ['revenue', 'profit', 'ledgers', 'stock']);
  const [localEnglishFont, setLocalEnglishFont] = useState(englishFont || 'Inter');
  const [localBanglaFont, setLocalBanglaFont] = useState(banglaFont || 'Hind Siliguri');

  const [localSoundEnabled, setLocalSoundEnabled] = useState(soundEnabled ?? true);
  const [localSoundVolume, setLocalSoundVolume] = useState(soundVolume ?? 0.5);
  const [localSoundScheme, setLocalSoundScheme] = useState(soundScheme || 'system');
  const [localSoundSuccess, setLocalSoundSuccess] = useState(soundSuccess || '');
  const [localSoundError, setLocalSoundError] = useState(soundError || '');
  const [localSoundWarning, setLocalSoundWarning] = useState(soundWarning || '');
  const [localSoundDelete, setLocalSoundDelete] = useState(soundDelete || '');
  const [localSoundClick, setLocalSoundClick] = useState(soundClick || '');
  const [localSoundNavigation, setLocalSoundNavigation] = useState(soundNavigation || '');

  const [localNotifications, setLocalNotifications] = useState(notifications);
  const [localWhatsappTemplates, setLocalWhatsappTemplates] = useState(whatsappTemplates);
  const [localTallyVaultEnabled, setLocalTallyVaultEnabled] = useState(Boolean(tallyVaultEnabled));
  const [localSecurityControlEnabled, setLocalSecurityControlEnabled] = useState(securityControlEnabled ?? true);

  // Integration modal states
  const [isSmtpModalOpen, setIsSmtpModalOpen] = useState(false);
  const [localSmtp, setLocalSmtp] = useState({
    enabled: Boolean(smtpEnabled),
    host: smtpHost || '',
    port: smtpPort || '587',
    user: smtpUser || '',
    fromName: smtpFromName || companyName || '',
  });
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);
  const [localDrive, setLocalDrive] = useState({
    enabled: Boolean(integrationGoogleDriveEnabled),
    folder: integrationGoogleDriveFolder || 'TallyFlow Backups',
  });
  const [isSmsModalOpen, setIsSmsModalOpen] = useState(false);
  const [localSms, setLocalSms] = useState({
    enabled: Boolean(integrationSmsGatewayEnabled),
    provider: integrationSmsProvider || 'SSLWireless',
    senderId: integrationSmsSenderId || '',
  });

  // Backup & Restore states (zero extra Firestore reads)
  const backupHistoryKey = `tallyflow_backup_history_${user?.companyId || 'default'}`;
  const restoreFileInputRef = useRef<HTMLInputElement>(null);
  const [backupHistory, setBackupHistory] = useState<BackupHistoryEntry[]>(() => {
    try {
      const saved = localStorage.getItem(`tallyflow_backup_history_${user?.companyId || 'default'}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [pendingRestorePayload, setPendingRestorePayload] = useState<{
    fileName: string;
    exportedAt?: string;
    companyName?: string;
    settings: Record<string, any>;
    keyCount: number;
  } | null>(null);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

  // Settings Workbench UI Config
  const [isWorkbenchConfigOpen, setIsWorkbenchConfigOpen] = useState(false);
  const [settingsUiConfig, setSettingsUiConfig] = useState<SettingsUiConfig>(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_UI_STORAGE_KEY);
      if (saved) return { ...DEFAULT_SETTINGS_UI_CONFIG, ...JSON.parse(saved) };
    } catch (err) {
      console.debug('[Settings] failed to load UI config from storage:', err);
    }
    return DEFAULT_SETTINGS_UI_CONFIG;
  });
  const handleSaveSettingsUiConfig = (next: SettingsUiConfig) => {
    setSettingsUiConfig(next);
    try {
      localStorage.setItem(SETTINGS_UI_STORAGE_KEY, JSON.stringify(next));
    } catch (err) {
      console.debug('[Settings] failed to save UI config to storage:', err);
    }
  };

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(backupHistoryKey);
      setBackupHistory(saved ? JSON.parse(saved) : []);
    } catch {
      setBackupHistory([]);
    }
  }, [backupHistoryKey]);

  const [dynamicMenu, setDynamicMenu] = React.useState<MenuConfig | null>(() => {
    try {
      return erpService.getCachedMenuConfig();
    } catch {
      return null;
    }
  });

  React.useEffect(() => {
    const unsubscribe = erpService.subscribeToMenuConfig((config) => {
      if (config) {
        setDynamicMenu(config);
      }
    });
    return () => unsubscribe();
  }, []);

  const menuGroups = React.useMemo(() => {
    let rawGroups = [];
    if (!dynamicMenu) {
      rawGroups = NAV_ITEMS.map((group) => ({
        ...group,
        items: group.items.map((item) => ({
          ...item,
          icon: item.icon // Static items already have the component
        }))
      }));
    } else {
      rawGroups = dynamicMenu.groups.map(group => ({
        ...group,
        items: group.items.map(item => ({
          ...item,
          icon: LucideIcons[item.icon as keyof typeof LucideIcons] || LucideIcons.Package
        }))
      }));
    }

    // Merge groups by name to prevent duplicate sections and ensure unique keys
    const mergedGroupsMap = new Map<string, any>();
    rawGroups.forEach(g => {
      const existing = mergedGroupsMap.get(g.group);
      if (existing) {
        const existingItemIds = new Set(existing.items.map((i: any) => i.id));
        g.items.forEach((item: any) => {
          if (!existingItemIds.has(item.id)) {
            existing.items.push(item);
            existingItemIds.add(item.id);
          }
        });
      } else {
        mergedGroupsMap.set(g.group, { ...g, items: [...g.items] });
      }
    });

    return Array.from(mergedGroupsMap.values());
  }, [dynamicMenu]);

  // Sync local state when settings change (e.g. after registration or initial load)
  React.useEffect(() => {
    setLocalCompanyName(companyName || '');
    setLocalCompanyLogo(companyLogo || '');
    setLocalCompanyAddress(companyAddress || '');
    setLocalSlogan(slogan || '');
    setLocalPrintHeader(printHeader || '');
    setLocalPrintFooter(printFooter || '');
    setLocalPrintPhone(printPhone || '');
    setLocalPrintEmail(printEmail || '');
    setLocalPrintWebsite(printWebsite || '');
    setLocalShowPrintHeader(showPrintHeader ?? true);
    setLocalShowPrintPhone(showPrintPhone ?? true);
    setLocalShowPrintEmail(showPrintEmail ?? true);
    setLocalShowPrintWebsite(showPrintWebsite ?? true);
    setLocalShowPrintFooter(showPrintFooter ?? true);
    setLocalShowPrintItemLocation(showPrintItemLocation ?? true);
    setLocalShowPrintItemDescription(showPrintItemDescription ?? true);
    setLocalShowPrintNarration(showPrintNarration ?? true);
    setLocalShowPrintPartyName(showPrintPartyName ?? true);
    setLocalShowPrintPartyAddress(showPrintPartyAddress ?? true);
    setLocalShowPrintPartyPhone(showPrintPartyPhone ?? true);
    setLocalShowPrintPartyEmail(showPrintPartyEmail ?? true);
    setLocalShowPrintShipToName(showPrintShipToName ?? true);
    setLocalShowPrintShipToAddress(showPrintShipToAddress ?? true);
    setLocalShowPrintShipToPhone(showPrintShipToPhone ?? true);
    setLocalPrintShipToLabel(printShipToLabel === 'Delivery to' ? 'Delivery to' : 'Ship to');
    setLocalPrintSignature1(printSignature1 || '');
    setLocalPrintSignature2(printSignature2 || '');
    setLocalPrintSignature3(printSignature3 || '');
    setLocalShowSignature1(showSignature1 ?? true);
    setLocalShowSignature2(showSignature2 ?? true);
    setLocalShowSignature3(showSignature3 ?? true);
    setLocalSignatureAlignment(signatureAlignment || 'spread');
    setLocalFinancialYearStart(financialYearStart || '');
    setLocalDateFormat(dateFormat || 'DD-MM-YYYY');
    setLocalBaseCurrencySymbol(baseCurrencySymbol || '৳');
    setLocalTimezone(timezone || 'UTC+06:00 (Dhaka)');
    setLocalRefNoFormat(refNoFormat || 'SAL/{YEAR}/{NO}');
    setLocalShowFreeQty(showFreeQty ?? true);
    setLocalShowDiscPercent(showDiscPercent ?? true);
    setLocalShowTaxPercent(showTaxPercent ?? true);
    setLocalShowCurrency(showCurrency ?? true);
    setLocalShowExRate(showExRate ?? true);
    setLocalShowRunningBalance(showRunningBalance ?? true);
    setLocalShowMobileNav(showMobileNav ?? false);
    setLocalMobileBottomNavItems(mobileBottomNavItems || []);
    setLocalReportLayout(reportLayout || 'Layout 2');
    setLocalDashboardDesign(globalDashboardDesign || dashboardDesign || 'workbench');
    setLocalUIStyle(uiStyle || 'UI/UX 1');
    setLocalGlassBackground(glassBackground || 'aurora');
    setLocalCustomControlCenterTheme(customControlCenterTheme || 'emerald');
    setLocalSplashSubDesign(splashSubDesign || 'grid');
    setLocalSidebarDefaultExpanded(sidebarDefaultExpanded ?? true);
    setLocalShowScrollingBar(showScrollingBar ?? false);
    setLocalShowQuickActions(showQuickActions ?? true);
    setLocalDashboardQuickActions(dashboardQuickActions || ['voucher', 'item', 'ledger', 'godown', 'users']);
    setLocalDashboardCards(dashboardCards || ['revenue', 'profit', 'ledgers', 'stock']);
    setLocalEnglishFont(englishFont || 'Inter');
    setLocalBanglaFont(banglaFont || 'Hind Siliguri');
    setLocalMenuBarStyle(menuBarStyle || 'workbench');
    setLocalSidebarBgColor(sidebarBgColor || 'default');
    setLocalSidebarTextColor(sidebarTextColor || 'default');
    setLocalLayoutWidth(layoutWidth || 'constrained');
    setLocalNotifications(notifications);
    setLocalWhatsappTemplates(whatsappTemplates);
    setLocalSoundEnabled(soundEnabled ?? true);
    setLocalSoundVolume(soundVolume ?? 0.5);
    setLocalSoundScheme(soundScheme || 'system');
    setLocalSoundSuccess(soundSuccess || '');
    setLocalSoundError(soundError || '');
    setLocalSoundWarning(soundWarning || '');
    setLocalSoundDelete(soundDelete || '');
    setLocalSoundClick(soundClick || '');
    setLocalSoundNavigation(soundNavigation || '');
    setLocalTallyVaultEnabled(Boolean(tallyVaultEnabled));
    setLocalSecurityControlEnabled(securityControlEnabled ?? true);
    setLocalSmtp({
      enabled: Boolean(smtpEnabled),
      host: smtpHost || '',
      port: smtpPort || '587',
      user: smtpUser || '',
      fromName: smtpFromName || companyName || '',
    });
    setLocalDrive({
      enabled: Boolean(integrationGoogleDriveEnabled),
      folder: integrationGoogleDriveFolder || 'TallyFlow Backups',
    });
    setLocalSms({
      enabled: Boolean(integrationSmsGatewayEnabled),
      provider: integrationSmsProvider || 'SSLWireless',
      senderId: integrationSmsSenderId || '',
    });
  }, [
    companyName, companyLogo, companyAddress, slogan, printHeader, printFooter, printPhone,
    printEmail, printWebsite, showPrintHeader, showPrintPhone, showPrintEmail,
    showPrintWebsite, showPrintFooter, showPrintItemLocation, showPrintItemDescription, showPrintNarration,
    showPrintPartyName, showPrintPartyAddress, showPrintPartyPhone, showPrintPartyEmail,
    showPrintShipToName, showPrintShipToAddress, showPrintShipToPhone, printShipToLabel,
    printSignature1, printSignature2,
    printSignature3, showSignature1, showSignature2, showSignature3,
    signatureAlignment, financialYearStart,
    baseCurrencySymbol, timezone, refNoFormat, showFreeQty, showDiscPercent,
    showTaxPercent, showCurrency, showExRate, showRunningBalance, showMobileNav, mobileBottomNavItems,
    reportLayout, dashboardDesign, globalDashboardDesign, uiStyle, glassBackground,
    customControlCenterTheme, splashSubDesign, menuBarStyle, layoutWidth, sidebarDefaultExpanded,
    showScrollingBar, showQuickActions, dashboardQuickActions, dashboardCards, englishFont, banglaFont,
    notifications, whatsappTemplates, sidebarBgColor, sidebarTextColor,
    soundEnabled, soundVolume, soundScheme, soundSuccess, soundError, soundWarning, soundDelete, soundClick, soundNavigation,
    tallyVaultEnabled, securityControlEnabled, smtpEnabled, smtpHost, smtpPort, smtpUser, smtpFromName,
    integrationGoogleDriveEnabled, integrationGoogleDriveFolder, integrationSmsGatewayEnabled, integrationSmsProvider, integrationSmsSenderId
  ]);

  const handleSaveSounds = () => {
    updateUserSettings({
      soundEnabled: localSoundEnabled,
      soundVolume: localSoundVolume,
      soundScheme: localSoundScheme,
      soundSuccess: localSoundSuccess,
      soundError: localSoundError,
      soundWarning: localSoundWarning,
      soundDelete: localSoundDelete,
      soundClick: localSoundClick,
      soundNavigation: localSoundNavigation
    });
    showNotification(t('settingsWb.soundsSavedMsg'));
  };

  const handleSaveGeneral = () => {
    updateSettings({ 
      companyName: localCompanyName, 
      companyLogo: localCompanyLogo,
      companyAddress: localCompanyAddress,
      slogan: localSlogan,
      printPhone: localPrintPhone,
      printEmail: localPrintEmail,
      printWebsite: localPrintWebsite,
      financialYearStart: localFinancialYearStart,
      dateFormat: localDateFormat,
      baseCurrencySymbol: localBaseCurrencySymbol,
      timezone: localTimezone
    });
    showNotification(notifications.settingsUpdated);
  };

  const handleSaveReports = () => {
    updateSettings({
      reportLayout: localReportLayout,
    });
    showNotification(notifications.settingsUpdated);
  };

  const handleSaveUI = () => {
    const userPayload: Record<string, any> = {
      showQuickActions: localShowQuickActions,
      dashboardQuickActions: localDashboardQuickActions,
      dashboardCards: localDashboardCards,
      sidebarBgColor: localSidebarBgColor,
      sidebarTextColor: localSidebarTextColor,
      englishFont: localEnglishFont,
      banglaFont: localBanglaFont,
      layoutWidth: localLayoutWidth,
      sidebarDefaultExpanded: localSidebarDefaultExpanded,
      showScrollingBar: localShowScrollingBar,
    };
    const companyPayload: Record<string, any> = {
      showRunningBalance: localShowRunningBalance,
      showMobileNav: localShowMobileNav,
      mobileBottomNavItems: localMobileBottomNavItems,
      showScrollingBar: localShowScrollingBar,
      sidebarDefaultExpanded: localSidebarDefaultExpanded,
      layoutWidth: localLayoutWidth,
    };

    if (!systemMenuBarStyle) {
      userPayload.menuBarStyle = localMenuBarStyle;
      companyPayload.menuBarStyle = localMenuBarStyle;
    }
    if (!systemUiStyle) {
      userPayload.uiStyle = localUIStyle;
      userPayload.glassBackground = localGlassBackground;
      companyPayload.uiStyle = localUIStyle;
      companyPayload.glassBackground = localGlassBackground;
    }
    if (!globalDashboardDesign) {
      userPayload.dashboardDesign = localDashboardDesign;
      userPayload.customControlCenterTheme = localCustomControlCenterTheme;
      userPayload.splashSubDesign = localSplashSubDesign;
      companyPayload.dashboardDesign = localDashboardDesign;
      companyPayload.customControlCenterTheme = localCustomControlCenterTheme;
      companyPayload.splashSubDesign = localSplashSubDesign;
    }

    updateUserSettings(userPayload);
    updateSettings(companyPayload);
    showNotification(t('settingsWb.uiSavedMsg'));
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showNotification('Logo file is too large (max 5MB source file)', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        showNotification('Failed to read image file', 'error');
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const MAX_BYTES = 100 * 1024;
          const dimensions = [512, 360, 256, 192];
          const qualities = [0.85, 0.72, 0.58, 0.45];
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            if (dataUrl.length <= MAX_BYTES) {
              setLocalCompanyLogo(dataUrl);
            } else {
              showNotification('Logo could not be compressed below 100KB', 'error');
            }
            return;
          }

          let compressed = '';
          const isPngLike = file.type === 'image/png' || file.type === 'image/svg+xml' || file.type === 'image/webp';
          outer: for (const maxDim of dimensions) {
            const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
            canvas.width = Math.max(1, Math.round((img.width || maxDim) * scale));
            canvas.height = Math.max(1, Math.round((img.height || maxDim) * scale));

            if (isPngLike && maxDim === 512) {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              const pngOut = canvas.toDataURL('image/png');
              if (pngOut.length <= MAX_BYTES) {
                compressed = pngOut;
                break outer;
              }
            }

            for (const q of qualities) {
              if (isPngLike) {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                const webpOut = canvas.toDataURL('image/webp', q);
                if (webpOut.startsWith('data:image/webp') && webpOut.length <= MAX_BYTES) {
                  compressed = webpOut;
                  break outer;
                }
              }
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              const jpegOut = canvas.toDataURL('image/jpeg', q);
              if (jpegOut.length <= MAX_BYTES) {
                compressed = jpegOut;
                break outer;
              }
            }
          }

          if (!compressed || compressed.length > MAX_BYTES) {
            showNotification('Logo image could not be compressed under 100KB. Please choose a smaller image.', 'error');
            return;
          }
          setLocalCompanyLogo(compressed);
        } catch {
          showNotification('Failed to process logo image', 'error');
        }
      };
      img.onerror = () => {
        showNotification('Invalid image file', 'error');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSavePrint = () => {
    updateSettings({ 
      printHeader: localPrintHeader, 
      printFooter: localPrintFooter,
      printPhone: localPrintPhone,
      printEmail: localPrintEmail,
      printWebsite: localPrintWebsite,
      showPrintHeader: localShowPrintHeader,
      showPrintPhone: localShowPrintPhone,
      showPrintEmail: localShowPrintEmail,
      showPrintWebsite: localShowPrintWebsite,
      showPrintFooter: localShowPrintFooter,
      showPrintItemLocation: localShowPrintItemLocation,
      showPrintItemDescription: localShowPrintItemDescription,
      showPrintNarration: localShowPrintNarration,
      showPrintPartyName: localShowPrintPartyName,
      showPrintPartyAddress: localShowPrintPartyAddress,
      showPrintPartyPhone: localShowPrintPartyPhone,
      showPrintPartyEmail: localShowPrintPartyEmail,
      showPrintShipToName: localShowPrintShipToName,
      showPrintShipToAddress: localShowPrintShipToAddress,
      showPrintShipToPhone: localShowPrintShipToPhone,
      printShipToLabel: localPrintShipToLabel,
      printSignature1: localPrintSignature1,
      printSignature2: localPrintSignature2,
      printSignature3: localPrintSignature3,
      showSignature1: localShowSignature1,
      showSignature2: localShowSignature2,
      showSignature3: localShowSignature3,
      signatureAlignment: localSignatureAlignment as any,
    });
    showNotification(notifications.settingsUpdated);
  };

  const handleSaveVoucher = () => {
    updateSettings({ 
      refNoFormat: localRefNoFormat,
      showFreeQty: localShowFreeQty,
      showDiscPercent: localShowDiscPercent,
      showTaxPercent: localShowTaxPercent,
      showCurrency: localShowCurrency,
      showExRate: localShowExRate
    });
    showNotification(notifications.settingsUpdated);
  };

  const handleSaveNotifications = () => {
    updateSettings({ notifications: localNotifications });
    showNotification(notifications.settingsUpdated);
  };

  const handleSaveWhatsApp = () => {
    updateSettings({ whatsappTemplates: localWhatsappTemplates });
    showNotification(notifications.settingsUpdated);
  };

  const toggleFeature = (id: string) => {
    const updatedFeatures = features.map(f => f.id === id ? { ...f, enabled: !f.enabled } : f);
    updateSettings({ features: updatedFeatures });
    showNotification(notifications.settingsUpdated);
  };

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const deleteConfirmBtnRef = useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!showDeleteConfirm) return;
    const raf = requestAnimationFrame(() => {
      deleteConfirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const active = document.activeElement as HTMLElement | null;
        if (active?.dataset?.confirmCancel === 'true') return;
        e.preventDefault();
        e.stopPropagation();
        deleteConfirmBtnRef.current?.click();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showDeleteConfirm]);

  const appendBackupHistory = (entry: Omit<BackupHistoryEntry, 'id' | 'timestamp'>) => {
    const nextEntry: BackupHistoryEntry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toLocaleString(language === 'bn' ? 'bn-BD' : 'en-US'),
      ...entry,
    };
    setBackupHistory(prev => {
      const next = [nextEntry, ...prev].slice(0, 25);
      try {
        localStorage.setItem(backupHistoryKey, JSON.stringify(next));
      } catch (err) {
        console.debug('[Settings] failed to persist backup history:', err);
      }
      return next;
    });
  };

  const handleDownloadJsonBackup = async () => {
    try {
      const companyId = user?.companyId || '';
      const readLocalCache = (col: string) => {
        if (!companyId) return [];
        try {
          const raw = localStorage.getItem(`col_cache_${col}_${companyId}`);
          if (!raw) return [];
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed?.data) ? parsed.data : (Array.isArray(parsed) ? parsed : []);
        } catch (err) {
          console.debug(`[Settings:backup] cache read skipped for ${col}:`, err);
          return [];
        }
      };

      const settingsSnapshot = {
        companyName: localCompanyName,
        companyAddress: localCompanyAddress,
        slogan: localSlogan,
        financialYearStart: localFinancialYearStart,
        dateFormat: localDateFormat,
        baseCurrencySymbol: localBaseCurrencySymbol,
        timezone: localTimezone,
        refNoFormat: localRefNoFormat,
        showFreeQty: localShowFreeQty,
        showDiscPercent: localShowDiscPercent,
        showTaxPercent: localShowTaxPercent,
        showCurrency: localShowCurrency,
        showExRate: localShowExRate,
        showRunningBalance: localShowRunningBalance,
        printHeader: localPrintHeader,
        printFooter: localPrintFooter,
        printPhone: localPrintPhone,
        printEmail: localPrintEmail,
        printWebsite: localPrintWebsite,
        showPrintHeader: localShowPrintHeader,
        showPrintPhone: localShowPrintPhone,
        showPrintEmail: localShowPrintEmail,
        showPrintWebsite: localShowPrintWebsite,
        showPrintFooter: localShowPrintFooter,
        showPrintPartyName: localShowPrintPartyName,
        showPrintPartyAddress: localShowPrintPartyAddress,
        showPrintPartyPhone: localShowPrintPartyPhone,
        showPrintPartyEmail: localShowPrintPartyEmail,
        showPrintShipToName: localShowPrintShipToName,
        showPrintShipToAddress: localShowPrintShipToAddress,
        showPrintShipToPhone: localShowPrintShipToPhone,
        printShipToLabel: localPrintShipToLabel,
        printSignature1: localPrintSignature1,
        printSignature2: localPrintSignature2,
        printSignature3: localPrintSignature3,
        showSignature1: localShowSignature1,
        showSignature2: localShowSignature2,
        showSignature3: localShowSignature3,
        signatureAlignment: localSignatureAlignment,
        notifications: localNotifications,
        whatsappTemplates: localWhatsappTemplates,
        tallyVaultEnabled: localTallyVaultEnabled,
        securityControlEnabled: localSecurityControlEnabled,
        smtpEnabled: localSmtp.enabled,
        smtpHost: localSmtp.host,
        smtpPort: localSmtp.port,
        smtpUser: localSmtp.user,
        smtpFromName: localSmtp.fromName,
        integrationGoogleDriveEnabled: localDrive.enabled,
        integrationGoogleDriveFolder: localDrive.folder,
        integrationSmsGatewayEnabled: localSms.enabled,
        integrationSmsProvider: localSms.provider,
        integrationSmsSenderId: localSms.senderId,
        features,
      };

      const cachedLedgers = readLocalCache('ledgers');
      const cachedItems = readLocalCache('items');
      const cachedGodowns = readLocalCache('godowns');
      const cachedEmployees = readLocalCache('employees');

      const archive = {
        schema: 'tallyflow-erp-backup-v1',
        exportedAt: new Date().toISOString(),
        exportedBy: user?.email || '',
        company: {
          id: company?.id || companyId,
          name: company?.name || localCompanyName,
          subscriptionStatus: company?.subscriptionStatus,
          planId: company?.planId,
        },
        settings: settingsSnapshot,
        cachedDataSnapshot: {
          ledgersCount: cachedLedgers.length,
          itemsCount: cachedItems.length,
          godownsCount: cachedGodowns.length,
          employeesCount: cachedEmployees.length,
          ledgers: cachedLedgers,
          items: cachedItems,
          godowns: cachedGodowns,
          employees: cachedEmployees,
        },
      };

      const jsonString = JSON.stringify(archive, null, 2);
      const safeName = (localCompanyName || 'Company').replace(/[^a-zA-Z0-9_-]/g, '_');
      const dateStr = new Date().toISOString().slice(0, 10);
      const backupFileName = `TallyFlow_Backup_${safeName}_${dateStr}.json`;
      const exportResult = await desktopService.exportLocalBackup(backupFileName, jsonString);
      if (!exportResult.success) {
        throw new Error(exportResult.error || 'Failed to save backup file');
      }

      const sizeKb = Math.max(1, Math.round(jsonString.length / 1024));
      appendBackupHistory({
        type: 'JSON Settings & Cache Snapshot',
        format: 'JSON',
        status: 'Success',
        detail: `${sizeKb} KB (${exportResult.filePath || desktopService.getPlatform()})`,
      });
      showNotification(t('settingsWb.backupDownloaded'), 'success');
    } catch (err) {
      console.error('JSON backup error:', err);
      showNotification('Failed to generate JSON backup.', 'error');
    }
  };

  const handleDownloadExcelBackup = () => {
    try {
      const headers = ['Category', 'Setting Key', 'Current Value'];
      const rows = [
        { Category: 'Organization', 'Setting Key': 'Company Name', 'Current Value': localCompanyName || '—' },
        { Category: 'Organization', 'Setting Key': 'Address', 'Current Value': localCompanyAddress || '—' },
        { Category: 'Organization', 'Setting Key': 'Base Currency', 'Current Value': localBaseCurrencySymbol || '৳' },
        { Category: 'Organization', 'Setting Key': 'Date Format', 'Current Value': localDateFormat },
        { Category: 'Organization', 'Setting Key': 'Financial Year Start', 'Current Value': localFinancialYearStart || '—' },
        { Category: 'Voucher', 'Setting Key': 'Ref No Format', 'Current Value': localRefNoFormat },
        { Category: 'Voucher', 'Setting Key': 'Show Free Qty', 'Current Value': localShowFreeQty ? 'Yes' : 'No' },
        { Category: 'Voucher', 'Setting Key': 'Show Discount %', 'Current Value': localShowDiscPercent ? 'Yes' : 'No' },
        { Category: 'Voucher', 'Setting Key': 'Show Tax %', 'Current Value': localShowTaxPercent ? 'Yes' : 'No' },
        { Category: 'Security', 'Setting Key': 'TallyVault Encryption', 'Current Value': localTallyVaultEnabled ? 'Enabled' : 'Disabled' },
        { Category: 'Security', 'Setting Key': 'Role Security Control', 'Current Value': localSecurityControlEnabled ? 'Enabled' : 'Disabled' },
        { Category: 'Integrations', 'Setting Key': 'SMTP Delivery', 'Current Value': localSmtp.enabled ? `${localSmtp.host}:${localSmtp.port}` : 'Disabled' },
        { Category: 'Integrations', 'Setting Key': 'Google Drive Sync', 'Current Value': localDrive.enabled ? localDrive.folder : 'Disabled' },
        { Category: 'Integrations', 'Setting Key': 'SMS Gateway', 'Current Value': localSms.enabled ? localSms.provider : 'Disabled' },
        ...features.map(f => ({
          Category: 'F11 Feature',
          'Setting Key': f.label || f.id,
          'Current Value': f.enabled ? 'Enabled' : 'Disabled',
        })),
      ];
      const dateStr = new Date().toISOString().slice(0, 10);
      exportStructuredExcel({
        fileName: `Company_Settings_Summary_${dateStr}`,
        sheetName: 'Settings Snapshot',
        title: `${localCompanyName || 'Company'} - Settings Backup Summary`,
        subtitle: `Exported on ${dateStr}`,
        headers,
        rows,
        settings: settingsContext,
        company,
      });
      appendBackupHistory({
        type: 'Excel Settings Summary',
        format: 'XLSX',
        status: 'Success',
        detail: `${rows.length} entries`,
      });
      showNotification(t('settingsWb.backupDownloaded'), 'success');
    } catch (err) {
      console.error('Excel backup error:', err);
      showNotification('Failed to export Excel summary.', 'error');
    }
  };

  const handleRestoreFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed || typeof parsed !== 'object' || !parsed.settings || typeof parsed.settings !== 'object') {
          showNotification(t('settingsWb.restoreInvalid'), 'error');
          return;
        }
        const allowedKeys = new Set([
          'companyName', 'companyAddress', 'slogan', 'financialYearStart', 'dateFormat',
          'baseCurrencySymbol', 'timezone', 'refNoFormat', 'showFreeQty', 'showDiscPercent',
          'showTaxPercent', 'showCurrency', 'showExRate', 'showRunningBalance',
          'printHeader', 'printFooter', 'printPhone', 'printEmail', 'printWebsite',
          'showPrintHeader', 'showPrintPhone', 'showPrintEmail', 'showPrintWebsite', 'showPrintFooter',
          'showPrintPartyName', 'showPrintPartyAddress', 'showPrintPartyPhone', 'showPrintPartyEmail',
          'showPrintShipToName', 'showPrintShipToAddress', 'showPrintShipToPhone', 'printShipToLabel',
          'printSignature1', 'printSignature2', 'printSignature3', 'showSignature1', 'showSignature2',
          'showSignature3', 'signatureAlignment', 'notifications', 'whatsappTemplates',
          'tallyVaultEnabled', 'securityControlEnabled', 'smtpEnabled', 'smtpHost', 'smtpPort',
          'smtpUser', 'smtpFromName', 'integrationGoogleDriveEnabled', 'integrationGoogleDriveFolder',
          'integrationSmsGatewayEnabled', 'integrationSmsProvider', 'integrationSmsSenderId', 'features',
        ]);
        const filteredSettings: Record<string, any> = {};
        Object.entries(parsed.settings).forEach(([k, v]) => {
          if (allowedKeys.has(k) && v !== undefined) {
            filteredSettings[k] = v;
          }
        });
        const keyCount = Object.keys(filteredSettings).length;
        if (keyCount === 0) {
          showNotification(t('settingsWb.restoreInvalid'), 'error');
          return;
        }
        setPendingRestorePayload({
          fileName: file.name,
          exportedAt: parsed.exportedAt,
          companyName: parsed.company?.name || parsed.settings?.companyName,
          settings: filteredSettings,
          keyCount,
        });
        setIsRestoreModalOpen(true);
      } catch {
        showNotification(t('settingsWb.restoreInvalid'), 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestorePayload) return;
    setIsRestoring(true);
    try {
      await updateSettings(pendingRestorePayload.settings);
      appendBackupHistory({
        type: 'Settings Restore',
        format: 'JSON',
        status: 'Success',
        detail: `${pendingRestorePayload.keyCount} settings`,
      });
      setIsRestoreModalOpen(false);
      setPendingRestorePayload(null);
      showNotification(t('settingsWb.restoreSuccess'), 'success');
    } catch (err) {
      console.error('Restore settings error:', err);
      showNotification('Failed to apply restored settings.', 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  const handleClearBackupHistory = () => {
    setBackupHistory([]);
    try {
      localStorage.removeItem(backupHistoryKey);
    } catch (err) {
      console.debug('[Settings] failed to clear backup history:', err);
    }
  };

  const handleToggleTallyVault = async () => {
    const next = !localTallyVaultEnabled;
    setLocalTallyVaultEnabled(next);
    await updateSettings({ tallyVaultEnabled: next });
    showNotification(notifications.settingsUpdated);
  };

  const handleToggleSecurityControl = async () => {
    const next = !localSecurityControlEnabled;
    setLocalSecurityControlEnabled(next);
    await updateSettings({ securityControlEnabled: next });
    showNotification(notifications.settingsUpdated);
  };

  const handleSaveSmtpConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      smtpEnabled: localSmtp.enabled,
      smtpHost: localSmtp.host.trim(),
      smtpPort: localSmtp.port.trim() || '587',
      smtpUser: localSmtp.user.trim(),
      smtpFromName: localSmtp.fromName.trim(),
    });
    setIsSmtpModalOpen(false);
    showNotification(notifications.settingsUpdated);
  };

  const handleSaveDriveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      integrationGoogleDriveEnabled: localDrive.enabled,
      integrationGoogleDriveFolder: localDrive.folder.trim() || 'TallyFlow Backups',
    });
    setIsDriveModalOpen(false);
    showNotification(notifications.settingsUpdated);
  };

  const handleSaveSmsConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      integrationSmsGatewayEnabled: localSms.enabled,
      integrationSmsProvider: localSms.provider.trim() || 'SSLWireless',
      integrationSmsSenderId: localSms.senderId.trim(),
    });
    setIsSmsModalOpen(false);
    showNotification(notifications.settingsUpdated);
  };

  const handleChangePassword = async () => {
    if (!user?.email) return;
    try {
      await erpService.adminResetPassword(user.uid, user.email);
      showNotification('Password reset email sent to ' + user.email);
    } catch (error) {
      console.error('Error sending reset email:', error);
      showNotification('Failed to send reset email.');
    }
  };

  const handleDeleteAccount = async () => {
    if (!user?.uid) return;
    if (isFounder || user.email?.toLowerCase() === 'sapientman46@gmail.com') {
      showNotification(t('settingsWb.founderDeleteBlocked'), 'error');
      setShowDeleteConfirm(false);
      return;
    }
    setIsDeleting(true);
    try {
      await erpService.deleteUserAccount(user.uid);
      await logout();
      navigate('/login');
      showNotification('Account and all associated data deleted successfully.');
    } catch (error: any) {
      console.error('Error deleting account:', error);
      const errorMessage = error.message?.includes('re-authenticate') 
        ? error.message 
        : 'Failed to delete account. You may need to re-login to perform this sensitive action.';
      showNotification(errorMessage, 'error');
      setShowDeleteConfirm(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const resolvedPlan = React.useMemo<SubscriptionPlan | undefined>(() => {
    if (subscriptionHookPlan) return subscriptionHookPlan;
    if (company?.planId) {
      const exactMatch = subscriptionPlans.find(
        (p) => p.id === company.planId || p.name?.toLowerCase() === String(company.planId).toLowerCase()
      );
      if (exactMatch) return exactMatch;
    }
    if (
      company?.planId ||
      company?.subscriptionStatus === 'active' ||
      company?.subscriptionStatus === 'trial'
    ) {
      const rawId = String(company?.planId || company?.planType || 'platinum').trim();
      const lower = rawId.toLowerCase();
      const inferredTier = lower.includes('plat')
        ? 4
        : lower.includes('gold')
          ? 3
          : lower.includes('silv')
            ? 2
            : lower.includes('free') || lower.includes('basic')
              ? 1
              : 4;
      const fallbackName =
        rawId.length > 0
          ? `${rawId.charAt(0).toUpperCase()}${rawId.slice(1).replace(/[_-]+/g, ' ')} Plan`
          : t('subscription.active');
      const fallbackFeatures =
        inferredTier >= 3
          ? Array.from(new Set(['acc', 'inv', 'pay', 'ord', 'mac', 'adv_reports', 'insights', 'tax', 'crm', 'scm', 'inv_adv', 'data', 'ai', ...(company?.extraFeatures || [])]))
          : Array.from(new Set(company?.extraFeatures || []));
      return {
        id: company?.planId || lower,
        name: fallbackName,
        tier: inferredTier,
        description: t('settingsWb.subscriptionSubtitle'),
        priceMonthly: 0,
        priceYearly: 0,
        features: fallbackFeatures,
        limits: {
          vouchers: -1,
          items: -1,
          ledgers: -1,
          users: -1,
          godowns: -1,
          multiCurrency: inferredTier >= 3,
          rolePermissions: inferredTier >= 2,
          ...(company?.customLimits || {}),
        },
        supportType: inferredTier >= 3 ? 'Dedicated Manager' : 'Email',
        supportHours: '24/7',
        setupFee: 0,
        trainingIncluded: inferredTier >= 4,
        customDomain: inferredTier >= 4,
        customReports: inferredTier >= 3,
        apiAccess: inferredTier >= 3,
        createdAt: null,
      };
    }
    return undefined;
  }, [subscriptionHookPlan, subscriptionPlans, company, t]);

  const featureLabelLookup = React.useMemo(() => {
    const map = new Map<string, string>();
    const broadIds = [
      'acc', 'inv', 'pay', 'ord', 'mac', 'adv_reports', 'insights',
      'tax', 'crm', 'scm', 'inv_adv', 'data', 'ai', 'reports', 'multi_user', 'support', 'custom_dev',
    ];
    broadIds.forEach((id) => {
      const translated = t(`settingsWb.feat.${id}`);
      if (translated && translated !== `settingsWb.feat.${id}`) {
        map.set(id, translated);
      }
    });
    AVAILABLE_FEATURES.forEach((f) => {
      const translated = t(`settingsWb.feat.${f.id}`);
      if (translated && translated !== `settingsWb.feat.${f.id}`) {
        map.set(f.id, translated);
      } else if (f.label) {
        map.set(f.id, f.label);
      }
    });
    appFeatures.forEach((cat) => {
      (cat.features || []).forEach((f) => {
        const translated = t(`settingsWb.feat.${f.id}`);
        if (translated && translated !== `settingsWb.feat.${f.id}`) {
          map.set(f.id, translated);
        } else if (f.label) {
          map.set(f.id, f.label);
        }
      });
    });
    return map;
  }, [appFeatures, t]);

  const visibleCompanyFeatures = React.useMemo(
    () =>
      (features || []).filter((f) => {
        if (!f) return false;
        const id = String(f.id || '').trim().toLowerCase();
        const label = String(f.label || '').trim().toLowerCase();
        if (!id && !label) return false;
        if (id === 'curr' || label === 'curr') return false;
        return true;
      }),
    [features]
  );

  const subscriptionFeaturesList = React.useMemo(() => {
    if (!resolvedPlan) return [];
    const mergedIds = Array.from(
      new Set([...(resolvedPlan.features || []), ...(company?.extraFeatures || [])])
    );
    return mergedIds.map((fId) => {
      const mapped = featureLabelLookup.get(fId);
      const fallback = fId
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
      return {
        id: fId,
        label: mapped || fallback,
      };
    });
  }, [resolvedPlan, company?.extraFeatures, featureLabelLookup]);

  const companyExpiryText = React.useMemo(() => {
    try {
      if (!company?.expiryDate) return t('subscription.noExpiry');
      const d = ensureDate(company.expiryDate);
      if (isNaN(d.getTime())) return t('subscription.noExpiry');
      return format(d, 'dd MMM yyyy');
    } catch {
      return t('subscription.noExpiry');
    }
  }, [company?.expiryDate, t]);

  const companyPeriodInfo = React.useMemo(
    () => erpService.resolveCompanyPeriodInfo(company),
    [company]
  );

  const companyCreatedText = React.useMemo(
    () =>
      formatOptionalDate(
        companyPeriodInfo.companyCreatedAt ||
          settingsContext.companyCreatedAt ||
          company?.createdAt ||
          company?.created_at
      ) || '—',
    [companyPeriodInfo.companyCreatedAt, settingsContext.companyCreatedAt, company?.createdAt, company?.created_at]
  );

  const companyCreatedByText = React.useMemo(() => {
    const rawCreator = company?.createdBy || settingsContext.companyCreatedBy;
    if (!rawCreator) return '—';
    if (user?.uid && rawCreator === user.uid) {
      return user.displayName || user.email || rawCreator;
    }
    return rawCreator;
  }, [company?.createdBy, settingsContext.companyCreatedBy, user?.uid, user?.displayName, user?.email]);

  const booksBeginningText = React.useMemo(
    () =>
      formatOptionalDate(
        companyPeriodInfo.booksBeginningFrom ||
          settingsContext.booksBeginningFrom ||
          localFinancialYearStart
      ) || '—',
    [companyPeriodInfo.booksBeginningFrom, settingsContext.booksBeginningFrom, localFinancialYearStart]
  );

  const companySubscriptionPeriodText = React.useMemo(
    () =>
      formatOptionalDateRange(
        companyPeriodInfo.subscriptionStartDate,
        companyPeriodInfo.subscriptionEndDate,
        { openEndLabel: t('subscription.noExpiry') }
      ),
    [companyPeriodInfo.subscriptionStartDate, companyPeriodInfo.subscriptionEndDate, t]
  );

  const companyRemainingDays = companyPeriodInfo.daysRemaining;

  const companyRemainingDaysText = React.useMemo(() => {
    if (companyRemainingDays === null) return t('subscription.noExpiry');
    if (companyRemainingDays > 0) return t('subscription.daysLeftCount', { count: companyRemainingDays });
    if (companyRemainingDays === 0) return t('subscription.expiresToday');
    return t('subscription.expiredAgo', { count: Math.abs(companyRemainingDays) });
  }, [companyRemainingDays, t]);

  const tabs = [
    { id: 'company', label: t('settings.companyInfo'), icon: Building2 },
    { id: 'features', label: t('settings.f11Features'), icon: Database },
    { id: 'ui', label: t('settings.uiCustomization'), icon: SettingsIcon },
    { id: 'sounds', label: t('settingsWb.soundsTitle'), icon: Volume2 },
    { id: 'voucher', label: t('settings.voucherSettings'), icon: Database },
    { id: 'print', label: t('settings.printSettings'), icon: Printer },
    { id: 'reports', label: t('settings.reportSettings'), icon: ClipboardList },
    { id: 'security', label: t('settings.security'), icon: Shield },
    { id: 'subscription', label: t('nav.subscription'), icon: CreditCard },
    { id: 'notifications', label: t('settings.notifications'), icon: Bell },
    { id: 'whatsapp', label: t('settings.whatsappTemplates'), icon: MessageSquare },
    { id: 'integrations', label: t('settings.integrations'), icon: Globe },
    { id: 'backup', label: t('settings.backupExport'), icon: Download },
    { id: 'shortcuts', label: t('settings.shortcuts'), icon: Keyboard },
  ];

  const activeTabSaveConfig = React.useMemo<{ fn: () => void | Promise<void>; label: string } | null>(() => {
    switch (activeTab) {
      case 'company':
        return { fn: handleSaveGeneral, label: t('settings.save') };
      case 'ui':
        return { fn: handleSaveUI, label: t('settings.save') };
      case 'sounds':
        return { fn: handleSaveSounds, label: t('settingsWb.saveAudio') };
      case 'voucher':
        return { fn: handleSaveVoucher, label: t('settings.save') };
      case 'print':
        return { fn: handleSavePrint, label: t('settings.save') };
      case 'reports':
        return { fn: handleSaveReports, label: t('settings.save') };
      case 'notifications':
        return { fn: handleSaveNotifications, label: t('settings.save') };
      case 'whatsapp':
        return { fn: handleSaveWhatsApp, label: t('settingsWb.saveTemplates') };
      default:
        return null;
    }
  }, [
    activeTab,
    t,
    localCompanyName, localCompanyLogo, localCompanyAddress, localSlogan,
    localPrintPhone, localPrintEmail, localPrintWebsite, localFinancialYearStart,
    localDateFormat, localBaseCurrencySymbol, localTimezone,
    localShowQuickActions, localDashboardQuickActions, localDashboardCards,
    localSidebarBgColor, localSidebarTextColor, localEnglishFont, localBanglaFont,
    localLayoutWidth, localSidebarDefaultExpanded, localShowScrollingBar,
    localShowRunningBalance, localShowMobileNav, localMobileBottomNavItems,
    localMenuBarStyle, localUIStyle, localGlassBackground, localDashboardDesign,
    localCustomControlCenterTheme, localSplashSubDesign,
    localSoundEnabled, localSoundVolume, localSoundScheme, localSoundSuccess,
    localSoundError, localSoundWarning, localSoundDelete, localSoundClick, localSoundNavigation,
    localRefNoFormat, localShowFreeQty, localShowDiscPercent, localShowTaxPercent,
    localShowCurrency, localShowExRate,
    localPrintHeader, localPrintFooter, localShowPrintHeader, localShowPrintPhone,
    localShowPrintEmail, localShowPrintWebsite, localShowPrintFooter,
    localShowPrintItemLocation, localShowPrintItemDescription, localShowPrintNarration,
    localShowPrintPartyName, localShowPrintPartyAddress, localShowPrintPartyPhone, localShowPrintPartyEmail,
    localShowPrintShipToName, localShowPrintShipToAddress, localShowPrintShipToPhone, localPrintShipToLabel,
    localPrintSignature1, localPrintSignature2, localPrintSignature3,
    localShowSignature1, localShowSignature2, localShowSignature3, localSignatureAlignment,
    localReportLayout, localNotifications, localWhatsappTemplates,
  ]);

  const handleSaveActiveTab = async () => {
    if (!activeTabSaveConfig || isSavingActive) return;
    setIsSavingActive(true);
    try {
      await Promise.resolve(activeTabSaveConfig.fn());
    } finally {
      setIsSavingActive(false);
    }
  };

  if (!canAccessSettings) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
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

  const renderTabPanels = () => (
    <>
            {activeTab === 'voucher' && (
              <div className="space-y-8">
                <div className="space-y-4">
                   <div className="flex justify-between items-center border-b border-border pb-2">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">{t('settings.voucherConfiguration')}</h3>
                  </div>
                  <div className="space-y-3">
                    <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">{t('settings.fieldVisibility')}</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground uppercase leading-snug">{t('settings.showFreeQty')}</h4>
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">{t('settings.showFreeQtyDesc')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLocalShowFreeQty(!localShowFreeQty)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowFreeQty ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowFreeQty ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground uppercase leading-snug">{t('settings.showDiscPercent')}</h4>
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">{t('settings.showDiscPercentDesc')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLocalShowDiscPercent(!localShowDiscPercent)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowDiscPercent ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowDiscPercent ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground uppercase leading-snug">{t('settings.showTaxPercent')}</h4>
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">{t('settings.showTaxPercentDesc')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLocalShowTaxPercent(!localShowTaxPercent)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowTaxPercent ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowTaxPercent ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground uppercase leading-snug">{t('settings.showCurrency')}</h4>
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">{t('settings.showCurrencyDesc')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLocalShowCurrency(!localShowCurrency)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowCurrency ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowCurrency ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground uppercase leading-snug">{t('settings.showExRate')}</h4>
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">{t('settings.showExRateDesc')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLocalShowExRate(!localShowExRate)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowExRate ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowExRate ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'company' && (
              <div className="space-y-8">
                <div className="space-y-4">
                  <div className="flex justify-between items-center border-b border-border pb-2">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">{t('settings.companyInfo')}</h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <label className="text-[10px] text-gray-500 uppercase">{t('settings.companyName')}</label>
                        <input 
                          type="text" 
                          value={localCompanyName || ''} 
                          onChange={(e) => setLocalCompanyName(e.target.value)}
                          className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                        />
                      </div>
                      <div className="space-y-4 p-4 bg-foreground/5 border border-border rounded-lg">
                        <div className="flex items-center justify-between">
                          <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('settings.companyLogo')}</label>
                          {localCompanyLogo && (
                            <button 
                              onClick={() => setLocalCompanyLogo('')}
                              className="text-[9px] text-rose-500 uppercase font-bold hover:underline"
                            >
                              {t('settings.removeLogo')}
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-6">
                          <div className="relative group">
                            <div className="w-24 h-24 border-2 border-dashed border-border rounded-xl flex items-center justify-center bg-background overflow-hidden transition-all group-hover:border-primary">
                              <ResilientImage
                                src={localCompanyLogo}
                                alt="Logo"
                                className="w-full h-full object-contain p-2"
                                fallbackClassName="w-full h-full border-0 rounded-none"
                                compact
                              />
                            </div>
                            <label className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer rounded-xl">
                              <Upload className="w-6 h-6 text-white" />
                              <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                            </label>
                          </div>
                          <div className="flex-1 space-y-2">
                            <h4 className="text-xs font-bold uppercase tracking-widest">Upload Brand Identity</h4>
                            <p className="text-[10px] text-gray-500 leading-relaxed">
                              Your logo will be displayed in the sidebar, reports, and mobile navigation. 
                              <br />
                              <span className="text-primary font-bold">Recommended:</span> Square PNG/SVG, max 1MB.
                            </p>
                            <button 
                              onClick={() => document.getElementById('logo-upload')?.click()}
                              className="px-4 py-2 bg-foreground/5 border border-border text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/10 transition-all"
                            >
                              Select File
                            </button>
                            <input id="logo-upload" type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                            
                            <div className="pt-2 space-y-1">
                              <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">Or Logo URL</label>
                              <input 
                                type="text"
                                value={localCompanyLogo.startsWith('data:') ? '' : localCompanyLogo}
                                onChange={(e) => setLocalCompanyLogo(e.target.value)}
                                placeholder="https://example.com/logo.png"
                                className="w-full bg-background border border-border text-foreground p-2 text-[10px] outline-none focus:border-foreground"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <label className="text-[10px] text-gray-500 uppercase">{t('settings.companySlogan')}</label>
                      <input 
                        type="text" 
                        value={localSlogan || ''} 
                        onChange={(e) => setLocalSlogan(e.target.value)}
                        placeholder="e.g. Enterprise ERP Solution"
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                      />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <label className="text-[10px] text-gray-500 uppercase">{t('settings.companyAddress')}</label>
                      <textarea 
                        value={localCompanyAddress || ''} 
                        onChange={(e) => setLocalCompanyAddress(e.target.value)}
                        rows={2}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground resize-none" 
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase">{t('common.phone')}</label>
                      <input 
                        type="text" 
                        value={localPrintPhone || ''} 
                        onChange={(e) => setLocalPrintPhone(e.target.value)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase">{t('common.email')}</label>
                      <input 
                        type="email" 
                        value={localPrintEmail || ''} 
                        onChange={(e) => setLocalPrintEmail(e.target.value)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase">{t('common.website')}</label>
                      <input 
                        type="text" 
                        value={localPrintWebsite || ''} 
                        onChange={(e) => setLocalPrintWebsite(e.target.value)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase">{t('settings.financialYearStart')}</label>
                      <DateInput
                        value={localFinancialYearStart}
                        onChange={setLocalFinancialYearStart}
                        ariaLabel={t('settings.financialYearStart')}
                        inputClassName="w-full bg-background border border-border text-foreground p-3 h-[46px] rounded-none text-sm outline-none focus:border-foreground"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase">{t('settings.systemDateFormat')}</label>
                      <select 
                        value={localDateFormat}
                        onChange={(e) => setLocalDateFormat(e.target.value)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                      >
                        <option value="DD-MM-YYYY">DD-MM-YYYY (e.g. 20-04-2026)</option>
                        <option value="MM-DD-YYYY">MM-DD-YYYY (e.g. 04-20-2026)</option>
                        <option value="YYYY-MM-DD">YYYY-MM-DD (e.g. 2026-04-20)</option>
                        <option value="DD/MM/YYYY">DD/MM/YYYY (e.g. 20/04/2026)</option>
                        <option value="MM/DD/YYYY">MM/DD/YYYY (e.g. 04/20/2026)</option>
                        <option value="DD.MM.YYYY">DD.MM.YYYY (e.g. 20.04.2026)</option>
                      </select>
                      <p className="text-[9px] text-gray-500 uppercase italic">{t('settings.systemDateFormatDesc')}</p>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase">{t('settings.baseCurrencySymbol') || 'Base Currency Symbol'}</label>
                      <select
                        value={localBaseCurrencySymbol}
                        onChange={(e) => setLocalBaseCurrencySymbol(e.target.value)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                      >
                        <option value="৳">BDT (৳)</option>
                        <option value="$">Dollar ($)</option>
                        <option value="₹">Indian Rupee (₹)</option>
                        <option value="€">Euro (€)</option>
                        <option value="£">Pound (£)</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase">{t('settings.timezone') || 'Timezone'}</label>
                      <select
                        value={localTimezone}
                        onChange={(e) => setLocalTimezone(e.target.value)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                      >
                        <option value="UTC+06:00 (Dhaka)">UTC+06:00 (Dhaka)</option>
                        <option value="UTC+05:30 (Kolkata)">UTC+05:30 (Kolkata)</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
              <div className="pt-6 border-t border-border space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  {t('settingsWb.orgMetadataSection')}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-3 bg-foreground/5 border border-border space-y-1">
                    <div className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                      {t('settingsWb.companyCreatedAt')}
                    </div>
                    <div className="text-sm font-semibold text-foreground tabular-nums">
                      {companyCreatedText}
                    </div>
                  </div>
                  <div className="p-3 bg-foreground/5 border border-border space-y-1">
                    <div className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                      {t('settingsWb.createdByLabel')}
                    </div>
                    <div className="text-sm font-semibold text-foreground truncate">
                      {companyCreatedByText}
                    </div>
                  </div>
                  <div className="p-3 bg-foreground/5 border border-border space-y-1">
                    <div className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                      {t('settingsWb.booksBeginningFrom')}
                    </div>
                    <div className="text-sm font-semibold text-foreground tabular-nums">
                      {booksBeginningText}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            )}

            {activeTab === 'reports' && (
              <div className="space-y-8">
                <div className="space-y-4">
                  <div className="flex justify-between items-center border-b border-border pb-2">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">{t('settings.reportSettings')}</h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase">{t('settings.reportLayoutStyle')}</label>
                      <select 
                        value={localReportLayout}
                        onChange={(e) => setLocalReportLayout(e.target.value as any)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                      >
                        <option value="Layout 1">Layout 1 (Standard)</option>
                        <option value="Layout 2">Layout 2 (Tally Style - Default)</option>
                      </select>
                      <p className="text-[9px] text-gray-500 uppercase">{t('common.reportLayoutDesc')}</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'ui' && (
              <div className="space-y-8">
                <div className="space-y-4">
                  <div className="flex justify-between items-center border-b border-border pb-2">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">{t('settings.uiCustomization')}</h3>
                  </div>

                  {/* Language & Typography + Color Theme */}
                  <div
                    className={cn(
                      "grid grid-cols-1 gap-4 items-stretch",
                      localUIStyle !== 'UI/UX 4' && "lg:grid-cols-2"
                    )}
                  >
                    <div className="flex flex-col space-y-2 min-w-0">
                      <h4 className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                        {t('settingsWb.languageFontsSection')}
                      </h4>
                      <div className="p-4 bg-foreground/5 border border-border rounded-lg flex-1 flex items-center">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
                          <div className="space-y-2 w-full min-w-0">
                            <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                              {t('settings.language')}
                            </label>
                            <select
                              value={language}
                              onChange={(e) => handleRequestLanguageChange(e.target.value as 'en' | 'bn')}
                              className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                            >
                              <option value="en">English</option>
                              <option value="bn">বাংলা</option>
                            </select>
                          </div>

                          {language === 'en' ? (
                            <div className="space-y-2 w-full min-w-0">
                              <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('common.englishFont')}</label>
                              <select
                                value={localEnglishFont}
                                onChange={(e) => setLocalEnglishFont(e.target.value)}
                                className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                              >
                                <option value="Inter">Inter (Modern)</option>
                                <option value="DM Sans">DM Sans (Editorial)</option>
                                <option value="Plus Jakarta Sans">Plus Jakarta Sans (Geometric)</option>
                                <option value="Roboto">Roboto (Clean)</option>
                                <option value="Open Sans">Open Sans (Friendly)</option>
                                <option value="Montserrat">Montserrat (Geometric)</option>
                                <option value="Lato">Lato (Professional)</option>
                                <option value="system-ui">System Default</option>
                              </select>
                            </div>
                          ) : (
                            <div className="space-y-2 w-full min-w-0">
                              <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('common.banglaFont')}</label>
                              <select
                                value={localBanglaFont}
                                onChange={(e) => setLocalBanglaFont(e.target.value)}
                                className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                              >
                                <option value="Hind Siliguri">Hind Siliguri (Standard)</option>
                                <option value="Noto Sans Bengali">Noto Sans Bengali (Universal)</option>
                                <option value="Tiro Bangla">Tiro Bangla (Elegant)</option>
                                <option value="Mina">Mina (Modern)</option>
                                <option value="Anek Bangla">Anek Bangla (Stylish)</option>
                              </select>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {localUIStyle !== 'UI/UX 4' && (
                      <div className="flex flex-col space-y-2 min-w-0 animate-in fade-in slide-in-from-left-2 duration-300">
                        <h4 className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                          {language === 'bn' ? 'কালার থিম' : 'Color Theme'}
                        </h4>
                        <div className="p-4 bg-foreground/5 border border-border rounded-lg flex-1 flex items-center">
                          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 w-full">
                            {(['light', 'dark', 'emerald', 'amber', 'rose', 'slate', 'classic'] as Theme[]).map((themeOpt) => (
                              <button
                                key={themeOpt}
                                type="button"
                                onClick={() => setTheme(themeOpt)}
                                className={cn(
                                  "flex flex-col items-center gap-1 p-2 border rounded-md transition-all cursor-pointer min-w-0",
                                  theme === themeOpt ? "border-primary bg-primary/5" : "border-border bg-background hover:border-gray-400"
                                )}
                              >
                                <div className={cn(
                                  "w-6 h-6 rounded-sm",
                                  themeOpt === 'light' ? "bg-white border border-gray-200" :
                                  themeOpt === 'dark' ? "bg-zinc-900" :
                                  themeOpt === 'emerald' ? "bg-emerald-500" :
                                  themeOpt === 'amber' ? "bg-amber-500" :
                                  themeOpt === 'rose' ? "bg-rose-500" :
                                  themeOpt === 'slate' ? "bg-slate-500" :
                                  "bg-zinc-800"
                                )} />
                                <span className="text-[8px] font-bold uppercase truncate w-full text-center">{themeOpt}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Theme & Navigation Layout */}
                  <div className="pt-4 border-t border-border space-y-4">
                    <h4 className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                      {t('settingsWb.themeLayoutSection')}
                    </h4>

                    <div className="p-4 bg-foreground/5 border border-border rounded-lg">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                        <div className="space-y-2 min-w-0">
                          <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('settings.layoutWidth')}</label>
                          <select
                            value={localLayoutWidth}
                            onChange={(e) => setLocalLayoutWidth(e.target.value as any)}
                            className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                          >
                            <option value="responsive">{t('settings.fullResponsive')}</option>
                            <option value="constrained">{t('settings.constrainedWidth')}</option>
                          </select>
                          <p className="text-[9px] text-gray-500 uppercase leading-snug">{t('settings.layoutWidthDesc')}</p>
                        </div>

                        <div className="space-y-2 min-w-0">
                          <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                            {language === 'bn' ? 'সাইডবার ব্যাকগ্রাউন্ড কালার' : 'Sidebar Background Style'}
                          </label>
                          <select
                            value={localSidebarBgColor}
                            onChange={(e) => setLocalSidebarBgColor(e.target.value)}
                            className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                          >
                            {SIDEBAR_BG_OPTIONS.map(opt => (
                              <option key={opt.id} value={opt.id}>
                                {language === 'bn' ? opt.labelBn : opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-2 min-w-0">
                          <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                            {language === 'bn' ? 'সাইডবার টেক্সট কালার' : 'Sidebar Text & Icon Accent'}
                          </label>
                          <select
                            value={localSidebarTextColor}
                            onChange={(e) => setLocalSidebarTextColor(e.target.value)}
                            className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                          >
                            {SIDEBAR_TEXT_OPTIONS.map(opt => (
                              <option key={opt.id} value={opt.id}>
                                {language === 'bn' ? opt.labelBn : opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {(!systemMenuBarStyle || !systemUiStyle || !globalDashboardDesign) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                        {!systemMenuBarStyle && (
                          <div className="space-y-2 p-4 bg-foreground/5 border border-border rounded-lg min-w-0">
                            <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('settings.menuBarStyle')}</label>
                            <select
                              value={localMenuBarStyle}
                              onChange={(e) => setLocalMenuBarStyle(e.target.value as any)}
                              className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                            >
                              <option value="classic">{t('settings.classicSidebar')}</option>
                              <option value="workbench">{t('settings.workbenchSidebarStyle')}</option>
                              <option value="firebase_console">{t('settings.firebaseConsoleStyle')}</option>
                              <option value="ribbon">{t('settings.ribbonStyle')}</option>
                              <option value="macos">{t('settings.macosStyle')}</option>
                              <option value="windows11">{t('settings.windows11Style')}</option>
                              <option value="colorful">{t('settings.colorfulStyle')}</option>
                            </select>
                            <p className="text-[9px] text-gray-500 uppercase leading-snug">{t('settings.menuBarStyleDesc')}</p>
                          </div>
                        )}

                        {!systemUiStyle && (
                          <div className="space-y-2 p-4 bg-foreground/5 border border-border rounded-lg min-w-0">
                            <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('settings.uiStyle')}</label>
                            <select
                              value={localUIStyle}
                              onChange={(e) => setLocalUIStyle(e.target.value as any)}
                              className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                            >
                              <option value="UI/UX 1">{t('settings.uiStyleClassic')}</option>
                              <option value="UI/UX 2">{t('settings.uiStyleModern')}</option>
                              <option value="UI/UX 3">{t('settings.uiStyleGlass')}</option>
                              <option value="UI/UX 4">{t('settings.uiStyleFuturistic')}</option>
                            </select>
                            <p className="text-[9px] text-gray-500 uppercase leading-snug">{t('settings.uiStyleDesc')}</p>
                          </div>
                        )}

                        {!systemUiStyle && (localUIStyle === 'UI/UX 3' || localUIStyle === 'UI/UX 4') && (
                          <div className="space-y-2 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 animate-in fade-in slide-in-from-left-2 duration-300">
                            <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">Background Gradient / Accent Style (UI/UX 3 & 4)</label>
                            <select
                              value={localGlassBackground}
                              onChange={(e) => setLocalGlassBackground(e.target.value as any)}
                              className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                            >
                              <option value="default">Default Cyber Carbon (Dynamic Holographic)</option>
                              <option value="sunset">Sunset Glow (Warm Cosmic)</option>
                              <option value="ocean">Deep Ocean (Cool Nordic)</option>
                              <option value="aurora">Aurora Borealis (Green Matrix Neon)</option>
                              <option value="minimal">Minimal Soft Dark (Sleek Obsidian)</option>
                            </select>
                            <p className="text-[9px] text-gray-500 uppercase leading-snug">Choose the background gradient accent style for Glassmorphism & Aurora Holographic UI styles.</p>
                          </div>
                        )}

                        {!globalDashboardDesign && (
                          <div className="space-y-2 p-4 bg-foreground/5 border border-border rounded-lg min-w-0">
                            <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('settings.dashboardDesign')}</label>
                            <select
                              value={localDashboardDesign}
                              onChange={(e) => setLocalDashboardDesign(e.target.value as any)}
                              className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                            >
                              <option value="workbench">{t('settings.dashboardDesignWorkbench')}</option>
                              <option value="Design 1">{t('settings.dashboardDesignClassic')}</option>
                              <option value="Design 2">{t('settings.dashboardDesignModern')}</option>
                              <option value="Design 3">{t('settings.dashboardDesign3')}</option>
                              <option value="Design 4">{t('settings.dashboardDesign4')}</option>
                              <option value="Design 5">{t('settings.dashboardDesign5')}</option>
                              <option value="Design 6">{t('settings.dashboardDesign6')}</option>
                            </select>
                            <p className="text-[9px] text-gray-500 uppercase leading-snug">{t('settings.dashboardDesignDesc')}</p>
                          </div>
                        )}

                        {!globalDashboardDesign && localDashboardDesign === 'Design 5' && (
                          <div className="space-y-2 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 animate-in fade-in duration-200">
                            <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                              {language === 'bn' ? 'কমান্ড সেন্টার থিম (Design 5)' : 'Command Center Theme (Design 5)'}
                            </label>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-sm">
                              {(['emerald', 'indigo', 'slate', 'cyber'] as const).map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setLocalCustomControlCenterTheme(preset)}
                                  className={cn(
                                    "py-2 px-3 border text-[10px] font-bold uppercase transition-all",
                                    localCustomControlCenterTheme === preset
                                      ? "border-primary bg-primary/10 text-foreground"
                                      : "border-border bg-background text-gray-500 hover:border-gray-400"
                                  )}
                                >
                                  {preset}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {!globalDashboardDesign && localDashboardDesign === 'Design 6' && (
                          <div className="space-y-2 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 animate-in fade-in duration-200">
                            <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                              {language === 'bn' ? 'এন্টারপ্রাইজ হাব লেআউট (Design 6)' : 'Enterprise Hub Layout (Design 6)'}
                            </label>
                            <select
                              value={localSplashSubDesign}
                              onChange={(e) => setLocalSplashSubDesign(e.target.value as any)}
                              className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                            >
                              <option value="grid">Grid Bento (Clean Light)</option>
                              <option value="neon">Cyber Neon (Dark Glow)</option>
                              <option value="editorial">Editorial Atelier (Warm Serif)</option>
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Dashboard & Navigation Toggles */}
                  <div className="pt-4 border-t border-border space-y-4">
                    <h4 className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                      {t('settingsWb.dashboardSection')}
                    </h4>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground uppercase leading-snug">{t('settings.showRunningBalance')}</h4>
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">{t('settings.showRunningBalanceDesc')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLocalShowRunningBalance(!localShowRunningBalance)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowRunningBalance ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowRunningBalance ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground uppercase leading-snug">Show Scrolling Bar</h4>
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">Enable modern scrollbars on all data tables.</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLocalShowScrollingBar(!localShowScrollingBar)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowScrollingBar ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowScrollingBar ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground uppercase leading-snug">Sidebar Default Expanded</h4>
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">Enable to have all sidebar menus expanded by default.</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLocalSidebarDefaultExpanded(!localSidebarDefaultExpanded)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localSidebarDefaultExpanded ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localSidebarDefaultExpanded ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground uppercase leading-snug">{t('settings.showQuickActionsBar')}</h4>
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">{t('settings.showQuickActionsBarDesc')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLocalShowQuickActions(!localShowQuickActions)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowQuickActions ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowQuickActions ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>
                    </div>

                    <div className="bg-foreground/5 border border-border rounded-lg overflow-hidden">
                      <div className="flex items-center justify-between gap-4 p-4">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground uppercase leading-snug">{t('settings.showMobileNav')}</h4>
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">{t('settings.showMobileNavDesc')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLocalShowMobileNav(!localShowMobileNav)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowMobileNav ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowMobileNav ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      {localShowMobileNav && (
                        <div className="border-t border-border p-4">
                          <MobileBottomNavPreview
                            menuGroups={menuGroups}
                            selectedItems={localMobileBottomNavItems}
                            onChange={(nextItems) => setLocalMobileBottomNavItems(nextItems)}
                            variant="classic"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'print' && (
              <div className="space-y-8">
                <div className="space-y-4">
                  <div className="flex justify-between items-center border-b border-border pb-2">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">Print Customization</h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2 p-4 bg-foreground/5 border border-border rounded-lg min-w-0">
                      <div className="flex items-center justify-between gap-3">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-wider">Default Print Header</label>
                        <button
                          type="button"
                          onClick={() => setLocalShowPrintHeader(!localShowPrintHeader)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowPrintHeader ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                            localShowPrintHeader ? "right-0.5" : "left-0.5"
                          )} />
                        </button>
                      </div>
                      <input 
                        type="text" 
                        disabled={!localShowPrintHeader}
                        value={localPrintHeader || ''} 
                        onChange={(e) => setLocalPrintHeader(e.target.value)}
                        className={cn(
                          "w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground",
                          !localShowPrintHeader && "opacity-50 cursor-not-allowed"
                        )} 
                      />
                    </div>
                    <div className="space-y-2 p-4 bg-foreground/5 border border-border rounded-lg min-w-0">
                      <div className="flex items-center justify-between gap-3">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-wider">Contact Phone</label>
                        <button
                          type="button"
                          onClick={() => setLocalShowPrintPhone(!localShowPrintPhone)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowPrintPhone ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                            localShowPrintPhone ? "right-0.5" : "left-0.5"
                          )} />
                        </button>
                      </div>
                      <input 
                        type="text" 
                        disabled={!localShowPrintPhone}
                        value={localPrintPhone || ''} 
                        onChange={(e) => setLocalPrintPhone(e.target.value)}
                        className={cn(
                          "w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground",
                          !localShowPrintPhone && "opacity-50 cursor-not-allowed"
                        )} 
                      />
                    </div>
                    <div className="space-y-2 p-4 bg-foreground/5 border border-border rounded-lg min-w-0">
                      <div className="flex items-center justify-between gap-3">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-wider">Contact Email</label>
                        <button
                          type="button"
                          onClick={() => setLocalShowPrintEmail(!localShowPrintEmail)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowPrintEmail ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                            localShowPrintEmail ? "right-0.5" : "left-0.5"
                          )} />
                        </button>
                      </div>
                      <input 
                        type="text" 
                        disabled={!localShowPrintEmail}
                        value={localPrintEmail || ''} 
                        onChange={(e) => setLocalPrintEmail(e.target.value)}
                        className={cn(
                          "w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground",
                          !localShowPrintEmail && "opacity-50 cursor-not-allowed"
                        )} 
                      />
                    </div>
                    <div className="space-y-2 p-4 bg-foreground/5 border border-border rounded-lg min-w-0">
                      <div className="flex items-center justify-between gap-3">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-wider">Website URL</label>
                        <button
                          type="button"
                          onClick={() => setLocalShowPrintWebsite(!localShowPrintWebsite)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowPrintWebsite ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                            localShowPrintWebsite ? "right-0.5" : "left-0.5"
                          )} />
                        </button>
                      </div>
                      <input 
                        type="text" 
                        disabled={!localShowPrintWebsite}
                        value={localPrintWebsite || ''} 
                        onChange={(e) => setLocalPrintWebsite(e.target.value)}
                        className={cn(
                          "w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground",
                          !localShowPrintWebsite && "opacity-50 cursor-not-allowed"
                        )} 
                      />
                    </div>
                    <div className="space-y-2 p-4 bg-foreground/5 border border-border rounded-lg md:col-span-2 min-w-0">
                      <div className="flex items-center justify-between gap-3">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-wider">Default Print Footer</label>
                        <button
                          type="button"
                          onClick={() => setLocalShowPrintFooter(!localShowPrintFooter)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowPrintFooter ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                            localShowPrintFooter ? "right-0.5" : "left-0.5"
                          )} />
                        </button>
                      </div>
                      <textarea 
                        disabled={!localShowPrintFooter}
                        value={localPrintFooter || ''} 
                        onChange={(e) => setLocalPrintFooter(e.target.value)}
                        rows={2}
                        className={cn(
                          "w-full max-w-2xl bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground resize-none",
                          !localShowPrintFooter && "opacity-50 cursor-not-allowed"
                        )} 
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-center border-b border-border pb-2">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">
                      {language === 'bn' ? 'প্রিন্ট কনটেন্ট অপশন' : 'Print Content Options'}
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {canConfigurePrintLocation && (
                      <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border rounded-lg gap-4 min-w-0 h-full">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground uppercase leading-snug">
                            {language === 'bn'
                              ? 'ভাউচার প্রিন্টে "Location:" লাইন দেখান'
                              : 'Show "Location:" Line Under Item Name'}
                          </h4>
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                            {language === 'bn'
                              ? 'চালু থাকলে প্রিন্ট ও PDF-এ আইটেমের নিচে গোডাউন/লোকেশন লাইন দেখাবে।'
                              : 'When enabled, displays the godown/location subline under item names on voucher prints and PDFs.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLocalShowPrintItemLocation(!localShowPrintItemLocation)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowPrintItemLocation ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                            localShowPrintItemLocation ? "right-0.5" : "left-0.5"
                          )} />
                        </button>
                      </div>
                    )}
                    <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border rounded-lg gap-4 min-w-0 h-full">
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-foreground uppercase leading-snug">
                          {t('settingsWb.showPrintItemDesc')}
                        </h4>
                        <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                          {t('settingsWb.showPrintItemDescDesc')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLocalShowPrintItemDescription(!localShowPrintItemDescription)}
                        className={cn(
                          "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                          localShowPrintItemDescription ? "bg-highlight" : "bg-muted-foreground/30"
                        )}
                      >
                        <div className={cn(
                          "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                          localShowPrintItemDescription ? "right-0.5" : "left-0.5"
                        )} />
                      </button>
                    </div>
                    <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border rounded-lg gap-4 min-w-0 h-full">
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-foreground uppercase leading-snug">
                          {t('settingsWb.showPrintNarration')}
                        </h4>
                        <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                          {t('settingsWb.showPrintNarrationDesc')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLocalShowPrintNarration(!localShowPrintNarration)}
                        className={cn(
                          "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                          localShowPrintNarration ? "bg-highlight" : "bg-muted-foreground/30"
                        )}
                      >
                        <div className={cn(
                          "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                          localShowPrintNarration ? "right-0.5" : "left-0.5"
                        )} />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-center border-b border-border pb-2 gap-3 flex-wrap">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">
                      {language === 'bn' ? 'পার্টি তথ্য ও ডেলিভারি লেবেল (প্রিন্ট/PDF)' : 'Party Display & Shipping Label (Print/PDF)'}
                    </h3>
                    <div className="flex items-center gap-3">
                      <label className="text-[10px] text-gray-500 uppercase">
                        {language === 'bn' ? 'দ্বিতীয় ঠিকানা লেবেল:' : 'Secondary Address Label:'}
                      </label>
                      <select
                        value={localPrintShipToLabel}
                        onChange={(e) => setLocalPrintShipToLabel(e.target.value === 'Delivery to' ? 'Delivery to' : 'Ship to')}
                        className="bg-background border border-border text-foreground px-2 py-1 text-[10px] outline-none focus:border-foreground"
                      >
                        <option value="Ship to">Ship to</option>
                        <option value="Delivery to">Delivery to</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                    {[
                      {
                        label: language === 'bn' ? 'পার্টির নাম দেখান' : 'Show Party Name',
                        checked: localShowPrintPartyName,
                        toggle: () => setLocalShowPrintPartyName(!localShowPrintPartyName),
                      },
                      {
                        label: language === 'bn' ? 'পার্টির ঠিকানা দেখান' : 'Show Party Address',
                        checked: localShowPrintPartyAddress,
                        toggle: () => setLocalShowPrintPartyAddress(!localShowPrintPartyAddress),
                      },
                      {
                        label: language === 'bn' ? 'পার্টির ফোন দেখান' : 'Show Party Phone',
                        checked: localShowPrintPartyPhone,
                        toggle: () => setLocalShowPrintPartyPhone(!localShowPrintPartyPhone),
                      },
                      {
                        label: language === 'bn' ? 'পার্টির ইমেইল দেখান' : 'Show Party Email',
                        checked: localShowPrintPartyEmail,
                        toggle: () => setLocalShowPrintPartyEmail(!localShowPrintPartyEmail),
                      },
                    ].map((item) => (
                      <div key={item.label} className="flex items-center justify-between p-4 bg-foreground/5 border border-border rounded-lg gap-4 min-w-0">
                        <span className="text-xs font-bold text-foreground uppercase leading-snug">{item.label}</span>
                        <button
                          type="button"
                          onClick={item.toggle}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            item.checked ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                            item.checked ? "right-0.5" : "left-0.5"
                          )} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="pt-1 space-y-2">
                    <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                      {language === 'bn'
                        ? `${localPrintShipToLabel === 'Delivery to' ? 'Delivery to' : 'Ship to'} তথ্য প্রদর্শন (প্রিন্ট/PDF)`
                        : `${localPrintShipToLabel === 'Delivery to' ? 'Delivery to' : 'Ship to'} Display Fields (Print/PDF)`}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        {
                          label: language === 'bn' ? 'নাম দেখান' : 'Show Ship To Name',
                          checked: localShowPrintShipToName,
                          toggle: () => setLocalShowPrintShipToName(!localShowPrintShipToName),
                        },
                        {
                          label: language === 'bn' ? 'ঠিকানা / লোকেশন দেখান' : 'Show Ship To Location',
                          checked: localShowPrintShipToAddress,
                          toggle: () => setLocalShowPrintShipToAddress(!localShowPrintShipToAddress),
                        },
                        {
                          label: language === 'bn' ? 'ফোন / যোগাযোগ ব্যক্তি দেখান' : 'Show Ship To Phone',
                          checked: localShowPrintShipToPhone,
                          toggle: () => setLocalShowPrintShipToPhone(!localShowPrintShipToPhone),
                        },
                      ].map((item) => (
                        <div key={item.label} className="flex items-center justify-between p-4 bg-foreground/5 border border-border rounded-lg gap-4 min-w-0">
                          <span className="text-xs font-bold text-foreground uppercase leading-snug">{item.label}</span>
                          <button
                            type="button"
                            onClick={item.toggle}
                            className={cn(
                              "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                              item.checked ? "bg-highlight" : "bg-muted-foreground/30"
                            )}
                          >
                            <div className={cn(
                              "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                              item.checked ? "right-0.5" : "left-0.5"
                            )} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-center border-b border-border pb-2 gap-3 flex-wrap">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">Signature Labels</h3>
                    <div className="flex items-center gap-4">
                      <label className="text-[10px] text-gray-500 uppercase">Alignment:</label>
                      <select 
                        value={localSignatureAlignment}
                        onChange={(e) => setLocalSignatureAlignment(e.target.value as any)}
                        className="bg-background border border-border text-foreground px-2 py-1 text-[10px] outline-none focus:border-foreground"
                      >
                        <option value="spread">Spread Out</option>
                        <option value="left">All Left</option>
                        <option value="center">All Center</option>
                        <option value="right">All Right</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-3 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                      <div className="flex items-center justify-between gap-3">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-wider">Signature 1</label>
                        <button
                          type="button"
                          onClick={() => setLocalShowSignature1(!localShowSignature1)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowSignature1 ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                            localShowSignature1 ? "right-0.5" : "left-0.5"
                          )} />
                        </button>
                      </div>
                      <input 
                        type="text" 
                        disabled={!localShowSignature1}
                        value={localPrintSignature1 || ''} 
                        onChange={(e) => setLocalPrintSignature1(e.target.value)}
                        className={cn(
                          "w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground",
                          !localShowSignature1 && "opacity-50 cursor-not-allowed"
                        )} 
                      />
                    </div>
                    <div className="space-y-3 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                      <div className="flex items-center justify-between gap-3">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-wider">Signature 2</label>
                        <button
                          type="button"
                          onClick={() => setLocalShowSignature2(!localShowSignature2)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowSignature2 ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                            localShowSignature2 ? "right-0.5" : "left-0.5"
                          )} />
                        </button>
                      </div>
                      <input 
                        type="text" 
                        disabled={!localShowSignature2}
                        value={localPrintSignature2 || ''} 
                        onChange={(e) => setLocalPrintSignature2(e.target.value)}
                        className={cn(
                          "w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground",
                          !localShowSignature2 && "opacity-50 cursor-not-allowed"
                        )} 
                      />
                    </div>
                    <div className="space-y-3 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                      <div className="flex items-center justify-between gap-3">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-wider">Signature 3</label>
                        <button
                          type="button"
                          onClick={() => setLocalShowSignature3(!localShowSignature3)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative shrink-0 cursor-pointer",
                            localShowSignature3 ? "bg-highlight" : "bg-muted-foreground/30"
                          )}
                        >
                          <div className={cn(
                            "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all",
                            localShowSignature3 ? "right-0.5" : "left-0.5"
                          )} />
                        </button>
                      </div>
                      <input 
                        type="text" 
                        disabled={!localShowSignature3}
                        value={localPrintSignature3 || ''} 
                        onChange={(e) => setLocalPrintSignature3(e.target.value)}
                        className={cn(
                          "w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground",
                          !localShowSignature3 && "opacity-50 cursor-not-allowed"
                        )} 
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-foreground/5 border border-border rounded-lg space-y-4">
                  <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">Print Preview (Mock)</h4>
                  <div className="bg-white p-8 shadow-sm border border-gray-200 text-gray-800 font-serif max-w-md mx-auto">
                    <div className="text-center border-b border-gray-300 pb-4 mb-4">
                      <h2 className="text-xl font-bold uppercase">{localCompanyName}</h2>
                      <p className="text-[10px] whitespace-pre-line">{localCompanyAddress}</p>
                      <p className="text-[9px] text-gray-600">
                        {localShowPrintPhone && localPrintPhone && `Phone: ${localPrintPhone}`} 
                        {localShowPrintEmail && localPrintEmail && ` • Email: ${localPrintEmail}`}
                        {localShowPrintWebsite && localPrintWebsite && ` • Web: ${localPrintWebsite}`}
                      </p>
                      {localShowPrintHeader && <div className="mt-2 text-[10px] italic text-gray-500 border-t border-gray-100 pt-1">{localPrintHeader}</div>}
                    </div>
                    <div className="h-20 border border-dashed border-gray-200 flex items-center justify-center text-[10px] text-gray-300 uppercase tracking-widest">
                      Voucher Content Area
                    </div>
                    <div className={cn(
                      "mt-8 flex text-[8px] uppercase font-bold",
                      localSignatureAlignment === 'spread' ? 'justify-between' : 
                      localSignatureAlignment === 'left' ? 'justify-start gap-8' :
                      localSignatureAlignment === 'center' ? 'justify-center gap-8' :
                      'justify-end gap-8'
                    )}>
                      {localShowSignature1 && <div className="border-t border-gray-400 pt-1 w-20 text-center">{localPrintSignature1}</div>}
                      {localShowSignature2 && <div className="border-t border-gray-400 pt-1 w-20 text-center">{localPrintSignature2}</div>}
                      {localShowSignature3 && <div className="border-t border-gray-400 pt-1 w-20 text-center">{localPrintSignature3}</div>}
                    </div>
                    {localShowPrintFooter && localPrintFooter && (
                      <div className="mt-4 pt-2 border-t border-gray-200 text-center text-[8px] text-gray-500">
                        {localPrintFooter}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'features' && (
              <div className="space-y-6">
                <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">System Modules & Features</h3>
                <div className="space-y-6">
                  <div className="space-y-3">
                    <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">
                      {language === 'bn' ? 'কোর মডিউলসমূহ' : 'Core Modules'}
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {[
                        { id: 'enableTax', label: 'Tax & VAT Management', enabled: enableTax },
                        { id: 'enableCRM', label: 'Advanced CRM', enabled: enableCRM },
                        { id: 'enableSupplyChain', label: 'Supply Chain & Purchase', enabled: enableSupplyChain },
                        { id: 'enableInventory', label: 'Advanced Inventory Features', enabled: enableInventory },
                        { id: 'enableDataExport', label: 'Data Export & Sharing', enabled: enableDataExport },
                        { id: 'enableAI', label: 'AI Insights (Gemini)', enabled: enableAI },
                      ].map((f) => (
                        <div key={f.id} className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                          <div className="min-w-0">
                            <h4 className="text-xs font-bold text-foreground uppercase leading-snug">{f.label}</h4>
                            <p className="text-[10px] text-gray-500 uppercase mt-0.5 leading-snug">Enable or disable this module across the system.</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => updateSettings({ [f.id]: !f.enabled })}
                            className={cn(
                              "w-10 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer",
                              f.enabled ? "bg-highlight" : "bg-muted-foreground/30"
                            )}
                          >
                            <div className={cn(
                              "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                              f.enabled ? "right-1" : "left-1"
                            )} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {visibleCompanyFeatures.length > 0 && (
                    <div className="pt-6 border-t border-border space-y-3">
                      <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">Additional Features</h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                        {visibleCompanyFeatures.map((f) => (
                          <div key={f.id} className="flex items-center justify-between gap-3 px-4 py-3 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                            <span className="text-xs text-gray-400 min-w-0 leading-snug">{f.label}</span>
                            <button
                              type="button"
                              onClick={() => toggleFeature(f.id)}
                              className={`w-10 h-5 rounded-full relative cursor-pointer transition-colors shrink-0 ${f.enabled ? 'bg-highlight' : 'bg-muted-foreground/30'}`}
                            >
                              <div className={`absolute top-1 w-3 h-3 rounded-full bg-white transition-all ${f.enabled ? 'right-1' : 'left-1'}`} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'shortcuts' && (
              <div className="space-y-6">
                <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Keyboard Shortcuts</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {SETTINGS_SHORTCUTS.map((s) => (
                    <div key={s.key} className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                      <span className="text-xs text-gray-400 uppercase tracking-widest">{t(s.labelKey)}</span>
                      <kbd className="px-2 py-1 bg-background border border-border rounded text-[10px] font-bold text-foreground min-w-[60px] text-center">
                        {s.key}
                      </kbd>
                    </div>
                  ))}
                </div>
                <div className="p-4 bg-primary/10 border border-primary/20 flex gap-4">
                  <Keyboard className="w-5 h-5 text-primary flex-shrink-0" />
                  <p className="text-[10px] text-primary uppercase tracking-widest leading-relaxed">
                    Shortcuts are global and can be used from any screen to quickly navigate or perform actions.
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'backup' && (
              <div className="space-y-8">
                <input
                  ref={restoreFileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleRestoreFileSelected}
                  className="hidden"
                />
                <div className="space-y-4">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Data Backup & Recovery</h3>
                  <div className="p-4 bg-highlight/10 border border-highlight/25 flex gap-4 rounded-xl">
                    <Cloud className="w-5 h-5 text-highlight flex-shrink-0" />
                    <div>
                      <h4 className="text-xs font-bold text-highlight uppercase">Local Settings & Cached Snapshot Ready</h4>
                      <p className="text-[10px] text-highlight/80 uppercase tracking-widest mt-1">
                        Export company settings & locally cached master snapshot instantaneously without extra database quota. JSON restore updates configuration settings only.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <button
                      type="button"
                      onClick={handleDownloadJsonBackup}
                      className="p-5 border border-border bg-foreground/5 hover:bg-foreground/10 transition-all text-left space-y-2 group rounded-xl cursor-pointer"
                    >
                      <Download className="w-5 h-5 text-primary transition-colors" />
                      <h4 className="text-xs font-bold uppercase tracking-widest">{t('settingsWb.manualBackupJson')}</h4>
                      <p className="text-[10px] text-muted-foreground">Download company settings and locally cached ledgers/items snapshot as JSON.</p>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadExcelBackup}
                      className="p-5 border border-border bg-foreground/5 hover:bg-foreground/10 transition-all text-left space-y-2 group rounded-xl cursor-pointer"
                    >
                      <FileSpreadsheet className="w-5 h-5 text-highlight transition-colors" />
                      <h4 className="text-xs font-bold uppercase tracking-widest">{t('settingsWb.manualBackupExcel')}</h4>
                      <p className="text-[10px] text-muted-foreground">Export readable Excel workbook of all active configuration flags.</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => restoreFileInputRef.current?.click()}
                      className="p-5 border border-border bg-foreground/5 hover:bg-foreground/10 transition-all text-left space-y-2 group rounded-xl cursor-pointer"
                    >
                      <Upload className="w-5 h-5 text-amber-500 transition-colors" />
                      <h4 className="text-xs font-bold uppercase tracking-widest">{t('settingsWb.restoreBackup')}</h4>
                      <p className="text-[10px] text-muted-foreground">Upload a validated JSON snapshot to apply configuration settings only (Firestore records are untouched).</p>
                    </button>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">{t('settingsWb.exportHistory')}</h3>
                    {backupHistory.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearBackupHistory}
                        className="text-[10px] font-bold uppercase tracking-wider text-rose-500 hover:underline cursor-pointer"
                      >
                        {t('settingsWb.clearHistory')}
                      </button>
                    )}
                  </div>
                  <div className="border border-border overflow-hidden rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-foreground/5 border-b border-border text-[10px] uppercase tracking-widest">
                        <tr>
                          <th className="px-4 py-2.5" style={{ verticalAlign: 'middle' }}>Date</th>
                          <th className="px-4 py-2.5" style={{ verticalAlign: 'middle' }}>Type</th>
                          <th className="px-4 py-2.5" style={{ verticalAlign: 'middle' }}>Format</th>
                          <th className="px-4 py-2.5 text-right" style={{ verticalAlign: 'middle' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {backupHistory.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground text-xs" style={{ verticalAlign: 'middle' }}>
                              {t('settingsWb.noBackupHistory')}
                            </td>
                          </tr>
                        ) : (
                          backupHistory.map((item) => (
                            <tr key={item.id} className="hover:bg-muted/30">
                              <td className="px-4 py-2 text-muted-foreground tabular-nums" style={{ verticalAlign: 'middle' }}>{item.timestamp}</td>
                              <td className="px-4 py-2 font-medium" style={{ verticalAlign: 'middle' }}>
                                {item.type}
                                {item.detail ? <span className="text-[10px] text-muted-foreground ml-1.5">({item.detail})</span> : null}
                              </td>
                              <td className="px-4 py-2 font-mono text-[11px]" style={{ verticalAlign: 'middle' }}>{item.format}</td>
                              <td className="px-4 py-2 text-right text-emerald-500 font-bold" style={{ verticalAlign: 'middle' }}>{item.status}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'integrations' && (
              <div className="space-y-8">
                <div className="space-y-4">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Communication Channels</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 border border-border bg-foreground/5 flex flex-col justify-between gap-3 rounded-xl h-full min-w-0">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 bg-emerald-500/20 rounded-lg flex items-center justify-center shrink-0">
                          <MessageSquare className="w-5 h-5 text-emerald-500" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-xs font-bold uppercase">WhatsApp Integration</h4>
                            <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                              {Object.keys(localWhatsappTemplates || {}).length > 0 ? t('settingsWb.configured') : t('settingsWb.notConfigured')}
                            </span>
                          </div>
                          <p className="text-[10px] text-muted-foreground uppercase leading-relaxed">Send invoices and reports directly using customized voucher templates.</p>
                        </div>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('whatsapp')}
                          className="px-4 py-1.5 border border-border text-[10px] font-bold uppercase tracking-widest hover:bg-foreground hover:text-background transition-all rounded-lg cursor-pointer shrink-0"
                        >
                          {t('settingsWb.configureBtn')}
                        </button>
                      </div>
                    </div>
                    <div className="p-4 border border-border bg-foreground/5 flex flex-col justify-between gap-3 rounded-xl h-full min-w-0">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 bg-blue-500/20 rounded-lg flex items-center justify-center shrink-0">
                          <Mail className="w-5 h-5 text-blue-500" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-xs font-bold uppercase">Email (SMTP)</h4>
                            <span
                              className={cn(
                                'text-[10px] px-1.5 py-0.5 rounded font-semibold',
                                localSmtp.enabled && localSmtp.host
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-muted text-muted-foreground'
                              )}
                            >
                              {localSmtp.enabled && localSmtp.host ? t('settingsWb.configured') : t('settingsWb.notConfigured')}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-muted text-muted-foreground border border-border">
                              {language === 'bn' ? 'শুধু কনফিগারেশন' : 'Config only'}
                            </span>
                          </div>
                          <p className="text-[10px] text-muted-foreground uppercase leading-relaxed">
                            {localSmtp.enabled && localSmtp.host
                              ? `${localSmtp.host}:${localSmtp.port} (${localSmtp.user || 'auth'})`
                              : 'Automated email reports and transaction alerts.'}
                          </p>
                        </div>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() => setIsSmtpModalOpen(true)}
                          className="px-4 py-1.5 border border-border text-[10px] font-bold uppercase tracking-widest hover:bg-foreground hover:text-background transition-all rounded-lg cursor-pointer shrink-0"
                        >
                          {t('settingsWb.configureBtn')}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Third-Party Services</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 border border-border bg-foreground/5 flex flex-col justify-between gap-3 rounded-xl h-full min-w-0">
                      <div className="space-y-2">
                        <div className="flex justify-between items-center gap-2">
                          <span className="inline-flex items-center gap-2">
                            <span className="text-[10px] font-bold uppercase">Google Drive</span>
                            <span className="text-[9px] px-1.5 py-0.5 rounded font-semibold bg-muted text-muted-foreground border border-border">
                              {language === 'bn' ? 'শুধু কনফিগারেশন' : 'Config only'}
                            </span>
                          </span>
                          <span
                            className={cn(
                              'text-[9px] font-bold px-2 py-0.5 rounded shrink-0',
                              localDrive.enabled ? 'bg-highlight text-highlight-foreground' : 'bg-muted text-muted-foreground'
                            )}
                          >
                            {localDrive.enabled ? t('settingsWb.connected') : t('settingsWb.disconnected')}
                          </span>
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                          {localDrive.enabled
                            ? `Target folder: ${localDrive.folder}`
                            : 'Cloud storage folder sync for backup exports.'}
                        </p>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() => setIsDriveModalOpen(true)}
                          className="px-3 py-1 border border-border text-[10px] font-bold uppercase tracking-wider rounded-lg hover:bg-foreground hover:text-background transition-colors cursor-pointer"
                        >
                          {t('settingsWb.configureBtn')}
                        </button>
                      </div>
                    </div>
                    <div className="p-4 border border-border bg-foreground/5 flex flex-col justify-between gap-3 rounded-xl h-full min-w-0">
                      <div className="space-y-2">
                        <div className="flex justify-between items-center gap-2">
                          <span className="inline-flex items-center gap-2">
                            <span className="text-[10px] font-bold uppercase">SMS Gateway</span>
                            <span className="text-[9px] px-1.5 py-0.5 rounded font-semibold bg-muted text-muted-foreground border border-border">
                              {language === 'bn' ? 'শুধু কনফিগারেশন' : 'Config only'}
                            </span>
                          </span>
                          <span
                            className={cn(
                              'text-[9px] font-bold px-2 py-0.5 rounded shrink-0',
                              localSms.enabled ? 'bg-highlight text-highlight-foreground' : 'bg-muted text-muted-foreground'
                            )}
                          >
                            {localSms.enabled ? t('settingsWb.connected') : t('settingsWb.disconnected')}
                          </span>
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                          {localSms.enabled
                            ? `${localSms.provider}${localSms.senderId ? ` · ${localSms.senderId}` : ''}`
                            : 'Send transaction alerts and reminders via SMS.'}
                        </p>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() => setIsSmsModalOpen(true)}
                          className="px-3 py-1 border border-border text-[10px] font-bold uppercase tracking-wider rounded-lg hover:bg-foreground hover:text-background transition-colors cursor-pointer"
                        >
                          {t('settingsWb.configureBtn')}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'subscription' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-foreground">{t('nav.subscription')}</h2>
                  <p className="text-xs text-muted-foreground">{t('settingsWb.subscriptionSubtitle')}</p>
                </div>
                <Link 
                  to="/subscription" 
                  className="px-4 py-2 bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest rounded-lg hover:opacity-90 transition-all"
                >
                  {t('settingsWb.upgradePlan')}
                </Link>
              </div>

              {resolvedPlan ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="md:col-span-2 space-y-6">
                    <div className="bg-card border border-border rounded-2xl p-6 space-y-6">
                      <div className="flex items-center justify-between flex-wrap gap-3">
                        <div className="flex items-center gap-4">
                          <div className={cn(
                            "w-12 h-12 rounded-2xl flex items-center justify-center",
                            resolvedPlan.tier <= 1 ? "bg-slate-100 text-slate-600" :
                            resolvedPlan.tier === 2 ? "bg-slate-200 text-slate-700" :
                            resolvedPlan.tier === 3 ? "bg-amber-100 text-amber-600" :
                            "bg-blue-100 text-blue-600"
                          )}>
                            <Zap className="w-6 h-6" />
                          </div>
                          <div>
                            <h3 className="text-xl font-bold text-foreground">{resolvedPlan.name}</h3>
                            <p className="text-xs text-muted-foreground">{resolvedPlan.description}</p>
                          </div>
                        </div>
                        <div className="text-right space-y-1">
                          <span className={cn(
                            "text-xs font-bold px-3 py-1 rounded-full uppercase tracking-widest inline-block",
                            company?.subscriptionStatus === 'inactive'
                              ? "text-rose-500 bg-rose-500/10"
                              : company?.subscriptionStatus === 'trial'
                                ? "text-amber-500 bg-amber-500/10"
                                : "text-emerald-500 bg-emerald-500/10"
                          )}>
                            {company?.subscriptionStatus === 'trial'
                              ? t('subscription.trial')
                              : company?.subscriptionStatus === 'inactive'
                                ? t('subscription.inactive')
                                : t('subscription.active')}
                          </span>
                          <p className="text-[11px] text-muted-foreground">
                            {company?.planType === 'yearly' ? t('subscription.yearly') : t('subscription.monthly')} · {companyExpiryText}
                          </p>
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            {t('subscription.subscriptionPeriod')}: <span className="font-semibold text-foreground">{companySubscriptionPeriodText}</span>
                          </p>
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            {t('subscription.remainingDays')}:{' '}
                            <span
                              className={cn(
                                'font-semibold',
                                companyRemainingDays !== null
                                  ? companyRemainingDays < 0
                                    ? 'text-rose-500'
                                    : companyRemainingDays <= 7
                                      ? 'text-amber-500'
                                      : 'text-emerald-500'
                                  : 'text-foreground'
                              )}
                            >
                              {companyRemainingDaysText}
                            </span>
                            {' · '}
                            {t('subscription.companyCreated')}: <span className="font-semibold text-foreground">{companyCreatedText}</span>
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-border">
                        {[
                          { key: 'vouchers', label: t('common.vouchers') },
                          { key: 'users', label: t('common.users') },
                          { key: 'items', label: t('common.items') },
                          { key: 'godowns', label: t('common.godowns') },
                        ].map((item) => {
                          const customVal = company?.customLimits?.[item.key];
                          const rawVal = customVal ?? (resolvedPlan.limits as any)?.[item.key];
                          const numVal = rawVal === undefined || rawVal === null || Number.isNaN(Number(rawVal)) ? -1 : Number(rawVal);
                          return (
                            <div key={item.key} className="space-y-1">
                              <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">{item.label}</p>
                              <p className="text-lg font-bold text-foreground tabular-nums">
                                {numVal === -1 ? t('subscription.unlimited') : formatNumber(numVal)}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
                      <h4 className="text-xs font-bold uppercase tracking-widest text-foreground">{t('subscription.featuresIncluded')}</h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {subscriptionFeaturesList.map(feat => (
                          <div key={feat.id} className="flex items-center gap-2 text-sm text-muted-foreground">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span>{feat.label}</span>
                          </div>
                        ))}
                        {Boolean(company?.customLimits?.multiCurrency ?? resolvedPlan.limits.multiCurrency) && (
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span>{t('subscription.multiCurrency')}</span>
                          </div>
                        )}
                        {Boolean(company?.customLimits?.rolePermissions ?? resolvedPlan.limits.rolePermissions) && (
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span>{t('subscription.rolePermissions')}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-6">
                    <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
                      <h4 className="text-xs font-bold uppercase tracking-widest text-foreground">{t('settingsWb.supportServices')}</h4>
                      <div className="space-y-4">
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">{t('settingsWb.supportType')}</span>
                          <span className="font-bold text-foreground">{resolvedPlan.supportType || 'Email'} ({resolvedPlan.supportHours || '24/7'})</span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">{t('settingsWb.setupFee')}</span>
                          <span className="font-bold text-foreground tabular-nums">
                            {resolvedPlan.setupFee && resolvedPlan.setupFee > 0 ? `${localBaseCurrencySymbol}${formatNumber(resolvedPlan.setupFee)}` : t('settingsWb.freeLabel')}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">{t('settingsWb.training')}</span>
                          <span className={cn("font-bold", resolvedPlan.trainingIncluded ? "text-emerald-500" : "text-muted-foreground")}>
                            {resolvedPlan.trainingIncluded ? t('settingsWb.included') : t('settingsWb.notIncluded')}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">{t('settingsWb.customDomain')}</span>
                          <span className={cn("font-bold", resolvedPlan.customDomain ? "text-emerald-500" : "text-muted-foreground")}>
                            {resolvedPlan.customDomain ? t('settingsWb.supported') : t('settingsWb.notSupported')}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">{t('settingsWb.customReports')}</span>
                          <span className={cn("font-bold", resolvedPlan.customReports ? "text-emerald-500" : "text-muted-foreground")}>
                            {resolvedPlan.customReports ? t('settingsWb.available') : t('settingsWb.notAvailable')}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">{t('settingsWb.apiAccess')}</span>
                          <span className={cn("font-bold", resolvedPlan.apiAccess ? "text-emerald-500" : "text-muted-foreground")}>
                            {resolvedPlan.apiAccess ? t('settingsWb.enabled') : t('settingsWb.disabled')}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-primary rounded-2xl p-6 text-primary-foreground space-y-4 shadow-lg shadow-primary/20">
                      <h4 className="text-xs font-bold uppercase tracking-widest opacity-80">{t('settingsWb.upgradeBannerTitle')}</h4>
                      <p className="text-sm leading-relaxed">{t('settingsWb.upgradeBannerDesc')}</p>
                      <Link 
                        to="/subscription" 
                        className="block w-full py-3 bg-background text-primary text-center rounded-xl font-bold text-xs uppercase tracking-widest hover:bg-background/90 transition-colors"
                      >
                        {t('settingsWb.viewAllPlans')}
                      </Link>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-card border border-border rounded-2xl p-12 text-center space-y-4">
                  <CreditCard className="w-12 h-12 text-muted-foreground mx-auto opacity-20" />
                  <div className="space-y-2">
                    <h3 className="text-lg font-bold text-foreground">{t('settingsWb.noPlanTitle')}</h3>
                    <p className="text-sm text-muted-foreground max-w-sm mx-auto">{t('settingsWb.noPlanDesc')}</p>
                  </div>
                  <Link 
                    to="/subscription" 
                    className="inline-block px-8 py-3 bg-primary text-primary-foreground rounded-xl font-bold text-xs uppercase tracking-widest hover:opacity-90 transition-all"
                  >
                    {t('settingsWb.choosePlan')}
                  </Link>
                </div>
              )}
            </div>
          )}

          {activeTab === 'security' && (
              <div className="space-y-6">
                <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Security Settings</h3>
                <div className="space-y-6">
                  <div className="p-4 bg-amber-500/10 border border-amber-500/20 flex gap-4 rounded-xl">
                    <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0" />
                    <p className="text-[10px] text-amber-500 uppercase tracking-widest leading-relaxed">
                      Two-factor authentication is highly recommended for administrative accounts.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-foreground block leading-snug">{t('settingsWb.tallyVaultTitle')}</span>
                        <span className="text-[11px] text-muted-foreground block mt-0.5 leading-snug">{t('settingsWb.tallyVaultDesc')}</span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={localTallyVaultEnabled}
                        onClick={handleToggleTallyVault}
                        className={cn(
                          'w-10 h-5 rounded-full relative cursor-pointer transition-colors shrink-0',
                          localTallyVaultEnabled ? 'bg-highlight' : 'bg-muted-foreground/30'
                        )}
                      >
                        <span
                          className={cn(
                            'absolute top-1 w-3 h-3 rounded-full bg-white transition-all',
                            localTallyVaultEnabled ? 'right-1' : 'left-1'
                          )}
                        />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-4 p-4 bg-foreground/5 border border-border rounded-lg min-w-0 h-full">
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-foreground block leading-snug">{t('settingsWb.securityControlTitle')}</span>
                        <span className="text-[11px] text-muted-foreground block mt-0.5 leading-snug">{t('settingsWb.securityControlDesc')}</span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={localSecurityControlEnabled}
                        onClick={handleToggleSecurityControl}
                        className={cn(
                          'w-10 h-5 rounded-full relative cursor-pointer transition-colors shrink-0',
                          localSecurityControlEnabled ? 'bg-highlight' : 'bg-muted-foreground/30'
                        )}
                      >
                        <span
                          className={cn(
                            'absolute top-1 w-3 h-3 rounded-full bg-white transition-all',
                            localSecurityControlEnabled ? 'right-1' : 'left-1'
                          )}
                        />
                      </button>
                    </div>
                  </div>
                  
                  <div className="pt-6 border-t border-border space-y-6">
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-foreground uppercase tracking-widest">Account Actions</h4>
                      <p className="text-[10px] text-gray-500">Manage your account and data.</p>
                    </div>
                    
                    <div className="flex flex-wrap gap-4">
                      <button 
                        type="button"
                        onClick={handleChangePassword}
                        className="px-6 py-2 bg-secondary text-secondary-foreground text-[10px] font-bold uppercase tracking-widest hover:bg-secondary/90 transition-all rounded-lg cursor-pointer"
                      >
                        Change Admin Password
                      </button>
                      
                      <button 
                        type="button"
                        onClick={() => setShowDeleteConfirm(true)}
                        disabled={isFounder || user?.email?.toLowerCase() === 'sapientman46@gmail.com'}
                        className="px-6 py-2 bg-rose-600 text-white text-[10px] font-bold uppercase tracking-widest hover:bg-rose-700 transition-all flex items-center gap-2 rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-3 h-3" /> Delete Account & All Data
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'whatsapp' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center border-b border-border pb-2">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">WhatsApp Message Templates</h3>
                </div>
                
                <div className="p-4 bg-amber-500/10 border border-amber-500/20 flex gap-4 mb-6">
                  <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0" />
                  <div className="space-y-1">
                    <p className="text-[10px] text-amber-500 uppercase tracking-widest font-bold">Available Shortcodes:</p>
                    <p className="text-[9px] text-amber-500/80 uppercase tracking-widest leading-relaxed">
                      {"{{companyName}}, {{voucherNo}}, {{date}}, {{currency}}, {{totalAmount}}, {{narration}}, {{vType}}"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {Object.entries(localWhatsappTemplates).map(([key, value]) => (
                    <div key={key} className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase font-bold">{key} Voucher Template</label>
                      <textarea 
                        value={value} 
                        onChange={(e) => setLocalWhatsappTemplates({
                          ...localWhatsappTemplates,
                          [key]: e.target.value
                        })}
                        rows={4}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground font-sans" 
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'notifications' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center border-b border-border pb-2">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">Popup Notification Messages</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2 min-w-0">
                    <label className="text-[10px] text-gray-500 uppercase">Voucher Saved Message</label>
                    <input 
                      type="text" 
                      value={localNotifications.voucherSaved || ''} 
                      onChange={(e) => setLocalNotifications({...localNotifications, voucherSaved: e.target.value})}
                      className="w-full max-w-md bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                    />
                  </div>
                  <div className="space-y-2 min-w-0">
                    <label className="text-[10px] text-gray-500 uppercase">Ledger Created Message</label>
                    <input 
                      type="text" 
                      value={localNotifications.ledgerCreated || ''} 
                      onChange={(e) => setLocalNotifications({...localNotifications, ledgerCreated: e.target.value})}
                      className="w-full max-w-md bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                    />
                  </div>
                  <div className="space-y-2 min-w-0">
                    <label className="text-[10px] text-gray-500 uppercase">Stock Item Created Message</label>
                    <input 
                      type="text" 
                      value={localNotifications.itemCreated || ''} 
                      onChange={(e) => setLocalNotifications({...localNotifications, itemCreated: e.target.value})}
                      className="w-full max-w-md bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                    />
                  </div>
                  <div className="space-y-2 min-w-0">
                    <label className="text-[10px] text-gray-500 uppercase">Settings Updated Message</label>
                    <input 
                      type="text" 
                      value={localNotifications.settingsUpdated || ''} 
                      onChange={(e) => setLocalNotifications({...localNotifications, settingsUpdated: e.target.value})}
                      className="w-full max-w-md bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                    />
                  </div>
                </div>

                <div className="mt-8 space-y-4">
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">System Alerts</h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {([
                      { key: 'largeTransactionAlert', label: t('settingsWb.alertLargeTx'), defaultVal: true },
                      { key: 'dailySummaryReport', label: t('settingsWb.alertDailySummary'), defaultVal: false },
                      { key: 'reorderLevelAlert', label: t('settingsWb.alertReorder'), defaultVal: true },
                      { key: 'systemUpdateAlert', label: t('settingsWb.alertSystemUpdates'), defaultVal: true },
                    ] as const).map((item) => {
                      const isOn = (localNotifications as any)?.[item.key] ?? item.defaultVal;
                      return (
                        <div key={item.key} className="flex items-center justify-between px-4 py-3 bg-foreground/5 border border-border gap-4 min-w-0 h-full">
                          <span className="text-xs font-medium text-foreground min-w-0 leading-snug">{item.label}</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isOn}
                            onClick={() =>
                              setLocalNotifications((prev: any) => ({
                                ...prev,
                                [item.key]: !isOn,
                              }))
                            }
                            className={cn(
                              'w-10 h-5 rounded-full relative cursor-pointer transition-colors shrink-0',
                              isOn ? 'bg-highlight' : 'bg-muted-foreground/30'
                            )}
                          >
                            <span
                              className={cn(
                                'absolute top-1 w-3 h-3 rounded-full bg-white transition-all',
                                isOn ? 'right-1' : 'left-1'
                              )}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'sounds' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center border-b border-border pb-2">
                  <div className="space-y-0.5">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">Sound Scheme Configuration</h3>
                    <p className="text-[10px] text-gray-400 font-mono">Personalize computer software-style sound effects & audio cues</p>
                  </div>
                </div>

                <div className="bg-foreground/5 border border-border p-5 rounded-lg space-y-6 font-mono">
                  {/* General Controls */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="flex items-center justify-between p-4 bg-background border border-border">
                      <div>
                        <h4 className="text-xs font-bold text-foreground uppercase">Enable Sound Effects</h4>
                        <p className="text-[10px] text-gray-500">Mute or play application operational sounds.</p>
                      </div>
                      <button 
                        onClick={() => setLocalSoundEnabled(!localSoundEnabled)}
                        type="button"
                        className={cn(
                          "w-10 h-5 rounded-full transition-colors relative",
                          localSoundEnabled ? "bg-highlight" : "bg-muted-foreground/30"
                        )}
                      >
                        <div className={cn(
                          "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                          localSoundEnabled ? "right-1" : "left-1"
                        )} />
                      </button>
                    </div>

                    <div className="space-y-2 p-4 bg-background border border-border">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] text-gray-500 uppercase font-bold">Main Volume</label>
                        <span className="text-[10px] text-primary font-bold">{Math.round(localSoundVolume * 100)}%</span>
                      </div>
                      <input 
                        type="range" 
                        min="0" 
                        max="1" 
                        step="0.05"
                        value={localSoundVolume} 
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setLocalSoundVolume(val);
                          // Temporarily update soundService volume for live testing
                          soundService.setSettings(localSoundEnabled, val, localSoundScheme, {
                            success: localSoundSuccess,
                            error: localSoundError,
                            warning: localSoundWarning,
                            delete: localSoundDelete,
                            click: localSoundClick,
                            navigation: localSoundNavigation
                          });
                        }}
                        className="w-full accent-primary bg-foreground/10 h-1.5 rounded-sm outline-none cursor-pointer" 
                      />
                    </div>
                  </div>

                  {/* Scheme Switcher */}
                  <div className="space-y-2 p-4 bg-background border border-border rounded-lg">
                    <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">Active Audio Scheme</label>
                    <div className="grid grid-cols-3 gap-2 max-w-xl">
                      {(['system', 'custom', 'off'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            setLocalSoundScheme(mode);
                            // Temporarily update soundService for live testing
                            soundService.setSettings(localSoundEnabled, localSoundVolume, mode, {
                              success: localSoundSuccess,
                              error: localSoundError,
                              warning: localSoundWarning,
                              delete: localSoundDelete,
                              click: localSoundClick,
                              navigation: localSoundNavigation
                            });
                          }}
                          className={cn(
                            "py-2 text-[10px] uppercase font-bold tracking-widest border rounded-md transition-all text-center cursor-pointer",
                            localSoundScheme === mode 
                              ? "bg-primary text-primary-foreground border-primary" 
                              : "bg-background text-gray-500 border-border hover:border-gray-400"
                          )}
                        >
                          {mode === 'system' ? '💻 Procedural' : mode === 'custom' ? '🔗 Custom URLs' : '🔇 Mute'}
                        </button>
                      ))}
                    </div>
                    <p className="text-[9px] text-gray-500 uppercase italic leading-relaxed mt-1">
                      {localSoundScheme === 'system' && "Procedural: Sounds are synthesized in real-time with Web Audio API (extremely fast and lightweight)."}
                      {localSoundScheme === 'custom' && "Custom URLs: Sounds are loaded dynamically from direct web resource links (supports custom mp3/wav links)."}
                      {localSoundScheme === 'off' && "Mute: Disables all software operational sound feedback."}
                    </p>
                  </div>

                  {/* Sound Links Config */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-foreground uppercase tracking-wider border-b border-border/50 pb-1">Sound Links Mapping</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {[
                        { key: 'success', label: 'Success Operation Chime', val: localSoundSuccess, set: setLocalSoundSuccess, placeholder: 'https://assets.mixkit.co/active_storage/sfx/2013/2013-84.wav' },
                        { key: 'error', label: 'Critical Error Buzz', val: localSoundError, set: setLocalSoundError, placeholder: 'https://assets.mixkit.co/active_storage/sfx/951/951-84.wav' },
                        { key: 'warning', label: 'Alert / Verification Warning', val: localSoundWarning, set: setLocalSoundWarning, placeholder: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-84.wav' },
                        { key: 'delete', label: 'Deletion swoosh', val: localSoundDelete, set: setLocalSoundDelete, placeholder: 'https://assets.mixkit.co/active_storage/sfx/2205/2205-84.wav' },
                        { key: 'click', label: 'Element click / Tap', val: localSoundClick, set: setLocalSoundClick, placeholder: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-84.wav' },
                        { key: 'navigation', label: 'Page Sweep / Tab Switch', val: localSoundNavigation, set: setLocalSoundNavigation, placeholder: 'https://assets.mixkit.co/active_storage/sfx/2324/2324-84.wav' }
                      ].map((item) => (
                        <div key={item.key} className="space-y-2 p-3.5 bg-background border border-border/60 rounded-lg min-w-0 h-full">
                          <div className="flex justify-between items-center gap-2">
                            <label className="text-[10px] text-foreground uppercase font-bold truncate">{item.label}</label>
                            <button
                              type="button"
                              onClick={() => {
                                // Direct test play
                                soundService.play(item.key as any);
                              }}
                              className="px-2 py-0.5 bg-foreground/10 text-foreground border border-border/80 text-[8px] uppercase tracking-wider hover:bg-foreground hover:text-background transition-colors font-bold font-mono rounded-sm shrink-0 cursor-pointer"
                            >
                              ▶ Play Test
                            </button>
                          </div>
                          <div className="flex gap-2">
                            <input 
                              type="text" 
                              disabled={localSoundScheme !== 'custom'}
                              value={item.val} 
                              onChange={(e) => {
                                item.set(e.target.value);
                                // Sync temporarily on change
                                soundService.setSettings(localSoundEnabled, localSoundVolume, localSoundScheme, {
                                  success: item.key === 'success' ? e.target.value : localSoundSuccess,
                                  error: item.key === 'error' ? e.target.value : localSoundError,
                                  warning: item.key === 'warning' ? e.target.value : localSoundWarning,
                                  delete: item.key === 'delete' ? e.target.value : localSoundDelete,
                                  click: item.key === 'click' ? e.target.value : localSoundClick,
                                  navigation: item.key === 'navigation' ? e.target.value : localSoundNavigation
                                });
                              }}
                              placeholder={localSoundScheme === 'custom' ? item.placeholder : `Using default procedural synthesizer tone`}
                              className="flex-1 min-w-0 bg-background border border-border text-foreground p-2 text-xs outline-none focus:border-foreground disabled:bg-gray-500/10 disabled:text-gray-500 disabled:border-border/30" 
                            />
                            {localSoundScheme === 'custom' && item.val && (
                              <button
                                type="button"
                                onClick={() => {
                                  item.set('');
                                  soundService.setSettings(localSoundEnabled, localSoundVolume, localSoundScheme, {
                                    success: item.key === 'success' ? '' : localSoundSuccess,
                                    error: item.key === 'error' ? '' : localSoundError,
                                    warning: item.key === 'warning' ? '' : localSoundWarning,
                                    delete: item.key === 'delete' ? '' : localSoundDelete,
                                    click: item.key === 'click' ? '' : localSoundClick,
                                    navigation: item.key === 'navigation' ? '' : localSoundNavigation
                                  });
                                }}
                                className="px-2 border border-rose-500 text-rose-500 text-[10px] font-bold uppercase tracking-widest hover:bg-rose-500 hover:text-white transition-colors shrink-0 cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                          {localSoundScheme === 'custom' && (
                            <p className="text-[8px] text-gray-500 font-sans mt-0.5">Paste any direct audio file URL ending in .mp3, .wav, or .ogg</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
    </>
  );

  const renderWorkbenchPanels = () => (
    <>
      <SettingsWorkbenchPanels
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        uiConfig={settingsUiConfig}
        onRequestLanguageChange={handleRequestLanguageChange}
        localCompanyName={localCompanyName}
        setLocalCompanyName={setLocalCompanyName}
        localCompanyLogo={localCompanyLogo}
        setLocalCompanyLogo={setLocalCompanyLogo}
        localCompanyAddress={localCompanyAddress}
        setLocalCompanyAddress={setLocalCompanyAddress}
        localSlogan={localSlogan}
        setLocalSlogan={setLocalSlogan}
        localPrintPhone={localPrintPhone}
        setLocalPrintPhone={setLocalPrintPhone}
        localPrintEmail={localPrintEmail}
        setLocalPrintEmail={setLocalPrintEmail}
        localPrintWebsite={localPrintWebsite}
        setLocalPrintWebsite={setLocalPrintWebsite}
        localFinancialYearStart={localFinancialYearStart}
        setLocalFinancialYearStart={setLocalFinancialYearStart}
        localDateFormat={localDateFormat}
        setLocalDateFormat={setLocalDateFormat}
        localBaseCurrencySymbol={localBaseCurrencySymbol}
        setLocalBaseCurrencySymbol={setLocalBaseCurrencySymbol}
        localTimezone={localTimezone}
        setLocalTimezone={setLocalTimezone}
        handleLogoUpload={handleLogoUpload}
        handleSaveGeneral={handleSaveGeneral}
        theme={theme}
        setTheme={setTheme}
        localEnglishFont={localEnglishFont}
        setLocalEnglishFont={setLocalEnglishFont}
        localBanglaFont={localBanglaFont}
        setLocalBanglaFont={setLocalBanglaFont}
        localMenuBarStyle={localMenuBarStyle}
        setLocalMenuBarStyle={setLocalMenuBarStyle}
        localSidebarBgColor={localSidebarBgColor}
        setLocalSidebarBgColor={setLocalSidebarBgColor}
        localSidebarTextColor={localSidebarTextColor}
        setLocalSidebarTextColor={setLocalSidebarTextColor}
        localLayoutWidth={localLayoutWidth}
        setLocalLayoutWidth={setLocalLayoutWidth}
        localUIStyle={localUIStyle}
        setLocalUIStyle={setLocalUIStyle}
        colourSystemMode={colourSystemMode}
        localGlassBackground={localGlassBackground}
        setLocalGlassBackground={setLocalGlassBackground}
        localDashboardDesign={localDashboardDesign}
        setLocalDashboardDesign={setLocalDashboardDesign}
        localCustomControlCenterTheme={localCustomControlCenterTheme}
        setLocalCustomControlCenterTheme={setLocalCustomControlCenterTheme}
        localSplashSubDesign={localSplashSubDesign}
        setLocalSplashSubDesign={setLocalSplashSubDesign}
        localShowRunningBalance={localShowRunningBalance}
        setLocalShowRunningBalance={setLocalShowRunningBalance}
        localShowQuickActions={localShowQuickActions}
        setLocalShowQuickActions={setLocalShowQuickActions}
        localDashboardQuickActions={localDashboardQuickActions}
        setLocalDashboardQuickActions={setLocalDashboardQuickActions}
        localDashboardCards={localDashboardCards}
        setLocalDashboardCards={setLocalDashboardCards}
        localShowMobileNav={localShowMobileNav}
        setLocalShowMobileNav={setLocalShowMobileNav}
        localMobileBottomNavItems={localMobileBottomNavItems}
        setLocalMobileBottomNavItems={setLocalMobileBottomNavItems}
        localShowScrollingBar={localShowScrollingBar}
        setLocalShowScrollingBar={setLocalShowScrollingBar}
        localSidebarDefaultExpanded={localSidebarDefaultExpanded}
        setLocalSidebarDefaultExpanded={setLocalSidebarDefaultExpanded}
        systemUiStyle={systemUiStyle}
        systemMenuBarStyle={systemMenuBarStyle}
        globalDashboardDesign={globalDashboardDesign}
        menuGroups={menuGroups}
        handleSaveUI={handleSaveUI}
        onNotifyMaxFour={() => showNotification(t('settingsWb.maxFourWarning'), 'info')}
        localSoundEnabled={localSoundEnabled}
        setLocalSoundEnabled={setLocalSoundEnabled}
        localSoundVolume={localSoundVolume}
        setLocalSoundVolume={setLocalSoundVolume}
        localSoundScheme={localSoundScheme}
        setLocalSoundScheme={setLocalSoundScheme}
        localSoundSuccess={localSoundSuccess}
        setLocalSoundSuccess={setLocalSoundSuccess}
        localSoundError={localSoundError}
        setLocalSoundError={setLocalSoundError}
        localSoundWarning={localSoundWarning}
        setLocalSoundWarning={setLocalSoundWarning}
        localSoundDelete={localSoundDelete}
        setLocalSoundDelete={setLocalSoundDelete}
        localSoundClick={localSoundClick}
        setLocalSoundClick={setLocalSoundClick}
        localSoundNavigation={localSoundNavigation}
        setLocalSoundNavigation={setLocalSoundNavigation}
        onSyncSoundsPreview={(enabled, volume, scheme, overrides) => {
          soundService.setSettings(enabled, volume, scheme, {
            success: overrides?.success ?? localSoundSuccess,
            error: overrides?.error ?? localSoundError,
            warning: overrides?.warning ?? localSoundWarning,
            delete: overrides?.delete ?? localSoundDelete,
            click: overrides?.click ?? localSoundClick,
            navigation: overrides?.navigation ?? localSoundNavigation,
          });
        }}
        onPlaySoundTest={(key) => soundService.play(key)}
        handleSaveSounds={handleSaveSounds}
        localRefNoFormat={localRefNoFormat}
        setLocalRefNoFormat={setLocalRefNoFormat}
        localShowFreeQty={localShowFreeQty}
        setLocalShowFreeQty={setLocalShowFreeQty}
        localShowDiscPercent={localShowDiscPercent}
        setLocalShowDiscPercent={setLocalShowDiscPercent}
        localShowTaxPercent={localShowTaxPercent}
        setLocalShowTaxPercent={setLocalShowTaxPercent}
        localShowCurrency={localShowCurrency}
        setLocalShowCurrency={setLocalShowCurrency}
        localShowExRate={localShowExRate}
        setLocalShowExRate={setLocalShowExRate}
        handleSaveVoucher={handleSaveVoucher}
        localPrintHeader={localPrintHeader}
        setLocalPrintHeader={setLocalPrintHeader}
        localPrintFooter={localPrintFooter}
        setLocalPrintFooter={setLocalPrintFooter}
        localShowPrintHeader={localShowPrintHeader}
        setLocalShowPrintHeader={setLocalShowPrintHeader}
        localShowPrintPhone={localShowPrintPhone}
        setLocalShowPrintPhone={setLocalShowPrintPhone}
        localShowPrintEmail={localShowPrintEmail}
        setLocalShowPrintEmail={setLocalShowPrintEmail}
        localShowPrintWebsite={localShowPrintWebsite}
        setLocalShowPrintWebsite={setLocalShowPrintWebsite}
        localShowPrintFooter={localShowPrintFooter}
        setLocalShowPrintFooter={setLocalShowPrintFooter}
        voucherPrintLocationEnabled={canConfigurePrintLocation}
        localShowPrintItemLocation={localShowPrintItemLocation}
        setLocalShowPrintItemLocation={setLocalShowPrintItemLocation}
        localShowPrintItemDescription={localShowPrintItemDescription}
        setLocalShowPrintItemDescription={setLocalShowPrintItemDescription}
        localShowPrintNarration={localShowPrintNarration}
        setLocalShowPrintNarration={setLocalShowPrintNarration}
        localShowPrintPartyName={localShowPrintPartyName}
        setLocalShowPrintPartyName={setLocalShowPrintPartyName}
        localShowPrintPartyAddress={localShowPrintPartyAddress}
        setLocalShowPrintPartyAddress={setLocalShowPrintPartyAddress}
        localShowPrintPartyPhone={localShowPrintPartyPhone}
        setLocalShowPrintPartyPhone={setLocalShowPrintPartyPhone}
        localShowPrintPartyEmail={localShowPrintPartyEmail}
        setLocalShowPrintPartyEmail={setLocalShowPrintPartyEmail}
        localShowPrintShipToName={localShowPrintShipToName}
        setLocalShowPrintShipToName={setLocalShowPrintShipToName}
        localShowPrintShipToAddress={localShowPrintShipToAddress}
        setLocalShowPrintShipToAddress={setLocalShowPrintShipToAddress}
        localShowPrintShipToPhone={localShowPrintShipToPhone}
        setLocalShowPrintShipToPhone={setLocalShowPrintShipToPhone}
        localPrintShipToLabel={localPrintShipToLabel}
        setLocalPrintShipToLabel={setLocalPrintShipToLabel}
        localPrintSignature1={localPrintSignature1}
        setLocalPrintSignature1={setLocalPrintSignature1}
        localPrintSignature2={localPrintSignature2}
        setLocalPrintSignature2={setLocalPrintSignature2}
        localPrintSignature3={localPrintSignature3}
        setLocalPrintSignature3={setLocalPrintSignature3}
        localShowSignature1={localShowSignature1}
        setLocalShowSignature1={setLocalShowSignature1}
        localShowSignature2={localShowSignature2}
        setLocalShowSignature2={setLocalShowSignature2}
        localShowSignature3={localShowSignature3}
        setLocalShowSignature3={setLocalShowSignature3}
        localSignatureAlignment={localSignatureAlignment}
        setLocalSignatureAlignment={(v) => setLocalSignatureAlignment(v as any)}
        handleSavePrint={handleSavePrint}
        localReportLayout={localReportLayout}
        setLocalReportLayout={(v) => setLocalReportLayout(v as any)}
        handleSaveReports={handleSaveReports}
        enableTax={enableTax}
        enableCRM={enableCRM}
        enableSupplyChain={enableSupplyChain}
        enableInventory={enableInventory}
        enableDataExport={enableDataExport}
        enableAI={enableAI}
        companyFeatures={visibleCompanyFeatures}
        onToggleSettingModule={(id, nextVal) => {
          updateSettings({ [id]: nextVal });
          showNotification(notifications.settingsUpdated);
        }}
        onToggleCompanyFeature={toggleFeature}
        localTallyVaultEnabled={localTallyVaultEnabled}
        handleToggleTallyVault={handleToggleTallyVault}
        localSecurityControlEnabled={localSecurityControlEnabled}
        handleToggleSecurityControl={handleToggleSecurityControl}
        handleChangePassword={handleChangePassword}
        onOpenDeleteAccountModal={() => setShowDeleteConfirm(true)}
        canDeleteAccount={!(isFounder || user?.email?.toLowerCase() === 'sapientman46@gmail.com')}
        resolvedPlan={resolvedPlan}
        companySubscriptionStatus={company?.subscriptionStatus}
        companyPlanType={company?.planType}
        companyExpiryText={companyExpiryText}
        companyCreatedText={companyCreatedText}
        companyCreatedByText={companyCreatedByText}
        booksBeginningText={booksBeginningText}
        companySubscriptionPeriodText={companySubscriptionPeriodText}
        companyRemainingDaysText={companyRemainingDaysText}
        companyRemainingDays={companyRemainingDays}
        companyCustomLimits={company?.customLimits}
        subscriptionFeaturesList={subscriptionFeaturesList}
        localNotifications={localNotifications}
        setLocalNotifications={setLocalNotifications}
        handleSaveNotifications={handleSaveNotifications}
        localWhatsappTemplates={localWhatsappTemplates}
        setLocalWhatsappTemplates={setLocalWhatsappTemplates}
        handleSaveWhatsApp={handleSaveWhatsApp}
        backupHistory={backupHistory}
        handleDownloadJsonBackup={handleDownloadJsonBackup}
        handleDownloadExcelBackup={handleDownloadExcelBackup}
        onTriggerRestoreUpload={() => restoreFileInputRef.current?.click()}
        handleClearBackupHistory={handleClearBackupHistory}
        localSmtp={localSmtp}
        setOpenSmtpModal={() => setIsSmtpModalOpen(true)}
        localDrive={localDrive}
        setOpenDriveModal={() => setIsDriveModalOpen(true)}
        localSms={localSms}
        setOpenSmsModal={() => setIsSmsModalOpen(true)}
      />
      <input
        ref={restoreFileInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleRestoreFileSelected}
        className="hidden"
      />
    </>
  );

  return (
    <>
      {settingsPageUiStyle === 'workbench' ? (
        <SettingsWorkbench
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={(tabId) => setActiveTab(tabId)}
          uiConfig={settingsUiConfig}
          onOpenConfig={() => setIsWorkbenchConfigOpen(true)}
          onSaveActive={activeTabSaveConfig ? handleSaveActiveTab : null}
          isSaving={isSavingActive}
          saveLabel={activeTabSaveConfig?.label}
          renderTabContent={renderWorkbenchPanels}
        />
      ) : (
        <div className="flex flex-col h-[calc(100dvh-3.5rem)] overflow-hidden bg-background font-mono transition-colors">
          {/* Fixed Header Section with Profile-style Pinned Save */}
          <div className="shrink-0 bg-background border-b border-border shadow-sm px-4 lg:px-6 py-3 z-30 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-4 min-w-0">
              <h1 className="text-xl lg:text-2xl font-mono text-foreground uppercase tracking-tighter truncate">{t('settings.systemSettings')}</h1>
              <p className="text-[10px] text-gray-500 uppercase tracking-widest hidden sm:block">{t('settings.configureEnvironment')}</p>
            </div>
            {activeTabSaveConfig && (
              <button
                type="button"
                onClick={handleSaveActiveTab}
                disabled={isSavingActive}
                className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer shrink-0"
              >
                {isSavingActive ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{isSavingActive ? (language === 'bn' ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : activeTabSaveConfig.label}</span>
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-6">
            <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
              {/* Tabs */}
              <div className="w-full lg:w-64 flex lg:flex-col overflow-x-auto no-scrollbar lg:overflow-visible gap-1 pb-2 lg:pb-0 lg:shrink-0">
                {tabs.map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-shrink-0 lg:w-full flex items-center gap-3 px-4 py-3 text-[11px] uppercase tracking-widest transition-all ${
                      activeTab === tab.id 
                        ? 'bg-primary text-primary-foreground font-bold' 
                        : 'text-gray-500 hover:bg-foreground/10 hover:text-foreground border border-transparent lg:border-none'
                    }`}
                  >
                    <tab.icon className="w-4 h-4" />
                    <span className="whitespace-nowrap">{tab.label}</span>
                  </button>
                ))}
              </div>

              {/* Content */}
              <div className="flex-1 bg-card border border-border p-4 lg:p-8 min-w-0">
                {renderTabPanels()}
              </div>
            </div>
          </div>
        </div>
      )}

      <SettingsConfigModal
        isOpen={isWorkbenchConfigOpen}
        onClose={() => setIsWorkbenchConfigOpen(false)}
        config={settingsUiConfig}
        onSave={handleSaveSettingsUiConfig}
      />

      {/* Restore Preview & Confirmation Modal */}
      <EnterpriseModal
        isOpen={Boolean(isRestoreModalOpen && pendingRestorePayload)}
        onClose={() => !isRestoring && setIsRestoreModalOpen(false)}
        title={t('settingsWb.restoreConfirmTitle')}
        subtitle={t('settingsWb.restoreConfirmDesc')}
        icon={<Upload className="w-4 h-4 text-amber-500" />}
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              disabled={isRestoring}
              onClick={() => setIsRestoreModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={isRestoring}
              onClick={handleConfirmRestore}
              className="px-5 py-2 rounded-lg bg-primary text-primary-foreground font-bold text-xs inline-flex items-center gap-1.5 hover:bg-primary/90 cursor-pointer disabled:opacity-50"
            >
              {isRestoring && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('settingsWb.restoreApply')}</span>
            </button>
          </div>
        }
      >
        {pendingRestorePayload && (
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] leading-relaxed flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>{t('settingsWb.restoreSettingsOnlyWarning')}</span>
            </div>
            <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">{t('settingsWb.fileLabel')}:</span>
                <span className="font-mono font-semibold text-foreground">{pendingRestorePayload.fileName}</span>
              </div>
              {pendingRestorePayload.companyName && (
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">{t('settingsWb.sourceCompany')}:</span>
                  <span className="font-semibold text-foreground">{pendingRestorePayload.companyName}</span>
                </div>
              )}
              {pendingRestorePayload.exportedAt && (
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">{t('settingsWb.exportedAt')}:</span>
                  <span className="font-mono text-foreground">{pendingRestorePayload.exportedAt}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">{t('settingsWb.configKeys')}:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{formatNumber(pendingRestorePayload.keyCount)}</span>
              </div>
            </div>
          </div>
        )}
      </EnterpriseModal>

      {/* Email (SMTP) Configuration Modal */}
      <EnterpriseModal
        isOpen={isSmtpModalOpen}
        onClose={() => setIsSmtpModalOpen(false)}
        title={t('settingsWb.smtpTitle')}
        subtitle={t('settingsWb.smtpSubtitle')}
        icon={<Mail className="w-4 h-4 text-primary" />}
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsSmtpModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="settings-smtp-form"
              className="px-5 py-2 rounded-lg bg-primary text-primary-foreground font-bold text-xs hover:bg-primary/90 cursor-pointer"
            >
              {t('common.saveConfiguration')}
            </button>
          </div>
        }
      >
        <form id="settings-smtp-form" onSubmit={handleSaveSmtpConfig} className="space-y-4">
          <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-muted/30">
            <span className="text-xs font-semibold text-foreground">{t('settingsWb.smtpEnabled')}</span>
            <button
              type="button"
              role="switch"
              aria-checked={localSmtp.enabled}
              onClick={() => setLocalSmtp(p => ({ ...p, enabled: !p.enabled }))}
              className={cn(
                'w-10 h-5 rounded-full relative cursor-pointer transition-colors',
                localSmtp.enabled ? 'bg-highlight' : 'bg-muted-foreground/30'
              )}
            >
              <span className={cn('absolute top-1 w-3 h-3 rounded-full bg-white transition-all', localSmtp.enabled ? 'right-1' : 'left-1')} />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-muted-foreground block mb-1">{t('settingsWb.smtpHost')}</label>
              <input
                type="text"
                value={localSmtp.host}
                onChange={e => setLocalSmtp(p => ({ ...p, host: e.target.value }))}
                placeholder="smtp.example.com"
                className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">{t('settingsWb.smtpPort')}</label>
              <input
                type="text"
                value={localSmtp.port}
                onChange={e => setLocalSmtp(p => ({ ...p, port: e.target.value }))}
                placeholder="587"
                className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs tabular-nums focus:outline-none focus:border-primary"
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">{t('settingsWb.smtpUser')}</label>
            <input
              type="text"
              value={localSmtp.user}
              onChange={e => setLocalSmtp(p => ({ ...p, user: e.target.value }))}
              placeholder="alerts@company.com"
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">{t('settingsWb.smtpFromName')}</label>
            <input
              type="text"
              value={localSmtp.fromName}
              onChange={e => setLocalSmtp(p => ({ ...p, fromName: e.target.value }))}
              placeholder={localCompanyName || 'Accounts Desk'}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </EnterpriseModal>

      {/* Google Drive Backup Folder Modal */}
      <EnterpriseModal
        isOpen={isDriveModalOpen}
        onClose={() => setIsDriveModalOpen(false)}
        title={t('settingsWb.googleDriveTitle')}
        subtitle={t('settingsWb.googleDriveSubtitle')}
        icon={<Cloud className="w-4 h-4 text-emerald-500" />}
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsDriveModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="settings-drive-form"
              className="px-5 py-2 rounded-lg bg-primary text-primary-foreground font-bold text-xs hover:bg-primary/90 cursor-pointer"
            >
              {t('common.saveConfiguration')}
            </button>
          </div>
        }
      >
        <form id="settings-drive-form" onSubmit={handleSaveDriveConfig} className="space-y-4">
          <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-muted/30">
            <span className="text-xs font-semibold text-foreground">{t('settingsWb.googleDriveEnabled')}</span>
            <button
              type="button"
              role="switch"
              aria-checked={localDrive.enabled}
              onClick={() => setLocalDrive(p => ({ ...p, enabled: !p.enabled }))}
              className={cn(
                'w-10 h-5 rounded-full relative cursor-pointer transition-colors',
                localDrive.enabled ? 'bg-highlight' : 'bg-muted-foreground/30'
              )}
            >
              <span className={cn('absolute top-1 w-3 h-3 rounded-full bg-white transition-all', localDrive.enabled ? 'right-1' : 'left-1')} />
            </button>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">{t('settingsWb.googleDriveFolder')}</label>
            <input
              type="text"
              value={localDrive.folder}
              onChange={e => setLocalDrive(p => ({ ...p, folder: e.target.value }))}
              placeholder="TallyFlow Backups"
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </EnterpriseModal>

      {/* SMS Gateway Modal */}
      <EnterpriseModal
        isOpen={isSmsModalOpen}
        onClose={() => setIsSmsModalOpen(false)}
        title={t('settingsWb.smsTitle')}
        subtitle={t('settingsWb.smsSubtitle')}
        icon={<Globe className="w-4 h-4 text-primary" />}
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsSmsModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="settings-sms-form"
              className="px-5 py-2 rounded-lg bg-primary text-primary-foreground font-bold text-xs hover:bg-primary/90 cursor-pointer"
            >
              {t('common.saveConfiguration')}
            </button>
          </div>
        }
      >
        <form id="settings-sms-form" onSubmit={handleSaveSmsConfig} className="space-y-4">
          <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-muted/30">
            <span className="text-xs font-semibold text-foreground">{t('settingsWb.smsEnabled')}</span>
            <button
              type="button"
              role="switch"
              aria-checked={localSms.enabled}
              onClick={() => setLocalSms(p => ({ ...p, enabled: !p.enabled }))}
              className={cn(
                'w-10 h-5 rounded-full relative cursor-pointer transition-colors',
                localSms.enabled ? 'bg-highlight' : 'bg-muted-foreground/30'
              )}
            >
              <span className={cn('absolute top-1 w-3 h-3 rounded-full bg-white transition-all', localSms.enabled ? 'right-1' : 'left-1')} />
            </button>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">{t('settingsWb.smsProvider')}</label>
            <input
              type="text"
              value={localSms.provider}
              onChange={e => setLocalSms(p => ({ ...p, provider: e.target.value }))}
              placeholder="SSLWireless / Twilio / BulkSMS"
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">{t('settingsWb.smsSenderId')}</label>
            <input
              type="text"
              value={localSms.senderId}
              onChange={e => setLocalSms(p => ({ ...p, senderId: e.target.value }))}
              placeholder="e.g. COMPANYERP"
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </EnterpriseModal>

      {/* Account Delete Confirmation EnterpriseModal */}
      <EnterpriseModal
        isOpen={showDeleteConfirm}
        onClose={() => !isDeleting && setShowDeleteConfirm(false)}
        title={t('settingsWb.deleteAccountTitle')}
        subtitle={user?.email}
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        size="md"
        className="max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              data-confirm-cancel="true"
              disabled={isDeleting}
              onClick={() => setShowDeleteConfirm(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={deleteConfirmBtnRef}
              type="button"
              disabled={isDeleting}
              onClick={handleDeleteAccount}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
            >
              {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('settingsWb.deleteAccountButton')}</span>
            </button>
          </div>
        }
      >
        <p className="text-xs sm:text-sm text-foreground leading-relaxed">
          {t('settingsWb.deleteAccountConfirmDesc')}
        </p>
      </EnterpriseModal>
      {/* Language Switch Confirmation EnterpriseModal */}
      <EnterpriseModal
        isOpen={pendingLanguage !== null}
        onClose={() => setPendingLanguage(null)}
        title={language === 'bn' ? 'ভাষা পরিবর্তনের নিশ্চিতকরণ' : 'Confirm Language Change'}
        subtitle={
          pendingLanguage === 'bn'
            ? (language === 'bn' ? 'অ্যাপের ভাষা বাংলায় পরিবর্তন করা হবে' : 'Switch application language to বাংলা (Bangla)')
            : (language === 'bn' ? 'অ্যাপের ভাষা ইংরেজিতে পরিবর্তন করা হবে' : 'Switch application language to English')
        }
        icon={<Globe className="w-4 h-4 text-primary" />}
        size="md"
        className="max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setPendingLanguage(null)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={handleConfirmLanguageChange}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold shadow-xs cursor-pointer"
            >
              {language === 'bn' ? 'নিশ্চিত করুন' : 'Confirm Switch'}
            </button>
          </div>
        }
      >
        <p className="text-xs sm:text-sm text-foreground leading-relaxed">
          {pendingLanguage === 'bn'
            ? (language === 'bn'
              ? 'আপনি কি নিশ্চিত যে ইন্টারফেসের ভাষা বাংলায় পরিবর্তন করতে চান? বাতিল করলে বর্তমান ভাষা অপরিবর্তিত থাকবে।'
              : 'Are you sure you want to switch the interface language to বাংলা? Cancelling will keep your current language unchanged.')
            : (language === 'bn'
              ? 'আপনি কি নিশ্চিত যে ইন্টারফেসের ভাষা ইংরেজিতে পরিবর্তন করতে চান? বাতিল করলে বর্তমান ভাষা অপরিবর্তিত থাকবে।'
              : 'Are you sure you want to switch the interface language to English? Cancelling will keep your current language unchanged.')}
        </p>
      </EnterpriseModal>
    </>
  );
}
