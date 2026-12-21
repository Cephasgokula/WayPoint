import type { Pool, PoolClient } from "pg";
import type { DB } from "./db";

export type Store = DB | Pool | PoolClient;
type Param = string | number | null;

// The offline simulator and PostgreSQL share the same agent queries.
export async function rows(db: Store, sql: string, ...values: Param[]) {
  if ("prepare" in db) return db.prepare(sql).all(...values);
  let index = 0;
  return (await db.query(sql.replace(/\?/g, () => "$" + ++index), values)).rows;
}

export async function one(db: Store, sql: string, ...values: Param[]) {
  return (await rows(db, sql, ...values))[0];
}

export async function atomic<T>(pool: Pool, work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

const pending = new WeakMap<DB, Promise<void>>();
export async function chatTransaction<T>(store: DB | Pool, chat: string, work: (tx: DB | PoolClient) => Promise<T>) {
  if (!("prepare" in store)) return atomic(store, async client => {
    await client.query("SELECT id FROM chats WHERE id=$1 FOR UPDATE", [chat]);
    return work(client);
  });
  // One SQLite connection cannot run overlapping async transactions.
  const previous = pending.get(store);
  let release!: () => void;
  pending.set(store, new Promise<void>(resolve => { release = resolve; }));
  if (previous) await previous;
  try {
    store.exec("BEGIN IMMEDIATE");
    const result = await work(store);
    store.exec("COMMIT");
    return result;
  } catch (error) {
    if (store.isTransaction) store.exec("ROLLBACK");
    throw error;
  } finally { release(); }
}
