ALTER TABLE vehicles
  ADD COLUMN payment_method TEXT
  CHECK (payment_method IN ('transfer', 'automatic_debit', 'card'));

ALTER TABLE vehicles
  ADD COLUMN billing_timing TEXT
  CHECK (billing_timing IN ('prepaid', 'postpaid'));

ALTER TABLE vehicles
  ADD COLUMN tax_invoice_required INTEGER NOT NULL DEFAULT 0
  CHECK (tax_invoice_required IN (0, 1));

ALTER TABLE vehicles
  ADD COLUMN business_registration_number TEXT NOT NULL DEFAULT '';

ALTER TABLE vehicles
  ADD COLUMN tax_invoice_email TEXT NOT NULL DEFAULT '';
