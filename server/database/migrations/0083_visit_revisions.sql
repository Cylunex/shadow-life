CREATE TABLE visit_revisions (
    visit_id text NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
    revision integer NOT NULL,
    snapshot jsonb NOT NULL,
    action text NOT NULL CHECK (action IN ('correct', 'void')),
    reason text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (visit_id, revision)
);
CREATE UNIQUE INDEX visit_void_once ON visit_revisions(visit_id) WHERE action = 'void';

CREATE VIEW active_visits WITH (security_invoker = true) AS
SELECT v.* FROM visits v WHERE NOT EXISTS (
    SELECT 1 FROM visit_revisions r WHERE r.visit_id = v.id AND r.action = 'void'
);
