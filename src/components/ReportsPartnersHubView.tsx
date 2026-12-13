import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  CheckRecord,
  Client,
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
import { ProfitabilityDashboardView } from './ProfitabilityDashboardView';
import { useAuth } from '../contexts/AuthContext';
import { useAppSettings } from '../contexts/SettingsContext';
import { getRolePricingPermissions } from '../services/pricingEngine';
import { BarChart3, PieChart, Users } from 'lucide-react';

export type ReportsSubTab = 'reports' | 'profitability' | 'partners';

interface ReportsPartnersHubViewProps {
  invoices: Invoice[];
  expenses: ExpenseRecord[];
  dailySales: DailySale[];
  payrolls: TechnicianPayroll[];
  partners: Partner[];
  partnerMovements?: PartnerMovement[];
  journalEntries: JournalEntry[];
  products?: Product[];
  clients?: Client[];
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
  onOpenQuotation?: (quotationId: string) => void;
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
  clients = [],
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
  onOpenQuotation,
  initialSubTab = 'reports',
  navNonce = 0,
}) => {
  const { profile } = useAuth();
  const { settings } = useAppSettings();
  const canViewProfitability = useMemo(
    () => getRolePricingPermissions(profile?.role, settings).canViewCostsAndProfit,
    [profile?.role, settings]
  );

  const [subTab, setSubTab] = useState<ReportsSubTab>(
    initialSubTab === 'profitability' && !canViewProfitability ? 'reports' : initialSubTab
  );

  useEffect(() => {
    setSubTab(
      initialSubTab === 'profitability' && !canViewProfitability ? 'reports' : initialSubTab
    );
  }, [initialSubTab, navNonce, canViewProfitability]);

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
          style={subTab === 'reports' ? { color: '#FFFFFF' } : undefined}
          className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
            subTab === 'reports' ? '' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          {subTab === 'reports' && (
            <motion.span
              layoutId="reports-subtab-pill"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-0 rounded-xl bg-[#2457C5] shadow-md"
            />
          )}
          <PieChart className="relative z-10 w-4 h-4" />
          <span className="relative z-10">التقارير المالية وتصدير البيانات</span>
        </button>

        {canViewProfitability && (
          <button
            type="button"
            onClick={() => setSubTab('profitability')}
            style={subTab === 'profitability' ? { color: '#FFFFFF' } : undefined}
            className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
              subTab === 'profitability' ? '' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            {subTab === 'profitability' && (
              <motion.span
                layoutId="reports-subtab-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-[#2457C5] shadow-md"
              />
            )}
            <BarChart3 className="relative z-10 w-4 h-4" />
            <span className="relative z-10">لوحة مراقبة الربحية والهوامش</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setSubTab('partners')}
          style={subTab === 'partners' ? { color: '#FFFFFF' } : undefined}
          className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
            subTab === 'partners' ? '' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          {subTab === 'partners' && (
            <motion.span
              layoutId="reports-subtab-pill"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-0 rounded-xl bg-[#2457C5] shadow-md"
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
      ) : subTab === 'profitability' && canViewProfitability ? (
        <ProfitabilityDashboardView
          quotations={savedQuotations}
          savedContracts={savedContracts}
          invoices={invoices}
          dailySales={dailySales}
          products={products}
          clients={clients}
          onOpenQuotation={onOpenQuotation}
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
