export type UXFeatureKey =
  | 'skeletonReveal'
  | 'textReveal'
  | 'shimmerText'
  | 'organicShimmer'
  | 'toastMotion'
  | 'numberPopIn'
  | 'textStateSwaps'
  | 'successCheck'
  | 'errorShake'
  | 'toggleSquash'
  | 'tapPillGlide'
  | 'skeletonHandoff'
  | 'buttonToProgress'
  | 'velocityTilt'
  | 'pulseToConfirm'
  | 'expandSameElement'
  | 'stageFocus'
  | 'fittsLaw'
  | 'hicksLaw'
  | 'emptyState';

export type UXPageKey =
  | 'dashboard'
  | 'voucherEntry'
  | 'settings'
  | 'reports'
  | 'landing'
  | 'default';

export type UXCategory =
  | 'loading'
  | 'typography'
  | 'feedback'
  | 'interaction'
  | 'layout';

export interface UXFeatureMeta {
  key: UXFeatureKey;
  index: number;
  label: string;
  labelBn: string;
  description: string;
  descriptionBn: string;
  category: UXCategory;
  riskNote?: string;
  landingRecommendedOnly?: boolean;
}

export interface UXPageMeta {
  key: UXPageKey;
  label: string;
  labelBn: string;
  description: string;
}

export type UXOverrideValue = boolean | null; // null = inherit global default

export interface UXMatrixConfig {
  version: 1;
  updatedAt: string;
  preset: 'custom' | 'minimal' | 'balanced' | 'showcase';
  global: Record<UXFeatureKey, boolean>;
  pages: Record<UXPageKey, Partial<Record<UXFeatureKey, boolean>>>;
}

export const UX_MATRIX_STORAGE_KEY = 'tallyflow_ux_matrix_v1';
export const UX_MATRIX_EVENT_NAME = 'tallyflow_ux_matrix_updated';

export const UX_PAGE_META: UXPageMeta[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    labelBn: 'ড্যাশবোর্ড',
    description: 'KPI cards, summary charts, workbench, and alerts',
  },
  {
    key: 'voucherEntry',
    label: 'Voucher Entry',
    labelBn: 'ভাউচার এন্ট্রি',
    description: 'High-speed keyboard entry forms and ledger grids',
  },
  {
    key: 'settings',
    label: 'Settings',
    labelBn: 'সেটিংস',
    description: 'Company configuration, permissions, and toggles',
  },
  {
    key: 'reports',
    label: 'Reports',
    labelBn: 'রিপোর্টস',
    description: 'Financial tables, statements, and print/PDF previews',
  },
  {
    key: 'landing',
    label: 'Landing',
    labelBn: 'ল্যান্ডিং',
    description: 'Public marketing hero, 3D showcase, and pricing',
  },
  {
    key: 'default',
    label: 'Other Pages',
    labelBn: 'অন্যান্য পেজ',
    description: 'Inventory, payroll, CRM, master lists, and founder tools',
  },
];

