CREATE TABLE vehicle_wash_records (
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  date TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  PRIMARY KEY (vehicle_id, date)
);

CREATE INDEX vehicle_wash_records_date ON vehicle_wash_records (date DESC);
