import {
  ContractCurrencyCode,
  ContractEquipmentItem,
  ContractState,
  ContractType,
  MaintenanceReason,
} from '../types';
import { CONTRACT_CURRENCY_META } from '../mockData';
import { extractPanelAndSystemCounts } from './contractCalculator';

export interface ContractSummaryMetrics {
  inverterKw: number;
  solarKwp: number;
  windKw: number;
  batteryKwh?: number;
  batteryCount?: number;
  panelCount?: number;
}

export function getContractTypeArabicLabel(
  contractType: ContractType,
  maintenanceReason?: MaintenanceReason | boolean
): string {
  if (contractType === 'turnkey') return 'توريد وتركيب وتشغيل (شامل الصيانة المدمجة)';
  if (contractType === 'supply') return 'بيع وتوريد (بدون تركيب)';
  if (maintenanceReason === 'external') return 'صيانة سنوية (عميل خارجي)';
  if (maintenanceReason === 'renewal') return 'صيانة سنوية (تجديد)';
  return 'صيانة سنوية';
}

export function formatContractMoney(amount: number, currency: ContractCurrencyCode): string {
  const sym = CONTRACT_CURRENCY_META[currency]?.symbol || '₪';
  return `${Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${sym}`;
}

export function getContractExpiryDateForDisplay(contractState: ContractState): string {
  if (contractState.contractType === 'maintenance') {
    return contractState.expiryDate || contractState.maintEnd || contractState.maintRenew || '';
  }
  return contractState.expiryDate || contractState.maintRenew || contractState.maintEnd || '';
}

export interface WhatsAppDynamicVariable {
  token: string;
  legacyToken: string;
  label: string;
  sampleValue: string;
}

export const WHATSAPP_DYNAMIC_VARIABLES: WhatsAppDynamicVariable[] = [
  { token: '{اسم_العميل}', legacyToken: '{{clientName}}', label: 'اسم العميل', sampleValue: 'أحمد محمد العبدالله' },
  { token: '{رقم_العقد}', legacyToken: '{{contractNumber}}', label: 'رقم العقد', sampleValue: 'RW-2026-104' },
  { token: '{سعة_النظام}', legacyToken: '{{systemCapacity}}', label: 'سعة النظام', sampleValue: '10.0 kW (قدرة الألواح 11.40 kWp)' },
  { token: '{عدد_الألواح}', legacyToken: '{{panelCount}}', label: 'عدد الألواح', sampleValue: '20 لوح شمسي' },
  { token: '{سعة_التخزين}', legacyToken: '{{storageCapacity}}', label: 'سعة التخزين', sampleValue: '32.0 kWh (2 بطارية تخزين)' },
  { token: '{نوع_النظام}', legacyToken: '{{systemMode}}', label: 'نوع النظام (شبكة/بطاريات)', sampleValue: 'متصل بالشبكة ويعتمد على البطاريات (نظام هجين Hybrid)' },
  { token: '{نوع_العقد}', legacyToken: '{{contractType}}', label: 'نوع العقد', sampleValue: 'توريد وتركيب وتشغيل' },
  { token: '{قيمة_العقد}', legacyToken: '{{contractValue}}', label: 'قيمة العقد', sampleValue: '42,500 ₪' },
  { token: '{الدفعة_الأولى}', legacyToken: '{{downPayment}}', label: 'الدفعة الأولى', sampleValue: '15,000 ₪' },
  { token: '{المبلغ_المتبقي}', legacyToken: '{{remainingAmount}}', label: 'المبلغ المتبقي', sampleValue: '27,500 ₪' },
  { token: '{تاريخ_الانتهاء}', legacyToken: '{{expiryDate}}', label: 'تاريخ الانتهاء', sampleValue: '2027-11-29' },
  { token: '{تاريخ_العقد}', legacyToken: '{{contractDate}}', label: 'تاريخ العقد', sampleValue: '2026-11-29' },
  { token: '{اسم_الشركة}', legacyToken: '{{companyName}}', label: 'اسم الشركة', sampleValue: 'الروافد لحلول الطاقة البديلة' },
  { token: '{هاتف_الشركة}', legacyToken: '{{companyPhone}}', label: 'هاتف الشركة', sampleValue: '0592684366' },
];

