import { travelRecord } from "./travel-record.js";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { TransactionStore } from "@shadow/kernel";

type Database = Pick<NodePgDatabase, "execute">;

export function travelStore(
  database: Database,
): Pick<
  TransactionStore,
  "travelRecord" | "standaloneVisit" | "travelTrip" | "travelWorkspace" | "travelExportData"
> {
  return {
    travelRecord(subject, input, effects) {
      return travelRecord(database, subject, input, effects);
    },
    async standaloneVisit(subjectId, id) {
      const result =
        await database.execute(sql`select id,trip_id,place_name,latitude::text,longitude::text,occurred_on::text,
        to_char(occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') occurred_at,time_zone,visibility,revision,
        to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') created_at,note,true can_edit
        from active_visits where subject_id=${subjectId} and id=${id} and trip_id is null`);
      return result.rows[0];
    },
    async travelTrip(subjectId, id) {
      const result = await database.execute(sql`select to_jsonb(trip) trip,
      coalesce((select jsonb_agg(case when reservation.subject_id=${subjectId} then to_jsonb(reservation)||jsonb_build_object('can_edit',trip.subject_id=${subjectId} or exists(
            select 1 from trip_members editor where editor.trip_id=trip.id and editor.subject_id=${subjectId} and editor.role='editor'))
          else (to_jsonb(reservation)-'fare_entry_id'-'source_id'-'confirmation_code'-'seat'-'note')||jsonb_build_object('can_edit',false) end order by reservation.starts_at,reservation.id)
        from reservations reservation where reservation.trip_id=trip.id and reservation.voided_at is null
          and (reservation.subject_id=${subjectId} or reservation.visibility='shared')),'[]'::jsonb) reservations,
      coalesce((select jsonb_agg(case when segment.subject_id=${subjectId} then to_jsonb(segment)
          else to_jsonb(segment)-'source_id'-'note' end order by segment.starts_at,segment.id)
        from trip_segments segment where segment.trip_id=trip.id and segment.voided_at is null
          and (segment.subject_id=${subjectId} or segment.visibility='shared')),'[]'::jsonb) segments,
      coalesce((select jsonb_agg(case when visit.subject_id=${subjectId} then to_jsonb(visit)||jsonb_build_object('can_edit',trip.subject_id=${subjectId} or exists(
          select 1 from trip_members editor where editor.trip_id=trip.id and editor.subject_id=${subjectId} and editor.role='editor'))
          else (to_jsonb(visit)-'source_id'-'note')||jsonb_build_object('can_edit',false) end order by visit.occurred_on,visit.id) from active_visits visit where visit.trip_id=trip.id and (visit.subject_id=${subjectId} or visit.visibility='shared')),'[]'::jsonb) visits,
      coalesce((select jsonb_agg(to_jsonb(plan) order by plan.plan_date) from trip_day_plans plan where plan.trip_id=trip.id),'[]'::jsonb) day_plans,
      coalesce((select jsonb_agg(to_jsonb(member)) from trip_members member where member.trip_id=trip.id and (trip.subject_id=${subjectId} or member.visibility='shared' or member.subject_id=${subjectId})),'[]'::jsonb) members,
      coalesce((select jsonb_agg(to_jsonb(plan_version) order by plan_version.version desc) from trip_plan_versions plan_version where plan_version.trip_id=trip.id),'[]'::jsonb) plan_versions,
      coalesce((select jsonb_agg(to_jsonb(run)||jsonb_build_object('outcomes',coalesce((select jsonb_agg(to_jsonb(outcome) order by outcome.updated_at,outcome.stop_id) from trip_stop_outcomes outcome where outcome.run_id=run.id),'[]'::jsonb)) order by run.started_at desc) from trip_runs run where run.trip_id=trip.id and run.subject_id=${subjectId}),'[]'::jsonb) my_runs,
      case when trip.subject_id=${subjectId} then coalesce((select jsonb_agg(to_jsonb(trip_revision) order by trip_revision.revision desc) from trip_revisions trip_revision where trip_revision.trip_id=trip.id),'[]'::jsonb) else '[]'::jsonb end revisions,
      to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as_of
      from trips trip where trip.id=${id} and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId}))`);
      return result.rows[0];
    },
    async travelWorkspace(subjectId, tripId, includeMoney = false) {
      if (tripId) {
        const visible = await database.execute(
          sql`select 1 from trips trip where trip.id=${tripId} and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId}))`,
        );
        if (!visible.rowCount) return undefined;
      }
      const [places, maps, tripList, visits, run, tracks, dayPlans, segments, checklist, clock, spending] =
        await Promise.all([
          database.execute(
            sql`select id,name,address,latitude::text,longitude::text,tags,favorite,revision,to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at from places where subject_id=${subjectId} order by favorite desc,name,id limit 200`,
          ),
          database.execute(
            sql`select map.id,map.title,map.description,map.state,map.revision,to_char(map.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at,coalesce(jsonb_agg(jsonb_build_object('place_id',item.place_id,'position',item.position,'status',item.status,'note',item.note) order by item.position) filter(where item.place_id is not null),'[]'::jsonb) items from travel_maps map left join travel_map_items item on item.map_id=map.id where map.subject_id=${subjectId} group by map.id order by map.updated_at desc,map.id limit 100`,
          ),
          database.execute(
            sql`select trip.id,trip.title,trip.starts_on::text,trip.ends_on::text,trip.time_zone,trip.revision,trip.subject_id=${subjectId} is_owner,member.role,member.visibility,(select version.id from trip_plan_versions version where version.trip_id=trip.id order by version.version desc limit 1) latest_plan_version_id from trips trip left join trip_members member on member.trip_id=trip.id and member.subject_id=${subjectId} where trip.subject_id=${subjectId} or member.subject_id=${subjectId} order by trip.starts_on desc,trip.id limit 50`,
          ),
          database.execute(sql`select visit.id,visit.trip_id,visit.place_name,visit.latitude::text,visit.longitude::text,visit.occurred_on::text,case when visit.occurred_at is null then null else to_char(visit.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end occurred_at,visit.time_zone,visit.visibility,visit.revision,
          (visit.subject_id=${subjectId} and (visit.trip_id is null or trip.subject_id=${subjectId} or exists(
            select 1 from trip_members editor where editor.trip_id=visit.trip_id and editor.subject_id=${subjectId} and editor.role='editor'
          ))) can_edit
          from active_visits visit left join trips trip on trip.id=visit.trip_id
          where (${tripId ?? null}::text is null or visit.trip_id=${tripId ?? null})
            and (visit.subject_id=${subjectId} or (visit.visibility='shared' and (trip.subject_id=${subjectId} or exists(
              select 1 from trip_members member where member.trip_id=visit.trip_id and member.subject_id=${subjectId}
            )))) order by visit.occurred_on desc,visit.id desc limit 1000`),
          tripId
            ? database.execute(
                sql`select jsonb_build_object('id',run.id,'trip_id',run.trip_id,'plan_version_id',run.plan_version_id,'state',run.state,'started_at',to_char(run.started_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'completed_at',case when run.completed_at is null then null else to_char(run.completed_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end,'plan_snapshot',version.snapshot,'plan_version',version.version,'outcomes',coalesce((select jsonb_agg(jsonb_build_object('stop_id',outcome.stop_id,'state',outcome.state,'occurred_at',case when outcome.occurred_at is null then null else to_char(outcome.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end,'note',outcome.note,'revision',outcome.revision,'updated_at',to_char(outcome.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by outcome.updated_at,outcome.stop_id) from trip_stop_outcomes outcome where outcome.run_id=run.id),'[]'::jsonb)) value from trip_runs run join trip_plan_versions version on version.id=run.plan_version_id where run.trip_id=${tripId} and run.subject_id=${subjectId} and run.state='active' limit 1`,
              )
            : Promise.resolve({ rows: [] }),
          database.execute(
            sql`select id,trip_id,name,points,original_sha256,to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at from trip_tracks where subject_id=${subjectId} and (${tripId ?? null}::text is null or trip_id=${tripId ?? null}) order by created_at desc,id desc limit 100`,
          ),
          tripId
            ? database.execute(
                sql`select id,trip_id,plan_date::text,items,revision,to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at from trip_day_plans where trip_id=${tripId} order by plan_date,id`,
              )
            : Promise.resolve({ rows: [] }),
          tripId
            ? database.execute(
                sql`select id,trip_id,mode,origin,destination,case when starts_at is null then null else to_char(starts_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end starts_at,case when ends_at is null then null else to_char(ends_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end ends_at,distance_km::text,case when subject_id=${subjectId} then note end note,visibility,revision from trip_segments where trip_id=${tripId} and voided_at is null and (subject_id=${subjectId} or visibility='shared') order by starts_at,id limit 1000`,
              )
            : Promise.resolve({ rows: [] }),
          tripId
            ? database.execute(
                sql`select id,trip_id,items,revision from trip_checklists where trip_id=${tripId} limit 1`,
              )
            : Promise.resolve({ rows: [] }),
          database.execute<{ as_of: string }>(
            sql`select to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as_of`,
          ),
          tripId && includeMoney
            ? database.execute(sql`
          with linked as (
            select money_entry_id id from trip_money_links where trip_id=${tripId} and subject_id=${subjectId}
            union select fare_entry_id from reservations where trip_id=${tripId} and subject_id=${subjectId} and voided_at is null
          )
          select e.currency,sum(e.amount)::text amount,count(*)::int entries
          from linked join money_entries e on e.id=linked.id join consumption_records r on r.id=e.record_id
          where e.subject_id=${subjectId} and e.entry_type='expense' and r.state='confirmed'
          group by e.currency order by e.currency`)
            : undefined,
        ]);
      return {
        ...(spending ? { trip_spending: spending.rows } : {}),
        places: places.rows,
        maps: maps.rows,
        trips: tripList.rows,
        visits: visits.rows,
        selected_trip_id: tripId ?? null,
        active_run: (run.rows[0] as { value?: unknown } | undefined)?.value ?? null,
        tracks: tracks.rows,
        day_plans: dayPlans.rows,
        segments: segments.rows,
        checklist: checklist.rows[0] ?? null,
        as_of: clock.rows[0]!.as_of,
      };
    },
    async travelExportData(subjectId, tripId) {
      const result = await database.execute(sql`select
      jsonb_build_object('id',trip.id,'title',trip.title,'starts_on',trip.starts_on::text,'ends_on',trip.ends_on::text,'time_zone',trip.time_zone,'note',trip.note,'revision',trip.revision) trip,
      coalesce((select jsonb_agg(to_jsonb(place) order by place.name,place.id) from (select id,name,address,latitude::text,longitude::text,tags,favorite,revision,created_at from places where subject_id=${subjectId} order by name,id limit 200) place),'[]'::jsonb) places,
      coalesce((select jsonb_agg(to_jsonb(map_row) order by map_row.title,map_row.id) from (select map.id,map.title,map.description,map.state,map.revision,map.updated_at,coalesce((select jsonb_agg(jsonb_build_object('place_id',item.place_id,'position',item.position,'status',item.status,'note',item.note) order by item.position) from travel_map_items item where item.map_id=map.id),'[]'::jsonb) items from travel_maps map where map.subject_id=${subjectId} order by map.title,map.id limit 100) map_row),'[]'::jsonb) maps,
      coalesce((select jsonb_agg(jsonb_build_object('id',reservation.id,'trip_id',reservation.trip_id,'reservation_type',reservation.reservation_type,'title',reservation.title,'starts_at',reservation.starts_at,'ends_at',reservation.ends_at,'state',reservation.state,'visibility',reservation.visibility,'origin',reservation.origin,'destination',reservation.destination,'service_number',reservation.service_number,'revision',reservation.revision,'created_at',reservation.created_at)||case when reservation.subject_id=${subjectId} then jsonb_build_object('confirmation_code',reservation.confirmation_code,'seat',reservation.seat,'fare_entry_id',reservation.fare_entry_id,'source_id',reservation.source_id) else '{}'::jsonb end order by reservation.starts_at,reservation.id) from reservations reservation where reservation.trip_id=trip.id and reservation.voided_at is null and (reservation.subject_id=${subjectId} or reservation.visibility='shared')),'[]'::jsonb) reservations,
      coalesce((select jsonb_agg(jsonb_build_object('id',segment.id,'trip_id',segment.trip_id,'mode',segment.mode,'origin',segment.origin,'destination',segment.destination,'starts_at',segment.starts_at,'ends_at',segment.ends_at,'distance_km',segment.distance_km::text,'visibility',segment.visibility,'revision',segment.revision,'voided_at',segment.voided_at,'created_at',segment.created_at)||case when segment.subject_id=${subjectId} then jsonb_build_object('source_id',segment.source_id,'note',segment.note) else '{}'::jsonb end order by segment.starts_at,segment.id) from trip_segments segment where segment.trip_id=trip.id and segment.voided_at is null and (segment.subject_id=${subjectId} or segment.visibility='shared')),'[]'::jsonb) segments,
      coalesce((select jsonb_agg(jsonb_build_object('id',visit.id,'trip_id',visit.trip_id,'place_name',visit.place_name,'latitude',visit.latitude::text,'longitude',visit.longitude::text,'occurred_on',visit.occurred_on::text,'occurred_at',visit.occurred_at,'time_zone',visit.time_zone,'visibility',visit.visibility,'revision',visit.revision,'created_at',visit.created_at)||case when visit.subject_id=${subjectId} then jsonb_build_object('source_id',visit.source_id,'note',visit.note) else '{}'::jsonb end order by visit.occurred_on,visit.id) from active_visits visit where visit.trip_id=trip.id and (visit.subject_id=${subjectId} or visit.visibility='shared')),'[]'::jsonb) visits,
      coalesce((select jsonb_agg(jsonb_build_object('id',plan.id,'trip_id',plan.trip_id,'plan_date',plan.plan_date::text,'items',plan.items,'revision',plan.revision,'created_at',plan.created_at) order by plan.plan_date) from trip_day_plans plan where plan.trip_id=trip.id),'[]'::jsonb) day_plans,
      coalesce((select jsonb_agg(jsonb_build_object('id',version.id,'trip_id',version.trip_id,'version',version.version,'label',version.label,'note',version.note,'snapshot',version.snapshot,'content_hash',version.content_hash,'created_at',version.created_at) order by version.version) from trip_plan_versions version where version.trip_id=trip.id),'[]'::jsonb) plan_versions,
      coalesce((select jsonb_agg(jsonb_build_object('id',track.id,'trip_id',track.trip_id,'name',track.name,'points',track.points,'original_sha256',track.original_sha256,'created_at',track.created_at) order by track.created_at,track.id) from trip_tracks track where track.trip_id=trip.id and track.subject_id=${subjectId}),'[]'::jsonb) tracks
      from trips trip where trip.id=${tripId} and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId}))`);
      return result.rows[0];
    },
  };
}
