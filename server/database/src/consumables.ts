import { sql } from "drizzle-orm";
import { setUseCycleInputSchema, recordConsumableUseInputSchema } from "@shadow/contracts";
import { assertConsumableUsage, conflict, type UseCycleRaw, type TransactionStore } from "@shadow/kernel";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as schema from "./schema.js";
type Database = Pick<NodePgDatabase<typeof schema>, "execute">;
type Write = Parameters<TransactionStore["executeDomainWrite"]>[0];
async function usage(database: Database, id: string, excluding?: string) {
  return (
    await database.execute<{
      quantity: string;
      first_on: string | null;
      last_on: string | null;
      entries: number;
    }>(
      sql`select (select count(*)::int from consumable_uses where cycle_id=${id}) entries,coalesce(sum(quantity),0)::text quantity,min(occurred_on)::text first_on,max(occurred_on)::text last_on from consumable_uses where cycle_id=${id} and state='active' and (${excluding ?? null}::text is null or id<>${excluding ?? null})`,
    )
  ).rows[0]!;
}
export async function saveUseCycle(
  database: Database,
  subjectId: string,
  input: ReturnType<typeof setUseCycleInputSchema.parse>,
  nextId: Write["nextId"],
): ReturnType<TransactionStore["executeDomainWrite"]> {
  const id = input.cycle_id ?? nextId("plan");
  if (input.purchase_record_id) {
    const linked = await database.execute(
      sql`select 1 from consumption_records record left join purchases purchase on purchase.record_id=record.id left join purchase_items item on item.purchase_id=purchase.id and item.id=${input.purchase_item_id ?? null} where record.id=${input.purchase_record_id} and record.subject_id=${subjectId} and record.state='confirmed' and (${input.purchase_item_id ?? null}::text is null or item.id is not null)`,
    );
    if (!linked.rowCount)
      throw conflict("purchase record or linked purchase item does not exist under this subject");
  }
  if (!input.cycle_id && input.purchase_item_id) {
    await database.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:consumable:${input.purchase_item_id}`},0))`,
    );
    const existing = (
      await database.execute<{ id: string; revision: number }>(sql`
  select id,revision from use_cycles where subject_id=${subjectId} and purchase_item_id=${input.purchase_item_id} and state='active'
  order by id limit 1`)
    ).rows[0];
    if (existing) {
      if (input.reuse_purchase_link)
        return {
          resources: [{ type: "use_cycle", id: existing.id, revision: existing.revision }],
          actualValues: {
            use_cycle_id: existing.id,
            state: "active",
            revision: existing.revision,
            reused: true,
          },
        };
      throw conflict("此商品已有使用周期，请读取并更新原周期");
    }
  }
  let revision = 1;
  if (input.cycle_id) {
    const current = (
      await database.execute<UseCycleRaw>(
        sql`select *,started_on::text,ended_on::text,initial_quantity::text from use_cycles where id=${id} and subject_id=${subjectId} for update`,
      )
    ).rows[0];
    if (!current || current.revision !== input.expected_revision)
      throw conflict("use cycle revision changed or does not exist");
    const facts = await usage(database, id);
    const usageState = input.usage_state ?? current.usage_state ?? "in_use";
    assertConsumableUsage({ ...input, usage_state: usageState }, facts);
    if (
      facts.entries > 0 &&
      (current.quantity_unit !== input.quantity_unit ||
        current.quantity_label !== (input.quantity_label ?? current.quantity_label))
    )
      throw conflict("已有消耗记录，不能更换计量单位");
    await database.execute(
      sql`insert into use_cycle_revisions(cycle_id,revision,snapshot) select id,revision,to_jsonb(cycle) from use_cycles cycle where id=${id}`,
    );
    const saved = await database.execute<{ revision: number }>(
      sql`update use_cycles set usage_state=${usageState},quantity_label=${input.quantity_label ?? (input.quantity_unit === current.quantity_unit ? current.quantity_label : null) ?? null},note=${input.note ?? current.note ?? null},purchase_record_id=${input.purchase_record_id ?? null},purchase_item_id=${input.purchase_item_id ?? null},item_name=${input.item_name},started_on=${input.started_on},ended_on=${input.ended_on ?? null}::date,state=${input.state},initial_quantity=${input.initial_quantity ?? null}::numeric,quantity_unit=${input.quantity_unit ?? null},expected_daily_usage=${input.expected_daily_usage ?? null}::numeric,replenish_threshold=${input.replenish_threshold ?? null}::numeric,replenish_lead_days=${input.replenish_lead_days ?? null},time_zone=${input.time_zone},match_mode=${input.match_mode},match_value=${input.match_value ?? null},reminder_enabled=${input.reminder_enabled},revision=revision+1 where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} returning revision`,
    );
    if (!saved.rowCount) throw conflict("use cycle revision changed or does not exist");
    revision = saved.rows[0]!.revision;
  } else
    await database.execute(
      sql`insert into use_cycles(id,subject_id,purchase_record_id,purchase_item_id,item_name,started_on,ended_on,state,initial_quantity,quantity_unit,expected_daily_usage,replenish_threshold,replenish_lead_days,time_zone,match_mode,match_value,reminder_enabled,usage_state,quantity_label,note) values(${id},${subjectId},${input.purchase_record_id ?? null},${input.purchase_item_id ?? null},${input.item_name},${input.started_on},${input.ended_on ?? null}::date,${input.state},${input.initial_quantity ?? null}::numeric,${input.quantity_unit ?? null},${input.expected_daily_usage ?? null}::numeric,${input.replenish_threshold ?? null}::numeric,${input.replenish_lead_days ?? null},${input.time_zone},${input.match_mode},${input.match_value ?? null},${input.reminder_enabled},${input.usage_state ?? "in_use"},${input.quantity_label ?? null},${input.note ?? null})`,
    );
  if (input.state !== "active" || !input.reminder_enabled)
    await database.execute(
      sql`update notifications set state='dismissed',resolved_by_source=true,snoozed_until=null,updated_at=now() where subject_id=${subjectId} and source_type='use_cycle' and source_id=${id} and state in('pending','snoozed')`,
    );
  return {
    resources: [{ type: "use_cycle", id, revision }],
    actualValues: {
      use_cycle_id: id,
      state: input.state,
      revision,
      specification_state: input.initial_quantity ? "specified" : "needs_specification",
    },
  };
}
export async function recordConsumableUse(
  database: Database,
  { subjectId, command, nextId }: Write,
): ReturnType<TransactionStore["executeDomainWrite"]> {
  const input = recordConsumableUseInputSchema.parse(command.input);
  const cycle = (
    await database.execute<UseCycleRaw & { today: string }>(
      sql`select *,started_on::text,ended_on::text,initial_quantity::text,(now() at time zone time_zone)::date::text today from use_cycles where id=${input.cycle_id} and subject_id=${subjectId} for update`,
    )
  ).rows[0];
  if (!cycle || cycle.revision !== input.expected_revision)
    throw conflict("使用周期版本已变化或不存在，请重新读取");
  const id = input.use_id ?? nextId("event");
  let revision = 1;
  if (input.use_id) {
    const old = (
      await database.execute<{ revision: number }>(
        sql`select revision from consumable_uses where id=${id} and cycle_id=${cycle.id} and subject_id=${subjectId}`,
      )
    ).rows[0];
    if (!old) throw conflict("使用记录不属于该周期");
    revision = old.revision + 1;
  }
  const totals = await usage(database, cycle.id, input.use_id);
  if (input.state === "active") {
    if (!input.use_id && cycle.state !== "active") throw conflict("周期已结束，不能新增消耗");
    if (input.occurred_on > cycle.today) throw conflict("不能记录未来消耗");
    totals.quantity = (
      await database.execute<{ value: string }>(
        sql`select (${totals.quantity}::numeric+${input.quantity}::numeric)::text value`,
      )
    ).rows[0]!.value;
    totals.first_on =
      totals.first_on && totals.first_on < input.occurred_on ? totals.first_on : input.occurred_on;
    totals.last_on =
      totals.last_on && totals.last_on > input.occurred_on ? totals.last_on : input.occurred_on;
  }
  assertConsumableUsage(cycle, totals);
  await database.execute(
    sql`insert into use_cycle_revisions(cycle_id,revision,snapshot) select id,revision,to_jsonb(cycle) from use_cycles cycle where id=${cycle.id}`,
  );
  if (input.use_id) {
    await database.execute(
      sql`insert into consumable_use_revisions(use_id,revision,snapshot,reason) select id,revision,to_jsonb(u),${input.reason!} from consumable_uses u where id=${id}`,
    );
    await database.execute(
      sql`update consumable_uses set occurred_on=${input.occurred_on}::date,quantity=${input.quantity},state=${input.state},note=${input.note ?? null},revision=${revision} where id=${id}`,
    );
  } else
    await database.execute(
      sql`insert into consumable_uses(id,cycle_id,subject_id,occurred_on,quantity,state,note) values(${id},${cycle.id},${subjectId},${input.occurred_on}::date,${input.quantity},${input.state},${input.note ?? null})`,
    );
  await database.execute(sql`update use_cycles set revision=revision+1 where id=${cycle.id}`);
  return {
    resources: [
      { type: "use_cycle", id: cycle.id, revision: cycle.revision + 1 },
      { type: "consumable_use", id, revision },
    ],
    actualValues: {
      use_cycle_id: cycle.id,
      use_id: id,
      revision: cycle.revision + 1,
      consumed_quantity: totals.quantity,
    },
  };
}
