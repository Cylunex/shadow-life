import { readCaptureMoments } from "./capture-moments.js";
import { captureCompletionWrites } from "@shadow/contracts";
import { assistantRequest } from "@shadow/kernel";
import { readOrderLedgerLinks } from "./order-screenshots.js";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  type captureExportResultSchema,
  capturePolicySchema,
  setCapturePolicySchema,
  defaultTakeoutRule,
  setTakeoutReminderSchema,
  classifyActivitySchema,
  reclassifyActivitiesSchema,
  captureGoalSchema,
  protectCaptureSchema,
  restoreActivitiesSchema,
  captureCleanupSchema,
  restoreRecordingSchema,
  restoreScreenshotSchema,
  type UniversalCommandEnvelope,
  type ExecutionResult,
} from "@shadow/contracts";
import {
  calendarCaptureRange,
  capturedUnionSeconds,
  summarizeCaptureIntervals,
  classifyCapture,
  conflict,
  permissionDenied,
  sha256Fingerprinter,
  type RequestContext,
} from "@shadow/kernel";
import { configuredTranscriber } from "./recording-worker.js";
type DB = Pick<NodePgDatabase<any>, "execute">;
type Result = { resources: ExecutionResult["resources"]; actualValues: ExecutionResult["actual_values"] };
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
export async function capturePolicy(db: DB, subject: string) {
  const row = (await db.execute(sql`select * from capture_policies where subject_id=${subject}`)).rows[0];
  return { row, policy: capturePolicySchema.parse(row?.policy ?? {}) };
}
async function projectAllowed(db: DB, subject: string, id: string | null, context: RequestContext) {
  if (!id) return;
  if (!context.effects.has("life.project.write") || !context.effects.has("life.project.read"))
    throw permissionDenied("life.project.write");
  if (
    !(
      await db.execute(
        sql`select 1 from life_projects where id=${id} and subject_id=${subject} and state='active'`,
      )
    ).rowCount
  )
    throw conflict("项目不可用");
}
export async function initializeCaptureClassification(db: DB, subject: string, id: string) {
  const row = (
    await db.execute(
      sql`select a.*,r.behavior rule_behavior,r.life_domain rule_domain,r.project_id rule_project from activity_captures a left join capture_app_rules r on r.subject_id=a.subject_id and r.app_package=a.app_package where a.id=${id} and a.subject_id=${subject} and a.deleted_at is null`,
    )
  ).rows[0];
  if (!row) return;
  const inferred = classifyCapture(
    String(row.kind),
    row.app_category as string | undefined,
    row.text as string | undefined,
    row.app_package as string | undefined,
  );
  await db.execute(
    sql`insert into capture_classifications(capture_id,subject_id,behavior,life_domain,project_id,origin) values(${id},${subject},${row.rule_behavior ?? inferred.behavior},${row.rule_domain ?? inferred.life_domain},${row.rule_project ?? null},${row.rule_behavior ? "app_rule" : inferred.origin}) on conflict do nothing`,
  );
}
export async function writeCaptureCompletion(
  db: DB,
  subject: string,
  command: UniversalCommandEnvelope,
  context: RequestContext | undefined,
  nextId: (type: string) => string,
  nested: (value: UniversalCommandEnvelope) => Promise<Result>,
): Promise<Result | undefined> {
  const name = command.capability;
  if (
    ![
      "life.set_capture_visibility",
      "life.restore_recording",
      "life.restore_screenshot",
      "life.set_capture_policy",
      "life.set_takeout_reminder",
      "life.classify_activity",
      "life.reclassify_activities",
      "life.set_capture_goal",
      "life.protect_capture",
      "life.restore_activities",
      "life.cleanup_captures",
    ].includes(name)
  )
    return;
  if (!context) throw permissionDenied("library.item.write");
  const result = (id: string, revision: number, values: Result["actualValues"] = {}): Result => ({
    resources: [{ type: "activity_capture", id, revision }],
    actualValues: values,
  });
  if (name === "life.set_capture_visibility") {
    if (assistantRequest(context)) throw permissionDenied("library.item.write");
    const value = captureCompletionWrites[name].parse(command.input);
    const updated =
      await db.execute(sql`update activity_captures set assistant_excluded=${value.excluded},material_updated_at=clock_timestamp()
      where id=${value.id} and revision=${value.expected_revision} and subject_id=${subject}
      and deleted_at is null and kind='screen_text' returning revision`);
    if (!updated.rowCount) throw conflict("屏幕材料已变化，请刷新");
    return result(value.id, Number(updated.rows[0]!.revision));
  }
  if (name === "life.set_takeout_reminder") {
    const { rule, expected_revision: revision } = setTakeoutReminderSchema.parse(command.input);
    const encoded = JSON.stringify(rule);
    const saved = (
      await db.execute(
        revision === 0
          ? sql`insert into takeout_reminders(id,subject_id,rule,revision)
            values(${nextId("takeout")},${subject},${encoded}::jsonb,1)
            on conflict(subject_id) do nothing returning id`
          : sql`update takeout_reminders set rule=${encoded}::jsonb,revision=revision+1,updated_at=now()
            where subject_id=${subject} and revision=${revision} returning id`,
      )
    ).rows[0];
    if (!saved) throw conflict("外卖提醒已变化，请刷新后再保存");
    return result(String(saved.id), revision + 1, { revision: revision + 1 });
  }
  if (name === "life.set_capture_policy") {
    const input = setCapturePolicySchema.parse(command.input);
    await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${subject + ":capture-policy"},14))`);
    const current = await capturePolicy(db, subject);
    if (Number(current.row?.revision ?? 0) !== input.expected_revision)
      throw conflict("采集策略已变化，请刷新");
    const id = String(current.row?.id ?? nextId("capture_policy")),
      policy = capturePolicySchema.parse(
        Object.fromEntries(Object.entries(input).filter(([key]) => key !== "expected_revision")),
      ),
      revision = input.expected_revision + 1;
    await db.execute(
      sql`insert into capture_policies(id,subject_id,revision,policy) values(${id},${subject},${revision},${JSON.stringify(policy)}::jsonb) on conflict(subject_id) do update set revision=excluded.revision,policy=excluded.policy,updated_at=clock_timestamp()`,
    );
    if (!policy.process_screenshots)
      await db.execute(
        sql`update library_processing_jobs set attempts=attempts+1,state='queued',lease_expires_at=null where subject_id=${subject} and capture_automatic and state='running'`,
      );
    if (!policy.process_recordings)
      await db.execute(
        sql`update capture_recording_segments set attempt=attempt+1,state='queued',lease_expires_at=null where subject_id=${subject} and deleted_at is null and state='running'`,
      );
    return result(id, revision, { revision });
  }
  if (name === "life.classify_activity") {
    const input = classifyActivitySchema.parse(command.input);
    await projectAllowed(db, subject, input.project_id, context);
    const row = (
      await db.execute(
        sql`select * from activity_captures where id=${input.id} and subject_id=${subject} and deleted_at is null for update`,
      )
    ).rows[0];
    if (!row) throw conflict("采集来源不可用");
    const before = (
      await db.execute(
        sql`select * from capture_classifications where capture_id=${input.id} and subject_id=${subject} for update`,
      )
    ).rows[0];
    if (Number(before?.revision ?? 0) !== input.expected_revision) throw conflict("活动分类已变化，请刷新");
    if (before)
      await db.execute(
        sql`insert into capture_classification_history(capture_id,revision,snapshot) values(${input.id},${Number(before.revision)},${JSON.stringify(before)}::jsonb)`,
      );
    const revision = input.expected_revision + 1;
    await db.execute(
      sql`insert into capture_classifications(capture_id,subject_id,revision,behavior,life_domain,project_id,origin) values(${input.id},${subject},${revision},${input.behavior},${input.life_domain},${input.project_id},'user') on conflict(capture_id) do update set revision=excluded.revision,behavior=excluded.behavior,life_domain=excluded.life_domain,project_id=excluded.project_id,origin='user'`,
    );
    if (input.remember_app && row.app_package)
      await db.execute(
        sql`insert into capture_app_rules(subject_id,app_package,behavior,life_domain,project_id) values(${subject},${String(row.app_package)},${input.behavior},${input.life_domain},${input.project_id}) on conflict(subject_id,app_package) do update set behavior=excluded.behavior,life_domain=excluded.life_domain,project_id=excluded.project_id`,
      );
    await db.execute(
      sql`update activity_captures set material_updated_at=clock_timestamp() where id=${input.id}`,
    );
    return result(input.id, revision, { classification_revision: revision });
  }
  if (name === "life.reclassify_activities") {
    const input = reclassifyActivitiesSchema.parse(command.input),
      resources: ExecutionResult["resources"] = [];
    for (const id of [...new Set(input.ids)].sort()) {
      const row = (
        await db.execute(
          sql`select a.id,c.revision,c.origin,c.behavior,c.life_domain,c.project_id from activity_captures a left join capture_classifications c on c.capture_id=a.id where a.id=${id} and a.subject_id=${subject} and a.deleted_at is null for update of a`,
        )
      ).rows[0];
      if (!row) throw conflict("采集来源不可用");
      if (row.origin === "user") {
        resources.push({ type: "activity_capture", id, revision: Number(row.revision ?? 1) });
        continue;
      }
      if (row.revision)
        await db.execute(
          sql`insert into capture_classification_history(capture_id,revision,snapshot) values(${id},${Number(row.revision)},${JSON.stringify(row)}::jsonb)`,
        );
      await db.execute(sql`delete from capture_classifications where capture_id=${id}`);
      await initializeCaptureClassification(db, subject, id);
      const revision = Number(row.revision ?? 0) + 1;
      await db.execute(sql`update capture_classifications set revision=${revision} where capture_id=${id}`);
      await db.execute(
        sql`update activity_captures set material_updated_at=clock_timestamp() where id=${id}`,
      );
      resources.push({ type: "activity_capture", id, revision });
    }
    return { resources, actualValues: { referenced: resources.length } };
  }
  if (name === "life.protect_capture") {
    const input = protectCaptureSchema.parse(command.input),
      table = input.kind === "recording" ? "capture_recording_segments" : "activity_captures";
    const saved = await db.execute(
      sql`update ${sql.identifier(table)} set protected=${input.protected} where id=${input.id} and subject_id=${subject} and deleted_at is null returning id`,
    );
    if (!saved.rowCount) throw conflict("采集来源不可用");
    if (input.kind === "recording")
      await db.execute(
        sql`update activity_captures set protected=${input.protected} where source_id=${input.id} and subject_id=${subject} and device_id='recording_processor'`,
      );
    else
      await db.execute(
        sql`update capture_recording_segments set protected=${input.protected} where subject_id=${subject} and id=(select source_id from activity_captures where id=${input.id} and device_id='recording_processor')`,
      );
    return result(input.id, 1, { protected: input.protected });
  }
  if (name === "life.restore_recording") {
    const input = restoreRecordingSchema.parse(command.input);
    let last = 0;
    const duration = Date.parse(input.ended_at) - Date.parse(input.started_at);
    for (const span of input.spans) {
      if (span.start_ms < last || span.end_ms > duration) throw conflict("恢复转写时间戳不在录音范围内");
      last = span.end_ms;
    }
    const { spans, classification, ...segment } = input;
    const saved = await nested({
      protocol: "shadow.command",
      capability: "life.register_recording",
      command_id: command.command_id,
      input: segment,
    });
    const row = (
      await db.execute(
        sql`select deleted_at,state from capture_recording_segments where id=${input.segment_id} and subject_id=${subject} for update`,
      )
    ).rows[0]!;
    if (row.deleted_at) return saved;
    if (row.state === "queued") {
      await db.execute(
        sql`update capture_recording_segments set state='completed',spans=${JSON.stringify(spans)}::jsonb,processor_version='portable-user-restore',processed_at=clock_timestamp() where id=${input.segment_id}`,
      );
      const projected = await nested({
        protocol: "shadow.command",
        capability: "life.ingest_activity",
        command_id: command.command_id,
        input: {
          device_id: "recording_processor",
          items: [
            {
              source_id: input.segment_id,
              kind: "recording",
              title: input.title,
              started_at: input.started_at,
              ended_at: input.ended_at,
              time_zone: input.time_zone,
              text: spans
                .map((s) => s.text)
                .join("\n")
                .slice(0, 12000),
            },
          ],
        },
      });
      saved.resources.push(...projected.resources);
      if (classification) {
        let project: string | null = null;
        if (
          classification.project_id &&
          context.effects.has("life.project.read") &&
          context.effects.has("life.project.write") &&
          (
            await db.execute(
              sql`select 1 from life_projects where id=${classification.project_id} and subject_id=${subject}`,
            )
          ).rowCount
        )
          project = classification.project_id;
        await db.execute(
          sql`update capture_classifications set behavior=${classification.behavior},life_domain=${classification.life_domain},project_id=${project},origin='restored' where capture_id in(select id from activity_captures where subject_id=${subject} and device_id='recording_processor' and source_id=${input.segment_id})`,
        );
        await db.execute(
          sql`update capture_recording_segments set protected=${classification.protected} where id=${input.segment_id}`,
        );
        await db.execute(
          sql`update activity_captures set protected=${classification.protected} where subject_id=${subject} and device_id='recording_processor' and source_id=${input.segment_id}`,
        );
      }
    }
    return saved;
  }
  if (name === "life.restore_screenshot") {
    const input = restoreScreenshotSchema.parse(command.input);
    const present = (
      await db.execute(
        sql`select library_item_id from capture_restore_assets where subject_id=${subject} and archive_id=${input.archive_id} and source_id=${input.source_id}`,
      )
    ).rows[0];
    if (present)
      return {
        resources: [{ type: "library_item", id: String(present.library_item_id), revision: 1 }],
        actualValues: { library_item_id: String(present.library_item_id) },
      };
    const saved = await nested({
      protocol: "shadow.command",
      capability: "library.capture",
      command_id: command.command_id,
      input: {
        title: input.title,
        item_type: "image",
        tags: ["恢复的采集原件"],
        source: {
          kind: "image",
          asset_version_id: input.asset_version_id,
          captured_at: input.captured_at,
          time_zone: input.time_zone,
        },
      },
    });
    const library = String(saved.actualValues.library_item_id);
    await db.execute(
      sql`insert into capture_restore_assets(subject_id,archive_id,source_id,library_item_id) values(${subject},${input.archive_id},${input.source_id},${library})`,
    );
    await db.execute(
      sql`update activity_captures set library_item_id=${library} where subject_id=${subject} and device_id=${"restore_" + input.archive_id} and source_id=${input.source_id}`,
    );
    return saved;
  }
  if (name === "life.restore_activities") {
    const input = restoreActivitiesSchema.parse(command.input);
    await db.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${subject + ":restore:" + input.archive_id},16))`,
    );
    const previous = await db.execute(
      sql`select source_id from activity_captures where subject_id=${subject} and device_id=${"restore_" + input.archive_id}`,
    );
    const existing = new Set(previous.rows.map((r) => String(r.source_id)));
    const saved = await nested({
      protocol: "shadow.command",
      capability: "life.ingest_activity",
      command_id: command.command_id,
      input: { device_id: "restore_" + input.archive_id, items: input.items },
    });
    for (const classification of input.classifications) {
      if (existing.has(classification.source_id)) continue;
      const row = (
        await db.execute(
          sql`select id from activity_captures where subject_id=${subject} and device_id=${"restore_" + input.archive_id} and source_id=${classification.source_id} and deleted_at is null`,
        )
      ).rows[0];
      if (!row) continue;
      let project: string | null = null;
      if (
        classification.project_id &&
        context.effects.has("life.project.read") &&
        context.effects.has("life.project.write") &&
        (
          await db.execute(
            sql`select 1 from life_projects where subject_id=${subject} and id=${classification.project_id}`,
          )
        ).rowCount
      )
        project = classification.project_id;
      await db.execute(
        sql`update capture_classifications set behavior=${classification.behavior},life_domain=${classification.life_domain},project_id=${project},origin='restored' where capture_id=${String(row.id)} and origin<>'user'`,
      );
      await db.execute(
        sql`update activity_captures set protected=${classification.protected} where id=${String(row.id)}`,
      );
    }
    return saved;
  }
  if (name === "life.set_capture_goal") {
    if (!context.effects.has("agent.run")) throw permissionDenied("agent.run");
    const input = captureGoalSchema.parse(command.input);
    await projectAllowed(db, subject, input.project_id, context);
    const id = input.id ?? nextId("capture_goal");
    const before = (
      await db.execute(
        sql`select g.*,i.revision intention_revision from capture_goals g join agent_intentions i on i.id=g.intention_id and i.subject_id=g.subject_id where g.id=${id} and g.subject_id=${subject} for update of g`,
      )
    ).rows[0];
    if (
      input.id &&
      (!before ||
        Math.max(Number(before.revision), Number(before.intention_revision)) !== input.expected_revision)
    )
      throw conflict("目标已变化，请刷新");
    let ref: Record<string, unknown> = {};
    if (input.project_id) {
      const p = (
        await db.execute(
          sql`select revision from life_projects where id=${input.project_id} and subject_id=${subject}`,
        )
      ).rows[0]!;
      ref = { project_ref: { kind: "life_project", id: input.project_id, revision: Number(p.revision) } };
    }
    const intention = await nested({
      protocol: "shadow.command",
      command_id: command.command_id,
      capability: "agent.set_intention",
      input: {
        ...(before
          ? {
              id: String(before.intention_id),
              expected_revision: Number(before.intention_revision),
              reason: "用户更正采集时间目标",
            }
          : {}),
        key: "capture_goal_" + id,
        scope: "global",
        kind: "goal",
        category: "time_budget",
        statement: input.title,
        assertion: "explicit",
        minutes: input.minutes,
        state: input.active ? "active" : "archived",
        ...ref,
      },
    });
    await db.execute(
      sql`insert into capture_goals(id,subject_id,intention_id,behavior,life_domain,project_id,period,direction,active) values(${id},${subject},${String(intention.actualValues.id)},${input.behavior},${input.life_domain},${input.project_id},${input.period},${input.direction},${input.active}) on conflict(id) do update set behavior=excluded.behavior,life_domain=excluded.life_domain,project_id=excluded.project_id,period=excluded.period,direction=excluded.direction,active=excluded.active,revision=${Number(before?.intention_revision ?? 0) + 1}`,
    );
    return {
      resources: [...intention.resources, ...result(id, Number(before?.revision ?? 0) + 1).resources],
      actualValues: { goal_id: id, intention_id: String(intention.actualValues.id) },
    };
  }
  const input = captureCleanupSchema.parse(command.input),
    currentPolicy = await capturePolicy(db, subject),
    policy = currentPolicy.policy,
    resources: ExecutionResult["resources"] = [];
  let policyId = currentPolicy.row?.id;
  if (!policyId) {
    policyId = nextId("capture_policy");
    await db.execute(
      sql`insert into capture_policies(id,subject_id,policy) values(${policyId},${subject},${JSON.stringify(policy)}::jsonb) on conflict(subject_id) do nothing`,
    );
    policyId = (await db.execute(sql`select id from capture_policies where subject_id=${subject}`)).rows[0]!
      .id;
  }

  // Only source-owned data selected by the user's persisted policy is eligible.
  if (policy.screen_keep_days) {
    const eligible = await db.execute(
      sql`select id from activity_captures where subject_id=${subject} and kind='screen_text' and not protected and deleted_at is null and started_at<clock_timestamp()-${policy.screen_keep_days}*interval '1 day' order by started_at limit ${input.limit}`,
    );
    for (const r of eligible.rows) {
      const deleted = await nested({
        protocol: "shadow.command",
        command_id: command.command_id,
        capability: "life.delete_activity",
        input: { id: String(r.id) },
      });
      resources.push(...deleted.resources);
    }
  }
  if (policy.audio_keep_days) {
    const eligible = await db.execute(
      sql`select id from capture_recording_segments where subject_id=${subject} and not protected and deleted_at is null and state='completed' and processed_at is not null and audio_expired_at is null and processed_at<clock_timestamp()-${policy.audio_keep_days}*interval '1 day' order by started_at limit ${input.limit}`,
    );
    for (const r of eligible.rows) {
      await db.execute(
        sql`update capture_recording_segments set audio_expired_at=clock_timestamp() where id=${String(r.id)}`,
      );
      resources.push({ type: "activity_capture", id: String(r.id), revision: 1 });
    }
  }
  // Purge only exclusively owned recording blobs; independently saved originals remain.
  const removed = await db.execute(
    sql`delete from asset_blobs b where exists(select 1 from capture_recording_segments r where r.asset_version_id=b.asset_version_id and r.subject_id=${subject} and (r.deleted_at is not null or r.audio_expired_at is not null)) and not exists(select 1 from capture_recording_segments live where live.asset_version_id=b.asset_version_id and live.deleted_at is null and live.audio_expired_at is null) and not exists(select 1 from sources s where s.asset_version_id=b.asset_version_id) and not exists(select 1 from library_derivations d where d.source_asset_version_id=b.asset_version_id or d.derived_asset_version_id=b.asset_version_id) returning b.asset_version_id`,
  );
  return {
    resources: resources.length
      ? resources
      : [
          {
            type: "activity_capture",
            id: String(policyId),
            revision: Number(currentPolicy.row?.revision ?? 1),
          },
        ],
    actualValues: { cleaned: resources.length, removed_audio_blobs: removed.rowCount ?? 0 },
  };
}
const projection = (canProject: boolean) =>
  sql`a.id,a.revision,a.kind,a.title,a.started_at,a.ended_at,a.time_zone,a.app_package,a.text,a.payment_context,a.latitude,a.longitude,a.accuracy_m,a.library_item_id,a.protected,coalesce(c.behavior,'unknown') behavior,coalesce(c.life_domain,'unknown') life_domain,coalesce(c.origin,'unknown') classification_origin,coalesce(c.revision,0) classification_revision,case when ${canProject} then p.id else null end project_id,case when ${canProject} then p.title else null end project_title`;