export const UX_FEATURE_META: UXFeatureMeta[] = [
  {
    key: 'skeletonReveal',
    index: 1,
    label: 'Skeleton Loader & Reveal',
    labelBn: 'স্কেলেটন লোডার ও রিভিল',
    description: 'Soft opacity and lift reveal when skeleton content mounts',
    descriptionBn: 'স্কেলেটন ও কন্টেন্ট লোড হওয়ার সময় মসৃণ রিভিল অ্যানিমেশন',
    category: 'loading',
  },
  {
    key: 'textReveal',
    index: 2,
    label: 'Text Reveal',
    labelBn: 'টেক্সট রিভিল',
    description: 'Masked crisp upward reveal for headings and empty messages',
    descriptionBn: 'হেডিং ও গুরুত্বপূর্ণ বার্তার জন্য ক্লিন টেক্সট রিভিল',
    category: 'typography',
  },
  {
    key: 'shimmerText',
    index: 3,
    label: 'Shimmer Text',
    labelBn: 'শিমার টেক্সট',
    description: 'Subtle GPU sheen highlight for syncing/loading labels',
    descriptionBn: 'সিঙ্ক বা লোডিং লেবেলের ওপর সূক্ষ্ম শিমার হাইলাইট',
    category: 'typography',
  },
  {
    key: 'organicShimmer',
    index: 4,
    label: 'Organic Shimmer',
    labelBn: 'অর্গানিক শিমার',
    description: 'Multi-stop feathered shimmer wave on SkeletonLoader bones',
    descriptionBn: 'স্কেলেটন বোনগুলোর ওপর নরম মাল্টি-স্টপ অর্গানিক শিমার',
    category: 'loading',
  },
  {
    key: 'toastMotion',
    index: 5,
    label: 'Toast Open / Close',
    labelBn: 'টোস্ট ওপেন / ক্লোজ',
    description: 'Spring toast transitions with pause-on-hover and aria-live',
    descriptionBn: 'পজ-অন-হোভার ও অ্যাক্সেসিবল স্প্রিং টোস্ট ট্রানজিশন',
    category: 'feedback',
    riskNote: '#quota-exceeded-toast remains protected and untouched',
  },
  {
    key: 'numberPopIn',
    index: 6,
    label: 'Number Pop-in',
    labelBn: 'নাম্বার পপ-ইন',
    description: 'Tabular-nums micro pop/crossfade when KPI values update',
    descriptionBn: 'KPI সংখ্যা আপডেট হলে স্মুথ ট্যাবুলার পপ-ইন ট্রানজিশন',
    category: 'typography',
  },
  {
    key: 'textStateSwaps',
    index: 7,
    label: 'Text State Swaps',
    labelBn: 'টেক্সট স্টেট সোয়াপ',
    description: 'Clean vertical swap when button or status labels change',
    descriptionBn: 'বাটন বা স্ট্যাটাস টেক্সট পরিবর্তনের সময় ক্লিন সোয়াপ',
    category: 'typography',
  },
  {
    key: 'successCheck',
    index: 8,
    label: 'Success Check',
    labelBn: 'সাকসেস চেক',
    description: 'Vector stroke-draw checkmark for save/verify/toast success',
    descriptionBn: 'সেভ ও সফল অ্যাকশনে SVG স্ট্রোক-ড্র চেকমার্ক',
    category: 'feedback',
  },
  {
    key: 'errorShake',
    index: 9,
    label: 'Error State Shake',
    labelBn: 'এরর স্টেট শেক',
    description: 'Short horizontal recoil shake on validation errors',
    descriptionBn: 'ফর্ম ভ্যালিডেশন এররে সংক্ষিপ্ত হরাইজন্টাল শেক',
    category: 'feedback',
  },
  {
    key: 'toggleSquash',
    index: 10,
    label: 'Toggle Squash',
    labelBn: 'টগল স্কোয়াশ',
    description: 'Spring thumb stretch and tap squash in ConfigToggleRow',
    descriptionBn: 'সুইচ টগল করার সময় স্প্রিং ও স্কোয়াশ অনুভূতি',
    category: 'interaction',
  },
  {
    key: 'tapPillGlide',
    index: 11,
    label: 'Tap Pill Glide',
    labelBn: 'ট্যাপ পিল গ্লাইড',
    description: 'Scoped layoutId gliding pill indicator for segmented tabs',
    descriptionBn: 'ট্যাব পরিবর্তনের সময় স্কোপড গ্লাইডিং পিল ইন্ডিকেটর',
    category: 'interaction',
    riskNote: 'Always isolated inside a unique LayoutGroup id',
  },
  {
    key: 'skeletonHandoff',
    index: 12,
    label: 'Skeleton Handoff',
    labelBn: 'স্কেলেটন হ্যান্ডঅফ',
    description: 'Reserved-height crossfade from skeleton to loaded content',
    descriptionBn: 'লেআউট শিফট ছাড়াই স্কেলেটন থেকে ডেটায় স্মুথ ক্রসফেড',
    category: 'loading',
    riskNote: 'Preserves min-height to prevent Cumulative Layout Shift',
  },
  {
    key: 'buttonToProgress',
    index: 13,
    label: 'Button to Progress',
    labelBn: 'বাটন টু প্রোগ্রেস',
    description: 'Idle/loading/success/error morphing inside action buttons',
    descriptionBn: 'বাটনের ভেতরেই লোডিং, সাকসেস ও এরর স্টেট ট্রানজিশন',
    category: 'feedback',
  },
  {
    key: 'velocityTilt',
    index: 14,
    label: 'Velocity Tilt',
    labelBn: 'ভেলোসিটি টিল্ট',
    description: '3D mouse-tracking spring tilt on the landing hero stage',
    descriptionBn: 'শুধু ল্যান্ডিং পেজে মাউস-ট্র্যাকিং 3D টিল্ট ইফেক্ট',
    category: 'interaction',
    riskNote: 'Recommended ONLY on Landing page to keep ERP tables calm',
    landingRecommendedOnly: true,
  },
  {
    key: 'pulseToConfirm',
    index: 15,
    label: 'Pulse to Confirm',
    labelBn: 'পালস টু কনফার্ম',
    description: 'Two-step inline pulse confirm for sensitive actions',
    descriptionBn: 'গুরুত্বপূর্ণ অ্যাকশনে দুই-ধাপের ইনলাইন পালস কনফার্মেশন',
    category: 'interaction',
  },
  {
    key: 'expandSameElement',
    index: 16,
    label: 'Expand Same Element',
    labelBn: 'এক্সপ্যান্ড সেম এলিমেন্ট',
    description: 'Shared-element expansion inside scoped LayoutGroup',
    descriptionBn: 'একই কার্ড থেকে মসৃণভাবে বিস্তার (স্কোপড layoutId)',
    category: 'layout',
    riskNote: 'Uses isolated LayoutGroup id to avoid cross-view jumps',
  },
  {
    key: 'stageFocus',
    index: 17,
    label: 'Stage the Focus',
    labelBn: 'স্টেজ দ্য ফোকাস',
    description: 'Animated backdrop dim/blur and dialog scale in EnterpriseModal',
    descriptionBn: 'মডাল ওপেন/ক্লোজে স্টেজড ব্যাকড্রপ ও স্কেল ট্রানজিশন',
    category: 'layout',
  },
  {
    key: 'fittsLaw',
    index: 18,
    label: "Fitts's Law Targets",
    labelBn: 'ফিটস ল হিট টার্গেট',
    description: 'Comfortable invisible hit-areas on small icon actions',
    descriptionBn: 'টেবিল ঘনত্ব ঠিক রেখে ছোট আইকন বাটনে সহজ ক্লিক-এরিয়া',
    category: 'layout',
    riskNote: 'Does not expand dense ERP table rows',
  },
  {
    key: 'hicksLaw',
    index: 19,
    label: "Hick's Law Grouping",
    labelBn: 'হিকস ল গ্রুপিং',
    description: 'Progressive overflow grouping for secondary toolbar actions',
    descriptionBn: 'মূল অ্যাকশন সামনে রেখে অতিরিক্ত বাটন ওভারফ্লো মেনুতে সাজানো',
    category: 'layout',
    riskNote: 'Preserves all existing keyboard shortcuts',
  },
  {
    key: 'emptyState',
    index: 20,
    label: 'Empty State Motion',
    labelBn: 'এম্পটি স্টেট মোশন',
    description: 'Respectful mount reveal and reduced-motion-safe orbit ring',
    descriptionBn: 'রিডিউসড-মোশন বান্ধব এম্পটি স্টেট রিভিল ও রিং অ্যানিমেশন',
    category: 'loading',
  },
];

