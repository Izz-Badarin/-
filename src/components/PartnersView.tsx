import React, { useMemo, useState } from 'react';
import {
  DailySale,
  ExpenseRecord,
  FundAccountType,
  Partner,
  PartnerMovement,
  PartnerMovementType,
  Supplier,
  TechnicianPayroll,
} from '../types';
import {
  Users,
  Plus,
  Edit3,
  DollarSign,
  PieChart,
  Phone,
  Trash2,
  ArrowDownCircle,
  ArrowUpCircle,
  ShieldCheck,
  AlertTriangle,
  Wallet,
  X,
  Filter,
} from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';

interface PartnersViewProps {
  partners: Partner[];
  partnerMovements?: PartnerMovement[];
  expenses?: ExpenseRecord[];
  dailySales?: DailySale[];
  payrolls?: TechnicianPayroll[];
  suppliers?: Supplier[];
  onAddPartner: (partner: Partner) => void;
  onUpdatePartner: (partner: Partner) => void;
  onDeletePartner?: (partnerId: string) => void;
  onAddPartnerMovement?: (movement: PartnerMovement) => void;
  onDeletePartnerMovement?: (movementId: string) => void;
  totalNetProfit: number;
}

const MOVEMENT_TYPE_META: Record<
  PartnerMovementType,
  { label: string; badgeClass: string; isOutflowFromCompany: boolean }
> = {
  capital_deposit: {
    label: 'إيداع رأس مال / تمويل',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    isOutflowFromCompany: false,
  },
  expense_paid_by_partner: {
    label: 'دفع مصروف شركة من ماله',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    isOutflowFromCompany: false,
  },
  withdrawal: {
    label: 'سحب نقدي شخصي',
    badgeClass: 'bg-red-500/15 text-red-400 border-red-500/30',
    isOutflowFromCompany: true,
  },
  profit_payout: {
    label: 'سحب من الأرباح',
    badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    isOutflowFromCompany: true,
  },
  reimbursement: {
    label: 'استرداد مصروف دفعه الشريك',
    badgeClass: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
    isOutflowFromCompany: true,
  },
};

const FUND_ACCOUNT_LABELS: Record<FundAccountType, string> = {
  cashbox: 'الصندوق الرئيسي',
  bank: 'الحساب البنكي',
  partner_pocket: 'الحساب الشخصي للشريك',
};

