import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  localDate,
  rememberMerchantDishSchema,
  takeoutDetailsSchema,
  type merchantMenuInputSchema,
  type merchantMenuResultSchema,
} from "@shadow/contracts";
import {
  conflict,
  inspectTakeoutOrder,
  isDiningOrderServiceLine,
  mergeOrderObservations,
  permissionDenied,
  sha256Fingerprinter,
  type TransactionStore,
} from "@shadow/kernel";

type Database = Pick<NodePgDatabase, "execute">;
type Write = Parameters<TransactionStore["executeDomainWrite"]>[0];

async function defaultMerchant(db: Database, subject: string, on?: string) {
  const r = await db.execute<{
    statement: string;
  }>(sql`select data->>'statement' statement from agent_intentions where subject_id=${subject}
    and scope='daily' and business_key='dining.usual_canteen' and data->>'state'='active' and data->>'assertion'='explicit'
    and data->>'kind'='preference' and data->>'category'='dietary'
    and (data->>'valid_from' is null or (data->>'valid_from')::date<=coalesce(${on ?? null}::date,current_date))
    and (data->>'valid_to_exclusive' is null or coalesce(${on ?? null}::date,current_date)<(data->>'valid_to_exclusive')::date)`);
  return /^常去食堂[：:]\s*([^｜|\n]{1,160})$/u.exec(r.rows[0]?.statement ?? "")?.[1]?.trim() || null;
}

async function resolveMerchant(
  db: Database,
  subject: string,
  merchant: string | undefined,
  effects: ReadonlySet<string>,
) {
  if (merchant) return merchant;
  if (!effects.has("agent.run")) throw permissionDenied("agent.run");
  const name = await defaultMerchant(db, subject);
  if (!name) throw conflict("请指定门店，或先设置常去食堂");
  return name;
}

