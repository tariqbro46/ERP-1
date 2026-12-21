import React, { useEffect, useState } from 'react';
import { Check, Eye, Palette, SlidersHorizontal } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { EnterpriseModal } from '../ui/EnterpriseModal';
import { ConfigToggleRow } from '../ui/ConfigToggleRow';

export interface SimpleToggleOption {
  key: string;
  label: string;
  value: boolean;
  exclusiveWith?: string;
}

export interface SimpleSelectOption {
  key: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
}

interface SimpleReportConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  stripeView: boolean;
  toggles?: SimpleToggleOption[];
  selects?: SimpleSelectOption[];
  onSave: (next: {
    stripeView: boolean;
    toggles: Record<string, boolean>;
    selects: Record<string, string>;
  }) => void;
}

export const SimpleReportConfigModal: React.FC<SimpleReportConfigModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  stripeView,
  toggles = [],
  selects = [],
  onSave,
}) => {
  const { t } = useLanguage();
  const [localStripe, setLocalStripe] = useState(stripeView);
  const [localToggles, setLocalToggles] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(toggles.map((item) => [item.key, item.value]))
  );
  const [localSelects, setLocalSelects] = useState<Record<string, string>>(() =>
    Object.fromEntries(selects.map((item) => [item.key, item.value]))
  );

  useEffect(() => {
    if (!isOpen) return;
    setLocalStripe(stripeView);
    setLocalToggles(Object.fromEntries(toggles.map((item) => [item.key, item.value])));
    setLocalSelects(Object.fromEntries(selects.map((item) => [item.key, item.value])));
    // Hydrate only when modal opens or title switches; never wipe unsaved edits if stripeView changes while open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, title]);

  const hasDisplayControls = toggles.length > 0 || selects.length > 0;

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      className="max-w-2xl"
      title={title}
      subtitle={subtitle || t('finWb.configSubtitle')}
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
              onSave({
                stripeView: localStripe,
                toggles: localToggles,
                selects: localSelects,
              });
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
      <div className={hasDisplayControls ? 'grid grid-cols-1 md:grid-cols-2 gap-5' : 'space-y-4'}>
        {hasDisplayControls && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 pb-1.5 border-b border-border/70">
              <Eye className="w-3.5 h-3.5 text-primary" />
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {t('finWb.displaySection')}
              </h3>
            </div>

            {selects.map((sel) => (
              <div
                key={sel.key}
                className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-border/70 bg-background/60"
              >
                <span className="text-xs sm:text-sm font-medium text-foreground">{sel.label}</span>
                <select
                  value={localSelects[sel.key] ?? sel.value}
                  onChange={(e) =>
                    setLocalSelects((prev) => ({ ...prev, [sel.key]: e.target.value }))
                  }
                  className="text-xs sm:text-sm font-medium bg-card text-foreground border border-border rounded-lg px-2.5 py-1.5 outline-none focus:border-primary cursor-pointer"
                >
                  {sel.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}

            {toggles.map((tog) => (
              <ConfigToggleRow
                key={tog.key}
                label={tog.label}
                value={Boolean(localToggles[tog.key])}
                onChange={(v) =>
                  setLocalToggles((prev) => {
                    const next = { ...prev, [tog.key]: v };
                    if (v && tog.exclusiveWith) {
                      next[tog.exclusiveWith] = false;
                    }
                    return next;
                  })
                }
              />
            ))}
          </div>
        )}

        <div className="space-y-2.5">
          <div className="flex items-center gap-2 pb-1.5 border-b border-border/70">
            <Palette className="w-3.5 h-3.5 text-primary" />
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('finWb.appearanceSection')}
            </h3>
          </div>

          <ConfigToggleRow
            label={t('wb.stripeView')}
            value={localStripe}
            onChange={setLocalStripe}
            statusHighlight
            onText={t('wb.on')}
            offText={t('wb.off')}
          />
        </div>
      </div>
    </EnterpriseModal>
  );
};
