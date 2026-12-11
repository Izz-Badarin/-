import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  EnergySettings,
  Product,
  ProductConnectionType,
  Project,
  QuotationContractDraft,
  SolarSystemPackage,
} from '../types';
import { SolarSystemsView } from './SolarSystemsView';
import { CalculatorView } from './CalculatorView';
import {
  SmartEnergyWorkspace,
  DEFAULT_SMART_CALC_STATE,
  SmartCalculatorState,
  SmartCenterPanelTab,
} from './public/SmartEnergyCenter';
import { EnergyConsultantResponse } from '../utils/solarKnowledgeEngine';
import { EnergySettingsPanel } from './EnergySettingsPanel';
import { Sun, Calculator, Layers, Search, Package, Sparkles, Sliders, Wrench } from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';
import { getCategoryFallbackImage } from '../utils/productThumbnails';
import { buildPublicShowcaseSnapshot } from '../services/publicCatalogSync';
import { DEFAULT_ENERGY_SETTINGS } from '../services/energySettingsService';
import { buildWhatsAppUrl } from '../utils/whatsapp';

export type SolarSubTab = 'systems' | 'calculator' | 'classified-products' | 'energy-settings';

interface SolarHubViewProps {
  systems: SolarSystemPackage[];
  products: Product[];
  onAddSystem: (sys: SolarSystemPackage) => void;
  onUpdateSystem: (sys: SolarSystemPackage) => void;
  onDeleteSystem?: (sysId: string) => void;
  onUpdateProduct?: (product: Product) => void;
  onAddProject: (proj: Project) => void;
  initialSubTab?: SolarSubTab;
  navNonce?: number;
  energySettings?: EnergySettings;
  onSaveEnergySettings?: (next: EnergySettings) => Promise<void> | void;
  onCreateQuotationDraft?: (draft: QuotationContractDraft) => void;
  canManageEnergySettings?: boolean;
}

const CONNECTION_FILTERS: Array<{ id: 'all' | ProductConnectionType; label: string; desc: string }> = [
  { id: 'all', label: 'جميع الأنظمة', desc: 'كل منتجات المستودع المصنّفة' },
  { id: 'أون-جريد', label: 'أون-جريد (On-Grid)', desc: 'مرتبط مباشرة بشبكة الكهرباء' },
  { id: 'أوف-جريد', label: 'أوف-جريد (Off-Grid)', desc: 'أنظمة مستقلة والضخ الزراعي والرياح' },
  { id: 'هجين', label: 'هجين (Hybrid)', desc: 'أنظمة شمسية مع بطاريات تخزين LiFePO4' },
];

const CONNECTION_OPTIONS: ProductConnectionType[] = ['أون-جريد', 'أوف-جريد', 'هجين'];

