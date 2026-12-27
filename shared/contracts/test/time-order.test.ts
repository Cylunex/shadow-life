import assert from "node:assert/strict";
import test from "node:test";
import {
  createAgentContextPackInputSchema,
  correctReservationInputSchema,
  healthSleepPayloadSchema,
} from "../src/schemas.js";

test("compare instants across offsets and keep omitted visibility unset", () => {
  const starts_at = "2026-12-16T22:00:00+08:00",
    ends_at = "2026-12-16T16:00:00Z";
  const correction = {
    reservation_id: "res_example",
    expected_revision: 1,
    reservation_type: "hotel",
    title: "酒店",
    state: "confirmed",
    reason: "时间",
  };
  assert.equal(
    correctReservationInputSchema.parse({ ...correction, starts_at, ends_at }).visibility,
    undefined,
  );
  assert.equal(
    correctReservationInputSchema.safeParse({ ...correction, starts_at: ends_at, ends_at: starts_at })
      .success,
    false,
  );
  const pack = { object_refs: [{ kind: "meal", id: "meal_example", revision: 1 }] };
  assert.equal(
    createAgentContextPackInputSchema.safeParse({ ...pack, valid_from: starts_at, valid_to: ends_at })
      .success,
    true,
  );
  assert.equal(
    createAgentContextPackInputSchema.safeParse({ ...pack, valid_from: ends_at, valid_to: starts_at })
      .success,
    false,
  );
  const sleep = { wake_date: "2026-12-17", time_zone: "Asia/Shanghai", total_minutes: 120 };
  assert.equal(
    healthSleepPayloadSchema.safeParse({ ...sleep, started_at: starts_at, ended_at: ends_at }).success,
    true,
  );
  assert.equal(
    healthSleepPayloadSchema.safeParse({ ...sleep, started_at: ends_at, ended_at: starts_at }).success,
    false,
  );
});
