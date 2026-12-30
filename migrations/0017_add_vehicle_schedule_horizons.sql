CREATE TABLE vehicle_schedule_horizons (
  vehicle_id TEXT PRIMARY KEY NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  through_date TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
