CREATE TABLE vehicle_wash_reschedules (
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  scheduled_date TEXT NOT NULL,
  rescheduled_date TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (vehicle_id, scheduled_date),
  UNIQUE (vehicle_id, rescheduled_date)
);

CREATE INDEX vehicle_wash_reschedules_date
  ON vehicle_wash_reschedules (rescheduled_date DESC);
