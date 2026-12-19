import React, { useEffect, useMemo, useState } from 'react';
import {
  AlignLeft,
  CheckCircle2,
  Eye,
  LayoutTemplate,
  MapPin,
  PackageCheck,
  Receipt,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  useSettings,
  VoucherEntryUiMode,
} from '../../contexts/SettingsContext';
import { cn } from '../../lib/utils';

interface FounderVoucherSettingsViewProps {
  onDirtyChange: (dirty: boolean) => void;
  showNotification: (
    message: string,
    type?: 'success' | 'error' | 'info' | 'warning'
  ) => void;
}

type VoucherLayoutOption = 'Layout 1' | 'Layout 2';
type VoucherFieldSizeOption = 'small' | 'semi-compact' | 'medium' | 'large';

export const FounderVoucherSettingsView: React.FC<
  FounderVoucherSettingsViewProps
> = ({ onDirtyChange, showNotification }) => {
  const { language } = useLanguage();
  const {
    systemConfig,
    voucherEntryUiMode,
    voucherLayout,
    voucherFieldSize,
    voucherShowBalance,
    voucherShowQuantity,
    voucherShowBalancedBadge,
    voucherPrintLocationEnabled,
    voucherStockItemDescMaxLength,
    updateSystemSettings,
  } = useSettings();

  const clampDescMaxLen = (val: unknown): number => {
    const n = Math.round(Number(val));
    return Number.isFinite(n) ? Math.min(120, Math.max(10, n)) : 45;
  };

  const initialSnapshot = useMemo(() => {
    const sc = systemConfig || {};
    return {
      voucherEntryUiMode: ((sc.voucherEntryUiMode ||
        voucherEntryUiMode ||
        'classic') === 'workbench'
        ? 'workbench'
        : 'classic') as VoucherEntryUiMode,
      voucherLayout: ((sc.voucherLayout || voucherLayout || 'Layout 1') ===
      'Layout 2'
        ? 'Layout 2'
        : 'Layout 1') as VoucherLayoutOption,
      voucherFieldSize: (sc.voucherFieldSize ||
        voucherFieldSize ||
        'medium') as VoucherFieldSizeOption,
      voucherShowBalance: sc.voucherShowBalance !== undefined
        ? sc.voucherShowBalance !== false
        : voucherShowBalance !== false,
      voucherShowQuantity: sc.voucherShowQuantity !== undefined
        ? sc.voucherShowQuantity !== false
        : voucherShowQuantity !== false,
      voucherShowBalancedBadge: sc.voucherShowBalancedBadge !== undefined
        ? sc.voucherShowBalancedBadge !== false
        : voucherShowBalancedBadge !== false,
      voucherPrintLocationEnabled: sc.voucherPrintLocationEnabled !== undefined
        ? sc.voucherPrintLocationEnabled === true
        : voucherPrintLocationEnabled === true,
      voucherStockItemDescMaxLength: clampDescMaxLen(
        sc.voucherStockItemDescMaxLength ?? voucherStockItemDescMaxLength ?? 45
      ),
    };
  }, [
    systemConfig,
    voucherEntryUiMode,
    voucherLayout,
    voucherFieldSize,
    voucherShowBalance,
    voucherShowQuantity,
    voucherShowBalancedBadge,
    voucherPrintLocationEnabled,
    voucherStockItemDescMaxLength,
  ]);

  const [draft, setDraft] = useState(initialSnapshot);
  const [isSaving, setIsSaving] = useState(false);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(initialSnapshot),
    [draft, initialSnapshot]
  );

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => onDirtyChange(false);
  }, [onDirtyChange]);

  useEffect(() => {
    if (!isDirty) {
      setDraft(initialSnapshot);
    }
  }, [initialSnapshot, isDirty]);

  const handleSave = async () => {
    const patch: Record<string, unknown> = {};
    (Object.keys(draft) as Array<keyof typeof draft>).forEach((key) => {
      const nextVal =
        key === 'voucherStockItemDescMaxLength'
          ? clampDescMaxLen(draft[key])
          : draft[key];
      if (nextVal !== initialSnapshot[key]) {
        patch[key] = nextVal;
      }
    });

    if (Object.keys(patch).length === 0) {
      showNotification(
        language === 'bn'
          ? 'ভাউচার সেটিংসে কোনো পরিবর্তন করা হয়নি।'
          : 'No Voucher Entry setting changes to save.',
        'info'
      );
      return;
    }

    setIsSaving(true);
    try {
      await updateSystemSettings(patch);
      showNotification(
        language === 'bn'
          ? 'ভাউচার এন্ট্রি সেটিংস সফলভাবে সংরক্ষণ করা হয়েছে।'
          : 'Voucher Entry settings saved globally.',
        'success'
      );
    } catch {
      showNotification(
        language === 'bn'
          ? 'ভাউচার এন্ট্রি সেটিংস সংরক্ষণ করতে ব্যর্থ হয়েছে।'
          : 'Failed to save Voucher Entry settings.',
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header & Save Bar */}
      <div className="bg-card border border-border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
            <Receipt className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-black uppercase tracking-widest text-foreground">
              {language === 'bn'
                ? 'ভাউচার এন্ট্রি সেটিংস'
                : 'Voucher Entry Settings'}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {language === 'bn'
                ? 'সকল ইউজারের জন্য ডিফল্ট ভাউচার UI, লেআউট, অন-ডিমান্ড ব্যালেন্স/স্টক এবং ন্যারেশন ব্যাজ নিয়ন্ত্রণ করুন।'
                : 'Configure the global default Voucher Entry UI, dimensions, on-demand balance/quantity checks, and narration status badge.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {isDirty && (
            <button
              type="button"
              onClick={() => setDraft(initialSnapshot)}
              className="px-3.5 py-2 rounded-xl border border-border text-[10px] font-bold uppercase tracking-widest text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {language === 'bn' ? 'বাতিল' : 'Discard'}
            </button>
          )}
          <button
            type="button"
            disabled={isSaving || !isDirty}
            onClick={handleSave}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-xl text-[10px] font-bold uppercase tracking-widest shadow-sm hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving
              ? language === 'bn'
                ? 'সংরক্ষণ হচ্ছে...'
                : 'Saving...'
              : language === 'bn'
                ? 'সেটিংস সেভ করুন'
                : 'Save Voucher Settings'}
          </button>
        </div>
      </div>

      {/* Section 1: Default Voucher Entry UI Mode */}
      <div className="bg-card border border-border rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <LayoutTemplate className="w-4 h-4 text-primary" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
            {language === 'bn'
              ? 'সকল ইউজারের জন্য ডিফল্ট ভাউচার এন্ট্রি UI'
              : 'Default Voucher Entry UI (All Users)'}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() =>
              setDraft((p) => ({ ...p, voucherEntryUiMode: 'classic' }))
            }
            className={cn(
              'text-left p-4 rounded-xl border-2 transition-all cursor-pointer space-y-2',
              draft.voucherEntryUiMode === 'classic'
                ? 'border-primary bg-primary/5 shadow-xs'
                : 'border-border bg-background hover:border-primary/40'
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                Classic Form (`classic`)
              </span>
              {draft.voucherEntryUiMode === 'classic' && (
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
              )}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {language === 'bn'
                ? 'প্রচলিত ট্যালি-স্টাইল ২-সারি ভাউচার এন্ট্রি ফর্ম যেখানে পূর্ববর্তী আচরণ অপরিবর্তিত থাকে।'
                : 'Traditional two-row Voucher Entry workspace preserving legacy layout and controls.'}
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setDraft((p) => ({ ...p, voucherEntryUiMode: 'workbench' }))
            }
            className={cn(
              'text-left p-4 rounded-xl border-2 transition-all cursor-pointer space-y-2',
              draft.voucherEntryUiMode === 'workbench'
                ? 'border-primary bg-primary/5 shadow-xs'
                : 'border-border bg-background hover:border-primary/40'
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                Enterprise Ledger &amp; Workbench (`workbench`)
              </span>
              {draft.voucherEntryUiMode === 'workbench' && (
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
              )}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {language === 'bn'
                ? 'সিঙ্গেল-রো ব্যালেন্সড হেডার, রঙ-ভিত্তিক ভাউচার টাইপ ড্রপডাউন, অন-ডিমান্ড ব্যালেন্স/স্টক এবং রেসপনসিভ মোবাইল কার্ড।'
                : 'Streamlined single-row header, color-coded Voucher Type dropdown, dynamic field visibility, and mobile-optimized item grid.'}
            </p>
          </button>
        </div>
      </div>

      {/* Section 2: Layout Mode & Field Size */}
      <div className="bg-card border border-border rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <Sliders className="w-4 h-4 text-primary" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
            {language === 'bn'
              ? 'লেআউট ও ফিল্ডের আকার'
              : 'Layout & Field Sizing'}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
              {language === 'bn' ? 'ভাউচার লেআউট মোড' : 'Voucher Layout Mode'}
            </label>
            <select
              value={draft.voucherLayout}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  voucherLayout: e.target.value as VoucherLayoutOption,
                }))
              }
              className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-xs font-semibold outline-none focus:border-primary"
            >
              <option value="Layout 1">
                Layout 1 (Full Scrollable Workspace)
              </option>
              <option value="Layout 2">
                Layout 2 (Compact Fixed Header &amp; Footer on Desktop)
              </option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
              {language === 'bn' ? 'ফিল্ড ও টেবিল ডেনসিটি' : 'Field & Row Size'}
            </label>
            <select
              value={draft.voucherFieldSize}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  voucherFieldSize: e.target.value as VoucherFieldSizeOption,
                }))
              }
              className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-xs font-semibold outline-none focus:border-primary"
            >
              <option value="small">Small (High Density)</option>
              <option value="semi-compact">Semi-Compact</option>
              <option value="medium">Medium (Balanced Default)</option>
              <option value="large">Large (Spacious)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Section 3: On-Demand Visibility & Status Toggles */}
      <div className="bg-card border border-border rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <Sparkles className="w-4 h-4 text-primary" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
            {language === 'bn'
              ? 'অন-ডিমান্ড প্রদর্শন ও স্ট্যাটাস অপশন'
              : 'On-Demand Visibility & Status Indicators'}
          </h3>
        </div>

        <div className="divide-y divide-border">
          {/* Toggle 1: Show Balance option under Party / Ledger */}
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Eye className="w-4 h-4 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-foreground">
                  {language === 'bn'
                    ? 'পার্টি ও লেজারের নিচে "Show Balance" অপশন'
                    : '"Show Balance" Option under Party & Sales/Account Ledgers'}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {language === 'bn'
                    ? 'চালু থাকলে ক্লিক করলে মেমোরি/ক্যাশ থেকে ব্যালেন্স দেখাবে (অতিরিক্ত Firestore রিড ছাড়াই); বন্ধ থাকলে সম্পূর্ণ লুকানো থাকবে।'
                    : 'When ON, users can click "Show Balance" to reveal cached ledger balance without Firestore read spikes; when OFF, hidden completely.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.voucherShowBalance}
              onClick={() =>
                setDraft((p) => ({
                  ...p,
                  voucherShowBalance: !p.voucherShowBalance,
                }))
              }
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer',
                draft.voucherShowBalance ? 'bg-primary' : 'bg-muted-foreground/30'
              )}
            >
              <span
                className={cn(
                  'inline-block h-5 w-5 transform rounded-full bg-white shadow transition',
                  draft.voucherShowBalance ? 'translate-x-5' : 'translate-x-0'
                )}
              />
            </button>
          </div>

          {/* Toggle 2: Show Quantity option under Item Name */}
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <PackageCheck className="w-4 h-4 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-foreground">
                  {language === 'bn'
                    ? 'আইটেমের নিচে "Show Quantity" অপশন'
                    : '"Show Quantity" Option under Item Name'}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {language === 'bn'
                    ? 'চালু থাকলে ক্লিক করলে ইনভেন্টরি রো-এর সারিবদ্ধতা ঠিক রেখে স্টক পরিমাণ দেখাবে; বন্ধ থাকলে সম্পূর্ণ লুকানো থাকবে।'
                    : 'When ON, users can click "Show Quantity" to view in-memory stock per row without breaking table row alignment; when OFF, hidden completely.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.voucherShowQuantity}
              onClick={() =>
                setDraft((p) => ({
                  ...p,
                  voucherShowQuantity: !p.voucherShowQuantity,
                }))
              }
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer',
                draft.voucherShowQuantity ? 'bg-primary' : 'bg-muted-foreground/30'
              )}
            >
              <span
                className={cn(
                  'inline-block h-5 w-5 transform rounded-full bg-white shadow transition',
                  draft.voucherShowQuantity ? 'translate-x-5' : 'translate-x-0'
                )}
              />
            </button>
          </div>

          {/* Toggle 3: Balanced / Unbalanced Indicator beside Narration */}
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-foreground">
                  {language === 'bn'
                    ? 'ন্যারেশনের পাশে "Balanced / Unbalanced" ইন্ডিকেটর'
                    : '"Balanced / Unbalanced" Indicator beside Narration'}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {language === 'bn'
                    ? 'চালু থাকলে ভাউচার ব্যালেন্স স্ট্যাটাস ন্যারেশন বক্সের পাশে দেখাবে; বন্ধ থাকলে দেখাবে না।'
                    : 'When ON, displays the live Balanced / Unbalanced status pill next to the Narration field; when OFF, hides it.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.voucherShowBalancedBadge}
              onClick={() =>
                setDraft((p) => ({
                  ...p,
                  voucherShowBalancedBadge: !p.voucherShowBalancedBadge,
                }))
              }
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer',
                draft.voucherShowBalancedBadge
                  ? 'bg-primary'
                  : 'bg-muted-foreground/30'
              )}
            >
              <span
                className={cn(
                  'inline-block h-5 w-5 transform rounded-full bg-white shadow transition',
                  draft.voucherShowBalancedBadge
                    ? 'translate-x-5'
                    : 'translate-x-0'
                )}
              />
            </button>
          </div>

          {/* Toggle 4: Master Switch for Location: Line in Voucher Print/PDF */}
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-foreground">
                  {language === 'bn'
                    ? 'ভাউচার প্রিন্ট/PDF-এ "Location:" লাইন চালু করার মাস্টার সুইচ'
                    : 'Allow "Location:" Line in Voucher Print/PDF (System Settings Access)'}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {language === 'bn'
                    ? 'বন্ধ থাকলে সিস্টেম সেটিংসে Location Show/Hide অপশন লুকানো থাকবে এবং প্রিন্ট/PDF-এ Location: লাইন ছাপা হবে না; চালু থাকলে ইউজাররা সিস্টেম সেটিংস থেকে নিয়ন্ত্রণ করতে পারবেন।'
                    : 'When OFF, hides the Location Show/Hide control in System Settings and suppresses "Location:" in voucher print/PDF; when ON, companies control it from System Settings.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.voucherPrintLocationEnabled}
              onClick={() =>
                setDraft((p) => ({
                  ...p,
                  voucherPrintLocationEnabled: !p.voucherPrintLocationEnabled,
                }))
              }
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer',
                draft.voucherPrintLocationEnabled
                  ? 'bg-primary'
                  : 'bg-muted-foreground/30'
              )}
            >
              <span
                className={cn(
                  'inline-block h-5 w-5 transform rounded-full bg-white shadow transition',
                  draft.voucherPrintLocationEnabled
                    ? 'translate-x-5'
                    : 'translate-x-0'
                )}
              />
            </button>
          </div>

          {/* Setting 5: Max Character Limit for Stock Item Additional Descriptions */}
          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlignLeft className="w-4 h-4 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-foreground">
                  {language === 'bn'
                    ? 'স্টক আইটেম অতিরিক্ত বিবরণের সর্বোচ্চ অক্ষর সীমা'
                    : 'Stock Item Additional Description Max Length'}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {language === 'bn'
                    ? 'ভাউচার এন্ট্রি, সেভ ও প্রিন্ট/PDF-এ প্রতি আইটেমের অতিরিক্ত বিবরণের অক্ষর সীমা নির্ধারণ করুন (১০–১২০, ডিফল্ট ৪৫)। কোম্পানিগুলো এটি পরিবর্তন করতে পারবে না।'
                    : 'Global locked character limit per stock item description across entry, save, and print/PDF (10–120, default 45). Tenant-immutable.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
              <input
                type="number"
                min={10}
                max={120}
                value={draft.voucherStockItemDescMaxLength}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    voucherStockItemDescMaxLength: Number(e.target.value),
                  }))
                }
                onBlur={(e) =>
                  setDraft((p) => ({
                    ...p,
                    voucherStockItemDescMaxLength: clampDescMaxLen(e.target.value),
                  }))
                }
                className="w-20 bg-background border border-border rounded-xl px-3 py-2 text-xs font-bold text-center tabular-nums outline-none focus:border-primary"
              />
              <span className="text-[11px] text-muted-foreground font-semibold">
                {language === 'bn' ? 'অক্ষর' : 'chars'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
