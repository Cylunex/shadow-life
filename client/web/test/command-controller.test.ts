import assert from "node:assert/strict";
import test from "node:test";
import type { ExecutionResult } from "@shadow/contracts";
import { CommandController } from "../src/command-controller.js";

class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
}
const result = (commandId: string): ExecutionResult => ({
  protocol: "shadow.execution-result",
  capability: "money.record_entry",
  command_id: commandId,
  execution_id: "execution_12345678",
  status: "committed",
  result_kind: "record",
  resources: [{ type: "money_entry", id: "money_entry_12345678", revision: 1 }],
  actual_values: {},
  warnings: [],
  replayed: false,
});
function controller(fetcher: typeof fetch, journal: MemoryStorage, drafts = new MemoryStorage()) {
  const value = new CommandController(
    fetcher,
    () => ({ authorization: "Bearer test" }),
    journal,
    "test",
    drafts,
  );
  value.setIdentity("https://identity.example.com", "subject_test", "client_test");
  return value;
}

test("successful receipts clear the minimal journal and a later click is a new intent", async () => {
  const journal = new MemoryStorage(),
    drafts = new MemoryStorage();
  let posts = 0,
    firstCommand = "";
  const fetcher = (async (_input: string | URL | Request, init?: RequestInit) => {
    posts += 1;
    const body = JSON.parse(String(init?.body)) as { command_id: string };
    firstCommand ||= body.command_id;
    return Response.json(result(body.command_id), { status: 201 });
  }) as typeof fetch;
  const value = controller(fetcher, journal, drafts),
    first = await value.execute("money.record_entry", { amount: "12.00" }, "quick-money"),
    second = await value.execute("money.record_entry", { amount: "12.00" }, "quick-money");
  assert.equal(posts, 2);
  assert.equal(first.command_id, firstCommand);
  assert.notEqual(second.command_id, first.command_id);
  assert.equal(journal.values.size, 0);
  assert.equal(drafts.values.size, 0);
});

test("a persisted upload workflow keeps its command identity even after journal cleanup", async () => {
  const journal = new MemoryStorage(),
    ids: string[] = [],
    fetcher = (async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      ids.push(body.command_id);
      return Response.json(result(body.command_id));
    }) as typeof fetch;
  await controller(fetcher, journal).execute(
    "money.record_entry",
    { amount: "12.00" },
    "upload-workflow",
    "cmd_upload_fixed",
  );
  // Simulate refresh between receipt delivery/cleanup and workflow-stage persistence.
  await controller(fetcher, journal).execute(
    "money.record_entry",
    { amount: "12.00" },
    "upload-workflow",
    "cmd_upload_fixed",
  );
  await controller(fetcher, journal).execute(
    "money.record_entry",
    { amount: "12.00" },
    "upload-new-copy",
    "cmd_upload_new_copy",
  );
  assert.deepEqual(ids, ["cmd_upload_fixed", "cmd_upload_fixed", "cmd_upload_new_copy"]);
});

test("coalesces concurrent clicks into one command", async () => {
  const journal = new MemoryStorage();
  let posts = 0;
  const fetcher = (async (_input: string | URL | Request, init?: RequestInit) => {
    posts += 1;
    const body = JSON.parse(String(init?.body)) as { command_id: string };
    await Promise.resolve();
    return Response.json(result(body.command_id), { status: 201 });
  }) as typeof fetch;
  const value = controller(fetcher, journal),
    one = value.execute("money.record_entry", { amount: "12.00" }, "quick-money"),
    same = value.execute("money.record_entry", { amount: "12.00" }, "quick-money");
  assert.equal((await one).command_id, (await same).command_id);
  assert.equal(posts, 1);
});