export const CUSTOM_WA_TEMPLATES_LS_KEY = 'rawafid_wa_custom_templates_v1';

export type ContractWhatsAppTemplateMode = 'concise_pdf' | 'organized_summary' | 'scanned_copy' | 'renewal_notice' | 'full_table';

export interface ContractWhatsAppTemplate {
  id: string;
  name: string;
  description: string;
  mode: ContractWhatsAppTemplateMode;
  body: string;
  isCustom?: boolean;
}

export function deriveSystemWhatsAppHighlights(params: {
  state: ContractState;
  metrics?: ContractSummaryMetrics;
  catalog?: ContractEquipmentItem[];
}): {
  systemCapacityText: string;
  panelCountText: string;
  storageCapacityText: string;
  systemModeText: string;
} {
  const { state, metrics, catalog = [] } = params;
  const extracted = extractPanelAndSystemCounts(state.selectedItems || [], catalog);

  const inverterKw = metrics?.inverterKw ?? extracted.inverterKw;
  const solarKwp = metrics?.solarKwp ?? extracted.solarKwp;
  const windKw = metrics?.windKw ?? extracted.windKw;
  const panelCount = metrics?.panelCount ?? extracted.panelCount;
  const derivedBatteryKwh = metrics?.batteryKwh ?? extracted.batteryKwh;
  const batteryCount = metrics?.batteryCount ?? extracted.batteryCount;

  const panelCountText =
    panelCount > 0 ? `${panelCount} لوح شمسي` : 'غير محدد (بدون ألواح شمسية)';

  const totalGenerationKw = Number((solarKwp + windKw).toFixed(2));
  let systemCapacityText = 'حسب المواصفات الفنية بالعقد المرفق';

  if (inverterKw > 0 && solarKwp > 0 && windKw > 0) {
    systemCapacityText = `${totalGenerationKw} kWp/kW (عاكس ${inverterKw.toFixed(1)} kW · ألواح ${solarKwp.toFixed(2)} kWp · رياح ${windKw.toFixed(1)} kW)`;
  } else if (inverterKw > 0 && solarKwp > 0) {
    systemCapacityText = `${inverterKw.toFixed(1)} kW (قدرة الألواح ${solarKwp.toFixed(2)} kWp)`;
  } else if (inverterKw > 0 && windKw > 0) {
    systemCapacityText = `${inverterKw.toFixed(1)} kW (طاقة رياح ${windKw.toFixed(1)} kW)`;
  } else if (inverterKw > 0) {
    systemCapacityText = `${inverterKw.toFixed(1)} kW`;
  } else if (solarKwp > 0 && windKw > 0) {
    systemCapacityText = `${totalGenerationKw} kWp/kW (ألواح ${solarKwp.toFixed(2)} kWp + رياح ${windKw.toFixed(1)} kW)`;
  } else if (solarKwp > 0) {
    systemCapacityText = `${solarKwp.toFixed(2)} kWp (ألواح شمسية)`;
  } else if (windKw > 0) {
    systemCapacityText = `${windKw.toFixed(1)} kW (طاقة الرياح)`;
  }

  const storageCapacityText =
    derivedBatteryKwh > 0
      ? `${derivedBatteryKwh.toFixed(1)} kWh${batteryCount > 0 ? ` (${batteryCount} بطارية تخزين)` : ''}`
      : 'بدون بطاريات تخزين (0 kWh)';

  const selectedCatalogItems = (state.selectedItems || [])
    .map((item) => catalog.find((c) => c.id === item.eqId))
    .filter((eq): eq is ContractEquipmentItem => Boolean(eq));

  const hasBatteryItem =
    derivedBatteryKwh > 0 ||
    selectedCatalogItems.some((eq) => eq.category.includes('بطار'));

  const itemNamesText = selectedCatalogItems
    .map((eq) => `${eq.name} ${eq.category}`)
    .join(' ')
    .toLowerCase();

  let systemModeText: string;
  if (hasBatteryItem) {
    if (
      itemNamesText.includes('off-grid') ||
      itemNamesText.includes('منفصل') ||
      itemNamesText.includes('أوف جريد') ||
      itemNamesText.includes('مستقل')
    ) {
      systemModeText = 'يعتمد على البطاريات (مستقل عن الشبكة Off-Grid)';
    } else {
      systemModeText = 'متصل بالشبكة ويعتمد على البطاريات (نظام هجين Hybrid)';
    }
  } else if (
    itemNamesText.includes('hybrid') ||
    itemNamesText.includes('هجين') ||
    itemNamesText.includes('هايبرد')
  ) {
    systemModeText = 'متصل بالشبكة (هجين جاهز لإضافة البطاريات مستقبلاً)';
  } else if (inverterKw > 0 || solarKwp > 0 || windKw > 0) {
    systemModeText = 'متصل بالشبكة مباشرة (On-Grid بدون بطاريات)';
  } else {
    systemModeText = 'عقد صيانة / خدمة فنية وفق بنود العقد';
  }

  return {
    systemCapacityText,
    panelCountText,
    storageCapacityText,
    systemModeText,
  };
}

