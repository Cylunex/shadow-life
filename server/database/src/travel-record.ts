import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { TravelRecordInput } from "@shadow/contracts";
import { readTripConnections } from "./trip-connections.js";
import { tripDiary } from "./library-trip-diary.js";

export async function travelRecord(
  db: Pick<NodePgDatabase, "execute">,
  subject: string,
  v: TravelRecordInput,
  effects: ReadonlySet<string>,
) {
  const { kind, id, trip_id: trip } = v;
  if (trip) {
    const visible = await db.execute(sql`select 1 from trips t where t.id=${trip} and
      (t.subject_id=${subject} or exists(select 1 from trip_members m where m.trip_id=t.id and m.subject_id=${subject}))`);
    if (!visible.rowCount) return;
  }
  switch (kind) {
    case "place":
      return (
        await db.execute(sql`select id,name,address,latitude::text,longitude::text,tags,favorite,revision,
      to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at from places where subject_id=${subject} and id=${id}`)
      ).rows[0];
    case "travel_map":
      return (
        await db.execute(sql`select m.id,m.title,m.description,m.state,m.revision,
      to_char(m.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at,
      coalesce(jsonb_agg(jsonb_build_object('place_id',i.place_id,'position',i.position,'status',i.status,'note',i.note)
        order by i.position) filter(where i.place_id is not null),'[]') items from travel_maps m left join travel_map_items i on i.map_id=m.id
      where m.subject_id=${subject} and m.id=${id} group by m.id`)
      ).rows[0];
    case "track":
      return (
        await db.execute(sql`select id,trip_id,name,points,original_sha256,
      to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at from trip_tracks
      where subject_id=${subject} and trip_id=${trip!} and id=${id}`)
      ).rows[0];
    case "day_plan":
      return (
        await db.execute(sql`select id,trip_id,plan_date::text,items,revision,
      to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at from trip_day_plans
      where trip_id=${trip!} and id=${id}`)
      ).rows[0];
    case "connection":
      return (await readTripConnections(db, subject, trip!, id)).items[0];
    case "diary":
      return (await tripDiary(db, subject, { trip_id: trip!, offset: 0, limit: 1 }, effects, id)).items[0];
    case "checklist":
      return (
        await db.execute(
          sql`select id,trip_id,items,revision from trip_checklists where trip_id=${trip!} and id=${id}`,
        )
      ).rows[0];
    case "version":
      return (
        await db.execute(sql`select id,trip_id,version,label,note,snapshot,content_hash,
      to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at from trip_plan_versions
      where trip_id=${trip!} and id=${id}`)
      ).rows[0];
    case "run":
      return (
        await db.execute(sql`select r.id,r.trip_id,r.plan_version_id,r.state,
      to_char(r.started_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') started_at,
      to_char(r.completed_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') completed_at,
      coalesce((select jsonb_agg(jsonb_build_object('stop_id',o.stop_id,'state',o.state,'note',o.note,'revision',o.revision,
        'occurred_at',to_char(o.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'updated_at',to_char(o.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by o.updated_at,o.stop_id)
        from trip_stop_outcomes o where o.run_id=r.id),'[]') outcomes
      from trip_runs r where r.id=${id} and r.subject_id=${subject} and r.trip_id=${trip!}`)
      ).rows[0];
  }
}
