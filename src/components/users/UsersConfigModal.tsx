import React, { useEffect, useState } from 'react';
import { Check, Eye, Palette, SlidersHorizontal } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { EnterpriseModal } from '../ui/EnterpriseModal';
import { ConfigToggleRow } from '../ui/ConfigToggleRow';

export interface UsersUiConfig {
  enableStripeView: boolean;
  showSummaryStrip: boolean;
  showTargetCol: boolean;
  showQuotaCol: boolean;
  showQuotaUsedCol: boolean;
  compactRows: boolean;
}

export const DEFAULT_USERS_UI_CONFIG: UsersUiConfig = {
  enableStripeView: false,
  showSummaryStrip: true,
  showTargetCol: true,
  showQuotaCol: true,
  showQuotaUsedCol: true,
  compactRows: false,
};

interface UsersConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: UsersUiConfig;
  onSave: (nextConfig: UsersUiConfig) => void;
}

export const UsersConfigModal: React.FC<UsersConfigModalProps> = ({
  isOpen,
  onClose,
  config,
  onSave,
}) => {
  const { t } = useLanguage();
  const [localConfig, setLocalConfig] = useState<UsersUiConfig>(config);

  useEffect(() => {
    setLocalConfig(config);
  }, [config, isOpen]);

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={t('usersWb.configTitle')}
      subtitle={t('usersWb.configSubtitle')}
      icon={<SlidersHorizontal className="w-4 h-4" />}
      footer={
        <div className="w-full flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(localConfig);
              onClose();
            }}
            className="px-5 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{t('common.save')}</span>
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 pb-1.5 border-b border-border/70">
            <Eye className="w-3.5 h-3.5 text-primary" />
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('settings.uiCustomization')}
            </h3>
          </div>

          <ConfigToggleRow
            label={t('usersWb.showSummaryStrip')}
            value={localConfig.showSummaryStrip}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showSummaryStrip: v }))}
          />
          <ConfigToggleRow
            label={t('usersWb.showTargetCol')}
            value={localConfig.showTargetCol}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showTargetCol: v }))}
          />
          <ConfigToggleRow
            label={t('usersWb.showQuotaCol')}
            value={localConfig.showQuotaCol}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showQuotaCol: v }))}
          />
          <ConfigToggleRow
            label={t('usersWb.showQuotaUsedCol')}
            value={localConfig.showQuotaUsedCol}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showQuotaUsedCol: v }))}
          />
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center gap-2 pb-1.5 border-b border-border/70">
            <Palette className="w-3.5 h-3.5 text-primary" />
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('finWb.appearanceSection')}
            </h3>
          </div>

          <ConfigToggleRow
            label={t('usersWb.compactRows')}
            value={localConfig.compactRows}
            onChange={(v) => setLocalConfig((p) => ({ ...p, compactRows: v }))}
          />
          <ConfigToggleRow
            label={t('usersWb.stripeView')}
            value={localConfig.enableStripeView}
            onChange={(v) => setLocalConfig((p) => ({ ...p, enableStripeView: v }))}
            statusHighlight
            onText={t('wb.on')}
            offText={t('wb.off')}
          />
        </div>
      </div>
    </EnterpriseModal>
  );
};
