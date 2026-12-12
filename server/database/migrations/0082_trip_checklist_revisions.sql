-- Older writes sometimes kept the current revision at 2 after archiving revision 2.
-- Keep the current items and every saved snapshot, advancing only colliding versions.
UPDATE trip_checklists AS current_list
SET revision = history.last_revision + 1
FROM (
  SELECT checklist_id, max(revision) AS last_revision
  FROM trip_checklist_revisions
  GROUP BY checklist_id
) AS history
WHERE current_list.id = history.checklist_id
  AND current_list.revision <= history.last_revision;