test("queries the original command after an unknown outcome", async () => {
  const journal = new MemoryStorage(),
    drafts = new MemoryStorage();
  let postCommand = "",
    calls = 0,
    saved = false;
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    if (init?.method === "POST") {
      postCommand = (JSON.parse(String(init.body)) as { command_id: string }).command_id;
      if (!saved) {
        saved = true;
        throw new TypeError("disconnected");
      }
    } else {
      assert.match(String(input), new RegExp(postCommand));
      return Response.json(result(postCommand));
    }
    return Response.json(result(postCommand), { status: 200 });
  }) as typeof fetch;
  const value = controller(fetcher, journal, drafts);
  await assert.rejects(
    value.execute("money.record_entry", { amount: "12.00" }, "quick-money"),
    /结果尚未确认/,
  );
  const recovered = await value.execute("money.record_entry", { amount: "12.00" }, "quick-money");
  assert.equal(recovered.command_id, postCommand);
  assert.equal(calls, 2);
  assert.equal(journal.values.size, 0);
});

test("404 recovery replays the persisted draft with the same id even if UI defaults changed", async () => {
  const journal = new MemoryStorage(),
    drafts = new MemoryStorage();
  let postCommand = "",
    postedInputs: unknown[] = [];
  const fetcher = (async (_input: string | URL | Request, init?: RequestInit) => {
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as { command_id: string; input: unknown };
      postCommand ||= body.command_id;
      assert.equal(body.command_id, postCommand);
      postedInputs.push(body.input);
      if (postedInputs.length === 1) throw new TypeError("disconnected");
      return Response.json(result(body.command_id), { status: 200 });
    }
    return Response.json({ message: "not found" }, { status: 404 });
  }) as typeof fetch;
  const value = controller(fetcher, journal, drafts);
  await assert.rejects(
    value.execute(
      "money.record_entry",
      { amount: "12.00", quoted_at: "2026-09-11T00:00:00Z" },
      "quick-money",
    ),
  );
  const recovered = await value.execute(
    "money.record_entry",
    { amount: "13.00", quoted_at: "2026-09-11T01:00:00Z" },
    "quick-money",
  );
  assert.equal(recovered.recoveredEarlierInput, true);
  assert.equal(recovered.command_id, postCommand);
  assert.deepEqual(postedInputs, [
    { amount: "12.00", quoted_at: "2026-09-11T00:00:00Z" },
    { amount: "12.00", quoted_at: "2026-09-11T00:00:00Z" },
  ]);
});

test("lost session storage only allows a fresh copy of the exact original input with its original ID", async () => {
  const journal = new MemoryStorage();
  const ids: string[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if (init?.method !== "POST") return new Response(null, { status: 404 });
    const body = JSON.parse(String(init.body));
    ids.push(body.command_id);
    if (ids.length === 1) throw new TypeError("offline");
    return Response.json(result(body.command_id));
  };
  const first = controller(fetcher, journal);
  await assert.rejects(first.execute("money.record_entry", { amount: "12", note: "饭" }, "entry"));
  const reopened = controller(fetcher, journal);
  await assert.rejects(
    reopened.execute("money.record_entry", { amount: "13", note: "饭" }, "entry"),
    /原操作/,
  );
  assert.equal(ids.length, 1);
  await reopened.execute("money.record_entry", { note: "饭", amount: "12" }, "entry");
  assert.deepEqual(ids, [ids[0], ids[0]]);
  assert.equal(journal.values.size, 0);
});

test("an altered draft cannot replay a different amount under the original command ID", async () => {
  const journal = new MemoryStorage(),
    drafts = new MemoryStorage();
  let posts = 0;
  const value = controller(
    async (_url, init) => {
      if (init?.method !== "POST") return new Response(null, { status: 404 });
      posts++;
      throw new TypeError("offline");
    },
    journal,
    drafts,
  );
  await assert.rejects(value.execute("money.record_entry", { amount: "12" }, "entry"));
  const [key, raw] = [...drafts.values][0]!;
  drafts.setItem(key, JSON.stringify({ ...JSON.parse(raw), input: { amount: "99" } }));
  await assert.rejects(value.execute("money.record_entry", { amount: "13" }, "entry"), /原操作/);
  assert.equal(posts, 1);
  assert.equal(journal.values.size, 1);
  assert.equal(drafts.values.size, 0);
});

