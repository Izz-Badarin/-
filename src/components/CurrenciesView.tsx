import React, { useState } from 'react';
import { Currency } from '../types';
import { Coins, Plus, Edit3, CheckCircle2 } from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';

interface CurrenciesViewProps {
  currencies: Currency[];
  onUpdateCurrency: (currency: Currency) => void;
  onAddCurrency: (currency: Currency) => void;
}

export const CurrenciesView: React.FC<CurrenciesViewProps> = ({ currencies, onUpdateCurrency, onAddCurrency }) => {
  const { settings, updateSettings, currencySymbol } = useAppSettings();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCurrency, setEditingCurrency] = useState<Currency | null>(null);

  const [formData, setFormData] = useState({
    code: '',
    name: '',
    symbol: '',
    rateToUSD: 1.0
  });

  const handleOpenAdd = () => {
    setEditingCurrency(null);
    setFormData({ code: '', name: '', symbol: '', rateToUSD: 1.0 });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (cur: Currency) => {
    setEditingCurrency(cur);
    setFormData({
      code: cur.code,
      name: cur.name,
      symbol: cur.symbol,
      rateToUSD: cur.rateToUSD
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextRate = Number(formData.rateToUSD);
    if (editingCurrency) {
      onUpdateCurrency({
        ...editingCurrency,
        name: formData.name,
        symbol: formData.symbol,
        rateToUSD: nextRate
      });
      if (editingCurrency.code === 'ILS' && nextRate > 0) {
        updateSettings({ ilsPerUsd: nextRate });
      } else if (editingCurrency.code === 'JOD' && nextRate > 0) {
        const ilsRate = currencies.find((c) => c.code === 'ILS')?.rateToUSD || settings.ilsPerUsd || 3.65;
        updateSettings({ ilsPerJod: Number((ilsRate / nextRate).toFixed(2)) });
      }
    } else {
      const codeUpper = formData.code.toUpperCase();
      const newCur: Currency = {
        code: codeUpper,
        name: formData.name,
        symbol: formData.symbol,
        rateToUSD: nextRate
      };
      onAddCurrency(newCur);
    }
    setIsModalOpen(false);
  };

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Coins className="w-6 h-6 text-amber-400" />
            إدارة العملات وأسعار الصرف (Multi-Currency Support)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            العملة الرسمية المعتمدة حالياً في الإعدادات هي: <strong className="text-amber-400">{settings.officialCurrency} ({currencySymbol})</strong> — 1 USD = {settings.ilsPerUsd} ₪ • 1 JOD = {settings.ilsPerJod} ₪.
          </p>
        </div>
        <button
          onClick={handleOpenAdd}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          إضافة عملة جديدة
        </button>
      </div>

      {/* Currencies Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {currencies.map(cur => (
          <div key={cur.code} className="bg-slate-900/90 rounded-2xl border border-slate-800 p-5 shadow-lg flex flex-col justify-between hover:border-amber-500/40 transition">
            <div className="space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2.5 py-1 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-mono font-bold">
                      {cur.code}
                    </span>
                    {settings.officialCurrency === cur.code && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> العملة الرسمية
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold text-white text-base mt-2">{cur.name}</h3>
                </div>
                <button
                  onClick={() => handleOpenEdit(cur)}
                  className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 transition"
                  title="تعديل سعر الصرف"
                >
                  <Edit3 className="w-4 h-4 text-amber-400" />
                </button>
              </div>

              <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">الرمز:</span>
                <span className="font-bold text-white text-sm font-mono">{cur.symbol}</span>
              </div>

              <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">سعر الصرف (مقابل 1 USD):</span>
                <span className="font-bold font-mono text-amber-400 text-sm">{cur.rateToUSD}</span>
              </div>

              {(cur.code === 'ILS' || cur.code === 'USD' || cur.code === 'JOD') &&
                settings.officialCurrency !== cur.code && (
                  <button
                    type="button"
                    onClick={() => updateSettings({ officialCurrency: cur.code as 'ILS' | 'USD' | 'JOD' })}
                    className="w-full py-2 rounded-xl bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-amber-400 font-bold text-xs transition"
                  >
                    تعيين {cur.code} كعملة عرض رسمية
                  </button>
                )}
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Currency Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">
                {editingCurrency ? `تعديل سعر صرف ${editingCurrency.code}` : 'إضافة عملة جديدة'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              {!editingCurrency && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 font-medium mb-1">رمز العملة (Code)</label>
                    <input
                      type="text"
                      required
                      value={formData.code}
                      onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono uppercase"
                      placeholder="ILS"
                      maxLength={4}
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-medium mb-1">الرمز (Symbol)</label>
                    <input
                      type="text"
                      required
                      value={formData.symbol}
                      onChange={(e) => setFormData({ ...formData, symbol: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                      placeholder="₪"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم العملة</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="شيكل إسرائيلي جديد"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">سعر الصرف (مقابل الدولار 1 USD)</label>
                <input
                  type="number"
                  step="0.0001"
                  required
                  value={formData.rateToUSD}
                  onChange={(e) => setFormData({ ...formData, rateToUSD: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>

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
                  حفظ العملة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
