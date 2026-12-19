import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CreditCard,
  Download,
  FileSpreadsheet,
  Globe,
  Keyboard,
  Layout,
  LayoutDashboard,
  Mail,
  MessageSquare,
  Play,
  Printer,
  Save,
  Shield,
  Trash2,
  Upload,
  Volume2,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { Theme } from '../../contexts/ThemeContext';
import { SIDEBAR_BG_OPTIONS, SIDEBAR_TEXT_OPTIONS, ColourSystemMode } from '../../contexts/SettingsContext';
import { SubscriptionPlan } from '../../types';
import { cn, formatNumber } from '../../lib/utils';
import { ResilientImage } from '../ImageNotFoundFrame';
import { DateInput } from '../DateInput';
import { SettingsUiConfig } from './SettingsConfigModal';

export interface BackupHistoryEntry {
  id: string;
  timestamp: string;
  type: string;
  format: string;
  status: string;
  detail?: string;
}

export interface SettingsMenuGroup {
  group: string;
  items: Array<{
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

export interface SettingsWorkbenchPanelsProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  uiConfig: SettingsUiConfig;
  // Company & Regional
  localCompanyName: string;
  setLocalCompanyName: (v: string) => void;
  localCompanyLogo: string;
  setLocalCompanyLogo: (v: string) => void;
  localCompanyAddress: string;
  setLocalCompanyAddress: (v: string) => void;
  localSlogan: string;
  setLocalSlogan: (v: string) => void;
  localPrintPhone: string;
  setLocalPrintPhone: (v: string) => void;
  localPrintEmail: string;
  setLocalPrintEmail: (v: string) => void;
  localPrintWebsite: string;
  setLocalPrintWebsite: (v: string) => void;
  localFinancialYearStart: string;
  setLocalFinancialYearStart: (v: string) => void;
  localDateFormat: string;
  setLocalDateFormat: (v: string) => void;
  localBaseCurrencySymbol: string;
  setLocalBaseCurrencySymbol: (v: string) => void;
  localTimezone: string;
  setLocalTimezone: (v: string) => void;
  handleLogoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleSaveGeneral: () => void;
  // UI & Theme
  theme: Theme;
  setTheme: (t: Theme) => void;
  localEnglishFont: string;
  setLocalEnglishFont: (v: string) => void;
  localBanglaFont: string;
  setLocalBanglaFont: (v: string) => void;
  localMenuBarStyle: string;
  setLocalMenuBarStyle: (v: any) => void;
  localSidebarBgColor: string;
  setLocalSidebarBgColor: (v: string) => void;
  localSidebarTextColor: string;
  setLocalSidebarTextColor: (v: string) => void;
  localLayoutWidth: string;
  setLocalLayoutWidth: (v: any) => void;
  localUIStyle: string;
  setLocalUIStyle: (v: any) => void;
  colourSystemMode?: ColourSystemMode;
  localGlassBackground: string;
  setLocalGlassBackground: (v: any) => void;
  localDashboardDesign: string;
  setLocalDashboardDesign: (v: any) => void;
  localCustomControlCenterTheme: 'emerald' | 'indigo' | 'slate' | 'cyber';
  setLocalCustomControlCenterTheme: (v: 'emerald' | 'indigo' | 'slate' | 'cyber') => void;
  localSplashSubDesign: 'grid' | 'neon' | 'editorial';
  setLocalSplashSubDesign: (v: 'grid' | 'neon' | 'editorial') => void;
  localShowRunningBalance: boolean;
  setLocalShowRunningBalance: (v: boolean) => void;
  localShowQuickActions: boolean;
  setLocalShowQuickActions: (v: boolean) => void;
  localDashboardQuickActions: string[];
  setLocalDashboardQuickActions: React.Dispatch<React.SetStateAction<string[]>>;
  localDashboardCards: string[];
  setLocalDashboardCards: React.Dispatch<React.SetStateAction<string[]>>;
  localShowMobileNav: boolean;
  setLocalShowMobileNav: (v: boolean) => void;
  localMobileBottomNavItems: string[];
  setLocalMobileBottomNavItems: React.Dispatch<React.SetStateAction<string[]>>;
  localShowScrollingBar: boolean;
  setLocalShowScrollingBar: (v: boolean) => void;
  localSidebarDefaultExpanded: boolean;
  setLocalSidebarDefaultExpanded: (v: boolean) => void;
  systemUiStyle?: string;
  systemMenuBarStyle?: string;
  globalDashboardDesign?: string;
  menuGroups: SettingsMenuGroup[];
  handleSaveUI: () => void;
  onNotifyMaxFour: () => void;
  // Sounds
  localSoundEnabled: boolean;
  setLocalSoundEnabled: (v: boolean) => void;
  localSoundVolume: number;
  setLocalSoundVolume: (v: number) => void;
  localSoundScheme: 'system' | 'custom' | 'off';
  setLocalSoundScheme: (v: 'system' | 'custom' | 'off') => void;
  localSoundSuccess: string;
  setLocalSoundSuccess: (v: string) => void;
  localSoundError: string;
  setLocalSoundError: (v: string) => void;
  localSoundWarning: string;
  setLocalSoundWarning: (v: string) => void;
  localSoundDelete: string;
  setLocalSoundDelete: (v: string) => void;
  localSoundClick: string;
  setLocalSoundClick: (v: string) => void;
  localSoundNavigation: string;
  setLocalSoundNavigation: (v: string) => void;
  onSyncSoundsPreview: (
    enabled: boolean,
    volume: number,
    scheme: 'system' | 'custom' | 'off',
    overrides?: Partial<Record<'success' | 'error' | 'warning' | 'delete' | 'click' | 'navigation', string>>
  ) => void;
  onPlaySoundTest: (key: 'success' | 'error' | 'warning' | 'delete' | 'click' | 'navigation') => void;
  handleSaveSounds: () => void;
  // Voucher
  localRefNoFormat: string;
  setLocalRefNoFormat: (v: string) => void;
  localShowFreeQty: boolean;
  setLocalShowFreeQty: (v: boolean) => void;
  localShowDiscPercent: boolean;
  setLocalShowDiscPercent: (v: boolean) => void;
  localShowTaxPercent: boolean;
  setLocalShowTaxPercent: (v: boolean) => void;
  localShowCurrency: boolean;
  setLocalShowCurrency: (v: boolean) => void;
  localShowExRate: boolean;
  setLocalShowExRate: (v: boolean) => void;
  handleSaveVoucher: () => void;
  // Print
  localPrintHeader: string;
  setLocalPrintHeader: (v: string) => void;
  localPrintFooter: string;
  setLocalPrintFooter: (v: string) => void;
  localShowPrintHeader: boolean;
  setLocalShowPrintHeader: (v: boolean) => void;
  localShowPrintPhone: boolean;
  setLocalShowPrintPhone: (v: boolean) => void;
  localShowPrintEmail: boolean;
  setLocalShowPrintEmail: (v: boolean) => void;
  localShowPrintWebsite: boolean;
  setLocalShowPrintWebsite: (v: boolean) => void;
  localShowPrintFooter: boolean;
  setLocalShowPrintFooter: (v: boolean) => void;
  voucherPrintLocationEnabled?: boolean;
  localShowPrintItemLocation: boolean;
  setLocalShowPrintItemLocation: (v: boolean) => void;
  localShowPrintItemDescription: boolean;
  setLocalShowPrintItemDescription: (v: boolean) => void;
  localShowPrintNarration: boolean;
  setLocalShowPrintNarration: (v: boolean) => void;
  localPrintSignature1: string;
  setLocalPrintSignature1: (v: string) => void;
  localPrintSignature2: string;
  setLocalPrintSignature2: (v: string) => void;
  localPrintSignature3: string;
  setLocalPrintSignature3: (v: string) => void;
  localShowSignature1: boolean;
  setLocalShowSignature1: (v: boolean) => void;
  localShowSignature2: boolean;
  setLocalShowSignature2: (v: boolean) => void;
  localShowSignature3: boolean;
  setLocalShowSignature3: (v: boolean) => void;
  localSignatureAlignment: string;
  setLocalSignatureAlignment: (v: string) => void;
  handleSavePrint: () => void;
  // Reports
  localReportLayout: string;
  setLocalReportLayout: (v: string) => void;
  onOpenReportBuilder: () => void;
  // Features
  enableTax: boolean;
  enableCRM: boolean;
  enableSupplyChain: boolean;
  enableInventory: boolean;
  enableDataExport: boolean;
  enableAI: boolean;
  companyFeatures: Array<{ id: string; label: string; enabled: boolean }>;
  onToggleSettingModule: (id: string, nextVal: boolean) => void;
  onToggleCompanyFeature: (id: string) => void;
  // Security
  localTallyVaultEnabled: boolean;
  handleToggleTallyVault: () => void;
  localSecurityControlEnabled: boolean;
  handleToggleSecurityControl: () => void;
  handleChangePassword: () => void;
  onOpenDeleteAccountModal: () => void;
  canDeleteAccount: boolean;
  // Subscription
  resolvedPlan?: SubscriptionPlan;
  companySubscriptionStatus?: string;
  companyPlanType?: string;
  companyExpiryText: string;
  companyCreatedText?: string;
  companyCreatedByText?: string;
  booksBeginningText?: string;
  companySubscriptionPeriodText?: string;
  companyRemainingDaysText?: string;
  companyRemainingDays?: number | null;
  companyCustomLimits?: Record<string, number | boolean>;
  subscriptionFeaturesList: Array<{ id: string; label: string }>;
  // Notifications
  localNotifications: any;
  setLocalNotifications: React.Dispatch<React.SetStateAction<any>>;
  handleSaveNotifications: () => void;
  // WhatsApp
  localWhatsappTemplates: Record<string, any>;
  setLocalWhatsappTemplates: React.Dispatch<React.SetStateAction<any>>;
  handleSaveWhatsApp: () => void;
  // Backup
  backupHistory: BackupHistoryEntry[];
  handleDownloadJsonBackup: () => void;
  handleDownloadExcelBackup: () => void;
  onTriggerRestoreUpload: () => void;
  handleClearBackupHistory: () => void;
  // Integrations
  localSmtp: { enabled: boolean; host: string; port: string; user: string; fromName: string };
  setOpenSmtpModal: () => void;
  localDrive: { enabled: boolean; folder: string };
  setOpenDriveModal: () => void;
  localSms: { enabled: boolean; provider: string; senderId: string };
  setOpenSmsModal: () => void;
}

const SwitchToggle: React.FC<{
  checked: boolean;
  onToggle: () => void;
  ariaLabel?: string;
  disabled?: boolean;
}> = ({ checked, onToggle, ariaLabel, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={onToggle}
    className={cn(
      'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
      checked ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
    )}
  >
    <span
      className={cn(
        'inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform',
        checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
      )}
    />
  </button>
);

const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
    <div className="min-w-0">
      <h2 className="text-base font-bold text-foreground tracking-tight">{title}</h2>
      {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

const SavePrimaryButton: React.FC<{ onClick: () => void; label: string }> = ({ onClick, label }) => (
  <button
    type="button"
    onClick={onClick}
    className="h-8 px-3.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
  >
    <Save className="w-3.5 h-3.5" />
    <span>{label}</span>
  </button>
);

const inputClass =
  'w-full h-9 px-3 rounded-lg border border-border bg-background text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

const selectClass =
  'w-full h-9 px-3 rounded-lg border border-border bg-background text-xs sm:text-sm text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

const textareaClass =
  'w-full p-3 rounded-lg border border-border bg-background text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors resize-none disabled:opacity-50 disabled:cursor-not-allowed';

const labelClass = 'block text-xs font-medium text-foreground mb-1.5';

export const SettingsWorkbenchPanels: React.FC<SettingsWorkbenchPanelsProps> = (props) => {
  const { language, setLanguage, t } = useLanguage();
  const { activeTab, uiConfig } = props;
  const stripeRowClass = uiConfig.enableStripeView ? 'odd:bg-muted/30 even:bg-card' : 'bg-card';

  const cardShellClass = 'bg-card border border-border rounded-xl p-5 sm:p-6 space-y-6 shadow-2xs';

  if (activeTab === 'company') {
    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settings.companyInfo')}
          subtitle={t('settingsWb.companySubtitle')}
          action={<SavePrimaryButton onClick={props.handleSaveGeneral} label={t('settings.save')} />}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Logo Column */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">{t('settings.companyLogo')}</span>
                {props.localCompanyLogo && (
                  <button
                    type="button"
                    onClick={() => props.setLocalCompanyLogo('')}
                    className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    {t('settings.removeLogo')}
                  </button>
                )}
              </div>

              <div className="flex items-start gap-4">
                <div className="relative group shrink-0">
                  <div className="w-20 h-20 rounded-xl border border-dashed border-border bg-background flex items-center justify-center overflow-hidden">
                    <ResilientImage
                      src={props.localCompanyLogo}
                      alt={props.localCompanyName || 'Logo'}
                      className="w-full h-full object-contain p-1.5"
                      fallbackClassName="w-full h-full border-0 rounded-none"
                      compact
                    />
                  </div>
                  <label className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer rounded-xl">
                    <Upload className="w-5 h-5 text-white" />
                    <input type="file" accept="image/*" onChange={props.handleLogoUpload} className="hidden" />
                  </label>
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="text-xs font-semibold text-foreground">{t('settingsWb.brandLogoTitle')}</div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">{t('settingsWb.brandLogoHint')}</p>
                  <button
                    type="button"
                    onClick={() => document.getElementById('wb-logo-upload')?.click()}
                    className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium text-foreground inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('settingsWb.selectImage')}</span>
                  </button>
                  <input
                    id="wb-logo-upload"
                    type="file"
                    accept="image/*"
                    onChange={props.handleLogoUpload}
                    className="hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                  {t('settingsWb.orLogoUrl')}
                </label>
                <input
                  type="text"
                  value={props.localCompanyLogo.startsWith('data:') ? '' : props.localCompanyLogo}
                  onChange={(e) => props.setLocalCompanyLogo(e.target.value)}
                  placeholder="https://example.com/logo.png"
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Fields Column */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>{t('settings.companyName')}</label>
              <input
                type="text"
                value={props.localCompanyName}
                onChange={(e) => props.setLocalCompanyName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>{t('settings.companySlogan')}</label>
              <input
                type="text"
                value={props.localSlogan}
                onChange={(e) => props.setLocalSlogan(e.target.value)}
                placeholder={t('settingsWb.sloganPlaceholder')}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>{t('settings.companyAddress')}</label>
              <textarea
                value={props.localCompanyAddress}
                onChange={(e) => props.setLocalCompanyAddress(e.target.value)}
                rows={2}
                className={textareaClass}
              />
            </div>

            <div>
              <label className={labelClass}>{t('common.phone')}</label>
              <input
                type="text"
                value={props.localPrintPhone}
                onChange={(e) => props.setLocalPrintPhone(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>{t('common.email')}</label>
              <input
                type="email"
                value={props.localPrintEmail}
                onChange={(e) => props.setLocalPrintEmail(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>{t('common.website')}</label>
              <input
                type="text"
                value={props.localPrintWebsite}
                onChange={(e) => props.setLocalPrintWebsite(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {/* Regional & Accounting Period */}
        <div className="pt-5 border-t border-border space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('settingsWb.regionalSection')}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className={labelClass}>{t('settings.financialYearStart')}</label>
              <DateInput
                value={props.localFinancialYearStart}
                onChange={props.setLocalFinancialYearStart}
                ariaLabel={t('settings.financialYearStart')}
                inputClassName={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>{t('settingsWb.dateFormat')}</label>
              <select
                value={props.localDateFormat}
                onChange={(e) => props.setLocalDateFormat(e.target.value)}
                className={selectClass}
              >
                <option value="DD-MM-YYYY">DD-MM-YYYY (20-04-2026)</option>
                <option value="MM-DD-YYYY">MM-DD-YYYY (04-20-2026)</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD (2026-04-20)</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY (20/04/2026)</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY (04/20/2026)</option>
                <option value="DD.MM.YYYY">DD.MM.YYYY (20.04.2026)</option>
              </select>
              <p className="text-[11px] text-muted-foreground mt-1">{t('settingsWb.dateFormatHint')}</p>
            </div>

            <div>
              <label className={labelClass}>{t('settingsWb.baseCurrency')}</label>
              <select
                value={props.localBaseCurrencySymbol}
                onChange={(e) => props.setLocalBaseCurrencySymbol(e.target.value)}
                className={selectClass}
              >
                <option value="৳">{t('settingsWb.currencyBdt')}</option>
                <option value="$">{t('settingsWb.currencyUsd')}</option>
                <option value="₹">{t('settingsWb.currencyInr')}</option>
                <option value="€">{t('settingsWb.currencyEur')}</option>
                <option value="£">{t('settingsWb.currencyGbp')}</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>{t('settingsWb.timezone')}</label>
              <select
                value={props.localTimezone}
                onChange={(e) => props.setLocalTimezone(e.target.value)}
                className={selectClass}
              >
                <option value="UTC+06:00 (Dhaka)">UTC+06:00 (Dhaka)</option>
                <option value="UTC+05:30 (Kolkata)">UTC+05:30 (Kolkata)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Organization Record Details */}
        <div className="pt-5 border-t border-border space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('settingsWb.orgMetadataSection')}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-3 rounded-lg border border-border bg-muted/20 space-y-1">
              <div className="text-[11px] font-medium text-muted-foreground">
                {t('settingsWb.companyCreatedAt')}
              </div>
              <div className="text-sm font-semibold text-foreground tabular-nums">
                {props.companyCreatedText || '—'}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-border bg-muted/20 space-y-1">
              <div className="text-[11px] font-medium text-muted-foreground">
                {t('settingsWb.createdByLabel')}
              </div>
              <div className="text-sm font-semibold text-foreground truncate">
                {props.companyCreatedByText || '—'}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-border bg-muted/20 space-y-1">
              <div className="text-[11px] font-medium text-muted-foreground">
                {t('settingsWb.booksBeginningFrom')}
              </div>
              <div className="text-sm font-semibold text-foreground tabular-nums">
                {props.booksBeginningText || '—'}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'ui') {
    const themeOptions: Array<{ id: Theme; label: string; swatch: string }> = [
      { id: 'light', label: t('settingsWb.themeLight'), swatch: 'bg-white border border-slate-300' },
      { id: 'dark', label: t('settingsWb.themeDark'), swatch: 'bg-zinc-900' },
      { id: 'emerald', label: t('settingsWb.themeEmerald'), swatch: 'bg-emerald-500' },
      { id: 'amber', label: t('settingsWb.themeAmber'), swatch: 'bg-amber-500' },
      { id: 'rose', label: t('settingsWb.themeRose'), swatch: 'bg-rose-500' },
      { id: 'slate', label: t('settingsWb.themeSlate'), swatch: 'bg-slate-500' },
      { id: 'classic', label: t('settingsWb.themeClassic'), swatch: 'bg-zinc-800' },
    ];

    const quickActionDefs = [
      { id: 'voucher', label: t('dash.voucher') },
      { id: 'item', label: t('dash.item') },
      { id: 'ledger', label: t('dash.ledger') },
      { id: 'godown', label: t('dash.godown') },
      { id: 'users', label: t('dash.users') },
    ];

    const metricCardDefs = [
      { id: 'sales', label: t('dash.sales') },
      { id: 'purchase', label: t('dash.purchase') },
      { id: 'payment', label: t('dash.payment') },
      { id: 'receipt', label: t('dash.receipt') },
      { id: 'revenue', label: t('dash.revenue') },
      { id: 'profit', label: t('dash.profit') },
      { id: 'ledgers', label: t('dash.activeLedgers') },
      { id: 'stock', label: t('dash.stockValue') },
    ];

    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settings.uiCustomization')}
          subtitle={t('settingsWb.uiSubtitle')}
          action={<SavePrimaryButton onClick={props.handleSaveUI} label={t('settings.save')} />}
        />

        {/* Language & Typography */}
        <div className="space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('settingsWb.languageFontsSection')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>{t('settings.language')}</label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-muted/60 border border-border">
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={cn(
                    'h-7 rounded-md text-xs font-semibold transition-colors cursor-pointer',
                    language === 'en' ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('bn')}
                  className={cn(
                    'h-7 rounded-md text-xs font-semibold transition-colors cursor-pointer',
                    language === 'bn' ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  বাংলা
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">{t('settings.selectLanguage')}</p>
            </div>

            <div>
              <label className={labelClass}>{t('settingsWb.englishFont')}</label>
              <select
                value={props.localEnglishFont}
                onChange={(e) => props.setLocalEnglishFont(e.target.value)}
                className={selectClass}
              >
                <option value="Inter">Inter</option>
                <option value="DM Sans">DM Sans</option>
                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                <option value="Roboto">Roboto</option>
                <option value="Open Sans">Open Sans</option>
                <option value="Montserrat">Montserrat</option>
                <option value="Lato">Lato</option>
                <option value="system-ui">System Default</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>{t('settingsWb.banglaFont')}</label>
              <select
                value={props.localBanglaFont}
                onChange={(e) => props.setLocalBanglaFont(e.target.value)}
                className={selectClass}
              >
                <option value="Hind Siliguri">Hind Siliguri</option>
                <option value="Noto Sans Bengali">Noto Sans Bengali</option>
                <option value="Tiro Bangla">Tiro Bangla</option>
                <option value="Mina">Mina</option>
                <option value="Anek Bangla">Anek Bangla</option>
              </select>
            </div>
          </div>
        </div>

        {/* Theme & Navigation Layout */}
        <div className="pt-5 border-t border-border space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('settingsWb.themeLayoutSection')}
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {!props.systemMenuBarStyle && (
              <div>
                <label className={labelClass}>{t('settings.menuBarStyle')}</label>
                <select
                  value={props.localMenuBarStyle}
                  onChange={(e) => props.setLocalMenuBarStyle(e.target.value)}
                  className={selectClass}
                >
                  <option value="classic">{t('settings.classicSidebar')}</option>
                  <option value="workbench">{t('settings.workbenchSidebarStyle')}</option>
                  <option value="firebase_console">{t('settings.firebaseConsoleStyle')}</option>
                  <option value="ribbon">{t('settings.ribbonStyle')}</option>
                  <option value="macos">{t('settings.macosStyle')}</option>
                  <option value="windows11">{t('settings.windows11Style')}</option>
                  <option value="colorful">{t('settings.colorfulStyle')}</option>
                </select>
                <p className="text-[11px] text-muted-foreground mt-1">{t('settings.menuBarStyleDesc')}</p>
              </div>
            )}

            <div>
              <label className={labelClass}>{t('settings.layoutWidth')}</label>
              <select
                value={props.localLayoutWidth}
                onChange={(e) => props.setLocalLayoutWidth(e.target.value)}
                className={selectClass}
              >
                <option value="responsive">{t('settings.fullResponsive')}</option>
                <option value="constrained">{t('settings.constrainedWidth')}</option>
              </select>
              <p className="text-[11px] text-muted-foreground mt-1">{t('settings.layoutWidthDesc')}</p>
            </div>

            <div>
              <label className={labelClass}>{t('settingsWb.sidebarBgStyle')}</label>
              <select
                value={props.localSidebarBgColor}
                onChange={(e) => props.setLocalSidebarBgColor(e.target.value)}
                className={selectClass}
              >
                {SIDEBAR_BG_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {language === 'bn' ? opt.labelBn : opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>{t('settingsWb.sidebarTextStyle')}</label>
              <select
                value={props.localSidebarTextColor}
                onChange={(e) => props.setLocalSidebarTextColor(e.target.value)}
                className={selectClass}
              >
                {SIDEBAR_TEXT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {language === 'bn' ? opt.labelBn : opt.label}
                  </option>
                ))}
              </select>
            </div>

            {!props.systemUiStyle && (
              <div>
                <label className={labelClass}>{t('settings.uiStyle')}</label>
                <select
                  value={props.localUIStyle}
                  onChange={(e) => props.setLocalUIStyle(e.target.value)}
                  className={selectClass}
                >
                  <option value="UI/UX 1">{t('settings.uiStyleClassic')}</option>
                  <option value="UI/UX 2">{t('settings.uiStyleModern')}</option>
                  <option value="UI/UX 3">{t('settings.uiStyleGlass')}</option>
                  <option value="UI/UX 4">{t('settings.uiStyleFuturistic')}</option>
                </select>
                <p className="text-[11px] text-muted-foreground mt-1">{t('settings.uiStyleDesc')}</p>
              </div>
            )}

            {!props.systemUiStyle && (props.localUIStyle === 'UI/UX 3' || props.localUIStyle === 'UI/UX 4') && (
              <div>
                <label className={labelClass}>{t('settingsWb.glassBackgroundLabel')}</label>
                <select
                  value={props.localGlassBackground}
                  onChange={(e) => props.setLocalGlassBackground(e.target.value)}
                  className={selectClass}
                >
                  <option value="default">Cyber Carbon</option>
                  <option value="sunset">Sunset Glow</option>
                  <option value="ocean">Deep Ocean</option>
                  <option value="aurora">Aurora Borealis</option>
                  <option value="minimal">Minimal Obsidian</option>
                </select>
              </div>
            )}

            {!props.globalDashboardDesign && (
              <div>
                <label className={labelClass}>{t('settings.dashboardDesign')}</label>
                <select
                  value={props.localDashboardDesign}
                  onChange={(e) => props.setLocalDashboardDesign(e.target.value)}
                  className={selectClass}
                >
                  <option value="workbench">{t('settings.dashboardDesignWorkbench')}</option>
                  <option value="Design 1">{t('settings.dashboardDesignClassic')}</option>
                  <option value="Design 2">{t('settings.dashboardDesignModern')}</option>
                  <option value="Design 3">{t('settings.dashboardDesign3')}</option>
                  <option value="Design 4">{t('settings.dashboardDesign4')}</option>
                  <option value="Design 5">{t('settings.dashboardDesign5')}</option>
                  <option value="Design 6">{t('settings.dashboardDesign6')}</option>
                </select>
                <p className="text-[11px] text-muted-foreground mt-1">{t('settings.dashboardDesignDesc')}</p>
              </div>
            )}

            {!props.globalDashboardDesign && props.localDashboardDesign === 'Design 5' && (
              <div>
                <label className={labelClass}>{t('settingsWb.commandCenterTheme')}</label>
                <div className="grid grid-cols-4 gap-2">
                  {(['emerald', 'indigo', 'slate', 'cyber'] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => props.setLocalCustomControlCenterTheme(preset)}
                      className={cn(
                        'h-9 rounded-lg border text-xs font-semibold capitalize cursor-pointer transition-colors',
                        props.localCustomControlCenterTheme === preset
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!props.globalDashboardDesign && props.localDashboardDesign === 'Design 6' && (
              <div>
                <label className={labelClass}>{t('settingsWb.hubSubDesign')}</label>
                <select
                  value={props.localSplashSubDesign}
                  onChange={(e) => props.setLocalSplashSubDesign(e.target.value as any)}
                  className={selectClass}
                >
                  <option value="grid">Grid Bento</option>
                  <option value="neon">Cyber Neon</option>
                  <option value="editorial">Editorial Atelier</option>
                </select>
              </div>
            )}
          </div>

          {props.localUIStyle !== 'UI/UX 4' && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-foreground">{t('settingsWb.colorTheme')}</label>
                <span className="text-[11px] text-muted-foreground">{t('settingsWb.colorThemeHint')}</span>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                {themeOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => props.setTheme(opt.id)}
                    className={cn(
                      'flex flex-col items-center gap-1.5 p-2 rounded-lg border transition-colors cursor-pointer',
                      props.theme === opt.id
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <span className={cn('w-5 h-5 rounded-md', opt.swatch)} />
                    <span className="text-[11px] font-medium truncate w-full text-center">{opt.label}</span>
                  </button>
                ))}
              </div>
              <div className="pt-2 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span>
                  {t('settings.colourSystemActive')}:{' '}
                  <strong className="font-semibold text-foreground">
                    {props.colourSystemMode === 'tallyflow_enterprise'
                      ? t('founderTheme.colourSystemEnterprise')
                      : t('founderTheme.colourSystemCurrent')}
                  </strong>
                </span>
                <div className="flex items-center gap-3 text-[10px] font-semibold uppercase tracking-wider">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-primary border border-black/10" />
                    {t('founderTheme.tokenPrimary')}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-secondary border border-black/10" />
                    {t('founderTheme.tokenSecondary')}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-highlight border border-black/10" />
                    {t('founderTheme.tokenHighlight')}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Dashboard & Navigation Toggles */}
        <div className="pt-5 border-t border-border space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('settingsWb.dashboardSection')}
          </h3>

          <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
            <div className={cn('flex items-center justify-between gap-4 px-4 py-3', stripeRowClass)}>
              <div>
                <div className="text-xs sm:text-sm font-medium text-foreground">{t('settings.showRunningBalance')}</div>
                <div className="text-[11px] text-muted-foreground">{t('settings.showRunningBalanceDesc')}</div>
              </div>
              <SwitchToggle
                checked={props.localShowRunningBalance}
                onToggle={() => props.setLocalShowRunningBalance(!props.localShowRunningBalance)}
                ariaLabel={t('settings.showRunningBalance')}
              />
            </div>

            <div className={cn('flex items-center justify-between gap-4 px-4 py-3', stripeRowClass)}>
              <div>
                <div className="text-xs sm:text-sm font-medium text-foreground">{t('settings.showQuickActionsBar')}</div>
                <div className="text-[11px] text-muted-foreground">{t('settings.showQuickActionsBarDesc')}</div>
              </div>
              <SwitchToggle
                checked={props.localShowQuickActions}
                onToggle={() => props.setLocalShowQuickActions(!props.localShowQuickActions)}
                ariaLabel={t('settings.showQuickActionsBar')}
              />
            </div>

            {props.localShowQuickActions && (
              <div className="p-4 bg-muted/20 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  <span>{t('settings.selectQuickActions')}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {quickActionDefs.map((action) => {
                    const active = props.localDashboardQuickActions.includes(action.id);
                    return (
                      <button
                        key={action.id}
                        type="button"
                        onClick={() =>
                          props.setLocalDashboardQuickActions((prev) =>
                            prev.includes(action.id) ? prev.filter((a) => a !== action.id) : [...prev, action.id]
                          )
                        }
                        className={cn(
                          'h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-1.5 cursor-pointer transition-colors',
                          active
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background text-muted-foreground border-border hover:text-foreground'
                        )}
                      >
                        <span className="truncate">{action.label}</span>
                        {active && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="p-4 space-y-2.5 bg-card">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-foreground">
                  <LayoutDashboard className="w-3.5 h-3.5 text-primary" />
                  <span>{t('settingsWb.dashboardCardsTitle')}</span>
                </div>
                <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                  {t('settingsWb.selectedCount', { count: props.localDashboardCards.length, max: 5 })}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">{t('settingsWb.dashboardCardsHint')}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {metricCardDefs.map((card) => {
                  const active = props.localDashboardCards.includes(card.id);
                  const disabled = !active && props.localDashboardCards.length >= 5;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        props.setLocalDashboardCards((prev) =>
                          prev.includes(card.id)
                            ? prev.filter((c) => c !== card.id)
                            : prev.length < 5
                              ? [...prev, card.id]
                              : prev
                        )
                      }
                      className={cn(
                        'h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-1.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
                        active
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      )}
                    >
                      <span className="truncate">{card.label}</span>
                      {active && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={cn('flex items-center justify-between gap-4 px-4 py-3', stripeRowClass)}>
              <div>
                <div className="text-xs sm:text-sm font-medium text-foreground">{t('settings.showMobileNav')}</div>
                <div className="text-[11px] text-muted-foreground">{t('settings.showMobileNavDesc')}</div>
              </div>
              <SwitchToggle
                checked={props.localShowMobileNav}
                onToggle={() => props.setLocalShowMobileNav(!props.localShowMobileNav)}
                ariaLabel={t('settings.showMobileNav')}
              />
            </div>

            {props.localShowMobileNav && (
              <div className="p-4 bg-muted/20 space-y-2.5">
                <div>
                  <div className="text-xs font-semibold text-foreground">{t('settingsWb.mobileNavItemsTitle')}</div>
                  <div className="text-[11px] text-muted-foreground">{t('settingsWb.mobileNavItemsHint')}</div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs">
                    <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-medium truncate">{t('nav.dashboard')}</span>
                    <span className="text-[10px] font-semibold ml-auto">{t('settingsWb.defaultBadge')}</span>
                  </div>
                  {(() => {
                    const seenLabels = new Set<string>();
                    return props.menuGroups.flatMap((group) =>
                      group.items.map((item) => {
                        if (item.label === 'Dashboard' || seenLabels.has(item.label)) return null;
                        seenLabels.add(item.label);
                        const checked = props.localMobileBottomNavItems.includes(item.label);
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              if (checked) {
                                props.setLocalMobileBottomNavItems((prev) => prev.filter((i) => i !== item.label));
                              } else {
                                const customCount = props.localMobileBottomNavItems.filter((i) => i !== 'Dashboard').length;
                                if (customCount < 4) {
                                  props.setLocalMobileBottomNavItems((prev) => [...prev, item.label]);
                                } else {
                                  props.onNotifyMaxFour();
                                }
                              }
                            }}
                            className={cn(
                              'flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors cursor-pointer text-left',
                              checked
                                ? 'bg-primary/10 border-primary/40 text-primary font-semibold'
                                : 'bg-background border-border text-muted-foreground hover:text-foreground'
                            )}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })
                    );
                  })()}
                </div>
              </div>
            )}

            <div className={cn('flex items-center justify-between gap-4 px-4 py-3', stripeRowClass)}>
              <div>
                <div className="text-xs sm:text-sm font-medium text-foreground">{t('settingsWb.showScrollbarTitle')}</div>
                <div className="text-[11px] text-muted-foreground">{t('settingsWb.showScrollbarDesc')}</div>
              </div>
              <SwitchToggle
                checked={props.localShowScrollingBar}
                onToggle={() => props.setLocalShowScrollingBar(!props.localShowScrollingBar)}
                ariaLabel={t('settingsWb.showScrollbarTitle')}
              />
            </div>

            <div className={cn('flex items-center justify-between gap-4 px-4 py-3', stripeRowClass)}>
              <div>
                <div className="text-xs sm:text-sm font-medium text-foreground">{t('settingsWb.sidebarExpandedTitle')}</div>
                <div className="text-[11px] text-muted-foreground">{t('settingsWb.sidebarExpandedDesc')}</div>
              </div>
              <SwitchToggle
                checked={props.localSidebarDefaultExpanded}
                onToggle={() => props.setLocalSidebarDefaultExpanded(!props.localSidebarDefaultExpanded)}
                ariaLabel={t('settingsWb.sidebarExpandedTitle')}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'sounds') {
    const soundEvents: Array<{
      key: 'success' | 'error' | 'warning' | 'delete' | 'click' | 'navigation';
      label: string;
      val: string;
      set: (v: string) => void;
    }> = [
      { key: 'success', label: t('settingsWb.soundSuccess'), val: props.localSoundSuccess, set: props.setLocalSoundSuccess },
      { key: 'error', label: t('settingsWb.soundError'), val: props.localSoundError, set: props.setLocalSoundError },
      { key: 'warning', label: t('settingsWb.soundWarning'), val: props.localSoundWarning, set: props.setLocalSoundWarning },
      { key: 'delete', label: t('settingsWb.soundDelete'), val: props.localSoundDelete, set: props.setLocalSoundDelete },
      { key: 'click', label: t('settingsWb.soundClick'), val: props.localSoundClick, set: props.setLocalSoundClick },
      { key: 'navigation', label: t('settingsWb.soundNavigation'), val: props.localSoundNavigation, set: props.setLocalSoundNavigation },
    ];

    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settingsWb.soundsTitle')}
          subtitle={t('settingsWb.soundsSubtitle')}
          action={<SavePrimaryButton onClick={props.handleSaveSounds} label={t('settingsWb.saveAudio')} />}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-border bg-muted/20">
            <div>
              <div className="text-xs sm:text-sm font-medium text-foreground">{t('settingsWb.enableSoundsTitle')}</div>
              <div className="text-[11px] text-muted-foreground">{t('settingsWb.enableSoundsDesc')}</div>
            </div>
            <SwitchToggle
              checked={props.localSoundEnabled}
              onToggle={() => props.setLocalSoundEnabled(!props.localSoundEnabled)}
              ariaLabel={t('settingsWb.enableSoundsTitle')}
            />
          </div>

          <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground inline-flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-primary" />
                {t('settingsWb.mainVolume')}
              </span>
              <span className="font-bold tabular-nums text-primary">{Math.round(props.localSoundVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={props.localSoundVolume}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                props.setLocalSoundVolume(val);
                props.onSyncSoundsPreview(props.localSoundEnabled, val, props.localSoundScheme);
              }}
              className="w-full accent-primary cursor-pointer"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className={labelClass}>{t('settingsWb.activeAudioScheme')}</label>
          <div className="grid grid-cols-3 gap-2">
            {([
              { id: 'system', label: t('settingsWb.schemeProcedural') },
              { id: 'custom', label: t('settingsWb.schemeCustom') },
              { id: 'off', label: t('settingsWb.schemeMute') },
            ] as const).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  props.setLocalSoundScheme(mode.id);
                  props.onSyncSoundsPreview(props.localSoundEnabled, props.localSoundVolume, mode.id);
                }}
                className={cn(
                  'h-9 rounded-lg border text-xs font-semibold transition-colors cursor-pointer',
                  props.localSoundScheme === mode.id
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground'
                )}
              >
                {mode.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {props.localSoundScheme === 'system'
              ? t('settingsWb.schemeProceduralDesc')
              : props.localSoundScheme === 'custom'
                ? t('settingsWb.schemeCustomDesc')
                : t('settingsWb.schemeMuteDesc')}
          </p>
        </div>

        <div className="pt-4 border-t border-border space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('settingsWb.soundMappingTitle')}
          </h3>
          <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
            {soundEvents.map((item) => (
              <div key={item.key} className={cn('p-3.5 flex flex-col sm:flex-row sm:items-center gap-3', stripeRowClass)}>
                <div className="sm:w-44 shrink-0 text-xs font-medium text-foreground">{item.label}</div>
                <div className="flex-1 flex items-center gap-2">
                  <input
                    type="text"
                    disabled={props.localSoundScheme !== 'custom'}
                    value={item.val}
                    onChange={(e) => {
                      const val = e.target.value;
                      item.set(val);
                      props.onSyncSoundsPreview(props.localSoundEnabled, props.localSoundVolume, props.localSoundScheme, {
                        [item.key]: val,
                      });
                    }}
                    placeholder={
                      props.localSoundScheme === 'custom'
                        ? t('settingsWb.soundUrlPlaceholder')
                        : t('settingsWb.soundDefaultPlaceholder')
                    }
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => props.onPlaySoundTest(item.key)}
                    className="h-9 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium text-foreground inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>{t('settingsWb.playTest')}</span>
                  </button>
                  {props.localSoundScheme === 'custom' && item.val && (
                    <button
                      type="button"
                      onClick={() => {
                        item.set('');
                        props.onSyncSoundsPreview(props.localSoundEnabled, props.localSoundVolume, props.localSoundScheme, {
                          [item.key]: '',
                        });
                      }}
                      className="h-9 px-2.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-medium shrink-0 cursor-pointer"
                    >
                      {t('settingsWb.reset')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'voucher') {
    const voucherToggles = [
      {
        label: t('settings.showFreeQty'),
        desc: t('settings.showFreeQtyDesc'),
        checked: props.localShowFreeQty,
        onToggle: () => props.setLocalShowFreeQty(!props.localShowFreeQty),
      },
      {
        label: t('settings.showDiscPercent'),
        desc: t('settings.showDiscPercentDesc'),
        checked: props.localShowDiscPercent,
        onToggle: () => props.setLocalShowDiscPercent(!props.localShowDiscPercent),
      },
      {
        label: t('settings.showTaxPercent'),
        desc: t('settings.showTaxPercentDesc'),
        checked: props.localShowTaxPercent,
        onToggle: () => props.setLocalShowTaxPercent(!props.localShowTaxPercent),
      },
      {
        label: t('settingsWb.showCurrency'),
        desc: t('settingsWb.showCurrencyDesc'),
        checked: props.localShowCurrency,
        onToggle: () => props.setLocalShowCurrency(!props.localShowCurrency),
      },
      {
        label: t('settingsWb.showExRate'),
        desc: t('settingsWb.showExRateDesc'),
        checked: props.localShowExRate,
        onToggle: () => props.setLocalShowExRate(!props.localShowExRate),
      },
    ];

    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settings.voucherConfiguration')}
          subtitle={t('settingsWb.voucherSubtitle')}
          action={<SavePrimaryButton onClick={props.handleSaveVoucher} label={t('settings.save')} />}
        />

        <div className="max-w-md space-y-1.5">
          <label className={labelClass}>{t('settings.referenceNoFormat')}</label>
          <input
            type="text"
            value={props.localRefNoFormat}
            onChange={(e) => props.setLocalRefNoFormat(e.target.value)}
            placeholder="SAL/{YEAR}/{NO}"
            className={cn(inputClass, 'font-mono')}
          />
          <p className="text-[11px] text-muted-foreground">{t('settingsWb.refNoFormatHint')}</p>
        </div>

        <div className="pt-4 border-t border-border space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('settings.fieldVisibility')}
          </h3>
          <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
            {voucherToggles.map((item) => (
              <div key={item.label} className={cn('flex items-center justify-between gap-4 px-4 py-3', stripeRowClass)}>
                <div>
                  <div className="text-xs sm:text-sm font-medium text-foreground">{item.label}</div>
                  <div className="text-[11px] text-muted-foreground">{item.desc}</div>
                </div>
                <SwitchToggle checked={item.checked} onToggle={item.onToggle} ariaLabel={item.label} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'print') {
    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settings.printSettings')}
          subtitle={t('settingsWb.printSubtitle')}
          action={<SavePrimaryButton onClick={props.handleSavePrint} label={t('settings.save')} />}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-foreground">{t('settingsWb.printHeaderLabel')}</label>
              <SwitchToggle
                checked={props.localShowPrintHeader}
                onToggle={() => props.setLocalShowPrintHeader(!props.localShowPrintHeader)}
                ariaLabel={t('settingsWb.printHeaderLabel')}
              />
            </div>
            <input
              type="text"
              disabled={!props.localShowPrintHeader}
              value={props.localPrintHeader}
              onChange={(e) => props.setLocalPrintHeader(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-foreground">{t('common.phone')}</label>
              <SwitchToggle
                checked={props.localShowPrintPhone}
                onToggle={() => props.setLocalShowPrintPhone(!props.localShowPrintPhone)}
                ariaLabel={t('common.phone')}
              />
            </div>
            <input
              type="text"
              disabled={!props.localShowPrintPhone}
              value={props.localPrintPhone}
              onChange={(e) => props.setLocalPrintPhone(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-foreground">{t('common.email')}</label>
              <SwitchToggle
                checked={props.localShowPrintEmail}
                onToggle={() => props.setLocalShowPrintEmail(!props.localShowPrintEmail)}
                ariaLabel={t('common.email')}
              />
            </div>
            <input
              type="text"
              disabled={!props.localShowPrintEmail}
              value={props.localPrintEmail}
              onChange={(e) => props.setLocalPrintEmail(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-foreground">{t('common.website')}</label>
              <SwitchToggle
                checked={props.localShowPrintWebsite}
                onToggle={() => props.setLocalShowPrintWebsite(!props.localShowPrintWebsite)}
                ariaLabel={t('common.website')}
              />
            </div>
            <input
              type="text"
              disabled={!props.localShowPrintWebsite}
              value={props.localPrintWebsite}
              onChange={(e) => props.setLocalPrintWebsite(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="md:col-span-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-foreground">{t('settingsWb.printFooterLabel')}</label>
              <SwitchToggle
                checked={props.localShowPrintFooter}
                onToggle={() => props.setLocalShowPrintFooter(!props.localShowPrintFooter)}
                ariaLabel={t('settingsWb.printFooterLabel')}
              />
            </div>
            <textarea
              disabled={!props.localShowPrintFooter}
              value={props.localPrintFooter}
              onChange={(e) => props.setLocalPrintFooter(e.target.value)}
              rows={2}
              className={textareaClass}
            />
          </div>

          {props.voucherPrintLocationEnabled === true && (
            <div className="md:col-span-2 flex items-center justify-between gap-4 p-3 rounded-lg border border-border bg-muted/20">
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">
                  {language === 'bn'
                    ? 'আইটেমের নিচে "Location:" লাইন দেখান'
                    : 'Show "Location:" Line Under Item Name'}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {language === 'bn'
                    ? 'বন্ধ থাকলে ভাউচার প্রিন্ট ও PDF-এ আইটেমের নিচে গোডাউন/লোকেশন লাইন ছাপা হবে না।'
                    : 'When disabled, hides the godown/location subline beneath item names on voucher prints and PDFs.'}
                </p>
              </div>
              <SwitchToggle
                checked={props.localShowPrintItemLocation}
                onToggle={() => props.setLocalShowPrintItemLocation(!props.localShowPrintItemLocation)}
                ariaLabel={
                  language === 'bn'
                    ? 'আইটেমের নিচে Location দেখান'
                    : 'Show Location line under item name'
                }
              />
            </div>
          )}

          <div className="md:col-span-2 flex items-center justify-between gap-4 p-3 rounded-lg border border-border bg-muted/20">
            <div className="min-w-0">
              <p className="text-xs font-medium text-foreground">
                {t('settingsWb.showPrintItemDesc')}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {t('settingsWb.showPrintItemDescDesc')}
              </p>
            </div>
            <SwitchToggle
              checked={props.localShowPrintItemDescription}
              onToggle={() => props.setLocalShowPrintItemDescription(!props.localShowPrintItemDescription)}
              ariaLabel={t('settingsWb.showPrintItemDesc')}
            />
          </div>

          <div className="md:col-span-2 flex items-center justify-between gap-4 p-3 rounded-lg border border-border bg-muted/20">
            <div className="min-w-0">
              <p className="text-xs font-medium text-foreground">
                {t('settingsWb.showPrintNarration')}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {t('settingsWb.showPrintNarrationDesc')}
              </p>
            </div>
            <SwitchToggle
              checked={props.localShowPrintNarration}
              onToggle={() => props.setLocalShowPrintNarration(!props.localShowPrintNarration)}
              ariaLabel={t('settingsWb.showPrintNarration')}
            />
          </div>
        </div>

        {/* Signatures */}
        <div className="pt-5 border-t border-border space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('settingsWb.signatureSection')}
            </h3>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">{t('settingsWb.signatureAlignment')}:</span>
              <select
                value={props.localSignatureAlignment}
                onChange={(e) => props.setLocalSignatureAlignment(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:border-primary"
              >
                <option value="spread">{t('settingsWb.alignSpread')}</option>
                <option value="left">{t('settingsWb.alignLeft')}</option>
                <option value="center">{t('settingsWb.alignCenter')}</option>
                <option value="right">{t('settingsWb.alignRight')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                label: t('settingsWb.signature1'),
                val: props.localPrintSignature1,
                setVal: props.setLocalPrintSignature1,
                show: props.localShowSignature1,
                toggle: () => props.setLocalShowSignature1(!props.localShowSignature1),
              },
              {
                label: t('settingsWb.signature2'),
                val: props.localPrintSignature2,
                setVal: props.setLocalPrintSignature2,
                show: props.localShowSignature2,
                toggle: () => props.setLocalShowSignature2(!props.localShowSignature2),
              },
              {
                label: t('settingsWb.signature3'),
                val: props.localPrintSignature3,
                setVal: props.setLocalPrintSignature3,
                show: props.localShowSignature3,
                toggle: () => props.setLocalShowSignature3(!props.localShowSignature3),
              },
            ].map((sig) => (
              <div key={sig.label} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-foreground">{sig.label}</label>
                  <SwitchToggle checked={sig.show} onToggle={sig.toggle} ariaLabel={sig.label} />
                </div>
                <input
                  type="text"
                  disabled={!sig.show}
                  value={sig.val}
                  onChange={(e) => sig.setVal(e.target.value)}
                  className={inputClass}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Clean Document Print Preview */}
        <div className="pt-5 border-t border-border space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Printer className="w-3.5 h-3.5" />
            <span>{t('settingsWb.printPreviewTitle')}</span>
          </div>
          <div className="p-6 rounded-xl border border-border bg-white text-slate-900 max-w-lg mx-auto shadow-2xs">
            <div className="text-center border-b border-slate-200 pb-3 mb-3">
              <h4 className="text-base font-bold uppercase tracking-tight">{props.localCompanyName || 'Company Name'}</h4>
              {props.localCompanyAddress && (
                <p className="text-[11px] text-slate-600 whitespace-pre-line mt-0.5">{props.localCompanyAddress}</p>
              )}
              <p className="text-[10px] text-slate-500 mt-1">
                {[
                  props.localShowPrintPhone && props.localPrintPhone ? `${t('common.phone')}: ${props.localPrintPhone}` : '',
                  props.localShowPrintEmail && props.localPrintEmail ? `${t('common.email')}: ${props.localPrintEmail}` : '',
                  props.localShowPrintWebsite && props.localPrintWebsite ? props.localPrintWebsite : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {props.localShowPrintHeader && props.localPrintHeader && (
                <div className="mt-2 pt-1.5 border-t border-slate-100 text-[11px] font-medium text-slate-600">
                  {props.localPrintHeader}
                </div>
              )}
            </div>

            <div className="h-16 border border-dashed border-slate-200 rounded-md flex items-center justify-center text-[11px] text-slate-400">
              {t('settingsWb.voucherContentArea')}
            </div>

            <div
              className={cn(
                'mt-7 flex text-[10px] font-semibold text-slate-700',
                props.localSignatureAlignment === 'spread'
                  ? 'justify-between'
                  : props.localSignatureAlignment === 'left'
                    ? 'justify-start gap-8'
                    : props.localSignatureAlignment === 'center'
                      ? 'justify-center gap-8'
                      : 'justify-end gap-8'
              )}
            >
              {props.localShowSignature1 && (
                <div className="border-t border-slate-400 pt-1 min-w-[80px] text-center">{props.localPrintSignature1}</div>
              )}
              {props.localShowSignature2 && (
                <div className="border-t border-slate-400 pt-1 min-w-[80px] text-center">{props.localPrintSignature2}</div>
              )}
              {props.localShowSignature3 && (
                <div className="border-t border-slate-400 pt-1 min-w-[80px] text-center">{props.localPrintSignature3}</div>
              )}
            </div>

            {props.localShowPrintFooter && props.localPrintFooter && (
              <div className="mt-4 pt-2 border-t border-slate-200 text-center text-[10px] text-slate-500">
                {props.localPrintFooter}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'reports') {
    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settings.reportSettings')}
          subtitle={t('settingsWb.reportsSubtitle')}
          action={<SavePrimaryButton onClick={props.handleSaveGeneral} label={t('settings.save')} />}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          <div>
            <label className={labelClass}>{t('settings.reportLayoutStyle')}</label>
            <select
              value={props.localReportLayout}
              onChange={(e) => props.setLocalReportLayout(e.target.value)}
              className={selectClass}
            >
              <option value="Layout 1">{t('settingsWb.layoutStandard')}</option>
              <option value="Layout 2">{t('settingsWb.layoutTally')}</option>
            </select>
            <p className="text-[11px] text-muted-foreground mt-1.5">{t('common.reportLayoutDesc')}</p>
          </div>

          <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-3">
            <div className="text-xs font-semibold text-foreground">{t('settingsWb.launchVisualDesigner')}</div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">{t('settingsWb.visualDesignerHint')}</p>
            <button
              type="button"
              onClick={props.onOpenReportBuilder}
              className="h-9 px-4 rounded-lg bg-primary/10 hover:bg-primary text-primary hover:text-primary-foreground border border-primary/25 text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Layout className="w-4 h-4" />
              <span>{t('settingsWb.launchVisualDesigner')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'features') {
    const modules = [
      { id: 'enableTax', label: t('settingsWb.feat.tax'), desc: t('settingsWb.moduleTaxDesc'), enabled: props.enableTax },
      { id: 'enableCRM', label: t('settingsWb.feat.crm'), desc: t('settingsWb.moduleCrmDesc'), enabled: props.enableCRM },
      { id: 'enableSupplyChain', label: t('settingsWb.feat.scm'), desc: t('settingsWb.moduleSupplyDesc'), enabled: props.enableSupplyChain },
      { id: 'enableInventory', label: t('settingsWb.feat.inv_adv'), desc: t('settingsWb.moduleInventoryDesc'), enabled: props.enableInventory },
      { id: 'enableDataExport', label: t('settingsWb.feat.data'), desc: t('settingsWb.moduleDataDesc'), enabled: props.enableDataExport },
      { id: 'enableAI', label: t('settingsWb.feat.ai'), desc: t('settingsWb.moduleAiDesc'), enabled: props.enableAI },
    ];

    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settings.f11Features')}
          subtitle={t('settingsWb.featuresSubtitle')}
        />

        <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
          {modules.map((mod) => (
            <div key={mod.id} className={cn('flex items-center justify-between gap-4 px-4 py-3.5', stripeRowClass)}>
              <div>
                <div className="text-xs sm:text-sm font-semibold text-foreground">{mod.label}</div>
                <div className="text-[11px] text-muted-foreground mt-0.5">{mod.desc}</div>
              </div>
              <SwitchToggle
                checked={mod.enabled}
                onToggle={() => props.onToggleSettingModule(mod.id, !mod.enabled)}
                ariaLabel={mod.label}
              />
            </div>
          ))}
        </div>

        {props.companyFeatures.length > 0 && (
          <div className="pt-4 border-t border-border space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('settingsWb.additionalCompanyFeatures')}
            </h3>
            <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
              {props.companyFeatures.map((f) => (
                <div key={f.id} className={cn('flex items-center justify-between gap-4 px-4 py-3', stripeRowClass)}>
                  <span className="text-xs sm:text-sm font-medium text-foreground">{f.label}</span>
                  <SwitchToggle
                    checked={f.enabled}
                    onToggle={() => props.onToggleCompanyFeature(f.id)}
                    ariaLabel={f.label}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (activeTab === 'security') {
    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settings.security')}
          subtitle={t('settingsWb.securitySubtitle')}
        />

        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center gap-3">
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">{t('settingsWb.securityAdvisory')}</p>
        </div>

        <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
          <div className={cn('flex items-center justify-between gap-4 px-4 py-3.5', stripeRowClass)}>
            <div>
              <div className="text-xs sm:text-sm font-semibold text-foreground">{t('settingsWb.tallyVaultTitle')}</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">{t('settingsWb.tallyVaultDesc')}</div>
            </div>
            <SwitchToggle
              checked={props.localTallyVaultEnabled}
              onToggle={props.handleToggleTallyVault}
              ariaLabel={t('settingsWb.tallyVaultTitle')}
            />
          </div>

          <div className={cn('flex items-center justify-between gap-4 px-4 py-3.5', stripeRowClass)}>
            <div>
              <div className="text-xs sm:text-sm font-semibold text-foreground">{t('settingsWb.securityControlTitle')}</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">{t('settingsWb.securityControlDesc')}</div>
            </div>
            <SwitchToggle
              checked={props.localSecurityControlEnabled}
              onToggle={props.handleToggleSecurityControl}
              ariaLabel={t('settingsWb.securityControlTitle')}
            />
          </div>
        </div>

        <div className="pt-4 border-t border-border space-y-3">
          <div>
            <h3 className="text-xs sm:text-sm font-semibold text-foreground">{t('settingsWb.accountActionsTitle')}</h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">{t('settingsWb.accountActionsDesc')}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={props.handleChangePassword}
              className="h-9 px-4 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Shield className="w-3.5 h-3.5 text-primary" />
              <span>{t('settingsWb.changePasswordBtn')}</span>
            </button>
            <button
              type="button"
              onClick={props.onOpenDeleteAccountModal}
              disabled={!props.canDeleteAccount}
              className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('settingsWb.deleteAccountBtn')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'subscription') {
    const plan = props.resolvedPlan;
    const statusKey =
      props.companySubscriptionStatus === 'trial'
        ? 'subscription.trial'
        : props.companySubscriptionStatus === 'inactive'
          ? 'subscription.inactive'
          : 'subscription.active';

    const limitCards = plan
      ? [
          { key: 'vouchers', label: t('common.vouchers') },
          { key: 'users', label: t('common.users') },
          { key: 'items', label: t('common.items') },
          { key: 'godowns', label: t('common.godowns') },
        ].map((item) => {
          const customVal = props.companyCustomLimits?.[item.key];
          const rawVal = customVal ?? (plan.limits as any)?.[item.key];
          const numVal = rawVal === undefined || rawVal === null || Number.isNaN(Number(rawVal)) ? -1 : Number(rawVal);
          return {
            ...item,
            isCustom: customVal !== undefined,
            displayValue: numVal === -1 ? t('subscription.unlimited') : formatNumber(numVal),
          };
        })
      : [];

    const multiCurrencyEnabled = Boolean(props.companyCustomLimits?.multiCurrency ?? plan?.limits?.multiCurrency);
    const rolePermEnabled = Boolean(props.companyCustomLimits?.rolePermissions ?? plan?.limits?.rolePermissions);

    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('nav.subscription')}
          subtitle={t('settingsWb.subscriptionSubtitle')}
          action={
            <Link
              to="/subscription"
              className="h-8 px-3.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors"
            >
              <span>{t('settingsWb.managePlansBtn')}</span>
            </Link>
          }
        />

        {plan ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 space-y-5">
              {/* Active Plan Header & Limits */}
              <div className="p-5 rounded-xl border border-border bg-muted/15 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div
                      className={cn(
                        'w-11 h-11 rounded-xl flex items-center justify-center shrink-0',
                        plan.tier <= 1
                          ? 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          : plan.tier === 2
                            ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                            : plan.tier === 3
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-primary/15 text-primary'
                      )}
                    >
                      <Zap className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-lg font-bold text-foreground">{plan.name}</h3>
                        <span
                          className={cn(
                            'text-[11px] font-semibold px-2 py-0.5 rounded-md',
                            props.companySubscriptionStatus === 'inactive'
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : props.companySubscriptionStatus === 'trial'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          )}
                        >
                          {t(statusKey)}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{plan.description}</p>
                    </div>
                  </div>

                  <div className="text-right text-xs text-muted-foreground space-y-0.5">
                    <div>
                      {t('settingsWb.billingCycleLabel')}:{' '}
                      <span className="font-semibold text-foreground">
                        {props.companyPlanType === 'yearly' ? t('subscription.yearly') : t('subscription.monthly')}
                      </span>
                    </div>
                    {props.companySubscriptionPeriodText && (
                      <div>
                        {t('subscription.subscriptionPeriod')}:{' '}
                        <span className="font-semibold text-foreground tabular-nums">
                          {props.companySubscriptionPeriodText}
                        </span>
                      </div>
                    )}
                    <div>
                      {t('subscription.expiryDate')}:{' '}
                      <span className="font-semibold text-foreground tabular-nums">{props.companyExpiryText}</span>
                    </div>
                    {props.companyRemainingDaysText && (
                      <div>
                        {t('subscription.remainingDays')}:{' '}
                        <span
                          className={cn(
                            'font-semibold tabular-nums',
                            props.companyRemainingDays !== null && props.companyRemainingDays !== undefined
                              ? props.companyRemainingDays < 0
                                ? 'text-rose-500'
                                : props.companyRemainingDays <= 7
                                  ? 'text-amber-500'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              : 'text-foreground'
                          )}
                        >
                          {props.companyRemainingDaysText}
                        </span>
                      </div>
                    )}
                    {props.companyCreatedText && (
                      <div>
                        {t('subscription.companyCreated')}:{' '}
                        <span className="font-semibold text-foreground tabular-nums">{props.companyCreatedText}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-border">
                  {limitCards.map((item) => (
                    <div key={item.key} className="p-3 rounded-lg border border-border bg-card space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] text-muted-foreground font-medium">{item.label}</span>
                        {item.isCustom && (
                          <span className="text-[10px] font-semibold text-primary">{t('settingsWb.customOverrideTag')}</span>
                        )}
                      </div>
                      <div className="text-base font-bold text-foreground tabular-nums">{item.displayValue}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Included Features */}
              <div className="p-5 rounded-xl border border-border bg-card space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t('subscription.featuresIncluded')}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {props.subscriptionFeaturesList.map((feat) => (
                    <div key={feat.id} className="flex items-center gap-2 text-xs sm:text-sm text-foreground">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{feat.label}</span>
                    </div>
                  ))}
                  {multiCurrencyEnabled && (
                    <div className="flex items-center gap-2 text-xs sm:text-sm text-foreground">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{t('subscription.multiCurrency')}</span>
                    </div>
                  )}
                  {rolePermEnabled && (
                    <div className="flex items-center gap-2 text-xs sm:text-sm text-foreground">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{t('subscription.rolePermissions')}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Support & Upgrade Column */}
            <div className="lg:col-span-4 space-y-4">
              <div className="p-5 rounded-xl border border-border bg-card space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t('settingsWb.supportServices')}
                </h4>
                <div className="divide-y divide-border text-xs">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t('settingsWb.supportType')}</span>
                    <span className="font-semibold text-foreground">
                      {plan.supportType || 'Email'} ({plan.supportHours || '24/7'})
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t('settingsWb.setupFee')}</span>
                    <span className="font-semibold text-foreground tabular-nums">
                      {plan.setupFee && plan.setupFee > 0
                        ? `${props.localBaseCurrencySymbol}${formatNumber(plan.setupFee)}`
                        : t('settingsWb.freeLabel')}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t('settingsWb.training')}</span>
                    <span className={cn('font-semibold', plan.trainingIncluded ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground')}>
                      {plan.trainingIncluded ? t('settingsWb.included') : t('settingsWb.notIncluded')}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t('settingsWb.customDomain')}</span>
                    <span className={cn('font-semibold', plan.customDomain ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground')}>
                      {plan.customDomain ? t('settingsWb.supported') : t('settingsWb.notSupported')}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t('settingsWb.customReports')}</span>
                    <span className={cn('font-semibold', plan.customReports ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground')}>
                      {plan.customReports ? t('settingsWb.available') : t('settingsWb.notAvailable')}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t('settingsWb.apiAccess')}</span>
                    <span className={cn('font-semibold', plan.apiAccess ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground')}>
                      {plan.apiAccess ? t('settingsWb.enabled') : t('settingsWb.disabled')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-5 rounded-xl bg-primary text-primary-foreground space-y-3">
                <div className="text-sm font-bold">{t('settingsWb.upgradeBannerTitle')}</div>
                <p className="text-xs opacity-90 leading-relaxed">{t('settingsWb.upgradeBannerDesc')}</p>
                <Link
                  to="/subscription"
                  className="block w-full py-2.5 rounded-lg bg-white text-slate-900 text-center text-xs font-bold hover:bg-slate-100 transition-colors"
                >
                  {t('settingsWb.viewAllPlans')}
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-10 rounded-xl border border-border bg-muted/15 text-center space-y-4">
            <CreditCard className="w-10 h-10 text-muted-foreground/40 mx-auto" />
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="text-base font-bold text-foreground">{t('settingsWb.noPlanTitle')}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">{t('settingsWb.noPlanDesc')}</p>
            </div>
            <Link
              to="/subscription"
              className="inline-flex items-center justify-center h-9 px-5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors"
            >
              {t('settingsWb.choosePlan')}
            </Link>
          </div>
        )}
      </div>
    );
  }

  if (activeTab === 'notifications') {
    const alertItems = [
      { key: 'largeTransactionAlert', label: t('settingsWb.alertLargeTx'), defaultVal: true },
      { key: 'dailySummaryReport', label: t('settingsWb.alertDailySummary'), defaultVal: false },
      { key: 'reorderLevelAlert', label: t('settingsWb.alertReorder'), defaultVal: true },
      { key: 'systemUpdateAlert', label: t('settingsWb.alertSystemUpdates'), defaultVal: true },
    ] as const;

    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settings.notifications')}
          subtitle={t('settingsWb.notificationsSubtitle')}
          action={<SavePrimaryButton onClick={props.handleSaveNotifications} label={t('settings.save')} />}
        />

        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('settingsWb.toastMessagesTitle')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>{t('settingsWb.voucherSavedMsg')}</label>
              <input
                type="text"
                value={props.localNotifications.voucherSaved || ''}
                onChange={(e) => props.setLocalNotifications({ ...props.localNotifications, voucherSaved: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>{t('settingsWb.ledgerCreatedMsg')}</label>
              <input
                type="text"
                value={props.localNotifications.ledgerCreated || ''}
                onChange={(e) => props.setLocalNotifications({ ...props.localNotifications, ledgerCreated: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>{t('settingsWb.itemCreatedMsg')}</label>
              <input
                type="text"
                value={props.localNotifications.itemCreated || ''}
                onChange={(e) => props.setLocalNotifications({ ...props.localNotifications, itemCreated: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>{t('settingsWb.settingsUpdatedMsg')}</label>
              <input
                type="text"
                value={props.localNotifications.settingsUpdated || ''}
                onChange={(e) => props.setLocalNotifications({ ...props.localNotifications, settingsUpdated: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        <div className="pt-5 border-t border-border space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('settingsWb.systemAlertsTitle')}
            </h3>
            <button
              type="button"
              onClick={props.handleSaveNotifications}
              className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-primary" />
              <span>{t('settingsWb.saveSystemAlerts')}</span>
            </button>
          </div>
          <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
            {alertItems.map((item) => {
              const isOn = props.localNotifications?.[item.key] ?? item.defaultVal;
              return (
                <div key={item.key} className={cn('flex items-center justify-between gap-4 px-4 py-3', stripeRowClass)}>
                  <span className="text-xs sm:text-sm font-medium text-foreground">{item.label}</span>
                  <SwitchToggle
                    checked={Boolean(isOn)}
                    onToggle={() =>
                      props.setLocalNotifications((prev: any) => ({
                        ...prev,
                        [item.key]: !isOn,
                      }))
                    }
                    ariaLabel={item.label}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'whatsapp') {
    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settings.whatsappTemplates')}
          subtitle={t('settingsWb.whatsappSubtitle')}
          action={<SavePrimaryButton onClick={props.handleSaveWhatsApp} label={t('settingsWb.saveTemplates')} />}
        />

        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-3">
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-amber-800 dark:text-amber-300">{t('settingsWb.availableShortcodes')}:</div>
            <div className="font-mono text-[11px] text-amber-700 dark:text-amber-400 break-all">
              {'{{companyName}}, {{voucherNo}}, {{date}}, {{currency}}, {{totalAmount}}, {{narration}}, {{vType}}'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.entries(props.localWhatsappTemplates).map(([key, value]) => (
            <div key={key} className="space-y-1.5">
              <label className={labelClass}>{t('settingsWb.voucherTemplateLabel', { type: key })}</label>
                <textarea
                  value={String(value ?? '')}
                  onChange={(e) =>
                    props.setLocalWhatsappTemplates({
                      ...props.localWhatsappTemplates,
                      [key]: e.target.value,
                    })
                  }
                rows={4}
                className={textareaClass}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (activeTab === 'shortcuts') {
    const shortcutsList = [
      { key: 'Alt + G', action: t('settingsWb.sc.goTo') },
      { key: 'Alt + C', action: t('settingsWb.sc.createMaster') },
      { key: 'Alt + A', action: t('settingsWb.sc.alterMaster') },
      { key: 'F1', action: t('settingsWb.sc.help') },
      { key: 'F2', action: t('settingsWb.sc.changeDate') },
      { key: 'F3', action: t('settingsWb.sc.selectCompany') },
      { key: 'F4', action: t('settingsWb.sc.contra') },
      { key: 'F5', action: t('settingsWb.sc.payment') },
      { key: 'F6', action: t('settingsWb.sc.receipt') },
      { key: 'F7', action: t('settingsWb.sc.journal') },
      { key: 'F8', action: t('settingsWb.sc.sales') },
      { key: 'F9', action: t('settingsWb.sc.purchase') },
      { key: 'Ctrl + P', action: t('settingsWb.sc.print') },
      { key: 'Ctrl + E', action: t('settingsWb.sc.export') },
    ];

    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settings.shortcuts')}
          subtitle={t('settingsWb.shortcutsSubtitle')}
        />

        <div className="border border-border rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead className="bg-muted/50 border-b border-border text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5" style={{ verticalAlign: 'middle' }}>{t('settingsWb.colShortcutAction')}</th>
                <th className="px-4 py-2.5 text-right" style={{ verticalAlign: 'middle' }}>{t('settingsWb.colShortcutKey')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs sm:text-sm">
              {shortcutsList.map((s) => (
                <tr key={s.key} className={cn('hover:bg-muted/40 transition-colors', stripeRowClass)}>
                  <td className="px-4 py-2.5 font-medium text-foreground" style={{ verticalAlign: 'middle' }}>
                    {s.action}
                  </td>
                  <td className="px-4 py-2.5 text-right" style={{ verticalAlign: 'middle' }}>
                    <kbd className="inline-block px-2.5 py-1 rounded-md bg-muted border border-border font-mono text-xs font-semibold text-foreground">
                      {s.key}
                    </kbd>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-3.5 rounded-xl bg-primary/10 border border-primary/20 flex items-center gap-3 text-xs text-foreground">
          <Keyboard className="w-4 h-4 text-primary shrink-0" />
          <span>{t('settingsWb.shortcutsTip')}</span>
        </div>
      </div>
    );
  }

  if (activeTab === 'backup') {
    return (
      <div className={cardShellClass}>
        <SectionHeader
          title={t('settings.backupExport')}
          subtitle={t('settingsWb.backupSubtitle')}
        />

        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-3">
          <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {t('settingsWb.backupReadyTitle')}
            </div>
            <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400/90 mt-0.5">
              {t('settingsWb.backupReadyDesc')}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={props.handleDownloadJsonBackup}
            className="p-4 rounded-xl border border-border bg-muted/20 hover:bg-muted/40 text-left space-y-2 transition-colors cursor-pointer"
          >
            <Download className="w-5 h-5 text-primary" />
            <div className="text-xs sm:text-sm font-semibold text-foreground">{t('settingsWb.manualBackupJson')}</div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">{t('settingsWb.manualBackupJsonDesc')}</p>
          </button>

          <button
            type="button"
            onClick={props.handleDownloadExcelBackup}
            className="p-4 rounded-xl border border-border bg-muted/20 hover:bg-muted/40 text-left space-y-2 transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <div className="text-xs sm:text-sm font-semibold text-foreground">{t('settingsWb.manualBackupExcel')}</div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">{t('settingsWb.manualBackupExcelDesc')}</p>
          </button>

          <button
            type="button"
            onClick={props.onTriggerRestoreUpload}
            className="p-4 rounded-xl border border-border bg-muted/20 hover:bg-muted/40 text-left space-y-2 transition-colors cursor-pointer"
          >
            <Upload className="w-5 h-5 text-amber-500" />
            <div className="text-xs sm:text-sm font-semibold text-foreground">{t('settingsWb.restoreBackup')}</div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">{t('settingsWb.restoreBackupDesc')}</p>
          </button>
        </div>

        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
            {t('settingsWb.restoreSettingsOnlyWarning')}
          </p>
        </div>

        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('settingsWb.exportHistory')}
            </h3>
            {props.backupHistory.length > 0 && (
              <button
                type="button"
                onClick={props.handleClearBackupHistory}
                className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                {t('settingsWb.clearHistory')}
              </button>
            )}
          </div>

          <div className="border border-border rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-muted/50 border-b border-border text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5" style={{ verticalAlign: 'middle' }}>{t('settingsWb.colDate')}</th>
                  <th className="px-4 py-2.5" style={{ verticalAlign: 'middle' }}>{t('settingsWb.colType')}</th>
                  <th className="px-4 py-2.5" style={{ verticalAlign: 'middle' }}>{t('settingsWb.colFormat')}</th>
                  <th className="px-4 py-2.5 text-right" style={{ verticalAlign: 'middle' }}>{t('settingsWb.colStatus')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {props.backupHistory.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                      {t('settingsWb.noBackupHistory')}
                    </td>
                  </tr>
                ) : (
                  props.backupHistory.map((item) => (
                    <tr key={item.id} className={cn('hover:bg-muted/40 transition-colors', stripeRowClass)}>
                      <td className="px-4 py-2.5 text-muted-foreground tabular-nums" style={{ verticalAlign: 'middle' }}>
                        {item.timestamp}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-foreground" style={{ verticalAlign: 'middle' }}>
                        {item.type}
                        {item.detail ? <span className="text-[11px] text-muted-foreground ml-1.5">({item.detail})</span> : null}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-foreground" style={{ verticalAlign: 'middle' }}>
                        {item.format}
                      </td>
                      <td className="px-4 py-2.5 text-right text-emerald-600 dark:text-emerald-400 font-semibold" style={{ verticalAlign: 'middle' }}>
                        {item.status === 'Success' ? t('settingsWb.statusSuccess') : item.status}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // integrations
  const whatsappConfigured = Object.keys(props.localWhatsappTemplates || {}).length > 0;
  const smtpConfigured = Boolean(props.localSmtp.enabled && props.localSmtp.host);

  return (
    <div className={cardShellClass}>
      <SectionHeader
        title={t('settings.integrations')}
        subtitle={t('settingsWb.integrationsSubtitle')}
      />

      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t('settingsWb.commChannels')}
        </h3>
        <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
          <div className={cn('p-4 flex items-center justify-between gap-4', stripeRowClass)}>
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs sm:text-sm font-semibold text-foreground truncate">
                    {t('settingsWb.whatsappCardTitle')}
                  </span>
                  <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    · {whatsappConfigured ? t('settingsWb.configured') : t('settingsWb.notConfigured')}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground truncate">{t('settingsWb.whatsappCardDesc')}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => props.setActiveTab('whatsapp')}
              className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground shrink-0 cursor-pointer transition-colors"
            >
              {t('settingsWb.configureBtn')}
            </button>
          </div>

          <div className={cn('p-4 flex items-center justify-between gap-4', stripeRowClass)}>
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs sm:text-sm font-semibold text-foreground truncate">
                    {t('settingsWb.smtpCardTitle')}
                  </span>
                  <span
                    className={cn(
                      'text-[11px] font-medium',
                      smtpConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
                    )}
                  >
                    · {smtpConfigured ? t('settingsWb.configured') : t('settingsWb.notConfigured')}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground truncate">
                  {smtpConfigured
                    ? `${props.localSmtp.host}:${props.localSmtp.port}${props.localSmtp.user ? ` (${props.localSmtp.user})` : ''}`
                    : t('settingsWb.smtpCardDesc')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={props.setOpenSmtpModal}
              className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground shrink-0 cursor-pointer transition-colors"
            >
              {t('settingsWb.configureBtn')}
            </button>
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-border space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t('settingsWb.thirdPartyServices')}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-border bg-muted/15 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-semibold text-foreground inline-flex items-center gap-2">
                <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                {t('settingsWb.driveCardTitle')}
              </span>
              <span
                className={cn(
                  'text-[11px] font-semibold',
                  props.localDrive.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
                )}
              >
                {props.localDrive.enabled ? t('settingsWb.connected') : t('settingsWb.disconnected')}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {props.localDrive.enabled
                ? t('settingsWb.driveTargetFolder', { folder: props.localDrive.folder })
                : t('settingsWb.driveCardDesc')}
            </p>
            <button
              type="button"
              onClick={props.setOpenDriveModal}
              className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground cursor-pointer transition-colors"
            >
              {t('settingsWb.configureBtn')}
            </button>
          </div>

          <div className="p-4 rounded-xl border border-border bg-muted/15 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-semibold text-foreground inline-flex items-center gap-2">
                <Globe className="w-4 h-4 text-primary" />
                {t('settingsWb.smsCardTitle')}
              </span>
              <span
                className={cn(
                  'text-[11px] font-semibold',
                  props.localSms.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
                )}
              >
                {props.localSms.enabled ? t('settingsWb.connected') : t('settingsWb.disconnected')}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {props.localSms.enabled
                ? `${props.localSms.provider}${props.localSms.senderId ? ` · ${props.localSms.senderId}` : ''}`
                : t('settingsWb.smsCardDesc')}
            </p>
            <button
              type="button"
              onClick={props.setOpenSmsModal}
              className="h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground cursor-pointer transition-colors"
            >
              {t('settingsWb.configureBtn')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
