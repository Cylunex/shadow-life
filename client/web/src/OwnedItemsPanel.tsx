import { intervalLink, IntervalReminders } from "./IntervalEvents.js";
import QRCode from "qrcode";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Execute } from "./command-controller.js";
import { deadlineLabel, type ItemAttention } from "./planning-attention.js";
import { ObjectPicker } from "./ObjectPicker.js";

import type { ownedItemResultSchema } from "@shadow/contracts";
import { maintenanceCosts } from "./household-helpers.js";
import { formatMoneyAmount } from "./money-display.js";

type OwnedItem = ReturnType<typeof ownedItemResultSchema.parse>;
type DocumentRef = OwnedItem["documents"][number];
const documentRoles = { receipt: "购买凭证", manual: "说明书", warranty: "保修资料", repair: "维修资料" };
const costHints = {
  start: "补充购入或开始日期后可查看日均成本。",
  future: "还没到开始日期。",
  end: "持有状态与事件日期不完整，暂不估算。",
  amount: "填写单件净购入成本后可查看日均成本。",
  quantity: "订单缺少可均摊的件数，请填写单件净成本。",
  refund: "退款或优惠尚未明确分摊，请填写单件净成本。",
  purchase: "原订单价格不可用，可填写单件净成本。",
};
function dailyCost(cost: NonNullable<OwnedItem["holding_cost"]>) {
  return cost.totals
    .map((row) => `${row.daily === "0" && row.total !== "0" ? "< 0.000001" : row.daily} ${row.currency}/天`)
    .join(" + ");
}
function HoldingCost({ item }: { item: OwnedItem }) {
  const c = item.holding_cost;
  if (!c) return item.cost_unavailable ? <p>{costHints[item.cost_unavailable]}</p> : null;
  return (
    <div className="plan-card">
      <b>日均持有成本 · {dailyCost(c)}</b>
      <p>
        {c.start} 至 {c.end} · 持有 {c.days} 天（含首尾，扣除中断）
      </p>
      <p>
        {c.basis === "manual" ? "手填单件净额" : `订单净额按 ${c.pieces} 件均摊`} · {c.acquisition}{" "}
        {c.currency}
      </p>
      {c.totals.map((row) => (
        <small key={row.currency}>
          累计 {row.total} {row.currency}
          {row.maintenance !== "0" && `，含维护维修 ${row.maintenance} ${row.currency}`}
        </small>
      ))}
      <small>
        {c.maintenance_included ? "维护维修按已关联支出去重，分币种计算。" : "仅包含购入成本。"}
        {c.basis === "purchase" && "按当前行金额扣除已登记优惠和分配到该行的退款估算。"}
      </small>
    </div>
  );
}
function MaintenanceSummary({ item }: { item: OwnedItem }) {
  const totals = maintenanceCosts(item.events);
  if (!totals.length) return null;
  return (
    <div className="plan-card">
      <b>维护与维修支出</b>
      <p>
        {totals.map((row) => formatMoneyAmount(row.amount, row.currency) + " " + row.currency).join(" · ")}
      </p>
      <small>按关联支出原额统计，同一笔支出只计一次，退款不抵扣。</small>
    </div>
  );
}

