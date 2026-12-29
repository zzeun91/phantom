CREATE TABLE IF NOT EXISTS vehicles (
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
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS vehicles_created_at ON vehicles (created_at DESC);

CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  assigned_apartments_json TEXT NOT NULL CHECK (json_valid(assigned_apartments_json)),
  pay_per_vehicle INTEGER CHECK (pay_per_vehicle IS NULL OR pay_per_vehicle >= 0),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wash_logs (
  id TEXT PRIMARY KEY NOT NULL,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  apartment_name TEXT NOT NULL,
  date TEXT NOT NULL,
  count INTEGER NOT NULL CHECK (count >= 1),
  UNIQUE (employee_id, apartment_name, date)
);

CREATE INDEX IF NOT EXISTS wash_logs_date ON wash_logs (date DESC);

CREATE TABLE IF NOT EXISTS payroll_payments (
  employee_id TEXT NOT NULL REFERENCES employees(id),
  month TEXT NOT NULL,
  paid_at TEXT NOT NULL,
  PRIMARY KEY (employee_id, month)
);
