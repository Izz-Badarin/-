import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FolderKanban,
  Globe,
  ImagePlus,
  Inbox,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  Package,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAppSettings } from '../contexts/SettingsContext';
import {
  CURATED_PUBLIC_SOLAR_SYSTEMS,
  DEFAULT_INQUIRY_RECIPIENT_EMAILS,
  DEFAULT_PUBLIC_CERTIFICATIONS,
  DEFAULT_PUBLIC_FAQS,
  DEFAULT_PUBLIC_OFFICES,
  DEFAULT_PUBLIC_SITE_CONFIG,
  DEFAULT_PUBLIC_STATS,
  DEFAULT_PUBLIC_TESTIMONIALS,
  DEFAULT_PUBLIC_VALUES,
  PublicInquiryRecord,
  buildPublicShowcaseSnapshot,
  deletePublicInquiry,
  fetchAdminInquiries,
  publishPublicShowcase,
  sanitizePublicSiteConfig,
  updatePublicInquiryStatus,
} from '../services/publicCatalogSync';
import {
  Product,
  Project,
  ProjectStatus,
  PublicAdvantageConfig,
  PublicAgencyConfig,
  PublicCertificationConfig,
  PublicCustomSectionConfig,
  PublicFaqConfig,
  PublicHeroSlideConfig,
  PublicInquiryStatus,
  PublicOfficeConfig,
  PublicServiceCardConfig,
  PublicSiteConfig,
  PublicStatConfig,
  PublicTestimonialConfig,
  PublicValueConfig,
  SolarSystemPackage,
  EnergySettings,
} from '../types';
import { compressImageFileToDataUrl, isSvgFallbackImage } from '../utils/imageCompress';
import { getCategoryFallbackImage } from '../utils/productThumbnails';
import { autoFetchBestProductImage, ProductImageManager } from './ProductImageManager';
import { PublicSectionId, PublicShowcaseLanding } from './PublicShowcaseLanding';
import sysResidentialImg from '../assets/images/solar_system_residential_1795966109946.jpg';
import sysCommercialImg from '../assets/images/solar_system_commercial_1795966109763.jpg';
import sysAgriculturalImg from '../assets/images/solar_system_agricultural_1795966109492.jpg';

export type PublicAdminSubTab =
  | 'hero'
  | 'services'
  | 'products'
  | 'systems'
  | 'projects'
  | 'inquiries';

function getSystemSectorFallbackImage(audience?: SolarSystemPackage['targetAudience']): string {
  if (audience === 'تجاري') return sysCommercialImg;
  if (audience === 'زراعي') return sysAgriculturalImg;
  return sysResidentialImg;
}

interface PublicSiteAdminViewProps {
  products: Product[];
  solarSystems: SolarSystemPackage[];
  projects: Project[];
  onAddProduct: (prod: Product) => void;
  onUpdateProduct: (prod: Product) => void;
  onDeleteProduct: (id: string) => void;
  onAddSolarSystem: (sys: SolarSystemPackage) => void;
  onUpdateSolarSystem: (sys: SolarSystemPackage) => void;
  onDeleteSolarSystem: (id: string) => void;
  onAddProject: (proj: Project) => void;
  onUpdateProject: (proj: Project) => void;
  onDeleteProject: (id: string) => void;
  energySettings?: EnergySettings;
}

const PRODUCT_CATEGORIES: Array<{ value: Product['category']; label: string }> = [
  { value: 'panels', label: 'ألواح شمسية' },
  { value: 'inverters', label: 'انفرترات وعواكس' },
  { value: 'batteries', label: 'بطاريات تخزين' },
  { value: 'wind', label: 'توربينات رياح' },
  { value: 'breakers', label: 'قواطع وحماية' },
  { value: 'cables', label: 'كوابل وتمديدات' },
  { value: 'mounting', label: 'هياكل تثبيت' },
  { value: 'accessories', label: 'ملحقات وإكسسوارات' },
];

const PROJECT_STATUS_OPTIONS: Array<{ value: Exclude<ProjectStatus, 'canceled'>; label: string }> = [
  { value: 'survey', label: 'معاينة ودراسة هندسية' },
  { value: 'quotation', label: 'اعتماد التصميم الهندسي' },
  { value: 'active', label: 'قيد التنفيذ الميداني' },
  { value: 'installed', label: 'منفّذ ومشغّل بالكامل' },
  { value: 'warranty', label: 'تحت الكفالة والمتابعة' },
];

function mapPreviewSectionToAdminTab(sec: PublicSectionId): PublicAdminSubTab {
  switch (sec) {
    case 'services':
    case 'calculator':
    case 'contact':
      return 'services';
    case 'products':
      return 'products';
    case 'systems':
      return 'systems';
    case 'projects':
      return 'projects';
    case 'home':
    default:
      return 'hero';
  }
}

function mapAdminTabToPreviewSection(tab: PublicAdminSubTab): PublicSectionId {
  switch (tab) {
    case 'services':
      return 'services';
    case 'products':
      return 'products';
    case 'systems':
      return 'systems';
    case 'projects':
      return 'projects';
    case 'inquiries':
      return 'contact';
    case 'hero':
    default:
      return 'home';
  }
}

