import { z } from "zod";
import { stableId } from "./schemas.js";

export const assistantRecordKind = z.enum([
  "assistant_thread",
  "assistant_message",
  "assistant_task",
  "assistant_intention",
  "assistant_learning",
]);
export const assistantRecordInputSchema = z
  .object({ kind: assistantRecordKind, id: stableId, thread_id: stableId.optional() })
  .strict()
  .refine(
    (input) =>
      (input.kind === "assistant_message") === Boolean(input.thread_id) && input.thread_id !== input.id,
  );
export const assistantRecordResultSchema = z
  .object({
    kind: assistantRecordKind,
    id: stableId,
    thread_id: stableId.nullable(),
    title: z.string(),
    text: z.string().nullable(),
    state: z.string().nullable(),
    updated_at: z.string(),
    revision: z.number().int().positive().nullable(),
  })
  .strict();
