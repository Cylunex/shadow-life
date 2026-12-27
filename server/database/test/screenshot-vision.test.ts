import { captureSearchResultSchema } from "@shadow/contracts";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { screenshotVisionModels, screenshotVisionProcessor } from "../src/vision-processor.js";
import { pgOnly, reviewFixture } from "./review-fixture.js";
import { AssetService } from "../src/asset-service.js";
import { processPendingLibrary } from "../src/library-worker.js";

const candidate = {
  title: "合成订单",
  document_date: null,
  category: null,
  summary: "仅原件中的订单材料",
  content: "商户：合成食堂\n商品说明：打卤面\n实付金额：20.60\n支付时间：2026-11-08 12:05:00",
  locators: [{ page: 1, quote: "合计20.60元" }],
};
async function configFile(t: any, value: unknown) {
  const dir = await mkdtemp(join(tmpdir(), "life-vision-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "config.json");
  await writeFile(file, JSON.stringify(value), { mode: 0o600 });
  return file;
}
async function mockVision(t: any, selectedCandidate = candidate) {
  const models: string[] = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    const input = JSON.parse(body);
    models.push(input.model);
    assert.equal(input.protocol, "shadow.library.vision.request");
    assert.ok(input.pages[0].data_base64);
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        protocol: "shadow.library.vision.response",
        processor_version: "mock-v1",
        candidate: selectedCandidate,
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return { url: `http://127.0.0.1:${address.port}/vision`, models };
}

test("screenshot model choices reject local OCR and unknown model ids", async (t) => {
  const file = await configFile(t, { kind: "tesseract", binary: process.execPath });
  const env = { SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE: file };
  assert.deepEqual(screenshotVisionModels(env), []);
  assert.equal(screenshotVisionProcessor("default", env).available, false);
  await assert.rejects(
    () => screenshotVisionProcessor("default", env).process(Buffer.from("image"), "image/png"),
    /不会回退到本地 OCR/,
  );
  const remote = await configFile(t, {
    kind: "http",
    url: "http://127.0.0.1:1/vision",
    models: [{ id: "fast", name: "快速模型", model: "synthetic-fast" }],
  });
  assert.deepEqual(screenshotVisionModels({ SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE: remote }), [
    { id: "default", name: "默认视觉模型" },
    { id: "fast", name: "快速模型" },
  ]);
  assert.equal(
    screenshotVisionProcessor("unknown", { SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE: remote }).available,
    false,
  );
});
test("selected remote model receives the original image and retains model provenance", async (t) => {
  const mock = await mockVision(t);
  const file = await configFile(t, {
    kind: "http",
    url: mock.url,
    model: "synthetic-default",
    models: [{ id: "detail", name: "精细模型", model: "synthetic-detail" }],
  });
  const env = { SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE: file };
  const result = await screenshotVisionProcessor("detail", env).process(
    Buffer.from("original-image"),
    "image/png",
  );
  assert.deepEqual(mock.models, ["synthetic-detail"]);
  assert.equal(result.processorVersion, "synthetic-detail@mock-v1");
  assert.deepEqual(result.candidate, candidate);
});
test("screenshot routes keep Losna, save-only and selected LLM jobs independent", pgOnly, async (t) => {
  const mock = await mockVision(t);
  const file = await configFile(t, {
    kind: "http",
    url: mock.url,
    models: [{ id: "detail", name: "精细模型", model: "synthetic-detail" }],
  });
  const previous = process.env.SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE;
  process.env.SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE = file;
  t.after(() => {
    if (previous === undefined) delete process.env.SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE;
    else process.env.SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE = previous;
  });
  const f = await reviewFixture(t);
  const asset = await new AssetService(f.pool).store(
    f.context.subjectId,
    "image/png",
    Buffer.from("synthetic-image"),
  );
  const base = {
    asset_version_id: asset.asset_version_id,
    title: "合成长截图",
    captured_at: "2026-11-09T01:00:00Z",
    time_zone: "UTC",
  };
  let llmItem = "";
  for (const recognition of ["losna", "save", "llm"] as const) {
    const receipt = await f.run("life.capture_screenshot", {
      ...base,
      recognition,
      ...(recognition === "llm" ? { vision_model_id: "detail" } : { batch_id: "share_synthetic_batch" }),
    });
    const id = String(receipt.actual_values.library_item_id);
    if (recognition === "llm") llmItem = id;
    const tags = (
      await f.pool.query(
        "select r.tags from library_items i join library_revisions r on r.item_id=i.id and r.revision=i.current_revision where i.id=$1",
        [id],
      )
    ).rows[0].tags as string[];
    assert.equal(tags.includes("losna:process"), recognition === "losna");
    assert.equal(tags.includes("losna:batch:share_synthetic_batch"), recognition === "losna");
    const jobs = (
      await f.pool.query("select requested_processor from library_processing_jobs where item_id=$1", [id])
    ).rows;
    assert.equal(jobs.length, recognition === "llm" ? 1 : 0);
    if (recognition === "llm") assert.equal(jobs[0].requested_processor, "llm-vision-v1:detail");
  }
  for (const rows of [
    (await f.queries.lifeTimeline(f.context, { domains: ["library"] })).items,
    (await f.queries.listDomain(f.context, "library", {})).items,
  ]) {
    assert.equal(rows.filter((row) => row.batch_id === "screenshot:share_synthetic_batch").length, 2);
    assert.equal(rows.find((row) => row.id === llmItem)?.batch_id, undefined);
  }
  await f.run("life.capture_screenshot", {
    ...base,
    recognition: "save",
    batch_id: "share_synthetic_batch",
    app_package: "example.test",
    text: "分段原文",
  });
  const day = await f.queries.lifeDay(f.context, { date: "2026-11-09", time_zone: "UTC" });
  assert.ok(
    day.items.some(
      (row) => row.kind === "activity_capture" && row.batch_id === "screenshot:share_synthetic_batch",
    ),
  );
  assert.equal((await processPendingLibrary(f.pool)).filter((r) => r.state === "completed").length, 1);
  assert.deepEqual(mock.models, ["synthetic-detail"]);
  const observed = (await f.queries.libraryItem(f.context, llmItem)).payment_observation!;
  assert.equal(observed.product, "打卤面");
  assert.equal(observed.merchant, "合成食堂");
  assert.equal(observed.paid_amount, "20.60");
  assert.equal(observed.payment_time, "2026-11-08 12:05:00");
  assert.equal(Date.parse(observed.captured_at!), Date.parse(base.captured_at));
  assert.equal(observed.asset_version_id, asset.asset_version_id);
  assert.ok(observed.processing_job_id);
  assert.equal(
    (
      await f.pool.query("select count(*)::int n from money_entries where subject_id=$1", [
        f.context.subjectId,
      ])
    ).rows[0].n,
    0,
  );
});

test("library price checks preserve whole-order amounts and remain read-only", pgOnly, async (t) => {
  const content =
    "### 商品明细\n1. 商品名称：合成套餐\n实付：25.00\n### 其他费用\n配送费：实付0\n### 价格明细与合计\n总价：60.00\n总优惠：17.00\n实付：43.00\n商品优惠：-2\n配送费优惠：-3\n红包/抵用券：-5\n店铺活动/券：-7\n### 订单信息\n订单号：1234567890123456789 [复制]\n下单时间：`2026-01-02 12:00:00`";
  const mock = await mockVision(t, { ...candidate, content, summary: "合成订单价格核对" });
  const file = await configFile(t, { kind: "http", url: mock.url });
  const previous = process.env.SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE;
  process.env.SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE = file;
  t.after(() => {
    if (previous === undefined) delete process.env.SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE;
    else process.env.SHADOW_LIBRARY_PROCESSOR_CONFIG_FILE = previous;
  });
  const f = await reviewFixture(t);
  const asset = await new AssetService(f.pool).store(
    f.context.subjectId,
    "image/png",
    Buffer.from("synthetic-image"),
  );
  const receipt = await f.run("life.capture_screenshot", {
    asset_version_id: asset.asset_version_id,
    title: "合成订单",
    captured_at: "2026-01-02T13:00:00Z",
    time_zone: "UTC",
    recognition: "llm",
  });
  await processPendingLibrary(f.pool);
  const observed = (await f.queries.libraryItem(f.context, String(receipt.actual_values.library_item_id)))
    .payment_observation!;
  assert.equal(observed.paid_amount, "43.00");
  assert.equal(observed.order_id, "1234567890123456789");
  assert.equal(observed.order_time, "2026-01-02 12:00:00");
  assert.equal(observed.payment_time, null);
  assert.equal(observed.price_check?.totals_match, true);
  assert.equal(observed.price_check?.discounts_match, true);
  assert.equal(observed.asset_version_id, asset.asset_version_id);
  assert.ok(observed.processing_job_id);
  assert.equal(
    (
      await f.pool.query("select count(*)::int n from money_entries where subject_id=$1", [
        f.context.subjectId,
      ])
    ).rows[0].n,
    0,
  );
});

test(
  "two nearby four-part orders merge independently and every derived view redacts delivery details",
  pgOnly,
  async (t) => {
    const { pool, context, run, queries } = await reviewFixture(t);
    const orderPackage = "example.grocery";
    await run("life.set_order_capture", {
      app_package: orderPackage,
      platform: "generic",
      source_account: "grocery",
      enabled: true,
      auto_accounting: true,
    });
    const originals = new AssetService(pool);
    const pages = new Map<string, string>();
    const item = (name: string, spec: string, paid: string) =>
      `商品名称：${name}\n规格：${spec}\n数量：1\n行实付：${paid}`;
    const carrot = item("胡萝卜", "500 g", "0.00"),
      small = item("苹果", "500 g", "6.00"),
      large = item("苹果", "1 kg", "10.00");
    const orderIds = ["202612060000021864", "202612060000031712"];
    for (const [batch, orderId] of orderIds.entries()) {
      const identity = "order_synthetic_" + batch;
      const parts = [
        "### 订单与商户\n商户名称：合成小象超市\n订单状态：已送达\n收货信息：\n合成收货甲\n13800001111\n试验市示例路123号\n### 商品明细\n" +
          carrot +
          "\n" +
          small,
        "合成收货甲 13800001111\n试验市示例路123号\n### 商品明细\n" + small + "\n" + large,
        "### 商品明细\n" +
          large +
          "\n" +
          item("牛奶", "250 ml", batch === 0 ? "4.00" : "5.00") +
          "\n### 其他费用\n配送费：0.00",
        `### 价格明细与合计\n总价：30.00\n总优惠：${batch === 0 ? "10.00" : "9.00"}\n支付（整单实付）：${batch === 0 ? "20.00" : "21.00"}\n### 订单信息\n订单号：${orderId} [复制]\n下单时间：2026-12-06 17:0${batch}:00\n收货人：合成收货甲\n### 逐字提取\n合成收货甲 13800001111 试验市示例路123号`,
      ];
      for (const n of [4, 2, 1, 3]) {
        const key = identity + "_" + n;
        const asset = await originals.store(context.subjectId, "image/png", Buffer.from(key));
        pages.set(key, parts[n - 1]!);
        const receipt = await run("life.capture_screenshot", {
          asset_version_id: asset.asset_version_id,
          title: `订单长截图 · 第 ${n}/4 段（含重叠）`,
          batch_id: identity,
          app_package: orderPackage,
          captured_at: `2026-12-06T09:12:0${batch}Z`,
          time_zone: "Asia/Shanghai",
          recognition: "losna",
        });
        await run("library.queue_processing", {
          item_id: receipt.actual_values.library_item_id,
          source_asset_version_id: asset.asset_version_id,
          kind: "vision",
          requested_processor: "configured-vision-v1",
        });
      }
    }
    const date = { date: "2026-12-06", time_zone: "Asia/Shanghai" };
    const pending = await queries.captureWorkspace(context, date);
    assert.equal(pending.orders.length, 0);
    assert.ok(
      pending.image_materials?.every(
        (row) => row.order_screenshot?.recognition === "queued" && row.order_screenshot.parts === 4,
      ),
    );
    const vision = {
      available: true,
      reason: null,
      async process(bytes: Buffer, _type: string, orderScreenshot?: boolean) {
        assert.equal(orderScreenshot, true);
        const privateText = "合成收货甲 13800001111 试验市示例路123号";
        return {
          processorVersion: "synthetic-v1",
          candidate: {
            title: privateText,
            summary: privateText,
            category: privateText,
            document_date: null,
            locators: [{ page: 1, quote: privateText }],
            content: pages.get(bytes.toString())!,
          },
        };
      },
    };
    const result = await processPendingLibrary(pool, 20, vision);
    assert.deepEqual(
      result.map((row) => row.state),
      Array(8).fill("completed"),
    );
    const workspace = await queries.captureWorkspace(context, date);
    assert.equal(workspace.orders.length, 2);
    assert.ok(
      workspace.image_materials?.every(
        (row) => row.order_screenshot?.recognition === "completed" && row.order_screenshot.recognized_at,
      ),
    );
    for (const [index, orderId] of orderIds.entries()) {
      const order = workspace.orders.find((row) => row.external_id === orderId)!;
      assert.ok(order);
      const fields = JSON.parse(order.fields);
      assert.equal(fields.paid_amount, index === 0 ? "20.00" : "21.00");
      assert.equal(fields.price_check.totals_match, true);
      assert.equal(fields.complete, true);
      assert.equal(order.source_count, 4);
      assert.equal(order.conflict, false);
      assert.deepEqual(
        fields.items.map((v: { name: string; specification: string; paid_amount: string }) => [
          v.name,
          v.specification,
          v.paid_amount,
        ]),
        [
          ["胡萝卜", "500 g", "0.00"],
          ["苹果", "500 g", "6.00"],
          ["苹果", "1 kg", "10.00"],
          ["牛奶", "250 ml", index === 0 ? "4.00" : "5.00"],
        ],
      );
      const detail = await queries.captureRecord(context, { kind: "capture_order", id: order.id });
      assert.ok(detail.kind === "capture_order");
      assert.equal(detail.record.source_ids.length, 4);
      for (const row of workspace.image_materials!.filter(
        (item) => item.order_screenshot?.order_id === order.id,
      )) {
        const library = await queries.libraryItem(context, row.item_id);
        assert.doesNotMatch(JSON.stringify(library), /合成收货甲|13800001111|试验市示例路/u);
      }
    }
    const derived = await pool.query<{ text: string }>(
      "select convert_from(b.bytes,'UTF8') text from library_derivations d join asset_blobs b on b.asset_version_id=d.derived_asset_version_id",
    );
    assert.ok(derived.rows.every((row) => !/合成收货甲|13800001111|试验市示例路/u.test(row.text)));
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 0);
  },
);

test(
  "legacy order transcripts and snippets are scrubbed while the unredacted derivative is quarantined",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const asset = await new AssetService(f.pool).store(
      f.context.subjectId,
      "image/png",
      Buffer.from("old image"),
    );
    const privacy = "合成收货乙 13900002222 试验市示例路456号";
    const receipt = await f.run("life.capture_screenshot", {
      asset_version_id: asset.asset_version_id,
      title: "未归类旧截图",
      batch_id: "share_legacy_fixture",
      captured_at: "2026-12-03T09:12:00Z",
      time_zone: "Asia/Shanghai",
    });
    const id = String(receipt.actual_values.library_item_id);
    await f.run("library.queue_processing", {
      item_id: id,
      source_asset_version_id: asset.asset_version_id,
      kind: "vision",
      requested_processor: "configured-vision-v1",
    });
    const legacyContent = `### 商品明细\n商品名称：胡萝卜\n数量：1\n行实付：0.00\n### 收货信息\n${privacy}\n### 价格明细与合计\n支付（整单实付）：11.00`;
    const result = await processPendingLibrary(f.pool, 1, {
      available: true,
      reason: null,
      async process() {
        return {
          processorVersion: "legacy-v1",
          candidate: {
            ...candidate,
            summary: privacy,
            content: legacyContent,
            locators: [{ page: 1, quote: privacy }],
          },
        };
      },
    });
    assert.equal(result[0]?.state, "completed");
    const before = await f.queries.libraryItem(f.context, id);
    assert.match(JSON.stringify(before), /13900002222/);
    const legacyAsset = before.derivations[0]!.derived_asset_version_id;
    await f.pool.query("update library_items set title='订单长截图 · 第 1/32 段（含重叠）' where id=$1", [
      id,
    ]);
    const { redactOrderScreenshotHistory } = await import("../src/redact-order-history.js");
    const client = await f.pool.connect();
    try {
      await client.query("begin");
      await redactOrderScreenshotHistory(client);
      await client.query("commit");
    } finally {
      client.release();
    }
    // Simulate the earlier redaction output, which dropped the qualified label.
    await f.pool.query(
      "update library_processing_jobs set suggestion=jsonb_set(suggestion,'{content}',to_jsonb(split_part(suggestion->>'content',E'\\n整单实付：',1))) where item_id=$1",
      [id],
    );
    const { recoverQualifiedOrderPayments } = await import("../src/redact-order-history.js");
    const recovery = await f.pool.connect();
    try {
      await recovery.query("begin");
      await recoverQualifiedOrderPayments(recovery);
      await recovery.query("commit");
    } finally {
      recovery.release();
    }
    const after = await f.queries.libraryItem(f.context, id);
    assert.doesNotMatch(JSON.stringify(after), /合成收货乙|13900002222|试验市示例路/u);
    assert.match(after.processing_jobs[0]?.suggestion?.content ?? "", /胡萝卜[\s\S]*11\.00/u);
    assert.equal(after.processing_jobs[0]?.derived_asset_version_id, null);
    assert.deepEqual(after.derivations, []);
    assert.equal(after.order_screenshot?.parts, 32);
    assert.equal(after.sources[0]?.asset?.id, asset.asset_version_id);
    assert.equal(
      (
        await f.pool.query(
          "select order_text_redacted from library_processing_jobs where derived_asset_version_id=$1",
          [legacyAsset],
        )
      ).rows[0].order_text_redacted,
      false,
    );
  },
);

