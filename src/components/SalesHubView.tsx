import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { CheckRecord, Client, Currency, DailySale, Invoice, Supplier } from '../types';
import { DailySalesView } from './DailySalesView';
import { SalesView } from './SalesView';
import { ChecksView } from './ChecksView';
import { ShoppingCart, FileText, CreditCard } from 'lucide-react';

export type SalesSubTab = 'daily-sales' | 'invoices' | 'checks';

interface SalesHubViewProps {
  dailySales: DailySale[];
  invoices: Invoice[];
  checks: CheckRecord[];
  clients?: Client[];
  suppliers?: Supplier[];
  currencies?: Currency[];
  onAddDailySale: (sale: DailySale) => void;
  onUpdateDailySale?: (sale: DailySale) => void;
  onCancelDailySale?: (id: string, reason: string) => void;
  onAddInvoice: (inv: Invoice) => void;
  onUpdateInvoice?: (inv: Invoice) => void;
  onCancelInvoice?: (id: string, reason: string) => void;
  onAddCheck: (chk: CheckRecord) => void;
  onUpdateCheckStatus: (id: string, status: CheckRecord['status']) => void;
  onUpdateInvoiceStatus?: (id: string, status: Invoice['status']) => void;
  initialSubTab?: SalesSubTab;
  navNonce?: number;
}

export const SalesHubView: React.FC<SalesHubViewProps> = ({
  dailySales,
  invoices,
  checks,
  clients = [],
  suppliers = [],
  currencies = [],
  onAddDailySale,
  onUpdateDailySale,
  onCancelDailySale,
  onAddInvoice,
  onUpdateInvoice,
  onCancelInvoice,
  onAddCheck,
  onUpdateCheckStatus,
  onUpdateInvoiceStatus,
  initialSubTab = 'daily-sales',
  navNonce = 0,
}) => {
  const [subTab, setSubTab] = useState<SalesSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, navNonce]);

  const tabs: { id: SalesSubTab; label: string; count: number; icon: React.FC<{ className?: string }> }[] = [
    { id: 'daily-sales', label: 'دفتر المبيعات اليومي', count: dailySales.length, icon: ShoppingCart },
    { id: 'invoices', label: 'الفواتير الضريبية (VAT)', count: invoices.length, icon: FileText },
    { id: 'checks', label: 'الشيكات البنكية والتحصيل', count: checks.length, icon: CreditCard },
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
                  layoutId="sales-subtab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-amber-500 shadow-md"
                />
              )}
              <Icon className="relative z-10 w-4 h-4" />
              <span className="relative z-10">{t.label}</span>
              <span
                className={`relative z-10 text-[10px] px-1.5 py-0.5 rounded-md font-mono tabular-nums ${
                  active ? 'bg-black/20 text-slate-950 font-black' : 'bg-slate-800 text-amber-400'
                }`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {subTab === 'daily-sales' && (
        <DailySalesView
          dailySales={dailySales}
          invoices={invoices}
          clients={clients}
          onAddDailySale={onAddDailySale}
          onUpdateDailySale={onUpdateDailySale}
          onCancelDailySale={onCancelDailySale}
        />
      )}
      {subTab === 'invoices' && (
        <SalesView
          invoices={invoices}
          dailySales={dailySales}
          clients={clients}
          currencies={currencies}
          checks={checks}
          onAddInvoice={onAddInvoice}
          onUpdateInvoice={onUpdateInvoice}
          onCancelInvoice={onCancelInvoice}
          onUpdateInvoiceStatus={onUpdateInvoiceStatus}
        />
      )}
      {subTab === 'checks' && (
        <ChecksView
          checks={checks}
          clients={clients}
          suppliers={suppliers}
          onAddCheck={onAddCheck}
          onUpdateStatus={onUpdateCheckStatus}
        />
      )}
    </div>
  );
};
