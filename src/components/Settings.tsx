import React, { useState } from 'react';
import { Search, Settings as SettingsIcon, Shield, Bell, Database, Keyboard, Globe, Check, AlertCircle, Save, Printer, Cloud, Share2, MessageSquare, Mail, Download, Upload, History, Loader2, Trash2, Building2, ClipboardList, LayoutDashboard, Palette, CreditCard, Zap, CheckCircle2, Package, Volume2, Layout, GitBranch, GitCommit, UploadCloud, Terminal, ExternalLink, RefreshCw } from 'lucide-react';
import * as LucideIcons from 'lucide-react';
import { useSettings, SIDEBAR_BG_OPTIONS, SIDEBAR_TEXT_OPTIONS, SKELETON_PAGE_MODULES } from '../contexts/SettingsContext';
import { useNotification } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import { erpService } from '../services/erpService';
import { updateDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { useNavigate, Link } from 'react-router-dom';
import { cn } from '../lib/utils';
import { NAV_ITEMS } from '../constants/navigation';
import { MenuConfig } from '../types';
import { useTheme, Theme } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { soundService } from '../services/soundService';
import { ReportBuilderModal } from './ReportBuilderModal';
import { RELEASE_NOTES, LATEST_VERSION } from '../data/releaseNotes';
import { ReleaseManagerModal } from './ReleaseManagerModal';
import { DEFAULT_APP_BRANDING } from '../constants/appIdentity';
import { ResilientImage } from './ImageNotFoundFrame';

export function Settings({ activeTab: initialTab }: { activeTab?: string }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const { 
    searchPlaceholder,
    searchHelpText,
    showSearchShortcut,
    searchIconColor,
    appIdentity,
    developerContactText
  } = useSettings();
  const [localSearchPlaceholder, setLocalSearchPlaceholder] = useState(searchPlaceholder || '');
  const [localSearchHelpText, setLocalSearchHelpText] = useState(searchHelpText || '');
  const [localShowSearchShortcut, setLocalShowSearchShortcut] = useState(showSearchShortcut ?? true);
  const [localSearchIconColor, setLocalSearchIconColor] = useState(searchIconColor || '');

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
    printSignature1,
    printSignature2,
    printSignature3,
    showSignature1,
    showSignature2,
    showSignature3,
    signatureAlignment,
    showDeveloperContact,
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
    glassBackground,
    customControlCenterTheme,
    splashSubDesign,
    notificationDuration,
    notificationAnimationStyle,
    notificationStyle,
    notificationPosition,
    appVersion,
    menuBarStyle,
    layoutWidth,
    sidebarDefaultExpanded,
    enableTax,
    enableCRM,
    enableSupplyChain,
    enableInventory,
    enableDataExport,
    enableAI,
    enableHelpButton,
    pwaEnabled,
    showGoToShortcut,
    showScrollingBar,
    showQuickActions,
    dashboardQuickActions = ['voucher', 'item', 'ledger', 'godown', 'users'],
    dashboardCards = ['revenue', 'profit', 'ledgers', 'stock'],
    englishFont,
    banglaFont,
    notifications, 
    whatsappTemplates,
    features = [], 
    activePlan,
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
    skeletonEnabled,
    skeletonDashboardOnly,
    skeletonTheme,
    skeletonSpeed,
    skeletonPageOverrides,
    updateSettings,
    updateUserSettings
  } = useSettings();
  const { showNotification } = useNotification();
  const [activeTab, setActiveTab] = useState(initialTab || 'company');

  // Update activeTab if initialTab changes (from route)
  React.useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);
  
  // Local state for form fields
  const [localCompanyName, setLocalCompanyName] = useState(companyName || '');
  const [localCompanyLogo, setLocalCompanyLogo] = useState(companyLogo || '');
  const [localCompanyAddress, setLocalCompanyAddress] = useState(companyAddress || '');
  const [localSlogan, setLocalSlogan] = useState(slogan || '');
  const [localMenuBarStyle, setLocalMenuBarStyle] = useState(menuBarStyle || 'classic');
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
  const [localPrintSignature1, setLocalPrintSignature1] = useState(printSignature1 || '');
  const [localPrintSignature2, setLocalPrintSignature2] = useState(printSignature2 || '');
  const [localPrintSignature3, setLocalPrintSignature3] = useState(printSignature3 || '');
  const [localShowSignature1, setLocalShowSignature1] = useState(showSignature1 ?? true);
  const [localShowSignature2, setLocalShowSignature2] = useState(showSignature2 ?? true);
  const [localShowSignature3, setLocalShowSignature3] = useState(showSignature3 ?? true);
  const [localSignatureAlignment, setLocalSignatureAlignment] = useState(signatureAlignment || 'spread');
  const [localShowDeveloperContact, setLocalShowDeveloperContact] = useState(showDeveloperContact ?? true);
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
  const [isReportBuilderOpen, setIsReportBuilderOpen] = useState(false);
  const [localDashboardDesign, setLocalDashboardDesign] = useState(globalDashboardDesign || dashboardDesign || 'workbench');
  const [localUIStyle, setLocalUIStyle] = useState(uiStyle || 'UI/UX 1');
  const [localGlassBackground, setLocalGlassBackground] = useState(glassBackground || 'default');
  const [localCustomControlCenterTheme, setLocalCustomControlCenterTheme] = useState<'emerald' | 'indigo' | 'slate' | 'cyber'>(customControlCenterTheme || 'emerald');
  const [localSplashSubDesign, setLocalSplashSubDesign] = useState<'grid' | 'neon' | 'editorial'>(splashSubDesign || 'grid');
  const [localNotificationAnimationStyle, setLocalNotificationAnimationStyle] = useState(notificationAnimationStyle || 'default');
  const [localNotificationStyle, setLocalNotificationStyle] = useState(notificationStyle || 'default');
  const [localNotificationPosition, setLocalNotificationPosition] = useState(notificationPosition || 'bottom-right');
  const [localNotificationDuration, setLocalNotificationDuration] = useState(notificationDuration || 5000);
  const [localSidebarDefaultExpanded, setLocalSidebarDefaultExpanded] = useState(sidebarDefaultExpanded ?? true);
  const [localShowScrollingBar, setLocalShowScrollingBar] = useState(showScrollingBar ?? false);
  const [localShowGoToShortcut, setLocalShowGoToShortcut] = useState(showGoToShortcut ?? true);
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
  const [localSkeletonEnabled, setLocalSkeletonEnabled] = useState(skeletonEnabled ?? true);
  const [localSkeletonDashboardOnly, setLocalSkeletonDashboardOnly] = useState(skeletonDashboardOnly ?? true);
  const [localSkeletonTheme, setLocalSkeletonTheme] = useState<'classic' | 'modern' | 'glass' | 'neon'>(skeletonTheme || 'modern');
  const [localSkeletonSpeed, setLocalSkeletonSpeed] = useState<'slow' | 'normal' | 'fast'>(skeletonSpeed || 'normal');
  const [localSkeletonPageOverrides, setLocalSkeletonPageOverrides] = useState<Record<string, boolean>>(skeletonPageOverrides || {});

  // Apply fonts immediately for preview
  React.useEffect(() => {
    const font = language === 'en' ? localEnglishFont : localBanglaFont;
    document.documentElement.style.setProperty('--app-font', `"${font}", sans-serif`);
  }, [language, localEnglishFont, localBanglaFont]);

  const [localNotifications, setLocalNotifications] = useState(notifications);
  const [localWhatsappTemplates, setLocalWhatsappTemplates] = useState(whatsappTemplates);

  const [dynamicMenu, setDynamicMenu] = React.useState<MenuConfig | null>(null);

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
    setLocalPrintSignature1(printSignature1 || '');
    setLocalPrintSignature2(printSignature2 || '');
    setLocalPrintSignature3(printSignature3 || '');
    setLocalShowSignature1(showSignature1 ?? true);
    setLocalShowSignature2(showSignature2 ?? true);
    setLocalShowSignature3(showSignature3 ?? true);
    setLocalSignatureAlignment(signatureAlignment || 'spread');
    setLocalShowDeveloperContact(showDeveloperContact ?? true);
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
    setLocalGlassBackground(glassBackground || 'default');
    setLocalCustomControlCenterTheme(customControlCenterTheme || 'emerald');
    setLocalSplashSubDesign(splashSubDesign || 'grid');
    setLocalNotificationAnimationStyle(notificationAnimationStyle || 'default');
    setLocalNotificationStyle(notificationStyle || 'default');
    setLocalNotificationPosition(notificationPosition || 'bottom-right');
    setLocalNotificationDuration(notificationDuration || 5000);
    setLocalSidebarDefaultExpanded(sidebarDefaultExpanded ?? true);
    setLocalShowScrollingBar(showScrollingBar ?? false);
    setLocalShowGoToShortcut(showGoToShortcut ?? true);
    setLocalShowQuickActions(showQuickActions ?? true);
    setLocalDashboardQuickActions(dashboardQuickActions || ['voucher', 'item', 'ledger', 'godown', 'users']);
    setLocalDashboardCards(dashboardCards || ['revenue', 'profit', 'ledgers', 'stock']);
    setLocalEnglishFont(englishFont || 'Inter');
    setLocalBanglaFont(banglaFont || 'Hind Siliguri');
    setLocalMenuBarStyle(menuBarStyle || 'classic');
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
    setLocalSkeletonEnabled(skeletonEnabled ?? true);
    setLocalSkeletonDashboardOnly(skeletonDashboardOnly ?? true);
    setLocalSkeletonTheme(skeletonTheme || 'modern');
    setLocalSkeletonSpeed(skeletonSpeed || 'normal');
    setLocalSkeletonPageOverrides(skeletonPageOverrides || {});
  }, [
    companyName, companyAddress, slogan, printHeader, printFooter, printPhone, 
    printEmail, printWebsite, showPrintHeader, showPrintPhone, showPrintEmail, 
    showPrintWebsite, showPrintFooter, printSignature1, printSignature2, 
    printSignature3, showSignature1, showSignature2, showSignature3, 
    signatureAlignment, showDeveloperContact, financialYearStart, 
    baseCurrencySymbol, timezone, refNoFormat, showFreeQty, showDiscPercent, 
    showTaxPercent, showRunningBalance, showMobileNav, mobileBottomNavItems, reportLayout, dashboardDesign, globalDashboardDesign, uiStyle, glassBackground, customControlCenterTheme, splashSubDesign, menuBarStyle, layoutWidth, sidebarDefaultExpanded, notifications, whatsappTemplates, sidebarBgColor, sidebarTextColor,
    notificationStyle, notificationPosition, notificationDuration, notificationAnimationStyle,
    soundEnabled, soundVolume, soundScheme, soundSuccess, soundError, soundWarning, soundDelete, soundClick, soundNavigation,
    skeletonEnabled, skeletonDashboardOnly, skeletonTheme, skeletonSpeed, skeletonPageOverrides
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
    showNotification('Sound Scheme saved and updated successfully!');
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
      showRunningBalance: localShowRunningBalance,
      showMobileNav: localShowMobileNav,
      mobileBottomNavItems: localMobileBottomNavItems,
      reportLayout: localReportLayout,
      financialYearStart: localFinancialYearStart,
      dateFormat: localDateFormat,
      baseCurrencySymbol: localBaseCurrencySymbol,
      timezone: localTimezone
    });
    showNotification(notifications.settingsUpdated);
  };

  const handleSaveUI = () => {
    updateUserSettings({
      showQuickActions: localShowQuickActions,
      dashboardQuickActions: localDashboardQuickActions,
      dashboardCards: localDashboardCards,
      menuBarStyle: localMenuBarStyle,
      sidebarBgColor: localSidebarBgColor,
      sidebarTextColor: localSidebarTextColor,
      uiStyle: localUIStyle,
      glassBackground: localGlassBackground,
      dashboardDesign: localDashboardDesign,
      customControlCenterTheme: localCustomControlCenterTheme,
      splashSubDesign: localSplashSubDesign,
      englishFont: localEnglishFont,
      banglaFont: localBanglaFont,
      layoutWidth: localLayoutWidth,
      sidebarDefaultExpanded: localSidebarDefaultExpanded,
      showScrollingBar: localShowScrollingBar,
      notificationAnimationStyle: localNotificationAnimationStyle,
      notificationStyle: localNotificationStyle,
      notificationPosition: localNotificationPosition,
      notificationDuration: localNotificationDuration,
      skeletonEnabled: localSkeletonEnabled,
      skeletonDashboardOnly: localSkeletonDashboardOnly,
      skeletonTheme: localSkeletonTheme,
      skeletonSpeed: localSkeletonSpeed,
      skeletonPageOverrides: localSkeletonPageOverrides
    });

    updateSettings({
      showMobileNav: localShowMobileNav,
      mobileBottomNavItems: localMobileBottomNavItems,
      showScrollingBar: localShowScrollingBar,
      sidebarDefaultExpanded: localSidebarDefaultExpanded,
      layoutWidth: localLayoutWidth,
      dashboardDesign: localDashboardDesign,
      customControlCenterTheme: localCustomControlCenterTheme,
      splashSubDesign: localSplashSubDesign,
      glassBackground: localGlassBackground,
      uiStyle: localUIStyle,
      menuBarStyle: localMenuBarStyle,
      notificationStyle: localNotificationStyle,
      notificationPosition: localNotificationPosition,
      notificationDuration: localNotificationDuration,
      notificationAnimationStyle: localNotificationAnimationStyle,
      skeletonEnabled: localSkeletonEnabled,
      skeletonDashboardOnly: localSkeletonDashboardOnly,
      skeletonTheme: localSkeletonTheme,
      skeletonSpeed: localSkeletonSpeed,
      skeletonPageOverrides: localSkeletonPageOverrides
    });

    showNotification('UI Customization saved successfully!');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 1024 * 1024) { // 1MB limit for Base64
        showNotification('Logo size should be less than 1MB', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setLocalCompanyLogo(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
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
      printSignature1: localPrintSignature1,
      printSignature2: localPrintSignature2,
      printSignature3: localPrintSignature3,
      showSignature1: localShowSignature1,
      showSignature2: localShowSignature2,
      showSignature3: localShowSignature3,
      signatureAlignment: localSignatureAlignment as any,
      showDeveloperContact: localShowDeveloperContact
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
      showNotification(errorMessage);
      setShowDeleteConfirm(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveSearch = () => {
    updateSettings({
      searchPlaceholder: localSearchPlaceholder,
      searchHelpText: localSearchHelpText,
      showSearchShortcut: localShowSearchShortcut,
      searchIconColor: localSearchIconColor
    });
    // Also update company doc for all users to see (AuthContext uses companyRef)
    if (user?.companyId) {
      updateDoc(doc(db, 'companies', user.companyId), {
        search_config: {
          placeholder: localSearchPlaceholder,
          helpText: localSearchHelpText,
          showShortcut: localShowSearchShortcut,
          iconColor: localSearchIconColor
        }
      });
    }
    showNotification('Search settings updated successfully!');
  };

  // GitHub & Version Control State
  const [gitStatus, setGitStatus] = useState<any>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [gitPushing, setGitPushing] = useState(false);
  const [gitVersionInput, setGitVersionInput] = useState(appVersion || LATEST_VERSION);
  const [gitCommitMsg, setGitCommitMsg] = useState('Stock Calculation & Movement Truth Engine, Report Synchronization');
  const [gitBranch, setGitBranch] = useState('main');
  const [gitRemoteUrl, setGitRemoteUrl] = useState(() => localStorage.getItem('tallyflow_github_remote_url') || '');
  const [gitAutoTag, setGitAutoTag] = useState(true);
  const [gitSyncReleaseNote, setGitSyncReleaseNote] = useState(true);
  const [gitCustomReleaseTitle, setGitCustomReleaseTitle] = useState('');
  const [gitCustomReleaseSummary, setGitCustomReleaseSummary] = useState('');
  const [gitLogs, setGitLogs] = useState<string>('');
  const [gitLastPushedTime, setGitLastPushedTime] = useState<string>(() => localStorage.getItem('tallyflow_github_last_push') || '');
  const [isReleaseModalOpen, setIsReleaseModalOpen] = useState(false);

  const fetchGitStatus = React.useCallback(async () => {
    try {
      setGitLoading(true);
      const res = await fetch('/api/github/status');
      if (res.ok) {
        const data = await res.json();
        setGitStatus(data);
        if (data.remoteUrl && !gitRemoteUrl) {
          setGitRemoteUrl(data.remoteUrl);
        }
        if (data.currentBranch) {
          setGitBranch(data.currentBranch);
        }
        if (data.appVersion) {
          setGitVersionInput(data.appVersion);
        }
      }
    } catch (e) {
      console.warn('Failed to fetch git status:', e);
    } finally {
      setGitLoading(false);
    }
  }, [gitRemoteUrl]);

  React.useEffect(() => {
    if (activeTab === 'github' || activeTab === 'integrations') {
      fetchGitStatus();
    }
  }, [activeTab, fetchGitStatus]);

  const handlePushToGithub = async () => {
    try {
      setGitPushing(true);
      const startLog = `[1/6] Connecting to GitHub push engine for ${gitVersionInput || appVersion || LATEST_VERSION}...\n`;
      setGitLogs(startLog);
      soundService.play('click');

      if (gitRemoteUrl.trim()) {
        localStorage.setItem('tallyflow_github_remote_url', gitRemoteUrl.trim());
      }

      const payload = {
        version: (gitVersionInput || appVersion || LATEST_VERSION).trim(),
        commitMessage: (gitCommitMsg || 'System updates and enhancements').trim(),
        branch: (gitBranch || 'main').trim(),
        remoteUrl: gitRemoteUrl.trim(),
        autoTag: gitAutoTag,
        releaseNoteTitle: gitCustomReleaseTitle.trim(),
        releaseNoteSummary: gitCustomReleaseSummary.trim()
      };

      const res = await fetch('/api/github/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (data.logs) {
        setGitLogs(data.logs);
      }

      if (data.success) {
        const nowStr = new Date().toLocaleString(language === 'bn' ? 'bn-BD' : 'en-US');
        setGitLastPushedTime(nowStr);
        localStorage.setItem('tallyflow_github_last_push', nowStr);
        soundService.play('success');
        showNotification(
          language === 'bn'
            ? `সংস্করণ ${data.version} সফলভাবে গিটহাবে পুশ ও রিলিজ নোট আপডেট হয়েছে!`
            : `Version ${data.version} successfully pushed to GitHub & Release Notes updated!`,
          'success'
        );
        fetchGitStatus();
      } else {
        soundService.play('error');
        showNotification(data.error || 'Failed to push changes', 'error');
      }
    } catch (err: any) {
      soundService.play('error');
      setGitLogs(prev => prev + `\nNetwork/Client Error: ${err.message}`);
      showNotification(err.message || 'Error executing push', 'error');
    } finally {
      setGitPushing(false);
    }
  };

  const tabs = [
    { id: 'company', label: t('settings.companyInfo'), icon: Building2 },
    { id: 'ui', label: t('settings.uiCustomization'), icon: SettingsIcon },
    { id: 'reports', label: t('settings.reportSettings'), icon: ClipboardList },
    { id: 'voucher', label: t('settings.voucherSettings'), icon: Database },
    { id: 'print', label: t('settings.printSettings'), icon: Printer },
    { id: 'features', label: t('settings.f11Features'), icon: Database },
    { id: 'security', label: t('settings.security'), icon: Shield },
    { id: 'search', label: 'Global Search', icon: Search },
    { id: 'sounds', label: 'Sound Schemes', icon: Volume2 },
    { id: 'notifications', label: t('settings.notifications'), icon: Bell },
    { id: 'whatsapp', label: t('settings.whatsappTemplates'), icon: MessageSquare },
    { id: 'subscription', label: 'Subscription', icon: CreditCard },
    { id: 'shortcuts', label: t('settings.shortcuts'), icon: Keyboard },
    { id: 'backup', label: t('settings.backupExport'), icon: Download },
    { id: 'integrations', label: t('settings.integrations'), icon: Globe },
    { id: 'github', label: language === 'bn' ? 'গিটহাব ও রিলিজ' : 'GitHub & Release', icon: GitBranch },
  ];

  const shortcuts = [
    { key: 'Alt + G', action: 'Go To Search' },
    { key: 'Alt + C', action: 'Create Master' },
    { key: 'Alt + A', action: 'Alter Master' },
    { key: 'F1', action: 'Help' },
    { key: 'F2', action: 'Change Date' },
    { key: 'F3', action: 'Select Company' },
    { key: 'F4', action: 'Contra Voucher' },
    { key: 'F5', action: 'Payment Voucher' },
    { key: 'F6', action: 'Receipt Voucher' },
    { key: 'F7', action: 'Journal Voucher' },
    { key: 'F8', action: 'Sales Voucher' },
    { key: 'F9', action: 'Purchase Voucher' },
    { key: 'Ctrl + P', action: 'Print' },
    { key: 'Ctrl + E', action: 'Export' },
  ];

  return (
    <div className="flex flex-col min-h-full bg-background font-mono transition-colors">
      {/* Sticky Header Section */}
      <div className="sticky top-0 bg-background border-b border-border shadow-sm px-4 lg:px-6 py-4 z-30">
        <div className="flex items-baseline gap-4">
          <h1 className="text-xl lg:text-2xl font-mono text-foreground uppercase tracking-tighter">{t('settings.systemSettings')}</h1>
          <p className="text-[10px] text-gray-500 uppercase tracking-widest">{t('settings.configureEnvironment')}</p>
        </div>
      </div>

      <div className="p-4 lg:p-6 space-y-6">
        <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
          {/* Tabs */}
          <div className="w-full lg:w-64 flex lg:flex-col overflow-x-auto no-scrollbar lg:overflow-visible gap-1 pb-2 lg:pb-0">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-shrink-0 lg:w-full flex items-center gap-3 px-4 py-3 text-[11px] uppercase tracking-widest transition-all ${
                  activeTab === tab.id 
                    ? 'bg-foreground text-background font-bold' 
                    : 'text-gray-500 hover:bg-foreground/10 hover:text-foreground border border-transparent lg:border-none'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            ))}
          </div>

          {/* Content */}
          <div className="flex-1 bg-card border border-border p-4 lg:p-8">
            {activeTab === 'voucher' && (
              <div className="space-y-8">
                <div className="space-y-4">
                   <div className="flex justify-between items-center border-b border-border pb-2">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">{t('settings.voucherConfiguration')}</h3>
                    <button 
                      onClick={handleSaveVoucher}
                      className="flex items-center gap-2 px-4 py-1.5 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all"
                    >
                      <Save className="w-3 h-3" /> {t('settings.save')}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-6">
                    <div className="space-y-4">
                      <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">{t('settings.fieldVisibility')}</h4>
                      
                      <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                        <div>
                          <h4 className="text-xs font-bold text-foreground uppercase">{t('settings.showFreeQty')}</h4>
                          <p className="text-[10px] text-gray-500">{t('settings.showFreeQtyDesc')}</p>
                        </div>
                        <button 
                          onClick={() => setLocalShowFreeQty(!localShowFreeQty)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative",
                            localShowFreeQty ? "bg-emerald-500" : "bg-gray-600"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowFreeQty ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                        <div>
                          <h4 className="text-xs font-bold text-foreground uppercase">{t('settings.showDiscPercent')}</h4>
                          <p className="text-[10px] text-gray-500">{t('settings.showDiscPercentDesc')}</p>
                        </div>
                        <button 
                          onClick={() => setLocalShowDiscPercent(!localShowDiscPercent)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative",
                            localShowDiscPercent ? "bg-emerald-500" : "bg-gray-600"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowDiscPercent ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                        <div>
                          <h4 className="text-xs font-bold text-foreground uppercase">{t('settings.showTaxPercent')}</h4>
                          <p className="text-[10px] text-gray-500">{t('settings.showTaxPercentDesc')}</p>
                        </div>
                        <button 
                          onClick={() => setLocalShowTaxPercent(!localShowTaxPercent)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative",
                            localShowTaxPercent ? "bg-emerald-500" : "bg-gray-600"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowTaxPercent ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                        <div>
                          <h4 className="text-xs font-bold text-foreground uppercase">{t('settings.showCurrency')}</h4>
                          <p className="text-[10px] text-gray-500">{t('settings.showCurrencyDesc')}</p>
                        </div>
                        <button 
                          onClick={() => setLocalShowCurrency(!localShowCurrency)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative",
                            localShowCurrency ? "bg-emerald-500" : "bg-gray-600"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowCurrency ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                        <div>
                          <h4 className="text-xs font-bold text-foreground uppercase">{t('settings.showExRate')}</h4>
                          <p className="text-[10px] text-gray-500">{t('settings.showExRateDesc')}</p>
                        </div>
                        <button 
                          onClick={() => setLocalShowExRate(!localShowExRate)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative",
                            localShowExRate ? "bg-emerald-500" : "bg-gray-600"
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
                    <button 
                      onClick={handleSaveGeneral}
                      className="flex items-center gap-2 px-4 py-1.5 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all"
                    >
                      <Save className="w-3 h-3" /> {t('settings.save')}
                    </button>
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
                      <input 
                        type="date" 
                        value={localFinancialYearStart} 
                        onChange={(e) => setLocalFinancialYearStart(e.target.value)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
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
                    <button 
                      onClick={handleSaveGeneral}
                      className="flex items-center gap-2 px-4 py-1.5 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all"
                    >
                      <Save className="w-3 h-3" /> {t('settings.save')}
                    </button>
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

                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => setIsReportBuilderOpen(true)}
                          className="px-4 py-2.5 bg-blue-600/10 hover:bg-blue-600 hover:text-white border border-blue-600/30 text-blue-600 font-bold text-xs uppercase tracking-wider rounded-lg transition-all flex items-center gap-2"
                        >
                          <Layout className="w-4 h-4" /> Launch Elementor Visual Report Designer
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <ReportBuilderModal
              isOpen={isReportBuilderOpen}
              onClose={() => setIsReportBuilderOpen(false)}
            />
            {activeTab === 'ui' && (
              <div className="space-y-8">
                <div className="space-y-4">
                  <div className="flex justify-between items-center border-b border-border pb-2">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">{t('settings.uiCustomization')}</h3>
                    <button 
                      onClick={handleSaveUI}
                      className="flex items-center gap-2 px-4 py-1.5 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all"
                    >
                      <Save className="w-3 h-3" /> {t('settings.save')}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                        {t('settings.language')}
                      </label>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setLanguage('en')}
                          className={cn(
                            "flex-1 py-3 text-sm font-bold uppercase tracking-widest rounded border transition-all",
                            language === 'en' ? "bg-foreground text-background border-foreground" : "bg-background text-gray-500 border-border hover:border-gray-400"
                          )}
                        >
                          English
                        </button>
                        <button
                          onClick={() => setLanguage('bn')}
                          className={cn(
                            "flex-1 py-3 text-sm font-bold uppercase tracking-widest rounded border transition-all",
                            language === 'bn' ? "bg-foreground text-background border-foreground" : "bg-background text-gray-500 border-border hover:border-gray-400"
                          )}
                        >
                          বাংলা
                        </button>
                      </div>
                      <p className="text-[9px] text-gray-500 uppercase">{t('settings.selectLanguage')}</p>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('common.englishFont')}</label>
                      <select 
                        value={localEnglishFont}
                        onChange={(e) => setLocalEnglishFont(e.target.value)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                      >
                        <option value="Inter">Inter (Modern)</option>
                        <option value="Roboto">Roboto (Clean)</option>
                        <option value="Open Sans">Open Sans (Friendly)</option>
                        <option value="Montserrat">Montserrat (Geometric)</option>
                        <option value="Lato">Lato (Professional)</option>
                        <option value="system-ui">System Default</option>
                      </select>
                      <p className="text-[9px] text-gray-500 uppercase">{t('common.selectFont')} (English)</p>
                    </div>

                    <div className="space-y-2">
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
                      <p className="text-[9px] text-gray-500 uppercase">{t('common.selectFont')} (Bangla)</p>
                    </div>

                    <div className={cn("space-y-2", systemMenuBarStyle && "opacity-50 pointer-events-none select-none")}>
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('settings.menuBarStyle')}</label>
                        {systemMenuBarStyle && (
                          <span className="text-[8px] bg-red-500/10 text-red-500 px-1.5 py-0.5 rounded font-mono font-bold">
                            Under Development
                          </span>
                        )}
                      </div>
                      <select 
                        value={localMenuBarStyle}
                        disabled={!!systemMenuBarStyle}
                        onChange={(e) => setLocalMenuBarStyle(e.target.value as any)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground disabled:opacity-80"
                      >
                        <option value="classic">{t('settings.classicSidebar')}</option>
                        <option value="workbench">{t('settings.workbenchSidebarStyle')}</option>
                        <option value="firebase_console">{t('settings.firebaseConsoleStyle')}</option>
                        <option value="ribbon">{t('settings.ribbonStyle')}</option>
                        <option value="macos">{t('settings.macosStyle')}</option>
                        <option value="windows11">{t('settings.windows11Style')}</option>
                        <option value="colorful">{t('settings.colorfulStyle')}</option>
                      </select>
                      <p className="text-[9px] text-gray-500 uppercase">{t('settings.menuBarStyleDesc')}</p>
                    </div>

                    <div className="space-y-2">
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
                      <p className="text-[9px] text-gray-500 uppercase">
                        {language === 'bn' ? 'সাইডবারের ব্যাকগ্রাউন্ড থিম এবং ডিজাইন স্টাইল বেছে নিন' : 'Modify the primary theme and colors applied onto the main sidebar'}
                      </p>
                    </div>

                    <div className="space-y-2">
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
                      <p className="text-[9px] text-gray-500 uppercase">
                        {language === 'bn' ? 'সাইডবারের টেক্সট এবং সক্রিয় আইটেমের কালার ট্রিগার বেছে নিন' : 'Modify active text and navigation highlights for clear readability'}
                      </p>
                    </div>

                    <div className="space-y-2">
                       <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('settings.layoutWidth')}</label>
                      <select 
                        value={localLayoutWidth}
                        onChange={(e) => setLocalLayoutWidth(e.target.value as any)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground"
                      >
                        <option value="responsive">{t('settings.fullResponsive')}</option>
                        <option value="constrained">{t('settings.constrainedWidth')}</option>
                      </select>
                      <p className="text-[9px] text-gray-500 uppercase">{t('settings.layoutWidthDesc')}</p>
                    </div>

                    <div className={cn("space-y-2", systemUiStyle && "opacity-50 pointer-events-none select-none")}>
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('settings.uiStyle')}</label>
                        {systemUiStyle && (
                          <span className="text-[8px] bg-red-500/10 text-red-500 px-1.5 py-0.5 rounded font-mono font-bold">
                            Under Development
                          </span>
                        )}
                      </div>
                      <select 
                        value={localUIStyle}
                        disabled={!!systemUiStyle}
                        onChange={(e) => setLocalUIStyle(e.target.value as any)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground disabled:opacity-80"
                      >
                        <option value="UI/UX 1">{t('settings.uiStyleClassic')}</option>
                        <option value="UI/UX 2">{t('settings.uiStyleModern')}</option>
                        <option value="UI/UX 3">{t('settings.uiStyleGlass')}</option>
                        <option value="UI/UX 4">{t('settings.uiStyleFuturistic')}</option>
                      </select>
                      <p className="text-[9px] text-gray-500 uppercase">{t('settings.uiStyleDesc')}</p>
                    </div>

                    {localUIStyle !== 'UI/UX 4' && (
                      <div className="space-y-2 animate-in fade-in slide-in-from-left-2 duration-300">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                          {language === 'bn' ? 'কালার থিম' : 'Color Theme'}
                        </label>
                        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                          {(['light', 'dark', 'emerald', 'amber', 'rose', 'slate', 'classic'] as Theme[]).map((themeOpt) => (
                            <button
                              key={themeOpt}
                              type="button"
                              onClick={() => setTheme(themeOpt)}
                              className={cn(
                                "flex flex-col items-center gap-1 p-2 border transition-all",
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
                        <p className="text-[9px] text-gray-500 uppercase">
                          {language === 'bn' ? 'অ্যাপের কালার থিম প্যালেট বেছে নিন।' : 'Choose a color theme palette for UI styles 1–3.'}
                        </p>
                      </div>
                    )}

                    {(localUIStyle === 'UI/UX 3' || localUIStyle === 'UI/UX 4') && (
                      <div className="space-y-2 animate-in fade-in slide-in-from-left-2 duration-300">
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
                        <p className="text-[9px] text-gray-500 uppercase">Choose the background gradient accent style for Glassmorphism & Aurora Holographic UI styles.</p>
                      </div>
                    )}

                    <div className={cn("space-y-2", globalDashboardDesign && "opacity-75")}>
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">{t('settings.dashboardDesign')}</label>
                        {globalDashboardDesign && (
                          <span className="text-[8px] bg-blue-500/10 text-blue-600 dark:text-blue-400 px-1.5 py-0.5 rounded font-mono font-bold uppercase">
                            Global: {globalDashboardDesign}
                          </span>
                        )}
                      </div>
                      <select 
                        value={localDashboardDesign}
                        disabled={!!globalDashboardDesign}
                        onChange={(e) => setLocalDashboardDesign(e.target.value as any)}
                        className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground disabled:opacity-70"
                      >
                        <option value="workbench">{t('settings.dashboardDesignWorkbench')}</option>
                        <option value="Design 1">{t('settings.dashboardDesignClassic')}</option>
                        <option value="Design 2">{t('settings.dashboardDesignModern')}</option>
                        <option value="Design 3">{t('settings.dashboardDesign3')}</option>
                        <option value="Design 4">{t('settings.dashboardDesign4')}</option>
                        <option value="Design 5">{t('settings.dashboardDesign5')}</option>
                        <option value="Design 6">{t('settings.dashboardDesign6')}</option>
                      </select>
                      <p className="text-[9px] text-gray-500 uppercase">{t('settings.dashboardDesignDesc')}</p>
                    </div>

                    {localDashboardDesign === 'Design 5' && (
                      <div className="space-y-2 animate-in fade-in duration-200">
                        <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                          {language === 'bn' ? 'কমান্ড সেন্টার থিম (Design 5)' : 'Command Center Theme (Design 5)'}
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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

                    {localDashboardDesign === 'Design 6' && (
                      <div className="space-y-2 animate-in fade-in duration-200">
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

                    <div className="space-y-2 md:col-span-2">
                      <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                        <div>
                          <h4 className="text-xs font-bold text-foreground uppercase">{t('settings.showRunningBalance')}</h4>
                          <p className="text-[10px] text-gray-500">{t('settings.showRunningBalanceDesc')}</p>
                        </div>
                        <button 
                          onClick={() => setLocalShowRunningBalance(!localShowRunningBalance)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative",
                            localShowRunningBalance ? "bg-emerald-500" : "bg-gray-600"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowRunningBalance ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 md:col-span-2">
                      <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                        <div>
                          <h4 className="text-xs font-bold text-foreground uppercase">{t('settings.showQuickActionsBar')}</h4>
                          <p className="text-[10px] text-gray-500">{t('settings.showQuickActionsBarDesc')}</p>
                        </div>
                        <button 
                          onClick={() => setLocalShowQuickActions(!localShowQuickActions)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative",
                            localShowQuickActions ? "bg-emerald-500" : "bg-gray-600"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowQuickActions ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      {localShowQuickActions && (
                        <div className="p-4 bg-foreground/5 border-x border-b border-border space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
                          <h4 className="text-[10px] font-bold text-foreground uppercase tracking-widest flex items-center gap-2">
                            <Zap className="w-3 h-3 text-amber-500" />
                            {t('settings.selectQuickActions')}
                          </h4>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {[
                              { id: 'voucher', label: t('dash.voucher') },
                              { id: 'item', label: t('dash.item') },
                              { id: 'ledger', label: t('dash.ledger') },
                              { id: 'godown', label: t('dash.godown') },
                              { id: 'users', label: t('dash.users') },
                            ].map(action => (
                              <button
                                key={action.id}
                                onClick={() => {
                                  if (localDashboardQuickActions.includes(action.id)) {
                                    setLocalDashboardQuickActions(prev => prev.filter(a => a !== action.id));
                                  } else {
                                    setLocalDashboardQuickActions(prev => [...prev, action.id]);
                                  }
                                }}
                                className={cn(
                                  "px-3 py-2 text-[9px] font-bold uppercase tracking-widest border transition-all flex items-center justify-between",
                                  localDashboardQuickActions.includes(action.id)
                                    ? "bg-foreground text-background border-foreground shadow-sm"
                                    : "bg-background text-gray-500 border-border hover:border-gray-400"
                                )}
                              >
                                <span>{action.label}</span>
                                {localDashboardQuickActions.includes(action.id) && <CheckCircle2 className="w-3 h-3" />}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 md:col-span-2">
                      <div className="p-4 bg-foreground/5 border border-border space-y-4">
                        <div className="flex justify-between items-center">
                          <h4 className="text-[10px] font-bold text-foreground uppercase tracking-widest flex items-center gap-2">
                            <LayoutDashboard className="w-3 h-3 text-blue-500" />
                            Dashboard Metric Cards (Max 5)
                          </h4>
                          <span className="text-[9px] font-bold text-gray-500 uppercase tracking-widest">
                            {localDashboardCards.length}/5 Selected
                          </span>
                        </div>
                        <p className="text-[10px] text-gray-500 italic mb-2">Select up to 5 metrics to display in a single row on your dashboard.</p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {[
                            { id: 'sales', label: t('dash.sales') || 'Sales' },
                            { id: 'purchase', label: t('dash.purchase') || 'Purchase' },
                            { id: 'payment', label: t('dash.payment') || 'Payment' },
                            { id: 'receipt', label: t('dash.receipt') || 'Receipt' },
                            { id: 'revenue', label: t('dash.revenue') || 'Total Revenue' },
                            { id: 'profit', label: t('dash.profit') || 'Net Profit' },
                            { id: 'ledgers', label: t('dash.activeLedgers') || 'Active Ledgers' },
                            { id: 'stock', label: t('dash.stockValue') || 'Stock Value' },
                          ].map(card => (
                            <button
                              key={card.id}
                              disabled={!localDashboardCards.includes(card.id) && localDashboardCards.length >= 5}
                              onClick={() => {
                                if (localDashboardCards.includes(card.id)) {
                                  setLocalDashboardCards(prev => prev.filter(c => c !== card.id));
                                } else {
                                  if (localDashboardCards.length < 5) {
                                    setLocalDashboardCards(prev => [...prev, card.id]);
                                  }
                                }
                              }}
                              className={cn(
                                "px-3 py-2 text-[9px] font-bold uppercase tracking-widest border transition-all flex items-center justify-between",
                                localDashboardCards.includes(card.id)
                                  ? "bg-foreground text-background border-foreground shadow-sm"
                                  : "bg-background text-gray-500 border-border hover:border-gray-400 disabled:opacity-30 disabled:cursor-not-allowed"
                              )}
                            >
                              <span>{card.label}</span>
                              {localDashboardCards.includes(card.id) && <CheckCircle2 className="w-3 h-3" />}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 md:col-span-2">
                      <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                        <div>
                          <h4 className="text-xs font-bold text-foreground uppercase">{t('settings.showMobileNav')}</h4>
                          <p className="text-[10px] text-gray-500">{t('settings.showMobileNavDesc')}</p>
                        </div>
                        <button 
                          onClick={() => setLocalShowMobileNav(!localShowMobileNav)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative",
                            localShowMobileNav ? "bg-emerald-500" : "bg-gray-600"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowMobileNav ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      {localShowMobileNav && (
                        <div className="p-4 bg-foreground/5 border-x border-b border-border space-y-3">
                          <h5 className="text-[10px] font-bold text-foreground uppercase">Bottom Navigation Items (Mobile)</h5>
                          <p className="text-[9px] text-gray-500 uppercase mb-2">Select up to 4 items to show in the bottom bar.</p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                            {/* Permanent Dashboard Item */}
                            <div className="flex items-center gap-2 p-2 border bg-emerald-500/10 border-emerald-500/50 text-emerald-500 opacity-80 cursor-not-allowed">
                              <LayoutDashboard className="w-3 h-3" />
                              <span className="text-[10px] font-bold truncate">Dashboard</span>
                              <span className="text-[8px] uppercase font-bold ml-auto">(Default)</span>
                            </div>

                            {(() => {
                              const seenLabels = new Set<string>();
                              return menuGroups.map(group => (
                                <React.Fragment key={group.group}>
                                  {group.items.map(item => {
                                    if (item.label === 'Dashboard') return null;
                                    if (seenLabels.has(item.label)) return null;
                                    seenLabels.add(item.label);
                                    return (
                                      <label 
                                        key={item.id}
                                        className={cn(
                                          "flex items-center gap-2 p-2 border cursor-pointer transition-all",
                                          localMobileBottomNavItems.includes(item.label)
                                            ? "bg-emerald-500/10 border-emerald-500/50 text-emerald-500"
                                            : "bg-background border-border text-gray-500 hover:border-gray-400"
                                        )}
                                      >
                                        <input 
                                          type="checkbox"
                                          className="hidden"
                                          checked={localMobileBottomNavItems.includes(item.label)}
                                          onChange={() => {
                                            if (localMobileBottomNavItems.includes(item.label)) {
                                              setLocalMobileBottomNavItems(localMobileBottomNavItems.filter(i => i !== item.label));
                                            } else {
                                              const customItemsCount = localMobileBottomNavItems.filter(i => i !== 'Dashboard').length;
                                              if (customItemsCount < 4) {
                                                setLocalMobileBottomNavItems([...localMobileBottomNavItems, item.label]);
                                              } else {
                                                showNotification('You can only select up to 4 items.', 'info');
                                              }
                                            }
                                          }}
                                        />
                                        <item.icon className="w-3 h-3" />
                                        <span className="text-[10px] font-medium truncate">{item.label}</span>
                                      </label>
                                    );
                                  })}
                                </React.Fragment>
                              ));
                            })()}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                        <div>
                          <h4 className="text-xs font-bold text-foreground uppercase">Show Scrolling Bar</h4>
                          <p className="text-[10px] text-gray-500">Enable modern scrollbars on all data tables.</p>
                        </div>
                        <button 
                          onClick={() => setLocalShowScrollingBar(!localShowScrollingBar)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative",
                            localShowScrollingBar ? "bg-emerald-500" : "bg-gray-600"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localShowScrollingBar ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                        <div>
                          <h4 className="text-xs font-bold text-foreground uppercase">Sidebar Default Expanded</h4>
                          <p className="text-[10px] text-gray-500">Enable to have all sidebar menus expanded by default.</p>
                        </div>
                        <button 
                          onClick={() => setLocalSidebarDefaultExpanded(!localSidebarDefaultExpanded)}
                          className={cn(
                            "w-10 h-5 rounded-full transition-colors relative",
                            localSidebarDefaultExpanded ? "bg-emerald-500" : "bg-gray-600"
                          )}
                        >
                          <div className={cn(
                            "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                            localSidebarDefaultExpanded ? "right-1" : "left-1"
                          )} />
                        </button>
                      </div>
                    </div>

                    {/* Popup Notification Customization Section */}
                    <div className="space-y-6 pt-4 border-t border-border">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-bold text-foreground uppercase tracking-widest flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            Popup Notification Design & Themes
                          </h3>
                          <p className="text-[11px] text-gray-500">
                            Choose premium visual notification popup styles inspired by top global applications.
                          </p>
                        </div>

                        {/* Interactive Live Testing Buttons */}
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] uppercase font-bold text-gray-400">Live Test:</span>
                          <button
                            type="button"
                            onClick={() => showNotification('Voucher SAL/2025/008 saved successfully!', 'success')}
                            className="px-2.5 py-1 text-[10px] font-bold uppercase rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 hover:bg-emerald-500 hover:text-white transition-all shadow-sm flex items-center gap-1"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Success
                          </button>
                          <button
                            type="button"
                            onClick={() => showNotification('Debit & Credit balances do not match!', 'error')}
                            className="px-2.5 py-1 text-[10px] font-bold uppercase rounded bg-rose-500/10 text-rose-500 border border-rose-500/30 hover:bg-rose-500 hover:text-white transition-all shadow-sm flex items-center gap-1"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                            Error
                          </button>
                          <button
                            type="button"
                            onClick={() => showNotification('Cloud database synchronized. 24 vouchers updated.', 'info')}
                            className="px-2.5 py-1 text-[10px] font-bold uppercase rounded bg-sky-500/10 text-sky-500 border border-sky-500/30 hover:bg-sky-500 hover:text-white transition-all shadow-sm flex items-center gap-1"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                            Info
                          </button>
                        </div>
                      </div>

                      {/* 10 Theme Cards */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                        {[
                          {
                            id: 'google',
                            name: 'Google Material 3',
                            subtitle: 'Floating Dark Pill • Multi-color Dot',
                            badge: 'Android / Gmail',
                            badgeColor: 'bg-blue-500/10 text-blue-500 border-blue-500/20',
                            previewBg: 'bg-[#202124] text-[#e8eaed] border-[#3c4043]'
                          },
                          {
                            id: 'facebook',
                            name: 'Facebook / Meta Style',
                            subtitle: 'Meta Blue Avatar • Reaction Dot',
                            badge: 'Social Feed',
                            badgeColor: 'bg-blue-600/10 text-blue-600 border-blue-600/20',
                            previewBg: 'bg-white dark:bg-[#242526] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-[#393a3b]'
                          },
                          {
                            id: 'figma',
                            name: 'Figma Canvas Style',
                            subtitle: 'Floating Dark Panel • 4-Color Dots',
                            badge: 'Design Suite',
                            badgeColor: 'bg-purple-500/10 text-purple-500 border-purple-500/20',
                            previewBg: 'bg-[#2c2c2c] text-white border-[#444444]'
                          },
                          {
                            id: 'erpnext',
                            name: 'ERPNext / Frappe Desk',
                            subtitle: 'Enterprise Banner • Colored Left Border',
                            badge: 'Enterprise Desk',
                            badgeColor: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
                            previewBg: 'bg-white dark:bg-[#1a1d24] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-800 border-l-4 border-l-[#28a745]'
                          },
                          {
                            id: 'apple_ios',
                            name: 'Apple iOS Dynamic Island',
                            subtitle: 'Frosted Glass Capsule • SF Symbols Glow',
                            badge: 'macOS / iOS',
                            badgeColor: 'bg-stone-500/10 text-stone-600 dark:text-stone-300 border-stone-500/20',
                            previewBg: 'bg-black/85 text-white border-white/20'
                          },
                          {
                            id: 'linear_dark',
                            name: 'Linear / Vercel Style',
                            subtitle: 'Ultra-dark Minimalist • Radar Ping Dot',
                            badge: 'Developer',
                            badgeColor: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
                            previewBg: 'bg-[#0e1015] text-slate-100 border-white/15'
                          },
                          {
                            id: 'stripe',
                            name: 'Stripe / Shopify Fintech',
                            subtitle: 'Indigo Accent • Animated Progress Timer',
                            badge: 'Fintech',
                            badgeColor: 'bg-[#635bff]/10 text-[#635bff] border-[#635bff]/20',
                            previewBg: 'bg-white dark:bg-[#1a1f36] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-[#2e384d]'
                          },
                          {
                            id: 'windows11',
                            name: 'Windows 11 Fluent Acrylic',
                            subtitle: 'Mica Glass Toast • App Header Row',
                            badge: 'Fluent UI',
                            badgeColor: 'bg-cyan-500/10 text-cyan-500 border-cyan-500/20',
                            previewBg: 'bg-slate-50 dark:bg-[#202020] text-slate-900 dark:text-slate-100 border-slate-200 dark:border-white/10'
                          },
                          {
                            id: 'neon_cyber',
                            name: 'Cyberpunk Neon HUD',
                            subtitle: 'Holographic Scanlines • Corner Brackets',
                            badge: 'Sci-Fi HUD',
                            badgeColor: 'bg-cyan-400/10 text-cyan-400 border-cyan-400/20',
                            previewBg: 'bg-[#050b14] text-cyan-300 border-cyan-400'
                          },
                          {
                            id: 'default',
                            name: 'Classic Tally ERP',
                            subtitle: 'High Contrast Frame • Animated Borders',
                            badge: 'Classic ERP',
                            badgeColor: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
                            previewBg: 'bg-card text-foreground border-border'
                          }
                        ].map((style) => (
                          <button
                            key={style.id}
                            type="button"
                            onClick={() => {
                              setLocalNotificationStyle(style.id as any);
                              showNotification(`Applied ${style.name} Theme!`, 'success');
                            }}
                            className={cn(
                              "flex flex-col text-left p-3.5 rounded-xl border transition-all relative overflow-hidden group shadow-sm",
                              localNotificationStyle === style.id
                                ? "border-emerald-500 bg-emerald-500/[0.06] shadow-md ring-1 ring-emerald-500"
                                : "border-border bg-background hover:border-gray-400 hover:shadow"
                            )}
                          >
                            <div className="flex items-center justify-between w-full mb-1.5">
                              <span className={cn(
                                "text-xs font-bold tracking-tight",
                                localNotificationStyle === style.id ? "text-emerald-500" : "text-foreground"
                              )}>
                                {style.name}
                              </span>
                              <span className={cn("text-[9px] font-mono px-2 py-0.5 rounded-full border", style.badgeColor)}>
                                {style.badge}
                              </span>
                            </div>

                            <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-3">
                              {style.subtitle}
                            </p>

                            {/* Mini Preview Mockup Box */}
                            <div className={cn(
                              "w-full rounded-lg border p-2 text-[10px] flex items-center justify-between gap-2 shadow-inner",
                              style.previewBg
                            )}>
                              <div className="flex items-center gap-1.5 truncate">
                                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                                <span className="font-medium truncate">Saved Successfully</span>
                              </div>
                              <span className="text-[8px] opacity-60 shrink-0 font-mono">OK</span>
                            </div>

                            {localNotificationStyle === style.id && (
                              <div className="absolute top-0 right-0 w-3 h-3 bg-emerald-500 [clip-path:polygon(100%_0,0_0,100%_100%)]" />
                            )}
                          </button>
                        ))}
                      </div>

                      {/* Position & Duration Settings */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                        <div className="space-y-2 p-4 rounded-xl border border-border bg-foreground/[0.02]">
                          <label className="text-xs font-bold text-foreground uppercase tracking-wider block">
                            Screen Position
                          </label>
                          <p className="text-[10px] text-gray-500 mb-2">Select where notification popups appear on the screen.</p>
                          <div className="grid grid-cols-3 gap-2">
                            {[
                              { id: 'top-left', label: 'Top Left' },
                              { id: 'top-center', label: 'Top Center' },
                              { id: 'top-right', label: 'Top Right' },
                              { id: 'bottom-left', label: 'Bottom Left' },
                              { id: 'bottom-center', label: 'Bottom Center' },
                              { id: 'bottom-right', label: 'Bottom Right' }
                            ].map((pos) => (
                              <button
                                key={pos.id}
                                type="button"
                                onClick={() => {
                                  setLocalNotificationPosition(pos.id as any);
                                  showNotification(`Position set to ${pos.label}`, 'info');
                                }}
                                className={cn(
                                  "py-2 px-2 text-[10px] font-bold rounded-lg border text-center transition-all",
                                  localNotificationPosition === pos.id
                                    ? "border-emerald-500 bg-emerald-500/10 text-emerald-500"
                                    : "border-border bg-background text-gray-600 dark:text-gray-300 hover:border-gray-400"
                                )}
                              >
                                {pos.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2 p-4 rounded-xl border border-border bg-foreground/[0.02]">
                          <label className="text-xs font-bold text-foreground uppercase tracking-wider block">
                            Display Duration (Seconds)
                          </label>
                          <p className="text-[10px] text-gray-500 mb-2">How long notification popups stay visible before fading away.</p>
                          <div className="grid grid-cols-5 gap-2">
                            {[
                              { ms: 2000, label: '2s' },
                              { ms: 3000, label: '3s' },
                              { ms: 5000, label: '5s' },
                              { ms: 8000, label: '8s' },
                              { ms: 10000, label: '10s' }
                            ].map((dur) => (
                              <button
                                key={dur.ms}
                                type="button"
                                onClick={() => {
                                  setLocalNotificationDuration(dur.ms);
                                  showNotification(`Duration set to ${dur.label}`, 'info');
                                }}
                                className={cn(
                                  "py-2 text-[10px] font-bold rounded-lg border text-center transition-all",
                                  localNotificationDuration === dur.ms
                                    ? "border-emerald-500 bg-emerald-500/10 text-emerald-500"
                                    : "border-border bg-background text-gray-600 dark:text-gray-300 hover:border-gray-400"
                                )}
                              >
                                {dur.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Notification Border Animation (for Classic ERP style & frame effects) */}
                      <div className="space-y-3 pt-2">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-bold text-foreground uppercase px-1">
                            Classic Border Frame Animation
                          </h4>
                          <span className="text-[10px] text-gray-500">Accent border motion effects</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {[
                            { id: 'default', label: 'Default Path', desc: 'Classic border trace' },
                            { id: 'neon', label: 'Neon Glow', desc: 'Pulsating neon border' },
                            { id: 'snake', label: 'Snake Chase', desc: 'Moving segment' },
                            { id: 'liquid', label: 'Liquid Flow', desc: 'Rotating gradient' },
                            { id: 'glitch', label: 'Cyber Glitch', desc: 'Digital distortion' },
                            { id: 'shimmer', label: 'Shimmer Sweep', desc: 'Elegant light sweep' }
                          ].map((style) => (
                            <button
                              key={style.id}
                              type="button"
                              onClick={() => {
                                setLocalNotificationAnimationStyle(style.id as any);
                                showNotification(`Border animation: ${style.label}`, 'info');
                              }}
                              className={cn(
                                "flex flex-col items-start p-3 rounded-lg border transition-all text-left gap-1",
                                localNotificationAnimationStyle === style.id
                                  ? "border-emerald-500 bg-emerald-500/10"
                                  : "border-border bg-background hover:border-gray-400"
                              )}
                            >
                              <span className={cn(
                                "text-[10px] font-bold uppercase tracking-wider",
                                localNotificationAnimationStyle === style.id ? "text-emerald-500" : "text-foreground"
                              )}>
                                {style.label}
                              </span>
                              <span className="text-[9px] text-gray-500 leading-tight">
                                {style.desc}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Skeleton Loading Controls (Global & Per-Page) */}
                    <div className="space-y-4 pt-5 border-t border-border md:col-span-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-bold text-foreground uppercase tracking-widest flex items-center gap-2">
                            <Layout className="w-3.5 h-3.5 text-primary" />
                            {t('settings.skeletonTitle')}
                          </h3>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {t('settings.skeletonDesc')}
                          </p>
                        </div>
                        {Object.keys(localSkeletonPageOverrides).length > 0 && (
                          <button
                            type="button"
                            onClick={() => setLocalSkeletonPageOverrides({})}
                            className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer self-start sm:self-auto"
                          >
                            {t('settings.skeletonResetOverrides')}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="flex items-center justify-between p-4 rounded-xl bg-foreground/[0.03] border border-border">
                          <div className="pr-3">
                            <h4 className="text-xs font-bold text-foreground uppercase">{t('settings.skeletonGlobalToggle')}</h4>
                            <p className="text-[10px] text-muted-foreground mt-0.5">{t('settings.skeletonGlobalToggleDesc')}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setLocalSkeletonEnabled(!localSkeletonEnabled)}
                            className={cn(
                              "w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer",
                              localSkeletonEnabled ? "bg-emerald-500" : "bg-gray-600"
                            )}
                          >
                            <div className={cn(
                              "absolute top-1 w-4 h-4 rounded-full bg-white transition-all",
                              localSkeletonEnabled ? "right-1" : "left-1"
                            )} />
                          </button>
                        </div>

                        <div className={cn(
                          "flex items-center justify-between p-4 rounded-xl bg-foreground/[0.03] border border-border transition-opacity",
                          !localSkeletonEnabled && "opacity-50 pointer-events-none"
                        )}>
                          <div className="pr-3">
                            <h4 className="text-xs font-bold text-foreground uppercase">{t('settings.skeletonDashboardOnly')}</h4>
                            <p className="text-[10px] text-muted-foreground mt-0.5">{t('settings.skeletonDashboardOnlyDesc')}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setLocalSkeletonDashboardOnly(!localSkeletonDashboardOnly)}
                            className={cn(
                              "w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer",
                              localSkeletonDashboardOnly ? "bg-emerald-500" : "bg-gray-600"
                            )}
                          >
                            <div className={cn(
                              "absolute top-1 w-4 h-4 rounded-full bg-white transition-all",
                              localSkeletonDashboardOnly ? "right-1" : "left-1"
                            )} />
                          </button>
                        </div>
                      </div>

                      <div className={cn(
                        "grid grid-cols-1 sm:grid-cols-2 gap-4 transition-opacity",
                        !localSkeletonEnabled && "opacity-50 pointer-events-none"
                      )}>
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                            {t('settings.skeletonTheme')}
                          </label>
                          <select
                            value={localSkeletonTheme}
                            onChange={(e) => setLocalSkeletonTheme(e.target.value as any)}
                            className="w-full bg-background border border-border text-foreground p-2.5 text-sm rounded-lg outline-none focus:border-primary"
                          >
                            <option value="modern">Modern Enterprise</option>
                            <option value="glass">Glass Surface</option>
                            <option value="classic">Classic Solid</option>
                            <option value="neon">High Contrast Dark</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                            {t('settings.skeletonSpeed')}
                          </label>
                          <select
                            value={localSkeletonSpeed}
                            onChange={(e) => setLocalSkeletonSpeed(e.target.value as any)}
                            className="w-full bg-background border border-border text-foreground p-2.5 text-sm rounded-lg outline-none focus:border-primary"
                          >
                            <option value="fast">Fast (1.15s)</option>
                            <option value="normal">Normal (1.75s)</option>
                            <option value="slow">Gentle (2.6s)</option>
                          </select>
                        </div>
                      </div>

                      <div className={cn(
                        "space-y-2.5 pt-1 transition-opacity",
                        !localSkeletonEnabled && "opacity-50 pointer-events-none"
                      )}>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                            {t('settings.skeletonPerPageTitle')}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {SKELETON_PAGE_MODULES.map((mod) => {
                            const hasOverride = typeof localSkeletonPageOverrides[mod.id] === 'boolean';
                            const effectiveOn = !localSkeletonEnabled
                              ? false
                              : hasOverride
                                ? localSkeletonPageOverrides[mod.id]
                                : localSkeletonDashboardOnly
                                  ? mod.id === 'dashboard'
                                  : true;

                            return (
                              <button
                                key={mod.id}
                                type="button"
                                onClick={() => {
                                  setLocalSkeletonPageOverrides((prev) => ({
                                    ...prev,
                                    [mod.id]: !effectiveOn,
                                  }));
                                }}
                                className={cn(
                                  "flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer",
                                  effectiveOn
                                    ? "bg-emerald-500/[0.06] border-emerald-500/40 text-foreground"
                                    : "bg-background border-border text-muted-foreground hover:border-foreground/30"
                                )}
                              >
                                <span className="text-xs font-medium truncate">
                                  {language === 'bn' ? mod.labelBn : mod.label}
                                </span>
                                <span className={cn(
                                  "text-[10px] font-bold uppercase px-2 py-0.5 rounded-md shrink-0 border",
                                  effectiveOn
                                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                                    : "bg-muted text-muted-foreground border-border"
                                )}>
                                  {effectiveOn ? t('settings.skeletonStatusOn') : t('settings.skeletonStatusOff')}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Regional Settings</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-[10px] text-gray-500 uppercase">Base Currency Symbol</label>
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
                      <label className="text-[10px] text-gray-500 uppercase">Timezone</label>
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
            )}

            {activeTab === 'print' && (
              <div className="space-y-8">
                <div className="space-y-4">
                  <div className="flex justify-between items-center border-b border-border pb-2">
                    <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">Print Customization</h3>
                    <button 
                      onClick={handleSavePrint}
                      className="flex items-center gap-2 px-4 py-1.5 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all"
                    >
                      <Save className="w-3 h-3" /> Save Changes
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-gray-500 uppercase">Default Print Header</label>
                        <button 
                          onClick={() => setLocalShowPrintHeader(!localShowPrintHeader)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative",
                            localShowPrintHeader ? "bg-emerald-500" : "bg-gray-600"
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
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-gray-500 uppercase">Contact Phone</label>
                        <button 
                          onClick={() => setLocalShowPrintPhone(!localShowPrintPhone)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative",
                            localShowPrintPhone ? "bg-emerald-500" : "bg-gray-600"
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
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-gray-500 uppercase">Contact Email</label>
                        <button 
                          onClick={() => setLocalShowPrintEmail(!localShowPrintEmail)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative",
                            localShowPrintEmail ? "bg-emerald-500" : "bg-gray-600"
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
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-gray-500 uppercase">Website URL</label>
                        <button 
                          onClick={() => setLocalShowPrintWebsite(!localShowPrintWebsite)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative",
                            localShowPrintWebsite ? "bg-emerald-500" : "bg-gray-600"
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
                    <div className="space-y-2 md:col-span-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-gray-500 uppercase">Default Print Footer</label>
                        <button 
                          onClick={() => setLocalShowPrintFooter(!localShowPrintFooter)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative",
                            localShowPrintFooter ? "bg-emerald-500" : "bg-gray-600"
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
                          "w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground resize-none",
                          !localShowPrintFooter && "opacity-50 cursor-not-allowed"
                        )} 
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-center border-b border-border pb-2">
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
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-gray-500 uppercase">Signature 1</label>
                        <button 
                          onClick={() => setLocalShowSignature1(!localShowSignature1)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative",
                            localShowSignature1 ? "bg-emerald-500" : "bg-gray-600"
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
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-gray-500 uppercase">Signature 2</label>
                        <button 
                          onClick={() => setLocalShowSignature2(!localShowSignature2)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative",
                            localShowSignature2 ? "bg-emerald-500" : "bg-gray-600"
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
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-gray-500 uppercase">Signature 3</label>
                        <button 
                          onClick={() => setLocalShowSignature3(!localShowSignature3)}
                          className={cn(
                            "w-8 h-4 rounded-full transition-colors relative",
                            localShowSignature3 ? "bg-emerald-500" : "bg-gray-600"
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

                <div className="space-y-4">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Additional Options</h3>
                  <div className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                    <div>
                      <h4 className="text-xs font-bold text-foreground uppercase">Show Developer Contact</h4>
                      <p className="text-[10px] text-gray-500">Display software provider contact info at the bottom right of prints.</p>
                    </div>
                    <button 
                      onClick={() => setLocalShowDeveloperContact(!localShowDeveloperContact)}
                      className={cn(
                        "w-10 h-5 rounded-full transition-colors relative",
                        localShowDeveloperContact ? "bg-emerald-500" : "bg-gray-600"
                      )}
                    >
                      <div className={cn(
                        "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                        localShowDeveloperContact ? "right-1" : "left-1"
                      )} />
                    </button>
                  </div>
                </div>

                <div className="p-4 bg-foreground/5 border border-border space-y-4">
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
                    <div className="mt-4 pt-2 border-t border-gray-200 text-center text-[8px] text-gray-500 relative">
                      {localShowPrintFooter && localPrintFooter}
                      {localShowDeveloperContact && (
                        <div className="absolute right-0 bottom-0 text-[6px] text-gray-400 text-right opacity-50">
                          {appIdentity?.softwareFooterText || developerContactText || DEFAULT_APP_BRANDING.softwareFooterText}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'features' && (
              <div className="space-y-6">
                <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">System Modules & Features</h3>
                <div className="space-y-4">
                  {[
                    { id: 'enableTax', label: 'Tax & VAT Management', enabled: enableTax },
                    { id: 'enableCRM', label: 'Advanced CRM', enabled: enableCRM },
                    { id: 'enableSupplyChain', label: 'Supply Chain & Purchase', enabled: enableSupplyChain },
                    { id: 'enableInventory', label: 'Advanced Inventory Features', enabled: enableInventory },
                    { id: 'enableDataExport', label: 'Data Export & Sharing', enabled: enableDataExport },
                    { id: 'enableAI', label: 'AI Insights (Gemini)', enabled: enableAI },
                    { id: 'pwaEnabled', label: 'Mobile App Experience (PWA)', enabled: pwaEnabled },
                    { id: 'enableHelpButton', label: 'Instructions (i) Button', enabled: enableHelpButton },
                  ].map((f) => (
                    <div key={f.id} className="flex items-center justify-between py-4 px-4 bg-foreground/5 border border-border">
                      <div>
                        <h4 className="text-xs font-bold text-foreground uppercase">{f.label}</h4>
                        <p className="text-[10px] text-gray-500 uppercase">Enable or disable this module across the system.</p>
                      </div>
                      <button 
                        onClick={() => updateSettings({ [f.id]: !f.enabled })}
                        className={cn(
                          "w-10 h-5 rounded-full transition-colors relative",
                          f.enabled ? "bg-emerald-500" : "bg-gray-600"
                        )}
                      >
                        <div className={cn(
                          "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                          f.enabled ? "right-1" : "left-1"
                        )} />
                      </button>
                    </div>
                  ))}

                  {features.length > 0 && (
                    <div className="pt-6 border-t border-border mt-6">
                      <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-4">Additional Features</h4>
                      {features.map((f) => (
                        <div key={f.id} className="flex items-center justify-between py-2 border-b border-border/50">
                          <span className="text-xs text-gray-400">{f.label}</span>
                          <div 
                            onClick={() => toggleFeature(f.id)}
                            className={`w-10 h-5 rounded-full relative cursor-pointer transition-colors ${f.enabled ? 'bg-emerald-500' : 'bg-border'}`}
                          >
                            <div className={`absolute top-1 w-3 h-3 rounded-full bg-white transition-all ${f.enabled ? 'right-1' : 'left-1'}`} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'shortcuts' && (
              <div className="space-y-6">
                <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Keyboard Shortcuts</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {shortcuts.map((s, i) => (
                    <div key={i} className="flex items-center justify-between p-4 bg-foreground/5 border border-border">
                      <span className="text-xs text-gray-400 uppercase tracking-widest">{s.action}</span>
                      <kbd className="px-2 py-1 bg-background border border-border rounded text-[10px] font-bold text-foreground min-w-[60px] text-center">
                        {s.key}
                      </kbd>
                    </div>
                  ))}
                </div>
                <div className="p-4 bg-blue-500/10 border border-blue-500/20 flex gap-4">
                  <Keyboard className="w-5 h-5 text-blue-500 flex-shrink-0" />
                  <p className="text-[10px] text-blue-500 uppercase tracking-widest leading-relaxed">
                    Shortcuts are global and can be used from any screen to quickly navigate or perform actions.
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'backup' && (
              <div className="space-y-8">
                <div className="space-y-4">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Data Backup & Recovery</h3>
                  <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 flex gap-4">
                    <Cloud className="w-5 h-5 text-emerald-500 flex-shrink-0" />
                    <div>
                      <h4 className="text-xs font-bold text-emerald-500 uppercase">Auto Backup Enabled</h4>
                      <p className="text-[10px] text-emerald-500/80 uppercase tracking-widest mt-1">
                        Your data is automatically backed up to the cloud every 24 hours.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <button 
                      onClick={() => {
                        showNotification('Generating full system backup...');
                        setTimeout(() => showNotification('Backup downloaded successfully.'), 2000);
                      }}
                      className="p-6 border border-border bg-foreground/5 hover:bg-foreground/10 transition-all text-left space-y-2 group"
                    >
                      <Download className="w-6 h-6 text-gray-500 group-hover:text-foreground transition-colors" />
                      <h4 className="text-xs font-bold uppercase tracking-widest">Manual Backup</h4>
                      <p className="text-[10px] text-gray-500 uppercase">Download all company data as a secure JSON/Excel file.</p>
                    </button>
                    <button className="p-6 border border-border bg-foreground/5 hover:bg-foreground/10 transition-all text-left space-y-2 group">
                      <Database className="w-6 h-6 text-gray-500 group-hover:text-foreground transition-colors" />
                      <h4 className="text-xs font-bold uppercase tracking-widest">Restore Data</h4>
                      <p className="text-[10px] text-gray-500 uppercase">Upload a previous backup file to restore your system state.</p>
                    </button>
                  </div>
                </div>
                <div className="space-y-4">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Export History</h3>
                  <div className="border border-border overflow-hidden">
                    <table className="w-full text-left text-[10px] uppercase tracking-widest">
                      <thead className="bg-foreground/5 border-b border-border">
                        <tr>
                          <th className="px-4 py-2">Date</th>
                          <th className="px-4 py-2">Type</th>
                          <th className="px-4 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        <tr>
                          <td className="px-4 py-2 text-gray-500">2024-03-14 10:00</td>
                          <td className="px-4 py-2">Full Backup</td>
                          <td className="px-4 py-2 text-emerald-500 font-bold">Success</td>
                        </tr>
                        <tr>
                          <td className="px-4 py-2 text-gray-500">2024-03-13 10:00</td>
                          <td className="px-4 py-2">Auto Backup</td>
                          <td className="px-4 py-2 text-emerald-500 font-bold">Success</td>
                        </tr>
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
                  <div className="space-y-4">
                    <div className="p-4 border border-border bg-foreground/5 flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-emerald-500/20 rounded flex items-center justify-center">
                          <MessageSquare className="w-5 h-5 text-emerald-500" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold uppercase">WhatsApp Integration</h4>
                          <p className="text-[10px] text-gray-500 uppercase">Send invoices and reports directly to customers.</p>
                        </div>
                      </div>
                      <button className="px-4 py-1.5 border border-border text-[10px] font-bold uppercase tracking-widest hover:bg-foreground hover:text-background transition-all">
                        Configure
                      </button>
                    </div>
                    <div className="p-4 border border-border bg-foreground/5 flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-blue-500/20 rounded flex items-center justify-center">
                          <Mail className="w-5 h-5 text-blue-500" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold uppercase">Email (SMTP)</h4>
                          <p className="text-[10px] text-gray-500 uppercase">Automated email reports and transaction alerts.</p>
                        </div>
                      </div>
                      <button className="px-4 py-1.5 border border-border text-[10px] font-bold uppercase tracking-widest hover:bg-foreground hover:text-background transition-all">
                        Configure
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Third-Party Services</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 border border-border bg-foreground/5 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-bold uppercase">Google Drive</span>
                        <span className="text-[8px] bg-emerald-500 text-white px-1.5 py-0.5 rounded">Connected</span>
                      </div>
                      <p className="text-[9px] text-gray-500 uppercase">Cloud storage for backups and documents.</p>
                    </div>
                    <div className="p-4 border border-border bg-foreground/5 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-bold uppercase">SMS Gateway</span>
                        <span className="text-[8px] bg-gray-600 text-white px-1.5 py-0.5 rounded">Disconnected</span>
                      </div>
                      <p className="text-[9px] text-gray-500 uppercase">Send transaction alerts via SMS.</p>
                    </div>
                    <div className="p-4 border border-border bg-foreground/5 space-y-2 md:col-span-2">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-bold uppercase flex items-center gap-1.5">
                          <GitBranch className="w-3.5 h-3.5 text-emerald-500" />
                          GitHub Version Control
                        </span>
                        <span className={cn(
                          "text-[8px] px-1.5 py-0.5 rounded font-bold uppercase",
                          gitStatus?.remoteUrl ? "bg-emerald-500 text-white" : "bg-emerald-600/20 text-emerald-500 border border-emerald-500/30"
                        )}>
                          {appVersion || LATEST_VERSION}
                        </span>
                      </div>
                      <p className="text-[9px] text-gray-500 uppercase">
                        {language === 'bn' ? `বর্তমান সংস্করণ ${appVersion || LATEST_VERSION} গিটহাবে পুশ ও রিলিজ নোট সিঙ্ক করুন` : `Push ${appVersion || LATEST_VERSION} to GitHub & sync version release notes.`}
                      </p>
                      <button
                        onClick={() => setActiveTab('github')}
                        className="mt-2 w-full py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold uppercase tracking-wider rounded flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                      >
                        <UploadCloud className="w-3 h-3" />
                        {language === 'bn' ? 'গিটহাবে পুশ করুন (Push Changes to GitHub)' : 'Push Changes to GitHub'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'github' && (
              <div className="space-y-6">
                {/* Header Banner */}
                <div className="p-5 border border-border bg-card/60 backdrop-blur-sm rounded-xl space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center justify-center text-emerald-500 shrink-0 shadow-inner">
                        <GitBranch className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-bold text-foreground">
                            {language === 'bn' ? 'গিটহাব ও রিলিজ সংস্করণ অটোমেশন' : 'GitHub & Release Version Automation'}
                          </h2>
                          <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-500 border border-emerald-500/30 rounded-full text-[10px] font-bold">
                            {appVersion || LATEST_VERSION}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {language === 'bn' 
                            ? 'এক ক্লিকে গিটহাবে কোড পুশ করুন এবং স্বয়ংক্রিয়ভাবে রিলিজ নোটস আপডেট নিশ্চিত করুন।'
                            : 'Push changes directly to your GitHub repository and automatically manage versioned release notes.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setIsReleaseModalOpen(true)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                        title={language === 'bn' ? 'নতুন সংস্করণ ও রিলিজ নোটস কনফিগার করুন' : 'Configure new version & release notes'}
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? 'রিলিজ ম্যানেজার' : 'Release Manager'}</span>
                      </button>

                      <button
                        onClick={fetchGitStatus}
                        disabled={gitLoading}
                        className="px-3 py-1.5 border border-border text-foreground hover:bg-accent text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
                        title={language === 'bn' ? 'স্ট্যাটাস রিফ্রেশ করুন' : 'Refresh Git Status'}
                      >
                        <RefreshCw className={cn("w-3.5 h-3.5", gitLoading && "animate-spin")} />
                        <span>{language === 'bn' ? 'রিফ্রেশ' : 'Refresh'}</span>
                      </button>

                      <button
                        onClick={() => navigate('/release-notes')}
                        className="px-3 py-1.5 bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 text-xs font-bold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? 'রিলিজ নোট দেখুন' : 'Release Notes'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Status Metrics Strip */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-border/60">
                    <div className="p-3 bg-muted/40 rounded-lg border border-border/40">
                      <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        {language === 'bn' ? 'সিস্টেম সংস্করণ' : 'System Version'}
                      </div>
                      <div className="text-sm font-bold text-emerald-500 font-mono mt-0.5">
                        {appVersion || LATEST_VERSION}
                      </div>
                    </div>

                    <div className="p-3 bg-muted/40 rounded-lg border border-border/40">
                      <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        {language === 'bn' ? 'টার্গেট ব্রাঞ্চ' : 'Target Branch'}
                      </div>
                      <div className="text-sm font-bold text-foreground font-mono mt-0.5">
                        {gitBranch || gitStatus?.currentBranch || 'main'}
                      </div>
                    </div>

                    <div className="p-3 bg-muted/40 rounded-lg border border-border/40">
                      <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        {language === 'bn' ? 'রিপোজিটরি লিঙ্ক' : 'Remote Repo'}
                      </div>
                      <div className="text-sm font-bold text-foreground truncate mt-0.5" title={gitRemoteUrl || 'Local'}>
                        {gitRemoteUrl ? 'Configured' : (gitStatus?.remoteUrl ? 'Configured' : 'Local / Not Set')}
                      </div>
                    </div>

                    <div className="p-3 bg-muted/40 rounded-lg border border-border/40">
                      <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        {language === 'bn' ? 'সর্বশেষ পুশ' : 'Last Pushed'}
                      </div>
                      <div className="text-xs font-medium text-foreground truncate mt-0.5">
                        {gitLastPushedTime || (language === 'bn' ? 'এই সেশনে হয়নি' : 'Not yet')}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Main Action Console */}
                <div className="p-6 border border-border bg-card rounded-xl space-y-5">
                  <div className="flex items-center justify-between border-b border-border pb-3">
                    <div className="flex items-center gap-2">
                      <UploadCloud className="w-5 h-5 text-emerald-500" />
                      <h3 className="text-sm font-bold uppercase tracking-wider text-foreground">
                        {language === 'bn' ? 'গিটহাবে পুশ করার কনফিগারেশন' : 'Push to GitHub Configuration'}
                      </h3>
                    </div>
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {language === 'bn' ? 'যেকোনো সংস্করণ ইনপুট দিয়ে সরাসরি পুশ ও রিলিজ নোট তৈরি হবে' : 'Automatically creates release commit, tag, and updates release notes'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Version Field */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-foreground flex items-center justify-between">
                        <span>{language === 'bn' ? 'রিলিজ সংস্করণ (Version)' : 'Release Version'}</span>
                        <span className="text-[10px] text-emerald-500 font-mono font-normal">
                          {language === 'bn' ? 'ডিফল্ট: বর্তমান সংস্করণ' : 'Default: current version'}
                        </span>
                      </label>
                      <input
                        type="text"
                        value={gitVersionInput}
                        onChange={(e) => setGitVersionInput(e.target.value)}
                        placeholder="e.g. v1.9.9.33"
                        className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-mono font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <p className="text-[10px] text-muted-foreground">
                        {language === 'bn' 
                          ? 'এই সংস্করণটি package.json, গিট রিলিজ ট্যাগ এবং রিলিজ নোটসে ব্যবহৃত হবে।' 
                          : 'This version will be stamped into package.json, Git release tag, and Release Notes.'}
                      </p>
                    </div>

                    {/* Branch Field */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-foreground">
                        {language === 'bn' ? 'টার্গেট ব্রাঞ্চ (Branch)' : 'Target Branch'}
                      </label>
                      <input
                        type="text"
                        value={gitBranch}
                        onChange={(e) => setGitBranch(e.target.value)}
                        placeholder="main"
                        className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <p className="text-[10px] text-muted-foreground">
                        {language === 'bn' ? 'সাধারণত main বা master ব্রাঞ্চ ব্যবহার করা হয়।' : 'Usually main or master branch.'}
                      </p>
                    </div>

                    {/* Remote URL Field */}
                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-xs font-bold text-foreground flex items-center justify-between">
                        <span>{language === 'bn' ? 'গিটহাব রিপোজিটরি ইউআরএল (GitHub Remote URL)' : 'GitHub Remote URL'}</span>
                        <span className="text-[10px] text-muted-foreground font-normal">
                          {language === 'bn' ? 'ঐচ্ছিক (যদি ইতোমধ্যে রিমোট কনফিগার করা থাকে)' : 'Optional if already configured'}
                        </span>
                      </label>
                      <input
                        type="text"
                        value={gitRemoteUrl}
                        onChange={(e) => setGitRemoteUrl(e.target.value)}
                        placeholder="https://github.com/username/repository.git"
                        className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <p className="text-[10px] text-muted-foreground">
                        {language === 'bn' 
                          ? 'আপনার GitHub রিপোজিটরির HTTPS URL দিন (যেমন: https://github.com/your-username/tallyflow-erp.git)।' 
                          : 'Provide your GitHub HTTPS clone/push URL (e.g., https://github.com/your-username/tallyflow-erp.git).'}
                      </p>
                    </div>

                    {/* Commit Message */}
                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-xs font-bold text-foreground">
                        {language === 'bn' ? 'কমিট মেসেজ (Commit Message)' : 'Release Commit Message'}
                      </label>
                      <input
                        type="text"
                        value={gitCommitMsg}
                        onChange={(e) => setGitCommitMsg(e.target.value)}
                        placeholder="e.g. Stock Calculation & Movement Truth Engine, Report Synchronization"
                        className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  {/* Toggles */}
                  <div className="flex flex-wrap items-center gap-6 pt-2 border-t border-border">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-foreground">
                      <input
                        type="checkbox"
                        checked={gitAutoTag}
                        onChange={(e) => setGitAutoTag(e.target.checked)}
                        className="rounded border-border text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                      />
                      <span>{language === 'bn' ? `স্বয়ংক্রিয় গিট ট্যাগ তৈরি করুন (${gitVersionInput || LATEST_VERSION})` : `Auto-create Git Tag (${gitVersionInput || LATEST_VERSION})`}</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-foreground">
                      <input
                        type="checkbox"
                        checked={gitSyncReleaseNote}
                        onChange={(e) => setGitSyncReleaseNote(e.target.checked)}
                        className="rounded border-border text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                      />
                      <span>{language === 'bn' ? 'রিলিজ নোটস যাচাই ও স্বয়ংক্রিয় সিঙ্ক' : 'Auto-sync and verify Release Notes'}</span>
                    </label>
                  </div>

                  {/* Push Button */}
                  <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                    <button
                      onClick={handlePushToGithub}
                      disabled={gitPushing}
                      className="w-full sm:w-auto px-8 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider rounded-xl shadow-md shadow-emerald-900/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      {gitPushing ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{language === 'bn' ? 'গিটহাবে পুশ ও রিলিজ প্রসেস হচ্ছে...' : 'Pushing to GitHub & Syncing...'}</span>
                        </>
                      ) : (
                        <>
                          <UploadCloud className="w-4 h-4" />
                          <span>{language === 'bn' ? 'Push Changes to Github (গিটহাবে পুশ করুন)' : 'Push Changes to Github'}</span>
                        </>
                      )}
                    </button>

                    <p className="text-[11px] text-muted-foreground text-center sm:text-left">
                      {language === 'bn' 
                        ? 'ক্লিক করার সাথে সাথে লোকাল চেঞ্জেস কমিট হবে, সংস্করণ ট্যাগ হবে এবং রিলিজ নোট সংযুক্ত হবে।' 
                        : 'Commits local changes, updates package version, creates git release tag, and pushes to remote.'}
                    </p>
                  </div>
                </div>

                {/* Release Notes for Current Version Card */}
                {(() => {
                  const currentRel = RELEASE_NOTES.find(r => r.version === (gitVersionInput || appVersion || LATEST_VERSION)) || RELEASE_NOTES[0];
                  if (!currentRel) return null;
                  return (
                    <div className="p-6 border border-border bg-card rounded-xl space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
                        <div className="flex items-center gap-2.5">
                          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-bold text-foreground">
                                {language === 'bn' ? `সংস্করণ ${currentRel.version}-এর রিলিজ নোটস` : `Release Notes for ${currentRel.version}`}
                              </h3>
                              <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-500 text-[10px] font-bold rounded">
                                {currentRel.isLatest ? 'LATEST' : currentRel.version}
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {language === 'bn' ? currentRel.bnReleaseDate : currentRel.releaseDate}
                            </p>
                          </div>
                        </div>

                        <button
                          onClick={() => navigate('/release-notes')}
                          className="px-3 py-1.5 border border-border hover:bg-accent text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer self-start sm:self-auto"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{language === 'bn' ? 'সম্পূর্ণ রিলিজ নোটস পেজ' : 'View Full Release Notes'}</span>
                        </button>
                      </div>

                      <div className="bg-muted/30 p-3.5 rounded-lg border border-border/50">
                        <div className="font-bold text-xs text-foreground mb-1">
                          {language === 'bn' ? currentRel.bnTitle : currentRel.title}
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {language === 'bn' ? currentRel.bnSummary : currentRel.summary}
                        </p>
                      </div>

                      {/* Items Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                        {/* New Features */}
                        <div className="space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-500 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
                            {language === 'bn' ? 'নতুন ফিচারসমূহ' : 'New Features'} ({currentRel.newFeatures.length})
                          </div>
                          <div className="space-y-1.5">
                            {currentRel.newFeatures.map((f) => (
                              <div key={f.id} className="p-2.5 bg-background border border-border/70 rounded-lg text-xs space-y-1">
                                <div className="font-bold text-foreground text-[11px]">
                                  {language === 'bn' ? f.bnTitle : f.title}
                                </div>
                                <div className="text-[10px] text-muted-foreground line-clamp-2">
                                  {language === 'bn' ? f.bnDescription : f.description}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Improvements */}
                        <div className="space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-amber-500 inline-block"></span>
                            {language === 'bn' ? 'উন্নয়ন ও পারফরম্যান্স' : 'Improvements'} ({currentRel.improvements.length})
                          </div>
                          <div className="space-y-1.5">
                            {currentRel.improvements.map((imp) => (
                              <div key={imp.id} className="p-2.5 bg-background border border-border/70 rounded-lg text-xs space-y-1">
                                <div className="font-bold text-foreground text-[11px]">
                                  {language === 'bn' ? imp.bnTitle : imp.title}
                                </div>
                                <div className="text-[10px] text-muted-foreground line-clamp-2">
                                  {language === 'bn' ? imp.bnDescription : imp.description}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Bug Fixes */}
                        <div className="space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-500 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-blue-500 inline-block"></span>
                            {language === 'bn' ? 'বাগ সংশোধন' : 'Bug Fixes'} ({currentRel.bugFixes.length})
                          </div>
                          <div className="space-y-1.5">
                            {currentRel.bugFixes.map((fix) => (
                              <div key={fix.id} className="p-2.5 bg-background border border-border/70 rounded-lg text-xs space-y-1">
                                <div className="font-bold text-foreground text-[11px]">
                                  {language === 'bn' ? fix.bnTitle : fix.title}
                                </div>
                                <div className="text-[10px] text-muted-foreground line-clamp-2">
                                  {language === 'bn' ? fix.bnDescription : fix.description}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Git Console & Execution Terminal */}
                <div className="p-5 border border-border bg-card rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-emerald-500" />
                      <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                        {language === 'bn' ? 'গিট টার্মিনাল ও এক্সিকিউশন লগ' : 'Git Terminal & Execution Logs'}
                      </h4>
                    </div>

                    {gitLogs && (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(gitLogs);
                            showNotification(language === 'bn' ? 'লগ কপি হয়েছে' : 'Logs copied to clipboard', 'info');
                          }}
                          className="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground hover:text-foreground border border-border rounded transition-all cursor-pointer"
                        >
                          {language === 'bn' ? 'লগ কপি করুন' : 'Copy'}
                        </button>
                        <button
                          onClick={() => setGitLogs('')}
                          className="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground hover:text-foreground border border-border rounded transition-all cursor-pointer"
                        >
                          {language === 'bn' ? 'মুছে ফেলুন' : 'Clear'}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="font-mono text-[11px] leading-relaxed bg-slate-950 text-emerald-400 p-4 rounded-lg overflow-x-auto max-h-56 overflow-y-auto border border-slate-800 whitespace-pre-wrap select-text">
                    {gitLogs || (
                      <span className="text-slate-500 italic">
                        {language === 'bn' 
                          ? '> সিস্টেম রেডি। উপরে "Push Changes to Github" বাটনে ক্লিক করলে কমান্ড এক্সিকিউশন শুরু হবে।' 
                          : '> Engine ready. Click "Push Changes to Github" above to run version commit, tag, and push.'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'subscription' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-foreground">Subscription Plan</h2>
                  <p className="text-xs text-muted-foreground">Manage your company subscription and limits.</p>
                </div>
                <Link 
                  to="/pricing" 
                  className="px-4 py-2 bg-primary text-white text-[10px] font-bold uppercase tracking-widest rounded-lg hover:opacity-90 transition-all"
                >
                  Upgrade Plan
                </Link>
              </div>

              {activePlan ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="md:col-span-2 space-y-6">
                    <div className="bg-card border border-border rounded-2xl p-6 space-y-6">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className={cn(
                            "w-12 h-12 rounded-2xl flex items-center justify-center",
                            activePlan.tier === 1 ? "bg-slate-100 text-slate-600" :
                            activePlan.tier === 2 ? "bg-slate-200 text-slate-700" :
                            activePlan.tier === 3 ? "bg-amber-100 text-amber-600" :
                            "bg-blue-100 text-blue-600"
                          )}>
                            <Zap className="w-6 h-6" />
                          </div>
                          <div>
                            <h3 className="text-xl font-bold text-foreground">{activePlan.name}</h3>
                            <p className="text-xs text-muted-foreground">{activePlan.description}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-bold text-emerald-500 bg-emerald-500/10 px-3 py-1 rounded-full uppercase tracking-widest">Active</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-border">
                        <div className="space-y-1">
                          <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">Vouchers</p>
                          <p className="text-lg font-bold text-foreground">{activePlan.limits.vouchers === -1 ? 'Unlimited' : activePlan.limits.vouchers}</p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">Users</p>
                          <p className="text-lg font-bold text-foreground">{activePlan.limits.users === -1 ? 'Unlimited' : activePlan.limits.users}</p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">Items</p>
                          <p className="text-lg font-bold text-foreground">{activePlan.limits.items === -1 ? 'Unlimited' : activePlan.limits.items}</p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">Godowns</p>
                          <p className="text-lg font-bold text-foreground">{activePlan.limits.godowns === -1 ? 'Unlimited' : activePlan.limits.godowns}</p>
                        </div>
                      </div>
                    </div>

                    <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
                      <h4 className="text-xs font-bold uppercase tracking-widest text-foreground">Features & Access</h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {activePlan.features.map(fId => (
                          <div key={fId} className="flex items-center gap-2 text-sm text-muted-foreground">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            <span className="capitalize">{fId.replace('_', ' ')}</span>
                          </div>
                        ))}
                        {activePlan.limits.multiCurrency && (
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            <span>Multi-Currency Support</span>
                          </div>
                        )}
                        {activePlan.limits.rolePermissions && (
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            <span>Advanced Role Permissions</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-6">
                    <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
                      <h4 className="text-xs font-bold uppercase tracking-widest text-foreground">Support & Services</h4>
                      <div className="space-y-4">
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Support Type</span>
                          <span className="font-bold text-foreground">{activePlan.supportType || 'Email'} ({activePlan.supportHours || '24/7'})</span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Setup Fee</span>
                          <span className="font-bold text-foreground">{activePlan.setupFee && activePlan.setupFee > 0 ? `৳${activePlan.setupFee}` : 'Free'}</span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Training</span>
                          <span className={cn("font-bold", activePlan.trainingIncluded ? "text-emerald-500" : "text-muted-foreground")}>
                            {activePlan.trainingIncluded ? 'Included' : 'Not Included'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Custom Domain</span>
                          <span className={cn("font-bold", activePlan.customDomain ? "text-emerald-500" : "text-muted-foreground")}>
                            {activePlan.customDomain ? 'Supported' : 'Not Supported'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Custom Reports</span>
                          <span className={cn("font-bold", activePlan.customReports ? "text-emerald-500" : "text-muted-foreground")}>
                            {activePlan.customReports ? 'Available' : 'Not Available'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">API Access</span>
                          <span className={cn("font-bold", activePlan.apiAccess ? "text-emerald-500" : "text-muted-foreground")}>
                            {activePlan.apiAccess ? 'Enabled' : 'Disabled'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-blue-600 rounded-2xl p-6 text-white space-y-4 shadow-lg shadow-blue-600/20">
                      <h4 className="text-xs font-bold uppercase tracking-widest opacity-80">Need more?</h4>
                      <p className="text-sm leading-relaxed">Upgrade to a higher tier to unlock more vouchers, users, and advanced features.</p>
                      <Link 
                        to="/pricing" 
                        className="block w-full py-3 bg-white text-blue-600 text-center rounded-xl font-bold text-xs uppercase tracking-widest hover:bg-blue-50 transition-colors"
                      >
                        View All Plans
                      </Link>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-card border border-border rounded-2xl p-12 text-center space-y-4">
                  <CreditCard className="w-12 h-12 text-muted-foreground mx-auto opacity-20" />
                  <div className="space-y-2">
                    <h3 className="text-lg font-bold text-foreground">No Active Subscription</h3>
                    <p className="text-sm text-muted-foreground max-w-sm mx-auto">It seems you don't have an active subscription plan assigned. Please contact support or choose a plan to get started.</p>
                  </div>
                  <Link 
                    to="/pricing" 
                    className="inline-block px-8 py-3 bg-primary text-white rounded-xl font-bold text-xs uppercase tracking-widest hover:opacity-90 transition-all"
                  >
                    Choose a Plan
                  </Link>
                </div>
              )}
            </div>
          )}

          {activeTab === 'security' && (
              <div className="space-y-6">
                <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">Security Settings</h3>
                <div className="space-y-6">
                  <div className="p-4 bg-amber-500/10 border border-amber-500/20 flex gap-4">
                    <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0" />
                    <p className="text-[10px] text-amber-500 uppercase tracking-widest leading-relaxed">
                      Two-factor authentication is highly recommended for administrative accounts.
                    </p>
                  </div>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between py-2 border-b border-border/50">
                      <span className="text-xs text-gray-400">Enable TallyVault Password</span>
                      <div className="w-10 h-5 rounded-full bg-border relative cursor-pointer">
                        <div className="absolute top-1 left-1 w-3 h-3 rounded-full bg-white" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between py-2 border-b border-border/50">
                      <span className="text-xs text-gray-400">Use Security Control</span>
                      <div className="w-10 h-5 rounded-full bg-emerald-500 relative cursor-pointer">
                        <div className="absolute top-1 right-1 w-3 h-3 rounded-full bg-white" />
                      </div>
                    </div>
                  </div>
                  
                  <div className="pt-6 border-t border-border space-y-6">
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-foreground uppercase tracking-widest">Account Actions</h4>
                      <p className="text-[10px] text-gray-500">Manage your account and data.</p>
                    </div>
                    
                    <div className="flex flex-wrap gap-4">
                      <button 
                        onClick={handleChangePassword}
                        className="px-6 py-2 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all"
                      >
                        Change Admin Password
                      </button>
                      
                      {!showDeleteConfirm ? (
                        <button 
                          onClick={() => setShowDeleteConfirm(true)}
                          className="px-6 py-2 bg-rose-600 text-white text-[10px] font-bold uppercase tracking-widest hover:bg-rose-700 transition-all flex items-center gap-2"
                        >
                          <Trash2 className="w-3 h-3" /> Delete Account & All Data
                        </button>
                      ) : (
                        <div className="flex flex-col gap-3 p-4 bg-rose-500/10 border border-rose-500/20 rounded w-full max-w-md">
                          <p className="text-[10px] text-rose-500 font-bold uppercase tracking-widest">
                            CRITICAL: Are you sure? This will permanently delete your profile and ALL companies you created. This action CANNOT be undone.
                          </p>
                          <div className="flex gap-2">
                            <button 
                              onClick={handleDeleteAccount}
                              disabled={isDeleting}
                              className="px-4 py-1.5 bg-rose-600 text-white text-[10px] font-bold uppercase tracking-widest hover:bg-rose-700 disabled:opacity-50"
                            >
                              {isDeleting ? 'Deleting...' : 'Yes, Delete Everything'}
                            </button>
                            <button 
                              onClick={() => setShowDeleteConfirm(false)}
                              disabled={isDeleting}
                              className="px-4 py-1.5 border border-border text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/5"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'search' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center border-b border-border pb-2">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">Global Search Configuration</h3>
                  <button 
                    onClick={handleSaveSearch}
                    className="flex items-center gap-2 px-4 py-1.5 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all"
                  >
                    <Save className="w-3 h-3" /> Save Configuration
                  </button>
                </div>

                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">Search Placeholder Text</label>
                    <input 
                      type="text" 
                      value={localSearchPlaceholder} 
                      onChange={(e) => setLocalSearchPlaceholder(e.target.value)}
                      placeholder="e.g. Search everything..."
                      className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                    />
                    <p className="text-[10px] text-muted-foreground italic">Visible inside the search box before typing.</p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">Initial Help Text</label>
                    <textarea 
                      value={localSearchHelpText} 
                      onChange={(e) => setLocalSearchHelpText(e.target.value)}
                      placeholder="e.g. Type to start searching..."
                      rows={3}
                      className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                    />
                    <p className="text-[10px] text-muted-foreground italic">Shown when the search box is empty.</p>
                  </div>

                  <div className="space-y-4 pt-4 border-t border-border">
                    <div className="flex items-center justify-between py-2">
                      <div className="space-y-1">
                        <span className="text-xs font-bold text-foreground">Show ESC Shortcut Label</span>
                        <p className="text-[10px] text-gray-500">Display "ESC" keyboard tip in top right of search bar.</p>
                      </div>
                      <button 
                        onClick={() => setLocalShowSearchShortcut(!localShowSearchShortcut)}
                        className={cn(
                          "w-10 h-5 rounded-full relative transition-colors",
                          localShowSearchShortcut ? "bg-emerald-500" : "bg-border"
                        )}
                      >
                        <div className={cn(
                          "absolute top-1 w-3 h-3 rounded-full bg-white transition-all",
                          localShowSearchShortcut ? "right-1" : "left-1"
                        )} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between py-2">
                      <div className="space-y-1">
                        <span className="text-xs font-bold text-foreground">Search Icon Custom Color</span>
                        <p className="text-[10px] text-gray-500">Enter a HEX code or leave blank for default.</p>
                      </div>
                      <input 
                        type="text" 
                        value={localSearchIconColor} 
                        onChange={(e) => setLocalSearchIconColor(e.target.value)}
                        placeholder="#HEX"
                        className="w-24 bg-background border border-border text-foreground p-1 text-xs text-center outline-none focus:border-foreground" 
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'whatsapp' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center border-b border-border pb-2">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest">WhatsApp Message Templates</h3>
                  <button 
                    onClick={handleSaveWhatsApp}
                    className="flex items-center gap-2 px-4 py-1.5 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all"
                  >
                    <Save className="w-3 h-3" /> Save Templates
                  </button>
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
                  <button 
                    onClick={handleSaveNotifications}
                    className="flex items-center gap-2 px-4 py-1.5 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all"
                  >
                    <Save className="w-3 h-3" /> Save Messages
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-[10px] text-gray-500 uppercase">Voucher Saved Message</label>
                    <input 
                      type="text" 
                      value={localNotifications.voucherSaved || ''} 
                      onChange={(e) => setLocalNotifications({...localNotifications, voucherSaved: e.target.value})}
                      className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] text-gray-500 uppercase">Ledger Created Message</label>
                    <input 
                      type="text" 
                      value={localNotifications.ledgerCreated || ''} 
                      onChange={(e) => setLocalNotifications({...localNotifications, ledgerCreated: e.target.value})}
                      className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] text-gray-500 uppercase">Stock Item Created Message</label>
                    <input 
                      type="text" 
                      value={localNotifications.itemCreated || ''} 
                      onChange={(e) => setLocalNotifications({...localNotifications, itemCreated: e.target.value})}
                      className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] text-gray-500 uppercase">Settings Updated Message</label>
                    <input 
                      type="text" 
                      value={localNotifications.settingsUpdated || ''} 
                      onChange={(e) => setLocalNotifications({...localNotifications, settingsUpdated: e.target.value})}
                      className="w-full bg-background border border-border text-foreground p-3 text-sm outline-none focus:border-foreground" 
                    />
                  </div>
                </div>

                <div className="mt-8 space-y-4">
                  <h3 className="text-foreground text-sm font-bold uppercase tracking-widest border-b border-border pb-2">System Alerts</h3>
                  <div className="space-y-4">
                    {[
                      { label: 'Email Alerts for Large Transactions', enabled: true },
                      { label: 'Daily Summary Report', enabled: false },
                      { label: 'Inventory Reorder Level Alerts', enabled: true },
                      { label: 'System Update Notifications', enabled: true },
                    ].map((n, i) => (
                      <div key={i} className="flex items-center justify-between py-2 border-b border-border/50">
                        <span className="text-xs text-gray-400">{n.label}</span>
                        <div className={`w-10 h-5 rounded-full relative cursor-pointer transition-colors ${n.enabled ? 'bg-emerald-500' : 'bg-border'}`}>
                          <div className={`absolute top-1 w-3 h-3 rounded-full bg-white transition-all ${n.enabled ? 'right-1' : 'left-1'}`} />
                        </div>
                      </div>
                    ))}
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
                  <button 
                    onClick={handleSaveSounds}
                    className="flex items-center gap-2 px-4 py-1.5 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all font-mono"
                  >
                    <Save className="w-3 h-3" /> Save Audio Profile
                  </button>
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
                          localSoundEnabled ? "bg-emerald-500" : "bg-gray-600"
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
                  <div className="space-y-2 p-4 bg-background border border-border">
                    <label className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">Active Audio Scheme</label>
                    <div className="grid grid-cols-3 gap-2">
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
                            "py-2 text-[10px] uppercase font-bold tracking-widest border transition-all text-center",
                            localSoundScheme === mode 
                              ? "bg-foreground text-background border-foreground" 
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
                  <div className="space-y-4">
                    <h4 className="text-xs font-bold text-foreground uppercase tracking-wider border-b border-border/50 pb-1">Sound Links Mapping</h4>
                    
                    {[
                      { key: 'success', label: 'Success Operation Chime', val: localSoundSuccess, set: setLocalSoundSuccess, placeholder: 'https://assets.mixkit.co/active_storage/sfx/2013/2013-84.wav' },
                      { key: 'error', label: 'Critical Error Buzz', val: localSoundError, set: setLocalSoundError, placeholder: 'https://assets.mixkit.co/active_storage/sfx/951/951-84.wav' },
                      { key: 'warning', label: 'Alert / Verification Warning', val: localSoundWarning, set: setLocalSoundWarning, placeholder: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-84.wav' },
                      { key: 'delete', label: 'Deletion swoosh', val: localSoundDelete, set: setLocalSoundDelete, placeholder: 'https://assets.mixkit.co/active_storage/sfx/2205/2205-84.wav' },
                      { key: 'click', label: 'Element click / Tap', val: localSoundClick, set: setLocalSoundClick, placeholder: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-84.wav' },
                      { key: 'navigation', label: 'Page Sweep / Tab Switch', val: localSoundNavigation, set: setLocalSoundNavigation, placeholder: 'https://assets.mixkit.co/active_storage/sfx/2324/2324-84.wav' }
                    ].map((item) => (
                      <div key={item.key} className="space-y-1 p-3 bg-background border border-border/60">
                        <div className="flex justify-between items-center">
                          <label className="text-[10px] text-foreground uppercase font-bold">{item.label}</label>
                          <button
                            type="button"
                            onClick={() => {
                              // Direct test play
                              soundService.play(item.key as any);
                            }}
                            className="px-2 py-0.5 bg-foreground/10 text-foreground border border-border/80 text-[8px] uppercase tracking-wider hover:bg-foreground hover:text-background transition-colors font-bold font-mono"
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
                            className="flex-1 bg-background border border-border text-foreground p-2 text-xs outline-none focus:border-foreground disabled:bg-gray-500/10 disabled:text-gray-500 disabled:border-border/30" 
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
                              className="px-2 border border-rose-500 text-rose-500 text-[10px] font-bold uppercase tracking-widest hover:bg-rose-500 hover:text-white transition-colors"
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
            )}
          </div>

        </div>
      </div>

      <ReleaseManagerModal 
        isOpen={isReleaseModalOpen} 
        onClose={() => setIsReleaseModalOpen(false)} 
        onPublished={() => {
          fetchGitStatus();
        }}
      />
    </div>
  );
}
