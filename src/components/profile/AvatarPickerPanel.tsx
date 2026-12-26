import React from 'react';
import { Camera, Check, Loader2, Lock, Trash2, Image as ImageIcon } from 'lucide-react';
import {
  AVATAR_PRESETS,
  STANDARD_DEFAULT_AVATAR_ID,
  getAvatarPresetById,
  isCustomUploadedAvatar,
  resolveUserAvatar,
} from '../../utils/avatarPresets';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn } from '../../lib/utils';

interface AvatarPickerPanelProps {
  profilePic?: string | null;
  avatarPresetId?: string | null;
  isUploading?: boolean;
  isSavingAvatar?: boolean;
  onUploadClick: () => void;
  onRemoveCustomPhoto: () => void;
  onSelectPreset: (presetId: string) => void;
  compact?: boolean;
}

export const AvatarPickerPanel: React.FC<AvatarPickerPanelProps> = ({
  profilePic,
  avatarPresetId,
  isUploading = false,
  isSavingAvatar = false,
  onUploadClick,
  onRemoveCustomPhoto,
  onSelectPreset,
  compact = false,
}) => {
  const { language } = useLanguage();
  const isBn = language === 'bn';

  const hasCustomPhoto = isCustomUploadedAvatar(profilePic);
  const resolvedSrc = resolveUserAvatar(profilePic, avatarPresetId);
  const activePresetId =
    avatarPresetId && getAvatarPresetById(avatarPresetId)
      ? avatarPresetId
      : STANDARD_DEFAULT_AVATAR_ID;
  const activePreset = getAvatarPresetById(activePresetId) || AVATAR_PRESETS[0];

  const busy = isUploading || isSavingAvatar;

  return (
    <div
      className={cn(
        'bg-card border border-border rounded-xl shadow-sm',
        compact ? 'p-4 space-y-3.5' : 'p-5 space-y-4'
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-14 h-14 rounded-xl border border-border overflow-hidden bg-muted shrink-0 flex items-center justify-center">
            {busy ? (
              <Loader2 className="w-5 h-5 text-primary animate-spin" />
            ) : (
              <img
                src={resolvedSrc}
                alt={isBn ? 'প্রোফাইল অ্যাভাটার' : 'Profile avatar'}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs font-bold uppercase tracking-widest text-foreground flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-primary" />
                {isBn ? 'প্রোফাইল ছবি ও প্রিসেট অ্যাভাটার' : 'Profile Photo & Preset Avatars'}
              </h3>
              <span
                className={cn(
                  'px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border',
                  hasCustomPhoto
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                    : 'bg-muted text-muted-foreground border-border'
                )}
              >
                {hasCustomPhoto
                  ? isBn
                    ? 'কাস্টম ছবি'
                    : 'Custom Photo'
                  : isBn
                    ? activePreset.labelBn
                    : activePreset.labelEn}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              {hasCustomPhoto
                ? isBn
                  ? 'আপনার আপলোড করা ছবিটি অগ্রাধিকার পাচ্ছে। এটি মুছে ফেললে স্ট্যান্ডার্ড ডিফল্ট অ্যাভাটার দেখানো হবে।'
                  : 'Your uploaded photo takes priority. Removing it resets to the locked Standard Default avatar.'
                : isBn
                  ? 'কাস্টম ছবি না থাকলে নিচের যেকোনো প্রিসেট অ্যাভাটার নির্বাচন করতে পারবেন।'
                  : 'Choose any built-in avatar preset below, or upload your own photo.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onUploadClick}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            {isUploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Camera className="w-3.5 h-3.5" />
            )}
            <span>{isBn ? 'ছবি আপলোড' : 'Upload Photo'}</span>
          </button>

          {hasCustomPhoto && (
            <button
              type="button"
              disabled={busy}
              onClick={onRemoveCustomPhoto}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[11px] font-bold uppercase tracking-wider hover:bg-rose-500/20 disabled:opacity-50 transition-colors cursor-pointer"
              title={
                isBn
                  ? 'কাস্টম ছবি মুছে স্ট্যান্ডার্ড ডিফল্টে ফিরুন'
                  : 'Remove custom photo and revert to Standard Default'
              }
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isBn ? 'ছবি মুছুন' : 'Remove Photo'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5 pt-2 border-t border-border">
        {AVATAR_PRESETS.map((preset) => {
          const isSelected = !hasCustomPhoto && activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={busy}
              onClick={() => onSelectPreset(preset.id)}
              title={
                preset.locked
                  ? isBn
                    ? `${preset.labelBn} (লকড ডিফল্ট)`
                    : `${preset.labelEn} (Locked Default)`
                  : isBn
                    ? preset.labelBn
                    : preset.labelEn
              }
              className={cn(
                'group flex flex-col items-center gap-1.5 p-1.5 rounded-xl border transition-all cursor-pointer disabled:opacity-60',
                isSelected
                  ? 'border-primary bg-primary/5 ring-2 ring-primary/25'
                  : 'border-border bg-background hover:border-primary/40 hover:bg-muted/40'
              )}
            >
              <div className="relative w-11 h-11 rounded-lg overflow-hidden border border-border/60">
                <img
                  src={preset.dataUri}
                  alt={isBn ? preset.labelBn : preset.labelEn}
                  className="w-full h-full object-cover"
                />
                {preset.locked && (
                  <span
                    className="absolute top-0.5 left-0.5 w-4 h-4 rounded bg-black/65 text-white flex items-center justify-center"
                    aria-label={isBn ? 'লকড ডিফল্ট' : 'Locked Default'}
                  >
                    <Lock className="w-2.5 h-2.5" />
                  </span>
                )}
                {isSelected && (
                  <span className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-sm">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
              <span className="text-[9px] font-semibold text-muted-foreground group-hover:text-foreground truncate max-w-full leading-tight">
                {isBn ? preset.labelBn.split(' ')[0] : preset.labelEn.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
