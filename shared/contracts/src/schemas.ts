import { trendDays, supportsTrendWindow, maxTrendDays } from "./trend-window.js";
import { captureCompletionWrites } from "./capture-completion-schemas.js";
import {
  captureScreenshotSchema,
  recordingSegmentSchema,
  recordingJobSchema,
  completeRecordingSchema,
  failRecordingSchema,
  recordingActionSchema,
  reviseTranscriptSchema,
  orderCaptureRuleSchema,
  activityReviewInputSchema,
  orderScreenshotProgressSchema,
} from "./capture-suite-schemas.js";
import {
  activityActionInputSchema,
  recordCapturedExpensesInputSchema,
  ingestActivityInputSchema,
} from "./activity-schemas.js";
import { z } from "zod";
import { validateWorkoutDetail } from "./workout-menu.js";
import { foundationWriteSchemas } from "./foundation-schemas.js";

export const canonicalDecimal = z
  .string()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/u, "must be a canonical non-negative decimal");
export const positiveDecimal = canonicalDecimal.refine(
  (value) => BigInt(value.replace(".", "")) > 0n,
  "must be greater than zero",
);
export const currencyCode = z.string().regex(/^[A-Z]{3}$/u, "must be an ISO 4217 currency code");
const nonnegativeCnyAmount = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,17})\.\d{2}$/u, "CNY amount must have exactly two decimal places");
export const cnyAmount = nonnegativeCnyAmount.refine(
  (value) => value !== "0.00",
  "must be greater than zero",
);
export const storedAmount = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,6})?$/u, "amount exceeds NUMERIC(24,6)");
export const signedStoredAmount = z
  .string()
  .regex(/^-?(?:0|[1-9]\d{0,17})(?:\.\d{1,6})?$/u, "amount exceeds NUMERIC(24,6)");
export const localDate = z.iso.date();
export const instant = z.iso.datetime({ offset: true });

// Compare whole seconds as instants and retain fractional digits beyond JS milliseconds.
function orderedInstants(start: string, end: string): boolean {
  const parts = (text: string) => {
    const whole = text.replace(/\.(\d+)(?=Z|[+-]\d\d:\d\d$)/u, "");
    return { time: Date.parse(whole), fraction: text.match(/\.(\d+)/u)?.[1] ?? "" };
  };
  const a = parts(start),
    b = parts(end);
  const width = Math.max(a.fraction.length, b.fraction.length);
  return (
    b.time > a.time || (b.time === a.time && b.fraction.padEnd(width, "0") >= a.fraction.padEnd(width, "0"))
  );
}
export const ianaTimeZone = z
  .string()
  .min(1)
  .max(64)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value }).format();
      return true;
    } catch {
      return false;
    }
  }, "must be an IANA time zone");
export const stableId = z.string().regex(/^[a-z][a-z0-9_]{7,127}$/u);
export const commandId = z
  .string()
  .regex(/^cmd_[A-Za-z0-9][A-Za-z0-9._:-]{7,119}$/u)
  .describe(
    "Stable intent key, e.g. cmd_meal_20260922_001. Reuse the same key and identical input after a timeout; a genuinely new intent needs a new key.",
  );
export const paymentMethodSchema = z.enum([
  "alipay",
  "wechat",
  "jd_pay",
  "jd_baitiao",
  "huabei",
  "gift_card",
  "cash",
  "bank_card",
  "bank_transfer",
  "mixed",
  "other",
]);

export const sourceInputSchema = z
  .object({
    kind: z.enum(["text", "image", "receipt", "import"]),
    external_id: z.string().min(1).max(256).optional(),
    captured_on: localDate.optional(),
    captured_at: instant.optional(),
    time_zone: ianaTimeZone.optional(),
    original_text: z.string().max(20_000).optional(),
    asset_version_id: stableId.optional(),
  })
  .strict()
  .describe(
    "Evidence needs original_text or an uploaded asset_version_id, plus captured_on or captured_at. captured_at also needs time_zone. Image text alone does not attach the original image.",
  )
  .superRefine((source, context) => {
    if (source.original_text === undefined && source.asset_version_id === undefined)
      context.addIssue({ code: "custom", message: "source needs original_text or asset_version_id" });
    if (source.captured_on === undefined && source.captured_at === undefined)
      context.addIssue({ code: "custom", message: "source needs captured_on or captured_at" });
    if (source.captured_at !== undefined && source.time_zone === undefined)
      context.addIssue({ code: "custom", message: "captured_at needs time_zone" });
  });

const consumedFraction = canonicalDecimal.refine((value) => Number(value) <= 1, "must be at most one");

const weightBasis = z.enum(["measured_net", "payment_derived"]);
const intakeItemFields = z
  .object({
    name: z.string().trim().min(1).max(200),
    food_ref_id: stableId.optional(),
    free_text: z.string().trim().min(1).max(500).optional(),
    quantity: positiveDecimal
      .optional()
      .describe(
        "Decimal string paired with unit. Omit unknown quantities; do not send null or invent grams.",
      ),
    unit: z.string().trim().min(1).max(32).optional(),
    amount_g: positiveDecimal.optional(),
    weight_basis: weightBasis.optional(),
    energy_kcal: canonicalDecimal.optional(),
    protein_g: canonicalDecimal.optional(),
    fat_g: canonicalDecimal.optional(),
    carb_g: canonicalDecimal.optional(),
    fiber_g: canonicalDecimal.optional(),
    sodium_mg: canonicalDecimal.optional(),
    calcium_mg: canonicalDecimal.optional(),
    iron_mg: canonicalDecimal.optional(),
    consumed_fraction: consumedFraction
      .optional()
      .describe(
        "Fraction actually consumed of the supplied quantity and nutrient values; defaults to 1 for aggregation. Do not scale nutrients twice.",
      ),
    provenance: z.enum(["manual", "estimated", "reference_snapshot", "legacy"]).optional(),
    grouping_origin: z.enum(["actual_meal", "legacy_meal_bucket"]).optional(),
    estimate: z
      .boolean()
      .default(false)
      .describe(
        "Set true for estimated amounts or nutrition; evidence_note is then required. Unknown nutrition may be omitted.",
      ),
    evidence_note: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .optional()
      .describe("Basis and uncertainty of an estimate; required when estimate=true."),
  })
  .strict();

function intakeItemSchema(requireEstimateEvidence: boolean) {
  return intakeItemFields.superRefine((item, context) => {
    if ((item.quantity === undefined) !== (item.unit === undefined)) {
      context.addIssue({ code: "custom", message: "quantity and unit must be supplied together" });
    }
    if (
      item.weight_basis &&
      (!item.amount_g || !item.evidence_note || (item.weight_basis === "payment_derived" && !item.estimate))
    ) {
      context.addIssue({
        code: "custom",
        path: ["weight_basis"],
        message:
          "Net weight requires grams and an evidence note. Payment-derived weight must be marked estimated.",
      });
    }
    if (requireEstimateEvidence && item.estimate && item.evidence_note === undefined) {
      context.addIssue({ code: "custom", message: "estimated values need an evidence_note" });
    }
  });
}

export const intakeItemInputSchema = intakeItemSchema(true);
// Saved recipes created before evidence notes were required remain readable.
const savedRecipeItemSchema = intakeItemSchema(false);

const datedPaymentFields = {
  occurred_on: localDate,
  occurred_at: instant.optional(),
  time_zone: ianaTimeZone,
  payment_method: paymentMethodSchema.optional(),
  note: z.string().trim().min(1).max(500).optional(),
};
export const datedPaymentSchema = z
  .object({
    amount: cnyAmount,
    currency: z.literal("CNY"),
    ...datedPaymentFields,
  })
  .strict()
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });

const positiveStoredAmount = storedAmount.refine(
  (value) => Number(value) > 0,
  "amount must be greater than zero",
);
const foreignDatedPaymentSchema = z
  .object({
    amount: positiveStoredAmount,
    currency: currencyCode.refine((value) => value !== "CNY").meta({ not: { const: "CNY" } }),
    source_scale: z.number().int().min(0).max(6),
    ...datedPaymentFields,
  })
  .strict()
  .refine((value) => (value.amount.split(".")[1]?.length ?? 0) <= value.source_scale, {
    path: ["source_scale"],
    message: "source_scale is smaller than the supplied amount precision",
  })
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });

export const purchasePaymentSchema = z.union([datedPaymentSchema, foreignDatedPaymentSchema]);
export const recordMealInputSchema = z
  .object({
    occurred_on: localDate,
    occurred_at: instant.optional(),
    time_zone: ianaTimeZone,
    meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "other"]),
    note: z.string().trim().min(1).max(2_000).optional(),
    items: z.array(intakeItemInputSchema).max(100),
    payment: purchasePaymentSchema.optional(),
    existing_consumption: z
      .object({ record_id: stableId, expected_record_revision: z.number().int().positive() })
      .strict()
      .optional(),
    source: sourceInputSchema.optional(),
  })
  .strict()
  .superRefine((meal, context) => {
    if (meal.payment && meal.existing_consumption)
      context.addIssue({
        code: "custom",
        path: ["existing_consumption"],
        message: "Choose an existing consumption record or record a new payment.",
      });
    if (meal.items.length === 0 && meal.source?.kind !== "image")
      context.addIssue({
        code: "custom",
        path: ["items"],
        message: "a meal needs intake items or an image source",
      });
    if (meal.occurred_at !== undefined) {
      const local = new Intl.DateTimeFormat("en-CA", {
        timeZone: meal.time_zone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(meal.occurred_at));
      if (local !== meal.occurred_on)
        context.addIssue({
          code: "custom",
          path: ["occurred_at"],
          message: "occurred_at does not fall on occurred_on in time_zone",
        });
    }
  });

export const commandEnvelopeSchema = z
  .object({
    protocol: z.literal("shadow.command"),
    capability: z.literal("life.record_meal"),
    command_id: commandId,
    input: recordMealInputSchema,
  })
  .strict();
export const recordMealCommandEnvelopeSchema = commandEnvelopeSchema;

const datedFactSchema = z
  .object({
    occurred_on: localDate,
    occurred_at: instant.optional(),
    time_zone: ianaTimeZone,
    note: z.string().trim().min(1).max(2_000).optional(),
    source: sourceInputSchema.optional(),
  })
  .strict();
function factDateMatches(value: {
  occurred_on: string;
  occurred_at?: string | undefined;
  time_zone: string;
}): boolean {
  if (!value.occurred_at) return true;
  return (
    new Intl.DateTimeFormat("en-CA", {
      timeZone: value.time_zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(value.occurred_at)) === value.occurred_on
  );
}

export const purchaseItemInputSchema = z
  .object({
    raw_name: z.string().trim().min(1).max(200),
    quantity: positiveDecimal.optional(),
    unit: z.string().trim().min(1).max(32).optional(),
    line_amount: nonnegativeCnyAmount.optional(),
    category_key: z.string().trim().min(1).max(80).optional(),
  })
  .strict();
export const purchaseSceneSchema = z.enum([
  "online_purchase",
  "offline_purchase",
  "delivery",
  "dine_in",
  "takeaway",
  "home_cooked",
  "drink",
  "service",
  "subscription",
  "transport",
  "entertainment",
  "travel",
  "other",
]);
export const purchaseConsumableSchema = z
  .object({
    item_position: z.number().int().nonnegative().max(99),
    initial_quantity: positiveDecimal.optional(),
    quantity_unit: z.enum(["g", "ml", "count"]).optional(),
    quantity_label: z.string().trim().min(1).max(16).optional(),
    expected_daily_usage: positiveDecimal.optional(),
  })
  .strict()
  .refine((v) => (!v.initial_quantity && !v.expected_daily_usage) || v.quantity_unit !== undefined, {
    message: "quantities need a unit",
  });
const purchaseEvidence = sourceInputSchema.safeExtend({
  role: z.enum(["order_screenshot", "receipt", "evidence"]).optional().describe("Defaults to evidence."),
});
export const recordPurchaseInputSchema = datedFactSchema
  .extend({
    scene: purchaseSceneSchema,
    merchant_name_raw: z.string().trim().min(1).max(200).optional(),
    channel_name_raw: z.string().trim().min(1).max(100).optional(),
    place_ref: z.string().trim().min(1).max(300).optional(),
    rating: z.number().int().min(1).max(5).optional(),
    would_repeat: z.boolean().optional(),
    items: z.array(purchaseItemInputSchema).max(100).default([]),
    consumables: z.array(purchaseConsumableSchema).max(100).optional(),
    payment: purchasePaymentSchema.optional(),
    sources: z
      .array(purchaseEvidence)
      .min(1)
      .max(20)
      .optional()
      .describe(
        "Distinct purchase originals; use instead of source. Order screenshots and payment receipts may have separate roles.",
      ),
  })
  .strict()
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  })
  .refine(
    (value) => value.items.length > 0 || value.merchant_name_raw !== undefined || value.note !== undefined,
    { message: "consumption needs an item, merchant, or note" },
  )
  .refine(
    (value) =>
      !value.consumables ||
      (value.consumables.every((c) => c.item_position < value.items.length) &&
        new Set(value.consumables.map((c) => c.item_position)).size === value.consumables.length),
    { message: "consumable positions must identify distinct purchase items" },
  )
  .superRefine((value, ctx) => {
    if (
      value.payment &&
      value.payment.currency !== "CNY" &&
      value.items.some((item) => item.line_amount !== undefined)
    )
      ctx.addIssue({
        code: "custom",
        path: ["items"],
        message: "foreign purchases do not support CNY line amounts",
      });
    if (value.source && value.sources)
      ctx.addIssue({ code: "custom", path: ["sources"], message: "use source or sources, not both" });
    const seen = new Set<string>();
    for (const [index, { role, ...source }] of (value.sources ?? []).entries()) {
      const keys = [JSON.stringify(source)];
      if (source.asset_version_id) keys.push("asset:" + source.asset_version_id);
      if (source.external_id) keys.push(JSON.stringify([source.kind, source.external_id]));
      if (keys.some((key) => seen.has(key))) {
        ctx.addIssue({
          code: "custom",
          path: ["sources", index],
          message: "duplicate purchase source; include each original only once",
        });
      }
      keys.forEach((key) => seen.add(key));
    }
  })
  .meta({ not: { required: ["source", "sources"] } });
export const enrichPurchaseInputSchema = z
  .object({
    record_id: stableId,
    expected_revision: z.number().int().positive(),
    scene: purchaseSceneSchema,
    merchant_name_raw: z.string().trim().min(1).max(200).optional(),
    channel_name_raw: z.string().trim().min(1).max(100).optional(),
    items: z.array(purchaseItemInputSchema).min(1).max(100),
    library_items: z
      .array(z.object({ id: stableId, revision: z.number().int().positive() }).strict())
      .max(20)
      .default([]),
    source: sourceInputSchema.optional(),
    note: z.string().trim().min(1).max(2000).optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict()
  .refine((v) => v.library_items.length > 0 || v.source !== undefined, {
    message: "Use saved Library originals or explicit source evidence",
  })
  .refine((v) => new Set(v.library_items.map((i) => i.id)).size === v.library_items.length, {
    path: ["library_items"],
    message: "Use each Library original once",
  });
export const correctIntakeInputSchema = z
  .object({
    item_id: stableId,
    expected_revision: z.number().int().positive(),
    reason: z.string().trim().min(1).max(500),
    item: intakeItemInputSchema
      .optional()
      .describe("Complete replacement for the intake item. Preserve all facts that still apply."),
    consumed_fraction: consumedFraction
      .optional()
      .describe(
        "Only change the fraction actually eaten (0 to 1). Retain the original portion, nutrients and evidence.",
      ),
  })
  .strict()
  .refine((input) => (input.item === undefined) !== (input.consumed_fraction === undefined), {
    message: "supply either a complete item or consumed_fraction",
  })
  .meta({ oneOf: [{ required: ["item"] }, { required: ["consumed_fraction"] }] });
export const correctPurchaseInputSchema = z
  .object({
    record_id: stableId,
    expected_revision: z.number().int().positive(),
    occurred_on: localDate,
    occurred_at: instant.optional(),
    time_zone: ianaTimeZone,
    scene: purchaseSceneSchema,
    merchant_name_raw: z.string().trim().min(1).max(200).optional(),
    channel_name_raw: z.string().trim().min(1).max(100).optional(),
    place_ref: z.string().trim().min(1).max(300).optional(),
    rating: z.number().int().min(1).max(5).optional(),
    would_repeat: z.boolean().optional(),
    note: z.string().trim().min(1).max(2_000).optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict()
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });
const purchaseItemChangeSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("append"), item: purchaseItemInputSchema }).strict(),
  z.object({ action: z.literal("replace"), item_id: stableId, item: purchaseItemInputSchema }).strict(),
]);
export const updatePurchaseItemsInputSchema = z
  .object({
    record_id: stableId,
    expected_revision: z.number().int().positive(),
    detail_state: z.enum(["complete", "folded", "supplemented"]),
    folded_item_ids: z.array(stableId).max(100).default([]),
    changes: z.array(purchaseItemChangeSchema).min(1).max(100),
    reason: z.string().trim().min(1).max(500),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.detail_state === "supplemented" && value.folded_item_ids.length === 0)
      context.addIssue({
        code: "custom",
        path: ["folded_item_ids"],
        message: "supplemented details must identify the retained folded source rows",
      });
  });
export const voidRecordInputSchema = z
  .object({
    record_id: stableId,
    expected_revision: z.number().int().positive(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export const linkMealConsumptionInputSchema = z
  .object({
    meal_id: stableId,
    consumption_record_id: stableId,
    evidence: z.enum(["legacy_reference", "shared_source", "user_confirmed"]),
    expected_record_revision: z.number().int().positive().optional(),
  })
  .strict();
const mealTemplateStateSchema = z.enum(["active", "archived"]);
export const saveMealTemplateInputSchema = z
  .object({
    template_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    name: z.string().trim().min(1).max(200),
    items: z.array(intakeItemInputSchema).min(1).max(100),
    state: mealTemplateStateSchema.optional(),
  })
  .strict()
  .refine((value) => (value.template_id === undefined) === (value.expected_revision === undefined), {
    message: "template_id and expected_revision must be supplied together",
  });
export const mealTemplatesInputSchema = z.object({ include_archived: z.literal("1").optional() }).strict();
export const recordMealFromTemplateInputSchema = z
  .object({
    template_id: stableId,
    expected_template_revision: z.number().int().positive().optional(),
    occurred_on: localDate,
    occurred_at: instant.optional(),
    time_zone: ianaTimeZone,
    meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "other"]),
    note: z.string().trim().min(1).max(2_000).optional(),
    payment: purchasePaymentSchema.optional(),
    source: sourceInputSchema.optional(),
  })
  .strict()
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });
export const mealTemplatesResultSchema = z
  .object({
    items: z.array(
      z
        .object({
          id: stableId,
          name: z.string(),
          revision: z.number().int().positive(),
          items: z.array(savedRecipeItemSchema).min(1).max(100),
          state: mealTemplateStateSchema.optional(),
        })
        .strict(),
    ),
  })
  .strict();
export const saveFoodInputSchema = z
  .object({
    food_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    name: z.string().trim().min(1).max(200),
    serving_amount: positiveDecimal.optional(),
    serving_unit: z.string().trim().min(1).max(32).optional(),
    nutrients: z
      .object({
        energy_kcal: canonicalDecimal.optional(),
        protein_g: canonicalDecimal.optional(),
        fat_g: canonicalDecimal.optional(),
        carb_g: canonicalDecimal.optional(),
        fiber_g: canonicalDecimal.optional(),
        sodium_mg: canonicalDecimal.optional(),
      })
      .strict()
      .default({}),
    provenance: z.string().trim().min(1).max(500).optional(),
    state: z.enum(["active", "archived"]).default("active"),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.food_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "food_id and expected_revision must be supplied together",
      });
    if ((value.serving_amount === undefined) !== (value.serving_unit === undefined))
      context.addIssue({
        code: "custom",
        message: "serving_amount and serving_unit must be supplied together",
      });
    if (value.food_id !== undefined && value.reason === undefined)
      context.addIssue({ code: "custom", path: ["reason"], message: "updating a food needs a reason" });
    if (value.food_id === undefined && value.reason !== undefined)
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "reason is only accepted when updating a food",
      });
  });
export const saveRecipeInputSchema = z
  .object({
    recipe_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(200),
    servings: positiveDecimal,
    items: z.array(intakeItemInputSchema).min(1).max(100),
    instructions: z.string().trim().min(1).max(20_000).optional(),
    source_url: z
      .url()
      .max(2000)
      .refine((value) => /^https?:\/\//u.test(value), "source must be an HTTP(S) URL")
      .nullable()
      .optional(),
    state: z.enum(["active", "archived"]).default("active"),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.recipe_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "recipe_id and expected_revision must be supplied together",
      });
    if (value.recipe_id !== undefined && value.reason === undefined)
      context.addIssue({ code: "custom", path: ["reason"], message: "updating a recipe needs a reason" });
    if (value.recipe_id === undefined && value.reason !== undefined)
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "reason is only accepted when updating a recipe",
      });
  });
export const recordMealFromRecipeInputSchema = z
  .object({
    recipe_id: stableId,
    expected_recipe_revision: z.number().int().positive(),
    occurred_on: localDate,
    occurred_at: instant.optional(),
    time_zone: ianaTimeZone,
    meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "other"]),
    consumed_fraction: positiveDecimal.refine((value) => Number(value) <= 1, "must be at most one"),
    note: z.string().trim().min(1).max(2_000).optional(),
  })
  .strict()
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });
export const diningSceneSchema = z.enum(["delivery", "dine_in", "takeaway", "home_cooked", "other"]);
export const diningSourceInputSchema = sourceInputSchema
  .extend({ role: z.enum(["meal_photo", "order_screenshot", "receipt", "evidence"]) })
  .strict();
export const recordDiningInputSchema = z
  .object({
    occurred_on: localDate,
    occurred_at: instant.optional(),
    time_zone: ianaTimeZone,
    meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "other"]),
    note: z.string().trim().min(1).max(2_000).optional(),
    items: z.array(intakeItemInputSchema).max(100).optional(),
    consumed_items: z.array(intakeItemInputSchema).max(100).optional(),
    purchased_items: z.array(purchaseItemInputSchema).max(100).default([]),
    merchant_name_raw: z.string().trim().min(1).max(200).optional(),
    channel_name_raw: z.string().trim().min(1).max(100).optional(),
    scene: diningSceneSchema.optional(),
    place_ref: z.string().trim().min(1).max(300).optional(),
    rating: z.number().int().min(1).max(5).optional(),
    would_repeat: z.boolean().optional(),
    payment: purchasePaymentSchema.optional(),
    sources: z.array(diningSourceInputSchema).max(20).default([]),
    visit: z
      .object({
        place_name: z.string().trim().min(1).max(200),
        latitude: z.number().min(-90).max(90).optional(),
        longitude: z.number().min(-180).max(180).optional(),
      })
      .strict()
      .superRefine((value, context) => {
        if ((value.latitude === undefined) !== (value.longitude === undefined))
          context.addIssue({ code: "custom", message: "latitude and longitude must be supplied together" });
      })
      .optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.payment &&
      value.payment.currency !== "CNY" &&
      value.purchased_items.some((item) => item.line_amount !== undefined)
    )
      context.addIssue({
        code: "custom",
        path: ["purchased_items"],
        message: "foreign purchases do not support CNY line amounts",
      });
    if (value.items && value.consumed_items)
      context.addIssue({
        code: "custom",
        path: ["consumed_items"],
        message: "use consumed_items instead of supplying both fields",
      });
    const consumed = value.consumed_items ?? value.items ?? [];
    if (consumed.length === 0 && !value.sources.some((source) => source.role === "meal_photo"))
      context.addIssue({
        code: "custom",
        path: ["consumed_items"],
        message: "a dining record needs consumed items or a meal photo",
      });
    if (!factDateMatches(value))
      context.addIssue({
        code: "custom",
        path: ["occurred_at"],
        message: "occurred_at does not fall on occurred_on in time_zone",
      });
  });
export const correctMealInputSchema = z
  .object({
    meal_id: stableId,
    expected_revision: z.number().int().positive(),
    occurred_on: localDate,
    occurred_at: instant.optional(),
    time_zone: ianaTimeZone,
    meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "other"]),
    note: z.string().trim().min(1).max(2_000).optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict()
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });
export const voidMealInputSchema = z
  .object({
    meal_id: stableId,
    expected_revision: z.number().int().positive(),
    reason: z.string().trim().min(1).max(500),
    retained_meal_id: stableId.optional(),
  })
  .strict()
  .refine((input) => input.retained_meal_id !== input.meal_id, {
    path: ["retained_meal_id"],
    message: "保留餐次须与作废餐次不同",
  });
export const addIntakeInputSchema = z
  .object({
    meal_id: stableId,
    expected_meal_revision: z.number().int().positive(),
    item: intakeItemInputSchema,
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export const removeIntakeInputSchema = z
  .object({
    item_id: stableId,
    expected_revision: z.number().int().positive(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export const addMealPaymentInputSchema = z
  .object({
    meal_id: stableId,
    expected_meal_revision: z.number().int().positive(),
    payment: purchasePaymentSchema,
  })
  .strict();
export const attachMealSourceInputSchema = z
  .object({
    meal_id: stableId,
    expected_meal_revision: z.number().int().positive(),
    source: sourceInputSchema,
    role: z.enum(["evidence", "meal_photo", "order_screenshot", "replacement"]).default("evidence"),
  })
  .strict();
export const setPersonalAliasInputSchema = z
  .object({
    alias: z.string().trim().min(1).max(100),
    target_kind: z.enum(["food", "merchant", "meal_template", "payment_method"]),
    target_value: z.string().trim().min(1).max(300),
  })
  .strict();

export const recordMoneyEntryInputSchema = datedFactSchema
  .extend({
    entry_type: z.enum(["expense", "income"]),
    amount: cnyAmount,
    currency: z.literal("CNY"),
    category: z.string().trim().min(1).max(80).optional(),
    counterparty: z.string().trim().min(1).max(200).optional(),
    payment_method: paymentMethodSchema.optional(),
  })
  .strict()
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });

export const recordRefundInputSchema = datedFactSchema
  .extend({
    original_entry_id: stableId,
    amount: positiveStoredAmount,
    currency: currencyCode,
  })
  .strict()
  .refine((value) => value.currency !== "CNY" || cnyAmount.safeParse(value.amount).success, {
    path: ["amount"],
    message: "CNY amount must have exactly two decimal places",
  })
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });
export const correctMoneyEntryInputSchema = z
  .object({
    record_id: stableId,
    expected_revision: z.number().int().positive(),
    amount: storedAmount.refine((value) => BigInt(value.replace(".", "")) > 0n, "must be greater than zero"),
    currency: currencyCode,
    occurred_on: localDate,
    occurred_at: instant.optional(),
    time_zone: ianaTimeZone,
    category: z.string().trim().min(1).max(80).optional(),
    counterparty: z.string().trim().min(1).max(200).optional(),
    payment_method: paymentMethodSchema.optional(),
    note: z.string().trim().min(1).max(2_000).optional(),
    clear_fields: z
      .array(z.enum(["occurred_at", "category", "counterparty", "payment_method", "note"]))
      .max(5)
      .optional()
      .describe(
        "Explicitly remove these optional facts; omitted fields retain their current values. Do not also supply a value for a cleared field.",
      ),
    reason: z.string().trim().min(1).max(500),
  })
  .strict()
  .superRefine((value, context) => {
    for (const field of value.clear_fields ?? [])
      if (value[field] !== undefined)
        context.addIssue({
          code: "custom",
          path: [field],
          message: "cannot supply a field and clear it in the same correction",
        });
    if (new Set(value.clear_fields).size !== (value.clear_fields?.length ?? 0))
      context.addIssue({ code: "custom", path: ["clear_fields"], message: "clear_fields must be unique" });
  })
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });

export const setBudgetInputSchema = z
  .object({
    period: z.string().regex(/^\d{4}-\d{2}$/u),
    category: z.string().trim().min(1).max(80).nullable().optional(),
    amount: cnyAmount,
    currency: z.literal("CNY"),
    if_absent: z.literal(true).optional(),
    expected_revision: z.number().int().positive().optional(),
  })
  .strict()
  .refine((v) => !(v.if_absent && v.expected_revision), "choose create-only or the original revision");

export const setRecurringPlanInputSchema = z
  .object({
    plan_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(200),
    amount: cnyAmount.nullable().optional(),
    currency: z.literal("CNY").nullable().optional(),
    cadence: z.enum(["daily", "weekly", "monthly", "yearly", "interval"]),
    interval_days: z.number().int().positive().max(366).optional(),
    time_zone: ianaTimeZone.default("Asia/Shanghai"),
    next_due_on: localDate,
    anchor_on: localDate.optional(),
    local_time: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/u)
      .optional(),
    missing_date_policy: z.enum(["skip", "last_day"]).default("skip"),
    recurrence_rule: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .regex(
        /^FREQ=(?:DAILY|WEEKLY|MONTHLY|YEARLY)(?:;INTERVAL=[1-9]\d{0,2})?(?:;BYMONTH=(?:[1-9]|1[0-2]))?(?:;BYMONTHDAY=(?:-1|[1-9]|[12]\d|3[01]))?$/u,
        "unsupported recurrence rule subset",
      )
      .optional(),
    category: z.string().trim().min(1).max(80).optional(),
    state: z.enum(["active", "paused", "ended"]).default("active"),
    ended_on: localDate.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.plan_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "plan_id and expected_revision must be supplied together",
      });
    if (
      (value.amount === undefined || value.amount === null) !==
      (value.currency === undefined || value.currency === null)
    )
      context.addIssue({ code: "custom", message: "amount and currency must be supplied together" });
    if (value.cadence === "interval" && value.interval_days === undefined)
      context.addIssue({
        code: "custom",
        path: ["interval_days"],
        message: "interval cadence needs interval_days",
      });
    if (value.state === "ended" && value.ended_on === undefined)
      context.addIssue({ code: "custom", path: ["ended_on"], message: "ended plan needs ended_on" });
    if (value.anchor_on && value.next_due_on < value.anchor_on)
      context.addIssue({
        code: "custom",
        path: ["next_due_on"],
        message: "next_due_on must not precede anchor_on",
      });
  });
export const setSpendingIntentInputSchema = z
  .object({
    intent_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(200),
    expected_amount: storedAmount.nullable().optional(),
    currency: currencyCode.nullable().optional(),
    intended_on: localDate.optional(),
    state: z.enum(["planned", "purchased", "cancelled"]),
    linked_record_id: stableId.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.intent_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "intent_id and expected_revision must be supplied together",
      });
    if ((value.expected_amount == null) !== (value.currency == null))
      context.addIssue({ code: "custom", message: "expected_amount and currency must be supplied together" });
  });
