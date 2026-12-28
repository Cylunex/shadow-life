import {
  capabilityVisible,
  lifeSourceScope,
  canReadLifeSource,
  captureDateSchema,
  activitiesInputSchema,
  wellnessReviewInputSchema,
  runEventsPageResultSchema,
  runPageInputSchema,
  runPageResultSchema,
  threadRunsResultSchema,
  agentDiscoveryInstructions,
  workoutProgressionInputSchema,
  changesInputSchema,
  foundationQueries,
  type FoundationQueryName,
  agentThreadMessagesInputSchema,
  agentThreadMessagesResultSchema,
  agentThreadsResultSchema,
  capabilityRegistry,
  consumptionStatsInputSchema,
  dailyRecordCheckInputSchema,
  executionResultSchema,
  findOperationInputSchema,
  healthReleaseHistoryInputSchema,
  healthTrendInputSchema,
  lifeMeResultSchema,
  lifeRecordInputSchema,
  lifeSearchInputSchema,
  lifeTimelineInputSchema,
  lifeTodayInputSchema,
  planningAgendaInputSchema,
  projectDirectoryResultSchema,
  writeCapabilityNameSchema,
  type ProjectDirectoryResult,
  healthSleepInsightsInputSchema,
} from "@shadow/contracts";
import { Hono, type Context } from "hono";
import { matchedRoutes } from "hono/route";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { createHash } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { AssetService, visionAvailability, type PostgresUnitOfWork } from "@shadow/database";
import type { AgentRepository, StoredRun } from "@shadow/database";
import {
  hostRunEventSchema,
  runtimeEventSchema,
  type AgentRuntimeAdapter,
  type HostRunEvent,
  type RuntimeEvent,
  type RunState,
} from "@shadow/agent-adapter";
import {
  agentCatalogRevision,
  CommandExecutor,
  KernelError,
  QueryService,
  permissionDenied,
  type RequestContext,
} from "@shadow/kernel";
import { authMiddleware } from "./auth.js";
import { installWebSessionRoutes, type WebSessionOptions } from "./web-session.js";

// Stored run events are snapshots. The original operation may have had both
// capture and ledger access even if the viewer can now only write or read logs.
function hasPaymentSnapshot(payload: Record<string, unknown>): boolean {
  if (
    payload.type !== "operation.committed" &&
    (payload.type !== "tool.result" || payload.outcome !== "returned")
  )
    return false;
  const object = (value: unknown) =>
    value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
  const result = object(payload.result);
  if (!result) return false;
  const capability =
    payload.capability === "operations.get" || payload.capability === "operations.find"
      ? result.capability
      : payload.capability;
  const linked = (value: unknown) => {
    const row = object(value);
    return Boolean(
      row?.payment_result ||
      row?.linked_ledger ||
      row?.consumption_record_id ||
      row?.related_consumption_record_id ||
      row?.record_id ||
      row?.related_record_id,
    );
  };
  switch (capability) {
    case "life.ingest_activity":
    case "life.record_captured_expenses":
    case "life.restore_activities":
    case "life.capture_screenshot": {
      const values = object(result.actual_values);
      return (
        values?.payment_results !== undefined ||
        values?.linked_records !== undefined ||
        (Array.isArray(result.resources) &&
          result.resources.some((item) => {
            const type = object(item)?.type;
            return type === "consumption_record" || (typeof type === "string" && type.startsWith("money_"));
          }))
      );
    }
    case "life.activity_order":
    case "life.activity_source":
      return linked(result);
    case "life.capture_record":
      return linked(result.record);
    case "life.capture_workspace":
      return (
        Boolean(Array.isArray(result.ungrouped_payments) && result.ungrouped_payments.length) ||
        (Array.isArray(result.orders) && result.orders.some(linked))
      );
    case "life.capture_moments":
      return true;
    case "life.capture_search":
    case "life.capture_export":
      return Array.isArray(result.items) && result.items.some(linked);
    default:
      return false;
  }
}

// Never echo rejected values or raw Zod messages supplied by a parser.
export function commandValidationError(error: z.ZodError) {
  const fields = error.issues.map((issue) => issue.path.join("."));
  const issue = error.issues[0];
  const field = issue?.path.at(-1);
  const message =
    field === "occurred_at"
      ? "请检查时间是否与日期、时区一致。"
      : field === "amount"
        ? "请检查金额和币种精度，人民币金额需保留两位小数。"
        : field === "source_scale"
          ? "原币精度不能小于金额的小数位数。"
          : field === "payment"
            ? "请检查实付金额、币种、精度和付款日期。"
            : field === "value"
              ? "请检查测量数值和精度。"
              : issue?.code === "too_big"
                ? "填写内容超出允许范围。"
                : "请检查必填项和填写格式。";
  return { protocol: "shadow.error", code: "validation", message, fields } as const;
}

