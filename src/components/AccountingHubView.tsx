import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  CheckRecord,
  Client,
  Currency,
  DailySale,
  ExpenseRecord,
  Invoice,
  JournalEntry,
  Partner,
  PartnerMovement,
  Product,
  Supplier,
  TechnicianPayroll,
} from '../types';
import { FinancialsView } from './FinancialsView';
import { DailyExpensesView } from './DailyExpensesView';
import { PayrollView } from './PayrollView';
import { CurrenciesView } from './CurrenciesView';
import { Landmark, ReceiptText, UserCheck, Coins } from 'lucide-react';

export type AccountingSubTab = 'ledger' | 'expenses' | 'payroll' | 'currencies';

interface AccountingHubViewProps {
  journalEntries: JournalEntry[];
  expenses: ExpenseRecord[];
  payrolls: TechnicianPayroll[];
  currencies: Currency[];
  partners?: Partner[];
  clients?: Client[];
  suppliers?: Supplier[];
  products?: Product[];
  dailySales?: DailySale[];
  invoices?: Invoice[];
  checks?: CheckRecord[];
  partnerMovements?: PartnerMovement[];
  onAddJournalEntry: (entry: JournalEntry) => void;
  onAddExpense: (exp: ExpenseRecord) => void;
  onAddPayroll: (pay: TechnicianPayroll) => void;
  onTogglePayrollStatus: (id: string) => void;
  onAddCurrency: (cur: Currency) => void;
  onUpdateCurrency: (cur: Currency) => void;
  initialSubTab?: AccountingSubTab;
  navNonce?: number;
}

export const AccountingHubView: React.FC<AccountingHubViewProps> = ({
  journalEntries,
  expenses,
  payrolls,
  currencies,
  partners = [],
  clients = [],
  suppliers = [],
  products = [],
  dailySales = [],
  invoices = [],
  checks = [],
  partnerMovements = [],
  onAddJournalEntry,
  onAddExpense,
  onAddPayroll,
  onTogglePayrollStatus,
  onAddCurrency,
  onUpdateCurrency,
  initialSubTab = 'ledger',
  navNonce = 0,
}) => {
  const [subTab, setSubTab] = useState<AccountingSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, navNonce]);

  const tabs: { id: AccountingSubTab; label: string; count?: number; icon: React.FC<{ className?: string }> }[] = [
    { id: 'ledger', label: 'قيود اليومية وشجرة الحسابات', count: journalEntries.length, icon: Landmark },
    { id: 'expenses', label: 'دفتر المصاريف اليومية', count: expenses.length, icon: ReceiptText },
    { id: 'payroll', label: 'أجور الفنيين والتركيب', count: payrolls.length, icon: UserCheck },
    { id: 'currencies', label: 'العملات وأسعار الصرف', count: currencies.length, icon: Coins },
  ];

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap gap-1.5 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800 shadow-lg w-fit">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              style={active ? { color: 'var(--t-on-accent)' } : undefined}
              className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
                active ? '' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="accounting-subtab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-amber-500 shadow-md"
                />
              )}
              <Icon className="relative z-10 w-4 h-4" />
              <span className="relative z-10">{t.label}</span>
              {t.count !== undefined && (
                <span
                  className={`relative z-10 text-[10px] px-1.5 py-0.5 rounded-md font-mono tabular-nums ${
                    active ? 'bg-black/20 text-current' : 'bg-slate-800 text-amber-400'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {subTab === 'ledger' && (
        <FinancialsView
          journalEntries={journalEntries}
          clients={clients}
          suppliers={suppliers}
          products={products}
          dailySales={dailySales}
          invoices={invoices}
          expenses={expenses}
          payrolls={payrolls}
          checks={checks}
          partners={partners}
          partnerMovements={partnerMovements}
          onAddJournalEntry={onAddJournalEntry}
        />
      )}
      {subTab === 'expenses' && (
        <DailyExpensesView expenses={expenses} partners={partners} onAddExpense={onAddExpense} />
      )}
      {subTab === 'payroll' && (
        <PayrollView payrolls={payrolls} onAddPayroll={onAddPayroll} onToggleStatus={onTogglePayrollStatus} />
      )}
      {subTab === 'currencies' && (
        <CurrenciesView currencies={currencies} onAddCurrency={onAddCurrency} onUpdateCurrency={onUpdateCurrency} />
      )}
    </div>
  );
};
