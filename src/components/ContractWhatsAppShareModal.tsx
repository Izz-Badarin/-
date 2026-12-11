import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Eye,
  FileDown,
  FilePlus2,
  FileText,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  MessageCircle,
  Paperclip,
  Plus,
  RefreshCw,
  Save,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ContractAttachment,
  ContractEquipmentItem,
  ContractState,
  Product,
  Project,
} from '../types';
import { CONTRACT_CURRENCY_META } from '../mockData';
import { RawafidLogo } from './RawafidLogo';
import { buildWhatsAppUrl, normalizeWhatsAppPhone } from '../utils/whatsapp';
import {
  exportElementToPngFile,
  generateA4PagesPdfFile,
  triggerBlobDownload,
} from '../utils/pdfExport';
import {
  BUILT_IN_WHATSAPP_TEMPLATES,
  buildContractWhatsAppTableMessage,
  compressImageToDataUrl,
  ContractSummaryMetrics,
  ContractWhatsAppTemplate,
  formatContractMoney,
  getContractExpiryDateForDisplay,
  getContractTypeArabicLabel,
  resolveContractWhatsAppVariables,
  urlOrDataUrlToFile,
  WHATSAPP_DYNAMIC_VARIABLES,
} from '../utils/contractWhatsAppFormatter';
import { extractPanelAndSystemCounts } from '../utils/contractCalculator';
import { useAppSettings } from '../contexts/SettingsContext';

interface ContractWhatsAppShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  contractId: string;
  contractState: ContractState;
  metrics: ContractSummaryMetrics;
  catalog: ContractEquipmentItem[];
  initialPhone: string;
  companyNameAr: string;
  companyPhone?: string;
  companyAddress?: string;
  customLogoUrl?: string;
  contractA4ContainerRef: React.RefObject<HTMLDivElement | null>;
  initialMode?: 'image' | 'table';
  initialIntroNote?: string;
  contractAttachments?: ContractAttachment[];
  projects?: Project[];
  products?: Product[];
  onAddContractAttachment?: (attachment: ContractAttachment) => void;
  onDeleteContractAttachment?: (attachmentId: string) => void;
  onSyncPhoneToContract?: (contractId: string, phone: string) => void;
  onRecordSent?: (contractId: string, phone: string) => void;
  onNotify?: (msg: string) => void;
}

interface ExtraImageItem {
  id: string;
  file: File;
  previewUrl: string;
}

interface DbGalleryItem {
  id: string;
  source: 'contract_attachment' | 'project_photo' | 'product_image';
  title: string;
  subtitle?: string;
  src: string;
  attachmentId?: string;
  isPdf?: boolean;
  mimeType?: string;
  matchesContract?: boolean;
}

