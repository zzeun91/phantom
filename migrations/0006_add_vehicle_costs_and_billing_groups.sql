CREATE TABLE vehicle_billing_groups (
  id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL
);

ALTER TABLE vehicles
  ADD COLUMN billing_group_id TEXT REFERENCES vehicle_billing_groups(id);

ALTER TABLE vehicles
  ADD COLUMN external_cost INTEGER NOT NULL DEFAULT 0
  CHECK (external_cost >= 0);

ALTER TABLE vehicles
  ADD COLUMN interior_cost INTEGER NOT NULL DEFAULT 0
  CHECK (interior_cost >= 0);

ALTER TABLE vehicles
  ADD COLUMN discount_cost INTEGER NOT NULL DEFAULT 0
  CHECK (discount_cost >= 0);

CREATE INDEX vehicle_billing_groups_vehicles
  ON vehicles (billing_group_id);
