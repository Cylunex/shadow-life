import { lifeTodayResultSchema } from "@shadow/contracts";
export type DashboardDomain = "meals" | "money" | "health" | "travel" | "library";
export type TodayOverview = ReturnType<typeof lifeTodayResultSchema.parse>;
export interface TimelineItem {
  domain: DashboardDomain;
  kind: string;
  id: string;
  happened_at: string;
  happened_on?: string;
  has_exact_time?: boolean;
  title: string;
  amount?: string;
  currency?: string;
  record_id?: string;
  batch_id?: string;
}
export interface HealthTrend {
  metric_key: string;
  points: Array<{
    id: string;
    occurred_on: string;
    occurred_at: string | null;
    value: string;
    unit: string;
    source_kind: string;
    revision: number;
  }>;
  coverage: { from: string | null; to: string | null; points: number; truncated: boolean };
  as_of: string;
}
export interface HealthSource {
  source_type: string;
  instance_key: string;
  permission_state: string;
  sync_epoch: number;
  cursors: Array<{
    device_id: string;
    record_type: string;
    state: string;
    sync_epoch: number;
    updated_at: string;
  }>;
}
export interface HealthWorkspace {
  daily?: Record<string, unknown>;
  trend?: HealthTrend;
  sources?: HealthSource[];
  errors: Partial<Record<"daily" | "trend" | "sources", string>>;
}
export interface DashboardLoad {
  data: Partial<Record<DashboardDomain, unknown[]>>;
  today?: TodayOverview;
  timeline?: { items: TimelineItem[]; next_cursor: string | null; as_of: string };
  health?: HealthWorkspace;
  capabilities: string[];
  identity: { subjectId: string; clientId: string; issuer: string };
  errors: Partial<Record<DashboardDomain | "today" | "timeline", string>>;
  epochHeader: string;
}

const domainCapabilities: Record<DashboardDomain, string> = {
  meals: "life.list_meals",
  money: "money.records",
  health: "health.records",
  travel: "travel.records",
  library: "library.records",
};
const domainEndpoints: Record<DashboardDomain, string> = {
  meals: "/api/meals",
  money: "/api/money",
  health: "/api/health",
  travel: "/api/travel",
  library: "/api/library",
};

export type DashboardScope = "today" | "timeline" | "health" | "access";
type DashboardAccess = Pick<DashboardLoad, "identity" | "capabilities" | "epochHeader">;

async function readAccess(get: (url: string) => Promise<Response>): Promise<DashboardAccess> {
  const [epochResponse, capabilityResponse] = await Promise.all([
    get("/api/write-epochs"),
    get("/api/capabilities"),
  ]);
  if (!capabilityResponse.ok)
    throw new Error(
      capabilityResponse.status === 401
        ? "登录已失效，请重新登录。"
        : `读取授权能力失败（HTTP ${capabilityResponse.status}）`,
    );
  const capabilityBody = (await capabilityResponse.json()) as {
      subject_id?: unknown;
      client_id?: unknown;
      issuer?: unknown;
      capabilities?: Array<{ name?: unknown }>;
    },
    visible = new Set(
      (capabilityBody.capabilities ?? []).flatMap((item) =>
        typeof item.name === "string" ? [item.name] : [],
      ),
    );
  if (
    typeof capabilityBody.subject_id !== "string" ||
    !capabilityBody.subject_id ||
    typeof capabilityBody.client_id !== "string" ||
    !capabilityBody.client_id ||
    typeof capabilityBody.issuer !== "string" ||
    !capabilityBody.issuer
  )
    throw new Error("服务端没有返回完整的会话身份，写入功能已停用。");
  let epochHeader = "";
  if (epochResponse.ok) {
    const body = (await epochResponse.json()) as { items?: Array<{ domain?: unknown; epoch?: unknown }> };
    epochHeader = (body.items ?? [])
      .filter(
        (item): item is { domain: string; epoch: number } =>
          typeof item.domain === "string" && Number.isSafeInteger(item.epoch),
      )
      .map((item) => `${item.domain}=${item.epoch}`)
      .join(",");
  }
  return {
    capabilities: [...visible].sort(),
    identity: {
      subjectId: capabilityBody.subject_id,
      clientId: capabilityBody.client_id,
      issuer: capabilityBody.issuer,
    },
    epochHeader,
  };
}

