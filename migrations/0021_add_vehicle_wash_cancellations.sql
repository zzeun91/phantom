CREATE TABLE vehicle_wash_cancellations (
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  scheduled_date TEXT NOT NULL,
  canceled_at TEXT NOT NULL,
  PRIMARY KEY (vehicle_id, scheduled_date)
);

CREATE INDEX vehicle_wash_cancellations_date
  ON vehicle_wash_cancellations (scheduled_date DESC);
