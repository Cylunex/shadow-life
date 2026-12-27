import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { recipeStockInputSchema, type KitchenDay } from "@shadow/contracts";
import {
  conflict,
  estimateTotals,
  foodKey,
  kitchenNeeds,
  quantityMicros,
  type KitchenEntry,
  type KitchenLot,
  type TransactionStore,
} from "@shadow/kernel";
import { priceSamples } from "./purchase-prices.js";

type Database = Pick<NodePgDatabase, "execute">;
type Write = Parameters<TransactionStore["executeDomainWrite"]>[0];
type Take = KitchenDay["takes"][number];
type SavedLot = Take["lots"][number] & { revision: number };
type Quote = NonNullable<KitchenDay["needs"][number]["quote"]>;

async function addQuotes(db: Database, subject: string, on: string, needs: KitchenDay["needs"]) {
  const gaps = needs.flatMap(({ name, unit, missing }, idx) =>
    !unit || !missing || missing === "0" ? [] : [{ name, unit, missing, idx }],
  );
  if (!gaps.length) return [];
  // The latest comparable purchase per ingredient is a single estimate, never a sum of alternative offers.
  const quotes = await db.execute<Quote & { idx: number }>(sql`${priceSamples(subject)}, gaps as (
    select idx,name,case lower(unit) when 'g' then 'kg' when '克' then 'kg' when '公斤' then 'kg' when '千克' then 'kg'
      when 'kg' then 'kg' when 'ml' then 'L' when '毫升' then 'L' when 'l' then 'L' when '升' then 'L' when '件' then '件' end base_unit,
      missing/(case when lower(unit) in ('g','克','ml','毫升') then 1000 else 1 end) need
    from jsonb_to_recordset(${JSON.stringify(gaps)}::jsonb) g(idx int,name text,unit text,missing numeric)
  ), orders as (
    select g.idx,s.record_id,s.merchant,s.occurred_on,s.currency,s.base_unit,s.price_basis,g.need,
      round(sum(s.line_amount-s.discount-s.line_refund)/sum(s.quantity),6) price
    from gaps g join samples s on lower(trim(s.product))=lower(trim(g.name)) and s.base_unit=g.base_unit
    where s.unit_price>0 and s.occurred_on<=${on}::date
    group by g.idx,s.record_id,s.merchant,s.occurred_on,s.currency,s.base_unit,s.price_basis,g.need
  )
  select distinct on (idx) idx,record_id,merchant,occurred_on::text,currency,base_unit,price_basis,
    price::text unit_price,round(price*need,6)::text amount
  from orders where round(price*need,6)>0 order by idx,occurred_on desc,price_basis asc,record_id desc`);
  for (const { idx, ...quote } of quotes.rows) needs[idx]!.quote = quote;
  if (!quotes.rows.length) return [];
  const budgets = await db.execute<{ currency: string; budget: string; spent: string }>(sql`
    select b.currency,b.amount::text budget,coalesce((select sum(e.amount) from money_entries e
      join consumption_records r on r.id=e.record_id and r.state='confirmed'
      where e.subject_id=b.subject_id and e.currency=b.currency and e.entry_type='expense'
      and e.occurred_on>=date_trunc('month',${on}::date) and e.occurred_on<date_trunc('month',${on}::date)+interval '1 month'),0)::text spent
    from budgets b where b.subject_id=${subject} and b.period=${on.slice(0, 7)} and b.category is null`);
  return estimateTotals(needs, new Map(budgets.rows.map(({ currency, ...row }) => [currency, row])));
}

export async function readKitchenDay(
  db: Database,
  subject: string,
  on: string,
  prices: boolean,
): Promise<KitchenDay> {
  const entries = await db.execute<KitchenEntry>(sql`
    select e.id entry_id,p.revision plan_revision,e.title,e.meal_type,e.servings::text,
      coalesce(e.recipe_snapshot->'items','[]'::jsonb) ingredients
    from meal_plans p join meal_plan_entries e on e.meal_plan_id=p.id
    where p.subject_id=${subject} and p.state='active' and e.plan_date=${on}::date
    and not exists(select 1 from recipe_stock_takes t where t.subject_id=p.subject_id and t.entry_id=e.id and t.undone_at is null)
    order by (e.meal_type='dinner') desc,p.id,e.position,e.id`);
  const names = [
    ...new Set(entries.rows.flatMap((e) => e.ingredients.map((i) => i.name.trim().toLowerCase()))),
  ];
  const lots = names.length
    ? await db.execute<KitchenLot>(sql`
    select id lot_id,name,unit,quantity::text,revision,expires_on::text from food_stock_lots
    where subject_id=${subject} and (expires_on is null or expires_on>=${on}::date)
      and lower(trim(name)) in (select jsonb_array_elements_text(${JSON.stringify(names)}::jsonb))
    order by expires_on nulls last,created_at,id`)
    : { rows: [] };
  const { meals, needs } = kitchenNeeds(entries.rows, lots.rows);
  const takes = await db.execute<Take>(sql`select id take_id,title,entry_id,
    (select jsonb_agg(line-'revision') from jsonb_array_elements(lots) line) lots
    from recipe_stock_takes where subject_id=${subject} and taken_on=${on}::date and undone_at is null order by created_at desc,id`);
  return {
    on,
    meals,
    needs,
    takes: takes.rows,
    ...(prices ? { estimates: await addQuotes(db, subject, on, needs) } : {}),
  };
}

