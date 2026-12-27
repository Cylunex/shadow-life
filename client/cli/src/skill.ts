import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { LifeClient, ToolFailure, toolError, isCapability } from "@shadow/life-client/client";
import {
  uploadLocalImage,
  uploadLocalFile,
  uploadTool,
  uploadFileTool,
  uploadAttachmentTool,
  uploadLocalAttachment,
} from "@shadow/life-client/media";
import {
  agentScenarioNameSchema,
  lifeSourceScope,
  canReadLifeSource,
  lifeCardQueries,
} from "@shadow/contracts";

const workflowFilters: Readonly<Record<string, string>> = {
  "life.record_part": "id",
  "life.assistant_record": "id",
  "life.amount_evidence": "id",
  "life.dish_preferences": "id",
  "life.capture_record": "id",
  "library.saved_filters": "id",
  "life.containers": "id",
  "life.clips": "id",
  "life.merchant_menu": "food_id",
  "money.service_cards": "id",
  "money.planning_record": "id",
  "money.import_review": "batch_id",
  "money.import_file_status": "file_id",
  "life.reviews": "id",
  "health.episodes": "id",
  "health.lab_results": "id",
  "life.interval_events": "event_id",
  "travel.get_record": "id",
  "health.records": "id",
  "money.return_cases": "case_id",
  "life.kitchen_record": "id",
};
const cardLists: ReadonlySet<string> = new Set([
  "health.records",
  "money.return_cases",
  "life.meal_planning",
  "life.food_catalog",
  "money.import_history",
  "life.reviews",
  "health.episodes",
  "health.lab_results",
  "library.saved_filters",
  "life.containers",
  "money.service_cards",
  "life.dish_preferences",
]);

// These list reads are issued by the card picker. The public card resolver keeps its single-ID contract.
function validCardList(name: string, args: unknown): boolean {
  if (!args || typeof args !== "object" || Array.isArray(args)) return false;
  const row = args as Record<string, unknown>;
  const keys = Object.keys(row);
  switch (name) {
    case "health.records":
      return (
        row.query === "workout_plan" &&
        row.limit === 6 &&
        keys.every((key) => ["query", "limit", "cursor"].includes(key)) &&
        (row.cursor === undefined ||
          (typeof row.cursor === "string" && row.cursor.length > 0 && row.cursor.length <= 1000))
      );
    case "money.import_history":
      return (
        row.limit === 6 &&
        keys.every((key) => ["limit", "cursor"].includes(key)) &&
        (row.cursor === undefined ||
          (typeof row.cursor === "string" && row.cursor.length > 0 && row.cursor.length <= 4000))
      );
    case "life.reviews":
      return row.limit === 50 && keys.length === 1;
    case "library.saved_filters":
    case "money.service_cards": {
      const after = name === "money.service_cards" ? "after_id" : "after";
      return (
        row.limit === 6 &&
        keys.every((key) => key === "limit" || key === after) &&
        (row[after] === undefined || (typeof row[after] === "string" && cardId.test(row[after])))
      );
    }
    case "life.dish_preferences":
      return (
        row.limit === 6 &&
        (keys.length === 1 ||
          (keys.length === 3 &&
            typeof row.before_id === "string" &&
            cardId.test(row.before_id) &&
            typeof row.before_at === "string" &&
            row.before_at.length <= 40 &&
            !Number.isNaN(Date.parse(row.before_at))))
      );
    case "life.containers":
    case "health.episodes":
    case "health.lab_results":
    case "money.return_cases":
      return (
        row.limit === 6 &&
        keys.every((key) => ["limit", "offset"].includes(key)) &&
        (row.offset === undefined ||
          (typeof row.offset === "number" && Number.isSafeInteger(row.offset) && row.offset >= 0))
      );
    case "life.meal_planning":
      return row.limit === 50 && keys.length === 1;
    case "life.food_catalog":
      return row.limit === 100 && keys.length === 1;
    default:
      return false;
  }
}
const kitchenKinds = new Set(["meal_plan", "shopping_list", "food_stock_lot", "recipe"]);
const cardId = /^[a-z][a-z0-9_]{7,127}$/u;
const tripCards = new Set(["day_plan", "track", "connection", "diary", "checklist", "version", "run"]);

