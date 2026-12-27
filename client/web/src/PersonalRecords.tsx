import { loadAssetUrl } from "./asset-url.js";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { positiveDecimal, type merchantDishProfileSchema, type WriteCapabilityName } from "@shadow/contracts";
import definitions from "../../features/personal-records.json";
import type { Execute } from "./command-controller.js";
import { editableTime, parseEditableTime } from "./travel-time.js";
import { EpisodeProgress, EpisodeSummary } from "./EpisodeProgress.js";
import { episodePoints, pointDrafts, type Episode, type PointDraft } from "./episodes.js";
import { offlineGaps } from "./offline-gaps.js";
import { DiaryReferences, type DiaryReference } from "./DiaryReferences.js";
import { ObjectPicker } from "./ObjectPicker.js";

type Field = { key: string; label: string; type: string; initial?: string; choices?: Record<string, string> };
type Action = {
  title: string;
  cap: string;
  fields: Field[];
  path?: string;
  nextParam?: string;
  rows?: string;
  pick?: Record<string, string>;
  edit?: { cap: string; title: string };
};
type Group = { title: string; actions: Action[] };
type Row = Record<string, any>;
const groups = definitions as unknown as Group[];
const labels: Record<string, string> = {
  ...Object.fromEntries(
    groups.flatMap((g) => g.actions.flatMap((a) => a.fields.map((f) => [f.key, f.label]))),
  ),
  date: "日期",
  raw_name: "原名",
  minutes_per_km: "分钟/公里",
  duration_minutes: "时长（分钟）",
  rpe: "主观用力",
  heart_rate_avg: "平均心率",
  distance_km: "公里",
  sleep_minutes: "主睡眠分钟",
  records: "正式支出明细",
  basis: "核对依据",
  occurred_at: "交易时刻",
  payment_method: "支付渠道",
  counterparty: "交易对方",
  import_ids: "导入凭据",
  order_ids: "订单凭据",
  record_id: "消费记录",
  received: "已到账",
  remaining: "差额",
  quote: "原文",
  local_day: "日期",
  group: "训练分组",
  path: "位置",
  name: "名称",
  kind: "来源",
  relation: "关联",
  printed_fare: "票面金额",
  confirmation_code: "订票编号",
  service_number: "车次",
  origin: "发站",
  destination: "到站",
  value: "结果",
  reference: "报告参考范围",
  report_title: "报告",
  provenance: "食品出处",
  refunds: "可分配的退款",
  amount: "金额",
  available: "可用",
  allocated: "已分配",
  wake_date: "醒来日",
  samples: "有睡眠数据",
  days: "天数",
  missing: "缺测",
  average_minutes: "平均分钟",
  starts_at: "发车时刻",
  source_name: "来源名称",
  body: "日记",
  supporting: "详情",
  starts_on: "开始日期",
  occurred_on: "发生日期",
  happened_on: "日期",
  serving_amount: "标准份量",
  serving_unit: "标准单位",
  nutrients: "营养",
  evidence: "出处",
  capture_ids: "采集记录",
  external_id: "外部来源",
};
const values: Record<string, string> = {
  same_day_amount: "同日同额，需核对",
  same_time_amount: "同一时刻同额，需核对",
  rest: "明确休息",
  evening: "晚间训练",
  other: "其他",
  unknown: "未知",
  elapsed: "总用时",
  moving: "移动用时",
  linked: "已关联",
  suspected_duplicate: "疑似重复",
  order_conflict: "订单有冲突",
  manual: "手工补记",
  app_usage: "设备使用",
  mail: "邮件",
  source: "材料",
  import_candidate: "导入候选",
  android_order: "安卓订单",
};
const date = (n = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return new Intl.DateTimeFormat("sv-SE").format(d);
};
const initial = (f: Field) =>
  f.initial === "today"
    ? date()
    : f.initial === "week"
      ? date(-6)
      : f.initial === "zone"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : (f.initial ?? "");
