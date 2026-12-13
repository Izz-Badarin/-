import React, { useEffect, useState } from 'react';
import { Sliders, Save, RotateCcw, CheckCircle2 } from 'lucide-react';
import {
  EnergySettings,
  PresetCapacityRule,
  Product,
  SmartSystemArchitecture,
} from '../../types';
import {
  DEFAULT_PRESET_RULES,
  STANDARD_PRESET_CAPACITIES,
} from '../../services/energySettingsService';

interface PresetRulesEditorProps {
  energySettings: EnergySettings;
  products: Product[];
  onSaveEnergySettings: (next: EnergySettings) => Promise<void> | void;
  canEdit: boolean;
}

export const PresetRulesEditor: React.FC<PresetRulesEditorProps> = ({
  energySettings,
  products,
  onSaveEnergySettings,
  canEdit,
}) => {
  const [rules, setRules] = useState<PresetCapacityRule[]>(
    () => energySettings.presetRules?.capacities || DEFAULT_PRESET_RULES.capacities
  );
  const [selectedKw, setSelectedKw] = useState<number>(10);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setRules(energySettings.presetRules?.capacities || DEFAULT_PRESET_RULES.capacities);
  }, [energySettings]);

  const activeRule =
    rules.find((r) => r.capacityKw === selectedKw) ||
    DEFAULT_PRESET_RULES.capacities.find((r) => r.capacityKw === selectedKw) ||
    rules[0];

  const inverters = products.filter((p) => p.category === 'inverters' && p.active !== false);
  const panels = products.filter((p) => p.category === 'panels' && p.active !== false);
  const batteries = products.filter(
    (p) =>
      p.category === 'batteries' &&
      p.active !== false &&
      !/bms/i.test(`${p.name} ${p.model || ''}`) &&
      p.id !== 'mts-bat-bms-hv'
  );

  const updateActiveRule = (patch: Partial<PresetCapacityRule>) => {
    setRules((prev) =>
      prev.map((r) => (r.capacityKw === selectedKw ? { ...r, ...patch } : r))
    );
  };

  const handleSave = async () => {
    if (!canEdit) return;
    setSaving(true);
    try {
      await onSaveEnergySettings({
        ...energySettings,
        presetRules: {
          ...DEFAULT_PRESET_RULES,
          ...(energySettings.presetRules || {}),
          capacities: rules,
        },
      });
      setSavedNotice('تم حفظ قواعد الباقات الذكية (6–30 kW) في قاعدة البيانات بنجاح.');
      setTimeout(() => setSavedNotice(null), 4000);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setRules(DEFAULT_PRESET_RULES.capacities);
    setSavedNotice('تمت استعادة القيم الافتراضية لقوالب القدرات — اضغط حفظ لتطبيقها.');
    setTimeout(() => setSavedNotice(null), 4000);
  };

  return (
    <details className="bg-slate-900/90 rounded-2xl p-5 sm:p-6 border border-slate-800 shadow-lg space-y-4">
      <summary className="cursor-pointer list-none flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Sliders className="w-5 h-5 text-sky-400" />
            <span>قواعد الباقات الذكية حسب القدرة (6 – 30 kW) | Smart Capacity Preset Rules</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            تحديد المكونات المفضلة من المخزون، نسب التحجيم DC/AC المسموحة، التخزين الافتراضي، وتقديرات BOS لكل قدرة.
          </p>
        </div>
        <span className="px-3 py-1 rounded-lg bg-[#2457C5]/20 border border-[#2457C5]/40 text-sky-300 text-xs font-bold">
          فتح الإعدادات
        </span>
      </summary>

      <div className="pt-3 border-t border-slate-800 space-y-4 text-xs">
        {/* Capacity pills */}
        <div className="flex flex-wrap gap-1.5">
          {STANDARD_PRESET_CAPACITIES.map((kw) => (
            <button
              key={`rule-tab-${kw}`}
              type="button"
              onClick={() => setSelectedKw(kw)}
              className={`px-3 py-1.5 rounded-lg font-mono font-bold text-xs border transition ${
                selectedKw === kw
                  ? 'bg-[#2457C5] border-[#2457C5] text-white'
                  : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-sky-500/40'
              }`}
            >
              {kw} kW
            </button>
          ))}
        </div>

        {activeRule && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-4">
            <div>
              <label className="block text-slate-400 mb-1">النظام الافتراضي (Topology)</label>
              <select
                disabled={!canEdit}
                value={activeRule.defaultSystemType}
                onChange={(e) =>
                  updateActiveRule({
                    defaultSystemType: e.target.value as SmartSystemArchitecture,
                  })
                }
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                <option value="Hybrid">Hybrid (هجين)</option>
                <option value="On-Grid">On-Grid (بدون بطاريات)</option>
                <option value="Off-Grid">Off-Grid (معزول)</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">الفاز الافتراضي (Phase)</label>
              <select
                disabled={!canEdit}
                value={activeRule.preferredPhase}
                onChange={(e) =>
                  updateActiveRule({
                    preferredPhase: e.target.value as '1-Phase' | '3-Phase',
                  })
                }
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                <option value="1-Phase">1-Phase (1 فاز)</option>
                <option value="3-Phase">3-Phase (3 فاز)</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">سعة التخزين الافتراضية (kWh)</label>
              <input
                type="number"
                disabled={!canEdit}
                min={0}
                step="1"
                value={activeRule.defaultBatteryKwh}
                onChange={(e) =>
                  updateActiveRule({
                    defaultBatteryKwh: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">أدنى DC/AC</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  step="0.05"
                  value={activeRule.minDcAcRatio}
                  onChange={(e) =>
                    updateActiveRule({ minDcAcRatio: Math.max(0.4, Number(e.target.value) || 0.8) })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white font-mono text-center"
                />
              </div>
              <div>
                <label className="block text-[10px] text-sky-300 mb-1">هدف DC/AC</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  step="0.05"
                  value={activeRule.targetDcAcRatio}
                  onChange={(e) =>
                    updateActiveRule({ targetDcAcRatio: Math.max(0.5, Number(e.target.value) || 1.0) })
                  }
                  className="w-full bg-slate-900 border border-sky-500/40 rounded-lg px-2 py-2 text-sky-300 font-mono text-center"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">أقصى DC/AC</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  step="0.05"
                  value={activeRule.maxDcAcRatio}
                  onChange={(e) =>
                    updateActiveRule({ maxDcAcRatio: Math.max(0.8, Number(e.target.value) || 1.35) })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white font-mono text-center"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">العاكس المفضل من المخزون</label>
              <select
                disabled={!canEdit}
                value={activeRule.preferredInverterProductId || ''}
                onChange={(e) =>
                  updateActiveRule({ preferredInverterProductId: e.target.value || undefined })
                }
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                <option value="">اختيار ذكي تلقائي (الأقرب قدرات)</option>
                {inverters.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.name} ({inv.brand})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">اللوح المفضل من المخزون</label>
              <select
                disabled={!canEdit}
                value={activeRule.preferredPanelProductId || ''}
                onChange={(e) =>
                  updateActiveRule({ preferredPanelProductId: e.target.value || undefined })
                }
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                <option value="">اختيار ذكي تلقائي (أعلى رصيد متاح)</option>
                {panels.map((pan) => (
                  <option key={pan.id} value={pan.id}>
                    {pan.name} ({pan.brand})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">البطارية المفضلة من المخزون</label>
              <select
                disabled={!canEdit}
                value={activeRule.preferredBatteryProductId || ''}
                onChange={(e) =>
                  updateActiveRule({ preferredBatteryProductId: e.target.value || undefined })
                }
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                <option value="">اختيار ذكي متوافق الفولتية</option>
                {batteries.map((bat) => (
                  <option key={bat.id} value={bat.id}>
                    {bat.name} ({bat.brand})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">حديد/kW (₪)</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  min={0}
                  value={activeRule.defaultIronMountingPerKwIls ?? 240}
                  onChange={(e) =>
                    updateActiveRule({ defaultIronMountingPerKwIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">قواطع إجمالي (₪)</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  min={0}
                  value={activeRule.defaultBreakersProtectionIls ?? 1500}
                  onChange={(e) =>
                    updateActiveRule({ defaultBreakersProtectionIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">كوابل/لوح (₪)</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  min={0}
                  value={activeRule.defaultCablesPerPanelIls ?? 45}
                  onChange={(e) =>
                    updateActiveRule({ defaultCablesPerPanelIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">تركيب/kW (₪)</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  min={0}
                  value={activeRule.defaultInstallationPerKwIls ?? 220}
                  onChange={(e) =>
                    updateActiveRule({ defaultInstallationPerKwIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white font-mono"
                />
              </div>
            </div>
          </div>
        )}

        {savedNotice && (
          <div className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 flex items-center gap-2 font-bold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        {canEdit && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>استعادة الافتراضي</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-[#2457C5] hover:bg-[#1e4ab0] text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ قواعد الباقات'}</span>
            </button>
          </div>
        )}
      </div>
    </details>
  );
};
