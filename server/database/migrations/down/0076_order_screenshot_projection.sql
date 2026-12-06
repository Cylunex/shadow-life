DROP VIEW order_screenshot_sources;
DROP INDEX capture_screenshot_subject_time_idx;
ALTER TABLE capture_screenshot_sources
  DROP CONSTRAINT capture_screenshot_order_position,
  DROP COLUMN recognition_mode,
  DROP COLUMN order_parts,
  DROP COLUMN order_part;
ALTER TABLE library_processing_jobs DROP COLUMN order_text_redacted;
