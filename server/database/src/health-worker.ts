import { sleepDurationSql, sleepSourcesSql } from "./sleep-duration.js";
import { createHash } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { reconcileActivityEnergy, reconcileSteps, type StepInterval } from "@shadow/kernel";
import { normalizeHealthRaw, type HealthNormalizationResult } from "./health-normalizer.js";

export async function processPendingHealth(pool: Pool, limit = 50): Promise<HealthNormalizationResult[]> {
  const claimed = await pool.query<{ raw_id: string; raw_version: number; normalizer_version: string }>(
    "with candidates as (select raw_id,raw_version,normalizer_version from health_normalization_queue where state in ('pending','failed') or (state='running' and updated_at<now()-interval '5 minutes') order by updated_at for update skip locked limit $1) update health_normalization_queue queue set state='running',attempts=attempts+1,updated_at=now() from candidates where queue.raw_id=candidates.raw_id and queue.raw_version=candidates.raw_version and queue.normalizer_version=candidates.normalizer_version returning queue.raw_id,queue.raw_version,queue.normalizer_version",
    [limit],
  );
  const results: HealthNormalizationResult[] = [];
  for (const claimedWork of claimed.rows) {
    const work = { ...claimedWork, raw_version: Number(claimedWork.raw_version) };
    let result: HealthNormalizationResult;
    try {
      if (!Number.isSafeInteger(work.raw_version))
        throw new Error("health source version exceeds JavaScript safe integer range");
      result = await normalizeHealthRaw(pool, work.raw_id, work.raw_version, work.normalizer_version);
      if (result.state !== "failed") {
        await pool.query(
          "update health_normalization_queue set state='completed',last_error=null,updated_at=now() where raw_id=$1 and raw_version=$2 and normalizer_version=$3",
          [work.raw_id, work.raw_version, work.normalizer_version],
        );
      }
    } catch (error) {
      // A thrown error must count as a failure in the worker's batch summary,
      // including when the projection succeeded but completing the claim failed.
      result = {
        raw_id: work.raw_id,
        raw_version: work.raw_version,
        state: "failed",
        affected_dates: [],
        error: error instanceof Error ? error.message : "health work failed",
      };
    }
    if (result.state === "failed")
      await markFailed(pool, claimedWork, result.error ?? "normalization failed");
    results.push(result);
  }
  await processPendingHealthDays(pool, limit);
  return results;
}

async function markFailed(
  pool: Pool,
  work: { raw_id: string; raw_version: number; normalizer_version: string },
  message: string,
): Promise<void> {
  await pool.query(
    "update health_normalization_queue set state='failed',last_error=$4,updated_at=now() where raw_id=$1 and raw_version=$2 and normalizer_version=$3",
    [work.raw_id, work.raw_version, work.normalizer_version, message],
  );
}

export async function processPendingHealthDays(pool: Pool, limit = 50): Promise<number> {
  let processed = 0;
  while (processed < limit) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      const claimed = await client.query<{
        subject_id: string;
        occurred_on: string;
        algorithm_version: string;
      }>(
        "select subject_id,occurred_on::text,algorithm_version from health_projection_invalidations where projection_key='daily_health' and not valid order by updated_at for update skip locked limit 1",
      );
      const work = claimed.rows[0];
      if (!work) {
        await client.query("commit");
        break;
      }
      await rebuildHealthDay(client, work.subject_id, work.occurred_on, work.algorithm_version);
      await client.query(
        "update health_projection_invalidations set valid=true,updated_at=now() where subject_id=$1 and occurred_on=$2 and projection_key='daily_health' and algorithm_version=$3",
        [work.subject_id, work.occurred_on, work.algorithm_version],
      );
      await client.query("commit");
      processed++;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }
  return processed;
}