export function loadCustomWhatsAppTemplates(): ContractWhatsAppTemplate[] {
  return [];
}

export function saveCustomWhatsAppTemplates(_templates: ContractWhatsAppTemplate[]): void {
  // Stored centrally in Firestore via AppSettings.customWaTemplates
}

export const BUILT_IN_WHATSAPP_TEMPLATES: ContractWhatsAppTemplate[] = [
  {
    id: 'tpl-pdf-concise',
    name: 'القالب المهني المعتمد (ترحيب + ملخص قدرة النظام + عدد الألواح + مراجعة PDF)',
    description: 'يسحب تلقائياً القدرة الكلية وعدد الألواح وسعة التخزين ونوع النظام من العقد المختار مع الترحيب وإرفاق نسخة العميل PDF.',
    mode: 'concise_pdf',
    body: [
      'السلام عليكم ورحمة الله وبركاته،',
      'الأخ / الأستاذ *{{clientName}}* المحترم،',
      '',
      'تحية طيبة من *{{companyName}}*،',
      'نرفق لحضرتكم *نسخة العميل* من العقد رقم *{{contractNumber}}* بصيغة *PDF*.',
      '',
      '*ملخص مواصفات النظام المعتمدة:*',
      '• *القدرة الكلية للنظام:* {{systemCapacity}}',
      '• *عدد الألواح:* {{panelCount}}',
      '• *سعة التخزين (البطاريات):* {{storageCapacity}}',
      '• *نوع النظام:* {{systemMode}}',
      '',
      'يرجى التكرم بمراجعة العقد المرفق والاطلاع على كافة تفاصيله، وفي حال وجود أي استفسار يسعدنا تواصلكم عبر الرقم {{companyPhone}}.',
      '',
      'مع خالص التحية والتقدير،',
      '*{{companyName}}*',
    ].join('\n'),
  },
  {
    id: 'tpl-organized-summary',
    name: 'ملخص منظم (رقم العقد، القيمة، وتاريخ الانتهاء)',
    description: 'يعرض رقم العقد والقيمة المالية وتاريخ الانتهاء بشكل منظم وواضح عند استلام العميل للرسالة.',
    mode: 'organized_summary',
    body: [
      'السلام عليكم ورحمة الله وبركاته،',
      'السيد / *{{clientName}}* المحترم،',
      '',
      'يرجى التكرم بالاطلاع على البيانات الأساسية لعقدكم لدى *{{companyName}}*:',
      '────────────────────',
      '• *رقم العقد:* {{contractNumber}}',
      '• *نوع العقد:* {{contractType}}',
      '• *القيمة الإجمالية:* {{contractValue}}',
      '• *تاريخ الانتهاء:* {{expiryDate}}',
      '────────────────────',
      '',
      'مرفق لكم نسخة العقد الرسمية للمراجعة والحفظ، ونرحب بأي استفسار على الرقم {{companyPhone}}.',
      'مع فائق الاحترام، *{{companyName}}*',
    ].join('\n'),
  },
  {
    id: 'tpl-scanned-copy',
    name: 'إرسال صورة العقد الموقّع / الممسوح ضوئياً',
    description: 'قالب مخصص عند إرفاق صورة العقد الممسوحة ضوئياً من قاعدة البيانات.',
    mode: 'scanned_copy',
    body: [
      'السلام عليكم ورحمة الله وبركاته،',
      'الأخ / *{{clientName}}* المحترم،',
      '',
      'نرفق لحضرتكم الصورة الممسوحة ضوئياً والمعتمدة من العقد رقم *{{contractNumber}}* للرجوع إليها وحفظها في سجلاتكم.',
      '',
      'نشكر لكم ثقتكم في *{{companyName}}*، ونسعد دائماً بخدمتكم ({{companyPhone}}).',
    ].join('\n'),
  },
  {
    id: 'tpl-renewal-notice',
    name: 'تذكير باقتراب انتهاء أو تجديد العقد',
    description: 'تذكير مهني بموعد انتهاء العقد وقيمة التعاقد أو التجديد.',
    mode: 'renewal_notice',
    body: [
      'السلام عليكم ورحمة الله وبركاته،',
      'السيد / *{{clientName}}* المحترم،',
      '',
      'نود تذكيركم بأن العقد رقم *{{contractNumber}}* ({{contractType}}) لدى *{{companyName}}* سينتهي بتاريخ *{{expiryDate}}* (بقيمة *{{contractValue}}*).',
      '',
      'نرفق لحضرتكم النسخة المعتمدة للمتابعة والترتيب، ويسعدنا تواصلكم عبر {{companyPhone}}.',
    ].join('\n'),
  },
  {
    id: 'tpl-full-table',
    name: 'ملخص نصي كامل بالجدول (بدون الاعتماد على PDF)',
    description: 'يرسل جدولاً نصياً تفصيلياً بالكامل عند إرسال رسالة نصية فقط بدون ملفات مرفقة.',
    mode: 'full_table',
    body: '',
  },
];

