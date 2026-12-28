ALTER TABLE activity_captures
  ADD COLUMN screen_session text,
  ADD COLUMN assistant_excluded boolean NOT NULL DEFAULT false;
-- The existing capture_visible_search index already covers (subject_id, started_at, id).
