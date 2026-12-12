import React, { useEffect, useState } from 'react';
import { Check, Eye, Palette, SlidersHorizontal } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { EnterpriseModal } from '../ui/EnterpriseModal';
import { ConfigToggleRow } from '../ui/ConfigToggleRow';

export interface ProductionOrdersUiConfig {
  enableStripeView: boolean;
  showMachineStrip: boolean;
  showOrderTypeBadge: boolean;
  showPrintSpecs: boolean;
  showFinancialTotal: boolean;
}

export const DEFAULT_PRODUCTION_ORDERS_CONFIG: ProductionOrdersUiConfig = {
  enableStripeView: false,
  showMachineStrip: true,
  showOrderTypeBadge: true,
  showPrintSpecs: true,
  showFinancialTotal: true,
};

interface ProductionOrdersConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: ProductionOrdersUiConfig;
  onSave: (nextConfig: ProductionOrdersUiConfig) => void;
}

export const ProductionOrdersConfigModal: React.FC<ProductionOrdersConfigModalProps> = ({
  isOpen,
  onClose,
  config,
  onSave,
}) => {
  const { t } = useLanguage();
  const [localConfig, setLocalConfig] = useState<ProductionOrdersUiConfig>(config);

  useEffect(() => {
    setLocalConfig(config);
  }, [config, isOpen]);

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={t('prodWb.configOrders')}
      subtitle={t('prodWb.configOrdersSubtitle')}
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
            <span>{t('common.saveConfiguration')}</span>
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 pb-1.5 border-b border-border/70">
            <Eye className="w-3.5 h-3.5 text-primary" />
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('finWb.displaySection')}
            </h3>
          </div>

          <ConfigToggleRow
            label={t('prodWb.showMachineStrip')}
            value={localConfig.showMachineStrip}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showMachineStrip: v }))}
          />

          <ConfigToggleRow
            label={t('prodWb.showOrderTypeBadge')}
            value={localConfig.showOrderTypeBadge}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showOrderTypeBadge: v }))}
          />

          <ConfigToggleRow
            label={t('prodWb.showPrintSpecs')}
            value={localConfig.showPrintSpecs}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showPrintSpecs: v }))}
          />

          <ConfigToggleRow
            label={t('prodWb.showFinancialTotal')}
            value={localConfig.showFinancialTotal}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showFinancialTotal: v }))}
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
            label={t('wb.stripeView')}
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
