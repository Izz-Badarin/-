import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpLeft,
  Award,
  BadgeCheck,
  BatteryCharging,
  Bot,
  Building2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Compass,
  Cpu,
  Edit3,
  Factory,
  FolderKanban,
  Headphones,
  HeartHandshake,
  HelpCircle,
  Layers,
  Leaf,
  Lock,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  Moon,
  Package,
  Phone,
  Quote,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sprout,
  Sun,
  Target,
  Wind,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import heroSolarImg from '../assets/images/hero_solar_farm_aerial_1796117501127.jpg';
import hybridStorageImg from '../assets/images/rawafid_hybrid_storage_1795963600759.jpg';
import windCommercialImg from '../assets/images/rawafid_wind_commercial_1795963600837.jpg';
import sysResidentialImg from '../assets/images/solar_system_residential_1795966109946.jpg';
import sysCommercialImg from '../assets/images/solar_system_commercial_1795966109763.jpg';
import sysAgriculturalImg from '../assets/images/solar_system_agricultural_1795966109492.jpg';
import projVillaImg from '../assets/images/project_villa_hebron_1795966109694.jpg';
import projIndustrialImg from '../assets/images/project_industrial_plant_1795966110429.jpg';
import { COMPANY_INFO } from '../mockData';
import { useAuth } from '../contexts/AuthContext';
import { AuthErrorAlert } from './AuthErrorAlert';
import {
  DEFAULT_PUBLIC_CERTIFICATIONS,
  DEFAULT_PUBLIC_FAQS,
  DEFAULT_PUBLIC_OFFICES,
  DEFAULT_PUBLIC_SITE_CONFIG,
  DEFAULT_PUBLIC_STATS,
  DEFAULT_PUBLIC_TESTIMONIALS,
  DEFAULT_PUBLIC_VALUES,
  getDefaultPublicShowcaseSnapshot,
  sanitizePublicSiteConfig,
  submitPublicInquiry,
  subscribePublicShowcase,
} from '../services/publicCatalogSync';
import {
  PublicProductItem,
  PublicProjectShowcaseItem,
  PublicShowcaseSnapshot,
  PublicSolarSystemItem,
} from '../types';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { RawafidLogo } from './RawafidLogo';
import type { EnergyConsultantResponse } from '../utils/solarKnowledgeEngine';
import { PublicCatalogSection } from './public/PublicCatalogSection';
import { PublicInquiryDrawer, PublicInquiryItem } from './public/PublicInquiryDrawer';
import {
  DEFAULT_SMART_CALC_STATE,
  parseSmartCalcFromUrl,
  SmartCalculatorState,
  SmartCenterPanelTab,
  SmartEnergyCenter,
  SmartEnergyWorkspace,
} from './public/SmartEnergyCenter';
import { loadLocalEnergySettings } from '../services/energySettingsService';

export type PublicSectionId =
  | 'home'
  | 'services'
  | 'systems'
  | 'products'
  | 'projects'
  | 'calculator'
  | 'contact';

const HEADER_NAV_LINKS: Array<{ id: PublicSectionId; label: string }> = [
  { id: 'home', label: 'الرئيسية' },
  { id: 'services', label: 'الخدمات' },
  { id: 'systems', label: 'المنظومات' },
  { id: 'products', label: 'المنتجات' },
  { id: 'projects', label: 'المشاريع' },
  { id: 'contact', label: 'تواصل معنا' },
];

const ALL_SECTION_IDS: PublicSectionId[] = [
  'home',
  'services',
  'systems',
  'products',
  'projects',
  'calculator',
  'contact',
];

const PROJECT_STATUS_LABELS: Record<PublicProjectShowcaseItem['status'], string> = {
  survey: 'معاينة ودراسة هندسية',
  quotation: 'اعتماد التصميم الهندسي',
  active: 'قيد التنفيذ الميداني',
  installed: 'منفّذ ومشغّل بالكامل',
  warranty: 'تحت الكفالة والمتابعة',
};

const SERVICE_CAPABILITIES = [
  {
    index: '01',
    icon: Sun,
    title: 'أنظمة الطاقة الشمسية للمنازل',
    desc: 'تصميم وتركيب أنظمة هجينة ومتصلة بالشبكة بتغطية كاملة للأحمال اليومية.',
  },
  {
    index: '02',
    icon: BatteryCharging,
    title: 'حلول تخزين الليثيوم الذكية',
    desc: 'بطاريات LiFePO4 بعمر يتجاوز 6000 دورة شحن لضمان استمرارية الكهرباء.',
  },
  {
    index: '03',
    icon: Factory,
    title: 'المحطات التجارية والصناعية',
    desc: 'حلول ثلاثية الطور عالية الكفاءة لتقليص التكلفة التشغيلية للمصانع والمنشآت.',
  },
  {
    index: '04',
    icon: Sprout,
    title: 'القطاع الزراعي وضخ الآبار',
    desc: 'عواكس ضخ VFD وتشغيل مستقر للمزارع والمناطق المفتوحة بدون انقطاع.',
  },
  {
    index: '05',
    icon: Cpu,
    title: 'الاستشارات والقياس الهندسي',
    desc: 'حساب دقيق لاستهلاك الموقع ومحاكاة الإنتاجية قبل التنفيذ الميداني.',
  },
  {
    index: '06',
    icon: Wrench,
    title: 'الصيانة الدورية والضمان الموثق',
    desc: 'متابعة ميدانية، فحص دوري، وكفالات مصنعية رسمية ممتدة حتى 25 سنة.',
  },
];

const VALUE_ICONS = [Award, ShieldCheck, CheckCircle2, Sparkles, Leaf, Headphones];

const PUBLIC_THEME_STORAGE_KEY = 'rawafid_public_theme';

function resolveInitialPublicTheme(): 'dark' | 'light' {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(PUBLIC_THEME_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function resolveInitialSectionFromHash(): PublicSectionId {
  if (typeof window === 'undefined') return 'home';
  const raw = window.location.hash.replace('#', '').trim() as PublicSectionId;
  return ALL_SECTION_IDS.includes(raw) ? raw : 'home';
}

function getSystemFallbackImage(targetAudience: PublicSolarSystemItem['targetAudience']): string {
  if (targetAudience === 'تجاري') return sysCommercialImg;
  if (targetAudience === 'زراعي') return sysAgriculturalImg;
  return sysResidentialImg;
}

function getProjectFallbackImage(projectName: string, idx: number): string {
  const lower = projectName.toLowerCase();
  if (
    lower.includes('زراع') ||
    lower.includes('بئر') ||
    lower.includes('مزرع') ||
    lower.includes('ضخ') ||
    lower.includes('agri')
  ) {
    return sysAgriculturalImg;
  }
  if (
    lower.includes('مصنع') ||
    lower.includes('تجار') ||
    lower.includes('شركة') ||
    lower.includes('مول') ||
    lower.includes('ثلاج') ||
    lower.includes('30kw') ||
    lower.includes('50kw')
  ) {
    return projIndustrialImg;
  }
  if (idx % 3 === 1) return projIndustrialImg;
  if (idx % 3 === 2) return sysAgriculturalImg;
  return projVillaImg;
}

// Smooth numeric counter for animated stats band
const AnimatedStatValue: React.FC<{ rawValue: string }> = ({ rawValue }) => {
  const match = /^([^0-9]*)(\d+(?:\.\d+)?)(.*)$/.exec(String(rawValue || '').trim());
  const containerRef = useRef<HTMLSpanElement>(null);
  const [displayText, setDisplayText] = useState(rawValue);
  const animatedOnceRef = useRef(false);

  useEffect(() => {
    setDisplayText(rawValue);
    animatedOnceRef.current = false;
  }, [rawValue]);

  useEffect(() => {
    if (!match) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const prefix = match[1];
    const targetNum = Number(match[2]);
    const suffix = match[3];
    const decimals = match[2].includes('.') ? match[2].split('.')[1].length : 0;

    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting || animatedOnceRef.current) return;
        animatedOnceRef.current = true;
        const duration = 900;
        const start = performance.now();

        const step = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - t, 3);
          const current = (targetNum * eased).toFixed(decimals);
          setDisplayText(`${prefix}${current}${suffix}`);
          if (t < 1) {
            requestAnimationFrame(step);
          } else {
            setDisplayText(rawValue);
          }
        };
        requestAnimationFrame(step);
      },
      { threshold: 0.25 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [rawValue, match]);

  return (
    <span ref={containerRef} className="font-mono tabular-nums">
      {displayText}
    </span>
  );
};

interface PublicShowcaseLandingProps {
  previewMode?: boolean;
  previewSnapshot?: PublicShowcaseSnapshot;
  initialSection?: PublicSectionId;
  onExitPreview?: () => void;
  onEditSection?: (section: PublicSectionId) => void;
  onEnterAdminPortal?: () => void;
}

