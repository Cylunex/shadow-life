ALTER TABLE interval_events ADD COLUMN remind_after_days integer
  CHECK (remind_after_days BETWEEN 1 AND 3650);

CREATE INDEX interval_events_reminders_idx ON interval_events(subject_id, id)
  WHERE NOT archived AND remind_after_days IS NOT NULL;