export const PublicSiteAdminView: React.FC<PublicSiteAdminViewProps> = ({
  products,
  solarSystems,
  projects,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onAddSolarSystem,
  onUpdateSolarSystem,
  onDeleteSolarSystem,
  onAddProject,
  onUpdateProject,
  onDeleteProject,
  energySettings,
}) => {
  const { isSuperAdmin } = useAuth();
  const { settings, updateSettings, settingsSyncError, flushSettingsSave } = useAppSettings();

  const [subTab, setSubTab] = useState<PublicAdminSubTab>('hero');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmResetDefaults, setConfirmResetDefaults] = useState(false);

  // Product Editor state
  const [productSearch, setProductSearch] = useState('');
  const [productCatFilter, setProductCatFilter] = useState<'all' | Product['category']>('all');
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [productForm, setProductForm] = useState({
    name: '',
    category: 'panels' as Product['category'],
    brand: '',
    model: '',
    sku: '',
    unit: 'قطعة',
    stockQty: 10,
    minLimit: 2,
    specs: '',
    imageUrl: '',
    thumbnailUrl: undefined as string | undefined,
    galleryImages: [] as string[],
  });
  const [bulkProductImgState, setBulkProductImgState] = useState<{
    running: boolean;
    done: number;
    total: number;
  }>({ running: false, done: 0, total: 0 });
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState<string | null>(null);
  const [confirmDeleteInqId, setConfirmDeleteInqId] = useState<string | null>(null);

  // System Editor state
  const [editingSystemId, setEditingSystemId] = useState<string | null>(null);
  const [isAddingSystem, setIsAddingSystem] = useState(false);
  const [systemForm, setSystemForm] = useState({
    name: '',
    capacityKW: 10,
    targetAudience: 'سكني' as SolarSystemPackage['targetAudience'],
    warrantyYears: 25,
    description: '',
    componentsText: '',
    imageUrl: '',
  });
  const [confirmDeleteSysId, setConfirmDeleteSysId] = useState<string | null>(null);
  const [viewingSystem, setViewingSystem] = useState<(SolarSystemPackage & { isErp?: boolean }) | null>(null);

  // Project Editor state
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [isAddingProject, setIsAddingProject] = useState(false);
  const [projectForm, setProjectForm] = useState({
    projectName: '',
    status: 'installed' as Exclude<ProjectStatus, 'canceled'>,
    assignedEngineer: '',
    startDate: new Date().toISOString().split('T')[0],
    notes: '',
    sitePhotos: [] as string[],
  });
  const [confirmDeleteProjId, setConfirmDeleteProjId] = useState<string | null>(null);

  // Customer Inquiries & Email Delivery state
  const [inquiries, setInquiries] = useState<PublicInquiryRecord[]>([]);
  const [inquiriesLoading, setInquiriesLoading] = useState(false);
  const [inquiriesError, setInquiriesError] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<{ configured: boolean; provider: string }>({
    configured: false,
    provider: 'none',
  });
  const [serverInquiryRecipients, setServerInquiryRecipients] = useState<string[]>([]);
  const [newInquiryEmail, setNewInquiryEmail] = useState('');

  const loadInquiries = useCallback(async (silent = false) => {
    if (!silent) {
      setInquiriesLoading(true);
      setInquiriesError(null);
    }
    try {
      const res = await fetchAdminInquiries();
      setInquiries(res.inquiries);
      setEmailStatus({ configured: res.emailConfigured, provider: res.provider });
      if (Array.isArray(res.inquiryRecipients) && res.inquiryRecipients.length > 0) {
        setServerInquiryRecipients(res.inquiryRecipients);
      }
    } catch (err: any) {
      if (!silent) {
        setInquiriesError(err?.message || 'تعذر تحميل سجل طلبات الزبائن حالياً.');
      }
    } finally {
      if (!silent) {
        setInquiriesLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadInquiries(subTab !== 'inquiries');
  }, [subTab, loadInquiries]);

  const siteConfig = useMemo(
    () =>
      sanitizePublicSiteConfig(
        settings.publicSiteConfig || DEFAULT_PUBLIC_SITE_CONFIG,
        true,
        true,
        true
      ),
    [settings.publicSiteConfig]
  );

  const patchSiteConfig = (patch: Partial<PublicSiteConfig>) => {
    const next: PublicSiteConfig = {
      ...siteConfig,
      ...patch,
    };
    updateSettings({ publicSiteConfig: next });
  };

  const liveSnapshot = useMemo(
    () =>
      buildPublicShowcaseSnapshot({
        workspaceId: 'default',
        settings,
        products,
        solarSystems,
        projects,
        energySettings,
      }),
    [settings, products, solarSystems, projects, energySettings]
  );

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  const handlePublishNow = async () => {
    setIsPublishing(true);
    try {
      const settingsSaved = await flushSettingsSave();
      const result = await publishPublicShowcase(liveSnapshot, siteConfig.inquiryEmails);
      if (result.ok && settingsSaved) {
        notify('ok', 'تم حفظ ونشر جميع تعديلات الموقع الخارجي بنجاح.');
      } else if (result.ok) {
        notify('err', 'تم تحديث العرض العام، لكن تعذر تثبيت مسودة الإعدادات في السحابة.');
      } else {
        notify('err', result.error || 'تعذر حفظ ونشر تعديلات الموقع الخارجي.');
      }
    } catch {
      notify('err', 'تعذر إرسال التحديث حالياً.');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleResetSiteDefaults = () => {
    updateSettings({ publicSiteConfig: { ...DEFAULT_PUBLIC_SITE_CONFIG } });
    setConfirmResetDefaults(false);
    notify('ok', 'تمت استعادة النصوص والإعدادات الافتراضية للموقع الخارجي.');
  };

  const handleUploadSiteImage = async (
    file: File,
    onDone: (dataUrl: string) => void,
    maxDim = 720,
    maxChars = 75_000
  ) => {
    try {
      const compressed = await compressImageFileToDataUrl(file, maxDim, maxChars);
      onDone(compressed);
      notify('ok', 'تم تحميل وضغط الصورة بنجاح.');
    } catch (err: any) {
      notify('err', err?.message || 'تعذر معالجة الصورة المختارة.');
    }
  };

  // Toggle hidden ID helper
  const toggleHiddenId = (
    key: 'hiddenProductIds' | 'hiddenSystemIds' | 'hiddenProjectIds',
    id: string
  ) => {
    const current = new Set(siteConfig[key] || []);
    if (current.has(id)) {
      current.delete(id);
    } else {
      current.add(id);
    }
    patchSiteConfig({ [key]: Array.from(current) });
  };

  // Toggle out-of-stock status helper for public catalog
  const toggleOutOfStockProduct = (productId: string) => {
    const current = new Set(siteConfig.outOfStockProductIds || []);
    if (current.has(productId)) {
      current.delete(productId);
      notify('ok', 'تمت إعادة المنتج كمتوفر في المعرض الخارجي.');
    } else {
      current.add(productId);
      notify('ok', 'تم وسم المنتج بـ "غير متوفر حالياً بالمخزن" في المعرض الخارجي.');
    }
    patchSiteConfig({ outOfStockProductIds: Array.from(current) });
  };

  // Values helpers
  const valuesList: PublicValueConfig[] =
    siteConfig.values && siteConfig.values.length > 0
      ? siteConfig.values
      : DEFAULT_PUBLIC_VALUES;

  const updateValueItem = (idx: number, patch: Partial<PublicValueConfig>) => {
    const next = valuesList.map((val, i) => (i === idx ? { ...val, ...patch } : val));
    patchSiteConfig({ values: next });
  };

  const addValueItem = () => {
    if (valuesList.length >= 8) return;
    patchSiteConfig({
      values: [
        ...valuesList,
        { id: `val-${Date.now()}`, title: 'قيمة مضافة', description: 'وصف مختصر للقيمة' },
      ],
    });
  };

  const removeValueItem = (idx: number) => {
    if (valuesList.length <= 1) return;
    patchSiteConfig({ values: valuesList.filter((_, i) => i !== idx) });
  };

  // Service Cards helpers
  const serviceCards: PublicServiceCardConfig[] =
    siteConfig.servicesCards && siteConfig.servicesCards.length > 0
      ? siteConfig.servicesCards
      : DEFAULT_PUBLIC_SITE_CONFIG.servicesCards || [];

  const updateServiceCard = (idx: number, patch: Partial<PublicServiceCardConfig>) => {
    const next = serviceCards.map((card, i) => (i === idx ? { ...card, ...patch } : card));
    patchSiteConfig({ servicesCards: next });
  };

  const addServiceCard = () => {
    if (serviceCards.length >= 8) return;
    const nextNum = serviceCards.length + 1;
    patchSiteConfig({
      servicesCards: [
        ...serviceCards,
        {
          id: `svc-${Date.now()}`,
          tag: `0${nextNum}. خدمة جديدة`,
          title: 'عنوان الخدمة الجديدة',
          description: 'وصف موجز للخدمة ومزاياها الهندسية.',
        },
      ],
    });
  };

  const removeServiceCard = (idx: number) => {
    if (serviceCards.length <= 1) return;
    patchSiteConfig({ servicesCards: serviceCards.filter((_, i) => i !== idx) });
  };

  // Offices helpers
  const officesList: PublicOfficeConfig[] =
    siteConfig.offices && siteConfig.offices.length > 0
      ? siteConfig.offices
      : DEFAULT_PUBLIC_OFFICES;

  const updateOffice = (idx: number, patch: Partial<PublicOfficeConfig>) => {
    const next = officesList.map((off, i) => (i === idx ? { ...off, ...patch } : off));
    patchSiteConfig({ offices: next });
  };

  const addOffice = () => {
    if (officesList.length >= 6) return;
    patchSiteConfig({
      offices: [
        ...officesList,
        {
          id: `off-${Date.now()}`,
          name: 'مكتب جديد',
          address: 'الخليل — فلسطين',
          phone: '059',
          whatsappNumber: '059',
          hours: 'السبت – الخميس · 8:30 صباحاً – 5:00 مساءً',
        },
      ],
    });
  };

  const removeOffice = (idx: number) => {
    if (officesList.length <= 1) return;
    patchSiteConfig({ offices: officesList.filter((_, i) => i !== idx) });
  };

  // Recipient Emails helpers
  const inquiryEmailsList: string[] =
    siteConfig.inquiryEmails && siteConfig.inquiryEmails.length > 0
      ? siteConfig.inquiryEmails
      : serverInquiryRecipients.length > 0
        ? serverInquiryRecipients
        : DEFAULT_INQUIRY_RECIPIENT_EMAILS;

  const handleAddInquiryEmail = () => {
    const normalized = newInquiryEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      notify('err', 'يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }
    if (inquiryEmailsList.includes(normalized)) {
      notify('err', 'البريد الإلكتروني مضاف مسبقاً.');
      return;
    }
    if (inquiryEmailsList.length >= 6) {
      notify('err', 'الحد الأقصى 6 عناوين بريدية لاستقبال الطلبات.');
      return;
    }
    patchSiteConfig({ inquiryEmails: [...inquiryEmailsList, normalized] });
    setNewInquiryEmail('');
    notify('ok', 'تمت إضافة البريد الإلكتروني، اضغط "حفظ ونشر التعديلات" لتفعيله فوراً.');
  };

  const handleRemoveInquiryEmail = (email: string) => {
    if (inquiryEmailsList.length <= 1) {
      notify('err', 'يجب الإبقاء على بريد إلكتروني واحد على الأقل لاستلام الطلبات.');
      return;
    }
    patchSiteConfig({ inquiryEmails: inquiryEmailsList.filter((e) => e !== email) });
  };

  // Agencies helpers
  const agencies: PublicAgencyConfig[] =
    siteConfig.agencies && siteConfig.agencies.length > 0
      ? siteConfig.agencies
      : DEFAULT_PUBLIC_SITE_CONFIG.agencies || [];

  const updateAgency = (idx: number, patch: Partial<PublicAgencyConfig>) => {
    const next = agencies.map((ag, i) => (i === idx ? { ...ag, ...patch } : ag));
    patchSiteConfig({ agencies: next });
  };

  const addAgency = () => {
    if (agencies.length >= 8) return;
    patchSiteConfig({ agencies: [...agencies, { name: 'وكالة جديدة', note: 'وصف مختصر' }] });
  };

  const removeAgency = (idx: number) => {
    if (agencies.length <= 1) return;
    patchSiteConfig({ agencies: agencies.filter((_, i) => i !== idx) });
  };

  // Advantages helpers
  const advantages: PublicAdvantageConfig[] =
    siteConfig.advantages && siteConfig.advantages.length > 0
      ? siteConfig.advantages
      : DEFAULT_PUBLIC_SITE_CONFIG.advantages || [];

  const updateAdvantage = (idx: number, patch: Partial<PublicAdvantageConfig>) => {
    const next = advantages.map((adv, i) => (i === idx ? { ...adv, ...patch } : adv));
    patchSiteConfig({ advantages: next });
  };

  // Credibility section helpers (Stats, Certifications, Testimonials, FAQs)
  const statsList: PublicStatConfig[] =
    siteConfig.stats && siteConfig.stats.length > 0 ? siteConfig.stats : DEFAULT_PUBLIC_STATS;
  const updateStat = (idx: number, patch: Partial<PublicStatConfig>) => {
    patchSiteConfig({ stats: statsList.map((s, i) => (i === idx ? { ...s, ...patch } : s)) });
  };

  const certsList: PublicCertificationConfig[] =
    siteConfig.certifications && siteConfig.certifications.length > 0
      ? siteConfig.certifications
      : DEFAULT_PUBLIC_CERTIFICATIONS;
  const updateCert = (idx: number, patch: Partial<PublicCertificationConfig>) => {
    patchSiteConfig({
      certifications: certsList.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    });
  };

  const testimonialsList: PublicTestimonialConfig[] =
    siteConfig.testimonials && siteConfig.testimonials.length > 0
      ? siteConfig.testimonials
      : DEFAULT_PUBLIC_TESTIMONIALS;
  const updateTestimonial = (idx: number, patch: Partial<PublicTestimonialConfig>) => {
    patchSiteConfig({
      testimonials: testimonialsList.map((t, i) => (i === idx ? { ...t, ...patch } : t)),
    });
  };
  const addTestimonial = () => {
    if (testimonialsList.length >= 8) return;
    patchSiteConfig({
      testimonials: [
        ...testimonialsList,
        {
          id: `test-${Date.now()}`,
          author: 'عميل — محافظة الخليل',
          sector: 'سكني / تجاري',
          quote: 'تجربة ممتازة وجودة تنفيذ عالية.',
        },
      ],
    });
  };
  const removeTestimonial = (idx: number) => {
    if (testimonialsList.length <= 1) return;
    patchSiteConfig({ testimonials: testimonialsList.filter((_, i) => i !== idx) });
  };

  const faqsList: PublicFaqConfig[] =
    siteConfig.faqs && siteConfig.faqs.length > 0 ? siteConfig.faqs : DEFAULT_PUBLIC_FAQS;
  const updateFaq = (idx: number, patch: Partial<PublicFaqConfig>) => {
    patchSiteConfig({ faqs: faqsList.map((f, i) => (i === idx ? { ...f, ...patch } : f)) });
  };
  const addFaq = () => {
    if (faqsList.length >= 12) return;
    patchSiteConfig({
      faqs: [
        ...faqsList,
        { id: `faq-${Date.now()}`, question: 'سؤال شائع جديد؟', answer: 'الإجابة الهندسية الوافية.' },
      ],
    });
  };
  const removeFaq = (idx: number) => {
    if (faqsList.length <= 1) return;
    patchSiteConfig({ faqs: faqsList.filter((_, i) => i !== idx) });
  };

  // Hero Slider helpers
  const heroSlidesList: PublicHeroSlideConfig[] = siteConfig.heroSlides || [];
  const addHeroSlide = () => {
    if (heroSlidesList.length >= 6) return;
    patchSiteConfig({
      heroSlides: [
        ...heroSlidesList,
        {
          id: `slide-${Date.now()}`,
          badge: 'حلول طاقة متجددة متكاملة',
          title: siteConfig.heroTitle || 'شركة الروافد لحلول الطاقة البديلة',
          subtitle: siteConfig.heroSubtitle || 'تصميم وتنفيذ أنظمة الطاقة الشمسية وتخزين الليثيوم للمنازل والمصانع والمزارع.',
          caption: siteConfig.heroImageCaption || 'محطة طاقة شمسية — الخليل',
          imageUrl: siteConfig.heroImageUrl || '',
          ctaLabel: siteConfig.heroPrimaryCta || 'اطلب معاينة وعرض سعر',
          targetSection: 'contact',
        },
      ],
    });
  };
  const updateHeroSlide = (idx: number, patch: Partial<PublicHeroSlideConfig>) => {
    patchSiteConfig({
      heroSlides: heroSlidesList.map((sl, i) => (i === idx ? { ...sl, ...patch } : sl)),
    });
  };
  const removeHeroSlide = (idx: number) => {
    patchSiteConfig({
      heroSlides: heroSlidesList.filter((_, i) => i !== idx),
    });
  };

  // Custom Homepage Sections & Visibility helpers
  const customSectionsList: PublicCustomSectionConfig[] = siteConfig.customSections || [];
  const addCustomSection = () => {
    if (customSectionsList.length >= 8) return;
    patchSiteConfig({
      customSections: [
        ...customSectionsList,
        {
          id: `csec-${Date.now()}`,
          tag: 'قسم مخصص',
          title: 'عرض أو خدمة إضافية من شركة الروافد',
          body: 'اكتب هنا تفاصيل العرض أو المشروع أو المعلومة الهندسية التي ترغب بإظهارها في الصفحة الرئيسية.',
          ctaLabel: 'تواصل معنا',
          targetSection: 'contact',
          placement: 'after_services',
          imageUrl: '',
        },
      ],
    });
  };
  const updateCustomSection = (idx: number, patch: Partial<PublicCustomSectionConfig>) => {
    patchSiteConfig({
      customSections: customSectionsList.map((sec, i) => (i === idx ? { ...sec, ...patch } : sec)),
    });
  };
  const removeCustomSection = (idx: number) => {
    patchSiteConfig({
      customSections: customSectionsList.filter((_, i) => i !== idx),
    });
  };

  const hiddenHomepageSections = useMemo(
    () => new Set(siteConfig.hiddenSectionIds || []),
    [siteConfig.hiddenSectionIds]
  );
  const toggleHomepageSectionVisibility = (secId: string) => {
    const next = new Set(hiddenHomepageSections);
    if (next.has(secId)) {
      next.delete(secId);
    } else {
      next.add(secId);
    }
    patchSiteConfig({ hiddenSectionIds: Array.from(next) });
  };

  // Managers helpers
  const updateManager = (idx: number, field: 'name' | 'phone', val: string) => {
    if (!isSuperAdmin) return;
    const next = settings.managers.map((m, i) => (i === idx ? { ...m, [field]: val } : m));
    updateSettings({ managers: next });
  };

  const addManager = () => {
    if (!isSuperAdmin || settings.managers.length >= 6) return;
    updateSettings({ managers: [...settings.managers, { name: 'مسؤول مبيعات', phone: '059' }] });
  };

  const removeManager = (idx: number) => {
    if (!isSuperAdmin || settings.managers.length <= 1) return;
    updateSettings({ managers: settings.managers.filter((_, i) => i !== idx) });
  };

  // Products CRUD
  const missingProductImages = useMemo(
    () => products.filter((p) => !p.imageUrl || isSvgFallbackImage(p.imageUrl)),
    [products]
  );

  const openAddProduct = () => {
    setEditingProductId(null);
    setProductForm({
      name: '',
      category: 'panels',
      brand: '',
      model: '',
      sku: '',
      unit: 'قطعة',
      stockQty: 10,
      minLimit: 2,
      specs: '',
      imageUrl: '',
      thumbnailUrl: undefined,
      galleryImages: [],
    });
    setIsAddingProduct(true);
  };

  const openEditProduct = (prod: Product) => {
    setIsAddingProduct(false);
    setEditingProductId(prod.id);
    setProductForm({
      name: prod.name,
      category: prod.category,
      brand: prod.brand,
      model: prod.model,
      sku: prod.sku || '',
      unit: prod.unit,
      stockQty: prod.stockQty,
      minLimit: prod.minLimit,
      specs: prod.specs || '',
      imageUrl: prod.imageUrl || '',
      thumbnailUrl: prod.thumbnailUrl,
      galleryImages: Array.isArray(prod.galleryImages) ? prod.galleryImages : [],
    });
  };

  const handleBulkFetchProductImages = async () => {
    if (bulkProductImgState.running) return;
    const targets = missingProductImages.slice(0, 20);
    if (targets.length === 0) {
      notify('ok', 'جميع المنتجات تمتلك صوراً مخصصة بالفعل.');
      return;
    }
    setBulkProductImgState({ running: true, done: 0, total: targets.length });
    let foundCount = 0;
    for (let i = 0; i < targets.length; i += 1) {
      const prod = targets[i];
      const fetched = await autoFetchBestProductImage({
        name: prod.name,
        brand: prod.brand,
        model: prod.model,
        category: prod.category,
      });
      if (fetched.matchedOnline) {
        foundCount += 1;
        const existingGallery = Array.isArray(prod.galleryImages)
          ? prod.galleryImages.filter((g) => !isSvgFallbackImage(g))
          : [];
        onUpdateProduct({
          ...prod,
          imageUrl: fetched.imageUrl,
          thumbnailUrl: fetched.thumbnailUrl,
          galleryImages: Array.from(new Set([fetched.imageUrl, ...existingGallery])).slice(0, 6),
        });
      }
      setBulkProductImgState({ running: true, done: i + 1, total: targets.length });
    }
    setBulkProductImgState({ running: false, done: targets.length, total: targets.length });
    notify(
      'ok',
      foundCount > 0
        ? `تم جلب صور حقيقية لـ ${foundCount} منتج من الإنترنت. اضغط "حفظ ونشر التعديلات" لتحديث الموقع العام.`
        : 'لم تتوفر نتائج جديدة من الإنترنت؛ تم الإبقاء على الصور الافتراضية الاحترافية للفئة.'
    );
  };

  const handleSaveProductForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.name.trim()) {
      notify('err', 'يرجى إدخال اسم المنتج.');
      return;
    }
    const hasCustomPhoto = Boolean(
      productForm.imageUrl.trim() && !isSvgFallbackImage(productForm.imageUrl.trim())
    );
    const finalImg =
      productForm.imageUrl.trim() ||
      getCategoryFallbackImage(productForm.category, productForm.brand || productForm.name);
    const cleanGallery = Array.isArray(productForm.galleryImages)
      ? productForm.galleryImages.filter((g) => Boolean(g) && !isSvgFallbackImage(g)).slice(0, 6)
      : [];

    let savedProduct: Product | null = null;
    if (editingProductId) {
      const existing = products.find((p) => p.id === editingProductId);
      if (existing) {
        savedProduct = {
          ...existing,
          name: productForm.name.trim(),
          category: productForm.category,
          brand: productForm.brand.trim() || existing.brand || 'عام',
          model: productForm.model.trim() || existing.model || '-',
          sku: productForm.sku.trim() || existing.sku,
          unit: productForm.unit.trim() || 'قطعة',
          stockQty: Math.max(0, Number(productForm.stockQty) || 0),
          minLimit: Math.max(0, Number(productForm.minLimit) || 0),
          specs: productForm.specs.trim() || undefined,
          imageUrl: finalImg,
          thumbnailUrl: productForm.thumbnailUrl || undefined,
          galleryImages: cleanGallery,
        };
        onUpdateProduct(savedProduct);
        notify('ok', 'تم تحديث بيانات وصور المنتج في المستودع والموقع الخارجي.');
      }
      setEditingProductId(null);
    } else {
      savedProduct = {
        id: `prod-${Date.now()}`,
        name: productForm.name.trim(),
        category: productForm.category,
        brand: productForm.brand.trim() || 'الروافد',
        model: productForm.model.trim() || 'Standard',
        sku: productForm.sku.trim() || undefined,
        supplierName: 'مستودع الروافد',
        supplierPrice: 0,
        costPrice: 0,
        sellingPrice: 0,
        stockQty: Math.max(0, Number(productForm.stockQty) || 0),
        minLimit: Math.max(0, Number(productForm.minLimit) || 0),
        unit: productForm.unit.trim() || 'قطعة',
        serialNumbers: [],
        specs: productForm.specs.trim() || undefined,
        imageUrl: finalImg,
        thumbnailUrl: productForm.thumbnailUrl || undefined,
        galleryImages: cleanGallery,
      };
      onAddProduct(savedProduct);
      setIsAddingProduct(false);
      notify('ok', 'تمت إضافة المنتج الجديد ونشره في معرض المنتجات الخارجي (بدون سعر).');
    }

    if (savedProduct && !hasCustomPhoto) {
      const targetProd = savedProduct;
      void autoFetchBestProductImage({
        name: targetProd.name,
        brand: targetProd.brand,
        model: targetProd.model,
        category: targetProd.category,
      }).then((fetched) => {
        if (!fetched.matchedOnline) return;
        const nextGallery = Array.from(new Set([fetched.imageUrl, ...cleanGallery])).slice(0, 6);
        onUpdateProduct({
          ...targetProd,
          imageUrl: fetched.imageUrl,
          thumbnailUrl: fetched.thumbnailUrl,
          galleryImages: nextGallery,
        });
      });
    }
  };

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (productCatFilter !== 'all' && p.category !== productCatFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.model.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });
  }, [products, productSearch, productCatFilter]);

  // Systems merged list (ERP + Curated, respecting deletedSystemIds)
  const deletedSystemsSet = useMemo(
    () => new Set(siteConfig.deletedSystemIds || []),
    [siteConfig.deletedSystemIds]
  );

  const mergedSystems = useMemo(() => {
    const erpIds = new Set(solarSystems.map((s) => s.id));
    return [
      ...solarSystems.filter((s) => !deletedSystemsSet.has(s.id)).map((s) => ({ ...s, isErp: true })),
      ...CURATED_PUBLIC_SOLAR_SYSTEMS.filter((c) => !erpIds.has(c.id) && !deletedSystemsSet.has(c.id)).map((c) => ({
        ...c,
        price: 0,
        isErp: false,
      })),
    ];
  }, [solarSystems, deletedSystemsSet]);

  const handleDeleteAnySystem = (sys: { id: string; isErp: boolean; name: string }) => {
    if (sys.isErp) {
      onDeleteSolarSystem(sys.id);
    }
    const nextDeleted = Array.from(new Set([...(siteConfig.deletedSystemIds || []), sys.id]));
    patchSiteConfig({ deletedSystemIds: nextDeleted });
    setConfirmDeleteSysId(null);
    if (viewingSystem?.id === sys.id) setViewingSystem(null);
    notify('ok', `تم حذف منظومة "${sys.name}".`);
  };

  const handleDuplicateAnySystem = (sys: SolarSystemPackage) => {
    const newId = `sys-${Date.now()}`;
    const existingImg = siteConfig.systemImages?.[sys.id] || sys.imageUrl || '';
    const copy: SolarSystemPackage = {
      ...sys,
      id: newId,
      name: `${sys.name} (نسخة)`,
      price: sys.price || 0,
      isActive: true,
      ...(existingImg ? { imageUrl: existingImg } : {}),
    };
    onAddSolarSystem(copy);
    if (existingImg) {
      updateSystemImageOverride(newId, existingImg);
    }
    notify('ok', `تم نسخ منظومة "${sys.name}" كباقة جديدة قابلة للتعديل.`);
  };

  const openAddSystem = () => {
    setEditingSystemId(null);
    setSystemForm({
      name: '',
      capacityKW: 10,
      targetAudience: 'سكني',
      warrantyYears: 25,
      description: '',
      componentsText: '',
      imageUrl: '',
    });
    setIsAddingSystem(true);
  };

  const openEditSystem = (sys: SolarSystemPackage) => {
    setIsAddingSystem(false);
    setEditingSystemId(sys.id);
    const existingImg = siteConfig.systemImages?.[sys.id] || sys.imageUrl || '';
    setSystemForm({
      name: sys.name,
      capacityKW: sys.capacityKW,
      targetAudience: sys.targetAudience,
      warrantyYears: sys.warrantyYears,
      description: sys.description,
      componentsText: (sys.components || []).join('\n'),
      imageUrl: existingImg,
    });
  };

  const updateSystemImageOverride = (sysId: string, url: string) => {
    const nextMap = { ...(siteConfig.systemImages || {}) };
    if (url.trim()) {
      nextMap[sysId] = url.trim();
    } else {
      delete nextMap[sysId];
    }
    patchSiteConfig({ systemImages: nextMap });
  };

  const handleSaveSystemForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!systemForm.name.trim()) {
      notify('err', 'يرجى إدخال اسم المنظومة.');
      return;
    }
    const components = systemForm.componentsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const systemImg = systemForm.imageUrl.trim();

    if (editingSystemId) {
      const existsInErp = solarSystems.find((s) => s.id === editingSystemId);
      const payload: SolarSystemPackage = {
        id: editingSystemId,
        name: systemForm.name.trim(),
        capacityKW: Math.max(0.5, Number(systemForm.capacityKW) || 5),
        price: existsInErp ? existsInErp.price : 0,
        targetAudience: systemForm.targetAudience,
        warrantyYears: Math.max(1, Number(systemForm.warrantyYears) || 10),
        description: systemForm.description.trim(),
        components,
        ...(systemImg ? { imageUrl: systemImg } : {}),
      };
      if (existsInErp) {
        onUpdateSolarSystem(payload);
      } else {
        // Persist edited curated system into ERP solarSystems with same id so it overrides cleanly
        onAddSolarSystem(payload);
      }
      updateSystemImageOverride(editingSystemId, systemImg);
      setEditingSystemId(null);
      notify('ok', 'تم حفظ تعديلات وصورة المنظومة وتحديثها في الموقع الخارجي (بدون أي أسعار).');
      return;
    }

    const newId = `sys-${Date.now()}`;
    const created: SolarSystemPackage = {
      id: newId,
      name: systemForm.name.trim(),
      capacityKW: Math.max(0.5, Number(systemForm.capacityKW) || 5),
      price: 0,
      targetAudience: systemForm.targetAudience,
      warrantyYears: Math.max(1, Number(systemForm.warrantyYears) || 10),
      description: systemForm.description.trim(),
      components,
      ...(systemImg ? { imageUrl: systemImg } : {}),
    };
    onAddSolarSystem(created);
    if (systemImg) {
      updateSystemImageOverride(newId, systemImg);
    }
    setIsAddingSystem(false);
    notify('ok', 'تمت إضافة المنظومة الجديدة وإظهارها في تبويب المنظومات.');
  };

  // Projects CRUD
  const openAddProject = () => {
    setEditingProjectId(null);
    setProjectForm({
      projectName: '',
      status: 'installed',
      assignedEngineer: settings.managers[0]?.name || '',
      startDate: new Date().toISOString().split('T')[0],
      notes: '',
      sitePhotos: [],
    });
    setIsAddingProject(true);
  };

  const openEditProject = (proj: Project) => {
    setIsAddingProject(false);
    setEditingProjectId(proj.id);
    setProjectForm({
      projectName: proj.projectName,
      status: proj.status === 'canceled' ? 'installed' : proj.status,
      assignedEngineer: proj.assignedEngineer || '',
      startDate: proj.startDate || new Date().toISOString().split('T')[0],
      notes: proj.notes || '',
      sitePhotos: Array.isArray(proj.sitePhotos) ? proj.sitePhotos : [],
    });
  };

  const handleSaveProjectForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectForm.projectName.trim()) {
      notify('err', 'يرجى كتابة اسم المشروع.');
      return;
    }
    if (editingProjectId) {
      const existing = projects.find((p) => p.id === editingProjectId);
      if (existing) {
        onUpdateProject({
          ...existing,
          projectName: projectForm.projectName.trim(),
          status: projectForm.status,
          assignedEngineer: projectForm.assignedEngineer.trim() || existing.assignedEngineer,
          startDate: projectForm.startDate || existing.startDate,
          notes: projectForm.notes.trim(),
          sitePhotos: projectForm.sitePhotos.slice(0, 3),
        });
        notify('ok', 'تم تحديث تفاصيل وصور المشروع في الموقع الخارجي.');
      }
      setEditingProjectId(null);
      return;
    }

    const created: Project = {
      id: `proj-pub-${Date.now()}`,
      projectName: projectForm.projectName.trim(),
      clientId: '',
      clientName: 'مشروع عرض عام',
      clientPhone: '',
      clientAddress: settings.locationAr || 'الخليل',
      assignedEngineer: projectForm.assignedEngineer.trim() || settings.managers[0]?.name || 'فريق الروافد',
      status: projectForm.status,
      startDate: projectForm.startDate || new Date().toISOString().split('T')[0],
      totalContractValue: 0,
      milestones: [],
      materials: [],
      notes: projectForm.notes.trim(),
      sitePhotos: projectForm.sitePhotos.slice(0, 3),
    };
    onAddProject(created);
    setIsAddingProject(false);
    notify('ok', 'تمت إضافة المشروع وإظهاره في معرض المشاريع بالموقع الخارجي.');
  };

  const hiddenProductsSet = useMemo(
    () => new Set(siteConfig.hiddenProductIds || []),
    [siteConfig.hiddenProductIds]
  );
  const outOfStockProductsSet = useMemo(
    () => new Set(siteConfig.outOfStockProductIds || []),
    [siteConfig.outOfStockProductIds]
  );
  const hiddenSystemsSet = useMemo(
    () => new Set(siteConfig.hiddenSystemIds || []),
    [siteConfig.hiddenSystemIds]
  );
  const hiddenProjectsSet = useMemo(
    () => new Set(siteConfig.hiddenProjectIds || []),
    [siteConfig.hiddenProjectIds]
  );

  // Full-screen live preview overlay
  if (isPreviewOpen) {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950">
        <PublicShowcaseLanding
          previewMode
          previewSnapshot={liveSnapshot}
          initialSection={mapAdminTabToPreviewSection(subTab)}
          onExitPreview={() => setIsPreviewOpen(false)}
          onEditSection={(sec) => {
            setIsPreviewOpen(false);
            setSubTab(mapPreviewSectionToAdminTab(sec));
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white">
              إدارة الموقع الخارجي والمحتوى الدعائي
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              تحكّم كامل بكل قسم وصورة ومنتج وباقة ومشروع يظهر للزوار بدون الحاجة لتسجيل الدخول، مع حجب تام للأسعار.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsPreviewOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition whitespace-nowrap"
          >
            <Eye className="w-4 h-4 text-amber-400" />
            <span>معاينة الموقع الخارجي</span>
          </button>

          <button
            type="button"
            disabled={isPublishing}
            onClick={handlePublishNow}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs sm:text-sm font-black flex items-center gap-2 transition whitespace-nowrap"
          >
            {isPublishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>حفظ ونشر التعديلات</span>
          </button>
        </div>
      </div>

      {settingsSyncError && (
        <div className="p-3.5 rounded-xl border bg-red-500/15 border-red-500/40 text-red-200 text-xs sm:text-sm font-bold flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>تعذر حفظ إعدادات الموقع الخارجي: {settingsSyncError}</span>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-red-500/15 border-red-500/40 text-red-300'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-Tabs Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-2xl p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'hero', label: 'الرئيسية والهوية والرؤية', icon: Megaphone },
              { id: 'services', label: 'الخدمات والمكاتب والتواصل', icon: Wrench },
              { id: 'products', label: `معرض المنتجات (${products.length})`, icon: Package },
              { id: 'systems', label: `المنظومات والباقات (${mergedSystems.length})`, icon: Layers },
              {
                id: 'projects',
                label: `المشاريع والمزايا (${projects.filter((p) => p.status !== 'canceled').length})`,
                icon: FolderKanban,
              },
              {
                id: 'inquiries',
                label: `رسائل وطلبات الزبائن (${inquiries.length})`,
                icon: Inbox,
              },
            ] as Array<{ id: PublicAdminSubTab; label: string; icon: React.FC<{ className?: string }> }>
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition whitespace-nowrap ${
                  active
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {confirmResetDefaults ? (
            <div className="flex items-center gap-1.5 bg-red-500/15 border border-red-500/30 rounded-xl px-2.5 py-1.5 text-xs">
              <span className="text-red-300 font-bold">استعادة النصوص؟</span>
              <button
                type="button"
                onClick={handleResetSiteDefaults}
                className="px-2 py-1 rounded-lg bg-red-600 text-white font-bold hover:bg-red-500"
              >
                تأكيد
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetDefaults(false)}
                className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300"
              >
                إلغاء
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmResetDefaults(true)}
              className="px-3 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>استعادة الافتراضي</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: HERO, PROMO & IDENTITY */}
      {subTab === 'hero' && (
        <div className="space-y-6">
          {/* Promo / Announcement Banner */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-amber-400" />
                  <span>شريط الإعلانات والعروض أعلى الموقع</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  شريط بارز أعلى كل أقسام الموقع لإبراز العروض الموسمية أو إعلانات المعاينة المجانية.
                </p>
              </div>
              <label className="flex items-center gap-2 cursor-pointer select-none bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl">
                <input
                  type="checkbox"
                  checked={Boolean(siteConfig.promoEnabled)}
                  onChange={(e) => patchSiteConfig({ promoEnabled: e.target.checked })}
                  className="accent-amber-500 w-4 h-4"
                />
                <span className="text-xs font-bold text-white">تفعيل شريط الإعلان</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">وسم الإعلان</label>
                <input
                  type="text"
                  value={siteConfig.promoBadge || ''}
                  onChange={(e) => patchSiteConfig({ promoBadge: e.target.value })}
                  placeholder="عرض خاص"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-300 mb-1.5">نص الإعلان</label>
                <input
                  type="text"
                  value={siteConfig.promoText || ''}
                  onChange={(e) => patchSiteConfig({ promoText: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">نص زر الإعلان</label>
                <input
                  type="text"
                  value={siteConfig.promoCtaLabel || ''}
                  onChange={(e) => patchSiteConfig({ promoCtaLabel: e.target.value })}
                  placeholder="اطلب معاينة الآن"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </section>

          {/* Hero Content & Image */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white border-b border-slate-800 pb-3">
              محتوى الصفحة الرئيسية (Hero Section)
            </h3>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    السطر التعريفي العلوي (يترك فارغاً لاستخدام الموقع + الوكالات تلقائياً)
                  </label>
                  <input
                    type="text"
                    value={siteConfig.heroEyebrow || ''}
                    onChange={(e) => patchSiteConfig({ heroEyebrow: e.target.value })}
                    placeholder={`${settings.locationAr} · ${settings.agentsAr}`}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">العنوان الرئيسي</label>
                  <input
                    type="text"
                    value={siteConfig.heroTitle || ''}
                    onChange={(e) => patchSiteConfig({ heroTitle: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">الوصف التمهيدي</label>
                  <textarea
                    rows={3}
                    value={siteConfig.heroSubtitle || ''}
                    onChange={(e) => patchSiteConfig({ heroSubtitle: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500 resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">الزر الأساسي</label>
                    <input
                      type="text"
                      value={siteConfig.heroPrimaryCta || ''}
                      onChange={(e) => patchSiteConfig({ heroPrimaryCta: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">الزر الثانوي</label>
                    <input
                      type="text"
                      value={siteConfig.heroSecondaryCta || ''}
                      onChange={(e) => patchSiteConfig({ heroSecondaryCta: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">تسمية صورة الغلاف</label>
                    <input
                      type="text"
                      value={siteConfig.heroImageCaption || ''}
                      onChange={(e) => patchSiteConfig({ heroImageCaption: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Hero Image Upload Card */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3">
                <div>
                  <span className="block text-xs font-bold text-slate-300 mb-2">صورة الواجهة الرئيسية</span>
                  <div className="aspect-[4/3] rounded-xl overflow-hidden bg-slate-900 border border-slate-800 flex items-center justify-center">
                    {siteConfig.heroImageUrl ? (
                      <img
                        src={siteConfig.heroImageUrl}
                        alt="صورة الواجهة"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center p-4 text-xs text-slate-400">
                        تظهر الصورة الهندسية الافتراضية للشركة حالياً
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex-1 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    <span>تغيير الصورة</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          void handleUploadSiteImage(
                            file,
                            (url) => patchSiteConfig({ heroImageUrl: url }),
                            720,
                            75_000
                          );
                        }
                      }}
                    />
                  </label>
                  {siteConfig.heroImageUrl && (
                    <button
                      type="button"
                      onClick={() => patchSiteConfig({ heroImageUrl: '' })}
                      className="px-3 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs text-slate-300 font-bold"
                    >
                      الافتراضية
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Hero Slider Management */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-amber-400" />
                  <span>إدارة السلايدر الرئيسي (Hero Slider)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  أضف شرائح متعددة لعرض أبرز المشاريع والعروض في أعلى الصفحة الرئيسية، أو اتركه فارغاً لاستخدام الواجهة الفردية أعلاه.
                </p>
              </div>
              <button
                type="button"
                onClick={addHeroSlide}
                disabled={heroSlidesList.length >= 6}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-black flex items-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة شريحة ({heroSlidesList.length}/6)</span>
              </button>
            </div>

            {heroSlidesList.length === 0 ? (
              <div className="bg-slate-950/60 border border-dashed border-slate-800 rounded-xl p-5 text-center text-xs text-slate-400">
                لا توجد شرائح إضافية مفعّلة حالياً — يعرض الموقع الواجهة الرئيسية الثابتة أعلاه. اضغط «إضافة شريحة» لتفعيل السلايدر التفاعلي.
              </div>
            ) : (
              <div className="space-y-4">
                {heroSlidesList.map((sl, idx) => (
                  <div
                    key={sl.id || idx}
                    className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
                      <span className="text-xs font-black text-amber-400">شريحة رقم 0{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => removeHeroSlide(idx)}
                        className="px-2.5 py-1 rounded-lg text-xs font-bold text-red-400 hover:bg-red-500/15 flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف الشريحة</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
                      <div className="lg:col-span-3 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={sl.badge || ''}
                            onChange={(e) => updateHeroSlide(idx, { badge: e.target.value })}
                            placeholder="وسم قصير (مثال: وكلاء Deye & Jinko)"
                            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-amber-300 font-bold focus:outline-none focus:border-amber-500"
                          />
                          <input
                            type="text"
                            value={sl.caption || ''}
                            onChange={(e) => updateHeroSlide(idx, { caption: e.target.value })}
                            placeholder="تسمية أسفل الصورة"
                            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <input
                          type="text"
                          value={sl.title}
                          onChange={(e) => updateHeroSlide(idx, { title: e.target.value })}
                          placeholder="عنوان الشريحة الرئيسي"
                          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white font-bold focus:outline-none focus:border-amber-500"
                        />
                        <textarea
                          rows={2}
                          value={sl.subtitle}
                          onChange={(e) => updateHeroSlide(idx, { subtitle: e.target.value })}
                          placeholder="الوصف المختصر للشريحة"
                          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500 resize-none"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={sl.ctaLabel || ''}
                            onChange={(e) => updateHeroSlide(idx, { ctaLabel: e.target.value })}
                            placeholder="نص زر الشريحة (مثال: اطلب معاينة)"
                            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                          />
                          <select
                            value={sl.targetSection || 'contact'}
                            onChange={(e) => updateHeroSlide(idx, { targetSection: e.target.value })}
                            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                          >
                            <option value="contact">الانتقال إلى: تواصل معنا</option>
                            <option value="systems">الانتقال إلى: المنظومات</option>
                            <option value="products">الانتقال إلى: المنتجات</option>
                            <option value="projects">الانتقال إلى: المشاريع</option>
                            <option value="services">الانتقال إلى: الخدمات</option>
                            <option value="calculator">الانتقال إلى: الحاسبة الهندسية</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex flex-col justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl p-3">
                        <div className="aspect-[16/10] rounded-lg overflow-hidden bg-slate-950 flex items-center justify-center">
                          {sl.imageUrl ? (
                            <img src={sl.imageUrl} alt={sl.title} className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-[11px] text-slate-500">الصورة الرئيسية الافتراضية</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-white flex items-center justify-center gap-1 cursor-pointer">
                            <Upload className="w-3 h-3 text-amber-400" />
                            <span>رفع صورة</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file) {
                                  void handleUploadSiteImage(
                                    file,
                                    (url) => updateHeroSlide(idx, { imageUrl: url }),
                                    720,
                                    75_000
                                  );
                                }
                              }}
                            />
                          </label>
                          {sl.imageUrl && (
                            <button
                              type="button"
                              onClick={() => updateHeroSlide(idx, { imageUrl: '' })}
                              className="px-2 py-1.5 rounded-lg border border-slate-700 text-[11px] text-slate-300"
                            >
                              مسح
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Homepage Sections Visibility & Custom Sections */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <Eye className="w-4 h-4 text-amber-400" />
                  <span>التحكم بأقسام الصفحة الرئيسية والأقسام المخصصة</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  أظهر أو أخفِ أي قسم من الصفحة الرئيسية، أو أضف أقساماً جديدة مخصصة تُنشر فوراً في الموقع.
                </p>
              </div>
              <button
                type="button"
                onClick={addCustomSection}
                disabled={customSectionsList.length >= 8}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة قسم جديد ({customSectionsList.length}/8)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {[
                { id: 'services', label: 'قسم الخدمات والحلول' },
                { id: 'stats', label: 'شريط الأرقام والإنجازات' },
                { id: 'calculator', label: 'مركز الطاقة الذكي والحاسبة' },
                { id: 'about', label: 'من نحن والرؤية والرسالة' },
                { id: 'testimonials', label: 'آراء وثقة العملاء' },
                { id: 'faqs', label: 'الأسئلة الشائعة' },
                { id: 'promise', label: 'بطاقة وعدنا لعملائنا' },
              ].map((sec) => {
                const isHidden = hiddenHomepageSections.has(sec.id);
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => toggleHomepageSectionVisibility(sec.id)}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition ${
                      isHidden
                        ? 'bg-slate-950/60 border-slate-800 text-slate-500'
                        : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                    }`}
                  >
                    <span>{sec.label}</span>
                    {isHidden ? (
                      <EyeOff className="w-4 h-4 text-slate-500 shrink-0" />
                    ) : (
                      <Eye className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {customSectionsList.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-800">
                <div className="text-xs font-black text-amber-400">الأقسام المخصصة المضافة ({customSectionsList.length})</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {customSectionsList.map((sec, idx) => (
                    <div
                      key={sec.id || idx}
                      className="bg-slate-950/75 border border-slate-800 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-emerald-300">قسم مخصص 0{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() => removeCustomSection(idx)}
                          className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 flex items-center gap-1 text-xs"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={sec.tag || ''}
                          onChange={(e) => updateCustomSection(idx, { tag: e.target.value })}
                          placeholder="الوسم العلوي"
                          className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-amber-300 focus:outline-none focus:border-amber-500"
                        />
                        <select
                          value={sec.placement || 'after_services'}
                          onChange={(e) =>
                            updateCustomSection(idx, {
                              placement: e.target.value as PublicCustomSectionConfig['placement'],
                            })
                          }
                          className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                        >
                          <option value="home">موضع: أعلى الرئيسية</option>
                          <option value="after_services">موضع: بعد قسم الخدمات</option>
                          <option value="before_contact">موضع: أسفل الصفحة الرئيسية</option>
                        </select>
                      </div>
                      <input
                        type="text"
                        value={sec.title}
                        onChange={(e) => updateCustomSection(idx, { title: e.target.value })}
                        placeholder="عنوان القسم المخصص"
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                      />
                      <textarea
                        rows={3}
                        value={sec.body}
                        onChange={(e) => updateCustomSection(idx, { body: e.target.value })}
                        placeholder="نص ومحتوى القسم"
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500 resize-none"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={sec.ctaLabel || ''}
                          onChange={(e) => updateCustomSection(idx, { ctaLabel: e.target.value })}
                          placeholder="نص الزر (اختياري)"
                          className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                        />
                        <select
                          value={sec.targetSection || 'contact'}
                          onChange={(e) => updateCustomSection(idx, { targetSection: e.target.value })}
                          className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                        >
                          <option value="contact">توجيه إلى: تواصل معنا</option>
                          <option value="systems">توجيه إلى: المنظومات</option>
                          <option value="products">توجيه إلى: المنتجات</option>
                          <option value="projects">توجيه إلى: المشاريع</option>
                          <option value="services">توجيه إلى: الخدمات</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-white flex items-center gap-1.5 cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-amber-400" />
                          <span>{sec.imageUrl ? 'تغيير صورة القسم' : 'إضافة صورة للقسم'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) {
                                void handleUploadSiteImage(
                                  file,
                                  (url) => updateCustomSection(idx, { imageUrl: url }),
                                  640,
                                  65_000
                                );
                              }
                            }}
                          />
                        </label>
                        {sec.imageUrl && (
                          <button
                            type="button"
                            onClick={() => updateCustomSection(idx, { imageUrl: '' })}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-700 text-[11px] text-slate-300"
                          >
                            إزالة الصورة
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Company Identity, Logo & Footer */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <h3 className="text-base font-black text-white">
                هوية الشركة والشعار والتذييل الظاهر في الموقع العام
              </h3>
              {!isSuperAdmin && (
                <span className="text-[11px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg">
                  تعديل مباشر لهوية الموقع العام
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">اسم الشركة (عربي)</label>
                <input
                  type="text"
                  value={siteConfig.publicCompanyNameAr ?? settings.companyNameAr}
                  onChange={(e) =>
                    isSuperAdmin
                      ? updateSettings({
                          companyNameAr: e.target.value,
                          publicSiteConfig: { ...siteConfig, publicCompanyNameAr: e.target.value },
                        })
                      : patchSiteConfig({ publicCompanyNameAr: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">الموقع الجغرافي</label>
                <input
                  type="text"
                  value={siteConfig.publicLocationAr ?? settings.locationAr}
                  onChange={(e) =>
                    isSuperAdmin
                      ? updateSettings({
                          locationAr: e.target.value,
                          publicSiteConfig: { ...siteConfig, publicLocationAr: e.target.value },
                        })
                      : patchSiteConfig({ publicLocationAr: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">ملخص الوكالات</label>
                <input
                  type="text"
                  value={siteConfig.publicAgentsAr ?? settings.agentsAr}
                  onChange={(e) =>
                    isSuperAdmin
                      ? updateSettings({
                          agentsAr: e.target.value,
                          publicSiteConfig: { ...siteConfig, publicAgentsAr: e.target.value },
                        })
                      : patchSiteConfig({ publicAgentsAr: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">الشعار الوصفي للشركة</label>
                <input
                  type="text"
                  value={siteConfig.publicTaglineAr ?? settings.taglineAr}
                  onChange={(e) =>
                    isSuperAdmin
                      ? updateSettings({
                          taglineAr: e.target.value,
                          publicSiteConfig: { ...siteConfig, publicTaglineAr: e.target.value },
                        })
                      : patchSiteConfig({ publicTaglineAr: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">نص التذييل الإضافي (Footer)</label>
                <input
                  type="text"
                  value={siteConfig.footerNote || ''}
                  onChange={(e) => patchSiteConfig({ footerNote: e.target.value })}
                  placeholder={`${siteConfig.publicLocationAr ?? settings.locationAr} · ${siteConfig.publicAgentsAr ?? settings.agentsAr}`}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">شعار الشركة (Logo)</label>
                <div className="flex items-center gap-2">
                  <label className="flex-1 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer transition">
                    <ImagePlus className="w-4 h-4 text-amber-400" />
                    <span>{siteConfig.publicLogoDataUrl || settings.logoDataUrl ? 'تغيير الشعار' : 'رفع شعار جديد'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          void handleUploadSiteImage(
                            file,
                            (url) =>
                              isSuperAdmin
                                ? updateSettings({
                                    logoDataUrl: url,
                                    publicSiteConfig: { ...siteConfig, publicLogoDataUrl: url },
                                  })
                                : patchSiteConfig({ publicLogoDataUrl: url }),
                            360,
                            90_000
                          );
                        }
                      }}
                    />
                  </label>
                  {(siteConfig.publicLogoDataUrl || settings.logoDataUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        isSuperAdmin
                          ? updateSettings({
                              logoDataUrl: '',
                              publicSiteConfig: { ...siteConfig, publicLogoDataUrl: '' },
                            })
                          : patchSiteConfig({ publicLogoDataUrl: '' })
                      }
                      className="px-3 py-2.5 rounded-xl border border-slate-700 text-xs text-red-300 hover:bg-red-500/15"
                    >
                      افتراضي
                    </button>
                  )}
                </div>
              </div>
              <div className="md:col-span-2 lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                <div>
                  <label className="block text-xs font-bold text-emerald-300 mb-1.5">
                    رقم الواتساب الرسمي للموقع الخارجي (يُستخدم في جميع أزرار الواتساب وطلبات الأسعار)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={siteConfig.whatsappNumber || ''}
                    onChange={(e) => patchSiteConfig({ whatsappNumber: e.target.value })}
                    placeholder="0599973304 أو +970599973304"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-emerald-500/40 text-sm text-emerald-300 font-mono tabular-nums focus:outline-none focus:border-emerald-400"
                  />
                  <span className="block text-[11px] text-slate-400 mt-1">
                    عند الحفظ والنشر، تُوجَّه جميع رسائل الزوار مباشرة للرقم الجديد.
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-sky-300 mb-1.5">
                    البريد الإلكتروني الرسمي للتواصل (يظهر للزوار في صفحة التواصل والتذييل)
                  </label>
                  <input
                    type="email"
                    dir="ltr"
                    value={siteConfig.contactEmail || ''}
                    onChange={(e) => patchSiteConfig({ contactEmail: e.target.value })}
                    placeholder="info@rawafid-energy.com"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-sky-500/40 text-sm text-sky-300 font-mono focus:outline-none focus:border-sky-400"
                  />
                  <span className="block text-[11px] text-slate-400 mt-1">
                    يظهر كقناة مراسلة رسمية في الواجهة الخارجية (اتركه فارغاً لإخفائه).
                  </span>
                </div>
              </div>

              <div className="md:col-span-2 lg:col-span-3 pt-2 border-t border-slate-800/80 space-y-2.5">
                <div className="text-xs font-black text-amber-300">
                  أرقام واتساب الفروع في قسم «تواصل معنا» (فرع دورا وفرع السموع)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {officesList.map((off, idx) => (
                    <div
                      key={off.id || idx}
                      className="flex flex-col sm:flex-row sm:items-center gap-2 bg-slate-950/80 border border-slate-800 rounded-xl p-3"
                    >
                      <span className="text-xs font-bold text-slate-200 sm:min-w-[140px]">
                        {off.name || `فرع 0${idx + 1}`}
                      </span>
                      <input
                        type="text"
                        dir="ltr"
                        value={off.whatsappNumber ?? off.phone ?? ''}
                        onChange={(e) =>
                          updateOffice(idx, {
                            whatsappNumber: e.target.value,
                            phone: e.target.value,
                          })
                        }
                        placeholder="059XXXXXXX"
                        className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-emerald-500/40 text-xs text-emerald-300 font-mono tabular-nums focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Homepage Key Numbers & Stats Editor (Quick Edit in Tab 1) */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white border-b border-slate-800 pb-3">
              أرقام وإحصائيات الموقع الرئيسية (قابلة للتعديل بالكامل)
            </h3>

            <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="text-xs font-black text-emerald-300">
                بطاقة الضمان الرابعة أسفل الواجهة الرئيسية (بدلاً من الرقم الثابت)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">القيمة أو الرقم</label>
                  <input
                    type="text"
                    value={siteConfig.heroMetric4Value || ''}
                    onChange={(e) => patchSiteConfig({ heroMetric4Value: e.target.value })}
                    placeholder="25 سنة"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sm text-emerald-300 font-black tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">الوصف الظاهر أسفل الرقم</label>
                  <input
                    type="text"
                    value={siteConfig.heroMetric4Label || ''}
                    onChange={(e) => patchSiteConfig({ heroMetric4Label: e.target.value })}
                    placeholder="ضمان إنتاج الألواح الشمسية"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {statsList.map((st, idx) => (
                <div key={st.id || idx} className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="text-[10px] font-bold text-slate-400">مؤشر رقم 0{idx + 1}</div>
                  <input
                    type="text"
                    value={st.value}
                    onChange={(e) => updateStat(idx, { value: e.target.value })}
                    placeholder="القيمة (+500)"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-sm text-amber-400 font-black tabular-nums focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    value={st.label}
                    onChange={(e) => updateStat(idx, { label: e.target.value })}
                    placeholder="العنوان"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    value={st.note || ''}
                    onChange={(e) => updateStat(idx, { note: e.target.value })}
                    placeholder="ملاحظة مختصرة"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300 focus:outline-none focus:border-amber-500"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* AI Energy Consultant Settings & Knowledge Base */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white border-b border-slate-800 pb-3 flex items-center gap-2">
              <Bot className="w-4 h-4 text-amber-400" />
              <span>إعدادات وقاعدة معرفة «مهندس الطاقة الذكي» (AI Energy Consultant)</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">عنوان قسم المستشار الذكي</label>
                <input
                  type="text"
                  value={siteConfig.aiConsultantTitle || ''}
                  onChange={(e) => patchSiteConfig({ aiConsultantTitle: e.target.value })}
                  placeholder="استشر مهندس الطاقة الذكي"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-bold focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">الوصف التمهيدي للمستشار الذكي</label>
                <input
                  type="text"
                  value={siteConfig.aiConsultantSubtitle || ''}
                  onChange={(e) => patchSiteConfig({ aiConsultantSubtitle: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  ملاحظات هندسية وكتالوجية إضافية لتوجيه إجابات المستشار الذكي (تُقرأ تلقائياً مع المنتجات والمواصفات)
                </label>
                <textarea
                  rows={3}
                  value={siteConfig.aiKnowledgeNotes || ''}
                  onChange={(e) => patchSiteConfig({ aiKnowledgeNotes: e.target.value })}
                  placeholder="مثال: يتوفر لدينا حالياً ألواح Jinko 720W ثنائية الوجه وانفرترات Deye الهجينة 12kW و 50kW وبطاريات LiFePO4 بضمان معتمد..."
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500 resize-none"
                />
              </div>
            </div>
          </section>
          {/* About, Vision, Mission, Values & Promise */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white border-b border-slate-800 pb-3">
              من نحن — التعريف بالشركة في الصفحة الرئيسية
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">الوسم العلوي</label>
                <input
                  type="text"
                  value={siteConfig.aboutTag || ''}
                  onChange={(e) => patchSiteConfig({ aboutTag: e.target.value })}
                  placeholder="من نحن"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-300 mb-1.5">عنوان قسم من نحن</label>
                <input
                  type="text"
                  value={siteConfig.aboutTitle || ''}
                  onChange={(e) => patchSiteConfig({ aboutTitle: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-bold focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">الفقرة التعريفية الأساسية</label>
                <textarea
                  rows={3}
                  value={siteConfig.aboutText || ''}
                  onChange={(e) => patchSiteConfig({ aboutText: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500 resize-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">الفقرة المكملة (المواكبة والمكاتب)</label>
                <textarea
                  rows={3}
                  value={siteConfig.aboutSecondaryText || ''}
                  onChange={(e) => patchSiteConfig({ aboutSecondaryText: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500 resize-none"
                />
              </div>
            </div>
          </section>

          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white border-b border-slate-800 pb-3">
              رؤيتنا ورسالتنا
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-4 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-amber-400 mb-1">عنوان الرؤية</label>
                  <input
                    type="text"
                    value={siteConfig.visionTitle || ''}
                    onChange={(e) => patchSiteConfig({ visionTitle: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">نص الرؤية</label>
                  <textarea
                    rows={4}
                    value={siteConfig.visionText || ''}
                    onChange={(e) => patchSiteConfig({ visionText: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500 resize-none"
                  />
                </div>
              </div>

              <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-4 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-amber-400 mb-1">عنوان الرسالة</label>
                  <input
                    type="text"
                    value={siteConfig.missionTitle || ''}
                    onChange={(e) => patchSiteConfig({ missionTitle: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">نص الرسالة</label>
                  <textarea
                    rows={4}
                    value={siteConfig.missionText || ''}
                    onChange={(e) => patchSiteConfig({ missionText: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500 resize-none"
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <h3 className="text-base font-black text-white">قيمنا المؤسسية</h3>
              <button
                type="button"
                onClick={addValueItem}
                disabled={valuesList.length >= 8}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-bold text-amber-300 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة قيمة</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">الوسم العلوي للقيم</label>
                <input
                  type="text"
                  value={siteConfig.valuesTag || ''}
                  onChange={(e) => patchSiteConfig({ valuesTag: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">عنوان قسم القيم</label>
                <input
                  type="text"
                  value={siteConfig.valuesTitle || ''}
                  onChange={(e) => patchSiteConfig({ valuesTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {valuesList.map((val, idx) => (
                <div
                  key={val.id || idx}
                  className="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-amber-400">قيمة 0{idx + 1}</span>
                    {valuesList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeValueItem(idx)}
                        className="p-1 rounded-lg text-red-400 hover:bg-red-500/15"
                        aria-label="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={val.title}
                    onChange={(e) => updateValueItem(idx, { title: e.target.value })}
                    placeholder="عنوان القيمة"
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                  />
                  <textarea
                    rows={2}
                    value={val.description}
                    onChange={(e) => updateValueItem(idx, { description: e.target.value })}
                    placeholder="شرح القيمة"
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-amber-500 resize-none"
                  />
                </div>
              ))}
            </div>
          </section>

          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white border-b border-slate-800 pb-3">
              وعدنا لعملائنا
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">عنوان الوعد</label>
                <input
                  type="text"
                  value={siteConfig.promiseTitle || ''}
                  onChange={(e) => patchSiteConfig({ promiseTitle: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-bold focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-300 mb-1.5">نص الوعد</label>
                <textarea
                  rows={2}
                  value={siteConfig.promiseText || ''}
                  onChange={(e) => patchSiteConfig({ promiseText: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500 resize-none"
                />
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: SERVICES, AGENCIES, OFFICES, CALCULATOR & CONTACT */}
      {subTab === 'services' && (
        <div className="space-y-6">
          {/* Services Header & All Cards (up to 8) */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <h3 className="text-base font-black text-white">
                تبويب الخدمات الهندسية ({serviceCards.length} بطاقات)
              </h3>
              <button
                type="button"
                onClick={addServiceCard}
                disabled={serviceCards.length >= 8}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-bold text-amber-300 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة خدمة</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">الوسم العلوي</label>
                <input
                  type="text"
                  value={siteConfig.servicesSectionTag || ''}
                  onChange={(e) => patchSiteConfig({ servicesSectionTag: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">عنوان قسم الخدمات</label>
                <input
                  type="text"
                  value={siteConfig.servicesSectionTitle || ''}
                  onChange={(e) => patchSiteConfig({ servicesSectionTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">الوصف الفرعي</label>
                <input
                  type="text"
                  value={siteConfig.servicesSectionSubtitle || ''}
                  onChange={(e) => patchSiteConfig({ servicesSectionSubtitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {serviceCards.map((card, idx) => (
                <div
                  key={card.id || idx}
                  className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-amber-400">الخدمة 0{idx + 1}</span>
                    <div className="flex items-center gap-2">
                      {idx < 2 && (
                        <>
                          <label className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 cursor-pointer flex items-center gap-1">
                            <Upload className="w-3 h-3 text-amber-400" />
                            <span>{card.imageUrl ? 'تغيير الصورة' : 'رفع صورة'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file) {
                                  void handleUploadSiteImage(
                                    file,
                                    (url) => updateServiceCard(idx, { imageUrl: url }),
                                    640,
                                    65_000
                                  );
                                }
                              }}
                            />
                          </label>
                          {card.imageUrl && (
                            <button
                              type="button"
                              onClick={() => updateServiceCard(idx, { imageUrl: '' })}
                              className="text-[11px] text-red-300 hover:text-red-200"
                            >
                              افتراضي
                            </button>
                          )}
                        </>
                      )}
                      {serviceCards.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeServiceCard(idx)}
                          className="p-1 rounded-lg text-red-400 hover:bg-red-500/15"
                          aria-label="حذف الخدمة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {idx < 2 && card.imageUrl && (
                    <div className="aspect-[16/9] rounded-xl overflow-hidden border border-slate-800">
                      <img src={card.imageUrl} alt={card.title} className="w-full h-full object-cover" />
                    </div>
                  )}

                  <input
                    type="text"
                    value={card.tag}
                    onChange={(e) => updateServiceCard(idx, { tag: e.target.value })}
                    placeholder="تصنيف الخدمة"
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-amber-300 font-bold focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    value={card.title}
                    onChange={(e) => updateServiceCard(idx, { title: e.target.value })}
                    placeholder="عنوان الخدمة"
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white font-bold focus:outline-none focus:border-amber-500"
                  />
                  <textarea
                    rows={2}
                    value={card.description}
                    onChange={(e) => updateServiceCard(idx, { description: e.target.value })}
                    placeholder="شرح الخدمة"
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500 resize-none"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Authorized Agencies */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <h3 className="text-base font-black text-white">الوكالات والعلامات التجارية المعتمدة</h3>
              <button
                type="button"
                onClick={addAgency}
                disabled={agencies.length >= 8}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-bold text-amber-300 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة وكالة</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {agencies.map((ag, idx) => (
                <div key={`${ag.name}-${idx}`} className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                  <input
                    type="text"
                    value={ag.name}
                    onChange={(e) => updateAgency(idx, { name: e.target.value })}
                    placeholder="اسم العلامة"
                    className="w-36 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    value={ag.note}
                    onChange={(e) => updateAgency(idx, { note: e.target.value })}
                    placeholder="الوصف المختصر"
                    className="flex-1 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-amber-500"
                  />
                  {agencies.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeAgency(idx)}
                      className="p-2 rounded-lg text-red-400 hover:bg-red-500/15"
                      aria-label="حذف"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Company Offices (Samou & Dura) */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-amber-400" />
                  <span>مكاتب الشركة ومراكز الخدمة (تظهر في قسم تواصل معنا فقط)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  يمكنك تعديل اسم كل فرع ورقم الواتساب الخاص به (دورا / السموع أو أي فرع إضافي) ليظهر مباشرة في خانة «تواصل معنا».
                </p>
              </div>
              <button
                type="button"
                onClick={addOffice}
                disabled={officesList.length >= 6}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-bold text-amber-300 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة مكتب</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">عنوان قسم المكاتب</label>
              <input
                type="text"
                value={siteConfig.officesTitle || ''}
                onChange={(e) => patchSiteConfig({ officesTitle: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {officesList.map((off, idx) => (
                <div
                  key={off.id || idx}
                  className="bg-slate-950/75 border border-slate-800 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-amber-400">مكتب 0{idx + 1}</span>
                    {officesList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeOffice(idx)}
                        className="p-1 rounded-lg text-red-400 hover:bg-red-500/15"
                        aria-label="حذف المكتب"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">اسم المكتب / الفرع</label>
                      <input
                        type="text"
                        value={off.name}
                        onChange={(e) => updateOffice(idx, { name: e.target.value })}
                        placeholder="اسم المكتب (مثال: مكتب السموع)"
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-emerald-300 mb-1">رقم الواتساب للفرع</label>
                      <input
                        type="text"
                        value={off.whatsappNumber ?? off.phone ?? ''}
                        onChange={(e) =>
                          updateOffice(idx, {
                            whatsappNumber: e.target.value,
                            phone: e.target.value,
                          })
                        }
                        placeholder="رقم الواتساب"
                        dir="ltr"
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-emerald-500/40 text-xs text-emerald-300 font-mono tabular-nums focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={off.address}
                    onChange={(e) => updateOffice(idx, { address: e.target.value })}
                    placeholder="العنوان الكامل"
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    value={off.hours || ''}
                    onChange={(e) => updateOffice(idx, { hours: e.target.value })}
                    placeholder="ساعات الدوام"
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-amber-500"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Calculator Headings & Contact / Managers */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-5">
            <h3 className="text-base font-black text-white border-b border-slate-800 pb-3">
              عناوين الحاسبة وقسم التواصل وأرقام الطاقم
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">عنوان قسم الحاسبة</label>
                <input
                  type="text"
                  value={siteConfig.calculatorTitle || ''}
                  onChange={(e) => patchSiteConfig({ calculatorTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">وصف قسم الحاسبة</label>
                <input
                  type="text"
                  value={siteConfig.calculatorSubtitle || ''}
                  onChange={(e) => patchSiteConfig({ calculatorSubtitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">عنوان قسم تواصل معنا</label>
                <input
                  type="text"
                  value={siteConfig.contactTitle || ''}
                  onChange={(e) => patchSiteConfig({ contactTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">وصف قسم تواصل معنا</label>
                <input
                  type="text"
                  value={siteConfig.contactSubtitle || ''}
                  onChange={(e) => patchSiteConfig({ contactSubtitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-emerald-300 mb-1.5">
                  رقم الواتساب الرسمي للموقع الخارجي (متزامن مع تبويب الرئيسية)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={siteConfig.whatsappNumber || ''}
                  onChange={(e) => patchSiteConfig({ whatsappNumber: e.target.value })}
                  placeholder="0599973304"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-emerald-500/40 text-xs text-emerald-300 font-mono tabular-nums focus:outline-none focus:border-emerald-400"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-sky-300 mb-1.5">
                  البريد الإلكتروني الرسمي للعرض بالموقع (صفحة التواصل والتذييل)
                </label>
                <input
                  type="email"
                  dir="ltr"
                  value={siteConfig.contactEmail || ''}
                  onChange={(e) => patchSiteConfig({ contactEmail: e.target.value })}
                  placeholder="info@rawafid-energy.com"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-sky-500/40 text-xs text-sky-300 font-mono focus:outline-none focus:border-sky-400"
                />
              </div>
              <div className="md:col-span-2 bg-slate-950/75 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-amber-400 flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5" />
                      <span>عناوين البريد الإلكتروني لاستلام رسائل وطلبات الزبائن</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      تصلك رسائل نموذج الموقع على هذه العناوين ولا تُعرض للعامة.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {inquiryEmailsList.map((email) => (
                    <div
                      key={email}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                    >
                      <Mail className="w-3.5 h-3.5 text-amber-400" />
                      <span dir="ltr" className="font-mono">
                        {email}
                      </span>
                      {inquiryEmailsList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveInquiryEmail(email)}
                          className="text-red-400 hover:text-red-300 p-0.5"
                          aria-label={`حذف ${email}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 max-w-lg">
                  <input
                    type="email"
                    dir="ltr"
                    value={newInquiryEmail}
                    onChange={(e) => setNewInquiryEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddInquiryEmail();
                      }
                    }}
                    placeholder="name@company.com"
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddInquiryEmail}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة بريد</span>
                  </button>
                </div>
              </div>
            </div>

            {isSuperAdmin && (
              <div className="pt-2 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-black text-amber-400">
                      أرقام الطاقم في العقود الداخلية وقنوات واتساب المباشرة
                    </span>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      ملاحظة: لا تظهر الأسماء الشخصية في الواجهة العامة، وتُستبدل تلقائياً بتسميات الأقسام والمكاتب.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addManager}
                    disabled={settings.managers.length >= 6}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة رقم تواصل</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {settings.managers.map((m, idx) => (
                    <div key={idx} className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                      <input
                        type="text"
                        value={m.name}
                        onChange={(e) => updateManager(idx, 'name', e.target.value)}
                        placeholder="الاسم الداخلي"
                        className="flex-1 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                      />
                      <input
                        type="text"
                        value={m.phone}
                        onChange={(e) => updateManager(idx, 'phone', e.target.value)}
                        placeholder="رقم الهاتف"
                        dir="ltr"
                        className="w-36 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-amber-300 font-mono tabular-nums focus:outline-none focus:border-amber-500"
                      />
                      {settings.managers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeManager(idx)}
                          className="p-2 rounded-lg text-red-400 hover:bg-red-500/15"
                          aria-label="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: PRODUCTS SHOWCASE & PHOTOS */}
      {subTab === 'products' && (
        <div className="space-y-5">
          {/* Section Headings */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white">عناوين معرض المنتجات الخارجي</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <input
                type="text"
                value={siteConfig.productsSectionTag || ''}
                onChange={(e) => patchSiteConfig({ productsSectionTag: e.target.value })}
                placeholder="الوسم العلوي"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <input
                type="text"
                value={siteConfig.productsSectionTitle || ''}
                onChange={(e) => patchSiteConfig({ productsSectionTitle: e.target.value })}
                placeholder="عنوان المعرض"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <input
                type="text"
                value={siteConfig.productsSectionSubtitle || ''}
                onChange={(e) => patchSiteConfig({ productsSectionSubtitle: e.target.value })}
                placeholder="الوصف الفرعي"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </section>

          {/* Add / Edit Product Form */}
          {(isAddingProduct || editingProductId) && (
            <form
              onSubmit={handleSaveProductForm}
              className="bg-slate-900 border border-amber-500/40 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h4 className="text-base font-black text-amber-400">
                  {editingProductId ? 'تعديل منتج وصورته في المعرض' : 'إضافة منتج جديد للمعرض الخارجي'}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingProduct(false);
                    setEditingProductId(null);
                  }}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-300 mb-1">اسم المنتج *</label>
                    <input
                      type="text"
                      required
                      value={productForm.name}
                      onChange={(e) => setProductForm((f) => ({ ...f, name: e.target.value }))}
                      placeholder="مثال: لوح شمسي Jinko N-Type 720W ثنائي الوجه"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">التصنيف</label>
                    <select
                      value={productForm.category}
                      onChange={(e) =>
                        setProductForm((f) => ({
                          ...f,
                          category: e.target.value as Product['category'],
                        }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                    >
                      {PRODUCT_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">العلامة التجارية</label>
                    <input
                      type="text"
                      value={productForm.brand}
                      onChange={(e) => setProductForm((f) => ({ ...f, brand: e.target.value }))}
                      placeholder="Jinko / Deye"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">الموديل</label>
                    <input
                      type="text"
                      value={productForm.model}
                      onChange={(e) => setProductForm((f) => ({ ...f, model: e.target.value }))}
                      placeholder="SUN-15K-SG01HP3"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">الكمية بالمستودع</label>
                      <input
                        type="number"
                        min={0}
                        value={productForm.stockQty}
                        onChange={(e) =>
                          setProductForm((f) => ({ ...f, stockQty: Number(e.target.value) }))
                        }
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white tabular-nums focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">الوحدة</label>
                      <input
                        type="text"
                        value={productForm.unit}
                        onChange={(e) => setProductForm((f) => ({ ...f, unit: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      المواصفات الفنية (تظهر في الكتالوج العام بدون أي سعر)
                    </label>
                    <textarea
                      rows={2}
                      value={productForm.specs}
                      onChange={(e) => setProductForm((f) => ({ ...f, specs: e.target.value }))}
                      placeholder="مثال: كفاءة 23.2% · ضمان أداء 30 سنة · مقاوم للأتربة والمياه IP65"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500 resize-none"
                    />
                  </div>
                </div>

                {/* 4-Source Product Image & Gallery Manager */}
                <ProductImageManager
                  name={productForm.name}
                  category={productForm.category}
                  brand={productForm.brand}
                  model={productForm.model}
                  specs={productForm.specs}
                  imageUrl={productForm.imageUrl}
                  thumbnailUrl={productForm.thumbnailUrl}
                  galleryImages={productForm.galleryImages}
                  onChange={({ imageUrl, thumbnailUrl, galleryImages }) =>
                    setProductForm((prev) => ({
                      ...prev,
                      imageUrl,
                      thumbnailUrl,
                      galleryImages,
                    }))
                  }
                  onSuggestedSpecs={(suggested) =>
                    setProductForm((prev) => ({
                      ...prev,
                      specs: prev.specs.trim() ? prev.specs : suggested,
                    }))
                  }
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingProduct(false);
                    setEditingProductId(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-bold text-slate-300 hover:bg-slate-800"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ المنتج</span>
                </button>
              </div>
            </form>
          )}

          {/* Filter & Add Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="بحث باسم المنتج، العلامة، أو الموديل..."
                  className="w-full pr-9 pl-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <select
                value={productCatFilter}
                onChange={(e) =>
                  setProductCatFilter(e.target.value as 'all' | Product['category'])
                }
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              >
                <option value="all">جميع التصنيفات ({products.length})</option>
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {missingProductImages.length > 0 && (
                <button
                  type="button"
                  disabled={bulkProductImgState.running}
                  onClick={handleBulkFetchProductImages}
                  className="px-3.5 py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-60"
                >
                  {bulkProductImgState.running ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Globe className="w-4 h-4" />
                  )}
                  <span>
                    {bulkProductImgState.running
                      ? `جاري الجلب (${bulkProductImgState.done}/${bulkProductImgState.total})...`
                      : `جلب صور تلقائية (${missingProductImages.length})`}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={openAddProduct}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 transition"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة منتج جديد للمعرض</span>
              </button>
            </div>
          </div>

          {/* Product Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredProducts.map((prod) => {
              const isHidden = hiddenProductsSet.has(prod.id);
              const isOutOfStock = outOfStockProductsSet.has(prod.id);
              const fallbackThumb = getCategoryFallbackImage(prod.category, prod.brand || prod.name);
              const imgSrc = prod.thumbnailUrl || prod.imageUrl || fallbackThumb;
              const galleryCount = Array.isArray(prod.galleryImages) ? prod.galleryImages.length : 0;
              return (
                <div
                  key={prod.id}
                  className={`bg-slate-900/80 border rounded-2xl p-4 flex flex-col justify-between gap-3 transition ${
                    isHidden
                      ? 'border-slate-800/60 opacity-65'
                      : isOutOfStock
                        ? 'border-rose-500/40'
                        : 'border-slate-800'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="relative w-20 h-20 rounded-xl overflow-hidden bg-slate-950 border border-slate-800 shrink-0 group">
                      <img
                        src={imgSrc}
                        alt={prod.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          if (e.currentTarget.src !== fallbackThumb) e.currentTarget.src = fallbackThumb;
                        }}
                        className="w-full h-full object-cover"
                      />
                      {galleryCount > 1 && (
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-slate-950/85 text-[9px] font-bold text-sky-300 border border-sky-500/35">
                          +{galleryCount}
                        </span>
                      )}
                      <label
                        title="تغيير صورة المنتج سريعاً"
                        className="absolute inset-0 bg-slate-950/75 opacity-0 group-hover:opacity-100 flex items-center justify-center cursor-pointer transition text-amber-400"
                      >
                        <Upload className="w-4 h-4" />
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) {
                              void handleUploadSiteImage(
                                file,
                                (url) => {
                                  onUpdateProduct({ ...prod, imageUrl: url });
                                  notify('ok', `تم تحديث صورة "${prod.name}".`);
                                },
                                520,
                                55_000
                              );
                            }
                          }}
                        />
                      </label>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="text-[11px] font-bold text-amber-400 truncate">
                          {prod.brand} {prod.model ? `· ${prod.model}` : ''}
                        </div>
                        {isOutOfStock && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-black whitespace-nowrap">
                            غير متوفر بالمخزن
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-black text-white line-clamp-2 mt-0.5">{prod.name}</h4>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                        {prod.specs || `المتوفر: ${prod.stockQty} ${prod.unit}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-800/80">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditProduct(prod)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                        <span>تعديل</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleHiddenId('hiddenProductIds', prod.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 border ${
                          isHidden
                            ? 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white'
                            : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                        }`}
                      >
                        {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{isHidden ? 'مخفي' : 'ظاهر'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleOutOfStockProduct(prod.id)}
                        title="تحديد المنتج كغير متوفر حالياً بالمخزن في الموقع العام"
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 border transition ${
                          isOutOfStock
                            ? 'bg-rose-500/20 border-rose-500/40 text-rose-300 hover:bg-rose-500/30'
                            : 'bg-slate-800/90 border-slate-700 text-slate-300 hover:text-white'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{isOutOfStock ? 'نفد المخزون' : 'متوفر بالمخزن'}</span>
                      </button>
                    </div>

                    {confirmDeleteProdId === prod.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProduct(prod.id);
                            setConfirmDeleteProdId(null);
                            notify('ok', 'تم حذف المنتج من المستودع والمعرض.');
                          }}
                          className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-bold"
                        >
                          حذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProdId(null)}
                          className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-[11px]"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProdId(prod.id)}
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15"
                        title="حذف المنتج"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: SOLAR SYSTEMS & PACKAGES (PRICE-FREE) */}
      {subTab === 'systems' && (
        <div className="space-y-5">
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white">عناوين قسم المنظومات الجاهزة</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <input
                type="text"
                value={siteConfig.systemsSectionTag || ''}
                onChange={(e) => patchSiteConfig({ systemsSectionTag: e.target.value })}
                placeholder="الوسم العلوي"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <input
                type="text"
                value={siteConfig.systemsSectionTitle || ''}
                onChange={(e) => patchSiteConfig({ systemsSectionTitle: e.target.value })}
                placeholder="العنوان الرئيسي"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <input
                type="text"
                value={siteConfig.systemsSectionSubtitle || ''}
                onChange={(e) => patchSiteConfig({ systemsSectionSubtitle: e.target.value })}
                placeholder="الوصف الفرعي"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </section>

          {(isAddingSystem || editingSystemId) && (
            <form
              onSubmit={handleSaveSystemForm}
              className="bg-slate-900 border border-amber-500/40 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h4 className="text-base font-black text-amber-400">
                  {editingSystemId ? 'تعديل المنظومة (تُعرض للزوار بدون أي سعر)' : 'إضافة منظومة جديدة للعرض الخارجي'}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingSystem(false);
                    setEditingSystemId(null);
                  }}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-300 mb-1">اسم المنظومة *</label>
                  <input
                    type="text"
                    required
                    value={systemForm.name}
                    onChange={(e) => setSystemForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="منظومة الفلل المتكاملة الهجينة (12kW + 32kWh)"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">القدرة (kW)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={systemForm.capacityKW}
                    onChange={(e) =>
                      setSystemForm((f) => ({ ...f, capacityKW: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">القطاع</label>
                    <select
                      value={systemForm.targetAudience}
                      onChange={(e) =>
                        setSystemForm((f) => ({
                          ...f,
                          targetAudience: e.target.value as SolarSystemPackage['targetAudience'],
                        }))
                      }
                      className="w-full px-2.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                    >
                      <option value="سكني">سكني</option>
                      <option value="تجاري">تجاري</option>
                      <option value="زراعي">زراعي</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">الضمان (سنة)</label>
                    <input
                      type="number"
                      min="1"
                      value={systemForm.warrantyYears}
                      onChange={(e) =>
                        setSystemForm((f) => ({ ...f, warrantyYears: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white tabular-nums focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-300 mb-1">الوصف</label>
                  <textarea
                    rows={3}
                    value={systemForm.description}
                    onChange={(e) => setSystemForm((f) => ({ ...f, description: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500 resize-none"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    المكونات (بند واحد في كل سطر)
                  </label>
                  <textarea
                    rows={3}
                    value={systemForm.componentsText}
                    onChange={(e) => setSystemForm((f) => ({ ...f, componentsText: e.target.value }))}
                    placeholder={'عاكس هجين Deye\n16 لوح شمسي Jinko 720W\nبطارية ليثيوم 32kWh'}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500 resize-none"
                  />
                </div>

                {/* System Photo Picker */}
                <div className="md:col-span-4 bg-slate-950/75 border border-slate-800 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-24 h-18 rounded-xl overflow-hidden bg-slate-900 border border-slate-800 shrink-0">
                      <img
                        src={
                          systemForm.imageUrl ||
                          getSystemSectorFallbackImage(systemForm.targetAudience)
                        }
                        alt={systemForm.name || 'صورة المنظومة'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">صورة المنظومة في الواجهة</div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        تظهر صورة القطاع الافتراضية تلقائياً أو يمكنك رفع صورة حقيقية من مشاريعكم.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer transition">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{systemForm.imageUrl ? 'تغيير الصورة' : 'رفع صورة'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            void handleUploadSiteImage(
                              file,
                              (url) => setSystemForm((f) => ({ ...f, imageUrl: url })),
                              520,
                              55_000
                            );
                          }
                        }}
                      />
                    </label>
                    {systemForm.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setSystemForm((f) => ({ ...f, imageUrl: '' }))}
                        className="px-3 py-2 rounded-xl border border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
                      >
                        افتراضية
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingSystem(false);
                    setEditingSystemId(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-bold text-slate-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ المنظومة</span>
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-400">
              يتم عرض جميع الباقات للزوار بالمواصفات الفنية والصور فقط دون إظهار أي أسعار.
            </span>
            <div className="flex items-center gap-2">
              {(siteConfig.deletedSystemIds?.length || 0) > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    patchSiteConfig({ deletedSystemIds: [] });
                    notify('ok', 'تمت استعادة الباقات الجاهزة المحذوفة.');
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-700 text-xs font-bold text-slate-300 hover:bg-slate-800"
                >
                  استعادة المحذوف ({siteConfig.deletedSystemIds?.length})
                </button>
              )}
              <button
                type="button"
                onClick={openAddSystem}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة منظومة جديدة</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {mergedSystems.map((sys) => {
              const isHidden = hiddenSystemsSet.has(sys.id);
              const customSysImg = siteConfig.systemImages?.[sys.id] || sys.imageUrl || '';
              const previewImg =
                customSysImg || getSystemSectorFallbackImage(sys.targetAudience);
              return (
                <div
                  key={sys.id}
                  className={`bg-slate-900/80 border rounded-2xl p-4 space-y-3 ${
                    isHidden ? 'border-slate-800/60 opacity-65' : 'border-slate-800'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="relative w-24 h-20 rounded-xl overflow-hidden bg-slate-950 border border-slate-800 shrink-0 group">
                      <img src={previewImg} alt={sys.name} className="w-full h-full object-cover" />
                      <label
                        title="تغيير صورة المنظومة"
                        className="absolute inset-0 bg-slate-950/75 opacity-0 group-hover:opacity-100 flex items-center justify-center cursor-pointer transition text-amber-400"
                      >
                        <Upload className="w-4 h-4" />
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) {
                              void handleUploadSiteImage(
                                file,
                                (url) => {
                                  updateSystemImageOverride(sys.id, url);
                                  if (sys.isErp) {
                                    onUpdateSolarSystem({ ...sys, imageUrl: url });
                                  }
                                  notify('ok', `تم تحديث صورة "${sys.name}".`);
                                },
                                520,
                                55_000
                              );
                            }
                          }}
                        />
                      </label>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold text-amber-400">
                        {sys.targetAudience} · {sys.capacityKW} kW · ضمان {sys.warrantyYears} سنة
                      </div>
                      <h4 className="text-sm font-black text-white mt-0.5">{sys.name}</h4>
                      <p className="text-xs text-slate-400 line-clamp-2 mt-1">{sys.description}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setViewingSystem(sys)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-sky-300 flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>عرض</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditSystem(sys)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                        <span>تعديل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateAnySystem(sys)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-teal-300 flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>نسخ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleHiddenId('hiddenSystemIds', sys.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 border ${
                          isHidden
                            ? 'bg-slate-950 border-slate-700 text-slate-400'
                            : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                        }`}
                      >
                        {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{isHidden ? 'مخفية' : 'ظاهرة'}</span>
                      </button>
                      {customSysImg && (
                        <button
                          type="button"
                          onClick={() => {
                            updateSystemImageOverride(sys.id, '');
                            if (sys.isErp) {
                              onUpdateSolarSystem({ ...sys, imageUrl: '' });
                            }
                            notify('ok', 'تمت استعادة الصورة الافتراضية للمنظومة.');
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-700 text-[11px] font-semibold text-slate-300 hover:bg-slate-800"
                        >
                          صورة افتراضية
                        </button>
                      )}
                    </div>
                    {confirmDeleteSysId === sys.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteAnySystem(sys)}
                          className="px-2.5 py-1 rounded bg-red-600 text-white text-[11px] font-bold hover:bg-red-500"
                        >
                          تأكيد الحذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSysId(null)}
                          className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-[11px]"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSysId(sys.id)}
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15"
                        title="حذف المنظومة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {viewingSystem && (
            <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-slate-900 border border-amber-500/35 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
                <div className="flex items-start justify-between border-b border-slate-800 pb-3">
                  <div>
                    <span className="text-[11px] font-bold text-amber-400">
                      {viewingSystem.targetAudience} · {viewingSystem.capacityKW} kW · ضمان {viewingSystem.warrantyYears} سنة
                    </span>
                    <h4 className="text-lg font-black text-white mt-1">{viewingSystem.name}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewingSystem(null)}
                    className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{viewingSystem.description}</p>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
                  <div className="text-[11px] font-bold text-amber-400">المكونات المعتمدة:</div>
                  <ul className="space-y-1 text-xs text-slate-200">
                    {(viewingSystem.components || []).map((c, idx) => (
                      <li key={idx} className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      const s = viewingSystem;
                      setViewingSystem(null);
                      openEditSystem(s);
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-black hover:bg-amber-400"
                  >
                    تعديل
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const s = viewingSystem;
                      setViewingSystem(null);
                      handleDuplicateAnySystem(s);
                    }}
                    className="px-4 py-2 rounded-xl bg-teal-600/20 text-teal-300 border border-teal-500/30 font-bold"
                  >
                    نسخ
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingSystem(null)}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: PROJECTS & COMPETITIVE ADVANTAGES */}
      {subTab === 'projects' && (
        <div className="space-y-6">
          {/* Projects Heading */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white">عناوين معرض المشاريع والأعمال المنفّذة</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <input
                type="text"
                value={siteConfig.projectsSectionTag || ''}
                onChange={(e) => patchSiteConfig({ projectsSectionTag: e.target.value })}
                placeholder="الوسم العلوي"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <input
                type="text"
                value={siteConfig.projectsSectionTitle || ''}
                onChange={(e) => patchSiteConfig({ projectsSectionTitle: e.target.value })}
                placeholder="عنوان قسم المشاريع"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <input
                type="text"
                value={siteConfig.projectsSectionSubtitle || ''}
                onChange={(e) => patchSiteConfig({ projectsSectionSubtitle: e.target.value })}
                placeholder="الوصف الفرعي"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </section>

          {/* Add / Edit Project Form */}
          {(isAddingProject || editingProjectId) && (
            <form
              onSubmit={handleSaveProjectForm}
              className="bg-slate-900 border border-amber-500/40 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h4 className="text-base font-black text-amber-400">
                  {editingProjectId ? 'تعديل تفاصيل وصور المشروع' : 'إضافة مشروع منفّذ للمعرض الخارجي'}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingProject(false);
                    setEditingProjectId(null);
                  }}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">اسم المشروع *</label>
                  <input
                    type="text"
                    required
                    value={projectForm.projectName}
                    onChange={(e) => setProjectForm((f) => ({ ...f, projectName: e.target.value }))}
                    placeholder="محطة شمسية 30kW — الخليل"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">الحالة</label>
                    <select
                      value={projectForm.status}
                      onChange={(e) =>
                        setProjectForm((f) => ({
                          ...f,
                          status: e.target.value as Exclude<ProjectStatus, 'canceled'>,
                        }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                    >
                      {PROJECT_STATUS_OPTIONS.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">تاريخ التنفيذ</label>
                    <input
                      type="date"
                      value={projectForm.startDate}
                      onChange={(e) => setProjectForm((f) => ({ ...f, startDate: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">المهندس المشرف</label>
                  <input
                    type="text"
                    value={projectForm.assignedEngineer}
                    onChange={(e) => setProjectForm((f) => ({ ...f, assignedEngineer: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">ملخص عام للمشروع</label>
                  <input
                    type="text"
                    value={projectForm.notes}
                    onChange={(e) => setProjectForm((f) => ({ ...f, notes: e.target.value }))}
                    placeholder="وصف فني مختصر يظهر للزوار بدون أي بيانات عملاء"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Project Photos */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-300">صور الموقع (بحد أقصى 3 صور)</span>
                  {projectForm.sitePhotos.length < 3 && (
                    <label className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-300 cursor-pointer flex items-center gap-1">
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>إضافة صورة موقع</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            void handleUploadSiteImage(
                              file,
                              (url) =>
                                setProjectForm((f) => ({
                                  ...f,
                                  sitePhotos: [...f.sitePhotos, url].slice(0, 3),
                                })),
                              640,
                              68_000
                            );
                          }
                        }}
                      />
                    </label>
                  )}
                </div>

                {projectForm.sitePhotos.length > 0 && (
                  <div className="grid grid-cols-3 gap-3">
                    {projectForm.sitePhotos.map((photo, idx) => (
                      <div key={idx} className="relative aspect-[16/10] rounded-xl overflow-hidden border border-slate-800">
                        <img src={photo} alt={`صورة ${idx + 1}`} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() =>
                            setProjectForm((f) => ({
                              ...f,
                              sitePhotos: f.sitePhotos.filter((_, i) => i !== idx),
                            }))
                          }
                          className="absolute top-1.5 left-1.5 p-1 rounded-lg bg-slate-950/80 text-red-400 hover:bg-red-600 hover:text-white"
                          aria-label="حذف الصورة"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingProject(false);
                    setEditingProjectId(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-bold text-slate-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ المشروع</span>
                </button>
              </div>
            </form>
          )}

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">
              يمكنك تعديل الصور والوصف وإظهار أو إخفاء أي مشروع دون كشف اسم العميل أو القيمة المالية.
            </span>
            <button
              type="button"
              onClick={openAddProject}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مشروع للمعرض</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects
              .filter((p) => p.status !== 'canceled')
              .map((proj) => {
                const isHidden = hiddenProjectsSet.has(proj.id);
                const cover = proj.sitePhotos?.[0];
                return (
                  <div
                    key={proj.id}
                    className={`bg-slate-900/80 border rounded-2xl p-4 space-y-3 ${
                      isHidden ? 'border-slate-800/60 opacity-65' : 'border-slate-800'
                    }`}
                  >
                    {cover && (
                      <div className="aspect-[16/9] rounded-xl overflow-hidden border border-slate-800">
                        <img src={cover} alt={proj.projectName} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <div>
                      <div className="text-[11px] font-bold text-amber-400">
                        {PROJECT_STATUS_OPTIONS.find((s) => s.value === proj.status)?.label || proj.status}
                        {proj.assignedEngineer ? ` · م. ${proj.assignedEngineer}` : ''}
                      </div>
                      <h4 className="text-sm font-black text-white mt-0.5">{proj.projectName}</h4>
                      {proj.notes && <p className="text-xs text-slate-400 mt-1 line-clamp-2">{proj.notes}</p>}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditProject(proj)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                          <span>تعديل</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleHiddenId('hiddenProjectIds', proj.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 border ${
                            isHidden
                              ? 'bg-slate-950 border-slate-700 text-slate-400'
                              : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                          }`}
                        >
                          {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{isHidden ? 'مخفي' : 'ظاهر'}</span>
                        </button>
                      </div>

                      {confirmDeleteProjId === proj.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteProject(proj.id);
                              setConfirmDeleteProjId(null);
                              notify('ok', 'تم حذف المشروع.');
                            }}
                            className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-bold"
                          >
                            حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProjId(null)}
                            className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-[11px]"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProjId(proj.id)}
                          className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15"
                          title="حذف المشروع"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>

          {/* Competitive Advantages Editor */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white border-b border-slate-800 pb-3">
              نقاط القوة والمزايا التنافسية
            </h3>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">عنوان قسم المزايا</label>
              <input
                type="text"
                value={siteConfig.advantagesTitle || ''}
                onChange={(e) => patchSiteConfig({ advantagesTitle: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {advantages.map((adv, idx) => (
                <div key={idx} className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={adv.index}
                      onChange={(e) => updateAdvantage(idx, { index: e.target.value })}
                      className="w-14 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-amber-400 font-mono text-center focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="text"
                      value={adv.title}
                      onChange={(e) => updateAdvantage(idx, { title: e.target.value })}
                      placeholder="عنوان الميزة"
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={adv.description}
                    onChange={(e) => updateAdvantage(idx, { description: e.target.value })}
                    placeholder="وصف الميزة"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-amber-500 resize-none"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Key Metrics & Stats Editor */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white border-b border-slate-800 pb-3">
              أرقام وإحصائيات الثقة بالصفحة الرئيسية
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {statsList.map((st, idx) => (
                <div key={st.id || idx} className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2">
                  <input
                    type="text"
                    value={st.value}
                    onChange={(e) => updateStat(idx, { value: e.target.value })}
                    placeholder="القيمة (+500)"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-sm text-amber-400 font-black focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    value={st.label}
                    onChange={(e) => updateStat(idx, { label: e.target.value })}
                    placeholder="العنوان"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    value={st.note || ''}
                    onChange={(e) => updateStat(idx, { note: e.target.value })}
                    placeholder="ملاحظة مختصرة"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300 focus:outline-none focus:border-amber-500"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Certifications & Standards Editor */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-black text-white border-b border-slate-800 pb-3">
              الشهادات ومعايير الجودة الهندسية
            </h3>
            <input
              type="text"
              value={siteConfig.certificationsTitle || ''}
              onChange={(e) => patchSiteConfig({ certificationsTitle: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {certsList.map((c, idx) => (
                <div key={c.id || idx} className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={c.code}
                      onChange={(e) => updateCert(idx, { code: e.target.value })}
                      className="w-36 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-amber-400 focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="text"
                      value={c.title}
                      onChange={(e) => updateCert(idx, { title: e.target.value })}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <input
                    type="text"
                    value={c.issuer}
                    onChange={(e) => updateCert(idx, { issuer: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 focus:outline-none focus:border-amber-500"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Testimonials & FAQ Editors */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-base font-black text-white">آراء وثقة العملاء</h3>
                <button
                  type="button"
                  onClick={addTestimonial}
                  disabled={testimonialsList.length >= 8}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-300 flex items-center gap-1 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" /> إضافة شهادة
                </button>
              </div>
              <input
                type="text"
                value={siteConfig.testimonialsTitle || ''}
                onChange={(e) => patchSiteConfig({ testimonialsTitle: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <div className="space-y-3">
                {testimonialsList.map((t, idx) => (
                  <div key={t.id || idx} className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={t.author}
                        onChange={(e) => updateTestimonial(idx, { author: e.target.value })}
                        placeholder="الجهة / المنطقة"
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold"
                      />
                      <input
                        type="text"
                        value={t.sector}
                        onChange={(e) => updateTestimonial(idx, { sector: e.target.value })}
                        placeholder="نوع النظام"
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-amber-300"
                      />
                      {testimonialsList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeTestimonial(idx)}
                          className="p-1.5 text-red-400 hover:bg-red-500/15 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={t.quote}
                      onChange={(e) => updateTestimonial(idx, { quote: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 resize-none"
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-base font-black text-white">الأسئلة الشائعة (FAQ)</h3>
                <button
                  type="button"
                  onClick={addFaq}
                  disabled={faqsList.length >= 12}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-300 flex items-center gap-1 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" /> إضافة سؤال
                </button>
              </div>
              <input
                type="text"
                value={siteConfig.faqTitle || ''}
                onChange={(e) => patchSiteConfig({ faqTitle: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <div className="space-y-3">
                {faqsList.map((f, idx) => (
                  <div key={f.id || idx} className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={f.question}
                        onChange={(e) => updateFaq(idx, { question: e.target.value })}
                        placeholder="السؤال"
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-bold"
                      />
                      {faqsList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeFaq(idx)}
                          className="p-1.5 text-red-400 hover:bg-red-500/15 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={f.answer}
                      onChange={(e) => updateFaq(idx, { answer: e.target.value })}
                      placeholder="الإجابة"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 resize-none"
                    />
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 6: CUSTOMER INQUIRIES & PRIVATE EMAIL RECIPIENTS */}
      {subTab === 'inquiries' && (
        <div className="space-y-6">
          {/* Private Email Recipients */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <Mail className="w-4 h-4 text-amber-400" />
                  <span>إعدادات استلام طلبات الزبائن عبر البريد الإلكتروني</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  عناوين البريد المسجّلة هنا سرية ولا تظهر أبداً في الواجهة العامة، وتصلك عليها كل رسائل العملاء فور إرسالها.
                </p>
              </div>
              <span
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                  emailStatus.configured
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                }`}
              >
                {emailStatus.configured
                  ? `الإرسال التلقائي مفعّل (${emailStatus.provider})`
                  : 'الحفظ بالسجل مفعّل · بانتظار SMTP/Resend لإرسال البريد'}
              </span>
            </div>

            {!emailStatus.configured && (
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 leading-relaxed">
                لإرسال إشعار فوري إلى كلا البريدين عند كل طلب جديد، أضف{' '}
                <code className="text-amber-300 font-mono">SMTP_USER</code> و{' '}
                <code className="text-amber-300 font-mono">SMTP_PASS</code> (كلمة مرور تطبيق Gmail) أو{' '}
                <code className="text-amber-300 font-mono">RESEND_API_KEY</code> في متغيرات البيئة على الخادم.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {inquiryEmailsList.map((email) => (
                <div
                  key={email}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <Mail className="w-3.5 h-3.5 text-amber-400" />
                  <span dir="ltr" className="font-mono">
                    {email}
                  </span>
                  {inquiryEmailsList.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveInquiryEmail(email)}
                      className="text-red-400 hover:text-red-300 p-0.5"
                      aria-label={`حذف ${email}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 max-w-lg">
              <input
                type="email"
                dir="ltr"
                value={newInquiryEmail}
                onChange={(e) => setNewInquiryEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddInquiryEmail();
                  }
                }}
                placeholder="name@company.com"
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={handleAddInquiryEmail}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة بريد</span>
              </button>
            </div>
          </section>

          {/* Customer Inquiries List */}
          <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <Inbox className="w-4 h-4 text-amber-400" />
                  <span>سجل طلبات المعاينة وعروض الأسعار ({inquiries.length})</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  كافة الطلبات المرسلة من الزوار عبر الموقع الخارجي أو حاسبة المنظومة.
                </p>
              </div>
              <button
                type="button"
                disabled={inquiriesLoading}
                onClick={() => void loadInquiries(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-xs font-bold text-white flex items-center gap-1.5 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${inquiriesLoading ? 'animate-spin' : ''}`} />
                <span>تحديث السجل</span>
              </button>
            </div>

            {inquiriesError && (
              <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs font-bold text-red-300">
                {inquiriesError}
              </div>
            )}

            {inquiriesLoading && inquiries.length === 0 ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                <span>جاري تحميل الطلبات...</span>
              </div>
            ) : inquiries.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 bg-slate-950/60 border border-slate-800 rounded-xl">
                لا توجد طلبات مسجلة من الموقع الخارجي حتى الآن.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {inquiries.map((inq) => {
                  const cleanDigits = inq.phone.replace(/\D/g, '');
                  const waPhone = cleanDigits.startsWith('0')
                    ? `970${cleanDigits.slice(1)}`
                    : cleanDigits;
                  const waMsg = encodeURIComponent(
                    `مرحباً ${inq.name}، معكم الفريق الهندسي في شركة الروافد بخصوص طلبكم: ${(
                      inq.itemsSummary || []
                    ).join('، ')}`
                  );
                  return (
                    <div
                      key={inq.id}
                      className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-black text-white">{inq.name}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {inq.company ? `${inq.company} · ` : ''}
                            {inq.city || 'غير محدد'} ·{' '}
                            {inq.createdAt
                              ? new Date(inq.createdAt).toLocaleString('ar-EG', {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                })
                              : ''}
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border shrink-0 ${
                            inq.emailDelivered
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                              : 'bg-slate-800 border-slate-700 text-slate-300'
                          }`}
                        >
                          {inq.emailDelivered ? 'أُرسل للبريد' : 'محفوظ بالسجل'}
                        </span>
                      </div>

                      {Array.isArray(inq.itemsSummary) && inq.itemsSummary.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {inq.itemsSummary.map((item, idx) => (
                            <span
                              key={idx}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 text-[11px] font-semibold"
                            >
                              {item}
                            </span>
                          ))}
                        </div>
                      )}

                      {inq.notes && (
                        <p className="text-xs text-slate-300 bg-slate-900/90 border border-slate-800/80 rounded-xl p-2.5 leading-relaxed">
                          {inq.notes}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                        <div className="flex items-center gap-2">
                          <a
                            href={`tel:${inq.phone}`}
                            dir="ltr"
                            className="text-xs font-mono font-bold text-amber-300 hover:text-amber-200 flex items-center gap-1.5"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>{inq.phone}</span>
                          </a>
                          <select
                            value={inq.status || 'new'}
                            onChange={async (e) => {
                              const nextStatus = e.target.value as PublicInquiryStatus;
                              setInquiries((curr) =>
                                curr.map((item) =>
                                  item.id === inq.id ? { ...item, status: nextStatus } : item
                                )
                              );
                              await updatePublicInquiryStatus(inq.id, nextStatus);
                              notify('ok', 'تم تحديث حالة الطلب.');
                            }}
                            className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-bold text-slate-200 focus:outline-none focus:border-amber-500"
                          >
                            <option value="new">جديد</option>
                            <option value="contacted">تم التواصل</option>
                            <option value="quoted">تم التسعير</option>
                            <option value="closed">مغلق</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <a
                            href={`https://wa.me/${waPhone}?text=${waMsg}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>واتساب</span>
                          </a>
                          {confirmDeleteInqId === inq.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  setConfirmDeleteInqId(null);
                                  setInquiries((curr) => curr.filter((x) => x.id !== inq.id));
                                  await deletePublicInquiry(inq.id);
                                  notify('ok', 'تم حذف الطلب من السجل.');
                                }}
                                className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-bold"
                              >
                                تأكيد
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteInqId(null)}
                                className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-[11px]"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteInqId(inq.id)}
                              className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15"
                              title="حذف الطلب"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

    </div>
  );
};