function mapRow(r: Record<string, unknown>) {
  return {
    ...(r.linked_ledger ? { linked_ledger: r.linked_ledger } : {}),
    id: String(r.id),
    title: String(r.title),
    kind: String(r.kind),
    started_at: iso(r.started_at),
    ended_at: iso(r.ended_at),
    time_zone: String(r.time_zone),
    app_package: r.app_package ?? null,
    text: r.text ?? null,
    ...(r.payment_context ? { payment_context: r.payment_context } : {}),
    latitude: r.latitude ?? null,
    longitude: r.longitude ?? null,
    accuracy_m: r.accuracy_m ?? null,
    behavior: String(r.behavior),
    life_domain: String(r.life_domain),
    classification_origin: String(r.classification_origin),
    classification_revision: Number(r.classification_revision),
    revision: Number(r.revision),
    project_id: r.project_id ?? null,
    project_title: r.project_title ?? null,
    protected: Boolean(r.protected),
    library_item_id: r.library_item_id ?? null,
  };
}
export async function captureRows(
  db: DB,
  subject: string,
  from: string,
  to: string,
  zone: string,
  canProject: boolean,
  limit = 50001,
) {
  const result = await db.execute(
    sql`select a.id,a.kind,a.title,a.app_package,coalesce(c.behavior,'unknown') behavior,
      coalesce(c.life_domain,'unknown') life_domain,coalesce(c.origin,'unknown') classification_origin,
      case when ${canProject} then c.project_id else null end project_id,
      greatest(a.started_at,${from}::date::timestamp at time zone ${zone}) clipped_start,
      least(a.ended_at,${to}::date::timestamp at time zone ${zone}) clipped_end
      from activity_captures a left join capture_classifications c on c.capture_id=a.id and c.subject_id=a.subject_id
      where a.subject_id=${subject} and a.deleted_at is null and not a.assistant_excluded
      and a.started_at<${to}::date::timestamp at time zone ${zone}
      and (a.ended_at>${from}::date::timestamp at time zone ${zone} or a.started_at=a.ended_at and a.started_at>=${from}::date::timestamp at time zone ${zone})
      order by a.started_at,a.id limit ${limit}`,
  );
  if (result.rows.length > 50000) throw conflict("窗口超过 50000 项来源，请缩小范围");
  return result.rows.map((r) => {
    const app = r.app_package as string | null;
    const inferred =
      r.classification_origin === "unknown" && app
        ? classifyCapture(String(r.kind), undefined, undefined, app)
        : undefined;
    return {
      id: String(r.id),
      title: String(r.title),
      kind: String(r.kind),
      started_at: iso(r.clipped_start),
      ended_at: iso(r.clipped_end),
      app_package: app,
      project_id: r.project_id as string | null,
      behavior: inferred?.behavior ?? String(r.behavior),
      life_domain: inferred?.life_domain ?? String(r.life_domain),
    };
  });
}
type ExportItem = ReturnType<typeof captureExportResultSchema.parse>["items"][number];
type Attachments = Pick<ExportItem, "originals" | "recording">;

