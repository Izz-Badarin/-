import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  Bot,
  CheckCircle2,
  Cpu,
  Gauge,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Sun,
  Trash2,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  AiLogRecord,
  AiUsageLog,
  BatteryVoltageClass,
  EnergyBatteryModel,
  EnergyInverterModel,
  EnergyPanelModel,
  EnergySettings,
  SmartSiteType,
  SmartSystemArchitecture,
  SolarKnowledgeArticle,
  SolarKnowledgeCategory,
} from '../types';
import {
  DEFAULT_ENERGY_SETTINGS,
  SITE_TYPE_META,
} from '../services/energySettingsService';
import {
  subscribeAiLogs,
  subscribeAiUsageLogs,
} from '../services/aiUsageLogService';
import {
  DEFAULT_SOLAR_KNOWLEDGE_ARTICLES,
  deleteSolarKnowledgeArticle,
  saveSolarKnowledgeArticle,
  seedDefaultSolarKnowledgeBase,
  subscribeSolarKnowledgeBase,
} from '../services/solarKnowledgeBaseService';

interface EnergySettingsPanelProps {
  energySettings: EnergySettings;
  onSaveEnergySettings: (next: EnergySettings) => Promise<void> | void;
  canEdit?: boolean;
}

type SettingsTab = 'general' | 'panels' | 'inverters' | 'batteries' | 'coefficients' | 'ai_logs';

