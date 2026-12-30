CREATE TABLE vehicle_wash_postponements_new (
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status = 'postponed'),
  memo TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (vehicle_id, date)
);

INSERT INTO vehicle_wash_postponements_new (
  vehicle_id, date, status, memo, updated_at
)
SELECT
  vehicle_id,
  date,
  'postponed',
  CASE
    WHEN status = 'postponed-tomorrow' AND trim(memo) = '' THEN '내일'
    WHEN status = 'postponed-tomorrow' THEN '내일 · ' || memo
    WHEN status = 'postponed-next-week' AND trim(memo) = '' THEN '다음 주'
    WHEN status = 'postponed-next-week' THEN '다음 주 · ' || memo
    ELSE memo
  END,
  updated_at
FROM vehicle_wash_postponements;

DROP TABLE vehicle_wash_postponements;
ALTER TABLE vehicle_wash_postponements_new RENAME TO vehicle_wash_postponements;

CREATE INDEX vehicle_wash_postponements_date
  ON vehicle_wash_postponements (date DESC);
