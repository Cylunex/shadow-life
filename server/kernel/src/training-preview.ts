import { workoutMenuSchema, workoutFocusLabels, type DailyAttention } from "@shadow/contracts";

export type TrainingPlanRow = { id: string; title: string; days: unknown; menu: unknown; recorded: boolean };
export function trainingPreview(
  plans: TrainingPlanRow[],
  on: string,
  sessions: number,
): NonNullable<DailyAttention["training"]> {
  const weekday = new Date(on + "T12:00:00Z").getUTCDay() || 7;
  for (let ahead = 0; ahead < 7; ahead++) {
    const day = ((weekday - 1 + ahead) % 7) + 1;
    const due = plans.filter((p) => Array.isArray(p.days) && p.days.includes(day));
    if (!due.length) continue;
    return {
      active: plans.length,
      sessions,
      days_ahead: ahead,
      plans: due.map((p) => {
        const parsed = workoutMenuSchema.safeParse(p.menu);
        const focus = parsed.success ? parsed.data.days.find((d) => d.weekday === day)?.focus : undefined;
        return {
          id: p.id,
          title: p.title,
          theme: focus ? workoutFocusLabels[focus] : null,
          recorded: !ahead && p.recorded,
        };
      }),
    };
  }
  return { active: plans.length, sessions, days_ahead: null, plans: [] };
}