test("a corrupt retry journal never silently starts a replacement write", async () => {
  const journal = new MemoryStorage();
  let posts = 0;
  const value = controller(async () => {
    posts++;
    throw new TypeError("offline");
  }, journal);
  await assert.rejects(value.execute("money.record_entry", { amount: "12" }, "entry"));
  const [key, raw] = [...journal.values][0]!;
  for (const invalid of ["{", "null", JSON.stringify({ ...JSON.parse(raw), subjectId: "other" })]) {
    journal.setItem(key, invalid);
    await assert.rejects(value.execute("money.record_entry", { amount: "12" }, "entry"), /重试状态/);
    assert.equal(journal.getItem(key), invalid);
  }
  assert.equal(posts, 1);
});

test("journal stores only a digest while temporary plaintext stays in expiring session storage", async () => {
  const journal = new MemoryStorage(),
    drafts = new MemoryStorage();
  const fetcher = (async () => {
    throw new TypeError("offline");
  }) as typeof fetch;
  const value = controller(fetcher, journal, drafts);
  await assert.rejects(value.execute("money.record_entry", { private_note: "secret-value" }, "privacy"));
  const journalText = [...journal.values.values()].join(""),
    draftText = [...drafts.values.values()].join("");
  assert.doesNotMatch(journalText, /secret-value/);
  assert.match(journalText, /[0-9a-f]{64}/);
  assert.match(draftText, /secret-value/);
  assert.match(draftText, /expiresAt/);
});

test("migrates a legacy journal and recovers it without creating a replacement command", async () => {
  const journal = new MemoryStorage(),
    drafts = new MemoryStorage();
  let gets = 0,
    posts = 0;
  journal.setItem(
    "test:quick-money",
    JSON.stringify({
      version: 1,
      capability: "money.record_entry",
      inputHash: '{"amount":"12.00"}',
      commandId: "cmd_web_legacy",
      state: "committed",
    }),
  );
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts += 1;
      throw new Error("must not post");
    }
    gets += 1;
    assert.match(String(input), /cmd_web_legacy$/);
    return Response.json(result("cmd_web_legacy"));
  }) as typeof fetch;
  const value = controller(fetcher, journal, drafts),
    recovered = await value.execute("money.record_entry", { amount: "99.00" }, "quick-money");
  assert.equal(recovered.command_id, "cmd_web_legacy");
  assert.equal(gets, 1);
  assert.equal(posts, 0);
  assert.equal(journal.values.size, 0);
});

test("an unscoped legacy command can only recover a receipt, even for identical input", async () => {
  const journal = new MemoryStorage();
  journal.setItem(
    "test:entry",
    JSON.stringify({
      version: 1,
      capability: "money.record_entry",
      inputHash: '{"amount":"12"}',
      commandId: "cmd_web_legacy",
      state: "unknown",
    }),
  );
  let posts = 0;
  const value = controller(async (_url, init) => {
    if (init?.method === "POST") posts++;
    return new Response(null, { status: 404 });
  }, journal);
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(value.execute("money.record_entry", { amount: "12" }, "entry"), /旧版操作/);
  }
  assert.equal(posts, 0);
});

test("keeps the recovery journal when post-commit draft cleanup fails", async () => {
  const journal = new MemoryStorage(),
    drafts = new MemoryStorage();
  drafts.removeItem = () => {
    throw new Error("quota");
  };
  const fetcher = (async (_input: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { command_id: string };
    return Response.json(result(body.command_id));
  }) as typeof fetch;
  const committed = await controller(fetcher, journal, drafts).execute(
    "money.record_entry",
    { amount: "12.00" },
    "quick-money",
  );
  assert.match(committed.warnings.join("\n"), /服务端已保存/);
  assert.equal(journal.values.size, 1);
});

test("browser fetch is called without a controller receiver for submission and recovery", async () => {
  let saved: ExecutionResult | undefined;
  const fetcher = async function (this: unknown, _input: string | URL | Request, init?: RequestInit) {
    assert.equal(this, undefined, "native Window.fetch rejects a CommandController receiver");
    if (init?.method === "POST") {
      saved = result(JSON.parse(String(init.body)).command_id);
      throw new TypeError("response interrupted");
    }
    return Response.json(saved);
  } as typeof fetch;
  const value = controller(fetcher, new MemoryStorage());
  await assert.rejects(value.execute("money.record_entry", { amount: "12.00" }, "binding"));
  assert.equal(
    (await value.execute("money.record_entry", { amount: "12.00" }, "binding")).command_id,
    saved?.command_id,
  );
});

