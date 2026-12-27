import { localDay as today, deviceZone as zone } from "./travel-time.js";
import { PaymentMethodSelect } from "./PaymentMethodSelect.js";
import { HealthDayOverview } from "./HealthDayOverview.js";
import { dailyHref, offsetDate } from "./daily-navigation.js";
import { MorningCheckinPanel } from "./MorningCheckinPanel.js";
import { UpcomingAgenda } from "./UpcomingAgenda.js";
import { IntervalReminders } from "./IntervalEvents.js";
import { FeatureDirectory } from "./FeatureDirectory.js";
import { useModalFocus } from "./use-modal-focus.js";
import { Assistant } from "./Assistant.js";
import {
  lazy,
  Suspense,
  StrictMode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { lifeTodayResultSchema, localDate, moneySummarySchema } from "@shadow/contracts";
import "./styles.css";
import {
  timelineDate,
  loadDashboard,
  loadHealthTrend,
  type DashboardDomain,
  type DashboardLoad,
  type DashboardScope,
  type HealthTrend,
  type HealthWorkspace,
  type TimelineItem,
  type TodayOverview,
} from "./dashboard.js";
import {
  buildFormCommand,
  goalMetricUnits,
  healthMetricUnits,
  initialRecordFields,
  type HealthGoalMetric,
  type HealthMetric,
  type MealType,
  type PlanKind,
  type RecordFormFields,
  type RecordKind,
} from "./record-form.js";
import {
  loadRecordDetail,
  selectionFromLocation,
  selectionHref,
  type RecordSelection,
} from "./record-detail.js";
import { TrainingHomeCard, HouseholdAttention } from "./TrainingHomeCard.js";
import { NotificationPanel } from "./NotificationPanel.js";
import { MealDiary } from "./MealDiary.js";
import { MealTemplateCapture } from "./MealTemplateCapture.js";
import type { MoneyListCache } from "./MoneyWorkspace.js";
import { CommandController, type CommandStorage, type Execute } from "./command-controller.js";
import { formatMoneyAmount } from "./money-display.js";
import { formatHealthReading } from "./health-display.js";
import appIcon from "./assets/shadow-life-icon.png";

function lazyPanel<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  return lazy(async (): Promise<{ default: ComponentType<Props> }> => {
    try {
      return { default: await load() };
    } catch {
      return {
        default: () => (
          <p role="alert">
            页面加载失败，请检查网络后重试。 <button onClick={() => location.reload()}>重新加载</button>
          </p>
        ),
      };
    }
  });
}

const RecordBrowser = lazyPanel(async () => (await import("./RecordBrowser.js")).RecordBrowser);
const PersonalRecords = lazyPanel(async () => (await import("./PersonalRecords.js")).PersonalRecords);
const TrainingWorkspace = lazyPanel(async () => (await import("./WorkoutMenuPanel.js")).TrainingWorkspace);
const FoodCatalogPanel = lazyPanel(async () => (await import("./FoodCatalogPanel.js")).FoodCatalogPanel);
const TravelPanel = lazyPanel(async () => (await import("./TravelPanel.js")).TravelPanel);
const LibraryPanel = lazyPanel(async () => (await import("./LibraryPanel.js")).LibraryPanel);
const OwnedItemsPanel = lazyPanel(async () => (await import("./OwnedItemsPanel.js")).OwnedItemsPanel);
const PersonalAgentPanel = lazyPanel(
  async () => (await import("./PersonalAgentPanel.js")).PersonalAgentPanel,
);
const LifeReviewPanel = lazyPanel(async () => (await import("./LifeReviewPanel.js")).LifeReviewPanel);
const LifeProjectPanel = lazyPanel(async () => (await import("./LifeProjectPanel.js")).LifeProjectPanel);
const MoneyPlanningPanel = lazyPanel(
  async () => (await import("./MoneyPlanningPanel.js")).MoneyPlanningPanel,
);
const MealPlanningPanel = lazyPanel(async () => (await import("./MealPlanningPanel.js")).MealPlanningPanel);
const MoneyWorkspace = lazyPanel(async () => (await import("./MoneyWorkspace.js")).MoneyWorkspace);
const ConsumptionStatsPanel = lazyPanel(
  async () => (await import("./ConsumptionStatsPanel.js")).ConsumptionStatsPanel,
);
const ServiceCardsPanel = lazyPanel(async () => (await import("./ServiceCardsPanel.js")).ServiceCardsPanel);
const SpendingIntents = lazyPanel(async () => (await import("./SpendingIntents.js")).SpendingIntents);
const UseCyclePanel = lazyPanel(async () => (await import("./UseCyclePanel.js")).UseCyclePanel);
const DiningWorkspace = lazyPanel(async () => (await import("./DiningWorkspace.js")).DiningWorkspace);
const WellnessReviewPanel = lazyPanel(
  async () => (await import("./WellnessReviewPanel.js")).WellnessReviewPanel,
);
const AgentToolsPanel = lazyPanel(async () => (await import("./AgentToolsPanel.js")).AgentToolsPanel);

declare global {
  interface Window {
    ShadowLifeHost?: {
      syncHealth?: () => void;
      saveExport?: (filename: string, mimeType: string, base64: string) => void;
    };
  }
}
type Tab = "today" | "record" | "plan" | "library";
type LoadState = "loading" | "ready" | "partial" | "error";
const workspaceSections = {
  record: [
    ["timeline", "全部"],
    ["stats", "统计"],
    ["health", "健康"],
    ["training", "训练"],
    ["food", "饮食"],
    ["dining", "菜品统计"],
    ["money", "消费"],
    ["items", "物品"],
  ],
  plan: [
    ["agent", "目标与助手"],
    ["projects", "项目"],
    ["budget", "预算与周期"],
    ["wishes", "心愿清单"],
    ["supplies", "消耗品"],
    ["cards", "次卡"],
    ["meals", "餐单"],
    ["travel", "旅行"],
    ["reviews", "回顾"],
    ["quick", "新建"],
  ],
  library: [
    ["browse", "全部资料"],
    ["quick", "新建笔记"],
  ],
} as const;
const defaultSection = { record: "timeline", plan: "projects", library: "browse" } as const;
const healthMetricLabels: Record<HealthMetric, string> = {
  weight: "体重",
  body_fat: "体脂率",
  heart_rate: "心率",
  blood_pressure_systolic: "收缩压",
  blood_pressure_diastolic: "舒张压",
  temperature: "体温",
  sleep_duration: "睡眠时长",
  steps: "步数",
  custom: "其他",
};
const auth = import.meta.env.DEV ? { authorization: "Bearer dev:subject_example" } : {};
const headers = { "content-type": "application/json", ...auth };
let epochHeader = "";
const writeHeaders = () => ({ ...headers, ...(epochHeader ? { "x-shadow-write-epochs": epochHeader } : {}) });
const unavailableStorage: CommandStorage = {
  getItem() {
    throw new Error("storage unavailable");
  },
  setItem() {
    throw new Error("storage unavailable");
  },
  removeItem() {
    throw new Error("storage unavailable");
  },
};
function browserStorage(name: "localStorage" | "sessionStorage"): CommandStorage {
  try {
    return window[name];
  } catch {
    return unavailableStorage;
  }
}
const persistentStorage = browserStorage("localStorage"),
  ephemeralStorage = browserStorage("sessionStorage");
const commandController = new CommandController(
  fetch,
  writeHeaders,
  persistentStorage,
  `shadow-life:${location.origin}${location.pathname}`,
  ephemeralStorage,
);
const command: Execute = async (...args) => {
  const receipt = await commandController.execute(...args);
  if (receipt.recoveredEarlierInput)
    throw new Error("已确认上一笔操作保存成功。当前改动尚未提交，请核对内容。");
  return receipt;
};
function dayFromLocation() {
  const value = localDate.safeParse(new URLSearchParams(location.search).get("day"));
  return value.success && value.data >= "0002-01-01" && value.data <= today() ? value.data : today();
}
function normalizeLegacyImportRoute(url: URL) {
  if (url.searchParams.get("tab") !== "plan" || url.searchParams.get("section") !== "import") return;
  url.searchParams.set("tab", "record");
  url.searchParams.set("section", "money");
  url.searchParams.set("money_tab", "imports");
}
const personalSections: Partial<Record<string, string[]>> = {
  "record/health": ["体检项目对照", "不适发作", "路线与训练复盘"],
  "record/training": ["路线与训练复盘"],
  "record/items": ["收纳位置", "售后与消费来源"],
  "record/food": ["门店食品库"],
  "record/money": ["售后与消费来源"],
  "plan/meals": ["门店食品库"],
  "plan/travel": ["旅行小记与票据"],
  "plan/reviews": ["精选录音", "线下时间线"],
  "library/browse": ["资料筛选", "精选录音"],
};
const initialUrl = new URL(location.href);
normalizeLegacyImportRoute(initialUrl);
if (initialUrl.href !== location.href) history.replaceState(history.state, "", initialUrl);

const initialTab = initialUrl.searchParams.get("tab");
const initialSection = initialUrl.searchParams.get("section");

type EntryDraft = { fields: RecordFormFields; pending?: boolean; error?: string; saved?: boolean };
type EntryKey = PlanKind | "library";
type CaptureDrafts = Partial<Record<RecordKind, Pick<EntryDraft, "fields" | "error">>>;