export function resolveContractWhatsAppVariables(
  templateBody: string,
  params: {
    state: ContractState;
    companyNameAr: string;
    companyPhone?: string;
    metrics?: ContractSummaryMetrics;
    catalog?: ContractEquipmentItem[];
  }
): string {
  const { state, companyNameAr, companyPhone, metrics, catalog } = params;
  const remaining = Math.max(0, (Number(state.contractTotal) || 0) - (Number(state.downPayment) || 0));
  const expiryRaw = getContractExpiryDateForDisplay(state);
  const typeLabel = getContractTypeArabicLabel(state.contractType, state.maintenanceReason);
  const phoneDisplay = (companyPhone || '0592684366').trim();
  const highlights = deriveSystemWhatsAppHighlights({ state, metrics, catalog });

  const clientName = (state.clientName || 'عميلنا الكريم').trim();
  const contractNumber = (state.contractNumber || '—').trim();
  const contractValue = formatContractMoney(state.contractTotal, state.currency);
  const downPayment = formatContractMoney(state.downPayment, state.currency);
  const remainingAmount = formatContractMoney(remaining, state.currency);
  const expiryDate = expiryRaw || 'حسب شروط العقد';
  const contractDate = (state.contractDate || '—').trim();
  const companyName = (companyNameAr || 'الروافد لحلول الطاقة البديلة').trim();

  const replacements: Record<string, string> = {
    // English double & single braces
    '{{clientName}}': clientName,
    '{clientName}': clientName,
    '{{contractNumber}}': contractNumber,
    '{contractNumber}': contractNumber,
    '{{systemCapacity}}': highlights.systemCapacityText,
    '{systemCapacity}': highlights.systemCapacityText,
    '{{panelCount}}': highlights.panelCountText,
    '{panelCount}': highlights.panelCountText,
    '{{storageCapacity}}': highlights.storageCapacityText,
    '{storageCapacity}': highlights.storageCapacityText,
    '{{systemMode}}': highlights.systemModeText,
    '{systemMode}': highlights.systemModeText,
    '{{contractType}}': typeLabel,
    '{contractType}': typeLabel,
    '{{contractValue}}': contractValue,
    '{contractValue}': contractValue,
    '{{downPayment}}': downPayment,
    '{downPayment}': downPayment,
    '{{remainingAmount}}': remainingAmount,
    '{remainingAmount}': remainingAmount,
    '{{expiryDate}}': expiryDate,
    '{expiryDate}': expiryDate,
    '{{contractDate}}': contractDate,
    '{contractDate}': contractDate,
    '{{companyName}}': companyName,
    '{companyName}': companyName,
    '{{companyPhone}}': phoneDisplay,
    '{companyPhone}': phoneDisplay,
    // Arabic single & double braces
    '{اسم_العميل}': clientName,
    '{{اسم_العميل}}': clientName,
    '{إسم_العميل}': clientName,
    '{{إسم_العميل}}': clientName,
    '{رقم_العقد}': contractNumber,
    '{{رقم_العقد}}': contractNumber,
    '{سعة_النظام}': highlights.systemCapacityText,
    '{{سعة_النظام}}': highlights.systemCapacityText,
    '{قدرة_النظام}': highlights.systemCapacityText,
    '{{قدرة_النظام}}': highlights.systemCapacityText,
    '{عدد_الألواح}': highlights.panelCountText,
    '{{عدد_الألواح}}': highlights.panelCountText,
    '{سعة_التخزين}': highlights.storageCapacityText,
    '{{سعة_التخزين}}': highlights.storageCapacityText,
    '{سعة_البطاريات}': highlights.storageCapacityText,
    '{{سعة_البطاريات}}': highlights.storageCapacityText,
    '{نوع_النظام}': highlights.systemModeText,
    '{{نوع_النظام}}': highlights.systemModeText,
    '{نوع_العقد}': typeLabel,
    '{{نوع_العقد}}': typeLabel,
    '{قيمة_العقد}': contractValue,
    '{{قيمة_العقد}}': contractValue,
    '{الدفعة_الأولى}': downPayment,
    '{{الدفعة_الأولى}}': downPayment,
    '{المبلغ_المتبقي}': remainingAmount,
    '{{المبلغ_المتبقي}}': remainingAmount,
    '{تاريخ_الانتهاء}': expiryDate,
    '{{تاريخ_الانتهاء}}': expiryDate,
    '{تاريخ_العقد}': contractDate,
    '{{تاريخ_العقد}}': contractDate,
    '{اسم_الشركة}': companyName,
    '{{اسم_الشركة}}': companyName,
    '{هاتف_الشركة}': phoneDisplay,
    '{{هاتف_الشركة}}': phoneDisplay,
  };

  let output = templateBody;
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }
  return output;
}