// Resolve only this page, preserving the portable order of image then audio.
// The source ID is device-scoped: unrelated activities may share a segment ID.
async function exportAttachments(db: DB, subject: string, page: Record<string, unknown>[]) {
  const attachments = new Map<string, Attachments>();
  const ids = page
    .filter((row) => row.kind === "recording" || row.library_item_id)
    .map((row) => sql`${row.id}`);
  if (!ids.length) return attachments;
  const { rows } = await db.execute<{
    capture_id: string;
    id: string | null;
    started_at: Date | null;
    ended_at: Date | null;
    originals: Attachments["originals"];
  }>(sql`
    select a.id capture_id, r.id, r.session_id, r.segment_index, r.title, r.started_at, r.ended_at,
      r.time_zone, r.asset_version_id, r.spans, r.revision, r.audio_expired_at,
      coalesce(files.originals, '[]'::jsonb) originals
    from activity_captures a
    left join capture_recording_segments r on a.kind='recording' and a.device_id='recording_processor'
      and r.subject_id=a.subject_id and r.id=a.source_id and r.deleted_at is null
    left join library_items l on l.id=a.library_item_id and l.subject_id=a.subject_id and l.state='active'
    left join sources s on s.id=l.source_id and s.subject_id=l.subject_id
    left join lateral (
      select jsonb_agg(jsonb_build_object('asset_version_id',v.id,'sha256',v.sha256,
        'media_type',asset.media_type,'bytes',v.byte_size) order by ref.position) originals
      from (values (1,s.asset_version_id),(2,case when r.audio_expired_at is null then r.asset_version_id end)) ref(position,id)
      join asset_versions v on v.id=ref.id
      join assets asset on asset.id=v.asset_id and asset.subject_id=a.subject_id
    ) files on true
    where a.subject_id=${subject} and a.deleted_at is null and a.id in (${sql.join(ids, sql`,`)})`);
  for (const { capture_id, originals, ...row } of rows) {
    attachments.set(capture_id, {
      originals,
      recording: row.id
        ? JSON.stringify({ ...row, started_at: iso(row.started_at), ended_at: iso(row.ended_at) })
        : null,
    });
  }
  return attachments;
}

