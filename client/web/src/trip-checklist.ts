import type { TravelChecklistItem } from "./travel-workspace.js";

import { packingTitle, searchKey } from "./list-tools.js";

export function checklistAdditions(items: readonly TravelChecklistItem[], draft: string) {
  const seen = new Set(items.map((item) => searchKey(item.title)));
  const added: TravelChecklistItem[] = [];
  let duplicates = 0;
  for (const raw of draft.split(/\r?\n/u)) {
    const title = packingTitle(raw);
    if (!title) continue;
    const value = searchKey(title);
    if (seen.has(value)) {
      duplicates++;
      continue;
    }
    seen.add(value);
    added.push({ id: "", title, note: null, state: "needed" });
  }
  const error =
    items.length + added.length > 200
      ? "每趟旅程最多 200 项，请精简后再加入。"
      : added.some((item) => item.title.length > 200)
        ? "每项最多 200 个字符。"
        : "";
  return { added, duplicates, error };
}

export function checklistProgress(items: readonly TravelChecklistItem[]) {
  const packed = items.filter((item) => item.state === "packed").length;
  const skipped = items.filter((item) => item.state === "skipped").length;
  return { packed, skipped, total: items.length - skipped, needed: items.length - packed - skipped };
}
