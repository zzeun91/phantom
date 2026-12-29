ALTER TABLE vehicles
  ADD COLUMN payer_names_json TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(payer_names_json));