test(
  "seven out-of-order grocery screenshots resolve one searchable order and expose only missing evidence",
  pgOnly,
  async (t) => {
    const { pool, context, run, queries } = await reviewFixture(t);
    const assets = new AssetService(pool);
    const batch_id = "order_grocery_dec27";
    const item = (n: number) => "商品名称：合成食物" + n + "\n数量：1盒";
    const save = async (n: number, text: string) => {
      const asset = await assets.store(context.subjectId, "image/png", Buffer.from(batch_id + n + text));
      const title = "订单长截图 · 第 " + n + "/7 段";
      const receipt = await run("life.capture_screenshot", {
        title,
        asset_version_id: asset.asset_version_id,
        app_package: "com.sankuai.meituan",
        batch_id,
        recognition: "save",
        captured_at: "2026-12-27T08:21:00Z",
        time_zone: "Asia/Shanghai",
        text,
      });
      return { item_id: String(receipt.actual_values.library_item_id), title };
    };
    const first = await save(1, "商户：未知/不可见\n### 商品明细\n" + item(1) + "\n" + item(2));
    await save(7, "商户名称：不可见\n下单时间：2026-12-27 12:01\n整单实付：101.97元");
    for (const n of [6, 4, 5, 2]) {
      const k = n * 2 - 2;
      await save(n, "### 商品明细\n" + [k, k + 1, k + 2].map(item).join("\n"));
    }
    const read = async () =>
      (await queries.captureWorkspace(context, { date: "2026-12-27", time_zone: "Asia/Shanghai" }))
        .orders[0]!;
    const partial = await read();
    const fields = JSON.parse(partial.fields);
    assert.equal(fields.complete, false);
    assert.equal(fields.merchant, null);
    assert.deepEqual(fields.coverage.missing_parts, [3]);
    assert.ok(fields.missing_fields.includes("merchant"));
    await run("library.revise", {
      ...first,
      expected_revision: 1,
      tags: ["截图收录", "订单商户：小象超市"],
      text: "核对订单商户",
      reason: "逐段核对商户",
    });
    await save(3, "### 商品明细\n" + [4, 5, 6].map(item).join("\n"));
    const order = await read();
    assert.equal(order.id, partial.id);
    const complete = JSON.parse(order.fields);
    assert.equal(complete.complete, true);
    assert.equal(complete.merchant, "小象超市");
    assert.equal(complete.merchant_source, "annotation");
    assert.equal(complete.paid_amount, "101.97");
    assert.equal(complete.items.length, 12);
    assert.equal(complete.coverage.segments.length, 7);
    assert.deepEqual(complete.missing_fields, ["order_id"]);
    for (const q of ["小象超市", "合成食物", "订单长截图"]) {
      const page = await queries.lifeSearch(context, {
        q,
        view: "events",
        types: ["library"],
        from_on: "2026-12-27",
        to_on_exclusive: "2026-12-28",
      });
      assert.equal(page.items.length, 1);
      assert.equal(page.items[0]!.capture_order_id, order.id);
    }
    const detail = await queries.captureRecord(context, { kind: "capture_order", id: order.id });
    assert.ok(detail.kind === "capture_order");
    assert.equal(detail.record.source_ids.length, 7);
    assert.equal(order.record_id, null);
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 0);
    const duplicate = await save(3, "店铺：其他合成商店\n订单状态：已完成");
    assert.ok(duplicate.item_id);
    const ambiguous = await read();
    assert.equal(ambiguous.conflict, true);
    assert.equal(JSON.parse(ambiguous.fields).complete, false);
    assert.deepEqual(JSON.parse(ambiguous.fields).coverage.duplicate_parts, [3]);
  },
);

