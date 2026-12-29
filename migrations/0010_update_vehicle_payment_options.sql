CREATE TABLE vehicles_new (
  id TEXT PRIMARY KEY NOT NULL,
  apartment_name TEXT NOT NULL,
  owner_phone TEXT NOT NULL,
  payer_phone TEXT NOT NULL,
  apartment_building TEXT NOT NULL,
  parking_floor TEXT NOT NULL DEFAULT '',
  plate TEXT NOT NULL,
  model TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  management_period TEXT NOT NULL CHECK (management_period IN ('fourWeeks', 'monthly', 'eightWeeks')),
  wash_frequency TEXT NOT NULL CHECK (wash_frequency IN ('weekly', 'biweekly', 'monthly')),
  weekdays_json TEXT NOT NULL CHECK (json_valid(weekdays_json)),
  start_date TEXT NOT NULL,
  service TEXT NOT NULL CHECK (service IN ('standard', 'interior', 'inside-out', 'premium')),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  payment_method TEXT CHECK (payment_method IN ('transfer', 'card', 'cash')),
  billing_timing TEXT CHECK (billing_timing IN ('prepaid', 'postpaid', 'automatic_debit')),
  tax_invoice_required INTEGER NOT NULL DEFAULT 0 CHECK (tax_invoice_required IN (0, 1)),
  business_registration_number TEXT NOT NULL DEFAULT '',
  tax_invoice_email TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  billing_group_id TEXT REFERENCES vehicle_billing_groups(id),
  external_cost INTEGER NOT NULL DEFAULT 0 CHECK (external_cost >= 0),
  interior_cost INTEGER NOT NULL DEFAULT 0 CHECK (interior_cost >= 0),
  discount_cost INTEGER NOT NULL DEFAULT 0 CHECK (discount_cost >= 0),
  vat_applicable INTEGER NOT NULL DEFAULT 0 CHECK (vat_applicable IN (0, 1)),
  vehicle_size TEXT CHECK (vehicle_size IN ('regular', 'mid_large', 'extra_large', 'extra_extra_large')),
  interior_washes_per_period INTEGER CHECK (interior_washes_per_period IN (1, 2))
);

INSERT INTO vehicles_new (
  id, apartment_name, owner_phone, payer_phone, apartment_building,
  parking_floor, plate, model, color, management_period, wash_frequency,
  weekdays_json, start_date, service, note, created_at, payment_method,
  billing_timing, tax_invoice_required, business_registration_number,
  tax_invoice_email, is_active, billing_group_id, external_cost,
  interior_cost, discount_cost, vat_applicable, vehicle_size,
  interior_washes_per_period
)
SELECT
  id, apartment_name, owner_phone, payer_phone, apartment_building,
  parking_floor, plate, model, color, management_period, wash_frequency,
  weekdays_json, start_date, service, note, created_at,
  CASE WHEN payment_method = 'automatic_debit' THEN 'transfer' ELSE payment_method END,
  CASE WHEN payment_method = 'automatic_debit' THEN 'automatic_debit' ELSE billing_timing END,
  tax_invoice_required, business_registration_number, tax_invoice_email,
  is_active, billing_group_id, external_cost, interior_cost, discount_cost,
  vat_applicable, vehicle_size, interior_washes_per_period
FROM vehicles;

CREATE TABLE vehicle_wash_records_new (
  vehicle_id TEXT NOT NULL REFERENCES vehicles_new(id),
  date TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  PRIMARY KEY (vehicle_id, date)
);

INSERT INTO vehicle_wash_records_new (vehicle_id, date, completed_at)
SELECT vehicle_id, date, completed_at
FROM vehicle_wash_records;

DROP TABLE vehicle_wash_records;
DROP TABLE vehicles;

ALTER TABLE vehicles_new RENAME TO vehicles;
ALTER TABLE vehicle_wash_records_new RENAME TO vehicle_wash_records;

CREATE INDEX vehicles_created_at ON vehicles (created_at DESC);
CREATE INDEX vehicles_billing_groups_vehicles ON vehicles (billing_group_id);
CREATE INDEX vehicle_wash_records_date ON vehicle_wash_records (date DESC);
