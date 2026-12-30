CREATE TABLE vehicle_wash_postponements_new (
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('postponed', 'postponed_completed')),
  memo TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (vehicle_id, date)
);

INSERT INTO vehicle_wash_postponements_new (
  vehicle_id, date, status, memo, updated_at
)
SELECT vehicle_id, date, status, memo, updated_at
FROM vehicle_wash_postponements;

DROP TABLE vehicle_wash_postponements;
ALTER TABLE vehicle_wash_postponements_new RENAME TO vehicle_wash_postponements;

CREATE INDEX vehicle_wash_postponements_date
  ON vehicle_wash_postponements (date DESC);

UPDATE vehicle_wash_memos
SET
  date = (
    SELECT rescheduled_date
    FROM vehicle_wash_reschedules
    WHERE vehicle_id = vehicle_wash_memos.vehicle_id
      AND scheduled_date = vehicle_wash_memos.date
  ),
  updated_at = (
    SELECT updated_at
    FROM vehicle_wash_reschedules
    WHERE vehicle_id = vehicle_wash_memos.vehicle_id
      AND scheduled_date = vehicle_wash_memos.date
  )
WHERE EXISTS (
  SELECT 1
  FROM vehicle_wash_reschedules
  WHERE vehicle_id = vehicle_wash_memos.vehicle_id
    AND scheduled_date = vehicle_wash_memos.date
)
AND NOT EXISTS (
  SELECT 1
  FROM vehicle_wash_memos AS target
  JOIN vehicle_wash_reschedules
    ON vehicle_wash_reschedules.vehicle_id = target.vehicle_id
   AND vehicle_wash_reschedules.rescheduled_date = target.date
  WHERE target.vehicle_id = vehicle_wash_memos.vehicle_id
    AND vehicle_wash_reschedules.scheduled_date = vehicle_wash_memos.date
);