test(
  "conflicting page totals preserve searchable evidence but exclude disputed order items",
  pgOnly,
  async (t) => {
    const { context, pool, queries, run } = await reviewFixture(t);
    const assets = new AssetService(pool);
    for (const [position, name] of [
      ["1/2", "合成苹果"],
      ["1/3", "合成橙子"],
      ["2/3", "合成小米"],
    ] as const) {
      const asset = await assets.store(context.subjectId, "image/png", Buffer.from(position + name));
      await run("life.capture_screenshot", {
        title: `订单长截图 · 第 ${position} 段`,
        app_package: "example.shop",
        batch_id: "order_mismatched_pages",
        captured_at: "2026-12-27T08:21:00Z",
        time_zone: "Asia/Shanghai",
        recognition: "save",
        text: `### 商品明细\n商品名称：${name}\n数量：1盒`,
        asset_version_id: asset.asset_version_id,
      });
    }
    const workspace = await queries.captureWorkspace(context, {
      date: "2026-12-27",
      time_zone: "Asia/Shanghai",
    });
    assert.equal(workspace.orders.length, 1);
    const order = workspace.orders[0]!;
    assert.equal(order.conflict, true);
    const fields = JSON.parse(order.fields);
    assert.equal(fields.complete, false);
    assert.deepEqual(fields.coverage.conflicting_parts, [1]);
    assert.equal(fields.product, "合成小米");
    assert.equal(fields.items.length, 1);
    const page = await queries.lifeSearch(context, { q: "合成苹果", view: "events", types: ["library"] });
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0]!.capture_order_id, order.id);
    const detail = await queries.captureRecord(context, { kind: "capture_order", id: order.id });
    assert.ok(detail.kind === "capture_order");
    assert.equal(detail.record.source_ids.length, 3);
    assert.deepEqual(JSON.parse(detail.record.fields), fields);
  },
);

