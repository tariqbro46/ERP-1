export interface ReleaseNoteItem {
  id: string;
  title: string;
  bnTitle: string;
  description: string;
  bnDescription: string;
  module?: string;
  badge?: string;
}

export interface ReleaseVersion {
  version: string;
  releaseDate: string;
  bnReleaseDate: string;
  title: string;
  bnTitle: string;
  summary: string;
  bnSummary: string;
  isLatest?: boolean;
  newFeatures: ReleaseNoteItem[];
  improvements: ReleaseNoteItem[];
  bugFixes: ReleaseNoteItem[];
}

export const LATEST_VERSION = "v1.9.9.58";
export const LAST_SEEN_VERSION_KEY = "tallyflow_last_seen_release_version";

export const RELEASE_NOTES: ReleaseVersion[] = [
  {
    version: "v1.9.9.58",
    releaseDate: "January 1, 2027",
    bnReleaseDate: "১ জানুয়ারি, ২০২৭",
    title: "Limit Upgrade Negotiation Drawer, Audit History & Server Transaction Fixes",
    bnTitle: "লিমিট আপগ্রেড নেগোসিয়েশন ড্রয়ার, অডিট হিস্ট্রি ও সার্ভার ট্রানজ্যাকশন ফিক্স",
    summary: "Introduces the full Quota / Limit Upgrade Request, Founder Negotiation & Immutable History workflow with docked right-side slide-over drawers, compact tables without a separate UNLIMITED column, hardened Admin SDK IAM handling, top-level dot-notation FieldValue.delete() fixes, and synced Firestore rules & security tests.",
    bnSummary: "কোটা / লিমিট আপগ্রেড রিকোয়েস্ট, ফাউন্ডার নেগোসিয়েশন ও ইমিউটেবল হিস্ট্রি ওয়ার্কফ্লো যুক্ত করা হয়েছে—ডানপাশের স্লাইড-ওভার ড্রয়ার (LimitSideDrawer), আলাদা UNLIMITED কলাম ছাড়া কম্প্যাক্ট টেবিল ও ১-ক্লিক কপি/রিসেট, Admin SDK IAM এরর হ্যান্ডলিং, টপ-লেভেল ডট-নোটেশন FieldValue.delete() ফিক্স এবং সিঙ্কড firestore.rules ও সিকিউরিটি টেস্টসহ।",
    isLatest: true,
    newFeatures: [
      {
        id: "feat-19958-limit-upgrade-workflow",
        title: "Quota / Limit Upgrade Request, Negotiation & Immutable History",
        bnTitle: "কোটা / লিমিট আপগ্রেড রিকোয়েস্ট, নেগোসিয়েশন ও ইমিউটেবল হিস্ট্রি",
        description: "Companies can request multi-dimension limit upgrades (with 1 active pending request guard and demo mode support), while the Founder can invite companies, negotiate overrides up or down, and record immutable audit history and notifications via server-only Admin transactions.",
        bnDescription: "কোম্পানিগুলো একাধিক ডাইমেনশনে লিমিট আপগ্রেড রিকোয়েস্ট করতে পারে (১টি পেন্ডিং গার্ড ও ডেমো মোডসহ) এবং ফাউন্ডার সার্ভার-অনলি Admin ট্রানজ্যাকশনের মাধ্যমে ইনভাইট, নেগোসিয়েট, অনুমোদন/প্রত্যাখ্যান ও ইমিউটেবল অডিট হিস্ট্রি সংরক্ষণ করতে পারেন।",
        module: "Subscription & Founder",
        badge: "New"
      }
    ],
    improvements: [
      {
        id: "imp-19958-side-drawer-ux",
        title: "Right-Side Slide-Over Drawers & Compact Inline Quick Actions",
        bnTitle: "ডানপাশের স্লাইড-ওভার ড্রয়ার ও কম্প্যাক্ট ইনলাইন কুইক অ্যাকশন",
        description: "Replaced centered popups in LimitUpgradeRequestModal.tsx and FounderLimitRequestsView.tsx with LimitSideDrawer (Escape & backdrop close, sticky footer), dropped the separate UNLIMITED column, added clickable Current/Requested value copy, auto-select inputs, and inline +500/∞/Keep/Reset actions.",
        bnDescription: "LimitUpgradeRequestModal.tsx ও FounderLimitRequestsView.tsx-এর সেন্টার্ড মডালকে LimitSideDrawer-এ রূপান্তর করা হয়েছে, আলাদা UNLIMITED কলাম বাদ দিয়ে ক্লিকেবল Current/Requested কপি, অটো-সিলেক্ট ইনপুট এবং +500/∞/Keep/Reset কুইক অ্যাকশন যুক্ত করা হয়েছে।",
        module: "UI & UX",
        badge: "Improved"
      }
    ],
    bugFixes: [
      {
        id: "fix-19958-server-dot-notation-iam",
        title: "Server Admin SDK IAM Handling & Nested FieldValue.delete() Fix",
        bnTitle: "সার্ভার Admin SDK IAM হ্যান্ডলিং ও নেস্টেড FieldValue.delete() ফিক্স",
        description: "Replaced nested FieldValue.delete() inside limitRequestAccess with top-level dot-notation paths via tx.update in POST /api/founder/limit-requests/:requestId/decide, added clean IAM PERMISSION_DENIED/propagation error mapping across server.ts, and kept firestore.rules, firestore.rules.staging, firebase-blueprint.json, and security tests in parity.",
        bnDescription: "POST /api/founder/limit-requests/:requestId/decide-এ নেস্টেড FieldValue.delete()-এর বদলে tx.update দিয়ে টপ-লেভেল ডট-নোটেশন ব্যবহার করা হয়েছে, server.ts-এ পরিষ্কার IAM PERMISSION_DENIED হ্যান্ডলিং যোগ করা হয়েছে এবং firestore.rules/staging, blueprint ও সিকিউরিটি টেস্ট সিঙ্ক রাখা হয়েছে।",
        module: "Backend & Security",
        badge: "Fixed"
      }
    ]
  },
  {
    version: "v1.9.9.57",
    releaseDate: "December 31, 2026",
    bnReleaseDate: "৩১ ডিসেম্বর, ২০২৬",
    title: "Cache Hardening, RBAC/Rules Parity & Production Hotfixes",
    bnTitle: "ক্যাশ হার্ডেনিং, RBAC/রুলস প্যারিটি ও প্রোডাকশন হটফিক্স",
    summary: "Hardens the unified L1/L2 cache and cross-tab sync engine, aligns Firestore production/staging rules with explicit allowlists and emailVerified gates, strengthens admin user provisioning in server.ts, and resolves print, Service Worker, Ratio Analysis, notification, and accessibility issues.",
    bnSummary: "L1/L2 ক্যাশ ও ক্রস-ট্যাব সিঙ্ক ইঞ্জিন আরও নিরাপদ করা হয়েছে, firestore.rules ও staging-এ allowlist এবং emailVerified চেক সমন্বয় করা হয়েছে, server.ts-এ অ্যাডমিন ইউজার তৈরির নিরাপত্তা বাড়ানো হয়েছে এবং প্রিন্ট, Service Worker, Ratio Analysis, নোটিফিকেশন ও অ্যাক্সেসিবিলিটি সমস্যা সমাধান করা হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-19957-cache-engine-telemetry",
        title: "Hardened L1/L2 Cache Engine & Observability Controls",
        bnTitle: "হার্ডেনড L1/L2 ক্যাশ ইঞ্জিন ও অবজারভেবিলিটি কন্ট্রোল",
        description: "Added exponential IndexedDB open backoff, orphan handle cleanup, epoch pruning, protected screenshot namespace guards, monotonic sequence-deduped BroadcastChannel sync, and truncated-query detection.",
        bnDescription: "IndexedDB এক্সপোনেনশিয়াল ব্যাকঅফ, অরফান হ্যান্ডেল ক্লিনআপ, ইপক প্রুনিং, স্ক্রিনশট নেমস্পেস সুরক্ষা, সিকোয়েন্স-ভিত্তিক BroadcastChannel সিঙ্ক এবং ট্রাঙ্কেটেড কোয়েরি ডিটেকশন যুক্ত করা হয়েছে।",
        module: "Cache & Sync",
        badge: "New"
      }
    ],
    improvements: [
      {
        id: "imp-19957-sw-print-a11y",
        title: "Service Worker, Print Security & Accessibility Refinements",
        bnTitle: "Service Worker, প্রিন্ট নিরাপত্তা ও অ্যাক্সেসিবিলিটি উন্নয়ন",
        description: "Serialized SW cache trimming, added safe controllerchange reload handoff with mobile banner docking, tightened SVG/CSS print sanitization and iframe sandboxing, added warning styles across all 9 notification themes, improved ARIA labels/roles, and expanded reduced-motion coverage.",
        bnDescription: "SW ক্যাশ ট্রিমিং সিরিয়ালাইজেশন, নিরাপদ controllerchange রিলোড হ্যান্ডঅফ ও মোবাইল ব্যানার, কঠোর SVG/CSS প্রিন্ট স্যানিটাইজেশন ও iframe স্যান্ডবক্সিং, ৯টি নোটিফিকেশন থিমে warning স্টাইল, ARIA লেবেল/রোল ও reduced-motion সাপোর্ট উন্নত করা হয়েছে।",
        module: "UI, Print & PWA",
        badge: "Improved"
      }
    ],
    bugFixes: [
      {
        id: "fix-19957-rbac-rules-parity",
        title: "RBAC, Rules Parity & Admin Provisioning Hotfixes",
        bnTitle: "RBAC, রুলস প্যারিটি ও অ্যাডমিন প্রভিশনিং হটফিক্স",
        description: "Blocked non-founder peer-admin creation and founder impersonation in server.ts, returned verificationLink for admin-created users, switched company admin profile updates to an explicit allowlist, protected company ownerId from deletion, synced firestore.rules and firestore.rules.staging, enforced case-insensitive rolePermissions lookup, and added zero/negative base guards in Ratio Analysis.",
        bnDescription: "server.ts-এ নন-ফাউন্ডার অ্যাডমিন তৈরি ও ফাউন্ডার ইম্পারসনেশন বন্ধ, অ্যাডমিন-তৈরি ইউজারদের জন্য verificationLink রিটার্ন, কোম্পানি অ্যাডমিন আপডেটে allowlist, ownerId ডিলিট সুরক্ষা, firestore.rules ও staging সিঙ্ক, case-insensitive rolePermissions চেক এবং Ratio Analysis-এ জিরো/নেগেটিভ বেস গার্ড যুক্ত করা হয়েছে।",
        module: "Security & Rules",
        badge: "Fix"
      }
    ]
  },
  {
    version: "v1.9.9.56",
    releaseDate: "December 28, 2026",
    bnReleaseDate: "২৮ ডিসেম্বর, ২০২৬",
    title: "UX/Motion Matrix, Full-App Audit Fixes (F-01–F-21) & Compact Founder Headers",
    bnTitle: "UX/মোশন ম্যাট্রিক্স, পূর্ণাঙ্গ অডিট সমাধান (F-01–F-21) ও কম্প্যাক্ট ফাউন্ডার হেডার",
    summary: "Adds the 20-item UX/Motion system with mandatory Founder UX Matrix (/founder/ux-matrix, zero-Firestore localStorage fallback), resolves all Critical, High, Medium, and Low audit findings (F-01 through F-21), and compacts headers across all Founder Control Panel views.",
    bnSummary: "জিরো-ফায়ারস্টোর localStorage ফলব্যাকসহ ২০-আইটেম UX/মোশন সিস্টেম ও বাধ্যতামূলক Founder UX Matrix (/founder/ux-matrix) যুক্ত করা হয়েছে, সব Critical, High, Medium ও Low অডিট সমস্যা (F-01–F-21) সমাধান করা হয়েছে এবং সকল Founder Control Panel পেজের হেডার সংক্ষিপ্ত ও একক-সারির করা হয়েছে।",
    newFeatures: [
      {
        id: "feat-19956-ux-matrix",
        title: "20-Item UX/Motion System & Mandatory Founder UX Matrix",
        bnTitle: "২০-আইটেম UX/মোশন সিস্টেম ও বাধ্যতামূলক Founder UX Matrix",
        description: "Introduced /founder/ux-matrix with global and per-page motion controls stored locally (zero Firestore reads/writes), bundled defaults export snippet, prefers-reduced-motion compliance, and @media print motion suppression.",
        bnDescription: "জিরো-ফায়ারস্টোর রিড/রাইটসহ লোকালি সংরক্ষিত গ্লোবাল ও পেজ-ভিত্তিক ২০টি UX/মোশন কন্ট্রোল (/founder/ux-matrix), ডিফল্ট এক্সপোর্ট স্নিপেট, prefers-reduced-motion ও @media print সাপোর্ট যুক্ত করা হয়েছে।",
        module: "UI/UX & Founder Panel",
        badge: "New"
      }
    ],
    improvements: [
      {
        id: "imp-19956-founder-headers",
        title: "Single-Row Compact Headers Across All Founder Views",
        bnTitle: "সব Founder পেজে একক-সারির কম্প্যাক্ট হেডার",
        description: "Removed explanatory subtitles, helper text, and notice strips below the category tab bar and tightened vertical padding across FounderPanel and all sub-views to maximize viewport height.",
        bnDescription: "ডেটা টেবিল ও সেটিংস অংশে বেশি জায়গা দিতে FounderPanel ও সকল সাব-ভিউ থেকে সাবটাইটেল, সহায়ক লেখা ও ট্যাব বারের নিচের নোটিস স্ট্রিপ সরিয়ে উল্লম্ব প্যাডিং কমানো হয়েছে।",
        module: "Founder Panel",
        badge: "Improved"
      }
    ],
    bugFixes: [
      {
        id: "fix-19956-audit-f01-f21",
        title: "Full-App Audit Hardening (F-01 through F-21)",
        bnTitle: "পূর্ণাঙ্গ অ্যাপ অডিট সমাধান (F-01 থেকে F-21)",
        description: "Resolved all Critical, High, Medium, and Low audit findings: notification listener throttling & status filtering, case-insensitive Admin checks, safe React logo fallback, html2canvas/package.json & tsconfig alignment, hardened Auth.tsx calls, print HTML sanitization, PDF blob revocation, modal/toast z-index stacking, Gold Plan broad module IDs, paginated 450-doc tenant quota resets, desktopService backup wiring, Ratio Analysis N/A handling for negative bases, and LATEST_VERSION fallback sync.",
        bnDescription: "নোটিফিকেশন লিসেনার থ্রটল ও status ফিল্টার, case-insensitive Admin চেক, নিরাপদ React লোগো ফলব্যাক, package.json ও tsconfig ফিক্স, Auth.tsx হার্ডেনিং, প্রিন্ট HTML স্যানিটাইজেশন, PDF blob ক্লিনআপ, মডাল/টোস্ট z-index সমন্বয়, Gold Plan ব্রড মডিউল ID, ৪৫০-ডক ব্যাচ কোটা রিসেট, desktopService ব্যাকআপ ওয়্যারিং, Ratio Analysis-এ N/A প্রদর্শন এবং LATEST_VERSION সিঙ্কসহ F-01–F-21 সমাধান করা হয়েছে।",
        module: "Security, Quota & Core",
        badge: "Fix"
      }
    ]
  },
  {
    version: "v1.9.9.55",
    releaseDate: "December 26, 2026",
    bnReleaseDate: "২৬ ডিসেম্বর, ২০২৬",
    title: "Admin Role Normalization, Guard Fallback UI, Quota Backoff & Auto-Audit CI",
    bnTitle: "অ্যাডমিন রোল নর্মালাইজেশন, গার্ড ফলব্যাক UI, কোটা ব্যাকঅফ ও অটো-অডিট CI",
    summary: "Fixes lowercase 'admin' access-denied issues, replaces blank FeatureGuard null returns with localized fallback cards, adds 5-minute permission-denied backoff with integer/slot validation on quota flushes, unifies unread rose indicator dots, and adds the TallyFlow Auto-Audit GitHub Actions workflow.",
    bnSummary: "ছোট হাতের 'admin' রোলের অ্যাক্সেস সমস্যা সমাধান, FeatureGuard-এর ফাঁকা সাদা স্ক্রিনের বদলে বাংলা/ইংরেজি ফলব্যাক কার্ড, কোটা ফ্লাশে পূর্ণসংখ্যা ও স্লট যাচাইসহ ৫ মিনিটের ব্যাকঅফ, ইউনিফায়েড rose আনরিড ডট এবং TallyFlow Auto-Audit GitHub Actions ওয়ার্কফ্লো যুক্ত করা হয়েছে।",
    newFeatures: [
      {
        id: "feat-19955-auto-audit",
        title: "TallyFlow Auto-Audit GitHub Actions Workflow",
        bnTitle: "TallyFlow Auto-Audit GitHub Actions ওয়ার্কফ্লো",
        description: "Added .github/workflows/tallyflow-auto-audit.yml for automated TypeScript check, guardrail verification, and production build checks.",
        bnDescription: "স্বয়ংক্রিয় TypeScript চেক, গার্ডরেল যাচাই ও প্রোডাকশন বিল্ড পরীক্ষার জন্য .github/workflows/tallyflow-auto-audit.yml যুক্ত করা হয়েছে।",
        module: "CI/CD",
        badge: "New"
      }
    ],
    improvements: [
      {
        id: "imp-19955-quota-backoff",
        title: "Quota Flush Integer/Slot Validation & 5-Minute Permission Backoff",
        bnTitle: "কোটা ফ্লাশে পূর্ণসংখ্যা/স্লট যাচাই ও ৫ মিনিটের ব্যাকঅফ",
        description: "Enforced integer rounding, slot_0..slot_11 key filtering, updateDoc for user quotaUsed, and a 5-minute per-company backoff on permission-denied errors.",
        bnDescription: "কোটা ফ্লাশে Math.floor পূর্ণসংখ্যা রূপান্তর, slot_0..slot_11 স্লট যাচাই, ইউজার আপডেটে updateDoc এবং permission-denied ত্রুটিতে ৫ মিনিটের ব্যাকঅফ যোগ করা হয়েছে।",
        module: "Quota & Sync",
        badge: "Improved"
      },
      {
        id: "imp-19955-unread-dot",
        title: "Unified Rose Unread Indicator & Cleanup",
        bnTitle: "ইউনিফায়েড Rose আনরিড ইন্ডিকেটর ও ক্লিনআপ",
        description: "Standardized unread notification dots and card tints to rose-500 across top bars and profile menu, and removed unused NotificationCenter.tsx.",
        bnDescription: "টপবার ও প্রোফাইল মেনুতে আনরিড ডট ও কার্ড টিন্ট rose-500-এ একীভূত করা হয়েছে এবং অব্যবহৃত NotificationCenter.tsx মুছে ফেলা হয়েছে।",
        module: "UI/UX",
        badge: "Improved"
      }
    ],
    bugFixes: [
      {
        id: "fix-19955-admin-role-case",
        title: "Case-Insensitive Admin Role Recognition",
        bnTitle: "Case-Insensitive অ্যাডমিন রোল শনাক্তকরণ",
        description: "Added isAdminRole helper in AuthContext so lowercase 'admin' receives default Admin access in isAdmin, canResetCompanyQuota, and hasPermission without broadening Founder privileges.",
        bnDescription: "AuthContext-এ isAdminRole হেল্পার যোগ করা হয়েছে যাতে ছোট হাতের 'admin' রোলও Founder অধিকার না বাড়িয়েই isAdmin, canResetCompanyQuota ও hasPermission-এ ডিফল্ট অ্যাডমিন অ্যাক্সেস পায়।",
        module: "Auth & RBAC",
        badge: "Fix"
      },
      {
        id: "fix-19955-featureguard-fallback",
        title: "Eliminated White Dashboard on Missing Company or Denied Permission",
        bnTitle: "কোম্পানি অনুপস্থিত বা অনুমতি না থাকলে সাদা ড্যাশবোর্ড সমাধান",
        description: "Replaced null returns in FeatureGuard with bilingual loading, company-unavailable, and access-restricted cards with Retry, Back, and Logout actions.",
        bnDescription: "FeatureGuard-এ return null-এর বদলে বাংলা/ইংরেজি লোডিং, কোম্পানি অনুপলব্ধ ও অ্যাক্সেস রেস্ট্রিক্টেড কার্ডসহ Retry, Back ও Logout বাটন যুক্ত করা হয়েছে।",
        module: "Dashboard & Guards",
        badge: "Fix"
      }
    ]
  },
  {
    version: "v1.9.9.54-alpha.4",
    releaseDate: "December 24, 2026",
    bnReleaseDate: "২৪ ডিসেম্বর, ২০২৬",
    title: "Voucher Print/PDF Layout Polish, Ship-To Mill Sync & Widow-Aware Pagination",
    bnTitle: "ভাউচার প্রিন্ট/PDF লেআউট পরিমার্জন, Ship-To মিল সিঙ্ক ও উইডো-সচেতন পেজিনেশন",
    summary: "Alpha release refining voucher Print/PDF item row spacing, header/meta grid order, company-scoped party & Ship to/Delivery to display toggles, two-way ledger mill_warehouses sync, multi-unit total line wrapping, ৳/nowrap alignment, footerNote TDZ fix, and height/flow-based pagination with single-item widow pull-up and balanced fallback splits.",
    bnSummary: "আলফা রিলিজ: ভাউচার প্রিন্ট/PDF আইটেম রো স্পেসিং, হেডার/মেটা গ্রিড ক্রম, কোম্পানি-ভিত্তিক পার্টি ও Ship to/Delivery to ডিসপ্লে সেটিংস, লেজার mill_warehouses টু-ওয়ে সিঙ্ক, মাল্টি-ইউনিট টোটাল লাইন র‍্যাপিং, ৳/nowrap অ্যালাইনমেন্ট, footerNote TDZ ফিক্স এবং উইডো পুল-আপ ও ব্যালেন্সড ফলব্যাকসহ হাইট-ভিত্তিক পেজিনেশন যুক্ত করা হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-alpha4-shipto-mill-sync",
        title: "Company-Scoped Party & Ship to/Delivery to Settings with Two-Way Mill Sync",
        bnTitle: "কোম্পানি-ভিত্তিক পার্টি ও Ship to/Delivery to সেটিংস এবং টু-ওয়ে মিল সিঙ্ক",
        description: "Added per-company Print/PDF party and Ship to/Delivery to visibility toggles, Voucher Configuration toggle with Tab navigation, and automatic upsert sync between Voucher Entry Ship to details and ledger mill_warehouses locations.",
        bnDescription: "প্রতিটি কোম্পানির জন্য প্রিন্ট/PDF-এ পার্টি ও Ship to/Delivery to ফিল্ড টগল, Tab নেভিগেশনসহ ভাউচার কনফিগারেশন টগল এবং ভাউচার এন্ট্রির Ship to তথ্য ও লেজারের mill_warehouses তালিকার মধ্যে স্বয়ংক্রিয় টু-ওয়ে সিঙ্ক যুক্ত করা হয়েছে।",
        module: "Vouchers & Settings",
        badge: "NEW"
      }
    ],
    improvements: [
      {
        id: "imp-alpha4-print-pdf-pagination",
        title: "Flow-Based Description Pagination, Widow Pull-Up & Stacked Summary Block",
        bnTitle: "ফ্লো-ভিত্তিক বিবরণ পেজিনেশন, উইডো পুল-আপ ও স্ট্যাকড সামারি ব্লক",
        description: "Replaced the fixed 10-item Page 1 cap with height/flow-based pagination, added compact single-page pull-up for 1-item widow tails and balanced multi-page fallback splits, anchored Page 1 meta/Ship-to blocks above the item table, stacked Subtotal/Discount/Tax directly above Total, enforced multi-unit total line wrapping, restored ৳ currency symbols, and added nowrap on Quantity/Rate/per/Amount cells.",
        bnDescription: "ফিক্সড ১০-আইটেম পেজ ১ ক্যাপ বাদ দিয়ে হাইট/ফ্লো-ভিত্তিক পেজিনেশন, ১-আইটেম উইডো টেইলের জন্য কম্প্যাক্ট পুল-আপ ও ব্যালেন্সড মাল্টি-পেজ ফলব্যাক, পেজ ১-এ হেডার/Ship-to অ্যাঙ্করিং, Total-এর ঠিক ওপরে স্ট্যাকড Subtotal/Discount/Tax ব্লক, মাল্টি-ইউনিট টোটাল লাইন র‍্যাপিং, ৳ চিহ্ন পুনরুদ্ধার এবং Quantity/Rate/per/Amount সেলে nowrap নিশ্চিত করা হয়েছে।",
        module: "Print & PDF",
        badge: "IMPROVEMENT"
      }
    ],
    bugFixes: [
      {
        id: "fix-alpha4-footernote-tdz",
        title: "Fixed footerNote Temporal Dead Zone ReferenceError in Voucher Print/PDF",
        bnTitle: "ভাউচার প্রিন্ট/PDF-এ footerNote TDZ ReferenceError সমাধান",
        description: "Initialized footerNote before buildSalesPurchaseBoxedContent inside buildVoucherPrintHtml to prevent runtime ReferenceError during voucher PDF downloads.",
        bnDescription: "ভাউচার PDF ডাউনলোডের সময় রানটাইম ReferenceError এড়াতে buildVoucherPrintHtml-এ buildSalesPurchaseBoxedContent কলের আগেই footerNote ইনিশিয়ালাইজ করা হয়েছে।",
        module: "Print & PDF",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.54-alpha.3",
    releaseDate: "December 22, 2026",
    bnReleaseDate: "২২ ডিসেম্বর, ২০২৬",
    title: "Quota Banner Removal, Settings Normalization Lock, Mobile Upgrade & Daybook Party Resolution",
    bnTitle: "কোটা ব্যানার অপসারণ, সেটিংস নর্মালাইজেশন লক, মোবাইল আপগ্রেড ও ডেবুক পার্টি রিজোলিউশন",
    summary: "Alpha release fixing quota tracking guards and removing synthetic cache multipliers, removing the top quota warning banner while keeping the bottom toast and full-width layouts, upgrading mobile UI (< 768px), fixing PURCHASE/SALES party Particulars in Daybook and LedgerStatement matching, cleaning verified dead code, and sealing P1 persistence/normalization leaks in SettingsContext.",
    bnSummary: "আলফা রিলিজ: কোটা ট্র্যাকিং গার্ড ফিক্স ও সিনথেটিক ক্যাশ মাল্টিপ্লায়ার অপসারণ, ফুল-উইডথ লেআউট ও নিচের টোস্ট অক্ষত রেখে উপরের কোটা ব্যানার অপসারণ, মোবাইল UI আপগ্রেড (< 768px), ডেবুকে PURCHASE/SALES পার্টি Particulars ও LedgerStatement ম্যাচিং ফিক্স, ভেরিফায়েড ডেড কোড ক্লিনআপ এবং SettingsContext-এর P1 নর্মালাইজেশন/পারসিস্টেন্স লিক বন্ধ করা হয়েছে।",
    isLatest: false,
    newFeatures: [],
    improvements: [
      {
        id: "imp-alpha3-mobile-cleanup-settings-lock",
        title: "Locked Baseline Normalization & Verified Dead Code Cleanup",
        bnTitle: "লকড বেসলাইন নর্মালাইজেশন ও ভেরিফায়েড ডেড কোড ক্লিনআপ",
        description: "Sealed internal persistence leaks in SettingsContext across pickNormalizedMasterOverlay, sanitizeCompanySettingsPayload, read/writeFounderMasterDefaults, and system/config snapshot merges without altering locked UI defaults. Removed verified unused imports/options and kept desktop full-width layouts untouched.",
        bnDescription: "লকড UI ডিফল্ট অপরিবর্তিত রেখে SettingsContext-এর pickNormalizedMasterOverlay, sanitizeCompanySettingsPayload, read/writeFounderMasterDefaults এবং system/config স্ন্যাপশট মার্জের ইন্টারনাল পারসিস্টেন্স লিক বন্ধ করা হয়েছে। ভেরিফায়েড অব্যবহৃত ইম্পোর্ট/অপশন সরানো হয়েছে এবং ডেস্কটপ ফুল-উইডথ লেআউট অক্ষত রাখা হয়েছে।",
        module: "Settings & Reliability",
        badge: "IMPROVEMENT"
      }
    ],
    bugFixes: [
      {
        id: "fix-alpha3-quota-daybook-ledger",
        title: "Quota Tracking Guard, Honest Cache Metrics & Daybook/Ledger Matching",
        bnTitle: "কোটা ট্র্যাকিং গার্ড, বাস্তব ক্যাশ মেট্রিক্স ও ডেবুক/লেজার ম্যাচিং",
        description: "Guarded trackQuota and getUserProfileDoc against missing companyId and cleaned legacy unsaved_quota_* keys, replaced synthetic cachedCounts.total * 3 metrics with N/A, removed the top #quota-warning-banner while retaining #quota-exceeded-toast, and aligned Daybook/LedgerStatement party resolution and timezone-safe date windows.",
        bnDescription: "অনুপস্থিত companyId-এর বিরুদ্ধে trackQuota ও getUserProfileDoc গার্ড করে পুরোনো unsaved_quota_* কী ক্লিনআপ করা হয়েছে, সিনথেটিক cachedCounts.total * 3-এর বদলে N/A দেখানো হয়েছে, #quota-exceeded-toast অক্ষত রেখে উপরের #quota-warning-banner সরানো হয়েছে এবং Daybook ও LedgerStatement-এর পার্টি রিজোলিউশন ও টাইমজোন-সেফ তারিখ ম্যাচিং ঠিক করা হয়েছে।",
        module: "Quota & Reporting",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.54-alpha.2",
    releaseDate: "December 19, 2026",
    bnReleaseDate: "১৯ ডিসেম্বর, ২০২৬",
    title: "Quota-Cooldown Guards, Multi-Company Cache Isolation & Report Read-Leak Hardening",
    bnTitle: "কোটা-কুলডাউন গার্ড, মাল্টি-কোম্পানি ক্যাশ আইসোলেশন ও রিপোর্ট রিড-লিক হার্ডেনিং",
    summary: "Alpha hardening release eliminating background Firestore read leaks, enforcing strict quota-cooldown and offline gating across auth/profile/audit/error services and inventory/financial reports, isolating voucher detail caches by company, decoupling language toggles from data refetches, and fixing 4-segment pre-release version bumping.",
    bnSummary: "আলফা হার্ডেনিং রিলিজ: ব্যাকগ্রাউন্ড ফায়ারস্টোর রিড-লিক বন্ধ করা হয়েছে, অথ/প্রোফাইল/অডিট/এরর সার্ভিস এবং ইনভেন্টরি ও আর্থিক রিপোর্টে কঠোর কোটা-কুলডাউন ও অফলাইন গার্ড যুক্ত করা হয়েছে, ভাউচার ডিটেইল ক্যাশ কোম্পানি অনুযায়ী আলাদা করা হয়েছে, ভাষা পরিবর্তনে অপ্রয়োজনীয় রিফেচ বন্ধ করা হয়েছে এবং ৪-সেগমেন্ট প্রি-রিলিজ ভার্সন বাম্পিং ঠিক করা হয়েছে।",
    isLatest: false,
    newFeatures: [],
    improvements: [
      {
        id: "imp-quota-cooldown-service-guards",
        title: "Centralized Quota-Cooldown & Offline Gating Across Core Services & Reports",
        bnTitle: "মূল সার্ভিস ও রিপোর্টে একীভূত কোটা-কুলডাউন ও অফলাইন গার্ড",
        description: "Guarded AuthContext, UserProfile, useSiteContent, errorService, securityAuditService, and major inventory/analysis reports against firing network queries during active cooldown, quota-exceeded, or offline states, with request-ID cancellation guards and company-switch resets.",
        bnDescription: "AuthContext, UserProfile, useSiteContent, errorService, securityAuditService এবং প্রধান ইনভেন্টরি ও অ্যানালাইসিস রিপোর্টগুলোতে সক্রিয় কুলডাউন, কোটা-এক্সিডেড বা অফলাইন অবস্থায় নেটওয়ার্ক কোয়েরি ব্লক করা হয়েছে এবং রিকোয়েস্ট-আইডি গার্ড ও কোম্পানি পরিবর্তনে স্টেট রিসেট যুক্ত করা হয়েছে।",
        module: "Reliability & Quota",
        badge: "IMPROVEMENT"
      }
    ],
    bugFixes: [
      {
        id: "fix-cache-isolation-language-refetch-semver",
        title: "Cross-Company Cache Isolation, Language Toggle Stability & Pre-Release Semver",
        bnTitle: "ক্রস-কোম্পানি ক্যাশ আইসোলেশন, ভাষা পরিবর্তনে স্থিতিশীলতা ও প্রি-রিলিজ ভার্সন বাম্পিং",
        description: "Scoped voucher_detail cache keys by companyId in MovementAnalysis and StockQuery, removed translation function dependencies from Statistics/SalespersonReport/FundsFlow fetch hooks and useSiteContent listener, guarded partial inventory cache simulation, fixed UserProfile oversized-image error feedback, and fixed 4-segment pre-release version bumping in ReleaseManagerModal.",
        bnDescription: "MovementAnalysis ও StockQuery-তে voucher_detail ক্যাশ কি কোম্পানি অনুযায়ী স্কোপ করা হয়েছে, Statistics/SalespersonReport/FundsFlow এবং useSiteContent-এ ভাষা পরিবর্তনে পুনরায় ডেটা ফেচ/সাবস্ক্রিপশন বন্ধ করা হয়েছে, আংশিক ইনভেন্টরি ক্যাশ সিমুলেশন গার্ড করা হয়েছে, UserProfile-এর বড় ছবির এরর বার্তা ঠিক করা হয়েছে এবং ReleaseManagerModal-এ ৪-সেগমেন্ট প্রি-রিলিজ ভার্সন বাম্পিং সমাধান করা হয়েছে।",
        module: "Cache, UI & Release",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.54-alpha.1",
    releaseDate: "December 17, 2026",
    bnReleaseDate: "১৭ ডিসেম্বর, ২০২৬",
    title: "Unified Selectable-Text Print & PDF Engine and Full-Width Daily Usage Limit Workbench",
    bnTitle: "একীভূত সিলেক্টেবল-টেক্সট প্রিন্ট ও PDF ইঞ্জিন এবং পূর্ণ-প্রস্থ দৈনিক ব্যবহার সীমা ওয়ার্কবেঞ্চ",
    summary: "Alpha release unifying Print and PDF output across vouchers and all reporting stages with real selectable/copyable text, crisp Bangla/Unicode and currency rendering, accurate Buyer (Bill to) resolution, consistent bottom footers, and a calm, full-width Enterprise Ledger & Workbench daily database usage limit view with a live reset countdown.",
    bnSummary: "আলফা রিলিজ: ভাউচার ও সব ধাপের রিপোর্টে অভিন্ন প্রিন্ট ও PDF আউটপুট যুক্ত করা হয়েছে—যেখানে বাস্তব সিলেক্টেবল/কপিযোগ্য টেক্সট, পরিষ্কার বাংলা/ইউনিকোড ও মুদ্রার চিহ্ন, সঠিক Buyer (Bill to) তথ্য ও নিচের ফুটার এবং দৈনিক ডেটাবেস ব্যবহার সীমা পূর্ণ হলে লাইভ কাউন্টডাউনসহ পূর্ণ-প্রস্থ এন্টারপ্রাইজ লেজার ও ওয়ার্কবেঞ্চ ভিউ যুক্ত হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-unified-selectable-print-pdf",
        title: "Unified TallyPrime-Style Print & Selectable-Text PDF Across All Reports",
        bnTitle: "সব রিপোর্টে একীভূত ট্যালিপ্রাইম-স্টাইল প্রিন্ট ও সিলেক্টেবল-টেক্সট PDF",
        description: "Standardized Print and PDF output across vouchers, Stage 1 (Ledger Statement, Stock Item, Production/Order), Stage 2 (Balance Sheet, Profit & Loss, Trial Balance, Daybook), and Final Stage (Stock Summary, Cash/Bank Books, Group Summary/Voucher, and remaining reports) with real selectable/copyable text, crisp Bangla/Unicode and currency glyphs, and visually matched thin-bordered layouts.",
        bnDescription: "ভাউচারসহ স্টেজ ১ (লেজার স্টেটমেন্ট, স্টক আইটেম, প্রোডাকশন/অর্ডার), স্টেজ ২ (ব্যালেন্স শিট, লাভ-ক্ষতি, ট্রায়াল ব্যালেন্স, ডেবুক) এবং ফাইনাল স্টেজের (স্টক সামারি, ক্যাশ/ব্যাংক বুক, গ্রুপ সামারি/ভাউচার ও অবশিষ্ট রিপোর্ট) প্রিন্ট ও PDF-এ বাস্তব সিলেক্টেবল/কপিযোগ্য টেক্সট, বাংলা/ইউনিকোড ও মুদ্রার চিহ্ন এবং অভিন্ন লেআউট নিশ্চিত করা হয়েছে।",
        module: "Print & PDF",
        badge: "NEW"
      },
      {
        id: "feat-daily-usage-limit-workbench-view",
        title: "Full-Width Daily Database Usage Limit View with Live Countdown",
        bnTitle: "লাইভ কাউন্টডাউনসহ পূর্ণ-প্রস্থ দৈনিক ডেটাবেস ব্যবহার সীমা ভিউ",
        description: "Replaced plain \"Voucher not found\" messaging during active daily database usage limits or recovery cooldowns with a clean, full-width Enterprise Ledger & Workbench panel featuring a live HH:MM:SS reset countdown, scheduled BST and local reset time, and a concise data-safety note—while keeping the standard not-found screen when usage is within limits.",
        bnDescription: "দৈনিক ডেটাবেস ব্যবহার সীমা পূর্ণ হলে বা রিকভারি কুলডাউনে থাকলে সাধারণ \"Voucher not found\" বার্তার বদলে লাইভ HH:MM:SS রিসেট কাউন্টডাউন, নির্ধারিত BST ও স্থানীয় রিসেট সময় এবং সংক্ষিপ্ত ডেটা নিরাপত্তা বার্তাসহ একটি পরিচ্ছন্ন পূর্ণ-প্রস্থ এন্টারপ্রাইজ ওয়ার্কবেঞ্চ প্যানেল যুক্ত করা হয়েছে; সীমার মধ্যে থাকলে স্বাভাবিক নট-ফাউন্ড স্ক্রিনই দেখাবে।",
        module: "Voucher Detail & Reliability",
        badge: "NEW"
      }
    ],
    improvements: [
      {
        id: "imp-buyer-bill-to-and-print-footer",
        title: "Buyer (Bill to) Address Accuracy & Consistent Bottom Print Footer",
        bnTitle: "Buyer (Bill to) ঠিকানার নির্ভুলতা ও অভিন্ন নিচের প্রিন্ট ফুটার",
        description: "Ensured Buyer (Bill to) / party blocks resolve real ledger street addresses (never falling back to mailing name) and render the configured print footer (defaulting to \"Thanks For your Business\") cleanly across vouchers and reports.",
        bnDescription: "Buyer (Bill to) / পার্টি অংশে মেইলিং নামের বদলে প্রকৃত ঠিকানা প্রদর্শন নিশ্চিত করা হয়েছে এবং ভাউচার ও রিপোর্টের নিচে নির্ধারিত ফুটার (ডিফল্ট \"Thanks For your Business\") সামঞ্জস্যপূর্ণভাবে যুক্ত করা হয়েছে।",
        module: "Invoicing & Reports",
        badge: "IMPROVEMENT"
      },
      {
        id: "imp-prerelease-version-alignment",
        title: "Pre-Release Version Tagging & Upgrade Comparison Alignment",
        bnTitle: "প্রি-রিলিজ ভার্সন ট্যাগিং ও আপগ্রেড তুলনা সামঞ্জস্য",
        description: "Aligned version metadata and release fallbacks to v1.9.9.54-alpha.1 and added pre-release-aware semantic version comparison so future alpha and stable upgrades resolve cleanly without extra listeners or database reads.",
        bnDescription: "ভার্সন মেটাডেটা ও ফলব্যাক মান v1.9.9.54-alpha.1-এ হালনাগাদ করা হয়েছে এবং ভবিষ্যতের আলফা ও স্থিতিশীল ভার্সন আপগ্রেড নির্বিঘ্ন রাখতে প্রি-রিলিজ-সচেতন ভার্সন তুলনা যুক্ত করা হয়েছে—কোনো অতিরিক্ত লিসেনার বা ডেটাবেস রিড ছাড়াই।",
        module: "Release & Versioning",
        badge: "IMPROVEMENT"
      }
    ],
    bugFixes: [
      {
        id: "fix-pdf-trailing-blank-pages-clipping",
        title: "Eliminated Trailing Blank PDF Pages & Numeric Clipping",
        bnTitle: "PDF-এর শেষে ফাঁকা পেজ ও সংখ্যার ক্লিপিং সমাধান",
        description: "Resolved trailing blank pages (such as empty Page 2 of 2), column alignment drift, and numeric clipping in exported PDFs and printed reports while preserving existing Classic and Workbench layouts, fonts, and colour tokens.",
        bnDescription: "এক্সপোর্ট করা PDF ও প্রিন্টেড রিপোর্টের শেষে ফাঁকা পেজ (যেমন খালি Page 2 of 2), কলাম অ্যালাইনমেন্টের অসঙ্গতি ও সংখ্যা কেটে যাওয়ার সমস্যা সমাধান করা হয়েছে; বিদ্যমান ক্লাসিক ও ওয়ার্কবেঞ্চ লেআউট, ফন্ট ও কালার অপরিবর্তিত রয়েছে।",
        module: "Print & Stability",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.53",
    releaseDate: "December 15, 2026",
    bnReleaseDate: "১৫ ডিসেম্বর, ২০২৬",
    title: "Enterprise Audit Hardening, Account & Company Lifecycle Dates, and Subscription History",
    bnTitle: "এন্টারপ্রাইজ অডিট সুরক্ষা, অ্যাকাউন্ট ও কোম্পানির তারিখ তথ্য এবং সাবস্ক্রিপশন হিস্ট্রি",
    summary: "Production release combining end-to-end security rules, API and XSS hardening, atomic inventory/finish-goods and master/order mutations, accurate Trial Balance/Balance Sheet/P&L hierarchy with weighted average cost, payroll posting guards, crash-safe notification timestamps and Print/PDF output, strict tenant cache isolation, and clear Account/Company Created Dates, Subscription Period, and role-gated Subscription History.",
    bnSummary: "প্রোডাকশন রিলিজ: নিরাপত্তা নীতি, API ও XSS সুরক্ষা, অ্যাটমিক স্টক/ফিনিশড গুডস ও মাস্টার/অর্ডার সংরক্ষণ, ট্রায়াল ব্যালেন্স/ব্যালেন্স শিট/লাভ-ক্ষতি রিপোর্টের সঠিক গ্রুপ ও গড় মূল্য হিসাব, পেরোল পোস্টিং গার্ড, নিরাপদ প্রিন্ট/PDF ও নোটিফিকেশন তারিখ পার্সিং, টেন্যান্ট ক্যাশ আইসোলেশন এবং অ্যাকাউন্ট/কোম্পানি তৈরির তারিখ, সাবস্ক্রিপশন সময়কাল ও রোল-ভিত্তিক সাবস্ক্রিপশন হিস্ট্রি যুক্ত করা হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-account-company-dates-sub-history",
        title: "Account & Company Created Dates, Subscription Period & Role-Gated History",
        bnTitle: "অ্যাকাউন্ট ও কোম্পানি তৈরির তারিখ, সাবস্ক্রিপশন সময়কাল ও রোল-ভিত্তিক হিস্ট্রি",
        description: "Added safe date resolution and display for Account Created Date, Last Login, Email Verification, Company Created Date, Books Beginning From, Subscription Period (From – To), Remaining Days, and Owner/Admin-gated Subscription History across Classic and Workbench Profile, Subscription, and Settings views.",
        bnDescription: "প্রোফাইল, সাবস্ক্রিপশন ও সেটিংসের ক্লাসিক ও ওয়ার্কবেঞ্চ উভয় ভিউতে অ্যাকাউন্ট তৈরির তারিখ, শেষ লগইন, ইমেইল ভেরিফিকেশন, কোম্পানি তৈরির তারিখ, হিসাব শুরুর তারিখ, সাবস্ক্রিপশন সময়কাল, অবশিষ্ট দিন এবং মালিক/অ্যাডমিনদের জন্য সাবস্ক্রিপশন হিস্ট্রি যুক্ত করা হয়েছে।",
        module: "Account & Billing",
        badge: "NEW"
      }
    ],
    improvements: [
      {
        id: "imp-security-api-xss-hardening",
        title: "Security Rules, Backend API Auth & XSS Hardening",
        bnTitle: "সিকিউরিটি রুলস, ব্যাকএন্ড API প্রমাণীকরণ ও XSS সুরক্ষা",
        description: "Enforced strict role/permission checks in Firestore security rules against unauthorized direct SDK writes or deletes, secured backend invoice routes with Firebase token verification, and sanitized dynamic HTML/URL inputs across print and template rendering.",
        bnDescription: "অননুমোদিত সরাসরি Firestore রাইট বা ডিলিট রোধে কঠোর রোল/পারমিশন যাচাই, Firebase টোকেনসহ ব্যাকএন্ড ইনভয়েস API সুরক্ষা এবং প্রিন্ট ও টেমপ্লেট রেন্ডারিংয়ে নিরাপদ HTML/URL স্যানিটাইজেশন নিশ্চিত করা হয়েছে।",
        module: "Security & Rules",
        badge: "SECURITY"
      },
      {
        id: "imp-atomic-stock-avg-cost-reports",
        title: "Atomic Stock, Finish Goods Conversion, Report Hierarchy & Weighted Average Cost",
        bnTitle: "অ্যাটমিক স্টক, ফিনিশড গুডস রূপান্তর, রিপোর্ট শ্রেণিবিন্যাস ও গড় মূল্য",
        description: "Hardened atomic stock and finish-goods conversions, eliminated double-counting across Trial Balance, Balance Sheet, and Profit & Loss group hierarchies, and improved weighted average cost valuation accuracy.",
        bnDescription: "অ্যাটমিক স্টক ও ফিনিশড গুডস রূপান্তর সুরক্ষিত করা হয়েছে, ট্রায়াল ব্যালেন্স, ব্যালেন্স শিট ও লাভ-ক্ষতি রিপোর্টে ডাবল-কাউন্টিং দূর করা হয়েছে এবং ওয়েটেড অ্যাভারেজ কস্ট গণনা নির্ভুল করা হয়েছে।",
        module: "Accounting & Inventory",
        badge: "IMPROVEMENT"
      },
      {
        id: "imp-payroll-cache-master-atomicity",
        title: "Payroll Posting Guards, Tenant Cache Isolation, Backup Clarity & Master/Order Atomicity",
        bnTitle: "পেরোল গার্ড, টেন্যান্ট ক্যাশ পৃথকীকরণ, স্বচ্ছ ব্যাকআপ ও অ্যাটমিক অর্ডার/মাস্টার",
        description: "Added payroll posting validations and duplicate-submit protection, isolated browser/SWR caches per tenant company, clarified zero-quota settings-only JSON backup and restore behavior, and strengthened atomicity on master and order saves.",
        bnDescription: "পেরোল পোস্টিং ও ডুপ্লিকেট সাবমিট গার্ড যোগ করা হয়েছে, কোম্পানি-ভিত্তিক ক্যাশ সম্পূর্ণ আলাদা করা হয়েছে, সেটিংস-ভিত্তিক JSON ব্যাকআপ ও রিস্টোর স্পষ্ট করা হয়েছে এবং মাস্টার ও অর্ডার সেভ অ্যাটমিক করা হয়েছে।",
        module: "Payroll & Reliability",
        badge: "IMPROVEMENT"
      }
    ],
    bugFixes: [
      {
        id: "fix-print-pdf-notification-dates",
        title: "Print/PDF Output Reliability & Notification Timestamp Crash Guard",
        bnTitle: "প্রিন্ট/PDF নির্ভরযোগ্যতা ও নোটিফিকেশন তারিখ ক্র্যাশ সুরক্ষা",
        description: "Eliminated popup-blocked window.open() print failures in favor of unified iframe/PDF printing and guarded notification timestamps with safe ensureDate() parsing so invalid Firestore timestamps never crash views.",
        bnDescription: "পপআপ-ব্লক হওয়া window.open() প্রিন্টের বদলে নিরাপদ প্রিন্ট/PDF ব্যবহার নিশ্চিত করা হয়েছে এবং ত্রুটিপূর্ণ নোটিফিকেশন তারিখ থেকে হওয়া ক্র্যাশ দূর করা হয়েছে।",
        module: "Print & Stability",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.52",
    releaseDate: "December 13, 2026",
    bnReleaseDate: "১৩ ডিসেম্বর, ২০২৬",
    title: "Data Safety, Financial Report Accuracy, Query/Quota Discipline & Layout Polish",
    bnTitle: "ডেটা সুরক্ষা, আর্থিক রিপোর্টের নির্ভুলতা, কোয়েরি/কোটা শৃঙ্খলা ও লেআউট উন্নয়ন",
    summary: "Comprehensive stability release consolidating Phase 1–3 hardening: preserving voucher IDs and atomic stock reversals, eliminating synthetic BI ratios and date-range discrepancies across financial and payroll reports, enforcing TTL caching and quota-cooldown guards across core ERP queries, and refining sticky-header scrolling and mobile card responsiveness.",
    bnSummary: "ফেজ ১–৩ অডিট অনুযায়ী ব্যাপক স্থিতিশীলতা আপডেট: ভাউচার আইডি ও স্টক রিভার্সাল সুরক্ষা, বিআই ও আর্থিক/পেরোল রিপোর্টের হিসাবের নির্ভুলতা, কোর ইআরপি কোয়েরিতে TTL ক্যাশ ও কোটা-কুলডাউন শৃঙ্খলা, এবং স্টিকি হেডার ও মোবাইল কার্ড লেআউট আরও উন্নত করা হয়েছে।",
    isLatest: false,
    newFeatures: [],
    improvements: [
      {
        id: "imp-phase1-data-and-quota-safety",
        title: "Phase 1: Voucher Integrity, Stock Reversal & Quota Protection",
        bnTitle: "ফেজ ১: ভাউচার সুরক্ষা, স্টক রিভার্সাল ও কোটা নিরাপত্তা",
        description: "Ensured live voucher creation returns full voucher references for payroll/payment flows, hardened offline physical stock and voucher deletion stock reversals, and eliminated redundant background writes and unsafe cache overwrites.",
        bnDescription: "লাইভ ভাউচার তৈরিতে সঠিক ভাউচার রেফারেন্স রিটার্ন নিশ্চিত করা হয়েছে, অফলাইন ফিজিক্যাল স্টক ও ভাউচার ডিলিট স্টক রিভার্সাল সুরক্ষিত করা হয়েছে এবং অপ্রয়োজনীয় ব্যাকগ্রাউন্ড রাইট ও ক্যাশ ওভাররাইট রোধ করা হয়েছে।",
        module: "Data Safety",
        badge: "IMPROVEMENT"
      },
      {
        id: "imp-phase2-financial-and-report-accuracy",
        title: "Phase 2: Financial Calculation & Report Accuracy",
        bnTitle: "ফেজ ২: আর্থিক হিসাব ও রিপোর্টের নির্ভুলতা",
        description: "Removed synthetic multipliers and fallback ratios in Business Intelligence, restricted bank liquidity checks strictly to Asset-nature ledgers, and aligned date-range filtering and balance calculations across Trial Balance, Cash/Funds Flow, and financial statements.",
        bnDescription: "বিজনেস ইন্টেলিজেন্সের কৃত্রিম মাল্টিপ্লায়ার ও ডিফল্ট রেশিও সরানো হয়েছে, ব্যাংক লিকুইডিটি হিসাবে কেবল অ্যাসেট-নেচার লেজার অন্তর্ভুক্ত করা হয়েছে এবং ট্রায়াল ব্যালেন্স, ক্যাশ/ফান্ড ফ্লো ও আর্থিক রিপোর্টে তারিখের ফিল্টার ও ব্যালেন্স নির্ভুল করা হয়েছে।",
        module: "Financial Reports",
        badge: "IMPROVEMENT"
      },
      {
        id: "imp-phase3-query-discipline-and-layout",
        title: "Phase 3: Query Caching, State Safety & Responsive Layout Polish",
        bnTitle: "ফেজ ৩: কোয়েরি ক্যাশিং, স্টেট সেফটি ও রেসপনসিভ লেআউট পালিশ",
        description: "Added forceRefresh/TTL caching and unlimited-plan count bypasses across service queries, added duplicate-submit locks and safe date parsing in Payroll Reports and Notifications, fixed Search ?q= reactivity and post-reset quota display, and standardized fixed-header internal scrolling, sticky table headers, and mobile Price List cards.",
        bnDescription: "সার্ভিস কোয়েরিতে TTL ক্যাশ, ম্যানুয়াল রিফ্রেশ ও আনলিমিটেড প্ল্যানে কাউন্ট বাইপাস যুক্ত করা হয়েছে; ডুপ্লিকেট সাবমিট লক ও নিরাপদ ডেট পার্সিং যোগ হয়েছে; সার্চ ?q= রিঅ্যাক্টিভিটি ও রিসেট-পরবর্তী কোটা প্রদর্শন ঠিক করা হয়েছে এবং স্থির হেডার, স্টিকি টেবিল ও মোবাইল প্রাইস লিস্ট কার্ড যুক্ত হয়েছে।",
        module: "Performance & UI",
        badge: "IMPROVEMENT"
      }
    ],
    bugFixes: [
      {
        id: "fix-phase3-quota-revival-and-date-crashes",
        title: "Stale Quota Revival, Date Parsing & Modal Submit Guards",
        bnTitle: "পুরোনো কোটা মান প্রদর্শন, তারিখ পার্সিং ত্রুটি ও মডাল সাবমিট ফিক্স",
        description: "Prevented stale user operation counts from reviving company quota usage after reset, safely formatted cleared/timestamp dates without RangeError crashes, and locked modal actions during active saves.",
        bnDescription: "রিসেটের পর পুরোনো ইউজার কাউন্ট থেকে কোম্পানির কোটা ফিরে আসা বন্ধ করা হয়েছে, খালি বা টাইমস্ট্যাম্প তারিখ থেকে হওয়া ক্র্যাশ দূর করা হয়েছে এবং সেভ চলার সময় মডাল বাটন নিরাপদভাবে লক করা হয়েছে।",
        module: "Core Stability",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.51",
    releaseDate: "December 12, 2026",
    bnReleaseDate: "১২ ডিসেম্বর, ২০২৬",
    title: "Quota & Performance Monitor Accuracy, DST Reset Alignment & Firestore Read/Write Discipline",
    bnTitle: "কোটা ও পারফরম্যান্স মনিটরের নির্ভুলতা, DST রিসেট সামঞ্জস্য ও Firestore রিড/রাইট শৃঙ্খলা",
    summary: "Hardened the Quota & Performance Monitor and underlying Firestore quota tracking pipeline—eliminating zero-usage/zero-division artifacts, aligning 2-hour chart slots with DST-aware daily resets, deduplicating voucher cache counts, fixing non-founder duplicate reset requests, and preventing redundant company listener restarts or dropped limit-crossing quota flushes.",
    bnSummary: "কোটা ও পারফরম্যান্স মনিটর এবং ফায়ারস্টোর কোটা ট্র্যাকিং সিস্টেমকে আরও নির্ভুল ও স্থিতিশীল করা হয়েছে—যেখানে শূন্য-ব্যবহার ও জিরো-ডিভিশন ত্রুটি দূর করা হয়েছে, DST-সচেতন ডেইলি রিসেটের সাথে ২-ঘণ্টার চার্ট স্লট মিলানো হয়েছে, ইউনিক ভাউচার ক্যাশ গণনা ও সঠিক OFFLINE/CACHED/LIVE ব্যাজ যোগ করা হয়েছে এবং ডুপ্লিকেট রিসেট রিকোয়েস্ট ও অপ্রয়োজনীয় লিসেনার রিস্টার্ট বন্ধ করা হয়েছে।",
    isLatest: false,
    newFeatures: [],
    improvements: [
      {
        id: "imp-quota-monitor-metrics-and-dst-chart",
        title: "Accurate Quota Monitor Metrics, Cache Hit Rate & DST-Aware Usage Chart",
        bnTitle: "নির্ভুল কোটা মনিটর মেট্রিক, ক্যাশ হিট রেট ও DST-সচেতন ইউসেজ চার্ট",
        description: "Fixed zero-usage displays (no fabricated 1 total or 100% Deletes bar), added quotaLimit <= 0 guards, displayed ∞ cleanly for unlimited plans across all sidebars, deduplicated voucher cache counts across range/recent/collection caches, removed synthetic 75% cache hit floors, accurately reflected OFFLINE/CACHED/LIVE badges, and updated FirebaseUsageChart with 'Deletes' labeling, full en/bn translations, and DST-aware reset boundaries.",
        bnDescription: "অপারেশন ০ হলে ভুয়া ১০০% Deletes দেখানো বন্ধ করা হয়েছে, আনলিমিটেড প্ল্যানে সব সাইডবারে ∞ দেখানো হয়েছে, ইউনিক ভাউচার ক্যাশ গণনা ও প্রকৃত ক্যাশ হিট রেট যুক্ত হয়েছে, OFFLINE/CACHED/LIVE ব্যাজ নির্ভুল করা হয়েছে এবং চার্টে 'Deletes' লেবেল, বাংলা-ইংরেজি অনুবাদ ও DST-সচেতন রিসেট সময় যোগ করা হয়েছে।",
        module: "Quota & Performance Monitor",
        badge: "IMPROVEMENT"
      },
      {
        id: "imp-quota-listener-and-flush-discipline",
        title: "Company Listener Stability & Cache-First User Hydration",
        bnTitle: "কোম্পানি লিসেনার স্থিতিশীলতা ও ক্যাশ-ফার্স্ট ইউজার হাইড্রেশন",
        description: "Prevented AuthContext from tearing down company/role_permissions listeners or re-running preloadCompanyData when companyId has not changed, hydrated cached users synchronously before fetching on the Team Usage tab with a 5-minute TTL, and added auto-clear recovery for the cache-fallback toast.",
        bnDescription: "companyId অপরিবর্তিত থাকলে AuthContext-এ কোম্পানি ও রোল পারমিশন লিসেনার বারবার রিস্টার্ট হওয়া বন্ধ করা হয়েছে, মডাল খুললেই অপ্রয়োজনীয় users কোয়েরি না চালিয়ে ৫-মিনিট TTL সহ ক্যাশ ব্যবহার করা হয়েছে এবং অনলাইন হলে ক্যাশ ফলব্যাক টোস্ট স্বয়ংক্রিয়ভাবে ক্লিয়ার করা হয়েছে।",
        module: "Firestore Quota Discipline",
        badge: "IMPROVEMENT"
      }
    ],
    bugFixes: [
      {
        id: "fix-quota-flush-and-duplicate-reset-request",
        title: "Limit-Crossing Flush Preservation & Non-Founder Reset Request Deduplication",
        bnTitle: "লিমিট-ক্রসিং ফ্লাশ সুরক্ষা ও নন-ফাউন্ডার ডুপ্লিকেট রিসেট রিকোয়েস্ট ফিক্স",
        description: "Fixed _executeCompanyFlush so final limit-crossing writes are persisted to Firestore without double-counting cached_auth_company, and prevented non-founders from submitting a duplicate quota reset request before opening QuotaResetRequestModal.",
        bnDescription: "_executeCompanyFlush-এ কোটা সীমায় পৌঁছানোর শেষ ফ্লাশ হারানো ও ডাবল-কাউন্ট হওয়া বন্ধ করা হয়েছে এবং নন-ফাউন্ডারদের রিসেট মডাল খোলার আগে ডুপ্লিকেট রিসেট রিকোয়েস্ট জমা হওয়ার ত্রুটি সমাধান করা হয়েছে।",
        module: "Quota Resilience",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.50",
    releaseDate: "December 11, 2026",
    bnReleaseDate: "১১ ডিসেম্বর, ২০২৬",
    title: "TallyPrime Chart of Accounts & Alter Suite, Dynamic Sub-View Titles, Custom Colour & Font System, and Enterprise Workbench Hardening",
    bnTitle: "ট্যালিপ্রাইম চার্ট অব অ্যাকাউন্টস ও অল্টার সুইট, ডাইনামিক সাব-ভিউ টাইটেল, কাস্টম কালার ও ফন্ট সিস্টেম এবং এন্টারপ্রাইজ ওয়ার্কবেঞ্চ উন্নয়ন",
    summary: "Major milestone introducing the TallyPrime-style Chart of Accounts List of Masters (13 Accounting, Inventory, and Payroll master lists) with dynamic header/topbar sub-view titles, a 15-category Create/Alter workbench with full Stock Group & Payroll CRUD, Founder-selectable Primary/Secondary/Highlight colour tokens & JetBrains Mono/DM Sans/Plus Jakarta Sans typography, and full Batch 1–4 EnterpriseModal/Workbench audit hardening—with 1-to-1 English/Bangla parity and zero extra Firestore reads.",
    bnSummary: "ট্যালিপ্রাইম-স্টাইলের চার্ট অব অ্যাকাউন্টস List of Masters (অ্যাকাউন্টিং, ইনভেন্টরি ও পেরোলের ১৩টি মাস্টার তালিকা) এবং ডাইনামিক টপবার সাব-ভিউ টাইটেল, স্টক গ্রুপ ও পেরোল CRUD-সহ ১৫-ক্যাটাগরির Create/Alter ওয়ার্কবেঞ্চ, ফাউন্ডার প্যানেল থেকে নির্বাচনযোগ্য Primary/Secondary/Highlight কালার ও JetBrains Mono/DM Sans/Plus Jakarta Sans ফন্ট সিস্টেম এবং সম্পূর্ণ Batch 1–4 এন্টারপ্রাইজ মডাল ও ওয়ার্কবেঞ্চ অডিট ফিক্স যুক্ত করা হয়েছে—সম্পূর্ণ বাংলা/ইংরেজি সমতা ও শূন্য অতিরিক্ত Firestore রিডসহ।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-tallyprime-coa-list-of-masters",
        title: "TallyPrime Chart of Accounts: List of Masters & 13 Master Lists",
        bnTitle: "ট্যালিপ্রাইম চার্ট অব অ্যাকাউন্টস: List of Masters ও ১৩টি মাস্টার তালিকা",
        description: "Rebuilt /accounts into a TallyPrime-style List of Masters grouped under Accounting (Groups, Ledgers, Voucher Types), Inventory (Stock Groups, Stock Items, Stock Categories, Units, Locations/Godowns), and Payroll (Employee Categories, Employee Groups, Employees, Attendance Types, Pay Heads) with lazy cache-first drill-down, inline editing, and keyboard navigation.",
        bnDescription: "/accounts পেজকে ট্যালিপ্রাইম-স্টাইল List of Masters-এ রূপান্তর করা হয়েছে—যার মধ্যে অ্যাকাউন্টিং, ইনভেন্টরি ও পেরোলের ১৩টি মাস্টার তালিকা, লেজি ক্যাশ-ফার্স্ট ড্রিল-ডাউন, ইনলাইন এডিটিং ও কীবোর্ড নেভিগেশন রয়েছে।",
        module: "Chart of Accounts",
        badge: "NEW"
      },
      {
        id: "feat-15-category-alter-and-group-preselect",
        title: "15-Category Create / Alter Workbench & Ledger Group Preselection",
        bnTitle: "১৫-ক্যাটাগরির Create / Alter ওয়ার্কবেঞ্চ ও লেজার গ্রুপ প্রি-সিলেকশন",
        description: "Expanded /alter to cover all 15 Accounting, Inventory, and Payroll master types with URL state (?type=), Stock Group & Payroll CRUD, shared MasterInlineFormModal editing, fixed ledger creation/statement routes, and ?group_id= preselection in LedgerCreation.",
        bnDescription: "/alter পেজে অ্যাকাউন্টিং, ইনভেন্টরি ও পেরোলের ১৫টি মাস্টার ক্যাটাগরি, URL স্টেট (?type=), স্টক গ্রুপ ও পেরোল CRUD, সমন্বিত ইনলাইন মডাল এবং লেজার তৈরিতে ?group_id= গ্রুপ প্রি-সিলেকশন ও সঠিক রাউটিং যুক্ত করা হয়েছে।",
        module: "Create & Alter",
        badge: "NEW"
      },
      {
        id: "feat-dynamic-coa-topbar-titles",
        title: "Dynamic Active Sub-View Titles & Clean Chart of Accounts Headers",
        bnTitle: "চার্ট অব অ্যাকাউন্টসে ডাইনামিক সাব-ভিউ টাইটেল ও পরিচ্ছন্ন হেডার",
        description: "Updated the application topbar to reflect the exact active Chart of Accounts view, master list (e.g., List of Ledgers), or alteration modal title dynamically while removing redundant inner back arrows and icons.",
        bnDescription: "চার্ট অব অ্যাকাউন্টসের সক্রিয় সাব-ভিউ, মাস্টার তালিকা (যেমন List of Ledgers) বা এডিট মডাল অনুযায়ী অ্যাপের টপবার শিরোনাম স্বয়ংক্রিয়ভাবে পরিবর্তিত হয় এবং ভেতরের অপ্রয়োজনীয় ব্যাক অ্যারো ও আইকন সরানো হয়েছে।",
        module: "Navigation & Header",
        badge: "UX"
      },
      {
        id: "feat-founder-colour-and-typography-system",
        title: "Selectable Colour System & Numeric Typography Controls",
        bnTitle: "নির্বাচনযোগ্য কালার সিস্টেম ও নিউমেরিক টাইপোগ্রাফি কন্ট্রোল",
        description: "Added Founder-selectable Primary, Secondary, and Highlight colour palettes alongside JetBrains Mono (with tabular-nums for amounts, rates, and balances), DM Sans, and Plus Jakarta Sans font options across Settings and Founder Panel.",
        bnDescription: "ফাউন্ডার প্যানেল ও সেটিংসে Primary, Secondary ও Highlight কালার প্যালেট সিলেক্টর এবং পরিমাণ, রেট ও ব্যালেন্সের জন্য tabular-nums সহ JetBrains Mono, DM Sans ও Plus Jakarta Sans ফন্ট অপশন যুক্ত করা হয়েছে।",
        module: "Appearance & Theme",
        badge: "NEW"
      }
    ],
    improvements: [
      {
        id: "imp-enterprise-workbench-modal-unification",
        title: "Batch 1–4 Enterprise Workbench & Modal Migration",
        bnTitle: "Batch 1–4 এন্টারপ্রাইজ ওয়ার্কবেঞ্চ ও মডাল সমন্বয়",
        description: "Unified Business Intelligence, Inventory Overview, Movement Analysis, Audit Trail, Notification Center, User Profile, Search palettes, and 18 report configuration modals under EnterpriseModal and Workbench components while keeping Classic views intact.",
        bnDescription: "বিজনেস ইন্টেলিজেন্স, ইনভেন্টরি ওভারভিউ, মুভমেন্ট অ্যানালাইসিস, অডিট ট্রেইল, নোটিফিকেশন সেন্টার, প্রোফাইল, সার্চ প্যালেট এবং ১৮টি রিপোর্ট কনফিগ মডাল ক্লাসিক ভিউ অক্ষুণ্ণ রেখে EnterpriseModal ও Workbench-এ উন্নীত করা হয়েছে।",
        module: "Workbench Suite",
        badge: "IMPROVEMENT"
      }
    ],
    bugFixes: [
      {
        id: "fix-pre-github-hard-audit-stability",
        title: "Stacked Modal Scroll Lock, Focus Restoration & Quota Safeguards",
        bnTitle: "মডাল স্ক্রল লক, ফোকাস রিস্টোরেশন ও কোটা সুরক্ষা ফিক্স",
        description: "Fixed stacked EnterpriseModal body overflow locking and focus restoration, guarded negative/empty states across Movement Analysis and Alter views, eliminated remaining cold collection scans, and preserved 1-to-1 English/Bangla key parity.",
        bnDescription: "স্ট্যাকড EnterpriseModal-এ বডি স্ক্রল লক ও ফোকাস রিস্টোরেশন ঠিক করা হয়েছে, Movement Analysis ও Alter-এ ফাঁকা/এজ-কেস স্টেট সুরক্ষিত করা হয়েছে, অতিরিক্ত কোয়েরি বন্ধ রাখা হয়েছে এবং শতভাগ বাংলা/ইংরেজি সমতা নিশ্চিত করা হয়েছে।",
        module: "Stability & Quota",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.33",
    releaseDate: "December 1, 2026",
    bnReleaseDate: "১ ডিসেম্বর, ২০২৬",
    title: "Enterprise Ledger & Workbench Sidebar, Dashboard, Operational Hubs & Segmented Voucher Date Input",
    bnTitle: "এন্টারপ্রাইজ লেজার ও ওয়ার্কবেঞ্চ সাইডবার, ড্যাশবোর্ড, অপারেশনাল হাব ও সেগমেন্টেড ভাউচার তারিখ ইনপুট",
    summary: "Extended the keyboard-first Enterprise Ledger & Workbench mode to the left navigation sidebar (SidebarWorkbench), Dashboard launchpad, Alter, Reports, and Group Statement of Account—with clean group headers, unified top toolbars, Founder default UI selectors, and a segmented auto-advancing DD-MM-YYYY voucher Date input—all with full English/Bangla parity and zero extra Firestore reads.",
    bnSummary: "কীবোর্ড-ফার্স্ট এন্টারপ্রাইজ লেজার ও ওয়ার্কবেঞ্চ মোড এখন বাম সাইডবার (SidebarWorkbench), ড্যাশবোর্ড, অল্টার, রিপোর্টস ও গ্রুপ স্টেটমেন্ট অব অ্যাকাউন্টে বিস্তৃত করা হয়েছে। এতে পরিচ্ছন্ন গ্রুপ হেডার, সমন্বিত টুলবার, ফাউন্ডার ডিফল্ট UI সিলেক্টর এবং অটো-সিলেক্ট সুবিধাসহ সেগমেন্টেড DD-MM-YYYY ভাউচার তারিখ ইনপুট যুক্ত হয়েছে—সম্পূর্ণ বাংলা/ইংরেজি সমতা ও শূন্য অতিরিক্ত Firestore রিড বজায় রেখে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-workbench-sidebar",
        title: "Enterprise Ledger & Workbench Compact Left Sidebar",
        bnTitle: "এন্টারপ্রাইজ লেজার ও ওয়ার্কবেঞ্চ কমপ্যাক্ট বাম সাইডবার",
        description: "Added the compact, keyboard-navigable workbench sidebar mode (Alt+F quick filter, ↑/↓/←/→ navigation, Alt+M collapse rail, organization switcher, and clean group headers without cluttering item counts) selectable from Founder Panel and User Settings.",
        bnDescription: "ফাউন্ডার প্যানেল ও সেটিংস থেকে নির্বাচনযোগ্য কমপ্যাক্ট ও কীবোর্ড-নেভিগেবল ওয়ার্কবেঞ্চ সাইডবার মোড যুক্ত করা হয়েছে (Alt+F কুইক ফিল্টার, ↑/↓/←/→ নেভিগেশন, Alt+M কোল্যাপ্স রেল, কোম্পানি সুইচার ও পরিচ্ছন্ন গ্রুপ হেডার)।",
        module: "Navigation & Shell",
        badge: "NEW"
      },
      {
        id: "feat-workbench-dashboard-and-hubs",
        title: "Workbench Mode Across Dashboard, Alter, Reports & Group Statements",
        bnTitle: "ড্যাশবোর্ড, অল্টার, রিপোর্টস ও গ্রুপ স্টেটমেন্টে ওয়ার্কবেঞ্চ মোড",
        description: "Brought high-density keyboard-first workbench views to Dashboard (respecting System Guide toggles), Alter, Reports, and Group Statement of Account while keeping all existing layouts and Founder default selectors intact.",
        bnDescription: "ড্যাশবোর্ড (System Guide টগল অনুসরণসহ), অল্টার, রিপোর্টস এবং গ্রুপ স্টেটমেন্ট অব অ্যাকাউন্টে হাই-ডেনসিটি ও কীবোর্ড-ফার্স্ট ওয়ার্কবেঞ্চ ভিউ যুক্ত করা হয়েছে এবং পূর্বের সব লেআউট অক্ষুণ্ণ রাখা হয়েছে।",
        module: "Workbench Suite",
        badge: "UI"
      },
      {
        id: "feat-segmented-voucher-date",
        title: "Auto-Selecting Segmented Date Input (DD-MM-YYYY) in Voucher Workbench",
        bnTitle: "ভাউচার ওয়ার্কবেঞ্চে অটো-সিলেক্টেড সেগমেন্টেড তারিখ ইনপুট (DD-MM-YYYY)",
        description: "Enhanced the Enterprise Ledger & Workbench voucher Date field with automatic DD → MM → YYYY block highlighting on focus, click, and digit entry so dates can be typed smoothly without pressing Backspace first.",
        bnDescription: "ভাউচার এন্ট্রির তারিখ ফিল্ডে ফোকাস, ক্লিক বা ডিজিট টাইপের সাথে সাথে স্বয়ংক্রিয় DD → MM → YYYY ব্লক হাইলাইট সুবিধা যুক্ত করা হয়েছে, যাতে Backspace ছাড়াই দ্রুত তারিখ লেখা যায়।",
        module: "Voucher Entry",
        badge: "UX"
      }
    ],
    improvements: [
      {
        id: "imp-unified-workbench-headers",
        title: "Unified Workbench Header Alignment Across Alter, Reports & Groups",
        bnTitle: "অল্টার, রিপোর্টস ও গ্রুপে সমন্বিত ওয়ার্কবেঞ্চ হেডার অ্যালাইনমেন্ট",
        description: "Removed redundant inner back buttons and aligned breadcrumb/record headers cleanly with compact search and primary actions.",
        bnDescription: "অপ্রয়োজনীয় ভেতরের Back বাটন সরিয়ে ব্রেডক্রাম্ব ও রেকর্ড কাউন্ট হেডারের সাথে সার্চ ও প্রাইমারি অ্যাকশন সারিবদ্ধ করা হয়েছে।",
        module: "Workbench Layout",
        badge: "IMPROVEMENT"
      }
    ],
    bugFixes: [
      {
        id: "fix-zero-extra-reads-workbench",
        title: "Preserved Zero Extra Firestore Reads & Strict Tab Order",
        bnTitle: "শূন্য অতিরিক্ত Firestore রিড ও নির্ভুল Tab ক্রম সুরক্ষা",
        description: "Ensured all new workbench views reuse existing cached context data without extra Firestore queries or listeners while maintaining strict Tally-style keyboard flow.",
        bnDescription: "নতুন সব ওয়ার্কবেঞ্চ ভিউতে কোনো অতিরিক্ত Firestore কোয়েরি বা লিসেনার ছাড়াই বিদ্যমান ক্যাশড ডেটা ও সঠিক কীবোর্ড Tab ক্রম বজায় রাখা হয়েছে।",
        module: "Quota & Core",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.32",
    releaseDate: "November 27, 2026",
    bnReleaseDate: "২৭ নভেম্বর, ২০২৬",
    title: "Enterprise Ledger & Workbench Public Suite, Authentic App Screen Captures, Founder Docs Desk & Resilient Image Frames",
    bnTitle: "এন্টারপ্রাইজ লেজার ও ওয়ার্কবেঞ্চ পাবলিক সুইট, আসল অ্যাপ স্ক্রিনশট, ফাউন্ডার ডকস ডেস্ক ও রেজিলিয়েন্ট ইমেজ ফ্রেম",
    summary: "Completed the public-facing Enterprise Ledger & Workbench visual unification across Docs (13 chapters, 42 sections), Home Hero, Features Explorer, Contact, and supporting pages—replacing simulated mockups with external-URL real screenshot slots, adding a dedicated lightweight Founder Docs & Link Desk (/founder-desk), introducing the global ImageNotFoundFrame fallback, and upgrading Contact support submission to a transparent browser email draft flow with zero extra Firestore reads.",
    bnSummary: "পাবলিক ডকুমেন্টেশন (১৩টি অধ্যায়, ৪২টি সেকশন), হোম হিরো, ফিচার্স এক্সপ্লোরার ও কন্টাক্ট পেজসহ সব পাবলিক পৃষ্ঠায় এন্টারপ্রাইজ লেজার ও ওয়ার্কবেঞ্চ ডিজাইন সম্পন্ন করা হয়েছে। সিমুলেটেড মকআপ সরিয়ে এক্সটার্নাল URL-ভিত্তিক আসল স্ক্রিনশট স্লট, স্বতন্ত্র ফাউন্ডার ডকস ডেস্ক (/founder-desk), গ্লোবাল ImageNotFoundFrame ফলব্যাক এবং কন্টাক্ট পেজে স্বচ্ছ ব্রাউজার ইমেইল ড্রাফট প্রবাহ যুক্ত করা হয়েছে—কোনো অতিরিক্ত Firestore রিড ছাড়াই।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-enterprise-ledger-docs-public",
        title: "Enterprise Ledger & Workbench Docs & Public Pages Suite",
        bnTitle: "ডকুমেন্টেশন ও পাবলিক পেজে এন্টারপ্রাইজ লেজার ও ওয়ার্কবেঞ্চ শেল",
        description: "Upgraded Docs (/docs) with the sticky left chapter index, Ctrl+K quick search, On-This-Page anchor rail, and polished content blocks across all 13 chapters and 42 sections—aligned with unified Navbar, breadcrumb, and Footer across all public pages.",
        bnDescription: "ডকুমেন্টেশন পেজে (/docs) স্টিকি বাম সাইডবার, Ctrl+K সার্চ, ডানদিকের অ্যাংকর রেল এবং ১৩টি অধ্যায় ও ৪২টি সেকশনের সম্পূর্ণ কন্টেন্ট ব্লক এন্টারপ্রাইজ লেজার ও ওয়ার্কবেঞ্চ স্ট্যান্ডার্ডে উন্নীত করা হয়েছে।",
        module: "Public & Docs",
        badge: "NEW"
      },
      {
        id: "feat-real-screenshot-slots-hero-features-docs",
        title: "Authentic App Screenshot Showcase Across Home Hero, Features & Docs",
        bnTitle: "হোম হিরো, ফিচার্স ও ডকুমেন্টেশনে আসল অ্যাপ স্ক্রিনশট স্লট",
        description: "Replaced simulated UI mockups in Docs, the Home Hero architecture workbench, and the Features Functional Module Explorer with real application screenshot slots driven by validated external https:// image URLs and interactive lightbox previews.",
        bnDescription: "ডকুমেন্টেশন, হোম হিরো প্রিভিউ এবং ফিচার্স পেজের Functional Module Explorer-এর সিমুলেটেড মকআপগুলো সরিয়ে এক্সটার্নাল https:// ইমেজ URL-চালিত আসল স্ক্রিনশট ভিউয়ার ও লাইটবক্স যুক্ত করা হয়েছে।",
        module: "Showcase & Media",
        badge: "UI"
      },
      {
        id: "feat-founder-docs-desk",
        title: "Dedicated Lightweight Founder Docs & Link Desk (/founder-desk)",
        bnTitle: "স্বতন্ত্র ও হালকা ফাউন্ডার ডকস ও লিংক ডেস্ক (/founder-desk)",
        description: "Added a founder-guarded workspace separate from FounderPanel to assign, live-verify, and export external screenshot URLs across Docs chapters, Home Hero tabs, and Features modules as TypeScript or JSON with zero Firestore reads.",
        bnDescription: "FounderPanel-কে ভারী না করে ফাউন্ডার-সুরক্ষিত আলাদা ওয়ার্কস্পেস (/founder-desk) যুক্ত করা হয়েছে, যেখান থেকে ডকস, হোম হিরো ও ফিচার্সের স্ক্রিনশট URL যুক্ত, লাইভ যাচাই ও এক্সপোর্ট করা যায়।",
        module: "Founder Workspace",
        badge: "FOUNDER"
      },
      {
        id: "feat-global-image-not-found-frame",
        title: "Global ResilientImage & ImageNotFoundFrame Standard",
        bnTitle: "গ্লোবাল ResilientImage ও ImageNotFoundFrame ফলব্যাক ফ্রেম",
        description: "Replaced broken image placeholders and raw error icons across Docs, public showcases, dashboard charts, auth headers, and report branding headers with a crisp frame displaying the ImageOff symbol above 'image not found' text.",
        bnDescription: "ছবি না থাকলে বা লোড ব্যর্থ হলে ডকস, পাবলিক প্রিভিউ, অথেনটিকেশন ও রিপোর্ট হেডারসহ সর্বত্র ভাঙা ছবির বদলে পরিচ্ছন্ন ফ্রেমে আইকন ও 'image not found' বার্তা প্রদর্শনের ব্যবস্থা করা হয়েছে।",
        module: "Media Resilience",
        badge: "CORE"
      }
    ],
    improvements: [
      {
        id: "imp-contact-honest-email-draft",
        title: "Honest Contact Support Request Draft & Copy Workflow",
        bnTitle: "কন্টাক্ট পেজে স্বচ্ছ সাপোর্ট মেসেজ ড্রাফট ও কপি প্রবাহ",
        description: "Updated the Contact page support form with 1-to-1 EN/BN validation, formatted mailto dispatch, one-click message copy for webmail, and clear transparency notes without unverified backend promises or extra database calls.",
        bnDescription: "কন্টাক্ট পেজের সাপোর্ট ফর্মে বাংলা ও ইংরেজি ভ্যালিডেশন, সরাসরি ইমেইল অ্যাপ খোলার ব্যবস্থা, ওয়েবমেইলের জন্য এক-ক্লিক কপি এবং স্বচ্ছ নির্দেশনা যুক্ত করা হয়েছে।",
        module: "Support & Contact",
        badge: "IMPROVEMENT"
      }
    ],
    bugFixes: [
      {
        id: "fix-zero-base64-screenshot-urls",
        title: "Blocked Data URI / Base64 Screenshot Bloat & Preserved .xlsx Parity",
        bnTitle: "Base64 ইমেজ ব্লব প্রতিরোধ ও .xlsx এক্সপোর্ট মানদণ্ড সুরক্ষা",
        description: "Enforced external URL normalization (https://, http://, or root /paths) across screenshot storage helpers while maintaining full .xlsx export standards and 1-to-1 English/Bangla localization parity.",
        bnDescription: "স্ক্রিনশট স্টোরেজে বড় base64 বা ফাইল ব্লব নিষিদ্ধ করে কেবল বৈধ এক্সটার্নাল URL অনুমোদন নিশ্চিত করা হয়েছে এবং সর্বত্র .xlsx মানদণ্ড ও বাংলা/ইংরেজি সমতা বজায় রাখা হয়েছে।",
        module: "Validation & Quota",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.31",
    releaseDate: "November 25, 2026",
    bnReleaseDate: "২৫ নভেম্বর, ২০২৬",
    title: "Enterprise UI/UX Overhaul, Unified Wide Modals, Flash-Free Boot & Accounting Report Precision",
    bnTitle: "এন্টারপ্রাইজ UI/UX আপগ্রেড, প্রশস্ত মডাল ও ফুল ব্লার, ফ্ল্যাশ-মুক্ত ওপেনিং এবং রিপোর্ট প্রিসিশন",
    summary: "Complete enterprise UI/UX transformation across the application shell, navigation, Dashboard, Voucher Entry, operational masters, and all 10 core accounting reports—featuring unified wide EnterpriseModal dialogs with crisp topbar/sidebar backdrop blur, global and per-page SkeletonLoader ON/OFF controls, flash-free default landing resolution, tabular-nums alignment, and top-aligned Voucher Entry inventory rows.",
    bnSummary: "পুরো অ্যাপের শেল, নেভিগেশন, ড্যাশবোর্ড, ভাউচার এন্ট্রি, অপারেশনাল স্ক্রিন এবং ১০টি মূল অ্যাকাউন্টিং রিপোর্টে সম্পূর্ণ এন্টারপ্রাইজ UI/UX আপগ্রেড সম্পন্ন করা হয়েছে। এতে রয়েছে প্রশস্ত EnterpriseModal পপআপ ও টপবার/সাইডবার ব্লার, গ্লোবাল ও পেজ-ভিত্তিক SkeletonLoader অন/অফ নিয়ন্ত্রণ, ফ্ল্যাশ-মুক্ত ডিফল্ট পেজ ওপেনিং, tabular-nums সারিবদ্ধকরণ এবং ভাউচার এন্ট্রির আইটেম সারির নির্ভুল টপ-অ্যালাইনমেন্ট।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-enterprise-ui-overhaul",
        title: "Enterprise Design System, Semantic Tokens & Tabular Numerals",
        bnTitle: "এন্টারপ্রাইজ ডিজাইন সিস্টেম, থিম টোকেন ও Tabular Numerals",
        description: "Standardized typography, theme-safe semantic surfaces (bg-card, text-foreground, border-border), tabular-nums financial columns, and crisp rounded-lg/rounded-xl controls across Shell, VoucherEntry, operational masters, and all 10 core accounting reports.",
        bnDescription: "অ্যাপের শেল, ভাউচার এন্ট্রি, মাস্টার স্ক্রিন এবং সব ১০টি মূল অ্যাকাউন্টিং রিপোর্টে ডার্ক/লাইট-মোড উপযোগী থিম টোকেন, tabular-nums আর্থিক কলাম এবং পরিপাটি rounded-lg/rounded-xl কন্ট্রোল যুক্ত করা হয়েছে।",
        module: "UI/UX System",
        badge: "DESIGN"
      },
      {
        id: "feat-wide-modals-skeleton-controls",
        title: "Unified Wide Modals, Topbar/Sidebar Blur & SkeletonLoader ON/OFF",
        bnTitle: "প্রশস্ত EnterpriseModal, টপবার/সাইডবার ব্লার ও SkeletonLoader অন/অফ",
        description: "Introduced wide EnterpriseModal architecture (including Full Page Report Previews in Ledger Statement and Daybook) with full shell backdrop blur, plus page-aware SkeletonLoader controls and flash-free default page boot.",
        bnDescription: "Ledger Statement ও Daybook-এর ফুল-পেজ প্রিভিউসহ পপআপগুলোকে প্রশস্ত EnterpriseModal-এ রূপান্তর করা হয়েছে, এবং পেজ-ভিত্তিক SkeletonLoader অন/অফ ও ফ্ল্যাশ-মুক্ত ডিফল্ট ওপেনিং নিশ্চিত করা হয়েছে।",
        module: "Shell & Modals",
        badge: "UX"
      }
    ],
    improvements: [
      {
        id: "imp-reports-ten-core-polish",
        title: "10 Core Accounting Reports Semantic Theme & Print/Export Parity",
        bnTitle: "১০টি মূল অ্যাকাউন্টিং রিপোর্টে থিম ও প্রিন্ট/এক্সপোর্ট মানোন্নয়ন",
        description: "Upgraded Cash Flow, Funds Flow, Negative Reports, Ratio Analysis, Profit & Loss, Balance Sheet, Trial Balance, Ledger Statement, Daybook, and Stock Summary while preserving double-entry math, FIFO stock valuation, .xlsx exports, and zero extra Firestore reads.",
        bnDescription: "Cash Flow, Funds Flow, Negative Reports, Ratio Analysis, Profit & Loss, Balance Sheet, Trial Balance, Ledger Statement, Daybook ও Stock Summary-তে ডাবল-এন্ট্রি, FIFO এবং .xlsx প্রবাহ অক্ষুণ্ণ রেখে পরিচ্ছন্ন ডিজাইন আপগ্রেড করা হয়েছে।",
        module: "Reports",
        badge: "REPORTS"
      }
    ],
    bugFixes: [
      {
        id: "fix-modal-self-blur-quota",
        title: "Fixed Modal Self-Blur on Usage Today & Dialog Overlays",
        bnTitle: "Usage Today সহ সব মডালের সেল্ফ-ব্লার ত্রুটি সমাধান",
        description: "Portaled QuotaDashboardModal, QuotaExceededModal, GoToSearch, and GlobalSearch cleanly to document.body above the backdrop blur layer so the active dialog remains sharp while only the background shell blurs.",
        bnDescription: "QuotaDashboardModal, QuotaExceededModal, GoToSearch ও GlobalSearch পপআপগুলোকে পোর্টাল ও সঠিক z-index-এ স্থানান্তর করায় পেছনের স্ক্রিন ব্লার থাকলেও সক্রিয় মডাল সম্পূর্ণ স্পষ্ট ও ঝকঝকে থাকে।",
        module: "Modals & Portal",
        badge: "FIX"
      },
      {
        id: "fix-voucher-item-row-top-align",
        title: "Fixed Voucher Entry Inventory Row & Stock Warning Alignment",
        bnTitle: "ভাউচার এন্ট্রির আইটেম সারি ও স্টক সতর্কবার্তা সারিবদ্ধকরণ",
        description: "Aligned ITEM NAME, GODOWN, QUANTITY, RATE, PER, AMOUNT, and delete controls to a straight horizontal top baseline so CURRENT STOCK and Exceeds stock notices below ITEM NAME never shift adjacent inputs vertically.",
        bnDescription: "ITEM NAME-এর নিচে CURRENT STOCK বা Exceeds stock লেখা এলেও যেন GODOWN, QUANTITY, RATE, PER ও AMOUNT ইনপুট নিচে সরে না যায়, সেজন্য সব ফিল্ড সমান উচ্চতায় টপ-অ্যালাইন করা হয়েছে।",
        module: "Voucher Entry",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.30",
    releaseDate: "November 25, 2026",
    bnReleaseDate: "২৫ নভেম্বর, ২০২৬",
    title: "Genuine .xlsx Export Engine, App Identity Isolation, Real-Data Insights & Full BN/EN Localization",
    bnTitle: "জেনুইন এক্সেল (.xlsx) এক্সপোর্ট, অ্যাপ আইডেন্টিটি আইসোলেশন, রিয়েল-ডেটা বিশ্লেষণ এবং পূর্ণাঙ্গ বাংলা/ইংরেজি লোকালাইজেশন",
    summary: "Comprehensive release introducing unified structured Excel (.xlsx), Print, PDF, and Email parity across all 10 core financial & inventory reports with XSS/formula-injection hardening, strict App Identity vs. Company Legal Identity isolation, 6-view Founder Operations Console, real-data Dashboard & Financial Insights (zero mock values), synchronized Theme/Design Packs 1–6, and complete 1-to-1 English/Bangla localization (965 keys).",
    bnSummary: "এই রিলিজে সকল ১০টি মূল আর্থিক ও ইনভেন্টরি রিপোর্টে জেনুইন এক্সেল (.xlsx), প্রিন্ট, পিডিএফ ও ইমেইল এক্সপোর্ট প্যারিটি, XSS ও স্প্রেডশিট ফর্মুলা-ইনজেকশন সুরক্ষা, অ্যাপ আইডেন্টিটি বনাম কোম্পানির আইনি পরিচয়ের পৃথকীকরণ, ৬-ভিউ ফাউন্ডার কনসোল, সম্পূর্ণ রিয়েল-ডেটা ড্যাশবোর্ড ও ব্যাংক রিকনসিলিয়েশন (কোনো মক ডেটা ছাড়া), সিঙ্কড ডিজাইন প্যাক ১–৬ এবং ৯৬৫টি কী-এর পূর্ণাঙ্গ বাংলা ও ইংরেজি অনুবাদ যুক্ত করা হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-xlsx-report-parity",
        title: "Unified .xlsx, Print, PDF & Email Report Engine",
        bnTitle: "ইউনিফাইড এক্সেল (.xlsx), প্রিন্ট, পিডিএফ ও ইমেইল রিপোর্ট ইঞ্জিন",
        description: "Upgraded all core financial and inventory reports (Cash Flow, Funds Flow, Negative Reports, Ledger Statement, Ratio Analysis, Daybook, Profit & Loss, Balance Sheet, Trial Balance, Stock Summary) to export genuine structured .xlsx workbooks with zero extra Firestore reads.",
        bnDescription: "সকল মূল আর্থিক ও ইনভেন্টরি রিপোর্টে (ক্যাশ ফ্লো, ফান্ডস ফ্লো, নেগেটিভ রিপোর্ট, লেজার স্টেটমেন্ট, রেশিও অ্যানালাইসিস, ডেবুক, লাভ-ক্ষতি, ব্যালেন্স শীট, ট্রায়াল ব্যালেন্স, স্টক সামারি) অতিরিক্ত ডাটাবেস রিড ছাড়াই জেনুইন .xlsx এক্সেল, প্রিন্ট, পিডিএফ ও ইমেইল সুবিধা চালু করা হয়েছে।",
        module: "Reports & Export",
        badge: "CORE"
      },
      {
        id: "feat-app-identity-isolation",
        title: "App Identity vs. Company Legal Identity Isolation",
        bnTitle: "অ্যাপ আইডেন্টিটি ও কোম্পানির আইনি পরিচয় পৃথকীকরণ",
        description: "Enforced strict separation between system-wide App Branding (appIdentity) and tenant-specific Company Legal Identity across print headers, PDFs, Excel exports, and auth screens.",
        bnDescription: "প্রিন্ট হেডার, পিডিএফ, এক্সেল ও অথেনটিকেশন স্ক্রিনে সিস্টেমের নিজস্ব ব্র্যান্ডিং এবং প্রতিটি কোম্পানির আলাদা আইনি তথ্য সম্পূর্ণভাবে পৃথক রাখা হয়েছে।",
        module: "Branding & Security",
        badge: "SECURITY"
      },
      {
        id: "feat-real-data-insights-dashboard",
        title: "100% Real-Data Dashboard & Financial Insights",
        bnTitle: "শতভাগ রিয়েল-ডেটা ড্যাশবোর্ড ও আর্থিক অন্তর্দৃষ্টি",
        description: "Eliminated all static placeholder KPIs, mock chart fallbacks, and hardcoded sample bank reconciliation rows across Dashboard and Financial Insights, deriving all metrics and bank matching strictly from live company vouchers.",
        bnDescription: "ড্যাশবোর্ড এবং আর্থিক অন্তর্দৃষ্টি থেকে সব ধরনের নমুনা বা মক সংখ্যা এবং ব্যাংক রিকনসিলিয়েশনের ডামি সারি বাদ দিয়ে শতভাগ প্রকৃত ভাউচার ডেটা থেকে হিসাব ও খালি অবস্থা প্রদর্শন নিশ্চিত করা হয়েছে।",
        module: "Analytics & Insights",
        badge: "RELIABILITY"
      }
    ],
    improvements: [
      {
        id: "imp-bn-en-parity-965",
        title: "Complete 1-to-1 English & Bangla Localization (965 Keys)",
        bnTitle: "সম্পূর্ণ ১-টু-১ বাংলা ও ইংরেজি অনুবাদ প্যারিটি (৯৬৫ কী)",
        description: "Closed all missing Bangla translation gaps across Settings, Dashboard, Voucher Entry, Item Master, Order Management, Business Intelligence, and Financial Insights.",
        bnDescription: "সেটিংস, ড্যাশবোর্ড, ভাউচার এন্ট্রি, আইটেম মাস্টার, অর্ডার ম্যানেজমেন্ট, বিজনেস ইন্টেলিজেন্স ও আর্থিক অন্তর্দৃষ্টির সব অনুপস্থিত বাংলা অনুবাদ সম্পূর্ণ করা হয়েছে।",
        module: "Localization",
        badge: "BN/EN"
      },
      {
        id: "imp-design-packs-alignment",
        title: "Synchronized Design Packs 1–6 & Table Vertical Centering",
        bnTitle: "ডিজাইন প্যাক ১–৬ সিঙ্ক এবং টেবিল সেল উল্লম্ব সারিবদ্ধকরণ",
        description: "Synchronized Dashboard Design 1–6 presets with Settings and enforced universal middle vertical alignment across UI tables, print views, and exported reports.",
        bnDescription: "সেটিংসের সাথে ড্যাশবোর্ড ডিজাইন ১–৬ প্রিসেট সিঙ্ক করা হয়েছে এবং সব টেবিল ও রিপোর্টে সেলের লেখা উল্লম্বভাবে মাঝখানে রাখা হয়েছে।",
        module: "UI/UX",
        badge: "UI/UX"
      }
    ],
    bugFixes: [
      {
        id: "fix-xss-formula-injection-guards",
        title: "HTML XSS & Spreadsheet Formula Injection Hardening",
        bnTitle: "HTML XSS এবং স্প্রেডশিট ফর্মুলা ইনজেকশন সুরক্ষা",
        description: "Applied escapeHtml, sanitizeAssetUrl, and sanitizeSpreadsheetCell guards across report exports and print pipelines, replacing popup-blocked window.open calls with clean iframe printing.",
        bnDescription: "রিপোর্ট প্রিন্ট ও এক্সপোর্টে escapeHtml, sanitizeAssetUrl ও sanitizeSpreadsheetCell সুরক্ষা যুক্ত করা হয়েছে এবং নিরাপদ iframe প্রিন্টিং ব্যবহার করা হয়েছে।",
        module: "Security",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.20",
    releaseDate: "November 06, 2026",
    bnReleaseDate: "০৬ নভেম্বর, ২০২৬",
    title: "Quota Intelligence Console, Strict Lockout & Real-Time Auto-Unlock Engine",
    bnTitle: "কোটা ইন্টেলিজেন্স কনসোল, স্ট্রিক্ট কোম্পানি লকআউট এবং রিয়েল-টাইম অটো-আনলক ইঞ্জিন",
    summary: "Major operational governance upgrade introducing the wide light-themed Founder Quota Decision Console matching the Database Quota Intelligence layout (custom limit adjustment, quick presets +5k/+10k/+20k/+50k/Unlimited, default unticked usage reset), strict zero-bypass lockout across all user roles (including Company Admins) upon quota exhaustion, real-time instant modal dismissal on founder approval, and robust defensive guards for voucher inventory parsing.",
    bnSummary: "কোটা সিকিউরিটি ও অপারেশন্সের জন্য একটি গুরুত্বপূর্ণ রিলিজ: 'Database Quota & Operations Intelligence' আদলে ফাউন্ডার প্যানেলে প্রিমিয়াম ওয়াইড ২-কলাম কোটা অনুমোদন কনসোল যুক্ত করা হয়েছে (ডিফল্ট আন-টিকড কাউন্টার রিসেট, কুইক প্রিসেট চিপস, কাস্টম লিমিট ইনপুট এবং লাইভ ক্যালকুলেশন প্রিভিউসহ); কোম্পানি কোটা শেষ হলে কোনো রোল (এমনকি কোম্পানি অ্যাডমিনও) ডাটা রিড/রাইট/মডিফাই বাইপাস করতে পারবে না; ফাউন্ডার কোটা বৃদ্ধি করার সাথে সাথে ক্লায়েন্টদের অ্যাপ রিয়েল-টাইমে অটো-আনলক হবে; এবং ভাউচার এডিটের সময় ফাঁকা বা ত্রুটিপূর্ণ ইনভেন্টরির ক্ষেত্রে ডিফেনসিভ গার্ড যুক্ত করা হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-founder-quota-approval-console",
        title: "Founder Quota Decision & Limit Expansion Console",
        bnTitle: "ফাউন্ডার কোটা বৃদ্ধি ও অনুমোদন কনসোল",
        description: "Redesigned the Quota Reset Approval dialog to match the Database Quota Intelligence layout: ultra-clean light theme, wide 2-column grid, quick +5,000, +10,000, +20,000, +50,000 and Unlimited presets, custom number input, live calculation summary, and default unticked usage reset.",
        bnDescription: "ফাউন্ডার প্যানেলে কোটা অনুমোদনের পপআপটিকে ডাটাবেজ কোটা ইন্টেলিজেন্সের আদলে প্রিমিয়াম ওয়াইড ২-কলাম ডিজাইনে রূপান্তর করা হয়েছে। এতে রয়েছে কুইক প্রিসেট চিপস (+৫k, +১০k, +২০k, +৫০k, আনলিমিটেড), কাস্টম লিমিট ইনপুট, লাইভ ক্যালকুলেশন প্রিভিউ এবং ডিফল্ট আন-টিকড কাউন্টার রিসেট অপশন।",
        module: "Founder Operations",
        badge: "CORE"
      },
      {
        id: "feat-strict-zero-bypass-quota",
        title: "Strict Zero-Bypass Quota Lockout across All Roles",
        bnTitle: "সকল ইউজার রোলের জন্য শতভাগ স্ট্রিক্ট কোটা লকআউট",
        description: "Eliminated local Admin bypass checks from Firestore quota interceptors, VoucherEntry, LedgerCreation, and ItemCreation. When a company's quota is reached, creating, editing, and querying new documents is strictly blocked across all users without exception.",
        bnDescription: "কোটা শেষ হওয়ার পর অ্যাডমিন রোলের বাইপাস সুযোগ সম্পূর্ণ বন্ধ করা হয়েছে। কোটা অতিক্রম করলে কোম্পানি অ্যাডমিনসহ সকল ব্যবহারকারীর জন্য ভাউচার, লেজার, আইটেম ও ডাটাবেজ রাইট শতভাগ স্ট্রিক্টভাবে বন্ধ থাকবে।",
        module: "Security & Quota",
        badge: "SECURITY"
      },
      {
        id: "feat-realtime-auto-unlock",
        title: "Real-Time Auto-Unlock on Quota Expansion",
        bnTitle: "কোটা বাড়ানোর সাথে সাথে ইনস্ট্যান্ট রিয়েল-টাইম অটো-আনলক",
        description: "Enabled real-time Firestore listeners on company quota configuration. As soon as the Founder approves an extension or resets the counter, locked company users are unlocked immediately without requiring a browser page refresh.",
        bnDescription: "ফাউন্ডার কোটা সীমা বাড়ানোর সাথে সাথে ফায়ারবেস রিয়েল-টাইম স্ন্যাপশটের মাধ্যমে ব্যবহারকারীদের লকআউট স্ক্রিন স্বয়ংক্রিয়ভাবে বন্ধ হয়ে যাবে, কোনো ম্যানুয়াল রিলোড ছাড়াই তারা সাথে সাথে কাজ শুরু করতে পারবে।",
        module: "Real-Time Sync",
        badge: "REAL-TIME"
      }
    ],
    improvements: [
      {
        id: "imp-quota-exceeded-modal-redesign",
        title: "Modernized Light-Themed Quota Exceeded Modal",
        bnTitle: "আধুনিক লাইট কার্ড ডিজাইনের কোটা এক্সিডেড মডাল",
        description: "Upgraded the user-facing quota exhaustion screen into a wide, clean card layout with live countdown timer to next daily quota reset (01:00 PM BST) and 1-click clearance hotline.",
        bnDescription: "কোটা শেষ হলে ব্যবহারকারীর সামনে প্রদর্শিত সতর্কবার্তা স্ক্রিনটি আধুনিক হোয়াইট কার্ড ডিজাইনে রূপান্তর করা হয়েছে, যেখানে পরবর্তী রিসেট (দুপুর ০১:০০ BST) পর্যন্ত লাইভ কাউন্টডাউন ও সাপোর্ট যোগাযোগ সুবিধা রয়েছে।",
        module: "User Experience",
        badge: "UI/UX"
      },
      {
        id: "imp-defensive-voucher-loading",
        title: "Defensive Voucher Inventory & Entries Parsing",
        bnTitle: "ভাউচার এডিটে ডিফেনসিভ ইনভেন্টরি ও এন্ট্রি গার্ড",
        description: "Added defensive array validation in VoucherEntry fetch logic, preventing TypeError exceptions when legacy or malformed voucher documents lack inventory arrays.",
        bnDescription: "ভাউচার লোড ও এডিটের সময় ইনভেন্টরি বা এন্ট্রিজ ফিল্ড খালি থাকলেও নিরাপদ ডিফল্ট অ্যারে সরবরাহের মাধ্যমে টাইপ এরর পুরোপুরি রোধ করা হয়েছে।",
        module: "Vouchers",
        badge: "RELIABILITY"
      }
    ],
    bugFixes: [
      {
        id: "fix-quota-admin-bypass",
        title: "Resolved Company Admin Quota Enforcement Bypass",
        bnTitle: "কোম্পানি অ্যাডমিনদের কোটা বাইপাস ত্রুটি সমাধান",
        description: "Fixed vulnerability where local admin roles could continue writing vouchers and ledgers after company daily operations quota was depleted.",
        bnDescription: "কোটার দৈনিক লিমিট অতিক্রম করার পরেও কোম্পানি অ্যাডমিনদের ডাটা এন্ট্রির সমস্যা দূর করে কঠোর লিমিট কার্যকর করা হয়েছে।",
        module: "Security",
        badge: "CRITICAL"
      },
      {
        id: "fix-founder-quota-approval-action",
        title: "Operationalized Founder Panel Quota Approval Action",
        bnTitle: "ফাউন্ডার প্যানেল থেকে কোটা অনুমোদন ও বৃদ্ধির কার্যকর ব্যবস্থা",
        description: "Connected the Approve & Reset Quota button in FounderPanel to an interactive approval console that applies quota increments and resolves pending requests in Firestore.",
        bnDescription: "ফাউন্ডার প্যানেলে কোটা অনুমোদনের বোতামটি সক্রিয় করে সরাসরি ডাটাবেজে কাঙ্ক্ষিত কোটা বৃদ্ধি এবং পেন্ডিং রিকোয়েস্ট ক্লোজ করার ব্যবস্থা সম্পন্ন করা হয়েছে।",
        module: "Founder Operations",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.10",
    releaseDate: "November 03, 2026",
    bnReleaseDate: "০৩ নভেম্বর, ২০২৬",
    title: "Team Quota Live Tracking Engine, Operation Controls & Founder Approval Workflow",
    bnTitle: "টিম কোটা লাইভ ট্র্যাকিং ইঞ্জিন, অপারেশন কন্ট্রোলস এবং ফাউন্ডার অ্যাপ্রুভাল ওয়ার্কফ্লো",
    summary: "Comprehensive upgrade introducing real-time team member quota synchronization across multiple devices, automatic email deduplication, 10–25s low-latency database flushing, interactive confirmation modal with founder approval workflow for quota resets, and native Firebase 24h usage analytics chart with light/dark theme toggle.",
    bnSummary: "টিম কোটা পেজে প্রতিটি সক্রিয় সদস্যের রিয়েল-টাইম ইউসেজ ট্র্যাকিং ও দ্রুত ডাটাবেজ সিঙ্ক, মাল্টিপল অ্যাকাউন্ট ডিডুপ্লিকেশন, স্পর্শকাতর অ্যাকশনের জন্য কাস্টম কনফার্ম ডায়ালগ ও ফাউন্ডার অ্যাপ্রুভাল সিস্টেম এবং লাইট/ডার্ক মোড টগলসহ ফায়ারবেস-স্টাইল ২৪-ঘণ্টার ইউসেজ চার্ট সংযোজন করা হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-team-quota-live-sync",
        title: "Team Quota Live Operations Sync & Force-Refresh",
        bnTitle: "টিম কোটা লাইভ অপারেশন্স সিঙ্ক এবং ফোর্স-রিফ্রেশ",
        description: "Implemented real-time team member database usage synchronization. Switching to Team Quota or clicking Refresh immediately fetches fresh live metrics directly from Firestore, bypassing 30-minute stale caches.",
        bnDescription: "টিম কোটা পেজে প্রতিটি সক্রিয় মেম্বারের ডাটাবেজ ব্যবহারের সঠিক পরিসংখ্যান রিয়েল-টাইমে প্রদর্শনের জন্য ফোর্স-রিফ্রেশ ও লাইভ সিঙ্ক ইঞ্জিন চালু করা হয়েছে।",
        module: "Quota & Operations",
        badge: "CORE"
      },
      {
        id: "feat-operation-controls-founder-approval",
        title: "Operation Controls & Founder Approval Workflow",
        bnTitle: "অপারেশন কন্ট্রোলস এবং ফাউন্ডার অ্যাপ্রুভাল ওয়ার্কফ্লো",
        description: "Standardized 'Operation Controls' with role-based restrictions. Regular users and admins must submit quota reset requests with interactive confirmation modals, requiring System Founder authorization before any counter reset executes.",
        bnDescription: "অ্যাডমিন কন্ট্রোলসের নাম পরিবর্তন করে অপারেশন কন্ট্রোলস করা হয়েছে এবং কোটা রিসেটসহ স্পর্শকাতর অ্যাকশনগুলোতে কাস্টম কনফার্ম ডায়ালগ ও ফাউন্ডারের অ্যাপ্রুভাল ওয়ার্কফ্লো বাধ্যতামূলক করা হয়েছে।",
        module: "Security & Governance",
        badge: "SECURITY"
      },
      {
        id: "feat-firebase-24h-usage-chart",
        title: "Native Firebase 24-Hour Operations Progression Chart",
        bnTitle: "নেটিভ ফায়ারবেস ২৪-ঘণ্টার অপারেশন্স প্রগ্রেস চার্ট",
        description: "Integrated an exact Firebase-style 24-hour cumulative timeline chart featuring full-canvas crosshair mouse tracking, light/dark theme toggle (default light), zero clipping popover tooltips, and Reads/Writes/Real-time metrics.",
        bnDescription: "ফায়ারবেস কনসোলের অনুরুপ ২৪-ঘণ্টার কিউমুলেটিভ প্রগ্রেস চার্ট যুক্ত করা হয়েছে যাতে ফুল-ক্যানভাস কার্সার ট্র্যাকিং, লাইট/ডার্ক মোড টগল এবং রিডস/রাইটস/রিয়েল-টাইম অপস নিখুঁতভাবে প্রদর্শিত হয়।",
        module: "Analytics & Timeline",
        badge: "INTELLIGENCE"
      }
    ],
    improvements: [
      {
        id: "imp-low-latency-quota-flush",
        title: "10–25s Low-Latency Database Quota Batching",
        bnTitle: "১০–২৫ সেকেন্ড লো-লেটেন্সি ডাটাবেজ কোটা ব্যাচিং",
        description: "Reduced client-side quota flushing intervals from 300 seconds down to 10–25 seconds, ensuring active user contributions are recorded promptly without unnecessary Firestore network writes.",
        bnDescription: "কোটা ব্যাচিং ডিলে ৩০০ সেকেন্ড থেকে কমিয়ে মাত্র ১০-২৫ সেকেন্ডে নামিয়ে আনা হয়েছে, যার ফলে টিম মেম্বারদের কাজ দ্রুত ডাটাবেজে রেকর্ড হয়।",
        module: "Database & Performance",
        badge: "PERFORMANCE"
      },
      {
        id: "imp-multi-account-deduplication",
        title: "Multi-Account & Secondary Auth Email Deduplication",
        bnTitle: "মাল্টি-অ্যাকাউন্ট এবং সেকেন্ডারি অথ ইমেইল ডিডুপ্লিকেশন",
        description: "Automated user merging by email across Firestore documents created via admin pre-invitations and Google Auth sign-in, seamlessly consolidating operational counts.",
        bnDescription: "একই ইউজারের একাধিক ইউজার ডকুমেন্টের ক্ষেত্রে ইমেইল অনুসারে স্বয়ংক্রিয়ভাবে রেকর্ড মার্জ করে সর্বোচ্চ ও সঠিক কোটা হিসেব নিশ্চিত করা হয়েছে।",
        module: "Auth & Profiles",
        badge: "ENHANCED"
      }
    ],
    bugFixes: [
      {
        id: "fix-non-founder-quota-zero-display",
        title: "Resolved 0 Ops Display for Active Team Members",
        bnTitle: "সক্রিয় টিম মেম্বারদের ০ Ops প্রদর্শনের সমস্যা সমাধান",
        description: "Fixed document-update errors in flushQuotaBuffer and profile recovery to ensure all team members' operational counters accumulate accurately.",
        bnDescription: "টিম মেম্বারদের ইউজার ডকুমেন্টে কোটা আপডেট ব্যর্থ হওয়ার সমস্যা সমাধান করে সবার অ্যাক্টিভ ইউসেজ দৃশ্যমান করা হয়েছে।",
        module: "Bug Fix",
        badge: "FIX"
      }
    ]
  },
  {
    version: "v1.9.9.03",
    releaseDate: "November 01, 2026",
    bnReleaseDate: "০১ নভেম্বর, ২০২৬",
    title: "Executive Database Quota Intelligence Center, Dynamic Quota Limits & 01:00 PM BST Firestore Sync",
    bnTitle: "এক্সিকিউটিভ ডাটাবেজ কোটা ইন্টেলিজেন্স সেন্টার, ডায়নামিক কোটা লিমিট এবং ০১:০০ PM BST ফায়ারস্টোর সিঙ্ক",
    summary: "Upgraded the Database Quota dialog into a professional multi-tab Operations Intelligence Center (Overview, Module Breakdown, Team Quota, Operation Controls). Removed hardcoded 50k floor to enable 100% custom operations limits (or unlimited -1) per company and per user with live forceRefreshAt broadcast. Synchronized daily reset schedule to 01:00 PM BST matching Firestore midnight PDT, elevated modal layering to z-[99999] with full backdrop masking, and standardized interface styling into clean English.",
    bnSummary: "ডাটাবেজ কোটা ডায়লগটিকে একটি পূর্ণাঙ্গ মাল্টি-ট্যাব অপারেশন্স ইন্টেলিজেন্স সেন্টারে রূপান্তর করা হয়েছে। হার্ডকোডেড ৫০,০০০ ফ্লোর সরিয়ে কোম্পানি ও ইউজার ভিত্তিক যেকোনো কাস্টম কোটা লিমিট (বা আনলিমিটেড -১) নির্ধারণের সুবিধা নিশ্চিত করা হয়েছে। ফায়ারস্টোরের সাথে মিলিয়ে দৈনিক কোটা রিসেট ০১:০০ PM BST-তে সিঙ্ক করা হয়েছে এবং টপ বার ওভারল্যাপ প্রতিরোধে z-[99999] ফুল-স্ক্রিন ব্যাকড্রপ লেয়ারিং নিশ্চিত করা হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-executive-quota-dashboard",
        title: "Multi-Tab Database Quota & Operations Intelligence Center",
        bnTitle: "মাল্টি-ট্যাব ডাটাবেজ কোটা ও অপারেশন্স ইন্টেলিজেন্স সেন্টার",
        description: "Introduced an executive 4-tab intelligence dashboard: Overview (live operations meter, reads/writes/deletes breakdown, SWR cache performance), Module Breakdown (traffic distribution across vouchers, inventory, ledgers, and auth), Team Quota (member utilization and inline limit editor), and Operation Controls (Founder-only clearance).",
        bnDescription: "লাইভ মিটার, অপস ব্রেকডাউন, ইন-মেমোরি ক্যাশ পারফরম্যান্স, মডিউল বিশ্লেষণ, টিম মেম্বারদের ইউজার কোটা ম্যানেজমেন্ট এবং শুধুমাত্র ফাউন্ডার অ্যাক্সেসযোগ্য অপারেশন কন্ট্রোলস (Operation Controls) ট্যাব যুক্ত করা হয়েছে।",
        module: "Database & Quota",
        badge: "CORE"
      },
      {
        id: "feat-dynamic-custom-limits",
        title: "100% Dynamic Quota Limits & Instant Session Broadcast",
        bnTitle: "১০০% ডায়নামিক কোটা লিমিট এবং তাৎক্ষণিক সেশন ব্রডকাস্ট",
        description: "Admins and Founders can now assign ANY custom operations limit (e.g. 5,000, 10,000, 20,000, 50,000, or -1 for Unlimited) from the Founder Panel or Quota Modal. Changes immediately persist to Firestore and trigger a remote forceRefreshAt signal so all active tabs synchronize in real-time.",
        bnDescription: "ফাউন্ডার প্যানেল বা কোটা মডাল থেকে কোম্পানি ও ইউজারদের জন্য যেকোনো কাস্টম সীমা (যেমন: ৫,০০০, ১০,০০০, ২০,০০০ বা -১ আনলিমিটেড) নির্ধারণ করা যায়, যা সাথে সাথে সকল অ্যাক্টিভ ব্রাউজার সেশনে সিঙ্ক হয়ে যায়।",
        module: "Founder & Admin Hub",
        badge: "ENHANCED"
      },
      {
        id: "feat-firestore-0100pm-sync",
        title: "Google Cloud Firestore 01:00 PM BST Daily Reset Sync",
        bnTitle: "গুগল ক্লাউড ফায়ারস্টোর ০১:০০ PM BST দৈনিক রিসেট সিঙ্ক",
        description: "Aligned the daily operations reset schedule with Google Cloud Firestore midnight PDT (07:00 UTC = 01:00 PM Dhaka Time). Includes persistent live digital countdown timer and automated counter reset routines.",
        bnDescription: "গুগল ক্লাউড ফায়ারস্টোরের দৈনিক রিসেটের সাথে মিলিয়ে সিস্টেমের অটো-রিসেট সময়সূচী দুপুর ০১:০০ PM BST (০৭:০০ AM UTC)-তে নির্ধারণ করা হয়েছে।",
        module: "Database & Cloud",
        badge: "SYNC"
      }
    ],
    improvements: [
      {
        id: "imp-modal-zindex-layering",
        title: "Z-[99999] Modal Layering & Full Screen Backdrop Blur",
        bnTitle: "Z-[99999] মডাল লেয়ারিং এবং ফুল স্ক্রিন ব্যাকড্রপ ব্লার",
        description: "Elevated the Quota Modal overlay to z-[99999] with a full-screen backdrop mask, completely preventing the fixed top bar or sidebars from appearing above the dialog.",
        bnDescription: "পপআপের লেয়ারিং z-[99999]-এ উন্নীত করা হয়েছে যাতে অ্যাপের টপ বার বা সাইডবার কোনোভাবেই পপআপের উপরে ভেসে না থাকে।",
        module: "UI/UX",
        badge: "FIX"
      },
      {
        id: "imp-pure-english-quota-ui",
        title: "Standardized Professional English & App Theme Design Tokens",
        bnTitle: "প্রফেশনাল ইংরেজি এবং অ্যাপ থিম ডিজাইন টোকেন স্ট্যান্ডার্ডাইজেশন",
        description: "Harmonized all modal text, metric cards, and navigation tab titles into professional English, styled with standard ERP theme tokens (bg-card, border-border, text-foreground).",
        bnDescription: "পপআপের সমস্ত টেক্সট, শিরোনাম ও মেট্রিক সম্পূর্ণ ইংরেজিতে এবং অ্যাপের থিম কালার অনুযায়ী নিখুঁতভাবে সাজানো হয়েছে।",
        module: "UI/UX",
        badge: "POLISH"
      }
    ],
    bugFixes: [
      {
        id: "fix-quota-50k-floor",
        title: "Eliminated Hardcoded 50,000 Operations Floor",
        bnTitle: "হার্ডকোডেড ৫০,০০০ অপারেশন্স ফ্লোর নিরসন",
        description: "Fixed issue where setting a 10,000 quota limit in Founder Panel was overridden by a legacy 50,000 floor on deployed instances. Any limit is now strictly calculated and respected.",
        bnDescription: "ফাউন্ডার প্যানেলে ১০,০০০ সেট করা সত্ত্বেও পূর্বে ৫০,০০০ ফ্লোর কার্যকর হওয়ার সমস্যাটি সমাধান করা হয়েছে। এখন যেকোনো ভ্যালু হুবহু কার্যকর হয়।",
        module: "Database & Quota",
        badge: "RESOLVED"
      }
    ]
  },

  {
    version: "v1.9.9",
    releaseDate: "October 20, 2026",
    bnReleaseDate: "২০ অক্টোবর, ২০২৬",
    title: "Stock Calculation & Movement Truth Engine, Report Synchronization & GitHub Release Automation",
    bnTitle: "স্টক গণনা ও মুভমেন্ট ট্রুথ ইঞ্জিন, রিপোর্ট সিঙ্ক্রোনাইজেশন এবং গিটহাব রিলিজ অটোমেশন",
    summary: "Resolved stock discrepancies across Stock Summary and Stock Item Detail reports with high-precedence voucher movement type classification, synchronized date parameter handling across navigation routes, enriched real-time voucher inventory cache tracking, and introduced native GitHub version control push with automated release note management inside Settings.",
    bnSummary: "স্টক সামারি এবং স্টক আইটেম রিপোর্টের মধ্যকার অমিল দূর করে ভাউচার টাইপ অগ্রাধিকারের মাধ্যমে স্টক মুভমেন্ট গণনা নিখুঁত করা হয়েছে। এছাড়া স্টক রিপোর্ট নেভিগেশনে তারিখ রেঞ্জ সিঙ্ক, রিয়েল-টাইম ইনভেন্টরি ক্যাশ সমৃদ্ধকরণ এবং সেটিংস থেকে সরাসরি গিটহাবে পুশ ও স্বয়ংক্রিয় রিলিজ নোট ব্যবস্থাপনার সুবিধা যুক্ত করা হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-github-push-settings",
        title: "One-Click GitHub Push & Release Automation in Settings",
        bnTitle: "সেটিংস থেকে এক ক্লিকে গিটহাব পুশ ও রিলিজ অটোমেশন",
        description: "Integrated a dedicated GitHub & Version Control console within Settings. Users can push project updates directly to their GitHub repository with automatic version detection (v1.9.9), automated release commit messages, git tagging, and real-time release notes synchronization.",
        bnDescription: "সেটিংসের মধ্যে একটি আধুনিক গিটহাব ও ভার্সন কন্ট্রোল কনসোল যুক্ত করা হয়েছে। বর্তমান সংস্করণের (v1.9.9) সাথে সামঞ্জস্য রেখে এক ক্লিকে গিটহাব রিপোজিটরিতে কোড পুশ, স্বয়ংক্রিয় রিলিজ কমিট ও ট্যাগ তৈরি এবং রিলিজ নোট সিঙ্ক করার সুবিধা নিশ্চিত করা হয়েছে।",
        module: "Settings & Version Control",
        badge: "NEW"
      },
      {
        id: "feat-stock-movement-truth-engine",
        title: "High-Precedence Stock Movement Direction Engine",
        bnTitle: "ভাউচার টাইপ ভিত্তিক নিখুঁত স্টক মুভমেন্ট ক্যালকুলেশন ইঞ্জিন",
        description: "Upgraded getMovementType so standard voucher types (Sales, Purchase, Credit Note / Sales Return, Debit Note / Purchase Return, Material In/Out) strictly dictate stock entry directions, preventing generic movement flags or stale cache labels from corrupting inventory valuation.",
        bnDescription: "getMovementType ইঞ্জিনে ভাউচার টাইপকে শীর্ষ অগ্রাধিকার দেওয়া হয়েছে। সেলস, পার্চেস, ক্রেডিট নোট (সেলস রিটার্ন), ডেবিট নোট (পার্চেস রিটার্ন) ইত্যাদি ভাউচারের ক্ষেত্রে ইনওয়ার্ড ও আউটওয়ার্ড মুভমেন্ট শতভাগ নির্ভুলভাবে গণনাকৃত হয়।",
        module: "Inventory & Stock",
        badge: "CORE"
      }
    ],
    improvements: [
      {
        id: "imp-stock-reports-sync",
        title: "Seamless Stock Summary & Stock Item Detail Report Synchronization",
        bnTitle: "স্টক সামারি ও স্টক আইটেম রিপোর্টের মধ্যে নিরবচ্ছিন্ন ডেটা সিঙ্ক্রোনাইজেশন",
        description: "Synchronized URL search parameter handling (from and to date ranges) when drilling down from Stock Summary to Stock Item Report. Monthly stock summaries, inward/outward breakdown, and closing stock quantities now match 100% identically across all inventory reports.",
        bnDescription: "স্টক সামারি থেকে কোনো আইটেমে ক্লিক করে স্টক আইটেম রিপোর্টে গেলে তারিখ ফিল্টার (From এবং To) স্বয়ংক্রিয়ভাবে কার্যকর হয়। ফলে মাসিক স্টক সামারি এবং আইটেম ডিটেইলের ক্লোজিং স্টক ও মুভমেন্ট শতভাগ একই সংখ্যা প্রদর্শন করে।",
        module: "Stock Reports"
      },
      {
        id: "imp-inventory-cache-enrichment",
        title: "Full Inventory Metadata Injection into Local Caches",
        bnTitle: "লোকাল ক্যাশে ইনভেন্টরি এন্ট্রির পূর্ণাঙ্গ মেটাডেটা প্রিজারভেশন",
        description: "createVoucher and updateVoucher routines now systematically inject date, v_type, and voucher_id into the in-memory and localStorage inventory caches, eliminating missing date fallbacks or untyped ghost entries.",
        bnDescription: "ভাউচার তৈরি বা এডিট করার সময় লোকাল ক্যাশের ইনভেন্টরি এন্ট্রিতে স্বয়ংক্রিয়ভাবে ভাউচার তারিখ, টাইপ এবং আইডি যুক্ত করা হচ্ছে, ফলে ডেট মিসিং বা ভুল টাইপের কারণে ক্যাশ নষ্ট হওয়ার সুযোগ নেই।",
        module: "Performance & Quota"
      }
    ],
    bugFixes: [
      {
        id: "fix-item-recalculation-vtype",
        title: "Resolved Untyped Inward Bias in Item Stats Recalculation",
        bnTitle: "আইটেম পরিসংখ্যান পুনর্গণনায় সেলস ভাউচার ইনওয়ার্ড হয়ে যাওয়ার ত্রুটি দূর",
        description: "Fixed an edge case in _executeRecalculateItemStats where inventory entries lacking local v_type inadvertently defaulted to inward movements, guaranteeing accurate item stock re-computations.",
        bnDescription: "_executeRecalculateItemStats ফাংশনে v_type অনুপস্থিত থাকলে সেলস এন্ট্রিগুলো যাতে ভুলবশত ইনওয়ার্ড হিসেবে গণ্য না হয় সেই ত্রুটি সমাধান করা হয়েছে।",
        module: "Inventory Bug Fix"
      },
      {
        id: "fix-voucher-entry-inv-direction",
        title: "Strict Voucher-to-Inventory Direction Mapping on Voucher Entry",
        bnTitle: "ভাউচার এন্ট্রির সময় ডিরেকশন ম্যাপিং সংশোধন",
        description: "Enforced strict voucher type direction assignment during multi-item inventory voucher saving, ensuring credit notes and debit notes accurately log their respective return directions.",
        bnDescription: "ভাউচার এন্ট্রির সময় ইনভেন্টরি ডেটা সেভ হওয়ার ক্ষেত্রে ভাউচার টাইপ অনুসারে সঠিক ইনওয়ার্ড বা আউটওয়ার্ড ডিরেকশন নিশ্চিত করা হয়েছে।",
        module: "Voucher Entry Bug Fix"
      }
    ]
  },
  {
    version: "v1.9.8",
    releaseDate: "October 15, 2026",
    bnReleaseDate: "১৫ অক্টোবর, ২০২৬",
    title: "Ledger Statement Chronological Order (Sales/Purchase Prioritization) & Ultra-Low Quota Engine",
    bnTitle: "লেজার স্টেটমেন্টে একই তারিখের ভাউচার ক্রমানুসারে সাজানো (সেলস/পার্চেস অগ্রাধিকার) এবং আল্ট্রা-লো কোটা ইঞ্জিন",
    summary: "Ledger statements, printouts, and Daybook now automatically sort transactions on identical dates so that Sales and Purchase vouchers appear first, followed by Receipt and Payment settlement vouchers. In addition, the Firestore quota engine has been upgraded to run on targeted indexed reads, silent cache serving, debounced write tracking, and auto-recovery to prevent quota exhaustion.",
    bnSummary: "লেজার স্টেটমেন্ট, প্রিন্ট ও ডে-বুকে একই তারিখে একাধিক ভাউচার থাকলে স্বয়ংক্রিয়ভাবে প্রথমে সেলস ও পার্চেস ভাউচার প্রদর্শিত হবে, এরপর রিসিট ও পেমেন্ট ভাউচার আসবে। সাথে সাথে ফায়ারস্টোর ডেটাবেজে ন্যূনতম কোটা ব্যবহারে টার্গেটেড ইনডেক্সড কুয়েরি, সাইলেন্ট ক্যাশ রিড এবং স্বয়ংক্রিয় কোটা রিকভারি নিশ্চিত করা হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-ledger-sorting-priority",
        title: "Same-Date Sales & Purchase Voucher Priority in Ledger Statements",
        bnTitle: "লেজার স্টেটমেন্টে একই তারিখে সেলস ও পার্চেস ভাউচারের অগ্রাধিকার",
        description: "Transactions occurring on the exact same date are now chronologically structured so that Sales and Purchase invoices are processed first before Receipt and Payment transactions, ensuring real-time running balances accurately reflect initial bill generation followed by monetary settlement.",
        bnDescription: "একই তারিখে সেলস, পার্চেস, রিসিট ও পেমেন্ট ভাউচার থাকলে প্রথমে ইনভয়েস (সেলস/পার্চেস) আসবে এবং পরে টাকা প্রাপ্তি বা পরিশোধ (রিসিট/পেমেন্ট) হিসাবভুক্ত হবে, ফলে রানিং ব্যালেন্স নিখুঁত থাকে।",
        module: "Ledger Statement & Reports",
        badge: "NEW"
      },
      {
        id: "feat-ultra-low-quota-engine",
        title: "Targeted Database Engine with Minimum Quota Consumption",
        bnTitle: "ন্যূনতম কোটা খরচে টার্গেটেড ডেটাবেজ ইঞ্জিন ও অটো-রিকভারি",
        description: "Eliminated full collection sweeps across voucher viewing and ledger statements. Background cache reads are completely silent with zero quota penalty, writes are batched, and Admins can smoothly reset quotas without lockouts.",
        bnDescription: "ভাউচার ভিউ ও লেজার রিপোর্টে অপ্রয়োজনীয় কালেকশন স্ক্যান বন্ধ করা হয়েছে। অফলাইন ও লোকাল ক্যাশ থেকে রিড করার সময় কোনো কোটা খরচ হবে না এবং লকআউট ছাড়াই অ্যাডমিনরা সরাসরি কোটা পরিচালনা করতে পারবেন।",
        module: "Database & Performance",
        badge: "OPTIMIZED"
      }
    ],
    improvements: [],
    bugFixes: []
  },
  {
    version: "v1.9.7",
    releaseDate: "October 13, 2026",
    bnReleaseDate: "১৩ অক্টোবর, ২০২৬",
    title: "Persistent Search State & History Preservation, Match Type Filtering & Quota-Optimized Search Engine",
    bnTitle: "সার্চ স্টেট ও হিস্ট্রি সংরক্ষণ, ম্যাচ টাইপ ফিল্টারিং এবং কোটা-বান্ধব আধুনিক সার্চ ইঞ্জিন",
    summary: "Introduced persistent search session restoration across navigations (retaining query, tab, and match type filters when returning from View Voucher or View Ledger), interactive multi-category match type filtering (Serial No, Voucher Ref, Amount, Narration, Party, Item, Date), strict Enter/Search-button execution discipline, pure English search interface localization, and resolved voucher search demo function errors in erpService.",
    bnSummary: "সার্চ রেজাল্ট থেকে ভাউচার বা লেজার দেখে ব্যাকে আসলে পূর্বের সার্চ কিউয়ার্ড, ফিল্টার ও রেজাল্ট যাতে মুছে না যায় তার জন্য স্থায়ী স্টেট ক্যাশিং সিস্টেম যোগ করা হয়েছে। সাথে ম্যাচ টাইপ ফিল্টারিং (সিরিয়াল নম্বর, ভাউচার রেফ, অ্যামাউন্ট, ন্যারেশন, পার্টি, আইটেম ইত্যাদি অনুসারে ফিল্টার), শুধু এন্টার চাপলে বা সার্চ বাটনে ক্লিক করলে সার্চ এক্সিকিউশন, শতভাগ ইংরেজি ইন্টারফেস এবং erpService সার্চ ত্রুটি দূর করা হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-search-state-persistence",
        title: "Persistent Search State & Seamless Back Navigation Restoration",
        bnTitle: "সার্চ স্টেট স্থায়ী সংরক্ষণ ও ব্যাক নেভিগেশনে নিরবচ্ছিন্ন রিস্টোরেশন",
        description: "When users navigate to inspect a voucher, ledger, or inventory item from the search results and return via the Back button, the full search context (input query, active tab, match filter, and results list) is preserved with zero data loss or unnecessary database re-fetches.",
        bnDescription: "সার্চ রেজাল্ট থেকে যেকোনো ভাউচার বা লেজার দেখে ব্যাকে আসলে আগের সার্চ কিউয়ার্ড, ক্যাটাগরি ট্যাব ও ফিল্টার রেজাল্ট হুবহু আগের মতোই থাকবে, পুনরায় সার্চ করতে হবে না বা কোনো ডেটা হারাবে না।",
        module: "Search & Navigation",
        badge: "NEW"
      },
      {
        id: "feat-search-match-type-filter",
        title: "Multi-Criteria Match Type Filtering & Dynamic Badges",
        bnTitle: "মাল্টি-ক্রাইটেরিয়া ম্যাচ টাইপ ফিল্টারিং ও ডায়নামিক ব্যাজ",
        description: "Search results now visually identify exact matching criteria (Serial No, Voucher Ref, Amount, Narration, Party Name, Stock Item, Date, Contact, SKU) with an interactive filter bar positioned above Search Scope Info to quickly filter results by specific match type.",
        bnDescription: "সার্চ কিউয়ার্ডের সাথে রেজাল্টগুলোর কোথায় মিল রয়েছে (সিরিয়াল নম্বর, ভাউচার রেফ, অ্যামাউন্ট, ন্যারেশন, পার্টি, আইটেম ইত্যাদি) তা স্পষ্ট ব্যাজের মাধ্যমে প্রদর্শিত হয় এবং Search Scope Info-এর উপরে থাকা ফিল্টার বার থেকে নির্দিষ্ট ম্যাচ টাইপ বেছে নিয়ে দ্রুত ফলাফল ফিল্টার করা যায়।",
        module: "Search Experience",
        badge: "NEW"
      },
      {
        id: "feat-search-trigger-discipline",
        title: "Controlled Search Execution on Enter Key & Search Button",
        bnTitle: "এন্টার কী ও সার্চ বাটনে নিয়ন্ত্রিত সার্চ এক্সিকিউশন",
        description: "Optimized the search workflow so searches strictly fire only when the user presses Enter or explicitly clicks the Search button, preventing unwanted partial queries during typing and protecting Firestore read quota.",
        bnDescription: "সার্চ বক্সে টাইপ করার সময় অপ্রয়োজনীয় স্বয়ংক্রিয় সার্চ বন্ধ করে শুধুমাত্র কিবোর্ডের Enter চাপলে অথবা Search বাটনে ক্লিক করলেই রেজাল্ট লোড হওয়ার কঠোর শৃঙ্খলা নিশ্চিত করা হয়েছে।",
        module: "Quota & Performance",
        badge: "NEW"
      },
      {
        id: "feat-search-english-localization",
        title: "Pure Professional English Search Interface",
        bnTitle: "সার্চ ইন্টারফেসে শতভাগ পেশাদার ইংরেজি পরিভাষা",
        description: "Streamlined all Match Type Filters, badge titles, scope details, and control labels to clear, professional English terminology across classic and modern search layouts.",
        bnDescription: "ম্যাচ টাইপ ফিল্টার এবং সার্চ স্কোপ বিবরণীর সকল টেক্সট সম্পূর্ণ প্রমিত ও পেশাদার ইংরেজি ভাষায় রূপান্তর করা হয়েছে।",
        module: "Localization",
        badge: "ENHANCED"
      }
    ],
    improvements: [
      {
        id: "imp-search-session-cache",
        title: "In-Memory & Session Storage Hybrid Search Cache",
        bnTitle: "ইন-মেমোরি ও সেশন স্টোরেজ হাইব্রিড সার্চ ক্যাশ",
        description: "Employed a synchronized dual-layer cache architecture that keeps search sessions instantly available without consuming network bandwidth or Firestore read quotas.",
        bnDescription: "ডুয়াল-লেয়ার ক্যাশ আর্কিটেকচারের মাধ্যমে দ্রুততম সময়ে ব্রাউজার হিস্ট্রি ও ব্যাক নেভিগেশনে সার্চ ডেটা ইনস্ট্যান্ট ফিরিয়ে আনার ব্যবস্থা করা হয়েছে।",
        module: "Architecture"
      }
    ],
    bugFixes: [
      {
        id: "fix-search-vouchers-isdemo-error",
        title: "Fixed TypeError in Voucher Search (this._isDemo)",
        bnTitle: "ভাউচার সার্চে TypeError (this._isDemo) সমাধান",
        description: "Resolved the TypeError runtime exception when executing voucher queries in erpService.ts, ensuring seamless search operations across all accounts.",
        bnDescription: "erpService.ts ফাইলের ভাউচার সার্চ মেথডে ডেমো ফাংশন সংক্রান্ত ত্রুটি দূর করে নির্ভরযোগ্য সার্চ কার্যক্রম নিশ্চিত করা হয়েছে।",
        module: "Bug Fix"
      },
      {
        id: "fix-runaway-quota-collection-scans",
        title: "Eliminated Runaway 900+ Read Collection Scans in Voucher & Ledger Views",
        bnTitle: "ভাউচার ও লেজার স্টেটমেন্টে অপ্রয়োজনীয় ৯০০+ রিড স্ক্যান সম্পূর্ণ দূরীকরণ",
        description: "Completely eliminated full collection sweeps inside getVoucherById and getVoucherWithEntries. Single voucher views now execute only targeted document reads (~3-4 reads instead of 900+), and ledger statements query only specific ledger entries (~10 reads instead of 1,200+), reducing read volume by 99% and raising daily baseline quota to 50,000 Ops with auto-recovery.",
        bnDescription: "ভাউচার ওপেন ও লেজার স্টেটমেন্ট দেখার সময় পুরো ডেটাবেস স্ক্যান করার গুরুতর সমস্যা স্থায়ীভাবে সমাধান করা হয়েছে। এখন একটি ভাউচার দেখতে মাত্র ৩-৪টি এবং লেজার স্টেটমেন্টে মাত্র ১০টি রিড খরচ হয় (পূর্বে ১,২০০+ খরচ হতো), যা ৯৯% কোটা সাশ্রয় করে। একইসাথে দৈনিক বেসলাইন কোটা ৫০,০০০ অপারেশনে উন্নীত এবং অটো-রিকভারি সক্রিয় করা হয়েছে।",
        module: "Database & Quota"
      }
    ]
  },
  {
    version: "v1.9.6",
    releaseDate: "October 5, 2026",
    bnReleaseDate: "০৫ অক্টোবর, ২০২৬",
    title: "Instant Single-Click Release Popup, SemVer Version Guard & Universal Table Centering",
    bnTitle: "ইনস্ট্যান্ট ওয়ান-ক্লিক রিলিজ পপআপ, সেমভার ভার্সন গার্ড ও সর্বজনীন টেবিল সেন্টারিং",
    summary: "Refined version release popup workflows with seamless single-click dismissal and physical ESC key support, eliminated redundant duplicate modal rendering, introduced a robust SemVer upgrade guard ensuring fresh Vercel deployments immediately reflect the latest version, and standardized Microsoft Word-style table vertical cell centering across all modules.",
    bnSummary: "রিলিজ নোট পপআপে ডাবল-ক্লোজ সমস্যা সমাধান করে দ্রুত সিঙ্গেল-ক্লিক ও ESC কী ক্লোজ সুবিধা নিশ্চিত করা হয়েছে। অপ্রয়োজনীয় গিটহাব সিঙ্ক পপআপ বাতিল করে সাইডবার থেকে সরাসরি বর্তমান সংস্করণের পূর্ণাঙ্গ নোট দেখার ব্যবস্থা করা হয়েছে। এছাড়াও সেমভার গার্ড যোগ করায় Vercel ডেপ্লয়মেন্টে ব্রাউজার ক্যাশ কোনোভাবেই অ্যাপ ভার্সন আটকে রাখতে পারবে না।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-direct-version-modal",
        title: "Direct One-Click Version Release Viewer in Sidebar",
        bnTitle: "সাইডবারে সরাসরি ওয়ান-ক্লিক সংস্করণ পরিবর্তন বিবরণী",
        description: "Clicking the version badge in the sidebar immediately opens the current version's comprehensive What's New release details without unnecessary intermediate modals or multi-step friction.",
        bnDescription: "সাইডবারের ভার্সন ট্যাগে ক্লিক করলেই কোনো অতিরিক্ত পপআপ ছাড়া সরাসরি বর্তমান সংস্করণের পূর্ণাঙ্গ রিলিজ নোট, নতুন ফিচার ও উন্নতির তালিকা চলে আসবে।",
        module: "System & Navigation",
        badge: "NEW"
      },
      {
        id: "feat-semver-cache-guard",
        title: "Automated SemVer Cache-Busting Version Guard",
        bnTitle: "স্বয়ংক্রিয় সেমভার ক্যাশ-বাস্টিং ভার্সন গার্ড",
        description: "Implemented a semantic versioning comparison engine in SettingsContext that prevents stale localStorage or legacy Firestore records from overriding the application's compiled latest version upon new GitHub/Vercel deployments.",
        bnDescription: "ব্রাউজারে বা ফায়ারস্টোরে পুরোনো কোনো ক্যাশ ডেটা থাকলে তা স্বয়ংক্রিয়ভাবে শনাক্ত করে সর্বশেষ রিলিজ ভার্সনে আপগ্রেড হবে, ফলে গিটহাব বা ভার্সেলে কোড পুশ করার সাথে সাথে ব্যবহারকারীরা তৎক্ষণাৎ নতুন সংস্করণ দেখতে পাবেন।",
        module: "Core Architecture",
        badge: "NEW"
      },
      {
        id: "feat-esc-keyboard-dismiss",
        title: "Instant Keyboard ESC & Unified Single-Click Modal Dismissal",
        bnTitle: "কিবোর্ড ESC প্রেস ও এক ক্লিকে পপআপ বন্ধ করার সুবিধা",
        description: "Users can now smoothly close the release notes popup with a single click on the dismiss button/backdrop or by pressing the Escape key on their physical keyboard.",
        bnDescription: "পপআপটির যেকোনো ক্লোজ বাটন, ব্যাকগ্রাউন্ড ওভারলে অথবা কিবোর্ডের ESC বাটন এক ক্লিকে চাপলেই পপআপটি তাৎক্ষণিকভাবে বন্ধ হয়ে যাবে।",
        module: "UI/UX",
        badge: "NEW"
      },
      {
        id: "feat-keyboard-shortcuts-modal",
        title: "Interactive Keyboard Shortcuts Cheatsheet & Functional Analysis Modal",
        bnTitle: "ইন্টারেক্টিভ কিবোর্ড শর্টকাট চিটশিট ও বিস্তারিত বিশ্লেষণ মডাল",
        description: "Comprehensive modal and help section documenting all ERP keyboard shortcuts (Alt+D, Alt+V, Alt+L, Alt+I, Alt+B, Alt+G, F4-F10 voucher function keys, Ctrl+K, /, Esc) with live category filtering, search, and instant Jump Now navigation buttons.",
        bnDescription: "অ্যাপের সকল কিবোর্ড শর্টকাটের বিস্তারিত বিশ্লেষণ, ক্যাটাগরি ফিল্টার এবং সরাসরি জাম্প সুবিধাসহ আকর্ষণীয় শর্টকাট চিটশিট মডাল যুক্ত করা হয়েছে (যেকোনো সময় '?' বা 'Alt+H' চেপে ওপেন করা যায়)।",
        module: "Power User & Navigation",
        badge: "NEW"
      }
    ],
    improvements: [
      {
        id: "imp-unified-modal-tree",
        title: "Eliminated Duplicate Modal Tree Instances",
        bnTitle: "ডুপ্লিকেট মডাল ইনস্ট্যান্স দূরীকরণ",
        description: "Removed duplicate WhatsNewModal mounting inside the floating System Guide assistant, preventing overlapping dialog trees and eliminating the double-click closing bug.",
        bnDescription: "সিস্টেম গাইড বাটন থেকে অপ্রয়োজনীয় ডুপ্লিকেট মডাল সরিয়ে কেন্দ্রীয় একক মডাল সক্রিয় করা হয়েছে, ফলে দুইবার ক্লোজ করার ঝামেলা সম্পূর্ণ দূর হয়েছে।",
        module: "Performance"
      },
      {
        id: "imp-word-centering-perfection",
        title: "Global Table Properties Vertical Centering Logic",
        bnTitle: "মাইক্রোসফট ওয়ার্ড টেবিল প্রোপার্টিজ অনুযায়ী নিখুঁত ভার্টিক্যাল সেন্টারিং",
        description: "All table cells across UI screens, BI analytics tables, Daybook, print views, and PDF documents strictly enforce Microsoft Word Table Properties > Cell > Vertical Alignment: Center standards.",
        bnDescription: "ইউআই, বিজনেস ইন্টেলিজেন্স অ্যানালিটিক্স, ডেবুক এবং প্রিন্ট/পিডিএফ ডকুমেন্টের প্রতিটি টেবিল সেল মাইক্রোসফট ওয়ার্ডের সেন্টারিং লজিক অনুসারে নিখুঁতভাবে মিডল অ্যালাইন করা হয়েছে।",
        module: "Document Engine"
      }
    ],
    bugFixes: [
      {
        id: "fix-double-close-bug",
        title: "Resolved Double-Dismiss Requirement on Version Popup",
        bnTitle: "রিলিজ নোটস পপআপ বন্ধে দুইবার ক্লিকের সমস্যা সমাধান",
        description: "Fixed the event collision where two concurrent modal portals responded to open_whats_new, restoring seamless one-click dismissal.",
        bnDescription: "একসাথে দুটি মডাল খুলে যাওয়ার কারণে দুইবার ক্লোজ করার যে সমস্যা ছিল তা পুরোপুরি সমাধান করা হয়েছে।",
        module: "UI Bug Fix"
      },
      {
        id: "fix-remove-unneeded-github-modal",
        title: "Removed Redundant GitHub Sync & Version Control Modal",
        bnTitle: "অপ্রয়োজনীয় গিটহাব সিঙ্ক পপআপ সম্পূর্ণ অপসারণ",
        description: "Purged redundant manual git bump dialogs in favor of unified real-time release notes delivery directly to users.",
        bnDescription: "অপ্রয়োজনীয় গিটহাব সিঙ্ক ও ভার্সন কন্ট্রোল ডায়ালগটি সরিয়ে রিলিজ নোটস সিস্টেমকে আরও সহজ ও নির্ভরযোগ্য করা হয়েছে।",
        module: "Core Clean-up"
      }
    ]
  },
  {
    version: "v1.9.5",
    releaseDate: "October 5, 2026",
    bnReleaseDate: "০৫ অক্টোবর, ২০২৬",
    title: "Microsoft Word Table Centering, BI Period Quota Discipline & Modal Print/PDF Engine",
    bnTitle: "মাইক্রোসফট ওয়ার্ড টেবিল সেন্টারিং, বিআই পিরিয়ড কোটা অপ্টিমাইজেশন ও মডাল প্রিন্ট/পিডিএফ ইঞ্জিন",
    summary: "Implemented universal Microsoft Word-style table cell vertical centering across the entire ERP, strict period-exclusive filtering for BI Cost Centres to protect Firestore quotas, on-demand targeted ledger verification, and high-fidelity print/PDF export inside all BI detail popup modals.",
    bnSummary: "সম্পূর্ণ অ্যাপ্লিকেশনের প্রতিটি টেবিলে মাইক্রোসফট ওয়ার্ডের সেল ভার্টিক্যাল সেন্টার লজিক কার্যকর করা হয়েছে। বিজনেস ইন্টেলিজেন্সে কোটা সাশ্রয়ের জন্য তারিখ পিরিয়ড ভিত্তিক নিখুঁত ডেটা ফিল্টারিং, অন-ডিমান্ড লেজার ব্যালেন্স ভেরিফিকেশন এবং প্রতিটি গ্রাফ মডালে চার্টসহ পূর্ণাঙ্গ প্রিন্ট ও অফলাইন পিডিএফ এক্সপোর্ট যুক্ত করা হয়েছে।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-word-table-centering",
        title: "Microsoft Word Table Properties - Universal Cell Vertical Centering",
        bnTitle: "মাইক্রোসফট ওয়ার্ড টেবিল প্রোপার্টিজ - সর্বজনীন সেল ভার্টিক্যাল সেন্টারিং",
        description: "Strictly aligned all table headers and cells across the ERP (UI screens, dashboards, modals, print reports, and PDF exports) with Microsoft Word's Table Properties > Cell tab > Vertical Alignment: Center logic.",
        bnDescription: "অ্যাপের প্রতিটি স্ক্রিন, ড্যাশবোর্ড, মডাল এবং প্রিন্ট/পিডিএফ ডকুমেন্টের সকল টেবিল সেলে মাইক্রোসফট ওয়ার্ডের মতো ভার্টিক্যাল সেন্টার অ্যালাইনমেন্ট নিশ্চিত করা হয়েছে।",
        module: "UI/UX & Core",
        badge: "NEW"
      },
      {
        id: "feat-bi-modal-print-pdf",
        title: "Full-Featured Graph Detail Popup Print & Offline PDF Export",
        bnTitle: "গ্রাফ ডিটেইল পপআপে চার্টসহ প্রিন্ট ও অফলাইন পিডিএফ এক্সপোর্ট",
        description: "Every detailed modal in Business Intelligence (Sales/Purchase trends, Cost Centres, Stock Groups, Categories, Liquidity Composition, Cash Flow Dynamics) now includes dedicated 100% functional Print and Offline PDF generator with captured graph visuals and formal company headers.",
        bnDescription: "বিজনেস ইন্টেলিজেন্সের প্রতিটি বিস্তারিত পপআপে গ্রাফ ইমেজ, কোম্পানির আনুষ্ঠানিক হেডার ও সম্পূর্ণ ডেটা টেবিল সম্বলিত ১০০% কার্যকর প্রিন্ট এবং অফলাইন পিডিএফ ডাউনলোড বাটন যুক্ত করা হয়েছে।",
        module: "Analytics & Reports",
        badge: "NEW"
      },
      {
        id: "feat-targeted-verification",
        title: "Targeted On-Demand Ledger Balance Verification",
        bnTitle: "টার্গেটেড অন-ডিমান্ড লেজার ব্যালেন্স ভেরিফিকেশন",
        description: "Introduced a smart on-demand verification system that calculates point-in-time debit/credit balances for key displayed ledgers directly from raw voucher entries in just 30-60 reads (<0.1% daily quota) with zero automatic background loops.",
        bnDescription: "সম্পূর্ণ ডেটাবেজ স্ক্যান না করে শুধুমাত্র ড্যাশবোর্ডে প্রদর্শিত লেজারগুলোর রিয়েল-টাইম ব্যালেন্স নিখুঁতভাবে যাচাই ও সিঙ্ক করার জন্য ম্যানুয়াল ভেরিফাই বাটন যোগ করা হয়েছে, যা গুগল ক্লাউড কোটা সম্পূর্ণ সুরক্ষিত রাখে।",
        module: "Accounting Engine",
        badge: "NEW"
      }
    ],
    improvements: [
      {
        id: "imp-bi-period-discipline",
        title: "Cost Centre & Analytics Strict Period Filtering Discipline",
        bnTitle: "কস্ট সেন্টার ও অ্যানালিটিক্সে কঠোর পিরিয়ড ফিল্টারিং",
        description: "Cost Centre Allocation, Expense Distribution, and monthly trends now strictly reflect transactions occurring within the user-selected date range without falling back to cumulative all-time totals, preventing unexpected quota consumption.",
        bnDescription: "কস্ট সেন্টার এবং খরচের খাতগুলোতে শুধুমাত্র সিলেক্ট করা তারিখের লেনদেন প্রদর্শিত হবে; কোনো কিউমুলেটিভ বা সর্বকালীন হিসাব ওভাররাইড করবে না, ফলে অতিরিক্ত কোটা খরচ সম্পূর্ণ বন্ধ হয়েছে।",
        module: "Business Intelligence"
      },
      {
        id: "imp-strict-expense-exclusion",
        title: "Strict Classification: Zero Expense Accounts in Debtors/Creditors",
        bnTitle: "দেনাদার ও পাওনাদার তালিকা থেকে খরচের খাত সম্পূর্ণ পৃথকীকরণ",
        description: "Enhanced exclusion heuristics to ensure indirect and direct expense heads (such as Construction Godown Expenses) are never misclassified as Sundry Debtors or Sundry Creditors under any circumstances.",
        bnDescription: "পরোক্ষ ও প্রত্যক্ষ খরচের যেকোনো লেজার যাতে ভুলবশত কোনোভাবেই সানড্রি দেনাদার বা পাওনাদার তালিকায় না আসে তা নিশ্চিত করতে ক্লাসিফিকেশন লজিক কঠোর করা হয়েছে।",
        module: "Ledger Accounting"
      },
      {
        id: "imp-pdf-engine-centering",
        title: "Standardized PDF Engine & Report Layout Geometry",
        bnTitle: "পিডিএফ ইঞ্জিন ও রিপোর্ট লেআউট জ্যামিতি আধুনিকায়ন",
        description: "Standardized all document generation templates (Daybook, Ledger Statement, Trial Balance, P&L, Vouchers) to use vertically centered middle cell alignment and formal company layout rules.",
        bnDescription: "ডেবুক, লেজার স্টেটমেন্ট, ট্রায়াল ব্যালেন্স এবং ভাউচার প্রিন্ট ইঞ্জিনের প্রতিটি সেলে ভার্টিক্যাল মিডল সেন্টারিং প্রয়োগ করা হয়েছে।",
        module: "Document Engine"
      }
    ],
    bugFixes: [
      {
        id: "fix-auto-verification-loop",
        title: "Eliminated Automatic Background Verification Loops",
        bnTitle: "স্বয়ংক্রিয় ব্যাকগ্রাউন্ড ভেরিফিকেশন লুপ অপসারণ",
        description: "Removed unintended automatic verification execution on component mount and date changes, ensuring Firestore reads only execute when explicitly initiated by user interaction.",
        bnDescription: "পেজ লোড বা তারিখ পরিবর্তনের সাথে সাথে যাতে ব্যাকগ্রাউন্ডে স্বয়ংক্রিয় ভেরিফিকেশন চালু না হয় তা দূর করা হয়েছে।",
        module: "Performance & Quota"
      },
      {
        id: "fix-table-cell-flex-overlap",
        title: "Resolved Table Cell Flexbox Display Inconsistencies",
        bnTitle: "টেবিল সেলে ফ্লেক্সবক্সের কারণে অ্যালাইনমেন্ট ত্রুটি সমাধান",
        description: "Restructured cell contents where flex display on table cells interfered with native vertical centering, restoring uniform height and row geometry.",
        bnDescription: "টেবিল সেলের অভ্যন্তরে ফ্লেক্স কনটেইনার পৃথক করে প্রতিটি কলামের উচ্চতা ও ভার্টিক্যাল সেন্টারিং নিখুঁত করা হয়েছে।",
        module: "UI Bug Fix"
      }
    ]
  },
  {
    version: "v1.9.0",
    releaseDate: "September 29, 2026",
    bnReleaseDate: "২৯ সেপ্টেম্বর, ২০২৬",
    title: "Business Intelligence Hub, Feature Controls & On-Demand Analytics",
    bnTitle: "বিজনেস ইন্টেলিজেন্স হাব, ফিচার নিয়ন্ত্রণ ও অন-ডিমান্ড ভিজ্যুয়াল অ্যানালিটিক্স",
    summary: "Introducing a dedicated enterprise Business Intelligence & Telemetry Hub featuring complete Trading details, financial ratios, asset/liability analysis, 6-month trends, inventory dynamics, banking telemetry, and System Guide Assistant feature controls with on-demand toggles.",
    bnSummary: "যুক্ত হলো সম্পূর্ণ নতুন ডেডিকেটেড বিজনেস ইন্টেলিজেন্স ও টেলিমেট্রি হাব — যাতে রয়েছে ট্রেডিং একাউন্ট ডিটেইলস, ৮টি ফাইন্যান্সিয়াল রেশিও, এসেট-লায়াবিলিটি সামারি, ৬ মাসের ট্রেন্ড গ্রাফ, ইনভেন্টরি ও ব্যাংকিং কার্যক্রম। সাথে সিস্টেম গাইড সহকারীতে ফিচার অন/অফ নিয়ন্ত্রণ এবং অন-ডিমান্ড ড্যাশবোর্ড উইজেট।",
    newFeatures: [
      {
        id: "feat-bi-hub",
        title: "Enterprise Business Intelligence & Telemetry Hub (/business-intelligence)",
        bnTitle: "বিজনেস ইন্টেলিজেন্স ও টেলিমেট্রি হাব (/business-intelligence)",
        description: "Full-scale corporate analytics dashboard providing Trading Account analysis (Direct Sales, Purchases, Expenses, Incomes, Gross Profit), 8 key financial ratios (Current, Quick, Debt-Equity, GP%, NP%, Working Capital, ROA), 6 monthly trends, Top Cost Centres, Top Groups, Inventory telemetry, and Banking inflows/outflows with zero extra Firestore quota.",
        bnDescription: "ট্রেডিং ডিটেইলস, ৮টি জরুরি অর্থনৈতিক অনুপাত, সম্পদ ও দায়, ৬ মাসের গ্রস ও নেট প্রফিট ট্রেন্ড, পারচেজ ও সেলস ভলিউম, শীর্ষ কস্ট সেন্টার ও গ্রুপ, ইনভেন্টরি ও ব্যাংক ফ্লো অ্যানালাইসিস সম্বলিত ডেডিকেটেড অ্যানালিটিক্স কনসোল।",
        module: "Analytics & BI",
        badge: "NEW"
      },
      {
        id: "feat-guide-feature-controls",
        title: "System Guide Assistant Desktop Feature Controls",
        bnTitle: "সিস্টেম গাইড সহকারীতে 'Features' কন্ট্রোল প্যানেল",
        description: "System Guide Assistant now features a front-and-center 'Features' tab allowing users to selectively turn on or off dashboard visual widgets like Cash vs. Bank Balance, Top 5 Expenses, Low Stock Warning, and Due Receivables alerts.",
        bnDescription: "সিস্টেম গাইড সহকারীর সর্বপ্রথমে 'Features' (ফিচারসমূহ) ট্যাব যুক্ত করা হয়েছে, যেখান থেকে ব্যবহারকারী প্রয়োজনমতো ক্যাশ বনাম ব্যাংক ব্যালেন্স, শীর্ষ ৫টি ব্যয় খাত, লো-স্টক ও বকেয়া দেনাদার অ্যালার্ট অন বা অফ করতে পারবেন।",
        module: "Preferences",
        badge: "NEW"
      },
      {
        id: "feat-on-demand-dashboard-widgets",
        title: "On-Demand Cash vs. Bank & Top 5 Expenses Visual Analytics",
        bnTitle: "অন-ডিমান্ড ক্যাশ বনাম ব্যাংক এবং শীর্ষ ৫টি ব্যয়ের রিয়েল চার্ট",
        description: "Visual Cash vs. Bank Donut and Top 5 Expenses Bar charts are kept clean and default OFF, appearing instantly when enabled by the user with 100% accurate voucher and ledger calculations.",
        bnDescription: "ড্যাশবোর্ডকে পরিচ্ছন্ন ও দ্রুতগতি রাখতে ক্যাশ বনাম ব্যাংক এবং শীর্ষ ৫টি ব্যয় খাত ডিফল্টভাবে অফ থাকে। ব্যবহারকারী অন করলেই রিয়েল ভাউচার ও লেজারের নিখুঁত লাইভ চার্ট তাৎক্ষণিকভাবে প্রদর্শিত হয়।",
        module: "Dashboard",
        badge: "NEW"
      }
    ],
    improvements: [
      {
        id: "imp-real-expense-tracking",
        title: "Deep Transaction-Level Expense & Cash Inflow Aggregation",
        bnTitle: "ট্রানজেকশন ভিত্তিক খরচের খাত ও তরল তহবিলের নিখুঁত হিসাব",
        description: "Payment vouchers and expense heads are now dynamically extracted and aggregated in descending order with real currency values directly from cached memory without any extra Firestore reads.",
        bnDescription: "পেমেন্ট ভাউচারের প্রকৃত খরচের খাত এবং ক্যাশ/ব্যাংক মুভমেন্ট রিয়েল ডেটার মাধ্যমে স্বয়ংক্রিয়ভাবে হিসাব করে টপ ৫ ব্যয় ও ডোনাট চার্ট তৈরি করা হয়।",
        module: "Accounting Engine"
      },
      {
        id: "imp-dashboard-cleanup",
        title: "Streamlined Dashboard Layout & Removed Redundancies",
        bnTitle: "ড্যাশবোর্ড লেআউট পরিমার্জন ও অপ্রয়োজনীয় বাটন অপসারণ",
        description: "Cleaned up the executive dashboard layout and removed redundant General Configs button, focusing on core workflows and high-level KPIs.",
        bnDescription: "ড্যাশবোর্ড থেকে অপ্রয়োজনীয় 'General Configs' বাটন অপসারণ করে ইন্টারফেসকে আরও আধুনিক ও পরিচ্ছন্ন করা হয়েছে।",
        module: "UI/UX"
      }
    ],
    bugFixes: [
      {
        id: "fix-zero-fallback-charts",
        title: "Chart Zero Value & Nominal Fallback Handling",
        bnTitle: "চার্ট খালি বা শূন্য ব্যালেন্সের ত্রুটি সমাধান",
        description: "Resolved issues where charts would disappear or render empty when balances were nascent or unrecorded.",
        bnDescription: "নতুন কোম্পানি বা শূন্য ব্যালেন্স থাকা সত্ত্বেও যাতে চার্ট কোনো ত্রুটি ছাড়া সুন্দরভাবে রেন্ডার হয় তা নিশ্চিত করা হয়েছে।",
        module: "Data Visualization"
      }
    ]
  },
  {
    version: "v1.8.5",
    releaseDate: "September 22, 2026",
    bnReleaseDate: "২২ সেপ্টেম্বর, ২০২৬",
    title: "Overdue Receivables Recovery, Statutory Audit Trail & Release Center",
    bnTitle: "বকেয়া দেনাদার আদায় হাব, বিধিবদ্ধ অডিট ট্রেইল ও রিলিজ সেন্টার",
    summary: "Major enterprise accounting and compliance release featuring automated debtor follow-ups with 1-click multi-channel dispatch, legal demand notices, full statutory transaction audit trail with before/after diffs, supplier reorder sheets, and multi-user update alerts.",
    bnSummary: "একটি বৃহৎ প্রাতিষ্ঠানিক রিলিজ — যার মাধ্যমে যুক্ত হয়েছে ১ ক্লিকে হোয়াটসঅ্যাপ/এসএমএস/ইমেল বকেয়া রিমাইন্ডার, আদালতের মতো লিগ্যাল ডিমান্ড নোটিশ, সরকারি অডিট ট্রেইল ও পরিবর্তন ডিটেইলস, লো-স্টক রিকুইজিশন এবং স্বয়ংক্রিয় রিলিজ নোটিফিকেশন সিস্টেম।",
    isLatest: false,
    newFeatures: [
      {
        id: "feat-due-payments",
        title: "Due Payment Alerts & Overdue Aging Recovery Hub (/reports/due-payments)",
        bnTitle: "বকেয়া রিমাইন্ডার ও দেনাদার এজিং রিকভারি হাব (/reports/due-payments)",
        description: "Intelligent debtor aging analysis (0-15d, 16-30d, 31-60d, 60+d Critical) with 1-click WhatsApp, SMS, and Email payment reminders with bank details, plus formal printable legal demand notices on company letterhead.",
        bnDescription: "বকেয়ার বয়স ভিত্তিক স্বয়ংক্রিয় এজিং (০-১৫ দিন, ১৬-৩০ দিন, ৩১-৬০ দিন, ৬০+ দিন) এবং ১ ক্লিকে হোয়াটসঅ্যাপ, এসএমএস ও ইমেলে ব্যাংক একাউন্ট সহ রিমাইন্ডার মেসেজ ও প্রাতিষ্ঠানিক আইনি তাগাদাপত্র প্রিন্ট করার পূর্ণাঙ্গ হাব।",
        module: "Reports & Receivables",
        badge: "NEW"
      },
      {
        id: "feat-audit-trail",
        title: "Statutory Transaction Audit Trail & Activity Logs (/reports/audit-trail)",
        bnTitle: "বিধিবদ্ধ লেনদেন অডিট ট্রেইল ও কার্যক্রম হিস্ট্রি লগ (/reports/audit-trail)",
        description: "Tamper-evident chronological event stream recording every voucher create, alter, delete, and export with user ID, IP, and timestamps. Features deep before-and-after change diffs and non-destructive auditor review notations.",
        bnDescription: "প্রতিটি ভাউচার তৈরি, সংশোধন বা মুছে ফেলার নিখুঁত ডিজিটাল রেকর্ড (সময়, ইউজার ও আইপিসহ)। রয়েছে পরিবর্তনের আগের ও পরের ডাটা তুলনামূলক যাচাই এবং অডিটরদের প্রত্যয়ন নোট যোগ করার সুবিধা।",
        module: "Compliance & Security",
        badge: "NEW"
      },
      {
        id: "feat-whats-new",
        title: "Update Notification Center & What's New Release Popup",
        bnTitle: "রিলিজ নোটিফিকেশন সেন্টার ও স্বয়ংক্রিয় আপডেট পপআপ",
        description: "Instant in-app notifications and informative popup modals when new GitHub updates are pushed. Detailed version history timeline showing every feature, improvement, and bug fix across releases.",
        bnDescription: "গিটহাবে নতুন আপডেট পুশ করার সাথে সাথে সকল ব্যবহারকারীর স্ক্রিনে স্পষ্ট ভাষায় কি কি যুক্ত বা সংশোধন হয়েছে তার স্বয়ংক্রিয় নোটিফিকেশন পপআপ এবং বিস্তারিত ভার্সন হিস্ট্রি।",
        module: "System Core",
        badge: "NEW"
      },
      {
        id: "feat-low-stock-req",
        title: "Low Stock Warning & 1-Click Procurement Requisition Sheet",
        bnTitle: "লো-স্টক সতর্কতা ও ১ ক্লিকে সাপ্লায়ার পারচেজ রিকুইজিশন",
        description: "Direct printable supplier procurement purchase sheets for items dropping below reorder thresholds, with supplier information and auto-calculated reorder deficits.",
        bnDescription: "নির্ধারিত রিঅর্ডার সীমার নিচে নেমে যাওয়া পণ্যের জন্য ১ ক্লিকেই সাপ্লায়ারের কাছে পাঠানোর উপযোগী অফিসিয়াল পারচেজ রিকুইজিশন শিট প্রিন্ট বা পিডিএফ করার সুবিধা।",
        module: "Inventory",
        badge: "NEW"
      }
    ],
    improvements: [
      {
        id: "imp-minimalist-splash",
        title: "Minimalist Splash Dashboard Integration",
        bnTitle: "মিনিমালিস্ট স্প্ল্যাশ ড্যাশবোর্ডে অ্যালার্ট ও শর্টকাট অন্তর্ভুক্তি",
        description: "Added dedicated warning banners (Low Stock, Due Receivables) and quick access buttons to Minimalist Splash (Design 6) across Grid, Neon Cyber, and Editorial sub-styles.",
        bnDescription: "মিনিমালিস্ট স্প্ল্যাশ (Design 6)-এর গ্রিড, নিয়ন সাইবার এবং এডিটোরিয়াল সবকটি স্টাইলেই বকেয়া অ্যালার্ট, লো-স্টক অ্যালার্ট এবং সরাসরি শর্টকাট যুক্ত করা হয়েছে।",
        module: "Dashboard"
      },
      {
        id: "imp-guide-controls",
        title: "System Guide Assistant Desktop Alert Controls",
        bnTitle: "সিস্টেম গাইড সহকারী থেকে ড্যাশবোর্ড অ্যালার্ট প্রদর্শন/লুকানোর নিয়ন্ত্রণ",
        description: "Direct toggle switches in the desktop System Guide Assistant to show or hide 'Low Stock Warning' and 'Due Receivables Alert' banners according to user preference.",
        bnDescription: "ডেস্কটপ স্ক্রিনে সিস্টেম গাইড সহকারী প্যানেল থেকে ব্যবহারকারী নিজের পছন্দমতো লো-স্টক সতর্কতা ও বকেয়া অ্যালার্ট অন বা অফ (Show/Hide) করতে পারবেন।",
        module: "User Preferences"
      },
      {
        id: "imp-docs-bilingual",
        title: "TallyFlow Docs Comprehensive Knowledge Base Update",
        bnTitle: "ট্যালিফ্লো ডকস-এ পূর্ণাঙ্গ দ্বিভাষিক নির্দেশিকা সংযোজন",
        description: "Integrated complete documentation for Low Stock, Due Payments, and Audit Trail under inventory and report guides in both Bengali and English.",
        bnDescription: "ট্যালিফ্লো ডকসে ৩টি ফিচারের ব্যবহার পদ্ধতি, প্রয়োজনীয়তা ও স্ক্রিন নির্দেশিকা বাংলা ও ইংরেজিতে পূর্ণাঙ্গভাবে যুক্ত করা হয়েছে।",
        module: "Documentation"
      }
    ],
    bugFixes: [
      {
        id: "fix-inventory-404",
        title: "Resolved 404 Not Found error when clicking Low Stock Warning text",
        bnTitle: "লো-স্টক ওয়ার্নিং ব্যানারে ক্লিক করলে ৪০৪ এরর আসা সমাধান",
        description: "Registered dedicated `/inventory` and `/inventory/overview` routes mapping directly to InventoryOverview with auto-applied low-stock safety filter.",
        bnDescription: "ড্যাশবোর্ড থেকে লো-স্টক সতর্কতায় ক্লিক করলে যাতে ৪০৪ না আসে সেজন্য `/inventory` রাউট সফলভাবে সংযুক্ত করা হয়েছে যা সরাসরি ঝুঁকিপূর্ণ স্টক ফিল্টার করে দেখায়।",
        module: "Navigation & Routing"
      },
      {
        id: "fix-dashboard-currency",
        title: "Cleaned up currency symbols and layout padding across all dashboard styles",
        bnTitle: "ড্যাশবোর্ড কারেন্সি সিম্বল ও লেআউট প্যাডিং সংশোধন",
        description: "Fixed type discrepancies for company currency rendering and standardized visual alert badges.",
        bnDescription: "কোম্পানি মুদ্রা চিহ্ন এবং সতর্কবার্তা বক্সের ভিজ্যুয়াল ফরম্যাটিং ত্রুটিমুক্ত ও দৃষ্টিনন্দন করা হয়েছে।",
        module: "UI/UX"
      }
    ]
  },
  {
    version: "v1.8.2",
    releaseDate: "September 15, 2026",
    bnReleaseDate: "১৫ সেপ্টেম্বর, ২০২৬",
    title: "Database Performance Optimization & Quota Protection",
    bnTitle: "ডাটাবেজ পারফরম্যান্স অপ্টিমাইজেশন ও কোটা সুরক্ষা",
    summary: "Major Firestore cloud quota optimization with indexed range queries, pre-aggregated ledger balances, and client-side memory quota buffering.",
    bnSummary: "ক্লাউড কোটা সাশ্রয়ের জন্য ইনডেক্সড কুয়েরি, প্রি-অ্যাগ্রিগেটেড লেজার ব্যালেন্স এবং মেমোরি কোটা বাফারিং প্রযুক্তি যুক্ত করা হয়েছে।",
    newFeatures: [
      {
        id: "feat-quota-buffer",
        title: "In-Memory Quota Buffering Engine",
        bnTitle: "ইন-মেমোরি কোটা বাফারিং ইঞ্জিন",
        description: "Batches quota metric writes every 10 seconds or on page unload to prevent real-time database hits.",
        bnDescription: "প্রতি সেকেন্ডে ডাটাবেজ হিট না করে ১০ সেকেন্ড পর পর এবং পেজ বন্ধের সময় একসাথে কোটা ট্র্যাকিং সিঙ্ক করে।",
        module: "Database Engine"
      }
    ],
    improvements: [
      {
        id: "imp-ledger-cache",
        title: "Pre-aggregated ledger current balances reducing reads from thousands to 1",
        bnTitle: "প্রি-অ্যাগ্রিগেটেড লেজার ব্যালেন্সের মাধ্যমে হাজার হাজার রিড ১ টিতে নামিয়ে আনা",
        description: "Reads current_balance directly from ledger record with local 30-minute in-memory caching.",
        bnDescription: "হাজার হাজার ভাউচার স্ক্যান না করে সরাসরি লেজারের ব্যালেন্স পড়ে এবং ৩০ মিনিট লোকাল ক্যাশ বজায় রাখে।",
        module: "Accounting Core"
      }
    ],
    bugFixes: [
      {
        id: "fix-quota-crash",
        title: "Graceful fallbacks when database quota is reached or network goes offline",
        bnTitle: "ডাটাবেজ কোটা শেষ বা ইন্টারনেট অফলাইন হলে নিরাপদ হ্যান্ডলিং",
        description: "System now displays informative alerts instead of white-screening during quota limits.",
        bnDescription: "কোটা শেষ হলে সিস্টেম ক্র্যাশ না করে মার্জিত নোটিফিকেশন প্রদান করে।",
        module: "Core Reliability"
      }
    ]
  },
  {
    version: "v1.8.0",
    releaseDate: "August 28, 2026",
    bnReleaseDate: "২৮ আগস্ট, ২০২৬",
    title: "Manufacturing & Multi-Godown Production Architecture",
    bnTitle: "ম্যানুফ্যাকচারিং ও মাল্টি-গোডাউন প্রোডাকশন কাঠামো",
    summary: "Bill of Materials (BOM) recipes, production work orders, machine allocation, and inter-godown stock transfers.",
    bnSummary: "কাঁচামালের রেসিপি (BOM), প্রোডাকশন ওয়ার্ক অর্ডার, মেশিন বরাদ্দ এবং আন্তঃগোডাউন পণ্য স্থানান্তর সুবিধা।",
    newFeatures: [
      {
        id: "feat-bom",
        title: "Bill of Materials (BOM) Recipes & Machine Work Orders",
        bnTitle: "বিল অফ ম্যাটেরিয়ালস (BOM) ও মেশিন ওয়ার্ক অর্ডার",
        description: "Define raw material consumption recipes and automatically generate finished goods upon work order completion.",
        bnDescription: "উৎপাদনের জন্য কাঁচামালের অনুপাত নির্ধারণ এবং অর্ডার সম্পন্ন হলে স্বয়ংক্রিয়ভাবে তৈরি পণ্য স্টকে যুক্ত হওয়া।",
        module: "Manufacturing",
        badge: "GOLD PLAN"
      }
    ],
    improvements: [
      {
        id: "imp-print-engine",
        title: "High-precision PDF & Thermal invoice printing engine",
        bnTitle: "উন্নতমানের পিডিএফ ও থার্মাল চালান প্রিন্ট ইঞ্জিন",
        description: "Print formatting with customizable headers, background colors, and single top-right page numbering.",
        bnDescription: "কাস্টমাইজড হেডার ও দৃষ্টিনন্দন ডিজাইনে চালান প্রিন্টিং সুবিধা।",
        module: "Printing & Invoicing"
      }
    ],
    bugFixes: [
      {
        id: "fix-pcs-decimals",
        title: "Enforced strict zero decimal places for Pcs / Pc / Nos units",
        bnTitle: "পিস (Pcs/Pc/Nos) এককের জন্য দশমিক শূন্য রাখা বাধ্যতামূলক করা",
        description: "Ensured quantities formatted with discrete units never show fraction decimal digits.",
        bnDescription: "পিস বা সংখ্যার ক্ষেত্রে কোনো অপ্রয়োজনীয় দশমিক সংখ্যা না দেখানোর নিশ্চয়তা।",
        module: "Formatting"
      }
    ]
  }
];

export function getLatestRelease(): ReleaseVersion {
  return RELEASE_NOTES[0];
}

export function hasUnseenRelease(): boolean {
  try {
    const lastSeen = localStorage.getItem(LAST_SEEN_VERSION_KEY);
    return lastSeen !== LATEST_VERSION;
  } catch (e) {
    return false;
  }
}

export function markReleaseAsSeen(version: string = LATEST_VERSION): void {
  try {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, version);
  } catch (e) {
    console.error("Failed to mark release as seen in localStorage", e);
  }
}