async function rebuildHealthDay(
  client: PoolClient,
  subjectId: string,
  date: string,
  algorithmVersion: string,
): Promise<void> {
  const facts = await client.query(
    "select 'observation' kind,id,metric_key key,value::text value,unit from health_observations where subject_id=$1 and occurred_on=$2 and effective union all select 'measurement',id,metric,value::text,unit from health_measurements where subject_id=$1 and occurred_on=$2 and effective order by kind,id",
    [subjectId, date],
  );
  const activity = await client.query<{
    steps: number | null;
    samsung_steps: number | null;
    active_minutes: number | null;
    device_summary_calories_kcal: string | null;
  }>(
    `
    select max(activity.steps) filter(where activity.steps_started_at is null)::int steps,
      max(activity.steps) filter(where activity.steps_started_at is null and source.source_type='samsung')::int samsung_steps,
      max(activity.active_minutes)::int active_minutes,
      max(activity.effective_calories_kcal)::text device_summary_calories_kcal
    from health_daily_activity activity
    left join health_raw_records raw on raw.id=activity.raw_id and raw.subject_id=activity.subject_id
    left join health_source_instances source on source.id=raw.source_instance_id and source.subject_id=activity.subject_id
    where activity.subject_id=$1 and activity.occurred_on=$2 and activity.effective
    having count(*)>0`,
    [subjectId, date],
  );
  const samsungSteps = activity.rows[0]?.samsung_steps ?? null;
  const intervals =
    samsungSteps !== null
      ? []
      : (
          await client.query<StepInterval>(
            "select id,steps_origin origin,steps_started_at::text started_at,steps_ended_at::text ended_at,steps from health_daily_activity where subject_id=$1 and occurred_on=$2 and effective and steps_started_at is not null",
            [subjectId, date],
          )
        ).rows;
  const stepResult = reconcileSteps(activity.rows[0]?.steps ?? null, intervals, samsungSteps);
  const sleep = await client.query<{
    id: string;
    total_minutes: number;
    deep_minutes: number | null;
    light_minutes: number | null;
    rem_minutes: number | null;
    awake_minutes: number | null;
    source_type: string;
    instance_key: string | null;
    raw_id: string | null;
  }>(
    `select session.id,${sleepDurationSql} as total_minutes,session.deep_minutes,session.light_minutes,session.rem_minutes,session.awake_minutes,coalesce(instance.source_type,'manual') source_type,instance.instance_key,session.raw_id from ${sleepSourcesSql} where session.subject_id=$1 and session.wake_date=$2 and session.effective and (${sleepDurationSql}) is not null order by total_minutes desc,session.revision desc,session.id`,
    [subjectId, date],
  );
  const wellbeing = await client.query(
    "select mood_score,energy_level,sleep_quality,morning_erection,notes from health_daily_wellbeing where subject_id=$1 and occurred_on=$2 and effective order by revision desc,id",
    [subjectId, date],
  );
  const workouts = await client.query(
    "select id,session_type,time_zone,started_at,duration_minutes,distance_km::text,calories_kcal::text,rpe,heart_rate_avg,detail from health_workout_sessions where subject_id=$1 and occurred_on=$2 and effective order by started_at nulls last,id",
    [subjectId, date],
  );
  const workoutTotals = (
    await client.query<{ calories_kcal: string | null; active_minutes: number | null }>(
      "select sum(calories_kcal)::text calories_kcal,sum(duration_minutes)::int active_minutes from health_workout_sessions where subject_id=$1 and occurred_on=$2 and effective",
      [subjectId, date],
    )
  ).rows[0];
  const workoutEnergy = workoutTotals?.calories_kcal ?? null,
    workoutMinutes = workoutTotals?.active_minutes ?? null;
  const habits = await client.query(
    "select id,habit_key,done_count,explicit_denial,note from health_habit_logs where subject_id=$1 and occurred_on=$2 and effective order by habit_key,id",
    [subjectId, date],
  );
  const activityRow = activity.rows[0],
    energy = reconcileActivityEnergy(activityRow?.device_summary_calories_kcal ?? null, workoutEnergy),
    activeMinutes = activityRow?.active_minutes ?? workoutMinutes;
  const activityResult =
    activityRow || energy.caloriesKcal !== null || activeMinutes !== null
      ? {
          steps: stepResult.steps,
          steps_reconciliation: stepResult,
          active_minutes: activeMinutes,
          device_summary_calories_kcal: activityRow?.device_summary_calories_kcal ?? null,
          workout_sum_calories_kcal: workoutEnergy,
          calories_kcal: energy.caloriesKcal,
          calories_source: energy.source,
        }
      : null;
  const mainSleep = sleep.rows[0],
    sleepResult = mainSleep
      ? {
          ...mainSleep,
          selection_policy: "longest_effective_session",
          total_day_minutes: sleep.rows.reduce((sum, item) => sum + item.total_minutes, 0),
          naps: sleep.rows.slice(1),
          sources: sleep.rows.map((item) => ({
            session_id: item.id,
            source_type: item.source_type,
            instance_key: item.instance_key,
            raw_id: item.raw_id,
          })),
        }
      : null;
  const result = {
    facts: facts.rows,
    activity: activityResult,
    sleep: sleepResult,
    wellbeing: wellbeing.rows,
    workouts: workouts.rows,
    habits: habits.rows,
  };
  const hash = createHash("sha256").update(JSON.stringify(result)).digest("hex");
  await client.query(
    "insert into health_daily_summaries(subject_id,occurred_on,algorithm_version,result,source_set_hash) values($1,$2,$3,$4,$5) on conflict(subject_id,occurred_on,algorithm_version) do update set result=excluded.result,source_set_hash=excluded.source_set_hash,revision=case when health_daily_summaries.source_set_hash=excluded.source_set_hash then health_daily_summaries.revision else health_daily_summaries.revision+1 end,updated_at=now()",
    [subjectId, date, algorithmVersion, result, hash],
  );
}
