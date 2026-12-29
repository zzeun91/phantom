ALTER TABLE vehicles
  ADD COLUMN vehicle_size TEXT
  CHECK (vehicle_size IN ('regular', 'mid_large', 'extra_large', 'extra_extra_large'));