function ItemDocuments({
  headers,
  documents,
  change,
}: {
  headers: HeadersInit;
  documents: DocumentRef[];
  change: (next: DocumentRef[]) => void;
}) {
  const [role, setRole] = useState<DocumentRef["role"]>("receipt");
  const [adding, setAdding] = useState(false),
    [warning, setWarning] = useState("");
  return (
    <div className="full">
      <b>关联资料 · {documents.length} / 20</b>
      {documents.map((doc) => (
        <div className="actions" key={doc.role + ":" + doc.library_item_id}>
          <span>
            {documentRoles[doc.role]} · {doc.title ?? doc.library_item_id} · v{doc.library_revision}
          </span>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              change(documents.filter((other) => other !== doc));
              setWarning("");
            }}
          >
            取消关联
          </button>
        </div>
      ))}
      {documents.length < 20 && (
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setAdding(!adding);
            setWarning("");
          }}
        >
          {adding ? "收起资料选择" : "添加关联资料"}
        </button>
      )}
      {adding && (
        <>
          <label>
            资料用途
            <select
              value={role}
              onChange={(e) => {
                setRole(e.target.value as DocumentRef["role"]);
                setWarning("");
              }}
            >
              {Object.entries(documentRoles).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <ObjectPicker
            kind="library_item"
            headers={headers}
            value=""
            optional={false}
            label={"关联" + documentRoles[role]}
            onChange={(option) => {
              if (!option) return;
              if (documents.some((doc) => doc.role === role && doc.library_item_id === option.id)) {
                setWarning("此用途已关联该资料。需要换版本时请先取消关联。");
                return;
              }
              change([
                ...documents,
                { role, library_item_id: option.id, library_revision: option.revision, title: option.title },
              ]);
              setAdding(false);
              setWarning("");
            }}
          />
        </>
      )}
      {warning && <small role="alert">{warning}</small>}
    </div>
  );
}
type ItemPage = { items: OwnedItem[]; attention: ItemAttention; truncated: boolean };
type ItemFields = {
  cost: string;
  currency: string;
  name: string;
  location: string;
  locationPath: string;
  started_on: string;
  warranty_ends_on: string;
  return_by: string;
  ownership_state: OwnedItem["ownership_state"];
};
const blank: ItemFields = {
  cost: "",
  currency: "CNY",
  name: "",
  location: "",
  locationPath: "",
  started_on: "",
  warranty_ends_on: "",
  return_by: "",
  ownership_state: "owned",
};
const eventKindLabels: Record<string, string> = {
  maintenance: "维护",
  repair: "维修",
  return: "退货",
  gift: "赠予",
  lost: "遗失",
  dispose: "处置",
  restore: "恢复持有",
  note: "备注",
};

