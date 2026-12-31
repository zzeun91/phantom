ALTER TABLE vehicles
  ADD COLUMN is_random_schedule INTEGER NOT NULL DEFAULT 0
  CHECK (is_random_schedule IN (0, 1));