function workflowTarget(name: string, args: unknown): string | undefined {
  if (!args || typeof args !== "object" || Array.isArray(args)) return;
  const row = args as Record<string, unknown>;
  const id = row[workflowFilters[name]!];
  if (typeof id !== "string" || !cardId.test(id)) return;
  const count = Object.keys(row).length;
  switch (name) {
    case "money.import_review":
    case "money.import_file_status":
      return count === 1 ? id : undefined;
    case "life.record_part":
      return count === 3 &&
        ["library_annotation", "service_card_use", "interval_occurrence"].includes(String(row.kind)) &&
        typeof row.parent_id === "string" &&
        row.parent_id !== id &&
        cardId.test(row.parent_id)
        ? id
        : undefined;
    case "life.assistant_record":
      if (row.kind === "assistant_message")
        return count === 3 &&
          typeof row.thread_id === "string" &&
          cardId.test(row.thread_id) &&
          row.thread_id !== id
          ? id
          : undefined;
      return count === 2 &&
        ["assistant_thread", "assistant_task", "assistant_intention", "assistant_learning"].includes(
          String(row.kind),
        )
        ? id
        : undefined;
    case "life.amount_evidence":
      return count === 2 &&
        typeof row.record_id === "string" &&
        cardId.test(row.record_id) &&
        row.record_id !== id
        ? id
        : undefined;
    case "life.capture_record":
      return count === 2 && ["recording", "capture_order"].includes(String(row.kind)) ? id : undefined;
    case "money.planning_record":
      return count === 2 &&
        ["budget", "recurring_plan", "recurring_occurrence", "spending_intent", "use_cycle"].includes(
          String(row.kind),
        )
        ? id
        : undefined;
    case "life.kitchen_record":
      return count === 2 && kitchenKinds.has(String(row.kind)) ? id : undefined;
    case "life.interval_events":
      return count === 3 &&
        row.limit === 1 &&
        typeof row.as_of === "string" &&
        /^\d{4}-\d{2}-\d{2}$/u.test(row.as_of)
        ? id
        : undefined;
    case "travel.get_record": {
      if (["place", "travel_map"].includes(String(row.kind)) && count === 2) return id;
      if (
        tripCards.has(String(row.kind)) &&
        count === 3 &&
        typeof row.trip_id === "string" &&
        row.trip_id !== id &&
        cardId.test(row.trip_id)
      )
        return id;
      return;
    }
    default:
      return count === 2 && row.limit === 1 ? id : undefined;
  }
}

function matchesWorkflow(name: string, args: unknown, result: unknown, id: string): boolean {
  if (!result || typeof result !== "object") return false;
  const body = result as Record<string, unknown>;
  const row = args as Record<string, unknown>;
  switch (name) {
    case "money.import_file_status":
      return body.file_id === id;
    case "money.import_review":
      return (body.batch as { id?: unknown } | null)?.id === id;
    case "life.record_part":
      return (
        body.kind === row.kind &&
        body.parent_id === row.parent_id &&
        (body.record as { id?: unknown } | null)?.id === id
      );
    case "life.assistant_record":
      return body.kind === row.kind && body.id === id && body.thread_id === (row.thread_id ?? null);
    case "life.amount_evidence":
      return (
        body.record_id === row.record_id &&
        Array.isArray(body.items) &&
        body.items.length <= 1 &&
        body.items.every((r) => r?.id === id)
      );
    case "life.capture_record":
      return body.kind === row.kind && (body.record as { id?: unknown } | null)?.id === id;
    case "money.planning_record":
      return body.kind === row.kind && body.id === id && (body.record as { id?: unknown } | null)?.id === id;
    case "life.kitchen_record":
      return body.kind === row.kind && (body.record as { id?: unknown } | null)?.id === id;
    case "travel.get_record":
      return (
        body.kind === row.kind &&
        body.trip_id === (row.trip_id ?? null) &&
        (body.record as { id?: unknown } | null)?.id === id
      );
    default: {
      const rows =
        name === "life.interval_events"
          ? body.events
          : name === "life.containers"
            ? body.containers
            : body.items;
      return Array.isArray(rows) && rows.length <= 1 && rows.every((item) => item?.id === id);
    }
  }
}

async function readSource(client: LifeClient) {
  if (![...lifeCardQueries].some((name) => client.allows(name)))
    return { isError: true, code: "permission_denied" };
  try {
    let scope: unknown;
    try {
      const source = (await client.request("/api/source")) as { scope?: unknown } | null;
      scope = source?.scope;
    } catch (error) {
      if (!(error instanceof ToolFailure) || error.detail.http_status !== 404) throw error;
      const me = (await client.request("/api/me")) as Record<string, unknown> | null;
      if (Array.isArray(me?.effects) && canReadLifeSource(new Set(me.effects))) {
        scope = await lifeSourceScope(me.issuer, me.environment_id, me.life_subject_id);
      }
    }
    if (typeof scope === "string" && /^[0-9a-f]{64}$/u.test(scope)) return { scope };
    return { isError: true, code: "source_unavailable" };
  } catch (error) {
    const denied = error instanceof ToolFailure && [401, 403].includes(Number(error.detail.http_status));
    return { isError: true, code: denied ? "permission_denied" : "source_unavailable" };
  }
}