test("an in-flight receipt belongs only to the same payload, capability and command ID", async () => {
  const journal = new MemoryStorage();
  let posts = 0;
  const value = controller(async (_url, init) => {
    posts++;
    return Response.json(result(JSON.parse(String(init?.body)).command_id));
  }, journal);
  const first = value.execute(
    "money.record_entry",
    { amount: "12.00", note: "coffee" },
    "quick",
    "cmd_web_first",
  );
  const same = value.execute(
    "money.record_entry",
    { note: "coffee", amount: "12.00" },
    "quick",
    "cmd_web_first",
  );
  await Promise.all([
    assert.rejects(
      value.execute("money.record_entry", { amount: "13.00", note: "coffee" }, "quick", "cmd_web_first"),
      /尚未提交/,
    ),
    assert.rejects(
      value.execute("life.record_meal", { amount: "12.00", note: "coffee" }, "quick", "cmd_web_first"),
      /尚未提交/,
    ),
    assert.rejects(
      value.execute("money.record_entry", { amount: "12.00", note: "coffee" }, "quick", "cmd_web_second"),
      /尚未提交/,
    ),
  ]);
  assert.equal((await first).command_id, (await same).command_id);
  assert.equal(posts, 1);
});

test("a failed browser lock releases the local operation for retry", async (t) => {
  let attempts = 0;
  t.mock.method(navigator.locks, "request", async (_key: string, run: () => Promise<ExecutionResult>) => {
    if (++attempts === 1) throw new Error("lock unavailable");
    return run();
  });
  const value = controller(
    async (_url, init) => Response.json(result(JSON.parse(String(init?.body)).command_id)),
    new MemoryStorage(),
  );
  await assert.rejects(
    value.execute("money.record_entry", { amount: "8.00" }, "expense"),
    /lock unavailable/,
  );
  await value.execute("money.record_entry", { amount: "8.00" }, "expense");
  assert.equal(attempts, 2);
});

test("a recovered receipt for a different capability cannot complete the new action", async () => {
  let id = "",
    posts = 0;
  const value = controller(async (_url, init) => {
    if (init?.method === "POST") {
      posts++;
      id = JSON.parse(String(init.body)).command_id;
      throw new TypeError("disconnected");
    }
    return Response.json(result(id));
  }, new MemoryStorage());
  await assert.rejects(value.execute("money.record_entry", { amount: "18.00" }, "editor"), /结果尚未确认/);
  await assert.rejects(
    value.execute("life.record_meal", { meal_type: "lunch" }, "editor"),
    /上一笔.*尚未提交/,
  );
  assert.equal(posts, 1);
});

test("the command uses the submitted snapshot and omits optional fields as JSON would", async () => {
  const sent: unknown[] = [];
  const value = controller(async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    sent.push(body.input);
    return Response.json(result(body.command_id));
  }, new MemoryStorage());
  const input = { amount: "1.25", category: undefined, nested: { tag: "before" } };
  const first = value.execute("money.record_entry", input, "entry");
  input.amount = "999.00";
  input.nested.tag = "after";
  const same = value.execute("money.record_entry", { nested: { tag: "before" }, amount: "1.25" }, "entry");
  assert.equal((await first).command_id, (await same).command_id);
  assert.deepEqual(sent, [{ amount: "1.25", nested: { tag: "before" } }]);
});

test("temporary storage failure prevents dispatch and clears the unfinished journal", async () => {
  let sent = false;
  const journal = new MemoryStorage(),
    drafts = new MemoryStorage();
  drafts.setItem = () => {
    throw new Error("quota");
  };
  const value = controller(
    async () => {
      sent = true;
      throw new Error("unexpected write");
    },
    journal,
    drafts,
  );
  await assert.rejects(value.execute("money.record_entry", { amount: "7.00" }, "entry"), /临时草稿/);
  assert.equal(sent, false);
  assert.equal(journal.values.size, 0);
});