// A purchased service entitlement and its actual redemptions are independent of money entries.
export const saveServiceCardInputSchema = z
  .object({
    card_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    name: z.string().trim().min(1).max(200),
    merchant_name: z.string().trim().min(1).max(200).optional(),
    purchase_record_id: stableId.optional(),
    total_units: z.number().int().min(1).max(1_000_000),
    unit_label: z.string().trim().min(1).max(8).default("次"),
    started_on: localDate,
    expires_on: localDate.optional(),
    time_zone: ianaTimeZone.default("Asia/Shanghai"),
    state: z.enum(["active", "closed"]).default("active"),
    note: z.string().trim().max(2000).optional(),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.card_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "card_id and expected_revision must be supplied together",
      });
    if (value.expires_on && value.expires_on < value.started_on)
      context.addIssue({ code: "custom", path: ["expires_on"], message: "expiry must not precede start" });
    if (value.card_id && !value.reason)
      context.addIssue({ code: "custom", path: ["reason"], message: "editing a card needs a reason" });
  });
export const recordServiceCardUseInputSchema = z
  .object({
    card_id: stableId,
    expected_revision: z
      .number()
      .int()
      .positive()
      .describe("Current card revision; every use or correction advances it."),
    use_id: stableId
      .optional()
      .describe("Existing use ID for correction or void; omit to record a new actual use."),
    occurred_on: localDate,
    units: z.number().int().min(1).max(1_000_000),
    state: z.enum(["active", "voided"]).default("active"),
    note: z.string().trim().max(2000).optional(),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.state === "voided" && !value.use_id)
      context.addIssue({ code: "custom", path: ["use_id"], message: "only an existing use can be voided" });
    if (value.use_id && !value.reason)
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "correcting or voiding a use needs a reason",
      });
  });
export const serviceCardsInputSchema = z
  .object({
    view: z
      .enum(["active", "inactive", "expiring"])
      .optional()
      .describe("按卡片时区筛选，临期包含今天至第 30 天仍可用的卡。"),
    id: stableId.optional(),
    purchase_record_id: stableId.optional(),
    query: z.string().trim().max(200).optional(),
    limit: z.number().int().min(1).max(100).default(50),
    after_id: stableId.optional(),
    uses_before_id: stableId
      .optional()
      .describe("For one card's older use entries; returned next_uses_before_id."),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.uses_before_id && !value.id)
      context.addIssue({ code: "custom", path: ["id"], message: "use pagination needs a card id" });
  });
export const serviceCardUseSchema = z
  .object({
    id: stableId,
    occurred_on: localDate,
    units: z.number().int().positive(),
    state: z.enum(["active", "voided"]),
    note: z.string().nullable(),
    revision: z.number().int().positive(),
  })
  .strict();
export const serviceCardSchema = z
  .object({
    id: stableId,
    name: z.string(),
    merchant_name: z.string().nullable(),
    purchase_record_id: stableId.nullable(),
    total_units: z.number().int().positive(),
    unit_label: z.string().trim().min(1).max(8),
    started_on: localDate,
    expires_on: localDate.nullable(),
    time_zone: ianaTimeZone,
    state: z.enum(["active", "closed"]),
    note: z.string().nullable(),
    revision: z.number().int().positive(),
    used_units: z.number().int().nonnegative(),
    remaining_units: z.number().int().nonnegative(),
    balance_status: z.enum(["active", "depleted", "expired", "closed"]),
    uses: z.array(serviceCardUseSchema),
    next_uses_before_id: stableId.nullable(),
  })
  .strict();
export const serviceCardsResultSchema = z
  .object({ items: z.array(serviceCardSchema), next_after_id: stableId.nullable(), as_of: instant })
  .strict();
export type ServiceCard = z.infer<typeof serviceCardSchema>;
export type ServiceCardsInput = z.infer<typeof serviceCardsInputSchema>;

export const useCycleUnitSchema = z.enum(["g", "ml", "count"]);
export const useCycleMatchModeSchema = z.enum(["none", "exact_name", "food_ref"]);
export const setUseCycleInputSchema = z
  .object({
    cycle_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    purchase_record_id: stableId.optional(),
    purchase_item_id: stableId.optional(),
    reuse_purchase_link: z.literal(true).optional(),
    usage_state: z.enum(["pending", "in_use"]).optional(),
    quantity_label: z.string().trim().min(1).max(16).optional(),
    note: z.string().trim().min(1).max(2000).optional(),
    item_name: z.string().trim().min(1).max(200),
    started_on: localDate,
    ended_on: localDate.optional(),
    state: z.enum(["active", "completed", "discarded", "replenished"]),
    initial_quantity: positiveDecimal.optional(),
    quantity_unit: useCycleUnitSchema.optional(),
    expected_daily_usage: positiveDecimal.optional(),
    replenish_threshold: positiveDecimal.optional(),
    replenish_lead_days: z.number().int().nonnegative().max(365).optional(),
    time_zone: ianaTimeZone.default("Asia/Shanghai"),
    match_mode: useCycleMatchModeSchema.default("none"),
    match_value: z.string().trim().min(1).max(200).optional(),
    reminder_enabled: z.boolean().default(false),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.usage_state === "pending" && (value.match_mode !== "none" || value.reminder_enabled))
      context.addIssue({ code: "custom", message: "pending supplies cannot match intake or send reminders" });
    if ((value.cycle_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "cycle_id and expected_revision must be supplied together",
      });
    if (value.purchase_item_id !== undefined && value.purchase_record_id === undefined)
      context.addIssue({
        code: "custom",
        path: ["purchase_record_id"],
        message: "purchase_item_id needs purchase_record_id",
      });
    if (value.ended_on && value.ended_on < value.started_on)
      context.addIssue({
        code: "custom",
        path: ["ended_on"],
        message: "ended_on must not be before started_on",
      });
    if (value.state !== "active" && !value.ended_on)
      context.addIssue({ code: "custom", path: ["ended_on"], message: "a closed use cycle needs ended_on" });
    if (
      (value.initial_quantity !== undefined ||
        value.expected_daily_usage !== undefined ||
        value.replenish_threshold !== undefined) &&
      value.quantity_unit === undefined
    )
      context.addIssue({
        code: "custom",
        path: ["quantity_unit"],
        message: "quantities need a comparable unit",
      });
    if (value.match_mode === "none" && value.match_value !== undefined)
      context.addIssue({
        code: "custom",
        path: ["match_value"],
        message: "tracking without matching must not carry match_value",
      });
    if (value.match_mode !== "none" && value.match_value === undefined)
      context.addIssue({
        code: "custom",
        path: ["match_value"],
        message: "explicit matching needs match_value",
      });
    if (
      value.reminder_enabled &&
      value.replenish_threshold === undefined &&
      value.replenish_lead_days === undefined
    )
      context.addIssue({ code: "custom", path: ["reminder_enabled"], message: "请填写补货阈值或提前天数" });
    if (
      value.reminder_enabled &&
      value.match_mode === "none" &&
      (!value.initial_quantity || (!value.replenish_threshold && !value.expected_daily_usage))
    )
      context.addIssue({
        code: "custom",
        path: ["reminder_enabled"],
        message: "手动补货提醒需要初始数量，仅按天数提醒时还需预计每日使用量",
      });
  });
export const setRecurringOccurrenceInputSchema = z
  .object({
    occurrence_id: stableId,
    expected_revision: z.number().int().positive(),
    state: z.enum(["pending", "reminded", "handled", "dismissed", "snoozed"]),
    effective_due_on: localDate.optional(),
    snoozed_until: instant.optional(),
    linked_record_id: stableId.optional(),
    feedback: z.record(z.string(), z.json()).default({}),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.state === "snoozed" && value.snoozed_until === undefined)
      context.addIssue({
        code: "custom",
        path: ["snoozed_until"],
        message: "snoozed state requires snoozed_until",
      });
    if (value.state !== "snoozed" && value.snoozed_until !== undefined)
      context.addIssue({
        code: "custom",
        path: ["snoozed_until"],
        message: "only snoozed state accepts snoozed_until",
      });
  });
export const recordConsumableUseInputSchema = z
  .object({
    intake_item_id: stableId
      .optional()
      .describe("已关联本采购的有效摄入行。按克消耗填写实际出库毛重，摄入行 amount_g 仍为可食净重。"),
    stock: z
      .object({ lot_id: stableId, expected_revision: z.number().int().positive() })
      .strict()
      .optional()
      .describe("明确指定同一采购明细的库存批次及当前版本，随消耗扣减。更正或撤销须再次提供。"),
    cycle_id: stableId,
    expected_revision: z.number().int().positive(),
    use_id: stableId.optional(),
    occurred_on: localDate,
    quantity: positiveDecimal,
    state: z.enum(["active", "voided"]).default("active"),
    note: z.string().trim().min(1).max(2000).optional(),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .refine((v) => !v.stock || v.intake_item_id, { message: "stock deduction requires an intake item" })
  .refine((v) => !v.use_id || !!v.reason, { message: "corrections need a reason" })
  .refine((v) => v.state !== "voided" || !!v.use_id, { message: "voiding needs use_id" });
export const consumableUseSchema = z
  .object({
    intake_item_id: stableId.optional(),
    stock_lot_id: stableId.optional(),
    stock_revision: z.number().int().positive().optional(),
    id: stableId,
    occurred_on: localDate,
    quantity: storedAmount,
    state: z.enum(["active", "voided"]),
    note: z.string().nullable(),
    revision: z.number().int().positive(),
  })
  .strict();
export const useCycleStatusSchema = z
  .object({
    usage_state: z.enum(["pending", "in_use"]).optional(),
    quantity_label: z.string().nullable().optional(),
    note: z.string().nullable().optional(),
    estimated_remaining_quantity: storedAmount.nullable().optional(),
    uses: z.array(consumableUseSchema).optional(),
    uses_truncated: z.boolean().optional(),
    id: stableId,
    purchase_record_id: stableId.nullable(),
    purchase_item_id: stableId.nullable(),
    item_name: z.string(),
    started_on: localDate,
    ended_on: localDate.nullable(),
    state: z.enum(["active", "completed", "discarded", "replenished"]),
    revision: z.number().int().positive(),
    initial_quantity: storedAmount.nullable(),
    quantity_unit: useCycleUnitSchema.nullable(),
    expected_daily_usage: storedAmount.nullable(),
    replenish_threshold: storedAmount.nullable(),
    replenish_lead_days: z.number().int().nonnegative().nullable(),
    time_zone: ianaTimeZone,
    match_mode: useCycleMatchModeSchema,
    match_value: z.string().nullable(),
    reminder_enabled: z.boolean(),
    consumed_quantity: storedAmount.nullable(),
    remaining_quantity: storedAmount.nullable(),
    projected_depletion_on: localDate.nullable(),
    balance_status: z.enum([
      "tracking_only",
      "needs_specification",
      "monitoring",
      "replenish_now",
      "depleted",
      "completed",
      "discarded",
      "replenished",
    ]),
    matched_intakes: z.number().int().nonnegative(),
    ignored_incompatible_intakes: z.number().int().nonnegative(),
    incompatible_units: z.array(z.string()),
  })
  .strict();
export const useCyclesInputSchema = z
  .object({
    q: z.string().trim().min(1).max(200).optional(),
    state: z.enum(["active", "all", "completed", "discarded", "replenished"]).optional(),
    usage_state: z.enum(["pending", "in_use"]).optional(),
    balance_status: z.union([useCycleStatusSchema.shape.balance_status, z.literal("replenish")]).optional(),
    offset: z.number().int().nonnegative().max(2147483647).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .strict();
export type UseCyclesInput = z.infer<typeof useCyclesInputSchema>;
export const useCyclesResultSchema = z
  .object({
    items: z.array(useCycleStatusSchema).max(100),
    as_of: instant,
    total: z.number().int().nonnegative(),
    replenish_count: z.number().int().nonnegative(),
    next_offset: z.number().int().nonnegative().nullable(),
  })
  .strict();
export const dailyAttentionInputSchema = z
  .object({
    time_zone: ianaTimeZone,
    section: z.enum(["household", "training"]).optional(),
  })
  .strict();
const attentionEntry = z
  .object({
    id: stableId,
    name: z.string(),
    kind: z.enum(["depleted", "replenish_now", "card", "return", "warranty"]),
    due_on: localDate.nullable(),
    days_left: z.number().int().nullable(),
  })
  .strict();
export const dailyAttentionResultSchema = z
  .object({
    as_of: instant,
    on: localDate,
    supplies: z.number().int().nonnegative().optional(),
    cards: z.number().int().nonnegative().optional(),
    owned: z.number().int().nonnegative().optional(),
    urgent: z.array(attentionEntry).max(2),
    training: z
      .object({
        active: z.number().int().nonnegative(),
        sessions: z.number().int().nonnegative(),
        days_ahead: z.number().int().min(0).max(6).nullable(),
        plans: z.array(
          z
            .object({ id: stableId, title: z.string(), theme: z.string().nullable(), recorded: z.boolean() })
            .strict(),
        ),
      })
      .strict()
      .optional(),
  })
  .strict();
export type DailyAttention = z.infer<typeof dailyAttentionResultSchema>;

const recurringSummarySchema = z
  .object({
    currency: currencyCode,
    active_count: z.number().int().positive(),
    monthly_count: z.number().int().nonnegative(),
    yearly_count: z.number().int().nonnegative(),
    unknown_amount_count: z.number().int().nonnegative(),
    other_cadence_count: z.number().int().nonnegative(),
    monthly_equivalent: z
      .string()
      .regex(/^\d+(?:\.\d{1,6})?$/u)
      .nullable(),
    yearly_equivalent: z
      .string()
      .regex(/^\d+(?:\.\d{1,6})?$/u)
      .nullable(),
  })
  .strict();
export const moneyPlanningResultSchema = z
  .object({
    recurring_summary: z
      .array(recurringSummarySchema)
      .optional()
      .describe("当前全部启用计划，按币种折算已知的每月、每年固定金额，独立于所选月份和明细条数上限。"),
    period: z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/u),
    window: z
      .object({
        start_on: localDate,
        end_on_exclusive: z.string().regex(/^\d{4,5}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u),
      })
      .strict(),
    budgets: z.array(
      z
        .object({
          id: stableId,
          category: z.string().nullable(),
          amount: storedAmount,
          currency: currencyCode,
          revision: z.number().int().positive(),
          spent_basis: z.literal("gross_expense"),
          spent: storedAmount,
        })
        .strict(),
    ),
    recurring_plans: z.array(
      z
        .object({
          id: stableId,
          title: z.string(),
          amount: storedAmount.nullable(),
          currency: currencyCode,
          cadence: z.enum(["daily", "weekly", "monthly", "yearly", "interval"]),
          next_due_on: localDate,
          category: z.string().nullable(),
          active: z.boolean(),
          revision: z.number().int().positive(),
          time_zone: ianaTimeZone,
          interval_days: z.number().int().positive().nullable(),
          state: z.enum(["active", "paused", "ended"]),
          ended_on: localDate.nullable(),
          anchor_on: localDate,
          local_time: z.string().nullable(),
          missing_date_policy: z.enum(["skip", "last_day"]),
          recurrence_rule: z.string(),
        })
        .strict(),
    ),
    occurrences: z.array(
      z
        .object({
          id: stableId,
          plan_id: stableId,
          due_on: localDate,
          original_due_on: localDate,
          effective_due_on: localDate,
          state: z.enum(["pending", "reminded", "handled", "dismissed", "snoozed"]),
          linked_record_id: stableId.nullable(),
          feedback: z.record(z.string(), z.unknown()),
          snoozed_until: instant.nullable(),
          revision: z.number().int().positive(),
        })
        .strict(),
    ),
    spending_intents: z.array(
      z
        .object({
          id: stableId,
          title: z.string(),
          expected_amount: storedAmount.nullable(),
          currency: currencyCode.nullable(),
          intended_on: localDate.nullable(),
          state: z.enum(["planned", "purchased", "cancelled"]),
          linked_record_id: stableId.nullable(),
          revision: z.number().int().positive(),
        })
        .strict(),
    ),
    use_cycles: z.array(useCycleStatusSchema),
    limits: z
      .object({
        budgets: z.number().int().positive(),
        recurring_plans: z.number().int().positive(),
        occurrences: z.number().int().positive(),
        spending_intents: z.number().int().positive(),
        use_cycles: z.number().int().positive(),
      })
      .strict(),
    truncated: z
      .object({
        budgets: z.boolean(),
        recurring_plans: z.boolean(),
        occurrences: z.boolean(),
        spending_intents: z.boolean(),
        use_cycles: z.boolean(),
      })
      .strict(),
    as_of: instant,
  })
  .strict();
export const spendingIntentsInputSchema = z
  .object({
    id: stableId.optional(),
    q: z.string().trim().min(1).max(200).optional(),
    state: z.enum(["planned", "purchased", "cancelled"]).optional(),
    scope: z.enum(["all", "undated", "due", "month"]).default("all"),
    on: localDate.optional(),
    limit: z.number().int().min(1).max(100).default(30),
    offset: z.number().int().min(0).max(1_000_000).default(0),
  })
  .strict()
  .refine((v) => !!v.on || !["due", "month"].includes(v.scope), "on is required for due or month");
export type SpendingIntentsInput = z.infer<typeof spendingIntentsInputSchema>;
export const spendingIntentsResultSchema = z
  .object({
    items: z.array(
      moneyPlanningResultSchema.shape.spending_intents.element.extend({
        expense: z
          .object({
            entry_id: stableId,
            occurred_on: localDate,
            amount: storedAmount,
            currency: currencyCode,
          })
          .strict()
          .nullable(),
      }),
    ),
    total: z.number().int().nonnegative(),
    unpriced: z.number().int().nonnegative(),
    planned_totals: z.array(z.object({ currency: currencyCode, amount: canonicalDecimal }).strict()),
    next_offset: z.number().int().nonnegative().nullable(),
  })
  .strict();
export type SpendingIntentsResult = z.infer<typeof spendingIntentsResultSchema>;
export const moneyPlanningRecordInputSchema = z
  .object({
    kind: z.enum(["budget", "recurring_plan", "recurring_occurrence", "spending_intent", "use_cycle"]),
    id: stableId,
  })
  .strict();
export type MoneyPlanningRecordInput = z.infer<typeof moneyPlanningRecordInputSchema>;
export const moneyPlanningRecordFields = {
  budget: "budgets",
  recurring_plan: "recurring_plans",
  recurring_occurrence: "occurrences",
  spending_intent: "spending_intents",
  use_cycle: "use_cycles",
} as const;
const planningRecordHeader = { id: stableId, period: moneyPlanningResultSchema.shape.period };
export const moneyPlanningRecordResultSchema = z.discriminatedUnion("kind", [
  z
    .object({
      ...planningRecordHeader,
      kind: z.literal("budget"),
      record: moneyPlanningResultSchema.shape.budgets.element,
    })
    .strict(),
  z
    .object({
      ...planningRecordHeader,
      kind: z.literal("recurring_plan"),
      record: moneyPlanningResultSchema.shape.recurring_plans.element,
    })
    .strict(),
  z
    .object({
      ...planningRecordHeader,
      kind: z.literal("recurring_occurrence"),
      record: moneyPlanningResultSchema.shape.occurrences.element,
    })
    .strict(),
  z
    .object({
      ...planningRecordHeader,
      kind: z.literal("spending_intent"),
      record: moneyPlanningResultSchema.shape.spending_intents.element,
    })
    .strict(),
  z.object({ ...planningRecordHeader, kind: z.literal("use_cycle"), record: useCycleStatusSchema }).strict(),
]);
export const moneyImportPlatformSchema = z.enum(["generic", "meituan", "jd", "taobao", "alipay", "wechat"]);
export const importMoneyFileInputSchema = z
  .object({
    asset_version_id: stableId,
    source_name: z.string().trim().min(1).max(200),
    platform: moneyImportPlatformSchema.optional(),
    source_account: z.string().trim().min(1).max(200).optional(),
    time_zone: ianaTimeZone,
    password: z.string().max(200).optional(),
    member: z.string().min(1).max(500).optional(),
  })
  .strict();
export const moneyImportFileInputSchema = z.object({ file_id: stableId }).strict();
export const moneyImportFileResultSchema = z
  .object({
    file_id: stableId,
    asset_version_id: stableId,
    sha256: z.string().regex(/^[a-f0-9]{64}$/u),
    source_name: z.string(),
    revision: z.number().int().positive(),
    status: z.enum(["completed", "needs_input"]),
    total: z.number().int().nonnegative(),
    confirmed: z.number().int().nonnegative(),
    ignored: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(),
    pending_reasons: z
      .array(z.object({ code: z.string(), count: z.number().int().nonnegative() }).strict())
      .max(30),
    batches: z
      .array(
        z
          .object({
            batch_id: stableId,
            total: z.number().int().nonnegative(),
            confirmed: z.number().int().nonnegative(),
            ignored: z.number().int().nonnegative(),
            pending: z.number().int().nonnegative(),
          })
          .strict(),
      )
      .max(1000),
    created_at: instant,
  })
  .strict();
export const stageMoneyImportInputSchema = z
  .object({
    platform: moneyImportPlatformSchema.optional(),
    source_account: z.string().trim().min(1).max(200).optional(),
    format: z.enum(["csv", "json", "markdown"]),
    source_name: z.string().trim().min(1).max(200),
    content: z.string().min(1).max(900_000),
    time_zone: ianaTimeZone,
  })
  .strict();
export const moneyImportCorrectionSchema = z
  .object({
    entry_type: z.enum(["expense", "income", "refund"]).optional(),
    amount: cnyAmount.optional(),
    currency: z.literal("CNY").optional(),
    occurred_on: localDate.optional(),
    occurred_at: instant.nullable().optional(),
    time_zone: ianaTimeZone.optional(),
    counterparty: z.string().trim().min(1).max(200).nullable().optional(),
    category: z.string().trim().min(1).max(80).nullable().optional(),
    payment_method: paymentMethodSchema.nullable().optional(),
    note: z.string().trim().min(1).max(2_000).nullable().optional(),
  })
  .strict();
export const moneyImportRuleReplacementsSchema = z
  .object({
    entry_type: z.enum(["expense", "income"]).optional(),
    counterparty: z.string().trim().min(1).max(200).optional(),
    category: z.string().trim().min(1).max(80).optional(),
    payment_method: paymentMethodSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "an import rule needs at least one replacement",
  });
export const moneyImportRulesInputSchema = z
  .object({
    match_value: z.string().trim().min(1).max(200).optional(),
    after: z.string().trim().min(1).max(200).optional(),
  })
  .strict()
  .refine((value) => !value.match_value || !value.after, {
    path: ["after"],
    message: "a cursor is only accepted for the rule list",
  });
export const moneyImportRulesResultSchema = z
  .object({
    rules: z.array(
      z
        .object({
          id: stableId,
          match_value: z.string(),
          replacements: moneyImportRuleReplacementsSchema,
          state: z.enum(["active", "disabled"]),
          revision: z.number().int().positive(),
        })
        .strict(),
    ),
    next_after: z.string().optional(),
  })
  .strict();
export const setMoneyImportRuleInputSchema = z
  .object({
    rule_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    match_value: z.string().trim().min(1).max(200),
    replacements: moneyImportRuleReplacementsSchema,
    state: z.enum(["active", "disabled"]).default("active"),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.rule_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "rule_id and expected_revision must be supplied together",
      });
  });
export const resolveMoneyImportCandidateInputSchema = z
  .object({
    candidate_id: stableId,
    expected_revision: z.number().int().positive(),
    decision: z.enum(["confirm", "ignore"]),
    corrections: moneyImportCorrectionSchema.optional(),
    original_entry_id: stableId.optional(),
    remember_rule: z.boolean().default(false),
    reason: z.string().trim().min(1).max(500),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.decision === "ignore" && (value.corrections || value.original_entry_id || value.remember_rule))
      context.addIssue({
        code: "custom",
        message: "ignored candidates cannot carry accounting corrections or remember a rule",
      });
  });

export const recordHealthMeasurementInputSchema = datedFactSchema
  .extend({
    metric: z.enum([
      "weight",
      "body_fat",
      "heart_rate",
      "blood_pressure_systolic",
      "blood_pressure_diastolic",
      "temperature",
      "sleep_duration",
      "steps",
      "custom",
    ]),
    value: storedAmount,
    unit: z.string().trim().min(1).max(32),
    label: z.string().trim().min(1).max(100).optional(),
  })
  .strict()
  .refine((v) => v.metric !== "weight" || Number(v.value) > 0, {
    path: ["value"],
    message: "weight must be positive",
  })
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });
export const correctHealthMeasurementInputSchema = z
  .object({
    measurement_id: stableId,
    expected_revision: z.number().int().positive(),
    metric: z.enum([
      "weight",
      "body_fat",
      "heart_rate",
      "blood_pressure_systolic",
      "blood_pressure_diastolic",
      "temperature",
      "sleep_duration",
      "steps",
      "custom",
    ]),
    value: storedAmount,
    unit: z.string().trim().min(1).max(32),
    label: z.string().trim().min(1).max(100).optional(),
    occurred_on: localDate,
    occurred_at: instant.optional(),
    time_zone: ianaTimeZone,
    note: z.string().trim().min(1).max(2_000).optional(),
    reason: z.string().trim().min(1).max(500),
    clear_fields: z
      .array(z.enum(["label", "occurred_at", "note"]))
      .max(3)
      .optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const fields = v.clear_fields ?? [];
    if (new Set(fields).size !== fields.length)
      ctx.addIssue({ code: "custom", path: ["clear_fields"], message: "clear_fields must be unique" });
    for (const key of fields)
      if (v[key] !== undefined)
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: "cannot supply a field and clear it in the same correction",
        });
  })
  .refine((v) => v.metric !== "weight" || Number(v.value) > 0, {
    path: ["value"],
    message: "weight must be positive",
  })
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });
const healthRawRecordTypeSchema = z.enum([
  "body",
  "wellbeing",
  "sleep",
  "workout",
  "daily_activity",
  "steps_interval",
  "habit",
  "lab",
  "fitness_test",
  "archive",
]);
export const ingestHealthRawInputSchema = z
  .object({
    source_type: z.enum(["health_connect", "scale", "samsung", "file_import", "legacy_health"]),
    source_instance_key: z.string().trim().min(1).max(200),
    source_fingerprint: z.string().min(1).max(256),
    record_type: healthRawRecordTypeSchema,
    client_record_id: z.string().min(1).max(256),
    provider_record_id: z.string().min(1).max(256).optional(),
    record_version: z.number().int().nonnegative(),
    sync_epoch: z.number().int().positive(),
    change_kind: z.enum(["upsert", "delete"]),
    payload: z.json().optional(),
    parse_version: z.string().min(1).max(64),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.change_kind === "upsert" && value.payload === undefined)
      context.addIssue({ code: "custom", path: ["payload"], message: "upsert needs payload" });
    if (value.change_kind === "delete" && value.payload !== undefined)
      context.addIssue({ code: "custom", path: ["payload"], message: "delete must not invent payload" });
  });
export const ingestHealthBatchInputSchema = z
  .object({
    source_type: z.enum(["health_connect", "scale", "samsung", "file_import", "legacy_health"]),
    source_instance_key: z.string().trim().min(1).max(200),
    source_fingerprint: z.string().min(1).max(256),
    device_id: z.string().trim().min(1).max(200),
    record_type: healthRawRecordTypeSchema,
    permission_fingerprint: z.string().min(1).max(256),
    sync_epoch: z.number().int().positive(),
    previous_cursor: z.string().max(4_000).nullable(),
    next_cursor: z.string().min(1).max(4_000),
    rescan: z
      .object({ generation: stableId, window_start: instant, window_end: instant, complete: z.literal(true) })
      .strict()
      .refine((value) => Date.parse(value.window_end) > Date.parse(value.window_start), {
        message: "rescan window must be nonempty",
      })
      .optional(),
    parse_version: z.string().min(1).max(64),
    records: z
      .array(
        z
          .object({
            client_record_id: z.string().min(1).max(256),
            provider_record_id: z.string().min(1).max(256).optional(),
            record_version: z.number().int().nonnegative(),
            change_kind: z.enum(["upsert", "delete"]),
            payload: z.json().optional(),
          })
          .strict()
          .superRefine((value, context) => {
            if (value.change_kind === "upsert" && value.payload === undefined)
              context.addIssue({ code: "custom", path: ["payload"], message: "upsert needs payload" });
            if (value.change_kind === "delete" && value.payload !== undefined)
              context.addIssue({
                code: "custom",
                path: ["payload"],
                message: "delete must not invent payload",
              });
          }),
      )
      .max(1_000),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.rescan &&
      (value.source_type !== "health_connect" ||
        value.records.some((record) => record.change_kind !== "upsert") ||
        new Set(value.records.map((record) => record.client_record_id)).size !== value.records.length)
    )
      context.addIssue({
        code: "custom",
        path: ["rescan"],
        message: "complete rescan requires distinct Health Connect upserts",
      });
  });
