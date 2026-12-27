DROP INDEX capture_order_sources_capture_idx;
DROP INDEX capture_payment_day_idx;
ALTER TABLE activity_captures DROP COLUMN expense_requested;
ALTER TABLE activity_captures DROP COLUMN expense_identity_conflict;
