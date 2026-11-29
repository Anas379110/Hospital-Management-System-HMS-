import type { Invoice } from '../types/billing';

/** Zero patient responsibility is open, never a fabricated payment or terminal status. */
export function openInvoiceWithNoCurrentDue(invoice: Pick<Invoice, 'patientResponsibility' | 'remaining' | 'status'>): boolean {
  return invoice.patientResponsibility === 0 && invoice.remaining === 0 && invoice.status !== 'paid' && invoice.status !== 'cancelled';
}
