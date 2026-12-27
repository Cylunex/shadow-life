export const lifeCardQueries: ReadonlySet<string> = new Set([
  "life.record_part",
  "life.assistant_record",
  "life.amount_evidence",
  "life.dish_preferences",
  "life.capture_record",
  "library.saved_filters",
  "life.containers",
  "life.clips",
  "life.merchant_menu",
  "money.service_cards",
  "money.planning_record",
  "money.import_review",
  "money.import_file_status",
  "life.reviews",
  "life.interval_events",
  "health.episodes",
  "health.lab_results",
  "travel.get_record",
  "life.get_record",
  "health.trend",
  "health.get_record",
  "travel.get_trip",
  "travel.get_visit",
  "library.get_item",
  "life.owned_items",
  "life.projects",
  "life.activity_source",
  "life.kitchen_record",
  "health.records",
  "money.return_cases",
]);
const cardReadEffects = [
  "agent.run",
  "life.review.read",
  "life.meal.read",
  "money.entry.read",
  "health.measurement.read",
  "travel.trip.read",
  "library.item.read",
  "life.item.read",
  "life.project.read",
  "life.meal_plan.read",
];
export function canReadLifeSource(effects: ReadonlySet<string>): boolean {
  return cardReadEffects.some((effect) => effects.has(effect));
}

/** OIDC issuer and mapped Life subject identify a data space across clients. */
export async function lifeSourceScope(
  issuer: unknown,
  environment: unknown,
  subject: unknown,
): Promise<string | undefined> {
  if (
    typeof issuer !== "string" ||
    !issuer ||
    issuer !== issuer.trim() ||
    typeof environment !== "string" ||
    !environment.trim() ||
    environment !== environment.trim() ||
    typeof subject !== "string" ||
    !/^[a-z][a-z0-9_]{7,127}$/u.test(subject)
  )
    return;
  let url: URL;
  try {
    url = new URL(issuer);
  } catch {
    return;
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    !url.host ||
    url.username ||
    url.password ||
    url.hash ||
    url.search
  )
    return;
  const bytes = new TextEncoder().encode(
    JSON.stringify(["shadow-life-source-v1", issuer, environment, subject]),
  );
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
