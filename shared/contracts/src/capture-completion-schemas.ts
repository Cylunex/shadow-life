import { captureMomentsInput, captureMomentsResult } from "./capture-moments.js";
import { setTakeoutReminderSchema, takeoutContextSchema } from "./takeout-reminder.js";
import { z } from "zod";
import {
  recordingSegmentSchema,
  transcriptSpanSchema,
  captureScreenshotSchema,
} from "./capture-suite-schemas.js";
import { activityItemSchema, paymentCaptureContextSchema } from "./activity-schemas.js";
const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,119}$/u);
const zone = z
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
export const captureBehaviorSchema = z.enum([
  "unknown",
  "reading",
  "browsing",
  "communication",
  "shopping",
  "media",
  "work",
  "learning",
  "exercise",
  "travel",
  "rest",
  "other",
]);
export const captureLifeDomainSchema = z.enum([
  "unknown",
  "work",
  "growth",
  "life",
  "health",
  "relationships",
  "leisure",
]);
export const capturePolicySchema = z
  .object({
    process_recordings: z.boolean().default(true),
    process_screenshots: z.boolean().default(true),
    daily_audio_minutes: z.number().int().min(0).max(1440).default(120),
    daily_screenshots: z.number().int().min(0).max(1000).default(50),
    screen_keep_days: z.number().int().min(1).max(365).nullable().default(null),
    audio_keep_days: z.number().int().min(1).max(365).nullable().default(null),
  })
  .strict();
export const setCapturePolicySchema = capturePolicySchema
  .extend({ expected_revision: z.number().int().nonnegative() })
  .strict();
export const classifyActivitySchema = z
  .object({
    id,
    expected_revision: z.number().int().nonnegative(),
    behavior: captureBehaviorSchema,
    life_domain: captureLifeDomainSchema,
    project_id: id.nullable(),
    remember_app: z.boolean().default(false),
  })
  .strict();
export const reclassifyActivitiesSchema = z.object({ ids: z.array(id).min(1).max(100) }).strict();
export const captureGoalSchema = z
  .object({
    id: id.optional(),
    expected_revision: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(200),
    behavior: captureBehaviorSchema.nullable(),
    life_domain: captureLifeDomainSchema.nullable(),
    project_id: id.nullable(),
    period: z.enum(["day", "week"]),
    direction: z.enum(["at_least", "at_most"]),
    minutes: z.number().int().min(1).max(1440),
    active: z.boolean().default(true),
  })
  .strict()
  .refine((v) => (v.id === undefined) === (v.expected_revision === undefined));
export const protectCaptureSchema = z
  .object({ id, kind: z.enum(["activity", "recording"]), protected: z.boolean() })
  .strict();
export const captureRangeSchema = z
  .object({ date: z.iso.date(), time_zone: zone, period: z.enum(["day", "week", "month"]).default("day") })
  .strict();
