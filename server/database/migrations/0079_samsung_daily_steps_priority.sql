INSERT INTO health_projection_invalidations(subject_id,occurred_on,projection_key,algorithm_version,valid)
SELECT DISTINCT samsung.subject_id,samsung.occurred_on,'daily_health','health-normalizer',false
FROM health_daily_activity samsung
JOIN health_raw_records samsung_raw ON samsung_raw.id=samsung.raw_id
JOIN health_source_instances samsung_source ON samsung_source.id=samsung_raw.source_instance_id
WHERE samsung.effective AND samsung.steps IS NOT NULL AND samsung.steps_started_at IS NULL
  AND samsung_source.source_type='samsung'
  AND EXISTS (
    SELECT 1
    FROM health_daily_activity connect
    JOIN health_raw_records connect_raw ON connect_raw.id=connect.raw_id
    JOIN health_source_instances connect_source ON connect_source.id=connect_raw.source_instance_id
    WHERE connect.subject_id=samsung.subject_id AND connect.occurred_on=samsung.occurred_on
      AND connect.effective AND connect.steps IS NOT NULL AND connect_source.source_type='health_connect'
  )
ON CONFLICT(subject_id,occurred_on,projection_key,algorithm_version)
DO UPDATE SET valid=false,updated_at=now();
