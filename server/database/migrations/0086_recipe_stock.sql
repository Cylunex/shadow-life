-- Keep immutable amounts even when a plan is edited and its entries replaced.
CREATE TABLE recipe_stock_takes (
  id text PRIMARY KEY,
  subject_id text NOT NULL REFERENCES principals(id),
  entry_id text NOT NULL,
  title text NOT NULL,
  taken_on date NOT NULL,
  lots jsonb NOT NULL CHECK (jsonb_typeof(lots)='array' AND jsonb_array_length(lots)>0),
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz
);
CREATE UNIQUE INDEX recipe_stock_active_entry ON recipe_stock_takes(subject_id,entry_id) WHERE undone_at IS NULL;
CREATE INDEX recipe_stock_day ON recipe_stock_takes(subject_id,taken_on) WHERE undone_at IS NULL;
ALTER TABLE food_stock_lot_revisions ADD COLUMN recipe_take_id text REFERENCES recipe_stock_takes(id);
