ALTER TABLE meal_templates
  ADD COLUMN state text NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'archived'));