export const ALL_UX_FEATURE_KEYS: UXFeatureKey[] = UX_FEATURE_META.map((m) => m.key);
export const ALL_UX_PAGE_KEYS: UXPageKey[] = UX_PAGE_META.map((p) => p.key);

export const DEFAULT_UX_MATRIX: UXMatrixConfig = {
  version: 1,
  updatedAt: '2026-12-28T00:00:00.000Z',
  preset: 'balanced',
  global: {
    skeletonReveal: true,
    textReveal: true,
    shimmerText: true,
    organicShimmer: true,
    toastMotion: true,
    numberPopIn: true,
    textStateSwaps: true,
    successCheck: true,
    errorShake: true,
    toggleSquash: true,
    tapPillGlide: true,
    skeletonHandoff: true,
    buttonToProgress: true,
    velocityTilt: false, // Landing-only opt-in by default
    pulseToConfirm: true,
    expandSameElement: true,
    stageFocus: true,
    fittsLaw: true,
    hicksLaw: true,
    emptyState: true,
  },
  pages: {
    dashboard: {
      velocityTilt: false,
    },
    voucherEntry: {
      // Keep high-speed keyboard voucher entry ultra crisp & distraction-free
      textReveal: false,
      shimmerText: false,
      velocityTilt: false,
      expandSameElement: false,
    },
    settings: {
      velocityTilt: false,
    },
    reports: {
      // Keep dense financial reports crisp and print-safe
      textReveal: false,
      numberPopIn: false,
      velocityTilt: false,
    },
    landing: {
      velocityTilt: true,
      textReveal: true,
      shimmerText: true,
      numberPopIn: true,
    },
    default: {
      velocityTilt: false,
    },
  },
};

