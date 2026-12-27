import { test } from "node:test";
import assert from "node:assert/strict";
import { capabilityRegistry, executionResultSchema, paymentResultsSchema } from "../src/index.js";

test("capture receipts remain scalar and older clients can recover commands without payment results", () => {
  const grant = {
    source_id: "payment_case",
    capture_id: "source_1234",
    platform: "wechat",
    outcome: "unrecorded",
    reason: "缺少付款时间",
    amount: "38.00",
    record_id: null,
    record_revision: null,
    record_amount: null,
    payment_method: null,
    category: null,
    refund_observed: null,
  };
  for (const capability of ["life.ingest_activity", "life.record_captured_expenses"] as const) {
    const old = {
      protocol: "shadow.execution-result",
      command_id: "cmd_12345678",
      execution_id: "exec_11223344",
      capability,
      status: "committed",
      result_kind: "record",
      resources: [{ type: "activity_capture", id: grant.capture_id, revision: 1 }],
      actual_values: { inserted: 1 },
      warnings: [],
      replayed: true,
    };
    const schema = capabilityRegistry[capability].resultSchema;
    assert.deepEqual(schema.parse(old), old);
    const withResult = (value: unknown) => ({
      ...old,
      actual_values: { ...old.actual_values, payment_results: value },
    });
    const encoded = JSON.stringify(paymentResultsSchema.parse([grant]));
    assert.deepEqual(executionResultSchema.parse(withResult(encoded)), schema.parse(withResult(encoded)));
    for (const bad of [
      "{",
      false,
      JSON.stringify([{ ...grant, outcome: "paid" }]),
      JSON.stringify([grant, grant]),
      JSON.stringify([{ ...grant, capture_id: "source_9999" }]),
    ])
      assert.equal(schema.safeParse(withResult(bad)).success, false);
  }
});
