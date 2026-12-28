import { z } from "zod";

const dates = z.array(z.iso.date()).max(90);
export const takeoutRuleSchema = z
  .object({
    enabled: z.boolean(),
    platforms: z
      .array(z.enum(["meituan", "eleme", "taobao"]))
      .min(1)
      .max(3),
    start_minute: z.number().int().min(1020).max(1439),
    end_minute: z.number().int().min(0).max(1439),
    weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
    china_holidays: z.boolean(),
    work_dates: dates,
    rest_dates: dates,
  })
  .strict()
  .refine((rule) => rule.end_minute <= 360 || rule.end_minute > rule.start_minute, {
    message: "结束时间须晚于当晚开始时间或为次日 00:00 至 06:00",
    path: ["end_minute"],
  })
  .refine(
    (rule) =>
      [rule.platforms, rule.weekdays, rule.work_dates, rule.rest_dates].every(
        (xs) => new Set<unknown>(xs).size === xs.length,
      ) && !rule.work_dates.some((d) => rule.rest_dates.includes(d)),
    { message: "重复的平台、星期或冲突的工作日和休息日" },
  );
export const defaultTakeoutRule: z.infer<typeof takeoutRuleSchema> = {
  enabled: false,
  platforms: ["meituan", "eleme", "taobao"],
  start_minute: 1200,
  end_minute: 120,
  weekdays: [1, 2, 3, 4, 5],
  china_holidays: true,
  work_dates: [],
  rest_dates: [],
};
export const setTakeoutReminderSchema = z
  .object({
    expected_revision: z.number().int().nonnegative(),
    rule: takeoutRuleSchema,
  })
  .strict();
export const takeoutContextSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    rule: takeoutRuleSchema,
    date: z.iso.date(),
    time_zone: z.string(),
    as_of: z.iso.datetime(),
    dinner_recorded: z.boolean().nullable(),
  })
  .strict();
