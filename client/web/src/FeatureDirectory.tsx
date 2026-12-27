import { lifeSearchResultSchema, localDate } from "@shadow/contracts";
import { quickPeriods } from "./period-comparison.js";
import { formatMoneyAmount } from "./money-display.js";
import { offsetDate } from "./daily-navigation.js";
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";

type Destination = { tab: "record" | "plan" | "library"; section: string };
const entries: Array<
  Destination & { title: string; words: string; group: string; permission: string; href?: string }
> = [
  {
    title: "记录月历和往日回忆",
    words: "历史 同日 日期 热力图",
    group: "计划与回顾",
    permission: "life.day",
    tab: "record",
    section: "timeline",
  },
  {
    title: "我的常购价",
    words: "比价 价格 商品 原单 购买记录 单价",
    group: "消费与物品",
    permission: "life.purchase_prices",
    tab: "record",
    section: "timeline",
    href: "?tab=record&section=timeline&prices=1#purchase-prices",
  },
  {
    title: "体重、睡眠与健康趋势",
    words: "昨晚 睡了多久 体脂 称重",
    group: "健康与运动",
    permission: "health.trend",
    tab: "record",
    section: "health",
  },
  {
    title: "不适发作记录",
    words: "症状 不舒服 进展 程度 评分",
    group: "健康与运动",
    permission: "health.episodes",
    tab: "record",
    section: "health",
    href: "?tab=record&section=health#episodes",
  },
  {
    title: "继续训练与动作库",
    words: "健身 飞鸟 卧推 运动",
    group: "健康与运动",
    permission: "health.records",
    tab: "record",
    section: "training",
  },
  {
    title: "饮食日记与营养复盘",
    words: "早餐 午餐 晚餐 摄入 吃了什么",
    group: "饮食与食材",
    permission: "life.list_meals",
    tab: "record",
    section: "food",
  },
  {
    title: "餐食模板",
    words: "常吃 复用 食物 归档 恢复 按模板记餐",
    group: "饮食与食材",
    permission: "life.record_meal_from_template",
    tab: "record",
    section: "food",
    href: "?tab=record&section=food#meal-templates",
  },
  {
    title: "门店菜单与菜品统计",
    words: "菜名 外卖 食堂 档口 常吃 吃过几次 频次 餐数",
    group: "饮食与食材",
    permission: "life.merchant_menu",
    tab: "record",
    section: "dining",
  },
  {
    title: "餐单、食谱与购物清单",
    words: "买菜 待买 库存 菜谱 食材",
    group: "饮食与食材",
    permission: "life.meal_planning",
    tab: "plan",
    section: "meals",
  },
  {
    title: "消费与账单",
    words: "付款 支出 收入 退款 摇一摇 邮件 Agent 购物 支付 关联 原件",
    group: "消费与物品",
    permission: "money.records",
    tab: "record",
    section: "money",
  },
  {
    title: "次卡余额与使用",
    words: "理发卡 课时 洗车 剩余几次",
    group: "消费与物品",
    permission: "money.service_cards",
    tab: "plan",
    section: "cards",
  },
  {
    title: "账单导入与核对",
    words: "导入账单 核对 差异",
    group: "消费与物品",
    permission: "money.import_review",
    tab: "record",
    section: "money",
    href: "?tab=record&section=money&money_tab=imports",
  },
  {
    title: "心愿清单",
    words: "愿望清单 想买 种草 消费意向 未定日期 购物心愿 已购",
    group: "消费与物品",
    permission: "money.spending_intents",
    tab: "plan",
    section: "wishes",
  },
  {
    title: "预算与周期费用",
    words: "续费 扣费 订阅 预算",
    group: "消费与物品",
    permission: "money.planning",
    tab: "plan",
    section: "budget",
  },
  {
    title: "物品保修与说明书",
    words: "家电 退货 凭证 保修期",
    group: "消费与物品",
    permission: "life.owned_items",
    tab: "record",
    section: "items",
  },
  {
    title: "消耗品与补给",
    words: "用完 剩余 补货 库存",
    group: "消费与物品",
    permission: "money.planning",
    tab: "plan",
    section: "supplies",
  },
  {
    title: "旅行行程、预订与地图",
    words: "酒店 车票 住宿 出行 地点",
    group: "旅行",
    permission: "travel.workspace",
    tab: "plan",
    section: "travel",
  },
  {
    title: "生活项目",
    words: "下一步 行动 项目 日程",
    group: "计划与回顾",
    permission: "life.projects",
    tab: "plan",
    section: "projects",
  },
  {
    title: "生活回顾",
    words: "一周 回忆 复盘",
    group: "计划与回顾",
    permission: "life.reviews",
    tab: "plan",
    section: "reviews",
  },
  {
    title: "资料与原件",
    words: "票券 PDF 文件 照片 链接 笔记",
    group: "资料",
    permission: "library.records",
    tab: "library",
    section: "browse",
  },
];
type Filter = { q: string; types: string; from: string; to: string };
const empty: Filter = { q: "", types: "", from: "", to: "" };
const domains: Record<string, string> = {
  "": "全部领域",
  meals: "饮食",
  money: "账目",
  health: "健康",
  travel: "旅行",
  library: "资料",
};
function readSaved(key: string): Filter[] {
  try {
    const input: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(input)
      ? input
          .filter(
            (f) =>
              f &&
              typeof f.types === "string" &&
              typeof f.q === "string" &&
              f.q.length <= 200 &&
              Object.hasOwn(domains, f.types) &&
              [f.from, f.to].every((d) => d === "" || localDate.safeParse(d).success),
          )
          .slice(0, 10)
      : [];
  } catch {
    return [];
  }
}

