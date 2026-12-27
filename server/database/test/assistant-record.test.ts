import test from "node:test";
import assert from "node:assert/strict";
import { pgOnly, reviewFixture } from "./review-fixture.js";

test(
  "assistant cards find the exact conversation message and terminal task under the owning identity",
  pgOnly,
  async (t) => {
    const { run, pool, queries, context } = await reviewFixture(t);
    const owner = context.subjectId,
      thread = "thread_card_fixture",
      other = "thread_other_fixture",
      id = "message_card_fixture";
    await pool.query("insert into threads(id,subject_id,title) values($1,$3,'原对话'),($2,$3,'另一对话')", [
      thread,
      other,
      owner,
    ]);
    await pool.query(
      "insert into messages(id,thread_id,role,content) values($1,$2,'assistant','指定的原消息')",
      [id, thread],
    );
    const query = { kind: "assistant_message", id, thread_id: thread };
    assert.equal((await queries.assistantRecord(context, query)).text, "指定的原消息");
    assert.equal(
      (await queries.assistantRecord(context, { kind: "assistant_thread", id: thread })).title,
      "原对话",
    );
    await assert.rejects(() => queries.assistantRecord(context, { ...query, thread_id: other }));
    await assert.rejects(() =>
      queries.assistantRecord({ ...context, subjectId: "subject_unrelated" }, query),
    );
    await assert.rejects(() => queries.assistantRecord({ ...context, effects: new Set() }, query));
    const task = await run("agent.save_task", {
      task_key: "test.card",
      title: "已完成的任务",
      scope: "daily",
      state: "completed",
      current_step: "结束",
      next_step: "",
    });
    const taskInput = { kind: "assistant_task", id: task.actual_values.id };
    assert.equal((await queries.assistantRecord(context, taskInput)).state, "completed");
    await assert.rejects(() =>
      queries.assistantRecord(context, { ...taskInput, kind: "assistant_learning" }),
    );
    await assert.rejects(() =>
      queries.assistantRecord({ ...context, subjectId: "subject_unrelated" }, taskInput),
    );
    const intention = await run("agent.set_intention", {
      key: "card.preference",
      kind: "preference",
      category: "dietary",
      scope: "daily",
      assertion: "explicit",
      statement: "午餐选择清淡菜品",
    });
    assert.equal(
      (
        await queries.assistantRecord(context, {
          kind: "assistant_intention",
          id: intention.actual_values.id,
        })
      ).text,
      "午餐选择清淡菜品",
    );
  },
);
