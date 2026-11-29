import React, { useState, useEffect } from 'react';
import { erpService } from '../services/erpService';
import { 
  Save, 
  RefreshCw, 
  Palette, 
  Type, 
  Image as ImageIcon, 
  Layout, 
  CheckCircle2, 
  Eye, 
  EyeOff, 
  Sparkles, 
  ExternalLink, 
  Sliders, 
  MousePointer2, 
  Settings as SettingsIcon, 
  Lock,
  Layers,
  HelpCircle,
  Info
} from 'lucide-react';
import { cn } from '../lib/utils';
import { AUTH_TEMPLATE_OPTIONS } from './auth/AuthLayouts';
import { AuthTemplate } from '../types';
import { ResilientImage } from './ImageNotFoundFrame';
import { Login, Register } from './Auth';
import { useNotification } from '../contexts/NotificationContext';
import { updateSiteContentMemoryCache } from '../hooks/useSiteContent';
import { DEFAULT_APP_BRANDING } from '../constants/appIdentity';

interface PageContent {
  id: string;
  name: string;
  defaultContent: any;
}

const PAGES: PageContent[] = [
  {
    id: 'global',
    name: 'Global Settings',
    defaultContent: {
      registrationEnabled: true,
      authTemplate: 'softr',
      primaryColor: '#3b82f6',
      accentColor: '#10b981',
      siteName: DEFAULT_APP_BRANDING.appName,
      siteNameColor: '#0f172a',
      systemLogo: '',
      navbarBgColor: 'rgba(255, 255, 255, 0.85)',
      navbarTextColor: '#475569',
      footerText: DEFAULT_APP_BRANDING.copyrightText,
      footerTextColor: '#64748b',
      footerBgColor: '#fafafa'
    }
  },
  {
    id: 'login',
    name: 'Login & Forgot Password',
    defaultContent: {
      template: 'softr',
      brandName: DEFAULT_APP_BRANDING.appShortName,
      brandLogoUrl: '',
      title: "Nice seeing you again, pal!",
      titleColor: "#0f172a",
      subtitle: "Can't wait to see what you build today",
      subtitleColor: "#64748b",
      googleButtonText: "Continue with Google",
      ssoButtonText: "Continue with SSO",
      dividerText: "OR",
      emailLabel: "Email",
      emailPlaceholder: "your@email.com",
      passwordLabel: "Password",
      passwordPlaceholder: "Password",
      forgotPasswordLinkText: "Forgot password?",
      signInButtonText: "Sign in",
      noAccountText: "Don't have an account?",
      signUpLinkText: "Sign up",
      footerCopyrightText: DEFAULT_APP_BRANDING.copyrightText,
      testimonialQuote: `“We have a very unique way of managing projects and accounting — we're very process- and data-driven. With ${DEFAULT_APP_BRANDING.appShortName}, we were able to unite our entire business workflow in one platform.”`,
      testimonialAuthorName: "Natalie Neumann",
      testimonialAuthorTitle: "COO, Designity",
      testimonialAuthorAvatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=160&q=80",
      clientLogosText: "UNIVERSAL, MIT, make, Google, EvenUp, clay",
      showChatSupport: true,
      loginImage: "https://picsum.photos/seed/dribbble-login/1200/1600",
      imageTitle: "Streamline your business operations.",
      imageTitleColor: "#ffffff",
      imageSubtitle: "The most powerful ERP solution for modern enterprises.",
      imageSubtitleColor: "rgba(255,255,255,0.8)",
      forgotTitle: "Forgot password?",
      forgotTitleColor: "#0f172a",
      forgotSubtitle: "Enter your email and we'll send you a link to reset your password.",
      forgotSubtitleColor: "#64748b",
      sendResetButtonText: "Send reset link",
      cancelButtonText: "Cancel",
      resetImageTitle: "Recover your account.",
      resetImageTitleColor: "#ffffff",
      resetImageSubtitle: "Don't worry, it happens to the best of us.",
      resetImageSubtitleColor: "rgba(255,255,255,0.8)",
      resetImage: "https://picsum.photos/seed/auth-bg/1200/1600"
    }
  },
  {
    id: 'register',
    name: 'Sign Up / Register Page',
    defaultContent: {
      template: 'softr',
      brandName: DEFAULT_APP_BRANDING.appShortName,
      brandLogoUrl: '',
      title: `Start building with ${DEFAULT_APP_BRANDING.appShortName}`,
      titleColor: "#0f172a",
      subtitle: "Join thousands of teams building powerful portals.",
      subtitleColor: "#64748b",
      googleButtonText: "Continue with Google",
      ssoButtonText: "Continue with SSO",
      dividerText: "OR",
      fullNameLabel: "Full Name",
      fullNamePlaceholder: "Your full name",
      emailLabel: "Email",
      emailPlaceholder: "your@email.com",
      passwordLabel: "Password",
      passwordPlaceholder: "Password (min 6 characters)",
      companyNameLabel: "Company Name",
      companyNamePlaceholder: "e.g. Acme Corp",
      sloganLabel: "Slogan",
      sloganPlaceholder: "Innovating the future",
      addressLabel: "Address",
      registerButtonText: "Create Account",
      alreadyAccountText: "Already have an account?",
      signInLinkText: "Sign in",
      footerCopyrightText: DEFAULT_APP_BRANDING.copyrightText,
      testimonialQuote: `“We have a very unique way of managing projects and accounting — we're very process- and data-driven. With ${DEFAULT_APP_BRANDING.appShortName}, we were able to unite our entire business workflow in one platform.”`,
      testimonialAuthorName: "Natalie Neumann",
      testimonialAuthorTitle: "COO, Designity",
      testimonialAuthorAvatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=160&q=80",
      clientLogosText: "UNIVERSAL, MIT, make, Google, EvenUp, clay",
      showChatSupport: true,
      imageTitle: "Join the future of ERP.",
      imageTitleColor: "#ffffff",
      imageSubtitle: "Create your account and start managing your business today.",
      imageSubtitleColor: "rgba(255,255,255,0.8)",
      registerImage: "https://picsum.photos/seed/dribbble-reg/1200/1600"
    }
  },
  {
    id: 'home',
    name: 'Home Page',
    defaultContent: {
      heroTitle: "Manage Your Business With Intelligence",
      heroTitleColor: "#ffffff",
      heroSubtitle: "The all-in-one ERP solution for modern enterprises. Streamline operations, gain real-time insights, and scale your business with confidence.",
      heroSubtitleColor: "#94a3b8",
      heroBadgeText: "THREEUI 3D SPATIAL ENGINE",
      heroBadgeTag: "Live Interactive Dashboard",
      heroCtaPrimary: "Start Free Trial",
      heroCtaPrimaryBg: "#3b82f6",
      heroCtaPrimaryText: "#ffffff",
      heroCtaSecondary: "View Features",
      heroCtaSecondaryBg: "transparent",
      heroCtaSecondaryText: "#ffffff",
      heroExperienceHubButtonText: "Experience Hub (Demo)",
      heroSimulateVoucherButtonText: "Simulate Voucher Event",
      heroDashboardCompanyName: "TallyFlow ERP",
      heroDashboardCompanyLocation: "DHAKA, BANGLADESH",
      heroDashboardTitle: "DASHBOARD",
      heroDashboardGreeting: "Good Afternoon, User_Name",
      heroDashboardBadgeText: "TALLYFLOW ENTERPRISE HUB",
      heroDashboardSlogan: "TALLYFLOW ERP | SMART SOLUTION",
      heroDashboardNotice: "SECURE CLOUD ENTERPRISE ENVIRONMENT • ACTIVE SESSION",
      heroDashboardAvatarInitials: "UN",
      enable3dTilt: false,
      heroImage: "https://picsum.photos/seed/erp-hero/1200/800",
      heroBgColor: "#020617",
      showHero: true,
      adaptiveLoaderEnabled: true,
      skeletonLoaderEnabled: true,
      statsClients: "500+",
      statsUptime: "99.9%",
      statsSupport: "24/7",
      statsExperience: "15+",
      statsSectionBg: "#090d16",
      statsTitleColor: "#ffffff",
      statsSubtitleColor: "#64748b",
      showStats: true,
      featuresTitle: "Everything You Need",
      featuresTitleColor: "#ffffff",
      featuresSubtitle: "Powerful tools to help you manage every aspect of your business from a single, unified platform.",
      featuresSubtitleColor: "#94a3b8",
      featuresSectionBg: "#020617",
      featureCardBg: "#0b1329",
      featureCardTitleColor: "#ffffff",
      featureCardDescColor: "#94a3b8",
      showFeatures: true,
      ctaTitle: "Ready to Transform Your Business?",
      ctaTitleColor: "#ffffff",
      ctaSubtitle: "Join hundreds of successful companies already using our ERP system to power their growth.",
      ctaSubtitleColor: "rgba(255,255,255,0.7)",
      ctaSectionBg: "#020617",
      ctaButton: "Get Started Now",
      ctaButtonBg: "#ffffff",
      ctaButtonText: "#020617",
      showCta: true
    }
  },
  {
    id: 'features',
    name: 'Features Page',
    defaultContent: {
      title: "Powerful Features for Modern Business",
      titleColor: "#ffffff",
      subtitle: "Everything you need to streamline operations, boost productivity, and drive growth.",
      subtitleColor: "#94a3b8",
      bgColor: "#020617",
      cardBg: "#0b1329",
      cardTitleColor: "#ffffff",
      cardDescColor: "#94a3b8",
      featuresBadge: "ENTERPRISE GRADE",
      featuresBadgeBg: "#1e293b",
      featuresBadgeColor: "#60a5fa",
      feature1Title: "Financial Management",
      feature1Desc: "Complete control over your finances with real-time reporting, automated bookkeeping, and advanced analytics.",
      feature2Title: "Inventory & Warehouse",
      feature2Desc: "Manage your stock levels across multiple locations, optimize reordering, and track every item in your supply chain.",
      feature3Title: "Production & Manufacturing",
      feature3Desc: "Streamline your manufacturing process from order to delivery with integrated production planning and machine management.",
      feature4Title: "Payroll & HR",
      feature4Desc: "Manage your most valuable asset—your people. Handle payroll, attendance, and employee records in one place.",
      moreTitle: "And Much More",
      moreSubtitle: "Every detail considered for your business success.",
      showMore: true,
      showCategoryFilters: true,
      featuresCtaTitle: "Experience the Full Power of ERP",
      featuresCtaSubtitle: "Start your 14-day free trial today. No credit card required.",
      featuresCtaButton: "Start Free Trial",
      showFeaturesCta: true
    }
  },
  {
    id: 'pricing',
    name: 'Pricing Page',
    defaultContent: {
      title: "Simple, Transparent Pricing",
      titleColor: "#ffffff",
      subtitle: "Choose the plan that's right for your business. Upgrade or downgrade at any time.",
      subtitleColor: "#94a3b8",
      bgColor: "#020617",
      cardBg: "#0b1329",
      cardTitleColor: "#ffffff",
      cardPriceColor: "#ffffff",
      cardDescColor: "#94a3b8",
      popularBadgeText: "MOST POPULAR",
      popularBadgeBg: "#3b82f6",
      popularBadgeColor: "#ffffff",
      freePlanPrice: "Free",
      freePlanPeriod: "forever",
      basicPlanPrice: "৳2,500",
      basicPlanPeriod: "per month",
      standardPlanPrice: "৳5,000",
      standardPlanPeriod: "per month",
      goldPlanPrice: "৳10,000",
      goldPlanPeriod: "per month",
      platinumPlanPrice: "৳20,000",
      platinumPlanPeriod: "per month",
      pricingCtaTitle: "Need a Custom Solution?",
      pricingCtaSubtitle: "Contact our sales team for custom enterprise plans tailored to your specific needs.",
      pricingCtaButton: "Contact Enterprise Sales",
      showFaq: true,
      faqTitle: "Frequently Asked Questions",
      faqTitleColor: "#ffffff",
      faqSubtitle: "Have questions about our pricing? We're here to help.",
      faqSubtitleColor: "#94a3b8"
    }
  },
  {
    id: 'contact',
    name: 'Contact Page',
    defaultContent: {
      title: "Get in Touch with TallyFlow",
      titleColor: "#ffffff",
      subtitle: "Have questions or need assistance? We'd love to hear from you. Send us a message and we'll respond as soon as possible.",
      subtitleColor: "#94a3b8",
      bgColor: "#020617",
      formTitle: "Send us a Message",
      formTitleColor: "#ffffff",
      formSubtitle: "Fill out the form below and our team will get back to you promptly.",
      formSubmitButtonText: "Send Message",
      formSubmitButtonBg: "#3b82f6",
      formSubmitButtonTextColor: "#ffffff",
      emailLabel: "Email Us",
      email1: "support@tallyflow-erp.com",
      email2: "sales@tallyflow-erp.com",
      phoneLabel: "Call Us",
      phone1: "+880 1712 345678",
      phone2: "Mon-Fri, 9am-6pm BST",
      addressLabel: "Visit Our Office",
      addressLine1: "Planners Tower, Level 14",
      addressLine2: "13/A Bir Uttam CR Datta Road",
      addressLine3: "Dhaka - 1205, Bangladesh"
    }
  },
  {
    id: 'about',
    name: 'About Page',
    defaultContent: {
      title: "About Our Platform",
      titleColor: "#ffffff",
      subtitle: "Empowering businesses across Bangladesh with intelligent ERP solutions.",
      subtitleColor: "#94a3b8",
      bgColor: "#020617",
      missionTitle: "Our Mission",
      missionDesc: "We are dedicated to empowering businesses of all sizes with the tools they need to thrive in a digital-first world. Our goal is to simplify complex operations and provide clarity through intelligent data.",
      missionTitleColor: "#ffffff",
      missionDescColor: "#94a3b8",
      missionImage: "https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1200&q=80",
      bannerTitle: "Built for Business",
      bannerTitleColor: "#ffffff",
      bannerSubtitle: "Founded in 2026, serving over 500+ companies worldwide.",
      bannerSubtitleColor: "rgba(255,255,255,0.9)",
      bannerBgColor: "#0f172a",
      leadershipTitle: "Our Leadership Team",
      leadershipTitleColor: "#ffffff",
      showLeadership: true,
      value1Title: "Operational Clarity",
      value1Desc: "We build intuitive interfaces allowing rapid understanding over double entry finances in milliseconds.",
      value2Title: "Enterprise Growth",
      value2Desc: "Supporting scaling ventures across multi-godown networks without performance compromises.",
      value3Title: "Global Alignment",
      value3Desc: "Engineered for international statutory regulations with support for multi-currency transactions.",
      value4Title: "Uncompromised Trust",
      value4Desc: "Rigid compliance rules with role-based permissions preventing leakages and tracking actions.",
      leader1Name: "John Doe",
      leader1Role: "Chief Executive Officer",
      leader1Img: "https://api.dicebear.com/7.x/micah/svg?seed=John&backgroundType=gradientLinear&backgroundRotation=140",
      leader2Name: "Jane Smith",
      leader2Role: "Chief Technology Officer",
      leader2Img: "https://api.dicebear.com/7.x/micah/svg?seed=Jane&backgroundType=gradientLinear&backgroundRotation=140",
      leader3Name: "Mike Johnson",
      leader3Role: "VP Product",
      leader3Img: "https://api.dicebear.com/7.x/micah/svg?seed=Mike&backgroundType=gradientLinear&backgroundRotation=140"
    }
  }
];