export async function readCaptureCompletion(
  db: DB,
  subject: string,
  name: string,
  input: any,
  context: RequestContext,
) {
  if (name === "life.capture_moments") return readCaptureMoments(db, context, input);
  if (name === "life.capture_takeout") {
    // Keep meal state out of stored agent runs and clients without meal access.
    const dinner =
      context.effects.has("life.meal.read") && !context.agentRun
        ? sql`exists(select 1 from meals where subject_id=${subject} and state='active'
          and meal_type='dinner' and occurred_on=${input.date}::date
          and (occurred_at is null or occurred_at<=now()))`
        : sql`null::boolean`;
    const row = (
      await db.execute(sql`select r.rule, r.revision, now() as as_of, ${dinner} as recorded
        from (select 1) seed left join takeout_reminders r on r.subject_id=${subject}`)
    ).rows[0]!;
    return {
      rule: row.rule ?? defaultTakeoutRule,
      revision: Number(row.revision ?? 0),
      date: input.date,
      time_zone: input.time_zone,
      as_of: iso(row.as_of),
      dinner_recorded: row.recorded,
    };
  }
  const canProject = context.effects.has("life.project.read");
  if (input.project_id && !canProject) throw permissionDenied("life.project.read");
  if (name === "life.capture_policy") {
    const { row, policy } = await capturePolicy(db, subject),
      stats = (
        await db.execute(
          sql`select count(*) filter(where state='queued' or state='running')::int queued,count(*) filter(where state='failed')::int failed,coalesce(sum(extract(epoch from ended_at-started_at)),0)::double precision seconds,coalesce(sum(v.byte_size) filter(where r.audio_expired_at is null),0)::double precision bytes,coalesce(sum(extract(epoch from ended_at-started_at)) filter(where processed_at>=(date_trunc('day',clock_timestamp() at time zone 'UTC') at time zone 'UTC')),0)::double precision processed_today from capture_recording_segments r join asset_versions v on v.id=r.asset_version_id where r.subject_id=${subject} and r.deleted_at is null`,
        )
      ).rows[0]!;
    const deleted = (
      await db.execute(
        sql`select captured_at,deleted_at,kind from(select started_at captured_at,deleted_at,kind from activity_captures where subject_id=${subject} and deleted_at is not null and kind<>'recording' union all select started_at,deleted_at,'recording' from capture_recording_segments where subject_id=${subject} and deleted_at is not null) history order by deleted_at desc limit 20`,
      )
    ).rows;
    return {
      recent_deletions: deleted.map((r) => ({
        captured_at: iso(r.captured_at),
        deleted_at: iso(r.deleted_at),
        kind: String(r.kind),
      })),
      revision: Number(row?.revision ?? 0),
      policy,
      queued_recordings: Number(stats.queued),
      failed_recordings: Number(stats.failed),
      audio_bytes: Number(stats.bytes),
      recorded_seconds: Number(stats.seconds),
      processed_today_seconds: Number(stats.processed_today),
      transcription_available: configuredTranscriber().available,
    };
  }
  if (name === "life.capture_insights") {
    const range = calendarCaptureRange(input.date, input.period);
    const rows = await captureRows(
      db,
      subject,
      range.from_on,
      range.to_on_exclusive,
      input.time_zone,
      canProject,
    );
    const byPeriod = new Map<string, typeof rows>([[input.period, rows]]);
    const summary = summarizeCaptureIntervals(rows);
    const byProject = new Map<string, typeof rows>();
    for (const r of rows)
      if (r.project_id) {
        const items = byProject.get(r.project_id);
        if (items) items.push(r);
        else byProject.set(r.project_id, [r]);
      }
    const projects = canProject
      ? (
          await db.execute(
            sql`select id,title,revision from life_projects where subject_id=${subject} and state='active' order by updated_at desc limit 100`,
          )
        ).rows.map((p) => ({
          id: String(p.id),
          title: String(p.title),
          revision: Number(p.revision),
          seconds: capturedUnionSeconds(byProject.get(String(p.id)) ?? []),
          count: byProject.get(String(p.id))?.length ?? 0,
        }))
      : [];
    const goals = [];
    if (context.effects.has("agent.run")) {
      const saved = (
        await db.execute(
          sql`select g.*,i.data,i.revision intention_revision from capture_goals g join agent_intentions i on i.id=g.intention_id and i.subject_id=g.subject_id where g.subject_id=${subject} and g.active and i.data->>'state'='active' order by g.id limit 100`,
        )
      ).rows;
      for (const goal of saved) {
        if (goal.project_id && !canProject) continue;
        const gRange = calendarCaptureRange(input.date, String(goal.period));
        const period = String(goal.period);
        let evidence = byPeriod.get(period);
        if (!evidence) {
          evidence = await captureRows(
            db,
            subject,
            gRange.from_on,
            gRange.to_on_exclusive,
            input.time_zone,
            canProject,
          );
          byPeriod.set(period, evidence);
        }
        const matches = evidence.filter(
          (r) =>
            (!goal.behavior || r.behavior === goal.behavior) &&
            (!goal.life_domain || r.life_domain === goal.life_domain) &&
            (!goal.project_id || r.project_id === goal.project_id),
        );
        goals.push({
          id: String(goal.id),
          title: String((goal.data as any).statement),
          revision: Math.max(Number(goal.revision), Number(goal.intention_revision)),
          behavior: goal.behavior ?? null,
          life_domain: goal.life_domain ?? null,
          project_id: goal.project_id ?? null,
          period: String(goal.period),
          direction: String(goal.direction),
          target_minutes: Number((goal.data as any).minutes),
          observed_seconds: capturedUnionSeconds(matches),
          ...gRange,
          coverage: "captured_intervals_only",
        });
      }
    }
    return {
      ...range,
      time_zone: input.time_zone,
      ...summary,
      projects,
      goals,
      daily_facts: [],
      coverage: "captured_intervals_only",
    };
  }
  const limit = name === "life.capture_export" ? 100 : (input.limit ?? 50);
  if (
    input.before_id &&
    !(
      await db.execute(
        sql`select 1 from activity_captures where id=${input.before_id} and subject_id=${subject}`,
      )
    ).rowCount
  )
    throw conflict("分页位置不可用");
  const wildcard = (input.q ?? "").replace(/[\\%_]/gu, (v: string) => "\\" + v),
    pattern = "%" + wildcard + "%";
  const ledger = context.effects.has("money.entry.read")
    ? sql`,(select jsonb_build_object('record_id',r.id,'occurred_on',r.occurred_on,'occurred_at',r.occurred_at,'state',r.state,'payment_method',m.payment_method)
   from capture_order_sources os join capture_orders o on o.id=os.order_id and o.subject_id=a.subject_id join consumption_records r on r.id=o.record_id and r.subject_id=o.subject_id
   left join money_entries m on m.record_id=r.id and m.subject_id=r.subject_id where os.capture_id=a.id order by o.id limit 1) linked_ledger`
    : sql` `;
  const rows = await db.execute(
    sql`select ${projection(canProject)} ${ledger} from activity_captures a left join capture_classifications c on c.capture_id=a.id and c.subject_id=a.subject_id left join life_projects p on p.id=c.project_id and p.subject_id=a.subject_id where a.subject_id=${subject} and a.deleted_at is null and (${name === "life.capture_export" && !assistantRequest(context)} or not a.assistant_excluded) and a.started_at<${input.to_on_exclusive}::date::timestamp at time zone ${input.time_zone} and (a.ended_at>${input.from_on}::date::timestamp at time zone ${input.time_zone} or a.started_at=a.ended_at and a.started_at>=${input.from_on}::date::timestamp at time zone ${input.time_zone}) and (${input.q ?? ""}='' or a.title||' '||coalesce(a.text,'')||' '||coalesce(a.app_package,'') ilike ${pattern}) and (${input.kind ?? null}::text is null or a.kind=${input.kind ?? null}) and (${input.app_package ?? null}::text is null or a.app_package=${input.app_package ?? null}) and (${input.behavior ?? null}::text is null or c.behavior=${input.behavior ?? null}) and (${input.life_domain ?? null}::text is null or c.life_domain=${input.life_domain ?? null}) and (${input.project_id ?? null}::text is null or c.project_id=${input.project_id ?? null}) and (${input.before_id ?? null}::text is null or (a.started_at,a.id)<(select started_at,id from activity_captures where id=${input.before_id ?? null} and subject_id=${subject})) order by a.started_at desc,a.id desc limit ${limit + 1}`,
  );
  const page = rows.rows.slice(0, limit);
  const links = await readOrderLedgerLinks(
    db,
    subject,
    context.effects.has("money.entry.read")
      ? page.flatMap((row) => (row.library_item_id ? [String(row.library_item_id)] : []))
      : [],
    "item",
  );
  const attachments = name === "life.capture_export" ? await exportAttachments(db, subject, page) : undefined;
  const items = page.map((r) => {
    const link = r.library_item_id ? links.get(String(r.library_item_id)) : undefined;
    const item = mapRow(link ? { ...r, linked_ledger: link.ledger } : r);
    if (!attachments) return item;
    const files = attachments.get(item.id);
    return {
      ...item,
      originals: files?.originals ?? [],
      sha256: sha256Fingerprinter.fingerprint(item),
      recording: files?.recording ?? null,
    };
  });
  const cursor = rows.rows.length > limit ? String(rows.rows[limit - 1]!.id) : null;
  return name === "life.capture_export"
    ? { schema_version: 1, items, next_before_id: cursor }
    : { items, next_before_id: cursor, coverage: "captured_intervals_only" };
}

/** Remove deleted quotations from all current and historical derived views. */
export async function redactCaptureDerivations(db: DB, subject: string, id: string) {
  const row = (
    await db.execute(
      sql`select started_at,ended_at from activity_captures where subject_id=${subject} and id=${id}`,
    )
  ).rows[0];
  if (!row) return;
  await db.execute(
    sql`update capture_review_revisions h set body='相关来源已删除，历史正文已清理' from capture_reviews r where r.id=h.review_id and r.subject_id=${subject} and ${iso(row.started_at)}::timestamptz<r.to_on_exclusive::timestamp at time zone r.time_zone and ${iso(row.ended_at)}::timestamptz>=r.from_on::timestamp at time zone r.time_zone`,
  );
  await db.execute(
    sql`update capture_reviews set body='来源已删除，请重新生成回顾',source_refs='[]'::jsonb where subject_id=${subject} and ${iso(row.started_at)}::timestamptz<to_on_exclusive::timestamp at time zone time_zone and ${iso(row.ended_at)}::timestamptz>=from_on::timestamp at time zone time_zone`,
  );
  await db.execute(sql`update capture_order_sources set fields='{}'::jsonb where capture_id=${id}`);
}
