// Same validity rule as sleep insights. Samsung total includes time awake.
export const sleepDurationSql = `case when instance.source_type='samsung' then
  case when session.light_minutes+session.deep_minutes+session.rem_minutes between 1 and session.total_minutes
    then session.light_minutes+session.deep_minutes+session.rem_minutes end
  else nullif(session.total_minutes,0) end`;
export const sleepSourcesSql = `health_sleep_sessions session
  left join health_raw_records raw on raw.id=session.raw_id
  left join health_source_instances instance on instance.id=raw.source_instance_id`;
