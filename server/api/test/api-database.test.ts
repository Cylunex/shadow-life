import assert from "node:assert/strict";
import test from "node:test";
import { createApiUnitOfWork } from "../src/api-database.js";
import { trackPoolShutdown } from "./pool-teardown.js";

test("idle pool errors log only a safe code and never the client or raw error", async (t) => {
  const lines: string[] = [];
  const db = createApiUnitOfWork("postgresql://example.com/offline", (line) => lines.push(line));
  t.after(() => db.close());
  for (const code of ["57P01", "ECONNRESET", "sensitive detail", undefined]) {
    db.pool.emit("error", Object.assign(new Error("private detail"), { code }), { password: "secret" });
  }
  const event = { event: "api.error", task: "database_pool" };
  assert.deepEqual(
    lines.map((line) => JSON.parse(line)),
    [{ ...event, code: "57P01" }, { ...event, code: "ECONNRESET" }, event, event],
  );
});

test(
  "an idle client failure allows a new connection without masking query errors",
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    const lines: string[] = [];
    const { pool } = createApiUnitOfWork(process.env.TEST_DATABASE_URL!, (line) => lines.push(line));
    t.after(trackPoolShutdown(pool));
    const client = await pool.connect();
    client.release();
    client.emit("error", Object.assign(new Error("idle disconnect"), { code: "ECONNRESET" }));
    assert.equal(pool.idleCount, 0);
    assert.equal((await pool.query("select 1 as ok")).rows[0].ok, 1);
    await assert.rejects(pool.query("select 1/0"), { code: "22012" });
    assert.equal(lines.length, 1);
  },
);
