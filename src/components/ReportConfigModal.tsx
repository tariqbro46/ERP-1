import React from 'react';
import { Check, Layout, SlidersHorizontal, Eye, Palette } from 'lucide-react';
import { ReportConfig } from '../types';
import { ReportBuilderModal } from './ReportBuilderModal';
import { useLanguage } from '../contexts/LanguageContext';
import { cn } from '../lib/utils';
import { EnterpriseModal } from './ui/EnterpriseModal';

interface ReportConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: ReportConfig;
  onSave: (config: ReportConfig) => void;
  title: string;
}

const Toggle = ({
  label,
  value,
  onChange,
  disabled = false,
  statusHighlight = false,
  onText = 'ON',
  offText = 'OFF',
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  statusHighlight?: boolean;
  onText?: string;
  offText?: string;
}) => (
  <div
    onClick={() => !disabled && onChange(!value)}
    className={cn(
      'flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border transition-colors',
      disabled
        ? 'opacity-45 cursor-not-allowed bg-muted/20 border-border/50'
        : 'cursor-pointer border-border/70 bg-background/60 hover:bg-muted/50'
    )}
  >
    <div className="flex items-center gap-2 min-w-0">
      <span className="text-xs sm:text-sm font-medium text-foreground truncate">{label}</span>
      {statusHighlight && (
        <span
          className={cn(
            'text-[10px] tracking-wide shrink-0',
            value
              ? 'px-1.5 py-0.5 rounded font-bold bg-emerald-600 text-white'
              : 'font-normal text-muted-foreground'
          )}
        >
          {value ? onText : offText}
        </span>
      )}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={value}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!value);
      }}
      className={cn(
        'relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors focus:outline-none',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        value ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
      )}
    >
      <span
        className={cn(
          'inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform',
          value ? 'translate-x-5' : 'translate-x-1'
        )}
      />
    </button>
  </div>
);

