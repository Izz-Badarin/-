import React, { useState, useEffect, useRef } from 'react';
import {
  Plus,
  X,
  TrendingUp,
  ReceiptText,
  FolderKanban,
  BookOpen,
  Zap,
  CheckCircle2,
  ArrowLeft,
  Wallet,
  AlertTriangle,
} from 'lucide-react';
import {
  Client,
  DailySale,
  ExpenseRecord,
  FundAccountType,
  Invoice,
  JournalEntry,
  Partner,
  PartnerMovement,
  PartnerMovementType,
  Product,
  Project,
} from '../types';
import { ActiveTab } from './Sidebar';
import { useAppSettings } from '../contexts/SettingsContext';
import { getNextInvoiceNumber } from '../utils/invoiceNumber';

type QuickActionType = 'sale' | 'expense' | 'project' | 'journal' | 'partner_movement' | null;

interface QuickActionsMenuProps {
  products: Product[];
  clients: Client[];
  partners?: Partner[];
  dailySales?: DailySale[];
  invoices?: Invoice[];
  onAddDailySale: (sale: DailySale) => void;
  onAddExpense: (exp: ExpenseRecord) => void;
  onAddProject: (proj: Project) => void;
  onAddJournalEntry: (entry: JournalEntry) => void;
  onAddPartnerMovement?: (movement: PartnerMovement) => void;
  onNavigateTab: (tab: ActiveTab) => void;
}

const JOURNAL_ACCOUNTS = [
  'الصندوق الرئيسي (1110)',
  'الحساب البنكي (بنك فلسطين) (1120)',
  'حساب العملاء (الذمم المدينة) (1210)',
  'مخزون الألواح والبطاريات (1310)',
  'حساب الموردين (الذمم الدائنة) (2110)',
  'ضريبة القيمة المضافة المستحقة (VAT) (2210)',
  'إيرادات عقود التركيب والبيع (4110)',
  'تكلفة المواد البضاعة المباعة (5110)',
];

