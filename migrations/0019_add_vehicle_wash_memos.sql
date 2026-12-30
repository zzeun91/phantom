CREATE TABLE vehicle_wash_memos (
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  date TEXT NOT NULL,
  memo TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (vehicle_id, date)
);

INSERT INTO vehicle_wash_memos (vehicle_id, date, memo, updated_at)
SELECT vehicle_id, date, trim(memo), updated_at
FROM vehicle_wash_postponements
WHERE trim(memo) <> '';

CREATE INDEX vehicle_wash_memos_date
  ON vehicle_wash_memos (date DESC);
