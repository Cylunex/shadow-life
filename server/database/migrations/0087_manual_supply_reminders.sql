ALTER TABLE use_cycles DROP CONSTRAINT use_cycles_reminder_check;
ALTER TABLE use_cycles ADD CONSTRAINT use_cycles_reminder_check CHECK (
  NOT reminder_enabled OR (
    (replenish_threshold IS NOT NULL OR replenish_lead_days IS NOT NULL)
    AND (match_mode <> 'none' OR (initial_quantity IS NOT NULL AND quantity_unit IS NOT NULL
      AND (replenish_threshold IS NOT NULL OR expected_daily_usage IS NOT NULL)))
  )
);

-- Reopen only a notice withdrawn by the source, never one dismissed by its owner.
ALTER TABLE notifications ADD COLUMN resolved_by_source boolean NOT NULL DEFAULT false
  CHECK (NOT resolved_by_source OR (source_type='use_cycle' AND state='dismissed'));
