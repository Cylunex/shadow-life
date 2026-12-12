-- A total requirement can be compared to stock. A shortfall has already had stock deducted.
-- Old lists did not persist this distinction. Leave both dates unknown for those rows.
ALTER TABLE shopping_lists
  ADD COLUMN required_on date,
  ADD COLUMN shortfall_on date,
  ADD CONSTRAINT shopping_lists_quantity_dates CHECK (required_on IS NULL OR shortfall_on IS NULL);
