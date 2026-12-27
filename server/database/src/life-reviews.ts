import { sql, type SQL } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { generateLifeReviewInputSchema } from "@shadow/contracts";
import { conflict, type TransactionStore } from "@shadow/kernel";
import { trimNumeric } from "./postgres-values.js";

type Database = Pick<NodePgDatabase, "execute">;
type Write = Parameters<TransactionStore["executeDomainWrite"]>[0];
type Evidence = { type: string; id: string; revision: number };
type Counts = { records: number; days: number; refs: Evidence[] };

// Count the whole scope. Only the ordered evidence list is bounded.
function summary() {
  return sql`count(*)::int records,count(distinct fact_on)::int days,
    (select coalesce(jsonb_agg(jsonb_build_object('type',type,'id',id,'revision',revision)
      order by fact_on,type,id),'[]'::jsonb)
      from (select * from facts order by fact_on,type,id limit 100) refs) refs`;
}

export async function generateReview(
  database: Database,
  { subjectId, command, nextId }: Write,
): ReturnType<TransactionStore["executeDomainWrite"]> {
  const input = generateLifeReviewInputSchema.parse(command.input);
  const domains = [...input.domains].sort(),
    signature = domains.join(","),
    algorithm = "life-review-v1";
  const range = sql`between ${input.from_on}::date and ${input.to_on}::date`;
  const periodDays = (Date.parse(input.to_on) - Date.parse(input.from_on)) / 86_400_000 + 1;
  const metrics: Record<string, unknown> = {},
    coverage: Record<string, unknown> = {},
    evidence: Evidence[] = [];
  const limitations = [
    "指标仅描述记录覆盖与可观察变化，不构成健康因果结论。",
    "未记录不等于未发生，金额按原币种分别汇总。",
  ];
  function include(domain: string, { records, days, refs }: Counts) {
    evidence.push(...refs);
    coverage[domain] = {
      records,
      days_recorded: days,
      period_days: periodDays,
      evidence_included: refs.length,
      evidence_truncated: records > refs.length,
    };
  }
  if (domains.includes("money")) {
    type Total = {
      currency: string;
      gross_expense: string;
      refund: string;
      income: string;
      net_spending: string;
      net_cashflow: string;
      entries: number;
      days: number;
    };
    const result = await database.execute<Counts & { totals: Total[] }>(sql`
      with facts as (
        select 'money_entry' type,e.id,e.revision,e.occurred_on fact_on,e.currency,e.amount,e.entry_type
        from money_entries e join consumption_records r on r.id=e.record_id
        where e.subject_id=${subjectId} and r.state='confirmed' and e.occurred_on ${range}
      ), amounts as (
        select currency,count(*)::int entries,count(distinct fact_on)::int days,
          coalesce(sum(amount) filter(where entry_type='expense'),0) gross,
          coalesce(sum(amount) filter(where entry_type='refund'),0) refund,
          coalesce(sum(amount) filter(where entry_type='income'),0) income
        from facts group by currency
      )
      select ${summary()},(select coalesce(jsonb_agg(jsonb_build_object(
        'currency',currency,'entries',entries,'days',days,'gross_expense',gross::text,'refund',refund::text,
        'income',income::text,'net_spending',(gross-refund)::text,'net_cashflow',(income-gross+refund)::text
      ) order by currency),'[]'::jsonb) from amounts) totals from facts`);
    const row = result.rows[0]!;
    metrics.money = {
      totals: row.totals.map((t) => ({
        ...t,
        gross_expense: trimNumeric(t.gross_expense),
        refund: trimNumeric(t.refund),
        income: trimNumeric(t.income),
        net_spending: trimNumeric(t.net_spending),
        net_cashflow: trimNumeric(t.net_cashflow),
      })),
    };
    include("money", row);
  }
  if (domains.includes("meals")) {
    const result = await database.execute<Counts>(sql`with facts as (
      select 'meal' type,id,revision,occurred_on fact_on from meals where subject_id=${subjectId} and state='active' and occurred_on ${range}
    ) select ${summary()} from facts`);
    const row = result.rows[0]!;
    metrics.meals = {
      records: row.records,
      recorded_days: row.days,
      day_coverage: Number((row.days / periodDays).toFixed(4)),
    };
    include("meals", row);
  }
  if (domains.includes("health")) {
    const result = await database.execute<
      Counts & { measurements: number; workouts: number }
    >(sql`with facts as (
      select 'health_measurement' type,id,revision,occurred_on fact_on from health_measurements
        where subject_id=${subjectId} and effective and occurred_on ${range}
      union all select 'health_workout_session',id,revision,occurred_on from health_workout_sessions
        where subject_id=${subjectId} and effective and occurred_on ${range}
    ) select ${summary()},count(*) filter(where type='health_measurement')::int measurements,
        count(*) filter(where type='health_workout_session')::int workouts from facts`);
    const row = result.rows[0]!;
    metrics.health = {
      measurements: row.measurements,
      workouts: row.workouts,
      active_days: row.days,
      day_coverage: Number((row.days / periodDays).toFixed(4)),
    };
    include("health", row);
  }
  if (domains.includes("items")) {
    // Inventory is a present-state snapshot, not a reconstructed ownership history.
    const result = await database.execute<
      Counts & { states: Record<string, number>; idle: number }
    >(sql`with facts as (
      select 'owned_item' type,id,revision,null::date fact_on,ownership_state,started_on from owned_items where subject_id=${subjectId}
    ) select ${summary()},count(*) filter(where ownership_state='owned' and started_on is null)::int idle,
      (select coalesce(jsonb_object_agg(ownership_state,n),'{}'::jsonb) from
        (select ownership_state,count(*)::int n from facts group by ownership_state) states) states from facts`);
    const row = result.rows[0]!;
    metrics.items = { by_state: row.states, idle_owned: row.idle };
    include("items", row);
    limitations.push("物品按生成时的当前状态统计，不还原历史库存。未填写启用日期不代表闲置。");
  }
  if (domains.includes("library")) {
    const result = await database.execute<
      Counts & { captured: number; reviewed: number; activity_days: number }
    >(sql`
      with active as (
        select i.id,i.current_revision revision,(i.created_at at time zone ${input.time_zone})::date saved,
          (r.updated_at at time zone ${input.time_zone})::date read_on
        from library_items i left join library_reading_states r
          on i.id=r.item_id and i.subject_id=r.subject_id and i.current_revision=r.item_revision
        where i.subject_id=${subjectId} and i.state='active'
      ), facts as (
        select 'library_item' type,*,case when saved ${range} then saved else read_on end fact_on
        from active where saved ${range} or read_on ${range}
      ) select ${summary()},count(*) filter(where saved ${range})::int captured,count(*) filter(where read_on ${range})::int reviewed,
        (select count(*)::int from (select saved from facts where saved ${range} union select read_on from facts where read_on ${range}) days) activity_days
      from facts`);
    const row = result.rows[0]!;
    metrics.library = { captured: row.captured, reading_activity: row.reviewed };
    include("library", { ...row, days: row.activity_days });
    limitations.push("资料按当前有效版本的收藏日和最近一次阅读进度更新日统计。同一资料只计一条证据。");
  }
  const id = input.review_id ?? nextId("life_review");
  const dimensions = sql`subject_id=${subjectId} and from_on=${input.from_on}::date and to_on=${input.to_on}::date
    and time_zone=${input.time_zone} and domain_signature=${signature} and algorithm_version=${algorithm}`;
  let revision = 1;
  if (input.review_id) {
    const current =
      await database.execute(sql`select 1 from life_reviews where id=${id} and revision=${input.expected_revision!}
      and ${dimensions} for update`);
    if (!current.rowCount) throw conflict("review revision or recomputation dimensions changed");
    await database.execute(sql`insert into life_review_revisions(review_id,revision,snapshot,generated_at)
      select id,revision,jsonb_build_object('from_on',from_on::text,'to_on',to_on::text,'time_zone',time_zone,
        'domains',domains,'algorithm_version',algorithm_version,'metrics',metrics,'coverage',coverage,
        'evidence',evidence,'limitations',limitations),generated_at from life_reviews where id=${id}`);
    const updated = await database.execute<{
      revision: number;
    }>(sql`update life_reviews set metrics=${JSON.stringify(metrics)}::jsonb,
      coverage=${JSON.stringify(coverage)}::jsonb,evidence=${JSON.stringify(evidence)}::jsonb,
      limitations=${JSON.stringify(limitations)}::jsonb,revision=revision+1,generated_at=now() where id=${id} returning revision`);
    revision = updated.rows[0]!.revision;
  } else {
    const saved =
      await database.execute(sql`insert into life_reviews(id,subject_id,from_on,to_on,time_zone,domain_signature,domains,
      algorithm_version,metrics,coverage,evidence,limitations) values(${id},${subjectId},${input.from_on},${input.to_on},${input.time_zone},
      ${signature},${JSON.stringify(domains)}::jsonb,${algorithm},${JSON.stringify(metrics)}::jsonb,${JSON.stringify(coverage)}::jsonb,
      ${JSON.stringify(evidence)}::jsonb,${JSON.stringify(limitations)}::jsonb)
      on conflict(subject_id,from_on,to_on,time_zone,domain_signature,algorithm_version) do nothing`);
    if (!saved.rowCount)
      throw conflict("a review for these dimensions already exists; recompute it with its id and revision");
  }
  return {
    resources: [{ type: "life_review", id, revision }],
    actualValues: {
      review_id: id,
      revision,
      from_on: input.from_on,
      to_on: input.to_on,
      algorithm_version: algorithm,
      evidence: evidence.length,
    },
  };
}