export const QuickActionsMenu: React.FC<QuickActionsMenuProps> = ({
  products,
  clients,
  partners = [],
  dailySales = [],
  invoices = [],
  onAddDailySale,
  onAddExpense,
  onAddProject,
  onAddJournalEntry,
  onAddPartnerMovement,
  onNavigateTab,
}) => {
  const { settings, currencySymbol, formatMoney, convertFromIls, convertToIls } = useAppSettings();
  const [isOpen, setIsOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<QuickActionType>(null);
  const [toast, setToast] = useState<{ message: string; tab: ActiveTab; tabLabel: string } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const today = () => new Date().toISOString().split('T')[0];

  // Quick Sale Form
  const [saleForm, setSaleForm] = useState({
    clientName: '',
    projectName: '',
    amountDisplay: convertFromIls(5000),
    paymentMethod: 'bank_transfer' as 'cash' | 'bank_transfer' | 'credit',
    salesRep: partners[0]?.name || 'م. مالك حريبات',
  });

  // Quick Expense Form
  const [expenseForm, setExpenseForm] = useState({
    date: today(),
    category: 'transport' as ExpenseRecord['category'],
    amountDisplay: convertFromIls(100),
    description: '',
    paidSource: 'cashbox' as 'cashbox' | 'bank' | 'partner',
    paidByPartnerId: partners[0]?.id || '',
    recordedBy: partners[1]?.name || 'م. عز الدين بدارين',
  });

  // Quick Project Form
  const [projectForm, setProjectForm] = useState({
    projectName: '',
    clientName: '',
    clientPhone: '',
    clientAddress: '',
    totalContractValueDisplay: convertFromIls(10000),
    assignedEngineer: partners[0]?.name || 'م. مالك حريبات',
    notes: '',
  });

  // Quick Journal Entry Form
  const [journalForm, setJournalForm] = useState({
    date: today(),
    description: '',
    debitAccount: JOURNAL_ACCOUNTS[0],
    creditAccount: JOURNAL_ACCOUNTS[4],
    amountDisplay: convertFromIls(1000),
  });

  // Quick Partner Movement Form
  const [partnerMovForm, setPartnerMovForm] = useState({
    date: today(),
    partnerId: partners[0]?.id || '',
    type: 'withdrawal' as PartnerMovementType,
    fundAccount: 'cashbox' as FundAccountType,
    amountDisplay: convertFromIls(500),
    description: '',
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeModal) {
          setActiveModal(null);
        } else if (isOpen) {
          setIsOpen(false);
        }
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (isOpen && containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, activeModal]);

  const showToast = (message: string, tab: ActiveTab, tabLabel: string) => {
    setToast({ message, tab, tabLabel });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5500);
  };

  const openActionModal = (type: QuickActionType) => {
    setIsOpen(false);
    setActiveModal(type);
  };

  const handleSubmitSale = (e: React.FormEvent) => {
    e.preventDefault();
    const amountIls = convertToIls(Number(saleForm.amountDisplay));
    const vatDivisor = 1 + (settings.vatRate || 16) / 100;
    const subTotal = amountIls / vatDivisor;
    const tax = amountIls - subTotal;

    const sale: DailySale = {
      id: `sale-${Date.now()}`,
      date: today(),
      invoiceNumber: getNextInvoiceNumber(dailySales, invoices),
      clientName: saleForm.clientName,
      projectName: saleForm.projectName,
      amount: amountIls,
      tax: Number(tax.toFixed(2)),
      paymentMethod: saleForm.paymentMethod,
      status: saleForm.paymentMethod === 'credit' ? 'unpaid' : 'paid',
      salesRep: saleForm.salesRep,
    };

    onAddDailySale(sale);
    setActiveModal(null);
    setSaleForm({
      clientName: '',
      projectName: '',
      amountDisplay: convertFromIls(5000),
      paymentMethod: 'bank_transfer',
      salesRep: partners[0]?.name || 'م. مالك حريبات',
    });
    showToast(`تم تسجيل عملية البيع للعميل "${sale.clientName}" بنجاح.`, 'daily-sales', 'دفتر المبيعات');
  };

  const handleSubmitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const matchedPartner =
      expenseForm.paidSource === 'partner'
        ? partners.find((p) => p.id === expenseForm.paidByPartnerId)
        : undefined;

    const exp: ExpenseRecord = {
      id: `exp-${Date.now()}`,
      date: expenseForm.date || today(),
      category: expenseForm.category,
      amount: convertToIls(Number(expenseForm.amountDisplay)),
      description: expenseForm.description,
      paymentMethod: expenseForm.paidSource === 'bank' ? 'bank_transfer' : 'cash',
      paidSource: expenseForm.paidSource,
      paidByPartnerId: matchedPartner?.id,
      paidByPartnerName: matchedPartner?.name,
      recordedBy: expenseForm.recordedBy,
    };

    onAddExpense(exp);
    setActiveModal(null);
    setExpenseForm({
      date: today(),
      category: 'transport',
      amountDisplay: convertFromIls(100),
      description: '',
      paidSource: 'cashbox',
      paidByPartnerId: partners[0]?.id || '',
      recordedBy: partners[1]?.name || 'م. عز الدين بدارين',
    });
    showToast(`تم تسجيل المصروف بقيمة ${formatMoney(exp.amount)} بنجاح.`, 'expenses', 'المصاريف اليومية');
  };

  const handleSubmitProject = (e: React.FormEvent) => {
    e.preventDefault();
    const contractValue = convertToIls(Number(projectForm.totalContractValueDisplay));
    const proj: Project = {
      id: `proj-${Date.now()}`,
      clientId: `cli-${Date.now()}`,
      clientName: projectForm.clientName,
      clientPhone: projectForm.clientPhone,
      clientAddress: projectForm.clientAddress,
      projectName: projectForm.projectName,
      status: 'survey',
      totalContractValue: contractValue,
      startDate: today(),
      assignedEngineer: projectForm.assignedEngineer,
      materials: [],
      milestones: [
        {
          id: `m-${Date.now()}`,
          title: 'دفعة مقدمة',
          amount: Math.round(contractValue * 0.5),
          dueDate: today(),
          status: 'pending',
        },
      ],
      sitePhotos: [],
      notes: projectForm.notes,
    };

    onAddProject(proj);
    setActiveModal(null);
    setProjectForm({
      projectName: '',
      clientName: '',
      clientPhone: '',
      clientAddress: '',
      totalContractValueDisplay: convertFromIls(10000),
      assignedEngineer: partners[0]?.name || 'م. مالك حريبات',
      notes: '',
    });
    showToast(`تم إنشاء مشروع "${proj.projectName}" بنجاح.`, 'projects', 'المشاريع');
  };

  const handleSubmitJournal = (e: React.FormEvent) => {
    e.preventDefault();
    const entry: JournalEntry = {
      id: `je-${Date.now()}`,
      date: journalForm.date || today(),
      description: journalForm.description,
      debitAccount: journalForm.debitAccount,
      creditAccount: journalForm.creditAccount,
      amount: convertToIls(Number(journalForm.amountDisplay)),
    };

    onAddJournalEntry(entry);
    setActiveModal(null);
    setJournalForm({
      date: today(),
      description: '',
      debitAccount: JOURNAL_ACCOUNTS[0],
      creditAccount: JOURNAL_ACCOUNTS[4],
      amountDisplay: convertFromIls(1000),
    });
    showToast(`تم تسجيل القيد المحاسبي بقيمة ${formatMoney(entry.amount)} بنجاح.`, 'financials', 'الحسابات العامة');
  };

  const handleSubmitPartnerMov = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddPartnerMovement) return;
    const p = partners.find((x) => x.id === partnerMovForm.partnerId) || partners[0];
    if (!p) return;

    const mov: PartnerMovement = {
      id: `pm-qa-${Date.now()}`,
      date: partnerMovForm.date || today(),
      partnerId: p.id,
      partnerName: p.name,
      type: partnerMovForm.type,
      fundAccount: partnerMovForm.type === 'expense_paid_by_partner' ? 'partner_pocket' : partnerMovForm.fundAccount,
      amount: convertToIls(Number(partnerMovForm.amountDisplay)),
      description: partnerMovForm.description,
      recordedBy: p.name,
    };
    onAddPartnerMovement(mov);
    setActiveModal(null);
    setPartnerMovForm({
      date: today(),
      partnerId: partners[0]?.id || '',
      type: 'withdrawal',
      fundAccount: 'cashbox',
      amountDisplay: convertFromIls(500),
      description: '',
    });
    showToast(`تم توثيق حركة الشريك (${p.name}) بقيمة ${formatMoney(mov.amount)}.`, 'partners', 'الشركاء');
  };

  const quickItems = [
    {
      id: 'sale' as const,
      label: 'إضافة عملية بيع',
      subLabel: 'تسجيل فاتورة بيع سريعة',
      icon: TrendingUp,
      accentClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    },
    {
      id: 'expense' as const,
      label: 'تسجيل مصروف يومي',
      subLabel: 'تحديد مين دفع: صندوق / بنك / شريك',
      icon: ReceiptText,
      accentClass: 'bg-red-500/15 text-red-400 border-red-500/30',
    },
    ...(onAddPartnerMovement && partners.length > 0
      ? [
          {
            id: 'partner_movement' as const,
            label: 'تسجيل سحب / إيداع شريك',
            subLabel: 'توثيق مين سحب أو أودع رأس مال',
            icon: Wallet,
            accentClass: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
          },
        ]
      : []),
    {
      id: 'project' as const,
      label: 'إنشاء مشروع جديد',
      subLabel: 'فتح ملف تركيب ومعاينة',
      icon: FolderKanban,
      accentClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    },
    {
      id: 'journal' as const,
      label: 'تسجيل قيد يومية',
      subLabel: 'قيد مزدوج في دفتر الأستاذ',
      icon: BookOpen,
      accentClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    },
  ];

  return (
    <>
      <datalist id="quick-actions-clients">
        {clients.map((c) => (
          <option key={c.id} value={c.name} />
        ))}
      </datalist>

      {toast && (
        <div className="fixed bottom-6 left-6 z-40 max-w-sm bg-slate-900 border border-emerald-500/40 rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-3 no-print">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-white leading-snug">{toast.message}</p>
            <button
              onClick={() => {
                onNavigateTab(toast.tab);
                setToast(null);
              }}
              className="mt-1 text-[11px] font-bold text-amber-400 hover:underline inline-flex items-center gap-1"
            >
              الانتقال إلى {toast.tabLabel}
              <ArrowLeft className="w-3 h-3" />
            </button>
          </div>
          <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white p-1" aria-label="إغلاق الإشعار">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bottom-Right Floating Quick Actions Menu */}
      <div ref={containerRef} className="fixed bottom-[70px] md:bottom-6 end-3 sm:end-6 z-40 flex flex-col items-start gap-3 no-print">
        {isOpen && (
          <div
            role="menu"
            aria-label="قائمة الإجراءات السريعة"
            className="w-72 bg-slate-900 border border-amber-500/30 rounded-2xl shadow-2xl p-2.5 space-y-1.5 backdrop-blur-md"
          >
            <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-slate-800">
              <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" />
                إجراءات سريعة
              </span>
              <span className="text-[10px] text-slate-400">العملة: {currencySymbol}</span>
            </div>

            {quickItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  role="menuitem"
                  onClick={() => openActionModal(item.id)}
                  className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-slate-950/60 hover:bg-slate-800 border border-slate-800/80 hover:border-amber-500/40 text-right transition group"
                >
                  <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${item.accentClass}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-white group-hover:text-amber-400 transition">
                      {item.label}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{item.subLabel}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-label="إجراءات سريعة"
          className="h-13 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs shadow-2xl shadow-amber-500/30 border border-amber-400/50 flex items-center gap-2 transition-transform active:scale-95"
        >
          <span
            className={`w-6 h-6 rounded-lg bg-slate-950/15 flex items-center justify-center transition-transform duration-200 ${
              isOpen ? 'rotate-45' : 'rotate-0'
            }`}
          >
            <Plus className="w-4 h-4" />
          </span>
          <span>إجراءات سريعة</span>
        </button>
      </div>

      {/* Quick Add Sale Modal */}
      {activeModal === 'sale' && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-emerald-400" />
                إضافة عملية بيع سريعة
              </h3>
              <button onClick={() => setActiveModal(null)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitSale} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم الزبون</label>
                <input
                  type="text"
                  required
                  list="quick-actions-clients"
                  value={saleForm.clientName}
                  onChange={(e) => setSaleForm({ ...saleForm, clientName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="اسم الزبون أو الشركة"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم المشروع / الخدمة</label>
                <input
                  type="text"
                  required
                  value={saleForm.projectName}
                  onChange={(e) => setSaleForm({ ...saleForm, projectName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="مثال: منظومة طاقة منزلية 10kW"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المبلغ الإجمالي ({currencySymbol})</label>
                  <input
                    type="number"
                    required
                    step="any"
                    value={saleForm.amountDisplay}
                    onChange={(e) => setSaleForm({ ...saleForm, amountDisplay: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">طريقة التحصيل</label>
                  <select
                    value={saleForm.paymentMethod}
                    onChange={(e) =>
                      setSaleForm({ ...saleForm, paymentMethod: e.target.value as 'cash' | 'bank_transfer' | 'credit' })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="bank_transfer">تحويل بنكي</option>
                    <option value="cash">نقداً (الصندوق)</option>
                    <option value="credit">آجل (ذمم مدينة)</option>
                  </select>
                </div>
              </div>

              {settings.showPriceWarnings && saleForm.amountDisplay <= 0 && (
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center gap-1.5 text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>تنبيه: مبلغ البيع صفر أو سالب.</span>
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-medium mb-1">مسؤول المبيعات</label>
                <input
                  type="text"
                  required
                  value={saleForm.salesRep}
                  onChange={(e) => setSaleForm({ ...saleForm, salesRep: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">
                  إلغاء
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400">
                  حفظ عملية البيع
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Expense Modal (with Who Paid selector) */}
      {activeModal === 'expense' && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ReceiptText className="w-5 h-5 text-red-400" />
                تسجيل مصروف يومي سريع
              </h3>
              <button onClick={() => setActiveModal(null)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitExpense} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">التاريخ</label>
                  <input
                    type="date"
                    required
                    value={expenseForm.date}
                    onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">التصنيف</label>
                  <select
                    value={expenseForm.category}
                    onChange={(e) =>
                      setExpenseForm({ ...expenseForm, category: e.target.value as ExpenseRecord['category'] })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="transport">نقل وشحن</option>
                    <option value="tools">أدوات ومعدات تركيب</option>
                    <option value="fuel">وقود وسيارات</option>
                    <option value="salaries">أجور وروزنامة عمال</option>
                    <option value="office">مصاريف مكتبية وضيافة</option>
                    <option value="maintenance">صيانة</option>
                    <option value="other">أخرى</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المبلغ ({currencySymbol})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={expenseForm.amountDisplay}
                    onChange={(e) => setExpenseForm({ ...expenseForm, amountDisplay: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الجهة الدافعة (مين دفع؟)</label>
                  <select
                    value={expenseForm.paidSource}
                    onChange={(e) =>
                      setExpenseForm({ ...expenseForm, paidSource: e.target.value as 'cashbox' | 'bank' | 'partner' })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="cashbox">الصندوق الرئيسي</option>
                    <option value="bank">الحساب البنكي</option>
                    {partners.length > 0 && <option value="partner">شريك من ماله الشخصي</option>}
                  </select>
                </div>
              </div>

              {expenseForm.paidSource === 'partner' && partners.length > 0 && (
                <div>
                  <label className="block text-sky-300 font-bold mb-1">اختر الشريك الدافع:</label>
                  <select
                    value={expenseForm.paidByPartnerId}
                    onChange={(e) => setExpenseForm({ ...expenseForm, paidByPartnerId: e.target.value })}
                    className="w-full bg-slate-950 border border-sky-500/40 rounded-xl px-3 py-2 text-white"
                  >
                    {partners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-medium mb-1">وصف المصروف والبيان</label>
                <input
                  type="text"
                  required
                  value={expenseForm.description}
                  onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="مثال: شراء قواعد تثبيت أو وقود نقل"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">
                  إلغاء
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400">
                  حفظ المصروف
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Partner Movement Modal */}
      {activeModal === 'partner_movement' && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Wallet className="w-5 h-5 text-purple-400" />
                تسجيل سحب أو إيداع شريك سريع
              </h3>
              <button onClick={() => setActiveModal(null)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitPartnerMov} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الشريك</label>
                  <select
                    value={partnerMovForm.partnerId}
                    onChange={(e) => setPartnerMovForm({ ...partnerMovForm, partnerId: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    {partners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">التاريخ</label>
                  <input
                    type="date"
                    required
                    value={partnerMovForm.date}
                    onChange={(e) => setPartnerMovForm({ ...partnerMovForm, date: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">نوع الحركة</label>
                  <select
                    value={partnerMovForm.type}
                    onChange={(e) => setPartnerMovForm({ ...partnerMovForm, type: e.target.value as PartnerMovementType })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="withdrawal">سحب نقدي شخصي</option>
                    <option value="profit_payout">سحب من الأرباح</option>
                    <option value="capital_deposit">إيداع رأس مال</option>
                    <option value="expense_paid_by_partner">دفع مصروف من ماله</option>
                    <option value="reimbursement">استرداد مصروف دفعه</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المبلغ ({currencySymbol})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={partnerMovForm.amountDisplay}
                    onChange={(e) => setPartnerMovForm({ ...partnerMovForm, amountDisplay: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">البيان</label>
                <input
                  type="text"
                  required
                  value={partnerMovForm.description}
                  onChange={(e) => setPartnerMovForm({ ...partnerMovForm, description: e.target.value })}
                  placeholder="سبب السحب أو الإيداع"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">
                  إلغاء
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400">
                  حفظ الحركة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Create Project Modal */}
      {activeModal === 'project' && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto no-print">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-lg w-full shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <FolderKanban className="w-5 h-5 text-amber-400" />
                إنشاء مشروع جديد
              </h3>
              <button onClick={() => setActiveModal(null)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitProject} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم المشروع</label>
                <input
                  type="text"
                  required
                  value={projectForm.projectName}
                  onChange={(e) => setProjectForm({ ...projectForm, projectName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="مثلاً: منظومة هجينة 15kW - الخليل"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">اسم العميل</label>
                  <input
                    type="text"
                    required
                    list="quick-actions-clients"
                    value={projectForm.clientName}
                    onChange={(e) => {
                      const name = e.target.value;
                      const matched = clients.find((c) => c.name === name);
                      setProjectForm({
                        ...projectForm,
                        clientName: name,
                        clientPhone: matched?.phone || projectForm.clientPhone,
                        clientAddress: matched?.address || projectForm.clientAddress,
                      });
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    placeholder="اسم العميل"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">رقم الهاتف</label>
                  <input
                    type="text"
                    required
                    value={projectForm.clientPhone}
                    onChange={(e) => setProjectForm({ ...projectForm, clientPhone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    placeholder="059xxxxxxx"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">عنوان الموقع والمدينة</label>
                <input
                  type="text"
                  required
                  value={projectForm.clientAddress}
                  onChange={(e) => setProjectForm({ ...projectForm, clientAddress: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="الخليل - ..."
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">قيمة العقد ({currencySymbol})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={projectForm.totalContractValueDisplay}
                    onChange={(e) => setProjectForm({ ...projectForm, totalContractValueDisplay: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المهندس المسؤول</label>
                  <input
                    type="text"
                    required
                    value={projectForm.assignedEngineer}
                    onChange={(e) => setProjectForm({ ...projectForm, assignedEngineer: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">ملاحظات</label>
                <textarea
                  rows={2}
                  value={projectForm.notes}
                  onChange={(e) => setProjectForm({ ...projectForm, notes: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="مواصفات أو تفاصيل إضافية..."
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">
                  إلغاء
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400">
                  حفظ وإنشاء المشروع
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Journal Entry Modal */}
      {activeModal === 'journal' && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-sky-400" />
                تسجيل قيد يومية سريع
              </h3>
              <button onClick={() => setActiveModal(null)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitJournal} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">التاريخ</label>
                  <input
                    type="date"
                    required
                    value={journalForm.date}
                    onChange={(e) => setJournalForm({ ...journalForm, date: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المبلغ ({currencySymbol})</label>
                  <input
                    type="number"
                    required
                    step="any"
                    value={journalForm.amountDisplay}
                    onChange={(e) => setJournalForm({ ...journalForm, amountDisplay: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">وصف القيد (البيان)</label>
                <input
                  type="text"
                  required
                  value={journalForm.description}
                  onChange={(e) => setJournalForm({ ...journalForm, description: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="مثلاً: سداد دفعة مورد أو تسوية حساب"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">الحساب المدين (Debit)</label>
                <select
                  value={journalForm.debitAccount}
                  onChange={(e) => setJournalForm({ ...journalForm, debitAccount: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  {JOURNAL_ACCOUNTS.map((acc) => (
                    <option key={acc} value={acc}>
                      {acc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">الحساب الدائن (Credit)</label>
                <select
                  value={journalForm.creditAccount}
                  onChange={(e) => setJournalForm({ ...journalForm, creditAccount: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  {JOURNAL_ACCOUNTS.map((acc) => (
                    <option key={acc} value={acc}>
                      {acc}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">
                  إلغاء
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400">
                  حفظ القيد المحاسبي
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
