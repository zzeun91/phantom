CREATE TABLE vehicle_wash_schedule_additions (
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (vehicle_id, date)
);

CREATE INDEX vehicle_wash_schedule_additions_date
  ON vehicle_wash_schedule_additions (date DESC);
