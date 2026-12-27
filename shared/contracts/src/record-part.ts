import { z } from "zod";
import {
  stableId,
  libraryItemResultSchema,
  serviceCardsResultSchema,
  intervalResultSchema,
} from "./schemas.js";

const kind = z.enum(["library_annotation", "service_card_use", "interval_occurrence"]);
export const recordPartInputSchema = z
  .object({ kind, id: stableId, parent_id: stableId })
  .strict()
  .refine((v) => v.id !== v.parent_id);
const parent = { parent_id: stableId, parent_title: z.string() };
export const recordPartResultSchema = z.discriminatedUnion("kind", [
  z
    .object({
      ...parent,
      kind: z.literal("library_annotation"),
      record: libraryItemResultSchema.shape.annotations.element,
    })
    .strict(),
  z
    .object({
      ...parent,
      kind: z.literal("service_card_use"),
      unit_label: z.string(),
      record: serviceCardsResultSchema.shape.items.element.shape.uses.element,
    })
    .strict(),
  z
    .object({
      ...parent,
      kind: z.literal("interval_occurrence"),
      record: intervalResultSchema.shape.events.element.shape.history.element.omit({ days_ago: true }),
    })
    .strict(),
]);
export const recordPartEffects = {
  library_annotation: "library.item.read",
  service_card_use: "money.entry.read",
  interval_occurrence: "life.project.read",
} as const;
