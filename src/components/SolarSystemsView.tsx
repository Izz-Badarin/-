import React, { useMemo, useState } from 'react';
import { SolarSystemPackage } from '../types';
import {
  Sun,
  Plus,
  Edit3,
  Printer,
  Share2,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Eye,
  EyeOff,
  Copy,
  Search,
  X,
} from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';
import { buildWhatsAppUrl } from '../utils/whatsapp';

interface SolarSystemsViewProps {
  systems: SolarSystemPackage[];
  onUpdateSystem: (system: SolarSystemPackage) => void;
  onAddSystem: (system: SolarSystemPackage) => void;
  onDeleteSystem?: (sysId: string) => void;
}

export const SolarSystemsView: React.FC<SolarSystemsViewProps> = ({
  systems,
  onUpdateSystem,
  onAddSystem,
  onDeleteSystem,
}) => {
  const { settings, currencySymbol, formatMoney, convertFromIls, convertToIls } = useAppSettings();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSystem, setEditingSystem] = useState<SolarSystemPackage | null>(null);
  const [viewingSystem, setViewingSystem] = useState<SolarSystemPackage | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [pendingDeleteSystem, setPendingDeleteSystem] = useState<SolarSystemPackage | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'سكني' | 'تجاري' | 'زراعي' | 'active' | 'hidden'>('all');

  const [formData, setFormData] = useState({
    name: '',
    capacityKW: 10,
    price: 8500,
    description: '',
    componentsStr: '',
    warrantyYears: 25,
    targetAudience: 'سكني' as 'سكني' | 'تجاري' | 'زراعي',
    isActive: true,
  });

  const notify = (msg: string) => {
    setShareToast(msg);
    setTimeout(() => setShareToast(null), 3500);
  };

  const filteredSystems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return systems.filter((sys) => {
      const isSysActive = sys.isActive !== false;
      if (filterMode === 'active' && !isSysActive) return false;
      if (filterMode === 'hidden' && isSysActive) return false;
      if ((filterMode === 'سكني' || filterMode === 'تجاري' || filterMode === 'زراعي') && sys.targetAudience !== filterMode) {
        return false;
      }
      if (!q) return true;
      return (
        sys.name.toLowerCase().includes(q) ||
        sys.description.toLowerCase().includes(q) ||
        sys.targetAudience.toLowerCase().includes(q) ||
        sys.components.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [systems, searchTerm, filterMode]);

  const activeCount = useMemo(() => systems.filter((s) => s.isActive !== false).length, [systems]);
  const hiddenCount = systems.length - activeCount;

  const handleOpenAdd = () => {
    setEditingSystem(null);
    setFormData({
      name: '',
      capacityKW: 10,
      price: 8500,
      description: '',
      componentsStr: 'لوح شمسي Jinko 720W\nعاكس هجين Deye 12kW\nبطارية ليثيوم Deye 16kWh',
      warrantyYears: 25,
      targetAudience: 'سكني',
      isActive: true,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (sys: SolarSystemPackage) => {
    setEditingSystem(sys);
    setFormData({
      name: sys.name,
      capacityKW: sys.capacityKW,
      price: convertFromIls(sys.price),
      description: sys.description,
      componentsStr: sys.components.join('\n'),
      warrantyYears: sys.warrantyYears,
      targetAudience: sys.targetAudience,
      isActive: sys.isActive !== false,
    });
    setIsModalOpen(true);
  };

  const handleDuplicateSystem = (sys: SolarSystemPackage) => {
    const copy: SolarSystemPackage = {
      ...sys,
      id: `sys-${Date.now()}`,
      name: `${sys.name} (نسخة)`,
      isActive: true,
    };
    onAddSystem(copy);
    notify(`تم نسخ باقة "${sys.name}" بنجاح إلى باقة جديدة قابلة للتعديل.`);
  };

  const handleToggleActive = (sys: SolarSystemPackage) => {
    const nextActive = !(sys.isActive !== false);
    onUpdateSystem({
      ...sys,
      isActive: nextActive,
    });
    notify(nextActive ? `تم تفعيل باقة "${sys.name}" وإظهارها.` : `تم إخفاء باقة "${sys.name}" مؤقتاً.`);
  };

  const handleConfirmDelete = () => {
    if (!pendingDeleteSystem || !onDeleteSystem) return;
    const deletedName = pendingDeleteSystem.name;
    onDeleteSystem(pendingDeleteSystem.id);
    if (viewingSystem?.id === pendingDeleteSystem.id) {
      setViewingSystem(null);
    }
    setPendingDeleteSystem(null);
    notify(`تم حذف باقة "${deletedName}" نهائياً.`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const componentsList = formData.componentsStr.split('\n').filter((c) => c.trim().length > 0);
    const priceInIls = convertToIls(Number(formData.price) || 0);

    if (editingSystem) {
      onUpdateSystem({
        ...editingSystem,
        name: formData.name.trim(),
        capacityKW: Number(formData.capacityKW),
        price: priceInIls,
        description: formData.description.trim(),
        components: componentsList,
        warrantyYears: Number(formData.warrantyYears),
        targetAudience: formData.targetAudience,
        isActive: formData.isActive,
      });
      notify(`تم حفظ تعديلات "${formData.name}".`);
    } else {
      const newSys: SolarSystemPackage = {
        id: `sys-${Date.now()}`,
        name: formData.name.trim(),
        capacityKW: Number(formData.capacityKW),
        price: priceInIls,
        description: formData.description.trim(),
        components: componentsList,
        warrantyYears: Number(formData.warrantyYears),
        targetAudience: formData.targetAudience,
        isActive: formData.isActive,
      };
      onAddSystem(newSys);
      notify(`تمت إضافة باقة "${newSys.name}".`);
    }
    setIsModalOpen(false);
  };

  const buildSystemShareText = (sys: SolarSystemPackage) =>
    [
      `*${settings.companyNameAr}* — باقة ${sys.name} (${sys.capacityKW} kW)`,
      `الفئة: ${sys.targetAudience} | الضمان: ${sys.warrantyYears} سنة`,
      `المكونات:`,
      ...sys.components.map((c) => `• ${c}`),
      `السعر المعتمد: ${formatMoney(sys.price)}`,
    ].join('\n');

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Sun className="w-6 h-6 text-amber-400" />
            الأنظمة الجاهزة والأسعار المعتمدة ({systems.length})
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            عرض وتعديل ونسخ وتفعيل أو إخفاء باقات الأنظمة الشمسية بضغطة زر — المفعّل حالياً: {activeCount} • المخفي: {hiddenCount}
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          إضافة باقة نظام جديد
        </button>
      </div>

      {/* Search & Filters */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="بحث باسم الباقة، المكونات، أو الوصف..."
            className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
          />
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { id: 'all', label: `الكل (${systems.length})` },
            { id: 'سكني', label: 'سكني' },
            { id: 'تجاري', label: 'تجاري' },
            { id: 'زراعي', label: 'زراعي' },
            { id: 'active', label: `مفعّلة (${activeCount})` },
            { id: 'hidden', label: `مخفية (${hiddenCount})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id as typeof filterMode)}
              className={`px-3 py-1.5 rounded-xl font-bold border transition ${
                filterMode === f.id
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {shareToast && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{shareToast}</span>
        </div>
      )}

      {/* Systems Grid */}
      {filteredSystems.length === 0 ? (
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400">
          لا توجد أنظمة جاهزة مطابقة للبحث أو التصفية الحالية.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredSystems.map((sys) => {
            const isSysActive = sys.isActive !== false;
            return (
              <div
                key={sys.id}
                className={`bg-slate-900/90 rounded-2xl border p-5 shadow-xl flex flex-col justify-between transition relative overflow-hidden ${
                  isSysActive
                    ? 'border-slate-800 hover:border-amber-500/40'
                    : 'border-slate-800/60 opacity-70'
                }`}
              >
                <div className="absolute top-0 left-0 w-32 h-32 bg-amber-500/5 rounded-full blur-2xl pointer-events-none" />

                <div className="space-y-3.5 z-10">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 font-bold">
                          {sys.capacityKW} kW ({sys.targetAudience})
                        </span>
                        <span
                          className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${
                            isSysActive
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          {isSysActive ? 'مفعّل' : 'مخفي'}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-white mt-2">{sys.name}</h3>
                    </div>

                    <div className="text-left shrink-0">
                      <span className="text-[10px] text-slate-400 block">السعر المعتمد</span>
                      <span className="text-lg font-black font-mono text-amber-400">{formatMoney(sys.price)}</span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">{sys.description}</p>

                  {/* Components */}
                  <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-amber-400">مكونات النظام الأساسية:</span>
                      <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" /> ضمان {sys.warrantyYears} سنة
                      </span>
                    </div>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-300">
                      {sys.components.map((comp, idx) => (
                        <li key={idx} className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                          <span className="truncate">{comp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Required Quick Actions Bar: عرض · تعديل · نسخ · تفعيل/إخفاء · حذف + مشاركة */}
                <div className="mt-5 pt-3.5 border-t border-slate-800 space-y-2 z-10">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setViewingSystem(sys)}
                      className="py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold flex items-center justify-center gap-1 transition"
                    >
                      <Eye className="w-3.5 h-3.5" /> عرض
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(sys)}
                      className="py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold flex items-center justify-center gap-1 transition"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateSystem(sys)}
                      className="py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-teal-300 font-bold flex items-center justify-center gap-1 transition"
                    >
                      <Copy className="w-3.5 h-3.5" /> نسخ
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(sys)}
                      className={`py-2 px-2 rounded-xl font-bold border flex items-center justify-center gap-1 transition ${
                        isSysActive
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                          : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {isSysActive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{isSysActive ? 'إخفاء' : 'تفعيل'}</span>
                    </button>
                    {onDeleteSystem && (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteSystem(sys)}
                        className="col-span-2 sm:col-span-1 py-2 px-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 font-bold flex items-center justify-center gap-1 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> حذف
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={buildWhatsAppUrl('', buildSystemShareText(sys))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-1.5 rounded-xl bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-600/30 text-[11px] font-bold transition flex items-center justify-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5" /> إرسال عبر واتساب
                    </a>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="flex-1 py-1.5 rounded-xl bg-slate-800/80 text-slate-200 hover:bg-slate-700 text-[11px] font-bold transition flex items-center justify-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5 text-amber-400" /> طباعة / PDF
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* View Details Modal */}
      {viewingSystem && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-amber-500/35 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 font-bold">
                    {viewingSystem.capacityKW} kW · {viewingSystem.targetAudience}
                  </span>
                  <span className="text-emerald-400 font-bold">
                    {viewingSystem.isActive !== false ? 'مفعّل' : 'مخفي'}
                  </span>
                </div>
                <h3 className="text-lg font-black text-white mt-1.5">{viewingSystem.name}</h3>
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

            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="text-xs font-bold text-amber-400">قائمة المكونات المعتمدة:</div>
              <ul className="space-y-1.5 text-xs text-slate-200">
                {viewingSystem.components.map((c, idx) => (
                  <li key={idx} className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
              <div>
                <span className="text-slate-400 block">السعر المعتمد</span>
                <span className="text-lg font-black font-mono text-amber-400">
                  {formatMoney(viewingSystem.price)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">فترة الضمان</span>
                <span className="text-base font-bold text-emerald-400">{viewingSystem.warrantyYears} سنة</span>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => {
                  const s = viewingSystem;
                  setViewingSystem(null);
                  handleOpenEdit(s);
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-black hover:bg-amber-400"
              >
                تعديل النظام
              </button>
              <button
                type="button"
                onClick={() => {
                  const s = viewingSystem;
                  setViewingSystem(null);
                  handleDuplicateSystem(s);
                }}
                className="px-4 py-2 rounded-xl bg-teal-600/20 text-teal-300 border border-teal-500/30 font-bold hover:bg-teal-600/30"
              >
                نسخ كباقة جديدة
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

      {/* Safe Delete Confirmation Modal */}
      {pendingDeleteSystem && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-400 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-white">هل أنت متأكد من حذف النظام الجاهز؟</h3>
                <p className="text-xs text-slate-300">
                  الباقة: <strong className="text-amber-400">{pendingDeleteSystem.name}</strong>
                </p>
                <p className="text-xs text-rose-300 font-medium">لن يمكن التراجع عن العملية.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setPendingDeleteSystem(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black"
              >
                حذف النظام
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit System Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">
                {editingSystem ? 'تعديل باقة النظام الشمسي' : 'إضافة باقة نظام جديدة'}
              </h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم النظام / الباقة</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="مثال: منظومة الروافد السكنية 10kW"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">القدرة (kW)</label>
                  <input
                    type="number"
                    required
                    value={formData.capacityKW}
                    onChange={(e) => setFormData({ ...formData, capacityKW: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">السعر ({currencySymbol})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                  {settings.showPriceWarnings && formData.price <= 0 && (
                    <p className="text-[10px] text-amber-400 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> تنبيه: السعر غير موجب
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">التصنيف</label>
                  <select
                    value={formData.targetAudience}
                    onChange={(e) => setFormData({ ...formData, targetAudience: e.target.value as 'سكني' | 'تجاري' | 'زراعي' })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="سكني">سكني</option>
                    <option value="تجاري">تجاري</option>
                    <option value="زراعي">زراعي</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الضمان (سنة)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={formData.warrantyYears}
                    onChange={(e) => setFormData({ ...formData, warrantyYears: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">وصف النظام</label>
                <textarea
                  rows={2}
                  required
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="وصف مختصر لمميزات الباقة..."
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">مكونات النظام (كل مكون في سطر)</label>
                <textarea
                  rows={3}
                  required
                  value={formData.componentsStr}
                  onChange={(e) => setFormData({ ...formData, componentsStr: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-[11px]"
                  placeholder="14 لوح Jinko 720W&#10;عاكس Deye 12kW"
                />
              </div>

              <label className="flex items-center gap-2 text-slate-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  className="rounded border-slate-600 bg-slate-950 text-amber-500"
                />
                <span>تفعيل الباقة وإظهارها في الكتالوج والواجهة الخارجية</span>
              </label>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
                >
                  حفظ الباقة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

