import { cardSchedule } from "./planning-tools.js";
import { localDay as cardDay } from "./travel-time.js";
import { intervalLink } from "./IntervalEvents.js";
import { cardExpiryNotice } from "./household-helpers.js";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ServiceCard } from "@shadow/contracts";
import type { Execute } from "./command-controller.js";

const localToday = () => cardDay();
type CardView = "all" | "active" | "inactive" | "expiring";
const statusLabel = { active: "可使用", depleted: "已用完", expired: "已到期", closed: "已关闭" };
const blankCard = () => ({
  name: "",
  merchant_name: "",
  purchase_record_id: "",
  total_units: "",
  unit_label: "次",
  started_on: localToday(),
  expires_on: "",
  note: "",
  state: "active" as "active" | "closed",
});
type PurchaseOption = {
  id: string;
  record_id: string | null;
  title: string;
  supporting: string | null;
  amount: string | null;
  currency: string | null;
};

function CardSchedule({ card, today }: { card: ServiceCard; today: string }) {
  const [days, setDays] = useState<number[]>([]);
  if (card.balance_status !== "active" || !card.expires_on) return null;
  const plan = cardSchedule(today, card.started_on, card.expires_on, card.remaining_units, days);
  if (!plan) return null;
  return (
    <details className="card-schedule">
      <summary>试排使用日 · 有效期内还剩 {plan.days} 天</summary>
      <p>
        从 {plan.first} 至 {card.expires_on}，含首尾两天。按每天用 1 {card.unit_label} 试算，不扣次数。
      </p>
      <div className="list-tools" role="group" aria-label="每周使用日">
        {Array.from("一二三四五六日", (day, i) => (
          <button
            key={day}
            type="button"
            className="secondary"
            aria-pressed={days.includes(i + 1)}
            onClick={() =>
              setDays((prev) => (prev.includes(i + 1) ? prev.filter((v) => v !== i + 1) : [...prev, i + 1]))
            }
          >
            周{day}
          </button>
        ))}
      </div>
      <p role="status">
        {!days.length
          ? "选择每周能去的日子。"
          : `可安排 ${plan.slots} 天 · ` +
            (plan.last ? `预计 ${plan.last} 用完` : `到期仍剩 ${plan.unused} ${card.unit_label}`)}
      </p>
    </details>
  );
}

