/**
 * Builds an official WhatsApp deep link (https://wa.me/...) normalizing local Palestinian/Jordanian numbers.
 */
export function normalizeWhatsAppPhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return digits.slice(1);
  if (digits.startsWith('00')) return digits.slice(2);
  // Local Palestinian mobile 059... / 056... -> 97059...
  if (/^05[0-9]{8}$/.test(digits)) {
    return `970${digits.slice(1)}`;
  }
  // Local Jordanian mobile 079... / 078... / 077... -> 9627...
  if (/^07[0-9]{8}$/.test(digits)) {
    return `962${digits.slice(1)}`;
  }
  return digits.replace(/^0+/, '');
}

export interface WhatsAppContractTableInfo {
  contractNumber?: string;
  value?: string | number;
  expiryDate?: string;
  clientName?: string;
}

export function formatWhatsAppContractTable(info: WhatsAppContractTableInfo): string {
  const rows: string[] = [];
  if (info.clientName) rows.push(`| العميل | ${info.clientName} |`);
  if (info.contractNumber) rows.push(`| رقم العقد | ${info.contractNumber} |`);
  if (info.value !== undefined && info.value !== '') rows.push(`| القيمة | ${info.value} |`);
  if (info.expiryDate) rows.push(`| تاريخ الانتهاء | ${info.expiryDate} |`);
  if (rows.length === 0) return '';
  return [
    '━━━━━━━━━━━━━━',
    '| البيان | التفاصيل |',
    '|---|---|',
    ...rows,
    '━━━━━━━━━━━━━━',
  ].join('\n');
}

export function buildWhatsAppUrl(
  phone: string | undefined,
  message: string,
  contractInfo?: WhatsAppContractTableInfo
): string {
  const normalized = normalizeWhatsAppPhone(phone);
  const tableBlock = contractInfo ? formatWhatsAppContractTable(contractInfo) : '';
  const combined = tableBlock ? `${message.trim()}\n\n${tableBlock}` : message;
  const encoded = encodeURIComponent(combined);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