function Matches({ value, query }: { value: string; query: string }) {
  const key = query.trim();
  if (!key) return <>{value}</>;
  const i = value.toLowerCase().indexOf(key.toLowerCase());
  return i < 0 ? (
    <>{value}</>
  ) : (
    <>
      {value.slice(0, i)}
      <mark>{value.slice(i, i + key.length)}</mark>
      {value.slice(i + key.length)}
    </>
  );
}
const readCapability: Record<string, string> = {
  meals: "life.list_meals",
  money: "money.records",
  health: "health.records",
  travel: "travel.workspace",
  library: "library.records",
};

export function FeatureDirectory({
  open,
  identityKey,
  capabilities,
  headers,
  onOpen,
  onClose,
  pendingSearch,
  loading,
  onRetry,
}: {
  open: boolean;
  identityKey: string;
  capabilities: ReadonlySet<string>;
  headers: HeadersInit;
  onOpen: (target: Destination) => void;
  onClose: () => void;
  pendingSearch: RefObject<string>;
  loading: boolean;
  onRetry: () => void;
}) {
  const key = "life:search:" + identityKey;
  const [saved, setSaved] = useState(() => readSaved(key));
  // Before access is known, carry only text typed in this tab through the
  // first account-scoped mount. Results and saved filters stay account-scoped.
  const [filter, setFilter] = useState(() => ({ ...empty, q: pendingSearch.current }));
  const [expanded, setExpanded] = useState(false);
  const { q: query, types, from, to } = filter;
  const [records, setRecords] = useState<ReturnType<typeof lifeSearchResultSchema.parse>["items"]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<"pending" | "ready" | "failed">(query ? "pending" : "ready");
  const [saveError, setSaveError] = useState("");
  const sheet = useRef<HTMLElement>(null),
    scroll = useRef(0);
  const selected = useRef<string | null>(null);
  const allowed = capabilities.has("life.search");
  const active = Boolean(query.trim() || from || to);
  const invalid =
    types && !capabilities.has(readCapability[types]!)
      ? "当前没有该领域的读取权限。"
      : [from, to].some((day) => day && (day.length !== 10 || day < "0001-01-01"))
        ? "请选择有效的日期。"
        : !query.trim() && (!from || !to)
          ? "只按日期查找时，请选择开始和结束日期。"
          : from && to && from > to
            ? "结束日期不能早于开始日期。"
            : to === "9999-12-31"
              ? "结束日期过大。"
              : "";
  const busy = allowed && active && !invalid && state === "pending";
  function change(patch: Partial<Filter>) {
    setFilter({ ...filter, ...patch });
    setRecords([]);
    setNext(null);
    setState("pending");
    scroll.current = 0;
    selected.current = null;
    if (!identityKey && patch.q !== undefined) pendingSearch.current = patch.q;
  }
  function save(values: Filter[]) {
    try {
      localStorage.setItem(key, JSON.stringify(values));
      setSaved(values);
      setSaveError("");
    } catch {
      setSaveError("浏览器无法保存筛选。");
    }
  }
  useEffect(() => {
    if (!open || !busy) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ q: query.trim(), limit: "10" });
    if (types) params.set("types", types);
    if (from) params.set("from_on", from);
    if (to) params.set("to_on_exclusive", offsetDate(to, 1));
    if (next) params.set("cursor", next);
    const timer = setTimeout(
      () => {
        void fetch("/api/search?" + params, { headers, signal: controller.signal })
          .then(async (response) => {
            if (!response.ok) throw new Error();
            const data = lifeSearchResultSchema.parse(await response.json());
            if (controller.signal.aborted) return;
            if (data.next_cursor === (next ?? "")) throw new Error();
            setRecords((prev) => (next ? [...prev, ...data.items] : data.items));
            setNext(data.next_cursor);
            setState("ready");
          })
          .catch(() => {
            if (!controller.signal.aborted) setState("failed");
          });
      },
      next ? 0 : 250,
    );
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [open, busy, next, filter, headers]);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      if (!sheet.current || !history.state?.shadowSearch) return;
      sheet.current.scrollTop = scroll.current;
      const results = sheet.current.querySelectorAll<HTMLElement>("[data-result]");
      Array.from(results)
        .find((item) => item.dataset.result === selected.current)
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);
  function moveFocus(event: KeyboardEvent<HTMLElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const panel = sheet.current,
      target = event.target;
    if (!panel || !(target instanceof HTMLElement) || !target.matches("input[type=search],[data-result]"))
      return;
    const entries = Array.from(panel.querySelectorAll<HTMLElement>("input[type=search],[data-result]"));
    if (entries.length < 2) return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    entries[(entries.indexOf(target) + step + entries.length) % entries.length]?.focus();
  }
  function close() {
    if (history.state?.shadowSearch) history.replaceState({ ...history.state, shadowSearch: false }, "");
    selected.current = null;
    scroll.current = 0;
    onClose();
  }
  if (!open) return null;
  const today = new Intl.DateTimeFormat("en-CA").format(new Date());
  const ranges = quickPeriods(today);
  const visibleDomains = Object.entries(domains).filter(
    ([key]) => !key || capabilities.has(readCapability[key]!),
  );
  const status = busy
    ? "正在查找相关记录…"
    : state === "failed"
      ? "暂时无法查找记录，功能入口仍可使用"
      : records.length
        ? ""
        : "没有匹配的生活记录";
  const shown = entries
    .filter(
      (entry) =>
        capabilities.has(entry.permission) &&
        (entry.title + " " + entry.words + " " + entry.group)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .map((entry) =>
      entry.permission === "life.day"
        ? { ...entry, href: "?tab=record&section=timeline&recall_on=" + today + "#record-calendar" }
        : entry,
    );
  return (
    <div className="quick-layer" role="dialog" aria-modal="true" aria-label="全部功能">
      <button type="button" className="layer-scrim" aria-label="关闭全部功能" onClick={close} />
      <section
        className="quick-sheet"
        ref={sheet}
        onKeyDown={moveFocus}
        onClickCapture={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
          const result =
            event.target instanceof Element ? event.target.closest<HTMLElement>("[data-result]") : null;
          if (result) {
            selected.current = result.dataset.result ?? null;
            scroll.current = sheet.current?.scrollTop ?? 0;
          }
        }}
      >
        <div className="panel-heading">
          <h2>全部功能</h2>
          <button type="button" onClick={close}>
            关闭
          </button>
        </div>
        <label>
          找功能{allowed ? "和记录" : ""}
          <input
            autoFocus
            type="search"
            maxLength={200}
            value={query}
            onChange={(e) => change({ q: e.target.value })}
            placeholder="试试理发卡、保修、睡眠"
          />
        </label>
        {!identityKey &&
          (loading ? (
            <p role="status">正在读取可用功能…</p>
          ) : (
            <p role="alert">
              暂时无法读取可用功能。
              <button type="button" onClick={onRetry}>
                重新加载
              </button>
            </p>
          ))}
        {allowed && (
          <details open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}>
            <summary>
              筛选记录{types || from || to ? " · 已筛选" : ""}
              {saved.length ? " · 常用 " + saved.length : ""}
            </summary>
            <div className="review-controls search-periods">
              {Object.entries(ranges).map(([label, period]) => (
                <button
                  className="secondary"
                  type="button"
                  key={label}
                  aria-pressed={from === period.from_on && to === period.to_on}
                  onClick={() => change({ from: period.from_on, to: period.to_on })}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="compact-form">
              <label>
                记录领域
                <select value={types} onChange={(e) => change({ types: e.target.value })}>
                  {visibleDomains.map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                开始日期
                <input type="date" value={from} max={to} onChange={(e) => change({ from: e.target.value })} />
              </label>
              <label>
                结束日期
                <input type="date" value={to} min={from} onChange={(e) => change({ to: e.target.value })} />
              </label>
              <button className="secondary" onClick={() => change({ ...empty, q: query })}>
                清空筛选
              </button>
              <button
                disabled={
                  !active ||
                  !identityKey ||
                  !!invalid ||
                  saved.length >= 10 ||
                  saved.some((f) => f.q === query && f.types === types && f.from === from && f.to === to)
                }
                onClick={() => save([filter, ...saved])}
              >
                在本机保存筛选（含关键词）
              </button>
              {saved.map((f, i) => (
                <div className="full" key={i}>
                  <button className="secondary" onClick={() => change(f)}>
                    {[domains[f.types], f.q, f.from, f.to].filter(Boolean).join(" · ")}
                  </button>
                  <button onClick={() => save(saved.filter((v) => v !== f))}>移除筛选</button>
                </div>
              ))}
              {saveError && <p role="alert">{saveError}</p>}
            </div>
          </details>
        )}
        {active && allowed && (
          <section aria-label="相关生活记录">
            <h3>相关记录{records.length ? " · " + records.length : ""}</h3>
            <p role="status">{invalid || status}</p>
            {records.map((record) => {
              const params = new URLSearchParams({
                tab: "record",
                section: "timeline",
                domain: record.domain,
                kind: record.kind,
                id: record.id,
              });
              if (record.record_id) params.set("record_id", record.record_id);
              return (
                <a
                  className="feature-result search-hit"
                  key={[record.domain, record.kind, record.id].join("/")}
                  href={"?" + params}
                  data-result={params.toString()}
                >
                  <b>
                    <Matches value={record.title} query={query} />
                  </b>
                  <small>
                    {record.happened_on} · {domains[record.domain]}
                    {record.amount &&
                      ` · ${formatMoneyAmount(record.amount, record.currency)} ${record.currency}`}
                  </small>
                  {record.supporting && record.supporting !== record.title && (
                    <span>
                      <Matches value={record.supporting} query={query} />
                    </span>
                  )}
                </a>
              );
            })}
            {(state === "failed" || next) && (
              <button disabled={busy} onClick={() => setState("pending")}>
                {state === "failed" ? "重新查找" : "加载更多记录"}
              </button>
            )}
          </section>
        )}
        {shown.map((entry) =>
          entry.href ? (
            <a className="feature-result" key={entry.title} href={entry.href} data-result={entry.title}>
              <b>{entry.title}</b>
              <small>{entry.group} ›</small>
            </a>
          ) : (
            <button
              className="feature-result"
              type="button"
              key={entry.title}
              data-result={entry.title}
              onClick={() => onOpen(entry)}
            >
              <b>{entry.title}</b>
              <small>{entry.group} ›</small>
            </button>
          ),
        )}
        {identityKey && !shown.length && !records.length && !busy && (
          <p role="status">没有匹配的可用功能，试试其他词或清空搜索。</p>
        )}
      </section>
    </div>
  );
}
