-- Independent revision: legacy clients can update capture retention without replacing reminders.
CREATE TABLE takeout_reminders (
    id text PRIMARY KEY,
    subject_id text NOT NULL UNIQUE REFERENCES principals(id),
    rule jsonb NOT NULL,
    revision integer NOT NULL CHECK (revision > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);
