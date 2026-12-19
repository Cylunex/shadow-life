UPDATE notifications n SET state='dismissed',snoozed_until=NULL,updated_at=now()
FROM use_cycles c WHERE n.source_type='use_cycle' AND n.source_id=c.id AND n.subject_id=c.subject_id
  AND c.match_mode='none' AND n.state IN ('pending','snoozed');
ALTER TABLE notifications DROP COLUMN resolved_by_source;
UPDATE use_cycles SET reminder_enabled=false, revision=revision+1 WHERE match_mode='none' AND reminder_enabled;
ALTER TABLE use_cycles DROP CONSTRAINT use_cycles_reminder_check;
ALTER TABLE use_cycles ADD CONSTRAINT use_cycles_reminder_check CHECK (
  NOT reminder_enabled OR (match_mode<>'none' AND (replenish_threshold IS NOT NULL OR replenish_lead_days IS NOT NULL))
);
