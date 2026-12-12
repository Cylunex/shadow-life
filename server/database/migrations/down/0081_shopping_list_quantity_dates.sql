ALTER TABLE shopping_lists
  DROP CONSTRAINT shopping_lists_quantity_dates,
  DROP COLUMN required_on,
  DROP COLUMN shortfall_on;
