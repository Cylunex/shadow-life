import assert from "node:assert/strict";
import test from "node:test";
import { logProcessingBatch } from "../src/processing.js";

test("processing summaries report failed jobs without identifiers, errors or empty polls", () => {
  const messages: unknown[] = [];
  const log = (line: string) => messages.push(JSON.parse(line));
  const failed = { state: "failed", job_id: "private-id", error: "private detail" };
  logProcessingBatch("updateLibrary", [], log);
  logProcessingBatch("updateLibrary", [failed, { state: "superseded" }, { state: "completed" }], log);
  logProcessingBatch("updateRecordings", [failed, failed], log);
  assert.deepEqual(messages, [
    { event: "worker.processing.batch", task: "updateLibrary", completed: 1, failed: 1, superseded: 1 },
    { event: "worker.processing.batch", task: "updateRecordings", completed: 0, failed: 2, superseded: 0 },
  ]);
});