export function resolveSampleWhatsAppPreview(
  templateBody: string,
  companyNameAr?: string,
  companyPhone?: string
): string {
  const sampleValues: Record<string, string> = {};
  for (const v of WHATSAPP_DYNAMIC_VARIABLES) {
    let val = v.sampleValue;
    if (v.legacyToken === '{{companyName}}' && companyNameAr?.trim()) {
      val = companyNameAr.trim();
    }
    if (v.legacyToken === '{{companyPhone}}' && companyPhone?.trim()) {
      val = companyPhone.trim();
    }
    sampleValues[v.token] = val;
    sampleValues[`{${v.token}}`] = val;
    sampleValues[v.legacyToken] = val;
    sampleValues[v.legacyToken.replace(/^\{\{|\}\}$/g, (m) => (m === '{{' ? '{' : '}'))] = val;
  }
  sampleValues['{إسم_العميل}'] = sampleValues['{اسم_العميل}'];
  sampleValues['{قدرة_النظام}'] = sampleValues['{سعة_النظام}'];
  sampleValues['{سعة_البطاريات}'] = sampleValues['{سعة_التخزين}'];

  let output = templateBody;
  for (const [token, value] of Object.entries(sampleValues)) {
    output = output.split(token).join(value);
  }
  return output;
}

