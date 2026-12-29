ALTER TABLE vehicles
  ADD COLUMN collection_period TEXT NOT NULL DEFAULT 'fourWeeks'
  CHECK (collection_period IN ('fourWeeks', 'eightWeeks'));