test(
  "order screenshots follow explicit purchases across every read without creating payment facts",
  pgOnly,
  async (t) => {
    const { pool, context, run, queries } = await reviewFixture(t);
    const restricted = { ...context, effects: new Set(["library.item.read"]) };
    const date = "2026-12-27",
      time_zone = "Asia/Shanghai";
    const parts = [];
    for (const n of [1, 2, 3]) {
      const asset = await new AssetService(pool).store(
        context.subjectId,
        "image/png",
        Buffer.from("receipt part " + n),
      );
      const result = await run("life.capture_screenshot", {
        title: "订单长截图 · 第 " + n + "/3 段",
        asset_version_id: asset.asset_version_id,
        app_package: "com.sankuai.meituan",
        batch_id: "order_ledger_lookup",
        recognition: "save",
        captured_at: "2026-12-27T08:21:00Z",
        time_zone,
        text:
          "### 商品明细\n商品名称：合成商品" +
          n +
          "\n数量：1" +
          (n === 3 ? "\n### 价格明细与合计\n整单实付：101.97元" : "") +
          (n === 1 ? "\n商户名称：合成小店" : ""),
      });
      parts.push({ id: String(result.actual_values.library_item_id), revision: 1 });
    }
    const workspace = async (ctx = context) =>
      (await queries.captureWorkspace(ctx, { date, time_zone })).orders[0]!;
    const initial = await workspace();
    assert.equal(initial.conflict, false, initial.fields);
    const detail = async (ctx = context) => {
      const result = await queries.captureRecord(ctx, { kind: "capture_order", id: initial.id });
      assert.ok(result.kind === "capture_order");
      return result.record;
    };
    const { source_ids } = await detail();
    assert.equal(source_ids.length, 3);
    const create = async () => {
      const payment = await run("money.record_entry", {
        occurred_on: date,
        time_zone,
        entry_type: "expense",
        amount: "101.97",
        currency: "CNY",
        counterparty: "合成小店",
      });
      return String(payment.actual_values.record_id);
    };
    const attach = async (record_id: string, library_items: { id: string; revision: number }[]) =>
      run("life.enrich_purchase", {
        record_id,
        expected_revision: 1,
        scene: "delivery",
        merchant_name_raw: "合成小店",
        items: [{ raw_name: "合成商品" }],
        library_items,
        reason: "核对原图",
      });
    const rid = await create();
    assert.equal((await workspace()).record_id, null, "same date, merchant and amount are insufficient");
    const linked = await attach(rid, parts.slice(1));
    assert.equal((await workspace()).record_id, rid);
    assert.equal((await detail()).record_id, rid);
    const first = parts[0]!.id;
    const id = source_ids[0]!;
    const check = async (ctx: typeof context, expected: string | null) => {
      const source = await queries.activitySource(ctx, { id });
      assert.equal(source.capture_order_id, initial.id);
      assert.equal(source.consumption_record_id, expected);
      assert.equal(source.linked_ledger?.record_id, expected ?? undefined);
      assert.equal((await queries.activityOrder(ctx, { id })).consumption_record_id ?? null, expected);
      assert.equal(
        (await queries.libraryItem(ctx, first)).payment_observation?.consumption_record_id ?? null,
        expected,
      );
      const search = await queries.lifeSearch(ctx, { q: "合成商品1", types: ["library"], view: "events" });
      assert.equal(search.items.length, 1);
      assert.equal(search.items[0]!.record_id ?? null, expected);
      const hits = captureSearchResultSchema.parse(
        await queries.captureCompletion(ctx, "life.capture_search", {
          q: "合成商品",
          from_on: date,
          to_on_exclusive: "2026-12-28",
          time_zone,
          kind: "screen_text",
        }),
      );
      assert.equal(hits.items.length, 3);
      for (const hit of hits.items) assert.equal(hit.linked_ledger?.record_id ?? null, expected);
    };
    await check(context, rid);
    await check(restricted, null);
    assert.equal((await workspace(restricted)).record_id, null);
    assert.equal((await detail(restricted)).record_id, null);
    const other = await create();
    await attach(other, [parts[0]!]);
    assert.equal((await workspace()).conflict, true);
    assert.equal((await detail()).record_id, null);
    await check(context, null);
    await run("life.void_purchase", { record_id: other, expected_revision: 2, reason: "撤销重复合成记录" });
    assert.equal((await workspace()).record_id, rid);
    assert.equal((await detail()).conflict, false);
    // The secondary source alone must still link the whole batch. A removed
    // screenshot cannot supply evidence, even while its Library original exists.
    await pool.query("update capture_screenshot_sources set deleted_at=now() where item_id=$1", [
      parts[1]!.id,
    ]);
    assert.equal((await detail()).record_id, rid);
    await pool.query("update capture_screenshot_sources set deleted_at=now() where item_id=$1", [
      parts[2]!.id,
    ]);
    assert.equal((await detail()).record_id, null);
    await pool.query("update capture_screenshot_sources set deleted_at=null where item_id=$1", [
      parts[1]!.id,
    ]);
    // Legacy single-source purchases have no junction rows.
    await pool.query("delete from purchase_source_links where purchase_id=$1", [
      linked.actual_values.purchase_id,
    ]);
    assert.equal((await detail()).record_id, rid);
    await pool.query("update capture_screenshot_sources set deleted_at=null where item_id=$1", [
      parts[2]!.id,
    ]);
    await run("life.void_purchase", { record_id: rid, expected_revision: 2, reason: "撤销合成记录" });
    assert.equal((await workspace()).record_id, null);
    await check(context, null);
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 2);
  },
);
