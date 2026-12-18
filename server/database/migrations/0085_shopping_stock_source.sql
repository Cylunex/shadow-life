-- Only an explicit stock-in establishes the link. Historical bought items stay unlinked.
ALTER TABLE food_stock_lots ADD COLUMN shopping_item_id text REFERENCES shopping_list_items(id);
CREATE UNIQUE INDEX food_stock_shopping_item_idx
  ON food_stock_lots(subject_id, shopping_item_id) WHERE shopping_item_id IS NOT NULL;
