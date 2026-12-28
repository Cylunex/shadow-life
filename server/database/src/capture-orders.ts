import { associateAlipayRefund } from "./capture-refunds.js";
import { findBankPayment } from "./cross-channel-payment.js";
import { paymentCaptureContextSchema } from "@shadow/contracts";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { ExecutionResult, UniversalCommandEnvelope } from "@shadow/contracts";
import {
  alipayRefundDetail,
  readTakeoutCapture,
  inspectActivityOrder,
  mergeOrderObservations,
  capturedPaymentIdentity,
  capturedPaymentPlatform,
  missingPaymentEvidence,
  parseMoneyStatement,
  type StatementCandidate,
  type RequestContext,
} from "@shadow/kernel";
type DB = Pick<NodePgDatabase<any>, "execute">;
type Result = { resources: ExecutionResult["resources"]; actualValues: ExecutionResult["actual_values"] };
type NestedWrite = (command: UniversalCommandEnvelope) => Promise<Result>;

async function orderEvidence(db: DB, subject: string, orderId: string, platform: string) {
  const { rows } = await db.execute(sql`
    select a.text, a.payment_context
    from capture_order_sources s
    join activity_captures a on a.id=s.capture_id and a.subject_id=${subject} and a.deleted_at is null
    where s.order_id=${orderId} order by a.started_at, a.id`);
  const texts = rows.map((row) => String(row.text ?? ""));
  const observations = rows.map((row, index) =>
    inspectActivityOrder(
      texts[index]!,
      platform,
      paymentCaptureContextSchema.safeParse(row.payment_context).success,
    ),
  );
  return { texts, observations };
}

// Within one command all evidence is available before a ledger decision. A
// contradiction later in the batch must not leave an earlier frame booked.
export async function associateCapturedOrders(
  db: DB,
  subject: string,
  captures: string[],
  context: RequestContext | undefined,
  nextId: (kind: string) => string,
  nested: NestedWrite,
  commandId: string,
  recordExpense: boolean,
  created: Set<string>,
): Promise<ExecutionResult["resources"]> {
  const resources: ExecutionResult["resources"] = [];
  const pending = new Map<string, string>();
  const apply = (id: string, deferred?: Map<string, string>) =>
    associateCapturedOrder(
      db,
      subject,
      id,
      context,
      nextId,
      nested,
      commandId,
      recordExpense,
      created,
      deferred,
    );
  if (captures.length > 1) {
    for (const id of captures) await apply(id, pending);
  }
  // A single batch may contain the refund before its original debit.
  const ordered = [...pending].sort(
    ([a], [b]) => Number(a.startsWith("refund:")) - Number(b.startsWith("refund:")),
  );
  for (const id of captures.length > 1 ? ordered.map(([, id]) => id) : captures) {
    const linked = await apply(id);
    if (linked) resources.push(...linked);
  }
  return resources;
}