export const setHealthSourceStateInputSchema = z
  .object({
    source_type: z.enum(["health_connect", "scale", "samsung", "file_import", "legacy_health"]),
    source_instance_key: z.string().trim().min(1).max(200),
    source_fingerprint: z.string().min(1).max(256),
    sync_epoch: z.number().int().positive(),
    permission_state: z.enum(["granted", "revoked", "expired", "rescan_required"]),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export const setHealthPlanInputSchema = z
  .object({
    plan_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    kind: z.enum(["habit", "goal", "workout"]),
    name: z.string().trim().min(1).max(200),
    state: z.enum(["active", "paused", "ended", "achieved", "cancelled"]),
    schedule: z.json().optional(),
    detail: z.json().optional(),
    metric_key: z.string().trim().min(1).max(100).optional(),
    target_value: signedStoredAmount.optional(),
    unit: z.string().trim().min(1).max(32).optional(),
    due_on: localDate.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.target_value?.startsWith("-") &&
      (value.kind !== "goal" || value.metric_key !== "weight_change_per_week")
    )
      context.addIssue({
        code: "custom",
        path: ["target_value"],
        message: "negative targets are supported for weekly weight change",
      });
    if (value.kind === "workout") validateWorkoutDetail(value.detail, "plan", context);
    else if (
      value.detail &&
      typeof value.detail === "object" &&
      !Array.isArray(value.detail) &&
      ("workout_menu" in value.detail || "strength_session" in value.detail)
    )
      context.addIssue({
        code: "custom",
        path: ["detail"],
        message: "workout details require a workout plan",
      });
    if ((value.plan_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "plan_id and expected_revision must be supplied together",
      });
    if (value.kind === "goal" && (!value.metric_key || !value.target_value || !value.unit))
      context.addIssue({ code: "custom", message: "goal needs metric_key, target_value and unit" });
    if (value.kind !== "goal" && !value.schedule)
      context.addIssue({ code: "custom", message: "habit and workout need schedule" });
    if (value.kind === "goal" && !(["active", "achieved", "cancelled"] as string[]).includes(value.state))
      context.addIssue({
        code: "custom",
        path: ["state"],
        message: "goal state must be active, achieved, or cancelled",
      });
    if (value.kind !== "goal" && !(["active", "paused", "ended"] as string[]).includes(value.state))
      context.addIssue({
        code: "custom",
        path: ["state"],
        message: "habit and workout state must be active, paused, or ended",
      });
  });
export const healthObservationMetricSchema = z.enum([
  "weight",
  "height",
  "bmi",
  "body_fat",
  "fat_mass",
  "lean_mass",
  "muscle_mass",
  "muscle_rate",
  "skeletal_muscle",
  "body_water",
  "body_water_rate",
  "bone_mass",
  "bone_rate",
  "visceral_fat",
  "bmr",
  "impedance_low",
  "impedance_high",
  "waist",
  "chest",
  "hip",
  "heart_rate",
  "blood_pressure_systolic",
  "blood_pressure_diastolic",
  "temperature",
  "spo2",
  "blood_glucose",
  "lab_value",
  "fitness_value",
]);
const healthProjectionTimeSchema = z
  .object({ occurred_on: localDate, occurred_at: instant.optional(), time_zone: ianaTimeZone })
  .strict()
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  });
export const healthObservationPayloadSchema = healthProjectionTimeSchema
  .extend({
    group_kind: z
      .enum(["measurement", "legacy_daily_form", "lab_report", "fitness_test"])
      .default("measurement"),
    observations: z
      .array(
        z
          .object({
            metric_key: healthObservationMetricSchema,
            value: canonicalDecimal,
            unit: z.string().trim().min(1).max(32),
            original_field: z.string().trim().min(1).max(100).optional(),
            autofilled: z.boolean().default(false),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export const healthWellbeingPayloadSchema = z
  .object({
    occurred_on: localDate,
    time_zone: ianaTimeZone,
    mood_score: z.number().int().min(0).max(10).nullable().optional(),
    energy_level: z.number().int().min(0).max(10).nullable().optional(),
    sleep_quality: z.number().int().min(0).max(10).nullable().optional(),
    morning_erection: z.boolean().nullable().optional(),
    notes: z.string().max(2_000).nullable().optional(),
  })
  .strict();
export const saveMorningCheckinSchema = z
  .object({
    wake_date: localDate,
    time_zone: ianaTimeZone,
    filled_at: instant,
    energy_level: z.number().int().min(0).max(10).nullable(),
    sleep_quality: z.number().int().min(0).max(10).nullable(),
    notes: z.string().trim().max(2000).nullable(),
    expected_revision: z.number().int().positive().optional(),
  })
  .strict()
  .refine(
    (value) => value.energy_level !== null || value.sleep_quality !== null || Boolean(value.notes),
    "请至少填写一项晨起感受",
  );
export const morningWindowInputSchema = z.object({ to: localDate, time_zone: ianaTimeZone }).strict();
export const morningWindowResultSchema = z
  .object({
    days: z
      .array(
        z
          .object({
            wake_date: localDate,
            sleep: z.object({ id: stableId, minutes: z.number().int().nonnegative() }).strict().nullable(),
            checkin: z
              .object({
                id: stableId,
                revision: z.number().int().positive(),
                filled_at: instant,
                energy_level: z.number().int().nullable(),
                sleep_quality: z.number().int().nullable(),
                notes: z.string().nullable(),
              })
              .strict()
              .nullable(),
          })
          .strict(),
      )
      .max(14),
  })
  .strict();
export const healthSleepPayloadSchema = z
  .object({
    wake_date: localDate,
    time_zone: ianaTimeZone,
    started_at: instant.optional(),
    ended_at: instant.optional(),
    total_minutes: z.number().int().nonnegative(),
    deep_minutes: z.number().int().nonnegative().optional(),
    light_minutes: z.number().int().nonnegative().optional(),
    rem_minutes: z.number().int().nonnegative().optional(),
    awake_minutes: z.number().int().nonnegative().optional(),
  })
  .strict()
  .refine(
    (value) => !value.started_at || !value.ended_at || orderedInstants(value.started_at, value.ended_at),
    { path: ["ended_at"], message: "ended_at must not be before started_at" },
  );
export const healthWorkoutPayloadSchema = z
  .object({
    occurred_on: localDate,
    time_zone: ianaTimeZone,
    session_type: z.string().trim().min(1).max(100),
    started_at: instant.optional(),
    duration_minutes: z.number().int().nonnegative().optional(),
    distance_km: canonicalDecimal.optional(),
    calories_kcal: canonicalDecimal.optional(),
    rpe: z.number().int().min(0).max(10).optional(),
    heart_rate_avg: z.number().int().positive().optional(),
    detail: z.json().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    validateWorkoutDetail(value.detail, "actual", context);
    if (
      value.detail &&
      typeof value.detail === "object" &&
      !Array.isArray(value.detail) &&
      "strength_session" in value.detail &&
      value.session_type !== "strength_training"
    )
      context.addIssue({
        code: "custom",
        path: ["session_type"],
        message: "structured strength_session requires strength_training",
      });
  })
  .refine((value) => factDateMatches({ ...value, occurred_at: value.started_at }), {
    path: ["started_at"],
    message: "started_at does not fall on occurred_on in time_zone",
  });
export const recordWorkoutInputSchema = healthWorkoutPayloadSchema
  .extend({ plan_id: stableId.optional() })
  .strict()
  .refine((value) => factDateMatches({ ...value, occurred_at: value.started_at }), {
    path: ["started_at"],
    message: "started_at does not fall on occurred_on in time_zone",
  });
export const healthDailyActivityPayloadSchema = z
  .object({
    occurred_on: localDate,
    time_zone: ianaTimeZone,
    step_interval: z
      .object({ started_at: instant, ended_at: instant, data_origin: z.string().min(1).max(256) })
      .strict()
      .optional(),
    steps: z.number().int().nonnegative().nullable().optional(),
    active_minutes: z.number().int().nonnegative().nullable().optional(),
    device_calories_kcal: canonicalDecimal.nullable().optional(),
    workout_calories_kcal: canonicalDecimal.nullable().optional(),
    field_sources: z.record(z.string(), z.string()).default({}),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.step_interval &&
      (value.steps == null ||
        Date.parse(value.step_interval.ended_at) <= Date.parse(value.step_interval.started_at) ||
        !factDateMatches({
          occurred_on: value.occurred_on,
          occurred_at: value.step_interval.started_at,
          time_zone: value.time_zone,
        }))
    )
      context.addIssue({
        code: "custom",
        path: ["step_interval"],
        message: "step interval needs a count, increasing times and its local start date",
      });
  });
export const healthHabitPayloadSchema = z
  .object({
    occurred_on: localDate,
    time_zone: ianaTimeZone,
    habit_key: z.string().trim().min(1).max(120),
    done_count: z.number().int().nonnegative(),
    explicit_denial: z.boolean().default(false),
    note: z.string().max(500).optional(),
  })
  .strict()
  .refine((value) => !value.explicit_denial || value.done_count === 0, {
    path: ["done_count"],
    message: "explicit denial must keep done_count at zero",
  });

export const createTripInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    starts_on: localDate,
    ends_on: localDate,
    time_zone: ianaTimeZone,
    note: z.string().trim().min(1).max(2_000).optional(),
  })
  .strict()
  .refine((trip) => trip.ends_on >= trip.starts_on, {
    path: ["ends_on"],
    message: "ends_on must not be before starts_on",
  });
export const correctTripInputSchema = createTripInputSchema
  .extend({
    trip_id: stableId,
    expected_revision: z.number().int().positive(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export const addReservationInputSchema = z
  .object({
    trip_id: stableId,
    reservation_type: z.enum(["flight", "rail", "hotel", "restaurant", "activity", "other"]),
    title: z.string().trim().min(1).max(200),
    starts_at: instant.optional(),
    ends_at: instant.optional(),
    confirmation_code: z.string().trim().min(1).max(100).optional(),
    state: z
      .enum(["pending", "waitlisted", "confirmed", "changed", "cancelled", "refunded"])
      .default("confirmed"),
    visibility: z.enum(["shared", "private"]).default("shared"),
    origin: z.string().trim().min(1).max(200).optional(),
    destination: z.string().trim().min(1).max(200).optional(),
    service_number: z.string().trim().min(1).max(100).optional(),
    seat: z.string().trim().min(1).max(100).optional(),
    fare: purchasePaymentSchema.optional(),
    source: sourceInputSchema.optional(),
  })
  .strict()
  .refine((value) => !value.starts_at || !value.ends_at || orderedInstants(value.starts_at, value.ends_at), {
    path: ["ends_at"],
    message: "ends_at must not be before starts_at",
  });
export const correctReservationInputSchema = z
  .object({
    reservation_id: stableId,
    expected_revision: z.number().int().positive(),
    reservation_type: z.enum(["flight", "rail", "hotel", "restaurant", "activity", "other"]),
    title: z.string().trim().min(1).max(200),
    starts_at: instant.optional(),
    ends_at: instant.optional(),
    confirmation_code: z.string().trim().min(1).max(100).optional(),
    state: z.enum(["pending", "waitlisted", "confirmed", "changed", "cancelled", "refunded"]),
    visibility: z.enum(["shared", "private"]).optional(),
    origin: z.string().trim().min(1).max(200).optional(),
    destination: z.string().trim().min(1).max(200).optional(),
    service_number: z.string().trim().min(1).max(100).optional(),
    seat: z.string().trim().min(1).max(100).optional(),
    source: sourceInputSchema.optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict()
  .refine((value) => !value.starts_at || !value.ends_at || orderedInstants(value.starts_at, value.ends_at), {
    path: ["ends_at"],
    message: "ends_at must not be before starts_at",
  });
export const voidReservationInputSchema = z
  .object({
    reservation_id: stableId,
    expected_revision: z.number().int().positive(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export const recordTripSegmentInputSchema = z
  .object({
    trip_id: stableId,
    mode: z.enum(["walk", "bike", "taxi", "car", "bus", "metro", "rail", "flight", "ferry", "other"]),
    origin: z.string().trim().min(1).max(200),
    destination: z.string().trim().min(1).max(200),
    starts_at: instant.optional(),
    ends_at: instant.optional(),
    distance_km: canonicalDecimal.optional(),
    note: z.string().trim().min(1).max(2_000).optional(),
    visibility: z.enum(["shared", "private"]).default("shared"),
    source: sourceInputSchema.optional(),
  })
  .strict()
  .refine((value) => !value.starts_at || !value.ends_at || orderedInstants(value.starts_at, value.ends_at), {
    path: ["ends_at"],
    message: "ends_at must not be before starts_at",
  });

export const correctVisitInputSchema = voidRecordInputSchema
  .extend({
    place_name: z.string().trim().min(1).max(200),
    note: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .describe("Omit to keep the current note. Empty text also clears older clients' notes."),
    clear_fields: z.array(z.literal("note")).max(1).optional(),
  })
  .strict()
  .refine((v) => !(v.clear_fields?.length && v.note !== undefined), {
    path: ["note"],
    message: "cannot supply a field and clear it in the same correction",
  });
export const recordVisitInputSchema = datedFactSchema
  .extend({
    place_name: z.string().trim().min(1).max(200),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    trip_id: stableId.optional(),
    visibility: z.enum(["shared", "private"]).default("private"),
  })
  .strict()
  .refine(factDateMatches, {
    path: ["occurred_at"],
    message: "occurred_at does not fall on occurred_on in time_zone",
  })
  .superRefine((visit, context) => {
    if ((visit.latitude === undefined) !== (visit.longitude === undefined))
      context.addIssue({ code: "custom", message: "latitude and longitude must be supplied together" });
  });
export const savePlaceInputSchema = z
  .object({
    place_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    name: z.string().trim().min(1).max(200),
    address: z.string().trim().min(1).max(500).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    tags: z.array(z.string().trim().min(1).max(64)).max(30).default([]),
    favorite: z.boolean().default(false),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.place_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "place_id and expected_revision must be supplied together",
      });
    if ((value.latitude === undefined) !== (value.longitude === undefined))
      context.addIssue({ code: "custom", message: "latitude and longitude must be supplied together" });
  });
export const tripPlanItemSchema = z
  .object({
    stop_id: stableId.optional(),
    title: z.string().trim().min(1).max(200),
    starts_at: instant.optional(),
    place_id: stableId.optional(),
    note: z.string().max(1000).optional(),
  })
  .strict();
export const kitchenDayInputSchema = z.object({ on: localDate }).strict();
const kitchenIngredient = z
  .object({
    name: z.string(),
    unit: z.string().nullable(),
    required: canonicalDecimal.nullable(),
    available: canonicalDecimal.nullable(),
    missing: canonicalDecimal.nullable(),
    lots: z.array(
      z
        .object({
          lot_id: stableId,
          revision: z.number().int().positive(),
          quantity: canonicalDecimal,
          expires_on: localDate.nullable(),
          suggested: canonicalDecimal,
        })
        .strict(),
    ),
  })
  .strict();
export const kitchenDaySchema = z
  .object({
    on: localDate,
    meals: z.array(
      z
        .object({
          entry_id: stableId,
          plan_revision: z.number().int().positive(),
          title: z.string(),
          meal_type: z.string(),
          servings: positiveDecimal,
          ingredients: z.array(kitchenIngredient),
        })
        .strict(),
    ),
    needs: z.array(
      kitchenIngredient.omit({ lots: true }).extend({
        quote: z
          .object({
            currency: currencyCode,
            merchant: z.string().nullable(),
            occurred_on: localDate,
            record_id: stableId,
            price_basis: z.enum(["listed", "paid"]),
            base_unit: z.string(),
            unit_price: positiveDecimal,
            amount: canonicalDecimal,
          })
          .strict()
          .optional(),
      }),
    ),
    estimates: z
      .array(
        z
          .object({
            currency: currencyCode,
            amount: canonicalDecimal,
            budget: canonicalDecimal.nullable(),
            spent: canonicalDecimal.nullable(),
          })
          .strict(),
      )
      .optional(),
    takes: z.array(
      z
        .object({
          take_id: stableId,
          title: z.string(),
          entry_id: stableId,
          lots: z.array(
            z
              .object({
                lot_id: stableId,
                name: z.string(),
                quantity: positiveDecimal,
                unit: z.string(),
                expires_on: localDate.nullable(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
  })
  .strict();
export type KitchenDay = z.infer<typeof kitchenDaySchema>;
const recipeStockLot = z
  .object({ lot_id: stableId, expected_revision: z.number().int().positive(), quantity: positiveDecimal })
  .strict();
const recipeStockLines = z
  .array(recipeStockLot)
  .min(1)
  .max(200)
  .refine((lots) => new Set(lots.map((l) => l.lot_id)).size === lots.length, "同一批次只能填写一次");
export const recipeStockInputSchema = z
  .object({
    action: z.enum(["take", "undo"]),
    entry_id: stableId.optional(),
    on: localDate.optional(),
    expected_plan_revision: z.number().int().positive().optional(),
    lots: recipeStockLines.optional(),
    take_id: stableId.optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.action === "take"
        ? !!(v.entry_id && v.on && v.expected_plan_revision && v.lots && !v.take_id)
        : !!(v.take_id && !v.entry_id && !v.on && !v.expected_plan_revision && !v.lots),
    "扣减需传餐单条目、日期、计划版本及逐批用量，撤销只传原扣减编号",
  );
export const stockRecipeQuerySchema = z
  .object({
    lot_id: stableId,
    on: localDate,
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(50).default(15),
  })
  .strict();
export type StockRecipeQuery = z.infer<typeof stockRecipeQuerySchema>;
export const stockRecipesResultSchema = z.object({
  lot: z.object({
    id: stableId,
    name: z.string(),
    revision: z.number().int(),
    quantity: z.string(),
    unit: z.string(),
    expires_on: localDate.nullable(),
  }),
  items: z.array(
    z.object({
      id: stableId,
      title: z.string(),
      revision: z.number().int(),
      servings: z.string(),
      short_count: z.number().int(),
      unknown_count: z.number().int(),
      ingredients: z.array(
        z.object({
          name: z.string(),
          unit: z.string().nullable(),
          required: z.string().nullable(),
          available: z.string().nullable(),
          missing: z.string().nullable(),
        }),
      ),
    }),
  ),
  next_offset: z.number().int().nullable(),
});
export type StockRecipe = z.infer<typeof stockRecipesResultSchema>["items"][number];

const priceUnit = z.enum(["g", "kg", "ml", "L", "件"]);
const priceBasis = z.enum(["listed", "paid"]);
const packNumber = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/u)
  .refine((v) => Number(v) > 0);
export const purchasePriceSpecSchema = z
  .object({
    purchase_item_id: stableId,
    product: z.string().trim().min(1).max(200),
    pack_count: packNumber,
    pack_size: packNumber,
    unit: priceUnit,
    price_basis: priceBasis,
    discount: storedAmount.default("0"),
    expected_revision: z.number().int().positive().optional(),
  })
  .strict()
  .refine((v) => v.price_basis !== "paid" || Number(v.discount) === 0, "实付行金额已包含优惠");
export const pricesInputSchema = z
  .object({
    product: z.string().trim().min(1).max(200).optional(),
    query: z.string().trim().min(1).max(200).optional(),
    item_id: stableId.optional(),
    before_id: stableId.optional(),
    before_on: localDate.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .strict()
  .refine((v) => !!v.before_id === !!v.before_on, "请带完整分页位置");
export type PriceQuery = z.infer<typeof pricesInputSchema>;
const priceExampleSchema = z.object({
  record_id: stableId,
  occurred_on: localDate,
  merchant: z.string().nullable(),
  unit_price: z.string(),
});
export const pricesResultSchema = z.object({
  comparisons: z
    .array(
      z.object({
        product: z.string(),
        currency: currencyCode,
        base_unit: z.enum(["L", "kg", "件"]),
        price_basis: priceBasis,
        purchases: z.number().int().positive(),
        lowest: priceExampleSchema,
        latest: priceExampleSchema,
        prior_purchases: z.number().int().nonnegative(),
        prior_median: z.string().nullable(),
      }),
    )
    .optional(),
  items: z.array(
    z.object({
      id: stableId,
      record_id: stableId,
      occurred_on: localDate,
      merchant: z.string().nullable(),
      currency: z.string(),
      raw_name: z.string(),
      product: z.string(),
      line_amount: z.string().nullable(),
      price_basis: priceBasis,
      pack_count: z.string(),
      pack_size: z.string().nullable(),
      unit: priceUnit.nullable(),
      discount: z.string(),
      revision: z.number().int().nullable(),
      base_unit: z.enum(["L", "kg", "件"]).nullable(),
      unit_price: z.string().nullable(),
      has_refund: z.boolean(),
      unavailable_reason: z
        .enum([
          "unallocated_refund",
          "missing_spec",
          "missing_line_amount",
          "free_item",
          "zero_net",
          "deductions_exceed_amount",
        ])
        .nullable()
        .optional(),
    }),
  ),
  coverage: z.object({
    total: z.number().int(),
    identified: z.number().int(),
    convertible: z.number().int(),
    comparable: z.number().int(),
    qualified: z.number().int(),
  }),
  next: z.object({ before_on: localDate, before_id: stableId }).nullable(),
});
export type PurchasePrices = z.infer<typeof pricesResultSchema>;

const durationBasis = z.enum(["moving", "elapsed", "unknown"]);
export const saveWorkoutRouteSchema = z
  .object({
    workout_id: stableId,
    route: z.string().trim().min(1).max(160).nullable(),
    duration_basis: durationBasis,
    expected_revision: z.number().int().positive().optional(),
  })
  .strict();
export const routeComparisonInputSchema = z
  .object({
    workout_id: stableId.optional(),
    route: z.string().trim().min(1).max(160).optional(),
    session_type: z.string().max(100).optional(),
    duration_basis: durationBasis.optional(),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .strict()
  .refine((v) => !!v.workout_id !== !!v.route, "请选择记录或路线");
export const routeComparisonResultSchema = z.object({
  items: z.array(
    z.object({
      id: stableId,
      session_type: z.string(),
      occurred_on: localDate,
      distance_km: z.string().nullable(),
      duration_minutes: z.number().nullable(),
      rpe: z.number().nullable(),
      heart_rate_avg: z.number().nullable(),
      route: z.string().nullable(),
      duration_basis: durationBasis.nullable(),
      revision: z.number().nullable(),
      minutes_per_km: z.string().nullable(),
    }),
  ),
  next_offset: z.number().int().nullable(),
});
export const saveRestDaySchema = z
  .object({
    occurred_on: localDate,
    time_zone: ianaTimeZone,
    is_rest: z.boolean(),
    expected_revision: z.number().int().positive().optional(),
  })
  .strict();
export const eveningSleepInputSchema = z
  .object({ from: localDate, to: localDate, time_zone: ianaTimeZone })
  .strict()
  .refine(
    (v) => v.from <= v.to && Date.parse(v.to) - Date.parse(v.from) < 366 * 86400000,
    "日期区间最多 366 天",
  );
const sleepGroupSummary = z.object({
  days: z.number().int(),
  samples: z.number().int(),
  missing: z.number().int(),
  average_minutes: z.number().nullable(),
});
export const eveningSleepResultSchema = z.object({
  time_zone: ianaTimeZone,
  evening_starts: z.literal("18:00"),
  evening: sleepGroupSummary,
  rest: sleepGroupSummary,
  days: z.array(
    z.object({
      date: localDate,
      wake_date: localDate,
      rest_revision: z.number().int().nullable(),
      is_rest: z.boolean(),
      group: z.enum(["evening", "rest", "other", "unknown"]),
      sleep_id: stableId.nullable(),
      sleep_minutes: z.number().int().nullable(),
      workouts: z.array(z.object({ id: stableId, started_at: instant.nullable() })),
    }),
  ),
});

export const savedFilterSchema = z
  .object({
    id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    name: z.string().trim().min(1).max(120),
    query: z.string().trim().min(1).max(200),
    archived: z.boolean().default(false),
  })
  .strict()
  .refine((v) => !!v.id === !!v.expected_revision);
export const savedFiltersInputSchema = z
  .object({
    id: stableId.optional(),
    after: stableId.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export const savedFiltersResultSchema = z.object({
  items: z.array(z.object({ id: stableId, name: z.string(), query: z.string(), revision: z.number().int() })),
  next: stableId.nullable(),
});
const diaryRef = z.object({ kind: z.enum(["visit", "photo", "audio"]), id: stableId }).strict();
export const tripDiaryEntrySchema = z
  .object({
    id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    trip_id: stableId,
    local_day: localDate,
    position: z.number().int().min(0).max(10000).default(0),
    body: z.string().trim().max(8000).default(""),
    refs: z.array(diaryRef).max(30).default([]),
  })
  .strict()
  .refine(
    (v) =>
      !!v.id === !!v.expected_revision &&
      (!!v.body || !!v.refs.length) &&
      new Set(v.refs.map((r) => r.kind + r.id)).size === v.refs.length,
  );
export const tripDiaryInputSchema = z
  .object({
    trip_id: stableId,
    on: localDate.optional(),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
export const tripDiaryResultSchema = z.object({
  items: z.array(
    z.object({
      id: stableId,
      local_day: localDate,
      position: z.number().int(),
      body: z.string(),
      refs: z.array(diaryRef.extend({ title: z.string(), asset_version_id: stableId.nullable() })),
      revision: z.number().int(),
    }),
  ),
  next_offset: z.number().int().nullable(),
});

const menuLabel = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[^｜|\p{Cc}]+$/u);
const stallPriceSchema = z
  .object({
    stall: menuLabel,
    price_name: menuLabel,
    valid_from: localDate,
    valid_to_exclusive: localDate.optional(),
    terms: z.discriminatedUnion("mode", [
      z
        .object({
          mode: z.literal("by_weight"),
          price_cny: cnyAmount,
          per_grams: positiveDecimal,
          staple_fee_cny: cnyAmount.or(z.literal("0.00")),
        })
        .strict(),
      z
        .object({
          mode: z.literal("per_portion"),
          price_cny: cnyAmount,
          staple_fee_cny: cnyAmount.or(z.literal("0.00")),
        })
        .strict(),
    ]),
    evidence_note: z.string().trim().min(1).max(500),
  })
  .strict()
  .refine((v) => !v.valid_to_exclusive || v.valid_from < v.valid_to_exclusive, {
    message: "Invalid price validity interval",
  });
export const dietFoodGroups = ["vegetables", "fruit", "dairy", "soy", "whole_grains"] as const;
export const merchantDishProfileSchema = z
  .object({
    aliases: z.array(menuLabel).max(16).default([]),
    cooking: menuLabel.optional(),
    groups: z.array(z.enum(dietFoodGroups)).max(dietFoodGroups.length).optional(),
    staple: z.boolean().optional(),
    portion: z
      .object({
        quantity: positiveDecimal,
        unit: z.string().trim().min(1).max(32),
        grams: positiveDecimal.optional(),
        estimated: z.boolean().default(false),
        basis: z.string().trim().min(1).max(500),
        nutrients: z
          .object({
            energy_kcal: canonicalDecimal.optional(),
            protein_g: canonicalDecimal.optional(),
            fat_g: canonicalDecimal.optional(),
            carb_g: canonicalDecimal.optional(),
            fiber_g: canonicalDecimal.optional(),
            sodium_mg: canonicalDecimal.optional(),
            calcium_mg: canonicalDecimal.optional(),
            iron_mg: canonicalDecimal.optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((profile, context) => {
    if (new Set(profile.aliases.map((label) => label.toLowerCase())).size !== profile.aliases.length)
      context.addIssue({ code: "custom", path: ["aliases"], message: "Aliases must be distinct" });
    if (profile.groups && new Set(profile.groups).size !== profile.groups.length)
      context.addIssue({ code: "custom", path: ["groups"], message: "Groups must be distinct" });
  });
export const merchantDishProfileSnapshotSchema = merchantDishProfileSchema.safeExtend({
  stall: menuLabel.nullable(),
});
export const rememberMerchantDishSchema = z
  .object({
    merchant: menuLabel.optional(),
    dish: menuLabel,
    stall: menuLabel
      .nullable()
      .optional()
      .describe("Set null to clear the stall; omit to keep the current stall."),
    food_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    profile: merchantDishProfileSchema.optional(),
    stall_price: stallPriceSchema.optional(),
    evidence: z.discriminatedUnion("kind", [
      z
        .object({
          kind: z.literal("meal_intake"),
          meal_id: stableId,
          intake_id: stableId,
          note: z.string().trim().min(1).max(500).optional(),
        })
        .strict(),
      z
        .object({
          kind: z.literal("menu_photo"),
          library_item_id: stableId,
          note: z.string().trim().min(1).max(500).optional(),
        })
        .strict(),
      z.object({ kind: z.literal("note"), note: z.string().trim().min(1).max(500) }).strict(),
    ]),
  })
  .strict()
  .refine(
    (value) => !!value.food_id === !!value.expected_revision,
    "A food revision is required for a targeted update",
  );
export const merchantMenuInputSchema = z
  .object({
    food_id: stableId.optional(),
    on: localDate.optional(),
    merchant: menuLabel.optional(),
    query: z.string().trim().min(1).max(160).optional(),
    with_profiles: z.enum(["1"]).optional(),
    browse: z.enum(["1"]).optional(),
    stats: z.enum(["1"]).optional(),
    stats_offset: z.coerce.number().int().min(0).max(2147483647).optional(),
    time_zone: ianaTimeZone.optional(),
    after: stableId.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(40),
  })
  .strict();
const diningDirectorySchema = z.object({
  from: localDate,
  to: localDate,
  default_merchant: z.string().nullable(),
  merchants: z.array(
    z.object({
      name: z.string(),
      menu_items: z.number().int().nonnegative(),
      meals: z.number().int().nonnegative(),
    }),
  ),
  dishes: z.array(
    z.object({
      name: z.string(),
      merchant: z.string().nullable(),
      food_id: stableId.nullable(),
      meals: z.number().int().positive(),
      meal_id: stableId,
    }),
  ),
  takeout: z.array(
    z.object({
      id: stableId,
      record_id: stableId.nullable(),
      source_id: stableId.nullable(),
      merchant: z.string(),
      date: localDate,
      items: z.array(z.string()),
      linked_meal: z.boolean(),
    }),
  ),
});
const dishStatisticsSchema = z.object({
  from: localDate,
  to: localDate,
  merchant: z.string().nullable(),
  meals: z.number().int().nonnegative(),
  dishes: z.number().int().nonnegative(),
  items: z.array(
    z.object({
      name: z.string(),
      merchant: z.string().nullable(),
      stall: z.string().nullable(),
      food_id: stableId.nullable(),
      meals: z.number().int().positive(),
      last_eaten_on: localDate,
      meal_id: stableId,
    }),
  ),
  next_offset: z.number().int().nonnegative().nullable(),
});
export const merchantMenuResultSchema = z.object({
  statistics: dishStatisticsSchema.optional(),
  directory: diningDirectorySchema.optional(),
  stall_prices: z.array(stallPriceSchema).optional(),
  merchant: z.string(),
  items: z.array(
    z.object({
      id: stableId,
      dish: z.string(),
      name: z.string(),
      revision: z.number().int(),
      serving_amount: z.string().nullable(),
      serving_unit: z.string().nullable(),
      nutrients: z.record(z.string(), z.unknown()),
      provenance: z.string().nullable(),
      profile: merchantDishProfileSnapshotSchema.nullable().optional(),
      evidence: z.array(
        z.object({
          kind: z.enum(["note", "meal_intake", "menu_photo"]),
          meal_id: stableId.nullable(),
          intake_id: stableId.nullable(),
          library_item_id: stableId.nullable(),
          note: z.string().nullable(),
        }),
      ),
    }),
  ),
  next: stableId.nullable(),
});

export const saveReturnCaseSchema = z
  .object({
    case_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    purchase_item_id: stableId,
    expected_amount: positiveDecimal,
    currency: currencyCode,
    returned_on: localDate.optional(),
    note: z.string().trim().max(2000).optional(),
    allocations: z
      .array(z.object({ refund_entry_id: stableId, amount: positiveDecimal }).strict())
      .max(100)
      .default([]),
    allocation_changes: z
      .array(z.object({ refund_entry_id: stableId, amount: canonicalDecimal }).strict())
      .max(100)
      .optional(),
  })
  .strict()
  .refine(
    (v) =>
      Boolean(v.case_id) === Boolean(v.expected_revision) &&
      new Set(v.allocations.map((a) => a.refund_entry_id)).size === v.allocations.length,
    "编辑需带修订；退款不能重复",
  )
  .refine(
    (v) =>
      v.allocation_changes === undefined ||
      (!!v.case_id &&
        !v.allocations.length &&
        new Set(v.allocation_changes.map((a) => a.refund_entry_id)).size === v.allocation_changes.length),
    "仅编辑支持按笔调整分摊，不能同时全量替换或重复指定退款",
  );
export const returnCasesInputSchema = z
  .object({
    case_id: stableId.optional(),
    purchase_item_id: stableId.optional(),
    history_before_revision: z.coerce.number().int().positive().optional(),
    offset: z.coerce.number().int().nonnegative().default(0),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .strict()
  .refine((v) => v.history_before_revision === undefined || !!v.case_id, "售后修订历史需指明事项编号");
const returnAllocationSchema = z
  .object({ refund_entry_id: stableId, amount: z.string(), allocated: z.string(), available: z.string() })
  .strict();
export const returnCasesResultSchema = z
  .object({
    items: z.array(
      z
        .object({
          id: stableId,
          purchase_item_id: stableId,
          record_id: stableId,
          name: z.string(),
          revision: z.number(),
          currency: currencyCode,
          expected_amount: z.string(),
          received: z.string(),
          remaining: z.string(),
          returned_on: localDate.nullable(),
          note: z.string().nullable(),
          refunds: z.array(returnAllocationSchema),
          inactive_allocations: z
            .array(z.object({ refund_entry_id: stableId, allocated: z.string() }).strict())
            .optional(),
        })
        .strict(),
    ),
    next_offset: z.number().nullable(),
    history: z
      .array(z.object({ revision: z.number().int().positive(), recorded_at: instant }).strict())
      .optional(),
    next_history_before_revision: z.number().int().positive().nullable().optional(),
  })
  .strict();
export const consumptionSourcesInputSchema = z.object({ record_id: stableId }).strict();
export const consumptionSourcesResultSchema = z
  .object({
    record_id: stableId,
    state: z.string(),
    items: z.array(
      z
        .object({
          relation: z.enum(["linked", "suspected_duplicate", "order_conflict"]),
          kind: z.enum(["source", "mail", "import_candidate", "android_order"]),
          id: stableId,
          external_id: z.string().nullable(),
          batch_id: stableId.nullable(),
          source_name: z.string().nullable(),
          capture_ids: z.array(stableId),
        })
        .strict(),
    ),
  })
  .strict();
const revisionEdit = { id: stableId.optional(), expected_revision: z.number().int().positive().optional() };
const matchesRevision = (v: { id?: string | undefined; expected_revision?: number | undefined }) =>
  Boolean(v.id) === Boolean(v.expected_revision);
const featureLabel = z.string().trim().min(1).max(200);
const featurePage = {
  offset: z.coerce.number().int().nonnegative().default(0),
  limit: z.coerce.number().int().min(1).max(100).default(40),
};
export const railTicketInputSchema = z.object({ library_item_id: stableId, trip_id: stableId }).strict();
export const railTicketResultSchema = z
  .object({
    library_item_id: stableId,
    library_revision: z.number(),
    quote: z.string(),
    date: localDate.nullable(),
    starts_at: instant.nullable(),
    service_number: z.string().nullable(),
    origin: z.string().nullable(),
    destination: z.string().nullable(),
    confirmation_code: z.string().nullable(),
    printed_fare: z.string().nullable(),
    matched: z.array(z.object({ id: stableId, revision: z.number(), title: z.string() })),
  })
  .strict();
export const saveContainerSchema = z
  .object({ ...revisionEdit, label: featureLabel, parent_id: stableId.nullable().default(null) })
  .strict()
  .refine(matchesRevision);
export const placeItemSchema = z
  .object({
    item_id: stableId,
    expected_revision: z.number().int().positive(),
    container_id: stableId.nullable(),
  })
  .strict();
export const containerQuerySchema = z
  .object({
    id: stableId.optional(),
    container_id: stableId.optional(),
    query: featureLabel.optional(),
    ...featurePage,
  })
  .strict();
const storedPath = z.array(z.string());
export const containerQueryResultSchema = z
  .object({
    containers: z.array(
      z.object({
        id: stableId,
        label: z.string(),
        parent_id: stableId.nullable(),
        revision: z.number(),
        path: storedPath,
      }),
    ),
    items: z.array(
      z.object({
        id: stableId,
        name: z.string(),
        container_id: stableId.nullable(),
        path: storedPath,
        revision: z.number(),
      }),
    ),
    more_containers: z.boolean(),
    more_items: z.boolean(),
  })
  .strict();
export const labResultInputSchema = z
  .object({
    ...revisionEdit,
    report_id: stableId,
    report_revision: z.number().int().positive(),
    page: z.number().int().min(1),
    tested_on: localDate,
    raw_name: featureLabel,
    value: featureLabel,
    unit: featureLabel.optional(),
    reference: featureLabel.optional(),
  })
  .strict()
  .refine(matchesRevision);
export const labCompareInputSchema = z
  .object({
    id: stableId.optional(),
    raw_name: z.string().trim().min(1).max(200).optional(),
    unit: z.string().max(80).optional(),
    report_id: stableId.optional(),
    left_id: stableId.optional(),
    right_id: stableId.optional(),
    ...featurePage,
  })
  .strict()
  .refine((v) => Boolean(v.left_id) === Boolean(v.right_id) && (!v.left_id || v.left_id !== v.right_id));
export const labCompareResultSchema = z
  .object({
    items: z.array(
      z.object({
        id: stableId,
        revision: z.number(),
        report_id: stableId,
        report_revision: z.number(),
        report_title: z.string(),
        page: z.number(),
        tested_on: localDate,
        raw_name: z.string(),
        value: z.string(),
        unit: z.string().nullable(),
        reference: z.string().nullable(),
      }),
    ),
    next_offset: z.number().nullable(),
  })
  .strict();
const episodePoint = z
  .object({
    at: instant,
    severity: z.number().int().min(0).max(10).optional(),
    note: featureLabel.optional(),
  })
  .strict()
  .refine((v) => v.severity !== undefined || !!v.note);
export const saveEpisodeSchema = z
  .object({
    ...revisionEdit,
    title: featureLabel,
    started_on: localDate,
    time_zone: ianaTimeZone,
    started_at: instant.optional(),
    ended_on: localDate.optional(),
    ended_at: instant.optional(),
    points: z.array(episodePoint).max(100).default([]),
    note: z.string().trim().max(4000).optional(),
  })
  .strict()
  .refine(matchesRevision)
  .refine(
    (v) =>
      factDateMatches({ occurred_on: v.started_on, occurred_at: v.started_at, time_zone: v.time_zone }) &&
      (!v.ended_at ||
        (!!v.ended_on &&
          factDateMatches({ occurred_on: v.ended_on, occurred_at: v.ended_at, time_zone: v.time_zone }))) &&
      (!v.ended_on || v.ended_on >= v.started_on) &&
      (!v.started_at || !v.ended_at || Date.parse(v.ended_at) >= Date.parse(v.started_at)) &&
      v.points.every((p) => {
        const day = new Intl.DateTimeFormat("sv-SE", { timeZone: v.time_zone }).format(new Date(p.at));
        return (
          day >= v.started_on &&
          (!v.ended_on || day <= v.ended_on) &&
          (!v.started_at || Date.parse(p.at) >= Date.parse(v.started_at)) &&
          (!v.ended_at || Date.parse(p.at) <= Date.parse(v.ended_at))
        );
      }),
    "发作时间及进展须位于所填本地日期与区间内",
  );
export const episodesInputSchema = z
  .object({ from: localDate.optional(), to: localDate.optional(), id: stableId.optional(), ...featurePage })
  .strict();
export const episodesResultSchema = z
  .object({
    items: z.array(
      z.object({
        id: stableId,
        revision: z.number(),
        title: z.string(),
        started_on: localDate,
        time_zone: ianaTimeZone,
        started_at: instant.nullable(),
        ended_on: localDate.nullable(),
        ended_at: instant.nullable(),
        points: z.array(episodePoint),
        note: z.string().nullable(),
        duration_minutes: z.number().nullable(),
      }),
    ),
    next_offset: z.number().nullable(),
  })
  .strict();
export const saveClipSchema = z
  .object({
    ...revisionEdit,
    segment_id: stableId,
    title: featureLabel,
    start_ms: z.number().int().min(0),
    end_ms: z.number().int().positive(),
    selected: z.boolean().default(true),
  })
  .strict()
  .refine(matchesRevision)
  .refine((v) => v.end_ms > v.start_ms);
export const clipsInputSchema = z
  .object({
    id: stableId.optional(),
    from: localDate.optional(),
    to: localDate.optional(),
    time_zone: ianaTimeZone.optional(),
    selected: z.enum(["all", "selected"]).default("selected"),
    ...featurePage,
  })
  .strict()
  .refine(
    (v) => (v.id ? !v.from && !v.to : Boolean(v.time_zone && v.from && v.to && v.to >= v.from)),
    "需要片段编号，或完整的日期范围及时区",
  );
export const clipsResultSchema = z
  .object({
    items: z.array(
      z.object({
        id: stableId,
        revision: z.number(),
        segment_id: stableId,
        title: z.string(),
        local_day: localDate,
        start_ms: z.number(),
        end_ms: z.number(),
        selected: z.boolean(),
        quote: z.string().nullable(),
        asset_version_id: stableId.nullable(),
      }),
    ),
    next_offset: z.number().nullable(),
  })
  .strict();
export const saveOfflineIntervalSchema = z
  .object({
    ...revisionEdit,
    title: featureLabel,
    started_at: instant,
    ended_at: instant,
    time_zone: ianaTimeZone,
  })
  .strict()
  .refine(matchesRevision)
  .refine((v) => {
    const ms = Date.parse(v.ended_at) - Date.parse(v.started_at);
    return ms > 0 && ms <= 86400000;
  });
export const offlineDayInputSchema = z
  .object({ date: localDate, time_zone: ianaTimeZone, ...featurePage })
  .strict();
export const offlineDayResultSchema = z
  .object({
    active_minutes: z.number(),
    coverage: z.literal("unknown_outside_observations"),
    items: z.array(
      z.object({
        id: stableId,
        revision: z.number(),
        title: z.string(),
        kind: z.string(),
        editable: z.boolean(),
        started_at: instant,
        ended_at: instant,
      }),
    ),
    next_offset: z.number().nullable(),
  })
  .strict();
export const reconciliationInputSchema = z
  .object({
    from: localDate,
    to: localDate,
    currency: currencyCode.default("CNY"),
    offset: z.coerce.number().int().nonnegative().default(0),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .strict()
  .refine((v) => v.to >= v.from && Date.parse(v.to) - Date.parse(v.from) < 93 * 86400000);
const reconciliationEntry = z.object({
  record_id: stableId,
  occurred_at: instant.nullable(),
  payment_method: z.string().nullable(),
  counterparty: z.string().nullable(),
  import_ids: z.array(z.string()),
  order_ids: z.array(z.string()),
});
export const reconciliationResultSchema = z
  .object({
    from: localDate,
    to: localDate,
    currency: currencyCode,
    confirmed_expenses: z.number(),
    gross_amount: z.string(),
    candidate_groups: z.number(),
    items: z.array(
      z.object({
        occurred_on: localDate,
        amount: z.string(),
        records: z.array(reconciliationEntry),
        basis: z.enum(["same_day_amount", "same_time_amount"]),
      }),
    ),
    next_offset: z.number().nullable(),
  })
  .strict();
const evidenceField = z.enum(["paid", "discount", "delivery"]);
export type EvidenceField = z.infer<typeof evidenceField>;
const pixel = z.number().int().nonnegative().max(100000);
const evidenceRegion = z
  .object({
    space: z.literal("original_pixels"),
    x: pixel,
    y: pixel,
    width: pixel.positive(),
    height: pixel.positive(),
    image_width: pixel.positive(),
    image_height: pixel.positive(),
  })
  .strict()
  .refine((r) => r.x + r.width <= r.image_width && r.y + r.height <= r.image_height, "选区必须在原图内");
export const saveAmountEvidenceSchema = z
  .object({
    record_id: stableId,
    field: evidenceField,
    amount: storedAmount,
    source_id: stableId,
    asset_version_id: stableId.optional(),
    page: z.number().int().min(1).max(10000).optional(),
    region: evidenceRegion.optional(),
    quote: z.string().trim().min(1).max(500).optional(),
    expected_revision: z.number().int().positive().optional(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.asset_version_id) || (!v.page && !v.region && !!v.quote),
    "文字原件应提供原文；页码与选区需要原件版本",
  );
export const amountEvidenceInputSchema = z.object({ record_id: stableId, id: stableId.optional() }).strict();
export const amountEvidenceResultSchema = z.object({
  record_id: stableId.optional(),
  items: z.array(
    z.object({
      field: evidenceField,
      amount: storedAmount,
      source_id: stableId,
      asset_version_id: stableId.nullable(),
      page: z.number().int().positive().nullable(),
      region: evidenceRegion.nullable(),
      quote: z.string().nullable(),
      id: stableId.nullable(),
      revision: z.number().int().nullable(),
    }),
  ),
  sources: z.array(z.object({ id: stableId, kind: z.string(), asset_version_id: stableId.nullable() })),
});
export type AmountEvidence = z.infer<typeof amountEvidenceResultSchema>;
const optionalRevision = z.number().int().positive().optional();
const intervalSource = z.enum(["service_card_use", "owned_item_event"]);
export const intervalEventSchema = z
  .object({
    event_id: stableId.optional(),
    expected_revision: optionalRevision,
    name: z.string().trim().min(1).max(160),
    archived: z.boolean().default(false),
    remind_after_days: z.number().int().min(1).max(3650).nullable().optional(),
  })
  .strict()
  .refine((v) => Boolean(v.event_id) === Boolean(v.expected_revision), "更正事项需要当前修订");
export const intervalOccurrenceSchema = z
  .object({
    expected_due_on: localDate.optional().describe("从提醒打卡时传入所见到期日，防止同一期重复打卡。"),
    event_id: stableId,
    occurrence_id: stableId.optional(),
    expected_revision: optionalRevision,
    occurred_on: localDate.optional(),
    occurred_at: instant.optional(),
    time_zone: ianaTimeZone,
    source_kind: intervalSource.optional(),
    source_id: stableId.optional(),
    voided: z.boolean().default(false),
    note: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.occurrence_id) === Boolean(v.expected_revision) && (!v.voided || !!v.occurrence_id),
    "更正或撤销需要发生记录和修订",
  )
  .refine(
    (v) => !v.expected_due_on || (!v.occurrence_id && !!v.occurred_on && v.occurred_on >= v.expected_due_on),
    "提醒打卡需要到期后的手工日期",
  )
  .refine(
    (v) =>
      Boolean(v.source_kind) === Boolean(v.source_id) && Boolean(v.source_kind) !== Boolean(v.occurred_on),
    "请选择手工日期或既有来源",
  )
  .refine(
    (v) =>
      !v.occurred_at ||
      new Intl.DateTimeFormat("en-CA", {
        timeZone: v.time_zone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(v.occurred_at)) === v.occurred_on,
    "时刻与当地日期不一致",
  );
export const intervalQuerySchema = z
  .object({
    owned_item_id: stableId
      .optional()
      .describe("仅查询当前关联此物品的事项，按最近一次可读、有效的明确来源判断。"),
    as_of: localDate,
    reminders_only: z.literal("1").optional(),
    event_id: stableId.optional(),
    after_id: stableId.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    history_limit: z.coerce.number().int().min(1).max(100).default(5),
    offset: z.coerce.number().int().min(0).max(1000000).default(0),
  })
  .strict();
export type IntervalQuery = z.infer<typeof intervalQuerySchema>;
export const intervalResultSchema = z.object({
  events: z.array(
    z.object({
      id: stableId,
      name: z.string(),
      archived: z.boolean(),
      revision: z.number().int(),
      more_history: z.boolean(),
      cadence_summary: z
        .object({
          count: z.number().int().positive(),
          days: z.number().int().positive(),
          median: z.number().int().positive().nullable(),
          shortest: z.number().int().positive().nullable(),
          longest: z.number().int().positive().nullable(),
        })
        .strict()
        .optional(),
      reminder_paused: z.boolean().optional(),
      remind_after_days: z.number().int().min(1).max(3650).nullable().optional(),
      next_due_on: localDate.nullable().optional(),
      history: z.array(
        z.object({
          id: stableId,
          note: z.string().nullable(),
          source_kind: intervalSource.nullable(),
          source_id: stableId.nullable(),
          revision: z.number().int(),
          occurred_on: localDate,
          occurred_at: instant.nullable(),
          time_zone: ianaTimeZone,
          interval_days: z.number().int().nullable(),
          days_ago: z.number().int(),
        }),
      ),
    }),
  ),
  next: stableId.nullable(),
});
export type IntervalEvent = z.infer<typeof intervalResultSchema>["events"][number];

const dishText = z.string().trim().min(1).max(200);
const dishChoice = z.enum(["repeat", "avoid", "try", "cleared"]);
export const saveDishPreferenceSchema = z
  .object({
    shop_source: dishText,
    shop_name: dishText,
    dish_name: dishText,
    preference: dishChoice,
    purchase_item_id: stableId.optional(),
    note: z.string().trim().max(1000).optional(),
    expected_revision: z.number().int().positive().optional(),
  })
  .strict()
  .refine((v) => v.preference !== "cleared" || v.expected_revision !== undefined, "清除偏好需要当前修订");
export const dishPreferencesInputSchema = z
  .object({
    id: stableId.optional(),
    shop_source: dishText.optional(),
    shop_name: dishText.optional(),
    before_at: instant.optional(),
    before_id: stableId.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(40),
  })
  .strict()
  .refine((v) => Boolean(v.before_at) === Boolean(v.before_id), "分页位置不完整");
export type DishPreferenceQuery = z.infer<typeof dishPreferencesInputSchema>;
export const dishPreferencesResultSchema = z
  .object({
    items: z.array(
      z
        .object({
          id: stableId,
          shop_source: dishText,
          shop_name: dishText,
          dish_name: dishText,
          preference: dishChoice.exclude(["cleared"]),
          note: z.string().nullable(),
          revision: z.number().int().positive(),
          purchase_item_id: stableId.nullable(),
          updated_at: instant,
        })
        .strict(),
    ),
    next: z.object({ before_at: instant, before_id: stableId }).nullable(),
  })
  .strict();
export type DishPreference = z.infer<typeof dishPreferencesResultSchema>["items"][number];

export const destinationCardSchema = z
  .object({
    trip_id: stableId,
    on: localDate,
    reservation_id: stableId.optional(),
    place_id: stableId.optional(),
    local_name: z.string().trim().min(1).max(200).optional(),
    address: z.string().trim().min(1).max(600).optional(),
    entrance: z.string().trim().min(1).max(400).optional(),
    expected_revision: z.number().int().positive().optional(),
  })
  .strict()
  .refine((v) => !!v.reservation_id || !!v.place_id, "请选择住宿或地点");
export const destinationQuerySchema = z.object({ trip_id: stableId, on: localDate.optional() }).strict();
export type DestinationQuery = z.infer<typeof destinationQuerySchema>;
export const destinationsResultSchema = z.object({
  as_of: instant,
  items: z.array(
    z.object({
      on_date: localDate,
      revision: z.number().int().nullable(),
      reservation_id: stableId.nullable(),
      hotel_id: stableId.nullable(),
      place_id: stableId.nullable(),
      name: z.string().nullable(),
      local_name: z.string().nullable(),
      address: z.string().nullable(),
      entrance: z.string().nullable(),
    }),
  ),
});
export type Destinations = z.infer<typeof destinationsResultSchema>;

const connectionModeSchema = z.enum(["walk", "metro", "bus", "rail", "taxi", "car", "other"]);
export const saveTripConnectionSchema = z
  .object({
    trip_id: stableId,
    day_plan_id: stableId,
    plan_revision: z.number().int().positive(),
    from_stop_id: stableId,
    to_stop_id: stableId.optional(),
    reservation_id: stableId.optional(),
    departure_at: instant,
    mode: connectionModeSchema,
    travel_minutes: z.number().int().min(0).max(10080).nullable(),
    buffer_minutes: z.number().int().min(0).max(10080),
    expected_revision: z.number().int().positive().optional(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.to_stop_id) !== Boolean(v.reservation_id) && v.from_stop_id !== v.to_stop_id,
    "请选择一个不同的目的地",
  );
export const tripConnectionsInputSchema = z.object({ trip_id: stableId }).strict();
export const tripConnectionsResultSchema = z
  .object({
    items: z.array(
      z
        .object({
          id: stableId,
          day_plan_id: stableId,
          plan_date: localDate,
          from_stop_id: stableId,
          to_stop_id: stableId.nullable(),
          reservation_id: stableId.nullable(),
          from_title: z.string().nullable(),
          to_title: z.string().nullable(),
          departure_at: instant,
          target_at: instant.nullable(),
          mode: connectionModeSchema,
          travel_minutes: z.number().int().nullable(),
          buffer_minutes: z.number().int(),
          revision: z.number().int().positive(),
          status: z.enum(["ready", "check_stops", "check_booking", "missing_time"]),
          margin_minutes: z.number().int().nullable(),
        })
        .strict(),
    ),
    as_of: instant,
  })
  .strict();
export type TripConnection = z.infer<typeof tripConnectionsResultSchema>["items"][number];
export const setTripDayPlanInputSchema = z
  .object({
    trip_id: stableId,
    plan_date: localDate,
    expected_revision: z.number().int().positive().optional(),
    items: z.array(tripPlanItemSchema).max(100),
  })
  .strict();
export const setTripChecklistInputSchema = z
  .object({
    trip_id: stableId,
    expected_revision: z.number().int().positive().optional(),
    items: z
      .array(
        z
          .object({
            id: stableId.optional(),
            title: z.string().trim().min(1).max(200),
            state: z.enum(["needed", "packed", "skipped"]),
            note: z.string().trim().max(1_000).optional(),
          })
          .strict(),
      )
      .max(200),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export const setTripMemberInputSchema = z
  .object({
    trip_id: stableId,
    member_subject_id: stableId,
    role: z.enum(["editor", "viewer"]),
    visibility: z.enum(["shared", "private"]),
  })
  .strict();
export const publishTripPlanInputSchema = z
  .object({
    trip_id: stableId,
    label: z.string().trim().min(1).max(200).optional(),
    note: z.string().trim().min(1).max(2_000).optional(),
  })
  .strict();
export const startTripRunInputSchema = z
  .object({ trip_id: stableId, plan_version_id: stableId.optional() })
  .strict();
export const setTripStopOutcomeInputSchema = z
  .object({
    run_id: stableId,
    stop_id: stableId,
    state: z.enum(["arrived", "skipped"]),
    occurred_at: instant.optional(),
    note: z.string().trim().min(1).max(1_000).optional(),
    expected_revision: z.number().int().positive().optional(),
  })
  .strict();
export const travelMapItemInputSchema = z
  .object({
    place_id: stableId,
    status: z.enum(["candidate", "anchor", "planned", "visited"]),
    note: z.string().trim().min(1).max(1_000).optional(),
  })
  .strict();
export const saveTravelMapInputSchema = z
  .object({
    map_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(2_000).optional(),
    state: z.enum(["active", "archived"]).default("active"),
    items: z.array(travelMapItemInputSchema).max(200),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.map_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({ code: "custom", message: "map_id and expected_revision must be supplied together" });
    if (value.map_id && value.reason === undefined)
      context.addIssue({ code: "custom", path: ["reason"], message: "reason is required for an update" });
    if (new Set(value.items.map((item) => item.place_id)).size !== value.items.length)
      context.addIssue({ code: "custom", path: ["items"], message: "a place can occur only once in a map" });
  });
export const importTravelTrackInputSchema = z
  .object({
    trip_id: stableId,
    name: z.string().trim().min(1).max(200).optional(),
    gpx: z.string().min(1).max(900_000),
  })
  .strict();
export const travelWorkspaceInputSchema = z.object({ trip_id: stableId.optional() }).strict();
export const travelExportInputSchema = z
  .object({ trip_id: stableId, format: z.enum(["bundle", "gpx", "ics"]) })
  .strict();
export const travelExportResultSchema = z
  .object({
    format: z.enum(["bundle", "gpx", "ics"]),
    mime_type: z.string(),
    filename: z.string(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
    content: z.string(),
  })
  .strict();
const coordinateDecimal = z.string().regex(/^-?(?:0|[1-9]\d*)(?:\.\d{1,7})?$/u);
const portablePlaceSchema = z
  .object({
    id: stableId,
    name: z.string().trim().min(1).max(200),
    address: z.string().nullable(),
    latitude: coordinateDecimal.nullable(),
    longitude: coordinateDecimal.nullable(),
    tags: z.array(z.string().trim().min(1).max(64)).max(30),
    favorite: z.boolean(),
    revision: z.number().int().positive(),
    created_at: instant,
  })
  .strict()
  .refine((value) => (value.latitude === null) === (value.longitude === null), {
    message: "portable place coordinates must be supplied together",
  });
const portableMapSchema = z
  .object({
    id: stableId,
    title: z.string().trim().min(1).max(200),
    description: z.string().nullable(),
    state: z.enum(["active", "archived"]),
    revision: z.number().int().positive(),
    updated_at: instant,
    items: z
      .array(
        z
          .object({
            place_id: stableId,
            position: z.number().int().nonnegative(),
            status: z.enum(["candidate", "anchor", "planned", "visited"]),
            note: z.string().nullable(),
          })
          .strict(),
      )
      .max(200),
  })
  .strict();
const portableReservationSchema = z
  .object({
    id: stableId,
    trip_id: stableId,
    reservation_type: z.enum(["flight", "rail", "hotel", "restaurant", "activity", "other"]),
    title: z.string().trim().min(1).max(200),
    starts_at: instant.nullable(),
    ends_at: instant.nullable(),
    state: z.enum(["pending", "waitlisted", "confirmed", "changed", "cancelled", "refunded"]),
    visibility: z.enum(["shared", "private"]),
    origin: z.string().nullable(),
    destination: z.string().nullable(),
    service_number: z.string().nullable(),
    revision: z.number().int().positive(),
    created_at: instant,
    confirmation_code: z.string().nullable().optional(),
    seat: z.string().nullable().optional(),
    fare_entry_id: stableId.nullable().optional(),
    source_id: stableId.nullable().optional(),
  })
  .strict();
const portableSegmentSchema = z
  .object({
    id: stableId,
    trip_id: stableId,
    mode: z.enum(["walk", "bike", "taxi", "car", "bus", "metro", "rail", "flight", "ferry", "other"]),
    origin: z.string(),
    destination: z.string(),
    starts_at: instant.nullable(),
    ends_at: instant.nullable(),
    distance_km: canonicalDecimal.nullable(),
    visibility: z.enum(["shared", "private"]),
    revision: z.number().int().positive(),
    voided_at: instant.nullable(),
    created_at: instant,
    source_id: stableId.nullable().optional(),
    note: z.string().nullable().optional(),
  })
  .strict();
const portableVisitSchema = z
  .object({
    id: stableId,
    trip_id: stableId,
    place_name: z.string(),
    latitude: coordinateDecimal.nullable(),
    longitude: coordinateDecimal.nullable(),
    occurred_on: localDate,
    occurred_at: instant.nullable(),
    time_zone: ianaTimeZone,
    visibility: z.enum(["shared", "private"]),
    revision: z.number().int().positive(),
    created_at: instant,
    source_id: stableId.nullable().optional(),
    note: z.string().nullable().optional(),
  })
  .strict();
export const standaloneVisitResultSchema = portableVisitSchema
  .omit({ source_id: true })
  .extend({ can_edit: z.boolean().optional(), trip_id: z.null(), note: z.string().nullable() })
  .strict();
const workspaceVisitSchema = z
  .object({
    id: stableId,
    can_edit: z.boolean().optional(),
    trip_id: stableId.nullable(),
    place_name: z.string(),
    latitude: coordinateDecimal.nullable(),
    longitude: coordinateDecimal.nullable(),
    occurred_on: localDate,
    occurred_at: instant.nullable(),
    time_zone: ianaTimeZone,
    visibility: z.enum(["shared", "private"]),
    revision: z.number().int().positive(),
  })
  .strict()
  .refine((value) => (value.latitude === null) === (value.longitude === null), {
    message: "workspace visit coordinates must be supplied together",
  });
const portableDayPlanSchema = z
  .object({
    id: stableId,
    trip_id: stableId,
    plan_date: localDate,
    items: z.array(tripPlanItemSchema.extend({ stop_id: stableId })).max(100),
    revision: z.number().int().positive(),
    created_at: instant,
  })
  .strict();
const portablePlanVersionSchema = z
  .object({
    id: stableId,
    trip_id: stableId,
    version: z.number().int().positive(),
    label: z.string().nullable(),
    note: z.string().nullable(),
    snapshot: z.unknown(),
    content_hash: z.string().regex(/^[0-9a-f]{64}$/u),
    created_at: instant,
  })
  .strict();
const portableTrackSchema = z
  .object({
    id: stableId,
    trip_id: stableId,
    name: z.string().trim().min(1).max(200),
    points: z
      .array(
        z
          .object({
            latitude: z.number().min(-90).max(90),
            longitude: z.number().min(-180).max(180),
            segment_start: z.literal(true).optional(),
            elevation_m: z.number().finite().optional(),
            recorded_at: instant.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(10_000),
    original_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
    created_at: instant,
  })
  .strict();
const publishedTripPlanSchema = z
  .object({
    days: z
      .array(
        z
          .object({
            plan_date: localDate,
            items: z.array(tripPlanItemSchema.extend({ stop_id: stableId })).max(100),
          })
          .strict(),
      )
      .max(366),
    stop_count: z.number().int().positive(),
  })
  .strict();
export const travelWorkspaceResultSchema = z
  .object({
    trip_spending: z
      .array(
        z
          .object({ currency: currencyCode, amount: canonicalDecimal, entries: z.number().int().positive() })
          .strict(),
      )
      .optional(),
    places: z.array(portablePlaceSchema).max(200),
    maps: z.array(portableMapSchema).max(100),
    visits: z.array(workspaceVisitSchema).max(1_000),
    trips: z
      .array(
        z
          .object({
            id: stableId,
            title: z.string(),
            starts_on: localDate,
            ends_on: localDate,
            time_zone: ianaTimeZone,
            revision: z.number().int().positive(),
            is_owner: z.boolean(),
            role: z.enum(["owner", "editor", "viewer"]).nullable(),
            visibility: z.enum(["shared", "private"]).nullable(),
            latest_plan_version_id: stableId.nullable(),
          })
          .strict(),
      )
      .max(50),
    selected_trip_id: stableId.nullable(),
    checklist: z
      .object({
        id: stableId,
        trip_id: stableId,
        revision: z.number().int().positive(),
        items: z
          .array(
            z
              .object({
                id: stableId,
                title: z.string(),
                state: z.enum(["needed", "packed", "skipped"]),
                note: z.string().nullable(),
              })
              .strict(),
          )
          .max(200),
      })
      .strict()
      .nullable(),
    active_run: z
      .object({
        id: stableId,
        trip_id: stableId,
        plan_version_id: stableId,
        state: z.literal("active"),
        started_at: instant,
        completed_at: instant.nullable(),
        plan_snapshot: publishedTripPlanSchema,
        plan_version: z.number().int().positive(),
        outcomes: z
          .array(
            z
              .object({
                stop_id: stableId,
                state: z.enum(["arrived", "skipped"]),
                occurred_at: instant.nullable(),
                note: z.string().nullable(),
                revision: z.number().int().positive(),
                updated_at: instant,
              })
              .strict(),
          )
          .max(1_000),
      })
      .strict()
      .nullable(),
    tracks: z
      .array(portableTrackSchema.extend({ distance_m: z.number().int().nonnegative().optional() }))
      .max(100),
    day_plans: z.array(portableDayPlanSchema).max(366),
    segments: z
      .array(
        z
          .object({
            id: stableId,
            trip_id: stableId,
            mode: z.enum(["walk", "bike", "taxi", "car", "bus", "metro", "rail", "flight", "ferry", "other"]),
            origin: z.string(),
            destination: z.string(),
            starts_at: instant.nullable(),
            ends_at: instant.nullable(),
            distance_km: canonicalDecimal.nullable(),
            note: z.string().nullable(),
            visibility: z.enum(["shared", "private"]),
            revision: z.number().int().positive(),
          })
          .strict(),
      )
      .max(1_000),
    as_of: instant,
  })
  .strict();
const tripDetailTripSchema = z
  .object({
    id: stableId,
    title: z.string(),
    starts_on: localDate,
    ends_on: localDate,
    time_zone: ianaTimeZone,
    note: z.string().nullable(),
    revision: z.number().int().positive(),
    created_at: instant,
  })
  .strict();
export const travelTripResultSchema = z
  .object({
    trip: tripDetailTripSchema,
    reservations: z.array(portableReservationSchema.extend({ can_edit: z.boolean().optional() })).max(500),
    segments: z.array(portableSegmentSchema).max(1_000),
    visits: z.array(portableVisitSchema.extend({ can_edit: z.boolean().optional() })).max(1_000),
    day_plans: z.array(portableDayPlanSchema).max(366),
    members: z
      .array(
        z
          .object({
            member_id: stableId,
            role: z.enum(["owner", "editor", "viewer"]),
            visibility: z.enum(["shared", "private"]),
            created_at: instant,
          })
          .strict(),
      )
      .max(100),
    plan_versions: z
      .array(
        z
          .object({
            id: stableId,
            trip_id: stableId,
            version: z.number().int().positive(),
            label: z.string().nullable(),
            note: z.string().nullable(),
            snapshot: publishedTripPlanSchema,
            content_hash: z.string().regex(/^[0-9a-f]{64}$/u),
            created_at: instant,
          })
          .strict(),
      )
      .max(100),
    my_runs: z
      .array(
        z
          .object({
            id: stableId,
            trip_id: stableId,
            plan_version_id: stableId,
            state: z.enum(["active", "completed", "abandoned"]),
            started_at: instant,
            completed_at: instant.nullable(),
            outcomes: z
              .array(
                z
                  .object({
                    stop_id: stableId,
                    state: z.enum(["arrived", "skipped"]),
                    occurred_at: instant.nullable(),
                    note: z.string().nullable(),
                    revision: z.number().int().positive(),
                    updated_at: instant,
                  })
                  .strict(),
              )
              .max(1_000),
          })
          .strict(),
      )
      .max(100),
    revisions: z
      .array(
        z
          .object({
            trip_id: stableId,
            revision: z.number().int().positive(),
            snapshot: tripDetailTripSchema,
            reason: z.string(),
            created_at: instant,
          })
          .strict(),
      )
      .max(1_000),
    as_of: instant,
  })
  .strict();
export const travelBundleSchema = z
  .object({
    format: z.literal("shadow-life.travel-bundle.v1"),
    exported_trip: z
      .object({
        trip: z
          .object({
            id: stableId,
            title: z.string().trim().min(1).max(200),
            starts_on: localDate,
            ends_on: localDate,
            time_zone: ianaTimeZone,
            note: z.string().nullable().optional(),
            revision: z.number().int().positive(),
          })
          .strict(),
        places: z.array(portablePlaceSchema).max(200).default([]),
        maps: z.array(portableMapSchema).max(100).default([]),
        reservations: z.array(portableReservationSchema).max(500),
        segments: z.array(portableSegmentSchema).max(1_000),
        visits: z.array(portableVisitSchema).max(1_000),
        day_plans: z.array(portableDayPlanSchema).max(366),
        plan_versions: z.array(portablePlanVersionSchema).max(100),
        tracks: z.array(portableTrackSchema).max(100),
      })
      .strict(),
  })
  .strict();
export const previewTravelPortableInputSchema = z
  .object({ format: z.enum(["gpx", "bundle"]), content: z.string().min(1).max(900_000) })
  .strict();
export const previewTravelPortableResultSchema = z.discriminatedUnion("format", [
  z
    .object({
      format: z.literal("gpx"),
      sha256: z.string().regex(/^[0-9a-f]{64}$/u),
      name: z.string().nullable(),
      points: z.number().int().positive(),
      bounds: z.object({ south: z.number(), west: z.number(), north: z.number(), east: z.number() }).strict(),
    })
    .strict(),
  z
    .object({
      format: z.literal("bundle"),
      sha256: z.string().regex(/^[0-9a-f]{64}$/u),
      trip: z
        .object({
          id: stableId,
          title: z.string(),
          starts_on: localDate,
          ends_on: localDate,
          time_zone: ianaTimeZone,
        })
        .strict(),
      counts: z
        .object({
          places: z.number().int().nonnegative(),
          maps: z.number().int().nonnegative(),
          reservations: z.number().int().nonnegative(),
          segments: z.number().int().nonnegative(),
          visits: z.number().int().nonnegative(),
          day_plans: z.number().int().nonnegative(),
          plan_versions: z.number().int().nonnegative(),
          tracks: z.number().int().nonnegative(),
        })
        .strict(),
    })
    .strict(),
]);
export const restoreTravelBundleInputSchema = z
  .object({ bundle: z.string().min(1).max(900_000), title: z.string().trim().min(1).max(200).optional() })
  .strict();

export const captureLibraryItemInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    item_type: z.enum(["note", "receipt", "document", "image", "link"]),
    text: z.string().min(1).max(100_000).optional(),
    url: z
      .url()
      .regex(/^https?:\/\//u)
      .max(2_000)
      .optional(),
    tags: z.array(z.string().trim().min(1).max(64)).max(30).default([]),
    source: sourceInputSchema.optional(),
  })
  .strict()
  .refine((item) => item.text !== undefined || item.url !== undefined || item.source !== undefined, {
    message: "library item needs text, url, or source",
  });
export const reviseLibraryItemInputSchema = z
  .object({
    item_id: stableId,
    expected_revision: z.number().int().positive(),
    title: z.string().trim().min(1).max(300),
    text: z.string().min(1).max(100_000).optional(),
    url: z
      .url()
      .regex(/^https?:\/\//u)
      .max(2_000)
      .optional(),
    tags: z.array(z.string().trim().min(1).max(64)).max(30).default([]),
    document_date: localDate.nullable().optional(),
    category: z.string().trim().min(1).max(80).nullable().optional(),
    source_processing_job_id: stableId.optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict()
  .refine((value) => value.text !== undefined || value.url !== undefined, {
    message: "revision needs text or url",
  });
export const annotateLibraryItemInputSchema = z
  .object({ item_id: stableId, anchor: z.json(), note: z.string().trim().min(1).max(10_000) })
  .strict();
export const registerLibraryDerivationInputSchema = z
  .object({
    item_id: stableId,
    source_asset_version_id: stableId,
    derived_asset_version_id: stableId,
    kind: z.string().trim().min(1).max(100),
    processor_version: z.string().trim().min(1).max(100),
  })
  .strict();
export const queueLibraryProcessingInputSchema = z
  .object({
    item_id: stableId,
    source_asset_version_id: stableId,
    kind: z.enum(["text_extract", "ocr", "transcript", "vision"]),
    requested_processor: z.string().trim().min(1).max(100),
  })
  .strict();
export const retryLibraryProcessingInputSchema = z.object({ job_id: stableId }).strict();
export const claimLibraryProcessingInputSchema = z
  .object({ job_id: stableId, expected_attempt: z.number().int().min(0) })
  .strict();
export const renewLibraryProcessingInputSchema = z
  .object({ job_id: stableId, attempt: z.number().int().positive() })
  .strict();
export const failLibraryProcessingInputSchema = z
  .object({
    job_id: stableId,
    attempt: z.number().int().positive(),
    error: z.string().trim().min(1).max(2_000),
  })
  .strict();
export const libraryVisionCandidateSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    document_date: localDate.nullable(),
    category: z.string().trim().min(1).max(80).nullable(),
    summary: z.string().trim().min(1).max(5_000),
    content: z.string().trim().min(1).max(30_000),
    locators: z
      .array(
        z
          .object({ page: z.number().int().min(1).max(8), quote: z.string().trim().max(300).nullable() })
          .strict(),
      )
      .max(50),
  })
  .strict();
export const completeLibraryProcessingInputSchema = z
  .object({
    job_id: stableId,
    attempt: z.number().int().positive(),
    derived_asset_version_id: stableId,
    processor_version: z.string().trim().min(1).max(100),
    snippets: z
      .array(z.object({ text: z.string().trim().min(1).max(20_000), locator: z.json() }).strict())
      .min(1)
      .max(500),
    suggestion: libraryVisionCandidateSchema.optional(),
    extracted_text: z.string().trim().min(1).max(100_000).optional(),
  })
  .strict();
export const libraryProcessingQueueInputSchema = z
  .object({
    kind: z.enum(["text_extract", "ocr", "transcript", "vision"]).optional(),
    limit: z.number().int().min(1).max(100).default(20),
  })
  .strict();
export const libraryProcessingQueueResultSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            id: stableId,
            item_id: stableId,
            source_asset_version_id: stableId,
            kind: z.enum(["text_extract", "ocr", "transcript", "vision"]),
            requested_processor: z.string().nullable(),
            state: z.enum(["queued", "running"]),
            attempts: z.number().int().nonnegative(),
            lease_expires_at: instant.nullable(),
            created_at: instant,
            title: z.string(),
            media_type: z.string(),
            sha256: z.string().regex(/^[0-9a-f]{64}$/u),
            byte_size: z.string().regex(/^\d+$/u),
          })
          .strict(),
      )
      .max(100),
    as_of: instant,
  })
  .strict();
export const libraryItemResultSchema = z
  .object({
    order_screenshot: orderScreenshotProgressSchema.optional(),
    payment_observation: z
      .object({
        consumption_record_id: stableId.nullable().optional(),
        source_id: stableId,
        asset_version_id: stableId,
        item_revision: z.number().int(),
        processing_job_id: stableId.nullable(),
        captured_at: instant.nullable(),
        time_zone: z.string().nullable(),
        merchant: z.string().nullable(),
        product: z.string().nullable(),
        paid_amount: z.string().nullable(),
        payment_time: z.string().nullable(),
        transaction_id: z.string().nullable(),
        issues: z.array(z.string()),
        order_id: z.string().nullable().optional(),
        order_time: z.string().nullable().optional(),
        price_check: z
          .object({
            total_amount: z.string().nullable(),
            discount_amount: z.string().nullable(),
            discount_components: z.array(z.object({ label: z.string(), amount: z.string() }).strict()),
            calculated_paid_amount: z.string().nullable(),
            totals_match: z.boolean().nullable(),
            discounts_match: z.boolean().nullable(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
    item: z
      .object({
        id: stableId,
        title: z.string(),
        item_type: z.string(),
        current_revision: z.number().int().positive(),
        source_id: stableId.nullable(),
        state: z.enum(["active", "deleted"]),
        created_at: instant,
      })
      .strict(),
    revisions: z.array(
      z
        .object({
          item_id: stableId,
          revision: z.number().int().positive(),
          text: z.string().nullable(),
          url: z.string().nullable(),
          tags: z.array(z.string()),
          document_date: localDate.nullable(),
          category: z.string().nullable(),
          source_processing_job_id: stableId.nullable(),
          reason: z.string().nullable(),
          created_at: instant,
        })
        .strict(),
    ),
    sources: z.array(
      z
        .object({
          source: z
            .object({
              id: stableId,
              kind: z.string(),
              external_id: z.string().nullable(),
              captured_on: localDate.nullable(),
              captured_at: instant.nullable(),
              time_zone: z.string().nullable(),
              original_text: z.string().nullable(),
              asset_version_id: stableId.nullable(),
              revision: z.number().int().positive(),
            })
            .strict(),
          asset: z
            .object({
              id: stableId,
              asset_id: stableId,
              media_type: z.string(),
              sha256: z.string().regex(/^[0-9a-f]{64}$/u),
              byte_size: z.string().regex(/^\d+$/u),
              created_at: instant,
            })
            .strict()
            .nullable(),
        })
        .strict(),
    ),
    annotations: z.array(
      z
        .object({
          id: stableId,
          item_id: stableId,
          anchor: z.json(),
          note: z.string(),
          revision: z.number().int().positive(),
          created_at: instant,
        })
        .strict(),
    ),
    derivations: z.array(
      z
        .object({
          id: stableId,
          item_id: stableId,
          source_asset_version_id: stableId,
          derived_asset_version_id: stableId,
          kind: z.string(),
          processor_version: z.string(),
          created_at: instant,
        })
        .strict(),
    ),
    proofs: z.array(
      z
        .object({
          id: stableId,
          item_id: stableId,
          revision: z.number().int().positive(),
          content_hash: z.string().regex(/^[0-9a-f]{64}$/u),
          asset_hashes: z.array(z.string().regex(/^[0-9a-f]{64}$/u)),
          created_at: instant,
        })
        .strict(),
    ),
    processing_jobs: z.array(
      z
        .object({
          id: stableId,
          item_id: stableId,
          source_asset_version_id: stableId,
          kind: z.enum(["text_extract", "ocr", "transcript", "vision"]),
          requested_processor: z.string(),
          state: z.enum(["queued", "running", "completed", "failed"]),
          attempts: z.number().int().nonnegative(),
          derived_asset_version_id: stableId.nullable(),
          processor_version: z.string().nullable(),
          suggestion: libraryVisionCandidateSchema.nullable(),
          last_error: z.string().nullable(),
          started_at: instant.nullable(),
          finished_at: instant.nullable(),
          lease_expires_at: instant.nullable(),
          created_at: instant,
          updated_at: instant,
        })
        .strict(),
    ),
    snippets: z.array(
      z
        .object({
          id: stableId,
          item_id: stableId,
          job_id: stableId,
          item_revision: z.number().int().positive(),
          ordinal: z.number().int().nonnegative(),
          text: z.string(),
          locator: z.json(),
          created_at: instant,
        })
        .strict(),
    ),
    reading_state: z
      .object({
        item_id: stableId,
        item_revision: z.number().int().positive(),
        locator: z.json(),
        progress: z.number().min(0).max(1),
        state: z.enum(["active", "completed"]),
        updated_at: instant,
      })
      .strict()
      .nullable(),
    legacy_links: z.array(
      z
        .object({
          id: stableId,
          item_id: stableId,
          legacy_uri: z.string(),
          algorithm: z.enum(["ed25519-sha256-ascii-v1", "legacy-unverified"]),
          source_asset_version_id: stableId.nullable(),
          signed_content_sha256: z
            .string()
            .regex(/^[0-9a-f]{64}$/u)
            .nullable(),
          verification_state: z.enum(["verified", "invalid", "unverified"]),
          verification_error: z.string().nullable(),
          checked_at: instant.nullable(),
          created_at: instant,
        })
        .strict(),
    ),
    as_of: instant,
  })
  .strict();
export const setLibraryReadingStateInputSchema = z
  .object({
    item_id: stableId,
    item_revision: z.number().int().positive(),
    locator: z.json(),
    progress: z.number().min(0).max(1),
    state: z.enum(["active", "completed"]),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.state === "completed" && value.progress !== 1)
      context.addIssue({
        code: "custom",
        path: ["progress"],
        message: "completed reading state requires progress 1",
      });
  });
export const registerLibraryLegacyLinkInputSchema = z
  .object({
    item_id: stableId,
    legacy_uri: z.string().trim().min(1).max(2_000),
    algorithm: z.enum(["ed25519-sha256-ascii-v1", "legacy-unverified"]),
    source_asset_version_id: stableId.optional(),
    signed_content_sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/u)
      .optional(),
    public_key_pem: z.string().min(1).max(10_000).optional(),
    signature_base64: z
      .string()
      .regex(/^[A-Za-z0-9+/]+={0,2}$/u)
      .max(1_000)
      .optional(),
  })
  .strict()
  .superRefine((value, context) => {
    const proofFields = [
      value.source_asset_version_id,
      value.signed_content_sha256,
      value.public_key_pem,
      value.signature_base64,
    ];
    if (value.algorithm === "ed25519-sha256-ascii-v1" && proofFields.some((field) => field === undefined))
      context.addIssue({
        code: "custom",
        message: "verified legacy proof requires the asset version, hash, public key, and signature",
      });
    if (value.algorithm === "legacy-unverified" && proofFields.some((field) => field !== undefined))
      context.addIssue({
        code: "custom",
        message: "unverified legacy links cannot carry unverifiable proof fields",
      });
  });

export const agentObjectReferenceSchema = z
  .object({
    kind: z.enum([
      "meal",
      "purchase",
      "money_entry",
      "health_measurement",
      "health_workout",
      "trip",
      "library_item",
    ]),
    id: stableId,
    revision: z.number().int().positive(),
  })
  .strict();
export const createAgentContextPackInputSchema = z
  .object({
    thread_id: stableId.optional(),
    object_refs: z.array(agentObjectReferenceSchema).min(1).max(20),
    valid_from: instant.optional(),
    valid_to: instant.optional(),
    ttl_minutes: z.number().int().min(5).max(60).default(15),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.valid_from && value.valid_to && !orderedInstants(value.valid_from, value.valid_to))
      context.addIssue({
        code: "custom",
        path: ["valid_to"],
        message: "valid_to must not precede valid_from",
      });
    if (
      new Set(value.object_refs.map((ref) => `${ref.kind}:${ref.id}:${ref.revision}`)).size !==
      value.object_refs.length
    )
      context.addIssue({
        code: "custom",
        path: ["object_refs"],
        message: "context object references must be unique",
      });
  });
export const revokeAgentContextPackInputSchema = z.object({ context_pack_id: stableId }).strict();
export const setAgentMemoryInputSchema = z
  .object({
    memory_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    category: z.enum(["explicit_preference", "deterministic_aggregate"]),
    memory_key: z.string().trim().min(1).max(100),
    value: z.json().optional(),
    evidence_refs: z.array(agentObjectReferenceSchema).max(20).default([]),
    algorithm_version: z.string().trim().min(1).max(100).optional(),
    state: z.enum(["active", "archived"]).default("active"),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.memory_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "memory_id and expected_revision must be supplied together",
      });
    if (value.memory_id && value.reason === undefined)
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "reason is required for a memory update",
      });
    if (
      value.category === "deterministic_aggregate" &&
      (!value.algorithm_version || !value.evidence_refs.length)
    )
      context.addIssue({
        code: "custom",
        message: "deterministic aggregate memory requires an algorithm version and evidence",
      });
    if (value.category === "explicit_preference" && value.value === undefined)
      context.addIssue({ code: "custom", path: ["value"], message: "explicit preferences require a value" });
    if (value.category === "explicit_preference" && value.algorithm_version !== undefined)
      context.addIssue({
        code: "custom",
        path: ["algorithm_version"],
        message: "explicit preferences do not use an aggregate algorithm",
      });
  });
const quietTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u);
export const setNotificationPreferencesInputSchema = z
  .object({
    enabled: z.boolean(),
    quiet_start: quietTime.optional(),
    quiet_end: quietTime.optional(),
    time_zone: ianaTimeZone,
  })
  .strict()
  .refine((value) => (value.quiet_start === undefined) === (value.quiet_end === undefined), {
    message: "quiet_start and quiet_end must be supplied together",
  });
export const updateNotificationInputSchema = z
  .object({
    notification_id: stableId,
    action: z.enum(["dismiss", "snooze", "mark_read", "mark_unread", "mark_delivered"]),
    snoozed_until: instant.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.action === "snooze") !== (value.snoozed_until !== undefined))
      context.addIssue({
        code: "custom",
        path: ["snoozed_until"],
        message: "snooze requires snoozed_until and other actions forbid it",
      });
  });
export const registerNotificationDeviceInputSchema = z
  .object({
    installation_id: stableId,
    platform: z.literal("android"),
    authorization_state: z.enum(["enabled", "denied", "unavailable"]),
    push_token: z.string().trim().min(1).max(4_096).optional(),
  })
  .strict();
export const setNotificationDeliveryStateInputSchema = z
  .object({
    notification_id: stableId,
    installation_id: stableId,
    state: z.enum(["scheduled", "delivered", "failed", "cancelled", "unknown"]),
    provider_reference: z.string().trim().min(1).max(500).optional(),
    attempt: z.number().int().positive().default(1),
  })
  .strict();
export const agentContextPackInputSchema = z.object({ context_pack_id: stableId }).strict();
export const agentMemoriesInputSchema = z
  .object({
    category: z.enum(["explicit_preference", "deterministic_aggregate"]).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export const agentContextPackResultSchema = z
  .object({
    id: stableId,
    thread_id: stableId.nullable(),
    object_refs: z.array(agentObjectReferenceSchema).max(20),
    valid_from: instant.nullable(),
    valid_to: instant.nullable(),
    expires_at: instant,
    state: z.literal("active"),
    created_at: instant,
  })
  .strict();
export const agentMemoriesResultSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            id: stableId,
            category: z.enum(["explicit_preference", "deterministic_aggregate"]),
            memory_key: z.string(),
            value: z.json(),
            evidence_refs: z.array(agentObjectReferenceSchema).max(20),
            algorithm_version: z.string().nullable(),
            state: z.literal("active"),
            revision: z.number().int().positive(),
            updated_at: instant,
          })
          .strict(),
      )
      .max(100),
    as_of: instant,
  })
  .strict();
export const agentThreadMessagesInputSchema = z
  .object({ limit: z.number().int().min(1).max(100).default(50), cursor: z.string().max(1_000).optional() })
  .strict();
export const agentMessageResultSchema = z
  .object({
    id: stableId,
    role: z.enum(["user", "assistant"]),
    content: z.string().max(1_000_000),
    created_at: instant,
  })
  .strict();
export const agentThreadMessagesResultSchema = z
  .object({ items: z.array(agentMessageResultSchema), next_cursor: z.string().nullable(), as_of: instant })
  .strict();
export const agentThreadResultSchema = z
  .object({
    id: stableId,
    title: z.string().min(1).max(500),
    created_at: instant,
    updated_at: instant,
    last_message: z.string().max(1_000_000).nullable(),
  })
  .strict();
export const agentThreadsResultSchema = z.object({ items: z.array(agentThreadResultSchema) }).strict();
export const notificationsInputSchema = z
  .object({
    read_state: z.enum(["read", "unread"]).optional(),
    timing: z.enum(["due", "later"]).optional(),
    limit: z.number().int().min(1).max(100).default(50),
    cursor: z.string().max(1_000).optional(),
  })
  .strict();
export const notificationDeliverySchema = z
  .object({
    installation_id: stableId,
    state: z.enum(["scheduled", "delivered", "failed", "cancelled", "unknown"]),
    attempt: z.number().int().positive(),
    revision: z.number().int().positive(),
    updated_at: instant,
  })
  .strict();
export const notificationTargetSchema = z
  .object({
    kind: z.enum(["recurring_occurrence", "use_cycle", "library_item"]),
    id: stableId,
    on: localDate.nullable(),
  })
  .strict();
export const notificationItemSchema = z
  .object({
    target: notificationTargetSchema.nullable().optional(),
    id: stableId,
    kind: z.enum(["due", "processing_failed", "reminder", "replenishment"]),
    title: z.string().min(1).max(500),
    body: z.string().max(2_000),
    scheduled_at: instant,
    state: z.enum(["pending", "snoozed", "dismissed", "delivered"]),
    snoozed_until: instant.nullable(),
    read_state: z.enum(["unread", "read"]),
    delivery_state: z.enum(["disabled", "quiet", "snoozed", "scheduled", "ready"]),
    deliveries: z.array(notificationDeliverySchema),
  })
  .strict();
export const notificationPreferencesResultSchema = z
  .object({
    enabled: z.boolean(),
    quiet_start: z.string().nullable(),
    quiet_end: z.string().nullable(),
    time_zone: ianaTimeZone,
    revision: z.number().int().nonnegative(),
    updated_at: instant.nullable(),
  })
  .strict();
export const notificationsResultSchema = z
  .object({
    items: z.array(notificationItemSchema),
    next_cursor: z.string().nullable(),
    preferences: notificationPreferencesResultSchema,
    as_of: instant,
  })
  .strict();

export const ownedItemDocumentSchema = z
  .object({
    library_item_id: stableId,
    library_revision: z.number().int().positive(),
    role: z.enum(["receipt", "manual", "warranty", "repair"]),
  })
  .strict();
const itemAcquisition = z.object({ amount: storedAmount, currency: currencyCode }).strict();
const holdingCostSchema = z
  .object({
    start: localDate,
    end: localDate,
    days: z.number().int().positive(),
    basis: z.enum(["manual", "purchase"]),
    acquisition: canonicalDecimal,
    currency: currencyCode,
    pieces: canonicalDecimal,
    maintenance_included: z.boolean(),
    totals: z.array(
      z
        .object({
          currency: currencyCode,
          maintenance: canonicalDecimal,
          total: canonicalDecimal,
          daily: canonicalDecimal,
        })
        .strict(),
    ),
  })
  .strict();
const itemPricing = z
  .object({
    currency: currencyCode,
    discount: storedAmount,
    refund: canonicalDecimal,
    unallocated: z.boolean(),
    pieces: canonicalDecimal.nullable(),
  })
  .strict();
export const saveOwnedItemInputSchema = z
  .object({
    acquisition_cost: itemAcquisition
      .nullable()
      .optional()
      .describe("手填单件净购入金额和币种，优先于订单均摊。留空字段保持原值，传 null 恢复按订单估算。"),
    owned_item_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    purchase_item_id: stableId.nullable().optional(),
    reuse_purchase_link: z.literal(true).optional(),
    name: z.string().trim().min(1).max(200),
    ownership_state: z.enum(["owned", "gifted", "returned", "disposed", "lost"]).default("owned"),
    location: z.string().trim().min(1).max(200).nullable().optional(),
    location_path: z.array(z.string().trim().min(1).max(80)).min(1).max(5).nullable().optional(),
    started_on: localDate.nullable().optional(),
    warranty_ends_on: localDate.nullable().optional(),
    return_by: localDate.nullable().optional(),
    documents: z.array(ownedItemDocumentSchema).max(20).optional(),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.owned_item_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "owned_item_id and expected_revision must be supplied together",
      });
    if (value.owned_item_id && value.reason === undefined)
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "updating an owned item needs a reason",
      });
    const keys = new Set<string>();
    for (const [index, document] of (value.documents ?? []).entries()) {
      const key = `${document.role}:${document.library_item_id}`;
      if (keys.has(key))
        context.addIssue({
          code: "custom",
          path: ["documents", index],
          message: "duplicate owned item document",
        });
      keys.add(key);
    }
  });
export const recordOwnedItemEventInputSchema = z
  .object({
    owned_item_id: stableId,
    expected_revision: z.number().int().positive(),
    event_kind: z.enum(["maintenance", "repair", "return", "dispose", "gift", "lost", "restore", "note"]),
    occurred_on: localDate,
    note: z.string().trim().min(1).max(2_000),
    cost_entry_id: stableId.optional(),
    document: ownedItemDocumentSchema.omit({ role: true }).optional(),
  })
  .strict();
export const deadlineStateSchema = z
  .object({
    state: z.enum(["unknown", "past", "today", "soon", "later", "inactive", "empty"]),
    days_until: z.number().int().nullable(),
  })
  .strict();
export const stockAttentionSchema = z
  .object({
    on: localDate,
    time_zone: ianaTimeZone,
    soon_days: z.literal(7),
    items: z.array(z.object({ lot_id: stableId, ...deadlineStateSchema.shape }).strict()),
  })
  .strict();
export const itemAttentionSchema = z
  .object({
    on: localDate,
    time_zone: ianaTimeZone,
    return_soon_days: z.literal(7),
    warranty_soon_days: z.literal(30),
    items: z.array(
      z
        .object({ item_id: stableId, return_window: deadlineStateSchema, warranty: deadlineStateSchema })
        .strict(),
    ),
  })
  .strict();
export const ownedItemsInputSchema = z
  .object({
    offset: z.number().int().min(0).max(1_000_000).optional(),
    deadline: z.enum(["return", "warranty", "past"]).optional(),
    query: z.string().trim().min(1).max(200).optional(),
    on: localDate.optional(),
    time_zone: ianaTimeZone.default("Asia/Shanghai"),
    id: stableId.optional(),
    state: z.enum(["owned", "gifted", "returned", "disposed", "lost"]).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export const generateLifeReviewInputSchema = z
  .object({
    review_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    from_on: localDate,
    to_on: localDate,
    time_zone: ianaTimeZone,
    domains: z
      .array(z.enum(["money", "meals", "health", "items", "library"]))
      .min(1)
      .max(5)
      .default(["money", "meals", "health", "items", "library"]),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.review_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "review_id and expected_revision must be supplied together",
      });
    if (value.to_on < value.from_on)
      context.addIssue({ code: "custom", path: ["to_on"], message: "to_on must not precede from_on" });
    const days =
      (Date.parse(`${value.to_on}T00:00:00Z`) - Date.parse(`${value.from_on}T00:00:00Z`)) / 86_400_000 + 1;
    if (days > 366)
      context.addIssue({
        code: "custom",
        path: ["to_on"],
        message: "review period must not exceed 366 days",
      });
    if (new Set(value.domains).size !== value.domains.length)
      context.addIssue({ code: "custom", path: ["domains"], message: "review domains must be unique" });
  });
const reviewDomain = generateLifeReviewInputSchema.shape.domains.unwrap().element;
export const lifeReviewsInputSchema = z
  .object({
    id: stableId.optional(),
    revision: z.number().int().positive().optional(),
    domain: reviewDomain.optional(),
    on: localDate.optional(),
    from_on: localDate.optional(),
    to_on: localDate.optional(),
    time_zone: ianaTimeZone.optional(),
    domains: z.array(reviewDomain).min(1).max(5).optional(),
    offset: z.number().int().min(0).max(1_000_000).optional(),
    limit: z.number().int().min(1).max(50).default(20),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (input.revision && !input.id)
      ctx.addIssue({ code: "custom", path: ["id"], message: "revision requires a review id" });
    if (input.from_on && input.to_on && input.to_on < input.from_on)
      ctx.addIssue({ code: "custom", path: ["to_on"], message: "invalid period" });
    if (input.domains && new Set(input.domains).size !== input.domains.length)
      ctx.addIssue({ code: "custom", path: ["domains"], message: "review domains must be unique" });
  });
export type ReviewQuery = z.infer<typeof lifeReviewsInputSchema>;

export const projectReferenceSchema = z
  .object({
    kind: z.enum([
      "trip",
      "health_plan",
      "recurring_plan",
      "owned_item",
      "library_item",
      "money_entry",
      "meal",
      "recipe",
    ]),
    id: stableId,
    revision: z.number().int().positive(),
    role: z.string().trim().min(1).max(80),
  })
  .strict();
export const saveLifeProjectInputSchema = z
  .object({
    project_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(200),
    goal: z.string().trim().min(1).max(2_000),
    starts_on: localDate.nullable().optional(),
    ends_on: localDate.nullable().optional(),
    state: z.enum(["active", "completed", "paused", "cancelled"]).default("active"),
    milestones: z
      .array(
        z
          .object({
            id: stableId.optional(),
            title: z.string().trim().min(1).max(200),
            due_on: localDate.nullable().optional(),
            state: z.enum(["planned", "completed", "cancelled"]).default("planned"),
          })
          .strict(),
      )
      .max(50)
      .default([]),
    links: z.array(projectReferenceSchema).max(50).default([]),
    preserve_links: z.literal(true).optional(),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.project_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "project_id and expected_revision must be supplied together",
      });
    if (value.project_id && value.reason === undefined)
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "updating a life project needs a reason",
      });
    if (value.starts_on && value.ends_on && value.ends_on < value.starts_on)
      context.addIssue({ code: "custom", path: ["ends_on"], message: "ends_on must not precede starts_on" });
    if (value.preserve_links && (!value.project_id || value.links.length > 0))
      context.addIssue({
        code: "custom",
        path: ["preserve_links"],
        message: "preserve_links is for existing projects and cannot replace links",
      });
    const links = new Set<string>();
    for (const [index, link] of value.links.entries()) {
      const key = `${link.kind}:${link.id}:${link.role}`;
      if (links.has(key))
        context.addIssue({ code: "custom", path: ["links", index], message: "duplicate project link" });
      links.add(key);
    }
  });
export const saveActionItemInputSchema = z
  .object({
    action_item_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    project_id: stableId,
    title: z.string().trim().min(1).max(200),
    due_on: localDate.nullable().optional(),
    scheduled_at: instant.nullable().optional(),
    scheduled_time_zone: ianaTimeZone.nullable().optional(),
    state: z.enum(["open", "completed", "cancelled"]).default("open"),
    recurring_occurrence_id: stableId.optional(),
    health_habit_id: stableId.optional(),
    preserve_sources: z.literal(true).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.action_item_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "action_item_id and expected_revision must be supplied together",
      });
    if (
      value.preserve_sources &&
      (!value.action_item_id || value.recurring_occurrence_id || value.health_habit_id)
    )
      context.addIssue({
        code: "custom",
        path: ["preserve_sources"],
        message: "preserve_sources is for existing actions and cannot replace a source",
      });
    if (value.recurring_occurrence_id && value.health_habit_id)
      context.addIssue({
        code: "custom",
        message: "an action item can mirror at most one existing due source",
      });
    if (Boolean(value.scheduled_at) !== Boolean(value.scheduled_time_zone))
      context.addIssue({
        code: "custom",
        path: ["scheduled_at"],
        message: "scheduled_at and scheduled_time_zone must be supplied together",
      });
    if (
      value.scheduled_at &&
      value.scheduled_time_zone &&
      (!value.due_on ||
        !factDateMatches({
          occurred_on: value.due_on,
          occurred_at: value.scheduled_at,
          time_zone: value.scheduled_time_zone,
        }))
    )
      context.addIssue({
        code: "custom",
        path: ["scheduled_at"],
        message: "scheduled time must fall on due_on in its time zone",
      });
  });
export const lifeProjectsInputSchema = z
  .object({
    id: stableId.optional(),
    state: z.enum(["active", "completed", "paused", "cancelled"]).optional(),
    query: z.string().trim().min(1).max(200).optional(),
    offset: z.number().int().min(0).max(1_000_000).optional(),
    action_due: z.enum(["open", "overdue", "today", "undated"]).optional(),
    on: localDate.optional(),
    limit: z.number().int().min(1).max(50).default(20),
  })
  .strict()
  .refine((input) => !["overdue", "today"].includes(input.action_due ?? "") || !!input.on, {
    message: "on is required for relative deadlines",
    path: ["on"],
  });
export const lifeProjectResultSchema = z
  .object({
    id: stableId,
    title: z.string(),
    goal: z.string(),
    starts_on: localDate.nullable(),
    ends_on: localDate.nullable(),
    state: z.enum(["active", "completed", "paused", "cancelled"]),
    revision: z.number().int().positive(),
    created_at: instant,
    updated_at: instant,
    milestones: z.array(
      z
        .object({
          id: stableId,
          title: z.string(),
          due_on: localDate.nullable(),
          state: z.enum(["planned", "completed", "cancelled"]),
          position: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    links: z.array(
      z
        .object({
          ref_kind: projectReferenceSchema.shape.kind,
          ref_id: stableId,
          ref_revision: z.number().int().positive(),
          role: z.string(),
        })
        .strict(),
    ),
    actions: z.array(
      z
        .object({
          id: stableId,
          title: z.string(),
          due_on: localDate.nullable(),
          scheduled_at: instant.nullable(),
          scheduled_time_zone: ianaTimeZone.nullable(),
          state: z.enum(["open", "completed", "cancelled"]),
          recurring_occurrence_id: stableId.nullable().optional(),
          health_habit_id: stableId.nullable().optional(),
          revision: z.number().int().positive(),
          updated_at: instant,
          source_state: z.string().nullable().optional(),
        })
        .strict(),
    ),
  })
  .strict();
export const lifeProjectsResultSchema = z
  .object({
    items: z.array(lifeProjectResultSchema),
    as_of: instant,
    next_offset: z.number().int().nonnegative().optional(),
  })
  .strict();
export const ownedItemResultSchema = z
  .object({
    acquisition_cost: itemAcquisition.nullable().optional(),
    holding_cost: holdingCostSchema.optional(),
    cost_unavailable: z
      .enum(["start", "future", "end", "amount", "quantity", "refund", "purchase"])
      .optional(),
    id: stableId,
    name: z.string(),
    ownership_state: z.enum(["owned", "gifted", "returned", "disposed", "lost"]),
    location: z.string().nullable(),
    location_path: z.array(z.string()).nullable(),
    started_on: localDate.nullable(),
    warranty_ends_on: localDate.nullable(),
    return_by: localDate.nullable(),
    purchase_item_id: stableId.nullable(),
    revision: z.number().int().positive(),
    created_at: instant,
    updated_at: instant,
    purchase: z
      .object({
        occurred_on: localDate.optional(),
        pricing: itemPricing.optional(),
        purchase_item_id: stableId,
        purchase_id: stableId,
        record_id: stableId,
        raw_name: z.string(),
        quantity: canonicalDecimal.nullable(),
        unit: z.string().nullable(),
        line_amount: storedAmount.nullable(),
      })
      .strict()
      .nullable(),
    documents: z.array(
      z
        .object({
          library_item_id: stableId,
          library_revision: z.number().int().positive(),
          role: z.enum(["receipt", "manual", "warranty", "repair"]),
          title: z.string().optional(),
        })
        .strict(),
    ),
    events: z.array(
      z
        .object({
          id: stableId,
          event_kind: z.enum([
            "maintenance",
            "repair",
            "return",
            "dispose",
            "gift",
            "lost",
            "restore",
            "note",
          ]),
          occurred_on: localDate,
          note: z.string(),
          revision: z.number().int().positive(),
          created_at: instant,
          document_library_item_id: stableId.nullable(),
          document_library_revision: z.number().int().positive().nullable(),
          cost_entry_id: stableId.nullable().optional(),
          cost_amount: storedAmount.nullable().optional(),
          cost_currency: currencyCode.nullable().optional(),
          same_purchase: z.boolean().optional(),
          document_title: z.string().nullable().optional(),
        })
        .strict(),
    ),
  })
  .strict();
export const ownedItemsResultSchema = z
  .object({
    items: z.array(ownedItemResultSchema),
    truncated: z.boolean().default(false),
    attention: itemAttentionSchema.optional(),
    as_of: instant,
  })
  .strict();
export const lifeReviewResultSchema = z
  .object({
    id: stableId,
    from_on: localDate,
    to_on: localDate,
    time_zone: ianaTimeZone,
    domains: z.array(z.enum(["money", "meals", "health", "items", "library"])),
    algorithm_version: z.string(),
    metrics: z.record(z.string(), z.unknown()),
    coverage: z.record(z.string(), z.unknown()),
    evidence: z.array(
      z.object({ type: z.string(), id: stableId, revision: z.number().int().positive() }).strict(),
    ),
    limitations: z.array(z.string()),
    revision: z.number().int().positive(),
    generated_at: instant,
  })
  .strict();
export const lifeReviewsResultSchema = z
  .object({
    items: z.array(lifeReviewResultSchema),
    as_of: instant,
    next_offset: z.number().int().nonnegative().optional(),
  })
  .strict();
export const planningAgendaInputSchema = z
  .object({
    view: z.enum(["all", "open"]).optional(),
    offset: z.number().int().min(0).max(1_000_000).optional(),
    from_on: localDate,
    to_on_exclusive: localDate,
    time_zone: ianaTimeZone,
    limit: z.number().int().min(1).max(200).default(100),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.to_on_exclusive <= value.from_on)
      context.addIssue({
        code: "custom",
        path: ["to_on_exclusive"],
        message: "to_on_exclusive must follow from_on",
      });
    const days =
      (Date.parse(`${value.to_on_exclusive}T00:00:00Z`) - Date.parse(`${value.from_on}T00:00:00Z`)) /
      86_400_000;
    if (days > 31)
      context.addIssue({
        code: "custom",
        path: ["to_on_exclusive"],
        message: "agenda window must not exceed 31 days",
      });
  });
export const planningAgendaTargetSchema = z
  .object({
    kind: z.enum(["project", "money_occurrence", "health_habit"]),
    id: stableId,
    project_id: stableId.nullable(),
    original_due_on: localDate.optional(),
  })
  .strict();
export const planningAgendaActionSchema = z
  .object({
    capability: z.enum(["life.save_action_item", "money.set_occurrence_state"]),
    target_id: stableId,
    expected_revision: z.number().int().positive(),
  })
  .strict();
export const planningAgendaItemSchema = z
  .object({
    source_kind: z.enum(["project_action", "recurring_occurrence", "health_habit"]),
    source_id: stableId,
    source_key: z.string().min(1).max(300),
    title: z.string().min(1).max(500),
    state: z.enum([
      "open",
      "pending",
      "reminded",
      "snoozed",
      "handled",
      "completed",
      "dismissed",
      "cancelled",
      "not_applicable",
    ]),
    due_on: localDate,
    due_at: instant.nullable(),
    target: planningAgendaTargetSchema,
    primary_action: planningAgendaActionSchema.nullable(),
  })
  .strict();
export const planningAgendaResultSchema = z
  .object({
    from_on: localDate,
    to_on_exclusive: localDate,
    time_zone: ianaTimeZone,
    items: z.array(planningAgendaItemSchema),
    truncated: z.boolean(),
    as_of: instant,
  })
  .strict();
export type PlanningAgendaItem = z.infer<typeof planningAgendaItemSchema>;
export type PlanningAgendaResult = z.infer<typeof planningAgendaResultSchema>;

export const mealPlanEntryInputSchema = z
  .object({
    plan_date: localDate,
    meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "other"]),
    title: z.string().trim().min(1).max(200),
    servings: positiveDecimal,
    recipe_id: stableId.optional(),
    recipe_revision: z.number().int().positive().optional(),
  })
  .strict()
  .refine((value) => (value.recipe_id === undefined) === (value.recipe_revision === undefined), {
    message: "recipe_id and recipe_revision must be supplied together",
  });
export const saveMealPlanInputSchema = z
  .object({
    meal_plan_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(200),
    starts_on: localDate,
    ends_on: localDate,
    time_zone: ianaTimeZone,
    state: z.enum(["draft", "active", "completed", "cancelled"]).default("draft"),
    entries: z.array(mealPlanEntryInputSchema).min(1).max(100),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.meal_plan_id === undefined) !== (value.expected_revision === undefined))
      context.addIssue({
        code: "custom",
        message: "meal_plan_id and expected_revision must be supplied together",
      });
    if (value.meal_plan_id && value.reason === undefined)
      context.addIssue({ code: "custom", path: ["reason"], message: "updating a meal plan needs a reason" });
    if (value.ends_on < value.starts_on)
      context.addIssue({ code: "custom", path: ["ends_on"], message: "ends_on must not precede starts_on" });
    for (const [index, entry] of value.entries.entries())
      if (entry.plan_date < value.starts_on || entry.plan_date > value.ends_on)
        context.addIssue({
          code: "custom",
          path: ["entries", index, "plan_date"],
          message: "meal plan entry is outside the plan period",
        });
  });
export const buildShoppingListInputSchema = z
  .object({
    shortfall_on: localDate.optional(),
    meal_plan_id: stableId,
    expected_meal_plan_revision: z.number().int().positive(),
    title: z.string().trim().min(1).max(200),
    extras: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(200),
            quantity: positiveDecimal.optional(),
            unit: z.string().trim().min(1).max(32).optional(),
          })
          .strict()
          .refine((value) => (value.quantity === undefined) === (value.unit === undefined), {
            message: "quantity and unit must be supplied together",
          }),
      )
      .max(50)
      .default([]),
  })
  .strict();
export const updateShoppingItemInputSchema = z
  .object({
    shopping_item_id: stableId,
    expected_revision: z.number().int().positive(),
    state: z.enum(["needed", "bought", "skipped"]),
    purchase_item_id: stableId.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.state !== "bought" && value.purchase_item_id)
      context.addIssue({
        code: "custom",
        path: ["purchase_item_id"],
        message: "only a bought item can link a purchase line",
      });
  });
export const setFoodStockInputSchema = z
  .object({
    lot_id: stableId.optional(),
    expected_revision: z.number().int().positive().optional(),
    purchase_item_id: stableId.optional(),
    shopping_item_id: stableId.optional(),
    expected_shopping_item_revision: z.number().int().positive().optional(),
    name: z.string().trim().min(1).max(200),
    quantity: canonicalDecimal,
    unit: z.string().trim().min(1).max(32),
    expires_on: localDate.nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .refine((value) => (value.lot_id === undefined) === (value.expected_revision === undefined), {
    message: "lot_id and expected_revision must be supplied together",
  })
  .refine(
    (value) =>
      (value.shopping_item_id === undefined) === (value.expected_shopping_item_revision === undefined),
    { message: "shopping item and revision must be supplied together" },
  )
  .refine((value) => !value.lot_id || (!value.purchase_item_id && !value.shopping_item_id), {
    message: "Sources can only be supplied when recording a new lot",
  })
  .refine((value) => !value.shopping_item_id || positiveDecimal.safeParse(value.quantity).success, {
    message: "Stock-in quantity must be positive",
  });
export const mealPlanningInputSchema = z
  .object({
    stock_q: z.string().trim().min(1).max(200).optional(),
    stock_state: z.enum(["urgent", "soon", "past", "unknown", "empty"]).optional(),
    stock_offset: z.number().int().min(0).max(1_000_000).optional(),
    on: localDate.optional(),
    time_zone: ianaTimeZone.default("Asia/Shanghai"),
    limit: z.number().int().min(1).max(50).default(20),
    plan_date: localDate.optional(),
    after_plan_id: stableId.optional(),
  })
  .strict()
  .refine((value) => !value.after_plan_id || !!value.plan_date, {
    message: "after_plan_id requires plan_date",
    path: ["plan_date"],
  });
const mealPlanRecipeSnapshotSchema = z
  .object({
    recipe: z
      .object({
        id: stableId,
        title: z.string(),
        revision: z.number().int().positive(),
        servings: positiveDecimal,
      })
      .strict(),
    items: z.array(intakeItemInputSchema.safeExtend({ planned_quantity: positiveDecimal.optional() })),
  })
  .strict();
export const mealPlanningResultSchema = z
  .object({
    plan_date: localDate.optional(),
    next_plan_id: stableId.nullable().optional(),
    stock_attention: stockAttentionSchema.optional(),
    meal_plans: z.array(
      z
        .object({
          id: stableId,
          title: z.string(),
          starts_on: localDate,
          ends_on: localDate,
          time_zone: ianaTimeZone,
          state: z.enum(["draft", "active", "completed", "cancelled"]),
          revision: z.number().int().positive(),
          created_at: instant,
          updated_at: instant,
          entries: z.array(
            z
              .object({
                id: stableId,
                plan_date: localDate,
                meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "other"]),
                title: z.string(),
                servings: positiveDecimal,
                recipe_id: stableId.nullable(),
                recipe_revision: z.number().int().positive().nullable(),
                recipe_snapshot: mealPlanRecipeSnapshotSchema.nullable(),
                position: z.number().int().nonnegative(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
    stock_lots: z.array(
      z
        .object({
          id: stableId,
          purchase_record_id: stableId.nullable().optional(),
          name: z.string(),
          quantity: canonicalDecimal,
          unit: z.string(),
          expires_on: localDate.nullable(),
          note: z.string().nullable(),
          revision: z.number().int().positive(),
        })
        .strict(),
    ),
    stock_truncated: z.boolean(),
    shopping_lists: z.array(
      z
        .object({
          id: stableId,
          meal_plan_id: stableId,
          meal_plan_revision: z.number().int().positive(),
          title: z.string(),
          state: z.enum(["open", "completed", "cancelled"]),
          revision: z.number().int().positive(),
          created_at: instant,
          updated_at: instant,
          items: z.array(
            z
              .object({
                id: stableId,
                name: z.string(),
                quantity: positiveDecimal.nullable(),
                unit: z.string().nullable(),
                source_entry_ids: z.array(stableId),
                state: z.enum(["needed", "bought", "skipped"]),
                purchase_item_id: stableId.nullable(),
                revision: z.number().int().positive(),
                stock_lot_id: stableId.nullable().optional(),
                stock_check: z
                  .object({ available: canonicalDecimal, missing: canonicalDecimal })
                  .strict()
                  .nullable()
                  .optional(),
              })
              .strict(),
          ),
          required_on: localDate.nullable().optional(),
          shortfall_on: localDate.nullable().optional(),
        })
        .strict(),
    ),
    as_of: instant,
  })
  .strict();

const fxRate = z
  .string()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/u)
  .refine((value) => Number(value) > 0, "rate must be greater than zero");
export const recordForeignEntryInputSchema = datedFactSchema
  .extend({
    entry_type: z.enum(["expense", "income"]),
    amount: positiveStoredAmount,
    currency: currencyCode,
    source_scale: z.number().int().min(0).max(6),
    counterparty: z.string().trim().min(1).max(200).optional(),
    category: z.string().trim().min(1).max(80).optional(),
    payment_method: paymentMethodSchema.optional(),
    trip_id: stableId.optional(),
    conversion: z
      .object({
        base_amount: positiveStoredAmount,
        base_currency: currencyCode,
        rate: fxRate,
        quoted_at: instant,
        source_kind: z.enum(["manual", "provider", "import"]),
        source_ref: z.string().trim().min(1).max(500).optional(),
      })
      .strict()
      .optional(),
    allocations: z
      .array(
        z
          .object({
            participant_label: z.string().trim().min(1).max(100),
            original_amount: positiveStoredAmount,
            state: z.enum(["unsettled", "settled", "waived"]).default("unsettled"),
            settled_on: localDate.optional(),
          })
          .strict()
          .refine((value) => (value.state === "settled") === (value.settled_on !== undefined), {
            message: "settled allocations require settled_on and other states forbid it",
          }),
      )
      .max(20)
      .default([]),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.allocations.length && value.entry_type !== "expense")
      context.addIssue({
        code: "custom",
        path: ["allocations"],
        message: "shared allocations are only valid for expenses",
      });
    if (value.currency === (value.conversion?.base_currency ?? "CNY"))
      context.addIssue({
        code: "custom",
        path: ["currency"],
        message: "original currency must differ from conversion currency",
      });
    if ((value.amount.split(".")[1]?.length ?? 0) > value.source_scale)
      context.addIssue({
        code: "custom",
        path: ["source_scale"],
        message: "source_scale is smaller than the supplied amount precision",
      });
    const labels = new Set<string>();
    for (const [index, item] of value.allocations.entries()) {
      const key = item.participant_label.toLocaleLowerCase();
      if (labels.has(key))
        context.addIssue({
          code: "custom",
          path: ["allocations", index],
          message: "allocation participant labels must be unique",
        });
      labels.add(key);
    }
    if (!factDateMatches(value))
      context.addIssue({
        code: "custom",
        path: ["occurred_at"],
        message: "occurred_at does not fall on occurred_on in time_zone",
      });
  });
export const settleForeignEntryInputSchema = z
  .object({
    money_entry_id: stableId,
    expected_revision: z.number().int().positive(),
    amount: cnyAmount.pipe(positiveStoredAmount),
    settled_on: localDate,
    source_ref: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export const updateSharedExpenseAllocationInputSchema = z
  .object({
    allocation_id: stableId,
    expected_revision: z.number().int().positive(),
    state: z.enum(["unsettled", "settled", "waived"]),
    settled_on: localDate.optional(),
  })
  .strict()
  .refine((value) => (value.state === "settled") === (value.settled_on !== undefined), {
    message: "settled allocations require settled_on and other states forbid it",
  });
export const foreignEntriesInputSchema = z
  .object({
    id: stableId.optional(),
    trip_id: stableId.optional(),
    settlement_state: z.enum(["pending", "settled"]).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export const foreignEntriesResultSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            id: stableId,
            record_id: stableId,
            entry_type: z.enum(["expense", "income", "refund"]),
            amount: storedAmount,
            currency: currencyCode,
            source_scale: z.number().int().min(0).max(6),
            occurred_on: localDate,
            occurred_at: instant.nullable(),
            time_zone: ianaTimeZone,
            counterparty: z.string().nullable(),
            category: z.string().nullable(),
            payment_method: paymentMethodSchema.nullable(),
            note: z.string().nullable(),
            revision: z.number().int().positive(),
            fx_snapshot_id: stableId.nullable(),
            base_amount: storedAmount.nullable(),
            base_currency: currencyCode.nullable(),
            rate: fxRate.nullable(),
            quote_convention: z.literal("base_per_original").nullable(),
            quoted_at: instant.nullable(),
            source_kind: z.enum(["manual", "provider", "import"]).nullable(),
            source_ref: z.string().nullable(),
            trip_id: stableId.nullable(),
            settlement: z
              .object({
                id: stableId,
                amount: storedAmount,
                currency: z.literal("CNY"),
                settled_on: localDate,
                source_ref: z.string().nullable(),
              })
              .strict()
              .nullable()
              .optional(),
            allocations: z
              .array(
                z
                  .object({
                    id: stableId,
                    participant_label: z.string(),
                    original_amount: storedAmount,
                    state: z.enum(["unsettled", "settled", "waived"]),
                    settled_on: localDate.nullable(),
                    revision: z.number().int().positive(),
                    updated_at: instant,
                  })
                  .strict(),
              )
              .max(20),
          })
          .strict(),
      )
      .max(100),
    as_of: instant,
  })
  .strict();

export const writeCommandSchemas = {
  ...captureCompletionWrites,
  ...foundationWriteSchemas,
  "life.record_meal": recordMealInputSchema,
  "life.record_dining": recordDiningInputSchema,
  "life.correct_meal": correctMealInputSchema,
  "life.void_meal": voidMealInputSchema,
  "life.add_intake": addIntakeInputSchema,
  "life.remove_intake": removeIntakeInputSchema,
  "life.add_meal_payment": addMealPaymentInputSchema,
  "life.attach_meal_source": attachMealSourceInputSchema,
  "life.set_personal_alias": setPersonalAliasInputSchema,
  "life.record_purchase": recordPurchaseInputSchema,
  "life.enrich_purchase": enrichPurchaseInputSchema,
  "life.correct_intake": correctIntakeInputSchema,
  "life.set_price_spec": purchasePriceSpecSchema,
  "life.save_amount_evidence": saveAmountEvidenceSchema,
  "life.save_interval_event": intervalEventSchema,
  "life.record_occurrence": intervalOccurrenceSchema,
  "life.save_dish_preference": saveDishPreferenceSchema,
  "life.correct_purchase": correctPurchaseInputSchema,
  "life.update_purchase_items": updatePurchaseItemsInputSchema,
  "life.void_purchase": voidRecordInputSchema,
  "life.link_meal_consumption": linkMealConsumptionInputSchema,
  "life.save_meal_template": saveMealTemplateInputSchema,
  "life.record_meal_from_template": recordMealFromTemplateInputSchema,
  "life.save_food": saveFoodInputSchema,
  "life.save_recipe": saveRecipeInputSchema,
  "life.record_meal_from_recipe": recordMealFromRecipeInputSchema,
  "money.record_entry": recordMoneyEntryInputSchema,
  "money.record_refund": recordRefundInputSchema,
  "money.correct_entry": correctMoneyEntryInputSchema,
  "money.void_entry": voidRecordInputSchema,
  "money.set_budget": setBudgetInputSchema,
  "money.set_recurring_plan": setRecurringPlanInputSchema,
  "money.set_spending_intent": setSpendingIntentInputSchema,
  "money.set_use_cycle": setUseCycleInputSchema,
  "money.record_consumable_use": recordConsumableUseInputSchema,
  "money.save_service_card": saveServiceCardInputSchema,
  "money.record_service_card_use": recordServiceCardUseInputSchema,
  "money.set_occurrence_state": setRecurringOccurrenceInputSchema,
  "money.import_file": importMoneyFileInputSchema,
  "money.stage_import": stageMoneyImportInputSchema,
  "money.resolve_import_candidate": resolveMoneyImportCandidateInputSchema,
  "money.set_import_rule": setMoneyImportRuleInputSchema,
  "health.record_measurement": recordHealthMeasurementInputSchema,
  "health.correct_measurement": correctHealthMeasurementInputSchema,
  "health.save_morning_checkin": saveMorningCheckinSchema,
  "health.record_workout": recordWorkoutInputSchema,
  "health.ingest_raw": ingestHealthRawInputSchema,
  "health.ingest_batch": ingestHealthBatchInputSchema,
  "health.set_source_state": setHealthSourceStateInputSchema,
  "health.set_plan": setHealthPlanInputSchema,
  "travel.create_trip": createTripInputSchema,
  "travel.correct_trip": correctTripInputSchema,
  "travel.add_reservation": addReservationInputSchema,
  "travel.correct_reservation": correctReservationInputSchema,
  "travel.void_reservation": voidReservationInputSchema,
  "travel.record_segment": recordTripSegmentInputSchema,
  "travel.correct_visit": correctVisitInputSchema,
  "travel.void_visit": voidRecordInputSchema,
  "health.void_measurement": voidRecordInputSchema,
  "travel.record_visit": recordVisitInputSchema,
  "travel.save_place": savePlaceInputSchema,
  "travel.save_destination": destinationCardSchema,
  "health.set_workout_route": saveWorkoutRouteSchema,
  "health.set_rest_day": saveRestDaySchema,
  "library.save_filter": savedFilterSchema,
  "travel.save_diary_entry": tripDiaryEntrySchema,
  "life.remember_merchant_dish": rememberMerchantDishSchema,
  "money.save_return_case": saveReturnCaseSchema,
  "life.save_container": saveContainerSchema,
  "life.place_item": placeItemSchema,
  "health.save_lab_result": labResultInputSchema,
  "health.save_episode": saveEpisodeSchema,
  "life.save_clip": saveClipSchema,
  "life.save_offline_interval": saveOfflineIntervalSchema,
  "travel.save_connection": saveTripConnectionSchema,
  "travel.set_day_plan": setTripDayPlanInputSchema,
  "travel.set_checklist": setTripChecklistInputSchema,
  "travel.set_member": setTripMemberInputSchema,
  "travel.publish_plan": publishTripPlanInputSchema,
  "travel.start_run": startTripRunInputSchema,
  "travel.set_stop_outcome": setTripStopOutcomeInputSchema,
  "travel.save_map": saveTravelMapInputSchema,
  "travel.import_track": importTravelTrackInputSchema,
  "travel.restore_bundle": restoreTravelBundleInputSchema,
  "life.ingest_activity": ingestActivityInputSchema,
  "life.record_captured_expenses": recordCapturedExpensesInputSchema,
  "life.capture_screenshot": captureScreenshotSchema,
  "life.register_recording": recordingSegmentSchema,
  "life.claim_recording": recordingJobSchema,
  "life.complete_recording": completeRecordingSchema,
  "life.fail_recording": failRecordingSchema,
  "life.retry_recording": recordingActionSchema,
  "life.delete_recording": recordingActionSchema,
  "life.revise_transcript": reviseTranscriptSchema,
  "life.set_order_capture": orderCaptureRuleSchema,
  "life.generate_activity_review": activityReviewInputSchema,

  "life.delete_activity": activityActionInputSchema,
  "life.archive_activity": activityActionInputSchema,
  "library.capture": captureLibraryItemInputSchema,
  "library.revise": reviseLibraryItemInputSchema,
  "library.annotate": annotateLibraryItemInputSchema,
  "library.register_derivation": registerLibraryDerivationInputSchema,
  "library.queue_processing": queueLibraryProcessingInputSchema,
  "library.retry_processing": retryLibraryProcessingInputSchema,
  "library.claim_processing": claimLibraryProcessingInputSchema,
  "library.renew_processing": renewLibraryProcessingInputSchema,
  "library.fail_processing": failLibraryProcessingInputSchema,
  "library.complete_processing": completeLibraryProcessingInputSchema,
  "library.set_reading_state": setLibraryReadingStateInputSchema,
  "agent.create_context_pack": createAgentContextPackInputSchema,
  "agent.revoke_context_pack": revokeAgentContextPackInputSchema,
  "agent.set_memory": setAgentMemoryInputSchema,
  "notifications.set_preferences": setNotificationPreferencesInputSchema,
  "notifications.update": updateNotificationInputSchema,
  "notifications.register_device": registerNotificationDeviceInputSchema,
  "notifications.set_delivery_state": setNotificationDeliveryStateInputSchema,
  "life.save_owned_item": saveOwnedItemInputSchema,
  "life.record_owned_item_event": recordOwnedItemEventInputSchema,
  "life.generate_review": generateLifeReviewInputSchema,
  "life.save_project": saveLifeProjectInputSchema,
  "life.save_action_item": saveActionItemInputSchema,
  "life.save_meal_plan": saveMealPlanInputSchema,
  "life.recipe_stock": recipeStockInputSchema,
  "life.set_food_stock": setFoodStockInputSchema,
  "life.build_shopping_list": buildShoppingListInputSchema,
  "life.update_shopping_item": updateShoppingItemInputSchema,
  "money.record_foreign_entry": recordForeignEntryInputSchema,
  "money.settle_foreign_entry": settleForeignEntryInputSchema,
  "money.update_shared_allocation": updateSharedExpenseAllocationInputSchema,
} as const;

export const writeCapabilityNameSchema = z.enum(
  Object.keys(writeCommandSchemas) as [
    keyof typeof writeCommandSchemas,
    ...(keyof typeof writeCommandSchemas)[],
  ],
);
export const universalCommandEnvelopeSchema = z
  .object({
    protocol: z.literal("shadow.command"),
    capability: writeCapabilityNameSchema,
    command_id: commandId,
    input: z.unknown(),
  })
  .strict()
  .transform((command, context) => {
    const schema = writeCommandSchemas[command.capability];
    const parsed = schema.safeParse(command.input);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) context.addIssue({ ...issue, path: ["input", ...issue.path] });
      return z.NEVER;
    }
    return { ...command, input: parsed.data };
  });

export const resourceReferenceSchema = z
  .object({
    type: z.enum([
      "agent_intention",
      "agent_task",
      "agent_learning",
      "agent_subscription",
      "meal",
      "meal_template",
      "food",
      "recipe",
      "personal_alias",
      "intake_item",
      "consumption_record",
      "purchase",
      "purchase_item",
      "money_entry",
      "refund",
      "budget",
      "recurring_plan",
      "recurring_occurrence",
      "spending_intent",
      "use_cycle",
      "service_card",
      "service_card_use",
      "consumable_use",
      "money_import_file",
      "money_import_batch",
      "money_import_candidate",
      "money_import_rule",
      "health_measurement",
      "health_workout_session",
      "health_raw",
      "health_sync_cursor",
      "health_plan",
      "trip",
      "trip_segment",
      "reservation",
      "visit",
      "place",
      "travel_map",
      "trip_track",
      "trip_day_plan",
      "purchase_price_spec",
      "amount_evidence",
      "interval_event",
      "interval_occurrence",
      "dish_preference",
      "destination_card",
      "workout_route",
      "workout_rest_day",
      "library_saved_filter",
      "trip_diary_entry",
      "return_case",
      "storage_container",
      "lab_observation",
      "symptom_episode",
      "recording_clip",
      "trip_connection",
      "trip_checklist",
      "trip_member",
      "trip_plan_version",
      "trip_run",
      "trip_stop_outcome",
      "library_item",
      "library_annotation",
      "library_derivation",
      "library_processing_job",
      "library_reading_state",
      "library_legacy_link",
      "agent_context_pack",
      "agent_memory",
      "notification_preferences",
      "notification",
      "notification_installation",
      "notification_delivery",
      "owned_item",
      "owned_item_event",
      "life_review",
      "life_project",
      "action_item",
      "meal_plan",
      "shopping_list",
      "shopping_list_item",
      "food_stock_lot",
      "money_fx_snapshot",
      "money_fx_settlement",
      "shared_expense_allocation",
      "source",
      "activity_capture",
      "thread",
      "run",
      "task",
    ]),
    id: stableId,
    revision: z.number().int().positive(),
  })
  .strict();

export const executionResultSchema = z
  .object({
    protocol: z.literal("shadow.execution-result"),
    capability: writeCapabilityNameSchema,
    command_id: commandId,
    execution_id: stableId,
    status: z.literal("committed"),
    result_kind: z.enum(["record", "plan", "task"]),
    resources: z.array(resourceReferenceSchema).min(1),
    actual_values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
    warnings: z.array(z.string()),
    replayed: z.boolean(),
  })
  .strict();

export const operationErrorSchema = z
  .object({
    protocol: z.literal("shadow.error"),
    code: z.enum([
      "missing_fact",
      "validation",
      "conflict",
      "permission_denied",
      "confirmation_required",
      "retryable_not_applied",
      "outcome_unknown",
      "not_found",
      "invalid_token",
      "identity_not_linked",
      "identity_temporarily_unavailable",
      "unsupported_contract",
    ]),
    message: z.string(),
    fields: z.array(z.string()).optional(),
    execution_id: stableId.optional(),
  })
  .strict();

export const lifeMeResultSchema = z
  .object({
    issuer: z.string().min(1),
    oidc_sub: z.string().min(1),
    life_subject_id: stableId,
    environment_id: z.string().min(1),
    display_name: z.string().nullable(),
    effects: z.array(z.string()),
    authorization_revision: z.number().int().positive(),
  })
  .strict();

const projectHttpsUrl = z
  .url()
  .max(2_000)
  .refine((value) => {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  }, "project links must use HTTPS without userinfo");
const projectTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("browser"), url: projectHttpsUrl }).strict(),
  z
    .object({
      kind: z.literal("app_link"),
      url: projectHttpsUrl,
      package_name: z.string().regex(/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/u),
      web_fallback_url: projectHttpsUrl,
    })
    .strict(),
]);
export const projectDirectoryItemSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/u),
    title: z.string().trim().min(1).max(80),
    subtitle: z.string().trim().min(1).max(160),
    icon: z.enum(["chart-line", "notebook-pen", "library", "app-window"]),
    state: z.enum(["configured", "not_configured", "disabled"]),
    target: projectTargetSchema.optional(),
    auth_hint: z.enum(["shadow_identity", "project_managed", "public"]),
    order: z.number().int().min(0).max(10_000),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.state === "configured" && value.target === undefined)
      context.addIssue({ code: "custom", path: ["target"], message: "configured projects need a target" });
    if (value.state !== "configured" && value.target !== undefined)
      context.addIssue({
        code: "custom",
        path: ["target"],
        message: "unavailable projects cannot expose a target",
      });
  });
export const projectDirectoryResultSchema = z
  .object({
    schema_version: z.literal(1),
    catalog_revision: z.string().trim().min(1).max(128),
    items: z.array(projectDirectoryItemSchema).max(20),
  })
  .strict()
  .superRefine((value, context) => {
    const ids = new Set<string>();
    for (const [index, item] of value.items.entries())
      if (ids.has(item.id))
        context.addIssue({
          code: "custom",
          path: ["items", index, "id"],
          message: "project ids must be unique",
        });
      else ids.add(item.id);
  });
export type ProjectDirectoryResult = z.infer<typeof projectDirectoryResultSchema>;

export const mealViewSchema = z
  .object({
    id: stableId,
    occurred_on: localDate,
    occurred_at: instant.nullable(),
    time_zone: ianaTimeZone,
    meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "other"]),
    note: z.string().nullable(),
    revision: z.number().int().positive(),
    items: z.array(
      z
        .object({
          id: stableId,
          name: z.string(),
          food_ref_id: stableId.nullable(),
          free_text: z.string().nullable(),
          quantity: canonicalDecimal.nullable(),
          unit: z.string().nullable(),
          amount_g: canonicalDecimal.nullable(),
          energy_kcal: canonicalDecimal.nullable(),
          protein_g: canonicalDecimal.nullable(),
          fat_g: canonicalDecimal.nullable(),
          carb_g: canonicalDecimal.nullable(),
          fiber_g: canonicalDecimal.nullable(),
          sodium_mg: canonicalDecimal.nullable(),
          consumed_fraction: canonicalDecimal.nullable(),
          provenance: z.string().nullable(),
          grouping_origin: z.string().nullable(),
          estimate: z.boolean(),
          revision: z.number().int().positive(),
          weight_basis: weightBasis.nullable().optional(),
          calcium_mg: canonicalDecimal.nullable().optional(),
          iron_mg: canonicalDecimal.nullable().optional(),
          evidence_note: z.string().nullable().optional(),
        })
        .strict(),
    ),
    // Payment corrections can change both the original currency and its precision.
    payments: z.array(
      z
        .object({
          id: stableId,
          amount: positiveStoredAmount,
          currency: currencyCode,
          payment_method: paymentMethodSchema.nullable(),
        })
        .strict(),
    ),
    source_ids: z.array(stableId),
    sources: z
      .array(
        z
          .object({
            id: stableId,
            kind: z.string(),
            role: z.enum(["evidence", "meal_photo", "order_screenshot", "replacement"]),
            asset_version_id: stableId.nullable(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

export const moneySummarySchema = z
  .object({
    currency: z.literal("CNY"),
    expense_total: cnyAmount.or(z.literal("0.00")),
    entries: z.number().int().nonnegative(),
    as_of: instant,
    days: z
      .array(
        z
          .object({
            currency: currencyCode,
            on: localDate,
            net_spending: signedStoredAmount,
            entries: z.number().int().nonnegative(),
          })
          .strict(),
      )
      .optional(),
    categories: z
      .array(
        z
          .object({ currency: currencyCode, category: z.string().nullable(), gross_expense: storedAmount })
          .strict(),
      )
      .optional(),
    totals: z.array(
      z
        .object({
          currency: currencyCode,
          gross_expense: storedAmount,
          refund: storedAmount,
          net_spending: signedStoredAmount,
          income: storedAmount,
          net_cashflow: signedStoredAmount,
          entries: z.number().int().nonnegative(),
        })
        .strict(),
    ),
  })
  .strict();

export const listMealsInputSchema = z
  .object({
    occurred_on: localDate.optional(),
    limit: z.number().int().min(1).max(100).default(20),
    cursor: z.string().max(1_000).optional(),
    with_evidence: z.enum(["1"]).optional(),
  })
  .strict();
export const listMealsResultSchema = z
  .object({ items: z.array(mealViewSchema), next_cursor: z.string().nullable(), as_of: instant })
  .strict();
const lifeRecordSourceSchema = z
  .object({
    role: z.enum(["evidence", "meal_photo", "order_screenshot", "replacement"]).optional(),
    id: stableId,
    kind: z.string(),
    external_id: z.string().nullable(),
    captured_on: localDate.nullable(),
    captured_at: instant.nullable(),
    time_zone: ianaTimeZone.nullable(),
    original_text: z.string().nullable(),
    asset_version_id: stableId.nullable(),
    revision: z.number().int().positive(),
  })
  .strict();
const lifeRecordIntakeSchema = z
  .object({
    id: stableId,
    meal_id: stableId,
    position: z.number().int().nonnegative(),
    name: z.string(),
    food_ref_id: stableId.nullable(),
    free_text: z.string().nullable(),
    quantity: canonicalDecimal.nullable(),
    unit: z.string().nullable(),
    amount_g: canonicalDecimal.nullable(),
    energy_kcal: canonicalDecimal.nullable(),
    protein_g: canonicalDecimal.nullable(),
    fat_g: canonicalDecimal.nullable(),
    carb_g: canonicalDecimal.nullable(),
    fiber_g: canonicalDecimal.nullable(),
    sodium_mg: canonicalDecimal.nullable(),
    consumed_fraction: canonicalDecimal.nullable(),
    provenance: z.string().nullable(),
    grouping_origin: z.string().nullable(),
    estimate: z.boolean(),
    evidence_note: z.string().nullable(),
    revision: z.number().int().positive(),
    weight_basis: weightBasis.nullable().optional(),
    calcium_mg: canonicalDecimal.nullable().optional(),
    iron_mg: canonicalDecimal.nullable().optional(),
  })
  .strict();
const lifeRecordMoneyEntrySchema = z
  .object({
    id: stableId,
    record_id: stableId,
    entry_type: z.enum(["expense", "income", "refund"]),
    amount: storedAmount,
    currency: currencyCode,
    occurred_on: localDate,
    occurred_at: instant.nullable(),
    time_zone: ianaTimeZone,
    note: z.string().nullable(),
    category: z.string().nullable(),
    counterparty: z.string().nullable(),
    source_id: stableId.nullable().optional(),
    payment_method: paymentMethodSchema.nullable(),
    source_scale: z.number().int().min(0).max(6),
    revision: z.number().int().positive(),
  })
  .strict();
const lifeRecordPurchaseSchema = z
  .object({
    id: stableId,
    record_id: stableId,
    merchant: z.string().nullable(),
    amount: storedAmount.nullable(),
    currency: currencyCode,
    category: z.string().nullable(),
    occurred_on: localDate,
    occurred_at: instant.nullable(),
    time_zone: ianaTimeZone,
    note: z.string().nullable(),
    source_id: stableId.nullable().optional(),
    scene: z.string().nullable(),
    channel_name_raw: z.string().nullable(),
    place_ref: z.string().nullable(),
    rating: z.number().int().min(1).max(5).nullable(),
    would_repeat: z.boolean().nullable(),
    revision: z.number().int().positive(),
  })
  .strict();
const lifeRecordPurchaseItemSchema = z
  .object({
    id: stableId,
    purchase_id: stableId,
    position: z.number().int().nonnegative(),
    raw_name: z.string(),
    quantity: canonicalDecimal.nullable(),
    unit_price: storedAmount.nullable(),
    unit: z.string().nullable(),
    line_amount: storedAmount.nullable(),
    category_key: z.string().nullable(),
  })
  .strict();
const lifeRecordLinkedMealSchema = z
  .object({
    id: stableId,
    occurred_on: localDate,
    meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "other"]),
    revision: z.number().int().positive(),
    items: z.array(lifeRecordIntakeSchema).max(100),
  })
  .strict();
const relatedRecordSchema = z
  .object({
    domain: z.enum(["money", "meals", "travel"]),
    kind: z.enum(["money_entry", "purchase", "trip"]),
    id: stableId,
    title: z.string(),
    supporting: z.string(),
  })
  .strict();
export const lifeConsumptionRecordResultSchema = z
  .object({
    kind: z.literal("record"),
    record_id: stableId,
    state: z.enum(["draft", "confirmed", "voided"]),
    occurred_on: localDate,
    occurred_at: instant.nullable(),
    time_zone: ianaTimeZone,
    note: z.string().nullable(),
    revision: z.number().int().positive(),
    purchase: lifeRecordPurchaseSchema.nullable().optional(),
    purchase_items: z.array(lifeRecordPurchaseItemSchema).max(100).optional(),
    money_entry: lifeRecordMoneyEntrySchema.nullable().optional(),
    meals: z.array(lifeRecordLinkedMealSchema).max(100).optional(),
    sources: z.array(lifeRecordSourceSchema).max(100).optional(),
    related_records: z.array(relatedRecordSchema).max(100).optional(),
  })
  .strict();
export const lifeMealRecordResultSchema = z
  .object({
    kind: z.literal("meal"),
    meal_id: stableId,
    occurred_on: localDate.optional(),
    occurred_at: instant.nullable().optional(),
    time_zone: ianaTimeZone.optional(),
    meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "other"]).optional(),
    note: z.string().nullable().optional(),
    revision: z.number().int().positive().optional(),
    items: z.array(lifeRecordIntakeSchema).max(100).optional(),
    payments: z.array(lifeRecordMoneyEntrySchema).max(100).optional(),
    sources: z.array(lifeRecordSourceSchema).max(100).optional(),
    related_records: z.array(relatedRecordSchema).max(100).optional(),
    state: z.enum(["active", "voided"]).optional(),
  })
  .strict();
export const lifeRecordResultSchema = z.discriminatedUnion("kind", [
  lifeConsumptionRecordResultSchema,
  lifeMealRecordResultSchema,
]);
export const moneySummaryInputSchema = z
  .object({
    period: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/u)
      .optional(),
  })
  .strict();
export const domainRecordsInputSchema = z
  .object({
    period: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/u)
      .optional(),
    currency: currencyCode.optional(),
    entry_type: z.enum(["expense", "income", "refund"]).optional(),
    on: localDate.optional(),
    category: z.string().trim().max(120).optional(),
    item_types: z
      .array(z.string().regex(/^[a-z_]+$/u))
      .min(1)
      .max(12)
      .optional(),
    query: z.string().trim().min(1).max(200).optional(),
    limit: z.number().int().min(1).max(100).default(50),
    cursor: z.string().max(1_000).optional(),
  })
  .strict();
export const libraryRecordsInputSchema = domainRecordsInputSchema
  .extend({
    tag: z.string().trim().min(1).max(64).optional(),
    document_from: localDate.optional(),
    document_to: localDate.optional(),
    document_kind: z.enum(["发票", "合同", "体检报告", "说明书"]).optional(),
    reading_status: z.enum(["unread", "active", "completed"]).optional(),
  })
  .refine(
    (v) => !v.document_from || !v.document_to || v.document_from <= v.document_to,
    "资料起始日期不能晚于结束日期",
  );
export const healthRecordsInputSchema = domainRecordsInputSchema.extend({ id: stableId.optional() });
export const domainRecordSummarySchema = z
  .object({
    kind: z.string().min(1).max(80),
    id: stableId,
    title: z.string().min(1).max(500),
    supporting: z.string().max(500).nullable(),
    happened_on: localDate.nullable(),
    state: z.string().max(80).nullable(),
    revision: z.number().int().positive().nullable(),
    record_id: stableId.nullable(),
    amount: signedStoredAmount.nullable(),
    currency: currencyCode.nullable(),
    entry_type: z.enum(["expense", "income", "refund"]).optional(),
    batch_id: z.string().max(200).optional(),
    library_preview: z
      .object({
        item_type: z.string(),
        created_at: instant,
        source: z.string().nullable(),
        excerpt: z.string().nullable(),
        image_version_id: stableId.nullable(),
        reading_state: z
          .object({ state: z.enum(["active", "completed"]), progress: z.number().min(0).max(1) })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
    workout_plan: z.object({ schedule: z.json(), detail: z.json().nullable() }).strict().optional(),
  })
  .strict();
export const domainRecordsResultSchema = z
  .object({ items: z.array(domainRecordSummarySchema), next_cursor: z.string().nullable(), as_of: instant })
  .strict();
export type DomainRecordSummary = z.infer<typeof domainRecordSummarySchema>;
export const lifeOverviewDomainSchema = z.enum(["meals", "money", "health", "travel", "library"]);
export const lifeTodayInputSchema = z
  .object({
    date: localDate,
    due_offset: z.number().int().nonnegative().max(1000000).optional(),
    time_zone: ianaTimeZone,
    domains: z.array(lifeOverviewDomainSchema).min(1).max(5).optional(),
  })
  .strict();
export const lifeTodayResultSchema = z
  .object({
    date: localDate,
    domains: z
      .object({
        meals: z
          .object({
            count: z.number().int().nonnegative(),
            freshness: instant.nullable(),
            nutrition: z
              .object({
                energy_kcal: canonicalDecimal.nullable(),
                protein_g: canonicalDecimal.nullable(),
                carb_g: canonicalDecimal.nullable(),
                fat_g: canonicalDecimal.nullable(),
                total_items: z.number().int().nonnegative(),
                known_energy_items: z.number().int().nonnegative(),
                complete_macros: z.boolean(),
              })
              .strict()
              .optional(),
          })
          .strict()
          .optional(),
        money: z
          .object({
            entries: z.number().int().nonnegative(),
            totals: z.array(
              z
                .object({
                  currency: currencyCode,
                  gross_expense: storedAmount,
                  refund: storedAmount,
                  income: storedAmount,
                  net_spending: signedStoredAmount,
                  net_cashflow: signedStoredAmount,
                })
                .strict(),
            ),
            due_count: z.number().int().nonnegative().optional(),
            due_items: z
              .array(
                z
                  .object({
                    id: stableId,
                    due_on: localDate,
                    effective_due_on: localDate.optional(),
                    state: z.enum(["pending", "reminded", "snoozed"]),
                    title: z.string(),
                    amount: storedAmount.nullable(),
                    currency: currencyCode.nullable(),
                  })
                  .strict(),
              )
              .max(20)
              .default([]),
            freshness: instant.nullable(),
          })
          .strict()
          .optional(),
        health: z
          .object({
            facts: z.number().int().nonnegative(),
            sync_issues: z
              .array(
                z
                  .object({
                    id: stableId,
                    source_type: z.string(),
                    instance_key: z.string(),
                    permission_state: z.string(),
                    sync_epoch: z.number().int().positive(),
                    cursor_states: z.array(z.string()),
                    last_sync_at: instant.nullable(),
                  })
                  .strict(),
              )
              .max(20)
              .default([]),
            freshness: instant.nullable(),
          })
          .strict()
          .optional(),
        travel: z
          .object({
            visits: z.number().int().nonnegative(),
            current_trips: z
              .array(
                z
                  .object({
                    id: stableId,
                    title: z.string(),
                    starts_on: localDate,
                    ends_on: localDate,
                    time_zone: ianaTimeZone,
                  })
                  .strict(),
              )
              .max(20)
              .default([]),
            freshness: instant.nullable(),
          })
          .strict()
          .optional(),
        library: z
          .object({ captured: z.number().int().nonnegative(), freshness: instant.nullable() })
          .strict()
          .optional(),
      })
      .strict(),
    as_of: instant,
  })
  .strict();
const dailyRecordMealTypeSchema = z.enum(["breakfast", "lunch", "dinner", "snack", "other"]);
export const dailyRecordExpectationsSchema = z
  .object({
    minimum_meal_records: z.number().int().min(0).max(10).default(0),
    expected_meal_types: z.array(dailyRecordMealTypeSchema).max(5).default([]),
    minimum_purchase_records: z.number().int().min(0).max(50).default(0),
    minimum_money_entries: z.number().int().min(0).max(50).default(0),
  })
  .strict();
export const dailyRecordCheckInputSchema = z
  .object({
    date: localDate,
    time_zone: ianaTimeZone,
    expectations: dailyRecordExpectationsSchema.default({
      minimum_meal_records: 0,
      expected_meal_types: [],
      minimum_purchase_records: 0,
      minimum_money_entries: 0,
    }),
  })
  .strict();
export const dailyRecordCheckResultSchema = z
  .object({
    date: localDate,
    time_zone: ianaTimeZone,
    expectations: dailyRecordExpectationsSchema,
    meals: z
      .object({
        diary_state: z.enum(["complete", "partial", "recheck", "unknown"]).optional(),
        count: z.number().int().nonnegative(),
        by_period: z.array(
          z
            .object({
              period: z.enum(["morning", "midday", "afternoon", "evening", "late_night", "unknown"]),
              count: z.number().int().nonnegative(),
            })
            .strict(),
        ),
        by_type: z.array(
          z.object({ meal_type: dailyRecordMealTypeSchema, count: z.number().int().nonnegative() }).strict(),
        ),
        expectation_status: z.enum(["met", "missing", "not_configured"]),
      })
      .strict(),
    purchases: z
      .object({
        records: z.number().int().nonnegative(),
        with_payment: z.number().int().nonnegative(),
        expectation_status: z.enum(["met", "missing", "not_configured"]),
      })
      .strict(),
    money: z
      .object({
        entries: z.number().int().nonnegative(),
        by_type: z.array(
          z
            .object({
              entry_type: z.enum(["expense", "income", "refund"]),
              count: z.number().int().nonnegative(),
            })
            .strict(),
        ),
        expectation_status: z.enum(["met", "missing", "not_configured"]),
      })
      .strict(),
    health: z
      .object({
        facts: z.number().int().nonnegative(),
        by_kind: z.array(
          z
            .object({
              kind: z.enum([
                "measurement",
                "observation",
                "wellbeing",
                "sleep",
                "workout",
                "activity",
                "habit",
              ]),
              count: z.number().int().nonnegative(),
            })
            .strict(),
        ),
        steps: z.number().int().nonnegative().nullable(),
        sources: z.array(
          z
            .object({
              source_type: z.string(),
              instance_key: z.string(),
              permission_state: z.string(),
              cursor_states: z.array(z.string()),
              last_sync_at: instant.nullable(),
              status: z.enum(["ok", "issue"]),
            })
            .strict(),
        ),
        sleep_check: z
          .object({
            wake_date: localDate,
            sessions: z.number().int().nonnegative(),
            status: z.enum(["recorded", "awaiting_sync", "sync_issue"]),
          })
          .strict(),
        goal_expectations_applied: z.literal(false),
        goal_gaps: z.array(z.string()).max(0),
      })
      .strict(),
    confirmed_omissions: z
      .array(
        z
          .object({
            code: z.enum([
              "meal_records_below_minimum",
              "expected_meal_type_missing",
              "purchase_records_below_minimum",
              "money_entries_below_minimum",
            ]),
            domain: z.enum(["meals", "purchases", "money"]),
            message: z.string(),
          })
          .strict(),
      )
      .max(10),
    actionable_messages: z.array(z.string()).max(3),
    as_of: instant,
  })
  .strict();
export const lifeTimelineInputSchema = z
  .object({
    time_zone: ianaTimeZone.optional(),
    exclude_captures: z.boolean().optional(),
    view: z.enum(["events", "facts"]).optional(),
    domains: z.array(lifeOverviewDomainSchema).min(1).max(5).optional(),
    limit: z.number().int().min(1).max(100).default(30),
    cursor: z.string().max(1_000).optional(),
  })
  .strict();
export const lifeTimelineItemSchema = z
  .object({
    domain: z.enum(["meals", "money", "health", "travel", "library", "items", "plans"]),
    kind: z.string(),
    id: stableId,
    happened_at: instant,
    happened_on: localDate.optional(),
    has_exact_time: z.boolean().optional(),
    title: z.string(),
    amount: storedAmount.optional(),
    currency: currencyCode.optional(),
    record_id: stableId.optional(),
    batch_id: z.string().max(200).optional(),
  })
  .strict();
export const lifeTimelineResultSchema = z
  .object({ items: z.array(lifeTimelineItemSchema), next_cursor: z.string().nullable(), as_of: instant })
  .strict();
const dayScopeSchema = z.object({
  date: localDate,
  time_zone: ianaTimeZone,
  view: z.enum(["events", "facts"]).optional(),
  domain: lifeTimelineItemSchema.shape.domain.optional(),
});
const dayCountSchema = z.object({ date: localDate, total: z.number().int().positive() }).strict();
export const lifeDayInputSchema = dayScopeSchema
  .extend({
    include_month: z.boolean().optional(),
    limit: z.number().int().min(1).max(100).default(30),
    cursor: z.string().max(1000).optional(),
  })
  .strict();
export const lifeDayRelatedSchema = z
  .object({
    domain: z.enum(["meals", "money", "travel", "library", "items"]),
    kind: z.string(),
    id: stableId,
    title: z.string(),
  })
  .strict();
export const lifeDayResultSchema = z
  .object({
    date: localDate,
    time_zone: ianaTimeZone,
    authorized_domains: z.array(lifeTimelineItemSchema.shape.domain).max(7),
    items: z
      .array(lifeTimelineItemSchema.extend({ related: z.array(lifeDayRelatedSchema).max(20) }))
      .max(100),
    total: z.number().int().nonnegative(),
    next_cursor: z.string().nullable(),
    as_of: instant,
    month_days: z.array(dayCountSchema).max(31).optional(),
  })
  .strict();
export const lifeMemoriesInputSchema = dayScopeSchema.strict();
export const lifeMemoriesResultSchema = z
  .object({
    date: localDate,
    time_zone: ianaTimeZone,
    authorized_domains: z.array(lifeTimelineItemSchema.shape.domain).max(7),
    items: z.array(lifeTimelineItemSchema.extend({ years_ago: z.number().int().min(1).max(5) })).max(100),
    as_of: instant,
    days: z.array(dayCountSchema).max(5).optional(),
  })
  .strict();
export const lifeSearchInputSchema = z
  .object({
    view: z.enum(["events", "facts"]).optional(),
    q: z
      .string()
      .trim()
      .max(200)
      .default("")
      .describe("Search text. Omit only when both from_on and to_on_exclusive define a bounded date window."),
    types: z.array(lifeOverviewDomainSchema).min(1).max(5).optional(),
    from_on: localDate.optional(),
    to_on_exclusive: localDate.optional(),
    limit: z.number().int().min(1).max(100).default(30),
    cursor: z.string().max(1_000).optional(),
  })
  .strict()
  .refine((value) => !value.from_on || !value.to_on_exclusive || value.to_on_exclusive > value.from_on, {
    path: ["to_on_exclusive"],
    message: "to_on_exclusive must be after from_on",
  })
  .refine((value) => value.q.length > 0 || Boolean(value.from_on && value.to_on_exclusive), {
    path: ["q"],
    message: "provide search text or both date boundaries",
  });
export const lifeSearchItemSchema = z
  .object({
    capture_order_id: stableId.optional(),
    domain: lifeOverviewDomainSchema,
    kind: z.string(),
    id: stableId,
    title: z.string(),
    supporting: z.string().nullable(),
    happened_on: localDate,
    amount: storedAmount.optional(),
    currency: currencyCode.optional(),
    record_id: stableId.optional(),
  })
  .strict();
export const lifeSearchResultSchema = z
  .object({
    items: z.array(lifeSearchItemSchema),
    next_cursor: z.string().nullable(),
    as_of: instant,
    applied_filters: z
      .object({
        q: z.string(),
        types: z.array(lifeOverviewDomainSchema),
        from_on: localDate.nullable(),
        to_on_exclusive: localDate.nullable(),
      })
      .strict(),
  })
  .strict();
export const consumptionScopeSchema = z.enum([
  "restaurant_delivery",
  "grocery_delivery",
  "dine_in",
  "takeaway",
  "physical_retail",
  "drink_snack",
  "other",
  "unknown",
]);
export const consumptionItemCategorySchema = z.enum([
  "dish",
  "staple",
  "snack",
  "beverage",
  "fresh_food",
  "daily_goods",
  "other",
  "unknown",
]);
export const consumptionStatsInputSchema = z
  .object({
    merchant: z.string().trim().min(1).max(500).optional(),
    order_offset: z.number().int().nonnegative().max(100_000).optional(),
    from_on: localDate,
    to_on_exclusive: localDate,
    time_zone: ianaTimeZone,
    scopes: z.array(consumptionScopeSchema).min(1).max(8).optional(),
    categories: z.array(consumptionItemCategorySchema).min(1).max(8).optional(),
    merchant_rank_by: z.enum(["orders", "gross_spend", "net_spend"]).default("orders"),
    item_rank_by: z
      .enum(["purchased_orders", "confirmed_consumptions", "line_spend"])
      .default("purchased_orders"),
    currency: currencyCode.optional(),
    limit: z.number().int().min(1).max(100).default(20),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.to_on_exclusive <= value.from_on)
      context.addIssue({
        code: "custom",
        path: ["to_on_exclusive"],
        message: "to_on_exclusive must be after from_on",
      });
    if (
      Date.parse(`${value.to_on_exclusive}T00:00:00Z`) - Date.parse(`${value.from_on}T00:00:00Z`) >
      370 * 86_400_000
    )
      context.addIssue({
        code: "custom",
        path: ["from_on"],
        message: "consumption statistics are limited to twelve months",
      });
    if ((value.merchant_rank_by !== "orders" || value.item_rank_by === "line_spend") && !value.currency)
      context.addIssue({
        code: "custom",
        path: ["currency"],
        message: "currency is required for monetary ranking",
      });
  });
const consumptionMoneySchema = z
  .object({ currency: currencyCode, gross: storedAmount, refund: storedAmount, net: signedStoredAmount })
  .strict();
const consumptionClassificationSourceSchema = z.enum(["explicit", "meal_link", "rule", "scene", "unknown"]);
export const consumptionStatsResultSchema = z
  .object({
    algorithm_version: z.literal("consumption-stats-v1"),
    order_page: z
      .object({
        items: z
          .array(
            z
              .object({
                record_id: stableId,
                title: z.string(),
                occurred_on: localDate,
                currency: currencyCode.nullable(),
                amount: storedAmount.nullable(),
              })
              .strict(),
          )
          .max(50),
        next_offset: z.number().int().nonnegative().nullable(),
        total: z.number().int().nonnegative(),
      })
      .strict()
      .optional(),
    window: z
      .object({
        from_on: localDate,
        to_on_exclusive: localDate,
        time_zone: ianaTimeZone,
        refund_attribution: z.literal("original_purchase_month"),
      })
      .strict(),
    applied_filters: z
      .object({
        scopes: z.array(consumptionScopeSchema),
        categories: z.array(consumptionItemCategorySchema),
        merchant_rank_by: z.enum(["orders", "gross_spend", "net_spend"]),
        item_rank_by: z.enum(["purchased_orders", "confirmed_consumptions", "line_spend"]),
        currency: currencyCode.nullable(),
        limit: z.number().int().positive(),
      })
      .strict(),
    monthly: z.array(
      z
        .object({
          month: z.string().regex(/^\d{4}-\d{2}$/u),
          orders: z.number().int().nonnegative(),
          confirmed_meals: z.number().int().nonnegative(),
          spend: z.array(consumptionMoneySchema),
        })
        .strict(),
    ),
    merchants: z.array(
      z
        .object({
          canonical_name: z.string(),
          raw_names: z.array(z.string()),
          normalization: z.array(z.enum(["unicode_nfkc", "whitespace", "punctuation", "personal_alias"])),
          scope: consumptionScopeSchema,
          scope_source: consumptionClassificationSourceSchema,
          orders: z.number().int().nonnegative(),
          confirmed_meals: z.number().int().nonnegative(),
          spend: z.array(consumptionMoneySchema),
        })
        .strict(),
    ),
    items: z.array(
      z
        .object({
          canonical_name: z.string(),
          raw_names: z.array(z.string()),
          normalization: z.array(z.enum(["unicode_nfkc", "whitespace", "punctuation", "personal_alias"])),
          category: consumptionItemCategorySchema,
          category_source: consumptionClassificationSourceSchema,
          purchased_orders: z.number().int().nonnegative(),
          confirmed_consumptions: z.number().int().nonnegative(),
          line_spend: z.array(z.object({ currency: currencyCode, amount: storedAmount }).strict()),
          quantities: z.array(
            z
              .object({
                basis: z.enum(["purchased", "consumed"]),
                unit: z.string(),
                quantity: storedAmount,
                records: z.number().int().positive(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
    time_distribution: z.array(
      z
        .object({
          bucket: z.enum(["morning", "lunch", "afternoon", "dinner", "late_night", "unknown"]),
          orders: z.number().int().nonnegative(),
          confirmed_meals: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    coverage: z
      .object({
        orders: z.number().int().nonnegative(),
        merchant_known: z.number().int().nonnegative(),
        scope_explicit: z.number().int().nonnegative(),
        scope_derived: z.number().int().nonnegative(),
        scope_unknown: z.number().int().nonnegative(),
        payment_known: z.number().int().nonnegative(),
        timestamp_known: z.number().int().nonnegative(),
        meal_linked_orders: z.number().int().nonnegative(),
        item_lines: z.number().int().nonnegative(),
        included_item_lines: z.number().int().nonnegative(),
        excluded_service_lines: z.number().int().nonnegative(),
        excluded_folded_lines: z.number().int().nonnegative(),
        folded_orders: z.number().int().nonnegative(),
        supplemented_orders: z.number().int().nonnegative(),
        complete_item_orders: z.number().int().nonnegative(),
        item_category_explicit: z.number().int().nonnegative(),
        item_category_derived: z.number().int().nonnegative(),
        item_category_unknown: z.number().int().nonnegative(),
        money_authorized: z.boolean(),
      })
      .strict(),
    unknowns: z
      .object({
        merchants: z.array(z.object({ name: z.string(), orders: z.number().int().positive() }).strict()),
        items: z.array(z.object({ name: z.string(), occurrences: z.number().int().positive() }).strict()),
      })
      .strict(),
    as_of: instant,
  })
  .strict();
export const lifeRecordSectionSchema = z.enum(["meal", "purchase", "money", "sources"]);
export const lifeRecordInputSchema = z
  .object({ id: stableId, sections: z.array(lifeRecordSectionSchema).min(1).max(4).optional() })
  .strict();
export const resourceDetailInputSchema = z.object({ id: stableId }).strict();
export const recurringSuggestionSchema = z
  .object({
    title: z.string().min(1).max(200),
    amount: cnyAmount,
    previous_amount: cnyAmount.nullable(),
    next_due_on: localDate,
    anchor_on: localDate,
    evidence: z
      .array(z.object({ record_id: stableId, occurred_on: localDate, amount: cnyAmount }).strict())
      .min(3)
      .max(6),
  })
  .strict();
export type RecurringSuggestion = z.infer<typeof recurringSuggestionSchema>;
export const recurringSuggestionsResultSchema = z
  .object({ items: z.array(recurringSuggestionSchema).max(50), truncated: z.boolean() })
  .strict();
export const moneyPlanningInputSchema = z
  .object({ period: z.string().regex(/^(?:0{3}[1-9]|0{2}[1-9]\d|0[1-9]\d{2}|[1-9]\d{3})-(0[1-9]|1[0-2])$/u) })
  .strict();
export const moneyImportReviewInputSchema = z.object({ batch_id: stableId }).strict();
export const moneyImportMonthInputSchema = z
  .object({ period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/u) })
  .strict();
export const moneyImportMonthResultSchema = z
  .object({
    period: z.string(),
    pending_preview: z
      .array(
        z
          .object({
            id: stableId,
            batch_id: stableId,
            source_name: z.string(),
            platform: moneyImportPlatformSchema,
            source_account: z.string(),
            counterparty: z.string(),
            occurred_on: z.string(),
            amount: z.string(),
            is_duplicate: z.boolean(),
            category_missing: z.boolean(),
            refund_unlinked: z.boolean(),
            needs_data: z.boolean(),
          })
          .strict(),
      )
      .max(80)
      .optional(),
    total_batches: z.number().int().nonnegative().optional(),
    truncated: z.boolean().optional(),
    batches: z
      .array(
        z
          .object({
            id: stableId,
            source_name: z.string(),
            platform: moneyImportPlatformSchema.optional(),
            source_account: z.string().optional(),
            status: z.enum(["review", "completed"]),
            created_at: instant,
            total: z.number().int().nonnegative(),
            unconfirmed: z.number().int().nonnegative(),
            duplicates: z.number().int().nonnegative(),
            uncategorized: z.number().int().nonnegative(),
            refunds_unlinked: z.number().int().nonnegative(),
          })
          .strict(),
      )
      .max(100),
    totals: z
      .object({
        unconfirmed: z.number().int().nonnegative(),
        duplicates: z.number().int().nonnegative(),
        uncategorized: z.number().int().nonnegative(),
        refunds_unlinked: z.number().int().nonnegative(),
      })
      .strict(),
    as_of: instant,
  })
  .strict();
export const foodCatalogInputSchema = z
  .object({
    query: z.string().trim().min(1).max(200).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export const foodCatalogResultSchema = z
  .object({
    foods: z.array(
      z
        .object({
          id: stableId,
          name: z.string(),
          serving_amount: canonicalDecimal.nullable(),
          serving_unit: z.string().nullable(),
          nutrients: z.record(z.string(), z.unknown()),
          provenance: z.string().nullable(),
          state: z.enum(["active", "archived"]),
          revision: z.number().int().positive(),
        })
        .strict(),
    ),
    recipes: z.array(
      z
        .object({
          id: stableId,
          title: z.string(),
          servings: positiveDecimal,
          instructions: z.string().nullable(),
          source_url: z.url().nullable(),
          state: z.enum(["active", "archived"]),
          revision: z.number().int().positive(),
          items: z.array(
            z.object({ position: z.number().int().nonnegative(), snapshot: savedRecipeItemSchema }).strict(),
          ),
        })
        .strict(),
    ),
    as_of: instant,
  })
  .strict();
export const kitchenRecordInputSchema = z
  .object({
    kind: z.enum(["meal_plan", "shopping_list", "food_stock_lot", "recipe"]),
    id: stableId,
  })
  .strict();
export const kitchenRecordResultSchema = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("meal_plan"), record: mealPlanningResultSchema.shape.meal_plans.element })
    .strict(),
  z
    .object({
      kind: z.literal("shopping_list"),
      record: mealPlanningResultSchema.shape.shopping_lists.element,
    })
    .strict(),
  z
    .object({ kind: z.literal("food_stock_lot"), record: mealPlanningResultSchema.shape.stock_lots.element })
    .strict(),
  z.object({ kind: z.literal("recipe"), record: foodCatalogResultSchema.shape.recipes.element }).strict(),
]);

export const moneyImportProposedSchema = z
  .object({
    entry_type: z.enum(["expense", "income", "refund"]).optional(),
    amount: cnyAmount.optional(),
    currency: z.literal("CNY").optional(),
    occurred_on: localDate.optional(),
    occurred_at: instant.optional(),
    time_zone: ianaTimeZone.optional(),
    counterparty: z.string().optional(),
    category: z.string().optional(),
    payment_method: z.string().optional(),
    note: z.string().optional(),
  })
  .strict();
export const moneyImportReviewResultSchema = z
  .object({
    batch: z
      .object({
        id: stableId,
        source_name: z.string(),
        platform: moneyImportPlatformSchema.optional(),
        source_account: z.string().optional(),
        parser_version: z.string().optional(),
        format: z.enum(["csv", "json", "markdown"]),
        content_hash: z.string(),
        status: z.enum(["review", "completed"]),
        total: z.number().int().nonnegative(),
        pending: z.number().int().nonnegative(),
        confirmed: z.number().int().nonnegative(),
        ignored: z.number().int().nonnegative(),
        invalid: z.number().int().nonnegative(),
        created_at: instant,
      })
      .strict(),
    candidates: z
      .array(
        z
          .object({
            id: stableId,
            position: z.number().int().nonnegative(),
            external_id: z.string().nullable(),
            platform: moneyImportPlatformSchema.optional(),
            source_account: z.string().optional(),
            identity_kind: z.enum(["expense", "income", "refund"]).nullable().optional(),
            duplicate_of_candidate_id: stableId.nullable().optional(),
            raw: z.record(z.string(), z.unknown()),
            source_proposed: moneyImportProposedSchema.optional(),
            proposed: moneyImportProposedSchema,
            issues: z.array(z.string()),
            warnings: z.array(z.string()),
            applied_rule_ids: z.array(stableId),
            status: z.enum(["pending", "invalid", "confirmed", "ignored"]),
            duplicate_of_record_id: stableId.nullable(),
            linked_record_id: stableId.nullable(),
            revision: z.number().int().positive(),
          })
          .strict(),
      )
      .max(500),
    rules: z
      .array(
        z
          .object({
            id: stableId,
            match_value: z.string(),
            replacements: moneyImportRuleReplacementsSchema,
            state: z.enum(["active", "disabled"]),
            revision: z.number().int().positive(),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();
export const healthDailyInputSchema = z.object({ date: localDate }).strict();
export const workoutProgressionInputSchema = z.object({ plan_id: stableId.optional() }).strict();
export const workoutProgressionResultSchema = z
  .object({
    plans: z.array(
      z
        .object({
          id: stableId,
          title: z.string(),
          revision: z.number().int().positive(),
          status: z.enum(["no_execution", "missing_data", "hold", "increase_duration"]),
          reason: z.string(),
          next_duration_minutes: z.number().int().nonnegative().nullable(),
          evidence: z.array(
            z
              .object({
                id: stableId,
                occurred_on: localDate,
                session_type: z.string(),
                duration_minutes: z.number().int().nonnegative().nullable(),
                rpe: z.number().int().min(0).max(10).nullable(),
                revision: z.number().int().positive(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
    as_of: instant,
  })
  .strict();
// Three calendar years can include a leap day.
export const healthSleepInsightsInputSchema = z
  .object({ to: localDate, days: trendDays.default(30) })
  .strict()
  .refine((input) => supportsTrendWindow(input), {
    path: ["to"],
    message: "date must allow the requested window",
  });
export const healthSleepInsightsResultSchema = z
  .object({
    from: localDate,
    to: localDate,
    nights: z.number().int().nonnegative(),
    bedtime_nights: z.number().int().nonnegative(),
    average_minutes: z.number().int().nonnegative().nullable(),
    at_least_seven_hours: z.number().int().nonnegative(),
    average_efficiency_percent: z.number().int().min(0).max(100).nullable(),
    efficiency_nights: z.number().int().nonnegative(),
    deep_percent: z.number().int().nonnegative().nullable(),
    rem_percent: z.number().int().nonnegative().nullable(),
    average_bedtime: z
      .string()
      .regex(/^\d{2}:\d{2}$/u)
      .nullable(),
    bedtime_variation_minutes: z.number().int().nonnegative().nullable(),
    source_types: z.array(z.string()),
    as_of: instant,
  })
  .strict();
const healthRecordRawSchema = z
  .object({
    id: stableId,
    record_type: healthRawRecordTypeSchema,
    client_record_id: z.string(),
    current_version: z.number().int().nonnegative(),
    state: z.enum(["pending", "normalized", "failed", "deleted", "quarantined"]),
    parse_version: z.string().nullable(),
    source_instance_id: stableId,
    source_type: z.string().nullable(),
    source_instance_key: z.string().nullable(),
  })
  .strict();
const healthRecordMeasurementFactSchema = z
  .object({
    can_void: z.boolean().optional(),
    id: stableId,
    metric: z.enum([
      "weight",
      "body_fat",
      "heart_rate",
      "blood_pressure_systolic",
      "blood_pressure_diastolic",
      "temperature",
      "sleep_duration",
      "steps",
      "custom",
    ]),
    value: canonicalDecimal,
    unit: z.string(),
    label: z.string().nullable(),
    occurred_on: localDate,
    occurred_at: instant.nullable(),
    time_zone: ianaTimeZone,
    note: z.string().nullable(),
    source_id: stableId.nullable(),
    raw_id: stableId.nullable(),
    group_id: stableId.nullable(),
    autofilled: z.boolean(),
    effective: z.boolean(),
    revision: z.number().int().positive(),
    created_at: instant,
  })
  .strict();
const healthRecordRelatedObservationSchema = z
  .object({
    id: stableId,
    metric_key: healthObservationMetricSchema,
    value: canonicalDecimal,
    unit: z.string(),
    original_field: z.string().nullable(),
    autofilled: z.boolean(),
  })
  .strict();
const healthRecordObservationFactSchema = z
  .object({
    id: stableId,
    raw_id: stableId,
    raw_version: z.number().int().nonnegative(),
    metric_key: healthObservationMetricSchema,
    position: z.number().int().nonnegative(),
    value: canonicalDecimal,
    unit: z.string(),
    occurred_on: localDate,
    occurred_at: instant.nullable(),
    time_zone: ianaTimeZone,
    group_id: stableId,
    group_kind: z.enum(["measurement", "legacy_daily_form", "lab_report", "fitness_test"]),
    original_field: z.string().nullable(),
    autofilled: z.boolean(),
    effective: z.boolean(),
    revision: z.number().int().positive(),
    created_at: instant,
    related_observations: z.array(healthRecordRelatedObservationSchema).max(100),
  })
  .strict();
const healthRecordWellbeingFactSchema = z
  .object({
    id: stableId,
    raw_id: stableId,
    raw_version: z.number().int().nonnegative(),
    occurred_on: localDate,
    time_zone: ianaTimeZone,
    mood_score: z.number().int().min(0).max(10).nullable(),
    energy_level: z.number().int().min(0).max(10).nullable(),
    sleep_quality: z.number().int().min(0).max(10).nullable(),
    morning_erection: z.boolean().nullable(),
    notes: z.string().nullable(),
    effective: z.boolean(),
    revision: z.number().int().positive(),
    created_at: instant,
  })
  .strict();
const sleepIntervalSchema = z
  .object({ start: instant, end: instant, stage: z.enum(["awake", "rem", "light", "deep"]) })
  .strict();
const workoutLocationSchema = z
  .object({ at: instant, latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) })
  .strict();
const workoutSampleSchema = z
  .object({
    at: instant,
    heart_rate: z.number().positive().optional(),
    speed_mps: z.number().nonnegative().optional(),
  })
  .strict();
const healthRecordSleepFactSchema = z
  .object({
    stage_intervals: z.array(sleepIntervalSchema).max(4096).optional(),
    provider_sleep_score: z.number().int().min(0).max(100).optional(),
    id: stableId,
    raw_id: stableId,
    raw_version: z.number().int().nonnegative(),
    wake_date: localDate,
    time_zone: ianaTimeZone,
    started_at: instant.nullable(),
    ended_at: instant.nullable(),
    total_minutes: z.number().int().nonnegative(),
    deep_minutes: z.number().int().nonnegative().nullable(),
    light_minutes: z.number().int().nonnegative().nullable(),
    rem_minutes: z.number().int().nonnegative().nullable(),
    awake_minutes: z.number().int().nonnegative().nullable(),
    effective: z.boolean(),
    revision: z.number().int().positive(),
    created_at: instant,
  })
  .strict();
const healthRecordWorkoutFactSchema = z
  .object({
    route_points: z.array(workoutLocationSchema).max(1200).optional(),
    exercise_samples: z.array(workoutSampleSchema).max(1200).optional(),
    id: stableId,
    raw_id: stableId.nullable(),
    raw_version: z.number().int().nonnegative().nullable(),
    plan_id: stableId.nullable(),
    occurred_on: localDate,
    time_zone: ianaTimeZone,
    session_type: z.string(),
    started_at: instant.nullable(),
    duration_minutes: z.number().int().nonnegative().nullable(),
    distance_km: canonicalDecimal.nullable(),
    calories_kcal: canonicalDecimal.nullable(),
    rpe: z.number().int().min(0).max(10).nullable(),
    heart_rate_avg: z.number().int().positive().nullable(),
    detail: z.json().nullable(),
    effective: z.boolean(),
    revision: z.number().int().positive(),
    created_at: instant,
  })
  .strict();
const healthRecordActivityFactSchema = z
  .object({
    id: stableId,
    raw_id: stableId,
    raw_version: z.number().int().nonnegative(),
    occurred_on: localDate,
    time_zone: ianaTimeZone,
    steps: z.number().int().nonnegative().nullable(),
    active_minutes: z.number().int().nonnegative().nullable(),
    device_calories_kcal: canonicalDecimal.nullable(),
    workout_calories_kcal: canonicalDecimal.nullable(),
    effective_calories_kcal: canonicalDecimal.nullable(),
    field_sources: z.record(z.string(), z.string()),
    effective: z.boolean(),
    revision: z.number().int().positive(),
    created_at: instant,
    steps_started_at: instant.nullable(),
    steps_ended_at: instant.nullable(),
    steps_origin: z.string().nullable(),
  })
  .strict();
const healthRecordHabitFactSchema = z
  .object({
    id: stableId,
    raw_id: stableId,
    raw_version: z.number().int().nonnegative(),
    occurred_on: localDate,
    time_zone: ianaTimeZone,
    habit_key: z.string(),
    done_count: z.number().int().nonnegative(),
    explicit_denial: z.boolean(),
    note: z.string().nullable(),
    effective: z.boolean(),
    revision: z.number().int().positive(),
    created_at: instant,
  })
  .strict();
const healthRecordBranch = <Kind extends string, Fact extends z.ZodType>(kind: Kind, fact: Fact) =>
  z
    .object({
      kind: z.literal(kind),
      fact,
      source: lifeRecordSourceSchema.nullable(),
      raw: healthRecordRawSchema.nullable(),
    })
    .strict();
export const healthRecordResultSchema = z.discriminatedUnion("kind", [
  healthRecordBranch("measurement", healthRecordMeasurementFactSchema),
  healthRecordBranch("observation", healthRecordObservationFactSchema),
  healthRecordBranch("daily_wellbeing", healthRecordWellbeingFactSchema),
  healthRecordBranch("sleep_session", healthRecordSleepFactSchema),
  healthRecordBranch("workout_session", healthRecordWorkoutFactSchema),
  healthRecordBranch("daily_activity", healthRecordActivityFactSchema),
  healthRecordBranch("habit_log", healthRecordHabitFactSchema),
]);
const healthDailySleepSourceSchema = z
  .object({
    id: stableId,
    total_minutes: z.number().int().nonnegative(),
    deep_minutes: z.number().int().nonnegative().nullable(),
    light_minutes: z.number().int().nonnegative().nullable(),
    rem_minutes: z.number().int().nonnegative().nullable(),
    awake_minutes: z.number().int().nonnegative().nullable(),
    source_type: z.string(),
    instance_key: z.string().nullable(),
    raw_id: stableId.nullable(),
  })
  .strict();
export const healthDailyResultSchema = z
  .object({
    occurred_on: localDate,
    algorithm_version: z.string(),
    result: z
      .object({
        facts: z
          .array(
            z
              .object({
                kind: z.enum(["observation", "measurement"]),
                id: stableId,
                key: z.string(),
                value: canonicalDecimal,
                unit: z.string(),
              })
              .strict(),
          )
          .max(10_000),
        activity: z
          .object({
            steps: z.number().int().nonnegative().nullable(),
            steps_reconciliation: z
              .object({
                steps: z.number().int().nonnegative().nullable(),
                selected_origin: z.string().nullable(),
                policy: z.literal("nonoverlap-origin-max-v1"),
                day_attribution: z.literal("interval_start"),
              })
              .strict(),
            active_minutes: z.number().int().nonnegative().nullable(),
            device_summary_calories_kcal: canonicalDecimal.nullable(),
            workout_sum_calories_kcal: canonicalDecimal.nullable(),
            calories_kcal: canonicalDecimal.nullable(),
            calories_source: z.enum(["device_summary", "workout_sum", "equal"]).nullable(),
          })
          .strict()
          .nullable(),
        sleep: healthDailySleepSourceSchema
          .extend({
            window: z
              .object({
                started_at: instant.nullable(),
                ended_at: instant.nullable(),
                time_zone: ianaTimeZone.nullable(),
              })
              .strict()
              .optional(),
            selection_policy: z.literal("longest_effective_session"),
            total_day_minutes: z.number().int().nonnegative(),
            naps: z.array(healthDailySleepSourceSchema),
            sources: z.array(
              z
                .object({
                  session_id: stableId,
                  source_type: z.string(),
                  instance_key: z.string().nullable(),
                  raw_id: stableId.nullable(),
                })
                .strict(),
            ),
          })
          .strict()
          .nullable(),
        wellbeing: z
          .array(
            z
              .object({
                mood_score: z.number().int().min(0).max(10).nullable(),
                energy_level: z.number().int().min(0).max(10).nullable(),
                sleep_quality: z.number().int().min(0).max(10).nullable(),
                morning_erection: z.boolean().nullable(),
                notes: z.string().nullable(),
              })
              .strict(),
          )
          .max(1_000),
        workouts: z
          .array(
            z
              .object({
                id: stableId,
                session_type: z.string(),
                time_zone: ianaTimeZone.optional(),
                started_at: instant.nullable(),
                duration_minutes: z.number().int().nonnegative().nullable(),
                distance_km: canonicalDecimal.nullable(),
                calories_kcal: canonicalDecimal.nullable(),
                rpe: z.number().int().min(0).max(10).nullable(),
                heart_rate_avg: z.number().int().positive().nullable(),
                detail: z.json().nullable(),
              })
              .strict(),
          )
          .max(1_000),
        habits: z
          .array(
            z
              .object({
                id: stableId,
                habit_key: z.string(),
                done_count: z.number().int().nonnegative(),
                explicit_denial: z.boolean(),
                note: z.string().nullable(),
              })
              .strict(),
          )
          .max(1_000),
      })
      .strict(),
    source_set_hash: z.string().regex(/^[0-9a-f]{64}$/u),
    revision: z.number().int().positive(),
    updated_at: instant,
  })
  .strict();
export const healthWeekInputSchema = z
  .object({ to: localDate.min(10).refine((day) => day >= "0002-01-01"), days: trendDays.default(7) })
  .strict()
  .refine((input) => supportsTrendWindow(input), {
    path: ["to"],
    message: "date must allow the requested window",
  });
export const healthWeekResultSchema = z
  .object({
    to: localDate,
    period_days: trendDays.optional(),
    days: z
      .array(
        z
          .object({
            occurred_on: localDate,
            result: healthDailyResultSchema.shape.result.pick({ sleep: true, activity: true }).extend({
              facts: healthDailyResultSchema.shape.result.shape.facts.optional(),
              workouts: z
                .array(
                  healthDailyResultSchema.shape.result.shape.workouts.element.pick({
                    id: true,
                    session_type: true,
                    duration_minutes: true,
                    distance_km: true,
                    calories_kcal: true,
                  }),
                )
                .max(1000)
                .optional(),
            }),
          })
          .strict(),
      )
      .max(maxTrendDays),
  })
  .strict();

export const healthReleaseHistoryInputSchema = z
  .object({ from: localDate, to: localDate, limit: z.number().int().min(1).max(1000).default(1000) })
  .strict()
  .refine(
    (value) => value.to >= value.from && Date.parse(value.to) - Date.parse(value.from) <= 365 * 86400000,
    { path: ["to"], message: "choose an ordered window of at most 366 days" },
  );
export const healthReleaseHistoryResultSchema = z
  .object({
    from: localDate,
    to: localDate,
    items: z.array(
      z
        .object({
          id: stableId,
          occurred_on: localDate,
          time_zone: ianaTimeZone,
          started_at: instant.nullable(),
          duration_minutes: z.number().nonnegative().nullable(),
          done_count: z.number().int().nonnegative(),
          explicit_denial: z.boolean(),
          note: z.string().nullable(),
          source_type: z.string(),
          revision: z.number().int().positive(),
        })
        .strict(),
    ),
    total_count: z.number().int().nonnegative(),
    recorded_days: z.number().int().nonnegative(),
    latest_on: localDate.nullable(),
    truncated: z.boolean(),
    as_of: instant,
  })
  .strict();
export const healthTrendInputSchema = z
  .object({
    original_field: z.string().trim().min(1).max(200).optional(),
    metric_key: z.string().trim().min(1).max(100),
    from: localDate.optional(),
    to: localDate.optional(),
    limit: z.number().int().min(2).max(1000).default(100),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.to >= value.from, {
    path: ["to"],
    message: "to must not be before from",
  });
export const healthTrendResultSchema = z
  .object({
    metric_key: z.string(),
    points: z.array(
      z
        .object({
          id: stableId,
          occurred_on: localDate,
          occurred_at: instant.nullable(),
          value: canonicalDecimal,
          unit: z.string(),
          source_kind: z.string(),
          original_field: z.string().nullable().optional(),
          revision: z.number().int().positive(),
        })
        .strict(),
    ),
    coverage: z
      .object({
        from: localDate.nullable(),
        to: localDate.nullable(),
        points: z.number().int().nonnegative(),
        truncated: z.boolean(),
      })
      .strict(),
    as_of: instant,
  })
  .strict();
export const healthTrendBatchInputSchema = z
  .object({
    metric_keys: z.array(healthTrendInputSchema.shape.metric_key).min(1).max(32),
    from: localDate.optional(),
    to: localDate.optional(),
    limit: healthTrendInputSchema.shape.limit,
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.to >= value.from, {
    path: ["to"],
    message: "to must not be before from",
  });
export const healthTrendBatchResultSchema = z
  .object({ items: z.array(healthTrendResultSchema).max(32) })
  .strict();
export const healthSourcesInputSchema = z.object({}).strict();
export const healthSourcesResultSchema = z
  .object({
    items: z.array(
      z
        .object({
          id: stableId,
          source_type: z.string(),
          instance_key: z.string(),
          permission_state: z.string(),
          sync_epoch: z.number().int().positive(),
          fingerprint: z.string().nullable(),
          cursors: z.array(
            z
              .object({
                device_id: z.string(),
                record_type: z.string(),
                cursor: z.string().nullable(),
                state: z.string(),
                sync_epoch: z.number().int().positive(),
                updated_at: instant,
              })
              .strict(),
          ),
        })
        .strict(),
    ),
    as_of: instant,
  })
  .strict();
export const getOperationInputSchema = z.object({ execution_id: stableId }).strict();
export const findOperationInputSchema = z.object({ command_id: commandId }).strict();

export type RecordMealInput = z.infer<typeof recordMealInputSchema>;
export type LifeOverviewDomain = z.infer<typeof lifeOverviewDomainSchema>;
export type LifeTimelineItem = z.infer<typeof lifeTimelineItemSchema>;
export type LifeSearchItem = z.infer<typeof lifeSearchItemSchema>;
export type DailyRecordCheckInput = z.infer<typeof dailyRecordCheckInputSchema>;
export type DailyRecordCheckResult = z.infer<typeof dailyRecordCheckResultSchema>;
export type ConsumptionStatsInput = z.infer<typeof consumptionStatsInputSchema>;
export type ConsumptionStatsResult = z.infer<typeof consumptionStatsResultSchema>;
export type UseCycleStatus = z.infer<typeof useCycleStatusSchema>;
export type RecordMealCommand = z.infer<typeof recordMealCommandEnvelopeSchema>;
export type WriteCapabilityName = z.infer<typeof writeCapabilityNameSchema>;
export type UniversalCommandEnvelope = z.infer<typeof universalCommandEnvelopeSchema>;
export type CommandEnvelope = z.infer<typeof commandEnvelopeSchema>;
export type ExecutionResult = z.infer<typeof executionResultSchema>;
export type OperationError = z.infer<typeof operationErrorSchema>;
export type MealView = z.infer<typeof mealViewSchema>;
export type MoneySummary = z.infer<typeof moneySummarySchema>;

// Recurring statement-import history: filters describe uploads, not transaction dates.
export const moneyImportHistoryInputSchema = z
  .object({
    platform: moneyImportPlatformSchema.optional(),
    source_account: z.string().trim().min(1).max(200).optional(),
    status: z.enum(["review", "completed"]).optional(),
    limit: z.number().int().min(1).max(100).default(30),
    cursor: z.string().min(1).max(4000).optional(),
  })
  .strict();
export type MoneyImportHistoryInput = z.infer<typeof moneyImportHistoryInputSchema>;
export const moneyImportHistoryItemSchema = z
  .object({
    id: stableId,
    source_name: z.string(),
    platform: moneyImportPlatformSchema,
    source_account: z.string(),
    parser_version: z.string(),
    format: z.enum(["csv", "json", "markdown"]),
    status: z.enum(["review", "completed"]),
    created_at: instant,
    total: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(),
    invalid: z.number().int().nonnegative(),
    confirmed: z.number().int().nonnegative(),
    ignored: z.number().int().nonnegative(),
    duplicates: z.number().int().nonnegative(),
    first_occurred_on: localDate.nullable(),
    last_occurred_on: localDate.nullable(),
  })
  .strict();
export type MoneyImportHistoryItem = z.infer<typeof moneyImportHistoryItemSchema>;
export const moneyImportHistoryResultSchema = z
  .object({
    items: z.array(moneyImportHistoryItemSchema).max(100),
    next_cursor: z.string().nullable(),
    as_of: instant,
  })
  .strict();
