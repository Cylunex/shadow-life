ALTER TABLE library_processing_jobs ADD COLUMN order_text_redacted boolean NOT NULL DEFAULT false;

ALTER TABLE capture_screenshot_sources
  ADD COLUMN order_part integer,
  ADD COLUMN order_parts integer,
  ADD COLUMN recognition_mode text,
  ADD CONSTRAINT capture_screenshot_order_position CHECK (
    (order_part IS NULL AND order_parts IS NULL) OR
    (order_part IS NOT NULL AND order_parts IS NOT NULL AND order_part BETWEEN 1 AND order_parts AND order_parts <= 32)
  );

CREATE INDEX capture_screenshot_subject_time_idx
  ON capture_screenshot_sources(subject_id,captured_at) WHERE deleted_at IS NULL;

-- Each original remains independent. The read projection uses the immutable
-- gesture identity and app, even when the same order is captured again.
CREATE VIEW order_screenshot_sources AS
SELECT shot.*, item.title, item.state item_state,
  'capture_order_' || md5(jsonb_build_array(shot.subject_id,shot.app_package,coalesce(shot.batch_id,shot.item_id))::text) AS order_key
FROM capture_screenshot_sources shot
JOIN library_items item ON item.id=shot.item_id AND item.subject_id=shot.subject_id
WHERE shot.order_part IS NOT NULL OR left(shot.batch_id,6)='order_'
  OR item.title ~ '^订单(长截图|逐屏截图)($|[[:space:]])';