export const SolarHubView: React.FC<SolarHubViewProps> = ({
  systems,
  products,
  onAddSystem,
  onUpdateSystem,
  onDeleteSystem,
  onUpdateProduct,
  onAddProject,
  initialSubTab = 'systems',
  navNonce = 0,
  energySettings,
  onSaveEnergySettings,
  onCreateQuotationDraft,
  canManageEnergySettings = false,
}) => {
  const { settings, formatMoney } = useAppSettings();
  const [subTab, setSubTab] = useState<SolarSubTab>(initialSubTab);
  const [calcMode, setCalcMode] = useState<'advisory' | 'technical'>('advisory');
  const [connectionFilter, setConnectionFilter] = useState<'all' | ProductConnectionType>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Smart Energy Center internal workspace state
  const activeEnergySettings = energySettings || DEFAULT_ENERGY_SETTINGS;
  const [calcState, setCalcState] = useState<SmartCalculatorState>(() => ({
    ...DEFAULT_SMART_CALC_STATE,
    kwhPrice: activeEnergySettings.defaultKwhPrice,
  }));
  const [centerTab, setCenterTab] = useState<SmartCenterPanelTab>('calculator');
  const [consultationResult, setConsultationResult] = useState<EnergyConsultantResponse | null>(null);
  const [questionText, setQuestionText] = useState('');

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, navNonce]);

  const showcaseSnapshot = useMemo(
    () =>
      buildPublicShowcaseSnapshot({
        workspaceId: 'default',
        settings,
        products,
        solarSystems: systems,
        projects: [],
        energySettings: activeEnergySettings,
      }),
    [settings, products, systems, activeEnergySettings]
  );

  const connectionCounts = useMemo(() => {
    const counts: Record<'all' | ProductConnectionType, number> = {
      all: products.length,
      'أون-جريد': 0,
      'أوف-جريد': 0,
      'هجين': 0,
    };
    for (const p of products) {
      const ct = p.connectionType || 'هجين';
      counts[ct] = (counts[ct] || 0) + 1;
    }
    return counts;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const ct = p.connectionType || 'هجين';
      if (connectionFilter !== 'all' && ct !== connectionFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.model.toLowerCase().includes(q) ||
        (p.specs || '').toLowerCase().includes(q)
      );
    });
  }, [products, connectionFilter, searchQuery]);

  const handleSendCenterWhatsApp = (messageBody: string) => {
    const phone = settings.managers?.[0]?.phone || '0594345464';
    const url = buildWhatsAppUrl(phone, messageBody);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap gap-1.5 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800 shadow-lg w-fit">
        <button
          type="button"
          onClick={() => setSubTab('systems')}
          style={subTab === 'systems' ? { color: 'var(--t-on-accent)' } : undefined}
          className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
            subTab === 'systems' ? '' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          {subTab === 'systems' && (
            <motion.span
              layoutId="solar-subtab-pill"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-0 rounded-xl bg-amber-500 shadow-md"
            />
          )}
          <Sun className="relative z-10 w-4 h-4" />
          <span className="relative z-10 tabular-nums">باقات الأنظمة والأسعار ({systems.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('classified-products')}
          style={subTab === 'classified-products' ? { color: 'var(--t-on-accent)' } : undefined}
          className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
            subTab === 'classified-products' ? '' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          {subTab === 'classified-products' && (
            <motion.span
              layoutId="solar-subtab-pill"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-0 rounded-xl bg-amber-500 shadow-md"
            />
          )}
          <Layers className="relative z-10 w-4 h-4" />
          <span className="relative z-10 tabular-nums">تصنيف المعدات حسب النظام ({products.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('calculator')}
          style={subTab === 'calculator' ? { color: 'var(--t-on-accent)' } : undefined}
          className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
            subTab === 'calculator' ? '' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          {subTab === 'calculator' && (
            <motion.span
              layoutId="solar-subtab-pill"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-0 rounded-xl bg-amber-500 shadow-md"
            />
          )}
          <Sparkles className="relative z-10 w-4 h-4" />
          <span className="relative z-10">مركز الطاقة الذكي والحاسبة</span>
        </button>
        {canManageEnergySettings && onSaveEnergySettings && (
          <button
            type="button"
            onClick={() => setSubTab('energy-settings')}
            style={subTab === 'energy-settings' ? { color: 'var(--t-on-accent)' } : undefined}
            className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
              subTab === 'energy-settings' ? '' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            {subTab === 'energy-settings' && (
              <motion.span
                layoutId="solar-subtab-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-amber-500 shadow-md"
              />
            )}
            <Sliders className="relative z-10 w-4 h-4" />
            <span className="relative z-10">إعدادات الطاقة والمعدات</span>
          </button>
        )}
      </div>

      {subTab === 'systems' ? (
        <SolarSystemsView systems={systems} onAddSystem={onAddSystem} onUpdateSystem={onUpdateSystem} onDeleteSystem={onDeleteSystem} />
      ) : subTab === 'classified-products' ? (
        <div className="space-y-4">
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-lg">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Package className="w-5 h-5 text-amber-400" />
                  تصنيف معدات المستودع حسب نوع الربط الكهربائي
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  فلترة سريعة وتحديث فوري لتصنيف كل صنف (أون-جريد، أوف-جريد، هجين) مع عرض حالة التوفر.
                </p>
              </div>
              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث بالاسم أو الموديل..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {CONNECTION_FILTERS.map((opt) => {
                const active = connectionFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setConnectionFilter(opt.id)}
                    className={`text-right p-3 rounded-xl border transition ${
                      active
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300 shadow-sm'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{opt.label}</span>
                      <span className="font-mono text-xs font-black tabular-nums px-2 py-0.5 rounded bg-slate-900 border border-slate-700">
                        {connectionCounts[opt.id]}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredProducts.map((prod) => {
              const fallbackThumb = getCategoryFallbackImage(prod.category, prod.brand || prod.name);
              const imgSrc = prod.thumbnailUrl || prod.imageUrl || fallbackThumb;
              const connType: ProductConnectionType = prod.connectionType || 'هجين';
              const availability =
                prod.stockAvailability || (prod.stockQty > 0 ? 'متوفر' : 'غير متوفر');

              return (
                <div
                  key={prod.id}
                  className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <img
                      src={imgSrc}
                      alt={prod.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        if (e.currentTarget.src !== fallbackThumb) e.currentTarget.src = fallbackThumb;
                      }}
                      className="w-16 h-14 rounded-xl object-cover border border-slate-700 bg-slate-950 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-bold text-white text-sm leading-snug line-clamp-2">
                        {prod.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {prod.brand} • {prod.model}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                            availability === 'متوفر'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                              : availability === 'طلب مسبق'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                          }`}
                        >
                          {availability}
                        </span>
                        <span className="text-[10px] font-mono text-slate-300 bg-slate-950 px-2 py-0.5 rounded-md border border-slate-800">
                          الكمية: {prod.stockQty} {prod.unit}
                        </span>
                        <span className="text-[10px] font-mono font-bold text-emerald-400">
                          {formatMoney(prod.sellingPrice)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400 font-medium">تصنيف النظام:</span>
                    {onUpdateProduct ? (
                      <select
                        value={connType}
                        onChange={(e) =>
                          onUpdateProduct({
                            ...prod,
                            connectionType: e.target.value as ProductConnectionType,
                          })
                        }
                        aria-label={`تصنيف نظام ${prod.name}`}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-amber-300 focus:outline-none focus:border-amber-500"
                      >
                        {CONNECTION_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="font-bold text-amber-300">{connType}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : subTab === 'energy-settings' && canManageEnergySettings && onSaveEnergySettings ? (
        <EnergySettingsPanel
          energySettings={activeEnergySettings}
          onSaveEnergySettings={onSaveEnergySettings}
        />
      ) : (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 border border-slate-800 rounded-2xl p-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCalcMode('advisory')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                  calcMode === 'advisory'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-600'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                المستشار الذكي (من فاتورة الكهرباء إلى عرض السعر)
              </button>
              <button
                type="button"
                onClick={() => setCalcMode('technical')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                  calcMode === 'technical'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-600'
                }`}
              >
                <Wrench className="w-4 h-4" />
                الحاسبة الفنية للكوابل وهبوط الجهد (BOM)
              </button>
            </div>
            {canManageEnergySettings && onSaveEnergySettings && (
              <button
                type="button"
                onClick={() => setSubTab('energy-settings')}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5"
              >
                <Sliders className="w-3.5 h-3.5" />
                تعديل التسعيرة ومعدات الحساب ({activeEnergySettings.defaultKwhPrice} ₪/kWh • {activeEnergySettings.defaultPanelWattage}W)
              </button>
            )}
          </div>

          {calcMode === 'advisory' ? (
            <div className="rounded-3xl overflow-hidden border border-slate-800 shadow-2xl">
              <SmartEnergyWorkspace
                snapshot={showcaseSnapshot}
                calcState={calcState}
                onChangeCalcState={setCalcState}
                activeTab={centerTab}
                onChangeTab={setCenterTab}
                consultationResult={consultationResult}
                onChangeConsultationResult={setConsultationResult}
                questionText={questionText}
                onChangeQuestionText={setQuestionText}
                onSendWhatsApp={handleSendCenterWhatsApp}
                variant="inline"
                sectionTitle="مركز الطاقة الذكي — التحويل الاستشاري من فاتورة الكهرباء إلى عرض السعر"
                sectionSubtitle={`حساب استرشادي حي مرتبط بإعدادات الإدارة (${activeEnergySettings.defaultKwhPrice} ₪/kWh • لوح ${activeEnergySettings.defaultPanelWattage}W)`}
                energySettingsOverride={activeEnergySettings}
                onCreateQuotationDraft={onCreateQuotationDraft}
              />
            </div>
          ) : (
            <CalculatorView products={products} onAddProject={onAddProject} />
          )}
        </div>
      )}
    </div>
  );
};
