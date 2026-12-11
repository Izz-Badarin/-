import { DailySale, Invoice } from '../types';

export function getNextInvoiceNumber(
  dailySales: DailySale[] = [],
  invoices: Invoice[] = [],
  year: number = new Date().getFullYear()
): string {
  const prefix = `INV-${year}-`;
  let maxSeq = 0;

  const extractSeq = (raw?: string) => {
    if (!raw) return;
    const match = raw.match(/INV-\d{4}-(\d+)/i);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  };

  for (const s of dailySales) extractSeq(s.invoiceNumber);
  for (const inv of invoices) extractSeq(inv.invoiceNumber);

  const next = maxSeq + 1;
  return `${prefix}${String(next).padStart(3, '0')}`;
}
