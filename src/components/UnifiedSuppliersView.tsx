import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ContractCurrencyCode,
  ContractEquipmentItem,
  ContractSupplierDirectoryItem,
  PaymentTermType,
  PowerType,
  Product,
  Supplier,
  SupplierOperationPayload,
  SupplierPaymentMethod,
  SupplierTransaction,
  SupplierTransactionItem,
} from '../types';
import { CONTRACT_CURRENCY_META } from '../mockData';
import {
  Archive,
  ArchiveRestore,
  Building2,
  Check,
  Download,
  Edit3,
  Eye,
  FileText,
  Globe,
  MapPin,
  MessageCircle,
  Package,
  PackagePlus,
  Phone,
  Plus,
  Printer,
  Receipt,
  Search,
  ShoppingBag,
  StickyNote,
  Trash2,
  Truck,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { RawafidLogo } from './RawafidLogo';

interface UnifiedSuppliersViewProps {
  suppliers: Supplier[];
  products: Product[];
  catalog: ContractEquipmentItem[];
  suppliersDirectory: ContractSupplierDirectoryItem[];
  currency: ContractCurrencyCode;
  onAddSupplier: (supplier: Supplier, dirItem: ContractSupplierDirectoryItem) => void;
  onUpdateSupplier: (supplier: Supplier, dirItem: ContractSupplierDirectoryItem) => void;
  onDeleteSupplier?: (supplierId: string) => void;
  onAddTransaction: (supplierId: string, tx: SupplierTransaction) => void;
  onSupplierOperation?: (op: SupplierOperationPayload) => void;
  onAddOrLinkGoodToSupplier: (params: {
    existingEqId?: string;
    category: string;
    name: string;
    warranty: string;
    powerType: PowerType;
    power: number;
    supplierId: string;
    cost: number;
    term: PaymentTermType;
    days: number;
  }) => void;
  onUpdateGoodSupplierTerms: (
    eqId: string,
    supplierId: string,
    cost: number,
    term: PaymentTermType,
    days: number
  ) => void;
  onRemoveGoodFromSupplier?: (eqId: string, supplierId: string) => void;
  onViewSupplierProducts?: (supplier: Supplier) => void;
  onAddProductForSupplier?: (supplier: Supplier) => void;
}

const EQUIPMENT_CATEGORIES = [
  'ألواح شمسية',
  'طاقة الرياح',
  'عواكس (Inverters)',
  'بطاريات (BESS)',
  'قواطع وحماية',
  'هياكل وتركيب',
];

const PAYMENT_METHOD_LABELS: Record<SupplierPaymentMethod, string> = {
  credit: 'آجل / ذمم على الحساب',
  cash: 'نقدي من الصندوق (كاش)',
  bank_transfer: 'تحويل بنكي',
  cheque: 'شيك بنكي صادر',
};

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const UnifiedSuppliersView: React.FC<UnifiedSuppliersViewProps> = ({
  suppliers,
  products,
  catalog,
  suppliersDirectory,
  currency,
  onAddSupplier,
  onUpdateSupplier,
  onDeleteSupplier,
  onAddTransaction,
  onSupplierOperation,
  onAddOrLinkGoodToSupplier,
  onUpdateGoodSupplierTerms,
  onRemoveGoodFromSupplier,
  onViewSupplierProducts,
  onAddProductForSupplier,
}) => {
  const { settings, currencySymbol, formatMoney, convertFromIls, convertToIls } = useAppSettings();
  const { canManageSuppliers, canDeleteSuppliers, canEditProducts } = useAuth();
  const [innerView, setInnerView] = useState<'directory' | 'purchases'>('directory');

  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingGoodKey, setEditingGoodKey] = useState<string | null>(null);
  const [expandedWarehouseSupId, setExpandedWarehouseSupId] = useState<string | null>(null);

  // Directory filters
  const [searchQuery, setSearchQuery] = useState('');
  const [termFilter, setTermFilter] = useState<'all' | PaymentTermType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');

  // Master Purchases Ledger filters
  const [purSearch, setPurSearch] = useState('');
  const [purSupplierFilter, setPurSupplierFilter] = useState<string>('all');
  const [purTypeFilter, setPurTypeFilter] = useState<'all' | 'purchase' | 'payment' | 'return'>('all');
  const [purFromDate, setPurFromDate] = useState('');
  const [purToDate, setPurToDate] = useState('');

  // Statement modal date filter
  const [stmtFromDate, setStmtFromDate] = useState('');
  const [stmtToDate, setStmtToDate] = useState('');

  // Modals
  const [isSupModalOpen, setIsSupModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [isAddGoodModalOpen, setIsAddGoodModalOpen] = useState(false);
  const [isOpModalOpen, setIsOpModalOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 4000);
  };

  const sym = CONTRACT_CURRENCY_META[currency]?.symbol || currencySymbol;

  const [supForm, setSupForm] = useState({
    companyName: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: 'فلسطين - الخليل',
    notes: '',
    status: 'active' as 'active' | 'archived',
    country: 'فلسطين - الخليل',
    balance: 0,
    paymentTerm: 'cheque' as PaymentTermType,
    paymentDays: 60,
  });

  const [goodForm, setGoodForm] = useState({
    mode: 'new' as 'new' | 'existing',
    existingEqId: catalog[0]?.id || '',
    supplierId: suppliers[0]?.id || suppliersDirectory[0]?.id || '',
    category: 'ألواح شمسية',
    name: '',
    warranty: '5 سنوات',
    powerType: 'none' as PowerType,
    power: 0,
    cost: 1000,
    term: 'cheque' as PaymentTermType,
    days: 60,
  });

  // Operation / Purchase Invoice modal state
  const todayIso = () => new Date().toISOString().split('T')[0];
  const [opForm, setOpForm] = useState<{
    supplierId: string;
    type: 'purchase' | 'payment' | 'return';
    date: string;
    referenceNumber: string;
    paymentMethod: SupplierPaymentMethod;
    checkNumber: string;
    bankName: string;
    dueDate: string;
    description: string;
    manualAmountDisplay: number;
    updateWarehouseStock: boolean;
  }>({
    supplierId: suppliers[0]?.id || '',
    type: 'purchase',
    date: todayIso(),
    referenceNumber: `PUR-${Math.floor(1000 + Math.random() * 8999)}`,
    paymentMethod: 'credit',
    checkNumber: `CHK-${Math.floor(10000 + Math.random() * 89999)}`,
    bankName: 'بنك فلسطين',
    dueDate: todayIso(),
    description: '',
    manualAmountDisplay: 0,
    updateWarehouseStock: true,
  });

  const [opItems, setOpItems] = useState<
    {
      productId?: string;
      catalogId?: string;
      name: string;
      qty: number;
      unitCostDisplay: number;
    }[]
  >([]);

  const [pickerSource, setPickerSource] = useState<'warehouse' | 'catalog' | 'custom'>('warehouse');
  const [pickedWarehouseId, setPickedWarehouseId] = useState(products[0]?.id || '');
  const [pickedCatalogId, setPickedCatalogId] = useState(catalog[0]?.id || '');
  const [customLineName, setCustomLineName] = useState('');
  const [pickerQty, setPickerQty] = useState(1);
  const [pickerCostDisplay, setPickerCostDisplay] = useState(() =>
    convertFromIls(products[0]?.supplierPrice || products[0]?.costPrice || 380)
  );

  const mergedSuppliers = useMemo(() => {
    return suppliers.map((s) => {
      const dir = suppliersDirectory.find((d) => d.id === s.id);
      return {
        ...s,
        companyName: s.companyName || dir?.companyName || s.name,
        contactPerson: s.contactPerson || dir?.contactPerson || 'المسؤول',
        paymentTerm: s.paymentTerm || dir?.term || 'cheque',
        paymentDays: s.paymentDays ?? dir?.days ?? 60,
      };
    });
  }, [suppliers, suppliersDirectory]);

  const selectedSupplier = useMemo(
    () => (selectedSupplierId ? mergedSuppliers.find((s) => s.id === selectedSupplierId) || null : null),
    [mergedSuppliers, selectedSupplierId]
  );

  // Master flattened list of ALL supplier transactions
  const allTransactions = useMemo(() => {
    const rows: (SupplierTransaction & { supplierDisplayName: string; supplierPhone: string })[] = [];
    mergedSuppliers.forEach((sup) => {
      (sup.transactions || []).forEach((tx) => {
        rows.push({
          ...tx,
          supplierId: tx.supplierId || sup.id,
          supplierDisplayName: sup.companyName || sup.name,
          supplierPhone: sup.phone || '',
        });
      });
    });
    return rows.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id));
  }, [mergedSuppliers]);

  const filteredMasterTransactions = useMemo(() => {
    const q = purSearch.trim().toLowerCase();
    return allTransactions.filter((tx) => {
      if (purSupplierFilter !== 'all' && tx.supplierId !== purSupplierFilter) return false;
      if (purTypeFilter !== 'all' && tx.type !== purTypeFilter) return false;
      if (purFromDate && tx.date < purFromDate) return false;
      if (purToDate && tx.date > purToDate) return false;
      if (!q) return true;
      const inItems = (tx.items || []).some((it) => it.name.toLowerCase().includes(q));
      return (
        tx.supplierDisplayName.toLowerCase().includes(q) ||
        tx.referenceNumber.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q) ||
        inItems
      );
    });
  }, [allTransactions, purSearch, purSupplierFilter, purTypeFilter, purFromDate, purToDate]);

  const masterStats = useMemo(() => {
    const purchasesTotal = filteredMasterTransactions
      .filter((t) => t.type === 'purchase')
      .reduce((s, t) => s + t.amount, 0);
    const paymentsTotal = filteredMasterTransactions
      .filter((t) => t.type === 'payment')
      .reduce((s, t) => s + t.amount, 0);
    const returnsTotal = filteredMasterTransactions
      .filter((t) => t.type === 'return')
      .reduce((s, t) => s + t.amount, 0);
    const totalPayable = mergedSuppliers.reduce((sum, s) => sum + (s.balance > 0 ? s.balance : 0), 0);
    return { purchasesTotal, paymentsTotal, returnsTotal, totalPayable };
  }, [filteredMasterTransactions, mergedSuppliers]);

  const summaryStats = useMemo(() => {
    const totalPayable = mergedSuppliers.reduce((sum, s) => sum + (s.balance > 0 ? s.balance : 0), 0);
    const totalPurchases = allTransactions.filter((t) => t.type === 'purchase').reduce((s, t) => s + t.amount, 0);
    let chequeGoods = 0;
    catalog.forEach((eq) => {
      eq.suppliers.forEach((sp) => {
        if (sp.term === 'cheque') chequeGoods += 1;
      });
    });
    return {
      totalSuppliers: mergedSuppliers.length,
      totalPayable,
      totalPurchases,
      chequeGoods,
    };
  }, [mergedSuppliers, catalog, allTransactions]);

  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mergedSuppliers.filter((sup) => {
      const supStatus = sup.status || 'active';
      if (statusFilter !== 'all' && supStatus !== statusFilter) return false;
      if (termFilter !== 'all' && sup.paymentTerm !== termFilter) {
        const hasMatchingGood = catalog.some((eq) =>
          eq.suppliers.some((sp) => sp.supplierId === sup.id && sp.term === termFilter)
        );
        if (!hasMatchingGood) return false;
      }
      if (!q) return true;
      const matchBasic =
        (sup.companyName || '').toLowerCase().includes(q) ||
        sup.name.toLowerCase().includes(q) ||
        sup.contactPerson.toLowerCase().includes(q) ||
        sup.phone.toLowerCase().includes(q) ||
        (sup.address || '').toLowerCase().includes(q) ||
        (sup.notes || '').toLowerCase().includes(q);
      if (matchBasic) return true;
      return catalog.some(
        (eq) =>
          eq.suppliers.some((sp) => sp.supplierId === sup.id) &&
          (eq.name.toLowerCase().includes(q) || eq.category.toLowerCase().includes(q))
      );
    });
  }, [mergedSuppliers, searchQuery, termFilter, statusFilter, catalog]);

  // Statement calculations with chronological running balance
  const statementData = useMemo(() => {
    if (!selectedSupplier) return { rows: [], totalPurchases: 0, totalPaymentsAndReturns: 0 };
    const sortedAsc = [...(selectedSupplier.transactions || [])].sort(
      (a, b) => (a.date || '').localeCompare(b.date || '') || a.id.localeCompare(b.id)
    );

    // Compute running balance sequentially; anchor ending balance if an opening balance existed prior to recorded tx
    const netTxDelta = sortedAsc.reduce((acc, tx) => {
      if (tx.type === 'purchase') {
        const isImmediatePaid = tx.paymentMethod === 'cash' || tx.paymentMethod === 'bank_transfer';
        return acc + (isImmediatePaid ? 0 : tx.amount);
      }
      if (tx.type === 'return') return acc - tx.amount;
      // payment: if paid immediately or legacy (no paymentMethod) it reduced balance
      if (tx.type === 'payment' && tx.paymentMethod !== 'cheque') return acc - tx.amount;
      return acc;
    }, 0);

    let running = Number((selectedSupplier.balance - netTxDelta).toFixed(2));
    const allRows = sortedAsc.map((tx) => {
      let creditAmount = 0; // له (مشتريات)
      let debitAmount = 0; // عليه (سداد / مرتجع)

      if (tx.type === 'purchase') {
        creditAmount = tx.amount;
        const isImmediatePaid = tx.paymentMethod === 'cash' || tx.paymentMethod === 'bank_transfer';
        if (isImmediatePaid) {
          debitAmount = tx.amount; // مدفوعة فوراً في نفس الفاتورة
        } else {
          running = Number((running + tx.amount).toFixed(2));
        }
      } else if (tx.type === 'return') {
        debitAmount = tx.amount;
        running = Number((running - tx.amount).toFixed(2));
      } else {
        // payment
        debitAmount = tx.amount;
        if (tx.paymentMethod !== 'cheque') {
          running = Number((running - tx.amount).toFixed(2));
        }
      }

      return {
        ...tx,
        creditAmount,
        debitAmount,
        runningBalance: running,
      };
    });

    const filteredRows = allRows.filter((r) => {
      if (stmtFromDate && r.date < stmtFromDate) return false;
      if (stmtToDate && r.date > stmtToDate) return false;
      return true;
    });

    const totalPurchases = filteredRows.reduce((s, r) => s + r.creditAmount, 0);
    const totalPaymentsAndReturns = filteredRows.reduce((s, r) => s + r.debitAmount, 0);

    return {
      rows: filteredRows,
      totalPurchases,
      totalPaymentsAndReturns,
    };
  }, [selectedSupplier, stmtFromDate, stmtToDate]);

  const handleOpenAddSup = () => {
    if (!canManageSuppliers) return;
    setEditingSupplier(null);
    setSupForm({
      companyName: '',
      contactPerson: '',
      phone: '',
      email: '',
      address: 'فلسطين - الخليل',
      notes: '',
      status: 'active',
      country: 'فلسطين - الخليل',
      balance: 0,
      paymentTerm: 'cheque',
      paymentDays: 60,
    });
    setIsSupModalOpen(true);
  };

  const handleOpenEditSup = (sup: Supplier) => {
    if (!canManageSuppliers) return;
    setEditingSupplier(sup);
    setSupForm({
      companyName: sup.companyName || sup.name,
      contactPerson: sup.contactPerson,
      phone: sup.phone,
      email: sup.email || '',
      address: sup.address || sup.country || '',
      notes: sup.notes || '',
      status: sup.status || 'active',
      country: sup.country,
      balance: convertFromIls(sup.balance),
      paymentTerm: sup.paymentTerm || 'cheque',
      paymentDays: sup.paymentDays ?? 60,
    });
    setIsSupModalOpen(true);
  };

  const handleToggleSupplierArchive = (sup: Supplier) => {
    if (!canManageSuppliers) return;
    const nextStatus: 'active' | 'archived' = (sup.status || 'active') === 'active' ? 'archived' : 'active';
    const updatedSup: Supplier = {
      ...sup,
      status: nextStatus,
    };
    const updatedDir: ContractSupplierDirectoryItem = {
      id: sup.id,
      name: sup.name,
      companyName: sup.companyName || sup.name,
      contactPerson: sup.contactPerson,
      phone: sup.phone,
      term: sup.paymentTerm || 'cheque',
      days: sup.paymentDays ?? 60,
    };
    onUpdateSupplier(updatedSup, updatedDir);
    showNotice(
      nextStatus === 'archived'
        ? `تمت أرشفة المورد "${sup.companyName || sup.name}".`
        : `تم إعادة تفعيل المورد "${sup.companyName || sup.name}".`
    );
  };

  const handleSaveSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSuppliers) return;
    const company = supForm.companyName.trim();
    const person = supForm.contactPerson.trim();
    if (!company || !person) return;
    const days = supForm.paymentTerm === 'cash' ? 0 : Math.max(0, Number(supForm.paymentDays) || 0);
    const balanceIls = convertToIls(Number(supForm.balance) || 0);

    if (editingSupplier) {
      const updatedSup: Supplier = {
        ...editingSupplier,
        name: company,
        companyName: company,
        contactPerson: person,
        phone: supForm.phone.trim(),
        email: supForm.email.trim(),
        address: supForm.address.trim() || supForm.country.trim(),
        notes: supForm.notes.trim(),
        status: supForm.status,
        country: supForm.country.trim() || supForm.address.trim(),
        balance: balanceIls,
        paymentTerm: supForm.paymentTerm,
        paymentDays: days,
      };
      const updatedDir: ContractSupplierDirectoryItem = {
        id: editingSupplier.id,
        name: company,
        companyName: company,
        contactPerson: person,
        phone: supForm.phone.trim(),
        term: supForm.paymentTerm,
        days,
      };
      onUpdateSupplier(updatedSup, updatedDir);
      showNotice(`تم تحديث بيانات المورد "${company}" بنجاح.`);
    } else {
      const newId = `sup-${Date.now()}`;
      const newSup: Supplier = {
        id: newId,
        name: company,
        companyName: company,
        contactPerson: person,
        phone: supForm.phone.trim(),
        email: supForm.email.trim(),
        address: supForm.address.trim() || supForm.country.trim(),
        notes: supForm.notes.trim(),
        status: supForm.status,
        country: supForm.country.trim() || supForm.address.trim(),
        balance: balanceIls,
        paymentTerm: supForm.paymentTerm,
        paymentDays: days,
        transactions: [],
      };
      const newDir: ContractSupplierDirectoryItem = {
        id: newId,
        name: company,
        companyName: company,
        contactPerson: person,
        phone: supForm.phone.trim(),
        term: supForm.paymentTerm,
        days,
      };
      onAddSupplier(newSup, newDir);
      showNotice(`تمت إضافة المورد "${company}" بنجاح.`);
    }
    setIsSupModalOpen(false);
  };

  const handleOpenAddGoodForSupplier = (supplierId?: string) => {
    const targetSupId = supplierId || mergedSuppliers[0]?.id || '';
    const sup = mergedSuppliers.find((s) => s.id === targetSupId);
    setGoodForm({
      mode: 'new',
      existingEqId: catalog[0]?.id || '',
      supplierId: targetSupId,
      category: 'ألواح شمسية',
      name: '',
      warranty: '5 سنوات',
      powerType: 'none',
      power: 0,
      cost: 1000,
      term: sup?.paymentTerm || 'cheque',
      days: sup?.paymentDays ?? 60,
    });
    setIsAddGoodModalOpen(true);
  };

  const handleSaveGood = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goodForm.supplierId) return;
    if (goodForm.mode === 'new' && !goodForm.name.trim()) return;

    onAddOrLinkGoodToSupplier({
      existingEqId: goodForm.mode === 'existing' ? goodForm.existingEqId : undefined,
      category: goodForm.category,
      name: goodForm.name.trim(),
      warranty: goodForm.warranty.trim() || '5 سنوات',
      powerType: goodForm.powerType,
      power: goodForm.powerType === 'none' ? 0 : Number(goodForm.power) || 0,
      supplierId: goodForm.supplierId,
      cost: Number(goodForm.cost) || 0,
      term: goodForm.term,
      days: goodForm.term === 'cash' ? 0 : Math.max(0, Number(goodForm.days) || 0),
    });
    setIsAddGoodModalOpen(false);
    showNotice('تم حفظ البضاعة وربطها بالمورد بنجاح.');
  };

  // Open Purchase / Payment / Return Modal
  const handleOpenOpModal = (type: 'purchase' | 'payment' | 'return', supplierId?: string) => {
    const targetSupId = supplierId || selectedSupplier?.id || mergedSuppliers[0]?.id || '';
    const targetSup = mergedSuppliers.find((s) => s.id === targetSupId);
    const defaultPayMethod: SupplierPaymentMethod =
      type === 'payment'
        ? 'cash'
        : targetSup?.paymentTerm === 'cash'
          ? 'cash'
          : targetSup?.paymentTerm === 'cheque'
            ? 'cheque'
            : 'credit';

    const prefix = type === 'purchase' ? 'PUR' : type === 'payment' ? 'PAY' : 'RET';
    const firstProd = products[0];

    setOpForm({
      supplierId: targetSupId,
      type,
      date: todayIso(),
      referenceNumber: `${prefix}-${Math.floor(1000 + Math.random() * 8999)}`,
      paymentMethod: defaultPayMethod,
      checkNumber: `CHK-${Math.floor(10000 + Math.random() * 89999)}`,
      bankName: 'بنك فلسطين',
      dueDate: todayIso(),
      description: '',
      manualAmountDisplay:
        type === 'payment' && targetSup && targetSup.balance > 0 ? convertFromIls(targetSup.balance) : 0,
      updateWarehouseStock: type !== 'payment',
    });
    setOpItems([]);
    if (firstProd) {
      setPickedWarehouseId(firstProd.id);
      setPickerCostDisplay(convertFromIls(firstProd.supplierPrice || firstProd.costPrice || 0));
    }
    setCustomLineName('');
    setPickerQty(1);
    setIsOpModalOpen(true);
  };

  const handlePickerProductChange = (prodId: string) => {
    setPickedWarehouseId(prodId);
    const p = products.find((x) => x.id === prodId);
    if (p) {
      setPickerCostDisplay(convertFromIls(p.supplierPrice || p.costPrice || 0));
    }
  };

  const handlePickerCatalogChange = (eqId: string) => {
    setPickedCatalogId(eqId);
    const eq = catalog.find((c) => c.id === eqId);
    if (eq) {
      const supCost =
        eq.suppliers.find((sp) => sp.supplierId === opForm.supplierId)?.cost ?? eq.suppliers[0]?.cost ?? 0;
      setPickerCostDisplay(convertFromIls(supCost));
    }
  };

  const handleAddLineToOp = () => {
    const qty = Math.max(1, Number(pickerQty) || 1);
    const costDisp = Math.max(0, Number(pickerCostDisplay) || 0);

    if (pickerSource === 'warehouse') {
      const p = products.find((x) => x.id === pickedWarehouseId);
      if (!p) return;
      setOpItems((prev) => [
        ...prev,
        { productId: p.id, name: p.name, qty, unitCostDisplay: costDisp },
      ]);
    } else if (pickerSource === 'catalog') {
      const eq = catalog.find((c) => c.id === pickedCatalogId);
      if (!eq) return;
      const linkedProd = products.find(
        (p) => p.id === eq.linkedProductId || p.id === eq.id || p.name.trim() === eq.name.trim()
      );
      setOpItems((prev) => [
        ...prev,
        {
          productId: linkedProd?.id,
          catalogId: eq.id,
          name: eq.name,
          qty,
          unitCostDisplay: costDisp,
        },
      ]);
    } else {
      const name = customLineName.trim();
      if (!name) return;
      setOpItems((prev) => [...prev, { name, qty, unitCostDisplay: costDisp }]);
      setCustomLineName('');
    }
    setPickerQty(1);
  };

  const itemsTotalDisplay = useMemo(
    () => opItems.reduce((sum, it) => sum + it.qty * it.unitCostDisplay, 0),
    [opItems]
  );

  const effectiveOpAmountDisplay =
    opForm.type !== 'payment' && opItems.length > 0 ? itemsTotalDisplay : Number(opForm.manualAmountDisplay) || 0;

  const handleSaveOperation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!opForm.supplierId) return;
    const amountIls = convertToIls(effectiveOpAmountDisplay);
    if (amountIls <= 0 && !settings.allowUncappedInputs) return;

    const mappedItems: SupplierTransactionItem[] = opItems.map((it) => ({
      ...(it.productId ? { productId: it.productId } : {}),
      ...(it.catalogId ? { catalogId: it.catalogId } : {}),
      name: it.name,
      qty: it.qty,
      unitCost: convertToIls(it.unitCostDisplay),
    }));

    const autoDescription =
      opForm.description.trim() ||
      (opForm.type === 'purchase'
        ? mappedItems.length > 0
          ? `فاتورة مشتريات (${mappedItems.map((i) => `${i.name} ×${i.qty}`).join('، ')})`
          : `فاتورة مشتريات مرجع ${opForm.referenceNumber}`
        : opForm.type === 'payment'
          ? `دفعة سداد للمورد (${PAYMENT_METHOD_LABELS[opForm.paymentMethod]})`
          : `مرتجع بضاعة للمورد (${opForm.referenceNumber})`);

    const payload: SupplierOperationPayload = {
      supplierId: opForm.supplierId,
      date: opForm.date,
      type: opForm.type,
      referenceNumber: opForm.referenceNumber.trim() || `OP-${Date.now()}`,
      description: autoDescription,
      amountIls,
      paymentMethod: opForm.paymentMethod,
      ...(opForm.paymentMethod === 'cheque'
        ? {
            checkNumber: opForm.checkNumber.trim(),
            bankName: opForm.bankName.trim(),
            dueDate: opForm.dueDate,
          }
        : {}),
      ...(mappedItems.length > 0 ? { items: mappedItems } : {}),
      updateWarehouseStock: opForm.type !== 'payment' && opForm.updateWarehouseStock,
    };

    if (onSupplierOperation) {
      onSupplierOperation(payload);
    } else {
      onAddTransaction(opForm.supplierId, {
        id: `st-${Date.now()}`,
        supplierId: opForm.supplierId,
        date: opForm.date,
        type: opForm.type,
        description: autoDescription,
        amount: amountIls,
        referenceNumber: payload.referenceNumber,
        paymentMethod: opForm.paymentMethod,
        checkNumber: payload.checkNumber,
        bankName: payload.bankName,
        dueDate: payload.dueDate,
        items: mappedItems.length > 0 ? mappedItems : undefined,
      });
    }

    setIsOpModalOpen(false);
    showNotice(
      opForm.type === 'purchase'
        ? 'تم اعتماد فاتورة الشراء وتحديث حساب المورد والمستودع بنجاح.'
        : opForm.type === 'payment'
          ? 'تم تسجيل الدفعة المالية وتحديث رصيد المورد بنجاح.'
          : 'تم تسجيل مرتجع البضاعة وتحديث الرصيد بنجاح.'
    );
  };

  const handleExportMasterPurchasesCsv = () => {
    downloadCsv(
      `supplier_purchases_ledger_${todayIso()}.csv`,
      ['التاريخ', 'المورد', 'رقم المرجع', 'النوع', 'طريقة الدفع', 'البيان', `المبلغ (${currencySymbol})`],
      filteredMasterTransactions.map((tx) => [
        tx.date,
        tx.supplierDisplayName,
        tx.referenceNumber,
        tx.type === 'purchase' ? 'فاتورة شراء' : tx.type === 'payment' ? 'سداد مالي' : 'مرتجع بضاعة',
        tx.paymentMethod ? PAYMENT_METHOD_LABELS[tx.paymentMethod] : 'على الحساب',
        tx.description,
        convertFromIls(tx.amount),
      ])
    );
  };

  const handleExportStatementCsv = () => {
    if (!selectedSupplier) return;
    downloadCsv(
      `supplier_statement_${selectedSupplier.companyName || selectedSupplier.name}_${todayIso()}.csv`,
      [
        'التاريخ',
        'المرجع',
        'النوع',
        'طريقة الدفع',
        'البيان',
        `دائن - مشتريات (${currencySymbol})`,
        `مدين - سداد/مرتجع (${currencySymbol})`,
        `الرصيد التراكمي (${currencySymbol})`,
      ],
      statementData.rows.map((r) => [
        r.date,
        r.referenceNumber,
        r.type === 'purchase' ? 'فاتورة شراء' : r.type === 'payment' ? 'سداد مالي' : 'مرتجع',
        r.paymentMethod ? PAYMENT_METHOD_LABELS[r.paymentMethod] : '—',
        r.description,
        convertFromIls(r.creditAmount),
        convertFromIls(r.debitAmount),
        convertFromIls(r.runningBalance),
      ])
    );
  };

  const statementWhatsAppText = useMemo(() => {
    if (!selectedSupplier) return '';
    const recentLines = statementData.rows
      .slice(-5)
      .map(
        (r) =>
          `• ${r.date} | ${r.referenceNumber}: ${r.type === 'purchase' ? 'شراء' : r.type === 'payment' ? 'سداد' : 'مرتجع'} ${formatMoney(r.amount)}`
      )
      .join('\n');
    return [
      `*${settings.companyNameAr}*`,
      `كشف حساب مورد: ${selectedSupplier.companyName || selectedSupplier.name}`,
      `إجمالي المشتريات: ${formatMoney(statementData.totalPurchases)}`,
      `إجمالي المدفوعات والمرتجع: ${formatMoney(statementData.totalPaymentsAndReturns)}`,
      `*الرصيد الصافي الحالي: ${formatMoney(selectedSupplier.balance)}*`,
      recentLines ? `\nآخر الحركات:\n${recentLines}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }, [selectedSupplier, statementData, settings.companyNameAr, formatMoney]);

  return (
    <div className="space-y-5">
      {statusNotice && (
        <div className="no-print bg-emerald-950/85 border border-emerald-500/40 text-emerald-200 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400" />
            {statusNotice}
          </span>
          <button type="button" onClick={() => setStatusNotice(null)} className="text-emerald-300 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {/* Main Content (Hidden during Statement print when statement modal is open) */}
      <div className={`space-y-5 ${selectedSupplier ? 'no-print' : ''}`}>
        {/* Header & Primary Actions */}
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Truck className="w-5 h-5 text-amber-400" />
              إدارة الموردين والمشتريات وكشوفات الحساب
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              دليل الموردين، فواتير المشتريات اليومية (مع تحديث المستودع والشيكات الصادرة تلقائياً)، وكشوفات الحساب.
            </p>
          </div>

          {canManageSuppliers && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleOpenOpModal('purchase')}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-1.5 whitespace-nowrap"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                + فاتورة شراء من مورد
              </button>
              <button
                type="button"
                onClick={() => handleOpenOpModal('payment')}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow transition flex items-center gap-1.5 whitespace-nowrap"
              >
                <Wallet className="w-4 h-4 shrink-0" />
                تسجيل دفعة لمورد
              </button>
              <button
                type="button"
                onClick={() => handleOpenAddGoodForSupplier()}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 font-bold text-xs transition flex items-center gap-1.5 whitespace-nowrap"
              >
                <PackagePlus className="w-4 h-4 shrink-0" />
                تسعير بضاعة
              </button>
              <button
                type="button"
                onClick={handleOpenAddSup}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 font-bold text-xs transition flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                مورد جديد
              </button>
            </div>
          )}
        </div>

        {/* Sub-view Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800">
            <button
              type="button"
              onClick={() => setInnerView('directory')}
              style={innerView === 'directory' ? { color: 'var(--t-on-accent)' } : undefined}
              className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
                innerView === 'directory'
                  ? ''
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {innerView === 'directory' && (
                <motion.span
                  layoutId="suppliers-subtab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-amber-500 shadow-sm"
                />
              )}
              <Building2 className="relative z-10 w-4 h-4" />
              <span className="relative z-10 tabular-nums">
                الموردين وبضائعهم وأرصدتهم ({mergedSuppliers.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setInnerView('purchases')}
              style={innerView === 'purchases' ? { color: 'var(--t-on-accent)' } : undefined}
              className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
                innerView === 'purchases'
                  ? ''
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {innerView === 'purchases' && (
                <motion.span
                  layoutId="suppliers-subtab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-amber-500 shadow-sm"
                />
              )}
              <Receipt className="relative z-10 w-4 h-4" />
              <span className="relative z-10 tabular-nums">
                قائمة المشتريات والمدفوعات ({allTransactions.length})
              </span>
            </button>
          </div>
        </div>

        {/* Directory View */}
        {innerView === 'directory' && (
          <>
            {/* Summary KPIs Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5">
                <span className="text-[11px] text-slate-400 block">عدد الموردين المسجلين</span>
                <strong className="text-xl font-black text-white font-mono tabular-nums">
                  {summaryStats.totalSuppliers}
                </strong>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5">
                <span className="text-[11px] text-slate-400 block">إجمالي المستحقات للموردين</span>
                <strong className="text-xl font-black text-amber-400 font-mono tabular-nums">
                  {formatMoney(summaryStats.totalPayable)}
                </strong>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5">
                <span className="text-[11px] text-slate-400 block">إجمالي المشتريات المسجلة</span>
                <strong className="text-xl font-black text-sky-400 font-mono tabular-nums">
                  {formatMoney(summaryStats.totalPurchases)}
                </strong>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5">
                <span className="text-[11px] text-slate-400 block">بضائع تقبل الشيكات</span>
                <strong className="text-xl font-black text-emerald-400 font-mono tabular-nums">
                  {summaryStats.chequeGoods}
                </strong>
              </div>
            </div>

            {/* Search & Filter Bar */}
            <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between bg-slate-900/80 border border-slate-800 rounded-2xl p-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث باسم الشركة أو المورد أو الهاتف أو العنوان أو البضاعة..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex bg-slate-950 border border-slate-800 rounded-xl p-0.5">
                  {(
                    [
                      { id: 'all', label: 'الكل' },
                      { id: 'active', label: 'نشط' },
                      { id: 'archived', label: 'مؤرشف' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setStatusFilter(st.id)}
                      className={`px-2.5 py-1 rounded-lg font-bold transition whitespace-nowrap ${
                        statusFilter === st.id
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
                {(
                  [
                    { id: 'all', label: 'جميع الشروط' },
                    { id: 'cheque', label: 'يقبل شيكات' },
                    { id: 'cash', label: 'كاش فقط' },
                    { id: 'credit', label: 'ذمم / آجل' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTermFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl font-bold transition whitespace-nowrap ${
                      termFilter === f.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Suppliers Grid */}
            {filteredSuppliers.length === 0 ? (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
                لا توجد نتائج مطابقة للبحث أو التصفية الحالية.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {filteredSuppliers.map((sup) => {
                  const linkedCatalogGoods = catalog.filter((eq) =>
                    eq.suppliers.some((sp) => sp.supplierId === sup.id)
                  );
                  const erpProducts = products.filter(
                    (p) =>
                      p.supplierId === sup.id ||
                      p.supplierName === sup.name ||
                      p.supplierName === sup.companyName
                  );
                  const totalSupStockValue = erpProducts.reduce(
                    (sum, p) => sum + (p.supplierPrice || p.costPrice) * Math.max(0, p.stockQty),
                    0
                  );
                  const supStatus = sup.status || 'active';
                  const isArchived = supStatus === 'archived';
                  const isDebt = sup.balance > 0;
                  const isCredit = sup.balance < 0;
                  const showWarehouseList = expandedWarehouseSupId === sup.id;

                  return (
                    <div
                      key={sup.id}
                      className={`bg-slate-900/95 rounded-2xl border p-5 shadow-lg flex flex-col justify-between transition space-y-4 ${
                        isArchived
                          ? 'border-slate-800/70 opacity-85'
                          : 'border-slate-800 hover:border-amber-500/40'
                      }`}
                    >
                      {/* Top Info */}
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                              <span
                                className={`font-bold ${
                                  isArchived ? 'text-slate-400' : 'text-emerald-400'
                                }`}
                              >
                                {isArchived ? 'مؤرشف' : 'نشط'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-bold ${
                                  sup.paymentTerm === 'cash'
                                    ? 'text-red-400'
                                    : sup.paymentTerm === 'cheque'
                                      ? 'text-emerald-400'
                                      : 'text-sky-400'
                                }`}
                              >
                                {sup.paymentTerm === 'cash'
                                  ? 'كاش فقط'
                                  : sup.paymentTerm === 'cheque'
                                    ? `شيكات (${sup.paymentDays || 60} يوم)`
                                    : `آجل (${sup.paymentDays || 30} يوم)`}
                              </span>
                            </div>
                            <h3 className="font-black text-white text-base flex items-center gap-1.5">
                              <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
                              <span className="truncate">{sup.companyName || sup.name}</span>
                            </h3>
                            <p className="text-xs text-amber-300 font-semibold flex items-center gap-1.5">
                              <UserCheck className="w-3.5 h-3.5 shrink-0" />
                              جهة الاتصال: {sup.contactPerson}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {canManageSuppliers && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditSup(sup)}
                                  className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 transition"
                                  title="تعديل بيانات المورد"
                                >
                                  <Edit3 className="w-4 h-4 text-amber-400" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleSupplierArchive(sup)}
                                  className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 transition"
                                  title={isArchived ? 'إعادة تفعيل المورد' : 'أرشفة المورد'}
                                >
                                  {isArchived ? (
                                    <ArchiveRestore className="w-4 h-4 text-emerald-400" />
                                  ) : (
                                    <Archive className="w-4 h-4 text-slate-300" />
                                  )}
                                </button>
                              </>
                            )}
                            {canDeleteSuppliers &&
                              onDeleteSupplier &&
                              (confirmDeleteId === sup.id ? (
                                <div className="flex items-center gap-1 bg-red-950/70 border border-red-500/40 rounded-lg px-2 py-1 text-[10px]">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeleteSupplier(sup.id);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="text-red-300 font-bold hover:text-white whitespace-nowrap"
                                  >
                                    تأكيد الحذف
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-slate-400 hover:text-white mr-1"
                                  >
                                    ✕
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(sup.id)}
                                  className="p-2 rounded-lg bg-slate-800 text-red-400 hover:bg-red-500/20 transition"
                                  title="حذف المورد (Super Admin فقط)"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              ))}
                          </div>
                        </div>

                        {/* Contact, Address & Notes */}
                        <div className="space-y-1.5 text-xs text-slate-300 pt-2 border-t border-slate-800">
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            {sup.phone && (
                              <span className="flex items-center gap-1.5 font-mono">
                                <Phone className="w-3.5 h-3.5 text-amber-400 shrink-0" /> {sup.phone}
                              </span>
                            )}
                            {sup.email && (
                              <span className="flex items-center gap-1.5">
                                <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" /> {sup.email}
                              </span>
                            )}
                            <span className="flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />{' '}
                              {sup.address || sup.country}
                            </span>
                          </div>
                          {sup.notes && (
                            <p className="text-[11px] text-slate-400 flex items-start gap-1.5 leading-relaxed">
                              <StickyNote className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                              <span>{sup.notes}</span>
                            </p>
                          )}
                        </div>

                        {/* Supplier Inventory Metrics */}
                        <div className="grid grid-cols-2 gap-2.5 bg-slate-950/75 border border-slate-800 rounded-xl p-3 text-xs">
                          <div>
                            <span className="text-[11px] text-slate-400 block">عدد المنتجات بالمستودع</span>
                            <strong className="text-base font-black text-white font-mono tabular-nums">
                              {erpProducts.length} صنف
                            </strong>
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-400 block">إجمالي قيمة المخزون</span>
                            <strong className="text-base font-black text-emerald-400 font-mono tabular-nums">
                              {formatMoney(totalSupStockValue)}
                            </strong>
                          </div>
                        </div>

                        {/* Quick Jump Actions */}
                        <div className="flex flex-wrap items-center gap-2">
                          {onViewSupplierProducts && (
                            <button
                              type="button"
                              onClick={() => onViewSupplierProducts(sup)}
                              className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                            >
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              <span>عرض المنتجات ({erpProducts.length})</span>
                            </button>
                          )}
                          {canEditProducts && onAddProductForSupplier && (
                            <button
                              type="button"
                              onClick={() => onAddProductForSupplier(sup)}
                              className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                            >
                              <PackagePlus className="w-3.5 h-3.5 shrink-0" />
                              <span>إضافة منتج للمستودع</span>
                            </button>
                          )}
                        </div>

                        {/* Clean Linked Goods List */}
                        <div className="bg-slate-950/70 rounded-xl border border-slate-800 p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-white">
                              البضائع والأسعار المعتمدة ({linkedCatalogGoods.length})
                            </span>
                            {canManageSuppliers && (
                              <button
                                type="button"
                                onClick={() => handleOpenAddGoodForSupplier(sup.id)}
                                className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 whitespace-nowrap"
                              >
                                <Plus className="w-3 h-3" /> ربط / إضافة بضاعة
                              </button>
                            )}
                          </div>

                          {linkedCatalogGoods.length === 0 ? (
                            <p className="text-[11px] text-slate-400 py-2 text-center">
                              لا توجد بضائع مربوطة في كتالوج العقود بعد.
                            </p>
                          ) : (
                            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                              {linkedCatalogGoods.map((eq) => {
                                const sp = eq.suppliers.find((x) => x.supplierId === sup.id);
                                if (!sp) return null;
                                const goodKey = `${eq.id}:${sup.id}`;
                                const isEditingRow = editingGoodKey === goodKey;

                                return (
                                  <div
                                    key={eq.id}
                                    className="bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs space-y-2"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="min-w-0 flex-1">
                                        <span className="text-[10px] text-amber-400 font-semibold block">
                                          {eq.category}
                                        </span>
                                        <div className="font-bold text-white leading-snug truncate" title={eq.name}>
                                          {eq.name}
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <span className="font-mono tabular-nums font-black text-amber-300 bg-slate-950 px-2 py-0.5 rounded-lg border border-slate-800">
                                          {sp.cost.toLocaleString('en-US')} {sym}
                                        </span>
                                        <span
                                          className={`text-[10px] font-bold ${
                                            sp.term === 'cash'
                                              ? 'text-red-400'
                                              : sp.term === 'cheque'
                                                ? 'text-emerald-400'
                                                : 'text-sky-400'
                                          }`}
                                        >
                                          {sp.term === 'cash'
                                            ? 'كاش'
                                            : sp.term === 'cheque'
                                              ? `شيك ${sp.days}ي`
                                              : `آجل ${sp.days}ي`}
                                        </span>
                                        {canManageSuppliers && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => setEditingGoodKey(isEditingRow ? null : goodKey)}
                                              className="p-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                                              title={isEditingRow ? 'إنهاء التعديل' : 'تعديل السعر والشروط'}
                                            >
                                              {isEditingRow ? (
                                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                              ) : (
                                                <Edit3 className="w-3.5 h-3.5" />
                                              )}
                                            </button>
                                            {onRemoveGoodFromSupplier && (
                                              <button
                                                type="button"
                                                onClick={() => onRemoveGoodFromSupplier(eq.id, sup.id)}
                                                className="p-1 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20"
                                                title="فك ارتباط البضاعة بهذا المورد"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    </div>

                                    {isEditingRow && canManageSuppliers && (
                                      <div className="flex flex-wrap items-center gap-2 text-[11px] pt-2 border-t border-slate-800">
                                        <label className="text-slate-400">السعر ({sym}):</label>
                                        <input
                                          type="number"
                                          step="any"
                                          value={sp.cost}
                                          onChange={(e) =>
                                            onUpdateGoodSupplierTerms(
                                              eq.id,
                                              sup.id,
                                              parseFloat(e.target.value) || 0,
                                              sp.term,
                                              sp.days
                                            )
                                          }
                                          className="w-20 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-center"
                                        />

                                        <select
                                          value={sp.term}
                                          onChange={(e) => {
                                            const nextTerm = e.target.value as PaymentTermType;
                                            onUpdateGoodSupplierTerms(
                                              eq.id,
                                              sup.id,
                                              sp.cost,
                                              nextTerm,
                                              nextTerm === 'cash' ? 0 : sp.days || 60
                                            );
                                          }}
                                          className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
                                        >
                                          <option value="cheque">يقبل شيك</option>
                                          <option value="cash">كاش فقط</option>
                                          <option value="credit">آجل</option>
                                        </select>

                                        {sp.term !== 'cash' && (
                                          <div className="flex items-center gap-1">
                                            <span className="text-slate-400">أيام:</span>
                                            <input
                                              type="number"
                                              min={0}
                                              value={sp.days}
                                              onChange={(e) =>
                                                onUpdateGoodSupplierTerms(
                                                  eq.id,
                                                  sup.id,
                                                  sp.cost,
                                                  sp.term,
                                                  parseInt(e.target.value, 10) || 0
                                                )
                                              }
                                              className="w-16 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white text-center font-mono"
                                            />
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Expandable Warehouse Products linked to this supplier */}
                          {erpProducts.length > 0 && (
                            <div className="pt-1 border-t border-slate-800/80">
                              <button
                                type="button"
                                onClick={() => setExpandedWarehouseSupId(showWarehouseList ? null : sup.id)}
                                className="text-[11px] text-sky-400 hover:text-sky-300 font-semibold flex items-center gap-1.5"
                              >
                                <Package className="w-3.5 h-3.5" />
                                {showWarehouseList
                                  ? `إخفاء أصناف المستودع (${erpProducts.length})`
                                  : `عرض أصناف المستودع المرتبطة (${erpProducts.length})`}
                              </button>
                              {showWarehouseList && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {erpProducts.map((p) => (
                                    <span
                                      key={p.id}
                                      className="text-[10px] px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
                                    >
                                      {p.name} • مخزون: {p.stockQty} ({formatMoney(p.supplierPrice || p.costPrice)})
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Balance & Quick Operational Actions */}
                      <div className="space-y-3 pt-2 border-t border-slate-800">
                        <div
                          className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                            isDebt
                              ? 'bg-amber-950/30 border-amber-500/30 text-amber-400'
                              : isCredit
                                ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-400'
                                : 'bg-slate-950/50 border-slate-800 text-slate-400'
                          }`}
                        >
                          <span>رصيد المورد (الذمم الدائنة):</span>
                          <span className="font-bold font-mono tabular-nums text-sm">
                            {isDebt
                              ? `له مستحق: ${formatMoney(sup.balance)}`
                              : isCredit
                                ? `عليه للشركة: ${formatMoney(Math.abs(sup.balance))}`
                                : `خالص (${formatMoney(0)})`}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {canManageSuppliers ? (
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenOpModal('purchase', sup.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                              >
                                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                                + فاتورة شراء
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenOpModal('payment', sup.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                              >
                                <Wallet className="w-3.5 h-3.5 shrink-0" />
                                تسجيل سداد
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-500">عرض الموردين</span>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setStmtFromDate('');
                              setStmtToDate('');
                              setSelectedSupplierId(sup.id);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 text-amber-400 hover:bg-slate-700 text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            كشف الحساب ({(sup.transactions || []).length})
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Master Purchases & Payments Ledger View */}
        {innerView === 'purchases' && (
          <div className="space-y-4">
            {/* Master KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
                <span className="text-[11px] text-slate-400 block">إجمالي فواتير المشتريات</span>
                <strong className="text-xl font-black text-sky-400 font-mono tabular-nums">
                  {formatMoney(masterStats.purchasesTotal)}
                </strong>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
                <span className="text-[11px] text-slate-400 block">إجمالي المدفوعات للموردين</span>
                <strong className="text-xl font-black text-emerald-400 font-mono tabular-nums">
                  {formatMoney(masterStats.paymentsTotal)}
                </strong>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
                <span className="text-[11px] text-slate-400 block">إجمالي المرتجعات</span>
                <strong className="text-xl font-black text-purple-400 font-mono tabular-nums">
                  {formatMoney(masterStats.returnsTotal)}
                </strong>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
                <span className="text-[11px] text-slate-400 block">الرصيد القائم المستحق للموردين</span>
                <strong className="text-xl font-black text-amber-400 font-mono tabular-nums">
                  {formatMoney(masterStats.totalPayable)}
                </strong>
              </div>
            </div>

            {/* Filters Bar */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center gap-3 text-xs">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={purSearch}
                  onChange={(e) => setPurSearch(e.target.value)}
                  placeholder="بحث برقم الفاتورة أو اسم المورد أو الصنف..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <select
                value={purSupplierFilter}
                onChange={(e) => setPurSupplierFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="all">جميع الموردين</option>
                {mergedSuppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.companyName || s.name}
                  </option>
                ))}
              </select>

              <select
                value={purTypeFilter}
                onChange={(e) => setPurTypeFilter(e.target.value as 'all' | 'purchase' | 'payment' | 'return')}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="all">جميع الحركات</option>
                <option value="purchase">فواتير مشتريات فقط</option>
                <option value="payment">دفعات سداد فقط</option>
                <option value="return">مرتجعات فقط</option>
              </select>

              <input
                type="date"
                value={purFromDate}
                onChange={(e) => setPurFromDate(e.target.value)}
                aria-label="من تاريخ"
                className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-white font-mono"
              />
              <input
                type="date"
                value={purToDate}
                onChange={(e) => setPurToDate(e.target.value)}
                aria-label="إلى تاريخ"
                className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-white font-mono"
              />

              <button
                type="button"
                onClick={handleExportMasterPurchasesCsv}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 font-bold flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                تصدير CSV
              </button>
            </div>

            {/* Master Table */}
            <div className="bg-slate-900/95 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="p-3.5">التاريخ</th>
                      <th className="p-3.5">رقم المرجع / الفاتورة</th>
                      <th className="p-3.5">المورد / الشركة</th>
                      <th className="p-3.5">النوع</th>
                      <th className="p-3.5">طريقة الدفع</th>
                      <th className="p-3.5">البيان والأصناف</th>
                      <th className="p-3.5 text-left">المبلغ ({currencySymbol})</th>
                      <th className="p-3.5 text-center">الكشف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredMasterTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-slate-400">
                          لا توجد فواتير مشتريات أو مدفوعات مطابقة. اضغط «+ فاتورة شراء من مورد» لتسجيل أول فاتورة.
                        </td>
                      </tr>
                    ) : (
                      filteredMasterTransactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-800/40">
                          <td className="p-3.5 font-mono text-slate-400 whitespace-nowrap">{tx.date}</td>
                          <td className="p-3.5 font-mono font-bold text-amber-400 whitespace-nowrap">
                            {tx.referenceNumber}
                          </td>
                          <td className="p-3.5 font-bold text-white">{tx.supplierDisplayName}</td>
                          <td className="p-3.5 whitespace-nowrap">
                            <span
                              className={`font-bold ${
                                tx.type === 'purchase'
                                  ? 'text-sky-400'
                                  : tx.type === 'payment'
                                    ? 'text-emerald-400'
                                    : 'text-purple-400'
                              }`}
                            >
                              {tx.type === 'purchase'
                                ? 'فاتورة مشتريات'
                                : tx.type === 'payment'
                                  ? 'دفعة سداد'
                                  : 'مرتجع بضاعة'}
                            </span>
                          </td>
                          <td className="p-3.5 text-slate-300">
                            {tx.paymentMethod ? PAYMENT_METHOD_LABELS[tx.paymentMethod] : 'آجل / على الحساب'}
                            {tx.checkNumber ? ` (#${tx.checkNumber})` : ''}
                          </td>
                          <td className="p-3.5">
                            <div className="text-white font-medium">{tx.description}</div>
                            {tx.items && tx.items.length > 0 && (
                              <div className="text-[11px] text-slate-400 mt-1">
                                {tx.items
                                  .map((it) => `${it.name} (${it.qty} × ${formatMoney(it.unitCost)})`)
                                  .join(' • ')}
                              </div>
                            )}
                          </td>
                          <td className="p-3.5 text-left font-mono tabular-nums font-bold text-white whitespace-nowrap">
                            {formatMoney(tx.amount)}
                          </td>
                          <td className="p-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => setSelectedSupplierId(tx.supplierId)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold"
                            >
                              كشف حساب
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Supplier Modal */}
      {isSupModalOpen && canManageSuppliers && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto no-print">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">
                {editingSupplier ? 'تعديل بيانات المورد والشركة' : 'إضافة مورد وشركة جديدة'}
              </h3>
              <button onClick={() => setIsSupModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSupplier} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم المورد / الشركة *</label>
                <input
                  type="text"
                  required
                  value={supForm.companyName}
                  onChange={(e) => setSupForm({ ...supForm, companyName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="مثال: ما تحت الشمس (التلاحمة)"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">جهة الاتصال (الشخص المسؤول) *</label>
                  <input
                    type="text"
                    required
                    value={supForm.contactPerson}
                    onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    placeholder="مثال: أ. سامر الجعبري"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الحالة</label>
                  <select
                    value={supForm.status}
                    onChange={(e) => setSupForm({ ...supForm, status: e.target.value as 'active' | 'archived' })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="active">نشط</option>
                    <option value="archived">مؤرشف</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">رقم الهاتف *</label>
                  <input
                    type="text"
                    required
                    value={supForm.phone}
                    onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                    placeholder="059xxxxxxx"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">العنوان / المدينة</label>
                  <input
                    type="text"
                    required
                    value={supForm.address}
                    onChange={(e) =>
                      setSupForm({ ...supForm, address: e.target.value, country: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    placeholder="فلسطين - الخليل"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">البريد الإلكتروني (اختياري)</label>
                  <input
                    type="email"
                    value={supForm.email}
                    onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    placeholder="info@supplier.ps"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الرصيد الافتتاحي ({currencySymbol})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={supForm.balance}
                    onChange={(e) => setSupForm({ ...supForm, balance: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">شروط الدفع الافتراضية</label>
                  <select
                    value={supForm.paymentTerm}
                    onChange={(e) => setSupForm({ ...supForm, paymentTerm: e.target.value as PaymentTermType })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="cheque">يقبل شيكات</option>
                    <option value="cash">كاش فقط</option>
                    <option value="credit">ذمم / آجل</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">مدة الأجل (أيام)</label>
                  <input
                    type="number"
                    min={0}
                    disabled={supForm.paymentTerm === 'cash'}
                    value={supForm.paymentTerm === 'cash' ? 0 : supForm.paymentDays}
                    onChange={(e) => setSupForm({ ...supForm, paymentDays: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">ملاحظات (اختياري)</label>
                <textarea
                  rows={2}
                  value={supForm.notes}
                  onChange={(e) => setSupForm({ ...supForm, notes: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="تفاصيل الشحن أو الوكالة أو ملاحظات التعامل..."
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSupModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
                >
                  حفظ المورد
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Good / Price Modal */}
      {isAddGoodModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto no-print">
          <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <PackagePlus className="w-5 h-5 text-emerald-400" />
                إضافة بضاعة وسعرها لمورد
              </h3>
              <button onClick={() => setIsAddGoodModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGood} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">المورد والشركة *</label>
                <select
                  required
                  value={goodForm.supplierId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    const chosen = mergedSuppliers.find((s) => s.id === nextId);
                    setGoodForm({
                      ...goodForm,
                      supplierId: nextId,
                      term: chosen?.paymentTerm || goodForm.term,
                      days: chosen?.paymentTerm === 'cash' ? 0 : chosen?.paymentDays ?? goodForm.days,
                    });
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  {mergedSuppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.companyName} — ({s.contactPerson})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setGoodForm({ ...goodForm, mode: 'new' })}
                  className={`py-2 rounded-xl font-bold border transition ${
                    goodForm.mode === 'new'
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700'
                  }`}
                >
                  إضافة صنف بضاعة جديد
                </button>
                <button
                  type="button"
                  onClick={() => setGoodForm({ ...goodForm, mode: 'existing' })}
                  className={`py-2 rounded-xl font-bold border transition ${
                    goodForm.mode === 'existing'
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700'
                  }`}
                >
                  ربط بصنف من الكتالوج
                </button>
              </div>

              {goodForm.mode === 'existing' ? (
                <div>
                  <label className="block text-slate-300 font-medium mb-1">اختر الصنف من الكتالوج</label>
                  <select
                    value={goodForm.existingEqId}
                    onChange={(e) => setGoodForm({ ...goodForm, existingEqId: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    {catalog.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.category}: {eq.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 font-medium mb-1">فئة البضاعة</label>
                      <select
                        value={goodForm.category}
                        onChange={(e) => setGoodForm({ ...goodForm, category: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                      >
                        {EQUIPMENT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-300 font-medium mb-1">الكفالة</label>
                      <input
                        type="text"
                        value={goodForm.warranty}
                        onChange={(e) => setGoodForm({ ...goodForm, warranty: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                        placeholder="مثال: 5 سنوات"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-300 font-medium mb-1">اسم الصنف والمواصفات *</label>
                    <input
                      type="text"
                      required
                      value={goodForm.name}
                      onChange={(e) => setGoodForm({ ...goodForm, name: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                      placeholder="مثال: لوح شمسي Jinko 720W أو عاكس Deye 8kW"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 font-medium mb-1">نوع القدرة</label>
                      <select
                        value={goodForm.powerType}
                        onChange={(e) => {
                          const pt = e.target.value as PowerType;
                          setGoodForm({
                            ...goodForm,
                            powerType: pt,
                            power: pt === 'none' ? 0 : pt === 'solar_w' ? 720 : pt === 'inverter_kw' ? 12 : 3,
                          });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                      >
                        <option value="none">بدون قدرة إنتاجية</option>
                        <option value="solar_w">لوح شمسي (واط W)</option>
                        <option value="inverter_kw">عاكس (كيلوواط kW)</option>
                        <option value="wind_kw">توربين رياح (كيلوواط kW)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-300 font-medium mb-1">قيمة القدرة</label>
                      <input
                        type="number"
                        min={0}
                        disabled={goodForm.powerType === 'none'}
                        value={goodForm.power}
                        onChange={(e) => setGoodForm({ ...goodForm, power: Number(e.target.value) })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white disabled:opacity-50"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-800">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">سعر التكلفة ({sym})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={goodForm.cost}
                    onChange={(e) => setGoodForm({ ...goodForm, cost: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-400 font-bold font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">دفع هذا الصنف</label>
                  <select
                    value={goodForm.term}
                    onChange={(e) => setGoodForm({ ...goodForm, term: e.target.value as PaymentTermType })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="cheque">يقبل شيكات</option>
                    <option value="cash">كاش فقط</option>
                    <option value="credit">آجل / ذمم</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">أيام الشيك/الأجل</label>
                  <input
                    type="number"
                    min={0}
                    disabled={goodForm.term === 'cash'}
                    value={goodForm.term === 'cash' ? 0 : goodForm.days}
                    onChange={(e) => setGoodForm({ ...goodForm, days: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white disabled:opacity-50 font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setIsAddGoodModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                >
                  حفظ البضاعة والسعر
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Purchase / Payment / Return Operation Modal */}
      {isOpModalOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto no-print">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-amber-400" />
                {opForm.type === 'purchase'
                  ? 'تسجيل فاتورة مشتريات من مورد'
                  : opForm.type === 'payment'
                    ? 'تسجيل دفعة سداد لمورد'
                    : 'تسجيل مرتجع بضاعة لمورد'}
              </h3>
              <button onClick={() => setIsOpModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveOperation} className="space-y-4 text-xs">
              {/* Operation Type Switcher */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'purchase', label: 'فاتورة مشتريات بضاعة' },
                    { id: 'payment', label: 'دفعة سداد مالي' },
                    { id: 'return', label: 'مرتجع بضاعة لمورد' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      const prefix = t.id === 'purchase' ? 'PUR' : t.id === 'payment' ? 'PAY' : 'RET';
                      setOpForm((prev) => ({
                        ...prev,
                        type: t.id,
                        referenceNumber: `${prefix}-${Math.floor(1000 + Math.random() * 8999)}`,
                        paymentMethod: t.id === 'payment' && prev.paymentMethod === 'credit' ? 'cash' : prev.paymentMethod,
                      }));
                    }}
                    className={`py-2.5 px-3 rounded-xl font-bold border transition ${
                      opForm.type === t.id
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-slate-300 font-medium mb-1">المورد / الشركة *</label>
                  <select
                    required
                    value={opForm.supplierId}
                    onChange={(e) => setOpForm({ ...opForm, supplierId: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    {mergedSuppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName || s.name} — الرصيد: {formatMoney(s.balance)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">تاريخ الحركة</label>
                  <input
                    type="date"
                    required
                    value={opForm.date}
                    onChange={(e) => setOpForm({ ...opForm, date: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">رقم الفاتورة / المرجع *</label>
                  <input
                    type="text"
                    required
                    value={opForm.referenceNumber}
                    onChange={(e) => setOpForm({ ...opForm, referenceNumber: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">طريقة الدفع / التسوية</label>
                  <select
                    value={opForm.paymentMethod}
                    onChange={(e) => setOpForm({ ...opForm, paymentMethod: e.target.value as SupplierPaymentMethod })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    {opForm.type !== 'payment' && <option value="credit">آجل / على الحساب (يزيد ذمة المورد)</option>}
                    <option value="cash">نقدي من الصندوق (كاش)</option>
                    <option value="bank_transfer">تحويل بنكي</option>
                    <option value="cheque">شيك بنكي صادر للمورد</option>
                  </select>
                </div>
              </div>

              {/* Cheque extra details */}
              {opForm.paymentMethod === 'cheque' && (
                <div className="bg-slate-950/70 border border-amber-500/30 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-300 font-medium mb-1">رقم الشيك الصادر *</label>
                    <input
                      type="text"
                      required
                      value={opForm.checkNumber}
                      onChange={(e) => setOpForm({ ...opForm, checkNumber: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-medium mb-1">البنك المسحوب عليه *</label>
                    <input
                      type="text"
                      required
                      value={opForm.bankName}
                      onChange={(e) => setOpForm({ ...opForm, bankName: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-medium mb-1">تاريخ استحقاق الشيك *</label>
                    <input
                      type="date"
                      required
                      value={opForm.dueDate}
                      onChange={(e) => setOpForm({ ...opForm, dueDate: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                  <p className="sm:col-span-3 text-[11px] text-amber-300">
                    سيُدرج هذا الشيك تلقائياً في سجل «الشيكات الصادرة للموردين»، وعند صرفه من البنك يُخصم من رصيد المورد.
                  </p>
                </div>
              )}

              {/* Itemized Lines Builder for Purchase / Return */}
              {opForm.type !== 'payment' && (
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-amber-400">
                      أصناف الفاتورة ({opItems.length} بند) — اختياري لتحديث المستودع آلياً
                    </span>
                    <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={opForm.updateWarehouseStock}
                        onChange={(e) => setOpForm({ ...opForm, updateWarehouseStock: e.target.checked })}
                        className="accent-amber-500"
                      />
                      تحديث كمية المخزون في المستودع تلقائياً
                    </label>
                  </div>

                  {/* Line Adder */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] text-slate-400 mb-1">مصدر الصنف</label>
                      <select
                        value={pickerSource}
                        onChange={(e) => setPickerSource(e.target.value as 'warehouse' | 'catalog' | 'custom')}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white"
                      >
                        <option value="warehouse">من المستودع</option>
                        <option value="catalog">من كتالوج المعدات والأسعار</option>
                        <option value="custom">صنف / بند حر</option>
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[10px] text-slate-400 mb-1">الصنف</label>
                      {pickerSource === 'warehouse' ? (
                        <select
                          value={pickedWarehouseId}
                          onChange={(e) => handlePickerProductChange(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (مخزون: {p.stockQty})
                            </option>
                          ))}
                        </select>
                      ) : pickerSource === 'catalog' ? (
                        <select
                          value={pickedCatalogId}
                          onChange={(e) => handlePickerCatalogChange(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white"
                        >
                          {catalog.map((eq) => (
                            <option key={eq.id} value={eq.id}>
                              {eq.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={customLineName}
                          onChange={(e) => setCustomLineName(e.target.value)}
                          placeholder="اسم البضاعة أو المصروف..."
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white"
                        />
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-1">الكمية</label>
                      <input
                        type="number"
                        min={1}
                        value={pickerQty}
                        onChange={(e) => setPickerQty(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white text-center font-mono"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-1">تكلفة الوحدة ({currencySymbol})</label>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={pickerCostDisplay}
                        onChange={(e) => setPickerCostDisplay(Number(e.target.value) || 0)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-white text-center font-mono"
                      />
                    </div>

                    <div className="sm:col-span-1">
                      <button
                        type="button"
                        onClick={handleAddLineToOp}
                        className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                        title="إضافة بند"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Added Lines Table */}
                  {opItems.length > 0 && (
                    <div className="overflow-x-auto border border-slate-800 rounded-xl">
                      <table className="w-full text-right text-[11px] text-slate-200">
                        <thead className="bg-slate-900 text-slate-400">
                          <tr>
                            <th className="p-2">الصنف</th>
                            <th className="p-2 text-center">الكمية</th>
                            <th className="p-2 text-center">التكلفة ({currencySymbol})</th>
                            <th className="p-2 text-left">الإجمالي</th>
                            <th className="p-2 text-center">حذف</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                          {opItems.map((it, idx) => (
                            <tr key={idx}>
                              <td className="p-2 font-medium text-white">{it.name}</td>
                              <td className="p-2 text-center font-mono">{it.qty}</td>
                              <td className="p-2 text-center font-mono">{it.unitCostDisplay}</td>
                              <td className="p-2 text-left font-mono font-bold text-amber-400">
                                {(it.qty * it.unitCostDisplay).toLocaleString('en-US', { maximumFractionDigits: 2 })}{' '}
                                {currencySymbol}
                              </td>
                              <td className="p-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => setOpItems((prev) => prev.filter((_, i) => i !== idx))}
                                  className="text-red-400 hover:text-red-300"
                                >
                                  <Trash2 className="w-3.5 h-3.5 inline" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    {opForm.type !== 'payment' && opItems.length > 0
                      ? `إجمالي الفاتورة المحسوب (${currencySymbol})`
                      : `المبلغ الإجمالي (${currencySymbol}) *`}
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    readOnly={opForm.type !== 'payment' && opItems.length > 0}
                    value={effectiveOpAmountDisplay}
                    onChange={(e) => setOpForm({ ...opForm, manualAmountDisplay: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-400 font-bold font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">البيان / الملاحظات</label>
                  <input
                    type="text"
                    value={opForm.description}
                    onChange={(e) => setOpForm({ ...opForm, description: e.target.value })}
                    placeholder="يُملأ تلقائياً أو أضف ملاحظة..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsOpModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
                >
                  اعتماد وحفظ العملية
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Statement of Account Modal (Printable A4 + Running Balance + WhatsApp + CSV) */}
      {selectedSupplier && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl p-6 space-y-5 print:max-w-none print:max-h-none print:overflow-visible print:bg-white print:text-slate-950 print:border-0 print:shadow-none print:rounded-none">
            {/* Printable Header */}
            <div className="flex items-center justify-between border-b border-slate-800 print:border-slate-300 pb-4 gap-4">
              <div className="flex items-center gap-3">
                <div className="bg-white rounded-xl p-1 border border-slate-200 shrink-0">
                  <RawafidLogo variant="full" width={84} height={56} customSrc={settings.logoDataUrl || undefined} />
                </div>
                <div>
                  <span className="text-xs text-amber-400 print:text-amber-700 font-bold block">
                    كشف حساب مورد معتمد — {settings.companyNameAr}
                  </span>
                  <h3 className="text-xl font-black text-white print:text-slate-950">
                    {selectedSupplier.companyName || selectedSupplier.name}
                  </h3>
                  <p className="text-xs text-slate-400 print:text-slate-600">
                    المسؤول: {selectedSupplier.contactPerson} • {selectedSupplier.country} • هاتف:{' '}
                    {selectedSupplier.phone || '—'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedSupplierId(null)}
                className="no-print p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-950/70 print:bg-slate-50 p-3.5 rounded-xl border border-slate-800 print:border-slate-300 text-xs">
                <span className="text-slate-400 print:text-slate-600 block">إجمالي المشتريات (له / دائن)</span>
                <strong className="text-lg font-black font-mono tabular-nums text-sky-400 print:text-sky-700">
                  {formatMoney(statementData.totalPurchases)}
                </strong>
              </div>
              <div className="bg-slate-950/70 print:bg-slate-50 p-3.5 rounded-xl border border-slate-800 print:border-slate-300 text-xs">
                <span className="text-slate-400 print:text-slate-600 block">إجمالي المدفوعات والمرتجعات (عليه / مدين)</span>
                <strong className="text-lg font-black font-mono tabular-nums text-emerald-400 print:text-emerald-700">
                  {formatMoney(statementData.totalPaymentsAndReturns)}
                </strong>
              </div>
              <div className="bg-amber-500/10 print:bg-amber-50 p-3.5 rounded-xl border border-amber-500/30 print:border-amber-400 text-xs">
                <span className="text-amber-400 print:text-amber-800 block">الصافي المستحق للمورد حالياً</span>
                <strong className="text-lg font-black font-mono tabular-nums text-amber-400 print:text-amber-900">
                  {formatMoney(selectedSupplier.balance)}
                </strong>
              </div>
            </div>

            {/* Controls & Date Range */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-400 font-semibold">الفترة:</span>
                <input
                  type="date"
                  value={stmtFromDate}
                  onChange={(e) => setStmtFromDate(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono"
                />
                <span className="text-slate-500">إلى</span>
                <input
                  type="date"
                  value={stmtToDate}
                  onChange={(e) => setStmtToDate(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono"
                />
                {(stmtFromDate || stmtToDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStmtFromDate('');
                      setStmtToDate('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300"
                  >
                    الكل
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenOpModal('purchase', selectedSupplier.id)}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> فاتورة شراء
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenOpModal('payment', selectedSupplier.id)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500 flex items-center gap-1"
                >
                  <Wallet className="w-3.5 h-3.5" /> تسجيل دفعة
                </button>
                <button
                  type="button"
                  onClick={handleExportStatementCsv}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 text-amber-400 border border-slate-700 text-xs font-bold hover:bg-slate-700 flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                <a
                  href={buildWhatsAppUrl(selectedSupplier.phone, statementWhatsAppText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> واتساب
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 text-white border border-slate-700 text-xs font-bold hover:bg-slate-700 flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> طباعة الكشف
                </button>
              </div>
            </div>

            {/* Statement Ledger Table */}
            <div className="overflow-x-auto border border-slate-800 print:border-slate-300 rounded-xl">
              <table className="w-full text-right text-xs text-slate-300 print:text-slate-900">
                <thead className="bg-slate-950 print:bg-slate-100 text-slate-400 print:text-slate-700 border-b border-slate-800 print:border-slate-300">
                  <tr>
                    <th className="p-3">التاريخ</th>
                    <th className="p-3">المرجع</th>
                    <th className="p-3">النوع والدفع</th>
                    <th className="p-3">البيان والتفاصيل</th>
                    <th className="p-3 text-left">مشتريات (له)</th>
                    <th className="p-3 text-left">سداد/مرتجع (عليه)</th>
                    <th className="p-3 text-left">الرصيد التراكمي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 print:divide-slate-300">
                  {statementData.rows.length > 0 ? (
                    statementData.rows.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-800/40 print:hover:bg-transparent">
                        <td className="p-3 text-slate-400 print:text-slate-700 font-mono whitespace-nowrap">
                          {tx.date}
                        </td>
                        <td className="p-3 font-mono text-amber-400 print:text-slate-900 font-bold whitespace-nowrap">
                          {tx.referenceNumber}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <div className="font-bold text-white print:text-slate-950">
                            {tx.type === 'purchase'
                              ? 'فاتورة شراء'
                              : tx.type === 'payment'
                                ? 'سداد مالي'
                                : 'مرتجع'}
                          </div>
                          {tx.paymentMethod && (
                            <div className="text-[10px] text-slate-400 print:text-slate-600">
                              {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="text-white print:text-slate-950 font-medium">{tx.description}</div>
                          {tx.items && tx.items.length > 0 && (
                            <div className="text-[10px] text-slate-400 print:text-slate-600 mt-1">
                              {tx.items
                                .map((it) => `${it.name} (${it.qty} × ${formatMoney(it.unitCost)})`)
                                .join(' | ')}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-left font-mono tabular-nums text-sky-400 print:text-sky-800 font-bold">
                          {tx.creditAmount > 0 ? formatMoney(tx.creditAmount) : '—'}
                        </td>
                        <td className="p-3 text-left font-mono tabular-nums text-emerald-400 print:text-emerald-800 font-bold">
                          {tx.debitAmount > 0 ? formatMoney(tx.debitAmount) : '—'}
                        </td>
                        <td className="p-3 text-left font-mono tabular-nums font-black text-amber-300 print:text-slate-950">
                          {formatMoney(tx.runningBalance)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="text-center py-8 text-slate-400">
                        لا توجد حركات مسجلة ضمن الفترة المحددة.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Official Dual Signatures Footer */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 mt-2 border-t border-slate-800 print:border-slate-300 text-xs">
              <div className="border border-slate-800 print:border-slate-300 rounded-xl p-3 bg-slate-950/60 print:bg-slate-50 min-h-[76px]">
                <div className="font-extrabold text-white print:text-slate-950 mb-1">
                  اعتماد المحاسب / الإدارة المالية — {settings.companyNameAr}
                </div>
                <div className="text-[11px] text-slate-400 print:text-slate-600">
                  الاسم والتوقيع: ................................................
                </div>
              </div>
              <div className="border border-slate-800 print:border-slate-300 rounded-xl p-3 bg-slate-950/60 print:bg-slate-50 min-h-[76px]">
                <div className="font-extrabold text-white print:text-slate-950 mb-1">
                  مصادقة وتوقيع المورد / المستلم ({selectedSupplier.companyName || selectedSupplier.name})
                </div>
                <div className="text-[11px] text-slate-400 print:text-slate-600">
                  الختم والتوقيع: ................................................
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