const hints: Record<string, string> = {
  allocations: "每行填写 退款编号 分配金额",
  evidence: "输入出处说明，或 menu_photo 照片编号，或 meal_intake 餐次编号 摄入编号",
};
function encodeField(f: Field, s: string): unknown {
  if (f.type === "int") return Number(s);
  if (f.type === "seconds") return Math.round(Number(s) * 1000);
  if (f.type === "bool") return s === "true";
  if (f.type === "instant") return new Date(s).toISOString();
  if (f.type === "evidence") {
    const [kind, a, b] = s.split(/\s+/u);
    if (kind === "menu_photo") return { kind, library_item_id: a };
    if (kind === "meal_intake") return { kind, meal_id: a, intake_id: b };
    return { kind: "note", note: s };
  }
  if (f.type === "allocations")
    return s
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [a, b, ...rest] = line.trim().split(/\s+/u);
        if (rest.length || !positiveDecimal.safeParse(b).success)
          throw Error("每笔分配金额须填写大于零的有效小数。");
        return { refund_entry_id: a, amount: b };
      });
  return s;
}
function fill(key: string, val: any, zone?: string) {
  if (val == null) return "";
  if (key.endsWith("_ms")) return String(val / 1000);
  if (key === "allocations")
    return val
      .filter((v: Row) => Number(v.allocated) > 0)
      .map((v: Row) => v.refund_entry_id + " " + v.allocated)
      .join("\n");
  if (key === "started_at" || key === "ended_at")
    return editableTime(val, zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  return String(val);
}
const show = (v: any): string =>
  Array.isArray(v)
    ? v.map(show).join(" · ")
    : typeof v === "object" && v
      ? Object.entries(v)
          .filter(([, x]) => x != null)
          .map(([k, x]) => (labels[k] ?? k) + " " + show(x))
          .join("，")
      : (values[String(v)] ?? String(v));
function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function AudioClip({ row, headers }: { row: Row; headers: HeadersInit }) {
  const [url, setUrl] = useState(""),
    [error, setError] = useState("");
  const [requested, setRequested] = useState(false);
  useEffect(() => {
    if (!requested) return;
    return loadAssetUrl(
      "/api/assets/" + encodeURIComponent(row.asset_version_id),
      headers,
      (url) => setUrl(url),
      () => {
        setRequested(false);
        setError("原声读取失败，点击重试");
      },
    );
  }, [requested, row.asset_version_id, headers]);
  return url ? (
    <audio
      controls
      autoPlay
      src={url + "#t=" + row.start_ms / 1000 + "," + row.end_ms / 1000}
      onTimeUpdate={(e) => {
        if (e.currentTarget.currentTime >= row.end_ms / 1000) e.currentTarget.pause();
      }}
    />
  ) : (
    <button type="button" disabled={requested || !row.asset_version_id} onClick={() => setRequested(true)}>
      {requested ? "正在读取原声…" : error || (!row.asset_version_id ? "原声不可用" : "播放选段")}
    </button>
  );
}
export function PersonalRecords({
  headers,
  execute,
  capabilities,
  sections,
  mealDay,
  onMealRecorded,
}: {
  mealDay?: string;
  onMealRecorded?: () => void;
  sections?: string[];
  headers: HeadersInit;
  execute: Execute;
  capabilities: ReadonlySet<string>;
}) {
  const link = new URLSearchParams(location.search).get("container");
  const available = groups.filter(
    (g) => (!sections || sections.includes(g.title)) && g.actions.some((a) => capabilities.has(a.cap)),
  );
  const episodes = location.hash === "#episodes" && !!sections?.includes("不适发作");
  const [group, setGroup] = useState(link ? "收纳位置" : episodes ? "不适发作" : ""),
    [tab, setTab] = useState(0),
    [open, setOpen] = useState(!!link || episodes);
  const [form, setForm] = useState<Record<string, string>>(link ? { container_id: link } : {}),
    [data, setData] = useState<Row>(),
    [rows, setRows] = useState<Row[]>([]),
    [next, setNext] = useState<Row>();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [qr, setQr] = useState(""),
    [selected, setSelected] = useState<string[]>([]);
  const [picked, setPicked] = useState<Row>();
  const [progress, setProgress] = useState<PointDraft[]>([]);
  const [diaryRefs, setDiaryRefs] = useState<DiaryReference[]>([]);
  const serial = useRef(0);
  const openedLink = useRef(false);
  const actions =
      (available.find((g) => g.title === group) ?? available[0])?.actions.filter((a) =>
        capabilities.has(a.cap),
      ) ?? [],
    active = actions[tab] ?? actions[0];
  function reset() {
    serial.current++;
    setBusy(false);
    setData(undefined);
    setRows([]);
    setNext(undefined);
    setSelected([]);
    setQr("");
    setMessage("");
  }
  function field(k: string, v: string) {
    if (active?.path && active.fields.some((f) => f.key === k)) reset();
    setForm((current) => ({ ...current, [k]: v }));
  }
  function openAction(cap: string, patch: Record<string, string>, record?: Row) {
    const index = actions.findIndex((action) => action.cap === cap);
    if (index < 0) return;
    reset();
    setTab(index);
    setForm((current) => ({ ...current, ...patch }));
    setPicked(record);
  }
  function rowFields(action: Action, row: Row): Record<string, string> {
    const zone =
      action.cap === "life.offline_day"
        ? data?.query.time_zone
        : action.cap === "health.episodes"
          ? row.time_zone
          : undefined;
    const patch = Object.fromEntries(
      Object.entries(action.pick ?? {})
        .filter(([key]) => key !== "refs" && key !== "points")
        .map(([key, source]) => [key, fill(key, row[source], zone)]),
    );
    if (zone) patch.time_zone = zone;
    return patch;
  }
  function editRow(action: Action, row: Row) {
    if (action.cap === "health.episodes") setProgress(pointDrafts(row as Episode));
    if (action.cap === "travel.diary") setDiaryRefs(row.refs ?? []);
    if (action.edit?.cap === "life.record_meal") {
      openAction(action.edit.cap, { ...rowFields(action, row), amount_g: "", use_portion: "true" }, row);
    } else if (action.edit)
      openAction(
        action.edit.cap,
        { id: "", expected_revision: "", ...rowFields(action, row) },
        ["life.offline_day", "health.episodes"].includes(action.cap) ? row : undefined,
      );
  }
  function pick(a: Action, r: Row) {
    const patch = rowFields(a, r);
    if (a.cap === "travel.diary") setDiaryRefs(r.refs ?? []);
    if (a.cap === "life.merchant_menu") {
      patch.amount_g = "";
      patch.use_portion = "true";
    }
    if (a.fields.some((f) => f.key in patch && patch[f.key] !== fieldValue(a, f))) reset();
    setForm((p) => ({ ...p, ...patch }));
    if (a.cap === "life.offline_day" || a.cap === "life.merchant_menu") setPicked(r);
    setMessage("已选中 " + (r.title ?? r.name ?? r.label ?? r.raw_name ?? r.date ?? r.id));
  }
  const portion: ReturnType<typeof merchantDishProfileSchema.parse>["portion"] =
    picked?.id === form.food_ref_id?.trim() && picked?.dish === form.dish?.trim()
      ? picked?.profile?.portion
      : undefined;
  function fieldValue(action: Action, f: Field): string {
    const fallback = action.path
      ? data?.query[f.key]
      : action.cap === "life.record_meal" && f.key === "occurred_on"
        ? mealDay
        : undefined;
    return form[f.key] ?? fallback ?? initial(f);
  }
  function build(a: Action) {
    const payload: Row = {};
    for (const f of a.fields) {
      if (f.type === "points") {
        payload.points = episodePoints(
          progress,
          form.time_zone?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone,
        );
        continue;
      }
      if (f.type === "refs") {
        payload[f.key] = diaryRefs.map(({ kind, id }) => ({ kind, id }));
        continue;
      }
      const value = fieldValue(a, f).trim();
      if (!value) continue;
      if (["life.save_offline_interval", "health.save_episode"].includes(a.cap) && f.type === "instant") {
        const zone = form.time_zone?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone;
        payload[f.key] = parseEditableTime(value, zone, picked?.[f.key]);
      } else payload[f.key] = encodeField(f, value);
    }
    if (a.cap === "life.place_item" && !payload.container_id) payload.container_id = null;
    if (a.cap === "life.record_meal") {
      const { dish, food_ref_id, amount_g, ...meal } = payload;
      const serving = amount_g
        ? { amount_g, estimate: true, evidence_note: "本次用餐估重" }
        : portion && form.use_portion === "true"
          ? {
              ...portion.nutrients,
              quantity: portion.quantity,
              unit: portion.unit,
              amount_g: portion.grams,
              provenance: "reference_snapshot",
              estimate: portion.estimated,
              evidence_note: `按菜品档案第${picked?.revision}版的常用份量。依据：${portion.basis}`.slice(
                0,
                500,
              ),
            }
          : {};
      return { ...meal, items: [{ name: dish, food_ref_id, ...serving }] };
    }
    return payload;
  }
  async function run(a: Action, more?: Row) {
    const id = ++serial.current;
    setBusy(true);
    setMessage("");
    try {
      const payload = build(a);
      if (a.path) {
        const params = new URLSearchParams({
            ...payload,
            ...more,
            ...(a.cap === "life.merchant_menu" ? { with_profiles: "1" } : {}),
          }),
          r = await fetch(a.path + "?" + params, { headers });
        if (!r.ok) throw Error((await r.json()).message ?? "读取失败");
        const d = await r.json();
        if (serial.current !== id) return;
        const list: Row[] = a.rows === "ticket" ? [d] : (d[a.rows ?? "items"] ?? []);
        setData({ ...d, query: payload });
        setRows((prev) => (more ? [...prev, ...list] : list));
        if (!more) setSelected([]);
        setNext(
          d.next_cursor
            ? { cursor: d.next_cursor }
            : d.next_offset != null
              ? { offset: d.next_offset }
              : typeof d.next === "string"
                ? { [a.nextParam ?? "after_id"]: d.next }
                : d.next && typeof d.next === "object"
                  ? d.next
                  : (a.rows === "containers" ? d.more_containers : d.more_items)
                    ? { offset: Number(more?.offset ?? 0) + list.length }
                    : undefined,
        );
        if (!list.length) setMessage("没有匹配的记录");
      } else {
        const receipt = await execute(a.cap as WriteCapabilityName, payload, "personal:" + a.cap);
        if (a.cap === "life.record_meal") onMealRecorded?.();
        if (serial.current !== id) return;
        if (a.cap === "health.save_episode") {
          setProgress([]);
          setForm({});
          setPicked(undefined);
          setMessage("已保存发作记录。");
          return;
        }
        if (a.cap === "travel.save_diary_entry") setDiaryRefs([]);
        setMessage("已保存 · " + receipt.resources.map((r) => r.id).join("、"));
        setForm((current) => {
          const next: Record<string, string> = { ...current, id: "", case_id: "", expected_revision: "" };
          if (a.cap === "life.record_meal" && current.occurred_on === payload.occurred_on)
            delete next.occurred_on;
          return next;
        });
      }
    } catch (e) {
      if (serial.current === id) setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      if (serial.current === id) setBusy(false);
    }
  }
  async function book(r: Row, existing?: Row) {
    try {
      setBusy(true);
      const input = {
        reservation_type: "rail",
        title: [r.service_number, r.origin, r.destination].filter(Boolean).join(" ") || "铁路预订",
        state: "confirmed",
        visibility: "private",
        ...Object.fromEntries(
          ["confirmation_code", "starts_at", "origin", "destination", "service_number"]
            .filter((k) => r[k])
            .map((k) => [k, r[k]]),
        ),
        source: {
          kind: "text",
          external_id: `library:${r.library_item_id}:r${r.library_revision}`,
          captured_on: date(),
          original_text: r.quote,
        },
      };
      await execute(
        existing ? "travel.correct_reservation" : "travel.add_reservation",
        existing
          ? {
              ...input,
              reservation_id: existing.id,
              expected_revision: existing.revision,
              reason: "按铁路确认单更正",
            }
          : { ...input, trip_id: form.trip_id },
        "rail-ticket:" + r.library_item_id,
      );
      await run(active!);
      setMessage("预订已保存");
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function exportDiary(row: Row) {
    try {
      const refs = [];
      for (const ref of row.refs) {
        const copy = { ...ref };
        if (ref.asset_version_id) {
          const r = await fetch("/api/assets/" + ref.asset_version_id, { headers });
          if (!r.ok) throw Error("原件不可导出");
          const blob = await r.blob();
          copy.data = await new Promise((ok, fail) => {
            const reader = new FileReader();
            reader.onload = () => ok(reader.result);
            reader.onerror = fail;
            reader.readAsDataURL(blob);
          });
        }
        refs.push(copy);
      }
      download(
        "旅行小记-" + row.local_day + ".json",
        new Blob([JSON.stringify({ ...row, refs }, null, 2)], { type: "application/json" }),
      );
    } catch (e) {
      setMessage(String(e));
    }
  }
  useEffect(() => {
    if (
      !openedLink.current &&
      active &&
      ((link && active.cap === "life.containers") || (episodes && active.cap === "health.episodes"))
    ) {
      openedLink.current = true;
      void run(active);
    }
  }, [link, episodes, active]);
  if (!active) return null;
  const recordingSeconds =
    active.cap === "life.save_clip" && picked && picked.id === form.segment_id
      ? Math.floor((Date.parse(picked.ended_at) - Date.parse(picked.started_at)) / 1000)
      : 0;
  const refunds: Row[] =
    active.cap === "money.save_return_case" && picked?.id === form.case_id ? (picked?.refunds ?? []) : [];
  const amounts = new Map(
    (form.allocations ?? "")
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split(/\s+/u) as [string, string]),
  );
  const gaps =
    active.cap === "life.offline_day" && data?.query.date && data.query.time_zone
      ? offlineGaps(data.query.date, data.query.time_zone, rows, !next)
      : [];
  return (
    <details
      id={episodes ? "episodes" : undefined}
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>{sections?.join("、") ?? "生活记录与复盘"}</summary>
      {open && (
        <section className="compact-form personal-records-form">
          <label>
            方向
            <select
              aria-label="方向"
              value={group || available[0]?.title}
              onChange={(e) => {
                reset();
                setGroup(e.target.value);
                setTab(0);
                setForm({});
                setPicked(undefined);
                setProgress([]);
                setDiaryRefs([]);
              }}
            >
              {available.map((g) => (
                <option key={g.title}>{g.title}</option>
              ))}
            </select>
          </label>
          <label>
            操作
            <select
              aria-label="操作"
              value={tab}
              onChange={(e) => {
                reset();
                setTab(Number(e.target.value));
              }}
            >
              {actions.map((a, i) => (
                <option key={a.title} value={i}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
          {active.fields.map((f) => {
            if (f.type === "points")
              return <EpisodeProgress key={f.key} rows={progress} change={setProgress} disabled={busy} />;
            if (active.cap === "health.save_episode" && f.key === "id")
              return form.id ? <p key="editing">正在补充所选发作记录</p> : null;
            if (active.cap === "health.save_episode" && f.key === "expected_revision") return null;
            if (f.type === "refs")
              return (
                <DiaryReferences
                  key={f.key}
                  headers={headers}
                  trip={form.trip_id ?? ""}
                  day={form.local_day ?? date()}
                  libraryRead={capabilities.has("library.records")}
                  value={diaryRefs}
                  onChange={setDiaryRefs}
                />
              );
            if (
              (active.cap === "travel.diary" || active.cap === "travel.save_diary_entry") &&
              f.key === "trip_id"
            )
              return form.id && active.cap === "travel.save_diary_entry" ? (
                <p key={f.key}>正在编辑所选小记</p>
              ) : (
                <ObjectPicker
                  key={f.key}
                  kind="trip"
                  headers={headers}
                  label="查找旅程"
                  value={form.trip_id ?? ""}
                  optional={false}
                  onChange={(option) => {
                    if (option?.id !== form.trip_id) {
                      field(f.key, option?.id ?? "");
                      setDiaryRefs([]);
                    }
                  }}
                />
              );
            if (active.cap === "travel.save_diary_entry" && (f.key === "id" || f.key === "expected_revision"))
              return null;
            if (f.key === "allocations" && refunds.length)
              return (
                <fieldset key={f.key}>
                  <legend>{f.label}</legend>
                  {refunds.map((refund) => (
                    <label key={refund.refund_entry_id}>
                      已到账 {refund.amount} · 本项可分配 {refund.available} {form.currency}
                      <input
                        type="text"
                        inputMode="decimal"
                        value={amounts.get(refund.refund_entry_id) ?? ""}
                        onChange={(e) => {
                          if (e.target.value) amounts.set(refund.refund_entry_id, e.target.value);
                          else amounts.delete(refund.refund_entry_id);
                          field(f.key, [...amounts].map(([id, amount]) => `${id} ${amount}`).join("\n"));
                        }}
                      />
                    </label>
                  ))}
                </fieldset>
              );
            if (recordingSeconds > 0 && ["start_ms", "end_ms"].includes(f.key))
              return (
                <label key={f.key}>
                  {f.label} <output>{form[f.key] ?? "0"} 秒</output>
                  <input
                    type="range"
                    min={0}
                    max={recordingSeconds}
                    step="0.1"
                    value={form[f.key] ?? 0}
                    onChange={(e) => field(f.key, e.target.value)}
                  />
                </label>
              );
            if (
              (f.key === "purchase_item_id" && picked && picked.purchase_item_id === form[f.key]) ||
              (f.key === "segment_id" && recordingSeconds > 0)
            )
              return (
                <p key={f.key}>
                  {f.label} · {picked?.name ?? picked?.title ?? picked?.raw_name}
                </p>
              );
            return (
              <label key={f.key}>
                {f.label}
                {f.type === "choice" || f.type === "bool" ? (
                  <select
                    aria-label={f.label}
                    value={fieldValue(active, f)}
                    onChange={(e) => field(f.key, e.target.value)}
                  >
                    <option value="">请选择</option>
                    {Object.entries(f.choices ?? { true: "是", false: "否" }).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                ) : hints[f.type] || f.type === "long" ? (
                  <textarea
                    value={fieldValue(active, f)}
                    placeholder={hints[f.type]}
                    onChange={(e) => field(f.key, e.target.value)}
                  />
                ) : (
                  <input
                    type={
                      f.type === "date"
                        ? "date"
                        : f.type === "instant"
                          ? "datetime-local"
                          : ["int", "seconds", "decimal"].includes(f.type)
                            ? "number"
                            : "text"
                    }
                    step="any"
                    value={fieldValue(active, f)}
                    onChange={(e) => field(f.key, e.target.value)}
                  />
                )}
              </label>
            );
          })}
          {active.cap === "life.record_meal" && portion && !form.amount_g?.trim() && (
            <label>
              <input
                type="checkbox"
                checked={form.use_portion === "true"}
                onChange={(e) => field("use_portion", String(e.target.checked))}
              />
              按档案记 {portion.quantity} {portion.unit}
              {portion.grams ? `（${portion.estimated ? "约 " : ""}${portion.grams} 克）` : ""}，带入已知营养
            </label>
          )}
          <div>
            <button
              type="button"
              disabled={busy || (recordingSeconds > 0 && Number(form.end_ms) <= Number(form.start_ms))}
              onClick={() => void run(active)}
            >
              {busy ? "处理中…" : active.path ? "查询" : active.title}
            </button>{" "}
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => {
                setForm({});
                setPicked(undefined);
                setProgress([]);
                setDiaryRefs([]);
                reset();
              }}
            >
              清空选择
            </button>
          </div>
          {message && <p role="status">{message}</p>}
          {data?.coverage === "unknown_outside_observations" && (
            <p>已记录 {data.active_minutes} 分钟 · 其余时段覆盖未知</p>
          )}
          {data &&
            capabilities.has("life.save_offline_interval") &&
            gaps.map(({ start, end }) => {
              const time = (value: number) =>
                editableTime(new Date(value).toISOString(), data.query.time_zone);
              return (
                <button
                  key={start}
                  type="button"
                  className="secondary"
                  onClick={() =>
                    openAction(
                      "life.save_offline_interval",
                      {
                        id: "",
                        expected_revision: "",
                        title: "",
                        started_at: time(start),
                        ended_at: time(end),
                        time_zone: data.query.time_zone,
                      },
                      { started_at: new Date(start).toISOString(), ended_at: new Date(end).toISOString() },
                    )
                  }
                >
                  补记 {time(start).replace("T", " ")} – {time(end).replace("T", " ")}
                </button>
              );
            })}
          {data?.confirmed_expenses !== undefined && (
            <p>
              正式支出 {data.confirmed_expenses} 笔，合计 {data.gross_amount} {data.currency}。同日同额的{" "}
              {data.candidate_groups} 组仍计入合计。
            </p>
          )}
          {data?.evening && (
            <p>
              晚间训练 {show(data.evening)}；休息日 {show(data.rest)}
            </p>
          )}
          {rows.map((r, i) => (
            <article key={r.id ?? r.date ?? i}>
              {active.cap === "health.episodes" ? (
                <EpisodeSummary row={r as Episode} />
              ) : (
                <dl>
                  {Object.entries(r)
                    .filter(
                      ([k, v]) =>
                        v != null &&
                        k in labels &&
                        k !== "expected_revision" &&
                        k !== "time_zone" &&
                        typeof v !== "boolean" &&
                        (!Array.isArray(v) || v.length > 0),
                    )
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt>{labels[k]}</dt>
                        <dd>{show(v)}</dd>
                      </div>
                    ))}
                </dl>
              )}
              {active.cap !== "health.episodes" && active.pick && r.editable !== false && (
                <button type="button" onClick={() => pick(active, r)}>
                  选择这条记录
                </button>
              )}
              {active.edit && capabilities.has(active.edit.cap) && r.editable !== false && (
                <button type="button" onClick={() => editRow(active, r)}>
                  {active.edit.title}
                </button>
              )}
              {active.cap === "life.purchase_prices" && capabilities.has("money.save_return_case") && (
                <button
                  type="button"
                  onClick={() =>
                    openAction(
                      "money.save_return_case",
                      {
                        purchase_item_id: r.id,
                        currency: r.currency,
                        expected_amount: "",
                        returned_on: "",
                        allocations: "",
                        note: "",
                        case_id: "",
                        expected_revision: "",
                      },
                      { ...r, purchase_item_id: r.id },
                    )
                  }
                >
                  为 {r.raw_name ?? "该购买行"} 建售后
                </button>
              )}
              {active.cap === "money.return_cases" && capabilities.has("money.save_return_case") && (
                <button
                  type="button"
                  onClick={() =>
                    openAction(
                      "money.save_return_case",
                      Object.fromEntries(
                        Object.entries(active.pick ?? {}).map(([key, source]) => [key, fill(key, r[source])]),
                      ),
                      r,
                    )
                  }
                >
                  查看并分配到账退款
                </button>
              )}
              {active.cap === "life.capture_workspace" &&
                r.audio_available &&
                capabilities.has("life.save_clip") && (
                  <button
                    type="button"
                    onClick={() =>
                      openAction(
                        "life.save_clip",
                        {
                          segment_id: r.id,
                          title: r.title,
                          start_ms: "0",
                          end_ms: String(
                            Math.min(
                              12,
                              Math.floor((Date.parse(r.ended_at) - Date.parse(r.started_at)) / 1000),
                            ),
                          ),
                          id: "",
                          expected_revision: "",
                        },
                        r,
                      )
                    }
                  >
                    选取录音片段
                  </button>
                )}
              {active.cap === "health.lab_results" && (
                <>
                  <a href={"?tab=library&section=browse&item=" + encodeURIComponent(r.report_id)}>
                    查看原报告 · 第 {r.page} 页
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      field("left_id", r.id);
                      setMessage("已选第一项");
                    }}
                  >
                    选为第一项
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      field("right_id", r.id);
                      setMessage("已选第二项");
                    }}
                  >
                    选为第二项
                  </button>
                </>
              )}
              {active.cap === "health.evening_sleep" && (
                <>
                  {[...(r.workouts ?? []), ...(r.sleep_id ? [{ id: r.sleep_id }] : [])].map((fact: Row) => (
                    <a
                      key={fact.id}
                      href={
                        "?tab=record&section=timeline&domain=health&kind=" +
                        (fact.id === r.sleep_id ? "sleep_session" : "workout_session") +
                        "&id=" +
                        encodeURIComponent(fact.id)
                      }
                    >
                      {fact.id === r.sleep_id ? "查看主睡眠" : "查看训练"}
                    </a>
                  ))}
                </>
              )}
              {active.cap === "health.episodes" && (
                <label>
                  <input
                    type="checkbox"
                    checked={selected.includes(r.id)}
                    onChange={() =>
                      setSelected((prev) =>
                        prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id],
                      )
                    }
                  />
                  加入导出
                </label>
              )}
              {active.cap === "life.clips" && (
                <AudioClip key={r.asset_version_id} headers={headers} row={r} />
              )}
              {active.cap === "travel.diary" && (
                <button type="button" onClick={() => void exportDiary(r)}>
                  导出此篇及所选原件
                </button>
              )}
              {active.cap === "life.containers" && active.rows === "containers" && (
                <button
                  type="button"
                  onClick={async () => {
                    const u = new URL(location.pathname, location.origin);
                    u.searchParams.set("tab", "record");
                    u.searchParams.set("section", "timeline");
                    u.searchParams.set("container", r.id);
                    setQr(await QRCode.toDataURL(u.href, { width: 240 }));
                  }}
                >
                  显示容器二维码
                </button>
              )}
              {active.cap === "travel.rail_ticket" &&
                (r.matched.length ? (
                  r.matched.map((b: Row) => (
                    <button
                      key={b.id}
                      disabled={busy || !capabilities.has("travel.correct_reservation")}
                      onClick={() => void book(r, b)}
                    >
                      更正 {b.title}
                    </button>
                  ))
                ) : (
                  <button
                    disabled={busy || !r.service_number || !capabilities.has("travel.add_reservation")}
                    onClick={() => void book(r)}
                  >
                    保存为私人铁路预订
                  </button>
                ))}
            </article>
          ))}
          {selected.length > 0 && (
            <button
              onClick={() =>
                download(
                  "发作摘要.json",
                  new Blob(
                    [
                      JSON.stringify(
                        rows.filter((r) => selected.includes(r.id)),
                        null,
                        2,
                      ),
                    ],
                    { type: "application/json" },
                  ),
                )
              }
            >
              导出选中的 {selected.length} 条
            </button>
          )}
          {qr && <img src={qr} alt="容器二维码" />}
          {next && (
            <button disabled={busy} onClick={() => void run(active, next)}>
              下一页
            </button>
          )}
        </section>
      )}
    </details>
  );
}
