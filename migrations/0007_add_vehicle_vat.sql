ALTER TABLE vehicles
  ADD COLUMN vat_applicable INTEGER NOT NULL DEFAULT 0
  CHECK (vat_applicable IN (0, 1));
