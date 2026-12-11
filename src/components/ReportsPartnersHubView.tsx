import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  CheckRecord,
  ContractEquipmentItem,
  Currency,
  DailySale,
  ExpenseRecord,
  Invoice,
  JournalEntry,
  Partner,
  PartnerMovement,
  Product,
  SavedContract,
  SavedQuotation,
  Supplier,
  TechnicianPayroll,
} from '../types';
import { ReportsView } from './ReportsView';
import { PartnersView } from './PartnersView';
import { PieChart, Users } from 'lucide-react';

export type ReportsSubTab = 'reports' | 'partners';

interface ReportsPartnersHubViewProps {
  invoices: Invoice[];
  expenses: ExpenseRecord[];
  dailySales: DailySale[];
  payrolls: TechnicianPayroll[];
  partners: Partner[];
  partnerMovements?: PartnerMovement[];
  journalEntries: JournalEntry[];
  products?: Product[];
  suppliers?: Supplier[];
  checks?: CheckRecord[];
  currencies?: Currency[];
  savedContracts?: SavedContract[];
  savedQuotations?: SavedQuotation[];
  catalog?: ContractEquipmentItem[];
  onAddPartner: (partner: Partner) => void;
  onUpdatePartner: (partner: Partner) => void;
  onDeletePartner?: (partnerId: string) => void;
  onAddPartnerMovement?: (movement: PartnerMovement) => void;
  onDeletePartnerMovement?: (movementId: string) => void;
  initialSubTab?: ReportsSubTab;
  navNonce?: number;
}

export const ReportsPartnersHubView: React.FC<ReportsPartnersHubViewProps> = ({
  invoices,
  expenses,
  dailySales,
  payrolls,
  partners,
  partnerMovements = [],
  journalEntries,
  products = [],
  suppliers = [],
  checks = [],
  currencies = [],
  savedContracts = [],
  savedQuotations = [],
  catalog = [],
  onAddPartner,
  onUpdatePartner,
  onDeletePartner,
  onAddPartnerMovement,
  onDeletePartnerMovement,
  initialSubTab = 'reports',
  navNonce = 0,
}) => {
  const [subTab, setSubTab] = useState<ReportsSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, navNonce]);

  const validDailySales = dailySales.filter((s) => s.status !== 'canceled');
  const saleInvNums = new Set(
    validDailySales.map((s) => s.invoiceNumber.trim().toLowerCase()).filter(Boolean)
  );
  const nonDupValidInvoices = invoices.filter(
    (inv) => inv.status !== 'canceled' && !saleInvNums.has(inv.invoiceNumber.trim().toLowerCase())
  );
  const totalNetProfit =
    validDailySales.reduce((sum, s) => sum + s.amount, 0) +
    nonDupValidInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0) -
    (expenses.reduce((sum, e) => sum + e.amount, 0) +
      payrolls.filter((p) => p.status === 'paid').reduce((sum, p) => sum + p.amount, 0));

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap gap-1.5 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800 shadow-lg w-fit">
        <button
          type="button"
          onClick={() => setSubTab('reports')}
          style={subTab === 'reports' ? { color: 'var(--t-on-accent)' } : undefined}
          className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
            subTab === 'reports' ? '' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          {subTab === 'reports' && (
            <motion.span
              layoutId="reports-subtab-pill"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-0 rounded-xl bg-amber-500 shadow-md"
            />
          )}
          <PieChart className="relative z-10 w-4 h-4" />
          <span className="relative z-10">التقارير المالية وتصدير البيانات</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('partners')}
          style={subTab === 'partners' ? { color: 'var(--t-on-accent)' } : undefined}
          className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
            subTab === 'partners' ? '' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          {subTab === 'partners' && (
            <motion.span
              layoutId="reports-subtab-pill"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-0 rounded-xl bg-amber-500 shadow-md"
            />
          )}
          <Users className="relative z-10 w-4 h-4" />
          <span className="relative z-10 tabular-nums">الشركاء وسجل السحب والدفع ({partners.length})</span>
        </button>
      </div>

      {subTab === 'reports' ? (
        <ReportsView
          invoices={invoices}
          expenses={expenses}
          dailySales={dailySales}
          payrolls={payrolls}
          partners={partners}
          journalEntries={journalEntries}
          products={products}
          checks={checks}
          currencies={currencies}
          savedContracts={savedContracts}
          savedQuotations={savedQuotations}
          catalog={catalog}
        />
      ) : (
        <PartnersView
          partners={partners}
          partnerMovements={partnerMovements}
          expenses={expenses}
          dailySales={dailySales}
          payrolls={payrolls}
          suppliers={suppliers}
          onAddPartner={onAddPartner}
          onUpdatePartner={onUpdatePartner}
          onDeletePartner={onDeletePartner}
          onAddPartnerMovement={onAddPartnerMovement}
          onDeletePartnerMovement={onDeletePartnerMovement}
          totalNetProfit={totalNetProfit}
        />
      )}
    </div>
  );
};
