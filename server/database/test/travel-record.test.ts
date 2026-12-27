import assert from "node:assert/strict";
import test from "node:test";
import { reviewFixture, pgOnly } from "./review-fixture.js";

test(
  "travel record references stay exact across trips, membership, personal diary entries and capped place browsing",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const trip = async (title: string) =>
      String(
        (
          await f.run("travel.create_trip", {
            title,
            starts_on: "2026-12-01",
            ends_on: "2026-12-03",
            time_zone: "Asia/Shanghai",
          })
        ).actual_values.trip_id,
      );
    const first = await trip("冬季行程"),
      other = await trip("另一趟");
    const make = async (name: Parameters<typeof f.run>[0], input: Record<string, unknown>) =>
      (await f.run(name, input)).resources[0]!.id;
    const place = await make("travel.save_place", { name: "海港", latitude: 34.01, longitude: 121.01 });
    const map = await make("travel.save_map", {
      title: "沿海",
      items: [{ place_id: place, status: "candidate" }],
    });
    const day = await make("travel.set_day_plan", {
      trip_id: first,
      plan_date: "2026-12-01",
      items: [{ title: "码头", place_id: place }, { title: "车站" }],
    });
    const check = await make("travel.set_checklist", {
      trip_id: first,
      items: [{ title: "车票", state: "needed" }],
      reason: "出发",
    });
    const version = await make("travel.publish_plan", { trip_id: first });
    const run = await make("travel.start_run", { trip_id: first, plan_version_id: version });
    const diary = await make("travel.save_diary_entry", {
      trip_id: first,
      local_day: "2026-12-01",
      body: "到达海边",
    });
    const track = await make("travel.import_track", {
      trip_id: first,
      gpx: '<gpx version="1.1" creator="test"><trk><name>沿海</name><trkseg><trkpt lat="34.01" lon="121.01"></trkpt></trkseg></trk></gpx>',
    });
    const get = (kind: string, id: string, parent?: string, subject = f.context.subjectId) =>
      f.queries.travelRecord({ ...f.context, subjectId: subject }, { kind, id, trip_id: parent });
    const plan = await get("day_plan", day, first);
    assert.ok(plan.kind === "day_plan");
    const stops = plan.record.items;
    const connection = await make("travel.save_connection", {
      trip_id: first,
      day_plan_id: day,
      plan_revision: 1,
      from_stop_id: stops[0]!.stop_id,
      to_stop_id: stops[1]!.stop_id,
      departure_at: "2026-12-01T10:00:00Z",
      mode: "walk",
      travel_minutes: 12,
      buffer_minutes: 1,
    });
    for (const [kind, id] of [
      ["place", place],
      ["travel_map", map],
    ] as const) {
      assert.equal((await get(kind, id)).record.id, id);
      await assert.rejects(get(kind, id, first), /invalid/);
      await assert.rejects(get(kind, id, undefined, "subject_other_travel"), /not found/);
    }
    await f.pool.query(
      "insert into places(id,subject_id,name,favorite) select 'place_other_'||g,$1,'00',true from generate_series(1,201) g",
      [f.context.subjectId],
    );
    assert.equal((await get("place", place)).record.id, place);
    for (const [kind, id] of [
      ["day_plan", day],
      ["version", version],
      ["run", run],
      ["diary", diary],
      ["track", track],
      ["checklist", check],
      ["connection", connection],
    ] as const) {
      const result = await get(kind, id, first);
      assert.equal(result.record.id, id);
      assert.equal(result.trip_id, first);
      await assert.rejects(get(kind, id, other), /not found/);
      await assert.rejects(get(kind, id), /invalid/);
      await assert.rejects(get(kind, id, first, "subject_other_travel"), /not found/);
    }
    const member = "subject_travel_viewer";
    await f.unitOfWork.ensurePrincipal(member);
    await f.run("travel.set_member", {
      trip_id: first,
      member_subject_id: member,
      role: "viewer",
      visibility: "shared",
    });
    assert.equal((await get("day_plan", day, first, member)).record.id, day);
    await assert.rejects(get("diary", diary, first, member), /not found/);
    await assert.rejects(get("track", track, first, member), /not found/);
    await assert.rejects(get("run", run, first, member), /not found/);
    await f.pool.query("delete from trip_members where trip_id=$1 and subject_id=$2", [first, member]);
    await assert.rejects(get("day_plan", day, first, member), /not found/);
    await assert.rejects(
      f.queries.travelRecord({ ...f.context, effects: new Set() }, { kind: "place", id: place }),
      /denied|permission/i,
    );
  },
);