// One JSON document in/out; no protocol handshake or resident MCP process.
export async function runSkill(configPath: string, action: string, name?: string, args: unknown = {}) {
  const config = JSON.parse(await readFile(configPath, "utf8"));
  const profile = config.profile ?? "personal";
  if (!["personal", "personal-money-void", "authorized"].includes(profile))
    throw new Error("Invalid Life profile");
  const roots = config.mediaRoots ?? [];
  if (!Array.isArray(roots) || roots.some((root: unknown) => typeof root !== "string" || !isAbsolute(root)))
    throw new Error("Absolute mediaRoots required");
  const timeoutMs = config.timeoutMs ?? 30000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000)
    throw new Error("Invalid timeoutMs");
  const client = new LifeClient({
    api: config.api,
    profile,
    timeoutMs,
    ...(config.token ? { token: config.token } : {}),
    ...(config.proxySecret ? { proxySecret: config.proxySecret } : {}),
    ...(config.proxyClientId ? { proxyClientId: config.proxyClientId } : {}),
    ...(config.scenario ? { scenario: agentScenarioNameSchema.parse(config.scenario) } : {}),
  });
  if (action === "source") return readSource(client);
  if (action === "call-scoped" || action === "list-scoped") {
    const listing = action === "list-scoped";
    const request = args as { scope?: unknown; arguments?: unknown } | null;
    if (
      !name ||
      !(listing ? cardLists : lifeCardQueries).has(name) ||
      !isCapability(name) ||
      typeof request?.scope !== "string" ||
      !/^[0-9a-f]{64}$/u.test(request.scope)
    )
      return { isError: true, code: "permission_denied" };
    if (listing && !validCardList(name, request.arguments))
      return { isError: true, code: "permission_denied" };
    const workflow = !listing && Object.hasOwn(workflowFilters, name);
    const target = workflow ? workflowTarget(name, request.arguments) : undefined;
    if (workflow && !target) return { isError: true, code: "permission_denied" };
    if (["life.owned_items", "life.projects"].includes(name)) {
      const record = request.arguments as { id?: unknown; limit?: unknown } | null;
      if (typeof record?.id !== "string" || !/^[a-z][a-z0-9_]{7,127}$/u.test(record.id) || record.limit !== 1)
        return { isError: true, code: "permission_denied" };
    }
    // One credential snapshot for both attestations and the read, even when the config file is rotated.
    const before = await readSource(client);
    if (before.scope !== request.scope) return { isError: true, code: "permission_denied" };
    try {
      const result = await client.call(name, request.arguments);
      if (target && !matchesWorkflow(name, request.arguments, result, target))
        return { isError: true, code: "permission_denied" };
      const after = await readSource(client);
      return after.scope === request.scope ? result : { isError: true, code: "permission_denied" };
    } catch (error) {
      return { ...toolError(error, name, request.arguments).structuredContent, isError: true };
    }
  }
  if (action === "catalog")
    return [
      ...(await client.listTools()).map((tool) => {
        const exact = lifeCardQueries.has(tool.name),
          listing = cardLists.has(tool.name);
        if (!exact && !listing) return tool;
        const key = workflowFilters[tool.name];
        const properties = (tool.inputSchema as { properties?: Record<string, unknown> }).properties ?? {};
        if (key && !Object.hasOwn(properties, key)) return tool;
        return {
          ...tool,
          _meta: {
            "shadow.life/source": 1,
            ...(exact && { "shadow.life/record-cards": 1 }),
            ...(key && { "shadow.life/workflow-cards": 1 }),
            ...(listing && { "shadow.life/card-list": 1 }),
          },
        };
      }),
      ...(roots.length
        ? [uploadTool, uploadAttachmentTool, ...(client.allows("money.import_file") ? [uploadFileTool] : [])]
        : []),
    ];
  if (action === "describe" && name) {
    const tool = (await client.listTools()).find((t) => t.name === name);
    if (!tool) throw new Error("Capability unavailable for this profile and account");
    return tool;
  }
  if (action !== "call" || !name)
    throw new Error(
      "Usage: skill --config <private.json> catalog | source | describe <capability> | call <capability> [input.json]; default input is stdin",
    );
  try {
    if (name === uploadAttachmentTool.name) return await uploadLocalAttachment(client, roots, args);
    if (name === uploadTool.name) return await uploadLocalImage(client, roots, args);
    if (name === uploadFileTool.name) return await uploadLocalFile(client, roots, args);
    if (!isCapability(name)) throw new Error("Unknown capability");
    return await client.call(name, args);
  } catch (error) {
    return { ...toolError(error, name, args).structuredContent, isError: true };
  }
}

if (process.argv[1]?.endsWith("/skill.ts")) {
  const [, , flag, configPath, action, name, inputPath] = process.argv;
  if (flag !== "--config" || !configPath || !action)
    throw new Error("Life skill requires --config <private.json> and catalog/call");
  let args: unknown = {};
  if (action === "call" || action === "call-scoped" || action === "list-scoped") {
    let raw: string;
    if (inputPath) raw = await readFile(inputPath, "utf8");
    else {
      const chunks: Buffer[] = [];
      for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
      raw = Buffer.concat(chunks).toString("utf8");
    }
    args = JSON.parse(raw || "{}");
  }
  try {
    const result = await runSkill(configPath, action, name, args);
    process.stdout.write(`${JSON.stringify(result)}\n`);
    if (
      result &&
      typeof result === "object" &&
      !Array.isArray(result) &&
      "isError" in result &&
      result.isError
    )
      process.exitCode = 1;
  } catch {
    process.stdout.write(
      `${JSON.stringify({ isError: true, code: "connection_unavailable", message: "Life skill configuration or connection unavailable" })}\n`,
    );
    process.exitCode = 1;
  }
}
