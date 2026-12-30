CREATE TABLE vehicle_wash_service_overrides_v2 (
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  service TEXT NOT NULL CHECK (service IN ('standard', 'interior', 'inside-out', 'simple')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (vehicle_id, date)
);

INSERT INTO vehicle_wash_service_overrides_v2 (vehicle_id, date, service, updated_at)
SELECT vehicle_id, date, service, updated_at
FROM vehicle_wash_service_overrides;

DROP TABLE vehicle_wash_service_overrides;

ALTER TABLE vehicle_wash_service_overrides_v2
  RENAME TO vehicle_wash_service_overrides;

CREATE INDEX vehicle_wash_service_overrides_date
  ON vehicle_wash_service_overrides (date DESC);
