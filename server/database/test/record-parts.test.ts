import assert from "node:assert/strict";
import test from "node:test";
import { capabilityRegistry, capabilityVisible } from "@shadow/contracts";
import { pgOnly, reviewFixture } from "./review-fixture.js";

test(
  "a historical note, card use and interval occurrence remain attached to the exact accessible parent",
  pgOnly,
  async (t) => {
    const { queries, context, run } = await reviewFixture(t);
    const time_zone = "Asia/Shanghai",
      occurred_on = "2026-10-14";
    const captured = await run("library.capture", {
      title: "阅读笔记",
      item_type: "note",
      text: "第一段",
      tags: [],
    });
    const item_id = String(captured.actual_values.library_item_id);
    await run("library.annotate", {
      item_id,
      anchor: { kind: "text_offset", encoding: "utf16", item_revision: 1, offset: 0, end: 2 },
      note: "注释",
    });
    const article = await queries.libraryItem(context, item_id);
    const note = { kind: "library_annotation", parent_id: item_id, id: article.annotations[0]!.id };
    const card = await run("money.save_service_card", {
      name: "游泳",
      total_units: 20,
      unit_label: "次",
      started_on: "2026-10-01",
      time_zone,
    });
    const card_id = String(card.actual_values.card_id);
    const used = await run("money.record_service_card_use", {
      card_id,
      expected_revision: 1,
      occurred_on,
      units: 2,
    });
    const use = { kind: "service_card_use", parent_id: card_id, id: String(used.actual_values.use_id) };
    const event = await run("life.save_interval_event", { name: "游泳打卡" });
    const event_id = String(event.actual_values.event_id);
    const time = await run("life.record_occurrence", {
      event_id,
      time_zone,
      source_kind: "service_card_use",
      source_id: use.id,
    });
    const occurrence = {
      kind: "interval_occurrence",
      id: String(time.actual_values.occurrence_id),
      parent_id: event_id,
    };
    for (const [ref, effect] of [
      [note, "library.item.read"],
      [use, "money.entry.read"],
      [occurrence, "life.project.read"],
    ] as const) {
      assert.equal(capabilityVisible(capabilityRegistry["life.record_part"], new Set([effect])), true);
      if (ref !== occurrence)
        assert.equal(
          (await queries.recordPart({ ...context, effects: new Set([effect]) }, ref)).record.id,
          ref.id,
        );
      assert.equal(
        capabilityVisible(capabilityRegistry["life.record_part"], new Set(["health.measurement.read"])),
        false,
      );
    }
    for (const ref of [note, use, occurrence]) {
      const entry = await queries.recordPart(context, ref);
      assert.equal(entry.record.id, ref.id);
      assert.equal(entry.parent_id, ref.parent_id);
      await assert.rejects(queries.recordPart(context, { ...ref, parent_id: "unknown_parent" }));
      await assert.rejects(queries.recordPart({ ...context, subjectId: "unrelated_subject" }, ref));
      await assert.rejects(queries.recordPart({ ...context, effects: new Set() }, ref));
    }
    await assert.rejects(
      queries.recordPart({ ...context, effects: new Set(["life.project.read"]) }, occurrence),
    );
    await run("money.record_service_card_use", {
      card_id,
      expected_revision: 2,
      use_id: use.id,
      occurred_on,
      units: 2,
      state: "voided",
      reason: "录错",
    });
    await assert.rejects(queries.recordPart(context, occurrence));
    const voided = await queries.recordPart(context, use);
    assert.equal(voided.kind === "service_card_use" && voided.record.state, "voided");
  },
);
