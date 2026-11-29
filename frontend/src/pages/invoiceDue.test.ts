import { describe, expect, it } from 'vitest';
import { openInvoiceWithNoCurrentDue } from './invoiceDue';
describe('approved zero-responsibility open invoice message', () => {
 it('shows on open zero but not terminal paid/cancelled',()=>{expect(openInvoiceWithNoCurrentDue({patientResponsibility:0,remaining:0,status:'unpaid'})).toBe(true);for(const status of ['paid','cancelled'] as const)expect(openInvoiceWithNoCurrentDue({patientResponsibility:0,remaining:0,status})).toBe(false)});
 it('does not confuse paid/partial positive responsibility or new charges with zero responsibility',()=>{expect(openInvoiceWithNoCurrentDue({patientResponsibility:100,remaining:0,status:'paid'})).toBe(false);expect(openInvoiceWithNoCurrentDue({patientResponsibility:100,remaining:20,status:'partial'})).toBe(false);expect(openInvoiceWithNoCurrentDue({patientResponsibility:10,remaining:10,status:'unpaid'})).toBe(false)});
});
