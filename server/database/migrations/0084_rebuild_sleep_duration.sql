-- Queue existing Samsung nights for the normal idempotent daily projection worker.
INSERT INTO health_projection_invalidations(subject_id,occurred_on,projection_key,algorithm_version,valid)
SELECT DISTINCT s.subject_id,s.wake_date,'daily_health','health-normalizer',false
FROM health_sleep_sessions s
JOIN health_raw_records r ON r.id=s.raw_id
JOIN health_source_instances i ON i.id=r.source_instance_id
WHERE s.effective AND i.source_type='samsung'
ON CONFLICT(subject_id,occurred_on,projection_key,algorithm_version)
DO UPDATE SET valid=false,updated_at=now();
