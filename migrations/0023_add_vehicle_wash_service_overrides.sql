CREATE TABLE vehicle_wash_service_overrides (
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  service TEXT NOT NULL CHECK (service IN ('standard', 'interior', 'inside-out')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (vehicle_id, date)
);

CREATE INDEX vehicle_wash_service_overrides_date
  ON vehicle_wash_service_overrides (date DESC);