export function ServiceCardsPanel({
  headers,
  capabilities,
  execute,
}: {
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  execute: Execute;
}) {
  const [cards, setCards] = useState<Array<ServiceCard & { today: string }>>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [query, setQuery] = useState(""),
    [statusFilter, setStatusFilter] = useState<CardView>("all");
  const [asOf, setAsOf] = useState<string>();
  const [selected, setSelected] = useState<ServiceCard>(),
    [editing, setEditing] = useState(false),
    [form, setForm] = useState(blankCard);
  const [useId, setUseId] = useState<string>(),
    [date, setDate] = useState(localToday()),
    [units, setUnits] = useState("1"),
    [note, setNote] = useState("");
  const [purchaseQuery, setPurchaseQuery] = useState(""),
    [purchases, setPurchases] = useState<PurchaseOption[]>([]);
  const [error, setError] = useState<string>(),
    [message, setMessage] = useState<string>(),
    [pending, setPending] = useState(false);
  const [refreshId, setRefreshId] = useState("");
  const detailSequence = useRef(0),
    listSequence = useRef(0);
  async function get<T>(path: string): Promise<T> {
    const response = await fetch(path, { headers });
    if (!response.ok) throw new Error(`读取失败（${response.status}）`);
    return response.json() as Promise<T>;
  }
  const [loadedQuery, setLoadedQuery] = useState<string>();
  const [failedQuery, setFailedQuery] = useState<string>();
  const listKey = JSON.stringify([query, statusFilter]);
  const [loadingMore, setLoadingMore] = useState(false);
  async function load(after?: string) {
    const sequence = ++listSequence.current;
    setLoadingMore(!!after);
    try {
      const params = new URLSearchParams({
        query,
        limit: "50",
        ...(after ? { after_id: after } : {}),
        ...(statusFilter === "all" ? {} : { view: statusFilter }),
      });
      const result = await get<{ items: ServiceCard[]; next_after_id: string | null; as_of: string }>(
        `/api/money/service-cards?${params}`,
      );
      if (sequence !== listSequence.current) return;
      const page = result.items.map((card) => ({
        ...card,
        today: cardDay(card.time_zone, new Date(result.as_of)),
      }));
      setCards((current) => (after ? [...current, ...page] : page));
      setCursor(result.next_after_id);
      setLoadedQuery(listKey);
      setFailedQuery(undefined);
      setError(undefined);
    } catch (error) {
      if (sequence === listSequence.current) throw error;
    } finally {
      if (sequence === listSequence.current) setLoadingMore(false);
    }
  }
  useEffect(() => {
    let active = true;
    setError(undefined);
    setFailedQuery(undefined);
    setLoadedQuery(undefined);
    setCards([]);
    setCursor(null);
    const timer = setTimeout(() => {
      void load().catch((caught) => {
        if (active) {
          setFailedQuery(listKey);
          fail(caught);
        }
      });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
      listSequence.current++;
    };
  }, [listKey, headers]);
  useEffect(() => {
    if (!editing) return;
    let active = true;
    const timer = setTimeout(() => {
      void get<{ items: PurchaseOption[] }>(
        `/api/money?${new URLSearchParams({ q: purchaseQuery, limit: "30" })}`,
      )
        .then((result) => {
          if (active) setPurchases(result.items.filter((item) => item.record_id));
        })
        .catch((value) => {
          if (active) fail(value);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [purchaseQuery, editing]);
  function fail(value: unknown) {
    setError(value instanceof Error ? value.message : "操作失败");
  }
  async function open(id: string) {
    const sequence = ++detailSequence.current;
    const result = await get<{ items: ServiceCard[]; as_of: string }>(
      `/api/money/service-cards?id=${encodeURIComponent(id)}`,
    );
    if (sequence !== detailSequence.current) return;
    setSelected(result.items[0]);
    setAsOf(result.as_of);
    setEditing(false);
    resetUse(result.items[0], result.as_of);
  }
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("focus");
    if (id) void open(id).catch(fail);
  }, []);
  function resetUse(card = selected, instant = asOf) {
    setUseId(undefined);
    setDate(cardDay(card?.time_zone, instant ? new Date(instant) : new Date()));
    setUnits("1");
    setNote("");
  }
  function edit(card?: ServiceCard) {
    detailSequence.current++;
    setRefreshId("");
    setSelected(card);
    setForm(
      card
        ? {
            name: card.name,
            merchant_name: card.merchant_name ?? "",
            purchase_record_id: card.purchase_record_id ?? "",
            total_units: String(card.total_units),
            unit_label: card.unit_label,
            started_on: card.started_on,
            expires_on: card.expires_on ?? "",
            note: card.note ?? "",
            state: card.state,
          }
        : blankCard(),
    );
    setEditing(true);
    setMessage(undefined);
    setError(undefined);
  }
  async function refreshSaved(id: string) {
    setPending(true);
    setError(undefined);
    try {
      await load();
      await open(id);
      setRefreshId("");
    } catch (value) {
      setRefreshId(id);
      fail(value);
    } finally {
      setPending(false);
    }
  }
  async function write(
    capability: "money.save_service_card" | "money.record_service_card_use",
    input: unknown,
    key: string,
  ) {
    setPending(true);
    setError(undefined);
    setMessage(undefined);
    setRefreshId("");
    try {
      const receipt = await execute(capability, input, key);
      setEditing(false);
      setSelected(undefined);
      resetUse();
      setMessage(capability === "money.save_service_card" ? "次卡已保存" : "使用记录已保存，余量已更新");
      await refreshSaved(String(receipt.actual_values.card_id));
    } catch (value) {
      fail(value);
      setPending(false);
    }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    void write(
      "money.save_service_card",
      {
        ...(selected
          ? { card_id: selected.id, expected_revision: selected.revision, reason: "更新次卡资料" }
          : {}),
        name: form.name,
        merchant_name: form.merchant_name || undefined,
        purchase_record_id: form.purchase_record_id || undefined,
        total_units: Number(form.total_units),
        unit_label: form.unit_label,
        started_on: form.started_on,
        expires_on: form.expires_on || undefined,
        time_zone: selected?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        state: form.state,
        note: form.note || undefined,
      },
      `service-card:${selected?.id ?? "new"}`,
    );
  }
  function recordUse(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    void write(
      "money.record_service_card_use",
      {
        card_id: selected.id,
        expected_revision: selected.revision,
        use_id: useId,
        occurred_on: date,
        units: Number(units),
        note: note || undefined,
        ...(useId ? { reason: "更正实际用卡记录" } : {}),
      },
      `service-card-use:${selected.id}:${useId ?? "new"}`,
    );
  }
  async function older() {
    if (!selected?.next_uses_before_id) return;
    const card = selected;
    try {
      const result = await get<{ items: ServiceCard[] }>(
        `/api/money/service-cards?${new URLSearchParams({ id: card.id, uses_before_id: card.next_uses_before_id! })}`,
      );
      const next = result.items[0];
      if (next)
        setSelected((current) =>
          current === card && current.id === next.id
            ? current.revision === next.revision
              ? { ...next, uses: [...current.uses, ...next.uses] }
              : next
            : current,
        );
    } catch (value) {
      fail(value);
    }
  }
  return (
    <section className="service-cards-panel">
      <div className="section-heading">
        <div>
          <h2>次卡与服务权益</h2>
          <p>管理理发卡、洗车卡、课时包，按实际使用扣次。</p>
        </div>
        {capabilities.has("money.save_service_card") && (
          <button disabled={pending} onClick={() => edit()}>
            新增次卡
          </button>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="success" role="status">
          {message}
        </p>
      )}
      {refreshId && (
        <button type="button" disabled={pending} onClick={() => void refreshSaved(refreshId)}>
          重新读取已保存的次卡
        </button>
      )}
      <div className="attention-toolbar">
        <label>
          查找次卡
          <input
            value={query}
            disabled={pending}
            placeholder="卡名或商家"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label>
          状态筛选
          <select
            value={statusFilter}
            disabled={pending}
            onChange={(event) => setStatusFilter(event.target.value as CardView)}
          >
            <option value="all">全部次卡</option>
            <option value="active">仅看可使用</option>
            <option value="expiring">30 天内到期</option>
            <option value="inactive">已用完 / 到期 / 关闭</option>
          </select>
        </label>
      </div>
      <div className="record-grid">
        {cards.map((card) => {
          const expiryNotice =
            card.balance_status === "active" ? cardExpiryNotice(card.expires_on, card.today) : null;
          return (
            <article className="stats-card" key={card.id}>
              <h3>{card.name}</h3>
              <p>
                剩余 <strong>{card.remaining_units}</strong> / {card.total_units} {card.unit_label}
              </p>
              <small>
                已记录使用 {card.used_units} {card.unit_label} · {statusLabel[card.balance_status]}
                {expiryNotice ? ` · ${expiryNotice}` : ""}
              </small>
              {card.expires_on && <p>有效期至 {card.expires_on}</p>}
              <button
                className="secondary"
                disabled={pending}
                onClick={() => {
                  setRefreshId("");
                  setMessage(undefined);
                  setError(undefined);
                  void open(card.id).catch(fail);
                }}
              >
                查看 / 记录使用
              </button>
            </article>
          );
        })}
      </div>
      {loadedQuery !== listKey && failedQuery !== listKey && <p role="status">正在读取次卡…</p>}
      {loadedQuery === listKey && !cards.length && <p>还没有匹配的次卡。</p>}
      {cursor && loadedQuery === listKey && (
        <button
          className="secondary"
          disabled={pending || loadingMore}
          onClick={() => void load(cursor).catch(fail)}
        >
          更多次卡
        </button>
      )}
      {editing && (
        <form className="compact-form" onSubmit={save}>
          <h3>{selected ? "编辑次卡" : "新增次卡"}</h3>
          <label>
            卡名
            <input
              required
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </label>
          <label>
            商家
            <input
              value={form.merchant_name}
              onChange={(event) => setForm({ ...form, merchant_name: event.target.value })}
            />
          </label>
          <label>
            总次数
            <input
              required
              type="number"
              min="1"
              max="1000000"
              step="1"
              value={form.total_units}
              onChange={(event) => setForm({ ...form, total_units: event.target.value })}
            />
          </label>
          <label>
            单位
            <input
              required
              maxLength={8}
              value={form.unit_label}
              onChange={(event) => setForm({ ...form, unit_label: event.target.value })}
            />
          </label>
          <label>
            开始日期
            <input
              required
              type="date"
              value={form.started_on}
              onChange={(event) => setForm({ ...form, started_on: event.target.value })}
            />
          </label>
          <label>
            有效期至（未知可留空）
            <input
              type="date"
              min={form.started_on}
              value={form.expires_on}
              onChange={(event) => setForm({ ...form, expires_on: event.target.value })}
            />
          </label>
          <label>
            搜索原购买 / 支出
            <input
              value={purchaseQuery}
              onChange={(event) => setPurchaseQuery(event.target.value)}
              placeholder="例如：理发"
            />
          </label>
          <label>
            关联原记录
            <select
              value={form.purchase_record_id}
              onChange={(event) => setForm({ ...form, purchase_record_id: event.target.value })}
            >
              <option value="">不关联</option>
              {form.purchase_record_id &&
                !purchases.some((item) => item.record_id === form.purchase_record_id) && (
                  <option value={form.purchase_record_id}>保留当前关联</option>
                )}
              {purchases.map((item) => (
                <option key={item.id} value={item.record_id!}>
                  {item.title} · {item.supporting} · {item.amount} {item.currency}
                </option>
              ))}
            </select>
          </label>
          <label>
            状态
            <select
              value={form.state}
              onChange={(event) => setForm({ ...form, state: event.target.value as "active" | "closed" })}
            >
              <option value="active">启用</option>
              <option value="closed">关闭</option>
            </select>
          </label>
          <label>
            备注
            <textarea
              value={form.note}
              onChange={(event) => setForm({ ...form, note: event.target.value })}
            />
          </label>
          <p className="full">总次数按购买的服务填写；已经使用的次数在保存后单独记录。</p>
          <button disabled={pending}>{pending ? "保存中…" : "保存次卡"}</button>
          <button type="button" className="secondary" disabled={pending} onClick={() => setEditing(false)}>
            取消
          </button>
        </form>
      )}
      {selected && !editing && (
        <article className="editor-card service-card-detail">
          <h3>{selected.name}</h3>
          <p>
            {selected.merchant_name} · {statusLabel[selected.balance_status]} · 剩余{" "}
            {selected.remaining_units} {selected.unit_label}
          </p>
          <p>
            开始：{selected.started_on} · 有效期：{selected.expires_on ?? "未记录"}
          </p>
          {selected.note && <p>{selected.note}</p>}
          {asOf && (
            <CardSchedule
              key={selected.id}
              card={selected}
              today={cardDay(selected.time_zone, new Date(asOf))}
            />
          )}
          {selected.purchase_record_id && (
            <a
              href={`?${new URLSearchParams({ tab: "record", section: "timeline", domain: "money", kind: "money_entry", id: selected.purchase_record_id })}`}
            >
              查看关联购买 / 支出
            </a>
          )}
          {capabilities.has("money.save_service_card") && (
            <button className="secondary" disabled={pending} onClick={() => edit(selected)}>
              编辑次卡
            </button>
          )}
          {capabilities.has("money.record_service_card_use") && (selected.state === "active" || useId) && (
            <form className="compact-form" onSubmit={recordUse}>
              <h3>{useId ? "更正使用记录" : "记录实际使用"}</h3>
              <label>
                使用日期
                <input
                  required
                  type="date"
                  min={selected.started_on}
                  max={cardDay(selected.time_zone)}
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
              <label>
                使用{selected.unit_label}数
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={units}
                  onChange={(event) => setUnits(event.target.value)}
                />
              </label>
              <label>
                备注
                <input value={note} onChange={(event) => setNote(event.target.value)} />
              </label>
              <button disabled={pending}>{pending ? "保存中…" : useId ? "保存更正" : "记录使用"}</button>
              {useId && (
                <button type="button" className="secondary" disabled={pending} onClick={() => resetUse()}>
                  取消更正
                </button>
              )}
            </form>
          )}
          <h4>使用明细</h4>
          {!selected.uses.length && <p>暂无使用记录。</p>}
          {selected.uses.map((use) => (
            <div className="stats-card" key={use.id}>
              <p>
                {use.occurred_on} · {use.units} {selected.unit_label} ·{" "}
                {use.state === "voided" ? "已撤销" : "已使用"}
              </p>
              {use.state === "active" && capabilities.has("life.record_occurrence") && (
                <a href={intervalLink("service_card_use", use.id)}>关联到「上次是什么时候」</a>
              )}
              {use.note && <p>{use.note}</p>}
              {capabilities.has("money.record_service_card_use") && (
                <div className="actions">
                  <button
                    className="secondary"
                    disabled={pending}
                    onClick={() => {
                      setUseId(use.id);
                      setDate(use.occurred_on);
                      setUnits(String(use.units));
                      setNote(use.note ?? "");
                    }}
                  >
                    {use.state === "voided" ? "恢复 / 更正" : "更正"}
                  </button>
                  {use.state === "active" && (
                    <button
                      className="secondary"
                      disabled={pending}
                      onClick={() =>
                        void write(
                          "money.record_service_card_use",
                          {
                            card_id: selected.id,
                            expected_revision: selected.revision,
                            use_id: use.id,
                            occurred_on: use.occurred_on,
                            units: use.units,
                            state: "voided",
                            note: use.note ?? undefined,
                            reason: "撤销误记的用卡",
                          },
                          `service-card-void:${use.id}`,
                        )
                      }
                    >
                      撤销误扣
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
          {selected.next_uses_before_id && (
            <button className="secondary" disabled={pending} onClick={() => void older()}>
              更早使用记录
            </button>
          )}
        </article>
      )}
    </section>
  );
}
