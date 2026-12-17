import React, { createContext, useContext, useState, useEffect } from 'react';
import { useAuth } from './AuthContext';
import { erpService } from '../services/erpService';
import { doc, onSnapshot, collection, getDoc, getDocs, updateDoc, setDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { SubscriptionPlan } from '../types';
import { FeatureCategory, APP_FEATURES } from '../constants/features';
import { soundService } from '../services/soundService';
import { LATEST_VERSION } from '../data/releaseNotes';
import {
  AppBrandingConfig,
  DEFAULT_APP_BRANDING,
  APP_IDENTITY_STORAGE_KEY,
  resolveAppBranding,
  stripProtectedAppIdentityFields,
  isLegacyAppBrandString,
  sanitizeAssetUrl,
  sanitizeCssColor,
} from '../constants/appIdentity';

interface NotificationSettings {
  voucherSaved: string;
  ledgerCreated: string;
  itemCreated: string;
  settingsUpdated: string;
  largeTransactionAlert?: boolean;
  dailySummaryReport?: boolean;
  reorderLevelAlert?: boolean;
  systemUpdateAlert?: boolean;
}

interface FeatureSettings {
  id: string;
  label: string;
  enabled: boolean;
}

export type MenuBarStyle = 'classic' | 'workbench' | 'ribbon' | 'macos' | 'windows11' | 'colorful' | 'firebase_console';
export type ReportLayout = 'Layout 1' | 'Layout 2';
export type VoucherEntryUiMode = 'classic' | 'workbench';
export type PageWorkbenchUiStyle = 'classic' | 'workbench';
export type DashboardDesign = 'workbench' | 'Design 1' | 'Design 2' | 'Design 3' | 'Design 4' | 'Design 5' | 'Design 6';
export type UIStyle = 'UI/UX 1' | 'UI/UX 2' | 'UI/UX 3' | 'UI/UX 4';
export type ColourSystemMode = 'current' | 'tallyflow_enterprise';
export type NotificationAnimationStyle = 'default' | 'neon' | 'snake' | 'liquid' | 'glitch' | 'shimmer';
export type NotificationStyle = 'default' | 'google' | 'facebook' | 'figma' | 'erpnext' | 'apple_ios' | 'linear_dark' | 'stripe' | 'windows11' | 'neon_cyber';
export type NotificationPosition = 'bottom-right' | 'top-right' | 'top-center' | 'bottom-center' | 'top-left' | 'bottom-left';
export type GlassBackground = 'default' | 'sunset' | 'ocean' | 'aurora' | 'minimal';

export interface SidebarBgOption {
  id: string;
  label: string;
  labelBn: string;
  className: string;
  isDark: boolean;
}

export interface SidebarTextOption {
  id: string;
  label: string;
  labelBn: string;
  textClass: string;
  activeClass: string;
  mutedClass: string;
  lightTextClass?: string;
  lightActiveClass?: string;
  lightMutedClass?: string;
}

export const SIDEBAR_BG_OPTIONS: SidebarBgOption[] = [
  { id: 'default', label: 'Theme Default', labelBn: 'থিম ডিফল্ট', className: '', isDark: true },
  { id: 'aurora-night', label: 'Midnight Aurora Navy', labelBn: 'মিডনাইট অরোরা নেভি', className: 'bg-gradient-to-b from-[#0a0f26] via-[#040614] to-[#0d0e23] border-r border-[#312e81]/40 shadow-[6px_0_30px_rgba(4,6,18,0.5)] text-slate-100', isDark: true },
  { id: 'deep-forest', label: 'Imperial Emerald Jade', labelBn: 'ইম্পেরিয়াল এমারেল্ড জেড', className: 'bg-gradient-to-b from-[#02180e] via-[#010e09] to-[#042416] border-r border-emerald-900/40 shadow-[6px_0_30px_rgba(2,10,6,0.4)] text-emerald-100', isDark: true },
  { id: 'burgundy-velvet', label: 'Burgundy Silk Velvet', labelBn: 'বারগান্ডি সিল্ক ভেলভেট', className: 'bg-gradient-to-b from-[#1c0209] via-[#0f0105] to-[#250310] border-r border-rose-950/40 shadow-[6px_0_30px_rgba(15,2,4,0.4)] text-rose-100', isDark: true },
  { id: 'obsidian-gold', label: 'Obsidian & Liquid Gold', labelBn: 'অবসিডিয়ান ও লিকুইড গোল্ড', className: 'bg-gradient-to-b from-[#050505] via-[#121212] to-[#0a0a0a] border-r border-amber-950/30 shadow-[10px_0_40px_rgba(0,0,0,0.7)] text-[#fef3c7]', isDark: true },
  { id: 'nordic-alabaster', label: 'Nordic Minimal Alabaster', labelBn: 'ক্লাসিক মিনিমাল আলবাস্টার', className: 'bg-[#fafaf9] border-r border-stone-200 text-stone-800 shadow-sm', isDark: false },
  { id: 'cyberpunk-carbon', label: 'Cyberpunk Neon Carbon', labelBn: 'সাইবারপাঙ্ক নিওন কার্বন', className: 'bg-[#0b0e14] border-r border-cyan-500/20 text-[#22d3ee] shadow-[6px_0_24px_rgba(6,182,212,0.15)]', isDark: true }
];

export const SIDEBAR_TEXT_OPTIONS: SidebarTextOption[] = [
  { id: 'default', label: 'Theme Default', labelBn: 'থিম ডিফল্ট', textClass: '', activeClass: '', mutedClass: '' },
  { id: 'electric-cyan', label: 'Nebula Electric Cyan', labelBn: 'নেবুলা ইলেকট্রিক সায়ান', textClass: 'text-slate-400 hover:text-cyan-300', activeClass: 'text-cyan-400 bg-cyan-500/10 border-cyan-400', mutedClass: 'text-cyan-500/80', lightTextClass: 'text-stone-600 hover:text-cyan-600', lightActiveClass: 'text-cyan-700 bg-cyan-50 border-cyan-500', lightMutedClass: 'text-cyan-600' },
  { id: 'emerald', label: 'Vaporwave Mint Green', labelBn: 'ভেপারওয়েভ মিন্ট গ্রিন', textClass: 'text-slate-400 hover:text-emerald-300', activeClass: 'text-emerald-400 bg-emerald-500/10 border-emerald-400', mutedClass: 'text-emerald-500/80', lightTextClass: 'text-stone-600 hover:text-emerald-600', lightActiveClass: 'text-emerald-700 bg-emerald-50 border-emerald-500', lightMutedClass: 'text-emerald-600' },
  { id: 'gold-ink', label: 'Golden Imperial Ink', labelBn: 'গোল্ডেন ইম্পেরিয়াল ইঙ্ক', textClass: 'text-slate-400 hover:text-amber-200', activeClass: 'text-amber-400 bg-amber-500/10 border-amber-400', mutedClass: 'text-amber-500/80', lightTextClass: 'text-stone-600 hover:text-amber-700', lightActiveClass: 'text-amber-850 bg-amber-500/5 border-amber-600', lightMutedClass: 'text-amber-600' },
  { id: 'royal-lilac', label: 'Royal Orchid Lilac', labelBn: 'রয়েল অর্কিড লাইলাক', textClass: 'text-slate-400 hover:text-indigo-300', activeClass: 'text-indigo-400 bg-indigo-500/10 border-indigo-400', mutedClass: 'text-indigo-500/80', lightTextClass: 'text-stone-600 hover:text-indigo-600', lightActiveClass: 'text-indigo-700 bg-indigo-50 border-indigo-500', lightMutedClass: 'text-indigo-600' },
  { id: 'rose-cherry', label: 'Sunset Cherry Blossom', labelBn: 'সানসেট চেরি ব্লসম', textClass: 'text-slate-400 hover:text-rose-300', activeClass: 'text-rose-400 bg-rose-500/10 border-rose-400', mutedClass: 'text-rose-500/80', lightTextClass: 'text-stone-600 hover:text-rose-600', lightActiveClass: 'text-rose-700 bg-[#fff1f2] border-rose-500', lightMutedClass: 'text-rose-600' },
  { id: 'sleek-stark', label: 'Minimal Stark Charcoal', labelBn: 'মিনিমাল ডার্ক চারকোল', textClass: 'text-slate-400 hover:text-white', activeClass: 'text-white bg-white/10 border-white', mutedClass: 'text-slate-400', lightTextClass: 'text-stone-600 hover:text-stone-900', lightActiveClass: 'text-stone-950 bg-stone-100 border-stone-800', lightMutedClass: 'text-stone-500' }
];

export const HERO_DESIGN_STYLE_OPTIONS = [
  {
    id: 'monochrome-parallax',
    label: 'Monochrome Parallax 3D',
    labelBn: 'মনোক্রম প্যারালাক্স ৩ডি',
  },
  {
    id: 'precision-enterprise',
    label: 'Precision Editorial ERP',
    labelBn: 'প্রিসিশন এডিটোরিয়াল ইআরপি',
  },
  {
    id: 'enterprise-ledger',
    label: 'Enterprise Ledger & Workbench',
    labelBn: 'এন্টারপ্রাইজ লেজার ও ওয়ার্কবেঞ্চ',
  },
  {
    id: 'enterprise-saas',
    label: 'Enterprise SaaS Mockup',
    labelBn: 'এন্টারপ্রাইজ স্যাস মকআপ',
  },
  {
    id: 'threeui',
    label: 'ThreeUI 3D Hologram',
    labelBn: 'থ্রি-ইউআই ৩ডি হলোগ্রাম',
  },
  {
    id: 'default',
    label: 'Classic Clean Light SaaS',
    labelBn: 'ক্লাসিক ক্লিন লাইট স্যাস',
  },
] as const;

export const SKELETON_PAGE_MODULES = [
  { id: 'dashboard', label: 'Dashboard', labelBn: 'ড্যাশবোর্ড' },
  { id: 'vouchers', label: 'Voucher Entry & Detail', labelBn: 'ভাউচার এন্ট্রি ও বিবরণ' },
  { id: 'daybook', label: 'Daybook & Registers', labelBn: 'ডেবুক ও রেজিস্টার' },
  { id: 'reports', label: 'Financial Reports (BS, P&L, TB, Ratio)', labelBn: 'আর্থিক রিপোর্ট (BS, P&L, TB, রেশিও)' },
  { id: 'inventory', label: 'Inventory & Stock Summary', labelBn: 'ইনভেন্টরি ও স্টক সামারি' },
  { id: 'ledgers', label: 'Ledgers, Statements & Alerts', labelBn: 'লেজার, স্টেটমেন্ট ও অ্যালার্ট' },
  { id: 'payroll', label: 'Payroll & Production', labelBn: 'পেরোল ও প্রোডাকশন' },
  { id: 'analytics', label: 'Business Intelligence & Statistics', labelBn: 'বিআই অ্যানালিটিক্স ও পরিসংখ্যান' },
  { id: 'settings', label: 'Settings & Masters', labelBn: 'সেটিংস ও মাস্টার্স' },
] as const;

export type SkeletonPageModuleId = typeof SKELETON_PAGE_MODULES[number]['id'];

interface WhatsAppTemplates {
  Sales: string;
  Purchase: string;
  Payment: string;
  Receipt: string;
}

interface SettingsContextType {
  appIdentity: AppBrandingConfig;
  companyName: string;
  legalName?: string;
  tradeName?: string;
  vatBinTin?: string;
  companyLogo?: string;
  systemLogo?: string;
  logoBgColor?: string;
  systemLogoBgColor?: string;
  systemFavicon?: string;
  companyAddress: string;
  slogan: string;
  financialYearStart: string;
  financialYearEnd: string;
  companyCreatedAt?: string;
  companyCreatedBy?: string;
  booksBeginningFrom?: string;
  printHeader: string;
  printFooter: string;
  printPhone: string;
  printEmail: string;
  printWebsite: string;
  showPrintHeader: boolean;
  showPrintPhone: boolean;
  showPrintEmail: boolean;
  showPrintWebsite: boolean;
  showPrintFooter: boolean;
  printSignature1: string;
  printSignature2: string;
  printSignature3: string;
  showSignature1: boolean;
  showSignature2: boolean;
  showSignature3: boolean;
  signatureAlignment: 'left' | 'center' | 'right' | 'spread';
  showDeveloperContact: boolean;
  developerContactText: string;
  developerContactAlignment: 'left' | 'center' | 'right';
  baseCurrencySymbol: string;
  timezone: string;
  refNoFormat: string;
  showFreeQty: boolean;
  showDiscPercent: boolean;
  showTaxPercent: boolean;
  showCurrency: boolean;
  showExRate: boolean;
  showSalesperson: boolean;
  showRunningBalance: boolean;
  showMobileNav: boolean;
  mobileBottomNavItems: string[];
  dateFormat: string;
  voucherHeaderCompact: boolean;
  voucherTableCompact: boolean;
  voucherLayout: 'Layout 1' | 'Layout 2';
  voucherEntryUiMode: VoucherEntryUiMode;
  voucherFieldSize?: 'small' | 'semi-compact' | 'medium' | 'large';
  voucherShowBalance: boolean;
  voucherShowQuantity: boolean;
  voucherShowBalancedBadge: boolean;
  reportLayout: ReportLayout;
  dashboardDesign: DashboardDesign;
  globalDashboardDesign?: DashboardDesign;
  menuBarStyle: MenuBarStyle;
  layoutWidth: 'responsive' | 'constrained';
  sidebarDefaultExpanded: boolean;
  enableTax: boolean;
  enableCRM: boolean;
  enableSupplyChain: boolean;
  enableInventory: boolean;
  enableDataExport: boolean;
  enableAI: boolean;
  enableHelpButton: boolean;
  pwaEnabled: boolean;
  uiStyle: UIStyle;
  colourSystemMode: ColourSystemMode;
  systemUiStyle?: UIStyle;
  systemMenuBarStyle?: MenuBarStyle;
  alterPageUiStyle?: 'classic' | 'modern' | 'workbench';
  reportsPageUiStyle?: 'classic' | 'modern' | 'grid' | 'workbench';
  groupPageUiStyle?: 'classic' | 'workbench';
  searchPageUiStyle?: 'classic' | 'modern' | 'workbench';
  itemPageUiStyle: PageWorkbenchUiStyle;
  accountsPageUiStyle: PageWorkbenchUiStyle;
  daybookPageUiStyle: PageWorkbenchUiStyle;
  balanceSheetPageUiStyle: PageWorkbenchUiStyle;
  profitAndLossPageUiStyle: PageWorkbenchUiStyle;
  stockSummaryPageUiStyle: PageWorkbenchUiStyle;
  ratioAnalysisPageUiStyle: PageWorkbenchUiStyle;
  productionOrdersPageUiStyle: PageWorkbenchUiStyle;
  productionMachinesPageUiStyle: PageWorkbenchUiStyle;
  productionReportsPageUiStyle: PageWorkbenchUiStyle;
  taxManagementPageUiStyle: PageWorkbenchUiStyle;
  crmPageUiStyle: PageWorkbenchUiStyle;
  supplyChainPageUiStyle: PageWorkbenchUiStyle;
  inventoryAdvancedPageUiStyle: PageWorkbenchUiStyle;
  dataCenterPageUiStyle: PageWorkbenchUiStyle;
  aiInsightsPageUiStyle: PageWorkbenchUiStyle;
  payrollPageUiStyle: PageWorkbenchUiStyle;
  settingsPageUiStyle: PageWorkbenchUiStyle;
  notesPageUiStyle: PageWorkbenchUiStyle;
  companiesPageUiStyle: PageWorkbenchUiStyle;
  usersPageUiStyle: PageWorkbenchUiStyle;
  subscriptionPageUiStyle: PageWorkbenchUiStyle;
  businessIntelligencePageUiStyle: PageWorkbenchUiStyle;
  notificationPageUiStyle: PageWorkbenchUiStyle;
  userProfilePageUiStyle: PageWorkbenchUiStyle;
  inventoryOverviewPageUiStyle: PageWorkbenchUiStyle;
  tallyVaultEnabled?: boolean;
  securityControlEnabled?: boolean;
  smtpEnabled?: boolean;
  smtpHost?: string;
  smtpPort?: string;
  smtpUser?: string;
  smtpFromName?: string;
  integrationGoogleDriveEnabled?: boolean;
  integrationGoogleDriveFolder?: string;
  integrationSmsGatewayEnabled?: boolean;
  integrationSmsProvider?: string;
  integrationSmsSenderId?: string;
  reportsColumnsPerRow?: number;
  alterColumnsPerRow?: number;
  enableUserSortViewPref?: boolean;
  sidebarBgColor?: string;
  sidebarTextColor?: string;
  glassBackground: GlassBackground;
  notificationDuration: number;
  notificationAnimationStyle: NotificationAnimationStyle;
  notificationStyle: NotificationStyle;
  notificationPosition: NotificationPosition;
  appVersion: string;
  englishFont: string;
  banglaFont: string;
  statusOnlineText: string;
  statusOfflineText: string;
  statusErrorText: string;
  showGoToShortcut: boolean;
  showScrollingBar: boolean;
  showTopbarSearch: boolean;
  showTopbarNotifications: boolean;
  showTopbarInstructions: boolean;
  showQuickActions: boolean;
  dashboardQuickActions: string[];
  dashboardCards: string[];
  whatsappTemplates: WhatsAppTemplates;
  notifications: NotificationSettings;
  searchPlaceholder?: string;
  searchHelpText?: string;
  showSearchShortcut?: boolean;
  searchIconColor?: string;
  loaderBlurStyle?: 'sm' | 'md' | 'lg' | 'none';
  loaderIconStyle?: 'spinner' | 'dots' | 'circle-bar' | 'quantum';
  loaderPhrases?: string;
  loaderTheme?: 'dark' | 'light' | 'glass';
  adaptiveLoaderEnabled?: boolean;
  showQuickCalculator?: boolean;
  showPinnedBookmarks?: boolean;
  showDashboardLowStockAlert?: boolean;
  showDashboardDueAlert?: boolean;
  showDashboardCashBank?: boolean;
  showDashboardTopExpenses?: boolean;
  customControlCenterTheme?: 'emerald' | 'indigo' | 'slate' | 'cyber';
  customWelcomeMessage?: string;
  splashSubDesign?: 'grid' | 'neon' | 'editorial';
  skeletonEnabled?: boolean;
  skeletonDashboardOnly?: boolean;
  skeletonPageOverrides?: Record<string, boolean>;
  skeletonType?: 'automatic' | 'table' | 'cards' | 'profile' | 'form';
  skeletonSpeed?: 'slow' | 'normal' | 'fast';
  skeletonTheme?: 'classic' | 'modern' | 'glass' | 'neon';
  skeletonRows?: number;
  skeletonWaveColor?: string;
  warningSelectItemsInPhysicalStock?: string;
  warningInvalidQtyInPhysicalStock?: string;
  warningPrefixSelectFill?: string;
  warningPartyName?: string;
  warningSupplierName?: string;
  warningSalesLedger?: string;
  warningPurchaseLedger?: string;
  warningItemsListEmpty?: string;
  warningItemNameEmpty?: string;
  warningQuantityEmpty?: string;
  warningRateEmpty?: string;
  warningConsumptionItems?: string;
  warningSourceItemName?: string;
  warningSourceItemQty?: string;
  warningProductionItems?: string;
  warningDestItemName?: string;
  warningDestItemQty?: string;
  warningSingleAccount?: string;
  warningSingleParticulars?: string;
  warningSingleAmount?: string;
  warningJournalLedgerName?: string;
  warningJournalDebitCreditAmount?: string;
  warningJournalNotBalanced?: string;
  maintenanceEnabled?: boolean;
  maintenanceEndTime?: string;
  maintenanceReason?: string;
  maintenanceUpdates?: string;
  landingPageEnabled?: boolean;
  heroDesignStyle?: 'enterprise-ledger' | 'enterprise-saas' | 'precision-enterprise' | 'three-interactive' | 'three-matrix' | 'threeui' | 'monochrome-parallax' | 'classic-saas' | 'default';
  heroThreeUiTheme?: 'cyber-dark' | 'glass-light' | 'aurora-navy' | 'emerald-obsidian';
  heroThreeUiGlowColor?: 'cyan' | 'emerald' | 'indigo' | 'amber';
  heroThreeUiPerspective?: 'subtle' | 'cinematic' | 'extreme';
  heroThreeUiShowParticles?: boolean;
  heroThreeUiShowFloatingBadges?: boolean;
  heroThreeUiShowExperienceHubDemo?: boolean;
  heroThreeUiShowSimulateVoucher?: boolean;
  heroThreeUiEnableTiltDefault?: boolean;
  heroShowExperienceHubDemo?: boolean;
  heroShowExploreLiveDemo?: boolean;
  heroShowFloatingQuickNav?: boolean;
  heroEyebrowText?: string;
  heroTitleText?: string;
  heroSubtitleText?: string;
  heroCtaPrimaryText?: string;
  heroCtaDemoText?: string;
  heroNavActionText?: string;
  heroMetric1Value?: string;
  heroMetric1Label?: string;
  heroMetric2Value?: string;
  heroMetric2Label?: string;
  heroMetric3Value?: string;
  heroMetric3Label?: string;
  features: FeatureSettings[];
  appFeatures: FeatureCategory[];
  subscriptionPlans: SubscriptionPlan[];
  activePlan?: SubscriptionPlan;
  userSettings: any;
  loading?: boolean;
  soundEnabled?: boolean;
  soundVolume?: number;
  soundScheme?: 'system' | 'custom' | 'off';
  soundSuccess?: string;
  soundError?: string;
  soundWarning?: string;
  soundDelete?: string;
  soundClick?: string;
  soundNavigation?: string;
  systemConfig: Record<string, any>;
  updateSettings: (newSettings: Partial<SettingsContextType>) => void;
  updateSystemSettings: (newSettings: any) => Promise<void>;
  updateAppIdentity: (newBranding: Partial<AppBrandingConfig>) => Promise<void>;
  updateFeaturesSettings: (newFeatures: FeatureCategory[]) => Promise<void>;
  updateUserSettings: (newSettings: any) => Promise<void>;
}

const defaultSettings: SettingsContextType = {
  appIdentity: DEFAULT_APP_BRANDING,
  companyName: '',
  legalName: '',
  tradeName: '',
  vatBinTin: '',
  companyLogo: '',
  systemLogo: '',
  logoBgColor: 'transparent',
  systemLogoBgColor: 'transparent',
  systemFavicon: '',
  companyAddress: '',
  slogan: '',
  financialYearStart: '2024-04-01',
  financialYearEnd: '2025-03-31',
  printHeader: 'Official Document',
  printFooter: 'Thanks For your Business',
  printPhone: '',
  printEmail: '',
  printWebsite: '',
  showPrintHeader: true,
  soundEnabled: true,
  soundVolume: 0.5,
  soundScheme: 'system',
  soundSuccess: '',
  soundError: '',
  soundWarning: '',
  soundDelete: '',
  soundClick: '',
  soundNavigation: '',
  showPrintPhone: true,
  showPrintEmail: true,
  showPrintWebsite: true,
  showPrintFooter: true,
  printSignature1: 'Prepared By',
  printSignature2: 'Authorized Signatory',
  printSignature3: "Receiver's Signature",
  showSignature1: true,
  showSignature2: true,
  showSignature3: true,
  signatureAlignment: 'spread',
  showDeveloperContact: true,
  developerContactText: DEFAULT_APP_BRANDING.softwareFooterText,
  developerContactAlignment: DEFAULT_APP_BRANDING.softwareFooterAlignment,
  baseCurrencySymbol: '৳',
  timezone: 'UTC+06:00 (Dhaka)',
  refNoFormat: 'SAL/{YEAR}/{NO}',
  showFreeQty: true,
  showDiscPercent: true,
  showTaxPercent: true,
  showCurrency: true,
  showExRate: true,
  showSalesperson: true,
  showRunningBalance: true,
  showMobileNav: false,
  mobileBottomNavItems: ['Dashboard', 'Voucher Entry', 'Daybook', 'Settings (F11)'],
  dateFormat: 'DD-MM-YYYY',
  voucherHeaderCompact: false,
  voucherTableCompact: false,
  voucherLayout: 'Layout 1',
  voucherEntryUiMode: 'classic',
  voucherFieldSize: 'medium',
  voucherShowBalance: true,
  voucherShowQuantity: true,
  voucherShowBalancedBadge: true,
  reportLayout: 'Layout 2',
  dashboardDesign: 'workbench',
  menuBarStyle: 'classic',
  layoutWidth: 'constrained',
  sidebarDefaultExpanded: true,
  enableTax: true,
  enableCRM: true,
  enableSupplyChain: true,
  enableInventory: true,
  enableDataExport: true,
  enableAI: true,
  enableHelpButton: true,
  pwaEnabled: true,
  showScrollingBar: false,
  uiStyle: 'UI/UX 1',
  colourSystemMode: 'current',
  systemUiStyle: undefined,
  systemMenuBarStyle: undefined,
  alterPageUiStyle: 'workbench',
  reportsPageUiStyle: 'workbench',
  groupPageUiStyle: 'workbench',
  searchPageUiStyle: 'workbench',
  itemPageUiStyle: 'classic',
  accountsPageUiStyle: 'classic',
  daybookPageUiStyle: 'classic',
  balanceSheetPageUiStyle: 'classic',
  profitAndLossPageUiStyle: 'classic',
  stockSummaryPageUiStyle: 'classic',
  ratioAnalysisPageUiStyle: 'classic',
  productionOrdersPageUiStyle: 'classic',
  productionMachinesPageUiStyle: 'classic',
  productionReportsPageUiStyle: 'classic',
  taxManagementPageUiStyle: 'classic',
  crmPageUiStyle: 'classic',
  supplyChainPageUiStyle: 'classic',
  inventoryAdvancedPageUiStyle: 'classic',
  dataCenterPageUiStyle: 'classic',
  aiInsightsPageUiStyle: 'classic',
  payrollPageUiStyle: 'classic',
  settingsPageUiStyle: 'classic',
  notesPageUiStyle: 'classic',
  companiesPageUiStyle: 'classic',
  usersPageUiStyle: 'classic',
  subscriptionPageUiStyle: 'classic',
  businessIntelligencePageUiStyle: 'workbench',
  notificationPageUiStyle: 'workbench',
  userProfilePageUiStyle: 'workbench',
  inventoryOverviewPageUiStyle: 'workbench',
  tallyVaultEnabled: false,
  securityControlEnabled: true,
  smtpEnabled: false,
  smtpHost: '',
  smtpPort: '587',
  smtpUser: '',
  smtpFromName: '',
  integrationGoogleDriveEnabled: false,
  integrationGoogleDriveFolder: 'TallyFlow Backups',
  integrationSmsGatewayEnabled: false,
  integrationSmsProvider: 'SSLWireless',
  integrationSmsSenderId: '',
  reportsColumnsPerRow: 4,
  alterColumnsPerRow: 3,
  enableUserSortViewPref: false,
  sidebarBgColor: 'default',
  sidebarTextColor: 'default',
  glassBackground: 'default',
  notificationDuration: 5000,
  notificationAnimationStyle: 'default',
  notificationStyle: 'default',
  notificationPosition: 'bottom-right',
  appVersion: LATEST_VERSION,
  englishFont: 'Inter',
  banglaFont: 'Hind Siliguri',
  statusOnlineText: 'Status: Online',
  statusOfflineText: 'Status: Offline',
  statusErrorText: 'Database Error',
  loaderBlurStyle: 'md',
  loaderIconStyle: 'spinner',
  loaderPhrases: 'Connecting to server, Requesting data, Waiting for response, Almost done, Here we go!',
  loaderTheme: 'glass',
  adaptiveLoaderEnabled: true,
  showQuickCalculator: true,
  showPinnedBookmarks: true,
  showDashboardLowStockAlert: true,
  showDashboardDueAlert: true,
  showDashboardCashBank: false,
  showDashboardTopExpenses: false,
  customControlCenterTheme: 'emerald',
  customWelcomeMessage: 'Executive Command Center',
  splashSubDesign: 'grid',
  skeletonEnabled: true,
  skeletonDashboardOnly: true,
  skeletonPageOverrides: {},
  skeletonType: 'automatic',
  skeletonSpeed: 'normal',
  skeletonTheme: 'modern',
  skeletonRows: 5,
  skeletonWaveColor: 'indigo',
  showGoToShortcut: true,
  showTopbarSearch: true,
  showTopbarNotifications: true,
  showTopbarInstructions: true,
  showQuickActions: true,
  dashboardQuickActions: ['voucher', 'item', 'ledger', 'godown', 'users'],
  dashboardCards: ['revenue', 'profit', 'ledgers', 'stock'],
  whatsappTemplates: {
    Sales: "*{{companyName}}*\nSales Voucher No: {{voucherNo}}\nDate: {{date}}\nAmount: {{currency}} {{totalAmount}}",
    Purchase: "*{{companyName}}*\nPurchase Voucher No: {{voucherNo}}\nDate: {{date}}\nAmount: {{currency}} {{totalAmount}}",
    Payment: "*{{companyName}}*\nPayment Voucher No: {{voucherNo}}\nDate: {{date}}\nAmount: {{currency}} {{totalAmount}}",
    Receipt: "*{{companyName}}*\nReceipt Voucher No: {{voucherNo}}\nDate: {{date}}\nAmount: {{currency}} {{totalAmount}}"
  },
  notifications: {
    voucherSaved: 'Voucher has been saved successfully!',
    ledgerCreated: 'New ledger account created.',
    itemCreated: 'Stock item added to inventory.',
    settingsUpdated: 'System settings updated.',
    largeTransactionAlert: true,
    dailySummaryReport: false,
    reorderLevelAlert: true,
    systemUpdateAlert: true
  },
  warningSelectItemsInPhysicalStock: 'Please select Item Name in the item table.',
  warningInvalidQtyInPhysicalStock: 'Please fill in a valid Quantity for all selected items.',
  warningPrefixSelectFill: 'Please select or fill in:',
  warningPartyName: 'Party Name',
  warningSupplierName: 'Supplier Name',
  warningSalesLedger: 'Sales Ledger',
  warningPurchaseLedger: 'Purchase Ledger',
  warningItemsListEmpty: 'Items List (Please add at least one item)',
  warningItemNameEmpty: 'Item Name',
  warningQuantityEmpty: 'Quantity (for all items)',
  warningRateEmpty: 'Rate (for all items)',
  warningConsumptionItems: 'Consumption Items',
  warningSourceItemName: 'Source Item Name',
  warningSourceItemQty: 'Source Item Quantity',
  warningProductionItems: 'Production Items',
  warningDestItemName: 'Destination Item Name',
  warningDestItemQty: 'Destination Item Quantity',
  warningSingleAccount: 'Account (Bank/Cash)',
  warningSingleParticulars: 'Particulars Ledger',
  warningSingleAmount: 'Amount for Particulars',
  warningJournalLedgerName: 'Please select Ledger Name under Particulars.',
  warningJournalDebitCreditAmount: 'Please enter Debit or Credit Amount.',
  warningJournalNotBalanced: 'Voucher is not balanced. Difference: ৳ {DIFF} (Debit: ৳ {DEBIT}, Credit: ৳ {CREDIT})',
  maintenanceEnabled: false,
  maintenanceEndTime: '',
  maintenanceReason: '',
  maintenanceUpdates: '',
  landingPageEnabled: true,
  heroDesignStyle: 'monochrome-parallax',
  heroThreeUiTheme: 'aurora-navy',
  heroThreeUiGlowColor: 'cyan',
  heroThreeUiPerspective: 'cinematic',
  heroThreeUiShowParticles: true,
  heroThreeUiShowFloatingBadges: true,
  heroThreeUiShowExperienceHubDemo: true,
  heroThreeUiShowSimulateVoucher: true,
  heroThreeUiEnableTiltDefault: false,
  heroShowExperienceHubDemo: false,
  heroShowExploreLiveDemo: true,
  heroShowFloatingQuickNav: true,
  heroEyebrowText: 'ERP ARCHITECTURE // SOVEREIGN FINANCIAL KERNEL',
  heroTitleText: 'Absolute Truth in Commercial Ledgering.',
  heroSubtitleText: 'Atomic double-entry balance computation, multi-location godown stock velocity, and board-level liquidity reporting on zero-overhead in-memory persistence. Pure accounting truth.',
  heroCtaPrimaryText: 'Enter Dashboard',
  heroCtaDemoText: 'Experience Hub Demo',
  heroNavActionText: 'Dashboard',
  heroMetric1Value: '0 ms',
  heroMetric1Label: 'Balance Drift Latency',
  heroMetric2Value: '100%',
  heroMetric2Label: 'Real FIFO Valuation',
  heroMetric3Value: 'Gold+',
  heroMetric3Label: 'Quota Protection',
  features: [],
  appFeatures: [],
  subscriptionPlans: [],
  userSettings: {},
  systemConfig: {},
  loading: true,
  updateSettings: () => {},
  updateSystemSettings: async () => {},
  updateAppIdentity: async () => {},
  updateFeaturesSettings: async () => {},
  updateUserSettings: async () => {}
};

const compareSemVer = (a: string, b: string): number => {
  const parse = (raw: string) => {
    const cleaned = (raw || '').replace(/^v/i, '');
    const dashIdx = cleaned.indexOf('-');
    const corePart = dashIdx >= 0 ? cleaned.slice(0, dashIdx) : cleaned;
    const prePart = dashIdx >= 0 ? cleaned.slice(dashIdx + 1) : '';
    const core = corePart.split('.').map(n => parseInt(n, 10) || 0);
    const pre = prePart ? prePart.split('.') : [];
    return { core, pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < Math.max(pa.core.length, pb.core.length); i++) {
    const na = pa.core[i] || 0;
    const nb = pb.core[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1;
  if (pb.pre.length === 0) return -1;
  for (let i = 0; i < Math.max(pa.pre.length, pb.pre.length); i++) {
    const ia = pa.pre[i];
    const ib = pb.pre[i];
    if (ia === undefined) return -1;
    if (ib === undefined) return 1;
    const numA = /^\d+$/.test(ia);
    const numB = /^\d+$/.test(ib);
    if (numA && numB) {
      const na = Number(ia);
      const nb = Number(ib);
      if (na !== nb) return na > nb ? 1 : -1;
    } else if (numA !== numB) {
      return numA ? -1 : 1;
    } else if (ia !== ib) {
      return ia > ib ? 1 : -1;
    }
  }
  return 0;
};

const sanitizeCompanySettingsPayload = (raw: Record<string, any> | null | undefined): Record<string, any> => {
  if (!raw || typeof raw !== 'object') return {};
  const cleaned = stripProtectedAppIdentityFields(raw) as Record<string, any>;
  delete cleaned.heroDesignStyle;
  delete cleaned.heroEyebrowText;
  delete cleaned.heroTitleText;
  delete cleaned.heroSubtitleText;
  delete cleaned.heroCtaPrimaryText;
  delete cleaned.heroCtaDemoText;
  delete cleaned.heroNavActionText;
  delete cleaned.heroMetric1Value;
  delete cleaned.heroMetric1Label;
  delete cleaned.heroMetric2Value;
  delete cleaned.heroMetric2Label;
  delete cleaned.heroMetric3Value;
  delete cleaned.heroMetric3Label;
  delete cleaned.landingPageEnabled;
  delete cleaned.heroShowExperienceHubDemo;
  delete cleaned.heroShowExploreLiveDemo;
  delete cleaned.heroShowFloatingQuickNav;
  delete cleaned.voucherEntryUiMode;
  delete cleaned.voucherShowBalance;
  delete cleaned.voucherShowQuantity;
  delete cleaned.voucherShowBalancedBadge;
  delete cleaned.itemPageUiStyle;
  delete cleaned.accountsPageUiStyle;
  delete cleaned.daybookPageUiStyle;
  delete cleaned.balanceSheetPageUiStyle;
  delete cleaned.profitAndLossPageUiStyle;
  delete cleaned.stockSummaryPageUiStyle;
  delete cleaned.ratioAnalysisPageUiStyle;
  delete cleaned.productionOrdersPageUiStyle;
  delete cleaned.productionMachinesPageUiStyle;
  delete cleaned.productionReportsPageUiStyle;
  delete cleaned.taxManagementPageUiStyle;
  delete cleaned.crmPageUiStyle;
  delete cleaned.supplyChainPageUiStyle;
  delete cleaned.inventoryAdvancedPageUiStyle;
  delete cleaned.dataCenterPageUiStyle;
  delete cleaned.aiInsightsPageUiStyle;
  delete cleaned.payrollPageUiStyle;
  delete cleaned.settingsPageUiStyle;
  delete cleaned.notesPageUiStyle;
  delete cleaned.companiesPageUiStyle;
  delete cleaned.usersPageUiStyle;
  delete cleaned.subscriptionPageUiStyle;
  delete cleaned.businessIntelligencePageUiStyle;
  delete cleaned.notificationPageUiStyle;
  delete cleaned.userProfilePageUiStyle;
  delete cleaned.inventoryOverviewPageUiStyle;
  delete cleaned.colourSystemMode;
  if (typeof cleaned.companyName === 'string' && isLegacyAppBrandString(cleaned.companyName)) {
    delete cleaned.companyName;
  }
  if (typeof cleaned.printEmail === 'string' && cleaned.printEmail.trim().toLowerCase() === 'info@tallyflow.erp') {
    delete cleaned.printEmail;
  }
  if (typeof cleaned.printWebsite === 'string' && cleaned.printWebsite.trim().toLowerCase() === 'www.tallyflow.erp') {
    delete cleaned.printWebsite;
  }
  if (typeof cleaned.companyLogo === 'string') {
    cleaned.companyLogo = sanitizeAssetUrl(cleaned.companyLogo);
  }
  return cleaned;
};

const pickPref = <T,>(userVal: T | undefined, sysVal: T | undefined, fallback: T): T => {
  if (userVal !== undefined && userVal !== null && userVal !== '' && (userVal as unknown) !== 'default') {
    return userVal;
  }
  if (sysVal !== undefined && sysVal !== null && sysVal !== '') {
    return sysVal;
  }
  return fallback;
};

const normalizeHeroStyle = (style: any): SettingsContextType['heroDesignStyle'] | undefined => {
  if (!style) return undefined;
  if (style === 'three-matrix' || style === 'three-interactive') return 'monochrome-parallax';
  return style;
};

const normalizeSystemConfig = (raw: Record<string, any> | null | undefined): Partial<SettingsContextType> => {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, any> = {};
  const copyIfDefined = (key: string, transform?: (val: any) => any) => {
    if (raw[key] !== undefined) {
      out[key] = transform ? transform(raw[key]) : raw[key];
    }
  };

  [
    'statusOnlineText', 'statusOfflineText', 'statusErrorText',
    'showGoToShortcut', 'showTopbarSearch', 'showTopbarNotifications', 'showTopbarInstructions',
    'englishFont', 'banglaFont', 'logoBgColor', 'glassBackground',
    'notificationAnimationStyle', 'notificationStyle', 'notificationPosition',
    'searchPlaceholder', 'searchHelpText', 'showSearchShortcut', 'searchIconColor',
    'loaderBlurStyle', 'loaderIconStyle', 'loaderPhrases', 'loaderTheme', 'adaptiveLoaderEnabled',
    'showQuickCalculator', 'showPinnedBookmarks',
    'showDashboardLowStockAlert', 'showDashboardDueAlert', 'showDashboardCashBank', 'showDashboardTopExpenses',
    'customControlCenterTheme', 'customWelcomeMessage', 'splashSubDesign',
    'skeletonEnabled', 'skeletonDashboardOnly', 'skeletonPageOverrides', 'skeletonType', 'skeletonSpeed', 'skeletonTheme', 'skeletonWaveColor',
    'voucherLayout', 'voucherEntryUiMode', 'voucherFieldSize',
    'voucherShowBalance', 'voucherShowQuantity', 'voucherShowBalancedBadge',
    'warningSelectItemsInPhysicalStock', 'warningInvalidQtyInPhysicalStock', 'warningPrefixSelectFill',
    'warningPartyName', 'warningSupplierName', 'warningSalesLedger', 'warningPurchaseLedger',
    'warningItemsListEmpty', 'warningItemNameEmpty', 'warningQuantityEmpty', 'warningRateEmpty',
    'warningConsumptionItems', 'warningSourceItemName', 'warningSourceItemQty',
    'warningProductionItems', 'warningDestItemName', 'warningDestItemQty',
    'warningSingleAccount', 'warningSingleParticulars', 'warningSingleAmount',
    'warningJournalLedgerName', 'warningJournalDebitCreditAmount', 'warningJournalNotBalanced',
    'alterPageUiStyle', 'reportsPageUiStyle', 'groupPageUiStyle', 'searchPageUiStyle', 'itemPageUiStyle', 'accountsPageUiStyle', 'daybookPageUiStyle', 'balanceSheetPageUiStyle', 'profitAndLossPageUiStyle', 'stockSummaryPageUiStyle', 'ratioAnalysisPageUiStyle', 'productionOrdersPageUiStyle', 'productionMachinesPageUiStyle', 'productionReportsPageUiStyle', 'taxManagementPageUiStyle', 'crmPageUiStyle', 'supplyChainPageUiStyle', 'inventoryAdvancedPageUiStyle', 'dataCenterPageUiStyle', 'aiInsightsPageUiStyle', 'payrollPageUiStyle', 'settingsPageUiStyle', 'notesPageUiStyle', 'companiesPageUiStyle', 'usersPageUiStyle', 'subscriptionPageUiStyle', 'businessIntelligencePageUiStyle', 'notificationPageUiStyle', 'userProfilePageUiStyle', 'inventoryOverviewPageUiStyle', 'enableUserSortViewPref',
    'sidebarBgColor', 'sidebarTextColor', 'sidebarDefaultExpanded', 'layoutWidth', 'showScrollingBar',
    'showQuickActions', 'dashboardQuickActions', 'dashboardCards',
    'landingPageEnabled', 'heroThreeUiTheme', 'heroThreeUiGlowColor', 'heroThreeUiPerspective',
    'heroThreeUiShowParticles', 'heroThreeUiShowFloatingBadges', 'heroThreeUiShowExperienceHubDemo',
    'heroThreeUiShowSimulateVoucher', 'heroThreeUiEnableTiltDefault',
    'heroShowExperienceHubDemo', 'heroShowExploreLiveDemo', 'heroShowFloatingQuickNav',
    'heroEyebrowText', 'heroTitleText', 'heroSubtitleText', 'heroCtaPrimaryText', 'heroCtaDemoText', 'heroNavActionText',
    'heroMetric1Value', 'heroMetric1Label', 'heroMetric2Value', 'heroMetric2Label', 'heroMetric3Value', 'heroMetric3Label',
    'maintenanceEnabled', 'maintenanceEndTime', 'maintenanceReason', 'maintenanceUpdates',
    'soundEnabled', 'soundScheme', 'soundSuccess', 'soundError', 'soundWarning', 'soundDelete', 'soundClick', 'soundNavigation',
    'features'
  ].forEach((k) => copyIfDefined(k));

  copyIfDefined('notificationDuration', (v) => Number(v) || 5000);
  copyIfDefined('reportsColumnsPerRow', (v) => Number(v) || 4);
  copyIfDefined('alterColumnsPerRow', (v) => Number(v) || 3);
  copyIfDefined('skeletonRows', (v) => Number(v) || 5);
  copyIfDefined('soundVolume', (v) => (typeof v === 'number' ? v : Number(v ?? 0.5)));

  copyIfDefined('colourSystemMode', (v) => (v === 'tallyflow_enterprise' ? 'tallyflow_enterprise' : 'current'));
  if (raw.heroDesignStyle !== undefined) {
    out.heroDesignStyle = normalizeHeroStyle(raw.heroDesignStyle) || 'monochrome-parallax';
  }
  if (raw.uiStyle) {
    out.uiStyle = raw.uiStyle;
    out.systemUiStyle = raw.uiStyle;
  }
  if (raw.menuBarStyle) {
    out.menuBarStyle = raw.menuBarStyle;
    out.systemMenuBarStyle = raw.menuBarStyle;
  }
  if (raw.dashboardDesign) {
    out.dashboardDesign = raw.dashboardDesign;
    out.globalDashboardDesign = raw.dashboardDesign;
  }

  return out;
};

const SettingsContext = createContext<SettingsContextType>(defaultSettings);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const { user, company, loading: authLoading, isAdmin, isFounder } = useAuth();
  const prevManifestBlobUrlRef = React.useRef<string | null>(null);
  const systemConfigCacheRef = React.useRef<Record<string, any>>((() => {
    try {
      const persisted = localStorage.getItem('swr_system_config');
      return persisted ? JSON.parse(persisted) : {};
    } catch {
      return {};
    }
  })());
  const appIdentityDocCacheRef = React.useRef<Partial<AppBrandingConfig>>({});
  const [settings, setSettings] = useState<SettingsContextType>(() => {
    try {
      const explicitAppVersion = localStorage.getItem('tallyflow_active_version') || localStorage.getItem('swr_app_version');
      const systemPersisted = localStorage.getItem('swr_system_config');
      const cachedSystem = systemPersisted ? JSON.parse(systemPersisted) : {};
      const appIdentityPersisted = localStorage.getItem(APP_IDENTITY_STORAGE_KEY);
      const cachedAppIdentity = appIdentityPersisted ? JSON.parse(appIdentityPersisted) : {};
      const resolvedIdentity = resolveAppBranding(cachedAppIdentity, cachedSystem);

      let cachedFeatures = defaultSettings.appFeatures;
      try {
        const fRaw = localStorage.getItem('swr_system_features');
        if (fRaw) cachedFeatures = JSON.parse(fRaw);
      } catch {}

      let cachedPlans = defaultSettings.subscriptionPlans;
      try {
        const pRaw = localStorage.getItem('swr_subscription_plans');
        if (pRaw) cachedPlans = JSON.parse(pRaw);
      } catch {}

      // Normalize legacy hero styles to 'monochrome-parallax'
      if (cachedSystem.heroDesignStyle === 'three-matrix' || cachedSystem.heroDesignStyle === 'three-interactive') {
        cachedSystem.heroDesignStyle = 'monochrome-parallax';
      }

      let resolvedAppVersion = explicitAppVersion || cachedSystem.appVersion || defaultSettings.appVersion;
      // Never allow an older cached string to downgrade the application below the compiled LATEST_VERSION
      if (compareSemVer(LATEST_VERSION, resolvedAppVersion) > 0) {
        resolvedAppVersion = LATEST_VERSION;
        try {
          localStorage.setItem('tallyflow_active_version', LATEST_VERSION);
          localStorage.setItem('swr_app_version', LATEST_VERSION);
        } catch (e) {}
      }

      // Prefer the active cached auth profile's companyId so we never hydrate a stale company's theme/UI preset
      let targetCompanyKey: string | undefined;
      try {
        const isDemo = localStorage.getItem('erp_is_demo_mode') === 'true';
        if (isDemo) {
          targetCompanyKey = 'swr_settings_demo_company_id';
        } else {
          const authProfileRaw = localStorage.getItem('cached_auth_profile');
          const authProfile = authProfileRaw ? JSON.parse(authProfileRaw) : null;
          if (authProfile?.companyId) {
            targetCompanyKey = `swr_settings_${authProfile.companyId}`;
          }
        }
      } catch {}

      const companyKey = (targetCompanyKey && localStorage.getItem(targetCompanyKey))
        ? targetCompanyKey
        : undefined;

      const normalizedSystem = normalizeSystemConfig(cachedSystem);

      if (companyKey) {
        const cachedCompany = localStorage.getItem(companyKey);
        if (cachedCompany) {
          const cachedData = sanitizeCompanySettingsPayload(JSON.parse(cachedCompany));
          return {
            ...defaultSettings,
            ...cachedData,
            ...normalizedSystem,
            systemConfig: cachedSystem,
            appIdentity: resolvedIdentity,
            systemLogo: resolvedIdentity.appLogoUrl,
            systemFavicon: resolvedIdentity.faviconUrl,
            systemLogoBgColor: resolvedIdentity.appLogoBgColor,
            developerContactText: resolvedIdentity.softwareFooterText,
            developerContactAlignment: resolvedIdentity.softwareFooterAlignment,
            appVersion: resolvedAppVersion,
            loading: false,
            updateSettings: defaultSettings.updateSettings,
            updateSystemSettings: defaultSettings.updateSystemSettings,
            updateAppIdentity: defaultSettings.updateAppIdentity,
            updateFeaturesSettings: defaultSettings.updateFeaturesSettings,
            appFeatures: cachedFeatures,
            subscriptionPlans: cachedPlans
          };
        }
      }

      if (systemPersisted || appIdentityPersisted) {
        return {
          ...defaultSettings,
          ...normalizedSystem,
          systemConfig: cachedSystem,
          appIdentity: resolvedIdentity,
          systemLogo: resolvedIdentity.appLogoUrl,
          systemFavicon: resolvedIdentity.faviconUrl,
          systemLogoBgColor: resolvedIdentity.appLogoBgColor,
          developerContactText: resolvedIdentity.softwareFooterText,
          developerContactAlignment: resolvedIdentity.softwareFooterAlignment,
          appVersion: resolvedAppVersion,
          appFeatures: cachedFeatures,
          subscriptionPlans: cachedPlans,
          loading: false
        };
      }
    } catch (e) {}
    return defaultSettings;
  });
  const [userSettings, setUserSettings] = useState<any>(() => {
    try {
      const isDemo = localStorage.getItem('erp_is_demo_mode') === 'true';
      if (isDemo) {
        const raw = localStorage.getItem('swr_usersettings_demo_user_uid');
        return raw ? JSON.parse(raw) : {};
      }
      const profRaw = localStorage.getItem('cached_auth_profile');
      const prof = profRaw ? JSON.parse(profRaw) : null;
      if (prof?.uid) {
        const raw = localStorage.getItem(`swr_usersettings_${prof.uid}`);
        return raw ? JSON.parse(raw) : {};
      }
    } catch {}
    return {};
  });

  // Synchronize soundService state dynamically with audio preferences
  useEffect(() => {
    const soundEnabled = userSettings.soundEnabled !== undefined ? userSettings.soundEnabled : (settings.soundEnabled ?? true);
    const soundVolume = userSettings.soundVolume !== undefined ? userSettings.soundVolume : (settings.soundVolume ?? 0.5);
    const soundScheme = userSettings.soundScheme || settings.soundScheme || 'system';
    const customSounds = {
      success: userSettings.soundSuccess || settings.soundSuccess || '',
      error: userSettings.soundError || settings.soundError || '',
      warning: userSettings.soundWarning || settings.soundWarning || '',
      delete: userSettings.soundDelete || settings.soundDelete || '',
      click: userSettings.soundClick || settings.soundClick || '',
      navigation: userSettings.soundNavigation || settings.soundNavigation || '',
    };
    soundService.setSettings(soundEnabled, soundVolume, soundScheme, customSounds);
  }, [
    userSettings.soundEnabled, settings.soundEnabled,
    userSettings.soundVolume, settings.soundVolume,
    userSettings.soundScheme, settings.soundScheme,
    userSettings.soundSuccess, settings.soundSuccess,
    userSettings.soundError, settings.soundError,
    userSettings.soundWarning, settings.soundWarning,
    userSettings.soundDelete, settings.soundDelete,
    userSettings.soundClick, settings.soundClick,
    userSettings.soundNavigation, settings.soundNavigation
  ]);

  useEffect(() => {
    if (authLoading) return;

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      try {
        const persisted = localStorage.getItem(`swr_usersettings_${user?.uid || 'demo_user_uid'}`);
        if (persisted) {
          setUserSettings(JSON.parse(persisted));
        } else {
          setUserSettings({});
        }
      } catch (e) {
        setUserSettings({});
      }
      return;
    }

    if (!user?.uid) {
      setUserSettings({});
      return;
    }

    // Hydrate cached user settings immediately while snapshot attaches
    try {
      const persistedUser = localStorage.getItem(`swr_usersettings_${user.uid}`);
      if (persistedUser) {
        setUserSettings(JSON.parse(persistedUser));
      }
    } catch {}

    const userRef = doc(db, 'users', user.uid);
    const unsubscribeUser = onSnapshot(userRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const nextUserSettings = data.settings || {};
        setUserSettings(nextUserSettings);
        try {
          localStorage.setItem(`swr_usersettings_${user.uid}`, JSON.stringify(nextUserSettings));
        } catch {}
      }
    }, (error) => {
      console.error("User settings snapshot error:", error);
    });

    return () => unsubscribeUser();
  }, [user?.uid, authLoading]);

  // Global system config, app identity, plans & features (mount-once with proper listener cleanup & 30m TTL cache)
  useEffect(() => {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return;
    }

    const SYSTEM_CACHE_TTL_MS = 30 * 60 * 1000;
    const isOfflineOrCooldown = () => {
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
        const cooldownUntil = Number(localStorage.getItem('erp_quota_cooldown_until') || '0');
        return Number.isFinite(cooldownUntil) && cooldownUntil > Date.now();
      } catch {
        return false;
      }
    };

    let unsubSystem: (() => void) | null = null;
    let unsubAppIdentity: (() => void) | null = null;
    let cancelled = false;

    const fetchSystemConfig = () => {
      try {
        const persisted = localStorage.getItem('swr_system_config');
        const persistedAppIdentity = localStorage.getItem(APP_IDENTITY_STORAGE_KEY);
        const cachedSystem = persisted ? JSON.parse(persisted) : {};
        const cachedIdentity = persistedAppIdentity ? JSON.parse(persistedAppIdentity) : {};
        systemConfigCacheRef.current = cachedSystem;
        appIdentityDocCacheRef.current = cachedIdentity;

        if (persisted || persistedAppIdentity) {
          const normalizedCachedSystem = normalizeSystemConfig(cachedSystem);
          const resolvedIdentity = resolveAppBranding(cachedIdentity, cachedSystem);
          setSettings(prev => ({
            ...prev,
            ...normalizedCachedSystem,
            systemConfig: cachedSystem,
            appIdentity: resolvedIdentity,
            systemLogo: resolvedIdentity.appLogoUrl,
            systemFavicon: resolvedIdentity.faviconUrl,
            systemLogoBgColor: resolvedIdentity.appLogoBgColor,
            developerContactText: resolvedIdentity.softwareFooterText,
            developerContactAlignment: resolvedIdentity.softwareFooterAlignment,
            heroDesignStyle: normalizedCachedSystem.heroDesignStyle || prev.heroDesignStyle || 'monochrome-parallax'
          }));
        }
      } catch (e) {}

      if (isOfflineOrCooldown()) return;

      try {
        const appIdentityRef = doc(db, 'system', 'app_identity');
        unsubAppIdentity = onSnapshot(appIdentityRef, (snap) => {
          if (cancelled || !snap.exists()) return;
          const identityData = snap.data() as Partial<AppBrandingConfig>;
          appIdentityDocCacheRef.current = identityData;
          try {
            localStorage.setItem(APP_IDENTITY_STORAGE_KEY, JSON.stringify(identityData));
          } catch (e) {}
          const resolvedIdentity = resolveAppBranding(identityData, systemConfigCacheRef.current);
          setSettings(prev => ({
            ...prev,
            appIdentity: resolvedIdentity,
            systemLogo: resolvedIdentity.appLogoUrl,
            systemFavicon: resolvedIdentity.faviconUrl,
            systemLogoBgColor: resolvedIdentity.appLogoBgColor,
            developerContactText: resolvedIdentity.softwareFooterText,
            developerContactAlignment: resolvedIdentity.softwareFooterAlignment,
          }));
        }, (error) => {
          if (!error.message?.includes('Quota exceeded') && !error.message?.includes('offline') && !error.message?.includes('backend')) {
            console.warn("App identity fetch notice:", error);
          }
        });
      } catch (error) {}

      try {
        const systemRef = doc(db, 'system', 'config');
        unsubSystem = onSnapshot(systemRef, (snap) => {
          if (cancelled || !snap.exists()) return;
          const data = snap.data();
          systemConfigCacheRef.current = data;
          const resolvedIdentity = resolveAppBranding(appIdentityDocCacheRef.current, data);
          const incomingVer = data.appVersion;
          const effectiveVer = incomingVer && compareSemVer(incomingVer, LATEST_VERSION) > 0 ? incomingVer : LATEST_VERSION;
          try {
            localStorage.setItem('swr_system_config', JSON.stringify(data));
            localStorage.setItem('swr_app_version', effectiveVer);
            localStorage.setItem('tallyflow_active_version', effectiveVer);
          } catch (e) {}
          const normalizedData = normalizeSystemConfig(data);
          setSettings(prev => ({
            ...prev,
            ...normalizedData,
            systemConfig: data,
            appIdentity: resolvedIdentity,
            developerContactText: resolvedIdentity.softwareFooterText,
            developerContactAlignment: resolvedIdentity.softwareFooterAlignment,
            appVersion: effectiveVer,
            systemLogo: resolvedIdentity.appLogoUrl,
            systemLogoBgColor: resolvedIdentity.appLogoBgColor,
            logoBgColor: data.logoBgColor || resolvedIdentity.appLogoBgColor,
            systemFavicon: resolvedIdentity.faviconUrl,
            systemUiStyle: data.uiStyle || undefined,
            systemMenuBarStyle: data.menuBarStyle || undefined,
            globalDashboardDesign: data.dashboardDesign || undefined,
            heroDesignStyle: normalizedData.heroDesignStyle || prev.heroDesignStyle || 'monochrome-parallax',
          }));
        }, (error) => {
          if (!error.message?.includes('Quota exceeded') && !error.message?.includes('offline') && !error.message?.includes('backend')) {
            console.warn("System settings fetch notice:", error);
          }
        });
      } catch (error) {}
    };

    // Fetch subscription plans - Cache-first with 30-min TTL & offline/cooldown short-circuit
    const fetchPlans = async () => {
      let hasCachedPlans = false;
      try {
        const cachedRaw = localStorage.getItem('swr_subscription_plans');
        const cachedTs = Number(localStorage.getItem('swr_subscription_plans_ts') || '0');
        if (cachedRaw) {
          const parsedPlans = JSON.parse(cachedRaw);
          if (Array.isArray(parsedPlans)) {
            hasCachedPlans = true;
            setSettings(prev => ({ ...prev, subscriptionPlans: parsedPlans }));
            if (Date.now() - cachedTs < SYSTEM_CACHE_TTL_MS) {
              return;
            }
          }
        }
      } catch {}

      if (isOfflineOrCooldown() && hasCachedPlans) return;
      if (isOfflineOrCooldown()) return;

      try {
        const plansRef = collection(db, 'subscription_plans');
        const snap = await getDocs(plansRef);
        if (cancelled) return;
        const plans = snap.docs.map(d => ({ id: d.id, ...d.data() } as SubscriptionPlan));
        try {
          localStorage.setItem('swr_subscription_plans', JSON.stringify(plans));
          localStorage.setItem('swr_subscription_plans_ts', String(Date.now()));
        } catch {}
        setSettings(prev => ({ ...prev, subscriptionPlans: plans }));
      } catch (error: any) {
        if (!error.message?.includes('Quota exceeded') && !error.message?.includes('offline') && !error.message?.includes('backend')) {
          console.warn("Subscription plans fetch notice:", error);
        }
      }
    };

    // Fetch app features config - Cache-first with 30-min TTL & offline/cooldown short-circuit
    const fetchFeatures = async () => {
      let hasCachedFeatures = false;
      try {
        const cachedRaw = localStorage.getItem('swr_system_features');
        const cachedTs = Number(localStorage.getItem('swr_system_features_ts') || '0');
        if (cachedRaw) {
          const parsedFeatures = JSON.parse(cachedRaw);
          if (parsedFeatures) {
            hasCachedFeatures = true;
            setSettings(prev => ({ ...prev, appFeatures: parsedFeatures }));
            if (Date.now() - cachedTs < SYSTEM_CACHE_TTL_MS) {
              return;
            }
          }
        }
      } catch {}

      if (isOfflineOrCooldown()) return;

      try {
        const featuresRef = doc(db, 'system', 'features');
        const snap = await getDoc(featuresRef);
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data();
          const cats = data.categories || APP_FEATURES;
          try {
            localStorage.setItem('swr_system_features', JSON.stringify(cats));
            localStorage.setItem('swr_system_features_ts', String(Date.now()));
          } catch {}
          setSettings(prev => ({ ...prev, appFeatures: cats }));
        } else if (!hasCachedFeatures) {
          setSettings(prev => ({ ...prev, appFeatures: APP_FEATURES }));
        }
      } catch (error: any) {
        if (!error.message?.includes('Quota exceeded') && !error.message?.includes('offline') && !error.message?.includes('backend') && !error.message?.includes('Failed to get document')) {
          console.warn("Features configuration fetch notice:", error);
        }
        if (!hasCachedFeatures) {
          setSettings(prev => ({ ...prev, appFeatures: APP_FEATURES }));
        }
      }
    };

    fetchSystemConfig();
    fetchPlans();
    fetchFeatures();

    return () => {
      cancelled = true;
      if (unsubSystem) unsubSystem();
      if (unsubAppIdentity) unsubAppIdentity();
    };
  }, []);

  useEffect(() => {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      const companyId = user?.companyId || 'demo_company_id';
      let companySettings: Record<string, any> = { ...defaultSettings };
      try {
        const persisted = localStorage.getItem(`swr_settings_${companyId}`);
        if (persisted) {
          companySettings = { ...companySettings, ...sanitizeCompanySettingsPayload(JSON.parse(persisted)) };
        }
      } catch (e) {}
      let demoIdentity = DEFAULT_APP_BRANDING;
      try {
        const persistedIdentity = localStorage.getItem(APP_IDENTITY_STORAGE_KEY);
        if (persistedIdentity) {
          demoIdentity = resolveAppBranding(JSON.parse(persistedIdentity));
        }
      } catch (e) {}

      setSettings(prev => ({
        ...prev,
        ...companySettings,
        appIdentity: demoIdentity,
        systemLogo: demoIdentity.appLogoUrl,
        systemFavicon: demoIdentity.faviconUrl,
        systemLogoBgColor: demoIdentity.appLogoBgColor,
        developerContactText: demoIdentity.softwareFooterText,
        developerContactAlignment: demoIdentity.softwareFooterAlignment,
        appFeatures: APP_FEATURES,
        subscriptionPlans: [],
        loading: false,
        updateSettings: prev.updateSettings,
        updateSystemSettings: prev.updateSystemSettings,
        updateAppIdentity: prev.updateAppIdentity,
        updateFeaturesSettings: prev.updateFeaturesSettings,
      }));
      return;
    }

    if (authLoading) return;

    if (!user?.companyId) {
      // Keep system settings but reset company settings
      setSettings(prev => ({ 
        ...defaultSettings, 
        systemUiStyle: prev.systemUiStyle,
        systemMenuBarStyle: prev.systemMenuBarStyle,
        alterPageUiStyle: prev.alterPageUiStyle,
        reportsPageUiStyle: prev.reportsPageUiStyle,
        groupPageUiStyle: prev.groupPageUiStyle,
        searchPageUiStyle: prev.searchPageUiStyle,
        itemPageUiStyle: prev.itemPageUiStyle,
        accountsPageUiStyle: prev.accountsPageUiStyle,
        daybookPageUiStyle: prev.daybookPageUiStyle,
        balanceSheetPageUiStyle: prev.balanceSheetPageUiStyle,
        profitAndLossPageUiStyle: prev.profitAndLossPageUiStyle,
        stockSummaryPageUiStyle: prev.stockSummaryPageUiStyle,
        ratioAnalysisPageUiStyle: prev.ratioAnalysisPageUiStyle,
        productionOrdersPageUiStyle: prev.productionOrdersPageUiStyle,
        productionMachinesPageUiStyle: prev.productionMachinesPageUiStyle,
        productionReportsPageUiStyle: prev.productionReportsPageUiStyle,
        taxManagementPageUiStyle: prev.taxManagementPageUiStyle,
        crmPageUiStyle: prev.crmPageUiStyle,
        supplyChainPageUiStyle: prev.supplyChainPageUiStyle,
        inventoryAdvancedPageUiStyle: prev.inventoryAdvancedPageUiStyle,
        dataCenterPageUiStyle: prev.dataCenterPageUiStyle,
        aiInsightsPageUiStyle: prev.aiInsightsPageUiStyle,
        payrollPageUiStyle: prev.payrollPageUiStyle,
        settingsPageUiStyle: prev.settingsPageUiStyle,
        notesPageUiStyle: prev.notesPageUiStyle,
        companiesPageUiStyle: prev.companiesPageUiStyle,
        usersPageUiStyle: prev.usersPageUiStyle,
        subscriptionPageUiStyle: prev.subscriptionPageUiStyle,
        businessIntelligencePageUiStyle: prev.businessIntelligencePageUiStyle,
        notificationPageUiStyle: prev.notificationPageUiStyle,
        userProfilePageUiStyle: prev.userProfilePageUiStyle,
        inventoryOverviewPageUiStyle: prev.inventoryOverviewPageUiStyle,
        reportsColumnsPerRow: prev.reportsColumnsPerRow,
        alterColumnsPerRow: prev.alterColumnsPerRow,
        enableUserSortViewPref: prev.enableUserSortViewPref,
        sidebarBgColor: prev.sidebarBgColor,
        sidebarTextColor: prev.sidebarTextColor,
        globalDashboardDesign: prev.globalDashboardDesign,
        landingPageEnabled: prev.landingPageEnabled,
        heroDesignStyle: prev.heroDesignStyle || 'monochrome-parallax',
        heroThreeUiTheme: prev.heroThreeUiTheme,
        heroThreeUiGlowColor: prev.heroThreeUiGlowColor,
        heroThreeUiPerspective: prev.heroThreeUiPerspective,
        heroThreeUiShowParticles: prev.heroThreeUiShowParticles,
        heroThreeUiShowFloatingBadges: prev.heroThreeUiShowFloatingBadges,
        heroThreeUiShowExperienceHubDemo: prev.heroThreeUiShowExperienceHubDemo,
        heroThreeUiShowSimulateVoucher: prev.heroThreeUiShowSimulateVoucher,
        heroThreeUiEnableTiltDefault: prev.heroThreeUiEnableTiltDefault,
        heroShowExperienceHubDemo: prev.heroShowExperienceHubDemo,
        heroShowExploreLiveDemo: prev.heroShowExploreLiveDemo,
        heroShowFloatingQuickNav: prev.heroShowFloatingQuickNav,
        heroEyebrowText: prev.heroEyebrowText,
        heroTitleText: prev.heroTitleText,
        heroSubtitleText: prev.heroSubtitleText,
        heroCtaPrimaryText: prev.heroCtaPrimaryText,
        heroCtaDemoText: prev.heroCtaDemoText,
        heroNavActionText: prev.heroNavActionText,
        heroMetric1Value: prev.heroMetric1Value,
        heroMetric1Label: prev.heroMetric1Label,
        heroMetric2Value: prev.heroMetric2Value,
        heroMetric2Label: prev.heroMetric2Label,
        heroMetric3Value: prev.heroMetric3Value,
        heroMetric3Label: prev.heroMetric3Label,
        maintenanceEnabled: prev.maintenanceEnabled,
        maintenanceEndTime: prev.maintenanceEndTime,
        maintenanceReason: prev.maintenanceReason,
        maintenanceUpdates: prev.maintenanceUpdates,
        systemLogo: prev.systemLogo,
        systemLogoBgColor: prev.systemLogoBgColor,
        logoBgColor: prev.logoBgColor,
        systemFavicon: prev.systemFavicon,
        appIdentity: prev.appIdentity,
        developerContactText: prev.developerContactText,
        developerContactAlignment: prev.developerContactAlignment,
        glassBackground: prev.glassBackground,
        statusOnlineText: prev.statusOnlineText,
        statusOfflineText: prev.statusOfflineText,
        statusErrorText: prev.statusErrorText,
        appVersion: prev.appVersion,
        loading: false,
        updateSettings: prev.updateSettings,
        updateSystemSettings: prev.updateSystemSettings,
        updateAppIdentity: prev.updateAppIdentity,
        updateFeaturesSettings: prev.updateFeaturesSettings,
        appFeatures: prev.appFeatures,
        subscriptionPlans: prev.subscriptionPlans
      }));
      return;
    }

    const ref = doc(db, 'settings', user.companyId);

    // Try to load cached settings for this company first to avoid layout flashing,
    // or reset tenant-specific settings to defaults when switching to an uncached company.
    const preserveGlobalSystemFields = (prev: SettingsContextType) => ({
      colourSystemMode: prev.colourSystemMode,
      englishFont: prev.englishFont,
      banglaFont: prev.banglaFont,
      systemConfig: systemConfigCacheRef.current,
      systemUiStyle: prev.systemUiStyle,
      systemMenuBarStyle: prev.systemMenuBarStyle,
      alterPageUiStyle: prev.alterPageUiStyle,
      reportsPageUiStyle: prev.reportsPageUiStyle,
      groupPageUiStyle: prev.groupPageUiStyle,
      searchPageUiStyle: prev.searchPageUiStyle,
      itemPageUiStyle: prev.itemPageUiStyle,
      accountsPageUiStyle: prev.accountsPageUiStyle,
      daybookPageUiStyle: prev.daybookPageUiStyle,
      balanceSheetPageUiStyle: prev.balanceSheetPageUiStyle,
      profitAndLossPageUiStyle: prev.profitAndLossPageUiStyle,
      stockSummaryPageUiStyle: prev.stockSummaryPageUiStyle,
      ratioAnalysisPageUiStyle: prev.ratioAnalysisPageUiStyle,
      productionOrdersPageUiStyle: prev.productionOrdersPageUiStyle,
      productionMachinesPageUiStyle: prev.productionMachinesPageUiStyle,
      productionReportsPageUiStyle: prev.productionReportsPageUiStyle,
      taxManagementPageUiStyle: prev.taxManagementPageUiStyle,
      crmPageUiStyle: prev.crmPageUiStyle,
      supplyChainPageUiStyle: prev.supplyChainPageUiStyle,
      inventoryAdvancedPageUiStyle: prev.inventoryAdvancedPageUiStyle,
      dataCenterPageUiStyle: prev.dataCenterPageUiStyle,
      aiInsightsPageUiStyle: prev.aiInsightsPageUiStyle,
      payrollPageUiStyle: prev.payrollPageUiStyle,
      settingsPageUiStyle: prev.settingsPageUiStyle,
      notesPageUiStyle: prev.notesPageUiStyle,
      companiesPageUiStyle: prev.companiesPageUiStyle,
      usersPageUiStyle: prev.usersPageUiStyle,
      subscriptionPageUiStyle: prev.subscriptionPageUiStyle,
      businessIntelligencePageUiStyle: prev.businessIntelligencePageUiStyle,
      notificationPageUiStyle: prev.notificationPageUiStyle,
      userProfilePageUiStyle: prev.userProfilePageUiStyle,
      inventoryOverviewPageUiStyle: prev.inventoryOverviewPageUiStyle,
      reportsColumnsPerRow: prev.reportsColumnsPerRow,
      alterColumnsPerRow: prev.alterColumnsPerRow,
      enableUserSortViewPref: prev.enableUserSortViewPref,
      sidebarBgColor: prev.sidebarBgColor,
      sidebarTextColor: prev.sidebarTextColor,
      globalDashboardDesign: prev.globalDashboardDesign,
      landingPageEnabled: prev.landingPageEnabled,
      heroDesignStyle: prev.heroDesignStyle || 'monochrome-parallax',
      heroThreeUiTheme: prev.heroThreeUiTheme,
      heroThreeUiGlowColor: prev.heroThreeUiGlowColor,
      heroThreeUiPerspective: prev.heroThreeUiPerspective,
      heroThreeUiShowParticles: prev.heroThreeUiShowParticles,
      heroThreeUiShowFloatingBadges: prev.heroThreeUiShowFloatingBadges,
      heroThreeUiShowExperienceHubDemo: prev.heroThreeUiShowExperienceHubDemo,
      heroThreeUiShowSimulateVoucher: prev.heroThreeUiShowSimulateVoucher,
      heroThreeUiEnableTiltDefault: prev.heroThreeUiEnableTiltDefault,
      heroShowExperienceHubDemo: prev.heroShowExperienceHubDemo,
      heroShowExploreLiveDemo: prev.heroShowExploreLiveDemo,
      heroShowFloatingQuickNav: prev.heroShowFloatingQuickNav,
      heroEyebrowText: prev.heroEyebrowText,
      heroTitleText: prev.heroTitleText,
      heroSubtitleText: prev.heroSubtitleText,
      heroCtaPrimaryText: prev.heroCtaPrimaryText,
      heroCtaDemoText: prev.heroCtaDemoText,
      heroNavActionText: prev.heroNavActionText,
      heroMetric1Value: prev.heroMetric1Value,
      heroMetric1Label: prev.heroMetric1Label,
      heroMetric2Value: prev.heroMetric2Value,
      heroMetric2Label: prev.heroMetric2Label,
      heroMetric3Value: prev.heroMetric3Value,
      heroMetric3Label: prev.heroMetric3Label,
      maintenanceEnabled: prev.maintenanceEnabled,
      maintenanceEndTime: prev.maintenanceEndTime,
      maintenanceReason: prev.maintenanceReason,
      maintenanceUpdates: prev.maintenanceUpdates,
      appIdentity: prev.appIdentity,
      systemLogo: prev.systemLogo,
      systemLogoBgColor: prev.systemLogoBgColor,
      systemFavicon: prev.systemFavicon,
      developerContactText: prev.developerContactText,
      developerContactAlignment: prev.developerContactAlignment,
      appVersion: prev.appVersion,
      updateSettings: prev.updateSettings,
      updateSystemSettings: prev.updateSystemSettings,
      updateAppIdentity: prev.updateAppIdentity,
      updateFeaturesSettings: prev.updateFeaturesSettings,
      appFeatures: prev.appFeatures,
      subscriptionPlans: prev.subscriptionPlans,
    });

    try {
      const persisted = localStorage.getItem(`swr_settings_${user.companyId}`);
      const sysOverlay = normalizeSystemConfig(systemConfigCacheRef.current);
      if (persisted) {
        const cachedData = sanitizeCompanySettingsPayload(JSON.parse(persisted));
        setSettings(prev => ({
          ...defaultSettings,
          ...cachedData,
          ...preserveGlobalSystemFields(prev),
          ...sysOverlay,
          loading: false,
        }));
      } else {
        setSettings(prev => ({
          ...defaultSettings,
          ...preserveGlobalSystemFields(prev),
          ...sysOverlay,
          loading: true,
        }));
      }
    } catch (e) {
      const sysOverlay = normalizeSystemConfig(systemConfigCacheRef.current);
      setSettings(prev => ({
        ...defaultSettings,
        ...preserveGlobalSystemFields(prev),
        ...sysOverlay,
        loading: true,
      }));
    }

    const unsubscribe = onSnapshot(ref, (snap) => {
      if (snap.exists()) {
        const rawSnapData = snap.data();
        // If company document contained legacy appVersion, clean it up (only for authorized admins/founders)
        if (rawSnapData.appVersion !== undefined) {
          delete rawSnapData.appVersion;
          if (isAdmin || isFounder) {
            try {
              const cooldownUntil = Number(localStorage.getItem('erp_quota_cooldown_until') || '0');
              if (navigator.onLine !== false && !(Number.isFinite(cooldownUntil) && cooldownUntil > Date.now())) {
                updateDoc(ref, { appVersion: deleteField() }).catch(() => {});
              }
            } catch (e) {}
          }
        }
        const snapData = sanitizeCompanySettingsPayload(rawSnapData);
        try {
          localStorage.setItem(`swr_settings_${user.companyId}`, JSON.stringify(snapData));
        } catch (e) {}
        const sysOverlay = normalizeSystemConfig(systemConfigCacheRef.current);
        setSettings(prev => ({ 
          ...prev, 
          ...snapData,
          ...sysOverlay,
          systemConfig: systemConfigCacheRef.current,
          appIdentity: prev.appIdentity,
          systemLogo: prev.systemLogo,
          systemLogoBgColor: prev.systemLogoBgColor,
          systemFavicon: prev.systemFavicon,
          developerContactText: prev.developerContactText,
          developerContactAlignment: prev.developerContactAlignment,
          appVersion: prev.appVersion, // strictly keep the system appVersion
          loading: false,
          updateSettings: prev.updateSettings,
          updateSystemSettings: prev.updateSystemSettings,
          updateAppIdentity: prev.updateAppIdentity,
          updateFeaturesSettings: prev.updateFeaturesSettings,
          appFeatures: prev.appFeatures,
          subscriptionPlans: prev.subscriptionPlans
        }));
      } else {
        // If no settings exist for this company, use defaults (but keep system settings)
        setSettings(prev => ({ 
          ...defaultSettings, 
          colourSystemMode: prev.colourSystemMode,
          englishFont: prev.englishFont,
          banglaFont: prev.banglaFont,
          systemConfig: prev.systemConfig,
          systemUiStyle: prev.systemUiStyle,
          systemMenuBarStyle: prev.systemMenuBarStyle,
          alterPageUiStyle: prev.alterPageUiStyle,
          reportsPageUiStyle: prev.reportsPageUiStyle,
          groupPageUiStyle: prev.groupPageUiStyle,
          searchPageUiStyle: prev.searchPageUiStyle,
          itemPageUiStyle: prev.itemPageUiStyle,
          accountsPageUiStyle: prev.accountsPageUiStyle,
          daybookPageUiStyle: prev.daybookPageUiStyle,
          balanceSheetPageUiStyle: prev.balanceSheetPageUiStyle,
          profitAndLossPageUiStyle: prev.profitAndLossPageUiStyle,
          stockSummaryPageUiStyle: prev.stockSummaryPageUiStyle,
          ratioAnalysisPageUiStyle: prev.ratioAnalysisPageUiStyle,
          productionOrdersPageUiStyle: prev.productionOrdersPageUiStyle,
          productionMachinesPageUiStyle: prev.productionMachinesPageUiStyle,
          productionReportsPageUiStyle: prev.productionReportsPageUiStyle,
          taxManagementPageUiStyle: prev.taxManagementPageUiStyle,
          crmPageUiStyle: prev.crmPageUiStyle,
          supplyChainPageUiStyle: prev.supplyChainPageUiStyle,
          inventoryAdvancedPageUiStyle: prev.inventoryAdvancedPageUiStyle,
          dataCenterPageUiStyle: prev.dataCenterPageUiStyle,
          aiInsightsPageUiStyle: prev.aiInsightsPageUiStyle,
          payrollPageUiStyle: prev.payrollPageUiStyle,
          settingsPageUiStyle: prev.settingsPageUiStyle,
          notesPageUiStyle: prev.notesPageUiStyle,
          companiesPageUiStyle: prev.companiesPageUiStyle,
          usersPageUiStyle: prev.usersPageUiStyle,
          subscriptionPageUiStyle: prev.subscriptionPageUiStyle,
          businessIntelligencePageUiStyle: prev.businessIntelligencePageUiStyle,
          notificationPageUiStyle: prev.notificationPageUiStyle,
          userProfilePageUiStyle: prev.userProfilePageUiStyle,
          inventoryOverviewPageUiStyle: prev.inventoryOverviewPageUiStyle,
          reportsColumnsPerRow: prev.reportsColumnsPerRow,
          alterColumnsPerRow: prev.alterColumnsPerRow,
          enableUserSortViewPref: prev.enableUserSortViewPref,
          sidebarBgColor: prev.sidebarBgColor,
          sidebarTextColor: prev.sidebarTextColor,
          globalDashboardDesign: prev.globalDashboardDesign,
          landingPageEnabled: prev.landingPageEnabled,
          heroDesignStyle: prev.heroDesignStyle || 'monochrome-parallax',
          heroThreeUiTheme: prev.heroThreeUiTheme,
          heroThreeUiGlowColor: prev.heroThreeUiGlowColor,
          heroThreeUiPerspective: prev.heroThreeUiPerspective,
          heroThreeUiShowParticles: prev.heroThreeUiShowParticles,
          heroThreeUiShowFloatingBadges: prev.heroThreeUiShowFloatingBadges,
          heroThreeUiShowExperienceHubDemo: prev.heroThreeUiShowExperienceHubDemo,
          heroThreeUiShowSimulateVoucher: prev.heroThreeUiShowSimulateVoucher,
          heroThreeUiEnableTiltDefault: prev.heroThreeUiEnableTiltDefault,
          heroShowExperienceHubDemo: prev.heroShowExperienceHubDemo,
          heroShowExploreLiveDemo: prev.heroShowExploreLiveDemo,
          heroShowFloatingQuickNav: prev.heroShowFloatingQuickNav,
          heroEyebrowText: prev.heroEyebrowText,
          heroTitleText: prev.heroTitleText,
          heroSubtitleText: prev.heroSubtitleText,
          heroCtaPrimaryText: prev.heroCtaPrimaryText,
          heroCtaDemoText: prev.heroCtaDemoText,
          heroNavActionText: prev.heroNavActionText,
          heroMetric1Value: prev.heroMetric1Value,
          heroMetric1Label: prev.heroMetric1Label,
          heroMetric2Value: prev.heroMetric2Value,
          heroMetric2Label: prev.heroMetric2Label,
          heroMetric3Value: prev.heroMetric3Value,
          heroMetric3Label: prev.heroMetric3Label,
          maintenanceEnabled: prev.maintenanceEnabled,
          maintenanceEndTime: prev.maintenanceEndTime,
          maintenanceReason: prev.maintenanceReason,
          maintenanceUpdates: prev.maintenanceUpdates,
          appIdentity: prev.appIdentity,
          systemLogo: prev.systemLogo,
          systemLogoBgColor: prev.systemLogoBgColor,
          logoBgColor: prev.logoBgColor,
          systemFavicon: prev.systemFavicon,
          developerContactText: prev.developerContactText,
          developerContactAlignment: prev.developerContactAlignment,
          glassBackground: prev.glassBackground,
          statusOnlineText: prev.statusOnlineText,
          statusOfflineText: prev.statusOfflineText,
          statusErrorText: prev.statusErrorText,
          appVersion: prev.appVersion,
          loading: false,
          updateSettings: prev.updateSettings,
          updateSystemSettings: prev.updateSystemSettings,
          updateAppIdentity: prev.updateAppIdentity,
          updateFeaturesSettings: prev.updateFeaturesSettings,
          appFeatures: prev.appFeatures,
          subscriptionPlans: prev.subscriptionPlans
        }));
      }
    }, (error) => {
      console.error("Settings snapshot error:", error);
      setSettings(prev => ({ ...prev, loading: false }));
    });

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [user?.companyId, authLoading, isAdmin, isFounder]);

  // Synchronize browser title, OG metadata, favicon, and PWA Manifest strictly with App Identity (never tenant companyName)
  useEffect(() => {
    const identity = settings.appIdentity || DEFAULT_APP_BRANDING;
    const safeFavicon = sanitizeAssetUrl(identity.faviconUrl || settings.systemFavicon);

    if (identity.appName) {
      document.title = identity.appName;
      const ogTitle = document.querySelector("meta[property='og:title']") as HTMLMetaElement | null;
      if (ogTitle) ogTitle.content = identity.appName;
    }
    if (identity.appTagline) {
      const metaDesc = document.querySelector("meta[name='description']") as HTMLMetaElement | null;
      if (metaDesc) metaDesc.content = identity.appTagline;
      const ogDesc = document.querySelector("meta[property='og:description']") as HTMLMetaElement | null;
      if (ogDesc) ogDesc.content = identity.appTagline;
    }

    if (safeFavicon) {
      let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.getElementsByTagName('head')[0].appendChild(link);
      }
      link.href = safeFavicon;

      let appleIcon = document.querySelector("link[rel='apple-touch-icon']") as HTMLLinkElement;
      if (!appleIcon) {
        appleIcon = document.createElement('link');
        appleIcon.rel = 'apple-touch-icon';
        document.getElementsByTagName('head')[0].appendChild(appleIcon);
      }
      appleIcon.href = safeFavicon;

      // Update Manifest dynamically for 'Add to home screen' support strictly using App Identity
      try {
        const myManifest = {
          "name": identity.appName || DEFAULT_APP_BRANDING.appName,
          "short_name": identity.appShortName || DEFAULT_APP_BRANDING.appShortName,
          "description": identity.appTagline || DEFAULT_APP_BRANDING.appTagline,
          "start_url": window.location.origin,
          "scope": window.location.origin,
          "display": "standalone",
          "theme_color": sanitizeCssColor(identity.brandAccentColor, DEFAULT_APP_BRANDING.brandAccentColor),
          "background_color": "#ffffff",
          "icons": [
            { "src": safeFavicon, "sizes": "192x192", "type": "image/png", "purpose": "any" },
            { "src": safeFavicon, "sizes": "512x512", "type": "image/png", "purpose": "any" },
            { "src": safeFavicon, "sizes": "192x192", "type": "image/png", "purpose": "maskable" },
            { "src": safeFavicon, "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
          ]
        };
        const stringManifest = JSON.stringify(myManifest);
        const blob = new Blob([stringManifest], { type: 'application/json' });
        const manifestURL = URL.createObjectURL(blob);

        if (prevManifestBlobUrlRef.current) {
          URL.revokeObjectURL(prevManifestBlobUrlRef.current);
        }
        prevManifestBlobUrlRef.current = manifestURL;

        const manifestLink = document.querySelector('link[rel="manifest"]') as HTMLLinkElement;
        if (manifestLink) {
          manifestLink.href = manifestURL;
        } else {
          const newManifestLink = document.createElement('link');
          newManifestLink.rel = 'manifest';
          newManifestLink.href = manifestURL;
          document.getElementsByTagName('head')[0].appendChild(newManifestLink);
        }
      } catch (err) {
        console.error('Error updating dynamic manifest:', err);
      }
    }

    return () => {
      if (prevManifestBlobUrlRef.current) {
        URL.revokeObjectURL(prevManifestBlobUrlRef.current);
        prevManifestBlobUrlRef.current = null;
      }
    };
  }, [settings.appIdentity, settings.systemFavicon]);

  const updateSettings = async (newSettings: Partial<SettingsContextType>) => {
    if (!user?.companyId) return;
    
    // Always strip system/app-identity properties so tenant settings never pollute global App Identity
    const {
      updateSettings: _,
      updateSystemSettings: __,
      updateAppIdentity: ___,
      updateFeaturesSettings: ____,
      updateUserSettings: _____,
      ...rawPayload
    } = newSettings as any;
    const dataToSave = sanitizeCompanySettingsPayload(rawPayload);

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      setSettings(prev => {
        const next = { ...prev, ...dataToSave };
        try {
          localStorage.setItem(`swr_settings_${user.companyId}`, JSON.stringify(next));
        } catch (e) {}
        return next;
      });
      return;
    }

    try {
      await erpService.updateSettings(user.companyId, dataToSave);
    } catch (err) {
      console.error('Error updating settings:', err);
    }
  };

  const updateAppIdentity = async (newBranding: Partial<AppBrandingConfig>) => {
    const mergedRaw = {
      ...appIdentityDocCacheRef.current,
      ...settings.appIdentity,
      ...newBranding,
    };
    const sanitizedBranding = resolveAppBranding(mergedRaw, systemConfigCacheRef.current);
    appIdentityDocCacheRef.current = sanitizedBranding;

    try {
      localStorage.setItem(APP_IDENTITY_STORAGE_KEY, JSON.stringify(sanitizedBranding));
    } catch (e) {}

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      setSettings(prev => ({
        ...prev,
        appIdentity: sanitizedBranding,
        systemLogo: sanitizedBranding.appLogoUrl,
        systemFavicon: sanitizedBranding.faviconUrl,
        systemLogoBgColor: sanitizedBranding.appLogoBgColor,
        developerContactText: sanitizedBranding.softwareFooterText,
        developerContactAlignment: sanitizedBranding.softwareFooterAlignment,
      }));
      return;
    }

    await setDoc(doc(db, 'system', 'app_identity'), {
      ...sanitizedBranding,
      updatedAt: serverTimestamp(),
      updatedBy: user?.email || user?.uid || 'founder',
    }, { merge: true });

    // Keep legacy system/config branding keys synchronized cleanly
    await erpService.updateSystemConfig({
      systemLogo: sanitizedBranding.appLogoUrl,
      systemFavicon: sanitizedBranding.faviconUrl,
      systemLogoBgColor: sanitizedBranding.appLogoBgColor,
      developerContactText: sanitizedBranding.softwareFooterText,
      developerContactAlignment: sanitizedBranding.softwareFooterAlignment,
    });

    setSettings(prev => ({
      ...prev,
      appIdentity: sanitizedBranding,
      systemLogo: sanitizedBranding.appLogoUrl,
      systemFavicon: sanitizedBranding.faviconUrl,
      systemLogoBgColor: sanitizedBranding.appLogoBgColor,
      developerContactText: sanitizedBranding.softwareFooterText,
      developerContactAlignment: sanitizedBranding.softwareFooterAlignment,
    }));
  };

  const updateSystemSettings = async (newSettings: any) => {
    if (newSettings.appVersion) {
      try {
        localStorage.setItem('tallyflow_active_version', newSettings.appVersion);
        localStorage.setItem('swr_app_version', newSettings.appVersion);
      } catch (e) {}
    }

    const legacyBrandingPatch: Partial<AppBrandingConfig> = {};
    if (newSettings.systemLogo !== undefined) legacyBrandingPatch.appLogoUrl = sanitizeAssetUrl(newSettings.systemLogo);
    if (newSettings.systemFavicon !== undefined) legacyBrandingPatch.faviconUrl = sanitizeAssetUrl(newSettings.systemFavicon);
    if (newSettings.systemLogoBgColor !== undefined || newSettings.logoBgColor !== undefined) {
      legacyBrandingPatch.appLogoBgColor = sanitizeCssColor(newSettings.systemLogoBgColor ?? newSettings.logoBgColor);
    }
    if (newSettings.developerContactText !== undefined) legacyBrandingPatch.softwareFooterText = newSettings.developerContactText;
    if (newSettings.developerContactAlignment !== undefined) legacyBrandingPatch.softwareFooterAlignment = newSettings.developerContactAlignment;

    const hasLegacyBrandingPatch = Object.keys(legacyBrandingPatch).length > 0;
    const nextIdentity = hasLegacyBrandingPatch
      ? resolveAppBranding({ ...appIdentityDocCacheRef.current, ...settings.appIdentity, ...legacyBrandingPatch }, { ...systemConfigCacheRef.current, ...newSettings })
      : settings.appIdentity;

    if (hasLegacyBrandingPatch) {
      appIdentityDocCacheRef.current = nextIdentity;
      try {
        localStorage.setItem(APP_IDENTITY_STORAGE_KEY, JSON.stringify(nextIdentity));
      } catch (e) {}
    }

    if (newSettings.heroDesignStyle === 'three-matrix' || newSettings.heroDesignStyle === 'three-interactive') {
      newSettings.heroDesignStyle = 'monochrome-parallax';
    }

    const mergedSystemConfig = {
      ...systemConfigCacheRef.current,
      ...newSettings,
    };
    systemConfigCacheRef.current = mergedSystemConfig;
    const normalizedPatch = normalizeSystemConfig(mergedSystemConfig);

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      try {
        localStorage.setItem('swr_system_config', JSON.stringify(mergedSystemConfig));
      } catch (e) {}
      setSettings(prev => ({
        ...prev,
        ...normalizedPatch,
        systemConfig: mergedSystemConfig,
        appIdentity: nextIdentity,
      }));
      return;
    }

    try {
      const persisted = localStorage.getItem('swr_system_config');
      const cur = persisted ? JSON.parse(persisted) : {};
      localStorage.setItem('swr_system_config', JSON.stringify({ ...cur, ...newSettings }));
    } catch (e) {}

    try {
      await erpService.updateSystemConfig(newSettings);
      if (hasLegacyBrandingPatch) {
        await setDoc(doc(db, 'system', 'app_identity'), {
          ...nextIdentity,
          updatedAt: serverTimestamp(),
          updatedBy: user?.email || user?.uid || 'founder',
        }, { merge: true });
      }
      // Update local state immediately so changes render cleanly across views with zero flash
      setSettings(prev => ({
        ...prev,
        ...normalizedPatch,
        systemConfig: mergedSystemConfig,
        appIdentity: nextIdentity,
      }));
    } catch (err) {
      console.error('Error updating system settings:', err);
      throw err;
    }
  };

  const updateFeaturesSettings = async (newFeatures: FeatureCategory[]) => {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      setSettings(prev => ({ ...prev, appFeatures: newFeatures }));
      return;
    }
    try {
      await erpService.updateFeaturesConfig(newFeatures);
    } catch (err) {
      console.error('Error updating features settings:', err);
    }
  };

  const updateUserSettings = async (newSettings: any) => {
    if (!user?.uid) return;

    setUserSettings(prev => {
      const next = { ...prev, ...newSettings };
      try {
        localStorage.setItem(`swr_usersettings_${user.uid}`, JSON.stringify(next));
      } catch (e) {}
      return next;
    });

    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      return;
    }

    try {
      await erpService.updateUserSettings(user.uid, newSettings);
    } catch (err) {
      console.error('Error updating user settings:', err);
    }
  };

  return (
    <SettingsContext.Provider value={{ 
      ...settings, 
      ...userSettings,
      companyCreatedAt: company?.companyCreatedAt || (typeof company?.createdAt === 'string' ? company.createdAt : undefined) || '',
      companyCreatedBy: company?.createdBy || company?.ownerId || '',
      booksBeginningFrom: company?.booksBeginningFrom || company?.financial_year_start || settings.financialYearStart || '',
      alterPageUiStyle: settings.alterPageUiStyle || 'workbench',
      reportsPageUiStyle: settings.reportsPageUiStyle || 'workbench',
      groupPageUiStyle: settings.groupPageUiStyle || 'workbench',
      searchPageUiStyle: settings.searchPageUiStyle || 'workbench',
      itemPageUiStyle: settings.itemPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      accountsPageUiStyle: settings.accountsPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      daybookPageUiStyle: settings.daybookPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      balanceSheetPageUiStyle: settings.balanceSheetPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      profitAndLossPageUiStyle: settings.profitAndLossPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      stockSummaryPageUiStyle: settings.stockSummaryPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      ratioAnalysisPageUiStyle: settings.ratioAnalysisPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      productionOrdersPageUiStyle: settings.productionOrdersPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      productionMachinesPageUiStyle: settings.productionMachinesPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      productionReportsPageUiStyle: settings.productionReportsPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      taxManagementPageUiStyle: settings.taxManagementPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      crmPageUiStyle: settings.crmPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      supplyChainPageUiStyle: settings.supplyChainPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      inventoryAdvancedPageUiStyle: settings.inventoryAdvancedPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      dataCenterPageUiStyle: settings.dataCenterPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      aiInsightsPageUiStyle: settings.aiInsightsPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      payrollPageUiStyle: settings.payrollPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      settingsPageUiStyle: settings.settingsPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      notesPageUiStyle: settings.notesPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      companiesPageUiStyle: settings.companiesPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      usersPageUiStyle: settings.usersPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      subscriptionPageUiStyle: settings.subscriptionPageUiStyle === 'workbench' ? 'workbench' : 'classic',
      businessIntelligencePageUiStyle: settings.businessIntelligencePageUiStyle === 'classic' ? 'classic' : 'workbench',
      notificationPageUiStyle: settings.notificationPageUiStyle === 'classic' ? 'classic' : 'workbench',
      userProfilePageUiStyle: settings.userProfilePageUiStyle === 'classic' ? 'classic' : 'workbench',
      inventoryOverviewPageUiStyle: settings.inventoryOverviewPageUiStyle === 'classic' ? 'classic' : 'workbench',
      reportsColumnsPerRow: settings.reportsColumnsPerRow || 4,
      alterColumnsPerRow: settings.alterColumnsPerRow || 3,
      voucherEntryUiMode: settings.voucherEntryUiMode === 'workbench' ? 'workbench' : 'classic',
      voucherShowBalance: settings.voucherShowBalance !== false,
      voucherShowQuantity: settings.voucherShowQuantity !== false,
      voucherShowBalancedBadge: settings.voucherShowBalancedBadge !== false,
      enableUserSortViewPref: settings.enableUserSortViewPref !== undefined ? settings.enableUserSortViewPref : false,
      englishFont: userSettings.englishFont || settings.englishFont || 'Inter',
      banglaFont: userSettings.banglaFont || settings.banglaFont || 'Hind Siliguri',
      colourSystemMode: settings.colourSystemMode === 'tallyflow_enterprise' ? 'tallyflow_enterprise' : 'current',
      uiStyle: settings.systemUiStyle || pickPref(userSettings.uiStyle, settings.uiStyle, 'UI/UX 1'),
      menuBarStyle: settings.systemMenuBarStyle || pickPref(userSettings.menuBarStyle, settings.menuBarStyle, 'classic'),
      dashboardDesign: settings.globalDashboardDesign || pickPref(userSettings.dashboardDesign, settings.dashboardDesign, 'workbench'),
      glassBackground: pickPref(userSettings.glassBackground, settings.glassBackground, 'default'),
      sidebarBgColor: pickPref(userSettings.sidebarBgColor, settings.sidebarBgColor, 'default'),
      sidebarTextColor: pickPref(userSettings.sidebarTextColor, settings.sidebarTextColor, 'default'),
      notificationStyle: pickPref(userSettings.notificationStyle, settings.notificationStyle, 'default'),
      notificationPosition: userSettings.notificationPosition || settings.notificationPosition || 'bottom-right',
      notificationDuration: userSettings.notificationDuration !== undefined ? userSettings.notificationDuration : (settings.notificationDuration ?? 5000),
      notificationAnimationStyle: pickPref(userSettings.notificationAnimationStyle, settings.notificationAnimationStyle, 'default'),
      soundEnabled: userSettings.soundEnabled !== undefined ? userSettings.soundEnabled : (settings.soundEnabled ?? true),
      soundVolume: userSettings.soundVolume !== undefined ? userSettings.soundVolume : (settings.soundVolume ?? 0.5),
      soundScheme: userSettings.soundScheme || settings.soundScheme || 'system',
      soundSuccess: userSettings.soundSuccess || settings.soundSuccess || '',
      soundError: userSettings.soundError || settings.soundError || '',
      soundWarning: userSettings.soundWarning || settings.soundWarning || '',
      soundDelete: userSettings.soundDelete || settings.soundDelete || '',
      soundClick: userSettings.soundClick || settings.soundClick || '',
      soundNavigation: userSettings.soundNavigation || settings.soundNavigation || '',
      skeletonEnabled: userSettings.skeletonEnabled !== undefined ? userSettings.skeletonEnabled : (settings.skeletonEnabled ?? true),
      skeletonDashboardOnly: userSettings.skeletonDashboardOnly !== undefined ? userSettings.skeletonDashboardOnly : (settings.skeletonDashboardOnly ?? true),
      skeletonTheme: userSettings.skeletonTheme || settings.skeletonTheme || 'modern',
      skeletonSpeed: userSettings.skeletonSpeed || settings.skeletonSpeed || 'normal',
      skeletonRows: userSettings.skeletonRows !== undefined ? userSettings.skeletonRows : (settings.skeletonRows ?? 5),
      skeletonWaveColor: userSettings.skeletonWaveColor || settings.skeletonWaveColor || 'indigo',
      skeletonType: userSettings.skeletonType || settings.skeletonType || 'automatic',
      skeletonPageOverrides: {
        ...(settings.skeletonPageOverrides || {}),
        ...(userSettings.skeletonPageOverrides || {}),
      },
      systemConfig: settings.systemConfig || systemConfigCacheRef.current || {},
      userSettings,
      updateSettings, 
      updateSystemSettings,
      updateAppIdentity,
      updateFeaturesSettings,
      updateUserSettings 
    }}>
      {children}
    </SettingsContext.Provider>
  );
}

export const useSettings = () => useContext(SettingsContext);
