DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM visit_revisions) THEN
        RAISE EXCEPTION 'Cannot discard visit history';
    END IF;
END $$;
DROP VIEW active_visits;
DROP TABLE visit_revisions;
