import type { PgBoss } from "pg-boss";
import type { Pool } from "pg";

export const outboxQueue = "shadow-events";
export const outboxBatchSize = 50;

export async function dispatchOutbox(pool: Pool, boss: PgBoss): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query<{ id: string; event_type: string }>(
      `select id, event_type from outbox where delivered_at is null
       order by created_at, id for update skip locked limit $1`,
      [outboxBatchSize],
    );
    if (rows.length) {
      // The queue and the delivery timestamps commit together on the same connection.
      await boss.insert(
        outboxQueue,
        rows.map((row) => ({
          data: { outbox_id: row.id, event_type: row.event_type },
          singletonKey: row.id,
        })),
        { db: { executeSql: (sql, values) => client.query(sql, values) } },
      );
      await client.query("update outbox set delivered_at = now() where id = any($1::text[])", [
        rows.map((row) => row.id),
      ]);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