export function buildProfessionalContractWhatsAppMessage(params: {
  state: ContractState;
  metrics: ContractSummaryMetrics;
  companyNameAr: string;
  companyPhone?: string;
  catalog: ContractEquipmentItem[];
}): string {
  const professionalTemplate = BUILT_IN_WHATSAPP_TEMPLATES[0].body;
  return resolveContractWhatsAppVariables(professionalTemplate, params);
}

export async function compressImageToDataUrl(
  file: File,
  maxCharLength = 175000
): Promise<{ dataUrl: string; mimeType: string }> {
  const readAsDataUrl = (f: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(f);
    });

  const rawDataUrl = await readAsDataUrl(file);
  if (!file.type.startsWith('image/')) {
    return {
      dataUrl: rawDataUrl,
      mimeType:
        file.type ||
        (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream'),
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve({ dataUrl: rawDataUrl.slice(0, maxCharLength), mimeType: file.type || 'image/jpeg' });
    img.onload = () => {
      const attempts = [
        { maxDim: 1200, quality: 0.78 },
        { maxDim: 960, quality: 0.68 },
        { maxDim: 760, quality: 0.56 },
        { maxDim: 600, quality: 0.45 },
      ];
      let best = rawDataUrl;
      for (const attempt of attempts) {
        const scale = Math.min(1, attempt.maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) break;
        ctx.drawImage(img, 0, 0, w, h);
        const candidate = canvas.toDataURL('image/jpeg', attempt.quality);
        best = candidate;
        if (candidate.length <= maxCharLength) {
          resolve({ dataUrl: candidate, mimeType: 'image/jpeg' });
          return;
        }
      }
      resolve({ dataUrl: best, mimeType: 'image/jpeg' });
    };
    img.src = rawDataUrl;
  });
}

