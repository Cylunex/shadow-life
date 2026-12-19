ALTER TABLE owned_items
  ADD COLUMN acquisition_amount numeric(24,6),
  ADD COLUMN acquisition_currency text,
  ADD CONSTRAINT owned_item_acquisition_pair CHECK (
    (acquisition_amount IS NULL AND acquisition_currency IS NULL) OR
    (acquisition_amount IS NOT NULL AND acquisition_amount >= 0 AND
     acquisition_currency IS NOT NULL AND acquisition_currency ~ '^[A-Z]{3}$')
  );
