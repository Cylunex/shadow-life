import { takeoutDetailsSchema } from "./takeout-schemas.js";
import { z } from "zod";
const stableId = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,119}$/);
const instant = z.iso.datetime({ offset: true });
const localDate = z.iso.date();
const ianaTimeZone = z
  .string()
  .max(100)
  .refine((v) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: v });
      return true;
    } catch {
      return false;
    }
  });
export const paymentCaptureContextSchema = z
  .object({
    platform: z.enum(["wechat", "alipay"]),
    source_account: z.string().trim().min(1).max(200),
    trigger: z.literal("payment_success"),
  })
  .strict();
export const activityItemSchema = z
  .object({
    source_id: stableId,
    screen_session: stableId.optional(),
    payment_context: paymentCaptureContextSchema.optional(),
    kind: z.enum(["app_usage", "manual", "screen_text", "stay", "recording"]),
    started_at: instant,
    ended_at: instant,
    time_zone: ianaTimeZone,
    title: z.string().trim().min(1).max(200),
    app_package: z.string().trim().min(1).max(300).optional(),
    app_category: z
      .enum(["unknown", "productivity", "news", "social", "audio", "video", "game", "maps"])
      .optional(),
    text: z.string().max(12000).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    accuracy_m: z.number().min(0).max(10000).optional(),
  })
  .strict()
  .refine(
    (v) =>
      (v.kind === "screen_text"
        ? Date.parse(v.ended_at) === Date.parse(v.started_at)
        : Date.parse(v.ended_at) > Date.parse(v.started_at)) &&
      Date.parse(v.ended_at) - Date.parse(v.started_at) <= 86400000,
    {
      message:
        "Interval activity requires a positive interval of at most 24 hours; screen text is a point observation",
    },
  )
  .refine((v) => v.kind !== "app_usage" || (Boolean(v.app_package) && v.text === undefined), {
    message: "App usage requires a package and cannot contain screen text",
  })
  .refine(
    (v) =>
      v.kind === "stay"
        ? v.latitude !== undefined && v.longitude !== undefined && v.accuracy_m !== undefined
        : v.latitude === undefined && v.longitude === undefined && v.accuracy_m === undefined,
    { message: "Coordinates and accuracy must be complete and belong to a stay" },
  )
  .refine((v) => !v.payment_context || v.kind === "screen_text", {
    message: "Payment context only belongs to screen captures",
  });
export const ingestActivityInputSchema = z
  .object({
    device_id: stableId,
    record_expenses: z.boolean().optional(),
    items: z.array(activityItemSchema).min(1).max(100),
  })
  .strict()
  .refine((v) => new Set(v.items.map((i) => i.source_id)).size === v.items.length, {
    message: "Duplicate source identity in batch",
  })
  .refine(
    (v) =>
      !v.record_expenses ||
      (!v.device_id.startsWith("restore_") &&
        v.items.every((i) => i.kind === "screen_text" && Boolean(i.app_package))),
    { message: "Explicit expense capture requires app screen text and cannot be an archive restore" },
  )
  .refine(
    (v) =>
      v.record_expenses || v.device_id.startsWith("restore_") || v.items.every((i) => !i.payment_context),
    { message: "Payment context requires an authorized expense capture" },
  );
export const activityActionInputSchema = z.object({ id: stableId }).strict();
export const activitiesInputSchema = z
  .object({
    date: localDate,
    time_zone: ianaTimeZone,
    limit: z.number().int().min(1).max(100).default(50),
    before_id: stableId.optional(),
  })
  .strict();
export type ActivitiesInput = z.infer<typeof activitiesInputSchema>;
export const activitiesResultSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            id: stableId,
            device_id: stableId,
            source_id: stableId,
            kind: z.enum(["app_usage", "manual", "screen_text", "stay", "recording"]),
            started_at: instant,
            ended_at: instant,
            time_zone: ianaTimeZone,
            title: z.string(),
            library_item_id: stableId.nullable(),
            app_package: z.string().nullable(),
            text: z.string().nullable(),
            latitude: z.number().nullable(),
            longitude: z.number().nullable(),
            accuracy_m: z.number().nullable(),
          })
          .strict(),
      )
      .max(100),
    next_before_id: stableId.nullable(),
    total: z.number().int().nonnegative(),
    usage_seconds: z.number().int().nonnegative(),
    coverage: z.literal("captured_intervals_only"),
  })
  .strict();

