# Product policy plan (approved 2026-11-29, local only)

User approval: WhatsApp reply "yes" to main's two proposed defaults.

1. DOB and gender correction: Admin only, inside the update transaction, audited with changed field names and redacted values. Ordinary demographic fields remain Admin and receptionist. Receptionist UI shows a locked note; Admin UI shows date and gender fields.
2. Zero patient responsibility (100% coverage, zero-price items, rounding to zero): invoice stays unpaid and open, items can still be added, payments are rejected until a positive balance exists, and the page shows a no-amount-currently-due message. No automatic closure, no reopen route, no schema change.

Qualification: backend unit and mocked HTTP, frontend unit/build/lint, real PostgreSQL 17.12 and 18.7 (backend/test-real-postgres/run-product-policy-local.mjs), EN/AR browser at 1280 and 390 with axe wcag2a/aa and overflow checks. No dependency, schema, live DB, publication or deploy change.