export const PublicShowcaseLanding: React.FC<PublicShowcaseLandingProps> = ({
  previewMode = false,
  previewSnapshot,
  initialSection,
  onExitPreview,
  onEditSection,
  onEnterAdminPortal,
}) => {
  const {
    profile,
    isAuthenticated,
    isAuthorizedTeamMember,
    isSigningIn,
    authError,
    signInWithGoogle,
    logout,
    clearAuthError,
  } = useAuth();

  const [publicTheme, setPublicTheme] = useState<'dark' | 'light'>(resolveInitialPublicTheme);
  const [fetchedSnapshot, setFetchedSnapshot] = useState<PublicShowcaseSnapshot>(() =>
    getDefaultPublicShowcaseSnapshot()
  );
  const [activeSection, setActiveSection] = useState<PublicSectionId>(
    () => initialSection || resolveInitialSectionFromHash()
  );
  const [loginModalOpen, setLoginModalOpen] = useState(
    Boolean(!previewMode && authError)
  );
  const [audienceFilter, setAudienceFilter] = useState<'all' | 'سكني' | 'تجاري' | 'زراعي'>('all');

  const [inquiryItems, setInquiryItems] = useState<PublicInquiryItem[]>([]);
  const [inquiryDrawerOpen, setInquiryDrawerOpen] = useState(false);

  // Unified Smart Energy Center state (public site only)
  const [smartCenterOpen, setSmartCenterOpen] = useState(false);
  const [smartCenterTab, setSmartCenterTab] = useState<SmartCenterPanelTab>('calculator');
  const [smartCalcState, setSmartCalcState] = useState<SmartCalculatorState>(() => {
    const parsed = parseSmartCalcFromUrl();
    return parsed.hasSharedParams
      ? { ...DEFAULT_SMART_CALC_STATE, ...parsed.state }
      : DEFAULT_SMART_CALC_STATE;
  });
  const [smartConsultationResult, setSmartConsultationResult] =
    useState<EnergyConsultantResponse | null>(null);
  const [smartQuestionText, setSmartQuestionText] = useState('');

  useEffect(() => {
    const parsed = parseSmartCalcFromUrl();
    if (!parsed.hasSharedParams) return;
    setActiveSection('home');
    window.setTimeout(() => {
      document.getElementById('ai-energy-consultant')?.scrollIntoView({ behavior: 'smooth' });
    }, 180);
  }, []);

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [heroSlideIdx, setHeroSlideIdx] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [storageImgFailed, setStorageImgFailed] = useState(false);
  const [windImgFailed, setWindImgFailed] = useState(false);
  const [openFaqId, setOpenFaqId] = useState<string | null>('faq-1');
  const [quickBillIls, setQuickBillIls] = useState<number>(850);
  const [activeSectorTab, setActiveSectorTab] = useState<'residential' | 'commercial' | 'agricultural'>('residential');

  // Contact / Site Visit Form State
  const [visitName, setVisitName] = useState('');
  const [visitCompany, setVisitCompany] = useState('');
  const [visitPhone, setVisitPhone] = useState('');
  const [visitNotes, setVisitNotes] = useState('');
  const [visitSubmitting, setVisitSubmitting] = useState(false);
  const [visitFeedback, setVisitFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Sync Tailwind .dark class & CSS data-theme
  useEffect(() => {
    try {
      window.localStorage.setItem(PUBLIC_THEME_STORAGE_KEY, publicTheme);
    } catch {
      // Ignore storage error
    }
    const rootEl = document.documentElement;
    const prevHadDark = rootEl.classList.contains('dark');
    const prevDataTheme = rootEl.getAttribute('data-theme');
    rootEl.classList.toggle('dark', publicTheme === 'dark');
    rootEl.setAttribute('data-theme', publicTheme === 'dark' ? 'rawafid' : 'light');
    return () => {
      rootEl.classList.toggle('dark', prevHadDark);
      if (prevDataTheme) rootEl.setAttribute('data-theme', prevDataTheme);
      else rootEl.setAttribute('data-theme', 'light');
    };
  }, [publicTheme]);

  useEffect(() => {
    if (previewMode && previewSnapshot) return;
    const unsub = subscribePublicShowcase((nextSnapshot) => {
      setFetchedSnapshot(nextSnapshot);
    });
    return () => unsub();
  }, [previewMode, previewSnapshot]);

  const snapshot = previewMode && previewSnapshot ? previewSnapshot : fetchedSnapshot;
  const company = snapshot.company;
  const siteConfig = useMemo(
    () => sanitizePublicSiteConfig(snapshot.siteConfig || DEFAULT_PUBLIC_SITE_CONFIG, true, false),
    [snapshot.siteConfig]
  );

  const heroSlides = useMemo(() => {
    const configured = (siteConfig.heroSlides || []).filter(
      (sl) => Boolean(sl.title?.trim() || sl.imageUrl?.trim())
    );
    if (configured.length > 0) return configured;
    return [
      {
        id: 'default-hero',
        badge:
          siteConfig.heroEyebrow ||
          `${company.locationAr || 'الخليل - فلسطين'} · ${company.agentsAr || COMPANY_INFO.agentsAr}`,
        title: siteConfig.heroTitle || DEFAULT_PUBLIC_SITE_CONFIG.heroTitle || '',
        subtitle: siteConfig.heroSubtitle || DEFAULT_PUBLIC_SITE_CONFIG.heroSubtitle || '',
        caption: siteConfig.heroImageCaption || DEFAULT_PUBLIC_SITE_CONFIG.heroImageCaption || '',
        imageUrl: siteConfig.heroImageUrl || '',
        ctaLabel: siteConfig.heroPrimaryCta || 'اطلب معاينة وعرض سعر',
        targetSection: 'contact',
      },
    ];
  }, [
    siteConfig.heroSlides,
    siteConfig.heroEyebrow,
    siteConfig.heroTitle,
    siteConfig.heroSubtitle,
    siteConfig.heroImageCaption,
    siteConfig.heroImageUrl,
    siteConfig.heroPrimaryCta,
    company.locationAr,
    company.agentsAr,
  ]);

  const activeSlide = heroSlides[heroSlideIdx % Math.max(1, heroSlides.length)] || heroSlides[0];

  useEffect(() => {
    setHeroImgFailed(false);
  }, [siteConfig.heroImageUrl, activeSlide?.imageUrl, heroSlideIdx]);

  useEffect(() => {
    if (heroSlideIdx >= heroSlides.length) {
      setHeroSlideIdx(0);
    }
  }, [heroSlideIdx, heroSlides.length]);

  useEffect(() => {
    if (heroSlides.length <= 1 || heroPaused || activeSection !== 'home') return;
    const timer = window.setInterval(() => {
      setHeroSlideIdx((curr) => (curr + 1) % heroSlides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [heroSlides.length, heroPaused, activeSection]);

  useEffect(() => {
    setStorageImgFailed(false);
    setWindImgFailed(false);
  }, [siteConfig.servicesCards]);

  useEffect(() => {
    if (previewMode) return;
    const companyName = company.companyNameAr || COMPANY_INFO.nameAr;
    document.title = `${companyName} — حلول الطاقة المتجددة والتخزين الذكي`;

    const canonicalHref = window.location.origin + window.location.pathname;
    let canonicalEl = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.rel = 'canonical';
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.href = canonicalHref;
  }, [company.companyNameAr, previewMode]);

  const switchSection = (sec: PublicSectionId) => {
    setActiveSection(sec);
    if (!previewMode && typeof window !== 'undefined') {
      const nextHash = sec === 'home' ? '' : `#${sec}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}${nextHash}`
        );
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const officesList =
    siteConfig.offices && siteConfig.offices.length > 0
      ? siteConfig.offices
      : DEFAULT_PUBLIC_OFFICES;
  const primaryPhone =
    siteConfig.whatsappNumber?.trim() ||
    officesList.find((o) => o.phone?.includes('0599973304'))?.phone ||
    officesList[0]?.phone ||
    company.managers?.[0]?.phone ||
    '0599973304';

  const openWhatsAppInquiry = (messageBody: string, targetPhone?: string) => {
    const href = buildWhatsAppUrl(targetPhone || primaryPhone, messageBody);
    const link = document.createElement('a');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const visibleProducts = useMemo(() => {
    const hidden = new Set(siteConfig.hiddenProductIds || []);
    return snapshot.products.filter((p) => !hidden.has(p.id));
  }, [snapshot.products, siteConfig.hiddenProductIds]);

  const visibleSystems = useMemo(() => {
    const hidden = new Set(siteConfig.hiddenSystemIds || []);
    const deleted = new Set(siteConfig.deletedSystemIds || []);
    return snapshot.solarSystems.filter((s) => !hidden.has(s.id) && !deleted.has(s.id));
  }, [snapshot.solarSystems, siteConfig.hiddenSystemIds, siteConfig.deletedSystemIds]);

  const visibleProjects = useMemo(() => {
    const hidden = new Set(siteConfig.hiddenProjectIds || []);
    return snapshot.projects.filter((pr) => !hidden.has(pr.id));
  }, [snapshot.projects, siteConfig.hiddenProjectIds]);

  const filteredSystems = useMemo(() => {
    if (audienceFilter === 'all') return visibleSystems;
    return visibleSystems.filter((s) => s.targetAudience === audienceFilter);
  }, [visibleSystems, audienceFilter]);

  const availableProductsCount = useMemo(
    () =>
      visibleProducts.filter(
        (p) => p.stockStatus !== 'on_order' && p.stockStatus !== 'out_of_stock'
      ).length,
    [visibleProducts]
  );

  const addProductToInquiry = (product: PublicProductItem) => {
    setInquiryItems((prev) => {
      const existing = prev.find((i) => i.id === product.id);
      if (existing) {
        return prev.map((i) => (i.id === product.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [
        ...prev,
        {
          id: product.id,
          title: product.name,
          subtitle: product.brand ? `${product.brand} ${product.model || ''}`.trim() : product.model,
          qty: 1,
        },
      ];
    });
  };

  const addSystemToInquiry = (sys: PublicSolarSystemItem) => {
    setInquiryItems((prev) => {
      const existing = prev.find((i) => i.id === sys.id);
      if (existing) {
        return prev.map((i) => (i.id === sys.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [
        ...prev,
        {
          id: sys.id,
          title: sys.name,
          subtitle: `${sys.capacityKW} kW · ${sys.targetAudience} · ضمان ${sys.warrantyYears} سنة`,
          qty: 1,
        },
      ];
    });
    setInquiryDrawerOpen(true);
  };

  const updateInquiryQty = (id: string, delta: number) => {
    setInquiryItems((prev) =>
      prev
        .map((i) => (i.id === id ? { ...i, qty: i.qty + delta } : i))
        .filter((i) => i.qty > 0)
    );
  };

  const removeInquiryItem = (id: string) => {
    setInquiryItems((prev) => prev.filter((i) => i.id !== id));
  };

  const inquiryIds = useMemo(() => new Set(inquiryItems.map((i) => i.id)), [inquiryItems]);
  const totalInquiryQty = useMemo(
    () => inquiryItems.reduce((sum, item) => sum + item.qty, 0),
    [inquiryItems]
  );

  const handleSendDrawerWhatsApp = (customer: {
    name: string;
    phone: string;
    city: string;
    notes: string;
  }) => {
    const lines = [
      `السلام عليكم، طلب عرض سعر عبر الموقع — ${company.companyNameAr}`,
      customer.name ? `الاسم: ${customer.name}` : '',
      customer.phone ? `الهاتف: ${customer.phone}` : '',
      customer.city ? `المدينة: ${customer.city}` : '',
      '--- البنود المطلوبة ---',
      ...inquiryItems.map((item, idx) => `${idx + 1}. ${item.title} × ${item.qty}`),
      customer.notes ? `ملاحظات: ${customer.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    openWhatsAppInquiry(lines);
  };

  const handleVisitFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVisitFeedback(null);
    if (visitName.trim().length < 2 || visitPhone.trim().length < 7) {
      setVisitFeedback({
        type: 'err',
        text: 'يرجى كتابة الاسم الكامل ورقم الهاتف الصحيح للتواصل.',
      });
      return;
    }

    setVisitSubmitting(true);
    const res = await submitPublicInquiry({
      name: visitName.trim(),
      company: visitCompany.trim(),
      phone: visitPhone.trim(),
      notes: visitNotes.trim(),
      itemsSummary: ['طلب معاينة ميدانية / استشارة هندسية عامة'],
    });
    setVisitSubmitting(false);

    if (res.ok) {
      setVisitFeedback({
        type: 'ok',
        text: res.emailDelivered
          ? 'تم استلام طلبك بنجاح وإرساله للفريق الهندسي — سنتواصل معك في أقرب وقت.'
          : 'تم حفظ طلبك بنجاح في سجل الفريق الهندسي، ويمكنك أيضاً إرسال نسخة عبر زر واتساب لمتابعة فورية.',
      });
      setVisitName('');
      setVisitCompany('');
      setVisitPhone('');
      setVisitNotes('');
    } else {
      setVisitFeedback({
        type: 'err',
        text: res.error || 'تعذر حفظ الطلب حالياً — يمكنك التواصل معنا مباشرة عبر واتساب.',
      });
    }
  };

  const handlePrimaryAuthCta = () => {
    if (isAuthorizedTeamMember && onEnterAdminPortal) {
      onEnterAdminPortal();
      return;
    }
    setLoginModalOpen(true);
  };

  const serviceCards =
    siteConfig.servicesCards && siteConfig.servicesCards.length > 0
      ? siteConfig.servicesCards
      : DEFAULT_PUBLIC_SITE_CONFIG.servicesCards || [];
  const svc1 = serviceCards[0];
  const svc2 = serviceCards[1];
  const restServices = serviceCards.slice(2);
  const agenciesList =
    siteConfig.agencies && siteConfig.agencies.length > 0
      ? siteConfig.agencies
      : DEFAULT_PUBLIC_SITE_CONFIG.agencies || [];
  const advantagesList =
    siteConfig.advantages && siteConfig.advantages.length > 0
      ? siteConfig.advantages
      : DEFAULT_PUBLIC_SITE_CONFIG.advantages || [];
  const valuesList =
    siteConfig.values && siteConfig.values.length > 0 ? siteConfig.values : DEFAULT_PUBLIC_VALUES;
  const statsList =
    siteConfig.stats && siteConfig.stats.length > 0 ? siteConfig.stats : DEFAULT_PUBLIC_STATS;
  const certificationsList =
    siteConfig.certifications && siteConfig.certifications.length > 0
      ? siteConfig.certifications
      : DEFAULT_PUBLIC_CERTIFICATIONS;
  const testimonialsList =
    siteConfig.testimonials && siteConfig.testimonials.length > 0
      ? siteConfig.testimonials
      : DEFAULT_PUBLIC_TESTIMONIALS;
  const faqsList =
    siteConfig.faqs && siteConfig.faqs.length > 0 ? siteConfig.faqs : DEFAULT_PUBLIC_FAQS;

  const resolvedHeroImage = activeSlide?.imageUrl || siteConfig.heroImageUrl || heroSolarImg;
  const resolvedSvc1Image = svc1?.imageUrl || hybridStorageImg;
  const resolvedSvc2Image = svc2?.imageUrl || windCommercialImg;
  const hiddenSections = useMemo(
    () => new Set(siteConfig.hiddenSectionIds || []),
    [siteConfig.hiddenSectionIds]
  );
  const customSections = siteConfig.customSections || [];

  const navigateTargetSection = (rawTarget?: string) => {
    const clean = (rawTarget || 'contact') as PublicSectionId;
    if (ALL_SECTION_IDS.includes(clean)) {
      switchSection(clean);
    } else {
      switchSection('contact');
    }
  };

  const renderCustomSectionsForPlacement = (
    placement: 'home' | 'after_services' | 'before_contact'
  ) => {
    const items = customSections.filter(
      (sec) => (sec.placement || 'home') === placement && (sec.title?.trim() || sec.body?.trim())
    );
    if (items.length === 0) return null;
    return (
      <section className="bg-white dark:bg-slate-950 py-12 lg:py-16 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          {items.map((sec) => (
            <motion.article
              key={sec.id}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-sm"
            >
              <div
                className={`p-6 sm:p-8 flex flex-col justify-center space-y-4 ${
                  sec.imageUrl ? 'lg:col-span-7' : 'lg:col-span-12'
                }`}
              >
                {sec.tag && (
                  <div className="text-xs font-bold text-[#f37021]">{sec.tag}</div>
                )}
                {sec.title && (
                  <h2 className="text-2xl sm:text-3xl font-black text-[#06294e] dark:text-white leading-snug">
                    {sec.title}
                  </h2>
                )}
                {sec.body && (
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {sec.body}
                  </p>
                )}
                {sec.ctaLabel && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => navigateTargetSection(sec.targetSection)}
                      className="px-5 py-2.5 rounded-lg bg-[#f37021] hover:bg-[#d95d14] text-white text-xs sm:text-sm font-black inline-flex items-center gap-2 transition"
                    >
                      <span>{sec.ctaLabel}</span>
                      <ArrowUpLeft className="w-4 h-4 shrink-0" />
                    </button>
                  </div>
                )}
              </div>
              {sec.imageUrl && (
                <div className="lg:col-span-5 bg-[#06294e] min-h-[220px]">
                  <img
                    src={sec.imageUrl}
                    alt={sec.title || 'شركة الروافد'}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </motion.article>
          ))}
        </div>
      </section>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
    <div dir="rtl" className={publicTheme === 'dark' ? 'dark' : ''}>
      <div className="min-h-screen overflow-x-hidden bg-white dark:bg-slate-950 text-[#06294e] dark:text-slate-100 flex flex-col transition-colors duration-200">
        {/* Optional Promo Bar */}
        {siteConfig.promoEnabled && siteConfig.promoText && (
          <div className="bg-[#06294e] dark:bg-slate-900 text-white px-4 py-2 text-xs font-bold border-b border-[#0b396b] dark:border-slate-800">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-3 text-center">
              <span className="inline-flex items-center gap-1.5 text-[#ffb07a]">
                <Megaphone className="w-3.5 h-3.5 shrink-0 text-[#f37021]" />
                <span>{siteConfig.promoBadge || 'معاينة هندسية مجانية'}</span>
              </span>
              <span className="text-slate-200">{siteConfig.promoText}</span>
              {siteConfig.promoCtaLabel && (
                <button
                  type="button"
                  onClick={() => switchSection('contact')}
                  className="px-3 py-1 rounded-md bg-[#f37021] hover:bg-[#d95d14] text-white text-xs font-bold transition whitespace-nowrap"
                >
                  {siteConfig.promoCtaLabel}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Strict 3-Zone Top Navigation Bar */}
        <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-[68px] sm:h-[72px] flex items-center justify-between gap-2 sm:gap-8">
            {/* Zone 1: Clean single-line Brand Wordmark */}
            <button
              type="button"
              onClick={() => switchSection('home')}
              className="flex items-center gap-2 sm:gap-2.5 text-sm sm:text-lg font-black text-[#06294e] dark:text-white min-w-0"
            >
              <RawafidLogo
                variant="icon"
                width={48}
                height={32}
                customSrc={company.logoDataUrl || undefined}
              />
              <span className="truncate max-w-[160px] sm:max-w-none">
                {company.companyNameAr || COMPANY_INFO.nameAr}
              </span>
            </button>

            {/* Zone 2: 5 Clean Single-Line Nav Links */}
            <nav
              aria-label="التنقل الرئيسي"
              className="hidden lg:flex items-center gap-7 text-sm font-semibold text-slate-600 dark:text-slate-300"
            >
              {HEADER_NAV_LINKS.map((link) => {
                const isActive = activeSection === link.id;
                return (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => switchSection(link.id)}
                    className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'text-[#06294e] dark:text-white border-[#f37021] font-bold'
                        : 'border-transparent hover:text-[#06294e] dark:hover:text-white'
                    }`}
                  >
                    {link.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Single Primary Action */}
            <div className="flex items-center shrink-0">
              {previewMode ? (
                <button
                  type="button"
                  onClick={() => (onExitPreview ? onExitPreview() : onEditSection?.(activeSection))}
                  className="px-4 py-2 rounded-lg bg-[#06294e] hover:bg-[#0b396b] dark:bg-[#f37021] dark:hover:bg-[#d95d14] text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>عودة للوحة الإدارة</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePrimaryAuthCta}
                  className="px-4 py-2 rounded-lg bg-[#06294e] hover:bg-[#0b396b] dark:bg-[#f37021] dark:hover:bg-[#d95d14] text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-4 h-4 shrink-0" />
                  <span>
                    {isAuthorizedTeamMember
                      ? 'لوحة الإدارة'
                      : isAuthenticated
                        ? 'حسابي'
                        : 'دخول الإدارة'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile compact nav strip */}
          <div className="lg:hidden border-t border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center gap-2 overflow-x-auto bg-[#f8fafc] dark:bg-slate-900">
            {HEADER_NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => switchSection(link.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap shrink-0 ${
                  activeSection === link.id
                    ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {link.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => switchSection('calculator')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap shrink-0 ${
                activeSection === 'calculator'
                  ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              الحاسبة
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1">
          {/* SECTION 1: COMPANY HOMEPAGE */}
          {activeSection === 'home' && (
            <>
              {/* 1. Full-Bleed Atmospheric Solar Farm Hero Section */}
              <section
                onMouseEnter={() => setHeroPaused(true)}
                onMouseLeave={() => setHeroPaused(false)}
                className="relative overflow-hidden bg-[#061326] text-white py-16 sm:py-20 lg:py-24 border-b border-slate-800/80"
              >
                {/* Full-Bleed Background Photograph + Measured Contrast Scrims */}
                <div className="absolute inset-0 pointer-events-none select-none">
                  {!heroImgFailed ? (
                    <motion.img
                      key={resolvedHeroImage}
                      initial={{ opacity: 0.75, scale: 1.02 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.55, ease: 'easeOut' }}
                      src={resolvedHeroImage}
                      alt={
                        activeSlide?.title ||
                        siteConfig.heroTitle ||
                        'محطة طاقة شمسية كبرى لشركة الروافد لحلول الطاقة البديلة'
                      }
                      loading="eager"
                      fetchPriority="high"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#061326] via-[#0c2345] to-[#1e1b18]" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-b from-[#071122]/82 via-[#09182e]/70 to-[#060f1e]/95" />
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(245,158,11,0.16),transparent_62%)]" />
                </div>

                {/* Hero Slider Arrows (if multiple CMS slides) */}
                {heroSlides.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="الشريحة السابقة"
                      onClick={() =>
                        setHeroSlideIdx((curr) => (curr - 1 + heroSlides.length) % heroSlides.length)
                      }
                      className="hidden sm:flex absolute top-1/2 -translate-y-1/2 right-4 z-20 w-10 h-10 rounded-full bg-[#061326]/70 hover:bg-[#f37021] text-white items-center justify-center border border-white/15 transition"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="الشريحة التالية"
                      onClick={() => setHeroSlideIdx((curr) => (curr + 1) % heroSlides.length)}
                      className="hidden sm:flex absolute top-1/2 -translate-y-1/2 left-4 z-20 w-10 h-10 rounded-full bg-[#061326]/70 hover:bg-[#f37021] text-white items-center justify-center border border-white/15 transition"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </>
                )}

                <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center space-y-10">
                  <motion.div
                    key={activeSlide?.id || 'hero-copy'}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, ease: 'easeOut' }}
                    className="space-y-6"
                  >
                    <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-amber-300">
                      {activeSlide?.badge && activeSlide.id !== 'default-hero' ? (
                        <span>{activeSlide.badge}</span>
                      ) : (
                        <>
                          <span>{company.locationAr || 'الخليل - فلسطين'}</span>
                          <span aria-hidden="true" className="text-white/40">
                            ·
                          </span>
                          <span className="text-slate-200/90">
                            {company.agentsAr || COMPANY_INFO.agentsAr}
                          </span>
                        </>
                      )}
                    </div>

                    <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-black text-white leading-[1.2] text-balance max-w-4xl mx-auto drop-shadow-sm">
                      {activeSlide?.title || siteConfig.heroTitle}
                    </h1>

                    <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl mx-auto">
                      {activeSlide?.subtitle || siteConfig.heroSubtitle}
                    </p>

                    {/* Primary CTA + Clean Secondary Controls */}
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => navigateTargetSection(activeSlide?.targetSection || 'contact')}
                        className="px-6 py-3 rounded-lg bg-gradient-to-r from-[#f37021] to-[#f59e0b] hover:from-[#de5f14] hover:to-[#d97706] text-white text-sm font-black flex items-center gap-2 transition shadow-md whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>
                          {activeSlide?.ctaLabel || siteConfig.heroPrimaryCta || 'اطلب معاينة وعرض سعر'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSmartCenterTab('calculator');
                          setSmartCenterOpen(true);
                        }}
                        className="px-5 py-3 rounded-lg bg-[#0d2240]/85 hover:bg-[#143057] backdrop-blur-sm border border-white/20 text-white text-sm font-bold flex items-center gap-2 transition whitespace-nowrap shrink-0"
                      >
                        <Bot className="w-4 h-4 shrink-0 text-amber-400" />
                        <span>مركز الطاقة الذكي</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => switchSection('products')}
                        className="px-5 py-3 rounded-lg bg-white/10 hover:bg-white/20 backdrop-blur-sm border border-white/20 text-white text-sm font-bold flex items-center gap-2 transition whitespace-nowrap shrink-0"
                      >
                        <span>تصفح المنتجات</span>
                        <ArrowUpLeft className="w-4 h-4 shrink-0" />
                      </button>
                    </div>

                    {heroSlides.length > 1 && (
                      <div className="flex items-center justify-center gap-2 pt-1" role="tablist" aria-label="شرائح العرض">
                        {heroSlides.map((sl, idx) => (
                          <button
                            key={sl.id || idx}
                            type="button"
                            aria-label={`شريحة ${idx + 1}`}
                            onClick={() => setHeroSlideIdx(idx)}
                            className={`h-1.5 rounded-full transition-all ${
                              idx === heroSlideIdx % heroSlides.length
                                ? 'w-7 bg-amber-400'
                                : 'w-2.5 bg-white/40 hover:bg-white/75'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </motion.div>

                  {/* Full-width 4-Metric Clean Proof Strip (matching reference layout) */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-8 border-t border-white/15">
                    <button
                      type="button"
                      onClick={() => switchSection('products')}
                      className="text-center group py-2 px-3 rounded-lg hover:bg-white/5 transition-colors"
                    >
                      <div className="text-2xl sm:text-3xl font-black text-amber-400 font-mono tabular-nums group-hover:text-amber-300 transition-colors">
                        +{availableProductsCount}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-300 mt-1">
                        صنف ومعدّة جاهزة بالمستودع
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchSection('systems')}
                      className="text-center group py-2 px-3 rounded-lg hover:bg-white/5 transition-colors"
                    >
                      <div className="text-2xl sm:text-3xl font-black text-amber-400 font-mono tabular-nums group-hover:text-amber-300 transition-colors">
                        {visibleSystems.length}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-300 mt-1">
                        منظومات طاقة معتمدة ومتكاملة
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchSection('projects')}
                      className="text-center group py-2 px-3 rounded-lg hover:bg-white/5 transition-colors"
                    >
                      <div className="text-2xl sm:text-3xl font-black text-amber-400 font-mono tabular-nums group-hover:text-amber-300 transition-colors">
                        {visibleProjects.length > 0 ? visibleProjects.length : '100%'}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-300 mt-1">
                        {visibleProjects.length > 0
                          ? 'مشاريع منشورة في السجل الحي'
                          : 'إشراف هندسي وعقود موثقة'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchSection('services')}
                      className="text-center group py-2 px-3 rounded-lg hover:bg-white/5 transition-colors"
                    >
                      <div className="text-2xl sm:text-3xl font-black text-amber-400 font-mono tabular-nums group-hover:text-amber-300 transition-colors">
                        {siteConfig.heroMetric4Value || '25 سنة'}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-300 mt-1">
                        {siteConfig.heroMetric4Label || 'ضمان إنتاج الألواح الشمسية'}
                      </div>
                    </button>
                  </div>
                </div>
              </section>

              {/* 1B. Interactive Monthly Bill Quick Estimator Bar (No Prices — Sizing & % Savings Only) */}
              {!hiddenSections.has('calculator') && (() => {
                const publicKwhTariff = loadLocalEnergySettings().defaultKwhPrice || 0.75;
                const estKwh = Math.round(quickBillIls / publicKwhTariff);
                const estKw = Math.max(3, Math.ceil(estKwh / 135));
                const estBatKwh = Math.max(5, Math.round(estKw * 1.6));
                const estSavingPct = quickBillIls >= 1500 ? 85 : 80;
                return (
                  <section className="bg-white dark:bg-slate-950 py-8 sm:py-10 border-b border-slate-200 dark:border-slate-800">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                      <div className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center shadow-xs">
                        <div className="lg:col-span-6 space-y-4">
                          <div className="space-y-1">
                            <div className="text-xs font-bold text-[#f37021] flex items-center gap-1.5">
                              <Calculator className="w-3.5 h-3.5 shrink-0" />
                              <span>تقدير هندسي فوري بدون أي التزام</span>
                            </div>
                            <div className="flex items-center justify-between gap-3 flex-wrap">
                              <h2 className="text-lg sm:text-xl font-black text-[#06294e] dark:text-white">
                                كم معدل فاتورة الكهرباء الشهرية؟
                              </h2>
                              <span className="text-xl sm:text-2xl font-black font-mono tabular-nums text-[#f37021]">
                                {quickBillIls.toLocaleString('en-US')} ₪ / شهر
                              </span>
                            </div>
                          </div>

                          <div className="space-y-2.5">
                            <input
                              type="range"
                              min={200}
                              max={5000}
                              step={50}
                              value={quickBillIls}
                              onChange={(e) => setQuickBillIls(Number(e.target.value) || 850)}
                              aria-label="معدل الفاتورة الشهرية بالشيكل"
                              className="w-full accent-[#f37021] cursor-pointer h-2 rounded-lg bg-slate-200 dark:bg-slate-800"
                            />
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {[
                                { val: 400, label: 'منزل صغير (400 ₪)' },
                                { val: 850, label: 'فيلا / عائلة (850 ₪)' },
                                { val: 1800, label: 'تجاري (1,800 ₪)' },
                                { val: 3500, label: 'مصنع / مزرعة (3,500 ₪)' },
                              ].map((preset) => (
                                <button
                                  key={preset.val}
                                  type="button"
                                  onClick={() => setQuickBillIls(preset.val)}
                                  className={`px-2.5 py-1 rounded-lg font-bold transition tabular-nums ${
                                    quickBillIls === preset.val
                                      ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                                      : 'bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#f37021]/60'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="lg:col-span-6 space-y-4">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-center">
                              <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-[#06294e] dark:text-white">
                                {estKwh.toLocaleString('en-US')}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                kWh استهلاك شهري
                              </div>
                            </div>
                            <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-center">
                              <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-[#f37021]">
                                {estKw} kW
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                القدرة الشمسية الأنسب
                              </div>
                            </div>
                            <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-center">
                              <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                                {estBatKwh} kWh
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                سعة بطاريات مقترحة
                              </div>
                            </div>
                            <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-center">
                              <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-[#06294e] dark:text-amber-300">
                                حتى {estSavingPct}%
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                خفض متوقع بالفاتورة
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSmartCalcState((prev) => ({
                                  ...prev,
                                  monthlyBillIls: quickBillIls,
                                }));
                                setSmartCenterTab('calculator');
                                document.getElementById('ai-energy-consultant')?.scrollIntoView({
                                  behavior: 'smooth',
                                });
                              }}
                              className="px-4 py-2.5 rounded-lg bg-[#06294e] hover:bg-[#0b396b] dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-black flex items-center gap-1.5 transition whitespace-nowrap"
                            >
                              <Calculator className="w-3.5 h-3.5 text-[#f37021]" />
                              <span>احسب المنظومة بالتفصيل</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => switchSection('contact')}
                              className="px-4 py-2.5 rounded-lg bg-[#f37021] hover:bg-[#d95d14] text-white text-xs font-black flex items-center gap-1.5 transition whitespace-nowrap"
                            >
                              <span>اطلب معاينة هندسية مجانية</span>
                              <ArrowUpLeft className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })()}

              {renderCustomSectionsForPlacement('home')}

              {/* 2. Services Grid (6 Modern Cards with Icons) */}
              {!hiddenSections.has('services') && (
                <motion.section
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                  className="bg-[#f8fafc] dark:bg-slate-900/50 py-14 lg:py-20 border-b border-slate-200 dark:border-slate-800"
                >
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div className="space-y-2 max-w-2xl">
                        <div className="text-xs font-bold text-[#f37021]">
                          {siteConfig.servicesSectionTag || 'الخدمات والحلول الهندسية'}
                        </div>
                        <h2 className="text-2xl sm:text-3xl font-black text-[#06294e] dark:text-white">
                          {siteConfig.servicesSectionTitle || 'حلول متكاملة للطاقة البديلة والتخزين'}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => switchSection('services')}
                        className="text-sm font-bold text-[#06294e] dark:text-[#ffb07a] hover:text-[#f37021] flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto transition"
                      >
                        <span>تفاصيل كافة الخدمات</span>
                        <ArrowUpLeft className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                      {SERVICE_CAPABILITIES.map((srv) => {
                        const Icon = srv.icon;
                        return (
                          <article
                            key={srv.index}
                            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#f37021]/60 hover:-translate-y-0.5 rounded-2xl p-6 space-y-3 transition-all duration-200 shadow-xs"
                          >
                            <div className="flex items-center justify-between">
                              <div className="w-10 h-10 rounded-xl bg-[#06294e]/8 dark:bg-[#f37021]/15 flex items-center justify-center">
                                <Icon className="w-5 h-5 text-[#06294e] dark:text-[#f37021]" />
                              </div>
                              <span className="text-xs font-mono font-bold text-slate-400 tabular-nums">
                                {srv.index}.
                              </span>
                            </div>
                            <h3 className="text-base sm:text-lg font-black text-[#06294e] dark:text-white">
                              {srv.title}
                            </h3>
                            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                              {srv.desc}
                            </p>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                </motion.section>
              )}

              {/* 2B. Interactive Sector Solutions Tabs (Residential / Commercial / Agricultural) */}
              {(() => {
                const sectorData = {
                  residential: {
                    aud: 'سكني' as const,
                    badge: 'القطاع السكني والفلل',
                    title: 'استقلالية منزلية وتشغيل مستمر على مدار 24 ساعة',
                    desc: 'نصمم منظومات هجينة (Hybrid LV/HV) بقدرات 5kW – 20kW تجمع بين الألواح الشمسية عالية الإنتاجية وبطاريات الليثيوم LiFePO4 لتشغيل المكيفات والأجهزة المنزلية بهدوء تام وتخفيض الفاتورة الشهرية.',
                    specs: [
                      'تبديل فوري خلال أقل من 4ms عند انقطاع الشبكة (UPS)',
                      'عواكس Deye هجينة ذكية مع مراقبة كاملة عبر الهاتف (Wi-Fi)',
                      'هياكل مجلفنة مقاومة للصدأ مع ضمان إنتاجية الألواح 25 سنة',
                    ],
                    image: sysResidentialImg,
                  },
                  commercial: {
                    aud: 'تجاري' as const,
                    badge: 'القطاع التجاري والمصانع',
                    title: 'خفض ذروة الأحمال النهارية وتأمين خطوط الإنتاج والتبريد',
                    desc: 'أنظمة ثلاثية الطور (3-Phase 20kW – 100kW+) للمولات، مخازن التبريد، والمصانع مع إمكانية التوسع إلى الجهد العالي (HV) لتخزين الطاقة وتقليص تكلفة التشغيل السنوية بأعلى عائد استثماري.',
                    specs: [
                      'موازنة أحمال ثلاثية الطور (Unbalanced 3-Phase Load Support)',
                      'حماية صناعية متكاملة (SPD DC/AC + لوحات قواطع معتمدة)',
                      'متابعة دورية وخطط صيانة وقائية مبرمجة للحفاظ على ذروة الكفاءة',
                    ],
                    image: sysCommercialImg,
                  },
                  agricultural: {
                    aud: 'زراعي' as const,
                    badge: 'القطاع الزراعي وضخ الآبار',
                    title: 'تشغيل الآبار الارتوازية والمزارع بدون وقود أو تكلفة ديزل',
                    desc: 'عواكس ضخ شمسية متطورة (VFD Solar Pumping) وحلول هجينة مع توربينات الرياح للمناطق المفتوحة والنائية، لضمان ضخ مياه منتظم ومستقر للمزارع والدفيئات الزراعية.',
                    specs: [
                      'تشغيل مباشر للمضخات الغاطسة (3-Phase) بتقنية تتبع نقطة الطاقة القصوى MPPT',
                      'حماية ذكية ضد التشغيل الجاف وتقلبات الجهد والعواصف الرعدية',
                      'قواعد تثبيت أرضية ومجلفنة مصممة لتحمل الرياح العالية',
                    ],
                    image: sysAgriculturalImg,
                  },
                }[activeSectorTab];

                return (
                  <section className="bg-white dark:bg-slate-950 py-14 lg:py-16 border-b border-slate-200 dark:border-slate-800">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7">
                      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="text-xs font-bold text-[#f37021]">حلول مخصصة حسب طبيعة موقعك</div>
                          <h2 className="text-2xl sm:text-3xl font-black text-[#06294e] dark:text-white">
                            اختر قطاعك وتعرّف على البنية الهندسية الأنسب
                          </h2>
                        </div>
                        <div className="inline-flex bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1 gap-1 self-start md:self-auto">
                          {(
                            [
                              { id: 'residential', label: 'سكني وفلل', Icon: Sun },
                              { id: 'commercial', label: 'تجاري ومصانع', Icon: Factory },
                              { id: 'agricultural', label: 'زراعي وآبار', Icon: Sprout },
                            ] as const
                          ).map((tab) => {
                            const TabIcon = tab.Icon;
                            const isActive = activeSectorTab === tab.id;
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveSectorTab(tab.id)}
                                className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
                                  isActive
                                    ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-[#06294e] dark:hover:text-white'
                                }`}
                              >
                                <TabIcon className="w-3.5 h-3.5 shrink-0" />
                                <span>{tab.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
                        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-5">
                          <div className="space-y-3">
                            <div className="text-xs font-bold text-[#f37021]">{sectorData.badge}</div>
                            <h3 className="text-xl sm:text-2xl font-black text-[#06294e] dark:text-white leading-snug">
                              {sectorData.title}
                            </h3>
                            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                              {sectorData.desc}
                            </p>
                            <ul className="space-y-2 pt-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                              {sectorData.specs.map((sp) => (
                                <li key={sp} className="flex items-start gap-2">
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                  <span>{sp}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                setAudienceFilter(sectorData.aud);
                                switchSection('systems');
                              }}
                              className="px-5 py-2.5 rounded-lg bg-[#f37021] hover:bg-[#d95d14] text-white text-xs sm:text-sm font-black inline-flex items-center gap-1.5 transition whitespace-nowrap"
                            >
                              <span>استعرض منظومات القطاع ({sectorData.aud})</span>
                              <ArrowUpLeft className="w-4 h-4 shrink-0" />
                            </button>
                            <button
                              type="button"
                              onClick={() => switchSection('contact')}
                              className="px-4 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-[#06294e] text-[#06294e] dark:text-white text-xs sm:text-sm font-bold transition whitespace-nowrap"
                            >
                              استشارة هندسية مجانية
                            </button>
                          </div>
                        </div>

                        <div className="lg:col-span-5 bg-[#06294e] min-h-[240px]">
                          <img
                            src={sectorData.image}
                            alt={sectorData.badge}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })()}

              {renderCustomSectionsForPlacement('after_services')}

              {/* 3. Animated Statistics Band (Dark Navy High Contrast) */}
              {!hiddenSections.has('stats') && (
                <section className="bg-[#06294e] dark:bg-slate-900 py-14 text-white border-b border-[#0b396b] dark:border-slate-800">
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div className="space-y-1">
                        <span className="text-xs font-bold text-[#ffb07a]">أرقام وإنجازات موثوقة</span>
                        <h2 className="text-2xl sm:text-3xl font-black text-white">
                          أداء هندسي مثبت في المشاريع الميدانية
                        </h2>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
                      {statsList.map((stat, idx) => (
                        <div
                          key={stat.id || idx}
                          className="bg-[#0b1c33]/70 dark:bg-slate-950/60 border border-white/10 rounded-2xl p-5 sm:p-6 space-y-1.5"
                        >
                          <div className="text-2xl sm:text-4xl font-black text-[#f37021]">
                            <AnimatedStatValue rawValue={stat.value} />
                          </div>
                          <div className="text-sm font-bold text-white">{stat.label}</div>
                          {stat.note && (
                            <div className="text-xs text-slate-300">{stat.note}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* 4. Smart Energy Center (Public Energy Calculator & Engineering Advisor) */}
              {!hiddenSections.has('calculator') && (
                <section
                  id="ai-energy-consultant"
                  className="bg-[#f8fafc] dark:bg-slate-900/50 py-14 border-b border-slate-200 dark:border-slate-800 scroll-mt-24"
                >
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <SmartEnergyWorkspace
                      snapshot={snapshot}
                      calcState={smartCalcState}
                      onChangeCalcState={setSmartCalcState}
                      activeTab={smartCenterTab}
                      onChangeTab={setSmartCenterTab}
                      consultationResult={smartConsultationResult}
                      onChangeConsultationResult={setSmartConsultationResult}
                      questionText={smartQuestionText}
                      onChangeQuestionText={setSmartQuestionText}
                      onSendWhatsApp={(msg) => openWhatsAppInquiry(msg)}
                      onJumpToCatalog={() => switchSection('products')}
                      variant="inline"
                      sectionTitle={
                        siteConfig.aiConsultantTitle ||
                        'مركز الطاقة الذكي — الحاسبة والمستشار الهندسي'
                      }
                      sectionSubtitle={siteConfig.aiConsultantSubtitle}
                    />
                  </div>
                </section>
              )}

              {/* 4B. 4-Step Turnkey Engineering Process */}
              <section className="bg-white dark:bg-slate-950 pt-14 pb-4">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-[#f37021]">منهجية تنفيذ واضحة وموثقة</div>
                      <h2 className="text-2xl sm:text-3xl font-black text-[#06294e] dark:text-white">
                        كيف ننفذ مشروعك في 4 خطوات هندسية؟
                      </h2>
                    </div>
                    <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2 self-start md:self-auto">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>معاينة هندسية مجانية دون أي التزام مسبق</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    {[
                      {
                        step: '01',
                        title: 'معاينة الموقع وقياس الأحمال',
                        desc: 'زيارة ميدانية مجانية لدراسة السطح، اتجاه الشمس، والاحتياج الكهربائي الفعلي.',
                      },
                      {
                        step: '02',
                        title: 'التصميم الهندسي والعقد الرسمي',
                        desc: 'تقديم مخطط فني وتفاصيل المكونات والكفالات ضمن عقد رسمي شفاف وموثق.',
                      },
                      {
                        step: '03',
                        title: 'التوريد والتركيب بمعايير IEC',
                        desc: 'تركيب احترافي للهياكل المجلفنة، القواطع، التأريض، والبطاريات بأيدي مهندسين.',
                      },
                      {
                        step: '04',
                        title: 'التشغيل الذكي والصيانة',
                        desc: 'تفعيل تطبيق المراقبة على هاتفك وتوثيق الضمان الرسمي مع متابعة وقائية دورية.',
                      },
                    ].map((st) => (
                      <article
                        key={st.step}
                        className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-lg font-black font-mono tabular-nums text-[#f37021]">
                            {st.step}
                          </span>
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        </div>
                        <h3 className="text-base font-black text-[#06294e] dark:text-white leading-snug">
                          {st.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                          {st.desc}
                        </p>
                      </article>
                    ))}
                  </div>
                </div>
              </section>

              {/* 5. About, Values, Certifications, Testimonials & FAQs */}
              {(!hiddenSections.has('about') ||
                !hiddenSections.has('testimonials') ||
                !hiddenSections.has('faqs') ||
                !hiddenSections.has('promise')) && (
                <section className="bg-white dark:bg-slate-950 py-14 lg:py-20">
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
                    {!hiddenSections.has('about') && (
                      <>
                        {/* About + Vision / Mission */}
                        <motion.div
                          initial={{ opacity: 0, y: 12 }}
                          whileInView={{ opacity: 1, y: 0 }}
                          viewport={{ once: true, amount: 0.12 }}
                          transition={{ duration: 0.35, ease: 'easeOut' }}
                          className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
                        >
                          <div className="lg:col-span-5 space-y-3">
                            <div className="text-xs font-bold text-[#f37021]">
                              {siteConfig.aboutTag || 'من نحن'}
                            </div>
                            <h2 className="text-2xl font-black text-[#06294e] dark:text-white leading-snug">
                              {siteConfig.aboutTitle}
                            </h2>
                            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600 dark:text-slate-400 pt-1">
                              <span>{company.locationAr || 'الخليل - فلسطين'}</span>
                              <span aria-hidden="true">·</span>
                              <span>{company.agentsAr || COMPANY_INFO.agentsAr}</span>
                            </div>
                          </div>
                          <div className="lg:col-span-7 space-y-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                            <p>{siteConfig.aboutText}</p>
                            {siteConfig.aboutSecondaryText && (
                              <p className="text-sm text-slate-500 dark:text-slate-400">
                                {siteConfig.aboutSecondaryText}
                              </p>
                            )}
                          </div>
                        </motion.div>

                        {/* Vision & Mission */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <article className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-2.5">
                            <div className="flex items-center gap-2.5">
                              <Compass className="w-5 h-5 text-[#f37021]" />
                              <h3 className="text-lg font-black text-[#06294e] dark:text-white">
                                {siteConfig.visionTitle || 'رؤيتنا'}
                              </h3>
                            </div>
                            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                              {siteConfig.visionText}
                            </p>
                          </article>
                          <article className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-2.5">
                            <div className="flex items-center gap-2.5">
                              <Target className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                              <h3 className="text-lg font-black text-[#06294e] dark:text-white">
                                {siteConfig.missionTitle || 'رسالتنا'}
                              </h3>
                            </div>
                            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                              {siteConfig.missionText}
                            </p>
                          </article>
                        </div>

                        {/* Core Values */}
                        <div className="space-y-5">
                          <div className="space-y-1">
                            <div className="text-xs font-bold text-[#f37021]">
                              {siteConfig.valuesTag || 'مبادئنا الراسخة'}
                            </div>
                            <h2 className="text-xl sm:text-2xl font-black text-[#06294e] dark:text-white">
                              {siteConfig.valuesTitle || 'قيمنا'}
                            </h2>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {valuesList.map((val, idx) => {
                              const ValIcon = VALUE_ICONS[idx % VALUE_ICONS.length];
                              return (
                                <article
                                  key={val.id || idx}
                                  className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#f37021]/50 rounded-2xl p-5 space-y-2 transition-colors"
                                >
                                  <div className="flex items-center gap-2">
                                    <ValIcon className="w-4 h-4 text-[#f37021] shrink-0" />
                                    <h3 className="text-base font-black text-[#06294e] dark:text-white">
                                      {val.title}
                                    </h3>
                                  </div>
                                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                                    {val.description}
                                  </p>
                                </article>
                              );
                            })}
                          </div>
                        </div>

                        {/* Certifications */}
                        <div className="space-y-5">
                          <div className="space-y-1">
                            <div className="text-xs font-bold text-[#f37021] flex items-center gap-1.5">
                              <BadgeCheck className="w-4 h-4" />
                              <span>معايير الاعتماد والسلامة</span>
                            </div>
                            <h2 className="text-xl sm:text-2xl font-black text-[#06294e] dark:text-white">
                              {siteConfig.certificationsTitle || 'الاعتمادات ومعايير الجودة الهندسية'}
                            </h2>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            {certificationsList.map((cert, idx) => (
                              <article
                                key={cert.id || idx}
                                className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2"
                              >
                                <div className="text-xs font-mono font-black text-[#f37021]">
                                  {cert.code}
                                </div>
                                <h3 className="text-sm sm:text-base font-black text-[#06294e] dark:text-white">
                                  {cert.title}
                                </h3>
                                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                                  {cert.issuer}
                                </p>
                              </article>
                            ))}
                          </div>
                        </div>
                      </>
                    )}

                    {/* Testimonials */}
                    {!hiddenSections.has('testimonials') && (
                      <div className="space-y-5">
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-[#f37021] flex items-center gap-1.5">
                            <Quote className="w-4 h-4" />
                            <span>تجارب حقيقية في الميدان</span>
                          </div>
                          <h2 className="text-xl sm:text-2xl font-black text-[#06294e] dark:text-white">
                            {siteConfig.testimonialsTitle || 'آراء وثقة عملائنا في القطاعات كافة'}
                          </h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                          {testimonialsList.map((t, idx) => (
                            <article
                              key={t.id || idx}
                              className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-4"
                            >
                              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                                «{t.quote}»
                              </p>
                              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                                <span className="font-black text-[#06294e] dark:text-white">
                                  {t.author || t.clientLabel}
                                </span>
                                <span className="font-semibold text-[#f37021]">{t.sector}</span>
                              </div>
                            </article>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Interactive FAQ Accordion */}
                    {!hiddenSections.has('faqs') && (
                      <div className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-[#f37021] flex items-center gap-1.5">
                            <HelpCircle className="w-4 h-4" />
                            <span>إجابات هندسية واضحة</span>
                          </div>
                          <h2 className="text-xl sm:text-2xl font-black text-[#06294e] dark:text-white">
                            {siteConfig.faqTitle || 'الأسئلة الشائعة حول الأنظمة الشمسية والتخزين'}
                          </h2>
                        </div>

                        <div className="divide-y divide-slate-200 dark:divide-slate-800">
                          {faqsList.map((faq, idx) => {
                            const faqKey = faq.id || `faq-${idx}`;
                            const isOpen = openFaqId === faqKey;
                            return (
                              <div key={faqKey} className="py-3 first:pt-0 last:pb-0">
                                <button
                                  type="button"
                                  onClick={() => setOpenFaqId(isOpen ? null : faqKey)}
                                  aria-expanded={isOpen}
                                  className="w-full flex items-center justify-between gap-4 py-2 text-right font-black text-sm sm:text-base text-[#06294e] dark:text-white hover:text-[#f37021] transition"
                                >
                                  <span>{faq.question}</span>
                                  <ChevronDown
                                    className={`w-4 h-4 shrink-0 text-[#f37021] transition-transform duration-200 ${
                                      isOpen ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                                {isOpen && (
                                  <p className="pt-1 pb-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                                    {faq.answer}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* CTA Promise Banner */}
                    {!hiddenSections.has('promise') && (
                      <div className="bg-[#06294e] dark:bg-slate-900 border border-[#06294e] dark:border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 text-white shadow-sm">
                        <div className="space-y-2 max-w-3xl">
                          <div className="inline-flex items-center gap-2 text-xs font-black text-[#ffb07a]">
                            <HeartHandshake className="w-4 h-4 text-[#f37021]" />
                            <span>{siteConfig.promiseTitle || 'وعدنا لعملائنا'}</span>
                          </div>
                          <p className="text-sm sm:text-base font-bold text-slate-100 leading-relaxed">
                            {siteConfig.promiseText}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => switchSection('contact')}
                            className="px-5 py-2.5 rounded-lg bg-[#f37021] hover:bg-[#d95d14] text-white text-xs sm:text-sm font-black transition whitespace-nowrap"
                          >
                            احجز معاينة ميدانية
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openWhatsAppInquiry(
                                `السلام عليكم، أود حجز معاينة ميدانية مع ${company.companyNameAr}`
                              )
                            }
                            className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-black flex items-center gap-1.5 transition whitespace-nowrap"
                          >
                            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>تواصل عبر واتساب</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {renderCustomSectionsForPlacement('before_contact')}
            </>
          )}

          {/* SECTION 2: SERVICES & AGENCIES */}
          {activeSection === 'services' && (
            <section className="py-10 lg:py-14">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                  <div className="space-y-2 max-w-2xl">
                    <div className="text-xs font-bold text-[#f37021]">
                      {siteConfig.servicesSectionTag}
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black text-[#06294e] dark:text-white">
                      {siteConfig.servicesSectionTitle}
                    </h2>
                    <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                      {siteConfig.servicesSectionSubtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openWhatsAppInquiry(
                        `السلام عليكم، أود حجز استشارة هندسية مع ${company.companyNameAr}`
                      )
                    }
                    className="self-start md:self-auto px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>استشارة هندسية عبر واتساب</span>
                  </button>
                </div>

                {/* Top 2 Featured Photo Services */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                  {svc1 && (
                    <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between">
                      <div className="aspect-[16/9] bg-[#06294e] overflow-hidden">
                        {!storageImgFailed ? (
                          <img
                            src={resolvedSvc1Image}
                            alt={svc1.title}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() => setStorageImgFailed(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-8 gap-3 text-slate-300">
                            <BatteryCharging className="w-12 h-12 text-[#f37021]" />
                            <span className="text-sm font-bold">{svc1.title}</span>
                          </div>
                        )}
                      </div>
                      <div className="p-6 space-y-2">
                        <div className="text-xs font-bold text-[#f37021]">{svc1.tag}</div>
                        <h3 className="text-xl font-black text-[#06294e] dark:text-white">
                          {svc1.title}
                        </h3>
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {svc1.description}
                        </p>
                      </div>
                    </article>
                  )}

                  {svc2 && (
                    <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between">
                      <div className="aspect-[16/9] bg-[#06294e] overflow-hidden">
                        {!windImgFailed ? (
                          <img
                            src={resolvedSvc2Image}
                            alt={svc2.title}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() => setWindImgFailed(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-8 gap-3 text-slate-300">
                            <Wind className="w-12 h-12 text-[#f37021]" />
                            <span className="text-sm font-bold">{svc2.title}</span>
                          </div>
                        )}
                      </div>
                      <div className="p-6 space-y-2">
                        <div className="text-xs font-bold text-[#f37021]">{svc2.tag}</div>
                        <h3 className="text-xl font-black text-[#06294e] dark:text-white">
                          {svc2.title}
                        </h3>
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {svc2.description}
                        </p>
                      </div>
                    </article>
                  )}
                </div>

                {restServices.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {restServices.map((card) => (
                      <article
                        key={card.id}
                        className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-2.5 flex flex-col justify-between"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#f37021]">{card.tag}</span>
                            <Zap className="w-4 h-4 text-[#f37021] shrink-0" />
                          </div>
                          <h3 className="text-base sm:text-lg font-black text-[#06294e] dark:text-white leading-snug">
                            {card.title}
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                            {card.description}
                          </p>
                        </div>
                      </article>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                  {agenciesList.map((brand, idx) => (
                    <div
                      key={`${brand.name}-${idx}`}
                      className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-4 text-center"
                    >
                      <div className="text-base sm:text-lg font-black text-[#06294e] dark:text-white">
                        {brand.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {brand.note}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* SECTION 3: SOLAR SYSTEMS */}
          {activeSection === 'systems' && (
            <section className="py-10 lg:py-14">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                  <div className="space-y-2 max-w-2xl">
                    <div className="text-xs font-bold text-[#f37021]">
                      {siteConfig.systemsSectionTag}
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black text-[#06294e] dark:text-white">
                      {siteConfig.systemsSectionTitle}
                    </h2>
                    <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                      {siteConfig.systemsSectionSubtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl self-start md:self-auto">
                    {(['all', 'سكني', 'تجاري', 'زراعي'] as const).map((aud) => (
                      <button
                        key={aud}
                        type="button"
                        onClick={() => setAudienceFilter(aud)}
                        className={`px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${
                          audienceFilter === aud
                            ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                            : 'text-slate-600 dark:text-slate-300 hover:text-[#06294e] dark:hover:text-white'
                        }`}
                      >
                        {aud === 'all' ? 'الكل' : aud}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredSystems.length === 0 ? (
                  <div className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    لا توجد باقات مصنّفة تحت هذا التبويب حالياً — تواصل معنا لتفصيل منظومة خاصة لاحتياجك.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {filteredSystems.map((sys) => {
                      const fallbackImg = getSystemFallbackImage(sys.targetAudience);
                      const cardPhoto =
                        sys.imageUrl || siteConfig.systemImages?.[sys.id] || fallbackImg;
                      return (
                        <article
                          key={sys.id}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#f37021] transition-colors"
                        >
                          <div className="aspect-[16/9] bg-[#06294e] border-b border-slate-200 dark:border-slate-800 overflow-hidden relative">
                            <img
                              src={cardPhoto}
                              alt={sys.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const img = e.currentTarget;
                                if (img.src !== fallbackImg) img.src = fallbackImg;
                              }}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#06294e]/85 via-transparent to-transparent pointer-events-none" />
                            <div className="absolute bottom-3 right-3 left-3 flex items-center justify-between gap-2 text-xs text-white font-bold">
                              <span>
                                {sys.targetAudience} · {sys.capacityKW} kW
                              </span>
                              <span className="flex items-center gap-1 text-emerald-300">
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>ضمان {sys.warrantyYears} سنة</span>
                              </span>
                            </div>
                          </div>

                          <div className="p-6 sm:p-7 flex-1 flex flex-col justify-between gap-6">
                            <div className="space-y-4">
                              <h3 className="text-xl font-black text-[#06294e] dark:text-white leading-snug">
                                {sys.name}
                              </h3>
                              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                                {sys.description}
                              </p>

                              {sys.components.length > 0 && (
                                <ul className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                                  {sys.components.map((comp, idx) => (
                                    <li key={`${sys.id}-c-${idx}`} className="flex items-start gap-2">
                                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                      <span>{comp}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>

                            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                              <div>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                                  التسعير والاعتماد
                                </span>
                                <span className="text-sm font-bold text-[#06294e] dark:text-[#ffb07a]">
                                  عرض سعر هندسي حسب المعاينة
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => addSystemToInquiry(sys)}
                                  className="px-3.5 py-2.5 rounded-lg bg-[#f8fafc] dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[#06294e] dark:text-white text-xs font-bold transition whitespace-nowrap"
                                >
                                  أضف للاستفسار
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openWhatsAppInquiry(
                                      `السلام عليكم، أود الاستفسار وطلب عرض سعر للباقة: ${sys.name} (${sys.capacityKW} kW)`
                                    )
                                  }
                                  className="px-4 py-2.5 rounded-lg bg-[#f37021] hover:bg-[#d95d14] text-white text-xs font-black flex items-center gap-1.5 transition whitespace-nowrap"
                                >
                                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span>اطلب عرض سعر</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* SECTION 4: PRODUCTS SHOWCASE */}
          {activeSection === 'products' && (
            <PublicCatalogSection
              products={visibleProducts}
              inquiryIds={inquiryIds}
              inquiryCount={totalInquiryQty}
              onAddToInquiry={addProductToInquiry}
              onOpenInquiryDrawer={() => setInquiryDrawerOpen(true)}
              sectionTag={siteConfig.productsSectionTag}
              sectionTitle={siteConfig.productsSectionTitle}
              sectionSubtitle={siteConfig.productsSectionSubtitle}
            />
          )}

          {/* SECTION 5: PROJECTS & ADVANTAGES */}
          {activeSection === 'projects' && (
            <section className="py-10 lg:py-14">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
                <div className="space-y-8">
                  <div className="space-y-2 max-w-2xl">
                    <div className="text-xs font-bold text-[#f37021]">
                      {siteConfig.projectsSectionTag}
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black text-[#06294e] dark:text-white">
                      {siteConfig.projectsSectionTitle}
                    </h2>
                    <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                      {siteConfig.projectsSectionSubtitle}
                    </p>
                  </div>

                  {visibleProjects.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {visibleProjects.slice(0, 9).map((proj, idx) => {
                        const fallbackProjImg = getProjectFallbackImage(proj.projectName, idx);
                        const coverPhoto = proj.sitePhotos?.[0] || fallbackProjImg;
                        return (
                          <article
                            key={proj.id}
                            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between"
                          >
                            <div className="aspect-[16/9] bg-[#06294e] border-b border-slate-200 dark:border-slate-800 overflow-hidden">
                              <img
                                src={coverPhoto}
                                alt={proj.projectName}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  const img = e.currentTarget;
                                  if (img.src !== fallbackProjImg) img.src = fallbackProjImg;
                                }}
                                className="w-full h-full object-cover"
                              />
                            </div>

                            <div className="p-5 sm:p-6 space-y-3 flex-1 flex flex-col justify-between">
                              <div className="space-y-2">
                                <div className="text-xs font-semibold text-[#f37021]">
                                  {PROJECT_STATUS_LABELS[proj.status]}
                                  {proj.startDate ? ` · ${proj.startDate}` : ''}
                                </div>
                                <h3 className="text-lg font-black text-[#06294e] dark:text-white leading-snug">
                                  {proj.projectName}
                                </h3>
                                {proj.summary && (
                                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                                    {proj.summary}
                                  </p>
                                )}
                              </div>

                              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                                {proj.equipmentHighlights.length > 0 && (
                                  <div className="leading-relaxed">
                                    <span className="text-slate-500 dark:text-slate-400">المكونات: </span>
                                    {proj.equipmentHighlights.slice(0, 3).join(' · ')}
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  <span>تنفيذ وإشراف: الفريق الهندسي لشركة الروافد</span>
                                </div>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {[
                        {
                          icon: Sun,
                          photo: projVillaImg,
                          sector: 'القطاع السكني والفلل',
                          title: 'أنظمة هجينة 5kW – 15kW للمنازل الحديثة',
                          desc: 'تغطية الأحمال المنزلية والمكيفات مع بطاريات LiFePO4 لتجاوز انقطاعات الكهرباء بهدوء تام.',
                        },
                        {
                          icon: Building2,
                          photo: projIndustrialImg,
                          sector: 'القطاع التجاري والصناعي',
                          title: 'محطات ثلاثية الطور للمصانع ومخازن التبريد',
                          desc: 'أنظمة 25kW – 100kW+ مع موازنة الأحمال وتقليص الفاتورة الشهرية بأعلى عائد استثماري.',
                        },
                        {
                          icon: Compass,
                          photo: sysAgriculturalImg,
                          sector: 'القطاع الزراعي والمناطق المفتوحة',
                          title: 'تشغيل الآبار الزراعية والطاقة الهجينة بالرياح',
                          desc: 'عواكس ضخ VFD وتوربينات رياح عمودية وأفقية مصممة لظروف العمل الميداني المستمر.',
                        },
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <article
                            key={item.sector}
                            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between"
                          >
                            <div className="aspect-[16/9] bg-[#06294e] border-b border-slate-200 dark:border-slate-800 overflow-hidden">
                              <img
                                src={item.photo}
                                alt={item.title}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="p-6 space-y-2.5">
                              <div className="flex items-center gap-2 text-xs font-bold text-[#f37021]">
                                <Icon className="w-4 h-4 shrink-0" />
                                <span>{item.sector}</span>
                              </div>
                              <h3 className="text-lg font-black text-[#06294e] dark:text-white leading-snug">
                                {item.title}
                              </h3>
                              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                                {item.desc}
                              </p>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Competitive Advantages Grid */}
                <div className="pt-8 border-t border-slate-200 dark:border-slate-800 space-y-6">
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-[#f37021]">لماذا يختارنا العملاء</div>
                    <h3 className="text-xl sm:text-2xl font-black text-[#06294e] dark:text-white">
                      {siteConfig.advantagesTitle}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    {advantagesList.map((adv, idx) => (
                      <div
                        key={`${adv.index}-${idx}`}
                        className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2.5"
                      >
                        <div className="text-xs font-mono font-black text-[#f37021]">
                          {adv.index}.
                        </div>
                        <h4 className="text-base font-black text-[#06294e] dark:text-white">
                          {adv.title}
                        </h4>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {adv.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* SECTION 6: CALCULATOR & SMART ENERGY CENTER (PUBLIC ONLY) */}
          {activeSection === 'calculator' && (
            <section id="calculator" className="py-10 lg:py-14">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <SmartEnergyWorkspace
                  snapshot={snapshot}
                  calcState={smartCalcState}
                  onChangeCalcState={setSmartCalcState}
                  activeTab={smartCenterTab}
                  onChangeTab={setSmartCenterTab}
                  consultationResult={smartConsultationResult}
                  onChangeConsultationResult={setSmartConsultationResult}
                  questionText={smartQuestionText}
                  onChangeQuestionText={setSmartQuestionText}
                  onSendWhatsApp={(msg) => openWhatsAppInquiry(msg)}
                  onJumpToCatalog={() => switchSection('products')}
                  variant="inline"
                  sectionTitle={
                    siteConfig.calculatorTitle ||
                    'مركز الطاقة الذكي — الحاسبة الهندسية والمستشار الذكي'
                  }
                  sectionSubtitle={siteConfig.calculatorSubtitle}
                />
              </div>
            </section>
          )}

          {/* SECTION 7: CONTACT, TWO OFFICES & SITE VISIT FORM */}
          {activeSection === 'contact' && (
            <section className="py-10 lg:py-14">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-6 space-y-6">
                  <div className="space-y-3">
                    <div className="text-xs font-bold text-[#f37021]">
                      {siteConfig.contactTag}
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black text-[#06294e] dark:text-white">
                      {siteConfig.contactTitle}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {siteConfig.contactSubtitle}
                    </p>
                  </div>

                  {siteConfig.contactEmail && siteConfig.contactEmail.trim() && (
                    <a
                      href={`mailto:${siteConfig.contactEmail.trim()}`}
                      className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#f37021]/60 rounded-2xl p-4 flex items-center justify-between gap-3 transition"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="text-[11px] font-bold text-[#f37021] flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 shrink-0" />
                          <span>البريد الإلكتروني الرسمي</span>
                        </div>
                        <div
                          dir="ltr"
                          className="font-mono text-xs sm:text-sm font-black text-[#06294e] dark:text-white truncate"
                        >
                          {siteConfig.contactEmail.trim()}
                        </div>
                      </div>
                      <ArrowUpLeft className="w-4 h-4 text-slate-400 shrink-0" />
                    </a>
                  )}

                  <div className="space-y-3">
                    <div className="text-xs font-black text-[#06294e] dark:text-slate-300">
                      {siteConfig.officesTitle || 'مكاتبنا ومراكز الخدمة'}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {officesList.map((office) => {
                        const officePhone = (office.whatsappNumber || office.phone || '').trim() || primaryPhone;
                        return (
                          <div
                            key={office.id}
                            className="bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 flex flex-col justify-between"
                          >
                            <div className="space-y-2.5">
                              <span className="text-xs font-bold text-[#f37021] flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                <span>فرع معتمد</span>
                              </span>
                              <div className="font-black text-[#06294e] dark:text-white text-base">
                                {office.name}
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-400">
                                {office.address}
                              </div>
                              {office.hours && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5 text-[#f37021] shrink-0" />
                                  <span>{office.hours}</span>
                                </div>
                              )}
                              <a
                                href={`tel:${officePhone.replace(/[^\d+]/g, '')}`}
                                className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#06294e] dark:text-amber-300 hover:text-[#f37021] transition"
                              >
                                <Phone className="w-3.5 h-3.5 shrink-0" />
                                <span dir="ltr">{officePhone}</span>
                              </a>
                            </div>

                            <div className="pt-2">
                              <a
                                href={buildWhatsAppUrl(
                                  officePhone,
                                  `السلام عليكم ${company.companyNameAr} (${office.name})، أود الاستفسار عن أنظمة الطاقة الشمسية.`
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                              >
                                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>تواصل عبر واتساب</span>
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Contact Request Form */}
                <div className="lg:col-span-6 bg-[#f8fafc] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-5">
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-[#f37021] flex items-center gap-1.5">
                      <ClipboardCheck className="w-4 h-4" />
                      <span>نموذج طلب معاينة أو عرض سعر رسمي</span>
                    </div>
                    <h3 className="text-xl font-black text-[#06294e] dark:text-white">
                      أرسل بيانات مشروعك الآن
                    </h3>
                  </div>

                  <form onSubmit={handleVisitFormSubmit} className="space-y-3.5 text-xs sm:text-sm">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="visit-name"
                          className="block text-xs text-slate-700 dark:text-slate-300 font-semibold mb-1"
                        >
                          الاسم الكريم *
                        </label>
                        <input
                          id="visit-name"
                          type="text"
                          required
                          value={visitName}
                          onChange={(e) => setVisitName(e.target.value)}
                          placeholder="الاسم الكامل"
                          className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5 text-slate-900 dark:text-white text-xs focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="visit-phone"
                          className="block text-xs text-slate-700 dark:text-slate-300 font-semibold mb-1"
                        >
                          رقم هاتفك للتواصل *
                        </label>
                        <input
                          id="visit-phone"
                          type="tel"
                          required
                          value={visitPhone}
                          onChange={(e) => setVisitPhone(e.target.value)}
                          placeholder="059XXXXXXX"
                          className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5 text-slate-900 dark:text-white text-xs font-mono focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="visit-company"
                        className="block text-xs text-slate-700 dark:text-slate-300 font-semibold mb-1"
                      >
                        المدينة / الموقع أو اسم المنشأة (اختياري)
                      </label>
                      <input
                        id="visit-company"
                        type="text"
                        value={visitCompany}
                        onChange={(e) => setVisitCompany(e.target.value)}
                        placeholder="مثال: الخليل / السموع / دورا — منزل أو مصنع"
                        className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5 text-slate-900 dark:text-white text-xs focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="visit-notes"
                        className="block text-xs text-slate-700 dark:text-slate-300 font-semibold mb-1"
                      >
                        تفاصيل الطلب أو قيمة الفاتورة الشهرية للكهرباء
                      </label>
                      <textarea
                        id="visit-notes"
                        rows={3}
                        value={visitNotes}
                        onChange={(e) => setVisitNotes(e.target.value)}
                        placeholder="اكتب نوع النظام المطلوب أو طبيعة الأحمال..."
                        className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5 text-slate-900 dark:text-white text-xs focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021]"
                      />
                    </div>

                    {visitFeedback && (
                      <div
                        className={`p-3 rounded-lg text-xs font-bold flex items-start gap-2 ${
                          visitFeedback.type === 'ok'
                            ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                            : 'bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-200'
                        }`}
                      >
                        {visitFeedback.type === 'ok' && (
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        )}
                        <span>{visitFeedback.text}</span>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                      <button
                        type="submit"
                        disabled={visitSubmitting}
                        className="flex-1 py-3 px-4 rounded-lg bg-[#f37021] hover:bg-[#d95d14] disabled:opacity-60 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition"
                      >
                        {visitSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>إرسال الطلب للفريق الهندسي</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openWhatsAppInquiry(
                            [
                              `السلام عليكم، طلب معاينة عبر موقع ${company.companyNameAr}`,
                              visitName ? `الاسم: ${visitName}` : '',
                              visitPhone ? `الهاتف: ${visitPhone}` : '',
                              visitCompany ? `الموقع/المنشأة: ${visitCompany}` : '',
                              visitNotes ? `التفاصيل: ${visitNotes}` : '',
                            ]
                              .filter(Boolean)
                              .join('\n')
                          )
                        }
                        className="py-3 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition whitespace-nowrap"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>إرسال واتساب</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </section>
          )}
        </main>

        {/* Quiet Dark Navy Footer */}
        <footer className="bg-[#06294e] dark:bg-slate-950 border-t border-[#0b396b] dark:border-slate-900 py-8 text-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-6 text-xs">
            <div className="flex items-center gap-3.5 text-right">
              <RawafidLogo
                variant="header"
                width={68}
                height={44}
                customSrc={company.logoDataUrl || undefined}
              />
              <div className="space-y-1">
                <div className="font-bold text-white">
                  © {new Date().getFullYear()} {company.companyNameAr || COMPANY_INFO.nameAr}
                </div>
                <div className="text-[11px] text-slate-300">
                  {siteConfig.footerNote || 'الخليل — فلسطين · وكلاء Deye & Jinko المعتمدون'}
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-slate-300">
                  <a
                    href={buildWhatsAppUrl(primaryPhone, `السلام عليكم ${company.companyNameAr}`)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200 font-mono transition"
                  >
                    <MessageCircle className="w-3 h-3 shrink-0" />
                    <span dir="ltr">{primaryPhone}</span>
                  </a>
                  {siteConfig.contactEmail && siteConfig.contactEmail.trim() && (
                    <a
                      href={`mailto:${siteConfig.contactEmail.trim()}`}
                      className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-mono transition"
                    >
                      <Mail className="w-3 h-3 shrink-0" />
                      <span dir="ltr">{siteConfig.contactEmail.trim()}</span>
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4">
              {HEADER_NAV_LINKS.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => switchSection(link.id)}
                  className={`transition ${
                    activeSection === link.id
                      ? 'text-[#ff944d] font-bold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {link.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => switchSection('calculator')}
                className="text-slate-300 hover:text-white transition"
              >
                الحاسبة الهندسية
              </button>
              <button
                type="button"
                onClick={() => setPublicTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 font-semibold flex items-center gap-1.5 transition"
              >
                {publicTheme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span>الوضع النهاري</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5" />
                    <span>الوضع الليلي</span>
                  </>
                )}
              </button>
              {!previewMode && (
                <button
                  type="button"
                  onClick={handlePrimaryAuthCta}
                  className="text-white hover:text-[#ffb07a] transition font-bold"
                >
                  {isAuthorizedTeamMember ? 'دخول لوحة الإدارة' : 'بوابة الإدارة (Google)'}
                </button>
              )}
            </div>
          </div>
        </footer>

        {/* Compact Floating Inquiry Bag Trigger OR Quick Mobile WhatsApp CTA */}
        {totalInquiryQty > 0 && !inquiryDrawerOpen ? (
          <button
            type="button"
            onClick={() => setInquiryDrawerOpen(true)}
            className="fixed bottom-4 left-4 z-40 min-h-[48px] px-4 py-3 rounded-xl bg-[#f37021] hover:bg-[#d95d14] text-white text-xs font-black shadow-xl flex items-center gap-2 transition"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>قائمة الاستفسار</span>
            <span className="font-mono tabular-nums bg-[#06294e] text-white px-2 py-0.5 rounded">
              {totalInquiryQty}
            </span>
          </button>
        ) : (
          !smartCenterOpen &&
          !inquiryDrawerOpen && (
            <button
              type="button"
              onClick={() =>
                openWhatsAppInquiry(
                  `السلام عليكم، أود الاستفسار عن منظومات الطاقة الشمسية لدى ${company.companyNameAr || COMPANY_INFO.nameAr}`
                )
              }
              aria-label="تواصل عبر واتساب"
              className="no-print sm:hidden fixed bottom-4 left-4 z-40 min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-xl flex items-center gap-1.5 border border-white/20 transition"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>واتساب</span>
            </button>
          )
        )}

        {/* Slide-Over Inquiry List Drawer */}
        <PublicInquiryDrawer
          open={inquiryDrawerOpen}
          onClose={() => setInquiryDrawerOpen(false)}
          items={inquiryItems}
          onUpdateQty={updateInquiryQty}
          onRemoveItem={removeInquiryItem}
          onClearItems={() => setInquiryItems([])}
          onSendWhatsApp={handleSendDrawerWhatsApp}
        />

        {/* Floating Smart Energy Center Launcher & Panel (Public Only) */}
        <SmartEnergyCenter
          snapshot={snapshot}
          isOpen={smartCenterOpen}
          onOpen={() => setSmartCenterOpen(true)}
          onClose={() => setSmartCenterOpen(false)}
          calcState={smartCalcState}
          onChangeCalcState={setSmartCalcState}
          activeTab={smartCenterTab}
          onChangeTab={setSmartCenterTab}
          consultationResult={smartConsultationResult}
          onChangeConsultationResult={setSmartConsultationResult}
          questionText={smartQuestionText}
          onChangeQuestionText={setSmartQuestionText}
          onSendWhatsApp={(msg) => openWhatsAppInquiry(msg)}
          onJumpToCatalog={() => switchSection('products')}
        />

        {/* Staff & Management Google Authentication Modal */}
        {!previewMode && loginModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-[#06294e]/75 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="تسجيل دخول الإدارة عبر Google"
          >
            <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 shadow-2xl space-y-5 text-center relative">
              <button
                type="button"
                onClick={() => setLoginModalOpen(false)}
                className="absolute top-4 left-4 p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#06294e] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                aria-label="إغلاق نافذة تسجيل الدخول"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex justify-center pt-1">
                <RawafidLogo
                  variant="full"
                  width={120}
                  height={76}
                  customSrc={company.logoDataUrl || undefined}
                />
              </div>

              {isAuthenticated && profile ? (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-black text-[#06294e] dark:text-white">
                      {profile.displayName}
                    </h2>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400" dir="ltr">
                      {profile.email}
                    </p>
                  </div>

                  {isAuthorizedTeamMember ? (
                    <button
                      type="button"
                      onClick={() => {
                        setLoginModalOpen(false);
                        onEnterAdminPortal?.();
                      }}
                      className="w-full py-3 px-4 rounded-lg bg-[#06294e] hover:bg-[#0b396b] text-white font-black text-sm flex items-center justify-center gap-2 transition"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>الدخول إلى لوحة الإدارة</span>
                    </button>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold leading-relaxed">
                      {profile.status === 'disabled'
                        ? 'هذا الحساب معطّل حالياً من قبل الإدارة. يرجى التواصل مع مدير النظام الرئيسي.'
                        : 'هذا الحساب غير مضاف إلى قائمة الموظفين المصرح لهم بالوصول إلى لوحة الإدارة.'}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      await logout();
                      setLoginModalOpen(false);
                    }}
                    className="w-full py-2.5 px-4 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>تسجيل الخروج</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-black text-[#06294e] dark:text-white flex items-center justify-center gap-2">
                      <Lock className="w-4 h-4 text-[#f37021]" />
                      <span>بوابة الإدارة وفريق العمل</span>
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      يتم تسجيل الدخول حصرياً عبر حساب Google المعتمد للإدارة والأعضاء المخوّلين.
                    </p>
                  </div>

                  <AuthErrorAlert variant="auto" />

                  <button
                    type="button"
                    disabled={isSigningIn}
                    onClick={() => void signInWithGoogle()}
                    className="w-full py-3 px-4 rounded-lg bg-[#f37021] hover:bg-[#d95d14] disabled:opacity-60 text-white font-black text-sm flex items-center justify-center gap-2 transition"
                  >
                    {isSigningIn ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <LogIn className="w-4 h-4" />
                    )}
                    <span>تسجيل الدخول عبر Google</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
    </MotionConfig>
  );
};
