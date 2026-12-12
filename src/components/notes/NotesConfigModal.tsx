import React, { useEffect, useState } from 'react';
import { Check, Eye, Palette, SlidersHorizontal } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { EnterpriseModal } from '../ui/EnterpriseModal';
import { ConfigToggleRow } from '../ui/ConfigToggleRow';

export interface NotesUiConfig {
  enableStripeView: boolean;
  showSummaryStrip: boolean;
  showCategoryFilter: boolean;
  showTimestamps: boolean;
  showWordCount: boolean;
}

export const DEFAULT_NOTES_UI_CONFIG: NotesUiConfig = {
  enableStripeView: false,
  showSummaryStrip: true,
  showCategoryFilter: true,
  showTimestamps: true,
  showWordCount: true,
};

interface NotesConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: NotesUiConfig;
  onSave: (nextConfig: NotesUiConfig) => void;
}

export const NotesConfigModal: React.FC<NotesConfigModalProps> = ({
  isOpen,
  onClose,
  config,
  onSave,
}) => {
  const { t } = useLanguage();
  const [localConfig, setLocalConfig] = useState<NotesUiConfig>(config);

  useEffect(() => {
    setLocalConfig(config);
  }, [config, isOpen]);

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={t('notesWb.configTitle')}
      subtitle={t('notesWb.configSubtitle')}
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
            label={t('notesWb.showSummaryStrip')}
            value={localConfig.showSummaryStrip}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showSummaryStrip: v }))}
          />

          <ConfigToggleRow
            label={t('notesWb.showCategoryFilter')}
            value={localConfig.showCategoryFilter}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showCategoryFilter: v }))}
          />

          <ConfigToggleRow
            label={t('notesWb.showTimestamps')}
            value={localConfig.showTimestamps}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showTimestamps: v }))}
          />

          <ConfigToggleRow
            label={t('notesWb.showWordCount')}
            value={localConfig.showWordCount}
            onChange={(v) => setLocalConfig((p) => ({ ...p, showWordCount: v }))}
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
