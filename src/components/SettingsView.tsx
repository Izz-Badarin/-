import React, { useMemo, useRef, useState } from 'react';
import {
  BackupRestoreScope,
  CompanyPricingSettings,
  CustomerPricingTier,
  EnergySettings,
  ErpBackupSnapshot,
  OfficialCurrencyCode,
  PricingCategoryKey,
  PricingMethod,
  Product,
  UserRole,
} from '../types';
import { useAppSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { CURRENCY_META } from '../utils/settings';
import { THEME_OPTIONS } from './Navbar';
import { RawafidLogo, OFFICIAL_LOGO_PATH } from './RawafidLogo';
import { DEFAULT_PUBLIC_OFFICES } from '../services/publicCatalogSync';
import { EnergySettingsPanel } from './EnergySettingsPanel';
import { PresetRulesEditor } from './settings/PresetRulesEditor';
import { DEFAULT_ENERGY_SETTINGS } from '../services/energySettingsService';
import {
  DEFAULT_COMPANY_PRICING_SETTINGS,
  getEffectiveCompanyPricingSettings,
} from '../services/pricingEngine';
import {
  Settings,
  Building2,
  Coins,
  Palette,
  Sliders,
  Download,
  Upload,
  RotateCcw,
  Plus,
  Trash2,
  CheckCircle2,
  PackagePlus,
  ShieldAlert,
  Sparkles,
  HardDrive,
  LogOut,
  Loader2,
  MessageCircle,
  Edit3,
  Save,
  Copy,
} from 'lucide-react';
import {
  BUILT_IN_WHATSAPP_TEMPLATES,
  compressImageToDataUrl,
  ContractWhatsAppTemplate,
  resolveSampleWhatsAppPreview,
  WHATSAPP_DYNAMIC_VARIABLES,
} from '../utils/contractWhatsAppFormatter';

const DEFAULT_ARABIC_WA_TEMPLATE_BODY = [
  'السلام عليكم ورحمة الله وبركاته،',
  'الأخ / الأستاذ *{اسم_العميل}* المحترم،',
  '',
  'تحية طيبة من *{اسم_الشركة}*،',
  'نرفق لحضرتكم *نسخة العميل* من العقد رقم *{رقم_العقد}* بصيغة *PDF*.',
  '',
  '*ملخص مواصفات النظام المعتمدة:*',
  '• *سعة النظام:* {سعة_النظام}',
  '• *عدد الألواح:* {عدد_الألواح}',
  '• *سعة التخزين:* {سعة_التخزين}',
  '• *نوع النظام:* {نوع_النظام}',
  '',
  'يرجى التكرم بمراجعة المرفقات، ويسعدنا تواصلكم على الرقم {هاتف_الشركة}.',
].join('\n');

interface SettingsViewProps {
  currentTheme: string;
  onThemeChange: (theme: string) => void;
  onSyncCurrencyRates?: (ilsPerUsd: number, ilsPerJod: number) => void;
  onSyncPartnerFromManager?: (
    oldManager: { name: string; phone: string },
    updatedManager: { name: string; phone: string },
    index: number
  ) => void;
  onReseedMissingProducts?: () => number;
  onResetOperationalData?: () => Promise<void>;
  backupSnapshot?: ErpBackupSnapshot;
  onRestoreBackupSnapshot?: (
    snapshot: Record<string, any>,
    options?: { mode?: 'merge' | 'replace'; scope?: BackupRestoreScope }
  ) => Promise<void>;
  energySettings?: EnergySettings;
  onSaveEnergySettings?: (next: EnergySettings) => Promise<void> | void;
  products?: Product[];
}

const RESTORE_SCOPE_LABELS: Record<BackupRestoreScope, string> = {
  all: 'النظام الكامل (جميع البيانات والإعدادات والمستخدمين)',
  contracts: 'قسم العقود فقط (العقود، الكتالوج، المرفقات، عروض الأسعار والقوالب)',
  inventory: 'المستودع والأصناف والموردون والأنظمة فقط',
  financials: 'العملاء والمشاريع والفواتير والمبيعات والقيود والشركاء فقط',
  settings_site: 'إعدادات الشركة والموقع الخارجي فقط',
  users: 'دليل المستخدمين والصلاحيات فقط',
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentTheme,
  onThemeChange,
  onSyncCurrencyRates,
  onSyncPartnerFromManager,
  onReseedMissingProducts,
  onResetOperationalData,
  backupSnapshot,
  onRestoreBackupSnapshot,
  energySettings,
  onSaveEnergySettings,
  products = [],
}) => {
  const { settings, updateSettings, resetSettings } = useAppSettings();
  const { profile, logout } = useAuth();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [restoreScope, setRestoreScope] = useState<BackupRestoreScope>('all');
  const waTemplates: ContractWhatsAppTemplate[] = useMemo(
    () => (Array.isArray(settings.customWaTemplates) ? settings.customWaTemplates : []),
    [settings.customWaTemplates]
  );
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplBody, setTplBody] = useState(DEFAULT_ARABIC_WA_TEMPLATE_BODY);
  const [showTplSamplePreview, setShowTplSamplePreview] = useState(true);
  const tplBodyRef = useRef<HTMLTextAreaElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 140000);
      updateSettings({ logoDataUrl: compressed.dataUrl });
      showNotice('تم ضغط وحفظ شعار الشركة بنجاح وسينعكس في الشريط العلوي والعقود وعروض الأسعار.');
    } catch {
      showNotice('تعذر قراءة أو ضغط ملف الشعار.');
    }
  };

  const handleManagerChange = (idx: number, field: 'name' | 'phone', val: string) => {
    const prevManager = settings.managers[idx];
    const updatedManager = { ...prevManager, [field]: val };
    const updated = settings.managers.map((m, i) => (i === idx ? updatedManager : m));
    updateSettings({ managers: updated });
    if (prevManager) {
      onSyncPartnerFromManager?.(prevManager, updatedManager, idx);
    }
  };

  const handleAddManager = () => {
    updateSettings({
      managers: [...settings.managers, { name: 'شريك وإدارة جديد', phone: '0590000000' }],
    });
  };

  const handleRemoveManager = (idx: number) => {
    if (settings.managers.length <= 1) return;
    updateSettings({ managers: settings.managers.filter((_, i) => i !== idx) });
  };

  const handleCurrencyRateChange = (field: 'ilsPerUsd' | 'ilsPerJod', rawVal: number) => {
    const safeVal = Number.isFinite(rawVal) && rawVal > 0 ? rawVal : 0.01;
    const nextUsd = field === 'ilsPerUsd' ? safeVal : settings.ilsPerUsd;
    const nextJod = field === 'ilsPerJod' ? safeVal : settings.ilsPerJod;
    updateSettings({ [field]: safeVal });
    onSyncCurrencyRates?.(nextUsd, nextJod);
  };

  const handleInsertTplVar = (token: string) => {
    const el = tplBodyRef.current;
    if (!el) {
      setTplBody((prev) => `${prev}${prev.endsWith(' ') || prev === '' ? '' : ' '}${token}`);
      return;
    }
    const start = el.selectionStart ?? tplBody.length;
    const end = el.selectionEnd ?? tplBody.length;
    const next = tplBody.slice(0, start) + token + tplBody.slice(end);
    setTplBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + token.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleSaveWaTemplate = () => {
    const cleanName = tplName.trim();
    const cleanBody = tplBody.trim();
    if (!cleanName || !cleanBody) {
      showNotice('يرجى إدخال اسم القالب ونص الرسالة قبل الحفظ.');
      return;
    }

    let nextList: ContractWhatsAppTemplate[];
    if (editingTplId) {
      nextList = waTemplates.map((t) =>
        t.id === editingTplId
          ? {
              ...t,
              name: cleanName,
              description: tplDesc.trim() || 'قالب رسالة مهنية مخصص (إعدادات التطبيق)',
              body: tplBody,
            }
          : t
      );
      showNotice(`تم تحديث القالب المهني "${cleanName}" بنجاح وسيظهر في عقود المشاريع.`);
    } else {
      const created: ContractWhatsAppTemplate = {
        id: `tpl-custom-${Date.now()}`,
        name: cleanName,
        description: tplDesc.trim() || 'قالب رسالة مهنية محفوظ في إعدادات التطبيق',
        mode: 'concise_pdf',
        body: tplBody,
        isCustom: true,
      };
      nextList = [created, ...waTemplates];
      showNotice(`تم حفظ القالب المهني "${cleanName}" بنجاح ويمكن استخدامه الآن في العقود.`);
    }
    updateSettings({ customWaTemplates: nextList });
    setEditingTplId(null);
    setTplName('');
    setTplDesc('');
    setTplBody(DEFAULT_ARABIC_WA_TEMPLATE_BODY);
  };

  const handleEditWaTemplate = (tpl: ContractWhatsAppTemplate) => {
    setEditingTplId(tpl.id);
    setTplName(tpl.name);
    setTplDesc(tpl.description || '');
    setTplBody(tpl.body);
  };

  const handleDuplicateWaTemplate = (tpl: ContractWhatsAppTemplate) => {
    setEditingTplId(null);
    setTplName(`${tpl.name} (نسخة)`);
    setTplDesc(tpl.description || '');
    setTplBody(tpl.body);
    showNotice(`تم تحميل "${tpl.name}" كقالب جديد للتعديل والحفظ.`);
  };

  const handleDeleteWaTemplate = (id: string) => {
    const nextList = waTemplates.filter((t) => t.id !== id);
    updateSettings({ customWaTemplates: nextList });
    if (editingTplId === id) {
      setEditingTplId(null);
      setTplName('');
      setTplDesc('');
      setTplBody(DEFAULT_ARABIC_WA_TEMPLATE_BODY);
    }
    showNotice('تم حذف قالب الرسالة.');
  };

  const handleBackup = () => {
    const exportedPayload: ErpBackupSnapshot = backupSnapshot ?? {
      version: '3.0',
      exportedAt: new Date().toISOString(),
      companyName: settings.companyNameAr || 'الروافد لحلول الطاقة البديلة - ERP',
      settings,
      projects: [],
      clients: [],
      suppliers: [],
      ledgerEntries: [],
      products: [],
      invoices: [],
      dailySales: [],
      expenses: [],
      checks: [],
      payrolls: [],
      tickets: [],
      solarSystems: [],
      currencies: [],
      partners: [],
      partnerMovements: [],
      savedContracts: [],
      contractCatalog: [],
      contractAttachments: [],
      dailyGoals: [],
      quotations: [],
      wizardTemplates: [],
      suppliersDirectory: settings.suppliersDirectory || [],
    };

    const jsonText = JSON.stringify(exportedPayload, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = `rawafid_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    showNotice(
      `تم تصدير النسخة الاحتياطية بنجاح (${exportedPayload.projects.length} مشروع، ${exportedPayload.products.length} صنف، ${exportedPayload.savedContracts.length} عقد، ${exportedPayload.clients.length} عميل، ${exportedPayload.quotations.length} عرض سعر).`
    );
  };

  const handleRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const selectedMode = restoreMode;
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (!parsed || typeof parsed !== 'object') {
          showNotice('ملف النسخة الاحتياطية غير صالح.');
          return;
        }
        if (!onRestoreBackupSnapshot) {
          showNotice('معالج الاسترجاع غير متاح حالياً.');
          return;
        }
        setIsRestoringBackup(true);
        const selectedScope = restoreScope;
        await onRestoreBackupSnapshot(parsed, { mode: selectedMode, scope: selectedScope });
        const scopeNotice =
          selectedScope === 'all'
            ? ''
            : ` — النطاق: ${RESTORE_SCOPE_LABELS[selectedScope]}`;
        showNotice(
          selectedMode === 'merge'
            ? `تم دمج النسخة الاحتياطية بنجاح دون التأثير على باقي الأقسام${scopeNotice}.`
            : `تمت استعادة البيانات وتحديثها بنجاح${scopeNotice}.`
        );
      } catch {
        showNotice('تعذر قراءة أو استعادة ملف النسخة الاحتياطية — تأكد من أنه ملف JSON صالح.');
      } finally {
        setIsRestoringBackup(false);
      }
    };
    reader.readAsText(file, 'UTF-8');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Settings className="w-6 h-6 text-amber-400" />
            إعدادات النظام وتخصيص الشركة والعملة (System Settings)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            ضبط معلومات الشركة الافتراضية، العملة الرسمية (الشيكل ₪ وخيارات الدولار والدينار)، مرونة الأرقام، وتفضيلات العرض.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetSettings();
            onThemeChange('light');
            showNotice('تمت استعادة الإعدادات الافتراضية بنجاح (العملة الرسمية: الشيكل ₪ · المظهر النهاري).');
          }}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-2 transition self-start sm:self-auto"
        >
          <RotateCcw className="w-4 h-4 text-amber-400" />
          استعادة الإعدادات الافتراضية
        </button>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Company Identity */}
        <div className="bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
            <Building2 className="w-5 h-5 text-amber-400" />
            معلومات الشركة والهوية الرسمية
          </h3>

          {/* Logo preview & upload */}
          <div className="flex flex-wrap items-center gap-4 bg-slate-950/60 p-4 rounded-xl border border-slate-800">
            <div className="w-28 h-20 rounded-xl bg-white p-1.5 border border-amber-500/30 flex items-center justify-center overflow-hidden shrink-0">
              <RawafidLogo variant="full" width={96} height={64} customSrc={settings.logoDataUrl || undefined} />
            </div>
            <div className="flex-1 min-w-[180px] space-y-2">
              <p className="text-xs font-bold text-white">شعار الشركة المعتمد في النظام والعقود</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-[11px] hover:bg-amber-400 transition flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" /> رفع شعار مخصص
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateSettings({ logoDataUrl: OFFICIAL_LOGO_PATH });
                    showNotice('تمت استعادة شعار الروافد الرسمي بنجاح.');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 text-[11px] font-medium transition"
                >
                  استعادة الشعار الأصلي
                </button>
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-300 font-medium mb-1">اسم الشركة (بالعربية)</label>
              <input
                type="text"
                value={settings.companyNameAr}
                onChange={(e) => updateSettings({ companyNameAr: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-medium mb-1">اسم الشركة (بالإنجليزية)</label>
              <input
                type="text"
                value={settings.companyNameEn}
                onChange={(e) => updateSettings({ companyNameEn: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-slate-300 font-medium mb-1">الوصف التخصصي والوكالات</label>
              <input
                type="text"
                value={settings.taglineAr}
                onChange={(e) => updateSettings({ taglineAr: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-medium mb-1">المقر الرئيسي (العنوان)</label>
              <input
                type="text"
                value={settings.locationAr}
                onChange={(e) => updateSettings({ locationAr: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-medium mb-1">نسبة ضريبة القيمة المضافة الافتراضية (%)</label>
              <input
                type="number"
                step="any"
                value={settings.vatRate}
                onChange={(e) => updateSettings({ vatRate: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-emerald-300 font-medium mb-1">رقم الواتساب الرسمي للموقع</label>
              <input
                type="text"
                dir="ltr"
                value={settings.publicSiteConfig?.whatsappNumber || ''}
                onChange={(e) =>
                  updateSettings({
                    publicSiteConfig: {
                      ...(settings.publicSiteConfig || {}),
                      whatsappNumber: e.target.value,
                    },
                  })
                }
                placeholder="0599973304"
                className="w-full bg-slate-950 border border-emerald-500/40 rounded-xl px-3 py-2 text-emerald-300 font-mono focus:outline-none focus:border-emerald-400"
              />
            </div>
            <div>
              <label className="block text-sky-300 font-medium mb-1">البريد الإلكتروني الرسمي للموقع</label>
              <input
                type="email"
                dir="ltr"
                value={settings.publicSiteConfig?.contactEmail || ''}
                onChange={(e) =>
                  updateSettings({
                    publicSiteConfig: {
                      ...(settings.publicSiteConfig || {}),
                      contactEmail: e.target.value,
                    },
                  })
                }
                placeholder="info@rawafid-energy.com"
                className="w-full bg-slate-950 border border-sky-500/40 rounded-xl px-3 py-2 text-sky-300 font-mono focus:outline-none focus:border-sky-400"
              />
            </div>
            <div className="sm:col-span-2 pt-2 border-t border-slate-800/80 space-y-2">
              <div className="text-[11px] font-bold text-amber-300">أرقام واتساب الفروع (دورا / السموع)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(settings.publicSiteConfig?.offices && settings.publicSiteConfig.offices.length > 0
                  ? settings.publicSiteConfig.offices
                  : DEFAULT_PUBLIC_OFFICES
                ).map((off, idx, list) => (
                  <div key={off.id || idx} className="space-y-1">
                    <label className="block text-[11px] text-slate-300 font-medium">
                      واتساب {off.name || `فرع 0${idx + 1}`}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={off.whatsappNumber ?? off.phone ?? ''}
                      onChange={(e) => {
                        const nextOffices = list.map((item, i) =>
                          i === idx
                            ? { ...item, whatsappNumber: e.target.value, phone: e.target.value }
                            : item
                        );
                        updateSettings({
                          publicSiteConfig: {
                            ...(settings.publicSiteConfig || {}),
                            offices: nextOffices,
                          },
                        });
                      }}
                      placeholder="059XXXXXXX"
                      className="w-full bg-slate-950 border border-emerald-500/40 rounded-xl px-3 py-2 text-emerald-300 font-mono focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Authorized Managers */}
          <div className="space-y-2 pt-2 border-t border-slate-800 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-400">الإدارة والمفوضون بالتوقيع والتواصل</span>
              <button
                type="button"
                onClick={handleAddManager}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-amber-400 hover:bg-slate-700 text-[11px] font-bold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> إضافة مسؤول
              </button>
            </div>
            <div className="space-y-2">
              {settings.managers.map((m, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={m.name}
                    onChange={(e) => handleManagerChange(idx, 'name', e.target.value)}
                    placeholder="الاسم والصفة"
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    value={m.phone}
                    onChange={(e) => handleManagerChange(idx, 'phone', e.target.value)}
                    placeholder="رقم الهاتف"
                    className="w-36 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                  {settings.managers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveManager(idx)}
                      className="p-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20"
                      title="حذف"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 2. Currency & Exchange Rates */}
        <div className="bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-5">
          <h3 className="text-base font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
            <Coins className="w-5 h-5 text-amber-400" />
            العملة الرسمية وأسعار الصرف
          </h3>

          <div className="space-y-3 text-xs">
            <label className="block text-slate-300 font-bold">اختر العملة الرسمية المعتمدة في النظام:</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['ILS', 'USD', 'JOD'] as OfficialCurrencyCode[]).map((code) => {
                const meta = CURRENCY_META[code];
                const active = settings.officialCurrency === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      updateSettings({ officialCurrency: code });
                      showNotice(`تم تعيين ${meta.nameAr} (${meta.symbol}) كعملة العرض الرسمية.`);
                    }}
                    className={`p-3.5 rounded-xl border-2 text-right transition space-y-1 ${
                      active
                        ? 'bg-amber-500/15 border-amber-500 text-white shadow-md'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-black text-base text-amber-400">{meta.symbol}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-300">
                        {meta.code}
                      </span>
                    </div>
                    <div className="font-bold text-xs">{meta.nameAr}</div>
                    {code === 'ILS' && (
                      <span className="inline-block text-[10px] text-emerald-400 font-semibold">
                        العملة الرسمية الأساسية
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-950/60 p-4 rounded-xl border border-slate-800">
            <div>
              <label className="block text-slate-300 font-medium mb-1">سعر صرف الدولار (1 USD = ؟ ₪ شيكل)</label>
              <input
                type="number"
                step="0.01"
                value={settings.ilsPerUsd}
                onChange={(e) => handleCurrencyRateChange('ilsPerUsd', Number(e.target.value))}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-medium mb-1">سعر صرف الدينار الأردني (1 JOD = ؟ ₪ شيكل)</label>
              <input
                type="number"
                step="0.01"
                value={settings.ilsPerJod}
                onChange={(e) => handleCurrencyRateChange('ilsPerJod', Number(e.target.value))}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>

            <label className="sm:col-span-2 flex items-center gap-2.5 pt-2 cursor-pointer text-slate-300">
              <input
                type="checkbox"
                checked={settings.convertDisplayByRate}
                onChange={(e) => updateSettings({ convertDisplayByRate: e.target.checked })}
                className="w-4 h-4 accent-amber-500 rounded"
              />
              <span>تحويل الأرقام تلقائياً حسب سعر الصرف عند التبديل بين الشيكل والدولار والدينار</span>
            </label>
          </div>

          {/* Flexible Inputs & Engineering / Price Warnings */}
          <div className="space-y-3 pt-2 border-t border-slate-800 text-xs">
            <h4 className="font-bold text-amber-400 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              خيارات الإدخال الحر والتنبيهات (بدون قيود حد أعلى أو أدنى)
            </h4>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allowUncappedInputs}
                onChange={(e) => updateSettings({ allowUncappedInputs: e.target.checked })}
                className="w-4 h-4 mt-0.5 accent-amber-500"
              />
              <div>
                <div className="font-bold text-white">السماح بإدخال أي رقم بحرية تامة في الكابلات والأسعار</div>
                <div className="text-[11px] text-slate-400">
                  يتيح كتابة أي قيمة لأطوال ومقاطع الكابلات والقدرات والأسعار بدون فرض حد أعلى أو أدنى إجباري.
                </div>
              </div>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center gap-2 p-3 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showPriceWarnings}
                  onChange={(e) => updateSettings({ showPriceWarnings: e.target.checked })}
                  className="w-4 h-4 accent-amber-500"
                />
                <span className="text-slate-200 font-medium">إظهار تنبيهات الأسعار غير الاعتيادية</span>
              </label>

              <label className="flex items-center gap-2 p-3 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showEngineeringWarnings}
                  onChange={(e) => updateSettings({ showEngineeringWarnings: e.target.checked })}
                  className="w-4 h-4 accent-amber-500"
                />
                <span className="text-slate-200 font-medium">إظهار التنبيهات الهندسية للكابلات</span>
              </label>
            </div>
          </div>
        </div>

        {/* 3. Theme & Display Preferences */}
        <div className="bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
            <Palette className="w-5 h-5 text-amber-400" />
            تفضيلات المظهر والعرض
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            {THEME_OPTIONS.map((t) => {
              const active = currentTheme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onThemeChange(t.id);
                    showNotice(`تم تفعيل ثيم "${t.label}".`);
                  }}
                  className={`p-3 rounded-xl border-2 text-right transition flex items-center gap-2.5 ${
                    active
                      ? 'bg-amber-500/15 border-amber-500 text-white font-bold'
                      : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-white/40 shrink-0"
                    style={{ backgroundColor: t.dotColor }}
                  />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-300 font-medium flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-amber-400" /> كثافة عرض الجداول والبطاقات:
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => updateSettings({ displayDensity: 'comfortable' })}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  settings.displayDensity === 'comfortable'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                مريح (Comfortable)
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ displayDensity: 'compact' })}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  settings.displayDensity === 'compact'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                مكثف (Compact)
              </button>
            </div>
          </div>
        </div>

        {/* 4. Backup, Restore & Catalog Tools */}
        <div className="bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
            <Sparkles className="w-5 h-5 text-amber-400" />
            أدوات البيانات والمستودع الذكية
          </h3>

          <p className="text-xs text-slate-400 leading-relaxed">
            جميع الإعدادات والسجلات تتزامن لحظياً وبشكل آمن مع سحابة Firebase Firestore. يمكنك أيضاً تصدير نسخة احتياطية كاملة بصيغة JSON واستعادتها أو دمجها في أي وقت.
          </p>

          <div className="p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 bg-emerald-500/10 border-emerald-500/35 text-emerald-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                المزامنة السحابية مفعّلة لحظياً عبر Firestore — كافة البيانات محفوظة تلقائياً بين الأجهزة.
              </span>
            </div>
          </div>

          {backupSnapshot && (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px] bg-slate-950/60 p-3 rounded-xl border border-slate-800">
              <div className="text-center">
                <span className="text-slate-400 block">العملاء</span>
                <span className="font-mono font-bold text-emerald-400">{backupSnapshot.clients.length}</span>
              </div>
              <div className="text-center">
                <span className="text-slate-400 block">العقود</span>
                <span className="font-mono font-bold text-sky-400">{backupSnapshot.savedContracts.length}</span>
              </div>
              <div className="text-center">
                <span className="text-slate-400 block">المشاريع</span>
                <span className="font-mono font-bold text-white">{backupSnapshot.projects.length}</span>
              </div>
              <div className="text-center">
                <span className="text-slate-400 block">الفواتير</span>
                <span className="font-mono font-bold text-white">{backupSnapshot.invoices.length}</span>
              </div>
              <div className="text-center">
                <span className="text-slate-400 block">القيود</span>
                <span className="font-mono font-bold text-amber-400">{backupSnapshot.ledgerEntries.length}</span>
              </div>
              <div className="text-center">
                <span className="text-slate-400 block">المستخدمون</span>
                <span className="font-mono font-bold text-purple-300">
                  {backupSnapshot.userDirectory?.length ?? 0}
                </span>
              </div>
            </div>
          )}

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5 text-xs">
            <label className="block font-bold text-slate-300">
              نطاق الاستعادة (كامل النظام أو استرداد جزئي لقسم محدد):
            </label>
            <select
              value={restoreScope}
              onChange={(e) => setRestoreScope(e.target.value as BackupRestoreScope)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
            >
              {(Object.keys(RESTORE_SCOPE_LABELS) as BackupRestoreScope[]).map((scopeKey) => (
                <option key={scopeKey} value={scopeKey}>
                  {RESTORE_SCOPE_LABELS[scopeKey]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <button
              type="button"
              onClick={handleBackup}
              className="sm:col-span-2 p-3.5 rounded-xl bg-slate-950/70 hover:bg-slate-800 border border-slate-700 text-amber-400 font-bold flex items-center justify-center gap-2 transition"
            >
              <Download className="w-4 h-4" />
              تنزيل نسخة احتياطية كاملة (Backup JSON)
            </button>

            <button
              type="button"
              disabled={isRestoringBackup}
              onClick={() => {
                setRestoreMode('merge');
                restoreInputRef.current?.click();
              }}
              className="p-3.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold flex items-center justify-center gap-2 transition disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              استعادة ودمج ذكي (يحفظ العمليات الحالية)
            </button>

            <button
              type="button"
              disabled={isRestoringBackup}
              onClick={() => {
                setRestoreMode('replace');
                restoreInputRef.current?.click();
              }}
              className="p-3.5 rounded-xl bg-slate-950/70 hover:bg-slate-800 border border-slate-700 text-sky-300 font-bold flex items-center justify-center gap-2 transition disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              استعادة واستبدال كامل من ملف
            </button>
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json"
              onChange={handleRestore}
              className="hidden"
            />

            {onReseedMissingProducts && (
              <button
                type="button"
                onClick={() => {
                  const added = onReseedMissingProducts();
                  if (added > 0) {
                    showNotice(`تمت إضافة ${added} صنف قياسي جديد (كابلات، قواطع، هياكل، بطاريات، وملحقات) إلى المستودع.`);
                  } else {
                    showNotice('جميع الأصناف القياسية متوفرة بالفعل في المستودع.');
                  }
                }}
                className="sm:col-span-2 p-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold flex items-center justify-center gap-2 transition"
              >
                <PackagePlus className="w-4 h-4" />
                إضافة/تحديث الأصناف القياسية الناقصة في المستودع (ألواح، كابلات، قواطع، هياكل، أدوات)
              </button>
            )}

            {onResetOperationalData && (
              <div className="sm:col-span-2 pt-2 border-t border-slate-800 space-y-2">
                {!confirmResetOpen ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(true)}
                    className="w-full p-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/35 text-red-400 font-bold flex items-center justify-center gap-2 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                    تصفير السجلات التشغيلية والتجريبية (بدء استخدام نظيف)
                  </button>
                ) : (
                  <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/40 space-y-2.5 text-xs">
                    <p className="text-red-300 font-bold leading-relaxed">
                      تنبيه: سيتم مسح العملاء، المشاريع، الفواتير، المبيعات اليومية، المصاريف، الشيكات، الصيانة، العقود، والأرصدة مع الإبقاء على المخزون ودليل الموردين والأسعار. هل تريد المتابعة؟
                    </p>
                    <div className="flex flex-wrap gap-2 justify-end">
                      <button
                        type="button"
                        disabled={isResetting}
                        onClick={() => setConfirmResetOpen(false)}
                        className="px-3.5 py-1.5 rounded-lg bg-slate-800 text-slate-300 font-semibold"
                      >
                        تراجع
                      </button>
                      <button
                        type="button"
                        disabled={isResetting}
                        onClick={async () => {
                          setIsResetting(true);
                          try {
                            await onResetOperationalData();
                            setConfirmResetOpen(false);
                            showNotice('تم تصفير جميع السجلات التشغيلية والتجريبية بنجاح — النظام جاهز لاستخدام نظيف.');
                          } finally {
                            setIsResetting(false);
                          }
                        }}
                        className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {isResetting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                        تأكيد التصفير النظيف الآن
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 4.5 Professional WhatsApp Message Templates */}
        <div className="lg:col-span-2 bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <MessageCircle className="w-5 h-5 text-emerald-400" />
                قوالب رسائل واتساب احترافية (WhatsApp Templates)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                أنشئ واحفظ عدة قوالب رسائل واتساب احترافية مع متغيرات ديناميكية مثل {'{اسم_العميل}'} و {'{رقم_العقد}'} و {'{سعة_النظام}'} لاستخدامها مباشرة في العقود.
              </p>
            </div>
            <div className="text-xs text-emerald-300 font-semibold tabular-nums self-start sm:self-auto">
              <span>{waTemplates.length} قالب مخصص محفوظ</span>
              <span className="mx-1.5 text-slate-600">·</span>
              <span className="text-slate-400">{BUILT_IN_WHATSAPP_TEMPLATES.length} قوالب أساسية</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-5 items-start">
            {/* Create / Edit Template Form */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-amber-400">
                  {editingTplId ? 'تعديل قالب محفوظ' : 'إنشاء قالب رسالة واتساب احترافي جديد'}
                </span>
                {editingTplId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTplId(null);
                      setTplName('');
                      setTplDesc('');
                      setTplBody(DEFAULT_ARABIC_WA_TEMPLATE_BODY);
                    }}
                    className="text-[11px] text-slate-400 hover:text-white"
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">اسم القالب</label>
                  <input
                    type="text"
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="مثال: رسالة اعتماد نظام هجين مع PDF"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">وصف مختصر (اختياري)</label>
                  <input
                    type="text"
                    value={tplDesc}
                    onChange={(e) => setTplDesc(e.target.value)}
                    placeholder="مثال: ترسل مع نسخة العميل للعقود السكنية"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Dynamic Variables Chips */}
              <div className="space-y-1.5 bg-slate-900/80 border border-slate-800 rounded-lg p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-300">
                    إدراج متغير ديناميكي في موضع المؤشر:
                  </span>
                  <span className="text-[10px] text-slate-400">
                    يدعم المتغيرات العربية {'{اسم_العميل}'} والإنجليزية
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WHATSAPP_DYNAMIC_VARIABLES.map((v) => (
                    <button
                      key={v.token}
                      type="button"
                      onClick={() => handleInsertTplVar(v.token)}
                      className="px-2 py-1 rounded-lg bg-slate-950 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-500/50 text-[10px] font-bold text-amber-300 transition flex items-center gap-1"
                      title={`إدراج ${v.token}`}
                    >
                      <Plus className="w-2.5 h-2.5 shrink-0" />
                      <span>{v.token}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-300">
                    نص الرسالة المهنية
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowTplSamplePreview((v) => !v)}
                    className="text-[11px] font-semibold text-sky-400 hover:text-sky-300"
                  >
                    {showTplSamplePreview ? 'إخفاء المعاينة التجريبية' : 'عرض المعاينة التجريبية'}
                  </button>
                </div>
                <textarea
                  ref={tplBodyRef}
                  rows={6}
                  value={tplBody}
                  onChange={(e) => setTplBody(e.target.value)}
                  dir="rtl"
                  placeholder="اكتب نص رسالة الواتساب مع إدراج المتغيرات مثل {اسم_العميل} و {رقم_العقد} و {سعة_النظام}..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-slate-100 leading-relaxed focus:outline-none focus:border-emerald-500"
                />
              </div>

              {showTplSamplePreview && tplBody.trim() && (
                <div className="bg-slate-900/90 border border-emerald-500/30 rounded-xl p-3 space-y-1">
                  <div className="text-[10px] font-bold text-emerald-400">
                    معاينة تجريبية للنص بعد تعويض المتغيرات:
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-200 leading-relaxed max-h-36 overflow-y-auto">
                    {resolveSampleWhatsAppPreview(
                      tplBody,
                      settings.companyNameAr,
                      settings.managers?.[0]?.phone
                    )}
                  </pre>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setTplBody(DEFAULT_ARABIC_WA_TEMPLATE_BODY)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  تعبئة القالب الافتراضي
                </button>
                <button
                  type="button"
                  onClick={handleSaveWaTemplate}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 transition"
                >
                  <Save className="w-4 h-4" />
                  {editingTplId ? 'حفظ تعديلات القالب' : 'حفظ القالب للاستخدام في العقود'}
                </button>
              </div>
            </div>

            {/* Saved Templates List + Built-in Presets */}
            <div className="space-y-3 text-xs">
              <div className="text-xs font-bold text-slate-300">
                القوالب المحفوظة ({waTemplates.length})
              </div>
              {waTemplates.length === 0 ? (
                <div className="bg-slate-950/60 border border-dashed border-slate-800 rounded-xl p-6 text-center text-slate-400 space-y-1.5">
                  <p className="font-bold text-slate-300">لا توجد قوالب مخصصة محفوظة بعد</p>
                  <p className="text-[11px]">
                    أنشئ قالباً من النموذج المجاور باستخدام {'{اسم_العميل}'} و {'{رقم_العقد}'} و {'{سعة_النظام}'} ليظهر مباشرة في واجهة العقود.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                  {waTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className={`p-3.5 rounded-xl border transition space-y-2 ${
                        editingTplId === tpl.id
                          ? 'bg-emerald-500/10 border-emerald-500/50'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">{tpl.name}</div>
                          {tpl.description && (
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">{tpl.description}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDuplicateWaTemplate(tpl)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300"
                            title="استنساخ كقالب جديد"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditWaTemplate(tpl)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300"
                            title="تعديل القالب"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteWaTemplate(tpl.id)}
                            className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400"
                            title="حذف القالب"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-300 bg-slate-900/70 border border-slate-800/80 rounded-lg p-2 max-h-24 overflow-y-auto leading-relaxed">
                        {tpl.body}
                      </pre>
                    </div>
                  ))}
                </div>
              )}

              {/* Built-in Starter Presets for 1-click cloning */}
              <div className="pt-2 border-t border-slate-800/80 space-y-2">
                <div className="text-[11px] font-bold text-slate-400">
                  قوالب النظام الجاهزة (انقر لاستخدامها كنقطة بداية):
                </div>
                <div className="space-y-1.5">
                  {BUILT_IN_WHATSAPP_TEMPLATES.filter((t) => t.mode !== 'full_table' && t.body).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleDuplicateWaTemplate(preset)}
                      className="w-full text-right px-3 py-2 rounded-lg bg-slate-950/60 hover:bg-slate-800/80 border border-slate-800 hover:border-amber-500/40 transition flex items-center justify-between gap-2"
                    >
                      <span className="text-[11px] font-semibold text-slate-200 truncate">{preset.name}</span>
                      <span className="text-[10px] text-amber-400 font-bold shrink-0">استنساخ وتخصيص</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4.5. Smart Energy Center Configuration (EnergySettings) */}
        <div className="lg:col-span-2 space-y-4">
          <EnergySettingsPanel
            energySettings={energySettings || DEFAULT_ENERGY_SETTINGS}
            onSaveEnergySettings={onSaveEnergySettings || (() => {})}
            canEdit={
              profile?.role === 'super_admin' ||
              profile?.role === 'admin' ||
              Boolean(onSaveEnergySettings)
            }
          />
          <PresetRulesEditor
            energySettings={energySettings || DEFAULT_ENERGY_SETTINGS}
            products={products}
            onSaveEnergySettings={onSaveEnergySettings || (() => {})}
            canEdit={
              profile?.role === 'super_admin' ||
              profile?.role === 'admin' ||
              Boolean(onSaveEnergySettings)
            }
          />
        </div>

        {/* 4.6 Advanced Solar Pricing Engine, Rules & Permissions */}
        {(() => {
          const pricingCfg = getEffectiveCompanyPricingSettings(settings);
          const updatePricingCfg = (patch: Partial<CompanyPricingSettings>) => {
            const nextCfg: CompanyPricingSettings = {
              ...pricingCfg,
              ...patch,
            };
            updateSettings({
              pricingConfig: nextCfg,
              pricingPermissions: nextCfg.rolePermissions,
              installationCalcRules: nextCfg.installationRules,
            });
          };

          const categoryLabels: Record<PricingCategoryKey, string> = {
            panels: 'الألواح الشمسية',
            inverters: 'العواكس (Inverters)',
            batteries: 'البطاريات والتخزين',
            breakers: 'القواطع والحماية',
            cables: 'الكابلات والتمديدات',
            mounting: 'هياكل التثبيت والحديد',
            installation: 'أجور التركيب',
            labor: 'العمالة الفنية',
            accessories: 'الملحقات والإكسسوارات',
            packages: 'الأنظمة الجاهزة',
            wind: 'طاقة الرياح',
          };

          const tierLabels: Record<CustomerPricingTier, string> = {
            retail: 'عميل فردي / تجزئة',
            contractor: 'مقاول / فني شريك',
            wholesale: 'جملة / تاجر',
            large_project: 'مشاريع كبرى',
            repeat: 'عميل متكرر',
          };

          const editableRoles: Array<{ role: UserRole; label: string }> = [
            { role: 'admin', label: 'مدير النظام (Admin)' },
            { role: 'editor', label: 'محرر / مبيعات (Editor)' },
            { role: 'viewer', label: 'مشاهد فقط (Viewer)' },
            { role: 'user', label: 'مستخدم قياسي (User)' },
          ];

          return (
            <div className="lg:col-span-2 bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Sliders className="w-5 h-5 text-amber-400" />
                    إعدادات محرك التسعير المتقدم وقواعد الربح والصلاحيات
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    يضبط طريقة احتساب الربح (هامش الربح من البيع أو الزيادة على التكلفة)، قواعد الفئات، خصومات الشرائح، حاسبة التركيب، وصلاحيات الأدوار.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    updatePricingCfg(DEFAULT_COMPANY_PRICING_SETTINGS);
                    showNotice('تمت استعادة قواعد التسعير الافتراضية بنجاح.');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 self-start"
                >
                  استعادة افتراضيات التسعير
                </button>
              </div>

              {/* Global Default Method & Margins */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
                  <label className="block font-bold text-slate-300">طريقة التسعير الافتراضية</label>
                  <select
                    value={pricingCfg.defaultMethod}
                    onChange={(e) =>
                      updatePricingCfg({ defaultMethod: e.target.value as PricingMethod })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-semibold"
                  >
                    <option value="margin">هامش الربح من سعر البيع (Gross Margin)</option>
                    <option value="markup">نسبة الزيادة على التكلفة (Markup on Cost)</option>
                  </select>
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
                  <label className="block font-bold text-slate-300">نسبة الهامش الافتراضية (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={95}
                    step="0.5"
                    value={pricingCfg.defaultMarginPercent}
                    onChange={(e) =>
                      updatePricingCfg({ defaultMarginPercent: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                  />
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
                  <label className="block font-bold text-slate-300">نسبة الزيادة الافتراضية Markup (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    step="0.5"
                    value={pricingCfg.defaultMarkupPercent}
                    onChange={(e) =>
                      updatePricingCfg({ defaultMarkupPercent: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                  />
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
                  <label className="block font-bold text-amber-300">الحد الأدنى المسموح للهامش (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    step="0.5"
                    value={pricingCfg.minAllowedMarginPercent}
                    onChange={(e) =>
                      updatePricingCfg({ minAllowedMarginPercent: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-amber-300 font-mono font-bold"
                  />
                </div>
              </div>

              {/* Category Pricing Rules */}
              <div className="space-y-2 text-xs">
                <h4 className="font-bold text-white">قواعد التسعير حسب فئة الصنف / الخدمة</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {(Object.keys(categoryLabels) as PricingCategoryKey[]).map((catKey) => {
                    const rule = pricingCfg.categoryRules[catKey] || {
                      method: pricingCfg.defaultMethod,
                      percent: pricingCfg.defaultMarginPercent,
                      minMarginPercent: pricingCfg.minAllowedMarginPercent,
                    };
                    return (
                      <div
                        key={catKey}
                        className="bg-slate-950/60 border border-slate-800 rounded-xl p-2.5 space-y-2"
                      >
                        <div className="font-bold text-slate-200">{categoryLabels[catKey]}</div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <select
                            value={rule.method || pricingCfg.defaultMethod}
                            onChange={(e) =>
                              updatePricingCfg({
                                categoryRules: {
                                  ...pricingCfg.categoryRules,
                                  [catKey]: { ...rule, method: e.target.value as PricingMethod },
                                },
                              })
                            }
                            className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-[11px] text-white"
                          >
                            <option value="margin">Margin</option>
                            <option value="markup">Markup</option>
                          </select>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={rule.percent}
                            title="النسبة المستهدفة %"
                            onChange={(e) =>
                              updatePricingCfg({
                                categoryRules: {
                                  ...pricingCfg.categoryRules,
                                  [catKey]: { ...rule, percent: Math.max(0, Number(e.target.value) || 0) },
                                },
                              })
                            }
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-emerald-300 font-mono"
                          />
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={rule.minMarginPercent ?? pricingCfg.minAllowedMarginPercent}
                            title="الحد الأدنى %"
                            onChange={(e) =>
                              updatePricingCfg({
                                categoryRules: {
                                  ...pricingCfg.categoryRules,
                                  [catKey]: {
                                    ...rule,
                                    minMarginPercent: Math.max(0, Number(e.target.value) || 0),
                                  },
                                },
                              })
                            }
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-amber-300 font-mono"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Customer Tier Discounts & Installation Rules */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2.5">
                  <h4 className="font-bold text-white">خصومات شرائح العملاء (%)</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(Object.keys(tierLabels) as CustomerPricingTier[]).map((tierKey) => (
                      <div key={tierKey}>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          {tierLabels[tierKey]}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={60}
                          step="0.5"
                          value={pricingCfg.customerTierDiscounts[tierKey] ?? 0}
                          onChange={(e) =>
                            updatePricingCfg({
                              customerTierDiscounts: {
                                ...pricingCfg.customerTierDiscounts,
                                [tierKey]: Math.max(0, Number(e.target.value) || 0),
                              },
                            })
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2.5">
                  <h4 className="font-bold text-white">معادلات حاسبة تكلفة التركيب والموقع (₪)</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">رسوم التأسيس الثابتة</label>
                      <input
                        type="number"
                        min={0}
                        value={pricingCfg.installationRules.baseSetupCostIls}
                        onChange={(e) =>
                          updatePricingCfg({
                            installationRules: {
                              ...pricingCfg.installationRules,
                              baseSetupCostIls: Math.max(0, Number(e.target.value) || 0),
                            },
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">تكلفة لكل kW</label>
                      <input
                        type="number"
                        min={0}
                        value={pricingCfg.installationRules.costPerKwIls}
                        onChange={(e) =>
                          updatePricingCfg({
                            installationRules: {
                              ...pricingCfg.installationRules,
                              costPerKwIls: Math.max(0, Number(e.target.value) || 0),
                            },
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">تكلفة لكل لوح</label>
                      <input
                        type="number"
                        min={0}
                        value={pricingCfg.installationRules.costPerPanelIls}
                        onChange={(e) =>
                          updatePricingCfg({
                            installationRules: {
                              ...pricingCfg.installationRules,
                              costPerPanelIls: Math.max(0, Number(e.target.value) || 0),
                            },
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">تكلفة لكل بطارية</label>
                      <input
                        type="number"
                        min={0}
                        value={pricingCfg.installationRules.costPerBatteryIls}
                        onChange={(e) =>
                          updatePricingCfg({
                            installationRules: {
                              ...pricingCfg.installationRules,
                              costPerBatteryIls: Math.max(0, Number(e.target.value) || 0),
                            },
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">متر الكابل (₪)</label>
                      <input
                        type="number"
                        min={0}
                        value={pricingCfg.installationRules.cableCostPerMeterIls}
                        onChange={(e) =>
                          updatePricingCfg({
                            installationRules: {
                              ...pricingCfg.installationRules,
                              cableCostPerMeterIls: Math.max(0, Number(e.target.value) || 0),
                            },
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">كم النقل (₪)</label>
                      <input
                        type="number"
                        min={0}
                        value={pricingCfg.installationRules.transportCostPerKmIls}
                        onChange={(e) =>
                          updatePricingCfg({
                            installationRules: {
                              ...pricingCfg.installationRules,
                              transportCostPerKmIls: Math.max(0, Number(e.target.value) || 0),
                            },
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">معامل السطح</label>
                      <input
                        type="number"
                        min={0.5}
                        step="0.05"
                        value={pricingCfg.installationRules.roofMultiplier}
                        onChange={(e) =>
                          updatePricingCfg({
                            installationRules: {
                              ...pricingCfg.installationRules,
                              roofMultiplier: Math.max(0.5, Number(e.target.value) || 1),
                            },
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">معامل الأرضي</label>
                      <input
                        type="number"
                        min={0.5}
                        step="0.05"
                        value={pricingCfg.installationRules.groundMultiplier}
                        onChange={(e) =>
                          updatePricingCfg({
                            installationRules: {
                              ...pricingCfg.installationRules,
                              groundMultiplier: Math.max(0.5, Number(e.target.value) || 1.25),
                            },
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">معامل التعقيد العالي</label>
                      <input
                        type="number"
                        min={1}
                        step="0.05"
                        value={pricingCfg.installationRules.highComplexityMultiplier}
                        onChange={(e) =>
                          updatePricingCfg({
                            installationRules: {
                              ...pricingCfg.installationRules,
                              highComplexityMultiplier: Math.max(1, Number(e.target.value) || 1.2),
                            },
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Role Pricing Permissions Matrix */}
              <div className="space-y-2 text-xs">
                <h4 className="font-bold text-white">صلاحيات التسعير والخصومات والسرية المالية حسب الدور</h4>
                <div className="overflow-x-auto border border-slate-800 rounded-xl bg-slate-950/60">
                  <table className="w-full text-right text-[11px]">
                    <thead className="bg-slate-900 text-slate-300 border-b border-slate-800">
                      <tr>
                        <th className="p-2.5">الدور</th>
                        <th className="p-2.5 text-center">عرض التكلفة والربح</th>
                        <th className="p-2.5 text-center">تغيير طريقة التسعير</th>
                        <th className="p-2.5 text-center">تجاوز الحد الأدنى</th>
                        <th className="p-2.5 text-center">اعتماد الاستثناءات</th>
                        <th className="p-2.5 text-center">أقصى خصم (%)</th>
                        <th className="p-2.5 text-center">أقصى تخفيض يدوي (%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      <tr className="bg-slate-900/40 text-emerald-300 font-bold">
                        <td className="p-2.5">المدير العام (Super Admin)</td>
                        <td className="p-2.5 text-center">✓</td>
                        <td className="p-2.5 text-center">✓</td>
                        <td className="p-2.5 text-center">✓</td>
                        <td className="p-2.5 text-center">✓</td>
                        <td className="p-2.5 text-center font-mono">100%</td>
                        <td className="p-2.5 text-center font-mono">100%</td>
                      </tr>
                      {editableRoles.map(({ role, label }) => {
                        const rp =
                          pricingCfg.rolePermissions[role] ||
                          DEFAULT_COMPANY_PRICING_SETTINGS.rolePermissions[role]!;
                        const isReadOnlyRole = role === 'viewer' || role === 'user';
                        const updateRolePerm = (patch: Partial<typeof rp>) => {
                          updatePricingCfg({
                            rolePermissions: {
                              ...pricingCfg.rolePermissions,
                              [role]: { ...rp, ...patch },
                            },
                          });
                        };
                        return (
                          <tr key={role} className="hover:bg-slate-800/30">
                            <td className="p-2.5 font-semibold text-slate-200">{label}</td>
                            <td className="p-2.5 text-center">
                              <input
                                type="checkbox"
                                disabled={isReadOnlyRole}
                                checked={isReadOnlyRole ? false : rp.canViewCostsAndProfit}
                                onChange={(e) => updateRolePerm({ canViewCostsAndProfit: e.target.checked })}
                                className="w-4 h-4 accent-amber-500 disabled:opacity-40"
                              />
                            </td>
                            <td className="p-2.5 text-center">
                              <input
                                type="checkbox"
                                disabled={isReadOnlyRole}
                                checked={isReadOnlyRole ? false : rp.canChangePricingMethod}
                                onChange={(e) => updateRolePerm({ canChangePricingMethod: e.target.checked })}
                                className="w-4 h-4 accent-amber-500 disabled:opacity-40"
                              />
                            </td>
                            <td className="p-2.5 text-center">
                              <input
                                type="checkbox"
                                disabled={isReadOnlyRole}
                                checked={isReadOnlyRole ? false : rp.canOverrideMinPrice}
                                onChange={(e) => updateRolePerm({ canOverrideMinPrice: e.target.checked })}
                                className="w-4 h-4 accent-amber-500 disabled:opacity-40"
                              />
                            </td>
                            <td className="p-2.5 text-center">
                              <input
                                type="checkbox"
                                disabled={isReadOnlyRole}
                                checked={isReadOnlyRole ? false : rp.canApproveExceptions}
                                onChange={(e) => updateRolePerm({ canApproveExceptions: e.target.checked })}
                                className="w-4 h-4 accent-amber-500 disabled:opacity-40"
                              />
                            </td>
                            <td className="p-2.5 text-center">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={rp.maxDiscountPercent}
                                onChange={(e) =>
                                  updateRolePerm({
                                    maxDiscountPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                                  })
                                }
                                className="w-16 text-center bg-slate-900 border border-slate-700 rounded px-1.5 py-1 font-mono text-white"
                              />
                            </td>
                            <td className="p-2.5 text-center">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={rp.maxManualReductionPercent}
                                onChange={(e) =>
                                  updateRolePerm({
                                    maxManualReductionPercent: Math.max(
                                      0,
                                      Math.min(100, Number(e.target.value) || 0)
                                    ),
                                  })
                                }
                                className="w-16 text-center bg-slate-900 border border-slate-700 rounded px-1.5 py-1 font-mono text-white"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 5. Environment & Session Status */}
        <div className="lg:col-span-2 bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <HardDrive className="w-5 h-5 text-emerald-400" />
                حالة الربط السحابي وإدارة الجلسة
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                حسابك موثّق عبر Google Authentication ومتصل لحظياً بقاعدة بيانات Firestore الآمنة.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center gap-1.5 self-start"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>تسجيل الخروج</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/60 p-4 rounded-xl border border-slate-800 text-xs">
            <div>
              <span className="text-slate-400 block">الحساب الحالي (Google):</span>
              <span className="text-white font-bold block truncate">{profile?.displayName || 'مدير النظام'}</span>
              {profile?.email && (
                <span className="text-[11px] font-mono text-slate-400 block truncate" dir="ltr">
                  {profile.email}
                </span>
              )}
            </div>
            <div>
              <span className="text-slate-400 block">وضع المزامنة:</span>
              <span className="text-emerald-400 font-bold">Firebase Cloud Firestore (لحظي)</span>
            </div>
            <div>
              <span className="text-slate-400 block">مستوى الصلاحية:</span>
              <span className="text-amber-400 font-bold">{profile?.role || 'super_admin'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
