import {
  domainRecordsResultSchema,
  homeWorkoutMenu,
  setHealthPlanInputSchema,
  workoutMenuSchema,
  type DomainRecordSummary,
  type WorkoutMenu,
} from "@shadow/contracts";

export type MenuPlan = DomainRecordSummary & { workout_plan: { schedule: unknown; detail: unknown } };
export async function loadMenuPlans(
  fetcher: typeof fetch,
  headers: HeadersInit,
  signal?: AbortSignal,
): Promise<MenuPlan[]> {
  const plans: MenuPlan[] = [],
    cursors = new Set<string>();
  let cursor: string | undefined;
  do {
    const query = new URLSearchParams({
      item_types: "workout_plan",
      limit: "100",
      ...(cursor ? { cursor } : {}),
    });
    const response = await fetcher(`/api/health?${query}`, { headers, ...(signal ? { signal } : {}) });
    if (!response.ok) throw new Error(`训练计划读取失败（${response.status}）`);
    const page = domainRecordsResultSchema.parse(await response.json());
    plans.push(
      ...page.items.filter(
        (item): item is MenuPlan =>
          item.kind === "workout_plan" && item.state === "active" && !!item.workout_plan,
      ),
    );
    cursor = page.next_cursor ?? undefined;
    if (cursor) {
      if (cursors.has(cursor) || cursors.size >= 100) throw new Error("训练计划分页异常，请重试");
      cursors.add(cursor);
    }
  } while (cursor);
  return plans;
}
export function menuForPlan(plan?: MenuPlan): WorkoutMenu {
  const parsed = workoutMenuSchema.safeParse(objectValue(plan?.workout_plan.detail).workout_menu);
  return parsed.success ? parsed.data : structuredClone(homeWorkoutMenu);
}
export function buildMenuPlan(menu: WorkoutMenu, name: string, plan?: MenuPlan) {
  return setHealthPlanInputSchema.parse({
    kind: "workout",
    name,
    state: "active",
    ...(plan ? { plan_id: plan.id, expected_revision: plan.revision } : {}),
    schedule: {
      ...preserveLegacy(plan?.workout_plan.schedule, "legacy_schedule"),
      days: Array.isArray(objectValue(plan?.workout_plan.schedule).days)
        ? objectValue(plan?.workout_plan.schedule).days
        : menu.days.map((day) => day.weekday),
    },
    detail: {
      ...preserveLegacy(plan?.workout_plan.detail, "legacy_detail"),
      workout_menu: workoutMenuSchema.parse(menu),
    },
  });
}
function objectValue(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function preserveLegacy(value: unknown, key: string): Record<string, unknown> {
  if (value === undefined || value === null) return {};
  return typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : { [key]: value };
}
