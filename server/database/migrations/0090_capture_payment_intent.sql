-- NULL preserves the unknown intent of old materials. Never infer new writes from this flag.
ALTER TABLE activity_captures ADD COLUMN expense_requested boolean;
ALTER TABLE activity_captures ADD COLUMN expense_identity_conflict boolean NOT NULL DEFAULT false;
CREATE INDEX capture_payment_day_idx ON activity_captures(subject_id, started_at DESC)
 WHERE deleted_at IS NULL AND expense_requested;
CREATE INDEX capture_order_sources_capture_idx ON capture_order_sources(capture_id);
