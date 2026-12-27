import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Execute } from "./command-controller.js";
import type {
  TravelChecklist as Checklist,
  TravelTrip,
  TravelWorkspace,
  TravelChecklistItem,
} from "./travel-workspace.js";
import { checklistAdditions, checklistProgress } from "./trip-checklist.js";

import { CopyList } from "./CopyList.js";
import { searchKey } from "./list-tools.js";

const labels = { needed: "待准备", packed: "已备好", skipped: "无需准备" };

export function TravelChecklist({
  tripId,
  trips,
  headers,
  checklist,
  canWrite,
  execute,
  onChanged,
}: {
  tripId: string;
  trips: TravelTrip[];
  headers: HeadersInit;
  checklist: Checklist | null;
  canWrite: boolean;
  execute: Execute;
  onChanged: () => Promise<void>;
}) {
  const items = checklist?.items ?? [];
  const [draft, setDraft] = useState(""),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const [source, setSource] = useState(""),
    [loading, setLoading] = useState(false),
    [filter, setFilter] = useState("");
  const [edit, setEdit] = useState<TravelChecklistItem>();
  const [changing, setChanging] = useState<{ id: string; state: TravelChecklistItem["state"] }>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const choices = trips.filter((trip) => trip.id !== tripId);
  const progress = checklistProgress(items),
    changes = checklistAdditions(items, draft);
  const [search, setSearch] = useState("");
  const match = searchKey(search);
  const shown = items.filter(
    (row) =>
      (!filter || row.state === filter) &&
      (!match || searchKey(row.title).includes(match) || searchKey(row.note ?? "").includes(match)),
  );
  const remaining = shown.filter((row) => row.state === "needed").map((row) => row.title);
  async function save(next: TravelChecklistItem[]) {
    setPending(true);
    setError("");
    try {
      await execute(
        "travel.set_checklist",
        {
          trip_id: tripId,
          ...(checklist ? { expected_revision: checklist.revision } : {}),
          items: next.map((item) => ({
            ...item,
            id: item.id || undefined,
            note: item.note?.trim() || undefined,
          })),
          reason: "网页更新旅程清单",
        },
        `travel:checklist:${tripId}`,
      );
      await onChanged();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "清单保存失败");
      return false;
    } finally {
      setPending(false);
    }
  }
  async function reuse() {
    if (!source) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/travel/workspace?trip_id=${encodeURIComponent(source)}`, {
        headers,
        signal: controller.signal,
      });
      if (!res.ok) throw Error("读取原旅程清单失败。");
      const original = ((await res.json()) as TravelWorkspace).checklist;
      if (!original || original.trip_id !== source) throw Error("所选旅程没有清单。");
      const titles = original.items
        .filter((row) => row.state !== "skipped")
        .map((row) => row.title.replace(/[\r\n]+/gu, " "));
      if (!titles.length) throw Error("原清单没有可复用的准备事项。");
      if (!controller.signal.aborted) setDraft((old) => [old, ...titles].filter(Boolean).join("\n"));
    } catch (caught) {
      if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "清单读取失败");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  async function add(event: FormEvent) {
    event.preventDefault();
    if (changes.error || !changes.added.length) return;
    if (await save([...items, ...changes.added])) {
      setDraft("");
      setFilter("");
      setSearch("");
    }
  }
  function changeState(id: string, state: TravelChecklistItem["state"]) {
    setChanging({ id, state });
    void save(items.map((row) => (row.id === id ? { ...row, state } : row))).finally(() =>
      setChanging(undefined),
    );
  }
  async function correct(event: FormEvent) {
    event.preventDefault();
    if (!edit || !edit.title.trim()) return;
    if (await save(items.map((row) => (row.id === edit.id ? { ...edit, title: edit.title.trim() } : row))))
      setEdit(undefined);
  }
  return (
    <section className="editor-card trip-checklist" aria-label="旅程清单">
      <div className="panel-heading">
        <h3>旅程清单</h3>
        <label>
          准备进度
          <select value={filter} disabled={!!edit} onChange={(e) => setFilter(e.target.value)}>
            <option value="">全部事项</option>
            {Object.entries(labels).map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {items.length > 0 && (
        <div className="list-tools">
          <label>
            查找行李
            <input
              type="search"
              placeholder="名称或备注"
              disabled={!!edit}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <CopyList label="复制待准备名称" lines={remaining} disabled={pending} />
        </div>
      )}
      <div className="check-progress">
        {progress.total > 0 && (
          <progress aria-label="行李准备进度" max={progress.total} value={progress.packed} />
        )}
        <small>
          已备好 {progress.packed} / {progress.total} · 待准备 {progress.needed} · 无需准备 {progress.skipped}
        </small>
      </div>
      {error && (
        <p role="alert" className="inline-error">
          {error}
        </p>
      )}
      {shown.length ? (
        <ul>
          {shown.map((item) => (
            <li key={item.id}>
              {edit?.id === item.id && canWrite ? (
                <form onSubmit={correct}>
                  <label>
                    事项名称
                    <input
                      required
                      maxLength={200}
                      value={edit.title}
                      onChange={(e) => setEdit({ ...edit, title: e.target.value })}
                    />
                  </label>
                  <label>
                    清单备注
                    <textarea
                      maxLength={1000}
                      value={edit.note ?? ""}
                      onChange={(e) => setEdit({ ...edit, note: e.target.value })}
                    />
                  </label>
                  <div className="actions">
                    <button disabled={pending || !edit.title.trim()}>保存事项</button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={pending}
                      onClick={() => setEdit(undefined)}
                    >
                      取消编辑
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        aria-busy={changing?.id === item.id}
                        checked={(changing?.id === item.id ? changing.state : item.state) === "packed"}
                        disabled={!canWrite || pending || !!edit || item.state === "skipped"}
                        onChange={(e) => changeState(item.id, e.target.checked ? "packed" : "needed")}
                      />
                      {item.title}
                    </label>
                    <small>
                      {labels[item.state]}
                      {item.note ? " · " + item.note : ""}
                    </small>
                  </div>
                  {canWrite && (
                    <div className="actions">
                      <button
                        type="button"
                        className="text-button"
                        disabled={pending || !!edit}
                        onClick={() => changeState(item.id, item.state === "skipped" ? "needed" : "skipped")}
                      >
                        {item.state === "skipped" ? "恢复待准备" : "无需准备"}
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={pending || !!edit}
                        onClick={() => setEdit(item)}
                      >
                        编辑事项
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        disabled={pending || !!edit}
                        onClick={() => void save(items.filter((row) => row.id !== item.id))}
                      >
                        移除
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>
          {items.length
            ? match
              ? "没有符合搜索和准备状态的事项。"
              : "当前状态下没有事项。"
            : "清单还没有项目。"}
        </p>
      )}
      {canWrite && (
        <form onSubmit={add}>
          {choices.length > 0 && (
            <div className="attention-toolbar">
              <label>
                复用旅程清单
                <select
                  value={source}
                  disabled={pending || loading}
                  onChange={(e) => setSource(e.target.value)}
                >
                  <option value="">选择另一趟旅程</option>
                  {choices.map((trip) => (
                    <option value={trip.id} key={trip.id}>
                      {trip.title} · {trip.starts_on}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="secondary"
                disabled={!source || pending || loading}
                onClick={() => void reuse()}
              >
                填入事项
              </button>
              <small>只带入需要准备的名称，跳过无需准备项，备注和完成状态留在原旅程。</small>
            </div>
          )}
          <label>
            准备事项
            <textarea
              value={draft}
              disabled={pending || loading}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="每行一项，可粘贴 Markdown 清单，均按待准备加入"
            />
          </label>
          {draft && (
            <p role="status">
              {changes.error || `将加入 ${changes.added.length} 项，略过 ${changes.duplicates} 项重复名称。`}
            </p>
          )}
          <button disabled={pending || loading || !!edit || !!changes.error || !changes.added.length}>
            加入清单
          </button>
        </form>
      )}
    </section>
  );
}