export function ReportConfigModal({
  isOpen,
  onClose,
  config,
  onSave,
  title,
}: ReportConfigModalProps) {
  const { t } = useLanguage();
  const [localConfig, setLocalConfig] = React.useState<ReportConfig>(config);
  const [isBuilderOpen, setIsBuilderOpen] = React.useState(false);

  React.useEffect(() => {
    setLocalConfig(config);
  }, [config, isOpen]);

  const handleChange = (key: keyof ReportConfig, value: any) => {
    setLocalConfig((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <>
      <EnterpriseModal
        isOpen={isOpen}
        onClose={onClose}
        size="xl"
        title={t('reportConfig.title', { title })}
        subtitle={t('reportConfig.subtitle')}
        icon={<SlidersHorizontal className="w-4 h-4 text-primary" />}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => onSave(localConfig)}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <Check className="h-4 w-4" />
              <span>{t('reportConfig.saveConfiguration')}</span>
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Left Column: Display & Voucher Content */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 pb-1.5 border-b border-border/70">
              <Eye className="w-3.5 h-3.5 text-primary" />
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {t('reportConfig.displayContentDetails')}
              </h3>
            </div>

            <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-border/70 bg-background/60">
              <span className="text-xs sm:text-sm font-medium text-foreground">
                {t('reportConfig.formatOfReport')}
              </span>
              <select
                value={localConfig.format}
                onChange={(e) => handleChange('format', e.target.value as any)}
                className="text-xs sm:text-sm font-medium bg-card text-foreground border border-border rounded-lg px-2.5 py-1.5 outline-none focus:border-primary cursor-pointer"
              >
                <option value="Condensed">{t('reportConfig.formatCondensed')}</option>
                <option value="Detailed">{t('reportConfig.formatDetailed')}</option>
              </select>
            </div>

            <Toggle
              label={t('reportConfig.showNarration')}
              value={localConfig.showNarration}
              onChange={(v) => handleChange('showNarration', v)}
            />

            <Toggle
              label={t('reportConfig.showInventoryDetails')}
              value={localConfig.showInventoryDetails}
              onChange={(v) => handleChange('showInventoryDetails', v)}
              disabled={localConfig.format !== 'Detailed'}
            />

            <Toggle
              label={t('reportConfig.showStockDescriptions')}
              value={localConfig.showStockDescriptions}
              onChange={(v) => handleChange('showStockDescriptions', v)}
              disabled={localConfig.format !== 'Detailed' || !localConfig.showInventoryDetails}
            />

            <Toggle
              label={t('reportConfig.showPaymentMode')}
              value={localConfig.showPaymentMode}
              onChange={(v) => handleChange('showPaymentMode', v)}
              disabled={localConfig.format !== 'Detailed'}
            />

            <Toggle
              label={t('reportConfig.showBankDetails')}
              value={localConfig.showBankDetails}
              onChange={(v) => handleChange('showBankDetails', v)}
              disabled={localConfig.format !== 'Detailed' || !localConfig.showPaymentMode}
            />

            <Toggle
              label={t('reportConfig.showCostCentre')}
              value={localConfig.showCostCentre}
              onChange={(v) => handleChange('showCostCentre', v)}
              disabled={localConfig.format !== 'Detailed'}
            />
          </div>

          {/* Right Column: Formatting, Sorting & Appearance */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 pb-1.5 border-b border-border/70">
              <Palette className="w-3.5 h-3.5 text-primary" />
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {t('reportConfig.formattingAppearance')}
              </h3>
            </div>

            <Toggle
              label={t('wb.stripeView')}
              value={localConfig.enableStripeView}
              onChange={(v) => handleChange('enableStripeView', v)}
              statusHighlight
              onText={t('wb.on')}
              offText={t('wb.off')}
            />

            <Toggle
              label={t('reportConfig.showEnteredBy')}
              value={localConfig.showEnteredBy}
              onChange={(v) => handleChange('showEnteredBy', v)}
            />

            <Toggle
              label={t('reportConfig.showRunningBalance')}
              value={localConfig.showRunningBalance}
              onChange={(v) => handleChange('showRunningBalance', v)}
            />

            <div className="flex flex-col gap-1.5 px-3 py-2.5 rounded-xl border border-border/70 bg-background/60">
              <span className="text-xs sm:text-sm font-medium text-foreground">
                {t('reportConfig.ledgerDisplayName')}
              </span>
              <select
                value={localConfig.ledgerDisplayName}
                onChange={(e) => handleChange('ledgerDisplayName', e.target.value as any)}
                className="text-xs sm:text-sm bg-card text-foreground border border-border rounded-lg px-2.5 py-1.5 outline-none focus:border-primary w-full cursor-pointer"
              >
                <option value="Alias (Name)">{t('reportConfig.nameOptAliasName')}</option>
                <option value="Alias Only">{t('reportConfig.nameOptAliasOnly')}</option>
                <option value="Name (Alias)">{t('reportConfig.nameOptNameAlias')}</option>
                <option value="Name Only">{t('reportConfig.nameOptNameOnly')}</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5 px-3 py-2.5 rounded-xl border border-border/70 bg-background/60">
              <span className="text-xs sm:text-sm font-medium text-foreground">
                {t('reportConfig.sortingMethod')}
              </span>
              <select
                value={localConfig.sortingMethod}
                onChange={(e) => handleChange('sortingMethod', e.target.value as any)}
                className="text-xs sm:text-sm bg-card text-foreground border border-border rounded-lg px-2.5 py-1.5 outline-none focus:border-primary w-full cursor-pointer"
              >
                <option value="Alphabetical (A to Z)">{t('reportConfig.sortAlphaAZ')}</option>
                <option value="Alphabetical (Z to A)">{t('reportConfig.sortAlphaZA')}</option>
                <option value="Amount (Decreasing)">{t('reportConfig.sortAmtDesc')}</option>
                <option value="Amount (Increasing)">{t('reportConfig.sortAmtAsc')}</option>
                <option value="Default">{t('reportConfig.sortDefault')}</option>
                <option value="In Sequence of entry">{t('reportConfig.sortSequence')}</option>
                <option value="Voucher Number (Ascending)">{t('reportConfig.sortVchAsc')}</option>
                <option value="Voucher Number (Descending)">{t('reportConfig.sortVchDesc')}</option>
                <option value="Voucher Number (Sequence of A - Z)">{t('reportConfig.sortVchSeqAZ')}</option>
                <option value="Voucher Number (Sequence of Z - A)">{t('reportConfig.sortVchSeqZA')}</option>
              </select>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setIsBuilderOpen(true)}
                className="w-full bg-blue-600/10 hover:bg-blue-600 hover:text-white border border-blue-600/30 text-blue-600 dark:text-blue-400 font-bold py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 text-xs uppercase tracking-wider cursor-pointer"
              >
                <Layout className="h-4 w-4" />
                <span>{t('reportConfig.openVisualDesigner')}</span>
              </button>
            </div>
          </div>
        </div>
      </EnterpriseModal>

      <ReportBuilderModal
        isOpen={isBuilderOpen}
        onClose={() => setIsBuilderOpen(false)}
      />
    </>
  );
}
