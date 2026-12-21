import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { pool } from "../lib/postgres";

export async function startJava() {
  const database = new URL(process.env.DATABASE_URL!);
  const child = spawn("java", ["-Xmx192m", "-jar", "backend/target/waypoint-api-0.1.0.jar",
    "--server.address=127.0.0.1", "--server.port=0", "--waypoint.docs=true"], {
    env: {
      NODE_ENV: "test", PATH: process.env.PATH, JDBC_DATABASE_URL: "jdbc:postgresql://" + database.host + database.pathname,
      PGUSER: decodeURIComponent(database.username), PGPASSWORD: decodeURIComponent(database.password),
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  async function stop() {
    if (child.exitCode === null && child.signalCode === null) {
      const exit = once(child, "exit");
      child.kill();
      await exit;
    }
  }
  try {
    const lines = createInterface({ input: child.stdout });
    const timeout = setTimeout(() => child.kill(), 60000);
    try {
      for await (const line of lines) {
        const port = line.match(/Tomcat started on port (\d+)/)?.[1];
        if (port) {
          process.env.WAYPOINT_API_URL = "http://127.0.0.1:" + port;
          break;
        }
        if (/ERROR|Caused by:/.test(line)) console.error(line);
      }
    } finally { clearTimeout(timeout); }
    child.stdout.resume();
    assert.ok(process.env.WAYPOINT_API_URL, "Java failed to start");
    for (let attempt = 0; attempt < 50; attempt++) {
      const health = await fetch(process.env.WAYPOINT_API_URL + "/actuator/health");
      if (health.ok) return stop;
      await delay(100);
    }
    throw new Error("Java API did not become healthy");
  } catch (error) {
    await stop();
    throw error;
  }
}

export async function supportAccess(email: string, path: string) {
  const { rows: [session] } = await pool().query(`SELECT token FROM session s JOIN "user" u ON u.id=s."userId"
    WHERE u.email=$1 AND s."expiresAt">now() LIMIT 1`, [email]);
  return fetch(process.env.WAYPOINT_API_URL + "/api/support/" + path,
    { headers: { Authorization: "Bearer " + session.token } });
}

export async function verifyJava(client: (path: string, body?: object) => Promise<Response>, checkout: object) {
  const db = pool();
  const url = process.env.WAYPOINT_API_URL + "/api/travel";
  const docs = await (await fetch(process.env.WAYPOINT_API_URL + "/v3/api-docs")).json();
  assert.deepEqual(Object.keys(docs.paths).sort(), [
    "/api/support/chats/{chat}", "/api/support/chats/{chat}/bookings/{booking}/{field}", "/api/support/queue",
    "/api/travel", "/api/travel/bookings", "/api/travel/profile", "/api/travel/receipts/{id}",
  ]);
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(url, { headers: { Authorization: "Bearer invalid" } })).status, 401);
  const { rows: [session] } = await db.query(`SELECT token,"userId" AS actor FROM session s JOIN "user" u
    ON u.id=s."userId" WHERE u.email='test@example.test'`);
  const direct = () => fetch(url, { headers: { Authorization: "Bearer " + session.token } });
  assert.equal((await direct()).status, 200);
  await db.query('UPDATE "user" SET "emailVerified"=false WHERE id=$1', [session.actor]);
  assert.equal((await direct()).status, 401);
  await db.query('UPDATE "user" SET "emailVerified"=true WHERE id=$1', [session.actor]);
  await db.query('UPDATE session SET "expiresAt"=now() WHERE token=$1', [session.token]);
  assert.equal((await direct()).status, 401);
  await db.query('UPDATE session SET "expiresAt"=now()+interval \'1 hour\' WHERE token=$1', [session.token]);
  const post = (extra: object) => client("/api/travel", { ...checkout, requestId: randomUUID(), ...extra });
  assert.equal((await client("/api/travel", { ...checkout, people: 3 })).status, 409);
  assert.equal((await post({ from: "Goa" })).status, 400);
  assert.equal((await post({ productId: "F041" })).status, 400);
  assert.equal((await post({ productId: "C016", from: "Goa airport" })).status, 400);
  assert.equal((await post({ productId: "H007", end: "2040-05-01" })).status, 400);
  assert.equal((await post({ productId: "H007", end: "2040-05-04", deluxe: true })).status, 200);
  assert.equal((await post({ productId: "C001", from: "Goa airport" })).status, 200);
  const read = () => client("/api/travel").then(r => r.json());
  const account = await read();
  assert.deepEqual(account.trips.map((trip: { amount: number }) => trip.amount), [790, 18408, 5700]);
  const count = async () => (await db.query("SELECT count(*) FROM bookings")).rows[0].count;
  const before = await count();
  await db.query("ALTER TABLE refunds ADD CONSTRAINT simulate_failure CHECK (false) NOT VALID");
  try { assert.equal((await post({})).status, 503); }
  finally { await db.query("ALTER TABLE refunds DROP CONSTRAINT simulate_failure"); }
  assert.equal(await count(), before);
  const endpoint = process.env.WAYPOINT_API_URL;
  try {
    process.env.WAYPOINT_API_URL = "http://127.0.0.1:1";
    assert.equal((await post({})).status, 503);
    assert.equal(await count(), before);
    delete process.env.WAYPOINT_API_URL;
    assert.deepEqual(await read(), account);
  } finally { process.env.WAYPOINT_API_URL = endpoint; }
}