export async function loadDashboard(
  fetcher: typeof fetch,
  headers: HeadersInit,
  options: {
    date?: string;
    timeZone?: string;
    scope?: DashboardScope;
    access?: DashboardAccess;
    signal?: AbortSignal;
  } = {},
): Promise<DashboardLoad> {
  const { scope, signal } = options;
  const get = (url: string) => fetcher(url, { headers, signal: signal ?? null });
  const access = options.access ?? (await readAccess(get));
  signal?.throwIfAborted();
  const result: DashboardLoad = { ...access, data: {}, errors: {} };
  if (scope === "access") return result;
  const visible = new Set(access.capabilities);
  const today = !scope || scope === "today";
  const health: HealthWorkspace = { errors: {} };
  if (visible.has("health.daily") || visible.has("health.trend") || visible.has("health.sources"))
    result.health = health;

  // Independent reads can start together. One failed panel should not discard its siblings.
  const tasks: Promise<void>[] = [];
  function collect<K extends string>(errors: Partial<Record<K, string>>, key: K, read: () => Promise<void>) {
    tasks.push(
      read().catch((error) => {
        signal?.throwIfAborted();
        errors[key] = error instanceof Error ? error.message : "读取失败";
      }),
    );
  }
  async function json(url: string) {
    const response = await get(url);
    if (!response.ok)
      throw new Error(response.status === 401 ? "登录已失效，请重新登录。" : `HTTP ${response.status}`);
    return response.json();
  }
  if (!scope || (today && !visible.has("life.timeline"))) {
    for (const domain of Object.keys(domainCapabilities) as DashboardDomain[]) {
      if (!visible.has(domainCapabilities[domain])) continue;
      collect(result.errors, domain, async () => {
        const body = await json(domainEndpoints[domain]);
        if (!Array.isArray(body.items)) throw new Error("响应格式无效");
        result.data[domain] = body.items;
      });
    }
  }
  const date = options.date ?? new Intl.DateTimeFormat("en-CA").format(new Date());
  const timeZone = encodeURIComponent(options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (today && visible.has("life.today"))
    collect(result.errors, "today", async () => {
      const parsed = lifeTodayResultSchema.safeParse(
        await json(`/api/today?date=${encodeURIComponent(date)}&time_zone=${timeZone}`),
      );
      if (!parsed.success || parsed.data.date !== date) throw new Error("概览数据不完整或日期不匹配");
      result.today = parsed.data;
    });
  if ((today || scope === "timeline") && visible.has("life.timeline"))
    collect(result.errors, "timeline", async () => {
      const limit = scope === "today" ? 6 : 30;
      result.timeline = await json(`/api/timeline?view=events&limit=${limit}&time_zone=${timeZone}`);
    });
  if (!scope && visible.has("health.daily"))
    collect(health.errors, "daily", async () => {
      const response = await get(`/api/health/daily/${encodeURIComponent(date)}`);
      if (response.status === 404) return;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      health.daily = await response.json();
    });
  if (today && visible.has("health.trend"))
    collect(health.errors, "trend", async () => {
      health.trend = await loadHealthTrend(fetcher, headers, "weight", undefined, signal);
    });
  if ((!scope || scope === "health") && visible.has("health.sources"))
    collect(health.errors, "sources", async () => {
      health.sources = (await json("/api/health/sources")).items;
    });
  await Promise.all(tasks);
  signal?.throwIfAborted();
  return result;
}

export async function loadHealthTrend(
  fetcher: typeof fetch,
  headers: HeadersInit,
  metric: string,
  range?: { from: string; to: string },
  signal?: AbortSignal,
): Promise<HealthTrend> {
  const query =
    `metric_key=${encodeURIComponent(metric)}&limit=90` +
    (range ? `&${new URLSearchParams({ from: range.from, to: range.to })}` : "");
  const response = await fetcher(`/api/health/trend?${query}`, { headers, signal: signal ?? null });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<HealthTrend>;
}

export function timelineDate(
  item: Pick<TimelineItem, "kind" | "happened_at" | "happened_on" | "has_exact_time">,
  compact = false,
) {
  const timed = item.has_exact_time ?? ["activity_capture", "action_completion"].includes(item.kind);
  if (!timed && item.happened_on) return item.happened_on;
  const instant = new Date(item.happened_at);
  if (!Number.isFinite(instant.valueOf())) return item.happened_on ?? "日期未知";
  return new Intl.DateTimeFormat("zh-CN", {
    ...(compact ? {} : { year: "numeric" }),
    month: "short",
    day: "numeric",
    ...(timed ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(instant);
}