export function createUXPresetConfig(
  preset: 'minimal' | 'balanced' | 'showcase'
): UXMatrixConfig {
  const now = new Date().toISOString();

  if (preset === 'minimal') {
    return {
      version: 1,
      updatedAt: now,
      preset: 'minimal',
      global: {
        skeletonReveal: true,
        textReveal: false,
        shimmerText: false,
        organicShimmer: false,
        toastMotion: true,
        numberPopIn: false,
        textStateSwaps: false,
        successCheck: true,
        errorShake: true,
        toggleSquash: false,
        tapPillGlide: false,
        skeletonHandoff: true,
        buttonToProgress: true,
        velocityTilt: false,
        pulseToConfirm: true,
        expandSameElement: false,
        stageFocus: true,
        fittsLaw: true,
        hicksLaw: true,
        emptyState: false,
      },
      pages: {
        dashboard: {},
        voucherEntry: {},
        settings: {},
        reports: {},
        landing: { velocityTilt: false },
        default: {},
      },
    };
  }

  if (preset === 'showcase') {
    return {
      version: 1,
      updatedAt: now,
      preset: 'showcase',
      global: {
        skeletonReveal: true,
        textReveal: true,
        shimmerText: true,
        organicShimmer: true,
        toastMotion: true,
        numberPopIn: true,
        textStateSwaps: true,
        successCheck: true,
        errorShake: true,
        toggleSquash: true,
        tapPillGlide: true,
        skeletonHandoff: true,
        buttonToProgress: true,
        velocityTilt: false, // Even in showcase, keep ERP tables flat; landing turns it on
        pulseToConfirm: true,
        expandSameElement: true,
        stageFocus: true,
        fittsLaw: true,
        hicksLaw: true,
        emptyState: true,
      },
      pages: {
        dashboard: { textReveal: true, numberPopIn: true, velocityTilt: false },
        voucherEntry: { textReveal: true, velocityTilt: false },
        settings: { velocityTilt: false },
        reports: { velocityTilt: false },
        landing: { velocityTilt: true },
        default: { velocityTilt: false },
      },
    };
  }

  return {
    ...DEFAULT_UX_MATRIX,
    updatedAt: now,
    global: { ...DEFAULT_UX_MATRIX.global },
    pages: {
      dashboard: { ...DEFAULT_UX_MATRIX.pages.dashboard },
      voucherEntry: { ...DEFAULT_UX_MATRIX.pages.voucherEntry },
      settings: { ...DEFAULT_UX_MATRIX.pages.settings },
      reports: { ...DEFAULT_UX_MATRIX.pages.reports },
      landing: { ...DEFAULT_UX_MATRIX.pages.landing },
      default: { ...DEFAULT_UX_MATRIX.pages.default },
    },
  };
}

export function resolveUXPageFromPath(pathname?: string): UXPageKey {
  const path = (
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
  )
    .toLowerCase()
    .trim();

  if (
    path === '/' ||
    path === '/landing' ||
    path === '/home' ||
    path === '/pricing' ||
    path === '/about' ||
    path === '/contact' ||
    path === '/features'
  ) {
    return 'landing';
  }
  if (path.includes('/dashboard') || path.includes('/workbench')) {
    return 'dashboard';
  }
  if (
    path.includes('/voucher') ||
    path.includes('/sales-entry') ||
    path.includes('/purchase-entry') ||
    path.includes('/receipt') ||
    path.includes('/payment') ||
    path.includes('/contra') ||
    path.includes('/journal')
  ) {
    return 'voucherEntry';
  }
  if (path.includes('/settings') || path.includes('/preferences')) {
    return 'settings';
  }
  if (
    path.includes('/report') ||
    path.includes('/balance-sheet') ||
    path.includes('/profit-loss') ||
    path.includes('/trial-balance') ||
    path.includes('/daybook') ||
    path.includes('/ledger') ||
    path.includes('/stock-summary') ||
    path.includes('/cash-flow') ||
    path.includes('/fund-flow') ||
    path.includes('/register') ||
    path.includes('/pay-sheet') ||
    path.includes('/pay-slip')
  ) {
    return 'reports';
  }
  return 'default';
}