export async function writeRecipeStock(
  db: Database,
  { subjectId, command, nextId }: Write,
): ReturnType<TransactionStore["executeDomainWrite"]> {
  const v = recipeStockInputSchema.parse(command.input);
  let lines: SavedLot[], id: string;
  if (v.action === "take" && v.lots && v.entry_id && v.on && v.expected_plan_revision) {
    const meal = (
      await db.execute<KitchenEntry>(sql`
      select e.title,e.recipe_snapshot->'items' ingredients from meal_plan_entries e join meal_plans p on p.id=e.meal_plan_id
      where e.id=${v.entry_id} and p.subject_id=${subjectId} and p.state='active' and p.revision=${v.expected_plan_revision}
        and e.recipe_snapshot is not null and e.plan_date=${v.on}::date and e.plan_date<=(now() at time zone p.time_zone)::date for update of p`)
    ).rows[0];
    if (!meal) throw conflict("请选择当天或过去的有效餐单食谱，修改后请刷新");
    const allowed = new Set(meal.ingredients.map((i) => foodKey(i.name, i.unit)));
    const batches = await db.execute<KitchenLot>(sql`
      select id lot_id,name,quantity::text,unit,revision,expires_on::text from food_stock_lots
      where subject_id=${subjectId} and id in (${sql.join(
        v.lots.map((l) => sql`${l.lot_id}`),
        sql`,`,
      )})
        and (expires_on is null or expires_on>=${v.on}::date) order by id for update`);
    const byId = new Map(batches.rows.map((l) => [l.lot_id, l]));
    lines = v.lots.map((input) => {
      const lot = byId.get(input.lot_id);
      if (
        !lot ||
        lot.revision !== input.expected_revision ||
        !allowed.has(foodKey(lot.name, lot.unit)) ||
        quantityMicros(lot.quantity) < quantityMicros(input.quantity)
      )
        throw conflict("批次已变化、过期、余量不足或不属于此食谱");
      return { ...lot, quantity: input.quantity };
    });
    id = nextId("recipe_take");
    const inserted =
      await db.execute(sql`insert into recipe_stock_takes(id,subject_id,entry_id,title,taken_on,lots)
      values(${id},${subjectId},${v.entry_id},${meal.title},${v.on}::date,${JSON.stringify(lines)}::jsonb) on conflict do nothing`);
    if (!inserted.rowCount) throw conflict("本餐已扣减，修改用量请先撤销");
  } else {
    id = v.take_id!;
    const row = (
      await db.execute<{ lots: SavedLot[] }>(sql`update recipe_stock_takes set undone_at=now()
      where id=${id} and subject_id=${subjectId} and undone_at is null returning lots`)
    ).rows[0];
    if (!row) throw conflict("扣减记录不存在或已撤销");
    lines = row.lots;
    await db.execute(sql`select id from food_stock_lots where subject_id=${subjectId} and id in
      (${sql.join(
        lines.map((l) => sql`${l.lot_id}`),
        sql`,`,
      )}) order by id for update`);
  }
  const resources = [];
  for (const line of lines) {
    // An absolute manual stock count supersedes earlier deltas. Other recipe deltas are additive.
    if (v.action === "undo") {
      const counted = await db.execute(sql`select 1 from food_stock_lot_revisions
        where lot_id=${line.lot_id} and revision>${line.revision} and recipe_take_id is null limit 1`);
      if (counted.rowCount) throw conflict("此后已有手工盘点，不能自动加回，请核对库存");
    }
    await db.execute(sql`insert into food_stock_lot_revisions(lot_id,revision,snapshot,recipe_take_id)
      select id,revision,to_jsonb(l),${id} from food_stock_lots l where l.id=${line.lot_id} and l.subject_id=${subjectId}`);
    const updated = (
      await db.execute<{ revision: number }>(sql`update food_stock_lots set
      quantity=quantity+${v.action === "take" ? "-" + line.quantity : line.quantity}::numeric,revision=revision+1,updated_at=now()
      where id=${line.lot_id} and subject_id=${subjectId} returning revision`)
    ).rows[0];
    if (!updated) throw conflict("库存批次已不存在");
    resources.push({ type: "food_stock_lot" as const, id: line.lot_id, revision: updated.revision });
  }
  return { resources, actualValues: { take_id: id, action: v.action, lot_count: lines.length } };
}