export const ContractWhatsAppShareModal: React.FC<ContractWhatsAppShareModalProps> = ({
  isOpen,
  onClose,
  contractId,
  contractState,
  metrics,
  catalog,
  initialPhone,
  companyNameAr,
  companyPhone,
  companyAddress,
  customLogoUrl,
  contractA4ContainerRef,
  initialMode = 'image',
  initialIntroNote,
  contractAttachments = [],
  projects = [],
  products = [],
  onAddContractAttachment,
  onDeleteContractAttachment,
  onSyncPhoneToContract,
  onRecordSent,
  onNotify,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const directContractPdfInputRef = useRef<HTMLInputElement | null>(null);
  const extraPdfInputRef = useRef<HTMLInputElement | null>(null);
  const extraImgInputRef = useRef<HTMLInputElement | null>(null);
  const mixedDropInputRef = useRef<HTMLInputElement | null>(null);
  const dbScanUploadInputRef = useRef<HTMLInputElement | null>(null);

  const { settings, updateSettings } = useAppSettings();
  const [phone, setPhone] = useState(initialPhone);
  const customTemplates: ContractWhatsAppTemplate[] = useMemo(
    () => (Array.isArray(settings.customWaTemplates) ? settings.customWaTemplates : []),
    [settings.customWaTemplates]
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('tpl-pdf-concise');
  const [draftMessageBody, setDraftMessageBody] = useState<string>('');
  const [showSaveTemplateForm, setShowSaveTemplateForm] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [showResolvedPreview, setShowResolvedPreview] = useState(true);

  // Attachment controls
  const [attachClientPdf, setAttachClientPdf] = useState(true);
  const [uploadedContractPdf, setUploadedContractPdf] = useState<File | null>(null);
  const [attachSummaryPng, setAttachSummaryPng] = useState(false);
  const [showPngPreviewCard, setShowPngPreviewCard] = useState(false);
  const [extraPdfs, setExtraPdfs] = useState<File[]>([]);
  const [extraImages, setExtraImages] = useState<ExtraImageItem[]>([]);
  const [selectedDbItemIds, setSelectedDbItemIds] = useState<string[]>([]);
  const [dbGalleryTab, setDbGalleryTab] = useState<'all' | 'contracts' | 'projects' | 'products'>('all');
  const [dbSearchQuery, setDbSearchQuery] = useState('');
  const [isDragOverDropzone, setIsDragOverDropzone] = useState(false);
  const [scanTitleInput, setScanTitleInput] = useState('');
  const [isUploadingScan, setIsUploadingScan] = useState(false);

  const [isBusy, setIsBusy] = useState(false);
  const [stepFeedback, setStepFeedback] = useState<string | null>(null);
  const [pdfReadyName, setPdfReadyName] = useState<string | null>(null);
  const [fileUploadProgress, setFileUploadProgress] = useState<{
    active: boolean;
    percent: number;
    label: string;
    completed?: boolean;
  } | null>(null);

  const allTemplates = useMemo(
    () => [...BUILT_IN_WHATSAPP_TEMPLATES, ...customTemplates],
    [customTemplates]
  );

  const effectiveMetrics = useMemo<ContractSummaryMetrics>(() => {
    const extracted = extractPanelAndSystemCounts(contractState.selectedItems || [], catalog);
    return {
      inverterKw: metrics.inverterKw || extracted.inverterKw,
      solarKwp: metrics.solarKwp || extracted.solarKwp,
      windKw: metrics.windKw || extracted.windKw,
      batteryKwh: metrics.batteryKwh ?? extracted.batteryKwh,
      batteryCount: metrics.batteryCount ?? extracted.batteryCount,
      panelCount: metrics.panelCount ?? extracted.panelCount,
    };
  }, [contractState.selectedItems, catalog, metrics]);

  const generatedTableMessage = useMemo(
    () =>
      buildContractWhatsAppTableMessage({
        state: contractState,
        metrics: effectiveMetrics,
        companyNameAr,
        catalog,
        customIntro: initialIntroNote,
        includeEquipmentRows: true,
      }),
    [contractState, effectiveMetrics, companyNameAr, catalog, initialIntroNote]
  );

  const prevInitKeyRef = useRef<string>('');

  useEffect(() => {
    if (!isOpen) {
      prevInitKeyRef.current = '';
      return;
    }
    const initKey = `${contractId}::${initialMode}::${initialIntroNote || ''}`;
    if (prevInitKeyRef.current === initKey) return;
    prevInitKeyRef.current = initKey;

    const latestCustomTemplates = customTemplates;

    setPhone(initialPhone || contractState.clientPhone || '');
    const defaultTplId = initialMode === 'table' ? 'tpl-full-table' : 'tpl-pdf-concise';
    setSelectedTemplateId(defaultTplId);
    if (initialIntroNote && initialIntroNote.trim()) {
      setDraftMessageBody(
        resolveContractWhatsAppVariables(initialIntroNote.trim(), {
          state: contractState,
          companyNameAr,
          companyPhone,
          metrics: effectiveMetrics,
          catalog,
        })
      );
    } else if (defaultTplId === 'tpl-full-table') {
      setDraftMessageBody(generatedTableMessage);
    } else {
      const found = [...BUILT_IN_WHATSAPP_TEMPLATES, ...latestCustomTemplates].find(
        (t) => t.id === defaultTplId
      );
      setDraftMessageBody(
        resolveContractWhatsAppVariables(found?.body || '', {
          state: contractState,
          companyNameAr,
          companyPhone,
          metrics: effectiveMetrics,
          catalog,
        })
      );
    }
    setAttachClientPdf(true);
    setUploadedContractPdf(null);
    setAttachSummaryPng(false);
    setShowPngPreviewCard(false);
    setExtraPdfs([]);
    setExtraImages((prev) => {
      prev.forEach((img) => URL.revokeObjectURL(img.previewUrl));
      return [];
    });
    setSelectedDbItemIds([]);
    setDbGalleryTab('all');
    setDbSearchQuery('');
    setScanTitleInput(`مرفق عقد - ${contractState.contractNumber || ''}`);
    setStepFeedback(null);
    setPdfReadyName(null);
    setFileUploadProgress(null);
  }, [isOpen, contractId, initialPhone, initialMode, initialIntroNote, generatedTableMessage, contractState, companyNameAr, companyPhone, effectiveMetrics, catalog]);

  const dbGalleryItems = useMemo<DbGalleryItem[]>(() => {
    const activeNum = (contractState.contractNumber || '').trim().toLowerCase();
    const activeClient = (contractState.clientName || '').trim().toLowerCase();
    const items: DbGalleryItem[] = [];
    contractAttachments.forEach((att) => {
      const isPdf =
        att.mimeType === 'application/pdf' ||
        att.dataUrl.startsWith('data:application/pdf') ||
        att.title.toLowerCase().endsWith('.pdf');
      const attNum = (att.contractNumber || '').trim().toLowerCase();
      const attClient = (att.clientName || '').trim().toLowerCase();
      const matchesContract = Boolean(
        (activeNum && attNum && attNum === activeNum) ||
          (activeClient && attClient && attClient === activeClient)
      );
      items.push({
        id: `att:${att.id}`,
        attachmentId: att.id,
        source: 'contract_attachment',
        title: att.title,
        subtitle: att.contractNumber || att.clientName || att.uploadedAt?.slice(0, 10),
        src: att.dataUrl,
        isPdf,
        mimeType: att.mimeType,
        matchesContract,
      });
    });
    projects.forEach((proj) => {
      const matchesContract = Boolean(
        activeClient && (proj.clientName || '').trim().toLowerCase() === activeClient
      );
      (proj.sitePhotos || []).forEach((photoUrl, idx) => {
        if (!photoUrl) return;
        items.push({
          id: `proj:${proj.id}:${idx}`,
          source: 'project_photo',
          title: `${proj.projectName} (${idx + 1})`,
          subtitle: proj.clientName,
          src: photoUrl,
          isPdf: photoUrl.startsWith('data:application/pdf') || photoUrl.toLowerCase().endsWith('.pdf'),
          matchesContract,
        });
      });
    });
    products.forEach((prod) => {
      if (!prod.imageUrl) return;
      items.push({
        id: `prod:${prod.id}`,
        source: 'product_image',
        title: prod.name,
        subtitle: prod.brand,
        src: prod.imageUrl,
        isPdf: false,
      });
    });
    return items.sort((a, b) => Number(Boolean(b.matchesContract)) - Number(Boolean(a.matchesContract)));
  }, [contractAttachments, projects, products, contractState.contractNumber, contractState.clientName]);

  const visibleDbItems = useMemo(() => {
    const q = dbSearchQuery.trim().toLowerCase();
    return dbGalleryItems.filter((item) => {
      if (dbGalleryTab === 'contracts' && item.source !== 'contract_attachment') return false;
      if (dbGalleryTab === 'projects' && item.source !== 'project_photo') return false;
      if (dbGalleryTab === 'products' && item.source !== 'product_image') return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.subtitle || '').toLowerCase().includes(q)
      );
    });
  }, [dbGalleryItems, dbGalleryTab, dbSearchQuery]);

  if (!isOpen) return null;

  const safeNum = (contractState.contractNumber || 'contract').replace(/[^0-9A-Za-z\u0600-\u06FF_-]/g, '_');
  const typeLabel = getContractTypeArabicLabel(
    contractState.contractType,
    contractState.maintenanceReason
  );
  const expiryDate = getContractExpiryDateForDisplay(contractState);
  const remaining = Math.max(
    0,
    (Number(contractState.contractTotal) || 0) - (Number(contractState.downPayment) || 0)
  );
  const installmentValue =
    contractState.installmentsCount > 0 ? remaining / contractState.installmentsCount : 0;
  const currencyMeta = CONTRACT_CURRENCY_META[contractState.currency];

  const resolvedOutgoingText = resolveContractWhatsAppVariables(draftMessageBody, {
    state: contractState,
    companyNameAr,
    companyPhone,
    metrics: effectiveMetrics,
    catalog,
  });

  const canUseWebShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function';

  const handleSelectTemplate = (tpl: ContractWhatsAppTemplate) => {
    setSelectedTemplateId(tpl.id);
    if (tpl.mode === 'full_table') {
      setDraftMessageBody(generatedTableMessage);
    } else {
      setDraftMessageBody(
        resolveContractWhatsAppVariables(tpl.body, {
          state: contractState,
          companyNameAr,
          companyPhone,
          metrics: effectiveMetrics,
          catalog,
        })
      );
    }
  };

  const handleRefreshFromSelectedContract = () => {
    const activeTpl = allTemplates.find((t) => t.id === selectedTemplateId) || BUILT_IN_WHATSAPP_TEMPLATES[0];
    handleSelectTemplate(activeTpl);
    setStepFeedback('تم تحديث تفاصيل النظام والعميل تلقائياً من العقد المختار.');
  };

  const handleInsertDynamicVariable = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setDraftMessageBody((prev) => `${prev}${prev.endsWith(' ') || prev === '' ? '' : ' '}${token}`);
      return;
    }
    const start = el.selectionStart ?? draftMessageBody.length;
    const end = el.selectionEnd ?? draftMessageBody.length;
    const next = draftMessageBody.slice(0, start) + token + draftMessageBody.slice(end);
    setDraftMessageBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + token.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleSaveCustomTemplate = () => {
    const trimmedName = newTemplateName.trim();
    if (!trimmedName || !draftMessageBody.trim()) return;
    const created: ContractWhatsAppTemplate = {
      id: `tpl-custom-${Date.now()}`,
      name: trimmedName,
      description: 'قالب واتساب مخصص محفوظ',
      mode: 'concise_pdf',
      body: draftMessageBody,
      isCustom: true,
    };
    const nextTemplates = [...customTemplates, created];
    updateSettings({ customWaTemplates: nextTemplates });
    setSelectedTemplateId(created.id);
    setNewTemplateName('');
    setShowSaveTemplateForm(false);
    setStepFeedback(`تم حفظ قالب "${trimmedName}" ومزامنته سحابياً مع إعدادات القوالب المهنية.`);
  };

  const handleDeleteCustomTemplate = (id: string) => {
    const nextTemplates = customTemplates.filter((t) => t.id !== id);
    updateSettings({ customWaTemplates: nextTemplates });
    if (selectedTemplateId === id) {
      const def = BUILT_IN_WHATSAPP_TEMPLATES[0];
      setSelectedTemplateId(def.id);
      setDraftMessageBody(
        resolveContractWhatsAppVariables(def.body, {
          state: contractState,
          companyNameAr,
          companyPhone,
          metrics: effectiveMetrics,
          catalog,
        })
      );
    }
  };

  // Client copy ONLY PDF generator
  const generateClientOnlyPdfBundle = async () => {
    const container = contractA4ContainerRef.current;
    const hasClientWrapper = Boolean(container?.querySelector('.contract-copy-client .contract-a4-page'));
    return generateA4PagesPdfFile(container, `rawafid-contract-${safeNum}-client.pdf`, {
      pageSelector: hasClientWrapper ? '.contract-copy-client .contract-a4-page' : '.contract-a4-page',
    });
  };

  const generateCardPngBundle = async () => {
    return exportElementToPngFile(cardRef.current, `rawafid-summary-${safeNum}.png`, 2);
  };

  const handleDirectContractPdfSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setStepFeedback('يرجى اختيار ملف بصيغة PDF فقط لملف العقد.');
      return;
    }

    setFileUploadProgress({
      active: true,
      percent: 15,
      label: `جاري رفع ملف PDF الخاص بالعقد (${file.name})...`,
    });

    const reader = new FileReader();
    reader.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(92, Math.max(20, Math.round((evt.loaded / evt.total) * 100)));
        setFileUploadProgress({
          active: true,
          percent: pct,
          label: `جاري رفع ملف العقد (${file.name}) — ${pct}%`,
        });
      }
    };
    reader.onload = () => {
      setUploadedContractPdf(file);
      setAttachClientPdf(true);
      setPdfReadyName(file.name);
      setFileUploadProgress({
        active: false,
        percent: 100,
        completed: true,
        label: `تم رفع ملف PDF الخاص بالعقد بنجاح (${file.name})`,
      });
      setStepFeedback(`تم رفع ملف PDF الخاص بالعقد "${file.name}" وتحديده كمرفق رسمي للعميل.`);
      onNotify?.(`تم رفع ملف PDF الخاص بالعقد "${file.name}" بنجاح.`);
    };
    reader.onerror = () => {
      setFileUploadProgress(null);
      setStepFeedback('تعذر قراءة ملف PDF المرفوع.');
    };
    reader.readAsArrayBuffer(file);
  };

  const appendMixedFilesFromDevice = (incomingFiles: File[]) => {
    const pdfs: File[] = [];
    const imgs: ExtraImageItem[] = [];

    incomingFiles.forEach((file, idx) => {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        pdfs.push(file);
      } else if (file.type.startsWith('image/')) {
        imgs.push({
          id: `ext-img-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          file,
          previewUrl: URL.createObjectURL(file),
        });
      }
    });

    if (pdfs.length > 0) setExtraPdfs((prev) => [...prev, ...pdfs]);
    if (imgs.length > 0) setExtraImages((prev) => [...prev, ...imgs]);

    const addedCount = pdfs.length + imgs.length;
    if (addedCount > 0) {
      setFileUploadProgress({
        active: false,
        percent: 100,
        completed: true,
        label: `تمت إضافة ${pdfs.length > 0 ? `${pdfs.length} ملف PDF` : ''}${
          pdfs.length > 0 && imgs.length > 0 ? ' و ' : ''
        }${imgs.length > 0 ? `${imgs.length} صورة` : ''} للمرفقات`,
      });
      setStepFeedback(`تمت إضافة ${addedCount} مرفق(ات) إلى قائمة الإرسال بنجاح.`);
    } else {
      setStepFeedback('يرجى اختيار ملفات بصيغة صور (JPG/PNG) أو PDF فقط.');
    }
  };

  const handleMixedFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length > 0) appendMixedFilesFromDevice(files);
  };

  const handleExtraPdfsSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (files.length > 0) {
      setExtraPdfs((prev) => [...prev, ...files]);
      setFileUploadProgress({
        active: false,
        percent: 100,
        completed: true,
        label: `تم إرفاق ${files.length} ملف PDF إضافي بنجاح`,
      });
      setStepFeedback(`تمت إضافة ${files.length} ملف PDF إضافي للمرفقات.`);
    }
    e.target.value = '';
  };

  const handleExtraImagesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0) {
      const mapped: ExtraImageItem[] = files.map((file, idx) => ({
        id: `ext-img-${Date.now()}-${idx}`,
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      setExtraImages((prev) => [...prev, ...mapped]);
      setFileUploadProgress({
        active: false,
        percent: 100,
        completed: true,
        label: `تم إرفاق ${mapped.length} صورة من الجهاز بنجاح`,
      });
      setStepFeedback(`تمت إضافة ${mapped.length} صورة إضافية من الجهاز.`);
    }
    e.target.value = '';
  };

  const handleUploadScannedCopyToDb = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImg = file.type.startsWith('image/');
    if (!isPdf && !isImg) {
      setStepFeedback('يرجى اختيار صورة أو ملف PDF فقط للحفظ في النظام.');
      return;
    }

    setIsUploadingScan(true);
    setFileUploadProgress({
      active: true,
      percent: 25,
      label: isPdf
        ? `جاري قراءة ملف PDF (${file.name})...`
        : `جاري ضغط ومعالجة صورة العقد (${file.name})...`,
    });
    try {
      const processed = await compressImageToDataUrl(file, 175000);
      if (isPdf && processed.dataUrl.length > 185000) {
        setExtraPdfs((prev) => [...prev, file]);
        setFileUploadProgress({
          active: false,
          percent: 100,
          completed: true,
          label: `تم إرفاق ملف PDF (${file.name}) مباشرة في هذه الرسالة`,
        });
        setStepFeedback(
          `ملف PDF "${file.name}" حجمه يتجاوز الحد السحابي لحفظ المرفقات (135 KB)؛ تمت إضافته مباشرة لمرفقات هذه الرسالة.`
        );
        return;
      }

      setFileUploadProgress({
        active: true,
        percent: 75,
        label: 'جاري حفظ المرفق في قاعدة بيانات النظام...',
      });
      const cleanTitle =
        scanTitleInput.trim() ||
        file.name.replace(/\.[^.]+$/, '') ||
        `مرفق عقد ${contractState.contractNumber}`;
      const newAtt: ContractAttachment = {
        id: `catt-${Date.now()}`,
        title: cleanTitle.slice(0, 160),
        category: 'scanned_contract',
        contractNumber: contractState.contractNumber,
        clientName: contractState.clientName,
        dataUrl: processed.dataUrl,
        mimeType: processed.mimeType,
        uploadedAt: new Date().toISOString(),
      };
      onAddContractAttachment?.(newAtt);
      const galleryId = `att:${newAtt.id}`;
      setSelectedDbItemIds((prev) => (prev.includes(galleryId) ? prev : [...prev, galleryId]));
      setDbGalleryTab('contracts');
      setFileUploadProgress({
        active: false,
        percent: 100,
        completed: true,
        label: `تم حفظ "${newAtt.title}" في النظام وتحديده للإرسال`,
      });
      setStepFeedback(`تم حفظ "${newAtt.title}" في قاعدة البيانات وتحديده للإرسال.`);
      onNotify?.(`تم حفظ المرفق "${newAtt.title}" في قاعدة بيانات النظام.`);
    } catch {
      setFileUploadProgress(null);
      setStepFeedback('تعذر معالجة وحفظ الملف في قاعدة البيانات.');
    } finally {
      setIsUploadingScan(false);
    }
  };

  const toggleDbGalleryItem = (itemId: string) => {
    setSelectedDbItemIds((prev) =>
      prev.includes(itemId) ? prev.filter((x) => x !== itemId) : [...prev, itemId]
    );
  };

  const collectAllSelectedFiles = async (
    onProgress?: (percent: number, label: string) => void
  ): Promise<File[]> => {
    const files: File[] = [];
    if (attachClientPdf) {
      if (uploadedContractPdf) {
        onProgress?.(40, `جاري إرفاق ملف PDF العقد المرفوع (${uploadedContractPdf.name})...`);
        setPdfReadyName(uploadedContractPdf.name);
        files.push(uploadedContractPdf);
      } else {
        onProgress?.(20, 'جاري تجهيز ملف PDF نسخة العميل الرسمية...');
        const pdfRes = await generateClientOnlyPdfBundle();
        setPdfReadyName(pdfRes.filename);
        files.push(pdfRes.file);
        onProgress?.(55, `تم تجهيز ملف PDF (${pdfRes.filename})...`);
      }
    }
    if (attachSummaryPng && cardRef.current) {
      onProgress?.(70, 'جاري تجهيز صورة بطاقة ملخص العقد PNG...');
      const pngRes = await generateCardPngBundle();
      files.push(pngRes.file);
    }
    extraPdfs.forEach((f) => files.push(f));
    extraImages.forEach((img) => files.push(img.file));

    if (selectedDbItemIds.length > 0) {
      onProgress?.(82, `جاري تجهيز ${selectedDbItemIds.length} مرفق(ات) مختارة من النظام...`);
    }
    for (const dbId of selectedDbItemIds) {
      const found = dbGalleryItems.find((g) => g.id === dbId);
      if (!found) continue;
      const safeTitle = (found.title || 'attachment').replace(/[^0-9A-Za-z\u0600-\u06FF_-]/g, '_');
      const baseName = found.isPdf && !safeTitle.toLowerCase().endsWith('.pdf')
        ? `rawafid-${safeTitle}.pdf`
        : `rawafid-${safeTitle}`;
      const converted = await urlOrDataUrlToFile(found.src, baseName);
      if (converted) files.push(converted);
    }
    onProgress?.(100, files.length > 0 ? `تم تجهيز (${files.length}) مرفق(ات) للإرسال` : 'الرسالة جاهزة للإرسال');
    return files;
  };

  const handleDownloadClientPdfOnly = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setFileUploadProgress({
      active: true,
      percent: 30,
      label: uploadedContractPdf
        ? `جاري تنزيل ملف PDF المرفوع (${uploadedContractPdf.name})...`
        : 'جاري إنشاء ملف PDF نسخة العميل فقط...',
    });
    try {
      if (uploadedContractPdf) {
        triggerBlobDownload(uploadedContractPdf, uploadedContractPdf.name);
        setPdfReadyName(uploadedContractPdf.name);
        setFileUploadProgress({
          active: false,
          percent: 100,
          completed: true,
          label: `تم تنزيل ملف العقد المرفوع (${uploadedContractPdf.name})`,
        });
        setStepFeedback(`تم تحميل ملف العقد المرفوع بصيغة PDF (${uploadedContractPdf.name}).`);
      } else {
        const pdfRes = await generateClientOnlyPdfBundle();
        triggerBlobDownload(pdfRes.blob, pdfRes.filename);
        setPdfReadyName(pdfRes.filename);
        setFileUploadProgress({
          active: false,
          percent: 100,
          completed: true,
          label: `تم إنشاء وتنزيل نسخة العميل PDF (${pdfRes.filename})`,
        });
        setStepFeedback(`تم تحميل نسخة العميل فقط بصيغة PDF (${pdfRes.filename}).`);
        onNotify?.(`تم تصدير نسخة العميل فقط PDF (${pdfRes.filename}).`);
      }
    } catch (err) {
      setFileUploadProgress(null);
      setStepFeedback(err instanceof Error ? err.message : 'تعذر تصدير ملف PDF للعميل.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopyMessageText = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(resolvedOutgoingText);
      }
      setStepFeedback('تم نسخ نص رسالة الواتساب النهائية إلى الحافظة.');
    } catch {
      setStepFeedback('تعذر النسخ التلقائي — يمكنك تحديد النص ونسخه يدوياً.');
    }
  };

  const handleNativeShareBundle = async () => {
    if (isBusy || !canUseWebShareFiles) return;
    setIsBusy(true);
    setFileUploadProgress({
      active: true,
      percent: 10,
      label: 'جاري تجهيز المرفقات والرسالة للمشاركة المباشرة...',
    });
    try {
      const files = await collectAllSelectedFiles((percent, label) => {
        setFileUploadProgress({ active: true, percent, label });
      });
      if (files.length === 0) {
        setFileUploadProgress(null);
        setStepFeedback('لم يتم تحديد أي ملفات للمشاركة — يمكنك الإرسال النصي عبر زر واتساب.');
        return;
      }
      if (!navigator.canShare({ files })) {
        files.forEach((f, idx) => {
          setTimeout(() => triggerBlobDownload(f, f.name), idx * 180);
        });
        setFileUploadProgress({
          active: false,
          percent: 100,
          completed: true,
          label: `تم تجهيز وتنزيل ${files.length} مرفق لتمريرها في واتساب`,
        });
        setStepFeedback(`المتصفح لا يدعم إرسال ${files.length} ملف عبر المشاركة المباشرة؛ تم تنزيل المرفقات لتمريرها في واتساب.`);
        return;
      }
      await navigator.share({
        title: `عقد رقم ${contractState.contractNumber} — ${contractState.clientName}`,
        text: resolvedOutgoingText,
        files,
      });
      if (phone.trim()) onSyncPhoneToContract?.(contractId, phone);
      onRecordSent?.(contractId, phone);
      setFileUploadProgress({
        active: false,
        percent: 100,
        completed: true,
        label: `تمت مشاركة الرسالة مع ${files.length} مرفق بنجاح`,
      });
      setStepFeedback(`تمت مشاركة الرسالة مع ${files.length} مرفق بنجاح.`);
    } catch (err) {
      setFileUploadProgress(null);
      if ((err as Error)?.name !== 'AbortError') {
        setStepFeedback(err instanceof Error ? err.message : 'تعذر إتمام المشاركة المباشرة.');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleOpenWhatsAppAndPrepareFiles = () => {
    if (phone.trim()) {
      onSyncPhoneToContract?.(contractId, phone);
    }
    onRecordSent?.(contractId, phone);

    void (async () => {
      setIsBusy(true);
      if (totalAttachmentsCount > 0) {
        setFileUploadProgress({
          active: true,
          percent: 12,
          label: `جاري رفع وتجهيز (${totalAttachmentsCount}) مرفق للإرسال عبر واتساب...`,
        });
      }
      try {
        const files = await collectAllSelectedFiles((percent, label) => {
          setFileUploadProgress({ active: true, percent, label });
        });
        if (files.length > 0) {
          files.forEach((file, idx) => {
            setTimeout(() => {
              triggerBlobDownload(file, file.name);
            }, idx * 180);
          });
          setFileUploadProgress({
            active: false,
            percent: 100,
            completed: true,
            label: `اكتمل تجهيز ورفع (${files.length}) مرفق(ات) — جاهزة للإرسال للعميل`,
          });
          setStepFeedback(
            `تم فتح واتساب وتنزيل (${files.length}) مرفق(ات) — يرجى سحبها وإفلاتها داخل محادثة العميل في واتساب.`
          );
          onNotify?.(
            `تم فتح واتساب وتجهيز ${files.length} مرفق(ات) للعميل ${contractState.clientName}.`
          );
        } else {
          setFileUploadProgress(null);
          setStepFeedback('تم فتح واتساب بالرسالة المنسقة بدون ملفات مرفقة.');
        }
      } catch (err) {
        setFileUploadProgress(null);
        setStepFeedback(err instanceof Error ? err.message : 'تعذر تجهيز بعض المرفقات.');
      } finally {
        setIsBusy(false);
      }
    })();
  };

  const normalizedPhone = normalizeWhatsAppPhone(phone);
  const totalAttachmentsCount =
    (attachClientPdf ? 1 : 0) +
    (attachSummaryPng ? 1 : 0) +
    extraPdfs.length +
    extraImages.length +
    selectedDbItemIds.length;

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="إرسال العقد والمرفقات عبر WhatsApp"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[95vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-white truncate">
                إرسال العقد والمرفقات عبر WhatsApp (نسخة العميل فقط)
              </h3>
              <div className="text-[11px] text-slate-400 tabular-nums truncate">
                {contractState.contractNumber} · {contractState.clientName || 'بدون اسم عميل'} · {typeLabel}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          {/* Recipient Phone & Client-Copy Guarantee */}
          <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-3 items-stretch">
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-300">رقم واتساب العميل</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="مثال: 0599123456"
                className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 text-white font-mono tabular-nums focus:outline-none focus:border-emerald-500"
              />
              <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                {normalizedPhone ? `الرقم الدولي: +${normalizedPhone}` : 'أدخل رقم الهاتف للإرسال المباشر'}
              </div>
            </div>

            <div className="bg-emerald-950/25 border border-emerald-500/30 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  نظام تصدير نسخة العميل فقط مفعّل
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  عند تصدير الـ PDF للعميل يتم إرسال <strong>نسخة العميل فقط</strong> دون نسخة الشركة، مع رسالة مرافقة مهنية ومختصرة لا تكرر تفاصيل المستند المرفق.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleDownloadClientPdfOnly}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] flex items-center gap-1.5 transition disabled:opacity-60 shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
                تنزيل نسخة العميل PDF
              </button>
            </div>
          </div>

          {fileUploadProgress && (
            <div
              role="status"
              aria-live="polite"
              className={`rounded-xl border px-3.5 py-2.5 space-y-1.5 ${
                fileUploadProgress.active
                  ? 'border-sky-500/45 bg-sky-950/50 text-sky-100'
                  : 'border-emerald-500/45 bg-emerald-950/50 text-emerald-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span className="flex items-center gap-2">
                  {fileUploadProgress.active ? (
                    <Loader2 className="w-4 h-4 text-sky-400 animate-spin shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  {fileUploadProgress.label}
                </span>
                <span className="font-mono text-[11px] font-black tabular-nums">
                  {fileUploadProgress.percent}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-950/90 overflow-hidden border border-slate-800">
                <div
                  className={`h-full transition-all duration-300 ${
                    fileUploadProgress.active ? 'bg-sky-400' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${fileUploadProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          {stepFeedback && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/60 text-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                {stepFeedback}
              </span>
              {pdfReadyName && (
                <span className="text-[11px] text-emerald-300 font-mono shrink-0">{pdfReadyName}</span>
              )}
            </div>
          )}

          {/* Main 2-Column Workspace */}
          <div className="grid grid-cols-1 xl:grid-cols-[1.05fr_1fr] gap-4 items-start">
            {/* Column 1: Professional Templates, Dynamic Variables & Message */}
            <section className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <h4 className="text-sm font-black text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  1. اختيار قالب الرسالة والمتغيرات الديناميكية
                </h4>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleRefreshFromSelectedContract}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-[11px] font-bold flex items-center gap-1"
                    title="إعادة سحب القدرة الكلية وسعة التخزين ونوع النظام من العقد المختار"
                  >
                    <RefreshCw className="w-3 h-3" />
                    تحديث من العقد
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSaveTemplateForm((v) => !v)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-bold flex items-center gap-1"
                  >
                    <Save className="w-3 h-3" />
                    حفظ كقالب جديد
                  </button>
                </div>
              </div>

              {showSaveTemplateForm && (
                <div className="flex items-center gap-2 bg-slate-900 border border-amber-500/35 rounded-xl p-2.5">
                  <input
                    type="text"
                    value={newTemplateName}
                    onChange={(e) => setNewTemplateName(e.target.value)}
                    placeholder="اسم القالب الجديد (مثلاً: رسالة تسليم نهائي)"
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={handleSaveCustomTemplate}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs"
                  >
                    حفظ
                  </button>
                </div>
              )}

              {/* Templates Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {allTemplates.map((tpl) => {
                  const active = selectedTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      onClick={() => handleSelectTemplate(tpl)}
                      className={`p-2.5 rounded-xl border text-right cursor-pointer transition flex flex-col justify-between gap-1 ${
                        active
                          ? 'bg-emerald-500/15 border-emerald-500/60 text-white shadow-sm'
                          : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-bold text-[11px] leading-snug">{tpl.name}</span>
                        {tpl.isCustom && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCustomTemplate(tpl.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-red-400 shrink-0"
                            title="حذف القالب"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 leading-snug">{tpl.description}</span>
                    </div>
                  );
                })}
              </div>

              {/* Dynamic Variables Insertion Bar */}
              <div className="space-y-1.5 bg-slate-900/80 border border-slate-800 rounded-xl p-2.5">
                <div className="text-[11px] font-bold text-slate-300 flex items-center justify-between gap-2">
                  <span>إدراج متغير ديناميكي في موضع المؤشر:</span>
                  <span className="text-[10px] text-slate-400">يتم استبداله تلقائياً ببيانات العقد</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WHATSAPP_DYNAMIC_VARIABLES.map((v) => (
                    <button
                      key={v.token}
                      type="button"
                      onClick={() => handleInsertDynamicVariable(v.token)}
                      className="px-2 py-1 rounded-lg bg-slate-950 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-500/50 text-[10px] font-bold text-amber-300 transition flex items-center gap-1"
                      title={`إدراج ${v.token}`}
                    >
                      <Plus className="w-2.5 h-2.5" />
                      {v.token}
                    </button>
                  ))}
                </div>
              </div>

              {/* Message Textarea */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-300">
                    نص الرسالة (يدعم المتغيرات والتعديل الحر):
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowResolvedPreview((v) => !v)}
                    className="text-[11px] font-bold text-sky-400 hover:text-sky-300 flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {showResolvedPreview ? 'إخفاء المعاينة النهائية' : 'عرض المعاينة النهائية'}
                  </button>
                </div>
                <textarea
                  ref={textareaRef}
                  rows={6}
                  value={draftMessageBody}
                  onChange={(e) => setDraftMessageBody(e.target.value)}
                  dir="rtl"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-700 bg-slate-900 text-slate-100 text-xs leading-relaxed focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Live Interpolated Preview */}
              {showResolvedPreview && (
                <div className="bg-slate-900/95 border border-emerald-500/30 rounded-xl p-3 space-y-1.5">
                  <div className="text-[10px] font-bold text-emerald-400 flex items-center justify-between">
                    <span>معاينة الرسالة كما ستصل للعميل عبر واتساب:</span>
                    <span>متغيرات مفعّلة ✓</span>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-slate-200 leading-relaxed max-h-40 overflow-y-auto">
                    {resolvedOutgoingText}
                  </pre>
                </div>
              )}
            </section>

            {/* Column 2: Improved Attachments Manager (Unified Tray, Drag-and-Drop, Multi-PDF/Images & System DB Picker) */}
            <section className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <h4 className="text-sm font-black text-white flex items-center gap-2">
                  <Paperclip className="w-4 h-4 text-emerald-400" />
                  2. اختيار وإدارة المرفقات (صور + PDF + النظام)
                </h4>
                <span className="text-xs font-mono font-bold text-emerald-300 tabular-nums">
                  {totalAttachmentsCount} مرفق محدد
                </span>
              </div>

              {/* Unified Selected Attachments Summary Tray */}
              <div className="bg-slate-900/85 border border-slate-800 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                  <span>المرفقات المختارة للإرسال الآن ({totalAttachmentsCount})</span>
                  {totalAttachmentsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAttachClientPdf(false);
                        setUploadedContractPdf(null);
                        setAttachSummaryPng(false);
                        setExtraPdfs([]);
                        setExtraImages((prev) => {
                          prev.forEach((img) => URL.revokeObjectURL(img.previewUrl));
                          return [];
                        });
                        setSelectedDbItemIds([]);
                      }}
                      className="text-[10px] text-red-400 hover:text-red-300"
                    >
                      إلغاء تحديد الكل
                    </button>
                  )}
                </div>
                {totalAttachmentsCount === 0 ? (
                  <p className="text-[10px] text-slate-500">
                    لم يتم تحديد مرفقات بعد — يمكنك تفعيل نسخة العميل PDF أو اختيار صور/ملفات PDF من الجهاز أو النظام بالأسفل.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {attachClientPdf && (
                      <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[10px] font-bold">
                        <FileText className="w-3 h-3 text-amber-400 shrink-0" />
                        <span className="truncate max-w-[160px]">
                          {uploadedContractPdf ? uploadedContractPdf.name : `عقد ${contractState.contractNumber} (PDF العميل)`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setAttachClientPdf(false)}
                          className="text-slate-300 hover:text-red-400"
                          title="إزالة"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                    {attachSummaryPng && (
                      <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-200 text-[10px] font-bold">
                        <ImageIcon className="w-3 h-3 text-sky-400 shrink-0" />
                        <span>بطاقة ملخص العقد PNG</span>
                        <button
                          type="button"
                          onClick={() => setAttachSummaryPng(false)}
                          className="text-slate-300 hover:text-red-400"
                          title="إزالة"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                    {extraPdfs.map((pdf, idx) => (
                      <span
                        key={`sel-pdf-${pdf.name}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px] font-bold"
                      >
                        <FileText className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[140px]">{pdf.name}</span>
                        <button
                          type="button"
                          onClick={() => setExtraPdfs((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-slate-300 hover:text-red-400"
                          title="إزالة"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    {extraImages.map((img) => (
                      <span
                        key={`sel-img-${img.id}`}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-200 text-[10px] font-bold"
                      >
                        <ImageIcon className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[120px]">{img.file.name}</span>
                        <button
                          type="button"
                          onClick={() => {
                            URL.revokeObjectURL(img.previewUrl);
                            setExtraImages((prev) => prev.filter((x) => x.id !== img.id));
                          }}
                          className="text-slate-300 hover:text-red-400"
                          title="إزالة"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    {selectedDbItemIds.map((dbId) => {
                      const item = dbGalleryItems.find((g) => g.id === dbId);
                      if (!item) return null;
                      return (
                        <span
                          key={`sel-db-${dbId}`}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[10px] font-bold"
                        >
                          {item.isPdf ? (
                            <FileText className="w-3 h-3 text-amber-400 shrink-0" />
                          ) : (
                            <Database className="w-3 h-3 text-emerald-400 shrink-0" />
                          )}
                          <span className="truncate max-w-[140px]">{item.title}</span>
                          <button
                            type="button"
                            onClick={() => toggleDbGalleryItem(dbId)}
                            className="text-slate-300 hover:text-red-400"
                            title="إزالة"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Quick Toggle Cards for Client PDF (Auto or Direct Upload) & Summary Card PNG */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div
                  className={`p-3 rounded-xl border transition flex flex-col justify-between gap-2 ${
                    attachClientPdf
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-white'
                      : 'bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  <label className="cursor-pointer flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={attachClientPdf}
                      onChange={(e) => setAttachClientPdf(e.target.checked)}
                      className="mt-0.5 accent-emerald-500"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-xs flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        ملف العقد PDF (نسخة العميل)
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {uploadedContractPdf
                          ? `مرفوع: ${uploadedContractPdf.name} (${Math.max(1, Math.round(uploadedContractPdf.size / 1024))} KB)`
                          : 'تصدير نسخة العميل تلقائياً أو رفع ملف PDF مباشر'}
                      </div>
                    </div>
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => directContractPdfInputRef.current?.click()}
                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-500/35 font-bold text-[10px] flex items-center justify-center gap-1 transition"
                    >
                      <Upload className="w-3 h-3 shrink-0" />
                      {uploadedContractPdf ? 'تغيير ملف PDF العقد' : 'رفع ملف PDF للعقد'}
                    </button>
                    {uploadedContractPdf && (
                      <button
                        type="button"
                        onClick={() => {
                          setUploadedContractPdf(null);
                          setPdfReadyName(null);
                          setStepFeedback('تم الرجوع إلى توليد نسخة العميل PDF تلقائياً من العقد.');
                        }}
                        className="py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-red-950/60 text-red-400 border border-slate-700 font-bold text-[10px]"
                        title="إزالة الملف المرفوع والعودة للتصدير التلقائي"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                    <input
                      ref={directContractPdfInputRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={handleDirectContractPdfSelected}
                      className="hidden"
                    />
                  </div>
                </div>

                <div
                  className={`p-3 rounded-xl border transition flex flex-col justify-between gap-2 ${
                    attachSummaryPng
                      ? 'bg-sky-500/15 border-sky-500/50 text-white'
                      : 'bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  <label className="cursor-pointer flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={attachSummaryPng}
                      onChange={(e) => setAttachSummaryPng(e.target.checked)}
                      className="mt-0.5 accent-sky-500"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-xs flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        بطاقة جدول العقد PNG
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        صورة ملخص اختيارية لبيانات العقد
                      </div>
                    </div>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPngPreviewCard((v) => !v)}
                    className="text-[10px] font-bold text-sky-300 hover:text-sky-200 text-right"
                  >
                    {showPngPreviewCard ? 'إخفاء معاينة البطاقة' : 'معاينة البطاقة البيضاء'}
                  </button>
                </div>
              </div>

              {/* Unified Drag-and-Drop Zone + Quick Device Multi-Upload Buttons */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOverDropzone(true);
                }}
                onDragLeave={() => setIsDragOverDropzone(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOverDropzone(false);
                  const dropped = Array.from(e.dataTransfer.files || []);
                  if (dropped.length > 0) appendMixedFilesFromDevice(dropped);
                }}
                className={`rounded-xl border-2 border-dashed p-3.5 transition space-y-2.5 ${
                  isDragOverDropzone
                    ? 'border-emerald-400 bg-emerald-500/10'
                    : 'border-slate-700 bg-slate-900/75 hover:border-slate-600'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5 text-amber-400" />
                      إضافة صور أو ملفات PDF إضافية من الجهاز (سحب وإفلات أو اختيار)
                    </div>
                    <p className="text-[10px] text-slate-400">
                      يمكنك اختيار عدة ملفات PDF وصور دفعة واحدة لإرفاقها مع رسالة الواتساب.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => mixedDropInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] flex items-center gap-1 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      اختيار صور / PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => extraPdfInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold text-[10px] flex items-center gap-1"
                    >
                      <FilePlus2 className="w-3 h-3" />
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => extraImgInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 font-bold text-[10px] flex items-center gap-1"
                    >
                      <ImagePlus className="w-3 h-3" />
                      صور
                    </button>
                  </div>
                </div>
                <input
                  ref={mixedDropInputRef}
                  type="file"
                  accept="image/*,application/pdf,.pdf"
                  multiple
                  onChange={handleMixedFilesSelected}
                  className="hidden"
                />
                <input
                  ref={extraPdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  multiple
                  onChange={handleExtraPdfsSelected}
                  className="hidden"
                />
                <input
                  ref={extraImgInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleExtraImagesSelected}
                  className="hidden"
                />

                {(extraPdfs.length > 0 || extraImages.length > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {extraPdfs.map((pdf, idx) => (
                      <div
                        key={`${pdf.name}-${idx}`}
                        className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[10px]"
                      >
                        <span className="flex items-center gap-1.5 truncate text-slate-200 font-mono" title={pdf.name}>
                          <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="truncate">{pdf.name}</span>
                          <span className="text-slate-500">({Math.max(1, Math.round(pdf.size / 1024))} KB)</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setExtraPdfs((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-400 hover:text-red-300 shrink-0"
                          title="إزالة"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    {extraImages.map((img) => (
                      <div
                        key={img.id}
                        className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-lg p-1.5 text-[10px]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={img.previewUrl}
                            alt={img.file.name}
                            className="w-8 h-8 rounded object-cover shrink-0 border border-slate-700"
                          />
                          <span className="truncate text-slate-200">{img.file.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            URL.revokeObjectURL(img.previewUrl);
                            setExtraImages((prev) => prev.filter((x) => x.id !== img.id));
                          }}
                          className="text-red-400 hover:text-red-300 shrink-0 p-1"
                          title="إزالة"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* System Database Attachments Picker (Scanned Contracts, System PDFs, Project Photos, Product Images) */}
              <div className="bg-slate-900/85 border border-slate-800 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-xs text-white flex items-center gap-1.5">
                    <Database className="w-4 h-4 text-emerald-400" />
                    اختيار صور أو ملفات PDF محفوظة من النظام
                  </div>
                  <span className="text-[11px] text-emerald-300 font-semibold tabular-nums">
                    محدد من النظام: {selectedDbItemIds.length}
                  </span>
                </div>

                {/* Save new scanned image or PDF into System Database */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={scanTitleInput}
                    onChange={(e) => setScanTitleInput(e.target.value)}
                    placeholder="اسم المرفق (صورة عقد ممسوحة أو ملف PDF)..."
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white text-[11px] focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={isUploadingScan}
                    onClick={() => dbScanUploadInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 font-bold text-[11px] flex items-center justify-center gap-1.5 transition shrink-0 disabled:opacity-60"
                  >
                    {isUploadingScan ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    رفع صورة أو PDF وحفظه بالنظام
                  </button>
                  <input
                    ref={dbScanUploadInputRef}
                    type="file"
                    accept="image/*,application/pdf,.pdf"
                    onChange={handleUploadScannedCopyToDb}
                    className="hidden"
                  />
                </div>

                {/* Search + Gallery Source Filter */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
                  <div className="flex flex-wrap gap-1">
                    {[
                      {
                        id: 'all' as const,
                        label: `الكل (${dbGalleryItems.length})`,
                      },
                      {
                        id: 'contracts' as const,
                        label: `عقود وPDF (${contractAttachments.length})`,
                      },
                      {
                        id: 'projects' as const,
                        label: `المشاريع (${dbGalleryItems.filter((i) => i.source === 'project_photo').length})`,
                      },
                      {
                        id: 'products' as const,
                        label: `المنتجات (${dbGalleryItems.filter((i) => i.source === 'product_image').length})`,
                      },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDbGalleryTab(tab.id)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold transition ${
                          dbGalleryTab === tab.id
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative sm:w-44">
                    <Search className="w-3 h-3 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={dbSearchQuery}
                      onChange={(e) => setDbSearchQuery(e.target.value)}
                      placeholder="بحث برقم العقد أو الاسم..."
                      className="w-full pr-7 pl-2 py-1 rounded-lg border border-slate-700 bg-slate-950 text-white text-[10px] focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                {/* DB Thumbnails Grid (Supports both Images and System PDFs) */}
                {visibleDbItems.length === 0 ? (
                  <div className="py-5 text-center text-[11px] text-slate-400 border border-dashed border-slate-800 rounded-lg">
                    لا توجد مرفقات مطابقة في هذا القسم — يمكنك رفع صورة عقد ممسوحة أو ملف PDF بالأعلى لحفظه وإرفاقه.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-0.5">
                    {visibleDbItems.map((item) => {
                      const isSelected = selectedDbItemIds.includes(item.id);
                      return (
                        <div
                          key={item.id}
                          onClick={() => toggleDbGalleryItem(item.id)}
                          className={`relative rounded-xl border overflow-hidden cursor-pointer transition bg-slate-950 ${
                            isSelected
                              ? 'border-emerald-500 ring-2 ring-emerald-500/40'
                              : item.matchesContract
                              ? 'border-amber-500/50 hover:border-amber-400'
                              : 'border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <div className="h-20 bg-slate-900 overflow-hidden relative flex items-center justify-center">
                            {item.isPdf ? (
                              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-amber-950/50 to-slate-950 text-amber-300 gap-1">
                                <FileText className="w-6 h-6" />
                                <span className="text-[9px] font-mono font-bold">ملف PDF محفوظ</span>
                              </div>
                            ) : (
                              <img
                                src={item.src}
                                alt={item.title}
                                className="w-full h-full object-cover"
                              />
                            )}
                            {isSelected && (
                              <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shadow">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </span>
                            )}
                            {item.attachmentId && onDeleteContractAttachment && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteContractAttachment(item.attachmentId!);
                                  setSelectedDbItemIds((prev) => prev.filter((x) => x !== item.id));
                                }}
                                className="absolute top-1.5 left-1.5 p-1 rounded-lg bg-slate-950/85 text-red-400 hover:text-red-300"
                                title="حذف من قاعدة البيانات"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          <div className="p-1.5 space-y-0.5">
                            <div className="text-[10px] font-bold text-white truncate" title={item.title}>
                              {item.title}
                            </div>
                            <div className="text-[9px] text-slate-400 truncate">
                              {item.matchesContract ? 'مرتبط بهذا العقد · ' : ''}
                              {item.subtitle || (item.isPdf ? 'PDF' : 'صورة')}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Optional PNG Summary Card (kept mounted off-screen when collapsed so html2canvas can capture when checked) */}
          <div className={showPngPreviewCard ? 'bg-slate-950/80 border border-slate-800 rounded-xl p-3 sm:p-4 overflow-x-auto' : 'fixed -left-[9999px] top-0 pointer-events-none opacity-0'}>
            {showPngPreviewCard && (
              <div className="text-[11px] text-slate-400 mb-2.5 flex items-center justify-between gap-2">
                <span>معاينة بطاقة جدول العقد (PNG)</span>
                <span className="font-mono text-slate-500">Official Summary Card</span>
              </div>
            )}
            <div
              ref={cardRef}
              dir="rtl"
              className="mx-auto w-[700px] bg-white text-slate-900 rounded-xl border border-slate-300 overflow-hidden shadow-lg"
              style={{ fontFamily: 'Cairo, sans-serif' }}
            >
              <div className="bg-[#06294e] text-white px-6 py-4 flex items-center justify-between gap-4 border-b-4 border-amber-500">
                <div className="flex items-center gap-3.5">
                  <RawafidLogo variant="icon" width={74} height={50} customSrc={customLogoUrl} />
                  <div>
                    <h4 className="text-base font-black leading-snug">{companyNameAr}</h4>
                    <div className="text-[11px] text-slate-200">
                      {companyAddress || 'الخليل - فلسطين'}
                      {companyPhone ? ` · هاتف: ${companyPhone}` : ''}
                    </div>
                  </div>
                </div>
                <div className="text-left">
                  <div className="text-xs font-bold text-amber-300">{typeLabel}</div>
                  <div className="text-base font-black font-mono tabular-nums tracking-tight">
                    {contractState.contractNumber}
                  </div>
                  <div className="text-[11px] text-slate-200 font-mono tabular-nums">
                    التاريخ: {contractState.contractDate}
                  </div>
                </div>
              </div>

              <div className="p-5 space-y-4">
                <div>
                  <div className="text-xs font-black text-[#06294e] mb-1.5">أولاً: جدول بيانات العميل والعقد</div>
                  <table className="w-full border-collapse text-xs">
                    <tbody>
                      <tr>
                        <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-1.5 w-28">
                          اسم العميل
                        </td>
                        <td className="border border-slate-300 px-3 py-1.5 font-extrabold text-slate-900">
                          {contractState.clientName || '—'}
                        </td>
                        <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-1.5 w-28">
                          رقم الهاتف
                        </td>
                        <td className="border border-slate-300 px-3 py-1.5 font-mono tabular-nums text-slate-800">
                          {phone || contractState.clientPhone || '—'}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-1.5">
                          العنوان / الموقع
                        </td>
                        <td className="border border-slate-300 px-3 py-1.5 text-slate-800">
                          {contractState.clientAddress || '—'}
                        </td>
                        <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-1.5">
                          {expiryDate ? 'تاريخ الانتهاء' : 'مدة التنفيذ'}
                        </td>
                        <td className="border border-slate-300 px-3 py-1.5 font-mono tabular-nums font-bold text-slate-900">
                          {expiryDate || `${contractState.executionDays || 0} يوم عمل`}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-black text-[#06294e]">
                      ثانياً: جدول القدرات الفنية وسعة البطاريات والمعدات
                    </span>
                    <span className="text-[11px] font-bold text-slate-700 font-mono tabular-nums">
                      قدرة النظام: ألواح {metrics.solarKwp.toFixed(2)} kWp · عاكس {metrics.inverterKw.toFixed(1)} kW
                      {(metrics.batteryKwh ?? 0) > 0 ? ` | سعة البطاريات ${metrics.batteryKwh?.toFixed(1)} kWh` : ''}
                    </span>
                  </div>
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-[#06294e] text-white">
                        <th className="border border-[#06294e] px-2.5 py-1.5 text-right w-10">#</th>
                        <th className="border border-[#06294e] px-2.5 py-1.5 text-right">المعدة / الصنف</th>
                        <th className="border border-[#06294e] px-2.5 py-1.5 text-right w-28">التصنيف</th>
                        <th className="border border-[#06294e] px-2.5 py-1.5 text-center w-16">الكمية</th>
                        <th className="border border-[#06294e] px-2.5 py-1.5 text-center w-24">الكفالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {contractState.selectedItems.slice(0, 10).map((item, idx) => {
                        const eq = catalog.find((c) => c.id === item.eqId);
                        return (
                          <tr key={`${item.eqId}-${idx}`} className={idx % 2 === 1 ? 'bg-slate-50' : ''}>
                            <td className="border border-slate-300 px-2.5 py-1.5 font-mono text-slate-600">{idx + 1}</td>
                            <td className="border border-slate-300 px-2.5 py-1.5 font-bold text-slate-900">
                              {eq?.name || item.eqId}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                              {eq?.category || '—'}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono font-black">
                              {item.qty}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-center text-slate-700">
                              {eq?.warranty || 'حسب العقد'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div>
                  <div className="text-xs font-black text-[#06294e] mb-1.5">ثالثاً: الملخص المالي</div>
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-amber-50 text-[#06294e]">
                        <th className="border border-slate-300 px-2.5 py-1.5">الإجمالي الكلي</th>
                        <th className="border border-slate-300 px-2.5 py-1.5">الدفعة الأولى</th>
                        <th className="border border-slate-300 px-2.5 py-1.5">المبلغ المتبقي</th>
                        <th className="border border-slate-300 px-2.5 py-1.5">الأقساط / التسديد</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="text-center font-black tabular-nums">
                        <td className="border border-slate-300 px-2.5 py-2 text-[#06294e] text-sm">
                          {formatContractMoney(contractState.contractTotal, contractState.currency)}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 text-emerald-700">
                          {formatContractMoney(contractState.downPayment, contractState.currency)}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                          {formatContractMoney(remaining, contractState.currency)}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 text-slate-800">
                          {contractState.installmentsCount > 0
                            ? `${contractState.installmentsCount} × ${formatContractMoney(installmentValue, contractState.currency)}`
                            : 'دفعة واحدة'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  {contractState.paymentNotes && (
                    <div className="mt-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                      <strong className="text-[#06294e]">ملاحظات السداد ({currencyMeta.name}): </strong>
                      {contractState.paymentNotes}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
                  <span>نسخة العميل الرسمية — بصيغة PDF</span>
                  <span className="font-bold text-[#06294e]">{companyNameAr}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyMessageText}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold flex items-center gap-1.5 transition"
            >
              <Copy className="w-3.5 h-3.5" />
              نسخ نص الرسالة
            </button>
            {canUseWebShareFiles && (
              <button
                type="button"
                disabled={isBusy}
                onClick={handleNativeShareBundle}
                className="px-3.5 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 text-sky-300 border border-sky-500/40 font-bold flex items-center gap-1.5 transition disabled:opacity-60"
              >
                <Share2 className="w-3.5 h-3.5" />
                مشاركة مباشرة ({totalAttachmentsCount} مرفقات)
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold transition"
            >
              إغلاق
            </button>
          </div>

          <a
            href={buildWhatsAppUrl(phone, resolvedOutgoingText)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleOpenWhatsAppAndPrepareFiles}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition"
          >
            {fileUploadProgress?.active ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <MessageCircle className="w-4 h-4" />
            )}
            {fileUploadProgress?.active
              ? `جاري رفع الملفات (${fileUploadProgress.percent}%)...`
              : totalAttachmentsCount > 0
              ? `فتح واتساب + تجهيز (${totalAttachmentsCount}) مرفق`
              : 'فتح واتساب وإرسال الرسالة'}
          </a>
        </div>
      </div>
    </div>
  );
};