// The original command can attest creation. Live reads only assert a current association.
export const paymentResultSchema = z
  .object({
    source_id: stableId,
    capture_id: stableId,
    related_record_id: stableId.optional(),
    entry_type: z.literal("refund").optional(),
    platform: z.string(),
    outcome: z.enum(["created", "linked", "unrecorded", "conflict", "saved"]),
    reason: z.string(),
    record_id: stableId.nullable(),
    record_revision: z.number().int().positive().nullable(),
    amount: z.string().nullable(),
    record_amount: z.string().nullable(),
    payment_method: z.string().nullable(),
    category: z.string().nullable(),
    refund_observed: z.string().nullable(),
  })
  .strict();
export type PaymentResult = z.infer<typeof paymentResultSchema>;
export const paymentResultsSchema = z.array(paymentResultSchema).max(100);
export const activityOrderResultSchema = z
  .object({
    payment_result: paymentResultSchema.optional(),
    direction: z.enum(["expense", "income", "refund", "unknown", "conflict"]).optional(),
    payment_method: z.literal("bank_card").nullable().optional(),
    payment_method_label: z.string().nullable().optional(),
    payment_currency: z.enum(["CNY", "other"]).nullable().optional(),
    refund_scope: z.enum(["cumulative", "single", "unknown"]).nullable().optional(),
    refund_currency: z.enum(["CNY", "other"]).nullable().optional(),
    refund_id: z.string().nullable().optional(),
    activity_id: stableId,
    captured_at: instant.optional(),
    time_zone: ianaTimeZone.optional(),
    consumption_record_id: stableId.nullable().optional(),
    parser_version: z.string(),
    order_id: z.string().nullable(),
    transaction_id: z.string().nullable(),
    merchant: z.string().nullable(),
    product: z.string().nullable(),
    paid_amount: z.string().nullable(),
    order_amount: z.string().nullable(),
    refund_amount: z.string().nullable(),
    payment_time: z.string().nullable(),
    order_time: z.string().nullable(),
    status: z.enum(["paid", "pending", "cancelled", "refunded", "refund_pending", "unknown"]),
    issues: z.array(z.string()),
    accounting_created: z.literal(false),
    takeout: takeoutDetailsSchema.optional(),
  })
  .strict();

export const activitySourceResultSchema = activitiesResultSchema.shape.items.element
  .extend({
    payment_result: paymentResultSchema.optional(),
    linked_ledger: z
      .object({
        record_id: stableId,
        occurred_on: z.iso.date(),
        occurred_at: z.iso.datetime({ offset: true }).nullable(),
        state: z.enum(["confirmed", "draft", "voided"]),
        payment_method: z.string().nullable(),
      })
      .nullable()
      .optional(),
    capture_order_id: stableId
      .nullable()
      .optional()
      .describe("来源所属的采集订单，用于同一订单的多份材料展示归组。"),
    consumption_record_id: stableId.nullable().optional(),
    related_consumption_record_id: stableId
      .nullable()
      .optional()
      .describe("可撤回的付款材料展示归组，不是交易身份关联，不用于记账；原始材料和真实消费保持独立。"),
    behavior: z.string(),
    life_domain: z.string(),
    classification_origin: z.string(),
    assistant_excluded: z.boolean().optional(),
    revision: z.number().int().positive(),
    classification_revision: z.number().int().nonnegative(),
    project_id: stableId.nullable(),
    project_title: z.string().nullable(),
    protected: z.boolean(),
  })
  .strict();

export const recordCapturedExpensesInputSchema = z
  .object({ capture_ids: z.array(stableId).min(1).max(100) })
  .strict()
  .refine((v) => new Set(v.capture_ids).size === v.capture_ids.length, { message: "Duplicate capture IDs" });
