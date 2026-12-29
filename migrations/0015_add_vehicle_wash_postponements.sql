CREATE TABLE vehicle_wash_postponements (
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN (
      'postponed-tomorrow',
      'postponed-next-week',
      'postponed-other'
    )
  ),
  memo TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (vehicle_id, date)
);

CREATE INDEX vehicle_wash_postponements_date
  ON vehicle_wash_postponements (date DESC);