export async function urlOrDataUrlToFile(src: string, baseFilename: string): Promise<File | null> {
  try {
    if (!src) return null;
    if (src.startsWith('data:')) {
      const parts = src.split(',');
      if (parts.length < 2) return null;
      const mimeMatch = parts[0].match(/data:([^;]+);/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
      const byteString = atob(parts[1]);
      const ab = new ArrayBuffer(byteString.length);
      const ia = new Uint8Array(ab);
      for (let i = 0; i < byteString.length; i += 1) {
        ia[i] = byteString.charCodeAt(i);
      }
      const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : mimeType.includes('pdf') ? 'pdf' : 'jpg';
      const cleanName = baseFilename.includes('.') ? baseFilename : `${baseFilename}.${ext}`;
      return new File([ab], cleanName, { type: mimeType });
    }
    const resp = await fetch(src);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    const mimeType = blob.type || 'image/jpeg';
    const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : mimeType.includes('pdf') ? 'pdf' : 'jpg';
    const cleanName = baseFilename.includes('.') ? baseFilename : `${baseFilename}.${ext}`;
    return new File([blob], cleanName, { type: mimeType });
  } catch {
    return null;
  }
}

function padRightCell(text: string, width: number): string {
  const clean = (text || '—').replace(/\s+/g, ' ').trim();
  if (clean.length >= width) return clean.slice(0, width);
  return `${clean}${' '.repeat(width - clean.length)}`;
}

export function buildContractWhatsAppTableMessage(params: {
  state: ContractState;
  metrics: ContractSummaryMetrics;
  companyNameAr: string;
  catalog: ContractEquipmentItem[];
  customIntro?: string;
  includeEquipmentRows?: boolean;
}): string {
  const {
    state,
    metrics,
    companyNameAr,
    catalog,
    customIntro,
    includeEquipmentRows = true,
  } = params;

  const remaining = Math.max(0, (Number(state.contractTotal) || 0) - (Number(state.downPayment) || 0));
  const installmentAmount = state.installmentsCount > 0 ? remaining / state.installmentsCount : 0;
  const expiryDate = getContractExpiryDateForDisplay(state);
  const typeLabel = getContractTypeArabicLabel(state.contractType, state.maintenanceReason);

  const derivedBatteryKwh =
    metrics.batteryKwh ??
    state.selectedItems.reduce((sum, item) => {
      const eq = catalog.find((c) => c.id === item.eqId);
      if (!eq || !eq.category.includes('بطار')) return sum;
      const match = eq.name.match(/(\d+(?:\.\d+)?)\s*kwh/i);
      const unitKwh = match ? parseFloat(match[1]) : 16;
      return sum + unitKwh * (item.qty || 1);
    }, 0);

  const infoRows: Array<[string, string]> = [
    ['رقم العقد', state.contractNumber || '—'],
    ['نوع العقد', typeLabel],
    ['اسم العميل', state.clientName || 'عميلنا الكريم'],
    ['الموقع', state.clientAddress || '—'],
    ['تاريخ العقد', state.contractDate || '—'],
    ['قدرة النظام', `ألواح ${metrics.solarKwp.toFixed(2)} kWp | عاكس ${metrics.inverterKw.toFixed(1)} kW`],
    ...(derivedBatteryKwh > 0
      ? [['سعة البطاريات', `${derivedBatteryKwh.toFixed(1)} kWh (مخزون الطاقة)`] as [string, string]]
      : []),
    ...(metrics.windKw > 0
      ? [['طاقة الرياح', `${metrics.windKw.toFixed(1)} kW`] as [string, string]]
      : []),
    ['قيمة العقد', formatContractMoney(state.contractTotal, state.currency)],
    ['الدفعة الأولى', formatContractMoney(state.downPayment, state.currency)],
    ['المبلغ المتبقي', formatContractMoney(remaining, state.currency)],
    [
      'الأقساط',
      state.installmentsCount > 0
        ? `${state.installmentsCount} × ${formatContractMoney(installmentAmount, state.currency)}`
        : 'دفعة واحدة عند التسليم',
    ],
    ...(expiryDate ? [['تاريخ الانتهاء', expiryDate] as [string, string]] : []),
  ];

  const col1Width = 14;
  const tableLines = [
    '```',
    `┌${'─'.repeat(col1Width + 2)}┬${'─'.repeat(24)}┐`,
    `│ ${padRightCell('البند', col1Width)} │ ${padRightCell('التفاصيل المعتمدة', 22)} │`,
    `├${'─'.repeat(col1Width + 2)}┼${'─'.repeat(24)}┤`,
    ...infoRows.map(([k, v]) => `│ ${padRightCell(k, col1Width)} │ ${v}`),
    `└${'─'.repeat(col1Width + 2)}┴${'─'.repeat(24)}┘`,
    '```',
  ];

  const sections: string[] = [
    customIntro || `*${companyNameAr}*\nالسلام عليكم *${state.clientName || 'عميلنا الكريم'}*، مرفق لكم ملخص بيانات العقد المعتمد:`,
    '',
    '*جدول بيانات العقد والملخص المالي:*',
    tableLines.join('\n'),
  ];

  if (includeEquipmentRows && state.selectedItems.length > 0) {
    const eqRows = state.selectedItems.slice(0, 8).map((item, idx) => {
      const eq = catalog.find((c) => c.id === item.eqId);
      const name = eq?.name || `معدة رقم ${idx + 1}`;
      return `${idx + 1}. ${name}  |  الكمية: *${item.qty}*`;
    });
    if (state.selectedItems.length > 8) {
      eqRows.push(`... وعدد (${state.selectedItems.length - 8}) بنود إضافية في ملف PDF المرفق.`);
    }
    sections.push('', '*جدول المعدات والتجهيزات المشمولة:*', '```', ...eqRows, '```');
  }

  if (state.paymentNotes) {
    sections.push('', `*آلية السداد:* ${state.paymentNotes}`);
  }

  sections.push('', '_نسخة العميل الرسمية — الروافد لحلول الطاقة البديلة_');

  return sections.join('\n');
}