export const EnergySettingsPanel: React.FC<EnergySettingsPanelProps> = ({
  energySettings,
  onSaveEnergySettings,
  canEdit = true,
}) => {
  const [draft, setDraft] = useState<EnergySettings>(energySettings);
  const [activeSubTab, setActiveSubTab] = useState<SettingsTab>('general');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [aiLogs, setAiLogs] = useState<AiUsageLog[]>([]);
  const [providerLogs, setProviderLogs] = useState<AiLogRecord[]>([]);
  const [kbArticles, setKbArticles] = useState<SolarKnowledgeArticle[]>([]);
  const [seedingKb, setSeedingKb] = useState(false);
  const [newKbCategory, setNewKbCategory] = useState<SolarKnowledgeCategory>('solar_article');
  const [newKbTitle, setNewKbTitle] = useState('');
  const [newKbContent, setNewKbContent] = useState('');
  const [aiLogsError, setAiLogsError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(energySettings);
  }, [energySettings]);

  useEffect(() => {
    if (activeSubTab !== 'ai_logs' || !canEdit) return;
    setAiLogsError(null);
    const unsubUsage = subscribeAiUsageLogs(
      (logs) => setAiLogs(logs),
      (err) => setAiLogsError(err.message || 'تعذر تحميل سجلات استخدام الذكاء الاصطناعي.')
    );
    const unsubLogs = subscribeAiLogs(
      (logs) => setProviderLogs(logs),
      () => {
        // Non-blocking fallback
      }
    );
    const unsubKb = subscribeSolarKnowledgeBase(
      (articles) => setKbArticles(articles),
      () => {
        // Non-blocking fallback
      }
    );
    return () => {
      unsubUsage();
      unsubLogs();
      unsubKb();
    };
  }, [activeSubTab, canEdit]);

  const showMsg = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const handleSave = async () => {
    if (!canEdit) {
      showMsg('err', 'لا تملك صلاحية تعديل إعدادات الطاقة.');
      return;
    }
    setSaving(true);
    try {
      await onSaveEnergySettings(draft);
      showMsg(
        'ok',
        'تم حفظ إعدادات مركز الطاقة في قاعدة البيانات (EnergySettings) وتحديث الحسابات والموقع العام لحظياً.'
      );
    } catch (err: any) {
      showMsg(
        'err',
        err?.message || 'تم الحفظ محلياً، تعذر إتمام المزامنة السحابية لقاعدة البيانات.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setDraft(DEFAULT_ENERGY_SETTINGS);
    showMsg('ok', 'تم استعادة القيم الافتراضية القياسية (اضغط حفظ لتثبيتها في قاعدة البيانات).');
  };

  // Panel CRUD
  const handleAddPanel = () => {
    const newPanel: EnergyPanelModel = {
      id: `panel-${Date.now()}`,
      brand: 'Jinko Solar',
      model: 'N-Type 620W New',
      wattage: draft.defaultPanelWattage || 620,
      voc: 52.8,
      vmp: 44.2,
      purchasePrice: 335,
      sellingPrice: 410,
      warrantyYears: 25,
      isDefault: false,
    };
    setDraft((prev) => ({
      ...prev,
      panelModels: [...prev.panelModels, newPanel],
    }));
  };

  const handleUpdatePanel = (id: string, patch: Partial<EnergyPanelModel>) => {
    setDraft((prev) => ({
      ...prev,
      panelModels: prev.panelModels.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const handleSetDefaultPanel = (panel: EnergyPanelModel) => {
    setDraft((prev) => ({
      ...prev,
      defaultPanelWattage: panel.wattage,
      panelModels: prev.panelModels.map((p) => ({
        ...p,
        isDefault: p.id === panel.id,
      })),
    }));
  };

  const handleDeletePanel = (id: string) => {
    if (draft.panelModels.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      panelModels: prev.panelModels.filter((p) => p.id !== id),
    }));
  };

  // Inverter CRUD
  const handleAddInverter = () => {
    const newInv: EnergyInverterModel = {
      id: `inv-${Date.now()}`,
      brand: 'Deye',
      model: 'Deye SUN-15K-SG01HP3 (HV)',
      powerKw: 15,
      systemSupport: 'Hybrid',
      batteryVoltageClass: 'HV',
      phase: '3p',
      mpptCount: 2,
      maxPanelsPerString: 16,
      purchasePrice: 8800,
      sellingPrice: 10500,
      warrantyYears: 5,
    };
    setDraft((prev) => ({
      ...prev,
      inverterModels: [...prev.inverterModels, newInv],
    }));
  };

  const handleUpdateInverter = (id: string, patch: Partial<EnergyInverterModel>) => {
    setDraft((prev) => ({
      ...prev,
      inverterModels: prev.inverterModels.map((inv) =>
        inv.id === id ? { ...inv, ...patch } : inv
      ),
    }));
  };

  const handleDeleteInverter = (id: string) => {
    if (draft.inverterModels.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      inverterModels: prev.inverterModels.filter((inv) => inv.id !== id),
    }));
  };

  // Battery CRUD
  const handleAddBattery = (voltageClass: BatteryVoltageClass) => {
    const newBat: EnergyBatteryModel = {
      id: `bat-${Date.now()}`,
      manufacturer: 'Deye',
      model: voltageClass === 'HV' ? 'Deye BOS-G HV Rack' : 'Deye SE-F16 LV',
      voltageClass,
      capacityKwh: voltageClass === 'HV' ? 15.36 : 16,
      voltageV: voltageClass === 'HV' ? 307.2 : 51.2,
      purchasePrice: voltageClass === 'HV' ? 11000 : 6000,
      sellingPrice: voltageClass === 'HV' ? 13200 : 7400,
      warrantyYears: 10,
    };
    setDraft((prev) => ({
      ...prev,
      batteryModels: [...prev.batteryModels, newBat],
    }));
  };

  const handleUpdateBattery = (id: string, patch: Partial<EnergyBatteryModel>) => {
    setDraft((prev) => ({
      ...prev,
      batteryModels: prev.batteryModels.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
  };

  const handleDeleteBattery = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      batteryModels: prev.batteryModels.filter((b) => b.id !== id),
    }));
  };

  return (
    <div dir="rtl" className="bg-slate-900/90 rounded-2xl border border-slate-800 shadow-lg p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-lg font-black text-white flex items-center gap-2">
            <Zap className="w-5 h-5 text-amber-400" />
            <span>إعدادات مركز الطاقة الذكي (Energy Settings)</span>
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            التحكم المركزي بسعر الكيلوواط، قدرة الألواح الافتراضية ({draft.defaultPanelWattage}W)، قاعدة الانفرترات، بطاريات الجهد العالي HV والمنخفض LV، ومعاملات الربح والإنتاج بدون أي قيم ثابتة بالكود.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={!canEdit || saving}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-bold border border-slate-700 flex items-center gap-1.5 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>استعادة القياسي</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canEdit || saving}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-md transition"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ في قاعدة البيانات'}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 border ${
            notice.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 bg-slate-950/80 p-1.5 rounded-xl border border-slate-800 text-xs">
        {(
          [
            { id: 'general', label: 'التعرفة والقدرة الافتراضية', icon: Sliders },
            { id: 'panels', label: `الألواح الشمسية (${draft.panelModels.length})`, icon: Sun },
            { id: 'inverters', label: `الإنفرترات (${draft.inverterModels.length})`, icon: Cpu },
            { id: 'batteries', label: `البطاريات HV / LV (${draft.batteryModels.length})`, icon: BatteryCharging },
            { id: 'coefficients', label: 'الإنتاج والربح والمعاملات', icon: TrendingUp },
            ...(canEdit
              ? [{ id: 'ai_logs' as const, label: 'سجل استخدام AI', icon: Bot }]
              : []),
          ] as Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`px-3 py-2 rounded-lg font-bold flex items-center gap-1.5 transition ${
                active
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: General Defaults */}
      {activeSubTab === 'general' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
            <label className="block font-bold text-amber-300">
              سعر الكيلوواط ساعة الافتراضي (₪ / kWh)
            </label>
            <input
              type="number"
              step="0.001"
              min="0.05"
              value={draft.defaultKwhPrice}
              onChange={(e) =>
                setDraft((p) => ({ ...p, defaultKwhPrice: Number(e.target.value) || 0 }))
              }
              dir="ltr"
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono font-black text-white focus:outline-none focus:border-amber-500"
            />
            <p className="text-[11px] text-slate-400">
              القيمة القياسية: 0.75 شيكل/كيلوواط ساعة. يُستخدم لتحويل فاتورة الكهرباء الشهرية إلى kWh تلقائياً وحساب التوفير مع إمكانية تعديلها.
            </p>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
            <label className="block font-bold text-amber-300">
              قدرة اللوح الافتراضية بالحاسبة (Watt)
            </label>
            <input
              type="number"
              step="5"
              min="50"
              value={draft.defaultPanelWattage}
              onChange={(e) =>
                setDraft((p) => ({ ...p, defaultPanelWattage: Number(e.target.value) || 620 }))
              }
              dir="ltr"
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono font-black text-white focus:outline-none focus:border-amber-500"
            />
            <p className="text-[11px] text-slate-400">
              الافتراضي الحالي: 620W. أي تعديل هنا (مثل 585W أو 720W) يغيّر عدد الألواح والسلاسل بالمركز الذكي فوراً.
            </p>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
            <label className="block font-bold text-sky-300">
              حد التحول التلقائي للجهد العالي HV (kWp)
            </label>
            <input
              type="number"
              step="1"
              min="5"
              value={draft.coefficients.hvThresholdKw}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  coefficients: {
                    ...p.coefficients,
                    hvThresholdKw: Number(e.target.value) || 14,
                  },
                }))
              }
              dir="ltr"
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono font-black text-white focus:outline-none focus:border-sky-500"
            />
            <p className="text-[11px] text-slate-400">
              الأنظمة الأعلى من هذا الحد تقترح عواكس وبطاريات جهد عالي HV تلقائياً عند اختيار الوضع التلقائي.
            </p>
          </div>
        </div>
      )}

      {/* TAB 2: Solar Panels */}
      {activeSubTab === 'panels' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">
              حدّد موديلات الألواح المتاحة وأسعار الشراء والبيع المعتمدة في عروض الأسعار التلقائية.
            </p>
            <button
              type="button"
              onClick={handleAddPanel}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة لوح</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {draft.panelModels.map((panel) => (
              <div
                key={panel.id}
                className={`p-3.5 rounded-xl border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 items-end text-xs ${
                  panel.isDefault || panel.wattage === draft.defaultPanelWattage
                    ? 'bg-amber-500/10 border-amber-500/40'
                    : 'bg-slate-950/70 border-slate-800'
                }`}
              >
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">الشركة</label>
                  <input
                    type="text"
                    value={panel.brand}
                    onChange={(e) => handleUpdatePanel(panel.id, { brand: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-[10px] text-slate-400 mb-1">الموديل</label>
                  <input
                    type="text"
                    value={panel.model}
                    onChange={(e) => handleUpdatePanel(panel.id, { model: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">القدرة (W)</label>
                  <input
                    type="number"
                    value={panel.wattage}
                    onChange={(e) =>
                      handleUpdatePanel(panel.id, { wattage: Number(e.target.value) || 0 })
                    }
                    dir="ltr"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-amber-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">الشراء (₪)</label>
                  <input
                    type="number"
                    value={panel.purchasePrice}
                    onChange={(e) =>
                      handleUpdatePanel(panel.id, { purchasePrice: Number(e.target.value) || 0 })
                    }
                    dir="ltr"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">البيع (₪)</label>
                  <input
                    type="number"
                    value={panel.sellingPrice}
                    onChange={(e) =>
                      handleUpdatePanel(panel.id, { sellingPrice: Number(e.target.value) || 0 })
                    }
                    dir="ltr"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-emerald-400 font-mono font-bold"
                  />
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSetDefaultPanel(panel)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                      panel.wattage === draft.defaultPanelWattage && panel.isDefault
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-amber-400'
                    }`}
                  >
                    {panel.wattage === draft.defaultPanelWattage && panel.isDefault ? 'افتراضي' : 'تعيين افتراضي'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePanel(panel.id)}
                    disabled={draft.panelModels.length <= 1}
                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 text-rose-400"
                    title="حذف اللوح"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Inverters Database */}
      {activeSubTab === 'inverters' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">
              قاعدة بيانات الانفرترات (مثل Deye 6kW / 8kW / 12kW / 16kW / 20kW / 50kW) مع دعم نظام الربط وفئة الجهد HV/LV.
            </p>
            <button
              type="button"
              onClick={handleAddInverter}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة انفرتر</span>
            </button>
          </div>

          <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-0.5">
            {draft.inverterModels.map((inv) => (
              <div
                key={inv.id}
                className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-9 gap-2 items-end text-xs"
              >
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">الشركة</label>
                  <input
                    type="text"
                    value={inv.brand}
                    onChange={(e) => handleUpdateInverter(inv.id, { brand: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-[10px] text-slate-400 mb-1">الموديل</label>
                  <input
                    type="text"
                    value={inv.model}
                    onChange={(e) => handleUpdateInverter(inv.id, { model: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">القدرة kW</label>
                  <input
                    type="number"
                    value={inv.powerKw}
                    onChange={(e) =>
                      handleUpdateInverter(inv.id, { powerKw: Number(e.target.value) || 0 })
                    }
                    dir="ltr"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-amber-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">النظام</label>
                  <select
                    value={inv.systemSupport}
                    onChange={(e) =>
                      handleUpdateInverter(inv.id, {
                        systemSupport: e.target.value as SmartSystemArchitecture | 'All',
                      })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white"
                  >
                    <option value="Hybrid">Hybrid</option>
                    <option value="On-Grid">On-Grid</option>
                    <option value="Off-Grid">Off-Grid</option>
                    <option value="All">All</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">جهد البطارية</label>
                  <select
                    value={inv.batteryVoltageClass}
                    onChange={(e) =>
                      handleUpdateInverter(inv.id, {
                        batteryVoltageClass: e.target.value as BatteryVoltageClass | 'None' | 'Any',
                      })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-sky-300 font-bold"
                  >
                    <option value="HV">جهد عالي HV</option>
                    <option value="LV">جهد منخفض LV</option>
                    <option value="Any">HV & LV</option>
                    <option value="None">بدون بطاريات</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">الشراء (₪)</label>
                  <input
                    type="number"
                    value={inv.purchasePrice}
                    onChange={(e) =>
                      handleUpdateInverter(inv.id, { purchasePrice: Number(e.target.value) || 0 })
                    }
                    dir="ltr"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">البيع (₪)</label>
                  <input
                    type="number"
                    value={inv.sellingPrice}
                    onChange={(e) =>
                      handleUpdateInverter(inv.id, { sellingPrice: Number(e.target.value) || 0 })
                    }
                    dir="ltr"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-emerald-400 font-mono font-bold"
                  />
                </div>
                <div className="flex items-center justify-end gap-1">
                  <select
                    value={inv.phase}
                    onChange={(e) =>
                      handleUpdateInverter(inv.id, { phase: e.target.value as '1p' | '3p' })
                    }
                    className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1.5 text-[11px] text-slate-200"
                    title="الطور"
                  >
                    <option value="1p">1P</option>
                    <option value="3p">3P</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleDeleteInverter(inv.id)}
                    disabled={draft.inverterModels.length <= 1}
                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 text-rose-400"
                    title="حذف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Battery Configuration (HV & LV) */}
      {activeSubTab === 'batteries' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-400">
              إدارة بطاريات الجهد العالي (HV مثل Deye BOS-G / GB-L / Dyness HV / Pylontech HV / Felicity HV) وبطاريات الجهد المنخفض (LV 48V/51.2V).
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAddBattery('HV')}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة بطارية HV</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddBattery('LV')}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة بطارية LV</span>
              </button>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-0.5">
            {draft.batteryModels.map((bat) => (
              <div
                key={bat.id}
                className={`p-3.5 rounded-xl border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-2 items-end text-xs ${
                  bat.voltageClass === 'HV'
                    ? 'bg-sky-500/5 border-sky-500/30'
                    : 'bg-slate-950/70 border-slate-800'
                }`}
              >
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">الشركة المصنعة</label>
                  <input
                    type="text"
                    value={bat.manufacturer}
                    onChange={(e) => handleUpdateBattery(bat.id, { manufacturer: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-[10px] text-slate-400 mb-1">الموديل</label>
                  <input
                    type="text"
                    value={bat.model}
                    onChange={(e) => handleUpdateBattery(bat.id, { model: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">الفئة</label>
                  <select
                    value={bat.voltageClass}
                    onChange={(e) =>
                      handleUpdateBattery(bat.id, {
                        voltageClass: e.target.value as BatteryVoltageClass,
                      })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-sky-300 font-bold"
                  >
                    <option value="HV">High Voltage (HV)</option>
                    <option value="LV">Low Voltage (LV)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">السعة kWh</label>
                  <input
                    type="number"
                    step="0.01"
                    value={bat.capacityKwh}
                    onChange={(e) =>
                      handleUpdateBattery(bat.id, { capacityKwh: Number(e.target.value) || 0 })
                    }
                    dir="ltr"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-amber-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">الجهد (V)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={bat.voltageV}
                    onChange={(e) =>
                      handleUpdateBattery(bat.id, { voltageV: Number(e.target.value) || 0 })
                    }
                    dir="ltr"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">الشراء / البيع (₪)</label>
                  <div className="grid grid-cols-2 gap-1">
                    <input
                      type="number"
                      value={bat.purchasePrice}
                      onChange={(e) =>
                        handleUpdateBattery(bat.id, { purchasePrice: Number(e.target.value) || 0 })
                      }
                      dir="ltr"
                      placeholder="شراء"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1.5 text-white font-mono"
                    />
                    <input
                      type="number"
                      value={bat.sellingPrice}
                      onChange={(e) =>
                        handleUpdateBattery(bat.id, { sellingPrice: Number(e.target.value) || 0 })
                      }
                      dir="ltr"
                      placeholder="بيع"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1.5 text-emerald-400 font-mono font-bold"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleDeleteBattery(bat.id)}
                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400"
                    title="حذف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: Production, Profit & Calculation Coefficients */}
      {activeSubTab === 'coefficients' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
          {/* Production */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="font-bold text-amber-300 flex items-center gap-1.5">
              <Gauge className="w-4 h-4" />
              <span>معدلات الإنتاج الشمسي</span>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">ساعات ذروة الشمس (PSH)</label>
                <input
                  type="number"
                  step="0.1"
                  value={draft.production.peakSunHours}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      production: { ...p.production, peakSunHours: Number(e.target.value) || 5.2 },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">كفاءة الأداء الكلية (Performance Ratio)</label>
                <input
                  type="number"
                  step="0.01"
                  value={draft.production.performanceRatio}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      production: { ...p.production, performanceRatio: Number(e.target.value) || 0.82 },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">الإنتاج السنوي لكل kWp (kWh/yr)</label>
                <input
                  type="number"
                  step="10"
                  value={draft.production.annualProductionPerKw}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      production: {
                        ...p.production,
                        annualProductionPerKw: Number(e.target.value) || 1680,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-white"
                />
              </div>
            </div>
          </div>

          {/* Profit & Cost Rules */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="font-bold text-emerald-300 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4" />
              <span>قواعد الربح والإكسسوارات</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">هامش الربح (%)</label>
                <input
                  type="number"
                  step="0.5"
                  value={draft.profitRules.targetMarginPercent}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      profitRules: {
                        ...p.profitRules,
                        targetMarginPercent: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-emerald-300 font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">إكسسوارات/لوح (₪)</label>
                <input
                  type="number"
                  value={draft.profitRules.accessoriesPerPanelCost}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      profitRules: {
                        ...p.profitRules,
                        accessoriesPerPanelCost: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">هياكل/kWp (₪)</label>
                <input
                  type="number"
                  value={draft.profitRules.mountingPerKwCost}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      profitRules: {
                        ...p.profitRules,
                        mountingPerKwCost: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">تركيب/kWp (₪)</label>
                <input
                  type="number"
                  value={draft.profitRules.laborPerKwCost}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      profitRules: {
                        ...p.profitRules,
                        laborPerKwCost: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">حماية وBMS جهد عالي HV</label>
                <input
                  type="number"
                  value={draft.profitRules.hvCombinerBmsCost}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      profitRules: {
                        ...p.profitRules,
                        hvCombinerBmsCost: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-sky-300"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">حماية جهد منخفض LV</label>
                <input
                  type="number"
                  value={draft.profitRules.lvProtectionCost}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      profitRules: {
                        ...p.profitRules,
                        lvProtectionCost: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
            </div>
          </div>

          {/* Engineering Coefficients */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="font-bold text-sky-300 flex items-center gap-1.5">
              <Sliders className="w-4 h-4" />
              <span>معاملات الحساب الهندسية</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <label className="block text-[11px] text-amber-300 font-bold mb-1">
                  معامل زيادة الاستهلاك التلقائي بعد التركيب (1.25 = +25%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.8"
                  max="2.5"
                  value={draft.coefficients.designOversizeFactor}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      coefficients: {
                        ...p.coefficients,
                        designOversizeFactor: Number(e.target.value) || 1.25,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  الافتراضي 1.25 (+25%): مثلاً عند إدخال فاتورة 1000 ₪ تُحسب الطاقة تلقائياً على 1250 ₪ لتغطية زيادة الاستهلاك بعد التركيب.
                </p>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">ساعات الاحتياطي الافتراضية</label>
                <input
                  type="number"
                  value={draft.coefficients.defaultBackupHours}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      coefficients: {
                        ...p.coefficients,
                        defaultBackupHours: Number(e.target.value) || 8,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">عمق التفريغ DoD (%)</label>
                <input
                  type="number"
                  value={draft.coefficients.dodPercent}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      coefficients: { ...p.coefficients, dodPercent: Number(e.target.value) || 90 },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">كفاءة البطارية (%)</label>
                <input
                  type="number"
                  value={draft.coefficients.batteryEfficiency}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      coefficients: {
                        ...p.coefficients,
                        batteryEfficiency: Number(e.target.value) || 92,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">أدنى ألواح بالسلسلة</label>
                <input
                  type="number"
                  value={draft.coefficients.panelsPerStringMin}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      coefficients: {
                        ...p.coefficients,
                        panelsPerStringMin: Number(e.target.value) || 6,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">أقصى ألواح بالسلسلة</label>
                <input
                  type="number"
                  value={draft.coefficients.panelsPerStringMax}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      coefficients: {
                        ...p.coefficients,
                        panelsPerStringMax: Number(e.target.value) || 16,
                      },
                    }))
                  }
                  dir="ltr"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="text-[10px] font-bold text-slate-400">نسبة الحمل الليلي حسب نوع الموقع (0–1):</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(Object.keys(SITE_TYPE_META) as SmartSiteType[]).map((sKey) => (
                  <div key={sKey}>
                    <label className="block text-[10px] text-slate-400 truncate">{SITE_TYPE_META[sKey].ar}</label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="1"
                      value={draft.coefficients.nightLoadRatioBySite[sKey] ?? 0.3}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          coefficients: {
                            ...p.coefficients,
                            nightLoadRatioBySite: {
                              ...p.coefficients.nightLoadRatioBySite,
                              [sKey]: Number(e.target.value) || 0,
                            },
                          },
                        }))
                      }
                      dir="ltr"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 font-mono text-white text-[11px]"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: AI Usage Logs (Admin Only) */}
      {activeSubTab === 'ai_logs' && canEdit && (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
            <div>
              <h4 className="font-black text-amber-300 flex items-center gap-1.5">
                <Bot className="w-4 h-4" />
                <span>سجل استخدام المستشار الهندسي الذكي (AI Usage Logs)</span>
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                مراقبة فورية للطلبات، طول الرسائل، حدود الساعة/اليوم، وحالات الحظر أو Cooldown لحماية حصة Gemini المجانية.
              </p>
            </div>
            <div className="text-[11px] font-mono text-slate-300">
              إجمالي السجلات المعروضة: <strong className="text-white">{aiLogs.length}</strong>
            </div>
          </div>

          {aiLogsError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold">
              {aiLogsError}
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-900/90 text-slate-300 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3 font-bold">الوقت</th>
                  <th className="py-2.5 px-3 font-bold">المستخدم / الجلسة</th>
                  <th className="py-2.5 px-3 font-bold">النوع</th>
                  <th className="py-2.5 px-3 font-bold text-center">عدد الطلبات</th>
                  <th className="py-2.5 px-3 font-bold text-center">الأحرف</th>
                  <th className="py-2.5 px-3 font-bold">المزود</th>
                  <th className="py-2.5 px-3 font-bold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {aiLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      لا توجد سجلات استخدام مسجلة بعد. ستظهر هنا تلقائياً عند استخدام المستشار الذكي.
                    </td>
                  </tr>
                ) : (
                  aiLogs.map((log) => {
                    const statusBadge =
                      log.errorReason?.includes('[cache_hit]')
                        ? { label: 'ذاكرة مؤقتة (Cache)', cls: 'bg-teal-500/15 text-teal-300 border-teal-500/35' }
                        : log.status === 'success'
                          ? {
                              label:
                                log.provider === 'openai-compatible-free' || log.errorReason?.includes('[groq]')
                                  ? 'ناجح (Groq)'
                                  : 'ناجح (Gemini)',
                              cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
                            }
                          : log.status === 'fallback'
                            ? { label: 'محرك المعرفة', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35' }
                            : log.status === 'cooldown'
                              ? { label: 'تهدئة Cooldown', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35' }
                              : log.status === 'rate_limited'
                                ? { label: 'مرفوض (حد الطلبات)', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35' }
                                : log.status === 'domain_blocked'
                                  ? { label: 'مرفوض (النطاق)', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35' }
                                  : log.status === 'validation_rejected'
                                    ? { label: 'مرفوض (تحقق)', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35' }
                                    : { label: 'خطأ خدمة', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35' };

                    return (
                      <tr key={log.id} className="hover:bg-slate-900/50">
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-300 whitespace-nowrap" dir="ltr">
                          {new Date(log.timestampIso).toLocaleString('en-GB', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-200 max-w-[160px] truncate" dir="ltr">
                          {log.userLabel}
                        </td>
                        <td className="py-2 px-3 text-slate-300">
                          {log.mode === 'explain' ? 'شرح النتيجة' : 'حوار استشاري'}
                        </td>
                        <td className="py-2 px-3 font-mono text-center text-amber-300 font-bold">
                          {log.requestCount}
                        </td>
                        <td className="py-2 px-3 font-mono text-center text-slate-200">
                          {log.charCount}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-400">
                          {log.provider}
                        </td>
                        <td className="py-2 px-3">
                          <span className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${statusBadge.cls}`}>
                            {statusBadge.label}
                          </span>
                          {log.errorReason && (
                            <div className="text-[10px] text-slate-400 mt-0.5 max-w-[200px] truncate">
                              {log.errorReason}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Structured Fallback & Provider Logs (ai_logs) */}
          <div className="pt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
              <div>
                <h4 className="font-black text-emerald-300">
                  سجل التحويل التلقائي والسرعة (ai_logs: Gemini → Groq → Local KB)
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  توثيق المزود المستخدم، زمن الاستجابة (ms)، وحالة الذاكرة المؤقتة (24 ساعة) بدون كشف أي أخطاء للعميل.
                </p>
              </div>
              <div className="text-[11px] font-mono text-slate-300">
                السجلات: <strong className="text-white">{providerLogs.length}</strong>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-900/90 text-slate-300 border-b border-slate-800">
                  <tr>
                    <th className="py-2 px-3 font-bold">الوقت</th>
                    <th className="py-2 px-3 font-bold">المستخدم</th>
                    <th className="py-2 px-3 font-bold">المزود</th>
                    <th className="py-2 px-3 font-bold">الحالة</th>
                    <th className="py-2 px-3 font-bold text-center">زمن الرد</th>
                    <th className="py-2 px-3 font-bold">التحويل / الملاحظة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {providerLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-slate-400">
                        لا توجد سجلات في ai_logs بعد.
                      </td>
                    </tr>
                  ) : (
                    providerLogs.map((pl) => (
                      <tr key={pl.id} className="hover:bg-slate-900/50">
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-300 whitespace-nowrap" dir="ltr">
                          {new Date(pl.timestampIso).toLocaleString('en-GB', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-200 max-w-[150px] truncate" dir="ltr">
                          {pl.userId}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-amber-300 font-bold">
                          {pl.provider}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-emerald-300">
                          {pl.status}
                        </td>
                        <td className="py-2 px-3 font-mono text-center text-slate-200" dir="ltr">
                          {pl.responseTime} ms
                        </td>
                        <td className="py-2 px-3 font-mono text-[10px] text-slate-400 max-w-[220px] truncate" dir="ltr">
                          {pl.error || '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Local Solar Knowledge Base Manager (solar_knowledge_base) */}
          <div className="pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
              <div>
                <h4 className="font-black text-sky-300">
                  قاعدة المعرفة المحلية في Firebase (solar_knowledge_base)
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  مقالات الطاقة الشمسية ومواصفات Deye وJinko وبطاريات High Voltage والأسئلة الشائعة المستخدمة عند التحويل المحلي.
                </p>
              </div>
              <button
                type="button"
                disabled={seedingKb}
                onClick={async () => {
                  setSeedingKb(true);
                  try {
                    const seeded = await seedDefaultSolarKnowledgeBase();
                    showMsg('ok', `تم نشر ${seeded} مقالاً معرفياً في قاعدة بيانات solar_knowledge_base.`);
                  } catch (e: any) {
                    showMsg('err', e?.message || 'تعذر مزامنة قاعدة المعرفة.');
                  } finally {
                    setSeedingKb(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold transition"
              >
                {seedingKb
                  ? 'جاري المزامنة...'
                  : `تهيئة المقالات الافتراضية (${DEFAULT_SOLAR_KNOWLEDGE_ARTICLES.length})`}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-2 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <select
                value={newKbCategory}
                onChange={(e) => setNewKbCategory(e.target.value as SolarKnowledgeCategory)}
                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
              >
                <option value="solar_article">مقال طاقة شمسية</option>
                <option value="deye">معلومات Deye</option>
                <option value="jinko">معلومات Jinko</option>
                <option value="hv_battery">بطاريات High Voltage</option>
                <option value="faq">الأسئلة الشائعة</option>
              </select>
              <input
                type="text"
                value={newKbTitle}
                onChange={(e) => setNewKbTitle(e.target.value)}
                placeholder="عنوان المقال أو السؤال..."
                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
              />
              <input
                type="text"
                value={newKbContent}
                onChange={(e) => setNewKbContent(e.target.value)}
                placeholder="المحتوى الهندسي المبسط..."
                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  if (newKbTitle.trim().length < 3 || newKbContent.trim().length < 10) {
                    showMsg('err', 'يرجى كتابة عنوان ومحتوى واضح للمقال.');
                    return;
                  }
                  const id = `kb-${Date.now()}`;
                  try {
                    await saveSolarKnowledgeArticle(
                      {
                        id,
                        category: newKbCategory,
                        title: newKbTitle.trim(),
                        content: newKbContent.trim(),
                        keywords: newKbTitle.trim().split(/\s+/).slice(0, 8),
                        isPublished: true,
                        sortOrder: (kbArticles.length + 1) * 10,
                      },
                      true
                    );
                    setNewKbTitle('');
                    setNewKbContent('');
                    showMsg('ok', 'تمت إضافة المقال إلى قاعدة المعرفة بنجاح.');
                  } catch (e: any) {
                    showMsg('err', e?.message || 'تعذر حفظ المقال في قاعدة المعرفة.');
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة مقال</span>
              </button>
            </div>

            {kbArticles.length > 0 && (
              <div className="space-y-1.5 max-h-[240px] overflow-y-auto">
                {kbArticles.map((art) => (
                  <div
                    key={art.id}
                    className="flex items-start justify-between gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-sky-300">
                          {art.category}
                        </span>
                        <span className="font-bold text-white">{art.title}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">{art.content}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await deleteSolarKnowledgeArticle(art.id);
                        } catch (e: any) {
                          showMsg('err', e?.message || 'تعذر حذف المقال.');
                        }
                      }}
                      className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 shrink-0"
                      title="حذف المقال"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
