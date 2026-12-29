ALTER TABLE vehicles
  ADD COLUMN payer_vehicle_id TEXT REFERENCES vehicles(id);
