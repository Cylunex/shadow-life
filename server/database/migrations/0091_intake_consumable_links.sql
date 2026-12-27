-- Manual usage can be attributed to one actual intake and its purchase lot.
ALTER TABLE consumable_uses
  ADD COLUMN intake_item_id text REFERENCES intake_items(id),
  ADD COLUMN stock_lot_id text REFERENCES food_stock_lots(id),
  ADD CONSTRAINT consumable_stock_intake CHECK (stock_lot_id IS NULL OR intake_item_id IS NOT NULL);
CREATE UNIQUE INDEX consumable_uses_active_intake_idx ON consumable_uses(intake_item_id)
  WHERE state='active' AND intake_item_id IS NOT NULL;
CREATE INDEX consumable_uses_active_lot_idx ON consumable_uses(stock_lot_id)
  WHERE state='active' AND stock_lot_id IS NOT NULL;
