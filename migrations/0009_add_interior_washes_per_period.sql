ALTER TABLE vehicles
  ADD COLUMN interior_washes_per_period INTEGER
  CHECK (interior_washes_per_period IN (1, 2));