export const SiteContentEditor: React.FC<{ showNotification?: (msg: string, type?: 'success' | 'error') => void }> = ({ showNotification: propShowNotification }) => {
  const notificationContext = useNotification();
  const showNotification = propShowNotification || notificationContext?.showNotification || ((msg: string) => console.log(msg));
  const [selectedPage, setSelectedPage] = useState<PageContent>(PAGES[1]); // Default to login
  const [content, setContent] = useState<any>({});
  const [initialSnapshot, setInitialSnapshot] = useState<any>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewTemplate, setPreviewTemplate] = useState<AuthTemplate | null>(null);

  const isDirty = React.useMemo(
    () => JSON.stringify(content) !== JSON.stringify(initialSnapshot),
    [content, initialSnapshot]
  );

  useEffect(() => {
    fetchContent(false);
  }, [selectedPage]);

  const fetchContent = async (forceRefresh = false) => {
    setLoading(true);
    try {
      let resolvedFromFreshLocal = false;
      // 1. Check 5-minute localStorage SWR cache first to avoid unnecessary Firestore reads
      if (!forceRefresh) {
        try {
          const persisted = localStorage.getItem(`swr_site_content_${selectedPage.id}`);
          if (persisted) {
            const parsed = JSON.parse(persisted);
            const initial = parsed?.content || parsed?.content_en;
            if (initial) {
              const merged = { ...selectedPage.defaultContent, ...initial };
              setContent(merged);
              setInitialSnapshot(merged);
              const ageMs = Date.now() - Number(parsed.timestamp || 0);
              if (ageMs >= 0 && ageMs < 300000) {
                resolvedFromFreshLocal = true;
              }
            }
          }
        } catch (e) {}
      }

      if (resolvedFromFreshLocal) {
        return;
      }

      // 2. Fetch authoritative version from Firestore (using 5m in-memory cache unless forceRefresh)
      const saved = await erpService.getSiteContent(selectedPage.id, forceRefresh);
      if (saved) {
        const merged = { ...selectedPage.defaultContent, ...saved };
        setContent(merged);
        setInitialSnapshot(merged);
        updateSiteContentMemoryCache(selectedPage.id, saved);
      } else {
        setContent(selectedPage.defaultContent);
        setInitialSnapshot(selectedPage.defaultContent);
      }
    } catch (error) {
      console.error('Error fetching site content:', error);
      showNotification('Failed to load content', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!isDirty) {
      showNotification('No changes detected for this page.');
      return;
    }
    setSaving(true);
    try {
      // 1. Save authoritative page content to Firestore
      await erpService.updateSiteContent(selectedPage.id, content);
      
      // 2. Immediately update in-memory and local caches for zero-delay UI update
      updateSiteContentMemoryCache(selectedPage.id, content);
      setInitialSnapshot(content);

      // 3. Only sync auth template to global & sibling auth page if template actually changed
      if (content.template && content.template !== initialSnapshot?.template) {
        if (selectedPage.id === 'login') {
          const existingReg = (await erpService.getSiteContent('register')) || {};
          const updatedReg = { ...existingReg, template: content.template };
          await erpService.updateSiteContent('register', updatedReg);
          updateSiteContentMemoryCache('register', updatedReg);

          const existingGlobal = (await erpService.getSiteContent('global')) || {};
          const updatedGlobal = { ...existingGlobal, authTemplate: content.template };
          await erpService.updateSiteContent('global', updatedGlobal);
          updateSiteContentMemoryCache('global', updatedGlobal);
        } else if (selectedPage.id === 'register') {
          const existingLogin = (await erpService.getSiteContent('login')) || {};
          const updatedLogin = { ...existingLogin, template: content.template };
          await erpService.updateSiteContent('login', updatedLogin);
          updateSiteContentMemoryCache('login', updatedLogin);

          const existingGlobal = (await erpService.getSiteContent('global')) || {};
          const updatedGlobal = { ...existingGlobal, authTemplate: content.template };
          await erpService.updateSiteContent('global', updatedGlobal);
          updateSiteContentMemoryCache('global', updatedGlobal);
        }
      }

      showNotification('Content and text/image changes saved successfully!');
    } catch (error) {
      console.error('Error saving site content:', error);
      showNotification('Failed to save content', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    if (confirm('Are you sure you want to reset to default content?')) {
      setContent(selectedPage.defaultContent);
    }
  };

  const updateField = (key: string, value: any) => {
    setContent((prev: any) => ({ ...prev, [key]: value }));
  };

  const getImageSizeGuide = (fieldKey: string) => {
    const k = fieldKey.toLowerCase();
    if (k.includes('clientlogos')) {
      return {
        badge: 'Full-Width: 400×60px to 800×120px | Logos: 140×40px',
        desc: 'Left-to-right full width banner: 400×60px to 800×120px (transparent SVG/PNG). For separate logos: enter comma-separated URLs (140×40px each).'
      };
    }
    if (k.includes('brandlogo') || (k.includes('logo') && !k.includes('logos'))) {
      return {
        badge: '160×40px or 200×60px',
        desc: 'SVG or transparent PNG recommended.'
      };
    }
    if (k.includes('avatar')) {
      return {
        badge: '160×160px (1:1)',
        desc: 'Square 1:1 ratio image, face centered.'
      };
    }
    if (k.includes('image') || k.includes('backdrop') || k.includes('login') || k.includes('reset')) {
      return {
        badge: '1200×1600px (3:4) or 1920×1080px (16:9)',
        desc: 'High resolution vertical or wide photograph for auth art banner.'
      };
    }
    return null;
  };

  const isAuthPage = selectedPage.id === 'login' || selectedPage.id === 'register';

  const renderInput = (key: string) => {
    if (key === 'template' || key === 'authTemplate') return null;

    const label = key
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, (str) => str.toUpperCase());
    
    const value = content[key];
    const isBoolean = typeof selectedPage.defaultContent[key] === 'boolean';
    const isColor = key.toLowerCase().includes('color');
    const isClientLogos = key === 'clientLogosText';
    const isImage = !isClientLogos && (key.toLowerCase().includes('image') || key.toLowerCase().includes('logo') || key.toLowerCase().includes('avatar'));
    const isLongText = isClientLogos || (typeof value === 'string' && (value.length > 80 || key.toLowerCase().includes('subtitle') || key.toLowerCase().includes('quote') || key.toLowerCase().includes('desc') || key.toLowerCase().includes('address')));
    const sizeGuide = isClientLogos || isImage ? getImageSizeGuide(key) : null;

    if (isBoolean) {
      return (
        <div key={key} className="flex items-center justify-between p-3 bg-muted/20 border border-border rounded-xl">
          <div className="flex items-center gap-2">
            {value ? <Eye className="w-4 h-4 text-primary" /> : <EyeOff className="w-4 h-4 text-muted-foreground" />}
            <label className="text-xs font-semibold text-foreground/95">{label}</label>
          </div>
          <button
            type="button"
            onClick={() => updateField(key, !value)}
            className={cn(
              "w-10 h-5.5 rounded-full transition-all relative shrink-0 cursor-pointer",
              value ? "bg-primary" : "bg-muted"
            )}
          >
            <div className={cn(
              "absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all",
              value ? "left-5.5" : "left-0.5"
            )} />
          </button>
        </div>
      );
    }

    if (isClientLogos) {
      const parsedLogos = (value || '')
        .split(/[\n,;]+/)
        .map((i: string) => i.trim())
        .filter(Boolean);

      return (
        <div key={key} className="space-y-2 md:col-span-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <div className="flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-blue-500" />
              <label className="text-[11px] font-bold tracking-wide text-foreground/80">
                {label} (Image URLs or Brand Names)
              </label>
            </div>
            {sizeGuide && (
              <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                📏 Guide: {sizeGuide.badge}
              </span>
            )}
          </div>

          <div className="flex items-start gap-1.5 p-2 rounded-lg bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-900/40 text-[11px] text-blue-700 dark:text-blue-300">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
            <p className="leading-tight">
              <strong>বাম থেকে ডানে সম্পূর্ণ প্রস্থ (Left-to-Right Full Width):</strong> একটি ব্যানারের লিঙ্ক দিলে তা কার্ডের পুরো প্রস্থ জুড়ে বড় ও পরিপাটি দেখাবে (প্রস্তাবিত: <strong>400×60px</strong> থেকে <strong>800×120px</strong>, ট্রান্সপারেন্ট SVG/PNG)। আলাদা আলাদা লোগোর জন্য কমা (`,`) দিয়ে একাধিক লিঙ্ক দিন।
            </p>
          </div>

          <textarea
            value={value || ''}
            onChange={(e) => updateField(key, e.target.value)}
            className="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-primary outline-none transition-all min-h-[70px] resize-y"
            placeholder="Enter comma-separated logo image URLs or names (e.g., https://example.com/logo-banner.svg, or https://example.com/logo1.svg, https://example.com/logo2.png)"
          />

          {parsedLogos.length > 0 && (
            <div className="p-3 rounded-lg bg-muted/30 border border-border/70 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Client Logos Preview ({parsedLogos.length})
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {parsedLogos.map((item: string, idx: number) => {
                  const isUrl = 
                    item.startsWith('http://') || 
                    item.startsWith('https://') || 
                    item.startsWith('data:image/') || 
                    item.startsWith('/') ||
                    /\.(png|jpg|jpeg|svg|webp|gif|ico|avif)($|\?)/i.test(item);

                  if (isUrl) {
                    return (
                      <div key={idx} className="p-1.5 bg-white dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800 flex items-center justify-center min-w-[68px] h-10 max-w-[140px] shadow-sm overflow-hidden">
                        <ResilientImage
                          src={item}
                          alt={`Logo ${idx + 1}`}
                          className="max-h-8 max-w-full object-contain"
                          fallbackClassName="w-full h-full border-0 rounded-none"
                          compact
                        />
                      </div>
                    );
                  }

                  return (
                    <span key={idx} className="px-2 py-1 bg-muted rounded text-[11px] font-bold text-foreground border border-border">
                      {item}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      );
    }

    return (
      <div key={key} className={cn("space-y-1.5", isLongText && "md:col-span-2")}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {isColor ? <Palette className="w-3.5 h-3.5 text-primary/70" /> : 
             isImage ? <ImageIcon className="w-3.5 h-3.5 text-blue-500" /> :
             <Type className="w-3.5 h-3.5 text-slate-500" />}
            <label className="text-[11px] font-bold tracking-wide text-foreground/80">
              {label}
            </label>
          </div>
          {sizeGuide ? (
            <span className="text-[10px] font-medium text-blue-600 dark:text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
              📏 {sizeGuide.badge}
            </span>
          ) : isImage && value ? (
            <span className="text-[10px] text-muted-foreground font-mono truncate max-w-[150px]">
              Active URL
            </span>
          ) : null}
        </div>

        {isColor ? (
          <div className="flex gap-2 items-center">
            <input
              type="color"
              value={value || '#000000'}
              onChange={(e) => updateField(key, e.target.value)}
              className="w-10 h-10 rounded-lg cursor-pointer bg-background border border-border p-1 shrink-0 shadow-sm"
            />
            <input
              type="text"
              value={value || ''}
              onChange={(e) => updateField(key, e.target.value)}
              className="flex-1 bg-background border border-border rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-primary outline-none transition-all font-mono"
              placeholder="#000000"
            />
          </div>
        ) : isImage ? (
          <div className="space-y-2">
            <div className="flex gap-2 items-center">
              <input
                type="text"
                value={value || ''}
                onChange={(e) => updateField(key, e.target.value)}
                className="flex-1 bg-background border border-border rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-primary outline-none transition-all"
                placeholder={`https://... (Enter image/logo/avatar URL)`}
              />
            </div>
            {value && (
              <div className="flex items-center gap-3 p-2 rounded-lg bg-muted/30 border border-border/70">
                <div className="w-16 h-12 rounded-md overflow-hidden border border-border bg-white dark:bg-slate-900 shrink-0">
                  <ResilientImage
                    src={value}
                    alt="Preview"
                    className="w-full h-full object-cover"
                    fallbackClassName="w-full h-full border-0 rounded-none"
                    compact
                  />
                </div>
                <div className="text-[11px] text-muted-foreground truncate">
                  Image Preview
                </div>
              </div>
            )}
          </div>
        ) : isLongText ? (
          <textarea
            value={value || ''}
            onChange={(e) => updateField(key, e.target.value)}
            className="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-primary outline-none transition-all min-h-[76px] resize-y"
            placeholder={`Enter ${label.toLowerCase()}...`}
          />
        ) : (
          <input
            type="text"
            value={value || ''}
            onChange={(e) => updateField(key, e.target.value)}
            className="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-primary outline-none transition-all"
            placeholder={`Enter ${label.toLowerCase()}...`}
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row gap-6">
        {/* Sidebar - Page Selection */}
        <div className="w-full md:w-64 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-4 px-2">Pages & Layouts</h3>
          {PAGES.map((page) => (
            <button
              key={page.id}
              onClick={() => setSelectedPage(page)}
              className={cn(
                "w-full text-left px-4 py-3 rounded-xl text-sm font-medium transition-all flex items-center justify-between cursor-pointer",
                selectedPage.id === page.id
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "hover:bg-muted text-muted-foreground hover:text-foreground"
              )}
            >
              <div className="flex items-center gap-3">
                {page.id === 'global' ? <SettingsIcon className="w-4 h-4" /> : 
                 page.id === 'login' || page.id === 'register' ? <Lock className="w-4 h-4" /> :
                 <Layout className="w-4 h-4" />}
                <span>{page.name}</span>
              </div>
              {(page.id === 'login' || page.id === 'register') && (
                <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300">
                  UI/UX
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Main Editor Area */}
        <div className="flex-1 bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="p-6 border-b border-border flex items-center justify-between bg-muted/30">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2">
                <span>{selectedPage.name} Content Editor</span>
                {isAuthPage && (
                  <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-bold border border-primary/20">
                    Live UI/UX Switcher
                  </span>
                )}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Customize every text, image, quote, author avatar, button text, and design template.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => fetchContent(true)}
                disabled={loading}
                className="px-3 py-2 text-muted-foreground hover:text-foreground border border-border hover:bg-foreground/5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                title="Refresh Page Content from Firestore"
              >
                <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
                Refresh
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="p-2 text-muted-foreground hover:text-foreground hover:bg-foreground/5 rounded-lg transition-colors cursor-pointer"
                title="Reset to Default"
              >
                <Sliders className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !isDirty}
                className="px-6 py-2 bg-primary text-primary-foreground rounded-xl text-sm font-bold flex items-center gap-2 hover:opacity-90 transition-opacity disabled:opacity-50 shadow-sm cursor-pointer"
              >
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Changes
              </button>
            </div>
          </div>

          <div className="p-8 space-y-8 max-h-[700px] overflow-y-auto no-scrollbar">
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <RefreshCw className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : (
              <>
                {/* Dedicated Template Selector for Login / Register */}
                {isAuthPage && (
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-50/50 via-indigo-50/30 to-slate-50/50 dark:from-slate-900/90 dark:via-indigo-950/30 dark:to-slate-900/90 border border-blue-200/70 dark:border-blue-900/50 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-primary" />
                          <h3 className="text-sm font-bold text-foreground">Select Login & Sign-Up UI/UX Design</h3>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Choose from the available login and register page layouts. Changes will instantly apply across all users.
                        </p>
                      </div>
                      <span className="text-xs font-mono font-bold text-primary px-2.5 py-1 rounded-lg bg-primary/10 border border-primary/20 shrink-0 self-start sm:self-auto">
                        Active: {content.template || 'softr'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {AUTH_TEMPLATE_OPTIONS.map((tmpl) => {
                        const isSelected = (content.template || 'softr') === tmpl.id;
                        return (
                          <div
                            key={tmpl.id}
                            onClick={() => updateField('template', tmpl.id)}
                            className={cn(
                              "relative group p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between text-left",
                              isSelected 
                                ? "bg-card border-primary shadow-md ring-2 ring-primary/20" 
                                : "bg-card/70 hover:bg-card border-border hover:border-primary/50"
                            )}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-2">
                                <span className={cn(
                                  "text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border",
                                  tmpl.badge === 'Studio Layout' ? "bg-blue-500/10 border-blue-500/30 text-blue-600 dark:text-blue-400 font-extrabold" :
                                  tmpl.badge === 'Clean Minimal' ? "bg-indigo-500/10 border-indigo-500/30 text-indigo-600 dark:text-indigo-400" :
                                  "bg-muted border-border text-muted-foreground"
                                )}>
                                  {tmpl.badge}
                                </span>

                                {isSelected && (
                                  <div className="flex items-center gap-1 text-primary text-xs font-bold">
                                    <CheckCircle2 className="w-4 h-4 fill-primary text-white" />
                                    <span>Active</span>
                                  </div>
                                )}
                              </div>

                              <h4 className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">
                                {tmpl.name}
                              </h4>
                              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed line-clamp-2">
                                {tmpl.description}
                              </p>
                            </div>

                            <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPreviewTemplate(tmpl.id);
                                }}
                                className="text-xs text-primary font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Preview Live</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateField('template', tmpl.id);
                                }}
                                className={cn(
                                  "px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                                  isSelected 
                                    ? "bg-primary text-primary-foreground" 
                                    : "bg-muted text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {isSelected ? 'Selected' : 'Use Design'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Content fields */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground px-1 flex items-center gap-2">
                      <Sliders className="w-3.5 h-3.5 text-primary" />
                      Text, Images, Logos & Overrides
                    </h3>
                    <span className="text-[11px] text-muted-foreground">
                      {Object.keys(selectedPage.defaultContent).length} customizable items
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                    {Object.keys(selectedPage.defaultContent).map((key) => renderInput(key))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Live Preview Tip */}
      <div className="p-4 bg-primary/5 border border-primary/20 rounded-xl flex items-start gap-4">
        <div className="p-2 bg-primary/10 rounded-lg">
          <MousePointer2 className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h4 className="text-sm font-bold text-primary mb-1">Founder UI/UX Customization</h4>
          <p className="text-xs text-muted-foreground leading-relaxed">
            All text, headers, images, testimonials, and layout choices configured here update in real-time across both <strong>/login</strong>, <strong>/register</strong>, and <strong>Forgot Password</strong> pages for all users.
          </p>
        </div>
      </div>

      {/* Live Preview Modal */}
      {previewTemplate && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-background w-full max-w-5xl h-[85vh] rounded-2xl overflow-hidden shadow-2xl flex flex-col border border-border">
            {/* Modal Top Bar */}
            <div className="p-4 bg-card border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-bold text-sm">Design Preview:</span>
                <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold border border-primary/20">
                  {AUTH_TEMPLATE_OPTIONS.find(t => t.id === previewTemplate)?.name}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    updateField('template', previewTemplate);
                    setPreviewTemplate(null);
                    showNotification(`Applied ${previewTemplate} template! Click Save Changes to store.`);
                  }}
                  className="px-4 py-1.5 bg-primary text-primary-foreground rounded-lg text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Apply This Design
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Content - Live interactive preview */}
            <div className="flex-1 overflow-y-auto bg-slate-100 dark:bg-slate-950">
              {selectedPage.id === 'register' ? (
                <Register onToggle={() => {}} overrideTemplate={previewTemplate} />
              ) : (
                <Login onToggle={() => {}} overrideTemplate={previewTemplate} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
