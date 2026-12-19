import type { CapabilityName } from "./registry.js";
import { agentScenarios } from "./agent-catalog.js";
import type { AgentScenarioName } from "./agent-schemas.js";

/** Explicit personal operations only; server effects still authorize every call. */
export const personalOperatorTools: ReadonlySet<CapabilityName> = new Set<CapabilityName>([
  "agent.restore", "agent.intentions", "agent.workspace", "agent.objects", "agent.tasks", "agent.learning", "agent.changes", "agent.export", "agent.set_intention", "agent.save_task", "agent.save_learning", "agent.set_subscription", "agent.ack_changes",
  "agent.context", "agent.discover", "agent.glossary", "agent.scenarios", "agent.catalog", "life.day", "life.memories", "life.set_food_stock",
  "life.restore_recording","life.restore_screenshot","life.capture_insights","life.capture_policy","life.capture_search","life.capture_export","life.set_capture_policy","life.classify_activity","life.reclassify_activities","life.set_capture_goal","life.protect_capture","life.restore_activities","life.cleanup_captures",
  "life.capture_screenshot", "life.register_recording","life.retry_recording","life.delete_recording","life.revise_transcript","life.set_order_capture","life.generate_activity_review","life.capture_record","life.capture_workspace","life.activity_source", "life.activity_order", "life.activities", "life.ingest_activity", "life.record_captured_expenses", "life.archive_activity", "life.delete_activity",
  "life.record_meal", "life.record_purchase", "life.record_dining",
  "life.correct_meal", "life.void_meal", "life.add_intake", "life.remove_intake", "life.correct_intake",
  "life.add_meal_payment", "life.attach_meal_source", "life.link_meal_consumption",
  "life.save_interval_event","life.record_occurrence","life.interval_events","life.save_amount_evidence","life.amount_evidence","life.set_price_spec","life.purchase_prices","life.save_dish_preference","life.remember_merchant_dish","life.merchant_menu","life.save_container","life.place_item","life.containers","life.save_clip","life.save_offline_interval","life.clips","life.offline_day","life.dish_preferences",
  "life.enrich_purchase", "life.correct_purchase", "life.update_purchase_items", "life.set_personal_alias",
  "life.save_meal_template", "life.record_meal_from_template",
  "life.save_owned_item", "life.record_owned_item_event",
  "money.save_service_card", "money.record_service_card_use", "money.save_return_case","money.return_cases","money.consumption_sources","money.reconcile_expenses","money.service_cards", "money.use_cycles",
  "money.record_entry", "money.record_refund", "money.correct_entry", "money.set_use_cycle", "money.record_consumable_use",
  "health.record_measurement", "health.correct_measurement", "health.record_workout",
  "travel.create_trip", "travel.correct_trip", "travel.add_reservation",
  "travel.correct_reservation", "travel.record_segment", "travel.record_visit", "travel.save_place",
  "travel.save_map",
  "library.capture", "library.revise", "library.annotate", "library.set_reading_state",
  "agent.set_memory", "notifications.set_preferences", "notifications.update",
  "life.today", "life.timeline", "life.search", "life.daily_record_check", "life.consumption_stats", "life.list_meals",
  "life.food_catalog", "life.get_record", "life.owned_items", "life.reviews",
  "money.summarize", "money.records", "money.planning",
  "money.import_file", "money.import_file_status", "money.stage_import", "money.resolve_import_candidate", "money.import_review", "money.import_rules", "money.set_import_rule", "money.import_history", "money.import_month",
  "health.records", "health.get_record", "health.trend", "health.sources", "health.daily", "health.save_morning_checkin", "health.set_workout_route","health.set_rest_day","health.route_comparison","health.evening_sleep","health.save_lab_result","health.save_episode","health.lab_results","health.episodes","health.morning_window", "health.sleep_insights", "life.wellness_review", "life.diet_review", "life.meal_diet_review", "health.exercise_history", "health.workout_progression",
  "life.record_part", "life.assistant_record", "travel.get_record", "travel.records", "travel.get_trip", "travel.get_visit", "travel.save_destination","travel.destinations","travel.save_diary_entry","travel.diary","travel.rail_ticket","travel.save_connection","travel.connections","travel.workspace",
  "library.save_filter","library.saved_filters","library.records", "library.get_item", "library.queue_processing", "agent.memories", "notifications.list", "operations.get",
  "operations.find", "life.projects", "life.planning_agenda","life.daily_attention", "life.meal_planning", "life.kitchen_record", "money.foreign_entries",
  "life.save_project", "life.save_action_item", "life.save_meal_plan", "life.kitchen_day","life.recipe_stock","life.stock_recipes","life.build_shopping_list", "life.update_shopping_item",
  "life.save_food", "life.save_recipe", "life.record_meal_from_recipe", "life.generate_review",
  "money.set_budget", "money.set_recurring_plan", "money.set_spending_intent", "money.spending_intents", "money.set_occurrence_state",
  "money.record_foreign_entry", "money.settle_foreign_entry", "health.set_plan", "travel.set_day_plan",
]);

export type McpProfile = "personal" | "personal-money-void" | "authorized";
export function profileAllows(profile: McpProfile, name: CapabilityName, scenario?: AgentScenarioName): boolean {
  const inProfile = profile === "authorized" || personalOperatorTools.has(name) || profile === "personal-money-void" && name === "money.void_entry";
  const common = name.startsWith("agent.") && ["agent.context", "agent.discover", "agent.glossary", "agent.scenarios", "agent.catalog", "agent.intentions", "agent.workspace", "agent.objects", "agent.tasks", "agent.learning", "agent.changes", "agent.export", "agent.set_intention", "agent.save_task", "agent.save_learning", "agent.set_subscription", "agent.ack_changes", "agent.restore"].includes(name) || name === "operations.find" || name === "operations.get";
  return inProfile && (!scenario || common || agentScenarios.find(item => item.name === scenario)?.capabilities.includes(name) === true);
}

// Minimum authorization for a useful invocation. Optional source links and individual inputs
// are checked again by the executor. Mixed-domain directories can return a partial view.
export function capabilityVisible(capability:{name:string;idempotency:string;possibleEffects:readonly string[]},effects:ReadonlySet<string>):boolean{
  const all=capability.possibleEffects;
  if(["life.record_part","life.today","life.timeline","life.day","life.memories","life.search","life.get_record","life.planning_agenda","life.daily_attention","life.kitchen_record"].includes(capability.name))
    return all.some(e=>effects.has(e));
  if(["life.merchant_menu","life.consumption_stats","life.diet_review"].includes(capability.name))return effects.has("life.meal.read");
  if(capability.idempotency==="required"){
    if(capability.name==="life.record_dining")return effects.has("life.meal.write")&&effects.has("life.purchase.write");
    const requiredTogether=["life.generate_activity_review","life.record_captured_expenses","life.add_meal_payment","life.attach_meal_source",
      "life.enrich_purchase","life.set_price_spec","life.save_amount_evidence","life.void_purchase","life.link_meal_consumption","money.import_file",
      "money.save_return_case","health.save_lab_result","life.save_clip","life.set_capture_goal"];
    if(!requiredTogether.includes(capability.name))return !!all[0]&&effects.has(all[0]);
  }
  return all.every(e=>effects.has(e));
}
