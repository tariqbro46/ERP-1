export interface AvatarPreset {
  id: string;
  labelEn: string;
  labelBn: string;
  locked?: boolean;
  bg: string;
  accent: string;
  silhouette: string;
  dataUri: string;
}

function buildAvatarSvgDataUri(
  bgStart: string,
  bgEnd: string,
  accent: string,
  silhouette: string,
  variant: 'standard' | 'executive' | 'architect' | 'analyst' | 'strategist' | 'operations' | 'advisory' | 'minimal'
): string {
  const decoByVariant: Record<typeof variant, string> = {
    standard: `<circle cx="96" cy="24" r="22" fill="${accent}" fill-opacity="0.18"/>`,
    executive: `<rect x="14" y="14" width="28" height="28" rx="6" fill="${accent}" fill-opacity="0.16" transform="rotate(15 28 28)"/>`,
    architect: `<path d="M0 96 L96 0 L120 0 L120 24 L24 120 Z" fill="${accent}" fill-opacity="0.12"/>`,
    analyst: `<rect x="16" y="18" width="6" height="16" rx="2" fill="${accent}" fill-opacity="0.28"/><rect x="26" y="12" width="6" height="22" rx="2" fill="${accent}" fill-opacity="0.22"/><rect x="36" y="22" width="6" height="12" rx="2" fill="${accent}" fill-opacity="0.18"/>`,
    strategist: `<polygon points="94,14 108,34 80,34" fill="${accent}" fill-opacity="0.22"/>`,
    operations: `<circle cx="24" cy="24" r="14" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.24"/>`,
    advisory: `<path d="M12 104 Q60 66 108 104" fill="none" stroke="${accent}" stroke-width="4" stroke-opacity="0.2"/>`,
    minimal: `<line x1="16" y1="22" x2="48" y2="22" stroke="${accent}" stroke-width="4" stroke-linecap="round" stroke-opacity="0.25"/>`,
  };

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bgStart}"/>
        <stop offset="100%" stop-color="${bgEnd}"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" fill="url(#g)"/>
    ${decoByVariant[variant]}
    <circle cx="60" cy="46" r="21" fill="${silhouette}"/>
    <path d="M22 114 C22 86 38 74 60 74 C82 74 98 86 98 114 Z" fill="${silhouette}"/>
    <path d="M48 76 L60 92 L72 76" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.85"/>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const STANDARD_DEFAULT_AVATAR_ID = 'standard-default';

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: STANDARD_DEFAULT_AVATAR_ID,
    labelEn: 'Standard Default',
    labelBn: 'স্ট্যান্ডার্ড ডিফল্ট',
    locked: true,
    bg: '#1e293b',
    accent: '#94a3b8',
    silhouette: '#f1f5f9',
    dataUri: buildAvatarSvgDataUri('#1e293b', '#334155', '#94a3b8', '#f1f5f9', 'standard'),
  },
  {
    id: 'cobalt-executive',
    labelEn: 'Cobalt Executive',
    labelBn: 'কোবাল্ট এক্সিকিউটিভ',
    bg: '#1d4ed8',
    accent: '#93c5fd',
    silhouette: '#eff6ff',
    dataUri: buildAvatarSvgDataUri('#1e3a8a', '#2563eb', '#93c5fd', '#eff6ff', 'executive'),
  },
  {
    id: 'emerald-ledger',
    labelEn: 'Emerald Ledger',
    labelBn: 'এমেরাল্ড লেজার',
    bg: '#047857',
    accent: '#6ee7b7',
    silhouette: '#ecfdf5',
    dataUri: buildAvatarSvgDataUri('#064e3b', '#059669', '#6ee7b7', '#ecfdf5', 'analyst'),
  },
  {
    id: 'indigo-strategist',
    labelEn: 'Indigo Strategist',
    labelBn: 'ইন্ডিগো স্ট্র্যাটেজিস্ট',
    bg: '#4338ca',
    accent: '#a5b4fc',
    silhouette: '#eef2ff',
    dataUri: buildAvatarSvgDataUri('#312e81', '#4f46e5', '#a5b4fc', '#eef2ff', 'strategist'),
  },
  {
    id: 'teal-operations',
    labelEn: 'Teal Operations',
    labelBn: 'টিল অপারেশনস',
    bg: '#0f766e',
    accent: '#5eead4',
    silhouette: '#f0fdfa',
    dataUri: buildAvatarSvgDataUri('#134e4a', '#0d9488', '#5eead4', '#f0fdfa', 'operations'),
  },
  {
    id: 'amber-analyst',
    labelEn: 'Amber Analyst',
    labelBn: 'অ্যাম্বার অ্যানালিস্ট',
    bg: '#b45309',
    accent: '#fcd34d',
    silhouette: '#fffbeb',
    dataUri: buildAvatarSvgDataUri('#78350f', '#d97706', '#fcd34d', '#fffbeb', 'architect'),
  },
  {
    id: 'rose-advisory',
    labelEn: 'Rose Advisory',
    labelBn: 'রোজ অ্যাডভাইজরি',
    bg: '#be123c',
    accent: '#fda4af',
    silhouette: '#fff1f2',
    dataUri: buildAvatarSvgDataUri('#881337', '#e11d48', '#fda4af', '#fff1f2', 'advisory'),
  },
  {
    id: 'slate-minimal',
    labelEn: 'Slate Minimal',
    labelBn: 'স্লেট মিনিমাল',
    bg: '#3f3f46',
    accent: '#d4d4d8',
    silhouette: '#fafafa',
    dataUri: buildAvatarSvgDataUri('#27272a', '#52525b', '#d4d4d8', '#fafafa', 'minimal'),
  },
];

export const STANDARD_DEFAULT_AVATAR_URI = AVATAR_PRESETS[0].dataUri;

export function getAvatarPresetById(presetId?: string | null): AvatarPreset | undefined {
  if (!presetId) return undefined;
  return AVATAR_PRESETS.find((preset) => preset.id === presetId);
}

export function isCustomUploadedAvatar(photoURL?: string | null): boolean {
  const cleaned = String(photoURL || '').trim();
  if (!cleaned) return false;
  if (cleaned.startsWith('preset:')) return false;
  return true;
}

export function resolveUserAvatar(
  photoURL?: string | null,
  avatarPresetId?: string | null
): string {
  const cleanedPhoto = String(photoURL || '').trim();
  if (cleanedPhoto && !cleanedPhoto.startsWith('preset:')) {
    return cleanedPhoto;
  }
  const inlinePresetId = cleanedPhoto.startsWith('preset:')
    ? cleanedPhoto.slice('preset:'.length).trim()
    : '';
  const preset =
    getAvatarPresetById(inlinePresetId || avatarPresetId) || AVATAR_PRESETS[0];
  return preset.dataUri;
}

/**
 * Storage migration helpers (non-blocking):
 * Existing base64 `data:image/*` values in `users/{uid}.photoURL` continue rendering cleanly.
 * When Firebase Storage is enabled for uploads, store compressed images at
 * `avatars/{uid}/profile.jpg` and write the resulting HTTPS download URL to `users/{uid}.photoURL`
 * to eliminate Firestore document bloat on user reads and snapshot updates.
 */
export function isInlineBase64Avatar(photoURL?: string | null): boolean {
  const cleaned = String(photoURL || '').trim().toLowerCase();
  return cleaned.startsWith('data:image/') && cleaned.includes(';base64,');
}

export function getAvatarStorageMigrationPath(uid: string): string {
  const safeUid = String(uid || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return safeUid ? `avatars/${safeUid}/profile.jpg` : '';
}