async function associateCapturedOrder(
  db: DB,
  subject: string,
  captureId: string,
  context: RequestContext | undefined,
  nextId: (kind: string) => string,
  nested: NestedWrite,
  commandId: string,
  recordExpense: boolean,
  created: Set<string>,
  deferred?: Map<string, string>,
): Promise<ExecutionResult["resources"] | undefined> {
  const captured = (
    await db.execute(sql`select * from activity_captures where id=${captureId} and subject_id=${subject}
   and kind='screen_text' and deleted_at is null for update`)
  ).rows[0];
  if (!captured) return;
  const image = ["screenshot_capture", "screenshot_ocr"].includes(String(captured.device_id))
    ? (
        await db.execute(sql`select shot.recognition_mode,orders.item_id is not null as order_image
       from capture_screenshot_sources shot left join order_screenshot_sources orders using(subject_id,item_id)
       where shot.subject_id=${subject} and shot.item_id=${String(captured.source_id)}`)
      ).rows[0]
    : undefined;
  const saveOnly = image?.recognition_mode === "save" && !recordExpense;
  const excluded =
    !captured.app_package || String(captured.device_id).startsWith("restore_") || image?.order_image;
  if ((saveOnly || (excluded && recordExpense)) && captured.expense_requested == null) {
    await db.execute(sql`update activity_captures set expense_requested=false
     where subject_id=${subject} and id=${captureId}`);
  }
  if (excluded) return;
  // Explicit gestures are a write intent, independent of the background collection switch.
  // Reprocessing a saved source keeps its original platform/account even if settings changed.
  const associated = (
    await db.execute(
      sql`select o.platform,o.source_account from capture_orders o join capture_order_sources s on s.order_id=o.id where o.subject_id=${subject} and s.capture_id=${captureId} order by o.id limit 1`,
    )
  ).rows[0];
  const configured = (
    await db.execute(
      sql`select * from capture_order_rules where subject_id=${subject} and app_package=${String(captured.app_package)}`,
    )
  ).rows[0];
  const observedContext = paymentCaptureContextSchema.safeParse(captured.payment_context);
  const paymentContext = observedContext.success ? observedContext.data : undefined;
  const paymentPlatform = capturedPaymentPlatform(String(captured.app_package));
  const takeout = readTakeoutCapture(String(captured.text));
  const rule: Record<string, unknown> | undefined = takeout
    ? {
        platform: takeout.platform,
        source_account: configured?.platform === takeout.platform ? configured.source_account : "default",
      }
    : recordExpense
      ? (associated ??
        paymentContext ??
        configured ??
        (paymentPlatform ? { platform: paymentPlatform, source_account: "default" } : undefined))
      : configured?.enabled
        ? { ...configured, ...associated }
        : undefined;
  const platformName = String(rule?.platform ?? paymentPlatform ?? "generic");
  const observation = inspectActivityOrder(
    String(captured.text ?? ""),
    platformName,
    Boolean(paymentContext),
  );
  const refund =
    paymentPlatform === "alipay" && platformName === "alipay" && alipayRefundDetail(String(captured.text));
  if (refund) {
    // Explicit shake or backfill only. No automatic, restored or screenshot-based refund.
    if (
      !rule ||
      paymentContext ||
      image ||
      !recordExpense ||
      !context?.effects.has("money.entry.write") ||
      !context.effects.has("life.purchase.write")
    )
      return;
    await db.execute(
      sql`update activity_captures set expense_requested=true where id=${captureId} and subject_id=${subject}`,
    );
    if (!refund.receipt) return;
    return associateAlipayRefund(db, {
      subject,
      captureId,
      account: String(rule.source_account),
      zone: String(captured.time_zone),
      receipt: refund.receipt,
      observation,
      created,
      commandId,
      nextId,
      nested,
      deferred,
    });
  }
  // Save-only can retain an observation under the original wallet account for
  // read-only reconciliation. Never let it request a new expense or bridge orders.
  if (saveOnly) {
    if (!rule || takeout || !paymentPlatform || paymentPlatform !== platformName) return;
    const evidence = mergeOrderObservations([observation]);
    if (evidence.conflict || missingPaymentEvidence(platformName, evidence)) return;
  }
  // A background rule must not turn every screen in a payment app into a reminder.
  const authorizedAuto =
    !saveOnly &&
    rule?.auto_accounting &&
    (!associated ||
      (associated.platform === configured?.platform &&
        associated.source_account === configured?.source_account));
  const requested =
    !takeout &&
    !("direction" in observation && observation.direction === "refund") &&
    Boolean(
      recordExpense ||
      (authorizedAuto &&
        (observation.order_id || observation.transaction_id) &&
        observation.status === "paid"),
    );
  if (!saveOnly && (requested || (rule && !!(observation.transaction_id || observation.order_id))))
    await db.execute(sql`update activity_captures set expense_requested=coalesce(expense_requested,false) or ${requested}
   where subject_id=${subject} and id=${captureId} and deleted_at is null
    and expense_requested is distinct from (coalesce(expense_requested,false) or ${requested})`);
  if (!rule || !captured.text) return;
  async function recordResources(recordId: string): Promise<ExecutionResult["resources"]> {
    const rows = (
      await db.execute(
        sql`select r.id,r.revision,m.id money_id,m.revision money_revision from consumption_records r join money_entries m on m.record_id=r.id and m.subject_id=${subject} where r.id=${recordId} and r.subject_id=${subject} and r.state='confirmed' and m.entry_type='expense'`,
      )
    ).rows;
    return rows.flatMap((r) => [
      { type: "consumption_record" as const, id: String(r.id), revision: Number(r.revision) },
      { type: "money_entry" as const, id: String(r.money_id), revision: Number(r.money_revision) },
    ]);
  }
  const wallet = platformName === "alipay" || platformName === "wechat";
  const identity = wallet
    ? (observation.transaction_id ?? observation.order_id)
    : (observation.order_id ?? observation.transaction_id);
  if (!identity) return;
  const identityKind =
    observation.transaction_id && (wallet || !observation.order_id) ? "transaction" : "order";
  // Compare like identities. An order number is not interchangeable with a wallet
  // transaction number. Two real payments may even share a merchant order number.
  const found = await db.execute(sql`select * from capture_orders o where subject_id=${subject}
   and platform=${platformName} and source_account=${String(rule.source_account)} and identity_kind<>'refund' and (
      (identity_kind=${identityKind} and external_id=${identity})
      or (fields->>'transaction_id'=${observation.transaction_id})
      or (fields->>'order_id'=${observation.order_id} and
         (not ${wallet} or ${observation.transaction_id}::text is null or fields->>'transaction_id' is null))
      or exists(select 1 from capture_order_sources where capture_id=${captureId} and order_id=o.id)
   ) order by id for update`);
  if (saveOnly && found.rows.length) {
    const existing = found.rows[0]!;
    const fields = existing.fields as Record<string, unknown>;
    if (
      found.rows.length !== 1 ||
      existing.conflict ||
      existing.status !== "paid" ||
      fields.transaction_id !== observation.transaction_id ||
      fields.paid_amount !== observation.paid_amount
    )
      return;
    // A saved image with conflicting details must not change a previously verified order.
    const prior = await orderEvidence(db, subject, String(existing.id), platformName);
    if (mergeOrderObservations([...prior.observations, observation]).conflict) return;
  }
  if (found.rows.length > 1) {
    const ids = found.rows.map((r) => String(r.id)),
      records = new Set(found.rows.map((r) => r.record_id).filter(Boolean));
    const previous = await db.execute(
      sql`select a.text,a.payment_context from capture_order_sources s join activity_captures a on a.id=s.capture_id and a.deleted_at is null where s.order_id in (${sql.join(
        ids.map((value) => sql`${value}`),
        sql`,`,
      )})`,
    );
    const combined = mergeOrderObservations([
      ...previous.rows.map((r) =>
        inspectActivityOrder(
          String(r.text ?? ""),
          String(rule.platform),
          paymentCaptureContextSchema.safeParse(r.payment_context).success,
        ),
      ),
      observation,
    ]);
    if (!observation.order_id || !observation.transaction_id || records.size > 1 || combined.conflict) {
      // A disputed bridge belongs to neither order. Retain both strong identities.
      await db.execute(
        sql`update activity_captures set expense_identity_conflict=true where id=${captureId} and subject_id=${subject}`,
      );
      return;
    }
    const canonical = found.rows.find((r) => r.record_id) ?? found.rows[0]!;
    for (const obsolete of found.rows.filter((r) => r.id !== canonical.id)) {
      const pending = deferred?.get(String(obsolete.id));
      if (deferred && pending) {
        deferred.delete(String(obsolete.id));
        if (!deferred.has(String(canonical.id))) deferred.set(String(canonical.id), pending);
      }
      await db.execute(
        sql`insert into capture_order_sources(order_id,capture_id,fields) select ${String(canonical.id)},capture_id,fields from capture_order_sources where order_id=${String(obsolete.id)} on conflict do nothing`,
      );
      await db.execute(sql`delete from capture_order_sources where order_id=${String(obsolete.id)}`);
      await db.execute(sql`delete from capture_orders where id=${String(obsolete.id)}`);
    }
    found.rows = [canonical];
  }
  const old = found.rows[0],
    id = old ? String(old.id) : nextId("capture_order");
  if (captured.expense_identity_conflict)
    await db.execute(
      sql`update activity_captures set expense_identity_conflict=false where id=${captureId} and subject_id=${subject}`,
    );
  if (!old)
    await db.execute(
      sql`insert into capture_orders(id,subject_id,platform,source_account,external_id,identity_kind,fields,status) values(${id},${subject},${String(rule.platform)},${String(rule.source_account)},${identity},${identityKind},'{}','unknown')`,
    );
  await db.execute(
    sql`insert into capture_order_sources(order_id,capture_id,fields) values(${id},${captureId},${JSON.stringify(observation)}::jsonb) on conflict(order_id,capture_id) do update set fields=excluded.fields`,
  );
  if (saveOnly && old) return;
  const evidence = old
    ? await orderEvidence(db, subject, id, platformName)
    : { texts: [String(captured.text)], observations: [observation] };
  const merged = mergeOrderObservations(evidence.observations);
  // A read or a later source must never silently change a manually corrected or voided payment.
  if (old?.record_id) {
    const matching =
      await db.execute(sql`select 1 from consumption_records r join money_entries m on m.record_id=r.id
     where r.subject_id=${subject} and m.subject_id=r.subject_id and r.id=${String(old.record_id)}
       and r.state='confirmed' and m.entry_type='expense' and m.currency='CNY'
       and (${merged.fields.paid_amount ?? null}::numeric is null or m.amount=${merged.fields.paid_amount ?? null}::numeric)`);
    if (
      !matching.rowCount ||
      merged.fields.direction === "income" ||
      merged.fields.payment_currency === "other" ||
      (merged.status === "paid" && !merged.fields.paid_amount)
    )
      merged.conflict = true;
  }
  await db.execute(
    sql`update capture_orders set fields=${JSON.stringify(merged.fields)}::jsonb,status=${merged.status},conflict=${merged.conflict} where id=${id}`,
  );
  if (takeout || saveOnly) return; // Order observations never create another payment.
  if (deferred) {
    // Attribute creation to the first source that completed the evidence,
    // never a later duplicate or an unrelated coupon from the same screen.
    if (
      requested &&
      !deferred.has(id) &&
      !merged.conflict &&
      (old?.record_id || !missingPaymentEvidence(platformName, merged))
    ) {
      deferred.set(id, captureId);
    }
    return;
  }
  if (old?.record_id)
    return recordExpense && !merged.conflict ? recordResources(String(old.record_id)) : undefined;
  if (!requested || merged.conflict || missingPaymentEvidence(platformName, merged)) return;
  if (!context?.effects.has("money.entry.write") || !context.effects.has("life.purchase.write")) return;
  const fields = merged.fields,
    external = capturedPaymentIdentity(String(rule.platform), fields);
  if (typeof external !== "string" || !fields.paid_amount || !fields.payment_time) return;
  // Keep the staging fingerprint stable when the card label arrives late. Apply
  // the explicit method only on confirmation of a new entry, never on an old one.
  const method = fields.payment_method === "bank_card";
  const row = {
    transaction_id: external,
    date: fields.payment_time,
    type: "expense",
    amount: fields.paid_amount,
    merchant: fields.merchant,
    currency: "CNY",
    note: fields.product,
    订单号: external,
    订单提交时间: fields.payment_time,
    订单状态: "交易成功",
    实付金额: fields.paid_amount,
    店铺名称: fields.merchant,
    商品名称: fields.product,
    交易单号: external,
    交易日期: fields.payment_time,
    交易成功时间: fields.payment_time,
    交易状态: "交易成功",
    当前状态: "交易成功",
    "收/支": "支出",
    交易类型: "支付",
    交易对方: fields.merchant,
    金额: fields.paid_amount,
    币种: "CNY",
  };
  const platform = String(rule.platform) as Parameters<typeof parseMoneyStatement>[0]["platform"],
    content = JSON.stringify([row]);
  const [parsed] = parseMoneyStatement({
    format: "json",
    content,
    timeZone: String(captured.time_zone),
    platform: platform!,
  });
  if (!parsed || parsed.issues.length || !parsed.proposed.occurred_at) return;
  // Use the same staging and final identity checks as file imports; auto-accept only the new clean candidate.
  const staged = await nested({
    protocol: "shadow.command",
    command_id: commandId,
    capability: "money.stage_import",
    input: {
      format: "json",
      content,
      source_name: paymentContext
        ? "Android 付款后自动记账"
        : recordExpense
          ? "Android 摇一摇记账"
          : "Android 已授权自动采集",
      platform: platform!,
      source_account: String(rule.source_account),
      time_zone: String(captured.time_zone),
    },
  });
  const batch = String(staged.actualValues.batch_id);
  const candidate = (
    await db.execute<StatementCandidate>(
      sql`select * from money_import_candidates where batch_id=${batch} and subject_id=${subject} order by position limit 1 for update`,
    )
  ).rows[0];
  if (!candidate) return staged.resources;
  const needsEvidence = candidate.issues.includes("possible_existing_payment");
  if (
    candidate.proposed.entry_type !== "expense" ||
    candidate.issues.some((issue) => issue !== "possible_existing_payment")
  ) {
    await db.execute(sql`update capture_orders set conflict=true where id=${id}`);
    return staged.resources;
  }
  if (candidate.linked_record_id || candidate.duplicate_of_record_id) {
    const recordId = String(candidate.linked_record_id ?? candidate.duplicate_of_record_id);
    await db.execute(sql`update capture_orders set record_id=${recordId} where id=${id}`);
    return [...staged.resources, ...(await recordResources(recordId))];
  }
  if (candidate.status !== "pending" && !(candidate.status === "invalid" && needsEvidence))
    return staged.resources;
  // Late merchant/product text can change the staging hash. Only reconsider a
  // prior automatic mail hold on the very same payment, never a pending file.
  const held = candidate.duplicate_of_candidate_id
    ? (
        await db.execute<{ id: string; revision: number }>(sql`
   select id,revision from money_import_candidates where subject_id=${subject}
     and id=${candidate.duplicate_of_candidate_id} and platform=${platform} and source_account=${candidate.source_account}
     and external_id=${external} and identity_kind='expense' and status='invalid'
     and issues='["possible_existing_payment"]'::jsonb
     and source_proposed->>'occurred_at'=${parsed.proposed.occurred_at}
     and source_proposed->>'amount'=${parsed.proposed.amount} and source_proposed->>'currency'='CNY'
     for update`)
      ).rows[0]
    : undefined;
  if (candidate.duplicate_of_candidate_id && !held) return staged.resources;
  const { amount, occurred_at } = parsed.proposed;
  if (
    (platform === "alipay" || platform === "wechat") &&
    candidate.proposed.entry_type === "expense" &&
    amount &&
    occurred_at
  ) {
    const match = await findBankPayment(
      db,
      subject,
      { amount, occurred_at },
      String(fields.payment_time),
      evidence.texts,
    );
    if (match.action === "review") {
      await db.execute(sql`update capture_orders set conflict=true where id=${id}`);
      if (!needsEvidence)
        await db.execute(sql`update money_import_candidates set status='invalid',issues='["possible_existing_payment"]'::jsonb,
       revision=revision+1,updated_at=now() where id=${candidate.id}`);
      return staged.resources;
    }
    if (match.action === "link") {
      // This batch contains exactly one capture. Bind its platform identity to the existing
      // record so subsequent file imports and retries also see a confirmed transaction.
      await db.execute(sql`update money_import_candidates set status='confirmed',linked_record_id=${match.recordId},
       decision_reason='同一信用卡、实付金额和支付时刻，关联已有邮件账单',issues='[]'::jsonb,
       revision=revision+1,updated_at=now() where id=${candidate.id}`);
      await db.execute(sql`update money_import_batches set status='completed' where id=${batch}`);
      await db.execute(sql`update capture_orders set record_id=${match.recordId} where id=${id}`);
      const superseded = held
        ? await nested({
            protocol: "shadow.command",
            command_id: commandId,
            capability: "money.resolve_import_candidate",
            input: {
              candidate_id: held.id,
              expected_revision: held.revision,
              decision: "ignore",
              remember_rule: false,
              reason: "同一付款已由后续卡号证据关联原邮件账单",
            },
          })
        : undefined;
      return [
        ...staged.resources,
        ...(superseded?.resources ?? []),
        { type: "money_import_candidate", id: candidate.id, revision: candidate.revision + 1 },
        ...(await recordResources(match.recordId)),
      ];
    }
  }
  if (held) return staged.resources;
  const confirmed = await nested({
    protocol: "shadow.command",
    command_id: commandId,
    capability: "money.resolve_import_candidate",
    input: {
      candidate_id: String(candidate.id),
      expected_revision: Number(candidate.revision),
      decision: "confirm",
      ...(method ? { corrections: { payment_method: "bank_card" } } : {}),
      remember_rule: false,
      reason: paymentContext
        ? "用户已开启付款后识别，页面具有交易身份、实付和付款时间证据"
        : recordExpense
          ? "用户主动摇一摇或明确补录，来源具有身份、实付和支付时间证据"
          : "用户已开启明确平台账号的自动记账，来源具有身份、实付和支付时间证据",
    },
  });
  await db.execute(
    sql`update capture_orders set record_id=${String(confirmed.actualValues.record_id)} where id=${id}`,
  );
  created.add(captureId);
  return [...staged.resources, ...confirmed.resources];
}