export const captureSearchSchema = z
  .object({
    q: z.string().trim().max(200).default(""),
    from_on: z.iso.date(),
    to_on_exclusive: z.iso.date(),
    time_zone: zone,
    kind: z.enum(["app_usage", "manual", "screen_text", "stay", "recording"]).optional(),
    app_package: z.string().max(300).optional(),
    behavior: captureBehaviorSchema.optional(),
    life_domain: captureLifeDomainSchema.optional(),
    project_id: id.optional(),
    before_id: id.optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict()
  .refine(
    (v) =>
      Date.parse(v.to_on_exclusive) > Date.parse(v.from_on) &&
      Date.parse(v.to_on_exclusive) - Date.parse(v.from_on) <= 366 * 86400000,
    { message: "Choose a nonempty range of at most 366 days" },
  );
const item = z
  .object({
    linked_ledger: z
      .object({
        record_id: id,
        occurred_on: z.iso.date(),
        occurred_at: z.iso.datetime({ offset: true }).nullable(),
        state: z.enum(["confirmed", "draft", "voided"]),
        payment_method: z.string().nullable(),
      })
      .nullable()
      .optional(),
    payment_context: paymentCaptureContextSchema.nullable().optional(),
    id,
    title: z.string(),
    kind: z.string(),
    started_at: z.iso.datetime({ offset: true }),
    ended_at: z.iso.datetime({ offset: true }),
    time_zone: zone,
    app_package: z.string().nullable(),
    text: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    accuracy_m: z.number().nullable(),
    behavior: captureBehaviorSchema,
    life_domain: captureLifeDomainSchema,
    classification_origin: z.string(),
    revision: z.number().int().positive(),
    classification_revision: z.number().int().nonnegative(),
    project_id: id.nullable(),
    project_title: z.string().nullable(),
    protected: z.boolean(),
    library_item_id: id.nullable(),
  })
  .strict();
export const captureSearchResultSchema = z
  .object({
    items: z.array(item).max(100),
    next_before_id: id.nullable(),
    coverage: z.literal("captured_intervals_only"),
  })
  .strict();
export const captureInsightsResultSchema = z
  .object({
    from_on: z.iso.date(),
    to_on_exclusive: z.iso.date(),
    time_zone: zone,
    observed_seconds: z.number().int().nonnegative(),
    app_usage_seconds: z.number().int().nonnegative(),
    source_count: z.number().int().nonnegative(),
    groups: z.array(
      z
        .object({
          behavior: captureBehaviorSchema,
          life_domain: captureLifeDomainSchema,
          seconds: z.number().int().nonnegative(),
          count: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    apps: z.array(
      z
        .object({
          package_name: z.string(),
          title: z.string(),
          seconds: z.number().int().nonnegative(),
          intervals: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    projects: z.array(
      z
        .object({
          id,
          title: z.string(),
          revision: z.number().int().positive(),
          seconds: z.number().int().nonnegative(),
          count: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    goals: z.array(
      z
        .object({
          id,
          title: z.string(),
          revision: z.number().int().positive(),
          behavior: captureBehaviorSchema.nullable(),
          life_domain: captureLifeDomainSchema.nullable(),
          project_id: id.nullable(),
          period: z.enum(["day", "week"]),
          direction: z.enum(["at_least", "at_most"]),
          target_minutes: z.number().int().positive(),
          observed_seconds: z.number().int().nonnegative(),
          from_on: z.iso.date(),
          to_on_exclusive: z.iso.date(),
          coverage: z.literal("captured_intervals_only"),
        })
        .strict(),
    ),
    daily_facts: z.array(z.object({ label: z.string(), value: z.string(), unit: z.string() }).strict()),
    coverage: z.literal("captured_intervals_only"),
  })
  .strict();
export const capturePolicyResultSchema = z
  .object({
    recent_deletions: z
      .array(
        z
          .object({
            captured_at: z.iso.datetime({ offset: true }),
            deleted_at: z.iso.datetime({ offset: true }),
            kind: z.string(),
          })
          .strict(),
      )
      .max(20),
    revision: z.number().int().nonnegative(),
    policy: capturePolicySchema,
    queued_recordings: z.number().int().nonnegative(),
    failed_recordings: z.number().int().nonnegative(),
    audio_bytes: z.number().nonnegative(),
    recorded_seconds: z.number().nonnegative(),
    processed_today_seconds: z.number().nonnegative(),
    transcription_available: z.boolean(),
  })
  .strict();
export const captureExportSchema = z
  .object({ from_on: z.iso.date(), to_on_exclusive: z.iso.date(), time_zone: zone, before_id: id.optional() })
  .strict()
  .refine(
    (v) =>
      Date.parse(v.to_on_exclusive) > Date.parse(v.from_on) &&
      Date.parse(v.to_on_exclusive) - Date.parse(v.from_on) <= 31 * 86400000,
  );
export const captureExportResultSchema = z
  .object({
    schema_version: z.literal(1),
    items: z
      .array(
        item.extend({
          sha256: z.string(),
          recording: z.string().nullable(),
          originals: z
            .array(
              z
                .object({
                  asset_version_id: id,
                  sha256: z.string(),
                  media_type: z.string(),
                  bytes: z.number().nonnegative(),
                })
                .strict(),
            )
            .max(10),
        }),
      )
      .max(100),
    next_before_id: id.nullable(),
  })
  .strict();
export const restoreActivitiesSchema = z
  .object({
    archive_id: z.string().regex(/^[a-z0-9_]{8,80}$/u),
    items: z.array(activityItemSchema).min(1).max(100),
    classifications: z
      .array(
        z
          .object({
            source_id: id,
            behavior: captureBehaviorSchema,
            life_domain: captureLifeDomainSchema,
            project_id: id.nullable(),
            protected: z.boolean(),
          })
          .strict(),
      )
      .max(100)
      .default([]),
  })
  .strict();
export const restoreRecordingSchema = recordingSegmentSchema.safeExtend({
  spans: z.array(transcriptSpanSchema).max(500),
  classification: z
    .object({
      behavior: captureBehaviorSchema,
      life_domain: captureLifeDomainSchema,
      project_id: id.nullable(),
      protected: z.boolean(),
    })
    .optional(),
});
export const restoreScreenshotSchema = captureScreenshotSchema.safeExtend({
  archive_id: z.string().regex(/^[a-z0-9_]{8,80}$/u),
  source_id: id,
});
export const captureCleanupSchema = z
  .object({ limit: z.number().int().min(1).max(100).default(50) })
  .strict();
export const captureCompletionWrites = {
  "life.set_takeout_reminder": setTakeoutReminderSchema,
  "life.set_capture_visibility": z
    .object({ id, expected_revision: z.number().int().positive(), excluded: z.boolean() })
    .strict(),
  "life.restore_recording": restoreRecordingSchema,
  "life.restore_screenshot": restoreScreenshotSchema,
  "life.set_capture_policy": setCapturePolicySchema,
  "life.classify_activity": classifyActivitySchema,
  "life.reclassify_activities": reclassifyActivitiesSchema,
  "life.set_capture_goal": captureGoalSchema,
  "life.protect_capture": protectCaptureSchema,
  "life.restore_activities": restoreActivitiesSchema,
  "life.cleanup_captures": captureCleanupSchema,
};
export const captureCompletionQueries = {
  "life.capture_takeout": {
    input: z.object({ date: z.iso.date(), time_zone: zone }).strict(),
    result: takeoutContextSchema,
  },
  "life.capture_moments": { input: captureMomentsInput, result: captureMomentsResult },
  "life.capture_insights": { input: captureRangeSchema, result: captureInsightsResultSchema },
  "life.capture_policy": { input: z.object({}).strict(), result: capturePolicyResultSchema },
  "life.capture_search": { input: captureSearchSchema, result: captureSearchResultSchema },
  "life.capture_export": { input: captureExportSchema, result: captureExportResultSchema },
};

export const visionFileConfigSchema = z.union([
  z
    .object({
      kind: z.literal("tesseract"),
      binary: z.string().min(1),
      languages: z
        .string()
        .regex(/^[a-z_+]+$/u)
        .default("chi_sim+eng"),
      timeout_ms: z.number().int().min(1000).max(90000).default(60000),
    })
    .strict(),
  z
    .object({
      kind: z.literal("http"),
      url: z.url(),
      model: z.string().optional(),
      token_file: z.string().optional(),
      models: z
        .array(
          z
            .object({
              id: z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/u),
              name: z.string().min(1).max(100),
              model: z.string().min(1).max(100),
            })
            .strict(),
        )
        .min(1)
        .max(20)
        .optional(),
    })
    .strict()
    .refine((v) => !v.models || new Set(v.models.map((m) => m.id)).size === v.models.length, {
      message: "Duplicate vision model id",
    }),
]);