export async function rememberMerchantDish(
  db: Database,
  { subjectId, command, nextId, context }: Write,
): ReturnType<TransactionStore["executeDomainWrite"]> {
  const v = rememberMerchantDishSchema.parse(command.input),
    effects = context?.effects ?? new Set<string>();
  const merchant = await resolveMerchant(db, subjectId, v.merchant, effects);
  const dishName = (name: string, dish: string, stall: string | null | undefined) =>
    name + "｜" + dish + (stall ? `（${stall}）` : "");
  const normalized = dishName(merchant, v.dish, v.stall).toLowerCase();
  const evidence = v.evidence;
  if (evidence.kind === "meal_intake") {
    if (!effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    const r =
      await db.execute(sql`select i.id from intake_items i join meals m on m.id=i.meal_id where i.id=${evidence.intake_id} and i.meal_id=${evidence.meal_id}
      and i.subject_id=${subjectId} and m.subject_id=${subjectId} and i.effective and m.state='active' for share of i,m`);
    if (!r.rowCount) throw conflict("餐次或摄入出处不可用");
  } else if (evidence.kind === "menu_photo") {
    if (!effects.has("library.item.read")) throw permissionDenied("library.item.read");
    const r =
      await db.execute(sql`select l.id from library_items l join sources s on s.id=l.source_id and s.subject_id=l.subject_id
      join asset_versions v on v.id=s.asset_version_id join assets a on a.id=v.asset_id and a.subject_id=l.subject_id
      where l.subject_id=${subjectId} and l.id=${evidence.library_item_id} and a.media_type like 'image/%'
      and not exists(select 1 from capture_screenshot_sources c where c.item_id=l.id and c.deleted_at is not null)`);
    if (!r.rowCount) throw conflict("菜单照片不可用");
  }
  await db.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${subjectId + ":food:" + normalized},7))`,
  );
  const existing = (
    await db.execute<{
      id: string;
      name: string;
      revision: number;
      state: string;
      stall: string | null;
      merchant: string | null;
      dish: string | null;
    }>(sql`
    select f.id,f.name,f.revision,f.state,m.stall,m.merchant,m.dish from food_references f left join merchant_foods m on m.food_id=f.id
    where f.subject_id=${subjectId} and ((lower(m.merchant)=lower(${merchant}) and lower(m.dish)=lower(${v.dish})
      and (${v.food_id ?? null}::text is not null or lower(m.stall) is not distinct from lower(${v.stall ?? null}::text)))
    or (m.food_id is null and (lower(trim(f.name))=${normalized}
      or (${v.food_id ?? null}::text is not null and lower(trim(f.name))=${dishName(merchant, v.dish, null).toLowerCase()}))))
    and (${v.food_id ?? null}::text is null or f.id=${v.food_id ?? null})
    order by m.food_id nulls last,f.id limit 1 for update of f`)
  ).rows[0];
  if (v.food_id && (!existing || existing.revision !== v.expected_revision))
    throw conflict("菜品已变化或不可用，请重新读取");
  if (existing?.state === "archived") throw conflict("该菜品已归档");
  if (existing && v.profile && !v.food_id) throw conflict("补充已有菜品档案需要食品编号与版本");
  const stall = v.stall === undefined ? (existing?.stall ?? null) : v.stall,
    id = existing?.id ?? nextId("food");
  const fullName = dishName(existing?.merchant ?? merchant, existing?.dish ?? v.dish, stall);
  if (fullName.length > 200) throw conflict("门店与菜名合计超过食品名称长度");
  const rename = existing && v.stall !== undefined && fullName !== existing.name;
  if (existing && (stall !== existing.stall || rename)) {
    const occupied =
      await db.execute(sql`select 1 from merchant_foods where subject_id=${subjectId} and lower(merchant)=lower(${merchant})
      and lower(dish)=lower(${v.dish}) and lower(stall) is not distinct from lower(${stall}::text) and food_id<>${id}
      union all
      select 1 from food_references where subject_id=${subjectId} and lower(trim(name))=lower(${fullName}) and id<>${id}`);
    if (occupied.rowCount) throw conflict("这个档口已有同名菜，请使用已有编号");
  }
  if (!existing)
    await db.execute(
      sql`insert into food_references(id,subject_id,name,provenance) values(${id},${subjectId},${fullName},${evidence.note ?? null})`,
    );
  let revision = existing?.revision ?? 1;
  const profile = v.profile ? JSON.stringify(v.profile) : null;
  if (existing && (v.profile || stall !== existing.stall || rename)) {
    await db.execute(sql`insert into food_revisions(food_id,revision,snapshot,reason)
      select f.id,f.revision,to_jsonb(f)||jsonb_build_object('merchant_profile',m.profile,'stall',m.stall),${evidence.note ?? "本人补充菜品档案"}
      from food_references f left join merchant_foods m on m.food_id=f.id where f.id=${id}`);
    await db.execute(
      sql`update food_references set name=${rename ? fullName : existing.name},revision=revision+1,updated_at=now() where id=${id}`,
    );
    revision++;
  }
  await db.execute(sql`insert into merchant_foods(food_id,subject_id,merchant,dish,stall,profile)
    values(${id},${subjectId},${merchant},${v.dish},${stall},${profile}::jsonb)
    on conflict(food_id) do update set stall=excluded.stall,profile=coalesce(excluded.profile,merchant_foods.profile)`);
  const key =
    evidence.kind === "meal_intake"
      ? evidence.intake_id
      : evidence.kind === "menu_photo"
        ? evidence.library_item_id
        : sha256Fingerprinter.fingerprint(evidence.note);
  await db.execute(sql`insert into merchant_food_evidence(food_id,kind,source_key,meal_id,intake_id,library_item_id,note)
    values(${id},${evidence.kind},${key},${evidence.kind === "meal_intake" ? evidence.meal_id : null},${evidence.kind === "meal_intake" ? evidence.intake_id : null},
      ${evidence.kind === "menu_photo" ? evidence.library_item_id : null},${evidence.note ?? null}) on conflict do nothing`);
  if (v.stall_price) {
    const price = v.stall_price;
    // Same effective date is immutable, including under concurrent writers.
    const saved =
      await db.execute(sql`insert into merchant_stall_prices(subject_id,merchant,stall,price_name,valid_from,valid_to_exclusive,terms,evidence_note)
      values(${subjectId},${merchant.toLowerCase()},${price.stall},${price.price_name},${price.valid_from}::date,${price.valid_to_exclusive ?? null}::date,${JSON.stringify(price.terms)}::jsonb,${price.evidence_note})
      on conflict(subject_id,merchant,stall,price_name,valid_from) do update set terms=excluded.terms
      where merchant_stall_prices.terms=excluded.terms and merchant_stall_prices.valid_to_exclusive is not distinct from excluded.valid_to_exclusive
        and merchant_stall_prices.evidence_note=excluded.evidence_note returning valid_from`);
    if (!saved.rowCount) throw conflict("该档口价目在此生效日已有不同依据或价格");
  }
  return {
    resources: [{ type: "food", id, revision }],
    actualValues: { food_id: id, merchant, dish: v.dish, revision, reused: !!existing },
  };
}

async function capturedDiningOrders(
  db: Database,
  subject: string,
  from: string,
  to: string,
  zone: string,
  merchant?: string,
) {
  const result = await db.execute<{
    id: string;
    record_id: string | null;
    source_ids: string[];
    captured_on: string;
    observations: Parameters<typeof mergeOrderObservations>[0];
  }>(sql`
    select o.id,r.id record_id,
      array_agg(a.id order by a.started_at,a.id) source_ids,
      (max(a.started_at) at time zone ${zone})::date::text captured_on,
      jsonb_agg(s.fields order by a.started_at,a.id) observations
    from capture_orders o join capture_order_sources s on s.order_id=o.id
    join activity_captures a on a.id=s.capture_id and a.subject_id=o.subject_id and a.deleted_at is null
    left join consumption_records r on r.id=o.record_id and r.subject_id=o.subject_id and r.state='confirmed'
    where o.subject_id=${subject} and not o.conflict and jsonb_typeof(o.fields->'takeout')='object'
      ${merchant ? sql`and lower(trim(o.fields->>'merchant'))=lower(${merchant})` : sql``}
      and a.started_at>=${from}::date::timestamp at time zone ${zone}
      and a.started_at<(${to}::date+1)::timestamp at time zone ${zone}
    group by o.id,r.id having bool_or(jsonb_typeof(s.fields->'takeout')='object')
    order by max(a.started_at) desc,o.id limit 150`);
  const candidates = result.rows.flatMap((row) => {
    const merged = mergeOrderObservations(row.observations);
    const { merchant: name, takeout, order_time } = merged.fields;
    if (merged.conflict || typeof name !== "string" || !name.trim()) return [];
    if (merchant && name.trim().toLowerCase() !== merchant.toLowerCase()) return [];
    const details = takeoutDetailsSchema.safeParse(takeout);
    if (!details.success || /取消|退款/u.test(details.data.delivery_status ?? "")) return [];
    const orderDate = localDate.safeParse(
      typeof order_time === "string" ? order_time.slice(0, 10) : undefined,
    );
    const date = orderDate.success ? orderDate.data : row.captured_on;
    // The chosen takeout payload is one complete observation, so keep its
    // own source rather than linking whichever screenshot arrived last.
    const sourceIndex = row.observations.findIndex(
      (value) => "takeout" in value && value.takeout === takeout,
    );
    const source_id = row.source_ids[sourceIndex];
    if (!source_id || date < from || date > to) return [];
    return [
      {
        id: row.id,
        record_id: row.record_id,
        source_id,
        merchant: name.trim(),
        date,
        extracted: details.data,
      },
    ];
  });
  if (!candidates.length) return [];
  const ids = sql.join(
    candidates.map((order) => sql`${order.source_id}`),
    sql`,`,
  );
  const sources = await db.execute<{ id: string; text: string | null }>(sql`
    select id,text from activity_captures where subject_id=${subject} and deleted_at is null and id in (${ids})`);
  const originals = new Map(sources.rows.map((row) => [row.id, row.text]));
  return candidates.flatMap(({ extracted, ...order }) => {
    if (!originals.has(order.source_id)) return [];
    const original = originals.get(order.source_id);
    const rechecked = original ? inspectTakeoutOrder(original) : null;
    // This exact source is already bound to the stored order. A crop may
    // omit the number, while its visible product titles remain usable.
    const detail = rechecked?.takeout.platform === extracted.platform ? rechecked.takeout : extracted;
    const items = [
      ...new Set(
        detail.items
          .filter((item) => !item.option && !isDiningOrderServiceLine(item.name))
          .map((item) => item.name.trim())
          .filter(Boolean),
      ),
    ];
    return items.length ? [{ ...order, items, linked_meal: false }] : [];
  });
}

type MenuFilters = ReturnType<typeof merchantMenuInputSchema.parse>;
type MenuResult = ReturnType<typeof merchantMenuResultSchema.parse>;
type Directory = NonNullable<MenuResult["directory"]>;
type Statistics = NonNullable<MenuResult["statistics"]>;

async function diningOverview(db: Database, subject: string, v: MenuFilters, effects: ReadonlySet<string>) {
  const zone = v.time_zone ?? "UTC";
  const window = (
    await db.execute<{ from: string; to: string }>(sql`
    select (local_day-29)::text "from",local_day::text "to" from
    (select coalesce(${v.on ?? null}::date,(now() at time zone ${zone})::date) as local_day) days`)
  ).rows[0]!;
  const offset = v.stats_offset ?? 0;
  const fields = [];
  if (v.browse)
    fields.push(sql`
    coalesce((select jsonb_agg(s order by s.meals desc,s.menu_items desc,s.name) from store_summary s),'[]') merchants,
    coalesce((select jsonb_agg(to_jsonb(f)-'last_eaten_on' order by f.meals desc,f.last_eaten_on desc,f.name,f.merchant,f.food_id) from frequent f),'[]') dishes`);
  if (v.stats)
    fields.push(sql`
    (select count(*)::int from filtered) dish_count,
    (select count(distinct ids.meal_id)::int from filtered cross join lateral unnest(source_meals) ids(meal_id)) meal_count,
    coalesce((select jsonb_agg(p order by p.meals desc,p.last_eaten_on desc,p.name,p.merchant,p.food_id) from page p),'[]') items`);
  const result = await db.execute<{
    merchants: Directory["merchants"];
    dishes: Directory["dishes"];
    items: Statistics["items"];
    meal_count: number;
    dish_count: number;
  }>(sql`
    with catalog as (
      select f.id,m.merchant,m.dish,m.stall from merchant_foods m
      join food_references f on f.id=m.food_id and f.subject_id=m.subject_id
      where m.subject_id=${subject} and f.state='active'
      union all
      select f.id,split_part(f.name,'｜',1),split_part(f.name,'｜',2),null from food_references f
      where f.subject_id=${subject} and f.state='active' and f.name ~ '^[^｜|]+｜[^｜|]+$'
        and nullif(trim(f.provenance),'') is not null and not exists(select 1 from merchant_foods m where m.food_id=f.id)
    ), intakes as (
      select m.id meal_id,m.occurred_on,m.occurred_at,i.id,i.name,i.food_ref_id,i.dish_profile_snapshot snapshot
      from meals m join intake_items i on i.meal_id=m.id and i.subject_id=m.subject_id
      where m.subject_id=${subject} and m.state='active' and m.occurred_on between ${window.from}::date and ${window.to}::date
        and i.effective and coalesce(i.consumed_fraction,1)>0 and nullif(trim(i.name),'') is not null
    ), evidenced as (
      -- Menu backfills can bind an existing intake without rewriting the diary.
      select i.id,min(e.food_id) food_id from intakes i
      join merchant_food_evidence e on e.kind='meal_intake' and e.meal_id=i.meal_id and e.intake_id=i.id
      join catalog c on c.id=e.food_id
      left join catalog direct on direct.id=i.food_ref_id
      where direct.id is null and not exists (
        -- Legacy links identify an intake, but do not identify its revision.
        select 1 from intake_item_revisions r where r.item_id=i.id and
          (r.snapshot->>'name' is distinct from i.name
            or coalesce(r.snapshot->>'foodRefId',r.snapshot->>'food_ref_id') is distinct from i.food_ref_id)
      )
      group by i.id having count(distinct e.food_id)=1
    ), eaten as (
      select i.meal_id,i.occurred_on,i.occurred_at,
        coalesce(case when e.id is not null then c.dish end,nullif(i.snapshot->>'dish',''),c.dish,trim(i.name)) name,
        coalesce(case when e.id is not null then c.merchant end,nullif(i.snapshot->>'merchant',''),c.merchant) item_merchant,
        case when e.id is null and i.snapshot ? 'stall' then i.snapshot->>'stall' else c.stall end stall,
        coalesce(c.id,case when i.snapshot->>'merchant' is not null then i.food_ref_id end) food_id
      from intakes i left join evidenced e on e.id=i.id left join catalog c on c.id=coalesce(e.food_id,i.food_ref_id)
    ), meal_ids as (select distinct meal_id from eaten),
    candidates as (
      select meal_id,item_merchant merchant,1 priority from eaten where item_merchant is not null
      union all
      select l.meal_id,trim(p.merchant),2 from meal_ids m join meal_consumption_links l on l.meal_id=m.meal_id and l.subject_id=${subject}
      join consumption_records r on r.id=l.consumption_record_id and r.subject_id=l.subject_id and r.state='confirmed'
      join purchases p on p.record_id=r.id and p.subject_id=r.subject_id where nullif(trim(p.merchant),'') is not null
    ), ranked as (
      select *,dense_rank() over(partition by meal_id order by priority) strength from candidates
    ), meal_merchants as (
      select meal_id,min(merchant) merchant from ranked where strength=1
      group by meal_id having count(distinct lower(merchant))=1
    ), visits as (
      select meal_id,item_merchant merchant from eaten where item_merchant is not null
      union select meal_id,merchant from meal_merchants
    ), stores as (
      select merchant,count(*)::int menu_items,0 meals from catalog group by merchant
      union all
      select min(merchant),0,count(distinct meal_id)::int from visits group by lower(merchant)
    ), store_summary as (
      select min(merchant) name,sum(menu_items)::int menu_items,sum(meals)::int meals from stores
      where length(merchant)<=160 and merchant !~ '[｜|[:cntrl:]]'
      group by lower(merchant) order by meals desc,menu_items desc,name limit 100
    ), named as (
      select e.*,coalesce(e.item_merchant,m.merchant) merchant from eaten e left join meal_merchants m on m.meal_id=e.meal_id
    ), unique_menu_names as (
      select lower(merchant) merchant_key,lower(dish) dish_key,min(id) food_id,min(stall) stall from catalog
      group by lower(merchant),lower(dish) having count(*)=1
    ), dish_facts as (
      select n.meal_id,n.occurred_on,n.occurred_at,n.name,n.merchant,coalesce(n.food_id,u.food_id) food_id,
        coalesce(n.stall,u.stall) stall from named n left join unique_menu_names u on n.food_id is null
        and lower(n.merchant)=u.merchant_key and lower(n.name)=u.dish_key
    ), grouped as (
      select min(name) name,min(merchant) merchant,food_id,
        (array_agg(stall order by occurred_on desc,occurred_at desc nulls last,meal_id desc,stall nulls last))[1] stall,
        count(distinct meal_id)::int meals,max(occurred_on)::text last_eaten_on,
        array_agg(distinct meal_id) source_meals,
        (array_agg(meal_id order by occurred_on desc,occurred_at desc nulls last,meal_id desc))[1] meal_id
      from dish_facts group by lower(merchant),food_id,case when food_id is null then lower(name) end
    ), frequent as (
      select name,merchant,food_id,meals,meal_id,last_eaten_on from grouped where meals>1
      ${v.merchant ? sql`and lower(merchant)=lower(${v.merchant})` : sql``}
      order by meals desc,last_eaten_on desc,name,merchant,food_id limit 12
    ), filtered as (
      select * from grouped where true
      ${v.merchant ? sql`and lower(merchant)=lower(${v.merchant})` : sql``}
      ${v.query ? sql`and strpos(lower(name),lower(${v.query}))>0` : sql``}
    ), page as (
      select name,merchant,stall,food_id,meals,last_eaten_on,meal_id from filtered order by meals desc,last_eaten_on desc,name,merchant,food_id
      limit ${v.limit} offset ${offset}
    )
    select ${sql.join(fields, sql`,`)}`);
  const row = result.rows[0]!;
  const statistics: Statistics | undefined = v.stats
    ? {
        ...window,
        merchant: v.merchant ?? null,
        meals: row.meal_count,
        dishes: row.dish_count,
        items: row.items,
        next_offset: offset + v.limit < row.dish_count ? offset + v.limit : null,
      }
    : undefined;
  if (!v.browse) return { statistics, directory: undefined };
  const default_merchant = effects.has("agent.run") ? await defaultMerchant(db, subject, window.to) : null;
  const takeout = effects.has("library.item.read")
    ? await capturedDiningOrders(db, subject, window.from, window.to, zone, v.merchant)
    : [];
  return {
    statistics,
    directory: { ...window, merchants: row.merchants, dishes: row.dishes, default_merchant, takeout },
  };
}

export async function merchantMenu(
  db: Database,
  subject: string,
  v: MenuFilters,
  effects: ReadonlySet<string>,
) {
  const overview: Pick<MenuResult, "statistics" | "directory"> =
    v.browse || v.stats ? await diningOverview(db, subject, v, effects) : {};
  // A statistics page needs no menu evidence or stall prices. Browsing or
  // explicitly requesting profiles/menu pagination still returns the menu.
  if (v.stats && !v.browse && !v.with_profiles && !v.after)
    return { merchant: v.merchant ?? "", items: [], next: null, ...overview };
  const selected = v.food_id
    ? await db.execute<{
        merchant: string;
      }>(sql`select coalesce(m.merchant,split_part(f.name,'｜',1)) merchant
    from food_references f left join merchant_foods m on m.food_id=f.id and m.subject_id=f.subject_id
    where f.subject_id=${subject} and f.id=${v.food_id} and f.state='active'
      and (m.food_id is not null or f.name ~ '^[^｜|]+｜[^｜|]+$' and nullif(trim(f.provenance),'') is not null)`)
    : undefined;
  const merchant = v.food_id
    ? selected?.rows[0]?.merchant
    : (v.merchant ??
      (overview.directory
        ? overview.directory.default_merchant
        : v.stats
          ? null
          : await resolveMerchant(db, subject, undefined, effects)));
  if (!merchant) return { merchant: "", items: [], next: null, ...overview };
  const rows = await db.execute<{ id: string }>(sql`with menu as (
    select food_id,dish,stall,profile from merchant_foods where subject_id=${subject} and lower(merchant)=lower(${merchant})
    union all
    select f.id,split_part(f.name,'｜',2),null::text,null::jsonb from food_references f where f.subject_id=${subject}
      and lower(split_part(f.name,'｜',1))=lower(${merchant}) and f.name ~ '^[^｜|]+｜[^｜|]+$'
      and nullif(trim(f.provenance),'') is not null
      and not exists(select 1 from merchant_foods m where m.food_id=f.id)
  ) select f.id,m.dish,f.name,f.revision,f.serving_amount::text,f.serving_unit,f.nutrients,f.provenance,
    ${v.with_profiles ? sql`coalesce(m.profile,'{"aliases":[]}'::jsonb)||jsonb_build_object('stall',m.stall) profile,` : sql``}
    coalesce((select jsonb_agg(jsonb_build_object('kind',e.kind,'meal_id',e.meal_id,'intake_id',e.intake_id,'library_item_id',e.library_item_id,'note',e.note)
      order by e.kind,e.source_key) from merchant_food_evidence e where e.food_id=f.id and (e.kind<>'menu_photo' or (${effects.has("library.item.read")} and not exists(
      select 1 from capture_screenshot_sources c where c.item_id=e.library_item_id and c.deleted_at is not null)))
      and (e.kind<>'meal_intake' or exists(select 1 from intake_items i join meals m on m.id=i.meal_id where i.id=e.intake_id and i.effective and m.state='active'))),'[]') evidence
    from menu m join food_references f on f.id=m.food_id
    where f.subject_id=${subject} and f.state='active'
    ${v.food_id ? sql`and f.id=${v.food_id}` : sql` `}
    ${
      v.query
        ? sql`and (strpos(lower(m.dish),lower(${v.query}))>0 or exists(
      select 1 from jsonb_array_elements_text(coalesce(m.profile->'aliases','[]')) alias where strpos(lower(alias),lower(${v.query}))>0))`
        : sql``
    }
    ${v.after ? sql`and f.id>${v.after}` : sql` `} order by f.id limit ${v.limit + 1}`);
  const items = rows.rows.slice(0, v.limit);
  if (v.food_id) return { merchant, items, next: null };
  const prices = await db.execute(sql`with periods as (
    select *,least(valid_to_exclusive,lead(valid_from) over(partition by stall,price_name order by valid_from)) until
    from merchant_stall_prices where subject_id=${subject} and merchant=${merchant.toLowerCase()})
    select stall,price_name,valid_from::text,until::text valid_to_exclusive,terms,evidence_note from periods
    where valid_from<=coalesce(${v.on ?? null}::date,current_date) and (until is null or until>coalesce(${v.on ?? null}::date,current_date))
    order by stall,price_name`);
  return {
    merchant,
    items,
    ...overview,
    stall_prices: prices.rows.map((p) => ({ ...p, valid_to_exclusive: p.valid_to_exclusive ?? undefined })),
    next: rows.rows.length > v.limit ? items.at(-1)!.id : null,
  };
}
