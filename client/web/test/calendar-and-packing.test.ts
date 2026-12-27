import test from "node:test";
import assert from "node:assert/strict";
import { calendarDays, shiftMonth } from "../src/record-calendar.js";
import { checklistAdditions, checklistProgress } from "../src/trip-checklist.js";

test("month navigation clamps end dates and aligns Monday-first calendars", () => {
  assert.equal(shiftMonth("2024-01-31", 1), "2024-02-29");
  assert.equal(shiftMonth("2025-03-31", -1), "2025-02-28");
  assert.equal(shiftMonth("2026-12-31", 1), "2027-01-31");
  assert.equal(calendarDays("2024-02-12").dates.length, 29);
  assert.equal(calendarDays("2026-02-12").leading, 6);
  assert.equal(calendarDays("2026-06-01").leading, 0);
  assert.equal(calendarDays("9999-12-31").dates.at(-1), "9999-12-31");
  assert.equal(calendarDays("0001-01-01").dates[0], "0001-01-01");
});
test("packing reuse ignores repeated titles and does not copy completion, ids or notes", () => {
  const items = [
    { id: "one", title: "USB  线", state: "packed" as const, note: "私人" },
    { id: "two", title: "备用", state: "skipped" as const, note: null },
  ];
  const result = checklistAdditions(items, "usb 线\r\n 证件\n证件\n　\n帽子");
  assert.equal(result.duplicates, 2);
  assert.deepEqual(
    result.added.map((row) => row.title),
    ["证件", "帽子"],
  );
  assert.ok(result.added.every((row) => row.state === "needed" && !row.id && !row.note));
  assert.deepEqual(checklistProgress([...items, ...result.added]), {
    packed: 1,
    total: 3,
    needed: 2,
    skipped: 1,
  });
  assert.ok(checklistAdditions(items, "a".repeat(201)).error);
  assert.ok(checklistAdditions(items, Array.from({ length: 199 }, (_, i) => i).join("\n")).error);
});