export function OwnedItemsPanel({
  headers,
  capabilities,
  execute,
  onChanged,
}: {
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  execute: Execute;
  onChanged: () => Promise<void>;
}) {
  const [documents, setDocuments] = useState<DocumentRef[]>();
  const [costId, setCostId] = useState("");
  const canLinkDocuments = capabilities.has("library.records") && capabilities.has("library.get_item");
  const [items, setItems] = useState<OwnedItem[]>([]),
    [selectedId, setSelectedId] = useState(() => new URLSearchParams(location.search).get("item")),
    [qr, setQr] = useState(""),
    [editorMode, setEditorMode] = useState<"closed" | "create" | "edit">("closed"),
    [editing, setEditing] = useState<OwnedItem>(),
    [fields, setFields] = useState(blank),
    [eventItem, setEventItem] = useState<OwnedItem>(),
    [eventKind, setEventKind] = useState("maintenance"),
    [eventDate, setEventDate] = useState(() => new Intl.DateTimeFormat("en-CA").format(new Date())),
    [eventNote, setEventNote] = useState(""),
    [error, setError] = useState<string>(),
    [pending, setPending] = useState(false);
  const canLinkCost =
    capabilities.has("money.records") && (eventKind === "maintenance" || eventKind === "repair");
  const [attention, setAttention] = useState<ItemAttention>(),
    [truncated, setTruncated] = useState(false),
    [filter, setFilter] = useState("all"),
    [search, setSearch] = useState("");
  const deadlines = new Map(attention?.items.map((item) => [item.item_id, item]));
  const [listState, setListState] = useState<"loading" | "loaded" | "error">("loading");
  const [linked, setLinked] = useState<OwnedItem>();
  const request = useRef<AbortController | null>(null);
  async function load(append = false, refreshDetail = false) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setListState("loading");
    setError(undefined);
    const time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const params = new URLSearchParams({ limit: "100", time_zone });
    if (search.trim()) params.set("q", search.trim());
    if (filter === "owned") params.set("state", "owned");
    else if (filter !== "all") params.set("deadline", filter);
    if (append) {
      params.set("offset", String(items.length));
      if (attention) params.set("on", attention.on);
    }
    async function readPage(query: URLSearchParams) {
      const response = await fetch(`/api/life/owned-items?${query}`, { headers, signal });
      if (!response.ok) throw new Error(`读取物品失败（HTTP ${response.status}）`);
      return (await response.json()) as ItemPage;
    }
    try {
      const page = await readPage(params);
      if (signal.aborted) return;
      const ids = new Set(page.items.map((item) => item.id));
      if (append && items.some((item) => ids.has(item.id))) {
        await load();
        if (!request.current?.signal.aborted) setError("物品有变动，已从第一页重新读取。");
        return;
      }
      setItems(append ? [...items, ...page.items] : page.items);
      setAttention(
        append && attention
          ? { ...page.attention, items: [...attention.items, ...page.attention.items] }
          : page.attention,
      );
      setTruncated(page.truncated);
      setListState("loaded");
      // A QR deep link is independent of the filtered page and its offset.
      const selected = new URLSearchParams(location.search).get("item");
      if (!append && selected && (linked?.id !== selected || refreshDetail)) {
        const detail =
          page.items.find((item) => item.id === selected) ??
          (await readPage(new URLSearchParams({ id: selected, limit: "1", time_zone }))).items[0];
        if (!signal.aborted) setLinked(detail);
      }
    } catch (caught) {
      if (signal.aborted) return;
      setListState("error");
      setError(caught instanceof Error ? caught.message : "读取物品失败");
    }
  }
  useEffect(() => {
    setListState("loading");
    setItems([]);
    setAttention(undefined);
    setTruncated(false);
    const timer = setTimeout(() => void load(), search.trim() ? 220 : 0);
    return () => {
      clearTimeout(timer);
      request.current?.abort();
    };
  }, [search, filter]);
  const selected =
    items.find((item) => item.id === selectedId) ?? (linked?.id === selectedId ? linked : undefined);
  function itemLink(id: string) {
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set("tab", "record");
    url.searchParams.set("section", "items");
    url.searchParams.set("item", id);
    return url.toString();
  }
  function select(id: string | null) {
    setLinked(items.find((item) => item.id === id));
    setSelectedId(id);
    const url = new URL(location.href);
    if (id) url.searchParams.set("item", id);
    else url.searchParams.delete("item");
    history.pushState(null, "", url);
  }
  useEffect(() => {
    let active = true;
    setQr("");
    if (!selectedId) return;
    void QRCode.toDataURL(itemLink(selectedId), { width: 240, margin: 2 })
      .then((value) => {
        if (active) setQr(value);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedId]);
  function openEditor(item?: OwnedItem) {
    setEditing(item);
    setDocuments(undefined);
    setEditorMode(item ? "edit" : "create");
    setFields(
      item
        ? {
            cost: item.acquisition_cost?.amount.replace(/(\.\d*?)0+$/u, "$1").replace(/\.$/u, "") ?? "",
            currency: item.acquisition_cost?.currency ?? item.purchase?.pricing?.currency ?? "CNY",
            name: item.name,
            location: item.location ?? "",
            locationPath: item.location_path?.join(" / ") ?? "",
            started_on: item.started_on ?? "",
            warranty_ends_on: item.warranty_ends_on ?? "",
            return_by: item.return_by ?? "",
            ownership_state: item.ownership_state,
          }
        : blank,
    );
  }
  function closeEditor() {
    setEditorMode("closed");
    setEditing(undefined);
    setFields(blank);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      const cost = fields.cost.trim(),
        currency = fields.currency.trim().toUpperCase();
      if (cost && (!/^(?:0|[1-9]\d{0,17})(?:\.\d{1,6})?$/u.test(cost) || !/^[A-Z]{3}$/u.test(currency)))
        throw new Error("请填写非负的单件净成本（最多 6 位小数）和三位币种代码。");
      await execute(
        "life.save_owned_item",
        {
          ...(cost
            ? { acquisition_cost: { amount: cost, currency } }
            : editing?.acquisition_cost
              ? { acquisition_cost: null }
              : {}),
          ...(editing
            ? {
                owned_item_id: editing.id,
                expected_revision: editing.revision,
                reason: "在物品工作台核对并更新",
              }
            : {}),
          name: fields.name.trim(),
          ownership_state: fields.ownership_state,
          ...(fields.location.trim() ? { location: fields.location.trim() } : { location: null }),
          location_path: fields.locationPath.trim()
            ? fields.locationPath
                .split("/")
                .map((value) => value.trim())
                .filter(Boolean)
            : null,
          ...(fields.started_on ? { started_on: fields.started_on } : { started_on: null }),
          ...(fields.warranty_ends_on
            ? { warranty_ends_on: fields.warranty_ends_on }
            : { warranty_ends_on: null }),
          ...(fields.return_by ? { return_by: fields.return_by } : { return_by: null }),
          ...(canLinkDocuments && documents
            ? {
                documents: documents.map(({ role, library_item_id, library_revision }) => ({
                  role,
                  library_item_id,
                  library_revision,
                })),
              }
            : {}),
        },
        `owned-item:save:${editing?.id ?? "new"}`,
      );
      closeEditor();
      await load(false, true);
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存物品失败");
    } finally {
      setPending(false);
    }
  }
  async function addEvent(event: FormEvent) {
    event.preventDefault();
    if (!eventItem) return;
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "life.record_owned_item_event",
        {
          owned_item_id: eventItem.id,
          expected_revision: eventItem.revision,
          event_kind: eventKind,
          occurred_on: eventDate,
          note: eventNote.trim(),
          ...(canLinkCost && costId ? { cost_entry_id: costId } : {}),
        },
        `owned-item:event:${eventItem.id}`,
      );
      setEventItem(undefined);
      setEventNote("");
      await load(false, true);
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存物品事件失败");
    } finally {
      setPending(false);
    }
  }
  if (!capabilities.has("life.owned_items")) return null;
  return (
    <section className="wide owned-items">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">MY ITEMS</span>
          <h2>我的物品与售后</h2>
        </div>
        {capabilities.has("life.save_owned_item") && editorMode === "closed" && (
          <button type="button" className="secondary" onClick={() => openEditor()}>
            手动加入
          </button>
        )}
      </div>
      <p>只有明确加入的物品才会出现在这里；购买记录不会自动变成库存。</p>
      {error && <p className="inline-error">{error}</p>}
      {capabilities.has("life.save_owned_item") && editorMode !== "closed" && (
        <form className="compact-form" onSubmit={save}>
          <h3>{editorMode === "edit" && editing ? `编辑 ${editing.name}` : "加入物品"}</h3>
          <label>
            名称
            <input
              required
              value={fields.name}
              onChange={(event) => setFields({ ...fields, name: event.target.value })}
            />
          </label>
          <label>
            状态
            <select
              value={fields.ownership_state}
              onChange={(event) =>
                setFields({ ...fields, ownership_state: event.target.value as typeof fields.ownership_state })
              }
            >
              <option value="owned">持有</option>
              <option value="gifted">已赠予</option>
              <option value="returned">已退货</option>
              <option value="disposed">已处置</option>
              <option value="lost">遗失</option>
            </select>
          </label>
          <label>
            位置备注
            <input
              value={fields.location}
              onChange={(event) => setFields({ ...fields, location: event.target.value })}
            />
          </label>
          <label>
            结构化位置（房间 / 柜子 / 层）
            <input
              value={fields.locationPath}
              onChange={(event) => setFields({ ...fields, locationPath: event.target.value })}
              placeholder="书房 / 文件柜 / 第 2 层"
            />
          </label>
          <label>
            开始使用
            <input
              type="date"
              value={fields.started_on}
              onChange={(event) => setFields({ ...fields, started_on: event.target.value })}
            />
          </label>
          <label>
            单件净购入成本
            <input
              inputMode="decimal"
              value={fields.cost}
              placeholder="留空按订单估算"
              onChange={(e) => setFields({ ...fields, cost: e.target.value })}
            />
          </label>
          <label>
            成本币种
            <input
              value={fields.currency}
              maxLength={3}
              onChange={(e) => setFields({ ...fields, currency: e.target.value.toUpperCase() })}
            />
          </label>
          <small className="full">
            填优惠和退款后的单件金额，免费填 0。手填优先，清空后恢复订单估算。不会新增账单。
          </small>
          <label>
            退货截止
            <input
              type="date"
              value={fields.return_by}
              onChange={(event) => setFields({ ...fields, return_by: event.target.value })}
            />
          </label>
          <label>
            保修截止
            <input
              type="date"
              value={fields.warranty_ends_on}
              onChange={(event) => setFields({ ...fields, warranty_ends_on: event.target.value })}
            />
          </label>
          {canLinkDocuments && (
            <ItemDocuments
              key={editing?.id ?? "new"}
              headers={headers}
              documents={documents ?? editing?.documents ?? []}
              change={setDocuments}
            />
          )}
          <div className="actions">
            <button disabled={pending}>{pending ? "保存中…" : "保存物品"}</button>
            <button type="button" className="secondary" onClick={closeEditor}>
              取消
            </button>
          </div>
        </form>
      )}
      <div className="attention-toolbar">
        <label>
          搜索全部物品
          <input
            maxLength={200}
            disabled={pending}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="名称、房间、柜子"
          />
        </label>
        <label>
          售后期限
          <select disabled={pending} value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="all">全部物品</option>
            <option value="owned">持有中</option>
            <option value="return">退货剩余 7 天内（含今天）</option>
            <option value="warranty">保修剩余 30 天内（含今天）</option>
            <option value="past">已过退货或保修期限</option>
          </select>
        </label>
        <small>
          {attention ? `按 ${attention.on} · ${attention.time_zone} 判断` : "期限状态未载入"} · 已加载{" "}
          {items.length} 件
        </small>
        {(search || filter !== "all") && (
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={() => {
              setSearch("");
              setFilter("all");
            }}
          >
            清除筛选
          </button>
        )}
      </div>
      {items.length ? (
        <ul className="owned-item-list">
          {items.map((item) => (
            <li key={item.id}>
              <div>
                <button type="button" className="text-button" onClick={() => select(item.id)}>
                  {item.name}
                </button>
                <span className={`status ${item.ownership_state}`}>{stateLabel(item.ownership_state)}</span>
              </div>
              <small>
                {item.location_path?.join(" › ") ?? item.location ?? "未填写位置"}
                {item.return_by ? ` · 退货至 ${item.return_by}` : ""}
                {item.warranty_ends_on ? ` · 保修至 ${item.warranty_ends_on}` : ""}
              </small>
              {item.holding_cost && (
                <small>
                  持有 {item.holding_cost.days} 天 · {dailyCost(item.holding_cost)}
                </small>
              )}
              {item.purchase && (
                <small>关联购买：{String(item.purchase.raw_name ?? item.purchase.purchase_item_id)}</small>
              )}
              <small>
                退货：{deadlineLabel(deadlines.get(item.id)?.return_window)} · 保修：
                {deadlineLabel(deadlines.get(item.id)?.warranty)}
              </small>
              <small>
                {item.documents.length} 份资料 · {item.events.length} 条维护/售后记录 · 修订 {item.revision}
              </small>
              <div className="actions">
                {capabilities.has("life.save_owned_item") && (
                  <button type="button" className="secondary" onClick={() => openEditor(item)}>
                    编辑
                  </button>
                )}
                {capabilities.has("life.record_owned_item_event") && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setEventItem(item);
                      setEventNote("");
                      setEventKind("maintenance");
                      setCostId("");
                      setEventDate(new Intl.DateTimeFormat("en-CA").format(new Date()));
                    }}
                  >
                    记录事件
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : listState === "loading" ? (
        <p role="status">正在读取物品…</p>
      ) : listState === "loaded" ? (
        <p>{search.trim() || filter !== "all" ? "没有符合条件的物品。" : "还没有显式加入的物品。"}</p>
      ) : null}
      {(truncated || listState === "error") && (
        <button
          type="button"
          className="secondary"
          disabled={pending || listState === "loading"}
          onClick={() => void load(items.length > 0)}
        >
          {listState === "loading" ? "加载中…" : listState === "error" ? "重新读取" : "加载更多物品"}
        </button>
      )}
      {selected && (
        <section className="record-detail">
          <button type="button" className="secondary" onClick={() => select(null)}>
            关闭详情
          </button>
          <h3>{selected.name}</h3>
          <p>{selected.location_path?.join(" › ") ?? selected.location ?? "未填写存放位置"}</p>
          <p>
            状态：{stateLabel(selected.ownership_state)} · 修订 {selected.revision}
          </p>
          {selected.purchase && (
            <p>
              <a
                href={`?${new URLSearchParams({ tab: "record", section: "timeline", domain: "money", kind: "purchase", id: String(selected.purchase.purchase_id), record_id: String(selected.purchase.record_id) })}`}
              >
                查看原订单与凭证 · {String(selected.purchase.raw_name ?? "购买明细")}
              </a>
            </p>
          )}
          <HoldingCost item={selected} />
          <p>退货截至 {selected.return_by ?? "未记录"}</p>
          {capabilities.has("life.save_owned_item") && (
            <button type="button" onClick={() => openEditor(selected)}>
              编辑成本、退货与保修期限
            </button>
          )}
          {selected.warranty_ends_on && <p>保修至 {selected.warranty_ends_on}</p>}
          {selected.documents.map((document, index) => (
            <p key={index}>
              <a
                href={`?${new URLSearchParams({ tab: "record", section: "timeline", domain: "library", kind: "library_item", id: String(document.library_item_id), source_revision: String(document.library_revision) })}`}
              >
                {documentRoles[document.role]} · {String(document.title ?? document.library_item_id)}
              </a>
            </p>
          ))}
          <MaintenanceSummary item={selected} />
          {selected.events.length > 0 && capabilities.has("life.interval_events") && (
            <IntervalReminders
              key={selected.id + ":" + selected.revision}
              headers={headers}
              day={new Intl.DateTimeFormat("en-CA").format(new Date())}
              itemId={selected.id}
              capabilities={capabilities}
              execute={execute}
            />
          )}
          {selected.events.map((event) => (
            <p key={event.id}>
              {String(event.occurred_on)} ·{" "}
              {eventKindLabels[String(event.event_kind)] ?? String(event.event_kind)} · {event.note}
              {event.cost_amount && event.cost_currency && (
                <strong>
                  {" "}
                  · {formatMoneyAmount(event.cost_amount, event.cost_currency)} {event.cost_currency}
                </strong>
              )}
              {event.document_title && <span> · {event.document_title}</span>}{" "}
              {typeof event.id === "string" && capabilities.has("life.record_occurrence") && (
                <a href={intervalLink("owned_item_event", event.id)}>关联到「上次是什么时候」</a>
              )}
            </p>
          ))}
          <div>
            <a href={itemLink(selected.id)}>永久定位链接</a>
            {qr && <img src={qr} width="240" height="240" alt={`${selected.name} 的定位二维码`} />}
          </div>
          <small>二维码只包含物品链接；打开详情仍须本人登录并通过物品读取权限。</small>
        </section>
      )}
      {listState === "loaded" && selectedId && !selected && <p>未找到该物品，或当前账号无权读取。</p>}
      {eventItem && (
        <form className="compact-form" onSubmit={addEvent}>
          <h3>记录 {eventItem.name} 的维护或售后</h3>
          <label>
            事件
            <select
              value={eventKind}
              onChange={(event) => {
                setEventKind(event.target.value);
                setCostId("");
              }}
            >
              <option value="maintenance">维护</option>
              <option value="repair">维修</option>
              <option value="return">退货</option>
              <option value="gift">赠予</option>
              <option value="lost">遗失</option>
              <option value="dispose">处置</option>
              <option value="restore">恢复持有</option>
              <option value="note">备注</option>
            </select>
          </label>
          <label>
            发生日
            <input
              type="date"
              required
              value={eventDate}
              onChange={(event) => setEventDate(event.target.value)}
            />
          </label>
          {canLinkCost && (
            <div className="full">
              <ObjectPicker
                kind="money_entry"
                expenseOnly="anyCurrency"
                headers={headers}
                value={costId}
                label="关联已有支出（可选）"
                onChange={(option) => setCostId(option?.id ?? "")}
              />
            </div>
          )}
          <label className="full">
            说明
            <textarea required value={eventNote} onChange={(event) => setEventNote(event.target.value)} />
          </label>
          <div className="actions">
            <button disabled={pending}>{pending ? "保存中…" : "保存事件"}</button>
            <button type="button" className="secondary" onClick={() => setEventItem(undefined)}>
              取消
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
function stateLabel(value: OwnedItem["ownership_state"]) {
  return { owned: "持有", gifted: "已赠予", returned: "已退货", disposed: "已处置", lost: "遗失" }[value];
}