function pushPage(url: string | URL, fromSearch = false) {
  history.replaceState({ ...history.state, shadowScroll: window.scrollY, shadowSearch: fromSearch }, "");
  history.pushState(fromSearch ? { fromSearch: true } : null, "", url);
}
function App() {
  const [mealDay, setMealDay] = useState(dayFromLocation);
  const [routeRevision, setRouteRevision] = useState(0);
  const [healthWindow, setHealthWindow] = useState<7 | 30 | 90>(30);
  const [diaryVersion, setDiaryVersion] = useState(0);
  const [moneyVersion, setMoneyVersion] = useState(0);
  function refreshDiary() {
    setDiaryVersion((value) => value + 1);
  }
  function chooseMealDay(day: string) {
    if (!localDate.safeParse(day).success || day < "0002-01-01" || day > today()) return;
    setMealDay(day);
    const params = new URLSearchParams(location.search);
    params.set("day", day);
    history.replaceState(history.state, "", `?${params}`);
  }
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const pendingSearch = useRef("");
  const searchButton = useRef<HTMLButtonElement>(null);

  const [toolsOpen, setToolsOpen] = useState(initialUrl.searchParams.get("tools") === "1");
  const [tab, setTab] = useState<Tab>(
    initialTab === "record" || initialTab === "plan" || initialTab === "library" ? initialTab : "today",
  );
  const [assistantOpen, setAssistantOpen] = useState(initialTab === "assistant");
  const [section, setSection] = useState<string>(
    initialSection || (tab === "today" ? "timeline" : defaultSection[tab]),
  );
  const [quickOpen, setQuickOpen] = useState(false);
  useModalFocus(
    quickOpen || assistantOpen || featuresOpen,
    featuresOpen && history.state?.shadowSearch ? searchButton : undefined,
  );
  useEffect(() => {
    function searchShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.shiftKey)
        return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      if (document.querySelector('[role="dialog"][aria-modal="true"],dialog[open]')) return;
      event.preventDefault();
      setFeaturesOpen(true);
    }
    document.addEventListener("keydown", searchShortcut);
    return () => document.removeEventListener("keydown", searchShortcut);
  }, []);
  const [captureKind, setCaptureKind] = useState<RecordKind>();
  const [captureDay, setCaptureDay] = useState(today);
  const [captureMessage, setCaptureMessage] = useState<string>();
  // Index by the day the editor was opened from. Editing an occurrence date
  // must not move this draft into another day's unfinished form.
  const [captures, setCaptures] = useState<Record<string, CaptureDrafts>>({});
  const capture = captureKind ? captures[captureDay]?.[captureKind] : undefined;
  const blankCapture = useMemo(
    () => ({ ...initialRecordFields(captureDay, zone()), kind: captureKind ?? "expense" }),
    [captureDay, captureKind, quickOpen],
  );
  const fields = capture?.fields ?? blankCapture;
  function updateCapture(draft?: CaptureDrafts[RecordKind]) {
    if (!captureKind) return;
    setCaptures((current) => {
      const drafts = { ...current[captureDay] };
      if (draft) drafts[captureKind] = draft;
      else delete drafts[captureKind];
      const next = { ...current };
      if (Object.keys(drafts).length) next[captureDay] = drafts;
      else delete next[captureDay];
      return next;
    });
  }
  const [data, setData] = useState<Partial<Record<DashboardDomain, unknown[]>>>({});
  const [todayData, setTodayData] = useState<TodayOverview>();
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [timelineCursor, setTimelineCursor] = useState<string | null>(null);
  const [timelineError, setTimelineError] = useState<string>();
  const [timelineVersion, setTimelineVersion] = useState(0);
  const [healthWorkspace, setHealthWorkspace] = useState<HealthWorkspace>();
  const [capabilities, setCapabilities] = useState<string[]>([]);
  const [identityKey, setIdentityKey] = useState("");
  useEffect(() => {
    if (identityKey) pendingSearch.current = "";
  }, [identityKey]);
  const moneyCache = useMemo<MoneyListCache>(() => ({}), [identityKey]);
  const [healthMetric, setHealthMetric] = useState<HealthMetric>("weight");
  const [entries, setEntries] = useState<Partial<Record<EntryKey, EntryDraft>>>({});
  const [planKind, setPlanKind] = useState<PlanKind>("budget");
  const [readError, setReadError] = useState<string>();
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [pending, setPending] = useState(false);
  const dashboardAccess = useRef<
    Pick<DashboardLoad, "capabilities" | "identity" | "epochHeader"> | undefined
  >(undefined);
  const dashboardRequest = useRef<AbortController>(null);
  const scope: DashboardScope =
    tab === "today"
      ? "today"
      : tab === "record" && section === "timeline"
        ? "timeline"
        : tab === "record" && section === "health"
          ? "health"
          : "access";
  const currentScope = useRef(scope);
  useLayoutEffect(() => {
    currentScope.current = scope;
  }, [scope]);
  async function load(scope = currentScope.current) {
    dashboardRequest.current?.abort();
    if (scope === "access" && dashboardAccess.current) {
      setReadError(undefined);
      setLoadState("ready");
      return;
    }
    const controller = new AbortController();
    dashboardRequest.current = controller;
    setLoadState("loading");
    try {
      const loaded = await loadDashboard(fetch, auth, {
        date: today(),
        timeZone: zone(),
        scope,
        signal: controller.signal,
        ...(dashboardAccess.current ? { access: dashboardAccess.current } : {}),
      });
      if (controller.signal.aborted) return;
      const { identity, capabilities, epochHeader: epoch } = loaded;
      dashboardAccess.current = { identity, capabilities, epochHeader: epoch };
      commandController.setIdentity(identity.issuer, identity.subjectId, identity.clientId);
      setIdentityKey(`${identity.issuer}:${identity.subjectId}:${identity.clientId}`);
      epochHeader = epoch;
      setCapabilities(capabilities);
      if (scope === "today") {
        setData(loaded.data);
        setTodayData(loaded.today);
      }
      if (scope === "timeline") setTimelineError(loaded.errors.timeline);
      if (scope === "today" || scope === "timeline") {
        setTimeline(loaded.timeline?.items ?? []);
        setTimelineCursor(loaded.timeline?.next_cursor ?? null);
      }
      if (scope === "health" || scope === "today")
        setHealthWorkspace((current) => {
          if (scope === "today") return loaded.health;
          const trend = current?.trend;
          return {
            ...loaded.health,
            ...(trend ? { trend } : {}),
            errors: {
              ...loaded.health?.errors,
              ...(current?.errors.trend ? { trend: current.errors.trend } : {}),
            },
          };
        });
      const labels: Record<DashboardDomain | "today" | "timeline", string> = {
        meals: "饮食",
        money: "账目",
        health: "健康",
        travel: "旅行",
        library: "资料",
        today: "生活概览",
        timeline: "时间线",
      };
      const messages = (Object.entries(loaded.errors) as [DashboardDomain | "today" | "timeline", string][])
        .filter(([domain]) => scope !== "timeline" || domain !== "timeline")
        .map(([domain, message]) => `${labels[domain]}：${message}`);
      setReadError(messages.length ? messages.join("；") : undefined);
      setLoadState(messages.length || (scope === "today" && !loaded.today) ? "partial" : "ready");
    } catch (caught) {
      if (controller.signal.aborted) return;
      setReadError(caught instanceof Error ? caught.message : "读取失败");
      setLoadState("error");
    }
  }
  async function refreshAfterWrite() {
    if (
      currentScope.current === "timeline" &&
      dashboardAccess.current?.capabilities.includes("life.timeline")
    ) {
      setTimelineVersion((version) => version + 1);
    } else await load();
  }
  useEffect(() => {
    void load(scope);
    return () => dashboardRequest.current?.abort();
  }, [scope]);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    if (toolsOpen) query.set("tools", "1");
    else query.delete("tools");
    history.replaceState(history.state, "", `${location.pathname}?${query}${location.hash}`);
  }, [toolsOpen]);
  useLayoutEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    return () => {
      history.scrollRestoration = previous;
    };
  }, []);
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [tab, section]);
  useEffect(() => {
    if (tab === "today") return;
    const available = workspaceSections[tab].map((item) => item[0] as string);
    if (!available.includes(section)) setSection(available[0]!);
  }, [tab, section]);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    query.set("tab", assistantOpen ? "assistant" : tab);
    if (tab !== "today") query.set("section", section);
    else query.delete("section");
    history.replaceState(history.state, "", `${location.pathname}?${query.toString()}${location.hash}`);
  }, [tab, section, assistantOpen]);
  useEffect(() => {
    const restore = () => {
      const url = new URL(location.href);
      normalizeLegacyImportRoute(url);
      if (url.href !== location.href) history.replaceState(history.state, "", url);
      setFeaturesOpen(false);
      setQuickOpen(false);
      setRouteRevision((version) => version + 1);
      setMealDay(dayFromLocation());
      const query = new URLSearchParams(location.search),
        next = query.get("tab");
      setAssistantOpen(next === "assistant");
      const restored: Tab = next === "record" || next === "plan" || next === "library" ? next : "today";
      setTab(restored);
      if (restored !== "today") setSection(query.get("section") ?? defaultSection[restored]);
    };
    function follow(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor =
        event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (
        !anchor ||
        anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self") ||
        !anchor.getAttribute("href")?.startsWith("?")
      )
        return;
      const url = new URL(anchor.href);
      if (
        url.origin !== location.origin ||
        url.pathname !== location.pathname ||
        !url.searchParams.has("tab")
      )
        return;
      event.preventDefault();
      openRoute(url, anchor.hasAttribute("data-result"));
    }
    function openRoute(url: URL, fromSearch: boolean) {
      normalizeLegacyImportRoute(url);
      setFeaturesOpen(false);
      if (url.href === location.href) return;
      pushPage(url, fromSearch);
      restore();
      requestAnimationFrame(() => {
        const target = url.hash ? document.getElementById(url.hash.slice(1)) : null;
        if (target) target.scrollIntoView();
        else window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      });
    }
    function restoreHistory() {
      restore();
      if (history.state?.shadowSearch) setFeaturesOpen(true);
      const scroll = history.state?.shadowScroll;
      if (typeof scroll === "number")
        requestAnimationFrame(() => window.scrollTo({ top: scroll, left: 0, behavior: "instant" }));
    }
    window.addEventListener("popstate", restoreHistory);
    document.addEventListener("click", follow);
    return () => {
      window.removeEventListener("popstate", restoreHistory);
      document.removeEventListener("click", follow);
    };
  }, []);
  function navigate(next: Tab, nextSection?: string, period?: string, filters?: Record<string, string>) {
    const target = next === "today" ? undefined : (nextSection ?? defaultSection[next]);
    if (
      next !== tab ||
      (target && target !== section) ||
      period ||
      filters ||
      selectionFromLocation(location.search)
    ) {
      const query = new URLSearchParams(location.search);
      query.set("tab", next);
      if (target) query.set("section", target);
      else query.delete("section");
      for (const key of [
        "trip",
        "prices",
        "recall_on",
        "recall_view",
        "recall_domain",
        "project",
        "interval_event",
        "merchant",
        "dining_view",
        "dish_query",
        "domain",
        "kind",
        "id",
        "record_id",
        "focus",
        "period",
        "item",
        "batch",
        "money_tab",
        "money_currency",
        "money_on",
        "entry_type",
        "category",
        "q",
      ])
        query.delete(key);
      if (period) query.set("period", period);
      for (const [key, value] of Object.entries(filters ?? {})) query.set(key, value);
      const url = new URL(`?${query}`, location.href);
      if (url.href !== location.href) {
        pushPage(url, featuresOpen);
        setRouteRevision((version) => version + 1);
      }
    }
    setAssistantOpen(false);
    setTab(next);
    if (target) setSection(target);
  }
  function openCapture(
    kind?: RecordKind,
    day = tab === "record" && ["food", "health"].includes(section) ? mealDay : today(),
  ) {
    if (pending) {
      setQuickOpen(true);
      return;
    }
    setCaptureKind(kind ?? (!captureMessage && day === captureDay && capture ? captureKind : undefined));
    setCaptureDay(day);
    setCaptureMessage(undefined);
    setQuickOpen(true);
  }
  async function saveCapture(event: FormEvent) {
    event.preventDefault();
    if (pending || !captureKind) return;
    setPending(true);
    updateCapture({ fields });
    setCaptureMessage(undefined);
    try {
      const built = buildFormCommand("record", fields);
      await command(built.capability, built.input, `capture:${fields.kind}`);
      setCaptureDay(fields.occurredOn);
      setCaptureMessage(captureSuccess({ ...fields, metric: fields.healthMetric }));
      if (fields.kind === "meal" || fields.kind === "health") refreshDiary();
      if (fields.kind !== "health") setMoneyVersion((value) => value + 1);
      updateCapture();
      await refreshAfterWrite();
    } catch (caught) {
      updateCapture({ fields, error: caught instanceof Error ? caught.message : "保存失败" });
    } finally {
      setPending(false);
    }
  }
  useEffect(() => {
    if (tab !== "record" || section !== "health" || !capabilities.includes("health.trend")) return;
    const controller = new AbortController();
    setHealthWorkspace((current) => {
      const next = { ...current };
      delete next.trend;
      const errors = { ...next.errors };
      delete errors.trend;
      return { ...next, errors };
    });
    void loadHealthTrend(
      fetch,
      auth,
      healthMetric,
      { from: offsetDate(mealDay, 1 - healthWindow), to: mealDay },
      controller.signal,
    )
      .then((trend) => {
        if (controller.signal.aborted) return;
        setHealthWorkspace((current) => {
          const errors = { ...current?.errors };
          delete errors.trend;
          return { ...current, trend, errors };
        });
      })
      .catch((caught) => {
        if (!controller.signal.aborted)
          setHealthWorkspace((current) => ({
            ...current,
            errors: { ...current?.errors, trend: caught instanceof Error ? caught.message : "读取失败" },
          }));
      });
    return () => controller.abort();
  }, [tab, section, capabilities, healthMetric, mealDay, healthWindow, diaryVersion]);

  const sections = personalSections[`${tab}/${section}`];
  const visible = useMemo(() => new Set(capabilities), [capabilities]);
  const hasHealthWorkspace =
      visible.has("health.daily") || visible.has("health.trend") || visible.has("health.sources"),
    selection = selectionFromLocation(window.location.search),
    header = headerCopy(tab);
  function newEntry(tab: "plan" | "library") {
    const canBudget = visible.has("money.set_budget"),
      canHealthPlan = visible.has("health.set_plan");
    const key: EntryKey =
      tab === "library" ? "library" : !canBudget && planKind === "budget" ? "goal" : planKind;
    const draft = entries[key];
    const current = draft?.fields ?? {
      ...initialRecordFields(today(), zone()),
      planKind: key === "library" ? ("budget" as const) : key,
    };
    function update(value: EntryDraft) {
      setEntries((all) => ({ ...all, [key]: value }));
    }
    function edit(next: RecordFormFields) {
      if (tab === "plan" && next.planKind !== key) setPlanKind(next.planKind);
      else update({ fields: next });
    }
    async function save(event: FormEvent) {
      event.preventDefault();
      if (draft?.pending) return;
      update({ fields: current, pending: true });
      try {
        const built = buildFormCommand(tab, current);
        await command(built.capability, built.input, `entry:${tab}`);
        update({
          fields: { ...initialRecordFields(today(), zone()), planKind: current.planKind },
          saved: true,
        });
        await load();
      } catch (caught) {
        update({ fields: current, error: caught instanceof Error ? caught.message : "保存失败" });
      }
    }
    return (
      <>
        <EntryForm
          key={key}
          tab={tab}
          fields={current}
          setFields={edit}
          pending={!!draft?.pending}
          save={save}
          canBudget={canBudget}
          canHealthPlan={canHealthPlan}
        />
        {draft?.error && (
          <aside role="alert" className="error">
            {draft.error}
          </aside>
        )}
        {draft?.saved && (
          <p role="status" className="receipt">
            已保存
          </p>
        )}
      </>
    );
  }
  return (
    <main className="app-shell">
      <header className={`app-header header-${tab}`}>
        <div className="brand-lockup">
          <img src={appIcon} alt="" />
          <div>
            <span className="eyebrow">SHADOW LIFE</span>
            <h1>{header.title}</h1>
            <p>{header.subtitle}</p>
          </div>
        </div>
        <div className="header-actions">
          <button
            ref={searchButton}
            type="button"
            aria-keyshortcuts="Control+k Meta+k"
            title="查找功能和记录（⌘K / Ctrl+K）"
            onClick={() => setFeaturesOpen(true)}
          >
            查找功能
          </button>
          <span className="date-chip">{formatToday()}</span>
          {visible.has("agent.discover") && (
            <button type="button" className="agent-tools-entry" onClick={() => setToolsOpen(true)}>
              能力目录
            </button>
          )}
          <button
            type="button"
            className="icon-button assistant-button"
            aria-label="打开生活助手"
            onClick={() => setAssistantOpen(true)}
          >
            <AppIcon name="assistant" />
            <span className="activity-dot" />
          </button>
        </div>
        {readError?.includes("登录") && <a href="/auth/login">重新登录</a>}
      </header>
      <nav className="top-nav" aria-label="主要导航">
        <NavButton value="today" current={tab} set={navigate} icon="today" label="生活" />
        <NavButton value="record" current={tab} set={navigate} icon="record" label="记录" />
        <span className="nav-gap" aria-hidden="true" />
        <NavButton value="plan" current={tab} set={navigate} icon="plan" label="计划" />
        <NavButton value="library" current={tab} set={navigate} icon="library" label="资料" />
      </nav>
      {tab !== "today" && (
        <nav className="section-nav" aria-label={`${tab}二级导航`}>
          {workspaceSections[tab]
            .filter(
              ([value]) =>
                (value !== "dining" || visible.has("life.merchant_menu")) &&
                (value !== "wishes" || visible.has("money.spending_intents")),
            )
            .map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={section === value ? "active" : ""}
                onClick={() => navigate(tab, value)}
              >
                {label}
              </button>
            ))}
        </nav>
      )}
      {readError && <aside className="error">{readError}</aside>}
      <Suspense fallback={<p role="status">正在加载页面…</p>}>
        {tab === "today" ? (
          <TodayPage
            reminders={
              <>
                {visible.has("life.interval_events") && (
                  <IntervalReminders
                    key={identityKey}
                    headers={auth}
                    day={today()}
                    execute={command}
                    capabilities={visible}
                  />
                )}
                {visible.has("life.daily_attention") &&
                  (visible.has("money.use_cycles") ||
                    visible.has("money.service_cards") ||
                    visible.has("life.owned_items")) && (
                    <HouseholdAttention key={identityKey} headers={auth} date={today()} />
                  )}
                {visible.has("life.planning_agenda") && (
                  <UpcomingAgenda
                    key={identityKey + today()}
                    day={today()}
                    zone={zone()}
                    headers={auth}
                    capabilities={visible}
                  />
                )}
              </>
            }
            onRetry={() => void load("today")}
            training={
              visible.has("health.records") ? (
                <TrainingHomeCard
                  key={identityKey}
                  headers={auth}
                  date={today()}
                  onOpen={() => navigate("record", "training")}
                />
              ) : undefined
            }
            loadState={loadState}
            data={todayData}
            health={healthWorkspace}
            timeline={timeline}
            raw={data}
            onQuick={openCapture}
            onOpen={navigate}
            onAssistant={() => setAssistantOpen(true)}
            onTravel={(tripId) => navigate("plan", "travel", undefined, { trip: tripId })}
            canRecall={visible.has("life.day")}
            notifications={
              visible.has("notifications.list") ? (
                <NotificationPanel
                  key={identityKey}
                  headers={auth}
                  execute={command}
                  capabilities={visible}
                />
              ) : undefined
            }
          />
        ) : (
          <section className="workspace">
            {tab !== "record" && section === "quick" && newEntry(tab)}
            {tab === "library" && section === "browse" && visible.has("library.records") && (
              <LibraryPanel
                key={`${identityKey}:${capabilities.join(",")}:${routeRevision}`}
                identityKey={identityKey}
                headers={auth}
                capabilities={visible}
                execute={command}
                onChanged={load}
              />
            )}
            {tab === "record" && section === "timeline" && (
              <RecordBrowser
                timeline={timeline}
                nextCursor={timelineCursor}
                initialLoading={loadState === "loading"}
                initialError={timelineError}
                refreshVersion={timelineVersion}
                routeRevision={routeRevision}
                returnTo={{ href: "?tab=record&section=timeline", label: "返回记录" }}
                selection={selection}
                capabilities={visible}
                headers={auth}
                execute={command}
                onChanged={refreshAfterWrite}
              />
            )}
            {tab === "record" && section === "items" && visible.has("life.owned_items") && (
              <OwnedItemsPanel
                key={routeRevision}
                headers={auth}
                capabilities={visible}
                execute={command}
                onChanged={load}
              />
            )}
            {tab === "record" && section === "money" && visible.has("money.records") && (
              <MoneyWorkspace
                key={identityKey + routeRevision}
                cache={moneyCache}
                headers={auth}
                capabilities={visible}
                execute={command}
                onChanged={load}
                selection={selection}
                timeZone={zone()}
                refreshKey={moneyVersion}
                onCapture={(day) => openCapture("expense", day)}
              />
            )}
            {tab === "record" && section === "food" && visible.has("life.list_meals") && (
              <MealDiary
                key={identityKey}
                canReadDining={visible.has("life.merchant_menu")}
                day={mealDay}
                onDay={(day) => {
                  if (selection) {
                    pushPage(dailyHref("food", day));
                    setRouteRevision((version) => version + 1);
                    setMealDay(day);
                  } else chooseMealDay(day);
                }}
                headers={auth}
                timeZone={zone()}
                refreshKey={diaryVersion}
                canReadHealth={visible.has("health.daily")}
                {...(visible.has("life.record_meal")
                  ? { onCapture: (day: string) => openCapture("meal", day) }
                  : {})}
                templateCapture={
                  !selection &&
                  (visible.has("life.record_meal_from_template") ||
                    visible.has("life.save_meal_template")) && (
                    <MealTemplateCapture
                      key={mealDay + ":" + routeRevision}
                      day={mealDay}
                      timeZone={zone()}
                      headers={auth}
                      execute={command}
                      onRecorded={refreshDiary}
                      canRecord={visible.has("life.record_meal_from_template")}
                      canCreate={visible.has("life.save_meal_template")}
                    />
                  )
                }
                detail={
                  selection?.domain === "meals" ? (
                    <RecordBrowser
                      timeline={[]}
                      nextCursor={null}
                      selection={selection}
                      capabilities={visible}
                      headers={auth}
                      execute={command}
                      returnTo={{
                        href: `?${new URLSearchParams({ tab: "record", section: "food", day: mealDay })}`,
                        label: "返回当天餐次",
                      }}
                      onChanged={async () => {
                        setDiaryVersion((value) => value + 1);
                        await load();
                      }}
                    />
                  ) : null
                }
              />
            )}
            {!selection && tab === "record" && section === "food" && visible.has("life.food_catalog") && (
              <FoodCatalogPanel
                key={`food-catalog:${identityKey}`}
                canRecordFood={visible.has("life.record_meal")}
                headers={auth}
                date={mealDay}
                onMealRecorded={refreshDiary}
                timeZone={zone()}
                canSaveFood={visible.has("life.save_food")}
                canSaveRecipe={visible.has("life.save_recipe")}
                canRecordRecipe={visible.has("life.record_meal_from_recipe")}
                execute={command}
                onChanged={load}
              />
            )}
            {tab === "record" &&
              section === "health" &&
              hasHealthWorkspace &&
              (!selection ? (
                <HealthPanel
                  workspace={healthWorkspace}
                  metric={healthMetric}
                  onMetric={setHealthMetric}
                  day={mealDay}
                  span={healthWindow}
                  onSpan={setHealthWindow}
                  canTrend={visible.has("health.trend")}
                  daily={
                    visible.has("health.daily") && (
                      <HealthDayOverview
                        day={mealDay}
                        today={today()}
                        headers={auth}
                        onDay={chooseMealDay}
                        version={diaryVersion}
                        canOpenRecords={visible.has("health.get_record")}
                        canReadMeals={visible.has("life.list_meals")}
                      />
                    )
                  }
                  review={
                    visible.has("life.list_meals") &&
                    (visible.has("life.wellness_review") || visible.has("life.diet_review"))
                  }
                />
              ) : (
                selection.domain === "health" && (
                  <RecordBrowser
                    timeline={[]}
                    nextCursor={null}
                    selection={selection}
                    capabilities={visible}
                    headers={auth}
                    execute={command}
                    returnTo={{ href: dailyHref("health", mealDay), label: "返回当天健康" }}
                    onChanged={async () => {
                      setDiaryVersion((n) => n + 1);
                      await load();
                    }}
                  />
                )
              ))}
            {tab === "record" && section === "health" && !selection && visible.has("health.records") && (
              <button type="button" onClick={() => navigate("record", "training")}>
                训练计划 · 选动作与开始训练 →
              </button>
            )}
            {tab === "record" && section === "training" && (
              <TrainingWorkspace
                key={identityKey}
                identityKey={identityKey}
                headers={auth}
                capabilities={visible}
                execute={command}
                date={today()}
                timeZone={zone()}
                showEditor={!selection}
              />
            )}
            {tab === "plan" && section === "agent" && visible.has("agent.intentions") && (
              <PersonalAgentPanel
                key={identityKey}
                identityKey={identityKey}
                headers={auth}
                capabilities={visible}
                execute={command}
              />
            )}
            {tab === "plan" && section === "projects" && visible.has("life.projects") && (
              <LifeProjectPanel
                headers={auth}
                capabilities={visible}
                execute={command}
                identityKey={identityKey}
              />
            )}
            {tab === "plan" && section === "budget" && visible.has("money.planning") && (
              <MoneyPlanningPanel
                key={identityKey + routeRevision}
                headers={auth}
                capabilities={visible}
                execute={command}
              />
            )}
            {tab === "plan" && section === "meals" && visible.has("life.meal_planning") && (
              <MealPlanningPanel headers={auth} capabilities={visible} execute={command} />
            )}
            {tab === "plan" && section === "reviews" && visible.has("life.reviews") && (
              <LifeReviewPanel
                key={identityKey + capabilities.join(",")}
                headers={auth}
                capabilities={visible}
                execute={command}
              />
            )}
            {tab === "plan" && section === "travel" && visible.has("travel.workspace") && (
              <TravelPanel key={routeRevision} headers={auth} capabilities={visible} execute={command} />
            )}
          </section>
        )}
        {tab === "record" && section === "health" && !selection && visible.has("health.morning_window") && (
          <MorningCheckinPanel
            onChanged={refreshDiary}
            key={`morning:${identityKey}:${mealDay}`}
            headers={auth}
            execute={command}
            date={mealDay}
            canWrite={visible.has("health.save_morning_checkin")}
          />
        )}
        {!selection && sections && (
          <PersonalRecords
            key={identityKey + section + routeRevision}
            mealDay={mealDay}
            onMealRecorded={refreshDiary}
            headers={auth}
            execute={command}
            capabilities={visible}
            sections={sections}
          />
        )}
        {!selection &&
          tab === "record" &&
          (section === "health" || section === "food") &&
          (visible.has("life.diet_review") || visible.has("life.wellness_review")) && (
            <div id="wellness">
              <WellnessReviewPanel
                refresh={diaryVersion}
                key={identityKey + section + mealDay}
                headers={auth}
                date={mealDay}
                capabilities={visible}
                execute={command}
              />
            </div>
          )}
        {tab === "record" &&
          section === "dining" &&
          (visible.has("life.merchant_menu") ? (
            <DiningWorkspace
              key={identityKey + routeRevision}
              headers={auth}
              execute={command}
              capabilities={visible}
              day={mealDay}
              onDay={chooseMealDay}
              timeZone={zone()}
            />
          ) : (
            loadState !== "loading" && <p>当前账号无法读取门店菜单与菜品统计。</p>
          ))}
        {tab === "record" && section === "stats" && visible.has("life.consumption_stats") && (
          <ConsumptionStatsPanel headers={auth} />
        )}
        {tab === "plan" && section === "cards" && visible.has("money.service_cards") && (
          <ServiceCardsPanel headers={auth} capabilities={visible} execute={command} />
        )}
        {tab === "plan" && section === "wishes" && visible.has("money.spending_intents") && (
          <SpendingIntents key={identityKey} headers={auth} capabilities={visible} execute={command} />
        )}
        {tab === "plan" && section === "supplies" && visible.has("money.use_cycles") && (
          <UseCyclePanel headers={auth} capabilities={visible} execute={command} />
        )}
      </Suspense>
      <button type="button" className="quick-add" aria-label="快速新增" onClick={() => openCapture()}>
        <AppIcon name="add" />
      </button>
      <FeatureDirectory
        key={identityKey + capabilities.join(",")}
        identityKey={identityKey}
        open={featuresOpen}
        capabilities={visible}
        pendingSearch={pendingSearch}
        loading={loadState === "loading"}
        onRetry={() => void load()}
        headers={auth}
        onClose={() => setFeaturesOpen(false)}
        onOpen={(target) => {
          setFeaturesOpen(false);
          navigate(target.tab, target.section);
        }}
      />
      {quickOpen && (
        <CaptureSheet
          canSuggestCategories={visible.has("money.summarize")}
          kind={captureKind}
          setKind={setCaptureKind}
          drafts={captures[captureDay] ?? {}}
          fields={fields}
          setFields={(fields) => updateCapture({ fields })}
          onClear={() => updateCapture()}
          pending={pending}
          save={saveCapture}
          message={captureMessage}
          error={capture?.error}
          onClose={() => setQuickOpen(false)}
          onBack={() => {
            setCaptureKind(undefined);
            setCaptureMessage(undefined);
          }}
          onRecords={() => {
            setQuickOpen(false);
            if (captureKind === "meal" || captureKind === "health") {
              setMealDay(captureDay);
              navigate("record", captureKind === "meal" ? "food" : "health", undefined, { day: captureDay });
            } else navigate("record", "money", captureDay.slice(0, 7), { money_on: captureDay });
          }}
          onLibrary={() => {
            setQuickOpen(false);
            navigate("library", "browse");
          }}
        />
      )}
      {assistantOpen && (
        <div className="assistant-layer" role="dialog" aria-modal="true" aria-label="生活助手">
          <button
            type="button"
            className="layer-scrim"
            aria-label="关闭助手"
            onClick={() => setAssistantOpen(false)}
          />
          <section className="assistant-sheet">
            <div className="sheet-handle" />
            <div className="panel-heading">
              <div>
                <span className="eyebrow">SHADOW ASSISTANT</span>
                <h2>生活助手</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="关闭"
                onClick={() => setAssistantOpen(false)}
              >
                ×
              </button>
            </div>
            <Assistant
              key={`${identityKey}:${capabilities.join(",")}`}
              headers={auth}
              writeHeaders={writeHeaders}
              storage={persistentStorage}
              execute={command}
              hasSelection={Boolean(selection)}
              contextReference={() => {
                if (!selection) throw new Error("没有选择记录");
                return contextReference(selection);
              }}
              canAttach={visible.has("agent.create_context_pack")}
              identityKey={identityKey}
              scopeKey={capabilities.join(",")}
            />
          </section>
        </div>
      )}
      {toolsOpen && visible.has("agent.discover") && (
        <Suspense fallback={<p role="status">正在打开能力目录…</p>}>
          <AgentToolsPanel
            key={identityKey}
            headers={auth}
            execute={command}
            onClose={() => setToolsOpen(false)}
            onChanged={refreshAfterWrite}
          />
        </Suspense>
      )}
    </main>
  );
}
function EntryForm({
  tab,
  fields,
  setFields,
  pending,
  save,
  canBudget,
  canHealthPlan,
  categorySuggestions = [],
}: {
  tab: "record" | "plan" | "library";
  fields: RecordFormFields;
  setFields: (fields: RecordFormFields) => void;
  pending: boolean;
  save: (event: FormEvent) => Promise<void>;
  canBudget: boolean;
  canHealthPlan: boolean;
  categorySuggestions?: string[];
}) {
  const isMeal = tab === "record" && fields.kind === "meal",
    isHealth = tab === "record" && fields.kind === "health",
    isMoney = tab === "record" && (fields.kind === "expense" || fields.kind === "income");
  if (tab === "plan") {
    if (!canBudget && !canHealthPlan)
      return (
        <section className="empty-state">
          <h2>计划</h2>
          <p>当前账号没有可写的预算或健康计划权限。</p>
        </section>
      );
    const isBudget = fields.planKind === "budget",
      isGoal = fields.planKind === "goal";
    return (
      <form inert={pending} onSubmit={save}>
        <label>
          计划类型
          <select
            value={fields.planKind}
            onChange={(event) => setFields({ ...fields, planKind: event.target.value as PlanKind })}
          >
            {canBudget && <option value="budget">月度预算</option>}
            {canHealthPlan && (
              <>
                <option value="goal">健康目标</option>
                <option value="habit">生活习惯</option>
                <option value="workout">训练计划</option>
              </>
            )}
          </select>
        </label>
        {isBudget ? (
          <>
            <label>
              预算月份
              <input
                type="month"
                required
                value={fields.occurredOn.slice(0, 7)}
                onChange={(event) => setFields({ ...fields, occurredOn: `${event.target.value}-01` })}
              />
            </label>
            <label>
              分类
              <input
                required
                value={fields.category}
                onChange={(event) => setFields({ ...fields, category: event.target.value })}
              />
            </label>
            <label>
              金额
              <input
                inputMode="decimal"
                required
                value={fields.amount}
                onChange={(event) => setFields({ ...fields, amount: event.target.value })}
                placeholder="2000.00"
              />
            </label>
          </>
        ) : (
          <>
            <label>
              计划名称
              <input
                required
                value={fields.title}
                onChange={(event) => setFields({ ...fields, title: event.target.value })}
              />
            </label>
            {isGoal ? (
              <>
                <GoalMetricSelect fields={fields} setFields={setFields} />
                <label>
                  目标值
                  <input
                    inputMode="decimal"
                    required
                    value={fields.amount}
                    onChange={(event) => setFields({ ...fields, amount: event.target.value })}
                  />
                </label>
                <label>
                  单位
                  <input
                    required
                    value={fields.unit}
                    onChange={(event) => setFields({ ...fields, unit: event.target.value })}
                  />
                </label>
                <label>
                  目标日期（可选）
                  <input
                    type="date"
                    value={fields.goalDueOn ?? ""}
                    onChange={(event) => setFields({ ...fields, goalDueOn: event.target.value })}
                  />
                </label>
              </>
            ) : (
              <>
                <label>
                  每周执行日
                  <input
                    required
                    value={fields.scheduleDays}
                    onChange={(event) => setFields({ ...fields, scheduleDays: event.target.value })}
                    placeholder="1,3,5"
                  />
                  <small>1 表示周一，7 表示周日；可用逗号或空格分隔。</small>
                </label>
                {fields.planKind === "workout" && (
                  <label>
                    训练说明（可选）
                    <textarea
                      value={fields.note}
                      onChange={(event) => setFields({ ...fields, note: event.target.value })}
                    />
                  </label>
                )}
              </>
            )}
          </>
        )}
        <button disabled={pending}>{pending ? "保存中…" : "直接保存"}</button>
      </form>
    );
  }
  return (
    <form inert={pending} onSubmit={save}>
      {tab === "record" && (
        <>
          <label>
            实际发生日
            <input
              type="date"
              required
              value={fields.occurredOn}
              onChange={(event) =>
                setFields({
                  ...fields,
                  occurredOn: event.target.value,
                  ...(isMeal && !fields.paymentDateEdited ? { paymentOn: event.target.value } : {}),
                })
              }
            />
          </label>
          <details>
            <summary>更多选项</summary>
            <label>
              事实时区
              <input
                required
                value={fields.timeZone}
                onChange={(event) => setFields({ ...fields, timeZone: event.target.value })}
              />
            </label>
          </details>
        </>
      )}
      {isMeal && (
        <label>
          餐次
          <select
            value={fields.mealType}
            onChange={(event) => setFields({ ...fields, mealType: event.target.value as MealType })}
          >
            <option value="breakfast">早餐</option>
            <option value="lunch">午餐</option>
            <option value="dinner">晚餐</option>
            <option value="snack">加餐</option>
            <option value="other">其他</option>
          </select>
        </label>
      )}
      {isHealth && <HealthMetricSelect fields={fields} setFields={setFields} />}
      <label>
        {tab === "library"
          ? "标题"
          : isMeal
            ? "吃了什么"
            : isHealth
              ? "测量标签（可选）"
              : "商家或对象（可选）"}
        <input
          required={tab === "library" || isMeal}
          value={fields.title}
          onChange={(event) => setFields({ ...fields, title: event.target.value })}
        />
      </label>
      {isMeal && (
        <div className="nutrient-grid">
          <label>
            热量 kcal（可选）
            <input
              inputMode="decimal"
              value={fields.mealKcal}
              onChange={(event) => setFields({ ...fields, mealKcal: event.target.value })}
            />
          </label>
          <label>
            蛋白质 g（可选）
            <input
              inputMode="decimal"
              value={fields.mealProteinG}
              onChange={(event) => setFields({ ...fields, mealProteinG: event.target.value })}
            />
          </label>
          <label>
            脂肪 g（可选）
            <input
              inputMode="decimal"
              value={fields.mealFatG}
              onChange={(event) => setFields({ ...fields, mealFatG: event.target.value })}
            />
          </label>
          <label>
            碳水 g（可选）
            <input
              inputMode="decimal"
              value={fields.mealCarbG}
              onChange={(event) => setFields({ ...fields, mealCarbG: event.target.value })}
            />
          </label>
        </div>
      )}
      {tab !== "library" && (
        <label>
          {isMeal ? "付款金额（可选）" : isHealth ? "测量值" : "金额"}
          <input
            inputMode="decimal"
            required={!isMeal}
            value={fields.amount}
            onChange={(event) => setFields({ ...fields, amount: event.target.value })}
            placeholder="35.00"
          />
        </label>
      )}
      {isMeal && fields.amount.trim() && (
        <label>
          支付日
          <input
            type="date"
            required
            value={fields.paymentOn}
            onChange={(event) =>
              setFields({ ...fields, paymentOn: event.target.value, paymentDateEdited: true })
            }
          />
        </label>
      )}
      {isHealth ? (
        <label>
          单位
          <input
            required
            value={fields.unit}
            onChange={(event) => setFields({ ...fields, unit: event.target.value })}
          />
        </label>
      ) : (
        !isMeal && (
          <>
            <label>
              {tab === "library" ? "标签" : "分类"}
              <input
                value={fields.category}
                list={categorySuggestions.length ? "capture-category-suggestions" : undefined}
                onChange={(event) => setFields({ ...fields, category: event.target.value })}
              />
            </label>
            {categorySuggestions.length > 0 && (
              <datalist id="capture-category-suggestions">
                {categorySuggestions.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
            )}
          </>
        )
      )}
      {(isMoney || (isMeal && Boolean(fields.amount.trim()))) && (
        <PaymentMethodSelect
          value={fields.paymentMethod}
          onChange={(paymentMethod) => setFields({ ...fields, paymentMethod })}
        />
      )}
      <label>
        说明
        <textarea
          required={tab === "library"}
          value={fields.note}
          onChange={(event) => setFields({ ...fields, note: event.target.value })}
        />
      </label>
      <button disabled={pending}>{pending ? "保存中…" : "保存记录"}</button>
    </form>
  );
}
function GoalMetricSelect({
  fields,
  setFields,
}: {
  fields: RecordFormFields;
  setFields: (fields: RecordFormFields) => void;
}) {
  const labels = { ...healthMetricLabels, weight_change_per_week: "每周体重变化", energy_kcal: "每日热量" };
  return (
    <label>
      目标指标
      <select
        value={fields.goalMetric ?? fields.healthMetric}
        onChange={(event) => {
          const goalMetric = event.target.value as HealthGoalMetric;
          setFields({ ...fields, goalMetric, unit: goalMetricUnits[goalMetric] });
        }}
      >
        {Object.entries(labels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
function HealthMetricSelect({
  fields,
  setFields,
}: {
  fields: RecordFormFields;
  setFields: (fields: RecordFormFields) => void;
}) {
  return (
    <label>
      健康指标
      <select
        value={fields.healthMetric}
        onChange={(event) => {
          const healthMetric = event.target.value as HealthMetric;
          setFields({ ...fields, healthMetric, unit: healthMetricUnits[healthMetric] });
        }}
      >
        {Object.entries(healthMetricLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
type AppIconName =
  | "today"
  | "record"
  | "plan"
  | "library"
  | "assistant"
  | "add"
  | "money"
  | "meal"
  | "health"
  | "income"
  | "travel"
  | "items"
  | "weight"
  | "sleep"
  | "workout"
  | "sync"
  | "chevron"
  | "check";
function AppIcon({ name }: { name: AppIconName }) {
  const paths: Record<AppIconName, ReactNode> = {
    today: (
      <>
        <path d="M3 11.5 12 4l9 7.5" />
        <path d="M5.5 10v10h13V10M9 20v-6h6v6" />
      </>
    ),
    record: (
      <>
        <path d="M6 4h12M6 10h12M6 16h8" />
        <circle cx="4" cy="4" r=".7" />
        <circle cx="4" cy="10" r=".7" />
        <circle cx="4" cy="16" r=".7" />
      </>
    ),
    plan: (
      <>
        <path d="M7 4h10a2 2 0 0 1 2 2v14H5V6a2 2 0 0 1 2-2Z" />
        <path d="M9 2v4M15 2v4M8 10l2 2 5-5M8 16h8" />
      </>
    ),
    library: (
      <>
        <path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V4Z" />
        <path d="M7 4v16M10 8h6M10 12h5" />
      </>
    ),
    assistant: (
      <>
        <path d="m12 3 1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 3Z" />
        <path d="m18.5 15 .7 2.3 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7.7-2.3Z" />
      </>
    ),
    add: <path d="M12 5v14M5 12h14" />,
    money: (
      <>
        <path d="M12 3v18M16.5 7.5c0-1.7-1.8-3-4.5-3s-4.5 1.2-4.5 3 1.8 2.7 4.5 3 4.5 1.3 4.5 3.2-1.8 3-4.5 3-4.5-1.3-4.5-3" />
      </>
    ),
    meal: (
      <>
        <path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10M16 3v18M16 3c3 2 4 6 0 9" />
      </>
    ),
    health: (
      <>
        <path d="M20 9c0 5-8 10-8 10S4 14 4 9a4 4 0 0 1 7-2.7A4 4 0 0 1 20 9Z" />
        <path d="M8 11h2l1-2 2 5 1-3h2" />
      </>
    ),
    income: (
      <>
        <path d="M5 17 17 5M9 5h8v8" />
      </>
    ),
    travel: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M15.5 8.5 13.2 13l-4.7 2.5 2.3-4.6 4.7-2.4Z" />
      </>
    ),
    items: (
      <>
        <path d="M5 8.5 12 4l7 4.5v8L12 21l-7-4.5Z" />
        <path d="m5 8.5 7 4.5 7-4.5M12 13v8" />
      </>
    ),
    weight: (
      <>
        <path d="M5 8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v11H5Z" />
        <path d="M9 9a3 3 0 0 1 6 0M12 9l2-1" />
      </>
    ),
    sleep: <path d="M18.5 16.5A7 7 0 0 1 7.5 7a7 7 0 1 0 11 9.5Z" />,
    workout: (
      <>
        <path d="M7 8v8M4 10v4M17 8v8M20 10v4M7 12h10" />
      </>
    ),
    sync: (
      <>
        <path d="M20 7h-5V2" />
        <path d="M4 17h5v5M19 12a7 7 0 0 0-12-5l-2 2M5 12a7 7 0 0 0 12 5l2-2" />
      </>
    ),
    chevron: <path d="m9 5 7 7-7 7" />,
    check: <path d="m5 12 4 4L19 6" />,
  };
  return (
    <svg
      className="app-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
function NavButton({
  value,
  current,
  set,
  icon,
  label,
}: {
  value: Tab;
  current: Tab;
  set: (value: Tab) => void;
  icon: AppIconName;
  label: string;
}) {
  return (
    <button
      type="button"
      className={current === value ? "active" : ""}
      aria-current={current === value ? "page" : undefined}
      onClick={() => set(value)}
    >
      <span className="nav-icon" aria-hidden="true">
        <AppIcon name={icon} />
      </span>
      {label}
    </button>
  );
}
function HealthPanel({
  workspace,
  metric,
  onMetric,
  day,
  span,
  onSpan,
  canTrend,
  daily,
  review,
}: {
  workspace: HealthWorkspace | undefined;
  metric: HealthMetric;
  onMetric: (metric: HealthMetric) => void;
  day: string;
  span: 7 | 30 | 90;
  onSpan: (span: 7 | 30 | 90) => void;
  canTrend: boolean;
  daily: ReactNode;
  review: boolean;
}) {
  const trend = workspace?.trend,
    healthConnect = workspace?.sources?.find((source) => source.source_type === "health_connect"),
    samsung = workspace?.sources?.find((source) => source.source_type === "samsung"),
    scale = workspace?.sources?.find((source) => source.source_type === "scale"),
    canSync = typeof window.ShadowLifeHost?.syncHealth === "function";
  return (
    <section className="health-panel">
      <div className="panel-heading">
        <h2>健康概览</h2>
        <small>{day}</small>
      </div>
      <div className="health-grid">
        {daily}
        {canTrend && (
          <div className="health-trend-layout">
            <aside className="health-card">
              <label>
                趋势指标
                <select
                  value={metric}
                  onChange={(event) => void onMetric(event.target.value as HealthMetric)}
                >
                  {Object.entries(healthMetricLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset>
                <legend>趋势范围</legend>
                <div className="panel-actions">
                  {([7, 30, 90] as const).map((value) => (
                    <button
                      type="button"
                      className="secondary"
                      aria-pressed={span === value}
                      key={value}
                      onClick={() => onSpan(value)}
                    >
                      {value} 天
                    </button>
                  ))}
                </div>
              </fieldset>
              {review && (
                <a href={dailyHref("food", day, { days: String(span) }) + "#wellness"}>查看同期饮食复盘</a>
              )}
            </aside>
            <section className="health-card trend-card">
              <h3>{healthMetricLabels[metric]}趋势</h3>
              {workspace?.errors.trend ? (
                <p role="alert">{workspace.errors.trend}</p>
              ) : trend ? (
                <TrendTable trend={trend} day={day} />
              ) : (
                <p role="status">正在读取趋势…</p>
              )}
            </section>
          </div>
        )}
        <section className="health-card sources-card">
          <div className="panel-heading compact">
            <div className="heading-with-icon">
              <span className="panel-icon sync">
                <AppIcon name="sync" />
              </span>
              <div>
                <h3>设备与来源</h3>
                <p>已接收的设备数据</p>
              </div>
            </div>
            {canSync && (
              <button
                type="button"
                className="icon-label-button"
                onClick={() => window.ShadowLifeHost?.syncHealth?.()}
              >
                <AppIcon name="sync" />
                同步数据
              </button>
            )}
          </div>
          <div className="device-source-grid">
            <SourceOverview
              icon="health"
              title="Samsung Health"
              state={samsung?.permission_state ?? healthConnect?.permission_state}
              note={
                samsung ? "直连来源已接收" : healthConnect ? "经 Health Connect 接收" : "尚无三星健康来源"
              }
            />
            <SourceOverview
              icon="weight"
              title="体重秤"
              state={scale?.permission_state ?? healthConnect?.permission_state}
              note={
                scale ? "体重秤直连来源已接收" : healthConnect ? "经 Health Connect 接收" : "尚无体重秤来源"
              }
            />
          </div>
          {!canSync && (
            <p className="source-guidance">
              设备授权和立即同步请在 Android 客户端完成；网页展示已经安全接收的数据。
            </p>
          )}
          {workspace?.errors.sources ? (
            <p className="inline-error">{workspace.errors.sources}</p>
          ) : !workspace?.sources?.length ? (
            <p>还没有已连接的数据来源。</p>
          ) : (
            <ul className="source-list">
              {workspace.sources.map((source) => (
                <li key={`${source.source_type}:${source.instance_key}`}>
                  <div>
                    <b>{sourceLabel(source.source_type)}</b>
                    <span className={`status ${source.permission_state}`}>
                      {permissionLabel(source.permission_state)}
                    </span>
                  </div>
                  <small>
                    {source.instance_key} · 同步代次 {source.sync_epoch}
                  </small>
                  {source.cursors.length ? (
                    <ul>
                      {source.cursors.map((cursor) => (
                        <li key={`${cursor.device_id}:${cursor.record_type}`}>
                          {recordTypeLabel(cursor.record_type)} · {cursor.state} ·{" "}
                          {formatDateTime(cursor.updated_at)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <small>暂无同步进度</small>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}
function TrendTable({ trend, day }: { trend: HealthTrend; day: string }) {
  if (!trend.points.length) return <p>这个指标还没有有效测量。</p>;
  const latest = trend.points.at(-1)!;
  return (
    <>
      <div className="trend-hero">
        <div>
          <small>最近测量</small>
          <strong>
            {formatHealthReading(latest.value, trend.metric_key)}
            <span>{latest.unit}</span>
          </strong>
        </div>
        <Sparkline values={trend.points.map((point) => Number(point.value))} />
      </div>
      <div className="trend-summary">
        <b>{trend.coverage.points} 个有效点</b>
        <span>
          {trend.coverage.from} 至 {trend.coverage.to}
          {trend.coverage.truncated ? " · 仅显示最近 90 个" : ""}
        </span>
      </div>
      <ol className="trend-list">
        {trend.points
          .slice(-8)
          .reverse()
          .map((point) => (
            <li key={point.id}>
              <time>{point.occurred_on}</time>
              <a
                href={dailyHref("health", day, {
                  domain: "health",
                  kind: "health_measurement",
                  id: point.id,
                })}
              >
                {formatHealthReading(point.value, trend.metric_key)} {point.unit}
              </a>
              <small>{sourceLabel(point.source_kind)}</small>
            </li>
          ))}
      </ol>
    </>
  );
}
function SourceOverview({
  icon,
  title,
  state,
  note,
}: {
  icon: AppIconName;
  title: string;
  state: string | undefined;
  note: string;
}) {
  return (
    <article>
      <span className={`panel-icon ${icon}`}>
        <AppIcon name={icon} />
      </span>
      <div>
        <b>{title}</b>
        <span className={`status ${state ?? "unknown"}`}>{state ? permissionLabel(state) : "待连接"}</span>
        <small>{note}</small>
      </div>
    </article>
  );
}
function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function scalar(value: unknown): string | number {
  return typeof value === "string" || typeof value === "number" ? value : "—";
}
function sourceLabel(value: string): string {
  if (value.includes("com.sec.android.app.shealth")) return "Samsung Health（经 Health Connect）";
  if (value.startsWith("health_connect:")) return `Health Connect · ${value.slice("health_connect:".length)}`;
  return (
    (
      {
        manual: "手动记录",
        health_connect: "Health Connect",
        samsung: "Samsung Health",
        scale: "体重秤",
        normalized: "已归一化",
        file_import: "文件导入",
        legacy_health: "旧健康数据",
      } as Record<string, string>
    )[value] ?? value
  );
}
function recordTypeLabel(value: string): string {
  return (
    (
      {
        body: "体重与身体指标",
        steps_interval: "步数",
        sleep: "睡眠",
        workout: "训练",
        daily_activity: "每日活动",
      } as Record<string, string>
    )[value] ?? value
  );
}
function permissionLabel(value: string): string {
  return (
    (
      { granted: "已授权", revoked: "已撤销", expired: "已过期", rescan_required: "需要重扫" } as Record<
        string,
        string
      >
    )[value] ?? value
  );
}
function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" }).format(date);
}
function headerCopy(tab: Tab): { title: string; subtitle: string } {
  if (tab === "today") return { title: "生活", subtitle: "看看最近的状态，记录此刻，安排下一步。" };
  return (
    {
      record: { title: "记录", subtitle: "按时间看见每一件真实发生的事。" },
      plan: { title: "计划", subtitle: "把想法变成下一步可执行的行动。" },
      library: { title: "资料", subtitle: "收藏原件、阅读进度与生活灵感。" },
    } as const
  )[tab];
}
function formatToday(): string {
  return new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(
    new Date(),
  );
}
function captureSuccess(value: {
  kind: RecordKind;
  title: string;
  amount: string;
  mealType: MealType;
  metric: HealthMetric;
}): string {
  const title = value.title.trim();
  if (value.kind === "health")
    return `${healthMetricLabels[value.metric]}${value.amount.trim() ? ` ${value.amount.trim()}` : ""} 已保存`;
  if (value.kind === "meal") return `${title || "这餐"}已保存`;
  return `${title || (value.kind === "income" ? "收入" : "支出")}${value.amount.trim() ? ` · ${value.amount.trim()}` : ""} 已保存`;
}
function TodayPage({
  canRecall,
  reminders,
  onRetry,
  loadState,
  data,
  health,
  timeline,
  raw,
  onQuick,
  onOpen,
  onAssistant,
  onTravel,
  notifications,
  training,
}: {
  canRecall: boolean;
  reminders: ReactNode;
  training: ReactNode;
  loadState: LoadState;
  data: TodayOverview | undefined;
  health: HealthWorkspace | undefined;
  timeline: TimelineItem[];
  raw: Partial<Record<DashboardDomain, unknown[]>>;
  onQuick: (kind?: RecordKind) => void;
  onRetry: () => void;
  onOpen: (tab: Tab, section?: string, period?: string, filters?: Record<string, string>) => void;
  onAssistant: () => void;
  onTravel: (tripId: string) => void;
  notifications: ReactNode;
}) {
  const due = data?.domains.money?.due_items ?? [],
    issues = data?.domains.health?.sync_issues ?? [],
    trips = data?.domains.travel?.current_trips ?? [];
  const dueCount = data?.domains.money?.due_count ?? due.length;
  const openDue = (item: (typeof due)[number]) =>
    onOpen("plan", "budget", item.due_on.slice(0, 7), { focus: item.id });
  const actions = [
    ...due.slice(0, 2).map((item) => ({
      id: `due:${item.id}`,
      title: item.title,
      meta: `${item.effective_due_on ?? item.due_on} 到期`,
      run: () => openDue(item),
    })),
    ...trips.slice(0, 1).map((item) => ({
      id: `trip:${item.id}`,
      title: item.title,
      meta: `${item.starts_on} 至 ${item.ends_on}`,
      run: () => onTravel(item.id),
    })),
    ...issues.slice(0, 1).map((item) => ({
      id: `sync:${item.id}`,
      title: `${sourceLabel(item.source_type)}需要处理`,
      meta: permissionLabel(item.permission_state),
      run: () => onOpen("record", "health"),
    })),
  ].slice(0, 3);
  const latestHealth = health?.trend?.points.at(-1),
    money = moneySummary(data),
    unavailable = loadState !== "ready" || !data,
    trip = trips[0];
  return (
    <section className="today-page">
      {training}
      <section className="workspace-shortcuts">
        <div className="section-heading compact">
          <div>
            <span className="eyebrow">LIFE SPACES</span>
            <h2>生活空间</h2>
          </div>
          <small>从概览进入，再按需记录</small>
        </div>
        <div className="shortcut-grid">
          <WorkspaceShortcut
            tone="health"
            icon="health"
            label="健康"
            note="状态与趋势"
            onClick={() => onOpen("record", "health")}
          />
          <WorkspaceShortcut
            tone="money"
            icon="money"
            label="消费与账单"
            note="明细、关联与导入"
            onClick={() => onOpen("record", "money")}
          />
          <WorkspaceShortcut
            tone="travel"
            icon="travel"
            label="旅行"
            note="行程与清单"
            onClick={() => onOpen("plan", "travel")}
          />
          <WorkspaceShortcut
            tone="plan"
            icon="plan"
            label="计划"
            note="目标与行动"
            onClick={() => onOpen("plan", "projects")}
          />
          <WorkspaceShortcut
            tone="library"
            icon="library"
            label="资料"
            note="收藏与阅读"
            onClick={() => onOpen("library", "browse")}
          />
          <WorkspaceShortcut
            tone="assistant"
            icon="assistant"
            label="助手"
            note="查找与整理"
            onClick={onAssistant}
          />
        </div>
      </section>
      <section className="summary-grid key-summaries">
        <SummaryCard
          tone="health"
          icon="health"
          label="健康 · 最近测量"
          value={latestHealth ? formatHealthReading(latestHealth.value, health?.trend?.metric_key) : "—"}
          suffix={latestHealth?.unit ?? ""}
          note={
            latestHealth
              ? `${healthMetricLabels[health?.trend?.metric_key as HealthMetric] ?? health?.trend?.metric_key ?? "健康"} · ${latestHealth.occurred_on}`
              : health?.errors.trend
                ? "趋势暂不可用"
                : "还没有有效测量"
          }
          onClick={() => onOpen("record", "health")}
        >
          <Sparkline values={health?.trend?.points.map((point) => Number(point.value)) ?? []} />
        </SummaryCard>
        <SummaryCard
          tone="money"
          icon="money"
          label="今日净支出"
          value={money.value}
          suffix={money.currency}
          note={money.note}
          onClick={() =>
            onOpen(
              "record",
              "money",
              data?.date.slice(0, 7),
              data
                ? { money_on: data.date, ...(money.currency ? { money_currency: money.currency } : {}) }
                : {},
            )
          }
        >
          <div className="summary-facts">
            <span>
              <b>{metric(data, "money", "entries")}</b> 笔记录
            </span>
            <span>
              <b>{data?.domains.money ? dueCount : "—"}</b> 项待处理
            </span>
          </div>
        </SummaryCard>
      </section>
      <section className="today-support-grid">
        <section className="today-lead">
          <div className="section-heading compact">
            <div className="heading-with-icon">
              <span className="panel-icon plan">
                <AppIcon name="plan" />
              </span>
              <div>
                <span className="eyebrow">NEXT</span>
                <h2>接下来要做</h2>
              </div>
            </div>
            <small>{data?.as_of ? `更新于 ${formatDateTime(data.as_of)}` : formatToday()}</small>
          </div>
          {unavailable && loadState === "loading" ? (
            <p className="empty-copy">正在汇总今天的生活事实…</p>
          ) : !data || loadState === "error" ? (
            <div role="alert" className="clear-state">
              <b>暂时无法核对今天的事项</b>
              <button type="button" className="secondary" onClick={onRetry}>
                重新读取
              </button>
            </div>
          ) : actions.length ? (
            <ol className="next-actions">
              {actions.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={item.run}>
                    <span className="task-state">
                      <AppIcon name="check" />
                    </span>
                    <b>{item.title}</b>
                    <small>{item.meta}</small>
                    <i>
                      <AppIcon name="chevron" />
                    </i>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <div className="clear-state">
              <span className="clear-mark">
                <AppIcon name="check" />
              </span>
              <div>
                <b>暂无到期账单、行程或同步问题</b>
                <p>
                  {unavailable
                    ? "部分数据暂不可用；未知状态不会被当成零。"
                    : "留一点余量，或者记下此刻发生的事。"}
                </p>
              </div>
              <button type="button" className="soft-button" onClick={() => onQuick()}>
                记录此刻
              </button>
            </div>
          )}
          {reminders}
          {data && dueCount > 2 && (
            <OutstandingBills key={data.as_of} data={data} total={dueCount} open={openDue} />
          )}
        </section>
        <section className="travel-glance">
          <div className="section-heading compact">
            <div className="heading-with-icon">
              <span className="panel-icon travel">
                <AppIcon name="travel" />
              </span>
              <div>
                <span className="eyebrow">TRAVEL</span>
                <h2>旅行</h2>
              </div>
            </div>
            <button
              type="button"
              className="text-button"
              onClick={() => (trip ? onTravel(trip.id) : onOpen("plan", "travel"))}
            >
              {trip ? "查看行程" : "规划旅行"}
              <AppIcon name="chevron" />
            </button>
          </div>
          {trip ? (
            <button type="button" className="trip-glance-card" onClick={() => onTravel(trip.id)}>
              <span>进行中的旅程</span>
              <strong>{trip.title}</strong>
              <small>
                {trip.starts_on} — {trip.ends_on}
              </small>
              <span className="trip-route">
                <i />
                <i />
                <i />
              </span>
            </button>
          ) : (
            <div className="empty-trip">
              <AppIcon name="travel" />
              <div>
                <b>还没有进行中的旅程</b>
                <p>创建行程后，日期和下一站会出现在这里。</p>
              </div>
            </div>
          )}
        </section>
      </section>
      <section className="activity-card">
        <div className="section-heading compact">
          <div>
            <span className="eyebrow">RECENT</span>
            <h2>最近动态</h2>
          </div>
          <div className="panel-actions">
            {canRecall && (
              <button
                type="button"
                className="text-button"
                onClick={() => onOpen("record", "timeline", undefined, { recall_on: today() })}
              >
                记录月历
              </button>
            )}
            <button type="button" className="text-button" onClick={() => onOpen("record", "timeline")}>
              查看全部 →
            </button>
          </div>
        </div>
        <FactList data={raw} timeline={timeline.slice(0, 6)} />
      </section>
      {notifications}
    </section>
  );
}
type DueItem = NonNullable<NonNullable<TodayOverview["domains"]["money"]>["due_items"]>[number];
function OutstandingBills({
  data,
  total,
  open,
}: {
  data: TodayOverview;
  total: number;
  open: (row: DueItem) => void;
}) {
  const [items, setItems] = useState(data.domains.money?.due_items ?? []);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function more() {
    setBusy(true);
    setError("");
    try {
      const query = new URLSearchParams({
        date: data.date,
        time_zone: zone(),
        domains: "money",
        due_offset: String(items.length),
      });
      const response = await fetch("/api/today?" + query, { headers: auth });
      if (!response.ok) throw Error();
      const overview = lifeTodayResultSchema.parse(await response.json());
      if (overview.date !== data.date) throw Error();
      const page = overview.domains.money;
      const next = page?.due_items;
      if (
        !next?.length ||
        page?.due_count !== total ||
        items.length + next.length > total ||
        new Set(next.map((row) => row.id)).size !== next.length ||
        next.some((row) => items.some((old) => old.id === row.id))
      )
        throw Error();
      setItems([...items, ...next]);
    } catch {
      setError("到期列表读取失败或已有变化，请刷新首页。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="detail-meta">
      <summary>全部到期账单 · {total} 项</summary>
      <ul className="action-list">
        {items.map((row) => (
          <li key={row.id}>
            <button className="text-button" onClick={() => open(row)}>
              {row.effective_due_on ?? row.due_on} · {row.title}{" "}
              {row.amount && formatMoneyAmount(row.amount, row.currency)}
            </button>
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
      {items.length < total && (
        <button disabled={busy} onClick={() => void more()}>
          加载更多到期账单
        </button>
      )}
    </details>
  );
}
function WorkspaceShortcut({
  tone,
  icon,
  label,
  note,
  onClick,
}: {
  tone: string;
  icon: AppIconName;
  label: string;
  note: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`workspace-shortcut ${tone}`} onClick={onClick}>
      <span className={`quick-icon ${tone}`}>
        <AppIcon name={icon} />
      </span>
      <b>{label}</b>
      <small>{note}</small>
      <i>
        <AppIcon name="chevron" />
      </i>
    </button>
  );
}
function SummaryCard({
  tone,
  icon,
  label,
  value,
  suffix,
  note,
  onClick,
  children,
}: {
  tone: string;
  icon: AppIconName;
  label: string;
  value: number | string;
  suffix: string;
  note: string;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <button type="button" className={`summary-card ${tone}`} onClick={onClick}>
      <div className="summary-title">
        <span className="summary-icon">
          <AppIcon name={icon} />
        </span>
        <span>{label}</span>
        <i>
          <AppIcon name="chevron" />
        </i>
      </div>
      <div className="summary-card-content">
        <div>
          <strong>
            {value}
            <small>{suffix}</small>
          </strong>
          <p>{note}</p>
        </div>
        {children}
      </div>
    </button>
  );
}
function Sparkline({ values }: { values: number[] }) {
  const points = values.filter(Number.isFinite).slice(-14);
  if (points.length < 2) return null;
  const min = Math.min(...points),
    max = Math.max(...points),
    range = max - min || 1,
    path = points
      .map(
        (value, index) =>
          `${index ? "L" : "M"} ${(index / (points.length - 1)) * 100} ${32 - ((value - min) / range) * 27}`,
      )
      .join(" ");
  return (
    <svg className="sparkline" viewBox="0 0 100 36" preserveAspectRatio="none" aria-label="最近趋势">
      <path className="spark-area" d={`${path} L 100 36 L 0 36 Z`} />
      <path className="spark-line" d={path} />
      <circle cx="100" cy={32 - ((points.at(-1)! - min) / range) * 27} r="2.2" />
    </svg>
  );
}
function moneySummary(data: TodayOverview | undefined): {
  value: string | number;
  currency: string;
  note: string;
} {
  const totals = data?.domains.money?.totals;
  if (!Array.isArray(totals)) return { value: "—", currency: "", note: "账目暂不可用" };
  if (!totals.length) return { value: "0", currency: "", note: "今天没有账目" };
  const row = asObject(totals[0]),
    currency = String(row.currency ?? "");
  return {
    value: formatMoneyAmount(scalar(row.net_spending ?? row.gross_expense), currency),
    currency,
    note:
      `支出 ${formatMoneyAmount(row.gross_expense, currency)} − 退款 ${formatMoneyAmount(row.refund, currency)} · 收入 ${formatMoneyAmount(row.income, currency)}` +
      (totals.length > 1 ? ` · 另有 ${totals.length - 1} 种币种` : ""),
  };
}
function CaptureSheet({
  kind,
  setKind,
  fields,
  setFields,
  pending,
  save,
  message,
  error,
  onClose,
  onBack,
  onRecords,
  onLibrary,
  canSuggestCategories,
  drafts,
  onClear,
}: {
  onClear: () => void;
  drafts: CaptureDrafts;
  canSuggestCategories: boolean;
  kind: RecordKind | undefined;
  setKind: (kind: RecordKind) => void;
  fields: RecordFormFields;
  setFields: (fields: RecordFormFields) => void;
  pending: boolean;
  save: (event: FormEvent) => Promise<void>;
  message: string | undefined;
  error: string | undefined;
  onClose: () => void;
  onBack: () => void;
  onRecords: () => void;
  onLibrary: () => void;
}) {
  const period =
    canSuggestCategories && (kind === "expense" || kind === "income") ? fields.occurredOn.slice(0, 7) : "";
  const [categories, setCategories] = useState<{ period: string; items: string[] }>();
  useEffect(() => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/u.test(period)) return;
    const request = new AbortController();
    void fetch(`/api/money/summary?period=${encodeURIComponent(period)}`, {
      headers: auth,
      signal: request.signal,
    })
      .then(async (response) => {
        if (!response.ok) return;
        const summary = moneySummarySchema.safeParse(await response.json());
        if (summary.success && !request.signal.aborted) {
          const items = [
            ...new Set(
              (summary.data.categories ?? []).flatMap((row) => (row.category ? [row.category] : [])),
            ),
          ].slice(0, 12);
          setCategories({ period, items });
        }
      })
      .catch(() => {});
    return () => request.abort();
  }, [period]);
  const labels: Record<RecordKind, string> = {
    expense: "记录支出",
    income: "记录收入",
    meal: "记录饮食",
    health: "记录健康",
  };
  const choices: Array<[RecordKind, AppIconName, string, string]> = [
    ["expense", "money", "支出", "付款与消费"],
    ["income", "income", "收入", "保留来源"],
    ["meal", "meal", "饮食", "吃了什么"],
    ["health", "health", "健康", "测量事实"],
  ];
  const sheet = useRef<HTMLElement>(null);
  const previousKind = useRef(kind);
  const [cleared, setCleared] = useState<RecordFormFields>();
  useLayoutEffect(() => {
    setCleared(undefined);
    const panel = sheet.current;
    if (!panel) return;
    const previous = previousKind.current;
    previousKind.current = kind;
    panel.scrollTop = 0;
    const target = message
      ? ".capture-success button"
      : kind
        ? "input:not([type=date]):not(details input)"
        : previous
          ? `[data-kind="${previous}"]`
          : "[data-kind]";
    panel.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
  }, [kind, message]);
  useLayoutEffect(() => {
    if (error) sheet.current?.querySelector<HTMLElement>('[role="alert"]')?.focus();
  }, [error]);
  return (
    <div className="quick-layer" role="dialog" aria-modal="true" aria-label="快速新增">
      <button type="button" className="layer-scrim" aria-label="关闭" onClick={onClose} />
      <section className="quick-sheet" ref={sheet}>
        <div className="sheet-handle" />
        {message ? (
          <div className="capture-success">
            <span className="success-mark">✓</span>
            <h2>已经记下</h2>
            <p role="status">{message}</p>
            <div className="actions">
              <button type="button" onClick={onRecords}>
                查看记录
              </button>
              <button type="button" className="soft-button" disabled={pending} onClick={onBack}>
                再记一条
              </button>
            </div>
          </div>
        ) : kind ? (
          <>
            <div className="section-heading compact">
              <button
                type="button"
                className="icon-button"
                aria-label="返回"
                disabled={pending}
                onClick={onBack}
              >
                ←
              </button>
              <div>
                <span className="eyebrow">QUICK CAPTURE</span>
                <h2>{labels[kind]}</h2>
              </div>
              <button type="button" className="icon-button" aria-label="关闭" onClick={onClose}>
                ×
              </button>
            </div>
            <p className="form-context">
              刷新页面会清空草稿。{" "}
              {cleared && !drafts[kind] ? (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setFields(cleared);
                    setCleared(undefined);
                  }}
                >
                  撤销清空
                </button>
              ) : (
                <button
                  type="button"
                  className="text-button"
                  disabled={pending || !!error || !drafts[kind]}
                  onClick={() => {
                    setCleared(fields);
                    onClear();
                  }}
                >
                  清空本条
                </button>
              )}
            </p>
            {error && (
              <aside role="alert" tabIndex={-1} className="error">
                {error}
              </aside>
            )}
            <EntryForm
              tab="record"
              fields={fields}
              setFields={setFields}
              pending={pending}
              save={save}
              canBudget={false}
              canHealthPlan={false}
              categorySuggestions={categories?.period === period ? categories.items : []}
            />
          </>
        ) : (
          <>
            <div className="section-heading compact">
              <div>
                <span className="eyebrow">QUICK ADD</span>
                <h2>记录什么？</h2>
              </div>
              <button type="button" className="icon-button" aria-label="关闭" onClick={onClose}>
                ×
              </button>
            </div>
            <div className="quick-grid">
              {choices.map(([value, icon, title, description]) => (
                <button key={value} type="button" data-kind={value} onClick={() => setKind(value)}>
                  <span className={`quick-icon ${icon}`}>
                    <AppIcon name={icon} />
                  </span>
                  <b>{title}</b>
                  <small>{drafts[value] ? "继续填写" : description}</small>
                </button>
              ))}
              <button type="button" onClick={onLibrary}>
                <span className="quick-icon library">
                  <AppIcon name="library" />
                </span>
                <b>资料</b>
                <small>文档与灵感</small>
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
function FactList({
  data,
  timeline,
}: {
  data: Partial<Record<DashboardDomain, unknown[]>>;
  timeline: TimelineItem[];
}) {
  const labels: Record<DashboardDomain, string> = {
    meals: "饮食",
    money: "账目",
    health: "健康",
    travel: "旅程",
    library: "资料",
  };
  if (timeline.length)
    return (
      <ul className="activity-list">
        {timeline.map((item) => (
          <li key={`${item.domain}:${item.kind}:${item.id}`}>
            <a href={selectionHref(item)}>
              <span className={`domain-dot ${item.domain}`} aria-hidden="true" />
              <span>
                <b>{item.title}</b>
                <small>
                  {labels[item.domain]} · {timelineDate(item, true)}
                </small>
              </span>
              {item.amount && (
                <strong>
                  {formatMoneyAmount(item.amount, item.currency)} {item.currency ?? ""}
                </strong>
              )}
              <i>›</i>
            </a>
          </li>
        ))}
      </ul>
    );
  const rows = (Object.entries(data) as [DashboardDomain, unknown[]][])
    .flatMap(([domain, items]) => items.map((item, index) => normalizeFact(domain, item, index)))
    .sort((left, right) => right.occurred.localeCompare(left.occurred))
    .slice(0, 12);
  if (!rows.length) return <p className="empty-copy">还没有可见记录，点击下方 ＋ 留下第一条。</p>;
  return (
    <ul className="activity-list">
      {rows.map((row) => (
        <li key={`${row.domain}:${row.id}`}>
          <span className={`domain-dot ${row.domain}`} />
          <span>
            <b>{row.title}</b>
            <small>
              {labels[row.domain]}
              {row.occurred ? ` · ${row.occurred.slice(0, 10)}` : ""}
            </small>
          </span>
          {row.amount && (
            <strong>
              {formatMoneyAmount(row.amount, row.currency)} {row.currency ?? ""}
            </strong>
          )}
        </li>
      ))}
    </ul>
  );
}
function normalizeFact(domain: DashboardDomain, item: unknown, index: number) {
  const value = item !== null && typeof item === "object" ? (item as Record<string, unknown>) : {};
  return {
    domain,
    id: String(value.id ?? index),
    title: String(
      value.title ??
        value.name ??
        value.counterparty ??
        value.metric ??
        value.metric_key ??
        value.entryType ??
        value.entry_type ??
        value.kind ??
        "记录",
    ),
    amount:
      typeof value.amount === "string" || typeof value.amount === "number" ? String(value.amount) : undefined,
    currency: typeof value.currency === "string" ? value.currency : undefined,
    occurred: String(value.occurred_on ?? value.occurredOn ?? value.created_at ?? value.createdAt ?? ""),
  };
}
function metric(
  data: TodayOverview | undefined,
  domain: DashboardDomain,
  key: "count" | "entries" | "facts" | "visits" | "captured",
): number | string {
  const value = asObject(data?.domains[domain])[key];
  return typeof value === "number" ? value : "—";
}
async function contextReference(selection: RecordSelection): Promise<{
  kind:
    "meal" | "purchase" | "money_entry" | "health_measurement" | "health_workout" | "trip" | "library_item";
  id: string;
  revision: number;
}> {
  const detail = await loadRecordDetail(fetch, auth, selection),
    object = (value: unknown) =>
      value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {},
    ref = (
      kind:
        | "meal"
        | "purchase"
        | "money_entry"
        | "health_measurement"
        | "health_workout"
        | "trip"
        | "library_item",
      value: Record<string, unknown>,
      fallback = selection.id,
    ) => {
      const revision = Number(value.revision),
        id = String(value.id ?? value.meal_id ?? fallback);
      if (!id || !Number.isInteger(revision) || revision < 1)
        throw new Error("当前对象缺少稳定 ID 或修订版本，无法创建上下文引用。");
      return { kind, id, revision };
    };
  if (selection.domain === "library") return ref("library_item", object(detail.item));
  if (selection.domain === "travel" && selection.kind === "visit" && !detail.trip)
    throw new Error("独立到访暂不支持附加到助手。");
  if (selection.domain === "travel")
    return ref("trip", object(detail.trip), selection.recordId ?? selection.id);
  if (selection.domain === "health")
    return ref(
      selection.kind === "workout_session" ? "health_workout" : "health_measurement",
      object(detail.fact),
    );
  if (selection.domain === "money") return ref("money_entry", object(detail.money_entry));
  if (selection.kind === "purchase") return ref("purchase", object(detail.purchase));
  const meal = detail.meal_id ? detail : object(Array.isArray(detail.meals) ? detail.meals[0] : undefined);
  return ref("meal", meal);
}
const root = document.getElementById("root");
if (!root) throw new Error("Shadow Life root element is missing");
try {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
} catch (error) {
  root.replaceChildren();
  const heading = document.createElement("h1"),
    message = document.createElement("p");
  heading.textContent = "Shadow Life 启动失败";
  message.textContent = error instanceof Error ? error.message : "发生未知启动错误";
  root.append(heading, message);
}