export function createApp(dependencies: {
  unitOfWork: PostgresUnitOfWork;
  executor: CommandExecutor;
  queries: QueryService;
  developmentAuth: boolean;
  projectLinks?: ProjectDirectoryResult;
  auth?: {
    issuer?: string;
    audience?: string;
    jwksUrl?: string;
    webOrigin?: string;
    proxyAuth?: { secret: string; subjectId: string; clientIds?: readonly string[] };
  };
  webSession?: WebSessionOptions;
  agent?: {
    repository: AgentRepository;
    runtime: AgentRuntimeAdapter;
    nextId(type: "thread" | "message" | "run"): string;
  };
}) {
  const app = new Hono();
  const changePolls = new WeakMap<Context, { consumer_group: string; returned: number; has_more: boolean }>();
  app.use("*", async (context, next) => {
    const started = Date.now();
    const requestId = safeRequestId(context.req.header("x-request-id"));
    try {
      await next();
    } finally {
      context.header("X-Request-Id", requestId);
      const path = context.req.path;
      if (path.startsWith("/api/") || path.startsWith("/auth/")) {
        console.log(
          JSON.stringify({
            event: "http.request",
            request_id: requestId,
            method: context.req.method,
            route: requestLogRoute(context),
            status: context.res.status,
            duration_ms: Date.now() - started,
            ...changePolls.get(context),
          }),
        );
      }
    }
  });
  const assets = new AssetService(dependencies.unitOfWork.pool);
  const activeRuns = new Map<string, { subjectId: string; controller: AbortController }>();
  const runChanges = new EventEmitter();
  const visibleCapabilities = (effects: ReadonlySet<string>) =>
    Object.values(capabilityRegistry).filter((item) => capabilityVisible(item, effects));
  app.get("/healthz", (context) => context.json({ status: "ok" }));
  if (dependencies.webSession) installWebSessionRoutes(app, dependencies.webSession);
  app.get("/readyz", async (context) => {
    try {
      await dependencies.unitOfWork.pool.query("select 1");
      return context.json({ status: "ready" });
    } catch {
      return context.json({ status: "not_ready" }, 503);
    }
  });

  app.use("/api/source", async (context, next) => {
    context.header("Cache-Control", "no-store");
    await next();
  });
  app.use("/api/*", authMiddleware({ development: dependencies.developmentAuth, ...dependencies.auth }));
  app.use("/api/agent/*", async (context, next) => {
    context.header("Cache-Control", "no-store");
    await next();
  });
  app.use(
    "/api/commands/*",
    bodyLimit({
      maxSize: 1024 * 1024,
      onError: (context) =>
        context.json(
          { protocol: "shadow.error", code: "validation", message: "Command body is too large." },
          413,
        ),
    }),
  );
  app.use(
    "/api/travel/portable/preview",
    bodyLimit({
      maxSize: 1024 * 1024,
      onError: (context) =>
        context.json(
          { protocol: "shadow.error", code: "validation", message: "Portable travel input is too large." },
          413,
        ),
    }),
  );
  app.use(
    "/api/life/daily-record-check",
    bodyLimit({
      maxSize: 64 * 1024,
      onError: (context) =>
        context.json(
          { protocol: "shadow.error", code: "validation", message: "Daily record check input is too large." },
          413,
        ),
    }),
  );
  app.use(
    "/api/agent/context",
    bodyLimit({
      maxSize: 16 * 1024,
      onError: (context) =>
        context.json(
          { protocol: "shadow.error", code: "validation", message: "Context input is too large." },
          413,
        ),
    }),
  );
  app.use(
    "/api/agent/tools/validate",
    bodyLimit({
      maxSize: 1024 * 1024,
      onError: (context) =>
        context.json(
          { protocol: "shadow.error", code: "validation", message: "Tool input is too large." },
          413,
        ),
    }),
  );
  app.use(
    "/api/assets",
    bodyLimit({
      maxSize: 20 * 1024 * 1024,
      onError: (context) =>
        context.json({ protocol: "shadow.error", code: "validation", message: "Asset is too large." }, 413),
    }),
  );
  app.get("/api/source", async (context) => {
    const account = context.get("requestContext");
    const allowed = canReadLifeSource(account.effects);
    // The proxy authenticates a mapped Life subject without its own OIDC principal.
    const issuer = account.issuer === "shadow:trusted-proxy" ? dependencies.auth?.issuer : account.issuer;
    const scope = allowed && (await lifeSourceScope(issuer, account.environmentId, account.subjectId));
    if (!scope)
      return context.json(
        { protocol: "shadow.error", code: "permission_denied", message: "Life source is unavailable." },
        403,
      );
    return context.json({ scope });
  });
  app.get("/api/me", (context) => {
    const value = context.get("requestContext");
    context.header("Cache-Control", "no-store");
    return context.json(
      lifeMeResultSchema.parse({
        issuer: value.issuer ?? "shadow:unknown",
        oidc_sub: value.oidcSubject ?? value.actorId,
        life_subject_id: value.subjectId,
        environment_id: value.environmentId ?? "default",
        display_name: value.displayName ?? null,
        effects: [...value.effects].sort(),
        authorization_revision: value.authorizationRevision ?? 1,
      }),
    );
  });
  app.get("/api/project-links", (context) => {
    context.header("Cache-Control", "private, max-age=300");
    return context.json(
      projectDirectoryResultSchema.parse(
        dependencies.projectLinks ?? { schema_version: 1, catalog_revision: "empty", items: [] },
      ),
    );
  });
  app.get("/api/search", async (context) =>
    context.json(
      await dependencies.queries.lifeSearch(
        context.get("requestContext"),
        lifeSearchInputSchema.parse({
          ...(context.req.query("view") ? { view: context.req.query("view") } : {}),
          q: context.req.query("q"),
          ...(context.req.query("types")
            ? { types: context.req.query("types")!.split(",").filter(Boolean) }
            : {}),
          ...(context.req.query("from_on") ? { from_on: context.req.query("from_on") } : {}),
          ...(context.req.query("to_on_exclusive")
            ? { to_on_exclusive: context.req.query("to_on_exclusive") }
            : {}),
          limit: Number(context.req.query("limit") ?? "30"),
          ...(context.req.query("cursor") ? { cursor: context.req.query("cursor") } : {}),
        }),
      ),
    ),
  );
  app.get("/api/life/capture/:view", async (c) => {
    c.header("Cache-Control", "no-store");
    const input: Record<string, unknown> = { ...c.req.query() };
    if (input.limit !== undefined) input.limit = Number(input.limit);
    return c.json(
      await dependencies.queries.captureCompletion(
        c.get("requestContext"),
        `life.capture_${c.req.param("view")}`,
        input,
      ),
    );
  });
  app.get("/api/life/capture-records/:kind/:id", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(
      await dependencies.queries.captureRecord(c.get("requestContext"), {
        kind: c.req.param("kind"),
        id: c.req.param("id"),
      }),
    );
  });
  app.get("/api/life/capture-workspace", async (c) =>
    c.json(
      await dependencies.queries.captureWorkspace(
        c.get("requestContext"),
        captureDateSchema.parse({
          date: c.req.query("date"),
          time_zone: c.req.query("time_zone"),
          ...(c.req.query("recordings_before_id")
            ? { recordings_before_id: c.req.query("recordings_before_id") }
            : {}),
        }),
      ),
    ),
  );
  app.get("/api/life/activities/:id", async (c) =>
    c.json(await dependencies.queries.activitySource(c.get("requestContext"), { id: c.req.param("id") })),
  );
  app.get("/api/life/activities/:id/order", async (c) =>
    c.json(await dependencies.queries.activityOrder(c.get("requestContext"), { id: c.req.param("id") })),
  );
  app.get("/api/life/activities", async (c) =>
    c.json(
      await dependencies.queries.activities(
        c.get("requestContext"),
        activitiesInputSchema.parse({
          date: c.req.query("date"),
          time_zone: c.req.query("time_zone"),
          limit: Number(c.req.query("limit") ?? 50),
          ...(c.req.query("before_id") ? { before_id: c.req.query("before_id") } : {}),
        }),
      ),
    ),
  );
  app.get("/api/life/consumption-stats", async (context) =>
    context.json(
      await dependencies.queries.consumptionStats(
        context.get("requestContext"),
        consumptionStatsInputSchema.parse({
          from_on: context.req.query("from_on"),
          to_on_exclusive: context.req.query("to_on_exclusive"),
          time_zone: context.req.query("time_zone"),
          ...(context.req.query("scopes")
            ? { scopes: context.req.query("scopes")!.split(",").filter(Boolean) }
            : {}),
          ...(context.req.query("categories")
            ? { categories: context.req.query("categories")!.split(",").filter(Boolean) }
            : {}),
          ...(context.req.query("merchant_rank_by")
            ? { merchant_rank_by: context.req.query("merchant_rank_by") }
            : {}),
          ...(context.req.query("item_rank_by") ? { item_rank_by: context.req.query("item_rank_by") } : {}),
          ...(context.req.query("currency") ? { currency: context.req.query("currency") } : {}),
          ...(context.req.query("merchant") ? { merchant: context.req.query("merchant") } : {}),
          ...(context.req.query("order_offset")
            ? { order_offset: Number(context.req.query("order_offset")) }
            : {}),
          limit: Number(context.req.query("limit") ?? "20"),
        }),
      ),
    ),
  );
  app.get("/api/capabilities", (context) => {
    context.header("Cache-Control", "no-store");
    const requestContext = context.get("requestContext");
    return context.json({
      catalog_revision: agentCatalogRevision,
      subject_id: requestContext.subjectId,
      client_id: requestContext.clientId,
      issuer: requestContext.issuer,
      capabilities: visibleCapabilities(requestContext.effects).map((item) => ({
        name: item.name,
        description: item.description,
        possible_effects: item.possibleEffects,
        ...(context.req.query("include_schemas") === "true"
          ? { input_schema: z.toJSONSchema(item.inputSchema) }
          : {}),
      })),
    });
  });
  app.get("/api/agent/discover", (context) => {
    const query = context.req.query();
    const boolean = (name: string) =>
      query[name] === undefined ? false : z.enum(["true", "false"]).parse(query[name]) === "true";
    return context.json(
      dependencies.queries.agentDiscover(context.get("requestContext"), {
        query: query.query ?? "",
        ...(query.profile ? { profile: query.profile } : {}),
        ...(query.scenario ? { scenario: query.scenario } : {}),
        ...(query.names ? { names: query.names.split(",") } : {}),
        read_only: boolean("read_only"),
        include_schemas: boolean("include_schemas"),
        offset: Number(query.offset ?? 0),
        limit: Number(query.limit ?? 10),
      }),
    );
  });
  app.get("/api/agent/glossary", (context) =>
    context.json(
      dependencies.queries.agentGlossary(context.get("requestContext"), {
        query: context.req.query("query") ?? "",
        ...(context.req.query("scenario") ? { scenario: context.req.query("scenario") } : {}),
        ...(context.req.query("profile") ? { profile: context.req.query("profile") } : {}),
        limit: Number(context.req.query("limit") ?? 20),
      }),
    ),
  );
  app.get("/api/agent/scenarios", (context) =>
    context.json(
      dependencies.queries.agentScenarios(context.get("requestContext"), {
        ...(context.req.query("scenario") ? { scenario: context.req.query("scenario") } : {}),
        ...(context.req.query("profile") ? { profile: context.req.query("profile") } : {}),
      }),
    ),
  );
  app.get("/api/agent/catalog", (context) => {
    context.header("Cache-Control", "no-store");
    return context.json(
      dependencies.queries.agentCatalog(context.get("requestContext"), context.req.query()),
    );
  });
  app.post("/api/agent/tools/validate", async (context) => {
    context.header("Cache-Control", "no-store");
    return context.json(
      dependencies.queries.validateAgentTool(context.get("requestContext"), await context.req.json()),
    );
  });
  app.get("/api/write-epochs", async (context) =>
    context.json({
      items: (
        await dependencies.unitOfWork.pool.query(
          "select domain,epoch,stage,target_schema from write_epochs order by domain",
        )
      ).rows,
    }),
  );
  app.get("/api/capabilities/:name", (context) => {
    context.header("Cache-Control", "no-store");
    const name = context.req.param("name");
    const capability = Object.hasOwn(capabilityRegistry, name)
      ? capabilityRegistry[name as keyof typeof capabilityRegistry]
      : undefined;
    return capability === undefined || !capabilityVisible(capability, context.get("requestContext").effects)
      ? context.json({ protocol: "shadow.error", code: "not_found", message: "Capability not found." }, 404)
      : context.json({
          name: capability.name,
          description: capability.description,
          possible_effects: capability.possibleEffects,
          input_schema: z.toJSONSchema(capability.inputSchema),
          result_schema: z.toJSONSchema(capability.resultSchema),
        });
  });
  app.post("/api/commands/batch", async (context) => {
    const requestContext = context.get("requestContext");
    await dependencies.unitOfWork.ensurePrincipal(requestContext.subjectId);
    const body = z
      .object({ commands: z.array(z.record(z.string(), z.unknown())).min(1).max(50) })
      .strict()
      .parse(await context.req.json());
    const ids = new Set<string>();
    for (const command of body.commands) {
      const id = command.command_id;
      if (typeof id !== "string" || ids.has(id))
        return context.json(
          {
            protocol: "shadow.error",
            code: "validation",
            message: "Batch command IDs must be present and unique.",
            fields: ["commands.command_id"],
          },
          422,
        );
      ids.add(id);
    }
    const uploadBatchId =
      "upload_" +
      createHash("sha256")
        .update(JSON.stringify([...ids].sort()))
        .digest("hex");
    const items: Array<{ command_id: string; http_status: number; result?: unknown; error?: unknown }> = [];
    for (const command of body.commands) {
      const commandId = command.command_id as string;
      try {
        const result = await dependencies.executor.execute({ ...requestContext, uploadBatchId }, command);
        items.push({ command_id: commandId, http_status: result.replayed ? 200 : 201, result });
      } catch (error) {
        if (error instanceof KernelError) {
          items.push({ command_id: commandId, http_status: error.status, error: error.detail });
          continue;
        }
        if (error instanceof z.ZodError) {
          items.push({ command_id: commandId, http_status: 422, error: commandValidationError(error) });
          continue;
        }
        throw error;
      }
    }
    const statusCounts = Object.fromEntries(
      [...new Set(items.map((item) => item.http_status))]
        .sort((left, right) => left - right)
        .map((status) => [String(status), items.filter((item) => item.http_status === status).length]),
    );
    const capabilities = [
      ...new Set(
        body.commands.map(
          (command) => writeCapabilityNameSchema.safeParse(command.capability).data ?? "invalid",
        ),
      ),
    ].sort();
    console.log(
      JSON.stringify({
        event: "command.batch.completed",
        commands: items.length,
        status_counts: statusCounts,
        capabilities,
      }),
    );
    return context.json({ protocol: "shadow.command-batch-result", items });
  });
  app.post("/api/assets", async (context) => {
    const requestContext = context.get("requestContext");
    if (
      !requestContext.effects.has("library.item.write") &&
      !requestContext.effects.has("library.processor.write")
    )
      return context.json(
        { protocol: "shadow.error", code: "permission_denied", message: "Missing asset upload permission." },
        403,
      );
    const mediaType = context.req.header("content-type")?.split(";")[0]?.trim();
    if (!mediaType || !mediaType.includes("/"))
      return context.json(
        { protocol: "shadow.error", code: "validation", message: "A media Content-Type is required." },
        422,
      );
    const bytes = Buffer.from(await context.req.arrayBuffer());
    if (bytes.length === 0)
      return context.json(
        { protocol: "shadow.error", code: "validation", message: "Asset bytes are empty." },
        422,
      );
    await dependencies.unitOfWork.ensurePrincipal(requestContext.subjectId);
    return context.json(await assets.store(requestContext.subjectId, mediaType, bytes), 201);
  });
  const deliverAsset = async (context: Context, versionId: string, inline: boolean) => {
    const request = context.get("requestContext");
    if (!request.effects.has("library.asset.read")) {
      return context.json(
        {
          protocol: "shadow.error",
          code: "permission_denied",
          message: "Missing permission: library.asset.read",
        },
        403,
      );
    }
    const ifNoneMatch = context.req.header("if-none-match") ?? null;
    const previewTypes = inline ? [...safePreviewMediaTypes] : null;
    const {
      rows: [row],
    } = await dependencies.unitOfWork.pool.query<{
      bytes: Buffer | null;
      byte_size: string;
      media_type: string;
      sha256: string;
    }>(
      `
      select version.byte_size, asset.media_type, version.sha256,
        case when $3::text is distinct from ('"' || version.sha256 || '"')
          and ($4::text[] is null or asset.media_type = any($4::text[]))
          then blob.bytes end as bytes
      from asset_blobs blob
      join asset_versions version on version.id=blob.asset_version_id
      join assets asset on asset.id=version.asset_id
      where version.id=$1
        and not exists(
          select 1 from library_derivations d
          join order_screenshot_sources shot on shot.item_id=d.item_id and shot.subject_id=d.subject_id
          where d.derived_asset_version_id=version.id and not exists(
            select 1 from library_processing_jobs safe
            where safe.item_id=d.item_id and safe.derived_asset_version_id=version.id and safe.order_text_redacted
          )
        )
        and not exists(
          select 1 from capture_recording_segments deleted
          where deleted.asset_version_id=version.id and (deleted.deleted_at is not null or deleted.audio_expired_at is not null)
            and not exists(select 1 from sources independent where independent.asset_version_id=version.id)
            and not exists(
              select 1 from capture_recording_segments live
              where live.asset_version_id=version.id and live.deleted_at is null and live.audio_expired_at is null
            )
        )
        and (asset.subject_id=$2 or exists(
          select 1 from asset_access_grants grant_row
          where grant_row.asset_id=asset.id and grant_row.grantee_subject_id=$2 and grant_row.permission='read'
            and (grant_row.expires_at is null or grant_row.expires_at>now())
        ))
    `,
      [versionId, request.subjectId, ifNoneMatch, previewTypes],
    );
    if (!row)
      return context.json(
        { protocol: "shadow.error", code: "not_found", message: "Asset version not found." },
        404,
      );
    if (inline && !safePreviewMediaTypes.has(row.media_type)) {
      return context.json(
        {
          protocol: "shadow.error",
          code: "validation",
          message: "This media type has no inline preview; download the protected original instead.",
        },
        415,
        secureAssetHeaders(),
      );
    }
    const etag = `"${row.sha256}"`;
    const headers = secureAssetHeaders({
      "content-type": inline ? row.media_type : "application/octet-stream",
      "content-length": row.bytes === null ? row.byte_size : String(row.bytes.length),
      etag,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${assetFileName(versionId, row.media_type)}"`,
      ...(inline ? {} : { "x-shadow-original-media-type": row.media_type }),
    });
    if (ifNoneMatch === etag) return context.body(null, 304, headers);
    if (!row.bytes) throw new Error("Asset bytes unavailable");
    return new Response(Uint8Array.from(row.bytes), { headers });
  };
  app.get("/api/assets/:versionId/preview", (context) =>
    deliverAsset(context, context.req.param("versionId"), true),
  );
  app.get("/api/assets/:versionId", (context) =>
    deliverAsset(context, context.req.param("versionId"), false),
  );
  app.post("/api/commands/:capability", async (context) => {
    const requestContext = context.get("requestContext");
    await dependencies.unitOfWork.ensurePrincipal(requestContext.subjectId);
    const capability = writeCapabilityNameSchema.parse(context.req.param("capability"));
    const body = await context.req.json<Record<string, unknown>>();
    if (body.capability !== capability)
      return context.json(
        {
          protocol: "shadow.error",
          code: "validation",
          message: "Route capability and command capability differ.",
          fields: ["capability"],
        },
        422,
      );
    const result = await dependencies.executor.execute(requestContext, body);
    return context.json(result, result.replayed ? 200 : 201);
  });
  app.get("/api/operations/by-command/:commandId", async (context) =>
    context.json(
      await dependencies.executor.findOperationByCommand(
        context.get("requestContext"),
        findOperationInputSchema.parse({ command_id: context.req.param("commandId") }).command_id,
      ),
    ),
  );
  app.get("/api/operations/:executionId", async (context) =>
    context.json(
      await dependencies.executor.getOperation(
        context.get("requestContext"),
        context.req.param("executionId"),
      ),
    ),
  );
  app.get("/api/meals", async (context) =>
    context.json(
      await dependencies.queries.listMeals(context.get("requestContext"), {
        ...(context.req.query("occurred_on") ? { occurred_on: context.req.query("occurred_on") } : {}),
        limit: Number(context.req.query("limit") ?? "20"),
        ...(context.req.query("cursor") ? { cursor: context.req.query("cursor") } : {}),
        ...(context.req.query("with_evidence") ? { with_evidence: context.req.query("with_evidence") } : {}),
      }),
    ),
  );
  app.get("/api/life/foods", async (context) =>
    context.json(
      await dependencies.queries.foodCatalog(context.get("requestContext"), {
        ...(context.req.query("q") ? { query: context.req.query("q") } : {}),
        limit: Number(context.req.query("limit") ?? "50"),
      }),
    ),
  );
  app.get("/api/today", async (context) => {
    const domains = context.req.query("domains")?.split(",").filter(Boolean);
    return context.json(
      await dependencies.queries.lifeToday(
        context.get("requestContext"),
        lifeTodayInputSchema.parse({
          ...(context.req.query("due_offset") !== undefined
            ? { due_offset: Number(context.req.query("due_offset")) }
            : {}),
          date: context.req.query("date") ?? new Date().toISOString().slice(0, 10),
          time_zone: context.req.query("time_zone") ?? "UTC",
          ...(domains?.length ? { domains } : {}),
        }),
      ),
    );
  });
  app.post("/api/life/daily-record-check", async (context) =>
    context.json(
      await dependencies.queries.dailyRecordCheck(
        context.get("requestContext"),
        dailyRecordCheckInputSchema.parse(await context.req.json()),
      ),
    ),
  );
  app.get("/api/timeline", async (context) => {
    const domains = context.req.query("domains")?.split(",").filter(Boolean),
      cursor = context.req.query("cursor");
    return context.json(
      await dependencies.queries.lifeTimeline(
        context.get("requestContext"),
        lifeTimelineInputSchema.parse({
          ...(context.req.query("time_zone") !== undefined
            ? { time_zone: context.req.query("time_zone") }
            : {}),
          ...(context.req.query("exclude_captures") === "true" ? { exclude_captures: true } : {}),
          ...(context.req.query("view") ? { view: context.req.query("view") } : {}),
          ...(domains?.length ? { domains } : {}),
          limit: Number(context.req.query("limit") ?? "30"),
          ...(cursor ? { cursor } : {}),
        }),
      ),
    );
  });
  app.get("/api/life/day", async (context) =>
    context.json(
      await dependencies.queries.lifeDay(context.get("requestContext"), {
        ...(context.req.query("domain") ? { domain: context.req.query("domain") } : {}),
        ...(context.req.query("include_month") !== undefined
          ? { include_month: z.enum(["true", "false"]).parse(context.req.query("include_month")) === "true" }
          : {}),
        ...(context.req.query("view") ? { view: context.req.query("view") } : {}),
        date: context.req.query("date"),
        time_zone: context.req.query("time_zone"),
        limit: Number(context.req.query("limit") ?? "30"),
        ...(context.req.query("cursor") ? { cursor: context.req.query("cursor") } : {}),
      }),
    ),
  );
  app.get("/api/life/memories", async (context) =>
    context.json(
      await dependencies.queries.lifeMemories(context.get("requestContext"), {
        ...(context.req.query("domain") ? { domain: context.req.query("domain") } : {}),
        ...(context.req.query("view") ? { view: context.req.query("view") } : {}),
        date: context.req.query("date"),
        time_zone: context.req.query("time_zone"),
      }),
    ),
  );
  app.get("/api/money/summary", async (context) =>
    context.json(
      await dependencies.queries.summarizeMoney(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/health/releases", async (context) =>
    context.json(
      await dependencies.queries.healthReleaseHistory(
        context.get("requestContext"),
        healthReleaseHistoryInputSchema.parse({
          from: context.req.query("from"),
          to: context.req.query("to"),
          limit: Number(context.req.query("limit") ?? "1000"),
        }),
      ),
    ),
  );
  app.get("/api/life/kitchen-day", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await dependencies.queries.kitchenDay(c.get("requestContext"), c.req.query()));
  });
  app.get("/api/life/stock-recipes", async (context) =>
    context.json(await dependencies.queries.stockRecipes(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/life/purchase-prices", async (context) =>
    context.json(
      await dependencies.queries.purchasePrices(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/life/amount-evidence", async (context) =>
    context.json(
      await dependencies.queries.amountEvidence(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/life/interval-events", async (context) =>
    context.json(
      await dependencies.queries.intervalEvents(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/life/dish-preferences", async (context) =>
    context.json(
      await dependencies.queries.dishPreferences(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/travel/destinations", async (context) =>
    context.json(await dependencies.queries.destinations(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/health/route-comparison", async (context) =>
    context.json(
      await dependencies.queries.routeComparison(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/health/evening-sleep", async (context) =>
    context.json(await dependencies.queries.eveningSleep(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/library/saved-filters", async (context) =>
    context.json(
      await dependencies.queries.librarySavedFilters(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/travel/diary", async (context) =>
    context.json(await dependencies.queries.tripDiary(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/life/merchant-menu", async (context) =>
    context.json(await dependencies.queries.merchantMenu(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/money/return-cases", async (context) =>
    context.json(await dependencies.queries.returnCases(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/money/consumption-sources", async (context) =>
    context.json(
      await dependencies.queries.consumptionSources(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/travel/rail-ticket", async (context) =>
    context.json(await dependencies.queries.railTicket(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/life/containers", async (context) =>
    context.json(await dependencies.queries.containers(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/health/lab-results", async (context) =>
    context.json(await dependencies.queries.labResults(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/health/episodes", async (context) =>
    context.json(await dependencies.queries.episodes(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/life/clips", async (context) =>
    context.json(await dependencies.queries.clips(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/life/offline-day", async (context) =>
    context.json(await dependencies.queries.offlineDay(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/money/reconcile-expenses", async (context) =>
    context.json(
      await dependencies.queries.reconcileExpenses(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/travel/connections", async (context) =>
    context.json(
      await dependencies.queries.tripConnections(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/health/morning-window", async (context) =>
    context.json(
      await dependencies.queries.morningWindow(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/health/exercise-history", async (context) =>
    context.json(
      await dependencies.queries.exerciseHistory(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/health/workout-progression", async (context) =>
    context.json(
      await dependencies.queries.workoutProgression(
        context.get("requestContext"),
        workoutProgressionInputSchema.parse({
          ...(context.req.query("plan_id") ? { plan_id: context.req.query("plan_id") } : {}),
        }),
      ),
    ),
  );
  app.get("/api/health/trends", async (context) =>
    context.json(
      await dependencies.queries.healthTrendBatch(context.get("requestContext"), {
        metric_keys: context.req.queries("metric_key") ?? [],
        from: context.req.query("from"),
        to: context.req.query("to"),
        limit: Number(context.req.query("limit") ?? "100"),
      }),
    ),
  );
  app.get("/api/health/trend", async (context) =>
    context.json(
      await dependencies.queries.healthTrend(
        context.get("requestContext"),
        healthTrendInputSchema.parse({
          ...(context.req.query("original_field")
            ? { original_field: context.req.query("original_field") }
            : {}),
          metric_key: context.req.query("metric_key"),
          ...(context.req.query("from") ? { from: context.req.query("from") } : {}),
          ...(context.req.query("to") ? { to: context.req.query("to") } : {}),
          limit: Number(context.req.query("limit") ?? "100"),
        }),
      ),
    ),
  );
  app.get("/api/health/sources", async (context) =>
    context.json(await dependencies.queries.healthSources(context.get("requestContext"))),
  );
  app.get("/api/life/records/:id", async (context) => {
    const sections = context.req.query("sections")?.split(",").filter(Boolean);
    const input = lifeRecordInputSchema.parse({
      id: context.req.param("id"),
      ...(sections?.length ? { sections } : {}),
    });
    return context.json(
      await dependencies.queries.lifeRecord(context.get("requestContext"), input.id, input.sections),
    );
  });
  app.get("/api/life/meal-templates", async (context) => {
    context.header("Cache-Control", "no-store");
    return context.json(
      await dependencies.queries.mealTemplates(context.get("requestContext"), context.req.query()),
    );
  });
  app.get("/api/money/spending-intents", async (context) => {
    const { limit, offset, ...filters } = context.req.query();
    context.header("Cache-Control", "no-store");
    return context.json(
      await dependencies.queries.spendingIntents(context.get("requestContext"), {
        ...filters,
        ...(limit !== undefined ? { limit: Number(limit) } : {}),
        ...(offset !== undefined ? { offset: Number(offset) } : {}),
      }),
    );
  });
  app.get("/api/money/use-cycles", async (context) => {
    const { limit, offset, ...filters } = context.req.query();
    return context.json(
      await dependencies.queries.useCycles(context.get("requestContext"), {
        ...filters,
        ...(limit !== undefined ? { limit: Number(limit) } : {}),
        ...(offset !== undefined ? { offset: Number(offset) } : {}),
      }),
    );
  });
  app.get("/api/life/daily-attention", async (context) =>
    context.json(
      await dependencies.queries.dailyAttention(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/money/service-cards", async (context) =>
    context.json(
      await dependencies.queries.serviceCards(context.get("requestContext"), {
        ...context.req.query(),
        ...(context.req.query("limit") ? { limit: Number(context.req.query("limit")) } : {}),
      }),
    ),
  );
  app.get("/api/money/planning-records/:kind/:id", async (context) =>
    context.json(
      await dependencies.queries.moneyPlanningRecord(context.get("requestContext"), context.req.param()),
    ),
  );
  app.get("/api/money/recurring-suggestions", async (context) =>
    context.json(
      await dependencies.queries.recurringSuggestions(context.get("requestContext"), {
        period: context.req.query("period"),
      }),
    ),
  );
  app.get("/api/money/planning", async (context) =>
    context.json(
      await dependencies.queries.moneyPlanning(
        context.get("requestContext"),
        context.req.query("period") ?? new Date().toISOString().slice(0, 7),
      ),
    ),
  );
  app.get("/api/money/import-files/:fileId", async (context) =>
    context.json(
      await dependencies.queries.moneyImportFile(context.get("requestContext"), context.req.param("fileId")),
    ),
  );
  app.get("/api/money/import-rules", async (context) =>
    context.json(
      await dependencies.queries.moneyImportRules(context.get("requestContext"), context.req.query()),
    ),
  );
  app.get("/api/money/imports", async (context) =>
    context.json(
      await dependencies.queries.moneyImportHistory(context.get("requestContext"), {
        ...context.req.query(),
        ...(context.req.query("limit") ? { limit: Number(context.req.query("limit")) } : {}),
      }),
    ),
  );
  app.get("/api/money/imports/:batchId", async (context) =>
    context.json(
      await dependencies.queries.moneyImportReview(
        context.get("requestContext"),
        context.req.param("batchId"),
      ),
    ),
  );
  app.get("/api/money/import-month", async (context) =>
    context.json(
      await dependencies.queries.moneyImportMonth(context.get("requestContext"), {
        period: context.req.query("period"),
      }),
    ),
  );
  app.get("/api/health/week", async (context) =>
    context.json(
      await dependencies.queries.healthWeek(context.get("requestContext"), {
        to: context.req.query("to"),
        days: Number(context.req.query("days") ?? "7"),
      }),
    ),
  );
  app.get("/api/health/daily/:date", async (context) =>
    context.json(
      await dependencies.queries.healthDaily(context.get("requestContext"), context.req.param("date")),
    ),
  );
  app.get("/api/life/meals/:id/diet-review", async (context) =>
    context.json(
      await dependencies.queries.mealDietReview(context.get("requestContext"), {
        meal_id: context.req.param("id"),
      }),
    ),
  );
  app.get("/api/life/diet-review", async (context) =>
    context.json(await dependencies.queries.dietReview(context.get("requestContext"), context.req.query())),
  );
  app.get("/api/life/wellness-review", async (context) =>
    context.json(
      await dependencies.queries.wellnessReview(
        context.get("requestContext"),
        wellnessReviewInputSchema.parse({
          to: context.req.query("to"),
          days: Number(context.req.query("days") ?? "7"),
        }),
      ),
    ),
  );
  app.get("/api/health/sleep-insights", async (context) =>
    context.json(
      await dependencies.queries.healthSleepInsights(
        context.get("requestContext"),
        healthSleepInsightsInputSchema.parse({
          to: context.req.query("to"),
          days: Number(context.req.query("days") ?? "30"),
        }),
      ),
    ),
  );
  app.get("/api/health/records/:id", async (context) =>
    context.json(
      await dependencies.queries.healthRecord(context.get("requestContext"), context.req.param("id")),
    ),
  );
  app.get("/api/travel/visits/:id", async (context) =>
    context.json(
      await dependencies.queries.standaloneVisit(context.get("requestContext"), context.req.param("id")),
    ),
  );
  app.get("/api/travel/trips/:id", async (context) =>
    context.json(
      await dependencies.queries.travelTrip(context.get("requestContext"), context.req.param("id")),
    ),
  );
  app.get("/api/life/record-parts/:kind/:parent_id/:id", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await dependencies.queries.recordPart(c.get("requestContext"), c.req.param()));
  });
  app.get("/api/life/assistant-records/:kind/:id", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(
      await dependencies.queries.assistantRecord(c.get("requestContext"), {
        ...c.req.query(),
        ...c.req.param(),
      }),
    );
  });
  app.get("/api/travel/records/:kind/:id", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(
      await dependencies.queries.travelRecord(c.get("requestContext"), {
        ...c.req.query(),
        kind: c.req.param("kind"),
        id: c.req.param("id"),
      }),
    );
  });
  app.get("/api/travel/workspace", async (context) =>
    context.json(
      await dependencies.queries.travelWorkspace(
        context.get("requestContext"),
        context.req.query("trip_id") ? { trip_id: context.req.query("trip_id") } : {},
      ),
    ),
  );
  app.get("/api/travel/trips/:id/export", async (context) =>
    context.json(
      await dependencies.queries.travelExport(context.get("requestContext"), {
        trip_id: context.req.param("id"),
        format: context.req.query("format"),
      }),
    ),
  );
  app.post("/api/travel/portable/preview", async (context) =>
    context.json(
      await dependencies.queries.previewTravelPortable(
        context.get("requestContext"),
        await context.req.json(),
      ),
    ),
  );
  app.get("/api/library/items/:id", async (context) =>
    context.json(
      await dependencies.queries.libraryItem(context.get("requestContext"), context.req.param("id")),
    ),
  );
  app.get("/api/library/vision-status", async (context) => {
    if (!context.get("requestContext").effects.has("library.item.read"))
      throw permissionDenied("library.item.read");
    return context.json(visionAvailability());
  });
  app.get("/api/library/processing", async (context) =>
    context.json(
      await dependencies.queries.libraryProcessingQueue(context.get("requestContext"), {
        ...(context.req.query("kind") ? { kind: context.req.query("kind") } : {}),
        limit: Number(context.req.query("limit") ?? "20"),
      }),
    ),
  );
  app.post("/api/agent/foundation/:name", async (context) => {
    const capability = `agent.${context.req.param("name")}`;
    if (!(capability in foundationQueries))
      throw new KernelError(404, {
        protocol: "shadow.error",
        code: "not_found",
        message: "Unknown personal data query",
      });
    const input: unknown = await context.req.json();
    const result = await dependencies.queries.foundation(
      context.get("requestContext"),
      capability as FoundationQueryName,
      input,
    );
    if (capability === "agent.changes" && "items" in result && "has_more" in result) {
      const { consumer } = changesInputSchema.parse(input);
      const consumerGroup = consumer.startsWith("losna-feed:")
        ? "losna_library"
        : consumer.startsWith("losna-health:")
          ? "losna_health"
          : consumer.startsWith("losna:")
            ? "losna_watch"
            : "other";
      changePolls.set(context, {
        consumer_group: consumerGroup,
        returned: result.items.length,
        has_more: result.has_more,
      });
    }
    return context.json(result);
  });
  app.post("/api/agent/context", async (context) =>
    context.json(
      await dependencies.queries.agentContext(context.get("requestContext"), await context.req.json()),
    ),
  );
  app.get("/api/agent/context-packs/:id", async (context) =>
    context.json(
      await dependencies.queries.agentContextPack(
        context.get("requestContext"),
        { context_pack_id: context.req.param("id") },
        context.req.query("thread_id"),
      ),
    ),
  );
  app.get("/api/agent/memories", async (context) =>
    context.json(
      await dependencies.queries.agentMemories(context.get("requestContext"), {
        ...(context.req.query("category") ? { category: context.req.query("category") } : {}),
        limit: Number(context.req.query("limit") ?? "50"),
      }),
    ),
  );
  app.get("/api/notifications", async (context) =>
    context.json(
      await dependencies.queries.notifications(context.get("requestContext"), {
        ...(context.req.query("read_state") ? { read_state: context.req.query("read_state") } : {}),
        ...(context.req.query("timing") ? { timing: context.req.query("timing") } : {}),
        limit: Number(context.req.query("limit") ?? "50"),
        ...(context.req.query("cursor") ? { cursor: context.req.query("cursor") } : {}),
      }),
    ),
  );
  app.get("/api/life/owned-items", async (context) =>
    context.json(
      await dependencies.queries.ownedItems(context.get("requestContext"), {
        ...(context.req.query("deadline") ? { deadline: context.req.query("deadline") } : {}),
        ...(context.req.query("offset") ? { offset: Number(context.req.query("offset")) } : {}),
        ...(context.req.query("on") ? { on: context.req.query("on") } : {}),
        ...(context.req.query("time_zone") ? { time_zone: context.req.query("time_zone") } : {}),
        ...(context.req.query("id") ? { id: context.req.query("id") } : {}),
        ...(context.req.query("state") ? { state: context.req.query("state") } : {}),
        ...(context.req.query("q") ? { query: context.req.query("q") } : {}),
        limit: Number(context.req.query("limit") ?? "50"),
      }),
    ),
  );
  app.get("/api/life/reviews", async (context) => {
    const { id, revision, domain, on, from_on, to_on, time_zone, domains, limit, offset } =
      context.req.query();
    return context.json(
      await dependencies.queries.lifeReviews(context.get("requestContext"), {
        ...(id ? { id } : {}),
        ...(revision !== undefined ? { revision: Number(revision) } : {}),
        ...(domain ? { domain } : {}),
        ...(on ? { on } : {}),
        ...(from_on ? { from_on } : {}),
        ...(to_on ? { to_on } : {}),
        ...(time_zone ? { time_zone } : {}),
        ...(domains ? { domains: domains.split(",") } : {}),
        limit: Number(limit ?? "20"),
        ...(offset !== undefined ? { offset: Number(offset) } : {}),
      }),
    );
  });
  app.get("/api/life/projects", async (context) =>
    context.json(
      await dependencies.queries.lifeProjects(context.get("requestContext"), {
        ...(context.req.query("q") ? { query: context.req.query("q") } : {}),
        ...(context.req.query("action_due") ? { action_due: context.req.query("action_due") } : {}),
        ...(context.req.query("on") ? { on: context.req.query("on") } : {}),
        ...(context.req.query("offset") ? { offset: Number(context.req.query("offset")) } : {}),
        ...(context.req.query("id") ? { id: context.req.query("id") } : {}),
        ...(context.req.query("state") ? { state: context.req.query("state") } : {}),
        limit: Number(context.req.query("limit") ?? "20"),
      }),
    ),
  );
  app.get("/api/planning/agenda", async (context) =>
    context.json(
      await dependencies.queries.planningAgenda(
        context.get("requestContext"),
        planningAgendaInputSchema.parse({
          view: context.req.query("view"),
          offset: Number(context.req.query("offset") ?? 0),
          from_on: context.req.query("from_on"),
          to_on_exclusive: context.req.query("to_on_exclusive"),
          time_zone: context.req.query("time_zone"),
          limit: Number(context.req.query("limit") ?? "100"),
        }),
      ),
    ),
  );
  app.get("/api/life/kitchen-records/:kind/:id", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(
      await dependencies.queries.kitchenRecord(c.get("requestContext"), {
        kind: c.req.param("kind"),
        id: c.req.param("id"),
      }),
    );
  });
  app.get("/api/life/meal-planning", async (context) =>
    context.json(
      await dependencies.queries.mealPlanning(context.get("requestContext"), {
        ...(context.req.query("stock_q") !== undefined ? { stock_q: context.req.query("stock_q") } : {}),
        ...(context.req.query("stock_state") !== undefined
          ? { stock_state: context.req.query("stock_state") }
          : {}),
        ...(context.req.query("stock_offset")
          ? { stock_offset: Number(context.req.query("stock_offset")) }
          : {}),
        ...(context.req.query("on") ? { on: context.req.query("on") } : {}),
        ...(context.req.query("time_zone") ? { time_zone: context.req.query("time_zone") } : {}),
        ...(context.req.query("plan_date") ? { plan_date: context.req.query("plan_date") } : {}),
        ...(context.req.query("after_plan_id") ? { after_plan_id: context.req.query("after_plan_id") } : {}),
        limit: Number(context.req.query("limit") ?? "20"),
      }),
    ),
  );
  app.get("/api/life/purchase-items", async (context) =>
    context.json(
      await dependencies.queries.purchaseItems(
        context.get("requestContext"),
        context.req.query("q"),
        Number(context.req.query("limit") ?? "50"),
      ),
    ),
  );
  app.get("/api/money/foreign", async (context) => {
    const { id, trip_id, settlement_state, limit } = context.req.query();
    return context.json(
      await dependencies.queries.foreignEntries(context.get("requestContext"), {
        ...(id === undefined ? {} : { id }),
        ...(trip_id ? { trip_id } : {}),
        ...(settlement_state === undefined ? {} : { settlement_state }),
        limit: Number(limit ?? "50"),
      }),
    );
  });
  app.get("/api/:domain{money|health|travel|library}", async (context) => {
    const {
      id,
      q,
      cursor,
      period,
      currency,
      entry_type,
      item_types,
      reading_status,
      tag,
      document_kind,
      document_from,
      document_to,
      limit,
      on,
      category,
    } = context.req.query();
    return context.json(
      await dependencies.queries.listDomain(
        context.get("requestContext"),
        context.req.param("domain") as "money" | "health" | "travel" | "library",
        {
          limit: Number(limit ?? "50"),
          ...(id === undefined ? {} : { id }),
          ...(q ? { query: q } : {}),
          ...(cursor ? { cursor } : {}),
          ...(period ? { period } : {}),
          ...(currency ? { currency } : {}),
          ...(on ? { on } : {}),
          ...(category === undefined ? {} : { category }),
          ...(entry_type ? { entry_type } : {}),
          ...(item_types ? { item_types: item_types.split(",") } : {}),
          ...(reading_status ? { reading_status } : {}),
          ...(tag ? { tag } : {}),
          ...(document_kind ? { document_kind } : {}),
          ...(document_from ? { document_from } : {}),
          ...(document_to ? { document_to } : {}),
        },
      ),
    );
  });
  app.get("/api/threads", async (context) =>
    context.json(
      agentThreadsResultSchema.parse({
        items: dependencies.agent
          ? await dependencies.agent.repository.listThreads(context.get("requestContext").subjectId)
          : [],
      }),
    ),
  );
  app.get("/api/threads/:threadId/messages", async (context) => {
    const input = agentThreadMessagesInputSchema.parse({
      limit: Number(context.req.query("limit") ?? "50"),
      ...(context.req.query("cursor") ? { cursor: context.req.query("cursor") } : {}),
    });
    if (!dependencies.agent)
      return context.json(
        agentThreadMessagesResultSchema.parse({
          items: [],
          next_cursor: null,
          as_of: new Date().toISOString(),
        }),
      );
    const requestContext = context.get("requestContext"),
      threadId = context.req.param("threadId");
    await dependencies.agent.repository.assertThread(requestContext.subjectId, threadId);
    const before = input.cursor ? decodeMessageCursor(input.cursor) : undefined,
      page = await dependencies.agent.repository.conversationPage(requestContext.subjectId, threadId, {
        limit: input.limit,
        ...(before ? { asOf: before.as_of, before: { at: before.at, id: before.id } } : {}),
      });
    const first = page.items[0],
      next =
        page.hasMore && first
          ? Buffer.from(
              JSON.stringify({
                at: first.created_at,
                id: first.id,
                as_of: page.asOf,
              } satisfies MessageCursor),
            ).toString("base64url")
          : null;
    return context.json(
      agentThreadMessagesResultSchema.parse({ items: page.items, next_cursor: next, as_of: page.asOf }),
    );
  });
  app.post("/api/threads", async (context) => {
    if (!dependencies.agent)
      return context.json(
        { protocol: "shadow.error", code: "retryable_not_applied", message: "Agent runtime is unavailable." },
        503,
      );
    const requestContext = context.get("requestContext");
    await dependencies.unitOfWork.ensurePrincipal(requestContext.subjectId);
    const body = z
      .object({ title: z.string().trim().min(1).max(500).optional() })
      .strict()
      .parse(await context.req.json());
    const id = dependencies.agent.nextId("thread");
    await dependencies.agent.repository.createThread(requestContext.subjectId, id, body.title ?? "新对话");
    return context.json({ id }, 201);
  });
  app.post("/api/threads/:threadId/runs", async (context) => {
    if (!dependencies.agent)
      return context.json(
        { protocol: "shadow.error", code: "retryable_not_applied", message: "Agent runtime is unavailable." },
        503,
      );
    const requestContext = context.get("requestContext");
    if (!requestContext.effects.has("agent.run"))
      throw new KernelError(403, {
        protocol: "shadow.error",
        code: "permission_denied",
        message: "Missing effect: agent.run",
      });
    const body = await context.req.json<{ text: string; context_pack_id?: string }>();
    if (typeof body.text !== "string" || !body.text.trim())
      return context.json(
        { protocol: "shadow.error", code: "validation", message: "text is required", fields: ["text"] },
        422,
      );
    const { repository, runtime, nextId } = dependencies.agent;
    const threadId = context.req.param("threadId");
    await repository.assertThread(requestContext.subjectId, threadId);
    const contextPack = body.context_pack_id
      ? await dependencies.queries.agentContextPack(
          requestContext,
          { context_pack_id: body.context_pack_id },
          threadId,
        )
      : undefined;
    const [baseContext, memoryContext] = await Promise.all([
      dependencies.queries.agentPersonalContext(requestContext),
      dependencies.queries.agentMemories?.(requestContext) ?? Promise.resolve({ items: [] }),
    ]);
    const personalContext = { ...baseContext, memories: (memoryContext as { items: unknown[] }).items },
      messageId = nextId("message"),
      runId = nextId("run");
    await repository.createRun(threadId, runId, { id: messageId, content: body.text.trim() });
    context.header("X-Shadow-Run-Id", runId);
    const history = await repository.conversation(requestContext.subjectId, threadId);

    const capabilityProfile = visibleCapabilities(requestContext.effects).map((item) => item.name);
    const discoveryContext = {
      catalogRevision: agentCatalogRevision,
      instructions: agentDiscoveryInstructions,
      tools: visibleCapabilities(requestContext.effects)
        .filter((item) => ["agent.discover", "agent.glossary", "agent.scenarios"].includes(item.name))
        .map((item) => ({
          name: item.name,
          description: item.description,
          inputSchema: z.toJSONSchema(item.inputSchema),
        })),
    };
    return streamSSE(context, async (stream) => {
      const controller = new AbortController(),
        startedAt = Date.now(),
        seenRuntimeEvents = new Set<string>();
      let assistant = "",
        terminal: "awaiting_input" | "completed" | "interrupted" | undefined,
        runtimeEventCount = 0,
        toolCallCount = 0,
        hostEventCount = 0,
        currentState: RunState = "started";
      const deadline = setTimeout(() => controller.abort("deadline_exceeded"), 120_000);
      const heartbeat = setInterval(() => {
        void repository
          .heartbeat(runId)
          .then((valid) => {
            if (!valid && !controller.signal.aborted) controller.abort("lease_lost_or_stop_requested");
          })
          .catch(() => controller.abort("lease_heartbeat_failed"));
      }, 5_000);
      heartbeat.unref();
      activeRuns.set(runId, { subjectId: requestContext.subjectId, controller });
      // The HTTP stream is only a subscription. A dropped mobile connection must not cancel
      // the durable run; clients resume from the persisted sequence through /api/runs/:id.
      stream.onAbort(() => {
        /* keep the leased run alive */
      });
      const emit = async (event: HostRunEvent): Promise<number> => {
        const parsed = hostRunEventSchema.parse(event),
          sequence = await repository.appendEvent(runId, parsed.type, parsed);
        runChanges.emit("run:" + runId);
        try {
          await stream.writeSSE({ id: String(sequence), event: parsed.type, data: JSON.stringify(parsed) });
        } catch {
          /* persistence remains authoritative when the client disconnects */
        }
        return sequence;
      };
      const hostId = () => `${runId}:host:${++hostEventCount}`;
      const state = async (
        next: RunState,
        detail?: { reason?: string; fields?: string[]; prompt?: string },
      ) => {
        currentState = next;
        await emit({ id: hostId(), run_id: runId, type: "run.state", state: next, ...detail });
      };
      const dispatchTool = async (
        capabilityName: string,
        input: unknown,
        callId: string,
      ): Promise<unknown> => {
        const capability = capabilityRegistry[capabilityName as keyof typeof capabilityRegistry];
        if (!capability || !capabilityVisible(capability, requestContext.effects))
          throw new KernelError(403, {
            protocol: "shadow.error",
            code: "permission_denied",
            message: "Runtime requested a capability that is not visible.",
          });
        if (capability.idempotency === "required") {
          const callKey = createHash("sha256").update(`${runId}:${callId}`).digest("hex");
          return dependencies.executor.execute(
            { ...requestContext, agentRun: { runId, ownerId: repository.ownerId, toolCallId: callId } },
            {
              protocol: "shadow.command",
              capability: capabilityName,
              command_id: `cmd_agent_${callKey}`,
              input,
            },
          );
        }
        const parsed = capability.inputSchema.parse(input);
        const captureContext = {
          ...requestContext,
          agentRun: { runId, ownerId: repository.ownerId, toolCallId: callId },
        };
        if (capabilityName === "agent.discover")
          return dependencies.queries.agentDiscover(requestContext, parsed);
        if (capabilityName === "agent.glossary")
          return dependencies.queries.agentGlossary(requestContext, parsed);
        if (capabilityName === "agent.scenarios")
          return dependencies.queries.agentScenarios(requestContext, parsed);
        if (capabilityName === "agent.catalog")
          return dependencies.queries.agentCatalog(requestContext, parsed);
        if (capabilityName === "life.list_meals")
          return dependencies.queries.listMeals(requestContext, parsed);
        if (capabilityName === "life.food_catalog")
          return dependencies.queries.foodCatalog(requestContext, parsed);
        if (capabilityName === "life.today") return dependencies.queries.lifeToday(requestContext, parsed);
        if (capabilityName === "life.daily_record_check")
          return dependencies.queries.dailyRecordCheck(requestContext, parsed);
        if (capabilityName === "life.timeline")
          return dependencies.queries.lifeTimeline(requestContext, parsed);
        if (capabilityName === "life.day") return dependencies.queries.lifeDay(requestContext, parsed);
        if (capabilityName === "life.memories")
          return dependencies.queries.lifeMemories(requestContext, parsed);
        if (capabilityName === "life.search") return dependencies.queries.lifeSearch(requestContext, parsed);
        if (
          [
            "life.capture_moments",
            "life.capture_insights",
            "life.capture_policy",
            "life.capture_takeout",
            "life.capture_search",
            "life.capture_export",
          ].includes(capabilityName)
        )
          return dependencies.queries.captureCompletion(captureContext, capabilityName, parsed);
        if (capabilityName === "life.activity_source")
          return dependencies.queries.activitySource(captureContext, parsed);
        if (capabilityName === "life.capture_record")
          return dependencies.queries.captureRecord(captureContext, parsed);
        if (capabilityName === "life.capture_workspace")
          return dependencies.queries.captureWorkspace(captureContext, parsed);
        if (capabilityName === "life.activity_order")
          return dependencies.queries.activityOrder(captureContext, parsed);
        if (capabilityName === "life.activities")
          return dependencies.queries.activities(captureContext, parsed);
        if (capabilityName === "life.consumption_stats")
          return dependencies.queries.consumptionStats(requestContext, parsed);
        if (capabilityName === "money.summarize")
          return dependencies.queries.summarizeMoney(requestContext, parsed);
        if (
          capabilityName === "money.records" ||
          capabilityName === "health.records" ||
          capabilityName === "travel.records" ||
          capabilityName === "library.records"
        )
          return dependencies.queries.listDomain(
            requestContext,
            capabilityName.split(".")[0] as "money" | "health" | "travel" | "library",
            parsed as { query?: string | undefined; limit?: number | undefined; cursor?: string | undefined },
          );
        if (capabilityName === "health.release_history")
          return dependencies.queries.healthReleaseHistory(requestContext, parsed);
        if (capabilityName === "life.kitchen_day")
          return dependencies.queries.kitchenDay(requestContext, parsed);
        if (capabilityName === "life.stock_recipes")
          return dependencies.queries.stockRecipes(requestContext, parsed);
        if (capabilityName === "life.purchase_prices")
          return dependencies.queries.purchasePrices(requestContext, parsed);
        if (capabilityName === "life.amount_evidence")
          return dependencies.queries.amountEvidence(requestContext, parsed);
        if (capabilityName === "life.interval_events")
          return dependencies.queries.intervalEvents(requestContext, parsed);
        if (capabilityName === "life.dish_preferences")
          return dependencies.queries.dishPreferences(requestContext, parsed);
        if (capabilityName === "travel.destinations")
          return dependencies.queries.destinations(requestContext, parsed);
        if (capabilityName === "health.route_comparison")
          return dependencies.queries.routeComparison(requestContext, parsed);
        if (capabilityName === "health.evening_sleep")
          return dependencies.queries.eveningSleep(requestContext, parsed);
        if (capabilityName === "library.saved_filters")
          return dependencies.queries.librarySavedFilters(requestContext, parsed);
        if (capabilityName === "travel.diary") return dependencies.queries.tripDiary(requestContext, parsed);
        if (capabilityName === "life.merchant_menu")
          return dependencies.queries.merchantMenu(requestContext, parsed);
        if (capabilityName === "money.return_cases")
          return dependencies.queries.returnCases(requestContext, parsed);
        if (capabilityName === "money.consumption_sources")
          return dependencies.queries.consumptionSources(requestContext, parsed);
        if (capabilityName === "travel.rail_ticket")
          return dependencies.queries.railTicket(requestContext, parsed);
        if (capabilityName === "life.containers")
          return dependencies.queries.containers(requestContext, parsed);
        if (capabilityName === "health.lab_results")
          return dependencies.queries.labResults(requestContext, parsed);
        if (capabilityName === "health.episodes")
          return dependencies.queries.episodes(requestContext, parsed);
        if (capabilityName === "life.clips") return dependencies.queries.clips(requestContext, parsed);
        if (capabilityName === "life.offline_day")
          return dependencies.queries.offlineDay(requestContext, parsed);
        if (capabilityName === "money.reconcile_expenses")
          return dependencies.queries.reconcileExpenses(requestContext, parsed);
        if (capabilityName === "travel.connections")
          return dependencies.queries.tripConnections(requestContext, parsed);
        if (capabilityName === "health.morning_window")
          return dependencies.queries.morningWindow(requestContext, parsed);
        if (capabilityName === "health.exercise_history")
          return dependencies.queries.exerciseHistory(requestContext, parsed);
        if (capabilityName === "health.workout_progression")
          return dependencies.queries.workoutProgression(requestContext, parsed);
        if (capabilityName === "health.trend")
          return dependencies.queries.healthTrend(
            requestContext,
            parsed as ReturnType<typeof healthTrendInputSchema.parse>,
          );
        if (capabilityName === "health.sources") return dependencies.queries.healthSources(requestContext);
        if (capabilityName === "life.get_record") {
          const value = parsed as {
            id: string;
            sections?: readonly ("meal" | "purchase" | "money" | "sources")[];
          };
          return dependencies.queries.lifeRecord(requestContext, value.id, value.sections);
        }
        if (capabilityName === "money.spending_intents")
          return dependencies.queries.spendingIntents(requestContext, parsed);
        if (capabilityName === "money.use_cycles")
          return dependencies.queries.useCycles(requestContext, parsed);
        if (capabilityName === "life.daily_attention")
          return dependencies.queries.dailyAttention(requestContext, parsed);
        if (capabilityName === "money.service_cards")
          return dependencies.queries.serviceCards(requestContext, parsed);
        if (capabilityName === "money.planning_record")
          return dependencies.queries.moneyPlanningRecord(requestContext, parsed);
        if (capabilityName === "money.planning")
          return dependencies.queries.moneyPlanning(requestContext, (parsed as { period: string }).period);
        if (capabilityName === "money.import_history")
          return dependencies.queries.moneyImportHistory(requestContext, parsed);
        if (capabilityName === "money.import_rules")
          return dependencies.queries.moneyImportRules(requestContext, parsed);
        if (capabilityName === "money.import_review")
          return dependencies.queries.moneyImportReview(
            requestContext,
            (parsed as { batch_id: string }).batch_id,
          );
        if (capabilityName === "money.import_month")
          return dependencies.queries.moneyImportMonth(requestContext, parsed);
        if (capabilityName === "health.daily")
          return dependencies.queries.healthDaily(requestContext, (parsed as { date: string }).date);
        if (capabilityName === "life.meal_diet_review")
          return dependencies.queries.mealDietReview(requestContext, parsed);
        if (capabilityName === "life.diet_review")
          return dependencies.queries.dietReview(requestContext, parsed);
        if (capabilityName === "life.wellness_review")
          return dependencies.queries.wellnessReview(requestContext, parsed);
        if (capabilityName === "health.sleep_insights")
          return dependencies.queries.healthSleepInsights(requestContext, parsed);
        if (capabilityName === "health.get_record")
          return dependencies.queries.healthRecord(requestContext, (parsed as { id: string }).id);
        if (capabilityName === "travel.get_visit")
          return dependencies.queries.standaloneVisit(requestContext, (parsed as { id: string }).id);
        if (capabilityName === "travel.get_trip")
          return dependencies.queries.travelTrip(requestContext, (parsed as { id: string }).id);
        if (capabilityName === "life.record_part")
          return dependencies.queries.recordPart(requestContext, parsed);
        if (capabilityName === "life.assistant_record")
          return dependencies.queries.assistantRecord(requestContext, parsed);
        if (capabilityName === "travel.get_record")
          return dependencies.queries.travelRecord(requestContext, parsed);
        if (capabilityName === "travel.workspace")
          return dependencies.queries.travelWorkspace(requestContext, parsed);
        if (capabilityName === "travel.export")
          return dependencies.queries.travelExport(requestContext, parsed);
        if (capabilityName === "travel.preview_portable")
          return dependencies.queries.previewTravelPortable(requestContext, parsed);
        if (capabilityName === "library.get_item")
          return dependencies.queries.libraryItem(requestContext, (parsed as { id: string }).id);
        if (capabilityName === "library.processing_queue")
          return dependencies.queries.libraryProcessingQueue(requestContext, parsed);
        if (capabilityName in foundationQueries)
          return dependencies.queries.foundation(
            requestContext,
            capabilityName as FoundationQueryName,
            parsed,
          );
        if (capabilityName === "agent.context")
          return dependencies.queries.agentContext(requestContext, parsed);
        if (capabilityName === "agent.get_context_pack")
          return dependencies.queries.agentContextPack(requestContext, parsed, threadId);
        if (capabilityName === "agent.memories")
          return dependencies.queries.agentMemories(requestContext, parsed);
        if (capabilityName === "notifications.list")
          return dependencies.queries.notifications(requestContext, parsed);
        if (capabilityName === "life.owned_items")
          return dependencies.queries.ownedItems(requestContext, parsed);
        if (capabilityName === "life.reviews")
          return dependencies.queries.lifeReviews(requestContext, parsed);
        if (capabilityName === "life.projects")
          return dependencies.queries.lifeProjects(requestContext, parsed);
        if (capabilityName === "life.planning_agenda")
          return dependencies.queries.planningAgenda(requestContext, parsed);
        if (capabilityName === "life.kitchen_record")
          return dependencies.queries.kitchenRecord(requestContext, parsed);
        if (capabilityName === "life.meal_planning")
          return dependencies.queries.mealPlanning(requestContext, parsed);
        if (capabilityName === "money.foreign_entries")
          return dependencies.queries.foreignEntries(requestContext, parsed);
        if (capabilityName === "operations.find")
          return dependencies.executor.findOperationByCommand(
            requestContext,
            (parsed as { command_id: string }).command_id,
          );
        if (capabilityName === "operations.get")
          return dependencies.executor.getOperation(
            requestContext,
            (parsed as { execution_id: string }).execution_id,
          );
        throw new KernelError(422, {
          protocol: "shadow.error",
          code: "validation",
          message: "Runtime requested an unsupported query capability.",
        });
      };
      const consume = async (events: AsyncIterable<RuntimeEvent>): Promise<void> => {
        for await (const rawEvent of events) {
          const event = runtimeEventSchema.parse(rawEvent);
          if (event.runId !== runId) throw new Error("Runtime returned an event for a different run.");
          if (terminal) return;
          if (++runtimeEventCount > 200) throw new Error("Runtime event limit exceeded.");
          if (Date.now() - startedAt > 120_000) throw new Error("Runtime deadline exceeded.");
          if (Buffer.byteLength(JSON.stringify(event)) > 256 * 1024)
            throw new Error("Runtime event is too large.");
          if (seenRuntimeEvents.has(event.id)) continue;
          seenRuntimeEvents.add(event.id);
          if (event.type === "message.delta") {
            if (currentState === "started") await state("streaming");
            assistant += event.text;
            if (assistant.length > 200_000) throw new Error("Runtime answer is too large.");
            await emit({
              id: hostId(),
              run_id: runId,
              type: "message.delta",
              text: event.text,
              runtime_event_id: event.id,
            });
            continue;
          }
          if (event.type === "input.required") {
            if (!assistant.includes(event.prompt)) assistant += `${assistant ? "\n" : ""}${event.prompt}`;
            terminal = "awaiting_input";
            await state("awaiting_input", { fields: [...event.fields], prompt: event.prompt });
            return;
          }
          if (event.type === "run.completed") {
            terminal = "completed";
            await state("completed");
            return;
          }
          if (event.type === "run.interrupted") {
            terminal = "interrupted";
            await state("interrupted", {
              reason: controller.signal.aborted ? abortReason(controller.signal) : event.reason,
            });
            return;
          }
          if (++toolCallCount > 20) throw new Error("Runtime tool-call limit exceeded.");
          if (currentState === "started") await state("streaming");
          const selectedCapability = capabilityRegistry[event.capability as keyof typeof capabilityRegistry];
          if (selectedCapability && capabilityVisible(selectedCapability, requestContext.effects))
            await emit({
              id: hostId(),
              run_id: runId,
              type: "tool.started",
              authority: "host",
              tool_call_id: event.id,
              capability: event.capability,
              mode: selectedCapability.idempotency === "required" ? "write" : "read",
            });
          let result: unknown;
          try {
            result = await dispatchTool(event.capability, event.input, event.id);
          } catch (error) {
            result = toolFailure(
              error,
              event.input,
              capabilityRegistry[event.capability as keyof typeof capabilityRegistry]?.idempotency ===
                "not-applicable",
            );
          }
          const execution = executionResultSchema.safeParse(result);
          if (
            execution.success &&
            capabilityRegistry[event.capability as keyof typeof capabilityRegistry]?.idempotency ===
              "required"
          ) {
            await emit({
              id: hostId(),
              run_id: runId,
              type: "operation.committed",
              authority: "executor",
              subject_id: requestContext.subjectId,
              tool_call_id: event.id,
              capability: event.capability,
              command_id: execution.data.command_id,
              execution_id: execution.data.execution_id,
              result: execution.data,
            });
            await state("committed_partial");
          } else {
            const rejected = isRuntimeToolError(result);
            await emit({
              id: hostId(),
              run_id: runId,
              type: "tool.result",
              authority: "host",
              tool_call_id: event.id,
              capability: event.capability,
              outcome: rejected ? "rejected" : "returned",
              ...(!rejected && event.capability in foundationQueries
                ? {
                    query_input: capabilityRegistry[
                      event.capability as keyof typeof capabilityRegistry
                    ].inputSchema.parse(event.input),
                  }
                : {}),
              result,
            });
          }
          const runtimeResult =
            serializedSize(result) <= 1024 * 1024
              ? result
              : {
                  protocol: "shadow.runtime-tool-error",
                  code: "outcome_unknown",
                  message: "Tool result exceeded the Runtime transfer limit.",
                  retryable: false,
                };
          await consume(
            runtime.submitToolResult(
              {
                protocol: "shadow.runtime-tool-result",
                threadId,
                runId,
                toolCallId: event.id,
                capability: event.capability,
                result: runtimeResult,
              },
              controller.signal,
            ),
          );
          return;
        }
      };
      try {
        await state("started");
        await consume(
          runtime.run(
            {
              threadId,
              runId,
              messageId,
              text: body.text.trim(),
              history,
              personalContext,
              contextPack,
              capabilityProfile,
              discoveryContext,
            },
            controller.signal,
          ),
        );
        if (!terminal) {
          const reason = controller.signal.aborted
            ? abortReason(controller.signal)
            : "Runtime ended without a terminal event.";
          terminal = "interrupted";
          await state("interrupted", { reason });
        }
        await repository.finishRun(
          runId,
          terminal,
          terminal === "interrupted" ? "Run was interrupted." : undefined,
          assistant ? { id: nextId("message"), content: assistant } : undefined,
        );
      } catch (error) {
        const message = controller.signal.aborted
          ? abortReason(controller.signal)
          : error instanceof Error
            ? error.message
            : "Agent run failed";
        terminal = "interrupted";
        try {
          await state("interrupted", { reason: message });
          await repository.finishRun(
            runId,
            controller.signal.aborted ? "interrupted" : "failed",
            message,
            assistant ? { id: nextId("message"), content: assistant } : undefined,
          );
        } catch (finishError) {
          if (!(finishError instanceof KernelError && finishError.detail.code === "conflict"))
            throw finishError;
        }
      } finally {
        clearInterval(heartbeat);
        clearTimeout(deadline);
        activeRuns.delete(runId);
        runChanges.emit("run:" + runId);
      }
    });
  });
  const visibleRunEvents = async <T extends { payload: unknown }>(
    requestContext: RequestContext,
    events: T[],
  ) =>
    Promise.all(
      events.map(async (event) => {
        const payload = event.payload as Record<string, unknown> | null;
        if (typeof payload?.capability === "string") {
          const capability = capabilityRegistry[payload.capability as keyof typeof capabilityRegistry];
          const canReadPayments =
            requestContext.effects.has("money.entry.read") && requestContext.effects.has("library.item.read");
          if (
            !capability ||
            !capabilityVisible(capability, requestContext.effects) ||
            (!canReadPayments && hasPaymentSnapshot(payload))
          )
            return { ...event, payload: { id: payload.id, run_id: payload.run_id, type: "event.redacted" } };
        }
        if (payload?.type !== "tool.result" || payload.outcome !== "returned") return event;
        if (typeof payload.capability === "string" && payload.capability in foundationQueries) {
          if (
            await dependencies.queries.revalidateFoundation(
              requestContext,
              payload.capability as FoundationQueryName,
              payload.query_input,
              payload.result,
            )
          )
            return event;
        } else if (payload.capability === "agent.context") {
          if (await dependencies.queries.revalidateAgentContext(requestContext, payload.result)) return event;
        } else return event;
        const { query_input: removed, ...safe } = payload;
        return {
          ...event,
          payload: {
            ...safe,
            outcome: "rejected",
            result: {
              protocol: "shadow.error",
              code: "not_found",
              message: "本次查询的记录已变更或当前不可见，请重新查询。",
            },
          },
        };
      }),
    );
  app.get("/api/threads/:threadId/runs", async (context) => {
    const requestContext = context.get("requestContext");
    if (!requestContext.effects.has("agent.run")) throw permissionDenied("agent.run");
    return context.json(
      threadRunsResultSchema.parse({
        items: dependencies.agent
          ? await dependencies.agent.repository.listRuns(
              requestContext.subjectId,
              context.req.param("threadId"),
            )
          : [],
      }),
    );
  });
  const readRunPage = async (
    repository: AgentRepository,
    request: RequestContext,
    run: StoredRun,
    after: number,
    limit: number,
  ) => {
    const events =
      after < run.last_sequence
        ? await visibleRunEvents(
            request,
            await repository.events(request.subjectId, run.id, after, limit, run.last_sequence),
          )
        : [];
    const next = events.at(-1)?.sequence ?? after;
    return runPageResultSchema.parse({ run, events, next_after: next, has_more: next < run.last_sequence });
  };
  app.get("/api/runs/:runId", async (context) => {
    if (!dependencies.agent)
      return context.json({ protocol: "shadow.error", code: "not_found", message: "Run not found." }, 404);
    const requestContext = context.get("requestContext");
    if (!requestContext.effects.has("agent.run")) throw permissionDenied("agent.run");
    const runId = context.req.param("runId"),
      run = await dependencies.agent.repository.run(requestContext.subjectId, runId);
    if (!run)
      return context.json({ protocol: "shadow.error", code: "not_found", message: "Run not found." }, 404);
    const input = runPageInputSchema.parse({
      after: Number(context.req.query("after") ?? "0"),
      limit: Number(context.req.query("limit") ?? "1000"),
    });
    return context.json(
      await readRunPage(dependencies.agent.repository, requestContext, run, input.after, input.limit),
    );
  });
  app.get("/api/runs/:runId/stream", async (context) => {
    const request = context.get("requestContext");
    if (!request.effects.has("agent.run")) throw permissionDenied("agent.run");
    const repository = dependencies.agent?.repository;
    const runId = context.req.param("runId");
    const { after, limit } = runPageInputSchema.parse({
      after: Number(context.req.query("after") ?? "0"),
      limit: Number(context.req.query("limit") ?? "100"),
    });
    const eventKey = "run:" + runId;
    const initial = await repository?.run(request.subjectId, runId);
    if (!repository || !initial)
      return context.json({ protocol: "shadow.error", code: "not_found", message: "Run not found." }, 404);
    if (after > initial.last_sequence)
      return context.json(
        {
          protocol: "shadow.error",
          code: "validation",
          message: "Run cursor is ahead of the stored sequence.",
        },
        422,
      );
    context.header("X-Accel-Buffering", "no");
    const response = streamSSE(context, async (stream) => {
      const disconnected = new AbortController();
      const deadline = AbortSignal.any([disconnected.signal, AbortSignal.timeout(20_000)]);
      stream.onAbort(() => disconnected.abort());
      let previousSequence = after,
        previousStatus: StoredRun["status"] | undefined;
      let changes = 0,
        lastRead = 0;
      const notify = () => {
        changes++;
      };
      runChanges.on(eventKey, notify);
      try {
        let run: StoredRun | undefined = initial;
        while (run && !deadline.aborted) {
          const first = previousStatus === undefined;
          if (first || run.last_sequence > previousSequence || run.status !== previousStatus) {
            const page = await readRunPage(repository, request, run, previousSequence, limit);
            await stream.writeSSE({
              event: "run.page",
              id: String(page.next_after),
              data: JSON.stringify(page),
            });
            previousSequence = page.next_after;
            previousStatus = run.status;
            if (!page.has_more && run.status !== "running") break;
            if (page.has_more && page.events.length === 0) break;
            if (page.has_more) continue;
          }
          if (lastRead === changes) {
            const idle = AbortSignal.any([deadline, AbortSignal.timeout(3_000)]);
            try {
              await once(runChanges, eventKey, { signal: idle });
            } catch (failure) {
              if (!idle.aborted) throw failure;
              if (deadline.aborted) break;
              await stream.writeSSE({ event: "keepalive", data: "{}" });
            }
          }
          lastRead = changes;
          run = await repository.run(request.subjectId, runId);
        }
      } finally {
        runChanges.off(eventKey, notify);
      }
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  });
  app.post("/api/runs/:runId/stop", async (context) => {
    if (!dependencies.agent)
      return context.json({ protocol: "shadow.error", code: "not_found", message: "Run not found." }, 404);
    const requestContext = context.get("requestContext");
    if (!requestContext.effects.has("agent.run")) throw permissionDenied("agent.run");
    const runId = context.req.param("runId"),
      status = await dependencies.agent.repository.requestStop(requestContext.subjectId, runId);
    if (!status)
      return context.json({ protocol: "shadow.error", code: "not_found", message: "Run not found." }, 404);
    const active = activeRuns.get(runId);
    if (active?.subjectId === requestContext.subjectId && !active.controller.signal.aborted)
      active.controller.abort("stopped_by_user");
    return context.json({ run_id: runId, status });
  });
  app.get("/api/runs/:runId/events", async (context) => {
    if (!dependencies.agent) return context.json({ items: [], next_after: 0, has_more: false });
    const requestContext = context.get("requestContext");
    if (!requestContext.effects.has("agent.run")) throw permissionDenied("agent.run");
    const runId = context.req.param("runId"),
      run = await dependencies.agent.repository.run(requestContext.subjectId, runId);
    if (!run) return context.json({ items: [], next_after: 0, has_more: false });
    const input = runPageInputSchema.parse({
      after: Number(context.req.query("after") ?? "0"),
      limit: Number(context.req.query("limit") ?? "1000"),
    });
    const items = await visibleRunEvents(
        requestContext,
        await dependencies.agent.repository.events(
          requestContext.subjectId,
          runId,
          input.after,
          input.limit,
          run.last_sequence,
        ),
      ),
      next = items.at(-1)?.sequence ?? input.after;
    return context.json(
      runEventsPageResultSchema.parse({ items, next_after: next, has_more: next < run.last_sequence }),
    );
  });

  app.onError((error, context) => {
    if (error instanceof KernelError) return context.json(error.detail, error.status as 400);
    if (error instanceof z.ZodError) return context.json(commandValidationError(error), 422);
    if (error instanceof SyntaxError)
      return context.json(
        { protocol: "shadow.error", code: "validation", message: "Command body must be valid JSON." },
        400,
      );
    if (context.req.path === "/api/agent/context")
      return context.json(
        {
          protocol: "shadow.error",
          code: "temporarily_unavailable",
          message: "Task context query is unavailable; no empty success or write is claimed.",
        },
        500,
      );
    const cause = error.cause ?? error;
    const code = cause !== null && typeof cause === "object" && "code" in cause ? cause.code : undefined;
    // Database exceptions can embed raw command values in their message and cause.
    console.error(
      JSON.stringify({
        event: "http.error",
        method: context.req.method,
        route: requestLogRoute(context),
        ...(typeof code === "string" && /^[0-9][A-Z0-9]{4}$/u.test(code) ? { sqlstate: code } : {}),
      }),
    );
    return context.json(
      {
        protocol: "shadow.error",
        code: "outcome_unknown",
        message: "The request outcome could not be established.",
      },
      500,
    );
  });
  return app;
}

function toolFailure(error: unknown, input?: unknown, readOnly = false): Record<string, unknown> {
  if (error instanceof z.ZodError) {
    const fields = error.issues.map((issue) => issue.path.join(".")).filter(Boolean),
      missing = error.issues.some(
        (issue) => issue.code === "invalid_type" && valueAt(input, issue.path) === undefined,
      );
    return {
      protocol: "shadow.runtime-tool-error",
      code: missing ? "missing_fact" : "validation",
      message: missing
        ? "缺少完成操作所需的事实，请只追问这些字段。"
        : "工具参数不符合合同，请根据字段错误修正后继续。",
      fields,
      retryable: true,
    };
  }
  if (error instanceof KernelError)
    return {
      ...error.detail,
      protocol: "shadow.runtime-tool-error",
      retryable:
        error.detail.code === "missing_fact" ||
        error.detail.code === "validation" ||
        error.detail.code === "conflict",
    };
  return {
    protocol: "shadow.runtime-tool-error",
    code: readOnly ? "temporarily_unavailable" : "outcome_unknown",
    message: readOnly
      ? "Tool query is unavailable; no empty success is claimed."
      : "Tool execution outcome is unknown.",
    retryable: false,
  };
}
function valueAt(value: unknown, path: readonly PropertyKey[]): unknown {
  let current = value;
  for (const key of path) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<PropertyKey, unknown>)[key];
  }
  return current;
}
function serializedSize(value: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(value));
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}
function isRuntimeToolError(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === "object" &&
    (value as { protocol?: unknown }).protocol === "shadow.runtime-tool-error"
  );
}
function safeRequestId(value: string | undefined): string {
  return value && /^[A-Za-z0-9._:-]{8,128}$/u.test(value) ? value : crypto.randomUUID();
}
function requestLogRoute(context: Context): string {
  const path =
    matchedRoutes(context).findLast((route) => route.method === context.req.method)?.path ?? "/:unmatched";
  if (path === "/api/agent/foundation/:name" && context.req.path === "/api/agent/foundation/changes") {
    return "/api/agent/foundation/changes";
  }
  return path;
}
function abortReason(signal: AbortSignal): string {
  if (signal.reason === "stopped_by_user") return "Run stopped by the user.";
  if (signal.reason === "deadline_exceeded") return "Runtime deadline exceeded.";
  return "Run was cancelled.";
}
type MessageCursor = { at: string; id: string; as_of: string };
function decodeMessageCursor(cursor: string): MessageCursor {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new KernelError(422, {
      protocol: "shadow.error",
      code: "validation",
      message: "Message cursor is invalid.",
      fields: ["cursor"],
    });
  }
  const parsed = z
    .object({
      at: z.iso.datetime({ offset: true }),
      id: z.string().min(8),
      as_of: z.iso.datetime({ offset: true }),
    })
    .strict()
    .safeParse(value);
  if (!parsed.success)
    throw new KernelError(422, {
      protocol: "shadow.error",
      code: "validation",
      message: "Message cursor is invalid.",
      fields: ["cursor"],
    });
  return parsed.data;
}
const safePreviewMediaTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
  "audio/mpeg",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "video/mp4",
  "video/webm",
  "text/plain",
]);
function secureAssetHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "cross-origin-resource-policy": "same-origin",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; sandbox",
    ...extra,
  };
}
function assetFileName(versionId: string, mediaType: string): string {
  const safe = versionId.replace(/[^A-Za-z0-9._-]/gu, "_").slice(0, 128) || "asset",
    extensions: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/gif": "gif",
      "image/webp": "webp",
      "image/avif": "avif",
      "audio/mpeg": "mp3",
      "audio/mp4": "m4a",
      "audio/wav": "wav",
      "audio/ogg": "ogg",
      "video/mp4": "mp4",
      "video/webm": "webm",
      "text/plain": "txt",
      "application/pdf": "pdf",
      "image/svg+xml": "svg",
      "text/html": "html",
    };
  return `${safe}.${extensions[mediaType] ?? "bin"}`;
}