export const PartnersView: React.FC<PartnersViewProps> = ({
  partners,
  partnerMovements = [],
  expenses = [],
  dailySales = [],
  payrolls = [],
  suppliers = [],
  onAddPartner,
  onUpdatePartner,
  onDeletePartner,
  onAddPartnerMovement,
  onDeletePartnerMovement,
  totalNetProfit,
}) => {
  const { settings, currencySymbol, formatMoney, convertFromIls, convertToIls } = useAppSettings();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<Partner | null>(null);
  const [confirmDeletePartnerId, setConfirmDeletePartnerId] = useState<string | null>(null);
  const [confirmZeroCapital, setConfirmZeroCapital] = useState(false);

  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false);
  const [filterPartnerId, setFilterPartnerId] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');

  const [formData, setFormData] = useState({
    name: '',
    role: 'شريك وإدارة',
    sharePercentage: 50,
    investedCapitalDisplay: 0,
    phone: '',
    notes: '',
    unifyRoleAndEqualShares: true,
  });

  const [movForm, setMovForm] = useState<{
    date: string;
    partnerId: string;
    type: PartnerMovementType;
    fundAccount: FundAccountType;
    amountDisplay: number;
    description: string;
    recordedBy: string;
  }>({
    date: new Date().toISOString().split('T')[0],
    partnerId: partners[0]?.id || '',
    type: 'withdrawal',
    fundAccount: 'cashbox',
    amountDisplay: 500,
    description: '',
    recordedBy: 'إدارة الحسابات',
  });

  const totalCapital = partners.reduce((sum, p) => sum + p.investedCapital, 0);
  const totalShares = partners.reduce((sum, p) => sum + p.sharePercentage, 0);

  // Treasury & Capital Safety breakdown
  const treasuryStats = useMemo(() => {
    const collectedSales = dailySales
      .filter((s) => s.status !== 'unpaid' && s.status !== 'canceled')
      .reduce((sum, s) => sum + s.amount, 0);
    const partnerCapitalDeposits = partnerMovements
      .filter((m) => m.type === 'capital_deposit')
      .reduce((sum, m) => sum + m.amount, 0);
    const companyPaidExpenses = expenses
      .filter((e) => e.paidSource !== 'partner')
      .reduce((sum, e) => sum + e.amount, 0);
    const partnerPaidExpenses = expenses
      .filter((e) => e.paidSource === 'partner')
      .reduce((sum, e) => sum + e.amount, 0);
    const paidPayrolls = payrolls
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.amount, 0);
    const cashboxOrBankWithdrawals = partnerMovements
      .filter((m) => m.type === 'withdrawal' || m.type === 'profit_payout' || m.type === 'reimbursement')
      .reduce((sum, m) => sum + m.amount, 0);
    const supplierCashOrBankOutflows = suppliers.reduce(
      (sum, sup) =>
        sum +
        (sup.transactions || [])
          .filter(
            (tx) =>
              (tx.paymentMethod === 'cash' || tx.paymentMethod === 'bank_transfer') &&
              (tx.type === 'payment' || tx.type === 'purchase')
          )
          .reduce((a, b) => a + b.amount, 0),
      0
    );

    const netCashSafeBalance =
      totalCapital +
      collectedSales +
      partnerCapitalDeposits -
      companyPaidExpenses -
      paidPayrolls -
      cashboxOrBankWithdrawals -
      supplierCashOrBankOutflows;

    const totalOutOfPocketAllPartners = partnerMovements
      .filter((m) => m.type === 'expense_paid_by_partner')
      .reduce((sum, m) => sum + m.amount, 0);
    const totalReimbursedAllPartners = partnerMovements
      .filter((m) => m.type === 'reimbursement')
      .reduce((sum, m) => sum + m.amount, 0);
    const unreimbursedOwedToPartners = totalOutOfPocketAllPartners - totalReimbursedAllPartners;

    return {
      collectedSales,
      companyPaidExpenses,
      partnerPaidExpenses,
      cashboxOrBankWithdrawals,
      supplierCashOrBankOutflows,
      netCashSafeBalance,
      unreimbursedOwedToPartners,
    };
  }, [dailySales, expenses, payrolls, partnerMovements, totalCapital, suppliers]);

  const filteredMovements = useMemo(() => {
    return partnerMovements.filter((m) => {
      const matchP = filterPartnerId === 'all' || m.partnerId === filterPartnerId;
      const matchT = filterType === 'all' || m.type === filterType;
      return matchP && matchT;
    });
  }, [partnerMovements, filterPartnerId, filterType]);

  const computeEqualShare = (count: number, index: number): number => {
    if (count <= 0) return 50;
    const base = Math.floor((100 / count) * 100) / 100;
    if (index === count - 1) {
      return Number((100 - base * (count - 1)).toFixed(2));
    }
    return base;
  };

  const handleEqualizeAllPartners = () => {
    if (partners.length === 0) return;
    const unifiedRole =
      partners.find((p) => p.role?.trim())?.role?.trim() || 'شريك وإدارة';
    partners.forEach((p, idx) => {
      const equalShare = computeEqualShare(partners.length, idx);
      if (p.role !== unifiedRole || p.sharePercentage !== equalShare) {
        onUpdatePartner({
          ...p,
          role: unifiedRole,
          sharePercentage: equalShare,
        });
      }
    });
  };

  const handleOpenAdd = () => {
    setEditingPartner(null);
    const sharedRole = partners[0]?.role?.trim() || 'شريك وإدارة';
    const equalNextShare = computeEqualShare(partners.length + 1, partners.length);
    setFormData({
      name: '',
      role: sharedRole,
      sharePercentage: equalNextShare,
      investedCapitalDisplay: 0,
      phone: '',
      notes: 'شريك وإدارة — الروافد لحلول الطاقة البديلة (الخليل)',
      unifyRoleAndEqualShares: true,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (partner: Partner) => {
    setEditingPartner(partner);
    setFormData({
      name: partner.name,
      role: partner.role || 'شريك وإدارة',
      sharePercentage: partner.sharePercentage,
      investedCapitalDisplay: convertFromIls(partner.investedCapital),
      phone: partner.phone,
      notes: partner.notes,
      unifyRoleAndEqualShares: true,
    });
    setIsModalOpen(true);
  };

  const handleOpenMovement = (preselectedPartnerId?: string) => {
    setMovForm({
      date: new Date().toISOString().split('T')[0],
      partnerId: preselectedPartnerId || partners[0]?.id || '',
      type: 'withdrawal',
      fundAccount: 'cashbox',
      amountDisplay: convertFromIls(500),
      description: '',
      recordedBy: partners[0]?.name || 'إدارة الحسابات',
    });
    setIsMovementModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const capitalIls = convertToIls(Number(formData.investedCapitalDisplay));
    const cleanRole = formData.role.trim() || 'شريك وإدارة';
    if (editingPartner) {
      const targetShare = formData.unifyRoleAndEqualShares
        ? computeEqualShare(
            Math.max(1, partners.length),
            Math.max(
              0,
              partners.findIndex((p) => p.id === editingPartner.id)
            )
          )
        : Number(formData.sharePercentage);

      onUpdatePartner({
        ...editingPartner,
        name: formData.name,
        role: cleanRole,
        sharePercentage: targetShare,
        investedCapital: capitalIls,
        phone: formData.phone,
        notes: formData.notes,
      });

      if (formData.unifyRoleAndEqualShares && partners.length > 1) {
        partners.forEach((p, idx) => {
          if (p.id === editingPartner.id) return;
          const eqShare = computeEqualShare(partners.length, idx);
          if (p.role !== cleanRole || p.sharePercentage !== eqShare) {
            onUpdatePartner({
              ...p,
              role: cleanRole,
              sharePercentage: eqShare,
            });
          }
        });
      }
    } else {
      const newCount = partners.length + 1;
      const newShare = formData.unifyRoleAndEqualShares
        ? computeEqualShare(newCount, newCount - 1)
        : Number(formData.sharePercentage);
      const newPart: Partner = {
        id: `part-${Date.now()}`,
        name: formData.name,
        role: cleanRole,
        sharePercentage: newShare,
        investedCapital: capitalIls,
        phone: formData.phone,
        notes: formData.notes,
      };
      onAddPartner(newPart);
      if (formData.unifyRoleAndEqualShares && partners.length > 0) {
        partners.forEach((p, idx) => {
          const eqShare = computeEqualShare(newCount, idx);
          if (p.role !== cleanRole || p.sharePercentage !== eqShare) {
            onUpdatePartner({
              ...p,
              role: cleanRole,
              sharePercentage: eqShare,
            });
          }
        });
      }
    }
    setIsModalOpen(false);
  };

  const handleSubmitMovement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddPartnerMovement) return;
    const partnerObj = partners.find((p) => p.id === movForm.partnerId);
    if (!partnerObj) return;

    const movement: PartnerMovement = {
      id: `pm-${Date.now()}`,
      date: movForm.date,
      partnerId: partnerObj.id,
      partnerName: partnerObj.name,
      type: movForm.type,
      fundAccount: movForm.type === 'expense_paid_by_partner' ? 'partner_pocket' : movForm.fundAccount,
      amount: convertToIls(Number(movForm.amountDisplay)),
      description: movForm.description,
      recordedBy: movForm.recordedBy,
    };
    onAddPartnerMovement(movement);
    setIsMovementModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Users className="w-6 h-6 text-amber-400" />
            إدارة الشركاء وحسابات السحب والدفع ورأس المال
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            تعديل الشركاء وحصصهم، وتتبع كل مبلغ تم دفعه أو سحبه («مين دفع ومين سحب») للحفاظ على سلامة رأس المال وتوزيع الأرباح بدقة.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {totalCapital > 0 &&
            (confirmZeroCapital ? (
              <div className="flex items-center gap-1.5 bg-red-500/15 border border-red-500/40 rounded-xl px-3 py-1.5 text-xs">
                <span className="text-red-300 font-bold">تصفير رأس مال جميع الشركاء؟</span>
                <button
                  type="button"
                  onClick={() => {
                    partners.forEach((p) => {
                      if (p.investedCapital !== 0) {
                        onUpdatePartner({ ...p, investedCapital: 0 });
                      }
                    });
                    setConfirmZeroCapital(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-bold"
                >
                  تأكيد
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmZeroCapital(false)}
                  className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300"
                >
                  إلغاء
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmZeroCapital(true)}
                className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-red-400 border border-red-500/30 font-bold text-xs transition"
              >
                تصفير رأس المال
              </button>
            ))}
          {partners.length > 1 && (
            <button
              type="button"
              onClick={handleEqualizeAllPartners}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-emerald-500/35 font-bold text-xs transition flex items-center gap-1.5"
              title="توحيد المسمى الوظيفي وتوزيع الحصص بالتساوي بين جميع الشركاء"
            >
              <ShieldCheck className="w-4 h-4" />
              توحيد المسمى والحصص بالتساوي
            </button>
          )}
          {onAddPartnerMovement && (
            <button
              type="button"
              onClick={() => handleOpenMovement()}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 border border-amber-500/40 font-bold text-xs transition flex items-center gap-2"
            >
              <Wallet className="w-4 h-4" />
              حركة مالية (سحب / إيداع / تسوية)
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            إضافة شريك جديد
          </button>
        </div>
      </div>

      {/* Share warning */}
      {totalShares !== 100 && (
        <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            تنبيه الحصص: مجموع حصص الشركاء الحالية هو {totalShares}% (يفضل أن يساوي 100% لضبط توزيع الأرباح بدقة).
          </span>
        </div>
      )}

      {/* Summary & Capital Safety Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400">رأس المال الأساسي للشركاء</span>
            <h3 className="text-xl font-black text-white font-mono mt-1">{formatMoney(totalCapital)}</h3>
            <span className="text-[11px] text-slate-400">مجموع الحصص: {totalShares}%</span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <PieChart className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400">صافي أرباح الشركة القابلة للتوزيع</span>
            <h3
              className={`text-xl font-black font-mono mt-1 ${
                totalNetProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {formatMoney(totalNetProfit)}
            </h3>
            <span className="text-[11px] text-slate-400">بعد المصاريف والرواتب</span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400">السيولة الدفترية الآمنة (الصندوق والبنك)</span>
            <h3 className="text-xl font-black text-sky-400 font-mono mt-1">
              {formatMoney(treasuryStats.netCashSafeBalance)}
            </h3>
            <span className="text-[11px] text-slate-400">
              مسحوبات الشركاء: {formatMoney(treasuryStats.cashboxOrBankWithdrawals)}
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400">مصاريف دفعها الشركاء ولم تُسترد</span>
            <h3 className="text-xl font-black text-amber-400 font-mono mt-1">
              {formatMoney(treasuryStats.unreimbursedOwedToPartners)}
            </h3>
            <span className="text-[11px] text-slate-400">ذمة على الشركة لصالح الشركاء</span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
            <Wallet className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Partners Equity Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {partners.map((partner) => {
          const myMovs = partnerMovements.filter((m) => m.partnerId === partner.id);
          const deposits = myMovs
            .filter((m) => m.type === 'capital_deposit')
            .reduce((s, m) => s + m.amount, 0);
          const paidOutOfPocket = myMovs
            .filter((m) => m.type === 'expense_paid_by_partner')
            .reduce((s, m) => s + m.amount, 0);
          const withdrawals = myMovs
            .filter((m) => m.type === 'withdrawal' || m.type === 'profit_payout')
            .reduce((s, m) => s + m.amount, 0);
          const reimbursements = myMovs
            .filter((m) => m.type === 'reimbursement')
            .reduce((s, m) => s + m.amount, 0);

          const profitShare = Math.round((totalNetProfit * partner.sharePercentage) / 100);
          const netPartnerBalance =
            partner.investedCapital +
            deposits +
            paidOutOfPocket +
            profitShare -
            withdrawals -
            reimbursements;

          return (
            <div
              key={partner.id}
              className="bg-slate-900/90 rounded-2xl border border-slate-800 p-5 shadow-lg flex flex-col justify-between hover:border-amber-500/40 transition space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs px-2.5 py-1 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-bold">
                      حصة {partner.sharePercentage}%
                    </span>
                    {partner.role && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        {partner.role}
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold text-white text-lg mt-2">{partner.name}</h3>
                  <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-1">
                    <Phone className="w-3.5 h-3.5 text-amber-400" /> {partner.phone}
                  </p>
                  {partner.notes && <p className="text-[11px] text-slate-400 mt-1">{partner.notes}</p>}
                </div>

                <div className="flex items-center gap-1.5">
                  {onAddPartnerMovement && (
                    <button
                      type="button"
                      onClick={() => handleOpenMovement(partner.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30 hover:bg-amber-500/25 text-[11px] font-bold"
                    >
                      + سحب / دفع
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(partner)}
                    className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 transition"
                    title="تعديل بيانات الشريك"
                  >
                    <Edit3 className="w-4 h-4 text-amber-400" />
                  </button>
                  {onDeletePartner &&
                    partners.length > 1 &&
                    (confirmDeletePartnerId === partner.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          onDeletePartner(partner.id);
                          setConfirmDeletePartnerId(null);
                        }}
                        className="px-2 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-bold"
                      >
                        تأكيد
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePartnerId(partner.id)}
                        className="p-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 transition"
                        title="حذف الشريك"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ))}
                </div>
              </div>

              <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">رأس المال الأساسي:</span>
                  <span className="font-mono font-bold text-white">{formatMoney(partner.investedCapital)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">إيداعات إضافية:</span>
                  <span className="font-mono font-bold text-emerald-400">+{formatMoney(deposits)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">مصاريف دفعها الشريك من ماله:</span>
                  <span className="font-mono font-bold text-sky-400">+{formatMoney(paidOutOfPocket)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">حصته من صافي الأرباح:</span>
                  <span className="font-mono font-bold text-emerald-400">{formatMoney(profitShare)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">مسحوبات الشريك واسترداداته:</span>
                  <span className="font-mono font-bold text-red-400">
                    -{formatMoney(withdrawals + reimbursements)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-800">
                  <span className="text-amber-300 font-bold">صافي رصيد وحق الشريك الحالي:</span>
                  <span className="font-mono font-black text-sm text-amber-400">
                    {formatMoney(netPartnerBalance)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Who Paid & Who Withdrew Ledger */}
      <div className="bg-slate-900/90 rounded-2xl border border-slate-800 shadow-lg overflow-hidden">
        <div className="p-5 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ArrowDownCircle className="w-5 h-5 text-amber-400" />
              سجل الشفافية المالية: «مين دفع ومين سحب» ({filteredMovements.length} حركة)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              توثيق كل مصروف دفعه شريك من ماله الشخصي وكل سحب أو إيداع من الصندوق أو البنك.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Filter className="w-4 h-4 text-amber-400" />
            <select
              value={filterPartnerId}
              onChange={(e) => setFilterPartnerId(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
            >
              <option value="all">كل الشركاء</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
            >
              <option value="all">كل أنواع الحركات</option>
              {(Object.keys(MOVEMENT_TYPE_META) as PartnerMovementType[]).map((t) => (
                <option key={t} value={t}>
                  {MOVEMENT_TYPE_META[t].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs text-slate-300">
            <thead className="bg-slate-950/60 text-slate-400 uppercase border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">التاريخ</th>
                <th className="px-4 py-3">الشريك</th>
                <th className="px-4 py-3">نوع الحركة</th>
                <th className="px-4 py-3">الحساب / الجهة</th>
                <th className="px-4 py-3">البيان والتفاصيل</th>
                <th className="px-4 py-3 text-left">المبلغ</th>
                {onDeletePartnerMovement && <th className="px-4 py-3 text-center">إجراء</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredMovements.length > 0 ? (
                filteredMovements.map((mov) => {
                  const meta = MOVEMENT_TYPE_META[mov.type];
                  return (
                    <tr key={mov.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-slate-400">{mov.date}</td>
                      <td className="px-4 py-3 font-bold text-white">{mov.partnerName}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-300">{FUND_ACCOUNT_LABELS[mov.fundAccount]}</td>
                      <td className="px-4 py-3 text-white">{mov.description}</td>
                      <td
                        className={`px-4 py-3 text-left font-mono font-bold ${
                          meta.isOutflowFromCompany ? 'text-red-400' : 'text-emerald-400'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {meta.isOutflowFromCompany ? (
                            <ArrowUpCircle className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowDownCircle className="w-3.5 h-3.5" />
                          )}
                          {formatMoney(mov.amount)}
                        </span>
                      </td>
                      {onDeletePartnerMovement && (
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => onDeletePartnerMovement(mov.id)}
                            className="p-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20"
                            title="حذف الحركة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-slate-400">
                    لا توجد حركات مالية مسجلة مطابقة للفلتر الحالي.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Partner Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">
                {editingPartner ? 'تعديل بيانات الشريك' : 'إضافة شريك جديد'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">اسم الشريك</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    placeholder="اسم الشريك"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الدور / الصفة</label>
                  <input
                    type="text"
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    placeholder="شريك وإدارة"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">نسبة الحصة (%) — إدخال حر</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={formData.sharePercentage}
                    onChange={(e) => setFormData({ ...formData, sharePercentage: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    رأس المال المستثمر ({currencySymbol})
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={formData.investedCapitalDisplay}
                    onChange={(e) =>
                      setFormData({ ...formData, investedCapitalDisplay: Number(e.target.value) })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              {settings.showPriceWarnings &&
                (formData.sharePercentage <= 0 || formData.sharePercentage > 100 || formData.investedCapitalDisplay < 0) && (
                  <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px]">
                    تنبيه: تأكد من نسبة الحصة ورأس المال المدخل.
                  </div>
                )}

              <div>
                <label className="block text-slate-300 font-medium mb-1">رقم الهاتف</label>
                <input
                  type="text"
                  required
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">ملاحظات وصفية</label>
                <input
                  type="text"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="شريك وإدارة — الروافد لحلول الطاقة البديلة"
                />
              </div>

              <label className="flex items-center gap-2 bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2.5 cursor-pointer text-[11px] text-emerald-300 font-semibold">
                <input
                  type="checkbox"
                  checked={formData.unifyRoleAndEqualShares}
                  onChange={(e) =>
                    setFormData({ ...formData, unifyRoleAndEqualShares: e.target.checked })
                  }
                  className="accent-emerald-500"
                />
                <span>توحيد نفس المسمى والحصص بالتساوي لجميع الشركاء عند الحفظ</span>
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
                  حفظ البيانات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Partner Financial Movement Modal */}
      {isMovementModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Wallet className="w-5 h-5 text-amber-400" />
                تسجيل حركة مالية لشريك (سحب / إيداع / تسوية)
              </h3>
              <button onClick={() => setIsMovementModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitMovement} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الشريك المعني</label>
                  <select
                    value={movForm.partnerId}
                    onChange={(e) => setMovForm({ ...movForm, partnerId: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    required
                  >
                    {partners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sharePercentage}%)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">التاريخ</label>
                  <input
                    type="date"
                    required
                    value={movForm.date}
                    onChange={(e) => setMovForm({ ...movForm, date: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">نوع الحركة</label>
                  <select
                    value={movForm.type}
                    onChange={(e) =>
                      setMovForm({ ...movForm, type: e.target.value as PartnerMovementType })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="withdrawal">سحب نقدي شخصي (عليه)</option>
                    <option value="profit_payout">سحب من الأرباح الموزعة</option>
                    <option value="capital_deposit">إيداع رأس مال / تمويل للمحل</option>
                    <option value="expense_paid_by_partner">دفع مصروف شركة من ماله الخاص</option>
                    <option value="reimbursement">استرداد مبلغ دفعه الشريك سابقاً</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الصندوق / الحساب المتأثر</label>
                  <select
                    value={movForm.type === 'expense_paid_by_partner' ? 'partner_pocket' : movForm.fundAccount}
                    disabled={movForm.type === 'expense_paid_by_partner'}
                    onChange={(e) => setMovForm({ ...movForm, fundAccount: e.target.value as FundAccountType })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white disabled:opacity-60"
                  >
                    <option value="cashbox">الصندوق الرئيسي (كاش المحل)</option>
                    <option value="bank">الحساب البنكي</option>
                    <option value="partner_pocket">الحساب الشخصي للشريك</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    المبلغ ({currencySymbol}) — إدخال حر
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={movForm.amountDisplay}
                    onChange={(e) => setMovForm({ ...movForm, amountDisplay: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المسؤول عن التسجيل</label>
                  <input
                    type="text"
                    value={movForm.recordedBy}
                    onChange={(e) => setMovForm({ ...movForm, recordedBy: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              {settings.showPriceWarnings && movForm.amountDisplay <= 0 && (
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px]">
                  تنبيه: المبلغ المدخل صفر أو سالب — تأكد من القيمة قبل الترحيل.
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-medium mb-1">البيان والسبب</label>
                <input
                  type="text"
                  required
                  value={movForm.description}
                  onChange={(e) => setMovForm({ ...movForm, description: e.target.value })}
                  placeholder="مثال: سحب دفعة شخصية من الصندوق / إيداع لتمويل صفقة ألواح"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsMovementModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
                >
                  حفظ وترحيل الحركة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