export const listReviews =
  (database: Database): TransactionStore["lifeReviews"] =>
  async (subjectId, limit, authorizedDomains, id, filter = {}) => {
    const as_of = new Date().toISOString();
    if (!authorizedDomains.length) return { items: [], as_of };
    const allowed = sql.join(
      authorizedDomains.map((domain) => sql`${domain}`),
      sql`,`,
    );
    const filters: SQL[] = [
      sql`r.subject_id=${subjectId}`,
      sql`not exists(select 1 from jsonb_array_elements_text(r.domains) d where d not in (${allowed}))`,
    ];
    if (id) filters.push(sql`r.id=${id}`);
    if (filter.on) filters.push(sql`${filter.on}::date between r.from_on and r.to_on`);
    if (filter.domain) filters.push(sql`r.domains @> ${JSON.stringify([filter.domain])}::jsonb`);
    if (filter.from_on) filters.push(sql`r.from_on=${filter.from_on}::date`);
    if (filter.to_on) filters.push(sql`r.to_on=${filter.to_on}::date`);
    if (filter.time_zone) filters.push(sql`r.time_zone=${filter.time_zone}`);
    if (filter.domains) filters.push(sql`r.domain_signature=${[...filter.domains].sort().join(",")}`);
    // A revision can change metrics, never the subject or the selected domains.
    const historical = filter.revision !== undefined;
    const result =
      await database.execute(sql`select r.id,r.from_on::text,r.to_on::text,r.time_zone,r.domains,r.algorithm_version,
    ${
      historical
        ? sql`coalesce(h.snapshot->'metrics',r.metrics) metrics,coalesce(h.snapshot->'coverage',r.coverage) coverage,
      coalesce(h.snapshot->'evidence',r.evidence) evidence,coalesce(h.snapshot->'limitations',r.limitations) limitations,
      coalesce(h.revision,r.revision) revision,to_char(coalesce(h.generated_at,r.generated_at) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') generated_at`
        : sql`r.metrics,r.coverage,r.evidence,r.limitations,r.revision,to_char(r.generated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') generated_at`
    }
    from life_reviews r
    ${
      historical
        ? sql`left join life_review_revisions h on h.review_id=r.id and h.revision=${filter.revision}
      and h.snapshot->'domains'=r.domains`
        : sql``
    }
    where ${sql.join(filters, sql` and `)}
      ${historical ? sql`and (r.revision=${filter.revision} or h.review_id is not null)` : sql``}
    order by r.to_on desc,r.from_on desc,r.id desc limit ${limit} offset ${filter.offset ?? 0}`);
    return { items: result.rows, as_of };
  };
