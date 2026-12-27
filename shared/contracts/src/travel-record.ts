import { z } from "zod";
import {
  stableId,
  travelWorkspaceResultSchema,
  travelTripResultSchema,
  tripDiaryResultSchema,
  tripConnectionsResultSchema,
} from "./schemas.js";

export const travelRecordInputSchema = z
  .object({
    kind: z.enum([
      "place",
      "travel_map",
      "track",
      "day_plan",
      "connection",
      "diary",
      "checklist",
      "version",
      "run",
    ]),
    id: stableId,
    trip_id: stableId.optional(),
  })
  .strict()
  .refine((v) => ["place", "travel_map"].includes(v.kind) === !v.trip_id, {
    message: "trip_id must match the record kind",
  });
export type TravelRecordInput = z.infer<typeof travelRecordInputSchema>;
const work = travelWorkspaceResultSchema.shape,
  detail = travelTripResultSchema.shape;
export const travelRecordResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("place"), trip_id: z.null(), record: work.places.element }),
  z.object({ kind: z.literal("travel_map"), trip_id: z.null(), record: work.maps.element }),
  z.object({ kind: z.literal("track"), trip_id: stableId, record: work.tracks.element }),
  z.object({ kind: z.literal("day_plan"), trip_id: stableId, record: work.day_plans.element }),
  z.object({
    kind: z.literal("connection"),
    trip_id: stableId,
    record: tripConnectionsResultSchema.shape.items.element,
  }),
  z.object({
    kind: z.literal("diary"),
    trip_id: stableId,
    record: tripDiaryResultSchema.shape.items.element,
  }),
  z.object({ kind: z.literal("checklist"), trip_id: stableId, record: work.checklist.unwrap() }),
  z.object({ kind: z.literal("version"), trip_id: stableId, record: detail.plan_versions.element }),
  z.object({ kind: z.literal("run"), trip_id: stableId, record: detail.my_runs.element }),
]);