export function sanitizeUXMatrix(raw: unknown): UXMatrixConfig {
  const fallback = createUXPresetConfig('balanced');
  if (!raw || typeof raw !== 'object') return fallback;

  const candidate = raw as Partial<UXMatrixConfig>;
  const global: Record<UXFeatureKey, boolean> = { ...fallback.global };
  if (candidate.global && typeof candidate.global === 'object') {
    for (const key of ALL_UX_FEATURE_KEYS) {
      if (typeof (candidate.global as Record<string, unknown>)[key] === 'boolean') {
        global[key] = (candidate.global as Record<string, boolean>)[key];
      }
    }
  }

  const pages: Record<UXPageKey, Partial<Record<UXFeatureKey, boolean>>> = {
    dashboard: {},
    voucherEntry: {},
    settings: {},
    reports: {},
    landing: {},
    default: {},
  };

  if (candidate.pages && typeof candidate.pages === 'object') {
    for (const page of ALL_UX_PAGE_KEYS) {
      const pageObj = (candidate.pages as Record<string, unknown>)[page];
      if (pageObj && typeof pageObj === 'object') {
        const cleanPage: Partial<Record<UXFeatureKey, boolean>> = {};
        for (const key of ALL_UX_FEATURE_KEYS) {
          const val = (pageObj as Record<string, unknown>)[key];
          if (typeof val === 'boolean') {
            cleanPage[key] = val;
          }
        }
        pages[page] = cleanPage;
      }
    }
  }

  const validPresets = new Set(['custom', 'minimal', 'balanced', 'showcase']);
  const preset =
    typeof candidate.preset === 'string' && validPresets.has(candidate.preset)
      ? (candidate.preset as UXMatrixConfig['preset'])
      : 'custom';

  return {
    version: 1,
    updatedAt:
      typeof candidate.updatedAt === 'string'
        ? candidate.updatedAt
        : new Date().toISOString(),
    preset,
    global,
    pages,
  };
}

export function loadUXMatrix(): UXMatrixConfig {
  if (typeof window === 'undefined') {
    return DEFAULT_UX_MATRIX;
  }
  try {
    const raw = window.localStorage.getItem(UX_MATRIX_STORAGE_KEY);
    if (!raw) return DEFAULT_UX_MATRIX;
    return sanitizeUXMatrix(JSON.parse(raw));
  } catch {
    return DEFAULT_UX_MATRIX;
  }
}

export function saveUXMatrix(config: UXMatrixConfig): UXMatrixConfig {
  const sanitized = sanitizeUXMatrix({
    ...config,
    updatedAt: new Date().toISOString(),
  });
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(UX_MATRIX_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Storage quota or privacy mode fallback — keep runtime state reactive
    }
    window.dispatchEvent(
      new CustomEvent<UXMatrixConfig>(UX_MATRIX_EVENT_NAME, { detail: sanitized })
    );
  }
  return sanitized;
}

export function resolveUXFeature(
  config: UXMatrixConfig,
  key: UXFeatureKey,
  page: UXPageKey = 'default'
): boolean {
  const pageOverride = config.pages?.[page]?.[key];
  if (typeof pageOverride === 'boolean') {
    return pageOverride;
  }
  return Boolean(config.global?.[key]);
}

/**
 * Generates a ready-to-paste TypeScript declaration for baking the Founder's
 * chosen UX Matrix configuration directly into source code with zero Firestore I/O.
 *
 * Bake workflow:
 * 1. Configure flags in Founder Panel -> UX & Motion Matrix (/founder/ux-matrix).
 * 2. Click "Copy TS Snippet" to copy the output of this function.
 * 3. Replace `DEFAULT_UX_MATRIX` in `src/config/uxMatrixConfig.ts`.
 * 4. Commit and rebuild/deploy so every browser starts with those baked defaults.
 */
export function exportUXMatrixSnippet(config: UXMatrixConfig): string {
  const json = JSON.stringify(
    {
      version: 1,
      updatedAt: config.updatedAt,
      preset: config.preset,
      global: config.global,
      pages: config.pages,
    },
    null,
    2
  );
  return `// Paste over DEFAULT_UX_MATRIX in src/config/uxMatrixConfig.ts and rebuild.\nexport const DEFAULT_UX_MATRIX: UXMatrixConfig = ${json};`;
}
