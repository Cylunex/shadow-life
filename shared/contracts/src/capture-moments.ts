import { z } from "zod";

const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,119}$/u);
const time = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();
export const captureMomentsInput = z
  .object({
    from_on: z.iso.date(),
    to_on_exclusive: z.iso.date(),
    time_zone: z
      .string()
      .max(100)
      .refine((v) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: v });
          return true;
        } catch {
          return false;
        }
      }),
    view: z.enum(["moments", "review"]).default("moments"),
    q: z.string().trim().max(200).default(""),
    app_package: z.string().trim().max(300).optional(),
    focus: z.enum(["all", "payment", "order", "after_sale"]).default("all"),
    record_id: id.optional(),
    limit: z.number().int().min(1).max(50).default(20),
    before_id: id.optional(),
    expand_id: id.optional(),
    after_source_id: id.optional(),
  })
  .strict()
  .refine(
    (v) => {
      const days = (Date.parse(v.to_on_exclusive) - Date.parse(v.from_on)) / 86400000;
      return days > 0 && days <= 31 && !(v.expand_id && v.before_id) && (!v.after_source_id || !!v.expand_id);
    },
    { message: "Choose 1–31 days and a single paging mode" },
  );
const source = z
  .object({
    id,
    at: time,
    kind: z.enum(["screen_text", "recording", "stay", "manual", "app_usage"]),
    app_package: z.string().nullable(),
    label: z.string().max(180),
    matched: z.boolean(),
    payment: z.boolean(),
    after_sale: z.boolean(),
    after_sale_stage: z.enum(["submitted", "processing", "return_approved", "refund_reported"]).nullable(),
    order_id: id.nullable(),
    record_id: id.nullable(),
    related_record_id: id.nullable(),
    conflict: z.boolean(),
  })
  .strict();
export const captureMomentsResult = z
  .object({
    items: z
      .array(
        z
          .object({
            id,
            first_at: time,
            last_at: time,
            source_count: count,
            match_count: count,
            hidden_payments: count,
            sources: z.array(source).max(50),
            next_source_id: id.nullable(),
          })
          .strict(),
      )
      .max(50),
    next_before_id: id.nullable(),
    total: count,
    source_count: count,
    observed_days: z.array(z.iso.date()).max(31),
    usage_days: z.array(z.iso.date()).max(31),
    coverage: z.literal("captured_intervals_only"),
  })
  .strict();
export type CaptureMomentsInput = z.infer<typeof captureMomentsInput>;
export type CaptureMomentsResult = z.infer<typeof captureMomentsResult>;
